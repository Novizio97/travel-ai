from __future__ import annotations

import base64
import json
import logging
import re
import time
from pathlib import Path
from typing import Any

import httpx

from app.config import Settings

logger = logging.getLogger("travel_ai.ollama")


class LocalAIRouter:
    """
    Deterministic local-only AI model router for ROG Ally (16GB shared RAM / 4GB VRAM).
    - NEVER uses cloud LLMs or Gemini API.
    - Routes strictly by task type:
        * extraction / classification -> qwen3.5:4b
        * qa / itinerary / discovery -> qwen3.5:9b (with logged fallback to qwen3.5:4b)
        * vision (uploaded image only) -> qwen3.5:4b
        * embedding -> bge-m3
    - Unloads previous generative model when switching to keep peak RAM safe.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._last_loaded_model: str | None = None

    def route_model_for_task(self, task_type: str) -> tuple[str, int]:
        if task_type in ("extraction", "classification"):
            return self.settings.model_extraction, self.settings.ollama_num_ctx_4b
        if task_type == "vision":
            return self.settings.model_vision, self.settings.ollama_num_ctx_4b
        if task_type == "embedding":
            return self.settings.model_embedding, 2048
        if task_type in ("qa", "itinerary", "discovery", "reasoning"):
            return self.settings.model_reasoning, self.settings.ollama_num_ctx_9b
        return self.settings.model_extraction, self.settings.ollama_num_ctx_4b

    async def list_installed_models(self) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(f"{self.settings.ollama_base_url}/api/tags")
                resp.raise_for_status()
                models = [m.get("name") for m in resp.json().get("models", []) if m.get("name")]
                return {"reachable": True, "models": models}
        except Exception as exc:
            return {"reachable": False, "models": [], "error": type(exc).__name__}

    async def unload_model(self, model_name: str) -> None:
        if not model_name:
            return
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.post(
                    f"{self.settings.ollama_base_url}/api/generate",
                    json={"model": model_name, "prompt": "", "keep_alive": 0},
                )
        except Exception:
            pass

    async def _maybe_unload_previous(self, target_model: str) -> None:
        if self._last_loaded_model and self._last_loaded_model != target_model:
            await self.unload_model(self._last_loaded_model)
            import asyncio

            await asyncio.sleep(0.5)
        self._last_loaded_model = target_model

    def _read_available_ram_mb(self) -> int | None:
        try:
            for line in Path("/proc/meminfo").read_text(encoding="utf-8").splitlines():
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1]) // 1024
        except Exception:
            pass
        return None

    async def chat_json(
        self,
        *,
        task_type: str,
        system_prompt: str,
        user_prompt: str,
        images_b64: list[str] | None = None,
        num_predict: int | None = None,
    ) -> dict[str, Any]:
        model, num_ctx = self.route_model_for_task(task_type)
        fallback_used = False
        fallback_reason = None

        t0 = time.monotonic()
        # Proactive RAM guard for ROG Ally shared memory: unload first, then check MemAvailable before loading 9B
        if model != self.settings.model_fallback:
            await self._maybe_unload_previous(model)
            avail_mb = self._read_available_ram_mb()
            if avail_mb is not None and avail_mb < self.settings.ollama_9b_min_avail_ram_mb:
                fallback_used = True
                fallback_reason = (
                    f"RAM tersedia ({avail_mb} MB) di bawah ambang aman {model} "
                    f"({self.settings.ollama_9b_min_avail_ram_mb} MB); fallback otomatis ke {self.settings.model_fallback}."
                )
                logger.warning("Proactive memory guard fallback: %s", fallback_reason)
                model = self.settings.model_fallback
                num_ctx = self.settings.ollama_num_ctx_4b

        try:
            raw_text = await self._call_ollama_chat(
                model=model,
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                num_ctx=num_ctx,
                num_predict=num_predict or self.settings.ollama_num_predict,
                images_b64=images_b64,
                json_mode=True,
            )
        except Exception as exc:
            if model != self.settings.model_fallback:
                await self.unload_model(model)
                fallback_used = True
                fallback_reason = f"{model} gagal ({type(exc).__name__}: {str(exc)[:120]}), fallback ke {self.settings.model_fallback}"
                logger.warning("Model fallback triggered: %s", fallback_reason)
                model = self.settings.model_fallback
                raw_text = await self._call_ollama_chat(
                    model=model,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    num_ctx=self.settings.ollama_num_ctx_4b,
                    num_predict=num_predict or self.settings.ollama_num_predict,
                    images_b64=images_b64,
                    json_mode=True,
                )
            else:
                raise

        elapsed_ms = int((time.monotonic() - t0) * 1000)
        parsed = _extract_json_object(raw_text)
        return {
            "data": parsed,
            "rawText": raw_text,
            "modelUsed": model,
            "fallbackUsed": fallback_used,
            "fallbackReason": fallback_reason,
            "elapsedMs": elapsed_ms,
        }

    async def chat_text(
        self,
        *,
        task_type: str,
        messages: list[dict[str, str]],
        num_predict: int | None = None,
    ) -> dict[str, Any]:
        model, num_ctx = self.route_model_for_task(task_type)
        fallback_used = False
        fallback_reason = None
        t0 = time.monotonic()

        try:
            if model != self.settings.model_fallback:
                await self._maybe_unload_previous(model)
                avail_mb = self._read_available_ram_mb()
                if avail_mb is not None and avail_mb < self.settings.ollama_9b_min_avail_ram_mb:
                    fallback_used = True
                    fallback_reason = (
                        f"RAM tersedia ({avail_mb} MB) di bawah ambang aman {model}; "
                        f"fallback otomatis ke {self.settings.model_fallback}."
                    )
                    logger.warning("Proactive memory guard fallback (chat_text): %s", fallback_reason)
                    model = self.settings.model_fallback
                    num_ctx = self.settings.ollama_num_ctx_4b

            text = await self._call_ollama_messages(
                model=model,
                messages=messages,
                num_ctx=num_ctx,
                num_predict=num_predict or self.settings.ollama_num_predict,
            )
        except Exception as exc:
            if model != self.settings.model_fallback:
                await self.unload_model(model)
                fallback_used = True
                fallback_reason = f"{model} gagal ({type(exc).__name__}), fallback ke {self.settings.model_fallback}"
                logger.warning("Model fallback triggered: %s", fallback_reason)
                model = self.settings.model_fallback
                text = await self._call_ollama_messages(
                    model=model,
                    messages=messages,
                    num_ctx=self.settings.ollama_num_ctx_4b,
                    num_predict=num_predict or self.settings.ollama_num_predict,
                )
            else:
                raise

        return {
            "text": text.strip(),
            "modelUsed": model,
            "fallbackUsed": fallback_used,
            "fallbackReason": fallback_reason,
            "elapsedMs": int((time.monotonic() - t0) * 1000),
        }

    async def embed_text(self, text: str) -> list[float] | None:
        clean = (text or "").strip()
        if not clean:
            return None
        model = self.settings.model_embedding
        await self._maybe_unload_previous(model)
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(
                    f"{self.settings.ollama_base_url}/api/embed",
                    json={
                        "model": model,
                        "input": clean[:2000],
                        "keep_alive": "15s",
                    },
                )
                resp.raise_for_status()
                body = resp.json()
                embeddings = body.get("embeddings") or []
                if embeddings and isinstance(embeddings[0], list):
                    return [float(x) for x in embeddings[0]]
        except Exception as exc:
            logger.warning("BGE-M3 embedding failed: %s", type(exc).__name__)
        return None

    async def analyze_uploaded_image(self, image_path: Path, caption: str = "") -> dict[str, Any]:
        """
        Analyze a user-uploaded screenshot/photo locally using Qwen3.5 vision.
        NEVER extracts frames from online videos.
        """
        b64 = base64.b64encode(image_path.read_bytes()).decode("ascii")
        system_prompt = (
            "Kamu adalah asisten ekstraksi tempat perjalanan lokal Travel AI. "
            "Analisis HANYA gambar yang diunggah pengguna dan teks pendampingnya. "
            "Jangan pernah menebak field yang tidak terlihat. Kembalikan JSON ketat dengan key: "
            "places (array of objects: name, countryName, cityName, district, category, foodType, address, openingHours, priceRange, shortDescription, missingFields). "
            "Gunakan null untuk field yang tidak terlihat di gambar."
        )
        user_prompt = (
            f"Caption/catatan pengguna: {caption or '(tidak ada)'}\n"
            "Ekstrak tempat yang terlihat pada gambar ini. Jika ada lebih dari satu tempat, masukkan semua ke array places."
        )
        res = await self.chat_json(
            task_type="vision",
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            images_b64=[b64],
            num_predict=768,
        )
        res["honestyNotice"] = (
            "Hasil ini dibaca oleh Qwen3.5 Vision lokal dari gambar yang Anda kirim, bukan menonton tautan video platform."
        )
        return res

    async def _call_ollama_chat(
        self,
        *,
        model: str,
        system_prompt: str,
        user_prompt: str,
        num_ctx: int,
        num_predict: int,
        images_b64: list[str] | None = None,
        json_mode: bool = False,
    ) -> str:
        await self._maybe_unload_previous(model)
        user_msg: dict[str, Any] = {"role": "user", "content": user_prompt}
        if images_b64:
            user_msg["images"] = images_b64

        payload: dict[str, Any] = {
            "model": model,
            "stream": False,
            "think": False,
            "keep_alive": self.settings.ollama_keep_alive,
            "messages": [
                {"role": "system", "content": system_prompt},
                user_msg,
            ],
            "options": {
                "num_ctx": num_ctx,
                "num_predict": num_predict,
                "temperature": 0.2,
            },
        }
        if json_mode:
            payload["format"] = "json"

        async with httpx.AsyncClient(timeout=float(self.settings.ollama_timeout_seconds)) as client:
            resp = await client.post(f"{self.settings.ollama_base_url}/api/chat", json=payload)
            resp.raise_for_status()
            data = resp.json()
            return (data.get("message") or {}).get("content") or ""

    async def _call_ollama_messages(
        self,
        *,
        model: str,
        messages: list[dict[str, str]],
        num_ctx: int,
        num_predict: int,
    ) -> str:
        await self._maybe_unload_previous(model)
        payload: dict[str, Any] = {
            "model": model,
            "stream": False,
            "think": False,
            "keep_alive": self.settings.ollama_keep_alive,
            "messages": messages,
            "options": {
                "num_ctx": num_ctx,
                "num_predict": num_predict,
                "temperature": 0.35,
            },
        }
        async with httpx.AsyncClient(timeout=float(self.settings.ollama_timeout_seconds)) as client:
            resp = await client.post(f"{self.settings.ollama_base_url}/api/chat", json=payload)
            resp.raise_for_status()
            data = resp.json()
            return (data.get("message") or {}).get("content") or ""


def transcribe_uploaded_audio_local(audio_path: Path, model_size: str = "tiny") -> dict[str, Any]:
    """
    Transcribe ONLY a directly user-uploaded audio/video file locally via faster-whisper.
    Caller MUST delete temporary file immediately after in a finally block.
    """
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        return {
            "ok": False,
            "text": "",
            "language": None,
            "error": "Paket faster-whisper belum terpasang di venv lokal.",
        }

    t0 = time.monotonic()
    model = WhisperModel(model_size, device="cpu", compute_type="int8")
    segments, info = model.transcribe(str(audio_path), beam_size=1)
    transcript = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
    return {
        "ok": True,
        "text": transcript,
        "language": getattr(info, "language", None),
        "elapsedMs": int((time.monotonic() - t0) * 1000),
        "model": f"faster-whisper:{model_size}",
    }


def _extract_json_object(raw: str) -> dict[str, Any]:
    txt = (raw or "").strip()
    if not txt:
        return {}
    try:
        parsed = json.loads(txt)
        return parsed if isinstance(parsed, dict) else {"items": parsed}
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", txt)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return {}
