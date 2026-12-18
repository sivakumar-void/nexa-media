"""Runs a processing function in a background thread and records REAL stage/progress."""
import logging
import threading
from typing import Callable

from ..utils.jobs import Job, jobs
from ..utils.security import ValidationFailed
from .ffmpeg_service import MediaError

log = logging.getLogger("nexa.jobs")


def start_job(kind: str, fn: "Callable[[Job], tuple[str, dict]]") -> Job:
    """fn(job) must return (output_file_id, result_dict). It may call set_stage()/set_progress()."""
    job = jobs.create(kind)

    def _run():
        try:
            file_id, result = fn(job)
            jobs.update(job, stage="done", status="done", progress=1.0, file_id=file_id,
                        result=result, message="Your file is ready.")
        except ValidationFailed as e:
            jobs.update(job, status="error", error=str(e), message=str(e))
        except MediaError as e:
            jobs.update(job, status="error", error=str(e), message=str(e))
        except Exception:  # noqa: BLE001
            log.exception("job %s crashed", job.job_id)
            jobs.update(job, status="error", error="Unexpected server error.",
                        message="Unexpected server error.")

    threading.Thread(target=_run, daemon=True, name=f"job-{job.job_id[:8]}").start()
    return job


def set_stage(job: "Job | None", stage: str, message: str = ""):
    if job is not None:  # synchronous calls (e.g. preview) run without a job
        jobs.update(job, stage=stage, progress=0.0, message=message)


def set_progress(job: "Job | None", value: float):
    if job is not None:
        jobs.update(job, progress=round(float(value), 4))
