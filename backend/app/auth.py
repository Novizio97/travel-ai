from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Depends, HTTPException, Request, status

from app.config import Settings, get_settings
from app.db.database import get_conn, log_audit, utc_now_iso

PBKDF2_ITERATIONS = 210_000


def hash_pin(pin: str, salt: bytes | None = None) -> str:
    if not pin or len(pin) < 4:
        raise ValueError("PIN must be at least 4 characters.")
    salt_bytes = salt or secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt_bytes, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt_bytes.hex()}${dk.hex()}"


def verify_pin(pin: str, stored_hash: str) -> bool:
    if not pin or not stored_hash:
        return False
    try:
        algo, iters_s, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iters_s)
        salt_bytes = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        actual = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt_bytes, iters)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _parse_iso(ts: str | None) -> datetime | None:
    if not ts:
        return None
    try:
        return datetime.strptime(ts, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded[:64]
    return (request.client.host if request.client else "unknown")[:64]


def check_and_record_login(
    conn: sqlite3.Connection,
    settings: Settings,
    *,
    ip_key: str,
    pin: str,
    actor_label: str,
) -> tuple[str, dict[str, Any]]:
    now = datetime.now(timezone.utc)
    row = conn.execute(
        "SELECT failed_count, locked_until FROM auth_attempts WHERE ip_key = ?",
        (ip_key,),
    ).fetchone()

    if row and row["locked_until"]:
        locked_until = _parse_iso(row["locked_until"])
        if locked_until and locked_until > now:
            remaining = int((locked_until - now).total_seconds())
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Terlalu banyak percobaan PIN. Coba lagi dalam {remaining} detik.",
            )

    if not settings.dashboard_pin_hash:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Shared PIN belum dikonfigurasi di server. Jalankan scripts/set_pin.py.",
        )

    if not verify_pin(pin, settings.dashboard_pin_hash):
        failed = (row["failed_count"] if row else 0) + 1
        locked_until_str = None
        if failed >= settings.pin_max_attempts:
            locked_until_dt = now + timedelta(seconds=settings.pin_lockout_seconds)
            locked_until_str = locked_until_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        conn.execute(
            """
            INSERT INTO auth_attempts (ip_key, failed_count, locked_until, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(ip_key) DO UPDATE SET
                failed_count = excluded.failed_count,
                locked_until = excluded.locked_until,
                updated_at = excluded.updated_at
            """,
            (ip_key, failed, locked_until_str, utc_now_iso()),
        )
        log_audit(
            conn,
            actor_label=actor_label or "unknown",
            actor_source="dashboard",
            action="auth.login_failed",
            entity_type="auth_session",
            details={"ip": ip_key, "failed_count": failed},
        )
        conn.commit()
        remaining_tries = max(0, settings.pin_max_attempts - failed)
        if locked_until_str:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"PIN salah terlalu banyak kali. Terkunci selama {settings.pin_lockout_seconds} detik.",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"PIN tidak cocok. Sisa percobaan: {remaining_tries}.",
        )

    # Clear failed attempts on success
    conn.execute("DELETE FROM auth_attempts WHERE ip_key = ?", (ip_key,))

    raw_token = secrets.token_urlsafe(32)
    token_hash = _hash_session_token(raw_token)
    clean_label = (actor_label or "Traveler").strip()[:40] or "Traveler"
    expires_at = (now + timedelta(hours=settings.session_ttl_hours)).strftime("%Y-%m-%dT%H:%M:%SZ")

    conn.execute(
        """
        INSERT INTO auth_sessions (token_hash, actor_label, created_at, expires_at, last_seen_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (token_hash, clean_label, utc_now_iso(), expires_at, utc_now_iso()),
    )
    log_audit(
        conn,
        actor_label=clean_label,
        actor_source="dashboard",
        action="auth.login_success",
        entity_type="auth_session",
        details={"ip": ip_key},
    )
    return raw_token, {"actorLabel": clean_label, "expiresAt": expires_at}


def get_session_from_request(
    request: Request,
    settings: Settings,
) -> dict[str, Any] | None:
    # Allow internal server-side bot secret (never exposed to browser)
    bot_secret = request.headers.get("x-internal-bot-secret", "")
    if bot_secret and settings.internal_bot_secret and hmac.compare_digest(bot_secret, settings.internal_bot_secret):
        return {
            "authenticated": True,
            "actorLabel": request.headers.get("x-actor-label", "Telegram Bot")[:40],
            "actorSource": "telegram",
        }

    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        return None
    token_hash = _hash_session_token(raw_token)
    now = datetime.now(timezone.utc)
    with get_conn(settings.db_path) as conn:
        row = conn.execute(
            "SELECT token_hash, actor_label, expires_at FROM auth_sessions WHERE token_hash = ?",
            (token_hash,),
        ).fetchone()
        if not row:
            return None
        expires_at = _parse_iso(row["expires_at"])
        if not expires_at or expires_at <= now:
            conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash,))
            return None
        conn.execute(
            "UPDATE auth_sessions SET last_seen_at = ? WHERE token_hash = ?",
            (utc_now_iso(), token_hash),
        )
        return {
            "authenticated": True,
            "actorLabel": row["actor_label"],
            "actorSource": "dashboard",
            "expiresAt": row["expires_at"],
        }


def require_auth(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    session = get_session_from_request(request, settings)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesi tidak valid atau telah berakhir. Silakan masukkan PIN bersama.",
        )
    return session


def revoke_session(request: Request, settings: Settings) -> None:
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        return
    token_hash = _hash_session_token(raw_token)
    with get_conn(settings.db_path) as conn:
        conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash,))


def should_set_secure_cookie(request: Request, settings: Settings) -> bool:
    mode = settings.session_cookie_secure.lower().strip()
    if mode == "true":
        return True
    if mode == "false":
        return False
    proto = request.headers.get("x-forwarded-proto", request.url.scheme).lower()
    return proto == "https"


def get_client_ip(request: Request) -> str:
    return _client_ip(request)
