"""/api/audio/* – convert, trim, preview, effects. All use real FFmpeg runs."""
from pathlib import Path

from fastapi import APIRouter

from .. import config
from ..models.schemas import ConvertRequest, EffectsRequest, PreviewRequest, TrimRequest
from ..services import audio_service as audio
from ..services.job_runner import set_progress, set_stage, start_job
from ..utils import storage
from ..utils.security import safe_filename

router = APIRouter(prefix="/api/audio", tags=["audio"])

PREVIEW_MAX_SECONDS = 300


def _fmt_time(sec: float) -> str:
    sec = max(0.0, sec)
    return f"{int(sec // 60)}m{int(sec % 60):02d}s"


def _run(job, req, *, suffix, start=None, end=None, preview=False):
    """Shared pipeline for convert / trim / effects / preview."""
    set_stage(job, "validating", "Checking file and parameters")
    src = storage.find(req.file_id, config.UPLOAD_DIR)
    ext = config.AUDIO_FORMATS[req.output_format][1]
    out_id, out_path = storage.new_path(config.OUTPUT_DIR, ext)
    set_stage(job, "processing", "FFmpeg is processing your audio")
    try:
        stats = audio.process_audio(
            src.path, out_path, fmt=req.output_format, quality=req.quality,
            start=start, end=end, fade_in=req.fade_in, fade_out=req.fade_out,
            volume_db=req.volume_db, speed=req.speed, remove_silence=req.remove_silence,
            max_seconds=PREVIEW_MAX_SECONDS if preview else None,
            on_progress=(lambda p: set_progress(job, p)) if job else None)
    except Exception:
        out_path.unlink(missing_ok=True)
        raise
    if job:
        set_stage(job, "generating", "Finalising output")
    name = safe_filename(f"{Path(src.display_name).stem}{suffix(stats)}.{ext}")
    storage.register(config.OUTPUT_DIR, out_id, ext, name, config.AUDIO_FORMATS[req.output_format][2])
    stats["filename"] = name
    stats["file_id"] = out_id
    if job:
        set_stage(job, "preparing", "Preparing download")
    return out_id, stats


@router.post("/convert", status_code=202)
def convert(req: ConvertRequest):
    return {"job_id": start_job("convert", lambda job: _run(job, req, suffix=lambda s: "")).job_id}


@router.post("/trim", status_code=202)
def trim(req: TrimRequest):
    def work(job):
        return _run(job, req, start=req.start, end=req.end,
                    suffix=lambda s: f"_trim_{_fmt_time(s['start'])}-{_fmt_time(s['end'])}")
    return {"job_id": start_job("trim", work).job_id}


@router.post("/effects", status_code=202)
def effects(req: EffectsRequest):
    def work(job):
        return _run(job, req, start=req.start, end=req.end, suffix=lambda s: "_edited")
    return {"job_id": start_job("effects", work).job_id}


@router.post("/preview")
def preview(req: PreviewRequest):
    """Render the selected segment WITH effects applied, synchronously, and return a file id the
    browser can play via /api/media/download/{file_id}?inline=true."""
    _, stats = _run(None, req, start=req.start, end=req.end, preview=True,
                    suffix=lambda s: "_preview")
    return stats
