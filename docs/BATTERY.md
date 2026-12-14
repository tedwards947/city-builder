# Battery: what a city at 1× costs

The owner's benchmark for battery is a city left playing at 1×, not a paused game (2026-12-08: "it's a simple
game, it should be as efficient as possible"). `npm run battery` measures that in headless Chrome, so a change
can be checked before and after. ENGINEER 3, 2026-12-14.

## Running it

```sh
npm run battery -- --make-cities cities/battery        # once: the nine baseline cities (~2 min; cities/ is not committed)
npm run battery -- --matrix cities/battery --debug     # all nine, 30 s each (~8 min)
npm run battery -- my.citysave.json --debug            # one city
```

- **What it does.** The script builds the production bundle and opens it in headless Chrome at 1600×900. It loads the city through the title's Load button and leaves it at 1× with the pointer parked in a corner. After 12 s (`--settle`) it measures for 30 s (`--secs`).
- **Chrome.** It is found as `npm run bench` finds it, or taken from `$CHROME`.
- **Run one at a time.** Two runs at once share the CPU and spoil each other's numbers.
- **`--debug`.** This opens the game with `?debug=true`, which adds ticks and draws a second. It does not change the CPU measured, within noise.

The columns:

| Column | What it is |
|---|---|
| CPU% | Every Chrome process and thread, from `/proc`. 100 = one core. Linux only; `-` elsewhere. |
| GPU-proc% | Chrome's GPU process. With no GPU (WSL, CI) Chrome composites in software there, so this stands for the GPU's work: it grows with every frame shown, and with anything redrawn over the canvas. |
| main busy%, script% | The page's main thread (CDP `TaskDuration`, `ScriptDuration`). |
| layouts/s | Page layouts a second. A still city should need very few. |
| rAF/s | Frame callbacks a second (the loop's wake-ups). |
| draws/s, ticks/s | Map draws and sim ticks a second (`--debug`). 1× is 2 ticks a second. |
| view fps (draws) | How many draws asked for each frame rate (`render/frameReport.ts`): 0 means nothing in view moves, so the view can rest; 10 means smoke; 20 means cars; 30 means trains. |

For an A/B on one city, change the page after the load and compare against a plain run:

```sh
npm run battery -- my.citysave.json --debug --css '* { backdrop-filter: none !important }'   # a style change
npm run battery -- my.citysave.json --debug --js '__city.scheduler.setSpeed(0)'             # paused, for the floor
npm run battery -- my.citysave.json --why            # what in view asked for motion (noteMotion's callers)
npm run battery -- my.citysave.json --trace t.json   # a Chrome trace (Perfetto); --prof p.cpuprofile for a CPU profile
npm run battery -- my.citysave.json --dist some/dir  # an already-built bundle (e.g. `npx vite build --minify false --outDir some/dir` for readable profiles)
```

## Baseline

The baseline runs on main at fdd4062 (after #893), on the WSL dev box (14 cores, no GPU), `--matrix --debug`.

The cities:
- "new" is a new game with the New Game dialog's defaults.
- The rest are `gen-city` seed 1 cities: 10.7k (S), 11.2k and 41.1k (M), 10.9k, 40.4k and 101k (L).

What the camera shows decides the cost more than the map size does. In their saved views, S ~10k and M ~40k have cars on screen; the L cities don't.

| City | CPU% | GPU-proc% | Main busy% | Script% | Layouts/s | rAF/s | Draws/s | Ticks/s | View fps (draws) |
|---|---|---|---|---|---|---|---|---|---|
| S new | 23.7 | 8.7 | 4.2 | 0.6 | 11.6 | 19.8 | 2.1 | 2.1 | 0 (60) |
| S ~10k | 90.7 | 41.5 | 33.7 | 11.9 | 3.7 | 30.8 | 22.4 | 2.1 | 20 (642) |
| M new | 23.4 | 8.6 | 4.1 | 0.7 | 11.2 | 19.1 | 2.1 | 2.1 | 0 (60) |
| M ~10k | 28.0 | 10.1 | 5.0 | 1.5 | 4.7 | 20.2 | 4.3 | 2.0 | 0 (128) |
| M ~40k | 72.5 | 37.7 | 18.2 | 6.8 | 7.1 | 34.6 | 18.5 | 2.1 | 10 (255), 20 (276) |
| L new | 24.8 | 8.9 | 4.7 | 1.1 | 11.0 | 19.9 | 2.1 | 2.1 | 0 (61) |
| L ~10k | 33.7 | 12.6 | 6.6 | 2.5 | 5.5 | 25.8 | 5.2 | 2.1 | 0 (150) |
| L ~40k | 28.6 | 8.4 | 5.6 | 2.4 | 3.2 | 21.7 | 3.9 | 2.0 | 0 (117) |
| L ~100k | 46.5 | 19.9 | 11.2 | 5.6 | 5.1 | 31.6 | 8.6 | 2.1 | 0 (252) |

The same nine cities before #893 (the PC bar's width transition ran twice a second at 1×) measured 36–38% CPU and
32 layouts/s on the new games. The busy cities were within noise of the table above.

The sim is a small part of the cost. In the node bench (`npm run bench`) a tick takes 8 ms at 40k and 21 ms at 100k, which at 2 ticks a second is 1.6% and 4.2% of one core. Most of the rest is drawing, and Chrome rasterising and compositing what is drawn.

## Findings (2026-12-14) and where they went

Each saving is an A/B on the same city on this box (20 s runs):

1. **The blur behind the HUD panels** (`backdrop-filter: blur(8px)`, index.html). Chrome redoes it over every frame the canvas draws.
   - Turning it off saves 8–36 points of CPU:
     - M new: 31 → 23;
     - S ~10k: 96 → 60;
     - M ~40k: 77 → 42;
     - L ~100k: 50 → 31.
   - That is almost all of the GPU process's cost.
   - With the owner (a look decision).
2. **One map draw per tick.** `frameState` in main.ts counts `grid.dirtyChunks` as a change, and a tick spread over frames dirties chunks on several frames. As a result, one tick is drawn 2–4 times.
   - Counting dirty chunks only once no tick is in hand gave, on L ~100k: draws 8.6 → 6.3 a second, CPU 52 → 42%.
   - Engine has it.
3. **The PC bar's width transition**, 0.3 s, restarted by a sub-pixel width change on every update. Fixed in #893: whole percents, written on a change.
   - On a new city: 31 → 10 layouts a second and about 8 points of CPU.
   - With no transition at all it would be 2 layouts a second (with the owner).
4. **Cars at 20 fps** (`MOTION_FPS`) are the main cost whenever cars are in view, at about 3% CPU a draw on this box.
   - Options:
     - 15 fps;
     - cars on a canvas of their own over a map that is not redrawn (graphics, a large change).
   - With the owner.
5. **Ambient sound** is 4–5% while it can be heard. It already suspends at volume 0.
6. **Small items (≤ 2% each):**
   - The loop wakes about 10 times a second at rest (`IDLE_POLL_MS` 100).
   - The debt row (`#stat-debt`) rewrites its hidden/class/title attributes about 0.7 times a second on the 40k city.

Not measured here: a real GPU, dpr 2 (about twice the raster per draw, so 1 and 4 matter more there) and phones.
