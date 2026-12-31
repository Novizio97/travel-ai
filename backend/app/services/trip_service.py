from __future__ import annotations

import json
import sqlite3
from datetime import date, timedelta
from typing import Any

from app.config import Settings
from app.db.database import log_audit, new_id, utc_now_iso
from app.services.places_service import get_place, normalize_country, slugify
from app.services.web_research import estimate_segment_route, haversine_km


def _date_range(start_iso: str, end_iso: str) -> list[str]:
    start = date.fromisoformat(start_iso[:10])
    end = date.fromisoformat(end_iso[:10])
    if end < start:
        raise ValueError("Tanggal selesai tidak boleh lebih awal dari tanggal mulai.")
    span = (end - start).days + 1
    if span > 30:
        raise ValueError("Maksimal durasi satu trip adalah 30 hari.")
    return [(start + timedelta(days=i)).isoformat() for i in range(span)]


def serialize_trip(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    day_rows = conn.execute(
        "SELECT * FROM trip_days WHERE trip_id = ? ORDER BY day_number ASC",
        (row["id"],),
    ).fetchall()
    days: list[dict[str, Any]] = []
    for d in day_rows:
        item_rows = conn.execute(
            """
            SELECT i.*, p.name AS place_name, p.category AS place_category,
                   p.city_name AS place_city, p.country_name AS place_country,
                   p.district AS place_district, p.address AS place_address,
                   p.opening_hours AS place_opening_hours, p.lat AS place_lat, p.lng AS place_lng,
                   p.maps_url AS place_maps_url
            FROM itinerary_items i
            JOIN places p ON p.id = i.place_id
            WHERE i.trip_day_id = ?
            ORDER BY i.sort_order ASC
            """,
            (d["id"],),
        ).fetchall()
        days.append(
            {
                "id": d["id"],
                "dayNumber": d["day_number"],
                "tripDate": d["trip_date"],
                "themeNote": d["theme_note"],
                "items": [
                    {
                        "id": it["id"],
                        "tripDayId": it["trip_day_id"],
                        "placeId": it["place_id"],
                        "placeName": it["place_name"],
                        "placeCategory": it["place_category"],
                        "placeCity": it["place_city"],
                        "placeCountry": it["place_country"],
                        "placeDistrict": it["place_district"],
                        "placeAddress": it["place_address"],
                        "placeOpeningHours": it["place_opening_hours"],
                        "coordinates": (
                            {"lat": it["place_lat"], "lng": it["place_lng"]}
                            if it["place_lat"] is not None and it["place_lng"] is not None
                            else None
                        ),
                        "sortOrder": it["sort_order"],
                        "startTime": it["start_time"],
                        "endTime": it["end_time"],
                        "durationMinutes": it["duration_minutes"],
                        "locked": bool(it["locked"]),
                        "notes": it["notes"],
                        "routeUrl": it["route_url"],
                        "travelTimeNote": it["travel_time_note"],
                        "hoursNote": it["hours_note"],
                    }
                    for it in item_rows
                ],
            }
        )

    return {
        "id": row["id"],
        "name": row["name"],
        "countryName": row["country_name"],
        "cityName": row["city_name"],
        "startDate": row["start_date"],
        "endDate": row["end_date"],
        "hotelName": row["hotel_name"],
        "hotelAddress": row["hotel_address"],
        "hotelCoordinates": (
            {"lat": row["hotel_lat"], "lng": row["hotel_lng"]}
            if row["hotel_lat"] is not None and row["hotel_lng"] is not None
            else None
        ),
        "travelersCount": int(row["travelers_count"]),
        "preferences": row["preferences"],
        "notes": row["notes"],
        "days": days,
        "createdBy": row["created_by"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def list_trips(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM trips ORDER BY created_at DESC").fetchall()
    return [serialize_trip(conn, r) for r in rows]


def get_trip(conn: sqlite3.Connection, trip_id: str) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM trips WHERE id = ?", (trip_id,)).fetchone()
    if not row:
        return None
    return serialize_trip(conn, row)


def create_trip(
    conn: sqlite3.Connection,
    payload: dict[str, Any],
    *,
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    name = (payload.get("name") or "").strip()
    country_raw = (payload.get("countryName") or "").strip()
    city_name = (payload.get("cityName") or "").strip()
    start_date = (payload.get("startDate") or "").strip()
    end_date = (payload.get("endDate") or "").strip()
    if not (name and country_raw and city_name and start_date and end_date):
        raise ValueError("Nama trip, negara, kota, tanggal mulai, dan tanggal selesai wajib diisi.")

    _, country_name = normalize_country(country_raw)
    dates = _date_range(start_date, end_date)
    trip_id = new_id("trp")
    now = utc_now_iso()

    conn.execute(
        """
        INSERT INTO trips (
            id, name, country_name, city_name, start_date, end_date,
            hotel_name, hotel_address, hotel_lat, hotel_lng,
            travelers_count, preferences, notes, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            trip_id,
            name[:160],
            country_name,
            city_name[:120],
            dates[0],
            dates[-1],
            (payload.get("hotelName") or "").strip() or None,
            (payload.get("hotelAddress") or "").strip() or None,
            payload.get("hotelLat"),
            payload.get("hotelLng"),
            max(1, int(payload.get("travelersCount") or 2)),
            (payload.get("preferences") or "").strip()[:1000],
            (payload.get("notes") or "").strip()[:1000],
            actor_label,
            now,
            now,
        ),
    )

    for idx, d_str in enumerate(dates, start=1):
        conn.execute(
            "INSERT INTO trip_days (id, trip_id, day_number, trip_date, theme_note) VALUES (?, ?, ?, ?, '')",
            (new_id("day"), trip_id, idx, d_str),
        )

    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="trip.created",
        entity_type="trip",
        entity_id=trip_id,
        details={"name": name, "city": city_name, "days": len(dates)},
    )
    return get_trip(conn, trip_id)  # type: ignore[return-value]


def delete_trip(conn: sqlite3.Connection, trip_id: str, actor_label: str = "dashboard") -> bool:
    cur = conn.execute("DELETE FROM trips WHERE id = ?", (trip_id,))
    if cur.rowcount == 0:
        return False
    log_audit(conn, actor_label=actor_label, actor_source="dashboard", action="trip.deleted", entity_type="trip", entity_id=trip_id)
    return True


def validate_itinerary_place_ids(conn: sqlite3.Connection, candidate_place_ids: list[str]) -> list[str]:
    """
    Strict DB-only validator: drops any ID that does not exist in SQLite `places`.
    Guarantees zero hallucinated/model-invented places ever enter an itinerary.
    """
    if not candidate_place_ids:
        return []
    valid_ids: list[str] = []
    seen: set[str] = set()
    for pid in candidate_place_ids:
        if not isinstance(pid, str) or pid in seen:
            continue
        exists = conn.execute("SELECT id FROM places WHERE id = ?", (pid,)).fetchone()
        if exists:
            valid_ids.append(pid)
            seen.add(pid)
    return valid_ids


def _format_minutes(total_min: int) -> str:
    total_min = max(0, min(23 * 60 + 59, total_min))
    return f"{total_min // 60:02d}:{total_min % 60:02d}"


def _parse_hhmm(hhmm: str, fallback: int = 540) -> int:
    try:
        h, m = hhmm.strip().split(":", 1)
        return int(h) * 60 + int(m)
    except Exception:
        return fallback


def _order_by_proximity(
    origin: dict[str, Any] | None,
    places: list[sqlite3.Row],
) -> list[sqlite3.Row]:
    """Nearest-neighbor ordering for places with coordinates, preserving order for those without."""
    with_coords = [p for p in places if p["lat"] is not None and p["lng"] is not None]
    without_coords = [p for p in places if p["lat"] is None or p["lng"] is None]
    if len(with_coords) <= 1:
        return with_coords + without_coords

    ordered: list[sqlite3.Row] = []
    remaining = list(with_coords)
    cur_lat = origin["lat"] if origin and origin.get("lat") is not None else remaining[0]["lat"]
    cur_lng = origin["lng"] if origin and origin.get("lng") is not None else remaining[0]["lng"]

    while remaining:
        best_idx = min(
            range(len(remaining)),
            key=lambda i: haversine_km(cur_lat, cur_lng, remaining[i]["lat"], remaining[i]["lng"]),
        )
        nxt = remaining.pop(best_idx)
        ordered.append(nxt)
        cur_lat, cur_lng = nxt["lat"], nxt["lng"]

    return ordered + without_coords


async def generate_day_itinerary(
    conn: sqlite3.Connection,
    trip_id: str,
    day_number: int,
    settings: Settings,
    *,
    ai_selected_ids: list[str] | None = None,
    ai_notes_by_id: dict[str, str] | None = None,
    target_stops: int = 4,
    actor_label: str = "dashboard",
) -> dict[str, Any]:
    """
    Generate or regenerate a single trip day using ONLY places in SQLite `places`.
    - Preserves all locked items (`locked = 1`) untouched.
    - Rejects any non-DB place ID.
    - Computes route links and honest travel-time & opening-hours notes.
    - If database has insufficient places, explains clearly and offers discovery instead of inventing places.
    """
    trip = conn.execute("SELECT * FROM trips WHERE id = ?", (trip_id,)).fetchone()
    if not trip:
        raise LookupError("Trip tidak ditemukan.")

    day = conn.execute(
        "SELECT * FROM trip_days WHERE trip_id = ? AND day_number = ?",
        (trip_id, day_number),
    ).fetchone()
    if not day:
        raise LookupError(f"Hari ke-{day_number} tidak ditemukan pada trip ini.")

    # Keep locked items intact
    locked_rows = conn.execute(
        "SELECT * FROM itinerary_items WHERE trip_day_id = ? AND locked = 1 ORDER BY sort_order ASC",
        (day["id"],),
    ).fetchall()
    locked_place_ids = {r["place_id"] for r in locked_rows}

    # Places already used in OTHER days of this trip
    other_used_ids = {
        r["place_id"]
        for r in conn.execute(
            """
            SELECT i.place_id FROM itinerary_items i
            JOIN trip_days d ON d.id = i.trip_day_id
            WHERE d.trip_id = ? AND d.id != ?
            """,
            (trip_id, day["id"]),
        ).fetchall()
    }

    # Candidate places strictly from SQLite matching this trip's city
    # (never pad a Tokyo day with places from Fukuoka 1,000 km away!)
    city_slug = slugify(trip["city_name"])

    city_candidates = conn.execute(
        "SELECT * FROM places WHERE city_slug = ? ORDER BY is_saved DESC, added_order DESC",
        (city_slug,),
    ).fetchall()

    pool = [r for r in city_candidates if r["id"] not in locked_place_ids and r["id"] not in other_used_ids]

    needed = max(0, target_stops - len(locked_rows))
    chosen_rows: list[sqlite3.Row] = []

    # If AI suggested IDs, strictly validate every ID against SQLite!
    rejected_ai_ids: list[str] = []
    if ai_selected_ids:
        valid_ids = validate_itinerary_place_ids(conn, ai_selected_ids)
        rejected_ai_ids = [x for x in ai_selected_ids if x not in valid_ids]
        by_id = {r["id"]: r for r in pool}
        for pid in valid_ids:
            if pid in by_id and len(chosen_rows) < needed:
                chosen_rows.append(by_id[pid])

    # Fill remaining slots deterministically from verified SQLite pool
    chosen_ids = {r["id"] for r in chosen_rows}
    for r in pool:
        if len(chosen_rows) >= needed:
            break
        if r["id"] not in chosen_ids:
            chosen_rows.append(r)
            chosen_ids.add(r["id"])

    hotel_origin = (
        {
            "name": trip["hotel_name"] or trip["city_name"],
            "city_name": trip["city_name"],
            "country_name": trip["country_name"],
            "lat": trip["hotel_lat"],
            "lng": trip["hotel_lng"],
        }
        if trip["hotel_name"] or (trip["hotel_lat"] is not None and trip["hotel_lng"] is not None)
        else None
    )

    ordered_new = _order_by_proximity(hotel_origin, chosen_rows)

    # Remove ONLY unlocked items on this day
    conn.execute(
        "DELETE FROM itinerary_items WHERE trip_day_id = ? AND locked = 0",
        (day["id"],),
    )

    # Compute sequential schedule starting after any existing locked items or 09:30
    current_min = 9 * 60 + 30
    if locked_rows:
        last_locked_end = max(_parse_hhmm(r["end_time"], current_min) for r in locked_rows)
        current_min = max(current_min, last_locked_end + 30)

    sort_order = len(locked_rows) + 1
    prev_loc: dict[str, Any] | None = hotel_origin
    if locked_rows:
        last_locked_place = conn.execute(
            "SELECT * FROM places WHERE id = ?", (locked_rows[-1]["place_id"],)
        ).fetchone()
        if last_locked_place:
            prev_loc = dict(last_locked_place)

    notes_map = ai_notes_by_id or {}
    for row in ordered_new:
        duration = 90 if (row["category"] or "") in ("Restaurants", "Cafes") else 120
        start_str = _format_minutes(current_min)
        end_str = _format_minutes(current_min + duration)
        dest_dict = dict(row)
        route_info = await estimate_segment_route(prev_loc, dest_dict, settings)
        hours_note = (
            f"Jam buka tercatat: {row['opening_hours']}"
            if row["opening_hours"]
            else "Jam buka belum terverifikasi — cek sebelum berangkat."
        )
        conn.execute(
            """
            INSERT INTO itinerary_items (
                id, trip_day_id, place_id, sort_order, start_time, end_time,
                duration_minutes, locked, notes, route_url, travel_time_note, hours_note
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
            """,
            (
                new_id("iti"),
                day["id"],
                row["id"],
                sort_order,
                start_str,
                end_str,
                duration,
                notes_map.get(row["id"], row["short_description"] or ""),
                route_info["routeUrl"],
                route_info["travelTimeNote"],
                hours_note,
            ),
        )
        sort_order += 1
        current_min += duration + 30
        prev_loc = dest_dict

    insufficient = (len(locked_rows) + len(ordered_new)) < target_stops
    shortage_message = None
    if insufficient:
        total_now = len(locked_rows) + len(ordered_new)
        shortage_message = (
            f"Database lokal saat ini hanya memiliki {total_now} tempat yang cocok untuk "
            f"{trip['city_name']}, {trip['country_name']} (target {target_stops} tempat). "
            "Travel AI tidak menambahkan tempat karangan — gunakan AI Discovery atau Tambah Tempat untuk melengkapi koleksi terlebih dahulu."
        )

    log_audit(
        conn,
        actor_label=actor_label,
        actor_source="dashboard",
        action="trip.day_generated",
        entity_type="trip_day",
        entity_id=day["id"],
        details={
            "tripId": trip_id,
            "dayNumber": day_number,
            "lockedPreserved": len(locked_rows),
            "addedCount": len(ordered_new),
            "rejectedHallucinatedIds": rejected_ai_ids,
            "insufficient": insufficient,
        },
    )

    return {
        "trip": get_trip(conn, trip_id),
        "dayNumber": day_number,
        "lockedPreserved": len(locked_rows),
        "addedCount": len(ordered_new),
        "rejectedHallucinatedIds": rejected_ai_ids,
        "insufficientPlaces": insufficient,
        "shortageMessage": shortage_message,
        "suggestedDiscoveryQuery": f"Rekomendasi tempat makan dan wisata menarik di {trip['city_name']}, {trip['country_name']}"
        if insufficient
        else None,
    }


async def add_or_update_itinerary_item(
    conn: sqlite3.Connection,
    trip_id: str,
    day_number: int,
    payload: dict[str, Any],
    settings: Settings,
    *,
    item_id: str | None = None,
    actor_label: str = "dashboard",
) -> dict[str, Any]:
    day = conn.execute(
        "SELECT * FROM trip_days WHERE trip_id = ? AND day_number = ?",
        (trip_id, day_number),
    ).fetchone()
    if not day:
        raise LookupError("Hari trip tidak ditemukan.")

    if item_id:
        existing = conn.execute(
            "SELECT * FROM itinerary_items WHERE id = ? AND trip_day_id = ?",
            (item_id, day["id"]),
        ).fetchone()
        if not existing:
            raise LookupError("Item itinerary tidak ditemukan.")

        place_id = payload.get("placeId") or existing["place_id"]
        place_row = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
        if not place_row:
            raise ValueError("placeId tidak valid atau tidak ditemukan di SQLite database.")

        start_time = payload.get("startTime") or existing["start_time"]
        duration = int(payload.get("durationMinutes") or existing["duration_minutes"])
        end_time = payload.get("endTime") or _format_minutes(_parse_hhmm(start_time) + duration)
        sort_order = int(payload.get("sortOrder") or existing["sort_order"])
        locked = 1 if payload.get("locked", bool(existing["locked"])) else 0
        notes = payload.get("notes") if payload.get("notes") is not None else existing["notes"]

        route_info = await estimate_segment_route(None, dict(place_row), settings)
        conn.execute(
            """
            UPDATE itinerary_items
            SET place_id = ?, sort_order = ?, start_time = ?, end_time = ?,
                duration_minutes = ?, locked = ?, notes = ?, route_url = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                place_id,
                sort_order,
                start_time,
                end_time,
                duration,
                locked,
                notes,
                route_info["routeUrl"],
                utc_now_iso(),
                item_id,
            ),
        )
    else:
        place_id = (payload.get("placeId") or "").strip()
        place_row = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
        if not place_row:
            raise ValueError("placeId wajib merujuk pada tempat valid di database SQLite.")

        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM itinerary_items WHERE trip_day_id = ?",
            (day["id"],),
        ).fetchone()["m"]
        start_time = payload.get("startTime") or "10:00"
        duration = int(payload.get("durationMinutes") or 90)
        end_time = payload.get("endTime") or _format_minutes(_parse_hhmm(start_time) + duration)
        route_info = await estimate_segment_route(None, dict(place_row), settings)
        hours_note = (
            f"Jam buka tercatat: {place_row['opening_hours']}"
            if place_row["opening_hours"]
            else "Jam buka belum terverifikasi."
        )
        conn.execute(
            """
            INSERT INTO itinerary_items (
                id, trip_day_id, place_id, sort_order, start_time, end_time,
                duration_minutes, locked, notes, route_url, travel_time_note, hours_note
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                new_id("iti"),
                day["id"],
                place_id,
                int(max_sort) + 1,
                start_time,
                end_time,
                duration,
                1 if payload.get("locked", False) else 0,
                (payload.get("notes") or "").strip(),
                route_info["routeUrl"],
                route_info["travelTimeNote"],
                hours_note,
            ),
        )

    return get_trip(conn, trip_id)  # type: ignore[return-value]


def delete_itinerary_item(conn: sqlite3.Connection, item_id: str) -> bool:
    cur = conn.execute("DELETE FROM itinerary_items WHERE id = ?", (item_id,))
    return cur.rowcount > 0


# ---- Shopping List ----

def list_shopping_items(
    conn: sqlite3.Connection,
    *,
    trip_id: str | None = None,
    status_filter: str | None = None,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if trip_id:
        clauses.append("trip_id = ?")
        params.append(trip_id)
    if status_filter and status_filter != "all":
        clauses.append("status = ?")
        params.append(status_filter)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"SELECT * FROM shopping_items {where_sql} ORDER BY created_at DESC",
        params,
    ).fetchall()
    return [
        {
            "id": r["id"],
            "tripId": r["trip_id"],
            "itemName": r["item_name"],
            "countryName": r["country_name"],
            "storeName": r["store_name"],
            "estimatedPrice": r["estimated_price"],
            "forWhom": r["for_whom"],
            "status": r["status"],
            "notes": r["notes"],
            "createdBy": r["created_by"],
            "createdAt": r["created_at"],
            "updatedAt": r["updated_at"],
        }
        for r in rows
    ]


def create_shopping_item(
    conn: sqlite3.Connection,
    payload: dict[str, Any],
    *,
    actor_label: str = "dashboard",
) -> dict[str, Any]:
    item_name = (payload.get("itemName") or "").strip()
    country_name = (payload.get("countryName") or "").strip()
    if not item_name or not country_name:
        raise ValueError("Nama barang dan negara wajib diisi.")
    status = payload.get("status", "planned")
    if status not in ("planned", "bought", "skipped"):
        status = "planned"
    trip_id = (payload.get("tripId") or "").strip() or None
    if trip_id and not conn.execute("SELECT 1 FROM trips WHERE id = ?", (trip_id,)).fetchone():
        trip_id = None

    sid = new_id("shp")
    now = utc_now_iso()
    conn.execute(
        """
        INSERT INTO shopping_items (
            id, trip_id, item_name, country_name, store_name, estimated_price,
            for_whom, status, notes, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            sid,
            trip_id,
            item_name[:160],
            country_name[:80],
            (payload.get("storeName") or "").strip()[:160],
            (payload.get("estimatedPrice") or "").strip()[:80],
            (payload.get("forWhom") or "").strip()[:80],
            status,
            (payload.get("notes") or "").strip()[:500],
            actor_label,
            now,
            now,
        ),
    )
    log_audit(conn, actor_label=actor_label, actor_source="dashboard", action="shopping.created", entity_type="shopping_item", entity_id=sid)
    return list_shopping_items(conn)[0]


def update_shopping_item(
    conn: sqlite3.Connection,
    item_id: str,
    payload: dict[str, Any],
    *,
    actor_label: str = "dashboard",
) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM shopping_items WHERE id = ?", (item_id,)).fetchone()
    if not row:
        return None
    status = payload.get("status", row["status"])
    if status not in ("planned", "bought", "skipped"):
        status = row["status"]
    conn.execute(
        """
        UPDATE shopping_items
        SET item_name = ?, country_name = ?, store_name = ?, estimated_price = ?,
            for_whom = ?, status = ?, notes = ?, trip_id = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            (payload.get("itemName") or row["item_name"]).strip()[:160],
            (payload.get("countryName") or row["country_name"]).strip()[:80],
            (payload.get("storeName") if payload.get("storeName") is not None else row["store_name"]).strip()[:160],
            (payload.get("estimatedPrice") if payload.get("estimatedPrice") is not None else row["estimated_price"]).strip()[:80],
            (payload.get("forWhom") if payload.get("forWhom") is not None else row["for_whom"]).strip()[:80],
            status,
            (payload.get("notes") if payload.get("notes") is not None else row["notes"]).strip()[:500],
            payload.get("tripId") if "tripId" in payload else row["trip_id"],
            utc_now_iso(),
            item_id,
        ),
    )
    log_audit(conn, actor_label=actor_label, actor_source="dashboard", action="shopping.updated", entity_type="shopping_item", entity_id=item_id)
    updated = conn.execute("SELECT * FROM shopping_items WHERE id = ?", (item_id,)).fetchone()
    return {
        "id": updated["id"],
        "tripId": updated["trip_id"],
        "itemName": updated["item_name"],
        "countryName": updated["country_name"],
        "storeName": updated["store_name"],
        "estimatedPrice": updated["estimated_price"],
        "forWhom": updated["for_whom"],
        "status": updated["status"],
        "notes": updated["notes"],
        "createdBy": updated["created_by"],
        "createdAt": updated["created_at"],
        "updatedAt": updated["updated_at"],
    }


def delete_shopping_item(conn: sqlite3.Connection, item_id: str) -> bool:
    cur = conn.execute("DELETE FROM shopping_items WHERE id = ?", (item_id,))
    return cur.rowcount > 0
