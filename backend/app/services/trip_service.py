from __future__ import annotations

import json
import re
import sqlite3
from datetime import date, timedelta
from typing import Any

from app.ai.ollama_router import LocalAIRouter
from app.config import Settings
from app.db.database import log_audit, new_id, utc_now_iso
from app.services.places_service import get_place, normalize_country, slugify
from app.services.web_research import (
    estimate_segment_route,
    fetch_public_url_metadata,
    haversine_km,
    search_web_free,
)


def parse_trip_cities(city_name: str) -> list[str]:
    """Parse single or multi-city string (e.g. 'Tokyo, Osaka' or 'Tokyo / Kyoto') into clean city names."""
    parts = [p.strip() for p in re.split(r"[,/&→>]+", city_name or "") if p.strip()]
    dedup: list[str] = []
    seen: set[str] = set()
    for p in parts:
        key = p.lower()
        if key not in seen:
            seen.add(key)
            dedup.append(p)
    return dedup or ([city_name.strip()] if (city_name or "").strip() else [])


def resolve_day_city(trip_city_name: str, day_theme_note: str | None) -> str:
    """Resolve the active city for a specific trip day (supports multi-city itineraries)."""
    note = (day_theme_note or "").strip()
    if note.lower().startswith("kota:"):
        c = note.split(":", 1)[1].strip()
        if c:
            return c
    cities = parse_trip_cities(trip_city_name)
    if note and any(note.lower() == c.lower() for c in cities):
        return note
    return cities[0] if cities else (trip_city_name or "").strip()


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
                "dayCity": resolve_day_city(row["city_name"], d["theme_note"]),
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
        "cities": parse_trip_cities(row["city_name"]),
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

    cities = parse_trip_cities(city_name)
    normalized_city_label = ", ".join(cities)
    raw_day_cities = payload.get("dayCities") if isinstance(payload.get("dayCities"), list) else None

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
            normalized_city_label[:160],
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

    total_days = len(dates)
    for idx, d_str in enumerate(dates, start=1):
        if raw_day_cities and idx - 1 < len(raw_day_cities) and str(raw_day_cities[idx - 1]).strip():
            assigned_city = str(raw_day_cities[idx - 1]).strip()
        elif len(cities) > 1:
            city_idx = min(len(cities) - 1, ((idx - 1) * len(cities)) // total_days)
            assigned_city = cities[city_idx]
        else:
            assigned_city = cities[0] if cities else city_name
        theme_note = f"Kota: {assigned_city}" if assigned_city else ""
        conn.execute(
            "INSERT INTO trip_days (id, trip_id, day_number, trip_date, theme_note) VALUES (?, ?, ?, ?, ?)",
            (new_id("day"), trip_id, idx, d_str, theme_note),
        )

    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="trip.created",
        entity_type="trip",
        entity_id=trip_id,
        details={"name": name, "cities": cities, "days": len(dates)},
    )
    return get_trip(conn, trip_id)  # type: ignore[return-value]


def update_trip_day_city(
    conn: sqlite3.Connection,
    trip_id: str,
    day_number: int,
    day_city: str,
    *,
    actor_label: str = "dashboard",
) -> dict[str, Any] | None:
    trip = conn.execute("SELECT * FROM trips WHERE id = ?", (trip_id,)).fetchone()
    if not trip:
        return None
    day = conn.execute(
        "SELECT id FROM trip_days WHERE trip_id = ? AND day_number = ?",
        (trip_id, day_number),
    ).fetchone()
    if not day:
        return None
    clean_city = (day_city or "").strip()[:80]
    if not clean_city:
        raise ValueError("Nama kota hari tidak boleh kosong.")
    conn.execute(
        "UPDATE trip_days SET theme_note = ? WHERE id = ?",
        (f"Kota: {clean_city}", day["id"]),
    )
    # Also ensure trip.city_name includes this city if newly added
    existing_cities = parse_trip_cities(trip["city_name"])
    if not any(c.lower() == clean_city.lower() for c in existing_cities):
        existing_cities.append(clean_city)
        conn.execute(
            "UPDATE trips SET city_name = ?, updated_at = ? WHERE id = ?",
            (", ".join(existing_cities)[:160], utc_now_iso(), trip_id),
        )
    log_audit(
        conn,
        actor_label=actor_label,
        actor_source="dashboard",
        action="trip.day_city_updated",
        entity_type="trip_day",
        entity_id=day["id"],
        details={"dayNumber": day_number, "dayCity": clean_city},
    )
    return get_trip(conn, trip_id)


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

    day_items = conn.execute(
        "SELECT * FROM itinerary_items WHERE trip_day_id = ? ORDER BY sort_order, id",
        (day["id"],),
    ).fetchall()
    locked_rows = [row for row in day_items if row["locked"]]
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

    # Candidate places strictly from SQLite matching THIS DAY'S city (supports multi-city trips cleanly!)
    # Prioritize non-Hotel spots for sightseeing/dining stops so hotels aren't scheduled as daytime visits
    active_city = resolve_day_city(trip["city_name"], day["theme_note"])
    city_slug = slugify(active_city)

    city_candidates = conn.execute(
        """
        SELECT * FROM places
        WHERE city_slug = ?
        ORDER BY
            CASE WHEN LOWER(COALESCE(category, '')) = 'hotel' THEN 1 ELSE 0 END ASC,
            is_saved DESC,
            added_order DESC
        """,
        (city_slug,),
    ).fetchall()

    pool = [
        r
        for r in city_candidates
        if r["id"] not in locked_place_ids
        and r["id"] not in other_used_ids
        and (r["category"] or "").lower() != "hotel"
    ]
    if not pool:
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

    # Compute sequential schedule starting after any existing locked items or 10:00 (realistic shop/dining opening)
    current_min = 10 * 60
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
    new_items = []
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
        new_items.append(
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

    # No network calls inside the write transaction. Reject a stale plan rather
    # than overwriting edits made while route estimates were in flight.
    if not conn.in_transaction:
        conn.execute("BEGIN IMMEDIATE")
    current_trip = conn.execute("SELECT * FROM trips WHERE id = ?", (trip_id,)).fetchone()
    current_day = conn.execute("SELECT * FROM trip_days WHERE id = ?", (day["id"],)).fetchone()
    current_items = conn.execute(
        "SELECT * FROM itinerary_items WHERE trip_day_id = ? ORDER BY sort_order, id",
        (day["id"],),
    ).fetchall()
    if current_trip != trip or current_day != day or current_items != day_items:
        raise ValueError("Itinerary changed while routes were being calculated. Please regenerate it.")

    conn.execute(
        "DELETE FROM itinerary_items WHERE trip_day_id = ? AND locked = 0",
        (day["id"],),
    )
    conn.executemany(
        """
        INSERT INTO itinerary_items (
            id, trip_day_id, place_id, sort_order, start_time, end_time,
            duration_minutes, locked, notes, route_url, travel_time_note, hours_note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
        """,
        new_items,
    )

    insufficient = (len(locked_rows) + len(ordered_new)) < target_stops
    shortage_message = None
    if insufficient:
        total_now = len(locked_rows) + len(ordered_new)
        shortage_message = (
            f"Database lokal saat ini hanya memiliki {total_now} tempat yang cocok untuk "
            f"{active_city}, {trip['country_name']} (target {target_stops} tempat). "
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
            "dayCity": active_city,
            "lockedPreserved": len(locked_rows),
            "addedCount": len(ordered_new),
            "rejectedHallucinatedIds": rejected_ai_ids,
            "insufficient": insufficient,
        },
    )

    return {
        "trip": get_trip(conn, trip_id),
        "dayNumber": day_number,
        "dayCity": active_city,
        "lockedPreserved": len(locked_rows),
        "addedCount": len(ordered_new),
        "rejectedHallucinatedIds": rejected_ai_ids,
        "insufficientPlaces": insufficient,
        "shortageMessage": shortage_message,
        "suggestedDiscoveryQuery": f"Rekomendasi tempat makan dan wisata menarik di {active_city}, {trip['country_name']}"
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

        start_time = payload.get("startTime") or "10:00"
        duration = int(payload.get("durationMinutes") or 90)
        end_time = payload.get("endTime") or _format_minutes(_parse_hhmm(start_time) + duration)
        route_info = await estimate_segment_route(None, dict(place_row), settings)
        if not conn.in_transaction:
            conn.execute("BEGIN IMMEDIATE")
        if payload.get("preventTripDuplicate") and conn.execute(
            """SELECT 1 FROM itinerary_items i JOIN trip_days d ON d.id = i.trip_day_id
               WHERE d.trip_id = ? AND i.place_id = ?""",
            (trip_id, place_id),
        ).fetchone():
            raise ValueError("Tempat ini sudah dijadwalkan di trip tersebut.")
        max_sort = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM itinerary_items WHERE trip_day_id = ?",
            (day["id"],),
        ).fetchone()["m"]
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
    created = conn.execute("SELECT * FROM shopping_items WHERE id = ?", (sid,)).fetchone()
    return {
        "id": created["id"],
        "tripId": created["trip_id"],
        "itemName": created["item_name"],
        "countryName": created["country_name"],
        "storeName": created["store_name"],
        "estimatedPrice": created["estimated_price"],
        "forWhom": created["for_whom"],
        "status": created["status"],
        "notes": created["notes"],
        "createdBy": created["created_by"],
        "createdAt": created["created_at"],
        "updatedAt": created["updated_at"],
    }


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


async def enrich_shopping_item_info(
    conn: sqlite3.Connection,
    item_id: str,
    settings: Settings,
    router: LocalAIRouter,
    *,
    actor_label: str = "dashboard",
) -> dict[str, Any]:
    """Use free public web search + Local Qwen3.5 4B to look up concise factual info about a shopping item/souvenir."""
    row = conn.execute("SELECT * FROM shopping_items WHERE id = ?", (item_id,)).fetchone()
    if not row:
        raise LookupError("Item belanja tidak ditemukan.")

    item_name = row["item_name"]
    country = row["country_name"]
    query = f"{item_name} {country} souvenir snack product"
    web_res = await search_web_free(query, settings, limit=4)
    results = web_res.get("results") or []
    sources = [r["url"] for r in results if r.get("url")]

    snippets = "\n".join(f"- {r['title']} ({r['url']}): {r['snippet']}" for r in results)
    system_prompt = (
        "Kamu adalah asisten riset oleh-oleh & barang belanja Travel AI lokal. "
        "Buat ringkasan faktual 1-2 kalimat dalam bahasa Indonesia tentang barang berikut HANYA dari informasi sumber publik atau pengetahuan produk yang jelas (JANGAN mengarang harga palsu atau toko palsu — isi null bila tidak disebut). "
        "Kembalikan JSON ketat: "
        '{"summary": string|null, "storeSuggestion": string|null, "estimatedPrice": string|null}'
    )
    user_prompt = (
        f"Barang: {item_name}\n"
        f"Negara: {country}\n"
        f"Toko saat ini: {row['store_name'] or '-'}\n"
        f"Harga saat ini: {row['estimated_price'] or '-'}\n"
        f"Catatan saat ini: {row['notes'] or '-'}\n"
        f"Sumber web gratis:\n{snippets or '(tidak ada cuplikan web)'}"
    )

    updated_fields: list[str] = []
    ai_res = await router.chat_json(
        task_type="extraction",
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        num_predict=260,
    )
    data = ai_res.get("data") or {}

    new_notes = row["notes"] or ""
    summary = data.get("summary")
    if isinstance(summary, str) and summary.strip() and summary.strip().lower() not in ("null", "none"):
        clean_sum = summary.strip()[:380]
        if not new_notes or len(new_notes) <= 35:
            new_notes = clean_sum
            updated_fields.append("notes")
        elif clean_sum.lower() not in new_notes.lower():
            new_notes = f"{new_notes} — {clean_sum}"[:480]
            updated_fields.append("notes")

    new_store = row["store_name"] or ""
    store_sug = data.get("storeSuggestion")
    if not new_store and isinstance(store_sug, str) and store_sug.strip() and store_sug.strip().lower() not in ("null", "none"):
        new_store = store_sug.strip()[:160]
        updated_fields.append("storeName")

    new_price = row["estimated_price"] or ""
    price_sug = data.get("estimatedPrice")
    if not new_price and isinstance(price_sug, str) and price_sug.strip() and price_sug.strip().lower() not in ("null", "none"):
        new_price = price_sug.strip()[:80]
        updated_fields.append("estimatedPrice")

    if updated_fields:
        conn.execute(
            "UPDATE shopping_items SET store_name = ?, estimated_price = ?, notes = ?, updated_at = ? WHERE id = ?",
            (new_store, new_price, new_notes, utc_now_iso(), item_id),
        )
        log_audit(
            conn,
            actor_label=actor_label,
            actor_source="dashboard",
            action="shopping.enriched",
            entity_type="shopping_item",
            entity_id=item_id,
            details={"updatedFields": updated_fields, "sources": sources[:2]},
        )

    refreshed = conn.execute("SELECT * FROM shopping_items WHERE id = ?", (item_id,)).fetchone()
    return {
        "updatedFields": updated_fields,
        "sourcesUsed": sources[:2],
        "modelUsed": ai_res.get("modelUsed"),
        "item": {
            "id": refreshed["id"],
            "tripId": refreshed["trip_id"],
            "itemName": refreshed["item_name"],
            "countryName": refreshed["country_name"],
            "storeName": refreshed["store_name"],
            "estimatedPrice": refreshed["estimated_price"],
            "forWhom": refreshed["for_whom"],
            "status": refreshed["status"],
            "notes": refreshed["notes"],
            "createdBy": refreshed["created_by"],
            "createdAt": refreshed["created_at"],
            "updatedAt": refreshed["updated_at"],
        },
    }


async def extract_shopping_item_from_url(
    url: str,
    extra_text: str,
    settings: Settings,
    router: LocalAIRouter,
) -> dict[str, Any]:
    """
    Extract a shopping / souvenir item from a public TikTok, Instagram, or website URL
    using public metadata ONLY (no login bypass, no video download) + Local Qwen3.5 4B.
    """
    clean_url = (url or "").strip()
    clean_note = (extra_text or "").strip()
    meta: dict[str, Any] = {}
    if clean_url:
        meta = await fetch_public_url_metadata(clean_url, settings)

    if clean_url and meta.get("blockedWall") and not clean_note:
        return {
            "ok": False,
            "needsClarification": True,
            "message": (
                f"{meta.get('platform', 'Platform')} membatasi caption publik halaman ini. "
                "Travel AI tidak melewati login/mengunduh video — silakan tempel sedikit caption/nama barang di kolom catatan."
            ),
            "metadata": meta,
            "draft": None,
        }

    desc_text = (meta.get("description") or "").strip()
    title_text = (meta.get("title") or "").strip()
    parts = [
        f"Catatan pengguna: {clean_note}" if clean_note else "",
        f"URL: {meta.get('canonicalUrl') or clean_url}" if clean_url else "",
        f"Kreator: {meta.get('author')}" if meta.get("author") else "",
        f"Judul publik: {title_text}" if title_text and title_text not in desc_text else "",
        f"Caption publik: {desc_text[:900]}" if desc_text else "",
    ]
    combined = "\n".join(p for p in parts if p)

    system_prompt = (
        "Kamu adalah extractor barang belanja & oleh-oleh Travel AI lokal (Qwen3.5 4B). "
        "Ekstrak 1 barang / produk / oleh-oleh utama dari caption/metadata publik di bawah. "
        "ATURAN KETAT: JANGAN menebak harga atau toko jika tidak disebut — isi string kosong '' bila tidak diketahui. "
        "Kembalikan JSON ketat: "
        '{"itemName": string, "countryName": string, "storeName": string, "estimatedPrice": string, "notes": string}'
    )
    ai_res = await router.chat_json(
        task_type="extraction",
        system_prompt=system_prompt,
        user_prompt=combined or "Input kosong",
        num_predict=300,
    )
    data = ai_res.get("data") or {}
    item_name = str(data.get("itemName") or "").strip()
    if not item_name or item_name.lower() in ("null", "none"):
        return {
            "ok": False,
            "needsClarification": True,
            "message": "Nama barang belum terbaca jelas dari metadata publik. Mohon tambahkan nama barang pada kolom catatan.",
            "metadata": meta,
            "draft": None,
            "modelUsed": ai_res.get("modelUsed"),
        }

    def _clean(v: Any) -> str:
        s = str(v or "").strip()
        return "" if s.lower() in ("null", "none", "unknown", "n/a") else s

    src_note = _clean(data.get("notes"))
    if clean_url and meta.get("platform"):
        src_ref = f"Sumber: {meta['platform']} ({meta.get('canonicalUrl') or clean_url})"
        src_note = f"{src_note} · {src_ref}" if src_note else src_ref

    return {
        "ok": True,
        "needsClarification": False,
        "modelUsed": ai_res.get("modelUsed"),
        "metadata": meta,
        "draft": {
            "itemName": item_name[:160],
            "countryName": _clean(data.get("countryName")) or "Japan",
            "storeName": _clean(data.get("storeName"))[:160],
            "estimatedPrice": _clean(data.get("estimatedPrice"))[:80],
            "notes": src_note[:480],
        },
    }


_FX_CACHE: dict[str, Any] = {"ts": 0.0, "data": None}
_FALLBACK_IDR_PER_UNIT: dict[str, float] = {
    "JPY": 106.0,
    "MYR": 3650.0,
    "VND": 0.64,
    "KRW": 11.4,
    "THB": 470.0,
    "SGD": 12200.0,
    "TWD": 500.0,
    "HKD": 2080.0,
    "USD": 16200.0,
}


async def fetch_live_idr_rates(settings: Settings, *, force_refresh: bool = False) -> dict[str, Any]:
    """Fetch free public exchange rates (IDR per 1 unit of foreign currency) with 1h cache & honest fallback."""
    import time
    import httpx

    now_ts = time.monotonic()
    if not force_refresh and _FX_CACHE["data"] and (now_ts - _FX_CACHE["ts"]) < 3600:
        return _FX_CACHE["data"]

    if settings.web_search_enabled:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(
                    "https://open.er-api.com/v6/latest/IDR",
                    headers={"User-Agent": settings.web_user_agent},
                )
                if r.status_code == 200:
                    payload = r.json()
                    raw_rates = payload.get("rates") or {}
                    idr_per_unit: dict[str, float] = {}
                    for code, fallback_val in _FALLBACK_IDR_PER_UNIT.items():
                        per_idr = raw_rates.get(code)
                        if isinstance(per_idr, (int, float)) and per_idr > 0:
                            idr_per_unit[code] = round(1.0 / float(per_idr), 4)
                        else:
                            idr_per_unit[code] = fallback_val
                    result = {
                        "live": True,
                        "source": "open.er-api.com (gratis)",
                        "updatedAt": payload.get("time_last_update_utc") or utc_now_iso(),
                        "idrPerUnit": idr_per_unit,
                    }
                    _FX_CACHE["ts"] = now_ts
                    _FX_CACHE["data"] = result
                    return result
        except Exception:
            pass

    return {
        "live": False,
        "source": "Kurs referensi offline (dapat diedit manual)",
        "updatedAt": utc_now_iso(),
        "idrPerUnit": dict(_FALLBACK_IDR_PER_UNIT),
    }
