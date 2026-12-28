// The order of what is drawn after the buildings, and which buildings are put back over it (render/lateDraws.ts).

import { describe, it, expect } from 'vitest';
import { LateDraws, OVER_LOTS, drawAround, type Rect } from '../render/lateDraws';

/** A stand-in canvas that writes down each clip as the rectangles in it. */
const canvas = (log: string[]): CanvasRenderingContext2D => {
  let rects: string[] = [];
  return { save: () => {}, restore: () => log.push('end'), beginPath: () => { rects = []; }, rect: (x: number, y: number, w: number, h: number) => rects.push([x, y, w, h].join()), clip: (how?: string) => log.push(`${how ?? 'in'} ${rects.join(' ')}`) } as unknown as CanvasRenderingContext2D;
};
const A: Rect = [0, 0, 5, 5], B: Rect = [5, 0, 5, 5];

describe('the list of late draws', () => {
  it('draws each thing once, when its row is done, in the order they came', () => {
    const log: string[] = [], c = canvas(log), late = new LateDraws();
    late.add(4, () => log.push('arch')); late.add(OVER_LOTS, () => log.push('freeway')); late.add(3, () => log.push('barrier')); late.add(3, () => log.push('crowd'));
    late.flush(c, 2); expect(log).toEqual([]);
    late.flush(c, 3); expect(log).toEqual(['barrier', 'crowd']);
    late.flush(c, OVER_LOTS - 1); expect(log).toEqual(['barrier', 'crowd', 'arch']);
    late.flush(c, OVER_LOTS); late.flush(c, OVER_LOTS);
    expect(log).toEqual(['barrier', 'crowd', 'arch', 'freeway']);
  });

  it('puts buildings back over them, back to front, each once and only where they were covered', () => {
    const log: string[] = [], c = canvas(log), late = new LateDraws();
    late.putBack(3, 90, 90, [A], () => log.push('front')); late.putBack(3, 40, 40, [A], () => log.push('back')); late.putBack(3, 90, 90, [B], () => log.push('front'));
    late.add(3, () => log.push('barrier'));
    late.flush(c, 3);
    expect(log).toEqual(['barrier', 'in 0,0,5,5', 'back', 'end', 'in 0,0,5,5 5,0,5,5', 'front', 'end']);
  });

  it('puts back both of two buildings drawn at one tile, in the order they came', () => {
    const log: string[] = [], c = canvas(log), late = new LateDraws();
    late.putBack(3, 90, -90, [A], () => log.push('pair')); late.putBack(3, 90, 90, [B], () => log.push('shop'));
    late.flush(c, 3);
    expect(log).toEqual(['in 0,0,5,5', 'pair', 'end', 'in 5,0,5,5', 'shop', 'end']);
  });

  it('puts nothing back where nothing covered it, and forgets the last frame', () => {
    const log: string[] = [], c = canvas(log), late = new LateDraws();
    late.putBack(1, 5, 5, [], () => log.push('never')); late.add(1, () => log.push('old frame'));
    late.begin(); late.flush(c, OVER_LOTS);
    expect(log).toEqual([]);
  });
});

it('a see-through building leaves out exactly the parts that are put back, so it is never drawn twice in one place', () => {
  const log: string[] = [];
  drawAround(canvas(log), [A, B], () => log.push('tower'));
  expect(log.map((l) => l.replace('-100000,-100000,200000,200000 ', ''))).toEqual(['evenodd 0,0,5,5', 'evenodd 5,0,5,5', 'tower', 'end']);
});
