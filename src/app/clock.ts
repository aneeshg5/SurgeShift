import { useSyncExternalStore } from 'react'
import { HOUR } from '../core/time.ts'

/** The part of the service day the app shows: 5 am until 3 am the next morning. */
export const DAY_START = 5 * HOUR
export const DAY_END = 27 * HOUR

/** Simulated seconds per real second. */
export const SPEEDS = [30, 120, 480] as const

type Listener = () => void

/**
 * The simulated time of day. It changes every frame, so it lives outside React: the map reads it
 * directly, and components that show it subscribe at the rate they need.
 */
class Clock {
  time = 8.75 * HOUR
  playing = false
  speed: number = SPEEDS[1]
  private readonly listeners = new Set<Listener>()

  subscribe = (listener: Listener): Listener => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  seek(time: number): void {
    this.time = Math.min(DAY_END, Math.max(DAY_START, time))
    this.notify()
  }

  setPlaying(playing: boolean): void {
    if (playing && this.time >= DAY_END) this.time = DAY_START
    this.playing = playing
    this.notify()
  }

  setSpeed(speed: number): void {
    this.speed = speed
    this.notify()
  }

  /** Moves time on by one frame. */
  advance(realSeconds: number): void {
    if (!this.playing) return
    this.time += Math.min(realSeconds, 0.1) * this.speed
    if (this.time >= DAY_END) {
      this.time = DAY_END
      this.playing = false
    }
    this.notify()
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }
}

export const clock = new Clock()

/** The time rounded down to `step` seconds, so a component redraws only when its text changes. */
export function useClockTime(step: number): number {
  return useSyncExternalStore(clock.subscribe, () => Math.floor(clock.time / step) * step)
}

export function useClockState(): { playing: boolean; speed: number } {
  const playing = useSyncExternalStore(clock.subscribe, () => clock.playing)
  const speed = useSyncExternalStore(clock.subscribe, () => clock.speed)
  return { playing, speed }
}
