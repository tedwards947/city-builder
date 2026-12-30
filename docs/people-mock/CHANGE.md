# How neighbourhoods change: a stand-alone study

*Balance Lab, 2026-12-30. Built on the PM's mock in this folder (`mock.ts.txt`, `feel.py.txt`). No game code. Throwaway like the mock: the code here is `.txt` so the build never sees it.*

**The question.** Factories close, artists move in, it gets cool, techies follow, land values climb, the artists leave and start again somewhere else. Can that happen by itself in some places and not in others, at a pace a player sees, with most of the city calm?

**Short answer: yes.** It takes **two saved numbers per 4×4 area** on top of the mix the design already keeps, and **six rules**.

**What a player would see at 1×** (a game year is 24 real minutes; all minutes below are real minutes):
- **Each change takes about an hour.** Hipster to Post-gentrified takes a median of 52–74 min across the cities that change by themselves. When factories close, the area nearby turns Hipster within the month and completes in a median of 78 min.
- **About 1% of places change feel a year.** That's the average over 15 game years with nobody building, against a limit of 5%. The worst single year on any real or lab city is 2.6%; the city zoned in long strips reaches 4.9%.

## 1. The rules, and what an area remembers

Each 4×4 area keeps:

| Saved | What it is |
|---|---|
| The mix (8 shares) | Already in the design |
| **Scene** (one number, 0–3) | How known its art scene is. It grows while artists are concentrated there and fades once they've gone. |
| **Done up** (one number, 0–0.8) | How much nicer its homes have become. It adds to the area's quality, which is the game's land value: this is "land values climb". |

**Rent is not saved.** Each game month it settles so that as many people want each area as it has room for (12 rounds from last month's rents, about 30,000 small sums on golden-1). On load it is worked out again.

The rules:
1. **Who wants to live where.** The mock's likings, with "rent" now the settled rent. Each group minds rent by its own amount: artists most (1.8), then working families (1.5), students (1.2), shopkeepers (0.9), singles and comfortable families (0.5), techies (0.35), the wealthy (0.3). The mock's "good homes" (techies, comfortable families, the wealthy) now read quality: land value plus done up. City totals stay fixed, as in the mock.
2. **People move slowly.** About 42% of an area's residents could move in a game year, at a rate of 0.55 a year.
3. **The scene grows where artists cluster.** It grows while the artists in and around an area are more than 7.5% of its residents, and fades at 30% a year. It can't go negative.
4. **Artists like a new scene and go off a famous one** (+2.5·scene − 0.9·scene²). **Techies like any scene** (+0.8·scene). This is what makes artists move on. Without it everything settles into a fixed mix and nothing happens.
5. **Homes are done up while techies or the wealthy are arriving,** not merely while they live there. All homes age, at 20% a year. Without the "arriving" part, a gentrified place stays rich forever and the story happens once and stops.
6. **Artists see old industry, working or closed.** Closed factories stay standing as lofts (the game's abandoned industry). Everyone else minds only the working ones.

**Feel**, the PM's `feel.py` with three changes:
- **Post-gentrified** = (techies and the wealthy, less working families) × done up, minus artists. This is the history the design asked for: Post-gentrified needs the area to have been done up.
- **A feel changes only when another beats it by 0.17.** Without this margin, areas flicker between two feels.
- **Each area reads a tighter neighbourhood** (blur 0.5 areas instead of 1). With the mock's blur, a block that is 60% artists shows as everyday.

**A fixed quirk per area.** Each area gets ±0.15 on each group's liking, worked out from its position (a hash), so it is never saved. Without it, identical areas move in lockstep (see §5).

All the numbers are in `change-params.json`. The model is `change-sim.mjs.txt`.

## 2. Pace

These runs start from a loaded city settled at rest, and nobody builds. Each line is 15 game years (6 real hours). Neighbouring areas that change together count as one change.

| City | People | Changes after the first year | Each takes (median, range) | Areas changing feel a year (average, worst) | Done up at most (areas) |
|---|---|---|---|---|---|
| golden-1 | 36k | 7 | 64 min (28–92) | 1.1%, 2.2% | 4% |
| smallercity | 13k | 3 | 56 min (54–80) | 1.5%, 2.6% | 4% |
| Generated grid | 43k | 4 | 74 min (56–98) | 0.8%, 1.4% | 3% |
| Generated suburban | 33k | 2 | 92 min (84–92) | 0.5%, 1.0% | 3% |
| Lab grid | 15k | 4 | 62 min (42–64) | 1.2%, 2.6% | 10% |
| Lab long strips | 13k | 5 | 62 min (42–88) | 2.5%, 4.9% | 7% |
| Lab, no industry | 17k | 4 | 74 min (50–104) | 1.1%, 2.0% | 5% |
| Lab small town | 1.6k | 1 | 88 min | 0.7%, 2.4% | 5 of 42 areas |

- **Most self-started changes are small,** 1–2 areas (one or two blocks), along the edge of the factory districts. When factories close, the change covers the neighbourhood: 3–21 areas end up Post-gentrified (pictures below).
- **The city's overall feel barely moves.** After 15 years no feel's share has moved more than 4 points on any city. Post-gentrified ends at 0–5%.
- **A loaded city starts calm.** In the first game year 0–3% of areas change.
- **The dial for pace is the moving rate (rule 2).** At ±20% the median change takes 42–72 min. Nudging any other number ±20% keeps every change within 34–74 min and every year under 4%. The one fragile number is the artists' liking for a scene: 20% less and golden-1 stops changing by itself.

## 3. No runaway, no flip-flop

**Nothing ends up rich.** Over 30 game years (12 real hours), done-up areas peak at 3–10% of a city (12% in the small town, 5 of its 42 areas) and then fade as homes age. On golden-1 the artists keep moving round the same old-industry belt the whole time: 39–87% of them live in a scene in any year.

**Mostly no flipping back.** Some areas do turn Hipster again within 5 game years (2 real hours) of turning Post-gentrified:

| City | Areas that flip back, in 30 years |
|---|---|
| golden-1 | 7 of 404 |
| Generated grid | 6 |
| Every other city | 0–3 |

That's the trade for the per-area quirk: without it golden-1 has 1, but strips go in lockstep.

**There is always somewhere cheap.** Rent settles around the city's average, so a cheapest quarter always exists. Building can't make everywhere expensive. Whether there's a cheap place by old industry depends on the map; artists who find none choose cheap places with shops and a station instead.

**No industry.** The lab city with no industry still gets Hipster areas, never more than 3 at once, and 4 complete changes in 15 years at 50–104 min each. The scene and its rules don't need factories; they only make a place more likely.

## 4. What the player can do

I tested each of 13 factory clusters in 7 cities, each on its own (`change-leverBatch.mjs.txt`): the factories close at year 1, alone or with one more thing the player builds in the same place at the same time. Over the next 9 game years:

| What else is built | Complete changes | Hipster to Post-gentrified (median) | Areas left Post-gentrified |
|---|---|---|---|
| Nothing (the factories just close) | 12 of 13 | 78 min | 147 |
| A station | 12 of 13 | **64 min (faster)** | 150 |
| A park | 12 of 13 | **88 min (slower)** | **75 (half)** |
| More homes (towers) | 12 of 13 | 64 min (faster) | 174 |
| One factory block kept working | 13 of 13 | 74 min | 142 |

- **Nothing stops it.** "Slow it, not freeze it" comes out of the rules without any special case.
- **A station speeds it up.** Techies want stations.
- **A park slows it, and leaves half as many areas done up,** because comfortable families take some of the homes.
- **Towers speed it up.** Singles and techies like them. This may surprise players.
- **Factories closing is the strong lever.** It starts a change within the month in 12 of 13 clusters. The one that didn't start (golden-1's western cluster) is far from anything techies want, and stays as it was.

## 5. What goes wrong

- **Small towns** (1.6k people, 42 areas) hardly change: one change in 15 years. I'd leave it that way; a town that small reads as one place.
- **A uniform grid** works, but more of it gets done up (10% at most, the most of any city), because many areas are equally good.
- **Long strips are the worst case.**
  - Without the per-area quirk, every area on a strip is identical and they move together: 18 areas turned Hipster in the first year, 7.1% of areas changed in one year, and changes took 34 min.
  - With the quirk: 4.9% in the worst year, 62 min per change, and up to 14 Hipster areas at once. Still the busiest of the eight cities.
- **The weights are the mock's.** The groups' likings are the PM's hand-made guesses. The scene and done-up numbers were tuned by a search on five of the cities (golden-1, the two generated cities, lab grid, lab strips) and checked on the other three.
- **Lofts fill at once.** When factories close, the lofts fill immediately in this model, so Hipster comes within a month. In the game, homes grow over days, which would add a little time.
- **Nothing here uses crime, education or anything that could denote race.**

## Recommendation

**Keep the scene and done-up as the only new saved numbers, and settle rent every game month.**
- Artists go off a famous scene (rule 4).
- Homes are done up only while richer people are arriving (rule 5).
- People move at 0.55 a year (rule 2), the one dial for pace.

The PM's slow-it-don't-freeze-it idea then falls out of the rules: a park is the visible way to slow it, and a station the way to speed it up.

## Pictures

One map a game year (24 real minutes), each 4×4 area coloured by its feel.

**golden-1: the factories by the station close at the start (ringed).** Hipster through year 4, Post-gentrified from year 5:

![golden-1, factories close](change-golden1-factories-close.png)

**Generated grid city, nobody builds.** A Hipster edge by the factory district turns Post-gentrified in years 3–7, while a new Hipster spot starts just south of it:

![Generated grid city](change-gen40k-by-itself.png)

Also here: `change-golden1-by-itself.png` (quiet: single areas change in the south, by the factory block) and `change-labStrips-by-itself.png` (the worst case).

## Files

| File | What it is |
|---|---|
| `change-export.ts.txt` | Exports each area's surroundings from a city (a vitest probe, like `mock.ts.txt`). It also grows the four lab cities. |
| `change-sim.mjs.txt` | The model |
| `change-levers.mjs.txt` | Changes for the things a player builds |
| `change-score.mjs.txt`, `change-episodes.mjs.txt`, `change-leverBatch.mjs.txt` | The measurements |
| `change-render.mjs.txt` | The picture strips |
| `change-params.json` | The recommended numbers |
