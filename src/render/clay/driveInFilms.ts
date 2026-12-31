// The drive-in's films: four, one a showing in turn, each a title card and four short scenes, drawn in code. All our own,
// wordless, and fit for the whole family: a haunted house, a slapstick comedy, a car chase and a trip to space.
//
// The screen is some 60 to 200 px wide on the map, so a scene is a few big shapes. Ten pictures a second, each drawn
// once on a small canvas and laid on the screen from there (by night twice: under the shade, and shining over it).

type Ctx = CanvasRenderingContext2D;
/** The screen in the films' own units. */
export const FILM_W = 160, FILM_H = 38;
/** Seconds of one film, its title and each scene. A showing (FILM_REEL) runs it twice. */
const TITLE = 3.2, SCENE = 4.2, ONCE = TITLE + 4 * SCENE;
export const FILM_REEL = 2 * ONCE, FILM_FPS = 10;
/** The colour a scene throws on the cars in front, as clay/venueGlow.ts lays it. */
export type FilmLight = 'moon' | 'green' | 'violet' | 'gold' | 'rose' | 'fire';
/** `t`: 0 to 1 through the scene; `s`: seconds. */
interface Scene { light: FilmLight; draw: (c: Ctx, t: number, s: number) => void }

// ── Shapes ──────────────────────────────────────────────────────────────────

const box = (c: Ctx, x: number, y: number, w: number, h: number, col: string): void => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const disc = (c: Ctx, x: number, y: number, r: number, col: string, ry = r): void => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, 7); c.fill(); };
const poly = (c: Ctx, col: string, ...p: number[]): void => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.closePath(); c.fill(); };
const line = (c: Ctx, col: string, w: number, ...p: number[]): void => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.stroke(); };
const sky = (c: Ctx, ...cols: string[]): void => { const g = c.createLinearGradient(0, 0, 0, FILM_H); cols.forEach((q, i) => g.addColorStop(i / (cols.length - 1), q)); c.fillStyle = g; c.fillRect(0, 0, FILM_W, FILM_H); };
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** 0 before `a`, 1 after `b`, smooth between. */
const ease = (t: number, a: number, b: number): number => { const f = clamp((t - a) / (b - a)); return f * f * (3 - 2 * f); };
const at = (c: Ctx, x: number, y: number, turn: number, size: number, draw: () => void): void => { c.save(); c.translate(x, y); c.rotate(turn); c.scale(size, size); draw(); c.restore(); };
const STARS = [[8, 6], [21, 15], [34, 4], [47, 11], [63, 5], [78, 14], [92, 4], [104, 10], [119, 3], [131, 13], [146, 6], [155, 17], [14, 24], [56, 21], [98, 22], [140, 25]] as const;
const stars = (c: Ctx, drift = 0): void => { for (const [x, y] of STARS) box(c, (((x - drift) % FILM_W) + FILM_W) % FILM_W, y, 1.2, 1.2, '#fff8dc'); };
const star = (c: Ctx, x: number, y: number, r: number, col: string, points = 5, inner = 0.45, turn = 0): void => {
  const p: number[] = [];
  for (let k = 0; k < points * 2; k++) { const a = turn - Math.PI / 2 + k * Math.PI / points, q = k % 2 ? r * inner : r; p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  poly(c, col, ...p);
};

const SKIN = '#f0c49a';
/** Someone standing on (0, 0), 20 tall. `step`: legs, −1 to 1; `arms`: 0 down, 1 up. */
function figure(c: Ctx, shirt: string, legs: string, step: number, arms: number, hat?: string): void {
  line(c, legs, 3, 0, -8, step * 4, 0); line(c, legs, 3, 0, -8, -step * 4, 0);
  for (const s of [-1, 1]) line(c, shirt, 2.4, s * 2, -13.5, s * 6, -13.5 + (1 - 2 * arms) * 5);
  box(c, -3, -15, 6, 8, shirt); disc(c, 0, -18, 3.4, SKIN);
  if (hat) { box(c, -4.6, -20.6, 9.2, 1.5, hat); box(c, -2.8, -24, 5.6, 4, hat); }
}
/** A car heading right, its wheels on y = 0, 26 long. */
function sideCar(c: Ctx, col: string, s: number): void {
  poly(c, col, -13, -3, -13, -8, -7, -9, -4, -13, 5, -13, 8.5, -8.5, 13, -7.5, 13, -3);
  poly(c, '#bfe6f2', -5, -9, -3, -12, 0, -12, 0, -9); poly(c, '#bfe6f2', 1.2, -9, 1.2, -12, 4.5, -12, 7, -9);
  box(c, 11.6, -7, 1.6, 1.8, '#fff3b0');
  for (const x of [-7.5, 7.5]) { disc(c, x, -2.8, 3, '#1b1b22'); at(c, x, -2.8, s * 14, 1, () => { box(c, -1.8, -0.5, 3.6, 1, '#cfd3d8'); }); }
}
function ghost(c: Ctx, s: number, boo: number): void {
  c.fillStyle = '#f4f6ff'; c.beginPath(); c.arc(0, -9, 7, Math.PI, 0);
  for (let k = 0; k <= 6; k++) c.lineTo(7 - k * 14 / 6, 4 + (k % 2 ? -2.4 : 0) + Math.sin(s * 5 + k) * 0.8);
  c.closePath(); c.fill();
  for (const x of [-2.6, 2.6]) disc(c, x, -9.5, 1.2 + boo * 0.5, '#23233c', 1.8 + boo * 0.5);
  disc(c, 0, -4.6, 1.1 + boo * 1.4, '#23233c', 1 + boo * 2.2);
  for (const x of [-1, 1]) line(c, '#f4f6ff', 3, x * 6, -5, x * 10, -8 - boo * 4);
}
function bat(c: Ctx, x: number, y: number, s: number): void { const f = Math.sin(s * 11) * 2.4; poly(c, '#15122a', x - 7, y - f, x - 3, y - 0.6, x, y - 2, x + 3, y - 0.6, x + 7, y - f, x + 3, y + 1.8, x, y + 1, x - 3, y + 1.8); }
/** Pointing up, its middle at (0, 0), 22 tall. */
function rocket(c: Ctx, s: number, fire: number): void {
  if (fire > 0) { const f = fire * (9 + Math.sin(s * 21) * 1.6); poly(c, '#f2792e', -3, 7, 3, 7, 0, 8 + f); poly(c, '#ffe08a', -1.6, 7, 1.6, 7, 0, 7 + f * 0.6); }
  poly(c, '#d8483e', -3.6, 1, -7.5, 9, -3.6, 7.5); poly(c, '#d8483e', 3.6, 1, 7.5, 9, 3.6, 7.5);
  box(c, -3.8, -6, 7.6, 13.6, '#f3efe4'); poly(c, '#d8483e', -3.8, -6, 0, -13, 3.8, -6);
  disc(c, 0, -1.6, 2.1, '#4f8fc0');
}
function saucer(c: Ctx, s: number): void {
  disc(c, 0, -3, 6, '#a9ecd8', 5.4); disc(c, 0, -3.4, 2, '#4f9a5a', 2.6);
  disc(c, 0, 0, 14, '#b9bfd0', 3.8); disc(c, 0, 1.2, 9, '#7d84a0', 2);
  for (let k = -2; k <= 2; k++) disc(c, k * 5, 0.3, 1.1, (k + Math.floor(s * 2)) % 2 ? '#ffd24a' : '#ff7ab8');
}
function ringed(c: Ctx, x: number, y: number, r: number): void {
  const ring = (a: number, b: number): void => { c.strokeStyle = '#f6cf8a'; c.lineWidth = r * 0.2; c.beginPath(); c.ellipse(x, y, r * 1.75, r * 0.45, -0.25, a, b); c.stroke(); };
  ring(Math.PI, 2 * Math.PI); disc(c, x, y, r, '#e58a5a'); c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); box(c, x - r, y - r * 0.35, 2 * r, r * 0.3, '#f3b07a'); box(c, x - r, y + r * 0.3, 2 * r, r * 0.25, '#c76a48'); c.restore(); ring(0, Math.PI);
}
function pie(c: Ctx, x: number, y: number, turn: number): void { at(c, x, y, turn, 1, () => { poly(c, '#c98a4a', -5, 0, 5, 0, 3.6, 3, -3.6, 3); disc(c, 0, -0.5, 4.6, '#fff6e2', 2.6); disc(c, 0, -3, 1.2, '#d8343e'); }); }
const splat = (c: Ctx, x: number, y: number, r: number): void => { star(c, x, y, r, '#fff6e2', 9, 0.68); };
/** A face `r` across its half, for the close-ups. */
function face(c: Ctx, x: number, y: number, r: number, laugh: number): void {
  disc(c, x, y, r, '#ffd24a');
  for (const s of [-1, 1]) line(c, '#3a2a1a', r * 0.13, x + s * r * 0.62, y - r * 0.12, x + s * r * 0.4, y - r * 0.38, x + s * r * 0.18, y - r * 0.12);
  c.fillStyle = '#7a2418'; c.beginPath(); c.arc(x, y + r * 0.12, r * (0.5 + 0.08 * laugh), 0, Math.PI); c.fill(); disc(c, x, y + r * 0.46, r * 0.24, '#ff8a7a', r * 0.12);
}

// ── The films ───────────────────────────────────────────────────────────────

function haunted(c: Ctx, x: number, y: number, lit: string): void {
  const w = '#1d1733'; box(c, x - 15, y - 15, 30, 15, w); box(c, x - 20, y - 21, 9, 21, w); box(c, x + 8, y - 18, 8, 18, w);
  poly(c, w, x - 22, y - 20, x - 15.5, y - 31, x - 9, y - 20); poly(c, w, x - 12, y - 14, x, y - 24, x + 12, y - 14); poly(c, w, x + 6, y - 17, x + 12, y - 26, x + 18, y - 17);
  for (const [a, b] of [[-17.5, -16], [-6, -11], [3, -11], [10.5, -13]] as const) box(c, x + a, y + b, 3.4, 4.6, lit);
  poly(c, '#0d0a1c', x - 2.4, y, x - 2.4, y - 5, x, y - 7, x + 2.4, y - 5, x + 2.4, y);
}
function tombs(c: Ctx, list: readonly number[], y: number): void { for (const x of list) { box(c, x - 5, y - 8, 10, 10, '#8b90a8'); disc(c, x, y - 8, 5, '#8b90a8'); box(c, x - 0.8, y - 10, 1.6, 7, '#5b6078'); box(c, x - 2.8, y - 8, 5.6, 1.6, '#5b6078'); } }

const HORROR: Scene[] = [
  { light: 'violet', draw: (c, _t, s) => {   // the title: a grinning pumpkin between two bats
    sky(c, '#241640', '#4a2468'); disc(c, 80, 21, 17, '#e8772a', 14); disc(c, 80, 21, 8, '#f28d3a', 14); box(c, 78, 3, 4, 6, '#4f7a3a');
    const g = '#ffe27a'; poly(c, g, 68, 19, 72, 12, 76, 19); poly(c, g, 84, 19, 88, 12, 92, 19); poly(c, g, 66, 23, 72, 26, 76, 24, 80, 27, 84, 24, 88, 26, 94, 23, 88, 31, 80, 32, 72, 31);
    at(c, 34, 17, 0, 1.7, () => bat(c, 0, 0, s)); at(c, 126, 17, 0, 1.7, () => bat(c, 0, 0, s + 0.2));
  } },
  { light: 'moon', draw: (c, t, s) => {   // the house on the hill; one flash of lightning
    sky(c, '#1b2350', '#4a4a88'); disc(c, 122, 13, 9, '#f6efc8');
    const flash = ease(t, 0.42, 0.47) * (1 - ease(t, 0.5, 0.66));
    if (flash > 0) { c.globalAlpha = flash * 0.7; box(c, 0, 0, FILM_W, FILM_H, '#cdd6ff'); c.globalAlpha = 1; line(c, `rgba(255,250,200,${flash})`, 1.8, 40, 0, 34, 10, 41, 13, 33, 27); }
    disc(c, 80, 52, 62, '#120f26', 23); haunted(c, 78, 31, '#ffcf5a'); for (let k = 0; k < 3; k++) bat(c, 150 - t * 75 - k * 13, 9 + k * 5 + Math.sin(s * 2 + k) * 2, s + k);
  } },
  { light: 'violet', draw: (c, t, s) => {   // down the hall: somebody runs, the ghost after them
    sky(c, '#3a2350', '#5a3468'); box(c, 0, 31, FILM_W, 7, '#6a3a34');
    for (let k = 0; k < 5; k++) { const x = 16 + k * 34; box(c, x - 5, 7, 10, 13, '#8a6a3a'); box(c, x - 3.6, 8.5, 7.2, 10, '#2c1c3c'); disc(c, x + 17, 11, 4, 'rgba(255,200,90,0.35)'); disc(c, x + 17, 11, 1.5, '#ffd877'); }
    const x = -8 + t * 150; at(c, x + 34, 33, 0.12, 1.15, () => figure(c, '#e2583e', '#2c3c6a', Math.sin(s * 13), 1)); at(c, x, 24 + Math.sin(s * 4) * 2, 0.1, 1.35, () => ghost(c, s, 0.3));
  } },
  { light: 'green', draw: (c, t, s) => {   // the graveyard: a hand comes up, and waves
    sky(c, '#16323a', '#3a7a62'); disc(c, 26, 11, 8, '#e4f2c8'); tombs(c, [48, 118, 143], 31);
    const up = ease(t, 0.18, 0.5), w = Math.sin(s * 7) * 0.28 * ease(t, 0.55, 0.65);
    at(c, 82, 34 + (1 - up) * 24, w, 1, () => { box(c, -3.4, -14, 6.8, 22, '#8fc46a'); box(c, -5.5, -21, 11, 9, '#8fc46a'); for (let k = 0; k < 4; k++) line(c, '#8fc46a', 2.3, -4.2 + k * 2.8, -20, -5.6 + k * 3.7, -27); line(c, '#8fc46a', 2.6, 5, -16, 9.5, -20); box(c, -4.2, -3, 8.4, 6, '#5a4a7a'); });
    disc(c, 82, 39, 19, '#2c2a22', 6); box(c, 0, 34, FILM_W, 4, '#1c3a2a'); c.globalAlpha = 0.28; for (let k = 0; k < 5; k++) disc(c, ((k * 40 + s * 5) % 200) - 20, 33, 24, '#c8f0d0', 3); c.globalAlpha = 1;
  } },
  { light: 'moon', draw: (c, t, s) => {   // the ghost, close: boo! Then it giggles
    sky(c, '#181c44', '#343a7c'); const boo = ease(t, 0.25, 0.35) * (1 - ease(t, 0.62, 0.72)), z = 1.3 + ease(t, 0, 0.35) * 1.1;
    at(c, 80 + Math.sin(s * 2) * 3, 32 + z, 0, z, () => { ghost(c, s, boo); if (t > 0.68) { disc(c, 0, -4.6, 3, '#f4f6ff', 2.4); c.fillStyle = '#23233c'; c.beginPath(); c.arc(0, -6, 2.6, 0, Math.PI); c.fill(); for (const x of [-4.6, 4.6]) disc(c, x, -6.6, 1.2, '#ffb0c0', 0.8); } });
    for (const x of [22, 138]) bat(c, x, 12 + Math.sin(s * 2 + x) * 3, s + x);
  } },
];

const banana = (c: Ctx, x: number, y: number): void => { for (const a of [-0.9, 0, 0.9]) at(c, x, y, a, 1, () => { poly(c, '#ffd93a', -1.4, 0, 0, -6, 1.4, 0); }); line(c, '#ffd93a', 2, x - 5, y, x, y - 3, x + 5, y); };
const street = (c: Ctx): void => { sky(c, '#8ad4ee', '#d4f0ee'); for (let k = 0; k < 6; k++) { box(c, k * 29 - 4, 6 + (k * 7) % 9, 24, 30, ['#f2a66a', '#e8c25a', '#7ac0a8', '#ef8f8f'][k % 4]!); for (let q = 0; q < 2; q++) box(c, k * 29 + 1 + q * 9, 14 + (k * 7) % 9, 4.5, 6, '#fff4cc'); } box(c, 0, 31, FILM_W, 7, '#b8b2a8'); };
const COMEDY: Scene[] = [
  { light: 'gold', draw: (c, _t, s) => {   // the title: a laughing face among spotlights
    sky(c, '#f05a7a', '#f58a5a'); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2 + s * 0.25; poly(c, '#f7a26a', 80, 19, 80 + Math.cos(a) * 110, 19 + Math.sin(a) * 110, 80 + Math.cos(a + 0.34) * 110, 19 + Math.sin(a + 0.34) * 110); }
    at(c, 80, 19 + Math.abs(Math.sin(s * 6)) * -1.5, Math.sin(s * 3) * 0.12, 1, () => face(c, 0, 0, 16, Math.sin(s * 12))); for (const x of [30, 130]) star(c, x, 19, 9, '#fff2a8', 5, 0.45, Math.sin(s * 2) * 0.3);
  } },
  { light: 'gold', draw: (c, t, s) => {   // the banana skin
    street(c); const slip = ease(t, 0.5, 0.62), down = ease(t, 0.66, 0.78), x = 12 + Math.min(t, 0.52) * 140 + slip * 14;
    if (t < 0.5) banana(c, 86, 35); else banana(c, 86 + slip * 26, 35 - Math.sin(slip * Math.PI) * 16);
    at(c, x, 35 - Math.sin(slip * Math.PI) * 5 - down * 3, -slip * 1.55, 1.25, () => figure(c, '#4a7ad0', '#3a3a4a', t < 0.5 ? Math.sin(s * 10) : 0.8, slip, '#2a2a34'));
    if (down > 0.9) for (let k = 0; k < 3; k++) { const a = s * 4 + k * 2.1; star(c, x - 26 + Math.cos(a) * 8, 18 + Math.sin(a) * 3, 3, '#ffe23a'); }
  } },
  { light: 'rose', draw: (c, t, s) => {   // the pie in the face
    sky(c, '#f7c6d4', '#f2a0b8'); const hit = t > 0.4, slide = ease(t, 0.5, 1) * 5;
    at(c, 112, 38, hit ? 0.1 * (1 - ease(t, 0.42, 0.55)) : 0, 1, () => { box(c, -15, -8, 30, 10, '#3f6fbf'); poly(c, '#d8343e', -7, -9, 0, -5.5, 7, -9, 7, -3, 0, -5.5, -7, -3); disc(c, 0, -20, 12, SKIN); for (const x of [-4.5, 4.5]) disc(c, x, -22, hit ? 0 : 1.6, '#2a2a34'); if (!hit) disc(c, 0, -14.5, 2.4, '#7a2418', 2); box(c, -12, -33, 24, 4, '#6a4a2a'); });
    if (!hit) pie(c, 10 + t / 0.4 * 92, 18 - Math.sin(t / 0.4 * Math.PI) * 9, t * 14);
    else { splat(c, 112, 19 + slide * 0.4, 13.5); disc(c, 106, 28 + slide, 3, '#fff6e2', 4); disc(c, 117, 27 + slide * 1.3, 2.4, '#fff6e2', 4); if (t > 0.6) for (const x of [107.5, 116.5]) { disc(c, x, 17, 3, SKIN); disc(c, x, 17, 1.5, '#2a2a34', Math.sin(s * 5) > 0.75 ? 0.3 : 1.7); } }
    at(c, 14, 38, 0, 1.5, () => figure(c, '#5aa35a', '#4a3a2a', 0.5, t < 0.12 ? 0.3 : 0.8));
  } },
  { light: 'gold', draw: (c, t, s) => {   // the dog and the cook's sausages
    street(c); const x = -30 + t * 175, hop = Math.abs(Math.sin(s * 9)) * 2.5, D = '#9a6238';
    line(c, '#8a3a2a', 0.9, x + 4, 24, x - 26, 28); for (let k = 0; k < 5; k++) at(c, x - 1 - k * 6, 25 - hop * 0.5 + Math.sin(s * 9 + k) * 1.4, 0.3 * Math.sin(s * 9 + k), 1, () => disc(c, 0, 0, 3.2, '#d8583e', 1.7));
    disc(c, x + 16, 26 - hop, 8, D, 4.4); disc(c, x + 25, 21 - hop, 4.2, D); box(c, x + 26, 20.5 - hop, 6, 3.4, D); disc(c, x + 32, 21 - hop, 1.2, '#2a1a12'); poly(c, '#6a3e20', x + 21, 18 - hop, x + 24, 17 - hop, x + 21.5, 25 - hop); disc(c, x + 26, 19.5 - hop, 0.8, '#1a1210'); line(c, D, 2, x + 9, 24 - hop, x + 4, 17 - hop + Math.sin(s * 14) * 2);
    for (const [a, p] of [[11, 0], [20, 2]] as const) for (const q of [0, Math.PI]) line(c, D, 2.2, x + a, 29 - hop, x + a + Math.sin(s * 13 + p + q) * 4.5, 35);
    at(c, x - 44, 35, 0.12, 1.25, () => { figure(c, '#ffffff', '#6a7a9a', Math.sin(s * 12), 1); box(c, -3.4, -26, 6.8, 5, '#ffffff'); disc(c, 0, -26, 4.6, '#ffffff', 2.6); });
  } },
  { light: 'rose', draw: (c, t, s) => {   // and now everybody throws pies
    sky(c, '#ffe6a8', '#f7b06a'); box(c, 0, 33, FILM_W, 5, '#b8683e');
    [[14, '#d8483e'], [38, '#5aa35a'], [122, '#3f78c4'], [146, '#8e5aa8']].forEach(([x, col], k) => { at(c, x as number, 36, 0, 1.35, () => figure(c, col as string, '#3a3a4a', 0.5, 0.5 + 0.5 * Math.sin(s * 6 + k * 1.7))); if (t > 0.2 + k * 0.17) splat(c, x as number, 12, 6); });
    for (let k = 0; k < 4; k++) { const f = (s * 0.62 + k * 0.27) % 1, r = k % 2 === 0; pie(c, r ? 24 + f * 112 : 136 - f * 112, 24 - Math.sin(f * Math.PI) * (13 + k * 2), (r ? 1 : -1) * s * 7); }
  } },
];

/** The road at speed: a skyline that slides, and the lane marks. */
const highway = (c: Ctx, s: number): void => {
  sky(c, '#5a2a6a', '#f07a4a', '#ffc45a'); disc(c, 118, 21, 9, '#fff0a0');
  for (let k = 0; k < 12; k++) { const x = ((k * 17 - s * 16) % 204 + 204) % 204 - 22; box(c, x, 12 + (k * 5) % 11, 13, 20, '#4a2a5a'); box(c, x + 3, 16 + (k * 5) % 11, 2, 2, '#ffd877'); box(c, x + 8, 21 + (k * 5) % 11, 2, 2, '#ffd877'); }
  box(c, 0, 29, FILM_W, 9, '#3a3444'); for (let k = 0; k < 7; k++) box(c, ((k * 28 - s * 95) % 196 + 196) % 196 - 20, 36, 13, 1.2, '#f2e6c0');
};
const blast = (c: Ctx, x: number, y: number, r: number, s: number): void => { star(c, x, y, r * 1.25, '#d8402a', 11, 0.7, s * 0.4); star(c, x, y, r, '#f58a2a', 10, 0.68, -s * 0.5); star(c, x, y, r * 0.65, '#ffd95a', 9, 0.66, s * 0.6); disc(c, x, y, r * 0.3, '#fffbe0'); };
const ACTION: Scene[] = [
  { light: 'fire', draw: (c, t, s) => {   // the title: a car bursts out of a star
    sky(c, '#2a1a3a', '#7a2a2a'); const z = ease(t, 0, 0.3); blast(c, 80, 19, 8 + 20 * z, s * 0.6); at(c, 80, 28, -0.12, 1.6 * z, () => sideCar(c, '#d8243a', s));
  } },
  { light: 'gold', draw: (c, t, s) => {   // the chase
    highway(c, s); const x = 88 + Math.sin(t * 5) * 14;
    at(c, x + 20, 36, 0, 1.15, () => sideCar(c, '#e2283a', s)); for (const [d, k] of [[-22, 0], [-56, 1]] as const) at(c, x + d + Math.sin(s * 3 + k) * 3, 36 - k, 0, 1.1, () => sideCar(c, '#23232e', s));
    for (let k = 0; k < 4; k++) line(c, 'rgba(255,240,210,0.6)', 0.8, x + 2 - k * 4, 20 + k * 4, x - 14 - k * 5, 20 + k * 4);
  } },
  { light: 'moon', draw: (c, t, s) => {   // the jump over the open bridge
    sky(c, '#4a9ad8', '#c4ecf4'); disc(c, 30, 8, 9, '#ffffff', 3); disc(c, 128, 11, 11, '#ffffff', 3); box(c, 0, 33, FILM_W, 5, '#2a6aa8');
    poly(c, '#8a5a48', 0, 38, 0, 27, 34, 27, 58, 19, 58, 23, 40, 38); poly(c, '#8a5a48', 160, 38, 160, 27, 126, 27, 102, 19, 102, 23, 120, 38);
    const f = clamp((t - 0.04) / 0.86), x = -12 + f * 184, on = (q: number): number => (q < 34 ? 27 : q < 58 ? 27 - (q - 34) / 3 : q < 102 ? 19 - Math.sin((q - 58) / 44 * Math.PI) * 6 : q < 126 ? 19 + (q - 102) / 3 : 27), a = Math.atan2(on(x + 4) - on(x - 4), 8);
    at(c, x, on(x), a, 0.95, () => sideCar(c, '#e2283a', s)); if (x > 60 && x < 104) for (let k = 1; k < 4; k++) line(c, '#ffffff', 0.9, x - 14, on(x) - k * 3, x - 22 - k * 2, on(x) - k * 3 + 1);
  } },
  { light: 'fire', draw: (c, t, s) => {   // they walk away from it, and never look round
    sky(c, '#3a1a2a', '#b8482a'); box(c, 0, 32, FILM_W, 6, '#2a1a22'); const r = 5 + 19 * ease(t, 0.08, 0.45); if (t > 0.08) { blast(c, 80, 25, r, s * 0.4); for (let k = 0; k < 6; k++) disc(c, 80 + Math.cos(k * 1.05) * r * 1.9, 20 + Math.sin(k * 1.05) * r * 0.9, 2, '#ffb23a'); }
    const z = 1 + t * 0.45; for (const [x, col] of [[62, '#1c1c26'], [98, '#23202e']] as const) at(c, x + (x - 80) * t * 0.4, 38, 0, z, () => { figure(c, col, '#14141c', Math.sin(s * 6 + x) * 0.6, 0.1); box(c, -3, -19.2, 6, 1.7, '#0a0a10'); });
  } },
  { light: 'gold', draw: (c, t, s) => {   // away over the sea, hanging from a ladder
    sky(c, '#e2584a', '#ffb84a', '#ffe08a'); disc(c, 40, 29, 11, '#fff2b0'); box(c, 0, 30, FILM_W, 8, '#3a4a8a'); for (let k = 0; k < 4; k++) box(c, 32 + k * 3, 31 + k * 1.8, 16 - k * 3, 0.9, '#ffdf8a');
    const x = 30 + t * 96, y = 13 - t * 4, w = Math.sin(s * 3) * 0.18; at(c, x, y, 0.08, 1, () => { disc(c, 0, 0, 9, '#2a2a3a', 5); line(c, '#2a2a3a', 2.4, -7, -1, -23, -3); poly(c, '#2a2a3a', -25, -8, -21, -8, -22, 0); disc(c, 4.5, -0.6, 3.4, '#a8dcee', 2.8); box(c, -0.7, -8, 1.4, 4, '#2a2a3a'); const b = 17 * Math.cos(s * 17); line(c, '#1a1a24', 1.2, -b, -8, b, -8); });
    at(c, x, y + 4, w, 1, () => { for (const q of [-1.6, 1.6]) line(c, '#5a3a2a', 0.7, q, 0, q, 11); for (let k = 0; k < 4; k++) line(c, '#5a3a2a', 0.7, -1.6, 2 + k * 3, 1.6, 2 + k * 3); at(c, 0, 24, 0, 0.72, () => figure(c, '#e2283a', '#23232e', 0.5 * Math.sin(s * 4), 1)); });
  } },
];

const cow = (c: Ctx): void => { box(c, -7, -5, 14, 8, '#ffffff'); disc(c, -3, -2, 2.6, '#33303a', 2); disc(c, 4, 0, 2, '#33303a'); box(c, 6.5, -8, 6, 5.4, '#ffffff'); box(c, 10.5, -5.4, 3, 3, '#f2a8b0'); for (const x of [-6, -3, 3, 6]) box(c, x - 0.8, 3, 1.7, 5, '#ffffff'); line(c, '#ffffff', 1, -7, -4, -10, 0); disc(c, 9.5, -6.5, 0.8, '#1a1a22'); };
const SCIFI: Scene[] = [
  { light: 'moon', draw: (c, t, s) => {   // the title: a planet with a ring, and a rocket round it
    sky(c, '#141a44', '#3a2a6a'); stars(c, s * 2); ringed(c, 80, 19, 13); const a = -2.4 + t * 3.4; at(c, 80 + Math.cos(a) * 46, 19 + Math.sin(a) * 10, a + Math.PI, 0.8, () => rocket(c, s, 1));
  } },
  { light: 'fire', draw: (c, t, s) => {   // lift-off
    sky(c, '#27346a', '#6a5a9a'); stars(c); disc(c, 128, 11, 7, '#f4e6b8'); poly(c, '#7c4f8c', 0, 38, 0, 33, 34, 23, 70, 38); poly(c, '#5f3d74', 60, 38, 112, 26, 160, 34, 160, 38);
    const up = ease(t, 0.25, 1) * 46, on = ease(t, 0.12, 0.25); box(c, 66, 35, 28, 3, '#8a8f9a'); if (up < 20) for (let k = 0; k < 7; k++) disc(c, 80 + (k - 3) * 6 * on, 35 + Math.sin(s * 6 + k), 5 * on, '#e8e2ee'); at(c, 80, 26 - up, 0, 1.05, () => rocket(c, s, on * 1.2));
  } },
  { light: 'moon', draw: (c, t, s) => {   // past the planets
    sky(c, '#0f1436', '#2a2460'); stars(c, s * 14); ringed(c, 128 - t * 50, 15, 10); disc(c, 40 - t * 26, 30, 8, '#5ab0a8'); disc(c, 37 - t * 26, 28, 2.4, '#8ad4c4'); at(c, 42 + t * 62, 22 + Math.sin(s * 2) * 2.5, Math.PI / 2 - 0.08, 1.15, () => rocket(c, s, 1));
  } },
  { light: 'green', draw: (c, t, s) => {   // the flying saucer borrows a cow
    sky(c, '#1a2a4a', '#3a5a7a'); stars(c); box(c, 0, 32, FILM_W, 6, '#3f7a44'); box(c, 122, 20, 18, 13, '#b8403a'); poly(c, '#7a2a2a', 119, 21, 131, 12, 143, 21); box(c, 128, 26, 6, 7, '#ffe2a0');
    const x = 70 - (1 - ease(t, 0, 0.2)) * 100 + ease(t, 0.85, 1) * 110, beam = ease(t, 0.22, 0.3) * (1 - ease(t, 0.78, 0.84)), up = ease(t, 0.32, 0.76);
    if (beam > 0) { c.globalAlpha = beam * 0.6; poly(c, '#b8ffd0', x - 5, 12, x + 5, 12, x + 17, 35, x - 17, 35); c.globalAlpha = 1; }
    if (up < 1) at(c, 70, 28 - up * 17, Math.sin(s * 3) * 0.25 * clamp(up * 5), 0.95 * (1 - up * 0.6), () => cow(c)); at(c, x, 9 + Math.sin(s * 3), Math.sin(s * 2) * 0.06, 1.1, () => saucer(c, s));
  } },
  { light: 'violet', draw: (c, _t, s) => {   // a new friend on a new world
    sky(c, '#5a2a7a', '#e87a9a'); disc(c, 28, 11, 7, '#ffe0b0'); disc(c, 46, 7, 3, '#b8e4e0'); disc(c, 80, 60, 110, '#7a4a9a', 30); at(c, 128, 23, 0, 1.15, () => rocket(c, s, 0));
    at(c, 96, 36, 0, 1.05, () => { figure(c, '#f3efe4', '#d8d4cc', 0.4, 0.5 + 0.4 * Math.sin(s * 6)); disc(c, 0, -18, 4.6, 'rgba(190,230,250,0.55)'); });
    const hop = Math.abs(Math.sin(s * 5)) * 2; at(c, 62, 36 - hop, 0, 1, () => { for (const q of [-1, 1]) { line(c, '#5ab85a', 2, q * 3, -4, q * 4, 0); line(c, '#5ab85a', 2, q * 5, -10, q * 10, -14 - Math.sin(s * 7) * 3); line(c, '#5ab85a', 1, q * 3, -19, q * 5, -25); disc(c, q * 5, -25, 1.5, '#ffd24a'); } disc(c, 0, -12, 7.5, '#6ace6a', 9); disc(c, 0, -14, 4, '#ffffff'); disc(c, 0.8, -14, 1.9, '#23233c'); line(c, '#2a6a3a', 1.1, -3, -7.5, 0, -6, 3, -7.5); });
  } },
];

export const FILMS: readonly (readonly Scene[])[] = [SCIFI, HORROR, COMEDY, ACTION];

/** What film `no` shows `sec` into its reel: the scene, how far through, and how dark (the reel fades in and out). */
function sceneAt(no: number, sec: number): { scene: Scene; t: number; s: number; black: number } {
  const film = FILMS[((no % FILMS.length) + FILMS.length) % FILMS.length]!, q = Math.max(0, Math.min(FILM_REEL - 0.001, sec)), u = q % ONCE, k = u < TITLE ? 0 : 1 + Math.floor((u - TITLE) / SCENE), from = k ? TITLE + (k - 1) * SCENE : 0, long = k ? SCENE : TITLE;
  return { scene: film[k]!, t: (u - from) / long, s: u - from, black: Math.max(1 - q / 0.5, 1 - (FILM_REEL - q) / 0.7, 0) };
}
export const filmLight = (no: number, sec: number): FilmLight => sceneAt(no, sec).scene.light;

let canvas: HTMLCanvasElement | null = null, shows = '';
/** Film `no` as it is `sec` into its reel, for a screen `wide` device px across. */
export function filmPicture(no: number, sec: number, wide: number): HTMLCanvasElement | null {
  const size = wide <= FILM_W * 0.6 ? 1 : wide <= FILM_W * 1.3 ? 2 : 4, frame = Math.floor(sec * FILM_FPS), key = `${no}/${frame}/${size}`;
  if (canvas && shows === key) return canvas;
  canvas ??= document.createElement('canvas');
  if (canvas.width !== FILM_W * size) { canvas.width = FILM_W * size; canvas.height = FILM_H * size; }
  const c = canvas.getContext('2d');
  if (!c) return null;
  const { scene, t, s, black } = sceneAt(no, frame / FILM_FPS);
  c.setTransform(size, 0, 0, size, 0, 0); c.globalAlpha = 1;
  scene.draw(c, t, s);
  if (black > 0) { c.globalAlpha = black; box(c, 0, 0, FILM_W, FILM_H, '#05060c'); c.globalAlpha = 1; }
  shows = key;
  return canvas;
}
