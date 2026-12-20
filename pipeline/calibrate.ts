import { writeFileSync } from 'node:fs'
import type { DayKind } from '../src/core/variants.ts'
import { reportRow } from '../src/core/variants.ts'
import { runDay } from '../src/core/scenario.ts'
import { loadDataset } from './dataset.ts'

/**
 * Riders take whichever bus comes first, so some of the demand placed on one route ends up on
 * another. This adjusts the demand on each route until simulated rides match MTD's monthly report.
 * It uses the report and nothing else. Crowding and delay data stay out of it.
 */
const ROUNDS = 8
const DAYS: Record<DayKind, string[]> = {
  Weekday: ['2026-09-09', '2026-09-15', '2026-09-17', '2026-09-21', '2026-09-25'],
  // All four Saturdays. Two had football games, and MTD's count includes those riders.
  Saturday: ['2026-09-05', '2026-09-12', '2026-09-19', '2026-09-26'],
  Sunday: ['2026-09-13', '2026-09-20'],
}

const data = loadDataset()
for (const target of data.targets) target.factor = 1
// Average days: switch off day-to-day variation while fitting.
data.assumptions.dailyDemandSpread.value = 0

for (let round = 1; round <= ROUNDS; round++) {
  let worst = 0
  let error = 0
  let total = 0
  for (const kind of Object.keys(DAYS) as DayKind[]) {
    const rows = new Map(data.targets.filter((t) => t.dayType === kind).map((t) => [t.variant, t]))
    const rides = new Map<string, number>()
    for (const date of DAYS[kind]) {
      const { day, result } = runDay(data, date)
      for (const trip of result.riderTrip) {
        if (trip < 0) continue
        const { variant } = data.network.patterns[day.trips[trip]!.pattern]!
        const row = reportRow(variant, (name) => rows.has(name))
        rides.set(row, (rides.get(row) ?? 0) + 1 / DAYS[kind].length)
      }
    }
    for (const [name, target] of rows) {
      const ratio = target.ridesPerDay / Math.max(1, rides.get(name) ?? 0)
      worst = Math.max(worst, Math.abs(1 / ratio - 1))
      error += Math.abs((rides.get(name) ?? 0) - target.ridesPerDay)
      total += target.ridesPerDay
      if (round < ROUNDS) {
        target.factor =
          Math.round(Math.min(8, Math.max(0.1, target.factor * ratio ** 0.8)) * 1000) / 1000
      }
    }
  }
  console.log(
    `Round ${round}: off by ${((100 * error) / total).toFixed(1)}% of rides, worst row ${(100 * worst).toFixed(0)}%`,
  )
}
writeFileSync('public/data/targets.json', JSON.stringify(data.targets))
