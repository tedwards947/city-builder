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
**Plots.** The map is cut into square plots. You may buy any plot touching land you own.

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
The festival prototype grows into events with **several venues**, e.g. Olympics: stadium, aquatics center, athletes' village.
- **Bidding** costs PC and money. Winning sets targets with a deadline (as in LATE_GAME_DESIGN.md §2).
- **Venues need room:** annex new plots or bulldoze old blocks (spending PC on displacement).
- **Afterwards venues convert:** the athletes' village becomes homes, a venue becomes a park or arena landmark.

## Build order
1. **This doc** (PM): owner reacts.
2. **Annexing with its cost** (engine). Graphics: border overlay, buy-plot button, red previews. Tutorial and new-game dialog reworked.
3. **Countryside phase 1** (engine generation, graphics ground art through the two art gates), then phases 2 and 3.
4. **The first multi-venue event** alongside 3, building on the festival.

## Open questions for the owner
1. **Plot size:** A (every map 8×8) or B (fixed 32×32)? Recommended: A.
2. **Annexing undo:** none (recommended), or sell plots back at a loss?
3. **Does buying land need a rung?** E.g. the outer ring of plots only after Metropolis. Recommended: no gate at first, price alone; add one if playtests show land rushes.
4. **Which first multi-venue event:** a smaller "Games" at 100k, or wait for the Olympics at 250k–500k? Recommended: a smaller one at 100k, so most players see it.

## Risks (ENGINEER 3's survey, 2026-12-12)
- **The pre-built highway** is new map-generation code: it must be free, protected and count as joined.
- **Plots on Small maps** may be too coarse; a lab check.
- **New-game dialog and tutorial** both need rework.
- **Graphics time** for the border, the buy-plot UI and countryside art.
- **The golden city** is unaffected: no annex data means fully owned.
