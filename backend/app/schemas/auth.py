from datetime import datetime
from typing import List
from pydantic import BaseModel, Field, field_validator
from app.security.permissions import VALID_PERMISSIONS_SET


class LoginRequest(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=1, max_length=256)
    totp_code: str | None = Field(default=None, max_length=32)


class AdminProfile(BaseModel):
    id: int
    username: str
    display_name: str
    is_superuser: bool
    all_accounts: bool
    allowed_account_ids: List[int] = Field(default_factory=list)
    permissions: List[str] = Field(default_factory=list)
    totp_enabled: bool
    last_login_at: datetime | None
    created_at: datetime


class LoginResponse(BaseModel):
    authenticated: bool
    requires_totp: bool = False
    csrf_token: str | None = None
    admin: AdminProfile | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)


class TotpSetupResponse(BaseModel):
    secret: str
    provisioning_uri: str


class TotpVerifyRequest(BaseModel):
    code: str = Field(min_length=6, max_length=16)


class TotpEnabledResponse(BaseModel):
    enabled: bool
    recovery_codes: List[str]


class TotpDisableRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)
    code: str = Field(min_length=6, max_length=32)


class SessionInfo(BaseModel):
    id: int
    ip_address: str
    user_agent: str
    created_at: datetime
    last_active_at: datetime
    expires_at: datetime
    is_current: bool


# --- Multi-Admin & RBAC Management Schemas ---
class AdminCreateRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_.-]+$")
    display_name: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=12, max_length=256)
    is_active: bool = True
    is_superuser: bool = False
    all_accounts: bool = False
    allowed_account_ids: List[int] = Field(default_factory=list)
    permissions: List[str] = Field(default_factory=list)

    @field_validator("permissions")
    @classmethod
    def validate_permissions(cls, v: List[str]) -> List[str]:
        invalid = [p for p in v if p not in VALID_PERMISSIONS_SET]
        if invalid:
            raise ValueError(f"Invalid permission(s): {', '.join(invalid)}")
        return list(dict.fromkeys(v))


class AdminUpdateRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=128)
    is_active: bool | None = None
    is_superuser: bool | None = None
    all_accounts: bool | None = None
    allowed_account_ids: List[int] | None = None
    permissions: List[str] | None = None

    @field_validator("permissions")
    @classmethod
    def validate_permissions(cls, v: List[str] | None) -> List[str] | None:
        if v is None:
            return None
        invalid = [p for p in v if p not in VALID_PERMISSIONS_SET]
        if invalid:
            raise ValueError(f"Invalid permission(s): {', '.join(invalid)}")
        return list(dict.fromkeys(v))


class AdminResetPasswordRequest(BaseModel):
    new_password: str = Field(min_length=12, max_length=256)


class AdminUserOut(BaseModel):
    id: int
    username: str
    display_name: str
    is_active: bool
    is_superuser: bool
    all_accounts: bool
    allowed_account_ids: List[int] = Field(default_factory=list)
    permissions: List[str] = Field(default_factory=list)
    totp_enabled: bool
    last_login_at: datetime | None
    created_at: datetime
