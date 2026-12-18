import { Sparkles } from 'lucide-react'

export const DEFAULT_EFFECTS = {
  fadeIn: { on: false, value: 2 },
  fadeOut: { on: false, value: 2 },
  volume: { on: false, value: 0 },
  speed: { on: false, value: 1 },
  silence: { on: false },
}

// Each effect has its own switch; a disabled effect sends its neutral value, which the backend ignores.
export function effectsPayload(fx) {
  return {
    fade_in: fx.fadeIn.on ? fx.fadeIn.value : 0,
    fade_out: fx.fadeOut.on ? fx.fadeOut.value : 0,
    volume_db: fx.volume.on ? fx.volume.value : 0,
    speed: fx.speed.on ? fx.speed.value : 1,
    remove_silence: fx.silence.on,
  }
}

export const anyEffectOn = (fx) => Object.values(fx).some((e) => e.on)

function Row({ title, hint, on, onToggle, children }) {
  return (
    <div className={`rounded-xl border p-3 transition ${on ? 'border-primary/50 bg-primary/5' : 'border-line'}`}>
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-semibold">{title}</span>
          <span className="block text-xs text-muted">{hint}</span>
        </span>
        <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} className="h-5 w-5 accent-violet-500" />
      </label>
      {on && children && <div className="mt-3">{children}</div>}
    </div>
  )
}

export default function EffectsPanel({ value: fx, onChange }) {
  const set = (key, patch) => onChange({ ...fx, [key]: { ...fx[key], ...patch } })
  const slider = (key, min, max, step, fmt) => (
    <div className="flex items-center gap-3">
      <input type="range" min={min} max={max} step={step} value={fx[key].value} onChange={(e) => set(key, { value: +e.target.value })} className="w-full" />
      <span className="w-16 text-right text-xs tabular-nums text-muted">{fmt(fx[key].value)}</span>
    </div>
  )
  return (
    <div className="glass p-5">
      <h3 className="mb-3 flex items-center gap-2 text-base font-bold"><Sparkles className="h-4 w-4 text-primary" />Effects <span className="text-xs font-normal text-muted">(each one is optional)</span></h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Row title="Fade in" hint="Gradually raise volume at the start" on={fx.fadeIn.on} onToggle={(on) => set('fadeIn', { on })}>
          {slider('fadeIn', 0.1, 30, 0.1, (v) => `${v.toFixed(1)} s`)}
        </Row>
        <Row title="Fade out" hint="Gradually lower volume at the end" on={fx.fadeOut.on} onToggle={(on) => set('fadeOut', { on })}>
          {slider('fadeOut', 0.1, 30, 0.1, (v) => `${v.toFixed(1)} s`)}
        </Row>
        <Row title="Volume" hint="Louder or quieter (dB)" on={fx.volume.on} onToggle={(on) => set('volume', { on })}>
          {slider('volume', -20, 20, 1, (v) => `${v > 0 ? '+' : ''}${v} dB`)}
        </Row>
        <Row title="Speed" hint="Change tempo of the exported audio" on={fx.speed.on} onToggle={(on) => set('speed', { on })}>
          {slider('speed', 0.5, 2, 0.05, (v) => `${v.toFixed(2)}x`)}
        </Row>
        <Row title="Remove silence" hint="Cut silent gaps longer than 0.5 s" on={fx.silence.on} onToggle={(on) => set('silence', { on })} />
      </div>
    </div>
  )
}
