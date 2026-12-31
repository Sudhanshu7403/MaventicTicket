from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse

from .ai import AssistantUnavailable
from .config import settings
from .db import Base, engine
from .routers import auth, chats, files, overview, tickets
from .seed import seed
from .website import Frontend


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    if settings.demo_password:
        seed(settings.demo_password)
    yield


app = FastAPI(title="Support Team API", lifespan=lifespan)

api = APIRouter(prefix="/api")
for module in (auth, tickets, chats, files, overview):
    api.include_router(module.router)


@api.get("/health")
def health():
    return {"status": "ok"}


app.include_router(api)


@app.exception_handler(AssistantUnavailable)
def assistant_unavailable(_: Request, error: AssistantUnavailable):
    return JSONResponse({"detail": str(error)}, status_code=503)


# Present in the Docker image; local development uses the Vite server instead.
static = Path(__file__).parent.parent / "static"
if static.is_dir():
    app.mount("/", Frontend(directory=static, html=True))
