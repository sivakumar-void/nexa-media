import { motion } from 'framer-motion'
import { AudioWaveform, Layers, Music, ShieldCheck, Scissors, Video } from 'lucide-react'

const FEATURES = [
  { icon: Video, title: 'Video Processing', text: 'Process direct media links or your own files into MP4 at 360p–1080p.' },
  { icon: Music, title: 'Audio Conversion', text: 'Convert audio or extract it from video to MP3, WAV, M4A or AAC with FFmpeg.' },
  { icon: Scissors, title: 'Audio Trimming', text: 'Cut exact segments, make multiple clips, add fades, volume and speed changes.' },
  { icon: AudioWaveform, title: 'Waveform Editing', text: 'Drag handles on the real waveform, zoom, scroll and preview your selection.' },
  { icon: Layers, title: 'Multiple Formats', text: 'Export in the format you need with selectable quality levels.' },
  { icon: ShieldCheck, title: 'Secure Processing', text: 'Validated files, SSRF protection, rate limits and automatic deletion of temp files.' },
]

export default function Features() {
  return (
    <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
      <h2 className="text-center text-3xl font-extrabold sm:text-4xl">Everything you need, <span className="gradient-text">one platform</span></h2>
      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, text }, i) => (
          <motion.div key={title} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }} transition={{ delay: i * 0.06, duration: 0.45 }}
            whileHover={{ y: -6 }} className="glass p-6">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-nexa-gradient shadow-glow"><Icon className="h-6 w-6 text-white" /></span>
            <h3 className="mt-4 text-lg font-bold">{title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
          </motion.div>
        ))}
      </div>
    </section>
  )
}
