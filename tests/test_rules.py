"""Unit tests for Bol-Khata deterministic rules layer (SQLAlchemy)."""

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.models import Base, Customer, LedgerEntry
from app.repositories.sqlalchemy_repo import SQLAlchemyKhataRepository
from app.rules import (
    SessionGate,
    adjust_stock_rule,
    draft_purchase_order_rule,
    find_customers,
    record_credit_rule,
    resolve_approval_rule,
    summarize_day_rule,
    undo_transaction_rule,
)
from app.auth import hash_password


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    db = Session()
    repo = SQLAlchemyKhataRepository(db)
    _, shop = repo.create_user_with_shop(
        email="shop@test.in",
        password_hash=hash_password("secret123"),
        full_name="Tester",
        shop_name="Test Kirana",
        preferred_language="Hinglish",
    )
    yield db, shop["id"]
    db.close()


def test_seed_data_and_sharma_disambiguation(db_session):
    db, shop_id = db_session
    sharmas = find_customers(db, shop_id, "Sharma")
    assert len(sharmas) == 2
    names = {c["name"] for c in sharmas}
    assert "Rajesh Sharma" in names
    assert "Vikram Sharma" in names


def test_confirmation_token_required_for_writes(db_session):
    db, shop_id = db_session
    gate = SessionGate()
    cust = find_customers(db, shop_id, "Rajesh Sharma")[0]

    res = record_credit_rule(db, shop_id, gate, customer_id=cust["id"], item_query="cheeni", qty=7, amount=315.0)
    assert res["status"] == "confirmation_required"

    stock_res = adjust_stock_rule(db, shop_id, gate, item_query="cheeni", delta=-5)
    assert stock_res["status"] == "confirmation_required"

    assert gate.grant_from_utterance("nahi, 7 kilo") is False
    assert gate.confirmation_token is False

    assert gate.grant_from_utterance("haan, likh do") is True
    ok_res = record_credit_rule(db, shop_id, gate, customer_id=cust["id"], item_query="cheeni", qty=7, amount=315.0)
    assert ok_res["status"] == "committed"
    assert ok_res["new_balance"] == 1200.0 + 315.0
    assert gate.confirmation_token is False


def test_credit_limit_creates_pending_approval(db_session):
    db, shop_id = db_session
    gate = SessionGate()
    gate.grant_from_utterance("haan")
    vikram = find_customers(db, shop_id, "Vikram Sharma")[0]

    res = record_credit_rule(db, shop_id, gate, customer_id=vikram["id"], item_query="tel", qty=10, amount=1400.0)
    assert res["status"] == "pending_approval"

    row = db.get(Customer, vikram["id"])
    assert row.balance == 2400.0

    resolved = resolve_approval_rule(db, shop_id, res["approval_id"], "approved")
    assert resolved["status"] == "approved"
    db.refresh(row)
    assert row.balance == 3800.0


def test_po_above_10000_requires_approval(db_session):
    db, shop_id = db_session
    small_po = draft_purchase_order_rule(db, shop_id, "cheeni", 50)
    assert small_po["status"] == "drafted"

    big_po = draft_purchase_order_rule(db, shop_id, "tel", 100)
    assert big_po["status"] == "pending_approval"
    assert big_po["total_amount"] == 14000.0


def test_duplicate_detection_within_5_minutes(db_session):
    db, shop_id = db_session
    gate = SessionGate()
    cust = find_customers(db, shop_id, "Rajesh Sharma")[0]

    gate.grant_from_utterance("yes")
    first = record_credit_rule(db, shop_id, gate, customer_id=cust["id"], item_query="cheeni", qty=7, amount=315.0)
    assert first["status"] == "committed"

    gate.grant_from_utterance("haan")
    second = record_credit_rule(db, shop_id, gate, customer_id=cust["id"], item_query="cheeni", qty=7, amount=315.0)
    assert second["status"] == "duplicate_warning"

    gate.grant_from_utterance("yes")
    third = record_credit_rule(db, shop_id, gate, customer_id=cust["id"], item_query="cheeni", qty=7, amount=315.0)
    assert third["status"] == "committed"


def test_undo_posts_reversing_entry_never_deletes(db_session):
    db, shop_id = db_session
    gate = SessionGate()
    gate.grant_from_utterance("aama")
    meena = find_customers(db, shop_id, "Meena Devi")[0]

    sale = record_credit_rule(db, shop_id, gate, customer_id=meena["id"], item_query="atta", qty=5, amount=200.0)
    assert sale["status"] == "committed"

    rev = undo_transaction_rule(db, shop_id, sale["txn_id"])
    assert rev["status"] == "reversed"
    assert rev["new_balance"] == 500.0

    rows = (
        db.query(LedgerEntry)
        .filter(LedgerEntry.shop_id == shop_id, LedgerEntry.customer_id == meena["id"])
        .order_by(LedgerEntry.id)
        .all()
    )
    assert len(rows) == 2
    assert rows[0].entry_type == "credit"
    assert rows[1].entry_type == "reversal"
    assert rows[1].amount == -200.0


def test_low_stock_triggers_auto_po(db_session):
    db, shop_id = db_session
    gate = SessionGate()
    gate.grant_from_utterance("yes")
    anand = find_customers(db, shop_id, "Anand Traders")[0]

    sale = record_credit_rule(db, shop_id, gate, customer_id=anand["id"], item_query="cheeni", qty=18, amount=810.0)
    assert sale["status"] == "committed"
    assert sale["stock_update"]["new_stock"] == 7.0
    assert sale["auto_po"]["item"] == "cheeni"


def test_summarize_day(db_session):
    db, shop_id = db_session
    gate = SessionGate()
    gate.grant_from_utterance("haan")
    cust = find_customers(db, shop_id, "Rajesh Sharma")[0]
    record_credit_rule(db, shop_id, gate, customer_id=cust["id"], item_query="Maggi", qty=10, amount=140.0)
    summary = summarize_day_rule(db, shop_id)
    assert summary["transaction_count"] >= 1
    assert summary["net_credit_inr"] >= 140.0
