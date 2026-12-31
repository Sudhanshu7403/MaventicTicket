from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).parent.parent / ".env", extra="ignore",
        hide_input_in_errors=True,  # keeps keys out of the logs when a setting is wrong
    )

    anthropic_api_key: str = ""
    claude_model: str = "claude-opus-5-6"
    database_url: str
    secret_key: str = Field(min_length=32)
    app_env: Literal["development", "production"] = "development"
    frontend_url: str = "http://localhost:5173"
    session_hours: int = 12
    demo_password: str = ""  # adds the sample accounts to an empty database, with this password

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, url: str) -> str:
        # Railway's Postgres gives postgresql://, which SQLAlchemy maps to psycopg2.
        for prefix in ("postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url.removeprefix(prefix)
        return url

    @field_validator("demo_password")
    @classmethod
    def private_password(cls, password: str) -> str:
        if password and not 12 <= len(password.encode()) <= 72:
            raise ValueError("DEMO_PASSWORD must be 12 to 72 characters")
        return password


settings = Settings()
