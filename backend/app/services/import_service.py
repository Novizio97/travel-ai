from __future__ import annotations

import io
import re
import sqlite3
from typing import Any

from openpyxl import load_workbook

from app.ai.job_queue import enqueue_job
from app.db.database import log_audit
from app.services.places_service import (
    COUNTRY_ALIASES,
    create_or_merge_place,
    normalize_country,
    normalize_name_key,
    validate_required_identity,
)
from app.services.url_safety import detect_platform, extract_urls_from_text, validate_public_url

HEADER_ALIASES: dict[str, set[str]] = {
    "name": {
        "name",
        "nama",
        "nama tempat",
        "place",
        "place name",
        "spot",
        "tempat",
        "restaurant",
        "nama restoran",
        "aktivitas",
    },
    "countryName": {
        "country",
        "country name",
        "country/region",
        "negara",
        "negara/wilayah",
        "wilayah",
    },
    "cityName": {
        "city",
        "city name",
        "kota",
        "town",
    },
    "district": {
        "district",
        "daerah",
        "daerah/district",
        "area",
        "kawasan",
        "neighborhood",
    },
    "category": {
        "category",
        "kategori",
        "type",
        "tipe",
        "jenis tempat",
    },
    "foodType": {
        "food type",
        "jenis makanan",
        "jenis makanann",
        "cuisine",
        "makanan",
        "kuliner",
    },
    "address": {
        "address",
        "alamat",
        "lokasi",
        "location",
    },
    "coordinates": {
        "coordinates",
        "koordinat",
        "koordinat (lat, lng)",
        "lat,lng",
        "lat, lng",
    },
    "lat": {"lat", "latitude"},
    "lng": {"lng", "lon", "long", "longitude"},
    "openingHours": {
        "opening hours",
        "jam buka",
        "hours",
        "jam operasional",
    },
    "priceRange": {
        "price",
        "price range",
        "kisaran harga",
        "harga",
        "budget",
        "menu & price",
    },
    "reservationRequired": {
        "reservation",
        "perlu reservasi",
        "reservasi",
        "reservation required",
    },
    "description": {
        "description",
        "penjelasan",
        "penjelasan / catatan",
        "catatan",
        "notes",
        "keterangan",
        "deskripsi",
    },
    "sources": {
        "sources",
        "source",
        "tautan sumber",
        "sumber",
        "link video",
        "link",
        "url",
        "video",
        "reference",
    },
    "mapsUrl": {
        "maps",
        "maps url",
        "tautan peta",
        "google maps",
        "gmaps",
        "link maps",
    },
    "isSaved": {
        "saved",
        "is saved",
        "favorit",
        "favorite",
        "bookmark",
    },
}

SKIP_SHEET_PATTERNS = re.compile(
    r"(overview|planning|itinerary|jadwal|belanja|oleh[\s\-_]*oleh|shopping[\s\-_]*list|budget)",
    re.IGNORECASE,
)

# Factual geography mappings used ONLY when a city/country is implied by the sheet/workbook
KNOWN_CITIES: dict[str, tuple[str, str]] = {
    "tokyo": ("Tokyo", "Japan"),
    "osaka": ("Osaka", "Japan"),
    "kyoto": ("Kyoto", "Japan"),
    "fukuoka": ("Fukuoka", "Japan"),
    "kawasaki": ("Kawasaki", "Japan"),
    "kamakura": ("Kamakura", "Japan"),
    "sapporo": ("Sapporo", "Japan"),
    "nagoya": ("Nagoya", "Japan"),
    "yokohama": ("Yokohama", "Japan"),
    "nara": ("Nara", "Japan"),
    "kobe": ("Kobe", "Japan"),
    "seoul": ("Seoul", "South Korea"),
    "busan": ("Busan", "South Korea"),
    "bangkok": ("Bangkok", "Thailand"),
    "chiang mai": ("Chiang Mai", "Thailand"),
    "taipei": ("Taipei", "Taiwan"),
    "singapore": ("Singapore", "Singapore"),
    "hong kong": ("Hong Kong", "Hong Kong"),
    "jakarta": ("Jakarta", "Indonesia"),
    "bandung": ("Bandung", "Indonesia"),
    "bali": ("Bali", "Indonesia"),
}

JAPAN_WARD_TO_CITY: dict[str, str] = {
    # Tokyo wards/districts
    "shinjuku": "Tokyo",
    "shibuya": "Tokyo",
    "ikebukuro": "Tokyo",
    "ueno": "Tokyo",
    "harajuku": "Tokyo",
    "roppongi": "Tokyo",
    "asakusa": "Tokyo",
    "akihabara": "Tokyo",
    "akhihabara": "Tokyo",
    "ginza": "Tokyo",
    "nakano": "Tokyo",
    "marunouchi": "Tokyo",
    "odaiba": "Tokyo",
    "otemachi": "Tokyo",
    "ōtemachi": "Tokyo",
    "taito": "Tokyo",
    "taitō": "Tokyo",
    "shimokitazawa": "Tokyo",
    "ebisu": "Tokyo",
    "meguro": "Tokyo",
    "omotesando": "Tokyo",
    "tsukiji": "Tokyo",
    "nihonbashi": "Tokyo",
    "azabudai": "Tokyo",
    "kanda": "Tokyo",
    "okachimachi": "Tokyo",
    "kitaueno": "Tokyo",
    "tokyo": "Tokyo",
    # Osaka districts
    "namba": "Osaka",
    "umeda": "Osaka",
    "umdea": "Osaka",
    "dotonbori": "Osaka",
    "shinsaibashi": "Osaka",
    "shinsekai": "Osaka",
    "den den town": "Osaka",
    "nipponbashi": "Osaka",
    "kuromon": "Osaka",
    "tennoji": "Osaka",
    "nishi": "Osaka",
    "awaza": "Osaka",
    "fukushima": "Osaka",
    "kitahama": "Osaka",
    "osaka": "Osaka",
    # Fukuoka districts
    "hakata": "Fukuoka",
    "tenjin": "Fukuoka",
}


def _norm_header(raw: Any) -> str:
    return re.sub(r"\s+", " ", str(raw or "").strip().lower())


def _match_field(header_norm: str) -> str | None:
    if not header_norm:
        return None
    for field, aliases in HEADER_ALIASES.items():
        if header_norm in aliases:
            return field
    return None


def _parse_bool_flag(raw: Any) -> bool | None:
    txt = str(raw or "").strip().lower()
    if not txt:
        return None
    if txt in ("1", "true", "yes", "ya", "y", "saved", "favorit"):
        return True
    if txt in ("0", "false", "no", "tidak", "n"):
        return False
    return None


def _parse_reservation(raw: Any) -> str:
    txt = str(raw or "").strip().lower()
    if txt in ("yes", "ya", "y", "true", "perlu", "wajib"):
        return "yes"
    if txt in ("no", "tidak", "n", "false", "tidak perlu"):
        return "no"
    return "unknown"


def _parse_coordinates(
    coord_raw: Any, lat_raw: Any, lng_raw: Any
) -> dict[str, float] | None:
    if lat_raw not in (None, "") and lng_raw not in (None, ""):
        try:
            lat = float(str(lat_raw).strip())
            lng = float(str(lng_raw).strip())
            if -90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0:
                return {"lat": lat, "lng": lng}
        except ValueError:
            pass

    txt = str(coord_raw or "").strip()
    if txt:
        parts = [p.strip() for p in txt.split(",")]
        if len(parts) == 2:
            try:
                lat, lng = float(parts[0]), float(parts[1])
                if -90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0:
                    return {"lat": lat, "lng": lng}
            except ValueError:
                pass
    return None


def _is_maps_url(url: str) -> bool:
    low = (url or "").lower()
    return (
        "maps.app.goo.gl" in low
        or "google.com/maps" in low
        or "goo.gl/maps" in low
        or "maps.google." in low
    )


def _infer_country_from_filename(filename: str) -> str:
    tokens = re.split(r"[^a-zA-Z]+", (filename or "").lower())
    joined = " ".join(tokens)
    for alias, (_, canonical) in COUNTRY_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", joined):
            return canonical
    return ""


def _infer_from_sheet_title(sheet_title: str) -> tuple[str | None, str, str]:
    """Infer (category, city_name, country_name) strictly from explicit sheet title labels like 'Food (Osaka)'."""
    low = (sheet_title or "").strip().lower()
    category: str | None = None
    if "food" in low or "makan" in low or "ramen" in low or "cafe" in low:
        category = "Restaurants"
    elif "shopping" in low:
        category = "Shopping"
    elif "hotel" in low or "penginapan" in low:
        category = "Hotel"
    elif "place" in low or "tempat" in low:
        category = "Attractions"

    city_name = ""
    country_name = ""
    for city_key, (canon_city, canon_country) in KNOWN_CITIES.items():
        if re.search(rf"\b{re.escape(city_key)}\b", low):
            city_name = canon_city
            country_name = canon_country
            break

    return category, city_name, country_name


def _infer_city_country_from_text(
    district: str | None,
    address: str | None,
    name: str | None,
    hint_country: str,
) -> tuple[str, str]:
    """Resolve factual city/country when city column is missing (e.g. 'Tokyo' put in Daerah, or 'Shinjuku' in Japan)."""
    candidates = [district or "", address or "", name or ""]
    for text in candidates:
        low = text.strip().lower()
        if not low:
            continue
        # Direct city match first
        for city_key, (canon_city, canon_country) in KNOWN_CITIES.items():
            if re.search(rf"\b{re.escape(city_key)}\b", low):
                return canon_city, hint_country or canon_country
        # Factual Japanese ward -> city mapping when file/row is Japan
        if not hint_country or hint_country.lower() in ("japan", "jepang"):
            for ward, canon_city in JAPAN_WARD_TO_CITY.items():
                if re.search(rf"\b{re.escape(ward)}\b", low):
                    return canon_city, "Japan"
    return "", hint_country


def _detect_header_blocks(ws: Any) -> tuple[int, list[dict[str, int]]]:
    """
    Scan first 10 rows for a header row containing 1 or more side-by-side table blocks.
    Example: Row 1 = ['Nama', 'Lokasi', 'Daerah', None, 'Nama', 'Lokasi', 'Daerah']
    returns (1, [{'name': 1, 'address': 2, 'district': 3}, {'name': 5, 'address': 6, 'district': 7}]).
    """
    max_col = min(ws.max_column or 0, 40)
    max_scan_row = min(ws.max_row or 0, 10)
    for r in range(1, max_scan_row + 1):
        blocks: list[dict[str, int]] = []
        current: dict[str, int] = {}
        for c in range(1, max_col + 1):
            val = ws.cell(r, c).value
            matched = _match_field(_norm_header(val))
            if matched is None:
                # Blank separator column closes current block if it has a name column
                if val is None or str(val).strip() == "":
                    if "name" in current:
                        blocks.append(current)
                        current = {}
                continue
            # Starting a new side-by-side block when 'name' repeats
            if matched == "name" and "name" in current:
                blocks.append(current)
                current = {"name": c}
            elif matched not in current:
                current[matched] = c
        if "name" in current:
            blocks.append(current)
        # Ensure at least one block has 'name' plus at least 1 other recognized place column
        valid_blocks = [b for b in blocks if "name" in b and len(b) >= 2]
        if valid_blocks:
            return r, valid_blocks
    return 0, []


def _extract_cell_text_and_link(ws: Any, row_idx: int, col_idx: int | None) -> tuple[str, str | None]:
    if not col_idx:
        return "", None
    cell = ws.cell(row_idx, col_idx)
    text = str(cell.value).strip() if cell.value is not None else ""
    link = None
    if cell.hyperlink and cell.hyperlink.target:
        link = str(cell.hyperlink.target).strip()
    return text, link


def import_places_from_xlsx(
    conn: sqlite3.Connection,
    xlsx_bytes: bytes,
    *,
    filename: str = "",
    mark_saved: bool = False,
    default_country: str = "",
    default_city: str = "",
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    """
    Parse an uploaded .xlsx workbook across ALL place sheets (supporting side-by-side tables
    and Excel cell hyperlinks) and import valid rows into SQLite `places` idempotently.
    """
    try:
        wb = load_workbook(io.BytesIO(xlsx_bytes), data_only=True, read_only=False)
    except Exception as exc:
        raise ValueError(f"Berkas .xlsx tidak dapat dibaca: {type(exc).__name__}")

    file_country_hint = default_country.strip() or _infer_country_from_filename(filename)

    created_count = 0
    merged_count = 0
    review_count = 0
    skipped_rows: list[dict[str, Any]] = []
    imported_place_ids: list[str] = []
    total_data_rows = 0
    sheet_summaries: list[dict[str, Any]] = []
    detected_columns_all: set[str] = set()

    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        # Skip obvious non-place planning/overview/shopping-item sheets when multiple sheets exist
        if len(wb.sheetnames) > 1 and SKIP_SHEET_PATTERNS.search(sheet_name):
            continue

        header_row, blocks = _detect_header_blocks(ws)
        if not header_row or not blocks:
            continue

        # Skip schedule-only sheets like Kamakura (Aktivitas + Waktu mulai/berakhir, all empty names)
        header_texts = {
            _norm_header(ws.cell(header_row, c).value)
            for c in range(1, min((ws.max_column or 0) + 1, 20))
        }
        if "waktu mulai" in header_texts and "waktu berakhir" in header_texts and "daerah" not in header_texts and "city" not in header_texts:
            continue

        sheet_cat, sheet_city, sheet_country = _infer_from_sheet_title(sheet_name)
        sheet_created = 0
        sheet_merged = 0
        sheet_skipped = 0

        for blk in blocks:
            detected_columns_all.update(blk.keys())

        max_row = ws.max_row or header_row
        for r in range(header_row + 1, max_row + 1):
            for blk in blocks:
                name, name_link = _extract_cell_text_and_link(ws, r, blk.get("name"))
                if not name:
                    continue
                # Skip repeated sub-header rows inside a sheet
                if _norm_header(name) in HEADER_ALIASES["name"]:
                    continue

                total_data_rows += 1

                raw_country, _ = _extract_cell_text_and_link(ws, r, blk.get("countryName"))
                raw_city, _ = _extract_cell_text_and_link(ws, r, blk.get("cityName"))
                district, _ = _extract_cell_text_and_link(ws, r, blk.get("district"))
                raw_addr, addr_link = _extract_cell_text_and_link(ws, r, blk.get("address"))
                raw_cat, _ = _extract_cell_text_and_link(ws, r, blk.get("category"))
                food_type, _ = _extract_cell_text_and_link(ws, r, blk.get("foodType"))
                opening_hours, _ = _extract_cell_text_and_link(ws, r, blk.get("openingHours"))
                price_range, _ = _extract_cell_text_and_link(ws, r, blk.get("priceRange"))
                res_raw, _ = _extract_cell_text_and_link(ws, r, blk.get("reservationRequired"))
                desc, desc_link = _extract_cell_text_and_link(ws, r, blk.get("description"))
                src_text, src_link = _extract_cell_text_and_link(ws, r, blk.get("sources"))
                maps_text, maps_link = _extract_cell_text_and_link(ws, r, blk.get("mapsUrl"))
                saved_raw, _ = _extract_cell_text_and_link(ws, r, blk.get("isSaved"))
                coord_raw, _ = _extract_cell_text_and_link(ws, r, blk.get("coordinates"))
                lat_raw, _ = _extract_cell_text_and_link(ws, r, blk.get("lat"))
                lng_raw, _ = _extract_cell_text_and_link(ws, r, blk.get("lng"))

                country_name = raw_country or sheet_country or file_country_hint
                city_name = raw_city or sheet_city or default_city.strip()

                if not city_name or not country_name:
                    inferred_city, inferred_country = _infer_city_country_from_text(
                        district, raw_addr, name, country_name
                    )
                    if not city_name and inferred_city:
                        city_name = inferred_city
                    if not country_name and inferred_country:
                        country_name = inferred_country

                # If city is still blank (e.g. a summary sheet without City column), check if
                # an existing place with the exact same name in this country already exists so we can merge cleanly.
                if name and country_name and not city_name:
                    c_slug, _ = normalize_country(country_name)
                    norm_n = normalize_name_key(name)
                    existing_rows = conn.execute(
                        "SELECT name, city_name FROM places WHERE country_slug = ?",
                        (c_slug,),
                    ).fetchall()
                    for er in existing_rows:
                        if normalize_name_key(er["name"]) == norm_n:
                            city_name = er["city_name"]
                            break

                missing = validate_required_identity(name, country_name, city_name)
                if missing:
                    sheet_skipped += 1
                    skipped_rows.append(
                        {
                            "row": r,
                            "sheet": sheet_name,
                            "name": name,
                            "reason": f"Kolom wajib kosong ({sheet_name}): {', '.join(missing)}",
                        }
                    )
                    continue

                # Clean up district if it duplicates city_name exactly
                clean_district = district if district and district.lower() != city_name.lower() else None

                # Extract Google Maps URL from mapsUrl cell, address cell hyperlink, or address URL text
                maps_url: str | None = None
                for candidate_map in (maps_link, maps_text, addr_link, name_link):
                    if candidate_map and _is_maps_url(candidate_map):
                        ok_m, canon_m, _ = validate_public_url(candidate_map, resolve_dns=False)
                        if ok_m:
                            maps_url = canon_m
                            break

                address: str | None = raw_addr or None
                if address and address.lower().startswith(("http://", "https://")):
                    if not maps_url and _is_maps_url(address):
                        maps_url = address
                    address = None
                # Avoid storing duplicate place name as address if address == name
                if address and address.strip().lower() == name.strip().lower():
                    address = None

                # Collect ALL source URLs (from text + Excel cell hyperlinks)
                source_urls: list[tuple[str, str]] = []
                for label_hint, raw_u in (
                    (src_text or "Link Video", src_link),
                    ("Catatan", desc_link),
                    ("Lokasi", addr_link if addr_link and not _is_maps_url(addr_link) else None),
                    ("Nama", name_link if name_link and not _is_maps_url(name_link) else None),
                ):
                    if raw_u:
                        source_urls.append((label_hint, raw_u))
                for extracted_u in extract_urls_from_text(src_text):
                    source_urls.append(("Link Video", extracted_u))

                sources: list[dict[str, Any]] = []
                seen_urls: set[str] = set()
                for lbl, raw_u in source_urls:
                    ok_u, canon_u, _ = validate_public_url(raw_u, resolve_dns=False)
                    if not ok_u or canon_u in seen_urls:
                        continue
                    seen_urls.add(canon_u)
                    plat = detect_platform(canon_u)
                    clean_lbl = lbl if lbl and not lbl.startswith("http") else f"Import Excel ({plat})"
                    sources.append(
                        {
                            "platform": plat,
                            "label": clean_lbl[:160],
                            "url": canon_u,
                            "note": f"Sheet: {sheet_name} (baris {r})",
                            "strength": "manual",
                        }
                    )
                if not sources:
                    sources.append(
                        {
                            "platform": "Manual",
                            "label": f"Import Excel — {sheet_name}",
                            "url": maps_url,
                            "note": f"Diimpor dari sheet '{sheet_name}' baris {r}",
                            "strength": "manual",
                        }
                    )

                category = raw_cat or sheet_cat
                # In Food sheets where 'Catatan' holds short dish names (e.g. 'Ramen', 'Yakiniku') and foodType is empty
                resolved_food_type = food_type or None
                resolved_desc = desc or None
                if category == "Restaurants" and not resolved_food_type and resolved_desc and len(resolved_desc) <= 32:
                    resolved_food_type = resolved_desc
                # If Excel has Jenis Makanan (food_type) but no separate Penjelasan column, use it honestly as short_description
                resolved_short_desc = (
                    resolved_desc[:180]
                    if resolved_desc
                    else (resolved_food_type[:180] if resolved_food_type else None)
                )

                coords = _parse_coordinates(coord_raw, lat_raw, lng_raw)
                row_saved = _parse_bool_flag(saved_raw)
                is_saved = True if mark_saved else bool(row_saved)

                payload: dict[str, Any] = {
                    "name": name,
                    "countryName": country_name,
                    "cityName": city_name,
                    "district": clean_district,
                    "category": category,
                    "foodType": resolved_food_type,
                    "address": address,
                    "mapsUrl": maps_url,
                    "coordinates": coords,
                    "openingHours": opening_hours or None,
                    "priceRange": price_range or None,
                    "reservationRequired": _parse_reservation(res_raw),
                    "description": resolved_desc or resolved_food_type,
                    "shortDescription": resolved_short_desc,
                    "sources": sources,
                    "inCollection": True,
                    "isSaved": is_saved,
                    "dataOrigin": "manual",
                }

                res = create_or_merge_place(
                    conn,
                    payload,
                    actor_label=actor_label,
                    actor_source=actor_source,
                    source_type="manual",
                    allow_strong_merge=True,
                )
                place = res["place"]
                # Preserve mapsUrl if newly discovered on a merged place that lacked one
                if maps_url and not place.get("mapsUrl"):
                    conn.execute("UPDATE places SET maps_url = ? WHERE id = ?", (maps_url, place["id"]))
                if mark_saved and not place["isSaved"]:
                    conn.execute("UPDATE places SET is_saved = 1 WHERE id = ?", (place["id"],))

                imported_place_ids.append(place["id"])
                if res["action"] == "merged_source":
                    merged_count += 1
                    sheet_merged += 1
                else:
                    created_count += 1
                    sheet_created += 1
                    enqueue_job(
                        conn,
                        job_type="embed_place",
                        payload={"placeId": place["id"]},
                        priority=85,
                        created_by=actor_label,
                    )
                    if res.get("reviewItemId"):
                        review_count += 1

        if sheet_created or sheet_merged or sheet_skipped:
            sheet_summaries.append(
                {
                    "sheet": sheet_name,
                    "created": sheet_created,
                    "merged": sheet_merged,
                    "skipped": sheet_skipped,
                }
            )

    wb.close()
    if not sheet_summaries and total_data_rows == 0:
        raise ValueError(
            "Tidak ditemukan sheet berisi tabel tempat yang dikenali. Pastikan ada kolom 'Nama'/'Nama Tempat'/'Aktivitas' beserta lokasi/daerah/kota."
        )

    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="places.imported_xlsx",
        entity_type="place",
        details={
            "filename": filename,
            "sheets": len(sheet_summaries),
            "totalRows": total_data_rows,
            "created": created_count,
            "merged": merged_count,
            "review": review_count,
            "skipped": len(skipped_rows),
            "markSaved": mark_saved,
        },
    )

    return {
        "ok": True,
        "totalRows": total_data_rows,
        "createdCount": created_count,
        "mergedCount": merged_count,
        "reviewCount": review_count,
        "skippedCount": len(skipped_rows),
        "skippedRows": skipped_rows[:25],
        "sheetSummaries": sheet_summaries,
        "importedPlaceIds": imported_place_ids,
        "detectedColumns": sorted(detected_columns_all),
    }
