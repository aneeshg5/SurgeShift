import type { LngLat } from './geo.ts'

/** A route as riders know it: "22 Illini", day and evening variants together. */
export interface Route {
  id: string
  number: string
  name: string
  color: string
  textColor: string
}

export interface Stop {
  id: string
  name: string
  position: LngLat
}

/** One ordered list of stops along one road path. */
export interface Pattern {
  route: number
  /** MTD's own label for the variant, such as GREENHOPPER EVENING. */
  variant: string
  headsign: string
  direction: 0 | 1
  shape: number
  stops: number[]
  /** Distance of each stop along the shape, in meters. */
  stopDistances: number[]
}

/** Arrival and departure at each stop, in seconds after the trip starts. */
export interface TimeProfile {
  arrive: number[]
  depart: number[]
}

export interface Trip {
  id: string
  pattern: number
  profile: number
  block: string
  start: number
}

export interface Network {
  version: string
  routes: Route[]
  stops: Stop[]
  shapes: LngLat[][]
  patterns: Pattern[]
  profiles: TimeProfile[]
  trips: Trip[]
  /** Trip indexes for each distinct kind of day. */
  dayTypes: number[][]
  /** YYYY-MM-DD to an index in dayTypes. */
  calendar: Record<string, number>
}
