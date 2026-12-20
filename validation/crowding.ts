import { readFileSync } from 'node:fs'
import type { Dataset, Scenario } from '../src/core/scenario.ts'
import { reportRow } from '../src/core/variants.ts'

/** How full buses were, in the words the live feed uses. */
export type Level = 'empty' | 'manySeats' | 'fewSeats' | 'standing' | 'crushed' | 'full'
export type Crowding = Partial<Record<Level, number>>

const SEATS = { standard: 37, articulated: 52 }

/** MTD does not publish its cutoffs, so these follow the plain meaning of each label. */
function levelOf(onboard: number, articulated: boolean, capacity: number): Level {
  const seats = articulated ? SEATS.articulated : SEATS.standard
  if (onboard <= seats * 0.1) return 'empty'
  if (onboard <= seats * 0.6) return 'manySeats'
  if (onboard <= seats) return 'fewSeats'
  if (onboard < capacity * 0.9) return 'standing'
  return 'full'
}

/** Minutes that simulated buses spent at each level, keyed by route and hour. */
export function simulatedCrowding(
  data: Dataset,
  { day, result }: Scenario,
): Record<string, Crowding> {
  const out: Record<string, Crowding> = {}
  day.trips.forEach((trip, t) => {
    const { variant } = data.network.patterns[trip.pattern]!
    const articulated = trip.capacity === data.assumptions.seatedAndStanding60ft.value
    for (let v = result.tripOffsets[t]!; v < result.tripOffsets[t + 1]! - 1; v++) {
      const key = `${variant}|${Math.floor(result.arrive[v]! / 3600) % 24}`
      const level = levelOf(result.onboard[v]!, articulated, trip.capacity)
      const counts = (out[key] ??= {})
      counts[level] = (counts[level] ?? 0) + (result.arrive[v + 1]! - result.arrive[v]!) / 60
    }
  })
  return out
}

export function observedCrowding(date: string): Record<string, Crowding> {
  return JSON.parse(readFileSync(`data/reference/observed-crowding-${date}.json`, 'utf8'))
}

export function total(
  crowding: Record<string, Crowding>,
  keep: (route: string, hour: number) => boolean,
): Crowding {
  const sum: Crowding = {}
  for (const [key, counts] of Object.entries(crowding)) {
    const [variant, hour] = key.split('|') as [string, string]
    if (
      !keep(
        reportRow(variant, () => true),
        Number(hour),
      )
    )
      continue
    for (const [level, n] of Object.entries(counts) as [Level, number][])
      sum[level] = (sum[level] ?? 0) + n
  }
  return sum
}

export function shareAtLeast(crowding: Crowding, from: Level): number {
  const order: Level[] = ['empty', 'manySeats', 'fewSeats', 'standing', 'crushed', 'full']
  const all = order.reduce((sum, level) => sum + (crowding[level] ?? 0), 0)
  const above = order
    .slice(order.indexOf(from))
    .reduce((sum, level) => sum + (crowding[level] ?? 0), 0)
  return all ? above / all : 0
}
