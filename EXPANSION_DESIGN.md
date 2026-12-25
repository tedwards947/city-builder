# Purpose and expansion — Design proposal

*Status: proposal (PM, 2026-12-12) from the owner's roadmap note of 2026-12-11. The owner has decided the three points under "Decided"; everything else is for the owner to react to. Sizes are ENGINEER 3's. Builds on LATE_GAME_DESIGN.md (ladder, landmarks, events) and PC_DESIGN.md.*

## The problem
The late game has nothing to aim for (LATE_GAME_DESIGN.md "The problem"). Rungs and landmarks give rewards, but the whole map is open from minute one, so land is never something you work for, and political capital (PC) has little to buy.

## The idea in one line
**You start with a small patch of land and earn the rest.** Each rung, event and landmark gives you a reason to want the next plot, and buying it costs money and PC.

## The loop
1. **Grow** on the land you own until it fills up.
2. **Look over the border:** the countryside shows what each plot offers (forest, water, farmland, a crossroads village).
3. **Annex** a plot next to yours for money plus PC.
4. **Rungs** (5k → 500k) unlock bigger landmarks and bid-for events, which need room: more plots, or bulldozing old blocks (PC again).
5. **Events** leave venues that turn into neighborhoods and landmarks, which grow the city and loop back to 1.

PC finally has three uses that pull against each other: annexing, bulldozing for big projects, and bidding for events.

## Decided (owner, 2026-12-12)
- **Starting area scales with the map size** the player picks. It sits **near, but not necessarily on,** a plot with an outside connection.
- **Existing saves load fully owned.** Nothing breaks.
- **Edge connections come pre-built** through the countryside to the starting area and work from day one. The land around them stays unowned until bought.

## 1. Annexing (ENG3: L, with the cost included)

**Status, 2026-12-24: shipped and on for every new city** (owner's OK after the playtest of the new prices). Saves from before it, the tutorial, the title city and blank maps keep their whole map. `?annex=off` turns it off for debugging. How it works is in AGENT.md.
**Plots.** The map is cut into plots (blob-shaped, see the second round of decisions; the square options below are superseded). You may buy any plot touching land you own.

| Map | Option A: map ÷ 8 (64 plots) | Option B: fixed 32×32 |
|---|---|---|
| Small 128 | 16×16 plots | 16 plots |
| Medium 256 | 32×32 plots | 64 plots |
| Large 512 | 64×64 plots | 256 plots |

- **Recommended: A.** Every map has the same 8×8 grid, so buying a plot feels like the same step on every size. Start area: 2×2 plots (about 6% of the map).
- **Price** grows with how many plots you own and with what's on the plot (a farm village costs more than empty desert). Money plus PC, numbers tuned later in the lab.
- **No undo** once bought, like the festival bid.
- **Unowned land:** you can't build, zone or bulldoze there; tool previews turn red. No upkeep or income. The pre-built edge highway is free and can't be bulldozed while it's on unowned land.
- **Perf bonus:** systems can skip land you don't own (later).

## 2. Countryside (ENG3: L for scenery, XL with roads and businesses)
Unowned land isn't blank: it shows what you'd get.
- **Phase 1, scenery:** farmland, forest, desert and water, made at map creation. Graphics paints the ground types.
- **Phase 2, country roads:** existing lanes that become yours when you annex.
- **Phase 3, small businesses:** farmsteads, a gas station, a crossroads store. When annexed they join your city as ordinary lots.
- **Farms:** the owner wants farms to be needed. They feed a food chain, which is its own design question (ENG3: M as a building or zone). It comes after phase 1.
- What each type is worth (forest: land value and trees; water: waterfront; farmland: food; desert: cheap but plain) gives plots a reason to be chosen. This answers LATE_GAME_DESIGN.md §3 "Places worth building in".

## 3. Bid-for events (ENG3: L for the first, about M for each after)

> **For 1.1, see EVENTS_DESIGN.md** (2026-12-25), which replaces this where they differ.

> **Shelved until after 1.0 (owner, 2026-12-24).** The festival prototype (`sim/festival.ts`, the debug Festival panel, its quest-log card and toasts) was removed from the game; the last main commit with the code is `0994c583`. Stadium event days are unchanged and still ship. Bid-for events, the county fair included (§4), are design for later.

The festival prototype grows into events with **several venues**, e.g. Olympics: stadium, aquatics center, athletes' village.
- **Bidding** costs PC and money. Winning sets targets with a deadline (as in LATE_GAME_DESIGN.md §2).
- **Venues need room:** annex new plots or bulldoze old blocks (spending PC on displacement).
- **Afterwards venues convert:** the athletes' village becomes homes, a venue becomes a park or arena landmark.

## Build order
1. **This doc** (PM): owner reacts.
2. **Annexing with its cost** (engine). Graphics: border overlay, buy-plot button, red previews. Tutorial and new-game dialog reworked.
3. **Countryside phase 1** (engine generation, graphics ground art through the two art gates), then phases 2 and 3.
4. **The first multi-venue event** alongside 3, building on the festival.

## Decided (owner, 2026-12-12, second round)
1. **Plots are blobs, not squares:** shaped like neighborhoods, which is more interesting and closer to real life, but **not gory** (smooth edges, no slivers). Size to be set: roughly **4× an average district**, scaled by map size. This replaces options A and B above. ENG3 to measure the average district on each map size and propose blob sizes.
2. **No undo** for buying a plot.
3. **No rung gate** on buying land at first; price alone. Revisit if playtests show land rushes.
4. **The first event is a small-city one:** a **county fair** or **farmers market** (or similar), not a Games. The Olympics stays the big late one.

## Decided (owner, 2026-12-12, third round)
- **Plot borders follow nature** (rivers, coast, forest edges) where they're close. **Plots are fixed at map creation** and never move.
- **Showing land:** a soft border line always; a **Land view** shows each plot's price and contents; click a plot there to buy it.
- **When you buy a plot:** forest stays until you build; country roads and small businesses join the city as they are; anything else clears by ordinary bulldozing.
- **Farmland:**
  - Scenery that earns a **modest** income while left untouched (owner: "modest!").
  - ~~Paving it over costs a **small** amount of PC.~~ Dropped by the owner on 2026-12-24: building on a field costs no PC.
  - **Players can zone farmland.** A farm blob doesn't need every tile on a road: if one tile of a connected farm blob touches a road, the whole blob is alive.
  - No full food system for now.
- **County fair:**
  - The first event, unlocking at the 20k City rung.
  - Bidding costs a little money and PC.
  - Targets: a fairground site (it can become a park afterwards), parking or a bus line, and a target number of visitors within about a game year.
  - Runs on the festival prototype's crowd traffic.
  - A farmers market is a smaller, repeating version.

## 4. The county fair, in detail (PM, 2026-12-13; numbers are placeholders for ENGINEER 3)

> **Shelved until after 1.0 (owner, 2026-12-24).** The festival prototype this builds on was removed; the last main commit with its code is `0994c583`.

The first event most players see. Small, friendly, and a test of the event framework before the big ones. It reuses the festival prototype (docs/FESTIVAL_PROTOTYPE.md) and takes its lessons: a festival week, not one dice roll; judge on fans who arrive.

**Unlock and bid.** At the 20k City rung, a quest-log card offers "Host the county fair". Bidding costs $25k and 10% of the PC cap. One fair at a time; after a fair, the next bid opens a game year later.

**The fairground** is a new ploppable, about 6×6 tiles:
- placed by the player like a park, on land you own;
- **open-air**: no utilities needed, a road must touch it;
- **after the fair** it stays as a **park** (with the park's coverage), so the land isn't wasted. It hosts the next fair for free (no second fairground needed).

**Targets** (about a game year ≈ 24 real minutes, shown as a quest card with ticks):
1. The fairground is built.
2. **Getting there:** a bus stop or rail station within 6 tiles of the fairground, *or* 12 tiles of parking lot beside it (parking lots: an existing tile or a simple new one; engine to check).
3. **Fair week:** near the end of the year, the fair runs 3 event days (like stadium events, on the `event` traffic market). Passed if, on at least 2 of the 3 days, most wanted visitors arrive (e.g. ≥60%) without residents stuck (the prototype's suggestion, not the stadium's "smooth" rule).

**Payoff:**
- **Success:** PC +30% of the cap; visitor spending ×1.3 for 120 days; land value up to +15 around the fairground, fading over 10 tiles, for the same 120 days; a toast and a small permanent ribbon on the fairground.
- **Shortfall:** the fair still happens: PC +5%, a cheerful-but-honest toast ("Long lines at the county fair"), and nothing lost. Never a punishment.

**Farmers market** (the small repeat): once a fairground exists, a market day every ~60 game days brings a small visitor trip burst and a little income. No bid, no targets; just life. Later: more farmland nearby means bigger markets.

**Out of scope for the first build:** rides or animated art on the fairground (graphics later), countryside-farmland links (after farmland zoning), saving a bid in progress (must be saved for the real build: the prototype doesn't).

**Build:** engine (M: the event framework from the festival, the fairground ploppable, targets, save); ENGINEER 3 tunes the numbers; graphics: a fairground sprite through the two art gates (placeholder first).

## Risks (ENGINEER 3's survey, 2026-12-12)
- **The pre-built highway** is new map-generation code: it must be free, protected and count as joined.
- **Plots on Small maps** may be too coarse; a lab check.
- **New-game dialog and tutorial** both need rework.
- **Graphics time** for the border, the buy-plot UI and countryside art.
- **The golden city** is unaffected: no annex data means fully owned.
