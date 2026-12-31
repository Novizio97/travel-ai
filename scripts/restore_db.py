#!/usr/bin/env python3
"""Verify or restore a Travel AI SQLite backup onto a target copy (non-destructive by default)."""
from __future__ import annotations

import argparse
import shutil
import sqlite3
import tempfile
from pathlib import Path


def verify_and_restore(backup_file: Path, target_path: Path | None = None, overwrite: bool = False) -> dict:
    if not backup_file.exists():
        raise FileNotFoundError(f"Backup file not found: {backup_file}")

    cleanup_tmp = False
    if target_path is None:
        tmp_dir = Path(tempfile.mkdtemp(prefix="travel_ai_restore_test_"))
        target_path = tmp_dir / "restored_copy.db"
        cleanup_tmp = True
    else:
        if target_path.exists() and not overwrite:
            raise FileExistsError(f"Target exists ({target_path}). Pass --overwrite to replace intentionally.")
        target_path.parent.mkdir(parents=True, exist_ok=True)

    shutil.copy2(backup_file, target_path)
    conn = sqlite3.connect(str(target_path))
    try:
        integrity = conn.execute("PRAGMA integrity_check;").fetchone()[0]
        if integrity != "ok":
            raise RuntimeError(f"SQLite integrity check failed: {integrity}")
        tables = [
            r[0]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
            ).fetchall()
        ]
        places_count = conn.execute("SELECT COUNT(*) FROM places").fetchone()[0] if "places" in tables else 0
        migrations_count = (
            conn.execute("SELECT COUNT(*) FROM schema_migrations").fetchone()[0]
            if "schema_migrations" in tables
            else 0
        )
    finally:
        conn.close()
        if cleanup_tmp:
            shutil.rmtree(target_path.parent, ignore_errors=True)

    return {
        "ok": True,
        "backupFile": str(backup_file),
        "testedInTempCopy": cleanup_tmp,
        "targetPath": None if cleanup_tmp else str(target_path),
        "integrity": "ok",
        "tablesCount": len(tables),
        "placesCount": places_count,
        "migrationsCount": migrations_count,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify/restore Travel AI SQLite backup")
    parser.add_argument("backup_file", type=Path, help="Path to travel_ai_*.db backup file")
    parser.add_argument("--target", type=Path, default=None, help="Restore destination path (omit to test in isolated temp copy)")
    parser.add_argument("--overwrite", action="store_true", help="Allow overwriting --target")
    args = parser.parse_args()

    res = verify_and_restore(args.backup_file, args.target, overwrite=args.overwrite)
    print(
        f"RESTORE_VERIFY_OK integrity={res['integrity']} tables={res['tablesCount']} "
        f"places={res['placesCount']} temp_copy={res['testedInTempCopy']}"
    )


if __name__ == "__main__":
    main()
