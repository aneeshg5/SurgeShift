import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import type { LngLat } from '../src/core/geo.ts'
import type { Network, Pattern, Route, Trip } from '../src/core/network.ts'
import { parseGtfsTime } from '../src/core/time.ts'
import { field, readCsv } from './csv.ts'
import { placeStops } from './place-stops.ts'
import { followStreets, repairLine } from './repair-line.ts'
import type { RoadGraph } from './roads.ts'

type Row = Record<string, string>

/** Returns the position of each distinct value, adding it on first sight. */
function indexer<T>() {
  const positions = new Map<string, number>()
  const items: T[] = []
  return {
    items,
    add(key: string, create: () => T): number {
      const known = positions.get(key)
      if (known !== undefined) return known
      items.push(create())
      positions.set(key, items.length - 1)
      return items.length - 1
    },
  }
}

function groupBy(rows: Row[], column: string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>()
  for (const row of rows) {
    const key = field(row, column)
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  return groups
}

const VARIANT_WORDS =
  /\s*\b(HOPPER|EVENING|LATE NIGHT|EXPRESS|LIMITED|ALT|ALTERNATE|SATURDAY|SUNDAY)\b/gi

/** "GREENHOPPER EVENING", "GREEN LATE NIGHT" and "GREEN" are all the Green route. */
export function routeFamily(routeId: string): string {
  return routeId
    .replace(/HOPPER/i, ' HOPPER')
    .replace(VARIANT_WORDS, '')
    .trim()
}

function titleCase(text: string): string {
  return text.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
}

export interface TimetableReport {
  worstStopOffset: number
  /** Trips with a single stop. Nobody can ride them, so they are left out. */
  singleStopTrips: number
  /** Stops the published line misses, by route variant. */
  repairs: Record<string, string[]>
}

export function buildTimetable(
  zipPath: string,
  roads: RoadGraph,
): { network: Network; report: TimetableReport } {
  const archive = unzipSync(readFileSync(zipPath))
  const table = (name: string): Row[] => {
    const file = archive[`${name}.txt`]
    if (!file) throw new Error(`${zipPath} has no ${name}.txt`)
    return readCsv(strFromU8(file))
  }

  const routeRows = new Map(table('routes').map((row) => [field(row, 'route_id'), row]))
  const stopRows = new Map(table('stops').map((row) => [field(row, 'stop_id'), row]))
  const shapeRows = groupBy(table('shapes'), 'shape_id')
  const timesByTrip = groupBy(table('stop_times'), 'trip_id')

  const routes = indexer<Route>()
  const stops = indexer<Network['stops'][number]>()
  const shapes = indexer<LngLat[]>()
  const patterns = indexer<Pattern>()
  const profiles = indexer<Network['profiles'][number]>()
  const trips: Trip[] = []
  const tripsByService = new Map<string, number[]>()
  const report: TimetableReport = { worstStopOffset: 0, singleStopTrips: 0, repairs: {} }

  for (const row of table('trips')) {
    const tripId = field(row, 'trip_id')
    const routeId = field(row, 'route_id')
    const times = timesByTrip
      .get(tripId)!
      .sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence))

    if (times.length < 2) {
      report.singleStopTrips++
      continue
    }

    const family = routeFamily(routeId)
    const route = routes.add(family, () => {
      const source = routeRows.get(family) ?? routeRows.get(routeId)!
      const dayNumber = Number(field(source, 'route_short_name'))
      return {
        id: family,
        number: field(source, 'route_short_name'),
        name: Number.isFinite(dayNumber) ? titleCase(family) : family,
        color: `#${field(source, 'route_color')}`,
        textColor: `#${field(source, 'route_text_color')}`,
      }
    })

    const shapeId = field(row, 'shape_id')
    const headsign = field(row, 'trip_headsign')
    const stopIds = times.map((time) => field(time, 'stop_id'))
    const pattern = patterns.add(`${routeId}|${shapeId}|${headsign}|${stopIds.join('|')}`, () => {
      const stopIndexes = stopIds.map((id) =>
        stops.add(id, () => {
          const stop = stopRows.get(id)!
          return {
            id,
            name: field(stop, 'stop_name'),
            position: [Number(stop.stop_lon), Number(stop.stop_lat)],
          }
        }),
      )
      const published = shapeRows
        .get(shapeId)!
        .sort((a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence))
        .map((p): LngLat => [Number(p.shape_pt_lon), Number(p.shape_pt_lat)])
      const positions = stopIndexes.map((i) => stops.items[i]!.position)
      const { line, missed } = repairLine(positions, followStreets(published, roads), roads)
      if (missed.length > 0) {
        const known = report.repairs[routeId] ?? []
        report.repairs[routeId] = [...new Set([...known, ...missed.map((i) => stopIds[i]!)])]
      }
      const placed = placeStops(positions, line, 60).map((place, i) => {
        if (!place) throw new Error(`${stopIds[i]} cannot be placed on ${routeId} ${shapeId}`)
        return place
      })
      report.worstStopOffset = Math.max(report.worstStopOffset, ...placed.map((p) => p.offset))
      const shape = shapes.add(JSON.stringify(line), () => line)
      return {
        route,
        variant: routeId,
        headsign,
        direction: field(row, 'direction_id') === '1' ? 1 : 0,
        shape,
        stops: stopIndexes,
        stopDistances: placed.map((p) => Math.round(p.along * 10) / 10),
      }
    })

    const start = parseGtfsTime(field(times[0]!, 'departure_time'))
    const arrive = times.map((t) => parseGtfsTime(field(t, 'arrival_time')) - start)
    const depart = times.map((t) => parseGtfsTime(field(t, 'departure_time')) - start)
    const profile = profiles.add(`${arrive.join()}|${depart.join()}`, () => ({ arrive, depart }))

    trips.push({ id: tripId, pattern, profile, block: field(row, 'block_id'), start })
    const service = field(row, 'service_id')
    const serviceTrips = tripsByService.get(service)
    if (serviceTrips) serviceTrips.push(trips.length - 1)
    else tripsByService.set(service, [trips.length - 1])
  }

  const servicesByDate = new Map<string, string[]>()
  for (const row of table('calendar_dates')) {
    if (field(row, 'exception_type') !== '1')
      throw new Error('Removed service dates are not handled')
    const date = field(row, 'date').replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')
    servicesByDate.set(date, [...(servicesByDate.get(date) ?? []), field(row, 'service_id')])
  }
  const dayTypes = indexer<number[]>()
  const calendar: Record<string, number> = {}
  for (const [date, services] of [...servicesByDate].sort()) {
    calendar[date] = dayTypes.add(services.sort().join('|'), () =>
      services
        .flatMap((service) => tripsByService.get(service) ?? [])
        .sort((a, b) => trips[a]!.start - trips[b]!.start || a - b),
    )
  }

  const version = field(table('feed_info')[0]!, 'feed_version')
  return {
    report,
    network: {
      version,
      routes: routes.items,
      stops: stops.items,
      shapes: shapes.items,
      patterns: patterns.items,
      profiles: profiles.items,
      trips,
      dayTypes: dayTypes.items,
      calendar,
    },
  }
}
