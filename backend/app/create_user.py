"""Add a user:  python -m app.create_user "Name" name@company.com end_user --department Warehouse"""

import argparse
import getpass

from sqlalchemy import select

from .db import Base, SessionLocal, engine
from .models import User
from .security import hash_password

parser = argparse.ArgumentParser()
parser.add_argument("name")
parser.add_argument("email")
parser.add_argument("role", choices=["end_user", "consultant"])
parser.add_argument("--department", default="")
args = parser.parse_args()

password = getpass.getpass("Password (at least 8 characters): ")
if not 8 <= len(password.encode()) <= 72:
    raise SystemExit("Use between 8 and 72 characters.")

Base.metadata.create_all(engine)
with SessionLocal() as db:
    email = args.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise SystemExit(f"{email} already exists.")
    db.add(User(name=args.name, email=email, role=args.role, department=args.department,
                password_hash=hash_password(password)))
    db.commit()
print(f"Created {email}")
