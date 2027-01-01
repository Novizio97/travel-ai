from __future__ import annotations

import json
import math
import re
import sqlite3
from typing import Any

from app.db.database import log_audit, new_id, utc_now_iso
from app.services.url_safety import canonicalize_url, detect_platform

CATEGORY_MAP = {
    "restaurants": "Restaurants",
    "restaurant": "Restaurants",
    "restoran": "Restaurants",
    "tempat makan": "Restaurants",
    "cafes": "Cafes",
    "cafe": "Cafes",
    "kafe": "Cafes",
    "shopping": "Shopping",
    "belanja": "Shopping",
    "attractions": "Attractions",
    "tempat unik": "Attractions",
    "tempat menarik": "Attractions",
    "local experiences": "Local Experiences",
    "hotel": "Hotel",
    "hotels": "Hotel",
    "other": "Other",
}

COUNTRY_ALIASES = {
    "jepang": ("japan", "Japan"),
    "japan": ("japan", "Japan"),
    "korea selatan": ("south-korea", "South Korea"),
    "south korea": ("south-korea", "South Korea"),
    "korea": ("south-korea", "South Korea"),
    "thailand": ("thailand", "Thailand"),
    "taiwan": ("taiwan", "Taiwan"),
    "singapura": ("singapore", "Singapore"),
    "singapore": ("singapore", "Singapore"),
    "hong kong": ("hong-kong", "Hong Kong"),
    "indonesia": ("indonesia", "Indonesia"),
    "malaysia": ("malaysia", "Malaysia"),
    "vietnam": ("vietnam", "Vietnam"),
    "china": ("china", "China"),
}

DEFAULT_CITY_IMAGES = {
    "tokyo": "/src/assets/images/city_tokyo.jpg",
    "seoul": "/src/assets/images/city_seoul.jpg",
    "bangkok": "/src/assets/images/city_bangkok.jpg",
    "taipei": "/src/assets/images/city_taipei.jpg",
    "singapore": "/src/assets/images/city_singapore.jpg",
    "osaka": "/src/assets/images/city_osaka.jpg",
    "kyoto": "/src/assets/images/city_kyoto.jpg",
    "fukuoka": "/src/assets/images/city_fukuoka.jpg",
    "sapporo": "/src/assets/images/city_sapporo.jpg",
    "yokohama": "/src/assets/images/city_yokohama.jpg",
    "hong-kong": "/src/assets/images/city_hong_kong.jpg",
    "kuala-lumpur": "/src/assets/images/city_kuala_lumpur.jpg",
    "penang": "/src/assets/images/city_penang.jpg",
    "hanoi": "/src/assets/images/city_hanoi.jpg",
    "ho-chi-minh-city": "/src/assets/images/city_hcmc.jpg",
    "da-nang": "/src/assets/images/city_danang.jpg",
    "bali": "/src/assets/images/city_bali.jpg",
    "yogyakarta": "/src/assets/images/city_jogja.jpg",
    "jogja": "/src/assets/images/city_jogja.jpg",
    "bandung": "/src/assets/images/city_bandung.jpg",
    "kawasaki": "/src/assets/images/city_kawasaki.jpg",
}
FALLBACK_COVER_IMAGE = "/src/assets/images/country_japan.jpg"


def slugify(value: str) -> str:
    cleaned = re.sub(r"\([^)]*\)", "", value or "").strip().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")
    return slug or "unknown"


def normalize_country(country_name: str) -> tuple[str, str]:
    raw = (country_name or "").strip()
    if not raw:
        return "", ""
    key = re.sub(r"\([^)]*\)", "", raw).strip().lower()
    if key in COUNTRY_ALIASES:
        return COUNTRY_ALIASES[key]
    return slugify(raw), raw


def normalize_category(category: str | None) -> str | None:
    if not category:
        return None
    key = category.strip().lower()
    if not key:
        return None
    return CATEGORY_MAP.get(key, category.strip())


def normalize_name_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (name or "").lower()).strip()


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def validate_required_identity(name: str | None, country_name: str | None, city_name: str | None) -> list[str]:
    missing: list[str] = []
    if not (name or "").strip():
        missing.append("name")
    if not (country_name or "").strip():
        missing.append("countryName")
    if not (city_name or "").strip():
        missing.append("cityName")
    return missing


def _default_cover_for_city(city_slug: str, country_slug: str) -> str:
    if city_slug in DEFAULT_CITY_IMAGES:
        return DEFAULT_CITY_IMAGES[city_slug]
    if country_slug == "japan":
        return DEFAULT_CITY_IMAGES["tokyo"]
    if country_slug == "south-korea":
        return DEFAULT_CITY_IMAGES["seoul"]
    if country_slug == "thailand":
        return DEFAULT_CITY_IMAGES["bangkok"]
    if country_slug == "taiwan":
        return DEFAULT_CITY_IMAGES["taipei"]
    if country_slug == "singapore":
        return DEFAULT_CITY_IMAGES["singapore"]
    if country_slug == "malaysia":
        return DEFAULT_CITY_IMAGES["kuala-lumpur"]
    if country_slug == "vietnam":
        return DEFAULT_CITY_IMAGES["hanoi"]
    if country_slug == "indonesia":
        return DEFAULT_CITY_IMAGES["bali"]
    return FALLBACK_COVER_IMAGE


def serialize_place(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    sources_rows = conn.execute(
        """
        SELECT id, platform, label, url, canonical_url, note, strength, fetched_at, created_at
        FROM place_sources WHERE place_id = ? ORDER BY created_at ASC
        """,
        (row["id"],),
    ).fetchall()
    prov_rows = conn.execute(
        """
        SELECT id, field_name, value_snapshot, source_type, source_url, confidence, verified, checked_at, updated_by
        FROM place_field_provenance WHERE place_id = ? ORDER BY checked_at DESC
        """,
        (row["id"],),
    ).fetchall()

    try:
        gallery = json.loads(row["gallery_images_json"] or "[]")
        if not isinstance(gallery, list) or not gallery:
            gallery = [row["cover_image"] or _default_cover_for_city(row["city_slug"], row["country_slug"])]
    except Exception:
        gallery = [row["cover_image"] or FALLBACK_COVER_IMAGE]

    cover = row["cover_image"] or gallery[0]
    coords = (
        {"lat": float(row["lat"]), "lng": float(row["lng"])}
        if row["lat"] is not None and row["lng"] is not None
        else None
    )

    return {
        "id": row["id"],
        "name": row["name"],
        "category": row["category"],
        "foodType": row["food_type"],
        "countrySlug": row["country_slug"],
        "countryName": row["country_name"],
        "citySlug": row["city_slug"],
        "cityName": row["city_name"],
        "district": row["district"],
        "shortDescription": row["short_description"],
        "description": row["description"],
        "address": row["address"],
        "openingHours": row["opening_hours"],
        "menuPriceInfo": row["price_range"],
        "priceRange": row["price_range"],
        "reservationRequired": row["reservation_required"],
        "coordinates": coords,
        "mapsUrl": row["maps_url"],
        "coverImage": cover,
        "galleryImages": gallery,
        "sources": [
            {
                "id": s["id"],
                "platform": s["platform"],
                "label": s["label"],
                "url": s["url"],
                "canonicalUrl": s["canonical_url"],
                "note": s["note"],
                "strength": s["strength"],
                "fetchedAt": s["fetched_at"],
            }
            for s in sources_rows
        ],
        "provenance": [
            {
                "id": p["id"],
                "fieldName": p["field_name"],
                "valueSnapshot": p["value_snapshot"],
                "sourceType": p["source_type"],
                "sourceUrl": p["source_url"],
                "confidence": p["confidence"],
                "verified": bool(p["verified"]),
                "checkedAt": p["checked_at"],
                "updatedBy": p["updated_by"],
            }
            for p in prov_rows
        ],
        "inCollection": bool(row["in_collection"]),
        "isSaved": bool(row["is_saved"]),
        "verificationStatus": row["verification_status"],
        "lastCheckedAt": row["last_checked_at"],
        "addedAtLabel": row["created_at"][:10] if row["created_at"] else "Local record",
        "addedOrder": int(row["added_order"] or 1),
        "dataOrigin": "local-collection" if row["data_origin"] != "design-preview" else "design-preview",
        "rawDataOrigin": row["data_origin"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def list_places(
    conn: sqlite3.Connection,
    *,
    query: str | None = None,
    country_slug: str | None = None,
    city_slug: str | None = None,
    category: str | None = None,
    saved_only: bool = False,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if country_slug and country_slug != "all":
        clauses.append("country_slug = ?")
        params.append(country_slug)
    if city_slug and city_slug != "all":
        clauses.append("city_slug = ?")
        params.append(city_slug)
    if category and category != "all":
        clauses.append("category = ?")
        params.append(normalize_category(category))
    if saved_only:
        clauses.append("is_saved = 1")
    if query and query.strip():
        like = f"%{query.strip().lower()}%"
        clauses.append(
            "(LOWER(name) LIKE ? OR LOWER(city_name) LIKE ? OR LOWER(country_name) LIKE ? "
            "OR LOWER(COALESCE(district,'')) LIKE ? OR LOWER(COALESCE(food_type,'')) LIKE ? "
            "OR LOWER(COALESCE(description,'')) LIKE ?)"
        )
        params.extend([like, like, like, like, like, like])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"SELECT * FROM places {where_sql} ORDER BY added_order DESC, created_at DESC",
        params,
    ).fetchall()
    return [serialize_place(conn, r) for r in rows]


def get_place(conn: sqlite3.Connection, place_id: str) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
    if not row:
        return None
    return serialize_place(conn, row)


def find_duplicate_candidates(
    conn: sqlite3.Connection,
    *,
    name: str,
    city_name: str,
    country_name: str,
    source_urls: list[str] | None = None,
    embedding: list[float] | None = None,
    address: str | None = None,
) -> dict[str, Any]:
    """
    Deterministic dedupe check:
    - Strong auto-merge match: exact canonical URL OR normalized name, city and country,
      unless both records have different addresses.
    - Review candidate (never auto-merged silently): partial name token overlap in same city/country
      OR embedding cosine similarity >= 0.84.
    """
    address_key = normalize_name_key(address or "")
    canon_urls = {canonicalize_url(u) for u in (source_urls or []) if u and u.strip()}
    if canon_urls:
        placeholders = ",".join("?" for _ in canon_urls)
        url_matches = conn.execute(
            f"""
            SELECT DISTINCT p.id, p.name, p.city_name, p.country_name, p.address
            FROM place_sources s
            JOIN places p ON p.id = s.place_id
            WHERE s.canonical_url IN ({placeholders})
            ORDER BY p.id
            """,
            list(canon_urls),
        ).fetchall()
        url_match = next((
            row for row in url_matches
            if not (address_key and row["address"] and normalize_name_key(row["address"]) != address_key)
        ), None)
        if url_match:
            return {
                "matchType": "strong_url",
                "matchedPlaceId": url_match["id"],
                "matchedPlaceName": url_match["name"],
                "candidates": [dict(url_match)],
            }

    norm_name = normalize_name_key(name)
    city_slug = slugify(city_name)
    country_slug, _ = normalize_country(country_name)

    rows = conn.execute(
        "SELECT id, name, city_slug, city_name, country_slug, country_name, address, embedding_json FROM places"
    ).fetchall()

    review_candidates: list[dict[str, Any]] = []
    name_tokens = set(norm_name.split())

    for row in rows:
        existing_norm = normalize_name_key(row["name"])
        same_local_name = (
            norm_name and existing_norm == norm_name and row["city_slug"] == city_slug
            and row["country_slug"] == country_slug
        )
        different_address = address_key and row["address"] and normalize_name_key(row["address"]) != address_key
        if same_local_name and not different_address:
            return {
                "matchType": "strong_name_city",
                "matchedPlaceId": row["id"],
                "matchedPlaceName": row["name"],
                "candidates": [{"id": row["id"], "name": row["name"], "city_name": row["city_name"]}],
            }

        score = 0.0
        reasons: list[str] = []
        if same_local_name and different_address:
            score = 1.0
            reasons.append("nama sama, alamat berbeda (kemungkinan cabang lain)")
        if norm_name and existing_norm and row["country_slug"] == country_slug:
            existing_tokens = set(existing_norm.split())
            if name_tokens and existing_tokens:
                jaccard = len(name_tokens & existing_tokens) / max(1, len(name_tokens | existing_tokens))
                if jaccard >= 0.55 or (len(norm_name) >= 5 and (norm_name in existing_norm or existing_norm in norm_name)):
                    score = max(score, jaccard)
                    reasons.append("kemiripan nama/lokasi")

        if embedding and row["embedding_json"]:
            try:
                existing_vec = json.loads(row["embedding_json"])
                sim = cosine_similarity(embedding, existing_vec)
                if sim >= 0.84:
                    score = max(score, sim)
                    reasons.append(f"kemiripan embedding ({sim:.2f})")
            except Exception:
                pass

        if reasons:
            review_candidates.append(
                {
                    "id": row["id"],
                    "name": row["name"],
                    "cityName": row["city_name"],
                    "countryName": row["country_name"],
                    "score": round(score, 3),
                    "reasons": reasons,
                }
            )

    review_candidates.sort(key=lambda c: c["score"], reverse=True)
    return {
        "matchType": "review_candidate" if review_candidates else "none",
        "matchedPlaceId": review_candidates[0]["id"] if review_candidates else None,
        "matchedPlaceName": review_candidates[0]["name"] if review_candidates else None,
        "candidates": review_candidates[:5],
    }


def add_source_to_place(
    conn: sqlite3.Connection,
    place_id: str,
    *,
    platform: str | None = None,
    label: str,
    url: str | None = None,
    note: str | None = None,
    strength: str = "clue",
) -> dict[str, Any]:
    clean_url = (url or "").strip() or None
    canon = canonicalize_url(clean_url) if clean_url else None
    if canon:
        existing = conn.execute(
            "SELECT id, platform, label, url, note, strength FROM place_sources WHERE place_id = ? AND canonical_url = ?",
            (place_id, canon),
        ).fetchone()
        if existing:
            return dict(existing)

    src_id = new_id("src")
    resolved_platform = platform or detect_platform(clean_url)
    conn.execute(
        """
        INSERT INTO place_sources (id, place_id, platform, label, url, canonical_url, note, strength, fetched_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            src_id,
            place_id,
            resolved_platform,
            label or f"{resolved_platform} reference",
            clean_url,
            canon,
            note,
            strength if strength in ("strong", "clue", "manual") else "clue",
            utc_now_iso(),
        ),
    )
    conn.execute(
        "UPDATE places SET updated_at = ?, last_checked_at = ? WHERE id = ?",
        (utc_now_iso(), utc_now_iso(), place_id),
    )
    return {
        "id": src_id,
        "platform": resolved_platform,
        "label": label,
        "url": clean_url,
        "canonicalUrl": canon,
        "note": note,
        "strength": strength,
    }


def create_or_merge_place(
    conn: sqlite3.Connection,
    payload: dict[str, Any],
    *,
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
    source_type: str = "manual",
    allow_strong_merge: bool = True,
    embedding: list[float] | None = None,
) -> dict[str, Any]:
    name = (payload.get("name") or "").strip()
    country_raw = (payload.get("countryName") or payload.get("country_name") or "").strip()
    city_name = (payload.get("cityName") or payload.get("city_name") or "").strip()

    missing = validate_required_identity(name, country_raw, city_name)
    if missing:
        raise ValueError(f"Field wajib belum lengkap (perlu klarifikasi): {', '.join(missing)}")

    country_slug, country_name = normalize_country(country_raw)
    city_slug = slugify(city_name)
    category = normalize_category(payload.get("category"))

    incoming_sources = payload.get("sources") or []
    source_urls = [s.get("url") for s in incoming_sources if isinstance(s, dict) and s.get("url")]

    dedupe = find_duplicate_candidates(
        conn,
        name=name,
        city_name=city_name,
        country_name=country_name,
        source_urls=source_urls,
        embedding=embedding,
        address=payload.get("address"),
    )

    if allow_strong_merge and dedupe["matchType"] in ("strong_url", "strong_name_city"):
        target_id = dedupe["matchedPlaceId"]
        added_sources = []
        for s in incoming_sources:
            if isinstance(s, dict):
                added_sources.append(
                    add_source_to_place(
                        conn,
                        target_id,
                        platform=s.get("platform"),
                        label=s.get("label") or f"{detect_platform(s.get('url'))} source",
                        url=s.get("url"),
                        note=s.get("note"),
                        strength=s.get("strength", "strong" if source_type == "manual" else "clue"),
                    )
                )
        # Never silently overwrite existing non-empty fields on merge!
        log_audit(
            conn,
            actor_label=actor_label,
            actor_source=actor_source,
            action="place.auto_merged_source",
            entity_type="place",
            entity_id=target_id,
            details={"matchType": dedupe["matchType"], "addedSources": len(added_sources)},
        )
        return {
            "action": "merged_source",
            "place": get_place(conn, target_id),
            "dedupe": dedupe,
        }

    max_order_row = conn.execute("SELECT COALESCE(MAX(added_order), 0) AS m FROM places").fetchone()
    next_order = int(max_order_row["m"] or 0) + 1
    place_id = (payload.get("id") or "").strip() or new_id("plc")
    if conn.execute("SELECT 1 FROM places WHERE id = ?", (place_id,)).fetchone():
        place_id = new_id("plc")

    cover_image = (payload.get("coverImage") or "").strip() or _default_cover_for_city(city_slug, country_slug)
    gallery = payload.get("galleryImages") or [cover_image]
    if not isinstance(gallery, list) or not gallery:
        gallery = [cover_image]

    coords = payload.get("coordinates") or {}
    lat = payload.get("lat", coords.get("lat") if isinstance(coords, dict) else None)
    lng = payload.get("lng", coords.get("lng") if isinstance(coords, dict) else None)
    if lat is not None and lng is not None:
        lat = float(lat)
        lng = float(lng)
    else:
        lat = None
        lng = None

    maps_url = (payload.get("mapsUrl") or "").strip() or None
    if not maps_url and lat is not None and lng is not None:
        maps_url = f"https://www.google.com/maps/search/?api=1&query={lat},{lng}"

    reservation_req = payload.get("reservationRequired", "unknown")
    if reservation_req not in ("unknown", "yes", "no"):
        reservation_req = "unknown"

    verification_status = payload.get("verificationStatus")
    if verification_status not in ("verified", "needs_clarification", "needs_review"):
        verification_status = "verified" if source_type == "manual" else "needs_review"

    now_iso = utc_now_iso()
    conn.execute(
        """
        INSERT INTO places (
            id, name, category, food_type, country_slug, country_name, city_slug, city_name,
            district, address, lat, lng, maps_url, short_description, description,
            opening_hours, price_range, reservation_required, cover_image, gallery_images_json,
            in_collection, is_saved, verification_status, data_origin, embedding_json,
            last_checked_at, added_order, created_at, updated_at
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?
        )
        """,
        (
            place_id,
            name,
            category,
            (payload.get("foodType") or "").strip() or None,
            country_slug,
            country_name,
            city_slug,
            city_name,
            (payload.get("district") or "").strip() or None,
            (payload.get("address") or "").strip() or None,
            lat,
            lng,
            maps_url,
            (payload.get("shortDescription") or "").strip() or None,
            (payload.get("description") or "").strip() or None,
            (payload.get("openingHours") or "").strip() or None,
            (payload.get("priceRange") or payload.get("menuPriceInfo") or "").strip() or None,
            reservation_req,
            cover_image,
            json.dumps(gallery, ensure_ascii=False),
            1 if payload.get("inCollection", True) else 0,
            1 if payload.get("isSaved", False) else 0,
            verification_status,
            payload.get("dataOrigin") or source_type,
            json.dumps(embedding) if embedding else None,
            now_iso,
            next_order,
            now_iso,
            now_iso,
        ),
    )

    if incoming_sources:
        for s in incoming_sources:
            if isinstance(s, dict):
                add_source_to_place(
                    conn,
                    place_id,
                    platform=s.get("platform"),
                    label=s.get("label") or f"{detect_platform(s.get('url'))} source",
                    url=s.get("url"),
                    note=s.get("note"),
                    strength=s.get("strength", "manual" if source_type == "manual" else "clue"),
                )
    else:
        add_source_to_place(
            conn,
            place_id,
            platform="Manual" if source_type == "manual" else "Telegram",
            label="Input manual dashboard" if source_type == "manual" else "Dicatat oleh Travel AI",
            url=None,
            note=f"Ditambahkan oleh {actor_label}",
            strength="manual" if source_type == "manual" else "clue",
        )

    # Record field provenance for every populated field (never inventing unknown fields)
    tracked_fields = {
        "name": name,
        "country_name": country_name,
        "city_name": city_name,
        "category": category,
        "food_type": payload.get("foodType"),
        "district": payload.get("district"),
        "address": payload.get("address"),
        "opening_hours": payload.get("openingHours"),
        "price_range": payload.get("priceRange") or payload.get("menuPriceInfo"),
        "reservation_required": reservation_req if reservation_req != "unknown" else None,
        "description": payload.get("description"),
    }
    primary_source_url = source_urls[0] if source_urls else None
    for fname, fval in tracked_fields.items():
        if fval is not None and str(fval).strip():
            conn.execute(
                """
                INSERT INTO place_field_provenance (
                    id, place_id, field_name, value_snapshot, source_type, source_url,
                    confidence, verified, checked_at, updated_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    new_id("prv"),
                    place_id,
                    fname,
                    str(fval).strip()[:500],
                    source_type,
                    primary_source_url,
                    1.0 if source_type == "manual" else 0.7,
                    1 if source_type == "manual" else 0,
                    now_iso,
                    actor_label,
                ),
            )

    review_item_id = None
    if dedupe["matchType"] == "review_candidate" and dedupe["candidates"]:
        review_item_id = new_id("rev")
        top = dedupe["candidates"][0]
        conn.execute(
            """
            INSERT INTO review_items (
                id, item_type, status, target_place_id, candidate_place_id, title, summary, payload_json
            ) VALUES (?, 'duplicate_place', 'pending', ?, ?, ?, ?, ?)
            """,
            (
                review_item_id,
                top["id"],
                place_id,
                f"Kemungkinan duplikat: {name} ↔ {top['name']}",
                f"Terdeteksi kemiripan ({', '.join(top['reasons'])}) dengan tempat yang sudah tersimpan. Tinjau untuk gabungkan atau biarkan terpisah.",
                json.dumps({"dedupe": dedupe, "newPlaceId": place_id}, ensure_ascii=False),
            ),
        )

    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="place.created",
        entity_type="place",
        entity_id=place_id,
        details={"name": name, "city": city_name, "country": country_name, "reviewItemId": review_item_id},
    )
    return {
        "action": "created",
        "place": get_place(conn, place_id),
        "dedupe": dedupe,
        "reviewItemId": review_item_id,
    }


def update_place(
    conn: sqlite3.Connection,
    place_id: str,
    updates: dict[str, Any],
    *,
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any] | None:
    existing = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
    if not existing:
        return None

    col_map = {
        "name": "name",
        "category": "category",
        "foodType": "food_type",
        "district": "district",
        "address": "address",
        "mapsUrl": "maps_url",
        "shortDescription": "short_description",
        "description": "description",
        "openingHours": "opening_hours",
        "priceRange": "price_range",
        "menuPriceInfo": "price_range",
        "reservationRequired": "reservation_required",
        "coverImage": "cover_image",
        "verificationStatus": "verification_status",
    }

    sets: list[str] = []
    params: list[Any] = []
    changed_fields: dict[str, Any] = {}

    if "countryName" in updates and updates["countryName"] is not None:
        c_slug, c_name = normalize_country(str(updates["countryName"]))
        if not c_name:
            raise ValueError("countryName tidak boleh kosong.")
        sets.extend(["country_slug = ?", "country_name = ?"])
        params.extend([c_slug, c_name])
        changed_fields["country_name"] = c_name

    if "cityName" in updates and updates["cityName"] is not None:
        city_val = str(updates["cityName"]).strip()
        if not city_val:
            raise ValueError("cityName tidak boleh kosong.")
        sets.extend(["city_slug = ?", "city_name = ?"])
        params.extend([slugify(city_val), city_val])
        changed_fields["city_name"] = city_val

    for key, col in col_map.items():
        if key not in updates:
            continue
        val = updates[key]
        if key == "name":
            val = str(val or "").strip()
            if not val:
                raise ValueError("name tidak boleh kosong.")
        elif key == "category":
            val = normalize_category(val)
        elif key == "reservationRequired":
            if val not in ("unknown", "yes", "no"):
                val = "unknown"
        elif isinstance(val, str):
            val = val.strip() or None
        sets.append(f"{col} = ?")
        params.append(val)
        changed_fields[col] = val

    if "coordinates" in updates:
        coords = updates["coordinates"]
        if coords is None:
            sets.extend(["lat = ?", "lng = ?"])
            params.extend([None, None])
        elif isinstance(coords, dict) and coords.get("lat") is not None and coords.get("lng") is not None:
            sets.extend(["lat = ?", "lng = ?"])
            params.extend([float(coords["lat"]), float(coords["lng"])])
            changed_fields["coordinates"] = f"{coords['lat']},{coords['lng']}"

    if "isSaved" in updates:
        sets.append("is_saved = ?")
        params.append(1 if updates["isSaved"] else 0)
    if "inCollection" in updates:
        sets.append("in_collection = ?")
        params.append(1 if updates["inCollection"] else 0)

    now_iso = utc_now_iso()
    sets.extend(["updated_at = ?", "last_checked_at = ?"])
    params.extend([now_iso, now_iso, place_id])

    conn.execute(f"UPDATE places SET {', '.join(sets)} WHERE id = ?", params)

    for fname, fval in changed_fields.items():
        conn.execute(
            """
            INSERT INTO place_field_provenance (
                id, place_id, field_name, value_snapshot, source_type, confidence, verified, checked_at, updated_by
            ) VALUES (?, ?, ?, ?, 'manual', 1.0, 1, ?, ?)
            """,
            (new_id("prv"), place_id, fname, "" if fval is None else str(fval)[:500], now_iso, actor_label),
        )

    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="place.updated",
        entity_type="place",
        entity_id=place_id,
        details={"fields": list(changed_fields.keys())},
    )
    return get_place(conn, place_id)


def delete_place_permanently(
    conn: sqlite3.Connection,
    place_id: str,
    confirm_name: str,
    *,
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    row = conn.execute("SELECT id, name FROM places WHERE id = ?", (place_id,)).fetchone()
    if not row:
        raise LookupError("Tempat tidak ditemukan.")

    if row["name"].strip().lower() != (confirm_name or "").strip().lower():
        raise ValueError(
            f"Konfirmasi nama tidak cocok. Ketik persis '{row['name']}' untuk menghapus permanen."
        )

    # Identify knowledge items exclusively linked to this place (delete them);
    # shared knowledge items linked to other places survive!
    linked_knowledge = conn.execute(
        "SELECT knowledge_id FROM knowledge_place_links WHERE place_id = ?",
        (place_id,),
    ).fetchall()
    exclusive_knowledge_ids: list[str] = []
    for lk in linked_knowledge:
        kid = lk["knowledge_id"]
        other_count = conn.execute(
            "SELECT COUNT(*) AS c FROM knowledge_place_links WHERE knowledge_id = ? AND place_id != ?",
            (kid, place_id),
        ).fetchone()["c"]
        if other_count == 0:
            exclusive_knowledge_ids.append(kid)

    for kid in exclusive_knowledge_ids:
        conn.execute("DELETE FROM knowledge_items WHERE id = ?", (kid,))

    # Deleting place cascades to place_sources, place_field_provenance, knowledge_place_links, itinerary_items, review_items
    conn.execute("DELETE FROM places WHERE id = ?", (place_id,))

    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="place.deleted_permanently",
        entity_type="place",
        entity_id=place_id,
        details={
            "name": row["name"],
            "deletedExclusiveKnowledgeCount": len(exclusive_knowledge_ids),
        },
    )
    return {
        "deleted": True,
        "placeId": place_id,
        "name": row["name"],
        "deletedExclusiveKnowledgeCount": len(exclusive_knowledge_ids),
    }


def seed_initial_places_if_empty(conn: sqlite3.Connection) -> int:
    """
    Idempotently seed ONLY the 2 real user-provided baseline entries from the UI seed
    (Menya Ishii & Machi-Chuka Agattei) without fabricating unknown fields.
    """
    count = conn.execute("SELECT COUNT(*) AS c FROM places").fetchone()["c"]
    if count > 0:
        return 0

    seeds = [
        {
            "id": "place-menya-ishii",
            "name": "Menya Ishii",
            "category": "Restaurants",
            "foodType": None,
            "countryName": "Japan",
            "cityName": "Fukuoka",
            "district": "Hakata",
            "shortDescription": None,
            "description": None,
            "address": None,
            "openingHours": None,
            "priceRange": None,
            "reservationRequired": "unknown",
            "isSaved": True,
            "verificationStatus": "needs_review",
            "dataOrigin": "seed",
            "sources": [
                {
                    "platform": "Telegram",
                    "label": "Catatan awal Travel AI",
                    "url": None,
                    "note": "Entri dasar dari daftar awal (detail alamat/jam buka menunggu verifikasi).",
                    "strength": "clue",
                }
            ],
        },
        {
            "id": "place-machi-chuka-agattei",
            "name": "Machi-Chuka Agattei",
            "category": "Restaurants",
            "foodType": None,
            "countryName": "Japan",
            "cityName": "Kawasaki",
            "district": "Yako",
            "shortDescription": None,
            "description": None,
            "address": None,
            "openingHours": None,
            "priceRange": None,
            "reservationRequired": "unknown",
            "isSaved": False,
            "verificationStatus": "verified",
            "dataOrigin": "seed",
            "sources": [
                {
                    "platform": "Telegram",
                    "label": "Catatan awal Travel AI",
                    "url": None,
                    "note": "Entri dasar dari daftar awal (detail alamat/jam buka menunggu verifikasi).",
                    "strength": "clue",
                }
            ],
        },
    ]

    inserted = 0
    for item in seeds:
        create_or_merge_place(
            conn,
            item,
            actor_label="system-init",
            actor_source="system",
            source_type="seed",
            allow_strong_merge=False,
        )
        inserted += 1
    return inserted
