import pyotp
from app.models.admin import AdminUser
from app.security.crypto import TokenEncryptor


def test_unauthenticated_access_blocked(client):
    assert client.get("/api/v1/accounts").status_code == 401
    assert client.get("/api/v1/servers").status_code == 401
    assert client.get("/api/v1/dashboard/summary").status_code == 401


def test_csrf_protection_enforced(client):
    res = client.post("/api/v1/auth/login", json={"username": "admin", "password": "SuperStrongPassword!2026"})
    assert res.status_code == 200
    # Missing X-CSRF-Token on POST must fail with 403
    r = client.post("/api/v1/accounts", json={"name": "prod", "api_token": "tok_12345678901234567890"})
    assert r.status_code == 403


def test_login_rate_limiting(client):
    for _ in range(4):
        r = client.post("/api/v1/auth/login", json={"username": "admin", "password": "WrongPassword123!"})
        assert r.status_code == 401
    # 5th failed attempt triggers lockout (429)
    r5 = client.post("/api/v1/auth/login", json={"username": "admin", "password": "WrongPassword123!"})
    assert r5.status_code == 429


def test_totp_2fa_full_lifecycle(auth_client, db_session):
    setup = auth_client.post("/api/v1/auth/totp/setup")
    assert setup.status_code == 200
    secret = setup.json()["secret"]

    code = pyotp.TOTP(secret).now()
    enable = auth_client.post("/api/v1/auth/totp/enable", json={"code": code})
    assert enable.status_code == 200
    assert len(enable.json()["recovery_codes"]) == 8

    # Logout and re-login without TOTP -> requires_totp=True
    auth_client.post("/api/v1/auth/logout")
    step1 = auth_client.post("/api/v1/auth/login", json={"username": "admin", "password": "SuperStrongPassword!2026"})
    assert step1.status_code == 200
    assert step1.json()["requires_totp"] is True
    assert step1.json()["authenticated"] is False

    # Re-login with valid TOTP -> authenticated
    step2 = auth_client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "SuperStrongPassword!2026", "totp_code": pyotp.TOTP(secret).now()},
    )
    assert step2.status_code == 200
    assert step2.json()["authenticated"] is True
