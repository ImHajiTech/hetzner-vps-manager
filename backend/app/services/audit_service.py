from typing import Any, Dict, Optional
from sqlalchemy.orm import Session
from app.core.logging_config import redact_dict, redact_sensitive_text
from app.models.audit import AuditLog


def record_audit_log(
    db: Session,
    *,
    operation: str,
    result: str,
    admin_id: Optional[int] = None,
    admin_username: str = "system",
    account_id: Optional[int] = None,
    account_name: Optional[str] = None,
    target_server_id: Optional[int] = None,
    target_server_name: Optional[str] = None,
    previous_config: Optional[Dict[str, Any]] = None,
    new_config: Optional[Dict[str, Any]] = None,
    error_message: Optional[str] = None,
    ip_address: str = "unknown",
) -> AuditLog:
    entry = AuditLog(
        admin_id=admin_id,
        admin_username=admin_username,
        operation=operation,
        account_id=account_id,
        account_name=account_name,
        target_server_id=target_server_id,
        target_server_name=target_server_name,
        previous_config=redact_dict(previous_config) if previous_config is not None else None,
        new_config=redact_dict(new_config) if new_config is not None else None,
        result=result,
        error_message=redact_sensitive_text(error_message) if error_message else None,
        ip_address=ip_address,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry
