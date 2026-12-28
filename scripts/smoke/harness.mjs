// The browser smoke harness (scripts/smoke/run.mjs): a Vite dev server over one source tree, a muted headless Chrome
// over CDP, and a page whose clock and random numbers are the script's, so two runs of one build do the same things.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** Run in the page before any of the game's code. Time only passes in `__smoke.advance(ms)`. */
const PAGE_CLOCK = `(() => {
  let now = 1000, seq = 0, seed = 123456789;
  const timers = new Map(), frames = new Map(), real = window.setTimeout.bind(window);
  const EPOCH = Date.UTC(2030, 0, 15, 12), RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(EPOCH + now); }
    static now() { return EPOCH + now; }
  };
  performance.now = () => now;
  Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.setTimeout = (fn, ms = 0, ...a) => { const id = ++seq; timers.set(id, { at: now + Math.max(0, ms), fn, a, every: 0 }); return id; };
  window.setInterval = (fn, ms = 0, ...a) => { const id = ++seq; timers.set(id, { at: now + Math.max(1, ms), fn, a, every: Math.max(1, ms) }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = ++seq; frames.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { frames.delete(id); };
  const call = (fn, a) => { try { if (typeof fn === 'function') fn(...a); } catch (e) { console.error(e); } };
  const yield_ = () => new Promise((r) => real(r, 0));
  window.__smoke = {
    async advance(ms) {
      const end = now + ms;
      while (now < end) {
        now = Math.min(end, now + 16);
        for (;;) {
          let next = null, key = 0;
          for (const [id, t] of timers) if (t.at <= now && (!next || t.at < next.at || (t.at === next.at && id < key))) { next = t; key = id; }
          if (!next) break;
          if (next.every) next.at += next.every; else timers.delete(key);
          call(next.fn, next.a);
        }
        const due = [...frames]; frames.clear();
        for (const [, fn] of due) call(fn, [now]);
        await null;
      }
      await yield_();
    },
  };
})();`;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function serve(root, port) {
  const require = createRequire(join(root, 'package.json'));
  const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
  const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'error',
    server: { port, strictPort: true, hmr: false, watch: null } });
  await server.listen();
  return { url: `http://localhost:${port}/`, close: () => server.close() };
}

export async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'concretta-smoke-'));
  const chrome = spawn(CHROME, ['--headless=new', '--mute-audio',
    // Several pages at once: none may be slowed for being behind another.
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--host-resolver-rules=MAP static.cloudflareinsights.com ~NOTFOUND', 'about:blank'], { stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  return {
    port,
    async close() {
      chrome.kill();
      await new Promise((r) => (chrome.exitCode === null ? chrome.once('exit', r) : r()));
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

/** A new tab in its own browser context (nothing stored), sized for a desktop or a phone. */
export async function openPage(chromePort, { width, height, touch }) {
  const info = await (await fetch(`http://127.0.0.1:${chromePort}/json/version`)).json();
  const connect = async (url) => {
    const ws = new WebSocket(url);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waiting = new Map(), listeners = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.j(new Error(m.error.message)); else w.r(m.result); }
      else for (const f of listeners) f(m);
    };
    const send = (method, params = {}) => new Promise((r, j) => {
      const at = ++id, late = setTimeout(() => { waiting.delete(at); j(new Error(`no answer to ${method} in 60 s`)); }, 60_000);
      waiting.set(at, { r: (v) => { clearTimeout(late); r(v); }, j: (e) => { clearTimeout(late); j(e); } });
      ws.send(JSON.stringify({ id: at, method, params }));
    });
    return { send,
      on: (f) => listeners.push(f), close: () => ws.close() };
  };
  const browser = await connect(info.webSocketDebuggerUrl);
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const tab = await connect(`ws://127.0.0.1:${chromePort}/devtools/page/${targetId}`);
  const errors = [];
  tab.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] ?? 'exception');
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description?.split('\n')[0]).join(' '));
  });
  for (const d of ['Page', 'Runtime', 'DOM']) await tab.send(`${d}.enable`);
  await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch });
  if (touch) await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await tab.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_CLOCK });

  /** Evaluate an expression (may be async) in the page. */
  const js = async (expression) => {
    const r = await tab.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}\n  in: ${expression.slice(0, 200)}`);
    return r.result.value;
  };
  /** Let `ms` of the game's time pass, then give the page's real async work (files, storage, images) a moment. */
  const wait = async (ms = 300) => { await js(`__smoke.advance(${ms})`); await sleep(15); await js(`__smoke.advance(32)`); };

  const mouse = (type, x, y, extra = {}) => tab.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const touchEvent = (type, x, y) => tab.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  const move = async (x, y) => { if (!touch) { await mouse('mouseMoved', x, y); await wait(200); } };
  const down = async (x, y) => { if (touch) await touchEvent('touchStart', x, y); else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 }); } await wait(50); };
  const drag = async (x, y) => { if (touch) await touchEvent('touchMove', x, y); else await mouse('mouseMoved', x, y, { button: 'left', buttons: 1 }); await wait(100); };
  const up = async (x, y) => { if (touch) await touchEvent('touchEnd'); else await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 }); await wait(400); };
  // Down and up with no game time between: a card redrawn mid-click would swallow it, and not the same way each run.
  const click = async (x, y) => {
    if (touch) { await touchEvent('touchStart', x, y); await touchEvent('touchEnd'); }
    else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 }); }
    await wait(400);
  };
  const key = async (k, mods = 0) => {
    const special = { Escape: 27, ' ': 32, ArrowLeft: 37, ArrowRight: 39 }[k];
    const base = { key: k, modifiers: mods, windowsVirtualKeyCode: special ?? k.toUpperCase().charCodeAt(0) };
    await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await wait(300);
  };
  const setFile = async (selector, path) => {
    const { root } = await tab.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await tab.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    await tab.send('DOM.setFileInputFiles', { nodeId, files: [path] });
  };
  return {
    touch, width, height, errors, js, wait, move, down, drag, up, click, key, setFile,
    /** The screen as a PNG, base64. */
    async shot() { return (await tab.send('Page.captureScreenshot', { format: 'png' })).data; },
    async goto(url) {
      await tab.send('Page.navigate', { url });
      for (let i = 0; i < 300; i++) { await sleep(100); if (await js('!!window.__city?.world').catch(() => false)) return; }
      throw new Error('The game did not start: ' + errors.join('; '));
    },
    async close() { tab.close(); await browser.send('Target.disposeBrowserContext', { browserContextId }); browser.close(); },
  };
}
