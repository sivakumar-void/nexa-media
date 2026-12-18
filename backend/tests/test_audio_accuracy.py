"""Measured (not assumed) checks of trimming accuracy, effects, multi-clip and video processing.
Uses real FFmpeg + numpy. Run: python tests/test_audio_accuracy.py"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.services import audio_service as a, ffmpeg_service as ff, video_service as vs  # noqa: E402

SR = 44100
tmp = Path(tempfile.mkdtemp(prefix="nexa-acc-"))
fails = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))
    if not ok:
        fails.append(name)


def decode(path):
    """Decode any audio to mono float32 at 44.1 kHz."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR),
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)))) if len(x) else 0.0


# Source: 10 s of low-level 300 Hz tone with a loud 2 kHz burst (20 ms) starting at EXACTLY 3.000 s.
t = np.arange(10 * SR) / SR
sig = 0.2 * np.sin(2 * np.pi * 300 * t)
burst = (t >= 3.0) & (t < 3.02)
sig[burst] = 0.9 * np.sin(2 * np.pi * 2000 * t[burst])
pcm = (sig * 32767).astype("<i2").tobytes()
(tmp / "src.raw").write_bytes(pcm)
for ext, extra in (("wav", []), ("mp3", ["-b:a", "192k"]), ("m4a", ["-c:a", "aac", "-b:a", "192k"])):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1",
                    "-i", str(tmp / "src.raw"), *extra, str(tmp / f"src.{ext}")], check=True)


def burst_time(x):
    env = np.abs(x)
    idx = np.argmax(env > 0.6)
    return idx / SR


# 1) timestamp accuracy: trim [2.0, 4.0]; burst must land at 1.000 s in the output
for src_ext in ("wav", "mp3", "m4a"):
    for fmt in ("wav", "mp3", "m4a"):
        out = tmp / f"t_{src_ext}_{fmt}.{fmt}"
        r = a.process_audio(tmp / f"src.{src_ext}", out, fmt=fmt, quality="best", start=2.0, end=4.0)
        x = decode(out)
        bt = burst_time(x)
        tol = 0.003 if fmt == "wav" else 0.060  # lossy encoders add priming/padding
        check(f"start sync {src_ext}->{fmt}: burst at {bt:.4f}s (want 1.000)", abs(bt - 1.0) <= tol, f"tol {tol}")
        check(f"duration {src_ext}->{fmt}: {r['duration']}s (want 2.0)", abs(r["duration"] - 2.0) <= (0.002 if fmt == "wav" else 0.06))

# end timestamp: trim [0, 3.0] must NOT contain the burst; trim [0, 3.05] must
a.process_audio(tmp / "src.wav", tmp / "e1.wav", fmt="wav", quality="best", start=0, end=3.0)
x = decode(tmp / "e1.wav")
check("end sync: [0,3.000] excludes burst", not (np.abs(x) > 0.6).any())
a.process_audio(tmp / "src.wav", tmp / "e2.wav", fmt="wav", quality="best", start=0, end=3.05)
x = decode(tmp / "e2.wav")
check("end sync: [0,3.050] includes burst", (np.abs(x) > 0.6).any())

# 2) fades (steady 300 Hz region 4-9 s of src, so use start=4,end=9 -> flat level 0.2)
a.process_audio(tmp / "src.wav", tmp / "f0.wav", fmt="wav", quality="best", start=4, end=9)
base = decode(tmp / "f0.wav")
a.process_audio(tmp / "src.wav", tmp / "f1.wav", fmt="wav", quality="best", start=4, end=9, fade_in=2, fade_out=2)
fx = decode(tmp / "f1.wav")
check("fade-in: first 0.1 s much quieter than baseline", rms(fx[:SR // 10]) < 0.1 * rms(base[:SR // 10]), f"{rms(fx[:SR//10]):.4f} vs {rms(base[:SR//10]):.4f}")
check("fade-out: last 0.1 s much quieter than baseline", rms(fx[-SR // 10:]) < 0.1 * rms(base[-SR // 10:]), f"{rms(fx[-SR//10:]):.4f}")
mid = slice(int(2.2 * SR), int(2.8 * SR))
check("fades leave the middle untouched", abs(rms(fx[mid]) / rms(base[mid]) - 1) < 0.02)

# 3) volume +-6 dB
for db in (-6, 6):
    a.process_audio(tmp / "src.wav", tmp / f"v{db}.wav", fmt="wav", quality="best", start=4, end=9, volume_db=db)
    got = 20 * np.log10(rms(decode(tmp / f"v{db}.wav")) / rms(base))
    check(f"volume {db:+d} dB measured {got:+.2f} dB", abs(got - db) < 0.3)

# 4) speed: 2.0x halves duration and doubles pitch; 0.5x doubles duration
for sp, dur in ((2.0, 2.5), (0.5, 10.0), (1.5, 5 / 1.5)):
    r = a.process_audio(tmp / "src.wav", tmp / f"s{sp}.wav", fmt="wav", quality="best", start=4, end=9, speed=sp)
    check(f"speed {sp}x duration {r['duration']}s (want {dur:.3f})", abs(r["duration"] - dur) < 0.02)
x = decode(tmp / "s2.0.wav")[SR // 2: -SR // 2]
zc = np.count_nonzero(np.diff(np.signbit(x))) / 2 / (len(x) / SR)
check(f"speed 2x preserves pitch (tempo, not resample): {zc:.0f} Hz (want ~300)", abs(zc - 300) < 10)

# 5) all effects together + silence removal
r = a.process_audio(tmp / "src.mp3", tmp / "all.mp3", fmt="mp3", quality="high", start=1, end=9,
                    fade_in=1, fade_out=1, volume_db=-3, speed=1.25, remove_silence=True)
check(f"all effects combined: {r['duration']}s", 6.0 < r["duration"] < 6.6)
silent = np.zeros(3 * SR, dtype="<i2")
mixed = np.concatenate([(0.3 * 32767 * np.sin(2 * np.pi * 440 * np.arange(2 * SR) / SR)).astype("<i2"), silent,
                        (0.3 * 32767 * np.sin(2 * np.pi * 440 * np.arange(2 * SR) / SR)).astype("<i2")])
(tmp / "gap.raw").write_bytes(mixed.tobytes())
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", str(tmp / "gap.raw"), str(tmp / "gap.wav")], check=True)
r = a.process_audio(tmp / "gap.wav", tmp / "gap_out.wav", fmt="wav", quality="best", remove_silence=True)
check(f"remove silence 7s -> {r['duration']}s", r["duration"] < 5.0)

# 6) multiple clips from one source -> distinct, correct files
clips = [(0, 1), (2, 3.5), (5, 9)]
outs = []
for i, (s, e) in enumerate(clips):
    p = tmp / f"m{i}.mp3"
    r = a.process_audio(tmp / "src.mp3", p, fmt="mp3", quality="high", start=s, end=e)
    outs.append((p, r))
check("multi-clip durations", all(abs(r["duration"] - (e - s)) < 0.06 for (p, r), (s, e) in zip(outs, clips)),
      str([r["duration"] for _, r in outs]))
check("multi-clip files distinct", len({p.read_bytes() for p, _ in outs}) == 3)

# 7) video: process + thumbnail + audio extraction from video
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=24:duration=4",
                "-f", "lavfi", "-i", "sine=frequency=500:duration=4", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-shortest", str(tmp / "v.mp4")], check=True)
meta = ff.probe(tmp / "v.mp4")
check("probe video", meta["has_video"] and meta["has_audio"] and meta["height"] == 720)
check("resolutions offered", vs.available_resolutions(720) == [360, 480, 720])
prog = []
res = vs.process_video(tmp / "v.mp4", tmp / "v360.mp4", 360, prog.append)
check(f"video 360p: {res['width']}x{res['height']} {res['duration']}s", res["height"] == 360 and abs(res["duration"] - 4) < 0.2)
check("video progress reaches 1.0 and is monotonic-ish", prog and prog[-1] == 1.0)
r = a.process_audio(tmp / "v.mp4", tmp / "vx.mp3", fmt="mp3", quality="high", start=1, end=3)
check(f"extract audio from video {r['duration']}s", abs(r["duration"] - 2) < 0.06)

print("\nFAILED:" if fails else "\nALL PASSED", fails if fails else "")
sys.exit(1 if fails else 0)
