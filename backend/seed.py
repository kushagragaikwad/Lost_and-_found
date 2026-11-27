import json
import logging
from datetime import date, datetime, timedelta, timezone
import bcrypt
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from backend.config import env_bool, env_str, settings
from backend.matching import run_matching_for_item
from backend.models import AuditLog, Claim, Flag, Item, Notification, Setting, User

logger = logging.getLogger("findwell.seed")


def _bcrypt_hash(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(12)).decode("utf-8")


def _days_ago(days: int) -> date:
    return date.today() - timedelta(days=days)


def seed_demo_if_needed(db: Session) -> bool:
    """Seed realistic demo records only when users table is empty and SEED_DEMO=true."""
    if not env_bool("SEED_DEMO", settings.seed_demo):
        return False

    existing_count = db.scalar(select(func.count(User.id))) or 0
    if existing_count > 0:
        return False

    try:
        admin_email = env_str("ADMIN_EMAIL", settings.admin_email).lower() or "admin@medicaps.ac.in"
        admin_pwd = env_str("ADMIN_PASSWORD", settings.admin_password) or "Findwell@123"
        admin_hash = _bcrypt_hash(admin_pwd)
        demo_hash = admin_hash if admin_pwd == "Findwell@123" else _bcrypt_hash("Findwell@123")

        admin_u = User(
            name="Campus Administrator",
            email=admin_email,
            password_hash=admin_hash,
            role="admin",
            phone="+91 731 4259500",
            department="Administration",
        )
        sec_u = User(
            name="Rakesh Sharma (Security)",
            email="security@medicaps.ac.in",
            password_hash=demo_hash,
            role="security",
            phone="+91 731 4259512",
            department="Campus Security",
        )
        u_kush = User(
            name="Kushagra Gaikwad",
            email="kushagra@medicaps.ac.in",
            password_hash=demo_hash,
            role="user",
            phone="+91 98260 11223",
            department="B.Tech CSE (5J)",
        )
        u_love = User(
            name="Love Pandey",
            email="love@medicaps.ac.in",
            password_hash=demo_hash,
            role="user",
            phone="+91 98260 44556",
            department="B.Tech CSE (5J)",
        )
        u_kunal = User(
            name="Kunal Yadav",
            email="kunal@medicaps.ac.in",
            password_hash=demo_hash,
            role="user",
            phone="+91 98260 77889",
            department="B.Tech CSE (5J)",
        )
        db.add_all([admin_u, sec_u, u_kush, u_love, u_kunal])
        db.flush()

        if not db.get(Setting, "matching"):
            db.add(
                Setting(
                    key="matching",
                    value=json.dumps(
                        {
                            "weights": {"category": 40, "name": 30, "description": 15, "location": 10, "date": 5},
                            "threshold": int(env_str("MATCH_THRESHOLD", str(settings.match_threshold)) or 55),
                            "notif_retention_days": int(env_str("NOTIF_RETENTION_DAYS", str(settings.notif_retention_days)) or 90),
                        }
                    ),
                )
            )

        seed_items = [
            Item(type="lost", name="Black Leather Wallet", category="Accessories", description="Bifold black leather wallet with silver zipper pocket and Medicaps metro card inside.", event_date=_days_ago(2), location="Library", status="active", owner_id=u_kush.id),
            Item(type="found", name="Black Leather Wallet with Cards", category="Accessories", description="Found near second floor reading desk in Central Library, dark bifold leather.", event_date=_days_ago(1), location="Library", status="active", owner_id=u_love.id, hidden_details="Contains SBI debit card ending 4491 and a folded receipt from BookMart."),
            Item(type="lost", name="Silver MacBook Air Charger 65W", category="Electronics", description="White Apple USB-C power adapter with braided cable and blue sticker on side.", event_date=_days_ago(3), location="Seminar Hall", status="active", owner_id=u_love.id),
            Item(type="found", name="USB-C Laptop Charger 65W", category="Electronics", description="White laptop adapter left near podium in Seminar Hall 2 with coiled white cord.", event_date=_days_ago(2), location="Seminar Hall", status="active", owner_id=u_kunal.id, hidden_details="Has small blue star sticker on bottom edge and faint initials LP."),
            Item(type="found", name="Medicaps Student ID Card", category="Documents", description="Lanyard with blue strap and plastic holder, found outside Block A ground floor.", event_date=_days_ago(1), location="Block A", status="active", owner_id=sec_u.id, hidden_details="Enrollment EN24CS3010577, 5th semester CSE."),
            Item(type="lost", name="Peach Silicone Earbuds Case", category="Electronics", description="Wireless earbuds inside matte peach charging case, slightly scratched lid.", event_date=_days_ago(4), location="Gym", status="active", owner_id=u_kunal.id),
            Item(type="found", name="Earbuds in Pastel Case", category="Electronics", description="Found near treadmill rack inside campus Gym.", event_date=_days_ago(3), location="Gym", status="active", owner_id=u_kush.id, hidden_details="Right earbud has a tiny ink dot near the stem."),
            Item(type="found", name="Bunch of Hostel Keys", category="Accessories", description="Three brass keys on a pearl-white key ring with small round brass tag.", event_date=_days_ago(1), location="Cafeteria", status="active", owner_id=u_love.id, hidden_details="Tag engraved with Room B-214."),
            Item(type="lost", name="Room Keys with Brass Ring", category="Accessories", description="Three keys on white keyring lost around Cafeteria outdoor tables.", event_date=_days_ago(2), location="Cafeteria", status="active", owner_id=u_kunal.id),
            Item(type="found", name="iPhone 14 in Peach Case", category="Electronics", description="Smartphone in matte peach silicone case, screen locked.", event_date=_days_ago(0), location="Auditorium", status="active", owner_id=sec_u.id, hidden_details="Lock screen wallpaper shows sunset mountains and a dog."),
            Item(type="lost", name="Spiral Bound DSA Notebook", category="Documents", description="Mint green spiral notebook with handwritten algorithms notes and black gel pen.", event_date=_days_ago(5), location="Block B", status="active", owner_id=u_kush.id),
            Item(type="found", name="Mint Spiral Notebook", category="Documents", description="Left on bench 4 in Block B room 204 after morning lecture.", event_date=_days_ago(4), location="Block B", status="active", owner_id=u_love.id, hidden_details='First page has "Section 5J - Data Structures" written in blue ink.'),
            Item(type="found", name="Sand Analog Wristwatch", category="Accessories", description="Round dial analog watch with sand-beige leather strap.", event_date=_days_ago(3), location="Sports Ground", status="claimed", owner_id=sec_u.id, hidden_details='Back casing engraved "2024".'),
            Item(type="lost", name="Analog Watch Sand Strap", category="Accessories", description="Lost near basketball court bleachers during evening practice.", event_date=_days_ago(4), location="Sports Ground", status="active", owner_id=u_kush.id),
            Item(type="found", name="Folded Navy Umbrella", category="Others", description="Compact foldable umbrella with wooden handle left at Main Gate security booth.", event_date=_days_ago(2), location="Main Gate", status="active", owner_id=sec_u.id, hidden_details="Velcro strap has a small repaired stitch."),
            Item(type="lost", name="Navy Compact Umbrella", category="Others", description="Dropped near Main Gate bus turnaround during rain.", event_date=_days_ago(3), location="Main Gate", status="active", owner_id=u_love.id),
            Item(type="found", name="Lavender Campus Backpack", category="Accessories", description="Medium lavender backpack with tan front pocket, found at Block C stairs.", event_date=_days_ago(6), location="Block C", status="returned", owner_id=sec_u.id, hidden_details="Contains a scientific calculator and spare glasses case."),
            Item(type="lost", name="Lavender Backpack with Calculator", category="Accessories", description="Left outside Block C lab after practical exam.", event_date=_days_ago(7), location="Block C", status="returned", owner_id=u_kush.id),
            Item(type="found", name="Rolled Merit Certificate Tube", category="Documents", description="Certificate rolled with peach ribbon left outside Admin Office counter.", event_date=_days_ago(1), location="Admin Office", status="active", owner_id=sec_u.id, hidden_details="Issued for Hackathon Runner-Up 2026."),
            Item(type="lost", name="Hackathon Certificate Scroll", category="Documents", description="Rolled certificate tied with peach ribbon near Admin Office.", event_date=_days_ago(2), location="Admin Office", status="active", owner_id=u_kunal.id),
        ]
        db.add_all(seed_items)
        db.flush()

        for it in seed_items:
            run_matching_for_item(db, it, suppress_notifs=True)

        now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
        c_pending = Claim(
            found_item_id=seed_items[1].id,
            claimant_id=u_kush.id,
            lost_item_id=seed_items[0].id,
            identifying_info="Black bifold wallet containing my SBI debit card ending in 4491 and a receipt from BookMart.",
            status="pending",
        )
        c_approved = Claim(
            found_item_id=seed_items[12].id,
            claimant_id=u_kush.id,
            lost_item_id=seed_items[13].id,
            identifying_info="Sand-beige leather strap watch with 2024 engraved on the back stainless plate.",
            status="approved",
            decided_by=sec_u.id,
            decision_note="Verified engraving matches hidden detail. Ready for desk collection.",
            decided_at=now_utc,
        )
        c_rejected = Claim(
            found_item_id=seed_items[7].id,
            claimant_id=u_kush.id,
            identifying_info="I think those are my bike keys from Block A.",
            status="rejected",
            decided_by=sec_u.id,
            decision_note="Description does not match hostel key engraving on tag.",
            decided_at=now_utc - timedelta(days=1),
        )
        c_returned = Claim(
            found_item_id=seed_items[16].id,
            claimant_id=u_kush.id,
            lost_item_id=seed_items[17].id,
            identifying_info="Lavender backpack with tan front pouch, Casio calculator and grey glasses case inside.",
            status="returned",
            decided_by=sec_u.id,
            decision_note="Contents verified in person.",
            decided_at=now_utc - timedelta(days=2),
            handover_name="Kushagra Gaikwad",
            handover_note="Student ID EN24CS3010577 verified at Security Desk.",
            id_checked=True,
            returned_at=now_utc - timedelta(days=1, hours=18),
        )
        db.add_all([c_pending, c_approved, c_rejected, c_returned])
        db.flush()

        db.add_all([
            Notification(
                user_id=u_kush.id,
                type="match",
                title='Possible match for "Black Leather Wallet"',
                body='A found report "Black Leather Wallet with Cards" at Library matches your item. Staff verify ownership before handover.',
                link=f"/app#/item/{seed_items[0].id}",
                is_read=False,
            ),
            Notification(
                user_id=u_kush.id,
                type="claim_approved",
                title='Claim approved for "Sand Analog Wristwatch"',
                body="Your claim was verified by Campus Security. Please bring your ID card to the security desk for collection.",
                link="/app#/claims",
                is_read=False,
            ),
            Notification(
                user_id=u_kush.id,
                type="item_returned",
                title='Item marked returned: "Lavender Campus Backpack"',
                body="Handover recorded to Kushagra Gaikwad. Thank you for using Findwell.",
                link=f"/app#/item/{seed_items[16].id}",
                is_read=True,
            ),
            Notification(
                user_id=sec_u.id,
                type="claim_submitted",
                title="New pending claim to review",
                body='A student submitted a claim for "Black Leather Wallet with Cards".',
                link="/app#/staff/claims",
                is_read=False,
            ),
        ])

        db.add(
            Flag(
                item_id=seed_items[18].id,
                reporter_id=u_love.id,
                reason="Duplicate listing - please confirm department name.",
                status="open",
            )
        )
        db.add_all([
            AuditLog(actor_id=admin_u.id, actor_role="admin", action="SYSTEM_SEED", entity="system", entity_id=None, meta=json.dumps({"items": len(seed_items)}), ip="127.0.0.1"),
            AuditLog(actor_id=sec_u.id, actor_role="security", action="CLAIM_APPROVED", entity="claim", entity_id=c_approved.id, meta=json.dumps({"item": "Sand Analog Wristwatch"}), ip="127.0.0.1"),
            AuditLog(actor_id=sec_u.id, actor_role="security", action="ITEM_RETURNED", entity="claim", entity_id=c_returned.id, meta=json.dumps({"collector": "Kushagra Gaikwad"}), ip="127.0.0.1"),
        ])

        db.commit()
        return True
    except IntegrityError:
        db.rollback()
        logger.warning("Demo seed skipped after concurrent insert race.")
        return False
    except Exception:
        db.rollback()
        raise
