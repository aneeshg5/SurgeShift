import { describe, expect, it } from 'vitest'
import type { Network } from './network.ts'
import { groupStopAreas, type DayTrip } from './service-day.ts'
import { simulate, type Riders, type SimulatorSettings } from './simulator.ts'

const settings: SimulatorSettings = {
  patience: 1800,
  boardSeconds: 2,
  alightSeconds: 1,
  includedDwell: 20,
  recovery: 0,
  minimumLayover: 60,
}

/** A straight line of three stops, five minutes apart. */
const line: Network = {
  version: 'test',
  routes: [{ id: 'A', number: '1', name: 'A', color: '#000000', textColor: '#ffffff' }],
  stops: ['A:1', 'B:1', 'C:1'].map((id, i) => ({
    id,
    name: id,
    position: [-88.2 + i * 0.01, 40.1],
  })),
  shapes: [
    [
      [-88.2, 40.1],
      [-88.18, 40.1],
    ],
  ],
  patterns: [
    {
      route: 0,
      variant: 'A',
      headsign: '',
      direction: 0,
      shape: 0,
      stops: [0, 1, 2],
      stopDistances: [0, 850, 1700],
    },
  ],
  profiles: [{ arrive: [0, 300, 600], depart: [0, 300, 600] }],
  trips: [],
  dayTypes: [],
  calendar: {},
}
const areas = groupStopAreas(line)

const bus = (start: number, capacity: number, block = `b${start}`): DayTrip => ({
  id: `t${start}`,
  pattern: 0,
  profile: 0,
  start,
  block,
  capacity,
  extra: false,
})
function riders(list: [origin: number, destination: number, appears: number][]): Riders {
  return {
    count: list.length,
    origin: Uint16Array.from(list, (r) => r[0]),
    destination: Uint16Array.from(list, (r) => r[1]),
    appears: Float32Array.from(list, (r) => r[2]),
    maxRide: new Float32Array(list.length).fill(3600),
  }
}
const run = (trips: DayTrip[], people: Riders) => simulate(line, areas, trips, people, settings)

describe('simulate', () => {
  it('carries a rider from stop to stop on the timetable', () => {
    const result = run([bus(1000, 10)], riders([[0, 2, 900]]))
    expect(result.boardedAt[0]).toBe(1000)
    expect(result.alightedAt[0]).toBe(1600)
  })

  it('leaves the last in line behind when the bus is full, and the next bus takes them', () => {
    const result = run(
      [bus(1000, 2), bus(1600, 2)],
      riders([
        [0, 2, 900],
        [0, 2, 910],
        [0, 2, 920],
      ]),
    )
    expect([...result.riderTrip]).toEqual([0, 0, 1])
    expect([...result.passedUp]).toEqual([0, 0, 1])
    expect(result.leftBehind[0]).toBe(1)
    expect(result.boardedAt[2]).toBe(1600)
  })

  it('frees a place when someone gets off before others get on', () => {
    const result = run(
      [bus(1000, 1)],
      riders([
        [0, 1, 900],
        [1, 2, 1100],
      ]),
    )
    expect([...result.riderTrip]).toEqual([0, 0])
  })

  it('ignores riders going the other way', () => {
    const result = run([bus(1000, 10)], riders([[2, 0, 900]]))
    expect(result.riderTrip[0]).toBe(-1)
    expect(result.passedUp[0]).toBe(0)
  })

  it('does not take riders who arrive after the bus', () => {
    expect(run([bus(1000, 10)], riders([[0, 2, 1001]])).riderTrip[0]).toBe(-1)
  })

  it('loses riders who have waited past their patience', () => {
    expect(run([bus(5000, 10)], riders([[0, 2, 3000]])).riderTrip[0]).toBe(-1)
    expect(run([bus(5000, 10)], riders([[0, 2, 3200]])).riderTrip[0]).toBe(0)
  })

  it('runs late when many people board, and starts its next trip late', () => {
    const crowd = riders(Array.from({ length: 40 }, () => [0, 2, 900] as [number, number, number]))
    const result = run([bus(1000, 60, 'same'), bus(1600, 60, 'same')], crowd)
    // 40 riders at 2 s each is 80 s, less the 20 s already in the timetable.
    expect(result.depart[0]).toBe(1060)
    expect(result.arrive[2]).toBe(1660)
    expect(result.arrive[3]).toBe(1720)
  })

  it('never leaves a stop ahead of the timetable', () => {
    const result = run([bus(1000, 10)], riders([]))
    expect([...result.depart]).toEqual([1000, 1300, 1600])
  })
})
