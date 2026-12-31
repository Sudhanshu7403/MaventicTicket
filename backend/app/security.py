import hashlib
from datetime import timedelta
from typing import Annotated

import bcrypt
import jwt
from fastapi import Cookie, Depends, HTTPException
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import User, now

DB = Annotated[Session, Depends(get_db)]
COOKIE = "support_session"


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


# Checked when the email is unknown, so response time doesn't reveal which accounts exist.
_DUMMY_HASH = hash_password("no such account")


def verify_password(password: str, user: User | None) -> bool:
    raw = password.encode()
    if len(raw) > 72:  # bcrypt's limit
        return False
    matches = bcrypt.checkpw(raw, (user.password_hash if user else _DUMMY_HASH).encode())
    return matches and user is not None


def _fingerprint(user: User) -> str:
    """Changes with the password, which ends old sessions and used reset links."""
    return hashlib.sha256(user.password_hash.encode()).hexdigest()[:16]


def make_token(user: User, purpose: str, lifetime: timedelta) -> str:
    claims = {"sub": str(user.id), "use": purpose, "fp": _fingerprint(user), "exp": now() + lifetime}
    return jwt.encode(claims, settings.secret_key, "HS256")


def read_token(db: Session, token: str, purpose: str) -> User | None:
    try:
        claims = jwt.decode(token, settings.secret_key, ["HS256"])
    except jwt.InvalidTokenError:
        return None
    if claims.get("use") != purpose:
        return None
    user = db.get(User, int(claims["sub"]))
    return user if user and claims.get("fp") == _fingerprint(user) else None


def current_user(db: DB, support_session: Annotated[str | None, Cookie()] = None) -> User:
    user = read_token(db, support_session, "session") if support_session else None
    if not user:
        raise HTTPException(401, "Log in to continue.")
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def current_consultant(user: CurrentUser) -> User:
    if user.role != "consultant":
        raise HTTPException(403, "Only consultants can do this.")
    return user


Consultant = Annotated[User, Depends(current_consultant)]
