import { cumulativeDistances, pointAlong, toMeters, type LngLat } from '../../core/geo.ts'
import type { Network } from '../../core/network.ts'
import type { DayRun } from '../worker/protocol.ts'

/** Faster than this between stops is a rounding quirk in the timetable, not a real bus. */
const TOP_SPEED = 25

interface Keyframes {
  times: number[]
  distances: number[]
}

export interface BusState {
  trip: number
  position: LngLat
  /** Radians, counterclockwise from east. */
  heading: number
  onboard: number
}

/** Index of the last value at or below `x`, or -1. */
export function lastAtOrBefore(
  values: ArrayLike<number>,
  x: number,
  from = 0,
  to = values.length,
): number {
  let low = from
  let high = to
  while (low < high) {
    const mid = (low + high) >> 1
    if (values[mid]! <= x) low = mid + 1
    else high = mid
  }
  return low - 1
}

/** Works out where every bus is at any moment of a simulated day. */
export class Motion {
  private readonly keyframes = new Map<number, Keyframes>()
  private static readonly lengths = new WeakMap<LngLat[], number[]>()
  private readonly network: Network
  private readonly run: DayRun

  constructor(network: Network, run: DayRun) {
    this.network = network
    this.run = run
  }

  private framesOf(trip: number): Keyframes {
    const known = this.keyframes.get(trip)
    if (known) return known
    const { tripOffsets, arrive, depart } = this.run.result
    const { stopDistances } = this.network.patterns[this.run.trips[trip]!.pattern]!
    const first = tripOffsets[trip]!
    const times: number[] = []
    const distances: number[] = []
    const last = stopDistances.length - 1
    stopDistances.forEach((distance, i) => {
      const at = arrive[first + i]!
      const tooFast = () => distance - distances.at(-1)! > (at - times.at(-1)!) * TOP_SPEED
      if (times.length > 0 && tooFast()) {
        if (i < last) return
        // Keep the final stop, and let the stops before it give way.
        while (times.length > 2 && tooFast()) {
          times.pop()
          distances.pop()
        }
      }
      times.push(at, Math.max(at, depart[first + i]!))
      distances.push(distance, distance)
    })
    const frames = { times, distances }
    this.keyframes.set(trip, frames)
    return frames
  }

  private shapeOf(trip: number): { line: LngLat[]; lengths: number[] } {
    const line = this.network.shapes[this.network.patterns[this.run.trips[trip]!.pattern]!.shape]!
    let lengths = Motion.lengths.get(line)
    if (!lengths) Motion.lengths.set(line, (lengths = cumulativeDistances(line)))
    return { line, lengths }
  }

  /** The stop a bus is at or has just left, as an index into the per-stop results. */
  visitAt(trip: number, time: number): number {
    const { tripOffsets, arrive } = this.run.result
    return lastAtOrBefore(arrive, time, tripOffsets[trip]!, tripOffsets[trip + 1]!)
  }

  busAt(trip: number, time: number): BusState | undefined {
    const { tripOffsets, arrive, depart, onboard } = this.run.result
    const first = tripOffsets[trip]!
    const last = tripOffsets[trip + 1]! - 1
    if (time < arrive[first]! || time > depart[last]!) return undefined
    const { times, distances } = this.framesOf(trip)
    const i = Math.min(times.length - 2, Math.max(0, lastAtOrBefore(times, time)))
    const span = times[i + 1]! - times[i]!
    const t = span > 0 ? Math.min(1, (time - times[i]!) / span) : 1
    // Buses pull away and slow down rather than moving at one speed.
    const eased = t + 0.12 * Math.sin(2 * Math.PI * t) * -1
    const along = distances[i]! + (distances[i + 1]! - distances[i]!) * eased
    const { line, lengths } = this.shapeOf(trip)
    const end = lengths.at(-1)!
    const [ax, ay] = toMeters(pointAlong(line, lengths, Math.max(0, along - 7)))
    const [bx, by] = toMeters(pointAlong(line, lengths, Math.min(end, along + 7)))
    return {
      trip,
      position: pointAlong(line, lengths, along),
      heading: Math.atan2(by - ay, bx - ax),
      onboard: onboard[this.visitAt(trip, time)]!,
    }
  }

  busesAt(time: number): BusState[] {
    const buses: BusState[] = []
    for (let trip = 0; trip < this.run.trips.length; trip++) {
      const bus = this.busAt(trip, time)
      if (bus) buses.push(bus)
    }
    return buses
  }
}
