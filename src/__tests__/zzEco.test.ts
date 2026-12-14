import { it } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { startAnnex } from '../sim/annex';

it('measures the ground', () => {
  (BALANCE.annex as { enabled: boolean }).enabled = true;
  const rows: string[] = [];
  for (const country of ['farmland', 'mixed', 'dry', 'verydry'] as const) for (const mapType of ['river', 'lakes', 'coastal', 'bay', 'island'] as const) for (const size of [128, 256, 512]) {
    const lo = [1, 1, 1], hi = [0, 0, 0];
    let trees = '', ms = 0;
    for (const seed of size === 512 ? [11] : [11, 22, 33, 44]) {
      const t0 = performance.now();
      const w = new World(size, size, seed, { mapType, countryside: country, waterAmount: 'medium', vegAmount: 'medium' });
      let before = 0; for (const v of w.layers.vegetation) if (v) before++;
      startAnnex(w);
      ms = Math.max(ms, performance.now() - t0);
      let after = 0; for (const v of w.layers.vegetation) if (v) after++;
      const g = [0, 0, 0, 0, 0, 0];
      for (const v of w.annex!.ground) g[v]++;
      const land = g[1] + g[2] + g[3] + g[4] + g[5], s = [g[3] / land, g[5] / land, g[1] / land];
      s.forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
      if (seed === 11) trees = `trees ${before}→${after}`;
    }
    const r = (k: number) => `${Math.round(lo[k] * 100)}–${Math.round(hi[k] * 100)}`;
    rows.push(`${country} ${mapType} ${size}: desert ${r(0)} scrub ${r(1)} farm ${r(2)} | ${trees} | ${ms.toFixed(0)} ms`);
  }
  console.log(rows.join('\n'));
}, 120000);
