import ipaddress
from typing import Any, Dict, List, Tuple
import yaml
from app.schemas.server import CloudInitOptions


def build_cloud_init_yaml(opts: CloudInitOptions) -> str:
    if opts.custom_yaml and opts.custom_yaml.strip():
        return opts.custom_yaml.strip()

    doc: Dict[str, Any] = {}
    if opts.hostname:
        doc["hostname"] = opts.hostname
        doc["manage_etc_hosts"] = True
    if opts.timezone:
        doc["timezone"] = opts.timezone
    if opts.update_packages:
        doc["package_update"] = True
        doc["package_upgrade"] = True

    packages: List[str] = []
    if opts.install_basic_utilities:
        packages.extend(["curl", "wget", "git", "htop", "vim", "ca-certificates", "gnupg", "lsb-release"])
    if opts.configure_ufw:
        packages.append("ufw")
    if opts.configure_unattended_upgrades:
        packages.extend(["unattended-upgrades", "apt-listchanges"])
    if opts.configure_fail2ban:
        packages.append("fail2ban")
    if packages:
        doc["packages"] = list(dict.fromkeys(packages))

    doc["ssh_pwauth"] = False

    if opts.create_admin_user:
        user_entry: Dict[str, Any] = {
            "name": opts.admin_username,
            "groups": ["sudo"],
            "shell": "/bin/bash",
            "sudo": "ALL=(ALL) NOPASSWD:ALL",
            "lock_passwd": True,
        }
        if opts.admin_ssh_public_keys:
            user_entry["ssh_authorized_keys"] = [k.strip() for k in opts.admin_ssh_public_keys if k.strip()]
        doc["users"] = ["default", user_entry]

    write_files: List[Dict[str, Any]] = []
    runcmd: List[str] = []

    if opts.configure_ssh_hardening:
        write_files.append({
            "path": "/etc/ssh/sshd_config.d/99-hetzner-hardening.conf",
            "permissions": "0644",
            "content": (
                "PasswordAuthentication no\n"
                "KbdInteractiveAuthentication no\n"
                "ChallengeResponseAuthentication no\n"
                "PubkeyAuthentication yes\n"
                "PermitEmptyPasswords no\n"
                "X11Forwarding no\n"
                "MaxAuthTries 4\n"
            ),
        })
        runcmd.append("systemctl reload ssh || systemctl reload sshd || true")

    if opts.configure_unattended_upgrades:
        write_files.append({
            "path": "/etc/apt/apt.conf.d/20auto-upgrades",
            "permissions": "0644",
            "content": (
                'APT::Periodic::Update-Package-Lists "1";\n'
                'APT::Periodic::Unattended-Upgrade "1";\n'
                'APT::Periodic::AutocleanInterval "7";\n'
            ),
        })

    if opts.configure_fail2ban:
        write_files.append({
            "path": "/etc/fail2ban/jail.d/sshd-local.conf",
            "permissions": "0644",
            "content": "[sshd]\nenabled = true\nmaxretry = 5\nbantime = 1h\nfindtime = 10m\n",
        })
        runcmd.append("systemctl enable --now fail2ban")

    if opts.configure_ufw:
        runcmd.extend(["ufw default deny incoming", "ufw default allow outgoing"])
        if opts.ufw_allowed_ssh_cidrs:
            for cidr in opts.ufw_allowed_ssh_cidrs:
                cleaned = cidr.strip()
                if cleaned:
                    ipaddress.ip_network(cleaned, strict=False)
                    runcmd.append(f"ufw allow from {cleaned} to any port 22 proto tcp")
        else:
            runcmd.append("ufw allow 22/tcp")
        if opts.ufw_allow_http:
            runcmd.append("ufw allow 80/tcp")
        if opts.ufw_allow_https:
            runcmd.append("ufw allow 443/tcp")
        runcmd.append("ufw --force enable")

    if opts.configure_swap:
        size_gb = int(opts.swap_size_gb)
        runcmd.extend([
            f"fallocate -l {size_gb}G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count={size_gb * 1024}",
            "chmod 600 /swapfile",
            "mkswap /swapfile",
            "swapon /swapfile",
            "grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab",
        ])

    if opts.install_docker:
        runcmd.extend([
            "install -m 0755 -d /etc/apt/keyrings",
            "curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc",
            "chmod a+r /etc/apt/keyrings/docker.asc",
            'echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" > /etc/apt/sources.list.d/docker.list',
            "apt-get update && apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin",
            "systemctl enable --now docker",
        ])
        if opts.create_admin_user:
            runcmd.append(f"usermod -aG docker {opts.admin_username}")

    if write_files:
        doc["write_files"] = write_files
    if runcmd:
        doc["runcmd"] = runcmd

    rendered = yaml.safe_dump(doc, sort_keys=False, allow_unicode=True)
    return f"#cloud-config\n{rendered}"


def validate_cloud_init_yaml(yaml_content: str) -> Tuple[bool, List[str], List[str], List[str]]:
    errors: List[str] = []
    warnings: List[str] = []
    parsed_keys: List[str] = []

    if not yaml_content or not yaml_content.strip():
        return False, ["Cloud-init YAML نمی‌تواند خالی باشد."], warnings, parsed_keys

    if len(yaml_content.encode("utf-8")) > 32768:
        errors.append("حجم Cloud-init از سقف 32 KiB هتزنر بیشتر است.")

    first_line = yaml_content.lstrip().splitlines()[0].strip() if yaml_content.strip() else ""
    if not first_line.startswith("#cloud-config") and not first_line.startswith("#!"):
        warnings.append("توصیه می‌شود فایل Cloud-init با خط '#cloud-config' شروع شود.")

    if first_line.startswith("#!"):
        warnings.append("اسکریپت شل شناسایی شد (به جای YAML cloud-config).")
        return len(errors) == 0, errors, warnings, parsed_keys

    try:
        parsed = yaml.safe_load(yaml_content)
    except yaml.YAMLError as exc:
        return False, [f"خطای نحوی YAML: {exc}"], warnings, parsed_keys

    if not isinstance(parsed, dict):
        return False, ["ساختار ریشه YAML باید یک دیکشنری کلید-مقدار باشد."], warnings, parsed_keys

    parsed_keys = [str(k) for k in parsed.keys()]

    if parsed.get("ssh_pwauth") is True:
        warnings.append("هشدار امنیتی: احراز هویت با رمز عبور SSH (ssh_pwauth) فعال شده است.")
    if "password" in parsed or "chpasswd" in parsed:
        warnings.append("هشدار امنیتی: رمز عبور متنی در Cloud-init شناسایی شد.")
    if "PRIVATE KEY" in yaml_content.upper():
        errors.append("خطای امنیتی: کلید خصوصی نباید در Cloud-init قرار گیرد.")

    return len(errors) == 0, errors, warnings, parsed_keys
