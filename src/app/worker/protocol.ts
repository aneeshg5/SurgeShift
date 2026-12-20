import type { CrowdedHour } from '../../core/crowding.ts'
import type { ExtraBus, ExtraService } from '../../core/extra-bus.ts'
import type { DayTrip } from '../../core/service-day.ts'
import type { Riders, SimulationResult } from '../../core/simulator.ts'
import type { DaySummary } from '../../core/summary.ts'
import type { Expectation } from '../plans.ts'

export interface DayRun {
  trips: DayTrip[]
  result: SimulationResult
  summary: DaySummary
  crowded: CrowdedHour[]
}

export interface PlanRun extends DayRun {
  buses: ExtraBus[]
  services: ExtraService[]
  cost: number
}

export type Request =
  | { type: 'day'; date: string }
  | { type: 'plan'; date: string; buses: ExtraBus[] }
  | { type: 'expect'; date: string; buses: ExtraBus[] }

export interface Replies {
  day: { riders: Riders; run: DayRun }
  plan: PlanRun
  /** Average results over versions of the day other than the one on the map. */
  expect: Expectation
}

export interface Envelope {
  id: number
  request: Request
}

export type Answer = { id: number } & (
  { ok: true; value: unknown } | { ok: false; message: string }
)
