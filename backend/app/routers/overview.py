from fastapi import APIRouter
from sqlalchemy import or_, select

from ..models import Chat, ChatMessage, Outage, Participant, now
from ..schemas import OutageIn
from ..security import DB, Consultant, CurrentUser
from .tickets import can_see_message, incoming, is_unread, ticket_out, visible_tickets

router = APIRouter(tags=["overview"])


@router.get("/overview")
def overview(user: CurrentUser, db: DB):
    """What the sidebar and home page need, in one request."""
    tickets = visible_tickets(db, user)
    unread = [t for t in tickets if is_unread(t, user)]
    if user.role == "consultant":
        tickets = [t for t in tickets if t.assignee_id == user.id and t.status != "closed"]
    recent = [
        {"kind": "ticket", "id": t.id, "title": t.title, "unread": is_unread(t, user),
         "updated_at": t.updated_at}
        for t in tickets
    ] + [
        {"kind": "chat", "id": c.id, "title": c.title, "unread": False, "updated_at": c.updated_at}
        for c in db.scalars(select(Chat).where(
            Chat.user_id == user.id, Chat.ticket_id.is_(None), Chat.resolved.is_(False)))
    ]
    recent.sort(key=lambda item: item["updated_at"], reverse=True)
    latest = max(((incoming(t, user)[-1], t) for t in unread), key=lambda pair: pair[0].created_at, default=None)
    return {
        "unread": len(unread),
        "latest_unread": {"author": latest[0].author.name, "number": latest[1].number} if latest else None,
        "recent": recent[:8],
        "outages": [{"system": o.system, "message": o.message}
                    for o in db.scalars(select(Outage).order_by(Outage.system))],
    }


@router.get("/inbox")
def inbox(user: CurrentUser, db: DB):
    items = []
    for ticket in visible_tickets(db, user):
        messages = incoming(ticket, user)
        if not messages or not any(p.user_id == user.id for p in ticket.participants):
            continue
        last = messages[-1]
        items.append({
            "ticket_id": ticket.id, "number": ticket.number, "title": ticket.title,
            "author": last.author.name, "body": last.body, "created_at": last.created_at,
            "unread": is_unread(ticket, user),
        })
    return sorted(items, key=lambda item: item["created_at"], reverse=True)


@router.post("/inbox/read-all", status_code=204)
def read_all(user: CurrentUser, db: DB):
    for me in db.scalars(select(Participant).where(Participant.user_id == user.id)):
        me.last_read_at = now()
    db.commit()


@router.get("/search")
def search(q: str, user: CurrentUser, db: DB):
    q = q.strip().lower()
    if not q:
        return []
    results = [
        {"kind": "ticket", "id": t.id, "title": t.title, "detail": f"{t.number}, {t.system}",
         "updated_at": ticket_out(t, user)["updated_at"]}
        for t in visible_tickets(db, user)
        if q in f"{t.number} {t.title}".lower()
        or any(q in m.body.lower() for m in t.messages if can_see_message(m, user))
    ]
    chats = select(Chat).where(
        Chat.user_id == user.id, Chat.ticket_id.is_(None),
        or_(Chat.title.icontains(q, autoescape=True),
            Chat.id.in_(select(ChatMessage.chat_id).where(ChatMessage.text.icontains(q, autoescape=True)))),
    )
    results += [
        {"kind": "chat", "id": c.id, "title": c.title,
         "detail": "Solved in chat" if c.resolved else "Draft, not sent", "updated_at": c.updated_at}
        for c in db.scalars(chats)
    ]
    return sorted(results, key=lambda item: item["updated_at"], reverse=True)[:50]


@router.put("/outages", status_code=204)
def report_outage(body: OutageIn, user: Consultant, db: DB):
    db.merge(Outage(system=body.system, message=body.message))
    db.commit()


@router.delete("/outages", status_code=204)
def end_outage(system: str, user: Consultant, db: DB):
    if outage := db.get(Outage, system):
        db.delete(outage)
        db.commit()
