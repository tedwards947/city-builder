// A test freeway for looking at the art before the build tool exists (?debug=true: `layTestFreeway()` in the
// console). A run goes east to a corner, turns south, and runs on, with a stub of road under it.
// Lays what the land lets it: tiles with a building or a zone are skipped by the rules in sim/freeway.ts.

import type { World } from './World';
import { layFreeway, linkFreeway } from './freeway';

const LINK_E = 2, LINK_S = 4;

/** Lay the demo with its corner block's north-west tile at (cx, cy). Returns how many units were laid. */
export function layTestFreeway(world: World, cx: number, cy: number): number {
  let laid = 0;
  const ok = (b: boolean): void => { if (b) laid++; };
  const at = (x: number, y: number): number => world.grid.idx(x, y);
  // East–west run: lead on row cy (north line), partner on row cy + 1, ending at the corner's west face.
  for (let x = cx - 10; x < cx; x++) ok(layFreeway(world, x, cy, { kind: 'pair', side: LINK_S }));
  // The corner: inner tile south-west, so the open faces are west and south; the lead line is the outer one.
  ok(layFreeway(world, cx, cy, { kind: 'corner', inner: 2, leadInner: false }));
  // North–south run: lead on column cx + 1, partner on column cx (side west).
  for (let y = cy + 2; y < cy + 12; y++) ok(layFreeway(world, cx + 1, y, { kind: 'pair', side: 8 }));
  for (let x = cx - 10; x < cx - 1; x++) linkFreeway(world, at(x, cy), LINK_E);
  linkFreeway(world, at(cx - 1, cy), LINK_E);
  linkFreeway(world, at(cx + 1, cy + 1), LINK_S);
  for (let y = cy + 2; y < cy + 11; y++) linkFreeway(world, at(cx + 1, y), LINK_S);
  return laid;
}
