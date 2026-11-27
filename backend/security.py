import json
import os
import re
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urlparse
import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session
from backend.config import settings
from backend.db import get_db
from backend.models import AuditLog, User

COOKIE_NAME = "findwell_session"
STOP_WORDS = {
    "a", "an", "the", "is", "in", "on", "at", "of", "for", "to", "with", "and", "or",
    "my", "lost", "found", "item", "near", "around", "by", "from", "it", "was", "this",
}

_RATE_BUCKETS: dict[str, list[float]] = defaultdict(list)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(12)).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def validate_password_policy(password: str) -> str | None:
    if not isinstance(password, str) or len(password) < 8:
        return "Password must be at least 8 characters long."
    if len(password) > 128:
        return "Password must be at most 128 characters."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"[0-9]", password):
        return "Password must include at least one letter and one number."
    return None


def sanitize_text(value: str | None, max_len: int = 2000) -> str:
    if not isinstance(value, str):
        return ""
    cleaned = re.sub(r"[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]", "", value).strip()
    return cleaned[:max_len]


def escape_csv(value: object) -> str:
    text = "" if value is None else str(value)
    if re.match(r"^[=+\-@\t\r]", text):
        text = f"'{text}"
    return f'"{text.replace(chr(34), chr(34) * 2)}"'


def sign_jwt(user_id: int, role: str, minutes: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "role": role, "iat": now, "exp": now + timedelta(minutes=minutes)}
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def decode_jwt(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None


def is_https_request(request: Request | None) -> bool:
    if request is None:
        return bool(settings.cookie_secure)
    xf_proto = request.headers.get("x-forwarded-proto", "")
    if xf_proto and xf_proto.split(",")[0].strip().lower() == "https":
        return True
    if request.url.scheme == "https":
        return True
    origin = request.headers.get("origin", "")
    if origin.startswith("https://"):
        return True
    referer = request.headers.get("referer", "")
    if referer.startswith("https://"):
        return True
    return False


def set_session_cookie(response: Response, token: str, minutes: int, request: Request | None = None) -> None:
    https = is_https_request(request)
    parts = [
        f"{COOKIE_NAME}={quote(token, safe='')}",
        "Path=/",
        "HttpOnly",
        f"Max-Age={minutes * 60}",
    ]
    if https:
        parts.extend(["Secure", "SameSite=None", "Partitioned"])
    else:
        parts.append("SameSite=Lax")
    response.headers.append("Set-Cookie", "; ".join(parts))


def clear_session_cookie(response: Response, request: Request | None = None) -> None:
    https = is_https_request(request)
    parts = [f"{COOKIE_NAME}=", "Path=/", "HttpOnly", "Max-Age=0"]
    if https:
        parts.extend(["Secure", "SameSite=None", "Partitioned"])
    else:
        parts.append("SameSite=Lax")
    response.headers.append("Set-Cookie", "; ".join(parts))


def get_client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()[:64]
    return ((request.client.host if request.client else None) or "unknown")[:64]


def check_rate_limit(request: Request, bucket: str, max_requests: int, window_seconds: int) -> None:
    ip = get_client_ip(request)
    key = f"{bucket}:{ip}"
    now = time.monotonic()
    entries = [ts for ts in _RATE_BUCKETS[key] if now - ts < window_seconds]
    if len(entries) >= max_requests:
        _RATE_BUCKETS[key] = entries
        raise HTTPException(
            status_code=429,
            detail={"error": {"code": "RATE_LIMITED", "message": "Too many requests. Please wait a moment and try again.", "fields": {}}},
        )
    entries.append(now)
    _RATE_BUCKETS[key] = entries


def verify_csrf_request(request: Request) -> None:
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    ct = (request.headers.get("content-type") or "").lower()
    xrw = request.headers.get("x-requested-with", "")
    if "application/json" not in ct and xrw != "fetch":
        raise HTTPException(
            status_code=403,
            detail={"error": {"code": "CSRF_BLOCKED", "message": "Missing required request header.", "fields": {}}},
        )

    origin = request.headers.get("origin")
    if not origin:
        return

    allowed_hosts: set[str] = set()
    xf_host = request.headers.get("x-forwarded-host", "")
    for h in xf_host.split(","):
        if h.strip():
            allowed_hosts.add(h.strip())
    host_header = (request.headers.get("host") or "").strip()
    if host_header:
        allowed_hosts.add(host_header)
    app_url = (os.getenv("APP_URL") or "").strip()
    if app_url and "MY_APP_URL" not in app_url:
        try:
            parsed_app = urlparse(app_url)
            if parsed_app.netloc:
                allowed_hosts.add(parsed_app.netloc)
        except Exception:
            pass

    if allowed_hosts:
        try:
            origin_host = urlparse(origin).netloc
        except Exception as exc:
            raise HTTPException(
                status_code=403,
                detail={"error": {"code": "INVALID_ORIGIN", "message": "Invalid Origin header.", "fields": {}}},
            ) from exc
        is_loopback = bool(re.match(r"^(127\.0\.0\.1|localhost|0\.0\.0\.0)(:\d+)?$", host_header, re.I))
        is_hosted_preview = bool(re.search(r"\.(run\.app|vercel\.app)$", origin_host, re.I))
        if origin_host not in allowed_hosts and not (is_loopback and is_hosted_preview and xrw == "fetch"):
            raise HTTPException(
                status_code=403,
                detail={"error": {"code": "ORIGIN_MISMATCH", "message": "Cross-origin request rejected.", "fields": {}}},
            )


def validate_image_magic_bytes(data: bytes) -> str | None:
    if len(data) < 12:
        return None
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:4] == b"\x89PNG":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def get_optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:].strip()
    if not token:
        return None
    claims = decode_jwt(token)
    if not claims:
        return None
    sub = claims.get("sub")
    try:
        user_id = int(sub) if sub is not None else None
    except (TypeError, ValueError):
        return None
    if user_id is None:
        return None
    user = db.get(User, user_id)
    if not user or not user.is_active:
        return None
    return user


def require_user(user: User | None = Depends(get_optional_user)) -> User:
    if not user:
        raise HTTPException(status_code=401, detail={"error": {"code": "UNAUTHORIZED", "message": "Authentication required.", "fields": {}}})
    return user


def require_roles(*roles: str):
    def _dep(user: User = Depends(require_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail={"error": {"code": "FORBIDDEN", "message": "Insufficient permissions.", "fields": {}}})
        return user
    return _dep


def log_audit(db: Session, actor: User | None, action: str, entity: str, entity_id: int | None, meta: dict | None = None, ip: str = "unknown") -> None:
    db.add(
        AuditLog(
            actor_id=actor.id if actor else None,
            actor_role=actor.role if actor else "anonymous",
            action=action,
            entity=entity,
            entity_id=entity_id,
            meta=json.dumps(meta or {}),
            ip=ip,
        )
    )
