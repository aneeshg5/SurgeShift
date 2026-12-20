import type { Network } from './network.ts'
import type { DayTrip, StopAreas } from './service-day.ts'
import { EventQueue } from './event-queue.ts'

/** Every person-trip of the day, as parallel arrays indexed by rider. Sorted by `appears`. */
export interface Riders {
  count: number
  origin: Uint16Array
  destination: Uint16Array
  /** When the rider reaches the stop. */
  appears: Float32Array
  /** The longest ride worth taking, in seconds. Rules out buses that go the long way round. */
  maxRide: Float32Array
}

export interface SimulatorSettings {
  patience: number
  boardSeconds: number
  alightSeconds: number
  /** Stop time the timetable already allows for. */
  includedDwell: number
  /** Share of running time a late bus can make up. */
  recovery: number
  minimumLayover: number
}

export const STANDARD_SETTINGS: Omit<SimulatorSettings, 'patience'> = {
  boardSeconds: 2.2,
  alightSeconds: 1.2,
  includedDwell: 20,
  recovery: 0.08,
  minimumLayover: 60,
}

export interface SimulationResult {
  /** Where each trip's stops begin in the per-stop arrays. One longer than the trip list. */
  tripOffsets: Uint32Array
  arrive: Float32Array
  depart: Float32Array
  onboard: Uint16Array
  boarded: Uint16Array
  /** People this bus could not take because it was full. */
  leftBehind: Uint16Array
  /** When each rider got on and off. NaN when they gave up waiting. */
  boardedAt: Float32Array
  alightedAt: Float32Array
  /** Trip each rider took, or -1. */
  riderTrip: Int32Array
  /** How many full buses passed each rider. */
  passedUp: Uint8Array
}

interface RunningTrip {
  index: number
  stop: number
  onboard: number
  /** Rider ids to let off, by stop position. */
  alighting: Map<number, number[]>
}

/** First later position at which a pattern serves each stop area, looked up from a position. */
function areaPositions(network: Network, areas: StopAreas): Map<number, number[]>[] {
  return network.patterns.map((pattern) => {
    const positions = new Map<number, number[]>()
    pattern.stops.forEach((stop, i) => {
      const area = areas.ofStop[stop]!
      const list = positions.get(area)
      if (list) list.push(i)
      else positions.set(area, [i])
    })
    return positions
  })
}

/**
 * Plays out one day. Buses follow the timetable, get held up by heavy boarding, and pass the delay
 * on to their next trip. Riders queue and take the first bus with room that goes where they want.
 * Nothing here is random: the same trips and riders always give the same result.
 */
export function simulate(
  network: Network,
  areas: StopAreas,
  trips: DayTrip[],
  riders: Riders,
  settings: SimulatorSettings,
): SimulationResult {
  const tripOffsets = new Uint32Array(trips.length + 1)
  trips.forEach((trip, i) => {
    tripOffsets[i + 1] = tripOffsets[i]! + network.patterns[trip.pattern]!.stops.length
  })
  const visits = tripOffsets[trips.length]!
  const result: SimulationResult = {
    tripOffsets,
    arrive: new Float32Array(visits),
    depart: new Float32Array(visits),
    onboard: new Uint16Array(visits),
    boarded: new Uint16Array(visits),
    leftBehind: new Uint16Array(visits),
    boardedAt: new Float32Array(riders.count).fill(NaN),
    alightedAt: new Float32Array(riders.count).fill(NaN),
    riderTrip: new Int32Array(riders.count).fill(-1),
    passedUp: new Uint8Array(riders.count),
  }

  const next = followingTrips(network, trips)
  const hasPredecessor = new Set(next.filter((i) => i >= 0))
  const positions = areaPositions(network, areas)
  const queues: number[][] = areas.names.map(() => [])
  let nextRider = 0

  const events = new EventQueue<RunningTrip>()
  const begin = (index: number, time: number) =>
    events.push(time, index, { index, stop: 0, onboard: 0, alighting: new Map() })
  trips.forEach((trip, i) => {
    if (!hasPredecessor.has(i)) begin(i, trip.start)
  })

  for (let event = events.pop(); event; event = events.pop()) {
    const { time, item: bus } = event
    while (nextRider < riders.count && riders.appears[nextRider]! <= time) {
      queues[riders.origin[nextRider]!]!.push(nextRider)
      nextRider++
    }

    const trip = trips[bus.index]!
    const pattern = network.patterns[trip.pattern]!
    const profile = network.profiles[trip.profile]!
    const visit = tripOffsets[bus.index]! + bus.stop

    const leaving = bus.alighting.get(bus.stop) ?? []
    for (const rider of leaving) result.alightedAt[rider] = time
    bus.onboard -= leaving.length

    const area = areas.ofStop[pattern.stops[bus.stop]!]!
    const queue = queues[area]!
    const stay: number[] = []
    let boarded = 0
    for (const rider of queue) {
      if (time - riders.appears[rider]! > settings.patience) continue
      const target = positions[trip.pattern]!.get(riders.destination[rider]!)?.find(
        (position) => position > bus.stop,
      )
      const wanted =
        target !== undefined &&
        profile.arrive[target]! - profile.depart[bus.stop]! <= riders.maxRide[rider]!
      if (!wanted) {
        stay.push(rider)
      } else if (bus.onboard >= trip.capacity) {
        stay.push(rider)
        result.leftBehind[visit]!++
        if (result.passedUp[rider]! < 255) result.passedUp[rider]!++
      } else {
        bus.onboard++
        boarded++
        result.boardedAt[rider] = time
        result.riderTrip[rider] = bus.index
        const group = bus.alighting.get(target)
        if (group) group.push(rider)
        else bus.alighting.set(target, [rider])
      }
    }
    queues[area] = stay

    const handling = boarded * settings.boardSeconds + leaving.length * settings.alightSeconds
    const heldUp = Math.max(0, handling - settings.includedDwell)
    const scheduledDwell = profile.depart[bus.stop]! - profile.arrive[bus.stop]!
    const departure = Math.max(
      time + heldUp + Math.min(scheduledDwell, settings.includedDwell),
      trip.start + profile.depart[bus.stop]!,
    )
    result.arrive[visit] = time
    result.depart[visit] = departure
    result.onboard[visit] = bus.onboard
    result.boarded[visit] = boarded

    if (bus.stop < pattern.stops.length - 1) {
      const running = profile.arrive[bus.stop + 1]! - profile.depart[bus.stop]!
      const late = departure - (trip.start + profile.depart[bus.stop]!)
      const arrival = departure + running - Math.min(late, running * settings.recovery)
      events.push(arrival, bus.index, { ...bus, stop: bus.stop + 1 })
    } else if (next[bus.index]! >= 0) {
      const following = next[bus.index]!
      begin(
        following,
        Math.max(
          trips[following]!.start,
          time + (trips[following]!.gap ?? settings.minimumLayover),
        ),
      )
    }
  }
  return result
}

/** The trip each bus runs next, or -1. Trips whose scheduled times overlap are not linked. */
function followingTrips(network: Network, trips: DayTrip[]): number[] {
  const next = trips.map(() => -1)
  const lastOfBlock = new Map<string, number>()
  const order = trips.map((_, i) => i).sort((a, b) => trips[a]!.start - trips[b]!.start || a - b)
  for (const i of order) {
    const trip = trips[i]!
    const before = lastOfBlock.get(trip.block)
    if (before !== undefined) {
      const end = trips[before]!.start + network.profiles[trips[before]!.profile]!.arrive.at(-1)!
      if (end <= trip.start) next[before] = i
    }
    lastOfBlock.set(trip.block, i)
  }
  return next
}
