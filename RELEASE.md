# Release 1.0

*Agreed with the owner 2026-12-24. The PM keeps this current. For 1.0 this list outranks the priorities table in TODO.md. Anything not listed here waits until after 1.0.*

The aim: finish or remove loose threads. No new systems before 1.0.

## Must be settled for 1.0

| # | Item | Who | Status |
|---|---|---|---|
| 1 | **Annexing:** on for every new city (#968, `?annex=off` turns it off); existing cities keep their whole map. New land prices are in (#959) and the owner likes them: about $130–390k for the first plot on Medium, climbing steeply until 30% of the dry land is owned, then slowly. Hints explain land to a new player, and ENG2 passed the phone version (emulated). Ordinance upkeep stays at ×2.5. New cities open with the highway's end in view (#972). Follow-up: tiny plots left out of the mean price and a bigger island start. | ENG3 (prices, islands) | Live; one follow-up |
| 2 | **Vibe and named districts are one view** (owner's pick, 2026-12-24: version A, filled). Each district has a name, a color for its character and one line in Inspect; no names on the normal map; Planned and Organic are left out; minimum 75 lots. In ENG3's border check no district vanished or merged. `?districts=off` brings the old view back. Known and accepted: a nearly empty 4×4 square on an edge can drop out and come back. Neighborhood trust is removed (#952). | Graphics; Engine; ENG3 | Live (#971, #974, #975); owner to play it |
| 3 | **Disasters:** removed. | ENG2 | Done (#950) |
| 4 | **Festival prototype:** removed. The county fair waits with it. | Engine | Done (#953) |
| 5 | **Stadium games lose money:** land value now ignores the crowd except what overflows the roads. A normal game on the owner's 123k city went from −$455k to +$224k; a jammed one about breaks even. The wider traffic-impacts review waits. | ENG3 | Done (#955) |
| 6 | **Top ranks (250k, 500k):** ship with the 10 finished landmarks. The Landmarks picker no longer counts toward a rank with nothing new in it. | Graphics | Done (#954) |
| 7 | **Seaport yard:** new free layout on the 6×4 lot, gatehouse and office to scale (owner OK'd). | Graphics | Done (#957) |
| 8 | **Copy cleanup** in English, Chinese and Japanese, with the owner's picks. | ENG2, HAIKU1 | Done (#956, #961, #962) |
| 9 | **Release basics:** a version number, a way to learn about crashes, a full playthrough on a real phone. | PM → owner | Not started |
| 10 | **Tutorial:** the real map and the copy. Last, so it teaches the final game. | Owner + PM | Not started |
| 11 | **Coverage views** (added by the owner, 2026-12-24): placing police, fire, school or hospital opens its view; crime and fire risk are merged into the Police and Fire views; all four share the school view's look. | Graphics | Done (#960, #963) |
| 12 | **Clicking a built service** (added by the owner, 2026-12-24) highlights the area it covers. | Graphics | Done (#973) |
| 13 | **Farm fields and political capital** (found by the owner, 2026-12-24): building on a field costs PC, but bulldozing the farmstead is free and removes its fields. Either drop the charge or charge for the farmstead too. | ENG3 (estimate) → owner | Estimate running |
| 14 | **Polish audit** (owner, 2026-12-24): a deep look for loopholes, edge cases and rough edges. The PM sorts what it finds into 1.0 and later. | PM → owner | Running |

## Closed

- **Perf and battery:** done for now (owner, 2026-12-24). Last in: #947 (panning) and #949 (paused game sleeps). Parked: request outcome marks redraw the map even off screen, and each tick draws twice (BATTERY.md, 12-23 section); cars and trains keep moving while paused.

## Decided

- **The economy stays as it is for 1.0** (owner, 2026-12-24: "we can tune in future"); land prices are the money challenge. ENG3 compared the owner's city with the lab's Planner at the same size: +$7.6k a day against +$1.4k. The gap is mostly skill (land value, industry, large plants), and annexing adds about $0.9k. So the lab's money targets describe a careful bot, not a skilled player.

## After 1.0

**Resident requests feel like noise** (owner, 2026-12-24: "largely noise", but not worth holding 1.0 for). The playtest city had about 100 in 6,800 ticks, nearly two a minute at 1×. Start with how often they come (#934 made them resolve faster) before redesigning them.

A tighter economy for skilled players; disasters; bid events, festival and county fair; district destinations, mini-events and rare buildings; the style-set art; the 11 landmarks without art; the wider traffic-impacts review; a Political Capital redesign; the move-building tool; Traditional Chinese.
