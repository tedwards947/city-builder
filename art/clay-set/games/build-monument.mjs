// The monument's pictures and monumentData.ts:  node art/clay-set/games/build-monument.mjs   (a few seconds; see venue.mjs)
import { buildVenue } from './venue.mjs';

await buildVenue({ name: 'monument', w: 2, d: 2, Hp: 236, bare: ['silver', 'bronze'], data: (p, t, at) => `/** The dome on screen, in tiles from the plot's top-left: the middle of its foot, how wide it is and how high its top. */
export const MONUMENT_DOME = { x: ${t(p.dome.x)}, y: ${at(p.dome.z, p.dome.y)}, r: ${t(p.dome.r)}, top: ${at(p.dome.z, p.dome.y + p.dome.h)} } as const;
` });
