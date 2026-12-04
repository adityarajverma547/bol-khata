"""Gemini function-calling tool wrappers and action logger (SQLAlchemy, multi-tenant)."""

from __future__ import annotations

import json
import time
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentAction
from app.rules import (
    SessionGate,
    adjust_stock_rule,
    create_customer_rule,
    draft_purchase_order_rule,
    find_customers,
    get_customer_balance,
    get_khata_summary_rule,
    record_credit_rule,
    record_payment_rule,
    request_approval_rule,
    summarize_day_rule,
    undo_transaction_rule,
    update_customer_rule,
)


def _derive_action_status(result: dict[str, Any]) -> str:
    st = result.get("status", "")
    if st in ("pending_approval", "confirmation_required", "duplicate_warning"):
        return "waiting for human"
    if st in ("rejected",):
        return "rejected"
    if st in ("error",):
        return "blocked"
    return "done"


def _summarize_tool_result(tool_name: str, args: dict[str, Any], result: dict[str, Any]) -> str:
    if "message" in result:
        return str(result["message"])
    if tool_name == "find_customer":
        matches = result.get("matches", [])
        return f"Found {len(matches)} customer(s) for '{args.get('name', '')}'"
    if tool_name == "get_balance":
        return f"{result.get('name', 'Customer')}: balance ₹{result.get('balance', 0):.0f} / limit ₹{result.get('credit_limit', 0):.0f}"
    if tool_name == "summarize_day":
        return f"{result.get('transaction_count', 0)} txns today, net ₹{result.get('net_credit_inr', 0):.0f}"
    return json.dumps(result)[:160]


def execute_tool(
    db: Session,
    shop_id: int,
    gate: SessionGate,
    tool_name: str,
    args: dict[str, Any],
    source: str = "voice",
    transcript: str = "",
) -> tuple[dict[str, Any], dict[str, Any]]:
    t0 = time.perf_counter()

    if tool_name == "find_customer":
        matches = find_customers(db, shop_id, str(args.get("name", "")))
        result = {
            "status": "ok",
            "count": len(matches),
            "matches": matches,
            "disambiguation_needed": len(matches) > 1,
        }
    elif tool_name == "create_customer":
        result = create_customer_rule(
            db=db,
            shop_id=shop_id,
            name=str(args.get("name", "")),
            shop_name=str(args.get("shop_name", "")),
            phone=str(args.get("phone", "")),
            credit_limit=float(args.get("credit_limit", 5000.0)),
        )
    elif tool_name == "update_customer":
        result = update_customer_rule(
            db=db,
            shop_id=shop_id,
            customer_id=int(args["customer_id"]),
            name=args.get("name"),
            shop_name=args.get("shop_name"),
            phone=args.get("phone"),
            credit_limit=float(args["credit_limit"]) if args.get("credit_limit") is not None else None,
        )
    elif tool_name == "get_balance":
        result = get_customer_balance(db, shop_id, int(args["customer_id"]))
    elif tool_name == "record_credit":
        result = record_credit_rule(
            db=db,
            shop_id=shop_id,
            gate=gate,
            customer_id=int(args["customer_id"]),
            item_query=str(args["item"]),
            qty=float(args["qty"]),
            amount=float(args["amount"]),
            source=source,
        )
    elif tool_name == "record_payment":
        result = record_payment_rule(
            db=db,
            shop_id=shop_id,
            customer_id=int(args["customer_id"]),
            amount=float(args["amount"]),
            note=str(args.get("note", "Cash/UPI payment")),
            source=source,
            gate=gate,
        )
    elif tool_name == "adjust_stock":
        result = adjust_stock_rule(
            db=db,
            shop_id=shop_id,
            gate=gate,
            item_query=str(args["item"]),
            delta=float(args["delta"]),
        )
    elif tool_name == "draft_purchase_order":
        result = draft_purchase_order_rule(
            db=db,
            shop_id=shop_id,
            item_query=str(args["item"]),
            qty=float(args["qty"]),
        )
    elif tool_name == "request_approval":
        result = request_approval_rule(
            db=db,
            shop_id=shop_id,
            kind=str(args.get("kind", "manual_review")),
            details=str(args.get("details", "")),
        )
    elif tool_name == "undo_transaction":
        result = undo_transaction_rule(db=db, shop_id=shop_id, txn_id=int(args["txn_id"]))
    elif tool_name == "summarize_day":
        result = summarize_day_rule(db=db, shop_id=shop_id)
    elif tool_name == "get_khata_summary":
        result = get_khata_summary_rule(db=db, shop_id=shop_id)
    else:
        result = {"status": "error", "error": f"Unknown tool: {tool_name}"}

    latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    status = _derive_action_status(result)
    summary = _summarize_tool_result(tool_name, args, result)
    human_intervention = status == "waiting for human"

    act = AgentAction(
        shop_id=shop_id,
        tool_name=tool_name,
        args_json=json.dumps(args),
        status=status,
        summary=summary,
        transcript=transcript[:500],
        human_intervention=human_intervention,
        latency_ms=latency_ms,
    )
    db.add(act)
    db.commit()

    log_entry = {
        "id": act.id,
        "tool_name": tool_name,
        "args": args,
        "status": status,
        "summary": summary,
        "transcript": act.transcript,
        "human_intervention": human_intervention,
        "latency_ms": latency_ms,
        "created_at": act.created_at.isoformat() if act.created_at else "",
    }
    return result, log_entry
