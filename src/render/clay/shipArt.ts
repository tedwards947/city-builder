// Ships drawn in code, to sit in the moving water: seen as everything on the map is, from the south and above, so tops
// and south faces show. A ship is made of boxes on a pointed hull, given along (bow +) and across the ship, in tiles.

import type { ShipState } from './ships';

type Ctx = CanvasRenderingContext2D;
/** Heights are drawn at this share of a ground length (docs/SCALE.md). */
const UP = 0.68;
const L = 2.3, B = 0.5, HULL = 0.2;
const BOXES = ['#c8523f', '#3d76b0', '#e0a83a', '#4f9068', '#e8e1d0', '#7d6a9c', '#d47a3c', '#2f5a74'];
const hash = (n: number): number => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const tone = (hex: string, k: number): string => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');

interface Block { a0: number; a1: number; b0: number; b1: number; z0: number; z1: number; colour: string; ribs?: number; windows?: boolean }

export function drawNewShip(ctx: Ctx, st: ShipState, x: number, y: number, T: number, t: number): void {
  const { hx, hy } = st, sail = st.work < 0, cargo = st.type === 'container';
  const at = (a: number, b: number): [number, number] => [x + (hx * a - hy * b) * T, y + (hy * a + hx * b) * T];
  const roll = Math.sin(t * 1.1 + st.x) * 0.012 * T;
  water(ctx, st, at, T, t, sail);
  ctx.save(); ctx.translate(0, roll);
  // The hull: its outline stacked up from the waterline, a red band at the foot.
  const outline = (z: number, grow = 0): void => {
    const h = B / 2 + grow, up = z * UP * T, p = (a: number, b: number): [number, number] => { const [X, Y] = at(a, b); return [X, Y - up]; };
    const bow = L / 2 + grow + z * 0.25, st0 = -L / 2 - grow;
    ctx.beginPath();
    ctx.moveTo(...p(st0 + 0.07, -h)); ctx.lineTo(...p(bow - 0.52, -h));
    ctx.quadraticCurveTo(...p(bow - 0.16, -h * 0.94), ...p(bow, 0)); ctx.quadraticCurveTo(...p(bow - 0.16, h * 0.94), ...p(bow - 0.52, h));
    ctx.lineTo(...p(st0 + 0.07, h)); ctx.quadraticCurveTo(...p(st0, h), ...p(st0, h - 0.08)); ctx.lineTo(...p(st0, -h + 0.08)); ctx.quadraticCurveTo(...p(st0, -h), ...p(st0 + 0.07, -h)); ctx.closePath();
  };
  ctx.fillStyle = 'rgba(8,28,48,0.35)'; ctx.save(); ctx.translate(T * 0.09, T * 0.07); outline(0); ctx.fill(); ctx.restore();
  const paint = cargo ? '#27465f' : '#3d6b57', steps = Math.max(4, Math.ceil(HULL * UP * T / 1.2));
  for (let k = 0; k <= steps; k++) { const f = k / steps; outline(HULL * f); ctx.fillStyle = f < 0.28 ? '#a8443a' : f < 0.36 ? '#e9e4d6' : paint; ctx.fill(); }
  outline(HULL); ctx.fillStyle = '#efe9da'; ctx.fill();
  outline(HULL, -0.03); ctx.fillStyle = cargo ? '#8d5a48' : '#a97c55'; ctx.fill();
  // What stands on deck.
  const blocks: Block[] = [], z = HULL;
  const add = (a0: number, a1: number, b0: number, b1: number, z0: number, z1: number, colour: string, more: Partial<Block> = {}): void => { blocks.push({ a0, a1, b0, b1, z0: z + z0, z1: z + z1, colour, ...more }); };
  if (cargo) {
    for (let bay = 0; bay < 4; bay++) for (let row = 0; row < 3; row++) {
      const a = -0.52 + bay * 0.325, b = -0.2 + row * 0.135, n = bay * 7 + row * 3 + 5, high = bay === 3 ? 1 : 1 + Math.floor(hash(n) * 2.6);
      for (let h = 0; h < high; h++) add(a, a + 0.295, b, b + 0.125, h * 0.125, h * 0.125 + 0.12, BOXES[Math.floor(hash(n * 5 + h) * BOXES.length)], { ribs: 6 });
    }
  } else {
    for (let k = 0; k < 3; k++) { const a = -0.5 + k * 0.44; add(a, a + 0.34, -0.16, 0.16, 0, 0.06, '#d9d2bf'); add(a + 0.02, a + 0.32, -0.14, 0.14, 0.06, 0.085, k === 1 ? '#7d9d86' : '#8fae97', { ribs: 4 }); }
    for (const a of [-0.11, 0.33]) add(a - 0.022, a + 0.022, -0.022, 0.022, 0, 0.42, '#e3b23c');
  }
  add(-1.04, -0.62, -0.2, 0.2, 0, 0.2, '#f4f0e6', { windows: true });
  add(-0.98, -0.66, -0.18, 0.18, 0.2, 0.34, '#f4f0e6', { windows: true });
  add(-0.86, -0.66, -0.23, 0.23, 0.34, 0.46, '#fbf8f0', { windows: true });
  add(-1.0, -0.88, -0.06, 0.06, 0.34, 0.56, '#d8653f');
  add(0.98, 1.0, -0.01, 0.01, 0, 0.22, '#f4f0e6');
  const box = (b: Block): { X0: number; X1: number; Y0: number; Y1: number } => { const [p, q] = at(b.a0, b.b0), [r, s] = at(b.a1, b.b1); return { X0: Math.min(p, r), X1: Math.max(p, r), Y0: Math.min(q, s), Y1: Math.max(q, s) }; };
  blocks.map((b) => ({ b, e: box(b) })).sort((p, q) => p.b.z0 - q.b.z0 || p.e.Y1 - q.e.Y1).sort((p, q) => (p.e.Y1 <= q.e.Y0 + 0.5 ? -1 : q.e.Y1 <= p.e.Y0 + 0.5 ? 1 : p.b.z0 - q.b.z0)).forEach(({ b, e }) => {
    const top = b.z1 * UP * T, foot = b.z0 * UP * T, w = e.X1 - e.X0, rise = top - foot;
    ctx.fillStyle = tone(b.colour, 0.74); ctx.fillRect(e.X0, e.Y1 - top, w, rise);
    ctx.fillStyle = tone(b.colour, 1.05); ctx.fillRect(e.X0, e.Y0 - top, w, e.Y1 - e.Y0);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(e.X0, e.Y1 - top - Math.max(0.5, T * 0.008), w, Math.max(0.5, T * 0.012));
    if (b.ribs && T > 26) { ctx.fillStyle = 'rgba(20,24,34,0.16)'; const n = w > T * 0.2 ? b.ribs : 3; for (let k = 1; k < n; k++) ctx.fillRect(e.X0 + w * k / n, e.Y0 - top, Math.max(0.5, T * 0.007), e.Y1 - e.Y0 + rise); }
    if (b.windows && T > 20) { ctx.fillStyle = '#2f5168'; const n = Math.max(3, Math.round(w / (T * 0.075))), g = w / n; for (let k = 0; k < n; k++) ctx.fillRect(e.X0 + g * (k + 0.22), e.Y1 - top + rise * 0.3, g * 0.56, rise * 0.36); }
  });
  // A little smoke from the funnel.
  if (sail) { const [fx, fy] = at(-0.94, 0); for (let k = 0; k < 4; k++) { const p = (t * 0.35 + k / 4) % 1; ctx.globalAlpha = st.a * 0.28 * (1 - p); ctx.fillStyle = '#e8ecec'; ctx.beginPath(); ctx.arc(fx - hx * p * 0.6 * T + p * 0.1 * T, fy - (HULL + 0.56) * UP * T - p * 0.35 * T, (0.04 + p * 0.1) * T, 0, Math.PI * 2); ctx.fill(); } }
  ctx.restore();
}

/** A feathered wake and a white bow wave under way; at the quay, slow rings. */
function water(ctx: Ctx, st: ShipState, at: (a: number, b: number) => [number, number], T: number, t: number, sail: boolean): void {
  const fill = (a: number, colour: string): void => { ctx.globalAlpha = st.a * a; ctx.fillStyle = colour; ctx.fill(); };
  if (!sail) {
    for (let k = 0; k < 2; k++) { const f = (t * 0.2 + k / 2) % 1; ctx.globalAlpha = st.a * 0.35 * (1 - f); ctx.strokeStyle = '#d5eaee'; ctx.lineWidth = Math.max(1, T * 0.02); const w = B / 2 + 0.05 + f * 0.16, l = L / 2 + 0.04 + f * 0.16, c = [at(-l, -w), at(l - 0.3, -w), at(l, 0), at(l - 0.3, w), at(-l, w)]; ctx.beginPath(); c.forEach((p, q) => (q ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.lineJoin = 'round'; ctx.stroke(); }
    ctx.globalAlpha = st.a; return;
  }
  // The churned lane behind.
  ctx.beginPath();
  const N = 14, S = -L / 2 + 0.05, wob = (u: number, s: number): number => 0.12 + u * 0.07 + 0.025 * Math.sin(u * 9 + t * 5 + s);
  for (let k = 0; k <= N; k++) { const u = k / N * 1.6, w = wob(u, 0) * (1 - (u / 1.6) ** 3); const p = at(S - u, w); if (k) ctx.lineTo(...p); else ctx.moveTo(...p); }
  for (let k = N; k >= 0; k--) { const u = k / N * 1.6; ctx.lineTo(...at(S - u, -wob(u, 2) * (1 - (u / 1.6) ** 3))); }
  ctx.closePath(); fill(0.22, '#c7e4ea');
  for (let k = 0; k < 10; k++) { const u = ((k + (t * 0.9) % 1) / 10) * 1.7, b = (hash(k * 3 + Math.floor(t * 0.9 - k)) - 0.5) * 0.2, l = 0.05 + u * 0.05, [X, Y] = at(S - u, b); ctx.beginPath(); ctx.ellipse(X, Y, (st.hx ? l * 1.6 : l * 0.6) * T, (st.hx ? l * 0.6 : l * 1.6) * T, 0, 0, Math.PI * 2); fill(0.38 * (1 - u / 1.7), '#eef7f6'); }
  // The V: curling crests peeling off each side, thinning as they go.
  for (const side of [-1, 1]) for (let k = 0; k < 9; k++) {
    const u = ((k + (t * 0.8) % 1) / 9), a = L / 2 - 0.35 - u * 3.1, b = side * (B / 2 + 0.02 + u * 0.72), l = 0.16 + u * 0.12, w = 0.035 * (1 - u) + 0.008;
    ctx.beginPath(); ctx.moveTo(...at(a + l, b - side * 0.05)); ctx.quadraticCurveTo(...at(a, b + side * w * 2), ...at(a - l, b + side * 0.07)); ctx.quadraticCurveTo(...at(a, b - side * w * 0.4), ...at(a + l, b - side * 0.05)); ctx.closePath(); fill(0.8 * (1 - u), '#eef7f6');
  }
  // The bow wave.
  ctx.beginPath(); const p = 0.02 * Math.sin(t * 4);
  ctx.moveTo(...at(L / 2 + 0.07 + p, 0)); ctx.quadraticCurveTo(...at(L / 2 - 0.1, B * 0.62), ...at(L / 2 - 0.75, B / 2 + 0.05)); ctx.lineTo(...at(L / 2 - 0.55, 0)); ctx.lineTo(...at(L / 2 - 0.75, -B / 2 - 0.05)); ctx.quadraticCurveTo(...at(L / 2 - 0.1, -B * 0.62), ...at(L / 2 + 0.07 + p, 0)); ctx.closePath(); fill(0.85, '#f3f9f8');
  ctx.globalAlpha = st.a;
}
