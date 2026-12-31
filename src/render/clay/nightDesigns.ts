// What each building design does with its windows at night (render/nightLights.ts): how many are lit, for how long and in
// what color, and the light it throws on the ground in front.

import { CLAY_SPRITE_DATA } from './claySpriteData';
import { SKYLINE_DATA } from './skylineData';
import { drawnPanes, type PaneRect } from './windows';

/** Light colors: homes (three warm ones), offices, shops, street lamps. The order things are painted in. */
export const TONES = ['#ffc977', '#ffb95c', '#ffdf9e', '#ffeac0', '#ffd68c', '#fff1cf'] as const;
export const TONE_OFFICE = 3, TONE_SHOP = 4, TONE_LAMP = 5;

/** Homes go to bed; shops and bars stay lit longer; offices empty out; the hospital and the fire station never close. */
export type NightUse = 'home' | 'shop' | 'office' | 'civic';

export interface NightDesign {
  use: NightUse;
  /** A house with a handful of windows: most are lit, and for longer, or a suburb would look empty. */
  small: boolean;
  panes: readonly (readonly PaneRect[])[];
  /** Panes from this one on are slices of a shop's whole front, lit as one from its own painting (shopFront.ts). `front`: that front. */
  frontFrom: number; front: PaneRect | null;
  /** Per pane: 1 on the ground floor (a shop front, a lobby). */
  ground: Uint8Array;
  /** The share of windows that light up in an evening, upstairs and on the ground floor. */
  share: number; groundShare: number;
  /** The light on the pavement in front, 0 to 1. */
  pool: number;
  /** A sprite's 16 columns: highest solid row in sprite pixels, or Infinity. */
  skyline: Float32Array;
}

const useOf = (id: string): NightUse =>
  /^res|\/r-|garden-tower|riverside-lofts/.test(id) ? 'home'
    : /^com|c-mall|c-wide|c-tall|market-hall|mega-mall|grand-hotel|mudweiser/.test(id) ? 'shop'
      : /c-tower|signature-office|research-park|uniformal/.test(id) ? 'office' : 'civic';

/** Designs with hours of their own: [upstairs, ground floor, pool of light]. */
const OWN: Record<string, [number, number, number]> = { 'uniformal-studios': [0.12, 1, 0], 'research-park': [0.3, 0.55, 0.45], 'grand-hotel': [0.42, 0.9, 0.8], 'market-hall': [0.6, 0.9, 0.8] };
const SMALL = 8;
/** Upstairs and ground-floor shares, and the pool of light in front, by use. */
const SHARES: Record<NightUse, [number, number, number]> = { home: [0.4, 0.45, 0.22], shop: [0.4, 0.85, 0.8], office: [0.2, 0.55, 0.45], civic: [0.35, 0.6, 0.35] };

/** The design under a one-tile lot's dressing: a garden or a shop front (suburbProps.ts, shopProps.ts: 'res-1/2/0/0.8') leaves the building where it was. */
export const plainDesign = (id: string): string => id.replace(/^((?:res|com|ind)-[^/]+)\/.*$/, '$1');

/** Glass halls: all of the glass glows, softly (shopFront.ts). */
const HALLS: Record<string, PaneRect> = { 'com-3-j': [36, 9, 58, 82], 'com-3-j-communal': [36, 9, 58, 82] };
export const isHall = (id: string): boolean => id in HALLS;
/** Fronts with more wall than glass: only their windows are lit. */
const WALLED = /^com-(2-d|3-c)/;
/** Shop glass is found by its colour, and goods, frames and flowers break it up: broken panes upstairs are squared off, and a broken shop front becomes one. */
function wholePanes(id: string, found: readonly (readonly PaneRect[])[], atGround: (p: readonly PaneRect[]) => boolean): { panes: (readonly PaneRect[])[]; frontFrom: number; front: PaneRect | null } {
  const box = (r: readonly PaneRect[]): PaneRect => { const x = Math.min(...r.map((q) => q[0])), y = Math.min(...r.map((q) => q[1])); return [x, y, Math.max(...r.map((q) => q[0] + q[2])) - x, Math.max(...r.map((q) => q[1] + q[3])) - y]; };
  const area = (r: readonly PaneRect[]): number => r.reduce((a, q) => a + q[2] * q[3], 0), low = found.filter(atGround), hall = HALLS[id], broken = hall !== undefined || (!WALLED.test(id) && low.some((p) => p.length > 1));
  const panes: (readonly PaneRect[])[] = [];
  if (!hall) for (const p of found) {
    if (broken && atGround(p)) continue;
    const b = box(p);
    // (Panes of a glass wall touch: a gap between them for the frame.)
    if (p.length > 1 && area(p) < 0.6 * b[2] * b[3]) continue;
    panes.push(b[2] >= 8 && b[3] >= 8 ? [[b[0], b[1], b[2] - 1.5, b[3] - 1.5]] : [b]);
  }
  if (!broken) return { panes, frontFrom: panes.length, front: null };
  const frontFrom = panes.length, front = hall ?? box(low.filter((p) => area(p) >= 10).flat()), n = Math.max(1, Math.round(front[2] / 8));
  for (let k = 0; k < n; k++) panes.push([[front[0] + front[2] * k / n, front[1], front[2] / n, front[3]]]);
  return { panes, frontFrom, front };
}

const designs = new Map<string, NightDesign>();

/** The night look of a sprite, read once. Every sprite has one: with no windows it still hides what stands behind it. */
export function nightDesign(id: string): NightDesign | undefined {
  const known = designs.get(id);
  if (known) return known;
  const m = CLAY_SPRITE_DATA[id], sky = SKYLINE_DATA[id];
  if (!m || !sky) return undefined;
  const use = useOf(id), found = drawnPanes(id), plot = m.right - m.left + 1, bytes = atob(sky);
  let low = 0;
  for (const p of found) low = Math.max(low, p[0][1] + p[0][3]);
  // The ground floor: a storey of the lowest windows (a tile is `plot` wide for one-tile designs, half of it for a merged lot).
  const storey = id.includes('/') ? plot * 0.07 : plot * 0.13;
  const atGround = (p: readonly PaneRect[]): boolean => p[0][1] + p[0][3] > low - storey;
  const { panes, frontFrom, front } = /^com-|^pairs\//.test(id) ? wholePanes(id, found, atGround) : { panes: found, frontFrom: found.length, front: null };
  const ground = Uint8Array.from(panes, (p, n) => (n >= frontFrom || atGround(p) ? 1 : 0));
  const own = id.slice(id.indexOf('/') + 1) in OWN, small = use === 'home' && panes.length <= SMALL, [share, groundShare, pool] = small ? [0.7, 0.75, SHARES.home[2]] : OWN[id.slice(id.indexOf('/') + 1)] ?? SHARES[use];
  const d: NightDesign = {
    use, small, panes, frontFrom, front, ground, groundShare, pool: panes.length ? pool : 0,
    // A whole glass front has hundreds of panes: a lower share, or it outshines everything around it.
    share: use === 'home' || own || panes.length < 60 ? share : share * Math.max(0.6, Math.sqrt(60 / panes.length)),
    skyline: Float32Array.from({ length: 16 }, (_, c) => { const v = bytes.charCodeAt(c); return v === 255 ? Infinity : v / 254 * m.h; }),
  };
  designs.set(id, d);
  return d;
}
