"""SQLAlchemy implementation of KhataRepository."""

from __future__ import annotations

import json
from typing import Any
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import GEMINI_API_KEY, GEMINI_LIVE_MODEL
from app.models import (
    AgentAction,
    Approval,
    Customer,
    InventoryItem,
    LedgerEntry,
    PurchaseOrder,
    Shop,
    User,
)
from app.seed import seed_shop_data


def _iso(dt) -> str:
    return dt.isoformat() if dt else ""


class SQLAlchemyKhataRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        u = self.db.query(User).filter(func.lower(User.email) == email.strip().lower()).first()
        if not u:
            return None
        return {
            "id": u.id,
            "email": u.email,
            "password_hash": u.password_hash,
            "full_name": u.full_name,
            "is_demo": u.is_demo,
        }

    def get_user_by_id(self, user_id: int) -> dict[str, Any] | None:
        u = self.db.get(User, user_id)
        if not u:
            return None
        return {
            "id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "is_demo": u.is_demo,
        }

    def create_user_with_shop(
        self,
        email: str,
        password_hash: str,
        full_name: str,
        shop_name: str,
        preferred_language: str,
        is_demo: bool = False,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        u = User(
            email=email.strip().lower(),
            password_hash=password_hash,
            full_name=full_name.strip(),
            is_demo=is_demo,
        )
        self.db.add(u)
        self.db.flush()

        s = Shop(
            owner_id=u.id,
            name=shop_name.strip(),
            preferred_language=preferred_language or "Hinglish",
        )
        self.db.add(s)
        self.db.flush()
        seed_shop_data(self.db, s.id)

        return (
            {"id": u.id, "email": u.email, "full_name": u.full_name, "is_demo": u.is_demo},
            {"id": s.id, "name": s.name, "preferred_language": s.preferred_language},
        )

    def get_shop_for_user(self, user_id: int) -> dict[str, Any] | None:
        s = self.db.query(Shop).filter(Shop.owner_id == user_id).first()
        if not s:
            return None
        return {"id": s.id, "name": s.name, "preferred_language": s.preferred_language}

    def list_customers(self, shop_id: int, query: str = "") -> list[dict[str, Any]]:
        q = self.db.query(Customer).filter(Customer.shop_id == shop_id)
        if query.strip():
            like = f"%{query.strip().lower()}%"
            q = q.filter(
                func.lower(Customer.name).like(like) | func.lower(Customer.shop_name).like(like)
            )
        rows = q.order_by(Customer.id).all()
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

    def get_customer(self, shop_id: int, customer_id: int) -> dict[str, Any] | None:
        c = (
            self.db.query(Customer)
            .filter(Customer.shop_id == shop_id, Customer.id == customer_id)
            .first()
        )
        if not c:
            return None
        return {
            "id": c.id,
            "name": c.name,
            "shop_name": c.shop_name,
            "phone": c.phone,
            "credit_limit": c.credit_limit,
            "balance": c.balance,
            "available_credit": max(0.0, c.credit_limit - c.balance),
        }

    def list_customer_ledger(self, shop_id: int, customer_id: int, limit: int = 100) -> list[dict[str, Any]]:
        rows = (
            self.db.query(LedgerEntry)
            .filter(LedgerEntry.shop_id == shop_id, LedgerEntry.customer_id == customer_id)
            .order_by(LedgerEntry.id.desc())
            .limit(limit)
            .all()
        )
        reversed_ids = {
            r.reversed_txn_id
            for r in rows
            if r.reversed_txn_id is not None
        }
        return [
            {
                "id": r.id,
                "customer_id": r.customer_id,
                "item": r.item,
                "qty": r.qty,
                "amount": r.amount,
                "entry_type": r.entry_type,
                "source": r.source,
                "reversed_txn_id": r.reversed_txn_id,
                "is_reversed": r.id in reversed_ids,
                "status": r.status,
                "created_at": _iso(r.created_at),
            }
            for r in rows
        ]

    def list_inventory(self, shop_id: int) -> list[dict[str, Any]]:
        rows = (
            self.db.query(InventoryItem)
            .filter(InventoryItem.shop_id == shop_id)
            .order_by(InventoryItem.id)
            .all()
        )
        return [
            {
                "id": i.id,
                "name": i.name,
                "aliases": i.aliases,
                "unit": i.unit,
                "unit_price": i.unit_price,
                "stock_qty": i.stock_qty,
                "low_stock_threshold": i.low_stock_threshold,
            }
            for i in rows
        ]

    def resolve_item(self, shop_id: int, item_query: str) -> dict[str, Any] | None:
        q = item_query.strip().lower()
        items = self.list_inventory(shop_id)
        for i in items:
            if i["name"].lower() == q:
                return i
        for i in items:
            aliases = [a.strip().lower() for a in i["aliases"].split(",") if a.strip()]
            if q in aliases or q in i["name"].lower():
                return i
        for i in items:
            aliases = [a.strip().lower() for a in i["aliases"].split(",") if a.strip()]
            if any(q in a or a in q for a in aliases):
                return i
        return None

    def list_approvals(self, shop_id: int) -> list[dict[str, Any]]:
        rows = (
            self.db.query(Approval)
            .filter(Approval.shop_id == shop_id)
            .order_by(Approval.id.desc())
            .limit(40)
            .all()
        )
        out = []
        for a in rows:
            try:
                parsed = json.loads(a.details)
            except Exception:
                parsed = {"raw": a.details}
            out.append(
                {
                    "id": a.id,
                    "kind": a.kind,
                    "details": a.details,
                    "details_parsed": parsed,
                    "status": a.status,
                    "created_at": _iso(a.created_at),
                    "resolved_at": _iso(a.resolved_at),
                }
            )
        return out

    def list_actions(self, shop_id: int, limit: int = 50) -> list[dict[str, Any]]:
        rows = (
            self.db.query(AgentAction)
            .filter(AgentAction.shop_id == shop_id)
            .order_by(AgentAction.id.desc())
            .limit(limit)
            .all()
        )
        out = []
        for a in rows:
            try:
                args = json.loads(a.args_json)
            except Exception:
                args = {}
            out.append(
                {
                    "id": a.id,
                    "tool_name": a.tool_name,
                    "args": args,
                    "status": a.status,
                    "summary": a.summary,
                    "transcript": a.transcript,
                    "human_intervention": a.human_intervention,
                    "latency_ms": a.latency_ms,
                    "created_at": _iso(a.created_at),
                }
            )
        return out

    def list_purchase_orders(self, shop_id: int, limit: int = 20) -> list[dict[str, Any]]:
        rows = (
            self.db.query(PurchaseOrder)
            .filter(PurchaseOrder.shop_id == shop_id)
            .order_by(PurchaseOrder.id.desc())
            .limit(limit)
            .all()
        )
        return [
            {
                "id": p.id,
                "item": p.item,
                "qty": p.qty,
                "unit_price": p.unit_price,
                "total_amount": p.total_amount,
                "status": p.status,
                "reason": p.reason,
                "created_at": _iso(p.created_at),
            }
            for p in rows
        ]

    def get_dashboard_state(self, shop_id: int) -> dict[str, Any]:
        customers = self.list_customers(shop_id)
        inventory = self.list_inventory(shop_id)
        approvals = self.list_approvals(shop_id)
        actions = self.list_actions(shop_id)
        purchase_orders = self.list_purchase_orders(shop_id)

        automated_count = (
            self.db.query(func.count(AgentAction.id))
            .filter(AgentAction.shop_id == shop_id, AgentAction.status == "done")
            .scalar()
            or 0
        )
        human_needed_count = (
            self.db.query(func.count(Approval.id))
            .filter(Approval.shop_id == shop_id, Approval.status == "pending")
            .scalar()
            or 0
        )

        return {
            "api_key_configured": bool(GEMINI_API_KEY),
            "model": GEMINI_LIVE_MODEL,
            "customers": customers,
            "inventory": inventory,
            "approvals": approvals,
            "actions": actions,
            "purchase_orders": purchase_orders,
            "counters": {
                "automated": automated_count,
                "needing_human": human_needed_count,
            },
        }
