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
