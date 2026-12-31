from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup

from app.config import Settings
from app.db.database import log_audit, new_id, utc_now_iso
from app.services.places_service import get_place
from app.services.url_safety import validate_public_url
from app.services.web_research import search_web_free

REJECT_IMAGE_PATTERNS = re.compile(
    r"(favicon|logo|sprite|icon|avatar|profile_pic|blank\.gif|pixel|1x1|default_profile|googleusercontent\.com/maps/vt)",
    re.IGNORECASE,
)


def _is_usable_image_url(url: str | None) -> bool:
    if not url:
        return False
    ok, canon, _ = validate_public_url(url, resolve_dns=False)
    if not ok:
        return False
    if REJECT_IMAGE_PATTERNS.search(canon):
        return False
    return True


async def _extract_og_image(url: str, settings: Settings) -> tuple[str | None, str]:
    """Extract public og:image / twitter:image / TikTok oEmbed thumbnail without bypassing logins."""
    ok, _, _ = validate_public_url(url)
    if not ok:
        return None, ""
    headers = {
        "User-Agent": settings.web_user_agent,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    }
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True, max_redirects=5) as client:
            if "tiktok.com" in url.lower():
                try:
                    oe = await client.get(
                        "https://www.tiktok.com/oembed",
                        params={"url": url},
                        headers=headers,
                    )
                    if oe.status_code == 200:
                        thumb = oe.json().get("thumbnail_url")
                        if _is_usable_image_url(thumb):
                            return str(thumb), "TikTok public oEmbed thumbnail"
                except Exception:
                    pass

            if "youtube.com/watch" in url.lower() or "youtu.be/" in url.lower():
                m = re.search(r"(?:v=|youtu\.be/)([A-Za-z0-9_-]{11})", url)
                if m:
                    yt_thumb = f"https://i.ytimg.com/vi/{m.group(1)}/hqdefault.jpg"
                    return yt_thumb, "YouTube public thumbnail"

            resp = await client.get(url, headers=headers)
            if resp.status_code >= 400:
                return None, ""
            soup = BeautifulSoup(resp.text[:220_000], "html.parser")
            for prop in ("og:image", "twitter:image", "og:image:secure_url"):
                tag = soup.find("meta", attrs={"property": prop}) or soup.find(
                    "meta", attrs={"name": prop}
                )
                if tag and tag.get("content"):
                    raw_img = urljoin(str(resp.url), str(tag["content"]).strip())
                    if _is_usable_image_url(raw_img):
                        return raw_img, f"Public og:image ({resp.url.host})"
    except Exception:
        return None, ""
    return None, ""


async def _search_wikipedia_image(query: str, settings: Settings) -> tuple[str | None, str]:
    headers = {"User-Agent": settings.web_user_agent}
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            s_resp = await client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "generator": "search",
                    "gsrsearch": query[:120],
                    "gsrlimit": 3,
                    "prop": "pageimages",
                    "piprop": "thumbnail",
                    "pithumbsize": 900,
                    "format": "json",
                },
                headers=headers,
            )
            if s_resp.status_code != 200:
                return None, ""
            pages = (s_resp.json().get("query") or {}).get("pages") or {}
            for page in pages.values():
                thumb = (page.get("thumbnail") or {}).get("source")
                if _is_usable_image_url(thumb):
                    return str(thumb), f"Wikipedia / Wikimedia ({page.get('title', 'Public')})"
    except Exception:
        pass
    return None, ""


async def find_public_image_for_place(
    place: dict[str, Any],
    settings: Settings,
) -> dict[str, Any]:
    """
    Find a verified public image URL for a specific place/store using free public sources:
    1. Public og:image / oEmbed thumbnail from the place's own source URLs.
    2. Free Wikipedia/Wikimedia Commons page image.
    3. Top public web search result og:image (when web search is enabled).
    Returns {found: bool, imageUrl: str|None, sourceNote: str}.
    """
    # 1. Try place's recorded source URLs first (most accurate for exact store!)
    for src in place.get("sources") or []:
        url = src.get("url")
        if not url:
            continue
        # Skip short maps redirects which usually only return a generic Google Maps logo
        if "maps.app.goo.gl" in url.lower() or "google.com/maps" in url.lower():
            continue
        img_url, note = await _extract_og_image(url, settings)
        if img_url:
            return {"found": True, "imageUrl": img_url, "sourceNote": note}

    query = " ".join(p for p in [place.get("name"), place.get("cityName"), place.get("countryName")] if p)

    # 2. Try free Wikipedia/Wikimedia Commons image
    wiki_img, wiki_note = await _search_wikipedia_image(query, settings)
    if wiki_img:
        return {"found": True, "imageUrl": wiki_img, "sourceNote": wiki_note}

    # 3. Try free web search -> top public site og:image
    if settings.web_search_enabled:
        web_res = await search_web_free(query, settings, limit=4)
        for item in web_res.get("results") or []:
            u = item.get("url")
            if not u:
                continue
            img_url, note = await _extract_og_image(u, settings)
            if img_url:
                return {"found": True, "imageUrl": img_url, "sourceNote": note}

    return {
        "found": False,
        "imageUrl": None,
        "sourceNote": "Foto publik spesifik untuk toko ini belum ditemukan. Anda dapat mengunggah foto langsung atau menempel URL gambar.",
    }


def apply_place_cover_image(
    conn: sqlite3.Connection,
    place_id: str,
    image_url: str,
    *,
    source_note: str,
    actor_label: str = "dashboard",
) -> dict[str, Any]:
    row = conn.execute("SELECT gallery_images_json FROM places WHERE id = ?", (place_id,)).fetchone()
    if not row:
        raise LookupError("Tempat tidak ditemukan.")
    try:
        gallery = json.loads(row["gallery_images_json"] or "[]")
        if not isinstance(gallery, list):
            gallery = []
    except Exception:
        gallery = []

    # Put new real store image first and keep non-duplicate images
    cleaned_gallery = [image_url] + [g for g in gallery if g != image_url and not str(g).startswith("/src/assets/images/")]
    now = utc_now_iso()
    conn.execute(
        """
        UPDATE places
        SET cover_image = ?, gallery_images_json = ?, updated_at = ?, last_checked_at = ?
        WHERE id = ?
        """,
        (image_url, json.dumps(cleaned_gallery[:8], ensure_ascii=False), now, now, place_id),
    )
    conn.execute(
        """
        INSERT INTO place_field_provenance (
            id, place_id, field_name, value_snapshot, source_type, source_url, confidence, verified, checked_at, updated_by
        ) VALUES (?, ?, 'cover_image', ?, 'web', ?, 0.85, 1, ?, ?)
        """,
        (new_id("prv"), place_id, source_note[:240], image_url[:500], now, actor_label),
    )
    log_audit(
        conn,
        actor_label=actor_label,
        actor_source="dashboard",
        action="place.image_updated",
        entity_type="place",
        entity_id=place_id,
        details={"sourceNote": source_note},
    )
    return get_place(conn, place_id)  # type: ignore[return-value]


def save_uploaded_place_image(
    uploads_dir: Path,
    file_bytes: bytes,
    original_filename: str,
) -> str:
    suffix = Path(original_filename or "photo.jpg").suffix.lower()
    if suffix not in (".jpg", ".jpeg", ".png", ".webp"):
        raise ValueError("Format foto harus JPG, PNG, atau WEBP.")
    uploads_dir.mkdir(parents=True, exist_ok=True)
    fname = f"place_{new_id('')}{suffix}"
    target = uploads_dir / fname
    target.write_bytes(file_bytes)
    return f"/api/media/{fname}"
