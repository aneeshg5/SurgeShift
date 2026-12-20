import { readFileSync } from 'node:fs'
import type { RouteTarget } from '../src/core/places.ts'
import type { Network } from '../src/core/network.ts'
import { weekday } from '../src/core/time.ts'
import { dayKind, reportRow } from '../src/core/variants.ts'
import { field, readCsv } from './csv.ts'

const REPORT_MONTH = '2026-09'

export interface TargetReport {
  /** Scheduled hours divided by reported hours, for every row. Near 1 means the match is right. */
  hours: Record<string, number>
}

/** Average rides per day on every route, from MTD's September 2026 report. */
export function buildTargets(network: Network): { targets: RouteTarget[]; report: TargetReport } {
  const rows = readCsv(readFileSync(`data/reference/ridership-${REPORT_MONTH}.csv`, 'utf8'))
  const keys = new Set(rows.map((r) => `${field(r, 'day_type')}|${field(r, 'variant')}`))
  const days = { Weekday: 0, Saturday: 0, Sunday: 0 }
  const scheduled = new Map<string, number>()
  for (const [date, dayType] of Object.entries(network.calendar)) {
    if (!date.startsWith(REPORT_MONTH)) continue
    const kind = dayKind(weekday(date))
    days[kind]++
    for (const index of network.dayTypes[dayType]!) {
      const trip = network.trips[index]!
      const { variant } = network.patterns[trip.pattern]!
      const key = `${kind}|${reportRow(variant, (row) => keys.has(`${kind}|${row}`))}`
      if (!keys.has(key)) throw new Error(`No ridership row for ${kind} ${variant}`)
      const seconds = network.profiles[trip.profile]!.arrive.at(-1)!
      scheduled.set(key, (scheduled.get(key) ?? 0) + seconds / 3600)
    }
  }

  const report: TargetReport = { hours: {} }
  const targets = rows.map((row): RouteTarget => {
    const dayType = field(row, 'day_type') as RouteTarget['dayType']
    const variant = field(row, 'variant')
    const key = `${dayType}|${variant}`
    const ratio = (scheduled.get(key) ?? 0) / Number(field(row, 'revenue_hours'))
    report.hours[key] = Math.round(ratio * 100) / 100
    return {
      dayType,
      variant,
      ridesPerDay: Math.round((Number(field(row, 'passengers')) / days[dayType]) * 10) / 10,
      factor: 1,
    }
  })
  return { targets, report }
}
