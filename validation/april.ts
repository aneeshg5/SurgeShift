import { readFileSync } from 'node:fs'
import { field, readCsv } from '../pipeline/csv.ts'
import type { Dataset } from '../src/core/scenario.ts'

const WEEKDAYS_IN_APRIL = 22

/**
 * The observed day is a Monday in April, when fewer people rode than in September. This swaps in
 * April's own ridership, row by row, so the comparison is about the model and not the season.
 */
export function withAprilRidership(data: Dataset): Dataset {
  const april = new Map<string, number>()
  for (const row of readCsv(readFileSync('data/reference/ridership-2026-04.csv', 'utf8'))) {
    if (field(row, 'day_type') !== 'Weekday') continue
    const name = field(row, 'variant')
    april.set(name, (april.get(name) ?? 0) + Number(field(row, 'passengers')) / WEEKDAYS_IN_APRIL)
  }
  const rowOf = (variant: string) => variant.replace('LATE NIGHT', 'EVENING')
  const september = new Map<string, number>()
  const weekdays = data.targets.filter((t) => t.dayType === 'Weekday')
  for (const t of weekdays) {
    september.set(rowOf(t.variant), (september.get(rowOf(t.variant)) ?? 0) + t.ridesPerDay)
  }
  return {
    ...data,
    targets: weekdays.map((t) => {
      const now = april.get(rowOf(t.variant))
      // 17 Cherry started after April. Its demand stays as it is and is left out of comparisons.
      const ratio = now === undefined ? 1 : now / september.get(rowOf(t.variant))!
      return { ...t, ridesPerDay: t.ridesPerDay * ratio }
    }),
  }
}
