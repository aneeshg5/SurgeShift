import { cumulativeDistances, pointAlong, toMeters, type LngLat } from '../../core/geo.ts'
import type { Network } from '../../core/network.ts'
import type { DayRun } from '../worker/protocol.ts'

export interface Platform {
  stop: number
  position: LngLat
  /** Angle of the street, turned so that the sidewalk is on the left of it. */
  heading: number
}

/** Distance from the middle of the street, in meters, so that shelters never stand in the road. */
const CLEAR_OF_STREET = 6

/** Every stop served on this day, facing the street its buses use. */
export function platformsServed(network: Network, run: DayRun): Platform[] {
  const found = new Map<number, Platform>()
  for (const index of new Set(run.trips.map((trip) => trip.pattern))) {
    const { shape, stops, stopDistances } = network.patterns[index]!
    if (stops.every((stop) => found.has(stop))) continue
    const line = network.shapes[shape]!
    const lengths = cumulativeDistances(line)
    stops.forEach((stop, i) => {
      if (found.has(stop)) return
      const { position } = network.stops[stop]!
      const along = stopDistances[i]!
      const [x0, y0] = toMeters(pointAlong(line, lengths, Math.max(0, along - 8)))
      const [x1, y1] = toMeters(pointAlong(line, lengths, Math.min(lengths.at(-1)!, along + 8)))
      const onStreet = pointAlong(line, lengths, along)
      const [sx, sy] = toMeters(onStreet)
      const [px, py] = toMeters(position)
      const street = Math.atan2(y1 - y0, x1 - x0)
      // Meters to the left of the bus. Buses here board on the right.
      const left = -Math.sin(street) * (px - sx) + Math.cos(street) * (py - sy)
      const heading = left > 1 ? street : street + Math.PI
      const short = Math.max(0, CLEAR_OF_STREET - Math.abs(left))
      const [unitX, unitY] = metersPerDegree(position)
      found.set(stop, {
        stop,
        heading,
        position: [
          position[0] - (Math.sin(heading) * short) / unitX,
          position[1] + (Math.cos(heading) * short) / unitY,
        ],
      })
    })
  }
  return [...found.values()]
}

function metersPerDegree([lng, lat]: LngLat): [number, number] {
  const [x, y] = toMeters([lng, lat])
  const [east] = toMeters([lng + 0.001, lat])
  const [, north] = toMeters([lng, lat + 0.001])
  return [(east - x) * 1000, (north - y) * 1000]
}
