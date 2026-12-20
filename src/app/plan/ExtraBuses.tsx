import { useMemo, useState } from 'react'
import type { ExtraBus } from '../../core/extra-bus.ts'
import { formatClock, HOUR } from '../../core/time.ts'
import { variantLabel } from '../labels.ts'
import { RouteBadge } from '../RouteBadge.tsx'
import { addBus, resetPlan, setBuses, useStore } from '../store.ts'

const STARTS = Array.from({ length: 35 }, (_, i) => (6 + i / 2) * HOUR)
const HOURS = [2, 3, 4, 5, 6]

export function ExtraBuses() {
  const data = useStore((s) => s.data)!
  const buses = useStore((s) => s.buses)
  const planned = useStore((s) => s.planned)
  const edited = useStore((s) => s.edited)
  const [adding, setAdding] = useState(false)
  const change = (id: string, next: Partial<ExtraBus>) =>
    void setBuses(buses.map((bus) => (bus.id === id ? { ...bus, ...next } : bus)))

  return (
    <section>
      <ul className="extras">
        {buses.map((bus) => {
          const pattern = data.network.patterns.find((p) => p.variant === bus.variant)!
          const { name } = variantLabel(data.network, bus.variant)
          const service = planned?.run.services[planned.run.buses.findIndex((b) => b.id === bus.id)]
          return (
            <li key={bus.id}>
              <details>
                <summary aria-label={`Edit the ${name} bus`}>
                  <RouteBadge route={data.network.routes[pattern.route]!} name={name} />
                  <span className="quiet">
                    {service?.trips.length === 0
                      ? 'Not running then'
                      : `${formatClock(bus.start)}, ${bus.hours} hours`}
                  </span>
                </summary>
                <ShiftFields
                  start={bus.start}
                  hours={bus.hours}
                  size={bus.size}
                  onChange={(next) => change(bus.id, next)}
                />
              </details>
              <button
                className="icon"
                aria-label={`Remove ${name} bus`}
                onClick={() => void setBuses(buses.filter((b) => b !== bus))}
              >
                ×
              </button>
            </li>
          )
        })}
      </ul>
      {adding && <NewBus onDone={() => setAdding(false)} />}
      <div className="actions">
        {!adding && <button onClick={() => setAdding(true)}>Add a bus</button>}
        {edited && <button onClick={() => void resetPlan()}>Use the SurgeShift plan</button>}
      </div>
    </section>
  )
}

type Shift = Pick<ExtraBus, 'start' | 'hours' | 'size'>

interface ShiftProps extends Shift {
  onChange: (next: Partial<Shift>) => void
}

function ShiftFields({ start, hours, size, onChange }: ShiftProps) {
  const starts = STARTS.includes(start) ? STARTS : [...STARTS, start].sort((a, b) => a - b)
  return (
    <span className="shift">
      <select
        aria-label="Start time"
        value={start}
        onChange={(e) => onChange({ start: Number(e.target.value) })}
      >
        {starts.map((time) => (
          <option key={time} value={time}>
            {formatClock(time)}
          </option>
        ))}
      </select>
      for
      <select
        aria-label="Shift length"
        value={hours}
        onChange={(e) => onChange({ hours: Number(e.target.value) })}
      >
        {HOURS.map((n) => (
          <option key={n} value={n}>
            {n} hours
          </option>
        ))}
      </select>
      <select
        aria-label="Bus size"
        value={size}
        onChange={(e) => onChange({ size: e.target.value as Shift['size'] })}
      >
        <option value="standard">40-foot</option>
        <option value="articulated">60-foot</option>
      </select>
    </span>
  )
}

function NewBus({ onDone }: { onDone: () => void }) {
  const data = useStore((s) => s.data)!
  const trips = useStore((s) => s.scheduled!.run.trips)
  const variants = useMemo(() => {
    const running = new Set(trips.map((trip) => data.network.patterns[trip.pattern]!.variant))
    return [...running]
      .filter((variant) => !/\bALT\b/.test(variant))
      .map((variant) => {
        const { number, name } = variantLabel(data.network, variant)
        const late = /EVENING|LATE NIGHT/.exec(variant)?.[0].toLowerCase()
        return { variant, number, label: `${number} ${name}${late ? `, ${late}` : ''}` }
      })
      .sort((a, b) => Number(a.number) - Number(b.number) || a.label.localeCompare(b.label))
  }, [data, trips])
  const [variant, setVariant] = useState(variants[0]!.variant)
  const [shift, setShift] = useState<Shift>({ start: 9 * HOUR, hours: 3, size: 'standard' })

  return (
    <form
      className="new-bus"
      onSubmit={(event) => {
        event.preventDefault()
        void addBus({ variant, ...shift })
        onDone()
      }}
    >
      <select
        autoFocus
        aria-label="Route"
        value={variant}
        onChange={(e) => setVariant(e.target.value)}
      >
        {variants.map((option) => (
          <option key={option.variant} value={option.variant}>
            {option.label}
          </option>
        ))}
      </select>
      <ShiftFields {...shift} onChange={(next) => setShift({ ...shift, ...next })} />
      <div className="actions">
        <button type="submit">Add</button>
        <button type="button" className="link" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}
