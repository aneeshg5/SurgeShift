import { useEffect, useRef, useState } from 'react'
import { formatDate, formatNumber } from '../labels.ts'
import { openDay, useStore } from '../store.ts'
import { Calendar } from './Calendar.tsx'
import { EventCard } from './EventCard.tsx'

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
      {games.length === 0 && (
        <p className="quiet day-note">
          {rides === undefined ? 'Loading' : `${formatNumber(rides)} rides, no home game`}
        </p>
      )}
      {games.map((game) => (
        <EventCard key={game.name} game={game} />
      ))}
      {open && data && (
        <Calendar
          dates={dates}
          chosen={date}
          games={data.places.games}
          onChoose={(chosen) => void openDay(chosen)}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  )
}
