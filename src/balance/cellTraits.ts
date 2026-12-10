// Per-cell proxies for the vibe study (balance/vibeStudy.ts), from the retired neighbourhood identities
// prototype (sim/identity.ts, removed 2026-12-10: sim/districts.ts is the one personality system). Lab only.
// Each request-grid cell with enough homes gets:
//   egalitarian, green, planned  the vibe layers at its homes when BALANCE.vibe.mode is 'target'; otherwise proxies:
//                                green        share of the cell's tiles under trees or parks
//                                planned      share of its road tiles that run straight or cross
//                                egalitarian  how even its homes' land values are: 1 − their spread ÷ mean
//   density, wealth, shops, industry  see below

import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ZONE_C, ZONE_I, ZONE_R, ROAD_NONE } from '../sim/constants';
import { levelWeight } from '../sim/lots';
import { countsAsPark } from '../sim/leisure';

const TRAITS = ['egalitarian', 'green', 'planned', 'density', 'wealth', 'shops', 'industry'] as const;
type Trait = typeof TRAITS[number];
export type Traits = Record<Trait, number>;

const cellSize = (): number => (BALANCE.politicalCapital.requests as unknown as { cellSize: number; minHomes: number }).cellSize;
const minHomes = (): number => (BALANCE.politicalCapital.requests as unknown as { cellSize: number; minHomes: number }).minHomes;

/** Raw traits of every cell with enough homes. */
export function cellTraits(world: World): Map<number, { homes: number; raw: Traits }> {
  const { width, height } = world.grid, L = world.layers, cs = cellSize(), cols = Math.ceil(width / cs), rows = Math.ceil(height / cs);
  type Acc = { homes: number; lv: number; lv2: number; lvl: number; r: number; c: number; i: number; tiles: number; green: number; roads: number; straight: number; ve: number; vg: number; vp: number };
  const acc = new Map<number, Acc>();
  const get = (c: number) => { let a = acc.get(c); if (!a) acc.set(c, a = { homes: 0, lv: 0, lv2: 0, lvl: 0, r: 0, c: 0, i: 0, tiles: 0, green: 0, roads: 0, straight: 0, ve: 0, vg: 0, vp: 0 }); return a; };
  // Proxies for green and planned, from every tile: trees and parks; straight or crossing road tiles.
  const isRoad = (j: number) => L.roadClass[j] !== ROAD_NONE;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const t = y * width + x, a = get(Math.floor(y / cs) * cols + Math.floor(x / cs));
    a.tiles++;
    if (L.vegetation[t] || (L.building[t] && countsAsPark(L.building[t]))) a.green++;
    if (isRoad(t)) {
      a.roads++;
      const ew = x > 0 && x < width - 1 && isRoad(t - 1) && isRoad(t + 1), ns = y > 0 && y < height - 1 && isRoad(t - width) && isRoad(t + width);
      if (ew || ns) a.straight++;
    }
  }
  const homeLv: number[] = [];
  // Read the index once: outside a tick it is not pinned, and every `world.index` rebuilds it (that was the whole cost).
  const { zoned, zonedCount } = world.index;
  for (let k = 0; k < zonedCount; k++) {
    const t = zoned[k];
    if (!L.devLevel[t] || L.abandoned[t]) continue;
    const c = Math.floor(Math.floor(t / width) / cs) * cols + Math.floor((t % width) / cs), a = get(c), w = levelWeight(L.devLevel[t]);
    if (L.zone[t] === ZONE_R) {
      a.homes++; a.lv += L.landValue[t]; a.lv2 += L.landValue[t] ** 2; a.lvl += L.devLevel[t]; a.r += w;
      a.ve += (L.vibeEgalitarian[t] - 128) / 128; a.vg += (L.vibeGreen[t] - 128) / 128; a.vp += (L.vibePlanned[t] - 128) / 128;
      homeLv.push(L.landValue[t]);
    } else if (L.zone[t] === ZONE_C) a.c += w;
    else if (L.zone[t] === ZONE_I) a.i += w;
  }
  homeLv.sort((x, y) => x - y);
  const median = Math.max(1, homeLv[homeLv.length >> 1] ?? 1);
  const out = new Map<number, { homes: number; raw: Traits }>();
  for (const [c, a] of acc) {
    if (a.homes < minHomes()) continue;
    // Industry in the cell and the 8 around it, as a share of all developed levels there.
    let ind = 0, all = 0;
    const cx = c % cols, cy = Math.floor(c / cols);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const b = acc.get(y * cols + x); if (!b) continue;
      ind += b.i; all += b.r + b.c + b.i;
    }
    const mean = a.lv / a.homes, sd = Math.sqrt(Math.max(0, a.lv2 / a.homes - mean * mean));
    // With the vibe layers in target mode (BALANCE.vibe.mode), they carry the character: read them at the homes.
    const vibe = BALANCE.vibe.mode === 'target';
    out.set(c, { homes: a.homes, raw: {
      egalitarian: vibe ? a.ve / a.homes : 1 - sd / Math.max(1, mean),             // proxy unless vibe
      green: vibe ? a.vg / a.homes : a.green / Math.max(1, a.tiles),               // proxy unless vibe
      planned: vibe ? a.vp / a.homes : a.roads >= 5 ? a.straight / a.roads : 0.5,  // proxy unless vibe
      density: a.lvl / a.homes, wealth: a.lv / a.homes / median,
      shops: a.c / Math.max(1e-9, a.r + a.c), industry: all > 0 ? ind / all : 0,
    } });
  }
  return out;
}
