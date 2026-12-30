# Could each kind of neighborhood have its own traffic?

*A study by the engine session, 2026-12-30, for the PM. Nothing here is built and the owner has not agreed to build any of it. It goes with NEIGHBORHOODS_DESIGN.md.*

**Short answer:** yes, and the cheap, safe way is to give each feel its own *mix* of trips, with no clock. A daily rhythm is possible only on a slow clock of its own, and only for one or two feels, as small recurring events.

## Facts first

- **Trips have no time of day.** Traffic is a steady flow, not journeys. Each market (shopping, jobs, goods, leisure and so on) sends a fixed number of trips per building level, the roads settle, and that picture stands until something changes.
- **A game day is too short for a rhythm.** A day is 8 ticks (4 seconds at 1×). Traffic is worked out once every 8 ticks and eases toward its answer. After a change in demand it needed 40 to 100 ticks to settle in my runs: 5 to 12 game days, or 20 to 50 seconds at 1×. A morning and an evening inside one game day would never be seen; the roads would show the average.
- **The day and night clock (#1188) is picture only.** It runs on real playing time (about 10 minutes of day, 3 of night), is the same at every speed, and the simulation never reads it. A rhythm in the simulation needs its own clock in game time, saved with the city. The picture could then follow that clock; the reverse would make results depend on the screen.
- **There is one precedent for traffic that comes and goes:** a stadium game, the fair and the car cruise. A crowd market switches on for some days, the roads resettle, and it switches off.

## One cheap version, measured

I scaled the whole city's commute and shopping trips and let traffic settle (no code change; a script on main).

| | golden-1 (35k): road tiles jammed | of which avenues | a 190k played city: jammed | avenues |
|---|---|---|---|---|
| Today | 3.7% | 3.8% | 2.5% | 3.1% |
| "Morning": work ×1.6, shops and leisure ×0.4 | 8.0% | 10.9% | 4.3% | 4.5% |
| "Evening": work ×0.4, shops and leisure ×1.6 | 2.9% | 1.3% | 2.5% | 3.1% |
| Everything ×1.3 | 9.8% | 11.1% | 4.8% | 4.9% |

"Jammed" is a road tile at 80% of its capacity or more. Each change of phase cost about 170 ms of traffic work per 8 ticks on golden-1 and about 470 ms on the big city while it settled (spread over frames, as traffic already is). Homes' access to work and shops barely moved (89 to 90 of 100 throughout).

What this says: a city-wide morning nearly triples jammed avenue tiles on golden-1, and the evening is no puzzle at all. A tide over the whole city makes the avenues that already jam worse everywhere at once, with nothing local to fix. That is a tax.

## Three ideas

### A. Each feel has its own trip mix (no clock) — recommended first
- **What the player sees:** the Traffic view looks different by neighborhood, all the time. Suburbs send more car commuters and nobody rides. A college town sends few cars and many riders, and people walk to campus. Nightlife and food streets *draw* trips from across the city, like a small attraction. Industrial areas are trucks.
- **What they can do:** the ordinary tools, aimed. An avenue out of the suburb, a station by the college, shops near the suburb so its shopping stays local, keeping nightlife off the through road.
- **Cost:** M (about the students prototype). One multiplier per home tile per market where trips are put on the road, read from Engineer 4's shares; nightlife and food streets as leisure and shopping doors. No new clock, nothing saved, no extra traffic passes, so no change in speed. Golden unmoved while off.
- **The owner's avenues:** mixed, and local. A suburb at the far end of a jammed avenue adds to it; a college town or a place with a station takes cars off. Not measured: it needs Engineer 4's map in the traffic step.

### B. An evening out, as a small recurring event — second, if A is liked
- **What the player sees:** every so often (a slow clock in game time: say one evening in each 30 game days, 2 real minutes at 1×, lasting a few days) nightlife districts fill up: a crowd market like a small stadium game, with the day and night picture following the same clock.
- **What they can do:** what they do for a stadium: stations, a second way in, parking the district away from the commuter avenue.
- **Cost:** M to L. It reuses the event market, but needs the saved clock, a door per nightlife district, and care that it never overlaps a fair, a game or a cruise. Each evening is two resettles (about half a second of spread work on a 190k city). Golden unmoved while off.
- **The owner's avenues:** a short, local peak on the roads into nightlife; elsewhere as today.

### C. A city-wide rush hour — not recommended
- **What the player sees:** all traffic rises and falls together on a slow clock.
- **What they can do:** only build every road for the peak.
- **Cost:** S (a scale per market by the clock). But see the table: it is the measured version, and it punishes the jam-prone avenues most.

## Recommendation

Build **A** behind `?debug=true` once Engineer 4's map is settled, and let the owner look at the Traffic view of their own cities. It gives each neighborhood a traffic character and a local fix, costs no speed, and needs no clock. Keep **B** for nightlife only, after A, as the one place where "quiet by day, packed in the evening" is worth a clock. Leave **C**.

Not done in this study: any measurement of A or B, phones, and how a suburb's "everyone leaves in the morning" reads without a clock (under A it is simply more commuters, all day).
