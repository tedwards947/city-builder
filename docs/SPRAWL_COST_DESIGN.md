# Sprawl should cost money: design proposal

*Status: proposal (PM, 2026-12-14) for the owner to react to. Numbers in **[ENG3]** are placeholders until ENGINEER 3 measures them. Comment inline on `main`.*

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
| Frontage road tiles per resident at 3.6k | **[ENG3]** | **[ENG3]** | **[ENG3]** |
| Daily surplus at 3.6k, now → target | +$624 → about the same | +$1,211 → about the same | +$1,458 → **below the planner's** |
| Bank at 5k, target | unchanged | unchanged | no longer the richest |
| Lowest bank before 2k | $309 (must not drop) | $2.8k (must not drop) | — |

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
