"""Deterministic business rules engine for Bol-Khata (SQLAlchemy, multi-tenant)."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import DEFAULT_REORDER_QTY, DUPLICATE_WINDOW_SECONDS, PO_APPROVAL_THRESHOLD_INR
from app.models import Approval, Customer, InventoryItem, LedgerEntry, PurchaseOrder

CONFIRMATION_PATTERNS = [
    r"\bhaan\b", r"\bha+\b", r"\bhanji\b", r"\bhaanji\b",
    r"\byes\b", r"\byeah\b", r"\byep\b", r"\bok\b", r"\bokay\b",
    r"\btheek hai\b", r"\bthik hai\b", r"\bsahi hai\b",
    r"\bkar do\b", r"\bkardo\b", r"\blikh do\b", r"\blikhdo\b",
    r"\bconfirm\b", r"\bconfirmed\b",
    r"\baama\b", r"\baamaam\b", r"\bseri\b", r"\bsari\b",
    r"\bpannunga\b", r"\bpannu\b", r"\bpodunga\b",
    r"\bहाँ\b", r"\bहां\b", r"\bठीक है\b", r"\bलिख दो\b", r"\bकर दो\b",
    r"\bஆமா\b", r"\bசரி\b",
]
_CONFIRM_REGEX = re.compile("|".join(CONFIRMATION_PATTERNS), re.IGNORECASE)

NEGATION_PATTERNS = [
    r"\bnahi\b", r"\bnahin\b", r"\bno\b", r"\bmat\b", r"\bcancel\b",
    r"\bruko\b", r"\bwait\b", r"\bvendaam\b", r"\billa\b", r"\billai\b",
    r"\bनहीं\b", r"\bरुको\b", r"\bவேண்டாம்\b", r"\bஇல்லை\b",
]
_NEGATION_REGEX = re.compile("|".join(NEGATION_PATTERNS), re.IGNORECASE)


def is_spoken_confirmation(text: str) -> bool:
    cleaned = text.strip()
    if not cleaned or _NEGATION_REGEX.search(cleaned):
        return False
    return bool(_CONFIRM_REGEX.search(cleaned))


@dataclass
class SessionGate:
    """Tracks per-session confirmation state outside the model."""

    confirmation_token: bool = False
    pending_duplicate: bool = False
    duplicate_confirmed: bool = False
    last_confirmation_text: str = ""
    confirmation_history: list[str] = field(default_factory=list)

    def grant_from_utterance(self, text: str) -> bool:
        if is_spoken_confirmation(text):
            self.confirmation_token = True
            self.last_confirmation_text = text.strip()
            self.confirmation_history.append(self.last_confirmation_text)
            if self.pending_duplicate:
                self.duplicate_confirmed = True
                self.pending_duplicate = False
            return True
        if _NEGATION_REGEX.search(text):
            self.confirmation_token = False
            self.pending_duplicate = False
            self.duplicate_confirmed = False
        return False

    def consume(self) -> None:
        self.confirmation_token = False
        self.duplicate_confirmed = False
        self.pending_duplicate = False


def resolve_item(db: Session, shop_id: int, item_query: str) -> InventoryItem | None:
    q = item_query.strip().lower()
    items = db.query(InventoryItem).filter(InventoryItem.shop_id == shop_id).all()
    for i in items:
        if i.name.lower() == q:
            return i
    for i in items:
        aliases = [a.strip().lower() for a in i.aliases.split(",") if a.strip()]
        if q in aliases or q in i.name.lower():
            return i
    for i in items:
        aliases = [a.strip().lower() for a in i.aliases.split(",") if a.strip()]
        if any(q in a or a in q for a in aliases):
            return i
    return None


def find_customers(db: Session, shop_id: int, name_query: str) -> list[dict[str, Any]]:
    like = f"%{name_query.strip().lower()}%"
    rows = (
        db.query(Customer)
        .filter(
            Customer.shop_id == shop_id,
            func.lower(Customer.name).like(like) | func.lower(Customer.shop_name).like(like),
        )
        .order_by(Customer.id)
        .all()
    )
    return [
        {
            "id": c.id,
            "name": c.name,
            "shop_name": c.shop_name,
            "phone": c.phone,
            "credit_limit": c.credit_limit,
            "balance": c.balance,
        }
        for c in rows
    ]


def create_customer_rule(
    db: Session,
    shop_id: int,
    name: str,
    shop_name: str = "",
    phone: str = "",
    credit_limit: float = 5000.0,
) -> dict[str, Any]:
    cleaned = name.strip()
    if not cleaned:
        return {"status": "error", "error": "Customer name is required."}
    existing = (
        db.query(Customer)
        .filter(Customer.shop_id == shop_id, func.lower(Customer.name) == cleaned.lower())
        .first()
    )
    if existing:
        return {
            "status": "ok",
            "already_exists": True,
            "customer_id": existing.id,
            "name": existing.name,
            "message": f"Customer {existing.name} already exists (ID #{existing.id}).",
        }
    cust = Customer(
        shop_id=shop_id,
        name=cleaned,
        shop_name=shop_name.strip() or "Walk-in Customer",
        phone=phone.strip(),
        credit_limit=credit_limit if credit_limit > 0 else 5000.0,
        balance=0.0,
    )
    db.add(cust)
    db.commit()
    return {
        "status": "committed",
        "customer_id": cust.id,
        "name": cust.name,
        "shop_name": cust.shop_name,
        "credit_limit": cust.credit_limit,
        "message": f"Created new customer {cust.name} (ID #{cust.id}, limit ₹{cust.credit_limit:.0f}).",
    }


def update_customer_rule(
    db: Session,
    shop_id: int,
    customer_id: int,
    name: str | None = None,
    shop_name: str | None = None,
    phone: str | None = None,
    credit_limit: float | None = None,
) -> dict[str, Any]:
    cust = db.query(Customer).filter(Customer.shop_id == shop_id, Customer.id == customer_id).first()
    if not cust:
        return {"status": "error", "error": f"Customer ID {customer_id} not found."}

    updated_fields: list[str] = []
    if name is not None and name.strip():
        cust.name = name.strip()
        updated_fields.append("name")
    if shop_name is not None and shop_name.strip():
        cust.shop_name = shop_name.strip()
        updated_fields.append("shop_name")
    if phone is not None and phone.strip():
        cust.phone = phone.strip()
        updated_fields.append("phone")
    if credit_limit is not None and credit_limit > 0:
        cust.credit_limit = float(credit_limit)
        updated_fields.append("credit_limit")

    if not updated_fields:
        return {"status": "error", "error": "No valid fields provided to update."}

    db.commit()
    return {
        "status": "committed",
        "customer_id": cust.id,
        "name": cust.name,
        "shop_name": cust.shop_name,
        "phone": cust.phone,
        "credit_limit": cust.credit_limit,
        "updated_fields": updated_fields,
        "message": f"Updated {', '.join(updated_fields)} for {cust.name}.",
    }


def get_customer_balance(db: Session, shop_id: int, customer_id: int) -> dict[str, Any]:
    c = db.query(Customer).filter(Customer.shop_id == shop_id, Customer.id == customer_id).first()
    if not c:
        return {"status": "error", "error": f"Customer ID {customer_id} not found."}
    return {
        "status": "ok",
        "id": c.id,
        "name": c.name,
        "shop_name": c.shop_name,
        "phone": c.phone,
        "credit_limit": c.credit_limit,
        "balance": c.balance,
        "available_credit": max(0.0, c.credit_limit - c.balance),
    }


def draft_purchase_order_rule(
    db: Session,
    shop_id: int,
    item_query: str,
    qty: float,
    reason: str = "Manual reorder",
) -> dict[str, Any]:
    if qty <= 0:
        return {"status": "error", "error": "Quantity must be positive."}

    item = resolve_item(db, shop_id, item_query)
    if not item:
        return {"status": "error", "error": f"Item '{item_query}' not found in inventory."}

    total_amount = round(qty * item.unit_price, 2)
    if total_amount > PO_APPROVAL_THRESHOLD_INR:
        po = PurchaseOrder(
            shop_id=shop_id,
            item=item.name,
            qty=qty,
            unit_price=item.unit_price,
            total_amount=total_amount,
            status="pending_approval",
            reason=reason,
        )
        db.add(po)
        db.flush()

        details = json.dumps(
            {
                "po_id": po.id,
                "item": item.name,
                "qty": qty,
                "unit": item.unit,
                "unit_price": item.unit_price,
                "total_amount": total_amount,
                "reason": reason,
            }
        )
        app = Approval(shop_id=shop_id, kind="high_value_po", details=details, status="pending")
        db.add(app)
        db.commit()
        return {
            "status": "pending_approval",
            "po_id": po.id,
            "approval_id": app.id,
            "item": item.name,
            "qty": qty,
            "total_amount": total_amount,
            "message": (
                f"Purchase order #{po.id} for {qty} {item.unit} {item.name} "
                f"(₹{total_amount:.0f}) exceeds ₹{PO_APPROVAL_THRESHOLD_INR:.0f} and requires owner approval."
            ),
        }

    po = PurchaseOrder(
        shop_id=shop_id,
        item=item.name,
        qty=qty,
        unit_price=item.unit_price,
        total_amount=total_amount,
        status="draft",
        reason=reason,
    )
    db.add(po)
    db.commit()
    return {
        "status": "drafted",
        "po_id": po.id,
        "item": item.name,
        "qty": qty,
        "unit": item.unit,
        "total_amount": total_amount,
        "message": f"Drafted PO #{po.id} for {qty} {item.unit} {item.name} (₹{total_amount:.0f}).",
    }


def _check_and_trigger_low_stock(db: Session, shop_id: int, item: InventoryItem) -> dict[str, Any] | None:
    if item.stock_qty < item.low_stock_threshold:
        return draft_purchase_order_rule(
            db,
            shop_id,
            item.name,
            DEFAULT_REORDER_QTY,
            reason=f"Auto-triggered: low stock ({item.stock_qty} {item.unit} < {item.low_stock_threshold})",
        )
    return None


def record_credit_rule(
    db: Session,
    shop_id: int,
    gate: SessionGate,
    customer_id: int,
    item_query: str,
    qty: float,
    amount: float,
    source: str = "voice",
) -> dict[str, Any]:
    if qty <= 0 or amount <= 0:
        return {"status": "error", "error": "Quantity and amount must be positive."}

    if not gate.confirmation_token:
        return {
            "status": "confirmation_required",
            "error": (
                "Confirmation token not set. Read back the customer, item, quantity, "
                "and amount and wait for the user to say 'haan' or 'yes'."
            ),
        }

    cust = db.query(Customer).filter(Customer.shop_id == shop_id, Customer.id == customer_id).first()
    if not cust:
        return {"status": "error", "error": f"Customer ID {customer_id} not found."}

    item = resolve_item(db, shop_id, item_query)
    canonical_item = item.name if item else item_query.strip()

    cutoff = datetime.now(timezone.utc) - timedelta(seconds=DUPLICATE_WINDOW_SECONDS)
    dup = (
        db.query(LedgerEntry)
        .filter(
            LedgerEntry.shop_id == shop_id,
            LedgerEntry.customer_id == customer_id,
            func.lower(LedgerEntry.item) == canonical_item.lower(),
            LedgerEntry.qty == qty,
            LedgerEntry.entry_type == "credit",
            LedgerEntry.created_at >= cutoff,
        )
        .order_by(LedgerEntry.id.desc())
        .first()
    )
    if dup and not gate.duplicate_confirmed:
        gate.pending_duplicate = True
        gate.confirmation_token = False
        return {
            "status": "duplicate_warning",
            "existing_txn_id": dup.id,
            "message": (
                f"Duplicate detected: {cust.name} already has a credit entry (#{dup.id}) "
                f"for {qty} {canonical_item} within the last 5 minutes. Ask the user to confirm."
            ),
        }

    new_balance = cust.balance + amount
    if new_balance > cust.credit_limit:
        details = json.dumps(
            {
                "customer_id": customer_id,
                "customer_name": cust.name,
                "item": canonical_item,
                "qty": qty,
                "amount": amount,
                "current_balance": cust.balance,
                "credit_limit": cust.credit_limit,
                "projected_balance": new_balance,
            }
        )
        app = Approval(
            shop_id=shop_id,
            kind="credit_limit_exceeded",
            details=details,
            status="pending",
        )
        db.add(app)
        db.commit()
        gate.consume()
        return {
            "status": "pending_approval",
            "approval_id": app.id,
            "customer_name": cust.name,
            "current_balance": cust.balance,
            "credit_limit": cust.credit_limit,
            "requested_amount": amount,
            "message": (
                f"Credit limit exceeded for {cust.name} (balance ₹{cust.balance:.0f} + "
                f"₹{amount:.0f} > limit ₹{cust.credit_limit:.0f}). Sent to approval queue (#{app.id})."
            ),
        }

    entry = LedgerEntry(
        shop_id=shop_id,
        customer_id=customer_id,
        item=canonical_item,
        qty=qty,
        amount=amount,
        entry_type="credit",
        source=source,
        status="committed",
    )
    db.add(entry)
    cust.balance = new_balance
    db.flush()

    stock_info = None
    auto_po = None
    if item:
        item.stock_qty = max(0.0, item.stock_qty - qty)
        stock_info = {"item": item.name, "new_stock": item.stock_qty, "unit": item.unit}
        auto_po = _check_and_trigger_low_stock(db, shop_id, item)

    db.commit()
    gate.consume()

    return {
        "status": "committed",
        "txn_id": entry.id,
        "customer_id": customer_id,
        "customer_name": cust.name,
        "item": canonical_item,
        "qty": qty,
        "amount": amount,
        "new_balance": new_balance,
        "stock_update": stock_info,
        "auto_po": auto_po,
        "message": f"Recorded ₹{amount:.0f} credit for {cust.name} ({qty} {canonical_item}). New balance: ₹{new_balance:.0f}.",
    }


def record_payment_rule(
    db: Session,
    shop_id: int,
    customer_id: int,
    amount: float,
    note: str = "Cash payment",
    source: str = "manual",
    gate: SessionGate | None = None,
) -> dict[str, Any]:
    if amount <= 0:
        return {"status": "error", "error": "Payment amount must be positive."}
    if gate is not None and not gate.confirmation_token:
        return {
            "status": "confirmation_required",
            "error": (
                "Confirmation token not set. Read back the customer name and payment amount "
                "and wait for the user to say 'haan' or 'yes'."
            ),
        }
    cust = db.query(Customer).filter(Customer.shop_id == shop_id, Customer.id == customer_id).first()
    if not cust:
        return {"status": "error", "error": f"Customer ID {customer_id} not found."}

    entry = LedgerEntry(
        shop_id=shop_id,
        customer_id=customer_id,
        item=note or "Payment received",
        qty=1.0,
        amount=-amount,
        entry_type="payment",
        source=source,
        status="committed",
    )
    db.add(entry)
    cust.balance = max(0.0, cust.balance - amount)
    db.commit()
    if gate is not None:
        gate.consume()
    return {
        "status": "committed",
        "txn_id": entry.id,
        "customer_id": customer_id,
        "customer_name": cust.name,
        "paid_amount": amount,
        "new_balance": cust.balance,
        "message": f"Recorded payment of ₹{amount:.0f} from {cust.name}. Remaining balance: ₹{cust.balance:.0f}.",
    }


def adjust_stock_rule(
    db: Session,
    shop_id: int,
    gate: SessionGate,
    item_query: str,
    delta: float,
) -> dict[str, Any]:
    if not gate.confirmation_token:
        return {
            "status": "confirmation_required",
            "error": "Confirmation token not set. Read back the stock adjustment and wait for 'haan' or 'yes'.",
        }
    item = resolve_item(db, shop_id, item_query)
    if not item:
        return {"status": "error", "error": f"Item '{item_query}' not found in inventory."}

    prev = item.stock_qty
    item.stock_qty = max(0.0, prev + delta)
    db.commit()
    gate.consume()

    auto_po = _check_and_trigger_low_stock(db, shop_id, item) if delta < 0 else None
    return {
        "status": "committed",
        "item": item.name,
        "previous_stock": prev,
        "delta": delta,
        "new_stock": item.stock_qty,
        "unit": item.unit,
        "auto_po": auto_po,
        "message": f"Updated {item.name} stock from {prev} to {item.stock_qty} {item.unit}.",
    }


def request_approval_rule(db: Session, shop_id: int, kind: str, details: str) -> dict[str, Any]:
    app = Approval(shop_id=shop_id, kind=kind, details=details, status="pending")
    db.add(app)
    db.commit()
    return {
        "status": "pending_approval",
        "approval_id": app.id,
        "kind": kind,
        "message": f"Created approval request #{app.id} ({kind}).",
    }


def undo_transaction_rule(db: Session, shop_id: int, txn_id: int) -> dict[str, Any]:
    orig = (
        db.query(LedgerEntry)
        .filter(LedgerEntry.shop_id == shop_id, LedgerEntry.id == txn_id)
        .first()
    )
    if not orig:
        return {"status": "error", "error": f"Transaction #{txn_id} not found."}
    if orig.entry_type == "reversal":
        return {"status": "error", "error": f"Transaction #{txn_id} is already a reversal entry."}

    existing_rev = (
        db.query(LedgerEntry)
        .filter(LedgerEntry.shop_id == shop_id, LedgerEntry.reversed_txn_id == txn_id)
        .first()
    )
    if existing_rev:
        return {
            "status": "error",
            "error": f"Transaction #{txn_id} was already reversed by entry #{existing_rev.id}.",
        }

    rev = LedgerEntry(
        shop_id=shop_id,
        customer_id=orig.customer_id,
        item=orig.item,
        qty=-orig.qty,
        amount=-orig.amount,
        entry_type="reversal",
        source=orig.source,
        reversed_txn_id=txn_id,
        status="committed",
    )
    db.add(rev)

    cust = db.query(Customer).filter(Customer.shop_id == shop_id, Customer.id == orig.customer_id).first()
    if cust:
        cust.balance = max(0.0, cust.balance - orig.amount)

    if orig.entry_type == "credit":
        item = resolve_item(db, shop_id, orig.item)
        if item:
            item.stock_qty += orig.qty

    db.commit()
    return {
        "status": "reversed",
        "reversal_txn_id": rev.id,
        "reversed_txn_id": txn_id,
        "customer_name": cust.name if cust else "",
        "new_balance": cust.balance if cust else 0.0,
        "message": f"Posted reversing entry #{rev.id} for transaction #{txn_id}. Original entry preserved.",
    }


def summarize_day_rule(db: Session, shop_id: int) -> dict[str, Any]:
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    txns = (
        db.query(LedgerEntry)
        .filter(LedgerEntry.shop_id == shop_id, LedgerEntry.created_at >= today_start)
        .all()
    )
    total_credit = sum(t.amount for t in txns if t.entry_type == "credit")
    total_reversals = sum(abs(t.amount) for t in txns if t.entry_type == "reversal")
    pending_approvals = (
        db.query(func.count(Approval.id))
        .filter(Approval.shop_id == shop_id, Approval.status == "pending")
        .scalar()
        or 0
    )
    low_stock = (
        db.query(InventoryItem)
        .filter(
            InventoryItem.shop_id == shop_id,
            InventoryItem.stock_qty < InventoryItem.low_stock_threshold,
        )
        .all()
    )
    customers = (
        db.query(Customer)
        .filter(Customer.shop_id == shop_id)
        .order_by(Customer.balance.desc())
        .all()
    )
    total_pending_udhaar = sum(c.balance for c in customers)
    return {
        "status": "ok",
        "date": today_start.date().isoformat(),
        "transaction_count": len(txns),
        "total_credit_inr": total_credit,
        "total_reversals_inr": total_reversals,
        "net_credit_inr": total_credit - total_reversals,
        "total_pending_udhaar_inr": total_pending_udhaar,
        "customers_with_pending": [
            {"id": c.id, "name": c.name, "shop_name": c.shop_name, "balance": c.balance}
            for c in customers
            if c.balance > 0
        ],
        "pending_approvals": pending_approvals,
        "low_stock_items": [
            {
                "name": i.name,
                "stock_qty": i.stock_qty,
                "low_stock_threshold": i.low_stock_threshold,
                "unit": i.unit,
            }
            for i in low_stock
        ],
    }


def get_khata_summary_rule(db: Session, shop_id: int) -> dict[str, Any]:
    """Return total pending udhaar across all customers and per-customer breakdown."""
    customers = (
        db.query(Customer)
        .filter(Customer.shop_id == shop_id)
        .order_by(Customer.balance.desc())
        .all()
    )
    total_pending = sum(c.balance for c in customers)
    pending_list = [
        {
            "id": c.id,
            "name": c.name,
            "shop_name": c.shop_name,
            "phone": c.phone,
            "balance": c.balance,
            "credit_limit": c.credit_limit,
        }
        for c in customers
        if c.balance > 0
    ]
    return {
        "status": "ok",
        "total_customers": len(customers),
        "customers_owing_count": len(pending_list),
        "total_pending_udhaar_inr": total_pending,
        "pending_customers": pending_list,
        "message": f"Total pending udhaar across {len(pending_list)} customers is ₹{total_pending:.0f}.",
    }


def resolve_approval_rule(db: Session, shop_id: int, approval_id: int, decision: str) -> dict[str, Any]:
    if decision not in ("approved", "rejected"):
        return {"status": "error", "error": "Decision must be 'approved' or 'rejected'."}

    app = db.query(Approval).filter(Approval.shop_id == shop_id, Approval.id == approval_id).first()
    if not app:
        return {"status": "error", "error": f"Approval #{approval_id} not found."}
    if app.status != "pending":
        return {"status": "error", "error": f"Approval #{approval_id} is already {app.status}."}

    app.status = decision
    app.resolved_at = datetime.now(timezone.utc)
    details = json.loads(app.details) if app.details.startswith("{") else {"raw": app.details}

    extra: dict[str, Any] = {}
    if app.kind == "credit_limit_exceeded" and decision == "approved":
        cid = int(details["customer_id"])
        amt = float(details["amount"])
        qty = float(details["qty"])
        item_name = str(details["item"])
        entry = LedgerEntry(
            shop_id=shop_id,
            customer_id=cid,
            item=item_name,
            qty=qty,
            amount=amt,
            entry_type="credit",
            source="voice",
            status="committed",
        )
        db.add(entry)
        cust = db.query(Customer).filter(Customer.shop_id == shop_id, Customer.id == cid).first()
        if cust:
            cust.balance += amt
        item = resolve_item(db, shop_id, item_name)
        if item:
            item.stock_qty = max(0.0, item.stock_qty - qty)
            extra["auto_po"] = _check_and_trigger_low_stock(db, shop_id, item)
        db.flush()
        extra["txn_id"] = entry.id

    elif app.kind == "high_value_po":
        po_id = details.get("po_id")
        if po_id:
            po = db.query(PurchaseOrder).filter(PurchaseOrder.shop_id == shop_id, PurchaseOrder.id == po_id).first()
            if po:
                po.status = decision
                extra["po_id"] = po_id

    db.commit()
    return {
        "status": decision,
        "approval_id": approval_id,
        "kind": app.kind,
        "details": details,
        **extra,
    }
