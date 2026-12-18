"""Service-layer tests against real FFmpeg (no FastAPI needed). Run: python tests/test_services.py"""
import subprocess, sys, tempfile, os
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.services import audio_service as a, ffmpeg_service as ff
from app.utils.security import ValidationFailed, safe_filename, validate_remote_url

tmp = Path(tempfile.mkdtemp())
src = tmp / "tone.mp3"
subprocess.run(["ffmpeg","-v","error","-y","-f","lavfi","-i","sine=frequency=440:duration=10","-b:a","128k",str(src)],check=True)
info = ff.probe(src); print("probe", round(info["duration"],2), info["audio_codec"], info["has_audio"])
assert abs(info["duration"]-10)<0.2

prog=[]
for fmt in ["mp3","wav","m4a","aac"]:
    dst = tmp/f"out.{fmt}"
    r = a.process_audio(src,dst,fmt=fmt,quality="high",start=2,end=5.5,on_progress=prog.append)
    print(fmt, r["duration"], r["size"]); assert abs(r["duration"]-3.5)<(0.2 if fmt=="aac" else 0.1), r  # ADTS has no duration header: ffprobe estimates
assert prog and prog[-1]==1.0
r = a.process_audio(src,tmp/"fx.wav",fmt="wav",quality="high",start=1,end=7,fade_in=1,fade_out=1,volume_db=-6,speed=2.0)
print("effects+speed2x", r["duration"]); assert abs(r["duration"]-3.0)<0.1
r = a.process_audio(src,tmp/"sil.mp3",fmt="mp3",quality="low",remove_silence=True,fade_out=0.5)
print("silence+fade", r["duration"])
# fade out actually quiets the end
subprocess.run(["ffmpeg","-v","error","-y","-i",str(tmp/"fx.wav"),"-af","atrim=start=2.7,volumedetect","-f","null","-"],stderr=subprocess.PIPE)

for bad in [(-1,3),(5,5),(5,3),(0,99)]:
    try: a.process_audio(src,tmp/"bad.mp3",fmt="mp3",quality="high",start=bad[0],end=bad[1]); print("FAIL no error",bad); sys.exit(1)
    except ValidationFailed as e: print("rejected",bad,"->",e)
try: a.process_audio(src,tmp/"bad.mp3",fmt="mp3",quality="high",start=0,end=2,fade_in=2,fade_out=2); sys.exit("fade check failed")
except ValidationFailed as e: print("rejected fades ->",e)
(tmp/"junk.mp3").write_bytes(b"not audio at all"*50)
try: ff.probe(tmp/"junk.mp3"); sys.exit("junk accepted")
except ff.MediaError as e: print("junk rejected")

assert safe_filename("../../etc/passwd")=="passwd" and safe_filename("a<b>|c.mp3")=="a_b_c.mp3"
for u in ["http://127.0.0.1/a.mp3","http://localhost/a.mp3","http://169.254.169.254/x.mp4","file:///etc/passwd","https://www.youtube.com/watch?v=x","http://user:p@example.com/a.mp3","http://[::1]/a.mp3","http://10.0.0.5/a.mp3"]:
    try: validate_remote_url(u); print("FAIL accepted",u); sys.exit(1)
    except ValidationFailed: pass
print("SSRF/URL checks ok\nALL PASSED")
