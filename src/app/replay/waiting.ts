import type { Network } from '../../core/network.ts'
import type { StopAreas } from '../../core/service-day.ts'
import type { Riders, SimulationResult } from '../../core/simulator.ts'
import type { DayRun } from '../worker/protocol.ts'
import { lastAtOrBefore } from './motion.ts'

/** How many people are waiting at each stop, and across the system, at any moment. */
export class Waiting {
  private readonly arrivals: Float32Array[]
  private readonly departures: Float32Array[]

  /** `places` says where each rider waits. */
  constructor(
    placeCount: number,
    places: ArrayLike<number>,
    riders: Riders,
    result: SimulationResult,
    patience: number,
  ) {
    const arrivals: number[][] = Array.from({ length: placeCount }, () => [])
    const departures: number[][] = Array.from({ length: placeCount }, () => [])
    for (let i = 0; i < riders.count; i++) {
      const area = places[i]!
      const boarded = result.boardedAt[i]!
      arrivals[area]!.push(riders.appears[i]!)
      departures[area]!.push(Number.isNaN(boarded) ? riders.appears[i]! + patience : boarded)
    }
    this.arrivals = arrivals.map((times) => Float32Array.from(times).sort())
    this.departures = departures.map((times) => Float32Array.from(times).sort())
  }

  at(area: number, time: number): number {
    return lastAtOrBefore(this.arrivals[area]!, time) - lastAtOrBefore(this.departures[area]!, time)
  }

  total(time: number): number {
    let sum = 0
    for (let area = 0; area < this.arrivals.length; area++) sum += this.at(area, time)
    return sum
  }
}

/**
 * The stop each rider waits at. The simulator only tracks street corners, but the bus a rider boards
 * shows which side of the street they were on. Those who gave up are put at the corner's first stop.
 */
export function boardingStops(
  network: Network,
  areas: StopAreas,
  riders: Riders,
  { trips, result }: DayRun,
): Int32Array {
  const firstStop = new Map<number, number>()
  for (const trip of trips) {
    for (const stop of network.patterns[trip.pattern]!.stops) {
      const area = areas.ofStop[stop]!
      if (!firstStop.has(area)) firstStop.set(area, stop)
    }
  }
  return Int32Array.from({ length: riders.count }, (_, rider) => {
    const area = riders.origin[rider]!
    let best = firstStop.get(area)!
    const trip = result.riderTrip[rider]!
    if (trip < 0) return best
    let closest = Infinity
    network.patterns[trips[trip]!.pattern]!.stops.forEach((stop, i) => {
      if (areas.ofStop[stop] !== area) return
      const gap = Math.abs(result.arrive[result.tripOffsets[trip]! + i]! - result.boardedAt[rider]!)
      if (gap < closest) [closest, best] = [gap, stop]
    })
    return best
  })
}
