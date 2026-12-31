#!/usr/bin/env python3
"""Atomic SQLite WAL-safe backup with retention pruning."""
from __future__ import annotations

import os
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def create_sqlite_backup(
    db_path: Path,
    backup_dir: Path,
    retention_days: int = 14,
) -> dict:
    if not db_path.exists():
        raise FileNotFoundError(f"Database not found: {db_path}")

    backup_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    tmp_target = backup_dir / f".travel_ai_{ts}.db.tmp"
    final_target = backup_dir / f"travel_ai_{ts}.db"

    src = sqlite3.connect(str(db_path), timeout=30.0)
    dst = sqlite3.connect(str(tmp_target))
    try:
        src.backup(dst)
        dst.execute("PRAGMA integrity_check;")
        check = dst.execute("PRAGMA integrity_check;").fetchone()[0]
        if check != "ok":
            raise RuntimeError(f"Backup integrity check failed: {check}")
    finally:
        dst.close()
        src.close()

    os.replace(tmp_target, final_target)
    final_target.chmod(0o600)

    # Retention pruning
    cutoff = datetime.now(timezone.utc) - timedelta(days=max(1, retention_days))
    pruned = 0
    for f in sorted(backup_dir.glob("travel_ai_*.db")):
        mtime = datetime.fromtimestamp(f.stat().st_mtime, tz=timezone.utc)
        if mtime < cutoff and f != final_target:
            f.unlink(missing_ok=True)
            pruned += 1

    return {
        "ok": True,
        "backupFile": str(final_target),
        "sizeBytes": final_target.stat().st_size,
        "prunedCount": pruned,
        "retentionDays": retention_days,
    }


def main() -> None:
    from app.config import get_settings

    settings = get_settings()
    info = create_sqlite_backup(
        db_path=Path(settings.db_path),
        backup_dir=Path(settings.backup_dir),
        retention_days=settings.backup_retention_days,
    )
    print(f"BACKUP_OK file={info['backupFile']} size={info['sizeBytes']} pruned={info['prunedCount']}")


if __name__ == "__main__":
    main()
