# SurgeShift

SurgeShift replays a day of Champaign-Urbana bus service with simulated riders, shows where full buses
leave people behind, and tests what an extra bus would change. It is meant for MTD planners and open to
anyone who wants to see how the system behaves.

It began as a hackathon project on the C3 AI platform. This is a full rebuild that runs in a browser with
no server, accounts or keys.

## Run it

Needs Node 24 or newer.

```sh
npm install
npm run dev
```

## How it works

1. `pipeline/` turns the raw downloads into the files the app loads, and scales demand to MTD's ridership.
2. `src/core/` decides who rides when, moves the buses, and schedules extra ones. It has no interface code.
3. `src/app/` runs that in a web worker and draws the map.

A plan is tested on the same riders as the original day, so any change comes from the plan. With no extra
buses the results are identical, and a test checks this.

## What it finds

Across the 98 fall days with classes, six extra buses a day placed by SurgeShift cut the riders left
behind by a full bus by 18% and total waiting by 4%, for about $2,800 a day. The same number of buses on the three
busiest routes at their busiest hours cut them by 7% and 1.5%. Plans are chosen on four simulated versions
of each day and scored on eight others. `npm run plan` repeats this in about six minutes.

## How close it is

`npm run validate` compares the model with figures it was not fitted to. On April 23, 2026, which was read
only after the model was finished, 0.8% of MTD's buses reported people standing. The model gives 2.6%. It
overstates the worst crowding, so treat the benefit of an extra bus as a high estimate.

## Commands

| Command | Does |
|---|---|
| `npm test` | Unit tests |
| `npm run test:e2e` | Browser tests. Run `npx playwright install chromium` first |
| `npm run data`, then `calibrate`, `plan` and `validate` | Rebuild everything from the raw files |
| `npm run data:observed` | Rebuild the crowding tables from archived bus positions |

Sources are listed in [data/SOURCES.md](data/SOURCES.md). SurgeShift is a student project and is not run by
or affiliated with MTD or the University of Illinois.
