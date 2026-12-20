import { useEffect, useRef, useState } from 'react'
import { clock } from '../clock.ts'
import { variantLabel } from '../labels.ts'
import { RouteBadge } from '../RouteBadge.tsx'
import {
  select,
  shownReplay,
  tilesFailed,
  useStore,
  type CityData,
  type Replay,
  type Selection,
} from '../store.ts'
import { CityMap } from './city-map.ts'

interface Hover {
  x: number
  y: number
  nearEdge: boolean
  target: Selection
}

export function MapView() {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<CityMap | undefined>(undefined)
  const [hover, setHover] = useState<Hover>()
  const data = useStore((s) => s.data)
  const date = useStore((s) => s.date)
  const replay = useStore(shownReplay)
  const selection = useStore((s) => s.selection)
  const focus = useStore((s) => s.focus)
  const working = useStore((s) => s.working)
  const mapNotice = useStore((s) => s.mapNotice)

  useEffect(() => {
    if (!data || !container.current) return
    const created = new CityMap(container.current, data, {
      onSelect: select,
      onHover: setHover,
      onTilesFailed: tilesFailed,
    })
    map.current = created
    return () => {
      created.destroy()
      map.current = undefined
    }
  }, [data])
  useEffect(() => map.current?.setScene(replay, selection, date), [data, replay, selection, date])
  useEffect(() => {
    if (focus) map.current?.flyTo(focus.position, focus.zoom)
  }, [focus])

  return (
    <>
      <div ref={container} className="map" role="application" aria-label="Map of buses and stops" />
      {working === 'day' && <p className="map-status">Simulating the day</p>}
      {mapNotice && working !== 'day' && (
        <p className="map-status" role="status">
          {mapNotice}
        </p>
      )}
      {hover && data && replay && (
        <div
          className={hover.nearEdge ? 'tooltip flip' : 'tooltip'}
          style={{ left: hover.x, top: hover.y }}
        >
          <HoverText target={hover.target} data={data} replay={replay} />
        </div>
      )}
    </>
  )
}

function HoverText({
  target,
  data,
  replay,
}: {
  target: Selection
  data: CityData
  replay: Replay
}) {
  if (target.kind === 'stop') {
    return (
      <>
        <strong>{data.areas.names[target.area]}</strong>
        <br />
        {replay.waiting.at(target.area, clock.time)} waiting
      </>
    )
  }
  if (target.kind === 'route') {
    const route = data.network.routes[target.route]!
    return <RouteBadge route={route} name={route.name} />
  }
  const trip = replay.run.trips[target.trip]
  if (!trip) return null
  const pattern = data.network.patterns[trip.pattern]!
  const visit = Math.max(
    replay.run.result.tripOffsets[target.trip]!,
    replay.motion.visitAt(target.trip, clock.time),
  )
  return (
    <>
      <RouteBadge
        route={data.network.routes[pattern.route]!}
        name={variantLabel(data.network, pattern.variant).name}
      />
      <br />
      {replay.run.result.onboard[visit]} of {trip.capacity} on board
    </>
  )
}
