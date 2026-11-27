import json
import os
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from fastapi import APIRouter, Depends, FastAPI, File, Header, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import case, delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased
from backend.config import env_str, settings
from backend.db import get_db, get_db_health, is_db_configured
from backend.matching import get_matching_config, run_matching_for_item
from backend.models import AuditLog, Claim, Flag, Item, ItemImage, Match, Notification, Setting, User
from backend.security import (
    clear_session_cookie,
    check_rate_limit,
    escape_csv,
    get_client_ip,
    get_optional_user,
    hash_password,
    is_https_request,
    log_audit,
    require_roles,
    require_user,
    sanitize_text,
    set_session_cookie,
    sign_jwt,
    validate_image_magic_bytes,
    validate_password_policy,
    verify_csrf_request,
    verify_password,
)
from backend.seed import seed_demo_if_needed

VALID_CATEGORIES = {"Electronics", "Documents", "Accessories", "Others"}
VALID_TYPES = {"lost", "found"}
VALID_ROLES = {"user", "security", "admin"}
MAX_IMAGE_BYTES = 1024 * 1024

app = FastAPI(title=f"{settings.brand_name} Lost and Found API", docs_url="/api/docs", openapi_url="/api/openapi.json")


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
    if is_https_request(request):
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


api = APIRouter(prefix="/api", dependencies=[Depends(verify_csrf_request)])


def _err(status: int, code: str, message: str, fields: dict[str, str] | None = None) -> HTTPException:
    return HTTPException(status_code=status, detail={"error": {"code": code, "message": message, "fields": fields or {}}})


def _user_dict(u: User, include_login: bool = False) -> dict:
    data = {
        "id": u.id,
        "name": u.name,
        "email": u.email,
        "role": u.role,
        "phone": u.phone,
        "department": u.department,
        "is_active": int(bool(u.is_active)),
        "created_at": u.created_at.isoformat() if u.created_at else None,
    }
    if include_login:
        data["last_login_at"] = u.last_login_at.isoformat() if u.last_login_at else None
    return data


def _item_dict(it: Item, has_image: bool = False, owner_name: str | None = None, pending_claims: int | None = None, include_hidden: bool = False) -> dict:
    data = {
        "id": it.id,
        "type": it.type,
        "name": it.name,
        "category": it.category,
        "description": it.description,
        "event_date": str(it.event_date),
        "location": it.location,
        "status": it.status,
        "owner_id": it.owner_id,
        "is_deleted": int(bool(it.is_deleted)),
        "moderation_state": it.moderation_state,
        "has_image": int(bool(has_image)),
        "created_at": it.created_at.isoformat() if it.created_at else None,
        "updated_at": it.updated_at.isoformat() if it.updated_at else None,
    }
    if owner_name is not None:
        data["owner_name"] = owner_name
    if pending_claims is not None:
        data["pending_claims"] = int(pending_claims)
    if include_hidden:
        data["hidden_details"] = it.hidden_details
    return data


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str
    phone: str | None = None
    department: str | None = None


class LoginIn(BaseModel):
    email: EmailStr
    password: str
    remember_me: bool = False


class ProfileUpdateIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str | None = None
    department: str | None = None


class ChangePasswordIn(BaseModel):
    current_password: str = ""
    new_password: str = ""


class ItemIn(BaseModel):
    type: str = Field(pattern="^(lost|found)$")
    name: str = Field(min_length=2, max_length=120)
    category: str = Field(pattern="^(Electronics|Documents|Accessories|Others)$")
    description: str = Field(min_length=5, max_length=2000)
    event_date: date
    location: str = Field(min_length=2, max_length=160)
    hidden_details: str | None = None
    idempotency_key: str | None = None


class ItemPatchIn(BaseModel):
    name: str | None = None
    category: str | None = None
    description: str | None = None
    event_date: date | None = None
    location: str | None = None
    hidden_details: str | None = None


class FlagIn(BaseModel):
    reason: str = ""


class ClaimIn(BaseModel):
    found_item_id: int
    identifying_info: str = Field(min_length=20, max_length=2000)
    lost_item_id: int | None = None


class DecisionIn(BaseModel):
    decision_note: str = Field(default="", max_length=1000)


class HandoverIn(BaseModel):
    handover_name: str = Field(min_length=2, max_length=120)
    id_checked: bool = False
    handover_note: str | None = None


class AdminUserCreateIn(BaseModel):
    name: str = ""
    email: str = ""
    role: str = ""
    department: str | None = None
    password: str = ""


class AdminUserPatchIn(BaseModel):
    role: str | None = None
    is_active: bool | None = None


class ModerateIn(BaseModel):
    action: str = ""


class ResolveFlagIn(BaseModel):
    resolution: str = ""


@api.get("/health")
def health():
    status = get_db_health()
    payload = {
        "ok": status["ok"],
        "db": status["db"],
        "brand": settings.brand_name,
        "version": "1.0.0",
        "latency_ms": status["latency_ms"],
    }
    if "reason" in status:
        payload["reason"] = status["reason"]
    if not status["ok"]:
        return JSONResponse(status_code=503, content=payload)
    return payload


@api.get("/docs-summary")
def docs_summary():
    return {
        "service": f"{settings.brand_name} Lost and Found API v1.0",
        "docs": "/api/docs",
    }


@api.post("/auth/register", status_code=201)
def register(payload: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    check_rate_limit(request, "auth", 20, 60)
    name = sanitize_text(payload.name, 120)
    if len(name) < 2:
        raise _err(422, "VALIDATION_ERROR", "Enter your full name (at least 2 characters).", {"name": "Enter your full name (at least 2 characters)."})
    err = validate_password_policy(payload.password)
    if err:
        raise _err(422, "VALIDATION_ERROR", err, {"password": err})
    email = payload.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise _err(409, "DUPLICATE_EMAIL", "An account with this email already exists.", {"email": "This email address is already registered."})
    phone = sanitize_text(payload.phone, 30) or None
    department = sanitize_text(payload.department, 120) or None
    u = User(name=name, email=email, password_hash=hash_password(payload.password), role="user", phone=phone, department=department)
    db.add(u)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise _err(409, "DUPLICATE_EMAIL", "An account with this email already exists.", {"email": "This email address is already registered."})
    log_audit(db, u, "AUTH_REGISTER", "user", u.id, {"email": email}, get_client_ip(request))
    db.commit()
    db.refresh(u)
    token = sign_jwt(u.id, u.role, settings.jwt_expire_minutes)
    set_session_cookie(response, token, settings.jwt_expire_minutes, request)
    return {"user": _user_dict(u), "token": token}


@api.post("/auth/login")
def login(payload: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    check_rate_limit(request, "login", 25, 60)
    email = payload.email.strip().lower()
    ip = get_client_ip(request)
    u = db.scalar(select(User).where(User.email == email))
    if not u:
        log_audit(db, None, "AUTH_LOGIN_FAILED", "user", None, {"email": email, "reason": "unknown_email"}, ip)
        db.commit()
        raise _err(401, "INVALID_CREDENTIALS", "Invalid email or password.")
    if not u.is_active:
        log_audit(db, u, "AUTH_LOGIN_DISABLED", "user", u.id, {"email": email}, ip)
        db.commit()
        raise _err(403, "ACCOUNT_DISABLED", "This account has been deactivated by an administrator.")
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if u.locked_until and u.locked_until > now_utc:
        raise _err(423, "ACCOUNT_LOCKED", "Too many failed attempts. Please wait a few minutes before trying again.")
    if not verify_password(payload.password, u.password_hash):
        next_fails = (u.failed_logins or 0) + 1
        u.failed_logins = next_fails
        if next_fails >= settings.login_max_fails:
            u.locked_until = now_utc + timedelta(minutes=settings.login_lock_minutes)
            log_audit(db, u, "AUTH_LOCKOUT", "user", u.id, {"fails": next_fails}, ip)
        else:
            log_audit(db, u, "AUTH_LOGIN_FAILED", "user", u.id, {"fails": next_fails}, ip)
        db.commit()
        raise _err(401, "INVALID_CREDENTIALS", "Invalid email or password.")

    u.failed_logins = 0
    u.locked_until = None
    u.last_login_at = now_utc
    mins = 60 * 24 * 7 if payload.remember_me else settings.jwt_expire_minutes
    token = sign_jwt(u.id, u.role, mins)
    set_session_cookie(response, token, mins, request)
    db.commit()
    return {"user": _user_dict(u, include_login=True), "token": token}


@api.post("/auth/logout")
def logout(request: Request, response: Response):
    clear_session_cookie(response, request)
    return {"ok": True}


@api.get("/auth/me")
def me(user: User | None = Depends(get_optional_user)):
    if not user:
        return {"authenticated": False, "user": None}
    return {"authenticated": True, "user": _user_dict(user, include_login=True)}


@api.patch("/auth/profile")
def update_profile(payload: ProfileUpdateIn, user: User = Depends(require_user), db: Session = Depends(get_db)):
    name = sanitize_text(payload.name, 120)
    if len(name) < 2:
        raise _err(422, "VALIDATION_ERROR", "Name must be at least 2 characters.", {"name": "Name must be at least 2 characters."})
    user.name = name
    user.phone = sanitize_text(payload.phone, 30) or None
    user.department = sanitize_text(payload.department, 120) or None
    db.commit()
    db.refresh(user)
    return {"user": _user_dict(user, include_login=True)}


@api.post("/auth/change-password")
def change_password(payload: ChangePasswordIn, request: Request, user: User = Depends(require_user), db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.password_hash):
        raise _err(422, "WRONG_PASSWORD", "Current password is incorrect.", {"current_password": "Incorrect current password."})
    err = validate_password_policy(payload.new_password)
    if err:
        raise _err(422, "VALIDATION_ERROR", err, {"new_password": err})
    user.password_hash = hash_password(payload.new_password)
    log_audit(db, user, "AUTH_PASSWORD_CHANGED", "user", user.id, {}, get_client_ip(request))
    db.commit()
    return {"ok": True}


@api.post("/items", status_code=201)
def create_item(
    payload: ItemIn,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    idempotency_key: str | None = Header(default=None),
):
    check_rate_limit(request, "create_item", 30, 60)
    if payload.event_date > date.today():
        raise _err(422, "VALIDATION_ERROR", "Date cannot be in the future.", {"event_date": "Invalid date."})

    idemp = sanitize_text(idempotency_key or payload.idempotency_key, 128) or None
    if idemp:
        existing = db.scalar(select(Item).where(Item.idempotency_key == idemp))
        if existing:
            return JSONResponse(status_code=200, content={"item": _item_dict(existing), "matches": [], "deduplicated": True})

    it = Item(
        type=payload.type,
        name=sanitize_text(payload.name, 120),
        category=payload.category,
        description=sanitize_text(payload.description, 2000),
        event_date=payload.event_date,
        location=sanitize_text(payload.location, 160),
        owner_id=user.id,
        hidden_details=sanitize_text(payload.hidden_details, 1000) or None if payload.type == "found" else None,
        idempotency_key=idemp,
    )
    db.add(it)
    db.flush()
    run_matching_for_item(db, it)
    db.commit()
    db.refresh(it)

    match_list: list[dict] = []
    if it.type == "lost":
        rows = db.execute(
            select(Match, Item)
            .join(Item, Item.id == Match.found_id)
            .where(
                Match.lost_id == it.id,
                Match.status == "suggested",
                Item.is_deleted == False,
                Item.moderation_state != "removed",
            )
            .order_by(Match.score.desc())
        ).all()
        for m, found_it in rows:
            match_list.append(
                {
                    "id": m.id,
                    "score": m.score,
                    "reasons": json.loads(m.reasons or "[]"),
                    "status": m.status,
                    "found_id": found_it.id,
                    "found_name": found_it.name,
                    "found_location": found_it.location,
                    "found_date": str(found_it.event_date),
                    "category": found_it.category,
                }
            )

    return {"item": _item_dict(it, include_hidden=True), "matches": match_list}


@api.get("/items/mine")
def my_items(type: str = "", user: User = Depends(require_user), db: Session = Depends(get_db)):
    stmt = select(Item).where(Item.owner_id == user.id, Item.is_deleted == False)
    if type in VALID_TYPES:
        stmt = stmt.where(Item.type == type)
    rows = db.scalars(stmt.order_by(Item.created_at.desc(), Item.id.desc())).all()
    if not rows:
        return {"items": []}

    item_ids = [r.id for r in rows]
    img_ids = set(db.scalars(select(ItemImage.item_id).where(ItemImage.item_id.in_(item_ids))).all())
    match_counts = dict(
        db.execute(
            select(Match.lost_id, func.count(Match.id))
            .where(Match.lost_id.in_(item_ids), Match.status == "suggested")
            .group_by(Match.lost_id)
        ).all()
    )
    return {
        "items": [
            {
                **_item_dict(r, has_image=(r.id in img_ids)),
                "match_count": int(match_counts.get(r.id, 0)),
            }
            for r in rows
        ]
    }


@api.get("/items/{item_id}")
def get_item(item_id: int, user: User | None = Depends(get_optional_user), db: Session = Depends(get_db)):
    it = db.get(Item, item_id)
    if not it or it.is_deleted or (it.moderation_state == "removed" and (not user or user.role == "user")):
        raise _err(404, "NOT_FOUND", "Item not found.")

    owner = db.get(User, it.owner_id)
    has_image = bool(db.scalar(select(ItemImage.id).where(ItemImage.item_id == it.id)))
    pending_claims = db.scalar(select(func.count(Claim.id)).where(Claim.found_item_id == it.id, Claim.status == "pending")) or 0
    can_view_hidden = bool(user and (user.role in ("security", "admin") or user.id == it.owner_id))

    sim_rows = db.scalars(
        select(Item)
        .where(
            Item.category == it.category,
            Item.id != it.id,
            Item.is_deleted == False,
            Item.moderation_state != "removed",
            Item.status.in_(["active", "matched"]),
        )
        .order_by(Item.created_at.desc())
        .limit(4)
    ).all()
    sim_ids = [s.id for s in sim_rows]
    sim_imgs = set(db.scalars(select(ItemImage.item_id).where(ItemImage.item_id.in_(sim_ids))).all()) if sim_ids else set()

    return {
        "item": _item_dict(
            it,
            has_image=has_image,
            owner_name=owner.name if owner else "Campus Member",
            pending_claims=pending_claims,
            include_hidden=can_view_hidden,
        ),
        "similar": [
            {
                "id": s.id,
                "type": s.type,
                "name": s.name,
                "category": s.category,
                "location": s.location,
                "event_date": str(s.event_date),
                "status": s.status,
                "has_image": int(s.id in sim_imgs),
            }
            for s in sim_rows
        ],
    }


@api.patch("/items/{item_id}")
def patch_item(item_id: int, payload: ItemPatchIn, user: User = Depends(require_user), db: Session = Depends(get_db)):
    it = db.scalar(select(Item).where(Item.id == item_id, Item.is_deleted == False))
    if not it:
        raise _err(404, "NOT_FOUND", "Item not found.")
    is_admin = user.role == "admin"
    if it.owner_id != user.id and not is_admin:
        raise _err(403, "FORBIDDEN", "You can only edit your own reports.")
    if not is_admin and it.status not in ("active", "matched"):
        raise _err(409, "NOT_EDITABLE", "Only active reports can be edited.")

    name = sanitize_text(payload.name, 120) if payload.name is not None else it.name
    category = sanitize_text(payload.category, 40) if payload.category is not None else it.category
    description = sanitize_text(payload.description, 2000) if payload.description is not None else it.description
    event_date = payload.event_date if payload.event_date is not None else it.event_date
    location = sanitize_text(payload.location, 160) if payload.location is not None else it.location

    fields: dict[str, str] = {}
    if len(name) < 2:
        fields["name"] = "Item name must be at least 2 characters."
    if category not in VALID_CATEGORIES:
        fields["category"] = "Select a valid category."
    if len(description) < 5:
        fields["description"] = "Description must be at least 5 characters."
    if event_date > date.today():
        fields["event_date"] = "Provide a valid date (not in the future)."
    if len(location) < 2:
        fields["location"] = "Location is required."
    if fields:
        raise _err(422, "VALIDATION_ERROR", "Please fix the highlighted fields.", fields)

    it.name = name
    it.category = category
    it.description = description
    it.event_date = event_date
    it.location = location
    if it.type == "found" and payload.hidden_details is not None:
        it.hidden_details = sanitize_text(payload.hidden_details, 1000) or None

    run_matching_for_item(db, it)
    db.commit()
    db.refresh(it)
    return {"item": _item_dict(it, include_hidden=True)}


@api.delete("/items/{item_id}")
def delete_item(item_id: int, request: Request, user: User = Depends(require_user), db: Session = Depends(get_db)):
    it = db.scalar(select(Item).where(Item.id == item_id, Item.is_deleted == False))
    if not it:
        raise _err(404, "NOT_FOUND", "Item not found.")
    is_admin = user.role == "admin"
    if it.owner_id != user.id and not is_admin:
        raise _err(403, "FORBIDDEN", "You can only delete your own reports.")
    if not is_admin and it.status not in ("active", "matched"):
        raise _err(409, "NOT_DELETABLE", "Only active reports can be deleted.")

    it.is_deleted = True
    it.status = "closed"
    log_audit(db, user, "ITEM_DELETED", "item", item_id, {}, get_client_ip(request))
    db.commit()
    return {"ok": True}


@api.post("/items/{item_id}/image")
async def upload_item_image(
    item_id: int,
    file: UploadFile | None = File(default=None),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    it = db.scalar(select(Item).where(Item.id == item_id, Item.is_deleted == False))
    if not it:
        raise _err(404, "NOT_FOUND", "Item not found.")
    if it.owner_id != user.id and user.role != "admin":
        raise _err(403, "FORBIDDEN", "You cannot modify this report.")
    if file is None:
        raise _err(422, "MISSING_FILE", "Please attach an image file.")

    raw = await file.read(MAX_IMAGE_BYTES + 1)
    if len(raw) > MAX_IMAGE_BYTES:
        raise _err(413, "FILE_TOO_LARGE", "Image must be 1 MB or smaller.")
    mime = validate_image_magic_bytes(raw)
    if not mime:
        raise _err(422, "INVALID_IMAGE", "Only JPEG, PNG, or WebP images are supported.")

    existing = db.scalar(select(ItemImage).where(ItemImage.item_id == it.id))
    if existing:
        existing.mime = mime
        existing.bytes = raw
    else:
        db.add(ItemImage(item_id=it.id, mime=mime, bytes=raw, width=0, height=0))
    db.commit()
    return {"ok": True, "mime": mime, "size": len(raw)}


@api.get("/items/{item_id}/image")
def get_item_image(item_id: int, db: Session = Depends(get_db)):
    row = db.execute(
        select(ItemImage)
        .join(Item, Item.id == ItemImage.item_id)
        .where(ItemImage.item_id == item_id, Item.is_deleted == False, Item.moderation_state != "removed")
    ).scalar_one_or_none()
    if not row:
        return Response(status_code=404)
    return Response(content=row.bytes, media_type=row.mime, headers={"Cache-Control": "public, max-age=3600"})


@api.post("/items/{item_id}/flag", status_code=201)
def flag_item(item_id: int, payload: FlagIn, request: Request, user: User = Depends(require_user), db: Session = Depends(get_db)):
    reason = sanitize_text(payload.reason, 500)
    if len(reason) < 5:
        raise _err(422, "VALIDATION_ERROR", "Please provide a reason (at least 5 characters).", {"reason": "Please describe why you are reporting this listing."})
    it = db.scalar(select(Item).where(Item.id == item_id, Item.is_deleted == False))
    if not it:
        raise _err(404, "NOT_FOUND", "Item not found.")

    db.add(Flag(item_id=it.id, reporter_id=user.id, reason=reason))
    if it.moderation_state == "ok":
        it.moderation_state = "flagged"
    log_audit(db, user, "ITEM_FLAGGED", "item", it.id, {"reason": reason}, get_client_ip(request))
    db.commit()
    return {"ok": True}


@api.get("/search")
def search_items(
    q: str = "",
    type: str = "",
    category: str = "",
    location: str = "",
    date_from: str = "",
    date_to: str = "",
    status: str = "",
    sort: str = "newest",
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=24),
    db: Session = Depends(get_db),
):
    stmt = select(Item, User.name).join(User, User.id == Item.owner_id).where(
        Item.is_deleted == False,
        Item.moderation_state != "removed",
        Item.status != "removed",
    )
    if type in VALID_TYPES:
        stmt = stmt.where(Item.type == type)
    if category in VALID_CATEGORIES:
        stmt = stmt.where(Item.category == category)
    loc_clean = sanitize_text(location, 120).lower()
    if loc_clean:
        stmt = stmt.where(func.lower(Item.location).like(f"%{loc_clean}%"))
    if date_from and re.match(r"^\d{4}-\d{2}-\d{2}$", date_from):
        try:
            stmt = stmt.where(Item.event_date >= date.fromisoformat(date_from))
        except ValueError:
            pass
    if date_to and re.match(r"^\d{4}-\d{2}-\d{2}$", date_to):
        try:
            stmt = stmt.where(Item.event_date <= date.fromisoformat(date_to))
        except ValueError:
            pass
    if status and status != "all":
        if status == "active":
            stmt = stmt.where(Item.status.in_(["active", "matched"]))
        elif status in ("matched", "claimed", "returned"):
            stmt = stmt.where(Item.status == status)
    elif not status:
        stmt = stmt.where(Item.status.in_(["active", "matched", "claimed", "returned"]))

    q_clean = sanitize_text(q, 120)
    if q_clean:
        tokens = [t for t in q_clean.lower().split() if len(t) >= 2][:6]
        if tokens:
            for tok in tokens:
                like = f"%{tok}%"
                stmt = stmt.where(or_(Item.name.ilike(like), Item.description.ilike(like), Item.location.ilike(like)))
        else:
            like = f"%{q_clean.lower()}%"
            stmt = stmt.where(or_(Item.name.ilike(like), Item.description.ilike(like)))

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    ordered = (
        stmt.order_by(Item.event_date.asc(), Item.id.asc())
        if sort == "oldest"
        else stmt.order_by(Item.event_date.desc(), Item.id.desc())
    )
    rows = db.execute(ordered.offset((page - 1) * page_size).limit(page_size)).all()

    item_ids = [r.id for r, _ in rows]
    img_ids = set(db.scalars(select(ItemImage.item_id).where(ItemImage.item_id.in_(item_ids))).all()) if item_ids else set()
    pending_counts = (
        dict(
            db.execute(
                select(Claim.found_item_id, func.count(Claim.id))
                .where(Claim.found_item_id.in_(item_ids), Claim.status == "pending")
                .group_by(Claim.found_item_id)
            ).all()
        )
        if item_ids
        else {}
    )

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": r.id,
                "type": r.type,
                "name": r.name,
                "category": r.category,
                "description": r.description,
                "event_date": str(r.event_date),
                "location": r.location,
                "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "owner_name": owner_name,
                "has_image": int(r.id in img_ids),
                "pending_claims": int(pending_counts.get(r.id, 0)),
            }
            for r, owner_name in rows
        ],
        "suggestions": (
            {
                "locations": ["Library", "Cafeteria", "Block A", "Block B", "Auditorium", "Sports Ground"],
                "categories": ["Electronics", "Documents", "Accessories", "Others"],
            }
            if total == 0
            else None
        ),
    }


@api.get("/items/{item_id}/matches")
def item_matches(item_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    it = db.scalar(select(Item).where(Item.id == item_id, Item.is_deleted == False))
    if not it:
        raise _err(404, "NOT_FOUND", "Item not found.")
    is_staff = user.role in ("security", "admin")
    if it.owner_id != user.id and not is_staff:
        raise _err(403, "FORBIDDEN", "Only the report owner or authorized staff can view match suggestions.")

    if it.type == "lost":
        rows = db.execute(
            select(Match, Item)
            .join(Item, Item.id == Match.found_id)
            .where(Match.lost_id == it.id, Match.status != "dismissed", Item.is_deleted == False, Item.moderation_state != "removed")
            .order_by(Match.score.desc())
        ).all()
    else:
        rows = db.execute(
            select(Match, Item)
            .join(Item, Item.id == Match.lost_id)
            .where(Match.found_id == it.id, Match.status != "dismissed", Item.is_deleted == False, Item.moderation_state != "removed")
            .order_by(Match.score.desc())
        ).all()

    other_ids = [o.id for _, o in rows]
    img_ids = set(db.scalars(select(ItemImage.item_id).where(ItemImage.item_id.in_(other_ids))).all()) if other_ids else set()

    return {
        "note": "These are rule-based possible matches. Ownership is verified by authorized campus staff before handover.",
        "matches": [
            {
                "id": m.id,
                "lost_id": m.lost_id,
                "found_id": m.found_id,
                "score": m.score,
                "reasons": json.loads(m.reasons or "[]"),
                "status": m.status,
                "created_at": m.created_at.isoformat() if m.created_at else None,
                "match_item_id": o.id,
                "match_type": o.type,
                "match_name": o.name,
                "match_category": o.category,
                "match_location": o.location,
                "match_date": str(o.event_date),
                "match_status": o.status,
                "has_image": int(o.id in img_ids),
            }
            for m, o in rows
        ],
    }


@api.post("/matches/{match_id}/dismiss")
def dismiss_match(match_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    row = db.execute(
        select(Match, Item).join(Item, Item.id == Match.lost_id).where(Match.id == match_id)
    ).first()
    if not row:
        raise _err(404, "NOT_FOUND", "Match not found.")
    m, lost_item = row
    if lost_item.owner_id != user.id and user.role == "user":
        raise _err(403, "FORBIDDEN", "Not allowed to dismiss this suggestion.")
    m.status = "dismissed"
    db.commit()
    return {"ok": True}


@api.post("/claims", status_code=201)
def create_claim(payload: ClaimIn, request: Request, user: User = Depends(require_user), db: Session = Depends(get_db)):
    check_rate_limit(request, "claims", 15, 60)
    identifying_info = sanitize_text(payload.identifying_info, 2000)
    if len(identifying_info) < 20:
        raise _err(
            422,
            "VALIDATION_ERROR",
            "Please provide sufficient identifying information.",
            {"identifying_info": "Provide specific identifying details (at least 20 characters) for staff verification."},
        )

    found = db.scalar(select(Item).where(Item.id == payload.found_item_id, Item.is_deleted == False, Item.moderation_state != "removed"))
    if not found or found.type != "found":
        raise _err(404, "NOT_FOUND", "Found item not available.")
    if found.status not in ("active", "matched"):
        raise _err(409, "NOT_CLAIMABLE", "This item is no longer open for claims.")
    if found.owner_id == user.id:
        raise _err(400, "SELF_CLAIM", "You cannot submit a claim on an item you reported as found.")

    existing_pending = db.scalar(
        select(Claim).where(
            Claim.found_item_id == found.id,
            Claim.claimant_id == user.id,
            Claim.status == "pending",
        )
    )
    if existing_pending:
        raise _err(409, "DUPLICATE_CLAIM", "You already have a pending claim for this item.")

    c = Claim(
        found_item_id=found.id,
        claimant_id=user.id,
        lost_item_id=payload.lost_item_id,
        identifying_info=identifying_info,
    )
    db.add(c)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise _err(409, "DUPLICATE_CLAIM", "You already have a pending claim for this item.")

    staff_users = db.scalars(select(User).where(User.role.in_(["security", "admin"]), User.is_active == True)).all()
    for st in staff_users:
        db.add(
            Notification(
                user_id=st.id,
                type="claim_submitted",
                title=f'New claim on "{found.name}"',
                body=f"{user.name} submitted identifying details for review.",
                link="/app#/staff/claims",
            )
        )
    log_audit(db, user, "CLAIM_SUBMITTED", "claim", c.id, {"found_item_id": found.id}, get_client_ip(request))
    db.commit()
    db.refresh(c)
    return {
        "claim": {
            "id": c.id,
            "found_item_id": c.found_item_id,
            "claimant_id": c.claimant_id,
            "lost_item_id": c.lost_item_id,
            "identifying_info": c.identifying_info,
            "status": c.status,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
    }


@api.get("/claims/mine")
def my_claims(user: User = Depends(require_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Claim, Item)
        .join(Item, Item.id == Claim.found_item_id)
        .where(Claim.claimant_id == user.id)
        .order_by(Claim.created_at.desc(), Claim.id.desc())
    ).all()
    return {
        "claims": [
            {
                "id": c.id,
                "found_item_id": c.found_item_id,
                "claimant_id": c.claimant_id,
                "lost_item_id": c.lost_item_id,
                "status": c.status,
                "identifying_info": c.identifying_info,
                "decision_note": c.decision_note,
                "handover_name": c.handover_name,
                "handover_note": c.handover_note,
                "id_checked": int(bool(c.id_checked)),
                "returned_at": c.returned_at.isoformat() if c.returned_at else None,
                "created_at": c.created_at.isoformat() if c.created_at else None,
                "item_name": it.name,
                "item_category": it.category,
                "item_location": it.location,
                "item_date": str(it.event_date),
                "item_status": it.status,
            }
            for c, it in rows
        ]
    }


@api.get("/claims/{claim_id}")
def get_claim(claim_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    row = db.execute(
        select(Claim, Item, User)
        .join(Item, Item.id == Claim.found_item_id)
        .join(User, User.id == Claim.claimant_id)
        .where(Claim.id == claim_id)
    ).first()
    if not row:
        raise _err(404, "NOT_FOUND", "Claim not found.")
    c, it, claimant = row
    is_staff = user.role in ("security", "admin")
    if c.claimant_id != user.id and not is_staff:
        raise _err(403, "FORBIDDEN", "Claim details are private.")
    claim_data = {
        "id": c.id,
        "found_item_id": c.found_item_id,
        "claimant_id": c.claimant_id,
        "lost_item_id": c.lost_item_id,
        "identifying_info": c.identifying_info,
        "status": c.status,
        "decision_note": c.decision_note,
        "handover_name": c.handover_name,
        "handover_note": c.handover_note,
        "id_checked": int(bool(c.id_checked)),
        "returned_at": c.returned_at.isoformat() if c.returned_at else None,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "item_name": it.name,
        "item_category": it.category,
        "item_location": it.location,
        "item_description": it.description,
        "claimant_name": claimant.name,
        "claimant_email": claimant.email,
    }
    if is_staff:
        claim_data["item_hidden_details"] = it.hidden_details
    return {"claim": claim_data}


@api.post("/claims/{claim_id}/cancel")
def cancel_claim(claim_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    c = db.get(Claim, claim_id)
    if not c:
        raise _err(404, "NOT_FOUND", "Claim not found.")
    if c.claimant_id != user.id:
        raise _err(403, "FORBIDDEN", "You can only cancel your own claim.")
    if c.status != "pending":
        raise _err(409, "INVALID_STATUS", "Only pending claims can be cancelled.")
    c.status = "cancelled"
    db.commit()
    return {"ok": True}


@api.get("/staff/claims")
def staff_claims(status: str = "", _staff: User = Depends(require_roles("security", "admin")), db: Session = Depends(get_db)):
    Claimant = aliased(User)
    Finder = aliased(User)
    stmt = (
        select(Claim, Item, Claimant, Finder)
        .join(Item, Item.id == Claim.found_item_id)
        .join(Claimant, Claimant.id == Claim.claimant_id)
        .join(Finder, Finder.id == Item.owner_id)
    )
    if status in ("pending", "approved", "rejected", "returned", "cancelled"):
        stmt = stmt.where(Claim.status == status)
    status_order = case((Claim.status == "pending", 0), (Claim.status == "approved", 1), else_=2)
    rows = db.execute(stmt.order_by(status_order, Claim.created_at.desc()).limit(100)).all()
    return {
        "claims": [
            {
                "id": c.id,
                "found_item_id": c.found_item_id,
                "claimant_id": c.claimant_id,
                "lost_item_id": c.lost_item_id,
                "status": c.status,
                "identifying_info": c.identifying_info,
                "decision_note": c.decision_note,
                "handover_name": c.handover_name,
                "handover_note": c.handover_note,
                "id_checked": int(bool(c.id_checked)),
                "returned_at": c.returned_at.isoformat() if c.returned_at else None,
                "created_at": c.created_at.isoformat() if c.created_at else None,
                "item_name": it.name,
                "item_category": it.category,
                "item_location": it.location,
                "item_date": str(it.event_date),
                "item_description": it.description,
                "item_hidden_details": it.hidden_details,
                "item_status": it.status,
                "finder_id": it.owner_id,
                "claimant_name": claimant.name,
                "claimant_email": claimant.email,
                "claimant_department": claimant.department,
                "claimant_phone": claimant.phone,
                "finder_name": finder.name,
            }
            for c, it, claimant, finder in rows
        ]
    }


@api.post("/claims/{claim_id}/approve")
def approve_claim(claim_id: int, payload: DecisionIn, request: Request, staff: User = Depends(require_roles("security", "admin")), db: Session = Depends(get_db)):
    c = db.get(Claim, claim_id)
    if not c:
        raise _err(404, "NOT_FOUND", "Claim not found.")
    if c.status != "pending":
        raise _err(409, "INVALID_STATUS", "Only pending claims can be approved.")

    note = sanitize_text(payload.decision_note, 1000) or "Claim verified against item details."
    c.status = "approved"
    c.decided_by = staff.id
    c.decision_note = note
    c.decided_at = datetime.now(timezone.utc).replace(tzinfo=None)
    found = db.get(Item, c.found_item_id)
    if found:
        found.status = "claimed"
    if c.lost_item_id:
        m = db.scalar(select(Match).where(Match.lost_id == c.lost_item_id, Match.found_id == c.found_item_id))
        if m:
            m.status = "claimed"

    item_name = found.name if found else f"Item #{c.found_item_id}"
    db.add(
        Notification(
            user_id=c.claimant_id,
            type="claim_approved",
            title=f'Claim approved for "{item_name}"',
            body="Your claim was verified by authorized staff. Please collect the item at the security desk with your ID.",
            link="/app#/claims",
        )
    )
    log_audit(db, staff, "CLAIM_APPROVED", "claim", c.id, {"note": note}, get_client_ip(request))
    db.commit()
    return {"ok": True}


@api.post("/claims/{claim_id}/reject")
def reject_claim(claim_id: int, payload: DecisionIn, request: Request, staff: User = Depends(require_roles("security", "admin")), db: Session = Depends(get_db)):
    note = sanitize_text(payload.decision_note, 1000)
    if len(note) < 5:
        raise _err(422, "VALIDATION_ERROR", "A rejection reason is required.", {"decision_note": "Enter a clear reason for rejecting this claim."})
    c = db.get(Claim, claim_id)
    if not c:
        raise _err(404, "NOT_FOUND", "Claim not found.")
    if c.status != "pending":
        raise _err(409, "INVALID_STATUS", "Only pending claims can be rejected.")

    c.status = "rejected"
    c.decided_by = staff.id
    c.decision_note = note
    c.decided_at = datetime.now(timezone.utc).replace(tzinfo=None)
    found = db.get(Item, c.found_item_id)
    item_name = found.name if found else f"Item #{c.found_item_id}"
    db.add(
        Notification(
            user_id=c.claimant_id,
            type="claim_rejected",
            title=f'Claim decision for "{item_name}"',
            body=f"Your claim was not approved: {note}",
            link="/app#/claims",
        )
    )
    log_audit(db, staff, "CLAIM_REJECTED", "claim", c.id, {"note": note}, get_client_ip(request))
    db.commit()
    return {"ok": True}


@api.post("/claims/{claim_id}/return")
def return_claim(claim_id: int, payload: HandoverIn, request: Request, staff: User = Depends(require_roles("security", "admin")), db: Session = Depends(get_db)):
    handover_name = sanitize_text(payload.handover_name, 120)
    if len(handover_name) < 2:
        raise _err(422, "VALIDATION_ERROR", "Collector name is required for handover.", {"handover_name": "Enter the full name of the person collecting the item."})

    c = db.get(Claim, claim_id)
    if not c:
        raise _err(404, "NOT_FOUND", "Claim not found.")
    if c.status != "approved":
        raise _err(409, "INVALID_STATUS", "Claim must be approved before marking as returned.")

    c.status = "returned"
    c.handover_name = handover_name
    c.id_checked = bool(payload.id_checked)
    c.handover_note = sanitize_text(payload.handover_note, 500) or None
    c.returned_at = datetime.now(timezone.utc).replace(tzinfo=None)

    found = db.get(Item, c.found_item_id)
    if found:
        found.status = "returned"
    if c.lost_item_id:
        lost = db.get(Item, c.lost_item_id)
        if lost:
            lost.status = "returned"

    item_name = found.name if found else f"Item #{c.found_item_id}"
    db.add(
        Notification(
            user_id=c.claimant_id,
            type="item_returned",
            title=f'Item returned: "{item_name}"',
            body=f"Handover recorded to {handover_name}. Thank you for using Findwell.",
            link=f"/app#/item/{c.found_item_id}",
        )
    )
    if found and found.owner_id != c.claimant_id:
        db.add(
            Notification(
                user_id=found.owner_id,
                type="item_returned",
                title=f'Found item returned: "{item_name}"',
                body="The item you reported was verified and returned to its claimant. Thanks for helping!",
                link=f"/app#/item/{c.found_item_id}",
            )
        )

    log_audit(
        db,
        staff,
        "ITEM_RETURNED",
        "claim",
        c.id,
        {"handover_name": handover_name, "id_checked": bool(payload.id_checked)},
        get_client_ip(request),
    )
    db.commit()
    return {"ok": True}


@api.get("/notifications")
def list_notifications(unread_only: bool = False, user: User = Depends(require_user), db: Session = Depends(get_db)):
    stmt = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read == False)
    rows = db.scalars(stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(100)).all()
    return {
        "notifications": [
            {
                "id": n.id,
                "type": n.type,
                "title": n.title,
                "body": n.body,
                "link": n.link,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in rows
        ]
    }


@api.get("/notifications/unread-count")
def unread_count(user: User = Depends(require_user), db: Session = Depends(get_db)):
    count = db.scalar(select(func.count(Notification.id)).where(Notification.user_id == user.id, Notification.is_read == False)) or 0
    return {"count": count}


@api.post("/notifications/{notif_id}/read")
def mark_notif_read(notif_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    n = db.get(Notification, notif_id)
    if n and n.user_id == user.id:
        n.is_read = True
        db.commit()
    return {"ok": True}


@api.post("/notifications/read-all")
def mark_all_read(user: User = Depends(require_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Notification).where(Notification.user_id == user.id, Notification.is_read == False)).all()
    for n in rows:
        n.is_read = True
    db.commit()
    return {"ok": True}


@api.get("/admin/stats")
def admin_stats(_admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    cfg = get_matching_config(db)
    ret_days = int(cfg.get("notif_retention_days", settings.notif_retention_days) or 90)
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=ret_days)
    db.execute(delete(Notification).where(Notification.created_at < cutoff))
    db.commit()

    health_status = get_db_health()
    totals = {
        "users": db.scalar(select(func.count(User.id))) or 0,
        "items": db.scalar(select(func.count(Item.id)).where(Item.is_deleted == False)) or 0,
        "lost_active": db.scalar(select(func.count(Item.id)).where(Item.type == "lost", Item.is_deleted == False, Item.status.in_(["active", "matched"]))) or 0,
        "found_active": db.scalar(select(func.count(Item.id)).where(Item.type == "found", Item.is_deleted == False, Item.status.in_(["active", "matched"]))) or 0,
        "returned": db.scalar(select(func.count(Item.id)).where(Item.is_deleted == False, Item.status == "returned")) or 0,
        "pending_claims": db.scalar(select(func.count(Claim.id)).where(Claim.status == "pending")) or 0,
        "open_flags": db.scalar(select(func.count(Flag.id)).where(Flag.status == "open")) or 0,
    }
    by_category = [
        {"category": cat, "count": cnt}
        for cat, cnt in db.execute(select(Item.category, func.count(Item.id)).where(Item.is_deleted == False).group_by(Item.category)).all()
    ]
    claims_funnel = [
        {"status": st, "count": cnt}
        for st, cnt in db.execute(select(Claim.status, func.count(Claim.id)).group_by(Claim.status)).all()
    ]
    since = date.today() - timedelta(days=14)
    trend_rows = db.execute(
        select(
            Item.event_date,
            func.sum(case((Item.type == "lost", 1), else_=0)).label("lost"),
            func.sum(case((Item.type == "found", 1), else_=0)).label("found"),
        )
        .where(Item.is_deleted == False, Item.event_date >= since)
        .group_by(Item.event_date)
        .order_by(Item.event_date.asc())
    ).all()
    trend = [{"day": str(d), "lost": int(l or 0), "found": int(f or 0)} for d, l, f in trend_rows]
    return {
        "demo_mode": not is_db_configured(),
        "db_status": health_status["db"],
        "db_reason": health_status.get("reason"),
        "totals": totals,
        "by_category": by_category,
        "claims_funnel": claims_funnel,
        "trend": trend,
    }


@api.get("/admin/users")
def admin_list_users(q: str = "", _admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    stmt = select(User)
    q_clean = sanitize_text(q, 100).lower()
    if q_clean:
        like = f"%{q_clean}%"
        stmt = stmt.where(
            or_(
                func.lower(User.name).like(like),
                func.lower(User.email).like(like),
                func.lower(func.coalesce(User.department, "")).like(like),
            )
        )
    rows = db.scalars(stmt.order_by(User.id.asc())).all()
    return {"users": [_user_dict(u, include_login=True) for u in rows]}


@api.post("/admin/users", status_code=201)
def admin_create_user(payload: AdminUserCreateIn, request: Request, admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    name = sanitize_text(payload.name, 120)
    email = sanitize_text(payload.email, 190).lower()
    role = sanitize_text(payload.role, 20)
    department = sanitize_text(payload.department, 120) or None

    fields: dict[str, str] = {}
    if len(name) < 2:
        fields["name"] = "Name required."
    if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", email):
        fields["email"] = "Valid email required."
    if role not in VALID_ROLES:
        fields["role"] = "Invalid role."
    pwd_err = validate_password_policy(payload.password)
    if pwd_err:
        fields["password"] = pwd_err
    if fields:
        raise _err(422, "VALIDATION_ERROR", "Invalid staff details.", fields)

    if db.scalar(select(User).where(User.email == email)):
        raise _err(409, "DUPLICATE_EMAIL", "Email already exists.", {"email": "Already registered."})

    u = User(name=name, email=email, password_hash=hash_password(payload.password), role=role, department=department)
    db.add(u)
    db.flush()
    log_audit(db, admin, "ADMIN_USER_CREATED", "user", u.id, {"email": email, "role": role}, get_client_ip(request))
    db.commit()
    db.refresh(u)
    return {"user": _user_dict(u)}


@api.patch("/admin/users/{user_id}")
def admin_patch_user(user_id: int, payload: AdminUserPatchIn, request: Request, admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    target = db.get(User, user_id)
    if not target:
        raise _err(404, "NOT_FOUND", "User not found.")
    if target.id == admin.id and payload.is_active is False:
        raise _err(400, "SELF_DEACTIVATE", "You cannot deactivate your own admin account.")
    if payload.role and payload.role in VALID_ROLES:
        target.role = payload.role
    if payload.is_active is not None:
        target.is_active = bool(payload.is_active)
    log_audit(db, admin, "ADMIN_USER_UPDATED", "user", target.id, {"role": target.role, "is_active": int(bool(target.is_active))}, get_client_ip(request))
    db.commit()
    return {"ok": True}


@api.post("/admin/users/{user_id}/reset-password")
def admin_reset_password(user_id: int, request: Request, admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    target = db.get(User, user_id)
    if not target:
        raise _err(404, "NOT_FOUND", "User not found.")
    temp_password = f"Fw{secrets.token_hex(4)}9"
    target.password_hash = hash_password(temp_password)
    target.failed_logins = 0
    target.locked_until = None
    db.add(
        Notification(
            user_id=target.id,
            type="system",
            title="Password reset by administrator",
            body="An administrator issued a temporary password for your account. Please change it in Profile.",
            link="/app#/profile",
        )
    )
    log_audit(db, admin, "ADMIN_PASSWORD_RESET", "user", target.id, {}, get_client_ip(request))
    db.commit()
    return {"temporary_password": temp_password}


@api.get("/admin/items")
def admin_items(status: str = "", _admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    stmt = select(Item, User).join(User, User.id == Item.owner_id)
    st = sanitize_text(status, 20)
    if st and st != "all":
        if st == "removed":
            stmt = stmt.where(or_(Item.moderation_state == "removed", Item.is_deleted == True))
        else:
            stmt = stmt.where(Item.status == st, Item.is_deleted == False)
    rows = db.execute(stmt.order_by(Item.created_at.desc(), Item.id.desc()).limit(200)).all()
    item_ids = [it.id for it, _ in rows]
    img_ids = set(db.scalars(select(ItemImage.item_id).where(ItemImage.item_id.in_(item_ids))).all()) if item_ids else set()
    return {
        "items": [
            {
                **_item_dict(it, has_image=(it.id in img_ids), owner_name=owner.name, include_hidden=True),
                "owner_email": owner.email,
            }
            for it, owner in rows
        ]
    }


@api.post("/admin/items/{item_id}/moderate")
def admin_moderate_item(item_id: int, payload: ModerateIn, request: Request, admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    it = db.get(Item, item_id)
    if not it:
        raise _err(404, "NOT_FOUND", "Item not found.")
    action = sanitize_text(payload.action, 20)
    if action == "remove":
        it.moderation_state = "removed"
        it.status = "removed"
        for fl in db.scalars(select(Flag).where(Flag.item_id == it.id, Flag.status == "open")).all():
            fl.status = "actioned"
        db.add(
            Notification(
                user_id=it.owner_id,
                type="moderation",
                title=f'Report removed: "{it.name}"',
                body="Your report was removed during moderation review.",
                link="/app#/mine",
            )
        )
    elif action == "restore":
        it.moderation_state = "ok"
        it.is_deleted = False
        it.status = "active"
    else:
        raise _err(422, "INVALID_ACTION", "Action must be remove or restore.")
    log_audit(db, admin, f"ADMIN_ITEM_{action.upper()}", "item", it.id, {}, get_client_ip(request))
    db.commit()
    return {"ok": True}


@api.get("/admin/flags")
def admin_flags(_admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Flag, Item, User)
        .join(Item, Item.id == Flag.item_id)
        .join(User, User.id == Flag.reporter_id)
        .order_by(case((Flag.status == "open", 0), else_=1), Flag.created_at.desc())
    ).all()
    return {
        "flags": [
            {
                "id": f.id,
                "item_id": f.item_id,
                "reporter_id": f.reporter_id,
                "reason": f.reason,
                "status": f.status,
                "created_at": f.created_at.isoformat() if f.created_at else None,
                "item_name": it.name,
                "item_type": it.type,
                "moderation_state": it.moderation_state,
                "reporter_name": reporter.name,
            }
            for f, it, reporter in rows
        ]
    }


@api.post("/admin/flags/{flag_id}/resolve")
def admin_resolve_flag(flag_id: int, payload: ResolveFlagIn, request: Request, admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    f = db.get(Flag, flag_id)
    if not f:
        raise _err(404, "NOT_FOUND", "Flag not found.")
    resolution = sanitize_text(payload.resolution, 20)
    it = db.get(Item, f.item_id)
    if resolution == "actioned":
        f.status = "actioned"
        if it:
            it.moderation_state = "removed"
            it.status = "removed"
    else:
        f.status = "dismissed"
        if it and it.moderation_state == "flagged":
            it.moderation_state = "ok"
    log_audit(db, admin, "ADMIN_FLAG_RESOLVED", "flag", f.id, {"resolution": resolution}, get_client_ip(request))
    db.commit()
    return {"ok": True}


@api.get("/admin/audit")
def admin_audit(action: str = "", format: str = "", _admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    stmt = select(AuditLog, User.email).outerjoin(User, User.id == AuditLog.actor_id)
    act_clean = sanitize_text(action, 80)
    if act_clean:
        stmt = stmt.where(AuditLog.action.like(f"%{act_clean}%"))
    rows = db.execute(stmt.order_by(AuditLog.id.desc()).limit(250)).all()

    records = [
        {
            "id": a.id,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "actor_id": a.actor_id,
            "actor_email": actor_email,
            "actor_role": a.actor_role,
            "action": a.action,
            "entity": a.entity,
            "entity_id": a.entity_id,
            "ip": a.ip,
            "meta": a.meta,
        }
        for a, actor_email in rows
    ]

    if format == "csv":
        headers = ["id", "created_at", "actor_email", "actor_role", "action", "entity", "entity_id", "ip", "meta"]
        lines = [",".join(headers), *[",".join(escape_csv(r.get(h)) for h in headers) for r in records]]
        return Response(
            content="\n".join(lines),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="findwell-audit.csv"'},
        )
    return {"logs": records}


@api.get("/admin/export")
def admin_export(kind: str = "items", _admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    if kind == "claims":
        rows = db.execute(
            select(Claim, Item.name, User.name, User.email)
            .join(Item, Item.id == Claim.found_item_id)
            .join(User, User.id == Claim.claimant_id)
            .order_by(Claim.id.desc())
        ).all()
        headers = ["id", "status", "item_name", "claimant_name", "claimant_email", "handover_name", "created_at", "returned_at"]
        lines = [headers]
        for c, item_name, claimant_name, claimant_email in rows:
            lines.append([
                c.id,
                c.status,
                item_name,
                claimant_name,
                claimant_email,
                c.handover_name,
                c.created_at.isoformat() if c.created_at else "",
                c.returned_at.isoformat() if c.returned_at else "",
            ])
        csv_body = "\n".join([",".join(headers), *[",".join(escape_csv(v) for v in row) for row in lines[1:]]])
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="findwell-claims.csv"'},
        )

    rows = db.execute(
        select(Item, User.email)
        .join(User, User.id == Item.owner_id)
        .where(Item.is_deleted == False)
        .order_by(Item.id.desc())
    ).all()
    headers = ["id", "type", "name", "category", "location", "event_date", "status", "owner_email", "created_at"]
    csv_rows = [
        ",".join(
            escape_csv(v)
            for v in [
                it.id,
                it.type,
                it.name,
                it.category,
                it.location,
                str(it.event_date),
                it.status,
                owner_email,
                it.created_at.isoformat() if it.created_at else "",
            ]
        )
        for it, owner_email in rows
    ]
    return Response(
        content="\n".join([",".join(headers), *csv_rows]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="findwell-items.csv"'},
    )


@api.get("/admin/settings")
def admin_get_settings(_admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    cfg = get_matching_config(db)
    cfg.setdefault("notif_retention_days", settings.notif_retention_days)
    return {"settings": cfg}


@api.put("/admin/settings")
def admin_put_settings(payload: dict, request: Request, admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    weights_in = payload.get("weights") or {}
    clean = {
        "weights": {
            "category": min(80, max(0, int(weights_in.get("category", 40)))),
            "name": min(60, max(0, int(weights_in.get("name", 30)))),
            "description": min(40, max(0, int(weights_in.get("description", 15)))),
            "location": min(30, max(0, int(weights_in.get("location", 10)))),
            "date": min(20, max(0, int(weights_in.get("date", 5)))),
        },
        "threshold": min(95, max(20, int(payload.get("threshold", 55)))),
        "notif_retention_days": min(365, max(7, int(payload.get("notif_retention_days", 90)))),
    }
    row = db.get(Setting, "matching")
    if row:
        row.value = json.dumps(clean)
    else:
        db.add(Setting(key="matching", value=json.dumps(clean)))
    log_audit(db, admin, "ADMIN_SETTINGS_UPDATED", "settings", None, clean, get_client_ip(request))
    db.commit()
    return {"settings": clean}


@api.post("/admin/demo/reset")
def admin_demo_reset(request: Request, admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    for model in (AuditLog, Flag, Notification, Claim, Match, ItemImage, Item, User, Setting):
        db.execute(delete(model))
    db.commit()
    old_seed = os.environ.get("SEED_DEMO")
    os.environ["SEED_DEMO"] = "true"
    try:
        seed_demo_if_needed(db)
    finally:
        if old_seed is None:
            os.environ.pop("SEED_DEMO", None)
        else:
            os.environ["SEED_DEMO"] = old_seed
    log_audit(db, admin, "ADMIN_DEMO_RESET", "system", None, {}, get_client_ip(request))
    db.commit()
    return {"ok": True}


app.include_router(api)

_PUBLIC_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public"))
if not os.getenv("VERCEL") and os.path.isdir(_PUBLIC_DIR):
    from fastapi.responses import FileResponse
    from fastapi.staticfiles import StaticFiles

    @app.get("/", include_in_schema=False)
    def _serve_index():
        return FileResponse(os.path.join(_PUBLIC_DIR, "index.html"))

    @app.get("/{page_name}", include_in_schema=False)
    def _serve_clean_html(page_name: str):
        if page_name in ("login", "register", "app", "index"):
            target = os.path.join(_PUBLIC_DIR, f"{page_name}.html")
            if os.path.isfile(target):
                return FileResponse(target)
        direct = os.path.join(_PUBLIC_DIR, page_name)
        if os.path.isfile(direct):
            return FileResponse(direct)
        raise HTTPException(status_code=404, detail="Not Found")

    app.mount("/", StaticFiles(directory=_PUBLIC_DIR), name="public")
