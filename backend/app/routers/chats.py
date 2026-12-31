from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import ai
from ..models import Attachment, Chat, ChatMessage, User, now
from ..schemas import ChatMessageIn, Draft
from ..security import DB, CurrentUser
from .tickets import check_attachment

router = APIRouter(prefix="/chats", tags=["chats"])
MAX_MESSAGES = 60


def chat_out(chat: Chat) -> dict:
    return {
        "id": chat.id, "title": chat.title, "draft": chat.draft, "resolved": chat.resolved,
        "ticket_id": chat.ticket_id,
        "messages": [
            {"id": m.id, "role": m.role, "text": m.text, "next_step": m.next_step,
             "attachment_id": m.attachment_id}
            for m in chat.messages
        ],
    }


def load_chat(db: Session, chat_id: int, user: User) -> Chat:
    chat = db.scalar(
        select(Chat).where(Chat.id == chat_id, Chat.user_id == user.id).options(selectinload(Chat.messages))
    )
    if not chat:
        raise HTTPException(404, "Chat not found.")
    return chat


def load_open_chat(db: Session, chat_id: int, user: User) -> Chat:
    chat = load_chat(db, chat_id, user)
    if chat.ticket_id or chat.resolved:
        raise HTTPException(409, "This chat is finished. Start a new one.")
    return chat


def claude_turn(db: Session, text: str, attachment_id: int | None) -> dict:
    attachment = db.get(Attachment, attachment_id) if attachment_id else None
    return ai.user_turn(text, (attachment.content_type, attachment.data) if attachment else None)


def answer(db: Session, chat: Chat, body: ChatMessageIn, user: User) -> dict:
    """Asks Claude first and saves both messages after, so a failed call leaves nothing behind."""
    check_attachment(db, body.attachment_id, user)
    if len(chat.messages) >= MAX_MESSAGES:
        raise HTTPException(409, "This chat is very long. Create the ticket, or start a new chat.")
    history = [
        claude_turn(db, m.text, m.attachment_id) if m.role == "user"
        else {"role": "assistant", "content": m.text}
        for m in chat.messages
    ]
    text = body.text
    if chat.draft:
        text += f"\n\n<current_draft>\n{Draft(**chat.draft).model_dump_json(exclude={'attachment_id'})}\n</current_draft>"
    history.append(claude_turn(db, text, body.attachment_id))
    db.commit()  # don't hold a database connection while waiting for Claude

    turn = ai.triage(history)

    draft = turn.draft.model_dump()
    # The model isn't bound by our column sizes.
    for field, limit in {"title": 200, "description": 8000, "screen": 200, "error_message": 2000}.items():
        draft[field] = draft[field].strip()[:limit]
    draft["attachment_id"] = body.attachment_id or chat.draft.get("attachment_id")
    chat.draft = draft
    chat.title = draft["title"] or chat.title
    chat.updated_at = now()
    chat.messages += [
        ChatMessage(role="user", text=body.text, attachment_id=body.attachment_id),
        ChatMessage(role="assistant", text=turn.reply, next_step=turn.next_step),
    ]
    db.add(chat)
    db.commit()
    return chat_out(chat)


@router.post("", status_code=201)
def start_chat(body: ChatMessageIn, user: CurrentUser, db: DB):
    chat = Chat(user_id=user.id, title=body.text[:60], draft={}, resolved=False, messages=[])
    return answer(db, chat, body, user)


@router.get("/{chat_id}")
def get_chat(chat_id: int, user: CurrentUser, db: DB):
    return chat_out(load_chat(db, chat_id, user))


@router.post("/{chat_id}/messages")
def send(chat_id: int, body: ChatMessageIn, user: CurrentUser, db: DB):
    return answer(db, load_open_chat(db, chat_id, user), body, user)


@router.put("/{chat_id}/draft", status_code=204)
def save_draft(chat_id: int, body: Draft, user: CurrentUser, db: DB):
    chat = load_open_chat(db, chat_id, user)
    check_attachment(db, body.attachment_id, user)
    chat.draft = body.model_dump()
    db.commit()


@router.post("/{chat_id}/resolve")
def resolve(chat_id: int, user: CurrentUser, db: DB):
    chat = load_open_chat(db, chat_id, user)
    chat.resolved = True
    chat.updated_at = now()
    chat.messages += [
        ChatMessage(role="user", text="That fixed it"),
        ChatMessage(role="assistant", text="Great, glad it’s working again. No ticket was created."),
    ]
    db.commit()
    return chat_out(chat)
