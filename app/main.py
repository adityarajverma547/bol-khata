"""FastAPI entry point for Bol-Khata (multi-tenant, JWT cookie auth, SPA serving)."""

from __future__ import annotations

from collections import defaultdict
import json
from typing import Any

from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response, WebSocket, status
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.auth import (
    clear_session_cookie,
    get_current_context,
    hash_password,
    issue_session_cookie,
    resolve_auth_from_token,
    verify_password,
)
from app.config import (
    COOKIE_NAME,
    FRONTEND_DIST_DIR,
    GEMINI_API_KEY,
    GEMINI_LIVE_MODEL,
    PORT,
    STATIC_DIR,
    WS_MAX_CONNECTIONS_PER_IP,
)
from app.database import SessionLocal, get_db, init_schema
from app.live_proxy import LiveProxySession
from app.models import Customer, InventoryItem, Shop, User
from app.repositories.sqlalchemy_repo import SQLAlchemyKhataRepository
from app.rules import (
    SessionGate,
    record_credit_rule,
    record_payment_rule,
    resolve_approval_rule,
    undo_transaction_rule,
)
from app.seed import ensure_demo_account, reset_demo_shop

app = FastAPI(title="Bol-Khata", version="2.0.0")
init_schema()

# Active WebSocket sessions grouped by shop_id
active_sessions: dict[int, set[LiveProxySession]] = defaultdict(set)
ip_connections: dict[str, int] = defaultdict(int)


class SignUpRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(min_length=1, max_length=120)
    shop_name: str = Field(min_length=1, max_length=160)
    preferred_language: str = "Hinglish"


class SignInRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ApprovalDecision(BaseModel):
    decision: str


class ManualCreditRequest(BaseModel):
    item: str = Field(min_length=1, max_length=120)
    qty: float = Field(gt=0)
    amount: float = Field(gt=0)


class ManualPaymentRequest(BaseModel):
    amount: float = Field(gt=0)
    note: str = "Cash payment"


class InventoryCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    aliases: str = ""
    unit: str = Field(min_length=1, max_length=32)
    unit_price: float = Field(gt=0)
    stock_qty: float = Field(ge=0)
    low_stock_threshold: float = Field(ge=0, default=10.0)


class InventoryAdjustRequest(BaseModel):
    delta: float


class CustomerCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    shop_name: str = Field(default="", max_length=160)
    phone: str = Field(default="", max_length=32)
    credit_limit: float = Field(gt=0, default=5000.0)
    opening_balance: float = Field(ge=0, default=0.0)


async def broadcast_shop_state(shop_id: int) -> None:
    db = SessionLocal()
    try:
        repo = SQLAlchemyKhataRepository(db)
        state = repo.get_dashboard_state(shop_id)
    finally:
        db.close()

    for sess in list(active_sessions.get(shop_id, ())):
        await sess.send_json({"type": "state", "state": state})


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "api_key_configured": bool(GEMINI_API_KEY),
        "model": GEMINI_LIVE_MODEL,
    }


# ---------------- AUTH ENDPOINTS ----------------


@app.post("/api/auth/signup")
def signup(body: SignUpRequest, response: Response, db: Session = Depends(get_db)) -> dict[str, Any]:
    repo = SQLAlchemyKhataRepository(db)
    if repo.get_user_by_email(body.email):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user, shop = repo.create_user_with_shop(
        email=body.email,
        password_hash=hash_password(body.password),
        full_name=body.full_name,
        shop_name=body.shop_name,
        preferred_language=body.preferred_language,
    )
    issue_session_cookie(db, response, user["id"], shop["id"])
    return {"user": user, "shop": shop}


@app.post("/api/auth/signin")
def signin(body: SignInRequest, response: Response, db: Session = Depends(get_db)) -> dict[str, Any]:
    repo = SQLAlchemyKhataRepository(db)
    user = repo.get_user_by_email(body.email)
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    shop = repo.get_shop_for_user(user["id"])
    if not shop:
        raise HTTPException(status_code=500, detail="Shop profile missing for user.")
    issue_session_cookie(db, response, user["id"], shop["id"])
    safe_user = {k: v for k, v in user.items() if k != "password_hash"}
    return {"user": safe_user, "shop": shop}


@app.post("/api/auth/demo")
def demo_signin(response: Response, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Log into the sandbox demo shop without requiring sign-up."""
    user, shop = ensure_demo_account(db)
    issue_session_cookie(db, response, user.id, shop.id)
    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "is_demo": user.is_demo,
        },
        "shop": {
            "id": shop.id,
            "name": shop.name,
            "preferred_language": shop.preferred_language,
        },
    }


@app.post("/api/auth/signout")
def signout(
    response: Response,
    bk_session: str | None = Cookie(default=None),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    clear_session_cookie(db, response, bk_session)
    return {"status": "signed_out"}


@app.get("/api/auth/me")
def me(ctx: tuple[User, Shop] = Depends(get_current_context)) -> dict[str, Any]:
    user, shop = ctx
    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "is_demo": user.is_demo,
        },
        "shop": {
            "id": shop.id,
            "name": shop.name,
            "preferred_language": shop.preferred_language,
        },
    }


# ---------------- SHOP DATA ENDPOINTS ----------------


@app.get("/api/state")
def get_state(
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    repo = SQLAlchemyKhataRepository(db)
    return repo.get_dashboard_state(shop.id)


@app.post("/api/reset")
async def reset_store(
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    reset_demo_shop(db, shop.id)
    await broadcast_shop_state(shop.id)
    repo = SQLAlchemyKhataRepository(db)
    return {"status": "reset", "state": repo.get_dashboard_state(shop.id)}


@app.get("/api/customers")
def list_customers(
    q: str = "",
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    repo = SQLAlchemyKhataRepository(db)
    return {"customers": repo.list_customers(shop.id, q)}


@app.post("/api/customers")
async def create_customer(
    body: CustomerCreateRequest,
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    cust = Customer(
        shop_id=shop.id,
        name=body.name.strip(),
        shop_name=body.shop_name.strip() or "Walk-in Customer",
        phone=body.phone.strip(),
        credit_limit=body.credit_limit,
        balance=body.opening_balance,
    )
    db.add(cust)
    db.commit()
    await broadcast_shop_state(shop.id)
    repo = SQLAlchemyKhataRepository(db)
    return {"customer_id": cust.id, "state": repo.get_dashboard_state(shop.id)}


@app.get("/api/customers/{customer_id}")
def get_customer_detail(
    customer_id: int,
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    repo = SQLAlchemyKhataRepository(db)
    cust = repo.get_customer(shop.id, customer_id)
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found.")
    entries = repo.list_customer_ledger(shop.id, customer_id)
    return {"customer": cust, "entries": entries}


@app.post("/api/customers/{customer_id}/credit")
async def add_manual_credit(
    customer_id: int,
    body: ManualCreditRequest,
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    gate = SessionGate(confirmation_token=True, duplicate_confirmed=True)
    result = record_credit_rule(
        db=db,
        shop_id=shop.id,
        gate=gate,
        customer_id=customer_id,
        item_query=body.item,
        qty=body.qty,
        amount=body.amount,
        source="manual",
    )
    if result.get("status") == "error":
        raise HTTPException(status_code=400, detail=result["error"])
    await broadcast_shop_state(shop.id)
    repo = SQLAlchemyKhataRepository(db)
    return {"result": result, "state": repo.get_dashboard_state(shop.id)}


@app.post("/api/customers/{customer_id}/payment")
async def add_manual_payment(
    customer_id: int,
    body: ManualPaymentRequest,
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    result = record_payment_rule(
        db=db,
        shop_id=shop.id,
        customer_id=customer_id,
        amount=body.amount,
        note=body.note,
        source="manual",
    )
    if result.get("status") == "error":
        raise HTTPException(status_code=400, detail=result["error"])
    await broadcast_shop_state(shop.id)
    repo = SQLAlchemyKhataRepository(db)
    return {"result": result, "state": repo.get_dashboard_state(shop.id)}


@app.post("/api/ledger/{txn_id}/undo")
async def undo_ledger_entry(
    txn_id: int,
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    result = undo_transaction_rule(db, shop.id, txn_id)
    if result.get("status") == "error":
        raise HTTPException(status_code=400, detail=result["error"])
    await broadcast_shop_state(shop.id)
    repo = SQLAlchemyKhataRepository(db)
    return {"result": result, "state": repo.get_dashboard_state(shop.id)}


@app.post("/api/approvals/{approval_id}/resolve")
async def resolve_approval(
    approval_id: int,
    body: ApprovalDecision,
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    result = resolve_approval_rule(db, shop.id, approval_id, body.decision)
    if result.get("status") == "error":
        raise HTTPException(status_code=400, detail=result["error"])

    await broadcast_shop_state(shop.id)
    summary = f"Kind: {result.get('kind')}, Details: {json.dumps(result.get('details', {}))}"
    for sess in list(active_sessions.get(shop.id, ())):
        await sess.notify_approval_outcome(approval_id, body.decision, summary)

    repo = SQLAlchemyKhataRepository(db)
    return {"result": result, "state": repo.get_dashboard_state(shop.id)}


@app.post("/api/inventory")
async def create_inventory_item(
    body: InventoryCreateRequest,
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    existing = (
        db.query(InventoryItem)
        .filter(InventoryItem.shop_id == shop.id, InventoryItem.name.ilike(body.name.strip()))
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail=f"Item '{body.name.strip()}' already exists.")

    item = InventoryItem(
        shop_id=shop.id,
        name=body.name.strip(),
        aliases=body.aliases.strip(),
        unit=body.unit.strip(),
        unit_price=body.unit_price,
        stock_qty=body.stock_qty,
        low_stock_threshold=body.low_stock_threshold,
    )
    db.add(item)
    db.commit()
    await broadcast_shop_state(shop.id)
    repo = SQLAlchemyKhataRepository(db)
    return {"item_id": item.id, "state": repo.get_dashboard_state(shop.id)}


@app.post("/api/inventory/{item_id}/adjust")
async def adjust_inventory_manual(
    item_id: int,
    body: InventoryAdjustRequest,
    ctx: tuple[User, Shop] = Depends(get_current_context),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _, shop = ctx
    item = (
        db.query(InventoryItem)
        .filter(InventoryItem.shop_id == shop.id, InventoryItem.id == item_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found.")
    item.stock_qty = max(0.0, item.stock_qty + body.delta)
    db.commit()
    await broadcast_shop_state(shop.id)
    repo = SQLAlchemyKhataRepository(db)
    return {"stock_qty": item.stock_qty, "state": repo.get_dashboard_state(shop.id)}


# ---------------- VOICE WEBSOCKET (AUTH + RATE LIMIT) ----------------


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    client_ip = websocket.client.host if websocket.client else "unknown"
    if ip_connections[client_ip] >= WS_MAX_CONNECTIONS_PER_IP:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Too many connections")
        return

    token = websocket.cookies.get(COOKIE_NAME)
    db = SessionLocal()
    try:
        ctx = resolve_auth_from_token(db, token)
        if not ctx:
            # Allow sandbox demo connection if ?demo=1 is passed (for landing try-it / demo mode)
            if websocket.query_params.get("demo") == "1":
                user, shop = ensure_demo_account(db)
            else:
                await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Unauthorized")
                return
        else:
            user, shop = ctx

        shop_id = shop.id
        repo = SQLAlchemyKhataRepository(db)
        initial_state = repo.get_dashboard_state(shop_id)
    finally:
        db.close()

    await websocket.accept()
    ip_connections[client_ip] += 1
    proxy = LiveProxySession(websocket, shop_id, broadcast_shop_state)
    active_sessions[shop_id].add(proxy)
    try:
        await proxy.send_json({"type": "state", "state": initial_state})
        await proxy.run()
    finally:
        active_sessions[shop_id].discard(proxy)
        ip_connections[client_ip] = max(0, ip_connections[client_ip] - 1)


# ---------------- STATIC & REACT SPA SERVING ----------------


if (FRONTEND_DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")), name="assets")

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/sw.js")
def serve_sw() -> FileResponse:
    sw_path = FRONTEND_DIST_DIR / "sw.js"
    if sw_path.exists():
        return FileResponse(str(sw_path), media_type="application/javascript")
    return FileResponse(str(STATIC_DIR / "sw.js"), media_type="application/javascript")


@app.get("/manifest.json")
def serve_manifest() -> FileResponse:
    m_path = FRONTEND_DIST_DIR / "manifest.json"
    if m_path.exists():
        return FileResponse(str(m_path), media_type="application/manifest+json")
    return FileResponse(str(STATIC_DIR / "manifest.json"), media_type="application/manifest+json")


@app.get("/{full_path:path}")
def serve_spa(full_path: str) -> FileResponse:
    if full_path.startswith("api/") or full_path == "ws":
        raise HTTPException(status_code=404, detail="Not found")
    if FRONTEND_DIST_DIR.exists():
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
    return FileResponse(str(STATIC_DIR / "index.html"))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=PORT, reload=False)
