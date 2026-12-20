import type { Assumptions } from './assumptions.ts'
import { createRiders } from './demand.ts'
import type { Network } from './network.ts'
import type { Places, RouteTarget } from './places.ts'
import { groupStopAreas, serviceDay, type ServiceDay, type StopAreas } from './service-day.ts'
import {
  simulate,
  STANDARD_SETTINGS,
  type Riders,
  type SimulationResult,
  type SimulatorSettings,
} from './simulator.ts'

/** Everything the app loads once. */
export interface Dataset {
  network: Network
  places: Places
  targets: RouteTarget[]
  assumptions: Assumptions
  articulatedShare: Record<string, number>
}

export interface Scenario {
  day: ServiceDay
  areas: StopAreas
  riders: Riders
  settings: SimulatorSettings
  result: SimulationResult
}

/** One service day as MTD scheduled it. */
export function runDay(data: Dataset, date: string, seed = 1): Scenario {
  const { network, assumptions } = data
  const areas = groupStopAreas(network)
  const day = serviceDay(network, date, {
    standard: assumptions.seatedAndStanding40ft.value,
    articulated: assumptions.seatedAndStanding60ft.value,
    articulatedShare: data.articulatedShare,
  })
  const riders = createRiders({ ...data, areas }, day, seed)
  const settings = { ...STANDARD_SETTINGS, patience: assumptions.patienceMinutes.value * 60 }
  return {
    day,
    areas,
    riders,
    settings,
    result: simulate(network, areas, day.trips, riders, settings),
  }
}
