// Frames while panning the map, in a real browser (see docs/PAN_MEASUREMENTS.md for how to run and what was found).
//   node scripts/perf/pan.mjs <dev-server port> <save file, absolute path> <debug 0|1> [zooms] [lights] [speeds] [modes]
//   zooms  camera zooms, e.g. 0.4,0.75,1.7,3        lights  day,sunset,night (night needs render/daylight.ts and debug 1)
//   speeds 1,3 or 0 (paused), pressed on the real buttons     modes  key (held arrows, 10 s), drag (mouse drags, 10 s), still (8 s)
//   A mode named twice (drag,drag) pans the same path again: the first pass is over map pieces not seen yet, the second over seen ones.
//   env: CDP=<Chrome's debugging port, 9444>, PROFILE=1 (a CPU profile per run, printed by function), LIGHTS=off (NightLights.draw does nothing).
// The window is 1440 x 820 at scale 2. Each line: frames a second, share of frames over 16.7 and 33 ms, the worst three,
// then the time inside render() and inside the scheduler's update per frame.
import { connect } from './cdp.mjs';
import os from 'os';
const [port, save, dbg, zoomsS = '0.4,0.75,1.7,3', lightsS = 'day', speedsS = '1', modesS = 'key,drag'] = process.argv.slice(2);
setTimeout(() => { console.log('SCRIPT TIMEOUT'); process.exit(2); }, 1500000);
const c = await connect(+(process.env.CDP ?? 9444));
const mouse = (type, x, y, buttons = 0) => c.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? (buttons ? 'left' : 'none') : 'left', buttons, clickCount: 1 });
const tap = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await mouse('mouseReleased', x, y); await c.sleep(350); };
await c.send('Runtime.enable'); await c.send('DOM.enable'); await c.send('Page.enable'); await c.send('Profiler.enable');
await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 820, deviceScaleFactor: 2, mobile: false });
const center = (sel) => c.ev(`(() => { const b = ${sel}; if (!b) return null; const r = b.getBoundingClientRect(); return r.width > 0 ? [r.x + r.width / 2, r.y + r.height / 2] : null; })()`);
const press = async (sel, what) => { const at = await center(sel); if (!at) { console.log('NOT FOUND:', what); return false; } await tap(at[0], at[1]); return true; };
await c.send('Page.navigate', { url: `http://localhost:${port}/?music=off&sfx=off${dbg === '1' ? '&debug=true' : ''}` });
await c.sleep(9000);
await c.ev(`(async () => {
  const [{ Scheduler }, { Camera }, { CanvasRenderer }] = await Promise.all(['/src/sim/Scheduler.ts', '/src/render/Camera.ts', '/src/render/CanvasRenderer.ts'].map((m) => import(m)));
  window.__h = { frames: [], draws: [], sims: [] };
  try { __h.day = await import('/src/render/daylight.ts'); } catch { __h.day = null; }
  if (${JSON.stringify(process.env.LIGHTS ?? '')} === 'off') { const m = await import('/src/render/nightLights.ts'); m.NightLights.prototype.draw = function () {}; }
  for (const k of ['update']) { const o = Scheduler.prototype[k]; Scheduler.prototype[k] = function (...a) { __h.s = this; const t0 = performance.now(); const r = o.apply(this, a); __h.sims.push([t0, performance.now() - t0]); return r; }; }
  for (const k of ['worldToScreenX', 'worldToScreen', 'screenToTile']) { const o = Camera.prototype[k]; if (o) Camera.prototype[k] = function (...a) { (__h.cams ??= new Set()).add(this); return o.apply(this, a); }; }
  const r = CanvasRenderer.prototype.render; CanvasRenderer.prototype.render = function (...a) { const t0 = performance.now(); const out = r.apply(this, a); __h.draws.push([t0, performance.now() - t0]); return out; };
  const f = (t) => { __h.frames.push(t); requestAnimationFrame(f); }; requestAnimationFrame(f);
  return 0; })()`);
const doc = await c.send('DOM.getDocument', { depth: -1, pierce: true });
const q = await c.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
await c.send('DOM.setFileInputFiles', { nodeId: q.nodeIds[0], files: [save] });
await c.sleep(3000);
for (const sel of [`document.querySelector('#tutorial-start')`, `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Load city' && b.getBoundingClientRect().width > 0)`]) if (await center(sel)) await press(sel, 'confirm the load');
await c.sleep(12000);
const w = (expr) => c.ev(`(() => { const s = __h.s, w = s?.world, cw = document.getElementById('canvas').getBoundingClientRect().width, cam = [...(__h.cams ?? [])].sort((a, b) => Math.abs(a.viewportW - cw) - Math.abs(b.viewportW - cw))[0]; if (!w) return 'NO WORLD'; return (${expr}); })()`);
console.log('city', await w(`JSON.stringify({ pop: Math.round(w.stats.population), size: w.grid.width, canvas: [document.getElementById('canvas').width, document.getElementById('canvas').height], dpr: devicePixelRatio, night: !!__h.day })`), 'load', os.loadavg().map((x) => x.toFixed(1)).join(' '));
const now = () => c.ev('performance.now()');
const place = (zoom) => w(`(() => { const { roads, roadCount } = w.index, W = w.grid.width; let sx = 0, sy = 0; for (let k = 0; k < roadCount; k++) { sx += roads[k] % W; sy += Math.floor(roads[k] / W); } cam.zoom = ${zoom}; const ts = 16 * ${zoom}; cam.centerOnTile(Math.round(sx / roadCount - 1400 / ts), Math.round(sy / roadCount - 500 / ts)); w.grid.markDirty(0, 0); return [cam.x, cam.y].map(Math.round).join(','); })()`);
const key = (type, k) => c.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[k], nativeVirtualKeyCode: { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[k] });
const keyPan = async () => { for (const [k, ms] of [['ArrowRight', 4000], ['ArrowDown', 1500], ['ArrowLeft', 3000], ['ArrowDown', 1500]]) { await key('rawKeyDown', k); await c.sleep(ms); await key('keyUp', k); } };
const dragPan = async () => { const end = Date.now() + 10000; let leg = 0; while (Date.now() < end) { const dir = leg++ % 6 < 4 ? [-1, 0] : [0, -1]; let x = dir[0] ? 1150 : 700, y = dir[1] ? 640 : 420; await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); const t0 = Date.now(); let n = 0;
    while (Date.now() - t0 < 900) { const want = (Date.now() - t0) * 0.9; x = (dir[0] ? 1150 : 700) + dir[0] * want; y = (dir[1] ? 640 : 420) + dir[1] * want * 0.55; await mouse('mouseMoved', x, y, 1); n++; await c.sleep(8); } await mouse('mouseReleased', x, y); await c.sleep(120); } };
const sum = (label, from, to) => c.ev(`(() => { const F = __h.frames.filter((t) => t >= ${from} && t <= ${to}); const d = []; for (let i = 1; i < F.length; i++) d.push(F[i] - F[i - 1]); const n = d.length || 1; const srt = [...d].sort((a, b) => a - b);
  const dr = __h.draws.filter((x) => x[0] >= ${from} && x[0] <= ${to}).map((x) => x[1]).sort((a, b) => a - b), sm = __h.sims.filter((x) => x[0] >= ${from} && x[0] <= ${to}).map((x) => x[1]).sort((a, b) => a - b); const qq = (a, p) => a.length ? +a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(1) : 0;
  const lost = d.reduce((a, x) => a + Math.max(0, x - 16.7), 0);
  return '${label}'.padEnd(34) + ' fps ' + (1000 * n / (${to} - ${from})).toFixed(0).padStart(3) + ' | over16.7 ' + (100 * d.filter((x) => x > 17.7).length / n).toFixed(0).padStart(3) + '% over33 ' + (100 * d.filter((x) => x > 34).length / n).toFixed(1).padStart(5) + '% | frame p50 ' + qq(srt, 0.5) + ' p95 ' + qq(srt, 0.95) + ' worst ' + srt.slice(-3).reverse().map((x) => x.toFixed(0)).join(' ') + ' | draws ' + dr.length + ' draw ms p50 ' + qq(dr, 0.5) + ' p95 ' + qq(dr, 0.95) + ' max ' + qq(dr, 1) + ' | sim ms p95 ' + qq(sm, 0.95) + ' max ' + qq(sm, 1); })()`);
const top = (p) => { const by = new Map(p.nodes.map((n) => [n.id, n])), par = new Map(); for (const n of p.nodes) for (const ch of n.children ?? []) par.set(ch, n.id);
  const tot = new Map(), self = new Map(); let total = 0, idle = 0; const dt = p.timeDeltas, ids = p.samples;
  for (let i = 0; i < ids.length; i++) { const f0 = by.get(ids[i]).callFrame; if (f0.functionName === '(idle)') { idle += dt[i]; continue; } total += dt[i]; const k0 = f0.functionName + ' ' + f0.url.split('/').pop().split('?')[0]; self.set(k0, (self.get(k0) ?? 0) + dt[i]); const seen = new Set(); let id = ids[i]; while (id !== undefined) { const f = by.get(id).callFrame; const k = f.functionName + ' ' + f.url.split('/').pop().split('?')[0]; if (f.functionName && !seen.has(k)) { seen.add(k); tot.set(k, (tot.get(k) ?? 0) + dt[i]); } id = par.get(id); } }
  console.log('    busy', Math.round(total / 1000), 'ms, idle', Math.round(idle / 1000), 'ms. INCLUSIVE share of busy:');
  console.log('     ' + [...tot.entries()].filter(([k]) => !/^(frame|runFrame|\(root|\(program|ev|anonymous|f )/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 34).map(([k, v]) => (100 * v / total).toFixed(1) + '% ' + k).join('\n     '));
  console.log('    SELF:\n     ' + [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => (100 * v / total).toFixed(1) + '% ' + k).join('\n     ')); };
const LIGHT = { day: 0, sunset: 577.5, night: 630 };
// rest: how the page's frames come with nothing moving, for the baseline
for (const speed of speedsS.split(',')) {
  await press(`document.querySelector('[data-speed="${speed}"]')`, 'speed ' + speed); await mouse('mouseMoved', 700, 420);
  for (const light of lightsS.split(',')) {
    if (await c.ev('!!__h.day')) await c.ev(`(__h.day.holdDaylight(${LIGHT[light]}), 0)`); else if (light !== 'day') continue;
    for (const zoom of zoomsS.split(',')) for (const mode of modesS.split(',')) {
      await place(zoom); await c.sleep(2500);
      if (process.env.PROFILE) await c.send('Profiler.start');
      const t0 = await now(); if (mode === 'key') await keyPan(); else if (mode === 'drag') await dragPan(); else await c.sleep(8000); const t1 = await now();
      const prof = process.env.PROFILE ? (await c.send('Profiler.stop')).profile : null;
      console.log(await sum(`z${zoom} ${light} ${speed}x ${mode}`, t0, t1), '| speed', await w('s.speed'), 'load', os.loadavg()[0].toFixed(1));
      if (prof) top(prof);
    }
  }
}
process.exit(0);
