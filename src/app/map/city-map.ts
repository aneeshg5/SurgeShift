import * as maplibregl from 'maplibre-gl'
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { formatClock } from '../../core/time.ts'
import { clock } from '../clock.ts'
import type { CityData, Replay, Selection } from '../store.ts'
import { platformsServed, type Platform } from './platforms.ts'
import { FIGURES_FROM_ZOOM, StopLayer } from './stop-layer.ts'
import { spreadLabels } from './spread-labels.ts'
import { BusLayer, type DrawnBus } from './bus-layer.ts'
import { daylight, sunPosition } from './daylight.ts'
import { routeLines, stopPoints } from './route-lines.ts'
import { baseStyle, paintDaylight } from './style.ts'

maplibregl.setWorkerUrl(mapWorkerUrl)

const CAMPUS: [number, number] = [-88.2291, 40.1065]
const STOP_REFRESH_MS = 120
const ARTICULATED_METERS = 18.3
const STANDARD_METERS = 12.2

interface Handlers {
  onSelect: (selection: Selection | undefined) => void
  onHover: (
    hover: { x: number; y: number; nearEdge: boolean; target: Selection } | undefined,
  ) => void
  onTilesFailed: () => void
}

const rgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]

/** The map, its moving parts, and the frame loop that drives the clock. */
export class CityMap {
  private readonly map: maplibregl.Map
  private readonly buses: BusLayer
  private readonly data: CityData
  private readonly handlers: Handlers
  private readonly colors: [number, number, number][]
  private replay: Replay | undefined
  private selection: Selection | undefined
  private date = ''
  private ready = false
  private frame = 0
  private lastFrame = 0
  private pointer: { x: number; y: number } | undefined
  private lifts = new Map<number, number>()
  private lastStops = 0
  private games: maplibregl.Marker[] = []
  private readonly shelters = new StopLayer()
  private platforms: Platform[] = []
  /** People drawn at each stop, easing toward the true number. */
  private readonly crowds = new Map<number, number>()
  private routesDrawn = ''
  private light = -1
  private drawn: { trip: number; position: [number, number] }[] = []
  private readonly waitingShown = new Map<number, number>()

  constructor(container: HTMLElement, data: CityData, handlers: Handlers) {
    this.data = data
    this.handlers = handlers
    this.buses = new BusLayer(data.network.routes)
    this.colors = data.network.routes.map((route) => rgb(route.color))
    this.map = new maplibregl.Map({
      container,
      style: baseStyle(),
      center: CAMPUS,
      zoom: 14.6,
      pitch: 52,
      bearing: -18,
      minZoom: 10.5,
      maxZoom: 20,
      maxPitch: 70,
      maxBounds: [
        [-88.55, 39.9],
        [-87.95, 40.32],
      ],
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
    })
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-left')
    this.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    this.map.on('style.load', () => this.addLayers())
    this.map.on('error', ({ error }) => {
      if (/openfreemap|fetch/i.test(error.message)) this.handlers.onTilesFailed()
    })
    this.map.on('click', (event) => this.handlers.onSelect(this.targetAt(event.point)))
    this.map.on('mousemove', (event) => {
      this.pointer = event.point
      this.updateHover()
    })
    this.map.on('mouseout', () => {
      this.pointer = undefined
      this.handlers.onHover(undefined)
    })
    this.frame = requestAnimationFrame(this.tick)
  }

  destroy(): void {
    cancelAnimationFrame(this.frame)
    this.map.remove()
  }

  /** The day and the selection change together, because a selected bus only exists on its own day. */
  setScene(replay: Replay | undefined, selection: Selection | undefined, date: string): void {
    const newDay = replay !== this.replay
    if (date !== this.date) this.light = -1
    this.replay = replay
    this.selection = selection
    this.date = date
    this.showGames()
    this.lastStops = 0
    if (!this.ready) return
    if (newDay) this.refreshRoutes()
    else this.styleRoutes()
  }

  /** Marks the venue of any game that day. */
  private showGames(): void {
    for (const marker of this.games) marker.remove()
    this.games = this.data.places.games
      .filter((game) => game.date === this.date)
      .map((game) => {
        const element = document.createElement('div')
        element.className = 'event-pin'
        element.textContent = `${game.name}, ${formatClock(game.start)}`
        return new maplibregl.Marker({ element, anchor: 'bottom' })
          .setLngLat(game.position)
          .addTo(this.map)
      })
  }

  private updateHover(): void {
    if (!this.pointer) return
    const target = this.targetAt(this.pointer)
    this.map.getCanvas().style.cursor = target ? 'pointer' : ''
    const nearEdge = this.pointer.x > this.map.getContainer().clientWidth - 260
    this.handlers.onHover(target && { x: this.pointer.x, y: this.pointer.y, nearEdge, target })
  }

  flyTo(position: [number, number], zoom: number): void {
    this.map.flyTo({
      center: position,
      zoom,
      // Keep the stop clear of the details panel.
      padding: this.map.getContainer().clientWidth > 700 ? { right: 340 } : { bottom: 200 },
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400,
    })
  }

  private addLayers(): void {
    const { network, areas } = this.data
    const empty = { type: 'FeatureCollection' as const, features: [] }
    this.map.addSource('routes', { type: 'geojson', data: empty })
    this.map.addSource('stops', { type: 'geojson', data: stopPoints(network, areas) })
    const line = { 'line-cap': 'round', 'line-join': 'round' } as const
    // Lines get thinner as more routes share a street, so a bundle stays within the road.
    const share = ['/', 1, ['max', 1, ['/', ['get', 'sharing'], 5]]]
    const width = (base: number) => ['*', base, share]
    const sized = (value: (base: number) => unknown) =>
      [
        'interpolate',
        ['exponential', 1.5],
        ['zoom'],
        11,
        value(1.1),
        14,
        value(2.6),
        16,
        value(4),
        19,
        value(9),
      ] as never
    const offset = sized((base) => ['*', ['get', 'slot'], width(base)])
    this.map.addLayer(
      {
        id: 'route-edges',
        type: 'line',
        source: 'routes',
        layout: line,
        paint: { 'line-width': sized((base) => ['+', 1.6, width(base)]), 'line-offset': offset },
      },
      'buildings',
    )
    this.map.addLayer(
      {
        id: 'route-lines',
        type: 'line',
        source: 'routes',
        layout: line,
        paint: {
          'line-color': ['get', 'color'],
          'line-width': sized(width),
          'line-offset': offset,
        },
      },
      'buildings',
    )
    const waiting = ['coalesce', ['feature-state', 'waiting'], 0] as never
    this.map.addLayer({
      id: 'stops',
      type: 'circle',
      source: 'stops',
      minzoom: 11,
      paint: {
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          11,
          ['*', 0.7, ['sqrt', waiting]],
          13,
          ['*', 1.3, ['sqrt', waiting]],
          15,
          ['+', 2.2, ['*', 1.9, ['sqrt', waiting]]],
          18,
          ['+', 5, ['*', 3.6, ['sqrt', waiting]]],
        ] as never,
        'circle-color': [
          'interpolate',
          ['linear'],
          waiting,
          0,
          '#ffffff',
          1,
          '#ffd9a0',
          15,
          '#f08a24',
          50,
          '#c62f1d',
        ] as never,
        // The figures take over from the circles up close.
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 15.4, 0.88, 16.2, 0] as never,
        'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 15.4, 1, 16.2, 0] as never,
        'circle-stroke-color': '#1b2430',
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0, 14.5, 1.1] as never,
        'circle-pitch-alignment': 'map',
      },
    })
    this.map.addLayer({
      id: 'chosen-stop',
      type: 'circle',
      source: 'stops',
      filter: ['==', ['id'], -1],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 9, 18, 34] as never,
        'circle-opacity': 0,
        'circle-stroke-color': '#2473f2',
        'circle-stroke-width': 3.5,
        'circle-pitch-alignment': 'map',
      },
    })
    this.map.addLayer(this.shelters)
    this.map.addLayer(this.buses)
    this.ready = true
    this.refreshRoutes()
  }

  private refreshRoutes(): void {
    const source = this.map.getSource<maplibregl.GeoJSONSource>('routes')
    if (source && this.replay) {
      // Adding a bus rarely changes which streets are served, and working out the lines is slow.
      const { patterns } = this.data.network
      const shapes = new Set(this.replay.run.trips.map((trip) => patterns[trip.pattern]!.shape))
      const key = [...shapes].sort((a, b) => a - b).join()
      if (key !== this.routesDrawn) {
        source.setData(routeLines(this.data.network, this.replay.run))
        this.platforms = platformsServed(this.data.network, this.replay.run)
        this.crowds.clear()
      }
      this.routesDrawn = key
    }
    this.styleRoutes()
  }

  private selectedRoute(): number | undefined {
    const { selection, replay } = this
    if (selection?.kind === 'route') return selection.route
    const trip = selection?.kind === 'bus' ? replay?.run.trips[selection.trip] : undefined
    return trip && this.data.network.patterns[trip.pattern]!.route
  }

  private styleRoutes(): void {
    const area = this.selection?.kind === 'stop' ? this.selection.area : -1
    this.map.setFilter('chosen-stop', ['==', ['id'], area])
    const route = this.selectedRoute()
    const opacity = route === undefined ? 1 : ['case', ['==', ['get', 'route'], route], 1, 0.12]
    for (const layer of ['route-lines', 'route-edges']) {
      this.map.setPaintProperty(layer, 'line-opacity', opacity as never)
    }
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick)
    clock.advance((now - this.lastFrame) / 1000)
    this.lastFrame = now
    if (!this.ready || !this.replay) return
    this.drawBuses()
    this.drawCrowds()
    if (now - this.lastStops > STOP_REFRESH_MS) {
      this.lastStops = now
      this.drawWaiting()
      this.drawDaylight()
      this.updateHover()
    }
  }

  private drawBuses(): void {
    const { network, assumptions } = this.data
    const { run, motion } = this.replay!
    const route = this.selectedRoute()
    const active = motion.busesAt(clock.time)
    this.drawn = active.map(({ trip, position }) => ({ trip, position }))
    const onScreen = this.drawn.map(({ trip, position }) => ({
      trip,
      ...this.map.project(position),
    }))
    this.lifts = spreadLabels(onScreen, BusLayer.labelSize(this.map.getZoom()), this.lifts)
    const buses = active.map((bus): DrawnBus => {
      const trip = run.trips[bus.trip]!
      const busRoute = network.patterns[trip.pattern]!.route
      const articulated = trip.capacity === assumptions.seatedAndStanding60ft.value
      return {
        position: bus.position,
        heading: bus.heading,
        length: articulated ? ARTICULATED_METERS : STANDARD_METERS,
        load: bus.onboard / trip.capacity,
        color: this.colors[busRoute]!,
        route: busRoute,
        lift: this.lifts.get(bus.trip) ?? 0,
        extra: trip.extra,
        faded: route !== undefined && route !== busRoute,
      }
    })
    this.buses.setBuses(buses)
  }

  private drawCrowds(): void {
    if (this.map.getZoom() < FIGURES_FROM_ZOOM) return
    const visible = this.platformsInView()
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const crowds = visible.map(({ stop }) => {
      const people = this.replay!.waitingAtStops.at(stop, clock.time)
      const drawn = this.crowds.get(stop) ?? people
      const gap = people - drawn
      const next = still || Math.abs(gap) < 0.05 ? people : drawn + gap * 0.15
      this.crowds.set(stop, next)
      return next
    })
    this.shelters.setStops(visible, crowds)
  }

  private platformsInView(): Platform[] {
    const bounds = this.map.getBounds()
    const [west, south, east, north] = [
      bounds.getWest(),
      bounds.getSouth(),
      bounds.getEast(),
      bounds.getNorth(),
    ]
    const edge = 0.001
    return this.platforms.filter(
      ({ position: [lng, lat] }) =>
        lng > west - edge && lng < east + edge && lat > south - edge && lat < north + edge,
    )
  }

  private stopUnder(point: { x: number; y: number }): number | undefined {
    const zoom = this.map.getZoom()
    if (zoom < FIGURES_FROM_ZOOM) return undefined
    const pixels = (2.5 * StopLayer.scaleAt(zoom) * 2 ** zoom) / 59860
    const near = this.platformsInView()
      .map(({ stop, position }) => {
        const at = this.map.project(position)
        return { stop, away: Math.hypot(at.x - point.x, at.y - pixels / 2 - point.y) }
      })
      .sort((a, b) => a.away - b.away)[0]
    return near && near.away < Math.max(14, pixels) ? this.data.areas.ofStop[near.stop] : undefined
  }

  private drawWaiting(): void {
    const { waiting } = this.replay!
    this.data.areas.names.forEach((_, area) => {
      const people = waiting.at(area, clock.time)
      if (people === (this.waitingShown.get(area) ?? 0)) return
      this.waitingShown.set(area, people)
      this.map.setFeatureState({ source: 'stops', id: area }, { waiting: people })
    })
  }

  private drawDaylight(): void {
    const { altitude, azimuth } = sunPosition(this.date, clock.time)
    const light = daylight(altitude)
    if (Math.abs(light - this.light) < 0.02) return
    this.light = light
    this.buses.light = light
    this.buses.sunAzimuth = azimuth
    this.shelters.light = light
    this.shelters.sunAzimuth = azimuth
    paintDaylight(this.map, light, azimuth)
  }

  private targetAt(point: { x: number; y: number }): Selection | undefined {
    if (!this.ready) return undefined
    let nearest: { trip: number; pixels: number } | undefined
    for (const bus of this.drawn) {
      const at = this.map.project(bus.position)
      // The label sits above the bus, so aim between the two.
      const lift = (this.lifts.get(bus.trip) ?? 0) * BusLayer.labelSize(this.map.getZoom())[1]
      const onBus = Math.hypot(at.x - point.x, at.y - point.y)
      const onLabel = Math.hypot(at.x - point.x, at.y - 18 - lift - point.y)
      const pixels = Math.min(onBus, onLabel)
      if (pixels < 15 && pixels < (nearest?.pixels ?? Infinity))
        nearest = { trip: bus.trip, pixels }
    }
    if (nearest) return { kind: 'bus', trip: nearest.trip }
    const area = this.stopUnder(point)
    if (area !== undefined) return { kind: 'stop', area }
    const box: [[number, number], [number, number]] = [
      [point.x - 4, point.y - 4],
      [point.x + 4, point.y + 4],
    ]
    const [stop] = this.map.queryRenderedFeatures(box, { layers: ['stops'] })
    if (stop) return { kind: 'stop', area: Number(stop.id) }
    const [line] = this.map.queryRenderedFeatures(box, { layers: ['route-lines'] })
    return line ? { kind: 'route', route: Number(line.properties.route) } : undefined
  }
}
