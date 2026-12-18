import { useRef, useState } from 'react'
import { Download, Music2, RotateCcw, Scissors, Trash2, CheckCircle2, Repeat } from 'lucide-react'
import FileUpload from '../components/FileUpload'
import ProcessingStatus from '../components/ProcessingStatus'
import WaveformEditor from '../audio/WaveformEditor'
import TimeInput from '../audio/TimeInput'
import EffectsPanel, { DEFAULT_EFFECTS, anyEffectOn, effectsPayload } from '../audio/EffectsPanel'
import { formatBytes, formatTime, validateRange } from '../audio/timeUtils'
import useJobRunner from '../hooks/useJobRunner'
import { cleanup, downloadUrl, postJson } from '../services/api'
import { takePendingFile } from '../services/handoff'

const FORMATS = ['mp3', 'wav', 'm4a']
const QUALITIES = [['low', 'Low (96k)'], ['medium', 'Medium (128k)'], ['high', 'High (192k)'], ['best', 'Best (320k)']]

export default function AudioTrimmer() {
  const [initialFile] = useState(() => takePendingFile())
  const [upload, setUpload] = useState(null)     // backend upload result
  const [file, setFile] = useState(null)         // local File for the waveform
  const [duration, setDuration] = useState(0)
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(0)
  const [fx, setFx] = useState(DEFAULT_EFFECTS)
  const [format, setFormat] = useState('mp3')
  const [quality, setQuality] = useState('high')
  const [clips, setClips] = useState([])         // every trim made from this file
  const [uploadProgress, setUploadProgress] = useState(null)
  const [formError, setFormError] = useState('')
  const [previewUrl, setPreviewUrl] = useState(null)
  const [previewBusy, setPreviewBusy] = useState(false)
  const editor = useRef(null)
  const job = useJobRunner()

  const rangeError = duration ? validateRange(start, end, duration) : null

  const body = (fmt = format) => ({
    file_id: upload.file_id, start, end, output_format: fmt, quality, ...effectsPayload(fx),
  })

  const onReady = (d) => { setDuration(d); setStart(0); setEnd(Math.round(d * 1000) / 1000) }
  const onRegion = (s, e) => { setStart(s); setEnd(e) }

  const reset = () => {
    setStart(0); setEnd(duration); setFx(DEFAULT_EFFECTS); setFormError(''); setPreviewUrl(null); job.reset()
    editor.current?.pause()
  }

  const fullReset = () => {
    clips.forEach((c) => cleanup(c.fileId))
    setUpload(null); setFile(null); setDuration(0); setStart(0); setEnd(0); setFx(DEFAULT_EFFECTS)
    setClips([]); setFormError(''); setPreviewUrl(null); job.reset()
  }

  const trim = async (fmt = format, params = null, replaceId = null) => {
    setFormError('')
    const payload = params ? { ...params, output_format: fmt } : body(fmt)
    const err = validateRange(payload.start, payload.end, duration)
    if (err) { setFormError(err); return }
    try {
      const res = await job.run('/api/audio/trim', payload)
      const r = res.result
      const clip = { fileId: res.file_id, params: payload, ...r }
      if (replaceId) { cleanup(replaceId); setClips((c) => c.map((x) => (x.fileId === replaceId ? clip : x))) }
      else setClips((c) => [...c, clip])
    } catch { /* job.error already shown */ }
  }

  const preview = async () => {
    setFormError('')
    const err = validateRange(start, end, duration)
    if (err) { setFormError(err); return }
    setPreviewUrl(null)
    if (!anyEffectOn(fx)) { editor.current?.playSegment(); return }   // instant: plain segment
    setPreviewBusy(true)                                                // effects: real server render
    try {
      const r = await postJson('/api/audio/preview', body('mp3'))
      setPreviewUrl(downloadUrl(r.file_id, true))
    } catch (e) { setFormError(e.message) } finally { setPreviewBusy(false) }
  }

  const removeClip = (c) => { cleanup(c.fileId); setClips((all) => all.filter((x) => x.fileId !== c.fileId)) }

  const latest = clips.at(-1)
  const older = clips.slice(0, -1)
  const showStatus = uploadProgress !== null || job.active || job.error

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <header>
        <h1 className="text-3xl font-extrabold sm:text-4xl">Audio <span className="gradient-text">Trimmer</span></h1>
        <p className="mt-2 text-muted">Upload audio, drag the handles on the waveform or type exact times, then trim with FFmpeg.</p>
      </header>

      <FileUpload kind="audio" initialFile={initialFile}
        onProgress={setUploadProgress}
        onUploaded={(res, f) => { if (!res.has_audio) { setFormError('This file has no audio track.'); return } setUpload(res); setFile(f) }}
        onRemoved={fullReset} />
      {!upload && formError && <p className="text-sm text-red-400">{formError}</p>}

      {upload && file && (
        <>
          <div className="glass grid gap-3 p-4 text-sm sm:grid-cols-4">
            <Info label="File" value={upload.filename} />
            <Info label="Size" value={formatBytes(upload.size)} />
            <Info label="Duration" value={formatTime(upload.duration, true)} />
            <Info label="Format" value={`${upload.format.toUpperCase()}${upload.audio_codec ? ` · ${upload.audio_codec}` : ''}`} />
          </div>

          <WaveformEditor ref={editor} file={file} start={start} end={end}
            onReady={onReady} onRegionChange={onRegion} onPreview={preview} />

          {previewBusy && <p className="text-sm text-muted">Rendering preview with your effects…</p>}
          {previewUrl && (
            <div className="glass p-4">
              <p className="mb-2 text-sm font-semibold">Preview (with effects)</p>
              <audio controls autoPlay src={previewUrl} />
            </div>
          )}

          <div className="glass p-5">
            <div className="grid gap-6 md:grid-cols-[1fr_1fr_auto]">
              <TimeInput label="Start time" value={start} onChange={setStart} error={!!rangeError} />
              <TimeInput label="End time" value={end} onChange={setEnd} error={!!rangeError} />
              <div className="min-w-[130px]">
                <span className="label">Selected duration</span>
                <p className="text-2xl font-extrabold tabular-nums">{rangeError ? '--:--' : formatTime(end - start, true)}</p>
                <p className="text-xs text-muted">of {formatTime(duration)}</p>
              </div>
            </div>
            {(rangeError || formError) && <p className="mt-3 text-sm text-red-400">{rangeError || formError}</p>}
          </div>

          <EffectsPanel value={fx} onChange={setFx} />

          <div className="glass flex flex-wrap items-end gap-4 p-5">
            <label className="block">
              <span className="label">Output format</span>
              <select className="field !w-32" value={format} onChange={(e) => setFormat(e.target.value)}>
                {FORMATS.map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Quality</span>
              <select className="field !w-44" value={quality} onChange={(e) => setQuality(e.target.value)} disabled={format === 'wav'}>
                {QUALITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <button onClick={reset} className="btn-ghost"><RotateCcw className="h-4 w-4" />Reset</button>
            <button onClick={() => trim()} disabled={job.active || !!rangeError}
              className="btn-primary ml-auto !px-8 !py-3.5 text-base tracking-wider">
              <Scissors className="h-5 w-5" />TRIM AUDIO
            </button>
          </div>
        </>
      )}

      {showStatus && (
        <ProcessingStatus uploadProgress={uploadProgress} stage={job.stage} progress={job.progress}
          message={job.message} error={job.error || ''} />
      )}

      {latest && !job.active && (
        <div className="glass border-emerald-500/30 p-5">
          <p className="mb-3 flex items-center gap-2 font-semibold text-emerald-400"><CheckCircle2 className="h-5 w-5" />Audio trimmed successfully</p>
          <audio controls src={downloadUrl(latest.fileId, true)} />
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
            <Info label="Original duration" value={formatTime(latest.original_duration, true)} />
            <Info label="Trimmed duration" value={formatTime(latest.duration, true)} />
            <Info label="Output size" value={formatBytes(latest.size)} />
            <Info label="Range" value={`${formatTime(latest.start, true)} → ${formatTime(latest.end, true)}`} />
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="label">Export as</span>
              <select className="field !w-32" value={latest.format}
                onChange={(e) => trim(e.target.value, latest.params, latest.fileId)}>
                {FORMATS.map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
              </select>
            </label>
            <a href={downloadUrl(latest.fileId)} download={latest.filename} className="btn-primary"><Download className="h-4 w-4" />Download Trimmed Audio</a>
            <button onClick={() => { job.reset(); document.querySelector('h1')?.scrollIntoView({ behavior: 'smooth' }) }} className="btn-ghost"><Repeat className="h-4 w-4" />Trim Again</button>
            <button onClick={reset} className="btn-ghost"><RotateCcw className="h-4 w-4" />Reset</button>
          </div>
          <p className="mt-3 text-xs text-muted">Changing "Export as" re-runs FFmpeg for the same selection. MP3/M4A/AAC durations can differ from the request by a few milliseconds due to encoder framing; WAV is exact.</p>
        </div>
      )}

      {older.length > 0 && (
        <div className="glass p-5">
          <h3 className="mb-3 text-base font-bold">Earlier clips from this file</h3>
          <ul className="space-y-3">
            {older.map((c) => (
              <li key={c.fileId} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
                <Music2 className="h-4 w-4 text-primary" />
                <span className="min-w-0 flex-1 truncate text-sm">{c.filename}</span>
                <span className="text-xs text-muted">{formatTime(c.duration, true)} · {formatBytes(c.size)}</span>
                <audio controls className="!w-56" src={downloadUrl(c.fileId, true)} />
                <a href={downloadUrl(c.fileId)} download={c.filename} className="btn-ghost !px-3"><Download className="h-4 w-4" /></a>
                <button onClick={() => removeClip(c)} className="btn-ghost !px-3" aria-label="Delete clip"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Info({ label, value }) {
  return (
    <div className="min-w-0">
      <span className="label !mb-0.5">{label}</span>
      <p className="truncate font-semibold">{value}</p>
    </div>
  )
}
