import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'

const ITEMS = [
  ['How do I download authorized media?', 'Paste a direct link to a media file you have the right to use (for example a file hosted on your own server or CDN), or upload the file yourself. Pick a resolution and process it to MP4. Streaming and social platform pages, and DRM-protected content, are not supported.'],
  ['How can I convert video to MP3?', 'Open Audio Converter, upload an authorized video file, choose MP3 and a quality level, then convert. FFmpeg extracts the audio track and you can download the result.'],
  ['How do I trim an audio file?', 'Open Audio Trimmer, upload MP3, WAV, M4A or AAC, drag the two handles on the waveform (or type exact times), then press TRIM AUDIO.'],
  ['Can I select an exact timestamp?', 'Yes. Start and end each have hours, minutes, seconds and milliseconds fields, and they stay in sync with the waveform handles. MP3, M4A and AAC may differ from the request by a few milliseconds because of encoder framing; WAV is sample-accurate.'],
  ['Can I preview the trimmed audio?', 'Yes. "Preview Trimmed Audio" plays only the selected region. If effects are enabled, the server renders a real preview so you hear fades, volume and speed.'],
  ['Which formats are supported?', 'Input: MP3, WAV, M4A, AAC audio plus MP4, MOV, MKV, WebM, AVI and M4V video. Output: MP3, WAV, M4A, AAC for audio and MP4 for video.'],
  ['Is NEXA MEDIA free?', 'This self-hosted edition has no paywall or accounts. Limits (file size, request rate) are set by whoever runs the server.'],
  ['Are uploaded files permanently stored?', 'No. Uploads and outputs are temporary and are deleted automatically after the server\'s expiry time (one hour by default). You can also remove files yourself at any time.'],
]

export default function FAQ() {
  const [open, setOpen] = useState(0)
  return (
    <section id="faq" className="mx-auto max-w-3xl px-4 pb-24 sm:px-6">
      <h2 className="text-center text-3xl font-extrabold sm:text-4xl">Frequently asked <span className="gradient-text">questions</span></h2>
      <div className="mt-10 space-y-3">
        {ITEMS.map(([q, a], i) => (
          <div key={q} className="glass overflow-hidden">
            <button onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold sm:text-base">
              {q}
              <ChevronDown className={`h-5 w-5 shrink-0 text-muted transition ${open === i ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {open === i && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
                  <p className="px-5 pb-5 text-sm leading-relaxed text-muted">{a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </section>
  )
}
