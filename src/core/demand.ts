import timeOfDay from '../../data/reference/time-of-day.json' with { type: 'json' }
import type { Assumptions } from './assumptions.ts'
import { distance, type LngLat } from './geo.ts'
import type { Network } from './network.ts'
import type { GameDay, Places, RouteTarget } from './places.ts'
import { hashText, normal, seededRandom, type Random } from './random.ts'
import type { ServiceDay, StopAreas } from './service-day.ts'
import type { Riders } from './simulator.ts'
import { HOUR, MINUTE, weekday } from './time.ts'
import { dayKind, reportRow } from './variants.ts'

const BIN = 5 * MINUTE
const BINS = (30 * HOUR) / BIN
/** Buses this frequent are not worth timing. Riders just turn up. */
const TURN_UP_HEADWAY = 12 * MINUTE
const LONGEST_HEADWAY = 30 * MINUTE
const NOON = 12 * HOUR

const GAME_HOURS = { football: 3.4, basketball: 2.1 }

interface ClassFlow {
  /** Students within reach of each stop whose class starts (or just ended), by five minutes. */
  arriving: Float32Array
  leaving: Float32Array
  seats: number
}

/**
 * Share of class travel in each five minutes away from the bell, starting five minutes out to leave
 * time to walk. It peaks early and tails off to nothing at the end of the window.
 */
function travelSpread(windowMinutes: number): number[] {
  const steps = Math.max(1, Math.round((windowMinutes * MINUTE) / BIN) - 1)
  const raw = Array.from({ length: steps }, (_, i) => (i === 0 ? 0.6 : 1) * (1 - i / (steps + 1)))
  const sum = raw.reduce((total, n) => total + n, 0)
  return raw.map((n) => n / sum)
}

/** Spreads each class start over the minutes before it, and each class end over the minutes after. */
function classFlow(places: Places, date: string, windowMinutes: number): ClassFlow {
  const spread = travelSpread(windowMinutes)
  const day = weekday(date)
  const bit = day >= 1 && day <= 5 ? 1 << (day - 1) : 0
  const starting = places.buildings.map(() => new Float32Array(BINS))
  const ending = places.buildings.map(() => new Float32Array(BINS))
  let seats = 0
  places.buildings.forEach((building, b) => {
    for (const block of building.classes) {
      if (!(block.days & bit) || date < block.firstDate || date > block.lastDate) continue
      seats += block.students
      const start = Math.floor(block.start / BIN)
      const end = Math.floor(block.end / BIN)
      spread.forEach((share, i) => {
        starting[b]![Math.max(0, start - 2 - i)]! += share * block.students
        ending[b]![end + 1 + i]! += share * block.students
      })
    }
  })
  const arriving = new Float32Array(places.stopAccess.length * BINS)
  const leaving = new Float32Array(places.stopAccess.length * BINS)
  places.stopAccess.forEach((access, stop) => {
    for (const [building, weight] of access.buildings) {
      for (let bin = 0; bin < BINS; bin++) {
        arriving[stop * BINS + bin]! += weight * starting[building]![bin]!
        leaving[stop * BINS + bin]! += weight * ending[building]![bin]!
      }
    }
  })
  return { arriving, leaving, seats }
}

/** The share of people who would ride this far instead of walking. */
export function rideShare(meters: number, midpoint: number): number {
  return 1 / (1 + (midpoint / Math.max(meters, 1)) ** 3)
}

type PairWeights = (from: number, to: number, leave: number, arrive: number) => number[]

/**
 * The kinds of trips people make. Each returns a weight for one pair of stops at one time; only
 * the proportions within a kind matter, because each kind is scaled to its share of all rides.
 */
function tripKinds(places: Places, flow: ClassFlow): PairWeights {
  const access = places.stopAccess
  return (from, to, leave, arrive) => {
    const a = access[from]!
    const b = access[to]!
    const starts = flow.arriving[to * BINS + Math.min(BINS - 1, Math.floor(arrive / BIN))]!
    const ends = flow.leaving[from * BINS + Math.min(BINS - 1, Math.floor(leave / BIN))]!
    const toWork = leave < NOON
    return [
      a.students * starts,
      ends * b.students,
      ends * starts,
      (a.students + a.jobs) * (b.students + b.jobs),
      // Commuters head to jobs in the morning and home later. A quarter go the other way.
      a.residents * b.jobs * (toWork ? 1 : 0.25) + a.jobs * b.residents * (toWork ? 0.25 : 1),
    ]
  }
}

function kindShares(a: Assumptions, hasClasses: boolean): number[] {
  const students = a.studentRideShare.value
  const classes = hasClasses ? a.classTripShare.value : 0
  // The assumption is a share of class arrivals; arrivals and departures together are twice as many.
  const arrivalsFromClass = a.betweenClassesShare.value
  const between = arrivalsFromClass / (2 - arrivalsFromClass)
  return [
    (students * classes * (1 - between)) / 2,
    (students * classes * (1 - between)) / 2,
    students * classes * between,
    students * (1 - classes),
    1 - students,
  ]
}

interface Draft {
  origin: number
  destination: number
  appears: number
  maxRide: number
}

/** Seconds since the previous bus of the same variant left the same first stop. */
function headways(network: Network, day: ServiceDay): number[] {
  const last = new Map<string, number>()
  return day.trips.map((trip) => {
    const pattern = network.patterns[trip.pattern]!
    const key = `${pattern.variant}|${pattern.direction}`
    const before = last.get(key)
    last.set(key, trip.start)
    const gap = before === undefined ? TURN_UP_HEADWAY : trip.start - before
    return Math.min(LONGEST_HEADWAY, Math.max(MINUTE, gap))
  })
}

function draftRider(
  areas: StopAreas,
  from: number,
  to: number,
  leave: number,
  arrive: number,
  headway: number,
  random: Random,
): Draft {
  const early = headway <= TURN_UP_HEADWAY ? random() * headway : (2 + 8 * random()) * MINUTE
  return {
    origin: areas.ofStop[from]!,
    destination: areas.ofStop[to]!,
    appears: Math.max(0, leave - early),
    maxRide: (arrive - leave) * 1.5 + 5 * MINUTE,
  }
}

/** Where a number falls in a running total: the first index whose total exceeds it. */
function findInTotals(totals: ArrayLike<number>, value: number): number {
  let low = 0
  let high = totals.length - 1
  while (low < high) {
    const mid = (low + high) >> 1
    if (totals[mid]! > value) high = mid
    else low = mid + 1
  }
  return low
}

export interface DemandInputs {
  network: Network
  areas: StopAreas
  places: Places
  targets: RouteTarget[]
  assumptions: Assumptions
}

/**
 * Creates the day's riders. How many ride each route comes from MTD's monthly counts. When and
 * where they ride is estimated from class times, where people live and work, and the timetable.
 */
export function createRiders(inputs: DemandInputs, day: ServiceDay, seed: number): Riders {
  const { network, areas, places, targets, assumptions } = inputs
  const random = seededRandom(hashText(`${day.date}|${seed}`))
  const flow = classFlow(places, day.date, assumptions.classTravelWindowMinutes.value)
  const weights = tripKinds(places, flow)
  const shares = kindShares(assumptions, flow.seats > 0)
  const gaps = headways(network, day)
  const ride = pairRideShares(
    network,
    assumptions.busOverWalkMidpointMeters.value,
    assumptions.rideLengthFalloffMeters.value,
  )

  // First pass: how much weight each trip has for each kind of travel.
  const kinds = shares.length
  const perTrip = new Float64Array(day.trips.length * kinds)
  const totals = new Float64Array(kinds)
  day.trips.forEach((trip, t) => {
    forEachPair(network, trip, ride[trip.pattern]!, (from, to, leave, arrive, share) => {
      const w = weights(from, to, leave, arrive)
      for (let k = 0; k < kinds; k++) perTrip[t * kinds + k]! += w[k]! * share * gaps[t]!
    })
    for (let k = 0; k < kinds; k++) totals[k]! += perTrip[t * kinds + k]!
  })
  const scale = shares.map((share, k) => (totals[k]! > 0 ? share / totals[k]! : 0))
  matchTimeOfDay(network, day, perTrip, scale)

  // Then each route's reported rides are shared out among its trips by that weight.
  const kind = dayKind(weekday(day.date))
  const rows = new Map(targets.filter((t) => t.dayType === kind).map((t) => [t.variant, t]))
  const tripsByRow = new Map<string, number[]>()
  day.trips.forEach((trip, t) => {
    const row = reportRow(network.patterns[trip.pattern]!.variant, (name) => rows.has(name))
    const list = tripsByRow.get(row)
    if (list) list.push(t)
    else tripsByRow.set(row, [t])
  })

  const busyness = Math.max(0.5, 1 + assumptions.dailyDemandSpread.value * normal(random))
  const drafts: Draft[] = []
  for (const [row, tripIndexes] of tripsByRow) {
    const target = rows.get(row)
    if (!target) continue
    const count = Math.round(target.ridesPerDay * target.factor * busyness)
    const tripTotals: number[] = []
    let sum = 0
    for (const t of tripIndexes) {
      for (let k = 0; k < kinds; k++) sum += perTrip[t * kinds + k]! * scale[k]!
      tripTotals.push(sum)
    }
    if (sum === 0) continue
    const ridersOfTrip = new Map<number, number>()
    for (let n = 0; n < count; n++) {
      const t = tripIndexes[findInTotals(tripTotals, random() * sum)]!
      ridersOfTrip.set(t, (ridersOfTrip.get(t) ?? 0) + 1)
    }
    for (const [t, riders] of ridersOfTrip) {
      const pairs: [number, number, number, number][] = []
      const pairTotals: number[] = []
      let pairSum = 0
      const trip = day.trips[t]!
      forEachPair(network, trip, ride[trip.pattern]!, (from, to, leave, arrive, share) => {
        const w = weights(from, to, leave, arrive)
        for (let k = 0; k < kinds; k++) pairSum += w[k]! * scale[k]! * share
        pairs.push([from, to, leave, arrive])
        pairTotals.push(pairSum)
      })
      for (let n = 0; n < riders; n++) {
        const [from, to, leave, arrive] = pairs[findInTotals(pairTotals, random() * pairSum)]!
        drafts.push(draftRider(areas, from, to, leave, arrive, gaps[t]!, random))
      }
    }
  }
  for (const game of places.games) {
    if (game.date === day.date) addGameRiders(inputs, day, game, random, drafts)
  }
  return packRiders(drafts)
}

/**
 * Adjusts trip weights so each part of the day gets the share of travel found by the 2019 survey.
 * The survey has a few wide periods, so the adjustment slides from the middle of one to the middle
 * of the next. Applying it in blocks would invent a rush that stops dead on the hour.
 * Students and everyone else have separate shares. The last kind of trip is everyone else.
 */
function matchTimeOfDay(
  network: Network,
  day: ServiceDay,
  perTrip: Float64Array,
  scale: number[],
): void {
  const starts = timeOfDay.periodStartHours
  const middles = starts.map((start, i) => (Math.max(start, 5) + (starts[i + 1] ?? 25)) / 2)
  const isWeekend = dayKind(weekday(day.date)) !== 'Weekday'
  const survey = isWeekend ? timeOfDay.weekend : timeOfDay.weekday
  const kinds = scale.length
  const hours = day.trips.map(
    (trip) => (trip.start + network.profiles[trip.profile]!.arrive.at(-1)! / 2) / HOUR,
  )
  const periods = hours.map((hour) => starts.findLastIndex((start) => hour >= start))
  const groups = [
    { kinds: scale.map((_, k) => k).slice(0, -1), shares: survey.students },
    { kinds: [kinds - 1], shares: survey.others },
  ]
  for (const group of groups) {
    const weight = day.trips.map((_, t) =>
      group.kinds.reduce((sum, k) => sum + perTrip[t * kinds + k]! * scale[k]!, 0),
    )
    const all = weight.reduce((sum, w) => sum + w, 0)
    const levels = middles.map(() => 1)
    const factor = (hour: number) => interpolate(middles, levels, hour)
    for (let round = 0; round < 30; round++) {
      const now = starts.map(() => 0)
      weight.forEach((w, t) => (now[periods[t]!]! += w * factor(hours[t]!)))
      now.forEach((n, i) => {
        if (n > 0) levels[i]! *= Math.sqrt((group.shares[i]! * all) / n)
      })
    }
    hours.forEach((hour, t) => {
      for (const k of group.kinds) perTrip[t * kinds + k]! *= factor(hour)
    })
  }
}

function interpolate(xs: number[], ys: number[], x: number): number {
  const after = xs.findIndex((value) => value > x)
  if (after === 0) return ys[0]!
  if (after < 0) return ys.at(-1)!
  const t = (x - xs[after - 1]!) / (xs[after]! - xs[after - 1]!)
  return ys[after - 1]! + t * (ys[after]! - ys[after - 1]!)
}

/** Fans who ride to a game and home again, on top of the usual demand. */
function addGameRiders(
  inputs: DemandInputs,
  day: ServiceDay,
  game: GameDay,
  random: Random,
  drafts: Draft[],
): void {
  const { network, areas, places, assumptions } = inputs
  const share =
    game.sport === 'football'
      ? assumptions.gameBusShareFootball.value
      : assumptions.gameBusShareBasketball.value
  const near = (position: LngLat) => {
    const meters = distance(position, game.position)
    return meters > 700 ? 0 : Math.exp(-((meters / 400) ** 2))
  }
  const venue = network.stops.map((stop) => near(stop.position))
  const end = game.start + GAME_HOURS[game.sport] * HOUR
  const directions = [
    { toGame: true, from: game.start - 100 * MINUTE, until: game.start - 5 * MINUTE },
    { toGame: false, from: end + 3 * MINUTE, until: end + 45 * MINUTE },
  ]
  for (const { toGame, from, until } of directions) {
    const options: [number, number, number, number][] = []
    const totals: number[] = []
    let sum = 0
    for (const trip of day.trips) {
      const { stops } = network.patterns[trip.pattern]!
      const profile = network.profiles[trip.profile]!
      for (let i = 0; i < stops.length; i++) {
        for (let j = i + 1; j < stops.length; j++) {
          const gate = toGame ? stops[j]! : stops[i]!
          const home = toGame ? stops[i]! : stops[j]!
          if (venue[gate] === 0 || venue[home]! > 0) continue
          const leave = trip.start + profile.depart[i]!
          const arrive = trip.start + profile.arrive[j]!
          const when = toGame ? arrive : leave
          if (when < from || when > until) continue
          const people =
            places.stopAccess[home]!.students + 0.5 * places.stopAccess[home]!.residents
          if (people === 0) continue
          sum += venue[gate]! * people
          options.push([stops[i]!, stops[j]!, leave, arrive])
          totals.push(sum)
        }
      }
    }
    if (sum === 0) continue
    const fans = Math.round(game.attendance * share)
    for (let n = 0; n < fans; n++) {
      const [a, b, leave, arrive] = options[findInTotals(totals, random() * sum)]!
      const rider = draftRider(areas, a, b, leave, arrive, TURN_UP_HEADWAY, random)
      // After the game the crowd comes out together, most of it in the first 25 minutes.
      if (!toGame) rider.appears = end + (3 + 25 * random() ** 1.5) * MINUTE
      drafts.push(rider)
    }
  }
}

/** How strongly each pair of stops on a pattern attracts riders, given only how far apart they are. */
function pairRideShares(network: Network, midpoint: number, falloff: number): Float32Array[] {
  return network.patterns.map(({ stops }) => {
    const shares = new Float32Array(stops.length ** 2)
    for (let i = 0; i < stops.length; i++) {
      for (let j = i + 1; j < stops.length; j++) {
        const a = network.stops[stops[i]!]!.position
        const b = network.stops[stops[j]!]!.position
        const meters = distance(a, b)
        shares[i * stops.length + j] = rideShare(meters, midpoint) * Math.exp(-meters / falloff)
      }
    }
    return shares
  })
}

function forEachPair(
  network: Network,
  trip: ServiceDay['trips'][number],
  shares: Float32Array,
  visit: (from: number, to: number, leave: number, arrive: number, share: number) => void,
): void {
  const { stops } = network.patterns[trip.pattern]!
  const profile = network.profiles[trip.profile]!
  for (let i = 0; i < stops.length; i++) {
    for (let j = i + 1; j < stops.length; j++) {
      const share = shares[i * stops.length + j]!
      if (share < 0.002) continue
      visit(
        stops[i]!,
        stops[j]!,
        trip.start + profile.depart[i]!,
        trip.start + profile.arrive[j]!,
        share,
      )
    }
  }
}

function packRiders(drafts: Draft[]): Riders {
  drafts.sort((a, b) => a.appears - b.appears)
  return {
    count: drafts.length,
    origin: Uint16Array.from(drafts, (d) => d.origin),
    destination: Uint16Array.from(drafts, (d) => d.destination),
    appears: Float32Array.from(drafts, (d) => d.appears),
    maxRide: Float32Array.from(drafts, (d) => d.maxRide),
  }
}
