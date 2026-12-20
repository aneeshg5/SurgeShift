interface Entry<T> {
  time: number
  /** Breaks ties, so that simultaneous events always run in the same order. */
  order: number
  item: T
}

/** A binary heap, earliest first. */
export class EventQueue<T> {
  private readonly heap: Entry<T>[] = []

  push(time: number, order: number, item: T): void {
    const heap = this.heap
    let i = heap.push({ time, order, item }) - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!this.before(i, parent)) break
      this.swap(i, parent)
      i = parent
    }
  }

  pop(): Entry<T> | undefined {
    const heap = this.heap
    const first = heap[0]
    const last = heap.pop()
    if (!first || !last || heap.length === 0) return first
    heap[0] = last
    let i = 0
    for (;;) {
      const left = 2 * i + 1
      let smallest = i
      if (left < heap.length && this.before(left, smallest)) smallest = left
      if (left + 1 < heap.length && this.before(left + 1, smallest)) smallest = left + 1
      if (smallest === i) return first
      this.swap(i, smallest)
      i = smallest
    }
  }

  private before(a: number, b: number): boolean {
    const x = this.heap[a]!
    const y = this.heap[b]!
    return x.time < y.time || (x.time === y.time && x.order < y.order)
  }

  private swap(a: number, b: number): void {
    const held = this.heap[a]!
    this.heap[a] = this.heap[b]!
    this.heap[b] = held
  }
}
