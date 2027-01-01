from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "production"
    app_host: str = "127.0.0.1"
    app_port: int = 8787

    db_path: str = str(ROOT_DIR / "data" / "travel_ai.db")
    backup_dir: str = str(Path.home() / "travel-ai-backups")
    backup_retention_days: int = 14
    tmp_media_dir: str = str(ROOT_DIR / "tmp_media")
    tmp_media_ttl_seconds: int = 900

    dashboard_pin_hash: str = ""
    session_cookie_name: str = "travel_ai_session"
    session_ttl_hours: int = 168
    session_cookie_secure: str = "auto"
    pin_max_attempts: int = 5
    pin_lockout_seconds: int = 300

    internal_bot_secret: str = ""
    mcp_access_token: str = ""

    ollama_base_url: str = "http://127.0.0.1:11434"
    model_extraction: str = "qwen3.5:4b"
    model_reasoning: str = "qwen3.5:9b"
    model_fallback: str = "qwen3.5:4b"
    model_vision: str = "qwen3.5:4b"
    model_embedding: str = "bge-m3"
    ollama_num_ctx_4b: int = 2048
    ollama_num_ctx_9b: int = 2048
    ollama_num_predict: int = 768
    ollama_keep_alive: str = "5m"
    ollama_timeout_seconds: int = 180
    ollama_9b_min_avail_ram_mb: int = 7600

    whisper_enabled: bool = True
    whisper_model: str = "tiny"
    whisper_max_file_mb: int = 50

    web_search_enabled: bool = True
    web_user_agent: str = "TravelAILocalApp/1.0 (https://github.com/local/travel-ai; personal-travel-catalog)"
    geocode_enabled: bool = True
    routing_enabled: bool = True

    # Periodic idle-only Local AI enrichment (safe for ROG Ally shared RAM)
    auto_enrich_enabled: bool = True
    auto_enrich_interval_minutes: int = 30
    auto_enrich_batch_size: int = 2

    telegram_bot_token: str = ""
    telegram_allowed_group_id: str = ""
    telegram_allowed_user_ids: str = ""
    telegram_admin_user_ids: str = ""
    telegram_poll_interval_seconds: float = 2.0

    frontend_dist_dir: str = str(ROOT_DIR / "frontend" / "dist")

    def parsed_allowed_group_id(self) -> int | None:
        raw = self.telegram_allowed_group_id.strip()
        if not raw:
            return None
        try:
            return int(raw)
        except ValueError:
            return None

    def parsed_allowed_user_ids(self) -> set[int]:
        out: set[int] = set()
        for part in self.telegram_allowed_user_ids.split(","):
            part = part.strip()
            if part:
                try:
                    out.add(int(part))
                except ValueError:
                    pass
        return out

    def parsed_admin_user_ids(self) -> set[int]:
        out: set[int] = set()
        for part in self.telegram_admin_user_ids.split(","):
            part = part.strip()
            if part:
                try:
                    out.add(int(part))
                except ValueError:
                    pass
        return out

    def telegram_configured(self) -> bool:
        return bool(
            self.telegram_bot_token.strip()
            and self.parsed_allowed_group_id() is not None
            and len(self.parsed_allowed_user_ids()) > 0
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()


def reload_settings() -> Settings:
    get_settings.cache_clear()
    return get_settings()
