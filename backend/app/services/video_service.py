"""Authorized media handling: SSRF-safe fetching of DIRECT media file URLs, probing,
thumbnails and MP4 output. No platform scraping, no DRM circumvention."""
import logging
from pathlib import Path
from typing import Optional
from urllib.parse import urljoin, urlparse

import requests

from .. import config
from ..utils import storage
from ..utils.security import ValidationFailed, extension_of, safe_filename, validate_remote_url
from . import ffmpeg_service as ff

log = logging.getLogger("nexa.video")

MAX_REDIRECTS = 3
ALLOWED_CT_PREFIXES = ("video/", "audio/", "application/octet-stream", "application/mp4",
                       "application/ogg", "binary/octet-stream")
CT_TO_EXT = {"video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
             "video/x-matroska": ".mkv", "audio/mpeg": ".mp3", "audio/wav": ".wav",
             "audio/x-wav": ".wav", "audio/mp4": ".m4a", "audio/aac": ".aac", "audio/x-m4a": ".m4a"}


def fetch_remote(url: str, on_bytes=None) -> "tuple[str, Path, str]":
    """Download a direct media URL into uploads/. Every redirect hop is re-validated against the
    SSRF rules. Returns (file_id, path, display_name)."""
    current = validate_remote_url(url)
    session = requests.Session()
    session.trust_env = False  # never pick up proxies from the environment for user URLs
    resp = None
    for _ in range(MAX_REDIRECTS + 1):
        try:
            resp = session.get(current, stream=True, timeout=(5, 20), allow_redirects=False,
                               headers={"User-Agent": "NexaMedia/1.0"})
        except requests.RequestException:
            raise ValidationFailed("Could not download that URL.")
        if resp.is_redirect or resp.status_code in (301, 302, 303, 307, 308):
            nxt = urljoin(current, resp.headers.get("Location", ""))
            resp.close()
            current = validate_remote_url(nxt)
            continue
        break
    else:
        raise ValidationFailed("Too many redirects.")

    if resp is None or resp.status_code != 200:
        code = resp.status_code if resp is not None else "?"
        raise ValidationFailed(f"The server responded with status {code}.")

    ctype = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
    if ctype.startswith("text/") or ctype in ("application/json", "application/xml", "application/x-mpegurl",
                                            "application/vnd.apple.mpegurl", "application/dash+xml"):
        resp.close()
        raise ValidationFailed("This URL is a web page or streaming manifest, not a direct media file.")
    if not ctype.startswith(ALLOWED_CT_PREFIXES):
        resp.close()
        raise ValidationFailed(f"Unsupported content type '{ctype or 'unknown'}'.")

    declared = int(resp.headers.get("Content-Length") or 0)
    if declared > config.MAX_REMOTE_BYTES:
        resp.close()
        raise ValidationFailed(f"File is larger than the {config.MAX_REMOTE_MB} MB limit.")

    name = Path(urlparse(current).path).name or "remote-media"
    ext = extension_of(name)
    if ext not in config.ALLOWED_UPLOAD_EXTENSIONS:
        ext = CT_TO_EXT.get(ctype, "")
    if ext not in config.ALLOWED_UPLOAD_EXTENSIONS:
        resp.close()
        raise ValidationFailed("Could not recognise this as a supported media file type.")

    fid, path = storage.new_path(config.UPLOAD_DIR, ext)
    total = 0
    try:
        with open(path, "wb") as fh:
            for chunk in resp.iter_content(chunk_size=256 * 1024):
                total += len(chunk)
                if total > config.MAX_REMOTE_BYTES:
                    raise ValidationFailed(f"File is larger than the {config.MAX_REMOTE_MB} MB limit.")
                fh.write(chunk)
                if on_bytes:
                    on_bytes(total, declared)
    except ValidationFailed:
        path.unlink(missing_ok=True)
        raise
    except requests.RequestException:
        path.unlink(missing_ok=True)
        raise ValidationFailed("The download was interrupted.")
    finally:
        resp.close()

    display = _safe_display(name, ext)
    storage.register(config.UPLOAD_DIR, fid, ext, display, ctype or "application/octet-stream")
    return fid, path, display


def _safe_display(name: str, ext: str) -> str:
    return safe_filename(name, "media" + ext)


def available_resolutions(height: Optional[int]) -> "list[int]":
    """Offer the standard heights up to the source height (never upscale)."""
    if not height:
        return []
    opts = sorted(r for r in config.VIDEO_RESOLUTIONS if r <= height)
    return opts or [min(config.VIDEO_RESOLUTIONS)]


def estimate_size(info: dict, resolution: int) -> int:
    """Rough estimate (bytes) from source bitrate scaled by pixel count. Labelled 'estimated' in the UI."""
    dur = info.get("duration") or 0
    h = info.get("height") or resolution
    audio_bps = 128_000
    src_video_bps = max((info.get("bitrate") or 0) - audio_bps, 500_000)
    scale = min(1.0, (resolution / h) ** 2) if h else 1.0
    return int(dur * (src_video_bps * scale * 0.6 + audio_bps) / 8)


def make_thumbnail(src: Path, at: float) -> Optional[str]:
    """Grab one frame as JPEG into outputs/. Returns file_id or None."""
    fid, path = storage.new_path(config.OUTPUT_DIR, "jpg")
    try:
        ff.run_ffmpeg(["-ss", f"{max(0.0, at):.2f}", "-i", str(src), "-frames:v", "1",
                       "-vf", "scale=480:-2", "-q:v", "4", str(path)])
    except ff.MediaError:
        path.unlink(missing_ok=True)
        return None
    if not path.exists():
        return None
    storage.register(config.OUTPUT_DIR, fid, "jpg", "thumbnail.jpg", "image/jpeg")
    return fid


def process_video(src: Path, dst: Path, resolution: int, on_progress=None) -> dict:
    if resolution not in config.VIDEO_RESOLUTIONS:
        raise ValidationFailed("Resolution must be one of 360, 480, 720 or 1080.")
    info = ff.probe(src)
    if not info["has_video"]:
        raise ValidationFailed("This file has no video track.")
    # scale down only; -2 keeps width even for H.264
    vf = f"scale=-2:'min({resolution},ih)'"
    args = ["-i", str(src), "-map", "0:v:0", "-map", "0:a:0?", "-vf", vf,
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-map_metadata", "-1", "-movflags", "+faststart", str(dst)]
    ff.run_ffmpeg(args, expected_duration=info["duration"], on_progress=on_progress)
    out = ff.probe(dst)
    return {"duration": round(out["duration"], 3), "size": dst.stat().st_size,
            "width": out["width"], "height": out["height"], "resolution": resolution}
