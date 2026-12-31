#!/usr/bin/env python3
"""Real hardware benchmark for local Ollama models on ROG Ally (4B extraction, 9B itinerary, BGE-M3 embedding)."""
from __future__ import annotations

import asyncio
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.ai.ollama_router import LocalAIRouter  # noqa: E402
from app.config import get_settings  # noqa: E402


def read_mem_mb() -> dict[str, int]:
    info: dict[str, int] = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        parts = line.split()
        if parts[0] in ("MemTotal:", "MemAvailable:", "SwapFree:"):
            info[parts[0].rstrip(":")] = int(parts[1]) // 1024
    vram_used = Path("/sys/class/drm/card1/device/mem_info_vram_used")
    if vram_used.exists():
        info["VRAMUsedMB"] = int(vram_used.read_text().strip()) // (1024 * 1024)
    return info


async def main() -> None:
    settings = get_settings()
    router = LocalAIRouter(settings)
    models_info = await router.list_installed_models()
    results = {
        "hardware": "ROG Ally RC71L (Ryzen Z1 Extreme, Ubuntu 26.04)",
        "memBeforeMB": read_mem_mb(),
        "installedModels": models_info.get("models", []),
        "tests": {},
    }

    # 1. Extraction (Qwen3.5 4B)
    t0 = time.monotonic()
    ext = await router.chat_json(
        task_type="extraction",
        system_prompt="Extract travel place as JSON: {name, countryName, cityName, district, category}. Never guess unknown fields.",
        user_prompt="Rekomendasi ramen enak di Hakata, Fukuoka, Jepang: Menya Ishii. Buka 11:00-21:00.",
        num_predict=256,
    )
    results["tests"]["extraction_4b"] = {
        "modelUsed": ext["modelUsed"],
        "fallbackUsed": ext["fallbackUsed"],
        "elapsedSec": round(time.monotonic() - t0, 2),
        "memAfterMB": read_mem_mb(),
        "parsed": ext["data"],
    }

    # 2. Embedding (BGE-M3)
    t0 = time.monotonic()
    vec = await router.embed_text("Menya Ishii | Restaurants | Hakata, Fukuoka, Japan")
    results["tests"]["embedding_bge_m3"] = {
        "modelUsed": settings.model_embedding,
        "elapsedSec": round(time.monotonic() - t0, 2),
        "dimensions": len(vec) if vec else 0,
        "memAfterMB": read_mem_mb(),
    }

    # 3. 1-Day Itinerary Planning (Qwen3.5 9B with 4B fallback)
    t0 = time.monotonic()
    itin = await router.chat_json(
        task_type="itinerary",
        system_prompt=(
            "Select up to 3 place IDs from the provided list ONLY. Never invent places. "
            'Return JSON: {"selectedIds": [...], "notesById": {...}}'
        ),
        user_prompt=(
            "Trip: Fukuoka 1 Day. Preferences: ramen & local walk.\n"
            "Candidates:\n"
            "- ID=plc-1 | Menya Ishii | Restaurants | Hakata, Fukuoka\n"
            "- ID=plc-2 | Ohori Park | Attractions | Chuo, Fukuoka\n"
            "- ID=plc-3 | Canal City Hakata | Shopping | Hakata, Fukuoka"
        ),
        num_predict=350,
    )
    results["tests"]["itinerary_1day_9b"] = {
        "modelUsed": itin["modelUsed"],
        "fallbackUsed": itin["fallbackUsed"],
        "fallbackReason": itin.get("fallbackReason"),
        "elapsedSec": round(time.monotonic() - t0, 2),
        "under120sTarget": (time.monotonic() - t0) < 120.0,
        "memAfterMB": read_mem_mb(),
        "parsed": itin["data"],
    }

    # Unload after benchmark to keep host RAM clean
    await router.unload_model(itin["modelUsed"])
    await router.unload_model(settings.model_extraction)
    results["memAfterUnloadMB"] = read_mem_mb()
    print(json.dumps(results, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main())
