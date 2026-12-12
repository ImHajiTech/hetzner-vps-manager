import math
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.admin import AdminUser
from app.models.audit import AuditLog
from app.security.deps import require_permission
from app.security.permissions import get_allowed_account_ids

router = APIRouter(prefix="/audit-logs", tags=["Audit Logs"])


@router.get("")
def list_audit_logs(
    operation: Optional[str] = Query(default=None, max_length=80),
    result: Optional[str] = Query(default=None, pattern="^(success|failure|pending)$"),
    search: Optional[str] = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    admin: AdminUser = Depends(require_permission("audit.view")),
    db: Session = Depends(get_db),
):
    allowed_ids = get_allowed_account_ids(db, admin)
    q = db.query(AuditLog)
    if allowed_ids is not None:
        if allowed_ids:
            q = q.filter((AuditLog.account_id.in_(allowed_ids)) | (AuditLog.admin_id == admin.id))
        else:
            q = q.filter(AuditLog.admin_id == admin.id)
    if operation:
        q = q.filter(AuditLog.operation.ilike(f"%{operation}%"))
    if result:
        q = q.filter(AuditLog.result == result)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            (AuditLog.target_server_name.ilike(term))
            | (AuditLog.admin_username.ilike(term))
            | (AuditLog.account_name.ilike(term))
            | (AuditLog.operation.ilike(term))
        )

    total = q.count()
    total_pages = max(1, math.ceil(total / page_size))
    rows = q.order_by(AuditLog.timestamp.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [
            {
                "id": r.id,
                "timestamp": r.timestamp,
                "admin_username": r.admin_username,
                "operation": r.operation,
                "account_id": r.account_id,
                "account_name": r.account_name,
                "target_server_id": r.target_server_id,
                "target_server_name": r.target_server_name,
                "previous_config": r.previous_config,
                "new_config": r.new_config,
                "result": r.result,
                "error_message": r.error_message,
                "ip_address": r.ip_address,
            }
            for r in rows
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }
