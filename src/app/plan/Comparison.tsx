import { formatNumber, formatPercent } from '../labels.ts'
import type { Expectation } from '../plans.ts'
import { resetPlan, useStore } from '../store.ts'

/** The main result: today's schedule against the plan, on versions of the day it never saw. */
export function Comparison() {
  const expected = useStore((s) => s.expected)
  const buses = useStore((s) => s.buses)
  const edited = useStore((s) => s.edited)
  const riders = useStore((s) => s.scheduled!.run.summary.riders)
  const working = useStore((s) => s.working !== undefined)

  if (buses.length === 0) {
    return (
      <section className="comparison">
        <h2>Current schedule</h2>
        <p>
          {edited
            ? 'There are no extra buses in your plan, so nothing changes.'
            : 'No extra bus is worth its cost on this day. The current schedule already copes.'}
        </p>
        {edited && (
          <button className="primary" onClick={() => void resetPlan()}>
            Use the SurgeShift plan
          </button>
        )}
      </section>
    )
  }
  if (!expected) return <p className="comparison waiting">Testing your changes</p>
  const name = edited ? 'Your plan' : 'SurgeShift'
  const change = expected.plan.passedUp / expected.current.passedUp - 1

  return (
    <section className="comparison" aria-busy={working}>
      <h2>{name} vs current schedule</h2>
      <p className="headline">
        <strong>{formatPercent(Math.abs(change))}</strong>
        <span>
          {change <= 0 ? 'fewer' : 'more'} riders <br />
          left behind by a full bus
        </span>
      </p>
      <p className="quiet bars-title">
        Riders left behind, of about {formatNumber(Math.round(riders / 100) * 100)} that day
      </p>
      <PassedBars expected={expected} name={name} />
    </section>
  )
}

function PassedBars({ expected, name }: { expected: Expectation; name: string }) {
  const bars = [
    { label: 'Current schedule', value: expected.current.passedUp, kind: 'before' },
    ...(expected.rule
      ? [{ label: 'Busiest routes', value: expected.rule.passedUp, kind: 'rule' }]
      : []),
    { label: name, value: expected.plan.passedUp, kind: 'after' },
  ]
  const most = Math.max(...bars.map((bar) => bar.value))
  return (
    <dl className="bars">
      {bars.map(({ label, value, kind }) => (
        <div
          key={kind}
          title={kind === 'rule' ? 'The same number of buses on the busiest routes' : undefined}
        >
          <dt>{label}</dt>
          <span className="track">
            <i className={kind} style={{ width: `${(100 * value) / most}%` }} />
          </span>
          <dd>{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  )
}
