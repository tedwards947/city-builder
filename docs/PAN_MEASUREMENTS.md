# Panning: frames measured, 2026-12-30

Why: the owner played the people preview (people-preview-2, 6d3c41dc) on a 190k city and found panning poor.
These are the first numbers taken while the map MOVES; everything before was standing still.

## How it was measured

- A 190k-resident city on a 512 x 512 map (an owner's save: it is not in the repo and must not be). The preview at
  6d3c41dc with `?debug=true` (feels, people, suburbs, night); main at 118dbaa2.
- Headless Chrome 159 on an Apple M4 laptop, drawing with the graphics card (`scripts/perf/gpu.mjs` checks:
  Canvas, Compositing and Rasterization "Hardware accelerated", ANGLE Metal). Window 1440 x 820 at scale 2; the
  game's canvas was 2160 x 1230. Vite dev server, muted (`--mute-audio`, `?music=off&sfx=off`).
- `scripts/perf/pan.mjs` loads the save through the real file input, sets the zoom, then pans: `key` holds the
  arrow keys for 10 s (the game pans 720 px a second), `drag` makes real mouse drags for 10 s (about 900 px a
  second). The wheel only zooms in this game, so there is no wheel pan. Speed is set with the real buttons;
  the time of day with `holdDaylight` (0 day, 577.5 mid sunset, 630 night).
- A frame is the time between two `requestAnimationFrame` calls. "over16.7" counts gaps over 17.7 ms (a missed
  frame), "over33" gaps over 34 ms. "draw ms" is the time inside `CanvasRenderer.render`, "sim ms" inside
  `Scheduler.update`, both script time only: the graphics card's work shows only in the frame gaps.
- **Load.** Up to eight other sessions were working on the laptop: the load average was 4 to 16 (once 30), and it
  is printed at the end of each line. Differences of a few points between two lines are noise. Nothing here was
  repeated on a quiet machine.

To run it:

```
npx vite --port 5199 --strictPort            # in the tree to measure
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio --remote-debugging-port=9444 \
  --user-data-dir=/tmp/chrome-pan --use-angle=metal --enable-gpu --ignore-gpu-blocklist --window-size=1440,820 about:blank
node scripts/perf/gpu.mjs                    # is the graphics card in use?
node scripts/perf/pan.mjs 5199 /abs/path/city.citysave.json 1 0.4,0.75,1.7,3 day,sunset,night 1,3 key,drag
PROFILE=1 node scripts/perf/pan.mjs 5199 /abs/path/city.citysave.json 1 0.75 day,night 1 key      # CPU profile by function
LIGHTS=off node scripts/perf/pan.mjs 5199 /abs/path/city.citysave.json 1 0.75,1.7,3 night 1 drag,drag   # the night's shade without its lights
```

One run at a time: two share the graphics card.

## What it shows

1. **Zoom 0.75 is where it is bad, and main has it too.** By day, running at 1x, a key pan gave 49 to 52 frames
   a second on the preview with 1 to 3% of frames over 33 ms; main gave 40 to 46 with 4 to 9%. At zoom 3 both
   hold 60. At 0.4 and 1.7 both are near 60 at 1x.
2. **Paused, a day pan is smooth at every zoom** (60 a second, nothing over 33 ms, at 0.75 too). Running at 1x
   the same drag at 0.75 drops to 51 to 53 with 12 to 13% of frames missed. So by day the dropped frames come
   from the simulation's work landing in frames whose drawing already takes most of the 16.7 ms.
3. **3x is worse, on main as well**: at 0.75 a key pan fell to 22 frames a second on the preview and 30 on
   main; the simulation took 39 to 54 ms in one frame in 5% of frames.
4. **Night lights, the owner's question.** Dragging at night at 0.75 into areas not seen yet: 49 frames a second,
   5.6% of frames over 33 ms, worst 117 ms, running; 52, 1.8%, worst 83 ms paused. The same drag again over
   areas already seen: 58 and 55, 0.2% over 33 ms. With the lights' drawing switched off (shade only): 56 running
   (0.3%, worst 50) and 60 paused (nothing over 33). At zooms 1.7 and 3 the lights cost nothing that shows:
   60 a second with them. So: yes, at far zooms the first sight of an area's lights costs frames, and at
   zoom 0.75 that is about as much again as the simulation costs by day.
5. **Where the script time goes at 0.75** (profiles below; main and the preview by day are alike): drawing is
   about two thirds; the pass over every lot with its cars and smoke 32%, the raised freeways 12%, smoke 6%,
   water 5%, trains 5%, painting map pieces that scroll in 5%; the simulation 8%. At night the lights are 8%.
   A quarter is "(program)": the browser's own work on the drawing calls.

Not measured: a quiet machine; phones; a window bigger than 1440 x 820; panning while zooming; the first
seconds after a load; what the graphics card itself costs per frame (only the frame gaps show it).

## Every line

### Preview (6d3c41dc, debug on): day, sunset, night; 1x and 3x; key and drag
```
z0.4 day 1x key                    fps  60 | over16.7   0% over33   0.2% | frame p50 16.7 p95 16.8 worst 50 17 17 | draws 598 draw ms p50 4.4 p95 12.3 max 24.5 | sim ms p95 3.6 max 22 | load 6.1
z0.4 day 1x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 620 draw ms p50 0.6 p95 6.7 max 9.2 | sim ms p95 3.5 max 8.9 | load 6.0
z0.75 day 1x key                   fps  52 | over16.7  14% over33   1.1% | frame p50 16.7 p95 33.4 worst 50 50 50 | draws 526 draw ms p50 10.2 p95 20.7 max 40.3 | sim ms p95 6.2 max 13.8 | load 5.6
z0.75 day 1x drag                  fps  54 | over16.7  11% over33   0.7% | frame p50 16.7 p95 33.3 worst 50 50 50 | draws 571 draw ms p50 3.4 p95 19.6 max 30.1 | sim ms p95 5.3 max 14.7 | load 5.7
z1.7 day 1x key                    fps  59 | over16.7   1% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 595 draw ms p50 7.4 p95 11.9 max 28.8 | sim ms p95 5.3 max 15.5 | load 6.5
z1.7 day 1x drag                   fps  58 | over16.7   2% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 615 draw ms p50 6.5 p95 11.5 max 30.3 | sim ms p95 6.3 max 27.2 | load 6.0
z3 day 1x key                      fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 600 draw ms p50 2.8 p95 4.7 max 11.5 | sim ms p95 3.6 max 12.9 | load 5.4
z3 day 1x drag                     fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 620 draw ms p50 2.3 p95 3.7 max 8.2 | sim ms p95 3 max 10 | load 5.0
z0.4 sunset 1x key                 fps  58 | over16.7   0% over33   0.2% | frame p50 16.7 p95 16.7 worst 267 33 17 | draws 584 draw ms p50 4 p95 9.6 max 15.1 | sim ms p95 3.5 max 14.9 | load 4.4
z0.4 sunset 1x drag                fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 621 draw ms p50 0.8 p95 5.6 max 8.6 | sim ms p95 4.5 max 8.9 | load 4.2
z0.75 sunset 1x key                fps  49 | over16.7  20% over33   2.4% | frame p50 16.7 p95 33.4 worst 67 50 50 | draws 495 draw ms p50 12.7 p95 25.3 max 41.8 | sim ms p95 7.9 max 13.5 | load 5.3
z0.75 sunset 1x drag               fps  52 | over16.7  12% over33   2.0% | frame p50 16.7 p95 33.4 worst 50 50 50 | draws 557 draw ms p50 4.5 p95 21.7 max 30.2 | sim ms p95 7.8 max 24.6 | load 5.2
z1.7 sunset 1x key                 fps  58 | over16.7   3% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 585 draw ms p50 8.3 p95 17.6 max 31.2 | sim ms p95 4.8 max 13.9 | load 5.1
z1.7 sunset 1x drag                fps  58 | over16.7   4% over33   0.2% | frame p50 16.7 p95 16.8 worst 50 33 33 | draws 610 draw ms p50 7.9 p95 17.5 max 49.8 | sim ms p95 5.3 max 16.1 | load 5.4
z3 sunset 1x key                   fps  59 | over16.7   0% over33   0.2% | frame p50 16.7 p95 16.7 worst 83 17 17 | draws 597 draw ms p50 5.5 p95 8.7 max 86.1 | sim ms p95 6.1 max 20.7 | load 5.2
z3 sunset 1x drag                  fps  60 | over16.7   0% over33   0.2% | frame p50 16.7 p95 16.7 worst 50 33 17 | draws 624 draw ms p50 4.9 p95 7.4 max 17.4 | sim ms p95 5.2 max 20.6 | load 5.5
z0.4 night 1x key                  fps  50 | over16.7  11% over33   3.0% | frame p50 16.7 p95 33.3 worst 533 67 67 | draws 505 draw ms p50 7.8 p95 24.6 max 70.4 | sim ms p95 8.3 max 18.3 | load 6.2
z0.4 night 1x drag                 fps  59 | over16.7   1% over33   0.2% | frame p50 16.7 p95 16.7 worst 50 33 33 | draws 615 draw ms p50 2.4 p95 10.2 max 15 | sim ms p95 9.7 max 23 | load 8.3
z0.75 night 1x key                 fps  30 | over16.7  60% over33  28.2% | frame p50 33.3 p95 66.7 worst 117 117 100 | draws 316 draw ms p50 20.9 p95 47.9 max 83.2 | sim ms p95 21.2 max 30.4 | load 10.5
z0.75 night 1x drag                fps  47 | over16.7  17% over33   8.3% | frame p50 16.7 p95 50 worst 100 67 67 | draws 505 draw ms p50 6.1 p95 29.3 max 80.6 | sim ms p95 10.1 max 28.4 | load 10.5
z1.7 night 1x key                  fps  50 | over16.7  17% over33   1.0% | frame p50 16.7 p95 33.4 worst 67 50 50 | draws 512 draw ms p50 12.8 p95 21.9 max 58.1 | sim ms p95 10.6 max 19.3 | load 11.4
z1.7 night 1x drag                 fps  56 | over16.7   6% over33   0.3% | frame p50 16.7 p95 33.3 worst 50 50 33 | draws 597 draw ms p50 9.4 p95 17.9 max 39.1 | sim ms p95 6.8 max 16.1 | load 12.0
z3 night 1x key                    fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 601 draw ms p50 5.3 p95 8 max 23.2 | sim ms p95 5.5 max 16.7 | load 10.6
z3 night 1x drag                   fps  60 | over16.7   0% over33   0.2% | frame p50 16.7 p95 16.8 worst 67 17 17 | draws 622 draw ms p50 4.2 p95 6.9 max 15.6 | sim ms p95 4.3 max 10 | load 9.5
z0.4 day 3x key                    fps  48 | over16.7  21% over33   3.3% | frame p50 16.7 p95 33.4 worst 67 50 50 | draws 489 draw ms p50 7 p95 20.4 max 30.3 | sim ms p95 20.5 max 30.9 | load 8.9
z0.4 day 3x drag                   fps  56 | over16.7   7% over33   0.5% | frame p50 16.7 p95 33.3 worst 67 50 50 | draws 587 draw ms p50 1.5 p95 11 max 41.8 | sim ms p95 18.6 max 21.9 | load 8.5
z0.75 day 3x key                   fps  22 | over16.7  81% over33  46.1% | frame p50 33.4 p95 100 worst 117 117 117 | draws 233 draw ms p50 21.3 p95 43.6 max 88.5 | sim ms p95 53.8 max 86.8 | load 9.1
z0.75 day 3x drag                  fps  51 | over16.7  12% over33   4.2% | frame p50 16.7 p95 33.4 worst 83 83 67 | draws 545 draw ms p50 3.4 p95 21.8 max 40.8 | sim ms p95 11.6 max 30.1 | load 13.6
z1.7 day 3x key                    fps  54 | over16.7   9% over33   2.2% | frame p50 16.7 p95 33.4 worst 50 50 50 | draws 542 draw ms p50 6.9 p95 15.2 max 27.9 | sim ms p95 15.9 max 25 | load 12.1
z1.7 day 3x drag                   fps  53 | over16.7  13% over33   0.2% | frame p50 16.7 p95 33.4 worst 50 34 33 | draws 565 draw ms p50 7.6 p95 13 max 29 | sim ms p95 17.1 max 24.3 | load 11.0
z3 day 3x key                      fps  59 | over16.7   1% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 600 draw ms p50 4.2 p95 8.4 max 18.6 | sim ms p95 11.2 max 26.8 | load 10.1
z3 day 3x drag                     fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 629 draw ms p50 3.9 p95 8.2 max 14.4 | sim ms p95 10.3 max 17.2 | load 10.0
z0.4 sunset 3x key                 fps  52 | over16.7  13% over33   1.7% | frame p50 16.7 p95 33.4 worst 67 67 50 | draws 525 draw ms p50 7.4 p95 20.4 max 51.3 | sim ms p95 16 max 21.8 | load 9.8
z0.4 sunset 3x drag                fps  57 | over16.7   4% over33   0.3% | frame p50 16.7 p95 16.8 worst 50 50 33 | draws 599 draw ms p50 0.9 p95 11 max 24 | sim ms p95 13.1 max 27.5 | load 8.2
z0.75 sunset 3x key                fps  43 | over16.7  32% over33   5.7% | frame p50 16.7 p95 50 worst 67 50 50 | draws 439 draw ms p50 13.5 p95 29 max 47.9 | sim ms p95 13.6 max 17.8 | load 8.3
z0.75 sunset 3x drag               fps  49 | over16.7  18% over33   3.8% | frame p50 16.7 p95 33.4 worst 50 50 50 | draws 531 draw ms p50 4.4 p95 23.9 max 45.1 | sim ms p95 12.6 max 18.2 | load 10.6
z1.7 sunset 3x key                 fps  56 | over16.7   6% over33   0.2% | frame p50 16.7 p95 33.3 worst 50 33 33 | draws 567 draw ms p50 8.4 p95 17.1 max 36.8 | sim ms p95 10.3 max 20.3 | load 9.6
z1.7 sunset 3x drag                fps  57 | over16.7   6% over33   0.2% | frame p50 16.7 p95 33.3 worst 50 34 33 | draws 601 draw ms p50 7 p95 17.8 max 41.3 | sim ms p95 9.3 max 17.3 | load 8.7
z3 sunset 3x key                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 600 draw ms p50 3.1 p95 5.9 max 12.6 | sim ms p95 6.1 max 9 | load 8.1
z3 sunset 3x drag                  fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 624 draw ms p50 2.8 p95 5 max 9.5 | sim ms p95 5.4 max 8.6 | load 6.9
z0.4 night 3x key                  fps  58 | over16.7   3% over33   0.2% | frame p50 16.7 p95 16.8 worst 67 33 33 | draws 585 draw ms p50 6 p95 14.9 max 49.4 | sim ms p95 8.3 max 15.5 | load 6.1
z0.4 night 3x drag                 fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 33 33 17 | draws 622 draw ms p50 1 p95 9.9 max 27.9 | sim ms p95 7.5 max 12.5 | load 5.4
z0.75 night 3x key                 fps  42 | over16.7  36% over33   5.6% | frame p50 16.7 p95 49.9 worst 67 67 50 | draws 426 draw ms p50 13.3 p95 30.2 max 50.3 | sim ms p95 13.4 max 23.2 | load 5.4
z0.75 night 3x drag                fps  56 | over16.7   8% over33   0.0% | frame p50 16.7 p95 33.3 worst 34 33 33 | draws 584 draw ms p50 2.7 p95 17.3 max 29.4 | sim ms p95 7 max 12 | load 4.8
z1.7 night 3x key                  fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 600 draw ms p50 5.3 p95 8.5 max 17.4 | sim ms p95 5.4 max 9.6 | load 4.3
z1.7 night 3x drag                 fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 627 draw ms p50 6 p95 10.4 max 21.4 | sim ms p95 7.4 max 15 | load 4.3
z3 night 3x key                    fps  59 | over16.7   1% over33   0.2% | frame p50 16.7 p95 16.8 worst 100 33 33 | draws 609 draw ms p50 5.4 p95 10 max 84.2 | sim ms p95 10.1 max 17.8 | load 4.8
z3 night 3x drag                   fps  58 | over16.7   2% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 627 draw ms p50 5.5 p95 11.1 max 25.1 | sim ms p95 12.3 max 18.6 | load 6.7
```

### Main (118dbaa2): day; 1x and 3x
```
z0.4 day 1x key                    fps  57 | over16.7   4% over33   0.3% | frame p50 16.7 p95 16.8 worst 50 50 34 | draws 578 draw ms p50 6.9 p95 19.1 max 45.5 | sim ms p95 5.4 max 18.2 | load 7.5
z0.4 day 1x drag                   fps  59 | over16.7   1% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 619 draw ms p50 1 p95 11.9 max 20.3 | sim ms p95 5.1 max 11.2 | load 7.3
z0.75 day 1x key                   fps  40 | over16.7  38% over33   8.8% | frame p50 16.7 p95 50 worst 67 67 67 | draws 411 draw ms p50 13.9 p95 31.5 max 61 | sim ms p95 11 max 20 | load 12.8
z0.75 day 1x drag                  fps  49 | over16.7  19% over33   3.4% | frame p50 16.7 p95 33.4 worst 67 50 50 | draws 524 draw ms p50 4.7 p95 25.4 max 41.5 | sim ms p95 8.4 max 15.2 | load 11.8
z1.7 day 1x key                    fps  58 | over16.7   3% over33   0.3% | frame p50 16.7 p95 16.8 worst 83 50 33 | draws 579 draw ms p50 7.8 p95 13.4 max 68.7 | sim ms p95 5.1 max 12.4 | load 11.7
z1.7 day 1x drag                   fps  59 | over16.7   1% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 626 draw ms p50 6.6 p95 11.3 max 18.2 | sim ms p95 5.4 max 14.8 | load 10.2
z3 day 1x key                      fps  60 | over16.7   0% over33   0.2% | frame p50 16.7 p95 16.7 worst 50 17 17 | draws 599 draw ms p50 4.4 p95 7.5 max 27.5 | sim ms p95 5.9 max 46.3 | load 16.0
z3 day 1x drag                     fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 621 draw ms p50 2.6 p95 4.4 max 9.5 | sim ms p95 3.8 max 11.5 | load 13.3
z0.4 day 3x key                    fps  42 | over16.7  24% over33  11.6% | frame p50 16.7 p95 50 worst 133 100 100 | draws 432 draw ms p50 6.1 p95 25.7 max 123.2 | sim ms p95 33.1 max 58.5 | load 12.5
z0.4 day 3x drag                   fps  54 | over16.7   9% over33   1.7% | frame p50 16.7 p95 33.4 worst 67 67 50 | draws 578 draw ms p50 1.2 p95 12.7 max 21.8 | sim ms p95 21.9 max 45.5 | load 11.6
z0.75 day 3x key                   fps  30 | over16.7  58% over33  25.7% | frame p50 33.3 p95 66.7 worst 100 100 100 | draws 308 draw ms p50 17.4 p95 34.8 max 67.4 | sim ms p95 39 max 67.7 | load 10.5
z0.75 day 3x drag                  fps  46 | over16.7  18% over33   7.9% | frame p50 16.7 p95 50 worst 100 100 84 | draws 493 draw ms p50 3.9 p95 24.6 max 46.6 | sim ms p95 20.9 max 63 | load 9.5
z1.7 day 3x key                    fps  57 | over16.7   6% over33   0.0% | frame p50 16.7 p95 33.3 worst 34 34 33 | draws 570 draw ms p50 6.4 p95 10.2 max 24.2 | sim ms p95 16.7 max 21.8 | load 8.5
z1.7 day 3x drag                   fps  51 | over16.7  15% over33   2.4% | frame p50 16.7 p95 33.4 worst 117 50 50 | draws 548 draw ms p50 7.7 p95 14.7 max 77.4 | sim ms p95 19.1 max 31.8 | load 8.7
z3 day 3x key                      fps  55 | over16.7   8% over33   0.5% | frame p50 16.7 p95 33.3 worst 50 50 50 | draws 561 draw ms p50 4 p95 9.2 max 21.2 | sim ms p95 20.8 max 28.6 | load 9.0
z3 day 3x drag                     fps  53 | over16.7  13% over33   0.5% | frame p50 16.7 p95 33.4 worst 50 50 50 | draws 571 draw ms p50 4.8 p95 10.1 max 19.9 | sim ms p95 22.3 max 33.5 | load 11.2
```

### Preview with debug off (no feels, no night): day, 1x
```
z0.4 day 1x key                    fps  56 | over16.7   6% over33   0.9% | frame p50 16.7 p95 33.3 worst 67 50 50 | draws 563 draw ms p50 7 p95 19.9 max 48.7 | sim ms p95 6.2 max 18.7 | load 9.1
z0.4 day 1x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 626 draw ms p50 0.9 p95 8.1 max 11.7 | sim ms p95 4.1 max 9.9 | load 8.2
z0.75 day 1x key                   fps  48 | over16.7  22% over33   2.3% | frame p50 16.7 p95 33.4 worst 67 50 50 | draws 487 draw ms p50 12.1 p95 23.3 max 40.9 | sim ms p95 10 max 21.5 | load 7.7
z0.75 day 1x drag                  fps  55 | over16.7   8% over33   0.3% | frame p50 16.7 p95 33.3 worst 50 50 33 | draws 579 draw ms p50 3.5 p95 17.1 max 35.4 | sim ms p95 4.6 max 12.3 | load 7.3
z1.7 day 1x key                    fps  58 | over16.7   3% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 583 draw ms p50 8.8 p95 13 max 38.2 | sim ms p95 5.7 max 14.1 | load 6.6
z1.7 day 1x drag                   fps  54 | over16.7  11% over33   0.5% | frame p50 16.7 p95 33.4 worst 50 50 50 | draws 590 draw ms p50 9.9 p95 15.7 max 36.4 | sim ms p95 10.8 max 21.2 | load 8.7
z3 day 1x key                      fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 601 draw ms p50 4.1 p95 7.1 max 20.4 | sim ms p95 5.9 max 16.4 | load 8.6
z3 day 1x drag                     fps  59 | over16.7   0% over33   0.2% | frame p50 16.7 p95 16.8 worst 83 17 17 | draws 625 draw ms p50 2.5 p95 6.6 max 11 | sim ms p95 4.1 max 9.9 | load 8.2
```

### Night lights: the same drag twice (first over unseen areas, then seen), preview, debug on
Speed 1 is running at 1x, speed 0 is paused.
```
### night, lights ON, speed 1
z0.75 night 1x drag                fps  49 | over16.7  14% over33   5.6% | frame p50 16.7 p95 49.9 worst 117 67 67 | draws 532 draw ms p50 4.7 p95 25.3 max 89.9 | sim ms p95 7.8 max 20.3 | load 10.6
z0.75 night 1x drag                fps  58 | over16.7   4% over33   0.2% | frame p50 16.7 p95 16.8 worst 50 33 33 | draws 609 draw ms p50 2.5 p95 14 max 40.4 | sim ms p95 3.8 max 9.2 | load 9.3
z1.7 night 1x drag                 fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 623 draw ms p50 4.8 p95 8 max 23.3 | sim ms p95 2.9 max 14.6 | load 8.0
z1.7 night 1x drag                 fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 624 draw ms p50 4.4 p95 8.1 max 15.7 | sim ms p95 2.9 max 13.9 | load 7.7
z3 night 1x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 620 draw ms p50 3.2 p95 4.9 max 13.4 | sim ms p95 3 max 6.5 | load 6.2
z3 night 1x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 625 draw ms p50 3.1 p95 4.4 max 8.1 | sim ms p95 3.6 max 14.8 | load 6.0
### night, shade only, lights OFF, speed 1
z0.75 night 1x drag                fps  56 | over16.7   7% over33   0.3% | frame p50 16.7 p95 33.3 worst 50 50 34 | draws 586 draw ms p50 3.4 p95 15.7 max 45.9 | sim ms p95 4.2 max 11.4 | load 4.8
z0.75 night 1x drag                fps  54 | over16.7  10% over33   0.7% | frame p50 16.7 p95 33.3 worst 50 50 50 | draws 572 draw ms p50 3.6 p95 18.7 max 30.6 | sim ms p95 4.9 max 10.6 | load 4.9
z1.7 night 1x drag                 fps  58 | over16.7   1% over33   0.2% | frame p50 16.7 p95 16.8 worst 183 33 33 | draws 629 draw ms p50 5.7 p95 11.8 max 37.8 | sim ms p95 5 max 12.4 | load 4.9
z1.7 night 1x drag                 fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 621 draw ms p50 3.6 p95 6.5 max 13.2 | sim ms p95 2.7 max 13 | load 4.7
z3 night 1x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 620 draw ms p50 2.2 p95 4 max 16.4 | sim ms p95 3.1 max 8.7 | load 4.5
z3 night 1x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 622 draw ms p50 2.4 p95 4.8 max 9.9 | sim ms p95 4.1 max 11 | load 4.4
### day, speed 1
z0.75 day 1x drag                  fps  51 | over16.7  13% over33   3.5% | frame p50 16.7 p95 33.4 worst 83 83 67 | draws 544 draw ms p50 4.7 p95 23.2 max 63.5 | sim ms p95 7.4 max 18.2 | load 14.8
z0.75 day 1x drag                  fps  53 | over16.7  12% over33   0.2% | frame p50 16.7 p95 33.3 worst 50 33 33 | draws 564 draw ms p50 4.9 p95 19.4 max 32.6 | sim ms p95 5.8 max 12.2 | load 13.5
z1.7 day 1x drag                   fps  59 | over16.7   1% over33   0.2% | frame p50 16.7 p95 16.8 worst 50 33 33 | draws 623 draw ms p50 6.1 p95 9.2 max 26.5 | sim ms p95 4.7 max 20.4 | load 11.5
z1.7 day 1x drag                   fps  59 | over16.7   1% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 33 33 | draws 623 draw ms p50 6.9 p95 11.4 max 24.1 | sim ms p95 5.4 max 17 | load 10.7
z3 day 1x drag                     fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 625 draw ms p50 3.4 p95 6.2 max 19.5 | sim ms p95 4.8 max 11.8 | load 9.9
z3 day 1x drag                     fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 621 draw ms p50 2.9 p95 4.8 max 13.4 | sim ms p95 4.6 max 23.8 | load 8.9
### night, lights ON, speed 0
z0.75 night 0x drag                fps  52 | over16.7  12% over33   1.8% | frame p50 16.7 p95 33.4 worst 83 50 50 | draws 557 draw ms p50 4 p95 22.1 max 67.3 | sim ms p95 0 max 0.1 | load 7.1
z0.75 night 0x drag                fps  55 | over16.7   8% over33   0.2% | frame p50 16.7 p95 33.3 worst 50 33 33 | draws 585 draw ms p50 3.4 p95 18.6 max 42.1 | sim ms p95 0 max 0.1 | load 6.8
(script timed out here: the 1.7 and 3 rows of this block are missing)
### night, shade only, lights OFF, speed 0
z0.75 night 0x drag                fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 33 17 17 | draws 648 draw ms p50 2.5 p95 9.8 max 39.6 | sim ms p95 0 max 0.1 | load 30.5
z0.75 night 0x drag                fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 33 33 17 | draws 626 draw ms p50 2.6 p95 11.4 max 20.7 | sim ms p95 0 max 0.1 | load 26.7
z1.7 night 0x drag                 fps  59 | over16.7   0% over33   0.2% | frame p50 16.7 p95 16.7 worst 117 17 17 | draws 625 draw ms p50 3.9 p95 6.4 max 20.7 | sim ms p95 0 max 0.1 | load 23.3
z1.7 night 0x drag                 fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 621 draw ms p50 3.6 p95 5.4 max 6.4 | sim ms p95 0 max 0.1 | load 18.5
z3 night 0x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 620 draw ms p50 2.1 p95 2.9 max 12.8 | sim ms p95 0 max 0.1 | load 16.2
z3 night 0x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 620 draw ms p50 1.8 p95 2.8 max 3.6 | sim ms p95 0 max 0.1 | load 13.4
### day, speed 0
z0.75 day 0x drag                  fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 33 33 17 | draws 624 draw ms p50 2.7 p95 9.8 max 30.4 | sim ms p95 0 max 0.1 | load 8.5
z0.75 day 0x drag                  fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 624 draw ms p50 2.8 p95 9.5 max 12.9 | sim ms p95 0 max 0.1 | load 7.2
z1.7 day 0x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 33 17 17 | draws 621 draw ms p50 3.6 p95 5.2 max 16.1 | sim ms p95 0 max 0.1 | load 5.7
z1.7 day 0x drag                   fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.8 worst 17 17 17 | draws 622 draw ms p50 3.6 p95 5 max 5.5 | sim ms p95 0 max 0.1 | load 5.2
z3 day 0x drag                     fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 622 draw ms p50 2.4 p95 3.1 max 13 | sim ms p95 0 max 0.1 | load 4.2
z3 day 0x drag                     fps  60 | over16.7   0% over33   0.0% | frame p50 16.7 p95 16.7 worst 17 17 17 | draws 620 draw ms p50 2.4 p95 3.1 max 3.5 | sim ms p95 0 max 0.1 | load 4.0
```

### CPU profiles of a key pan at zoom 0.75 (share of busy script time, each function with all it calls)
Preview, day then night:
```
z0.75 day 1x key                   fps  49 | over16.7  18% over33   3.2% | frame p50 16.7 p95 33.4 worst 67 67 50 | draws 497 draw ms p50 10.9 p95 24 max 64 | sim ms p95 6.5 max 17.7 | speed 1 load 5.1
    busy 9428 ms, idle 1111 ms. INCLUSIVE share of busy:
     63.8% CanvasRenderer.render 
     63.8% render CanvasRenderer.ts
     63.8% _renderFrame CanvasRenderer.ts
     31.9% _drawLots CanvasRenderer.ts
     19.2% flush lateDraws.ts
     11.6% drawFreeway freewayArt.ts
     9.0% draw freewayArt.ts
     8.4% Scheduler.<computed> 
     8.4% update Scheduler.ts
     8.4% _slice Scheduler.ts
     8.4% _run Scheduler.ts
     7.3% drawImage 
     6.6% drawClayEffects ClaySprites.ts
     6.0% drawPlume ClaySprites.ts
     5.7% puff ClaySprites.ts
     5.2% update ChunkCache.ts
     5.2% drawWater waterArt.ts
     4.6% drawTrafficCars roads.ts
     4.3% drawTrains trains.ts
     4.0% fill 
     3.9% roadTrafficCars roads.ts
     3.8% steps TransitSystem.ts
     3.8% _updateSteps TransitSystem.ts
     3.7% drawSurf waterArt.ts
     3.7% paintChunk chunkPainter.ts
     3.3% _iterateSteps TransitSystem.ts
     3.3% _stepSteps TransitSystem.ts
     3.2% line freewayArt.ts
     2.5% drawnRoadsAround drawnRoads.ts
     2.3% _floodSteps TransitSystem.ts
     2.1% advance trains.ts
     2.0% step trainNet.ts
     2.0% cloverleaf freewayArt.ts
     2.0% arc 
    SELF:
     24.3% (program) 
     7.3% drawImage 
     4.0% _drawLots CanvasRenderer.ts
     4.0% fill 
     3.9% roadTrafficCars roads.ts
     2.0% arc 
     1.9%  freewayArt.ts
     1.7% drawnRoadAt drawnRoads.ts
     1.6% pt freewayArt.ts
     1.5% _floodRun TransitSystem.ts
     1.5% move trainNet.ts
     1.5% edgeAt trainNet.ts
     1.5% _renderFrame CanvasRenderer.ts
     1.4% closePath 
z0.75 night 1x key                 fps  50 | over16.7  19% over33   0.8% | frame p50 16.7 p95 33.4 worst 67 50 50 | draws 505 draw ms p50 12.2 p95 23 max 47.5 | sim ms p95 6.3 max 20.7 | speed 1 load 5.1
    busy 9467 ms, idle 817 ms. INCLUSIVE share of busy:
     68.3% render CanvasRenderer.ts
     68.3% CanvasRenderer.render 
     68.2% _renderFrame CanvasRenderer.ts
     31.2% _drawLots CanvasRenderer.ts
     19.8% flush lateDraws.ts
     11.6% drawFreeway freewayArt.ts
     11.0% drawImage 
     8.9% draw freewayArt.ts
     8.3% _run Scheduler.ts
     8.3% _slice Scheduler.ts
     8.3% update Scheduler.ts
     8.3% Scheduler.<computed> 
     7.8% draw nightLights.ts
     6.4% drawClayEffects ClaySprites.ts
     5.9% drawPlume ClaySprites.ts
     5.6% puff ClaySprites.ts
     5.1% drawWater waterArt.ts
     5.1% drawTrains trains.ts
     4.7% drawTrafficCars roads.ts
     3.9% fill 
     3.8% roadTrafficCars roads.ts
     3.7% steps TransitSystem.ts
     3.7% drawSurf waterArt.ts
     3.7% _updateSteps TransitSystem.ts
     3.1% _stepSteps TransitSystem.ts
     3.1% _iterateSteps TransitSystem.ts
     3.0% chunkLights nightChunk.ts
     2.7% advance trains.ts
     2.7% drawnRoadsAround drawnRoads.ts
     2.5% step trainNet.ts
     2.3% move trainNet.ts
     2.3% blit ChunkCache.ts
     2.2% _floodSteps TransitSystem.ts
     2.2% flushRun CanvasRenderer.ts
    SELF:
     19.8% (program) 
     11.0% drawImage 
     3.9% fill 
     3.8% roadTrafficCars roads.ts
     3.3% _drawLots CanvasRenderer.ts
     2.3% chunkLights nightChunk.ts
     2.0% move trainNet.ts
     1.9% closePath 
     1.9% save 
     1.9%  freewayArt.ts
     1.9% arc 
     1.8% edgeAt trainNet.ts
     1.7% pt freewayArt.ts
     1.7% drawnRoadAt drawnRoads.ts
```
Main, day:
```
z0.75 day 1x key                   fps  46 | over16.7  26% over33   3.7% | frame p50 16.7 p95 33.4 worst 67 67 67 | draws 466 draw ms p50 12.1 p95 25.9 max 49.5 | sim ms p95 8.5 max 13.4 | speed 1 load 4.7
    busy 9663 ms, idle 768 ms. INCLUSIVE share of busy:
     66.1% CanvasRenderer.render 
     66.0% render CanvasRenderer.ts
     65.9% _renderFrame CanvasRenderer.ts
     32.1% _drawLots CanvasRenderer.ts
     20.9% flush lateDraws.ts
     12.6% drawFreeway freewayArt.ts
     9.8% draw freewayArt.ts
     8.5% Scheduler.<computed> 
     8.5% _slice Scheduler.ts
     8.5% update Scheduler.ts
     8.5% _run Scheduler.ts
     7.9% drawImage 
     6.4% drawClayEffects ClaySprites.ts
     5.9% drawPlume ClaySprites.ts
     5.7% puff ClaySprites.ts
     5.4% drawTrains trains.ts
     5.4% advance trains.ts
     5.3% update ChunkCache.ts
     5.1% drawWater waterArt.ts
     5.0% drawTrafficCars roads.ts
     4.3% roadTrafficCars roads.ts
     4.3% isTruck roads.ts
     4.2% paintChunk chunkPainter.ts
     4.2% _updateSteps TransitSystem.ts
     4.2% steps TransitSystem.ts
     4.1% fill 
     3.7% drawSurf waterArt.ts
     3.7% _stepSteps TransitSystem.ts
     3.7% _iterateSteps TransitSystem.ts
     3.4% line freewayArt.ts
     2.6% step trainNet.ts
     2.6% drawnRoadsAround drawnRoads.ts
     2.5% _floodSteps TransitSystem.ts
     2.4% pt freewayArt.ts
    SELF:
     23.5% (program) 
     7.9% drawImage 
     4.3% isTruck roads.ts
     4.1% fill 
     3.7% _drawLots CanvasRenderer.ts
     2.3% arc 
     2.0% withFeet drawnRoads.ts
     1.9% pt freewayArt.ts
     1.7%  freewayArt.ts
     1.7% move trainNet.ts
     1.6% _qPush TransitSystem.ts
     1.6% closePath 
     1.4% _renderFrame CanvasRenderer.ts
     1.3% drawSurf waterArt.ts
```
