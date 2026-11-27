import json
import re
from datetime import timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session
from backend.config import settings
from backend.models import Item, Match, Notification, Setting
from backend.security import STOP_WORDS


def _tokens(text: str) -> set[str]:
    words = re.sub(r"[^a-z0-9\s]", " ", text.lower()).split()
    return {w for w in words if len(w) >= 2 and w not in STOP_WORDS}


def _jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    inter = len(a & b)
    union = len(a | b)
    return inter / union if union else 0.0


def get_matching_config(db: Session) -> dict:
    row = db.get(Setting, "matching")
    defaults = {"weights": {"category": 40, "name": 30, "description": 15, "location": 10, "date": 5}, "threshold": settings.match_threshold}
    if not row:
        return defaults
    try:
        return json.loads(row.value)
    except Exception:
        return defaults


def run_matching_for_item(db: Session, item: Item, suppress_notifs: bool = False) -> int:
    if item.is_deleted or item.moderation_state == "removed" or item.status not in ("active", "matched"):
        return 0
    opposite = "found" if item.type == "lost" else "lost"
    lo = item.event_date - timedelta(days=45)
    hi = item.event_date + timedelta(days=45)
    candidates = db.scalars(
        select(Item).where(
            Item.type == opposite,
            Item.category == item.category,
            Item.owner_id != item.owner_id,
            Item.is_deleted == False,
            Item.moderation_state != "removed",
            Item.status.in_(["active", "matched"]),
            Item.event_date >= lo,
            Item.event_date <= hi,
        )
    ).all()

    cfg = get_matching_config(db)
    w = cfg["weights"]
    threshold = int(cfg.get("threshold", 55))
    created = 0

    for cand in candidates:
        lost, found = (item, cand) if item.type == "lost" else (cand, item)
        score = int(w["category"])
        reasons = [f"Same category: {lost.category}"]

        ln, fn = _tokens(lost.name), _tokens(found.name)
        npts = round(_jaccard(ln, fn) * w["name"])
        if npts > 0:
            score += npts
            reasons.append(f"Matching title words: {', '.join(sorted(ln & fn)[:4])}")

        ld, fd = _tokens(f"{lost.name} {lost.description}"), _tokens(f"{found.name} {found.description}")
        dpts = min(int(w["description"]), round(_jaccard(ld, fd) * w["description"] * 1.8))
        if dpts > 0:
            score += dpts
            reasons.append(f"Shared details: {', '.join(sorted(ld & fd)[:5])}")

        la, lb = lost.location.lower().strip(), found.location.lower().strip()
        if la == lb:
            score += int(w["location"])
            reasons.append(f"Exact location: {found.location}")
        elif la in lb or lb in la or (_tokens(la) & _tokens(lb)):
            score += round(w["location"] * 0.5)
            reasons.append(f"Same campus area: {found.location}")

        diff = (found.event_date - lost.event_date).days
        if 0 <= diff <= 3:
            score += int(w["date"])
            reasons.append("Found within 3 days of loss")
        elif 3 < diff <= 14:
            score += max(1, round(w["date"] * 0.6))
            reasons.append("Found within 14 days of loss")

        if score >= threshold:
            existing = db.scalar(select(Match).where(Match.lost_id == lost.id, Match.found_id == found.id))
            if not existing:
                db.add(Match(lost_id=lost.id, found_id=found.id, score=min(100, score), reasons=json.dumps(reasons), status="suggested"))
                created += 1
                if lost.status == "active":
                    lost.status = "matched"
                if not suppress_notifs:
                    db.add(
                        Notification(
                            user_id=lost.owner_id,
                            type="match",
                            title=f'Possible match for "{lost.name}"',
                            body=f'A found report "{found.name}" at {found.location} scored {score}% similarity.',
                            link=f"/app#/item/{lost.id}",
                        )
                    )
    return created
