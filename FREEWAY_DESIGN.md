# Freeways: Design

*Status: **engine phases 1–7 built** (2026-12-04): #620, #625, #628, #631, #637, #642, #645, #646, #648, #650. Playable from 20k, or at once with ?debug=true. Open: graphics' real art (Brutalist, 9 m deck; cloverleaf mock-up pending), toolbar icons and map pins, sounds, ENGINEER 3's tuning (freeway-point numbers, diamond vs four ramps, lab re-baseline; commuters through freeway points done). Engine's architecture notes are below.*

## Why
The owner wants a road class above the highway: a freeway or interstate, 2 tiles wide, showing two-way traffic, carrying about 3× a highway's traffic at a higher speed (ENGINEER 3 tunes it). Roles become clear: the street is local, the avenue is the main road, the highway is the fast surface road, and the freeway is the express network you join only at ramps.

## Decided (owner, 2026-11-29)
1. **Raised only.** Freeways run on their own level above the city, like elevated rail, passing over streets, rail and water with no junction. No ground-level freeway in v1 (it would be blocked by every road it meets).
2. **Access only by placed pieces.** Limited access is a visible object, not a hidden rule.
3. **Explicit interchange pieces, placed like buildings** (not auto-generated nests or auto-built cloverleafs). Each has a fixed footprint, rotations and hand-drawn art, and reuses the building pipeline: placement preview with price, PC and trust for displaced homes, bulldoze, undo.

| Piece | Joins | Character |
|---|---|---|
| Ramp | freeway to the road beside it, one direction | small, cheap |
| Cloverleaf | freeway to freeway, or a busy highway | big, expensive, free-flowing |
| Trumpet | a freeway ending into a highway | where the freeway stops |

**The diamond was removed (owner, 2026-12-05): the pieces are the ramp, the freeway end (was the trumpet) and the cloverleaf.** Since the reshape (#648) a diamond was four ramps placed at once with a signal delay on the road under it, and "the player won't be able to tell the difference". A save's diamonds become four ramps each on load (`persistence/freewayDiamond.ts`). Mentions of the diamond below are history.

The choice of piece and place is the gameplay: ramps are cheap but each carries little; a cloverleaf flows but eats land, and that neighbourhood pays trust. Living under a freeway is a nuisance, so it costs nearby trust (PC_DESIGN redesign).

## Open
- **Interchange suggestion (TODO investigation):** when a freeway is dragged across an avenue, offer the right piece as a one-click ghost.
- **Scale:** a real cloverleaf is 300–400 m across, about 20 tiles at 17 m a tile. Pieces must be compressed (a cloverleaf about 6×6?) yet still read right beside buildings; graphics measures against docs/SCALE.md first.
- Freeway-to-freeway in v1: a cloverleaf only, or left out?
- Outside connections: a freeway entry point at the map edge as the city's trunk.
- Engine's four questions for the owner are at the end of the engine section.

## ENGINEER 3's value probe (2026-11-29, model only)
The busiest 41-tile arterial was retagged at 1×/2×/3× highway capacity with speed 3 (highway 2). It kept access along its length, so this is an upper bound.
- **Jammed generated cities** (avenue trunks at 2–6.5× capacity): 3× cuts city-wide load 3–12% and home→jobs travel 12–22%, but jammed tiles only 2–7%. Their jams are on local streets.
- **The owner's cities** (fullcity, golden-1, already on highway trunks): almost no gain (load −2–3%, commutes −2–4%).
- **2× gives 80–90% of 3×,** and speed alone gives most of the commute gain; at 3× the corridor is mostly over-built (0.2–1.1 load). **Start at 2× plus speed 3.**
- **Traffic piles up at the ends,** i.e. the ramp areas (golden-1 0.76 → 1.13, a new jam). **Piece capacity matters more than freeway capacity.**
- A freeway pays only once arterials jam (ENGINEER 3 suggests an unlock at 20k+). **Owner (2026-11-30): unlock at 20k.** New maps start with one highway entry point (section 8), so a city has a road link from day one. As that single highway starts to jam, the city nears the freeway unlock.

## Engine architecture (2026-11-29, raised-only model)

*Read from the code at #603. Nothing here is prototyped or measured; sizes are judgement. This replaces the earlier estimate for a surface freeway.*

### Summary
- The freeway is **its own tile layer and its own router level**, copied from how rail levels work. It is **not** a value in the `roadClass` layer.
- A 2-wide run is a pair of tiles, but **only one tile of each pair is a router node**. Two of the three corrections from the surface estimate are no longer needed.
- A run **never branches**. Every join, crossing and end is inside a placed piece, so the freeway level has no junction rules at all.
- Pieces join the freeway level to the surface network the way a rail ramp joins ground track to elevated track today.
- Size: **L**, about 1.3× outside connections P1–P4, in 7 engine PRs plus graphics. This is now about 1.5×, because the owner made freeway entry points at the map edge required (section 8).

### 1. How the level works
Rail already solves "two things on one tile at different heights". The freeway should reuse the ideas, not the rail layer itself:

| Rail today | Freeway |
|---|---|
| `layers.rail`, one bit per level | new `layers.freeway`, one 16-bit word per tile |
| `world.railVersion` tells the router to rebuild | `world.freewayVersion` |
| a router node per tile per level (`NODES_PER_TILE = 4`: road, ground, elevated, subway) | a fifth node slot (`NODES_PER_TILE = 5`) |
| track joins track of its own level only (`railLinks`) | freeway joins freeway only |
| a ramp building joins two levels (`rampOther`) | a piece joins freeway to road |
| elevated track stands on pillars: no building or zone under it; roads and water may be | the same rule |

Why not put `ROAD_FREEWAY` in `roadClass`: a freeway passes over streets, so one tile must hold a street and a freeway at once. Why not a bit in `layers.rail`: every reader of that layer would then see a freeway as track.

The main benefit of a separate layer is that **the surface game does not see the freeway**. Zone frontage, doors, lots, service and utility reach, abandonment and the 36 files that name `ROAD_HIGHWAY` all read `roadClass`, so they need no change. The large audit in the surface estimate is not needed.

What may be under a freeway tile: grass, sand, water, any surface road, ground rail. What may not: a building, a zone, an outside-connection point, or a piece's ground tiles. Elevated rail on the same tile is refused (owner, 2026-11-29): a freeway blocks an elevated line, and the reverse.

### 2. The 2-wide run
It is still a pair of tiles, because the art, the pillars and the nuisance are 2 wide. But the router only needs one line.

Each byte of `layers.freeway` stores:
- **lead or partner** (1 bit). The lead tile is the router node. The partner tile is deck only.
- **which side the partner is on** (2 bits). This is the stored side from the surface estimate. Graphics uses it to draw the two directions.
- **which neighbours the run continues to** (4 bits, the same `LINK_` bits as rail). These are stored, not worked out from adjacency, so two freeways side by side never join by accident.

**As built (phase 1):** a corner is not a pair but a 2×2 block with one inner tile and three outer tiles, so each tile also stores "corner" and which quarter of the block it is. That is one bit more than a byte holds, so the layer is 16 bits per tile. Pairs and corner blocks are "units": each is laid and removed whole, and units join only end to end, lead to lead and partner to partner.

The lead tiles of a run form a connected line, on straights and round right-angle corners. The lead node carries the whole freeway's capacity and speed (`BALANCE.roadClasses[4]`, ENGINEER 3's numbers). The partner tile shows the lead's volume for the overlay and the drawn cars.

What happened to the three corrections:
1. *A pair must not read as a junction.* Not needed: the partner is not a node, and links are stored.
2. *Load must be pooled over the pair.* Not needed: there is one node.
3. *A stored side per tile.* Kept, and it now carries the whole model.

The two carriageways are two-way in looks only. The router has no one-way edges, and adding them is a separate, risky job that this design does not need.

### 3. How pieces join the levels in the router
A piece is a building with a fixed shape, like a rail ramp or the elevated station (#548, which already stands over a road as an entry in `world.buildings` only). Each piece shape lists:
- **deck tiles**: freeway it carries itself, over whatever is below;
- **ground tiles**: the land its ramps and loops take (these displace homes and go through the normal price, PC and trust preview);
- **freeway ports**: where a run must meet it, in line;
- **road ports**: the surface road tiles its ramps reach.

In the router, a piece is **one extra node with its own capacity and delay**, linked to the lead node at each freeway port and to the road node at each road port. Traffic through it is counted like traffic on a road tile, so a small ramp fills and slows, and the player sees it jam. This gives the gameplay the design asks for with no special queue code.

| Piece | Links | Engine notes |
|---|---|---|
| Ramp | 1 freeway port, 1 road port | low capacity |
| Cloverleaf | 4 freeway ports, or 2 freeway and 2 road | high capacity, little delay; the only way two freeways meet |
| Trumpet | 1 freeway port, 1–2 highway ports | the only legal end of a run |

A run end that touches no port carries nothing and gets a "not joined" pin, as an unjoined outside connection does.

The main router risk: `TransitSystem` assumes in places that a node at or above `tiles` is track, which only riders may use. Freeway nodes are car nodes. Phase 2 adds one `isCarNode(node)` test and audits every such place (the per-node rail arrays, the `rides` gate, the level-crossing list, the overlay).

### 4. Rules that are no longer needed
- Every crossing rule with surface roads and ground rail: the freeway passes over.
- "Only a highway or avenue may join": joining is a piece's road port.
- The 2→1 taper tile: that is the trumpet.
- 2-wide bridges: pillars in water, at a bridge price multiplier.
- Junction counting on the freeway level: runs never branch.
- `zonesCutOffByHighway` for freeways: streets pass under, so nothing is cut off.
- Tile-panel and Inspect confusion over "one road or two": the panel reads the lead.

Rules that remain: bulldozing one tile of a run takes its partner; deck tiles that belong to a piece go only with the piece; two runs may not cross (use a cloverleaf).

### 5. Traffic, transit and saves
- **Traffic.** A fifth node slot grows every per-node array by a quarter (7 markets plus the accessibility fields). The bench must show the cost on a large city with no freeway. If it matters, the slot is allocated only once a freeway exists (rail does the same with `_railEver`). No zone or building has a door on a freeway, because doors read `roadClass`.
- **Golden baseline.** No fixture has a freeway, so phases 1–4 must leave the baseline untouched. Each PR states this.
- **Transit.** Trains and stations are not changed. Riders never use freeway nodes; cars never use track nodes.
- **Saves.** `layers.freeway` is real state, so it is saved. It is a new field with a default of all zeros, and pieces are new building kinds, so by the save rule **no `SAVE_VERSION` bump** is expected. Old saves load unchanged.

### 6. The drag tool
The model is the elevated-track tool (`BuildTrackCommand`, `autoRail.ts`), with these differences:
- **A 2-wide ghost.** The drag gives the lead line; the partner goes on a fixed side of the drag direction. Extending an existing run keeps that run's sides.
- **Corners.** Right angles only in v1. A 2-wide corner takes a 2×2 block, and two corners need at least 2 straight tiles between them. Stair-stepped diagonals are refused: each step would be a full corner, and it would not read as a freeway.
- **Ends.** A run may end anywhere while being built, but an end with no piece is pinned as not joined. Dragging into a piece's freeway port joins it.
- **Preview.** Price per pair, the bridge multiplier over water, and the PC and trust quote for homes inside the nuisance radius (`pcQuote`), in the same frame as the hover.
- **Undo and bulldoze.** One command lays or removes both tiles and fixes the neighbours' stored links.

The interchange suggestion (a one-click ghost when a run crosses an avenue) is a later addition to this tool and is not sized here.

### 7. Nuisance and PC
- The source is **one per pair** (the lead tile), not two, so a freeway is not counted double.
- One derived layer, `freewayNuisance`, is rebuilt when `freewayVersion` changes and is not saved. Pollution (noise), land value and politics all read it, so the three agree.
- v1 strength is fixed per tile with a short radius. Scaling it by traffic load is a later tuning option.
- **PC.** A run cannot pass over homes, so clearing its corridor costs PC and trust by the existing bulldoze rule. Building beside homes costs trust for each home inside the radius, shown in the preview. Pieces displace homes through the building pipeline. The lasting trust cost of living near a freeway belongs to the PC_DESIGN redesign; the engine supplies the layer.

### 8. Outside connections

**Owner's 7b decisions (2026-12-04), superseding anything below that differs:**
- **Count by map size:** small (128) gets 1 freeway entry point, medium (256) gets 2, large (512) gets 4. They sit beside the one starting highway, and rail is unchanged.
- **Thresholds, the same on every map:** 20k, 40k, 80k, 120k, in that order. Small has 20k only; medium has 20k and 40k.
- **Visible from day one, locked:** a greyed mouth at the edge until its threshold. No hidden reservation of the land in front; the player plans around it.
- **Wording:** locked "Freeway link to the region. Opens at 20,000 people." Open but not joined: "Freeway link to the region: not joined. Run a freeway here to connect." **No cost-to-connect estimate** (owner), so connectionStatus gives no link price.
- **Art (gate 1, 2026-12-04):** Brutalist, 9 m deck. The ramp becomes a 1×4 strip alongside the run (ground stub, 2 climbing tiles, a merge tile), and four of them around a crossing road read as a diamond. The **freeway end replaces the trumpet**: a 2×2 in line with the run's end, ramping down to join any road with two lanes side by side. The cloverleaf is unchanged.
*Updated for the owner's answer (2026-11-30), which replaces the freeway-only plan of 2026-11-29: **new maps start with exactly one highway entry point**, working as today with its short built stub. **Every later road connection is a freeway entry point**, revealed from 20k (when freeways unlock). Rail points are unchanged. The owner's reason: a town's first link to the region should be a highway, not an airport or a train line. This also keeps the tutorial's highway, the lab's road links and the first-year economy as they are.*

- **A `'freeway'` connection kind.** It is a 2-tile mouth at the map edge on the freeway level, and it acts as a freeway port: a run meets it in line. Its trips (visitors, export trucks, residents travelling out, day-trippers) enter at the mouth's lead node, with about 3× a highway point's flow (ENGINEER 3's numbers). `connectionTraffic.ts` places trips on a road tile today, so it must learn to place them on a freeway node.
- **The generator.** New maps generate one highway point (with its stub, as today) plus reserved freeway mouths, kept clear of zoning and hidden until revealed. Rail points are unchanged. At 20k at least one freeway mouth is revealed; more can open at later population steps. Whether the first highway can later be upgraded to a freeway in place is open for the build.
- **Old saves.** They keep their highway points and work as before. `cleanConnections` accepts both kinds. A new kind is an addition, so no `SAVE_VERSION` bump is expected.
- **The first day of a new city.** Unchanged from today: the one highway point links the city to the region from day one (owner, 2026-11-30; this replaces the 2026-11-29 "bare mouth, no stub" plan). Freeway mouths are revealed later and are bare: the city links one with a freeway and a piece, so linking them is something to save for. What this needs:
  - `connectionStatus` gives a reason for an unjoined freeway point (`locked`, `cannotAfford`, `notBuilt`) and a rough price of the cheapest link (a trumpet plus the shortest run), so the pin or tooltip can say "you need about N more to connect". The tooltip itself is UI work (ENGINEER 2 or graphics).
- **Freeways as an unlock (owner, decided 2026-11-30: 20k).** Freeways and their pieces unlock at 20k population, using the same unlock rule as the leisure buildings and capstones. The engine cost is small (S, inside phase 5). The point's reason is `locked` until then, and the tooltip names the population needed. Road commuters (CONNECTIONS_DESIGN, option B) use the highway point from day one and freeway points once linked.
- **Later ideas (owner, 2026-11-30; TODO bb, not scheduled):**
  - **Connections that appear as the city grows.** Now part of the plan for freeway mouths (above): reserved on day one, revealed by population. Further steps past 20k are to be decided.
  - **Rail as an unlock too.** Now workable, since the highway gives every new city a road link. ENGINEER 3 would check the early game.
- **Fixed maps.** The tutorial map and the title city keep their highway points, which matches the one-highway rule.
- **The lab.** New-map lab cities keep one highway link, so early baselines move only where a map used to have more than one highway point. Bots need the freeway only to grade cities past 20k.
- **Order.** The generator change is the last step. It must not merge before the tool, or new maps would have points no player can reach.

### `isLimitedAccess(rc)` (ENGINEER 2's refactor)
On the raised model the freeway is not a `roadClass` value, so this helper will be true only for the highway. It is still useful as the one place for the highway's rules. It should cover:
- no zone frontage and no doors on the road;
- `zonesCutOffByHighway`;
- `trackBlocksRoad` (ground rail may not cross it);
- the drag tool's and `BuildRoadCommand`'s crossing and upgrade checks;
- service and utility reach along the road, where the highway is treated differently;
- outside-connection stubs and entry tiles.

It should take a road class only and should not assume a `ROAD_FREEWAY` value will ever be in `roadClass`. The freeway's own test is `isCarNode(node)` in the router, which is engine's phase 2.

### Phases and size
Sizes are against known PRs: S ≈ #579, M ≈ #543, L ≈ outside connections P1–P4.

| # | Phase | Size | Seen by players |
|---|---|---|---|
| 1 | **Done (2026-11-30).** Layer, constants, World API (lay, remove, blocker, cost), save field, bulldoze and undo command, tests | M | no |
| 2 | **Done (2026-12-01).** Router: fifth slot, `isCarNode` audit, freeway cost and capacity, partner shows volume, debug overlay, bench. As built: a run joins the roads only through a "join" (a lead tile, a road tile and a time), which every market may use; nothing in the game makes joins yet, so phase 3's pieces are the first. Starts at 2× a highway's capacity and speed 3. On fullcity, with no freeway, the traffic pass costs the same as before within the noise of the machine | M | no |
| 3 | **Done (2026-12-01).** Piece shapes with ports, placement rules, a router node per piece; ramp and trumpet only. As built: the ramp is 2×1, side-on to the run on either side, and joins every road beside its low end; the trumpet is 2×2, a run ends into one side and a highway leaves the other. A piece may be placed before its freeway. Capacity, delay and allowed road classes per piece are in `BALANCE.freeway.pieces`. Ramps are two-way (the router has no one-way roads) | M | no |
| 4 | **Done (2026-12-01).** `freewayNuisance` layer, pollution, land value, PC quote. As built (`sim/freewayNuisance.ts`): one source per pair, per corner block and per piece, over the PC nuisance bands; the layer holds the strongest weight. Noise is a pollution floor of 12 × weight, land value −12 × weight on top of that; laying a unit costs `politicalCapital.nuisance.freewayPerResident` (0.03, 2× an elevated track tile) per resident × weight, through pcQuote's `{ type: 'freeway', tx, ty, shape }` (a drag: `pcQuoteMany`), charged by `BuildFreewayCommand` and refunded on undo. Pieces through the building quote (`buildingPerResident` 34: 0.03, 35: 0.06). On a 20k city the busiest 20-pair route past homes costs about 30% of the PC cap, and homes beside it lose about 25 land value (65 → 40) | S | no |
| 5 | **Done (2026-12-01), with placeholder art.** The tool: 2-wide raised drag, corners, ends, preview, tile panel, the 20k unlock (`?debug=true` skips it). Ships with ramp and trumpet. As built: a drag (Manual) or two clicks (Auto) lays a straight run or one with ONE corner; start on an open end to carry a run on. The preview shows the PC of the whole drag and tints the homes that object. A click with no drag lays a 2×2 block, or carries a run on by two pairs (owner 2026-12-01). **Not done yet:** "not joined" pins on the map (Inspect says it instead), real art and toolbar icons | M–L | **yes, first** |
| 6 | **Done (2026-12-01).** Diamond and cloverleaf (shapes, ports, the crossing-road slowdown). As built: the diamond is four separate ramp tiles at the corners where an avenue or highway passes under a freeway; it joins that road on both sides of the deck, and its signals slow the road's two tiles under the deck (`signalDelay` × the diamond's load × the road's load). The cloverleaf is a 6×6 block; the middle of each side takes the end of a freeway or a highway, so it joins up to four runs and is the only way two freeways meet. Numbers in `BALANCE.freeway.pieces` are placeholders | S–M | yes |
| 7a | **Done (2026-12-03).** Freeway entry points: the connection kind, the 2-tile mouth as a port, trips at a freeway node, status data for graphics; debug-only, no map generates one yet. As built: the mouth is the point's tile and the next one along the edge; it is joined when one freeway pair lies across both (the end of a run that comes to the edge), and the tool lines a run up with it. Export trucks, residents going out, day-trippers and tourists use the freeway's node there, at 3× a highway point (placeholders). No commuters through it yet, and no stub art. `?debug=true`: `__city.addFreewayPoint(tx, ty)` | M | no |
| 7r | **Done (2026-12-04, #648).** The piece reshape from the owner's art pick. Ramp: 1×4 alongside the run (stub, 2 climbing tiles, merge tile); joins the pair beside its merge tile and the road straight beyond its stub. Freeway end (was the trumpet): same 2×2, joins any road, one road tile per lane. Diamond: four such ramps round the crossing road, 9 pairs long. Roads draw a junction to each piece's foot. Save version 13: old ramps and diamonds are removed and their money refunded, with a notice. | S–M | yes (new shapes; old pieces removed from saves) |
| 7b | **Done (2026-12-04, #650).** New maps: one highway point (the first of today's, same place), rail points unchanged, plus freeway points by size (128: 1, 256: 2, 512: 4) that open at 20k, 40k, 80k, 120k. As built: each is on the map from day one, drawn greyed (placeholder art) with a grey outline on its two mouth tiles; only those two tiles are reserved. A locked point carries nothing even with a freeway on it. Inspect gives the owner's wording; no price estimate. Saves, the tutorial and the title city keep their points. Commuters through a freeway point: done (ENGINEER 3, 2026-12-04; 90 a point, measured through its ramp; CONNECTIONS_DESIGN.md) | S–M | **yes, changes every new city** |

**The drag tool since (2026-12-05, #666):** a drag may be straight, an L, or a jog (S or Z: two corners that turn opposite ways, the tightest two blocks back to back, a 2-tile shift). Which one follows the pointer's trail; a start beside a free end, offset sideways and drawn the same way, jogs out of that end. A fresh run's partner lane is south of an east–west lead line and east of a north–south one, where the press shows it. A ramp alongside a run turns its ground end to a road. Details in AGENT.md.

**Open from phase 1, for the owner at phase 5:** on a tile with a road under a freeway, the bulldozer takes the road first and the freeway only once the ground is empty. Engine chose this because a bulldozer dragged along a street would otherwise cut an expensive freeway. The other way round (the freeway first) is a small change.

Not in these sizes: graphics (deck, corners, pillars, four pieces with rotations), ENGINEER 3's numbers and lab bots, tutorial text, and the interchange suggestion.

**ENGINEER 3's numbers (2026-12-01, after phase 6).** Lab: on seven 20–48k cities, a freeway laid over the city's most jammed straight avenue/highway stretch (19–32 tiles between two crossings; lots on one side cleared), with a diamond at each crossing or a ramp at each end, against the city untouched, after 6 days.
- **Traffic:** in a jammed 20–30k city the arterial goes from 1.1–1.25× its capacity to about 0.5×, and its over-full tiles from 12–20 to 1–3. The freeway runs a third full. At 40k: 2.0× → 0.85×. The placeholder pieces became the new jam (diamond 160 and ramp 120 were full at 25–30k, 133–166% at 40k), so: ramp 180, diamond 260 (now 50–65% and 60% at 25–30k; at 40k a diamond 90%, a ramp 116%: a big city wants diamonds), trumpet 400 (the freeway it ends), cloverleaf 800 (two freeways). The trumpet and cloverleaf were not exercised (no city had a free run end or two freeways).
- **Diamond against four ramps (2026-12-04, after the piece reshape #648).** Four ramps fit the diamond's own footprint and, at 180 each with no signals, out-carried the 260 diamond: at a 30k suburb's crossing the diamond ran 124% full (321 trips, the new jam) where four ramps ran 58% each (420 trips). The diamond is now **720** (four ramps' worth): there it runs 44% and eases the avenue as well or better (0.85 vs 0.92 mean load), for 25k against 32k, 20 upkeep against 32 and half the PC. At a 20k suburb both carry 110 a crossing and ease the avenue alike (1.25 → 0.5); the crossing road is a little calmer with the diamond (0.90 vs 0.95). Its signals stay.
- **Where the 20k point goes (owner 2026-12-05, proposal B).** The city grows from the highway point, so a 20k point spread to another edge left the spur 133–374 pieces (556k–1.52M, 83–128 days of surplus). New maps now put the first freeway point `freeway.firstNear` (40–60) tiles from the highway point, nearest 50, the usual gap from rail points but no more than 40; then 30–90; then the old rule. On 48 maps (128/256/512, river and classic) all land 30–90 tiles away and over 90% 40–60, usually on the highway's edge. The 40k+ points still spread round the other edges. Lab (fresh maps, all suites): 0 of 11,099 numbers moved; saved cities keep their points.
- **Capacity 800 (owner 2026-12-05).** A 20k commute corridor (homes to industry, ENGINEER 3's commute lab) ran a 400 freeway 1.2–2.1× full; at 800 it runs 0.76–1.13×. The freeway end goes to 800 with it (the freeway it ends) and the cloverleaf to 1,600 (two freeways). Ramp 180 and diamond 720 stay: over a 30k suburb's arterial the freeway itself drops from 1.06 to 0.60 full, and the ramps stay the pinch (up to 1.9×) where a diamond runs about half full (390 trips at a 20k suburb's crossing). So the landing is the next thing a player upgrades, a ramp to a diamond, and the diamond (four ramps' worth, cheaper, with signals) still never loses to four ramps.
- **The owner's freeway-test city (2026-12-05).** 52.6k (golden-1 grown on), highways by the industry replaced with a freeway, two cloverleaves, about 16 ramps, 5 ends; "traffic in the industrial area got much worse". On today's numbers the freeway is not the cause: at the industry's entrances the city as built is 2.44 / 1.85 / 1.58 full, against 2.43 / 1.31 / 2.50 with no freeway, 2.29 / 2.12 / 1.81 with highways along its corridors and 2.29 / 2.26 / 1.99 with golden-1's roads put back; at 35k golden-1 was already 1.86–2.14 at the same doors. No piece is the pinch (the busiest ramp 73%, freeway 46%). It looks worse because the freeway lands everything at the industrial district's edge and every commuter and truck then squeezes through the same 3–4 avenue entrances, red beside a green freeway. And it costs: the freeway and its pieces are about 5.4k a day (the city −2.6k a day, +2.8k without them). Owner's picks: an Inspect line on a jammed tile saying where its traffic is going (ENG2), the upkeep shown in the build preview (engine), cloverleaf upkeep 90 → 45 (ENGINEER 3: the diamond's upkeep per trip; this city −2.6k → −1.9k a day). Not taken: a warning when a piece cuts a road, a hint on twin ramps. Parked: landing pieces that feed two roads.
- **The first spur, again (2026-12-05).** The step-5 spur playtest again (2026-12-05, after #664 and #665, with regional shoppers at 0.07): six medium (256) 20k cities, grown from the highway point; the 20k point opens; a straight freeway from its mouth to the nearest avenue, landed with an end piece; 10 days against the same city with the point open but unjoined. Spur 10–60 pairs, 64k–264k: 4.6–30.5 days of surplus (was 83–128). Two are in the 10–20 day band, two cheaper, two dearer (26–31 days, in cities making only 7–8k a day). Opening it: the point brings 58–154 shoppers a tick (29–77 without regional shoppers), 45 residents out, up to 30 export trucks, and 0–20 commuters (none in 3 of 6). Money: +1.0–1.6k a day where industry reaches the point (the trucks), about even in one, and −500 to −640 a day in the two with no trucks (upkeep about 10 a pair a day). The freeway runs a fifth to a third full; the landing avenue jams (mean 0.8–1.9, worst 1.3–2.8), the next puzzle. Population flat over 10 days. A reward where trucks reach it; not yet where they don't, because shoppers pay nothing and commuters are few (few empty jobs, and they skip a jammed landing).
- **Money:** 2,000 a tile to build (was 600) and 0.4 upkeep (was 1). A first spur (a trumpet, 12 pairs and a diamond, about 93,000) is 11–16 days of a 20k city's surplus and a quarter of its bank. A ring round a 25–40k city (1.4–1.8M) is 110–150 days, 8–10 real minutes at 1×, its upkeep 22–33% of the surplus; at 20k it is 160–245 days with upkeep at a third to a half. Piece prices and upkeep unchanged.
- **PC:** a 24–26 pair run past dense housing costs 43–48% of the PC cap; a 20-pair run about a third. The freeway command charges per pair, so the 50% per-action cap never applies to a drag (reported to the PM, not changed). Piece PC rates unchanged.

Compared with the surface estimate: the junction, pooling, taper, crossing and audit work is gone, but the level and the pieces replace it. The total is a little larger and the risk is lower, because each phase is close to something rail already does.

### Owner's answers (2026-11-29)
1. **Freeway over elevated rail: refused.** The owner likes it as a mechanic ("freeways blocking elevated rail sounds like a fun game mechanic"): rail goes under at ground level, as a subway, or around. Ground rail may still pass under a freeway. This overrides engine's recommendation, so graphics needs no second height.
2. **Right angles only** in v1.
3. **Outside connections on new maps** (owner's A′ of 2026-11-29, revised 2026-11-30): one highway point from day one, as today; every later road connection is a freeway point, revealed from 20k. Old saves keep their connections. Rail points are unchanged. Phase 7 is still required for the later points.
4. **Freeway to freeway (cloverleaf) is in v1.**

### Questions for the owner
1. **Freeway over elevated rail on one tile:** allow a straight right-angle crossing with the freeway drawn higher (graphics needs a second height), or refuse it in v1? Engine recommends allowing it; otherwise an elevated line would wall off a freeway.
2. **Diagonals:** is right-angle-only acceptable for v1?
3. **Edge mouth:** is a trumpet to an existing highway connection enough for v1?
4. **Freeway to freeway in v1:** it costs only the cloverleaf piece (phase 6). Without it, two freeways cannot meet.
