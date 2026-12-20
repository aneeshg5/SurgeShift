import type { GameDay } from '../../core/places.ts'
import { formatClock } from '../../core/time.ts'
import { formatNumber } from '../labels.ts'
import { goToEvent } from '../store.ts'

const SPORTS = { football: 'Football', basketball: 'Basketball' }

/** What is on, when and where. Pressing it moves the map and clock there. */
export function EventCard({ game }: { game: GameDay }) {
  return (
    <button className="event-card" onClick={() => goToEvent(game)}>
      <strong>{game.name}</strong>
      <strong>{formatClock(game.start)}</strong>
      <span>{game.venue}</span>
      <span>
        {SPORTS[game.sport]}, {formatNumber(game.attendance)} people
      </span>
    </button>
  )
}
