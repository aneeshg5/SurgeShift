import type { DaySummary } from '../../core/summary.ts'
import { formatMinutes, formatMoney, formatNumber } from '../labels.ts'
import { show, useStore } from '../store.ts'

/** "−51", or "none" when the two are as good as equal. */
function change(before: number, after: number, format: (n: number) => string): string {
  const size = Math.abs(after - before)
  // Waits often change by less than a tenth of a minute, so show those in seconds.
  const text = format === formatMinutes && size < 60 ? `${Math.round(size)} sec` : format(size)
  if (/^0\b(?!\.)/.test(text)) return 'none'
  return `${after < before ? '−' : '+'}${text}`
}

const ROWS: { label: string; value: (s: DaySummary) => number; format: (n: number) => string }[] = [
  { label: 'Passed by a full bus', value: (s) => s.passedUp, format: formatNumber },
  { label: 'Average wait', value: (s) => s.meanWait, format: formatMinutes },
  { label: 'One in ten wait over', value: (s) => s.longWait, format: formatMinutes },
  { label: 'Total hours waiting', value: (s) => s.totalWaitHours, format: formatNumber },
  { label: 'Gave up waiting', value: (s) => s.gaveUp, format: formatNumber },
]

/** "−70 to −11". Saved hours come in lowest first. */
function span(saved: number[]): string {
  const signed = (hours: number) => {
    const n = Math.round(-hours)
    return n === 0 ? '0' : `${n < 0 ? '−' : '+'}${formatNumber(Math.abs(n))}`
  }
  const [most, least] = [signed(saved.at(-1)!), signed(saved[0]!)]
  return most === least ? most : `${most} to ${least}`
}

export function Outcome() {
  const before = useStore((s) => s.scheduled!.run.summary)
  const plan = useStore((s) => s.planned?.run)
  const showing = useStore((s) => s.showing)
  const range = useStore((s) => s.range)
  const working = useStore((s) => s.working === 'plan')
  if (!plan) return null
  const saved = before.totalWaitHours - plan.summary.totalWaitHours

  return (
    <section className="result" aria-busy={working}>
      <h2>What changes</h2>
      <table className="outcome">
        <thead>
          <tr>
            <td />
            <th scope="col">Scheduled</th>
            <th scope="col">Your plan</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(({ label, value, format }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{format(value(before))}</td>
              <td>{format(value(plan.summary))}</td>
              <td>{change(value(before), value(plan.summary), format)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {saved > 0.5
          ? `${formatMoney(plan.cost)} to run, or ${formatMoney(plan.cost / saved)} for each hour of waiting saved.`
          : `${formatMoney(plan.cost)} to run, with no real time saved for riders.`}{' '}
        {range
          ? `In ${range.length} other random versions of this day, it changes waiting by ${span(range)} rider hours.`
          : 'Checking other random versions of this day.'}
      </p>
      <div className="toggle" role="group" aria-label="Day shown on the map">
        <button aria-pressed={showing === 'scheduled'} onClick={() => show('scheduled')}>
          Scheduled
        </button>
        <button aria-pressed={showing === 'planned'} onClick={() => show('planned')}>
          Your plan
        </button>
      </div>
    </section>
  )
}
