import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { landValueTaxMult, landValueDrag, landValueEffect } from '../ui/landValueInfo';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import { ZONE_R, ZONE_C, ZONE_I, ROAD_STREET, TERRAIN_WATER } from '../sim/constants';

function town() {
  const w = new World(64, 64, 3);
  let ox = 2, oy = 2;
  outer: for (oy = 2; oy < 40; oy++) for (ox = 2; ox < 40; ox++) {
    for (let dy = 0; dy < 10; dy++) for (let dx = 0; dx < 10; dx++) if (w.getTerrain(ox + dx, oy + dy) === TERRAIN_WATER) continue outer;
    break outer;
  }
  return { w, ox, oy, i: (dx: number, dy: number) => w.grid.idx(ox + dx, oy + dy) };
}

describe('land value in Inspect', () => {
  it('tax multiplier is the EconomySystem formula', () => {
    const f = BALANCE.tax.landValueFloor;
    expect(landValueTaxMult(128)).toBeCloseTo(1);
    expect(landValueTaxMult(0)).toBeCloseTo(f);
    expect(landValueTaxMult(190)).toBeCloseTo(f + (1 - f) * 190 / 128);
  });

  it('names the biggest drag, or none when nothing is big', () => {
    const { w, ox, oy, i } = town();
    w.setZone(ox + 3, oy + 3, ZONE_R);
    expect(landValueDrag(w, ox + 3, oy + 3)).toBeNull();
    w.setRoad(ox + 3, oy + 4, ROAD_STREET);
    w.layers.congestion[i(3, 4)] = 255;
    expect(landValueDrag(w, ox + 3, oy + 3)).toBe('traffic');
    w.layers.congestion[i(3, 4)] = 0;
    w.setZone(ox + 4, oy + 3, ZONE_I); w.layers.devLevel[i(4, 3)] = 1;
    expect(landValueDrag(w, ox + 3, oy + 3)).toBe('industry');
    w.layers.pollution[i(3, 3)] = 250;
    expect(landValueDrag(w, ox + 3, oy + 3)).toBe('pollution');
  });

  it('industry pays a fixed rate: no multiplier, no drag', () => {
    const { w, ox, oy } = town();
    w.setZone(ox + 3, oy + 3, ZONE_I);
    expect(landValueEffect(w, ox + 3, oy + 3)).toEqual({ mult: null, drag: null });
  });

  it('Inspect shows the multiplier on a home, the drag below Good, and nothing extra at Prime', () => {
    const { w, ox, oy, i } = town();
    w.setZone(ox + 3, oy + 3, ZONE_C);
    w.layers.landValue[i(3, 3)] = 190;
    const prime = tileInfoHtml(w, ox + 3, oy + 3, false, false, true);
    expect(prime).toContain('Land value: 190 (prime), pays 1.4× tax');
    expect(prime).not.toContain('Held back');
    w.layers.landValue[i(3, 3)] = 50;
    w.layers.pollution[i(3, 3)] = 200;
    const low = tileInfoHtml(w, ox + 3, oy + 3, false, false, true);
    expect(low).toContain('(low), pays 0.5× tax');
    expect(low).toContain('Held back by pollution');
    w.setZone(ox + 6, oy + 6, ZONE_I);
    expect(tileInfoHtml(w, ox + 6, oy + 6, false, false, true)).toContain('Industry pays a fixed rate');
  });
});
