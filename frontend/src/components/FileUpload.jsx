import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, FileAudio, FileVideo, Loader2, Trash2, UploadCloud } from 'lucide-react'
import { uploadFile, cleanup } from '../services/api'
import { formatBytes } from '../audio/timeUtils'

const AUDIO = ['mp3', 'wav', 'm4a', 'aac']
const VIDEO = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']

/**
 * Reusable upload component: drag & drop, browse, validation, REAL upload progress,
 * file size, preview and remove.
 *  props: kind = 'audio' | 'media'   maxMB   initialFile   onUploaded(result, file)   onRemoved()
 *         onProgress(0..1 | null)    (lets a parent show the "Uploading" stage)
 */
export default function FileUpload({ kind = 'audio', maxMB = 200, initialFile = null, onUploaded, onRemoved, onProgress }) {
  const allowed = kind === 'audio' ? AUDIO : [...AUDIO, ...VIDEO]
  const [file, setFile] = useState(null)
  const [result, setResult] = useState(null)
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)
  const input = useRef(null)
  const consumed = useRef(null)

  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl])

  const validate = (f) => {
    const ext = f.name.split('.').pop().toLowerCase()
    if (!allowed.includes(ext)) return `Unsupported format ".${ext}". Allowed: ${allowed.map((a) => a.toUpperCase()).join(', ')}.`
    if (f.size > maxMB * 1024 * 1024) return `File is too large (${formatBytes(f.size)}). Maximum is ${maxMB} MB.`
    if (f.size === 0) return 'This file is empty.'
    return ''
  }

  const handle = useCallback(async (f) => {
    setError('')
    const problem = validate(f)
    if (problem) { setError(problem); return }
    setFile(f); setResult(null); setProgress(0); setBusy(true)
    setPreviewUrl(URL.createObjectURL(f))
    onProgress?.(0)
    try {
      const res = await uploadFile(f, (p) => { setProgress(p); onProgress?.(p) })
      setResult(res)
      onUploaded?.(res, f)
    } catch (e) {
      setError(e.message); setFile(null); setPreviewUrl(null)
    } finally {
      setBusy(false); onProgress?.(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, maxMB])

  useEffect(() => {
    if (initialFile && consumed.current !== initialFile) { consumed.current = initialFile; handle(initialFile) }
  }, [initialFile, handle])

  const remove = () => {
    if (result?.file_id) cleanup(result.file_id)
    setFile(null); setResult(null); setError(''); setPreviewUrl(null); setProgress(0)
    if (input.current) input.current.value = ''
    onRemoved?.()
  }

  if (file) {
    const isVideo = VIDEO.includes(file.name.split('.').pop().toLowerCase())
    const Icon = isVideo ? FileVideo : FileAudio
    return (
      <div className="glass p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary"><Icon className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{file.name}</p>
            <p className="text-xs text-muted">{formatBytes(file.size)}{result && ` · ${result.format.toUpperCase()}`}</p>
          </div>
          {busy ? <Loader2 className="h-5 w-5 animate-spin text-secondary" /> : (
            <button onClick={remove} className="btn-ghost !p-2.5" aria-label="Remove file"><Trash2 className="h-4 w-4" /></button>
          )}
        </div>
        {busy && (
          <div className="mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-nexa-gradient transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted">Uploading… {Math.round(progress * 100)}%</p>
          </div>
        )}
        {previewUrl && !busy && !isVideo && <audio className="mt-3" controls src={previewUrl} />}
        {previewUrl && !busy && isVideo && <video className="mt-3 max-h-56 w-full rounded-xl" controls src={previewUrl} />}
      </div>
    )
  }

  return (
    <div>
      <div
        role="button" tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; f && handle(f) }}
        className={`glass flex cursor-pointer flex-col items-center justify-center gap-2 border-dashed px-6 py-10 text-center transition ${drag ? 'border-primary bg-primary/10' : 'hover:border-primary/60'}`}>
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-nexa-gradient shadow-glow"><UploadCloud className="h-6 w-6 text-white" /></span>
        <p className="text-sm font-semibold">Drag & drop your {kind === 'audio' ? 'audio' : 'media'} file here, or <span className="gradient-text">browse</span></p>
        <p className="text-xs text-muted">{allowed.map((a) => a.toUpperCase()).join(' · ')} · up to {maxMB} MB</p>
        <input ref={input} type="file" hidden accept={allowed.map((a) => `.${a}`).join(',')}
          onChange={(e) => { const f = e.target.files?.[0]; f && handle(f) }} />
      </div>
      {error && <p className="mt-2 flex items-start gap-2 text-sm text-red-400"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
    </div>
  )
}
