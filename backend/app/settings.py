from __future__ import annotations

from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "development"
    # shared secret between the Next.js server and this service
    generator_api_key: str = ""
    # comma-separated origins; the browser never calls this service directly
    cors_origins: str = ""
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    models_bucket: str = "production-models"

    @model_validator(mode="after")
    def _require_key_in_production(self):
        if self.environment == "production" and len(self.generator_api_key) < 24:
            raise ValueError("GENERATOR_API_KEY must be set (24+ characters) in production")
        return self

    @property
    def storage_ready(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
