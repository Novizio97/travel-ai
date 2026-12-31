from __future__ import annotations

import io
import re
import sqlite3
from typing import Any

from openpyxl import load_workbook

from app.ai.job_queue import enqueue_job
from app.db.database import log_audit
from app.services.places_service import create_or_merge_place, validate_required_identity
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


def _parse_sources(raw: Any) -> list[dict[str, Any]]:
    txt = str(raw or "").strip()
    if not txt:
        return []
    urls = extract_urls_from_text(txt)
    sources: list[dict[str, Any]] = []
    for u in urls:
        ok, canon, _ = validate_public_url(u, resolve_dns=False)
        if not ok:
            continue
        platform = detect_platform(canon)
        sources.append(
            {
                "platform": platform,
                "label": f"Import Excel ({platform})",
                "url": canon,
                "note": "Diimpor dari berkas .xlsx",
                "strength": "manual",
            }
        )
    return sources


def import_places_from_xlsx(
    conn: sqlite3.Connection,
    xlsx_bytes: bytes,
    *,
    mark_saved: bool = False,
    default_country: str = "",
    default_city: str = "",
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    """
    Parse an uploaded .xlsx workbook and import valid rows into SQLite `places`.
    - Idempotent via `create_or_merge_place(..., allow_strong_merge=True)`.
    - Never fabricates missing required fields (name, countryName, cityName) unless explicit user default is supplied.
    """
    try:
        wb = load_workbook(io.BytesIO(xlsx_bytes), data_only=True, read_only=True)
    except Exception as exc:
        raise ValueError(f"Berkas .xlsx tidak dapat dibaca: {type(exc).__name__}")

    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)

    # Locate the header row within the first 10 rows
    header_map: dict[int, str] = {}
    header_row_num = 0
    for idx in range(1, 11):
        try:
            row = next(rows_iter)
        except StopIteration:
            break
        candidate_map: dict[int, str] = {}
        for col_idx, cell_val in enumerate(row):
            matched = _match_field(_norm_header(cell_val))
            if matched and matched not in candidate_map.values():
                candidate_map[col_idx] = matched
        if "name" in candidate_map.values():
            header_map = candidate_map
            header_row_num = idx
            break

    if not header_map:
        wb.close()
        raise ValueError(
            "Header kolom tidak dikenali. Pastikan baris header memuat minimal kolom 'Nama Tempat' / 'Name'."
        )

    created_count = 0
    merged_count = 0
    review_count = 0
    skipped_rows: list[dict[str, Any]] = []
    imported_place_ids: list[str] = []
    total_data_rows = 0

    row_num = header_row_num
    for raw_row in rows_iter:
        row_num += 1
        if not raw_row or all(v is None or str(v).strip() == "" for v in raw_row):
            continue
        total_data_rows += 1

        def _get(field: str) -> Any:
            for c_idx, f_name in header_map.items():
                if f_name == field and c_idx < len(raw_row):
                    return raw_row[c_idx]
            return None

        name = str(_get("name") or "").strip()
        country_name = str(_get("countryName") or "").strip() or default_country.strip()
        city_name = str(_get("cityName") or "").strip() or default_city.strip()

        missing = validate_required_identity(name, country_name, city_name)
        if missing:
            skipped_rows.append(
                {
                    "row": row_num,
                    "name": name or "(kosong)",
                    "reason": f"Kolom wajib kosong: {', '.join(missing)}",
                }
            )
            continue

        raw_addr = str(_get("address") or "").strip()
        maps_url = str(_get("mapsUrl") or "").strip() or None
        address: str | None = raw_addr or None
        if raw_addr.lower().startswith(("http://", "https://")):
            if not maps_url:
                maps_url = raw_addr
            address = None

        if maps_url:
            ok_map, canon_map, _ = validate_public_url(maps_url, resolve_dns=False)
            maps_url = canon_map if ok_map else None

        coords = _parse_coordinates(_get("coordinates"), _get("lat"), _get("lng"))
        sources = _parse_sources(_get("sources"))
        if not sources:
            sources = [
                {
                    "platform": "Manual",
                    "label": "Import Excel (.xlsx)",
                    "url": None,
                    "note": f"Diimpor dari baris {row_num} oleh {actor_label}",
                    "strength": "manual",
                }
            ]

        row_saved = _parse_bool_flag(_get("isSaved"))
        is_saved = True if mark_saved else bool(row_saved)

        desc = str(_get("description") or "").strip() or None
        payload: dict[str, Any] = {
            "name": name,
            "countryName": country_name,
            "cityName": city_name,
            "district": str(_get("district") or "").strip() or None,
            "category": str(_get("category") or "").strip() or None,
            "foodType": str(_get("foodType") or "").strip() or None,
            "address": address,
            "mapsUrl": maps_url,
            "coordinates": coords,
            "openingHours": str(_get("openingHours") or "").strip() or None,
            "priceRange": str(_get("priceRange") or "").strip() or None,
            "reservationRequired": _parse_reservation(_get("reservationRequired")),
            "description": desc,
            "shortDescription": desc[:180] if desc else None,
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
        # If imported from Saved Places, ensure merged existing place is also marked saved
        if mark_saved and not place["isSaved"]:
            conn.execute("UPDATE places SET is_saved = 1 WHERE id = ?", (place["id"],))

        imported_place_ids.append(place["id"])
        if res["action"] == "merged_source":
            merged_count += 1
        else:
            created_count += 1
            enqueue_job(
                conn,
                job_type="embed_place",
                payload={"placeId": place["id"]},
                priority=85,
                created_by=actor_label,
            )
            if res.get("reviewItemId"):
                review_count += 1

    wb.close()
    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="places.imported_xlsx",
        entity_type="place",
        details={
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
        "importedPlaceIds": imported_place_ids,
        "detectedColumns": list(header_map.values()),
    }
