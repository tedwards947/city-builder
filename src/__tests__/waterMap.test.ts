import { describe, it, expect } from 'vitest';
import { TERRAIN_SAND, TERRAIN_WATER } from '../sim/constants';
import { analyse, LAKE_ROUGH, POND, RIVER, SEA } from '../render/waterMap';

/** A map from a rule for which tiles are water. */
const map = (W: number, H: number, wet: (x: number, y: number) => boolean) => analyse(Uint8Array.from({ length: W * H }, (_, i) => (wet(i % W, Math.floor(i / W)) ? 1 : 0)), W, H);
const box = (x0: number, y0: number, n: number) => (x: number, y: number) => x >= x0 && x < x0 + n && y >= y0 && y < y0 + n;

describe('how rough water is', () => {
  it('a small lake has no waves, a bigger one small ones, the sea full ones', () => {
    const small = map(60, 60, box(20, 20, 9)), mid = map(60, 60, box(10, 10, 20)), big = map(60, 60, box(5, 5, 45)), sea = map(60, 60, (_x, y) => y > 30);
    const at = 24 * 60 + 24;
    expect(small.rough[at]).toBe(0); expect(small.kind[at]).toBe(POND);
    expect(Math.max(...small.coasts.flatMap((c) => [...c.surf]))).toBe(0);
    expect(mid.kind[at]).toBe(SEA);
    expect(mid.rough[at]).toBeGreaterThan(0); expect(mid.rough[at]).toBeLessThan(big.rough[at]);
    expect(big.rough[at]).toBeCloseTo(LAKE_ROUGH);
    expect(sea.rough[50 * 60 + 5]).toBe(1);
    expect(Math.max(...sea.coasts.flatMap((c) => [...c.surf]))).toBe(1);
  });
});

describe('rivers', () => {
  it('run towards the sea, and stay in the water', () => {
    // Three wide, down from the north into a sea in the south, with a bend.
    const wet = (x: number, y: number) => y > 44 || (y < 20 ? x >= 10 && x < 13 : y < 23 ? x >= 10 && x < 33 : x >= 30 && x < 33);
    const m = map(60, 60, wet);
    expect(m.kind[10 * 60 + 11]).toBe(RIVER);
    const way = (x: number, y: number) => { const s = m.streaks.get(y * 60 + x)![0], n = s.n - 1; return [s.pts[n * 2] - s.pts[0], s.pts[n * 2 + 1] - s.pts[1]]; };
    expect(way(11, 8)[1]).toBeGreaterThan(1);
    expect(way(20, 21)[0]).toBeGreaterThan(1);
    expect(way(31, 30)[1]).toBeGreaterThan(1);
    for (const list of m.streaks.values()) for (const s of list) for (let k = 0; k < s.n; k++) expect(wet(Math.floor(s.pts[k * 2]), Math.floor(s.pts[k * 2 + 1]))).toBe(true);
  });

  it('deepens smoothly away from land, with no step or ring', () => {
    const N = 48, T = new Uint8Array(N * N).fill(TERRAIN_WATER);
    for (let y = 20; y < 26; y++) for (let x = 20; x < 27; x++) T[y * N + x] = TERRAIN_SAND;
    const { shade } = analyse(T, N, N), row = Array.from({ length: 20 }, (_, k) => shade[23 * N + 27 + k]);
    const steps = row.slice(1).map((v, k) => v - row[k]);
    for (const s of steps) { expect(s).toBeGreaterThanOrEqual(-1e-6); expect(s).toBeLessThan(0.2); }
    for (let k = 1; k < steps.length; k++) expect(Math.abs(steps[k] - steps[k - 1])).toBeLessThan(0.07);
    expect(row[15]).toBeCloseTo(1, 3);
    // Round, not square: off a corner the water is as deep as at the same true distance straight out.
    expect(Math.abs(shade[(25 + 4) * N + 26 + 4] - (row[4] + row[5]) / 2)).toBeLessThan(0.08);
  });

  it('keeps the shore on the edges of the tiles', () => {
    const N = 48, T = new Uint8Array(N * N).fill(TERRAIN_WATER);
    for (let y = 20; y < 26; y++) for (let x = 20; x < 27; x++) T[y * N + x] = TERRAIN_SAND;
    const [c] = analyse(T, N, N).coasts;
    for (let k = 0; k < c.n; k++) expect(Math.min(Math.abs(c.x[k] - Math.round(c.x[k])), Math.abs(c.y[k] - Math.round(c.y[k])))).toBeLessThan(1e-4);
  });
});
