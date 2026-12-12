import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import httpx
from app.core.config import get_settings

logger = logging.getLogger(__name__)


class HetznerAPIError(Exception):
    def __init__(self, message: str, status_code: int = 500, error_code: str = "hetzner_api_error", details: Any = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details


class HetznerCloudClient:
    SAFE_RETRY_METHODS = {"GET", "HEAD"}

    def __init__(
        self,
        api_token: str,
        *,
        dry_run: Optional[bool] = None,
        transport: Optional[httpx.AsyncBaseTransport] = None,
        timeout: Optional[float] = None,
        max_retries: Optional[int] = None,
        poll_interval: Optional[float] = None,
    ):
        settings = get_settings()
        self._api_token = api_token
        self.base_url = settings.HETZNER_API_BASE_URL
        self.dry_run = settings.DRY_RUN if dry_run is None else dry_run
        self.timeout = timeout if timeout is not None else settings.HETZNER_API_TIMEOUT_SECONDS
        self.max_retries = max_retries if max_retries is not None else settings.HETZNER_API_MAX_RETRIES
        self.poll_interval = poll_interval if poll_interval is not None else settings.HETZNER_ACTION_POLL_INTERVAL_SECONDS
        self.poll_timeout = settings.HETZNER_ACTION_POLL_TIMEOUT_SECONDS
        self._transport = transport

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self._api_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "HetznerCloudVPSManager/1.0",
        }

    async def _request(self, method: str, path: str, *, params: Optional[Dict[str, Any]] = None, json_body: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        url = f"{self.base_url}/{path.lstrip('/')}"
        if not url.startswith("https://api.hetzner.cloud/v1/"):
            raise HetznerAPIError("Refused request outside official Hetzner Cloud API", status_code=400, error_code="ssrf_blocked")

        can_retry = method.upper() in self.SAFE_RETRY_METHODS
        attempts = (self.max_retries + 1) if can_retry else 2
        client_kwargs: Dict[str, Any] = {"timeout": httpx.Timeout(self.timeout), "follow_redirects": False}
        if self._transport is not None:
            client_kwargs["transport"] = self._transport

        async with httpx.AsyncClient(**client_kwargs) as client:
            last_exc: Optional[Exception] = None
            for attempt in range(attempts):
                try:
                    resp = await client.request(method=method.upper(), url=url, headers=self._headers(), params=params, json=json_body)
                except httpx.TimeoutException as exc:
                    last_exc = exc
                    if can_retry and attempt < attempts - 1:
                        await asyncio.sleep(min(2 ** attempt, 8))
                        continue
                    raise HetznerAPIError("Hetzner Cloud API request timed out.", status_code=504, error_code="timeout") from exc
                except httpx.HTTPError as exc:
                    last_exc = exc
                    if can_retry and attempt < attempts - 1:
                        await asyncio.sleep(min(2 ** attempt, 8))
                        continue
                    raise HetznerAPIError("Failed to communicate with Hetzner Cloud API.", status_code=502, error_code="network_error") from exc

                if resp.status_code == 429 and attempt < attempts - 1:
                    retry_after = self._parse_retry_after(resp.headers)
                    logger.warning("Hetzner API rate limit hit (429); sleeping %.1fs", retry_after)
                    await asyncio.sleep(min(retry_after, 15.0))
                    continue

                if resp.status_code in {502, 503, 504} and can_retry and attempt < attempts - 1:
                    await asyncio.sleep(min(2 ** attempt, 8))
                    continue

                if resp.status_code == 204:
                    return {}

                try:
                    data = resp.json()
                except Exception:
                    data = {"raw": resp.text[:500]}

                if resp.status_code >= 400:
                    err = data.get("error", {}) if isinstance(data, dict) else {}
                    code = str(err.get("code") or f"http_{resp.status_code}")
                    raw_msg = err.get("message") or f"Hetzner API returned HTTP {resp.status_code}"
                    if resp.status_code == 401:
                        msg = f"Invalid Hetzner Cloud API token (401 {code}): {raw_msg}"
                    elif resp.status_code == 403:
                        if code == "resource_limit_exceeded":
                            msg = f"Hetzner account quota/limit exceeded (403 resource_limit_exceeded): {raw_msg}"
                        else:
                            msg = f"Insufficient Hetzner API token permissions (403 {code}): {raw_msg}"
                    elif resp.status_code == 412 or code == "resource_unavailable":
                        msg = f"Hetzner resource unavailable (412 {code}): {raw_msg}"
                    elif resp.status_code == 422 or code == "invalid_input":
                        msg = f"Invalid request parameters (422 {code}): {raw_msg}"
                    elif resp.status_code == 409:
                        msg = f"Resource conflict (409 {code}): {raw_msg}"
                    elif resp.status_code == 429:
                        msg = f"Hetzner Cloud API rate limit exceeded (429 {code}): {raw_msg}"
                    else:
                        msg = f"Hetzner API error ({resp.status_code} {code}): {raw_msg}"
                    raise HetznerAPIError(message=msg, status_code=resp.status_code, error_code=code, details=err.get("details"))

                return data

            raise HetznerAPIError(f"Hetzner API request failed after retries: {last_exc}", status_code=502, error_code="retry_exhausted")

    @staticmethod
    def _parse_retry_after(headers: httpx.Headers) -> float:
        ra = headers.get("Retry-After")
        if ra and ra.isdigit():
            return max(1.0, float(ra))
        reset = headers.get("RateLimit-Reset")
        if reset and reset.isdigit():
            return max(1.0, min(float(reset) - time.time(), 15.0))
        return 2.0

    async def _list_all(self, path: str, collection_key: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []
        page = 1
        base_params = dict(params or {})
        base_params.setdefault("per_page", 50)
        while True:
            base_params["page"] = page
            data = await self._request("GET", path, params=base_params)
            results.extend(data.get(collection_key, []))
            next_page = ((data.get("meta") or {}).get("pagination") or {}).get("next_page")
            if not next_page:
                break
            page = next_page
        return results

    async def test_connection(self) -> Dict[str, Any]:
        locs = await self._request("GET", "/locations", params={"per_page": 50})
        srvs = await self._request("GET", "/servers", params={"per_page": 1})
        total_servers = ((srvs.get("meta") or {}).get("pagination") or {}).get("total_entries", len(srvs.get("servers", [])))
        return {"ok": True, "locations_count": len(locs.get("locations", [])), "servers_count": total_servers}

    async def list_locations(self) -> List[Dict[str, Any]]:
        return await self._list_all("/locations", "locations")

    async def list_server_types(self) -> List[Dict[str, Any]]:
        return await self._list_all("/server_types", "server_types")

    async def list_images(self, image_type: str = "system", status: str = "available") -> List[Dict[str, Any]]:
        return await self._list_all("/images", "images", params={"type": image_type, "status": status})

    async def list_networks(self) -> List[Dict[str, Any]]:
        return await self._list_all("/networks", "networks")

    async def list_placement_groups(self) -> List[Dict[str, Any]]:
        return await self._list_all("/placement_groups", "placement_groups")

    async def get_pricing(self) -> Dict[str, Any]:
        return await self._request("GET", "/pricing")

    async def list_servers(self) -> List[Dict[str, Any]]:
        return await self._list_all("/servers", "servers")

    async def get_server(self, server_id: int) -> Dict[str, Any]:
        return (await self._request("GET", f"/servers/{server_id}"))["server"]

    async def create_server(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if self.dry_run:
            now = datetime.now(timezone.utc).isoformat()
            return {
                "dry_run": True,
                "server": {
                    "id": 999999,
                    "name": payload["name"],
                    "status": "running",
                    "created": now,
                    "public_net": {
                        "ipv4": {"ip": "198.51.100.10"} if payload.get("public_net", {}).get("enable_ipv4", True) else None,
                        "ipv6": {"ip": "2001:db8::/64"} if payload.get("public_net", {}).get("enable_ipv6", True) else None,
                    },
                    "server_type": {"name": payload["server_type"], "cores": 2, "memory": 4, "disk": 40, "architecture": "x86", "prices": []},
                    "datacenter": {"name": f"{payload['location']}-dc1", "location": {"name": payload["location"]}},
                    "image": {"name": payload["image"], "description": payload["image"]},
                    "backup_window": None,
                    "labels": payload.get("labels", {}),
                },
                "action": {"id": 999999, "command": "create_server", "status": "success", "progress": 100},
            }
        return await self._request("POST", "/servers", json_body=payload)

    async def update_server(self, server_id: int, name: str, labels: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
        if self.dry_run:
            srv = await self.get_server(server_id)
            srv["name"] = name
            return {"dry_run": True, "server": srv}
        body: Dict[str, Any] = {"name": name}
        if labels is not None:
            body["labels"] = labels
        return await self._request("PUT", f"/servers/{server_id}", json_body=body)

    async def delete_server(self, server_id: int) -> Dict[str, Any]:
        if self.dry_run:
            return {"dry_run": True, "action": {"id": 999998, "command": "delete_server", "status": "success", "progress": 100}}
        return await self._request("DELETE", f"/servers/{server_id}")

    async def server_action(self, server_id: int, action_name: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        allowed = {"poweron", "poweroff", "reboot", "reset", "shutdown", "rebuild", "change_type", "enable_backup", "disable_backup", "reset_password"}
        if action_name not in allowed:
            raise HetznerAPIError(f"Unsupported server action: {action_name}", status_code=400, error_code="invalid_action")
        if self.dry_run:
            now = datetime.now(timezone.utc).isoformat()
            return {"dry_run": True, "action": {"id": 999997, "command": action_name, "status": "success", "progress": 100, "started": now, "finished": now}}
        return await self._request("POST", f"/servers/{server_id}/actions/{action_name}", json_body=payload or {})

    async def reset_server_password(self, server_id: int) -> Dict[str, Any]:
        """Official Hetzner Cloud reset_password endpoint: POST /v1/servers/{id}/actions/reset_password."""
        if self.dry_run:
            now = datetime.now(timezone.utc).isoformat()
            return {
                "dry_run": True,
                "root_password": "DryRun-Mock-Root-Password-2026!",
                "action": {
                    "id": 999996,
                    "command": "reset_password",
                    "status": "success",
                    "progress": 100,
                    "started": now,
                    "finished": now,
                },
            }
        return await self._request("POST", f"/servers/{server_id}/actions/reset_password", json_body={})

    async def change_server_type(self, server_id: int, server_type: str, upgrade_disk: bool = False) -> Dict[str, Any]:
        return await self.server_action(server_id, "change_type", payload={"server_type": server_type, "upgrade_disk": bool(upgrade_disk)})

    async def list_server_actions(self, server_id: int, limit: int = 25) -> List[Dict[str, Any]]:
        data = await self._request("GET", f"/servers/{server_id}/actions", params={"sort": "id:desc", "per_page": min(limit, 50)})
        return data.get("actions", [])

    async def get_action(self, action_id: int) -> Dict[str, Any]:
        if self.dry_run and action_id >= 999990:
            return {"id": action_id, "status": "success", "progress": 100}
        return (await self._request("GET", f"/actions/{action_id}"))["action"]

    async def wait_for_action(self, action_id: int, *, on_progress=None, timeout_seconds: Optional[int] = None) -> Dict[str, Any]:
        deadline = time.monotonic() + (timeout_seconds or self.poll_timeout)
        while True:
            action = await self.get_action(action_id)
            status = action.get("status")
            progress = int(action.get("progress") or 0)
            if on_progress:
                on_progress(progress, status)
            if status == "success":
                return action
            if status == "error":
                err = action.get("error") or {}
                raise HetznerAPIError(message=err.get("message") or f"Hetzner action {action_id} failed.", status_code=502, error_code=err.get("code") or "action_failed", details=action)
            if time.monotonic() > deadline:
                raise HetznerAPIError(message=f"Timed out waiting for Hetzner action {action_id}.", status_code=504, error_code="action_timeout")
            await asyncio.sleep(self.poll_interval)

    async def list_ssh_keys(self) -> List[Dict[str, Any]]:
        return await self._list_all("/ssh_keys", "ssh_keys")

    async def create_ssh_key(self, name: str, public_key: str, labels: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
        if self.dry_run:
            return {"dry_run": True, "ssh_key": {"id": 99999, "name": name, "fingerprint": "dry-run-fingerprint", "public_key": public_key, "labels": labels or {}}}
        return await self._request("POST", "/ssh_keys", json_body={"name": name, "public_key": public_key, "labels": labels or {}})

    async def delete_ssh_key(self, ssh_key_id: int) -> Dict[str, Any]:
        if self.dry_run:
            return {"dry_run": True}
        return await self._request("DELETE", f"/ssh_keys/{ssh_key_id}")

    async def list_firewalls(self) -> List[Dict[str, Any]]:
        return await self._list_all("/firewalls", "firewalls")

    async def get_firewall(self, firewall_id: int) -> Dict[str, Any]:
        return (await self._request("GET", f"/firewalls/{firewall_id}"))["firewall"]

    async def create_firewall(self, name: str, rules: List[Dict[str, Any]], apply_to: List[Dict[str, Any]], labels: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
        if self.dry_run:
            return {"dry_run": True, "firewall": {"id": 88888, "name": name, "rules": rules, "applied_to": apply_to, "labels": labels or {}}}
        body: Dict[str, Any] = {"name": name, "rules": rules, "labels": labels or {}}
        if apply_to:
            body["apply_to"] = apply_to
        return await self._request("POST", "/firewalls", json_body=body)

    async def set_firewall_rules(self, firewall_id: int, rules: List[Dict[str, Any]]) -> Dict[str, Any]:
        if self.dry_run:
            return {"dry_run": True, "actions": []}
        return await self._request("POST", f"/firewalls/{firewall_id}/actions/set_rules", json_body={"rules": rules})

    async def apply_firewall(self, firewall_id: int, server_ids: List[int]) -> Dict[str, Any]:
        if self.dry_run:
            return {"dry_run": True, "actions": []}
        apply_to = [{"type": "server", "server": {"id": sid}} for sid in server_ids]
        return await self._request("POST", f"/firewalls/{firewall_id}/actions/apply_to_resources", json_body={"apply_to": apply_to})

    async def remove_firewall(self, firewall_id: int, server_ids: List[int]) -> Dict[str, Any]:
        if self.dry_run:
            return {"dry_run": True, "actions": []}
        remove_from = [{"type": "server", "server": {"id": sid}} for sid in server_ids]
        return await self._request("POST", f"/firewalls/{firewall_id}/actions/remove_from_resources", json_body={"remove_from": remove_from})

    async def delete_firewall(self, firewall_id: int) -> Dict[str, Any]:
        if self.dry_run:
            return {"dry_run": True}
        return await self._request("DELETE", f"/firewalls/{firewall_id}")


def extract_location_price(server_type_obj: Dict[str, Any], location_name: str) -> Dict[str, float]:
    prices = server_type_obj.get("prices") or []
    matched = next((p for p in prices if p.get("location") == location_name), None)
    if not matched and prices:
        matched = prices[0]
    if not matched:
        return {"hourly_net": 0.0, "monthly_net": 0.0, "hourly_gross": 0.0, "monthly_gross": 0.0}

    def _val(obj: Dict[str, Any], key: str, sub: str) -> float:
        try:
            return float((obj.get(key) or {}).get(sub, 0.0))
        except (TypeError, ValueError):
            return 0.0

    return {
        "hourly_net": round(_val(matched, "price_hourly", "net"), 4),
        "monthly_net": round(_val(matched, "price_monthly", "net"), 2),
        "hourly_gross": round(_val(matched, "price_hourly", "gross"), 4),
        "monthly_gross": round(_val(matched, "price_monthly", "gross"), 2),
    }


def normalize_server_summary(srv: Dict[str, Any], account_id: int, account_name: str) -> Dict[str, Any]:
    dc = srv.get("datacenter") or {}
    loc = (dc.get("location") or {}).get("name") or ""
    st = srv.get("server_type") or {}
    pricing = extract_location_price(st, loc)
    pub = srv.get("public_net") or {}
    img = srv.get("image") or {}
    outgoing = int(srv.get("outgoing_traffic") or 0)
    ingoing = int(srv.get("ingoing_traffic") or 0)
    included = int(srv.get("included_traffic") or 0)
    total_traffic = outgoing + ingoing
    usage_pct = round((outgoing / included) * 100.0, 1) if included > 0 else 0.0
    overage = max(0, outgoing - included) if included > 0 else 0
    return {
        "id": srv["id"],
        "account_id": account_id,
        "account_name": account_name,
        "name": srv.get("name", ""),
        "status": srv.get("status", "unknown"),
        "server_type": st.get("name", ""),
        "server_type_description": st.get("description", st.get("name", "")),
        "cores": int(st.get("cores") or 0),
        "memory_gb": float(st.get("memory") or 0),
        "disk_gb": int(srv.get("primary_disk_size") or st.get("disk") or 0),
        "architecture": st.get("architecture", "x86"),
        "location": loc,
        "datacenter": dc.get("name", ""),
        "ipv4": (pub.get("ipv4") or {}).get("ip"),
        "ipv6": (pub.get("ipv6") or {}).get("ip"),
        "image_name": img.get("name"),
        "image_description": img.get("description"),
        "backup_window": srv.get("backup_window"),
        "hourly_price_net": pricing["hourly_net"],
        "monthly_price_net": pricing["monthly_net"],
        "hourly_price_gross": pricing["hourly_gross"],
        "monthly_price_gross": pricing["monthly_gross"],
        "currency": "EUR",
        "outgoing_traffic": outgoing,
        "ingoing_traffic": ingoing,
        "included_traffic": included,
        "total_traffic": total_traffic,
        "traffic_usage_percent": usage_pct,
        "traffic_overage_bytes": overage,
        "created": srv.get("created", ""),
        "labels": srv.get("labels") or {},
    }
