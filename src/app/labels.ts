import type { Network } from '../core/network.ts'
import { HOUR, MINUTE, formatClock } from '../core/time.ts'

/** "22 Illini" or "5 Green Hopper", for any timetable variant. */
export function variantLabel(network: Network, variant: string): { number: string; name: string } {
  const pattern = network.patterns.find((p) => p.variant === variant)
  const route = network.routes[pattern?.route ?? 0]!
  return {
    number: route.number,
    name: variant.includes('HOPPER') ? `${route.name} Hopper` : route.name,
  }
}

const DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
})
export const formatDate = (date: string): string => DATE.format(new Date(`${date}T12:00:00Z`))

export const formatNumber = (n: number): string => Math.round(n).toLocaleString('en-US')
export const formatMoney = (n: number): string => `$${formatNumber(n)}`

export function formatMinutes(seconds: number): string {
  const minutes = seconds / MINUTE
  return minutes < 10 ? `${minutes.toFixed(1)} min` : `${Math.round(minutes)} min`
}

/** "9 to 10 am", "11 am to 12 pm". */
export function formatHour(hour: number): string {
  const short = (h: number) => formatClock(h * HOUR).replace(':00', '')
  const [from, to] = [short(hour), short(hour + 1)]
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)} to ${to}` : `${from} to ${to}`
}
