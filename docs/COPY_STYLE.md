# Copy style guide

How player-facing text in Concretta should read. Strings live in `src/i18n/locales/en.ts` (keys typed in `src/i18n/types.ts`). Code reaches them through `t('ui.…')`. Never hand-write player text in `src/`; the only exceptions are developer-only debug views.

Drafted 2026-12-01 from an audit of the whole locale. Written to be applied; the owner can change any rule here.

## Voice

- **Plain and direct.** Say what the player can do, what is wrong, and what to do about it. "Build a school nearby" beats "a school is needed in the vicinity".
- **Second person for advice**, third person for state. "Build a park nearby" (advice); "Homes here are far from shops" (state).
- **Neutral for warnings and tooltips, playful for the rest** (owner, 2026-12-01). Warnings and tooltips state the fact and the fix, no jokes. Toasts about city life, the tutorial and the title can have the game's voice, as long as they stay clear. Examples: "No road beside it: build a street or avenue." (warning) vs "This lot is off the map. A street beside it will fix that." (playful).
- **No jargon the player never sees in the UI.** Internal words (tick, interval, threshold, distress) need a plain-language gloss on first use, or should not appear. *Neighborhood trust* and *identity* become player terms when the PC redesign ships (PC_DESIGN.md). Gloss them in the tutorial and the vibe and neighborhood views (TODO y), but don't avoid them.

## Terms (one word per thing)

| Concept | Use | Do not use |
|---|---|---|
| Building or zone level | **level** (prose), `level 2 of 3` (header) | `Lv`, `lvl`, `tier` |
| Political capital | **PC** next to a number (the HUD, the cursor price, Inspect rows, toasts: "12 PC"); **political capital** in full in prose that explains it (tutorial, tooltips that define it) | "Pol. capital", "Pol. Capital" |
| Time | **day** (game time shown to players); **quarter** for 90 days (the felt-tax window, owner 2026-11-29). Use ticks only in developer views | "tick" in player copy, "/tick" |
| Remove a building | **Bulldoze** (verb), **bulldozing** | Clear, Demolish, Demolition |
| Spelling | **American** (neighborhood, center, harbor, color); owner decision 2026-12-01 | British forms ("neighbourhood", "centre"), mixed spellings in one file |
| Roads | **street**, **avenue**, **highway** (the starting road link to the region), **freeway** (raised, unlocks at 20k), **ramp**, **freeway end** (the 2×2 piece that brings a freeway down to a road); interchange names as the toolbar gives them | "motorway", "interstate", "expressway" |
| Zoned parcels | **lot** for a merged 2×2 site; **tile** for a grid square | "tiles" when the player means buildings |

## Formats

- **Numbers:** plain digits with thousands separators (4,200), units after the number (4,200 MW, 1,250 units). Money: `$` before the amount ($2M).
- **Rates:** per day only. Write `/day` in labels and number rows ("Upkeep: $120/day"), and "a day" in sentences ("Saves $2,400 a day"). Never per tick (TODO UI COPY 18).
- **Warnings:** one line, starting with the problem: "No road beside it: build a street or avenue." Use ✗ for a blocker (the action can't happen) and ⚠ for a heads-up you can ignore. Do not mix the two for the same kind of message.
- **ALL CAPS:** short tags for states the player can see on the map (ABANDONED, ON FIRE!, FULL), and blocking warnings that stop an action (NO ROAD BESIDE IT, NO POWER). Everything else is sentence case. Check blocking warnings in game for legibility at phone width.
- **Lists of requirements:** a count first, then the list: "2 of 5 missing for level 2: Road access, Power coverage".
- **Terminal punctuation:** full stop on a sentence; none on a label, a button or a single-line tag.
- **No leading or trailing spaces** in a string. Join pieces in code, not with padding.

## Descriptions

- **Tooltips:** one sentence for what it is, one for what it does, at most about 25 words (owner, 2026-12-01). Put how-to instructions in the tutorial or in the Inspect text, not in the tooltip.
- **Numbers in tooltips** come from the balance data, not typed in. Use `balance.ts` (mark placeholders as such in the code, not the player's text).
- **Do not promise** what the game does not do yet.

## Level-up and growth copy

The growth panel must always answer three questions in order: *am I growing, what is holding me back, what would fix it.*

1. Growing or not, in one line: "Growing", "Fully developed", or "Stuck: needs {what}".
2. The gap, as a count and a list: "2 of 5 missing for level 2: Road access, Power coverage".
3. The chance, in plain words: "All needs met. Chance to grow at each check: about 40%". Never "interval" or "chance/interval".

When a requirement names a service, say what closes the gap ("A school nearby helps"), not the stat ("education below 50").

## Checklist before merging a string change

- [ ] zh and ja strings are added or updated in the same PR (ask HAIKU1, `city-builder-06`, if you can't translate it well; terms per `docs/LOC_GLOSSARY.md`). No player text built by joining strings in code.

- [ ] Key exists in `en.ts` and `types.ts`, and nothing unused is left behind.
- [ ] Follows the terms table (no `Lv`, no "tick", American spelling).
- [ ] No leading or trailing spaces; caps only for state tags.
- [ ] Any test that matched the old wording is updated in the same PR.
- [ ] Read it at phone width in the game, next to the thing it describes.
