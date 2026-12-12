import asyncio
from collections import Counter
from typing import Any, Dict, List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.account import HetznerAccount
from app.models.admin import AdminUser
from app.models.audit import AuditLog
from app.models.task import BackgroundTask
from app.security.crypto import TokenEncryptor
from app.security.deps import get_current_admin
from app.security.permissions import admin_has_permission, get_allowed_account_ids
from app.services.hetzner_client import HetznerAPIError, HetznerCloudClient, normalize_server_summary

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


async def _fetch_account_servers(account: HetznerAccount, raw_token: str) -> Dict[str, Any]:
    client = HetznerCloudClient(raw_token)
    try:
        servers = await client.list_servers()
        return {"account": account, "servers": [normalize_server_summary(s, account.id, account.name) for s in servers], "error": None}
    except HetznerAPIError as exc:
        return {"account": account, "servers": [], "error": {"account_id": account.id, "account_name": account.name, "message": exc.message}}


@router.get("/summary")
async def dashboard_summary(admin: AdminUser = Depends(get_current_admin), db: Session = Depends(get_db)):
    allowed_ids = get_allowed_account_ids(db, admin)
    q = db.query(HetznerAccount).filter(HetznerAccount.is_enabled.is_(True))
    if allowed_ids is not None:
        if not allowed_ids:
            accounts = []
        else:
            accounts = q.filter(HetznerAccount.id.in_(allowed_ids)).all()
    else:
        accounts = q.all()

    enc = TokenEncryptor()
    coros = []
    errors: List[Dict[str, Any]] = []
    for acc in accounts:
        try:
            raw = enc.decrypt(acc.encrypted_api_token)
            coros.append(_fetch_account_servers(acc, raw))
        except ValueError as exc:
            errors.append({"account_id": acc.id, "account_name": acc.name, "message": str(exc)})

    results = await asyncio.gather(*coros) if coros else []

    all_servers: List[Dict[str, Any]] = []
    account_costs: List[Dict[str, Any]] = []

    for r in results:
        acc = r["account"]
        srvs = r["servers"]
        if r["error"]:
            errors.append(r["error"])
        all_servers.extend(srvs)
        account_costs.append({
            "account_id": acc.id,
            "account_name": acc.name,
            "servers_count": len(srvs),
            "monthly_net": round(sum(s["monthly_price_net"] for s in srvs), 2),
            "monthly_gross": round(sum(s["monthly_price_gross"] for s in srvs), 2),
            "outgoing_traffic": sum(s["outgoing_traffic"] for s in srvs),
            "ingoing_traffic": sum(s["ingoing_traffic"] for s in srvs),
            "included_traffic": sum(s["included_traffic"] for s in srvs),
            "currency": "EUR",
        })

    running = sum(1 for s in all_servers if s["status"] == "running")
    stopped = sum(1 for s in all_servers if s["status"] == "off")
    ipv4_count = sum(1 for s in all_servers if s["ipv4"])
    ipv6_count = sum(1 for s in all_servers if s["ipv6"])
    dc_counts = Counter(s["datacenter"] or s["location"] or "unknown" for s in all_servers)
    loc_counts = Counter(s["location"] or "unknown" for s in all_servers)

    task_q = db.query(BackgroundTask)
    if allowed_ids is not None:
        task_q = task_q.filter(BackgroundTask.account_id.in_(allowed_ids)) if allowed_ids else task_q.filter(False)

    creation_tasks = task_q.filter(BackgroundTask.task_type == "create_server").count()
    active_creation_tasks = task_q.filter(BackgroundTask.task_type == "create_server", BackgroundTask.status.in_(["queued", "running"])).count()
    upgrade_tasks = task_q.filter(BackgroundTask.task_type == "upgrade_server").count()
    active_upgrade_tasks = task_q.filter(BackgroundTask.task_type == "upgrade_server", BackgroundTask.status.in_(["queued", "running"])).count()

    if admin_has_permission(admin, "audit.view"):
        log_q = db.query(AuditLog)
        if allowed_ids is not None:
            if allowed_ids:
                log_q = log_q.filter((AuditLog.account_id.in_(allowed_ids)) | (AuditLog.admin_id == admin.id))
            else:
                log_q = log_q.filter(AuditLog.admin_id == admin.id)
        recent_logs = log_q.order_by(AuditLog.timestamp.desc()).limit(10).all()
    else:
        recent_logs = db.query(AuditLog).filter(AuditLog.admin_id == admin.id).order_by(AuditLog.timestamp.desc()).limit(10).all()

    recent_tasks = task_q.order_by(BackgroundTask.created_at.desc()).limit(8).all()

    return {
        "accounts_count": len(accounts),
        "total_servers": len(all_servers),
        "running_servers": running,
        "stopped_servers": stopped,
        "other_status_servers": len(all_servers) - running - stopped,
        "total_ipv4": ipv4_count,
        "total_ipv6": ipv6_count,
        "total_outgoing_traffic": sum(s["outgoing_traffic"] for s in all_servers),
        "total_ingoing_traffic": sum(s["ingoing_traffic"] for s in all_servers),
        "total_included_traffic": sum(s["included_traffic"] for s in all_servers),
        "total_traffic": sum(s["total_traffic"] for s in all_servers),
        "total_monthly_net": round(sum(s["monthly_price_net"] for s in all_servers), 2),
        "total_monthly_gross": round(sum(s["monthly_price_gross"] for s in all_servers), 2),
        "currency": "EUR",
        "price_disclaimer": "ارقام نمایش‌داده‌شده برآورد ماهانه بر اساس نرخ رسمی API هتزنر است و ممکن است با فاکتور نهایی متفاوت باشد.",
        "creation_tasks_total": creation_tasks,
        "creation_tasks_active": active_creation_tasks,
        "upgrade_tasks_total": upgrade_tasks,
        "upgrade_tasks_active": active_upgrade_tasks,
        "datacenter_distribution": [{"name": k, "count": v} for k, v in dc_counts.most_common()],
        "location_distribution": [{"name": k, "count": v} for k, v in loc_counts.most_common()],
        "account_cost_breakdown": account_costs,
        "recent_tasks": [
            {
                "id": t.id,
                "task_type": t.task_type,
                "status": t.status,
                "progress": t.progress,
                "step_message": t.step_message,
                "server_name": t.server_name,
                "account_name": t.account_name,
                "created_at": t.created_at,
                "error_message": t.error_message,
            }
            for t in recent_tasks
        ],
        "recent_activity": [
            {
                "id": l.id,
                "timestamp": l.timestamp,
                "admin_username": l.admin_username,
                "operation": l.operation,
                "account_name": l.account_name,
                "target_server_name": l.target_server_name,
                "result": l.result,
                "error_message": l.error_message,
            }
            for l in recent_logs
        ],
        "errors": errors,
    }
