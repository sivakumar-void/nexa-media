import { useEffect, useState } from 'react'

const parse = () => (window.location.hash.replace(/^#\/?/, '') || 'home').split('?')[0]

export function navigate(route) { window.location.hash = `#/${route}` }

// Hash router: #/home, #/video, #/converter, #/trimmer. "features" and "faq" scroll within Home.
export default function useHashRoute() {
  const [route, setRoute] = useState(parse())
  useEffect(() => {
    const on = () => setRoute(parse())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
