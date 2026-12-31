// Which building designs a place prefers, by its feel (sim/people.ts; the owner's picks 2026-12-30, Graphics' list in
// review/feels). LOOK ONLY and ?debug=true only: with no people running every lot keeps today's design. Nothing here is
// saved, nothing in the simulation reads it.
//
//   Which lots   Each lot has a fixed draw (lotDraw). It takes the look while that is under the place's share: up to
//                STRONG or QUIET of the lots, more where the feel is stronger, and fewer where a feel has only a design
//                or two for that zone and level, so a street is never one building over and over.
//   Edges        A lot goes by the feel at a fixed spot up to half a patch away from it, so an edge is ragged and mixes.
//   No flicker   A lot changes only after the place has wanted the same thing for HOLD_DAYS running, and a lot already in
//                a look leaves it later than it came. Lots wait different times, so a street turns building by building.
//                A city just loaded, and a lot just built or rebuilt, take their look at once.
//   Levels       Only designs of the lot's own level, so a building never looks bigger or smaller than it is. The one
//                exception: in a suburb a level-2 home is drawn as a detached house, and so is a nicer house (World.house)
//                wherever it stands. That goes for all of them, not a share.

import type { World } from '../../sim/World';
import { FEELS, peopleMap, type Feel } from '../../sim/people';
import { isNicerHouse } from '../../sim/suburbs';
import { ZONE_C, ZONE_R } from '../../sim/constants';
import { lotDraw } from '../../sim/lotLook';
import { BALANCE } from '../../data/balance';
import { CHUNK_SIZE } from '../../sim/Grid';

const STRONG = 0.75;
/** A tourist strip is its stalls and hotels: too few shops and nothing reads from far out. */
const STREET = 0.6;
/** `mix`: ten designs handed out by where a lot is (mixAt), so none has its own like beside it or across the street. */
interface Look { share: number; designs: Readonly<Record<string, readonly string[]>>; mix?: true }
/** 0 to 9 for a tile: the same number is never nearer than three tiles off, and 0, 4 and 8 are never side by side or back to back. */
const mixAt = (world: World, i: number): number => { const W = world.grid.width, x = i % W; return (x + 3 * ((i - x) / W)) % 10; };

/** A tourist strip's hotels (tourProps.ts HOTELS): one in five of the shops that take the look (owner: "fewer, about 1 in 5"). */
const HOTEL = 'hotel', HOTEL_IDS = ['com-3-c', 'com-3-g', 'com-3-c-wealthy'];

const DETACHED = ['res-1', 'res-1-b', 'res-1-c', 'res-1-d', 'res-1-e'];

/** By zone and level; 'house' is a suburb's nicer house. Clay sprite ids. A feel not here (everyday, industrial) changes no buildings. */
const LOOKS: Partial<Record<Feel, Look>> = {
  nightlife: { share: STRONG, designs: {
    'res-3': ['res-3-e', 'res-3-b', 'res-3-g'],
    'com-1': ['com-1-d'],
    'com-2': ['com-2-d', 'com-2-e', 'com-2-e-communal', 'com-2-c', 'com-2-a-wealthy'],
    'com-3': ['com-3-g', 'com-3-i', 'com-3-d', 'com-3-b', 'com-3-c-wealthy'],
  } },
  hipster: { share: STRONG, designs: {
    'res-3': ['res-3-b', 'res-3-e', 'res-3-communal', 'res-3-green'],
    'com-1': ['com-1-b', 'com-1-c-green'],
    'com-2': ['com-2-c'],
    'com-3': ['com-3-i', 'com-3-green', 'com-3-communal'],
  } },
  // Never was anything else: the pale, polished designs.
  bougie: { share: STRONG, designs: {
    'res-2': ['res-2-wealthy', 'res-2-d-wealthy'],
    'res-3': ['res-3-wealthy', 'res-3-d-wealthy', 'res-3-c'],
    'com-1': ['com-1-b-wealthy', 'com-1-wealthy'],
    'com-2': ['com-2-a-wealthy', 'com-2-wealthy'],
    'com-3': ['com-3-wealthy', 'com-3-b', 'com-3-c-wealthy'],
  } },
  // The hipster street ten years on: mostly the same brick buildings (twice, so most lots draw them), and a new one among them.
  // The glass-topped ones are three lots in ten, never side by side (owner: "repetitive"); old brick, cafes and lofts between.
  gentrified: { share: STRONG, mix: true, designs: {
    'res-3': ['res-3-loft', 'res-3-b', 'res-3-terrace', 'res-3-g', 'res-3-loft-b', 'res-3-stack', 'res-3-communal', 'res-3-e', 'res-3-loft-c', 'res-3-green'],
    'com-1': ['com-1-b'],
    'com-2': ['com-2-c'],
    'com-3': ['com-3-loft', 'com-3-i', 'com-3-studio', 'com-3-communal', 'com-3-loft-b', 'com-3-gables', 'com-3-d', 'com-3-j', 'com-3-loft-c', 'com-3-green'],
  } },
  // Students: bright shared houses on the small lots (studentHouses.ts), stalls and long tables before the shops.
  // Dorms on the dense ones, seven in ten, with one big fraternity house in ten.
  college: { share: STRONG, mix: true, designs: {
    'res-1': ['res-1', 'res-1-b', 'res-1-c'],
    'res-2': ['res-1', 'res-1-b', 'res-1-c'],
    'res-3': ['res-3-dorm', 'res-3-b', 'res-3-dorm-b', 'res-3-communal', 'res-3-dorm-c', 'res-3-dorm', 'res-3-greek', 'res-3-dorm-b', 'res-3-g', 'res-3-dorm-c'],
    'com-1': ['com-1-b', 'com-1-e'],
    'com-2': ['com-2-communal', 'com-2-b', 'com-2-e'],
    'com-3': ['com-3-communal', 'com-3-d', 'com-3'],
  } },
  // Always detached houses (owner, 2026-12-30: no terraces or blocks in a suburb), at levels 1 and 2 and for a nicer house
  // alike, so a lot keeps the same house as it goes up. The garden painted round it shows how nice it is.
  suburb: { share: STRONG, designs: {
    'res-1': DETACHED,
    'res-2': DETACHED,
    house: DETACHED,
    'com-1': ['com-1-b', 'com-1-c'],
  } },
  // Mostly the same shops as anywhere, and one in five a hotel of three kinds. Two the same are five apart in the list, which
  // never puts them side by side, corner to corner or straight across a street of one or two tiles.
  tourist: { share: STREET, mix: true, designs: {
    'com-1': ['com-1-b', 'com-1-c', 'com-1-e'],
    'com-2': ['com-2-b', 'com-2-c', 'com-2-e'],
    'com-3': [HOTEL, 'com-3', 'com-3-d', 'com-3-j', 'com-3-e', HOTEL, 'com-3', 'com-3-d', 'com-3-j', 'com-3-e'],
  } },
};
const BY_FEEL = FEELS.map((f) => LOOKS[f]), SUBURB = FEELS.indexOf('suburb'), NIGHTLIFE = FEELS.indexOf('nightlife'), HIPSTER = FEELS.indexOf('hipster'), TOURIST = FEELS.indexOf('tourist');
/** Feels a merged shop's front can take. */
const FRONTS = new Set([NIGHTLIFE, HIPSTER, FEELS.indexOf('bougie'), FEELS.indexOf('gentrified'), TOURIST]);

/** The most of a street that may share `n` designs: 1 → 30%, 2 → 50%, 3 → 70%. */
const roomFor = (n: number): number => 0.1 + 0.2 * n;
/** A look must be wanted this many days running before a lot changes: from HOLD_DAYS to twice that, by the lot (20 days = 80 s at 1×). */
const HOLD_DAYS = 20;
/** A lot in a look keeps it until its place's share is this far under its draw. */
const KEEP = 0.12;

interface State {
  /** Per tile: the feel the lot has taken on (an index into FEELS), 0 none; one it is waiting to take; the days it has waited. */
  look: Uint8Array; next: Uint8Array; days: Uint8Array;
  /** What stood on the lot at the last check (`standing`), 0 nothing. */
  stood: Uint8Array;
  /** 1 for a shop in a nightlife place whichever look it took, and the days the place has been otherwise. */
  night: Uint8Array; nightDays: Uint8Array;
  tick: number; version: number;
}
const states = new WeakMap<World, State>();

/** A code for the building on a lot: when it changes the lot was rebuilt, and may choose again. */
const standing = (world: World, i: number): number => 1 + world.layers.zone[i] * 16 + world.layers.devLevel[i] * 2 + (isNicerHouse(world, i) ? 1 : 0) + (world.layers.lot[i] ? 128 : 0);

function designsAt(world: World, i: number, feel: number): readonly string[] | undefined {
  const L = world.layers, zone = L.zone[i], d = BY_FEEL[feel]?.designs;
  if (!d || L.lot[i] !== 0 || (zone !== ZONE_R && zone !== ZONE_C)) return undefined;   // merged lots and pairs keep their own art
  if (zone === ZONE_R && isNicerHouse(world, i) && d.house) return d.house;
  return d[`${zone === ZONE_R ? 'res' : 'com'}-${Math.min(3, L.devLevel[i])}`];
}

/** What the lot on tile `i` would look like if it could choose today. */
function wanted(world: World, i: number, map: NonNullable<ReturnType<typeof peopleMap>>, now: number): number {
  const W = world.grid.width, H = world.grid.height, S = map.size, x = i % W, y = (i - x) / W;
  const L = world.layers;
  // A merged shop or pair keeps its own building, and takes only what stands along its front (clay/shopProps.ts).
  if (L.lot[i] !== 0) {
    if (L.zone[i] !== ZONE_C) return 0;
    const q = Math.floor(y / S) * map.cols + Math.floor(x / S), f = map.feel[q];
    return FRONTS.has(f) && lotDraw(i, 1003) < (f === TOURIST ? STREET : STRONG) * (0.6 + 0.4 * map.strength[q] / 255) + (f === now ? KEEP : 0) ? f : 0;
  }
  const house = L.zone[i] === ZONE_R && L.devLevel[i] <= 2 && L.lot[i] === 0;
  if (house && (isNicerHouse(world, i) || map.feel[Math.floor(y / S) * map.cols + Math.floor(x / S)] === SUBURB)) return SUBURB;
  const px = Math.max(0, Math.min(W - 1, Math.floor(x + 0.5 + (lotDraw(i, 1001) - 0.5) * S))), py = Math.max(0, Math.min(H - 1, Math.floor(y + 0.5 + (lotDraw(i, 1002) - 0.5) * S)));
  const q = Math.floor(py / S) * map.cols + Math.floor(px / S), feel = map.feel[q];
  if (feel === 255 || feel === 0) return 0;
  const designs = designsAt(world, i, feel);
  if (!designs) return 0;
  if (house && feel === SUBURB) return feel;
  const share = Math.min(roomFor(designs.length), BY_FEEL[feel]!.share * (0.6 + 0.4 * map.strength[q] / 255));
  return lotDraw(i, 1003) < share + (feel === now ? KEEP : 0) ? feel : 0;
}

/**
 * Once a frame, before the buildings are drawn: an eighth of the lots a tick, so each once a game day (all of them the
 * first time). Adds to `stale` the chunks with a lot that changed.
 */
export function updateFeelLooks(world: World, stale: (chunk: number) => void): void {
  const map = peopleMap(world);
  if (!map) return;
  const n = world.grid.width * world.grid.height, had = states.get(world);
  if (had && had.tick === world.tick) return;
  const s = had ?? { look: new Uint8Array(n), next: new Uint8Array(n), days: new Uint8Array(n), stood: new Uint8Array(n), night: new Uint8Array(n), nightDays: new Uint8Array(n), tick: world.tick, version: 0 };
  if (!had) states.set(world, s);
  // Ticks since the last frame, at most a day's worth: each looks at its own eighth.
  const every = BALANCE.ticksPerDay, first = had ? Math.max(s.tick + 1, world.tick - every + 1) : 0, last = had ? world.tick : every - 1;
  s.tick = world.tick;
  const { zoned, zonedCount } = world.index, W = world.grid.width, L = world.layers;
  for (let t = first; t <= last; t++) for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if ((i & 7) % every !== t % every) continue;
    if (L.devLevel[i] === 0) { s.stood[i] = 0; s.look[i] = 0; s.next[i] = 0; s.days[i] = 0; continue; }
    const want = wanted(world, i, map, s.look[i]), now = standing(world, i), same = s.stood[i] === now;
    if (L.zone[i] === ZONE_C) {
      const x = i % W, y = (i - x) / W, night = map.feel[Math.floor(y / map.size) * map.cols + Math.floor(x / map.size)] === NIGHTLIFE ? 1 : 0;
      if (night === s.night[i]) s.nightDays[i] = 0;
      else if (!same || ++s.nightDays[i] >= HOLD_DAYS) {   // the whole place at once: it is one pavement
        s.night[i] = night; s.nightDays[i] = 0;
        stale(Math.floor(y / CHUNK_SIZE) * world.grid.chunkCols + Math.floor(x / CHUNK_SIZE));
      }
    }
    s.stood[i] = now;
    if (want === s.look[i]) { s.next[i] = want; s.days[i] = 0; continue; }
    if (same) {
      if (want !== s.next[i]) { s.next[i] = want; s.days[i] = 0; }
      if (++s.days[i] < HOLD_DAYS * (1 + lotDraw(i, 1004))) continue;
    }
    s.look[i] = want; s.next[i] = want; s.days[i] = 0; s.version++;
    const x = i % W;
    stale(Math.floor((i - x) / W / CHUNK_SIZE) * world.grid.chunkCols + Math.floor(x / CHUNK_SIZE));
  }
}

/** A nicer house is one from the tick it is made, before its lot is next looked at: it never shows as a terrace. */
function lookOf(world: World, i: number): number {
  const s = states.get(world);
  return !s ? 0 : world.house[i] !== 0 && isNicerHouse(world, i) ? SUBURB : s.look[i];
}

/** The feel the lot on tile `i` has taken on, or null: for what is drawn on the lot, so it goes with its building. */
export function feelLookAt(world: World, i: number): Feel | null {
  const look = lookOf(world, i);
  return look ? FEELS[look] : null;
}

/** Whether the shop on tile `i` stands in a nightlife place, whichever look it took itself. */
export const inNightlife = (world: World, i: number): boolean => states.get(world)?.night[i] === 1;

/** Goes up whenever a lot takes on or leaves a look (feelLookAt). For streets, feelAt goes with peopleMap(world).version. */
export const feelLookVersion = (world: World): number => states.get(world)?.version ?? 0;

/** The designs the lot on tile `i` picks from because of its place's feel, or undefined for today's own choice. */
export function feelDesigns(world: World, i: number): readonly string[] | undefined {
  const look = lookOf(world, i);
  const list = look ? designsAt(world, i, look) : undefined;
  if (!list || list.length !== 10 || !BY_FEEL[look]!.mix) return list;
  const id = list[mixAt(world, i)];
  return id === HOTEL ? HOTEL_IDS : [id];
}
