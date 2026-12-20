import { crowdedHours } from '../../core/crowding.ts'
import { runPlan, savingsAcrossVersions, suggestBus } from '../../core/planner.ts'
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

/** Random seeds for checking a plan against other versions of the same day. The app shows seed 1. */
const OTHER_VERSIONS = [2, 3, 4, 5, 6]

let current: Scenario | undefined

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
    case 'range':
      return savingsAcrossVersions(data, request.date, request.buses, OTHER_VERSIONS)
    case 'suggest':
      return suggestBus(data, scenario, request.buses) ?? null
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
