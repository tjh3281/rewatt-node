# ReWatt web dashboard

Campus energy dashboard for Universiti Malaya. It covers every faculty, with the Faculty of Law as the live pilot. It uses the same look as the ReWatt Android app.

```bash
cd dashboard
npm install
npm run dev      # http://localhost:5173
npm test         # checks that the figures add up
npm run build    # static site in dist/
```

## Pages

| Path | Page |
|---|---|
| `/` | UM campus: waste opportunity, faculty cards and comparison |
| `/:faculty` | Command Center: KPIs, live floor plan, ghost rooms, 7-day trend, comfort, suggestions |
| `/:faculty/ghost-rooms` | Ghost room queue with Confirm & switch off, action schedule, resolved today |
| `/:faculty/rooms` | Floor plan and roster; `?room=CODE` opens the room drawer |
| `/:faculty/occupancy` | Headcount, utilisation, weekly heatmap, consolidation candidates |
| `/:faculty/safety` | Fire (SGP41 VOC/NOx), CCTV face-check events, test alarms |
| `/:faculty/nodes` | Phone fleet; `?node=RW-CODE` opens node diagnostics |
| `/:faculty/reports` | Audit baseline, savings, waste by system, peak hours, space types, faculty comparison |
| `/settings` | Thresholds, tariff, the app's own rules, deployment, data source |

Faculties that are "Baseline only" show their audit estimate and what ReWatt would save there.

## Accounts

The dashboard always opens as the Facility Admin of Universiti Malaya. Switch accounts from the menu at the top right; a reload goes back to the Facility Admin.

| Account | Sees |
|---|---|
| Facility Admin | Universiti Malaya: every faculty, energy and safety |
| Home Owner | Their own home (`/home`), with its cameras |
| City Management | Harmony City residences (`/city`): fire and security only |

### City Management

This account is for the residence management of a city (shown as Harmony City, a general name). It gives them the latest safety information about their homes. It has no energy figures.

| Path | Page |
|---|---|
| `/city` | Map of the city with a pin per precinct (all clear, caution, alarm now), the latest alerts and the precincts |
| `/city/alerts` | Every fire and security alert from the last 7 days, with Acknowledge; `?p=<precinct>` filters it |
| `/city/fire` | Smoke and gas readings by precinct, and the fire alerts |
| `/city/security` | Armed homes, intruder and face-hidden alerts |
| `/city/precincts` | Homes & Contacts: every home in a precinct, grouped by phase, and its status right now; tap a home to call or message its owner; `?p=<precinct>` picks the precinct |

**Precincts:** completed, lived-in precincts. Unit numbers start with the phase code, for example V3-006.

| Precinct | Homes | Phases (code) |
|---|---|---|
| Valley Heights | Double-storey link homes | Phases 1–5 (V1–V5) |
| Green Park | Double-storey link and superlink homes | Green Park One to Seven (G1–G7); Seven handed over in 2025 |
| Hillside Residence | Gated and guarded freehold strata terrace and twin homes | Phases 1–3 (HR1–HR3) |
| The Gardens | Established landed homes, east side | Rosewood (RS), Tamarind (TN), Kenanga (KN), Ridgeview (RG), Cove (CV) |

**Privacy:** management sees when and where an alert happened, what kind it was, and the gas readings behind a fire alert. Photos, video clips, the live camera and face-match results stay on the homeowner's phone and never appear in this account.

**Demo data:** the homes, owners and alerts are simulated in `src/data/elmina.ts`. The home counts are homes with a ReWatt node, not the size of each phase. The precinct pins use their OpenStreetMap positions. Intruder and face-hidden alerts only come from armed homes.

**Demo shortcut:** on any City Management page, press **F** to raise a fire alarm or **I** to raise an intruder alarm in unit V3-006 of Valley Heights 3. The alert appears at once, and a reload clears it.

## Data: demo

All figures are simulated. They are not measured.

- `src/data/sim.ts` gives every room a seeded timetable for each day. From that timetable it derives occupancy, the systems left on after a room empties (ghost episodes), and how each episode ended:
  - staff response
  - the app's lights Auto-off
  - "Confirm & switch off" on the dashboard
- `src/data/metrics.ts` turns that into every KPI, so the figures always agree with each other:
  - **Wasted** is the energy of AC, lights and fans while a room is empty.
  - **Baseline** is the same rooms without ReWatt.
  - **Avoided** is Baseline − Wasted.
  - **Reduction** is Avoided ÷ Baseline.
  - **RM** is kWh × tariff.

The rules below are the ReWatt app's own:

- lights Auto-off: 5 s empty, then a 5 s countdown
- lights on at EV ≥ 2
- fire at VOC ≥ 130 or NOx ≥ 5, two readings in a row

## Going live

The phones already publish to MQTT:

- `rewatt/sensors/<room>/telemetry` at 1 Hz
- `/fire`
- `/intrusion`
- `/security/event`

A live source would subscribe to these over WebSockets and fill `RoomLive` and `NodeLive` (`src/data/types.ts`) from them, in place of `liveRoom()` and `liveNode()`.
