import { useState } from 'react'
import { CheckCircle2, Download, RefreshCw } from 'lucide-react'
import FileUpload from '../components/FileUpload'
import ProcessingStatus from '../components/ProcessingStatus'
import useJobRunner from '../hooks/useJobRunner'
import { downloadUrl } from '../services/api'
import { takePendingFile } from '../services/handoff'
import { formatBytes, formatTime } from '../audio/timeUtils'

const FORMATS = ['mp3', 'wav', 'm4a', 'aac']
const QUALITIES = [['low', 'Low (96 kbps)'], ['medium', 'Medium (128 kbps)'], ['high', 'High (192 kbps)'], ['best', 'Best (320 kbps)']]

export default function AudioConverter() {
  const [initialFile] = useState(() => takePendingFile())
  const [upload, setUpload] = useState(null)
  const [format, setFormat] = useState('mp3')
  const [quality, setQuality] = useState('high')
  const [uploadProgress, setUploadProgress] = useState(null)
  const [result, setResult] = useState(null)
  const job = useJobRunner()

  const convert = async () => {
    setResult(null)
    try {
      const res = await job.run('/api/audio/convert', { file_id: upload.file_id, output_format: format, quality })
      setResult({ fileId: res.file_id, ...res.result })
    } catch { /* shown by ProcessingStatus */ }
  }

  const showStatus = uploadProgress !== null || job.active || job.error

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <header>
        <h1 className="text-3xl font-extrabold sm:text-4xl">Audio <span className="gradient-text">Converter</span></h1>
        <p className="mt-2 text-muted">Convert audio between formats, or extract the audio from an authorized video file.</p>
      </header>

      <FileUpload kind="media" initialFile={initialFile} onProgress={setUploadProgress}
        onUploaded={(r) => { setUpload(r); setResult(null) }}
        onRemoved={() => { setUpload(null); setResult(null); job.reset() }} />

      {upload && (
        <div className="glass space-y-4 p-5">
          <p className="text-sm text-muted">
            {upload.has_video ? 'Video detected – the audio track will be extracted.' : 'Audio file'} · {formatTime(upload.duration)} · {formatBytes(upload.size)}
          </p>
          <div className="flex flex-wrap items-end gap-4">
            <label className="block">
              <span className="label">Output format</span>
              <select className="field !w-32" value={format} onChange={(e) => setFormat(e.target.value)}>
                {FORMATS.map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Quality</span>
              <select className="field !w-48" value={quality} onChange={(e) => setQuality(e.target.value)} disabled={format === 'wav'}>
                {QUALITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <button onClick={convert} disabled={job.active || !upload.has_audio} className="btn-primary ml-auto">
              <RefreshCw className="h-4 w-4" />Convert to {format.toUpperCase()}
            </button>
          </div>
          {!upload.has_audio && <p className="text-sm text-red-400">This file has no audio track to convert.</p>}
          {format === 'wav' && <p className="text-xs text-muted">WAV is uncompressed, so quality does not apply and files are large.</p>}
        </div>
      )}

      {showStatus && <ProcessingStatus uploadProgress={uploadProgress} stage={job.stage} progress={job.progress} message={job.message} error={job.error || ''} />}

      {result && !job.active && (
        <div className="glass border-emerald-500/30 p-5">
          <p className="mb-3 flex items-center gap-2 font-semibold text-emerald-400"><CheckCircle2 className="h-5 w-5" />Conversion complete</p>
          <audio controls src={downloadUrl(result.fileId, true)} />
          <p className="mt-3 text-sm text-muted">{result.filename} · {formatTime(result.duration, true)} · {formatBytes(result.size)}</p>
          <a href={downloadUrl(result.fileId)} download={result.filename} className="btn-primary mt-4"><Download className="h-4 w-4" />Download {result.format.toUpperCase()}</a>
        </div>
      )}
    </div>
  )
}
