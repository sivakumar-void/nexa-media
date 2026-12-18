import { useEffect, useState } from 'react'
import { AudioWaveform, Menu, Moon, Sun, X } from 'lucide-react'

const LINKS = [
  { label: 'Home', to: 'home' },
  { label: 'Video Downloader', to: 'video' },
  { label: 'Audio Converter', to: 'converter' },
  { label: 'Audio Trimmer', to: 'trimmer' },
  { label: 'Features', to: 'features' },
  { label: 'FAQ', to: 'faq' },
]

export default function Navbar({ route, onNavigate }) {
  const [open, setOpen] = useState(false)
  const [light, setLight] = useState(() => {
    try { return localStorage.getItem('nexa-theme') === 'light' } catch { return false }
  })

  useEffect(() => {
    document.documentElement.classList.toggle('light', light)
    document.documentElement.classList.toggle('dark', !light)
    try { localStorage.setItem('nexa-theme', light ? 'light' : 'dark') } catch { /* private mode */ }
  }, [light])

  const go = (to) => { setOpen(false); onNavigate(to) }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-[color:var(--glass)] backdrop-blur-xl">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <button onClick={() => go('home')} className="flex items-center gap-2" aria-label="NEXA MEDIA home">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-nexa-gradient shadow-glow">
            <AudioWaveform className="h-5 w-5 text-white" />
          </span>
          <span className="text-lg font-extrabold tracking-wide">NEXA <span className="gradient-text">MEDIA</span></span>
        </button>

        <ul className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <li key={l.to}>
              <button onClick={() => go(l.to)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition hover:text-ink ${route === l.to ? 'bg-white/10 text-ink' : 'text-muted'}`}>
                {l.label}
              </button>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <button onClick={() => setLight((v) => !v)} className="btn-ghost !p-2.5" aria-label="Toggle dark / light mode">
            {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
          <button onClick={() => setOpen((v) => !v)} className="btn-ghost !p-2.5 lg:hidden" aria-label="Menu">
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-t border-line px-4 pb-4 lg:hidden">
          {LINKS.map((l) => (
            <button key={l.to} onClick={() => go(l.to)}
              className={`block w-full rounded-lg px-3 py-3 text-left text-sm font-medium ${route === l.to ? 'bg-white/10' : 'text-muted'}`}>
              {l.label}
            </button>
          ))}
        </div>
      )}
    </header>
  )
}
