// The Vibe view as the map of districts (render/districtMap.ts) and Inspect's line (ui/districtLine.ts).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ZONE_I, ZONE_R } from '../sim/constants';
import { redrawDistricts, updateDistricts, districtAt } from '../sim/districts';
import { districtCharacters, districtViewOn, placeLabels, VIBE_VIEW } from '../render/districtMap';
import { wrapText } from '../render/legendPlace';
import { districtPlainLine } from '../ui/districtLine';

const was = BALANCE.districts.enabled;
beforeEach(() => { Object.assign(BALANCE.districts, { enabled: true }); });
afterEach(() => { Object.assign(BALANCE.districts, { enabled: was }); VIBE_VIEW.districts = true; });

describe('the Vibe view as districts', () => {
  it('is on only with districts on and the switch on', () => {
    expect(districtViewOn()).toBe(true);
    VIBE_VIEW.districts = false;
    expect(districtViewOn()).toBe(false);
    VIBE_VIEW.districts = true;
    Object.assign(BALANCE.districts, { enabled: false });
    expect(districtViewOn()).toBe(false);
  });

  it('names what stands out, strongest first, and never the street layout', () => {
    expect(districtCharacters({ green: 0.2, planned: 0.9, affordable: -0.5 })).toEqual(['upscale', 'leafy']);
    expect(districtCharacters({ green: -0.7, planned: 0, affordable: 0.3 })).toEqual(['industrial', 'affordable']);
    expect(districtCharacters({ green: 0.05, planned: 1, affordable: 0 })).toEqual([]);
  });

  it('gives each label its first place that is free, in the order given, and leaves out one with none', () => {
    type B = [number, number, number, number];
    const l = (id: string, ...boxes: B[]) => ({ id, options: boxes.map((box) => ({ box })) });
    const got = placeLabels([l('a', [50, 10, 100, 30]), l('b', [0, 0, 100, 30], [0, 60, 100, 30]), l('c', [60, 20, 80, 30])]);
    expect(got.map((p) => [p.label.id, p.option.box[1]])).toEqual([['a', 10], ['b', 60]]);
  });

  it('wraps the key\'s note at spaces, or anywhere in text without them', () => {
    expect(wrapText('one two three', 7, (s) => s.length)).toEqual(['one two', 'three']);
    expect(wrapText('一二三四。五', 4, (s) => s.length)).toEqual(['一二三四。', '五']);
    expect(wrapText('', 4, (s) => s.length)).toEqual([]);
  });
});

/** A 20 × 20 block of developed lots with the given vibe and land value. */
function block(w: World, x0: number, zone: number, green: number, home: number, landValue: number): void {
  for (let y = 4; y < 24; y++) for (let x = x0; x < x0 + 20; x++) {
    const i = y * w.grid.width + x, L = w.layers;
    L.zone[i] = zone; L.devLevel[i] = 1; L.vibeGreen[i] = green; L.vibeEgalitarian[i] = home; L.landValue[i] = landValue; L.vegetation[i] = 0;
  }
}

describe("Inspect's district line", () => {
  it('says what stands out and what it comes from, by the game\'s own counts', () => {
    const w = new World(96, 96);
    block(w, 4, ZONE_R, 128, 60, 150);     // pricey homes
    block(w, 36, ZONE_R, 128, 190, 50);    // cheap ones
    block(w, 68, ZONE_I, 30, 128, 0);
    w.invalidateIndex(); redrawDistricts(w); updateDistricts(w);
    const line = (x: number) => districtPlainLine(w, x, 12).replace(/<[^>]+>/g, '');
    expect(districtAt(w, 8, 12)!.wealth).toBeCloseTo(1.5, 5);
    expect(line(8)).toMatch(/: upscale\. Land under its homes is worth 50% more than the city average\.$/);
    expect(line(40)).toMatch(/: affordable\. Land under its homes is worth 50% less than the city average\.$/);
    expect(line(72)).toMatch(/: industrial\. 100% of its lots are industry\.$/);
    expect(districtPlainLine(w, 8, 90)).toBe('');
  });

  it('gives parks and trees only where there are some, and says so when nothing stands out', () => {
    const w = new World(96, 96);
    block(w, 4, ZONE_R, 200, 128, 100); block(w, 60, ZONE_R, 128, 128, 100);
    w.invalidateIndex(); redrawDistricts(w); updateDistricts(w);
    const line = (x: number) => districtPlainLine(w, x, 12).replace(/<[^>]+>/g, '');
    expect(line(8)).toMatch(/: leafy\. Parks and trees nearby keep it green\.$/);
    expect(line(64)).toMatch(/: nothing stands out yet\.$/);
  });
});
