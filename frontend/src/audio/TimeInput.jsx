import { joinTime, splitTime } from './timeUtils'

const FIELDS = [
  { key: 'h', label: 'HH', max: 99, width: 'w-14' },
  { key: 'm', label: 'MM', max: 59, width: 'w-14' },
  { key: 's', label: 'SS', max: 59, width: 'w-14' },
  { key: 'ms', label: 'MS', max: 999, width: 'w-16' },
]

// Editable hours / minutes / seconds / milliseconds. Fully controlled by `value` (seconds), so
// it always mirrors the waveform handles. Range validation happens in the parent.
export default function TimeInput({ label, value, onChange, error }) {
  const parts = splitTime(value)
  const update = (key, raw) => {
    const n = Math.max(0, Math.floor(Number(raw) || 0))
    onChange(joinTime({ ...parts, [key]: n }))
  }
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-end gap-1.5">
        {FIELDS.map(({ key, label: l, max, width }, i) => (
          <div key={key} className="flex items-end gap-1.5">
            <label className="block">
              <span className="mb-1 block text-center text-[10px] font-semibold text-muted">{l}</span>
              <input type="number" min={0} max={max} inputMode="numeric" value={parts[key]}
                onChange={(e) => update(key, e.target.value)}
                onFocus={(e) => e.target.select()}
                className={`field ${width} !px-2 !py-2 text-center tabular-nums ${error ? '!border-red-500/60' : ''}`}
                aria-label={`${label} ${l}`} />
            </label>
            {i < 2 && <span className="pb-2 text-muted">:</span>}
            {i === 2 && <span className="pb-2 text-muted">.</span>}
          </div>
        ))}
      </div>
    </div>
  )
}
