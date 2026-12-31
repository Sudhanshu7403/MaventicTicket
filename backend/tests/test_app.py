import json
from datetime import timedelta

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

from app import ai
from app.config import Settings
from app.db import SessionLocal
from app.main import app
from app.models import User
from app.security import make_token

TICKET = {"title": "Goods receipt blocked", "description": "PO 18273 fails", "system": "Oracle Fusion",
          "area": "Inventory", "error_message": "Accounting period is closed"}
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


def create(client, **extra):
    response = client.post("/api/tickets", json=TICKET | extra)
    assert response.status_code == 201, response.text
    return response.json()


def turn(step="show_ticket", **draft):
    fields = {"title": "Period closed", "description": "PO fails", "system": "Odoo", "area": None,
              "screen": "", "error_message": "", "affected": "only_me", "urgency": "medium"} | draft
    return ai.AssistantTurn(reply="Check this", next_step=step, draft=fields)


def test_login_and_sessions(ann):
    anonymous = TestClient(app)
    assert anonymous.get("/api/tickets").status_code == 401
    assert anonymous.post("/api/auth/login", json={"email": "ann@x.com", "password": "nope"}).status_code == 401
    assert anonymous.post("/api/auth/login", json={"email": "who@x.com", "password": "nope"}).status_code == 401
    assert ann.get("/api/auth/me").json()["name"] == "Ann"
    ann.post("/api/auth/logout")
    assert ann.get("/api/auth/me").status_code == 401


def test_repeated_wrong_passwords_are_blocked():
    client = TestClient(app)
    wrong = {"email": "ann@x.com", "password": "nope"}
    assert [client.post("/api/auth/login", json=wrong).status_code for _ in range(11)] == [401] * 10 + [429]
    assert client.post("/api/auth/login", json=wrong | {"email": "ANN@x.com", "password": "password1"}).status_code == 429
    assert client.post("/api/auth/login", json={"email": "bob@x.com", "password": "password1"}).status_code == 200


def test_hosting_settings():
    make = lambda **extra: Settings(database_url="postgresql://u:p@h/d", secret_key="s" * 40, **extra)
    assert make().database_url == "postgresql+psycopg://u:p@h/d"
    with pytest.raises(ValueError) as error:
        make(demo_password="Demo-1234", anthropic_api_key="private-key")
    assert "private-key" not in str(error.value)


def test_password_reset_works_once_and_ends_sessions(ann):
    with SessionLocal() as db:
        user = db.query(User).filter_by(email="ann@x.com").one()
        reset, session = (make_token(user, use, timedelta(minutes=5)) for use in ("reset", "session"))
    assert ann.post("/api/auth/reset-password", json={"token": session, "password": "newpassword"}).status_code == 400
    assert ann.post("/api/auth/reset-password", json={"token": reset, "password": "newpassword"}).status_code == 204
    assert ann.get("/api/auth/me").status_code == 401
    assert ann.post("/api/auth/reset-password", json={"token": reset, "password": "another-one"}).status_code == 400
    assert ann.post("/api/auth/login", json={"email": "ann@x.com", "password": "newpassword"}).status_code == 200


def test_ticket_life_cycle(ann, cara):
    ticket = create(ann)
    url = f"/api/tickets/{ticket['id']}"
    assert (ticket["status"], ticket["team"]) == ("submitted", "Inventory management")
    assert cara.post(f"{url}/assign").json()["status"] == "assigned"

    cara.post(f"{url}/messages", json={"body": "Which date?", "status": "waiting_for_user"})
    assert ann.get("/api/overview").json()["unread"] == 1
    ann.post(f"{url}/read")
    assert ann.get("/api/overview").json()["unread"] == 0
    assert ann.post(f"{url}/messages", json={"body": "Today"}).json()["status"] == "in_progress"
    assert cara.get("/api/overview").json()["unread"] == 1

    assert ann.post(f"{url}/reopen", json={"note": "x"}).status_code == 409
    cara.post(f"{url}/messages", json={"body": "Try now", "status": "check_fix"})
    assert ann.post(f"{url}/close").json()["status"] == "closed"
    assert ann.post(f"{url}/messages", json={"body": "hi"}).status_code == 409
    assert ann.post(f"{url}/reopen", json={}).status_code == 422
    reopened = ann.post(f"{url}/reopen", json={"reason": "Still broken", "note": "Same error"}).json()
    assert reopened["status"] == "in_progress"
    assert reopened["messages"][-1]["body"] == "Still broken\nSame error"
    assert ann.post(f"{url}/urgent").json()["urgency"] == "high"


def test_people_only_see_their_own_tickets(ann, bob, cara):
    ticket = create(ann)
    url = f"/api/tickets/{ticket['id']}"
    assert bob.get("/api/tickets").json() == []
    assert bob.get("/api/search", params={"q": "goods"}).json() == []
    assert bob.get(url).status_code == 404
    for action in ("urgent", "close", "read"):
        assert bob.post(f"{url}/{action}").status_code == 404
    assert bob.post(f"{url}/messages", json={"body": "hi"}).status_code == 404
    assert cara.get(url).status_code == 200


def test_end_users_cannot_act_as_consultants(ann, cara):
    url = f"/api/tickets/{create(ann)['id']}"
    assert ann.post(f"{url}/assign").status_code == 403
    assert ann.patch(url, json={"urgency": "high"}).status_code == 403
    assert ann.post(f"{url}/suggest-reply").status_code == 403
    assert ann.post(f"{url}/messages", json={"body": "x", "internal": True}).status_code == 403
    assert ann.put("/api/outages", json={"system": "Odoo"}).status_code == 403
    assert cara.post(f"{url}/close").status_code == 403


def test_internal_notes_stay_internal(ann, cara):
    url = f"/api/tickets/{create(ann)['id']}"
    note = cara.post(f"{url}/messages", json={"body": "secretnote", "internal": True}).json()
    assert note["status"] == "submitted" and note["messages"][-1]["internal"]
    assert "secretnote" not in ann.get(url).text
    assert ann.get("/api/search", params={"q": "secretnote"}).json() == []
    assert ann.get("/api/inbox").json() == []
    assert ann.get("/api/overview").json()["unread"] == 0


def test_similar_ticket_and_following(ann, bob, cara):
    ticket = create(ann, description="private details")
    draft = TICKET | {"title": "Receipt blocked", "description": "mine"}
    assert ann.post("/api/tickets/similar", json=draft).json() is None  # her own
    assert bob.post("/api/tickets/similar", json=draft | {"system": "Odoo"}).json() is None
    assert bob.post("/api/tickets/similar", json={"title": "Printer", "system": "Oracle Fusion"}).json() is None
    match = bob.post("/api/tickets/similar", json=draft).json()
    assert (match["id"], match["people"]) == (ticket["id"], 1)

    url = f"/api/tickets/{ticket['id']}"
    assert bob.post(f"{url}/follow", json={"title": "guess", "system": "Oracle Fusion"}).status_code == 404
    assert bob.post(f"{url}/follow", json=draft).json()["following"]
    cara.post(f"{url}/messages", json={"body": "On it"})
    seen = bob.get(url)
    assert [m["body"] for m in seen.json()["messages"]] == ["On it"]
    assert "private details" not in seen.text and "Ann" not in seen.text
    assert bob.post(f"{url}/close").status_code == 403


def test_screenshots(ann, bob, cara):
    assert ann.post("/api/files", files={"file": ("a.png", b"<script>", "image/png")}).status_code == 415
    file_id = ann.post("/api/files", files={"file": ("a.png", PNG)}).json()["id"]
    assert cara.get(f"/api/files/{file_id}").status_code == 404  # not shared yet
    assert bob.post("/api/tickets", json=TICKET | {"attachment_id": file_id}).status_code == 400
    create(ann, attachment_id=file_id)
    assert cara.get(f"/api/files/{file_id}").content == PNG
    assert bob.get(f"/api/files/{file_id}").status_code == 404


def test_chat_becomes_a_ticket(ann, bob, cara, monkeypatch):
    seen = []
    monkeypatch.setattr(ai, "triage", lambda messages: seen.append(messages) or turn())
    chat = ann.post("/api/chats", json={"text": "It broke"}).json()
    url = f"/api/chats/{chat['id']}"
    assert chat["title"] == "Period closed" and chat["messages"][-1]["next_step"] == "show_ticket"
    assert bob.get(url).status_code == cara.get(url).status_code == 404
    ann.put(f"{url}/draft", json=chat["draft"] | {"title": "My title"})
    ann.post(f"{url}/messages", json={"text": "More"})
    assert [m["role"] for m in seen[1]] == ["user", "assistant", "user"]
    assert "My title" in seen[1][-1]["content"][-1]["text"]
    assert ann.get("/api/overview").json()["recent"][0]["kind"] == "chat"

    assert bob.post("/api/tickets", json=TICKET | {"chat_id": chat["id"]}).status_code == 404
    ticket = create(ann, chat_id=chat["id"])
    assert ann.get(url).json()["ticket_id"] == ticket["id"]
    assert ann.post("/api/tickets", json=TICKET | {"chat_id": chat["id"]}).status_code == 409
    assert [r["kind"] for r in ann.get("/api/overview").json()["recent"]] == ["ticket"]


def test_following_from_a_chat_finishes_the_chat(ann, bob, monkeypatch):
    monkeypatch.setattr(ai, "triage", lambda messages: turn())
    ticket = create(ann)
    chat = bob.post("/api/chats", json={"text": "It broke"}).json()
    followed = bob.post(f"/api/tickets/{ticket['id']}/follow", json=TICKET | {"chat_id": chat["id"]})
    assert followed.status_code == 200
    assert bob.get(f"/api/chats/{chat['id']}").json()["ticket_id"] == ticket["id"]


def test_failed_assistant_leaves_nothing_behind(ann):
    response = ann.post("/api/chats", json={"text": "It broke"})  # no API key in tests
    assert response.status_code == 503 and "ANTHROPIC_API_KEY" in response.json()["detail"]
    assert ann.get("/api/overview").json()["recent"] == []


def fake_claude(monkeypatch, *replies):
    """The real SDK against a stand-in server, to check what we send and how we read replies."""
    sent, queue = [], list(replies)

    def handler(request):
        sent.append((request, json.loads(request.content)))
        status, stop, text = queue.pop(0)
        if status != 200:
            return httpx2.Response(status, json={"type": "error", "error": {"type": "x", "message": "no"}})
        return httpx2.Response(200, json={
            "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6",
            "content": [{"type": "text", "text": text}] if text else [], "stop_reason": stop,
            "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}})

    client = anthropic.Anthropic(api_key="k", max_retries=0,
                                 http_client=httpx2.Client(transport=httpx2.MockTransport(handler)))
    monkeypatch.setattr(ai.settings, "anthropic_api_key", "k")
    monkeypatch.setattr(ai, "_client", lambda: client)
    return sent


def test_claude_request(monkeypatch):
    good = turn("ask_system").model_dump_json()
    sent = fake_claude(monkeypatch, (200, "schema_enforcement_failed", good[:20]), (200, "end_turn", good))
    assert ai.triage([ai.user_turn("Help", ("image/png", PNG))]).next_step == "ask_system"
    request, body = sent[1]
    assert len(sent) == 2
    assert body["model"] == "claude-opus-5-6" and body["fallbacks"] == "default"
    assert body["output_config"]["effort"] == "low"
    assert body["output_config"]["format"]["type"] == "json_schema"
    assert "server-side-fallback-2026-07-01" in request.headers["anthropic-beta"]
    assert [c["type"] for c in body["messages"][0]["content"]] == ["image", "text"]


@pytest.mark.parametrize("reply", [(401, None, None), (429, None, None), (500, None, None), (200, "refusal", None)])
def test_claude_failures_are_reported(monkeypatch, reply):
    fake_claude(monkeypatch, reply)
    with pytest.raises(ai.AssistantUnavailable):
        ai.triage([ai.user_turn("Help")])


def test_outages(ann, cara):
    cara.put("/api/outages", json={"system": "SAP S/4HANA"})
    assert ann.get("/api/overview").json()["outages"][0]["system"] == "SAP S/4HANA"
    cara.delete("/api/outages", params={"system": "SAP S/4HANA"})
    assert ann.get("/api/overview").json()["outages"] == []
