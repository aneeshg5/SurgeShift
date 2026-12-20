import { create } from 'zustand'
import type { Assumptions } from '../core/assumptions.ts'
import type { ExtraBus } from '../core/extra-bus.ts'
import type { Network } from '../core/network.ts'
import type { Places } from '../core/places.ts'
import { coveredDates } from '../core/season.ts'
import { groupStopAreas, type StopAreas } from '../core/service-day.ts'
import type { Riders } from '../core/simulator.ts'
import { clock } from './clock.ts'
import { loadJson } from './load-json.ts'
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
  area: number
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
  working: 'day' | 'plan' | 'suggest' | undefined
  /** Rider hours the plan saves on other random versions of this day. */
  range: number[] | undefined
  mapNotice: string | undefined
  notice: string | undefined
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
  range: undefined,
  mapNotice: undefined,
  notice: undefined,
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
    const [network, places, assumptions] = await Promise.all([
      loadJson<Network>('network'),
      loadJson<Places>('places'),
      loadJson<Assumptions>('assumptions'),
    ])
    const dates = coveredDates(network)
    set({ data: { network, areas: groupStopAreas(network), places, assumptions, dates } })
    await openDay(get().date)
  } catch (error) {
    fail(error)
  }
}

export async function openDay(date: string): Promise<void> {
  set({ date, working: 'day', error: undefined, notice: undefined })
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
      range: undefined,
      buses: [],
      showing: 'scheduled',
      selection: undefined,
      working: undefined,
    })
  } catch (error) {
    if (get().date === date) fail(error)
  }
}

export async function setBuses(buses: ExtraBus[]): Promise<void> {
  const { date, riders } = get()
  if (!riders) return
  set({ buses, range: undefined, notice: undefined, error: undefined })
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
  try {
    const run = await ask({ type: 'plan', date, buses })
    // Ignore the answer if the plan or the day changed while it was being worked out.
    if (get().buses !== buses || get().date !== date) return
    set({
      planned: replayOf(run, riders),
      showing: 'planned',
      working: undefined,
      selection: keptSelection(get().selection, get().scheduled),
    })
    const range = await ask({ type: 'range', date, buses })
    if (get().buses === buses && get().date === date) set({ range })
  } catch (error) {
    fail(error)
  }
}

let busesAdded = 0

export function addBus(bus: Omit<ExtraBus, 'id'>): Promise<void> {
  return setBuses([...get().buses, { ...bus, id: `extra-${++busesAdded}` }])
}

export async function addSuggestedBus(): Promise<void> {
  const { date, buses } = get()
  set({ working: 'suggest', notice: undefined })
  try {
    const bus = await ask({ type: 'suggest', date, buses })
    if (get().buses !== buses || get().date !== date) return
    if (bus) {
      await addBus(bus)
      clock.seek(bus.start + 1800)
    } else {
      set({
        working: undefined,
        notice: 'No other single bus would save at least two rider hours for each hour it runs.',
      })
    }
  } catch (error) {
    fail(error)
  }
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
  clock.seek(time)
  set({ focus: { area }, selection: { kind: 'stop', area } })
  // On a phone the map may have scrolled away.
  document.querySelector('.stage')?.scrollIntoView({ block: 'nearest' })
}
