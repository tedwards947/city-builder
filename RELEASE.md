# Release 1.0

*Agreed with the owner 2026-12-24. The PM keeps this current. For 1.0 this list outranks the priorities table in TODO.md. Anything not listed here waits until after 1.0.*

The aim: finish or remove loose threads. No new systems before 1.0.

## Must be settled for 1.0

| # | Item | Who | Status |
|---|---|---|---|
| 1 | **Annexing** (`?annex=1`): on for new cities or left out, after the owner's playtest. **Land is far too cheap:** in the first playtest (Medium, 1×) the owner had 38% of the dry land, 10.4k residents and $831k after 20 minutes. Target: a third of the dry land after about 1 hour at 1× for a skilled player, without leaving a newer player stuck. Still to judge: ordinance upkeep ×2.5 (#939). | ENG3 (price options) → owner → engine | Options being modeled |
| 2 | **Vibe and named districts:** make them one thing. Districts are how players see vibe; if the presentation doesn't win the owner over, 1.0 ships without district names. Neighborhood trust is removed (#952). | Owner + PM | Districts talk after annexing |
| 3 | **Disasters:** removed. | ENG2 | Done (#950) |
| 4 | **Festival prototype:** removed. The county fair waits with it. | Engine | Done (#953) |
| 5 | **Stadium games lose money:** land value now ignores the crowd except what overflows the roads. A normal game on the owner's 123k city went from −$455k to +$224k; a jammed one about breaks even. The wider traffic-impacts review waits. | ENG3 | Done (#955) |
| 6 | **Top ranks (250k, 500k):** ship with the 10 finished landmarks. The Landmarks picker no longer counts toward a rank with nothing new in it. | Graphics | Done (#954) |
| 7 | **Seaport yard:** new free layout on the 6×4 lot, gatehouse and office to scale (owner OK'd). | Graphics | Done (#957) |
| 8 | **Copy cleanup** in English, Chinese and Japanese. The owner approved the picks 2026-12-24. Tooltip service ranges first (they were wrong), then the rest. | ENG2, HAIKU1 | In progress |
| 9 | **Release basics:** a version number, a way to learn about crashes, a full playthrough on a real phone. | PM → owner | Not started |
| 10 | **Tutorial:** the real map and the copy. Last, so it teaches the final game. | Owner + PM | Not started |

## Closed

- **Perf and battery:** done for now (owner, 2026-12-24). Last in: #947 (panning) and #949 (paused game sleeps). Parked: request outcome marks redraw the map even off screen, and each tick draws twice (BATTERY.md, 12-23 section); cars and trains keep moving while paused.

## Decided

- **The economy stays as it is for 1.0** (owner, 2026-12-24: "we can tune in future"); land prices are the money challenge. ENG3 compared the owner's city with the lab's Planner at the same size: +$7.6k a day against +$1.4k. The gap is mostly skill (land value, industry, large plants), and annexing adds about $0.9k. So the lab's money targets describe a careful bot, not a skilled player.

## After 1.0

A tighter economy for skilled players; disasters; bid events, festival and county fair; district destinations, mini-events and rare buildings; the style-set art; the 11 landmarks without art; the wider traffic-impacts review; a Political Capital redesign; the move-building tool; Traditional Chinese.
