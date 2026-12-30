// Gardens for the houses of a suburb (NEIGHBORHOODS_DESIGN.md; owner 2026-12-30, ?debug=true only: a lot has the look
// only while people run, clay/feelLook.ts). The house stays the same picture as it goes up; what is round it changes:
//   level 1   a driveway with a car, a mailbox and a young tree
//   level 2   a path, a fence, flower beds, a bigger tree, and a trampoline, a grill or a vegetable patch
//   nicer     a garage, a porch, a hedge or flowers with gate posts, a big tree, and a pool (one in three), a patio, a
//             trampoline or a flower garden
// House and garden are painted into ONE sprite per design, step and variant, the first time one is needed, so a suburb
// costs no more to draw than any other street, and the lights-out look and the cached chunks work as they are.
// The people in the gardens are drawn on their own, close up (gardenPeople).

import type { World } from '../../sim/World';
import { isNicerHouse } from '../../sim/suburbs';
import { ZONE_R } from '../../sim/constants';
import { lotDraw } from '../../sim/lotLook';
import { clayTreeImage, type ClaySprite } from './ClaySprites';
import type { TreeName } from './lotDressing';
import { paintOver, type Painter } from './propKit';
import { feelLookAt } from './feelLook';
import { houseScale } from './houseScale';

export type GardenStep = 1 | 2 | 3;
/** Gardens per house and step. */
const VARIANTS = 6;

const ROOF: Record<string, string> = { 'res-1': '#d8504e', 'res-1-b': '#4a72b8', 'res-1-c': '#4f9a8c', 'res-1-d': '#77777c', 'res-1-e': '#9a5f42' };
const WALL: Record<string, string> = { 'res-1': '#ecd0b0', 'res-1-b': '#ecd0b0', 'res-1-c': '#eedb8c', 'res-1-d': '#efe6f0', 'res-1-e': '#b0533f' };
/** Whether a design has gardens of its own here (the others keep what is painted round them). */
export const hasGarden = (id: string): boolean => id in ROOF;

/** The garden step of the house on tile `i`, or 0 if it has none. */
export function gardenStep(world: World, i: number): GardenStep | 0 {
  const L = world.layers;
  if (L.zone[i] !== ZONE_R || L.abandoned[i] !== 0 || L.lot[i] !== 0 || feelLookAt(world, i) !== 'suburb') return 0;
  const dev = L.devLevel[i];
  return isNicerHouse(world, i) ? 3 : dev === 1 ? 1 : dev === 2 ? 2 : 0;
}
const variantOf = (i: number): number => Math.floor(lotDraw(i, 1201) * VARIANTS);

const made = new Map<string, ClaySprite>();
/** The sprite to draw on tile `i` instead of `clay`: the same house in its garden. `clay` itself where there is none. */
export function withGarden(world: World, i: number, clay: ClaySprite | undefined): ClaySprite | undefined {
  if (!clay || !hasGarden(clay.id)) return clay;
  const step = gardenStep(world, i);
  if (!step) return clay;
  const v = variantOf(i), key = `${clay.id}/${step}/${v}/${houseScale()}`, had = made.get(key);
  if (had) return had;
  // The trees load with the sprites; clayArtEpoch goes up as each arrives, so the lot is painted again.
  const trees = (['tree', 'pine', 'tree-autumn', 'tree-blossom'] as const).every((n) => clayTreeImage(n));
  const s = trees ? paintGarden(clay, step, v) : null;
  if (!s) return clay;
  made.set(key, s);
  return s;
}

const paintGarden = (house: ClaySprite, step: GardenStep, v: number): ClaySprite | null =>
  paintOver(house, `garden-${step}-${v}`, house.image, (g) => dress(g, house.id, step, v));

/** How far down the lot the front wall stands. */
const FOOT = 0.668;
/** Where a trampoline stands. */
const BACK_X = 0.135;
function dress(g: Painter, id: string, step: GardenStep, v: number): void {
  const PATH = id === 'res-1-d' ? 0.59 : 0.505;
  const roof = ROOF[id], d = id === 'res-1-d';   // the bungalow has a garage of its own, on the right
  const paving = step > 1 ? '#d3c9b6' : '#b9b3a8', colour = (v * 3 + step * 2 + id.length) % 8;
  // The house stands back on its lot (houseScale.ts), its foot FOOT down: the drive runs past it to a garage behind.
  if (d) { g.drive(0.735, 0.68, paving); if (v !== 5) g.car(0.82, step === 1 ? 0.8 : 0.76, colour); }
  else { g.drive(0.74, step === 3 ? 0.6 : 0.62, paving); if (v !== 5) g.car(0.825, step === 3 ? 0.76 : 0.72, colour); if (step === 3) g.garage(0.725, 0.6, 0.2, WALL[id], roof); }
  g.mailbox(0.7, 0.97, step === 3 ? '#2f3a4a' : roof);
  if (step === 1) { g.tree(0.13, 0.42 + (v % 3) * 0.08, v % 3 === 2 ? 'pine' : 'tree', 0.26 + (v % 2) * 0.05); return; }
  const big: TreeName[] = ['tree', 'tree-blossom', 'pine', 'tree', 'tree-autumn', 'tree'];
  g.tree(0.14, 0.38, big[v], step === 3 ? 0.46 : 0.38);
  if (v % 2 === 0 && !d) g.tree(0.88, 0.27, big[(v + 1) % 6], 0.27);
  if (!d) { g.beds(0.33, 0.715, 0.12, v); g.beds(0.56, 0.715, 0.12, v + 2); }
  g.at(FOOT, () => { g.rect(PATH - 0.035, FOOT, 0.07, 0.985 - FOOT, '#d8cfbd'); for (let y = FOOT + 0.05; y < 0.98; y += 0.046) g.rect(PATH - 0.035, y, 0.07, 0.004, 'rgba(80,74,64,0.3)'); });
  if (step === 2) {
    const back = v % 3;
    g.fence(0.02, 0.985, PATH - 0.065); g.fence(PATH + 0.055, 0.985, 0.69 - PATH - 0.055);
    if (back === 0) g.trampoline(BACK_X, 0.68); else if (back === 1) g.grill(0.1, 0.7); else g.vegetables(0.06, 0.7);
    return;
  }
  if (!d) g.porch(0.505 - 0.25 * houseScale(), 0.69, 0.5 * houseScale(), roof);
  // One nicer house in three has a pool, and the two are not alike.
  if (v === 0) { g.pool(0.05, 0.69, 0.17, 0.28); g.lounger(0.055, 0.83, '#f4f0e6'); g.lounger(0.125, 0.83, '#f0b63a'); }
  else if (v === 3) { g.pool(0.04, 0.8, 0.2, 0.14); g.lounger(0.05, 0.62, '#3fa7d6'); g.lounger(0.115, 0.62, '#f4f0e6'); }
  else if (v === 1 || v === 4) { g.patio(0.03, 0.79, v === 4 ? '#3f8f8a' : '#d8504e'); if (v === 1) g.grill(0.07, 0.53); }
  else if (v === 2) { for (const [x, y, w] of [[0.05, 0.5, 0.16], [0.03, 0.62, 0.1], [0.15, 0.62, 0.08], [0.05, 0.74, 0.16]]) g.beds(x, y, w, Math.round(y * 50)); }
  else { g.trampoline(BACK_X, 0.75); g.beds(0.05, 0.55, 0.16, 1); }
  if (v % 2) { g.hedge(0.005, 0.99, PATH - 0.065); g.hedge(PATH + 0.07, 0.99, 0.69 - PATH - 0.07); }
  else { g.beds(0.02, 0.93, PATH - 0.085, v); if (!d) g.beds(PATH + 0.07, 0.93, 0.1, v + 1); g.fence(0.02, 0.985, PATH - 0.065); g.fence(PATH + 0.055, 0.985, 0.69 - PATH - 0.055); }
  for (const q of [PATH - 0.055, PATH + 0.055]) g.at(0.992, () => { g.rect(q - 0.014, 0.9, 0.028, 0.092, '#efe6d4'); g.rect(q - 0.02, 0.888, 0.04, 0.016, '#fffaf0'); });
}

export interface GardenPerson { x: number; y: number; head: 0 | 1 | 2 | 3; pose: 'stand' | 'sit' | 'bounce'; child: boolean }
const at = (x: number, y: number, head: 0 | 1 | 2 | 3, pose: GardenPerson['pose'], child = false): GardenPerson => ({ x, y, head, pose, child });
const NOBODY: readonly GardenPerson[] = [];
const HOP = at(BACK_X, 0.65, 1, 'bounce', true), DINERS = [at(0.073, 0.718, 0, 'sit'), at(0.197, 0.719, 2, 'sit')];
/** By step and variant, to go with what stands there (dress). */
const PEOPLE: Record<2 | 3, readonly (readonly GardenPerson[])[]> = {
  2: [[HOP], [at(0.17, 0.705, 2, 'stand')], [at(0.24, 0.66, 2, 'stand')], [HOP], [at(0.17, 0.705, 2, 'stand')], NOBODY],
  3: [[at(0.077, 0.8, 1, 'sit')], [...DINERS, at(0.14, 0.535, 2, 'stand')], [at(0.22, 0.66, 2, 'stand')], [at(0.137, 0.59, 1, 'sit')], DINERS, [{ ...HOP, y: 0.72 }]],
};
/** Who is out in the garden on tile `i`: about every other garden has someone. */
export function gardenPeople(world: World, i: number): readonly GardenPerson[] {
  const step = gardenStep(world, i);
  return step < 2 || lotDraw(i, 1202) > 0.6 ? NOBODY : PEOPLE[step as 2 | 3][variantOf(i)];
}
