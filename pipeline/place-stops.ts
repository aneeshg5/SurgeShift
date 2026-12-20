import { cumulativeDistances, projectionsOnLine, type LngLat } from '../src/core/geo.ts'

/** Two different stops are never this close together along a trip, in meters. */
const MIN_SPACING = 5

interface Candidate {
  stop: number
  along: number
  offset: number
  cost: number
  previous: Candidate | undefined
}

/**
 * Finds where each stop sits along a road path, in travel order.
 *
 * The nearest point is not always right: buses loop and run the same street twice. This picks the
 * ordered set of points with the smallest total squared distance from the stops. A stop with no
 * place in that order within `maxOffset` meters comes back as undefined.
 */
export function placeStops(
  stops: LngLat[],
  line: LngLat[],
  maxOffset: number,
): ({ along: number; offset: number } | undefined)[] {
  const cumulative = cumulativeDistances(line)
  const skipCost = 3 * maxOffset ** 2
  const all: Candidate[] = []
  stops.forEach((point, stop) => {
    const earlier = all.length
    for (const { along, offset } of projectionsOnLine(point, line, cumulative, maxOffset)) {
      let cost = stop * skipCost
      let previous: Candidate | undefined
      for (let i = 0; i < earlier; i++) {
        const before = all[i]!
        const total = before.cost + (stop - before.stop - 1) * skipCost
        if (before.along + MIN_SPACING <= along && total < cost) [cost, previous] = [total, before]
      }
      all.push({ stop, along, offset, cost: cost + offset ** 2, previous })
    }
  })

  let best: Candidate | undefined
  let bestCost = Infinity
  for (const candidate of all) {
    const total = candidate.cost + (stops.length - 1 - candidate.stop) * skipCost
    if (total < bestCost) [best, bestCost] = [candidate, total]
  }
  const placed: ({ along: number; offset: number } | undefined)[] = stops.map(() => undefined)
  for (let c = best; c; c = c.previous) placed[c.stop] = { along: c.along, offset: c.offset }
  return placed
}
