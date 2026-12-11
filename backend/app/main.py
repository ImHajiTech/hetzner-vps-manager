import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.logging_config import configure_logging
from app.models.admin import AdminUser
from app.security.middleware import SecurityHeadersMiddleware
from app.security.passwords import hash_password
from app.services.hetzner_client import HetznerAPIError

settings = get_settings()
configure_logging("DEBUG" if settings.DEBUG else "INFO")
logger = logging.getLogger(__name__)


def _bootstrap_initial_admin() -> None:
    if not settings.INITIAL_ADMIN_USERNAME or not settings.INITIAL_ADMIN_PASSWORD:
        return
    db = SessionLocal()
    try:
        if db.query(AdminUser).count() == 0:
            admin = AdminUser(
                username=settings.INITIAL_ADMIN_USERNAME.strip(),
                display_name="مدیر سیستم",
                password_hash=hash_password(settings.INITIAL_ADMIN_PASSWORD),
                is_active=True,
                is_superuser=True,
            )
            db.add(admin)
            db.commit()
            logger.info("Initial administrator account '%s' created.", admin.username)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _bootstrap_initial_admin()
    logger.info("Hetzner Cloud VPS Manager started (env=%s, dry_run=%s)", settings.APP_ENV, settings.DRY_RUN)
    yield


def create_app() -> FastAPI:
    docs_url = "/api/docs" if settings.APP_ENV != "production" else None
    redoc_url = "/api/redoc" if settings.APP_ENV != "production" else None
    openapi_url = "/api/openapi.json" if settings.APP_ENV != "production" else None

    application = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        docs_url=docs_url,
        redoc_url=redoc_url,
        openapi_url=openapi_url,
        lifespan=lifespan,
    )

    application.add_middleware(SecurityHeadersMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "X-Idempotency-Key"],
    )

    @application.exception_handler(HetznerAPIError)
    async def hetzner_error_handler(_request: Request, exc: HetznerAPIError):
        return JSONResponse(
            status_code=exc.status_code if 400 <= exc.status_code < 600 else 502,
            content={"detail": exc.message, "error_code": exc.error_code},
        )

    @application.get("/api/health", tags=["Health"])
    def health_check():
        db = SessionLocal()
        try:
            db.execute(text("SELECT 1"))
            db_ok = True
        except Exception:
            db_ok = False
        finally:
            db.close()
        return {"status": "ok" if db_ok else "degraded", "database": db_ok, "dry_run": settings.DRY_RUN}

    application.include_router(api_router)
    return application


app = create_app()
