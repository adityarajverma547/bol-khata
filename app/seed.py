"""Seed script for demo shop and new-shop starter data."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.models import Customer, InventoryItem, LedgerEntry, Shop, User

DEMO_EMAIL = "demo@bolkhata.in"
DEMO_PASSWORD = "demo-password-2026"

SEED_CUSTOMERS = [
    ("Rajesh Sharma", "Sharma Kirana, Sector 4", "+91 98101 11223", 5000.0, 1200.0),
    ("Vikram Sharma", "Sharma Sweets, Main Market", "+91 98102 44556", 3000.0, 2400.0),
    ("Meena Devi", "Meena General Store", "+91 98103 77889", 4000.0, 500.0),
    ("Murugan Stores", "Murugan Provision, Anna Nagar", "+91 98401 22334", 8000.0, 1500.0),
    ("Anand Traders", "Anand Wholesale", "+91 98201 55667", 15000.0, 3200.0),
    ("Karthik Provision", "Karthik Supermart, T. Nagar", "+91 98402 99001", 6000.0, 0.0),
]

SEED_INVENTORY = [
    ("cheeni", "sugar,sakkarai,chini", "kg", 45.0, 25.0, 10.0),
    ("atta", "wheat flour,aata,godhumai", "kg", 40.0, 50.0, 15.0),
    ("Maggi", "maggi,noodles,maggie", "pack", 14.0, 80.0, 20.0),
    ("chawal", "rice,arisi,basmati", "kg", 65.0, 40.0, 12.0),
    ("tel", "oil,cooking oil,ennai,sunflower oil", "litre", 140.0, 18.0, 8.0),
    ("dal", "toor dal,paruppu,lentils", "kg", 130.0, 22.0, 8.0),
    ("chai patti", "tea,tea powder,chai", "pack", 120.0, 15.0, 5.0),
    ("namak", "salt,uppu,tata salt", "pack", 28.0, 45.0, 10.0),
    ("biscuit", "parle-g,biscuits,biskut", "pack", 10.0, 100.0, 25.0),
    ("sabun", "soap,lifebuoy,lux,soapu", "bar", 35.0, 30.0, 10.0),
]


def seed_shop_data(db: Session, shop_id: int) -> None:
    """Populate a shop with starter customers, inventory, and sample ledger history."""
    customers: list[Customer] = []
    for name, shop_name, phone, limit, bal in SEED_CUSTOMERS:
        c = Customer(
            shop_id=shop_id,
            name=name,
            shop_name=shop_name,
            phone=phone,
            credit_limit=limit,
            balance=bal,
        )
        db.add(c)
        customers.append(c)

    for name, aliases, unit, price, qty, thresh in SEED_INVENTORY:
        db.add(
            InventoryItem(
                shop_id=shop_id,
                name=name,
                aliases=aliases,
                unit=unit,
                unit_price=price,
                stock_qty=qty,
                low_stock_threshold=thresh,
            )
        )
    db.flush()

    # Sample historical ledger entries (older than 5 min so demo duplicate test isn't triggered prematurely)
    past = datetime.now(timezone.utc) - timedelta(days=1)
    history = [
        (customers[0].id, "atta", 10.0, 400.0, "credit", "voice", past),
        (customers[0].id, "tel", 5.0, 700.0, "credit", "voice", past + timedelta(hours=1)),
        (customers[0].id, "Opening balance", 1.0, 100.0, "credit", "manual", past + timedelta(hours=2)),
        (customers[1].id, "tel", 15.0, 2100.0, "credit", "voice", past),
        (customers[1].id, "cheeni", 6.0, 300.0, "credit", "chat", past + timedelta(hours=3)),
        (customers[3].id, "chawal", 20.0, 1300.0, "credit", "voice", past),
        (customers[3].id, "chai patti", 2.0, 200.0, "credit", "manual", past + timedelta(hours=4)),
    ]
    for cid, item, qty, amt, etype, src, ts in history:
        db.add(
            LedgerEntry(
                shop_id=shop_id,
                customer_id=cid,
                item=item,
                qty=qty,
                amount=amt,
                entry_type=etype,
                source=src,
                status="committed",
                created_at=ts,
            )
        )
    db.commit()


def ensure_demo_account(db: Session) -> tuple[User, Shop]:
    """Return or create the sandbox demo user and shop."""
    user = db.query(User).filter(User.email == DEMO_EMAIL).first()
    if user:
        shop = db.query(Shop).filter(Shop.owner_id == user.id).first()
        if shop:
            return user, shop

    if not user:
        user = User(
            email=DEMO_EMAIL,
            password_hash=hash_password(DEMO_PASSWORD),
            full_name="Aarav Gupta (Demo)",
            is_demo=True,
        )
        db.add(user)
        db.flush()

    shop = Shop(
        owner_id=user.id,
        name="Gupta Kirana & General Store",
        preferred_language="Hinglish",
    )
    db.add(shop)
    db.flush()
    seed_shop_data(db, shop.id)
    return user, shop


def reset_demo_shop(db: Session, shop_id: int) -> None:
    """Clear and re-seed a shop's transactional data."""
    from app.models import AgentAction, Approval, PurchaseOrder

    db.query(AgentAction).filter(AgentAction.shop_id == shop_id).delete()
    db.query(Approval).filter(Approval.shop_id == shop_id).delete()
    db.query(PurchaseOrder).filter(PurchaseOrder.shop_id == shop_id).delete()
    db.query(LedgerEntry).filter(LedgerEntry.shop_id == shop_id).delete()
    db.query(InventoryItem).filter(InventoryItem.shop_id == shop_id).delete()
    db.query(Customer).filter(Customer.shop_id == shop_id).delete()
    db.commit()
    seed_shop_data(db, shop_id)
