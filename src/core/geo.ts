export type LngLat = [number, number]

const METERS_PER_DEGREE_LAT = 111_132
const REFERENCE_LAT = 40.11
const METERS_PER_DEGREE_LNG = 111_320 * Math.cos((REFERENCE_LAT * Math.PI) / 180)

/** Flat projection around Champaign-Urbana. Under 0.2% error across the service area. */
export function toMeters([lng, lat]: LngLat): [number, number] {
  return [lng * METERS_PER_DEGREE_LNG, lat * METERS_PER_DEGREE_LAT]
}

export function distance(a: LngLat, b: LngLat): number {
  const [ax, ay] = toMeters(a)
  const [bx, by] = toMeters(b)
  return Math.hypot(ax - bx, ay - by)
}

export function cumulativeDistances(line: LngLat[]): number[] {
  const out = [0]
  for (let i = 1; i < line.length; i++) {
    out.push(out[i - 1]! + distance(line[i - 1]!, line[i]!))
  }
  return out
}

export interface Projection {
  /** Distance along the line, in meters. */
  along: number
  /** Distance from the line, in meters. */
  offset: number
}

/** The closest point on each segment of the line that comes within `maxOffset` of the point. */
export function projectionsOnLine(
  point: LngLat,
  line: LngLat[],
  cumulative: number[],
  maxOffset: number,
): Projection[] {
  const [px, py] = toMeters(point)
  const found: Projection[] = []
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = toMeters(line[i - 1]!)
    const [bx, by] = toMeters(line[i]!)
    const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2
    const t =
      lengthSquared === 0
        ? 0
        : Math.min(1, Math.max(0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / lengthSquared))
    const offset = Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay))
    if (offset <= maxOffset) {
      const start = cumulative[i - 1]!
      found.push({ along: start + t * (cumulative[i]! - start), offset })
    }
  }
  return found
}

/** Index of the segment that contains `along`. */
function segmentAt(cumulative: ArrayLike<number>, along: number): number {
  let low = 0
  let high = cumulative.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (cumulative[mid]! <= along) low = mid
    else high = mid
  }
  return low
}

export function pointAlong(line: LngLat[], cumulative: ArrayLike<number>, along: number): LngLat {
  const i = segmentAt(cumulative, along)
  const a = line[i]!
  const b = line[Math.min(i + 1, line.length - 1)]!
  const span = cumulative[Math.min(i + 1, line.length - 1)]! - cumulative[i]!
  const t = span === 0 ? 0 : Math.min(1, Math.max(0, (along - cumulative[i]!) / span))
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
}

/** The part of a line between two distances, keeping every original vertex in between. */
export function sliceLine(
  line: LngLat[],
  cumulative: ArrayLike<number>,
  from: number,
  to: number,
): LngLat[] {
  const out = [pointAlong(line, cumulative, from)]
  for (let i = 0; i < line.length; i++) {
    if (cumulative[i]! > from && cumulative[i]! < to) out.push(line[i]!)
  }
  out.push(pointAlong(line, cumulative, to))
  return out
}
