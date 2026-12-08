# Landscaping — Design

*Status: owner decisions in (2026-11-17). Engine and graphics to check feasibility and phase it.*

A landscaping tool for planting trees of a chosen species and for adding and removing water. Beaches follow the water automatically.

## What exists today
- `world.layers.terrain`: grass, water, sand. Sand is placed on land beside water when the map is generated.
- `world.layers.vegetation`: 0 = none, 1–6 = tree species, with clay art for each.
- `openWater`: a cached map of water that reaches the map edge (used by the seaport).
- **The bulldozer clears trees** (owner, 2026-11-17, #239; before that it left them).

## Owner decisions

### Trees
- **The brush:** pick a species, pick a brush size, paint. No separate eraser: the owner dropped it, and the bulldozer clears trees instead (#239).
- **Trees affect gameplay** (all three):
  - a small land-value boost nearby;
  - absorbing a little pollution (trees already speed up pollution decay today, `pollution.vegDecayMult`; the owner's decision is to leave that as it is for planted trees, and the lab tunes it in phase 4);
  - a nudge toward the green vibe.
- **The aim:** tree belts become a reason to buffer industry from homes. See TODO DESIGN f (industry crime).
- **Cost:** money per tree (number from the lab).

### Beaches
- **Automatic and looks only.** Sand sits on shore tiles with nothing built on them and updates whenever water changes. No gameplay effect for now.
- **Art:** uses the art as it is built today. The deferred clay terrain pass (rounded shorelines) is not part of this.

### Water
- **Add or remove water tile by tile.** Costs money only for now; a PC cost may come later from balancing (deferred).
- **Existing things:**
  - adding water over buildings or zones bulldozes them, with the normal displacement PC cost;
  - **roads block water**: you must bulldoze a road before you can flood its tile;
  - trees on a flooded tile are removed;
  - **docks and bridges block removing water** (owner): a water tile under a road or under any building (a seaport's docks) cannot be filled in until that is bulldozed, the same as roads block adding water. So a port can be cut off, but never left with docks on dry land.
- **Seaport:** if editing cuts its water off from the map edge, the port stops trading, **but upkeep continues**. Reconnecting it (e.g. digging a canal) restores trade.
- **Water pumps** must still touch water. A pump whose water is removed stops working.
- **Limits:** none beyond the above (PM default; the owner may add some). Editing at the map edge is allowed, since that's how a port can be cut off or reconnected.

## For the engine (suggestions)
- Commands with undo, as for zoning: `PlantTreesCommand`, `ClearTreesCommand`, `EditWaterCommand`.
- After a water edit:
  - recompute `openWater` and the sand around the edit;
  - refresh ship routes, the port's "cut off" state and the pump checks;
  - redraw the affected chunks.
- Tree effects:
  - extend the land-value and pollution systems;
  - green vibe through `VibeSystem`;
  - all numbers start at 0 for ENGINEER 3's lab, as for PC.
- Save format: terrain and vegetation are already saved. Check that nothing else needs adding.
- Keep the golden test unchanged while the numbers are 0.

## For graphics (suggestions)
- **A "Landscape" toolbar family** with a fly-out:
  - trees, with a species picker and brush sizes;
  - add water;
  - remove water.
- **Placement preview:**
  - the price;
  - red for blocked tiles (roads), with the message "bulldoze the road first";
  - a warning when a port would be cut off, or a pump left dry;
  - the PC cost when buildings would be flooded.
- **Mocks with a feedback form first,** like earlier rounds.

## Phasing
1. Tree brush, with the bulldozer clearing trees (done: #234, #239).
2. Beaches follow water (comes with phase 3).
3. Water editing with all its rules.
4. Tree effects, with numbers from the lab.

## Open questions
- Tree price, and how strong each effect is (lab).
- Water price per tile (lab). Possibly a PC cost later.

## Shipped numbers (landscape suite, owner 2026-11-19)
The owner approved the eight targets and the starting numbers below. The `landscape` lab suite (`src/balance/landscape.ts`) tuned them as follows:

| Number | Start | Shipped | Why it moved |
|---|---|---|---|
| `landValue.treeBonus` / `treeBonusMax` | 2 / 16 | **3 / 16** | Land value eases toward its target in whole steps and stops short, so a +2 gain mostly rounded away and one tree took 160–340 days to pay. At 3 it takes 97–130. |
| `costs.tree` / `treeClear` | 200 / 5 | **200 / 5** | |
| `costs.water` | 750 | **750** | |
| `character.nudges.green.treePlanted` / `treeCleared` | 0.1 / −0.1 | **0.05 / −0.05** | Every nudge moves its tile at least 1 step, and a park's 5 points are capped at 60 steps. At 0.1 (3 steps a tree), 50 trees were 2.5 parks; at 0.05 (1 step) they are 0.83. |
| `pollution.vegDecayMult` | 0.95 | **0.98** | At 0.95 a 3-tile belt cut the pollution behind it by 59%; at 0.98, by 26.5%. |

**Grades** (saved cities; testcity1 runs at a loss over 10 days, so the surplus-based checks are n/a there):

| Target | gen-s1 | gen-suburban | testcity1 |
|---|---|---|---|
| land.treeHome (+12–20) | +13 | +13 | +13 |
| land.treePayback (60–180 days then; 30–180 since 2026-12-07) | 97 | 112 | 130 |
| land.treeShock (≤ 3%) | +0.3% | +0.6% | +0.8% |
| land.treeSpam (gain ≤ 10%) | 0.8% | 1.0% | 2.4% |
| vibe.treeGreen (0.75–1.25 parks) | 0.83 | 0.83 | 0.83 |
| water.canal (1–5 days) | 2.5 | 1.7 | n/a |
| water.reclaim (25–100%) | 42% | 29% | n/a |
| land.treeBuffer (15–35%, made-up map) | 26.5% | | |

**land.treePayback re-measured (ENGINEER 3, 2026-12-07).** The probe used to ease land value and round it, so a home could rest anywhere within about ±2 of its target, and whether a tree's +3 showed depended on where it rested. On testcity1, 11 of the 16 homes in reach did not move: 130 days. Once the road hierarchy shipped (#713) they rested on the other side of their targets: 39 days.

The probe now settles both sides exactly on the targets (`settleLandValue`, smoothing 1). That changes the lab only, not the game. The best tile repays its 200 in:
- 31–37 days where it reaches 10–16 level-3 homes (fullcity, testcity1, golden-1, gen-s1 12.5k / 15k);
- 61–88 days where it reaches 5–8 (gen-suburban 15k, gen-s1 10k, smallercity).

These are the same with the hierarchy off or on. So the 130 above was a lucky reading, and dense cities failed the 60–180 target honestly.

**Target widened to 30–180 days (owner, 2026-12-07):** a well-placed tree repaying in about a month is fine. Trees stay at 200. Every saved city now passes (31–88 days).

**land.treeSpam's price half is dropped (owner, 2026-11-19).** Mature cities have few free tiles near homes (60–345), so carpeting them costs about 2 days of surplus at 200 a tree, against a target of 30 days. A price that passed (about 3,000 a tree) would break land.treePayback. The gain is 1–2.4%, far under its 10% cap. The target is now gain ≤ 10% only, so all 8 pass.

## Proposed lab targets and numbers (ENGINEER 3, 2026-11-19; approved by the owner the same day)
The proposal as approved. The shipped numbers are in the section above.

**Measured first, on the three saves:**
- Wild trees within 2 tiles of a home are rare: 5% of homes on gen-s1, 16% on gen-suburban, 21% on testcity1. Where there are any, it's usually 1 or 2.
- So turning the tree bonus on is a small shock: city income +0.1–0.3% at `treeBonus` 1, +0.2–0.7% at 2, and +0.5–1.5% at 4.

### Targets
| Id | Metric | Target | Why |
|---|---|---|---|
| land.treeHome | Land value gained by a home with 8 trees within 2 tiles | +12–20 (about half the service bonus of 35) | A tree belt is worth having, but it isn't a service. |
| land.treePayback | Days for a tree planted between two rows of level-3 homes to repay its price in extra home tax | 30–180 (60–180 until 2026-12-07) | Trees beside homes pay off; trees in the wild never do (decoration). A well-placed tree repaying in about a month is fine (owner, 2026-12-07). |
| land.treeShock | Change in a mature save's income when the bonus is switched on (wild trees count too) | ≤ 3% | No windfall for maps that happen to be wooded. |
| land.treeSpam | Carpeting every free tile within 2 of homes on a mature save: income gain, and the price in days of surplus | gain ≤ 10%; price ≥ 30 days | No money printer. |
| land.treeBuffer | Pollution at the nearest homes behind a 3-tile tree belt from industry, against bare land | 15–35% lower | The owner's aim: tree belts buffer industry from homes. Tunes `pollution.vegDecayMult` (now 0.95). |
| vibe.treeGreen | Green nudge from 50 trees planted in a neighbourhood, against one park (`parkBuilt` 5) | 0.75–1.25 parks; clearing them takes it back | Trees are a small, steady green push. |
| water.canal | A 20-tile canal: days of a 10k city's surplus | 1–5 days | Reconnecting a cut-off port is worth doing. |
| water.reclaim | Filling a 10×10 block of water: share of a 10k city's 30-day surplus | 25–100% | Reclaiming land is a project, not a whim. |

### Starting numbers to tune from
These are worked out by hand from the formulas; the suite would confirm them.
- **`landValue.treeBonus` 2**, `treeRadius` 2, **`treeBonusMax` 16**: 8 trees max out at +16 land value, which is about +9% home tax at today's typical home land value of about 65.
- **`costs.tree` 200.** One tree between two rows of level-3 homes reaches about 12 of them. At +2 land value each (home tax × 0.75 × 2/128) that's about 2.2 a day, so it pays back in about 90 days; well-educated homes pay up to 1.5× that, so about 60. A belt of 30 trees costs 6,000: a day of a 10k city's surplus, or 30% of a new town's starting 20,000.
- **`costs.treeClear` 5**, the same as `bulldoze`. The bulldozer clears trees; clearing shouldn't be free, but shouldn't hurt either.
- **`character.nudges.green.treePlanted` 0.1, `treeCleared` −0.1**: 50 trees = one park.
- **`costs.water` 750 a tile** (a bridge is 30 a tile).
  - A 20-tile canal costs 15,000, which is 1.8–2.5 days of a 10k city's surplus (6–8.5k a day).
  - A 10×10 fill costs 75,000, which is 29–42% of its 30-day surplus.
- **`pollution.vegDecayMult`**: leave at 0.95 until land.treeBuffer is measured.

Water stays money-only (no PC), as decided. A PC cost can come later if play shows players flooding neighbourhoods casually.

## Waterfront land value (owner 2026-12-06; shipped 2026-12-07)

**In the base game since 2026-12-07** (owner, after playing the `?debug=true` prototype), together with the road hierarchy (ROAD_HIERARCHY.md) and students in traffic; `BALANCE.waterfront.enabled` (on) switches it off for the lab. Code: `src/sim/waterfront.ts`, read by `LandValueSystem`. Inspect: "Waterfront: +10 land value" under the land value line; `?debug=true` adds the distance to the water.

- **Who:** homes and shops. Industry gets nothing.
- **How far:** by Chebyshev distance to the nearest water tile, so a diagonal counts as beside it. The bonus is +16 at 1 tile, +10 at 2 and +4 at 3 (`bonus`). Only the nearest water counts, so a second canal adds nothing.
- **A view:** right on the water, each water tile beside a lot counts as half a developed neighbour (`view` × `landValue.neighborBonus`), at most 3 of them. Without this the shore row scored *below* the row behind it, because water doesn't count as a neighbour.
- **Which water:** a 4-connected body of at least `minBody` (12) tiles. A smaller body gives size / `fullBody` (60) of the bonus. The sea, rivers, big lakes and canals joined to them give all of it; a dug 12-tile pond gives a fifth. Compact ponds have the most shore for their price, so they were the money printer.

**Lab (2026-12-06):**
- **Test town:** planned grid, 120 days, with a free river along one edge and two canals dug from it into the homes (82 tiles, $61,500).
  - With the road hierarchy: +221 a day, so the canal repays in **~280 days (0.8 of a game year, about 19 real minutes at 1×)**.
  - Without the hierarchy: ~480 days.
  - A standalone 39-tile canal (65% of the bonus): ~440 days.
  - These are young towns (homes at level 1.3). A mature city earns more tax per lot, so a canal there repays sooner. But the canal also takes lots that would otherwise be homes.
- **Shoreline homes (with the hierarchy):** canal front 139 and the row behind 136, 95% Good; inland homes 116, 75% Good. Prime (160) needs a park beside the water as well.
- **Existing cities, 60 days:**
  - golden-1 income +0.01% alone, the same with the hierarchy.
  - fullcity +0.07%.
  - 47 of golden-1's 55 homes near water sit by ponds under 12 tiles, which count for nothing.
