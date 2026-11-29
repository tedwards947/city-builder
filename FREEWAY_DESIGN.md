# Freeways: Design

*Status: **designing, not building** (owner, 2026-11-29: "let's delay building but let's keep talking about it"). Engine's estimate is below; it needs redoing for the raised-only model.*

## Why
The owner wants a road class above the highway: a freeway or interstate, 2 tiles wide, showing two-way traffic, carrying about 3× a highway's traffic at a higher speed (ENGINEER 3 tunes it). Roles become clear: the street is local, the avenue is the main road, the highway is the fast surface road, and the freeway is the express network you join only at ramps.

## Decided (owner, 2026-11-29)
1. **Raised only.** Freeways run on their own level above the city, like elevated rail, passing over streets, rail and water with no junction. No ground-level freeway in v1 (it would be blocked by every road it meets).
2. **Access only by placed pieces.** Limited access is a visible object, not a hidden rule.
3. **Explicit interchange pieces, placed like buildings** (not auto-generated nests or auto-built cloverleafs). Each has a fixed footprint, rotations and hand-drawn art, and reuses the building pipeline: placement preview with price, PC and trust for displaced homes, bulldoze, undo.

| Piece | Joins | Character |
|---|---|---|
| Ramp | freeway to the road beside it, one direction | small, cheap |
| Diamond | freeway over a crossing avenue or highway | compact; traffic queues at the signals on the crossing road |
| Cloverleaf | freeway to freeway, or a busy highway | big, expensive, free-flowing |
| Trumpet | a freeway ending into a highway | where the freeway stops |

The choice of piece and place is the gameplay: a diamond is cheap but jams the crossing road at peak; a cloverleaf flows but eats land, and that neighbourhood pays trust. Living under a freeway is a nuisance, so it costs nearby trust (PC_DESIGN redesign).

## Open
- **Interchange suggestion (TODO investigation):** when a freeway is dragged across an avenue, offer the right piece as a one-click ghost.
- **Scale:** a real cloverleaf is 300–400 m across, about 20 tiles at 17 m a tile. Pieces must be compressed (a cloverleaf about 6×6?) yet still read right beside buildings; graphics measures against docs/SCALE.md first.
- Freeway-to-freeway in v1: a cloverleaf only, or left out?
- Outside connections: a freeway entry point at the map edge as the city's trunk.
- How the freeway's own 2-wide run works on a raised level (engine to re-estimate).

## Engine's estimate (2026-11-29, for the earlier surface model)
L, about outside connections P1–P4 (4–5 PRs), plus graphics. Pairs of tiles (`ROAD_FREEWAY` in the road layer) beat one wide entity. Corrections it found: a pair must not read as a junction on every tile (a "pair partner isn't a junction arm" helper); load must be pooled over the pair, or one carriageway jams beside an empty one; a stored side per tile, for drawing direction. Hard parts: 2-wide curves in the drag tool, bulldozing both tiles together, a 2→1 taper, a 2-tile outside-connection mouth, 2-wide bridges. Also: PC and noise from a 2-wide source, Inspect showing one road, and teaching the lab bots. **The raised-only model removes the crossing and junction rules with surface roads but adds a road level, so engine re-estimates before any build.**
