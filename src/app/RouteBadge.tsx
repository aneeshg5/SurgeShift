import type { Route } from '../core/network.ts'
import { readableOn } from './colors.ts'

/** A route number in MTD's color, with its name beside it so color is never the only clue. */
export function RouteBadge({ route, name }: { route: Route; name?: string }) {
  return (
    <span className="route">
      <span
        className="route-number"
        style={{ background: route.color, color: readableOn(route.color) }}
      >
        {route.number}
      </span>
      {name && <span>{name}</span>}
    </span>
  )
}
