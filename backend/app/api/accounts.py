from datetime import datetime, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.account import HetznerAccount
from app.models.admin import AdminAccountAccess, AdminUser
from app.schemas.account import AccountCreate, AccountOut, AccountRotateToken, AccountTestResult, AccountUpdate
from app.security.crypto import TokenEncryptor, mask_api_token
from app.security.deps import get_client_ip, get_current_admin, require_permission
from app.security.permissions import assert_account_access, get_allowed_account_ids
from app.services.account_client_factory import get_account_and_client
from app.services.audit_service import record_audit_log
from app.services.hetzner_client import HetznerAPIError

router = APIRouter(prefix="/accounts", tags=["Hetzner Accounts"])


def _to_out(a: HetznerAccount) -> AccountOut:
    return AccountOut(
        id=a.id,
        name=a.name,
        description=a.description,
        token_masked=a.token_masked,
        is_enabled=a.is_enabled,
        last_tested_at=a.last_tested_at,
        last_test_ok=a.last_test_ok,
        last_test_error=a.last_test_error,
        created_at=a.created_at,
        updated_at=a.updated_at,
    )


@router.get("", response_model=List[AccountOut])
def list_accounts(admin: AdminUser = Depends(get_current_admin), db: Session = Depends(get_db)):
    allowed_ids = get_allowed_account_ids(db, admin)
    q = db.query(HetznerAccount)
    if allowed_ids is not None:
        if not allowed_ids:
            return []
        q = q.filter(HetznerAccount.id.in_(allowed_ids))
    return [_to_out(a) for a in q.order_by(HetznerAccount.created_at.desc()).all()]


@router.post("", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(
    payload: AccountCreate,
    request: Request,
    admin: AdminUser = Depends(require_permission("accounts.manage")),
    db: Session = Depends(get_db),
):
    if db.query(HetznerAccount).filter(HetznerAccount.name == payload.name.strip()).first():
        raise HTTPException(status_code=409, detail="حسابی با این نام از قبل وجود دارد.")
    enc = TokenEncryptor()
    raw_token = payload.api_token.strip()
    acc = HetznerAccount(
        name=payload.name.strip(),
        description=payload.description.strip(),
        encrypted_api_token=enc.encrypt(raw_token),
        token_masked=mask_api_token(raw_token),
        is_enabled=payload.is_enabled,
    )
    db.add(acc)
    db.flush()
    # If a scoped non-superuser creates an account, automatically grant them access to it
    if not admin.is_superuser and not admin.all_accounts:
        db.add(AdminAccountAccess(admin_id=admin.id, account_id=acc.id))
    db.commit()
    db.refresh(acc)
    record_audit_log(
        db,
        operation="account.create",
        result="success",
        admin_id=admin.id,
        admin_username=admin.username,
        account_id=acc.id,
        account_name=acc.name,
        new_config={"name": acc.name, "is_enabled": acc.is_enabled, "token_masked": acc.token_masked},
        ip_address=get_client_ip(request),
    )
    return _to_out(acc)


@router.patch("/{account_id}", response_model=AccountOut)
def update_account(
    account_id: int,
    payload: AccountUpdate,
    request: Request,
    admin: AdminUser = Depends(require_permission("accounts.manage")),
    db: Session = Depends(get_db),
):
    assert_account_access(db, admin, account_id)
    acc = db.query(HetznerAccount).filter(HetznerAccount.id == account_id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="حساب یافت نشد.")
    prev = {"name": acc.name, "description": acc.description, "is_enabled": acc.is_enabled}
    if payload.name is not None:
        cleaned = payload.name.strip()
        if cleaned != acc.name and db.query(HetznerAccount).filter(HetznerAccount.name == cleaned).first():
            raise HTTPException(status_code=409, detail="نام حساب تکراری است.")
        acc.name = cleaned
    if payload.description is not None:
        acc.description = payload.description.strip()
    if payload.is_enabled is not None:
        acc.is_enabled = payload.is_enabled
    db.commit()
    db.refresh(acc)
    record_audit_log(
        db,
        operation="account.update",
        result="success",
        admin_id=admin.id,
        admin_username=admin.username,
        account_id=acc.id,
        account_name=acc.name,
        previous_config=prev,
        new_config={"name": acc.name, "description": acc.description, "is_enabled": acc.is_enabled},
        ip_address=get_client_ip(request),
    )
    return _to_out(acc)


@router.post("/{account_id}/rotate-token", response_model=AccountOut)
def rotate_token(
    account_id: int,
    payload: AccountRotateToken,
    request: Request,
    admin: AdminUser = Depends(require_permission("accounts.manage")),
    db: Session = Depends(get_db),
):
    assert_account_access(db, admin, account_id)
    acc = db.query(HetznerAccount).filter(HetznerAccount.id == account_id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="حساب یافت نشد.")
    enc = TokenEncryptor()
    raw = payload.new_api_token.strip()
    prev_mask = acc.token_masked
    acc.encrypted_api_token = enc.encrypt(raw)
    acc.token_masked = mask_api_token(raw)
    acc.last_test_ok = None
    acc.last_test_error = None
    db.commit()
    db.refresh(acc)
    record_audit_log(
        db,
        operation="account.rotate_token",
        result="success",
        admin_id=admin.id,
        admin_username=admin.username,
        account_id=acc.id,
        account_name=acc.name,
        previous_config={"token_masked": prev_mask},
        new_config={"token_masked": acc.token_masked},
        ip_address=get_client_ip(request),
    )
    return _to_out(acc)


@router.post("/{account_id}/test", response_model=AccountTestResult)
async def test_account(
    account_id: int,
    admin: AdminUser = Depends(require_permission("accounts.manage")),
    db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, account_id, admin=admin, require_enabled=False)
    now = datetime.now(timezone.utc)
    try:
        res = await client.test_connection()
        acc.last_tested_at = now
        acc.last_test_ok = True
        acc.last_test_error = None
        db.commit()
        return AccountTestResult(
            ok=True,
            message="اتصال به API رسمی هتزنر با موفقیت برقرار شد.",
            locations_count=res["locations_count"],
            servers_count=res["servers_count"],
            tested_at=now,
        )
    except HetznerAPIError as exc:
        acc.last_tested_at = now
        acc.last_test_ok = False
        acc.last_test_error = exc.message
        db.commit()
        return AccountTestResult(ok=False, message=exc.message, tested_at=now)


@router.delete("/{account_id}")
def delete_account(
    account_id: int,
    request: Request,
    admin: AdminUser = Depends(require_permission("accounts.manage")),
    db: Session = Depends(get_db),
):
    assert_account_access(db, admin, account_id)
    acc = db.query(HetznerAccount).filter(HetznerAccount.id == account_id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="حساب یافت نشد.")
    name = acc.name
    db.delete(acc)
    db.commit()
    record_audit_log(
        db,
        operation="account.delete",
        result="success",
        admin_id=admin.id,
        admin_username=admin.username,
        account_id=account_id,
        account_name=name,
        ip_address=get_client_ip(request),
    )
    return {"ok": True}
