from typing import Any, Dict, List
from app.schemas.upgrade import ServerSpecSnapshot, UpgradePreviewResponse, UpgradeTargetOption
from app.services.hetzner_client import extract_location_price

PRICE_DISCLAIMER = (
    "قیمت‌ها بر اساس تعرفه لحظه‌ای API هتزنر محاسبه شده‌اند و صرفاً برآورد هستند. "
    "فاکتور نهایی ممکن است شامل مالیات (VAT)، بکاپ (+۲۰٪)، اسنپ‌شات، ترافیک اضافه یا IP اضافه باشد."
)


def _to_spec(st: Dict[str, Any], location: str) -> ServerSpecSnapshot:
    price = extract_location_price(st, location)
    return ServerSpecSnapshot(
        name=st["name"],
        description=st.get("description") or st["name"],
        cores=int(st.get("cores") or 0),
        memory_gb=float(st.get("memory") or 0),
        disk_gb=int(st.get("disk") or 0),
        architecture=st.get("architecture", "x86"),
        cpu_type=st.get("cpu_type", "shared"),
        hourly_price_net=price["hourly_net"],
        monthly_price_net=price["monthly_net"],
        hourly_price_gross=price["hourly_gross"],
        monthly_price_gross=price["monthly_gross"],
        currency="EUR",
    )


def evaluate_upgrade_compatibility(
    *,
    account_id: int,
    account_name: str,
    server: Dict[str, Any],
    all_server_types: List[Dict[str, Any]],
) -> UpgradePreviewResponse:
    dc = server.get("datacenter") or {}
    location = (dc.get("location") or {}).get("name") or ""
    dc_name = dc.get("name") or ""
    current_st = server.get("server_type") or {}
    current_spec = _to_spec(current_st, location)
    current_disk_gb = int(server.get("primary_disk_size") or current_spec.disk_gb)

    targets: List[UpgradeTargetOption] = []

    for st in all_server_types:
        if st.get("deprecated") is True and st["name"] != current_spec.name:
            continue

        prices = st.get("prices") or []
        available_in_loc = any(p.get("location") == location for p in prices)
        spec = _to_spec(st, location) if available_in_loc else ServerSpecSnapshot(
            name=st["name"],
            description=st.get("description") or st["name"],
            cores=int(st.get("cores") or 0),
            memory_gb=float(st.get("memory") or 0),
            disk_gb=int(st.get("disk") or 0),
            architecture=st.get("architecture", "x86"),
            cpu_type=st.get("cpu_type", "shared"),
            hourly_price_net=0.0,
            monthly_price_net=0.0,
            hourly_price_gross=0.0,
            monthly_price_gross=0.0,
            currency="EUR",
        )

        reasons: List[str] = []
        warnings: List[str] = []

        if spec.name == current_spec.name:
            direction = "same"
            reasons.append("پلن فعلی سرور است.")
        else:
            if spec.cores > current_spec.cores or spec.memory_gb > current_spec.memory_gb or spec.monthly_price_net > current_spec.monthly_price_net:
                direction = "upgrade"
            elif spec.cores < current_spec.cores or spec.memory_gb < current_spec.memory_gb:
                direction = "downgrade"
            else:
                direction = "lateral"

        if not available_in_loc:
            reasons.append(f"پلن {spec.name} در لوکیشن {location} در دسترس نیست.")
        if spec.architecture != current_spec.architecture:
            reasons.append(f"عدم تطابق معماری CPU: فعلی {current_spec.architecture} و مقصد {spec.architecture}.")
        if spec.disk_gb < current_disk_gb:
            reasons.append(f"دیسک پلن مقصد ({spec.disk_gb} GB) کوچکتر از دیسک فعلی ({current_disk_gb} GB) است.")

        disk_upgrade_possible = spec.disk_gb > current_disk_gb
        if server.get("status") != "off":
            warnings.append("تغییر پلن نیازمند خاموش شدن سرور (Downtime کوتاه) است.")
        if direction == "downgrade" and len(reasons) == 0:
            warnings.append("هشدار دانگرید (کاهش منابع): کاهش CPU یا RAM ممکن است موجب افت عملکرد یا اختلال سرویس شود.")
        if disk_upgrade_possible:
            warnings.append("ارتقای دیسک (upgrade_disk) غیرقابل بازگشت است و امکان دانگرید بعدی به پلن‌های با دیسک کوچکتر را حذف می‌کند.")

        targets.append(
            UpgradeTargetOption(
                spec=spec,
                compatible=len(reasons) == 0,
                incompatibility_reasons=reasons,
                direction=direction,
                cores_diff=spec.cores - current_spec.cores,
                memory_gb_diff=round(spec.memory_gb - current_spec.memory_gb, 2),
                disk_gb_diff=spec.disk_gb - current_disk_gb,
                monthly_price_net_diff=round(spec.monthly_price_net - current_spec.monthly_price_net, 2),
                monthly_price_gross_diff=round(spec.monthly_price_gross - current_spec.monthly_price_gross, 2),
                available_in_location=available_in_loc,
                requires_poweroff=True,
                disk_upgrade_possible=disk_upgrade_possible,
                disk_upgrade_irreversible=True,
                warnings=warnings,
            )
        )

    direction_rank = {"upgrade": 0, "lateral": 1, "downgrade": 2, "same": 3}
    targets.sort(key=lambda t: (0 if t.compatible else 1, direction_rank.get(t.direction, 9), t.spec.monthly_price_net))

    return UpgradePreviewResponse(
        account_id=account_id,
        account_name=account_name,
        server_id=server["id"],
        server_name=server["name"],
        server_status=server.get("status", "unknown"),
        location=location,
        datacenter=dc_name,
        current_disk_gb=current_disk_gb,
        current_spec=current_spec,
        targets=targets,
        price_disclaimer=PRICE_DISCLAIMER,
    )
