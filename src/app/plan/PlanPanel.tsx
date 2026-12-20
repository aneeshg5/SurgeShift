import { useState } from 'react'
import { Search } from '../day/Search.tsx'
import { useStore } from '../store.ts'
import { Comparison } from './Comparison.tsx'
import { CrowdedList } from './CrowdedList.tsx'
import { ExtraBuses } from './ExtraBuses.tsx'
import { Results } from './Results.tsx'

const TABS = ['Results', 'Extra buses', 'Full buses'] as const

/** The comparison stays in view. The detail behind it is split so each part fits on one screen. */
export function PlanPanel() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Results')
  const changingDay = useStore((s) => s.working === 'day')
  return (
    <div className="panel" aria-busy={changingDay}>
      <Comparison />
      <div className="segmented tabs" role="group" aria-label="Details">
        {TABS.map((name) => (
          <button key={name} aria-pressed={name === tab} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="tab-body">
        {tab === 'Results' && <Results />}
        {tab === 'Extra buses' && <ExtraBuses />}
        {tab === 'Full buses' && (
          <>
            <Search />
            <CrowdedList />
          </>
        )}
      </div>
      <p className="caveat">
        Simulated, and likely a high estimate. <a href="#how-it-works">See why</a>
      </p>
    </div>
  )
}
