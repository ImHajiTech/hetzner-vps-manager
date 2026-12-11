from datetime import datetime
from typing import List
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=1, max_length=256)
    totp_code: str | None = Field(default=None, max_length=32)


class AdminProfile(BaseModel):
    id: int
    username: str
    display_name: str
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
