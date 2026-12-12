from typing import List, Set
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models.admin import AdminAccountAccess, AdminUser

ALL_PERMISSIONS: List[str] = [
    "servers.view",
    "servers.create",
    "servers.power",
    "servers.rename",
    "servers.backups",
    "servers.reset_password",
    "servers.rebuild",
    "servers.upgrade",
    "servers.delete",
    "ssh_keys.manage",
    "firewalls.manage",
    "accounts.manage",
    "audit.view",
    "settings.manage",
]

VALID_PERMISSIONS_SET: Set[str] = set(ALL_PERMISSIONS)

PERMISSION_PRESETS = {
    "read_only": ["servers.view", "audit.view"],
    "server_operator": [
        "servers.view",
        "servers.create",
        "servers.power",
        "servers.rename",
        "servers.backups",
        "servers.reset_password",
        "servers.upgrade",
        "ssh_keys.manage",
        "firewalls.manage",
    ],
    "full_access": list(ALL_PERMISSIONS),
}


def get_effective_permissions(admin: AdminUser) -> List[str]:
    if admin.is_superuser:
        return list(ALL_PERMISSIONS)
    raw = admin.permissions or []
    return [p for p in raw if p in VALID_PERMISSIONS_SET]


def admin_has_permission(admin: AdminUser, permission: str) -> bool:
    if admin.is_superuser:
        return True
    return permission in (admin.permissions or [])


def admin_has_any_permission(admin: AdminUser, permissions: tuple[str, ...]) -> bool:
    if admin.is_superuser:
        return True
    owned = set(admin.permissions or [])
    return any(p in owned for p in permissions)


def get_allowed_account_ids(db: Session, admin: AdminUser) -> List[int] | None:
    """
    Return None if admin has access to ALL Hetzner accounts,
    otherwise return the explicit list of permitted HetznerAccount IDs.
    """
    if admin.is_superuser or admin.all_accounts:
        return None
    rows = db.query(AdminAccountAccess.account_id).filter(AdminAccountAccess.admin_id == admin.id).all()
    return [int(r[0]) for r in rows]


def assert_account_access(db: Session, admin: AdminUser, account_id: int) -> None:
    allowed = get_allowed_account_ids(db, admin)
    if allowed is not None and account_id not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="شما دسترسی به این حساب هتزنر را ندارید. (Account access denied)",
        )
