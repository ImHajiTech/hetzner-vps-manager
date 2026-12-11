import time
import httpx
import pytest
from app.services.hetzner_client import HetznerAPIError, HetznerCloudClient
from app.services.upgrade_service import evaluate_upgrade_compatibility


SAMPLE_SERVER_TYPES = [
    {
        "id": 1, "name": "cx22", "description": "CX22", "cores": 2, "memory": 4, "disk": 40,
        "architecture": "x86", "cpu_type": "shared", "deprecated": False,
        "prices": [{"location": "nbg1", "price_hourly": {"net": "0.006", "gross": "0.0071"}, "price_monthly": {"net": "3.79", "gross": "4.51"}}],
    },
    {
        "id": 2, "name": "cx32", "description": "CX32", "cores": 4, "memory": 8, "disk": 80,
        "architecture": "x86", "cpu_type": "shared", "deprecated": False,
        "prices": [{"location": "nbg1", "price_hourly": {"net": "0.011", "gross": "0.0131"}, "price_monthly": {"net": "6.80", "gross": "8.09"}}],
    },
    {
        "id": 3, "name": "cax21", "description": "CAX21 ARM", "cores": 4, "memory": 8, "disk": 80,
        "architecture": "arm", "cpu_type": "shared", "deprecated": False,
        "prices": [{"location": "nbg1", "price_hourly": {"net": "0.010", "gross": "0.0119"}, "price_monthly": {"net": "6.49", "gross": "7.72"}}],
    },
    {
        "id": 4, "name": "cx11-tiny", "description": "CX11 Tiny", "cores": 1, "memory": 2, "disk": 20,
        "architecture": "x86", "cpu_type": "shared", "deprecated": False,
        "prices": [{"location": "nbg1", "price_hourly": {"net": "0.004", "gross": "0.0048"}, "price_monthly": {"net": "2.49", "gross": "2.96"}}],
    },
    {
        "id": 5, "name": "cpx41-ash", "description": "CPX41 US only", "cores": 8, "memory": 16, "disk": 240,
        "architecture": "x86", "cpu_type": "shared", "deprecated": False,
        "prices": [{"location": "ash", "price_hourly": {"net": "0.04", "gross": "0.048"}, "price_monthly": {"net": "24.00", "gross": "28.56"}}],
    },
]

SAMPLE_SERVER = {
    "id": 101,
    "name": "prod-web-01",
    "status": "running",
    "created": "2026-01-15T10:00:00+00:00",
    "primary_disk_size": 40,
    "server_type": SAMPLE_SERVER_TYPES[0],
    "datacenter": {"name": "nbg1-dc3", "location": {"name": "nbg1"}},
    "public_net": {"ipv4": {"ip": "203.0.113.10"}, "ipv6": {"ip": "2001:db8::/64"}},
    "image": {"id": 15512617, "name": "ubuntu-24.04", "description": "Ubuntu 24.04"},
    "backup_window": None,
    "labels": {},
}


def test_upgrade_compatibility_rules():
    preview = evaluate_upgrade_compatibility(
        account_id=1, account_name="Main", server=SAMPLE_SERVER, all_server_types=SAMPLE_SERVER_TYPES
    )
    by_name = {t.spec.name: t for t in preview.targets}

    # CX22 -> CX32: compatible upgrade
    assert by_name["cx32"].compatible is True
    assert by_name["cx32"].direction == "upgrade"
    assert by_name["cx32"].cores_diff == 2
    assert by_name["cx32"].memory_gb_diff == 4.0
    assert by_name["cx32"].disk_gb_diff == 40
    assert by_name["cx32"].monthly_price_net_diff == 3.01
    assert by_name["cx32"].disk_upgrade_possible is True

    # ARM incompatible with x86
    assert by_name["cax21"].compatible is False
    assert any("معماری" in r for r in by_name["cax21"].incompatibility_reasons)

    # Smaller disk incompatible
    assert by_name["cx11-tiny"].compatible is False
    assert any("دیسک" in r for r in by_name["cx11-tiny"].incompatibility_reasons)

    # Different location unavailable
    assert by_name["cpx41-ash"].compatible is False
    assert by_name["cpx41-ash"].available_in_location is False


@pytest.mark.asyncio
async def test_mocked_hetzner_client_create_reboot_upgrade_delete_and_errors():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path))
        if request.url.path == "/v1/servers" and request.method == "POST":
            return httpx.Response(201, json={"server": SAMPLE_SERVER, "action": {"id": 500, "status": "running", "progress": 50}})
        if request.url.path == "/v1/actions/500":
            return httpx.Response(200, json={"action": {"id": 500, "status": "success", "progress": 100}})
        if request.url.path == "/v1/servers/101/actions/reboot":
            return httpx.Response(201, json={"action": {"id": 501, "status": "success", "progress": 100}})
        if request.url.path == "/v1/servers/101/actions/change_type":
            body = request.read().decode()
            assert '"server_type":"cx32"' in body.replace(" ", "")
            assert '"upgrade_disk":false' in body.replace(" ", "")
            return httpx.Response(201, json={"action": {"id": 502, "status": "success", "progress": 100}})
        if request.url.path == "/v1/servers/101" and request.method == "DELETE":
            return httpx.Response(200, json={"action": {"id": 503, "status": "success", "progress": 100}})
        if request.url.path == "/v1/servers/401":
            return httpx.Response(401, json={"error": {"code": "unauthorized", "message": "unable to authenticate"}})
        if request.url.path == "/v1/servers/429":
            return httpx.Response(429, headers={"Retry-After": "1"}, json={"error": {"code": "rate_limit_exceeded", "message": "too many requests"}})
        return httpx.Response(404, json={"error": {"code": "not_found", "message": "not found"}})

    client = HetznerCloudClient("test_token_1234567890", dry_run=False, transport=httpx.MockTransport(handler), poll_interval=0.01, max_retries=0)

    created = await client.create_server({"name": "prod-web-01", "server_type": "cx22", "image": "ubuntu-24.04", "location": "nbg1"})
    assert created["server"]["id"] == 101
    act = await client.wait_for_action(500)
    assert act["status"] == "success"

    reb = await client.server_action(101, "reboot")
    assert reb["action"]["status"] == "success"

    upg = await client.change_server_type(101, "cx32", upgrade_disk=False)
    assert upg["action"]["status"] == "success"

    deleted = await client.delete_server(101)
    assert deleted["action"]["status"] == "success"

    with pytest.raises(HetznerAPIError) as exc_401:
        await client.get_server(401)
    assert exc_401.value.status_code == 401

    with pytest.raises(HetznerAPIError) as exc_429:
        await client.get_server(429)
    assert exc_429.value.status_code == 429


def test_account_crud_never_exposes_raw_token(auth_client):
    raw_token = "hc_super_secret_token_998877665544332211"
    r = auth_client.post("/api/v1/accounts", json={"name": "Production EU", "api_token": raw_token})
    assert r.status_code == 201
    body = r.json()
    assert raw_token not in str(body)
    assert "••••" in body["token_masked"]

    listed = auth_client.get("/api/v1/accounts").json()
    assert raw_token not in str(listed)
