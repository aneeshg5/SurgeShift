import { scheduleExtraBus, type ExtraBus, type ExtraService } from './extra-bus.ts'
import type { Dataset, Scenario } from './scenario.ts'
import { simulate, type SimulationResult } from './simulator.ts'
import { summarize, type DaySummary } from './summary.ts'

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

export const SHIFT_HOURS = 3
/** Below this many rider hours saved per paid hour, an extra bus is not worth suggesting. */
export const WORTHWHILE = 2
