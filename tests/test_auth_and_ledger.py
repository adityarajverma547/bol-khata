"""Integration tests for JWT auth, multi-tenant isolation, and ledger API routes."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import get_db
from app.main import app
from app.models import Base


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_unauthenticated_state_rejected(client: TestClient):
    res = client.get("/api/state")
    assert res.status_code == 401


def test_signup_signin_and_multi_tenant_isolation(client: TestClient):
    # User A signs up
    r1 = client.post(
        "/api/auth/signup",
        json={
            "email": "shopa@example.com",
            "password": "password123",
            "full_name": "Owner A",
            "shop_name": "Shop A Kirana",
            "preferred_language": "Hinglish",
        },
    )
    assert r1.status_code == 200
    assert r1.json()["shop"]["name"] == "Shop A Kirana"

    # User A adds a manual credit to customer 1
    state_a = client.get("/api/state").json()
    cust_a_id = state_a["customers"][0]["id"]
    add_res = client.post(
        f"/api/customers/{cust_a_id}/credit",
        json={"item": "cheeni", "qty": 2, "amount": 90},
    )
    assert add_res.status_code == 200
    assert add_res.json()["result"]["new_balance"] == 1290.0

    # Sign out & sign up User B
    client.post("/api/auth/signout")
    r2 = client.post(
        "/api/auth/signup",
        json={
            "email": "shopb@example.com",
            "password": "password123",
            "full_name": "Owner B",
            "shop_name": "Shop B Kirana",
            "preferred_language": "Tamil",
        },
    )
    assert r2.status_code == 200

    # User B must NOT see User A's balance change or access User A's customer ID
    state_b = client.get("/api/state").json()
    assert state_b["customers"][0]["balance"] == 1200.0
    forbidden = client.get(f"/api/customers/{cust_a_id}")
    assert forbidden.status_code == 404


def test_demo_sandbox_and_payment_undo_flow(client: TestClient):
    demo = client.post("/api/auth/demo")
    assert demo.status_code == 200
    assert demo.json()["user"]["is_demo"] is True

    state = client.get("/api/state").json()
    cust_id = state["customers"][0]["id"]

    # Record payment
    pay = client.post(f"/api/customers/{cust_id}/payment", json={"amount": 200, "note": "UPI"})
    assert pay.status_code == 200
    assert pay.json()["result"]["new_balance"] == 1000.0

    # Record credit and undo it
    cred = client.post(
        f"/api/customers/{cust_id}/credit",
        json={"item": "atta", "qty": 5, "amount": 200},
    )
    assert cred.status_code == 200
    txn_id = cred.json()["result"]["txn_id"]

    undo = client.post(f"/api/ledger/{txn_id}/undo")
    assert undo.status_code == 200
    assert undo.json()["result"]["new_balance"] == 1000.0
