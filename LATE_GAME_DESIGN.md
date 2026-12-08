# Late game — Design proposal

*Status: proposal for the owner to react to (PM, 2026-12-07). Nothing is built. Numbers are placeholders until ENGINEER 3's pace curve and 1M perf check come back.*

## The problem
The owner's playtest, 2026-12-07: 1.5 hours of play (about 4 game years) gave 40k residents, every capstone and the museum, on a Large map that was about **5% full**.

- **Every unlock ends at 40k.** Capstones open at 10k–40k (the University is last), the museum at 2k, the stadium at 10k. Only freeway points go on past that, at 80k and 120k.
- **A full Large map (512×512) is ~800k–1M residents** at the owner's density. Past 40k the other 95% of the map offers nothing new.
- **The late game is traffic management with nothing to aim at.** It's still fun, but the player isn't striving for anything.
- **Slowing everything down isn't the answer** (owner): it stretches the same content thinner. The game needs reasons to grow and reasons to go elsewhere on the map.

## Pillars
1. **A ladder to 1M.** There is always a next rung, and each rung gives something you can see and use.
2. **Peaks, not just a slope.** Big moments with a deadline and a payoff break up the long build-out.
3. **Land isn't all the same.** Some places are worth reaching for, so expanding is a choice, not just "more of the same".
4. **Traffic management is the means, not the goal.** Late-game goals should *use* the transit and freeway game the owner enjoys.

## 1. The growth ladder (city titles)
Population rungs, each with a title, a toast and a reward. The current unlocks stay where they are; the ladder carries on past them.

| Rung (placeholder) | Title | Reward ideas |
|---|---|---|
| 1k / 5k / 10k | Village → Town | Today's early unlocks (unchanged) |
| 20k–40k | City | Today's capstones, the first freeway points (unchanged) |
| 80k / 120k | Big city | Freeway points 3–4 (exist). New: a festival event (§2) |
| 250k | Metropolis | Expo bid (§2), a new transit tier (e.g. tram or monorail: TBD), more PC headroom |
| 500k | Megacity | Olympics bid (§2), a top-tier landmark |
| 1M | World city | A one-off title moment and a permanent landmark |

- **"Bigger than…" milestones:** light flavour between rungs ("your city is now bigger than Reykjavík… than Lyon… than Lisbon"). Cheap, shareable, a reason to hit the next number. Real city populations only, with no branding.
- **Rungs need a check on play pace** (ENGINEER 3's pace curve) and on **performance** (the 1M check). If 1M isn't playable on a MacBook Air, the ladder tops out lower.

## 2. Big events with deadlines (owner: "love 3")
Once the city reaches a rung, it can **bid** for an event. Winning gives a few game years to meet targets; meeting them pays off big.

- **Festival (≈100k):** the small one, to learn the pattern. For example, within 1 game year: a stadium, X tiles of park near it, the stadium's event trips not jammed.
- **World Expo (≈250k):** within 2–3 game years: an Expo site (a big temporary building that becomes a landmark), N visitors a day in by rail, freeway and airport, a hotel or shopping district, transit capacity to the site.
- **Olympics (≈500k):** within 3–4 game years: the stadium plus a village (homes that become a neighbourhood afterwards), several venues spread across the city, the city's traffic holding up on event days.

**How it plays:**
- **The bid** costs PC (it's a political choice) and money. The player chooses when to bid; missing nothing by waiting.
- **The deadline** is in game years with a visible countdown (a quest-log card). Each target shows progress.
- **Payoff:** a tourism boom (visitor spending), a permanent landmark, a land value lift around the site, PC.
- **Falling short:** the event still happens but goes badly. Smaller payoff, a PC hit, a toast the press would write. Never game over.
- **Event days:** the existing stadium event market (the `event` traffic market) is the seed. Event-day traffic is the test: the player plans transit for a crowd.

**Why this first:** it reuses what exists (stadium events, visitor traffic, regional points, PC, the quest log, toasts), it gives the late game peaks, and it makes traffic management a goal.

## 3. Places worth building in
Today one patch of land is as good as another, so there's no reason to reach far. Ideas, to choose from:
- **Scenic land:** coast (waterfront now shipped), hills or mountains: a land value and tourism bonus.
- **Resources:** ore or forest unlock better industry (higher-level factories) only when built on or near.
- **Fertile land:** farms that feed the city (a new zone or building type: bigger).
- **Natural harbours:** the only places a big port or the Expo's waterfront site fits.
- **The core fills up for real:** dense land in the centre maxes out, so growth past a point *has* to go to suburbs joined by transit. Check first whether this already happens (ENGINEER 3).

Needs terrain work in map generation; sizes depend on the pick.

## Parked
- **Neighbourhoods earn their own landmarks** (idea 1): areas grow a character (arts quarter, student district, harbour, tech park) and unlock their own landmarks when they meet conditions. Scales with map size. The owner wants to think more first.
- **A second town on the same map** (idea 4): fun, but XL, because towns would need their own budgets and much else. Later.
- **Eras** (new styles, transport and expectations by decade, with old districts dating): the big long-term arc; XL.
- **Commuters growing the population:** check first whether commuter-heavy cities have unfilled zoned homes (ENGINEER 3).
- **Capstones earned, not just bought** (a condition plus money, e.g. Police HQ needs 4 stations and low crime): possible pacing tweak once the pace curve is in.

## Next steps
1. **ENGINEER 3:** the pace curve (real minutes to each milestone) and the 1M perf check on a full Large map. On ENGINEER 3's machine, not the owner's.
2. **Owner:** react to §1–§3: rung numbers and rewards, which events, which kinds of place.
3. **Then:** a build plan for the festival as the first event (engine), the titles and "bigger than" toasts (small, graphics/ENG2), and §3 after a terrain spike.
