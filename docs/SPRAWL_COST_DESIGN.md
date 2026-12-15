# Sprawl should cost money: design proposal

*Status: option A built (owner's pick 2026-12-15: roads + a service reward, the tooltip names density) with ENG3's pick of target 0.115, slope 4, cap 3, plus +4 land value per service kind covering a home or shop; ENG3 tunes next. Code: `sim/sprawl.ts`, `BALANCE.sprawl`, `BALANCE.landValue.policeBonus` and the like. Originally a proposal (PM, 2026-12-14) for the owner to react to. Numbers in **[ENG3]** are placeholders until ENGINEER 3 measures them. Comment inline on `main`.*

## The problem
Money stops mattering after the first couple of months, and the cheapest, richest way to play is to sprawl low-density homes with utilities only and no services. That's the "Overland Park simulator" the owner doesn't want.

Evidence:
- **CITY-ONCALL's playtest** (#869, run 6): a farm town growing to 3.6k went from $25k to $418k. Cheap sprawl was held back only by political capital (PC), fires and traffic.
- **ENGINEER 3's lab** (3 scripted players, 800 days):

| Player | Bank at 3.6k | Daily surplus at 3.6k |
|---|---|---|
| Planner (services ahead of demand) | $22.7k | +$624 |
| Chaser (answers every request) | $75.3k | +$1,211 |
| **Sprawler (utilities only, no services)** | **$123k** | **+$1,458** |

After the opening, every play style is in profit every day, and costs never grow faster than income.

**Why sprawl is free today:** the only cost of spreading out is road upkeep, **0.04 a tick per road tile** (0.32 a day). 1,000 road tiles cost $320 a day against about $4k a day of income at 3.6k. Power and water travel along roads at no cost, and skipping services is paid for in PC, not money.

## Goals
1. **Density is the cheap way to grow; sprawl is a choice you pay for.** It's a trade-off, not a punishment: a sprawling city should still work and earn, just less.
2. **Small farm towns stay unpenalised** (owner, 2026-12-14). Nothing changes below about 2k people, which also protects the planner's one early squeeze (its bank bottoms out at $309 around 1.9k).
3. **Visible and explainable:** one Budget line the player can read and act on.
4. **Generic:** nothing tied to one country or region.
5. **Light to build:** a small engine change plus tuning, no new simulation.

## Options

### A. Road upkeep grows with roads per resident (recommended)
The city's road upkeep is multiplied by how much road it has for each resident, compared with a target density.
- `ratio` = **frontage road tiles** ÷ population, where frontage means road tiles beside a zoned lot.
- `mult` = 1 up to the target ratio, rising to a cap (e.g. 3×) for very spread-out cities. It fades in between 2k and 5k people, the same shape as regional cover.
- Road upkeep = base upkeep × `mult`.
- **Budget:** the "Roads" line shows the multiplier with a tooltip, e.g. "Spread-out streets cost more to maintain per resident. Denser blocks cost less."

Pros:
- One number and one formula, using code that already exists.
- The player can act on it: build denser, upzone, or remove dead-end roads.

Cons:
- Players must learn that density matters. The tooltip, and maybe a tutorial tip, has to carry that.

**Countryside caveat:** annexed country roads become real streets with upkeep (owner, 2026-12-14). Counting only *frontage* road keeps farmland roads out of the ratio, so annexing farmland isn't punished.

### B. A "utility networks" cost per tile served
Power and water cost money for each tile of network they reach. Pipes and wires run under the streets, so this is the same idea as A framed as utilities: a new Budget line, "Pipes and wires".
- **Pro:** it feels real, since sprawl does cost more pipe.
- **Con:** it's a second line saying what A says, and it doubles up with road upkeep.

### C. Service upkeep grows with residents served
- **Con:** it hits the planner and chaser, who build services, and **not** the sprawler. It's the wrong target, so not recommended.

### D. A money sink that grows with the bank (late-game TODO m)
- **Con:** it doesn't touch sprawl. Keep it as its own late-game item; it isn't the fix for this.

## Recommendation
Build **A**, framed in the Budget as "Roads", with these placeholder targets for ENG3 to measure and tune:

| | Planner | Chaser | Sprawler |
|---|---|---|---|
| Frontage road tiles per resident at 3.6k | 0.115 | 0.109 | 0.185 |
| Daily surplus at 3.6k, now → target | +$624 → about the same | +$1,211 → about the same | +$1,458 → **below the planner's** |
| Bank at 5k, target | unchanged | unchanged | no longer the richest |
| Lowest bank before 2k | $309 (must not drop) | $2.8k (must not drop) | — |

### Lab result (ENG3, 2026-12-15)
Measured on main 64da975 (after #925), with a local prototype in EconomySystem that was not committed. Runs are 128 map, seed 7, 400 days, real money. Frontage = a road tile the city owns with a zoned tile beside it (4-neighbour). The multiplier applies to street, avenue and highway upkeep only, not to rail or freeways.

**Road per resident.** Frontage / all road tiles per resident:

| | Planner | Chaser | Sprawler |
|---|---|---|---|
| at 2k | 0.128 / 0.178 | 0.129 / 0.179 | 0.197 / 0.257 |
| at 3.6k | 0.115 / 0.151 | 0.109 / 0.143 | 0.185 / 0.235 |
| at 5k | 0.105 / 0.136 | 0.100 / 0.131 | 0.185 / 0.231 |

Denser cities get denser as they grow. The sprawler stays at about 0.185.

**Baseline moved.** #925 (no police or hospital requests in a tiny town) made the chaser richer. It is now at +$2,159 a day and $160k at 3.6k, with a low before 2k of $10.3k (was $2.8k). The planner and sprawler are unchanged, within a few days.

**The formula as written barely bites.** The sprawler's ratio is only about 1.6× the planner's, so `clamp(ratio / target, 1, cap)` reaches about 1.6 and the cap never matters: cap 2 and cap 3 give identical results. The base is also small. The sprawler's road upkeep at 3.6k is about $270 a day (848 tiles × $0.32).

Adding a slope fixes that: `mult = clamp(1 + slope × (ratio / target − 1), 1, cap)`, faded in linearly from 2k to 5k.

| Variant (target / cap / slope) | Sprawler surplus at 3.6k | Sprawler surplus at 5k | Sprawler bank at 5k | Planner bank at 5k | Chaser bank at 5k |
|---|---|---|---|---|---|
| none (today) | +$1,396 | +$1,750 | $243k | $40.0k | $241k |
| 0.115 / 2 / 1 (as written) | +$1,307 (×1.33) | +$1,525 (×1.61) | $227k | $39.9k | $241k |
| 0.115 / 3 / 1 | same as cap 2 | | | | |
| **0.115 / 3 / 4 (pick)** | **+$1,104 (×2.08)** | **+$1,008 (×3.0)** | **$191k** | **$39.7k** | **$241k** |
| 0.115 / 5 / 6 | +$860 (×2.98) | +$402 (×4.63) | $144k | $39.5k | $241k |

In every variant the planner and chaser pay at most a few hundred dollars by 5k: the planner sits just above the target at 2–2.5k. Their daily surpluses at 3.6k and 5k don't change. Lows before 2k are unchanged, at $309 for the planner and $10.3k for the chaser, because the fade starts at 2k.

**Pick: target 0.115 (the planner at 3.6k), cap 3, slope 4.**
- The sprawler earns 21% less a day at 3.6k and 42% less at 5k.
- It's no longer the richest at 5k ($191k against the chaser's $241k).
- It's still clearly profitable.
- Roads become a visible ×2–3 line in the Budget.

**What A can't do: put the sprawler below the planner.** At 3.6k the two have about the same income ($3.9k against $4.0k a day). The gap is in expenses: the planner pays about $1k a day for the services the sprawler skips. Roads alone can't close that without a cliff: cap 5 and slope 6 still leave the sprawler at +$860, against the planner's +$624, and push it to +$402 at 5k. If "below the planner's" stays the goal, it needs a lever on going without services, not on roads.

Caveats:
- The scripted players don't react to money, so their growth is identical in every run. A real player would respond.
- Farm towns with annexed country roads weren't in this run.

Done means: in ENG3's lab and in a CITY-ONCALL playtest, sprawl at 3–5k is still playable and profitable, but earns less per head than a planner's denser city, and the Budget line says why.

## Interactions
- **Traffic impacts review** (TODO, on hold with the stadium fix): sprawl also makes longer trips. Do this proposal first, then check that the two together aren't a cliff.
- **Regional cover** (#918, #925): both fade in over the same 1k–5k band, so small towns stay gentle.
- **Districts revisit:** a later "dense neighbourhood" identity could show the saving.

## Questions for the owner
1. A, B, or both?
2. A cap of 3× for the most spread-out cities: too harsh, too soft?
3. Should the Budget tooltip name density outright ("Denser blocks cost less"), or leave the player to discover it?

## Build (if approved)
- **Engine:** S. The multiplier in EconomySystem, a frontage count kept in WorldIndex, balance knobs, tests.
- **ENG3:** M. Measure the three players, tune the target and cap, re-run the money curve.
- **ENG2 + HAIKU1:** the Budget tooltip in en, zh and ja.
- **CITY-ONCALL:** a playtest growing a sprawl town to 5k.

## Decided (owner, 2026-12-15)
- **Roads and a service reward.** Ship ENG3's road multiplier: `mult = clamp(1 + 4·(ratio/0.115 − 1), 1, 3)` on frontage road per resident, fading in from 2k to 5k people. Add a modest **land-value bonus for lots covered by real service buildings** (police, fire, school, hospital; regional cover doesn't count). Tax follows land value, so a well-run city earns its services back. This answers the lab finding that roads alone can't put a sprawler below a planner.
- **The tooltip names density outright:** "Spread-out streets cost more to maintain per resident. Denser blocks cost less."
- **Build:** engine (multiplier, frontage count, service bonus, Budget line); then ENG3 tunes, aiming for a planner that out-earns the sprawler per head at 3.6k–5k with no cliff, the early lows holding, and the chaser not running away; then a CITY-ONCALL playtest.
- **Option B** (pipes) is folded into A; **C** isn't built; **D** stays a separate late-game item.

## Lab result 2: tuning #929 (ENG3, 2026-12-15)
Measured on main dc32f79 (#929) with knobs overridden at run time. Runs are 128 map, 400 days, real money, **three seeds (11, 23, 7)**. One seed isn't enough: on seed 7 the planner's day-400 bank went from $157k to $173k at `serviceBonus` 34 and to $226k at 36, so a single run can't tell a real effect from noise.

"$/head" is the daily surplus per resident, averaged over every day the city spends between 3.6k and 5k. The bank is at day 400. Both are means over the three seeds.

| Setting | Planner bank | Planner $/head | Chaser bank | Chaser $/head | Sprawler bank | Sprawler $/head |
|---|---|---|---|---|---|---|
| Before #929 | $168k | 0.175 | $553k | 0.379 | $417k | **0.401** |
| #929 as shipped (slope 4, cap 3, fade to 5k; +4 a kind) | **$397k** | 0.302 | **$754k** | 0.506 | $267k | 0.289 |
| **Pick:** slope 6, cap 4.5, fade to 3.6k; per-kind bonus 0 | $168k | 0.175 | $553k | 0.379 | $116k | **0.136** |
| Pick, plus +1 a kind and `serviceBonus` 33 | $184k | 0.188 | $559k | 0.391 | $116k | 0.136 |
| Pick, plus +2 a kind and `serviceBonus` 31 | $207k | 0.195 | $557k | 0.406 | $116k | 0.136 |

**Against the targets, with the pick:**
1. **The planner out-earns the sprawler per head across 3.6k–5k on every seed.** The band averages, planner against sprawler, are 0.209 / 0.134, 0.176 / 0.143 and 0.141 / 0.131. At 3.6k it's 0.17–0.23 against 0.12–0.14, and at 5k 0.14–0.18 against 0.09–0.10.
   - **No cliff:** the sprawler's daily surplus peaks at about $850 at 2k, eases to $400–600 across 3.6k–5k (never below $375), and drifts to about $0 by 6.8–7k, where its bank goes flat. That is "money matters again" for a city that never builds services, and it arrives gradually.
   - **Each new resident still pays:** at the steepest point, one more resident adds at most about $0.71 a day of road upkeep, against about $1.08 a day of income.
2. **No new money for the planner or the chaser.** Both match "before #929" to within about $1k at day 400. Their road ratio stays under the target, so they pay nothing.
3. **Under 2k, nothing changes.** Lows before 2k are bit-identical to before #929: planner −$22 / $219 / $309 and chaser $9.6k / $10.9k / $10.3k. The seed-7 planner's $309 is one draw: seed 11's planner already dips $22 into debt on main today, before any of this, which is #924's early-game pressure.

**Why the service reward is off.** #929's +4 a kind on top of `serviceBonus` 35 gave the planner 2.4× its bank and the chaser 1.4×, the opposite of making money matter. Paying for a smaller reward with a lower `serviceBonus` still leaves the planner 9–23% richer by day 400, and it lowers the early lows (+1 / 33 gives the planner's lows as $35 / $132 / $202). The reason is that a young town has only one or two service kinds: it loses on the flat bonus before it gains on the per-kind one.

The sprawl cost alone already puts the planner ahead, so the per-kind bonuses ship at 0. The code, the Inspect line and a test that switches them on stay in place. If the owner wants a visible reward, it should fade in with population like the sprawl cost does (a small engine change), so small towns stay unchanged.

**Worth knowing: roads laid ahead of growth pay too.** The golden test city starts at 6.4k people with 0.146 frontage tiles a head. While its homes fill in it pays ×2.6 (×2.1 with #929's knobs), about $880 a day, and that falls to ×1 by about 8k as the ratio drops below the target. A player who grids out a district before it fills will see the "Roads" line rise for a while. That's arguably the intent, but the CITY-ONCALL playtest should watch for it. If it reads as unfair, the fix is to use peak population, or to count only frontage beside built lots.

Caveats: as before, the scripted players don't react to money, and farm towns with annexed country roads aren't covered here.
