import type { CrowdedHour } from '../../core/crowding.ts'
import type { ExtraBus, ExtraService } from '../../core/extra-bus.ts'
import type { DayTrip } from '../../core/service-day.ts'
import type { Riders, SimulationResult } from '../../core/simulator.ts'
import type { DaySummary } from '../../core/summary.ts'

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
  | { type: 'range'; date: string; buses: ExtraBus[] }
  | { type: 'suggest'; date: string; buses: ExtraBus[] }

export interface Replies {
  day: { riders: Riders; run: DayRun }
  plan: PlanRun
  /** Rider hours saved on other random versions of the day, lowest first. */
  range: number[]
  suggest: ExtraBus | null
}

export interface Envelope {
  id: number
  request: Request
}

export type Answer = { id: number } & (
  { ok: true; value: unknown } | { ok: false; message: string }
)
