import httpx
import pytest
from app.models.account import HetznerAccount
from app.models.audit import AuditLog
from app.security.crypto import TokenEncryptor, mask_api_token
from app.services.hetzner_client import HetznerCloudClient


def _seed_two_accounts(db_session):
    enc = TokenEncryptor()
    a1 = HetznerAccount(
        name="EU-Account-1",
        description="First",
        encrypted_api_token=enc.encrypt("hc_token_account_one_1234567890"),
        token_masked=mask_api_token("hc_token_account_one_1234567890"),
        is_enabled=True,
    )
    a2 = HetznerAccount(
        name="US-Account-2",
        description="Second",
        encrypted_api_token=enc.encrypt("hc_token_account_two_1234567890"),
        token_masked=mask_api_token("hc_token_account_two_1234567890"),
        is_enabled=True,
    )
    db_session.add_all([a1, a2])
    db_session.commit()
    db_session.refresh(a1)
    db_session.refresh(a2)
    return a1, a2


def test_rbac_admin_creation_account_scoping_and_permissions(auth_client, db_session):
    a1, a2 = _seed_two_accounts(db_session)

    # Superuser creates a restricted operator who ONLY sees a1 and CANNOT delete servers or manage admins
    create_res = auth_client.post(
        "/api/v1/admins",
        json={
            "username": "operator1",
            "display_name": "اپراتور سرور",
            "password": "OperatorStrongPassword!2026",
            "is_superuser": False,
            "all_accounts": False,
            "allowed_account_ids": [a1.id],
            "permissions": ["servers.view", "servers.power", "servers.reset_password"],
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["username"] == "operator1"
    assert created["is_superuser"] is False
    assert created["all_accounts"] is False
    assert created["allowed_account_ids"] == [a1.id]
    assert "servers.delete" not in created["permissions"]
    assert "servers.reset_password" in created["permissions"]

    # Superuser cannot delete or demote self
    me = auth_client.get("/api/v1/auth/me").json()["admin"]
    assert auth_client.delete(f"/api/v1/admins/{me['id']}").status_code == 400
    assert auth_client.patch(f"/api/v1/admins/{me['id']}", json={"is_superuser": False}).status_code == 400

    # Logout superuser and login as restricted operator1
    auth_client.post("/api/v1/auth/logout")
    login_res = auth_client.post(
        "/api/v1/auth/login",
        json={"username": "operator1", "password": "OperatorStrongPassword!2026"},
    )
    assert login_res.status_code == 200
    auth_client.headers.update({"X-CSRF-Token": login_res.json()["csrf_token"]})

    # Operator1 cannot access /api/v1/admins (superuser only)
    assert auth_client.get("/api/v1/admins").status_code == 403

    # Operator1 only sees a1 in /api/v1/accounts, NOT a2
    accs = auth_client.get("/api/v1/accounts").json()
    assert [a["id"] for a in accs] == [a1.id]

    # Operator1 CANNOT access server details on unassigned account a2 -> 403
    assert auth_client.get(f"/api/v1/servers/{a2.id}/101").status_code == 403

    # Operator1 CANNOT delete a server even on assigned account a1 (missing servers.delete) -> 403
    del_res = auth_client.request("DELETE", f"/api/v1/servers/{a1.id}/101", json={"confirm_server_name": "srv-1"})
    assert del_res.status_code == 403

    # Operator1 CANNOT create a server (missing servers.create) -> 403
    cr_res = auth_client.post(
        "/api/v1/servers",
        json={"account_id": a1.id, "name": "test-1", "location": "nbg1", "server_type": "cx22", "image": "ubuntu-24.04"},
    )
    assert cr_res.status_code == 403

    # Operator1 CANNOT upgrade a server (missing servers.upgrade) -> 403
    assert auth_client.get(f"/api/v1/upgrades/{a1.id}/101/preview").status_code == 403

    # Operator1 CANNOT view audit logs (missing audit.view) -> 403
    assert auth_client.get("/api/v1/audit-logs").status_code == 403


@pytest.mark.asyncio
async def test_mocked_hetzner_reset_password_action():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/servers/101/actions/reset_password" and request.method == "POST":
            return httpx.Response(
                201,
                json={
                    "root_password": "NewRootPassword#98765",
                    "action": {"id": 9001, "command": "reset_password", "status": "success", "progress": 100},
                },
            )
        return httpx.Response(404, json={"error": {"code": "not_found", "message": "not found"}})

    client = HetznerCloudClient("test_token_1234567890", dry_run=False, transport=httpx.MockTransport(handler))
    res = await client.reset_server_password(101)
    assert res["root_password"] == "NewRootPassword#98765"
    assert res["action"]["status"] == "success"


def test_reset_password_endpoint_and_audit_redaction(auth_client, db_session, monkeypatch):
    a1, _a2 = _seed_two_accounts(db_session)

    async def fake_get_server(self, server_id: int):
        return {"id": server_id, "name": "prod-01", "status": "running"}

    async def fake_reset_pw(self, server_id: int):
        return {
            "root_password": "UltraSecretRootPass!777",
            "action": {"id": 777777777777, "command": "reset_password", "status": "success", "progress": 100},
        }

    monkeypatch.setattr(HetznerCloudClient, "get_server", fake_get_server)
    monkeypatch.setattr(HetznerCloudClient, "reset_server_password", fake_reset_pw)

    # Without explicit confirmation -> 400
    r_no_confirm = auth_client.post(f"/api/v1/servers/{a1.id}/101/reset-password", json={"confirm_destructive": False})
    assert r_no_confirm.status_code == 400

    # With explicit confirmation -> 200 with new root_password
    r_ok = auth_client.post(f"/api/v1/servers/{a1.id}/101/reset-password", json={"confirm_destructive": True})
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["ok"] is True
    assert body["root_password"] == "UltraSecretRootPass!777"

    # Verify audit log recorded the event WITHOUT leaking the root password
    log = db_session.query(AuditLog).filter(AuditLog.operation == "server.reset_password").first()
    assert log is not None
    assert log.result == "success"
    assert "UltraSecretRootPass!777" not in str(log.new_config)
    assert "UltraSecretRootPass!777" not in str(log.error_message)
