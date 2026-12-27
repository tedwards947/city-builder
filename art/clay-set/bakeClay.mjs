// Runs a page that draws with fair/clay.js in headless Chrome (muted) and hands back its pictures: shared by the
// build scripts of code-drawn buildings (art/clay-set/games). No paid images: everything is code.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * `script`: the page's module code. It can import any .js under art/clay-set by its path ('/games/arena.js') and use
 * pack(canvas). `use` gets ev(expression) and img(expression → pack(…)), an { w, h, rgba }.
 */
export async function withClay(script, use) {
  const page = `<!doctype html><script type="module">${script}
window.pack = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); return { w: c.width, h: c.height, data: btoa(s) }; };
window.ready = 1;</script>`;
  const srv = http.createServer((q, r) => {
    const js = /^\/[a-z-]+\/[A-Za-z]+\.js$/.test(q.url);
    r.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' });
    r.end(js ? readFileSync(join(here, q.url)) : page);
  }).listen(0, '127.0.0.1');
  await sleep(50);
  const prof = mkdtempSync(join(tmpdir(), 'clay-')), port = 20000 + Math.floor(Math.random() * 20000);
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
    for (let i = 0; !(await ev('window.ready')); i++) { if (i > 60) throw new Error('The page did not load'); await sleep(100); }
    const img = async (e) => { const o = await ev(e); return { w: o.w, h: o.h, rgba: new Uint8Array(Buffer.from(o.data, 'base64')) }; };
    return await use({ ev, img });
  } finally { chrome.kill('SIGKILL'); srv.close(); await sleep(300); rmSync(prof, { recursive: true, force: true }); }
}

/** What `b` adds to `a`: its pixels where they differ (people and their shadows), else clear. */
export function added(a, b) {
  const rgba = new Uint8Array(b.rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    if (Math.abs(a.rgba[i] - b.rgba[i]) + Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) + Math.abs(a.rgba[i + 2] - b.rgba[i + 2]) > 14) rgba.set(b.rgba.subarray(i, i + 4), i);
  }
  return { w: b.w, h: b.h, rgba };
}
