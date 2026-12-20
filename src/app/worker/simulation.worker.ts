import { crowdedHours } from '../../core/crowding.ts'
import { expectedResults, TEST_VERSIONS, versionsOf } from '../../core/day-plan.ts'
import { runPlan } from '../../core/planner.ts'
import { runDay, type Dataset, type Scenario } from '../../core/scenario.ts'
import { summarize } from '../../core/summary.ts'
import { loadJson } from '../load-json.ts'
import type { Answer, Envelope, Replies, Request } from './protocol.ts'

const dataset: Promise<Dataset> = Promise.all([
  loadJson<Dataset['network']>('network'),
  loadJson<Dataset['places']>('places'),
  loadJson<Dataset['targets']>('targets'),
  loadJson<Dataset['assumptions']>('assumptions'),
  loadJson<Dataset['articulatedShare']>('bus-sizes'),
]).then(([network, places, targets, assumptions, articulatedShare]) => ({
  network,
  places,
  targets,
  assumptions,
  articulatedShare,
}))

let current: Scenario | undefined
let tests: Scenario[] = []

function scenarioFor(data: Dataset, date: string): Scenario {
  if (current?.day.date !== date) current = runDay(data, date)
  return current
}

async function handle(request: Request): Promise<Replies[Request['type']]> {
  const data = await dataset
  const scenario = scenarioFor(data, request.date)
  switch (request.type) {
    case 'day': {
      const { day, riders, result, settings } = scenario
      return {
        riders,
        run: {
          trips: day.trips,
          result,
          summary: summarize(riders, result, settings.patience),
          crowded: crowdedHours(data.network, day.trips, result),
        },
      }
    }
    case 'plan': {
      const plan = runPlan(data, scenario, request.buses)
      return {
        buses: plan.buses,
        services: plan.services,
        cost: plan.cost,
        trips: plan.trips,
        result: plan.result,
        summary: plan.after,
        crowded: crowdedHours(data.network, plan.trips, plan.result),
      }
    }
    case 'expect':
      if (tests[0]?.day.date !== request.date) tests = versionsOf(data, request.date, TEST_VERSIONS)
      return expectedResults(data, tests, request.buses)
  }
}

self.addEventListener('message', (event: MessageEvent<Envelope>) => {
  const { id, request } = event.data
  handle(request).then(
    (value) => self.postMessage({ id, ok: true, value } satisfies Answer),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      self.postMessage({ id, ok: false, message } satisfies Answer)
    },
  )
})
