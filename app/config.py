"""Application configuration loaded from environment variables."""

import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"

GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
GEMINI_LIVE_MODEL: str = os.getenv("GEMINI_LIVE_MODEL", "gemini-3.8-live")
GEMINI_VOICE_NAME: str = os.getenv("GEMINI_VOICE_NAME", "Puck")

# Database (SQLite by default, PostgreSQL supported via DATABASE_URL)
DB_PATH: str = os.getenv("DB_PATH", str(BASE_DIR / "bol_khata.db"))
DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH}")

# Auth / JWT
JWT_SECRET: str = os.getenv("JWT_SECRET", "dev-insecure-change-in-production-bol-khata-secret")
JWT_ALGORITHM: str = "HS256"
JWT_EXPIRE_HOURS: int = int(os.getenv("JWT_EXPIRE_HOURS", "168"))  # 7 days
COOKIE_NAME: str = "bk_session"
COOKIE_SECURE: bool = os.getenv("COOKIE_SECURE", "false").lower() == "true"

PORT: int = int(os.getenv("PORT", "8080"))

# Business rule constants
PO_APPROVAL_THRESHOLD_INR: float = 10000.0
DUPLICATE_WINDOW_SECONDS: int = 300  # 5 minutes
DEFAULT_REORDER_QTY: float = 20.0

# Voice WebSocket rate limiting
WS_MAX_CONNECTIONS_PER_IP: int = int(os.getenv("WS_MAX_CONNECTIONS_PER_IP", "10"))
WS_MAX_MESSAGES_PER_MINUTE: int = int(os.getenv("WS_MAX_MESSAGES_PER_MINUTE", "3600"))
