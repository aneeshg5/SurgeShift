/** Black or white, whichever reads better on this color. MTD's own pairings sometimes fall short. */
export function readableOn(background: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(background.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#10161d' : '#ffffff'
}

/** Lifts very dark route colors so they can be seen on the map at night. */
export function forNight(color: string): string {
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  const light = 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!
  const mix = Math.max(0, Math.min(0.6, (100 - light) / 160))
  return `rgb(${rgb.map((v) => Math.round(v + (255 - v) * mix)).join(',')})`
}
