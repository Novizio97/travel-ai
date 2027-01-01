from __future__ import annotations

import asyncio
import math
import re
import sqlite3
from typing import Any

import httpx

from app.ai.ollama_router import LocalAIRouter
from app.config import Settings
from app.db.database import log_audit, new_id, utc_now_iso
from app.services.image_finder import (
    apply_place_cover_image,
    find_public_image_for_place,
    is_default_or_social_thumbnail,
)
from app.services.places_service import get_place
from app.services.url_safety import validate_public_url
from app.services.web_research import (
    fetch_public_url_metadata,
    geocode_place_nominatim,
    search_web_free,
)

_COORD_PATTERNS = (
    re.compile(r"@(-?\d+\.\d+),(-?\d+\.\d+)"),
    re.compile(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)"),
    re.compile(r"[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)"),
)

_SOCIAL_HOSTS = (
    "instagram.com",
    "instagr.am",
    "tiktok.com",
    "vt.tiktok.com",
    "vm.tiktok.com",
    "youtube.com",
    "youtu.be",
    "maps.app.goo.gl",
    "google.com",
)


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]{2,}", (text or "").lower()) if t not in {"the", "and", "store", "shop", "japan", "tokyo", "osaka"}}


def _category_matches_osm_tags(category: str | None, tags: dict[str, Any]) -> bool:
    cat = (category or "").lower()
    amenity = str(tags.get("amenity") or "").lower()
    tourism = str(tags.get("tourism") or "").lower()
    shop = str(tags.get("shop") or "").lower()
    if cat == "hotel":
        return tourism in ("hotel", "hostel", "guest_house", "apartment", "motel")
    if cat in ("restaurants", "cafes"):
        return amenity in ("restaurant", "cafe", "fast_food", "bar", "izakaya", "ice_cream", "bakery", "food_court") or shop in ("bakery", "pastry", "confectionery", "coffee")
    if cat == "shopping":
        return bool(shop)
    if cat in ("attractions", "local experiences"):
        return bool(tourism) or amenity in ("public_bath", "arts_centre", "museum", "cinema", "theatre") or bool(tags.get("leisure"))
    return True


def _assemble_osm_address(tags: dict[str, Any]) -> str | None:
    if tags.get("addr:full"):
        return str(tags["addr:full"]).strip()[:260]
    parts = [
        tags.get("addr:postcode"),
        tags.get("addr:province") or tags.get("addr:prefecture"),
        tags.get("addr:city"),
        tags.get("addr:suburb") or tags.get("addr:quarter") or tags.get("addr:neighbourhood"),
        tags.get("addr:street") or tags.get("addr:block_number"),
        tags.get("addr:housenumber"),
    ]
    joined = ", ".join(str(p).strip() for p in parts if p and str(p).strip())
    return joined[:260] if len(joined) >= 8 else None


async def fetch_overpass_poi_details(
    lat: float,
    lng: float,
    place_name: str,
    category: str | None,
    settings: Settings,
) -> dict[str, Any] | None:
    """Query free OpenStreetMap Overpass API around verified coordinates for exact POI tags."""
    if not settings.web_search_enabled:
        return None
    query = (
        f"[out:json][timeout:10];"
        f"(node(around:90,{lat:.6f},{lng:.6f})[name];"
        f"way(around:90,{lat:.6f},{lng:.6f})[name];);"
        f"out center tags 25;"
    )
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                "https://overpass-api.de/api/interpreter",
                data={"data": query},
                headers={"User-Agent": settings.web_user_agent},
            )
            if resp.status_code != 200:
                return None
            elements = resp.json().get("elements") or []
    except Exception:
        return None

    target_tokens = _tokens(place_name)
    best: tuple[float, dict[str, Any]] | None = None

    for el in elements:
        tags = el.get("tags") or {}
        if not tags:
            continue
        el_lat = el.get("lat") if el.get("lat") is not None else (el.get("center") or {}).get("lat")
        el_lng = el.get("lon") if el.get("lon") is not None else (el.get("center") or {}).get("lon")
        if el_lat is None or el_lng is None:
            continue
        dist = _haversine_m(lat, lng, float(el_lat), float(el_lng))

        names_blob = " ".join(
            str(tags.get(k) or "")
            for k in ("name", "name:en", "int_name", "official_name", "brand", "brand:en", "operator")
        )
        el_tokens = _tokens(names_blob)
        overlap = len(target_tokens & el_tokens) if target_tokens else 0
        cat_match = _category_matches_osm_tags(category, tags)

        # Strict matching to avoid grabbing an unrelated neighboring shop
        if overlap == 0 and not (dist <= 22.0 and cat_match):
            continue

        score = overlap * 100.0 + (20.0 if cat_match else 0.0) - dist * 0.5
        if best is None or score > best[0]:
            best = (score, {"tags": tags, "distanceM": round(dist, 1), "osmId": f"{el.get('type')}/{el.get('id')}"})

    if not best:
        return None

    tags = best[1]["tags"]
    website = tags.get("website") or tags.get("contact:website") or tags.get("url")
    if isinstance(website, str) and website.strip():
        ok, canon_web, _ = validate_public_url(website.strip(), resolve_dns=False)
        website = canon_web if ok else None
    else:
        website = None

    return {
        "osmId": best[1]["osmId"],
        "distanceM": best[1]["distanceM"],
        "name": tags.get("name:en") or tags.get("name"),
        "openingHours": tags.get("opening_hours"),
        "cuisine": tags.get("cuisine"),
        "shop": tags.get("shop"),
        "tourism": tags.get("tourism"),
        "amenity": tags.get("amenity"),
        "phone": tags.get("phone") or tags.get("contact:phone"),
        "website": website,
        "address": _assemble_osm_address(tags),
        "reservation": tags.get("reservation"),
        "sourceUrl": f"https://www.openstreetmap.org/{best[1]['osmId']}",
    }


_TEMPLATE_DESC_PREFIXES = (
    "akomodasi hotel",
    "tempat makan / restoran",
    "kafe (",
    "kafe di kawasan",
    "tempat belanja / toko",
    "destinasi wisata & tempat unik",
    "pengalaman lokal",
    "rekomendasi tempat",
)

_PREV_FALLBACK_RE = re.compile(
    r"^(?:Akomodasi hotel|Tempat makan / restoran|Kafe|Tempat belanja / toko|Destinasi wisata & tempat unik|Pengalaman lokal|Rekomendasi tempat)\s*(?:\(([^)]+)\))?\s*di kawasan",
    re.IGNORECASE,
)


def _is_generic_or_short_description(desc: str) -> bool:
    clean = (desc or "").strip()
    if len(clean) <= 36:
        return True
    low = clean.lower()
    if any(low.startswith(p) for p in _TEMPLATE_DESC_PREFIXES) and len(clean) <= 120:
        return True
    if "berada di sekitar area 9" in low or "tempat ini jam operasional tercatat" in low or "merupakan pilihan penginapan / akomodasi yang berlokasi di kawasan" in low:
        return True
    return False


def _pick_clean_street_hint(address: str, loc_text: str) -> str | None:
    if not address or len(address) < 12:
        return None
    if address.lower().startswith(("arisan", "small island")):
        return None
    for part in address.split(","):
        p = part.strip()
        if not p or len(p) < 4:
            continue
        if re.fullmatch(r"[\d\-〒\s]+", p):
            continue
        if p.lower() in loc_text.lower():
            continue
        return p[:60]
    return None


def build_factual_fallback_description(place: dict[str, Any], updates: dict[str, Any]) -> str | None:
    """
    Create a natural, warm, 100% factual 1-2 sentence Indonesian description strictly from stored
    place fields (name, category, existing brief note, foodType, district, city, country, hours, source)
    without inventing any unverified details.
    """
    existing = (place.get("description") or place.get("shortDescription") or "").strip()
    if not _is_generic_or_short_description(existing):
        return None

    name = (place.get("name") or "Tempat ini").strip()
    cat = place.get("category") or "Tempat"
    cat_id_map = {
        "Hotel": "pilihan akomodasi",
        "Restaurants": "tempat makan",
        "Cafes": "kafe",
        "Shopping": "toko & destinasi belanja",
        "Attractions": "destinasi menarik",
        "Local Experiences": "pengalaman lokal",
        "Other": "rekomendasi tempat",
    }
    cat_phrase = cat_id_map.get(cat, "rekomendasi tempat")
    district = (place.get("district") or "").strip()
    city = (place.get("cityName") or "").strip()
    country = (place.get("countryName") or "").strip()
    loc_parts = [p for p in [district, city, country] if p]
    loc_text = ", ".join(loc_parts)

    food_type = (updates.get("food_type") or place.get("foodType") or "").strip()
    hours = (updates.get("opening_hours") or place.get("openingHours") or "").strip()
    address = (updates.get("address") or place.get("address") or "").strip()
    sources = place.get("sources") or []
    src_platform = sources[0].get("platform") if sources and isinstance(sources[0], dict) else None

    # Recover original concise Excel note if previously wrapped by old template
    note_clean = existing
    m_prev = _PREV_FALLBACK_RE.match(existing)
    if m_prev:
        note_clean = (m_prev.group(1) or "").strip()
    elif (
        any(existing.lower().startswith(p) for p in _TEMPLATE_DESC_PREFIXES)
        or "merupakan pilihan penginapan / akomodasi" in existing.lower()
        or existing.lower() == name.lower()
    ):
        note_clean = ""

    # Sentence 1: natural identity + location
    if note_clean:
        s1 = (
            f"{name} adalah {cat_phrase} ({note_clean}) yang berada di kawasan {loc_text}."
            if loc_text
            else f"{name} adalah {cat_phrase} ({note_clean})."
        )
    elif food_type:
        s1 = (
            f"{name} merupakan {cat_phrase} bertema {food_type} di kawasan {loc_text}."
            if loc_text
            else f"{name} merupakan {cat_phrase} bertema {food_type}."
        )
    else:
        s1 = (
            f"{name} merupakan {cat_phrase} yang berlokasi di kawasan {loc_text}."
            if loc_text
            else f"{name} merupakan {cat_phrase}."
        )

    # Sentence 2: natural factual context strictly from verified stored fields
    street_hint = _pick_clean_street_hint(address, loc_text)
    if hours and street_hint:
        s2 = f"Berada di sekitar {street_hint} dengan jam operasional tercatat {hours}."
    elif hours and src_platform and src_platform != "Manual":
        s2 = f"Memiliki jam operasional tercatat {hours} dan tersimpan dari referensi {src_platform}."
    elif street_hint and src_platform and src_platform != "Manual":
        s2 = f"Berada di sekitar {street_hint} dan tersimpan dari referensi {src_platform}."
    elif street_hint:
        s2 = f"Lokasinya berada di sekitar {street_hint} dengan pin peta yang dapat dibuka langsung."
    elif src_platform and src_platform != "Manual":
        s2 = f"Tersimpan dalam koleksi pribadi dari referensi {src_platform} dan siap dilengkapi detailnya oleh AI lokal."
    else:
        s2 = "Detail lokasi dan jam operasional dapat dilengkapi secara berkala oleh AI lokal."

    summary = f"{s1} {s2}".strip()
    return summary[:300] if summary and summary != existing else None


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
    also_fetch_image: bool = False,
    actor_label: str = "dashboard",
) -> dict[str, Any]:
    """
    Fill missing Essential Details (coordinates, address, openingHours, priceRange,
    foodType, reservationRequired, shortDescription) using ONLY verified public sources
    (OSM Overpass, OSM Nominatim, official store websites, Wikipedia) + Local AI (Qwen3.5 4B).
    NEVER guesses unknown fields and NEVER overwrites rich user-populated fields.
    """
    place = get_place(conn, place_id)
    if not place:
        raise LookupError("Tempat tidak ditemukan.")

    updates: dict[str, Any] = {}
    provenance_entries: list[tuple[str, str, str, str | None]] = []
    context_blocks: list[str] = []
    web_sources_used: list[str] = []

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

    # 2. Query OpenStreetMap Overpass around verified coordinates for exact POI tags
    overpass_website: str | None = None
    if lat is not None and lng is not None:
        poi = await fetch_overpass_poi_details(lat, lng, place["name"], place.get("category"), settings)
        if poi:
            osm_url = poi["sourceUrl"]
            web_sources_used.append(osm_url)
            if poi.get("openingHours") and not place.get("openingHours"):
                updates["opening_hours"] = str(poi["openingHours"])[:220]
                provenance_entries.append(("opening_hours", updates["opening_hours"], "web", osm_url))
            if poi.get("cuisine") and not place.get("foodType"):
                cuisine_clean = str(poi["cuisine"]).replace(";", ", ").replace("_", " ").strip().title()[:120]
                updates["food_type"] = cuisine_clean
                provenance_entries.append(("food_type", cuisine_clean, "web", osm_url))
            elif poi.get("shop") and not place.get("foodType") and place.get("category") == "Shopping":
                shop_clean = str(poi["shop"]).replace("_", " ").strip().title()[:120]
                updates["food_type"] = shop_clean
                provenance_entries.append(("food_type", shop_clean, "web", osm_url))
            if poi.get("address") and not place.get("address") and "address" not in updates:
                updates["address"] = poi["address"]
                provenance_entries.append(("address", updates["address"], "web", osm_url))
            if poi.get("reservation") in ("yes", "required", "recommended") and place.get("reservationRequired") == "unknown":
                updates["reservation_required"] = "yes"
                provenance_entries.append(("reservation_required", "yes", "web", osm_url))
            elif poi.get("reservation") == "no" and place.get("reservationRequired") == "unknown":
                updates["reservation_required"] = "no"
                provenance_entries.append(("reservation_required", "no", "web", osm_url))
            if poi.get("website"):
                overpass_website = poi["website"]

            osm_summary_parts = [
                f"{k}={v}"
                for k, v in (
                    ("OSM Name", poi.get("name")),
                    ("Type", poi.get("amenity") or poi.get("tourism") or poi.get("shop")),
                    ("Cuisine", poi.get("cuisine")),
                    ("Opening Hours", poi.get("openingHours")),
                    ("Website", poi.get("website")),
                    ("Address", poi.get("address")),
                )
                if v
            ]
            if osm_summary_parts:
                context_blocks.append(f"[OpenStreetMap Overpass ({osm_url})]: " + "; ".join(osm_summary_parts))

    # 3. If we have verified coordinates but still no street address, reverse-geocode via OSM Nominatim
    if lat is not None and lng is not None and not place.get("address") and "address" not in updates:
        rev_addr = await reverse_geocode_nominatim(lat, lng, settings)
        if rev_addr:
            updates["address"] = rev_addr
            provenance_entries.append(("address", rev_addr, "web", "https://nominatim.openstreetmap.org"))

    # 4. Inspect official non-social source URL (from place sources or Overpass website)
    candidate_urls: list[str] = []
    if overpass_website:
        candidate_urls.append(overpass_website)
    for src in place.get("sources") or []:
        u = src.get("url")
        if u and not any(h in u.lower() for h in _SOCIAL_HOSTS):
            candidate_urls.append(u)

    for target_url in candidate_urls[:2]:
        meta = await fetch_public_url_metadata(target_url, settings)
        if not meta.get("blockedWall") and (meta.get("description") or meta.get("textExcerpt")):
            web_sources_used.append(meta.get("canonicalUrl") or target_url)
            excerpt = " | ".join(
                p for p in [meta.get("title"), meta.get("description"), (meta.get("textExcerpt") or "")[:450]] if p
            )
            context_blocks.append(f"[Official/Public Page ({target_url})]: {excerpt}")
            break

    # 5. Free web / Wikipedia search + Local Qwen3.5 4B extraction when fields or rich description are missing
    existing_desc = (place.get("description") or place.get("shortDescription") or "").strip()
    needs_better_desc = _is_generic_or_short_description(existing_desc)
    needs_web_fields = (
        any(
            not place.get(k) and db_k not in updates
            for k, db_k in (
                ("openingHours", "opening_hours"),
                ("priceRange", "price_range"),
                ("foodType", "food_type"),
            )
        )
        or place.get("reservationRequired") == "unknown"
        or needs_better_desc
    )

    if use_local_ai and needs_web_fields and settings.web_search_enabled:
        query = f"{place['name']} {place['cityName']} {place['countryName']}"
        web_res = await search_web_free(query, settings, limit=4)
        results = web_res.get("results") or []
        for r in results:
            if r.get("url") and r["url"] not in web_sources_used:
                web_sources_used.append(r["url"])
            context_blocks.append(f"- {r['title']} ({r['url']}): {r['snippet']}")

        if context_blocks:
            snippets = "\n".join(context_blocks[:6])
            system_prompt = (
                "Kamu adalah extractor detail tempat Travel AI (lokal). "
                "Ekstrak HANYA informasi yang secara eksplisit tertulis di sumber terverifikasi di bawah. "
                "DILARANG KERAS menebak jam buka, harga, atau alamat yang tidak tertulis di sumber — isi null jika tidak disebut. "
                "Untuk shortDescription, tulis 1-2 kalimat ringkas dalam bahasa Indonesia yang faktual menjelaskan tempat ini berdasarkan sumber terverifikasi dan catatan yang ada (maks 220 karakter), atau null jika sumber tidak relevan dengan tempat ini. "
                "Kembalikan JSON ketat: "
                '{"address": string|null, "openingHours": string|null, "priceRange": string|null, '
                '"foodType": string|null, "reservationRequired": "yes"|"no"|"unknown", "shortDescription": string|null}'
            )
            user_prompt = (
                f"Tempat: {place['name']} ({place.get('district') or ''}, {place['cityName']}, {place['countryName']})\n"
                f"Kategori: {place.get('category') or '-'}\n"
                f"Catatan saat ini: {existing_desc or '(kosong)'}\n"
                f"Sumber terverifikasi:\n{snippets}"
            )
            try:
                ai_res = await router.chat_json(
                    task_type="extraction",
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    num_predict=360,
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
                if res_req in ("yes", "no") and place.get("reservationRequired") == "unknown" and "reservation_required" not in updates:
                    updates["reservation_required"] = res_req
                    provenance_entries.append(("reservation_required", res_req, "web", src_url))

                desc_val = data.get("shortDescription")
                if isinstance(desc_val, str) and desc_val.strip() and needs_better_desc:
                    clean_d = desc_val.strip()[:300]
                    if len(clean_d) > len(existing_desc) and clean_d.lower() not in ("null", "none", "unknown"):
                        updates["description"] = clean_d
                        updates["short_description"] = clean_d[:200]
                        provenance_entries.append(("description", clean_d, "web", src_url))
            except Exception:
                pass

    # 6. If description is still missing or ultra-short (e.g., "Crape" or empty), build a strictly factual summary from stored attributes
    if "description" not in updates and needs_better_desc:
        factual_desc = build_factual_fallback_description(place, updates)
        if factual_desc:
            updates["description"] = factual_desc
            updates["short_description"] = factual_desc[:200]
            provenance_entries.append(("description", factual_desc, "user", None))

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
    else:
        # Mark checked timestamp so periodic scheduler rotates evenly across all places
        conn.execute("UPDATE places SET last_checked_at = ? WHERE id = ?", (now, place_id))

    # 7. Optional clean store/hotel photo lookup (never social video thumbnails)
    image_updated = False
    if also_fetch_image and is_default_or_social_thumbnail(place.get("coverImage")):
        refreshed = get_place(conn, place_id) or place
        img_res = await find_public_image_for_place(refreshed, settings)
        if img_res.get("found") and img_res.get("imageUrl"):
            apply_place_cover_image(
                conn,
                place_id,
                img_res["imageUrl"],
                source_note=img_res["sourceNote"],
                actor_label=actor_label,
            )
            updates["cover_image"] = img_res["imageUrl"]
            image_updated = True

    return {
        "updatedFields": list(updates.keys()),
        "imageUpdated": image_updated,
        "sourcesUsed": web_sources_used[:3],
        "place": get_place(conn, place_id),
    }
