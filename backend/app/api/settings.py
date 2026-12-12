import json
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.database import get_db
from app.models.admin import AdminUser
from app.models.settings import AppSetting
from app.schemas.resources import AppSettingsUpdate
from app.security.deps import get_current_admin, require_permission

router = APIRouter(prefix="/settings", tags=["Settings"])

DEFAULTS = {
    "language": "fa",
    "use_jalali_dates": True,
    "use_persian_digits": True,
    "default_ssh_allowed_cidr": "",
    "auto_refresh_seconds": 30,
    "show_gross_prices": False,
}


def _load_all(db: Session) -> dict:
    result = dict(DEFAULTS)
    for row in db.query(AppSetting).all():
        try:
            result[row.key] = json.loads(row.value)
        except Exception:
            result[row.key] = row.value
    result["dry_run_mode"] = get_settings().DRY_RUN
    result["app_env"] = get_settings().APP_ENV
    return result


@router.get("")
def get_app_settings(_admin: AdminUser = Depends(get_current_admin), db: Session = Depends(get_db)):
    return _load_all(db)


@router.put("")
def update_app_settings(payload: AppSettingsUpdate, _admin: AdminUser = Depends(require_permission('settings.manage')), db: Session = Depends(get_db)):
    updates = payload.model_dump(exclude_none=True)
    for k, v in updates.items():
        if k not in DEFAULTS:
            continue
        row = db.query(AppSetting).filter(AppSetting.key == k).first()
        serialized = json.dumps(v)
        if row:
            row.value = serialized
        else:
            db.add(AppSetting(key=k, value=serialized))
    db.commit()
    return _load_all(db)
