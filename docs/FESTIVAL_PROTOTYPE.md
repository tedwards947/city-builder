# Festival prototype: play-feel note

> The prototype was removed for 1.0 (2026-12-24) and is shelved until after it; the last main commit with the code is `0994c583`.

ENGINEER 3, 2026-12-08, for the owner (via the PM). The first big event with a deadline from [LATE_GAME_DESIGN.md](../LATE_GAME_DESIGN.md) §2, built as a prototype behind `?debug=true` only. Nothing changes for a player who never bids: the golden city is unchanged.

## How to try it

1. Open the game with `?debug=true` and load a city.
2. In the debug column, unfold **Festival (prototype)** and press **Bid**. The real gate is 100k residents; the panel lets any city bid so you can try it now.
3. The **quest log** shows a Festival card with the days left and three targets, ticked as they're met:
   - a stadium;
   - 12 tiles of park within 10 tiles of it (any park);
   - 1 stadium event day without a jam (the existing "smooth" result: most seatable fans in, few residents stuck).
4. **End the year now** judges it on what's met; **Drop it** clears it.

**What it costs and pays:**

| | Visitor spending | PC | Land value near the stadium |
|---|---|---|---|
| Bid | — | 25% of the cap (plus $250k) | — |
| Success: all three targets met, held at once | ×1.5 for 180 days | +50% of the cap | up to +30, fading to 0 at 14 tiles, for the same 180 days |
| Shortfall: the year runs out first | ×1.15 for 60 days | +10% of the cap | none |

Both outcomes have a toast; the shortfall's reads like a newspaper headline. Text is in English, Chinese and Japanese. A bid in progress isn't saved: a reload drops it.

## What the lab saw

Each city was played for a game year from a bid, with a stadium put on the first free spot a street reaches and parks laid beside it, as a player answering the card would:

| City | Event day | Result |
|---|---|---|
| golden-1 (35k) | 223 of 1,038 fans in, 280 residents stuck: not smooth | Fell short at day 360 |
| Large 101k | 500 of 4,267 in (the 500 seats full), 2,350 stuck: smooth | **Held at day 150.** Land value near the stadium 61 → 81, PC +493 |
| Large 268k | 50 of 11,602 in: not smooth | Fell short at day 360 |

## How it feels, and what I'd change

- **A year holds one event day, so the festival is one roll of the dice.** Stadium events come every 180–450 days, and a new stadium's first is 75 days after it opens. Asking for two smooth events was impossible, so the prototype asks for one and brings the next event forward to within 120 days of the bid. Even so, the whole year hangs on one day, and most of it is waiting.
  - **Suggestion:** a festival schedules its own 2–3 event days late in the year (a "festival week"), so the player can fix the jam between them and the traffic test is the main course.
- **"Smooth" judges the seats, not the city.** The 101k city passed with 12% of its fans in and 2,350 residents stuck, because its 500 seats were full. The 268k city failed with no one stuck, because its stadium sat where fans couldn't reach it in time.
  - **Suggestion:** judge the festival on the share of wanted fans who arrive, plus residents stuck, rather than reusing the everyday smooth rule.
- **The spending boost is often worth nothing.** None of the three test cities had a joined outside connection, so visitor spending was 0, and ×1.5 of 0 is 0. Their reward was all land value and PC.
  - **Suggestion:** give the boost to every tourist income (airport, attractions, tickets), or make an open connection a target.
- **The money is no cost late on.** $250k is nothing at 100k (the pace run holds 30M+ by 80k); the PC is the real price.
  - **Suggestion:** scale the money with the city, or pay it in instalments.
- **The park target is trivial.** Twelve 1×1 parks cost almost nothing. A mid or big park, or a plaza tile type, would make it a decision about land near the stadium.
- **What works:** the card is clear and the countdown gives the year a shape. The land value lift round the stadium is visible on the map. The shortfall toast lands the "never game over, but it went badly" tone.

Code: `src/sim/festival.ts` (rules and numbers in `FESTIVAL`), `src/ui/FestivalPanel.ts` (debug panel), the card in `src/ui/RequestLog.ts`, the toasts in `src/ui/ToastPanel.ts`. Lab: scratch `perf/festLab.ts`.
