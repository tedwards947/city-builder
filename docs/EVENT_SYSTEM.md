# The shared event system (1.1)

*ENGINEER 3, 2026-12-25. How the "Rules every event shares" in [EVENTS_DESIGN.md](../EVENTS_DESIGN.md) are built. The county fair is the first event on it; the marathon and the Herculean Games come later. Everything is behind `?debug=true` until the owner approves it: a normal player never sees an offer, so `world.bigEvent` stays null and nothing changes.*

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
- **Jam time:** the share of the streets within 4 tiles of the venue (its gates left out: a crowd at the door is expected) that the crowd jams (at capacity, with the crowd alone filling it), averaged over the passes. The city's everyday congestion doesn't count.

Each session earns a medal:

| Medal | Visitors in (minimum) | Residents stuck (mean) | Venue streets jammed (mean) |
|---|---|---|---|
| Gold | 75% | 0.5% or less | 15% or less |
| Silver | 50% | 2% or less | 35% or less |
| Bronze | anything else (it always goes ahead) | | |

**A full venue in a jammed city is bronze.** The result is the medal of the sessions' average (gold 3, silver 2, bronze 1; a half rounds up), so a bad first day can be made up.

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
