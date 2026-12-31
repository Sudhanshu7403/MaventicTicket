import os

TEST_URL = os.environ.get("TEST_DATABASE_URL", "")
# Every test wipes the database, so refuse anything that isn't clearly a test one.
if not TEST_URL.split("?")[0].endswith("_test"):
    raise SystemExit("Set TEST_DATABASE_URL to a database whose name ends in _test.")
os.environ.update(DATABASE_URL=TEST_URL, SECRET_KEY="t" * 40, ANTHROPIC_API_KEY="", APP_ENV="development")

import bcrypt
import pytest
from fastapi.testclient import TestClient

from app.db import Base, SessionLocal, engine
from app.main import app
from app.models import User
from app.routers.auth import failures

HASH = bcrypt.hashpw(b"password1", bcrypt.gensalt(4)).decode()


@pytest.fixture(autouse=True)
def database():
    failures.clear()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        for name, role in {"ann": "end_user", "bob": "end_user", "cara": "consultant"}.items():
            db.add(User(name=name.title(), email=f"{name}@x.com", role=role, password_hash=HASH))
        db.commit()


def client_for(name):
    client = TestClient(app)
    assert client.post("/api/auth/login", json={"email": f"{name}@x.com", "password": "password1"}).status_code == 200
    return client


@pytest.fixture
def ann():
    return client_for("ann")


@pytest.fixture
def bob():
    return client_for("bob")


@pytest.fixture
def cara():
    return client_for("cara")
