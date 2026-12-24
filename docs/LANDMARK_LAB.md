# Landmark numbers: lab note

ENGINEER 3, 2026-12-09. Owner-approved ("sg on the numbers"). The numbers are in `BALANCE.landmarks.kinds` (capacity, land value, PC cost, needs), with prices and upkeep in `BALANCE.buildings[39..59]`.

- **Big City (50k) row:** measured.
- **Metropolis, Megacity and World City rows:** a first pass from the same rule, to measure as each row goes live.

## How it was measured

**Build:** main 158491a, the bundled sim (rolldown, as shipped).

**Cities:** two generated 56–57k cities (`npm run gen-city -- --target 55000 --size 512`, seeds 1 and 2).

**Placement:** each landmark is placed as a player would:
- on the spot nearest the city's developed middle where its footprint fits without roads, rail, buildings or water;
- with the zoned lots there bulldozed first;
- with a street or avenue touching it.

**Run:** 120 game days (~8 min at 1×), and 360 for some, against the same city left alone. One run each.

**Logistics hub:** its freeway need was dropped in the lab, because no generated city has an open freeway point. The need isn't tuned here. It is the owner's rule (`freewayAccessWithin`: within 8 tiles of a ramp or freeway end that leads to an open freeway point; engine's #797).

Lab: scratch `perf/lmLab.ts`.

## What a landmark does in play

- **A homes landmark adds exactly its residents, at once, and they stay.** The Garden Tower at 3,000 gave +2,900–3,100. At 5,000 it gave +4,800–5,000, steady over 360 days, with nothing else harmed.
- **A jobs or shops landmark adds almost no residents by itself.** The Office Tower (at 4,000 or 8,000 jobs), the Market Hall and the Brewery all stayed within ±270 residents over 360 days.
  - Their capacity counts as zoned capacity, so the city needs less commercial or industrial land. With the office tower, commerce demand fell from 1.31 to 1.09–1.19.
  - The reward is the land it frees, plus the land value lift and some money. It turns into residents only if the player rezones that land.
  - The lab cities had no free land left (left alone, they grew only 56.4k → 58.5k in 360 days), so there it showed as nothing.
- **Landmarks make no pollution.** Only industrial zones, power plants and the seaport do. So the Brewery's 4,000 jobs count as about 300 industrial levels: about 100 level-3 industrial lots the player no longer needs near homes. That matters because late growth is held back by pollution ([SCALE_LAB.md](SCALE_LAB.md), "Pace past 80k").
- **The real PC price is often the site.**
  - Clearing a built-up block in the middle cost 373–566 PC in displacement at 56k, against a cap of about 600.
  - On empty land at the edge, clearing is free.
  - Regeneration refilled a near-empty cap in 60–90 days (4–6 minutes).
- **Money:** each landmark added +2–4% a day. Money isn't the lever past ~40k, so prices and upkeep are kept as they were.

## The Big City row (measured)

All five together, on both cities, over 120 days:
- **Residents:** +4,700–5,000 (about 8%).
- **Commerce demand:** 1.3 → 1.1.
- **Average road congestion:** +6 to +10.
- **Satisfaction:** unchanged.
- **PC:** from full to about −460 (the clearing plus the five PC costs), back to the cap by about day 90.

| Landmark | Was | Now | In play |
|---|---|---|---|
| Garden Tower | 3,000 residents, PC 20 | 5,000 residents, needs full services at its site, PC 100 | About 10% of the rung, about 12 minutes of growth at the measured pace. Every site tried had full services: a check, not a wall |
| Market Hall | 2,500 shoppers, 400 visitors | 5,000 shoppers, 1,500 visitors, PC 100 | About +2.5k a day. A mild traffic magnet: road congestion near it +14 |
| Signature Office Tower | 4,000 jobs, land value 22 over 10 tiles | 6,000 jobs, 28 over 12 tiles, PC 100 | About 450 commerce levels on a 2×2. The high-wage district round it is the visible reward |
| Mudweiser Brewery | 2,500 jobs | 4,000 jobs, PC 100 | Clean industry |
| Logistics Hub | 2,000 jobs, exports ×1.25 | 2,500 jobs, exports ×1.5, PC 100 | Its freeway need is the owner's rule (#797), untested here |

## The rule, and the first pass above 50k

| Rule | Value |
|---|---|
| Homes | about 10% of the rung's population |
| Big jobs | about 10–12% |
| Clean industry | about 8% |
| PC cost | about 15–20% of the PC cap at the rung (cap = 150 + 0.008 × population): 100 / 175 / 400 / 750. The co-op village pays half |

| Rung | Landmarks (first pass) |
|---|---|
| Metropolis (100k) | Riverside Lofts 10,000 residents (water) · Mega Mall 12,000 shoppers, 4,000 visitors · Grand Hotel 3,000 jobs, 5,000 visitors · Research Park 8,000 jobs (full services) · Uniformal Studios 6,000 jobs, 2,000 visitors |
| Megacity (250k) | Megastructure 25,000 residents · Financial Tower 25,000 jobs, land value 32 over 14 tiles · Convention Center 4,000 jobs, 12,000 visitors · Shipyard 20,000 jobs (water, harbor), exports ×1.25 · Data Center 5,000 jobs, 5,000 spare power |
| World City (500k) | Arcology 50,000 residents (land value 150, full services) · Vertical Garden 30,000 · Co-op Village 20,000 · World Trade Center 50,000 jobs, land value 36 over 16 tiles · Department Store 30,000 shoppers, 8,000 visitors · Innovation Campus 40,000 jobs (full services) |

## Checks on the bigger rows (2026-12-09, owner-approved changes)

**Build:** main cb56e8f, the bundled sim. **Cities:** the Large-map scale-lab cities (100k, 267k, 507k, 1.0M). **Runs:** 120 days, one run each.

- **Arcology's land value 150 could never be met.** No built 6×6 site averages anywhere near it. **Now 85:** about the top 1% of built sites in a 500k city. That's prime land that takes parks and services round it, but it can be reached.

| City | Typical site (median) | 99th percentile | Best site |
|---|---|---|---|
| 100k | 65 | 84 | 99 |
| 250k | 61 | 81 | 97 |
| 500k | 63 | 80 | 104 |
| 1M | 63 | 79 | 95 |

  Single tiles peak at 148–166.
- **Data center's spare power 5,000 was always met.** A city's spare power is 5,956 at 100k, 19,020 at 250k and 28,770 at 500k.
  - **Now 20,000:** more than a 250k city keeps spare as it grows (about 11,000 left by day 120 in the lab), so it asks for a big new plant.
  - The nuclear station's 1,000,000 output meets it on its own.
  - The refusal now says the number: "Needs 20,000 spare power: add a big power plant."
- **The Mega Mall jammed its site at 100k.** Its 12,000 shoppers and 4,000 visitors gave it ROOM for about 1,600 trips a tick on one site (worked out as (shoppers + visitors) ÷ 10; the trips it actually took were never counted, and on 2026-12-24 landmarks were found to take far fewer than their room). Road congestion round it went from 160 to 240 (out of 255), and the city average from 177 to 186.
  - **Now 8,000 shoppers and 3,000 visitors.**
  - The Grand Hotel's visitors go from 5,000 to 4,000.
- **The Megacity row at 250k** (megastructure, financial tower, convention center, data center): +19,800 residents (about 7%), satisfaction unchanged, money +12%.
  - Average congestion 118 → 125; near the sites 183 → 236.
  - The convention center alone (12,000 visitors = room for 1,200 trips a tick; room, not counted trips): congestion near it +21, city-wide +7. A magnet, not a city-wide jam: left as set.
- **Not yet tested:** the Riverside Lofts, Research Park and Shipyard, which need a site with water, full services or a harbor. The lab's site finder doesn't look for those yet.
- **Picker lines** (with graphics and engine): a jobs or shops landmark should say what it stands for ("Counts as ~N lots"). The picker should show the PC cost of clearing the site before you commit.
