// The big venues at night, laid over the night's shade (render/nightLights.ts): the county fair, the drive-in, the stadium,
// and the Herculean Games' pool, arena and village. Lit while something is on, dark when nothing is.
//
//   FLOODS  A light on what stands there. Laid with colour-dodge, which undoes the shade where it falls: players, crowds and
//           cars show in their own colours wherever they are this frame, and nothing is drawn twice. One small soft picture.
//   LAMPS   Bulbs, neon and lit windows, sharp. One picture.
//   LIVE    The few things that move: the Ferris wheel's bulbs, the film.
//
// Both pictures are made once for each thing a venue can be doing and kept; dragging the map makes none. A venue's lights
// come up and go down over a second or so, as its doors open and close.

import type { World } from '../../sim/World';
import { cruiseShow } from '../../sim/cruise';
import { venueOfKinds } from '../../sim/bigEvents';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_DRIVE_IN, BUILDING_FAIRGROUND, BUILDING_GAMES_MONUMENT, BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_VILLAGE, BUILDING_VILLAGE_HOMES } from '../../sim/constants';
import { MOTION_FPS, noteMotion } from '../frameReport';
import { draw as fixed } from '../nightClock';
import { arenaInUse } from './arenaArt';
import { ARENA_META, ARENA_PLACE } from './arenaData';
import { drawFilm, driveInShares, filmGlow } from './driveInArt';
import type { FilmLight } from './driveInFilms';
import { DRIVE_IN_META } from './driveInData';
import { fairLook, wheelTurn, WHEEL_CABINS } from './fairArt';
import { FAIR_META, FAIR_WHEEL } from './fairData';
import { gamesLook } from './gamesArt';
import { drawFireworksAgain, stadiumStatus } from './gamesCrowd';
import { PLOT_ASPECT } from './ClaySprites';
import { POOL_META, POOL_PLACE } from './poolData';
import { drawVillageFire } from './villageArt';
import { VILLAGE_META, VILLAGE_PLACE } from './villageData';
import type { ShopGlow } from './shopGlow';

type RGB = readonly [number, number, number];
/** What a flood adds, as colour-dodge reads it: 0 leaves the night, 0.6 is two and a half times as bright. Red needs the most: the shade takes most of it. */
const WARM: RGB = [0.64, 0.45, 0.1], WHITE: RGB = [0.68, 0.57, 0.32], AMBER: RGB = [0.68, 0.38, 0], AQUA: RGB = [0.2, 0.62, 0.42], COOL: RGB = [0.45, 0.48, 0.34];
const BULB = '#ffd98a', RED = '#ff6a4a', GOLD = '#ffc840', BLUE = '#6ab8ff', PINK = '#ff7ab8', TEAL = '#58e0d0', CREAM = '#fff0c8';

/** All in tiles from the plot's top-left. */
interface Flood { soft?: readonly [number, number, number, number]; poly?: readonly number[]; a: number; tint: RGB }
interface Bulb { x: number; y: number; col: string; r?: number }
interface Tube { pts: readonly number[]; col: string; w: number }
interface Lights { key: string; floods: Flood[]; bulbs: Bulb[]; tubes: Tube[]; panes: [number, number, number, number, string][] }
const lights = (key: string): Lights => ({ key, floods: [], bulbs: [], tubes: [], panes: [] });

/** One frame of one venue. */
export interface VenueFrame { ctx: CanvasRenderingContext2D; world: World; anchor: number; /** The plot's top-left, and px a tile. */ L: number; T: number; tile: number; /** Screen px a tile. */ px: number; /** How far the night has come, 0–1. */ dark: number; now: number; speed: number; /** Whether a picture may be made this frame. */ may: boolean }

/** Sprite pixels to tiles from the plot's top-left. */
function placer(m: { left: number; right: number; bottom: number }, w: number, d: number): { X: (x: number) => number; Y: (y: number) => number } {
  const k = w / (m.right - m.left + 1);
  return { X: (x) => (x - m.left) * k, Y: (y) => d - (m.bottom + 1 - y) * k / PLOT_ASPECT };
}

/** Bulbs along a line that sags, `gap` tiles apart. */
function string(out: Lights, x0: number, y0: number, x1: number, y1: number, sag: number, gap = 0.115, cols: readonly string[] = [BULB]): void {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / gap));
  for (let i = 0; i <= n; i++) { const t = i / n; out.bulbs.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t + 4 * sag * t * (1 - t), col: cols[i % cols.length]! }); }
}

// ── What each venue lights ──────────────────────────────────────────────────

const made = new Map<string, Lights>();
function kept(key: string, make: (l: Lights) => void): Lights {
  let l = made.get(key);
  if (!l) { l = lights(key); make(l); made.set(key, l); }
  return l;
}

function fair(world: World): Lights | null {
  const { state } = fairLook(world);
  if (state === 'park') return null;
  const { X, Y } = placer(FAIR_META, 6, 6), W = FAIR_WHEEL;
  if (state === 'ready') return kept('fair/ready', (l) => {
    // Two work lights: the wheel going up, and the gate.
    l.floods.push({ soft: [W.x, W.y + 0.35, 1.1, 0.95], a: 0.7, tint: WHITE }, { soft: [X(329), Y(520), 0.8, 0.55], a: 0.55, tint: WARM });
  });
  return kept('fair/open', (l) => {
    const f = (x: number, y: number, rx: number, ry: number, a: number, tint = WARM): void => { l.floods.push({ soft: [X(x), Y(y), rx / 100, ry / 100], a, tint }); };
    // The grounds as a whole, the ways between the stalls, the ring under its four lamps.
    f(329, 320, 390, 370, 0.4);
    f(329, 235, 330, 62, 0.5); f(168, 350, 78, 190, 0.5); f(490, 350, 78, 190, 0.5); f(329, 500, 90, 110, 0.6);
    for (const [x, y] of [[265, 325], [395, 325], [265, 400], [395, 400]] as const) f(x, y, 105, 85, 0.42, WHITE);
    // Each stall has a lamp under its awning: the counter lit, and a little warm light on who stands at it.
    for (const [x, ys] of [[77, [289, 338, 386]], [126, [289, 338, 386]], [527, [280, 328, 376, 424]], [577, [289, 338, 386]]] as const) for (const y of ys) {
      f(x, y + 4, 40, 27, 0.92, AMBER);
      l.panes.push([X(x - 8), Y(y - 4), 0.17, 0.075, '#ffc566']);
    }
    // Tents glow from inside.
    f(121, 512, 66, 62, 0.95); f(412, 138, 58, 52, 0.9); f(501, 515, 112, 60, 0.9);
    // Barn doors stand open, lit.
    for (const x of [145, 287]) { l.panes.push([X(x - 12), Y(164), 0.24, 0.19, '#ffc566']); f(x, 180, 62, 40, 0.7, AMBER); for (const s of [-29, 27]) l.panes.push([X(x + s - 3), Y(165), 0.09, 0.07, '#ffd68c']); }
    // Strings of bulbs: over the pennants, from the stalls across the ways to the ring, and round the tents.
    string(l, X(204), Y(228), X(329), Y(228), 0.06); string(l, X(329), Y(228), X(454), Y(228), 0.06);
    for (const [y, to] of [[256, 280], [305, 335], [354, 392]] as const) { string(l, X(136), Y(y), X(205), Y(to), 0.09); string(l, X(516), Y(y - 10), X(456), Y(to), 0.09); }
    const tent = (x: number, top: number, y: number, rx: number, ry: number, col: string): void => {
      for (let k = 0; k < 7; k++) { const a = Math.PI * (0.04 + 0.92 * k / 6), ex = x + Math.cos(a) * rx, ey = y + Math.sin(a) * ry; string(l, X(x), Y(top), X(ex), Y(ey), 0.02, 0.13, [BULB, col]); }
    };
    tent(121, 472, 512, 43, 27, RED); tent(412, 99, 138, 38, 24, BLUE);
    string(l, X(421), Y(499), X(582), Y(499), 0, 0.12); string(l, X(421), Y(545), X(582), Y(545), 0, 0.12, [BULB, '#8ff0a0']);
    // The gate.
    string(l, X(293), Y(522), X(365), Y(522), 0, 0.085, [BULB, RED, BULB, GOLD]);
    for (const x of [293, 365]) string(l, X(x), Y(531), X(x), Y(557), 0, 0.09);
    // The little tractors by the big top, and the wheel's foot.
    f(230, 512, 80, 36, 0.5);
    l.floods.push({ soft: [W.x, W.y + 0.1, 1.25, 1.15], a: 0.85, tint: WHITE });
  });
}

function driveIn(world: World): Lights | null {
  if (venueOfKinds(world, [BUILDING_DRIVE_IN]).roads.length === 0) return null;
  return kept(cruiseShow(world) ? 'drivein/party' : 'drivein', (l) => {
    const { X, Y } = placer(DRIVE_IN_META, 3, 3), f = (x: number, y: number, rx: number, ry: number, a: number, tint = WARM): void => { l.floods.push({ soft: [X(x), Y(y), rx / 100, ry / 100], a, tint }); };
    // The tower: its crown in neon, bulbs down both pylons, a tube round the screen.
    f(178, 34, 130, 34, 0.7, WARM); f(84, 60, 30, 50, 0.8); f(271, 60, 30, 50, 0.8);
    for (const [x, y] of [[156, 24], [166, 19], [177, 13], [188, 19], [199, 24]] as const) l.tubes.push({ pts: [X(x), Y(y), X(x), Y(36)], col: x === 166 || x === 188 ? CREAM : '#ff5a48', w: 0.028 });
    for (const x of [84, 270]) for (let y = 38; y <= 88; y += 10) l.bulbs.push({ x: X(x), y: Y(y), col: BULB });
    l.tubes.push({ pts: [X(95), Y(88), X(95), Y(44), X(259), Y(44), X(259), Y(88)], col: TEAL, w: 0.018 });
    // The snack bar.
    f(165, 300, 92, 50, 0.95); f(165, 322, 90, 26, 0.7, AMBER);
    l.tubes.push({ pts: [X(118), Y(276), X(182), Y(276), X(194), Y(279), X(201), Y(288), X(194), Y(298), X(182), Y(303), X(118), Y(303)], col: PINK, w: 0.022 });
    string(l, X(119), Y(314), X(184), Y(314), 0, 0.09);
    // The sign by the road.
    f(299, 284, 42, 30, 0.85);
    string(l, X(281), Y(274), X(318), Y(274), 0, 0.075, [BULB, RED]);
    l.tubes.push({ pts: [X(303), Y(297), X(262), Y(297), X(270), Y(292), X(262), Y(297), X(270), Y(302)], col: GOLD, w: 0.022 });
  });
}

function stadium(world: World, small: boolean): Lights | null {
  const s = stadiumStatus(world).status;
  if (!s?.eventToday) return null;
  return kept(small ? 'stadium/small' : 'stadium', (l) => {
    const n = small ? 4 : 6, f = (u: number, v: number, ru: number, rv: number, a: number, tint = WHITE): void => { l.floods.push({ soft: [u * n, (1 - v) * n, ru * n, rv * n], a, tint }); };
    // The bowl under its masts (the field has their glow by day too: no more of it here), the wall and the forecourt in the light of its own arches.
    f(0.505, 0.58, 0.47, 0.39, 0.74); f(0.505, 0.27, 0.42, 0.13, 0.6, WARM); f(0.505, 0.06, 0.24, 0.15, 0.7, WARM);
    for (const [u, v] of [[0.146, 0.975], [0.865, 0.975], [0.129, 0.435], [0.883, 0.435]] as const) for (const [dx, dy] of [[-0.05, 0], [0.05, 0], [-0.05, 0.06], [0.05, 0.06]] as const) l.bulbs.push({ x: u * n + dx, y: (1 - v) * n + dy, col: '#f4f8ff', r: 1.7 });
    for (const u of [0.42, 0.59]) for (const v of [0.03, 0.12]) l.bulbs.push({ x: u * n, y: (1 - v) * n, col: BULB, r: 1.2 });
  });
}

function arena(world: World, anchor: number): Lights | null {
  const g = gamesLook(world, BUILDING_ARENA, anchor);
  if (g?.at !== 'arena' || !g.open || !arenaInUse()) return null;
  return kept('arena', (l) => {
    const { X, Y } = placer(ARENA_META, 4, 4), e = ARENA_PLACE.eye;
    // From inside: the bowl, the awning's cloth glowing, and its arches.
    l.floods.push({ soft: [e.x, e.y + 0.05, e.r * 1.15, e.r * 1.05], a: 1, tint: WHITE }, { soft: [e.x, e.y, 2.05, 1.75], a: 0.62, tint: WARM });
    l.floods.push({ soft: [2, Y(385), 1.9, 0.75], a: 0.62, tint: AMBER }, { soft: [2, Y(440), 1.3, 0.42], a: 0.75, tint: WARM });
    // Each arch of the wall, round the front half of the ring: three storeys.
    for (let k = 0; k < 13; k++) {
      const a = Math.PI * (0.09 + 0.82 * k / 12), c = Math.cos(a), s = Math.sin(a), w = 12 * Math.max(0.35, s);
      for (const [r, h] of [[0, 14], [27, 14], [53, 13]] as const) {
        if (r === 53 && k > 4 && k < 8) continue;   // the door
        const x = 228 + c * 163, y = 268 + s * 92 + r;
        l.panes.push([X(x - w / 2), Y(y), w / 101, h / 91, '#ffb95c']);
      }
    }
    l.panes.push([X(208), Y(414), 0.4, 0.21, '#ffd68c']);
    string(l, X(203), Y(401), X(254), Y(401), 0, 0.09);
  });
}

function pool(world: World, anchor: number): Lights | null {
  const g = gamesLook(world, BUILDING_AQUATICS, anchor);
  if (g?.at !== 'pool' || g.look.crowd === 0) return null;
  const games = g.look.use !== 'public';
  return kept(games ? 'pool/games' : 'pool', (l) => {
    const { X, Y } = placer(POOL_META, 5, 4), rect = (p: { x0: number; x1: number; y0: number; y1: number }): number[] => [p.x0, p.y0, p.x1, p.y0, p.x1, p.y1, p.x0, p.y1];
    // The water, lit from below.
    for (const p of [POOL_PLACE.race, POOL_PLACE.dive]) l.floods.push({ poly: rect(p), a: games ? 0.95 : 0.85, tint: AQUA }, { soft: [(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, (p.x1 - p.x0) * 0.62, 0.85], a: 0.3, tint: AQUA });
    if (games) l.floods.push({ soft: [X(235), Y(120), 2.1, 0.75], a: 0.95, tint: WHITE }, { soft: [X(440), Y(175), 0.8, 0.95], a: 0.7, tint: WHITE });
    l.floods.push({ soft: [X(278), Y(185), 2.9, 1.7], a: games ? 0.45 : 0.22, tint: WARM }, { soft: [X(278), Y(360), 1.2, 0.5], a: 0.85, tint: AMBER });
    // Lamps between the columns.
    for (let x = 88; x < 490; x += 60) l.bulbs.push({ x: X(x), y: Y(58), col: BULB });
    for (const x of [90, 122, 155, 402, 435, 467]) l.bulbs.push({ x: X(x), y: Y(340), col: BULB });
  });
}

function village(world: World, kind: number, anchor: number): Lights | null {
  const g = gamesLook(world, kind, anchor);
  if (g?.at !== 'village' || g.look.crowd === 0) return null;
  const games = g.look.use === 'games';
  return kept(games ? 'village/games' : 'village', (l) => {
    const { X, Y } = placer(VILLAGE_META, 8, 6), P = VILLAGE_PLACE, k = 8 / 808;
    // The flats: twelve to a floor, five floors of windows to a block.
    [68, 196, 327].forEach((top, b) => [0, 1].forEach((side) => { for (let r = 0; r < 5; r++) for (let j = 0; j < 12; j++) {
      const n = b * 1000 + side * 500 + r * 20 + j;
      if (fixed(n, 11) > (games ? 0.5 : 0.42)) continue;
      const x = 26 + (6 + side * 74 + 25 / 6 * (j + 0.5)) * 5.94;
      for (const s of [-1, 1]) l.panes.push([X(x + (s < 0 ? -5.6 : 0.8)), Y(top + r * 20.3 - 5), 4.8 * k, 10 * k, ['#ffc977', '#ffb95c', '#ffdf9e'][n % 3]!]);
    } }));
    // Lamps up the walk, and the steps round the fountain.
    for (let y = P.walk.y0 + 0.35; y < P.walk.y1; y += 0.62) { l.floods.push({ soft: [4, y, 0.62, 0.42], a: 0.5, tint: WARM }); for (const x of [P.walk.x0 - 0.05, P.walk.x1 + 0.05]) l.bulbs.push({ x, y, col: BULB }); }
    l.floods.push({ soft: [4, P.fountain.y, 1.25, 0.85], a: games ? 0.9 : 0.5, tint: games ? AMBER : WARM });
    if (games) for (const x of [176, 686]) l.floods.push({ soft: [X(x), Y(550), 1.35, 0.42], a: 0.6, tint: WARM });
  });
}

function monument(): Lights {
  return kept('monument', (l) => { l.floods.push({ soft: [1, 1, 1.05, 1.15], a: 0.8, tint: WARM }); });
}

const VENUES: Record<number, { w: number; d: number; look: (world: World, anchor: number) => Lights | null; live?: (f: VenueFrame, l: Lights, a: number) => void }> = {
  [BUILDING_FAIRGROUND]: { w: 6, d: 6, look: fair, live: wheelLights },
  [BUILDING_DRIVE_IN]: { w: 3, d: 3, look: driveIn, live: filmLight },
  [BUILDING_STADIUM]: { w: 6, d: 7, look: (w) => stadium(w, false), live: fireworks },
  [BUILDING_STADIUM_SMALL]: { w: 4, d: 5, look: (w) => stadium(w, true), live: fireworks },
  [BUILDING_ARENA]: { w: 4, d: 4, look: arena },
  [BUILDING_AQUATICS]: { w: 5, d: 4, look: pool },
  [BUILDING_VILLAGE]: { w: 8, d: 6, look: (w, a) => village(w, BUILDING_VILLAGE, a), live: villageFire },
  [BUILDING_VILLAGE_HOMES]: { w: 8, d: 6, look: (w, a) => village(w, BUILDING_VILLAGE_HOMES, a) },
  [BUILDING_GAMES_MONUMENT]: { w: 2, d: 2, look: monument },
};

// ── What moves ──────────────────────────────────────────────────────────────

const mix = (ctx: CanvasRenderingContext2D, a: number, op: GlobalCompositeOperation, draw: () => void): void => {
  const was = ctx.globalAlpha, had = ctx.globalCompositeOperation;
  ctx.globalAlpha = was * a; ctx.globalCompositeOperation = op; draw(); ctx.globalAlpha = was; ctx.globalCompositeOperation = had;
};

/** The wheel's bulbs: one picture, turned with the wheel. */
function wheelLights(f: VenueFrame, l: Lights, a: number): void {
  if (l.key !== 'fair/open') return;
  const { x, y, r } = FAIR_WHEEL, half = r * 1.35, im = picture('fair/wheel', f, 2 * half, 2 * half, 1, (c) => {
    c.translate(half, half);
    const g = c.createRadialGradient(0, 0, r * 0.1, 0, 0, half);
    g.addColorStop(0, 'rgba(255,190,110,0.3)'); g.addColorStop(0.7, 'rgba(255,150,110,0.16)'); g.addColorStop(1, 'rgba(255,140,110,0)');
    c.fillStyle = g; c.fillRect(-half, -half, 2 * half, 2 * half);
    const cols = [RED, GOLD, '#8ff0a0', BLUE, PINK], out = lights('');
    for (let k = 0; k < WHEEL_CABINS; k++) {
      const t = k / WHEEL_CABINS * Math.PI * 2, cx = Math.cos(t), cy = Math.sin(t), col = cols[k % cols.length]!;
      out.tubes.push({ pts: [cx * r * 0.16, cy * r * 0.16, cx * r * 0.94, cy * r * 0.94], col: k % 2 ? '#ffd98a' : col, w: 0.009 });
      out.bulbs.push({ x: cx * r, y: cy * r, col: BULB }, { x: cx * r * 0.72, y: cy * r * 0.72, col });
      const u = t + Math.PI / WHEEL_CABINS;
      out.bulbs.push({ x: Math.cos(u) * r, y: Math.sin(u) * r, col });
    }
    paintLamps(c, out, f.px);
  });
  if (!im) return;
  mix(f.ctx, a, 'source-over', () => {
    f.ctx.save();
    f.ctx.translate(f.L + x * f.tile, f.T + (y + 0.047) * f.tile); f.ctx.rotate(wheelTurn(f.now));
    f.ctx.drawImage(im, -half * f.tile, -half * f.tile, 2 * half * f.tile, 2 * half * f.tile);
    f.ctx.restore();
  });
}

/** What each scene's light adds, as the floods do. */
const FILM_TINTS: Record<FilmLight, RGB> = { moon: COOL, green: [0.22, 0.58, 0.24], violet: [0.56, 0.3, 0.42], gold: [0.68, 0.5, 0.14], rose: [0.7, 0.4, 0.3], fire: [0.74, 0.34, 0.04] };

/** The film in its own colours, and its light on the front rows, which changes with the scene. */
function filmLight(f: VenueFrame, _l: Lights, a: number): void {
  const on = driveInShares()[0]! * a;
  if (on <= 0) return;
  const light = filmGlow(f.tile) ?? 'moon', tint = FILM_TINTS[light], { X, Y } = placer(DRIVE_IN_META, 3, 3), spill = picture(`drivein/spill/${light}`, f, 3.4, 2.4, 0.4, (c) => {
    c.translate(0.2, 0.2);
    soft(c, X(178), Y(74), 1.25, 0.62, tint, 0.5); soft(c, X(178), Y(150), 1.25, 0.75, tint, 0.75);
  });
  if (spill) mix(f.ctx, on, 'color-dodge', () => { f.ctx.drawImage(spill, f.L - 0.2 * f.tile, f.T - 0.2 * f.tile, 3.4 * f.tile, 2.4 * f.tile); });
  mix(f.ctx, on, 'source-over', () => { drawFilm(f.ctx, f.L, f.T, f.tile); });
}

/** The opening's and the closing's fireworks, over the dark. */
function fireworks(f: VenueFrame, _l: Lights, a: number): void { mix(f.ctx, a, 'source-over', () => { drawFireworksAgain(f.ctx); }); }

function villageFire(f: VenueFrame, l: Lights, a: number): void {
  if (l.key === 'village/games') mix(f.ctx, a, 'source-over', () => { drawVillageFire(f.ctx, f.L, f.T, f.tile, f.now, f.speed); });
}

// ── The pictures ────────────────────────────────────────────────────────────

const SIZES = [24, 48, 80, 112], FLOOD_TILE = 20;
/** Room round the plot for light that falls beyond it, in tiles. */
const RIM = 0.7;
const pictures = new Map<string, { canvas: HTMLCanvasElement; size: number }>();
export function freeVenueGlows(): void { for (const p of pictures.values()) p.canvas.width = p.canvas.height = 0; pictures.clear(); levels.clear(); }

/** Picture `name`, `w` × `h` tiles, `scale` of the size on screen. One is made a frame; till its turn comes the last size is stretched. */
function picture(name: string, f: VenueFrame, w: number, h: number, scale: number, paint: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
  const size = scale < 1 ? FLOOD_TILE : SIZES.find((q) => q >= f.px * 0.8) ?? SIZES[SIZES.length - 1]!, had = pictures.get(name);
  if (had && (had.size === size || !f.may)) return had.canvas;
  if (!f.may) return null;
  f.may = false;
  const canvas = had?.canvas ?? document.createElement('canvas');
  canvas.width = Math.ceil(w * size); canvas.height = Math.ceil(h * size);
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.setTransform(size, 0, 0, size, 0, 0);
  paint(c);
  pictures.set(name, { canvas, size });
  return canvas;
}

const css = (t: RGB, a: number): string => `rgba(${t.map((v) => Math.round(v * 255)).join(',')},${a})`;
/** A soft pool of light, added to those already there. */
function soft(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, tint: RGB, a: number): void {
  c.save(); c.translate(x, y); c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, v] of [[0, 1], [0.35, 0.9], [0.6, 0.55], [0.82, 0.16], [1, 0]] as const) g.addColorStop(at, css(tint, v * a));
  c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
}
function paintFloods(c: CanvasRenderingContext2D, l: Lights): void {
  // Each covers what is under it by its share, so where many meet it is as bright as the brightest, never burnt out.
  for (const q of l.floods) {
    if (q.soft) { soft(c, ...q.soft, q.tint, q.a); continue; }
    c.fillStyle = css(q.tint, q.a); c.beginPath(); for (let i = 0; i < q.poly!.length; i += 2) c.lineTo(q.poly![i]!, q.poly![i + 1]!); c.fill();
  }
}
/** `px`: screen px a tile, below which a bulb is made a little larger so that it stays there. */
function paintLamps(c: CanvasRenderingContext2D, l: Lights, px: number): void {
  c.lineCap = c.lineJoin = 'round';
  for (const [x, y, w, h, col] of l.panes) { c.globalAlpha = 0.16; c.fillStyle = col; c.fillRect(x - 0.03, y - 0.03, w + 0.06, h + 0.06); c.globalAlpha = 0.95; c.fillRect(x, y, w, h); }
  const stroke = (t: Tube, col: string, w: number, a: number): void => { c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let i = 0; i < t.pts.length; i += 2) c.lineTo(t.pts[i]!, t.pts[i + 1]!); c.stroke(); };
  for (const [wide, a] of [[0.13, 0.05], [0.085, 0.08], [0.045, 0.16]] as const) for (const t of l.tubes) stroke(t, t.col, t.w + wide * Math.min(1, t.w / 0.018), a);
  for (const t of l.tubes) { const w = Math.max(t.w, 0.9 / px); stroke(t, t.col, w, 1); stroke(t, '#ffffff', w * 0.4, 0.55); }
  const disc = (b: Bulb, r: number, col: string, a: number): void => { c.globalAlpha = a; c.fillStyle = col; c.beginPath(); c.arc(b.x, b.y, r * (b.r ?? 1), 0, 7); c.fill(); };
  const core = Math.max(0.019, 0.55 / px);
  for (const b of l.bulbs) for (const [r, a] of [[0.085, 0.07], [0.058, 0.12], [0.036, 0.25]] as const) disc(b, r, b.col, a);
  for (const b of l.bulbs) { disc(b, core, b.col, 1); disc(b, core * 0.55, '#fffbe8', 1); }
  c.globalAlpha = 1;
}

// ── Drawing ─────────────────────────────────────────────────────────────────

const FADE = 1200, UNSEEN = 1500;
/** Per venue: the lights last on, how far up they are, and when that was. */
const levels = new Map<number, { on: Lights; level: number; at: number }>();

function drawVenue(kind: number, f: VenueFrame): void {
  const v = VENUES[kind]!, now = v.look(f.world, f.anchor);
  let s = levels.get(f.anchor);
  if (!s) { if (!now) return; levels.set(f.anchor, s = { on: now, level: 1, at: f.now }); }
  const gone = f.now - s.at, step = gone > UNSEEN || gone < 0 ? 1 : gone / FADE;
  s.at = f.now;
  if (now) s.on = now;
  s.level = now ? Math.min(1, s.level + step) : Math.max(0, s.level - step);
  if (s.level <= 0) return;
  if (s.level < 1) noteMotion(MOTION_FPS);
  const l = s.on, a = s.level * f.dark, w = v.w + 2 * RIM, h = v.d + 2 * RIM, x = f.L - RIM * f.tile, y = f.T - RIM * f.tile;
  const flood = picture(`${l.key}/flood`, f, w, h, 0.4, (c) => { c.translate(RIM, RIM); paintFloods(c, l); });
  if (flood) mix(f.ctx, a, 'color-dodge', () => { f.ctx.drawImage(flood, x, y, w * f.tile, h * f.tile); });
  const lamps = l.bulbs.length + l.tubes.length + l.panes.length > 0 ? picture(l.key, f, w, h, 1, (c) => { c.translate(RIM, RIM); paintLamps(c, l, f.px); }) : null;
  if (lamps) mix(f.ctx, a, 'source-over', () => { f.ctx.drawImage(lamps, x, y, w * f.tile, h * f.tile); });
  v.live?.(f, l, a);
}

const glows = new Map<number, ShopGlow>();
/** The lights of a venue of `kind`, or null: any other building. */
export function venueGlow(kind: number): ShopGlow | null {
  const v = VENUES[kind];
  if (!v) return null;
  let g = glows.get(kind);
  if (!g) glows.set(kind, g = { key: `venue/${kind}`, feel: 'hipster', w: v.w, from: 5, lit: null, v: 0, tubes: [], bulbs: [], truck: null, pools: [], up: RIM, down: v.d + RIM, side: RIM, live: (f) => drawVenue(kind, f) });
  return g;
}
