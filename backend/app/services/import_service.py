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
from app.services.trip_service import create_shopping_item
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
    "itemName": {
        "barang",
        "nama barang",
        "item",
        "item name",
        "produk",
        "product",
        "oleh-oleh",
        "oleh oleh",
    },
    "storeName": {
        "tempat beli",
        "toko",
        "store",
        "shop",
        "beli di",
        "where to buy",
    },
    "forWhom": {
        "untuk",
        "untuk siapa",
        "for whom",
        "for",
        "titipan",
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
    r"(overview|planning|itinerary|jadwal|budget)",
    re.IGNORECASE,
)

SHOPPING_ITEM_SHEET_PATTERNS = re.compile(
    r"(belanja|oleh[\s\-_]*oleh|shopping[\s\-_]*list|souvenir|titipan)",
    re.IGNORECASE,
)

HOTEL_KEYWORDS = re.compile(
    r"\b(hotel|residence|inn|hostel|ryokan|resort|rental unit|guest ?house|aparthotel|penginapan|villa|airbnb|lodging)\b",
    re.IGNORECASE,
)
SHOPPING_PLACE_KEYWORDS = re.compile(
    r"\b(toko|store|shop|mall|parco|don quijote|donki|mandarake|surugaya|gashapon|outlet|department|boutique|jeans|fragrance|parfum|sepatu|baju|elektronik|anime|oleh[\s\-]?oleh|asics|alpen|bic camera|yodobashi|uniqlo|daiso|loft|tokyu hands|famima|konbini|supermarket|drugstore|pharmacy|matsumoto kiyoshi|joshin|gee store|tamashii|radio kaikan)\b",
    re.IGNORECASE,
)
CAFE_KEYWORDS = re.compile(
    r"\b(cafe|café|coffee|kopi|roastery|tea house|matcha|bakery|pudding|puding|ice cream|es krim|crepe|crape|cream puff|melon bread|melon pan|dessert|gelato|patisserie)\b",
    re.IGNORECASE,
)
RESTAURANT_KEYWORDS = re.compile(
    r"\b(ramen|yakiniku|steak|sushi|gyoza|udon|soba|tonkatsu|izakaya|curry|omurice|yakisoba|onigiri|hamburg|mazesoba|oyakodon|katsu|tempura|bbq|grill|shokudo|meshi|butadon|ayam|babi|bebek|noodle|mie|restoran|restaurant|dining|eatery|kushikatsu)\b",
    re.IGNORECASE,
)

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
    "nishiwaseda": "Tokyo",
    "tokyo": "Tokyo",
    "namba": "Osaka",
    "umeda": "Osaka",
    "umdea": "Osaka",
    "dotonbori": "Osaka",
    "shinsaibashi": "Osaka",
    "shinsekai": "Osaka",
    "shinmachi": "Osaka",
    "den den town": "Osaka",
    "nipponbashi": "Osaka",
    "kuromon": "Osaka",
    "tennoji": "Osaka",
    "nishi": "Osaka",
    "awaza": "Osaka",
    "fukushima": "Osaka",
    "kitahama": "Osaka",
    "osaka": "Osaka",
    "hakata": "Fukuoka",
    "tenjin": "Fukuoka",
    "susukino": "Sapporo",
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
    low = (sheet_title or "").strip().lower()
    category: str | None = None
    if "hotel" in low or "penginapan" in low:
        category = "Hotel"
    elif "shopping" in low:
        category = "Shopping"
    elif "food" in low or "makan" in low or "ramen" in low:
        category = "Restaurants"
    elif "cafe" in low or "kopi" in low:
        category = "Cafes"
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


def classify_place_category(
    *,
    explicit_cat: str | None,
    sheet_cat: str | None,
    name: str,
    description: str | None,
    food_type: str | None,
    source_urls: list[str],
) -> str | None:
    """
    Smart deterministic analyzer for Excel rows:
    Distinguishes Hotel, Tempat Belanja (Shopping), Cafes, Restaurants, and Attractions
    using explicit column > strong row/URL signals > sheet title.
    """
    if explicit_cat and explicit_cat.strip():
        return explicit_cat.strip()

    combined = " ".join(p for p in [name, description or "", food_type or ""] if p)
    joined_urls = " ".join(source_urls).lower()

    if sheet_cat == "Hotel" or "airbnb.com" in joined_urls or "booking.com" in joined_urls or HOTEL_KEYWORDS.search(combined):
        return "Hotel"
    if sheet_cat == "Shopping" or (sheet_cat != "Restaurants" and SHOPPING_PLACE_KEYWORDS.search(combined)):
        return "Shopping"
    if CAFE_KEYWORDS.search(combined) and not RESTAURANT_KEYWORDS.search(combined):
        return "Cafes"
    if sheet_cat == "Restaurants" or food_type or RESTAURANT_KEYWORDS.search(combined):
        return "Restaurants"
    if SHOPPING_PLACE_KEYWORDS.search(combined):
        return "Shopping"
    return sheet_cat or "Attractions"


def _infer_city_country_from_text(
    district: str | None,
    address: str | None,
    name: str | None,
    hint_country: str,
) -> tuple[str, str]:
    candidates = [district or "", address or "", name or ""]
    for text in candidates:
        low = text.strip().lower()
        if not low:
            continue
        for city_key, (canon_city, canon_country) in KNOWN_CITIES.items():
            if re.search(rf"\b{re.escape(city_key)}\b", low):
                return canon_city, hint_country or canon_country
        if not hint_country or hint_country.lower() in ("japan", "jepang"):
            for ward, canon_city in JAPAN_WARD_TO_CITY.items():
                if re.search(rf"\b{re.escape(ward)}\b", low):
                    return canon_city, "Japan"
    return "", hint_country


def _parse_header_row_blocks(ws: Any, r: int, primary_keys: set[str]) -> list[dict[str, int]]:
    max_col = min(ws.max_column or 0, 40)
    blocks: list[dict[str, int]] = []
    current: dict[str, int] = {}

    def _has_primary(blk: dict[str, int]) -> bool:
        return any(k in blk for k in primary_keys)

    for c in range(1, max_col + 1):
        val = ws.cell(r, c).value
        matched = _match_field(_norm_header(val))
        if matched is None:
            if val is None or str(val).strip() == "":
                if _has_primary(current):
                    blocks.append(current)
                    current = {}
            continue
        if matched in primary_keys and _has_primary(current):
            blocks.append(current)
            current = {matched: c}
        elif matched not in current:
            current[matched] = c
    if _has_primary(current):
        blocks.append(current)
    return [b for b in blocks if _has_primary(b) and len(b) >= 2]


def _detect_header_blocks(ws: Any) -> tuple[int, list[dict[str, int]]]:
    max_scan_row = min(ws.max_row or 0, 10)
    for r in range(1, max_scan_row + 1):
        valid_blocks = _parse_header_row_blocks(ws, r, {"name"})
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


def _import_shopping_items_sheet(
    conn: sqlite3.Connection,
    ws: Any,
    sheet_name: str,
    country_hint: str,
    actor_label: str,
) -> tuple[int, int]:
    """
    Parse shopping-item / oleh-oleh sheets (supports side-by-side blocks AND stacked sub-tables
    like Row 1 'Nama/Lokasi/Daerah' + Row 18 'Nama/Tempat beli/Harga/Penjelasan').
    Imports idempotently into `shopping_items`.
    """
    created = 0
    merged = 0
    max_row = min(ws.max_row or 0, 300)
    active_blocks: list[dict[str, int]] = []
    primary_keys = {"itemName", "name"}

    existing_keys = {
        (normalize_name_key(r["item_name"]), (r["country_name"] or "").strip().lower())
        for r in conn.execute("SELECT item_name, country_name FROM shopping_items").fetchall()
    }

    for r in range(1, max_row + 1):
        # Detect if this row is a header row (top or mid-sheet stacked sub-table)
        maybe_blocks = _parse_header_row_blocks(ws, r, primary_keys)
        if maybe_blocks:
            active_blocks = maybe_blocks
            continue
        if not active_blocks:
            continue

        for blk in active_blocks:
            item_col = blk.get("itemName") or blk.get("name")
            item_name, _ = _extract_cell_text_and_link(ws, r, item_col)
            if not item_name:
                continue
            low_name = item_name.lower().strip()
            if low_name in ("total", "subtotal") or low_name.startswith("*"):
                continue
            if _norm_header(item_name) in HEADER_ALIASES["itemName"] or _norm_header(item_name) in HEADER_ALIASES["name"]:
                continue

            store_name, _ = _extract_cell_text_and_link(ws, r, blk.get("storeName") or blk.get("address"))
            district, _ = _extract_cell_text_and_link(ws, r, blk.get("district"))
            price, _ = _extract_cell_text_and_link(ws, r, blk.get("priceRange"))
            for_whom, _ = _extract_cell_text_and_link(ws, r, blk.get("forWhom"))
            notes, _ = _extract_cell_text_and_link(ws, r, blk.get("description"))
            raw_country, _ = _extract_cell_text_and_link(ws, r, blk.get("countryName"))

            country_name = raw_country or country_hint or "Japan"
            if not store_name and district:
                store_name = district

            key = (normalize_name_key(item_name), country_name.strip().lower())
            if key in existing_keys:
                merged += 1
                continue

            create_shopping_item(
                conn,
                {
                    "itemName": item_name,
                    "countryName": country_name,
                    "storeName": store_name,
                    "estimatedPrice": price,
                    "forWhom": for_whom,
                    "status": "planned",
                    "notes": notes or f"Import Excel — {sheet_name}",
                },
                actor_label=actor_label,
            )
            existing_keys.add(key)
            created += 1

    return created, merged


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
    Smart Excel analyzer & idempotent importer:
    - Scans ALL sheets in workbook.
    - Detects Shopping Items / Barang sheets ('Belanja', 'Rekomendasi Oleh oleh', or 'Barang'/'Tempat beli' columns)
      and imports them into SQLite `shopping_items`.
    - Detects Place sheets (multi-table side-by-side + Excel hyperlinks) and smartly classifies
      Hotel, Tempat Belanja (Shopping), Cafes, Restaurants, and Attractions into SQLite `places`.
    """
    try:
        wb = load_workbook(io.BytesIO(xlsx_bytes), data_only=True, read_only=False)
    except Exception as exc:
        raise ValueError(f"Berkas .xlsx tidak dapat dibaca: {type(exc).__name__}")

    file_country_hint = default_country.strip() or _infer_country_from_filename(filename)

    created_count = 0
    merged_count = 0
    review_count = 0
    shopping_created_count = 0
    shopping_merged_count = 0
    skipped_rows: list[dict[str, Any]] = []
    imported_place_ids: list[str] = []
    total_data_rows = 0
    sheet_summaries: list[dict[str, Any]] = []
    detected_columns_all: set[str] = set()
    category_breakdown: dict[str, int] = {}

    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        if len(wb.sheetnames) > 1 and SKIP_SHEET_PATTERNS.search(sheet_name):
            continue

        # 1. Check if this sheet is a Shopping Items (Barang / Oleh-oleh) sheet!
        first_row_headers = {
            _norm_header(ws.cell(1, c).value)
            for c in range(1, min((ws.max_column or 0) + 1, 20))
        }
        is_shopping_items_sheet = bool(
            SHOPPING_ITEM_SHEET_PATTERNS.search(sheet_name)
            or ("barang" in first_row_headers and ("harga" in first_row_headers or "untuk" in first_row_headers))
            or ("tempat beli" in first_row_headers)
        )
        if is_shopping_items_sheet:
            sh_created, sh_merged = _import_shopping_items_sheet(
                conn, ws, sheet_name, file_country_hint, actor_label
            )
            shopping_created_count += sh_created
            shopping_merged_count += sh_merged
            if sh_created or sh_merged:
                sheet_summaries.append(
                    {
                        "sheet": sheet_name,
                        "kind": "shopping_items",
                        "created": sh_created,
                        "merged": sh_merged,
                        "skipped": 0,
                    }
                )
            continue

        # 2. Otherwise parse as Place sheet
        header_row, blocks = _detect_header_blocks(ws)
        if not header_row or not blocks:
            continue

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

                clean_district = district if district and district.lower() != city_name.lower() else None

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
                if address and address.strip().lower() == name.strip().lower():
                    address = None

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

                category = classify_place_category(
                    explicit_cat=raw_cat,
                    sheet_cat=sheet_cat,
                    name=name,
                    description=desc,
                    food_type=food_type,
                    source_urls=list(seen_urls),
                )
                resolved_food_type = food_type or None
                resolved_desc = desc or None
                if category == "Restaurants" and not resolved_food_type and resolved_desc and len(resolved_desc) <= 32:
                    resolved_food_type = resolved_desc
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
                if maps_url and not place.get("mapsUrl"):
                    conn.execute("UPDATE places SET maps_url = ? WHERE id = ?", (maps_url, place["id"]))
                if mark_saved and not place["isSaved"]:
                    conn.execute("UPDATE places SET is_saved = 1 WHERE id = ?", (place["id"],))
                # Update category if re-importing with sharper Hotel/Shopping classification
                if category in ("Hotel", "Shopping") and place.get("category") != category:
                    conn.execute("UPDATE places SET category = ? WHERE id = ?", (category, place["id"]))

                cat_key = category or "Other"
                category_breakdown[cat_key] = category_breakdown.get(cat_key, 0) + 1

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
                    "kind": "places",
                    "created": sheet_created,
                    "merged": sheet_merged,
                    "skipped": sheet_skipped,
                }
            )

    wb.close()
    if not sheet_summaries and total_data_rows == 0 and shopping_created_count == 0:
        raise ValueError(
            "Tidak ditemukan sheet berisi tempat atau daftar barang yang dikenali. Pastikan ada kolom 'Nama'/'Nama Tempat'/'Aktivitas'/'Barang'."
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
            "shoppingCreated": shopping_created_count,
            "shoppingMerged": shopping_merged_count,
            "categories": category_breakdown,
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
        "shoppingCreatedCount": shopping_created_count,
        "shoppingMergedCount": shopping_merged_count,
        "categoryBreakdown": category_breakdown,
        "skippedCount": len(skipped_rows),
        "skippedRows": skipped_rows[:25],
        "sheetSummaries": sheet_summaries,
        "importedPlaceIds": imported_place_ids,
        "detectedColumns": sorted(detected_columns_all),
    }


def import_shopping_from_xlsx(
    conn: sqlite3.Connection,
    file_bytes: bytes,
    *,
    filename: str = "",
    default_country: str = "Japan",
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    """
    Import shopping / souvenir items directly from an .xlsx workbook into `shopping_items`.
    Supports:
    - Multi-block side-by-side tables (e.g., 'Rekomendasi Oleh oleh' cols A-E + G-K)
    - Vertically stacked sub-tables (e.g., Row 1 + Row 18 'Nama | Tempat beli | Harga | Penjelasan')
    - Standard single-table shopping spreadsheets
    Deduplicates cleanly by normalized item_name.
    """
    try:
        wb = load_workbook(filename=io.BytesIO(file_bytes), read_only=False, data_only=True)
    except Exception as exc:
        raise ValueError(f"Berkas Excel (.xlsx) tidak valid atau rusak: {type(exc).__name__}")

    target_sheets = [s for s in wb.sheetnames if SHOPPING_ITEM_SHEET_PATTERNS.search(s)]
    if not target_sheets:
        target_sheets = [s for s in wb.sheetnames if not SKIP_SHEET_PATTERNS.search(s)]

    existing_rows = conn.execute("SELECT id, item_name, store_name, estimated_price, notes FROM shopping_items").fetchall()
    existing_by_key = {normalize_name_key(r["item_name"]): dict(r) for r in existing_rows}

    created_count = 0
    merged_count = 0
    skipped_count = 0
    sheets_processed: list[str] = []

    def _map_shop_header(val: Any) -> str | None:
        h = re.sub(r"\s+", " ", str(val or "").strip().lower())
        if not h:
            return None
        for field, aliases in HEADER_ALIASES.items():
            if h in aliases and field in ("name", "itemName", "storeName", "priceRange", "district", "countryName", "description", "address", "forWhom", "sources"):
                return "itemName" if field == "name" else field
        return None

    for sname in target_sheets:
        ws = wb[sname]
        max_r = min(ws.max_row or 0, 500)
        max_c = min(ws.max_column or 0, 24)
        if max_r < 2:
            continue

        # Detect all header rows (supporting vertically stacked sub-tables!)
        header_rows: list[tuple[int, list[dict[str, int]]]] = []
        for r in range(1, max_r + 1):
            # Group contiguous column blocks on this row
            blocks: list[dict[str, int]] = []
            cur_block: dict[str, int] = {}
            for c in range(1, max_c + 1):
                mapped = _map_shop_header(ws.cell(r, c).value)
                if mapped:
                    if mapped == "itemName" and "itemName" in cur_block:
                        blocks.append(cur_block)
                        cur_block = {}
                    cur_block[mapped] = c
                else:
                    if cur_block and "itemName" in cur_block:
                        blocks.append(cur_block)
                        cur_block = {}
            if cur_block and "itemName" in cur_block:
                blocks.append(cur_block)
            # Require at least 2 recognized columns in a block to qualify as a header row
            valid_blocks = [b for b in blocks if len(b) >= 2]
            if valid_blocks:
                header_rows.append((r, valid_blocks))

        if not header_rows:
            continue

        sheet_touched = False
        for idx, (hdr_r, blocks) in enumerate(header_rows):
            next_hdr_r = header_rows[idx + 1][0] if idx + 1 < len(header_rows) else max_r + 1
            for block in blocks:
                for r in range(hdr_r + 1, next_hdr_r):
                    raw_name = ws.cell(r, block["itemName"]).value
                    item_name = str(raw_name or "").strip()
                    if not item_name:
                        continue
                    low_n = item_name.lower()
                    if low_n in ("total", "*harga indo", "nama", "barang") or item_name.startswith("="):
                        skipped_count += 1
                        continue

                    store = str(ws.cell(r, block["storeName"]).value or "").strip() if "storeName" in block else ""
                    if not store and "address" in block:
                        store = str(ws.cell(r, block["address"]).value or "").strip()
                    price_val = ws.cell(r, block["priceRange"]).value if "priceRange" in block else None
                    price = "" if price_val is None or str(price_val).startswith("=") else str(price_val).strip()
                    notes = str(ws.cell(r, block["description"]).value or "").strip() if "description" in block else ""
                    area = str(ws.cell(r, block["district"]).value or "").strip() if "district" in block else ""
                    ctry_cell = str(ws.cell(r, block["countryName"]).value or "").strip() if "countryName" in block else ""
                    ctry = ctry_cell or (f"{default_country} ({area.title()})" if area else default_country)

                    key = normalize_name_key(item_name)
                    if not key:
                        skipped_count += 1
                        continue

                    sheet_touched = True
                    if key in existing_by_key:
                        ex = existing_by_key[key]
                        upd_store = ex["store_name"] or store
                        upd_price = ex["estimated_price"] or price
                        upd_notes = ex["notes"] or notes
                        if (upd_store != ex["store_name"]) or (upd_price != ex["estimated_price"]) or (upd_notes != ex["notes"]):
                            conn.execute(
                                "UPDATE shopping_items SET store_name = ?, estimated_price = ?, notes = ? WHERE id = ?",
                                (upd_store[:160], upd_price[:80], upd_notes[:500], ex["id"]),
                            )
                            ex["store_name"], ex["estimated_price"], ex["notes"] = upd_store, upd_price, upd_notes
                        merged_count += 1
                    else:
                        created = create_shopping_item(
                            conn,
                            {
                                "itemName": item_name,
                                "countryName": ctry,
                                "storeName": store,
                                "estimatedPrice": price,
                                "notes": notes,
                                "status": "planned",
                            },
                            actor_label=actor_label,
                        )
                        existing_by_key[key] = {
                            "id": created["id"],
                            "item_name": created["itemName"],
                            "store_name": created["storeName"],
                            "estimated_price": created["estimatedPrice"],
                            "notes": created["notes"],
                        }
                        created_count += 1

        if sheet_touched:
            sheets_processed.append(sname)

    wb.close()
    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="shopping.imported_xlsx",
        entity_type="shopping_item",
        details={
            "filename": filename,
            "sheets": sheets_processed,
            "created": created_count,
            "merged": merged_count,
            "skipped": skipped_count,
        },
    )
    return {
        "ok": True,
        "sheets": sheets_processed,
        "createdCount": created_count,
        "mergedCount": merged_count,
        "skippedCount": skipped_count,
    }
