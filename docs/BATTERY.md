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

## CPU by state at small sizes (2026-12-23)

ENGINEER 3, on main cd5afaf, on the same WSL box (no GPU). This is for phone battery: it covers what a small city costs in each state the player leaves it in, not only 1×. The pan numbers come from before #947 (graphics' pan work), so rerun those against it.

### Method

These runs use a scratch copy of `scripts/battery.mjs` with three extra options. Everything else matches the shipped harness: the production bundle, `?debug=true&music=off`, `--mute-audio`, a 12 s settle, then 30 s measured (40 s for the A/B).

- **`--profile`**:
  - desktop is 1600×900 at dpr 1;
  - mac is 1440×900 at dpr 2;
  - phone is 390×844 at dpr 3, mobile, with touch emulation and `Emulation.setCPUThrottlingRate` 4, applied after the load.
- **`--state`**:
  - paused, 1× or 3×, set through the page's speed buttons before the settle;
  - pan: a continuous drag round a circle, radius 120 px (80 px on the phone), one lap every 4 s, events at about 30 Hz. The drag runs on a spot of the canvas that the debug dock and HUD don't cover, and uses mouse events on desktop and touch events on the phone;
  - hidden: a second tab brought to the front, with Chrome's background-throttling flags left on as a real browser has them.
- **The cities.**
  - The 256 maps are a new game, plus `gen-city` growths to 2.2k, 5.6k and 10.9k.
  - The 128 map is the 10.8k city, the same as "S ~10k" above.
  - "M ~10k" from the baseline (seed 1, 11.2k on 256) is rerun at the end.

**Phone total CPU% is not usable.** With CPU throttling on, Chrome itself burns about 88% of a core, even with the tab hidden. For the phone, read main busy% only.

### Desktop (1600×900, dpr 1): total CPU% / main busy% / draws a second

| City | paused | 1× | 3× | pan | hidden |
|---|---|---|---|---|---|
| new (256) | 7.5 / 1.9 / 2 | 10.6 / 3.1 / 2 | 18 / 6.5 / 6 | 72 / 31 / 61 | |
| 2.2k | 7.6 / 2.0 / 2 | 14.6 / 4.8 / 5 | 33 / 11 / 14 | 73 / 31 / 61 | |
| 5.6k | 7.9 / 2.1 / 2 | 19 / 6.8 / 7.7 | 34 / 14 / 16 | 74 / 33 / 59 | |
| 10.9k | 7.6 / 1.9 / 2 | 17 / 6.1 / 6.8 | 30 / 12 / 14 | 74 / 32 / 61 | 9.6 / 0.2 / 0 |
| 10.8k on 128 (cars in view) | | 51 / 34 / 20.5 | | | |

### Mac-sized (1440×900, dpr 2), 2.2k–10.9k: total / busy

| State | Total / busy |
|---|---|
| paused | 13.5 / 4 |
| 1× | 28–38 / 9–12.5 |
| 3× | 64–73 / 21–24 |
| pan | 165 / 52 |
| hidden | 4.2 / 0.2 |

At dpr 2 the GPU process does 97% of a core of software compositing while panning. A real Mac's GPU does that work, so don't read it as the Air's cost.

### Phone (390×844, dpr 3, CPU 4× slower): main busy%

| City | paused | 1× | 3× | pan | hidden |
|---|---|---|---|---|---|
| new (256) | 7 | 11 | 24 | 91 | |
| 2.2k | 7 | 21 | 40 | 97 | |
| 5.6k | 7 | 31 | 50 | 94 | |
| 10.9k | 7 | 28 | 47 | 98 | 0.7 |

Panning saturates the slowed main thread, and the draw rate falls to about 55 a second.

### What it shows

- **Hidden costs nothing.** rAF stops, so ticks and draws are 0.
- **Paused still wakes about 26 times a second**:
  - 14 rAF and 12 timeouts (`IDLE_POLL_MS`);
  - 2 draws a second (the rest heartbeat).
  - That's 2% busy on desktop and 7% on the phone. Engine has it.
- **Pan is the dearest state everywhere.** Graphics has it (#947 is a first step).
- **At 1× and 3×, cost climbs with population, and mostly through draws, not the sim.** A tagged build counted why each draw happened (5.6k at 1×, 40 s):

  | Why the map was drawn | Draws |
  |---|---|
  | The tick (its start, and its end when it ran over frames) | 109 |
  | Chunks dirtied at the end of a tick that had already drawn | 28 |
  | **A request's outcome mark fading on the map** | **147** |

  - **Request outcome marks.** A met or missed request fades for 2.6 s (`OUTCOME_MS`, `ui/RequestFeedback.ts`). While one does, `frameState` (`timedMarks`, `drawn.marks`) runs the ambient rate, 30 draws a second, whether or not the mark is in view. At 5.6k they are about half of all 1× draws, and at 3× they come about twice as often.
  - **The tick draw at the start.** `Scheduler._begin` moves `world.tick` when a spread tick begins, so `w.tick !== drawn.tick` draws a frame at the start of a tick. The end of the tick draws again, through dirty chunks or the tick check.

### A/B: throwaway patches to `main.ts` (not merged), 40 s runs, main busy%

- **A**: a tick counts as a change only once it has finished (`w.tick !== drawn.tick && !scheduler.inTick`). Each tick is then drawn once, at its end.
- **A+B**: A, plus the timed marks at 10 draws a second instead of 30.

| Profile | City | State | base | A | A+B | draws/s base → A+B |
|---|---|---|---|---|---|---|
| desktop | 2.2k | 1× | 4.4 | 4.3 | 3.9 | 4.4 → 3.1 |
| desktop | 2.2k | 3× | 10.4 | 9.9 | 8.7 | 13.9 → 7.9 |
| desktop | 5.6k | 1× | 6.3 | 6.8 | 5.2 | 6.6 → 3.6 |
| desktop | 5.6k | 3× | 13.5 | 13.2 | 11.6 | 15.3 → 8.3 |
| phone | 2.2k | 1× | 19.5 | 18.2 | 16.3 | 4.9 → 3.0 |
| phone | 2.2k | 3× | 38.5 | 37.8 | 31.3 | 13.6 → 7.6 |
| phone | 5.6k | 1× | 27.4 | 24.2 | 24.0 | 7.3 → 3.6 |
| phone | 5.6k | 3× | 51.1 | 51.2 | 42.2 | 13.8 → 7.8 |

- **A alone** is worth 0–3 points, mostly within noise. Each tick's own draws are not the cost.
- **A+B** saves 12–19% of main busy, and draws fall by 40–50%. The draws are cheap on these cities: about 0.25 busy points each on desktop and 1–1.5 on the phone. The rest of the main thread is the sim and the HUD, so halving the draws does not halve the CPU.
- **For the real fix**, drawing marks only while one is in view may save more than a lower rate. It depends on how many outcomes land off screen, which was not measured. The rate is a look call.

### Then and now: the 12-14 city (M ~10k), 1×, shipped harness, 3 runs

| | CPU% | GPU-proc% | Main busy% | Draws/s |
|---|---|---|---|---|
| 12-14 (fdd4062) | 28.0 | 10.1 | 5.0 | 4.3 |
| 12-23 (cd5afaf) | 23.5–25.2 | 3.0–3.5 | 6.1–7.4 | 6.6–6.8 |

- **Same city, so this is a real change, not a different city.** Total CPU is down, because compositing is cheaper. Main busy is up 1–2 points and draws are up 50%.
- **The extra draws are request outcome marks**: about 4 a second, from 119–123 of about 200 draws in 30 s.
- **Probable cause.** Requests now resolve far more often. #934 (2026-12-15: a new building answers the homes it reaches, with a rest after a miss) is the likely source, but this hasn't been bisected.
- **The 12-09 note's "4–5% on desktop"** was main busy%, not total CPU.

### Noise

- **Repeated runs.** Three runs of each 256 city on desktop at 1× agree within ±4% on total CPU, ±6% on busy and ±3% on draws.
- **Request timing.** How many request outcomes land in a run moves its draw count, so a 2.2k run gave 2.6 or 5 draws a second depending on whether one resolved. Use 40 s runs, and repeat any cell you mean to compare.
- **Small differences.** Treat under 1 busy point, or about 10%, as noise.

### What headless Chrome cannot say about a phone

- **No GPU.** Compositing is done in software, so the GPU-process numbers overstate a real device, most of all at dpr 2–3 while panning.
- **The CPU model.** The 4× throttle slows the CPU evenly. It has none of a phone's big and little cores, clock scaling, heat throttling, or the energy each wake-up costs. On a real phone, wake-ups (fix 4 above) cost more than their CPU share suggests.
- **Browser engine.** iPhones run WebKit, not Blink, and its timers and rAF behave differently.
- **Refresh rate.** 120 Hz screens (ProMotion, most new Androids) can double rAF and pan draws compared with the 60 measured here.
- **Not measured.** The screen, radio and audio, the OS freezing background tabs, and the cost of real touch gestures.
- **A real-device check.** It needs Safari Web Inspector and the Xcode Energy Log on an iPhone, or Android Studio's power profiler.
