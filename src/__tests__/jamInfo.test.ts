// Inspect on a jammed road says who is on it and where they are going (ui/jamInfo.ts). A small town with a known jam:
// homes in the west, shops just south of them, industry in the east, one long street between.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BALANCE } from '../data/balance';
import { ROAD_STREET, ZONE_R, ZONE_C, ZONE_I } from '../sim/constants';
import { landWorld } from './pcTestWorld';
import { jamLine, direction } from '../ui/jamInfo';
import { tileInfoHtml } from '../ui/TileInfoPanel';

const T = BALANCE.transit as unknown as { flowInterval: number; buildings: Record<number, unknown> };
const shippedRows = T.buildings;
const cap = BALANCE.roadClasses[ROAD_STREET] as unknown as { capacity: number };
const shippedCap = cap.capacity;

let w: World;
let transit: TransitSystem;
let pass = 0;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const zone = (x: number, y: number, z: number, level: number) => { w.layers.zone[idx(x, y)] = z; w.layers.devLevel[idx(x, y)] = level; w.layers.landValue[idx(x, y)] = 128; };
const traffic = (): void => { for (let k = 0; k < 12; k++) { w.tick = ++pass * T.flowInterval; transit.update(w); } };

function town(): void {
  for (let x = 2; x <= 60; x++) w.setRoad(x, 10, ROAD_STREET);
  for (let x = 4; x <= 9; x++) zone(x, 9, ZONE_R, 3);
  for (let x = 4; x <= 6; x++) zone(x, 11, ZONE_C, 2);
  for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
}

beforeEach(() => { T.buildings = {}; w = landWorld(64); w.connections = []; transit = new TransitSystem(); pass = 0; });
afterEach(() => { T.buildings = shippedRows; cap.capacity = shippedCap; });

describe('direction', () => {
  it('names eight ways on a map where north is up, and "here" within a tile', () => {
    const W = 20, at = (x: number, y: number) => y * W + x;
    expect(direction(W, at(10, 10), at(15, 10))).toBe('e');
    expect(direction(W, at(10, 10), at(5, 10))).toBe('w');
    expect(direction(W, at(10, 10), at(10, 3))).toBe('n');
    expect(direction(W, at(10, 10), at(10, 17))).toBe('s');
    expect(direction(W, at(10, 10), at(16, 4))).toBe('ne');
    expect(direction(W, at(10, 10), at(4, 16))).toBe('sw');
    expect(direction(W, at(10, 10), at(11, 11))).toBe('here');
  });
});

describe('the jam line', () => {
  it('says nothing on a road that is not over capacity, or before any traffic', () => {
    town();
    expect(jamLine(w, 30, 10)).toBeNull();          // no traffic pass yet
    traffic();
    expect(jamLine(w, 30, 10)).toBeNull();          // a street with room to spare
  });

  it('names the commuters and where they are heading, with no entrance clause mid-street', () => {
    town();
    cap.capacity = 2;                               // a street that fills at once: a known jam
    traffic();
    const line = jamLine(w, 30, 10);
    expect(line).not.toBeNull();
    expect(line).toContain('Jammed: mostly');
    expect(line).toContain('commuters');
    expect(line).toContain('the industrial blocks east');
    expect(line).not.toContain('entrance');
  });

  it('says "this entrance is full" on the last road before the district', () => {
    town();
    cap.capacity = 2;
    traffic();
    const line = jamLine(w, 54, 10);
    expect(line).toContain('This entrance is full.');
  });

  it('is part of Inspect for a jammed road tile, and not for a quiet one or a non-road tile', () => {
    town();
    traffic();
    expect(tileInfoHtml(w, 30, 10, false, false)).not.toContain('Jammed: mostly');
    cap.capacity = 2;
    traffic();
    expect(tileInfoHtml(w, 30, 10, false, false)).toContain('Jammed: mostly');
    expect(jamLine(w, 30, 20)).toBeNull();          // bare land
  });

  it('is one line of plain words (no markup, no jargon)', () => {
    town();
    cap.capacity = 2;
    traffic();
    const line = jamLine(w, 30, 10)!;
    expect(line).not.toMatch(/[<>{}]/);
    expect(line).not.toMatch(/tick|market|node|volume/i);
    expect(line.split('\n').length).toBe(1);
  });
});
