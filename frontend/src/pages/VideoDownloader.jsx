import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Clipboard, Download, Link2, ShieldCheck, X } from 'lucide-react'
import FileUpload from '../components/FileUpload'
import ProcessingStatus from '../components/ProcessingStatus'
import useJobRunner from '../hooks/useJobRunner'
import { downloadUrl, postJson } from '../services/api'
import { takePendingFile, takePendingUrl } from '../services/handoff'
import { formatBytes, formatTime } from '../audio/timeUtils'

export default function VideoDownloader() {
  const [initialFile] = useState(() => takePendingFile())
  const [url, setUrl] = useState(() => takePendingUrl())
  const [info, setInfo] = useState(null)
  const [resolution, setResolution] = useState(720)
  const [loadingInfo, setLoadingInfo] = useState(false)
  const [error, setError] = useState('')
  const [uploadProgress, setUploadProgress] = useState(null)
  const [result, setResult] = useState(null)
  const job = useJobRunner()
  const autoRan = useRef(false)

  const loadInfo = async (body) => {
    setError(''); setInfo(null); setResult(null); setLoadingInfo(true)
    try {
      if (body.url) await postJson('/api/media/validate', { url: body.url })
      const data = await postJson('/api/media/info', body)
      if (!data.has_video) throw new Error('This file has no video track. Use the Audio Converter for audio files.')
      setInfo(data)
      setResolution(data.resolutions.includes(720) ? 720 : data.resolutions.at(-1))
    } catch (e) { setError(e.message) } finally { setLoadingInfo(false) }
  }

  useEffect(() => {
    if (url && !autoRan.current) { autoRan.current = true; loadInfo({ url }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const paste = async () => {
    try { setUrl((await navigator.clipboard.readText()).trim()) } catch { setError('Clipboard access was blocked. Paste with Ctrl+V instead.') }
  }

  const process = async () => {
    setResult(null)
    try {
      const res = await job.run('/api/media/process', { file_id: info.source_id, resolution, output: 'mp4' })
      setResult({ fileId: res.file_id, ...res.result })
    } catch { /* shown by ProcessingStatus */ }
  }

  const showStatus = uploadProgress !== null || job.active || job.error

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <header>
        <h1 className="text-3xl font-extrabold sm:text-4xl">Video <span className="gradient-text">Downloader</span></h1>
        <p className="mt-2 text-muted">Process authorized media from a direct file link, or upload your own video.</p>
      </header>

      <div className="glass flex items-start gap-3 p-4 text-sm text-muted">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-secondary" />
        <p>Only direct links to media files you are authorized to use are supported. Streaming/social platform pages and DRM-protected content are refused, and access restrictions are never bypassed.</p>
      </div>

      <form className="glass space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); url.trim() && loadInfo({ url: url.trim() }) }}>
        <label className="label" htmlFor="media-url">Media URL</label>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Link2 className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input id="media-url" className="field !pl-10" placeholder="https://example.com/video.mp4" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          <button type="button" onClick={paste} className="btn-ghost"><Clipboard className="h-4 w-4" />Paste</button>
          <button type="button" onClick={() => { setUrl(''); setInfo(null); setError(''); setResult(null) }} className="btn-ghost"><X className="h-4 w-4" />Clear</button>
          <button type="submit" disabled={loadingInfo || !url.trim()} className="btn-primary">{loadingInfo ? 'Checking…' : 'Process'}</button>
        </div>
      </form>

      <div>
        <p className="mb-2 text-sm text-muted">…or upload a video from your device</p>
        <FileUpload kind="media" initialFile={initialFile} onProgress={setUploadProgress}
          onUploaded={(r) => loadInfo({ file_id: r.file_id })}
          onRemoved={() => { setInfo(null); setResult(null); job.reset() }} />
      </div>

      {error && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {loadingInfo && <p className="text-sm text-muted">Fetching and reading the media file…</p>}

      {info && (
        <div className="glass overflow-hidden">
          <div className="grid gap-0 sm:grid-cols-[240px_1fr]">
            <div className="bg-black/30">
              {info.thumbnail_id
                ? <img src={downloadUrl(info.thumbnail_id, true)} alt="Video thumbnail" className="h-full w-full object-cover" />
                : <div className="grid h-40 place-items-center text-sm text-muted">No thumbnail</div>}
            </div>
            <div className="space-y-4 p-5">
              <div>
                <h2 className="line-clamp-2 text-lg font-bold">{info.title}</h2>
                <p className="text-sm text-muted">{formatTime(info.duration)} · {info.width}×{info.height} · {info.container?.toUpperCase()} · {formatBytes(info.size)}</p>
              </div>
              <div className="flex flex-wrap items-end gap-4">
                <label className="block">
                  <span className="label">Resolution</span>
                  <select className="field !w-40" value={resolution} onChange={(e) => setResolution(+e.target.value)}>
                    {info.resolutions.map((r) => <option key={r} value={r}>{r}p</option>)}
                  </select>
                </label>
                <div><span className="label">Format</span><p className="py-2.5 text-sm font-semibold">MP4 (H.264 + AAC)</p></div>
                <div><span className="label">Estimated size</span><p className="py-2.5 text-sm font-semibold">≈ {formatBytes(info.estimated_sizes[String(resolution)])}</p></div>
              </div>
              <button onClick={process} disabled={job.active} className="btn-primary">Convert to MP4</button>
            </div>
          </div>
        </div>
      )}

      {showStatus && <ProcessingStatus uploadProgress={uploadProgress} stage={job.stage} progress={job.progress} message={job.message} error={job.error || ''} />}

      {result && !job.active && (
        <div className="glass border-emerald-500/30 p-5">
          <p className="mb-3 flex items-center gap-2 font-semibold text-emerald-400"><CheckCircle2 className="h-5 w-5" />Your video is ready</p>
          <video controls className="max-h-72 w-full rounded-xl" src={downloadUrl(result.fileId, true)} />
          <p className="mt-3 text-sm text-muted">{result.filename} · {result.width}×{result.height} · {formatTime(result.duration)} · {formatBytes(result.size)}</p>
          <a href={downloadUrl(result.fileId)} download={result.filename} className="btn-primary mt-4"><Download className="h-4 w-4" />Download MP4</a>
        </div>
      )}
    </div>
  )
}
