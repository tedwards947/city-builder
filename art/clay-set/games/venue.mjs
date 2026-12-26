// Renders one of the Games' buildings and writes its pictures: used by build-<name>.mjs.
//   → public/sprites/clay/<name>/<use>.png        the building in that use, empty
//     public/sprites/clay/<name>/<use>-{a,b}.png  its people alone: half the crowd, then the rest
// No paid images. Needs Google Chrome.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePalettePng } from '../png.mjs';
import { added, withClay } from '../bakeClay.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
// 101 px a tile, squashed to 0.905, as every clay sprite is; a height is drawn at 0.68 of a ground length.
const T = 101, MX = 26, MB = 6, K = 0.68;

/**
 * `name`: the model's file; it exports MODEL (one maker per use) and PLACE. `w`×`d` tiles, pictures `Hp` px high.
 * `bare`: uses with no people of their own.
 * `data(place, t, at)` writes the module's part after its META: t(metres) in tiles, at(z, y) how far down a point is on screen.
 */
export async function buildVenue({ name, w, d, Hp, data, bare = [] }) {
  const out = join(root, 'public/sprites/clay', name), NAME = name.toUpperCase();
  mkdirSync(out, { recursive: true });
  await withClay(`
import { render, PLAIN, GROUND, SHADOW, CROWD_A, CROWD_B } from '/fair/clay.js';
import { MODEL, PLACE } from '/games/${name}.js';
window.place = PLACE; window.uses = Object.keys(MODEL);
window.shot = (use, crowd) => { const [g, p] = MODEL[use](); g.tag = GROUND; g.ground(${w * 17}, ${d * 17});
  return pack(render(g, p.c, ${w}, ${d}, { T: ${T}, mx: ${MX}, mb: ${MB}, Hp: ${Hp}, tags: [PLAIN, GROUND, SHADOW, ...[CROWD_A, CROWD_B].slice(0, crowd)] })); };
`, async ({ ev, img }) => {
    const save = (file, i) => { const f = join(out, file + '.png'); writePalettePng(f, i); console.log(file, i.w, i.h, Math.round(readFileSync(f).length / 1024) + ' KB'); };
    let W = 0;
    for (const use of await ev('uses')) {
      const empty = await img(`shot('${use}', 0)`);
      W = empty.w;
      if (bare.includes(use)) { save(use, empty); continue; }
      const a = await img(`shot('${use}', 1)`), b = await img(`shot('${use}', 2)`);
      save(use, empty); save(use + '-a', added(empty, a)); save(use + '-b', added(a, b));
    }
    const t = (m) => +(m / 17).toFixed(5), at = (z, y) => t(z - K * y);
    writeFileSync(join(root, `src/render/clay/${name}Data.ts`), `// Made by art/clay-set/games/build-${name}.mjs: where the pictures (public/sprites/clay/${name}) and moving parts go. Never edit by hand.
/** The pictures' plot in their pixels, as ClaySpriteMeta. */
export const ${NAME}_META = { w: ${W}, h: ${Hp}, left: ${MX}, right: ${MX + w * T - 1}, bottom: ${Hp - MB - 1} } as const;
${data(await ev('place'), t, at)}`);
  });
  process.exit();
}
