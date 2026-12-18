import { AlertCircle, Check, Loader2 } from 'lucide-react'

const STAGES = ['Validating file', 'Uploading file', 'Processing media', 'Generating output', 'Preparing download']

// Maps real state to a stage index. Nothing is animated on a timer: every value comes from the
// browser's upload progress event or from the backend job (/api/media/status/{job_id}).
function currentIndex({ uploadProgress, stage }) {
  if (uploadProgress !== null && uploadProgress !== undefined) return 1
  switch (stage) {
    case 'validating': case 'processing': return 2
    case 'generating': return 3
    case 'preparing': return 4
    case 'done': return 5
    default: return -1
  }
}

export default function ProcessingStatus({ stage, progress = 0, message = '', uploadProgress = null, error = '' }) {
  const idx = currentIndex({ uploadProgress, stage })
  if (idx === -1 && !error) return null

  return (
    <div className="glass p-5" role="status" aria-live="polite">
      <ol className="space-y-3">
        {STAGES.map((label, i) => {
          const done = idx > i, active = idx === i
          const pct = active ? (i === 1 ? uploadProgress : i === 2 ? progress : null) : null
          return (
            <li key={label} className="flex items-center gap-3">
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold
                ${done ? 'bg-emerald-500/20 text-emerald-400' : active ? 'bg-primary/20 text-primary' : 'bg-white/5 text-muted'}`}>
                {done ? <Check className="h-4 w-4" /> : active && !error ? <Loader2 className="h-4 w-4 animate-spin" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-medium ${done || active ? 'text-ink' : 'text-muted'}`}>
                  {label}{pct !== null && pct > 0 ? ` – ${Math.round(pct * 100)}%` : ''}
                </p>
                {active && message && i !== 1 && <p className="truncate text-xs text-muted">{message}</p>}
                {pct !== null && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-nexa-gradient transition-all duration-300" style={{ width: `${Math.round(pct * 100)}%` }} />
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}
        </p>
      )}
    </div>
  )
}
