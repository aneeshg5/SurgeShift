import { HOUR } from '../../core/time.ts'

const LAT = (40.11 * Math.PI) / 180
const LNG = -88.23

function utcOffsetHours(date: string): number {
  const noon = new Date(`${date}T18:00:00Z`)
  const hour = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(noon)
  return Number(hour) - 18
}

/** Height of the sun over Champaign in degrees, and its compass direction. */
export function sunPosition(date: string, time: number): { altitude: number; azimuth: number } {
  const start = new Date(`${date}T00:00:00Z`)
  const dayOfYear = (start.getTime() - Date.UTC(start.getUTCFullYear(), 0, 1)) / 86_400_000 + 1
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1 + time / (24 * HOUR))
  const declination =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g)
  const equation =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g))
  const solarMinutes = time / 60 + equation + 4 * LNG - 60 * utcOffsetHours(date)
  const hourAngle = ((solarMinutes / 4 - 180) * Math.PI) / 180
  const altitude = Math.asin(
    Math.sin(LAT) * Math.sin(declination) +
      Math.cos(LAT) * Math.cos(declination) * Math.cos(hourAngle),
  )
  const azimuth = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(LAT) - Math.tan(declination) * Math.cos(LAT),
  )
  return { altitude: (altitude * 180) / Math.PI, azimuth: ((azimuth * 180) / Math.PI + 180) % 360 }
}

type Rgb = [number, number, number]
const hex = (color: string): Rgb => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as Rgb

/** Map colors at night, when the sun is on the horizon, and in full day. */
const COLORS = {
  land: ['#232e3b', '#c9ced8', '#e9ecec'],
  park: ['#24363a', '#b3c1b8', '#d3e0cd'],
  water: ['#131e2e', '#8fabc6', '#b4cfdd'],
  road: ['#41505f', '#f3ede9', '#ffffff'],
  roadEdge: ['#2b3745', '#a8afbd', '#cfd5d6'],
  building: ['#35424f', '#aeb5c4', '#dcdfdf'],
  label: ['#b4c1ce', '#2f3646', '#4d5a63'],
  labelHalo: ['#1d2733', '#dde1e8', '#f4f6f6'],
  routeEdge: ['#c9d3de', '#f6f0ee', '#ffffff'],
} satisfies Record<string, [string, string, string]>

export type Palette = Record<keyof typeof COLORS, string>

/** 0 at night, 1 with the sun on the horizon, 2 in full daylight. */
export function daylight(altitude: number): number {
  if (altitude <= 0) return Math.max(0, 1 + altitude / 8)
  return Math.min(2, 1 + altitude / 14)
}

export function paletteFor(light: number): Palette {
  const from = light >= 1 ? 1 : 0
  const t = light - from
  return Object.fromEntries(
    Object.entries(COLORS).map(([name, stops]) => {
      const a = hex(stops[from]!)
      const b = hex(stops[from + 1]!)
      const mixed = a.map((v, i) => Math.round(v + (b[i]! - v) * t))
      return [name, `rgb(${mixed.join(',')})`]
    }),
  ) as Palette
}
