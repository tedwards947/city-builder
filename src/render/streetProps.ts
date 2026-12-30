// What stands along the pavements where a neighbourhood has a feel of its own (NEIGHBORHOODS_DESIGN.md; owner
// 2026-12-30, ?debug=true only: no feels, no props). Close up only, from the size at which people show.
// Nightlife sleeps by day (awakeAt): no line, no trucks, nobody about but those walking by.
//   nightlife  paving to the shop doors, strings of bulbs, chatting people, food trucks, and the club's line
//   hipster    paving, coffee carts, crates of records, bikes, benches, planters, street trees, people on bikes
//   suburb     street trees, now and then a basketball hoop or an ice cream cart, children on bikes
// Only on plain straight streets (sim ROAD_STREET), which have a grass verge to stand on; wide roads have none.
// Each arrangement is painted once per size (`picture`), so a tile costs one or two drawImages.

import type { World } from '../sim/World';
import { feelAt } from '../sim/people';
import { lotDraw } from '../sim/lotLook';
import { RAIL_GROUND, ROAD_NONE, ROAD_STREET, TERRAIN_WATER, ZONE_C, ZONE_R } from '../sim/constants';
import { feelDesigns, feelLookAt } from './clay/feelLook';
import { awakeAt } from './clay/shopProps';
import { Painter } from './clay/propKit';
import { clayTreeImage } from './clay/ClaySprites';
import { drawPerson } from './walkers';
import { hash01 } from './waterMap';
import { noteMotion, MOTION_FPS } from './frameReport';

type Ctx = CanvasRenderingContext2D;
const FROM = 22, FULL = 32;
export const streetPropsShow = (ts: number): boolean => ts > FROM;

export type Kind = 'n-pave' | 'n-swag' | 'n-planters' | 'n-chat' | 'n-tubs' | 'club' | 'club-shut' | 'h-swag' | 'h-cart' | 'h-crates' | 'h-bikes' | 'h-bench' | 'h-planters' | 's-hoop' | 's-ice'
  | 'truck-a' | 'truck-b' | 'chat' | 'tree' | 'tree-autumn' | 'tree-suburb' | 'sides';
const BACK_H = ['n-swag', 'n-planters', 'n-swag', 'n-chat', 'n-pave'] as const, BACK_HIP = ['h-cart', 'h-crates', 'h-bikes', 'h-bench', 'h-planters', 'h-swag'] as const;
/** What a street tile has: `back` on the pavement in front of the buildings to its north, `front` on its other side; `riders`: people on bikes pass. */
export interface Street { back: Kind | null; front: Kind | null; riders: boolean }

const plain = (world: World, x: number, y: number): boolean => {
  const { width, height } = world.grid, L = world.layers;
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const i = y * width + x;
  return L.roadClass[i] === ROAD_STREET && L.freeway[i] === 0 && (L.rail[i] & RAIL_GROUND) === 0 && L.terrain[i] !== TERRAIN_WATER;
};
const roadAt = (world: World, x: number, y: number): boolean => x >= 0 && y >= 0 && x < world.grid.width && y < world.grid.height && world.layers.roadClass[y * world.grid.width + x] !== ROAD_NONE;
/** A street running east to west here, with nothing joining it. */
const straight = (world: World, x: number, y: number): boolean => plain(world, x, y) && roadAt(world, x - 1, y) && roadAt(world, x + 1, y) && !roadAt(world, x, y - 1) && !roadAt(world, x, y + 1);

export function streetAt(world: World, tx: number, ty: number): Street | null {
  if (!plain(world, tx, ty)) return null;
  const at = feelAt(world, tx, ty);
  if (!at || (at.feel !== 'nightlife' && at.feel !== 'hipster' && at.feel !== 'suburb')) return null;
  const W = world.grid.width, i = ty * W + tx, L = world.layers, d = lotDraw(i, 1401), e = lotDraw(i, 1402);
  // Fewer tiles where the feel is weak, so a place comes in and goes out bit by bit.
  if (lotDraw(i, 1403) > 0.45 + 0.55 * at.strength) return null;
  if (!straight(world, tx, ty)) {
    const upright = roadAt(world, tx, ty - 1) && roadAt(world, tx, ty + 1) && !roadAt(world, tx - 1, ty) && !roadAt(world, tx + 1, ty);
    return upright && at.feel !== 'nightlife' ? { back: null, front: 'sides', riders: false } : null;
  }
  const n = i - W, shops = ty > 0 && (L.zone[n] === ZONE_C || L.zone[n] === ZONE_R) && L.devLevel[n] > 0 && L.abandoned[n] === 0;
  // Bulbs hang over whole stretches of four tiles, not here and there.
  const hung = hash01((tx >> 2) * 31 + ty * 1009);
  if (at.feel === 'nightlife') {
    const club = shops && isClub(world, n);
    const awake = awakeAt(i);
    // One food truck to a stretch of eight tiles, the next stretch's another colour, and none by day.
    const stretch = tx >> 3, truck = tx - (stretch << 3) === 2 + Math.floor(hash01(stretch * 977 + ty * 31) * 4);
    if (!awake) return { back: !shops ? null : club ? 'club-shut' : hung < 0.55 ? 'n-swag' : d < 0.5 ? 'n-tubs' : 'n-pave', front: null, riders: false };
    return { back: !shops ? null : club ? 'club' : hung < 0.55 ? 'n-swag' : BACK_H[Math.floor(d * BACK_H.length)], front: truck ? ((stretch + ty) & 1 ? 'truck-a' : 'truck-b') : e < 0.35 ? 'chat' : null, riders: false };
  }
  if (at.feel === 'hipster') return { back: !shops ? null : hung < 0.35 ? 'h-swag' : BACK_HIP[Math.floor(d * BACK_HIP.length)], front: e < 0.45 ? 'tree' : e < 0.8 ? 'tree-autumn' : null, riders: true };
  return { back: d < 0.05 ? 's-hoop' : d < 0.09 ? 's-ice' : null, front: 'tree-suburb', riders: true };
}
/** The club: a level-2 shop showing the design with the big sign (clay/shopProps.ts). */
export const isClub = (world: World, n: number): boolean => {
  const L = world.layers, d = L.zone[n] === ZONE_C && L.lot[n] === 0 && feelLookAt(world, n) === 'nightlife' ? feelDesigns(world, n) : undefined;
  return d !== undefined && d[L.visualVariant[n] % d.length] === 'com-2-d';
};

const PAVE = '#b7b1a4', MUTED = ['#e0785a', '#f0c25a', '#3f8f8a', '#f3e6cc', '#2d4a5e', '#d99aa0'];
function paint(p: Painter, k: Kind): void {
  const pave = (y = 0): void => p.at(-1, () => p.paving(0, y, 1, 0.16, PAVE));
  switch (k) {
    case 'n-pave': pave(); break;
    case 'n-swag': case 'h-swag': pave(); p.swags(0, 1, 0.145, 2); if (k === 'h-swag') p.planter(0.42, 0.05, 0.16, MUTED[2], 1); break;
    case 'n-planters': case 'n-tubs': pave(); p.planter(0.06, 0.05, 0.16, '#4a3f5e', 0); p.planter(0.78, 0.05, 0.16, '#4a3f5e', 2); if (k === 'n-planters') p.who(0.5, 0.1, 1, 3); break;
    case 'n-chat': pave(); p.board(0.14, 0.05, '#2d3a35'); p.who(0.46, 0.1, 0, 2); p.who(0.54, 0.105, 2, 9); p.who(0.62, 0.09, 1, 12); break;
    case 'club': case 'club-shut': {
      pave(); p.at(-0.5, () => { p.rect(0.425, 0, 0.15, 0.13, '#7a2f9c'); p.rect(0.436, 0, 0.128, 0.13, '#a03fc4'); });
      if (k === 'club-shut') break;
      const rope = (x0: number, x1: number): void => p.at(0.15, () => {
        const n = Math.max(1, Math.round((x1 - x0) / 0.18)), e = (x1 - x0) / n, c = p.c;
        for (let i = 0; i <= n; i++) {
          const x = x0 + e * i;
          if (i < n) { c.strokeStyle = '#d8344f'; c.lineWidth = 0.013; c.beginPath(); c.moveTo(x, 0.084); c.quadraticCurveTo(x + e / 2, 0.12, x + e, 0.084); c.stroke(); }
          p.rect(x - 0.005, 0.075, 0.01, 0.075, '#d9b44a'); p.disc(x, 0.073, 0.01, '#f3d678');
        }
      });
      rope(0.02, 0.4); rope(0.6, 0.96); break;
    }
    case 'h-cart': pave(); p.cart(0.4, 0.13, MUTED[2], 'coffee', 5); p.who(0.33, 0.14, 0, 8); p.who(0.25, 0.145, 0, 1); p.board(0.72, 0.05, '#2d3a35'); break;
    case 'h-crates': pave(); p.crates(0.3, 0.07, MUTED); p.who(0.36, 0.14, 3, 10); p.planter(0.7, 0.05, 0.16, MUTED[0], 1); break;
    case 'h-bikes': pave(); p.bikes(0.2, 0.12, 5, 1); p.planter(0.68, 0.05, 0.16, MUTED[1], 3); break;
    case 'h-bench': pave(); p.bench(0.4, 0.11); p.sit(0.445, 0.092, 1, 6); p.sit(0.51, 0.093, 1, 13); p.planter(0.12, 0.05, 0.16, MUTED[2], 0); break;
    case 'h-planters': pave(); p.planter(0.1, 0.05, 0.16, MUTED[0], 2); p.board(0.5, 0.05, MUTED[2]); p.planter(0.74, 0.05, 0.16, MUTED[1], 1); break;
    case 's-hoop': p.hoop(0.6, 0.12); p.who(0.5, 0.15, 0, 4); break;
    case 's-ice': p.cart(0.4, 0.13, '#c75a8a', 'ice', 5); p.who(0.33, 0.14, 0, 11); break;
    case 'truck-a': case 'truck-b': pave(0.84); p.foodTruck(0.2, 0.955, k === 'truck-a' ? '#2ea39a' : '#e0683a'); for (const [x, y, l] of [[0.33, 0.985, 2], [0.42, 0.99, 7], [0.12, 0.96, 11], [0.7, 0.965, 4]]) p.who(x, y, 3, l); break;
    case 'chat': pave(0.84); p.who(0.3, 0.92, 0, 6); p.who(0.38, 0.925, 2, 14); break;
    case 'tree': p.tree(0.45, 0.95, 'tree', 0.3); break;
    case 'tree-autumn': p.tree(0.45, 0.95, 'tree-autumn', 0.3); break;
    case 'tree-suburb': p.tree(0.32, 0.965, 'tree', 0.34); break;
    case 'sides': p.tree(0.07, 0.45, 'tree', 0.24); p.tree(0.93, 0.72, 'tree', 0.24); break;
  }
}

/** Pictures reach this far past the tile: up (a pole, a tree), and to each side (bulbs, crowns). */
const UP = 0.25, SIDE = 0.12;
const SIZES = [48, 96, 160], pictures = new Map<string, HTMLCanvasElement>();
function picture(k: Kind, px: number): HTMLCanvasElement | null {
  const size = SIZES.find((s) => s >= px * 0.8) ?? SIZES[SIZES.length - 1], key = `${k}/${size}`, had = pictures.get(key);
  if (had) return had;
  if (!clayTreeImage('tree') || !clayTreeImage('tree-autumn')) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((1 + 2 * SIDE) * size); canvas.height = Math.ceil((1 + UP + 0.03) * size);
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.setTransform(size, 0, 0, size, SIDE * size, UP * size);
  const p = new Painter(c, size);
  paint(p, k); p.paint();
  pictures.set(key, canvas);
  return canvas;
}

/** Draws one side of a street tile. (sx, sy) is the tile's corner on screen. Returns whether there was anything. */
export function drawStreetSide(ctx: Ctx, k: Kind | null, sx: number, sy: number, ts: number, dpr: number): boolean {
  const im = k && picture(k, ts * dpr);
  if (!im) return false;
  const was = ctx.globalAlpha, w = 1 + 2 * SIDE, h = w * im.height / im.width;
  ctx.globalAlpha = was * Math.min(1, (ts - FROM) / (FULL - FROM));
  // Snapped to the same whole pixels as the road under it.
  ctx.drawImage(im, sx - SIDE * ts, sy - UP * ts, w * ts, h * ts);
  ctx.globalAlpha = was;
  return true;
}

/** Seconds between two people let into the club, and the room each takes in the line, in tiles. */
const LET_IN = 9, PLACE = 0.098, LINE = 11;
/**
 * The line outside the club: it shuffles up each time someone goes in. On a plain street (`own` false) it stands on the
 * pavement of road tile (tx, ty) under the door; else on the club's own forecourt, (tx, ty) being the club, and the next.
 */
export function drawClubLine(ctx: Ctx, world: World, tx: number, ty: number, sx: number, sy: number, ts: number, dpr: number, sec: number, moving: boolean, own = false): void {
  const L = world.layers, W = world.grid.width;
  const goes = (x: number): boolean => (own ? x >= 0 && L.zone[ty * W + x] === ZONE_C && L.devLevel[ty * W + x] > 0 && L.lot[ty * W + x] === 0 : straight(world, x, ty));
  let room = 0.3; while (room < LINE * PLACE && goes(tx - 1 - Math.floor(room - 0.3))) room += 1;
  if (own) sy += 0.84 * ts;
  const i = ty * world.grid.width + tx, t = sec / LET_IN + hash01(i), n = Math.floor(t), f = (t - n) * LET_IN, up = Math.min(1, f / 1.2), count = Math.min(LINE, Math.floor(room / PLACE));
  for (let k = count; k >= 0; k--) {
    const who = n + k, step = up < 1 ? 1 + (Math.floor(f * 6) & 1) * 2 : 1;
    if (k === 0) {   // in at the door
      if (f < 2) drawPerson(ctx, who, false, 3, sx + (0.33 + 0.17 * Math.min(1, f)) * ts, sy + (0.1 - 0.17 * f) * ts, ts, dpr, false, step);
      continue;
    }
    if (k === count && up < 1) continue;   // the last one joins once there is room
    drawPerson(ctx, who, false, who % 6 === 3 ? 1 : 0, sx + (0.33 - (k - up) * PLACE) * ts, sy + (0.105 + (hash01(who) - 0.5) * 0.014) * ts, ts, dpr, false, step);
  }
  if (moving && f < 2) noteMotion(MOTION_FPS);
}

/** People on bikes: one every GAP tiles each way, keeping to the pavement's edge. */
const GAP = 4.5, PACE = 0.2;
const BIKES = ['#e2574c', '#2f7fb8', '#f0b63a', '#3fa07a', '#c75a8a'];
const riders = new Map<string, HTMLCanvasElement>();
function rider(look: number, f: 1 | -1, px: number): HTMLCanvasElement | null {
  const size = SIZES.find((s) => s >= px * 0.8) ?? SIZES[SIZES.length - 1], key = `${look}/${f}/${size}`, had = riders.get(key);
  if (had) return had;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.ceil(0.24 * size);
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.setTransform(size, 0, 0, size, 0.12 * size, 0.2 * size);
  const p = new Painter(c, size);
  p.at(0, () => { p.disc(0.01, 0, 0.06, 'rgba(28,26,30,0.25)', 0.25); p.bike(0, 0, BIKES[look % BIKES.length], f); });
  p.who(-f * 0.012, -0.022, f > 0 ? 0 : 2, look * 3 + 1, 0.001); p.paint();
  riders.set(key, canvas);
  return canvas;
}
export function drawRiders(ctx: Ctx, world: World, tx: number, ty: number, sx: number, sy: number, ts: number, dpr: number, sec: number, moving: boolean): void {
  for (const f of [1, -1] as const) {
    const shift = f * PACE * sec, line = ty * 2 + (f > 0 ? 1 : 0);
    for (let k = Math.ceil((tx - shift) / GAP) - 1; k <= Math.floor((tx + 1 - shift) / GAP) + 1; k++) {
      const id = k * 7919 + line * 131, x = (k + (hash01(id) - 0.5) * 0.7) * GAP + shift - tx;
      if (x < 0 || x >= 1 || hash01(id + 1) > 0.6) continue;
      // They come and go where the plain street ends.
      const end = x < 0.5 ? (straight(world, tx - 1, ty) ? 1 : x * 3) : straight(world, tx + 1, ty) ? 1 : (1 - x) * 3;
      const im = rider(Math.floor(hash01(id + 2) * 15), f, ts * dpr), was = ctx.globalAlpha;
      if (!im) return;
      ctx.globalAlpha = was * Math.min(1, end) * Math.min(1, (ts - FROM) / (FULL - FROM));
      ctx.drawImage(im, sx + (x - 0.12) * ts, sy + ((f > 0 ? 0.815 : 0.225) - 0.2) * ts, 0.24 * ts, 0.24 * ts);
      ctx.globalAlpha = was;
      if (moving) noteMotion(MOTION_FPS);
    }
  }
}
