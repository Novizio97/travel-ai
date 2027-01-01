from __future__ import annotations

import json
import math
import re
import time
from typing import Any
from urllib.parse import quote_plus, urlencode

import httpx
from bs4 import BeautifulSoup

from app.config import Settings
from app.services.url_safety import (
    detect_platform,
    is_restricted_media_platform,
    validate_public_url,
)

_LAST_NOMINATIM_TS = 0.0


async def request_public_url(
    client: httpx.AsyncClient, method: str, url: str, *, max_redirects: int = 6, **kwargs: Any
) -> httpx.Response:
    request = client.build_request(method, url, **kwargs)
    for _ in range(max_redirects + 1):
        ok, _, error = validate_public_url(str(request.url))
        if not ok:
            raise httpx.InvalidURL(error or "URL is not public")
        response = await client.send(request, follow_redirects=False)
        if response.next_request is None:
            return response
        request = response.next_request
    raise httpx.TooManyRedirects("Too many public URL redirects", request=request)


async def fetch_public_url_metadata(url: str, settings: Settings) -> dict[str, Any]:
    """
    Fetch public HTML metadata ONLY.
    Never bypasses logins, CAPTCHAs, paywalls, or downloads/extracts video/audio from TikTok/Instagram.
    """
    ok, canon, err = validate_public_url(url)
    if not ok:
        return {
            "ok": False,
            "url": url,
            "canonicalUrl": canon,
            "platform": detect_platform(url),
            "restrictedMedia": is_restricted_media_platform(url),
            "metadataOnly": True,
            "error": err,
        }

    platform = detect_platform(url)
    restricted = is_restricted_media_platform(url)
    is_tiktok_url = "tiktok.com" in url.lower()
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            if is_tiktok_url
            else settings.web_user_agent
        ),
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "id,en-US;q=0.9,en;q=0.8",
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await request_public_url(client, "GET", url, headers=headers)
            final_url = str(resp.url)
            ok_final, canon_final, err_final = validate_public_url(final_url)
            if not ok_final:
                return {
                    "ok": False,
                    "url": url,
                    "canonicalUrl": canon,
                    "platform": platform,
                    "restrictedMedia": restricted,
                    "metadataOnly": True,
                    "error": f"Redirect tidak diizinkan: {err_final}",
                }

            # For TikTok, call official public oEmbed AFTER following vt.tiktok.com redirect
            # Note: TikTok oEmbed requires the www.tiktok.com host (returns 400 without www.)
            oembed_data: dict[str, Any] = {}
            tiktok_ssr: dict[str, Any] = {}
            if "tiktok.com" in final_url.lower():
                oembed_url = final_url.split("?")[0]
                try:
                    oe = await request_public_url(
                        client,
                        "GET",
                        "https://www.tiktok.com/oembed",
                        params={"url": oembed_url},
                        headers={"User-Agent": settings.web_user_agent},
                    )
                    if oe.status_code == 200:
                        oembed_data = oe.json()
                except Exception:
                    pass

            html = resp.text[:900_000]
            soup = BeautifulSoup(html, "html.parser")

            if "tiktok.com" in final_url.lower():
                tiktok_ssr = _extract_tiktok_public_ssr(soup)

            raw_title = (
                oembed_data.get("title")
                or tiktok_ssr.get("title")
                or _meta(soup, "og:title")
                or (soup.title.string.strip() if soup.title and soup.title.string else "")
            )
            title = "" if raw_title.strip().lower() in ("tiktok - make your day", "instagram", "login • instagram") else raw_title
            description = (
                tiktok_ssr.get("description")
                or _meta(soup, "og:description")
                or _meta(soup, "description")
                or ""
            )
            author = (
                oembed_data.get("author_name")
                or tiktok_ssr.get("author")
                or _meta(soup, "author")
                or ""
            )
            if not author and "tiktok.com/@" in final_url.lower():
                m_author = re.search(r"tiktok\.com/@([A-Za-z0-9._-]+)", final_url, re.IGNORECASE)
                if m_author:
                    author = f"@{m_author.group(1)}"

            # Detect login/captcha wall or empty shell honestly without trying to bypass.
            # Note: Public Instagram/TikTok pages include "log in" footer copy in HTML even when
            # og:title / og:description or public SSR metadata already contain the full public caption.
            lower_html = html[:250_000].lower()
            has_public_caption = bool((title and len(title) > 12) or (description and len(description) > 20))
            blocked_wall = (
                not has_public_caption
                and (
                    any(
                        marker in lower_html
                        for marker in (
                            "captcha",
                            "verify you are human",
                            "log in to instagram",
                            "login • instagram",
                            "sign in to continue",
                        )
                    )
                    or restricted
                )
            )

            snippet_parts = [p for p in [title, description, tiktok_ssr.get("poiText"), tiktok_ssr.get("stickersText")] if p]
            if not restricted and not blocked_wall:
                for p_tag in soup.find_all("p")[:6]:
                    txt = re.sub(r"\s+", " ", p_tag.get_text(" ", strip=True))
                    if len(txt) > 30:
                        snippet_parts.append(txt[:300])

            note = (
                "Hanya metadata publik yang dibaca (Travel AI tidak mengunduh atau menonton video platform). "
                "Jika nama tempat tidak disebut di judul/caption, kirim screenshot atau keterangan tambahan."
                if restricted
                else "Metadata publik berhasil dibaca."
            )
            if blocked_wall:
                note = (
                    "Halaman dibatasi login/verifikasi platform. Travel AI tidak melewati login/CAPTCHA; "
                    "mohon kirim caption, nama tempat, atau screenshot langsung."
                )

            return {
                "ok": True,
                "statusCode": resp.status_code,
                "url": url,
                "finalUrl": final_url,
                "canonicalUrl": canon_final or canon,
                "platform": platform,
                "restrictedMedia": restricted,
                "blockedWall": blocked_wall,
                "metadataOnly": True,
                "title": title.strip()[:300],
                "description": description.strip()[:600],
                "author": author.strip()[:120],
                "textExcerpt": "\n".join(snippet_parts)[:1500],
                "honestyNote": note,
            }
    except Exception as exc:
        return {
            "ok": False,
            "url": url,
            "canonicalUrl": canon,
            "platform": platform,
            "restrictedMedia": restricted,
            "metadataOnly": True,
            "error": f"Gagal membaca metadata publik: {type(exc).__name__}",
            "honestyNote": "Tidak dapat mengambil metadata publik URL tersebut saat ini.",
        }


def _extract_tiktok_public_ssr(soup: BeautifulSoup) -> dict[str, Any]:
    """Read public SSR metadata (caption, author, POI tag, text stickers) from TikTok HTML without downloading video."""
    sc = soup.find("script", id="__UNIVERSAL_DATA_FOR_REHYDRATION__")
    if not sc or not sc.string:
        return {}
    try:
        data = json.loads(sc.string)
        scope = data.get("__DEFAULT_SCOPE__") or {}
        detail = scope.get("webapp.video-detail") or {}
        item = (detail.get("itemInfo") or {}).get("itemStruct") or {}
        if not item:
            return {}

        desc = str(item.get("desc") or "").strip()
        author_obj = item.get("author") or {}
        uid = str(author_obj.get("uniqueId") or "").strip()
        nick = str(author_obj.get("nickname") or "").strip()
        author = f"@{uid} ({nick})" if uid and nick else (f"@{uid}" if uid else nick)

        poi = item.get("poi") or {}
        poi_parts = [
            str(poi.get(k) or "").strip()
            for k in ("name", "address", "city", "country")
            if poi.get(k)
        ]
        poi_text = f"Lokasi tertag TikTok: {', '.join(poi_parts)}" if poi_parts else ""

        stickers: list[str] = []
        for st in item.get("stickersOnItem") or []:
            if isinstance(st, dict):
                for txt in st.get("stickerText") or []:
                    clean = str(txt).strip()
                    if clean and clean not in stickers:
                        stickers.append(clean)
        stickers_text = f"Teks stiker publik: {' | '.join(stickers[:6])}" if stickers else ""

        title_line = desc.splitlines()[0][:180] if desc else (poi_parts[0] if poi_parts else "")
        return {
            "title": title_line,
            "description": desc,
            "author": author,
            "poiText": poi_text,
            "stickersText": stickers_text,
        }
    except Exception:
        return {}


def _meta(soup: BeautifulSoup, name: str) -> str:
    tag = soup.find("meta", attrs={"property": name}) or soup.find("meta", attrs={"name": name})
    if tag and tag.get("content"):
        return str(tag["content"]).strip()
    return ""


async def search_web_free(
    query: str,
    settings: Settings,
    *,
    limit: int = 5,
) -> dict[str, Any]:
    """
    Free-only web search (DuckDuckGo HTML lite -> Wikipedia OpenSearch fallback).
    Fail-closed if disabled or rate-limited; NEVER uses paid APIs.
    Query contains ONLY the minimal travel search terms (never chat history or user identity).
    """
    clean_query = re.sub(r"\s+", " ", (query or "").strip())[:160]
    if not clean_query:
        return {"available": False, "provider": None, "results": [], "notice": "Query kosong."}
    if not settings.web_search_enabled:
        return {
            "available": False,
            "provider": None,
            "results": [],
            "notice": "Pencarian web eksternal dimatikan di konfigurasi (WEB_SEARCH_ENABLED=false).",
        }

    headers = {
        "User-Agent": settings.web_user_agent,
        "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
    }
    results: list[dict[str, Any]] = []
    provider = "wikipedia_search"

    async with httpx.AsyncClient(timeout=12.0) as client:
        # 1. Try DuckDuckGo HTML first (works where not ISP-blocked)
        try:
            resp = await request_public_url(
                client,
                "POST",
                "https://html.duckduckgo.com/html/",
                data={"q": clean_query},
                headers=headers,
            )
            if resp.status_code == 200 and "anomaly-modal" not in resp.text.lower():
                soup = BeautifulSoup(resp.text, "html.parser")
                for res in soup.select(".result")[:limit]:
                    a_tag = res.select_one("a.result__a")
                    snip_tag = res.select_one(".result__snippet")
                    if not a_tag:
                        continue
                    href = str(a_tag.get("href") or "").strip()
                    title = a_tag.get_text(" ", strip=True)
                    snippet = snip_tag.get_text(" ", strip=True) if snip_tag else ""
                    if href.startswith("http"):
                        results.append(
                            {
                                "title": title[:200],
                                "url": href,
                                "snippet": snippet[:400],
                                "provider": "duckduckgo_html",
                            }
                        )
                if results:
                    provider = "duckduckgo_html"
        except Exception:
            pass

        # 2. Reliable free public fallback: Wikipedia Search API (with compliant User-Agent)
        if not results:
            try:
                w_resp = await request_public_url(
                    client,
                    "GET",
                    "https://en.wikipedia.org/w/api.php",
                    params={
                        "action": "query",
                        "list": "search",
                        "srsearch": clean_query,
                        "srlimit": limit,
                        "format": "json",
                    },
                    headers=headers,
                )
                if w_resp.status_code == 200:
                    provider = "wikipedia_search"
                    for item in (w_resp.json().get("query") or {}).get("search", [])[:limit]:
                        title = str(item.get("title") or "").strip()
                        raw_snip = BeautifulSoup(str(item.get("snippet") or ""), "html.parser").get_text(" ", strip=True)
                        if title:
                            results.append(
                                {
                                    "title": title[:200],
                                    "url": f"https://en.wikipedia.org/wiki/{quote_plus(title.replace(' ', '_'))}",
                                    "snippet": raw_snip[:400],
                                    "provider": provider,
                                }
                            )
            except Exception as exc:
                return {
                    "available": False,
                    "provider": None,
                    "results": [],
                    "notice": f"Pencarian web gratis tidak tersedia saat ini ({type(exc).__name__}). Informasi terbaru belum dapat diperiksa.",
                }

    if not results:
        return {
            "available": False,
            "provider": provider,
            "results": [],
            "notice": "Provider pencarian web gratis tidak mengembalikan hasil saat ini. Informasi terbaru belum dapat diperiksa.",
        }

    return {
        "available": True,
        "provider": provider,
        "results": results,
        "notice": f"Hasil dari pencarian gratis ({provider}). Selalu verifikasi jam buka/harga di tautan sumber.",
    }


async def geocode_place_nominatim(
    query: str,
    settings: Settings,
) -> dict[str, Any] | None:
    """
    Free OpenStreetMap Nominatim lookup (strictly 1 req/sec policy + honest attribution).
    Returns None if not found or disabled — NEVER fabricates coordinates.
    """
    global _LAST_NOMINATIM_TS
    if not settings.geocode_enabled or not query.strip():
        return None
    elapsed = time.monotonic() - _LAST_NOMINATIM_TS
    if elapsed < 1.1:
        await _async_sleep(1.1 - elapsed)
    _LAST_NOMINATIM_TS = time.monotonic()

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={"q": query.strip()[:160], "format": "jsonv2", "limit": 1, "addressdetails": 1},
                headers={"User-Agent": settings.web_user_agent},
            )
            if resp.status_code != 200:
                return None
            items = resp.json()
            if not items:
                return None
            top = items[0]
            return {
                "lat": float(top["lat"]),
                "lng": float(top["lon"]),
                "displayName": top.get("display_name", ""),
                "attribution": "OpenStreetMap Nominatim (ODbL)",
            }
    except Exception:
        return None


def build_maps_route_link(
    origin: dict[str, Any] | None,
    destination: dict[str, Any],
) -> str:
    """Generate a Google Maps directions URL using verified coordinates or place name+city."""
    def _fmt(loc: dict[str, Any]) -> str:
        if loc.get("lat") is not None and loc.get("lng") is not None:
            return f"{loc['lat']},{loc['lng']}"
        parts = [loc.get("name", ""), loc.get("city_name") or loc.get("cityName") or "", loc.get("country_name") or loc.get("countryName") or ""]
        return ", ".join(p for p in parts if p)

    dest_str = _fmt(destination)
    if origin:
        orig_str = _fmt(origin)
        if orig_str and dest_str:
            return f"https://www.google.com/maps/dir/?api=1&origin={quote_plus(orig_str)}&destination={quote_plus(dest_str)}&travelmode=transit"
    return f"https://www.google.com/maps/search/?api=1&query={quote_plus(dest_str)}"


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


async def estimate_segment_route(
    origin: dict[str, Any] | None,
    destination: dict[str, Any],
    settings: Settings,
) -> dict[str, Any]:
    """
    Provide route link and (only when verified coordinates exist) OSRM public estimate.
    If routing is unavailable or coordinates are missing, honestly states travel time is unverified.
    """
    route_url = build_maps_route_link(origin, destination)
    if (
        not origin
        or origin.get("lat") is None
        or origin.get("lng") is None
        or destination.get("lat") is None
        or destination.get("lng") is None
    ):
        return {
            "routeUrl": route_url,
            "travelTimeNote": "Waktu tempuh belum terverifikasi (koordinat lengkap belum tersedia; buka tautan peta untuk rute aktual).",
            "verified": False,
        }

    if settings.routing_enabled:
        try:
            coords_path = f"{origin['lng']},{origin['lat']};{destination['lng']},{destination['lat']}"
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"https://router.project-osrm.org/route/v1/driving/{coords_path}",
                    params={"overview": "false"},
                    headers={"User-Agent": settings.web_user_agent},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    routes = data.get("routes") or []
                    if routes:
                        dist_km = routes[0]["distance"] / 1000.0
                        dur_min = max(1, round(routes[0]["duration"] / 60.0))
                        return {
                            "routeUrl": route_url,
                            "travelTimeNote": f"Estimasi berkendara ~{dur_min} menit ({dist_km:.1f} km, sumber OSRM/OSM — cek tautan peta untuk transit).",
                            "verified": True,
                            "distanceKm": round(dist_km, 2),
                            "durationMinutes": dur_min,
                        }
        except Exception:
            pass

    dist = haversine_km(origin["lat"], origin["lng"], destination["lat"], destination["lng"])
    return {
        "routeUrl": route_url,
        "travelTimeNote": f"Jarak garis lurus ~{dist:.1f} km; waktu tempuh belum terverifikasi (routing eksternal tidak tersedia, gunakan tautan peta).",
        "verified": False,
    }


async def _async_sleep(seconds: float) -> None:
    import asyncio

    await asyncio.sleep(seconds)
