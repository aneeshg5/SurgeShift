import { readFileSync } from 'node:fs'
import type { LngLat } from '../src/core/geo.ts'
import type { GameDay } from '../src/core/places.ts'

const VENUES: Record<string, LngLat> = {
  'Gies Memorial Stadium': [-88.2359, 40.0993],
  'State Farm Center': [-88.2359, 40.0963],
}

interface Schedule {
  events: {
    date: string
    competitions: {
      attendance?: number
      venue?: { fullName: string }
      competitors: { homeAway: string; team: { shortDisplayName: string } }[]
    }[]
  }[]
}

const local = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function readGames(path: string, sport: GameDay['sport']): GameDay[] {
  const { events } = JSON.parse(readFileSync(path, 'utf8')) as Schedule
  return events.flatMap(({ date, competitions: [game] }) => {
    const venue = game?.venue?.fullName ?? ''
    const position = VENUES[venue]
    if (!game || !position || !game.attendance) return []
    const parts = Object.fromEntries(
      local.formatToParts(new Date(date)).map((p) => [p.type, p.value]),
    )
    const opponent = game.competitors.find((c) => c.homeAway === 'away')!.team.shortDisplayName
    return [
      {
        date: `${parts.year}-${parts.month}-${parts.day}`,
        name: `${opponent} at Illinois`,
        sport,
        start: Number(parts.hour) * 3600 + Number(parts.minute) * 60,
        attendance: game.attendance,
        venue,
        position,
      },
    ]
  })
}

/** Home games already played, with the attendance that was announced. */
export function buildGames(): GameDay[] {
  return [
    ...readGames('data/raw/espn-football-2026.json', 'football'),
    ...readGames('data/raw/espn-mens-basketball-2027.json', 'basketball'),
  ].sort((a, b) => a.date.localeCompare(b.date))
}
