export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function splitTime(totalSeconds) {
  const t = Math.max(0, Math.round(totalSeconds * 1000))
  return {
    h: Math.floor(t / 3600000),
    m: Math.floor((t % 3600000) / 60000),
    s: Math.floor((t % 60000) / 1000),
    ms: t % 1000,
  }
}

export const joinTime = ({ h, m, s, ms }) => (h * 3600 + m * 60 + s + ms / 1000)

export function formatTime(seconds, withMs = false) {
  const { h, m, s, ms } = splitTime(seconds)
  const base = h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return withMs ? `${base}.${String(ms).padStart(3, '0')}` : base
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let i = 0, v = bytes
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${units[i]}`
}

// Mirrors the server-side rules so users get instant feedback (the server re-validates).
export function validateRange(start, end, duration) {
  if (!(start >= 0)) return 'Start time cannot be negative.'
  if (!(end > start)) return 'End time must be greater than start time.'
  if (end > duration + 0.05) return 'End time cannot exceed the audio duration.'
  if (end - start < 0.05) return 'The selected segment is too short.'
  return null
}
