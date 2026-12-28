import { afterEach, describe, expect, it } from 'vitest';
import { gamePaused, realSeconds, setGameSpeed } from '../gameSpeed';
import { breakLine } from '../ui/fairStats';
import { t } from '../i18n';
import { World } from '../sim/World';

describe('countdowns in real time', () => {
  afterEach(() => setGameSpeed(() => 1));

  it('a third as long at 3x; paused counts as 1x', () => {
    expect(realSeconds(60)).toBe(30);
    setGameSpeed(() => 3);
    expect(realSeconds(60)).toBe(10);
    setGameSpeed(() => 0);
    expect(realSeconds(60)).toBe(30);
    expect(gamePaused()).toBe(true);
  });

  it('a day due while paused waits on the pause, not "in 0 s"', () => {
    const w = new World(16, 16, 1);
    setGameSpeed(() => 0);
    expect(breakLine(w, 0, w.tick)).toBe(t('ui.fair.unpause', { n: 1 }));
    expect(breakLine(w, 1, w.tick + 20)).toBe(t('ui.fair.break', { n: 2, s: 10 }));
  });
});
