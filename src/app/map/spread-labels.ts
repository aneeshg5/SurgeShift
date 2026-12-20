interface Label {
  trip: number
  x: number
  y: number
}

/**
 * How far to raise each label, in label heights, so that buses close together can all be read.
 * Labels ease from where they were in the last frame, so they slide instead of jumping.
 */
export function spreadLabels(
  labels: Label[],
  [width, height]: [number, number],
  previous: Map<number, number>,
): Map<number, number> {
  const placed: { x: number; y: number }[] = []
  const lifts = new Map<number, number>()
  const nearestFirst = labels.toSorted((a, b) => b.y - a.y || a.trip - b.trip)
  for (const label of nearestFirst) {
    let y = label.y
    for (let tries = 0; tries < 6; tries++) {
      const hit = placed.find((p) => Math.abs(p.x - label.x) < width && Math.abs(p.y - y) < height)
      if (!hit) break
      y = hit.y - height
    }
    placed.push({ x: label.x, y })
    const goal = (label.y - y) / height
    const now = previous.get(label.trip) ?? goal
    lifts.set(label.trip, now + (goal - now) * 0.18)
  }
  return lifts
}
