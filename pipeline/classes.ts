import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { XMLParser } from 'fast-xml-parser'
import type { LngLat } from '../src/core/geo.ts'
import type { Building, ClassBlock } from '../src/core/places.ts'

/** Typical section sizes. The course catalog does not publish enrollment. */
const SECTION_SIZE: Record<string, number> = {
  Lecture: 90,
  'Lecture-Discussion': 32,
  'Discussion/Recitation': 24,
  Laboratory: 18,
  'Laboratory-Discussion': 22,
  Quiz: 24,
  Studio: 16,
  Seminar: 14,
  Conference: 14,
  Practice: 12,
}
const DEFAULT_SIZE = 12
/** Used for the few sections listed without dates. */
const FIRST_DAY = '08-24-26'
const LAST_DAY = '12-09-26'
const DAY_LETTERS = 'MTWRF'

interface Meeting {
  start?: string
  end?: string
  daysOfTheWeek?: string
  roomNumber?: string
  buildingName?: string
  type?: string | { '#text': string }
}

interface Section {
  startDate?: string
  endDate?: string
  meetings?: { meeting?: Meeting[] }
}

function findSections(node: unknown, found: Section[] = []): Section[] {
  if (Array.isArray(node)) for (const item of node) findSections(item, found)
  else if (node && typeof node === 'object') {
    for (const [name, value] of Object.entries(node)) {
      if (name === 'detailedSection') found.push(...(value as Section[]))
      else findSections(value, found)
    }
  }
  return found
}

function clock(text: string | undefined): number | undefined {
  const match = /^(\d\d):(\d\d)(AM|PM)$/.exec(text?.trim() ?? '')
  if (!match) return undefined
  const hour = (Number(match[1]) % 12) + (match[3] === 'PM' ? 12 : 0)
  return hour * 3600 + Number(match[2]) * 60
}

function isoDate(text: string): string {
  return text.replace(/^(\d\d)-(\d\d)-(\d\d)Z?$/, '20$3-$1-$2')
}

export interface ClassReport {
  meetings: number
  counted: number
  /** Meetings in places we could not put on the map, by the registrar's name. */
  unplaced: Record<string, number>
}

export function buildClasses(directory: string): { buildings: Building[]; report: ClassReport } {
  const aliases = JSON.parse(readFileSync('data/reference/building-names.json', 'utf8'))
  const osm = JSON.parse(readFileSync('data/raw/osm-buildings.json', 'utf8')) as {
    elements: {
      tags: Record<string, string>
      lat?: number
      lon?: number
      center?: { lat: number; lon: number }
    }[]
  }
  const positions = new Map<string, LngLat>()
  for (const { tags, lat, lon, center } of osm.elements) {
    const at = center ?? { lat: lat!, lon: lon! }
    if (tags.name && !positions.has(tags.name)) positions.set(tags.name, [at.lon, at.lat])
  }

  const parser = new XMLParser({
    removeNSPrefix: true,
    parseTagValue: false,
    isArray: (name) => name === 'detailedSection' || name === 'meeting',
  })
  const report: ClassReport = { meetings: 0, counted: 0, unplaced: {} }
  const rooms = new Map<string, { building: string; block: ClassBlock }>()
  for (const file of readdirSync(directory).sort()) {
    const tree: unknown = parser.parse(readFileSync(join(directory, file), 'utf8'))
    for (const section of findSections(tree)) {
      for (const meeting of section.meetings?.meeting ?? []) {
        const start = clock(meeting.start)
        const end = clock(meeting.end)
        const name = meeting.buildingName?.trim()
        if (start === undefined || end === undefined || !name) continue
        report.meetings++
        const building: string = aliases[name.replace(/&amp;/g, '&')] ?? name
        if (!positions.has(building)) {
          report.unplaced[name] = (report.unplaced[name] ?? 0) + 1
          continue
        }
        const type = typeof meeting.type === 'object' ? meeting.type['#text'] : meeting.type
        const students = SECTION_SIZE[type ?? ''] ?? DEFAULT_SIZE
        let days = 0
        for (const letter of meeting.daysOfTheWeek ?? '') {
          const bit = DAY_LETTERS.indexOf(letter)
          if (bit >= 0) days |= 1 << bit
        }
        const firstDate = isoDate(section.startDate || FIRST_DAY)
        const lastDate = isoDate(section.endDate || LAST_DAY)
        // Cross-listed courses appear once per department but fill one room.
        const key = [building, meeting.roomNumber, days, start, firstDate].join('|')
        const known = rooms.get(key)
        if (known) known.block.students = Math.max(known.block.students, students)
        else
          rooms.set(key, { building, block: { days, start, end, firstDate, lastDate, students } })
        report.counted++
      }
    }
  }

  const buildings = new Map<string, Map<string, ClassBlock>>()
  for (const { building, block } of rooms.values()) {
    const blocks = buildings.get(building) ?? new Map<string, ClassBlock>()
    const key = [block.days, block.start, block.end, block.firstDate, block.lastDate].join('|')
    const same = blocks.get(key)
    if (same) same.students += block.students
    else blocks.set(key, { ...block })
    buildings.set(building, blocks)
  }
  return {
    report,
    buildings: [...buildings].map(([name, blocks]) => ({
      name,
      position: positions.get(name)!.map((v) => Math.round(v * 1e6) / 1e6) as LngLat,
      classes: [...blocks.values()].sort((a, b) => a.start - b.start),
    })),
  }
}
