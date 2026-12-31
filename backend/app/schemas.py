from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints

System = Literal[
    "SAP S/4HANA", "Oracle Fusion", "Microsoft Dynamics 365", "NetSuite", "Odoo", "Not sure"
]
Area = Literal[
    "Inventory", "Purchasing", "Finance", "Access and login", "Printing and documents", "Other"
]
Affected = Literal["only_me", "my_team", "whole_site"]
Urgency = Literal["low", "medium", "high"]
OpenStatus = Literal["assigned", "in_progress", "waiting_for_user", "check_fix"]

TEAMS = {
    "Inventory": "Inventory management",
    "Purchasing": "Purchasing",
    "Finance": "Accounts payable",
    "Access and login": "Access and roles",
    "Printing and documents": "Documents and printing",
}


def text(limit: int, minimum: int = 1):
    return Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=minimum, max_length=limit)
    ]


class LoginIn(BaseModel):
    email: text(254)
    password: str


class ForgotIn(BaseModel):
    email: text(254)


class ResetIn(BaseModel):
    token: str
    password: Annotated[str, StringConstraints(min_length=8, max_length=72)]


class Draft(BaseModel):
    """A ticket draft. Everything is optional until the ticket is created."""

    title: text(200, 0) = ""
    description: text(8000, 0) = ""
    system: System | None = None
    area: Area | None = None
    screen: text(200, 0) = ""
    error_message: text(2000, 0) = ""
    affected: Affected | None = None
    urgency: Urgency | None = None
    attachment_id: int | None = None


class FollowIn(Draft):
    chat_id: int | None = None


class TicketIn(Draft):
    title: text(200)
    description: text(8000)
    system: System
    chat_id: int | None = None


class ChatMessageIn(BaseModel):
    text: text(8000)
    attachment_id: int | None = None


class ReplyIn(BaseModel):
    body: text(8000)
    attachment_id: int | None = None
    internal: bool = False
    status: OpenStatus | None = None


class ReopenIn(BaseModel):
    reason: text(200, 0) = ""
    note: text(4000, 0) = ""


class TicketPatch(BaseModel):
    status: OpenStatus | None = None
    urgency: Urgency | None = None


class OutageIn(BaseModel):
    system: System
    message: text(300) = "The support team is working on it. You can still report a different problem."
