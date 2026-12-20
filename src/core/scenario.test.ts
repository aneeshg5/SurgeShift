import { beforeAll, describe, expect, it } from 'vitest'
import { loadDataset } from '../../pipeline/dataset.ts'
import { runDay, type Dataset, type Scenario } from './scenario.ts'
import { simulate } from './simulator.ts'

let data: Dataset
let weekday: Scenario

beforeAll(() => {
  data = loadDataset()
  weekday = runDay(data, '2026-10-14')
})

describe('a real weekday', () => {
  it('gives the same result every time', () => {
    const again = runDay(data, '2026-10-14')
    expect(again.riders.appears).toEqual(weekday.riders.appears)
    expect(again.result).toEqual(weekday.result)
  })

  it('changes nothing when no buses are added', () => {
    const { network } = data
    const again = simulate(
      network,
      weekday.areas,
      [...weekday.day.trips],
      weekday.riders,
      weekday.settings,
    )
    expect(again).toEqual(weekday.result)
  })

  it('accounts for every rider', () => {
    const { riders, result } = weekday
    for (let i = 0; i < riders.count; i++) {
      if (result.riderTrip[i]! >= 0) {
        expect(result.boardedAt[i]!).toBeGreaterThanOrEqual(riders.appears[i]!)
        expect(result.alightedAt[i]!).toBeGreaterThanOrEqual(result.boardedAt[i]!)
      } else {
        expect(result.boardedAt[i]).toBeNaN()
      }
    }
    const boardings = result.boarded.reduce((sum, n) => sum + n, 0)
    expect(boardings).toBe(result.riderTrip.filter((trip) => trip >= 0).length)
  })

  it('never puts more people on a bus than fit, and empties every bus', () => {
    const { day, result } = weekday
    day.trips.forEach((trip, t) => {
      const loads = result.onboard.subarray(result.tripOffsets[t], result.tripOffsets[t + 1])
      expect(Math.max(...loads)).toBeLessThanOrEqual(trip.capacity)
      expect(loads.at(-1)).toBe(0)
    })
  })

  it('runs every bus forward in time', () => {
    const { result, day } = weekday
    day.trips.forEach((_, t) => {
      for (let v = result.tripOffsets[t]! + 1; v < result.tripOffsets[t + 1]!; v++) {
        expect(result.arrive[v]!).toBeGreaterThanOrEqual(result.depart[v - 1]! - 0.01)
      }
    })
  })
})
