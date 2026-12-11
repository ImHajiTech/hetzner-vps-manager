import os
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Configure deterministic test environment before importing app modules
TEST_FERNET_KEY = Fernet.generate_key().decode("ascii")
os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///./test_hetzner_mgr.db"
os.environ["SECRET_KEY"] = "test-secret-key-at-least-32-chars-long-123456"
os.environ["ENCRYPTION_MASTER_KEYS"] = TEST_FERNET_KEY
os.environ["COOKIE_SECURE"] = "false"
os.environ["DRY_RUN"] = "false"

from app.core.config import get_settings
get_settings.cache_clear()

from app.core.database import Base, get_db
from app.main import create_app
from app.models.admin import AdminUser
from app.security.passwords import hash_password
from app.api.auth import login_limiter


@pytest.fixture(scope="function")
def db_session(tmp_path):
    db_file = tmp_path / "test.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


@pytest.fixture(scope="function")
def client(db_session):
    login_limiter.reset_all()
    app = create_app()

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db

    # Create test admin
    admin = AdminUser(
        username="admin",
        display_name="تست ادمین",
        password_hash=hash_password("SuperStrongPassword!2026"),
        is_active=True,
        is_superuser=True,
    )
    db_session.add(admin)
    db_session.commit()

    with TestClient(app) as c:
        yield c


@pytest.fixture
def auth_client(client):
    res = client.post("/api/v1/auth/login", json={"username": "admin", "password": "SuperStrongPassword!2026"})
    assert res.status_code == 200
    csrf = res.json()["csrf_token"]
    client.headers.update({"X-CSRF-Token": csrf})
    return client
