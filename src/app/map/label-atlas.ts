import type { Route } from '../../core/network.ts'
import { readableOn } from '../colors.ts'

export const LABEL_CELL = { width: 64, height: 48 }

/** Every route's number on its color, stacked in one image for the graphics card. */
export function drawLabelAtlas(routes: Route[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = LABEL_CELL.width
  canvas.height = LABEL_CELL.height * routes.length
  const context = canvas.getContext('2d')!
  context.font = '800 30px "Overpass Variable", sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'alphabetic'
  routes.forEach((route, i) => {
    const top = i * LABEL_CELL.height
    context.fillStyle = route.color
    context.fillRect(0, top, LABEL_CELL.width, LABEL_CELL.height)
    context.fillStyle = readableOn(route.color)
    context.fillText(route.number, LABEL_CELL.width / 2, top + 30)
  })
  return canvas
}
