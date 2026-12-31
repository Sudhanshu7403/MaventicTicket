import logging
from datetime import timedelta

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import select

from ..config import settings
from ..models import User
from ..schemas import ForgotIn, LoginIn, ResetIn
from ..security import (
    COOKIE, DB, CurrentUser, hash_password, make_token, read_token, verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])
log = logging.getLogger("uvicorn.error")


def user_out(user: User) -> dict:
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role,
            "department": user.department}


def find_user(db: DB, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.lower()))


@router.post("/login")
def login(body: LoginIn, response: Response, db: DB):
    user = find_user(db, body.email)
    if not verify_password(body.password, user):
        raise HTTPException(401, "That email and password don’t match. Try again or reset your password.")
    lifetime = timedelta(hours=settings.session_hours)
    response.set_cookie(
        COOKIE, make_token(user, "session", lifetime), max_age=int(lifetime.total_seconds()),
        httponly=True, samesite="lax", secure=settings.app_env == "production",
    )
    return user_out(user)


@router.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(COOKIE)


@router.get("/me")
def me(user: CurrentUser):
    return user_out(user)


@router.post("/forgot-password", status_code=202)
def forgot_password(body: ForgotIn, db: DB):
    """Always answers the same way, so it can't be used to discover accounts."""
    user = find_user(db, body.email)
    if user:
        token = make_token(user, "reset", timedelta(minutes=30))
        # TODO: send this link by email. Until then it is only shown in development.
        if settings.app_env == "development":
            log.info("Password reset link: %s/reset-password#%s", settings.frontend_url, token)
        else:
            log.error("Password reset requested, but no email service is connected")
    return {"detail": "If that account exists, a reset link is on its way."}


@router.post("/reset-password", status_code=204)
def reset_password(body: ResetIn, db: DB):
    user = read_token(db, body.token, "reset")
    if not user:
        raise HTTPException(400, "This reset link has expired or was already used. Ask for a new one.")
    if len(body.password.encode()) > 72:
        raise HTTPException(422, "Choose a shorter password.")
    user.password_hash = hash_password(body.password)
    db.commit()
