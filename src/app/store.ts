import { create } from 'zustand'
import type { Assumptions } from '../core/assumptions.ts'
import type { ExtraBus } from '../core/extra-bus.ts'
import type { LngLat } from '../core/geo.ts'
import type { Network } from '../core/network.ts'
import type { GameDay, Places } from '../core/places.ts'
import { coveredDates } from '../core/season.ts'
import { groupStopAreas, type StopAreas } from '../core/service-day.ts'
import type { Riders } from '../core/simulator.ts'
import { clock } from './clock.ts'
import { loadJson } from './load-json.ts'
import type { Expectation, Plans } from './plans.ts'
import { Motion } from './replay/motion.ts'
import { boardingStops, Waiting } from './replay/waiting.ts'
import { ask } from './worker/client.ts'
import type { DayRun, PlanRun } from './worker/protocol.ts'

export interface CityData {
  network: Network
  areas: StopAreas
  places: Places
  assumptions: Assumptions
  dates: string[]
  plans: Plans
}

/** A simulated day with the lookups needed to replay it. */
export interface Replay<Run extends DayRun = DayRun> {
  run: Run
  motion: Motion
  /** People waiting at each street corner. */
  waiting: Waiting
  /** The same people, split by which side of the street they stand on. */
  waitingAtStops: Waiting
}

export type Selection =
  { kind: 'bus'; trip: number } | { kind: 'stop'; area: number } | { kind: 'route'; route: number }

/** Somewhere to move the map. A new object each time, so repeated requests count. */
export interface Focus {
  position: LngLat
  zoom: number
}

interface State {
  data: CityData | undefined
  date: string
  riders: Riders | undefined
  scheduled: Replay | undefined
  planned: Replay<PlanRun> | undefined
  buses: ExtraBus[]
  /** Which version of the day the map plays, once there is a plan. */
  showing: 'scheduled' | 'planned'
  selection: Selection | undefined
  focus: Focus | undefined
  working: 'day' | 'plan' | undefined
  /** True once the planner changes the buses SurgeShift chose. */
  edited: boolean
  /** What to expect from the plan. */
  expected: Expectation | undefined
  mapNotice: string | undefined
  error: string | undefined
}

const DEFAULT_DATE = '2026-10-14'

export const useStore = create<State>(() => ({
  data: undefined,
  date: DEFAULT_DATE,
  riders: undefined,
  scheduled: undefined,
  planned: undefined,
  buses: [],
  showing: 'scheduled',
  selection: undefined,
  focus: undefined,
  working: 'day',
  edited: false,
  expected: undefined,
  mapNotice: undefined,
  error: undefined,
}))

const { getState: get, setState: set } = useStore

/** The day being replayed on the map. */
export function shownReplay(state: State): Replay | undefined {
  return (state.showing === 'planned' && state.planned) || state.scheduled
}

function replayOf<Run extends DayRun>(run: Run, riders: Riders): Replay<Run> {
  const { network, areas, assumptions } = get().data!
  const patience = assumptions.patienceMinutes.value * 60
  return {
    run,
    motion: new Motion(network, run),
    waiting: new Waiting(areas.names.length, riders.origin, riders, run.result, patience),
    waitingAtStops: new Waiting(
      network.stops.length,
      boardingStops(network, areas, riders, run),
      riders,
      run.result,
      patience,
    ),
  }
}

function fail(error: unknown): void {
  set({ error: error instanceof Error ? error.message : String(error), working: undefined })
}

export async function start(): Promise<void> {
  try {
    const [network, places, assumptions, plans] = await Promise.all([
      loadJson<Network>('network'),
      loadJson<Places>('places'),
      loadJson<Assumptions>('assumptions'),
      loadJson<Plans>('plans'),
    ])
    const dates = coveredDates(network)
    set({ data: { network, areas: groupStopAreas(network), places, assumptions, dates, plans } })
    await openDay(get().date)
  } catch (error) {
    fail(error)
  }
}

export async function openDay(date: string): Promise<void> {
  set({ date, working: 'day', error: undefined })
  // Stepping quickly through days should only simulate the one it stops on.
  await new Promise((resolve) => setTimeout(resolve, 120))
  if (get().date !== date) return
  try {
    const { riders, run } = await ask({ type: 'day', date })
    if (get().date !== date) return
    set({
      riders,
      scheduled: replayOf(run, riders),
      planned: undefined,
      buses: [],
      showing: 'scheduled',
      selection: undefined,
    })
    await resetPlan()
  } catch (error) {
    if (get().date === date) fail(error)
  }
}

/** Goes back to the buses SurgeShift chose for this day. */
export async function resetPlan(): Promise<void> {
  const { data, date } = get()
  const plan = data!.plans.days.find((day) => day.date === date)
  if (!plan) throw new Error(`There is no plan for ${date}`)
  await applyBuses(plan.buses, false, plan)
}

export const setBuses = (buses: ExtraBus[]): Promise<void> => applyBuses(buses, true)

async function applyBuses(buses: ExtraBus[], edited: boolean, known?: Expectation): Promise<void> {
  const { date, riders } = get()
  if (!riders) return
  set({ buses, edited, expected: known, error: undefined })
  if (buses.length === 0) {
    set({
      planned: undefined,
      showing: 'scheduled',
      selection: keptSelection(get().selection, get().scheduled),
      working: undefined,
    })
    return
  }
  set({ working: 'plan' })
  const current = () => get().buses === buses && get().date === date
  try {
    const run = await ask({ type: 'plan', date, buses })
    // Ignore the answer if the plan or the day changed while it was being worked out.
    if (!current()) return
    set({
      planned: replayOf(run, riders),
      showing: 'planned',
      working: undefined,
      selection: keptSelection(get().selection, get().scheduled),
    })
    if (known) return
    const expected = await ask({ type: 'expect', date, buses })
    if (current()) set({ expected })
  } catch (error) {
    fail(error)
  }
}

let busesAdded = 0

export function addBus(bus: Omit<ExtraBus, 'id'>): Promise<void> {
  return setBuses([...get().buses, { ...bus, id: `extra-${++busesAdded}` }])
}

export const select = (selection: Selection | undefined): void => set({ selection })

export const tilesFailed = (): void =>
  set({ mapNotice: 'The street map did not load. Routes and buses still work.' })

export function show(showing: State['showing']): void {
  const { selection, scheduled } = get()
  set({
    showing,
    selection: showing === 'scheduled' ? keptSelection(selection, scheduled) : selection,
  })
}

/** Extra buses come after the scheduled ones and change with every plan, so those are let go. */
function keptSelection(selection: Selection | undefined, scheduled: Replay | undefined) {
  const extra = selection?.kind === 'bus' && selection.trip >= (scheduled?.run.trips.length ?? 0)
  return extra ? undefined : selection
}

/** Jumps the map and the clock to a moment at a stop. */
export function goTo(area: number, time: number): void {
  const { network, areas } = get().data!
  const stop = areas.ofStop.indexOf(area)
  moveTo(network.stops[stop]!.position, time, 17.5)
  set({ selection: { kind: 'stop', area } })
}

/** Shows the streets around a game, 45 minutes before it starts. */
export function goToEvent(game: GameDay): void {
  moveTo(game.position, game.start - 45 * 60, 15.7)
  set({ selection: undefined })
}

function moveTo(position: LngLat, time: number, zoom: number): void {
  clock.seek(time)
  set({ focus: { position, zoom } })
  // On a phone the map may have scrolled away.
  document.querySelector('.stage')?.scrollIntoView({ block: 'nearest' })
}
