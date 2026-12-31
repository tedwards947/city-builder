# Release 1.0, 1.1, 1.2 and 1.3

**1.3 was released 2026-12-31 (owner, after playing the preview: "Yes, get it ready", then "no need, send it"): neighborhoods, suburbs, and day and night.** `VERSION` is 1.3.0 and saves are version 16. What players are told:

> **What's new in 1.3**
> - Your city has neighborhoods now. Depending on what you build nearby, a part of town can turn into a nightlife area, a college town, a tourist strip or a suburb, or become hipster, trendy or upscale. That can change over time.
> - Click a building with Inspect to see what kind of place it's in and why. The Vibe view shows all of them.
> - Homes with plenty of room around them stay houses now, and they get nicer. If you want taller homes there, build a station, more shops or towers nearby, or fill in more of the open land.
> - It gets dark at night, and events light up. If you'd rather keep it day, turn off Day and night in the menu.
> - The drive-in shows movies now, and there are four new designs for city homes.

In the game itself there is one short message, once in a browser, on opening a city last saved before 1.3. `?places=off` turns it all off for debugging.

**If 1.3 ever had to be taken back:** 1.2 refuses a city saved by 1.3 (version 16; nothing in the save is upgraded, the number went up so that a 1.2 tab asks for a reload instead of dropping a city's nicer houses and how its places have changed). So fix forward: turn off what is wrong in a 1.3.1, do not put 1.2 back.

**1.2 was released 2026-12-29 (owner, after playing the preview: "kk great i liked it. ship it"): the drive-in theater and its classic car cruise.** From 5,000 residents a city can build one drive-in theater (3×3, a park to the homes round it). Once a year it can hold a classic car cruise: the player picks one of the loops on offer on its card in Requests, the cars drive it for about two minutes with the loop closed to through traffic, and shops along it earn 10% more for 90 days. No bid, no medal. `VERSION` is 1.2.0 and saves are version 15 (nothing to upgrade; the number went up so that a 1.1 tab refuses a newer save instead of cutting the drive-in down to one tile).

**1.1 was released 2026-12-29 (owner: "let's call this 1.1"): the events.** The county fair (from 20k), the marathon (from 50k) and the Herculean Games (from 100k) are live for everyone. `VERSION` is 1.1.0 and saves are version 14.

**1.1.1 (2026-12-29): a fix to undo while an event runs.** During a fair, a marathon or the Games, an undo that the event refuses now leaves the city exactly as it was. Before, in a city in debt it could take away a held road or building (with its refund), a stroke could be half undone, and a refused undo still charged political capital for homes it would have stranded.

**1.0 was released 2026-12-25 (owner: "we'll call this 1.0").** The list below is the record of what went in. What comes next is under After 1.0.

*Agreed with the owner 2026-12-24. The PM keeps this current. For 1.0 this list outranks the priorities table in TODO.md. Anything not listed here waits until after 1.0.*

The aim: finish or remove loose threads. No new systems before 1.0.

## Must be settled for 1.0

| # | Item | Who | Status |
|---|---|---|---|
| 1 | **Annexing:** on for every new city (#968, `?annex=off` turns it off); existing cities keep their whole map. New land prices are in (#959) and the owner likes them: about $130–390k for the first plot on Medium, climbing steeply until 30% of the dry land is owned, then slowly. Hints explain land to a new player, and ENG2 passed the phone version (emulated). Ordinance upkeep stays at ×2.5. New cities open with the highway's end in view (#972). Nearly all-water plots no longer raise prices, and Small islands start with about twice the land (#980). | ENG2; ENG3 | Done; wording fixes in row 15 |
| 2 | **Vibe and named districts are one view** (owner's pick, 2026-12-24: version A, filled). Each district has a name, a color for its character and one line in Inspect; no names on the normal map; Planned and Organic are left out; minimum 75 lots. In ENG3's border check no district vanished or merged. `?districts=off` brings the old view back. Known and accepted: a nearly empty 4×4 square on an edge can drop out and come back. Neighborhood trust is removed (#952). | Graphics; Engine; ENG3 | Live (#971, #974, #975); owner to play it |
| 3 | **Disasters:** removed. | ENG2 | Done (#950) |
| 4 | **Festival prototype:** removed. The county fair waits with it. | Engine | Done (#953) |
| 5 | **Stadium games lose money:** land value now ignores the crowd except what overflows the roads. A normal game on the owner's 123k city went from −$455k to +$224k; a jammed one about breaks even. The wider traffic-impacts review waits. | ENG3 | Done (#955) |
| 6 | **Top ranks (250k, 500k):** ship with the 10 finished landmarks. The Landmarks picker no longer counts toward a rank with nothing new in it. | Graphics | Done (#954) |
| 7 | **Seaport yard:** new free layout on the 6×4 lot, gatehouse and office to scale (owner OK'd). | Graphics | Done (#957) |
| 8 | **Copy cleanup** in English, Chinese and Japanese, with the owner's picks. | ENG2, HAIKU1 | Done (#956, #961, #962) |
| 9 | **Release basics:** a crash screen (pause, back up the last good save, reload, save to file, copy details) with reports going to the public GitHub issues page, and a version number on the title screen and in the menu: done (#989). Nothing is sent automatically. On release day, change `VERSION` in `src/version.ts` from 1.0.0-beta. The owner played it on a real phone, 2026-12-25: "good enough". | Owner (phone) | Done |
| 10 | **Tutorial, designed from scratch** (TUTORIAL_DESIGN.md): a practice town with step cards, then a getting-started checklist and three one-time tips in the first real city. The old tutorial is gone. The owner played it, 2026-12-25: "good enough to ship". | Engine; ENG2; Graphics; ENG3; HAIKU | Done (#1003–#1028) |
| 11 | **Coverage views** (added by the owner, 2026-12-24): placing police, fire, school or hospital opens its view; crime and fire risk are merged into the Police and Fire views; all four share the school view's look. | Graphics | Done (#960, #963) |
| 12 | **Clicking a built service** (added by the owner, 2026-12-24) highlights the area it covers. | Graphics | Done (#973) |
| 13 | **Farm fields and political capital:** the PC charge for building on a field is gone (owner, 2026-12-24), because bulldozing the farmstead first avoided it. | Engine | Done (#982) |
| 14 | **Polish audit** (owner, 2026-12-24): 13 findings, no crashes, all dealt with (#977, #978, #979, #981, #982, #984, #986, #988; wording #983, #994). | Engine; ENG2; Graphics | Done |
| 15 | **First 15 minutes** (graphics' playtest, 2026-12-24; Small island and default Medium): clearer island link, land hints, a message for the first affordable plot and the first district, at most two messages at once, true reasons for abandoned buildings. | ENG2; Graphics | Done (#987, #991, #993–#997) |
| 16 | **Calmer resident requests** (owner, 2026-12-24): a new one at most every 12 days with 40 days to answer (was 6 and 20). The redesign still waits. | ENG3 | Done (#990) |
| 17 | **Landmarks draw almost no trips** (found by the owner, 2026-12-24): homes go to the nearest door, so a landmark behind another one gets nobody. The trial is on branch `engine-landmark-trips`. | Engine; ENG3 → owner | Not in 1.0; see After 1.0 |
| 18 | **Freeway ends that line up now join** (found by the owner, 2026-12-24). | Engine | Done (#992) |
| 19 | **Stadium stations pay back** (owner, 2026-12-24): seats grow with the city, only fans with a seat travel, fans walk in from stations within 6 tiles, and each pays a $2.50 game-day fare. The owner decided against a limit on paying fans per station (2026-12-25), so one station can earn more than eight. | Engine; ENG3 | Done (#1029) |
| 20 | **Rail and road limits in plain words** (owner, 2026-12-25): a station has no rider limit, the track does. "Full" is for places that turn people away; roads and track say "over capacity". | ENG2; HAIKU | Done (#1033) |

## Closed

- **Perf and battery:** done for now (owner, 2026-12-24). Last in: #947 (panning) and #949 (paused game sleeps). Parked: request outcome marks redraw the map even off screen, and each tick draws twice (BATTERY.md, 12-23 section); cars and trains keep moving while paused.

## Decided

- **The economy stays as it is for 1.0** (owner, 2026-12-24: "we can tune in future"); land prices are the money challenge. ENG3 compared the owner's city with the lab's Planner at the same size: +$7.6k a day against +$1.4k. The gap is mostly skill (land value, industry, large plants), and annexing adds about $0.9k. So the lab's money targets describe a careful bot, not a skilled player.

## After 1.0

**1.1 is events** (owner, 2026-12-25): the county fair, the marathon and the Herculean Games. The plan is in EVENTS_DESIGN.md. **The county fair is live for everyone** (owner, 2026-12-25: "love the fair, ship that"). **The marathon is live for everyone from 50k** (owner, 2026-12-27): the player draws the route, bids, moves the finish and races; a medal leaves a lasting shop-spending bonus. **The Herculean Games are live for everyone from 100k** (owner, 2026-12-29: "lets ship everything to prod outside of debug now… let's call this 1.1"): bid, build the aquatics center, the arena and the athletes' village, then seven sessions for a medal. **1.1 is out.**

**First up:**
- **Toolbar fixes** (ENG2): every button on screen on laptop-size windows, tool lists on screen on a sideways phone, "View" renamed "Move", and the traffic color key fitting a phone. The owner sees screenshots before it merges.
- **Landmark trips** (row 17): pull 20, a limit per door and the visitor-loss bug, then ENG3 rechecks jams, shops and jobs. The owner decides.
- **A rider limit on every station,** shown in its panel: an idea, only if one stadium station feels too easy in play. ENG3 tests it first.

**Resident requests feel like noise** (owner, 2026-12-24: "largely noise", but not worth holding 1.0 for). The playtest city had about 100 in 6,800 ticks, nearly two a minute at 1×. Start with how often they come (#934 made them resolve faster) before redesigning them.

**Too much industry should show more clearly** (owner's question, 2026-12-24): demand falls when a city has far more jobs than commuters, but softly and never under 0.25, so the surplus keeps growing. ENG3 is measuring it. With it: commuters from outside the city filling landmark jobs.

A tighter economy for skilled players; disasters; bid events, festival and county fair; district destinations, mini-events and rare buildings; the style-set art; the 11 landmarks without art; the wider traffic-impacts review; a Political Capital redesign; the move-building tool; Traditional Chinese.
