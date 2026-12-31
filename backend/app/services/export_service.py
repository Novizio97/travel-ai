from __future__ import annotations

import io
import sqlite3
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

from app.services.places_service import list_places


def export_places_xlsx_bytes(conn: sqlite3.Connection) -> bytes:
    """
    Export all places to .xlsx with planning-only columns:
    Status Kunjungan, Tanggal Rencana, Prioritas, Catatan Pribadi.
    """
    places = list_places(conn)
    wb = Workbook()
    ws = wb.active
    ws.title = "Travel AI Places"

    headers = [
        "Place ID",
        "Nama Tempat",
        "Negara/Wilayah",
        "City",
        "Daerah/District",
        "Kategori",
        "Jenis Makanan",
        "Alamat",
        "Koordinat (Lat, Lng)",
        "Jam Buka",
        "Kisaran Harga",
        "Perlu Reservasi",
        "Penjelasan / Catatan",
        "Tautan Sumber",
        "Tautan Peta",
        "Status Verifikasi",
        "Terakhir Diperiksa",
        # Extra Excel-only planning columns per brief
        "Status Kunjungan",
        "Tanggal Rencana",
        "Prioritas",
        "Catatan Pribadi",
    ]
    ws.append(headers)

    header_fill = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF")
    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    for p in places:
        coords_str = (
            f"{p['coordinates']['lat']:.5f}, {p['coordinates']['lng']:.5f}"
            if p.get("coordinates")
            else ""
        )
        sources_str = "\n".join(
            f"[{s['platform']}] {s['url'] or s['label']}" for s in (p.get("sources") or [])
        )
        ws.append(
            [
                p["id"],
                p["name"],
                p["countryName"],
                p["cityName"],
                p.get("district") or "",
                p.get("category") or "",
                p.get("foodType") or "",
                p.get("address") or "",
                coords_str,
                p.get("openingHours") or "",
                p.get("priceRange") or "",
                p.get("reservationRequired") or "unknown",
                p.get("description") or p.get("shortDescription") or "",
                sources_str,
                p.get("mapsUrl") or "",
                p.get("verificationStatus") or "",
                p.get("lastCheckedAt") or "",
                # Planning columns left cleanly editable by user
                "Belum dikunjungi",
                "",
                "Sedang",
                "",
            ]
        )

    ws.freeze_panes = "A2"
    widths = [16, 28, 18, 16, 18, 16, 18, 32, 22, 22, 18, 16, 38, 38, 30, 18, 20, 18, 16, 14, 30]
    for idx, width in enumerate(widths, start=1):
        col_letter = ws.cell(row=1, column=idx).column_letter
        ws.column_dimensions[col_letter].width = width

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
