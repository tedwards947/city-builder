// npm run battery -- <city.citysave.json>... [options]     what a city left at 1x costs, in headless Chrome
// npm run battery -- --matrix DIR [options]                 every c-*.citysave.json in DIR, in the baseline's order
// npm run battery -- --make-cities DIR                      the baseline's nine cities (docs/BATTERY.md)
//
// The battery benchmark (owner, 2026-12-08: play at 1x, not a paused game). Builds the production bundle, opens
// it in headless Chrome, loads the city through the title's Load button, leaves it at 1x with the pointer
// parked, waits --settle seconds, then measures --secs seconds:
//   CPU      every Chrome process and thread, from /proc (Linux only; null elsewhere). 100 = one core.
//   busy     the page's main thread (CDP Performance TaskDuration), script, layouts and style recalcs a second
//   wakes    requestAnimationFrame callbacks and setTimeout calls a second
//   --debug  (opens the game with ?debug=true) also ticks and map draws a second, and the frame report
//            (render/frameReport.ts) at each draw: the rate the view asked for, and whether it could rest
//
// Options:
//   --secs N (30)  --settle N (12)  --dpr N (1)  --debug  --json
//   --css '...'    a stylesheet added after the load (an A/B: '* { backdrop-filter: none !important }')
//   --js '...'     an expression run after the load (with --debug: '__city.scheduler.setSpeed(0)')
//   --why          what asked for motion (render/frameReport.ts noteMotion), top sources
//   --trace FILE   a Chrome trace of the measured seconds (open in chrome://tracing or Perfetto)
//   --prof FILE    a CPU profile of the page (.cpuprofile; DevTools > Performance > Load)
//   --dist DIR     use this built bundle instead of building one
//   --query 'a=b'  added to the game's address (e.g. 'vehicles=map': the cars drawn on the map, render/vehicleLayer.ts)
//
// Chrome is found as `npm run bench` finds it, or taken from $CHROME. Without a GPU (CI, WSL) Chrome composites
// in software, in its GPU process: that process's CPU stands for the GPU's work. Compare runs on one machine.

import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';

const argv = process.argv.slice(2);
const VALUED = new Set(['secs', 'settle', 'dpr', 'css', 'js', 'trace', 'prof', 'dist', 'matrix', 'make-cities', 'query']);
const opts = {}, files = [];
for (let k = 0; k < argv.length; k++) {
  const a = argv[k];
  if (a.startsWith('--')) { const n = a.slice(2); if (VALUED.has(n)) opts[n] = argv[++k]; else opts[n] = true; } else files.push(a);
}
const SECS = Number(opts.secs ?? 30), SETTLE = Number(opts.settle ?? 12), DPR = Number(opts.dpr ?? 1), DEBUG = !!opts.debug;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The baseline's cities: [file stem, map size, population target (0 = a new game)]. */
const CITIES = [[128, 0], [128, 10000], [256, 0], [256, 10000], [256, 40000], [512, 0], [512, 10000], [512, 40000], [512, 100000]];
const stem = (size, target) => `c-${size}-${target}`;

function findChrome() {
  const candidates = [
    process.env.CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

// ── Making the cities ───────────────────────────────────────────────────────────
if (opts['make-cities']) {
  const dir = resolve(opts['make-cities']);
  mkdirSync(dir, { recursive: true });
  const { createServer: viteServer } = await import('vite');
  const server = await viteServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' });
  const { World } = await server.ssrLoadModule('/src/sim/World.ts');
  const { saveCityText } = await server.ssrLoadModule('/src/bench/harness.ts');
  for (const [size, target] of CITIES) {
    const out = join(dir, stem(size, target) + '.citysave.json');
    if (target === 0) {
      // A new game with the New Game dialog's defaults.
      const w = new World(size, size, 7, { waterAmount: 'medium', vegAmount: 'low', mapType: 'random' });
      writeFileSync(out, saveCityText(w, `new ${size}`));
      console.log(`${out}: new game, ${size}×${size}`);
    } else {
      const r = spawnSync(process.execPath, ['scripts/gen-city.mjs', '--seed', '1', '--target', String(target), '--size', String(size), '--quiet', '--out', out], { stdio: 'inherit' });
      if (r.status !== 0) { console.error(`gen-city failed for ${out}`); process.exitCode = 1; }
    }
  }
  await server.close();
  process.exit();
}

// ── The bundle ──────────────────────────────────────────────────────────────────
const chrome = findChrome();
if (!chrome) { console.error('Chrome not found. Set CHROME=/path/to/chrome.'); process.exit(2); }
let dist = opts.dist ? resolve(opts.dist) : null, builtDir = null;
if (!dist) {
  builtDir = mkdtempSync(join(tmpdir(), 'battery-dist-'));
  const { build } = await import('vite');
  await build({ root: process.cwd(), logLevel: 'error', build: { outDir: builtDir, emptyOutDir: true } });
  dist = builtDir;
}
const list = opts.matrix
  ? CITIES.map(([s, t]) => join(resolve(opts.matrix), stem(s, t) + '.citysave.json')).filter((f) => existsSync(f))
  : files.map((f) => resolve(f));
if (list.length === 0) { console.error('usage: npm run battery -- <city.citysave.json>... | --matrix DIR | --make-cities DIR   (see the top of scripts/battery.mjs)'); process.exit(2); }

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = join(dist, decodeURIComponent(u.pathname));
  if (u.pathname === '/' || !existsSync(p)) p = join(dist, 'index.html');
  res.setHeader('Content-Type', MIME[extname(p)] ?? 'application/octet-stream');
  res.end(readFileSync(p));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

// ── CPU from /proc ──────────────────────────────────────────────────────────────
const HZ = 100;
function procSnap(profile) {
  const s = new Map();
  if (!existsSync('/proc/self/stat')) return null;
  for (const p of readdirSync('/proc')) {
    if (!/^\d+$/.test(p)) continue;
    let cmd; try { cmd = readFileSync(`/proc/${p}/cmdline`, 'utf8'); } catch { continue; }
    if (!cmd.includes(profile)) continue;
    const type = (/--type=([a-z-]+)/.exec(cmd)?.[1] ?? 'browser') + (/--utility-sub-type=([\w.]+)/.exec(cmd) ? ':' + /--utility-sub-type=([\w.]+)/.exec(cmd)[1].split('.').pop() : '');
    let tasks; try { tasks = readdirSync(`/proc/${p}/task`); } catch { continue; }
    for (const tid of tasks) {
      try {
        const st = readFileSync(`/proc/${p}/task/${tid}/stat`, 'utf8');
        const name = st.slice(st.indexOf('(') + 1, st.lastIndexOf(')')).replace(/\d+$/, '#');
        const f = st.slice(st.lastIndexOf(')') + 2).split(' ');
        s.set(`${p}/${tid}`, { key: `${type}|${name}`, ticks: Number(f[11]) + Number(f[12]) });
      } catch { /* gone */ }
    }
  }
  return s;
}

// ── One city ────────────────────────────────────────────────────────────────────
async function measure(save) {
  const profile = mkdtempSync(join(tmpdir(), 'battery-chrome-')), dbg = 9300 + Math.floor(Math.random() * 500);
  const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--mute-audio', '--window-size=1600,900', `--force-device-scale-factor=${DPR}`,
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, `--remote-debugging-port=${dbg}`, 'about:blank'], { stdio: 'ignore' });
  try {
    let t = null;
    for (let k = 0; k < 100 && !t; k++) { await sleep(200); try { t = (await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json()).find((x) => x.type === 'page'); } catch { /* not up yet */ } }
    if (!t) throw new Error('Chrome did not start');
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((r) => { ws.onopen = r; });
    let id = 0; const pend = new Map(), traceEvents = []; let traceDone = null;
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
      else if (d.method === 'Tracing.dataCollected') traceEvents.push(...d.params.value);
      else if (d.method === 'Tracing.tracingComplete') traceDone?.();
    };
    const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr) => {
      const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(`in page: ${r.result.exceptionDetails.exception?.description ?? expr}`);
      return r.result?.result?.value;
    };
    const click = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };

    // Wake-up counters, before the game's own code runs.
    await cdp('Page.enable');
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__battery = { raf: 0, timeouts: 0 };
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf((t) => { __battery.raf++; cb(t); });
      const to = window.setTimeout.bind(window);
      window.setTimeout = (...a) => { __battery.timeouts++; return to(...a); };
    ` });
    await cdp('Performance.enable', { timeDomain: 'timeTicks' });
    const query = [DEBUG ? 'debug=true' : '', opts.query ?? ''].filter(Boolean).join('&');
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/${query ? '?' + query : ''}` });
    for (let k = 0; k < 80; k++) { if (await ev(`!!document.getElementById('title-load') && !document.getElementById('title-buttons')?.hidden`)) break; await sleep(500); }
    const at = await ev(`(() => { const r = document.getElementById('title-load').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await click(at[0], at[1]);
    await sleep(500);
    const doc = await cdp('DOM.getDocument', { depth: -1 });
    const input = await cdp('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: 'input[type=file]' });
    await cdp('DOM.setFileInputFiles', { nodeId: input.result.nodeId, files: [save] });
    let loaded = false;
    for (let k = 0; k < 120 && !loaded; k++) { loaded = await ev(`document.getElementById('title-screen').classList.contains('hidden')`); if (!loaded) await sleep(500); }
    if (!loaded) throw new Error('the city did not load');
    // Park the pointer in the corner and leave the page alone.
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1599, y: 1 });
    await sleep(SETTLE * 1000);
    if (opts.css) await ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(opts.css)}; document.head.appendChild(s); })()`);
    if (opts.js) await ev(opts.js);
    if (DEBUG) await ev(`(() => { const R = __city.renderer, orig = R.render.bind(R); window.__draws = { n: 0, fps: {}, rest: 0, settling: 0 };
      R.render = (...a) => { const out = orig(...a), D = window.__draws, f = R.frameReport.fps; D.n++; D.fps[f] = (D.fps[f] || 0) + 1; if (R.canRest()) D.rest++; if (R.frameReport.settling) D.settling++; return out; };
      // The road traffic's own layer (render/vehicleLayer.ts), where the build has it: its frames drawn alone.
      window.__draws.cars = 0;
      if (R.renderVehicles) { const cars = R.renderVehicles.bind(R); R.renderVehicles = (...a) => { const ok = cars(...a); if (ok) window.__draws.cars++; return ok; }; }
      return true; })()`);
    if (opts.why) await ev(`window.__frameWhy = []`);

    const metrics = async () => Object.fromEntries((await cdp('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value]));
    const tick0 = DEBUG ? await ev('__city.world.tick') : 0;
    const b0 = await ev('({ ...__battery })'), m0 = await metrics(), s0 = procSnap(profile), w0 = Date.now();
    if (opts.trace) await cdp('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.stack', 'disabled-by-default-devtools.timeline.invalidationTracking', 'viz', 'cc', 'blink', 'v8.execute'] } });
    if (opts.prof) { await cdp('Profiler.enable'); await cdp('Profiler.setSamplingInterval', { interval: 200 }); await cdp('Profiler.start'); }
    await sleep(SECS * 1000);
    if (opts.trace) { const done = new Promise((r) => { traceDone = r; }); await cdp('Tracing.end'); await done; writeFileSync(opts.trace, JSON.stringify({ traceEvents })); }
    if (opts.prof) writeFileSync(opts.prof, JSON.stringify((await cdp('Profiler.stop')).result.profile));
    const m1 = await metrics(), s1 = procSnap(profile), wall = (Date.now() - w0) / 1000, b1 = await ev('({ ...__battery })');
    const sim = DEBUG ? await ev('({ tick: __city.world.tick, speed: __city.scheduler.speed, draws: window.__draws })') : null;
    const why = opts.why ? await ev(`(() => { const c = {}; for (const w of window.__frameWhy) c[w] = (c[w] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 10); })()`) : null;
    ws.close();

    let cpu = null;
    if (s0 && s1) {
      const byThread = {}, byProcess = {};
      for (const [k, v] of s1) {
        const pct = (v.ticks - (s0.get(k)?.ticks ?? 0)) / HZ / wall * 100;
        if (pct <= 0) continue;
        byThread[v.key] = (byThread[v.key] ?? 0) + pct;
        const ty = v.key.split('|')[0]; byProcess[ty] = (byProcess[ty] ?? 0) + pct;
      }
      const tidy = (o, n) => Object.fromEntries(Object.entries(o).filter(([, v]) => v >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, +v.toFixed(1)]));
      cpu = { total: +Object.values(byProcess).reduce((a, b) => a + b, 0).toFixed(1), byProcess: tidy(byProcess, 8), byThread: tidy(byThread, 10) };
    }
    const d = (k) => m1[k] - m0[k], perSec = (n) => +(n / wall).toFixed(1);
    return {
      city: save.split(/[\\/]/).pop(), secs: +wall.toFixed(1), dpr: DPR, debug: DEBUG, css: opts.css ?? null, js: opts.js ?? null,
      cpu,
      main: { busyPct: +(d('TaskDuration') / wall * 100).toFixed(1), scriptPct: +(d('ScriptDuration') / wall * 100).toFixed(1), layoutsPerSec: perSec(d('LayoutCount')), styleRecalcsPerSec: perSec(d('RecalcStyleCount')) },
      wakes: { rafPerSec: perSec(b1.raf - b0.raf), timeoutsPerSec: perSec(b1.timeouts - b0.timeouts) },
      sim: sim ? { speed: sim.speed, ticksPerSec: perSec(sim.tick - tick0), drawsPerSec: perSec(sim.draws.n), carFramesPerSec: perSec(sim.draws.cars), fpsAtDraw: sim.draws.fps, restShare: sim.draws.n ? +(sim.draws.rest / sim.draws.n).toFixed(2) : null, settlingDraws: sim.draws.settling } : null,
      motionSources: why,
    };
  } finally {
    child.kill('SIGKILL');
    await sleep(300);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold it */ }
  }
}

// ── Run ─────────────────────────────────────────────────────────────────────────
const results = [];
if (!opts.json) {
  console.log(`Battery: headless Chrome, prod bundle, 1600×900 at dpr ${DPR}, ${SECS} s after ${SETTLE} s${DEBUG ? ', ?debug=true' : ''}${opts.css ? ', + css' : ''}${opts.js ? ', + js' : ''}`);
  console.log('city                         CPU%  GPU-proc%  main busy%  script%  layouts/s  rAF/s' + (DEBUG ? '  draws/s  car frames/s  ticks/s  view fps (draws)' : ''));
}
for (const f of list) {
  try {
    const r = await measure(f);
    results.push(r);
    if (!opts.json) {
      const c = r.cpu, cell = (v, w) => String(v ?? '-').padStart(w);
      let line = `${r.city.replace('.citysave.json', '').padEnd(26)} ${cell(c?.total, 6)} ${cell(c?.byProcess['gpu-process'], 10)} ${cell(r.main.busyPct, 11)} ${cell(r.main.scriptPct, 8)} ${cell(r.main.layoutsPerSec, 10)} ${cell(r.wakes.rafPerSec, 6)}`;
      if (r.sim) line += ` ${cell(r.sim.drawsPerSec, 8)} ${cell(r.sim.carFramesPerSec, 13)} ${cell(r.sim.ticksPerSec, 8)}  ${JSON.stringify(r.sim.fpsAtDraw)}`;
      console.log(line);
      if (r.motionSources) for (const [w, n] of r.motionSources) console.log(`    ${n}× ${w}`);
    }
  } catch (e) {
    console.error(`${f}: ${e.message}`);
    process.exitCode = 1;
  }
}
if (opts.json) console.log(JSON.stringify(results, null, 1));
server.close();
if (builtDir) try { rmSync(builtDir, { recursive: true, force: true }); } catch { /* */ }
process.exit();
