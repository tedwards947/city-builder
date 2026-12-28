// The athletes' village's pictures and villageData.ts:  node art/clay-set/games/build-village.mjs   (about 30 s; see venue.mjs)
import { buildVenue } from './venue.mjs';

await buildVenue({ name: 'village', w: 8, d: 6, Hp: 612, bare: ['empty'], data: (p, t, at) => `/** On screen, in tiles from the plot's top-left: the walk down the middle, the paths across, the fountain, the Games' fire bowl and the flags. */
export const VILLAGE_PLACE = {
  walk: { x0: ${t(p.walk.x0)}, x1: ${t(p.walk.x1)}, y0: ${at(p.walk.z0, 0)}, y1: ${at(p.walk.z1, 0)} },
  paths: [${p.paths.map((z) => at(z, 0)).join(', ')}],
  fountain: { x: ${t(p.fountain.x)}, y: ${at(p.fountain.z, 0)}, r: ${t(p.fountain.r)}, bowl: ${at(p.fountain.z, 3.5)} },
  /** The rim of the Games' fire bowl. */
  fire: { x: ${t(p.fire.x)}, y: ${at(p.fire.z, p.fire.y)}, r: ${t(p.fire.r)} },
  /** The Games' flags: their poles, and the height of a pole's top. */
  flags: { x: [${p.flags.map(t).join(', ')}], y: ${at(p.flagZ, p.flagH)} },
} as const;
` });
