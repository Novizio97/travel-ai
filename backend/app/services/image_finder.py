from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from app.config import Settings
from app.db.database import log_audit, new_id, utc_now_iso
from app.services.places_service import get_place
from app.services.url_safety import validate_public_url
from app.services.web_research import request_public_url
from app.services.web_research import search_web_free

# Reject icons, trackers, AND social video thumbnails (which have white play buttons / influencers instead of the shop/hotel)
REJECT_IMAGE_PATTERNS = re.compile(
    r"(favicon|logo|sprite|icon|avatar|profile_pic|blank\.gif|pixel|1x1|default_profile"
    r"|googleusercontent\.com/maps/vt|cdninstagram\.com|fbcdn\.net|tiktokcdn|ytimg\.com"
    r"|instagram\.com|tiktok\.com|youtube\.com|play[-_]?button|default_thumb)",
    re.IGNORECASE,
)

SOCIAL_VIDEO_HOSTS = (
    "instagram.com",
    "instagr.am",
    "tiktok.com",
    "vt.tiktok.com",
    "vm.tiktok.com",
    "youtube.com",
    "youtu.be",
    "facebook.com",
    "x.com",
    "twitter.com",
)


def _is_social_video_url(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return any(host == d or host.endswith(f".{d}") for d in SOCIAL_VIDEO_HOSTS)


def _is_usable_store_image_url(url: str | None) -> bool:
    if not url:
        return False
    ok, canon, _ = validate_public_url(url, resolve_dns=False)
    if not ok:
        return False
    if REJECT_IMAGE_PATTERNS.search(canon):
        return False
    return True


def is_default_or_social_thumbnail(url: str | None) -> bool:
    if not url:
        return True
    if url.startswith("/src/assets/images/"):
        return True
    return bool(REJECT_IMAGE_PATTERNS.search(url))


async def _extract_clean_og_image(url: str, settings: Settings) -> tuple[str | None, str]:
    """Extract clean public og:image / twitter:image from official store/hotel/guide pages (never social reels)."""
    if _is_social_video_url(url):
        return None, ""
    ok, _, _ = validate_public_url(url)
    if not ok:
        return None, ""
    headers = {
        "User-Agent": settings.web_user_agent,
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9,ja;q=0.7",
    }
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await request_public_url(client, "GET", url, headers=headers, max_redirects=5)
            if resp.status_code >= 400:
                return None, ""
            soup = BeautifulSoup(resp.text[:250_000], "html.parser")
            for prop in ("og:image:secure_url", "og:image", "twitter:image"):
                tag = soup.find("meta", attrs={"property": prop}) or soup.find(
                    "meta", attrs={"name": prop}
                )
                if tag and tag.get("content"):
                    raw_img = urljoin(str(resp.url), str(tag["content"]).strip())
                    if _is_usable_store_image_url(raw_img):
                        return raw_img, f"Foto publik toko/hotel ({resp.url.host})"
    except Exception:
        return None, ""
    return None, ""


async def _search_wikimedia_commons_image(query: str, settings: Settings) -> tuple[str | None, str]:
    """Search Wikimedia Commons & Wikipedia for clean photos of the shop, hotel, or landmark."""
    headers = {"User-Agent": settings.web_user_agent}
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            # 1. Wikipedia pageimages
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
            if s_resp.status_code == 200:
                pages = (s_resp.json().get("query") or {}).get("pages") or {}
                for page in pages.values():
                    thumb = (page.get("thumbnail") or {}).get("source")
                    if _is_usable_store_image_url(thumb):
                        return str(thumb), f"Wikipedia ({page.get('title', 'Public')})"

            # 2. Wikimedia Commons direct file search
            c_resp = await client.get(
                "https://commons.wikimedia.org/w/api.php",
                params={
                    "action": "query",
                    "generator": "search",
                    "gsrnamespace": 6,
                    "gsrsearch": query[:120],
                    "gsrlimit": 4,
                    "prop": "imageinfo",
                    "iiprop": "url|mime",
                    "iiurlwidth": 900,
                    "format": "json",
                },
                headers=headers,
            )
            if c_resp.status_code == 200:
                pages = (c_resp.json().get("query") or {}).get("pages") or {}
                for page in pages.values():
                    infos = page.get("imageinfo") or []
                    if not infos:
                        continue
                    info = infos[0]
                    mime = str(info.get("mime") or "")
                    if not mime.startswith("image/") or "svg" in mime:
                        continue
                    img_u = info.get("thumburl") or info.get("url")
                    if _is_usable_store_image_url(img_u):
                        return str(img_u), "Wikimedia Commons"
    except Exception:
        pass
    return None, ""


async def find_public_image_for_place(
    place: dict[str, Any],
    settings: Settings,
) -> dict[str, Any]:
    """
    Find a clean photo of the actual store, restaurant, or hotel (skipping social video thumbnails):
    1. Non-video official/hotel/listing source URLs (Airbnb, Booking, official website, Tabelog).
    2. Free web search -> official store/hotel/guide site og:image (Tabelog, TripAdvisor, Booking, official site).
    3. Wikimedia Commons / Wikipedia public image.
    """
    # 1. Try place's non-video, non-maps source URLs first (e.g. Airbnb, official hotel/shop website)
    for src in place.get("sources") or []:
        url = src.get("url")
        if not url:
            continue
        low = url.lower()
        if "maps.app.goo.gl" in low or "google.com/maps" in low or _is_social_video_url(url):
            continue
        img_url, note = await _extract_clean_og_image(url, settings)
        if img_url:
            return {"found": True, "imageUrl": img_url, "sourceNote": note}

    cat = (place.get("category") or "").lower()
    cat_hint = (
        "hotel"
        if cat == "hotel"
        else "store shop"
        if cat == "shopping"
        else "restaurant"
        if cat in ("restaurants", "cafes")
        else ""
    )
    query = " ".join(
        p for p in [place.get("name"), place.get("cityName"), cat_hint] if p
    )

    # 2. Free web search targeting real store/hotel/restaurant listings (skipping social video hosts & Wikipedia)
    if settings.web_search_enabled:
        web_res = await search_web_free(query, settings, limit=6)
        # Prefer known restaurant/hotel/travel directories first; skip wikipedia documentary thumbnails
        results = [
            r
            for r in (web_res.get("results") or [])
            if "wikipedia.org" not in (r.get("url") or "").lower()
            and "wikimedia.org" not in (r.get("url") or "").lower()
        ]
        preferred_domains = ("tabelog", "tripadvisor", "booking.com", "agoda", "airbnb", "expedia", "hotels.com", "timeout", "japan-guide", "livejapan")
        results.sort(
            key=lambda r: 0 if any(d in (r.get("url") or "").lower() for d in preferred_domains) else 1
        )
        for item in results:
            u = item.get("url")
            if not u or _is_social_video_url(u):
                continue
            img_url, note = await _extract_clean_og_image(u, settings)
            if img_url:
                return {"found": True, "imageUrl": img_url, "sourceNote": note}

    return {
        "found": False,
        "imageUrl": None,
        "sourceNote": "Foto estetik resmi untuk toko/hotel ini belum ditemukan (sumber Wikipedia dinonaktifkan). Gunakan 'Ganti / Upload Foto' untuk memasang foto Anda sendiri.",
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

    cleaned_gallery = [image_url] + [
        g
        for g in gallery
        if g != image_url and not is_default_or_social_thumbnail(str(g))
    ]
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
