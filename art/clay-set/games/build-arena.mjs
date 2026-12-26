// The arena's pictures and arenaData.ts:  node art/clay-set/games/build-arena.mjs   (about 15 s; see venue.mjs)
import { buildVenue } from './venue.mjs';

await buildVenue({ name: 'arena', w: 4, d: 4, Hp: 480, bare: ['match', 'quiet'], data: (p, t, at) => `/** On screen, in tiles from the plot's top-left. \`eye\`: the awning's round opening, all that shows of the floor. \`court\` and \`stage\`: their floors. */
export const ARENA_PLACE = {
  eye: { x: ${t(p.x)}, y: ${at(p.z, p.eye.y)}, r: ${t(p.eye.r)} },
  court: { x0: ${t(p.court.x - p.court.w / 2)}, x1: ${t(p.court.x + p.court.w / 2)}, y0: ${at(p.court.z - p.court.d / 2, p.court.y)}, y1: ${at(p.court.z + p.court.d / 2, p.court.y)} },
  stage: { x0: ${t(p.stage.x - p.stage.w / 2)}, x1: ${t(p.stage.x + p.stage.w / 2)}, y0: ${at(p.stage.z - p.stage.d / 2, p.stage.y)}, y1: ${at(p.stage.z + p.stage.d / 2, p.stage.y)} },
  /** The balcony in the play's set: where its player stands. */
  balcony: { x: ${t(p.stage.x - 5)}, y: ${at(p.stage.z + 0.2, p.stage.y + 2.6)} },
  screen: { x: ${t(p.x - p.screen.w / 2)}, y: ${at(p.screen.z, p.screen.y + p.screen.h)}, w: ${t(p.screen.w)}, h: ${t(0.68 * p.screen.h)} },
  rig: { x0: ${t(p.x - p.rig.w / 2 + 1.6)}, x1: ${t(p.x + p.rig.w / 2 - 1.6)}, y: ${at(p.rig.z, p.rig.y - 0.9)} },
} as const;
` });
