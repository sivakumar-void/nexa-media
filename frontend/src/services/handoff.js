// Tiny module-level store so the Home page can pass a chosen file or URL to a tool page.
let pendingFile = null
let pendingUrl = ''

export const setPendingFile = (f) => { pendingFile = f }
// take* clears on the next tick, not immediately: React StrictMode (dev) renders a component twice
// and would otherwise hand the file/URL to the first, discarded render only.
export const takePendingFile = () => { const f = pendingFile; setTimeout(() => { if (pendingFile === f) pendingFile = null }, 0); return f }
export const setPendingUrl = (u) => { pendingUrl = u }
export const takePendingUrl = () => { const u = pendingUrl; setTimeout(() => { if (pendingUrl === u) pendingUrl = '' }, 0); return u }
