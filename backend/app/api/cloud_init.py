from fastapi import APIRouter, Depends, HTTPException
from app.models.admin import AdminUser
from app.schemas.resources import CloudInitValidateRequest, CloudInitValidateResponse
from app.schemas.server import CloudInitOptions
from app.security.deps import get_current_admin
from app.services.cloud_init_service import build_cloud_init_yaml, validate_cloud_init_yaml

router = APIRouter(prefix="/cloud-init", tags=["Cloud-Init"])


@router.post("/preview")
def preview_cloud_init(opts: CloudInitOptions, _admin: AdminUser = Depends(get_current_admin)):
    try:
        rendered = build_cloud_init_yaml(opts)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    valid, errors, warnings, keys = validate_cloud_init_yaml(rendered)
    return {"yaml": rendered, "valid": valid, "errors": errors, "warnings": warnings, "parsed_keys": keys}


@router.post("/validate", response_model=CloudInitValidateResponse)
def validate_cloud_init(payload: CloudInitValidateRequest, _admin: AdminUser = Depends(get_current_admin)):
    valid, errors, warnings, keys = validate_cloud_init_yaml(payload.yaml_content)
    return CloudInitValidateResponse(valid=valid, errors=errors, warnings=warnings, parsed_keys=keys)
