from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.admin import AdminUser
from app.models.task import BackgroundTask
from app.security.deps import get_current_admin
from app.security.permissions import assert_account_access, get_allowed_account_ids

router = APIRouter(prefix="/tasks", tags=["Background Tasks"])


def _serialize(t: BackgroundTask):
    return {
        "id": t.id,
        "task_type": t.task_type,
        "status": t.status,
        "progress": t.progress,
        "step_message": t.step_message,
        "account_id": t.account_id,
        "account_name": t.account_name,
        "server_id": t.server_id,
        "server_name": t.server_name,
        "hetzner_action_id": t.hetzner_action_id,
        "admin_username": t.admin_username,
        "payload_summary": t.payload_summary,
        "result_data": t.result_data,
        "error_message": t.error_message,
        "created_at": t.created_at,
        "updated_at": t.updated_at,
        "completed_at": t.completed_at,
    }


@router.get("")
def list_tasks(
    task_type: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=30, ge=1, le=100),
    admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    allowed_ids = get_allowed_account_ids(db, admin)
    q = db.query(BackgroundTask)
    if allowed_ids is not None:
        if not allowed_ids:
            return {"items": []}
        q = q.filter(BackgroundTask.account_id.in_(allowed_ids))
    if task_type:
        q = q.filter(BackgroundTask.task_type == task_type)
    if status_filter:
        q = q.filter(BackgroundTask.status == status_filter)
    rows = q.order_by(BackgroundTask.created_at.desc()).limit(limit).all()
    return {"items": [_serialize(r) for r in rows]}


@router.get("/{task_id}")
def get_task(task_id: str, admin: AdminUser = Depends(get_current_admin), db: Session = Depends(get_db)):
    t = db.query(BackgroundTask).filter(BackgroundTask.id == task_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="تسک مورد نظر یافت نشد.")
    assert_account_access(db, admin, t.account_id)
    return _serialize(t)
