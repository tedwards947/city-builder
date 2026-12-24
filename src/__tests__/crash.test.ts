import { describe, it, expect, vi } from 'vitest';
import { crashDetails, notOurs, scrubPaths, ISSUES_URL } from '../crash/report';
import { keepCity, HEALTHY_MS, type KeepDeps } from '../crash/keepCity';
import { VERSION } from '../version';

describe('crash details', () => {
  it('carry the version, error, browser, screen and map, and no paths', () => {
    const err = new TypeError("cannot read 'x' of undefined");
    err.stack = "TypeError: cannot read 'x' of undefined\n    at tick (http://localhost:5173/@fs/Users/someone/game/src/sim/Scheduler.ts:10:5)\n    at run (file:///Users/someone/x/main.js:1:2)\n    at C:\\Users\\someone\\y.js:3:4\n    at /home/someone/z.js:5:6";
    const s = crashDetails(err, { userAgent: 'UA', screen: '390x844', map: '256x256', language: 'en' });
    for (const part of [VERSION, "cannot read 'x'", 'Scheduler.ts:10:5', 'main.js:1:2', 'y.js:3:4', 'z.js:5:6', 'UA', '390x844', '256x256']) expect(s).toContain(part);
    expect(s).not.toMatch(/someone|localhost|file:/);
    expect(s.match(/cannot read/g)).toHaveLength(1);
    expect(scrubPaths('1 / 2 and a/b')).toBe('1 / 2 and a/b');
    expect(ISSUES_URL).not.toContain('?');
  });

  it('leaves alone what is not the game\'s', () => {
    expect(notOurs(undefined, 'Script error.')).toBe(true);
    expect(notOurs(new Error('x'), 'x', 'chrome-extension://abc/c.js')).toBe(true);
    expect(notOurs(Object.assign(new Error('no sound'), { name: 'NotAllowedError' }))).toBe(true);
    expect(notOurs(new Error('boom'), 'boom', 'https://example.org/assets/index.js')).toBe(false);
  });
});

describe('keeping the city after a crash', () => {
  const deps = (over: Partial<KeepDeps> = {}): KeepDeps => ({
    canSave: true, ranMs: HEALTHY_MS, held: async () => ({ autosave: true, backup: true }),
    backUp: vi.fn(async () => {}), check: () => {}, save: vi.fn(async () => {}), ...over,
  });

  it('copies the autosave to the backup before saving over it', async () => {
    const order: string[] = [];
    const d = deps({ backUp: async () => { order.push('backup'); }, save: async () => { order.push('save'); } });
    expect(await keepCity(d)).toBe('saved');
    expect(order).toEqual(['backup', 'save']);
  });

  it('writes nothing for a city that is not the player\'s, cannot be read back, or crashed soon with a backup held', async () => {
    for (const [over, want] of [[{ canSave: false }, 'none'], [{ check: () => { throw new Error('bad'); } }, 'kept'], [{ ranMs: 1000 }, 'kept']] as const) {
      const d = deps(over);
      expect(await keepCity(d)).toBe(want);
      expect(d.save).not.toHaveBeenCalled();
      expect(d.backUp).not.toHaveBeenCalled();
    }
  });

  it('does not write over the autosave if the copy fails, and says when storage refuses', async () => {
    const d = deps({ backUp: async () => { throw new Error('full'); } });
    expect(await keepCity(d)).toBe('failed');
    expect(d.save).not.toHaveBeenCalled();
    expect(await keepCity(deps({ save: async () => { throw new Error('full'); } }))).toBe('failed');
  });
});
