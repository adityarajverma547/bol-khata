"""SQLite storage and seed data for Bol-Khata."""

import sqlite3
from datetime import datetime, timezone
from typing import Any


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_connection(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    credit_limit REAL NOT NULL,
    balance REAL NOT NULL DEFAULT 0.0
);

CREATE TABLE IF NOT EXISTS inventory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    aliases TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL,
    unit_price REAL NOT NULL,
    stock_qty REAL NOT NULL,
    low_stock_threshold REAL NOT NULL DEFAULT 10.0
);

CREATE TABLE IF NOT EXISTS ledger_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    item TEXT NOT NULL,
    qty REAL NOT NULL,
    amount REAL NOT NULL,
    entry_type TEXT NOT NULL CHECK(entry_type IN ('credit', 'payment', 'reversal')),
    reversed_txn_id INTEGER,
    status TEXT NOT NULL DEFAULT 'committed',
    created_at TEXT NOT NULL,
    FOREIGN KEY(customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item TEXT NOT NULL,
    qty REAL NOT NULL,
    unit_price REAL NOT NULL,
    total_amount REAL NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('draft', 'pending_approval', 'approved', 'rejected')),
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approvals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
    created_at TEXT NOT NULL,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS action_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tool_name TEXT NOT NULL,
    args_json TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('done', 'waiting for human', 'rejected', 'blocked')),
    summary TEXT NOT NULL,
    latency_ms REAL NOT NULL DEFAULT 0.0,
    created_at TEXT NOT NULL
);
"""

SEED_CUSTOMERS = [
    ("Rajesh Sharma", "Sharma Kirana, Sector 4", "98101-11223", 5000.0, 1200.0),
    ("Vikram Sharma", "Sharma Sweets, Main Market", "98102-44556", 3000.0, 2400.0),
    ("Meena Devi", "Meena General Store", "98103-77889", 4000.0, 500.0),
    ("Murugan Stores", "Murugan Provision, Anna Nagar", "98401-22334", 8000.0, 1500.0),
    ("Anand Traders", "Anand Wholesale", "98201-55667", 15000.0, 3200.0),
    ("Karthik Provision", "Karthik Supermart, T. Nagar", "98402-99001", 6000.0, 800.0),
]

# (name, aliases, unit, unit_price, stock_qty, low_stock_threshold)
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


def init_db(conn: sqlite3.Connection, seed: bool = True) -> None:
    conn.executescript(SCHEMA_SQL)
    if seed:
        cur = conn.execute("SELECT COUNT(*) FROM customers")
        if cur.fetchone()[0] == 0:
            conn.executemany(
                "INSERT INTO customers (name, shop_name, phone, credit_limit, balance) VALUES (?, ?, ?, ?, ?)",
                SEED_CUSTOMERS,
            )
        cur = conn.execute("SELECT COUNT(*) FROM inventory")
        if cur.fetchone()[0] == 0:
            conn.executemany(
                "INSERT INTO inventory (name, aliases, unit, unit_price, stock_qty, low_stock_threshold) VALUES (?, ?, ?, ?, ?, ?)",
                SEED_INVENTORY,
            )
    conn.commit()


def reset_db(conn: sqlite3.Connection) -> None:
    """Clear transactional tables and re-seed customers & inventory."""
    conn.executescript(
        """
        DELETE FROM action_logs;
        DELETE FROM approvals;
        DELETE FROM purchase_orders;
        DELETE FROM ledger_entries;
        DELETE FROM inventory;
        DELETE FROM customers;
        DELETE FROM sqlite_sequence;
        """
    )
    init_db(conn, seed=True)


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return dict(row)
