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
    headers = {
        "User-Agent": settings.web_user_agent,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "id,en-US;q=0.9,en;q=0.8",
    }

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, max_redirects=5
        ) as client:
            # For TikTok, try official public oEmbed endpoint first (metadata only, no video download)
            oembed_data: dict[str, Any] = {}
            if "tiktok.com" in url.lower():
                try:
                    oe = await client.get(
                        "https://www.tiktok.com/oembed",
                        params={"url": url},
                        headers=headers,
                    )
                    if oe.status_code == 200:
                        oembed_data = oe.json()
                except Exception:
                    pass

            resp = await client.get(url, headers=headers)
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

            html = resp.text[:250_000]
            soup = BeautifulSoup(html, "html.parser")
            title = (
                oembed_data.get("title")
                or _meta(soup, "og:title")
                or (soup.title.string.strip() if soup.title and soup.title.string else "")
            )
            description = (
                _meta(soup, "og:description")
                or _meta(soup, "description")
                or ""
            )
            author = oembed_data.get("author_name") or _meta(soup, "author") or ""

            # Detect login/captcha wall honestly without trying to bypass
            lower_html = html.lower()
            blocked_wall = any(
                marker in lower_html
                for marker in (
                    "captcha",
                    "verify you are human",
                    "log in to instagram",
                    "login • instagram",
                    "sign in to continue",
                )
            )

            snippet_parts = [p for p in [title, description] if p]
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
    provider = "duckduckgo_html"

    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.post(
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
                                "provider": provider,
                            }
                        )
            if not results:
                # Secondary free public provider: Wikipedia OpenSearch (no key, non-commercial)
                provider = "wikipedia_opensearch"
                w_resp = await client.get(
                    "https://en.wikipedia.org/w/api.php",
                    params={
                        "action": "opensearch",
                        "search": clean_query,
                        "limit": limit,
                        "namespace": 0,
                        "format": "json",
                    },
                    headers=headers,
                )
                if w_resp.status_code == 200:
                    payload = w_resp.json()
                    if isinstance(payload, list) and len(payload) >= 4:
                        titles, descs, urls = payload[1], payload[2], payload[3]
                        for t, d, u in zip(titles, descs, urls):
                            results.append(
                                {
                                    "title": str(t)[:200],
                                    "url": str(u),
                                    "snippet": str(d)[:400],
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
