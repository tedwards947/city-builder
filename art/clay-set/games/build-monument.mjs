// The monument's pictures and monumentData.ts:  node art/clay-set/games/build-monument.mjs   (a few seconds; see venue.mjs)
import { buildVenue } from './venue.mjs';

await buildVenue({ name: 'monument', w: 2, d: 2, Hp: 236, bare: ['silver', 'bronze'], data: () => '' });
