from __future__ import annotations

import asyncio
import json
import logging
import os
import sqlite3
import time
from pathlib import Path
from typing import Any

from app.ai.ollama_router import LocalAIRouter, transcribe_uploaded_audio_local
from app.config import Settings
from app.db.database import get_conn, log_audit, new_id, utc_now_iso
from app.services.enrichment_service import enrich_place_essential_details
from app.services.image_finder import (
    apply_place_cover_image,
    find_public_image_for_place,
    is_default_or_social_thumbnail,
)
from app.services.places_service import (
    get_place,
    list_places,
    normalize_category,
    normalize_country,
    slugify,
    validate_required_identity,
)
from app.services.trip_service import generate_day_itinerary, resolve_day_city
from app.services.web_research import fetch_public_url_metadata, search_web_free

logger = logging.getLogger("travel_ai.queue")


def enqueue_job(
    conn: sqlite3.Connection,
    *,
    job_type: str,
    payload: dict[str, Any],
    priority: int = 50,
    max_attempts: int = 2,
    created_by: str = "system",
) -> dict[str, Any]:
    job_id = new_id("job")
    now = utc_now_iso()
    conn.execute(
        """
        INSERT INTO jobs (
            id, job_type, status, priority, payload_json, attempts, max_attempts, created_by, created_at, updated_at
        ) VALUES (?, ?, 'pending', ?, ?, 0, ?, ?, ?, ?)
        """,
        (job_id, job_type, priority, json.dumps(payload, ensure_ascii=False), max_attempts, created_by, now, now),
    )
    return get_job(conn, job_id)  # type: ignore[return-value]


def serialize_job(row: sqlite3.Row) -> dict[str, Any]:
    def _load(raw: str | None) -> Any:
        if not raw:
            return None
        try:
            return json.loads(raw)
        except Exception:
            return None

    return {
        "id": row["id"],
        "jobType": row["job_type"],
        "status": row["status"],
        "priority": row["priority"],
        "payload": _load(row["payload_json"]) or {},
        "result": _load(row["result_json"]),
        "errorMessage": row["error_message"],
        "modelUsed": row["model_used"],
        "fallbackUsed": bool(row["fallback_used"]),
        "attempts": row["attempts"],
        "maxAttempts": row["max_attempts"],
        "createdBy": row["created_by"],
        "createdAt": row["created_at"],
        "startedAt": row["started_at"],
        "finishedAt": row["finished_at"],
        "updatedAt": row["updated_at"],
    }


def get_job(conn: sqlite3.Connection, job_id: str) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    return serialize_job(row) if row else None


def list_jobs(conn: sqlite3.Connection, limit: int = 30) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
    return [serialize_job(r) for r in rows]


def cancel_job(conn: sqlite3.Connection, job_id: str) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    if not row:
        return None
    if row["status"] in ("succeeded", "failed", "cancelled"):
        return serialize_job(row)
    conn.execute(
        "UPDATE jobs SET status = 'cancelled', finished_at = ?, updated_at = ? WHERE id = ?",
        (utc_now_iso(), utc_now_iso(), job_id),
    )
    return get_job(conn, job_id)


def recover_interrupted_jobs(db_path: str | Path) -> int:
    """Recover any jobs stuck in 'running' state after a service restart/crash."""
    recovered = 0
    with get_conn(db_path) as conn:
        running = conn.execute("SELECT id, attempts, max_attempts FROM jobs WHERE status = 'running'").fetchall()
        now = utc_now_iso()
        for r in running:
            if r["attempts"] < r["max_attempts"]:
                conn.execute(
                    "UPDATE jobs SET status = 'pending', error_message = 'Dipulihkan setelah restart service', updated_at = ? WHERE id = ?",
                    (now, r["id"]),
                )
            else:
                conn.execute(
                    "UPDATE jobs SET status = 'failed', error_message = 'Terhenti saat restart dan mencapai batas retry', finished_at = ?, updated_at = ? WHERE id = ?",
                    (now, now, r["id"]),
                )
            recovered += 1
        if recovered:
            log_audit(
                conn,
                actor_label="system",
                actor_source="system",
                action="jobs.recovered_after_restart",
                entity_type="job",
                details={"recoveredCount": recovered},
            )
    return recovered


class SerialJobWorker:
    """Single serial worker processing heavy AI jobs strictly one at a time."""

    def __init__(self, settings: Settings, router: LocalAIRouter) -> None:
        self.settings = settings
        self.router = router
        self._stop_event = asyncio.Event()
        self._lock = asyncio.Lock()
        self._task: asyncio.Task[None] | None = None
        self.active_job_id: str | None = None
        # First periodic cycle starts 3 min after service boot, then repeats every auto_enrich_interval_minutes
        interval_sec = max(300, int(self.settings.auto_enrich_interval_minutes) * 60)
        self._last_auto_enrich_monotonic: float = time.monotonic() - max(0, interval_sec - 180)
        self.last_auto_enrich_at: str | None = None
        self.auto_enrich_runs: int = 0
        self.auto_enrich_total_updated: int = 0

    def next_auto_enrich_in_seconds(self) -> int | None:
        if not self.settings.auto_enrich_enabled:
            return None
        interval_sec = max(300, int(self.settings.auto_enrich_interval_minutes) * 60)
        rem = int(interval_sec - (time.monotonic() - self._last_auto_enrich_monotonic))
        return max(0, rem)

    def update_auto_enrich_schedule(
        self,
        *,
        enabled: bool | None = None,
        interval_minutes: int | None = None,
        batch_size: int | None = None,
    ) -> None:
        if enabled is not None:
            self.settings.auto_enrich_enabled = bool(enabled)
        if interval_minutes is not None:
            self.settings.auto_enrich_interval_minutes = max(5, min(240, int(interval_minutes)))
        if batch_size is not None:
            self.settings.auto_enrich_batch_size = max(1, min(6, int(batch_size)))
        self._last_auto_enrich_monotonic = time.monotonic()

    def start(self) -> None:
        if self._task and not self._task.done():
            return
        recover_interrupted_jobs(self.settings.db_path)
        self._stop_event.clear()
        self._task = asyncio.create_task(self._run_loop(), name="travel-ai-serial-worker")

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                processed = await self.process_next_job()
                if not processed:
                    self._cleanup_expired_tmp_media()
                    self._maybe_schedule_periodic_auto_enrich()
                    await asyncio.sleep(0.5)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.exception("Serial worker loop error: %s", exc)
                await asyncio.sleep(1.0)

    def _maybe_schedule_periodic_auto_enrich(self) -> None:
        if not self.settings.auto_enrich_enabled:
            return
        interval_sec = max(300, int(self.settings.auto_enrich_interval_minutes) * 60)
        now_mono = time.monotonic()
        if (now_mono - self._last_auto_enrich_monotonic) < interval_sec:
            return
        avail = self.router._read_available_ram_mb()
        if avail is not None and avail < 2800:
            # Skip periodic background AI when ROG Ally RAM is busy
            self._last_auto_enrich_monotonic = now_mono - interval_sec + 300
            return
        with get_conn(self.settings.db_path) as conn:
            active = conn.execute(
                "SELECT COUNT(*) AS c FROM jobs WHERE status IN ('pending', 'running')"
            ).fetchone()["c"]
            if active > 0:
                return
            candidate = conn.execute(
                """
                SELECT COUNT(*) AS c FROM places
                WHERE (opening_hours IS NULL OR opening_hours = '')
                   OR (address IS NULL OR address = '')
                   OR (price_range IS NULL OR price_range = '')
                   OR (lat IS NULL OR lng IS NULL)
                   OR (cover_image LIKE '/src/assets/images/%')
                   OR (LENGTH(COALESCE(short_description, '')) <= 36)
                """
            ).fetchone()["c"]
            if candidate == 0:
                self._last_auto_enrich_monotonic = now_mono
                return
            enqueue_job(
                conn,
                job_type="periodic_auto_enrich",
                payload={"limit": self.settings.auto_enrich_batch_size, "actorLabel": "local-ai-scheduler"},
                priority=95,
                max_attempts=1,
                created_by="local-ai-scheduler",
            )
            self._last_auto_enrich_monotonic = now_mono
            logger.info("Scheduled periodic_auto_enrich job (batch=%d)", self.settings.auto_enrich_batch_size)

    def _cleanup_expired_tmp_media(self) -> None:
        tmp_dir = Path(self.settings.tmp_media_dir)
        if not tmp_dir.exists():
            return
        import time

        now_ts = time.time()
        for f in tmp_dir.iterdir():
            if f.name == ".gitkeep" or not f.is_file():
                continue
            try:
                if now_ts - f.stat().st_mtime > self.settings.tmp_media_ttl_seconds:
                    f.unlink(missing_ok=True)
            except Exception:
                pass

    async def process_next_job(self) -> bool:
        async with self._lock:
            job_row = None
            with get_conn(self.settings.db_path) as conn:
                job_row = conn.execute(
                    """
                    SELECT * FROM jobs
                    WHERE status = 'pending'
                    ORDER BY priority ASC, created_at ASC
                    LIMIT 1
                    """
                ).fetchone()
                if not job_row:
                    return False
                now = utc_now_iso()
                conn.execute(
                    """
                    UPDATE jobs
                    SET status = 'running', attempts = attempts + 1, started_at = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (now, now, job_row["id"]),
                )

            job_id = job_row["id"]
            self.active_job_id = job_id
            payload = json.loads(job_row["payload_json"] or "{}")
            try:
                result = await self._execute(job_row["job_type"], payload)
                with get_conn(self.settings.db_path) as conn:
                    # Respect cancellation if cancelled mid-flight
                    cur_status = conn.execute("SELECT status FROM jobs WHERE id = ?", (job_id,)).fetchone()
                    if cur_status and cur_status["status"] == "cancelled":
                        return True
                    conn.execute(
                        """
                        UPDATE jobs
                        SET status = 'succeeded', result_json = ?, model_used = ?,
                            fallback_used = ?, finished_at = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (
                            json.dumps(result, ensure_ascii=False),
                            result.get("modelUsed"),
                            1 if result.get("fallbackUsed") else 0,
                            utc_now_iso(),
                            utc_now_iso(),
                            job_id,
                        ),
                    )
            except Exception as exc:
                safe_err = f"{type(exc).__name__}: {str(exc)[:240]}"
                with get_conn(self.settings.db_path) as conn:
                    row_now = conn.execute("SELECT attempts, max_attempts FROM jobs WHERE id = ?", (job_id,)).fetchone()
                    should_retry = row_now and row_now["attempts"] < row_now["max_attempts"]
                    conn.execute(
                        """
                        UPDATE jobs
                        SET status = ?, error_message = ?, finished_at = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (
                            "pending" if should_retry else "failed",
                            safe_err,
                            None if should_retry else utc_now_iso(),
                            utc_now_iso(),
                            job_id,
                        ),
                    )
            finally:
                self.active_job_id = None
            return True

    async def _execute(self, job_type: str, payload: dict[str, Any]) -> dict[str, Any]:
        if job_type == "ai_discover":
            return await self._job_ai_discover(payload)
        if job_type == "extract_place":
            return await self._job_extract_place(payload)
        if job_type == "embed_place":
            return await self._job_embed_place(payload)
        if job_type == "generate_itinerary_day":
            return await self._job_generate_itinerary_day(payload)
        if job_type == "analyze_upload_image":
            return await self._job_analyze_upload_image(payload)
        if job_type == "transcribe_upload_audio":
            return await self._job_transcribe_upload_audio(payload)
        if job_type == "fetch_images_batch":
            return await self._job_fetch_images_batch(payload)
        if job_type == "enrich_places_batch":
            return await self._job_enrich_places_batch(payload)
        if job_type == "periodic_auto_enrich":
            return await self._job_periodic_auto_enrich(payload)
        raise ValueError(f"Unknown job_type: {job_type}")

    async def _job_ai_discover(self, payload: dict[str, Any]) -> dict[str, Any]:
        query = (payload.get("query") or "").strip()
        if not query:
            raise ValueError("Query pencarian kosong.")

        # 1. Search local SQLite collection first
        with get_conn(self.settings.db_path) as conn:
            local_places = list_places(conn, query=query)[:6]

        # 2. Free web research (minimal travel query only)
        web_res = await search_web_free(query, self.settings, limit=5)
        web_results = web_res.get("results") or []

        # 3. Synthesize structured grounded discovery candidates via local Ollama (9B -> 4B fallback)
        sources_context = "\n".join(
            f"- {r['title']} | {r['url']} | {r['snippet']}" for r in web_results
        )
        local_context = "\n".join(
            f"- [Koleksi Lokal] {p['name']} ({p['cityName']}, {p['countryName']}) - {p.get('category') or 'Uncategorized'}"
            for p in local_places
        )
        system_prompt = (
            "Kamu adalah Travel AI lokal. Tugasmu menyusun ringkasan dan kandidat tempat HANYA berdasarkan "
            "koleksi lokal dan hasil pencarian web yang diberikan. "
            "JANGAN mengarang alamat, jam buka, koordinat, atau harga jika tidak tercantum di sumber. "
            "JANGAN mengaku menonton video. "
            "Kembalikan JSON dengan key: summary (string), candidates (array of objects: name, countryName, cityName, "
            "district, category, foodType, shortDescription, description, openingHours, priceRange, sourceUrl, sourceLabel), "
            "knowledgeProposals (array of objects: title, content, topic, sourceUrl)."
        )
        user_prompt = (
            f"Permintaan pengguna: {query}\n\n"
            f"Data koleksi lokal yang cocok:\n{local_context or '(belum ada)'}\n\n"
            f"Hasil pencarian web gratis:\n{sources_context or '(pencarian web gratis tidak tersedia)'}\n\n"
            "Jika hasil web kosong, jelaskan secara jujur di summary dan kembalikan kandidat hanya dari koleksi lokal atau kosong."
        )

        model_used = None
        fallback_used = False
        fallback_reason = None
        ai_summary = ""
        ai_candidates: list[dict[str, Any]] = []
        knowledge_proposals: list[dict[str, Any]] = []

        try:
            ai_res = await self.router.chat_json(
                task_type="discovery",
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                num_predict=900,
            )
            model_used = ai_res["modelUsed"]
            fallback_used = ai_res["fallbackUsed"]
            fallback_reason = ai_res["fallbackReason"]
            data = ai_res.get("data") or {}
            ai_summary = str(data.get("summary") or "").strip()
            raw_cands = data.get("candidates") or []
            if isinstance(raw_cands, list):
                for idx, c in enumerate(raw_cands[:6]):
                    if not isinstance(c, dict) or not (c.get("name") or "").strip():
                        continue
                    c_slug, c_name = normalize_country(str(c.get("countryName") or ""))
                    city_name = str(c.get("cityName") or "").strip()
                    missing = validate_required_identity(c.get("name"), c_name, city_name)
                    ai_candidates.append(
                        {
                            "id": f"disc-{new_id('')}-{idx}",
                            "name": str(c.get("name")).strip(),
                            "category": normalize_category(c.get("category")),
                            "foodType": c.get("foodType") or None,
                            "countrySlug": c_slug or "unknown",
                            "countryName": c_name or "",
                            "citySlug": slugify(city_name) if city_name else "unknown",
                            "cityName": city_name,
                            "district": c.get("district") or None,
                            "shortDescription": c.get("shortDescription") or None,
                            "description": c.get("description") or None,
                            "address": None,
                            "openingHours": c.get("openingHours") or None,
                            "menuPriceInfo": c.get("priceRange") or None,
                            "coordinates": None,
                            "mapsUrl": None,
                            "coverImage": "/src/assets/images/nico_hero_asia_twilight_1798683936653.jpg",
                            "galleryImages": ["/src/assets/images/nico_hero_asia_twilight_1798683936653.jpg"],
                            "sources": [
                                {
                                    "id": new_id("dsrc"),
                                    "platform": "Website",
                                    "label": c.get("sourceLabel") or "Sumber Pencarian Web Gratis",
                                    "url": c.get("sourceUrl") or (web_results[0]["url"] if web_results else None),
                                    "note": "Ditemukan melalui AI Discovery lokal",
                                }
                            ],
                            "inCollection": False,
                            "isSaved": False,
                            "needsClarification": len(missing) > 0,
                            "missingFields": missing,
                            "addedAtLabel": "AI Discovery",
                            "addedOrder": 0,
                            "dataOrigin": "local-collection",
                        }
                    )
            raw_props = data.get("knowledgeProposals") or []
            if isinstance(raw_props, list):
                knowledge_proposals = [p for p in raw_props[:3] if isinstance(p, dict) and p.get("title") and p.get("content")]
        except Exception as exc:
            ai_summary = (
                f"Model AI lokal belum dapat merangkum saat ini ({type(exc).__name__}). "
                "Menampilkan hasil koleksi lokal dan tautan pencarian web gratis secara langsung."
            )

        return {
            "query": query,
            "summary": ai_summary or web_res.get("notice"),
            "webAvailable": web_res.get("available", False),
            "webProvider": web_res.get("provider"),
            "webNotice": web_res.get("notice"),
            "webSources": web_results,
            "localMatches": local_places,
            "candidates": ai_candidates,
            "knowledgeProposals": knowledge_proposals,
            "modelUsed": model_used,
            "fallbackUsed": fallback_used,
            "fallbackReason": fallback_reason,
        }

    async def _job_extract_place(self, payload: dict[str, Any]) -> dict[str, Any]:
        raw_text = (payload.get("text") or "").strip()
        url = (payload.get("url") or "").strip()
        meta: dict[str, Any] = {}
        if url:
            meta = await fetch_public_url_metadata(url, self.settings)

        # Fast, honest short-circuit when social video platform enforces a login/JS wall and user gave no extra caption
        user_only_sent_url = (not raw_text) or (raw_text.strip() == url.strip())
        if url and meta.get("blockedWall") and user_only_sent_url:
            platform = meta.get("platform") or "Platform"
            canon = meta.get("canonicalUrl") or url
            author = meta.get("author")
            author_note = f" (kreator {author})" if author else ""
            return {
                "places": [],
                "metadata": meta,
                "needsClarification": True,
                "clarificationQuestion": (
                    f"{platform} membatasi isi halaman {canon}{author_note} di balik login/anti-bot sehingga caption publik tidak tersedia. "
                    "Travel AI tidak melewati login maupun mengunduh video. "
                    "Silakan tempel caption/nama tempat dari video tersebut, atau unggah screenshot video agar AI lokal (Qwen3.5 Vision) dapat membacanya."
                ),
                "modelUsed": "metadata-guard",
                "fallbackUsed": False,
                "elapsedMs": 0,
            }

        # Deduplicate title/description/textExcerpt to keep prompt tokens compact for ROG Ally RAM
        desc_text = (meta.get("description") or "").strip()
        excerpt_text = (meta.get("textExcerpt") or "").strip()
        title_text = (meta.get("title") or "").strip()
        combined_parts: list[str] = []
        if raw_text:
            combined_parts.append(f"Pesan pengguna: {raw_text}")
        if url:
            combined_parts.append(f"URL: {meta.get('canonicalUrl') or url}")
        if meta.get("author"):
            combined_parts.append(f"Kreator: {meta['author']}")
        if title_text and title_text not in desc_text:
            combined_parts.append(f"Judul publik: {title_text}")
        if desc_text:
            combined_parts.append(f"Caption publik: {desc_text[:900]}")
        elif excerpt_text:
            combined_parts.append(f"Cuplikan teks: {excerpt_text[:900]}")
        combined = "\n".join(combined_parts)

        system_prompt = (
            "Kamu adalah extractor terstruktur Travel AI (Qwen3.5 4B). "
            "Ekstrak satu atau lebih tempat perjalanan dari teks/metadata publik yang diberikan. "
            "ATURAN KETAT: Jangan menebak field yang tidak ada di input; isi null bila tidak diketahui. "
            "Jika input membahas lebih dari 1 tempat, masukkan semua ke array 'places'. "
            "Field wajib identitas adalah name, countryName, cityName — jika tidak jelas, cantumkan di missingFields. "
            "Kembalikan JSON: { \"places\": [ { \"name\": ..., \"countryName\": ..., \"cityName\": ..., "
            "\"district\": ..., \"category\": \"Restaurants|Cafes|Shopping|Attractions|Hotel|Local Experiences|Other|null\", "
            "\"foodType\": ..., \"address\": ..., \"openingHours\": ..., \"priceRange\": ..., "
            "\"reservationRequired\": \"unknown|yes|no\", \"shortDescription\": ..., \"missingFields\": [...] } ], "
            "\"needsClarification\": true/false, \"clarificationQuestion\": string|null }"
        )

        ai_res = await self.router.chat_json(
            task_type="extraction",
            system_prompt=system_prompt,
            user_prompt=combined or "Input kosong",
            num_predict=420,
        )
        data = ai_res.get("data") or {}
        places = data.get("places") or []
        if not isinstance(places, list):
            places = []

        normalized_places = []
        for p in places:
            if not isinstance(p, dict):
                continue
            name = (p.get("name") or "").strip()
            _, country_name = normalize_country(str(p.get("countryName") or ""))
            city_name = (p.get("cityName") or "").strip()
            missing = validate_required_identity(name, country_name, city_name)
            normalized_places.append(
                {
                    "name": name,
                    "countryName": country_name,
                    "cityName": city_name,
                    "district": p.get("district") or None,
                    "category": normalize_category(p.get("category")),
                    "foodType": p.get("foodType") or None,
                    "address": p.get("address") or None,
                    "openingHours": p.get("openingHours") or None,
                    "priceRange": p.get("priceRange") or None,
                    "reservationRequired": p.get("reservationRequired") if p.get("reservationRequired") in ("yes", "no", "unknown") else "unknown",
                    "shortDescription": p.get("shortDescription") or None,
                    "missingFields": missing,
                    "sources": (
                        [
                            {
                                "platform": meta.get("platform", "Website"),
                                "label": meta.get("title") or f"{meta.get('platform', 'Link')} source",
                                "url": meta.get("canonicalUrl") or url,
                                "note": meta.get("honestyNote"),
                                "strength": "clue" if meta.get("restrictedMedia") else "strong",
                            }
                        ]
                        if url
                        else []
                    ),
                }
            )

        return {
            "places": normalized_places,
            "metadata": meta,
            "needsClarification": bool(data.get("needsClarification")) or not normalized_places or any(p["missingFields"] for p in normalized_places),
            "clarificationQuestion": data.get("clarificationQuestion")
            or ("Nama tempat, negara, dan kota belum lengkap dari metadata publik. Mohon sebutkan ketiganya atau kirim screenshot." if not normalized_places else None),
            "modelUsed": ai_res["modelUsed"],
            "fallbackUsed": ai_res["fallbackUsed"],
            "elapsedMs": ai_res["elapsedMs"],
        }

    async def _job_embed_place(self, payload: dict[str, Any]) -> dict[str, Any]:
        place_id = payload.get("placeId")
        if not place_id:
            raise ValueError("placeId wajib diisi.")
        with get_conn(self.settings.db_path) as conn:
            row = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
            if not row:
                raise LookupError("Tempat tidak ditemukan.")
            text = " | ".join(
                str(x)
                for x in [
                    row["name"],
                    row["category"],
                    row["food_type"],
                    row["district"],
                    row["city_name"],
                    row["country_name"],
                    row["description"] or row["short_description"],
                ]
                if x
            )
        vec = await self.router.embed_text(text)
        if vec:
            with get_conn(self.settings.db_path) as conn:
                conn.execute("UPDATE places SET embedding_json = ? WHERE id = ?", (json.dumps(vec), place_id))
        return {"placeId": place_id, "embedded": bool(vec), "dimensions": len(vec) if vec else 0, "modelUsed": self.settings.model_embedding}

    async def _job_generate_itinerary_day(self, payload: dict[str, Any]) -> dict[str, Any]:
        trip_id = payload["tripId"]
        day_number = int(payload["dayNumber"])
        target_stops = int(payload.get("targetStops") or 4)
        actor_label = payload.get("actorLabel", "dashboard")

        with get_conn(self.settings.db_path) as conn:
            trip = conn.execute("SELECT * FROM trips WHERE id = ?", (trip_id,)).fetchone()
            if not trip:
                raise LookupError("Trip tidak ditemukan.")
            day = conn.execute(
                "SELECT * FROM trip_days WHERE trip_id = ? AND day_number = ?",
                (trip_id, day_number),
            ).fetchone()
            active_city = resolve_day_city(trip["city_name"], day["theme_note"] if day else "")
            raw_candidates = conn.execute(
                """
                SELECT id, name, category, food_type, district, city_name, opening_hours, short_description, lat, lng
                FROM places
                WHERE city_slug = ? AND LOWER(COALESCE(category, '')) != 'hotel'
                ORDER BY (CASE WHEN lat IS NOT NULL AND lng IS NOT NULL THEN 0 ELSE 1 END) ASC, is_saved DESC, added_order DESC
                LIMIT 45
                """,
                (slugify(active_city),),
            ).fetchall()
            # Build a balanced, compact <= 18 candidate list (mixing Restaurants/Cafes, Shopping, Attractions)
            buckets: dict[str, list[Any]] = {"dining": [], "shopping": [], "explore": []}
            for r in raw_candidates:
                cat_l = (r["category"] or "").lower()
                if cat_l in ("restaurants", "cafes"):
                    buckets["dining"].append(r)
                elif cat_l == "shopping":
                    buckets["shopping"].append(r)
                else:
                    buckets["explore"].append(r)
            candidates = (buckets["dining"][:7] + buckets["shopping"][:6] + buckets["explore"][:6])[:18]
            if len(candidates) < 12:
                seen_c = {c["id"] for c in candidates}
                for r in raw_candidates:
                    if r["id"] not in seen_c and len(candidates) < 18:
                        candidates.append(r)
                        seen_c.add(r["id"])

        ai_selected_ids: list[str] = []
        ai_notes: dict[str, str] = {}
        model_used = None
        fallback_used = False

        if candidates:
            cand_lines = "\n".join(
                f"- ID={r['id']} | {r['name']} | {r['category'] or 'Lainnya'} | {r['district'] or '-'}, {r['city_name']}"
                for r in candidates
            )
            system_prompt = (
                "Kamu menyusun urutan itinerary 1 hari Travel AI. "
                "ATURAN WAJIB: Kamu HANYA boleh memilih ID dari daftar kandidat database di bawah; DILARANG membuat tempat baru. "
                "Buat variasi yang nyaman: maksimal 2 tempat makan/restoran per hari (campur dengan Shopping/Attractions/Cafes bila tersedia) dan utamakan distrik yang berdekatan. "
                "Kembalikan JSON: {\"selectedIds\": [\"id1\", ...], \"notesById\": {\"id1\": \"alasan singkat\"}}"
            )
            user_prompt = (
                f"Trip: {trip['name']} (Hari ke-{day_number} di kota {active_city}, {trip['country_name']}).\n"
                f"Hotel: {trip['hotel_name'] or 'belum diisi'}. Jumlah orang: {trip['travelers_count']}.\n"
                f"Arahan bebas pengguna: {trip['preferences'] or 'tidak ada arahan khusus'}.\n"
                f"Pilih hingga {target_stops} tempat terbaik di {active_city} dari kandidat SQLite berikut:\n{cand_lines}"
            )
            try:
                ai_res = await self.router.chat_json(
                    task_type="itinerary",
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    num_predict=600,
                )
                model_used = ai_res["modelUsed"]
                fallback_used = ai_res["fallbackUsed"]
                data = ai_res.get("data") or {}
                if isinstance(data.get("selectedIds"), list):
                    ai_selected_ids = [str(x) for x in data["selectedIds"]]
                if isinstance(data.get("notesById"), dict):
                    ai_notes = {str(k): str(v) for k, v in data["notesById"].items()}
            except Exception as exc:
                logger.warning("Itinerary LLM call failed; falling back to deterministic DB planner: %s", exc)

        with get_conn(self.settings.db_path) as conn:
            result = await generate_day_itinerary(
                conn,
                trip_id,
                day_number,
                self.settings,
                ai_selected_ids=ai_selected_ids,
                ai_notes_by_id=ai_notes,
                target_stops=target_stops,
                actor_label=actor_label,
            )
        result["modelUsed"] = model_used or "deterministic-db-planner"
        result["fallbackUsed"] = fallback_used
        return result

    async def _job_analyze_upload_image(self, payload: dict[str, Any]) -> dict[str, Any]:
        file_path = Path(payload["filePath"])
        caption = payload.get("caption", "")
        try:
            return await self.router.analyze_uploaded_image(file_path, caption=caption)
        finally:
            try:
                file_path.unlink(missing_ok=True)
            except Exception:
                pass

    async def _job_transcribe_upload_audio(self, payload: dict[str, Any]) -> dict[str, Any]:
        file_path = Path(payload["filePath"])
        try:
            res = await asyncio.to_thread(
                transcribe_uploaded_audio_local, file_path, self.settings.whisper_model
            )
            return res
        finally:
            try:
                file_path.unlink(missing_ok=True)
            except Exception:
                pass

    async def _job_fetch_images_batch(self, payload: dict[str, Any]) -> dict[str, Any]:
        limit = max(1, min(30, int(payload.get("limit") or 12)))
        actor_label = payload.get("actorLabel", "dashboard")
        with get_conn(self.settings.db_path) as conn:
            rows = conn.execute(
                "SELECT id, cover_image FROM places ORDER BY added_order DESC"
            ).fetchall()
            target_ids = [
                r["id"] for r in rows if is_default_or_social_thumbnail(r["cover_image"])
            ][:limit]
            targets = [get_place(conn, pid) for pid in target_ids]

        updated_count = 0
        checked_count = 0
        for place in targets:
            if not place:
                continue
            checked_count += 1
            res = await find_public_image_for_place(place, self.settings)
            if res.get("found") and res.get("imageUrl"):
                with get_conn(self.settings.db_path) as conn:
                    apply_place_cover_image(
                        conn,
                        place["id"],
                        res["imageUrl"],
                        source_note=res["sourceNote"],
                        actor_label=actor_label,
                    )
                updated_count += 1
        return {
            "checkedCount": checked_count,
            "updatedCount": updated_count,
            "modelUsed": "public-store-image-finder",
        }

    async def _job_enrich_places_batch(self, payload: dict[str, Any]) -> dict[str, Any]:
        limit = max(1, min(15, int(payload.get("limit") or 6)))
        actor_label = payload.get("actorLabel", "dashboard")
        with get_conn(self.settings.db_path) as conn:
            rows = conn.execute(
                """
                SELECT id FROM places
                WHERE (address IS NULL OR address = '')
                   OR (opening_hours IS NULL OR opening_hours = '')
                   OR (price_range IS NULL OR price_range = '')
                   OR (lat IS NULL OR lng IS NULL)
                   OR (cover_image LIKE '/src/assets/images/%')
                   OR (LENGTH(COALESCE(short_description, '')) <= 36)
                ORDER BY COALESCE(last_checked_at, '') ASC, added_order DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            target_ids = [r["id"] for r in rows]

        enriched_count = 0
        for pid in target_ids:
            with get_conn(self.settings.db_path) as conn:
                res = await enrich_place_essential_details(
                    conn,
                    pid,
                    self.settings,
                    self.router,
                    use_local_ai=True,
                    also_fetch_image=True,
                    actor_label=actor_label,
                )
            if res.get("updatedFields"):
                enriched_count += 1

        return {
            "checkedCount": len(target_ids),
            "enrichedCount": enriched_count,
            "modelUsed": self.settings.model_extraction,
        }

    async def _job_periodic_auto_enrich(self, payload: dict[str, Any]) -> dict[str, Any]:
        limit = max(1, min(5, int(payload.get("limit") or self.settings.auto_enrich_batch_size)))
        actor_label = payload.get("actorLabel", "local-ai-scheduler")
        res = await self._job_enrich_places_batch({"limit": limit, "actorLabel": actor_label})
        self.last_auto_enrich_at = utc_now_iso()
        self.auto_enrich_runs += 1
        self.auto_enrich_total_updated += int(res.get("enrichedCount") or 0)
        # Release extraction model from RAM after idle background cycle
        await self.router.unload_model(self.settings.model_extraction)
        return res
