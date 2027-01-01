from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.ai.job_queue import SerialJobWorker, cancel_job, enqueue_job, get_job, list_jobs
from app.ai.ollama_router import LocalAIRouter
from app.auth import (
    check_and_record_login,
    get_client_ip,
    get_session_from_request,
    require_auth,
    revoke_session,
    should_set_secure_cookie,
)
from app.config import Settings, get_settings
from app.db.database import get_conn, new_id, run_migrations
from app.services.enrichment_service import enrich_place_essential_details
from app.services.export_service import export_places_xlsx_bytes
from app.services.image_finder import (
    apply_place_cover_image,
    find_public_image_for_place,
    save_uploaded_place_image,
)
from app.services.import_service import import_places_from_xlsx, import_shopping_from_xlsx
from app.services.knowledge_service import (
    create_knowledge_item,
    decide_knowledge_item,
    list_knowledge,
    list_review_items,
    resolve_review_item,
    update_knowledge_item,
)
from app.services.places_service import (
    add_source_to_place,
    create_or_merge_place,
    delete_place_permanently,
    get_place,
    list_places,
    seed_initial_places_if_empty,
    update_place,
)
from app.services.trip_service import (
    add_or_update_itinerary_item,
    create_shopping_item,
    create_trip,
    delete_itinerary_item,
    delete_shopping_item,
    delete_trip,
    enrich_shopping_item_info,
    extract_shopping_item_from_url,
    fetch_live_idr_rates,
    get_trip,
    list_shopping_items,
    list_trips,
    update_shopping_item,
    update_trip_day_city,
)
from app.services.url_safety import validate_public_url
from app.services.web_research import geocode_place_nominatim
from app.telegram.bot_service import TelegramBotService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
logger = logging.getLogger("travel_ai.api")


class LoginRequest(BaseModel):
    pin: str = Field(..., min_length=4, max_length=64)
    actorLabel: str = Field(default="Traveler", max_length=40)


class DeletePlaceRequest(BaseModel):
    confirmName: str = Field(..., min_length=1)


class AddSourceRequest(BaseModel):
    platform: str | None = None
    label: str = Field(..., min_length=1, max_length=200)
    url: str | None = None
    note: str | None = None
    strength: str = "manual"


class DiscoverRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=300)


class ExtractRequest(BaseModel):
    text: str = ""
    url: str = ""


class KnowledgeCreateRequest(BaseModel):
    title: str
    content: str
    topic: str = "general"
    sourceLabel: str = "Pengguna"
    sourceUrl: str | None = None
    sourceType: str = "user"
    status: str = "proposed"
    placeIds: list[str] = Field(default_factory=list)


class KnowledgeUpdateRequest(BaseModel):
    title: str | None = None
    content: str | None = None
    sourceLabel: str | None = None
    sourceUrl: str | None = None
    sourceType: str | None = None
    changeReason: str = "Koreksi pengguna"


class DecisionRequest(BaseModel):
    decision: str


class ReviewResolveRequest(BaseModel):
    action: str
    note: str = ""


def create_app(custom_settings: Settings | None = None, *, start_workers: bool = True) -> FastAPI:
    settings = custom_settings or get_settings()
    place_mcp = None
    if settings.mcp_access_token:
        from app.place_mcp import create_place_mcp

        place_mcp = create_place_mcp(settings)
    router = LocalAIRouter(settings)
    worker = SerialJobWorker(settings, router)
    telegram_bot = TelegramBotService(settings, router)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        Path(settings.tmp_media_dir).mkdir(parents=True, exist_ok=True)
        Path(settings.backup_dir).mkdir(parents=True, exist_ok=True)
        applied = run_migrations(settings.db_path)
        if applied:
            logger.info("Applied SQLite migrations: %s", applied)
        with get_conn(settings.db_path) as conn:
            seeded = seed_initial_places_if_empty(conn)
            if seeded:
                logger.info("Seeded %d baseline places into empty SQLite DB.", seeded)
        if start_workers:
            worker.start()
            telegram_bot.start()
        try:
            if place_mcp is None:
                yield
            else:
                async with place_mcp[0].session_manager.run():
                    yield
        finally:
            if start_workers:
                await telegram_bot.stop()
                await worker.stop()

    app = FastAPI(title="Travel AI Local API", version="1.0.0", lifespan=lifespan)
    if place_mcp is not None:
        app.mount("/mcp", place_mcp[1])
    app.state.settings = settings
    app.state.ai_router = router
    app.state.worker = worker
    app.state.telegram_bot = telegram_bot

    def _get_settings() -> Settings:
        return settings

    def _require_auth(request: Request) -> dict[str, Any]:
        return require_auth(request, settings)

    # ---------- Health & Auth ----------

    @app.get("/api/health")
    def health():
        db_ok = False
        places_count = 0
        try:
            with get_conn(settings.db_path) as conn:
                places_count = conn.execute("SELECT COUNT(*) AS c FROM places").fetchone()["c"]
                db_ok = True
        except Exception:
            db_ok = False
        return {
            "status": "ok" if db_ok else "degraded",
            "dbOk": db_ok,
            "placesCount": places_count,
            "workerActiveJobId": worker.active_job_id,
            "localOnly": True,
        }

    @app.get("/api/auth/session")
    def auth_session(request: Request):
        sess = get_session_from_request(request, settings)
        return {
            "authenticated": bool(sess),
            "pinConfigured": bool(settings.dashboard_pin_hash),
            "actorLabel": sess["actorLabel"] if sess else None,
            "expiresAt": sess.get("expiresAt") if sess else None,
        }

    @app.post("/api/auth/login")
    def auth_login(body: LoginRequest, request: Request, response: Response):
        ip_key = get_client_ip(request)
        with get_conn(settings.db_path) as conn:
            token, meta = check_and_record_login(
                conn,
                settings,
                ip_key=ip_key,
                pin=body.pin,
                actor_label=body.actorLabel,
            )
        response.set_cookie(
            key=settings.session_cookie_name,
            value=token,
            httponly=True,
            samesite="lax",
            secure=should_set_secure_cookie(request, settings),
            max_age=settings.session_ttl_hours * 3600,
            path="/",
        )
        return {"authenticated": True, **meta}

    @app.post("/api/auth/logout")
    def auth_logout(request: Request, response: Response):
        revoke_session(request, settings)
        response.delete_cookie(key=settings.session_cookie_name, path="/")
        return {"authenticated": False}

    # ---------- System Status & Backup ----------

    @app.get("/api/system/status")
    async def system_status(session: dict[str, Any] = Depends(_require_auth)):
        ollama_info = await router.list_installed_models()
        backup_dir = Path(settings.backup_dir)
        backups = sorted(backup_dir.glob("travel_ai_*.db"), reverse=True) if backup_dir.exists() else []
        latest_backup = backups[0].name if backups else None

        with get_conn(settings.db_path) as conn:
            counts = {
                "places": conn.execute("SELECT COUNT(*) AS c FROM places").fetchone()["c"],
                "savedPlaces": conn.execute("SELECT COUNT(*) AS c FROM places WHERE is_saved = 1").fetchone()["c"],
                "pendingReviews": conn.execute("SELECT COUNT(*) AS c FROM review_items WHERE status = 'pending'").fetchone()["c"],
                "knowledgeApproved": conn.execute("SELECT COUNT(*) AS c FROM knowledge_items WHERE status = 'approved'").fetchone()["c"],
                "trips": conn.execute("SELECT COUNT(*) AS c FROM trips").fetchone()["c"],
                "shoppingPlanned": conn.execute("SELECT COUNT(*) AS c FROM shopping_items WHERE status = 'planned'").fetchone()["c"],
                "pendingJobs": conn.execute("SELECT COUNT(*) AS c FROM jobs WHERE status IN ('pending','running')").fetchone()["c"],
            }

        return {
            "connected": True,
            "localOnly": True,
            "actorLabel": session["actorLabel"],
            "counts": counts,
            "ollama": {
                **ollama_info,
                "routing": {
                    "extraction": settings.model_extraction,
                    "reasoning": settings.model_reasoning,
                    "fallback": settings.model_fallback,
                    "vision": settings.model_vision,
                    "embedding": settings.model_embedding,
                    "whisper": settings.whisper_model if settings.whisper_enabled else "disabled",
                },
            },
            "webResearch": {
                "enabled": settings.web_search_enabled,
                "policy": "free-only / fail-closed",
            },
            "autoEnrich": {
                "enabled": settings.auto_enrich_enabled,
                "intervalMinutes": settings.auto_enrich_interval_minutes,
                "batchSize": settings.auto_enrich_batch_size,
                "nextRunInSeconds": worker.next_auto_enrich_in_seconds(),
                "lastRunAt": worker.last_auto_enrich_at,
                "totalRuns": worker.auto_enrich_runs,
                "totalEnriched": worker.auto_enrich_total_updated,
            },
            "telegram": {
                "configured": settings.telegram_configured(),
                "status": telegram_bot.status_message,
            },
            "backup": {
                "dir": str(backup_dir),
                "count": len(backups),
                "latest": latest_backup,
                "retentionDays": settings.backup_retention_days,
            },
        }

    @app.post("/api/system/backup")
    def trigger_backup(session: dict[str, Any] = Depends(_require_auth)):
        from scripts.backup_db import create_sqlite_backup

        info = create_sqlite_backup(
            db_path=Path(settings.db_path),
            backup_dir=Path(settings.backup_dir),
            retention_days=settings.backup_retention_days,
        )
        return info

    @app.patch("/api/system/auto-enrich")
    def update_auto_enrich_settings(
        payload: dict[str, Any],
        session: dict[str, Any] = Depends(_require_auth),
    ):
        worker.update_auto_enrich_schedule(
            enabled=payload.get("enabled") if "enabled" in payload else None,
            interval_minutes=payload.get("intervalMinutes") if "intervalMinutes" in payload else None,
            batch_size=payload.get("batchSize") if "batchSize" in payload else None,
        )
        return {
            "enabled": settings.auto_enrich_enabled,
            "intervalMinutes": settings.auto_enrich_interval_minutes,
            "batchSize": settings.auto_enrich_batch_size,
            "nextRunInSeconds": worker.next_auto_enrich_in_seconds(),
            "lastRunAt": worker.last_auto_enrich_at,
            "totalRuns": worker.auto_enrich_runs,
            "totalEnriched": worker.auto_enrich_total_updated,
        }

    @app.post("/api/system/auto-enrich/run-now", status_code=202)
    def run_auto_enrich_now(session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            job = enqueue_job(
                conn,
                job_type="periodic_auto_enrich",
                payload={"limit": settings.auto_enrich_batch_size, "actorLabel": session["actorLabel"]},
                priority=42,
                max_attempts=1,
                created_by=session["actorLabel"],
            )
        return {"job": job}

    # ---------- Places CRUD & Sources ----------

    @app.get("/api/places")
    def api_list_places(
        query: str | None = None,
        countrySlug: str | None = None,
        citySlug: str | None = None,
        category: str | None = None,
        savedOnly: bool = False,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        with get_conn(settings.db_path) as conn:
            items = list_places(
                conn,
                query=query,
                country_slug=countrySlug,
                city_slug=citySlug,
                category=category,
                saved_only=savedOnly,
            )
        return {"places": items, "total": len(items)}

    @app.post("/api/places/import-xlsx")
    async def api_import_places_xlsx(
        file: UploadFile = File(...),
        markSaved: bool = Form(default=False),
        defaultCountry: str = Form(default=""),
        defaultCity: str = Form(default=""),
        session: dict[str, Any] = Depends(_require_auth),
    ):
        fname = (file.filename or "").lower()
        if not fname.endswith(".xlsx"):
            raise HTTPException(status_code=400, detail="Hanya berkas Excel (.xlsx) yang didukung.")
        data = await file.read()
        if len(data) > 15 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Ukuran berkas .xlsx maksimal 15 MB.")
        try:
            with get_conn(settings.db_path) as conn:
                return import_places_from_xlsx(
                    conn,
                    data,
                    filename=file.filename or "",
                    mark_saved=markSaved,
                    default_country=defaultCountry,
                    default_city=defaultCity,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/places/fetch-images-batch", status_code=202)
    def api_fetch_images_batch(
        payload: dict[str, Any] | None = None,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        limit = int((payload or {}).get("limit") or 12)
        with get_conn(settings.db_path) as conn:
            job = enqueue_job(
                conn,
                job_type="fetch_images_batch",
                payload={"limit": limit, "actorLabel": session["actorLabel"]},
                priority=40,
                created_by=session["actorLabel"],
            )
        return {"job": job}

    @app.post("/api/places/enrich-batch", status_code=202)
    def api_enrich_places_batch(
        payload: dict[str, Any] | None = None,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        limit = int((payload or {}).get("limit") or 6)
        with get_conn(settings.db_path) as conn:
            job = enqueue_job(
                conn,
                job_type="enrich_places_batch",
                payload={"limit": limit, "actorLabel": session["actorLabel"]},
                priority=45,
                created_by=session["actorLabel"],
            )
        return {"job": job}

    @app.get("/api/media/{filename}")
    def api_get_uploaded_media(filename: str):
        safe_name = Path(filename).name
        target = Path(settings.db_path).resolve().parent / "uploads" / safe_name
        if not target.exists() or not target.is_file():
            raise HTTPException(status_code=404, detail="Media tidak ditemukan.")
        return FileResponse(str(target))

    @app.get("/api/places/{place_id}")
    def api_get_place(place_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            place = get_place(conn, place_id)
        if not place:
            raise HTTPException(status_code=404, detail="Tempat tidak ditemukan.")
        return {"place": place}

    @app.post("/api/places", status_code=201)
    @app.post("/api/collection/places", status_code=201)
    def api_create_place(payload: dict[str, Any], session: dict[str, Any] = Depends(_require_auth)):
        # Validate any provided source URLs before storing
        for src in payload.get("sources") or []:
            if isinstance(src, dict) and src.get("url"):
                ok, _, err = validate_public_url(str(src["url"]), resolve_dns=False)
                if not ok:
                    raise HTTPException(status_code=400, detail=f"URL sumber tidak valid: {err}")

        try:
            with get_conn(settings.db_path) as conn:
                res = create_or_merge_place(
                    conn,
                    payload,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                    source_type=payload.get("sourceType", "manual"),
                    allow_strong_merge=bool(payload.get("allowStrongMerge", True)),
                )
                enqueue_job(
                    conn,
                    job_type="embed_place",
                    payload={"placeId": res["place"]["id"]},
                    priority=80,
                    created_by=session["actorLabel"],
                )
            return res
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.patch("/api/places/{place_id}")
    def api_update_place(
        place_id: str,
        payload: dict[str, Any],
        session: dict[str, Any] = Depends(_require_auth),
    ):
        try:
            with get_conn(settings.db_path) as conn:
                updated = update_place(
                    conn,
                    place_id,
                    payload,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
            if not updated:
                raise HTTPException(status_code=404, detail="Tempat tidak ditemukan.")
            return {"place": updated}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.patch("/api/places/{place_id}/save")
    def api_toggle_save_place(place_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            existing = get_place(conn, place_id)
            if not existing:
                raise HTTPException(status_code=404, detail="Tempat tidak ditemukan.")
            updated = update_place(
                conn,
                place_id,
                {"isSaved": not existing["isSaved"]},
                actor_label=session["actorLabel"],
                actor_source=session["actorSource"],
            )
        return {"place": updated}

    @app.post("/api/places/{place_id}/sources", status_code=201)
    def api_add_source(
        place_id: str,
        body: AddSourceRequest,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        if body.url:
            ok, _, err = validate_public_url(body.url, resolve_dns=False)
            if not ok:
                raise HTTPException(status_code=400, detail=f"URL tidak valid: {err}")
        with get_conn(settings.db_path) as conn:
            if not get_place(conn, place_id):
                raise HTTPException(status_code=404, detail="Tempat tidak ditemukan.")
            src = add_source_to_place(
                conn,
                place_id,
                platform=body.platform,
                label=body.label,
                url=body.url,
                note=body.note,
                strength=body.strength,
            )
            place = get_place(conn, place_id)
        return {"source": src, "place": place}

    @app.post("/api/places/{place_id}/fetch-image")
    async def api_fetch_place_image(place_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            place = get_place(conn, place_id)
        if not place:
            raise HTTPException(status_code=404, detail="Tempat tidak ditemukan.")
        res = await find_public_image_for_place(place, settings)
        if not res.get("found") or not res.get("imageUrl"):
            return {"found": False, "message": res["sourceNote"], "place": place}
        with get_conn(settings.db_path) as conn:
            updated = apply_place_cover_image(
                conn,
                place_id,
                res["imageUrl"],
                source_note=res["sourceNote"],
                actor_label=session["actorLabel"],
            )
        return {"found": True, "sourceNote": res["sourceNote"], "place": updated}

    @app.post("/api/places/{place_id}/upload-image")
    async def api_upload_place_image(
        place_id: str,
        file: UploadFile = File(...),
        session: dict[str, Any] = Depends(_require_auth),
    ):
        data = await file.read()
        if len(data) > 10 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Ukuran foto maksimal 10 MB.")
        uploads_dir = Path(settings.db_path).resolve().parent / "uploads"
        try:
            rel_url = save_uploaded_place_image(uploads_dir, data, file.filename or "photo.jpg")
            with get_conn(settings.db_path) as conn:
                updated = apply_place_cover_image(
                    conn,
                    place_id,
                    rel_url,
                    source_note="Foto diunggah manual oleh pengguna",
                    actor_label=session["actorLabel"],
                )
            return {"place": updated}
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/places/{place_id}/enrich")
    async def api_enrich_place(place_id: str, session: dict[str, Any] = Depends(_require_auth)):
        try:
            with get_conn(settings.db_path) as conn:
                res = await enrich_place_essential_details(
                    conn,
                    place_id,
                    settings,
                    router,
                    use_local_ai=True,
                    actor_label=session["actorLabel"],
                )
            return res
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.post("/api/places/{place_id}/geocode")
    async def api_geocode_place(place_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            place = get_place(conn, place_id)
        if not place:
            raise HTTPException(status_code=404, detail="Tempat tidak ditemukan.")
        q = ", ".join(p for p in [place["name"], place.get("address"), place["cityName"], place["countryName"]] if p)
        geo = await geocode_place_nominatim(q, settings)
        if not geo:
            return {
                "found": False,
                "message": "Koordinat terverifikasi tidak ditemukan di OpenStreetMap Nominatim. Travel AI tidak membuat koordinat palsu.",
                "place": place,
            }
        with get_conn(settings.db_path) as conn:
            updated = update_place(
                conn,
                place_id,
                {
                    "coordinates": {"lat": geo["lat"], "lng": geo["lng"]},
                    "mapsUrl": f"https://www.google.com/maps/search/?api=1&query={geo['lat']},{geo['lng']}",
                    "address": place.get("address") or geo.get("displayName"),
                },
                actor_label=session["actorLabel"],
                actor_source=session["actorSource"],
            )
        return {"found": True, "attribution": geo["attribution"], "place": updated}

    @app.delete("/api/places/{place_id}")
    def api_delete_place(
        place_id: str,
        body: DeletePlaceRequest,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        try:
            with get_conn(settings.db_path) as conn:
                return delete_place_permanently(
                    conn,
                    place_id,
                    body.confirmName,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    # ---------- AI Discovery, Extraction, Uploads, & Jobs ----------

    @app.post("/api/ai/discover", status_code=202)
    def api_ai_discover(body: DiscoverRequest, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            job = enqueue_job(
                conn,
                job_type="ai_discover",
                payload={"query": body.query},
                priority=20,
                created_by=session["actorLabel"],
            )
        return {"job": job}

    @app.post("/api/ai/extract", status_code=202)
    def api_ai_extract(body: ExtractRequest, session: dict[str, Any] = Depends(_require_auth)):
        if body.url:
            ok, _, err = validate_public_url(body.url, resolve_dns=False)
            if not ok:
                raise HTTPException(status_code=400, detail=err)
        with get_conn(settings.db_path) as conn:
            job = enqueue_job(
                conn,
                job_type="extract_place",
                payload={"text": body.text, "url": body.url},
                priority=25,
                created_by=session["actorLabel"],
            )
        return {"job": job}

    @app.post("/api/ai/upload/image", status_code=202)
    async def api_upload_image(
        file: UploadFile = File(...),
        caption: str = Form(default=""),
        session: dict[str, Any] = Depends(_require_auth),
    ):
        data = await file.read()
        if len(data) > 15 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Ukuran gambar maksimal 15 MB.")
        suffix = Path(file.filename or "upload.jpg").suffix.lower() or ".jpg"
        if suffix not in (".jpg", ".jpeg", ".png", ".webp"):
            raise HTTPException(status_code=400, detail="Format gambar harus JPG, PNG, atau WEBP.")
        tmp_path = Path(settings.tmp_media_dir) / f"img_{new_id('')}{suffix}"
        tmp_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path.write_bytes(data)
        with get_conn(settings.db_path) as conn:
            job = enqueue_job(
                conn,
                job_type="analyze_upload_image",
                payload={"filePath": str(tmp_path), "caption": caption[:500]},
                priority=25,
                created_by=session["actorLabel"],
            )
        return {"job": job}

    @app.post("/api/ai/upload/audio", status_code=202)
    async def api_upload_audio(
        file: UploadFile = File(...),
        session: dict[str, Any] = Depends(_require_auth),
    ):
        data = await file.read()
        max_bytes = settings.whisper_max_file_mb * 1024 * 1024
        if len(data) > max_bytes:
            raise HTTPException(status_code=413, detail=f"Ukuran berkas maksimal {settings.whisper_max_file_mb} MB.")
        suffix = Path(file.filename or "audio.ogg").suffix.lower() or ".ogg"
        if suffix not in (".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".webm", ".flac"):
            raise HTTPException(status_code=400, detail="Format audio/video tidak didukung.")
        tmp_path = Path(settings.tmp_media_dir) / f"aud_{new_id('')}{suffix}"
        tmp_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path.write_bytes(data)
        with get_conn(settings.db_path) as conn:
            job = enqueue_job(
                conn,
                job_type="transcribe_upload_audio",
                payload={"filePath": str(tmp_path)},
                priority=30,
                created_by=session["actorLabel"],
            )
        return {"job": job}

    @app.get("/api/jobs")
    def api_list_jobs(limit: int = Query(default=30, ge=1, le=100), session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            return {"jobs": list_jobs(conn, limit=limit), "activeJobId": worker.active_job_id}

    @app.get("/api/jobs/{job_id}")
    def api_get_job(job_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            job = get_job(conn, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job tidak ditemukan.")
        return {"job": job}

    @app.post("/api/jobs/{job_id}/cancel")
    def api_cancel_job(job_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            job = cancel_job(conn, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job tidak ditemukan.")
        return {"job": job}

    # ---------- Knowledge & Review Queue ----------

    @app.get("/api/knowledge")
    def api_list_knowledge(
        status: str | None = None,
        placeId: str | None = None,
        query: str | None = None,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        with get_conn(settings.db_path) as conn:
            items = list_knowledge(conn, status_filter=status, place_id=placeId, query=query)
        return {"items": items}

    @app.post("/api/knowledge", status_code=201)
    def api_create_knowledge(body: KnowledgeCreateRequest, session: dict[str, Any] = Depends(_require_auth)):
        try:
            with get_conn(settings.db_path) as conn:
                item = create_knowledge_item(
                    conn,
                    title=body.title,
                    content=body.content,
                    topic=body.topic,
                    source_label=body.sourceLabel,
                    source_url=body.sourceUrl,
                    source_type=body.sourceType,
                    status=body.status,
                    place_ids=body.placeIds,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
            return {"item": item}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.patch("/api/knowledge/{knowledge_id}")
    def api_update_knowledge(
        knowledge_id: str,
        body: KnowledgeUpdateRequest,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        try:
            with get_conn(settings.db_path) as conn:
                item = update_knowledge_item(
                    conn,
                    knowledge_id,
                    title=body.title,
                    content=body.content,
                    source_label=body.sourceLabel,
                    source_url=body.sourceUrl,
                    source_type=body.sourceType,
                    change_reason=body.changeReason,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
            return {"item": item}
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.post("/api/knowledge/{knowledge_id}/decide")
    def api_decide_knowledge(
        knowledge_id: str,
        body: DecisionRequest,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        try:
            with get_conn(settings.db_path) as conn:
                item = decide_knowledge_item(
                    conn,
                    knowledge_id,
                    body.decision,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
            return {"item": item}
        except (LookupError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.get("/api/reviews")
    def api_list_reviews(
        status: str = "pending",
        session: dict[str, Any] = Depends(_require_auth),
    ):
        with get_conn(settings.db_path) as conn:
            return {"reviews": list_review_items(conn, status_filter=status)}

    @app.post("/api/reviews/{review_id}/resolve")
    def api_resolve_review(
        review_id: str,
        body: ReviewResolveRequest,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        try:
            with get_conn(settings.db_path) as conn:
                return resolve_review_item(
                    conn,
                    review_id,
                    body.action,
                    note=body.note,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    # ---------- Trips & Itinerary ----------

    @app.get("/api/trips")
    def api_list_trips(session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            return {"trips": list_trips(conn)}

    @app.post("/api/trips", status_code=201)
    def api_create_trip(payload: dict[str, Any], session: dict[str, Any] = Depends(_require_auth)):
        try:
            with get_conn(settings.db_path) as conn:
                trip = create_trip(
                    conn,
                    payload,
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
            return {"trip": trip}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.get("/api/trips/{trip_id}")
    def api_get_trip(trip_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            trip = get_trip(conn, trip_id)
        if not trip:
            raise HTTPException(status_code=404, detail="Trip tidak ditemukan.")
        return {"trip": trip}

    @app.delete("/api/trips/{trip_id}")
    def api_delete_trip(trip_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            ok = delete_trip(conn, trip_id, actor_label=session["actorLabel"])
        if not ok:
            raise HTTPException(status_code=404, detail="Trip tidak ditemukan.")
        return {"deleted": True}

    @app.patch("/api/trips/{trip_id}/days/{day_number}")
    def api_update_trip_day(
        trip_id: str,
        day_number: int,
        payload: dict[str, Any],
        session: dict[str, Any] = Depends(_require_auth),
    ):
        day_city = str(payload.get("dayCity") or "").strip()
        try:
            with get_conn(settings.db_path) as conn:
                trip = update_trip_day_city(
                    conn, trip_id, day_number, day_city, actor_label=session["actorLabel"]
                )
            if not trip:
                raise HTTPException(status_code=404, detail="Trip atau hari tidak ditemukan.")
            return {"trip": trip}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/trips/{trip_id}/days/{day_number}/generate", status_code=202)
    def api_generate_trip_day(
        trip_id: str,
        day_number: int,
        payload: dict[str, Any] | None = None,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        body = payload or {}
        with get_conn(settings.db_path) as conn:
            if not get_trip(conn, trip_id):
                raise HTTPException(status_code=404, detail="Trip tidak ditemukan.")
            job = enqueue_job(
                conn,
                job_type="generate_itinerary_day",
                payload={
                    "tripId": trip_id,
                    "dayNumber": day_number,
                    "targetStops": int(body.get("targetStops") or 4),
                    "actorLabel": session["actorLabel"],
                },
                priority=15,
                created_by=session["actorLabel"],
            )
        return {"job": job}

    @app.post("/api/trips/{trip_id}/days/{day_number}/items", status_code=201)
    async def api_add_itinerary_item(
        trip_id: str,
        day_number: int,
        payload: dict[str, Any],
        session: dict[str, Any] = Depends(_require_auth),
    ):
        try:
            with get_conn(settings.db_path) as conn:
                trip = await add_or_update_itinerary_item(
                    conn, trip_id, day_number, payload, settings, actor_label=session["actorLabel"]
                )
            return {"trip": trip}
        except (LookupError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.patch("/api/trips/{trip_id}/days/{day_number}/items/{item_id}")
    async def api_update_itinerary_item(
        trip_id: str,
        day_number: int,
        item_id: str,
        payload: dict[str, Any],
        session: dict[str, Any] = Depends(_require_auth),
    ):
        try:
            with get_conn(settings.db_path) as conn:
                trip = await add_or_update_itinerary_item(
                    conn, trip_id, day_number, payload, settings, item_id=item_id, actor_label=session["actorLabel"]
                )
            return {"trip": trip}
        except (LookupError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.delete("/api/trips/{trip_id}/days/{day_number}/items/{item_id}")
    def api_delete_itinerary_item(
        trip_id: str,
        day_number: int,
        item_id: str,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        with get_conn(settings.db_path) as conn:
            ok = delete_itinerary_item(conn, item_id)
            trip = get_trip(conn, trip_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Item itinerary tidak ditemukan.")
        return {"deleted": True, "trip": trip}

    # ---------- Shopping List & Currency Helper ----------

    @app.get("/api/currency/rates")
    async def api_currency_rates(
        refresh: bool = False,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        return await fetch_live_idr_rates(settings, force_refresh=refresh)

    @app.get("/api/shopping")
    def api_list_shopping(
        tripId: str | None = None,
        status: str | None = None,
        session: dict[str, Any] = Depends(_require_auth),
    ):
        with get_conn(settings.db_path) as conn:
            return {"items": list_shopping_items(conn, trip_id=tripId, status_filter=status)}

    @app.post("/api/shopping/extract-link")
    async def api_extract_shopping_link(
        payload: dict[str, Any],
        session: dict[str, Any] = Depends(_require_auth),
    ):
        url = str(payload.get("url") or "").strip()
        text = str(payload.get("text") or "").strip()
        if not url and not text:
            raise HTTPException(status_code=400, detail="Isi tautan TikTok/Instagram/Web atau catatan barang.")
        if url:
            ok, _, err = validate_public_url(url, resolve_dns=False)
            if not ok:
                raise HTTPException(status_code=400, detail=f"URL tidak valid: {err}")
        return await extract_shopping_item_from_url(url, text, settings, router)

    @app.post("/api/shopping/import-xlsx")
    async def api_import_shopping_xlsx(
        file: UploadFile = File(...),
        defaultCountry: str = Form(default="Japan"),
        session: dict[str, Any] = Depends(_require_auth),
    ):
        fname = (file.filename or "").lower()
        if not fname.endswith(".xlsx"):
            raise HTTPException(status_code=400, detail="Hanya berkas Excel (.xlsx) yang didukung.")
        data = await file.read()
        if len(data) > 15 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Ukuran berkas .xlsx maksimal 15 MB.")
        try:
            with get_conn(settings.db_path) as conn:
                return import_shopping_from_xlsx(
                    conn,
                    data,
                    filename=file.filename or "",
                    default_country=defaultCountry.strip() or "Japan",
                    actor_label=session["actorLabel"],
                    actor_source=session["actorSource"],
                )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/shopping", status_code=201)
    def api_create_shopping(payload: dict[str, Any], session: dict[str, Any] = Depends(_require_auth)):
        try:
            with get_conn(settings.db_path) as conn:
                item = create_shopping_item(conn, payload, actor_label=session["actorLabel"])
            return {"item": item}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.patch("/api/shopping/{item_id}")
    def api_update_shopping(
        item_id: str,
        payload: dict[str, Any],
        session: dict[str, Any] = Depends(_require_auth),
    ):
        with get_conn(settings.db_path) as conn:
            item = update_shopping_item(conn, item_id, payload, actor_label=session["actorLabel"])
        if not item:
            raise HTTPException(status_code=404, detail="Item belanja tidak ditemukan.")
        return {"item": item}

    @app.post("/api/shopping/{item_id}/enrich")
    async def api_enrich_shopping(item_id: str, session: dict[str, Any] = Depends(_require_auth)):
        try:
            with get_conn(settings.db_path) as conn:
                return await enrich_shopping_item_info(
                    conn, item_id, settings, router, actor_label=session["actorLabel"]
                )
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.delete("/api/shopping/{item_id}")
    def api_delete_shopping(item_id: str, session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            ok = delete_shopping_item(conn, item_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Item belanja tidak ditemukan.")
        return {"deleted": True}

    # ---------- Telegram Drafts & Excel Export ----------

    @app.get("/api/telegram/drafts")
    def api_list_telegram_drafts(session: dict[str, Any] = Depends(_require_auth)):
        import json

        with get_conn(settings.db_path) as conn:
            rows = conn.execute(
                "SELECT id, group_id, owner_name, status, draft_payload_json, missing_fields_json, saved_place_id, created_at, updated_at "
                "FROM telegram_drafts ORDER BY updated_at DESC LIMIT 30"
            ).fetchall()
        return {
            "drafts": [
                {
                    "id": r["id"],
                    "groupId": r["group_id"],
                    "ownerName": r["owner_name"],
                    "status": r["status"],
                    "draftPayload": json.loads(r["draft_payload_json"] or "{}"),
                    "missingFields": json.loads(r["missing_fields_json"] or "[]"),
                    "savedPlaceId": r["saved_place_id"],
                    "createdAt": r["created_at"],
                    "updatedAt": r["updated_at"],
                }
                for r in rows
            ]
        }

    @app.get("/api/export/places.xlsx")
    def api_export_excel(session: dict[str, Any] = Depends(_require_auth)):
        with get_conn(settings.db_path) as conn:
            xlsx_bytes = export_places_xlsx_bytes(conn)
        return Response(
            content=xlsx_bytes,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="travel-ai-places.xlsx"'},
        )

    # ---------- Single-Origin React SPA Static Serving ----------
    dist_dir = Path(settings.frontend_dist_dir)
    if (dist_dir / "assets").exists():
        app.mount("/assets", StaticFiles(directory=str(dist_dir / "assets")), name="frontend-assets")
    if (dist_dir / "src" / "assets").exists():
        app.mount("/src/assets", StaticFiles(directory=str(dist_dir / "src" / "assets")), name="frontend-src-assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        index_html = dist_dir / "index.html"
        if not index_html.exists():
            return JSONResponse(
                {"status": "backend-only", "detail": "Frontend belum di-build (jalankan npm run build di frontend/)."},
                status_code=200,
            )
        target = dist_dir / full_path
        if full_path and target.exists() and target.is_file():
            return FileResponse(str(target))
        return FileResponse(str(index_html))

    return app


app = create_app()
