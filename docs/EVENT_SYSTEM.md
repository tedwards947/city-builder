# The shared event system (1.1)

*ENGINEER 3, 2026-12-25. How the "Rules every event shares" in [EVENTS_DESIGN.md](../EVENTS_DESIGN.md) are built. The county fair is the first event on it; the marathon and the Herculean Games come later. A kind stays behind `?debug=true` until the owner approves it (`BigEventDef.debugOnly`): a normal player never sees its offer. The fair is live since 2026-12-25, the marathon since 2026-12-27.*

## State and saving
- **`world.bigEvent`** (`sim/bigEvents.ts`) is null, or the one event under way: its kind (`fair` for now; `marathon` and `games` later), its phase, the bid tick, the deadline, the venue, the sessions and their tallies, and the result. **`world.bigEventLog`** keeps the last result of each kind, for the repeat rules and the city's history.
- Both are saved as optional fields, with no version bump: a save from before has neither and loads as before. They are saved in the middle of an event too (rule 10). The per-home stuck counter, `world.eventStuck`, is the one stadium games already save and use. The two never run at the same time.
- Each kind is one entry in `BIG_EVENTS`: when it unlocks, its price, its targets, its sessions, its crowd, its venues and its rewards. Adding the marathon or the Games means adding an entry and its targets, not a new system.

## Phases
1. **Offered:** nothing is stored. The city is big enough, no event is under way, and the kind's repeat wait is over. The card offers a bid. Ignoring it costs nothing (rule 1).
2. **Preparing:** the bid is paid (money and PC). The bid always wins (rule 2). The card shows the days left and each target, ticked when met. Once every target is met the player can start at once. At the deadline it starts anyway (rule 7).
3. **Running:** busy sessions with breaks between them (rule 5): the fair has 3 days of 200 ticks (100 s at 1×) with 100-tick breaks. The card shows a live score.
4. **Done:** the medal and its rewards for a while (spending, land value), then `bigEvent` is cleared and the result goes to the log.

A venue that's missing at the start, or lost during the event, doesn't stop it. With no venue, the fair is called off: a cheeky headline, no reward and no refund. (For the Games, a missing venue skips its sessions and costs a medal step, as the plan says.)

## The crowd: several venues at once
- Big-event visitors use the **same `event` traffic market** as stadium games: one market, one traffic flood a round, whatever the number of venues.
- During a session the market's doors are the session's venues, each venue's roads taking its share of the seats. The market is limited (only visitors with a seat set out) and homes send `fanScale` × the stadium's `fansPerLevel` × the session's intensity (up over a ramp, level, down over a drain).
- With two or three venues, a visitor goes to the nearest one with room. That suits the Games' paired sessions.
- Fans who leave a train at a station within `walk.tiles` of **any** venue (stadium or fairground) walk in, as at the stadium. The TransitSystem change is one line: its venue list.
- Tourists from the outside connections come the same way the stadium's do.

**Cost per tick at 150k:** the same as a stadium game. On engine's measure (#1029), the owner's 154k city went from 23.31 to 23.40 ms a tick for a game. A second or third venue adds doors, not a market. Judging a session (counting stuck homes every 8-tick traffic pass) is the stadium's own loop over zoned tiles, run once.

## Ordinary stadium games pause (rule 3)
- While an event is running, no stadium game starts: its clock is moved to a quarter of a gap after the event ends.
- If a game is on when the first session is due, the session waits for it to end. So two crowds never compete for the market.
- While preparing, games go on as usual: they're the practice.

## Scoring (rule 6)
As the plan now says: scored on residents stuck and jam time near the venue, with the fill only a minimum. After each traffic pass of a session three things are counted:
- **Visitors in:** the most in the seats at once, over the most who could be seated (`min(wanted, seats)`).
- **Stuck:** the residents of homes beside a street the crowd has jammed (the stadium's rule, `stuckInEventJam`), as a share of the population, averaged over the passes.
- **Jam:** the crowd's cars over capacity as a share of the crowd, on the roads within 8 tiles of the venue, with its gates left out (a crowd at the door is expected). Each road's overflow is counted up to the crowd's own cars on it. It is the same for a site with 4 roads near it or 34, and each fix brings it down: a wider street, more ways in, or a station (walkers put nothing on the roads). Averaged over the passes. (Engine's review of #1049.)

Each session earns a medal:

| Medal | Visitors in (minimum) | Residents stuck (mean) | Crowd over capacity (mean) |
|---|---|---|---|
| Gold | 75% | 0.5% or less | 20% or less (was 15%: engine, the owner's 235k city — a separate second line reached 14%, a road alone 18–21%; no careless or no-change row at 19k–154k turns gold at 20%) |
| Silver | 50% | 2% or less | 40% or less |
| Bronze | anything else (it always goes ahead) | | |

A day with no judged pass, or whose venue or road went, is bronze. **A full venue in a jammed city is bronze.** The result is the medal of the sessions' average (gold 3, silver 2, bronze 1; a half rounds up), so a bad first day can be made up.

## The card (rule 4)
The fair's card lives in the request log (`ui/RequestLog.ts`), the same place the festival prototype had one.
- **Offered:** the price, and a Bid button that shows only with `?debug=true`.
- **Preparing:** the days left; each target ticked or not; Start now once they're all met.
- **Running:** which day it is, visitors in against seats, residents stuck, and the medal so far.
- **Done:** the medal and the reward, for a few days.

Toasts announce the bid, each day's medal and the result, with a cheeky headline for bronze. Strings are in en, zh and ja.

## Reused from the festival prototype
From `0994c583` (`src/sim/festival.ts`, `docs/FESTIVAL_PROTOTYPE.md`): the bid blocker and costs, the target list on a card, the land value lift fading from the venue, the visitor-spending multiplier (×1 without an event), and the toasts.

What the prototype taught, and what changes:
- One event day was a roll of the dice, so the fair has 3 days of its own.
- "Smooth" judged the seats, not the city, so scoring now counts stuck residents.
- The money was no cost late on, so the bid scales with the city.

## Placeholder numbers I changed from the plan
- **Fair bid money:** $25k, or $1.50 per resident if that's more ($30k at 20k, $75k at 50k), so it still matters at 50k (rule 9).
- **Repeat fair:** the PC reward is halved, so the same fairground can't farm 20% of the PC cap a year.
- **Silver:** 20% of the cap. The plan gave only gold (30%) and bronze (10%).
- **No fare at event venues:** only the stadium charges its game-day fare (settled with the PM).
- **Event PC can go over the cap** and fade like a milestone's (settled with the PM).

## County fair: first tuning (Balance Lab, 2026-12-25)
Setup: each city played one fair right after a bid, opened at once: three days of 200 ticks with 100-tick breaks, **6.7 real minutes at 1×** (2.2 at 3×). Two players:
- **Careless** puts the fairground on the free 6×6 site nearest the city's middle, clearing what stands there.
- **Careful** picks the best-connected site (most road sides, an avenue, a station within walk range, few homes near), and widens the streets round it to avenues.

| City | Player | Visitors in / wanted | Residents stuck (mean) | Venue streets jammed | Medal |
|---|---|---|---|---|---|
| 19k (no rail) | careless | 400 / 792 | 0 | 20% | silver |
| 19k | careful | 400 / 792 | 0 | 9% | gold |
| 35k | careless | 694 / 1,524 | 0 | 0% | gold |
| 35k | careful | 694 / 1,524 | 0 | 37% | bronze |
| 49k (station beside it) | either | 971 / 2,106 | 0 | 4% | gold |
| 56k lab city | either | about 1,130 / 3,490 | 3.3–3.6% | 38–40% | bronze |

Every fair fills its places: only visitors with a place set out, and about twice as many want to come. So the medal is about the streets, which is what the plan asks.

What decides it:
- **A station within 6 tiles** (the 49k city) takes most visitors off the streets: gold.
- **A site away from dense housing**, with several road sides, also works.
- **Avenues alone don't help.** The 35k city's "careful" site had more road sides and a station a little too far off, and did worse than its careless one.
- A crowded 56k city with no station strands 3.5% of its residents: bronze, and room to improve.

Tuning changes:
- **Places:** 2% of residents, at least 400 (was 3% and 600). At 3%, the 56k city stuck 8–9% of its residents, and the 19k and 35k cities got silver at best.
- **The venue's gates are left out of jam time:** a crowd at the door is expected, and counting the gates made every fair look jammed.
- **Jam time counts only the crowd's own jam,** not the city's everyday congestion: these cities are already at 57–127 mean congestion.

Cost: no measurable change per tick (the fair is the stadium's market, with different doors).

## County fair: second tuning (engine's review of #1049)
Fixes from the review:
- The fairground and its gate roads can't be bulldozed while a fair runs. A day nobody could judge is bronze. There's no land value lift without a venue.
- The jam score is the crowd's cars over capacity near the venue, not a share of the tiles.
- **The crowd is capped at 600 places**: 2% of residents, at least 400, at most 600. The number who set out is about 1.1× the places, so people a full fairground would turn away stay home.
- A fairground whose road doesn't join the streets that serve most homes doesn't tick its road target. The card says why.
- The result names what cost the most: the gate, the way there, or residents stuck.
- A fair saved with `?debug` and loaded without it is dropped quietly.
- A fairground now gets its stations' walking links when it's placed. Before, it waited for the next road edit.

Setup: one fair per player per city, from a bid on a real save.
- **A, careless:** the free site nearest the middle.
- **B, sensible:** a site with several road sides, few homes and little to clear, within about 60 tiles of the middle.
- **C:** B, with every street within 4 tiles widened to an avenue.
- **D:** B, with new streets on all four sides of the fairground.
- **E:** B, with a station within 6 tiles.
- **F:** E plus avenues.
- **G:** B plus new streets plus avenues.

| City | A careless | B sensible | C +avenues | D +access | E station | F station+avenues | G access+avenues |
|---|---|---|---|---|---|---|---|
| 19k | bronze | bronze | bronze | silver | bronze | bronze | silver |
| 35k | gold | bronze | bronze | silver | bronze | bronze | gold |
| 49k | gold | gold | gold | gold | bronze | silver | gold |
| 101k lab | bronze | bronze | bronze | bronze | bronze | bronze | bronze |
| Owner's 126k | gold | silver | gold | silver | silver | gold | gold |

What it shows:
- **More ways in is the fix that works:** new streets on the fairground's sides take the crowd over capacity down by a third to a half, as in the 35k city (51% → 25%). Avenues alone take off only a few points. The two together reach gold in three of the five cities.
- **The careless player can be lucky.** In the dense 35k, 49k and 126k cities there are only 5 to 24 free 6×6 sites. The one "nearest the middle" is out at the edge, by a station, or among few homes, so it does well. A real careless player would clear a block in the middle.
- **Station sites mostly don't help:** the station within 6 tiles is often on a line that carries few fair-goers. That's an open question for engine.
- **The 101k lab city stays at bronze:** its free sites are all about 65 tiles out, and about 55% of the crowd is over capacity whatever is built there.

### Walkers count (engine, #1051)
Visitors who walk in from a station were held up by no road. Each pass's jam is now multiplied by the drivers' share (1 − walked in ÷ set out). Before, the few still driving decided the medal on their own. The card shows the share who came by train.

Rerun with the same players and thresholds (gold 15% or less of the crowd over capacity, silver 40% or less):

| City | A careless | B sensible | C +avenues | D +more ways in | E station near | F station+avenues | G ways in+avenues | Walked in (E) |
|---|---|---|---|---|---|---|---|---|
| 19k (no rail) | bronze | bronze | bronze | silver | bronze | bronze | silver | — |
| 35k | silver | silver | silver | gold | silver | silver | gold | 43% (D: 80%) |
| 49k | gold | gold | gold | gold | silver | gold | gold | 72% |
| 101k lab | bronze | bronze | bronze | bronze | bronze | bronze | bronze | — |
| Owner's 126k | gold | silver | silver | silver | silver | silver | gold | — |

- **Where the station sits matters:** within 6 tiles, 43–80% of visitors walk in (35k, 49k), and those sites now score well.
- **Where "station near" equals "sensible":** in the 19k city there's no rail at all. In the 101k and 126k cities no free 6×6 site is within 6 tiles of a station. So E is the same site as B: the station isn't the cause, the site choice is.
- **Lucky careless sites:**
  - 49k: the careless site happens to be beside a station (65% walk in, gold), and the careful E site scores 15% (just over gold), so silver. A lucky spot.
  - 126k: the careless site scores 14% against the sensible sites' 16%. That's within run-to-run noise.
- **The 101k lab city still can't do better than bronze** (55% over capacity, no station near any free site).

## County fair: the owner's play, and bigger days
The owner played it on a 235k city: "i mostly just watched. it didn't break at all". The result was gold on all three days, 600 of 600 in, nothing jammed, with a flat 600 places. The changes:
- **30 game days to open it** (was a year). The card's "soon" colour comes on in the last 7 days.
- **Each day is bigger than the last:** 1×, 1.5×, 2× day 1's places. Homes send that many more visitors.
  - During a break the card says how many are coming next ("Tomorrow: about 900 visitors").
  - Before the bid, and while preparing, it shows the final day's size.
- **Day 1's places are in proportion to the city, up to a gentle curve** (the owner, 2026-12-26: "make the crowd commensurate with the size of city"): the smaller of 0.81 × population^0.59 and 0.51% of the population (the curve's own share at 235k), at least 50. That gives about 110 at 21k, 200 at 40k, 510 at 100k, 640 at 126k and 1,200 at 235k (unchanged from there up). Day 3 is about 2,400 at 235k. That's engine's measure on the owner's city: gold holds at about 1,200 visitors there, and silver starts at about 2,400.
  - **Why:** with the curve alone (300 at 20k, 420 at 40k), every rail-free 21k–32k city was bronze at every site, widened or not (Balance Lab, 2026-12-26). The fair's jam counts a visitor's car as jammed on any road over capacity, and in a small town the crowd comes in on roads commuters already fill. With the smaller crowd, a site with roads on two sides, or the streets round it widened, reaches silver; a careless site stays bronze. In two suburban towns (27k, 32k) it stays bronze: one new straight road in, street or avenue, even with the streets round it widened, didn't reach silver, because it joins roads that are already full.
  - **A fair bid before the rule** keeps the curve's crowd (`BigEventState.crowdRule` is stamped at the bid), so a fair in a save never changes halfway.
- **Every road at grade counts in the jam, highways too.** In the owner's city the visitors came by highway, and the score read 0% with the highway at 13× capacity. A gate counts once it carries more than 2× its capacity: a crowd at the door is expected up to there.
- **No open spot, said before the bid:** if no 6×6 of open, owned land by a road exists, the card says "No open 6×6 spot by a road: you'll need to clear one".
- Unchanged: the trains fill up. The owner's station carried 86% of 600 visitors, but only 35% of 4,800.

**One round on the lab cities.** Players:
- A: careless.
- B: a decent site, no changes.
- X: B, with new streets on the fairground's sides in the first break and the streets near it widened in the second.
- G: both fixes before the fair.
- E: a site with a station near.

| City | A careless | B decent, no changes | X fixes in the breaks | G fixes before | E station near |
|---|---|---|---|---|---|
| 19k | bronze | silver (s s b) | silver (s s s) | silver (g s s) | silver |
| 35k | silver | silver (29/29/33% over capacity) | **gold** (29 → 2 → 3%) | gold | silver |
| 49k | gold | gold | gold | gold | gold |
| 101k lab | bronze | bronze | bronze | bronze | bronze |
| Owner's 126k | silver | bronze (s b b) | bronze | silver | bronze |
| Owner's 154k | gold | bronze | bronze | bronze | silver |
| 250k lab | bronze | bronze | bronze | bronze | bronze |

What it shows:
- **Mid cities (35k):** the feel the owner asked for. Day 1 is fine, days 2 and 3 jam, and a player who builds in the breaks gets gold. One fix in a 50 s break is enough for the sim: the next day's jam fell from 29% to 2%. A player building by hand will want to pause, which the game allows during a break.
- **Big cities:** the result depends on the site.
  - In the 101k and 250k lab cities the only free 6×6 sites are 65 and 165 tiles from the middle. At 250k, visitors can't reach the far site in time (625 of 1,979 in on day 2).
  - In the 154k city the careless site is beside two cross stations (90% walk in, gold). The "decent" one is not, and its highway jams (86%).
  - Engine is running this on the owner's 235k save before it's merged.

## County fair: a smaller crowd in big cities (DRAFT, 2026-12-29)
The owner, on the live fair: "its way too intense lol... my streets are hella jammed and its a county fair; it doesn't match expectations IRL; such an event wouldn't need 2 train stations and multiple highways". At 184k, day 3 had about 1,900 places, more than an ordinary Games session there (about 1,650).

**Rule 2 (`crowdRule` 2, stamped at the bid):**
- Up to 50k (`crowdKnee`) day 1 is as before.
- Past 50k it grows as (population / 50k)^0.4 (`crowdPower`): about 330 at 100k, 370 at 126k, 430 at 184k and 470 at 235k. Before, it was 510, 640, 935 and 1,200.
- The days are 1×, 1.25×, 1.5× (they were 1×, 1.5×, 2×). So the fair's busiest day is never bigger than the marathon's first wave, and at 184k (about 650) it's two fifths of a Games session.
- A fair bid before rule 2 keeps its crowd and its days (`sessionSize`).

**Balance Lab, whole fairs, as built:**

| City | Site | Before (day 1 places, medal) | Rule 2 | Careless + one fix, rule 2 |
|---|---|---|---|---|
| 25k town | decent | 132, silver (bronze day 3) | 132, silver | — |
| 25k town | careless | bronze | bronze | bronze: its roads are 46% over capacity city-wide before the fair |
| 126k (no rail) | decent | 643, silver (bronze day 3) | 368, gold | — |
| 126k | careless | bronze | silver | silver (a new street, $10, or widening, $400) |
| Rail city 123k | decent | 628, silver | 365, gold | — |
| Rail city | careless | bronze | bronze | silver (a new street in, 1 tile, $10; or 7 streets widened, $280) |
| Owner's 184k | decent | 964, silver (bronze day 3) | 433, gold | — |
| Owner's 184k | careless | bronze | bronze | silver (a new street in, $10; or 7 streets widened, $280) |

Roads over capacity city-wide during the fair fell from 1.8–2.7% to 1.2–1.7% on the big cities. Nothing here needs a station or a highway.

## The marathon, part 1: routes, the closure and the holds (ENG3, 2026-12-26)
*Live for every player from 50k since 2026-12-27 (it was debug only until then). Spectators, scoring and the scoreboard come in part 2; tuning in part 3. Design: [MARATHON_DESIGN.md](MARATHON_DESIGN.md).*

**What the shared system gained:** a kind with no venue building (`doors` in place of `venueKinds`), tiles held while running besides a venue's (`held`), a hook each tick while preparing (`preparing`), and a choice at the bid (`onBid`). A debug-only kind is refused without debug, and dropped by `cleanLoadedBigEvent` on a load without it.

**Routes** (sim/marathonRoutes.ts) follow engine's note, with these changes found on five real cities (49k–267k):
- Legs of a quarter of the length (out, across, then back to the start), not a third: the way back closes the rectangle, so thirds made every loop about 1.4× too long.
- At most 4 sights count towards a route's score; with no cap, the sights pulled every route to the longest allowed.
- A loop is thin if the area inside is under 0.3 × (length ÷ 4)², or if more than 8% of its tiles lie within 2 tiles of another stretch of it (a neck: out along one street and back along the next).
- Only the best 10 candidates of each length (by length, turns, wide roads and sights) are judged on the residents they shut in, the costly part.
- Two offers may share at most half of the shorter loop.

| City | Short | Medium | Long | Time to find all three |
|---|---|---|---|---|
| 49k (fullcity) | 86 | 130 | 206 | 0.04 s |
| ENG3's lab city, 101k | 64 | 100 | 172 | 0.19 s |
| Owner's 126k | 72 | 110 | 232 | 0.16 s |
| 154k (bad stadium) | 82 | 108 | 178 | 0.14 s |
| Lab city, 267k | 58 | 98 | 174 | 0.29 s |

They are worked out when the card is drawn (cached until the map changes), never in a tick.

**The closure** (TrafficData `setRoadClosure`, TransitSystem `_updateCosts`): while a wave is on, each course tile costs `closureCost` (24) street tiles more to enter. It is added after the easing and taken off before the next one, as the rail jam is, so it takes effect at the gun. A step costs the mean of its two tiles, so crossing the course pays the penalty once and driving along it pays it every tile. The closure is in the pass's input hash, and closing or opening the course settles as after a road edit. On real cities, a wave leaves 11–34% of the course's traffic on it (the crossings), and tick cost doesn't change within noise:

| City | Route | Share of all road travel on the course before | Left on it during a wave |
|---|---|---|---|
| Owner's 126k | short / medium / long | 0.8% / 1.1% / 2.8% | 33% / 34% / 18% |
| Lab 101k | short / medium / long | 0.5% / 1.3% / 3.7% | 24% / 11% / 17% |

**Held from the first wave to the end** (`trafficHeld`):
- Growth reads the accessibility and congestion from before the race. Accessibility isn't saved, so after a load mid-race it is worked out once with the course closed.
- No students are marked late (the debug-only prototype).
- The goods shortage stays at its value from before the race.
- Traffic-jam requests take no readings.

**While preparing**, a course the player breaks is mended by the quickest way round, or found again at the same size. While running, the bulldozer leaves it alone ('eventOn').

## The marathon, part 2: spectators, scoring and the scoreboard (ENG3, 2026-12-26)
**Spectators:** the shared `event` market, with a door every 6 course tiles on the side roads touching it. Places: 0.6 × population^0.59, at least 200, which is about 540 at 101k and 620 at 126k. They don't walk in from stations yet (engine's note, §7, cut 1).

**Each wave is judged on every traffic pass after the first 2,** which are traffic settling:
- **Residents held up:** a home's quickest trip (to shops or jobs) against its time when the first wave started. It counts if it is longer by more than its old time or 12 street tiles, whichever is more, or if it now reaches the longest commute (48).
  - The old times are saved with the event, one byte per home, packed: a load mid-race gives the same race (tested).
- **Traffic crossing:** the city's own traffic on the course, as a share of what the course carried before the race. The spectators' cars to their corners are left out; with them in, the short routes read 98%.
- **Spectators in:** a minimum only, as at the fair.

**Medal limits (placeholders for part 3):**

| Medal | Spectators in | Residents held up | Traffic crossing |
|---|---|---|---|
| Gold | at least 75% | at most 0.5% | at most 15% |
| Silver | at least 50% | at most 2% | at most 35% |
| Bronze | anything else | | |

- **What cost the most:** held up or crossing, each against its silver limit.
- **Reward:** the fair's PC shares × the course's share of all road travel at the bid ÷ 1.5%, kept between 0.75 and 1.5. The card shows it as "pays ×1.2".

**With no changes by the player:**

| City | Route | Waves | Held up | Crossing | Medal |
|---|---|---|---|---|---|
| Owner's 126k | short / medium / long | ss / ss / bb | 1.2% / 1.2% / 5.5% | 34% / 33% / 18% | silver / silver / bronze |
| Lab 101k | short / medium / long | ss / ss / ss | 0.4% / 0.5% / 1.0% | 24% / 12% / 17% | silver |

**The scoreboard:**
- `fairStats` hands a marathon to `ui/marathonStats.ts`, which has the same shape. So the pin at graphics' arch (with their running shoe) and the Inspect rows on any course tile show it:
  - the wave and seconds left;
  - spectators out and residents held up;
  - "On track for silver";
  - three gauges.
- In the break, the gauges stay on the wave just over.
- The card adds the busiest crossing and where the held-up homes are, each with a button to look at it: what to fix in the break.

**Choosing a route:** the view moves so the offers (and a route tapped on its map, or hovered and partly hidden) fit in the largest part of the screen clear of the Requests panel, the debug dock, the stats and the toolbar. On a phone that's the space above the sheet.
