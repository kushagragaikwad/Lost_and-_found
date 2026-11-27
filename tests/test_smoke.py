from fastapi.testclient import TestClient
from backend.main import app

client = TestClient(app)


def test_end_to_end_flow():
    # Health
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True

    # Register user A & B
    r1 = client.post("/api/auth/register", json={"name": "Alice Test", "email": "alice_smoke@medicaps.ac.in", "password": "Password1"})
    assert r1.status_code in (201, 409)
    l1 = client.post("/api/auth/login", json={"email": "alice_smoke@medicaps.ac.in", "password": "Password1"})
    assert l1.status_code == 200
    tok1 = l1.json()["token"]

    # Duplicate email rejected
    dup = client.post("/api/auth/register", json={"name": "Alice Two", "email": "alice_smoke@medicaps.ac.in", "password": "Password1"})
    assert dup.status_code == 409

    # Create lost item with idempotency
    lost = client.post(
        "/api/items",
        headers={"Authorization": f"Bearer {tok1}", "Idempotency-Key": "smoke-lost-1"},
        json={"type": "lost", "name": "Blue Casio Watch", "category": "Accessories", "description": "Blue resin strap digital watch", "event_date": "2026-11-25", "location": "Library"},
    )
    assert lost.status_code == 201
    lost_dup = client.post(
        "/api/items",
        headers={"Authorization": f"Bearer {tok1}", "Idempotency-Key": "smoke-lost-1"},
        json={"type": "lost", "name": "Blue Casio Watch", "category": "Accessories", "description": "Blue resin strap digital watch", "event_date": "2026-11-25", "location": "Library"},
    )
    assert lost_dup.json()["item"]["id"] == lost.json()["item"]["id"]

    # Search returns item
    sr = client.get("/api/search?q=Casio")
    assert sr.status_code == 200
    assert any("Casio" in it["name"] for it in sr.json()["items"])
