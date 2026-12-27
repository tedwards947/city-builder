import { describe, it, expect, vi } from 'vitest';
import { cityChanged, defineMode, onCityChange } from '../app/cityScope';

describe('what a city change stops', () => {
  it('stops a mode that is on, once, and leaves one that is off alone', () => {
    const stop = vi.fn(), idle = vi.fn();
    const mode = defineMode({ stop });
    defineMode({ stop: idle });
    mode.start();
    expect(mode.on).toBe(true);
    cityChanged();
    cityChanged();
    expect(mode.on).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(idle).not.toHaveBeenCalled();
  });

  it('is already off while its stop runs, so stopping again from inside does nothing', () => {
    let seen: boolean | null = null;
    const mode = defineMode({ stop: () => { seen = mode.on; mode.stop(); } });
    mode.start();
    mode.stop();
    expect(seen).toBe(false);
  });

  it('runs what was registered to be forgotten on every change', () => {
    const forget = vi.fn();
    onCityChange(forget);
    cityChanged();
    cityChanged();
    expect(forget).toHaveBeenCalledTimes(2);
  });
});
