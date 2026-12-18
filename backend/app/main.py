"""NEXA MEDIA API entrypoint.  Run:  uvicorn app.main:app --reload --port 8000"""
import logging
import shutil
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import config
from .routes import audio, media
from .services.ffmpeg_service import MediaError
from .utils import storage
from .utils.ratelimit import limiter
from .utils.security import ValidationFailed

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("nexa")


def _cleanup_loop(stop: threading.Event):
    while not stop.wait(config.CLEANUP_INTERVAL_SECONDS):
        try:
            n = storage.purge_expired()
            if n:
                log.info("purged %d expired files", n)
        except Exception:  # noqa: BLE001
            log.exception("cleanup failed")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    stop = threading.Event()
    storage.purge_expired()  # clear leftovers from a previous run
    threading.Thread(target=_cleanup_loop, args=(stop,), daemon=True, name="cleanup").start()
    yield
    stop.set()


app = FastAPI(title="NEXA MEDIA API", version="1.0.0", lifespan=lifespan)

app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_credentials=False,
                   allow_methods=["GET", "POST", "DELETE"], allow_headers=["Content-Type"])


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.url.path.startswith("/api/") and request.method != "OPTIONS":
        client = request.client.host if request.client else "unknown"
        # Job status polling (every 400 ms from the UI) is cheap and keyed by an unguessable id;
        # counting it would trip the limiter during any long job.
        retry = 0 if request.url.path.startswith("/api/media/status/") else limiter.check(client)
        if retry:
            return JSONResponse({"detail": "Too many requests. Please slow down."}, status_code=429,
                                headers={"Retry-After": str(retry)})
        # Reject oversized bodies early based on the declared length
        cl = request.headers.get("content-length")
        if cl and cl.isdigit() and int(cl) > config.MAX_UPLOAD_BYTES + 1024 * 1024:
            return JSONResponse({"detail": f"Request is larger than {config.MAX_UPLOAD_MB} MB."},
                                status_code=413)
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "DENY")
    return response


@app.exception_handler(ValidationFailed)
async def _validation_handler(_req: Request, exc: ValidationFailed):
    return JSONResponse({"detail": str(exc)}, status_code=400)


@app.exception_handler(MediaError)
async def _media_handler(_req: Request, exc: MediaError):
    return JSONResponse({"detail": str(exc)}, status_code=422)


app.include_router(media.router)
app.include_router(audio.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "ffmpeg": shutil.which("ffmpeg") is not None,
            "ffprobe": shutil.which("ffprobe") is not None, "time": int(time.time()),
            "max_upload_mb": config.MAX_UPLOAD_MB, "file_ttl_seconds": config.FILE_TTL_SECONDS}


# Optional: serve the built frontend (npm run build) from the same process.
_dist = config.BASE_DIR.parent / "frontend" / "dist"
if _dist.is_dir():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="frontend")
