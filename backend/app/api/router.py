from fastapi import APIRouter
from app.api import accounts, admins, audit, auth, cloud_init, dashboard, firewalls, servers, settings, ssh_keys, tasks, upgrades

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(admins.router)
api_router.include_router(dashboard.router)
api_router.include_router(accounts.router)
api_router.include_router(servers.router)
api_router.include_router(upgrades.router)
api_router.include_router(ssh_keys.router)
api_router.include_router(firewalls.router)
api_router.include_router(tasks.router)
api_router.include_router(audit.router)
api_router.include_router(cloud_init.router)
api_router.include_router(settings.router)
