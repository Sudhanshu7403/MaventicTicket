"""Serves only the demo website, whose logins and sample data are built in. Needs no database or settings."""

from pathlib import Path

from fastapi import FastAPI

from .website import Frontend

app = FastAPI(openapi_url=None)


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "demo"}


app.mount("/", Frontend(directory=Path(__file__).parent.parent / "demo", html=True))
