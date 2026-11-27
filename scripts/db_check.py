#!/usr/bin/env python3
"""Verify Findwell database connectivity, version, schema tables, and row counts without printing credentials."""

import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))


def _load_dotenv_if_present() -> None:
    env_path = ROOT_DIR / ".env"
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


def main() -> int:
    _load_dotenv_if_present()
    from sqlalchemy import text
    from backend.db import classify_db_error, ensure_initialized

    tables = [
        "users",
        "items",
        "item_images",
        "matches",
        "claims",
        "notifications",
        "flags",
        "audit_logs",
        "settings",
    ]

    try:
        engine, _, mode = ensure_initialized()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1")).scalar()
            if mode == "sqlite-demo":
                version = f"SQLite {conn.execute(text('SELECT sqlite_version()')).scalar()}"
            else:
                version = str(conn.execute(text("SELECT VERSION()")).scalar())

            print(f"DB mode: {mode}")
            print(f"Server version: {version}")
            print("Table row counts:")
            for tbl in tables:
                count = conn.execute(text(f"SELECT COUNT(*) FROM `{tbl}`")).scalar()
                print(f"  - {tbl}: {count}")
        return 0
    except Exception as exc:
        print(f"DB check failed: {classify_db_error(exc)}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
