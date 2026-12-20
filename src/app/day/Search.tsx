import { useMemo, useState } from 'react'
import { clock } from '../clock.ts'
import { goTo, select, useStore } from '../store.ts'

/** Finds a stop or a route by name, for anyone not using the map. */
export function Search() {
  const data = useStore((s) => s.data)!
  const [text, setText] = useState('')
  const choices = useMemo(() => {
    const found = new Map<string, () => void>()
    data.network.routes.forEach((route, index) =>
      found.set(`${route.number} ${route.name}`, () => select({ kind: 'route', route: index })),
    )
    data.areas.names.forEach((name, area) => {
      if (!found.has(name)) found.set(name, () => goTo(area, clock.time))
    })
    return found
  }, [data])
  const change = (value: string) => {
    const open = choices.get(value)
    setText(open ? '' : value)
    open?.()
  }

  return (
    <>
      <input
        className="search"
        type="search"
        list="places"
        placeholder="Find a stop or route"
        aria-label="Find a stop or route"
        value={text}
        onChange={(event) => change(event.target.value)}
      />
      <datalist id="places">
        {[...choices.keys()].map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  )
}
