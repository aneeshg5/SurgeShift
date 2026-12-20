import { show, useStore } from '../store.ts'

/** Chooses which version of the day the map plays. */
export function VersionSwitch() {
  const showing = useStore((s) => s.showing)
  const ready = useStore((s) => s.planned !== undefined)
  const edited = useStore((s) => s.edited)
  if (!ready) return null
  return (
    <div className="version-switch segmented" role="group" aria-label="Version shown on the map">
      <button
        className="before"
        aria-pressed={showing === 'scheduled'}
        onClick={() => show('scheduled')}
      >
        Current schedule
      </button>
      <button
        className="after"
        aria-pressed={showing === 'planned'}
        onClick={() => show('planned')}
      >
        {edited ? 'Your plan' : 'With SurgeShift'}
      </button>
    </div>
  )
}
