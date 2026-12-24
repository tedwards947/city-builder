# Release 1.0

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
| 9 | **Release basics:** a crash screen (pause, back up the last good save, reload, save to file, copy details) with reports going to the public GitHub issues page, and a version number on the title screen and in the menu: done (#989). Nothing is sent automatically. On release day, change `VERSION` in `src/version.ts` from 1.0.0-beta. Left: a full playthrough on a real phone. | Owner (phone) | Phone session left |
| 10 | **Tutorial, designed from scratch, is in 1.0** (owner, 2026-12-24: "definitely want the tutorial in 1.0"). Engine designs it first (no code), once it is compacted and the landmark work (row 17) is finished; the owner approves the design before it is built. **What the player should feel at the end (owner):** "I get how this works." Then push them to build a new city "before they fall in love with their tutorial" one. ENG2 played the current one through: its report is the main input. Meanwhile ENG2 fixes only what carries over: the phone layout, touch steps, the opening view and a new ending (pause, "Keep playing" or "Start a new city", one line on annexing). | Engine (design) → owner; ENG2 (fixes) | In progress |
| 11 | **Coverage views** (added by the owner, 2026-12-24): placing police, fire, school or hospital opens its view; crime and fire risk are merged into the Police and Fire views; all four share the school view's look. | Graphics | Done (#960, #963) |
| 12 | **Clicking a built service** (added by the owner, 2026-12-24) highlights the area it covers. | Graphics | Done (#973) |
| 13 | **Farm fields and political capital:** the PC charge for building on a field is gone (owner, 2026-12-24), because bulldozing the farmstead first avoided it. | Engine | Done (#982) |
| 14 | **Polish audit** (owner, 2026-12-24): 13 findings, no crashes, all dealt with (#977, #978, #979, #981, #982, #984, #986, #988; wording #983, #994). | Engine; ENG2; Graphics | Done |
| 15 | **First 15 minutes** (graphics' playtest, 2026-12-24; Small island and default Medium): clearer island link, land hints, a message for the first affordable plot and the first district, at most two messages at once, true reasons for abandoned buildings. | ENG2; Graphics | Done (#987, #991, #993–#997) |
| 16 | **Calmer resident requests** (owner, 2026-12-24): a new one at most every 12 days with 40 days to answer (was 6 and 20). The redesign still waits. | ENG3 | Done (#990) |
| 17 | **Landmarks draw almost no trips** (found by the owner, 2026-12-24): homes go to the nearest door, so a landmark behind another one gets nobody. Trial on branch `engine-landmark-trips`: people travel somewhat further for a landmark, and neighboring landmarks share. ENG3 measures it (jams, nearby shops and industry); the owner sees the numbers before it ships. | Engine; ENG3 → owner | Trial |
| 18 | **Freeway ends that line up now join** (found by the owner, 2026-12-24). | Engine | Done (#992) |

## Closed

- **Perf and battery:** done for now (owner, 2026-12-24). Last in: #947 (panning) and #949 (paused game sleeps). Parked: request outcome marks redraw the map even off screen, and each tick draws twice (BATTERY.md, 12-23 section); cars and trains keep moving while paused.

## Decided

- **The economy stays as it is for 1.0** (owner, 2026-12-24: "we can tune in future"); land prices are the money challenge. ENG3 compared the owner's city with the lab's Planner at the same size: +$7.6k a day against +$1.4k. The gap is mostly skill (land value, industry, large plants), and annexing adds about $0.9k. So the lab's money targets describe a careful bot, not a skilled player.

## After 1.0

**Resident requests feel like noise** (owner, 2026-12-24: "largely noise", but not worth holding 1.0 for). The playtest city had about 100 in 6,800 ticks, nearly two a minute at 1×. Start with how often they come (#934 made them resolve faster) before redesigning them.

**Too much industry should show more clearly** (owner's question, 2026-12-24): demand falls when a city has far more jobs than commuters, but softly and never under 0.25, so the surplus keeps growing. ENG3 is measuring it. With it: commuters from outside the city filling landmark jobs.

A tighter economy for skilled players; disasters; bid events, festival and county fair; district destinations, mini-events and rare buildings; the style-set art; the 11 landmarks without art; the wider traffic-impacts review; a Political Capital redesign; the move-building tool; Traditional Chinese.
