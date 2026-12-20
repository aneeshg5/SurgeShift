import type { Network } from './network.ts'

/** Fall 2026 classes run from August 24 to December 9, apart from fall break. */
const FIRST = '2026-08-24'
const LAST = '2026-12-09'
const BREAK = { from: '2026-11-21', to: '2026-11-29' }

/** Days the model covers: classes are in session and MTD is running. */
export function coveredDates(network: Network): string[] {
  return Object.keys(network.calendar)
    .filter((date) => date >= FIRST && date <= LAST)
    .filter((date) => date < BREAK.from || date > BREAK.to)
    .sort()
}
