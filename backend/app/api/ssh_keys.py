import asyncio
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.account import HetznerAccount
from app.models.admin import AdminUser
from app.schemas.resources import SshKeyCreate
from app.security.crypto import TokenEncryptor
from app.security.deps import get_client_ip, require_permission
from app.security.permissions import assert_account_access, get_allowed_account_ids
from app.services.account_client_factory import get_account_and_client
from app.services.audit_service import record_audit_log
from app.services.hetzner_client import HetznerAPIError, HetznerCloudClient

router = APIRouter(prefix="/ssh-keys", tags=["SSH Keys"])


@router.get("")
async def list_ssh_keys(
    account_id: Optional[int] = Query(default=None),
    admin: AdminUser = Depends(require_permission("ssh_keys.manage", "servers.create")),
    db: Session = Depends(get_db),
):
    allowed_ids = get_allowed_account_ids(db, admin)
    if account_id is not None:
        assert_account_access(db, admin, account_id)

    q = db.query(HetznerAccount).filter(HetznerAccount.is_enabled.is_(True))
    if account_id:
        q = q.filter(HetznerAccount.id == account_id)
    elif allowed_ids is not None:
        if not allowed_ids:
            return {"items": [], "errors": []}
        q = q.filter(HetznerAccount.id.in_(allowed_ids))

    accounts = q.all()
    enc = TokenEncryptor()

    async def _fetch(a: HetznerAccount, tok: str):
        try:
            keys = await HetznerCloudClient(tok).list_ssh_keys()
            return [{**k, "account_id": a.id, "account_name": a.name} for k in keys], None
        except HetznerAPIError as exc:
            return [], {"account_id": a.id, "account_name": a.name, "message": exc.message}

    results = await asyncio.gather(*[_fetch(a, enc.decrypt(a.encrypted_api_token)) for a in accounts]) if accounts else []
    items: List[Dict[str, Any]] = []
    errors: List[Dict[str, Any]] = []
    for ks, err in results:
        items.extend(ks)
        if err:
            errors.append(err)
    return {"items": items, "errors": errors}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_ssh_key(
    payload: SshKeyCreate,
    request: Request,
    admin: AdminUser = Depends(require_permission("ssh_keys.manage")),
    db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, payload.account_id, admin=admin)
    ip = get_client_ip(request)
    try:
        res = await client.create_ssh_key(payload.name.strip(), payload.public_key, payload.labels)
        key = res["ssh_key"]
        record_audit_log(
            db, operation="ssh_key.create", result="success", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name, new_config={"name": key["name"], "fingerprint": key.get("fingerprint")}, ip_address=ip,
        )
        return {**key, "account_id": acc.id, "account_name": acc.name}
    except HetznerAPIError as exc:
        record_audit_log(db, operation="ssh_key.create", result="failure", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, error_message=exc.message, ip_address=ip)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/{account_id}/{key_id}")
async def delete_ssh_key(
    account_id: int,
    key_id: int,
    request: Request,
    admin: AdminUser = Depends(require_permission("ssh_keys.manage")),
    db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    try:
        await client.delete_ssh_key(key_id)
        record_audit_log(
            db, operation="ssh_key.delete", result="success", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name, previous_config={"ssh_key_id": key_id}, ip_address=ip,
        )
        return {"ok": True}
    except HetznerAPIError as exc:
        record_audit_log(db, operation="ssh_key.delete", result="failure", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, error_message=exc.message, ip_address=ip)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
