import {
  cumulativeDistances,
  distance,
  pointAlong,
  sliceLine,
  toMeters,
  type LngLat,
} from '../src/core/geo.ts'
import { placeStops } from './place-stops.ts'
import type { RoadGraph } from './roads.ts'

/** Stops farther than this from the published line mean the line skips them. */
const MISSED_BY = 40
/** A longer leftover tail is not worth driving to its end. */
const KEEP_TAIL = 250
const SPIKE = 25

/**
 * MTD's feed has a few lines that do not pass stops the bus is scheduled to serve. Between the last
 * stop on the line and the next one, this swaps the published line for the shortest drivable path
 * through the missed stops. Everything else stays exactly as published.
 */
export function repairLine(
  stops: LngLat[],
  line: LngLat[],
  roads: RoadGraph,
): { line: LngLat[]; missed: number[] } {
  const cumulative = cumulativeDistances(line)
  const placed = placeStops(stops, line, MISSED_BY)
  const missed = placed.flatMap((place, i) => (place ? [] : [i]))
  if (missed.length === 0) return { line, missed }
  if (missed.length > stops.length / 2) throw new Error('Route line misses most of its stops')

  const at = (stop: number): LngLat => {
    const place = placed[stop]
    return place ? pointAlong(line, cumulative, place.along) : stops[stop]!
  }

  const end = cumulative.at(-1)!
  const lastPlaced = placed.findLastIndex((place) => place !== undefined)
  const repaired: LngLat[] = placed[0] ? sliceLine(line, cumulative, 0, placed[0].along) : []
  for (let i = 1; i < stops.length; i++) {
    const from = placed[i - 1]?.along
    const to = placed[i]?.along
    if (from !== undefined && to !== undefined) {
      repaired.push(...sliceLine(line, cumulative, from, to))
      continue
    }
    const start = repaired.at(-1) ?? at(i - 1)
    const options = [driveFrom(repaired, start, at(i), roads)]
    // Past the last stop on the line, MTD's own path to its end may lead there better.
    if (i - 1 === lastPlaced && end - from! < KEEP_TAIL) {
      const tail = sliceLine(line, cumulative, from!, end)
      options.push([...tail, ...driveFrom([...repaired, ...tail], tail.at(-1)!, at(i), roads)])
    }
    options.sort(
      (a, b) => effort([...repaired.slice(-2), ...a]) - effort([...repaired.slice(-2), ...b]),
    )
    repaired.push(...options[0]!)
  }
  const last = placed.at(-1)?.along
  if (last !== undefined) repaired.push(...sliceLine(line, cumulative, last, end))
  return { line: withoutSpikes(withoutRepeats(repaired)), missed }
}

function driveFrom(soFar: LngLat[], start: LngLat, to: LngLat, roads: RoadGraph): LngLat[] {
  return roads.path(
    start,
    to,
    soFar.findLast((point) => distance(point, start) > 8),
  )
}

/** Length of a path, with a heavy charge for every time it doubles back. */
function effort(path: LngLat[]): number {
  const line = withoutRepeats(path)
  let total = 0
  for (let i = 1; i < line.length; i++) {
    total += distance(line[i - 1]!, line[i]!)
    if (i > 1 && doublesBack(line[i - 2]!, line[i - 1]!, line[i]!)) total += 1500
  }
  return total
}

function doublesBack(a: LngLat, b: LngLat, c: LngLat): boolean {
  const [ax, ay] = toMeters(a)
  const [bx, by] = toMeters(b)
  const [cx, cy] = toMeters(c)
  const dot = (bx - ax) * (cx - bx) + (by - ay) * (cy - by)
  return dot < -0.8 * Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by)
}

/** Where a repair meets the published line it can overshoot a corner by a few meters. */
function withoutSpikes(line: LngLat[]): LngLat[] {
  const out: LngLat[] = []
  for (const point of line) {
    while (
      out.length >= 2 &&
      doublesBack(out.at(-2)!, out.at(-1)!, point) &&
      Math.min(distance(out.at(-2)!, out.at(-1)!), distance(out.at(-1)!, point)) < SPIKE
    ) {
      out.pop()
    }
    out.push(point)
  }
  return out
}

function withoutRepeats(line: LngLat[]): LngLat[] {
  return line.filter((point, i) => i === 0 || distance(point, line[i - 1]!) > 0.05)
}

/** How far a published line may sit from the street before it is redrawn along it. */
const OFF_STREET = 12
const SAMPLE = 5

/**
 * Moves the few stretches that leave the street back onto it. A stretch is redrawn only when there
 * is a drivable way of about the same length, so private turnarounds missing from the street map
 * stay as MTD drew them.
 */
export function followStreets(line: LngLat[], roads: RoadGraph): LngLat[] {
  const cumulative = cumulativeDistances(line)
  const end = cumulative.at(-1)!
  const stretches: [number, number][] = []
  for (let along = 0; along <= end; along += SAMPLE) {
    const off = roads.distanceToStreet(pointAlong(line, cumulative, along), OFF_STREET) === Infinity
    const open = stretches.at(-1)
    if (off && open && along - open[1] <= 3 * SAMPLE) open[1] = along
    else if (off) stretches.push([along, along])
  }
  let out: LngLat[] = []
  let done = 0
  for (const [first, last] of stretches) {
    const from = Math.max(done, first - 30)
    const to = Math.min(end, last + 30)
    if (last - first < 10 || first <= 30 || to === end) continue
    const before = pointAlong(line, cumulative, Math.max(0, from - 10))
    const path = roads.path(
      pointAlong(line, cumulative, from),
      pointAlong(line, cumulative, to),
      before,
    )
    const length = cumulativeDistances(path).at(-1)!
    if (Math.abs(length - (to - from)) > 0.3 * (to - from)) continue
    out = [...out, ...sliceLine(line, cumulative, done, from), ...path]
    done = to
  }
  if (done === 0) return line
  return withoutRepeats([...out, ...sliceLine(line, cumulative, done, end)])
}
