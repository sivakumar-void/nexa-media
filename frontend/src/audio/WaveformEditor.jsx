import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.esm.js'
import { Pause, Play, RotateCcw, Square, Volume2, ZoomIn, ZoomOut, Scissors } from 'lucide-react'
import { formatTime } from './timeUtils'

const r3 = (n) => Math.round(n * 1000) / 1000

/**
 * Interactive waveform of the REAL uploaded audio (decoded in the browser by WaveSurfer.js).
 * Two draggable handles = a region; unselected audio is muted grey, the selection is highlighted.
 * Props: file (Blob/File), start, end (seconds, controlled), onReady(duration), onRegionChange(start,end),
 *        onPreview() – called by the "Preview Trimmed Audio" button.
 * Ref API: playSegment(), pause()
 */
const WaveformEditor = forwardRef(function WaveformEditor(
  { file, start, end, onReady, onRegionChange, onPreview }, ref) {
  const container = useRef(null)
  const ws = useRef(null)
  const region = useRef(null)
  const segmentEnd = useRef(null)
  const latest = useRef({ start, end })
  const [loading, setLoading] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [zoom, setZoom] = useState(0)
  const [volume, setVolume] = useState(1)
  const [rate, setRate] = useState(1)
  const [error, setError] = useState('')

  latest.current = { start, end }

  useImperativeHandle(ref, () => ({
    playSegment() {
      const w = ws.current
      if (!w) return
      segmentEnd.current = latest.current.end
      w.setTime(latest.current.start)
      w.play()
    },
    pause() { ws.current?.pause() },
  }))

  // create / destroy the player when the file changes
  useEffect(() => {
    if (!file || !container.current) return undefined
    setLoading(true); setError(''); setZoom(0)
    const w = WaveSurfer.create({
      container: container.current,
      height: 150,
      waveColor: '#4B5563',          // muted: unselected audio
      progressColor: '#06B6D4',
      cursorColor: '#06B6D4',
      cursorWidth: 2,
      barWidth: 2, barGap: 1, barRadius: 2,
      normalize: true,
      minPxPerSec: 0,
      autoScroll: true,
      autoCenter: false,
      dragToSeek: false,
    })
    const regions = w.registerPlugin(RegionsPlugin.create())
    ws.current = w

    w.on('ready', (d) => {
      setDuration(d); setLoading(false)
      region.current = regions.addRegion({
        start: 0, end: d, drag: true, resize: true, minLength: 0.05,
        color: 'rgba(139,92,246,0.30)', handleStyle: { left: { backgroundColor: '#8B5CF6', width: '6px' }, right: { backgroundColor: '#8B5CF6', width: '6px' } },
      })
      onReady?.(d)
    })
    const push = (r) => onRegionChange?.(r3(r.start), r3(r.end))
    regions.on('region-update', push)
    regions.on('region-updated', push)
    w.on('timeupdate', (t) => {
      setTime(t)
      if (segmentEnd.current != null && t >= segmentEnd.current) { w.pause(); segmentEnd.current = null }
    })
    w.on('play', () => setPlaying(true))
    w.on('pause', () => setPlaying(false))
    // Ignore errors from a player that was already destroyed (StrictMode remount / file change).
    const fail = () => { if (ws.current !== w) return; setError('This audio could not be decoded for the waveform.'); setLoading(false) }
    w.on('error', fail)
    w.loadBlob(file).catch(fail)

    return () => { try { w.destroy() } catch { /* already gone */ } ws.current = null; region.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file])

  // keep the region in sync with the time inputs
  useEffect(() => {
    const r = region.current
    if (!r || !(end > start)) return
    if (Math.abs(r.start - start) > 0.002 || Math.abs(r.end - end) > 0.002) r.setOptions({ start, end })
  }, [start, end])

  useEffect(() => { ws.current?.setVolume(volume) }, [volume])
  useEffect(() => { ws.current?.setPlaybackRate(rate, true) }, [rate])
  useEffect(() => { if (ws.current && !loading) ws.current.zoom(zoom) }, [zoom, loading])

  const toggle = () => { segmentEnd.current = null; ws.current?.playPause() }
  const stop = () => { segmentEnd.current = null; ws.current?.pause(); ws.current?.setTime(0) }
  const replay = () => { segmentEnd.current = null; ws.current?.setTime(0); ws.current?.play() }

  return (
    <div className="glass p-4 sm:p-5">
      <div className="relative rounded-xl bg-black/25 p-2">
        <div ref={container} className="min-h-[150px]" />
        {loading && !error && <div className="absolute inset-0 grid place-items-center text-sm text-muted">Decoding waveform…</div>}
        {error && <div className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-red-400">{error}</div>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button onClick={toggle} disabled={loading} className="btn-primary !px-3.5">{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{playing ? 'Pause' : 'Play'}</button>
        <button onClick={stop} disabled={loading} className="btn-ghost"><Square className="h-4 w-4" />Stop</button>
        <button onClick={replay} disabled={loading} className="btn-ghost"><RotateCcw className="h-4 w-4" />Replay</button>
        <span className="ml-1 text-xs tabular-nums text-muted">{formatTime(time, true)} / {formatTime(duration, true)}</span>
        <button onClick={onPreview} disabled={loading} className="btn-ghost ml-auto border-secondary/50 text-secondary"><Scissors className="h-4 w-4" />Preview Trimmed Audio</button>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="flex items-center gap-2 text-xs text-muted">
          <Volume2 className="h-4 w-4 shrink-0" />
          <input type="range" min="0" max="1" step="0.01" value={volume} onChange={(e) => setVolume(+e.target.value)} className="w-full" aria-label="Volume" />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted">
          Speed
          <select value={rate} onChange={(e) => setRate(+e.target.value)} className="field !w-auto !py-1.5">
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => <option key={v} value={v}>{v}x</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-muted">
          <ZoomOut className="h-4 w-4 shrink-0" />
          <input type="range" min="0" max="400" step="5" value={zoom} onChange={(e) => setZoom(+e.target.value)} className="w-full" aria-label="Zoom" />
          <ZoomIn className="h-4 w-4 shrink-0" />
        </label>
      </div>
      <p className="mt-2 text-xs text-muted">Playback speed here is for listening only. Use the Effects panel to change the speed of the exported audio. Zoom in, then scroll the waveform sideways for fine selection.</p>
    </div>
  )
})

export default WaveformEditor
