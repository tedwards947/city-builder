// The cruise comes and goes softly (render/cruiseView.ts). Until the fade is done it asks for more frames, so that a
// cruise started with the game paused and its loop off screen is not left part faded.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { beginFrameReport, frameReport } from '../render/frameReport';
import { cruiseToDraw, showCruise } from '../render/cruiseView';

describe('the cruise\'s fade', () => {
  it('asks for frames until it is done, coming and going', () => {
    const world = new World(32, 32, 3);
    const frame = (ms: number) => { beginFrameReport(); cruiseToDraw(world, ms, 0, false, 32, () => 1); return frameReport.settling; };
    showCruise({ tiles: [33, 34, 66, 65], crowd: 1, anchor: 0, start: 0 });
    frame(0);
    expect(frame(100)).toBe(true);
    for (let ms = 200; ms <= 2000; ms += 100) frame(ms);
    expect(frame(2100)).toBe(false);
    showCruise(null);
    expect(frame(2200)).toBe(true);
    for (let ms = 2300; ms <= 4200; ms += 100) frame(ms);
    expect(frame(4300)).toBe(false);
  });
});
