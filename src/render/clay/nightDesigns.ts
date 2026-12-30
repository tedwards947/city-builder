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

const SMALL = 8;
/** Upstairs and ground-floor shares, and the pool of light in front, by use. */
const SHARES: Record<NightUse, [number, number, number]> = { home: [0.4, 0.45, 0.22], shop: [0.4, 0.85, 0.8], office: [0.2, 0.55, 0.45], civic: [0.35, 0.6, 0.35] };

/** The design under a one-tile lot's dressing: a garden or a shop front (suburbProps.ts, shopProps.ts: 'res-1/2/0/0.8') leaves the building where it was. */
export const plainDesign = (id: string): string => id.replace(/^((?:res|com|ind)-[^/]+)\/.*$/, '$1');

const designs = new Map<string, NightDesign>();

/** The night look of a sprite, read once. Every sprite has one: with no windows it still hides what stands behind it. */
export function nightDesign(id: string): NightDesign | undefined {
  const known = designs.get(id);
  if (known) return known;
  const m = CLAY_SPRITE_DATA[id], sky = SKYLINE_DATA[id];
  if (!m || !sky) return undefined;
  const use = useOf(id), panes = drawnPanes(id), plot = m.right - m.left + 1, bytes = atob(sky);
  let low = 0;
  for (const p of panes) low = Math.max(low, p[0][1] + p[0][3]);
  // The ground floor: a storey of the lowest windows (a tile is `plot` wide for one-tile designs, half of it for a merged lot).
  const storey = id.includes('/') ? plot * 0.07 : plot * 0.13;
  const ground = Uint8Array.from(panes, (p) => (p[0][1] + p[0][3] > low - storey ? 1 : 0));
  const small = use === 'home' && panes.length <= SMALL, [share, groundShare, pool] = small ? [0.7, 0.75, SHARES.home[2]] : SHARES[use];
  const d: NightDesign = {
    use, small, panes, ground, groundShare, pool: panes.length ? pool : 0,
    // A whole glass front has hundreds of panes: a lower share, or it outshines everything around it.
    share: use === 'home' || panes.length < 60 ? share : share * Math.max(0.6, Math.sqrt(60 / panes.length)),
    skyline: Float32Array.from({ length: 16 }, (_, c) => { const v = bytes.charCodeAt(c); return v === 255 ? Infinity : v / 254 * m.h; }),
  };
  designs.set(id, d);
  return d;
}
