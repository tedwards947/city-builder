// The underground view goes away with the subway tool that brought it (ui/undergroundView.ts), and only then.
import { describe, it, expect } from 'vitest';
import { UndergroundView } from '../ui/undergroundView';
import type { Tool } from '../input/InputController';

const SUBWAY: Tool[] = ['railSubway', 'rampSubway', 'subwayStation', 'subwayCross'];

describe('underground view', () => {
  it('comes on with every subway tool and goes off with any other, putting the tool down included', () => {
    for (const tool of SUBWAY) for (const next of ['none', 'inspect', 'road', 'rail', 'railElevated', 'station', 'zoneR'] as Tool[]) {
      const v = new UndergroundView();
      v.toolPicked(tool);
      expect(v.on, tool).toBe(true);
      v.toolPicked(next);
      expect(v.on, `${tool} then ${next}`).toBe(false);
    }
  });

  it('stays on between the subway tools and the bulldozer, then goes', () => {
    const v = new UndergroundView();
    for (const tool of [...SUBWAY, 'bulldoze', 'railSubway', 'railSubway', 'bulldoze'] as Tool[]) { v.toolPicked(tool); expect(v.on, tool).toBe(true); }
    v.toolPicked('none');
    expect(v.on).toBe(false);
  });

  it('keeps a view the player switched on', () => {
    const v = new UndergroundView();
    v.toggle();
    for (const tool of ['subwayStation', 'none', 'road', 'bulldoze', 'inspect'] as Tool[]) { v.toolPicked(tool); expect(v.on, tool).toBe(true); }
    v.toggle();
    expect(v.on).toBe(false);
  });

  it("is the player's once they have switched it with a subway tool in hand", () => {
    const v = new UndergroundView();
    v.toolPicked('railSubway');
    v.toggle();
    expect(v.on).toBe(false);
    v.toggle();
    v.toolPicked('none');
    expect(v.on).toBe(true);
  });

  it('is not brought by the bulldozer', () => {
    const v = new UndergroundView();
    v.toolPicked('bulldoze');
    expect(v.on).toBe(false);
  });
});
