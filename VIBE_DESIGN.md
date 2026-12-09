# Vibe — Design direction

*Status: owner decisions 2026-12-09 (P1, TODO DESIGN a + y). Direction set; mechanics to design next. Not built.*

## Today
Each tile has three vibe values (egalitarian, green, planned), nudged by what the player builds (parks and trees, grid roads, even land values). Vibe tints buildings and feeds identity labels, but barely changes play. Owner, 2026-11-27: "if I wasn't the one designing this game, I wouldn't know what the heck vibe is and how it worked."

Neighborhoods (cells with trust and identity labels) exist only as a debug prototype; since 2026-12-09 they're hidden behind `?trust=on` until this work makes them useful.

## Decisions (owner, 2026-12-09)
1. **Vibe is a neighborhood's personality.** It decides what a district grows into and what it wants: it unlocks local buildings and landmarks and shifts demand. The player reads it from the district's label.
2. **Steered only through what you build.** No district policies and no extra UI; the city tells the story.
3. **Three axes, renamed as opposite pairs:**

| Axis | One end | Other end | Pushed by (first ideas) |
|---|---|---|---|
| Green ↔ Industrial | **Green** | **Industrial** | parks, trees, waterfront vs factories, pollution, freeways |
| Planned ↔ Organic | **Planned** | **Organic** | grid streets, avenues, services in reach vs winding streets, mixed small lots |
| Affordable ↔ Upscale | **Affordable** | **Upscale** | transit, co-ops, even land values vs high land value, big parks, low density |

A district reads like "Green · Planned · Upscale". (The old "egalitarian" is roughly Affordable.)

## What personality could do (to design next)
- **What grows:** each personality favors building styles and kinds. Green and Upscale grows garden blocks and villas; Planned and Affordable grows towers and co-ops; Industrial and Organic grows workshops and lofts. Vibe already tints sprites, so this extends the art system.
- **What residents want:** Green districts value parks more and hate pollution more; Upscale ones hate noise and value services; Affordable ones value transit and jobs in reach. This reshapes the land value weights per district.
- **Local landmarks:** some of the ~20 rung landmarks (LATE_GAME_DESIGN.md §1) could require or prefer a personality, e.g. the vertical garden city needs a Green district and the co-op village an Affordable one. This links vibe to the growth ladder and revives the parked "neighborhoods earn landmarks" idea.
- **Requests and events:** residents' requests follow personality (Green asks for a park, Upscale for quiet streets).
- **Trust (later):** neighborhoods remember what you did to them; personality shapes what angers them.

## Explaining it (TODO y)
- District labels on the map at district zoom, named by personality ("Leafy Heights"?).
- The vibe view's legend in plain words: what each end means and what pushes it.
- An Inspect line: "This district is Green · Planned · Upscale. It wants: parks, quiet streets."
- A tutorial step later.

## Next
The PM drafts the mechanics (which effects first, numbers for ENG3, art needs), with the owner reacting step by step. Engine and graphics are not started.
