import { useEffect, useMemo, useRef, useState } from 'react'
import { formatClock, HOUR, MINUTE } from '../../core/time.ts'
import { clock, DAY_END, DAY_START, SPEEDS, useClockState, useClockTime } from '../clock.ts'
import { formatNumber } from '../labels.ts'
import { useStore, type Replay } from '../store.ts'

const STEP = 3 * MINUTE
const HEIGHT = 64
const TIMES = Array.from(
  { length: (DAY_END - DAY_START) / STEP + 1 },
  (_, i) => DAY_START + i * STEP,
)

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

function useWaitingSeries(replay: Replay | undefined, area: number | undefined): number[] {
  return useMemo(() => {
    if (!replay) return []
    const { waiting } = replay
    return TIMES.map((time) => (area === undefined ? waiting.total(time) : waiting.at(area, time)))
  }, [replay, area])
}

export function Timeline() {
  const scheduled = useStore((s) => s.scheduled)
  const edited = useStore((s) => s.edited)
  const planned = useStore((s) => s.planned)
  const names = useStore((s) => s.data?.areas.names)
  const area = useStore((s) => (s.selection?.kind === 'stop' ? s.selection.area : undefined))
  const before = useWaitingSeries(scheduled, area)
  const after = useWaitingSeries(planned, area)
  const { playing, speed } = useClockState()
  const time = useClockTime(MINUTE)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement).closest(
        'button, select, input, a, [role=slider]',
      )
      if (event.key !== ' ' || typing) return
      event.preventDefault()
      clock.setPlaying(!clock.playing)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  return (
    <footer className="timeline">
      <div className="transport">
        <button className="play" disabled={!scheduled} onClick={() => clock.setPlaying(!playing)}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <output className="clock">{formatClock(time)}</output>
        <div className="segmented" role="group" aria-label="Speed">
          {SPEEDS.map((option) => (
            <button
              key={option}
              aria-pressed={speed === option}
              onClick={() => clock.setSpeed(option)}
            >
              {option}×
            </button>
          ))}
        </div>
      </div>
      <div className="chart-area">
        <p className="chart-title">
          People waiting {area === undefined ? 'at all stops' : `at ${names?.[area]}`}
          {after.length > 0 && (
            <span className="legend">
              <i className="key before" /> Current schedule <i className="key after" />{' '}
              {edited ? 'Your plan' : 'With SurgeShift'}
            </span>
          )}
        </p>
        <Chart before={before} after={after} />
      </div>
    </footer>
  )
}

function Chart({ before, after }: { before: number[]; after: number[] }) {
  const { ref, width } = useWidth()
  const time = useClockTime(MINUTE)
  const [hover, setHover] = useState<number>()
  const most = Math.max(10, ...before, ...after)
  const x = (t: number) => ((t - DAY_START) / (DAY_END - DAY_START)) * width
  const y = (n: number) => HEIGHT - (n / most) * (HEIGHT - 6)
  const line = (series: number[]) =>
    series.map((n, i) => `${i ? 'L' : 'M'}${x(TIMES[i]!).toFixed(1)},${y(n).toFixed(1)}`).join('')
  const timeAt = (event: React.PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect()
    return DAY_START + ((event.clientX - box.left) / box.width) * (DAY_END - DAY_START)
  }
  const index =
    hover === undefined
      ? -1
      : Math.min(TIMES.length - 1, Math.max(0, Math.round((hover - DAY_START) / STEP)))
  const onKeyDown = (event: React.KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: -5 * MINUTE,
      ArrowRight: 5 * MINUTE,
      PageDown: -HOUR,
      PageUp: HOUR,
    }
    const ends: Record<string, number> = { Home: DAY_START, End: DAY_END }
    const to = ends[event.key] ?? clock.time + (steps[event.key] ?? NaN)
    if (Number.isNaN(to)) return
    event.preventDefault()
    clock.seek(to)
  }

  return (
    <div
      ref={ref}
      className="chart"
      role="slider"
      tabIndex={0}
      aria-label="Time of day"
      aria-valuemin={DAY_START}
      aria-valuemax={DAY_END}
      aria-valuenow={time}
      aria-valuetext={formatClock(time)}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        clock.seek(timeAt(event))
      }}
      onPointerMove={(event) => {
        setHover(timeAt(event))
        if (event.buttons) clock.seek(timeAt(event))
      }}
      onPointerLeave={() => setHover(undefined)}
    >
      <svg width={width} height={HEIGHT + 18} aria-hidden>
        {before.length > 0 && (
          <>
            <path className="area" d={`${line(before)}L${width},${HEIGHT}L0,${HEIGHT}Z`} />
            <path className="line before" d={line(before)} />
          </>
        )}
        {after.length > 0 && <path className="line after" d={line(after)} />}
        <line className="axis" x1={0} x2={width} y1={HEIGHT} y2={HEIGHT} />
        {Array.from({ length: 11 }, (_, i) => DAY_START + (1 + 2 * i) * HOUR).map((t) => (
          <text key={t} x={x(t)} y={HEIGHT + 14} textAnchor="middle">
            {formatClock(t).replace(':00', '')}
          </text>
        ))}
        <line className="now" x1={x(time)} x2={x(time)} y1={0} y2={HEIGHT} />
      </svg>
      {index >= 0 && before.length > 0 && (
        <span
          className="chart-tip"
          style={{ left: Math.min(width - 80, Math.max(80, x(TIMES[index]!))) }}
        >
          {formatClock(TIMES[index]!)}: {formatNumber(before[index]!)}
          {after.length > 0 && `, ${formatNumber(after[index]!)} with the extra buses`}
        </span>
      )}
    </div>
  )
}
