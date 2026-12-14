# Perf triage: the Gemini suggestions against current main

ENGINEER 3, 2026-12-08, for the PM and the owner. Measurement and reading only: nothing is changed here.

For battery (CPU of a city left at 1×, `npm run battery`) see [BATTERY.md](BATTERY.md).

**Setup:**
- **Source:** the owner's second-opinion list from a Gemini session. It read the old `vibecheck` branch (6170f9d, ~1,500 commits behind), so much of it is stale.
- **Code:** current main (f2a2088, with the waterfront fix #723).
- **Cities:** the scale lab's Large-map cities at 100k and 1M ([SCALE_LAB.md](SCALE_LAB.md)), on the same machine as there.
- **Sim:** Node, 20 game days after a warm-up, every system timed, plus a CPU profile at 1M.
- **Frames:** `npm run bench` (headless Chrome, software canvas, 1600×900), with each render phase timed in a scratch copy.

## Correction: sim numbers, bundled

Added later the same day, in the S2 PR.

**The sim timings in this note are too high.** They were taken in Node through Vite's SSR loader, which turns every imported name (constants like `ZONE_I`, helpers like `levelWeight`) into a getter read on each use. The shipped build inlines them. The same pollution update on the 1M city takes 16 ms through the loader and 4 ms bundled with rolldown (Vite 8's bundler); `levelWeight` is 18 ns a call against 1 ns. **The drawing numbers are not affected:** they came from the built bundle in Chrome.

Bundled, 20 game days after a warm-up (ms a tick, average):

| | 100k | 1M |
|---|---|---|
| Whole tick | 11 | 108 (p95 306) |
| Transit (traffic) | 4.6 | 62 |
| ZoneGrowth | 0.4 | 10 |
| LandValue | 0.6 | 4.3 |
| Economy | 0.5 | 4.0 |
| Pollution | 0.5 | 3.5 |
| Service | 0.4 | 3.2 |
| Vibe | 1.7 | 2.8 |
| Power + Water + Sewage | 0.86 | 6.5 |

**What this changes in the verdicts:**
- **S2 (utility coverage keyed): done.** Power + water + sewage go from 6.5 to 2.4 ms a tick at 1M and from 0.86 to 0.31 ms at 100k. Golden unchanged. Not the ~13 ms estimated below.
- **Pollution passes fused: dropped.** Done and tested (identical result), but bundled it measured *slower* than main: 3.6–4.4 ms against 3.0–3.4 ms at 1M. The extra passes were never the cost.
- **City index on change:** taken by Engine (#727).
- **Traffic** is still the cost that matters at 1M, now ~57% of a tick instead of ~40%.


Wins are per tick for the sim and per frame for drawing. Est. = estimated from the code and the measured cost; everything else is measured.

| Item | Verdict | 100k | 1M | Notes |
|---|---|---|---|---|
| **R1** buildings into cached chunk canvases | **Still applies: the big one** | still frame 33–46 → ~10 ms (est.) | same | See "Drawing" below. Graphics-owned (`render/*`). |
| R2 dirty only on real change | Already fixed | — | — | A dirty chunk is only *checked* (`chunkSignature`, 9–14 µs a chunk) and redrawn only if its picture changed (ChunkCache.ts). Power, water, sewage and service mark only changed tiles (layerDirty.ts). |
| R2 merge `paintChunk`'s two loops | Not worth it | <1 ms on a repaint (est.) | same | Chunk repaints are a small part of the frame after a tick (below). |
| R2 integer palette keys + LRU | Still applies, small | 0–4 ms on a repaint (est.) | same | Cities use 900–1,100 colour buckets against a 500-entry cache that clears when full, so it thrashes on wide repaints. A miss costs 8 µs. A bigger cache (2,048) with integer keys is a few lines. |
| R2 skip sprite lookup for empty tiles | Already fixed | — | — | Empty tiles are skipped; `SpriteRegistry.findBest` no longer exists. |
| R2 no `toFixed` string keys | Already fixed | — | — | The colour tables are built once. Only the crime/fire overlay tint builds a string per tile, and only while that overlay is on. |
| R3 synchronous `rescale()` every wheel step | Already fixed | — | — | Sprites are drawn stretched while the zoom moves and re-baked 32 a frame once it holds still (RebakeBudget.ts). Trees and roads are budgeted the same way, big lots 6 a frame. |
| R3 first-sight `prepareLot` / `bakeDressing` unbudgeted | Applies, minor | first-sight hitches only | same | Baked once per sprite × variant for the whole session, not per tile, so it only hitches the first time a design comes into view. |
| R4 TileInfoPanel `innerHTML` at 60 fps | Already fixed | — | — | Rebuilt only when the tile, tick or edits change, and written only if the HTML differs (~3 ms at 1M, at most once a tick). |
| R4 coverage BFS at 60 fps while hovering | Already fixed | — | — | `cachedCoveragePreview` (main.ts) is cached per tile; one walk is 0.05 ms. |
| R4 HUD writes every frame | Already fixed, mostly | <0.1 ms (est.) | same | Text goes through `setHud` (skips unchanged). Left over: `pcBar.style.width` and `background`, and `statMoneyTrend.title`, are set every frame to the same value. A tidy-up, not a win. |
| R5 full-canvas clear in physical pixels | Not worth it | ~0 | ~0 | One fill, clipped to the canvas. |
| R5 overlay colour LUTs | Small | ~1 ms with an overlay on (est.) | same | Only the crime/fire tint, only with that overlay on. |
| **S1** coverage only on road/building change | Already fixed | — | — | ServiceSystem walks again only when a fingerprint of roads, buildings and ranges changes, on typed arrays. Left: the fingerprint itself plus copying 5 layers every tick is ~5 ms at 1M (0.7 ms at 100k). |
| **S2** utility coverage behind a dirty flag | **Still applies** | ~1.5 ms | **~13 ms** | Power, water and sewage already spread from the road list, but redo it every tick: ~5 ms each at 1M (0.6 ms at 100k). Keyed like ServiceSystem (roads, buildings, terrain under water plants), only supply and demand would run each tick. |
| S3 land value: scatter, not 5×5 gathers | Already fixed | — | — | Congestion is already scattered from the road list over the occupied area. Land value is 2.5 ms a tick at 100k and 11.5 ms at 1M (one pass every 4 ticks: 10 and 46 ms). |
| S4 transit: no per-tile arrays or closures | **Overlaps Engine** | — | — | Traffic is 7.6 ms at 100k and **92 ms at 1M** (worst 317). It is the biggest cost, but Engine's scheduler work is slicing it now. Hands off. |
| S5 Politics 4 scans | Already fixed | — | — | One shared census pass (`takeCensus`). 2.6 ms at 1M. |
| S5 Crime/Healthcare second scan | Applies, small | ~0.1 ms (est.) | ~1 ms (est.) | The alert pass runs every tick except while an alert is cooling down, but only over the zoned list. Folding it into the first loop is a small win. |
| S5 Pollution 5 passes → 2 | **Still applies** | ~1 ms (est.) | **~5–8 ms (est.)** | 4 passes over the occupied area every tick, 17 ms at 1M. Fusing snapshot + decay/sources + spread + apply, and marking chunks dirty per chunk instead of per tile, is local to PollutionSystem.ts. |
| S5 Vibe `_updateGlobalAxes` every tick | Not worth it | <0.5 ms | <0.5 ms | The live-rect version is cheap. The vibe cost is the 100–139 ms pass every 4 ticks, which **overlaps Engine's vibe time-slicing**: hands off. |
| S5 Education writes 0 unconditionally | Not worth it | <0.1 ms | <0.5 ms | Part of one loop that runs anyway. |
| S5 Abandonment/ZoneGrowth neighbour arrays | Not worth it | ~0 | ~0 | Abandonment uses a constant already. ZoneGrowth's literal doesn't show: GC is 0.5% of a 1M profile. |
| NetworkSystem closure per BFS node | Not worth it | — | — | Runs only when a road changes: 5 ms (100k), 10 ms (1M) per road edit. No closure would save perhaps a third of that. |
| CharacterPalette `clear()` at 500 | See R2 palette | | | |
| VibeSystem `markAllDirty` (228/287) | Partly applies, **overlaps Engine** | see below | see below | It makes every visible chunk re-check its signature after each vibe pass (cheap). Its real cost is repainting the chunks whose colour buckets moved. |

## Drawing: where a frame goes (R1/R3/R4 side by side)

Phase times averaged over 60 frames (ms). "Lots" is the per-tile pass: trees, building sprites, tints, cars, then smoke and fire.

| City, zoom | Still frame median | Chunk layer (check + copy) | Lots (of which tile loop) | Everything else |
|---|---|---|---|---|
| 100k, 0.5 | 34 | 0.3 | 34.8 (33.1) | ~1 |
| 100k, 1 | 46 | 0.1 | 32.6 (23.8) | ~1 |
| 100k, 2.5 | 10 | 0 | 4.2 (3.7) | ~0.5 |
| 1M, 0.5 | 36 | 0.2 | 33.4 (32.7) | ~1 |
| 1M, 1 | 49 | 0.1 | 45.2 (34.8) | ~1 |
| 1M, 2.5 | 9 | 0 | 3.5 (3.0) | ~0.5 |

**Findings:**
- **Standing still, the lots pass is ~95% of the frame.** The cached chunk layer is already nearly free, and so are badges, rail and freeway. This is what R1 targets.
- **Zoomed out, a frame costs the same at 100k and 1M:** the cost follows what is on screen.
- **R1's likely gain:** move the static sprites (buildings and trees, at zoom ≤ ~1.5) into the chunk canvases and draw only what moves per frame (cars, smoke, fire, hover-hidden towers, the in-front redraw over trains). Still frames at zoom 0.5–1 would go from 33–49 ms to roughly 5–12 ms. The ~10 ms "lots minus tile loop" at zoom 1 (effects and cars) stays.
- **R1's risks** (why it's graphics' call):
  - sprites overhang their tile, so a chunk needs padding or neighbour sprites;
  - the hover fade on towers and the low-buildings view;
  - a sprite change (a level up, no power) must change the chunk signature;
  - a chunk repaint gets dearer, so repaints need the same per-frame budget as resizes.
- **Panning** (33–50 ms) is the still-frame cost plus first draws, so R1 helps it equally.
- **While zooming** (45–108 ms median, 2–5× a still frame): the cause is *not* R3's synchronous rescale, which is budgeted already. It's every visible sprite drawn stretched with smoothing on. R1 would also cover this: one scaled chunk copy instead of hundreds of scaled sprites.

**The frame right after a tick** (the tick itself not counted):

| City, zoom | Median / p95 / worst | Chunk check + repaint | Chunk copy | Lots |
|---|---|---|---|---|
| 100k, 1 | 47 / 152 / 178 | 9.0 | 11.8 | 32.5 |
| 1M, 0.5 | 43 / 185 / 225 | 13.6 | 8.7 | 39.4 |
| 1M, 1 | 50 / 159 / 178 | 9.0 | 12.2 | 33.1 |

- On average a tick adds ~20 ms of chunk work to the next frame: re-checking, then repainting and re-uploading the chunks whose picture changed.
- The p95 spikes (150–225 ms) land on the vibe-pass ticks. Vibe colours drift, so whole screenfuls of chunks change bucket at once.
- **Cheap fixes**, both touching vibe (**Engine's area**):
  - give content repaints a per-frame budget like resizes (graphics, ChunkCache.ts);
  - or let colour drift repaint over several frames.

## Not on the list, found while measuring

- **The city index is rebuilt every tick:** 1 ms at 100k, 7.5 ms at 1M (`World.pinIndex` → `WorldIndex.rebuild`, 2.2% of the 1M profile).
  - SCALE_LAB's per-system timing booked this under NetworkSystem, the first system. Its "NetworkSystem 7.8 ms" was really the index.
  - Rebuilding only when `grid.edits` changed since the last build would save most of it on quiet ticks. It's in the tick loop, so it **may overlap Engine's scheduler**.
- **Every tick at 1M** (each well under 3 ms at 100k): Economy 19 ms, Fire 12 ms, Crime 10 ms, Healthcare 5 ms, Education 6 ms. Running them less often (every 2–4 ticks with scaled rates) is a balance change and is the scheduler's job, so it's flagged for Engine, not proposed here.

## Recommended order (for the PM and the owner)

| # | Item | Owner | Win | Size |
|---|---|---|---|---|
| 1 | **R1** static sprites into chunks | Graphics | 25–40 ms every frame at zoom ≤ 1, any city size; also zooming | M–L |
| 2 | **S2** utility coverage keyed | Me | **Done:** 4 ms a tick at 1M bundled (6.5 → 2.4) | S |
| 3 | **Pollution** passes fused | Me | **Dropped:** slower bundled (see the correction) | S |
| 4 | **Index** rebuilt only on change | Engine (#727) | ~7 ms a tick at 1M (unbundled figure) | S |
| 5 | **Chunk repaint budget / vibe drift** spread | Graphics + Engine | the 150–225 ms frame spikes after vibe ticks | S–M |
| 6 | **Palette cache** to 2,048, integer keys | Graphics | up to a few ms on repaints | XS |

Items 2–4 were estimated at ~25–28 ms off a 1M tick, in unbundled numbers; see the correction above for what they really are.

Files (scratch): `perf/triBench.ts`, `perf/palProbe.ts`, `perf/netWho.ts`, `perf/instr.py` (phase timers), results `perf/tri-sys.jsonl`, `perf/triframes-*.json`, profile `perf/prof1m/`.
