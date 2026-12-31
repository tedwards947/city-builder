// The lights of one 16×16 chunk: which windows and street lamps show, and the pools of light on the ground. A list, made
// once and kept until what stands there changes; painting it is render/nightLights.ts.
//
// Buildings lean over what stands behind them, so the list is made from the front row back, keeping how high each column
// (an eighth of a tile) is already covered: a window below that line is hidden and left out.

import type { World } from '../sim/World';
import { CHUNK_SIZE } from '../sim/Grid';
import { ROAD_NONE, ROAD_AVENUE, ROAD_HIGHWAY, RAIL_ELEVATED, ZONE_C } from '../sim/constants';
import { hasFreeway } from '../sim/freeway';
import { lotShape, LOT_SIZE } from '../sim/lots';
import { CLAY_SPRITE_DATA } from './clay/claySpriteData';
import { CLAY_DRESSING_COUNT, dressingTrees, LOOK_NO_POWER, type ClaySprite } from './clay/ClaySprites';
import { mergedLotSprite, pairSprite } from './clay/bigLots';
import { nightDesign, plainDesign, TONE_LAMP, TONE_OFFICE, TONE_SHOP } from './clay/nightDesigns';
import { wideLotPanes } from './clay/suburbProps';
import type { PaneRect } from './clay/windows';
import { hasWildTree, mergedLotDrawnAt, mergedLotVibe, tileSprite } from './structurePainter';
import { drawnRoadAt } from './drawnRoads';
import { FREEWAY_LIFT } from './freewayArt';
import { draw, lightHours } from './nightClock';
import { landmarkGlow } from './clay/landmarkGlow';
import { stallBoxes, townGlow } from './clay/townGlow';
import { streetAt } from './streetProps';
import { peopleMap } from '../sim/people';
import { CUT, mergedGlow, shopGlow, swagGlow, type ShopGlow } from './clay/shopGlow';

/** The plot is drawn a little shorter than it is wide (ClaySprites). */
const PLOT_ASPECT = 0.905;

/** A sprite standing on the map: `x`, `y` and `side` are what drawClaySprite is given, in tiles. */
export interface Placed {
  id: string; x: number; y: number; side: number;
  /** The tile it is drawn at (its place in the drawing order), and the tile its random draws come from. */
  at: number; seed: number;
  /** Drawn at a whole tile size (one-tile lots). */
  whole: boolean;
  /** Its lit front, and how many tiles down that starts. */
  glow?: ShopGlow | null; down?: number;
  /** Dark: no power, abandoned, or burning. */
  dark: boolean;
  sprite?: ClaySprite; variant?: number;
  /** Its own windows, where a lot has another house than its design's (the painted suburb houses): in the design's sprite pixels. */
  panes?: readonly (readonly PaneRect[])[];
}

/** Which picture a soft light belongs to: street lamps; the light in front of a building, seen from near; a whole building's glow, seen from far out. */
export type SoftLayer = 'street' | 'front' | 'far';
/** A soft light, in tiles from the chunk's corner. */
export interface Pool { x: number; y: number; rx: number; ry: number; strength: number; cool: boolean; layer: SoftLayer; /** Its colour (r,g,b), where not warm or cool. */ tint?: string }
/** What hides pools behind it: columns `x0` to `x1`, from `top` to `bottom`. */
export interface Cover { x0: number; x1: number; top: number; bottom: number }

export interface ChunkLights {
  /** The chunk's first tile. */
  ox: number; oy: number;
  items: Placed[];
  /** Per light, sorted by color: its item (−1 for a lamp), its pane (a lamp: index into `lamps`), on and off (seconds), color, and a draw for far zooms. */
  item: Int16Array; pane: Uint16Array; on: Uint8Array; off: Uint8Array; tone: Uint8Array; draw: Uint8Array;
  /** Lamp heads: x, y pairs in tiles from the chunk's corner. */
  lamps: number[];
  /** Pools and what covers them, back to front. */
  ground: (Pool | Cover)[];
  /** Shop fronts with signs, bulbs or a truck (nightlife and hipster places), back to front. */
  fronts: LitFront[];
  /** Per tile and quarter of it across, the map row (in tiles) below which something in front hides a car: on the road, and on a freeway deck. */
  roofs: Float32Array; deckRoofs: Float32Array;
}
/** Columns a tile in `roofs`. */
export const ROOF_COLS = 4;
/** A glow picture at (x, y), tiles on the map. `cut`: where something in front hides it, per CUT-th of a tile across the picture: nothing shows below that (tiles from y). */
export interface LitFront { x: number; y: number; whole: boolean; seed: number; glow: ShopGlow; cut: Float32Array | null }

const COLS = 8, LEFT = 6, SPAN = CHUNK_SIZE + 12;
const BELOW = 6, ABOVE = 2, SIDE = 4;
const cover = new Float32Array(SPAN * COLS);
/** The same as it was before the row being read: only what stands in front. */
const before = new Float32Array(SPAN * COLS);
/** Both again without freeway decks: what hides a car on a deck. */
const solid = new Float32Array(SPAN * COLS), solidBefore = new Float32Array(SPAN * COLS);

/** Garden trees by design and dressing (planning a garden is slow). Kept once the lot's ground has been read. */
const gardens = new WeakMap<ClaySprite, (ReturnType<typeof dressingTrees> | undefined)[]>();
/** Panes in tiles from a lot's corner, in the sprite pixels of design `id`, as every other pane is. */
export function lotPanes(id: string, panes: readonly (readonly [number, number, number, number])[]): PaneRect[][] {
  const m = CLAY_SPRITE_DATA[id], plot = m.right - m.left + 1, deep = plot * PLOT_ASPECT;
  return panes.map(([x, y, w, h]) => [[m.left + x * plot, m.bottom + 1 + (y - 1) * deep, w * plot, h * deep]]);
}

function gardenTrees(s: ClaySprite, variant: number): ReturnType<typeof dressingTrees> {
  let list = gardens.get(s);
  if (!list) gardens.set(s, list = []);
  const v = variant % CLAY_DRESSING_COUNT;
  return list[v] ?? (s.lot ? (list[v] = dressingTrees(s, v)) : []);
}

const NONE: ReadonlySet<number> = new Set();
/** The lights of chunk (cx, cy). `big` are the buildings on several tiles that reach it; `hidden` those faded because the pointer is behind them (by anchor): no lights, and they hide nothing. */
export function chunkLights(world: World, cx: number, cy: number, big: readonly Placed[], low: boolean, hidden: ReadonlySet<number> = NONE): ChunkLights {
  const { width: W, height: H } = world.grid, L = world.layers, ox = cx * CHUNK_SIZE, oy = cy * CHUNK_SIZE;
  type Step = Placed | { at: number; x: number; top: number; tree: boolean } | { at: number; road: number };
  const steps: Step[] = [];
  const x0 = Math.max(0, ox - SIDE), x1 = Math.min(W - 1, ox + CHUNK_SIZE + 1), y0 = Math.max(0, oy - ABOVE), y1 = Math.min(H - 1, oy + CHUNK_SIZE - 1 + BELOW);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const i = ty * W + tx, road = L.roadClass[i];
    if (hasFreeway(world, i) || (L.rail[i] & RAIL_ELEVATED) !== 0) steps.push({ at: i, x: tx, top: ty - FREEWAY_LIFT, tree: false });
    else if (road !== ROAD_NONE) steps.push({ at: i, road: drawnRoadAt(world, tx, ty) });
    if (road !== ROAD_NONE) continue;
    const la = mergedLotDrawnAt(world, i);
    if (la >= 0) {
      if (hidden.has(la)) continue;
      const shape = lotShape(world, la)!, ax = la % W, ay = (la - ax) / W, vibe = mergedLotVibe(world, la);
      const zone = L.zone[la], variant = L.visualVariant[la], dark = L.abandoned[la] !== 0 || L.power[la] === 0 || L.fire[la] > 0;
      const sprite = shape === 'square' ? mergedLotSprite(zone, variant, low, vibe) : pairSprite(shape, variant, vibe);
      const side = shape === 'tall' ? 1 : 2, deep = shape === 'wide' ? 1 : 2;
      if (sprite) steps.push({ id: sprite.id, x: ax, y: ay + deep - side, side, at: i, seed: la, whole: false, dark, glow: mergedGlow(world, la, LOT_SIZE[shape].w), down: side - 1 });
      continue;
    }
    if (hasWildTree(world, i)) { steps.push({ at: i, x: tx, top: ty + 0.12, tree: true }); continue; }
    const s = tileSprite(world, i);
    const id = s ? plainDesign(s.clay.id) : '', own = s && wideLotPanes(world, i, { id });
    if (s) steps.push({ id, panes: own ? lotPanes(id, own) : undefined, x: tx, y: ty, side: 1, at: i, seed: i, whole: true, dark: L.abandoned[i] !== 0 || (s.look & LOOK_NO_POWER) !== 0 || L.fire[i] > 0, sprite: s.clay, variant: s.variant });
    if (s) (steps[steps.length - 1] as Placed).glow = shopGlow(s.clay.id, () => [1, 2].some((k) => tx + k < W && L.zone[i + k] === ZONE_C && tileSprite(world, i + k)?.clay.id.startsWith('com-2-d/nightlife') === true)) ?? townGlow(s.clay.id);
  }
  if (big.length) { for (const b of big) if (!hidden.has(b.seed)) steps.push({ ...b, dark: b.dark || L.fire[b.seed] > 0 }); steps.sort((a, b) => a.at - b.at); }

  cover.fill(Infinity); solid.fill(Infinity);
  const roofs = new Float32Array(CHUNK_SIZE * CHUNK_SIZE * ROOF_COLS).fill(Infinity), deckRoofs = roofs.slice();
  /** Notes how much of tile `i` the rows in front leave to see. */
  const roofOver = (i: number, out: Float32Array, from: Float32Array): void => {
    const tx = i % W - ox, ty = ((i / W) | 0) - oy;
    if (tx < 0 || ty < 0 || tx >= CHUNK_SIZE || ty >= CHUNK_SIZE) return;
    for (let c = 0; c < ROOF_COLS; c++) { const k = (tx + LEFT) * COLS + c * 2; out[(ty * CHUNK_SIZE + tx) * ROOF_COLS + c] = Math.min(from[k], from[k + 1]); }
  };
  const fronts: LitFront[] = [];
  let row = -1;
  const left = ox - LEFT, items: Placed[] = [], lamps: number[] = [], ground: (Pool | Cover)[] = [];
  const lights: { item: number; pane: number; on: number; off: number; tone: number; draw: number }[] = [];
  const covered = (x: number, y: number): boolean => { const c = Math.floor((x - left) * COLS); return c >= 0 && c < cover.length && y >= cover[c]; };
  const hide = (xa: number, xb: number, top: number, deck = false): void => {
    for (let c = Math.max(0, Math.round((xa - left) * COLS)), e = Math.min(cover.length, Math.round((xb - left) * COLS)); c < e; c++) { if (top < cover[c]) cover[c] = top; if (!deck && top < solid[c]) solid[c] = top; }
  };
  const inside = (x: number, y: number, by: number): boolean => x > ox - by && x < ox + CHUNK_SIZE + by && y > oy - by && y < oy + CHUNK_SIZE + by;

  /** Whether any of a sprite's windows or its light can show in this chunk. */
  function reaches(s: Placed, d: NonNullable<ReturnType<typeof nightDesign>>, Y: (v: number) => number): boolean {
    const m = 1.5, front = s.y + s.side;
    if (s.x > ox + CHUNK_SIZE + m || s.x + s.side < ox - m || front < oy - m - s.side) return false;
    if (front - s.side <= oy + CHUNK_SIZE + m) return true;
    let top = Infinity;
    for (let c = 0; c < 16; c++) if (d.skyline[c] < top) top = d.skyline[c];
    return Y(top) <= oy + CHUNK_SIZE + m;
  }

  for (let k = steps.length - 1; k >= 0; k--) {
    const s = steps[k], r = (s.at / W) | 0;
    if (r !== row) { row = r; before.set(cover); solidBefore.set(solid); }
    if ('road' in s) { roofOver(s.at, roofs, before); roadLights(s.at, s.road); continue; }
    if ('tree' in s) {
      hide(s.x + (s.tree ? 0.15 : 0), s.x + (s.tree ? 0.85 : 1), s.top, !s.tree);
      if (!s.tree) { roofOver(s.at, deckRoofs, solidBefore); roofOver(s.at, roofs, cover); }
      if (!s.tree) ground.push({ x0: s.x - ox, x1: s.x + 1 - ox, top: s.top - oy, bottom: s.top + 1 - oy });
      continue;
    }
    const d = nightDesign(s.id), m = CLAY_SPRITE_DATA[s.id];
    if (s.glow?.live) {
      if (!s.dark) addFront(s, s.y, s.glow);
      // (A venue's own plot hides what is behind it; how it rises over that is not read.)
      if (!d) { hide(s.x, s.x + s.side, s.y); continue; }
    }
    if (!d || !m) continue;
    const plot = m.right - m.left + 1, kx = s.side / plot, ky = kx / PLOT_ASPECT, px = s.x - m.left * kx, py = s.y - (m.bottom + 1) * ky + s.side;
    const X = (v: number): number => px + v * kx, Y = (v: number): number => py + v * ky;
    const glow = s.glow ?? landmarkGlow(s.id, s.side);
    if (!s.dark && glow && !glow.live) lightFront(s, glow);
    const panes = s.panes ?? d.panes;
    // (Most of what is read lies outside the chunk, there for what it hides: its windows need no look.)
    if (!s.dark && panes.length && reaches(s, d, Y)) {
      const at = items.length, planted = s.sprite ? gardenTrees(s.sprite, s.variant ?? 0) : [], stalls = s.sprite ? stallBoxes(s.sprite.id) : [], trees = stalls.length ? [...planted, ...stalls] : planted;
      let shown = 0;
      let floorAt = NaN, floor = 1;
      for (let n = 0; n < panes.length; n++) {
        const pane = panes[n][0], a = pane[0], b = pane[1], w = pane[2], h = pane[3], gf = s.panes !== undefined || d.ground[n] === 1;
        // Lit rooms gather on the same floors, so a front is not an even sprinkle.
        if (d.use !== 'home' && b !== floorAt) { floorAt = b; floor = 0.35 + 1.3 * draw(s.seed, 5000 + Math.round(b / 5)); }
        // (A shop front is one light, but for the slices behind a tree.)
        const one = !s.panes && n >= d.frontFrom ? d.frontFrom : n;
        if (draw(s.seed, one) >= (one < n || one === d.frontFrom ? 0.92 : gf ? d.groundShare : d.share * floor)) continue;
        const mx = X(a + w / 2), my = Y(b + h * 0.6);
        if (!inside(mx, my, 0.5) || covered(X(a + 1), my) || covered(X(a + w - 1), my)) continue;
        if (trees.length && trees.some(([tx0, ty0, tx1, ty1]) => a + w > tx0 && a < tx1 && b + h > ty0 && b < ty1)) continue;
        const use = gf && d.use === 'office' ? 'shop' : d.use, { on, off } = lightHours(d.small || s.panes ? 'house' : use, draw(s.seed + 7919, one), draw(s.seed + 104729, one));
        const tone = d.use === 'home' ? Math.floor(draw(s.seed + 31, n) * 3) : use === 'shop' ? TONE_SHOP : TONE_OFFICE;
        lights.push({ item: at, pane: n, on, off, tone, draw: Math.floor(draw(s.seed + 1299709, n) * 255) });
        shown++;
      }
      if (shown) items.push(s);
      // The light it throws on its own ground: in front of it, so drawn after it hides what is behind.
      const front = s.y + s.side;
      if (d.pool > 0 && !glow?.pools.length && inside(s.x + s.side / 2, front, s.side + 1)) {
        ground.push({ x: s.x + s.side / 2 - ox, y: front - 0.16 - oy, rx: s.side * 0.55, ry: 0.42 + 0.06 * s.side, strength: d.pool, cool: d.use === 'office', layer: 'front' });
      }
      // From far out: the building's own glow, by how many of its windows are lit, as tall as it is.
      if (shown) {
        const rise = Math.max(0.6, front - Y(Math.min(...d.skyline))), lit = Math.min(1, shown / (d.use === 'shop' ? 5 : 14) / s.side);
        ground.push({ x: s.x + s.side / 2 - ox, y: front - rise / 2 - oy, rx: s.side * 0.8, ry: rise * 0.62 + 0.25, strength: Math.min(1, lit * (d.use === 'home' ? 0.7 : 1.5)), cool: d.use === 'office', layer: 'far' });
      }
    }
    // What it hides: its skyline, a sixteenth of the sprite at a time.
    let top = Infinity;
    for (let c = 0; c < 16; c++) if (d.skyline[c] < Infinity) { const t = Y(d.skyline[c]); hide(X(c * m.w / 16), X((c + 1) * m.w / 16), t); top = Math.min(top, t); }
    // (A house is low enough for the street light to reach over.)
    if (top < s.y + s.side - 1.3) for (let c = 0; c < 16; c += 2) {
      const t = Math.min(d.skyline[c], d.skyline[c + 1]);
      if (t < Infinity) ground.push({ x0: X(c * m.w / 16) - ox, x1: X((c + 2) * m.w / 16) - ox, top: Y(t) - oy, bottom: s.y + s.side - oy });
    }
  }

  /** Signs, bulbs and a truck: a picture of their own (clay/shopGlow.ts), and their light on the pavement. */
  function lightFront(s: Placed, g: ShopGlow): void {
    const y = s.y + (s.down ?? 0);
    // With a building right behind the pavement instead of a road, the light stays on the lot, off that roof.
    const below = Math.round(y + 1) * W + Math.floor(s.x), shut = below < W * H && L.roadClass[below] === ROAD_NONE;
    for (const p of g.pools) if (inside(s.x + p.x, y + p.y, 2)) {
      const ry = shut && p.layer === 'front' && p.y > 0.7 ? 0.17 : p.ry;
      ground.push({ ...p, x: s.x + p.x - ox, y: y + (ry < p.ry ? 0.87 : p.y) - oy, ry });
    }
    addFront(s, y, g);
  }
  function addFront(s: { x: number; whole: boolean; seed: number }, y: number, g: ShopGlow): void {
    // (Its own chunk's only: pictures may reach over the edge.)
    if (s.x < ox || s.x >= ox + CHUNK_SIZE || y < oy || y >= oy + CHUNK_SIZE) return;
    const n = Math.ceil((g.w + 2 * g.side) * CUT), cut = new Float32Array(n).fill(Infinity);
    let some = false, all = true;
    for (let c = 0; c < n; c++) {
      const v = before[Math.floor((s.x - g.side + (c + 0.5) / CUT - left) * COLS)] - y;
      // (A few hundredths over the front edge do not show. In eighths, so that neighbouring columns are mostly drawn as one.)
      if (v < g.down - 0.15) { cut[c] = Math.round(v * 8) / 8; some = true; if (v > -g.up) all = false; } else all = false;
    }
    if (!all) fronts.push({ x: s.x, y, whole: s.whole, seed: s.seed, glow: g, cut: some ? cut : null });
  }

  /** Lamps every other tile of a street, both sides of an avenue, sparser on a highway; none on a crossing. */
  function roadLights(i: number, cls: number): void {
    const tx = i % W, ty = (i - tx) / W, on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && L.roadClass[y * W + x] !== ROAD_NONE;
    const kind = streetAt(world, tx, ty)?.back;
    if (kind === 'n-swag' || kind === 'h-swag') {
      const g = swagGlow();
      for (const p of g.pools) if (inside(tx + p.x, ty + p.y, 1)) ground.push({ ...p, x: tx + p.x - ox, y: ty + p.y - oy });
      addFront({ x: tx, whole: false, seed: i }, ty, g);
    }
    const ns = on(tx, ty - 1) || on(tx, ty + 1), ew = on(tx - 1, ty) || on(tx + 1, ty), every = cls === ROAD_HIGHWAY ? 3 : 2;
    if ((ns && ew) || (ew ? tx : ty) % every !== 0) return;
    const out = cls === ROAD_AVENUE ? 0.46 : 0.31, flip = (((ew ? tx : ty) / every) & 1) === 0, sides = cls === ROAD_AVENUE ? [-1, 1] : [flip ? -1 : 1];
    for (const side of sides) {
      const x = tx + 0.5 + (ew ? 0 : side * out), y = ty + 0.5 + (ew ? side * out : 0);
      // The pool lies towards the middle of the road, not round the post.
      const lean = 0.55 * side * out;
      if (inside(x, y, 2)) ground.push({ x: x - (ew ? 0 : lean) - ox, y: y - (ew ? lean : 0) - oy, rx: ew ? 0.95 : 0.7, ry: ew ? 0.66 : 0.9, strength: cls === ROAD_HIGHWAY || cls === ROAD_AVENUE ? 0.75 : 1, cool: false, layer: 'street' });
      if (!inside(x, y, 0.2) || covered(x, y)) continue;
      const { on: a, off: b } = lightHours('lamp', draw(i, side + 3), 0.5);
      lights.push({ item: -1, pane: lamps.length / 2, on: a, off: b, tone: TONE_LAMP, draw: 0 });
      lamps.push(x - ox, y - oy);
    }
  }

  lights.sort((a, b) => a.tone - b.tone);
  ground.reverse(); fronts.reverse();
  return {
    ox, oy, items, lamps, ground, fronts, roofs, deckRoofs,
    item: Int16Array.from(lights, (l) => l.item), pane: Uint16Array.from(lights, (l) => l.pane), on: Uint8Array.from(lights, (l) => l.on),
    off: Uint8Array.from(lights, (l) => l.off), tone: Uint8Array.from(lights, (l) => l.tone), draw: Uint8Array.from(lights, (l) => l.draw),
  };
}

/** Changes when the chunk's lights would: roads, and what stands there. Cheap enough to look at a chunk or two a frame. */
export function lightsSignature(world: World, cx: number, cy: number): number {
  const { width: W, height: H } = world.grid, L = world.layers, ox = cx * CHUNK_SIZE, oy = cy * CHUNK_SIZE;
  let h = peopleMap(world)?.version ?? 0;
  for (let ty = Math.max(0, oy - ABOVE), ye = Math.min(H - 1, oy + CHUNK_SIZE - 1 + BELOW); ty <= ye; ty++) {
    for (let i = ty * W + Math.max(0, ox - SIDE), e = ty * W + Math.min(W - 1, ox + CHUNK_SIZE + 1); i <= e; i++) {
      h = (Math.imul(h, 31) + L.zone[i] + L.devLevel[i] * 4 + L.building[i] * 16 + L.visualVariant[i] * 4096 + L.lot[i] * 1048576) | 0;
      h = (Math.imul(h, 31) + L.roadClass[i] + (L.power[i] ? 4 : 0) + (L.abandoned[i] ? 8 : 0) + (L.fire[i] ? 16 : 0) + L.rail[i] * 32 + L.freeway[i] * 4096 + (L.vegetation[i] ? 2048 : 0)) | 0;
    }
  }
  return h;
}
