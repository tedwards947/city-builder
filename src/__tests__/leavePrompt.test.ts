// A tab whose city is not being saved asks before it is left (persistence/leavePrompt.ts), and only then.
import { describe, it, expect } from 'vitest';
import { askBeforeLeaving } from '../persistence/leavePrompt';

describe('asking before leaving', () => {
  it('has one listener while asked to, and none otherwise', () => {
    const held = new Set<unknown>();
    const window = { addEventListener: (_: string, f: unknown) => { held.add(f); }, removeEventListener: (_: string, f: unknown) => { held.delete(f); } } as unknown as Window;
    expect(held.size).toBe(0);
    askBeforeLeaving(window, true);
    askBeforeLeaving(window, true);
    expect(held.size).toBe(1);
    let prevented = false;
    const event = { preventDefault: () => { prevented = true; }, returnValue: undefined as unknown };
    ([...held][0] as (e: unknown) => void)(event);
    expect([prevented, event.returnValue]).toEqual([true, '']);
    askBeforeLeaving(window, false);
    expect(held.size).toBe(0);
  });
});
