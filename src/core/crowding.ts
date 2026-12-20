import type { Network } from './network.ts'
import type { DayTrip } from './service-day.ts'
import type { SimulationResult } from './simulator.ts'
import { HOUR } from './time.ts'

/** An hour when full buses on one route left people behind. */
export interface CrowdedHour {
  variant: string
  route: number
  hour: number
  /** Times someone was left at a stop by a full bus. One person can be left more than once. */
  leftBehind: number
  /** The stop where it happened most, and when the worst single bus came through. */
  stop: number
  worstTime: number
}

export function crowdedHours(
  network: Network,
  trips: DayTrip[],
  result: SimulationResult,
): CrowdedHour[] {
  const hours = new Map<string, CrowdedHour & { byStop: Map<number, number>; worst: number }>()
  trips.forEach((trip, t) => {
    const pattern = network.patterns[trip.pattern]!
    const first = result.tripOffsets[t]!
    pattern.stops.forEach((stop, i) => {
      const people = result.leftBehind[first + i]!
      if (people === 0) return
      const time = result.arrive[first + i]!
      const hour = Math.floor(time / HOUR)
      const key = `${pattern.variant}|${hour}`
      let entry = hours.get(key)
      if (!entry) {
        entry = {
          variant: pattern.variant,
          route: pattern.route,
          hour,
          leftBehind: 0,
          stop,
          worstTime: time,
          byStop: new Map(),
          worst: 0,
        }
        hours.set(key, entry)
      }
      entry.leftBehind += people
      const atStop = (entry.byStop.get(stop) ?? 0) + people
      entry.byStop.set(stop, atStop)
      if (atStop > (entry.byStop.get(entry.stop) ?? 0)) entry.stop = stop
      if (people > entry.worst) [entry.worst, entry.worstTime] = [people, time]
    })
  })
  return [...hours.values()]
    .sort((a, b) => b.leftBehind - a.leftBehind || a.hour - b.hour)
    .map(({ variant, route, hour, leftBehind, stop, worstTime }) => ({
      variant,
      route,
      hour,
      leftBehind,
      stop,
      worstTime,
    }))
}
