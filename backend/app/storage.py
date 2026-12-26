"""Private Supabase Storage uploads with the service role key."""
from __future__ import annotations

import httpx

from .settings import Settings


class StorageError(RuntimeError):
    pass


def upload(settings: Settings, files: dict[str, tuple[bytes, str]]) -> None:
    """files: path -> (bytes, content type)."""
    base = settings.supabase_url.rstrip("/")
    key = settings.supabase_service_role_key
    headers = {"Authorization": f"Bearer {key}", "apikey": key, "x-upsert": "true"}
    with httpx.Client(timeout=30) as client:
        for path, (data, kind) in files.items():
            r = client.post(
                f"{base}/storage/v1/object/{settings.models_bucket}/{path}",
                content=data,
                headers={**headers, "Content-Type": kind},
            )
            if r.status_code >= 300:
                raise StorageError(f"Storage refused {path}: HTTP {r.status_code}")
