import { readFileSync } from 'node:fs'
import type { Dataset } from '../src/core/scenario.ts'

export function loadDataset(): Dataset {
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
  return {
    network: read('public/data/network.json'),
    places: read('public/data/places.json'),
    targets: read('public/data/targets.json'),
    assumptions: read('public/data/assumptions.json'),
    articulatedShare: read('public/data/bus-sizes.json'),
  }
}
