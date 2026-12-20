import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { buildStopAccess } from './access.ts'
import { buildClasses } from './classes.ts'
import { buildGames } from './games.ts'
import { RoadGraph } from './roads.ts'
import { buildTargets } from './targets.ts'
import { buildTimetable } from './timetable.ts'

function publish(name: string, value: unknown): void {
  const json = JSON.stringify(value)
  writeFileSync(`public/data/${name}.json`, json)
  const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`
  console.log(`${name}.json  ${kb(json.length)}, ${kb(gzipSync(json).length)} compressed`)
}

mkdirSync('public/data', { recursive: true })
const assumptions = JSON.parse(readFileSync('data/assumptions.json', 'utf8'))

const roads = new RoadGraph('data/raw/osm-roads.json')
const timetable = buildTimetable('data/raw/mtd-gtfs-fall-2026.zip', roads)
const classes = buildClasses('data/raw/classes-fall-2026')
const targets = buildTargets(timetable.network)

publish('network', timetable.network)
publish('places', {
  buildings: classes.buildings,
  stopAccess: buildStopAccess(
    timetable.network.stops,
    classes.buildings,
    assumptions.walkCatchmentMeters.value,
  ),
  games: buildGames(),
})
publish('targets', targets.targets)
publish('assumptions', assumptions)
publish('bus-sizes', JSON.parse(readFileSync('data/reference/articulated-share.json', 'utf8')))
writeFileSync(
  'data/build-report.json',
  `${JSON.stringify({ timetable: timetable.report, classes: classes.report, targets: targets.report }, null, 2)}\n`,
)
