# Road hierarchy (prototype)

Owner 2026-12-06, option A. **On only with `?debug=true`** (`BALANCE.roads.hierarchy.enabled`, set in `main.ts`). Shipped play is unchanged. Code: `src/sim/roadHierarchy.ts`, read by `LandValueSystem` and `ZoneGrowthSystem`.

## The problem

Streets were strictly worse. An avenue costs 5× and carries 4× for 3× the upkeep, it is faster, and money stops mattering early. Road class had no effect on land value, noise or happiness.

The Balance Lab found it was worse than that. Land value's jam penalty (`landValue.congestionPenalty` × the highest congestion within 2 tiles) counts how *full* a road is, not how much traffic it carries. A street full with 20 trips cost the homes beside it as much as an avenue full with 80 (up to −89). Turning every street into an avenue raised home land value by 23 in golden-1 and by 36 in gen-s1-t20000.

## The rules (`BALANCE.roads.hierarchy`)

- **Busy is trips.** An avenue or highway tile's busyness is its load × its capacity / `busyVolume` (80), × `highwayMult` (1.5) on a highway, capped at 1. A street is never busy.
- **Homes like quiet streets.** A home whose road access is streets only gets `quietBonus` (10) × (1 − the noise it feels).
- **Busy roads are noisy.** A home feels the busiest avenue or highway within `reach` (2) tiles, at weight 1 beside it and ½ two tiles away, and loses `noisePenalty` (12) × that. A quiet avenue barely hurts; a jammed one does. This is a mild version of freeway nuisance.
- **Shops like busy roads.**
  - A shop beside a busy avenue or highway gets `shopBonus` (18) × how busy the road is.
  - A shop with no busy road beside it loses `quietShopPenalty` (16) × (1 − busy): no passing trade.
  - Shops feel only `shopJam` (0.25) of the jam penalty, because traffic is their customers.
- **Jams count trips.** In the jam penalty a street's congestion counts `streetJamShare` (0.5). Avenues and highways count as before.
- **Growth.** The same quiet, noise and busy numbers scale the growth chance:
  - homes grow up to `homeGrowth` (15%) faster when quiet and up to 15% slower at full noise;
  - shops grow up to `shopGrowth` (20%) faster beside a busy road.
- **Industry is indifferent.** Its tax does not read land value. Highway reach for trucks was not added.

## Lab (2026-12-06; hierarchy on vs off)

Planned grid: a fresh 128 map with 2×2 superblocks ringed by avenues, streets every 3 rows inside, homes inside, shops on the avenue ring and an industrial strip. It runs 120 days.

| | Homes inside, land value | Shops on the ring | Income a day | Congestion |
|---|---|---|---|---|
| Grid, off | 77 | 65 | 7,652 | 122 |
| All-avenue, off | 112 | 92 | 9,329 | 62 |
| **Grid, on** | **118** | 110 | **9,787** | 123 |
| All-avenue, on | 109 | 108 | 9,477 | 61 |

With the hierarchy on, the planned grid beats the all-avenue town for its homes (+9 land value) and for income. Its traffic is unchanged, because the hierarchy does not touch routing. Levels barely differ at 120 days (1.30 vs 1.27): levels are held back by services, education and demand, and the growth factor is gentle.

Saved cities, 60 days (land value; income and net a day):

| City | Off | On | All-avenue on |
|---|---|---|---|
| golden-1 | homes 90, shops 83; 48,205 / −2,145 | homes 110, shops 120; 54,129 / +3,791 | homes 111, shops 122; 54,518 |
| fullcity | homes 118, shops 109; 92,634 / +3,618 | homes 118, shops 131; 95,241 / +6,225 | homes 118, shops 131; 95,200 |
| gen-s1-t20000 | homes 66, shops 62; 42,286 / +17,883 | homes 109, shops 122; 49,942 / +25,528 | homes 99, shops 124; 49,006 |

- Homes on streets only vs homes on an avenue, with it on: golden-1 121 vs 95, fullcity 134 vs 117, gen-s1 113 vs 84.
- Shops on an avenue vs on streets only: golden-1 121 vs 118, fullcity 132 vs 121, gen-s1 122 vs 124 (level).
- Nothing crashes. Value rises where streets were punished for jams: income +12% in golden-1, +3% in fullcity, +18% in gen-s1. Population is unchanged within 0.5%.
- All-avenue cities stay where they were (golden-1 all-avenue: 54,027 off, 54,518 on).
- To soften the rise, raise `streetJamShare` toward 1 or `shopJam` toward 1. With `streetJamShare` 0.65 and `shopJam` 0.5, golden-1 earns 53,261 and the grid's homes are 112.

Cost: the land value pass takes +2–4 ms with it on (fullcity 2.5 → 4.6 ms; golden-1 4 → 7–8 ms). It runs every 4 ticks.
