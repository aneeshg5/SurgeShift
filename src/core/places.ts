import type { LngLat } from './geo.ts'

/** A set of class meetings with the same building, days, hours and dates. */
export interface ClassBlock {
  /** Bit 0 is Monday, bit 4 is Friday. */
  days: number
  start: number
  end: number
  firstDate: string
  lastDate: string
  /** Estimated from the type of section. Real enrollment is not published. */
  students: number
}

export interface Building {
  name: string
  position: LngLat
  classes: ClassBlock[]
}

/** How many people live and work within walking distance of a stop, nearer ones counting more. */
export interface StopAccess {
  students: number
  residents: number
  jobs: number
  /** [building index, weight from 0 to 1] */
  buildings: [number, number][]
}

export interface GameDay {
  date: string
  name: string
  sport: 'football' | 'basketball'
  start: number
  attendance: number
  venue: string
  position: LngLat
}

export interface Places {
  buildings: Building[]
  stopAccess: StopAccess[]
  games: GameDay[]
}

/** One row of MTD's monthly route report, matched to the timetable. */
export interface RouteTarget {
  dayType: 'Weekday' | 'Saturday' | 'Sunday'
  variant: string
  ridesPerDay: number
  /**
   * How much demand to place on this row so the simulated rides match the reported ones. It differs
   * from 1 because riders take whichever bus comes first, including other routes.
   */
  factor: number
}
