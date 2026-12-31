from __future__ import annotations

import asyncio
import json
import logging
import secrets
from pathlib import Path
from typing import Any

import httpx

from app.ai.job_queue import enqueue_job
from app.ai.ollama_router import LocalAIRouter, transcribe_uploaded_audio_local
from app.config import Settings
from app.db.database import get_conn, log_audit, new_id, utc_now_iso
from app.services.places_service import create_or_merge_place, validate_required_identity
from app.services.url_safety import extract_urls_from_text
from app.services.web_research import fetch_public_url_metadata

logger = logging.getLogger("travel_ai.telegram")


class TelegramBotService:
    """
    Telegram Group adapter with strict security & draft workflow:
    - Accepts ONLY configured group_id AND configured allowed_user_ids.
    - Shared group chat history (last 10 turns = 20 messages) with sender recorded per message.
    - /reset clears chat_messages ONLY (never places/knowledge) and is restricted to admin IDs.
    - Multi-place selection when a source mentions >1 place.
    - Draft cards with owner-bound, single-use callback tokens for Save / Edit / Cancel.
    - Supports directly uploaded photos (Qwen3.5 Vision locally) and audio/video (Whisper locally + cleanup).
    - NEVER downloads or extracts media from TikTok/Instagram URLs.
    """

    def __init__(self, settings: Settings, router: LocalAIRouter) -> None:
        self.settings = settings
        self.router = router
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()
        self._offset = 0
        self.status_message = (
            "Siap berjalan" if settings.telegram_configured() else "Menunggu TELEGRAM_BOT_TOKEN & allowlist di .env"
        )

    def start(self) -> None:
        if not self.settings.telegram_configured():
            self.status_message = "Idle: TELEGRAM_BOT_TOKEN / allowlist belum diisi di .env"
            logger.info("Telegram bot not started: credentials/allowlist not configured.")
            return
        if self._task and not self._task.done():
            return
        self._stop_event.clear()
        self.status_message = "Aktif polling group allowlist"
        self._task = asyncio.create_task(self._poll_loop(), name="travel-ai-telegram-bot")

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    def is_authorized(self, chat_id: int | None, user_id: int | None) -> bool:
        allowed_group = self.settings.parsed_allowed_group_id()
        allowed_users = self.settings.parsed_allowed_user_ids()
        if allowed_group is None or not allowed_users:
            return False
        return chat_id == allowed_group and user_id in allowed_users

    def is_admin(self, user_id: int | None) -> bool:
        admins = self.settings.parsed_admin_user_ids()
        if not admins:
            # Fallback: first allowed user if explicit admin list wasn't provided
            allowed = sorted(self.settings.parsed_allowed_user_ids())
            return bool(allowed and user_id == allowed[0])
        return user_id in admins

    async def _poll_loop(self) -> None:
        base_url = f"https://api.telegram.org/bot{self.settings.telegram_bot_token}"
        async with httpx.AsyncClient(timeout=35.0) as client:
            while not self._stop_event.is_set():
                try:
                    resp = await client.get(
                        f"{base_url}/getUpdates",
                        params={"offset": self._offset, "timeout": 20, "allowed_updates": ["message", "callback_query"]},
                    )
                    if resp.status_code == 200:
                        for update in resp.json().get("result", []):
                            self._offset = max(self._offset, int(update["update_id"]) + 1)
                            reply = await self.handle_update(update, http_client=client)
                            if reply and reply.get("text"):
                                await self._send_telegram_reply(client, base_url, reply)
                except asyncio.CancelledError:
                    break
                except Exception as exc:
                    logger.warning("Telegram poll error: %s", type(exc).__name__)
                    await asyncio.sleep(3.0)
                await asyncio.sleep(self.settings.telegram_poll_interval_seconds)

    async def _send_telegram_reply(
        self, client: httpx.AsyncClient, base_url: str, reply: dict[str, Any]
    ) -> None:
        payload: dict[str, Any] = {
            "chat_id": reply["chatId"],
            "text": reply["text"],
        }
        if reply.get("replyMarkup"):
            payload["reply_markup"] = reply["replyMarkup"]
        await client.post(f"{base_url}/sendMessage", json=payload)

    async def handle_update(
        self,
        update: dict[str, Any],
        http_client: httpx.AsyncClient | None = None,
    ) -> dict[str, Any] | None:
        """
        Pure handler testable with mock Telegram updates (without live network).
        Returns structured reply dict or None if ignored/unauthorized.
        """
        if "callback_query" in update:
            return await self._handle_callback_query(update["callback_query"])
        if "message" in update:
            return await self._handle_message(update["message"], http_client=http_client)
        return None

    async def _handle_message(
        self,
        message: dict[str, Any],
        http_client: httpx.AsyncClient | None = None,
    ) -> dict[str, Any] | None:
        chat = message.get("chat") or {}
        sender = message.get("from") or {}
        chat_id = chat.get("id")
        user_id = sender.get("id")

        # Strict group + 2-user allowlist enforcement
        if not self.is_authorized(chat_id, user_id):
            return None

        sender_name = (
            sender.get("first_name")
            or sender.get("username")
            or f"user-{user_id}"
        )
        group_id_str = str(chat_id)
        text = (message.get("text") or message.get("caption") or "").strip()

        # Command: /reset (admin-only; clears chat history ONLY, never places/knowledge)
        if text.lower().startswith("/reset"):
            if not self.is_admin(user_id):
                return {
                    "chatId": chat_id,
                    "text": "Perintah /reset hanya dapat dijalankan oleh pemilik/admin group.",
                    "ignored": False,
                }
            with get_conn(self.settings.db_path) as conn:
                deleted = conn.execute(
                    "DELETE FROM chat_messages WHERE group_id = ?", (group_id_str,)
                ).rowcount
                log_audit(
                    conn,
                    actor_label=sender_name,
                    actor_source="telegram",
                    action="telegram.chat_reset",
                    entity_type="chat_messages",
                    entity_id=group_id_str,
                    details={"deletedMessages": deleted},
                )
            return {
                "chatId": chat_id,
                "text": f"Riwayat percakapan group berhasil dihapus ({deleted} pesan). Data tempat & pengetahuan lokal tetap aman.",
            }

        # Record user message into shared group history
        with get_conn(self.settings.db_path) as conn:
            conn.execute(
                """
                INSERT INTO chat_messages (id, group_id, telegram_message_id, sender_id, sender_name, role, content)
                VALUES (?, ?, ?, ?, ?, 'user', ?)
                """,
                (new_id("msg"), group_id_str, message.get("message_id"), str(user_id), sender_name, text or "[media]"),
            )

        # Check if there is an active clarifying/editing draft in this group (either allowed user may clarify!)
        with get_conn(self.settings.db_path) as conn:
            clarifying = conn.execute(
                """
                SELECT * FROM telegram_drafts
                WHERE group_id = ? AND status = 'clarifying'
                ORDER BY updated_at DESC LIMIT 1
                """,
                (group_id_str,),
            ).fetchone()

        if clarifying and text and not extract_urls_from_text(text) and not message.get("photo") and not message.get("audio") and not message.get("voice"):
            return self._apply_clarification_reply(clarifying, text, sender_name, chat_id)

        # Handle direct uploaded photo/screenshot via local Qwen3.5 Vision
        if message.get("photo") and http_client and self.settings.telegram_bot_token:
            return await self._handle_uploaded_photo(message, chat_id, user_id, sender_name, text, http_client)

        # Handle direct uploaded voice/audio/video via local Whisper + cleanup
        media_obj = message.get("voice") or message.get("audio") or message.get("video")
        if media_obj and http_client and self.settings.telegram_bot_token:
            return await self._handle_uploaded_audio(media_obj, chat_id, user_id, sender_name, text, http_client)

        # Handle URL or place extraction request
        urls = extract_urls_from_text(text)
        if urls or text.lower().startswith("/add") or text.lower().startswith("simpan "):
            return await self._create_draft_from_text_or_url(
                chat_id=chat_id,
                user_id=user_id,
                sender_name=sender_name,
                text=text,
                url=urls[0] if urls else None,
            )

        # Normal Q&A using shared 10-turn group history (20 messages)
        return await self._reply_group_qa(chat_id, group_id_str, sender_name, text)

    async def _create_draft_from_text_or_url(
        self,
        *,
        chat_id: int,
        user_id: int,
        sender_name: str,
        text: str,
        url: str | None,
        extracted_override: list[dict[str, Any]] | None = None,
        honesty_note: str | None = None,
    ) -> dict[str, Any]:
        meta: dict[str, Any] = {}
        places: list[dict[str, Any]] = extracted_override or []

        if not places:
            if url:
                meta = await fetch_public_url_metadata(url, self.settings)
                honesty_note = honesty_note or meta.get("honestyNote")
            # Attempt local extraction via Qwen3.5 4B
            try:
                system_prompt = (
                    "Ekstrak tempat perjalanan dari pesan/metadata. Jangan menebak field kosong. "
                    "Kembalikan JSON: {\"places\": [{\"name\": ..., \"countryName\": ..., \"cityName\": ..., "
                    "\"district\": ..., \"category\": ..., \"foodType\": ..., \"openingHours\": ..., \"priceRange\": ..., \"shortDescription\": ...}]}"
                )
                prompt = f"Pesan: {text}\nURL: {url or '-'}\nJudul: {meta.get('title', '-')}\nDeskripsi: {meta.get('description', '-')}"
                ai_res = await self.router.chat_json(
                    task_type="extraction",
                    system_prompt=system_prompt,
                    user_prompt=prompt,
                    num_predict=600,
                )
                places = (ai_res.get("data") or {}).get("places") or []
            except Exception:
                places = []

        # If multiple places detected -> ask user to pick which one to save
        if len(places) > 1:
            draft_id = new_id("drf")
            nonce = secrets.token_hex(6)
            with get_conn(self.settings.db_path) as conn:
                conn.execute(
                    """
                    INSERT INTO telegram_drafts (
                        id, group_id, owner_user_id, owner_name, status, callback_nonce,
                        candidates_json, draft_payload_json, missing_fields_json
                    ) VALUES (?, ?, ?, ?, 'selecting', ?, ?, '{}', '[]')
                    """,
                    (draft_id, str(chat_id), user_id, sender_name, nonce, json.dumps(places, ensure_ascii=False)),
                )
            buttons = [
                [{"text": f"{idx + 1}. {p.get('name') or 'Tanpa nama'} ({p.get('cityName') or '?'})", "callback_data": f"pick:{draft_id}:{nonce}:{idx}"}]
                for idx, p in enumerate(places[:8])
            ]
            buttons.append([{"text": "Batal", "callback_data": f"cancel:{draft_id}:{nonce}"}])
            return {
                "chatId": chat_id,
                "draftId": draft_id,
                "text": (
                    f"Ditemukan {len(places)} tempat dari sumber tersebut. Pilih tempat yang ingin dibuat draft:\n"
                    + (f"\nCatatan: {honesty_note}" if honesty_note else "")
                ),
                "replyMarkup": {"inline_keyboard": buttons},
            }

        draft_data = places[0] if places else {
            "name": "",
            "countryName": "",
            "cityName": "",
            "shortDescription": text[:200] if not url else None,
        }
        if url and not draft_data.get("sources"):
            draft_data["sources"] = [
                {
                    "platform": meta.get("platform", "Website"),
                    "label": meta.get("title") or "Tautan Telegram",
                    "url": meta.get("canonicalUrl") or url,
                    "note": honesty_note,
                    "strength": "clue" if meta.get("restrictedMedia") else "strong",
                }
            ]

        return self._persist_draft_card(
            chat_id=chat_id,
            user_id=user_id,
            sender_name=sender_name,
            draft_data=draft_data,
            honesty_note=honesty_note,
        )

    def _persist_draft_card(
        self,
        *,
        chat_id: int,
        user_id: int,
        sender_name: str,
        draft_data: dict[str, Any],
        honesty_note: str | None = None,
    ) -> dict[str, Any]:
        missing = validate_required_identity(
            draft_data.get("name"), draft_data.get("countryName"), draft_data.get("cityName")
        )
        draft_id = new_id("drf")
        nonce = secrets.token_hex(6)
        status = "clarifying" if missing else "draft"

        with get_conn(self.settings.db_path) as conn:
            conn.execute(
                """
                INSERT INTO telegram_drafts (
                    id, group_id, owner_user_id, owner_name, status, callback_nonce,
                    candidates_json, draft_payload_json, missing_fields_json
                ) VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?)
                """,
                (
                    draft_id,
                    str(chat_id),
                    user_id,
                    sender_name,
                    status,
                    nonce,
                    json.dumps(draft_data, ensure_ascii=False),
                    json.dumps(missing, ensure_ascii=False),
                ),
            )

        card_text = _format_draft_card(draft_data, missing, honesty_note)
        return {
            "chatId": chat_id,
            "draftId": draft_id,
            "callbackNonce": nonce,
            "status": status,
            "text": card_text,
            "replyMarkup": _draft_keyboard(draft_id, nonce),
        }

    def _apply_clarification_reply(
        self,
        draft_row: Any,
        reply_text: str,
        sender_name: str,
        chat_id: int,
    ) -> dict[str, Any]:
        """Parse 'Nama, Kota, Negara' or key=value clarification reply from either allowed group user."""
        payload = json.loads(draft_row["draft_payload_json"] or "{}")
        parts = [p.strip() for p in reply_text.split(",") if p.strip()]
        if len(parts) >= 3:
            payload["name"] = payload.get("name") or parts[0]
            payload["cityName"] = payload.get("cityName") or parts[1]
            payload["countryName"] = payload.get("countryName") or parts[2]
        elif len(parts) == 2:
            if not payload.get("name"):
                payload["name"], payload["cityName"] = parts[0], parts[1]
            else:
                payload["cityName"], payload["countryName"] = parts[0], parts[1]
        else:
            if not payload.get("name"):
                payload["name"] = reply_text
            elif not payload.get("cityName"):
                payload["cityName"] = reply_text
            elif not payload.get("countryName"):
                payload["countryName"] = reply_text

        missing = validate_required_identity(
            payload.get("name"), payload.get("countryName"), payload.get("cityName")
        )
        new_nonce = secrets.token_hex(6)
        new_status = "clarifying" if missing else "draft"

        with get_conn(self.settings.db_path) as conn:
            conn.execute(
                """
                UPDATE telegram_drafts
                SET status = ?, callback_nonce = ?, draft_payload_json = ?, missing_fields_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    new_status,
                    new_nonce,
                    json.dumps(payload, ensure_ascii=False),
                    json.dumps(missing, ensure_ascii=False),
                    utc_now_iso(),
                    draft_row["id"],
                ),
            )
        return {
            "chatId": chat_id,
            "draftId": draft_row["id"],
            "callbackNonce": new_nonce,
            "status": new_status,
            "text": f"Klarifikasi dari {sender_name} diterapkan.\n\n" + _format_draft_card(payload, missing, None),
            "replyMarkup": _draft_keyboard(draft_row["id"], new_nonce),
        }

    async def _handle_callback_query(self, cb: dict[str, Any]) -> dict[str, Any] | None:
        sender = cb.get("from") or {}
        message = cb.get("message") or {}
        chat = message.get("chat") or {}
        chat_id = chat.get("id")
        user_id = sender.get("id")
        sender_name = sender.get("first_name") or sender.get("username") or f"user-{user_id}"

        if not self.is_authorized(chat_id, user_id):
            return None

        data = str(cb.get("data") or "")
        parts = data.split(":")
        if len(parts) < 3:
            return {"chatId": chat_id, "text": "Format tombol tidak valid.", "rejected": True}

        action, draft_id, nonce = parts[0], parts[1], parts[2]
        with get_conn(self.settings.db_path) as conn:
            draft = conn.execute("SELECT * FROM telegram_drafts WHERE id = ?", (draft_id,)).fetchone()
            if not draft:
                return {"chatId": chat_id, "text": "Draft tidak ditemukan.", "rejected": True}

            # Owner-bound enforcement!
            if int(draft["owner_user_id"]) != int(user_id):
                return {
                    "chatId": chat_id,
                    "text": f"Tombol ini hanya dapat ditekan oleh pemilik draft ({draft['owner_name']}).",
                    "rejected": True,
                }

            # Single-use nonce enforcement (prevents duplicate saves/replays)!
            if draft["callback_nonce"] != nonce or draft["status"] in ("saved", "cancelled"):
                return {
                    "chatId": chat_id,
                    "text": "Tombol sudah digunakan atau draft sudah selesai (tidak ada simpan ganda).",
                    "rejected": True,
                }

            if action == "cancel":
                conn.execute(
                    "UPDATE telegram_drafts SET status = 'cancelled', callback_nonce = ?, updated_at = ? WHERE id = ?",
                    (secrets.token_hex(6), utc_now_iso(), draft_id),
                )
                return {"chatId": chat_id, "text": "Draft dibatalkan. Tidak ada data yang disimpan.", "status": "cancelled"}

            if action == "pick" and len(parts) >= 4:
                idx = int(parts[3])
                cands = json.loads(draft["candidates_json"] or "[]")
                if idx < 0 or idx >= len(cands):
                    return {"chatId": chat_id, "text": "Pilihan tempat tidak valid.", "rejected": True}
                selected = cands[idx]
                missing = validate_required_identity(
                    selected.get("name"), selected.get("countryName"), selected.get("cityName")
                )
                new_nonce = secrets.token_hex(6)
                new_status = "clarifying" if missing else "draft"
                conn.execute(
                    """
                    UPDATE telegram_drafts
                    SET status = ?, callback_nonce = ?, draft_payload_json = ?, missing_fields_json = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        new_status,
                        new_nonce,
                        json.dumps(selected, ensure_ascii=False),
                        json.dumps(missing, ensure_ascii=False),
                        utc_now_iso(),
                        draft_id,
                    ),
                )
                return {
                    "chatId": chat_id,
                    "draftId": draft_id,
                    "callbackNonce": new_nonce,
                    "text": _format_draft_card(selected, missing, None),
                    "replyMarkup": _draft_keyboard(draft_id, new_nonce),
                }

            if action == "edit":
                new_nonce = secrets.token_hex(6)
                conn.execute(
                    "UPDATE telegram_drafts SET status = 'clarifying', callback_nonce = ?, updated_at = ? WHERE id = ?",
                    (new_nonce, utc_now_iso(), draft_id),
                )
                return {
                    "chatId": chat_id,
                    "draftId": draft_id,
                    "callbackNonce": new_nonce,
                    "status": "clarifying",
                    "text": "Silakan balas pesan di group dengan format: Nama Tempat, Kota, Negara untuk memperbarui draft.",
                }

            if action == "save":
                payload = json.loads(draft["draft_payload_json"] or "{}")
                missing = validate_required_identity(
                    payload.get("name"), payload.get("countryName"), payload.get("cityName")
                )
                if missing:
                    new_nonce = secrets.token_hex(6)
                    conn.execute(
                        "UPDATE telegram_drafts SET status = 'clarifying', callback_nonce = ?, missing_fields_json = ?, updated_at = ? WHERE id = ?",
                        (new_nonce, json.dumps(missing), utc_now_iso(), draft_id),
                    )
                    return {
                        "chatId": chat_id,
                        "draftId": draft_id,
                        "callbackNonce": new_nonce,
                        "status": "clarifying",
                        "text": f"Belum bisa disimpan karena field wajib belum lengkap: {', '.join(missing)}. Balas dengan format: Nama Tempat, Kota, Negara.",
                    }

                created = create_or_merge_place(
                    conn,
                    payload,
                    actor_label=sender_name,
                    actor_source="telegram",
                    source_type="telegram",
                    allow_strong_merge=True,
                )
                place = created["place"]
                # Rotate nonce & mark saved atomically to prevent duplicate saves
                conn.execute(
                    """
                    UPDATE telegram_drafts
                    SET status = 'saved', callback_nonce = ?, saved_place_id = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (secrets.token_hex(6), place["id"], utc_now_iso(), draft_id),
                )
                enqueue_job(conn, job_type="embed_place", payload={"placeId": place["id"]}, priority=80, created_by=sender_name)
                msg = (
                    f"Sumber ditambahkan ke tempat yang sudah ada: {place['name']} ({place['cityName']}, {place['countryName']})."
                    if created["action"] == "merged_source"
                    else f"Berhasil disimpan: {place['name']} ({place['cityName']}, {place['countryName']})."
                )
                return {
                    "chatId": chat_id,
                    "status": "saved",
                    "placeId": place["id"],
                    "action": created["action"],
                    "text": msg,
                }

        return None

    async def _handle_uploaded_photo(
        self,
        message: dict[str, Any],
        chat_id: int,
        user_id: int,
        sender_name: str,
        caption: str,
        http_client: httpx.AsyncClient,
    ) -> dict[str, Any]:
        photo = message["photo"][-1]
        tmp_path = await self._download_telegram_file(http_client, photo["file_id"], ".jpg")
        try:
            vision = await self.router.analyze_uploaded_image(tmp_path, caption=caption)
            places = (vision.get("data") or {}).get("places") or []
            return await self._create_draft_from_text_or_url(
                chat_id=chat_id,
                user_id=user_id,
                sender_name=sender_name,
                text=caption,
                url=None,
                extracted_override=places,
                honesty_note=vision.get("honestyNotice"),
            )
        finally:
            tmp_path.unlink(missing_ok=True)

    async def _handle_uploaded_audio(
        self,
        media_obj: dict[str, Any],
        chat_id: int,
        user_id: int,
        sender_name: str,
        caption: str,
        http_client: httpx.AsyncClient,
    ) -> dict[str, Any]:
        tmp_path = await self._download_telegram_file(http_client, media_obj["file_id"], ".ogg")
        try:
            tr = await asyncio.to_thread(
                transcribe_uploaded_audio_local, tmp_path, self.settings.whisper_model
            )
            if not tr.get("ok"):
                return {"chatId": chat_id, "text": f"Transkripsi lokal gagal: {tr.get('error')}"}
            combined = f"{caption}\nTranskrip audio unggahan: {tr.get('text', '')}".strip()
            return await self._create_draft_from_text_or_url(
                chat_id=chat_id,
                user_id=user_id,
                sender_name=sender_name,
                text=combined,
                url=None,
                honesty_note="Transkripsi diproses lokal oleh Whisper dari berkas yang Anda unggah; file sementara sudah dihapus.",
            )
        finally:
            tmp_path.unlink(missing_ok=True)

    async def _download_telegram_file(
        self, client: httpx.AsyncClient, file_id: str, suffix: str
    ) -> Path:
        base_url = f"https://api.telegram.org/bot{self.settings.telegram_bot_token}"
        meta_resp = await client.get(f"{base_url}/getFile", params={"file_id": file_id})
        meta_resp.raise_for_status()
        file_path = meta_resp.json()["result"]["file_path"]
        dl_url = f"https://api.telegram.org/file/bot{self.settings.telegram_bot_token}/{file_path}"
        content = (await client.get(dl_url)).content
        tmp_dir = Path(self.settings.tmp_media_dir)
        tmp_dir.mkdir(parents=True, exist_ok=True)
        out_path = tmp_dir / f"tg_{new_id('')}{suffix}"
        out_path.write_bytes(content)
        return out_path

    async def _reply_group_qa(
        self, chat_id: int, group_id: str, sender_name: str, text: str
    ) -> dict[str, Any]:
        with get_conn(self.settings.db_path) as conn:
            # Last 10 conversation pairs = 20 messages
            hist_rows = conn.execute(
                """
                SELECT sender_name, role, content FROM chat_messages
                WHERE group_id = ?
                ORDER BY created_at DESC LIMIT 20
                """,
                (group_id,),
            ).fetchall()
        hist_rows = list(reversed(hist_rows))
        messages = [
            {
                "role": "system",
                "content": (
                    "Kamu adalah asisten perjalanan lokal Travel AI di group Telegram. "
                    "Jawab ringkas dalam Bahasa Indonesia, jangan mengarang fakta tempat atau jam buka yang tidak diketahui."
                ),
            }
        ]
        for r in hist_rows:
            prefix = f"[{r['sender_name']}] " if r["role"] == "user" else ""
            messages.append({"role": r["role"], "content": f"{prefix}{r['content']}"})

        try:
            res = await self.router.chat_text(task_type="qa", messages=messages, num_predict=500)
            reply_text = res["text"]
            if res.get("fallbackUsed"):
                reply_text += "\n\n_(Catatan: menggunakan fallback lokal Qwen3.5 4B)_"
        except Exception as exc:
            reply_text = f"Model AI lokal sedang tidak siap ({type(exc).__name__}). Kirim tautan atau /add untuk membuat draft tempat."

        with get_conn(self.settings.db_path) as conn:
            conn.execute(
                """
                INSERT INTO chat_messages (id, group_id, sender_id, sender_name, role, content)
                VALUES (?, ?, 'bot', 'Travel AI', 'assistant', ?)
                """,
                (new_id("msg"), group_id, reply_text),
            )
        return {"chatId": chat_id, "text": reply_text}


def _format_draft_card(
    draft: dict[str, Any], missing: list[str], honesty_note: str | None
) -> str:
    lines = [
        "📍 DRAFT TEMPAT TRAVEL AI",
        f"• Nama: {draft.get('name') or '(belum diketahui)'}",
        f"• Negara: {draft.get('countryName') or '(belum diketahui)'}",
        f"• Kota: {draft.get('cityName') or '(belum diketahui)'}",
        f"• Daerah: {draft.get('district') or '-'}",
        f"• Kategori: {draft.get('category') or '-'}",
        f"• Harga: {draft.get('priceRange') or '-'}",
        f"• Jam buka: {draft.get('openingHours') or '-'}",
    ]
    if missing:
        lines.append(f"\n⚠️ Perlu klarifikasi field wajib: {', '.join(missing)}")
        lines.append("Balas di group: Nama Tempat, Kota, Negara")
    if honesty_note:
        lines.append(f"\nℹ️ {honesty_note}")
    return "\n".join(lines)


def _draft_keyboard(draft_id: str, nonce: str) -> dict[str, Any]:
    return {
        "inline_keyboard": [
            [
                {"text": "Simpan", "callback_data": f"save:{draft_id}:{nonce}"},
                {"text": "Edit", "callback_data": f"edit:{draft_id}:{nonce}"},
                {"text": "Batal", "callback_data": f"cancel:{draft_id}:{nonce}"},
            ]
        ]
    }
