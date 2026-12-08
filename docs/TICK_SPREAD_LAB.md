# Tick spreading in play, and the structure cache

ENGINEER 3, 2026-12-08, for the PM and the owner. Measurement only: nothing is changed here.

**Setup:**
- **What:**
  - Engine's tick spreading, complete on main: #727 (scheduler, city index on change), #728 (vibe pass in steps), #729 (traffic and zone growth in steps).
  - Graphics' #733 (wild trees and 1×1 sprites drawn from a per-chunk cache), part 1 only. Part 2 (#735) merged after this was measured.
- **Build:** main at 5d3f519, the shipped bundle (`vite build`). The game itself was played in headless Chrome with `?debug=true`, driven over the DevTools protocol, on the same laptop as [SCALE_LAB.md](SCALE_LAB.md).
- **Comparison:** the default (spread) against `?spread=off` on the same build.
- **Cities:** golden-1 (35k) and the Large-map scale lab cities (101k, 267k, 506k, 1.003M). Each was imported through the Load panel's file input, as a player would.
- **Rendering:** software, as in `npm run bench`, so drawing is slower than on a Mac's GPU.
  - Frame times come in steps of 16.7 ms (one display refresh).
  - Zoom 2.5 keeps drawing cheap (~10 ms), so the sim's share shows. Zoom 1 is the usual play view, where drawing alone is 33–50 ms here.
- **Runs:** one of each. Treat differences under ~1 point in the shares as noise.

## In play terms

- **Up to ~100k: the sim's hitches are gone.**
  - The worst frame at 1× is 67 ms (spread) against 183 ms (off).
  - In plain play no frame passes 100 ms, at 1× or 3×.
  - The vibe-tick and 80th-tick (vibe targets) spikes are gone. At 100k they were 133–183 ms with spread off; now the worst is 50–83 ms.
  - At zoom 1 on 100k, the worst frame after a vibe tick is 50 ms (off: 167). **The old 150–225 ms repaint spikes no longer show.**
- **250k–500k at 1×: much smoother.**
  - The worst frame drops from 450–470 ms (off) to 167–183 ms.
  - Frames over 100 ms fall from ~2% to ~0.6%.
  - The 80th-tick freeze (300–333 ms off) is down to 117–133 ms.
  - You still feel a small catch every few seconds; it is no longer a freeze.
- **1M at 1×: the freezes are gone, but a stutter is left.**
  - The worst frame is 350 ms against 850 ms. The 80th-tick spike is 267 against 667. The vibe ticks are 300 against 850.
  - 1× now keeps up (100% of ticks, against 89% with spread off).
  - But there are *more* mid-size hitches: frames over 50 ms rise from 5.7% to 9.4%. They come from the pieces that cannot be cut (below), now spread across many frames instead of one big one.
- **3× from 250k up: spreading does not help, and its stutter is a little worse.**
  - At 3× a tick is due every 167 ms. At 500k and 1M the sim needs most of that, so nearly every frame carries sim work.
  - Frames over 50 ms: 13% (on) against 10% (off) at 250k, 19% against 12% at 500k, 36% against 26% at 1M.
  - The worst frames are still lower with spread at 250k and 500k (267 against 667, 367 against 517). At 1M they are about the same (900 against 833).
  - At 1M, 3× keeps up with neither (76% on, 78% off).
  - **3× past ~250k is a sim-cost problem**, mostly traffic (62 ms of a 108 ms 1M tick). Spreading can't fix that.
- **Edits, undo and saves mid-tick: fine up to 100k, slower with the city's size.** Timed from the click or key to the second frame after it (the frame that shows the change):

| City | Spread: edit / undo (ms) | Off: edit / undo (ms) |
|---|---|---|
| 35k–100k | 24–63 / 26–66 | 21–58 / 24–66 |
| 267k | 36–45, once 304 / 32–88 | 25–44 / 29–94 |
| 506k | 34–131 / 33–116 | 37–177 / 36–69 |
| 1M | 72–269 / 38–123 | 40–100 / 41–219 |

  - Spread, an edit made while a tick is in hand first finishes that tick (`finishTick`). So on a big city an edit can cost the rest of the tick: up to ~270 ms at 1M, ~300 ms once at 267k. That is the old tick hitch, moved to the click.
  - With spread off, an edit lands between ticks and waits for nothing. Its worst cases are the frames where a whole tick also ran.

## What is left: the pieces that cannot be cut

Each system's steps were timed one at a time, in Node on the bundled code, over 10 game days. A piece is one system's `update`, or one step of a system with `steps()`. The table shows the dearest piece in each tick:

| City | Median / p95 / worst (ms) | Ticks with a piece > 16 ms | > 50 ms |
|---|---|---|---|
| 35k | 0.7 / 2.7 / 7 | 0% | 0% |
| 100k | 2.3 / 5.3 / 6 | 0% | 0% |
| 267k | 8.6 / 18 / 20 | 26% | 0% |
| 509k | 8.0 / 20 / 23 | 34% | 0% |
| 1M | 15 / 65 / 100 | 43% | 10% |

The pieces Engine left whole, in play terms:
- **One market's round in a traffic pass** is the dearest.
  - ~17 ms at 267k–509k: a dropped frame, not seen.
  - At 1M: 46 ms on average, worst 74 ms. 7 of the 30 such rounds in 10 game days passed 50 ms, so **you see it at 1M, every few seconds of play**. Part C's next cut is here: within a market's round.
- **The start of a traffic pass** (reading its inputs):
  - 14 ms at 267k, 23 ms at 509k: not seen.
  - At 1M it often costs a dropped frame (over 16 ms on 31 of 80 ticks) and peaks at 44 ms, so it is rarely seen.
- **The request pass (pickRequest)** is usually ~1–3 ms but has rare spikes:
  - 11 ms at 267k and 22 ms at 509k: not seen.
  - At 1M it peaked at 100 ms: a visible catch, on 2 ticks in 80 (twice in 10 game days).
- **Below 250k nothing is visible.** Land value (20 ms worst at 267k–509k, 22 ms at 1M) and services (21 ms at 1M) are the next pieces after those.

## Structures from the chunk cache (#733, part 1)

Time spent in `renderer.render` per frame (median / p95, ms), still and panning, paused. The A/B compares the cache with `window.__liveStructures = true`, the old per-tile drawing.

| City | Zoom | Still: cache | Still: per tile | Panning: cache | Panning: per tile |
|---|---|---|---|---|---|
| 101k | 0.5 | **4.5 / 8.1** | 23.9 / 46.7 | **3.9 / 6.7** | 22.9 / 34.3 |
| 101k | 1 | 1.3 / 1.5 | 2.8 / 3.5 | 1.3 / 2.1 | 3.0 / 3.8 |
| 101k | 1.5 | 0.8 / 1.0 | 1.6 / 2.3 | 0.8 / 1.0 | 1.5 / 2.2 |
| 506k | 0.5 | **4.7 / 9.4** | 35.0 / 93.0 | **3.5 / 5.1** | 32.4 / 43.2 |
| 506k | 1 | 34.7 / 48.4 | 29.2 / 33.7 | 32.5 / 39.9 | 30.6 / 37.1 |
| 506k | 1.5 | 19.7 / 49.1 | 21.7 / 35.0 | 21.0 / 26.1 | 19.2 / 27.9 |
| 1M | 0.5 | **5.6 / 10.7** | 41.2 / 85.6 | **4.0 / 6.5** | 32.4 / 46.9 |
| 1M | 1 | 36.5 / 43.7 | 32.3 / 44.1 | 29.8 / 43.3 | 36.0 / 76.4 |
| 1M | 1.5 | 18.6 / 22.5 | 20.7 / 30.8 | 18.3 / 23.0 | 19.1 / 25.9 |

- **Zoomed out (0.5), it is a big win at every size:** 24–41 ms → 4.5–5.6 ms, and panning likewise.
- **At zoom 1–1.5 on the big cities, part 1 does not change much.**
  - Those views are mostly merged lots and big buildings, which part 2 (#735) takes on.
  - At 506k and zoom 1 the cache measured slightly *slower* still (35 against 29 ms median, p95 48 against 34). It is worth re-checking with part 2.
  - The 101k city's centre is sparse, so its zoom 1–1.5 numbers are small either way.
- **Memory:** the structure layer peaks at 21 MB (101k) and 31 MB (506k and 1M), with 17–19 MB held at the end. The page's JS heap is 16–25 MB higher with the cache (~650–690 MB in all, most of it the sim).

Files (scratch): `perf/spreadLab.mjs` (plays the built game over the DevTools protocol), `perf/structLab.mjs`, `perf/stepProbe.ts`, `perf/runb.mjs` (bundles a Node bench with rolldown); results `perf/spread.jsonl`, `perf/struct.jsonl`, `perf/steps.jsonl`.
