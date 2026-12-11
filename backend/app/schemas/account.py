from datetime import datetime
from pydantic import BaseModel, Field


class AccountCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=255)
    api_token: str = Field(min_length=16, max_length=256)
    is_enabled: bool = True


class AccountUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=255)
    is_enabled: bool | None = None


class AccountRotateToken(BaseModel):
    new_api_token: str = Field(min_length=16, max_length=256)


class AccountOut(BaseModel):
    id: int
    name: str
    description: str
    token_masked: str
    is_enabled: bool
    last_tested_at: datetime | None
    last_test_ok: bool | None
    last_test_error: str | None
    created_at: datetime
    updated_at: datetime


class AccountTestResult(BaseModel):
    ok: bool
    message: str
    locations_count: int = 0
    servers_count: int = 0
    tested_at: datetime
