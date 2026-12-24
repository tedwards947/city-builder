# Disasters — Design

*Status: **shelved** (owner, 2026-12-24): removed from the game for 1.0, to revisit later.*

**Where the code is.** The heatwave was built (the happenings framework, its scheduler, New City's setting, quest-log cards, toasts, heat haze and sound). The last `main` commit that still has it is `9afd3a33`. Unmerged work is on two branches, kept on purpose: `engine-storm` and `sound-heat-sketches`.

**If it comes back:** saves made while it existed may hold `happenings`, `happeningResults`, `nextHappeningId`, `disasters` and `disasterNotBefore`. The game now ignores them, so don't reuse those names with a new meaning.

*Below: the owner's decisions of 2026-12-09, as they stood.*

## Decisions (owner, 2026-12-09)
- **Both kinds, on a difficulty slider:** pressure crises (stress your systems, with a forecast) *and* destructive disasters (damage you rebuild). Owner: "some men just want to watch the world burn".
- **Only on a setting:** off by default. The player turns disasters on (and sets the slider) at New City. Existing saves stay off.
- **The first four:** heatwave, flood, storm / blackout, riot.
- **Fits the event framework** (LATE_GAME_DESIGN.md §2): a forecast or warning card, live targets, a scorecard, an outcome toast. Disasters are the "handle a problem" side of events.

## The slider (proposal)
| Setting | What happens |
|---|---|
| Off (default) | No disasters. |
| Mild | Pressure only: no buildings destroyed. Long warnings. About one every 2 game years after 20k. |
| Normal | Pressure plus light, local damage (a flooded block, a spreading fire). About one a game year. |
| Harsh | Bigger damage, shorter warnings, more often. For players who want to watch it burn. |

## The four
1. **Heatwave** (pressure). Warning 10–20 days. For 15–30 days water and power demand rise 30–50%, sickness rises away from parks and water, beaches and the lido crowd. Harsh: fires start more easily. Scored on shortage days and extra sickness.
2. **Flood** (pressure → damage). Storm surge or river flood on low waterfront land. Ties to the waterfront bonus: prime land carries risk. Defences: parks and beaches by the shore soak it; a flood wall or levee to build (new piece). Damage: flooded tiles stop working for some days; Harsh can destroy buildings.
3. **Storm / blackout** (pressure → damage). Rain slows traffic; wind knocks out a power plant or a stretch of the grid for some days. Backup capacity and a spread-out grid pay off. Harsh: storm damage to buildings.
4. **Riot** (pressure → damage). Builds where trust is low, crime high and police thin, often after a big demolition, high tax or a jammed, unhappy district. Warning signs first (protests, a falling trust readout). Police coverage, parks, lower tax and fixing the grievance calm it. Damage: shops close, fires in the worst blocks on Normal/Harsh; a PC and trust hit. Ties into PC and neighborhood trust.

## Open questions
- Exact numbers per slider level (ENG3 to tune; fun to resolve, never a wipe-out except on Harsh).
- New pieces: flood wall or levee; an emergency services or disaster response building?
- Does insurance or a disaster fund exist, or does the player pay to rebuild?
- Visuals: rain, heat haze, flood water, protest crowds (graphics; no paid art without the owner's OK).
- The riot's tone: keep it game-like and about the city's choices (trust, tax, demolition), not real-world groups.

## Order (proposal)
The event framework (P2 list) is shared, so the first disaster can come with it, or the framework can come forward. Suggested first: **heatwave** (pressure, no new pieces), then storm / blackout, then flood (needs the wall), then riot (needs the trust tie-in).
