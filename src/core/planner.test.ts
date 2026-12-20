import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadDataset } from '../../pipeline/dataset.ts'
import { scheduleExtraBus, type ExtraBus } from './extra-bus.ts'
import {
  expectedResults,
  planByRule,
  planDay,
  TEST_VERSIONS,
  versionsOf,
  type Expected,
} from './day-plan.ts'
import { runPlan } from './planner.ts'
import { runDay } from './scenario.ts'
import { HOUR } from './time.ts'

const data = loadDataset()
const weekday = runDay(data, '2026-10-14')
const bus = { id: 'x', variant: 'ILLINI', start: 9.5 * HOUR, hours: 3, size: 'standard' as const }

describe('adding buses', () => {
  it('keeps one vehicle on its route, never in two places at once', () => {
    const { trips, busHours, cost } = scheduleExtraBus(
      data.network,
      weekday.day,
      bus,
      data.assumptions,
    )
    expect(trips.length).toBeGreaterThan(2)
    expect(new Set(trips.map((trip) => trip.capacity)).size).toBe(1)
    for (let i = 1; i < trips.length; i++) {
      const before = trips[i - 1]!
      const end = before.start + data.network.profiles[before.profile]!.arrive.at(-1)!
      expect(trips[i]!.start - end).toBeGreaterThanOrEqual(299)
    }
    expect(busHours).toBeLessThan(4)
    expect(cost).toBeCloseTo(busHours * 154.17, 0)
  })

  it('puts a second bus in the gap the first one left', () => {
    const { services } = runPlan(data, weekday, [bus, { ...bus, id: 'y' }])
    const [first, second] = services.map((service) => service.trips[0]!.start)
    expect(Math.abs(first! - second!)).toBeGreaterThan(30)
  })

  it('never makes the day worse', () => {
    for (const variant of ['ILLINI', 'TEAL', 'GOLD', 'YELLOW', 'SILVER']) {
      const plan = runPlan(data, weekday, [{ ...bus, variant }])
      expect(plan.after.passedUp).toBeLessThanOrEqual(plan.before.passedUp * 1.02)
    }
  })

  it('reports no change for an empty plan', () => {
    const plan = runPlan(data, weekday, [])
    expect(plan.after).toEqual(plan.before)
    expect(plan.cost).toBe(0)
  })

  it('tests the plan on the same riders', () => {
    const plan = runPlan(data, weekday, [bus])
    expect(plan.after.riders).toBe(plan.before.riders)
    expect(plan.result.riderTrip.length).toBe(weekday.riders.count)
  })

  it('plans buses that help on versions of the day it has not seen', () => {
    const planning = versionsOf(data, '2026-10-14', [1, 2])
    const unseen = versionsOf(data, '2026-10-14', [21, 22])
    const buses = planDay(data, planning, 2)
    const { current, plan } = expectedResults(data, unseen, buses)
    const { plan: rule } = expectedResults(data, unseen, planByRule(data, planning, buses.length))
    expect(buses.length).toBe(2)
    expect(plan.passedUp).toBeLessThan(current.passedUp)
    expect(plan.totalWaitHours).toBeLessThan(rule.totalWaitHours)
  }, 30_000)

  it('adds nothing on a quiet day', () => {
    const quiet = structuredClone(data)
    for (const target of quiet.targets) target.ridesPerDay *= 0.2
    expect(planDay(quiet, versionsOf(quiet, '2026-10-14', [1]), 6)).toEqual([])
  }, 20_000)

  it('matches the saved plans the app shows', () => {
    const { days } = JSON.parse(readFileSync('public/data/plans.json', 'utf8')) as {
      days: { date: string; buses: ExtraBus[]; plan: Expected }[]
    }
    const day = days.find(({ date }) => date === '2026-10-17')!
    const versions = versionsOf(data, day.date, TEST_VERSIONS)
    expect(expectedResults(data, versions, day.buses).plan).toEqual(day.plan)
  }, 20_000)
})
