"""
Comprehensive automated tests for Travel AI (synthetic fixtures clearly labeled as synthetic).
Note: 20-link real user benchmark is NOT RUN here — waiting for user-provided dataset & expected results.
"""
from __future__ import annotations

import asyncio
import io
import json
import sys
from pathlib import Path

import pytest
import httpx
from fastapi.testclient import TestClient
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT))

from app.ai.job_queue import enqueue_job, recover_interrupted_jobs
from app.ai.ollama_router import LocalAIRouter
from app.auth import hash_pin
from app.config import Settings
from app.db.database import get_conn, run_migrations
from app.main import create_app
from app.services.trip_service import generate_day_itinerary
from app.services.url_safety import canonicalize_url, validate_public_url
from app.services import web_research
from app.telegram.bot_service import TelegramBotService
from scripts.backup_db import create_sqlite_backup
from scripts.restore_db import verify_and_restore


@pytest.fixture()
def test_env(tmp_path: Path):
    db_path = tmp_path / "test_travel_ai.db"
    backup_dir = tmp_path / "backups"
    tmp_media = tmp_path / "tmp_media"
    settings = Settings(
        db_path=str(db_path),
        backup_dir=str(backup_dir),
        tmp_media_dir=str(tmp_media),
        dashboard_pin_hash=hash_pin("9876"),
        internal_bot_secret="test-internal-secret-value",
        pin_max_attempts=3,
        pin_lockout_seconds=120,
        telegram_bot_token="synthetic-token",
        telegram_allowed_group_id="-100123456789",
        telegram_allowed_user_ids="1001,1002",
        telegram_admin_user_ids="1001",
        web_search_enabled=False,
        routing_enabled=False,
        geocode_enabled=False,
        frontend_dist_dir=str(tmp_path / "no_dist"),
    )
    app = create_app(settings, start_workers=False)
    with TestClient(app) as client:
        yield client, settings, db_path, backup_dir


def _login(client: TestClient, pin: str = "9876", actor: str = "SyntheticTester"):
    return client.post("/api/auth/login", json={"pin": pin, "actorLabel": actor})


def test_public_request_checks_each_redirect_before_sending(monkeypatch):
    events = []

    def validate(url):
        events.append(("validate", url))
        return (not url.endswith("/rejected"), url, "Rejected by test policy")

    def respond(request):
        events.append(("send", str(request.url)))
        return httpx.Response(302, headers={"location": "/rejected"})

    monkeypatch.setattr(web_research, "validate_public_url", validate)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            with pytest.raises(httpx.InvalidURL, match="Rejected by test policy"):
                await web_research.request_public_url(client, "GET", "https://example.com/start")

    asyncio.run(run())
    assert events == [
        ("validate", "https://example.com/start"),
        ("send", "https://example.com/start"),
        ("validate", "https://example.com/rejected"),
    ]


def test_mcp_saves_place_and_skips_duplicate_without_mutating_it(test_env):
    _, settings, db_path, _ = test_env
    app = create_app(settings.model_copy(update={"mcp_access_token": "test-mcp-token"}), start_workers=False)
    headers = {"Accept": "application/json, text/event-stream", "Authorization": "Bearer test-mcp-token"}
    place = {
        "name": "Synthetic MCP Cafe", "city": "Osaka", "country": "Japan", "address": "Original",
        "latitude": 34.7, "longitude": 135.5, "opening_hours": "Mon–Fri 09:00–17:00",
        "price_range": "JPY 1,000–2,000", "reservation_required": "no", "food_type": "Coffee",
        "maps_url": "https://example.org/map", "source_urls": ["https://example.org/cafe"],
    }
    request = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": "save_place", "arguments": {"place": place}},
    }
    with TestClient(app, base_url="http://127.0.0.1:8787") as client:
        assert client.post("/mcp/", json=request).status_code == 401
        listing = client.post("/mcp/", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        tool = listing.json()["result"]["tools"][0]
        assert tool["name"] == "save_place"
        assert "Research missing essential details" in tool["description"]
        save_result = client.post("/mcp/", headers=headers, json=request).json()["result"]
        assert not save_result.get("isError"), save_result
        saved = save_result["structuredContent"]
        assert saved["status"] == "saved"
        place["opening_hours"] = "Should not overwrite"
        duplicate = client.post("/mcp/", headers=headers, json=request).json()["result"]["structuredContent"]
        assert duplicate == {"status": "skipped_duplicate", "placeId": saved["placeId"]}
        with get_conn(db_path) as conn:
            rows = conn.execute(
                """SELECT address, lat, lng, opening_hours, price_range, reservation_required, food_type, maps_url
                   FROM places WHERE name = ?""",
                (place["name"],),
            ).fetchall()
            assert [tuple(row) for row in rows] == [(
                "Original", 34.7, 135.5, "Mon–Fri 09:00–17:00", place["price_range"], "no", "Coffee", place["maps_url"],
            )]
            source = conn.execute("SELECT canonical_url FROM place_sources WHERE place_id = ?", (saved["placeId"],)).fetchone()
            assert source["canonical_url"] == place["source_urls"][0]


def test_migrations_idempotent_and_tables_exist(test_env):
    _, _, db_path, _ = test_env
    # Running migrations a second time must be a no-op
    applied_again = run_migrations(db_path)
    assert applied_again == []

    required_tables = {
        "schema_migrations",
        "places",
        "place_sources",
        "place_field_provenance",
        "chat_messages",
        "knowledge_items",
        "knowledge_versions",
        "review_items",
        "trips",
        "trip_days",
        "itinerary_items",
        "shopping_items",
        "jobs",
        "audit_events",
        "telegram_drafts",
    }
    with get_conn(db_path) as conn:
        found = {
            r["name"]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
    assert required_tables.issubset(found)


def test_auth_pin_cookie_lockout_and_no_secret_leak(test_env):
    client, settings, _, _ = test_env

    # Unauthenticated blocked
    assert client.get("/api/places").status_code == 401

    # Wrong PIN attempts trigger lockout on 3rd failure
    assert _login(client, "0000").status_code == 401
    assert _login(client, "1111").status_code == 401
    assert _login(client, "2222").status_code == 429
    # Even right PIN blocked during lockout
    assert _login(client, "9876").status_code == 429

    # Login from different client IP succeeds and sets HttpOnly session cookie
    res = client.post(
        "/api/auth/login",
        json={"pin": "9876", "actorLabel": "Marshal"},
        headers={"x-forwarded-for": "100.64.0.99"},
    )
    assert res.status_code == 200
    assert settings.session_cookie_name in res.cookies

    # Authenticated access works & system status never exposes secrets
    status_resp = client.get("/api/system/status")
    assert status_resp.status_code == 200
    raw = status_resp.text
    assert "9876" not in raw
    assert "synthetic-token" not in raw
    assert "test-internal-secret-value" not in raw


def test_url_safety_blocks_private_and_canonicalizes():
    ok, _, _ = validate_public_url("http://127.0.0.1:8787/api/health", resolve_dns=False)
    assert not ok
    ok, _, _ = validate_public_url("http://169.254.169.254/latest/meta-data/", resolve_dns=False)
    assert not ok
    ok, _, _ = validate_public_url("file:///etc/passwd", resolve_dns=False)
    assert not ok
    ok, canon, _ = validate_public_url(
        "https://www.tiktok.com/@creator/video/12345/?utm_source=copy&igsh=abc",
        resolve_dns=False,
    )
    assert ok
    assert canon == "https://tiktok.com/@creator/video/12345"
    assert canonicalize_url("https://www.example.com/a/?utm_medium=social&x=1") == "https://example.com/a?x=1"


def test_places_crud_dedupe_and_permanent_delete_with_shared_knowledge(test_env):
    client, _, db_path, _ = test_env
    assert _login(client).status_code == 200

    # Required identity missing -> rejected
    bad = client.post("/api/places", json={"name": "Synthetic Incomplete", "countryName": "Japan"})
    assert bad.status_code == 400

    # Create synthetic place 1
    p1_res = client.post(
        "/api/places",
        json={
            "name": "Synthetic Ramen Alpha",
            "countryName": "Japan",
            "cityName": "Tokyo",
            "district": "Shibuya",
            "category": "Restaurants",
            "foodType": "Shoyu Ramen",
            "sources": [{"label": "Synthetic Source 1", "url": "https://example.org/ramen-alpha?utm_source=ig"}],
        },
    )
    assert p1_res.status_code == 201
    p1 = p1_res.json()["place"]

    # Same canonical URL -> strong auto-merge adds source without creating duplicate row
    dup_url = client.post(
        "/api/places",
        json={
            "name": "Synthetic Ramen Alpha Alias",
            "countryName": "Japan",
            "cityName": "Tokyo",
            "sources": [
                {"label": "Synthetic Source 1", "url": "https://www.example.org/ramen-alpha"},
                {"label": "Synthetic Source 2", "url": "https://example.org/second-review"},
            ],
        },
    )
    assert dup_url.status_code == 201
    assert dup_url.json()["action"] == "merged_source"
    assert dup_url.json()["place"]["id"] == p1["id"]
    assert len(dup_url.json()["place"]["sources"]) == 2

    # Similar name in same country -> NOT auto-merged, creates pending review item!
    similar = client.post(
        "/api/places",
        json={
            "name": "Synthetic Ramen Alpha Express",
            "countryName": "Japan",
            "cityName": "Osaka",
        },
    )
    assert similar.status_code == 201
    assert similar.json()["action"] == "created"
    assert similar.json()["reviewItemId"] is not None
    p2 = similar.json()["place"]

    # Attach 1 exclusive knowledge to p1 AND 1 shared knowledge to (p1, p2)
    k_excl = client.post(
        "/api/knowledge",
        json={
            "title": "Synthetic Exclusive Tip",
            "content": "Only about Ramen Alpha",
            "placeIds": [p1["id"]],
            "sourceType": "user",
        },
    ).json()["item"]
    k_shared = client.post(
        "/api/knowledge",
        json={
            "title": "Synthetic Shared Ramen Etiquette",
            "content": "Shared between both ramen places",
            "placeIds": [p1["id"], p2["id"]],
            "sourceType": "user",
        },
    ).json()["item"]

    # Permanent delete with wrong name fails
    assert client.request("DELETE", f"/api/places/{p1['id']}", json={"confirmName": "Wrong Name"}).status_code == 400
    # Permanent delete with exact name succeeds
    del_res = client.request("DELETE", f"/api/places/{p1['id']}", json={"confirmName": "Synthetic Ramen Alpha"})
    assert del_res.status_code == 200
    assert del_res.json()["deletedExclusiveKnowledgeCount"] == 1

    # Exclusive knowledge deleted; shared knowledge preserved!
    k_ids = {k["id"] for k in client.get("/api/knowledge").json()["items"]}
    assert k_excl["id"] not in k_ids
    assert k_shared["id"] in k_ids


def test_knowledge_versions_and_approval(test_env):
    client, _, _, _ = test_env
    assert _login(client).status_code == 200

    created = client.post(
        "/api/knowledge",
        json={
            "title": "Synthetic Suica Card Rule",
            "content": "Welcome Suica available at Haneda Airport.",
            "sourceType": "web",
            "sourceLabel": "Synthetic Web",
            "sourceUrl": "https://example.org/suica",
        },
    ).json()["item"]
    assert created["status"] == "proposed"

    # 1-click approve
    approved = client.post(f"/api/knowledge/{created['id']}/decide", json={"decision": "approved"}).json()["item"]
    assert approved["status"] == "approved"

    # Update preserves previous version
    updated = client.patch(
        f"/api/knowledge/{created['id']}",
        json={
            "content": "Apple Wallet Suica works with foreign cards too (user experience).",
            "sourceType": "user",
            "sourceLabel": "Pengguna",
            "changeReason": "Koreksi pengalaman langsung",
        },
    ).json()["item"]
    assert updated["activeVersion"] == 2
    assert len(updated["versions"]) == 2


def test_duplicate_review_can_keep_two_branches_with_the_same_name(test_env):
    client, _, _, _ = test_env
    assert _login(client).status_code == 200
    identity = {"name": "Synthetic Branch Cafe", "cityName": "Osaka", "countryName": "Japan"}
    branches = []
    for number in (1, 2):
        response = client.post("/api/places", json={
            **identity, "address": f"{number} Example Street", "mapsUrl": f"https://example.org/map/{number}",
        })
        assert response.status_code == 201
        branches.append(response.json())
    review_id = branches[1]["reviewItemId"]
    reviews = client.get("/api/reviews?status=pending").json()["reviews"]
    comparison = next(review for review in reviews if review["id"] == review_id)["branchComparison"]
    assert comparison["existing"]["address"] == "1 Example Street"
    assert comparison["candidate"]["maps_url"] == "https://example.org/map/2"
    assert client.post(f"/api/reviews/{review_id}/resolve", json={"action": "reject"}).status_code == 200
    for branch in branches:
        saved = client.get(f"/api/places/{branch['place']['id']}").json()["place"]
        assert saved["name"] == identity["name"]


def test_itinerary_grounding_lock_preservation_shopping_and_excel_export(test_env):
    client, settings, db_path, _ = test_env
    assert _login(client).status_code == 200

    # Create synthetic places in Tokyo
    p_a = client.post(
        "/api/places",
        json={
            "name": "Synthetic Tokyo Cafe A",
            "countryName": "Japan",
            "cityName": "Tokyo",
            "category": "Cafes",
            "coordinates": {"lat": 35.6595, "lng": 139.7004},
        },
    ).json()["place"]
    p_b = client.post(
        "/api/places",
        json={
            "name": "Synthetic Tokyo Ramen B",
            "countryName": "Japan",
            "cityName": "Tokyo",
            "category": "Restaurants",
            "coordinates": {"lat": 35.6618, "lng": 139.7041},
        },
    ).json()["place"]

    trip = client.post(
        "/api/trips",
        json={
            "name": "Synthetic Tokyo Test Trip",
            "countryName": "Japan",
            "cityName": "Tokyo",
            "startDate": "2027-01-10",
            "endDate": "2027-01-11",
            "hotelName": "Synthetic Hotel Shibuya",
            "travelersCount": 2,
            "preferences": "Ramen and specialty coffee",
        },
    ).json()["trip"]

    # Generate day 1 with a hallucinated place ID mixed in -> validator MUST reject fake ID!
    with get_conn(db_path) as conn:
        gen_res = asyncio.run(
            generate_day_itinerary(
                conn,
                trip["id"],
                1,
                settings,
                ai_selected_ids=["hallucinated-place-999", p_a["id"]],
                target_stops=4,
            )
        )
    assert "hallucinated-place-999" in gen_res["rejectedHallucinatedIds"]
    day1_items = gen_res["trip"]["days"][0]["items"]
    assert all(it["placeId"] != "hallucinated-place-999" for it in day1_items)
    assert any(it["placeId"] == p_a["id"] for it in day1_items)
    repeat = client.post(
        f"/api/trips/{trip['id']}/days/2/items",
        json={"placeId": p_a["id"], "preventTripDuplicate": True},
    )
    assert repeat.status_code == 400
    assert not client.get(f"/api/trips/{trip['id']}").json()["trip"]["days"][1]["items"]
    # Insufficient places (requested 4, fewer in Tokyo) -> honest shortage message
    assert gen_res["insufficientPlaces"] is True
    assert gen_res["shortageMessage"] is not None

    # Lock first stop and regenerate -> locked stop must remain untouched!
    locked_item = day1_items[0]
    upd = client.patch(
        f"/api/trips/{trip['id']}/days/1/items/{locked_item['id']}",
        json={"locked": True},
    )
    assert upd.status_code == 200
    with get_conn(db_path) as conn:
        regen = asyncio.run(generate_day_itinerary(conn, trip["id"], 1, settings, target_stops=2))
    assert regen["lockedPreserved"] == 1
    assert any(it["id"] == locked_item["id"] and it["locked"] for it in regen["trip"]["days"][0]["items"])

    # Shopping CRUD
    sh = client.post(
        "/api/shopping",
        json={
            "tripId": trip["id"],
            "itemName": "Synthetic Matcha Tin",
            "countryName": "Japan",
            "storeName": "Ippodo",
            "estimatedPrice": "¥2,000",
            "forWhom": "Family",
        },
    )
    assert sh.status_code == 201
    sh_id = sh.json()["item"]["id"]
    assert client.patch(f"/api/shopping/{sh_id}", json={"status": "bought"}).json()["item"]["status"] == "bought"

    # Excel export with required extra planning columns
    xlsx_resp = client.get("/api/export/places.xlsx")
    assert xlsx_resp.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx_resp.content))
    headers = [cell.value for cell in wb.active[1]]
    for col in ("Status Kunjungan", "Tanggal Rencana", "Prioritas", "Catatan Pribadi"):
        assert col in headers


def test_telegram_allowlist_draft_owner_single_use_multi_place_and_reset(test_env):
    _, settings, db_path, _ = test_env
    router = LocalAIRouter(settings)
    bot = TelegramBotService(settings, router)

    # 1. Unauthorized group ignored
    ignored = asyncio.run(
        bot.handle_update({"message": {"chat": {"id": -999999}, "from": {"id": 1001}, "text": "hello"}})
    )
    assert ignored is None

    # 2. Unauthorized user inside allowed group ignored
    ignored_u = asyncio.run(
        bot.handle_update({"message": {"chat": {"id": -100123456789}, "from": {"id": 9999}, "text": "hello"}})
    )
    assert ignored_u is None

    # 3. Multi-place extraction produces selection keyboard
    multi = asyncio.run(
        bot._create_draft_from_text_or_url(
            chat_id=-100123456789,
            user_id=1001,
            sender_name="Marshal",
            text="Synthetic 2 places",
            url=None,
            extracted_override=[
                {"name": "Synthetic Spot 1", "countryName": "Japan", "cityName": "Tokyo"},
                {"name": "Synthetic Spot 2", "countryName": "Japan", "cityName": "Kyoto"},
            ],
        )
    )
    assert len(multi["replyMarkup"]["inline_keyboard"]) == 3  # 2 choices + Cancel
    pick_cb_data = multi["replyMarkup"]["inline_keyboard"][0][0]["callback_data"]

    # Pick choice #1 -> transitions to draft card with Save/Edit/Cancel
    picked = asyncio.run(
        bot.handle_update(
            {
                "callback_query": {
                    "from": {"id": 1001, "first_name": "Marshal"},
                    "message": {"chat": {"id": -100123456789}},
                    "data": pick_cb_data,
                }
            }
        )
    )
    save_cb_data = picked["replyMarkup"]["inline_keyboard"][0][0]["callback_data"]

    # Non-owner (second allowed user 1002) cannot tap owner's Save button
    rejected_other = asyncio.run(
        bot.handle_update(
            {
                "callback_query": {
                    "from": {"id": 1002, "first_name": "Partner"},
                    "message": {"chat": {"id": -100123456789}},
                    "data": save_cb_data,
                }
            }
        )
    )
    assert rejected_other["rejected"] is True

    # Owner taps Save -> succeeds once
    saved = asyncio.run(
        bot.handle_update(
            {
                "callback_query": {
                    "from": {"id": 1001, "first_name": "Marshal"},
                    "message": {"chat": {"id": -100123456789}},
                    "data": save_cb_data,
                }
            }
        )
    )
    assert saved["status"] == "saved"

    # Replaying exact same Save callback is rejected (no duplicate save!)
    replayed = asyncio.run(
        bot.handle_update(
            {
                "callback_query": {
                    "from": {"id": 1001, "first_name": "Marshal"},
                    "message": {"chat": {"id": -100123456789}},
                    "data": save_cb_data,
                }
            }
        )
    )
    assert replayed["rejected"] is True

    # 4. /reset restricted to admin; clears chat_messages ONLY, keeps places intact
    with get_conn(db_path) as conn:
        conn.execute(
            "INSERT INTO chat_messages (id, group_id, sender_id, sender_name, role, content) VALUES ('m1', '-100123456789', '1001', 'Marshal', 'user', 'hi')"
        )
        places_before = conn.execute("SELECT COUNT(*) AS c FROM places").fetchone()["c"]

    non_admin_reset = asyncio.run(
        bot.handle_update({"message": {"chat": {"id": -100123456789}, "from": {"id": 1002}, "text": "/reset"}})
    )
    assert "admin" in non_admin_reset["text"].lower()

    admin_reset = asyncio.run(
        bot.handle_update({"message": {"chat": {"id": -100123456789}, "from": {"id": 1001}, "text": "/reset"}})
    )
    assert "berhasil dihapus" in admin_reset["text"].lower()
    with get_conn(db_path) as conn:
        assert conn.execute("SELECT COUNT(*) AS c FROM chat_messages").fetchone()["c"] == 0
        assert conn.execute("SELECT COUNT(*) AS c FROM places").fetchone()["c"] == places_before


def test_job_crash_recovery_and_backup_restore_on_separate_copy(test_env):
    _, _, db_path, backup_dir = test_env
    with get_conn(db_path) as conn:
        job = enqueue_job(conn, job_type="ai_discover", payload={"query": "synthetic"})
        conn.execute("UPDATE jobs SET status = 'running', attempts = 1 WHERE id = ?", (job["id"],))

    recovered = recover_interrupted_jobs(db_path)
    assert recovered == 1
    with get_conn(db_path) as conn:
        status_now = conn.execute("SELECT status FROM jobs WHERE id = ?", (job["id"],)).fetchone()["status"]
    assert status_now == "pending"

    # Atomic WAL backup + restore verification on isolated temp copy
    b_info = create_sqlite_backup(db_path, backup_dir, retention_days=7)
    assert b_info["ok"] is True
    r_info = verify_and_restore(Path(b_info["backupFile"]), target_path=None)
    assert r_info["ok"] is True
    assert r_info["integrity"] == "ok"
    assert r_info["testedInTempCopy"] is True
    assert r_info["tablesCount"] >= 15


def test_import_xlsx_saved_places_idempotent_and_validation(test_env):
    from openpyxl import Workbook

    client, _, _, _ = test_env
    assert _login(client).status_code == 200

    wb = Workbook()
    ws = wb.active
    ws.append(
        [
            "Nama Tempat",
            "Negara/Wilayah",
            "City",
            "Daerah",
            "Kategori",
            "Jenis Makanan",
            "Jam Buka",
            "Kisaran Harga",
            "Tautan Sumber",
        ]
    )
    ws.append(
        [
            "Synthetic Ichiran Tenjin",
            "Japan",
            "Fukuoka",
            "Tenjin",
            "Restaurants",
            "Tonkotsu Ramen",
            "10:00-22:00",
            "¥1,200",
            "https://example.org/ichiran-tenjin",
        ]
    )
    # Incomplete row (missing city) must be skipped cleanly, never guessed
    ws.append(["Synthetic Missing City Spot", "Japan", "", "", "Cafes", "", "", "", ""])

    buf = io.BytesIO()
    wb.save(buf)
    xlsx_bytes = buf.getvalue()

    # First import with markSaved=true
    r1 = client.post(
        "/api/places/import-xlsx",
        files={"file": ("saved_places.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        data={"markSaved": "true"},
    )
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["createdCount"] == 1
    assert body1["skippedCount"] == 1
    assert "cityName" in body1["skippedRows"][0]["reason"]

    # Verify imported place is saved in SQLite
    saved_places = client.get("/api/places?savedOnly=true").json()["places"]
    assert any(p["name"] == "Synthetic Ichiran Tenjin" and p["isSaved"] for p in saved_places)

    # Re-importing exact same .xlsx is idempotent (merges instead of duplicating)
    r2 = client.post(
        "/api/places/import-xlsx",
        files={"file": ("saved_places.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        data={"markSaved": "true"},
    )
    assert r2.status_code == 200
    assert r2.json()["createdCount"] == 0
    assert r2.json()["mergedCount"] == 1


def test_shopping_currency_rates_xlsx_import_and_link_validation(test_env):
    from openpyxl import Workbook

    client, _, _, _ = test_env
    assert _login(client).status_code == 200

    # 1. Currency rates endpoint (returns IDR per unit for travel currencies even when web search is off)
    fx = client.get("/api/currency/rates")
    assert fx.status_code == 200
    fx_data = fx.json()
    assert "source" in fx_data
    for code in ("JPY", "MYR", "VND", "KRW", "THB", "SGD", "TWD", "HKD"):
        assert code in fx_data["idrPerUnit"]
        assert fx_data["idrPerUnit"][code] > 0

    # 2. Direct Shopping Excel import supporting side-by-side AND vertically stacked blocks
    wb = Workbook()
    ws = wb.active
    ws.title = "Rekomendasi Oleh oleh"
    ws.append(["Nama Barang", "Tempat beli", "Keterangan", "Harga", "", "Nama Barang", "Tempat beli", "Keterangan", "Harga"])
    ws.append(["Synthetic Shiroi Koibito", "Bandara / Donki", "Kue cokelat putih Hokkaido", "¥1,036", "", "Synthetic Tokyo Banana", "Stasiun Tokyo", "Kue isi krim pisang", "¥1,198"])
    ws.append([])
    ws.append(["Nama Barang", "Tempat Beli", "Keterangan", "Harga"])
    ws.append(["Synthetic Royce Nama Chocolate", "Duty Free Narita", "Wajib pakai ice pack", "¥864"])

    buf = io.BytesIO()
    wb.save(buf)
    xlsx_bytes = buf.getvalue()

    imp1 = client.post(
        "/api/shopping/import-xlsx",
        files={"file": ("souvenirs.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        data={"defaultCountry": "Japan"},
    )
    assert imp1.status_code == 200
    body1 = imp1.json()
    assert body1["createdCount"] == 3
    assert body1["mergedCount"] == 0
    assert "Rekomendasi Oleh oleh" in body1["sheets"]

    items = client.get("/api/shopping").json()["items"]
    names = {it["itemName"] for it in items}
    assert {"Synthetic Shiroi Koibito", "Synthetic Tokyo Banana", "Synthetic Royce Nama Chocolate"}.issubset(names)

    # Re-importing same shopping Excel deduplicates cleanly (merges existing rows)
    imp2 = client.post(
        "/api/shopping/import-xlsx",
        files={"file": ("souvenirs.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        data={"defaultCountry": "Japan"},
    )
    assert imp2.status_code == 200
    assert imp2.json()["createdCount"] == 0
    assert imp2.json()["mergedCount"] == 3

    # 3. Link extractor rejects empty input and private/SSRF URLs cleanly
    empty_res = client.post("/api/shopping/extract-link", json={"url": "", "extraText": ""})
    assert empty_res.status_code == 400
    ssrf_res = client.post("/api/shopping/extract-link", json={"url": "http://127.0.0.1:8787/api/health"})
    assert ssrf_res.status_code == 400


