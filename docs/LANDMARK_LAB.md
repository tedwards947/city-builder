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

## Landmark trips: the pull, the door limit and visitors (2026-12-25)

**The problem (owner, 2026-12-24).** A landmark's jobs and shops got only the homes it was the nearest door for, whatever its room: the Research Park and the Brewery stood at 0 trips in the owner's 126k city, the Office Tower at 126 of 900.

**The settings** (`BALANCE.landmarks`), from ENGINEER 3's measurements on the trial (120 days on the owner's 126k city, and placed landmarks on 55k, 101k and 123k cities):

- **`pull: 20`.** A home goes to a landmark's jobs or shops if it is at most 20 street tiles further than its nearest ordinary workplace or shop, until the landmark's room is taken. Landmarks close together share what arrives by their room.
  - Pull 20 is where landmarks clearly fill. Pull 40 added little (Office Tower +34 trips, Mall +62) for 47 more jammed road tiles. Pull 10 was too weak.
  - Cities with no landmark are identical at any pull. City totals of job and shopping trips do not change: the same trips go to different doors.
  - Nearby shops and factories lose trips at their doors but do not shrink or abandon: growth and tax do not read the trips a lot receives. Land value near the busier roads drops 2–4 points.
- **`doorLimit: 1`.** A landmark's jobs and shops take at most the road's capacity at each door (street 20, avenue 80).
  - Without it a full Office Tower was 900 trips over 6 avenue doors, 150 a door, on roads that carry 80. No road the player can build clears that, and every road round the tower was already an avenue.
  - ENGINEER 3's table: at about 450 trips (6 doors × 80) congestion near the tower was 98 with 41 hot tiles, against 110 and 52 at 767 trips; a subway on top brought it to 84 and 29. About 450 is the most a player can live with.
  - More doors, or avenues in place of streets, give a landmark more room. Inspect shows the limited room.
  - The limit applies at pull 0 too; main's behaviour is pull 0 with doorLimit 0.
- **Rail is the player's lever on top**, not the fix: a subway to the tower eases its jam a little and fills it.

**The visitor loss.** ENGINEER 3 saw landmark visitors fall when the pull was on (Grand Hotel 182 → 132 at pull 20 in the owner's city). The pull never touched the visitors market. Two older faults did it, and the pull only moved them about by changing which roads were slow:

1. **One second try only.** A visitor turned away by a full landmark tried the next nearest once, then stayed home, even with a third landmark half empty. In the 123k stadium city 270 of 620 visitor trips stayed home on main while the Grand Hotel had 29 of 400. **Fixed:** up to 4 further tries (`RETRY_ROUNDS` in TransitSystem), for every limited market. Now none stays home while a landmark in reach has room (stadium city: 620 of 620 arrive, Hotel 300 of 400).
2. **The road sweep drops trips** (on main since the bucket queue, 2026-12-09): 0.2–0.7% of job and shopping trips and 4–6% of visitor trips never reached a door in the owner's city. Fixed apart from this, in #1043 (the flood's order is sorted; golden re-recorded once, owner's OK).

Owner's 126k city, 48 ticks (trips taken / room):

| | main | this change | with a first sweep fix on too |
|---|---|---|---|
| Office Tower jobs | 126 / 900 | 454 / 480 | 480 / 480 |
| Market Hall shopping | 168 / 375 | 375 / 375 | 375 / 375 |
| Mega Mall shopping | 113 / 600 | 431 / 600 | 398 / 600 |
| Research Park jobs | 0 / 1,200 | 204 / 1,200 | 204 / 1,200 |
| Brewery jobs | 0 / 600 | 43 / 600 | 44 / 600 |
| Grand Hotel jobs | 6 / 450 | 73 / 450 | 71 / 450 |
| Studios jobs | 90 / 900 | 153 / 900 | 153 / 900 |
| Landmark visitors, all four | 488 | 505 | 532 |
| Visitors staying home | 11 | 0 | 0 |
| Road tiles over 200 congestion | 111 | 185 | 205 |
| City mean congestion | 42.9 | 44.4 | 45.5 |
| Money over the 48 ticks | +$531.9k | +$526.7k | +$531.6k |

**The Studios alone in a 101k lab city (ENGINEER 3, 2026-12-25): 150 trips on main, 10 with the pull.** Fixed.
- In that generated city nearly every home's nearest job door is a service building's (police, fire, school: room for 1 trip each). About 4,900 of 5,300 job trips a pass arrive there and are passed on to the factories by a map of the ZONES ONLY (`_passOn`), which has no landmark doors and no pull. In the owner's two cities no trip is passed on this way.
- The Studios stand among factories, 20 and more from any home, so the pull reaches no home directly. On main they got their trips as overflow: the factories round them were over-full and spilled into the Studios' room.
- With the pull, the factories inside the head start are "passed through" (not doors of the map), and a passed-through door that was over-full never spilled. The passed-on trips piled up there and the Studios got none.
- **Fix:** an over-full passed-through door spills like any other (`_spill`). Studios jobs in that city: 119 at pull 0, 155 at pull 20 (after 240 ticks).
- **Still true, not fixed:** trips passed on from a full service-building door do not feel the pull. Where service buildings catch most homes (generated lab cities), a landmark fills by overflow, as on main, not by the pull. Making the pass-on map include the landmarks' doors, with their limit, would fix it at the cost of one more flood a pass for jobs and for shopping.

**Not done here:** visitors are not split between landmarks city-wide (the Mega Mall is at 18 of 300 in the owner's city: every visitor has a nearer landmark with room).

## The gentle version: pull 5, doors at 15% of the road (2026-12-26)
The owner played pull 20 with whole-capacity doors: "landmarks jam wayyy too much". The new target is a jam budget, not a fill: at most about 10% more hot tiles than main, and no landmark's streets going from fine to red. Half-full landmarks are fine; the win is none at zero.

240 ticks from each save. "Hot" is road tiles over 200 congestion. Landmark figures are trips arriving.

| | 126k: main | 126k: pull 20, limit 1 | 126k: **pull 5, limit 0.15** | 235k: main | 235k: pull 20, limit 1 | 235k: **pull 5, limit 0.15** |
|---|---|---|---|---|---|---|
| Hot tiles, whole city | 121 | 218 (+80%) | **131 (+8%)** | 355 | 531 (+50%) | **359 (+1%)** |
| Hot tiles within 6 of the 8 landmarks | 82 | 217 | **104** | 103 | 329 | **133** |
| Money gained | $2,688k | $2,665k | $2,691k | $2,362k | $2,365k | $2,359k |
| Research Park jobs | 0 | 204 | **88** | 171 | 950 | 211 |
| Brewery jobs | 0 | 44 | **33** | 0 | 309 | **28** |
| Studios jobs | 90 | 153 | 80 | 145 | 712 | 192 |
| Mega Mall shopping | 96 | 444 | 83 | 45 | 600 | 105 |
| Mega Mall visitors | 0 | 21 | 13 | 213 | 291 | 238 |
| Grand Hotel jobs | 6 | 70 | 9 | 7 | 232 | 35 |
| Grand Hotel visitors | 174 | 156 | 174 | 329 | 342 | 400 |
| Office Tower jobs | 137 | 480 | 72 | 99 | 480 | 72 |
| Market Hall shopping | 167 | 375 | 72 | 159 | 375 | 72 |
| Logistics Hub jobs | 57 | 27 | 25 | 58 | 193 | 21 |

What it shows:
- **The budget is met in both cities** (+8% and +1%). In the 235k city the count moves by about 25 tiles between runs that differ only in small ways (pull 0 with the other fixes reads 382), so read "+1%" as "no change we can measure".
- **The win is small but real:** the Research Park and the Brewery come off zero, and in the 235k city the Studios, the Mall and the Hotel's jobs rise. Total trips to landmarks are about the same as on main.
- **The price: the Office Tower and the Market Hall lose trips** (137 to 72 and 167 to 72). At 15% an avenue door takes 12, so their 6 doors take 72. They were the two that jammed their own avenues at pull 20.
- **One street gets worse:** round the Office Tower, mean congestion goes from 73 to 132 in the 126k city (hot tiles 6 to 17 of 86) and 46 to 110 in the 235k city. Orange, not red. At pull 10 with the same limit it doesn't (90, 6 hot), but then the 235k city is +11% and the streets round the Hub, the Hotel and the Brewery rise by 50 to 70 points.

Other settings tried (hot tiles, 126k / 235k): 5 with limit 1: 136 / 408. 5 with 0.5: 135 / 384. 5 with 0.25: 134 / 363. 10 with 0.25: 130 / 360. 10 with 0.15: 128 / 394. 10 with 0.5: 138 / 409. 15 with 0.25: 146 / 470. 3 with 0.25: 126 / 394. The door limit matters more than the pull: every landmark's street heats up in step with the trips that arrive.

Not built: trips preferring landmarks that rail reaches. It would fit, cheaply: the pull is a head start in travel time, and travel time already counts a rail ride, so a landmark by a station is already "nearer" for homes on its line. A bigger door limit for doors within walking distance of a station (riders load no road) would be the lever, about the size of the stadium's walk-in.
