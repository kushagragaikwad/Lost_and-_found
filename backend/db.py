import logging
import os
import re
import tempfile
import threading
import time
from pathlib import Path
import certifi
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, URL, make_url
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool
from backend.config import env_str, settings
from backend.models import Base

logger = logging.getLogger("findwell.db")

_init_lock = threading.Lock()
_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None
_initialized: bool = False
_db_mode: str = "sqlite-demo"

_SAFE_DB_NAME_RE = re.compile(r"^[A-Za-z0-9_$-]{1,64}$")


def is_db_configured() -> bool:
    raw_url = env_str("DATABASE_URL", settings.database_url)
    if raw_url and not raw_url.lower().startswith("sqlite"):
        return True
    db_host = env_str("DB_HOST", settings.db_host)
    return bool(db_host)


def _resolve_ssl(host: str) -> bool:
    raw_ssl = os.getenv("DB_SSL")
    if raw_ssl is None or not raw_ssl.strip():
        raw_ssl = settings.db_ssl
    cleaned = (raw_ssl or "").strip().lower()
    if cleaned in ("1", "true", "yes", "on"):
        return True
    if cleaned in ("0", "false", "no", "off"):
        return False
    return host.lower() not in ("", "localhost", "127.0.0.1", "::1")


def resolve_db_spec() -> tuple[str, URL | str, bool, str | None]:
    """Resolve DB connection parameters safely without exposing secrets or formatting URLs as strings."""
    raw_url = env_str("DATABASE_URL", settings.database_url)
    if raw_url:
        if raw_url.lower().startswith("sqlite"):
            return "sqlite-demo", raw_url, False, None
        try:
            parsed = make_url(raw_url)
        except Exception as exc:
            raise ValueError("invalid database url") from exc
        if parsed.drivername in ("mysql", "mysql+mysqldb"):
            parsed = parsed.set(drivername="mysql+pymysql")
        query = dict(parsed.query)
        query.setdefault("charset", "utf8mb4")
        parsed = parsed.set(query=query)
        host = parsed.host or ""
        return "mysql", parsed, _resolve_ssl(host), parsed.database

    db_host = env_str("DB_HOST", settings.db_host)
    if db_host:
        port_raw = env_str("DB_PORT", str(settings.db_port or 4000))
        try:
            port = int(port_raw)
        except ValueError as exc:
            raise ValueError("invalid port") from exc
        db_user = env_str("DB_USER", settings.db_user)
        db_password = os.getenv("DB_PASSWORD") if "DB_PASSWORD" in os.environ else settings.db_password
        db_name = env_str("DB_NAME", settings.db_name)
        url = URL.create(
            "mysql+pymysql",
            username=db_user or None,
            password=db_password or None,
            host=db_host,
            port=port,
            database=db_name or None,
            query={"charset": "utf8mb4"},
        )
        return "mysql", url, _resolve_ssl(db_host), db_name or None

    tmp_db = Path(tempfile.gettempdir()) / "findwell_py.db"
    return "sqlite-demo", f"sqlite:///{tmp_db.as_posix()}", False, None


def classify_db_error(exc: Exception) -> str:
    """Return a short, non-secret reason describing a database error."""
    orig = getattr(exc, "orig", exc)
    args = getattr(orig, "args", ()) or ()
    code = args[0] if args and isinstance(args[0], int) else None
    msg = str(orig).lower()

    if code == 1045 or "access denied" in msg or "authentication" in msg:
        return "auth failed"
    if code == 1049 or "unknown database" in msg:
        return "unknown database"
    if "ssl" in msg or "tls" in msg or "certificate" in msg or "handshake" in msg or "eof occurred in violation" in msg:
        return "ssl error"
    if code in (2003, 2006, 2013) or "timed out" in msg or "timeout" in msg or "lost connection" in msg:
        return "timeout"
    if "name or service not known" in msg or "nodename" in msg or "getaddrinfo" in msg:
        return "dns error"
    if "connection refused" in msg:
        return "connection refused"
    if "invalid database url" in msg:
        return "invalid database url"
    if "invalid port" in msg:
        return "invalid port"
    return "connection failed"


def _mysql_connect_args(use_ssl: bool) -> dict:
    args: dict = {
        "connect_timeout": 8,
        "read_timeout": 15,
        "write_timeout": 15,
    }
    if use_ssl:
        args["ssl"] = {"ca": certifi.where()}
    return args


def _build_engine(mode: str, url: URL | str, use_ssl: bool) -> Engine:
    if mode == "sqlite-demo":
        return create_engine(
            url,
            connect_args={"check_same_thread": False},
            poolclass=NullPool,
        )
    return create_engine(
        url,
        poolclass=NullPool,
        pool_pre_ping=True,
        connect_args=_mysql_connect_args(use_ssl),
    )


def _ping_with_cold_start_retry(engine: Engine) -> None:
    """TiDB Starter may sleep when idle; retry once after a short delay on first transient error."""
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return
        except Exception as exc:
            last_exc = exc
            reason = classify_db_error(exc)
            if attempt == 0 and reason in ("timeout", "connection failed", "connection refused"):
                time.sleep(1.5)
                continue
            raise
    if last_exc:
        raise last_exc


def _ensure_database_exists(url: URL, use_ssl: bool, db_name: str | None) -> None:
    """Attempt CREATE DATABASE IF NOT EXISTS only when database is missing and user has privileges."""
    if not db_name or not _SAFE_DB_NAME_RE.match(db_name):
        return
    server_engine = _build_engine("mysql", url.set(database=None), use_ssl)
    try:
        _ping_with_cold_start_retry(server_engine)
        with server_engine.begin() as conn:
            conn.execute(text(f"CREATE DATABASE IF NOT EXISTS `{db_name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"))
    except Exception as exc:
        logger.warning("Database creation check skipped (%s).", classify_db_error(exc))
    finally:
        server_engine.dispose()


def _exec_optional_ddl(engine: Engine, statements: list[tuple[str, str]]) -> None:
    """Execute idempotent index/constraint extras safely; skip statements rejected by TiDB."""
    for label, sql in statements:
        try:
            with engine.begin() as conn:
                conn.execute(text(sql))
        except Exception as exc:
            msg = str(exc).lower()
            if "duplicate key name" in msg or "already exists" in msg or "duplicate column" in msg:
                continue
            logger.warning("Skipping optional DDL '%s': %s", label, exc.__class__.__name__)


def _apply_schema_extras(engine: Engine, mode: str) -> None:
    if mode == "sqlite-demo":
        _exec_optional_ddl(
            engine,
            [
                (
                    "uq_claims_pending",
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_claims_pending ON claims(found_item_id, claimant_id) WHERE status = 'pending'",
                ),
            ],
        )
        return

    # MySQL / TiDB idempotent extras from db/schema.sql
    extra_indexes = [
        ("idx_items_type_status_del", "CREATE INDEX idx_items_type_status_del ON items(type, status, is_deleted)"),
        ("idx_items_category", "CREATE INDEX idx_items_category ON items(category)"),
        ("idx_items_event_date", "CREATE INDEX idx_items_event_date ON items(event_date)"),
        ("idx_items_location", "CREATE INDEX idx_items_location ON items(location)"),
        ("idx_items_owner", "CREATE INDEX idx_items_owner ON items(owner_id)"),
        ("idx_notif_user_read_date", "CREATE INDEX idx_notif_user_read_date ON notifications(user_id, is_read, created_at)"),
        ("idx_audit_created", "CREATE INDEX idx_audit_created ON audit_logs(created_at)"),
        ("uq_matches_pair", "CREATE UNIQUE INDEX uq_matches_pair ON matches(lost_id, found_id)"),
        ("idx_claims_found_claimant_status", "CREATE INDEX idx_claims_found_claimant_status ON claims(found_item_id, claimant_id, status)"),
    ]
    _exec_optional_ddl(engine, extra_indexes)

    # Unique pending claim guard via MySQL virtual column (skipped cleanly if unsupported)
    _exec_optional_ddl(
        engine,
        [
            (
                "claims_pending_guard_col",
                "ALTER TABLE claims ADD COLUMN pending_guard TINYINT AS (IF(status = 'pending', 1, NULL)) VIRTUAL",
            ),
            (
                "uq_claims_pending",
                "CREATE UNIQUE INDEX uq_claims_pending ON claims(found_item_id, claimant_id, pending_guard)",
            ),
        ],
    )

    # Optional FULLTEXT search index (TiDB may reject depending on tier/version; app uses indexed LIKE search)
    _exec_optional_ddl(
        engine,
        [
            ("ftx_items_search", "CREATE FULLTEXT INDEX ftx_items_search ON items(name, description)"),
        ],
    )


def ensure_initialized() -> tuple[Engine, sessionmaker[Session], str]:
    """Lazily initialize the database engine, schema, indexes, and optional demo seed under a process lock."""
    global _engine, _SessionLocal, _initialized, _db_mode
    if _initialized and _engine is not None and _SessionLocal is not None:
        return _engine, _SessionLocal, _db_mode

    with _init_lock:
        if _initialized and _engine is not None and _SessionLocal is not None:
            return _engine, _SessionLocal, _db_mode

        mode, target_url, use_ssl, db_name = resolve_db_spec()
        eng = _build_engine(mode, target_url, use_ssl)

        if mode == "mysql":
            try:
                _ping_with_cold_start_retry(eng)
            except Exception as exc:
                if classify_db_error(exc) == "unknown database" and isinstance(target_url, URL) and db_name:
                    eng.dispose()
                    _ensure_database_exists(target_url, use_ssl, db_name)
                    eng = _build_engine(mode, target_url, use_ssl)
                    _ping_with_cold_start_retry(eng)
                else:
                    eng.dispose()
                    raise

        try:
            Base.metadata.create_all(bind=eng)
            _apply_schema_extras(eng, mode)

            session_factory = sessionmaker(bind=eng, autoflush=False, autocommit=False)
            from backend.seed import seed_demo_if_needed

            with session_factory() as db:
                seed_demo_if_needed(db)

            _engine = eng
            _SessionLocal = session_factory
            _db_mode = mode
            _initialized = True
            return _engine, _SessionLocal, _db_mode
        except Exception:
            eng.dispose()
            raise


def get_db():
    """FastAPI dependency yielding a DB session without silently falling back to SQLite if DB vars fail."""
    try:
        _, session_factory, _ = ensure_initialized()
    except Exception as exc:
        reason = classify_db_error(exc)
        raise HTTPException(
            status_code=503,
            detail={"error": {"code": "DB_UNAVAILABLE", "message": f"Database unavailable ({reason}).", "fields": {}}},
        ) from exc

    db = session_factory()
    try:
        yield db
    finally:
        db.close()


def get_db_health() -> dict:
    """Check DB readiness and return status ('mysql', 'sqlite-demo', or 'error') with zero secrets."""
    start = time.monotonic()
    try:
        eng, _, mode = ensure_initialized()
        with eng.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {
            "ok": True,
            "db": mode,
            "latency_ms": round((time.monotonic() - start) * 1000, 1),
        }
    except Exception as exc:
        return {
            "ok": False,
            "db": "error",
            "reason": classify_db_error(exc),
            "latency_ms": round((time.monotonic() - start) * 1000, 1),
        }


def reset_cached_state() -> None:
    """Dispose cached engine (primarily for testing or config reload)."""
    global _engine, _SessionLocal, _initialized, _db_mode
    with _init_lock:
        if _engine is not None:
            _engine.dispose()
        _engine = None
        _SessionLocal = None
        _initialized = False
        _db_mode = "sqlite-demo"
