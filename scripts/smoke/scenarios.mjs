// What the smoke run does (scripts/smoke/run.mjs). Real mouse, touch and key events; the few things reached through the
// page are the ?debug=true hook (__city) and the event rules, lowered so a small test city can hold a fair and a marathon.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sleep } from './harness.mjs';

const DESKTOP = { width: 1440, height: 900, touch: false };
const PHONE = { width: 390, height: 844, touch: true };
const SMALL = 'cities/smallercity.citysave.json';
const OTHER = 'public/showcase/showcase.citysave.json';

/** Installed in the page: keeps the last thing the renderer was given, and reads the screen. */
const PROBE = `(() => {
  const r = __city.renderer, draw = r.render.bind(r);
  let last = {};
  r.render = (w, c, o) => { last = o ?? {}; return draw(w, c, o); };
  const style = document.createElement('style');
  style.textContent = '#debug-money, #debug-ship, #debug-merge, #debug-auto-merge { display: none !important } /* not display: the panes open beside the dock */ #debug-dock { visibility: hidden !important; pointer-events: none !important } *, *::before, *::after { animation: none !important; transition: none !important } .toast:not(.toast-out) { opacity: 1 !important } /* they fade in by an animation */';
  document.head.appendChild(style);
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(16); };
  const plain = (v) => JSON.stringify(v, (k, x) => {
    if (typeof x === 'number') return Math.round(x * 100) / 100;
    if (x instanceof Set || x instanceof Map) x = [...x];
    else if (ArrayBuffer.isView(x)) x = Array.from(x);
    if (Array.isArray(x) && x.length > 12) return { n: x.length, hash: hash(JSON.stringify(x)) };
    return x;
  }) ?? 'none';
  window.__probe = () => {
    const w = __city.world, cam = __city.camera, o = last;
    const version = document.getElementById('title-version')?.textContent || '\\u0000';
    const out = [];
    const put = (k, v) => out.push(k + ': ' + v);
    put('tool', o.tool ?? '-');
    put('overlay', o.overlay ?? '-');
    put('toolbar on', [...document.querySelectorAll('#toolbar button.on, #toolbar button.active')].map((b) => b.getAttribute('aria-label')).join(', '));
    put('body', document.body.className);
    put('camera', plain([cam.x, cam.y, cam.zoom]));
    put('world', plain([w.tick, w.budget.money, w.budget.politicalCapital, w.stats.population]));
    put('event', plain(w.bigEvent && [w.bigEvent.kind, w.bigEvent.phase, w.bigEvent.session, w.bigEvent.medal, w.bigEvent.tallies.map((t) => t.medal)]));
    put('marathon draft', plain(__city.draft()));
    put('finish', __city.finishTile());
    for (const k of ['hoverTile', 'pcPreview', 'zonePreview', 'roadPreview', 'seatView', 'landscape', 'coveragePreview', 'builtReach', 'areaHighlights', 'requestOutcomes', 'underground', 'lowBuildings']) put(k, plain(o[k]));
    put('pc tooltip', document.getElementById('stat-pc')?.title ?? '');
    out.push('screen:');
    for (const line of document.body.innerText.split('\\n')) if (line.trim() && !line.includes(version)) out.push('  ' + line.trim());
    return out.join('\\n');
  };
})()`;

/** The driving helpers for one page. */
function driver(p, ctx, lang) {
  const note = async (name, ms = 900) => { await p.wait(ms); ctx.log.push('## ' + name, await p.js('__probe()')); };
  const missing = (what) => ctx.log.push('MISSING ' + what);
  const rectOf = (expr) => p.js(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    return r.width ? [r.x + r.width / 2, r.y + r.height / 2] : null; })()`);
  /** Click or tap an element given as a page expression; false (and a MISSING line) if it is not on screen. */
  const press = async (expr, what) => {
    const at = await rectOf(expr);
    if (!at) { if (what) missing(what); return false; }
    await p.click(...at);
    return true;
  };
  const $ = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
  const toolButton = (label) => `[...document.querySelectorAll('#toolbar button')].find((b) => b.getAttribute('aria-label') === ${JSON.stringify(label)})`;
  /** Open a phone's folded toolbar. */
  const unfold = async () => {
    if (!await p.js(`document.body.classList.contains('tools-hidden')`)) return;
    // The Inspect sheet can lie over the button: close it by its × first, as a player would.
    const covered = await p.js(`(() => { const t = document.querySelector('#tools-toggle'), r = t.getBoundingClientRect(); return !t.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()`);
    if (covered) await press(`[...document.querySelectorAll('button')].find((b) => b.getBoundingClientRect().width > 0 && b.textContent.trim() === '×')`, 'the × over the tools button');
    // Twice if need be: Chrome can take a tap just after another for part of it, and send no click.
    for (let i = 0; i < 2 && await p.js(`document.body.classList.contains('tools-hidden')`); i++) await press($('#tools-toggle'), 'the tools button');
  };
  /** A toolbar button by its i18n key under ui.toolbar, opening the phone's folded toolbar first. */
  const toolbar = async (key) => {
    await unfold();
    const label = await p.js(`import('/src/i18n/index.ts').then((m) => m.t('ui.toolbar.${key}'))`);
    if (label === 'ui.toolbar.' + key) throw new Error('no toolbar text ' + key);
    return press(toolButton(label), 'toolbar ' + key);
  };
  const tileAt = (tx, ty) => p.js(`(() => { const r = document.getElementById('canvas').getBoundingClientRect(), s = __city.tileSize, q = __city.camera.worldToScreen((${tx} + 0.5) * s, (${ty} + 0.5) * s); return [r.left + q.sx, r.top + q.sy]; })()`);
  const look = async (tx, ty, zoom = 1) => { await p.js(`(() => { __city.camera.zoom = ${zoom}; __city.camera.centerOnTile(${tx}, ${ty}); __city.world.grid.markDirty(0, 0); })()`); await p.wait(500); };
  const centre = () => p.js(`[Math.round(innerWidth / 2), Math.round(innerHeight / 2)]`);
  /**
   * Wait for real work (reading a file, storage) with the game's clock stopped: how long it takes varies from run to
   * run, and any game time passed meanwhile would put the two builds a tick apart.
   */
  const settle = async (expr) => {
    for (let i = 0; i < 400; i++) { if (await p.js(expr)) return true; await sleep(25); }
    return false;
  };
  /** Load a save file the way the player does (the Load dialog's file input), saying yes to replacing the city. */
  const load = async (file, ms = 1500) => {
    const replaced = `__city.world !== window.__was`, asked = `!document.getElementById('tutorial-modal').classList.contains('hidden')`;
    await p.setFile('#save-load-modal input[type=file]', resolve(ctx.repo, file));
    await settle(`${replaced} || ${asked}`);
    if (await p.js(asked)) await press($('#tutorial-start'), 'replace city');
    if (!await settle(replaced)) missing('load ' + file);
    await p.js(`void (window.__was = __city.world)`);
    await sleep(200);
    await p.wait(ms);
  };
  const start = async () => {
    await p.goto(`${ctx.url}?debug=true&music=off&sfx=off&lang=${lang}`);
    await p.js(PROBE);
    await p.js(`void (window.__was = __city.world)`);
    await sleep(1000);   // the boot's own reading of storage, before any game time passes
    await p.wait(3000);
  };
  /** The city now, as the text of a save file (the game's own writer). */
  const saveText = () => p.js(`import('/src/persistence/SaveManager.ts').then((m) => new m.SaveManager({}, 'local').exportGame(__city.world, 'smoke'))`);
  /** Load a save made with saveText, the way the player loads a file. */
  const loadText = async (text) => {
    const dir = mkdtempSync(join(tmpdir(), 'concretta-smoke-save-'));
    try {
      writeFileSync(join(dir, 'smoke.citysave.json'), text);
      await load(join(dir, 'smoke.citysave.json'));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  return { p, note, missing, press, $, unfold, toolbar, tileAt, look, centre, load, saveText, loadText, start };
}

/** Every button of every toolbar family: armed, held over two places, and used once. */
async function everyTool(d, half) {
  const { p } = d;
  await d.start();
  await d.load(SMALL);
  await d.look(64, 64);
  await d.note('loaded');
  const open = d.unfold;
  await open();
  const skip = new Set(await p.js(`import('/src/i18n/index.ts').then((m) => ['undo', 'redo', 'menu', 'views', 'landView', 'econ', 'ordinances', 'requests'].map((k) => m.t('ui.toolbar.' + k)))`));
  const families = await p.js(`[...document.querySelectorAll('#toolbar button.tb-tile')].filter((b) => b.offsetParent).map((b) => [b.getAttribute('aria-label'), b.classList.contains('more')])`);
  const fly = `[...document.querySelectorAll('.tb-fly button, .tb-flyout button')].filter((b) => b.offsetParent)`;
  // The family buttons take the face of what was last picked in them, so they are found by place, not name.
  for (let i = half; i < families.length; i += 2) {
    const [name, more] = families[i];
    if (skip.has(name)) continue;
    const tile = `[...document.querySelectorAll('#toolbar button.tb-tile')].filter((b) => b.offsetParent)[${i}]`;
    await open();
    if (!await d.press(tile, 'family ' + name)) continue;
    const count = more ? await p.js(`${fly}.length`) : 0;
    for (let k = 0; k < Math.max(1, count); k++) {
      if (count) {
        await open();
        if (!await p.js(`${fly}.length`)) await d.press(tile, 'family ' + name);
        if (!await d.press(`${fly}[${k}]`)) continue;   // a locked or hidden entry
      }
      const [x, y] = await d.centre();
      await p.move(x, y);
      await d.note(`${name} ${k}: armed, pointer at the middle`);
      if (p.touch) {
        await p.click(x - 60, y);
        await d.note(`${name} ${k}: tapped (aimed)`);
        await d.press(`[...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim() === '✗')`);
      } else {
        await p.move(x - 180, y + 60);
        await d.note(`${name} ${k}: pointer moved`);
        await p.down(x - 180, y + 60); await p.drag(x - 80, y + 60); await p.drag(x - 80, y + 90);
        await d.note(`${name} ${k}: dragging`);
        await p.up(x - 80, y + 90);
        await d.note(`${name} ${k}: released`);
      }
    }
    await p.key('Escape'); await p.key('Escape');
    await d.note(`${name}: after Escape`);
  }
}

/** Views, panes, keys, undo and redo, Auto roads and Fill zoning, and a while of the clock. */
async function viewsAndPanes(d) {
  const { p } = d;
  await d.start();
  await d.load(SMALL);
  await d.look(64, 64);
  const [x, y] = await d.centre();
  await p.move(x, y);
  if (!p.touch) {
    for (const k of ['t', 'v', 'm', 'g', 'b', 'c', 'j', 't', 'u', 'u', 'i', '9', '3', '4', '5', '2', 'a', 'h', 'k', 'r', '0', 'q', 'w', 'e', '6', '7', '8', 'y']) {
      await p.key(k);
      await d.note('key ' + k);
    }
    await p.key('k'); await p.key(']'); await d.note('landscape brush bigger');
    await p.key('['); await p.key('Escape'); await d.note('landscape brush smaller, Escape');
    for (const k of ['o', 'l', 's']) { await p.key(k); await d.note('key ' + k); }
    await p.key('Escape'); await d.note('Escape');
    await p.key('Escape'); await d.note('Escape again');
    await p.key(' '); await d.note('space');
    await p.wait(6000); await d.note('six seconds on');
    await p.key(' '); await d.note('space again');
  }
  for (const pane of ['econ', 'ordinances', 'requests']) {
    await d.toolbar(pane);
    await d.note(pane + ' pane');
  }
  await d.toolbar('requests');
  await d.press(`[...document.querySelectorAll('#request-log .rq-row')].find((r) => !r.classList.contains('fair-card'))`);
  await d.note('pane closed, or a request row pressed');
  for (const mode of ['auto', 'manual']) {
    await p.js(`localStorage.setItem('city-builder:roadMode', '${mode}')`);
  }
  await d.toolbar('inspect');
  await p.click(x, y); await d.note('inspect a tile');
  await p.click(x + 70, y + 40); await d.note('inspect another tile');
  await d.toolbar('clear');
  if (!p.touch) {
    await p.down(x, y); await p.drag(x + 90, y); await d.note('bulldoze drag'); await p.up(x + 90, y);
    await p.key('z', 2); await d.note('undo');
    await p.key('z', 10); await d.note('redo');
  }
  await p.js(`__city.tick(120)`);
  await d.note('120 ticks on');
}

/** A new city with land to buy: the Land view, a plot chosen and bought, then another city loaded with the view open. */
async function landView(d) {
  const { p } = d;
  await d.start();
  await d.note('the first city');
  await p.js(`__city.world.budget.money = 5000000; __city.world.budget.politicalCapital = 150`);
  await d.toolbar('landView');
  await d.note('Land view');
  const at = await p.js(`(async () => { const { plots: annexPlots } = await import('/src/sim/annex.ts'); const w = __city.world, W = w.grid.width;
    const own = annexPlots(w).find((q) => q.owned); const next = annexPlots(w).find((q) => !q.owned && own.neighbors.includes(q.id));
    return next ? [next.tile % W, Math.floor(next.tile / W)] : null; })()`);
  if (!at) d.missing('a plot for sale');
  else {
    const s = await d.tileAt(...at);
    await p.click(...s);
    await d.note('a plot chosen');
    await d.press(d.$('#land-card .lc-buy'), 'buy the plot');
    await d.note('plot bought');
    await p.click(...await d.tileAt(...at));
  }
  await d.load(OTHER);
  await d.note('loaded another city with the Land view open');
}

/** Each thing the player can be in the middle of, then another city loaded. */
async function loadInTheMiddle(d) {
  const { p } = d;
  await d.start();
  const modes = {
    'a tool armed': async () => { await d.toolbar('clear'); },
    'the inspect pane': async () => { await d.toolbar('inspect'); const [x, y] = await d.centre(); await p.click(x, y); },
    'the budget pane': async () => { await d.toolbar('econ'); },
    'the requests pane': async () => { await d.toolbar('requests'); },
    'a view on': async () => { if (p.touch) { await d.toolbar('views'); await d.press(`[...document.querySelectorAll('.tb-fly button, .tb-flyout button')].find((b) => b.offsetParent)`, 'a view'); } else await p.key('t'); },
    'underground': async () => { if (p.touch) return; await p.key('u'); },
    'a road half laid': async () => {
      await p.js(`localStorage.setItem('city-builder:roadMode', 'auto')`);
      if (!p.touch) { await p.key('2'); const [x, y] = await d.centre(); await p.click(x, y); await p.move(x + 90, y + 40); }
    },
    'a plan waiting': async () => { await d.toolbar('clear'); const [x, y] = await d.centre(); await p.click(x, y); },
    'an outline after a jump': async () => { await d.toolbar('requests'); await d.press(`document.querySelector('#request-log .rq-row:not(.fair-card) .rq-show')`, 'a request to show on the map'); },
  };
  let n = 0;
  for (const [name, enter] of Object.entries(modes)) {
    await d.load(n % 2 ? OTHER : SMALL);
    await enter();
    // The outline fades in under three seconds: no time to spare on either side of the load.
    const brief = name.startsWith('an outline');
    await d.note('in the middle of ' + name, brief ? 100 : 900);
    await d.load(n % 2 ? SMALL : OTHER, brief ? 100 : 1500);
    await d.note('another city loaded: after ' + name, brief ? 100 : 900);
    const [x, y] = await d.centre();
    await p.move(x + 30, y + 30);
    await d.note('pointer moved: after ' + name);
    await p.key('Escape'); await p.key('Escape'); await p.key('Escape');
    n++;
  }
}

/** A small test city made able to hold both events: the money, the capital, and no population threshold. */
async function eventCity(d) {
  await d.load(SMALL);
  await d.p.js(`(async () => {
    const [{ COUNTY_FAIR, FAIR_DEF }, { MARATHON, MARATHON_DEF }] = await Promise.all(['/src/sim/countyFair.ts', '/src/sim/marathon.ts'].map((m) => import(m)));
    COUNTY_FAIR.minPopulation = FAIR_DEF.minPopulation = 0; MARATHON.minPopulation = MARATHON_DEF.minPopulation = 0;
    __city.world.politics.peakPopulation = 100000;   // the fairground's unlock
    __city.world.budget.money = 5000000; __city.world.budget.politicalCapital = 150;
  })()`);
  await d.p.wait(1000);
}

const cardButton = (card, i = 0) => `[...document.querySelectorAll('#request-log ${card} button')].filter((b) => !b.disabled)[${i}]`;
/** Whether something is on screen (offsetParent is null for fixed panes, so by its box). */
const shown = (d, selector) => d.p.js(`(document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect().width ?? 0) > 0`);
const openRequests = async (d) => { if (!await shown(d, '#request-log')) await d.toolbar('requests'); };

/** Run the clock until the event is over, writing down each change of day or wave. */
async function runEvent(d, name, turns = 60, each = async () => {}) {
  const { p } = d;
  let seen = '', reloaded = false;
  for (let i = 0; i < turns; i++) {
    const at = await p.js(`(() => { const e = __city.world.bigEvent; return e ? e.phase + ' ' + e.session : 'none'; })()`);
    if (at !== seen) { seen = at; await d.note(`${name}: ${at}`); }
    await each(at);
    if (!reloaded && at.startsWith('running')) {   // saved in the middle of it, another city in between, and carried on from the save
      reloaded = true;
      await p.js(`__city.tick(10)`);
      const save = await d.saveText();
      await d.load(OTHER);
      await d.loadText(save);
      await d.note(`${name}: its save from the middle loaded`);
    }
    if (at.startsWith('done') || at === 'none') break;
    await p.js(`__city.tick(25)`);
    await p.wait(400);
  }
  if (!seen.startsWith('done')) d.missing(name + ' did not finish');
  if (!await shown(d, '.result-card')) d.missing(name + ' result card');
  return d.saveText();   // made with the result still waiting to be read
}

async function fair(d) {
  const { p } = d;
  await d.start();
  await eventCity(d);
  await openRequests(d);
  await d.note('fair offered');
  await d.press(cardButton('.fair-card:not(.mara-card)'), 'bid for the fair');
  await d.note('fair bid');
  await d.load(OTHER);
  await d.note('another city loaded while preparing');
  await eventCity(d);
  await openRequests(d);
  await d.press(cardButton('.fair-card:not(.mara-card)'), 'bid again');
  await d.press(cardButton('.fair-card:not(.mara-card)'), 'place the fairground');
  await d.note('placing the fairground');
  await d.load(OTHER);
  await d.note('another city loaded while placing');
  await eventCity(d);
  await openRequests(d);
  await d.press(cardButton('.fair-card:not(.mara-card)'), 'bid a third time');
  await d.press(cardButton('.fair-card:not(.mara-card)'), 'place the fairground again');
  // The tile to hold the fairground over: the one nearest the middle where it fits with a road beside it.
  const spot = await p.js(`(async () => {
    const [{ placementFor }, { shapeTiles }] = await Promise.all(['/src/input/placement.ts', '/src/render/clay/bigBuildings.ts'].map((m) => import(m)));
    const w = __city.world, W = w.grid.width, H = w.grid.height; let best = null, bd = 1e9;
    for (let y = 4; y < H - 8; y++) for (let x = 4; x < W - 8; x++) {
      const d = Math.hypot(x - W / 2, y - H / 2);
      if (d >= bd) continue;
      const a = placementFor(w, 104, x, y);
      if (!w.checkPlacement(a.tx, a.ty, 104, a.rot).ok) continue;
      if (shapeTiles(104, a.tx, a.ty, a.rot).some((q) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => w.layers.roadClass[(q.y + j) * W + q.x + i] > 0))) { best = [x, y]; bd = d; }
    } return best; })()`);
  if (!spot) { d.missing('a place for the fairground'); return; }
  await p.key('Escape');
  await openRequests(d);
  await d.press(cardButton('.fair-card:not(.mara-card)'), 'place, from the card');
  await d.look(...spot);
  const s = await d.tileAt(...spot);
  await p.move(...s);
  await d.note('fairground held over its spot');
  await p.click(...s);
  if (p.touch) await d.press(`[...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim() === '✓')`, 'confirm the fairground');
  await d.note('fairground placed');
  await openRequests(d);
  await d.press(cardButton('.fair-card:not(.mara-card)'), 'open the fair');
  const unread = await runEvent(d, 'fair');
  await d.press(d.$('.result-button'), 'close the result');
  await openRequests(d);
  await d.note('after the fair');
  await d.load(OTHER);
  await d.note('another city loaded after the fair');
  await d.loadText(unread);
  await d.note('the save with the fair result waiting, loaded');
}

async function marathon(d) {
  const { p } = d;
  await d.start();
  await eventCity(d);
  const bar = (i) => `document.querySelectorAll('#mara-draw-bar button')[${i}]`;
  const barText = async (key, short) => `[...document.querySelectorAll('#mara-draw-bar button')].find((b) => !b.disabled && b.textContent.trim() === ${JSON.stringify(await p.js(`import('/src/i18n/index.ts').then((m) => m.t('ui.marathon.draw.' + (${p.width < 700} ? '${short}' : '${key}')))`))})`;
  const draw = async () => { await openRequests(d); await d.press(cardButton('.mara-card'), 'draw a route'); await p.wait(600); };
  await openRequests(d);
  await d.note('marathon offered');
  if (!await p.js(`!!document.querySelector('#request-log .mara-card')`)) d.missing('the .mara-card class');
  await draw();
  await d.note('drawing');
  const [x, y] = await d.centre();
  await p.click(x, y); await p.click(x + 80, y - 60);
  await d.note('two points tapped');
  await d.press(await barText('suggest', 'suggestShort'), 'suggest');
  await d.note('suggested route');
  await d.load(OTHER);
  await d.note('another city loaded while drawing');
  await eventCity(d);
  await draw();
  await d.press(await barText('suggest', 'suggestShort'), 'suggest again');
  const point = async () => { const q = await p.js(`__city.draft().points[0]`); if (q === undefined) return null; const W = await p.js(`__city.world.grid.width`); return d.tileAt(q % W, Math.floor(q / W)); };
  const h = await point();
  if (h) {
    await p.down(...h); await p.drag(h[0] + 45, h[1] + 30);
    await d.note('a point being dragged');
    await p.up(h[0] + 45, h[1] + 30);
    await d.note('point dropped');
  } else d.missing('a route point');
  if (!p.touch) { await p.key('t'); await d.note('traffic view on while drawing'); await p.key('t'); await d.note('traffic view off again'); }
  if (!p.touch) { await p.key('z', 2); await d.note('undo while drawing'); await p.key('Escape'); await d.note('Escape while drawing'); await draw(); }
  await d.press(await barText('suggest', 'suggestShort'), 'suggest a third');
  await d.press(await barText('bid', 'bidShort'), 'bid for the marathon');
  await openRequests(d);
  await d.note('marathon bid');
  const arch = await p.js(`(() => { const t = __city.finishTile(), W = __city.world.grid.width; return t < 0 ? null : [t % W, Math.floor(t / W)]; })()`);
  if (arch) {
    await p.key('Escape');
    await d.look(arch[0], arch[1], 1.5);
    const a = await d.tileAt(...arch);
    await p.down(...a); await p.drag(a[0] + 110, a[1] + 40);
    await d.note('finish being dragged');
    await p.up(a[0] + 110, a[1] + 40);
    await d.note('finish dropped');
  } else d.missing('the finish arch');
  await openRequests(d);
  const show = await p.js(`import('/src/i18n/index.ts').then((m) => m.t('ui.marathon.finish.show'))`);
  await p.js(`(() => { __city.camera.zoom = 1; __city.camera.centerOnTile(10, 10); })()`);
  await d.press(`[...document.querySelectorAll('#request-log .mara-card button')].find((b) => b.textContent.trim() === ${JSON.stringify(show)})`, 'show the finish');
  await d.note('the finish shown');
  await openRequests(d);
  await d.press(`[...document.querySelectorAll('#request-log .mara-card button')].filter((b) => !b.disabled).at(-1)`, 'start the marathon');
  const unread = await runEvent(d, 'marathon');
  await d.load(OTHER);
  await d.note('another city loaded with the result card up');
  await d.loadText(unread);
  await d.note('the save with the marathon result waiting, loaded');
}

/** The Games' buildings put where they fit beside a road, clearing lots for them where the city has no room. */
const BUILD = `async (kinds) => {
  const [{ placementFor }, { shapeTiles }] = await Promise.all(['/src/input/placement.ts', '/src/render/clay/bigBuildings.ts'].map((m) => import(m)));
  const w = __city.world, W = w.grid.width, H = w.grid.height, L = w.layers, done = [];
  const beside = (tiles) => tiles.some((q) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => L.roadClass[(q.y + j) * W + q.x + i] > 0));
  for (const kind of kinds) {
    let best = null;
    for (const clear of [false, true]) {
      let bd = 1e9;
      for (let y = 8; y < H - 16; y++) for (let x = 8; x < W - 16; x++) {
        const d = Math.hypot(x - W / 2, y - H / 2);
        if (d >= bd) continue;
        const a = placementFor(w, kind, x, y), tiles = shapeTiles(kind, a.tx, a.ty, a.rot);
        if (!beside(tiles)) continue;
        if (clear ? tiles.some((q) => L.building[q.y * W + q.x] || L.roadClass[q.y * W + q.x]) : !w.checkPlacement(a.tx, a.ty, kind, a.rot).ok) continue;
        best = { a, tiles }; bd = d;
      }
      if (best) { if (clear) for (const q of best.tiles) { const i = q.y * W + q.x; L.zone[i] = 0; L.devLevel[i] = 0; L.lot[i] = 0; } break; }
    }
    done.push(!!best && w.placeBuilding(best.a.tx, best.a.ty, kind, best.a.rot));
  }
  w.grid.markDirty(0, 0);
  return done;
}`;

async function games(d, ctx) {
  const { p } = d;
  let n = 0;
  /** A numbered picture of the screen, with SMOKE_SHOTS set to a folder. */
  const shot = async (name) => {
    if (!process.env.SMOKE_SHOTS) return;
    writeFileSync(join(process.env.SMOKE_SHOTS, `${ctx.name}-${String(++n).padStart(2, '0')}-${name}.png`), Buffer.from(await p.shot(), 'base64'));
  };
  const state = async (name) => { await openRequests(d); await d.note(name); await p.js(`document.querySelector('#request-log .games-card')?.scrollIntoView({ block: 'start' })`); await shot(name.replace(/\W+/g, '-')); };
  const build = (kinds) => p.js(`import('/src/sim/constants.ts').then((c) => (${BUILD})(${JSON.stringify(kinds)}.map((k) => c[k])))`);
  await d.start();
  await eventCity(d);
  await p.js(`(async () => {
    const [{ BALANCE }, { GAMES_DEF }] = await Promise.all(['/src/data/balance.ts', '/src/sim/games.ts'].map((m) => import(m)));
    BALANCE.games.minPopulation = GAMES_DEF.minPopulation = 0;
    __city.world.budget.money = 50000000;
  })()`);
  await state('offered');
  await d.press(cardButton('.games-card'), 'bid for the Games');
  await state('preparing with nothing built');
  if ((await build(['BUILDING_STADIUM', 'BUILDING_AQUATICS', 'BUILDING_ARENA'])).includes(false)) d.missing('room for the venues');
  await p.wait(1000);
  await state('preparing without a village');
  if ((await build(['BUILDING_VILLAGE'])).includes(false)) d.missing('room for the village');
  // The village standing but not ready: what it lacks, named.
  await p.key(' ');   // paused, so the mains don't reach it again before it is read
  await p.js(`(async () => { const c = await import('/src/sim/constants.ts'), w = __city.world, v = w.buildings.find((b) => b.kind === c.BUILDING_VILLAGE);
    if (v) for (const i of w.buildingTilesAt(v.tx, v.ty)) { if (w.layers.power) w.layers.power[i] = 0; if (w.layers.school) w.layers.school[i] = 0; } })()`);
  await state('a village not ready');
  await p.key(' ');
  // The village's needs, as if its mains and services had reached it.
  await p.js(`(async () => { const c = await import('/src/sim/constants.ts'), w = __city.world; const v = w.buildings.find((b) => b.kind === c.BUILDING_VILLAGE);
    if (v) for (const i of w.buildingTilesAt(v.tx, v.ty)) for (const k of ['power', 'water', 'sewage', 'police', 'fireStation', 'school', 'hospital']) if (w.layers[k]) w.layers[k][i] = 1; })()`);
  await state('preparing with everything built');
  await d.press(`[...document.querySelectorAll('#request-log .games-card .rq-right button')][0]`, 'open the Games');
  const seen = new Set();
  await runEvent(d, 'games', 100, async () => {
    const at = await p.js(`(() => { const w = __city.world, e = w.bigEvent; if (!e || e.phase !== 'running') return null; const t = e.tallies[e.session];
      return (t.start >= 0 && t.judged > 0 ? 'session ' : t.start < 0 ? 'break before session ' : null) && (t.start < 0 ? 'break before session ' : 'session ') + (e.session + 1); })()`);
    if (at && !seen.has(at)) {
      seen.add(at); await state(at);
      // Before the pool and the arena, the first time: move the tickets.
      if (at === 'break before session 2') {
        const step = `[...document.querySelectorAll('#request-log .games-steps button')].find((b) => b.textContent === '80/20')`;   // offered only with a station at one of the two
        if (await p.js(`!!(${step})`)) { await d.press(step, 'the 80/20 split'); await state('tickets moved'); }
      }
    }
  });
  await shot('result');
  await d.press(d.$('.result-button'), 'close the result');
  await state('after the Games');
  await d.load(OTHER);
  await d.note('another city loaded after the Games');
}

/** The card's two warnings, staged: an arena on a road of its own, and everyday traffic filling the stadium's streets. */
async function gamesWarnings(d, ctx) {
  const { p } = d;
  await d.start();
  await eventCity(d);
  await p.js(`(async () => {
    const [{ BALANCE }, { GAMES_DEF }, c] = await Promise.all(['/src/data/balance.ts', '/src/sim/games.ts', '/src/sim/constants.ts'].map((m) => import(m)));
    BALANCE.games.minPopulation = GAMES_DEF.minPopulation = 0;
    const w = __city.world, W = w.grid.width, L = w.layers;
    w.budget.money = 50000000;
    await (${BUILD})([c.BUILDING_STADIUM]);
    // An empty 8x8 corner: a stub of road with the arena on it.
    for (let y = 2; y < w.grid.height - 10; y++) for (let x = 2; x < W - 10; x++) {
      let free = true;
      for (let j = 0; j < 8 && free; j++) for (let i = 0; i < 8; i++) { const k = (y + j) * W + x + i; if (L.roadClass[k] || L.building[k] || L.zone[k]) { free = false; break; } }
      if (!free) continue;
      for (let i = 1; i < 6; i++) w.setRoad(x + i, y + 6, 1);
      if (w.placeBuilding(x + 1, y + 2, c.BUILDING_ARENA)) return;
      for (let i = 1; i < 6; i++) w.setRoad(x + i, y + 6, 0);
    }
  })()`);
  await p.wait(1000);
  await p.key(' ');   // paused: the traffic written below is not worked out again before it is read
  await p.js(`(async () => { const c = await import('/src/sim/constants.ts'), w = __city.world, W = w.grid.width, v = w.traffic.markets[0].volume;
    const s = w.buildings.find((b) => b.kind === c.BUILDING_STADIUM);
    for (let i = 0; i < w.layers.roadClass.length; i++) if (w.layers.roadClass[i] && Math.abs(i % W - s.tx) < 16 && Math.abs(Math.floor(i / W) - s.ty) < 16) v[i] += 1e6; })()`);
  await openRequests(d);
  await d.note('the offer with both warnings');
  await p.js(`document.querySelector('#request-log .games-card')?.scrollIntoView({ block: 'start' })`);
  if (process.env.SMOKE_SHOTS) writeFileSync(join(process.env.SMOKE_SHOTS, `${ctx.name}.png`), Buffer.from(await p.shot(), 'base64'));
}

/** The deadline: the warning with the card shut and open, then called off. */
async function gamesLate(d, ctx) {
  const { p } = d;
  let n = 0;
  const shot = async (name) => {
    if (process.env.SMOKE_SHOTS) writeFileSync(join(process.env.SMOKE_SHOTS, `${ctx.name}-${++n}-${name}.png`), Buffer.from(await p.shot(), 'base64'));
  };
  const card = () => p.js(`document.querySelector('#request-log .games-card')?.scrollIntoView({ block: 'start' })`);
  const state = async (name) => { await openRequests(d); await d.note(name); await card(); await shot(name.replace(/\W+/g, '-')); };
  const build = (kinds) => p.js(`import('/src/sim/constants.ts').then((c) => (${BUILD})(${JSON.stringify(kinds)}.map((k) => c[k])))`);
  const due = (days) => p.js(`import('/src/data/balance.ts').then(({ BALANCE }) => { __city.world.bigEvent.deadlineTick = __city.world.tick + ${days} * BALANCE.ticksPerDay; })`);
  const bid = async () => {
    await d.start();
    await eventCity(d);
    await p.js(`(async () => {
      const [{ BALANCE }, { GAMES_DEF }] = await Promise.all(['/src/data/balance.ts', '/src/sim/games.ts'].map((m) => import(m)));
      BALANCE.games.minPopulation = GAMES_DEF.minPopulation = 0;
      __city.world.budget.money = 50000000;
    })()`);
    await openRequests(d);
    await d.press(cardButton('.games-card'), 'bid for the Games');
    await build(['BUILDING_STADIUM', 'BUILDING_AQUATICS']);
  };
  await bid();
  await p.key('Escape');   // the Requests panel shut
  await due(60);
  await p.wait(14000);   // a phone shows one toast at a time: the city's own alerts go first
  await d.note('the warning with the card shut');
  await shot('warning-toast-menu-open');
  await p.js(`document.body.classList.add('tools-hidden')`);
  await shot('warning-toast-menu-shut');
  await p.js(`document.body.classList.remove('tools-hidden')`);
  await state('warning in the card');
  await due(1);
  await p.js(`__city.tick(40)`);
  await p.wait(600);
  await d.note('the called-off window');
  await shot('called-off-window');
  if (!await shown(d, '.result-card')) d.missing('the called-off window');
  await d.press(d.$('.result-button'), 'close the window');
  await state('called off');
}

/** All four standing, a station by one of the two: the card before the start, and the ticket split. */
async function gamesSplitShown(d, ctx) {
  const { p } = d;
  let n = 0;
  const shot = async (name) => {
    if (process.env.SMOKE_SHOTS) writeFileSync(join(process.env.SMOKE_SHOTS, `${ctx.name}-${++n}-${name}.png`), Buffer.from(await p.shot(), 'base64'));
  };
  const state = async (name) => { await openRequests(d); await d.note(name); await p.js(`document.querySelector('#request-log .games-card')?.scrollIntoView({ block: 'start' })`); await shot(name.replace(/\W+/g, '-')); };
  const build = (kinds) => p.js(`import('/src/sim/constants.ts').then((c) => (${BUILD})(${JSON.stringify(kinds)}.map((k) => c[k])))`);
  await d.start();
  await eventCity(d);
  await p.js(`(async () => {
    const [{ BALANCE }, { GAMES_DEF }] = await Promise.all(['/src/data/balance.ts', '/src/sim/games.ts'].map((m) => import(m)));
    BALANCE.games.minPopulation = GAMES_DEF.minPopulation = 0;
    __city.world.budget.money = 50000000;
  })()`);
  await openRequests(d);
  await d.press(cardButton('.games-card'), 'bid for the Games');
  await build(['BUILDING_STADIUM', 'BUILDING_AQUATICS']);
  // The arena well away from the pool, on streets of its own: venues that share streets get no split.
  await p.js(`(async () => { const c = await import('/src/sim/constants.ts'), w = __city.world, W = w.grid.width, L = w.layers;
    for (let y = 2; y < w.grid.height - 10; y++) for (let x = 2; x < W - 10; x++) {
      let free = true;
      for (let j = 0; j < 8 && free; j++) for (let i = 0; i < 8; i++) { const k = (y + j) * W + x + i; if (L.roadClass[k] || L.building[k] || L.zone[k]) { free = false; break; } }
      if (!free) continue;
      for (let i = 1; i < 6; i++) w.setRoad(x + i, y + 6, 1);
      if (w.placeBuilding(x + 1, y + 2, c.BUILDING_ARENA)) return;
    }
  })()`);
  await build(['BUILDING_VILLAGE']);
  await p.key(' ');
  await p.js(`(async () => { const c = await import('/src/sim/constants.ts'), w = __city.world, W = w.grid.width;
    const v = w.buildings.find((b) => b.kind === c.BUILDING_VILLAGE);
    // A station by the aquatics center and none by the arena, where there is room for one.
    const a = w.buildings.find((b) => b.kind === c.BUILDING_AQUATICS);
    for (let r = 2; r < 12; r++) for (let y = a.ty - r; y <= a.ty + r; y++) {
      const row = [a.tx - 1, a.tx, a.tx + 1, a.tx + 2, a.tx + 3];
      if (row.some((x) => w.layers.roadClass[y * W + x] || w.layers.building[y * W + x])) continue;
      for (const x of row) w.layTrack(x, y);
      if (w.placeBuilding(a.tx + 1, y, c.BUILDING_STATION, 0)) return;
    }
  })()`);
  await p.key(' ');
  await openRequests(d);
  await d.note('before the start');
  // The village's needs granted and the deadline reached in one go, before a running city works the services out again.
  await p.js(`(async () => { const c = await import('/src/sim/constants.ts'), w = __city.world, v = w.buildings.find((b) => b.kind === c.BUILDING_VILLAGE);
    for (const i of w.buildingTilesAt(v.tx, v.ty)) for (const k of ['power', 'water', 'sewage', 'police', 'fireStation', 'school', 'hospital']) if (w.layers[k]) w.layers[k][i] = 1;
    (await import('/src/sim/bigEvents.ts')).startBigEvent(w); })()`);   // the tick would work the services out again first
  for (let i = 0; i < 80; i++) {
    const at = await p.js(`(() => { const e = __city.world.bigEvent; return e.phase === 'running' && e.tallies[e.session].start < 0 ? e.session : -1; })()`);
    if (at === 1) break;
    await p.js(`__city.tick(25)`);
    await p.wait(300);
  }
  await state('the split');
}

const scenario = (name, device, lang, steps) => ({ name, device, run: (page, ctx) => steps(driver(page, ctx, lang), { ...ctx, name }) });
const both = (name, steps, langs = ['en']) => langs.flatMap((lang) => [['desktop', DESKTOP], ['phone', PHONE]].map(([size, device]) => scenario(`${name}-${size}-${lang}`, device, lang, steps)));

export const SCENARIOS = [
  ...both('tools-a', (d) => everyTool(d, 0)),
  ...both('tools-b', (d) => everyTool(d, 1)),
  ...both('views', viewsAndPanes),
  ...both('land', landView),
  ...both('midload', loadInTheMiddle),
  ...both('fair', fair, ['en', 'zh', 'ja']),
  ...both('marathon', marathon, ['en', 'zh', 'ja']),
  ...both('games', games, ['en', 'zh', 'ja']),
  ...both('gameswarn', gamesWarnings),
  ...both('gameslate', gamesLate),
  ...both('gamessplit', gamesSplitShown),
];
