from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException


class Frontend(StaticFiles):
    """The built React app; unknown page paths get index.html so reloads work."""

    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except HTTPException as error:
            if error.status_code != 404 or scope["path"].startswith(("/api/", "/assets/")):
                raise
            return await super().get_response("index.html", scope)
