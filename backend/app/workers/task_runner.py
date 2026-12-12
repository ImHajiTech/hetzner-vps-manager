import asyncio
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Coroutine, Dict, Optional, Set
from sqlalchemy.orm import Session
from app.core.database import SessionLocal
from app.core.logging_config import redact_sensitive_text
from app.models.task import BackgroundTask
from app.services.audit_service import record_audit_log
from app.services.hetzner_client import HetznerAPIError, HetznerCloudClient, normalize_server_summary

logger = logging.getLogger(__name__)


class TaskManager:
    def __init__(self):
        self._tasks: Set[asyncio.Task] = set()

    def create_task_record(
        self,
        db: Session,
        *,
        task_type: str,
        account_id: int,
        account_name: str,
        admin_username: str,
        server_id: Optional[int] = None,
        server_name: Optional[str] = None,
        payload_summary: Optional[Dict[str, Any]] = None,
        initial_step: str = "در صف اجرا...",
    ) -> BackgroundTask:
        task = BackgroundTask(
            id=str(uuid.uuid4()),
            task_type=task_type,
            status="queued",
            progress=0,
            step_message=initial_step,
            account_id=account_id,
            account_name=account_name,
            server_id=server_id,
            server_name=server_name,
            admin_username=admin_username,
            payload_summary=payload_summary or {},
        )
        db.add(task)
        db.commit()
        db.refresh(task)
        return task

    def spawn(self, coro: Coroutine[Any, Any, None]) -> asyncio.Task:
        task = asyncio.create_task(coro)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return task


task_manager = TaskManager()


def _update_task(task_id: str, **kwargs) -> None:
    completed = kwargs.pop("completed", False)
    db = SessionLocal()
    try:
        t = db.query(BackgroundTask).filter(BackgroundTask.id == task_id).first()
        if not t:
            return
        for k, v in kwargs.items():
            if v is not None:
                if k == "error_message":
                    v = redact_sensitive_text(str(v))
                setattr(t, k, v)
        if completed:
            t.completed_at = datetime.now(timezone.utc)
        db.commit()
    finally:
        db.close()


async def run_create_server_task(
    *,
    task_id: str,
    client: HetznerCloudClient,
    account_id: int,
    account_name: str,
    payload: Dict[str, Any],
    enable_backups: bool = False,
    admin_id: int,
    admin_username: str,
    ip_address: str,
) -> None:
    _update_task(task_id, status="running", progress=10, step_message="در حال ارسال درخواست ساخت سرور به API هتزنر...")
    try:
        res = await client.create_server(payload)
        server = res["server"]
        action = res.get("action") or {}
        action_id = action.get("id")
        server_id = server["id"]
        server_name = server["name"]

        _update_task(
            task_id,
            progress=30,
            server_id=server_id,
            server_name=server_name,
            hetzner_action_id=action_id,
            step_message="درخواست ثبت شد؛ در حال انتظار برای تکمیل راه‌اندازی سرور در هتزنر...",
        )

        if action_id and action.get("status") != "success":
            await client.wait_for_action(
                action_id,
                on_progress=lambda p, _st: _update_task(task_id, progress=min(90, 30 + int(p * 0.6)), step_message=f"در حال راه‌اندازی سرور ({p}٪)..."),
            )

        if enable_backups and not res.get("dry_run"):
            _update_task(task_id, progress=92, step_message="در حال فعال‌سازی بکاپ خودکار سرور...")
            try:
                bk_res = await client.server_action(server_id, "enable_backup")
                bk_action = bk_res.get("action") or {}
                if bk_action.get("id") and bk_action.get("status") != "success":
                    await client.wait_for_action(bk_action["id"], timeout_seconds=120)
            except Exception as bk_exc:
                logger.warning("Server %s created, but enable_backup failed: %s", server_id, bk_exc)

        final_server = server if res.get("dry_run") else await client.get_server(server_id)
        normalized = normalize_server_summary(final_server, account_id, account_name)

        _update_task(
            task_id,
            status="success",
            progress=100,
            step_message="سرور با موفقیت ایجاد شد.",
            result_data={"server": normalized, "dry_run": bool(res.get("dry_run"))},
            completed=True,
        )

        db = SessionLocal()
        try:
            record_audit_log(
                db,
                operation="server.create",
                result="success",
                admin_id=admin_id,
                admin_username=admin_username,
                account_id=account_id,
                account_name=account_name,
                target_server_id=server_id,
                target_server_name=server_name,
                new_config={"server_type": normalized["server_type"], "location": normalized["location"], "image": normalized["image_name"], "ipv4": normalized["ipv4"]},
                ip_address=ip_address,
            )
        finally:
            db.close()

    except Exception as exc:
        msg = exc.message if isinstance(exc, HetznerAPIError) else str(exc)
        logger.exception("Create server task %s failed", task_id)
        _update_task(task_id, status="error", step_message="خطا در ایجاد سرور", error_message=msg, completed=True)
        db = SessionLocal()
        try:
            record_audit_log(
                db,
                operation="server.create",
                result="failure",
                admin_id=admin_id,
                admin_username=admin_username,
                account_id=account_id,
                account_name=account_name,
                target_server_name=payload.get("name"),
                new_config={"server_type": payload.get("server_type"), "location": payload.get("location"), "image": payload.get("image")},
                error_message=msg,
                ip_address=ip_address,
            )
        finally:
            db.close()


async def run_upgrade_server_task(
    *,
    task_id: str,
    client: HetznerCloudClient,
    account_id: int,
    account_name: str,
    server_id: int,
    target_server_type: str,
    upgrade_disk: bool,
    auto_poweron_after: bool,
    previous_config: Dict[str, Any],
    admin_id: int,
    admin_username: str,
    ip_address: str,
) -> None:
    _update_task(task_id, status="running", progress=5, step_message="در حال بررسی وضعیت سرور...")
    server_name = previous_config.get("name", str(server_id))
    was_running = previous_config.get("status") != "off"

    try:
        current = await client.get_server(server_id)
        server_name = current.get("name", server_name)

        if current.get("status") != "off":
            _update_task(task_id, progress=15, step_message="در حال خاموش کردن ایمن سرور (Shutdown)...")
            sd_res = await client.server_action(server_id, "shutdown")
            sd_action = sd_res.get("action") or {}
            if sd_action.get("id") and sd_action.get("status") != "success":
                await client.wait_for_action(sd_action["id"])

            if not sd_res.get("dry_run"):
                turned_off = False
                for _ in range(15):
                    refreshed = await client.get_server(server_id)
                    if refreshed.get("status") == "off":
                        turned_off = True
                        break
                    await asyncio.sleep(3)
                if not turned_off:
                    _update_task(task_id, progress=30, step_message="در حال اجرای Power Off اجباری...")
                    po_res = await client.server_action(server_id, "poweroff")
                    po_action = po_res.get("action") or {}
                    if po_action.get("id") and po_action.get("status") != "success":
                        await client.wait_for_action(po_action["id"])

        _update_task(task_id, progress=40, step_message=f"در حال تغییر پلن به {target_server_type} (upgrade_disk={upgrade_disk})...")
        ct_res = await client.change_server_type(server_id, target_server_type, upgrade_disk=upgrade_disk)
        ct_action = ct_res.get("action") or {}
        ct_action_id = ct_action.get("id")
        _update_task(task_id, hetzner_action_id=ct_action_id)

        if ct_action_id and ct_action.get("status") != "success":
            await client.wait_for_action(
                ct_action_id,
                on_progress=lambda p, _st: _update_task(task_id, progress=min(80, 40 + int(p * 0.4)), step_message=f"در حال تغییر پلن ({p}٪)..."),
            )

        if auto_poweron_after and was_running:
            _update_task(task_id, progress=85, step_message="در حال روشن کردن مجدد سرور...")
            on_res = await client.server_action(server_id, "poweron")
            on_action = on_res.get("action") or {}
            if on_action.get("id") and on_action.get("status") != "success":
                await client.wait_for_action(on_action["id"])

        _update_task(task_id, progress=95, step_message="در حال دریافت مشخصات نهایی سرور...")
        final_server = await client.get_server(server_id)
        normalized = normalize_server_summary(final_server, account_id, account_name)

        _update_task(
            task_id,
            status="success",
            progress=100,
            step_message="ارتقای سرور با موفقیت توسط هتزنر تایید شد.",
            result_data={"server": normalized, "upgrade_disk": upgrade_disk, "dry_run": bool(ct_res.get("dry_run"))},
            completed=True,
        )

        db = SessionLocal()
        try:
            record_audit_log(
                db,
                operation="server.upgrade",
                result="success",
                admin_id=admin_id,
                admin_username=admin_username,
                account_id=account_id,
                account_name=account_name,
                target_server_id=server_id,
                target_server_name=server_name,
                previous_config=previous_config,
                new_config={"server_type": normalized["server_type"], "cores": normalized["cores"], "memory_gb": normalized["memory_gb"], "disk_gb": normalized["disk_gb"], "upgrade_disk": upgrade_disk},
                ip_address=ip_address,
            )
        finally:
            db.close()

    except Exception as exc:
        msg = exc.message if isinstance(exc, HetznerAPIError) else str(exc)
        logger.exception("Upgrade server task %s failed", task_id)
        _update_task(task_id, status="error", step_message="خطا در تغییر پلن سرور", error_message=msg, completed=True)
        db = SessionLocal()
        try:
            record_audit_log(
                db,
                operation="server.upgrade",
                result="failure",
                admin_id=admin_id,
                admin_username=admin_username,
                account_id=account_id,
                account_name=account_name,
                target_server_id=server_id,
                target_server_name=server_name,
                previous_config=previous_config,
                new_config={"target_server_type": target_server_type, "upgrade_disk": upgrade_disk},
                error_message=msg,
                ip_address=ip_address,
            )
        finally:
            db.close()
