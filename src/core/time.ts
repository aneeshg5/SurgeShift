/** Service times are seconds after midnight of the service day, and run past 24 h for late buses. */
export type ServiceTime = number

export const MINUTE = 60
export const HOUR = 3600

export function parseGtfsTime(text: string): ServiceTime {
  const match = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(text.trim())
  if (!match) throw new Error(`Not a GTFS time: "${text}"`)
  return Number(match[1]) * HOUR + Number(match[2]) * MINUTE + Number(match[3])
}

export function formatClock(time: ServiceTime): string {
  const minutes = Math.floor(time / MINUTE)
  const hour = Math.floor(minutes / 60) % 24
  const suffix = hour < 12 ? 'am' : 'pm'
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${suffix}`
}

/** Day of the week for a YYYY-MM-DD date, 0 = Sunday. */
export function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay()
}
