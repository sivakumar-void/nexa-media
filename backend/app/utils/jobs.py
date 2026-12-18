"""In-memory job tracker. Stages mirror the UI: validating -> uploading -> processing ->
generating -> preparing -> done / error. Progress for ffmpeg jobs is parsed from ffmpeg's real
`-progress` output, never faked."""
import threading
import time
from dataclasses import asdict, dataclass, field
from typing import Optional

from .security import new_id

STAGES = ["validating", "uploading", "processing", "generating", "preparing", "done"]


@dataclass
class Job:
    job_id: str
    kind: str
    stage: str = "validating"
    progress: float = 0.0          # 0..1 of the *current* ffmpeg run (real, from ffmpeg)
    message: str = ""
    status: str = "running"        # running | done | error
    file_id: Optional[str] = None
    result: dict = field(default_factory=dict)
    error: Optional[str] = None
    created: float = field(default_factory=time.time)

    def public(self) -> dict:
        d = asdict(self)
        d.pop("created", None)
        return d


class JobStore:
    def __init__(self):
        self._jobs: "dict[str, Job]" = {}
        self._lock = threading.Lock()

    def create(self, kind: str) -> Job:
        job = Job(job_id=new_id(), kind=kind)
        with self._lock:
            self._jobs[job.job_id] = job
            self._evict()
        return job

    def get(self, job_id: str) -> Optional[Job]:
        with self._lock:
            return self._jobs.get(job_id)

    def update(self, job: Job, **fields):
        with self._lock:
            for k, v in fields.items():
                setattr(job, k, v)

    def _evict(self):
        cutoff = time.time() - 3600
        for jid in [j for j, v in self._jobs.items() if v.created < cutoff]:
            self._jobs.pop(jid, None)


jobs = JobStore()
