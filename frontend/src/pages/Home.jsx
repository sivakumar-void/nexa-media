import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { AudioWaveform, Clipboard, Link2, RefreshCw, ShieldCheck, UploadCloud, Video, X } from 'lucide-react'
import Features from '../components/Features'
import FAQ from '../components/FAQ'
import { navigate } from '../hooks/useHashRoute'
import { setPendingFile, setPendingUrl } from '../services/handoff'

const AUDIO_EXT = ['mp3', 'wav', 'm4a', 'aac']
const VIDEO_EXT = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']

export default function Home() {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef(null)

  const paste = async () => {
    try { setUrl((await navigator.clipboard.readText()).trim()); setError('') }
    catch { setError('Clipboard access was blocked. Paste with Ctrl+V instead.') }
  }

  const submit = (e) => {
    e.preventDefault()
    if (!url.trim()) { setError('Please enter a media URL or upload a file.'); return }
    setPendingUrl(url.trim()); navigate('video')
  }

  const onFile = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    const ext = f.name.split('.').pop().toLowerCase()
    if (AUDIO_EXT.includes(ext)) { setPendingFile(f); navigate('trimmer') }
    else if (VIDEO_EXT.includes(ext)) { setPendingFile(f); navigate('video') }
    else setError(`Unsupported format ".${ext}". Use ${[...AUDIO_EXT, ...VIDEO_EXT].join(', ')}.`)
  }

  return (
    <>
      <section className="mx-auto max-w-5xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pt-24">
        <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
          className="text-4xl font-extrabold leading-tight sm:text-6xl">
          Your Media. Your Tools. <span className="gradient-text">One Platform.</span>
        </motion.h1>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }}
          className="mx-auto mt-4 max-w-2xl text-lg text-muted">
          Download, convert, trim and manage your media with ease.
        </motion.p>

        <motion.form onSubmit={submit} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}
          className="glass mx-auto mt-10 max-w-3xl p-4 text-left shadow-glow sm:p-5">
          <label htmlFor="home-url" className="label">Media URL</label>
          <div className="relative">
            <Link2 className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
            <input id="home-url" className="field !py-4 !pl-12 text-base" placeholder="Paste a direct media file link…"
              value={url} onChange={(e) => { setUrl(e.target.value); setError('') }} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={paste} className="btn-ghost"><Clipboard className="h-4 w-4" />Paste</button>
            <button type="button" onClick={() => { setUrl(''); setError('') }} className="btn-ghost"><X className="h-4 w-4" />Clear</button>
            <button type="button" onClick={() => fileInput.current?.click()} className="btn-ghost"><UploadCloud className="h-4 w-4" />Upload file</button>
            <input ref={fileInput} type="file" hidden onChange={onFile}
              accept={[...AUDIO_EXT, ...VIDEO_EXT].map((x) => `.${x}`).join(',')} />
            <button type="submit" className="btn-primary ml-auto !px-8">Process</button>
          </div>
          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
          <p className="mt-4 flex items-start gap-2 text-xs text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
            Supported: direct links to media files you are authorized to use (MP4, WebM, MOV, MKV, MP3, WAV, M4A, AAC) and your own uploads.
            Streaming-platform pages and DRM-protected content are not supported.
          </p>
        </motion.form>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {[
            { icon: Video, title: 'Video Downloader', text: 'Process to MP4 up to 1080p', to: 'video' },
            { icon: RefreshCw, title: 'Audio Converter', text: 'MP3, WAV, M4A, AAC', to: 'converter' },
            { icon: AudioWaveform, title: 'Audio Trimmer', text: 'Waveform editor with exact times', to: 'trimmer' },
          ].map(({ icon: Icon, title, text, to }) => (
            <motion.button key={to} whileHover={{ y: -5 }} onClick={() => navigate(to)} className="glass p-5 text-left">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-nexa-gradient"><Icon className="h-5 w-5 text-white" /></span>
              <p className="mt-3 font-bold">{title}</p>
              <p className="text-sm text-muted">{text}</p>
            </motion.button>
          ))}
        </div>
      </section>
      <Features />
      <FAQ />
    </>
  )
}
