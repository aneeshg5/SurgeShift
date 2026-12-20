import { useState } from 'react'
import { formatHour } from '../labels.ts'

interface Share {
  observed: number
  simulated: number
}
interface Levels {
  notEmpty: Share
  fewSeatsOrFuller: Share
  standing: Share
}
export interface Comparison {
  observedDate: string
  all: Levels
  byHour: (Levels & { hour: number })[]
}

const WIDTH = 640
const HEIGHT = 180
const LEFT = 36
const percent = (n: number) => `${Math.round(100 * n)}%`

/** Hour-by-hour share of buses with few seats left, real and simulated. */
export function CrowdingChart({ day }: { day: Comparison }) {
  const [hover, setHover] = useState<number>()
  const hours = day.byHour
  const most =
    Math.ceil(Math.max(...hours.flatMap((h) => Object.values(h.fewSeatsOrFuller))) * 10) / 10
  const x = (i: number) => LEFT + (i / (hours.length - 1)) * (WIDTH - LEFT - 12)
  const y = (n: number) => HEIGHT - 24 - (n / most) * (HEIGHT - 40)
  const line = (key: keyof Share) =>
    hours.map((h, i) => `${i ? 'L' : 'M'}${x(i)},${y(h.fewSeatsOrFuller[key])}`).join('')
  const shown = hover === undefined ? undefined : hours[hover]
  return (
    <figure className="crowding">
      <figcaption>
        Buses with few seats left or fuller, by hour
        <span className="legend">
          <i className="key after" /> Real <i className="key before" /> Model
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Line chart of real and simulated crowding by hour. The table below has the same numbers."
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          const at = ((event.clientX - box.left) / box.width) * WIDTH
          const i = Math.round(((at - LEFT) / (WIDTH - LEFT - 12)) * (hours.length - 1))
          setHover(Math.min(hours.length - 1, Math.max(0, i)))
        }}
        onPointerLeave={() => setHover(undefined)}
      >
        {[0, most / 2, most].map((tick) => (
          <g key={tick}>
            <line className="axis" x1={LEFT} x2={WIDTH} y1={y(tick)} y2={y(tick)} />
            <text x={LEFT - 6} y={y(tick) + 4} textAnchor="end">
              {percent(tick)}
            </text>
          </g>
        ))}
        {hours.map((h, i) =>
          h.hour % 3 === 0 ? (
            <text key={h.hour} x={x(i)} y={HEIGHT - 6} textAnchor="middle">
              {formatHour(h.hour).split(' to ')[0]}
              {h.hour < 12 ? ' am' : h.hour === 12 ? '' : ' pm'}
            </text>
          ) : null,
        )}
        <path className="line after" d={line('observed')} />
        <path className="line before" d={line('simulated')} />
        {hover !== undefined && (
          <line className="now" x1={x(hover)} x2={x(hover)} y1={8} y2={HEIGHT - 24} />
        )}
      </svg>
      <p className="quiet" aria-live="off">
        {shown
          ? `${formatHour(shown.hour)}: ${percent(shown.fewSeatsOrFuller.observed)} real, ${percent(shown.fewSeatsOrFuller.simulated)} model`
          : 'Point at the chart, or open the table, for each hour.'}
      </p>
      <details>
        <summary>Show as a table</summary>
        <table className="results">
          <thead>
            <tr>
              <th scope="col">Hour</th>
              <th scope="col">Real</th>
              <th scope="col">Model</th>
            </tr>
          </thead>
          <tbody>
            {hours.map((h) => (
              <tr key={h.hour}>
                <th scope="row">{formatHour(h.hour)}</th>
                <td>{percent(h.fewSeatsOrFuller.observed)}</td>
                <td>{percent(h.fewSeatsOrFuller.simulated)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
