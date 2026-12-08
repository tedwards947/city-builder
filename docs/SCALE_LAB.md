# Scale lab: a full Large map, and the pace to get there

ENGINEER 3, 2026-12-08, for the owner's late-game rethink (a growth ladder to 1M). This is measurement only: nothing is tuned or changed here.

- **Machine:** AMD Ryzen 9 5900HX laptop (Zen 3), Node and headless Chrome.
- **Cities:** Large map (512×512) built with `npm run gen-city -- --size 512 --style grid` at 101k, 267k, 506k and 1.003M residents, plus golden-1 (35k, the owner's).
- **Scaling to a MacBook Air:**
  - an Apple M1/M2/M3 Air runs single-threaded JavaScript at about this machine's speed, so take the numbers as they are (×0.8–1.3);
  - an older Intel Air is about ×2–3 slower;
  - drawing on a Mac uses the GPU, so the frame numbers here (software rendering) are pessimistic.

> **Correction (2026-12-08, later):** the Node sim timings below were taken through Vite's SSR loader, which reads every imported constant and helper through a getter on each use. The shipped build inlines them, so the hot loops here run **about 2–4× slower than in the game**. Bundled the way the game ships (rolldown), a 1M tick is ~108 ms (not ~235): traffic 62 ms, zone growth 10, land value 4.3, economy 4.0, pollution 3.5, services 3.2, vibe 2.8, fire 2.3, power/water/sewage ~2.2 each. At 100k it is ~11 ms. The ranking is about the same, traffic first by far. The frame times (Chrome, built bundle) were not affected. Details in [PERF_TRIAGE.md](PERF_TRIAGE.md#correction-sim-numbers-bundled).

## 1. Can the game run a full Large map?

**Short answer: not today.** One bug makes 250k+ unplayable: waterfront land value rescans the whole map for every tile near water. That shipped to everyone with #713.

With that fixed, a full map runs at 1× but stutters badly, because the simulation runs on the main thread in big chunks. Traffic is then the cost that grows worst.

### The time budget

- A tick runs every 500 ms at 1× (250 ms at 2×, 167 ms at 3×), on the main thread, inside a frame.
- A tick longer than ~16 ms is a dropped frame; a 300 ms tick is a visible freeze.
- The average decides whether a speed can keep up at all. The worst ticks decide whether it feels smooth.

### Sim tick, as shipped (Node, 10 game days after a warm-up; ms)

| City | Average | Median | p95 | Worst | Top systems: average / worst |
|---|---|---|---|---|---|
| golden-1 35k | 22 | 10 | 59 | 169 | land value 8 / 41, traffic 2.7 / 18, vibe 1.8 / 100 |
| 101k | 59 | 25 | 202 | 301 | land value 38 / 165, traffic 7 / 22 |
| 267k | 546 | 114 | 2,065 | 2,406 | **land value 454 / 2,281**, traffic 36 / 141 |
| 506k | 348 | 125 | 1,232 | 1,654 | **land value 245 / 1,227**, traffic 42 / 183 |
| 1.0M | 665 | 264 | 2,218 | 3,063 | **land value 452 / 2,253**, traffic 88 / 327 |

From about 250k the average tick is longer than 1×'s 500 ms, so the game can't keep up even at 1×, and every land value pass (every 4 ticks) freezes the screen for 1–2 seconds.

### The cause: waterfront

One land value pass, with the features on and off (ms):

| City | Neither | Hierarchy only | Waterfront only | Both (shipped) | Both, waterfront fixed |
|---|---|---|---|---|---|
| golden-1 35k | 4 | 10 | 37 | 44 | 13 |
| 267k | 26 | 48 | 1,555 | 1,588 | 63 |
| 1.0M | 49 | 87 | 1,799 | 1,907 | 92 |

- **What's wrong:** `waterfrontLandValue` (src/sim/waterfront.ts) calls `waterShare(world)` for every home or shop near water. Each call rebuilds its cache key by scanning all 262,144 tiles, so one pass does (homes near water) × (the whole map).
- **The fix:** one line. Read the share from the layers just built, or pass `share` in beside `dist` from `LandValueSystem`.
- **Who it affects:** today's players too. golden-1 pays +30 ms per pass, and a 100k Large city pays +36 ms on average with a worst of 165 ms.

### Sim tick with the waterfront fix (measured on a patched scratch copy; ms)

| City | Average | Median | p95 | Worst | Top systems: average / worst |
|---|---|---|---|---|---|
| golden-1 35k | 16 | 11 | 36 | 133 | traffic 2.9 / 24, pollution 2.3 / 4, land value 1.7 / 8, vibe 1.7 / **88** |
| 101k | 23 | 25 | 50 | 147 | traffic 7 / 20, vibe 2 / **101** |
| 267k | 99 | 117 | 228 | 328 | **traffic 37 / 101**, pollution 9.5, economy 6.5, land value 6.3 / 42, zone growth 4.9 / 42 |
| 506k | 108 | 127 | 236 | 405 | **traffic 41 / 146**, economy 8.5, pollution 8.4, land value 5.9 |
| 1.0M | 227 | 258 | 640 | 914 | **traffic 89 / 428**, economy 18, pollution 15, zone growth 14 / **135**, requests 9.6 / **293** |

**In play terms, once the fix is in:**
- **Up to ~100k:** fine at every speed. A periodic hitch of ~0.1 s comes from the vibe pass (worst 90–100 ms at every size).
- **250–500k:** 1× and 2× keep up (about 100–110 ms of each 250–500 ms). 3× is close to its limit. Every tick is a ~6–7-frame hitch, about one every quarter-second at 2×.
- **1M:** 1× keeps up (45% of the time); 2× barely (90%); 3× runs slower than asked. Ticks are 0.25 s on average and up to 0.9 s: the map stutters constantly.

### Frame time while panning

`npm run bench` draws a 1600×900 view in headless Chrome (software rendering). Times are in ms; 60 fps needs 16.7.

| City | Zoom 0.5, panning median / p95 | Zoom 1 | Zoom 2.5 | Frame right after a tick, zoom 1 (median / worst) |
|---|---|---|---|---|
| golden-1 35k | 45 / 78 | 21 / 39 | 8 / 34 | 19 / 38 |
| 101k | 31 / 46 | 33 / 64 | 9 / 12 | 46 / 156 |
| 267k | 36 / 55 | 46 / 82 | 11 / 25 | 42 / 148 |
| 506k | 38 / 60 | 47 / 82 | 10 / 23 | 43 / 168 |
| 1.0M | 40 / 61 | 48 / 79 | 12 / 38 | 57 / 176 |

**Reading the frame numbers:**
- **Drawing levels off past ~100k.** A screenful of city costs the same however big the city is; the cost is how much is on screen, not population.
- **Zoomed in (2.5) stays near 60 fps.** At zoom 1 and out, drawing alone is 30–50 ms here.
- **A Mac will do better.** Its GPU-backed canvas should be clearly faster, but I can't measure that here.
- **In the live game** (production build, 1440×900, at 1×), panning ran:
  - 60 fps median on golden-1 and 267k;
  - 30 fps median on 1M, with freezes of 0.5–1.1 s whenever a tick landed (before the fix).

### Memory, saving, loading

| City | Load from file (in the game) | Of which: decode / build / first traffic | Save file | Autosave: serialize / IndexedDB copy | Export to file |
|---|---|---|---|---|---|
| golden-1 35k | 1.0 s | 45 / 45 / 460 ms | 0.4 MB | 1 / 2 ms (live game: ~40 ms) | 18 ms |
| 267k | 2.2 s | 18 / 170 / 1,880 ms | 1.4 MB | 2 / 9 ms (live: ~36 ms) | 78 ms |
| 1.0M | 4.0 s | 26 / 260 / 3,770 ms | 2.7 MB | 1 / 5 ms (live: ~37 ms) | 81 ms |

- **Saving is not a problem at any size.** Files are a few MB, and an autosave costs ~40 ms on the main thread.
- **Loading** is dominated by the first traffic pass (`startGame` settles traffic once): about 4 s for 1M. That's acceptable behind a loading message, but it freezes the page as it stands.
- **Memory is about 0.7 GB on any Large map, whatever its population.**
  - The map layers are only 9 MB.
  - The traffic data is ~670 MB of typed arrays: about 20 trip types × 6 per-tile arrays (dist, parent, order, doorCap, doorLoad, volume) × 5 MB.
  - Even an empty Large map holds ~470 MB.
  - Chrome's JS-heap figure leaves these out (it reports 20–40 MB), but the tab holds them.
  - On a MacBook Air that's fine. On an iPad or phone, Safari's per-tab limit (often ~1–1.5 GB) is close.

### What grows worst, and the cheapest fixes (not implemented)

1. **Waterfront's per-tile rescan.** A one-line fix: read `share` once per pass. It takes 250k+ from unplayable to playable and also saves today's players 30+ ms per pass. **Recommend doing it now:** it is a bug in shipped code (mine, from the prototype).
2. **Traffic** (TransitSystem: 89 ms average, 428 ms worst at 1M; it grows about linearly with roads and trips). Cheapest fixes, in order:
   - **Spread a pass over several frames.** Each trip type is worked out on its own, so the pass could be time-sliced one or a few types per frame, keeping each frame under ~8 ms (not yet checked how the types depend on each other).
   - **Skip settled markets more often.** The input hash already allows it; widen what counts as unchanged, e.g. ignore trip changes under 1–2%.
   - **Coarser fields for the far markets.** Visitors, university and commuters could route on a half-resolution graph.
   - Moving the pass to a worker is the real fix, but not cheap.
3. **Spikes**, each worth a look before 1M:
   - **Vibe:** 90–100 ms at every size, a periodic whole-map pass. Spread it over ticks.
   - **Requests:** 293 ms at 1M.
   - **Zone growth:** 135 ms at 1M.
4. **The tick itself.** Run the systems spread over the 500 ms between ticks (a budget per frame) instead of all at once. That turns 250 ms freezes into smooth frames and is the single biggest smoothness win at scale.
5. **Memory:**
   - **Share scratch arrays.** `parent` and `order` are only needed during a pass, so one shared set saves ~200 MB.
   - **Allocate fields lazily** for markets with no trips.
   - Both are cheap and bring a Large map from ~0.7 GB to ~0.3 GB.
   - **Done (2026-12-08), and the estimate was too high.** `parent` and `order` turned out to be read after a pass (commuters, jam info), so they stay per market. What shipped: markets that never carried trips share one set of arrays, the flood heap grows as needed, and the retry and pass-on routes share one field. Typed arrays allocated: ~615 → ~430 MB. **Resident memory: ~100 MB less** at every size (peak RSS 491 → 397 MB on golden-1, 448 → 336 at 101k, 493 → 395 at 507k, 572 → 473 at 1M). The browser only commits the pages of a typed array that are written, so much of the old ~0.7 GB was never resident. The next step would be fewer nodes per tile: today five, for roads, three rail levels and freeway, on every tile.
6. **The first traffic pass on load** (4 s at 1M): show a loading message, or start the city paused and settle it over the first frames.

## 2. Pace curve

**Method:**
- **Map:** a fresh Large map (512), seeds 7 and 11, the city's own money, real minutes at 1× (a tick is 500 ms, so a game day is 4 s).
- **Town:** the lab's town grid, enlarged to 64×64 blocks (scratch copy of src/balance/town.ts) so it can pass 12k. A quarter of the blocks are industry, as in the lab town.
- **Bots:**
  - **Planner:** the lab Planner, adding a block every 3 days and services ahead of demand.
  - **Eager:** the same, but it builds blocks whenever money allows and fewer than ~40 lots wait empty, standing in for a human building in bulk.
- **Unlocks** are all population gates, so each is "minutes until that population".

Minutes at 1× (seeds 7 / 11):

| Milestone | Eager | Planner |
|---|---|---|
| 2k: museum | 6 / 4 | 11 / 12 |
| 5k | 12 / 10 | 19 / 20 |
| 10k: Sewage Works, stadium | 21 / 21 | 32 / 33 |
| 12.5k: Waterworks | 26 / 25 | 38 / 39 |
| 15k: Fire HQ | 30 / 29 | 43 / 44 |
| 20k: Police HQ, freeway tool, 1st freeway point | 40 / 39 | 56 / 57 |
| 25k: General Hospital | 51 / 52 | 69 / 70 |
| 30k: Nuclear plant | 61 / 63 | 81 / 82 |
| 40k: University (all capstones), 2nd freeway point | 81 / 86 | 104 / 106 |
| 60k | 141 / 149 | 153 / 154 |
| 80k: 3rd freeway point | not reached (levels off at ~61k) | ~205 (78k at 200 min) |
| 120k: 4th freeway point | — | not reached |

**Against the owner's run** (40k and every capstone in ~90 min): the Eager bot matches it (81–86 min). The Planner is ~20% slower.

**What the curve says for a growth ladder to 1M:**
- **Fast early, slow late.** About 500 people a minute up to 20k, then ~400 a minute to 40k, then 170–330 a minute after.
- **The Eager bot stalls at ~61k.** That's its layout (jobs and demand run out), not the game.
- **Money stops mattering early.** Both bots hold 2.9–3.7M at 40k and 11–13M by 200 min. After the capstones there's nothing big to spend on, which is the late-game gap the rethink is about.
- **1M at the late Planner rate** (~1.6k people a real minute) would take ~9–10 hours of play past 80k, if the map and demand kept up.
- **Freeway points:** the 3rd (80k) opens around the 3.5-hour mark, and the 4th (120k) is far beyond any session measured.

### Pace past 80k (2026-12-08, for the late-game ladder)

**Method:**
- The same Planner on a fresh Large map, with a town grid filling the map (96×96 blocks).
- Current main, all shipped features on, the city's own money, bundled code. Seeds 7 and 23.

**What the earlier curve got wrong:** it levelled off past ~63k because of the bot, not the game. The Planner's one utility yard street filled up, and from then on the whole city ran short of power and water. A shortage cuts growth on every built tile to a tenth, so two of them at once leave about 1%. In this run the yard grows into parallel streets and the Planner adds plants until supply catches up.

Minutes at 1×:

| Milestone | Seed 7 | Seed 23 | Bank (seed 7 / 23) |
|---|---|---|---|
| 40k | 115 | 107 | 3.4M / 4.0M (at 120 min) |
| 80k | 212 | 204 | 13M / 15M (at 220 min) |
| 100k | 260 | 253 | 19M / 21M |
| 120k | 310 | 303 | 26M / 28M (at 300 min) |
| 150k | 386 | 379 | 42M / 45M (at 380 min) |
| 200k | 507 | 500 | 73M / 79M (at 500 min) |
| 250k | ~640 (projected) | ~630 (projected) | 106M / 111M at 600 min (235k / 239k) |

- **Growth stays nearly straight at ~400 residents a real minute** from 20k to 240k. The Planner adds a block every 3 game days, so this is the pace of a steady player, not a ceiling in the game.
- **Housing demand stays at ~1.0 throughout**, and power, water and sewage keep up.
- **What slows it late is pollution.** From ~120k, more and more new home and shop lots sit empty because they're too polluted. By 600 min 166 of 262 empty lots are blocked that way, as the city grows round its industry.
- **Money is meaningless past ~40k:** 20M at 100k and over 100M by 10 hours.
- **For the ladder:** 100k at ~4¼ hours, 150k at ~6½, 250k at ~10½ hours of steady play at 1×. 500k and 1M are far beyond a session at this pace.
- Seed 11 went bankrupt at 44 minutes with the earlier bot, before this fix, and was replaced.

Follow-up: [PERF_TRIAGE.md](PERF_TRIAGE.md) checks an outside list of perf suggestions against these numbers, with each render phase timed.

Tick spreading (#727–#729) and the structure cache (#733), played in the built game: [TICK_SPREAD_LAB.md](TICK_SPREAD_LAB.md).

Files (scratch): scripts and results under the session scratchpad (`scale/`, `perf/`); the generated cities are not committed.
