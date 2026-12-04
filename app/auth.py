"""JWT authentication and password hashing (bcrypt + httpOnly cookies)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import uuid
import bcrypt
import jwt
from fastapi import Cookie, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import COOKIE_NAME, COOKIE_SECURE, JWT_ALGORITHM, JWT_EXPIRE_HOURS, JWT_SECRET
from app.database import get_db
from app.models import SessionRecord, Shop, User


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: int, shop_id: int, session_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "shop_id": shop_id,
        "sid": session_id,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=JWT_EXPIRE_HOURS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        return None


def issue_session_cookie(db: Session, response: Response, user_id: int, shop_id: int) -> str:
    sid = uuid.uuid4().hex
    expires = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS)
    db.add(SessionRecord(id=sid, user_id=user_id, shop_id=shop_id, expires_at=expires))
    db.commit()

    token = create_access_token(user_id, shop_id, sid)
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
        max_age=JWT_EXPIRE_HOURS * 3600,
        path="/",
    )
    return token


def clear_session_cookie(db: Session, response: Response, token: str | None) -> None:
    if token:
        payload = decode_token(token)
        if payload and payload.get("sid"):
            db.query(SessionRecord).filter(SessionRecord.id == payload["sid"]).delete()
            db.commit()
    response.delete_cookie(key=COOKIE_NAME, path="/")


def resolve_auth_from_token(db: Session, token: str | None) -> tuple[User, Shop] | None:
    if not token:
        return None
    payload = decode_token(token)
    if not payload:
        return None
    user_id = int(payload["sub"])
    shop_id = int(payload["shop_id"])
    user = db.get(User, user_id)
    shop = db.get(Shop, shop_id)
    if not user or not shop or shop.owner_id != user.id:
        return None
    return user, shop


def get_current_context(
    request: Request,
    bk_session: str | None = Cookie(default=None),
    db: Session = Depends(get_db),
) -> tuple[User, Shop]:
    token = bk_session
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()
    ctx = resolve_auth_from_token(db, token)
    if not ctx:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )
    return ctx
