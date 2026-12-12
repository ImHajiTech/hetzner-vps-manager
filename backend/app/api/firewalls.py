import asyncio
import ipaddress
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.account import HetznerAccount
from app.models.admin import AdminUser
from app.schemas.resources import FirewallAssignRequest, FirewallCreate, FirewallRuleSchema, FirewallUpdateRules
from app.security.crypto import TokenEncryptor
from app.security.deps import get_client_ip, require_permission
from app.security.permissions import assert_account_access, get_allowed_account_ids
from app.services.account_client_factory import get_account_and_client
from app.services.audit_service import record_audit_log
from app.services.hetzner_client import HetznerAPIError, HetznerCloudClient

router = APIRouter(prefix="/firewalls", tags=["Firewalls"])


def _normalize_rules(rules: List[FirewallRuleSchema]) -> List[Dict[str, Any]]:
    normalized = []
    for r in rules:
        ips = r.source_ips if r.direction == "in" else r.destination_ips
        if not ips:
            raise HTTPException(status_code=400, detail="هر قانون فایروال باید حداقل یک رنج IP (CIDR) داشته باشد.")
        for cidr in ips:
            try:
                ipaddress.ip_network(cidr.strip(), strict=False)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=f"رنج IP نامعتبر است: {cidr}") from exc
        item: Dict[str, Any] = {"direction": r.direction, "protocol": r.protocol}
        if r.protocol in {"tcp", "udp"}:
            if not r.port:
                raise HTTPException(status_code=400, detail="برای پروتکل TCP/UDP تعیین پورت الزامی است.")
            item["port"] = r.port.strip()
        if r.direction == "in":
            item["source_ips"] = [c.strip() for c in r.source_ips]
        else:
            item["destination_ips"] = [c.strip() for c in r.destination_ips]
        if r.description:
            item["description"] = r.description.strip()
        normalized.append(item)
    return normalized


def _has_ssh_inbound_rule(rules: List[Dict[str, Any]]) -> bool:
    for r in rules:
        if r.get("direction") == "in" and r.get("protocol") == "tcp":
            port = str(r.get("port") or "")
            if port == "22" or port == "any":
                return True
            if "-" in port:
                parts = port.split("-", 1)
                if parts[0].isdigit() and parts[1].isdigit() and int(parts[0]) <= 22 <= int(parts[1]):
                    return True
    return False


@router.get("")
async def list_firewalls(account_id: Optional[int] = Query(default=None), admin: AdminUser = Depends(require_permission('firewalls.manage', 'servers.create')), db: Session = Depends(get_db)):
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
            fws = await HetznerCloudClient(tok).list_firewalls()
            return [{**f, "account_id": a.id, "account_name": a.name} for f in fws], None
        except HetznerAPIError as exc:
            return [], {"account_id": a.id, "account_name": a.name, "message": exc.message}

    results = await asyncio.gather(*[_fetch(a, enc.decrypt(a.encrypted_api_token)) for a in accounts]) if accounts else []
    items, errors = [], []
    for fws, err in results:
        items.extend(fws)
        if err:
            errors.append(err)
    return {"items": items, "errors": errors}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_firewall(payload: FirewallCreate, request: Request, admin: AdminUser = Depends(require_permission('firewalls.manage')), db: Session = Depends(get_db)):
    acc, client = get_account_and_client(db, payload.account_id, admin=admin)
    rules = _normalize_rules(payload.rules)
    apply_to = [{"type": "server", "server": {"id": sid}} for sid in payload.apply_to_server_ids]
    ip = get_client_ip(request)
    try:
        res = await client.create_firewall(payload.name.strip(), rules, apply_to, payload.labels)
        fw = res["firewall"]
        record_audit_log(
            db, operation="firewall.create", result="success", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name, new_config={"name": fw["name"], "rules_count": len(rules)}, ip_address=ip,
        )
        return {**fw, "account_id": acc.id, "account_name": acc.name}
    except HetznerAPIError as exc:
        record_audit_log(db, operation="firewall.create", result="failure", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, error_message=exc.message, ip_address=ip)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.put("/{account_id}/{firewall_id}/rules")
async def update_firewall_rules(
    account_id: int, firewall_id: int, payload: FirewallUpdateRules, request: Request,
    admin: AdminUser = Depends(require_permission('firewalls.manage')), db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    rules = _normalize_rules(payload.rules)
    ip = get_client_ip(request)

    try:
        current = await client.get_firewall(firewall_id)
        was_ssh_allowed = _has_ssh_inbound_rule(current.get("rules") or [])
        now_ssh_allowed = _has_ssh_inbound_rule(rules)
        # Anti-lockout guard: prevent accidentally dropping SSH access on active firewalls
        if current.get("applied_to") and was_ssh_allowed and not now_ssh_allowed and not payload.confirm_ssh_lockout_override:
            raise HTTPException(
                status_code=400,
                detail="هشدار قفل شدن دسترسی (Anti-Lockout): قوانین جدید دسترسی SSH (پورت 22) را حذف می‌کنند. برای اعمال، گزینه تایید حذف SSH را فعال کنید.",
            )

        res = await client.set_firewall_rules(firewall_id, rules)
        record_audit_log(
            db, operation="firewall.update_rules", result="success", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name,
            previous_config={"firewall_id": firewall_id, "rules_count": len(current.get("rules") or [])},
            new_config={"firewall_id": firewall_id, "rules_count": len(rules)},
            ip_address=ip,
        )
        return {"ok": True, "actions": res.get("actions", [])}
    except HetznerAPIError as exc:
        record_audit_log(db, operation="firewall.update_rules", result="failure", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, error_message=exc.message, ip_address=ip)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/{account_id}/{firewall_id}/apply")
async def apply_firewall(account_id: int, firewall_id: int, payload: FirewallAssignRequest, request: Request, admin: AdminUser = Depends(require_permission('firewalls.manage')), db: Session = Depends(get_db)):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    try:
        res = await client.apply_firewall(firewall_id, payload.server_ids)
        record_audit_log(db, operation="firewall.apply", result="success", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, new_config={"firewall_id": firewall_id, "server_ids": payload.server_ids}, ip_address=ip)
        return {"ok": True, "actions": res.get("actions", [])}
    except HetznerAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/{account_id}/{firewall_id}/remove")
async def remove_firewall(account_id: int, firewall_id: int, payload: FirewallAssignRequest, request: Request, admin: AdminUser = Depends(require_permission('firewalls.manage')), db: Session = Depends(get_db)):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    try:
        res = await client.remove_firewall(firewall_id, payload.server_ids)
        record_audit_log(db, operation="firewall.remove", result="success", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, previous_config={"firewall_id": firewall_id, "server_ids": payload.server_ids}, ip_address=ip)
        return {"ok": True, "actions": res.get("actions", [])}
    except HetznerAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/{account_id}/{firewall_id}")
async def delete_firewall(account_id: int, firewall_id: int, request: Request, admin: AdminUser = Depends(require_permission('firewalls.manage')), db: Session = Depends(get_db)):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    try:
        await client.delete_firewall(firewall_id)
        record_audit_log(db, operation="firewall.delete", result="success", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, previous_config={"firewall_id": firewall_id}, ip_address=ip)
        return {"ok": True}
    except HetznerAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
