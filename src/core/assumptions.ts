import type source from '../../data/assumptions.json'

export type AssumptionName = keyof typeof source

export interface Assumption {
  value: number
  low: number
  high: number
  unit: string
  why: string
}

export type Assumptions = Record<AssumptionName, Assumption>
