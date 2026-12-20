import type { Expected } from '../../core/day-plan.ts'
import {
  formatMinutes,
  formatMoney,
  formatNumber,
  formatPercent,
  signedPercent,
} from '../labels.ts'
import { useStore } from '../store.ts'

const ROWS: { label: string; value: (e: Expected) => number; format: (n: number) => string }[] = [
  { label: 'Hours waiting', value: (e) => e.totalWaitHours, format: formatNumber },
  { label: 'Average wait', value: (e) => e.meanWait, format: formatMinutes },
  { label: 'Gave up waiting', value: (e) => e.gaveUp, format: formatNumber },
]

/** The smaller results, what the plan costs and how it was tested. */
export function Results() {
  const expected = useStore((s) => s.expected)
  const buses = useStore((s) => s.buses.length)
  const edited = useStore((s) => s.edited)
  const riders = useStore((s) => s.scheduled!.run.summary.riders)
  if (!expected || buses === 0) return <p className="quiet">No extra buses to compare.</p>

  const facts: [string, string][] = [
    [
      'Cost',
      `${buses} extra ${buses === 1 ? 'bus' : 'buses'}, ${formatMoney(expected.cost)} a day`,
    ],
    ['Left behind now', `${formatPercent(expected.current.passedUp / riders)} of riders`],
    ['Range of the change', expected.range.map(signedPercent).join(' to ')],
    ...(expected.rule ? [['Busiest routes', 'Same buses, simple rule'] as [string, string]] : []),
    ['Tested on', edited ? '8 versions of this day' : '8 unseen versions of this day'],
  ]
  return (
    <>
      <table className="outcome">
        <thead>
          <tr>
            <td />
            <th scope="col">Current</th>
            <th scope="col">{edited ? 'Your plan' : 'SurgeShift'}</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(({ label, value, format }) => {
            const [before, after] = [value(expected.current), value(expected.plan)]
            return (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{format(before)}</td>
                <td>{format(after)}</td>
                <td>{before === 0 ? 'none' : signedPercent(after / before - 1)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <dl className="plan-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
