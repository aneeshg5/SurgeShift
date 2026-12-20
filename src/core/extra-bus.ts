import type { Assumptions } from './assumptions.ts'
import { distance, type LngLat } from './geo.ts'
import type { Network } from './network.ts'
import type { DayTrip, ServiceDay } from './service-day.ts'
import { HOUR, MINUTE } from './time.ts'

/** MTD's garage and offices, 1101 East University Avenue, Urbana. */
const GARAGE: LngLat = [-88.1956, 40.1154]
const DETOUR = 1.3
const TURNAROUND = 5 * MINUTE

/** A bus someone has added: one vehicle, one driver, running a route for a few hours. */
export interface ExtraBus {
  id: string
  variant: string
  start: number
  hours: number
  size: 'standard' | 'articulated'
}

export interface ExtraService {
  trips: DayTrip[]
  /** From leaving the garage to getting back. */
  busHours: number
  /** At least the shortest shift a driver can be paid for. */
  paidHours: number
  cost: number
}

function mostUsedPattern(day: ServiceDay, network: Network, bus: ExtraBus, direction: 0 | 1) {
  const counts = new Map<string, { trip: DayTrip; n: number }>()
  for (const trip of day.trips) {
    const pattern = network.patterns[trip.pattern]!
    if (trip.extra || pattern.variant !== bus.variant || pattern.direction !== direction) continue
    const gap = Math.abs(trip.start - (bus.start + (bus.hours * HOUR) / 2))
    if (gap > (bus.hours / 2 + 1) * HOUR) continue
    const entry = counts.get(`${trip.pattern}|${trip.profile}`)
    if (entry) entry.n++
    else counts.set(`${trip.pattern}|${trip.profile}`, { trip, n: 1 })
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.trip.start - b.trip.start)[0]?.trip
}

/** The middle of the gap between departures, including buses already added, that contains `time`. */
function midGap(network: Network, day: ServiceDay, like: DayTrip, time: number): number {
  const { variant, direction } = network.patterns[like.pattern]!
  const starts = day.trips
    .filter((t) => network.patterns[t.pattern]!.variant === variant)
    .filter((t) => network.patterns[t.pattern]!.direction === direction)
    .map((t) => t.start)
    .sort((a, b) => a - b)
  const after = starts.findIndex((start) => start > time)
  if (after <= 0) return time
  return (starts[after - 1]! + starts[after]!) / 2
}

/** Turns an added bus into trips: back and forth on the route's usual path until its shift ends. */
export function scheduleExtraBus(
  network: Network,
  day: ServiceDay,
  bus: ExtraBus,
  assumptions: Assumptions,
): ExtraService {
  const patterns = ([0, 1] as const).flatMap((d) => mostUsedPattern(day, network, bus, d) ?? [])
  if (patterns.length === 0) return { trips: [], busHours: 0, paidHours: 0, cost: 0 }

  const duration = (trip: DayTrip) => network.profiles[trip.profile]!.arrive.at(-1)!
  const firstStop = (trip: DayTrip) =>
    network.stops[network.patterns[trip.pattern]!.stops[0]!]!.position
  const lastStop = (trip: DayTrip) =>
    network.stops[network.patterns[trip.pattern]!.stops.at(-1)!]!.position
  const speed = (assumptions.deadheadSpeedKmh.value * 1000) / HOUR
  const driveTime = (a: LngLat, b: LngLat) => (distance(a, b) * DETOUR) / speed

  const capacity =
    bus.size === 'articulated'
      ? assumptions.seatedAndStanding60ft.value
      : assumptions.seatedAndStanding40ft.value
  const trips: DayTrip[] = []
  const begin = midGap(network, day, patterns[0]!, bus.start)
  let time = begin
  let previous: DayTrip | undefined
  for (let n = 0; ; n++) {
    const like = patterns[n % patterns.length]!
    const gap = previous ? Math.max(TURNAROUND, driveTime(lastStop(previous), firstStop(like))) : 0
    time += gap
    const end = time + duration(like)
    if (n > 0 && end > begin + bus.hours * HOUR) break
    const trip: DayTrip = {
      ...like,
      id: `${bus.id}-${n}`,
      block: bus.id,
      start: Math.round(time),
      capacity,
      extra: true,
      gap,
    }
    trips.push(trip)
    previous = trip
    time = end
  }
  const last = trips.at(-1)!
  const out = driveTime(GARAGE, firstStop(trips[0]!))
  const back = driveTime(lastStop(last), GARAGE)
  const busHours = (last.start + duration(last) - trips[0]!.start + out + back) / HOUR
  const paidHours = Math.max(assumptions.minimumShiftHours.value, busHours)
  return { trips, busHours, paidHours, cost: paidHours * assumptions.costPerBusHour.value }
}
