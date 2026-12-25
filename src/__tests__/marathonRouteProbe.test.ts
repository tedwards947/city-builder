// THROWAWAY marathon route finder: the probe behind docs/MARATHON_DESIGN.md. Not for merge.
// Run: RT_SAVES='/path/a.citysave.json|/path/b.citysave.json' npx vitest run marathonRouteProbe --disable-console-intercept
// With no RT_SAVES it does nothing. It writes one SVG a city to OUT.
import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { loadCityText } from '../bench/harness';
import { BALANCE } from '../data/balance';
import type { World } from '../sim/World';

const OUT = '/private/tmp/claude-501/s/268317762460/scratchpad/routes/';
const SAVES = (process.env.RT_SAVES ?? '').split('|').filter(Boolean);
const LENGTHS: [string, number, string][] = [['short', 60, '#1f9d55'], ['medium', 110, '#e08a00'], ['long', 180, '#d6336c']];

interface Route { tiles: number[]; len: number; enclosed: number; sole: number; avenue: number; turns: number; score: number; way: number[] }

function find(w: World) {
  const W = w.grid.width, H = w.grid.height, N = W * H, L = w.layers;
  const pp = BALANCE.growth.popPerLevel as Record<number, number>;
  const nbs = (i: number) => { const x = i % W, o: number[] = []; if (x > 0) o.push(i - 1); if (x < W - 1) o.push(i + 1); if (i >= W) o.push(i - W); if (i < N - W) o.push(i + W); return o; };
  const isRoad = (i: number) => L.roadClass[i] >= 1 && L.roadClass[i] <= 3;
  // Tiles a route may not use: bridges, level crossings, the doors of hospitals and fire stations (and 2 tiles round them).
  const banned = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (isRoad(i) && (L.terrain[i] === 1 || (L.rail[i] & 1))) banned[i] = 1;
  const care: number[] = [];
  for (const b of w.buildings) if ([5, 7, 28].includes(b.kind)) for (const r of w.buildingAccessRoads(b.tx, b.ty)) { care.push(r); let fr = [r]; banned[r] = 1; for (let s = 0; s < 2; s++) { const nx: number[] = []; for (const c of fr) for (const n of nbs(c)) if (isRoad(n) && !banned[n]) { banned[n] = 1; nx.push(n); } fr = nx; } }
  // People per home tile, and the roads beside each.
  const pop = new Float32Array(N); let total = 0, cx = 0, cy = 0;
  for (let i = 0; i < N; i++) if (L.zone[i] === 1 && L.devLevel[i] > 0) { pop[i] = pp[L.devLevel[i]] ?? 30; total += pop[i]; cx += (i % W) * pop[i]; cy += ((i / W) | 0) * pop[i]; }
  cx /= total; cy /= total;
  const offNet = new Uint8Array(N);
  const ok = (i: number) => isRoad(i) && !banned[i] && !offNet[i];
  // Only the biggest connected part of the usable roads.
  { const comp = new Int32Array(N).fill(-1); const size: number[] = [];
    for (let i = 0; i < N; i++) { if (!ok(i) || comp[i] >= 0) continue; const id = size.length; let n = 0; const st = [i]; comp[i] = id; while (st.length) { const c = st.pop()!; n++; for (const m of nbs(c)) if (ok(m) && comp[m] < 0) { comp[m] = id; st.push(m); } } size.push(n); }
    let main = 0; for (let k = 1; k < size.length; k++) if (size[k] > size[main]) main = k;
    for (let i = 0; i < N; i++) if (isRoad(i) && comp[i] !== main) offNet[i] = 1; }
  // Start: the avenue tile nearest the middle of the people (a street if there is no avenue).
  let S = -1, best = Infinity;
  for (let pass = 0; pass < 2 && S < 0; pass++) for (let i = 0; i < N; i++) if (ok(i) && (pass === 1 || L.roadClass[i] >= 2)) { const d = (i % W - cx) ** 2 + (((i / W) | 0) - cy) ** 2; if (d < best) { best = d; S = i; } }
  const dijk = (from: number, block: Uint8Array) => {
    const dist = new Float32Array(N).fill(Infinity), par = new Int32Array(N).fill(-1); dist[from] = 0;
    // costs are 1 or 1.4: a simple bucket by rounded cost is fine for a probe; use an array-based queue with re-sorts
    const q: number[] = [from];
    while (q.length) { let bi = 0; for (let k = 1; k < q.length; k++) if (dist[q[k]] < dist[q[bi]]) bi = k; const c = q[bi]; q[bi] = q[q.length - 1]; q.pop();
      for (const n of nbs(c)) { if (!ok(n) || block[n]) continue; const turn = par[c] >= 0 && (c - par[c]) !== (n - c) ? 0.6 : 0; const nd = dist[c] + (L.roadClass[n] >= 2 ? 1 : 1.4) + turn; if (nd < dist[n] - 1e-6) { if (dist[n] === Infinity) q.push(n); dist[n] = nd; par[n] = c; } } }
    return { dist, par };
  };
  const pathTo = (par: Int32Array, to: number) => { const p: number[] = []; for (let c = to; c >= 0; c = par[c]) p.push(c); return p.reverse(); };
  // How bad a closed set of tiles is: people shut inside (no way to the biggest part of the road net), and people whose only road is closed.
  const judge = (tiles: number[]) => {
    const closed = new Uint8Array(N); for (const t of tiles) closed[t] = 1;
    const comp = new Int32Array(N).fill(-1); const size: number[] = [];
    for (let i = 0; i < N; i++) { if (L.roadClass[i] === 0 || closed[i] || comp[i] >= 0) continue; const id = size.length; let n = 0; const st = [i]; comp[i] = id; while (st.length) { const c = st.pop()!; n++; for (const m of nbs(c)) if (L.roadClass[m] !== 0 && !closed[m] && comp[m] < 0) { comp[m] = id; st.push(m); } } size.push(n); }
    let main = 0; for (let k = 1; k < size.length; k++) if (size[k] > size[main]) main = k;
    let enclosed = 0, sole = 0;
    for (let i = 0; i < N; i++) { if (!(pop[i] > 0)) continue; let any = false, open = false, inMain = false; for (const n of nbs(i)) if (L.roadClass[n] !== 0) { any = true; if (!closed[n]) { open = true; if (comp[n] === main) inMain = true; } } if (!any) continue; if (!open) sole += pop[i]; else if (!inMain) enclosed += pop[i]; }
    return { enclosed, sole };
  };
  const routes: Record<string, Route | null> = {};
  const none = new Uint8Array(N);
  const fromS = dijk(S, none);
  { let reach = 0, roads = 0, ban = 0, av = 0; for (let i = 0; i < N; i++) { if (isRoad(i)) { roads++; if (L.roadClass[i] === 2) av++; } if (banned[i]) ban++; if (fromS.dist[i] < Infinity) reach++; } console.log('DBGR S', S % W, (S / W) | 0, 'class', L.roadClass[S], 'roads', roads, 'avenues', av, 'banned', ban, 'reach', reach, 'centre', cx.toFixed(0), cy.toFixed(0), 'W', W, H); }
  for (const [name, target] of LENGTHS) {
    let bestR: Route | null = null; const fails = { w1: 0, w2: 0, back: 0, len: 0 };
    const leg = target / 3;
    for (let a = 0; a < 16; a++) {
      const th = a * Math.PI / 8, ux = Math.cos(th), uy = Math.sin(th);
      // W1: about a third of the way round, as far as possible in this direction.
      let w1 = -1, bp = -Infinity;
      for (let i = 0; i < N; i++) { const d = fromS.dist[i]; if (!(Math.abs(d - leg) <= leg * 0.15)) continue; const p = (i % W - S % W) * ux + (((i / W) | 0) - ((S / W) | 0)) * uy; if (p > bp) { bp = p; w1 = i; } }
      if (w1 < 0) { fails.w1++; continue; }
      const p1 = pathTo(fromS.par, w1);
      for (const side of [1, -1]) {
        const block = new Uint8Array(N); for (const t of p1) block[t] = 1; block[w1] = 0;
        const from1 = dijk(w1, block);
        block[w1] = 1; block[S] = 0;
        // W2: a third on from W1, to the chosen side of the first leg.
        let w2 = -1, bq = -Infinity;
        for (let i = 0; i < N; i++) { const d = from1.dist[i]; if (!(Math.abs(d - leg) <= leg * 0.15)) continue; const q = ((i % W - S % W) * -uy + (((i / W) | 0) - ((S / W) | 0)) * ux) * side; if (q > bq) { bq = q; w2 = i; } }
        if (w2 < 0) { fails.w2++; continue; }
        const p2 = pathTo(from1.par, w2);
        for (const t of p2) block[t] = 1; block[w2] = 0;
        const from2 = dijk(w2, block);
        if (!(from2.dist[S] < Infinity)) { fails.back++; continue; }
        const p3 = pathTo(from2.par, S);
        const tiles = [...p1, ...p2.slice(1), ...p3.slice(1, -1)];
        const len = tiles.length;
        if (len < target * 0.7 || len > target * 1.4) { fails.len++; continue; }
        const { enclosed, sole } = judge(tiles);
        let avenue = 0, turns = 0; for (let k = 0; k < len; k++) { if (L.roadClass[tiles[k]] >= 2) avenue++; const a0 = tiles[(k + len - 1) % len], b0 = tiles[(k + 1) % len]; if (tiles[k] - a0 !== b0 - tiles[k]) turns++; }
        const score = enclosed / total * 400 + sole / total * 100 + Math.abs(len - target) / target * 10 + turns * 0.3 + (1 - avenue / len) * 5;
        if (!bestR || score < bestR.score) bestR = { tiles, len, enclosed, sole, avenue, turns, score, way: [S, w1, w2] };
      }
    }
    routes[name] = bestR; console.log('DBGR', name, JSON.stringify(fails));
  }
  return { routes, S, total, care, banned };
}

function svg(w: World, r: ReturnType<typeof find>, name: string): string {
  const W = w.grid.width, H = w.grid.height, L = w.layers;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let i = 0; i < W * H; i++) if (L.roadClass[i] || L.zone[i]) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  x0 -= 2; y0 -= 2; x1 += 3; y1 += 3;
  const sc = Math.max(3, Math.min(8, Math.floor(1500 / Math.max(x1 - x0, y1 - y0))));
  const o: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${(x1 - x0) * sc}" height="${(y1 - y0) * sc + 60}" style="background:#f4f1ea;font-family:sans-serif">`];
  const rect = (i: number, c: string, pad = 0) => o.push(`<rect x="${(i % W - x0) * sc - pad}" y="${(((i / W) | 0) - y0) * sc - pad + 60}" width="${sc + 2 * pad}" height="${sc + 2 * pad}" fill="${c}"/>`);
  for (let i = 0; i < W * H; i++) {
    if (L.terrain[i] === 1) rect(i, '#b9d7ea');
    if (L.zone[i] && L.devLevel[i] > 0) rect(i, L.zone[i] === 1 ? '#cfe3c0' : L.zone[i] === 2 ? '#c9d3ee' : '#eadfb6');
    if (L.roadClass[i] === 1) rect(i, '#b5b0a6'); else if (L.roadClass[i] === 2) rect(i, '#8d877b'); else if (L.roadClass[i] === 3) rect(i, '#5b564e');
  }
  for (const c of r.care) rect(c, '#c92a2a', 1);
  let lx = 10;
  for (const [n, , col] of LENGTHS) { const rt = r.routes[n]; if (!rt) { o.push(`<text x="${lx}" y="50" font-size="13" fill="${col}">${n}: none</text>`); lx += 330; continue; }
    for (const t of rt.tiles) rect(t, col, n === 'long' ? 0 : n === 'medium' ? -0.5 : -1);
    o.push(`<text x="${lx}" y="50" font-size="13" fill="${col}">${n}: ${rt.len} tiles, ${Math.round(100 * rt.avenue / rt.len)}% avenue, ${rt.turns} turns, shut in ${Math.round(rt.enclosed)}, only road ${Math.round(rt.sole)}</text>`); lx += 400; }
  o.push(`<circle cx="${(r.S % W - x0 + 0.5) * sc}" cy="${(((r.S / W) | 0) - y0 + 0.5) * sc + 60}" r="${sc * 1.2}" fill="none" stroke="#111" stroke-width="2"/>`);
  o.push(`<text x="10" y="24" font-size="18" fill="#222">${name}: ${Math.round(r.total).toLocaleString('en-US')} residents. Circle = start/finish. Red = hospital and fire station doors.</text>`);
  o.push('</svg>');
  return o.join('\n');
}

it('routes', () => {
  for (const f of SAVES) {
    const name = f.split('/').pop()!.replace('.citysave', '').replace('.json', '').replace(/[ ()]/g, '');
    const w = loadCityText(readFileSync(f, 'utf8'));
    const t0 = performance.now();
    const r = find(w);
    const ms = performance.now() - t0;
    writeFileSync(OUT + name + '.svg', svg(w, r, name));
    console.log('ROUTE', name, 'pop', Math.round(r.total), 'ms', ms.toFixed(0), JSON.stringify(Object.fromEntries(Object.entries(r.routes).map(([k, v]) => [k, v ? { len: v.len, shutIn: Math.round(v.enclosed), onlyRoad: Math.round(v.sole), avenue: v.avenue, turns: v.turns } : null]))));
  }
}, 900000);
