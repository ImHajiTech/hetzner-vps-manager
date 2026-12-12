from datetime import datetime, timedelta, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.database import get_db
from app.models.admin import AdminAccountAccess, AdminSession, AdminUser
from app.security.permissions import get_effective_permissions
from app.schemas.auth import (
    AdminProfile, ChangePasswordRequest, LoginRequest, LoginResponse,
    SessionInfo, TotpDisableRequest, TotpEnabledResponse, TotpSetupResponse, TotpVerifyRequest,
)
from app.security.crypto import TokenEncryptor, generate_secure_token, hash_token_sha256
from app.security.deps import get_client_ip, get_current_session
from app.security.passwords import hash_password, needs_rehash, verify_password
from app.security.rate_limit import LoginRateLimiter
from app.security.totp import (
    consume_recovery_code, generate_recovery_codes, generate_totp_secret,
    get_totp_provisioning_uri, verify_totp_code,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/auth", tags=["Authentication"])
_settings = get_settings()
login_limiter = LoginRateLimiter(
    max_attempts=_settings.LOGIN_RATE_LIMIT_ATTEMPTS,
    window_seconds=_settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
    lockout_seconds=_settings.LOGIN_LOCKOUT_SECONDS,
)


def _to_profile(admin: AdminUser, db: Session) -> AdminProfile:
    acc_ids = (
        []
        if (admin.is_superuser or admin.all_accounts)
        else [int(r[0]) for r in db.query(AdminAccountAccess.account_id).filter(AdminAccountAccess.admin_id == admin.id).all()]
    )
    return AdminProfile(
        id=admin.id,
        username=admin.username,
        display_name=admin.display_name,
        is_superuser=admin.is_superuser,
        all_accounts=admin.is_superuser or admin.all_accounts,
        allowed_account_ids=acc_ids,
        permissions=get_effective_permissions(admin),
        totp_enabled=admin.totp_enabled,
        last_login_at=admin.last_login_at,
        created_at=admin.created_at,
    )


def _set_auth_cookies(response: Response, raw_session: str, csrf_token: str) -> None:
    s = get_settings()
    max_age = s.SESSION_ABSOLUTE_HOURS * 3600
    response.set_cookie(
        key=s.COOKIE_NAME,
        value=raw_session,
        httponly=True,
        secure=s.COOKIE_SECURE,
        samesite=s.COOKIE_SAMESITE,
        max_age=max_age,
        path="/",
        domain=s.COOKIE_DOMAIN,
    )
    response.set_cookie(
        key=s.CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=s.COOKIE_SECURE,
        samesite=s.COOKIE_SAMESITE,
        max_age=max_age,
        path="/",
        domain=s.COOKIE_DOMAIN,
    )


def _clear_auth_cookies(response: Response) -> None:
    s = get_settings()
    response.delete_cookie(s.COOKIE_NAME, path="/", domain=s.COOKIE_DOMAIN)
    response.delete_cookie(s.CSRF_COOKIE_NAME, path="/", domain=s.COOKIE_DOMAIN)


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    ip = get_client_ip(request)
    rate_key = f"{ip}:{payload.username.lower()}"
    allowed, retry_after = login_limiter.check_allowed(rate_key)
    if not allowed:
        record_audit_log(db, operation="auth.login", result="failure", admin_username=payload.username, error_message="Rate limit lockout", ip_address=ip)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً {retry_after} ثانیه دیگر تلاش کنید.",
            headers={"Retry-After": str(retry_after)},
        )

    admin = db.query(AdminUser).filter(AdminUser.username == payload.username).first()
    if not admin or not admin.is_active or not verify_password(payload.password, admin.password_hash):
        still_ok, lock_secs = login_limiter.record_failure(rate_key)
        if admin:
            admin.failed_login_attempts += 1
            db.commit()
        record_audit_log(db, operation="auth.login", result="failure", admin_id=admin.id if admin else None, admin_username=payload.username, error_message="Invalid credentials", ip_address=ip)
        if not still_ok:
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=f"حساب موقتاً برای {lock_secs} ثانیه قفل شد.")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="نام کاربری یا رمز عبور نادرست است.")

    if admin.totp_enabled:
        if not payload.totp_code:
            return LoginResponse(authenticated=False, requires_totp=True)
        enc = TokenEncryptor()
        secret = enc.decrypt(admin.totp_secret_encrypted or "")
        code_ok = verify_totp_code(secret, payload.totp_code)
        if not code_ok and admin.recovery_codes_hashes:
            code_ok, remaining = consume_recovery_code(payload.totp_code, list(admin.recovery_codes_hashes))
            if code_ok:
                admin.recovery_codes_hashes = remaining
        if not code_ok:
            login_limiter.record_failure(rate_key)
            record_audit_log(db, operation="auth.login", result="failure", admin_id=admin.id, admin_username=admin.username, error_message="Invalid TOTP code", ip_address=ip)
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="کد تایید دو مرحله‌ای (2FA) نامعتبر است.")

    if needs_rehash(admin.password_hash):
        admin.password_hash = hash_password(payload.password)

    login_limiter.record_success(rate_key)
    now = datetime.now(timezone.utc)
    admin.failed_login_attempts = 0
    admin.locked_until = None
    admin.last_login_at = now

    raw_session = generate_secure_token(48)
    csrf_token = generate_secure_token(32)
    sess = AdminSession(
        admin_id=admin.id,
        token_hash=hash_token_sha256(raw_session),
        csrf_token=csrf_token,
        ip_address=ip,
        user_agent=(request.headers.get("user-agent") or "")[:500],
        expires_at=now + timedelta(hours=get_settings().SESSION_ABSOLUTE_HOURS),
    )
    db.add(sess)
    db.commit()

    _set_auth_cookies(response, raw_session, csrf_token)
    record_audit_log(db, operation="auth.login", result="success", admin_id=admin.id, admin_username=admin.username, ip_address=ip)
    return LoginResponse(authenticated=True, requires_totp=False, csrf_token=csrf_token, admin=_to_profile(admin, db))


@router.get("/me", response_model=LoginResponse)
def me(auth: tuple[AdminUser, AdminSession] = Depends(get_current_session), db: Session = Depends(get_db)):
    admin, session = auth
    return LoginResponse(authenticated=True, csrf_token=session.csrf_token, admin=_to_profile(admin, db))


@router.post("/logout")
def logout(request: Request, response: Response, auth: tuple[AdminUser, AdminSession] = Depends(get_current_session), db: Session = Depends(get_db)):
    admin, session = auth
    session.revoked = True
    db.commit()
    _clear_auth_cookies(response)
    record_audit_log(db, operation="auth.logout", result="success", admin_id=admin.id, admin_username=admin.username, ip_address=get_client_ip(request))
    return {"ok": True}


@router.post("/logout-all")
def logout_all(request: Request, response: Response, auth: tuple[AdminUser, AdminSession] = Depends(get_current_session), db: Session = Depends(get_db)):
    admin, _ = auth
    db.query(AdminSession).filter(AdminSession.admin_id == admin.id, AdminSession.revoked.is_(False)).update({"revoked": True})
    db.commit()
    _clear_auth_cookies(response)
    record_audit_log(db, operation="auth.logout_all", result="success", admin_id=admin.id, admin_username=admin.username, ip_address=get_client_ip(request))
    return {"ok": True}


@router.get("/sessions", response_model=List[SessionInfo])
def list_sessions(auth: tuple[AdminUser, AdminSession] = Depends(get_current_session), db: Session = Depends(get_db)):
    admin, current = auth
    now = datetime.now(timezone.utc)
    sessions = (
        db.query(AdminSession)
        .filter(AdminSession.admin_id == admin.id, AdminSession.revoked.is_(False), AdminSession.expires_at > now)
        .order_by(AdminSession.last_active_at.desc())
        .all()
    )
    return [
        SessionInfo(
            id=s.id,
            ip_address=s.ip_address,
            user_agent=s.user_agent,
            created_at=s.created_at,
            last_active_at=s.last_active_at,
            expires_at=s.expires_at,
            is_current=(s.id == current.id),
        )
        for s in sessions
    ]


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    auth: tuple[AdminUser, AdminSession] = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    admin, current_session = auth
    ip = get_client_ip(request)
    if not verify_password(payload.current_password, admin.password_hash):
        record_audit_log(db, operation="auth.change_password", result="failure", admin_id=admin.id, admin_username=admin.username, error_message="Wrong current password", ip_address=ip)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="رمز عبور فعلی نادرست است.")
    try:
        admin.password_hash = hash_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    # Revoke all other sessions on password change
    db.query(AdminSession).filter(AdminSession.admin_id == admin.id, AdminSession.id != current_session.id).update({"revoked": True})
    db.commit()
    record_audit_log(db, operation="auth.change_password", result="success", admin_id=admin.id, admin_username=admin.username, ip_address=ip)
    return {"ok": True, "message": "رمز عبور با موفقیت تغییر یافت و سایر نشست‌های فعال بسته شدند."}


@router.post("/totp/setup", response_model=TotpSetupResponse)
def setup_totp(auth: tuple[AdminUser, AdminSession] = Depends(get_current_session), db: Session = Depends(get_db)):
    admin, _ = auth
    secret = generate_totp_secret()
    enc = TokenEncryptor()
    admin.totp_secret_encrypted = enc.encrypt(secret)
    admin.totp_enabled = False
    db.commit()
    return TotpSetupResponse(secret=secret, provisioning_uri=get_totp_provisioning_uri(secret, admin.username))


@router.post("/totp/enable", response_model=TotpEnabledResponse)
def enable_totp(
    payload: TotpVerifyRequest,
    request: Request,
    auth: tuple[AdminUser, AdminSession] = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    admin, _ = auth
    if not admin.totp_secret_encrypted:
        raise HTTPException(status_code=400, detail="ابتدا راه‌اندازی 2FA را آغاز کنید.")
    enc = TokenEncryptor()
    secret = enc.decrypt(admin.totp_secret_encrypted)
    if not verify_totp_code(secret, payload.code):
        raise HTTPException(status_code=400, detail="کد تایید نامعتبر است.")
    plain_codes, hashed_codes = generate_recovery_codes(8)
    admin.totp_enabled = True
    admin.recovery_codes_hashes = hashed_codes
    db.commit()
    record_audit_log(db, operation="auth.totp_enable", result="success", admin_id=admin.id, admin_username=admin.username, ip_address=get_client_ip(request))
    return TotpEnabledResponse(enabled=True, recovery_codes=plain_codes)


@router.post("/totp/disable")
def disable_totp(
    payload: TotpDisableRequest,
    request: Request,
    auth: tuple[AdminUser, AdminSession] = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    admin, _ = auth
    if not verify_password(payload.password, admin.password_hash):
        raise HTTPException(status_code=400, detail="رمز عبور نادرست است.")
    if admin.totp_enabled and admin.totp_secret_encrypted:
        enc = TokenEncryptor()
        secret = enc.decrypt(admin.totp_secret_encrypted)
        if not verify_totp_code(secret, payload.code):
            raise HTTPException(status_code=400, detail="کد 2FA نامعتبر است.")
    admin.totp_enabled = False
    admin.totp_secret_encrypted = None
    admin.recovery_codes_hashes = None
    db.commit()
    record_audit_log(db, operation="auth.totp_disable", result="success", admin_id=admin.id, admin_username=admin.username, ip_address=get_client_ip(request))
    return {"enabled": False}
