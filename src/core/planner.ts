import { crowdedHours } from './crowding.ts'
import { scheduleExtraBus, type ExtraBus, type ExtraService } from './extra-bus.ts'
import { runDay, type Dataset, type Scenario } from './scenario.ts'
import { simulate, type SimulationResult } from './simulator.ts'
import { summarize, type DaySummary } from './summary.ts'
import { HOUR, MINUTE } from './time.ts'

export interface PlanOutcome {
  buses: ExtraBus[]
  services: ExtraService[]
  result: SimulationResult
  trips: Scenario['day']['trips']
  before: DaySummary
  after: DaySummary
  cost: number
}

/** Replays the same day with the same riders and the added buses. */
export function runPlan(data: Dataset, scenario: Scenario, buses: ExtraBus[]): PlanOutcome {
  const { day, areas, riders, settings } = scenario
  const trips = [...day.trips]
  const services = buses.map((bus) => {
    const service = scheduleExtraBus(data.network, { ...day, trips }, bus, data.assumptions)
    trips.push(...service.trips)
    return service
  })
  const result = buses.length
    ? simulate(data.network, areas, trips, riders, settings)
    : scenario.result
  return {
    buses,
    services,
    result,
    trips,
    before: summarize(riders, scenario.result, settings.patience),
    after: summarize(riders, result, settings.patience),
    cost: services.reduce((sum, service) => sum + service.cost, 0),
  }
}

const SHIFT_HOURS = 3
const CANDIDATES = 8
/** Below this many rider hours saved per paid hour, an extra bus is not worth suggesting. */
export const WORTHWHILE = 2

/**
 * Finds the one extra bus that helps most for its cost, given the buses already added. Every
 * candidate is tested by replaying the whole day. Returns undefined when none is worth it.
 */
export function suggestBus(
  data: Dataset,
  scenario: Scenario,
  current: ExtraBus[],
): ExtraBus | undefined {
  const base = runPlan(data, scenario, current)
  let best: { bus: ExtraBus; value: number } | undefined
  for (const { variant, hour } of crowdedHours(data.network, base.trips, base.result).slice(
    0,
    CANDIDATES,
  )) {
    const bus: ExtraBus = {
      id: `extra-${current.length + 1}-${variant}-${hour}`,
      variant,
      start: hour * HOUR - 30 * MINUTE,
      hours: SHIFT_HOURS,
      size: 'standard',
    }
    const outcome = runPlan(data, scenario, [...current, bus])
    const { paidHours } = outcome.services.at(-1)!
    if (paidHours === 0) continue
    const value = (base.after.totalWaitHours - outcome.after.totalWaitHours) / paidHours
    if (value >= WORTHWHILE && (!best || value > best.value)) best = { bus, value }
  }
  return best?.bus
}

/** Rider hours saved by the same plan on other random versions of the day, lowest first. */
export function savingsAcrossVersions(
  data: Dataset,
  date: string,
  buses: ExtraBus[],
  seeds: number[],
): number[] {
  return seeds
    .map((seed) => {
      const { before, after } = runPlan(data, runDay(data, date, seed), buses)
      return before.totalWaitHours - after.totalWaitHours
    })
    .sort((a, b) => a - b)
}
