import { describe, expect, it } from 'vitest'
import { cumulativeDistances, pointAlong, type LngLat } from '../src/core/geo.ts'
import { formatClock, parseGtfsTime, weekday } from '../src/core/time.ts'
import { reportRow } from '../src/core/variants.ts'
import { loadDataset } from './dataset.ts'
import { placeStops } from './place-stops.ts'
import { RoadGraph } from './roads.ts'
import { routeFamily } from './timetable.ts'

describe('placeStops', () => {
  // Out along a street and back again on the same street.
  const outAndBack: LngLat[] = [
    [-88.2, 40.1],
    [-88.19, 40.1],
    [-88.2, 40.1],
  ]
  const length = cumulativeDistances(outAndBack).at(-1)!

  it('puts a stop served on the way back on the second pass', () => {
    const placed = placeStops(
      [
        [-88.195, 40.1],
        [-88.19, 40.1],
        [-88.195, 40.1],
      ],
      outAndBack,
      40,
    )
    expect(placed[0]!.along).toBeCloseTo(length / 4, 0)
    expect(placed[2]!.along).toBeCloseTo((length * 3) / 4, 0)
  })

  it('reports stops the line does not reach', () => {
    expect(
      placeStops(
        [
          [-88.2, 40.1],
          [-88.195, 40.2],
        ],
        outAndBack,
        40,
      )[1],
    ).toBeUndefined()
  })
})

describe('route lines', () => {
  const { network } = loadDataset()
  const roads = new RoadGraph('data/raw/osm-roads.json')

  it('stay on the street', () => {
    let off = 0
    let samples = 0
    for (const line of network.shapes) {
      const cumulative = cumulativeDistances(line)
      for (let along = 0; along < cumulative.at(-1)!; along += 25) {
        samples++
        if (roads.distanceToStreet(pointAlong(line, cumulative, along), 15) === Infinity) off++
      }
    }
    expect(off / samples).toBeLessThan(0.0005)
  }, 20_000)

  it('never visit two stops of a trip at the same point', () => {
    for (const { stopDistances } of network.patterns) {
      for (let i = 1; i < stopDistances.length; i++) {
        expect(stopDistances[i]! - stopDistances[i - 1]!).toBeGreaterThan(1)
      }
    }
  })
})

describe('names and times', () => {
  it('groups timetable variants into the routes riders know', () => {
    expect(routeFamily('GREENHOPPER EVENING SATURDAY')).toBe('GREEN')
    expect(routeFamily('ILLINI LIMITED SUNDAY')).toBe('ILLINI')
  })
  it('matches variants to the ridership report', () => {
    const known = (row: string) => ['GREEN', 'GREEN EVENING'].includes(row)
    expect(reportRow('GREEN EXPRESS ALT', known)).toBe('GREEN')
    expect(reportRow('GREEN LATE NIGHT SATURDAY', known)).toBe('GREEN EVENING')
  })
  it('reads and prints times past midnight', () => {
    expect(formatClock(parseGtfsTime('25:05:00'))).toBe('1:05 am')
    expect(formatClock(parseGtfsTime('12:00:00'))).toBe('12:00 pm')
    expect(() => parseGtfsTime('soon')).toThrow()
  })
  it('knows the day of the week', () => {
    expect(weekday('2026-10-14')).toBe(3)
  })
})

describe('published data', () => {
  const { network, targets } = loadDataset()

  it('keeps every stop in order along its route line', () => {
    for (const { stopDistances } of network.patterns) {
      for (let i = 1; i < stopDistances.length; i++) {
        expect(stopDistances[i]!).toBeGreaterThan(stopDistances[i - 1]!)
      }
    }
  })

  it('adds up to the ridership MTD reported', () => {
    const days = { Weekday: 21, Saturday: 4, Sunday: 4 }
    const month = targets.reduce((sum, t) => sum + t.ridesPerDay * days[t.dayType], 0)
    expect(month / (1_269_829 + 178_133)).toBeCloseTo(1, 3)
  })
})
