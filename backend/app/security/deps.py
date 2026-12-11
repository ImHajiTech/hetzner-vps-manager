import secrets
from datetime import datetime, timedelta, timezone
from fastapi import Cookie, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.database import get_db
from app.models.admin import AdminSession, AdminUser
from app.security.crypto import hash_token_sha256


def get_client_ip(request: Request) -> str:
    # Trust X-Forwarded-For only from reverse proxy on loopback/private docker network
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def get_current_session(
    request: Request,
    db: Session = Depends(get_db),
    session_cookie: str | None = Cookie(default=None, alias="hcm_session"),
    csrf_header: str | None = Header(default=None, alias="X-CSRF-Token"),
    csrf_cookie: str | None = Cookie(default=None, alias="hcm_csrf"),
) -> tuple[AdminUser, AdminSession]:
    settings = get_settings()
    raw_token = session_cookie or request.cookies.get(settings.COOKIE_NAME)
    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    token_hash = hash_token_sha256(raw_token)
    now = datetime.now(timezone.utc)

    session = (
        db.query(AdminSession)
        .filter(AdminSession.token_hash == token_hash, AdminSession.revoked.is_(False))
        .first()
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session")

    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    last_active = session.last_active_at
    if last_active.tzinfo is None:
        last_active = last_active.replace(tzinfo=timezone.utc)

    idle_deadline = last_active + timedelta(minutes=settings.SESSION_IDLE_MINUTES)
    if now > expires_at or now > idle_deadline:
        session.revoked = True
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")

    # Enforce CSRF verification on all state-changing HTTP methods
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        effective_csrf_cookie = csrf_cookie or request.cookies.get(settings.CSRF_COOKIE_NAME)
        if (
            not csrf_header
            or not effective_csrf_cookie
            or not secrets.compare_digest(csrf_header, effective_csrf_cookie)
            or not secrets.compare_digest(csrf_header, session.csrf_token)
        ):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")

    admin = db.query(AdminUser).filter(AdminUser.id == session.admin_id, AdminUser.is_active.is_(True)).first()
    if not admin:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Administrator account disabled")

    # Slide activity window
    session.last_active_at = now
    db.commit()
    return admin, session


def get_current_admin(
    auth: tuple[AdminUser, AdminSession] = Depends(get_current_session),
) -> AdminUser:
    return auth[0]
