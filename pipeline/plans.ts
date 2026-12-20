import { writeFileSync } from 'node:fs'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import {
  expectedResults,
  MOST_BUSES,
  planByRule,
  planDay,
  PLANNING_VERSIONS,
  TEST_VERSIONS,
  versionsOf,
} from '../src/core/day-plan.ts'
import { coveredDates } from '../src/core/season.ts'
import { loadDataset } from './dataset.ts'

/** Plans every covered day and scores each plan on versions of the day it was not built on. */
const WORKERS = 4

function solve(date: string) {
  const planning = versionsOf(data, date, PLANNING_VERSIONS)
  const test = versionsOf(data, date, TEST_VERSIONS)
  const buses = planDay(data, planning, MOST_BUSES)
  const byRule = planByRule(data, planning, buses.length)
  const { plan: rule, cost: ruleCost } = expectedResults(data, test, byRule)
  return { date, buses, ...expectedResults(data, test, buses), rule, ruleCost }
}

const data = loadDataset()
if (isMainThread) {
  const dates = coveredDates(data.network)
  const days: ReturnType<typeof solve>[] = []
  const shares = Array.from({ length: WORKERS }, (_, w) =>
    dates.filter((_, i) => i % WORKERS === w),
  )
  await Promise.all(
    shares.map(
      (share) =>
        new Promise<void>((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: share })
          worker.on('message', (day: ReturnType<typeof solve>) => days.push(day))
          worker.on('error', reject)
          worker.on('exit', () => resolve())
        }),
    ),
  )
  days.sort((a, b) => a.date.localeCompare(b.date))
  if (days.length !== dates.length)
    throw new Error(`Planned ${days.length} of ${dates.length} days`)
  const total = (pick: (day: (typeof days)[number]) => number) =>
    days.reduce((sum, day) => sum + pick(day), 0)
  const season = {
    days: days.length,
    buses: total((d) => d.buses.length),
    cost: total((d) => d.cost),
    ruleCost: total((d) => d.ruleCost),
    passedUp: {
      current: total((d) => d.current.passedUp),
      plan: total((d) => d.plan.passedUp),
      rule: total((d) => d.rule.passedUp),
    },
    waitHours: {
      current: total((d) => d.current.totalWaitHours),
      plan: total((d) => d.plan.totalWaitHours),
      rule: total((d) => d.rule.totalWaitHours),
    },
  }
  writeFileSync('public/data/plans.json', JSON.stringify({ season, days }))
  console.log(season)
} else {
  for (const date of workerData as string[]) parentPort!.postMessage(solve(date))
}
