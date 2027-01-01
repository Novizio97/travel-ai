from __future__ import annotations

import asyncio
import re
import sqlite3
from typing import Any

import httpx

from app.ai.ollama_router import LocalAIRouter
from app.config import Settings
from app.db.database import log_audit, new_id, utc_now_iso
from app.services.places_service import get_place
from app.services.url_safety import validate_public_url
from app.services.web_research import geocode_place_nominatim, search_web_free

_COORD_PATTERNS = (
    re.compile(r"@(-?\d+\.\d+),(-?\d+\.\d+)"),
    re.compile(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)"),
    re.compile(r"[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)"),
)


async def resolve_maps_url_coordinates(
    maps_url: str | None,
    settings: Settings,
) -> dict[str, Any] | None:
    """Follow public Google Maps short-link redirects to extract exact verified coordinates."""
    if not maps_url:
        return None
    ok, _, _ = validate_public_url(maps_url)
    if not ok:
        return None

    def _extract(u: str) -> tuple[float, float] | None:
        for pat in _COORD_PATTERNS:
            m = pat.search(u)
            if m:
                lat, lng = float(m.group(1)), float(m.group(2))
                if -90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0:
                    return lat, lng
        return None

    direct = _extract(maps_url)
    if direct:
        return {"lat": direct[0], "lng": direct[1], "finalUrl": maps_url}

    try:
        async with httpx.AsyncClient(
            timeout=10.0,
            follow_redirects=True,
            max_redirects=6,
            headers={"User-Agent": settings.web_user_agent},
        ) as client:
            resp = await client.get(maps_url)
            final_url = str(resp.url)
            coords = _extract(final_url)
            if coords:
                return {"lat": coords[0], "lng": coords[1], "finalUrl": final_url}
    except Exception:
        pass
    return None


async def reverse_geocode_nominatim(
    lat: float,
    lng: float,
    settings: Settings,
) -> str | None:
    if not settings.geocode_enabled:
        return None
    await asyncio.sleep(1.05)
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={"lat": lat, "lon": lng, "format": "jsonv2", "accept-language": "en"},
                headers={"User-Agent": settings.web_user_agent},
            )
            if resp.status_code == 200:
                disp = resp.json().get("display_name")
                if disp:
                    return str(disp)[:260]
    except Exception:
        pass
    return None


async def enrich_place_essential_details(
    conn: sqlite3.Connection,
    place_id: str,
    settings: Settings,
    router: LocalAIRouter,
    *,
    use_local_ai: bool = True,
    actor_label: str = "dashboard",
) -> dict[str, Any]:
    """
    Fill missing Essential Details (coordinates, address, openingHours, priceRange,
    foodType, reservationRequired, shortDescription) using ONLY verified public sources + Local AI (Qwen3.5 4B).
    NEVER guesses unknown fields and NEVER overwrites user-populated fields.
    """
    place = get_place(conn, place_id)
    if not place:
        raise LookupError("Tempat tidak ditemukan.")

    updates: dict[str, Any] = {}
    provenance_entries: list[tuple[str, str, str, str | None]] = []

    # 1. Resolve verified coordinates from existing mapsUrl (e.g. Excel maps.app.goo.gl hyperlink)
    lat = place["coordinates"]["lat"] if place.get("coordinates") else None
    lng = place["coordinates"]["lng"] if place.get("coordinates") else None
    if lat is None or lng is None:
        resolved = await resolve_maps_url_coordinates(place.get("mapsUrl"), settings)
        if resolved:
            lat, lng = resolved["lat"], resolved["lng"]
            updates["lat"] = lat
            updates["lng"] = lng
            provenance_entries.append(("coordinates", f"{lat:.5f},{lng:.5f}", "web", place.get("mapsUrl")))
        else:
            q_geo = ", ".join(p for p in [place["name"], place.get("district"), place["cityName"], place["countryName"]] if p)
            geo = await geocode_place_nominatim(q_geo, settings)
            if geo:
                lat, lng = geo["lat"], geo["lng"]
                updates["lat"] = lat
                updates["lng"] = lng
                if not place.get("mapsUrl"):
                    updates["maps_url"] = f"https://www.google.com/maps/search/?api=1&query={lat},{lng}"
                if not place.get("address") and geo.get("displayName"):
                    updates["address"] = geo["displayName"][:260]
                    provenance_entries.append(("address", updates["address"], "web", "https://nominatim.openstreetmap.org"))
                provenance_entries.append(("coordinates", f"{lat:.5f},{lng:.5f}", "web", "https://nominatim.openstreetmap.org"))

    # 2. If we have verified coordinates but no street address, reverse-geocode via OSM Nominatim
    if lat is not None and lng is not None and not place.get("address") and "address" not in updates:
        rev_addr = await reverse_geocode_nominatim(lat, lng, settings)
        if rev_addr:
            updates["address"] = rev_addr
            provenance_entries.append(("address", rev_addr, "web", "https://nominatim.openstreetmap.org"))

    # 3. Free web search + Local Qwen3.5 4B extraction for opening hours, price range, food type, reservation, description
    needs_web_fields = any(
        not place.get(k)
        for k in ("openingHours", "priceRange", "foodType", "description")
    ) or place.get("reservationRequired") == "unknown"

    web_sources_used: list[str] = []
    if use_local_ai and needs_web_fields and settings.web_search_enabled:
        query = f"{place['name']} {place['cityName']} opening hours price address menu"
        web_res = await search_web_free(query, settings, limit=5)
        results = web_res.get("results") or []
        if results:
            snippets = "\n".join(
                f"- {r['title']} ({r['url']}): {r['snippet']}" for r in results
            )
            web_sources_used = [r["url"] for r in results if r.get("url")]
            system_prompt = (
                "Kamu adalah extractor detail tempat Travel AI (lokal). "
                "Ekstrak HANYA informasi yang secara eksplisit tertulis di potongan sumber web di bawah. "
                "DILARANG KERAS menebak jam buka, harga, atau alamat yang tidak tertulis di sumber — isi null jika tidak disebut. "
                "Kembalikan JSON ketat: "
                '{"address": string|null, "openingHours": string|null, "priceRange": string|null, '
                '"foodType": string|null, "reservationRequired": "yes"|"no"|"unknown", "shortDescription": string|null}'
            )
            user_prompt = (
                f"Tempat: {place['name']} ({place.get('district') or ''}, {place['cityName']}, {place['countryName']})\n"
                f"Kategori: {place.get('category') or '-'}\n"
                f"Sumber web:\n{snippets}"
            )
            try:
                ai_res = await router.chat_json(
                    task_type="extraction",
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    num_predict=320,
                )
                data = ai_res.get("data") or {}
                src_url = web_sources_used[0] if web_sources_used else None

                field_pairs = [
                    ("address", "address", "address"),
                    ("openingHours", "openingHours", "opening_hours"),
                    ("priceRange", "priceRange", "price_range"),
                    ("foodType", "foodType", "food_type"),
                ]
                for json_key, place_key, db_col in field_pairs:
                    val = data.get(json_key)
                    if isinstance(val, str) and val.strip() and not place.get(place_key) and db_col not in updates:
                        clean = val.strip()[:260]
                        if clean.lower() not in ("null", "none", "unknown", "n/a", "tidak diketahui"):
                            updates[db_col] = clean
                            provenance_entries.append((db_col, clean, "web", src_url))

                res_req = data.get("reservationRequired")
                if res_req in ("yes", "no") and place.get("reservationRequired") == "unknown":
                    updates["reservation_required"] = res_req
                    provenance_entries.append(("reservation_required", res_req, "web", src_url))

                desc_val = data.get("shortDescription")
                if isinstance(desc_val, str) and desc_val.strip() and not place.get("description"):
                    clean_d = desc_val.strip()[:300]
                    if clean_d.lower() not in ("null", "none", "unknown"):
                        updates["description"] = clean_d
                        updates["short_description"] = clean_d[:180]
                        provenance_entries.append(("description", clean_d, "web", src_url))
            except Exception:
                pass

    now = utc_now_iso()
    if updates:
        sets = [f"{col} = ?" for col in updates.keys()]
        sets.extend(["updated_at = ?", "last_checked_at = ?"])
        params = list(updates.values()) + [now, now, place_id]
        conn.execute(f"UPDATE places SET {', '.join(sets)} WHERE id = ?", params)

        for fname, fval, stype, surl in provenance_entries:
            conn.execute(
                """
                INSERT INTO place_field_provenance (
                    id, place_id, field_name, value_snapshot, source_type, source_url, confidence, verified, checked_at, updated_by
                ) VALUES (?, ?, ?, ?, ?, ?, 0.8, 0, ?, ?)
                """,
                (new_id("prv"), place_id, fname, fval[:500], stype, surl, now, actor_label),
            )

        log_audit(
            conn,
            actor_label=actor_label,
            actor_source="dashboard",
            action="place.enriched",
            entity_type="place",
            entity_id=place_id,
            details={"updatedFields": list(updates.keys()), "sources": web_sources_used[:3]},
        )

    return {
        "updatedFields": list(updates.keys()),
        "sourcesUsed": web_sources_used[:3],
        "place": get_place(conn, place_id),
    }
