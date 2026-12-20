import { expect, it } from 'vitest'
import { spreadLabels } from './spread-labels.ts'

it('lifts labels that would overlap and leaves the rest alone', () => {
  const labels = [
    { trip: 1, x: 100, y: 100 },
    { trip: 2, x: 104, y: 98 },
    { trip: 3, x: 300, y: 100 },
  ]
  const lifts = spreadLabels(labels, [26, 20], new Map())
  expect(lifts.get(1)).toBe(0)
  expect(lifts.get(3)).toBe(0)
  // Two pixels higher already, so it needs the rest of one label height.
  expect(lifts.get(2)).toBeCloseTo(0.9)
})
