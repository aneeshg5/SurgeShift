import { useState } from 'react'
import type { CrowdedHour } from '../../core/crowding.ts'
import { HOUR, MINUTE } from '../../core/time.ts'
import { formatHour, formatNumber, variantLabel } from '../labels.ts'
import { RouteBadge } from '../RouteBadge.tsx'
import { addBus, goTo, shownReplay, useStore } from '../store.ts'

const SHORT = 4
const LONG = 20

export function CrowdedList() {
  const data = useStore((s) => s.data)!
  const run = useStore(shownReplay)!.run
  const planned = useStore((s) => s.showing === 'planned' && s.planned !== undefined)
  const edited = useStore((s) => s.edited)
  const [long, setLong] = useState(false)
  const rows = run.crowded.slice(0, long ? LONG : SHORT)

  return (
    <section>
      <header className="list-head">
        <h2>
          {planned
            ? `Still full with ${edited ? 'your plan' : 'SurgeShift'}`
            : 'Full on the current schedule'}
        </h2>
        <span className="quiet">Left behind</span>
      </header>
      <ol className="crowded">
        {rows.map((row) => (
          <CrowdedRow key={`${row.variant}-${row.hour}`} row={row} data={data} />
        ))}
      </ol>
      {run.crowded.length > SHORT && (
        <button className="link" onClick={() => setLong(!long)}>
          {long ? 'Show fewer' : `Show more of ${run.crowded.length}`}
        </button>
      )}
    </section>
  )
}

function CrowdedRow({
  row,
  data,
}: {
  row: CrowdedHour
  data: NonNullable<ReturnType<typeof useStore.getState>['data']>
}) {
  const working = useStore((s) => s.working !== undefined)
  const { name } = variantLabel(data.network, row.variant)
  const area = data.areas.ofStop[row.stop]!
  const bus = {
    variant: row.variant,
    start: row.hour * HOUR - 30 * MINUTE,
    hours: 2,
    size: 'standard' as const,
  }
  return (
    <li>
      <button
        className="crowded-where"
        title="Show on the map"
        onClick={() => goTo(area, row.worstTime - 3 * MINUTE)}
      >
        <RouteBadge route={data.network.routes[row.route]!} name={name} />
        <span className="quiet">
          {formatHour(row.hour)}, {data.areas.names[area]}
        </span>
      </button>
      <span
        className="count"
        title="Times a full bus left someone at a stop. One rider can be left more than once."
      >
        {formatNumber(row.leftBehind)}
      </span>
      <button
        disabled={working}
        aria-label={`Add a bus to ${name}, ${formatHour(row.hour)}`}
        onClick={() => void addBus(bus)}
      >
        Add
      </button>
    </li>
  )
}
