from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).parent.parent / ".env", extra="ignore"
    )

    anthropic_api_key: str = ""
    claude_model: str = "claude-opus-5-6"
    database_url: str
    secret_key: str = Field(min_length=32)
    app_env: Literal["development", "production"] = "development"
    frontend_url: str = "http://localhost:5173"
    session_hours: int = 12


settings = Settings()
