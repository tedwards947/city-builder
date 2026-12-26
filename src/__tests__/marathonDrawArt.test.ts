// What is drawn of a route the player is drawing (render/marathonDraw.ts), worked out from the sim's fields.

import { describe, it, expect } from 'vitest';
import { layDraw } from '../render/marathonDraw';

const W = 20, at = (x: number, y: number): number => y * W + x;
// A 5×4 loop from (2, 2), clockwise.
const LOOP = [at(2, 2), at(3, 2), at(4, 2), at(5, 2), at(6, 2), at(6, 3), at(6, 4), at(6, 5), at(5, 5), at(4, 5), at(3, 5), at(2, 5), at(2, 4), at(2, 3)];
const none = { scenic: [], industrial: [], refused: [] };

describe('layDraw', () => {
  it('closes an allowed loop, and knows the stretch the game added', () => {
    const l = layDraw({ ...none, points: [at(2, 2), at(6, 2), at(6, 5)], loop: LOOP, ok: true }, W);
    expect(l.closed).toBe(true);
    expect(l.at.at(-1)).toEqual(l.at[0]);
    expect(l.back).toBe(7);
  });

  it('leaves an unfinished one open', () => {
    const l = layDraw({ ...none, points: [at(2, 2), at(6, 2)], loop: LOOP.slice(0, 5), ok: false }, W);
    expect(l.closed).toBe(false);
    expect(l.back).toBe(-1);
  });

  it('splits the course by kind with no gaps, both kinds together being one of their own', () => {
    const l = layDraw({ ...none, points: [at(2, 2)], loop: LOOP, ok: true, scenic: LOOP.slice(2, 6), industrial: LOOP.slice(4, 9) }, W);
    expect(l.runs.map((r) => r.kind)).toEqual([0, 1, 3, 2, 0]);
    l.runs.forEach((r, k) => expect(r.from).toBe(k ? l.runs[k - 1]!.to : 0));
    expect(l.runs.at(-1)!.to).toBe(LOOP.length);
  });

  it('joins refused neighbours into lines and keeps a lone tile alone', () => {
    const l = layDraw({ ...none, points: [at(2, 2)], loop: [], ok: false, refused: [at(9, 9), at(10, 9), at(11, 9), at(15, 3)] }, W);
    expect(l.no.map((line) => line.length)).toEqual([3, 1]);
    expect(l.noAt).toEqual([at(9, 9), at(15, 3)]);
  });
});
