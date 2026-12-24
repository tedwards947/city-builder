# Vibe — Design direction

*Status: owner decisions 2026-12-09 (P1, TODO DESIGN a + y). Direction set; mechanics to design next. Not built.*

## Today
Each tile has three vibe values (egalitarian, green, planned), nudged by what the player builds (parks and trees, grid roads, even land values). Vibe tints buildings and feeds identity labels, but barely changes play. Owner, 2026-11-27: "if I wasn't the one designing this game, I wouldn't know what the heck vibe is and how it worked."

Neighborhoods (cells with trust and identity labels) exist only as a debug prototype; they were removed for 1.0 on 2026-12-24 (shelved; last main commit with the code: `0994c583`).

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

## Mechanics (owner, 2026-12-09)
The owner rejected "numbers" effects (residents wanting different things, landmark requirements, personality-driven requests): "none of these make sense" / "wouldn't be fun". Vibe should have gameplay, but fun gameplay. Chosen:

1. **What grows looks different (visual).** A district's buildings follow its personality. First proposal for the art: three contrasting style sets for R/C levels 1–3: **Leafy** (garden blocks, green roofs), **Industrial-chic** (brick lofts, warehouse conversions), **Upscale** (glass and stone). Planned ↔ Organic changes lot dressing and street furniture, not buildings. Grow to more combinations later. (Art through the two gates; no paid images without the owner's OK.)
2. **Districts become destinations.** A district with a strong identity (a leafy quarter, a gritty arts district, a posh high street) draws visitors from across the city and from outside. It's a traffic magnet the player created by how they built, not by placing one building. Visitors spend money, need transit and roads, and feed city fame later.
3. **Personality mini-events.** Strong districts throw their own small events: a farmers market (Green), an art walk (Industrial), a gala (Upscale). Short crowd surges in different parts of town, like stadium days spread around the city. Built on the event framework (the heatwave's), with a light card or just a toast.
4. **Rare buildings sprout.** Keep a district strongly one way for a while and a rare growable appears on its own: a community garden or eco-tower (Green), a maker space or craft brewery (Industrial), a boutique hotel (Upscale). Discovery and collecting, like landmarks you earn by cultivating; each a small destination of its own.
5. **Named districts on the map** (owner): at district zoom, a label like "Leafy Heights" with its traits, and a plain-words Inspect line.
6. **Strength: noticeable but not punishing.** Ignoring vibe never hurts a city; leaning into it rewards you with visitors, events and rare buildings.

**Dropped:** personality-specific resident wants, landmark requirements, requests by personality, and districts pushing back (protests).

**Open:** how strong is "strong" (thresholds and how long a district must hold); which visitors count toward existing visitor caps; how often mini-events fire; the list of rare buildings per personality (a few each to start); district names (generated from traits plus map features?).

**Build order (proposal):** named districts + identity strength (engine, small) → destinations (engine; visitor traffic exists) → mini-events (engine, on the framework) → rare buildings (engine + graphics art) → style sets (graphics, art-heavy, can run in parallel).

## Built so far
- **Named districts + identity strength** (engine, 2026-12-09/10; `sim/districts.ts`, AGENT.md "Named districts"; debug-only until the labels and reviewed names are in): districts are drawn by vibe as groups of 4 × 4-tile patches, edited once a game month with hysteresis and saved, so borders are stable and names stay on their anchor lot; land that is too small, too mixed or too empty has no district. Traits (each end checked against the city), a strength number, Historic when most lots are established (display only), a saved, seeded, unique name from `src/data/districtNames`, an Inspect line, and a stability probe for ENGINEER 3. Map labels and outlines are graphics'. Nothing in the simulation reads districts yet.

- **The Affordable ↔ Upscale layer reads home values** (engine, 2026-12-10; `sim/vibeTargets.ts`): a tile's target is the land value of the homes around it against the city's median home (30% cheaper or pricier is the full lean). Before, the layer measured how even home values were, which said nothing about high or low. The vibe view's legend says Affordable / Upscale. Golden re-recorded once (owner OK): only this layer moved.

- **The Vibe view shows the districts** (graphics, 2026-12-24, owner's pick A of `review/vibe-districts`; `render/districtMap.ts`, `ui/districtLine.ts`): each named district filled with the colour of its character (Leafy, Industrial, Upscale, Affordable), its name over the pins, and one Inspect line saying what stands out and why, from the game's own counts. Planned / Organic is not shown (display only: it was the strongest lean nearly everywhere). No names on the plain map, and no separate Districts view. Players keep the old tint until `BALANCE.districts.enabled` is on (engine: `minLots` 75 if ENG3's border sweep passes). To back out: `VIBE_VIEW.districts = false`; the old tint, its key and the old Inspect row are removed in a later PR, once the owner has played with it. Open: a reason for Upscale / Affordable beyond "worth more / less" (with engine).

## Explaining it (TODO y)
- District labels on the map at district zoom, named by personality ("Leafy Heights"?).
- The vibe view's legend in plain words: what each end means and what pushes it.
- An Inspect line: "This district is Green · Planned · Upscale. It wants: parks, quiet streets."
- A tutorial step later.

## Next
The PM drafts the mechanics (which effects first, numbers for ENG3, art needs), with the owner reacting step by step. Engine and graphics are not started.
