import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl'
import { paletteFor, type Palette } from './daylight.ts'

const BASE = 'openmaptiles'
const ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']

type Interpolated = ['interpolate', ['exponential', number], ['zoom'], ...number[]]
const width = (...stops: number[]): Interpolated => [
  'interpolate',
  ['exponential', 1.6],
  ['zoom'],
  ...stops,
]

/** A plain base map from OpenStreetMap data, quiet enough for the buses to stand out. */
export function baseStyle(): StyleSpecification {
  const color = paletteFor(2)
  const isRoad = ['match', ['get', 'class'], ROAD_CLASSES, true, false] as never
  const isMajor = ['match', ['get', 'class'], ROAD_CLASSES.slice(0, 5), true, false] as never
  const isMinor = ['match', ['get', 'class'], ['minor', 'service'], true, false] as never
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { [BASE]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': color.land } },
      {
        id: 'grass',
        type: 'fill',
        source: BASE,
        'source-layer': 'landcover',
        filter: ['match', ['get', 'class'], ['grass', 'wood'], true, false],
        paint: { 'fill-color': color.park, 'fill-opacity': 0.55 },
      },
      {
        id: 'park',
        type: 'fill',
        source: BASE,
        'source-layer': 'park',
        paint: { 'fill-color': color.park },
      },
      {
        id: 'water',
        type: 'fill',
        source: BASE,
        'source-layer': 'water',
        paint: { 'fill-color': color.water },
      },
      {
        id: 'minor-edge',
        type: 'line',
        source: BASE,
        'source-layer': 'transportation',
        minzoom: 14,
        filter: isMinor,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color.roadEdge, 'line-width': width(14, 2, 18, 15) },
      },
      {
        id: 'major-edge',
        type: 'line',
        source: BASE,
        'source-layer': 'transportation',
        filter: isMajor,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color.roadEdge, 'line-width': width(11, 1.6, 14, 6, 18, 26) },
      },
      {
        id: 'minor',
        type: 'line',
        source: BASE,
        'source-layer': 'transportation',
        minzoom: 12.5,
        filter: isMinor,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color.road, 'line-width': width(12.5, 0.6, 14, 1.4, 18, 13) },
      },
      {
        id: 'major',
        type: 'line',
        source: BASE,
        'source-layer': 'transportation',
        filter: isMajor,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color.road, 'line-width': width(11, 1, 14, 4.6, 18, 23) },
      },
      {
        id: 'rail',
        type: 'line',
        source: BASE,
        'source-layer': 'transportation',
        minzoom: 12,
        filter: ['==', ['get', 'class'], 'rail'],
        paint: { 'line-color': color.roadEdge, 'line-width': 1.2, 'line-dasharray': [4, 3] },
      },
      {
        id: 'buildings',
        type: 'fill-extrusion',
        source: BASE,
        'source-layer': 'building',
        minzoom: 13.5,
        paint: {
          'fill-extrusion-color': color.building,
          'fill-extrusion-height': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13.5,
            0,
            14.5,
            ['coalesce', ['get', 'render_height'], 5],
          ],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.75,
        },
      },
      {
        id: 'street-names',
        type: 'symbol',
        source: BASE,
        'source-layer': 'transportation_name',
        minzoom: 13.5,
        filter: isRoad,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13.5, 10, 18, 14],
          // Beside the street, so names stay clear of the route lines.
          'text-offset': [
            'interpolate',
            ['linear'],
            ['zoom'],
            15,
            ['literal', [0, 1.3]],
            18,
            ['literal', [0, 3.2]],
          ],
        },
        paint: {
          'text-color': color.label,
          'text-halo-color': color.labelHalo,
          'text-halo-width': 1.4,
        },
      },
      {
        id: 'place-names',
        type: 'symbol',
        source: BASE,
        'source-layer': 'place',
        maxzoom: 14,
        filter: ['match', ['get', 'class'], ['city', 'town', 'village'], true, false],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 10, 12, 14, 17],
        },
        paint: {
          'text-color': color.label,
          'text-halo-color': color.labelHalo,
          'text-halo-width': 1.6,
        },
      },
    ],
  }
}

const PAINTED: [layer: string, property: string, color: keyof Palette][] = [
  ['land', 'background-color', 'land'],
  ['grass', 'fill-color', 'park'],
  ['park', 'fill-color', 'park'],
  ['water', 'fill-color', 'water'],
  ['minor-edge', 'line-color', 'roadEdge'],
  ['major-edge', 'line-color', 'roadEdge'],
  ['minor', 'line-color', 'road'],
  ['major', 'line-color', 'road'],
  ['rail', 'line-color', 'roadEdge'],
  ['buildings', 'fill-extrusion-color', 'building'],
  ['street-names', 'text-color', 'label'],
  ['street-names', 'text-halo-color', 'labelHalo'],
  ['place-names', 'text-color', 'label'],
  ['place-names', 'text-halo-color', 'labelHalo'],
  ['route-edges', 'line-color', 'routeEdge'],
]

export function paintDaylight(map: MapLibreMap, light: number, azimuth: number): void {
  const palette = paletteFor(light)
  for (const [layer, property, color] of PAINTED) {
    if (map.getLayer(layer)) map.setPaintProperty(layer, property as never, palette[color] as never)
  }
  if (map.getLayer('route-lines')) {
    map.setPaintProperty('route-lines', 'line-color', ['get', light < 0.9 ? 'nightColor' : 'color'])
  }
  map.setLight({ anchor: 'map', position: [1.5, azimuth, 45], intensity: 0.18 + 0.12 * light })
}
