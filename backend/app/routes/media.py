"""/api/media/* – validation, info, upload, video processing, status, download, cleanup."""
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse

from .. import config
from ..models.schemas import MediaInfoRequest, MediaProcessRequest, UrlRequest
from ..services import ffmpeg_service as ff
from ..services import video_service as video
from ..services.job_runner import set_progress, set_stage, start_job
from ..utils import storage
from ..utils.jobs import jobs
from ..utils.security import (ValidationFailed, extension_of, safe_filename, validate_id,
                              validate_remote_url, validate_upload_name)

router = APIRouter(prefix="/api/media", tags=["media"])


@router.post("/validate")
def validate(req: UrlRequest):
    url = validate_remote_url(req.url)
    return {"valid": True, "url": url,
            "message": "URL looks valid. Direct media file links only; no DRM or platform pages."}


def _resolve_source(url, file_id):
    """Return (file_id, path, display_name) for an uploaded file id or by downloading a direct URL."""
    if file_id:
        sf = storage.find(file_id, config.UPLOAD_DIR)
        return sf.file_id, sf.path, sf.display_name
    if url:
        return video.fetch_remote(url)
    raise ValidationFailed("Provide a media URL or an uploaded file.")


@router.post("/info")
def info(req: MediaInfoRequest):
    fid, path, name = _resolve_source(req.url, req.file_id)
    try:
        meta = ff.probe(path)
    except ff.MediaError:
        storage.delete(fid)
        raise
    if not (meta["has_video"] or meta["has_audio"]):
        storage.delete(fid)
        raise ValidationFailed("No audio or video found in this file.")
    thumb = video.make_thumbnail(path, min(1.0, meta["duration"] / 2)) if meta["has_video"] else None
    resolutions = video.available_resolutions(meta["height"]) if meta["has_video"] else []
    return {
        "source_id": fid,
        "title": meta["title"] or Path(name).stem,
        "filename": name,
        "duration": round(meta["duration"], 3),
        "size": meta["size"],
        "container": meta["container"],
        "has_video": meta["has_video"],
        "has_audio": meta["has_audio"],
        "width": meta["width"],
        "height": meta["height"],
        "video_codec": meta["video_codec"],
        "audio_codec": meta["audio_codec"],
        "thumbnail_id": thumb,
        "resolutions": resolutions,
        "estimated_sizes": {str(r): video.estimate_size(meta, r) for r in resolutions},
        "output_formats": ["mp4"],
    }


@router.post("/upload")
async def upload(file: UploadFile = File(...)):
    name = safe_filename(file.filename, "upload")
    ext = validate_upload_name(name)
    fid, path = storage.new_path(config.UPLOAD_DIR, ext)
    total = 0
    try:
        with open(path, "wb") as fh:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > config.MAX_UPLOAD_BYTES:
                    raise ValidationFailed(f"File is larger than the {config.MAX_UPLOAD_MB} MB limit.")
                fh.write(chunk)
        if total == 0:
            raise ValidationFailed("The uploaded file is empty.")
        meta = await run_in_threadpool(ff.probe, path)  # verifies it is real media, not just a renamed file
        if not (meta["has_audio"] or meta["has_video"]):
            raise ValidationFailed("No audio or video found in this file.")
    except (ValidationFailed, ff.MediaError):
        path.unlink(missing_ok=True)
        raise
    except Exception:
        path.unlink(missing_ok=True)
        raise
    storage.register(config.UPLOAD_DIR, fid, ext, name, file.content_type or "application/octet-stream")
    return {
        "file_id": fid,
        "filename": name,
        "size": total,
        "format": ext.lstrip("."),
        "duration": round(meta["duration"], 3),
        "has_audio": meta["has_audio"],
        "has_video": meta["has_video"],
        "audio_codec": meta["audio_codec"],
        "sample_rate": meta["sample_rate"],
        "channels": meta["channels"],
        "bitrate": meta["bitrate"],
    }


@router.post("/process", status_code=202)
def process(req: MediaProcessRequest):
    if req.resolution not in config.VIDEO_RESOLUTIONS:
        raise ValidationFailed("Resolution must be one of 360, 480, 720 or 1080.")

    def work(job):
        set_stage(job, "validating", "Checking source")
        fid, path, name = _resolve_source(req.url, req.file_id)
        set_stage(job, "processing", "Encoding MP4")
        out_id, out_path = storage.new_path(config.OUTPUT_DIR, "mp4")
        try:
            result = video.process_video(path, out_path, req.resolution, lambda p: set_progress(job, p))
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        set_stage(job, "generating", "Writing output")
        display = f"{Path(name).stem}_{req.resolution}p.mp4"
        storage.register(config.OUTPUT_DIR, out_id, "mp4", safe_filename(display), "video/mp4")
        set_stage(job, "preparing", "Preparing download")
        result["filename"] = safe_filename(display)
        return out_id, result

    return {"job_id": start_job("video", work).job_id}


@router.get("/status/{job_id}")
def status(job_id: str):
    validate_id(job_id)
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found or expired.")
    return JSONResponse(job.public(), headers={"Cache-Control": "no-store"})


@router.get("/download/{file_id}")
def download(file_id: str, inline: bool = False):
    try:
        sf = storage.find(file_id, config.OUTPUT_DIR)  # outputs only: uploads are never served back
    except ValidationFailed:
        raise HTTPException(404, "File not found or expired.")
    return FileResponse(sf.path, media_type=sf.mime, filename=sf.display_name,
                        content_disposition_type="inline" if inline else "attachment",
                        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


@router.delete("/cleanup/{file_id}")
def cleanup(file_id: str):
    removed = storage.delete(file_id)
    return {"deleted": removed > 0}
