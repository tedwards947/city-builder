# Late game — Design proposal

*Status: proposal for the owner to react to (PM, 2026-12-07). Nothing is built. Numbers are placeholders until ENGINEER 3's pace curve and 1M perf check come back.*

## The problem
The owner's playtest, 2026-12-07: 1.5 hours of play (about 4 game years) gave 40k residents, every capstone and the museum, on a Large map that was about **5% full**.

- **Every unlock ends at 40k.** Capstones open at 10k–40k (the University is last), the museum at 2k, the stadium at 10k. Only freeway points go on past that, at 80k and 120k.
- **A full Large map (512×512) is ~800k–1M residents** at the owner's density. Past 40k the other 95% of the map offers nothing new.
- **The late game is traffic management with nothing to aim at.** It's still fun, but the player isn't striving for anything.
- **Slowing everything down isn't the answer** (owner): it stretches the same content thinner. The game needs reasons to grow and reasons to go elsewhere on the map.

## Pillars
1. **A ladder to 1M.** There is always a next rung, and each rung gives something you can see and use.
2. **Peaks, not just a slope.** Big moments with a deadline and a payoff break up the long build-out.
3. **Land isn't all the same.** Some places are worth reaching for, so expanding is a choice, not just "more of the same".
4. **Traffic management is the means, not the goal.** Late-game goals should *use* the transit and freeway game the owner enjoys.

## 1. The growth ladder (city titles)
Population rungs, each with a title, a toast and a reward. The current unlocks stay where they are; the ladder carries on past them.

| Rung (placeholder) | Title | Reward ideas |
|---|---|---|
| 1k / 5k / 10k | Village → Town | Today's early unlocks (unchanged) |
| 20k–40k | City | Today's capstones, the first freeway points (unchanged) |
| 80k / 120k | Big city | Freeway points 3–4 (exist). New: a festival event (§2; shelved until after 1.0) |
| 250k | Metropolis | Expo bid (§2), a new transit tier (e.g. tram or monorail: TBD), more PC headroom |
| 500k | Megacity | Olympics bid (§2), a top-tier landmark |
| 1M | World city | A one-off title moment and a permanent landmark |

- **"Bigger than…" milestones:** light flavour between rungs ("your city is now bigger than Reykjavík… than Lyon… than Lisbon"). Cheap, shareable, a reason to hit the next number. Real city populations only, with no branding.
- **Rungs need a check on play pace** (ENGINEER 3's pace curve) and on **performance** (the 1M check). If 1M isn't playable on a MacBook Air, the ladder tops out lower.
- **Measured (ENGINEER 3, 2026-12-08; docs/SCALE_LAB.md "Pace past 80k"):** a steady ~400 residents per real minute: 100k at ~4¼ h, 150k at ~6½ h, 250k at ~10½ h. 500k and 1M are far beyond a session at this pace, so rungs above 250k are long-term goals unless late growth speeds up. Performance: stutter is gone up to ~100k after the tick spreading; 250k–500k has a small catch; 1M still stutters (docs/TICK_SPREAD_LAB.md).

### Decisions (owner, 2026-12-09)
- **Rungs:** 5k Town, 20k City, 50k Big City, 100k Metropolis, 250k Megacity, 500k World City. A new rung roughly every hour or two of play; 500k is the long-term goal.
- **No density boost.** Instead, rungs unlock **unique ploppable RCI buildings**: placed by the player, one or a few per city, still residential, commercial or industrial, with big capacity and a land value or job boost.
- **About 20 of them**, spread across the rungs. The first four the owner liked:
  - **Residential arcology:** a brutalist mega-block housing thousands; needs prime land, transit and full services.
  - **Signature office tower:** a landmark skyscraper with many high-wage jobs and a land value lift. The company HQ event (§2) can later offer more.
  - **Mega mall / market hall:** a huge shopping destination drawing shoppers city-wide and visitors from outside; a traffic magnet like the stadium.
  - **Tech or research park:** clean, high-value industry, lots of jobs and little pollution, needing educated residents (ties to the university).
- **Keep the toolbar uncrowded:** with ~20 more buildings, they need their own home (e.g. one "Landmarks" group or a picker that shows only what's unlocked) rather than more buttons.
- **The list (owner, 2026-12-09; 20 buildings, names and numbers to tune):**

| Rung | R (homes) | C (shops, offices, visitors) | I (industry) |
|---|---|---|---|
| 50k Big City | Garden tower block | **Market hall** (residents *and* visitors) · Signature office tower | **Mudweiser** brewery (a giant corporate brewery) · **Logistics hub** (needs freeway access: within 8 tiles of a freeway ramp or end whose freeway leads to an open freeway point; boosts export trucks; freight rail can be added later) |
| 100k Metropolis | Riverside lofts (needs water) | Mega mall · Grand hotel (boosts visitors) | Tech / research park · **Uniformal Studios** (film studio) |
| 250k Megacity | Brutalist megastructure | Financial district tower · Convention center (event magnet) | **Shipyard** (needs a harbour) · **Data center** (needs lots of power) |
| 500k World City | **Residential arcology** (owner: the World City reward, as in the classic city builders) · Vertical garden city · Housing co-op village | World trade center · Department store flagship | Innovation campus |

  - **Cut:** terraced hillside housing (the game has no elevation); clean energy works (the capstone power station already makes no pollution).
  - **Parody names** stay light, like the shop brands: Mudweiser, Uniformal Studios. Not Netflix.
- **US spelling everywhere** (owner, 2026-12-09): "center", "neighborhood", "color". ENG2 does one pass over the English strings (TODO copy item 5).
- **Next:** engine builds the ladder framework (titles, rung toasts, "bigger than…" milestones, unlocks) and the ploppable-landmark mechanics with placeholder art; graphics designs a home for them that keeps the toolbar uncrowded; art through the two gates; ENG3 balances capacity and boosts.

## 2. Big events with deadlines (owner: "love 3")

> **For 1.1, see EVENTS_DESIGN.md** (2026-12-25), which replaces this where they differ.
Once the city reaches a rung, it can **bid** for an event. Winning gives a few game years to meet targets; meeting them pays off big.

- **Festival (≈100k):** the small one, to learn the pattern. For example, within 1 game year: a stadium, X tiles of park near it, the stadium's event trips not jammed.
- **World Expo (≈250k):** within 2–3 game years: an Expo site (a big temporary building that becomes a landmark), N visitors a day in by rail, freeway and airport, a hotel or shopping district, transit capacity to the site.
- **Olympics (≈500k):** within 3–4 game years: the stadium plus a village (homes that become a neighbourhood afterwards), several venues spread across the city, the city's traffic holding up on event days.

**How it plays:**
- **The bid** costs PC (it's a political choice) and money. The player chooses when to bid; missing nothing by waiting.
- **The deadline** is in game years with a visible countdown (a quest-log card). Each target shows progress.
- **Payoff:** a tourism boom (visitor spending), a permanent landmark, a land value lift around the site, PC.
- **Falling short:** the event still happens but goes badly. Smaller payoff, a PC hit, a toast the press would write. Never game over.
- **Event days:** the existing stadium event market (the `event` traffic market) is the seed. Event-day traffic is the test: the player plans transit for a crowd.

**Why this first:** it reuses what exists (stadium events, visitor traffic, regional points, PC, the quest log, toasts), it gives the late game peaks, and it makes traffic management a goal.

### The festival, version 2 (owner, 2026-12-08)

> **Shelved until after 1.0 (owner, 2026-12-24).** The festival prototype (`sim/festival.ts`, the debug Festival panel, its quest-log card and toasts) was removed from the game; the last main commit with the code is `0994c583`. Stadium event days are unchanged and still ship. This section and the festival rows elsewhere in this document are design for later.

The prototype (#740, `?debug` only; ENGINEER 3's note in `docs/FESTIVAL_PROTOTYPE.md`) showed the shape works (a clear card, a countdown, a visible land value lift, "went badly" without game over) but has little going on *during* the festival and almost nothing *after*. The owner liked the plan below.

**Fixes from the prototype:**
- **A festival week, not one roll of the dice:** the festival schedules its own 2–3 event days late in the year, so the player can fix a jam between them. The traffic test is the main course.
- **Judge the city, not the seats:** score on the share of wanted fans and visitors who arrive and on residents stuck, not on the everyday "smooth" rule (a 101k test city passed with 2,350 residents stuck because its 500 seats were full).
- **The boost must be worth something:** it covers all tourist income (connections, airport, attractions, tickets), or an open connection becomes a target. The prototype's ×1.5 of 0 visitor spending was 0.
- **Costs that matter late:** money scales with the city (money is meaningless past ~40k: $20M by 100k), and PC is the main price.
- **Harder park target:** a mid or big park or a plaza near the stadium, not twelve 1×1 parks.

**During the festival week:**
- **Visible flair:** banners on streets near the venues, fireworks at night, crowds on the pavements, maybe a festival tune (music session).
- **Visitors pour in** by freeway, rail and air, so connections visibly work hard. This is what makes the traffic test real.
- **Pop-up venues** in the city's parks and plazas (stages, food markets) pull crowds across the city, not just to the stadium.
- **A live scorecard** on the card each event day: fans in, residents stuck, visitors' spending.

**Lasting benefits:**
- **A permanent landmark** only hosting can earn (a festival monument or amphitheatre): land value and leisure, sized to how well it went.
- **City fame:** a new lasting number that raises visitors and tourist spending. Each event adds to it, a success more than a shortfall. It gives the late game something to keep building and a reason to keep hosting.
- **A step up the ladder:** a good festival unlocks the Expo bid; a good Expo, the Olympics. Events become the backbone of the ladder (§1).
- **City history:** a title or entry such as "Host of the 2031 Festival". Cheap and satisfying.

**Why fame and landmarks:** they turn events from "a year-long chore with a bonus" into "how my city becomes famous", and they give late-game money and PC somewhere to go.

**Open questions:** how fame decays (if at all) and what else raises it (attractions, the museum, waterfront?); landmark art (two art gates, no paid images without the owner's OK); whether a bid can be lost to a rival city or is always won.

### Owner's playtest of the prototype (2026-12-08)
"Pretty fun actually": the owner built a freeway to the stadium fed from all over the city, and it held up. **Event-day traffic is fun and unique as a base mechanic.** The owner wants more events, beyond festivals, for richness and challenge.

### More events (owner picked these three, 2026-12-08)
**One event framework, many events.** Build the festival on a shared framework: a card in the quest log, a deadline or date, targets with live progress, a scorecard, a payoff or a "went badly" outcome, flair on the map, and city fame (above). New events are then mostly content and tuning. Mix the kinds, so the late game alternates between chasing opportunities and handling problems.

1. **Marathon or parade day (traffic challenge).**
   - A loop of the city's roads closes for one event day (the route is announced on the card about 30 days ahead, so the player can prepare detours, transit and parking).
   - On the day, the closed roads carry runners and crowds; the rest of the city has to keep moving. Spectators gather along the route, like a stadium crowd spread along a line.
   - **Scored on:** residents stuck, trips that fail, and spectators who reach the route.
   - **Pays:** fame, PC, a short shopping boost along the route. **Falls short:** a press toast, a PC dip.
   - **Why:** the traffic game the owner enjoys, in a new shape: a moving obstacle instead of a destination. Unusual for a city builder.
   - **Open:** does the game pick the route, or the player (within rules: length, start and finish at a park or plaza)?

2. **A company HQ wants to move here (opportunity).**
   - A card offers a big employer: "needs a 4×4 site of prime land (land value 160+) within N tiles of a rail or subway station, within 60 days".
   - Land it and it becomes a landmark office building: many high-wage jobs, a land value lift around it, fame, steady tax. Later offers ask more (a freeway point, an airport within reach, a university nearby).
   - Turning it down or missing the date costs nothing but the chance; another firm asks later.
   - **Why:** gives late-game money, land value and transit a purpose ("make a prime district near a station"), and rewards a well-planned city.
   - **Open:** jobs it brings vs the demand ceiling; whether rival HQ offers can conflict for the same site; art (two art gates).

3. **Heatwave (crisis).**
   - A forecast card warns 10–20 days ahead. For 15–30 days: water and power demand rise (e.g. +30–50%), sickness rises where homes are far from parks or water, and parks, beaches and the lido draw big crowds.
   - Prepare with spare water and power capacity, parks and hospital coverage; ride it out by watching shortages.
   - **Scored on:** shortage days, extra sickness and deaths avoided. **Handled well:** PC and trust. **Badly:** abandonment risk in the worst-hit areas, a press toast.
   - **Why:** a crisis that tests something other than traffic, for variety, and makes utilities matter late in the game.
   - **Open:** frequency (seasonal, about once a game year past a population rung?); a summer look (heat haze, dry grass) for flair.

**Later ideas** (not picked yet): bridge or freeway repairs (a link closes for a season), a transit strike (rail stops, roads absorb it), a concert in a park, a state visit (motorcade route), a film shoot (fame), a crime wave, a plant breakdown, an election year (promises become requests), a protest after a big demolition.

**Build order (proposed):** the event framework and festival v2 → marathon day → company HQ → heatwave. Each one ships behind `?debug` first for the owner to play, as the festival prototype did.

## 3. Places worth building in
Today one patch of land is as good as another, so there's no reason to reach far. Ideas, to choose from:
- **Scenic land:** coast (waterfront now shipped), hills or mountains: a land value and tourism bonus.
- **Resources:** ore or forest unlock better industry (higher-level factories) only when built on or near.
- **Fertile land:** farms that feed the city (a new zone or building type: bigger).
- **Natural harbours:** the only places a big port or the Expo's waterfront site fits.
- **The core fills up for real:** dense land in the centre maxes out, so growth past a point *has* to go to suburbs joined by transit. Check first whether this already happens (ENGINEER 3).

Needs terrain work in map generation; sizes depend on the pick.

## Parked
- **Neighbourhoods earn their own landmarks** (idea 1): areas grow a character (arts quarter, student district, harbour, tech park) and unlock their own landmarks when they meet conditions. Scales with map size. The owner wants to think more first.
- **A second town on the same map** (idea 4): fun, but XL, because towns would need their own budgets and much else. Later.
- **Eras** (new styles, transport and expectations by decade, with old districts dating): the big long-term arc; XL.
- **Commuters growing the population: dropped** (ENGINEER 3, 2026-12-08): in commuter-heavy cities homes are already full; land and the level cap limit them, not demand. If commuters should matter more, raise the per-point commuter caps instead.
- **Capstones earned, not just bought** (a condition plus money, e.g. Police HQ needs 4 stations and low crime): possible pacing tweak once the pace curve is in.

## Next steps
1. **ENGINEER 3:** the pace curve (real minutes to each milestone) and the 1M perf check on a full Large map. On ENGINEER 3's machine, not the owner's.
2. **Owner:** react to §1–§3: rung numbers and rewards, which events, which kinds of place.
3. **Then:** a build plan for the festival as the first event (engine), the titles and "bigger than" toasts (small, graphics/ENG2), and §3 after a terrain spike.
