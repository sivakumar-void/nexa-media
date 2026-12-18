// All calls go to the FastAPI backend (proxied at /api in dev). Nothing here is simulated.
const BASE = import.meta.env.VITE_API_BASE || ''

async function parse(res) {
  let data = null
  try { data = await res.json() } catch { /* non-JSON error */ }
  if (!res.ok) {
    const detail = data?.detail
    throw new Error(typeof detail === 'string' ? detail : Array.isArray(detail)
      ? detail.map((d) => d.msg).join('; ') : `Request failed (${res.status})`)
  }
  return data
}

export async function postJson(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => { throw new Error('Cannot reach the server. Is the backend running?') })
  return parse(res)
}

export async function getJson(path) {
  const res = await fetch(`${BASE}${path}`).catch(() => { throw new Error('Cannot reach the server.') })
  return parse(res)
}

// Upload with REAL progress (XMLHttpRequest exposes upload progress; fetch does not).
export function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    form.append('file', file)
    xhr.open('POST', `${BASE}/api/media/upload`)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onerror = () => reject(new Error('Cannot reach the server. Is the backend running?'))
    xhr.onload = () => {
      let data = null
      try { data = JSON.parse(xhr.responseText) } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data)
      else reject(new Error(typeof data?.detail === 'string' ? data.detail : `Upload failed (${xhr.status})`))
    }
    xhr.send(form)
  })
}

export const downloadUrl = (fileId, inline = false) =>
  `${BASE}/api/media/download/${fileId}${inline ? '?inline=true' : ''}`

export const cleanup = (fileId) =>
  fetch(`${BASE}/api/media/cleanup/${fileId}`, { method: 'DELETE' }).catch(() => {})

// Poll the backend job until done/error. onUpdate receives the real stage/progress/message.
export async function waitForJob(jobId, onUpdate, signal) {
  for (;;) {
    if (signal?.aborted) throw new Error('Cancelled')
    const job = await getJson(`/api/media/status/${jobId}`)
    onUpdate?.(job)
    if (job.status === 'done') return job
    if (job.status === 'error') throw new Error(job.error || 'Processing failed.')
    await new Promise((r) => setTimeout(r, 400))
  }
}

export async function runJob(path, body, onUpdate) {
  const { job_id } = await postJson(path, body)
  return waitForJob(job_id, onUpdate)
}
