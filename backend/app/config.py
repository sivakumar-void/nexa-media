"""Central configuration. Override via environment variables."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = Path(os.getenv("NEXA_UPLOAD_DIR", BASE_DIR / "uploads"))
OUTPUT_DIR = Path(os.getenv("NEXA_OUTPUT_DIR", BASE_DIR / "outputs"))

MAX_UPLOAD_MB = int(os.getenv("NEXA_MAX_UPLOAD_MB", "200"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
MAX_REMOTE_MB = int(os.getenv("NEXA_MAX_REMOTE_MB", "300"))
MAX_REMOTE_BYTES = MAX_REMOTE_MB * 1024 * 1024

FILE_TTL_SECONDS = int(os.getenv("NEXA_FILE_TTL_SECONDS", str(60 * 60)))  # 1 hour
CLEANUP_INTERVAL_SECONDS = int(os.getenv("NEXA_CLEANUP_INTERVAL", "300"))
FFMPEG_TIMEOUT_SECONDS = int(os.getenv("NEXA_FFMPEG_TIMEOUT", "600"))
MAX_CONCURRENT_FFMPEG = max(1, int(os.getenv("NEXA_MAX_CONCURRENT_FFMPEG", "3")))  # extra jobs queue

RATE_LIMIT_REQUESTS = int(os.getenv("NEXA_RATE_LIMIT", "60"))
RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("NEXA_RATE_WINDOW", "60"))

CORS_ORIGINS = [
    o.strip()
    for o in os.getenv("NEXA_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
]

AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".aac"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"}
ALLOWED_UPLOAD_EXTENSIONS = AUDIO_EXTENSIONS | VIDEO_EXTENSIONS

# Hosts allowed for URL processing. Empty set = any public host (SSRF rules still apply).
# Set NEXA_ALLOWED_HOSTS="cdn.example.com,media.example.org" to lock it down.
ALLOWED_REMOTE_HOSTS = {
    h.strip().lower() for h in os.getenv("NEXA_ALLOWED_HOSTS", "").split(",") if h.strip()
}

# Platforms whose pages are NOT direct media files. We never scrape or bypass them.
BLOCKED_PLATFORM_HOSTS = {
    "youtube.com", "youtu.be", "netflix.com", "primevideo.com", "disneyplus.com",
    "hulu.com", "spotify.com", "music.apple.com", "tv.apple.com", "hbomax.com",
    "max.com", "instagram.com", "tiktok.com", "facebook.com", "twitter.com", "x.com",
}

# output format -> (ffmpeg codec args, file extension, mime)
AUDIO_FORMATS = {
    "mp3": (["-c:a", "libmp3lame"], "mp3", "audio/mpeg"),
    "wav": (["-c:a", "pcm_s16le"], "wav", "audio/wav"),
    "m4a": (["-c:a", "aac"], "m4a", "audio/mp4"),
    "aac": (["-c:a", "aac", "-f", "adts"], "aac", "audio/aac"),
}

# quality label -> bitrate
QUALITY_BITRATES = {"low": "96k", "medium": "128k", "high": "192k", "best": "320k"}

VIDEO_RESOLUTIONS = {360, 480, 720, 1080}

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
