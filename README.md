# SurgeShift

SurgeShift finds where a few extra buses would help most in Champaign-Urbana.

![Buses moving on the current schedule, then with SurgeShift](docs/demo.gif)

## Results

Simulated over 98 fall 2026 class days, with six extra buses a day:

| Compared with the current schedule | Busiest routes | SurgeShift |
|---|---|---|
| Fewer riders left behind by a full bus | 7% | **18%** |
| Less time spent waiting | 1.5% | **4%** |

- "Busiest routes" puts the same number of buses on the three busiest routes.
- The extra buses cost about $2,800 a day.
- The model overstates the worst crowding, so treat these as high estimates.

## How it works

1. Simulate a day of riders on MTD's published timetable.
2. Find the routes and hours where full buses leave people behind.
3. Try extra buses there and keep the ones that save the most waiting for their cost.
4. Score the plan on eight simulated versions of the day it has not seen.

## Run it

Needs Node 24 or newer. There is no server, account or key to set up.

```sh
npm install
npm run dev
```

Run the tests with `npm test`.

## Data

- Timetables, ridership, class times, census data and home games are real and public.
- Everything is listed in [the sources](data/SOURCES.md) and [the assumptions](data/assumptions.json).

## About

- SurgeShift began as a team project at a C3 AI hackathon and was rebuilt from scratch.
- It is not affiliated with MTD or the University of Illinois.
- The code is under the [MIT license](LICENSE). The data keeps its owners' terms.
