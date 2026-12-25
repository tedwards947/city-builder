// Renders the fairground's art (model.js, drawn by clay.js) and writes the game's files:
//   node art/clay-set/fair/build.mjs
//   → public/sprites/clay/fair/{ready,open,park}.png   the three states, all in one frame (FAIR_META)
//     public/sprites/clay/fair/crowd-{a,b}.png         the people alone, laid over `open`: a first, then b
//     public/sprites/clay/fair/wheel-front.png         the wheel's front legs and hub, over the turning rim
//     public/sprites/clay/fair/cabins.png              the wheel's five cabins in a row
//     src/render/clay/fairData.ts                      where each one goes
// No paid images: everything is code. Needs Google Chrome (headless, muted); about 15 seconds.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { writePalettePng } from '../png.mjs';

const here = dirname(fileURLToPath(import.meta.url)), OUT = join(here, '../../../public/sprites/clay/fair');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

// The frame every full picture shares: 101 px a tile, squashed to 0.905 as every clay sprite is.
const T = 101, TILES = 6, ASPECT = 0.905, MX = 26, MB = 6, HP = 590, K = 0.68;
const plotH = TILES * T * ASPECT, top = HP - MB - plotH;
const page = `<!doctype html><script type="module">
import { render, paint, PLAIN, GROUND, SHADOW, CROWD_A, CROWD_B } from './clay.js';
import * as M from './model.js';
const F = { T: ${T}, mx: ${MX}, mb: ${MB}, Hp: ${HP}, aspect: ${ASPECT} }, base = [PLAIN, GROUND, SHADOW];
const pack = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); return { w: c.width, h: c.height, data: btoa(s) }; };
window.shot = (name, crowd) => { const [g, p] = M.FAIR[name](); g.tag = GROUND; g.ground(${TILES * 17}, ${TILES * 17}); g.tag = PLAIN; return pack(render(g, p.c, ${TILES}, ${TILES}, { ...F, tags: [...base, ...[CROWD_A, CROWD_B].slice(0, crowd)] })); };
const none = paint(1, 1).c;
window.front = () => pack(render(M.wheelFront(), none, ${TILES}, ${TILES}, F));
window.cabins = () => pack(render(M.cabins(), none, ${180 / T}, ${36 / T}, { T: ${T}, mx: 0, mb: 0, Hp: 33, aspect: ${ASPECT} }));
window.wheel = () => M.WHEEL;
window.ready = 1;
</script>`;
const srv = http.createServer((q, r) => {
  const f = q.url.slice(1);
  r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' });
  r.end(['clay.js', 'model.js'].includes(f) ? readFileSync(join(here, f)) : page);
}).listen(0, '127.0.0.1');
await sleep(50);
const prof = mkdtempSync(join(tmpdir(), 'fair-')), port = 20000 + Math.floor(Math.random() * 20000);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--mute-audio', '--no-first-run', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, `http://127.0.0.1:${srv.address().port}/`], { stdio: 'ignore' });
try {
  let tab;
  for (let i = 0; i < 60 && !tab; i++) { await sleep(200); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page' && x.url.includes('127.0.0.1')); } catch { /* not up yet */ } }
  if (!tab) throw new Error('Chrome did not start');
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map();
  let id = 0;
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => { const o = JSON.parse(m.data); waiting.get(o.id)?.(o.result); };
  const ev = async (expression) => {
    const r = await new Promise((done) => { waiting.set(++id, done); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? expression);
    return r.result.value;
  };
  for (let i = 0; i < 60 && !(await ev('window.ready')); i++) await sleep(100);
  const img = async (e) => { const o = await ev(e); return { w: o.w, h: o.h, rgba: new Uint8Array(Buffer.from(o.data, 'base64')) }; };
  const save = (name, i) => { writePalettePng(join(OUT, name + '.png'), i); console.log(name, i.w, i.h, Math.round(readFileSync(join(OUT, name + '.png')).length / 1024) + ' KB'); };
  /** What `b` adds to `a`: its pixels where they differ (people and their shadows), else clear. */
  const added = (a, b) => {
    const rgba = new Uint8Array(b.rgba.length);
    for (let i = 0; i < rgba.length; i += 4) {
      if (Math.abs(a.rgba[i] - b.rgba[i]) + Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) + Math.abs(a.rgba[i + 2] - b.rgba[i + 2]) > 14) rgba.set(b.rgba.subarray(i, i + 4), i);
    }
    return { w: b.w, h: b.h, rgba };
  };
  const open = await img("shot('open', 0)"), a = await img("shot('open', 1)"), b = await img("shot('open', 2)");
  save('ready', await img("shot('ready', 0)")); save('open', open); save('park', await img("shot('park', 0)"));
  save('crowd-a', added(open, a)); save('crowd-b', added(a, b));
  // The front legs, cut to their own box.
  const f = await img('front()');
  let x0 = f.w, y0 = f.h, x1 = 0, y1 = 0;
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (f.rgba[(y * f.w + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) rgba.set(f.rgba.subarray(((y0 + y) * f.w + x0) * 4, ((y0 + y) * f.w + x0 + w) * 4), y * w * 4);
  save('wheel-front', { w, h, rgba });
  save('cabins', await img('cabins()'));
  const [wx, wz, wr] = await ev('wheel()'), r5 = (v) => +v.toFixed(5);
  const tiles = (px) => r5(px / T), tilesY = (px) => r5(px / T / ASPECT);
  writeFileSync(join(here, '../../../src/render/clay/fairData.ts'), `// Made by art/clay-set/fair/build.mjs: where the fairground's pictures (public/sprites/clay/fair) go. Never edit by hand.
/** The full pictures' plot in their pixels, as ClaySpriteMeta. */
export const FAIR_META = { w: ${f.w}, h: ${HP}, left: ${MX}, right: ${MX + TILES * T - 1}, bottom: ${HP - MB - 1} } as const;
/** The wheel, in tiles from the plot's top-left on screen: its centre and radius; its front legs' box; and a cabin's box, from the point it hangs by. */
export const FAIR_WHEEL = {
  x: ${r5(wx / 17)}, y: ${r5((wz - K * (wr / K + 3)) / 17)}, r: ${r5(wr / 17)},
  front: { x: ${tiles(x0 - MX)}, y: ${tilesY(y0 - top)}, w: ${tiles(w)}, h: ${tilesY(h)} },
  cabin: { x: ${tiles(-(3 / 17) * T)}, y: ${tilesY(-(33 - 36 * ASPECT) - (6 - K * 6) / 17 * T * ASPECT)}, w: ${tiles(36)}, h: ${tilesY(33)}, px: 36, py: 33, n: 5 },
} as const;
`);
} finally { chrome.kill('SIGKILL'); srv.close(); await sleep(300); rmSync(prof, { recursive: true, force: true }); }
process.exit();
