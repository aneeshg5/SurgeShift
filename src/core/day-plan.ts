import { crowdedHours } from './crowding.ts'
import type { ExtraBus } from './extra-bus.ts'
import { runPlan, SHIFT_HOURS, WORTHWHILE, type PlanOutcome } from './planner.ts'
import { runDay, type Dataset, type Scenario } from './scenario.ts'
import { HOUR, MINUTE } from './time.ts'

/** Random versions of the day used to choose a plan. Version 1 is the one the app replays. */
export const PLANNING_VERSIONS = [1, 2, 3, 4]
/** Versions the plan has never seen. Every result we report comes from these. */
export const TEST_VERSIONS = [11, 12, 13, 14, 15, 16, 17, 18]

const CANDIDATES = 10
/** The most buses a plan may add. MTD's number of spare buses and drivers is not public. */
export const MOST_BUSES = 6

export const versionsOf = (data: Dataset, date: string, seeds: number[]): Scenario[] =>
  seeds.map((seed) => runDay(data, date, seed))

const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length

/**
 * Chooses extra buses one at a time. Each is the one that saves the most waiting per paid hour on
 * average across the planning versions. Stops when no bus is worth it, or at `most` buses.
 */
export function planDay(data: Dataset, versions: Scenario[], most: number): ExtraBus[] {
  const plan: ExtraBus[] = []
  let current = versions.map((version) => runPlan(data, version, plan))
  while (plan.length < most) {
    const leftBehind = new Map<string, { variant: string; hour: number; count: number }>()
    for (const { trips, result } of current) {
      for (const { variant, hour, leftBehind: count } of crowdedHours(
        data.network,
        trips,
        result,
      )) {
        const key = `${variant}@${hour}`
        const entry = leftBehind.get(key) ?? { variant, hour, count: 0 }
        entry.count += count
        leftBehind.set(key, entry)
      }
    }
    const worst = [...leftBehind.values()].sort((a, b) => b.count - a.count).slice(0, CANDIDATES)
    let best: { bus: ExtraBus; value: number; outcomes: PlanOutcome[] } | undefined
    for (const { variant, hour } of worst) {
      const bus: ExtraBus = {
        id: `plan-${plan.length + 1}`,
        variant,
        start: hour * HOUR - 30 * MINUTE,
        hours: SHIFT_HOURS,
        size: 'standard',
      }
      const outcomes = versions.map((version) => runPlan(data, version, [...plan, bus]))
      const { paidHours } = outcomes[0]!.services.at(-1)!
      if (paidHours === 0) continue
      const saved = mean(
        outcomes.map((o, i) => current[i]!.after.totalWaitHours - o.after.totalWaitHours),
      )
      const value = saved / paidHours
      if (value >= WORTHWHILE && (!best || value > best.value)) best = { bus, value, outcomes }
    }
    if (!best) break
    plan.push(best.bus)
    current = best.outcomes
  }
  return plan
}

/**
 * The same number of buses placed by a simple rule instead: the three routes with the most riders
 * per trip, each at its own busiest hours. Shows how much choosing by simulation adds.
 */
export function planByRule(data: Dataset, versions: Scenario[], count: number): ExtraBus[] {
  const routes = new Map<string, { trips: number; byHour: number[] }>()
  for (const { day, result } of versions) {
    const variantOf = (trip: number) => data.network.patterns[day.trips[trip]!.pattern]!.variant
    day.trips.forEach((_, trip) => {
      const route = routes.get(variantOf(trip)) ?? {
        trips: 0,
        byHour: Array(30).fill(0) as number[],
      }
      route.trips++
      routes.set(variantOf(trip), route)
    })
    result.riderTrip.forEach((trip, rider) => {
      if (trip < 0) return
      routes.get(variantOf(trip))!.byHour[Math.floor(result.boardedAt[rider]! / HOUR)]!++
    })
  }
  const total = (hours: number[]) => hours.reduce((sum, n) => sum + n, 0)
  const busiest = [...routes]
    .filter(([, { trips }]) => trips >= 10 * versions.length)
    .sort(([, a], [, b]) => total(b.byHour) / b.trips - total(a.byHour) / a.trips)
    .slice(0, 3)
    .map(([variant, { byHour }]) => {
      const inShift = byHour.map((_, hour) => total(byHour.slice(hour, hour + SHIFT_HOURS)))
      return { variant, start: inShift.indexOf(Math.max(...inShift)) * HOUR }
    })
  return Array.from({ length: count }, (_, i) => ({
    id: `rule-${i + 1}`,
    ...busiest[i % busiest.length]!,
    hours: SHIFT_HOURS,
    size: 'standard',
  }))
}

export interface Expected {
  passedUp: number
  gaveUp: number
  meanWait: number
  totalWaitHours: number
}

/** Average results of a plan over several versions of the day, with and without it. */
export function expectedResults(data: Dataset, versions: Scenario[], buses: ExtraBus[]) {
  const outcomes = versions.map((version) => runPlan(data, version, buses))
  const average = (which: 'before' | 'after'): Expected => ({
    passedUp: mean(outcomes.map((o) => o[which].passedUp)),
    gaveUp: mean(outcomes.map((o) => o[which].gaveUp)),
    meanWait: mean(outcomes.map((o) => o[which].meanWait)),
    totalWaitHours: mean(outcomes.map((o) => o[which].totalWaitHours)),
  })
  const passedUpChange = outcomes
    .map((o) => o.after.passedUp / o.before.passedUp - 1)
    .sort((a, b) => a - b)
  return {
    current: average('before'),
    plan: average('after'),
    /** Smallest and largest change in riders passed up, as shares. */
    range: [passedUpChange[0]!, passedUpChange.at(-1)!] as [number, number],
    cost: outcomes[0]!.cost,
  }
}
