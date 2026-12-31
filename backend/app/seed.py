"""Demo accounts and the sample tickets from the design:  python -m app.seed"""

from datetime import timedelta

from sqlalchemy import select

from .config import settings
from .db import Base, SessionLocal, engine
from .models import Participant, Ticket, TicketMessage, User, now
from .security import hash_password

PASSWORD = "Demo-1234"


def seed(password: str) -> None:
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if db.scalar(select(User).limit(1)):
            print("The database already has users. Nothing was changed.")
            return
        hashed = hash_password(password)

        def person(name: str, role: str, department: str) -> User:
            user = User(name=name, email=f"{name.lower().replace(' ', '.')}@company.com",
                        role=role, department=department, password_hash=hashed)
            db.add(user)
            return user

        shoumik = person("Shoumik Chatterjee", "end_user", "Warehouse")
        priya, jonas, elena = (person(n, "end_user", "Warehouse") for n in ("Priya Nair", "Jonas Weber", "Elena Rossi"))
        ravi = person("Ravi Menon", "consultant", "Accounts payable")
        lena = person("Lena Fischer", "consultant", "Access and roles")
        omar = person("Omar Haddad", "consultant", "Access and roles")
        mei = person("Mei Tan", "consultant", "Documents and printing")
        anika = person("Anika Rao", "consultant", "Inventory management")
        db.flush()

        def ticket(number, title, system, area, urgency, status, consultant, asked, question, answered,
                   reply, requester=shoumik, read=False, followers=(), error=""):
            t = Ticket(
                id=number, title=title, description=question, system=system, area=area, urgency=urgency,
                status=status, team=consultant.department, requester=requester, assignee=consultant,
                error_message=error, created_at=now() - asked, updated_at=now() - answered,
                reply_due_at=now() + timedelta(days=1),
            )
            t.messages = [
                TicketMessage(author=requester, body=question, created_at=now() - asked),
                TicketMessage(author=consultant, body=reply, created_at=now() - answered),
            ]
            t.participants = [
                Participant(user_id=requester.id, last_read_at=now() if read else now() - asked),
                Participant(user_id=consultant.id, last_read_at=now()),
                *(Participant(user_id=f.id) for f in followers),
            ]
            db.add(t)

        hours, days = (lambda n: timedelta(hours=n)), (lambda n: timedelta(days=n))
        ticket(20418, "Supplier invoice on hold", "SAP S/4HANA", "Finance", "high", "waiting_for_user", ravi,
               days(2), "Invoice 60742 has been on hold since Monday and the supplier is asking for payment.",
               hours(1), "The invoice is waiting for approval. Which approver is shown on the invoice? "
               "A screenshot of the approval page would help.")
        ticket(20431, "Menu option missing", "Microsoft Dynamics 365", "Access and login", "medium", "check_fix", lena,
               days(1), "The Receive goods option has disappeared from my home page.",
               hours(2), "The option is back in your Warehouse menu. Please log in again and check.")
        ticket(20402, "Access to create POs", "NetSuite", "Access and login", "medium", "in_progress", omar,
               days(3), "I need access to create purchase orders for our branch.",
               days(1), "Your manager approved the request. Access is active from tomorrow morning.")
        ticket(20389, "Purchase order print layout", "Odoo", "Printing and documents", "low", "in_progress", mei,
               days(6), "The supplier address is cut off when I print a purchase order.",
               days(3), "I can see the problem in the print template and I’m correcting it.", read=True)
        ticket(20377, "Locked out of my account", "Oracle Fusion", "Access and login", "high", "closed", omar,
               days(8), "My account is locked after too many password attempts.",
               days(7), "Your account is unlocked. You can log in again.", read=True)
        ticket(20433, "Goods receipts blocked, period closed", "Oracle Fusion", "Inventory", "medium", "in_progress",
               anika, hours(3), "Goods receipts fail with “The accounting period is closed”.",
               hours(1), "Finance is reviewing the request to reopen the month.",
               requester=priya, followers=(jonas, elena), error="The accounting period is closed")
        db.commit()
    print("Demo data added.")
    print("  End user:   shoumik.chatterjee@company.com")
    print("  Consultant: ravi.menon@company.com")


if __name__ == "__main__":
    if settings.app_env != "development":
        raise SystemExit("This password is public, so it is for development only. Set DEMO_PASSWORD instead.")
    seed(PASSWORD)
    print(f"Password for every account: {PASSWORD}")
