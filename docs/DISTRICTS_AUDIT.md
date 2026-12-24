# Districts audit (2026-12-09)

*A read-only audit of what else in the game overlaps with named districts (src/sim/districts.ts), run by a PM sub-agent at the owner's request. Routing and status are tracked by the PM.*

## Players would be confused (highest priority)
1. **zh/ja use one word for "district" and "neighborhood"** (zh 街区, ja 地区; zh.ts:260-285, ja.ts:210-229). Inspect shows both on one tile. Fix: reserve 区/地区 for named districts; reword the rest ("established lot", "the residents here"). S. → ENG2 + CITY-ONCALL.
2. **Two personality systems:** sim/identity.ts (five types per 12-tile cell, behind ?trust=on) vs district traits. Fix: retire identity.ts; fold any useful readings (density, wealth) into districts. S/M. → engine.
3. **Affordable ↔ Upscale measured evenness, not wealth** (vibeTargets.ts:89-91). Engine's #821 fixed the district trait (homes ≥1.15× the city's home land value); the vibe layer and its legend ("Equality / Egalitarian / Laissez-faire", en.ts:246) still use the old meaning. Fix before destinations/rare buildings read the axis. M (golden check). → engine + ENG3.
4. **The Neighborhoods view draws a different grid** (NeighbourhoodOverlay.ts, 12-tile cells). Fix: turn it into a Districts view (blob borders, names, traits, strength). M. → graphics, with the labels.
5. **Local trust runs on request cells** (localTrust.ts). If trust returns, key it on district ids, with a fallback outside districts. M–L. Trust was removed for 1.0 (2026-12-24, last main commit with it: `0994c583`).

## Fold in or reuse
6. **Resident requests** keep 12-tile cells internally (walking distance), but name the district in the UI ("Residents of Willow Park want a park" instead of compass words, en.ts:558/566). Optional cap: one open request per district. S (copy) / M (cap).
7. **Heritage Protection:** historic per district (≥ X% established lots) with on/off thresholds so it doesn't flicker; the ordinance stays city-wide. Rename the lot row "Established neighborhood: N years" → "Standing N years". M. (Display trait in the blob PR; protection when districts go live.)
8. **Rent Control** was parked for lack of an Affordable lever (ordinances.ts:22-26; `vibeEgalitarian` declared but unread). Bring it back after item 3. S–M.
9. **Visitors:** a strong district acts as an attraction with pull × strength, sharing the gateway caps (leisureTraffic.ts:92-108; LEISURE_DESIGN.md:64 "tourism district"). M.
10. **Events:** happenings have no location and one of each kind at a time (happenings.ts:33-46, :100). Mini-events carry a district id and their own seed (golden untouched). M.
11. **Art per tile vs per district** (CanvasRenderer.ts:634-639): suggestion: the district picks the building style, the tile's own vibe picks lot dressing. M. → graphics.

## Keep separate, but note
- Neighborhood Watch and Eminent Domain stay city-wide. Bug: Eminent Domain's text says "half" but its multiplier is 0.4 (en.ts:41, balance.ts:1347). S.
- Landmarks: unchanged; merge LATE_GAME_DESIGN.md's "neighborhoods earn landmarks" into the rare-buildings plan. Doc only.
- Rare buildings: model them on merged lots or the prime-spot streak (lots.ts:272-297). M.
- Vibe targets ignore water and freeways, though VIBE_DESIGN's table lists them. S–M.
- Saves: on a merge the older name wins; on a split the piece without the anchor gets a new name. S.
- Jam line could name the district ("heading to Foundry Row"). S.
- Growth ladder: a "new district named" toast could sit with rung announcements. S.
- PC_DESIGN.md (trust per identity, density tiers per neighborhood) conflicts with VIBE_DESIGN's dropped items: mark those sections replaced. S.
