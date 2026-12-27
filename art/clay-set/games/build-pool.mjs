// The aquatics center's pictures and poolData.ts:  node art/clay-set/games/build-pool.mjs   (about 15 s; see venue.mjs)
import { buildVenue } from './venue.mjs';

const box = (r, t, at) => `{ x0: ${t(r.x)}, x1: ${t(r.x + r.w)}, y0: ${at(r.z, 0)}, y1: ${at(r.z + r.d, 0)} }`;
await buildVenue({ name: 'pool', w: 5, d: 4, Hp: 412, data: (p, t, at) => `/** On screen, in tiles from the plot's top-left: the water of the lanes and of the diving pool, and the tips of the diving boards, low to high. */
export const POOL_PLACE = {
  race: ${box(p.race, t, at)},
  dive: ${box(p.dive, t, at)},
  boards: [${p.tower.y.map((y) => `{ x: ${t(p.tower.x)}, y: ${at(p.tower.z, y)} }`).join(', ')}],
  /** The water under the boards. */
  foot: ${at(p.tower.z, 0)},
} as const;
` });
