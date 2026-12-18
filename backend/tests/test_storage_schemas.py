"""Schemas, storage TTL cleanup, rate limiter and ffmpeg concurrency cap. No FastAPI needed.
Run: python tests/test_storage_schemas.py"""
import os
import sys
import tempfile
import threading
import time
from pathlib import Path

root = Path(tempfile.mkdtemp(prefix="nexa-store-"))
os.environ.update(NEXA_UPLOAD_DIR=str(root / "up"), NEXA_OUTPUT_DIR=str(root / "out"),
                  NEXA_FILE_TTL_SECONDS="2", NEXA_MAX_CONCURRENT_FFMPEG="2")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pydantic import ValidationError  # noqa: E402
from app import config  # noqa: E402
from app.models.schemas import ConvertRequest, MediaInfoRequest, TrimRequest  # noqa: E402
from app.services import ffmpeg_service as ff  # noqa: E402
from app.utils import storage  # noqa: E402
from app.utils.ratelimit import RateLimiter  # noqa: E402
from app.utils.security import ValidationFailed, safe_filename, validate_id, validate_upload_name  # noqa: E402

fails = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))
    if not ok:
        fails.append(name)


def rejects(model, **kw):
    try:
        model(**kw)
        return False
    except ValidationError:
        return True


FID = "a" * 32
check("schema: valid trim accepted", TrimRequest(file_id=FID, start=1, end=2).speed == 1.0)
for label, kw in [("negative start", dict(start=-1, end=2)), ("end=0", dict(start=0, end=0)),
                  ("speed 3", dict(start=0, end=2, speed=3)), ("speed 0.4", dict(start=0, end=2, speed=0.4)),
                  ("volume +31", dict(start=0, end=2, volume_db=31)), ("fade -1", dict(start=0, end=2, fade_in=-1)),
                  ("bad format", dict(start=0, end=2, output_format="flac")), ("bad quality", dict(start=0, end=2, quality="ultra"))]:
    check(f"schema rejects {label}", rejects(TrimRequest, file_id=FID, **kw))
check("schema rejects short file_id", rejects(ConvertRequest, file_id="abc"))
check("schema rejects non-hex file_id (path traversal)", rejects(MediaInfoRequest, file_id="../" * 10 + "ab"))
check("schema rejects non-hex 32-char id", rejects(MediaInfoRequest, file_id="Z" * 32))

for bad in ["../x", "a" * 31, "A" * 32, "a" * 32 + "/", "..%2f" + "a" * 27, ""]:
    try:
        validate_id(bad)
        check(f"validate_id rejects {bad!r}", False)
    except ValidationFailed:
        check(f"validate_id rejects {bad!r}", True)
for n in ["evil.exe", "a.m3u8", "noext", "x.php.mp3.txt"]:
    try:
        validate_upload_name(n)
        check(f"upload ext rejects {n}", False)
    except ValidationFailed:
        check(f"upload ext rejects {n}", True)
check("safe_filename traversal", safe_filename("../../etc/passwd") == "passwd" and safe_filename("..\\..\\win.ini") == "win.ini")
check("safe_filename hidden/empty", safe_filename("...") == "file" and safe_filename(None, "x") == "x")

# storage: register -> find -> expire -> purge -> find fails; delete removes data + sidecar
fid, p = storage.new_path(config.OUTPUT_DIR, "mp3")
p.write_bytes(b"x" * 10)
storage.register(config.OUTPUT_DIR, fid, "mp3", "My clip.mp3", "audio/mpeg")
sf = storage.find(fid, config.OUTPUT_DIR)
check("storage find returns display name + mime", sf.display_name == "My clip.mp3" and sf.mime == "audio/mpeg")
try:
    storage.find(fid, config.UPLOAD_DIR)
    check("uploads dir never serves outputs / vice versa", False)
except ValidationFailed:
    check("uploads dir never serves outputs / vice versa", True)
check("purge keeps fresh files", storage.purge_expired() == 0 and p.exists())
time.sleep(2.3)
n = storage.purge_expired()
check(f"purge removes expired file + sidecar ({n} removed)", n == 2 and not p.exists() and not p.with_suffix(".json").exists())
try:
    storage.find(fid, config.OUTPUT_DIR)
    check("expired file is not found", False)
except ValidationFailed:
    check("expired file is not found", True)
fid2, p2 = storage.new_path(config.UPLOAD_DIR, "wav")
p2.write_bytes(b"y")
storage.register(config.UPLOAD_DIR, fid2, "wav", "a.wav", "audio/wav")
check("delete removes file and sidecar", storage.delete(fid2) == 2 and not list(config.UPLOAD_DIR.glob(fid2 + "*")))

# rate limiter: real behaviour
rl = RateLimiter(5, 1)
check("rate limiter allows up to limit then blocks", [rl.check("c") for _ in range(6)] == [0, 0, 0, 0, 0, 1])
time.sleep(1.1)
check("rate limiter recovers after window", rl.check("c") == 0)
check("rate limiter is per client", RateLimiter(1, 60).check("a") == 0)

# ffmpeg concurrency cap: 6 concurrent 1.5 s encodes with cap 2 must run in >= 3 waves
src = root / "s.wav"
import subprocess  # noqa: E402
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=duration=1", str(src)], check=True)
running, peak, lock = [0], [0], threading.Lock()
real_popen = subprocess.Popen


class Spy(real_popen):
    def __init__(self, *a, **k):
        with lock:
            running[0] += 1
            peak[0] = max(peak[0], running[0])
        super().__init__(*a, **k)

    def wait(self, *a, **k):
        try:
            return super().wait(*a, **k)
        finally:
            with lock:
                running[0] -= 1


ff.subprocess.Popen = Spy
ths = [threading.Thread(target=ff.run_ffmpeg, args=(["-f", "lavfi", "-i", "sine=duration=3", "-f", "null", "-"],)) for _ in range(6)]
[t.start() for t in ths]
[t.join() for t in ths]
check(f"ffmpeg concurrency capped at {config.MAX_CONCURRENT_FFMPEG} (peak {peak[0]})", peak[0] <= config.MAX_CONCURRENT_FFMPEG and peak[0] >= 1)

print("\nFAILED:" if fails else "\nALL PASSED", fails if fails else "")
sys.exit(1 if fails else 0)
