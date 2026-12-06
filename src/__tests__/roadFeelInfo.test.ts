import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { updateRoadFeel } from '../sim/roadHierarchy';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import { roadFeelText, roadBusyText } from '../ui/roadFeelInfo';
import { ZONE_R, ZONE_C, ROAD_STREET, ROAD_AVENUE, TERRAIN_WATER } from '../sim/constants';

const H = BALANCE.roads.hierarchy as { enabled: boolean };

describe('road feel Inspect rows (debug)', () => {
  let w: World, ox: number, oy: number;
  beforeEach(() => {
    H.enabled = true;
    w = new World(64, 64, 3);
    outer: for (oy = 2; oy < 40; oy++) for (ox = 2; ox < 40; ox++) {
      for (let dy = 0; dy < 12; dy++) for (let dx = 0; dx < 12; dx++) if (w.getTerrain(ox + dx, oy + dy) === TERRAIN_WATER) continue outer;
      break outer;
    }
    for (let dx = 0; dx < 12; dx++) { w.setRoad(ox + dx, oy, ROAD_STREET); w.setRoad(ox + dx, oy + 6, ROAD_AVENUE); }
    w.setZone(ox + 2, oy + 1, ZONE_R);
    w.setZone(ox + 4, oy + 5, ZONE_R);
    w.setZone(ox + 8, oy + 7, ZONE_C);
    w.setZone(ox + 6, oy + 1, ZONE_C);
  });
  afterEach(() => { H.enabled = false; });
  const at = (dx: number, dy: number) => [ox + dx, oy + dy] as const;
  const jam = (load: number) => { for (let dx = 0; dx < 12; dx++) w.layers.congestion[w.grid.idx(ox + dx, oy + 6)] = load; };

  it('says nothing until the hierarchy has been worked out, or when it is off', () => {
    expect(roadFeelText(w, ...at(2, 1))).toBe('');
    updateRoadFeel(w);
    expect(roadFeelText(w, ...at(2, 1))).not.toBe('');
    H.enabled = false;
    expect(roadFeelText(w, ...at(2, 1))).toBe('');
  });

  it('a quiet street home: the bonus, and the growth multiplier', () => {
    updateRoadFeel(w);
    const s = roadFeelText(w, ...at(2, 1));
    expect(s).toContain(`quiet street +${BALANCE.roads.hierarchy.quietBonus}`);
    expect(s).toMatch(/→ \+10 land value; growth ×1\.\d\d$/);
  });

  it('a home beside a jammed avenue: noise, negative total', () => {
    jam(255);
    updateRoadFeel(w);
    const s = roadFeelText(w, ...at(4, 5));
    expect(s).toContain(`busy road noise −${BALANCE.roads.hierarchy.noisePenalty}`);
    expect(s).toContain(`→ −${BALANCE.roads.hierarchy.noisePenalty} land value`);
    expect(s).toMatch(/growth ×0\.\d\d$/);
  });

  it('shops: passing trade beside a busy road, a penalty without one', () => {
    jam(255);
    updateRoadFeel(w);
    expect(roadFeelText(w, ...at(8, 7))).toContain('passing trade +');
    expect(roadFeelText(w, ...at(6, 1))).toContain('no busy road beside −');
  });

  it('a road tile shows its busyness; non-zoned, non-road tiles show nothing', () => {
    jam(255);
    updateRoadFeel(w);
    expect(roadBusyText(w, ...at(0, 6))).toContain('1.00');
    expect(roadBusyText(w, ...at(0, 0))).toBe('');
    expect(roadFeelText(w, ...at(0, 11))).toBe('');
  });

  it('shows in the Inspect panel with debug on, not without', () => {
    jam(255);
    updateRoadFeel(w);
    const [hx, hy] = at(2, 1), [rx, ry] = at(0, 6);
    expect(tileInfoHtml(w, hx, hy, false, true)).toContain('Road feel:');
    expect(tileInfoHtml(w, hx, hy, false, false, true)).not.toContain('Road feel:');
    expect(tileInfoHtml(w, rx, ry, false, true)).toContain('Road busyness:');
    expect(tileInfoHtml(w, rx, ry, false, false)).not.toContain('Road busyness:');
  });
});
