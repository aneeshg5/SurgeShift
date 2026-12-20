import { useEffect, useRef, useState } from 'react'
import type { Assumptions } from '../../core/assumptions.ts'
import { formatMoney, formatPercent } from '../labels.ts'
import { loadJson } from '../load-json.ts'
import { useStore } from '../store.ts'
import { CrowdingChart, type Comparison } from './CrowdingChart.tsx'

interface Validation {
  averageRideMiles: { reported: number; simulated: number }
  busiestTenthOfStops: { reported: number; simulated: number }
  crowding: Comparison[]
}

const percent = (n: number) => `${(100 * n).toFixed(1)}%`

const ASSUMPTION_NAMES: Record<keyof Assumptions, string> = {
  seatedAndStanding40ft: 'Riders a 40-foot bus can hold',
  seatedAndStanding60ft: 'Riders a 60-foot bus can hold',
  walkCatchmentMeters: 'How far people walk to a stop',
  busOverWalkMidpointMeters: 'Distance where half ride instead of walk',
  rideLengthFalloffMeters: 'How demand falls with distance',
  classTripShare: 'Student trips that are for class',
  classTravelWindowMinutes: 'Time before and after class that people travel',
  betweenClassesShare: 'Class trips that start at another class',
  studentRideShare: 'Rides taken by students',
  patienceMinutes: 'Longest anyone will wait',
  dailyDemandSpread: 'Day-to-day variation in ridership',
  gameBusShareBasketball: 'Basketball fans who take a bus',
  gameBusShareFootball: 'Football fans who take a bus',
  costPerBusHour: 'Cost of running a bus',
  minimumShiftHours: 'Shortest paid shift',
  deadheadSpeedKmh: 'Speed of an empty bus',
}

function amount(value: number, unit: string): string {
  if (unit === 'share') return `${Math.round(value * 1000) / 10}%`
  if (unit === 'USD') return `$${value} an hour`
  if (unit === 'm') return `${(value / 1609.34).toFixed(2)} miles`
  if (unit === 'km/h') return `${Math.round(value / 1.60934)} mph`
  if (unit === 'h') return `${value} ${value === 1 ? 'hour' : 'hours'}`
  return `${value} ${unit}`
}

export default function Method() {
  const [loaded, setLoaded] = useState<{ validation: Validation; assumptions: Assumptions }>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    Promise.all([loadJson<Validation>('validation'), loadJson<Assumptions>('assumptions')]).then(
      ([validation, assumptions]) => setLoaded({ validation, assumptions }),
      (reason: unknown) => setError(String(reason)),
    )
  }, [])
  const sheet = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    sheet.current?.showModal()
  }, [])
  const close = () => {
    location.hash = ''
  }

  return (
    <dialog
      ref={sheet}
      className="sheet"
      aria-labelledby="method-title"
      onClose={close}
      onClick={(event) => event.target === event.currentTarget && close()}
    >
      <article className="method">
        <header>
          <h1 id="method-title">How it works</h1>
          <button onClick={close}>Done</button>
        </header>
        <p className="lead">
          SurgeShift simulates a day of bus service, finds where full buses leave people behind, and
          chooses where a few extra buses help most.
        </p>
        <SeasonResult />
        <h2>How it chooses</h2>
        <ol className="steps">
          <li>It simulates four random versions of the day on MTD’s current schedule.</li>
          <li>It finds the hours and routes where full buses leave the most people behind.</li>
          <li>
            It tries an extra bus at each one, replays the day, and keeps the best for its cost.
          </li>
          <li>
            It repeats until it has six buses, or until no bus would save two hours of waiting for
            each hour it runs.
          </li>
        </ol>
        <p>
          Each plan is then scored on eight other versions of the day that it has not seen, with the
          same riders on both schedules. A rider counts as left behind if at least one bus was too
          full to let them on. Most get on a later bus. “Busiest routes” is our own simple rule for
          comparison: the same number of buses on the three routes with the most riders per trip, at
          their busiest hours. It is not how MTD works. MTD’s practice for extra buses is not
          public.
        </p>
        <h2>What is real</h2>
        <ul>
          <li>
            <strong>Every bus trip, stop and route line</strong> is from MTD’s published timetable
            for fall 2026. Where MTD’s line skipped a stop or left the street, mostly on the Hopper
            routes, Gold and Lime, we redrew that part along OpenStreetMap streets.
          </li>
          <li>
            <strong>How many people ride each route</strong> is from MTD’s route report for
            September 2026: 1,269,829 weekday rides and 178,133 on weekends.
          </li>
          <li>
            <strong>Class times and buildings</strong> are from the university’s fall 2026 course
            schedule. It does not list enrollment, so class sizes are our estimates.
          </li>
          <li>
            <strong>Where people live and work</strong> is from the 2020 Census, the American
            Community Survey and federal job counts.
          </li>
          <li>
            <strong>Home games</strong> use the announced attendance, published by ESPN.
          </li>
        </ul>

        <h2>What is simulated</h2>
        <p>
          MTD publishes how many people ride each route in a month, but not where or when they get
          on. We estimate that. Each route’s rides are spread over its trips and stops using class
          times, homes, jobs, and a 2019 survey of when people in town travel.
        </p>
        <p>
          Then the day plays out. Buses follow the timetable and fall behind when many people board.
          Riders take the first bus that has room and goes their way. If it is full, they wait for
          the next. Adding a bus replays the same day with the same riders, so nothing else changes.
        </p>

        {error && <p role="alert">Could not load the results: {error}</p>}
        {loaded && <Results validation={loaded.validation} />}
        {loaded && <AssumptionTable assumptions={loaded.assumptions} />}

        <h2>What it leaves out</h2>
        <ul>
          <li>
            Weather, road closures, traffic beyond what the timetable allows for, and buses that
            break down.
          </li>
          <li>Transfers. Each ride counts on its own, as it does in MTD’s report.</li>
          <li>
            What each stop looks like. Every stop is drawn with the same shelter, though many are
            only a sign. Each figure is one simulated rider, placed at the stop their bus leaves
            from.
          </li>
          <li>
            Weekend bus sizes. We know which routes used 60-foot buses on one April Monday, and
            assume the same routes use them every day.
          </li>
          <li>Extra buses MTD may run for games that are not in its timetable.</li>
          <li>
            Whether a driver and a bus are free. An extra bus here is a question, not a schedule.
          </li>
          <li>Days without classes, including fall break and finals.</li>
        </ul>

        <h2>Data credits</h2>
        <p>
          Data provided by the Champaign-Urbana Mass Transit District (CUMTD). For more information,
          visit <a href="https://mtd.dev">mtd.dev</a>. Archived bus positions by Darsh Poddar, CC BY
          4.0. Map data from OpenStreetMap contributors, served by OpenFreeMap. SurgeShift is a
          student project and is not run by or affiliated with MTD or the University of Illinois.
        </p>
      </article>
    </dialog>
  )
}

/** The result over every covered day, from the same file the app plans with. */
function SeasonResult() {
  const season = useStore((s) => s.data?.plans.season)
  if (!season) return null
  const { passedUp, waitHours } = season
  const cut = (total: { current: number }, value: number) =>
    formatPercent(1 - value / total.current)
  return (
    <table className="season">
      <caption>
        All {season.days} days with classes, {Math.round(season.buses / season.days)} extra buses a
        day at about {formatMoney(season.cost / season.days)}
      </caption>
      <thead>
        <tr>
          <td />
          <th scope="col">Same buses, busiest routes</th>
          <th scope="col">SurgeShift</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Fewer riders left behind by a full bus</th>
          <td>{cut(passedUp, passedUp.rule)}</td>
          <td>{cut(passedUp, passedUp.plan)}</td>
        </tr>
        <tr>
          <th scope="row">Less time spent waiting</th>
          <td>{cut(waitHours, waitHours.rule)}</td>
          <td>{cut(waitHours, waitHours.plan)}</td>
        </tr>
      </tbody>
    </table>
  )
}

function Results({ validation }: { validation: Validation }) {
  const { averageRideMiles: ride, busiestTenthOfStops: stops, crowding } = validation
  const unseen = crowding.at(-1)!
  return (
    <>
      <h2>How close it gets</h2>
      <p>
        We compared the model with things it was not given. It places riders about where they should
        be, but it puts too many of them on the fullest buses and leaves more buses nearly empty.
      </p>
      <table className="results">
        <thead>
          <tr>
            <th scope="col">Check</th>
            <th scope="col">Real</th>
            <th scope="col">Model</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Share of activity at the busiest tenth of stops</th>
            <td>{percent(stops.reported)}</td>
            <td>{percent(stops.simulated)}</td>
          </tr>
          <tr>
            <th scope="row">Buses with few seats left, or fuller</th>
            <td>{percent(unseen.all.fewSeatsOrFuller.observed)}</td>
            <td>{percent(unseen.all.fewSeatsOrFuller.simulated)}</td>
          </tr>
          <tr>
            <th scope="row">Buses with people standing, or full</th>
            <td>{percent(unseen.all.standing.observed)}</td>
            <td>{percent(unseen.all.standing.simulated)}</td>
          </tr>
          <tr>
            <th scope="row">Buses that are not nearly empty</th>
            <td>{percent(unseen.all.notEmpty.observed)}</td>
            <td>{percent(unseen.all.notEmpty.simulated)}</td>
          </tr>
        </tbody>
      </table>
      <p>
        The bus figures are from MTD’s live feed on Thursday, April 23, 2026, from 6 am to 8 pm. The
        model day uses April’s ridership with the fall timetable, without 17 Cherry, which did not
        run in April. April 23 was read only after the model was finished. We looked at two other
        April days while building it, and the model was off by about as much on those. MTD does not
        say exactly where “few seats” ends and “standing” begins, so part of the gap may be a
        difference in labels.
      </p>
      <p>
        Average ride length was used to set the model, so it is not a test:{' '}
        {ride.reported.toFixed(2)} miles reported, {ride.simulated.toFixed(2)} simulated.
      </p>
      <CrowdingChart day={unseen} />
    </>
  )
}

function AssumptionTable({ assumptions }: { assumptions: Assumptions }) {
  const entries = Object.entries(assumptions) as [
    keyof Assumptions,
    Assumptions[keyof Assumptions],
  ][]
  return (
    <>
      <details className="numbers">
        <summary>Every number we chose</summary>
        <div className="table-scroll">
          <table className="assumptions">
            <thead>
              <tr>
                <th scope="col">What</th>
                <th scope="col">Value</th>
                <th scope="col">Why</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(([name, { value, low, high, unit, why }]) => (
                <tr key={name}>
                  <th scope="row">{ASSUMPTION_NAMES[name]}</th>
                  <td>
                    {amount(value, unit)}
                    {low !== high && (
                      <span className="quiet">
                        {' '}
                        could be {amount(low, unit).replace(/ .*/, '')} to {amount(high, unit)}
                      </span>
                    )}
                  </td>
                  <td>{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
