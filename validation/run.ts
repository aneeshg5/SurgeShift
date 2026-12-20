import { writeFileSync } from 'node:fs'
import { loadDataset } from '../pipeline/dataset.ts'
import { runDay, type Dataset, type Scenario } from '../src/core/scenario.ts'
import { withAprilRidership } from './april.ts'
import { observedCrowding, shareAtLeast, simulatedCrowding, total, type Level } from './crowding.ts'

const METERS_PER_MILE = 1609.34
const FIRST_HOUR = 6
const LAST_HOUR = 20

function averageRideMiles(data: Dataset, { day, result }: Scenario): number {
  let riderMeters = 0
  day.trips.forEach((trip, t) => {
    const { stopDistances } = data.network.patterns[trip.pattern]!
    for (let i = 1; i < stopDistances.length; i++) {
      const onboard = result.onboard[result.tripOffsets[t]! + i - 1]!
      riderMeters += onboard * (stopDistances[i]! - stopDistances[i - 1]!)
    }
  })
  return riderMeters / METERS_PER_MILE / result.riderTrip.filter((trip) => trip >= 0).length
}

function busiestTenthShare({ riders, areas }: Scenario): number {
  const activity = areas.names.map(() => 0)
  for (let i = 0; i < riders.count; i++) {
    activity[riders.origin[i]!]!++
    activity[riders.destination[i]!]!++
  }
  activity.sort((a, b) => b - a)
  const top = activity.slice(0, Math.floor(activity.length / 10)).reduce((sum, n) => sum + n, 0)
  return top / (2 * riders.count)
}

/** Compares a simulated fall weekday, at April's ridership, with a real April weekday. */
function compareCrowding(data: Dataset, observedDate: string, simulatedDate: string) {
  const april = withAprilRidership(data)
  april.assumptions = structuredClone(april.assumptions)
  april.assumptions.dailyDemandSpread.value = 0
  const simulated = simulatedCrowding(april, runDay(april, simulatedDate))
  const observed = observedCrowding(observedDate)
  // 17 Cherry did not run in April. Only hours with a full record of bus positions count.
  const comparable = (route: string, hour: number) =>
    route !== 'CHERRY' && hour >= FIRST_HOUR && hour < LAST_HOUR
  const levels = (keep: (route: string, hour: number) => boolean) => {
    const share = (from: Level) => ({
      observed: shareAtLeast(
        total(observed, (r, h) => comparable(r, h) && keep(r, h)),
        from,
      ),
      simulated: shareAtLeast(
        total(simulated, (r, h) => comparable(r, h) && keep(r, h)),
        from,
      ),
    })
    return {
      notEmpty: share('manySeats'),
      fewSeatsOrFuller: share('fewSeats'),
      standing: share('standing'),
    }
  }
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => FIRST_HOUR + i)
  return {
    observedDate,
    simulatedDate,
    all: levels(() => true),
    byHour: hours.map((hour) => ({ hour, ...levels((_, h) => h === hour) })),
  }
}

const data = loadDataset()
const weekday = runDay(data, '2026-10-14')
const report = {
  averageRideMiles: { reported: 1.508, simulated: averageRideMiles(data, weekday) },
  busiestTenthOfStops: { reported: 0.85, simulated: busiestTenthShare(weekday) },
  crowding: [
    compareCrowding(data, '2026-04-27', '2026-10-12'),
    compareCrowding(data, '2026-04-29', '2026-10-14'),
    // Read only after the model was finished. The method page reports this one.
    compareCrowding(data, '2026-04-23', '2026-10-15'),
  ],
}
writeFileSync('public/data/validation.json', JSON.stringify(report))

const percent = (n: number) => `${(100 * n).toFixed(1)}%`
console.log('Average ride, miles', report.averageRideMiles)
console.log('Busiest tenth of stops', report.busiestTenthOfStops)
for (const day of report.crowding) {
  console.log(`\nBuses on ${day.observedDate}: observed / simulated`)
  for (const [level, v] of Object.entries(day.all)) {
    console.log(`  ${level.padEnd(17)} ${percent(v.observed)} / ${percent(v.simulated)}`)
  }
}
