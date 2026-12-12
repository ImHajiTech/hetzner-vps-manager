import asyncio
import math
import secrets
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.account import HetznerAccount
from app.models.admin import AdminUser
from app.models.task import IdempotencyRecord
from app.schemas.server import (
    CreateServerRequest, DeleteServerRequest, PowerActionRequest,
    RebuildServerRequest, RenameServerRequest, ServerListResponse, ServerSummary,
)
from app.security.crypto import TokenEncryptor
from app.security.deps import get_client_ip, require_permission
from app.security.permissions import admin_has_permission, assert_account_access, get_allowed_account_ids
from app.services.account_client_factory import get_account_and_client
from app.services.audit_service import record_audit_log
from app.services.cloud_init_service import build_cloud_init_yaml, validate_cloud_init_yaml
from app.services.hetzner_client import HetznerAPIError, HetznerCloudClient, extract_location_price, normalize_server_summary
from app.workers.task_runner import run_create_server_task, task_manager

router = APIRouter(prefix="/servers", tags=["Servers"])


@router.get("/catalog/{account_id}")
async def get_creation_catalog(
    account_id: int,
    admin: AdminUser = Depends(require_permission("servers.create", "servers.rebuild")),
    db: Session = Depends(get_db),
):
    """Dynamically fetch live locations, server types, OS images, SSH keys, firewalls, networks, placement groups."""
    acc, client = get_account_and_client(db, account_id, admin=admin)
    try:
        locations, server_types, images, ssh_keys, firewalls, networks, placement_groups = await asyncio.gather(
            client.list_locations(),
            client.list_server_types(),
            client.list_images(image_type="system", status="available"),
            client.list_ssh_keys(),
            client.list_firewalls(),
            client.list_networks(),
            client.list_placement_groups(),
        )
    except HetznerAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    active_types = []
    for st in server_types:
        prices_by_loc = {p["location"]: extract_location_price(st, p["location"]) for p in (st.get("prices") or []) if p.get("location")}
        min_monthly = min((p["monthly_net"] for p in prices_by_loc.values()), default=0.0)
        cpu_type = st.get("cpu_type", "shared")
        arch = st.get("architecture", "x86")
        is_deprecated = bool(st.get("deprecated"))
        if cpu_type == "dedicated":
            group = "Dedicated vCPU"
        elif arch == "arm":
            group = "Shared ARM64"
        else:
            group = "Shared x86"
        active_types.append({
            "id": st["id"],
            "name": st["name"],
            "description": st.get("description") or st["name"],
            "cores": st["cores"],
            "memory": st["memory"],
            "disk": st["disk"],
            "architecture": arch,
            "cpu_type": cpu_type,
            "deprecated": is_deprecated,
            "group": group,
            "available_locations": list(prices_by_loc.keys()),
            "prices_by_location": prices_by_loc,
            "min_monthly_net": min_monthly,
        })
    active_types.sort(key=lambda x: (x["group"], x["min_monthly_net"], x["cores"]))

    formatted_images = []
    for img in images:
        if img.get("status") != "available":
            continue
        formatted_images.append({
            "id": img["id"],
            "name": img.get("name"),
            "description": img.get("description") or img.get("name"),
            "os_flavor": img.get("os_flavor"),
            "os_version": img.get("os_version"),
            "architecture": img.get("architecture", "x86"),
            "deprecated": img.get("deprecated"),
        })

    def _img_sort_key(i: Dict[str, Any]):
        flavor = (i.get("os_flavor") or "").lower()
        ver = str(i.get("os_version") or "")
        if flavor == "ubuntu" and ver.startswith("24.04"):
            return (0, i["architecture"], i["name"] or "")
        if flavor == "ubuntu" and ver.startswith("26.04"):
            return (1, i["architecture"], i["name"] or "")
        if flavor == "ubuntu" and ver.startswith("22.04"):
            return (2, i["architecture"], i["name"] or "")
        if flavor == "ubuntu":
            return (3, i["architecture"], i["name"] or "")
        if flavor == "debian":
            return (4, i["architecture"], i["name"] or "")
        return (5, flavor, i["name"] or "")

    formatted_images.sort(key=_img_sort_key)

    return {
        "account_id": acc.id,
        "account_name": acc.name,
        "locations": locations,
        "server_types": active_types,
        "images": formatted_images,
        "ssh_keys": [{"id": k["id"], "name": k["name"], "fingerprint": k.get("fingerprint", "")} for k in ssh_keys],
        "firewalls": [{"id": f["id"], "name": f["name"], "rules_count": len(f.get("rules") or [])} for f in firewalls],
        "networks": [{"id": n["id"], "name": n["name"], "ip_range": n.get("ip_range", "")} for n in networks],
        "placement_groups": [{"id": p["id"], "name": p["name"], "type": p.get("type", "spread")} for p in placement_groups],
    }


@router.get("", response_model=ServerListResponse)
async def list_servers(
    search: Optional[str] = Query(default=None, max_length=128),
    account_id: Optional[int] = Query(default=None),
    location: Optional[str] = Query(default=None, max_length=32),
    server_type: Optional[str] = Query(default=None, max_length=64),
    status_filter: Optional[str] = Query(default=None, alias="status", max_length=32),
    sort_by: str = Query(default="created", pattern="^(created|monthly_cost|name|traffic)$"),
    sort_dir: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    admin: AdminUser = Depends(require_permission("servers.view")),
    db: Session = Depends(get_db),
):
    allowed_ids = get_allowed_account_ids(db, admin)
    if account_id is not None:
        assert_account_access(db, admin, account_id)

    q = db.query(HetznerAccount).filter(HetznerAccount.is_enabled.is_(True))
    if account_id is not None:
        q = q.filter(HetznerAccount.id == account_id)
    elif allowed_ids is not None:
        if not allowed_ids:
            return ServerListResponse(items=[], total=0, page=page, page_size=page_size, total_pages=1, errors=[])
        q = q.filter(HetznerAccount.id.in_(allowed_ids))

    accounts = q.all()
    enc = TokenEncryptor()

    async def _fetch(a: HetznerAccount, tok: str):
        try:
            c = HetznerCloudClient(tok)
            srvs = await c.list_servers()
            return [normalize_server_summary(s, a.id, a.name) for s in srvs], None
        except HetznerAPIError as exc:
            return [], {"account_id": a.id, "account_name": a.name, "message": exc.message}

    tasks = []
    errors: List[Dict[str, Any]] = []
    for a in accounts:
        try:
            tasks.append(_fetch(a, enc.decrypt(a.encrypted_api_token)))
        except ValueError as exc:
            errors.append({"account_id": a.id, "account_name": a.name, "message": str(exc)})

    results = await asyncio.gather(*tasks) if tasks else []
    items: List[Dict[str, Any]] = []
    for srvs, err in results:
        items.extend(srvs)
        if err:
            errors.append(err)

    if search:
        needle = search.strip().lower()
        items = [
            s for s in items
            if needle in s["name"].lower()
            or (s["ipv4"] and needle in s["ipv4"].lower())
            or (s["ipv6"] and needle in s["ipv6"].lower())
            or needle == str(s["id"])
        ]
    if location:
        items = [s for s in items if s["location"].lower() == location.strip().lower()]
    if server_type:
        items = [s for s in items if s["server_type"].lower() == server_type.strip().lower()]
    if status_filter:
        items = [s for s in items if s["status"].lower() == status_filter.strip().lower()]

    reverse = sort_dir == "desc"
    if sort_by == "monthly_cost":
        items.sort(key=lambda x: x["monthly_price_net"], reverse=reverse)
    elif sort_by == "traffic":
        items.sort(key=lambda x: x["outgoing_traffic"], reverse=reverse)
    elif sort_by == "name":
        items.sort(key=lambda x: x["name"].lower(), reverse=reverse)
    else:
        items.sort(key=lambda x: x["created"], reverse=reverse)

    total = len(items)
    total_pages = max(1, math.ceil(total / page_size))
    start = (page - 1) * page_size
    page_items = [ServerSummary(**s) for s in items[start : start + page_size]]

    return ServerListResponse(items=page_items, total=total, page=page, page_size=page_size, total_pages=total_pages, errors=errors)


@router.post("", status_code=status.HTTP_202_ACCEPTED)
async def create_server(
    payload: CreateServerRequest,
    request: Request,
    idempotency_key: Optional[str] = Header(default=None, alias="X-Idempotency-Key"),
    admin: AdminUser = Depends(require_permission("servers.create")),
    db: Session = Depends(get_db),
):
    if idempotency_key:
        existing = db.query(IdempotencyRecord).filter(IdempotencyRecord.idempotency_key == idempotency_key).first()
        if existing:
            return existing.response_body

    acc, client = get_account_and_client(db, payload.account_id, admin=admin)

    if payload.auto_generate_name or not payload.name:
        final_name = f"{payload.name_prefix}-{payload.location}-{secrets.token_hex(3)}"
    else:
        final_name = payload.name

    final_user_data: Optional[str] = None
    if payload.user_data and payload.user_data.strip():
        final_user_data = payload.user_data.strip()
    elif payload.cloud_init and payload.cloud_init.enabled:
        try:
            final_user_data = build_cloud_init_yaml(payload.cloud_init)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"خطا در تنظیمات Cloud-init: {exc}") from exc

    if final_user_data:
        valid, errs, _warns, _keys = validate_cloud_init_yaml(final_user_data)
        if not valid:
            raise HTTPException(status_code=400, detail=" ; ".join(errs))

    image_param: Any = int(payload.image) if str(payload.image).strip().isdigit() else payload.image.strip()

    hetzner_payload: Dict[str, Any] = {
        "name": final_name,
        "server_type": payload.server_type.strip(),
        "image": image_param,
        "location": payload.location.strip(),
        "start_after_create": payload.start_after_create,
        "public_net": {"enable_ipv4": payload.enable_ipv4, "enable_ipv6": payload.enable_ipv6},
        "labels": payload.labels,
    }
    if payload.ssh_keys:
        hetzner_payload["ssh_keys"] = payload.ssh_keys
    if payload.firewalls:
        hetzner_payload["firewalls"] = [{"firewall": fw_id} for fw_id in payload.firewalls]
    if payload.networks:
        hetzner_payload["networks"] = payload.networks
    if payload.placement_group:
        hetzner_payload["placement_group"] = payload.placement_group
    if final_user_data:
        hetzner_payload["user_data"] = final_user_data

    task = task_manager.create_task_record(
        db,
        task_type="create_server",
        account_id=acc.id,
        account_name=acc.name,
        admin_username=admin.username,
        server_name=final_name,
        payload_summary={
            "location": hetzner_payload["location"],
            "server_type": hetzner_payload["server_type"],
            "image": str(image_param),
            "backups": payload.backups,
        },
    )

    ip = get_client_ip(request)
    task_manager.spawn(
        run_create_server_task(
            task_id=task.id,
            client=client,
            account_id=acc.id,
            account_name=acc.name,
            payload=hetzner_payload,
            enable_backups=payload.backups,
            admin_id=admin.id,
            admin_username=admin.username,
            ip_address=ip,
        )
    )

    response_body = {"task_id": task.id, "status": task.status, "server_name": final_name}
    if idempotency_key:
        db.add(IdempotencyRecord(idempotency_key=idempotency_key, operation="server.create", admin_id=admin.id, status_code=202, response_body=response_body))
        db.commit()

    return response_body


@router.get("/{account_id}/{server_id}")
async def get_server_detail(
    account_id: int,
    server_id: int,
    admin: AdminUser = Depends(require_permission("servers.view")),
    db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    try:
        srv, actions = await asyncio.gather(client.get_server(server_id), client.list_server_actions(server_id, limit=25))
    except HetznerAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    summary = normalize_server_summary(srv, acc.id, acc.name)
    return {
        "summary": summary,
        "public_net": srv.get("public_net"),
        "private_net": srv.get("private_net") or [],
        "protection": srv.get("protection"),
        "rescue_enabled": srv.get("rescue_enabled", False),
        "locked": srv.get("locked", False),
        "outgoing_traffic": srv.get("outgoing_traffic"),
        "ingoing_traffic": srv.get("ingoing_traffic"),
        "included_traffic": srv.get("included_traffic"),
        "placement_group": srv.get("placement_group"),
        "actions": actions,
    }


@router.put("/{account_id}/{server_id}/name")
async def rename_server(
    account_id: int,
    server_id: int,
    payload: RenameServerRequest,
    request: Request,
    admin: AdminUser = Depends(require_permission("servers.rename")),
    db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    try:
        current = await client.get_server(server_id)
        old_name = current["name"]
        res = await client.update_server(server_id, payload.name)
        record_audit_log(
            db, operation="server.rename", result="success", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name, target_server_id=server_id, target_server_name=payload.name,
            previous_config={"name": old_name}, new_config={"name": payload.name}, ip_address=ip,
        )
        return {"ok": True, "server": normalize_server_summary(res["server"], acc.id, acc.name)}
    except HetznerAPIError as exc:
        record_audit_log(db, operation="server.rename", result="failure", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, target_server_id=server_id, error_message=exc.message, ip_address=ip)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/{account_id}/{server_id}/reset-password")
async def reset_server_root_password(
    account_id: int,
    server_id: int,
    payload: PowerActionRequest,
    request: Request,
    admin: AdminUser = Depends(require_permission("servers.reset_password")),
    db: Session = Depends(get_db),
):
    """Reset the server's root password via Hetzner Cloud API and return the new password once."""
    if not payload.confirm_destructive:
        raise HTTPException(status_code=400, detail="تایید صریح مدیر برای ریست کردن رمز Root الزامی است.")

    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    srv_name = str(server_id)
    try:
        srv = await client.get_server(server_id)
        srv_name = srv["name"]
        if srv.get("status") != "running":
            raise HTTPException(
                status_code=400,
                detail="برای ریست کردن رمز Root، سرور باید در وضعیت روشن (running) باشد.",
            )

        res = await client.reset_server_password(server_id)
        root_password = res.get("root_password")
        action = res.get("action") or {}
        if action.get("id") and action.get("status") != "success":
            action = await client.wait_for_action(action["id"], timeout_seconds=120)

        # NEVER store or log root_password anywhere!
        record_audit_log(
            db,
            operation="server.reset_password",
            result="success",
            admin_id=admin.id,
            admin_username=admin.username,
            account_id=acc.id,
            account_name=acc.name,
            target_server_id=server_id,
            target_server_name=srv_name,
            new_config={"password_reset": True},
            ip_address=ip,
        )
        return {
            "ok": True,
            "root_password": root_password,
            "action": action,
            "dry_run": bool(res.get("dry_run")),
        }
    except HetznerAPIError as exc:
        record_audit_log(
            db,
            operation="server.reset_password",
            result="failure",
            admin_id=admin.id,
            admin_username=admin.username,
            account_id=acc.id,
            account_name=acc.name,
            target_server_id=server_id,
            target_server_name=srv_name,
            error_message=exc.message,
            ip_address=ip,
        )
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/{account_id}/{server_id}/actions/{action_name}")
async def run_server_power_action(
    account_id: int,
    server_id: int,
    action_name: str,
    payload: PowerActionRequest,
    request: Request,
    admin: AdminUser = Depends(require_permission("servers.power", "servers.backups")),
    db: Session = Depends(get_db),
):
    power_actions = {"poweron", "poweroff", "reboot", "reset", "shutdown"}
    backup_actions = {"enable_backup", "disable_backup"}
    if action_name not in (power_actions | backup_actions):
        raise HTTPException(status_code=400, detail="عملیات درخواستی معتبر نیست.")

    # Enforce exact granular permission for the requested action category
    required_perm = "servers.backups" if action_name in backup_actions else "servers.power"
    if not admin_has_permission(admin, required_perm):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"شما مجوز {required_perm} را ندارید.")

    if action_name in {"reset", "poweroff", "disable_backup"} and not payload.confirm_destructive:
        raise HTTPException(status_code=400, detail="تایید صریح مدیر برای اجرای این عملیات الزامی است.")

    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    srv_name = str(server_id)
    try:
        srv = await client.get_server(server_id)
        srv_name = srv["name"]
        res = await client.server_action(server_id, action_name)
        action = res.get("action") or {}
        if action.get("id") and action.get("status") != "success":
            action = await client.wait_for_action(action["id"], timeout_seconds=120)
        record_audit_log(
            db, operation=f"server.{action_name}", result="success", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name, target_server_id=server_id, target_server_name=srv_name, ip_address=ip,
        )
        return {"ok": True, "action": action, "dry_run": bool(res.get("dry_run"))}
    except HetznerAPIError as exc:
        record_audit_log(
            db, operation=f"server.{action_name}", result="failure", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name, target_server_id=server_id, target_server_name=srv_name, error_message=exc.message, ip_address=ip,
        )
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/{account_id}/{server_id}/rebuild")
async def rebuild_server(
    account_id: int,
    server_id: int,
    payload: RebuildServerRequest,
    request: Request,
    admin: AdminUser = Depends(require_permission("servers.rebuild")),
    db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    try:
        srv = await client.get_server(server_id)
        if payload.confirm_server_name.strip() != srv["name"]:
            raise HTTPException(status_code=400, detail="نام واردشده با نام سرور مطابقت ندارد.")

        arch = (srv.get("server_type") or {}).get("architecture", "x86")
        images = await client.list_images(image_type="system", status="available")
        matched = next(
            (i for i in images if (str(i["id"]) == str(payload.image) or i.get("name") == payload.image) and i.get("architecture", "x86") == arch),
            None,
        )
        if not matched:
            raise HTTPException(status_code=400, detail=f"ایمیج '{payload.image}' برای معماری {arch} موجود نیست.")

        res = await client.server_action(server_id, "rebuild", payload={"image": matched["id"]})
        action = res.get("action") or {}
        if action.get("id") and action.get("status") != "success":
            action = await client.wait_for_action(action["id"], timeout_seconds=300)

        record_audit_log(
            db, operation="server.rebuild", result="success", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name, target_server_id=server_id, target_server_name=srv["name"],
            previous_config={"image": (srv.get("image") or {}).get("name")}, new_config={"image": matched.get("name")}, ip_address=ip,
        )
        return {"ok": True, "action": action, "dry_run": bool(res.get("dry_run"))}
    except HetznerAPIError as exc:
        record_audit_log(db, operation="server.rebuild", result="failure", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, target_server_id=server_id, error_message=exc.message, ip_address=ip)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/{account_id}/{server_id}")
async def delete_server(
    account_id: int,
    server_id: int,
    payload: DeleteServerRequest,
    request: Request,
    admin: AdminUser = Depends(require_permission("servers.delete")),
    db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    ip = get_client_ip(request)
    try:
        srv = await client.get_server(server_id)
        if payload.confirm_server_name.strip() != srv["name"]:
            raise HTTPException(status_code=400, detail="برای حذف سرور باید نام دقیق سرور را تایپ کنید.")
        prev = {"name": srv["name"], "server_type": (srv.get("server_type") or {}).get("name"), "ipv4": ((srv.get("public_net") or {}).get("ipv4") or {}).get("ip")}
        res = await client.delete_server(server_id)
        action = res.get("action") or {}
        if action.get("id") and action.get("status") != "success":
            await client.wait_for_action(action["id"], timeout_seconds=120)

        record_audit_log(
            db, operation="server.delete", result="success", admin_id=admin.id, admin_username=admin.username,
            account_id=acc.id, account_name=acc.name, target_server_id=server_id, target_server_name=srv["name"],
            previous_config=prev, ip_address=ip,
        )
        return {"ok": True, "deleted_server_id": server_id, "dry_run": bool(res.get("dry_run"))}
    except HetznerAPIError as exc:
        record_audit_log(db, operation="server.delete", result="failure", admin_id=admin.id, admin_username=admin.username, account_id=acc.id, account_name=acc.name, target_server_id=server_id, error_message=exc.message, ip_address=ip)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
