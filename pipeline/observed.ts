import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import GtfsRealtime from 'gtfs-realtime-bindings'

/**
 * Reads archived weekdays of MTD's live feed and records two things per route: how many of its
 * buses were 60-foot ones, and how full the buses said they were. Bus sizes come from the first day
 * and feed the simulator. Crowding is only ever used to check it.
 */
const DAYS = ['2026-04-27', '2026-04-29', '2026-04-23']
const SAMPLE_EVERY_SECONDS = 120
/** Fleet numbers of MTD's 60-foot buses. */
const ARTICULATED: [number, number][] = [
  [2017, 2022],
  [2101, 2105],
  [2260, 2263],
  [2364, 2367],
]
const LEVELS: Record<number, string> = {
  0: 'empty',
  1: 'manySeats',
  2: 'fewSeats',
  3: 'standing',
  4: 'crushed',
  5: 'full',
}

const { FeedMessage } = GtfsRealtime.transit_realtime

function readDay(date: string) {
  const source = `data/raw/bus-positions-${date}`
  const buses = new Map<string, { articulated: number; all: number }>()
  const crowding: Record<string, Record<string, number>> = {}
  let lastSample = 0
  for (const file of readdirSync(source).sort()) {
    const bytes = gunzipSync(readFileSync(`${source}/${file}`))
    for (let at = 0; at + 4 <= bytes.length;) {
      const length = bytes.readUInt32BE(at)
      const body = bytes.subarray(at + 4, at + 4 + length)
      at += 4 + length
      const message = FeedMessage.decode(body)
      const time = Number(message.header.timestamp)
      if (time - lastSample < SAMPLE_EVERY_SECONDS) continue
      lastSample = time
      for (const { vehicle } of message.entity) {
        const route = vehicle?.trip?.routeId
        if (!vehicle || !route) continue
        const number = Number(vehicle.vehicle?.id)
        const seen = buses.get(route) ?? { articulated: 0, all: 0 }
        seen.all++
        if (ARTICULATED.some(([from, to]) => number >= from && number <= to)) seen.articulated++
        buses.set(route, seen)
        const level = LEVELS[vehicle.occupancyStatus ?? 0] ?? 'empty'
        const hour = (new Date(time * 1000).getUTCHours() + 19) % 24
        const key = `${route}|${hour}`
        const counts = (crowding[key] ??= {})
        counts[level] = (counts[level] ?? 0) + 1
      }
    }
  }
  return { buses, crowding }
}

DAYS.forEach((date, i) => {
  const { buses, crowding } = readDay(date)
  writeFileSync(`data/reference/observed-crowding-${date}.json`, `${JSON.stringify(crowding)}\n`)
  if (i > 0) return
  const share = Object.fromEntries(
    [...buses]
      .sort()
      .map(([route, { articulated, all }]) => [route, Math.round((articulated / all) * 100) / 100]),
  )
  writeFileSync('data/reference/articulated-share.json', `${JSON.stringify(share, null, 2)}\n`)
})
