// The marathon's hands-on parts on the map: drawing its route, dragging its finish arch, and framing the map clear of
// the panels while a route is chosen. What it shows in the quest log and toasts is ui/events/marathon.ts.

import type { World } from '../sim/World';
import type { Camera } from '../render/Camera';
import type { InputController, Tool } from '../input/InputController';
import type { RequestLog } from '../ui/RequestLog';
import type { HudCollapse } from '../ui/hudCollapse';
import { TILE_SIZE, Projection } from '../render/Projection';
import { t } from '../i18n';
import { defineMode, type Mode } from './cityScope';
import { marathonCardShown, finishLines } from '../ui/MarathonCard';
import { drawBar, drawBarSig, drawWhy } from '../ui/MarathonDrawBar';
import { addDraftPoint, moveDraftPoint, removeDraftPoint, undoDraft, draftPoints, drawnRoute, suggestDraft, setDraftDrag, setDraftFlash, clearDraftPoints, snapPoint, otherPoint, MARATHON_DRAW } from '../sim/marathonDraw';
import type { RouteSize } from '../sim/marathonRoutes';
import { setMarathonChoosing, canMoveFinish, finishTile, setFinishDrag, finishDragAt, moveFinish, finishPreview, courseOf, cityHasStations, marathonView } from '../sim/marathon';
import { bidBigEvent } from '../sim/bigEvents';
import { dragHeight } from '../render/clay/marathonDrag';
import { handleRadius } from '../render/marathonDraw';

export interface MarathonDrawingHost {
  /** The city in play (`world` changes on a new or loaded city). */
  state: { readonly world: World; readonly scheduler: { finishTick(): void } };
  canvas: HTMLCanvasElement;
  camera: Camera;
  input: InputController;
  setTool(tool: Tool): void;
  requestLog(): RequestLog;
  hudCollapse(): HudCollapse;
  /** The map view that is on. */
  overlay(): string;
}

export interface MarathonDrawing {
  /** Drawing a route: on/off, and how it stops. */
  mode: Mode;
  start(): void;
  /** Centre tile (x, y) in the part of the screen left clear. */
  show(x: number, y: number): void;
  /** Once a frame, with the panels. */
  frame(): void;
}

/** Takes over input.tapHook and input.grab. Call once. */
export function createMarathonDrawing(host: MarathonDrawingHost): MarathonDrawing {
  const { state, canvas, camera, input, setTool, requestLog, hudCollapse, overlay } = host;
  /** Whether the marathon's route choice was open last frame (updatePanels). */
  let marathonChoosing = false;
  /**
   * The largest part of the screen left clear by the open Requests panel, the debug dock and the stats box and toolbar
   * (#hud-right), for the marathon's routes while they are chosen: a strip between them from top to bottom, or the part
   * above or below the panel (a phone's sheet).
   */
  function requestsFreeArea(): { left: number; top: number; right: number; bottom: number } {
    const W = camera.viewportW, H = camera.viewportH, m = 12;
    const rectOf = (id: string) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0 ? r : null; };
    const panel = requestLog().isOpen ? rectOf('request-log') : null;
    const others = ['debug-dock', 'hud-right'].map(rectOf).filter((r): r is DOMRect => r !== null);
    type Area = { left: number; top: number; right: number; bottom: number };
    const size = (a: Area) => Math.max(0, a.right - a.left) * Math.max(0, a.bottom - a.top);
    const cands: Area[] = [];
    // Strips from top to bottom between the panels.
    const spans = [...(panel ? [panel] : []), ...others].map((r) => [r.left, r.right]).sort((x, y) => x[0] - y[0]);
    let x = m;
    for (const [l, r] of spans) { if (l - m > x) cands.push({ left: x, top: m, right: l - m, bottom: H - m }); x = Math.max(x, r + m); }
    if (W - m > x) cands.push({ left: x, top: m, right: W - m, bottom: H - m });
    // Above and below the Requests panel, kept clear of the others beside it.
    if (panel) for (const a of [{ left: m, top: m, right: W - m, bottom: panel.top - m }, { left: m, top: panel.bottom + m, right: W - m, bottom: H - m }]) {
      for (const o of others) {
        if (o.bottom < a.top || o.top > a.bottom || o.right < a.left || o.left > a.right) continue;
        // A wide one (a phone's stats strip) takes the top or bottom off; a narrow one (the toolbar) a side.
        if (o.width > W / 2) { if (o.top - a.top < a.bottom - o.bottom) a.top = Math.max(a.top, o.bottom + m); else a.bottom = Math.min(a.bottom, o.top - m); }
        else if (o.left > W / 2) a.right = Math.min(a.right, o.left - m); else a.left = Math.max(a.left, o.right + m);
      }
      cands.push(a);
    }
    return cands.reduce((best, a) => (size(a) > size(best) ? a : best), { left: m, top: m, right: m, bottom: m });
  }
  /**
   * Centre tile (x, y) in the part of the screen the panels and the toolbar leave clear, at the zoom as it is (the
   * marathon's Show the finish). With too little room beside the Requests panel (a phone), the panel closes first.
   */
  function showClear(x: number, y: number): void {
    let area = requestsFreeArea();
    if (area.right - area.left < 120 || area.bottom - area.top < 120) { requestLog().close(); area = requestsFreeArea(); }
    const p = Projection.tileToWorld(x + 0.5, y + 0.5);
    camera.x = p.x - (area.left + area.right) / (2 * camera.zoom);
    camera.y = p.y - (area.top + area.bottom) / (2 * camera.zoom);
    state.world.grid.markDirty(0, 0);
  }
  // The marathon's finish arch: pressed while it may move (preparing, the break), it
  // follows the pointer along the course, snapping to the finish spots, with a label over it saying what is near
  // (stations in walking distance, few could reach it); it is put down where the pointer lifts, or stays put if there
  // is no spot there. Within about a finger's width of the arch (a mouse: a little less), at any zoom.
  const finishTip = document.createElement('div');
  finishTip.className = 'toast info mara-drag-tip';
  finishTip.hidden = true;
  document.body.appendChild(finishTip);
  function showFinishTip(): void {
    const w = state.world, k = finishDragAt(w), tiles = courseOf(w);
    if (k === null || !tiles) { finishTip.hidden = true; return; }
    const at = k >= 0 ? tiles[k] : finishTile(w), W = w.grid.width;
    if (at < 0) { finishTip.hidden = true; return; }
    const words = k >= 0 ? finishLines(finishPreview(w, k), cityHasStations(w)) : ['⚠ ' + t('ui.marathon.finish.noSpot')];
    finishTip.replaceChildren(...words.map((s) => { const d = document.createElement('div'); d.textContent = s; return d; }));
    // Above the arch, clear of the finger; kept on the screen (below the arch if there is no room above).
    finishTip.hidden = false;
    // Over the drag art (render/clay/marathonDrag.ts): the badge arch at the spot, or the "can't drop" badge at the pointer.
    const spot = k >= 0 ? at : (marathonView(w)?.finish?.pointer ?? at), ts = TILE_SIZE * camera.zoom;
    const r = canvas.getBoundingClientRect(), p = camera.worldToScreen((spot % W + 0.5) * TILE_SIZE, (Math.floor(spot / W) + 0.5) * TILE_SIZE);
    const tw = finishTip.offsetWidth, th = finishTip.offsetHeight, x = r.left + p.sx, y = r.top + p.sy;
    const above = y - dragHeight(ts, k >= 0) - th, top = above >= 8 ? above : y + ts / 2 + 40;
    finishTip.style.left = `${Math.round(Math.max(16, Math.min(window.innerWidth - 16 - tw, x - tw / 2)))}px`;
    finishTip.style.top = `${Math.round(Math.min(window.innerHeight - 8 - th, top))}px`;
  }
  // The marathon's route drawing (sim/marathonDraw.ts, ui/MarathonDrawBar.ts). Draw a route on the card
  // closes the Requests panel and puts the drawing bar up: a tap on a road adds a point (on the loop's line, a point
  // there, between the two it joins), a press on a point picks it up to move it (a tap on it removes it), a drag
  // anywhere else pans and two fingers zoom as ever. A refused point says why beside it for a moment.
  const drawing = defineMode({ stop: () => {
    document.body.classList.remove('mara-drawing');
    hudCollapse().setDrawing(false);
    drawBarEl.hidden = true;
    drawTip.hidden = true;
    setDraftDrag(state.world, null);
    setDraftFlash(state.world, null);
  } });
  const drawBarEl = document.createElement('div');
  drawBarEl.className = 'mara-draw-bar';
  drawBarEl.id = 'mara-draw-bar';
  let drawDetails = false;
  drawBarEl.hidden = true;
  document.body.appendChild(drawBarEl);
  let drawBarShown = '';
  const drawTip = document.createElement('div');
  drawTip.className = 'toast info mara-drag-tip';
  drawTip.hidden = true;
  document.body.appendChild(drawTip);
  let drawTipTimer = 0;
  /** Say `text` above tile `at` for a moment; `refused`: mark the tile on the map too (graphics' red cross). */
  function showDrawTip(at: number, text: string, refused = false): void {
    if (refused) setDraftFlash(state.world, at);
    const W = state.world.grid.width, r = canvas.getBoundingClientRect();
    const p = camera.worldToScreen((at % W + 0.5) * TILE_SIZE, (Math.floor(at / W) + 0.5) * TILE_SIZE);
    drawTip.textContent = text;
    drawTip.hidden = false;
    const tw = drawTip.offsetWidth, th = drawTip.offsetHeight, x = r.left + p.sx, y = r.top + p.sy;
    const above = y - 36 - th, top = above >= 8 ? above : y + 36;
    drawTip.style.left = `${Math.round(Math.max(16, Math.min(window.innerWidth - 16 - tw, x - tw / 2)))}px`;
    drawTip.style.top = `${Math.round(Math.min(window.innerHeight - 8 - th, top))}px`;
    window.clearTimeout(drawTipTimer);
    drawTipTimer = window.setTimeout(() => { drawTip.hidden = true; setDraftFlash(state.world, null); }, 2600);
  }
  const SUGGEST_ORDER: RouteSize[] = ['medium', 'long', 'short'];
  let suggestNext = 0;
  function startDrawing(): void {
    requestLog().close();
    setTool('none');
    drawing.start();
    document.body.classList.add('mara-drawing');
    hudCollapse().setDrawing(true);
    drawBarShown = '';
    drawDetails = false;
    const r = drawnRoute(state.world);
    if (r && r.tiles.length > 1) queueMicrotask(() => { updateDrawBar(); showDrawn(r.tiles); });
  }
  /**
   * The map left clear while drawing: below the stats box, above the drawing bar, left of the toolbar when it is out.
   * In canvas pixels.
   */
  function drawFreeArea(): { left: number; top: number; right: number; bottom: number } {
    const c = canvas.getBoundingClientRect(), m = 12;
    const area = { left: m, top: m, right: c.width - m, bottom: c.height - m };
    const rect = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0 ? r : null; };
    const stats = rect(document.getElementById('citystats')), bar = rect(drawBarEl.hidden ? null : drawBarEl), tools = rect(document.getElementById('hud-right'));
    if (stats && stats.width > c.width / 2) area.top = Math.max(area.top, stats.bottom - c.top + m);
    // On a phone the toolbar is a full-width block over the top (stats, then the pan and menu buttons): below all of it.
    if (tools && tools.width > c.width / 2) area.top = Math.max(area.top, tools.bottom - c.top + m);
    if (bar) area.bottom = Math.min(area.bottom, bar.top - c.top - m);
    if (tools && tools.width < c.width / 2 && tools.left > c.width / 2) area.right = Math.min(area.right, tools.left - c.left - m);
    return area;
  }
  /** Show a drawn loop: all of it if it fits at the zoom allowed, else its start in the middle and as much as fits. */
  function showDrawn(tiles: readonly number[]): void {
    const W = state.world.grid.width, area = drawFreeArea();
    // The handles, the start's flag and its tick keep their size on screen whatever the zoom (render/marathonDraw.ts):
    // leave room for them, or on a phone the route fits but point 1 and the start hang off the edge. Only on a narrow
    // screen: a wide one has the room already and frames as before.
    const room = area.right - area.left < 600 ? Math.round(handleRadius() * 2.5) : 0;
    area.left += room; area.right -= room; area.top += room; area.bottom -= room;
    if (area.right - area.left < 60 || area.bottom - area.top < 60 || tiles.length === 0) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of tiles) { const x = i % W, y = Math.floor(i / W); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const pad = 2, a = Projection.tileToWorld(x0 - pad, y0 - pad), b = Projection.tileToWorld(x1 + 1 + pad, y1 + 1 + pad);
    const fit = Math.min((area.right - area.left) / (b.x - a.x), (area.bottom - area.top) / (b.y - a.y));
    // All of it if it fits at the usual zoom limit (zooming out, never in); else the start in the middle of the clear part.
    const all = fit >= camera.minZoom;
    camera.zoom = Math.max(camera.minZoom, Math.min(camera.zoom, fit));
    const s = tiles[0], at = all ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: (s % W + 0.5) * TILE_SIZE, y: (Math.floor(s / W) + 0.5) * TILE_SIZE };
    camera.x = at.x - (area.left + area.right) / (2 * camera.zoom);
    camera.y = at.y - (area.top + area.bottom) / (2 * camera.zoom);
    state.world.grid.markDirty(0, 0);
  }
  const drawActions = {
    details: () => { drawDetails = !drawDetails; },
    undo: () => { undoDraft(state.world); },
    clear: () => { clearDraftPoints(state.world); },
    suggest: () => {
      const w = state.world;
      if (suggestDraft(w, SUGGEST_ORDER[suggestNext++ % SUGGEST_ORDER.length])) { const r = drawnRoute(w); if (r) showDrawn(r.tiles); }
    },
    bid: () => {
      state.scheduler.finishTick();
      if (bidBigEvent(state.world, 'marathon', { points: [...draftPoints(state.world)] })) drawing.stop();
    },
    done: () => drawing.stop(),
  };
  /** The drawing bar, redrawn when what it says changes. */
  function updateDrawBar(): void {
    if (!drawing.on) return;
    const look = { slim: hudCollapse().phoneSized(), details: drawDetails };
    const sig = drawBarSig(state.world, look);
    if (sig !== drawBarShown) { drawBarShown = sig; drawBarEl.replaceChildren(drawBar(state.world, drawActions, look)); }
    drawBarEl.hidden = false;
  }
  /** The point under screen point (sx, sy): within about a finger's width (a mouse: less), the lower number winning. */
  function drawPointAt(sx: number, sy: number, touch: boolean): number {
    const pts = draftPoints(state.world), W = state.world.grid.width, reach = touch ? 22 : 12;
    let best = -1, bd = reach + 0.5;
    for (let k = 0; k < pts.length; k++) {
      const p = camera.worldToScreen((pts[k] % W + 0.5) * TILE_SIZE, (Math.floor(pts[k] / W) + 0.5) * TILE_SIZE);
      const d = Math.hypot(p.sx - sx, p.sy - sy);
      if (d < bd - 0.5) { bd = d; best = k; }   // the nearest; within half a pixel, the lower number (drawn on top)
    }
    return best;
  }
  input.tapHook = (tile) => {
    if (!drawing.on) return false;
    const w = state.world, W = w.grid.width, at = tile.ty * W + tile.tx;
    // On the loop's line (within a tile): a point there, between the two points it joins.
    const r = drawnRoute(w);
    let insert: number | undefined;
    if (r && r.tiles.length > 1) {
      let best = -1, bd = 2;
      r.tiles.forEach((t, k) => { const d = Math.max(Math.abs(t % W - tile.tx), Math.abs(Math.floor(t / W) - tile.ty)); if (d < bd) { bd = d; best = k; } });
      if (best >= 0) {
        const pos = draftPoints(w).map((p) => r.tiles.indexOf(p));
        insert = pos.filter((q) => q >= 0 && q <= best).length;
        const res = addDraftPoint(w, r.tiles[best], insert);
        if (!res.ok) showDrawTip(r.tiles[best], drawWhy(res.refusal), true);
        return true;
      }
    }
    const res = addDraftPoint(w, at);
    if (!res.ok) showDrawTip(at, drawWhy(res.refusal), true);
    return true;
  };
  input.grab = (sx, sy, touch) => {
    const w = state.world;
    if (drawing.on) {
      const k = drawPointAt(sx, sy, touch);
      if (k < 0) return null;   // a tap adds a point, a drag pans
      const W = w.grid.width, H = w.grid.height, start = draftPoints(w)[k];
      const idx = (p: { tx: number; ty: number }) => Math.max(0, Math.min(H - 1, p.ty)) * W + Math.max(0, Math.min(W - 1, p.tx));
      let moved = false;
      canvas.style.cursor = 'grabbing';
      const end = (): void => { setDraftDrag(w, null); canvas.style.cursor = ''; };
      return {
        move: (p) => {
          const tile = idx(p);
          if (tile !== start) moved = true;
          if (!moved) return;
          setDraftDrag(w, { k, tile });
          // Words above the finger: why it can't go here, or the loop it makes.
          const s = snapPoint(w, tile, otherPoint(draftPoints(w), k)), r = drawnRoute(w);
          if ('refusal' in s) showDrawTip(tile, drawWhy(s.refusal));
          else if (r && !r.ok && r.refusal && r.refusal !== 'fewPoints') showDrawTip(s.tile, drawWhy(r.refusal));
          else if (r && r.size) showDrawTip(s.tile, t('ui.marathon.draw.length', { n: r.length, size: t('ui.marathon.size.' + r.size), min: MARATHON_DRAW.lengthMin, max: MARATHON_DRAW.lengthMax }));
        },
        drop: (p) => {
          end();
          if (!moved) { removeDraftPoint(w, k); return; }   // a tap on a point removes it
          const at = idx(p), res = moveDraftPoint(w, k, at);
          if (!res.ok) showDrawTip(at, drawWhy(res.refusal), true); else drawTip.hidden = true;
        },
        cancel: end,
      };
    }
    if (!canMoveFinish(w)) return null;
    const at = finishTile(w);
    if (at < 0) return null;
    const W = w.grid.width, H = w.grid.height, { tx, ty } = camera.screenToTile(sx, sy);
    const reach = Math.max(1, Math.ceil((touch ? 28 : 18) / (TILE_SIZE * camera.zoom)));
    if (Math.max(Math.abs(tx - at % W), Math.abs(ty - Math.floor(at / W))) > reach) return null;
    const idx = (p: { tx: number; ty: number }) => Math.max(0, Math.min(H - 1, p.ty)) * W + Math.max(0, Math.min(W - 1, p.tx));
    const end = (): void => { setFinishDrag(w, null); finishTip.hidden = true; canvas.style.cursor = ''; };
    setFinishDrag(w, at);
    canvas.style.cursor = 'grabbing';
    showFinishTip();
    return {
      move: (p) => { setFinishDrag(w, idx(p)); showFinishTip(); },
      drop: (p) => { end(); state.scheduler.finishTick(); moveFinish(w, idx(p)); },   // no spot near: the arch stays
      cancel: end,
    };
  };

  function frame(): void {
    // The marathon's route choice is open while its offer shows in the open Requests panel, and while the player draws
    // a route (the art draws the draft then).
    const biddable = (!state.world.bigEvent || (state.world.bigEvent.phase === 'done' && state.world.bigEvent.kind !== 'marathon')) && marathonCardShown(state.world);
    if (!biddable) drawing.stop();   // bid for, or another event came first
    const choosingNow = (requestLog().isOpen || drawing.on) && biddable;
    setMarathonChoosing(state.world, choosingNow);
    updateDrawBar();
    if (!choosingNow && marathonChoosing && overlay() !== 'land') camera.zoomFloor = 0.25;
    marathonChoosing = choosingNow;
  }

  return { mode: drawing, start: startDrawing, show: showClear, frame };
}
