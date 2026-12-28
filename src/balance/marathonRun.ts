// The marathon's tuning runner (Balance Lab; scripts/marathon-tune.mjs runs it): a whole race on a saved city, as a
// player who does nothing, makes one fix, or plans. Changes nothing in the game; only what a player could build.
//
// Fixes (a comma list; each before the race unless marked `@break`, then in the break between the waves):
//   widen   every street within `WIDEN_REACH` tiles of the course (not on it) widened to an avenue: the detours carry
//           four times the traffic. Helps the trips that used to run along the course.
//   line    a subway line across the course: a station inside the loop (by its middle) and one outside it on each
//           side, in the densest housing beyond the course. Riders go under the course instead of crossing it.
//   line2   a second line at right angles to the first.
//   ring    a new avenue beside the course, `RING_GAP` tiles outside the loop all the way round (homes in its way
//           cleared): a road for the trips the course pushes off, that never crosses it.
//   half    the same on the half of the loop nearest the city's middle only: a bypass joining the parts of the city
//           outside the loop on either side of the course.
//   parallel the nearest street outside the course alongside it (within `PARALLEL_REACH` tiles), widened to an
//           avenue all along: the bypass a player can build without clearing a home.
//   highway every avenue within WIDEN_REACH tiles of the course (not on it) raised to a highway: what a player whose
//           streets are already avenues might try (highways give no frontage: homes on them are cut off).
//   open    the new avenue of `ring` only where the land is open (no home or building cleared): no PC for clearing.
//   swapX   (in the break: `swaplong@break`) wave 2 runs on another offered route instead, `X` its size; plain `swap`
//           takes the next size up (long → short). A trial for letting the player move the course in the break.
//   mN      N marshals (a trial: no tool yet) at the busiest crossings before the race: course tiles where a side road
//           meets it, ranked by that side road's traffic, at least MARSHAL_GAP course tiles apart. Crossing there costs
//           MARATHON.marshalCost instead of closureCost.
//   mNbad   N marshals badly placed: the best crossing and the ones nearest it along the course, bunched together.
//   mNwave  N marshals at the crossings wave 1 used most (its traffic on those course tiles): use it in the break,
//           `mNwave@break`, after `mN` or alone, to move them to wherever wave 1 jammed worst.
// Every fix reports what it cost ($, and PC for homes cleared), as a player would pay it.
// So "one fix" is `widen` or `line`, and "planned" is `widen,line,line2`. A fix in the break is `widen@break`.

import { BALANCE } from '../data/balance';
import { startSim } from './world';
import { deserialize } from '../persistence/Serializer';
import { decodeSaveFile } from '../persistence/SaveFile';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { ROAD_AVENUE, ROAD_HIGHWAY, ROAD_STREET, RAIL_SUBWAY, BUILDING_SUBWAY_STATION, ZONE_R } from '../sim/constants';
import { hasPlatforms, stationPlatform } from '../sim/buildingShapes';
import { bidBigEvent, bidBlocker, startBigEvent, setBigEventDebug, tallyWalk } from '../sim/bigEvents';
import { joinPoints, suggestDraft, draftPoints, clearDraft, MARATHON_DRAW } from '../sim/marathonDraw';
import { routeContext } from '../sim/marathonRoutes';
import { MARATHON, MARATHON_DEF, drawnPrize, courseOf, tallyHeld, tallyCross, tallyStreetJam, tallyCrowdJam, tallyFill, finishDoors, finishSpots, finishIndex, finishPreview, moveFinish, fewReached } from '../sim/marathon';
import { marathonOffers } from '../sim/marathonRoutes';
import { pcCap } from '../sim/politics';
import { MARATHON_ROUTES, type RouteSize } from '../sim/marathonRoutes';
import { trafficVolume } from '../sim/TrafficData';
import type { World } from '../sim/World';

export const WIDEN_REACH = 3;
export const RING_GAP = 2;
export const PARALLEL_REACH = 8;
export const MARSHAL_GAP = 4;

/** Course tiles a side road meets (where cars cross), each with its side roads' traffic now. */
function crossings(world: World): { k: number; i: number; side: number }[] {
  const tiles = courseOf(world) ?? [], on = new Set(tiles), W = world.grid.width, H = world.grid.height, rc = world.layers.roadClass;
  const out: { k: number; i: number; side: number }[] = [];
  tiles.forEach((i, k) => {
    const x = i % W;
    let side = 0, any = false;
    for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]) {
      if (n < 0 || on.has(n) || rc[n] === 0) continue;
      any = true;
      side += world.traffic ? trafficVolume(world.traffic, n) : 0;
    }
    if (any) out.push({ k, i, side });
  });
  return out;
}

/** Up to n of the ranked crossings, at least MARSHAL_GAP course tiles apart (bunched: the nearest to the best instead). */
function pickMarshals(world: World, n: number, rank: (c: { k: number; i: number; side: number }) => number, bunched: boolean): number[] {
  const all = crossings(world), len = (courseOf(world) ?? []).length;
  if (all.length === 0) return [];
  const sorted = [...all].sort((a, b) => rank(b) - rank(a));
  const gap = (a: number, b: number) => Math.min(Math.abs(a - b), len - Math.abs(a - b));
  if (bunched) {
    const best = sorted[0];
    return [...all].sort((a, b) => gap(a.k, best.k) - gap(b.k, best.k)).slice(0, n).map((c) => c.i);
  }
  const chosen: { k: number; i: number }[] = [];
  for (const c of sorted) { if (chosen.length >= n) break; if (chosen.every((d) => gap(d.k, c.k) >= MARSHAL_GAP)) chosen.push(c); }
  return chosen.map((c) => c.i);
}

/** The nearest street outside the loop beside each course tile, widened to an avenue. */
function parallel(world: World): { found: number; widened: number } {
  const tiles = courseOf(world) ?? [];
  const W = world.grid.width, H = world.grid.height, L = world.layers, on = new Set(tiles), n = tiles.length;
  const want = new Set<number>();
  for (let k = 0; k < n; k++) {
    const t = tiles[k], a = tiles[(k + n - 1) % n], b = tiles[(k + 1) % n];
    const x = t % W, y = Math.floor(t / W);
    // Across the course here: the two sides perpendicular to its run (both at a corner).
    const along = [b - t, t - a];
    const sides: [number, number][] = [];
    for (const d of along) { if (Math.abs(d) === 1) sides.push([0, 1], [0, -1]); else sides.push([1, 0], [-1, 0]); }
    for (const [dx, dy] of sides) {
      for (let s2 = 1; s2 <= PARALLEL_REACH; s2++) {
        const xx = x + dx * s2, yy = y + dy * s2, i = yy * W + xx;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) break;
        if (on.has(i)) break;
        if (L.roadClass[i] !== 0) { if (!insideLoop(tiles, W, xx, yy)) want.add(i); break; }
      }
    }
  }
  let widened = 0;
  for (const i of want) if (L.roadClass[i] === ROAD_STREET && new BuildRoadCommand(i % W, Math.floor(i / W), ROAD_AVENUE).execute(world)) widened++;
  return { found: want.size, widened };
}

/** Whether tile (x, y) is inside the loop (ray casting through the course's tile centres). */
function insideLoop(tiles: readonly number[], W: number, x: number, y: number): boolean {
  let inside = false;
  for (let k = 0, j = tiles.length - 1; k < tiles.length; j = k++) {
    const xi = tiles[k] % W, yi = Math.floor(tiles[k] / W), xj = tiles[j] % W, yj = Math.floor(tiles[j] / W);
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A new avenue RING_GAP tiles outside the course (on the half nearest the city's middle with `half`). Returns tiles built. */
function ring(world: World, half: boolean, openOnly = false): { band: number; built: number; already: number; refused: Record<string, number> } {
  const tiles = courseOf(world) ?? [];
  const W = world.grid.width, H = world.grid.height, L = world.layers, on = new Set(tiles);
  let cx = 0, cy = 0, n = 0;
  for (let i = 0; i < L.zone.length; i++) if (L.devLevel[i] > 0) { cx += i % W; cy += Math.floor(i / W); n++; }
  cx /= Math.max(1, n); cy /= Math.max(1, n);
  let lx = 0, ly = 0;
  for (const t of tiles) { lx += t % W; ly += Math.floor(t / W); }
  lx /= tiles.length; ly /= tiles.length;
  const want = new Set<number>();
  for (const t of tiles) {
    const x = t % W, y = Math.floor(t / W);
    if (half && (x - lx) * (cx - lx) + (y - ly) * (cy - ly) < 0) continue;   // the far half
    for (let dy = -RING_GAP; dy <= RING_GAP; dy++) for (let dx = -RING_GAP; dx <= RING_GAP; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== RING_GAP) continue;
      const xx = x + dx, yy = y + dy, i = yy * W + xx;
      if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1 || on.has(i)) continue;
      if (insideLoop(tiles, W, xx, yy)) continue;
      // Exactly RING_GAP from the course, no nearer: the band itself.
      let near = false;
      for (let ey = -RING_GAP + 1; ey < RING_GAP && !near; ey++) for (let ex = -RING_GAP + 1; ex < RING_GAP && !near; ex++) if (on.has((yy + ey) * W + xx + ex)) near = true;
      if (!near) want.add(i);
    }
  }
  let built = 0, already = 0;
  const refused: Record<string, number> = {};
  for (const i of want) {
    const x = i % W, y = Math.floor(i / W);
    if (L.roadClass[i] >= ROAD_AVENUE) { already++; continue; }
    const occupied = L.building[i] !== 0 || (L.zone[i] !== 0 && L.devLevel[i] > 0);
    if (occupied && openOnly) { refused.occupied = (refused.occupied ?? 0) + 1; continue; }   // open land only: no home cleared
    if (occupied) new BulldozeCommand(x, y).execute(world);
    const cmd = new BuildRoadCommand(x, y, ROAD_AVENUE);
    if (cmd.execute(world)) built++;
    else { const why = String((cmd as unknown as { failReason?: string }).failReason ?? (L.rail[i] ? 'rail' : L.terrain[i] === 1 ? 'water' : L.freeway?.[i] ? 'freeway' : 'other')); refused[why] = (refused[why] ?? 0) + 1; }
  }
  return { band: want.size, built, already, refused };
}

/**
 * Drawn routes to race on a city (after its traffic settles), each its points, length, scenery, load and prize:
 *   sug-short, sug-medium, sug-long  Suggest a route at each length
 *   station                          the tightest loop round the station most riders board at
 *   paid0, paid1, paid2              the best-paid loops of many squares and 2:1 rectangles round the city (each
 *                                    sharing at most half its tiles with one before)
 *   plain                            the loop with no scenery either way nearest the median prize
 */
export interface DrawnCandidate { spec: string; points: number[]; length: number; scenery: number; load: number; prize: number; ms?: number }

function nearestUsable(world: World, x: number, y: number, reach = 6): number {
  const c = routeContext(world), W = world.grid.width, H = world.grid.height;
  if (!c) return -1;
  let best = -1, bd = Infinity;
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
    const xx = Math.round(x) + dx, yy = Math.round(y) + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    const j = yy * W + xx, d = dx * dx + dy * dy;
    if (c.ok[j] && c.part[j] === c.main && d < bd) { bd = d; best = j; }
  }
  return best;
}

function candidateOf(world: World, spec: string, points: number[]): DrawnCandidate | null {
  const r = joinPoints(world, points);
  if (!r.ok) return null;
  const p = drawnPrize(r)!;
  return { spec, points, length: r.length, scenery: Math.round(1000 * r.scenery) / 1000, load: Math.round(10000 * r.load) / 10000, prize: Math.round(1000 * p.total) / 1000 };
}

/** A rectangle's corners round (cx, cy), half sizes hx, hy, snapped to the roads a route may use. */
function rectPoints(world: World, cx: number, cy: number, hx: number, hy: number): number[] | null {
  const pts = [[cx - hx, cy - hy], [cx + hx, cy - hy], [cx + hx, cy + hy], [cx - hx, cy + hy]].map(([x, y]) => nearestUsable(world, x, y));
  return pts.every((p) => p >= 0) && new Set(pts).size === 4 ? pts : null;
}

export function drawCandidates(world: World): DrawnCandidate[] {
  const out: DrawnCandidate[] = [];
  const W = world.grid.width, L = world.layers;
  for (const size of ['short', 'medium', 'long'] as const) {
    const t0 = Date.now();
    if (suggestDraft(world, size)) { const c = candidateOf(world, 'sug-' + size, [...draftPoints(world)]); if (c) out.push({ ...c, ms: Date.now() - t0 }); }
    clearDraft(world);
  }
  // The station most riders board at, and the tightest loop round it.
  const st = [...(world.traffic?.rail.stations ?? [])].sort((a, b) => b.boardings - a.boardings)[0];
  if (st) {
    const sx = st.anchor % W, sy = Math.floor(st.anchor / W);
    for (let h = 5; h <= 30; h++) { const p = rectPoints(world, sx, sy, h, h); const c = p && candidateOf(world, 'station', p); if (c) { out.push(c); break; } }
  }
  // Many loops round the city: squares and 2:1 rectangles on a grid of centres over the homes.
  let x0 = W, y0 = world.grid.height, x1 = 0, y1 = 0;
  for (let i = 0; i < L.zone.length; i++) if (L.zone[i] === ZONE_R && L.devLevel[i] > 0) { const x = i % W, y = (i - x) / W; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const many: DrawnCandidate[] = [];
  const step = Math.max(12, Math.round(Math.max(x1 - x0, y1 - y0) / 14));
  for (let cy = y0; cy <= y1; cy += step) for (let cx = x0; cx <= x1; cx += step) {
    for (const h of [8, 12, 17, 22, 27]) for (const [hx, hy] of [[h, h], [h * 1.3, h * 0.65], [h * 0.65, h * 1.3]]) {
      const p = rectPoints(world, cx, cy, Math.round(hx), Math.round(hy));
      const c = p && candidateOf(world, 'grid', p);
      if (c) many.push(c);
    }
  }
  many.sort((a, b) => b.prize - a.prize);
  const picked: Set<number>[] = [];
  const tilesOf = (c: DrawnCandidate) => new Set(joinPoints(world, c.points).tiles);
  for (const c of many) {
    if (picked.length >= 3) break;
    const t = tilesOf(c);
    if (picked.some((s) => { let n = 0; for (const x of t) if (s.has(x)) n++; return n / Math.min(t.size, s.size) > 0.5; })) continue;
    picked.push(t); out.push({ ...c, spec: 'paid' + (picked.length - 1) });
  }
  const plain = many.filter((c) => Math.abs(c.scenery) < 0.05);
  if (plain.length) { const med = many[many.length >> 1]?.prize ?? 1; plain.sort((a, b) => Math.abs(a.prize - med) - Math.abs(b.prize - med)); out.push({ ...plain[0], spec: 'plain' }); }
  void MARATHON_DRAW;
  return out;
}

/** Load a city, let its traffic settle as a race does, and list its drawn candidates (with timing of the parts). */
export function drawCandidatesOf(saveText: string, noRail = false): { pop: number; ctxMs: number; candidates: DrawnCandidate[]; joinMs: number[] } {
  const world = load(saveText);
  if (noRail) removeRail(world);
  const sim = startSim(world);
  sim.tick(16);
  let t0 = Date.now();
  routeContext(world);
  const ctxMs = Date.now() - t0;
  const candidates = drawCandidates(world);
  // Joining as the player taps: each point of the longest candidate added in turn, the loop joined after each.
  const joinMs: number[] = [];
  const longest = [...candidates].sort((a, b) => b.length - a.length)[0];
  if (longest) for (let k = 1; k <= longest.points.length; k++) { t0 = performance.now(); joinPoints(world, longest.points.slice(0, k)); joinMs.push(Math.round(10 * (performance.now() - t0)) / 10); }
  return { pop: world.stats.population, ctxMs, candidates, joinMs };
}

export interface MarathonRunOptions {
  route: RouteSize;
  /** A drawn route to bid for instead of an offered one (its points). */
  points?: number[];
  /** Fixes, each `name` (before the race) or `name@break` (in the break). */
  fixes: string[];
  /** Medal limits to try instead of the shipped ones (sim/marathon.ts MARATHON.medals). */
  medals?: typeof MARATHON.medals;
  /** Let a smaller city bid (to try a city just under the marathon's minimum). */
  minPopulation?: number;
  /** Trials for a harder race: the route finder's preference for courses that carry more traffic (MARATHON_ROUTES.weight.load), and wave 2's size (spectators × this). */
  loadWeight?: number;
  wave2?: number;
  /** Trial: the route finder's shut-in and only-road judges × this (they push courses onto quiet roads). */
  shutInWeight?: number;
  /** Trial: route legs follow busy roads (MARATHON_ROUTES.busy). */
  busy?: number;
  /** The finish crowd: its share of the places (MARATHON.finishShare), the crowd × this, and the places per resident (MARATHON.seatsShare). */
  finish?: number;
  crowd?: number;
  small?: number;
  noRail?: boolean;
}

/** The arch as the card would show it: its course index, catchment, stations in walking distance (carrying), few could reach. */
export interface MarathonArch { k: number; of: number; catch: number; stations: number; carrying: number; few: boolean }
/** Trial: a rail-free copy of the city (every station, line and track removed before the race, traffic settled). */

export interface MarathonWave { medal: string | null; fill: number; held: number; cross: number; jam: number; crowdJam: number; walk: number; few: boolean; arch?: MarathonArch }
export interface MarathonRunResult {
  pop: number; route: RouteSize; tiles: number; load: number;
  /** The city's money in the save (what a player has to spend on fixes), before the runner tops it up. */
  money: number;
  waves: MarathonWave[]; medal: string | null; cause?: string; pc: number; pcCap: number;
  /** A drawn route: the prize multiplier it was bid for (MARATHON_DEF.pcMult). */
  prize?: number;
  fixes: Record<string, unknown>; ms: number; error?: string;
  /** Doors at the finish. */
  finish?: number;
}

/** Load a save's text (a .citysave.json) as a world. */
function load(text: string): World {
  return deserialize(decodeSaveFile(text).snapshot);
}

/** Run the rest of the race on another of the offered routes (a trial: no tool lets the player do this). */
function swap(world: World, to: RouteSize | null): Record<string, unknown> {
  const e = world.bigEvent;
  if (!e?.course) return { error: 'no course' };
  const sizes: RouteSize[] = ['short', 'medium', 'long'];
  const want = to ?? sizes[(sizes.indexOf(e.course.size) + 1) % 3];
  const r = marathonOffers(world).find((x) => x.size === want);
  if (!r) return { error: 'no route of that size' };
  e.course = { size: r.size, tiles: [...r.tiles], load: e.course.load };
  return { to: r.size, tiles: r.tiles.length };
}

/** Trial D: every street within MARATHON.finishRing tiles of the finish doors widened to an avenue (the course itself too: it is open between the waves). */
function widenFinish(world: World): number {
  const W = world.grid.width, H = world.grid.height, L = world.layers, R = MARATHON.finishRing;
  const near = new Set<number>();
  for (const d of finishDoors(world)) {
    const x = d % W, y = Math.floor(d / W);
    for (let yy = Math.max(0, y - R); yy <= Math.min(H - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(W - 1, x + R); xx++) if (L.roadClass[yy * W + xx] === ROAD_STREET) near.add(yy * W + xx);
  }
  let n = 0;
  for (const i of near) if (new BuildRoadCommand(i % W, Math.floor(i / W), ROAD_AVENUE).execute(world)) n++;
  return n;
}

/**
 * Trial D: a station within walking distance of the finish (leisure.event.walk.tiles, as at the fair) on a line of its
 * own to the densest housing 25–50 tiles away, on open land where it can.
 */
function finishStation(world: World): Record<string, unknown> {
  const fin = finishDoors(world), W = world.grid.width, H = world.grid.height, L = world.layers;
  if (fin.length === 0) return { error: 'no finish' };
  const fx = Math.round(fin.reduce((s, d) => s + (d % W), 0) / fin.length), fy = Math.round(fin.reduce((s, d) => s + Math.floor(d / W), 0) / fin.length);
  const walk = BALANCE.leisure.event.walk.tiles, on = new Set(courseOf(world) ?? []);
  const access = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && (L.roadClass[y * W + x] === ROAD_STREET || L.roadClass[y * W + x] === ROAD_AVENUE);
  const place = (px: number, py: number, R: number): { x: number; y: number } | null => {
    for (const open of [true, false]) for (let r = 0; r <= R; r++) for (let y = py - r; y <= py + r; y++) for (let x = px - r; x <= px + r; x++) {
      if (Math.max(Math.abs(x - px), Math.abs(y - py)) !== r || x < 3 || y < 3 || x >= W - 3 || y >= H - 3) continue;
      const i = y * W + x;
      if (L.roadClass[i] !== 0 || L.building[i] !== 0 || on.has(i) || (L.rail[i] & RAIL_SUBWAY)) continue;
      if (open ? L.devLevel[i] > 0 || L.terrain[i] === 1 : L.zone[i] === 0) continue;
      if (!(access(x + 1, y) || access(x - 1, y) || access(x, y + 1) || access(x, y - 1))) continue;
      if ((L.rail[i - 1] & RAIL_SUBWAY) || (L.rail[i + 1] & RAIL_SUBWAY) || (L.rail[i - 2] & RAIL_SUBWAY) || (L.rail[i + 2] & RAIL_SUBWAY)) continue;
      new BulldozeCommand(x, y).execute(world);
      if (world.placeBuilding(x, y, BUILDING_SUBWAY_STATION, 0)) return { x, y };
    }
    return null;
  };
  // The densest housing 25–50 tiles from the finish.
  let best: { x: number; y: number; s: number } | null = null;
  for (let y = 8; y < H - 8; y += 3) for (let x = 8; x < W - 8; x += 3) {
    const d = Math.abs(x - fx) + Math.abs(y - fy);
    if (d < 25 || d > 50) continue;
    let s2 = 0;
    for (let yy = y - 7; yy <= y + 7; yy++) for (let xx = x - 7; xx <= x + 7; xx++) { const i = yy * W + xx; if (L.zone[i] === ZONE_R) s2 += L.devLevel[i]; }
    if (!best || s2 > best.s) best = { x, y, s: s2 };
  }
  const money0 = world.budget.money, subwayBefore = L.rail.map((v) => v & RAIL_SUBWAY);
  world.budget.money = 1e12;
  const a = place(fx, fy, walk - 1), b = best ? place(best.x, best.y, 6) : null;
  if (!a || !b) { world.budget.money = money0; return { error: 'noStations', a, b }; }
  const [p, q] = a.x <= b.x ? [a, b] : [b, a];
  // Track from the west station's east end to the east station's west end, then along y.
  let x = p.x + 2, y = p.y, ok = true;
  const lay = (tx: number, ty: number) => { const i = ty * W + tx; if (L.rail[i] & RAIL_SUBWAY) return true; return world.layTrack(tx, ty, RAIL_SUBWAY); };
  ok = lay(x, y);
  while (ok && x !== q.x - 2) { x += Math.sign(q.x - 2 - x); ok = lay(x, y); }
  while (ok && y !== q.y) { y += Math.sign(q.y - y); ok = lay(x, y); }
  const B = BALANCE as unknown as { rail: { track: Record<number, { cost: number }> }; buildings: Record<number, { cost: number }> };
  const tiles = L.rail.reduce((n, v, i) => n + ((v & RAIL_SUBWAY) && !subwayBefore[i] ? 1 : 0), 0);
  const cost = Math.round(tiles * (B.rail.track?.[RAIL_SUBWAY]?.cost ?? 0) + 2 * (B.buildings?.[BUILDING_SUBWAY_STATION]?.cost ?? 0) + (1e12 - world.budget.money));
  world.budget.money = money0 - cost;
  return { finishStation: `${a.x},${a.y}`, homeStation: `${b.x},${b.y}`, track: ok, tiles, cost };
}

/** The finish arch moved (as the player drags it) to the spot K/8 of the way through the course's finish spots. */
function moveArch(world: World, k: number): Record<string, unknown> {
  const tiles = courseOf(world), spots = finishSpots(world);
  if (!tiles || spots.length === 0) return { error: 'no spot' };
  const at = spots[Math.min(spots.length - 1, Math.floor((k / 8) * spots.length))];
  if (!moveFinish(world, tiles[at])) return { error: 'refused' };
  return { arch: archNow(world) };
}

/** Every station (and its platforms) bulldozed, and every rail track taken up: the city as a player with no rail has it. */
export function removeRail(world: World): void {
  for (const b of [...world.buildings]) if (hasPlatforms(b.kind) || stationPlatform(b.kind, 0).length > 0 || b.kind === BUILDING_SUBWAY_STATION) new BulldozeCommand(b.tx, b.ty).execute(world);
  const L = world.layers, W = world.grid.width;
  for (let i = 0; i < L.rail.length; i++) if (L.rail[i] !== 0) { L.rail[i] = 0; world.grid.markDirty(i % W, Math.floor(i / W)); }
  world.railVersion++;
}

/** The arch now, as the card shows it. */
export function archNow(world: World): MarathonArch | undefined {
  const k = finishIndex(world), p = finishPreview(world, k);
  if (!p) return undefined;
  return { k, of: courseOf(world)?.length ?? 0, catch: Math.round(100 * p.reach) / 100, stations: p.stations.length, carrying: p.stations.filter((s) => s.carries).length, few: p.few };
}

/**
 * Trial: a longer line from the finish: a station within walking distance of it and 3 more in the densest housing in
 * different directions 20–60 tiles out, joined in a chain (west to east) by subway track.
 */
function finishLine(world: World): Record<string, unknown> {
  const fin = finishDoors(world), W = world.grid.width, H = world.grid.height, L = world.layers;
  if (fin.length === 0) return { error: 'no finish' };
  const fx = Math.round(fin.reduce((s, d) => s + (d % W), 0) / fin.length), fy = Math.round(fin.reduce((s, d) => s + Math.floor(d / W), 0) / fin.length);
  const walk = BALANCE.leisure.event.walk.tiles, on = new Set(courseOf(world) ?? []);
  const access = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && (L.roadClass[y * W + x] === ROAD_STREET || L.roadClass[y * W + x] === ROAD_AVENUE);
  const place = (px: number, py: number, R: number): { x: number; y: number } | null => {
    for (const open of [true, false]) for (let r = 0; r <= R; r++) for (let y = py - r; y <= py + r; y++) for (let x = px - r; x <= px + r; x++) {
      if (Math.max(Math.abs(x - px), Math.abs(y - py)) !== r || x < 3 || y < 3 || x >= W - 3 || y >= H - 3) continue;
      const i = y * W + x;
      if (L.roadClass[i] !== 0 || L.building[i] !== 0 || on.has(i)) continue;
      if (open ? L.devLevel[i] > 0 || L.terrain[i] === 1 : L.zone[i] === 0) continue;
      if (!(access(x + 1, y) || access(x - 1, y) || access(x, y + 1) || access(x, y - 1))) continue;
      let clear = true;
      for (let d = -2; d <= 2; d++) if (L.rail[i + d] & RAIL_SUBWAY) clear = false;
      if (!clear) continue;
      new BulldozeCommand(x, y).execute(world);
      if (world.placeBuilding(x, y, BUILDING_SUBWAY_STATION, 0)) return { x, y };
    }
    return null;
  };
  // The densest housing in each quarter round the finish, 20–60 tiles out; the three best quarters.
  const quarters: { x: number; y: number; s: number }[] = [];
  for (const [qx, qy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let best: { x: number; y: number; s: number } | null = null;
    for (let y = 8; y < H - 8; y += 3) for (let x = 8; x < W - 8; x += 3) {
      if (Math.sign(x - fx) !== qx || Math.sign(y - fy) !== qy) continue;
      const d = Math.abs(x - fx) + Math.abs(y - fy);
      if (d < 20 || d > 60) continue;
      let s2 = 0;
      for (let yy = y - 7; yy <= y + 7; yy++) for (let xx = x - 7; xx <= x + 7; xx++) { const i = yy * W + xx; if (L.zone[i] === ZONE_R) s2 += L.devLevel[i]; }
      if (!best || s2 > best.s) best = { x, y, s: s2 };
    }
    if (best) quarters.push(best);
  }
  quarters.sort((a, b) => b.s - a.s);
  const money0 = world.budget.money, subwayBefore = L.rail.map((v) => v & RAIL_SUBWAY);
  world.budget.money = 1e12;
  const stations = [place(fx, fy, walk - 1), ...quarters.slice(0, 3).map((q) => place(q.x, q.y, 6))].filter((p): p is { x: number; y: number } => p !== null);
  if (stations.length < 2) { world.budget.money = money0; return { error: 'noStations', stations }; }
  stations.sort((p, q) => p.x - q.x);
  const lay = (tx: number, ty: number) => { const i = ty * W + tx; if (L.rail[i] & RAIL_SUBWAY) return true; return world.layTrack(tx, ty, RAIL_SUBWAY); };
  const joined: boolean[] = [];
  for (let k = 0; k + 1 < stations.length; k++) {
    const p = stations[k], q = stations[k + 1];
    let x = p.x + 2, y = p.y, ok = lay(x, y);
    while (ok && x !== q.x - 2) { x += Math.sign(q.x - 2 - x); ok = lay(x, y); }
    while (ok && y !== q.y) { y += Math.sign(q.y - y); ok = lay(x, y); }
    joined.push(ok);
  }
  const B = BALANCE as unknown as { rail: { track: Record<number, { cost: number }> }; buildings: Record<number, { cost: number }> };
  const tiles = L.rail.reduce((n, v, i) => n + ((v & RAIL_SUBWAY) && !subwayBefore[i] ? 1 : 0), 0);
  const cost = Math.round(tiles * (B.rail.track?.[RAIL_SUBWAY]?.cost ?? 0) + stations.length * (B.buildings?.[BUILDING_SUBWAY_STATION]?.cost ?? 0) + (1e12 - world.budget.money));
  world.budget.money = money0 - cost;
  return { stations: stations.map((p) => `${p.x},${p.y}`), joined, tiles, cost };
}

/** Raise the avenues near the course to highways. Returns how many tiles. */
function highway(world: World): number {
  const tiles = courseOf(world) ?? [];
  const on = new Set(tiles), W = world.grid.width, H = world.grid.height, L = world.layers;
  let n = 0;
  const near = new Set<number>();
  for (const t of tiles) {
    const x = t % W, y = Math.floor(t / W);
    for (let dy = -WIDEN_REACH; dy <= WIDEN_REACH; dy++) for (let dx = -WIDEN_REACH; dx <= WIDEN_REACH; dx++) {
      const xx = x + dx, yy = y + dy, i = yy * W + xx;
      if (xx >= 0 && yy >= 0 && xx < W && yy < H && !on.has(i) && L.roadClass[i] === ROAD_AVENUE) near.add(i);
    }
  }
  for (const i of near) if (new BuildRoadCommand(i % W, Math.floor(i / W), ROAD_HIGHWAY).execute(world)) n++;
  return n;
}

/** Widen the streets near the course. Returns how many tiles. */
function widen(world: World): number {
  const tiles = courseOf(world) ?? [];
  const on = new Set(tiles), W = world.grid.width, H = world.grid.height, L = world.layers;
  const near = new Set<number>();
  for (const t of tiles) {
    const x = t % W, y = Math.floor(t / W);
    for (let dy = -WIDEN_REACH; dy <= WIDEN_REACH; dy++) for (let dx = -WIDEN_REACH; dx <= WIDEN_REACH; dx++) {
      const xx = x + dx, yy = y + dy, i = yy * W + xx;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H || on.has(i) || L.roadClass[i] !== ROAD_STREET) continue;
      near.add(i);
    }
  }
  let n = 0;
  for (const i of near) if (new BuildRoadCommand(i % W, Math.floor(i / W), ROAD_AVENUE).execute(world)) n++;
  return n;
}

/**
 * A subway line across the course: a station by the loop's middle, and one beyond the course on each side along `axis`
 * (0: west–east, 1: north–south), in the densest housing there. Returns where the stations went, or an error.
 */
function line(world: World, axis: 0 | 1): Record<string, unknown> {
  const tiles = courseOf(world) ?? [];
  const W = world.grid.width, H = world.grid.height, L = world.layers;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const t of tiles) { const x = t % W, y = Math.floor(t / W); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = Math.round((x0 + x1) / 2), cy = Math.round((y0 + y1) / 2);
  const access = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && (L.roadClass[y * W + x] === ROAD_STREET || L.roadClass[y * W + x] === ROAD_AVENUE);
  const on = new Set(tiles);
  // A station on open land if there is any within R (no home cleared, no PC), else on the nearest lot.
  const place = (px: number, py: number, R: number): { x: number; y: number } | null => {
    for (const open of [true, false]) for (let r = 0; r <= R; r++) for (let y = py - r; y <= py + r; y++) for (let x = px - r; x <= px + r; x++) {
      if (Math.max(Math.abs(x - px), Math.abs(y - py)) !== r || x < 3 || y < 3 || x >= W - 3 || y >= H - 3) continue;
      const i = y * W + x;
      if (L.roadClass[i] !== 0 || L.building[i] !== 0 || on.has(i) || (L.rail[i] & RAIL_SUBWAY)) continue;
      if (open ? L.devLevel[i] > 0 || L.terrain[i] === 1 : L.zone[i] === 0) continue;
      if (!(access(x + 1, y) || access(x - 1, y) || access(x, y + 1) || access(x, y - 1))) continue;
      let clear = true;
      for (let d = -2; d <= 2; d++) { const j = axis === 0 ? y * W + x + d : (y + d) * W + x; if (j < 0 || j >= W * H || (L.rail[j] & RAIL_SUBWAY)) clear = false; }
      if (!clear) continue;
      new BulldozeCommand(x, y).execute(world);
      if (world.placeBuilding(x, y, BUILDING_SUBWAY_STATION, axis === 0 ? 0 : 1)) return { x, y };
    }
    return null;
  };
  // The densest housing beyond the course on one side: R levels in a 15 × 15 window along the axis.
  const half = axis === 0 ? (x1 - x0) / 2 : (y1 - y0) / 2;
  const beyond = (side: 1 | -1): { x: number; y: number } | null => {
    let best: { x: number; y: number; s: number } | null = null;
    for (let d = Math.ceil(half) + 6; d <= half + 40; d += 3) for (let o = -12; o <= 12; o += 3) {
      const x = axis === 0 ? cx + side * d : cx + o, y = axis === 0 ? cy + o : cy + side * d;
      if (x < 8 || y < 8 || x >= W - 8 || y >= H - 8) continue;
      let s = 0;
      for (let yy = y - 7; yy <= y + 7; yy++) for (let xx = x - 7; xx <= x + 7; xx++) { const i = yy * W + xx; if (L.zone[i] === ZONE_R) s += L.devLevel[i]; }
      if (!best || s > best.s) best = { x, y, s };
    }
    return best;
  };
  const money0 = world.budget.money;
  const subwayBefore = L.rail.map((v) => v & RAIL_SUBWAY);
  world.budget.money = 1e12;
  const mid = place(cx, cy, 8), a = beyond(-1), b = beyond(1);
  const sa = a ? place(a.x, a.y, 6) : null, sb = b ? place(b.x, b.y, 6) : null;
  const stations = [sa, mid, sb].filter((p): p is { x: number; y: number } => p !== null);
  if (!mid || stations.length < 2) { world.budget.money = money0; return { error: 'noStations', stations }; }
  // Track between neighbouring stations, out of each one's end along the axis, then an L to the next.
  const lay = (ax: number, ay: number, bx: number, by: number): boolean => {
    for (const first of [axis, 1 - axis]) {
      const laid: number[] = [];
      let x = ax, y = ay, ok = true;
      const step = (dir: number) => {
        if (dir === 0) while (ok && x !== bx) { x += Math.sign(bx - x); ok = tryLay(x, y); }
        else while (ok && y !== by) { y += Math.sign(by - y); ok = tryLay(x, y); }
      };
      const tryLay = (tx: number, ty: number) => { const i = ty * W + tx; if (L.rail[i] & RAIL_SUBWAY) return true; if (!world.layTrack(tx, ty, RAIL_SUBWAY)) return false; laid.push(i); return true; };
      ok = tryLay(x, y);
      step(first); step(1 - first);
      if (ok) return true;
      for (const i of laid) L.rail[i] &= ~RAIL_SUBWAY;
      world.railVersion++;
    }
    return false;
  };
  const ends = (p: { x: number; y: number }, toward: 1 | -1) => (axis === 0 ? { x: p.x + 2 * toward, y: p.y } : { x: p.x, y: p.y + 2 * toward });
  const track: boolean[] = [];
  for (let k = 0; k + 1 < stations.length; k++) {
    const p = ends(stations[k], 1), q = ends(stations[k + 1], -1);
    track.push(lay(p.x, p.y, q.x, q.y));
  }
  // layTrack and placeBuilding charge nothing: charge what the rail tools would (BALANCE.rail track and the station's price).
  const B = BALANCE as unknown as { rail: { track: Record<number, { cost: number }> }; buildings: Record<number, { cost: number }> };
  const laidTiles = L.rail.reduce((n, v, i) => n + ((v & RAIL_SUBWAY) && !subwayBefore[i] ? 1 : 0), 0);
  const cost = Math.round(laidTiles * (B.rail.track?.[RAIL_SUBWAY]?.cost ?? 0) + stations.length * (B.buildings?.[BUILDING_SUBWAY_STATION]?.cost ?? 0) + (1e12 - world.budget.money));
  world.budget.money = money0 - cost;
  return { stations: stations.map((p) => `${p.x},${p.y}`), track, tiles: laidTiles, cost };
}

/** The course's traffic per tile at the end of wave 1 (the runner keeps it), for marshals moved in the break. */
let waveOneVolume: Map<number, number> | null = null;

function applyFix(world: World, fix: string, info: Record<string, unknown>): void {
  const m = /^m(\d+)(bad|wave)?$/.exec(fix);
  if (m && world.bigEvent) {
    const n = Number(m[1]), how = m[2];
    const picked = how === 'wave'
      ? pickMarshals(world, n, (c) => waveOneVolume?.get(c.i) ?? 0, false)
      : pickMarshals(world, n, (c) => c.side, how === 'bad');
    world.bigEvent.marshals = picked;
    const W = world.grid.width;
    info[fix] = { what: picked.map((i) => `${i % W},${Math.floor(i / W)}`), cost: 0, pc: 0 };
    return;
  }
  const money = world.budget.money, pc = world.budget.politicalCapital;
  world.budget.politicalCapital = 1e6;   // clearing homes for a road costs PC: let the fix through, and say what it took
  let what: unknown;
  if (fix === 'widen') what = widen(world);
  else if (fix === 'line') what = line(world, 0);
  else if (fix === 'line2') what = line(world, 1);
  else if (fix === 'ring') what = ring(world, false);
  else if (fix === 'half') what = ring(world, true);
  else if (fix === 'parallel') what = parallel(world);
  else if (fix === 'highway') what = highway(world);
  else if (fix === 'open') what = ring(world, false, true);
  else if (fix === 'fwiden') what = widenFinish(world);
  else if (fix === 'fstation') what = finishStation(world);
  else if (fix === 'fline') what = finishLine(world);
  else if (/^arch\d$/.test(fix)) what = moveArch(world, Number(fix.slice(4)));
  else if (fix === 'swap' || fix === 'swapshort' || fix === 'swapmedium' || fix === 'swaplong') what = swap(world, fix === 'swap' ? null : fix.slice(4) as RouteSize);
  else what = 'unknown fix';
  info[fix] = { what, cost: Math.round(money - world.budget.money), pc: Math.round(1e6 - world.budget.politicalCapital) };
  world.budget.politicalCapital = pc;
}

/** One whole race on the save, with the fixes; the medals and numbers of each wave. */
export function runMarathon(saveText: string, opt: MarathonRunOptions): MarathonRunResult {
  const t0 = Date.now();
  setBigEventDebug(true);
  const shipped = JSON.parse(JSON.stringify(MARATHON.medals)), shippedMin = MARATHON_DEF.minPopulation;
  const shippedLoad = MARATHON_ROUTES.weight.load, shippedSessions = MARATHON_DEF.sessions;
  const shippedInside = MARATHON_ROUTES.weight.inside, shippedOnly = MARATHON_ROUTES.weight.onlyRoad;
  const shippedBusy = MARATHON_ROUTES.busy;
  const shippedFinish = MARATHON.finishShare, shippedShare = MARATHON.seatsShare;
  if (opt.finish !== undefined) MARATHON.finishShare = opt.finish;
  if (opt.small !== undefined) MARATHON.seatsShare = opt.small;
  if (opt.crowd !== undefined) (MARATHON_DEF as { sessions: typeof shippedSessions }).sessions = shippedSessions.map((s) => ({ ...s, size: (s.size ?? 1) * opt.crowd! }));
  if (opt.busy !== undefined) MARATHON_ROUTES.busy = opt.busy;
  if (opt.shutInWeight !== undefined) { MARATHON_ROUTES.weight.inside = shippedInside * opt.shutInWeight; MARATHON_ROUTES.weight.onlyRoad = shippedOnly * opt.shutInWeight; }
  if (opt.loadWeight !== undefined) MARATHON_ROUTES.weight.load = opt.loadWeight;
  if (opt.wave2 !== undefined) (MARATHON_DEF as { sessions: typeof shippedSessions }).sessions = shippedSessions.map((s, k) => (k === 1 ? { ...s, size: opt.wave2 } : s));
  if (opt.minPopulation !== undefined) MARATHON_DEF.minPopulation = opt.minPopulation;
  if (opt.medals) Object.assign(MARATHON.medals, JSON.parse(JSON.stringify(opt.medals)));
  try {
    const world = load(saveText);
    if (opt.noRail) removeRail(world);
    const sim = startSim(world);
    const saved = world.budget.money;
    world.budget.money = Math.max(world.budget.money, 1e8);
    world.budget.politicalCapital = Math.max(world.budget.politicalCapital, pcCap(world));
    sim.tick(16);   // traffic settles
    const money = saved;
    const out: MarathonRunResult = { pop: world.stats.population, money, route: opt.route, tiles: 0, load: 0, waves: [], medal: null, pc: 0, pcCap: pcCap(world), fixes: {}, ms: 0 };
    if (!bidBigEvent(world, 'marathon', opt.points ? { points: opt.points } : opt.route)) {
      const why = bidBlocker(world, 'marathon');
      const error = why === 'population' ? `${Math.round(world.stats.population)} residents, under the marathon's ${MARATHON_DEF.minPopulation} (try --minpop)` : why ?? (marathonOffers(world).some((r) => r.size === opt.route) ? 'bid refused' : 'no route of that size');
      return { ...out, error, ms: Date.now() - t0 };
    }
    out.tiles = world.bigEvent!.course!.tiles.length;
    out.prize = MARATHON_DEF.pcMult!(world, world.bigEvent!);
    out.load = world.bigEvent!.course!.load ?? 0;
    const before = opt.fixes.filter((f) => !f.endsWith('@break')), inBreak = opt.fixes.filter((f) => f.endsWith('@break')).map((f) => f.slice(0, -6));
    for (const f of before) applyFix(world, f, out.fixes);
    sim.tick(2 * BALANCE.transit.flowInterval);   // the city takes the fixes in before the gun
    startBigEvent(world);
    const e = world.bigEvent!;
    out.finish = finishDoors(world).length;
    const arch1 = archNow(world);
    let arch2: MarathonArch | undefined;
    let fixed = inBreak.length === 0, guard = 0;
    waveOneVolume = null;
    let doorsSeen: Record<string, number> | undefined;
    while (world.bigEvent === e && e.phase === 'running' && guard++ < 5000) {
      // While wave 1 runs, keep its traffic on each course tile (the last pass's): where marshals would help most.
      if (e.session === 0 && e.tallies[0].start >= 0 && world.traffic && world.tick % BALANCE.transit.flowInterval === 0) {
        const t = world.traffic, vol = new Map<number, number>();
        for (const i of courseOf(world) ?? []) vol.set(i, trafficVolume(t, i) - t.event.volume[i]);
        waveOneVolume = vol;
        // Where the spectators went (the last pass): the finish doors' arrivals ÷ their places, the others', and those turned back.
        const f = t.event.field, fin = new Set(finishDoors(world));
        let fl = 0, fc = 0, ol = 0, oc = 0;
        for (const d of MARATHON_DEF.doors!(world)) { const l = Math.min(f.doorLoad[d], f.doorCap[d]); if (fin.has(d)) { fl += l; fc += f.doorCap[d]; } else { ol += l; oc += f.doorCap[d]; } }
        const n = (doorsSeen?.passes ?? 0) + 1, avg = (k: string, v: number) => ((doorsSeen?.[k] ?? 0) * (n - 1) + v) / n;
        doorsSeen = { passes: n, finishIn: avg('finishIn', fc > 0 ? fl / fc : 0), otherIn: avg('otherIn', oc > 0 ? ol / oc : 0), demand: avg('demand', f.demand), stranded: avg('stranded', f.stranded), finishLoad: avg('finishLoad', fl), places: fc + oc, finishDoors: fin.size, doors: MARATHON_DEF.doors!(world).length };
      }
      if (!fixed && e.session === 1 && e.tallies[1].start < 0) { for (const f of inBreak) applyFix(world, f, out.fixes); fixed = true; }
      if (e.session === 1 && e.tallies[1].start >= 0 && !arch2) arch2 = archNow(world);
      sim.tick(1);
    }
    out.waves = e.tallies.map((t, k) => ({ medal: t.medal, fill: tallyFill(t), held: tallyHeld(t), cross: tallyCross(t), jam: tallyStreetJam(t), crowdJam: tallyCrowdJam(t), walk: tallyWalk(t), few: fewReached(t), arch: k === 0 ? arch1 : arch2 }));

    if (doorsSeen) out.fixes.doors = doorsSeen;
    out.medal = e.medal; out.cause = e.cause; out.pc = e.pcReward; out.ms = Date.now() - t0;
    return out;
  } finally {
    Object.assign(MARATHON.medals, shipped);
    MARATHON_DEF.minPopulation = shippedMin;
    MARATHON_ROUTES.weight.load = shippedLoad;
    MARATHON_ROUTES.weight.inside = shippedInside; MARATHON_ROUTES.weight.onlyRoad = shippedOnly;
    MARATHON_ROUTES.busy = shippedBusy;
    MARATHON.finishShare = shippedFinish; MARATHON.seatsShare = shippedShare;
    (MARATHON_DEF as { sessions: typeof shippedSessions }).sessions = shippedSessions;
  }
}
