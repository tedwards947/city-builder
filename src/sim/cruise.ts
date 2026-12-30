// The classic car cruise (owner, 2026-12-29): once a game year the drive-in theater (BUILDING_DRIVE_IN) sends old
// cars round a short loop of streets. No bid, no medal, nothing to prepare, nothing to fail.
//
//   THE LOOP    `lengthMin`–`lengthMax` road tiles, closed, no tile twice, streets and avenues on land only (no highway,
//               bridge or level crossing), not folded back beside itself (the marathon's rule, marathonRoutes
//               thinLoop), and passing a road tile that touches the drive-in: it starts and ends there. The player
//               draws one or takes the suggested one (suggestCruiseLoop); last year's is the default while it still
//               holds. A town with no loop past its drive-in has no cruise ("it needs a block to circle").
//   RUNNING     `ticks` long (about 2 minutes at 1×). The loop is closed SOFTLY, as the marathon's course is
//               (TrafficData.roadClosure): its tiles stay roads and a car entering one pays `closureCost` street
//               tiles of time. The loop and the drive-in are held: no command, undo or redo may take them away
//               (bigEvents heldTiles). The crowd is for looks only (cruiseCrowd): no trips, no stadium clock.
//   THE BONUS   While the cars are out and for `bonusDays` after they are back: shops within `reach` tiles of the loop pay `shopBonus` more tax
//               (EconomySystem). That is all it pays.
//   WHEN        `repeatDays` after the last one started. Not while a big event (fair, marathon, Games) is running;
//               and a big event's session waits for a cruise to end, as it waits for a stadium game.
//
// SAVED: world.cruise (the loop, the tick the last one started, whether it is on). Null in a city that never held
// one, and then everything here is a no-op. Numbers: BALANCE.cruise.

import type { World, BuildingEntity } from './World';
import { BUILDING_DRIVE_IN, ROAD_AVENUE, ROAD_STREET, TERRAIN_WATER, ZONE_C } from './constants';
import { footprintTiles } from './buildingShapes';
import { isLevelCrossing } from './rail';
import { thinLoop, NECK_DRAWN } from './marathonRoutes';
import { setRoadClosure, type RoadClosure } from './TrafficData';
import { setEventWait, setHeldTiles } from './bigEvents';
import { BALANCE } from '../data/balance';

const C = BALANCE.cruise;

export interface CruiseState {
  /** The loop in driving order from the road tile by the drive-in; closed (the last touches the first). Kept as next year's default. */
  tiles: number[];
  /** The tick the last cruise started. */
  start: number;
  /** Cars are out now. */
  on: boolean;
}

/** Why a loop isn't allowed (null: it is). */
export type LoopRefusal = 'noDriveIn' | 'short' | 'long' | 'open' | 'twice' | 'road' | 'away' | 'thin';
/** Why no cruise can start now (null: one can). */
export type CruiseBlocker = 'tutorial' | 'noDriveIn' | 'on' | 'eventOn' | 'wait' | 'noLoop';

/** The city's drive-in, or null. */
export function driveIn(world: World): BuildingEntity | null {
  return world.buildings.find((b) => b.kind === BUILDING_DRIVE_IN) ?? null;
}

/** Whether a cruise may drive on road tile `i`: a street or an avenue on land, not a level crossing. */
export function cruiseRoad(world: World, i: number): boolean {
  const L = world.layers, rc = L.roadClass[i];
  return (rc === ROAD_STREET || rc === ROAD_AVENUE) && L.terrain[i] !== TERRAIN_WATER && L.freeway[i] === 0 && !isLevelCrossing(world, i);
}

/** Usable road tiles touching the drive-in (an edge, not a corner): those by its entrance (south) first. */
export function driveInRoads(world: World): number[] {
  const d = driveIn(world);
  if (!d) return [];
  const { width: W, height: H } = world.grid;
  const own = new Set(footprintTiles(W, H, d.tx, d.ty, d.kind, 0) ?? []);
  const south: number[] = [], rest: number[] = [];
  for (const i of own) {
    const x = i % W, y = (i - x) / W;
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (own.has(j) || !cruiseRoad(world, j)) continue;
      const list = dy === 1 ? south : rest;
      if (!list.includes(j)) list.push(j);
    }
  }
  return [...south, ...rest];
}

const touches = (a: number, b: number, W: number): boolean => {
  const d = Math.abs(a - b);
  return (d === 1 && Math.floor(a / W) === Math.floor(b / W)) || d === W;
};

/** Why `tiles` can't be a cruise loop, or null. It need not start at the drive-in (startCruise turns it so that it does). */
export function loopRefusal(world: World, tiles: readonly number[]): LoopRefusal | null {
  const roads = driveInRoads(world);
  if (!driveIn(world)) return 'noDriveIn';
  const W = world.grid.width, n = tiles.length;
  if (new Set(tiles).size !== n) return 'twice';
  for (const i of tiles) if (!cruiseRoad(world, i)) return 'road';
  if (n < C.lengthMin) return 'short';
  if (n > C.lengthMax) return 'long';
  for (let k = 0; k < n; k++) if (!touches(tiles[k], tiles[(k + 1) % n], W)) return 'open';
  if (!tiles.some((i) => roads.includes(i))) return 'away';
  if (thinLoop(tiles, W, false, NECK_DRAWN)) return 'thin';
  return null;
}

/** The loop turned to start at its road tile by the drive-in (the entrance's first). */
function fromDriveIn(world: World, tiles: readonly number[]): number[] {
  const at = driveInRoads(world).map((r) => tiles.indexOf(r)).find((k) => k >= 0) ?? 0;
  return [...tiles.slice(at), ...tiles.slice(0, at)];
}

/** Built shop tiles within `reach` tiles of the loop (a square reach, corners included). */
export function loopShops(world: World, tiles: readonly number[]): number[] {
  const { width: W, height: H } = world.grid, L = world.layers, r = C.reach;
  const seen = new Set<number>(), out: number[] = [];
  for (const t of tiles) {
    const x = t % W, y = (t - x) / W;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (seen.has(j)) continue;
      seen.add(j);
      if (L.zone[j] === ZONE_C && L.devLevel[j] > 0 && L.abandoned[j] === 0) out.push(j);
    }
  }
  return out;
}

// ── The suggested loop ──

/** The shortest way from `from` to `to` over cruise roads, never through `block`; null if none within `limit` tiles. Both ends included. */
function way(world: World, from: number, to: number, block: Set<number>, limit: number): number[] | null {
  const W = world.grid.width, N = W * world.grid.height;
  const prev = new Map<number, number>([[from, -1]]);
  let frontier = [from];
  for (let d = 1; d <= limit && frontier.length > 0 && !prev.has(to); d++) {
    const next: number[] = [];
    for (const i of frontier) {
      const x = i % W;
      for (const j of [i - W, i + 1, i + W, i - 1]) {
        if (j < 0 || j >= N || (j === i + 1 && x === W - 1) || (j === i - 1 && x === 0)) continue;
        if (prev.has(j) || block.has(j) || !cruiseRoad(world, j)) continue;
        prev.set(j, i);
        next.push(j);
      }
    }
    frontier = next;
  }
  if (!prev.has(to)) return null;
  const out: number[] = [];
  for (let i = to; i !== -1; i = prev.get(i)!) out.push(i);
  return out.reverse();
}

const suggestCache = new WeakMap<World, { key: string; near: number; loops: number[][] }>();

/**
 * All that a loop and its shops can be read from, as one number: where the drive-in is, and which tiles within a
 * loop's reach of it a cruise may drive on or hold an open shop. A loop passes beside the drive-in and is at most
 * `lengthMax` long, so none of its tiles is more than half that away.
 */
function nearDriveIn(world: World): number {
  const d = driveIn(world);
  if (!d) return 0;
  const { width: W, height: H } = world.grid, L = world.layers, r = Math.ceil(C.lengthMax / 2) + 3 + C.reach;
  let h = d.ty * W + d.tx;
  for (let y = Math.max(0, d.ty - r); y <= Math.min(H - 1, d.ty + r); y++) for (let x = Math.max(0, d.tx - r); x <= Math.min(W - 1, d.tx + r); x++) {
    const i = y * W + x, road = cruiseRoad(world, i), shop = L.zone[i] === ZONE_C && L.devLevel[i] > 0 && L.abandoned[i] === 0;
    if (road || shop) h = (Math.imul(h, 31) + i * 4 + (road ? 1 : 0) + (shop ? 2 : 0)) | 0;
  }
  return h;
}

/**
 * A loop to offer: from a road tile by the drive-in (its entrance's first) out by one of its roads and back by
 * another. Round the block if that is long enough; otherwise out to a tile a little way off and back another way.
 * Of the loops found from the first start that has any: the one with the most shops along it, then the nearest
 * `lengthTarget`. Null when no loop passes the drive-in (a dead-end street, or a tree of roads). Cached until the
 * roads or the buildings change.
 */
export function suggestCruiseLoop(world: World): number[] | null {
  return suggestCruiseLoops(world)[0] ?? null;
}

/**
 * The loops to offer, best first (suggestCruiseLoop's is the first), each clearly different from those before it: it
 * shares at most `differShare` of the longer one's tiles (a block added is different; a corner moved is not). At most `offers`. Empty when no loop passes the drive-in.
 */
export function suggestCruiseLoops(world: World): number[][] {
  const key = `${world.roadNetVersion}|${world.layoutKey}`;
  const hit = suggestCache.get(world);
  if (hit && hit.key === key) return hit.loops;
  // The map changed, maybe nowhere near: the search is the costly part (10 ms and more on a big city).
  const near = nearDriveIn(world), loops = hit && hit.near === near ? hit.loops : findLoops(world);
  suggestCache.set(world, { key, near, loops });
  return loops;
}

function findLoops(world: World): number[][] {
  const W = world.grid.width, N = W * world.grid.height;
  for (const s of driveInRoads(world)) {
    const x = s % W;
    const out = [s - W, s + 1, s + W, s - 1].filter((j) => j >= 0 && j < N && !(j === s + 1 && x === W - 1) && !(j === s - 1 && x === 0) && cruiseRoad(world, j));
    if (out.length < 2) continue;
    const found: { tiles: number[]; score: number }[] = [];
    const take = (tiles: number[]) => {
      if (loopRefusal(world, tiles)) return;
      found.push({ tiles, score: loopShops(world, tiles).length * 1000 - Math.abs(tiles.length - C.lengthTarget) });
    };
    const only = new Set([s]);
    // Round the block: out by one road, back by another.
    for (let a = 0; a < out.length; a++) for (let b = a + 1; b < out.length; b++) {
      const p = way(world, out[a], out[b], only, C.lengthMax);
      if (p) take([s, ...p]);
    }
    // By way of a tile a little way off: there by the shortest way, back without touching the way there.
    const far: number[] = [];
    { const seen = new Set([s]); let frontier = [s];
      for (let d = 1; d <= C.lengthMax / 2 && frontier.length > 0; d++) {
        const next: number[] = [];
        for (const i of frontier) { const ix = i % W; for (const j of [i - W, i + 1, i + W, i - 1]) {
          if (j < 0 || j >= N || (j === i + 1 && ix === W - 1) || (j === i - 1 && ix === 0) || seen.has(j) || !cruiseRoad(world, j)) continue;
          seen.add(j); next.push(j); if (d >= 3) far.push(j);
        } }
        frontier = next;
      } }
    const step = Math.max(1, Math.ceil(far.length / C.suggestVias));
    for (let k = 0; k < far.length; k += step) {
      const v = far[k];
      for (const a of out) {
        const there = way(world, a, v, only, C.lengthMax);
        if (!there) continue;
        const block = new Set([s, ...there]);
        block.delete(v);
        for (const b of out) {
          if (b === a || block.has(b)) continue;
          const back = way(world, v, b, block, C.lengthMax - there.length);
          if (back) take([s, ...there, ...back.slice(1)]);
        }
      }
    }
    if (found.length === 0) continue;
    // Best first (the first found wins a tie, so the order is steady), then only those clearly different from the ones kept.
    found.sort((p, q) => q.score - p.score);
    const kept: number[][] = [];
    for (const f of found) {
      if (kept.length >= C.offers) break;
      const mine = new Set(f.tiles);
      if (kept.every((k) => k.filter((i) => mine.has(i)).length <= C.differShare * Math.max(k.length, f.tiles.length))) kept.push(f.tiles);
    }
    return kept;
  }
  return [];
}

/** Whether the loop closes a busy road: `busyTiles` or more of its tiles at congestion `busyAt` or over on the last traffic pass. */
export function loopBusy(world: World, tiles: readonly number[]): boolean {
  const c = world.layers.congestion;
  let n = 0;
  for (const i of tiles) if (c[i] >= C.busyAt) n++;
  return n >= C.busyTiles;
}

// ── The loop on offer (the card's choice: not saved) ──

const picks = new WeakMap<World, { key: string; k: number }>();
const pickKey = (world: World) => `${world.roadNetVersion}|${world.layoutKey}|${world.cruise?.start ?? -1}`;

/** The loops the card offers: last year's first while it still holds, then the suggested ones clearly different from it. */
export function cruiseOffers(world: World): number[][] {
  const sug = suggestCruiseLoops(world), last = world.cruise?.tiles;
  if (!last || last.length === 0 || loopRefusal(world, last) !== null) return sug;
  const mine = new Set(last);
  return [fromDriveIn(world, last), ...sug.filter((k) => k.filter((i) => mine.has(i)).length <= C.differShare * Math.max(k.length, last.length))].slice(0, C.offers);
}
/** Which of cruiseOffers the card shows now (0 again after any change to the map, and after a cruise). */
export function cruisePick(world: World): number {
  const p = picks.get(world), n = cruiseOffers(world).length;
  return p && p.key === pickKey(world) && p.k < n ? p.k : 0;
}
/** Step to the next loop on offer, round to the first again. */
export function nextCruiseOffer(world: World): void {
  const n = cruiseOffers(world).length;
  if (n > 0) picks.set(world, { key: pickKey(world), k: (cruisePick(world) + 1) % n });
}
/** The loop a cruise started from the card would take: the one picked. Null: none. */
export function cruiseOffered(world: World): number[] | null {
  return cruiseOffers(world)[cruisePick(world)] ?? null;
}

// ── When, and starting one ──

const ticksPerDay = () => BALANCE.ticksPerDay;

/** Cars are out now. */
export function cruiseOn(world: World): boolean { return world.cruise?.on === true; }
/**
 * Whether a cruise under way has lost its loop: a tile of it is no longer a road a cruise may use (gone, made a
 * highway, crossed by a track). CommandHistory refuses whatever would do that, as it refuses taking a held tile away.
 */
export function cruiseLoopBroken(world: World): boolean {
  const c = world.cruise;
  return !!c && c.on && c.tiles.some((i) => !cruiseRoad(world, i));
}

/** Days until the next cruise may start (0: now, as far as the calendar goes). */
export function cruiseWaitDays(world: World): number {
  const c = world.cruise;
  return c ? Math.max(0, Math.ceil((c.start + C.repeatDays * ticksPerDay() - world.tick) / ticksPerDay())) : 0;
}

/** The loop a cruise started now would take with none given: last year's while it still holds, else the suggested one. Null: none. */
export function cruiseDefaultLoop(world: World): number[] | null {
  const last = world.cruise?.tiles;
  if (last && last.length > 0 && loopRefusal(world, last) === null) return fromDriveIn(world, last);
  return suggestCruiseLoop(world);
}

/** Why no cruise can start now, or null. `tiles`: the loop wanted (the default when left out). */
export function cruiseBlocker(world: World, tiles?: readonly number[]): CruiseBlocker | null {
  if (world.tutorial) return 'tutorial';
  if (!driveIn(world)) return 'noDriveIn';
  if (cruiseOn(world)) return 'on';
  if (world.bigEvent?.phase === 'running') return 'eventOn';
  if (cruiseWaitDays(world) > 0) return 'wait';
  if (tiles ? loopRefusal(world, tiles) !== null : cruiseDefaultLoop(world) === null) return 'noLoop';
  return null;
}

/** Start the cruise on `tiles` (the default loop when left out). False, changing nothing, if it can't (cruiseBlocker). */
export function startCruise(world: World, tiles?: readonly number[]): boolean {
  if (cruiseBlocker(world, tiles) !== null) return false;
  const loop = tiles ? fromDriveIn(world, tiles) : cruiseDefaultLoop(world)!;
  world.cruise = { tiles: [...loop], start: world.tick, on: true };
  const d = driveIn(world)!;
  world.events.emit('cruiseStart', { tx: d.tx, ty: d.ty, tiles: loop.length, shops: loopShops(world, loop).length });
  return true;
}

/** One tick (EventDaySystem), only while a cruise is on: it ends after its time, or at once if its drive-in or its loop is gone (a save edited by hand: both are held). */
export function tickCruise(world: World): void {
  const c = world.cruise;
  if (!c || !c.on) return;
  if (world.tick - c.start < C.ticks && driveIn(world) && c.tiles.every((i) => world.layers.roadClass[i] === ROAD_STREET || world.layers.roadClass[i] === ROAD_AVENUE)) return;
  c.on = false;
  world.events.emit('cruiseOver', { shops: loopShops(world, c.tiles).length, days: C.bonusDays });
}

/** Make a loaded cruise safe: tiles on the map, a sane start; one that isn't is dropped. */
export function cleanLoadedCruise(world: World): void {
  const c = world.cruise;
  if (!c) return;
  const N = world.grid.width * world.grid.height;
  if (!Array.isArray(c.tiles) || !Number.isFinite(c.start) || c.tiles.some((i) => !Number.isInteger(i) || i < 0 || i >= N)) { world.cruise = null; return; }
  c.on = c.on === true && c.tiles.length > 0;
  c.start = Math.min(c.start, world.tick);   // never in the future: it would hold the loop, and every big event's session, until then
}

// ── For the picture (render/clay), read only ──

/** The crowd along the loop for looks, 0 to 1: its shops against `crowdShops`. 0 with no cruise on. */
export function cruiseCrowd(world: World): number {
  const c = world.cruise;
  return c?.on ? Math.min(1, loopShops(world, c.tiles).length / C.crowdShops) : 0;
}

export interface CruiseShow { tiles: number[]; anchor: number; crowd: number; start: number }
const showCache = new WeakMap<World, CruiseShow>();
/**
 * What the parade is drawn from: the loop in driving order (closed, tiles[0] the road tile by the drive-in), the
 * drive-in's anchor tile, the crowd (0 to 1, as it was at the start) and the tick it started (new each year). Null
 * unless cars are out. THE SAME OBJECT for the whole of one cruise: the drawing works its course out once per object.
 */
export function cruiseShow(world: World): CruiseShow | null {
  const c = world.cruise;
  if (!c?.on) return null;
  const hit = showCache.get(world);
  if (hit && hit.start === c.start && hit.tiles === c.tiles) return hit;
  const d = driveIn(world);
  if (!d) return null;
  const show = { tiles: c.tiles, anchor: world.grid.idx(d.tx, d.ty), crowd: cruiseCrowd(world), start: c.start };
  showCache.set(world, show);
  return show;
}

// ── The shop bonus ──

const bonusCache = new WeakMap<World, { start: number; edits: number; at: Uint8Array }>();

/** Days of the shop bonus left (0: none running). */
export function cruiseBonusDays(world: World): number {
  const c = world.cruise;
  if (!c || c.tiles.length === 0) return 0;
  // From the END of the cruise (the start, while its cars are still out): what the end message says is what is left.
  if (c.on) return C.bonusDays;
  return Math.max(0, Math.ceil((c.start + C.ticks + C.bonusDays * ticksPerDay() - world.tick) / ticksPerDay()));
}

/**
 * While the bonus runs: per tile, 1 where a shop is within reach of the loop (EconomySystem multiplies those shops'
 * tax by 1 + shopBonus). Null with no bonus running, and then nothing changes.
 */
export function cruiseShopTiles(world: World): Uint8Array | null {
  const c = world.cruise;
  if (!c || cruiseBonusDays(world) === 0) return null;
  const hit = bonusCache.get(world);
  if (hit && hit.start === c.start && hit.edits === world.grid.edits) return hit.at;
  const at = new Uint8Array(world.grid.width * world.grid.height);
  for (const i of loopShops(world, c.tiles)) at[i] = 1;
  bonusCache.set(world, { start: c.start, edits: world.grid.edits, at });
  return at;
}

// ── Hooks: the soft closure, the held tiles, and a big event's session waiting ──

let closure: { world: World; start: number; value: RoadClosure } | null = null;
setRoadClosure((world) => {
  const c = world.cruise;
  if (!c?.on) return null;
  if (!closure || closure.world !== world || closure.start !== c.start) closure = { world, start: c.start, value: { tiles: c.tiles, cost: C.closureCost } };
  return closure.value;
});

setHeldTiles((world) => {
  const c = world.cruise;
  if (!c?.on) return NONE;
  const d = driveIn(world);
  return d ? [...c.tiles, ...world.buildingTilesAt(d.tx, d.ty)] : c.tiles;
});
const NONE: readonly number[] = [];

setEventWait(cruiseOn);
