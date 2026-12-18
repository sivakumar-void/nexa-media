# NEXA MEDIA

Media processing, audio conversion and a waveform audio trimmer.
React + Vite + Tailwind + Framer Motion + WaveSurfer.js frontend, FastAPI + FFmpeg backend.

## Run it

Requirements: Python 3.10+, Node 18+, **FFmpeg and ffprobe on PATH** (with libx264 and libmp3lame).

```bash
# 1. Backend  (http://127.0.0.1:8000)
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 2. Frontend (http://localhost:5173, proxies /api to the backend)
cd frontend
npm install
npm run dev
```

Check `http://127.0.0.1:8000/api/health` – it reports whether ffmpeg/ffprobe were found.
Production: `npm run build` in `frontend/`; the backend then serves `frontend/dist` itself.

## How it works

| Step | What happens |
|------|--------------|
| Upload | `POST /api/media/upload` streams the file to `uploads/`, checks extension + size, then verifies with ffprobe that it is real media. Upload progress is the browser's real XHR progress. |
| Trim / convert / effects / video | `POST` returns a `job_id`. The UI polls `GET /api/media/status/{job_id}`. Stage and progress come from the backend; progress is parsed from FFmpeg's `-progress` output. Nothing is timer-faked. |
| Trim | `ffmpeg -ss START -t DURATION -i input ... ` re-encodes only the selected region, then optional filters: `afade`, `volume`, `silenceremove`, `atempo`. |
| Preview | Without effects, the waveform plays the selected region instantly. With effects on, `POST /api/audio/preview` renders a real server preview. |
| Download | `GET /api/media/download/{file_id}` serves from `outputs/` only (uploads are never served back). |
| Cleanup | Files expire after `NEXA_FILE_TTL_SECONDS` (default 1 h), purged every 5 min. `DELETE /api/media/cleanup/{file_id}` removes a file immediately. |

### API notes
- `trim`, `preview`, `effects`, `convert` take a JSON body with the `file_id` returned by `/upload`
  (rather than re-sending the file), so one upload can produce many clips ("multiple trimming").
  `trim` body: `file_id, start, end` (seconds), `output_format`, `quality`, `fade_in`, `fade_out`, `volume_db`, `speed`, `remove_silence`.
- All time/effect parameters are validated server-side (start >= 0, end > start, end <= duration, fades fit in the clip, speed 0.5-2.0, volume +-30 dB).

## Video / URL scope (important)

`/api/media/info` and `/process` accept **direct links to media files** or uploaded files. They do **not** scrape YouTube, Instagram, TikTok, etc.,
and never circumvent DRM or access restrictions: known platform hosts are refused, HLS/DASH manifests and web pages are rejected.
URL fetching has SSRF protection: http/https only, no credentials, restricted ports, hostname must resolve to public IPs only, every redirect is re-validated, size cap enforced while streaming.
Set `NEXA_ALLOWED_HOSTS=cdn.example.com,files.example.org` to restrict URL fetching to specific hosts.

## Configuration (environment variables)

`NEXA_MAX_UPLOAD_MB` (200) · `NEXA_MAX_REMOTE_MB` (300) · `NEXA_FILE_TTL_SECONDS` (3600) · `NEXA_RATE_LIMIT` (60 requests) / `NEXA_RATE_WINDOW` (60 s) ·
`NEXA_CORS_ORIGINS` · `NEXA_ALLOWED_HOSTS` · `NEXA_FFMPEG_TIMEOUT` (600 s) · `NEXA_MAX_CONCURRENT_FFMPEG` (3; extra jobs queue)

Job-status polling (`/api/media/status/*`) is exempt from the rate limit; everything else under `/api/` is limited per client IP.

## Tests

From `backend/` (no FastAPI needed, real FFmpeg): `python tests/test_services.py` (formats, effects, validation, SSRF rules),
`python tests/test_audio_accuracy.py` (measured start/end sync, fades, volume, speed, multi-clip, video; needs numpy),
`python tests/test_storage_schemas.py` (schemas, TTL purge, rate limiter, ffmpeg concurrency cap).

## Known limitations
- Accuracy: WAV trims are sample-accurate. MP3/M4A/AAC differ by a few ms (encoder framing); raw `.aac` (ADTS) has no duration header so its reported duration is an estimate.
- The job store, rate limiter and file registry are in-memory/per-process. For multi-worker deployments move them to Redis/a database.
- DNS-rebinding between the SSRF check and the download connection is not fully closed; for hostile environments, pin the resolved IP or use `NEXA_ALLOWED_HOSTS`.
- Very large waveforms decode fully in the browser; files in the hundreds of MB may be slow.

## Docker / production
```bash
cp .env.example .env        # edit as needed
docker compose up --build   # http://localhost:7860, data in the `nexa-data` volume (/data)
```
One container serves the UI and `/api` (same origin, so no CORS config needed). Uploads/outputs live in `/data`
and are auto-purged after `NEXA_FILE_TTL_SECONDS`. On hosts without persistent disks (Render/HF free) `/data` is
ephemeral, which is fine for this app. For a split deploy, build with `--build-arg VITE_API_BASE=https://api...`
and set `NEXA_CORS_ORIGINS` to the frontend origin.
