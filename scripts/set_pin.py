#!/usr/bin/env python3
"""Safely set or rotate the shared dashboard PIN hash in .env without printing secret values."""
from __future__ import annotations

import getpass
import re
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.auth import hash_pin  # noqa: E402


def upsert_env_key(env_path: Path, key: str, value: str) -> None:
    lines = env_path.read_text(encoding="utf-8").splitlines() if env_path.exists() else []
    pattern = re.compile(rf"^{re.escape(key)}=")
    updated = False
    for i, line in enumerate(lines):
        if pattern.match(line):
            lines[i] = f"{key}={value}"
            updated = True
            break
    if not updated:
        lines.append(f"{key}={value}")
    env_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    env_path = ROOT / ".env"
    if not env_path.exists():
        example = ROOT / ".env.example"
        if example.exists():
            env_path.write_text(example.read_text(encoding="utf-8"), encoding="utf-8")

    if len(sys.argv) >= 2 and sys.argv[1] == "--from-stdin":
        pin = sys.stdin.readline().strip()
    else:
        pin = getpass.getpass("Masukkan shared PIN baru (min 4 karakter): ").strip()
        confirm = getpass.getpass("Konfirmasi shared PIN baru: ").strip()
        if pin != confirm:
            print("ERROR: PIN konfirmasi tidak cocok.", file=sys.stderr)
            sys.exit(1)

    if len(pin) < 4:
        print("ERROR: PIN minimal 4 karakter.", file=sys.stderr)
        sys.exit(1)

    pin_hash = hash_pin(pin)
    upsert_env_key(env_path, "DASHBOARD_PIN_HASH", pin_hash)

    # Ensure INTERNAL_BOT_SECRET is populated if empty
    env_text = env_path.read_text(encoding="utf-8")
    if re.search(r"^INTERNAL_BOT_SECRET=\s*$", env_text, flags=re.MULTILINE) or "INTERNAL_BOT_SECRET=" not in env_text:
        upsert_env_key(env_path, "INTERNAL_BOT_SECRET", secrets.token_urlsafe(32))

    env_path.chmod(0o600)
    print("OK: DASHBOARD_PIN_HASH diperbarui di .env (izin file 600).")


if __name__ == "__main__":
    main()
