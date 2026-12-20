import { lazy, Suspense, useEffect, useState } from 'react'
import { DayPicker } from './day/DayPicker.tsx'
import { Inspector } from './inspect/Inspector.tsx'
import { Logo } from './Logo.tsx'
import { MapKey } from './map/MapKey.tsx'
import { MapView } from './map/MapView.tsx'
import { PlanPanel } from './plan/PlanPanel.tsx'
import { VersionSwitch } from './map/VersionSwitch.tsx'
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
  const hash = useHash()

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="intro">
          <header className="masthead">
            <h1>
              <Logo />
              SurgeShift
            </h1>
            <a className="pill" href={METHOD_HASH}>
              How it works
            </a>
          </header>
          <DayPicker />
          {error && (
            <p className="error" role="alert">
              {error}. <button onClick={() => location.reload()}>Reload</button>
            </p>
          )}
        </div>
        {ready && <PlanPanel />}
      </aside>
      <main className="stage">
        <MapView />
        {ready && <VersionSwitch />}
        {ready && <MapKey />}
        <Inspector />
      </main>
      <Timeline />
      {hash === METHOD_HASH && (
        <Suspense>
          <Method />
        </Suspense>
      )}
    </div>
  )
}
