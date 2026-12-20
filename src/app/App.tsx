import { lazy, Suspense, useEffect, useState } from 'react'
import { DayPicker } from './day/DayPicker.tsx'
import { Search } from './day/Search.tsx'
import { Inspector } from './inspect/Inspector.tsx'
import { MapKey } from './map/MapKey.tsx'
import { MapView } from './map/MapView.tsx'
import { CrowdedList } from './plan/CrowdedList.tsx'
import { ExtraBuses } from './plan/ExtraBuses.tsx'
import { Outcome } from './plan/Outcome.tsx'
import { useStore } from './store.ts'
import { Timeline } from './timeline/Timeline.tsx'

const Method = lazy(() => import('./method/Method.tsx'))
const METHOD_HASH = '#how-it-works'

function useHash(): string {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const update = () => setHash(location.hash)
    addEventListener('hashchange', update)
    return () => removeEventListener('hashchange', update)
  }, [])
  return hash
}

export function App() {
  const error = useStore((s) => s.error)
  const ready = useStore((s) => s.scheduled !== undefined)
  const loaded = useStore((s) => s.data !== undefined)
  const changingDay = useStore((s) => s.working === 'day')
  const hash = useHash()

  if (hash === METHOD_HASH) {
    return (
      <Suspense fallback={<p className="loading">Loading</p>}>
        <Method />
      </Suspense>
    )
  }
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="intro">
          <header className="masthead">
            <h1>SurgeShift</h1>
            <a href={METHOD_HASH}>How it works</a>
          </header>
          <p className="quiet">
            Replay a fall day of Champaign-Urbana buses and test where an extra one would help.
          </p>
          <DayPicker />
          {loaded && <Search />}
          {error && (
            <p className="error" role="alert">
              {error}. <button onClick={() => location.reload()}>Reload</button>
            </p>
          )}
        </div>
        {ready && (
          <div className="panel" aria-busy={changingDay}>
            <CrowdedList />
            <ExtraBuses />
            <Outcome />
            <p className="caveat">
              Riders here are simulated from real ridership totals, class times and census data. The
              model shows more standing crowds than MTD’s buses reported last April, so read these
              numbers as a high estimate. <a href={METHOD_HASH}>See how it compares</a>
            </p>
          </div>
        )}
      </aside>
      <main className="stage">
        <MapView />
        {ready && <MapKey />}
        <Inspector />
      </main>
      <Timeline />
    </div>
  )
}
