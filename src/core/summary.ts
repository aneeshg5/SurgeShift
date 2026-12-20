import type { Riders, SimulationResult } from './simulator.ts'

export interface DaySummary {
  riders: number
  carried: number
  gaveUp: number
  /** People passed by at least one full bus. */
  passedUp: number
  meanWait: number
  /** Nine in ten riders wait less than this. */
  longWait: number
  totalWaitHours: number
}

/** Someone who gave up is counted as waiting for as long as they were willing to. */
export function waitOf(
  riders: Riders,
  result: SimulationResult,
  rider: number,
  patience: number,
): number {
  const boarded = result.boardedAt[rider]!
  return Number.isNaN(boarded) ? patience : boarded - riders.appears[rider]!
}

export function summarize(riders: Riders, result: SimulationResult, patience: number): DaySummary {
  const waits = new Float32Array(riders.count)
  let total = 0
  let carried = 0
  let passedUp = 0
  for (let i = 0; i < riders.count; i++) {
    waits[i] = waitOf(riders, result, i, patience)
    total += waits[i]!
    if (result.riderTrip[i]! >= 0) carried++
    if (result.passedUp[i]! > 0) passedUp++
  }
  waits.sort()
  return {
    riders: riders.count,
    carried,
    gaveUp: riders.count - carried,
    passedUp,
    meanWait: riders.count ? total / riders.count : 0,
    longWait: waits[Math.floor(riders.count * 0.9)] ?? 0,
    totalWaitHours: total / 3600,
  }
}
