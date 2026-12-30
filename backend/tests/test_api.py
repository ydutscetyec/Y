import io
import zipfile

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main, storage
from app.settings import Settings, get_settings

KEY = "test-key-that-is-long-enough"


@pytest.fixture
def client():
    cfg = Settings(_env_file=None, generator_api_key=KEY, supabase_url="http://supabase.test", supabase_service_role_key="service")
    main.app.dependency_overrides[get_settings] = lambda: cfg
    yield TestClient(main.app, headers={"X-API-Key": KEY})
    main.app.dependency_overrides.clear()


def test_health_needs_no_key(client):
    r = client.get("/health", headers={"X-API-Key": ""})
    assert r.status_code == 200 and r.json()["status"] == "ok"


@pytest.mark.parametrize("key", ["", "wrong"])
@pytest.mark.parametrize("route", ["keychain", "clicker", "name-clicker", "roll-on-holder"])
def test_key_is_required(client, key, route):
    r = client.post(f"/api/v1/generate/{route}", json={"text": "A"}, headers={"X-API-Key": key})
    assert r.status_code == 401


def test_production_refuses_to_start_without_key():
    with pytest.raises(ValueError):
        Settings(_env_file=None, environment="production", generator_api_key="")


def test_zip_delivery(client):
    r = client.post("/api/v1/generate/keychain", json={"text": "Mika", "delivery": "zip"})
    assert r.status_code == 200
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert set(names) == {"Mika_plate.stl", "Mika_letters.stl", "Mika_preview.glb", "manifest.json"}


def test_clicker_zip_has_the_two_color_keys(client):
    r = client.post("/api/v1/generate/name-clicker", json={"text": "leo", "delivery": "zip"})
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert set(names) == {
        "LEO_body.stl", "LEO_buttons_with_letters.3mf", "LEO_preview.glb", "manifest.json",
        "separate-parts/LEO_button.stl", "separate-parts/LEO_legend.stl",
    }


def test_storage_delivery_uploads_every_file(client, monkeypatch):
    seen = {}

    def handler(request: httpx.Request):
        seen[request.url.path] = (request.headers["authorization"], len(request.content))
        return httpx.Response(200, json={})

    real = httpx.Client
    monkeypatch.setattr(storage.httpx, "Client", lambda **k: real(transport=httpx.MockTransport(handler), **k))
    r = client.post("/api/v1/generate/name-clicker", json={"text": "leo", "reference": "item-1"})
    assert r.status_code == 200, r.text
    body = r.json()
    paths = {f"/storage/v1/object/production-models/{p}" for p in [*(x["path"] for x in body["parts"]), body["preview_path"]]}
    paths.add(f"/storage/v1/object/production-models/{body['keys']['path']}")
    assert set(seen) == paths and len(paths) == 5
    assert body["keys"]["file"] == "LEO_buttons_with_letters.3mf"
    assert all(auth == "Bearer service" and size > 1000 for auth, size in seen.values())


def test_storage_failure_is_reported(client, monkeypatch):
    real = httpx.Client
    monkeypatch.setattr(storage.httpx, "Client", lambda **k: real(transport=httpx.MockTransport(lambda _: httpx.Response(403)), **k))
    assert client.post("/api/v1/generate/clicker", json={"reference": "x"}).status_code == 502


@pytest.mark.parametrize("payload", [
    {"text": "Mika", "reference": "../../etc"},
    {"text": "Mika", "colors": {"plate": "red"}},
    {"text": "Mika", "price": 1},
    {"text": "x" * 41},
    {"text": "Mika", "scale": 50},
    {"text": "Мика", "delivery": "zip"},
])
def test_bad_input_is_422(client, payload):
    assert client.post("/api/v1/generate/keychain", json=payload).status_code == 422


def test_holder_zip(client):
    r = client.post("/api/v1/generate/roll-on-holder", json={"text": "Rol", "top": "heart", "flower": True, "delivery": "zip"})
    assert set(zipfile.ZipFile(io.BytesIO(r.content)).namelist()) == {
        "Rol_body_with_name.3mf", "Rol_cap.stl", "Rol_heart.stl", "Rol_preview.glb", "manifest.json",
        "separate-parts/Rol_body.stl", "separate-parts/Rol_letters.stl",
    }
    r = client.post("/api/v1/generate/roll-on-holder", json={"text": "Rol", "top": "side", "delivery": "zip"})
    assert not any("heart" in n for n in zipfile.ZipFile(io.BytesIO(r.content)).namelist())
    assert client.post("/api/v1/generate/roll-on-holder", json={"text": "Rol", "top": "star"}).status_code == 422
