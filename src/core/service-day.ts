import type { Network } from './network.ts'
import { hashText } from './random.ts'
import { parentVariant } from './variants.ts'

/** A bus trip on a particular day. Extra buses use the same shape as scheduled ones. */
export interface DayTrip {
  id: string
  pattern: number
  profile: number
  start: number
  block: string
  capacity: number
  extra: boolean
  /** Seconds this bus needs after its previous trip, when that is more than the usual minimum. */
  gap?: number
}

export interface ServiceDay {
  date: string
  trips: DayTrip[]
}

export interface BusSizes {
  standard: number
  articulated: number
  /**
   * Share of each variant's buses that were 60-foot ones on the weekday we have positions for.
   * Weekend variants use their weekday parent. Routes not seen at all get 40-foot buses.
   */
  articulatedShare: Record<string, number>
}

export function serviceDay(network: Network, date: string, sizes: BusSizes): ServiceDay {
  const dayType = network.calendar[date]
  if (dayType === undefined) throw new Error(`No MTD service listed for ${date}`)
  const trips = network.dayTypes[dayType]!.map((index) => network.trips[index]!)

  // A bus keeps its size all day, so decide it once per block from the routes it runs.
  const shares = new Map<string, { sum: number; trips: number }>()
  for (const trip of trips) {
    const { variant } = network.patterns[trip.pattern]!
    const share =
      sizes.articulatedShare[variant] ?? sizes.articulatedShare[parentVariant(variant)] ?? 0
    const total = shares.get(trip.block) ?? { sum: 0, trips: 0 }
    shares.set(trip.block, { sum: total.sum + share, trips: total.trips + 1 })
  }
  const capacity = (block: string): number => {
    const { sum, trips: count } = shares.get(block)!
    const draw = (hashText(block) % 1000) / 1000
    return draw < sum / count ? sizes.articulated : sizes.standard
  }
  return {
    date,
    trips: trips.map((trip) => ({ ...trip, capacity: capacity(trip.block), extra: false })),
  }
}

/** Stop ids look like "IU:2". Everything before the colon is one place with several platforms. */
export function stopArea(stopId: string): string {
  return stopId.split(':')[0]!
}

export interface StopAreas {
  names: string[]
  /** Area index for every stop index. */
  ofStop: number[]
}

export function groupStopAreas(network: Network): StopAreas {
  const indexes = new Map<string, number>()
  const names: string[] = []
  const ofStop = network.stops.map((stop) => {
    const area = stopArea(stop.id)
    let index = indexes.get(area)
    if (index === undefined) {
      index = names.push(stop.name.replace(/ \(.*\)$/, '')) - 1
      indexes.set(area, index)
    }
    return index
  })
  return { names, ofStop }
}
