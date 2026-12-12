import asyncio
from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.admin import AdminUser
from app.models.task import IdempotencyRecord
from app.schemas.upgrade import ExecuteUpgradeRequest, UpgradePreviewResponse
from app.security.deps import get_client_ip, require_permission
from app.services.account_client_factory import get_account_and_client
from app.services.hetzner_client import HetznerAPIError
from app.services.upgrade_service import evaluate_upgrade_compatibility
from app.workers.task_runner import run_upgrade_server_task, task_manager

router = APIRouter(prefix="/upgrades", tags=["Server Upgrades"])


@router.get("/{account_id}/{server_id}/preview", response_model=UpgradePreviewResponse)
async def preview_upgrade(
    account_id: int,
    server_id: int,
    admin: AdminUser = Depends(require_permission("servers.upgrade")),
    db: Session = Depends(get_db),
):
    acc, client = get_account_and_client(db, account_id, admin=admin)
    try:
        server, server_types = await asyncio.gather(client.get_server(server_id), client.list_server_types())
    except HetznerAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return evaluate_upgrade_compatibility(
        account_id=acc.id,
        account_name=acc.name,
        server=server,
        all_server_types=server_types,
    )


@router.post("/{account_id}/{server_id}/execute", status_code=status.HTTP_202_ACCEPTED)
async def execute_upgrade(
    account_id: int,
    server_id: int,
    payload: ExecuteUpgradeRequest,
    request: Request,
    idempotency_key: Optional[str] = Header(default=None, alias="X-Idempotency-Key"),
    admin: AdminUser = Depends(require_permission("servers.upgrade")),
    db: Session = Depends(get_db),
):
    if not payload.confirm_upgrade:
        raise HTTPException(status_code=400, detail="تایید صریح مدیر برای اجرای تغییر پلن الزامی است.")

    if idempotency_key:
        existing = db.query(IdempotencyRecord).filter(IdempotencyRecord.idempotency_key == idempotency_key).first()
        if existing:
            return existing.response_body

    acc, client = get_account_and_client(db, account_id, admin=admin)
    try:
        server, server_types = await asyncio.gather(client.get_server(server_id), client.list_server_types())
    except HetznerAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    preview = evaluate_upgrade_compatibility(account_id=acc.id, account_name=acc.name, server=server, all_server_types=server_types)
    target = next((t for t in preview.targets if t.spec.name == payload.target_server_type), None)
    if not target:
        raise HTTPException(status_code=400, detail=f"پلن مقصد '{payload.target_server_type}' یافت نشد.")
    if not target.compatible:
        raise HTTPException(status_code=400, detail=" ; ".join(target.incompatibility_reasons))

    if server.get("status") != "off" and not payload.confirm_poweroff:
        raise HTTPException(status_code=400, detail="سرور روشن است. تایید خاموش شدن موقت سرور (confirm_poweroff) الزامی است.")

    if payload.upgrade_disk and not payload.confirm_disk_irreversible:
        raise HTTPException(
            status_code=400,
            detail="ارتقای دیسک غیرقابل بازگشت است. تایید صریح (confirm_disk_irreversible) برای ادامه الزامی است.",
        )

    if target.direction == "downgrade" and not payload.confirm_downgrade:
        raise HTTPException(
            status_code=400,
            detail="درخواست شما کاهش منابع (دانگرید) است. تایید هشدار دانگرید (confirm_downgrade) الزامی است.",
        )

    previous_config = {
        "name": server["name"],
        "status": server.get("status"),
        "server_type": preview.current_spec.name,
        "cores": preview.current_spec.cores,
        "memory_gb": preview.current_spec.memory_gb,
        "disk_gb": preview.current_disk_gb,
        "monthly_price_net": preview.current_spec.monthly_price_net,
    }

    task = task_manager.create_task_record(
        db,
        task_type="upgrade_server",
        account_id=acc.id,
        account_name=acc.name,
        admin_username=admin.username,
        server_id=server_id,
        server_name=server["name"],
        payload_summary={
            "from_type": preview.current_spec.name,
            "to_type": payload.target_server_type,
            "upgrade_disk": payload.upgrade_disk,
            "direction": target.direction,
        },
        initial_step="آماده‌سازی عملیات تغییر پلن رسمی هتزنر...",
    )

    task_manager.spawn(
        run_upgrade_server_task(
            task_id=task.id,
            client=client,
            account_id=acc.id,
            account_name=acc.name,
            server_id=server_id,
            target_server_type=payload.target_server_type,
            upgrade_disk=payload.upgrade_disk,
            auto_poweron_after=payload.auto_poweron_after,
            previous_config=previous_config,
            admin_id=admin.id,
            admin_username=admin.username,
            ip_address=get_client_ip(request),
        )
    )

    response_body = {"task_id": task.id, "status": task.status, "server_id": server_id, "target_server_type": payload.target_server_type}
    if idempotency_key:
        db.add(IdempotencyRecord(idempotency_key=idempotency_key, operation="server.upgrade", admin_id=admin.id, status_code=202, response_body=response_body))
        db.commit()

    return response_body
