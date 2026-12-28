# The marathon: design note

*ENGINE, 2026-12-25. For [EVENTS_DESIGN.md](../EVENTS_DESIGN.md) section 2, on top of [EVENT_SYSTEM.md](EVENT_SYSTEM.md). The sections below were written before anything was built. A throwaway route finder was run on five real cities to check the route rules; it is not in the repo. Every number is a placeholder.*

## Revised 2026-12-26: the finish line is the puzzle
*This replaces sections 3 and 4 below where they differ. Routes, the soft closure and the held values stay as built.*

**Why:** as first built, nothing the player could afford changed the medal. In test races in five real cities, wider roads, more open streets, marshals and swapping the route in the break all failed. Sending most of the crowd to the finish worked: on one loop in the 235k city, the second wave's crowd jam ranged from 1% to 63% depending on where the finish stood, and moving it in the break took the short route from 53% to 19%, bronze to silver.

- **The crowd:** about 80% goes to the finish (trial value), the rest along the course.
- **Moving the finish:** free, anywhere on the course where the finish has open doors, while preparing and in the break; never during a wave.
- **Stations:** walking distance is measured from the finish's doors, not from the arch tile. The trial measured the two differently, so some stations shown as near carried nobody.
- **Before committing, the player sees** the stations in walking distance and a warning when few could reach the spot. A low jam only because few got in must never look like success.
- **Medal:** the finish crowd's jam, with spectators in as a minimum. Residents held up and cars crossing are information only.
- **Small cities:** the crowd is scaled down. A 41k city was bronze almost whatever it did.
- **Too easy:** the 154k city was never below silver; limits need tuning.
- **Numbers above are from bots.** The owner's play decides.

## Revised 2026-12-26 (later): the player draws the route
*Approved by the owner, and live for every player from 50k since 2026-12-27. The movable finish, the waves, the crowd and the medal stay as they are.*

- **Drawing, before the bid:** tap or click points on roads; each new point is joined to the last by the quickest allowed way, and the loop closes by itself back to the first. Points can be moved, removed and undone. No freehand tracing: it is too fiddly on a phone.
- **What is allowed** stays as in section 1 (never a level crossing, a freeway or beside a hospital or fire station), except for thin loops: a drawn route may fold back along the next street one block away (road, one lot, road; owner, 2026-12-27, whose city is built that way). It is refused as thin only when more than 8% of it runs on road tiles that touch another stretch of it, diagonals included. The finder's own routes, and so Suggest, keep the stricter rules of section 1. When a point or loop isn't allowed, say why in a few words and show where.
- **Length:** a minimum (start near today's short route) and a maximum (start near today's long one). Short, medium and long become names for ranges. Length alone doesn't change the prize (cut in #1100: in test races a long route was no harder than a short one); busy roads and scenery do.
- **Scenery:** a share of the route near parks, landmarks, the stadium and water, less the share beside industry. It changes the prize, never the medal, and is shown live in plain words with its effect on the prize.
- **Suggest a route:** today's finder, with industry as a cost, puts an ordinary set of points on the map that the player can then change.
- **After the bid** the route is fixed, as now (the finish still moves; a broken stretch is still mended).
- **To check:** a drawn route must not be an easy gold every time; the best-paid route should not also be the easiest; a city of 50k with little scenery must still have a worthwhile route.

## Summary: what I'd change in the plan
1. **Close the route in the traffic system only, and softly.** The road tiles stay roads. Cars can still cross the course, at a high cost. Then nothing is ever cut off, and power, water, service cover and abandonment don't change at all, because none of them reads traffic.
2. **A hard closure doesn't work.** Every loop the finder made shuts people inside it: 860 to 10,000 residents in the cities tested. With no way out, their trips vanish instead of jamming, which is neither fair nor a puzzle.
3. **Routes must be allowed on highways** (the at-grade road class, not freeways). In the owner's 126k city the avenues only join through highways, so without them no loop exists.
4. **"A road over or under" doesn't exist in the game**, apart from freeways and elevated or subway rail. The player's levers are a bypass road, a freeway and rail. The plan's "add a bridge" should go.

## 1. Finding three routes
A route is a loop of road tiles that starts and ends at one point.

**Where it may run:** streets, avenues and highways. The finder keeps to the biggest connected part; a drawn route may use any part with a road link to the city and at least 50 tiles (the first point chooses it, and the loop stays on it). Bridges are roads like any other (owner, 2026-12-28). Never on a level crossing, a freeway, or within 2 tiles of a hospital's or fire station's door.

**How:**
- The start is the wide road nearest the middle of the population.
- For each length (short 60 tiles, medium 110, long 180) and each of 16 directions: go a third of the length out from the start, a third across, and a third back, each leg the quickest way that doesn't reuse a tile. Turns cost a little, streets cost more than wide roads. That gives up to 32 candidates per length.
- Each candidate is judged, and the best is offered.

**What makes a route bad** (the judge, worst first):
- **People shut inside:** residents with no open road out except across the course.
- **People whose only road is the course.**
- **A thin loop** is ruled out: the area inside must be a fair share of what a square of that length would hold (the probe gave the owner's city a long route 2 tiles wide; the probe doesn't check this yet).
- Wrong length, many turns, narrow roads, and two routes that are nearly the same loop.

**What makes a route good:** it passes the stadium, landmarks and parks where it can, so each route feels like a tour of the city. Each sight within 2 tiles of the course improves the score, and the legs are pulled towards them (a small discount on road tiles beside a sight). The probe doesn't do this yet.

**What the probe found** (lengths in tiles; "shut in" is residents inside a hard closure):

| City | Short | Medium | Long | Time to find all three |
|---|---|---|---|---|
| Owner's 126k | 72, shut in 1,520 | 134, shut in 5,540 | 174, shut in 3,220 | 0.44 s |
| 123k stadium city | 58, shut in 860 | 150, shut in 3,080 | 208, shut in 5,400 | 0.35 s |
| Fancy suburb, 99k | 76, shut in 0 | none found | 218, shut in 10,060 | 0.24 s |
| Bad stadium, 139k | none found | none found | 232, shut in 1,180 | 0.57 s |
| ENG3's lab city, 101k | 76, shut in 2,010 | 82, shut in 540 | 130, shut in 540 | 0.23 s |

- Routes look sensible on the map: rectangles on the main roads round a few blocks. Picture of the lab city: `docs/marathon-routes-lab-101k.png`.
- **Two cities are missing lengths**, because the probe is strict about length (70–140% of the target) and tries one start point. The real finder widens the window to 50–175%, then tries other start points (the next wide roads out from the middle, and beside the stadium and each landmark). "None found" should then be rare. If a length still has no route, the card offers two.
- The times are for slow throwaway code. It runs once, when the player opens the bid, spread over a few frames. It never runs in a tick.

**The player's choice:** the card shows the three routes on the map; the player picks one. The route is saved as a list of tiles. During the 60 days of preparing, the route is drawn on the map. If the player bulldozes part of it, that stretch is re-routed by the quickest way round; if there is none, the route is found again.

## 2. Closing the road
**The rule:** a tile on the course costs a car about 24 street tiles of time to enter (placeholder), on top of its normal cost. Nothing else about the tile changes.

- **Crossing the course** costs one such tile: possible, like waiting for a marshal to wave you through, but any detour shorter than about 24 tiles is better.
- **Driving along the course** costs 24 per tile: nobody does.
- **Homes and shops whose only road is the course** pay it once to get out. They are never cut off.
- The cost joins the traffic system's inputs, so a full traffic pass runs each time the course closes or opens, as after a road edit. There is a precedent: a level crossing already adds a delay to its road tile this way.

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
**Two waves** of about 240 ticks each (2 minutes at 1×), with a break of about 120 ticks (1 minute) between them, so the player can see the first wave's jams, fix something and do better in the second. The course is open to cars in the break. Each wave is judged on each of its traffic passes (30 a wave), and the result is the two waves' average, as for the fair's days:
- **Spectators in:** as for the fair, a minimum only.
- **Residents held up:** the stadium's "stuck" rule looks for the crowd's own cars and would miss this, because here the jam is ordinary traffic pushed off the course. Instead: a home is held up on a pass if its trip to work or shops takes more than twice what it took before the race, or more than the longest commute. The times from before the race are kept per home.
- **Cars across the course:** the share of all trips that crossed it. This is the measure of whether the player built a way round.
- Gold, silver and bronze from those.
- **The reward grows with the traffic the course carried before the race** (the trips over its tiles on the last pass before the first wave, as a share of the city's trips), not with its length alone. Closing 60 tiles of the owner's main highway is far harder than 60 tiles of a side avenue. The card shows this as the route's difficulty when the player chooses.

## 5. Cost, saving, and fitting the event system
- **Per tick at 150k:** the closure is one added cost per tile, so about nothing. The spectators cost what a stadium game costs (about 0.1 ms a tick on the owner's 154k city). Judging is one loop over homes per traffic pass, like the stadium's (0.6 ms a pass). The full traffic pass each time the course closes or opens (four in all, with two waves) costs what a road edit costs today.
- **Saved** in `world.bigEvent`, optional fields, no version bump: the chosen route's tiles, the three offers while the card is open, and one byte per tile for the times from before the race. Loading mid-race gives the same race.
- **In `bigEvents.ts`:** a new kind `marathon` with two sessions and a break, no venue building, a route-choice step at the bid, and no build targets. The traffic system asks one new function for the closed tiles; it returns none unless a marathon is running, so nothing changes for anyone else. Stadium games pause as for any big event.

## 6. Traps
- **The first passes after the start are traffic settling**, not the result. Don't judge the first 2 passes.
- **The break opens and closes the course**, so there are four full traffic passes in all, not two. Each costs what a road edit costs today.
- **At 3× a wave is 40 seconds and the break 20.** The break is still enough to place a road while paused.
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

## 8. Locks (2026-12-27, after an independent review before the launch)

- **A finish needs side roads.** A drawn loop with no finish spot (two side roads within 6 course tiles of one tile) is refused before the bid, and the drawing bar says why. A loop joined to the city by one road used to be accepted with no arch at all.
- **No finish door is never a free-flowing crowd.** A pass with no finish doors (the side roads went) is judged as the worst jam. It used to read as no jam at all, which is gold: in a test town, bulldozing all but one side road during the race turned bronze into gold for $95.
- **The course and the finish's side roads stay.** The course's roads for the whole race, and the finish's side roads while a wave is on, survive every command, undo and redo (the check is in `CommandHistory`, so it also holds the fair's ground and gates). In the break and while preparing the side roads are the player's to change; if no spot is left the card says so and the rule above applies.
- **The arch never moves during a wave.** Its tile is saved at each wave's gun.

