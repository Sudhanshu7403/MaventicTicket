import re
from datetime import timedelta

from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import ai
from ..models import Attachment, Chat, Participant, Ticket, TicketMessage, User, now
from ..schemas import TEAMS, Draft, FollowIn, ReopenIn, ReplyIn, TicketIn, TicketPatch
from ..security import DB, Consultant, CurrentUser

router = APIRouter(prefix="/tickets", tags=["tickets"])

REPLY_HOURS = {"high": 1, "medium": 4, "low": 24}
LOADED = (
    selectinload(Ticket.messages).selectinload(TicketMessage.author),
    selectinload(Ticket.participants),
    selectinload(Ticket.requester),
    selectinload(Ticket.assignee),
)


# ---- Who can see what ----

def can_see_message(message: TicketMessage, user: User) -> bool:
    """Followers see the support team's updates and their own replies, not the requester's."""
    if user.role == "consultant":
        return True
    if message.internal:
        return False
    return (
        message.ticket.requester_id == user.id
        or message.author_id == user.id
        or message.author.role == "consultant"
    )


def participant(ticket: Ticket, user: User) -> Participant | None:
    return next((p for p in ticket.participants if p.user_id == user.id), None)


def load_ticket(db: Session, ticket_id: int, user: User, lock: bool = False) -> Ticket:
    query = select(Ticket).where(Ticket.id == ticket_id).options(*LOADED)
    if lock:
        query = query.with_for_update(of=Ticket)
    ticket = db.scalar(query)
    if not ticket or not (user.role == "consultant" or participant(ticket, user)):
        raise HTTPException(404, "Ticket not found.")
    return ticket


def load_own_ticket(db: Session, ticket_id: int, user: User) -> Ticket:
    ticket = load_ticket(db, ticket_id, user, lock=True)
    if ticket.requester_id != user.id:
        raise HTTPException(403, "Only the person who created this ticket can do this.")
    return ticket


def visible_tickets(db: Session, user: User) -> list[Ticket]:
    query = select(Ticket).options(*LOADED).order_by(Ticket.updated_at.desc())
    if user.role != "consultant":
        query = query.join(Participant).where(Participant.user_id == user.id)
    return list(db.scalars(query))


def check_attachment(db: Session, attachment_id: int | None, user: User) -> None:
    if attachment_id is None:
        return
    attachment = db.get(Attachment, attachment_id)
    if not attachment or attachment.owner_id != user.id:
        raise HTTPException(400, "That screenshot could not be found. Add it again.")


def unfinished_chat(db: Session, chat_id: int | None, user: User) -> Chat | None:
    """The chat a ticket comes from, locked so it can only lead to one ticket."""
    if chat_id is None:
        return None
    chat = db.scalar(select(Chat).where(Chat.id == chat_id).with_for_update())
    if not chat or chat.user_id != user.id:
        raise HTTPException(404, "Chat not found.")
    if chat.ticket_id:
        raise HTTPException(409, "A ticket was already created from this chat.")
    return chat


# ---- Output ----

def message_out(message: TicketMessage) -> dict:
    return {
        "id": message.id, "author": message.author.name, "author_id": message.author_id,
        "from_support": message.author.role == "consultant", "body": message.body,
        "internal": message.internal, "attachment_id": message.attachment_id,
        "created_at": message.created_at,
    }


def incoming(ticket: Ticket, user: User) -> list[TicketMessage]:
    """Messages from the other side: support for end users, end users for consultants."""
    return [
        m for m in ticket.messages
        if m.author_id != user.id and can_see_message(m, user)
        and (m.author.role == "consultant") != (user.role == "consultant")
    ]


def is_unread(ticket: Ticket, user: User) -> bool:
    me = participant(ticket, user)
    return bool(me) and any(m.created_at > me.last_read_at for m in incoming(ticket, user))


def ticket_out(ticket: Ticket, user: User, detail: bool = False) -> dict:
    visible = [m for m in ticket.messages if can_see_message(m, user)]
    last = visible[-1] if visible else None
    full = user.role == "consultant" or ticket.requester_id == user.id
    out = {
        "id": ticket.id, "number": ticket.number, "title": ticket.title, "system": ticket.system,
        "status": ticket.status, "team": ticket.team, "urgency": ticket.urgency,
        "assignee": ticket.assignee.name if ticket.assignee else None,
        "assignee_id": ticket.assignee_id, "reply_due_at": ticket.reply_due_at,
        "created_at": ticket.created_at, "updated_at": last.created_at if last else ticket.created_at,
        "last_author": last.author.name if last else None,
        "unread": is_unread(ticket, user), "following": not full,
        "requester": ticket.requester.name if full else None,
    }
    if detail:
        out["messages"] = [message_out(m) for m in visible]
        if full:
            out |= {
                "area": ticket.area, "screen": ticket.screen, "error_message": ticket.error_message,
                "affected": ticket.affected, "requester_department": ticket.requester.department,
            }
    return out


def add_message(ticket: Ticket, user: User, body: str, **extra) -> None:
    ticket.messages.append(TicketMessage(author=user, author_id=user.id, body=body, created_at=now(), **extra))
    ticket.updated_at = now()
    if me := participant(ticket, user):
        me.last_read_at = now()


def expect_reply(ticket: Ticket) -> None:
    ticket.reply_due_at = now() + timedelta(hours=REPLY_HOURS[ticket.urgency])


def finish(db: Session, ticket: Ticket, user: User) -> dict:
    db.commit()
    return ticket_out(ticket, user, detail=True)


# ---- Similar tickets ----

STOP_WORDS = set("a an and are can cannot cant for from i in is it my not of on or says t that the this to was with won".split())


def words(*texts: str) -> set[str]:
    return set(re.findall(r"[^\W\d_]+", " ".join(texts).lower())) - STOP_WORDS


def similar_ticket(db: Session, draft: Draft, user: User) -> Ticket | None:
    """The closest open ticket somebody else reported for this system in the last day."""
    mine = words(draft.title, draft.error_message)
    best, best_score = None, 0.5
    for ticket in db.scalars(
        select(Ticket).options(*LOADED).where(
            Ticket.system == draft.system, Ticket.status != "closed",
            Ticket.requester_id != user.id, Ticket.created_at > now() - timedelta(days=1),
        )
    ):
        theirs = words(ticket.title, ticket.error_message)
        score = len(mine & theirs) / max(1, min(len(mine), len(theirs)))
        # Two shared words at least, so a one-word title can't match everything.
        if len(mine & theirs) >= 2 and score >= best_score and not participant(ticket, user):
            best, best_score = ticket, score
    return best


@router.post("/similar")
def find_similar(draft: Draft, user: CurrentUser, db: DB):
    ticket = similar_ticket(db, draft, user)
    if not ticket:
        return None
    updates = [m for m in ticket.messages if m.author.role == "consultant" and not m.internal]
    people = 1 + sum(p.user_id not in (ticket.requester_id, ticket.assignee_id) for p in ticket.participants)
    return {
        "id": ticket.id, "number": ticket.number, "title": ticket.title, "system": ticket.system,
        "status": ticket.status, "people": people,
        "latest_update": updates[-1].body if updates else None,
    }


@router.post("/{ticket_id}/follow")
def follow(ticket_id: int, draft: FollowIn, user: CurrentUser, db: DB):
    # Matching again here stops people from following tickets by guessing numbers.
    ticket = similar_ticket(db, draft, user)
    if not ticket or ticket.id != ticket_id:
        raise HTTPException(404, "That ticket is no longer available to follow.")
    if chat := unfinished_chat(db, draft.chat_id, user):
        chat.ticket_id = ticket.id
    ticket.participants.append(Participant(user_id=user.id, last_read_at=now()))
    return finish(db, ticket, user)


# ---- Tickets ----

@router.get("")
def list_tickets(user: CurrentUser, db: DB):
    return [ticket_out(t, user) for t in visible_tickets(db, user)]


@router.post("", status_code=201)
def create_ticket(body: TicketIn, user: CurrentUser, db: DB):
    check_attachment(db, body.attachment_id, user)
    chat = unfinished_chat(db, body.chat_id, user)
    urgency = body.urgency or "medium"
    ticket = Ticket(
        title=body.title, description=body.description, system=body.system, area=body.area,
        screen=body.screen, error_message=body.error_message, affected=body.affected or "only_me",
        urgency=urgency, team=TEAMS.get(body.area, "Service desk"), requester=user, assignee=None,
        status="submitted", reply_due_at=now() + timedelta(hours=REPLY_HOURS[urgency]),
        created_at=now(),
    )
    ticket.participants.append(Participant(user_id=user.id, last_read_at=now()))
    db.add(ticket)
    add_message(ticket, user, body.description, attachment_id=body.attachment_id)
    db.flush()
    if chat:
        chat.ticket_id = ticket.id
    return finish(db, ticket, user)


@router.get("/{ticket_id}")
def get_ticket(ticket_id: int, user: CurrentUser, db: DB):
    return ticket_out(load_ticket(db, ticket_id, user), user, detail=True)


@router.post("/{ticket_id}/read", status_code=204)
def mark_read(ticket_id: int, user: CurrentUser, db: DB):
    if me := participant(load_ticket(db, ticket_id, user), user):
        me.last_read_at = now()
        db.commit()


@router.post("/{ticket_id}/messages")
def reply(ticket_id: int, body: ReplyIn, user: CurrentUser, db: DB):
    ticket = load_ticket(db, ticket_id, user, lock=True)
    if ticket.status == "closed":
        raise HTTPException(409, "This ticket is closed. Reopen it to reply.")
    check_attachment(db, body.attachment_id, user)
    if user.role == "consultant":
        if not body.internal:
            if not ticket.assignee_id:
                assign(ticket, user)
            ticket.status = body.status or "in_progress"
            ticket.reply_due_at = now() + timedelta(days=1)
    else:
        if body.internal or body.status:
            raise HTTPException(403, "Only consultants can do this.")
        if ticket.requester_id == user.id:
            if ticket.status in ("waiting_for_user", "check_fix"):
                ticket.status = "in_progress"
            expect_reply(ticket)
    add_message(ticket, user, body.body, internal=body.internal, attachment_id=body.attachment_id)
    return finish(db, ticket, user)


# ---- Requester actions ----

@router.post("/{ticket_id}/urgent")
def mark_urgent(ticket_id: int, user: CurrentUser, db: DB):
    ticket = load_own_ticket(db, ticket_id, user)
    if ticket.status == "closed":
        raise HTTPException(409, "This ticket is closed.")
    if ticket.urgency != "high":
        ticket.urgency = "high"
        expect_reply(ticket)
        add_message(ticket, user, "This is urgent for me.")
    return finish(db, ticket, user)


@router.post("/{ticket_id}/close")
def close(ticket_id: int, user: CurrentUser, db: DB):
    ticket = load_own_ticket(db, ticket_id, user)
    if ticket.status != "closed":
        ticket.status = "closed"
        add_message(ticket, user, "Yes, it’s fixed. Close it.")
    return finish(db, ticket, user)


@router.post("/{ticket_id}/reopen")
def reopen(ticket_id: int, body: ReopenIn, user: CurrentUser, db: DB):
    ticket = load_own_ticket(db, ticket_id, user)
    if ticket.status not in ("closed", "check_fix"):
        raise HTTPException(409, "This ticket is already open.")
    text = "\n".join(filter(None, [body.reason, body.note]))
    if not text:
        raise HTTPException(422, "Tell us what is still wrong.")
    ticket.status = "in_progress" if ticket.assignee_id else "submitted"
    expect_reply(ticket)
    add_message(ticket, user, text)
    return finish(db, ticket, user)


# ---- Consultant actions ----

def assign(ticket: Ticket, user: User) -> None:
    ticket.assignee, ticket.assignee_id = user, user.id
    if not participant(ticket, user):
        ticket.participants.append(Participant(user_id=user.id, last_read_at=now()))


@router.post("/{ticket_id}/assign")
def assign_to_me(ticket_id: int, user: Consultant, db: DB):
    ticket = load_ticket(db, ticket_id, user, lock=True)
    if ticket.status == "closed":
        raise HTTPException(409, "This ticket is closed.")
    assign(ticket, user)
    if ticket.status == "submitted":
        ticket.status = "assigned"
    ticket.updated_at = now()
    return finish(db, ticket, user)


@router.patch("/{ticket_id}")
def update_ticket(ticket_id: int, body: TicketPatch, user: Consultant, db: DB):
    ticket = load_ticket(db, ticket_id, user, lock=True)
    if ticket.status == "closed":
        raise HTTPException(409, "This ticket is closed.")
    if body.status:
        if not ticket.assignee_id:
            assign(ticket, user)
        ticket.status = body.status
    if body.urgency:
        ticket.urgency = body.urgency
    ticket.updated_at = now()
    return finish(db, ticket, user)


@router.post("/{ticket_id}/suggest-reply")
def suggest_reply(ticket_id: int, user: Consultant, db: DB):
    ticket = load_ticket(db, ticket_id, user)
    lines = [
        f"Title: {ticket.title}", f"System: {ticket.system}", f"Area: {ticket.area or 'unknown'}",
        f"Screen: {ticket.screen or 'unknown'}", f"Error message: {ticket.error_message or 'none given'}",
        f"Urgency: {ticket.urgency}", f"Consultant writing the reply: {user.name}", "", "Conversation:",
    ]
    for m in ticket.messages:
        who = "Internal note" if m.internal else "Consultant" if m.author.role == "consultant" else "Requester"
        # Followers write here too, but the reply is for the requester.
        if who == "Requester" and m.author_id != ticket.requester_id:
            who = "Another affected person"
        lines.append(f"{who}: {m.body}")
    db.commit()  # don't hold a database connection while waiting for Claude
    return {"reply": ai.suggest_reply("\n".join(lines))}
