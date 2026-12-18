import { useEffect } from 'react'
import Navbar from './components/Navbar'
import useHashRoute, { navigate } from './hooks/useHashRoute'
import Home from './pages/Home'
import VideoDownloader from './pages/VideoDownloader'
import AudioConverter from './pages/AudioConverter'
import AudioTrimmer from './pages/AudioTrimmer'

export default function App() {
  const route = useHashRoute()

  // "Features" and "FAQ" are sections on the Home page
  useEffect(() => {
    if (route === 'features' || route === 'faq') {
      requestAnimationFrame(() => document.getElementById(route)?.scrollIntoView({ behavior: 'smooth' }))
    } else {
      window.scrollTo({ top: 0 })
    }
  }, [route])

  let page
  switch (route) {
    case 'video': page = <VideoDownloader />; break
    case 'converter': page = <AudioConverter />; break
    case 'trimmer': page = <AudioTrimmer />; break
    default: page = <Home />
  }

  return (
    <>
      <Navbar route={route} onNavigate={navigate} />
      <main key={['video', 'converter', 'trimmer'].includes(route) ? route : 'home'}>{page}</main>
      <footer className="border-t border-line py-8 text-center text-xs text-muted">
        © {new Date().getFullYear()} NEXA MEDIA · Use only media you are authorized to process. Files are deleted automatically.
      </footer>
    </>
  )
}
