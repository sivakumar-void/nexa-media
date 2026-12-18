"""Thin, safe wrappers around ffprobe / ffmpeg. Arguments are always passed as a list (never a
shell string), so user input cannot inject shell commands."""
import json
import logging
import re
import subprocess
import threading
from pathlib import Path
from typing import Callable, Optional

from .. import config

log = logging.getLogger("nexa.ffmpeg")


class MediaError(RuntimeError):
    """The media file could not be read or processed (not the caller's fault in the HTTP sense)."""


def probe(path: Path) -> dict:
    cmd = ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    except FileNotFoundError:
        raise MediaError("FFprobe is not installed on the server.")
    except subprocess.TimeoutExpired:
        raise MediaError("Reading the media file timed out.")
    if res.returncode != 0:
        raise MediaError("This file could not be read as audio or video. It may be corrupted or unsupported.")
    try:
        data = json.loads(res.stdout or "{}")
    except ValueError:
        raise MediaError("Could not parse media information.")

    streams = data.get("streams", [])
    fmt = data.get("format", {})
    audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
    video = next((s for s in streams
                  if s.get("codec_type") == "video"
                  and not (s.get("disposition") or {}).get("attached_pic")), None)

    def _f(v) -> Optional[float]:
        try:
            return float(v)
        except (TypeError, ValueError):
            return None

    duration = _f(fmt.get("duration")) or _f((audio or {}).get("duration")) or _f((video or {}).get("duration"))
    tags = {k.lower(): v for k, v in (fmt.get("tags") or {}).items()}
    return {
        "duration": duration or 0.0,
        "container": (fmt.get("format_name") or "").split(",")[0],
        "size": int(_f(fmt.get("size")) or 0),
        "bitrate": int(_f(fmt.get("bit_rate")) or 0),
        "has_audio": audio is not None,
        "has_video": video is not None,
        "audio_codec": (audio or {}).get("codec_name"),
        "sample_rate": int(_f((audio or {}).get("sample_rate")) or 0),
        "channels": (audio or {}).get("channels"),
        "video_codec": (video or {}).get("codec_name"),
        "width": (video or {}).get("width"),
        "height": (video or {}).get("height"),
        "title": tags.get("title"),
    }


ProgressCb = Callable[[float], None]

# Caps simultaneous ffmpeg processes so a burst of requests cannot exhaust CPU/RAM; extras wait.
_slots = threading.BoundedSemaphore(config.MAX_CONCURRENT_FFMPEG)


def run_ffmpeg(args: "list[str]", expected_duration: float = 0.0,
               on_progress: Optional[ProgressCb] = None) -> None:
    with _slots:
        _run_ffmpeg(args, expected_duration, on_progress)


def _run_ffmpeg(args: "list[str]", expected_duration: float = 0.0,
                on_progress: Optional[ProgressCb] = None) -> None:
    """Run ffmpeg and report REAL progress parsed from `-progress pipe:1`.

    expected_duration is the length (seconds) of the output we expect; progress is
    out_time / expected_duration, capped at 0.99 until the process actually exits.
    """
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-loglevel", "error",
           "-progress", "pipe:1", "-nostats", *args]
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    except FileNotFoundError:
        raise MediaError("FFmpeg is not installed on the server.")

    err_lines: "list[str]" = []

    def _drain():
        for line in proc.stderr:  # type: ignore[union-attr]
            err_lines.append(line.rstrip())
            del err_lines[:-20]

    t = threading.Thread(target=_drain, daemon=True)
    t.start()
    timer = threading.Timer(config.FFMPEG_TIMEOUT_SECONDS, proc.kill)
    timer.start()
    try:
        for line in proc.stdout:  # type: ignore[union-attr]
            key, _, val = line.strip().partition("=")
            if key in ("out_time_us", "out_time_ms") and on_progress and expected_duration > 0:
                try:
                    secs = int(val) / 1_000_000
                except ValueError:
                    continue
                if secs >= 0:
                    on_progress(min(0.99, secs / expected_duration))
        proc.wait()
    finally:
        timer.cancel()
        t.join(timeout=2)
    if proc.returncode != 0:
        tail = " ".join(err_lines[-3:])
        tail = re.sub(r"(/[\w .@%+=-]+)+/", "", tail)  # don't leak server paths
        log.error("ffmpeg failed (%s): %s", proc.returncode, tail)
        if proc.returncode in (-9, 137):
            raise MediaError("Processing took too long and was stopped.")
        raise MediaError(f"FFmpeg could not process this file. {tail}".strip())
    if on_progress:
        on_progress(1.0)
