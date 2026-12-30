from __future__ import annotations

import hmac
import logging
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from .export import glb, keys_3mf, manifest, safe_name, stl_files, zip_bundle
from .geometry import generators
from .geometry.errors import DesignError
from .geometry.params import params
from .schemas import ClickerRequest, GenerateResponse, HolderRequest, KeychainRequest, NameClickerRequest
from .settings import Settings, get_settings
from .storage import StorageError, upload

log = logging.getLogger("generator")
settings = get_settings()
app = FastAPI(
    title="Y Technologies model generator",
    version=params()["version"],
    docs_url=None if settings.environment == "production" else "/docs",
    redoc_url=None,
)
origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
if origins:
    app.add_middleware(
        CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["Content-Type", "X-API-Key"]
    )


def require_key(
    x_api_key: Annotated[str | None, Header()] = None, cfg: Settings = Depends(get_settings)
) -> None:
    if not cfg.generator_api_key:
        if cfg.environment == "production":
            raise HTTPException(503, "Generator key is not configured")
        return
    if not x_api_key or not hmac.compare_digest(x_api_key.encode(), cfg.generator_api_key.encode()):
        raise HTTPException(401, "Invalid or missing API key")


@app.exception_handler(DesignError)
def design_error(_: Request, exc: DesignError):
    return JSONResponse(status_code=422, content={"error": {"code": exc.code, "message": exc.message}})


@app.exception_handler(StorageError)
def storage_error(_: Request, exc: StorageError):
    log.error("storage: %s", exc)
    return JSONResponse(status_code=502, content={"error": {"code": "storage_failed", "message": "Couldn't save the files. Try again."}})


def deliver(g: generators.Generated, req, cfg: Settings):
    colors = req.colors.model_dump()
    if req.delivery == "zip":
        name = f"{safe_name(g.label)}_{g.product}.zip"
        return Response(
            zip_bundle(g, colors),
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{name}"'},
        )
    if not cfg.storage_ready:
        raise HTTPException(503, "Supabase Storage is not configured. Use delivery=zip instead.")
    if not req.reference:
        raise HTTPException(422, "reference is required when delivery=storage")
    folder = f"{g.product}/{req.reference}"
    stls = stl_files(g)
    preview = f"{folder}/{safe_name(g.label)}_preview.glb"
    files = {f"{folder}/{name}": (data, "model/stl") for name, data in stls.values()}
    files[preview] = (glb(g, colors), "model/gltf-binary")
    keys = keys_3mf(g, colors)
    if keys:
        # the bucket takes STL, GLB and plain files; a 3MF goes in as a plain file
        files[f"{folder}/{keys[0]}"] = (keys[1], "application/octet-stream")
    upload(cfg, files)
    info = manifest(g)
    return GenerateResponse(
        product=g.product,
        label=g.label,
        params_version=info["params_version"],
        bucket=cfg.models_bucket,
        parts=[{"role": r, "file": stls[r][0], "path": f"{folder}/{stls[r][0]}", **rep} for r, rep in g.report.items()],
        preview_path=preview,
        keys={"file": keys[0], "path": f"{folder}/{keys[0]}"} if keys else None,
        warnings=g.warnings,
    )


@app.get("/health")
def health(cfg: Settings = Depends(get_settings)):
    return {"status": "ok", "params_version": params()["version"], "storage_configured": cfg.storage_ready}


Guard = Depends(require_key)
Config = Annotated[Settings, Depends(get_settings)]


# plain `def`: CPU-bound work runs in the thread pool and /health stays responsive
@app.post("/api/v1/generate/keychain", dependencies=[Guard], response_model=None)
def generate_keychain(req: KeychainRequest, cfg: Config):
    return deliver(generators.name_keychain(req.text, req.font, req.scale), req, cfg)


@app.post("/api/v1/generate/clicker", dependencies=[Guard], response_model=None)
def generate_clicker(req: ClickerRequest, cfg: Config):
    return deliver(generators.clicker(req.legend, req.font), req, cfg)


@app.post("/api/v1/generate/name-clicker", dependencies=[Guard], response_model=None)
def generate_name_clicker(req: NameClickerRequest, cfg: Config):
    return deliver(generators.name_clicker(req.text, req.font), req, cfg)


@app.post("/api/v1/generate/roll-on-holder", dependencies=[Guard], response_model=None)
def generate_roll_on_holder(req: HolderRequest, cfg: Config):
    return deliver(generators.roll_on_holder(req.text, req.font, req.top, req.flower), req, cfg)
