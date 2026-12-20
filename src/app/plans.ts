import type { Expected } from '../core/day-plan.ts'
import type { ExtraBus } from '../core/extra-bus.ts'

/** What a plan does on average, over versions of the day it was not built on. */
export interface Expectation {
  current: Expected
  plan: Expected
  /** Smallest and largest change in riders passed by a full bus, as shares. */
  range: [number, number]
  cost: number
  /** The same number of buses placed by a simple rule. Only for SurgeShift's own plans. */
  rule?: Expected
}

export interface DayPlan extends Expectation {
  date: string
  buses: ExtraBus[]
}

interface Totals {
  current: number
  plan: number
  rule: number
}

/** Written by `npm run plan`. */
export interface Plans {
  season: {
    days: number
    buses: number
    cost: number
    ruleCost: number
    passedUp: Totals
    waitHours: Totals
  }
  days: DayPlan[]
}
