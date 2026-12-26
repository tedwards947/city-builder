// Renders the arena (arena.js) and writes the game's files:  node art/clay-set/games/build-arena.mjs   (about 15 s)
//   → public/sprites/clay/arena/{sport,concert}.png        the building, empty
//     public/sprites/clay/arena/{sport,concert}-{a,b}.png  its people alone: half the crowd, then the rest
//     src/render/clay/arenaData.ts                         where the moving parts go
// No paid images. Needs Google Chrome.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePalettePng } from '../png.mjs';
import { added, withClay } from '../bakeClay.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..'), OUT = join(root, 'public/sprites/clay/arena');
mkdirSync(OUT, { recursive: true });
// 101 px a tile, squashed to 0.905, as every clay sprite is.
const T = 101, TILES = 4, MX = 26, MB = 6, HP = 480, K = 0.68;
await withClay(`
import { render, PLAIN, GROUND, SHADOW, CROWD_A, CROWD_B } from '/fair/clay.js';
import { ARENA, PLACE } from '/games/arena.js';
window.place = PLACE;
window.shot = (name, crowd) => { const [g, p] = ARENA[name](); g.tag = GROUND; g.ground(${TILES * 17}, ${TILES * 17});
  return pack(render(g, p.c, ${TILES}, ${TILES}, { T: ${T}, mx: ${MX}, mb: ${MB}, Hp: ${HP}, tags: [PLAIN, GROUND, SHADOW, ...[CROWD_A, CROWD_B].slice(0, crowd)] })); };
`, async ({ ev, img }) => {
  const save = (name, i) => { const f = join(OUT, name + '.png'); writePalettePng(f, i); console.log(name, i.w, i.h, Math.round(readFileSync(f).length / 1024) + ' KB'); };
  let w = 0;
  for (const name of ['sport', 'concert']) {
    const empty = await img(`shot('${name}', 0)`), a = await img(`shot('${name}', 1)`), b = await img(`shot('${name}', 2)`);
    save(name, empty); save(name + '-a', added(empty, a)); save(name + '-b', added(a, b));
    w = empty.w;
  }
  const p = await ev('place'), t = (m) => +(m / 17).toFixed(5), at = (z, y) => t(z - K * y);
  writeFileSync(join(root, 'src/render/clay/arenaData.ts'), `// Made by art/clay-set/games/build-arena.mjs: where the arena's pictures (public/sprites/clay/arena) and moving parts go. Never edit by hand.
/** The pictures' plot in their pixels, as ClaySpriteMeta. */
export const ARENA_META = { w: ${w}, h: ${HP}, left: ${MX}, right: ${MX + TILES * T - 1}, bottom: ${HP - MB - 1} } as const;
/** On screen, in tiles from the plot's top-left. \`eye\`: the awning's round opening, all that shows of the floor. \`court\` and \`stage\`: their floors. */
export const ARENA_PLACE = {
  eye: { x: ${t(p.x)}, y: ${at(p.z, p.eye.y)}, r: ${t(p.eye.r)} },
  court: { x0: ${t(p.court.x - p.court.w / 2)}, x1: ${t(p.court.x + p.court.w / 2)}, y0: ${at(p.court.z - p.court.d / 2, p.court.y)}, y1: ${at(p.court.z + p.court.d / 2, p.court.y)} },
  stage: { x0: ${t(p.stage.x - p.stage.w / 2)}, x1: ${t(p.stage.x + p.stage.w / 2)}, y0: ${at(p.stage.z - p.stage.d / 2, p.stage.y)}, y1: ${at(p.stage.z + p.stage.d / 2, p.stage.y)} },
  screen: { x: ${t(p.x - p.screen.w / 2)}, y: ${at(p.screen.z, p.screen.y + p.screen.h)}, w: ${t(p.screen.w)}, h: ${t(K * p.screen.h)} },
  rig: { x0: ${t(p.x - p.rig.w / 2 + 1.6)}, x1: ${t(p.x + p.rig.w / 2 - 1.6)}, y: ${at(p.rig.z, p.rig.y - 0.9)} },
} as const;
`);
});
process.exit();
