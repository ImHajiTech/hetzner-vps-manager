<div align="center">

# Hetzner Cloud VPS Manager (Hetzner 云服务器管理面板)

**面向生产环境的多语言 Web 控制面板，通过官方 Hetzner Cloud API v1 全面管理您的 Hetzner 云服务器。**

[English](./README.md) | [فارسی (Persian)](./README.fa.md) | [Русский (Russian)](./README.ru.md) | **中文 (Chinese)**

</div>

---

## 核心功能

- **内置 4 种语言（实时切换）：** 完整支持 **波斯语（RTL + 可选波斯历）**、**英语（LTR）**、**俄语（LTR）** 与 **简体中文（LTR）**。
- **实时流量监控 (GB / TB)：** 按单台服务器及账号实时展示出站（计费）、入站（免费）、总计流量及月度免费额度进度条，支持超额预警与按流量排序。
- **实时基础设施仪表盘：** 展示服务器总数/运行/关机状态、IPv4/IPv6 数量、数据中心分布、后台创建/升级任务、按账号统计的月费预估以及近期安全审计记录。
- **动态创建 VPS：** 实时从 Hetzner 官方 API 拉取机房、套餐、实时价格与操作系统镜像（包含 Ubuntu 24.04 / 22.04 / 26.04），无硬编码镜像 ID，内置最终确认界面与实时进度追踪。
- **官方服务器升级系统：** 左右对比当前与目标配置及差价，自动检测架构（`x86`/`arm`）、磁盘及机房兼容性，对不可逆的 `upgrade_disk` 及降配提供明确警示，安全关机后调用官方 `POST /servers/{id}/actions/change_type` 并验证结果。
- **一键重置服务器 Root 密码：** 通过 Hetzner 官方 API 重置 `root` 密码并仅一次性安全展示（绝不落库或写入日志）。
- **多管理员与细粒度权限控制 (RBAC)：** 支持在面板内创建子管理员、限定可访问的特定 Hetzner 账号，并按操作分配细粒度权限（例如允许运维但禁止删除服务器）。
- **完整生命周期管理：** 开机/关机、正常关机、软重启、硬重置、重命名、重装系统（Rebuild）、自动备份开关、操作历史记录以及输入服务器名二次确认删除。
- **多账号管理：** 支持同时管理多个 Hetzner Cloud 项目，所有 API Token 均使用 **MultiFernet** 加密落盘（支持密钥轮换），绝不暴露给浏览器端。
- **Cloud-Init 与防火墙安全：** 可视化 Ubuntu Cloud-Init 生成器（SSH 禁用密码登录、UFW、Fail2ban、自动安全更新、Docker、Swap）与 YAML 校验、SSH 公钥管理（拒绝私钥上传）以及具备防锁死保护的 Hetzner 防火墙。
- **企业级安全防护：** **Argon2id** 密码哈希、可选 **TOTP 两步验证 (2FA)** 与一次性恢复码、`HttpOnly`/`Secure`/`SameSite` 会话 Cookie、CSRF 防护、登录频率限制与临时锁定、严格 CSP 响应头以及自动脱敏的安全审计日志。

---

## Ubuntu 22.04 / 24.04 LTS 一键快速安装

请先将域名 `A` 记录解析至服务器 IP，然后以 `root` 权限运行以下命令：

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/ImHajiTech/hetzner-vps-manager/main/install.sh)
```

安装脚本将自动完成以下配置：
1. 创建独立非 root 系统用户（`hetznermgr`）并设置最小权限。
2. 安装 PostgreSQL 16（仅监听 `127.0.0.1:5432`）并执行 Alembic 数据库迁移。
3. 自动生成随机 `SECRET_KEY` 与 `ENCRYPTION_MASTER_KEYS`，保存至 `/etc/hetzner-vps-panel/.env`（权限 `600`）。
4. 通过加固的 `systemd` 服务在 `127.0.0.1:8000` 运行 FastAPI 后端（`Gunicorn + UvicornWorker`）。
5. 构建 React/TypeScript 前端并通过 **Caddy** 反向代理自动申请 Let's Encrypt HTTPS 证书。
6. 启用 **UFW** 防火墙（仅放行 `22`、`80`、`443` 端口）、**Fail2ban** SSH 防护及每日定时自动备份。

---

## Docker Compose 部署

```bash
git clone https://github.com/ImHajiTech/hetzner-vps-manager.git
cd hetzner-vps-manager
cp .env.example .env
# 编辑 .env 配置 SECRET_KEY、ENCRYPTION_MASTER_KEYS、POSTGRES_PASSWORD 与 DOMAIN
docker compose up -d --build
docker compose exec backend python3 -m app.cli create-admin
```

---

## 备份与恢复

- **手动创建备份：**
  ```bash
  sudo bash /opt/hetzner-vps-panel/scripts/backup.sh
  ```
- **从备份恢复：**
  ```bash
  sudo bash /opt/hetzner-vps-panel/scripts/restore.sh /var/backups/hetzner-vps-panel/hcm-backup-YYYYMMDDTHHMMSSZ.tar.gz
  ```

## 开源协议

基于 [MIT License](./LICENSE) 开源。
