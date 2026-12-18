"""Audio conversion, trimming, effects and preview – all done with real FFmpeg runs."""
from pathlib import Path
from typing import Optional

from .. import config
from ..utils.security import ValidationFailed
from . import ffmpeg_service as ff

MIN_CLIP_SECONDS = 0.05
DURATION_TOLERANCE = 0.05  # allow the UI's rounded end time to slightly overshoot


def validate_range(start: float, end: float, duration: float) -> "tuple[float, float]":
    if start < 0:
        raise ValidationFailed("Start time cannot be negative.")
    if end <= start:
        raise ValidationFailed("End time must be greater than start time.")
    if duration <= 0:
        raise ValidationFailed("Could not determine the audio duration.")
    if end > duration + DURATION_TOLERANCE:
        raise ValidationFailed(f"End time ({end:.3f}s) exceeds the audio duration ({duration:.3f}s).")
    end = min(end, duration)
    if end - start < MIN_CLIP_SECONDS:
        raise ValidationFailed("The selected segment is too short.")
    return start, end


def build_filters(clip: float, fade_in: float, fade_out: float, volume_db: float,
                  speed: float, remove_silence: bool) -> "tuple[list, float]":
    """Return (ffmpeg audio filters, expected output duration). Each effect is independent."""
    if fade_in + fade_out > clip + 1e-6:
        raise ValidationFailed("Fade in + fade out cannot be longer than the selected segment.")
    f = []
    if remove_silence:
        f.append("silenceremove=start_periods=1:start_threshold=-50dB:"
                 "stop_periods=-1:stop_duration=0.5:stop_threshold=-50dB")
    if fade_in > 0:
        f.append(f"afade=t=in:st=0:d={fade_in:.3f}")
    if fade_out > 0:
        if remove_silence:
            # clip length is unknown after silence removal -> fade the reversed stream in
            f.append(f"areverse,afade=t=in:st=0:d={fade_out:.3f},areverse")
        else:
            f.append(f"afade=t=out:st={max(0.0, clip - fade_out):.3f}:d={fade_out:.3f}")
    if abs(volume_db) > 1e-9:
        f.append(f"volume={volume_db:.2f}dB")
    if abs(speed - 1.0) > 1e-9:
        f.append(f"atempo={speed:.4f}")
    return f, clip / speed


def process_audio(src: Path, dst: Path, *, fmt: str, quality: str, start: Optional[float] = None,
                  end: Optional[float] = None, fade_in: float = 0, fade_out: float = 0,
                  volume_db: float = 0, speed: float = 1.0, remove_silence: bool = False,
                  max_seconds: Optional[float] = None, on_progress=None) -> dict:
    """Extract [start, end] from src, apply optional effects, encode to fmt, write dst."""
    if fmt not in config.AUDIO_FORMATS:
        raise ValidationFailed("Unsupported output format.")
    info = ff.probe(src)
    if not info["has_audio"]:
        raise ValidationFailed("This file has no audio track.")
    duration = info["duration"]

    s = 0.0 if start is None else start
    e = duration if end is None else end
    s, e = validate_range(s, e, duration)
    if max_seconds is not None:
        e = min(e, s + max_seconds)
    clip = e - s

    filters, expected = build_filters(clip, fade_in, fade_out, volume_db, speed, remove_silence)
    codec_args, _ext, _mime = config.AUDIO_FORMATS[fmt]

    # -ss and -t BEFORE -i: they select the input segment [start, end] (accurate when re-encoding),
    # so speed/silence filters operate only on the selected region.
    args = ["-ss", f"{s:.3f}", "-t", f"{clip:.3f}", "-i", str(src),
            "-vn", "-map", "0:a:0", "-map_metadata", "-1"]
    if filters:
        args += ["-af", ",".join(filters)]
    args += codec_args
    if fmt != "wav":
        args += ["-b:a", config.QUALITY_BITRATES[quality]]
    if fmt == "m4a":
        args += ["-movflags", "+faststart"]
    args.append(str(dst))

    ff.run_ffmpeg(args, expected_duration=expected, on_progress=on_progress)

    out = ff.probe(dst)
    return {
        "original_duration": round(duration, 3),
        "start": round(s, 3),
        "end": round(e, 3),
        "duration": round(out["duration"], 3),
        "size": dst.stat().st_size,
        "format": fmt,
    }
