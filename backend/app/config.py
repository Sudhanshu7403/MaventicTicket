from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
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

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, url: str) -> str:
        # Railway's Postgres gives postgresql://, which SQLAlchemy maps to psycopg2.
        for prefix in ("postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url.removeprefix(prefix)
        return url


settings = Settings()
