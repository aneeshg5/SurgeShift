import { useEffect, useRef } from 'react'
import { formatClock, MINUTE } from '../../core/time.ts'
import { useClockTime } from '../clock.ts'
import { formatHour, formatNumber, variantLabel } from '../labels.ts'
import { RouteBadge } from '../RouteBadge.tsx'
import { select, shownReplay, useStore, type CityData, type Replay } from '../store.ts'

interface PanelProps {
  data: CityData
  replay: Replay
}

export function Inspector() {
  const data = useStore((s) => s.data)
  const replay = useStore(shownReplay)
  const selection = useStore((s) => s.selection)
  const panel = useRef<HTMLElement>(null)
  const open = data !== undefined && replay !== undefined && selection !== undefined

  useEffect(() => {
    if (!open) return
    const cameFrom = document.activeElement
    panel.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') select(undefined)
    }
    addEventListener('keydown', onKey)
    return () => {
      removeEventListener('keydown', onKey)
      if (cameFrom instanceof HTMLElement && cameFrom.isConnected)
        cameFrom.focus({ preventScroll: true })
    }
  }, [open])
  if (!open) return null
  const common = { data, replay }
  return (
    <aside className="inspector" ref={panel} tabIndex={-1} aria-label="Details">
      <button className="icon close" aria-label="Close details" onClick={() => select(undefined)}>
        ×
      </button>
      {selection.kind === 'bus' && <BusDetails {...common} trip={selection.trip} />}
      {selection.kind === 'stop' && <StopDetails {...common} area={selection.area} />}
      {selection.kind === 'route' && <RouteDetails {...common} route={selection.route} />}
    </aside>
  )
}

function describeDelay(seconds: number): string {
  const minutes = Math.round(seconds / MINUTE)
  return minutes < 1 ? 'on time' : `${minutes} min late`
}

function BusDetails({ data, replay, trip: index }: PanelProps & { trip: number }) {
  const time = useClockTime(5)
  const { run, motion } = replay
  const trip = run.trips[index]
  if (!trip) return null
  const pattern = data.network.patterns[trip.pattern]!
  const profile = data.network.profiles[trip.profile]!
  const { tripOffsets, arrive, onboard, boarded, leftBehind } = run.result
  const first = tripOffsets[index]!
  const last = tripOffsets[index + 1]! - 1
  const visit = Math.max(first, motion.visitAt(index, time))
  const delay = arrive[visit]! - trip.start - profile.arrive[visit - first]!
  const state =
    time < arrive[first]!
      ? 'Not started yet'
      : time > arrive[last]!
        ? 'Trip finished'
        : describeDelay(delay)
  const size =
    trip.capacity === data.assumptions.seatedAndStanding60ft.value ? '60-foot' : '40-foot'
  return (
    <>
      <h2>
        <RouteBadge
          route={data.network.routes[pattern.route]!}
          name={variantLabel(data.network, pattern.variant).name}
        />
      </h2>
      <p>{pattern.headsign}</p>
      <p>
        <strong>
          {onboard[visit]} of {trip.capacity}
        </strong>{' '}
        on board, {state}
      </p>
      <div
        className="meter"
        role="img"
        aria-label={`${onboard[visit]} of ${trip.capacity} places taken`}
      >
        <span style={{ width: `${(100 * onboard[visit]!) / trip.capacity}%` }} />
      </div>
      <p className="quiet">
        {trip.extra
          ? `An extra ${size} bus you added.`
          : `A scheduled trip, usually run with a ${size} bus.`}
      </p>
      <table className="stops">
        <thead>
          <tr>
            <th scope="col">Stop</th>
            <th scope="col">Arrives</th>
            <th scope="col">On</th>
            <th scope="col">Left</th>
          </tr>
        </thead>
        <tbody>
          {pattern.stops.map((stop, i) => (
            <tr
              key={i}
              className={first + i < visit ? 'past' : first + i === visit ? 'now' : undefined}
            >
              <th scope="row">{data.network.stops[stop]!.name}</th>
              <td>{formatClock(arrive[first + i]!)}</td>
              <td>{boarded[first + i] || ''}</td>
              <td className="left">{leftBehind[first + i] || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

interface Departure {
  trip: number
  stop: number
  time: number
}

function nextBuses({ data, replay }: PanelProps, area: number, time: number): Departure[] {
  const { trips, result } = replay.run
  const found: Departure[] = []
  trips.forEach((trip, t) => {
    const first = result.tripOffsets[t]!
    if (
      result.arrive[first]! > time + 3600 ||
      result.arrive[result.tripOffsets[t + 1]! - 1]! < time
    )
      return
    const { stops } = data.network.patterns[trip.pattern]!
    for (let i = 0; i < stops.length - 1; i++) {
      const at = result.arrive[first + i]!
      if (data.areas.ofStop[stops[i]!] === area && at >= time) {
        found.push({ trip: t, stop: i, time: at })
        break
      }
    }
  })
  return found.sort((a, b) => a.time - b.time).slice(0, 8)
}

function StopDetails({ data, replay, area }: PanelProps & { area: number }) {
  const time = useClockTime(15)
  const waiting = replay.waiting.at(area, time)
  const buses = nextBuses({ data, replay }, area, time)
  return (
    <>
      <h2>{data.areas.names[area]}</h2>
      <p>
        <strong>{waiting}</strong> {waiting === 1 ? 'person' : 'people'} waiting at{' '}
        {formatClock(time)}
      </p>
      <h3>Next buses</h3>
      {buses.length === 0 && <p className="quiet">None in the next hour.</p>}
      <ul className="departures">
        {buses.map(({ trip: index, stop, time: at }) => {
          const trip = replay.run.trips[index]!
          const pattern = data.network.patterns[trip.pattern]!
          const visit = replay.run.result.tripOffsets[index]! + stop
          const left = replay.run.result.leftBehind[visit]!
          return (
            <li key={index}>
              <button onClick={() => select({ kind: 'bus', trip: index })}>
                <RouteBadge
                  route={data.network.routes[pattern.route]!}
                  name={variantLabel(data.network, pattern.variant).name}
                />
                <span>{formatClock(at)}</span>
                <span className="quiet">
                  leaves with {replay.run.result.onboard[visit]}
                  {left > 0 && `, ${left} left behind`}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function RouteDetails({ data, replay, route: index }: PanelProps & { route: number }) {
  const route = data.network.routes[index]!
  const { trips, result } = replay.run
  let count = 0
  let rides = 0
  const byHour = new Map<number, number>()
  trips.forEach((trip, t) => {
    if (data.network.patterns[trip.pattern]!.route !== index) return
    count++
    for (let v = result.tripOffsets[t]!; v < result.tripOffsets[t + 1]!; v++) {
      rides += result.boarded[v]!
      const hour = Math.floor(result.arrive[v]! / 3600)
      byHour.set(hour, (byHour.get(hour) ?? 0) + result.boarded[v]!)
    }
  })
  const busiest = [...byHour].sort((a, b) => b[1] - a[1])[0]
  return (
    <>
      <h2>
        <RouteBadge route={route} name={route.name} />
      </h2>
      <dl className="facts">
        <dt>Trips today</dt>
        <dd>{formatNumber(count)}</dd>
        <dt>Rides today</dt>
        <dd>{formatNumber(rides)}</dd>
        {busiest && (
          <>
            <dt>Busiest hour</dt>
            <dd>{formatHour(busiest[0])}</dd>
          </>
        )}
      </dl>
      <p className="quiet">
        Trips come from MTD’s timetable. Rides are simulated and scaled to MTD’s September 2026
        count for this route. The line is the path MTD publishes for its buses.
      </p>
    </>
  )
}
