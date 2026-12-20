# Data sources

Everything here is public. Files in `raw/` are unchanged downloads.

| File | What it is | From |
|---|---|---|
| `raw/mtd-gtfs-fall-2026.zip` | Timetable, stops and route lines | [MTD developer site](https://developer.mtd.org/gtfs/google_transit.zip) |
| `raw/mtd-board-packet-2026-*.pdf` | Rides, hours and miles by route for April and September 2026 | MTD board packets |
| `raw/bus-positions-2026-04-*` | Archived live bus positions and crowding levels | [dr-pod/data-dive-mtd-gtfs-rt](https://huggingface.co/datasets/dr-pod/data-dive-mtd-gtfs-rt), CC BY 4.0 |
| `raw/classes-fall-2026` | Class times and buildings | [U of I Course Explorer](https://courses.illinois.edu/cisapp/explorer/schedule/2026/fall.xml) |
| `raw/osm-*.json` | Streets and buildings | OpenStreetMap contributors, ODbL |
| `raw/census-2020-blocks.json`, `raw/acs-2024-*` | Residents and students by area | US Census Bureau |
| `raw/lodes-2024-*` | Jobs by block | US Census Bureau, LEHD |
| `raw/espn-*.json` | Home games and attendance | ESPN |

The archived bus positions (about 110 MB) are not in this repository. To rebuild the crowding tables, put
the files for April 23, 27 and 29 in those folders and run `npm run data:observed`.

`reference/` holds tables we typed or derived from these. The ridership tables add up to the totals MTD
prints. Time-of-day shares, the share of trips made for class and the stop concentration check come from
the 2019 MTD Ridership Study. Cost per hour and average ride length come from the National Transit
Database, report year 2025.

`assumptions.json` lists every number we had to choose, with a range and a reason.

To rebuild everything from these files, run `npm run data`, `calibrate`, `plan` and `validate` in order.
