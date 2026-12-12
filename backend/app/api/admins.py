from typing import List
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.account import HetznerAccount
from app.models.admin import AdminAccountAccess, AdminSession, AdminUser
from app.schemas.auth import AdminCreateRequest, AdminResetPasswordRequest, AdminUpdateRequest, AdminUserOut
from app.security.deps import get_client_ip, require_superuser
from app.security.passwords import hash_password
from app.security.permissions import ALL_PERMISSIONS, PERMISSION_PRESETS, get_effective_permissions
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/admins", tags=["Admin Management"])


def _serialize_admin(db: Session, user: AdminUser) -> AdminUserOut:
    acc_ids = [
        int(r[0])
        for r in db.query(AdminAccountAccess.account_id).filter(AdminAccountAccess.admin_id == user.id).all()
    ]
    return AdminUserOut(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        is_active=user.is_active,
        is_superuser=user.is_superuser,
        all_accounts=user.all_accounts or user.is_superuser,
        allowed_account_ids=[] if (user.is_superuser or user.all_accounts) else acc_ids,
        permissions=get_effective_permissions(user),
        totp_enabled=user.totp_enabled,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def _sync_account_access(db: Session, admin_id: int, account_ids: List[int]) -> List[int]:
    db.query(AdminAccountAccess).filter(AdminAccountAccess.admin_id == admin_id).delete()
    if not account_ids:
        return []
    valid_ids = [
        int(r[0])
        for r in db.query(HetznerAccount.id).filter(HetznerAccount.id.in_(set(account_ids))).all()
    ]
    for aid in valid_ids:
        db.add(AdminAccountAccess(admin_id=admin_id, account_id=aid))
    return valid_ids


@router.get("/permissions-catalog")
def get_permissions_catalog(_su: AdminUser = Depends(require_superuser)):
    return {"permissions": ALL_PERMISSIONS, "presets": PERMISSION_PRESETS}


@router.get("", response_model=List[AdminUserOut])
def list_admins(_su: AdminUser = Depends(require_superuser), db: Session = Depends(get_db)):
    users = db.query(AdminUser).order_by(AdminUser.id.asc()).all()
    return [_serialize_admin(db, u) for u in users]


@router.post("", response_model=AdminUserOut, status_code=status.HTTP_201_CREATED)
def create_admin_user(
    payload: AdminCreateRequest,
    request: Request,
    su: AdminUser = Depends(require_superuser),
    db: Session = Depends(get_db),
):
    username = payload.username.strip()
    if db.query(AdminUser).filter(AdminUser.username == username).first():
        raise HTTPException(status_code=409, detail="نام کاربری تکراری است.")

    try:
        pw_hash = hash_password(payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    all_accounts = True if payload.is_superuser else payload.all_accounts
    perms = list(ALL_PERMISSIONS) if payload.is_superuser else payload.permissions

    user = AdminUser(
        username=username,
        display_name=payload.display_name.strip(),
        password_hash=pw_hash,
        is_active=payload.is_active,
        is_superuser=payload.is_superuser,
        all_accounts=all_accounts,
        permissions=perms,
    )
    db.add(user)
    db.flush()

    assigned_ids = [] if all_accounts else _sync_account_access(db, user.id, payload.allowed_account_ids)
    db.commit()
    db.refresh(user)

    record_audit_log(
        db,
        operation="admin.create",
        result="success",
        admin_id=su.id,
        admin_username=su.username,
        new_config={
            "username": user.username,
            "is_superuser": user.is_superuser,
            "all_accounts": user.all_accounts,
            "allowed_account_ids": assigned_ids,
            "permissions": perms,
        },
        ip_address=get_client_ip(request),
    )
    return _serialize_admin(db, user)


@router.patch("/{admin_id}", response_model=AdminUserOut)
def update_admin_user(
    admin_id: int,
    payload: AdminUpdateRequest,
    request: Request,
    su: AdminUser = Depends(require_superuser),
    db: Session = Depends(get_db),
):
    user = db.query(AdminUser).filter(AdminUser.id == admin_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="کاربر مدیر یافت نشد.")

    # Prevent superuser from locking themselves out
    if user.id == su.id:
        if payload.is_active is False:
            raise HTTPException(status_code=400, detail="نمی‌توانید حساب کاربری خودتان را غیرفعال کنید.")
        if payload.is_superuser is False:
            raise HTTPException(status_code=400, detail="نمی‌توانید سطح دسترسی مدیر ارشد (Superuser) خودتان را حذف کنید.")

    prev = {
        "display_name": user.display_name,
        "is_active": user.is_active,
        "is_superuser": user.is_superuser,
        "all_accounts": user.all_accounts,
        "permissions": user.permissions,
    }

    if payload.display_name is not None:
        user.display_name = payload.display_name.strip()
    if payload.is_active is not None:
        user.is_active = payload.is_active
        if not user.is_active:
            db.query(AdminSession).filter(AdminSession.admin_id == user.id, AdminSession.revoked.is_(False)).update({"revoked": True})
    if payload.is_superuser is not None:
        user.is_superuser = payload.is_superuser
    if payload.all_accounts is not None:
        user.all_accounts = True if user.is_superuser else payload.all_accounts
    if payload.permissions is not None:
        user.permissions = list(ALL_PERMISSIONS) if user.is_superuser else payload.permissions

    if user.is_superuser:
        user.all_accounts = True
        user.permissions = list(ALL_PERMISSIONS)
        _sync_account_access(db, user.id, [])
    elif payload.allowed_account_ids is not None:
        _sync_account_access(db, user.id, [] if user.all_accounts else payload.allowed_account_ids)

    db.commit()
    db.refresh(user)

    out = _serialize_admin(db, user)
    record_audit_log(
        db,
        operation="admin.update",
        result="success",
        admin_id=su.id,
        admin_username=su.username,
        previous_config=prev,
        new_config={
            "username": user.username,
            "is_active": user.is_active,
            "is_superuser": user.is_superuser,
            "all_accounts": out.all_accounts,
            "allowed_account_ids": out.allowed_account_ids,
            "permissions": out.permissions,
        },
        ip_address=get_client_ip(request),
    )
    return out


@router.post("/{admin_id}/reset-password")
def reset_admin_password(
    admin_id: int,
    payload: AdminResetPasswordRequest,
    request: Request,
    su: AdminUser = Depends(require_superuser),
    db: Session = Depends(get_db),
):
    user = db.query(AdminUser).filter(AdminUser.id == admin_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="کاربر مدیر یافت نشد.")
    try:
        user.password_hash = hash_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    # Revoke active sessions of target admin
    db.query(AdminSession).filter(AdminSession.admin_id == user.id, AdminSession.revoked.is_(False)).update({"revoked": True})
    db.commit()
    record_audit_log(
        db,
        operation="admin.reset_password",
        result="success",
        admin_id=su.id,
        admin_username=su.username,
        new_config={"target_username": user.username},
        ip_address=get_client_ip(request),
    )
    return {"ok": True}


@router.delete("/{admin_id}")
def delete_admin_user(
    admin_id: int,
    request: Request,
    su: AdminUser = Depends(require_superuser),
    db: Session = Depends(get_db),
):
    if admin_id == su.id:
        raise HTTPException(status_code=400, detail="نمی‌توانید حساب کاربری خودتان را حذف کنید.")
    user = db.query(AdminUser).filter(AdminUser.id == admin_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="کاربر مدیر یافت نشد.")
    target_username = user.username
    db.delete(user)
    db.commit()
    record_audit_log(
        db,
        operation="admin.delete",
        result="success",
        admin_id=su.id,
        admin_username=su.username,
        previous_config={"username": target_username},
        ip_address=get_client_ip(request),
    )
    return {"ok": True}
