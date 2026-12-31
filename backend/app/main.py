from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse

from .ai import AssistantUnavailable
from .db import Base, engine
from .routers import auth, chats, files, overview, tickets


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Support Team API", lifespan=lifespan)

api = APIRouter(prefix="/api")
for module in (auth, tickets, chats, files, overview):
    api.include_router(module.router)
app.include_router(api)


@app.exception_handler(AssistantUnavailable)
def assistant_unavailable(_: Request, error: AssistantUnavailable):
    return JSONResponse({"detail": str(error)}, status_code=503)
