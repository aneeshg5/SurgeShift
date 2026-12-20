import { readFileSync } from 'node:fs'
import { distance, type LngLat } from '../src/core/geo.ts'
import type { Stop } from '../src/core/network.ts'
import type { Building, StopAccess } from '../src/core/places.ts'
import { field, readCsv } from './csv.ts'

interface Block {
  position: LngLat
  students: number
  residents: number
  jobs: number
}

/** Nearer places count more; the weight halves at about 235 m and ends at `reach`. */
export function walkWeight(meters: number, reach: number): number {
  return meters > reach ? 0 : Math.exp(-((meters / (reach * 0.63)) ** 2))
}

/** Census blocks with residents, college students and jobs. */
function readBlocks(): Block[] {
  const blocks = JSON.parse(readFileSync('data/raw/census-2020-blocks.json', 'utf8')) as {
    features: {
      attributes: { GEOID: string; INTPTLAT: string; INTPTLON: string; POP100: number }
    }[]
  }
  const jobs = new Map(
    readCsv(readFileSync('data/raw/lodes-2024-wac-champaign.csv', 'utf8')).map((row) => [
      field(row, 'w_geocode'),
      Number(field(row, 'C000')),
    ]),
  )
  // ACS table B14007: column 17 is undergraduates, 18 is graduate and professional students.
  const studentShare = new Map(
    readCsv(readFileSync('data/raw/acs-2024-b14007-champaign.psv', 'utf8'), '|').map((row) => {
      const students = Number(field(row, 'B14007_E017')) + Number(field(row, 'B14007_E018'))
      const people = Number(field(row, 'B14007_E001'))
      return [field(row, 'GEO_ID').slice(-12), people > 0 ? students / people : 0]
    }),
  )
  return blocks.features.map(({ attributes: a }) => {
    const people = Number(a.POP100)
    const students = people * (studentShare.get(a.GEOID.slice(0, 12)) ?? 0)
    return {
      position: [Number(a.INTPTLON), Number(a.INTPTLAT)],
      students,
      residents: people - students,
      jobs: jobs.get(a.GEOID) ?? 0,
    }
  })
}

const UNIVERSITY_BLOCK_JOBS = 5000

/**
 * The census books nearly all university jobs at one address, First and Gregory. This moves them to
 * the buildings where classes meet, in proportion to class seats.
 */
function spreadUniversityJobs(blocks: Block[], buildings: Building[]): Block[] {
  const seats = buildings.map((b) => b.classes.reduce((sum, c) => sum + c.students, 0))
  const allSeats = seats.reduce((sum, n) => sum + n, 0)
  const university = blocks.filter((b) => b.jobs > UNIVERSITY_BLOCK_JOBS)
  const jobs = university.reduce((sum, b) => sum + b.jobs, 0)
  return [
    ...blocks.map((b) => (university.includes(b) ? { ...b, jobs: 0 } : b)),
    ...buildings.map((b, i) => ({
      position: b.position,
      students: 0,
      residents: 0,
      jobs: (jobs * seats[i]!) / allSeats,
    })),
  ]
}

export function buildStopAccess(stops: Stop[], buildings: Building[], reach: number): StopAccess[] {
  const blocks = spreadUniversityJobs(readBlocks(), buildings).filter(
    (b) => b.students + b.residents + b.jobs > 0,
  )
  return stops.map(({ position }) => {
    const access: StopAccess = { students: 0, residents: 0, jobs: 0, buildings: [] }
    for (const block of blocks) {
      const weight = walkWeight(distance(position, block.position), reach)
      access.students += weight * block.students
      access.residents += weight * block.residents
      access.jobs += weight * block.jobs
    }
    buildings.forEach((building, i) => {
      const weight = walkWeight(distance(position, building.position), reach)
      if (weight > 0.02) access.buildings.push([i, Math.round(weight * 1000) / 1000])
    })
    access.students = Math.round(access.students)
    access.residents = Math.round(access.residents)
    access.jobs = Math.round(access.jobs)
    return access
  })
}
