from typing import Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models.account import HetznerAccount
from app.models.admin import AdminUser
from app.security.crypto import TokenEncryptor
from app.security.permissions import assert_account_access
from app.services.hetzner_client import HetznerCloudClient


def get_account_and_client(
    db: Session,
    account_id: int,
    *,
    admin: Optional[AdminUser] = None,
    require_enabled: bool = True,
) -> tuple[HetznerAccount, HetznerCloudClient]:
    if admin is not None:
        assert_account_access(db, admin, account_id)

    account = db.query(HetznerAccount).filter(HetznerAccount.id == account_id).first()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="حساب هتزنر یافت نشد.")
    if require_enabled and not account.is_enabled:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="این حساب هتزنر غیرفعال است.")
    encryptor = TokenEncryptor()
    try:
        raw_token = encryptor.decrypt(account.encrypted_api_token)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc
    return account, HetznerCloudClient(raw_token)
