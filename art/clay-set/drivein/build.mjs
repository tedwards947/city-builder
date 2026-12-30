// Renders the drive-in's art (model.js, drawn by fair/clay.js) and writes the game's files:
//   node art/clay-set/drivein/build.mjs
//   → public/sprites/clay/drivein/lot.png            the drive-in, no cars, nothing on the screen
//     public/sprites/clay/drivein/film.png           the film alone, laid over the screen
//     public/sprites/clay/drivein/cars-{1,2,3}.png   the cars and people in three lots, laid over in turn
//     public/sprites/clay/drivein/cruise.png         the cruise's cars: every look in 16 headings, and the lowrider's hop
//     src/render/clay/driveInData.ts                 where they go
// No paid images: code, and the game's own painted trees (sprites/clay/props). Needs Google Chrome; about 10 seconds.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePalettePng } from '../png.mjs';
import { added, withClay } from '../bakeClay.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..'), out = join(root, 'public/sprites/clay/drivein');
// 101 px a tile, squashed to 0.905, as every clay sprite is.
const T = 101, N = 3, MX = 26, MB = 6, HP = 336, ASPECT = 0.905;
/** The cars' pixels a tile. */
const CAR_T = 128;
const tree = (f) => 'data:image/png;base64,' + readFileSync(join(root, `public/sprites/clay/props/${f}.png`)).toString('base64');
mkdirSync(out, { recursive: true });
await withClay(`
import { render, PLAIN, GROUND, SHADOW } from '/fair/clay.js';
import { paint } from '/fair/clay.js';
import { atlas, CELL, HEADS, LIFTS, LOOKS, ROWS } from '/drivein/cars.js';
import { driveIn, FILM, CARS, TREES } from '/drivein/model.js';
const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
const art = [await load('${tree('tree')}'), await load('${tree('tree-blossom')}')], top = ${HP - MB} - ${N * T * ASPECT};
// The road's tiles are square on the map, so the cars are not squashed.
window.cruise = () => pack(render(atlas(), paint(1, 1).c, HEADS * CELL, ROWS * CELL, { T: ${CAR_T}, mx: 0, mb: 0, Hp: Math.round(ROWS * CELL * ${CAR_T}), aspect: 1 }));
window.sheet = () => ({ px: CELL * ${CAR_T}, cell: CELL, heads: HEADS, looks: LOOKS.length, lifts: LIFTS });
window.shot = (film, lots) => {
  const [g, p] = driveIn(); g.tag = GROUND; g.ground(${N * 17}, ${N * 17});
  const c = render(g, p.c, ${N}, ${N}, { T: ${T}, mx: ${MX}, mb: ${MB}, Hp: ${HP}, aspect: ${ASPECT}, tags: [PLAIN, GROUND, SHADOW, ...(film ? [FILM] : []), ...CARS.slice(0, lots)] }), k = c.getContext('2d');
  const at = (x, z) => [${MX} + x / 17 * ${T}, top + z / 17 * ${T * ASPECT}];
  // Their shadows stay on the plot: the neighbour's ground is not in this picture.
  k.save(); k.beginPath(); k.rect(${MX}, 0, ${N * T}, ${HP - MB}); k.clip();
  k.fillStyle = 'rgba(24,48,20,0.3)';
  for (const [x, z, s] of TREES) { const [X, Y] = at(x, z); k.beginPath(); k.ellipse(X + 7 * s, Y - 2, 17 * s, 7 * s, 0, 0, 7); k.fill(); }
  k.restore();
  k.imageSmoothingQuality = 'high';
  for (const [x, z, s, blossom] of [...TREES].sort((a, b) => a[1] - b[1])) { const i = art[blossom ? 1 : 0], [X, Y] = at(x, z); k.drawImage(i, X - i.width * s / 2, Y - i.height * s, i.width * s, i.height * s); }
  return pack(c);
};
`, async ({ ev, img }) => {
  const save = (name, i) => { const f = join(out, name + '.png'); writePalettePng(f, i); console.log(name, i.w, i.h, Math.round(readFileSync(f).length / 1024) + ' KB'); };
  const lots = [];
  for (let n = 0; n <= 3; n++) lots.push(await img(`shot(false, ${n})`));
  save('lot', lots[0]);
  save('film', added(lots[0], await img('shot(true, 0)')));
  for (let n = 1; n <= 3; n++) save('cars-' + n, added(lots[n - 1], lots[n]));
  save('cruise', await img('cruise()'));
  const c = await ev('sheet()');
  writeFileSync(join(root, 'src/render/clay/driveInData.ts'), `// Made by art/clay-set/drivein/build.mjs: where the drive-in's pictures (public/sprites/clay/drivein) go. Never edit by hand.
/** The pictures' plot in their pixels, as ClaySpriteMeta. */
export const DRIVE_IN_META = { w: ${lots[0].w}, h: ${HP}, left: ${MX}, right: ${MX + N * T - 1}, bottom: ${HP - MB - 1} } as const;
/** The cruise's atlas: cells of \`px\` pixels, \`cell\` tiles wide. A row for each look, a column for each heading clockwise from east; the lowrider level; its nose up in \`lifts\` steps heading east, then west. */
export const CRUISE_CARS = { px: ${c.px}, cell: ${c.cell}, heads: ${c.heads}, looks: ${c.looks}, lifts: ${c.lifts} } as const;
`);
});
process.exit();
