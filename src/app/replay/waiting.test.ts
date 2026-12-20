import { expect, it } from 'vitest'
import { loadDataset } from '../../../pipeline/dataset.ts'
import { runDay } from '../../core/scenario.ts'
import { HOUR } from '../../core/time.ts'
import type { DayRun } from '../worker/protocol.ts'
import { boardingStops, Waiting } from './waiting.ts'

it('splits the people at each corner between its stops without losing or adding any', () => {
  const data = loadDataset()
  const { day, areas, riders, result } = runDay(data, '2026-10-14')
  const stops = boardingStops(data.network, areas, riders, { trips: day.trips, result } as DayRun)
  const corners = new Waiting(areas.names.length, riders.origin, riders, result, 2700)
  const platforms = new Waiting(data.network.stops.length, stops, riders, result, 2700)
  for (const hour of [7.5, 9.8, 13, 17.2, 22]) {
    const found = areas.names.map(() => 0)
    data.network.stops.forEach((_, stop) => {
      found[areas.ofStop[stop]!]! += platforms.at(stop, hour * HOUR)
    })
    expect(found).toEqual(areas.names.map((_, area) => corners.at(area, hour * HOUR)))
  }
})
