from fastapi import APIRouter, HTTPException, Response, UploadFile
from sqlalchemy import select

from ..models import Attachment, Participant, TicketMessage, User
from ..security import DB, CurrentUser
from .tickets import can_see_message

router = APIRouter(prefix="/files", tags=["files"])
MAX_BYTES = 5 * 1024 * 1024


def image_type(data: bytes) -> str | None:
    """Reads the type from the file itself; the browser's claim can't be trusted."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


@router.post("", status_code=201)
def upload(file: UploadFile, user: CurrentUser, db: DB):
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Choose a screenshot smaller than 5 MB.")
    content_type = image_type(data)
    if not content_type:
        raise HTTPException(415, "Choose a PNG, JPEG or WebP image.")
    attachment = Attachment(owner_id=user.id, content_type=content_type, data=data)
    db.add(attachment)
    db.commit()
    return {"id": attachment.id}


def can_open(db: DB, attachment: Attachment, user: User) -> bool:
    if attachment.owner_id == user.id:
        return True
    shared = db.scalars(select(TicketMessage).where(TicketMessage.attachment_id == attachment.id)).all()
    if user.role == "consultant":
        return bool(shared)
    return any(
        db.get(Participant, (message.ticket_id, user.id)) and can_see_message(message, user)
        for message in shared
    )


@router.get("/{file_id}")
def download(file_id: int, user: CurrentUser, db: DB):
    attachment = db.get(Attachment, file_id)
    if not attachment or not can_open(db, attachment, user):
        raise HTTPException(404, "File not found.")
    return Response(attachment.data, media_type=attachment.content_type, headers={
        "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"})
