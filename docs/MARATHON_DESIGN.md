# The marathon: design note

*ENGINE, 2026-12-25. For [EVENTS_DESIGN.md](../EVENTS_DESIGN.md) section 2, on top of [EVENT_SYSTEM.md](EVENT_SYSTEM.md). Nothing is built. A throwaway route finder was run on five real cities to check the route rules; it is not in the repo. Every number is a placeholder.*

## Summary: what I'd change in the plan
1. **Close the route in the traffic system only, and softly.** The road tiles stay roads. Cars can still cross the course, at a high cost. Then nothing is ever cut off, and power, water, service cover and abandonment don't change at all, because none of them reads traffic.
2. **A hard closure doesn't work.** Every loop the finder made shuts people inside it: 860 to 10,000 residents in the cities tested. With no way out, their trips vanish instead of jamming, which is neither fair nor a puzzle.
3. **Routes must be allowed on highways** (the at-grade road class, not freeways). In the owner's 126k city the avenues only join through highways, so without them no loop exists.
4. **"A road over or under" doesn't exist in the game**, apart from freeways and elevated or subway rail. The player's levers are a bypass road, a freeway and rail. The plan's "add a bridge" should go.

## 1. Finding three routes
A route is a loop of road tiles that starts and ends at one point.

**Where it may run:** streets, avenues and highways on the biggest connected part of the road network. Never on a bridge, a level crossing, a freeway, or within 2 tiles of a hospital's or fire station's door.

**How:**
- The start is the wide road nearest the middle of the population.
- For each length (short 60 tiles, medium 110, long 180) and each of 16 directions: go a third of the length out from the start, a third across, and a third back, each leg the quickest way that doesn't reuse a tile. Turns cost a little, streets cost more than wide roads. That gives up to 32 candidates per length.
- Each candidate is judged, and the best is offered.

**What makes a route bad** (the judge, worst first):
- **People shut inside:** residents with no open road out except across the course.
- **People whose only road is the course.**
- Wrong length, many turns, narrow roads.
- Not yet in the finder, but needed: a **thin loop** (the owner's city got a long route 2 tiles wide), and two routes that are nearly the same loop.

**What the probe found** (lengths in tiles; "shut in" is residents inside a hard closure):

| City | Short | Medium | Long | Time to find all three |
|---|---|---|---|---|
| Owner's 126k | 72, shut in 1,520 | 134, shut in 5,540 | 174, shut in 3,220 | 0.44 s |
| 123k stadium city | 58, shut in 860 | 150, shut in 3,080 | 208, shut in 5,400 | 0.35 s |
| Fancy suburb, 99k | 76, shut in 0 | none found | 218, shut in 10,060 | 0.24 s |
| Bad stadium, 139k | none found | none found | 232, shut in 1,180 | 0.57 s |
| ENG3's lab city, 101k | 76, shut in 2,010 | 82, shut in 540 | 130, shut in 540 | 0.23 s |

- Routes look sensible on the map: rectangles on the main roads round a few blocks. Picture of the lab city: `docs/marathon-routes-lab-101k.png`.
- **Two cities are missing lengths.** The finder is strict about length (70–140% of the target). The real one should widen that, then try other start points, and offer fewer routes if it still finds none.
- The times are for slow throwaway code. It runs once, when the player opens the bid, spread over a few frames. It never runs in a tick.

**The player's choice:** the card shows the three routes on the map; the player picks one. The route is saved as a list of tiles. During the 60 days of preparing, the route is drawn on the map. If the player bulldozes part of it, that stretch is re-routed by the quickest way round; if there is none, the route is found again.

## 2. Closing the road
**The rule:** a tile on the course costs a car about 24 street tiles of time to enter (placeholder), on top of its normal cost. Nothing else about the tile changes.

- **Crossing the course** costs one such tile: possible, like waiting for a marshal to wave you through, but any detour shorter than about 24 tiles is better.
- **Driving along the course** costs 24 per tile: nobody does.
- **Homes and shops whose only road is the course** pay it once to get out. They are never cut off.
- The cost joins the traffic system's inputs, so a full traffic pass runs when the race starts and when it ends, as after a road edit. There is a precedent: a level crossing already adds a delay to its road tile this way.

**Why this keeps the plan's promise** (checked in the code):

| What | Reads | During the race |
|---|---|---|
| Power, water, sewage | the road tiles themselves | unchanged |
| Police, fire, school, hospital cover | a walk along road tiles | unchanged. There are no fire engines in the sim, so "fire engines may cross" is already true |
| Abandonment | power, water, a road beside the lot, crime, fire | unchanged. It never reads traffic |
| Growth | accessibility and congestion slow growth; they never lower a level | hold the accessibility layer at its value from before the race |
| Schools | late students lower education | hold it for the race |
| Shops' goods | undelivered goods cut shop tax city-wide by up to 25% | don't count shortage during the race |
| Resident requests about traffic | congestion | paused |
| Level crossings | | the route never uses one |
| Trade, commuters, visitors | traffic results | left alone: slower trips and a little less income for 2 minutes is the event |

So four things are held for the race, and each is one check of "is a marathon running".

## 3. Spectators
- They use the shared `event` market, as the fair's visitors do. The doors are **the side-road tiles that touch the course**, one about every 6 tiles of route, each with an equal share of the places. Spectators stand at the corners; they never drive onto the course.
- A station within walking distance of any of those corners lets riders walk in, as at the stadium.
- **One change to the shared system:** a venue is a building today, and an event with no building is called off. The marathon needs a venue that is a list of road tiles.

## 4. Scoring
One session of 240 ticks (2 minutes at 1×, 40 seconds at 3×), judged on each traffic pass (30 passes):
- **Spectators in:** as for the fair, a minimum only.
- **Residents held up:** the stadium's "stuck" rule looks for the crowd's own cars and would miss this, because here the jam is ordinary traffic pushed off the course. Instead: a home is held up on a pass if its trip to work or shops takes more than twice what it took before the race, or more than the longest commute. The times from before the race are kept per home.
- **Cars across the course:** the share of all trips that crossed it. This is the measure of whether the player built a way round.
- Gold, silver and bronze from those, with a longer route paying more.

## 5. Cost, saving, and fitting the event system
- **Per tick at 150k:** the closure is one added cost per tile, so about nothing. The spectators cost what a stadium game costs (about 0.1 ms a tick on the owner's 154k city). Judging is one loop over homes per traffic pass, like the stadium's (0.6 ms a pass). The two full traffic passes at the start and end cost what a road edit costs today.
- **Saved** in `world.bigEvent`, optional fields, no version bump: the chosen route's tiles, the three offers while the card is open, and one byte per tile for the times from before the race. Loading mid-race gives the same race.
- **In `bigEvents.ts`:** a new kind `marathon` with one session, no venue building, a route-choice step at the bid, and no build targets. The traffic system asks one new function for the closed tiles; it returns none unless a marathon is running, so nothing changes for anyone else. Stadium games pause as for any big event.

## 6. Traps
- **The first passes after the start are traffic settling**, not the result. Don't judge the first 2 passes.
- **At 3× the race is 40 seconds.** The player can't react in time, so the marathon is a prepare-ahead puzzle. If the owner wants to react, run it as two waves with a break.
- **A comb-shaped city** (the owner's): closing 60 tiles of highway is far harder than 60 tiles of avenue elsewhere. Reward by how much traffic the course carried before the race, not by length alone.
- **Doors on the course:** a landmark or the stadium entered only from the course keeps working but pays the crossing cost.
- **The event's jam ring** counts course tiles as empty roads. Leave them out.
- **Autosave, the practice town and the title city:** no marathon in the last two; autosave is covered by saving mid-race.

## 7. What I'd cut if it's too expensive
1. Riders walking in from stations (spectators drive or stay home).
2. The per-home "held up" rule: use the city's average trip time against before the race.
3. Re-routing when the player edits the course: lock those tiles against the bulldozer while a marathon is bid.
4. Three routes: offer one route with three lengths of the same loop.

Not to cut: the soft closure, and holding the four things in section 2. Those are what make it safe.

**Size:** M, as the plan says, if the closure is soft. A hard closure would be L and risky: it changes which tiles are in the road network, which every part of the traffic system assumes is fixed between road edits.
