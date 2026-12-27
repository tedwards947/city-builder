// Inspect on a jammed road: one plain line saying who is on it and where they are going ("Jammed: mostly commuters and
// delivery trucks heading to the industrial blocks east. This entrance is full."). Nothing new is simulated: it reads
// the traffic pass (sim/TrafficData.ts). Each market has a volume on the tile and one quickest-way tree toward its
// doors, so walking `field.parent` from the tile reaches the door its trips head for, and the door's direction and
// kind of zone name the district. Volume counts both ways along the road, so "heading to" really means "travelling
// between here and": the destination end is the one the player can do something about.

import type { World } from '../sim/World';
import { ROAD_NONE } from '../sim/constants';
import { bigEventDef, bigEventVenue, type BigEventKind } from '../sim/bigEvents';
import { eventOn } from '../sim/eventDays';
import { shownRoadLoad, type TrafficData, type TrafficMarket } from '../sim/TrafficData';
import { t } from '../i18n';

/** The tile's load (volume ÷ capacity) from which this line is shown. */
export const JAM_LOAD = 1.0;
/** A market below this share of the tile's trips is not named. */
const MIN_SHARE = 0.12;
/** A door within this many tiles counts as "the way in": the tile is the last road before the district. */
const ENTRANCE_STEPS = 3;
/** The share of the trips that must reach their door that close for "this entrance is full". */
const ENTRANCE_SHARE = 0.5;

type MarketName = 'jobs' | 'shopping' | 'goods' | 'exports' | 'visitors' | 'leisure' | 'event' | BigEventKind | 'students' | 'campus';
type Dir = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw' | 'here';

const DIRS: Dir[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];   // by sector, clockwise from east on a screen (y grows down)

/** The compass direction from tile `from` to tile `to` (eight ways; 'here' within a tile of it). */
export function direction(width: number, from: number, to: number): Dir {
  const dx = (to % width) - (from % width), dy = Math.floor(to / width) - Math.floor(from / width);
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) return 'here';
  const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return DIRS[((sector % 8) + 8) % 8];
}

interface Group { name: MarketName; volume: number; door: number; steps: number }

/** The door a market's trips from road tile `i` head for, and how many tiles away it is (null: no way there). */
function doorOf(d: TrafficData, m: TrafficMarket, i: number): { door: number; steps: number } | null {
  let node = i, steps = 0;
  for (; steps < d.tiles; steps++) {
    const p = m.field.parent[node];
    if (p < 0) return { door: node % d.tiles, steps };
    if (steps > 0 && m.field.doorCap[node] > 0) return { door: node, steps };
    node = p;
    if (node >= d.tiles) return { door: node % d.tiles, steps: steps + 1 };   // onto track or a freeway: stop at its tile
  }
  return null;
}

/** Whose crowd an event trip to this door is: the fair's or the marathon's at its own doors, else the stadium's ('event'). They share one market. */
function crowdAt(world: World, door: number): BigEventKind | 'event' {
  const e = world.bigEvent, def = e && bigEventDef(e.kind);
  return e && def && !eventOn(world) && bigEventVenue(world, def).roads.includes(door) ? e.kind : 'event';
}

/** The jam line for road tile (tx, ty), or null when the tile is not over capacity (or the traffic pass has not run). */
export function jamLine(world: World, tx: number, ty: number): string | null {
  const d = world.traffic;
  if (!d || !world.grid.inBounds(tx, ty)) return null;
  const i = world.grid.idx(tx, ty), rc = world.layers.roadClass[i];
  if (rc === ROAD_NONE || shownRoadLoad(d, i, rc, false) < JAM_LOAD) return null;
  const named: [TrafficMarket, MarketName][] = [[d.jobs, 'jobs'], [d.shopping, 'shopping'], [d.goods, 'goods'], [d.exports, 'exports'], [d.visitors, 'visitors'], [d.leisure, 'leisure'], [d.event, 'event'], [d.students, 'students'], [d.campus, 'campus']];
  let total = 0;
  for (const [m] of named) total += m.volume[i];
  if (total <= 0) return null;
  const groups: Group[] = [];
  for (const [m, name] of named) {
    const v = m.volume[i];
    if (v / total < MIN_SHARE) continue;
    const at = doorOf(d, m, i);
    if (at) groups.push({ name: name === 'event' ? crowdAt(world, at.door) : name, volume: v, door: at.door, steps: at.steps });
  }
  if (groups.length === 0) return null;
  groups.sort((a, b) => b.volume - a.volume);
  const top = groups.slice(0, 2);

  const where = (g: Group): string => {
    const place = t(`ui.tileInfo.jam.where.${g.name}`), dir = direction(world.grid.width, i, g.door);
    return t('ui.tileInfo.jam.at', { place, dir: t(`ui.tileInfo.jam.dir.${dir}`) });
  };
  const who = (g: Group): string => t(`ui.tileInfo.jam.who.${g.name}`);
  let line: string;
  if (top.length === 2 && where(top[0]) !== where(top[1])) {
    line = t('ui.tileInfo.jam.two', { who1: who(top[0]), where1: where(top[0]), who2: who(top[1]), where2: where(top[1]) });
  } else {
    const names = top.length === 2 ? t('ui.tileInfo.jam.and', { a: who(top[0]), b: who(top[1]) }) : who(top[0]);
    line = t('ui.tileInfo.jam.one', { who: names, where: where(top[0]) });
  }
  // The last road before a district, full: most of the trips are within a few tiles of their door.
  let near = 0, all = 0;
  for (const g of groups) { all += g.volume; if (g.steps <= ENTRANCE_STEPS) near += g.volume; }
  return near / all >= ENTRANCE_SHARE ? line + ' ' + t('ui.tileInfo.jam.entrance') : line;
}
