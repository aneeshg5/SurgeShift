import { useState } from 'react'
import type { GameDay } from '../../core/places.ts'
import { formatClock } from '../../core/time.ts'
import { formatDate } from '../labels.ts'

const MONTHS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
const nameOf = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(
    new Date(`${date}T12:00:00Z`),
  )

interface CalendarProps {
  dates: string[]
  chosen: string
  games: GameDay[]
  onChoose: (date: string) => void
  onClose: () => void
}

export function Calendar({ dates, chosen, games, onChoose, onClose }: CalendarProps) {
  const [month, setMonth] = useState(chosen.slice(0, 7))
  const at = MONTHS.indexOf(month)
  const [year, number] = month.split('-').map(Number) as [number, number]
  const blanks = new Date(Date.UTC(year, number - 1, 1)).getUTCDay()
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const available = new Set(dates)
  const onDay = new Map(games.map((game) => [game.date, game]))
  const thisMonth = games.filter((game) => game.date.startsWith(month) && available.has(game.date))

  return (
    <div className="calendar" role="dialog" aria-label="Choose a day">
      <header>
        <strong>{nameOf(`${month}-15`, { month: 'long', year: 'numeric' })}</strong>
        <button
          className="icon"
          aria-label="Earlier month"
          disabled={at === 0}
          onClick={() => setMonth(MONTHS[at - 1]!)}
        >
          ‹
        </button>
        <button
          className="icon"
          aria-label="Later month"
          disabled={at === MONTHS.length - 1}
          onClick={() => setMonth(MONTHS[at + 1]!)}
        >
          ›
        </button>
      </header>
      <div className="calendar-grid">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((letter, i) => (
          <span key={i} aria-hidden>
            {letter}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`
          const game = available.has(date) ? onDay.get(date) : undefined
          return (
            <button
              key={date}
              disabled={!available.has(date)}
              aria-pressed={date === chosen}
              aria-label={`${formatDate(date)}${game ? ', home game' : ''}`}
              title={game && `${game.name}, ${formatClock(game.start)}, ${game.venue}`}
              className={game ? 'game' : undefined}
              onClick={() => onChoose(date)}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
      <h3>Home games</h3>
      {thisMonth.length === 0 && <p className="quiet">None this month on days with classes.</p>}
      <ul className="month-events">
        {thisMonth.map((game) => (
          <li key={game.date + game.name}>
            <button aria-pressed={game.date === chosen} onClick={() => onChoose(game.date)}>
              <time dateTime={game.date}>
                {nameOf(game.date, { weekday: 'short' })}
                <b>{Number(game.date.slice(-2))}</b>
              </time>
              <span>
                <strong>{game.name}</strong>
                <small>
                  {formatClock(game.start)}, {game.venue}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <footer>
        <span className="quiet">Gray days have no classes.</span>
        <button className="link" onClick={onClose}>
          Done
        </button>
      </footer>
    </div>
  )
}
