import { useEffect, useMemo, useRef, useState } from 'react'
import type { ExtraBus } from '../../core/extra-bus.ts'
import { formatClock, HOUR } from '../../core/time.ts'
import { formatMoney, variantLabel } from '../labels.ts'
import { RouteBadge } from '../RouteBadge.tsx'
import { addBus, addSuggestedBus, setBuses, useStore } from '../store.ts'

const STARTS = Array.from({ length: 35 }, (_, i) => (6 + i / 2) * HOUR)
const HOURS = [2, 3, 4, 5, 6]

export function ExtraBuses() {
  const data = useStore((s) => s.data)!
  const buses = useStore((s) => s.buses)
  const planned = useStore((s) => s.planned)
  const working = useStore((s) => s.working)
  const notice = useStore((s) => s.notice)
  const [adding, setAdding] = useState(false)
  const section = useRef<HTMLElement>(null)
  const count = useRef(0)

  // Once a new bus has results, show both, wherever it was added from.
  const tested = planned?.run.buses.length ?? 0
  useEffect(() => {
    if (tested > count.current) section.current?.scrollIntoView({ block: 'start' })
    count.current = tested
  }, [tested])
  const change = (id: string, next: Partial<ExtraBus>) =>
    void setBuses(buses.map((bus) => (bus.id === id ? { ...bus, ...next } : bus)))

  return (
    <section ref={section}>
      <h2>Extra buses</h2>
      {buses.length === 0 && (
        <p>
          Add buses and the same day replays with the same riders, so any change comes from your
          plan.
        </p>
      )}
      <ul className="extras">
        {buses.map((bus) => {
          const pattern = data.network.patterns.find((p) => p.variant === bus.variant)!
          const { name } = variantLabel(data.network, bus.variant)
          const service = planned?.run.services[planned.run.buses.findIndex((b) => b.id === bus.id)]
          return (
            <li key={bus.id}>
              <RouteBadge route={data.network.routes[pattern.route]!} name={name} />
              <button
                className="icon"
                aria-label={`Remove ${name} bus`}
                onClick={() => void setBuses(buses.filter((b) => b !== bus))}
              >
                ×
              </button>
              <ShiftFields
                start={bus.start}
                hours={bus.hours}
                size={bus.size}
                onChange={(next) => change(bus.id, next)}
              />
              {service && (
                <span className="quiet">
                  {service.trips.length === 0
                    ? 'This route does not run then'
                    : `${service.trips.length} trips, ${formatMoney(service.cost)}`}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {adding && <NewBus onDone={() => setAdding(false)} />}
      {notice && <p role="status">{notice}</p>}
      <div className="actions">
        <button
          className="primary"
          disabled={working !== undefined}
          onClick={() => void addSuggestedBus()}
        >
          {working === 'suggest'
            ? 'Testing options'
            : buses.length
              ? 'Suggest another'
              : 'Suggest a bus'}
        </button>
        {!adding && <button onClick={() => setAdding(true)}>Choose one</button>}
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
