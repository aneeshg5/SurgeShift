import type { FeatureCollection, LineString, Point } from 'geojson'
import { cumulativeDistances, distance, pointAlong, toMeters, type LngLat } from '../../core/geo.ts'
import type { Network } from '../../core/network.ts'
import type { StopAreas } from '../../core/service-day.ts'
import { forNight } from '../colors.ts'
import type { DayRun } from '../worker/protocol.ts'

/** Routes closer together than this are on the same street. */
const CELL = 14
const SAMPLE = 3.5
/** Samples of overlap where one path of a route joins another. */
const JOIN = 6

const cellOf = (x: number, y: number) => `${Math.round(x / CELL)},${Math.round(y / CELL)}`

/** Adds points so that no gap along the line is longer than SAMPLE. Original points all stay. */
function densify(line: LngLat[]): LngLat[] {
  const lengths = cumulativeDistances(line)
  const out: LngLat[] = [line[0]!]
  for (let i = 1; i < line.length; i++) {
    const from = lengths[i - 1]!
    const steps = Math.ceil((lengths[i]! - from) / SAMPLE)
    for (let s = 1; s < steps; s++) {
      out.push(pointAlong(line, lengths, from + ((lengths[i]! - from) * s) / steps))
    }
    out.push(line[i]!)
  }
  return out
}

export interface RouteLineProperties {
  route: number
  color: string
  nightColor: string
  /** Distance right of the direction of travel, in line widths, to its place in the bundle. */
  slot: number
  /** How many routes share the street. */
  sharing: number
}

/**
 * The streets each route uses on this day. Where several routes share a street they are drawn side
 * by side, each keeping its place in the bundle, so none is hidden under another.
 */
export function routeLines(
  network: Network,
  run: DayRun,
): FeatureCollection<LineString, RouteLineProperties> {
  const shapesByRoute = new Map<number, Set<number>>()
  for (const trip of run.trips) {
    const { route, shape } = network.patterns[trip.pattern]!
    const shapes = shapesByRoute.get(route)
    if (shapes) shapes.add(shape)
    else shapesByRoute.set(route, new Set([shape]))
  }

  const routesInCell = new Map<string, Set<number>>()
  const paths = [...shapesByRoute].flatMap(([route, shapes]) =>
    [...shapes].map((shape) => {
      const points = densify(network.shapes[shape]!)
      const cells = points.map((point) => cellOf(...toMeters(point)))
      for (const cell of cells) {
        const routes = routesInCell.get(cell)
        if (routes) routes.add(route)
        else routesInCell.set(cell, new Set([route]))
      }
      return { route, points, cells }
    }),
  )
  // Streets fall across cell edges, so a route counts as present if it is in any touching cell.
  const nearby = new Map<string, string>()
  const bundleAt = (cell: string): string => {
    let key = nearby.get(cell)
    if (key === undefined) {
      const [x, y] = cell.split(',').map(Number) as [number, number]
      const routes = new Set<number>()
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          routesInCell.get(`${x + dx},${y + dy}`)?.forEach((route) => routes.add(route))
        }
      }
      key = [...routes].sort((a, b) => a - b).join()
      nearby.set(cell, key)
    }
    return key
  }

  const features: FeatureCollection<LineString, RouteLineProperties>['features'] = []
  const drawn = new Map<number, Set<string>>()
  for (const { route, points, cells } of paths) {
    const done = drawn.get(route) ?? new Set<string>()
    drawn.set(route, done)
    const { slots, sharing } = placeInBundle(route, points, dropFlickers(cells.map(bundleAt)))
    const fresh = fillShort(cells.map((cell) => !done.has(cell)))
    const color = network.routes[route]!.color
    let start = 0
    for (let i = 1; i <= points.length; i++) {
      const same =
        i < points.length &&
        slots[i] === slots[start] &&
        sharing[i] === sharing[start] &&
        fresh[i] === fresh[start]
      if (same) continue
      if (fresh[start]) {
        // Reach past the ends so pieces always meet, further where another path of the route takes over.
        const before = start > 0 && !fresh[start - 1] ? JOIN : 1
        const after = i < points.length && !fresh[i] ? JOIN : 1
        const coordinates = points.slice(
          Math.max(0, start - before),
          Math.min(points.length, i + after),
        )
        features.push({
          type: 'Feature',
          properties: {
            route,
            color,
            nightColor: forNight(color),
            slot: slots[start]!,
            sharing: sharing[start]!,
          },
          geometry: { type: 'LineString', coordinates },
        })
      }
      start = i
    }
    for (const cell of cells) done.add(cell)
  }
  return { type: 'FeatureCollection', features }
}

/** Stretches of a path shorter than this many samples are treated like what came before them. */
const SHORTEST = Math.ceil(80 / SAMPLE)

function runsOf<T>(values: T[]): { from: number; to: number }[] {
  const runs: { from: number; to: number }[] = []
  let from = 0
  for (let i = 1; i <= values.length; i++) {
    if (i < values.length && values[i] === values[from]) continue
    runs.push({ from, to: i })
    from = i
  }
  return runs
}

/** Ignores brief changes to the bundle, such as another route crossing the street. */
function dropFlickers(bundles: string[]): string[] {
  const out = [...bundles]
  for (const { from, to } of runsOf(bundles)) {
    if (to - from < SHORTEST && from > 0) out.fill(out[from - 1]!, from, to)
  }
  return out
}

/** Redraws short gaps over parts already drawn, and skips fragments too short to mean anything. */
function fillShort(fresh: boolean[]): boolean[] {
  const out = [...fresh]
  for (const { from, to } of runsOf(fresh)) {
    if (to - from >= SHORTEST / 2) continue
    const inside = from > 0 && to < fresh.length
    const stub = fresh[from] && to - from < fresh.length
    if (inside || stub) out.fill(!fresh[from], from, to)
  }
  return out
}

/**
 * Where a route sits across the street at each point. Places are eased over about 110 m in steps
 * too small to see, so a line slides sideways when its bundle changes instead of jumping.
 */
function placeInBundle(route: number, points: LngLat[], bundles: string[]) {
  let bundle = ''
  let routes: number[] = []
  const raw = bundles.map((next, i) => {
    if (next !== bundle) {
      bundle = next
      routes = next.split(',').map(Number)
    }
    const slot = Math.max(0, routes.indexOf(route)) - (routes.length - 1) / 2
    // Buses going opposite ways must agree on which side is which.
    const [ax, ay] = toMeters(points[Math.max(0, i - 6)]!)
    const [bx, by] = toMeters(points[Math.min(points.length - 1, i + 6)]!)
    const turned = bx - ax + (by - ay) * 0.9 < 0
    return { slot: turned ? -slot : slot, sharing: routes.length }
  })
  const reach = Math.round(55 / SAMPLE)
  const eased = (pick: (value: (typeof raw)[number]) => number, step: number) => {
    const sums = [0]
    for (const value of raw) sums.push(sums.at(-1)! + pick(value))
    return raw.map((_, i) => {
      const from = Math.max(0, i - reach)
      const to = Math.min(raw.length, i + reach + 1)
      return Math.round((sums[to]! - sums[from]!) / (to - from) / step) * step
    })
  }
  return { slots: eased((v) => v.slot, 0.05), sharing: eased((v) => v.sharing, 0.25) }
}

/** One point for each place people wait, at the platform nearest the middle of them. */
export function stopPoints(network: Network, areas: StopAreas): FeatureCollection<Point> {
  const platforms: LngLat[][] = areas.names.map(() => [])
  network.stops.forEach((stop, i) => platforms[areas.ofStop[i]!]!.push(stop.position))
  return {
    type: 'FeatureCollection',
    features: platforms.map((points, area) => {
      const middle = [0, 1].map(
        (i) => points.reduce((sum, p) => sum + p[i]!, 0) / points.length,
      ) as LngLat
      const spread = Math.max(...points.map((p) => distance(p, middle)))
      const nearest = [...points].sort((a, b) => distance(a, middle) - distance(b, middle))[0]!
      return {
        type: 'Feature',
        id: area,
        properties: { name: areas.names[area]! },
        geometry: { type: 'Point', coordinates: spread > 60 ? nearest : middle },
      }
    }),
  }
}
