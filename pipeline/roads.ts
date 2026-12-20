import { readFileSync } from 'node:fs'
import { distance, toMeters, type LngLat } from '../src/core/geo.ts'

interface OsmWay {
  type: string
  geometry?: { lat: number; lon: number }[]
  tags?: Record<string, string>
}

interface Edge {
  to: string
  /** Length in meters, made longer for streets a bus would avoid. */
  cost: number
}

const NOT_FOR_BUSES = new Set([
  'footway',
  'cycleway',
  'path',
  'steps',
  'pedestrian',
  'track',
  'bridleway',
  'corridor',
  'construction',
  'proposed',
  'elevator',
  'platform',
])
/** Parking aisles and driveways count as this many times longer. */
const AVOID: Record<string, number> = { parking_aisle: 6, driveway: 2.5, 'drive-through': 10 }
/** Extra meters for leaving in the direction the bus is not facing. */
const TURN_AROUND = 1500
const GRID = 60
const key = (point: LngLat) => `${point[0].toFixed(7)},${point[1].toFixed(7)}`

/** Drivable streets from OpenStreetMap, used to repair gaps in published route lines. */
export class RoadGraph {
  private readonly positions = new Map<string, LngLat>()
  private readonly edges = new Map<string, Edge[]>()
  private readonly segments: { a: LngLat; b: LngLat; oneway: boolean }[] = []

  constructor(path: string) {
    const { elements } = JSON.parse(readFileSync(path, 'utf8')) as { elements: OsmWay[] }
    for (const way of elements) {
      const kind = way.tags?.highway
      if (!way.geometry || !kind || NOT_FOR_BUSES.has(kind)) continue
      const line = way.geometry.map((p): LngLat => [p.lon, p.lat])
      if (way.tags?.oneway === '-1') line.reverse()
      const oneway =
        ['yes', '1', 'true', '-1'].includes(way.tags?.oneway ?? '') ||
        way.tags?.junction === 'roundabout'
      for (let i = 1; i < line.length; i++)
        this.addSegment(line[i - 1]!, line[i]!, oneway, AVOID[way.tags?.service ?? ''] ?? 1)
    }
  }

  private addSegment(a: LngLat, b: LngLat, oneway: boolean, weight: number): void {
    this.segments.push({ a, b, oneway })
    this.connect(a, b, weight)
    if (!oneway) this.connect(b, a, weight)
  }

  private connect(from: LngLat, to: LngLat, weight: number): void {
    this.positions.set(key(from), from)
    this.positions.set(key(to), to)
    const list = this.edges.get(key(from)) ?? []
    list.push({ to: key(to), cost: distance(from, to) * weight })
    this.edges.set(key(from), list)
  }

  private snap(point: LngLat): { at: LngLat; a: LngLat; b: LngLat; oneway: boolean } {
    const [px, py] = toMeters(point)
    let best = Infinity
    let result: { at: LngLat; a: LngLat; b: LngLat; oneway: boolean } | undefined
    for (const { a, b, oneway } of this.segments) {
      const [ax, ay] = toMeters(a)
      const [bx, by] = toMeters(b)
      const squared = (bx - ax) ** 2 + (by - ay) ** 2
      if (squared === 0) continue
      const t = Math.min(1, Math.max(0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / squared))
      const off = Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay))
      if (off < best) {
        best = off
        result = { at: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], a, b, oneway }
      }
    }
    if (!result || best > 60) throw new Error(`No street within 60 m of ${point.join(', ')}`)
    return result
  }

  /** Distance to the nearest drivable street, or Infinity beyond `limit` meters. */
  distanceToStreet(point: LngLat, limit: number): number {
    const [x, y] = toMeters(point)
    let best = Infinity
    for (const index of this.segmentsNear(x, y)) {
      const { a, b } = this.segments[index]!
      const [ax, ay] = toMeters(a)
      const [bx, by] = toMeters(b)
      const squared = (bx - ax) ** 2 + (by - ay) ** 2
      const t = squared === 0 ? 0 : ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / squared
      const u = Math.min(1, Math.max(0, t))
      best = Math.min(best, Math.hypot(x - ax - u * (bx - ax), y - ay - u * (by - ay)))
    }
    return best <= limit ? best : Infinity
  }

  private grid: Map<string, number[]> | undefined

  private segmentsNear(x: number, y: number): number[] {
    if (!this.grid) {
      const grid = (this.grid = new Map<string, number[]>())
      this.segments.forEach(({ a, b }, index) => {
        const [ax, ay] = toMeters(a)
        const [bx, by] = toMeters(b)
        for (
          let i = Math.floor(Math.min(ax, bx) / GRID) - 1;
          i <= Math.max(ax, bx) / GRID + 1;
          i++
        ) {
          for (
            let j = Math.floor(Math.min(ay, by) / GRID) - 1;
            j <= Math.max(ay, by) / GRID + 1;
            j++
          ) {
            const list = grid.get(`${i},${j}`)
            if (list) list.push(index)
            else grid.set(`${i},${j}`, [index])
          }
        }
      })
    }
    return this.grid.get(`${Math.floor(x / GRID)},${Math.floor(y / GRID)}`) ?? []
  }

  /**
   * Shortest drivable path between two points, following every bend in the street. `cameFrom` is
   * a point the bus has just passed; it will not turn around in the street unless it has to.
   */
  path(from: LngLat, to: LngLat, cameFrom?: LngLat): LngLat[] {
    const start = this.snap(from)
    const end = this.snap(to)
    const sameSegment = start.a === end.a && start.b === end.b
    const forward = distance(start.a, end.at) >= distance(start.a, start.at)
    const turnCost = (next: LngLat): number => {
      if (!cameFrom) return 0
      const [px, py] = toMeters(cameFrom)
      const [x, y] = toMeters(start.at)
      const [nx, ny] = toMeters(next)
      return (x - px) * (nx - x) + (y - py) * (ny - y) < 0 ? TURN_AROUND : 0
    }
    if (sameSegment && (forward || !start.oneway) && turnCost(end.at) === 0)
      return [start.at, end.at]

    const cost = new Map<string, number>()
    const previous = new Map<string, string>()
    const open = new Set<string>()
    const relax = (node: string, value: number, via?: string) => {
      if (value >= (cost.get(node) ?? Infinity)) return
      cost.set(node, value)
      if (via) previous.set(node, via)
      open.add(node)
    }
    relax(key(start.b), distance(start.at, start.b) + turnCost(start.b))
    if (!start.oneway) relax(key(start.a), distance(start.at, start.a) + turnCost(start.a))

    const exits = new Map([[key(end.a), distance(end.a, end.at)]])
    if (!end.oneway) exits.set(key(end.b), distance(end.b, end.at))
    let bestExit: string | undefined
    let bestTotal = Infinity
    while (open.size > 0) {
      let node = ''
      let lowest = Infinity
      for (const candidate of open) {
        const value = cost.get(candidate)!
        if (value < lowest) [node, lowest] = [candidate, value]
      }
      if (lowest >= bestTotal) break
      open.delete(node)
      const exit = exits.get(node)
      if (exit !== undefined && lowest + exit < bestTotal)
        [bestExit, bestTotal] = [node, lowest + exit]
      for (const edge of this.edges.get(node) ?? []) relax(edge.to, lowest + edge.cost, node)
    }
    if (!bestExit) throw new Error(`No drivable path from ${from.join(', ')} to ${to.join(', ')}`)

    const line: LngLat[] = [end.at]
    for (let node: string | undefined = bestExit; node; node = previous.get(node)) {
      line.unshift(this.positions.get(node)!)
    }
    return [start.at, ...line]
  }
}
