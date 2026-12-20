import { useEffect, useRef, useState } from 'react'
import { formatClock } from '../../core/time.ts'
import { formatDate, formatNumber } from '../labels.ts'
import { openDay, useStore } from '../store.ts'

const MONTHS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
const monthName = (month: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long' }).format(
    new Date(`${month}-15`),
  )

export function DayPicker() {
  const data = useStore((s) => s.data)
  const date = useStore((s) => s.date)
  const rides = useStore((s) => s.scheduled?.run.summary.riders)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      const escaped = event instanceof KeyboardEvent && event.key === 'Escape'
      const outside = event.type === 'pointerdown' && !root.current?.contains(event.target as Node)
      if (escaped || outside) setOpen(false)
    }
    addEventListener('keydown', close)
    addEventListener('pointerdown', close)
    return () => {
      removeEventListener('keydown', close)
      removeEventListener('pointerdown', close)
    }
  }, [open])

  const dates = data?.dates ?? []
  const index = dates.indexOf(date)
  const games = data?.places.games.filter((game) => game.date === date) ?? []
  const step = (by: number) => void openDay(dates[index + by]!)

  return (
    <section className="day" ref={root}>
      <div className="day-row">
        <button
          className="icon"
          aria-label="Previous day"
          disabled={index <= 0}
          onClick={() => step(-1)}
        >
          ‹
        </button>
        <button
          className="day-name"
          aria-expanded={open}
          disabled={!data}
          onClick={() => setOpen(!open)}
        >
          {formatDate(date)}
        </button>
        <button
          className="icon"
          aria-label="Next day"
          disabled={index < 0 || index === dates.length - 1}
          onClick={() => step(1)}
        >
          ›
        </button>
      </div>
      {rides !== undefined && (
        <p className="quiet">
          {formatNumber(rides)} rides.
          {games.map((game) => (
            <span key={game.name}>
              {' '}
              {game.name} {game.sport}, {formatClock(game.start)}, {formatNumber(game.attendance)}{' '}
              people.
            </span>
          ))}
        </p>
      )}
      {open && data && (
        <Calendar
          dates={dates}
          chosen={date}
          games={new Set(data.places.games.map((game) => game.date))}
          onChoose={(chosen) => {
            setOpen(false)
            void openDay(chosen)
          }}
        />
      )}
    </section>
  )
}

interface CalendarProps {
  dates: string[]
  chosen: string
  games: Set<string>
  onChoose: (date: string) => void
}

function Calendar({ dates, chosen, games, onChoose }: CalendarProps) {
  const [month, setMonth] = useState(chosen.slice(0, 7))
  const at = MONTHS.indexOf(month)
  const [year, number] = month.split('-').map(Number) as [number, number]
  const blanks = new Date(Date.UTC(year, number - 1, 1)).getUTCDay()
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const available = new Set(dates)
  return (
    <div className="calendar">
      <div className="day-row">
        <button
          className="icon"
          aria-label="Earlier month"
          disabled={at === 0}
          onClick={() => setMonth(MONTHS[at - 1]!)}
        >
          ‹
        </button>
        <strong>{monthName(month)}</strong>
        <button
          className="icon"
          aria-label="Later month"
          disabled={at === MONTHS.length - 1}
          onClick={() => setMonth(MONTHS[at + 1]!)}
        >
          ›
        </button>
      </div>
      <div className="calendar-grid">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((letter, i) => (
          <span key={i} className="quiet" aria-hidden>
            {letter}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`
          const game = games.has(date)
          return (
            <button
              key={date}
              disabled={!available.has(date)}
              aria-pressed={date === chosen}
              aria-label={`${formatDate(date)}${game ? ', home game' : ''}`}
              className={game ? 'game' : undefined}
              onClick={() => onChoose(date)}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
      <p className="quiet">
        <span className="game-mark" /> Home game. Days without classes are left out.
      </p>
    </div>
  )
}
