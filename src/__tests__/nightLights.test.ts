import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { World } from '../sim/World';
import { ROAD_STREET } from '../sim/constants';
import { CYCLE_SECONDS, DAY_SECONDS, DUSK_SECONDS } from '../render/daylight';
import { draw, eveningTime, EVENING_SECONDS, lightHours } from '../render/nightClock';
import { chunkLights, lightsSignature, type Placed } from '../render/nightChunk';
import { nightDesign } from '../render/clay/nightDesigns';
import { landmarkGlow, LANDMARKS_LIT } from '../render/clay/landmarkGlow';
import { CarLights, CAR_LIGHTS_FROM } from '../render/carLights';
import { NightLights } from '../render/nightLights';
import { CoarseLights, KINDS, kindAt } from '../render/coarseLights';
import { stallBoxes, townGlow } from '../render/clay/townGlow';
import { shopGlow } from '../render/clay/shopGlow';
import { CLAY_SPRITE_DATA } from '../render/clay/claySpriteData';

const W = 64;
const world = (): World => new World(W, W);
/** A tower on tiles (x, y) to (x + 1, y + 1). */
const tower = (x: number, y: number, dark = false): Placed => ({ id: 'lots/c-tower-a', x, y, side: 2, at: (y + 1) * W + x, seed: y * W + x, whole: false, dark });
const windows = (l: ReturnType<typeof chunkLights>, seed: number): number => [...l.item].filter((i) => i >= 0 && l.items[i].seed === seed).length;

describe('when lights are on', () => {
  it('has no evening by day', () => {
    expect(eveningTime(0)).toBe(-1);
    expect(eveningTime(DAY_SECONDS - DUSK_SECONDS - 1)).toBe(-1);
    expect(eveningTime(DAY_SECONDS - DUSK_SECONDS)).toBe(0);
    expect(eveningTime(CYCLE_SECONDS - 1)).toBe(EVENING_SECONDS - 1);
  });

  it('goes on after the sunset has begun and off before the sunrise ends, whatever the draws', () => {
    for (const use of ['home', 'shop', 'office', 'civic', 'lamp'] as const) for (let k = 0; k < 400; k++) {
      const { on, off } = lightHours(use, draw(k, 1), draw(k, 2));
      expect(on).toBeGreaterThan(5);
      expect(off).toBeGreaterThan(on);
      expect(off).toBeLessThan(EVENING_SECONDS);
    }
  });

  it('sends more homes than shops to bed by the middle of the night', () => {
    const lit = (use: 'home' | 'shop'): number => { let n = 0; for (let k = 0; k < 1000; k++) if (lightHours(use, 0.5, draw(k, 9)).off > 150) n++; return n; };
    expect(lit('home')).toBeLessThan(lit('shop') * 0.75);
  });
});

describe("a chunk's lights", () => {
  it('is the same list every time', () => {
    const w = world(), a = chunkLights(w, 0, 0, [tower(5, 6)], false), b = chunkLights(w, 0, 0, [tower(5, 6)], false);
    expect(a.item.length).toBeGreaterThan(10);
    expect(b).toEqual(a);
  });

  it('lights only a share of a glass tower', () => {
    const l = chunkLights(world(), 0, 0, [tower(5, 6)], false), all = nightDesign('lots/c-tower-a')!.panes.length;
    expect(l.item.length).toBeLessThan(all * 0.4);
  });

  it('hides the windows behind a tower in front, and shows them again when it is faded', () => {
    const w = world(), back = tower(5, 6), front = tower(5, 8), alone = windows(chunkLights(w, 0, 0, [back], false), back.seed);
    const both = windows(chunkLights(w, 0, 0, [back, front], false), back.seed);
    expect(both).toBeLessThan(alone * 0.6);
    const faded = chunkLights(w, 0, 0, [back, front], false, new Set([front.seed]));
    expect(windows(faded, back.seed)).toBe(alone);
    expect(windows(faded, front.seed)).toBe(0);
  });

  it('keeps a dark or burning building dark', () => {
    const w = world();
    expect(chunkLights(w, 0, 0, [tower(5, 6, true)], false).item.length).toBe(0);
    w.layers.fire[6 * W + 5] = 3;
    expect(chunkLights(w, 0, 0, [tower(5, 6)], false).item.length).toBe(0);
  });

  it('puts lamps along a street but not on its crossing, and notices a new road', () => {
    const w = world(), before = lightsSignature(w, 0, 0);
    for (let k = 0; k < 16; k++) { w.layers.roadClass[8 * W + k] = ROAD_STREET; w.layers.roadClass[k * W + 8] = ROAD_STREET; }
    const l = chunkLights(w, 0, 0, [], false);
    expect(l.lamps.length / 2).toBeGreaterThan(8);
    for (let k = 0; k < l.lamps.length; k += 2) expect(Math.floor(l.lamps[k]) === 8 && Math.floor(l.lamps[k + 1]) === 8).toBe(false);
    expect(lightsSignature(w, 0, 0)).not.toBe(before);
  });
});

it('knows the skyline of every design', () => {
  for (const id of Object.keys(CLAY_SPRITE_DATA)) expect(nightDesign(id), id).toBeDefined();
});

describe("a nightlife shop's lights", () => {
  it('has its signs, bulbs and truck, whether it is awake yet or not', () => {
    const g = shopGlow('com-3-g/nightlife-0t2z', () => false)!;
    expect(g).toBe(shopGlow('com-3-g/nightlife-0t2', () => false));
    expect(g.tubes.length).toBeGreaterThan(1);
    expect(g.bulbs.length).toBeGreaterThan(8);
    expect(g.truck).not.toBeNull();
    expect(g.pools.length).toBeGreaterThan(2);
  });

  it('leaves plain shops and homes alone, and repaints no people where the club has its line', () => {
    for (const id of ['com-3-g', 'com-3-g/2', 'res-3-b/hipster-1', 'res-1/2/0/0.8']) expect(shopGlow(id, () => false), id).toBeNull();
    expect(shopGlow('com-2-d/nightlife-1', () => false)!.lit).toBeNull();
    expect(shopGlow('com-3-g/nightlife-0', () => true)!.lit).toBeNull();
  });
});

describe('whole windows', () => {
  it('lights a broken shop front as one, and leaves no broken panes on a shop', () => {
    for (const id of Object.keys(CLAY_SPRITE_DATA).filter((q) => q.startsWith('com-'))) {
      const d = nightDesign(id)!;
      expect(d.panes.every((p) => p.length === 1), id).toBe(true);
      expect(d.front === null, id).toBe(d.frontFrom === d.panes.length);
    }
    expect(nightDesign('com-3-e')!.front).not.toBeNull();
    expect(nightDesign('com-2-d')!.front).toBeNull();
  });

  it('switches a shop front on and off all at once', () => {
    const l = chunkLights(world(), 0, 0, [{ ...tower(5, 6), id: 'com-3-e' }], false), d = nightDesign('com-3-e')!;
    const slices = [...l.pane.keys()].filter((q) => l.item[q] >= 0 && l.pane[q] >= d.frontFrom);
    expect(slices.length).toBe(d.panes.length - d.frontFrom);
    expect(new Set(slices.map((q) => `${l.on[q]}-${l.off[q]}`)).size).toBe(1);
  });

  it('knows the art of every special light, and leaves the film studio nearly dark', () => {
    for (const id of LANDMARKS_LIT) expect(landmarkGlow(id, 5), id).not.toBeNull();
    expect(landmarkGlow('landmarks/uniformal-studios', 6)).toBeNull();
    expect(nightDesign('landmarks/uniformal-studios')!.share).toBeLessThan(0.15);
  });
});

describe('car lights', () => {
  const ctx = (drawn: number[][]) => ({
    globalAlpha: 1, globalCompositeOperation: 'source-over', getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), setTransform: () => undefined,
    drawImage: (...a: unknown[]) => { drawn.push(a.slice(1) as number[]); },
  }) as unknown as CanvasRenderingContext2D;
  const open = (roof = Infinity) => ({ ox: 0, oy: 0, roofs: new Float32Array(1024).fill(roof), deckRoofs: new Float32Array(1024).fill(Infinity) }) as unknown as ReturnType<typeof chunkLights>;

  const canvas = () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (_, k) => k === 'createRadialGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined, set: () => true }) });
  beforeEach(() => { vi.stubGlobal('document', { createElement: canvas }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows none for a car behind a roof, or where nothing is known of the place', () => {
    const drawn: number[][] = [], l = new CarLights();
    l.add(3.5, 3.6, 0, false, false, false);
    l.draw(ctx(drawn), 0, 0, 48, 1, 800, 600, () => open(3.2)); expect(drawn.length).toBe(0);
    l.draw(ctx(drawn), 0, 0, 48, 1, 800, 600, () => null); expect(drawn.length).toBe(0);
    l.draw(ctx(drawn), 0, 0, 48, 1, 800, 600, () => open()); expect(drawn.length).toBe(1);
  });

  it('gives every car on screen its lights, however many there are, or none at all from too far out', () => {
    const drawn: number[][] = [], l = new CarLights();
    for (let k = 0; k < 5000; k++) l.add(3.5, 3.5, 0, false, k % 2 === 0, false);
    l.add(300.5, 3.5, 0, false, false, false);   // off screen
    l.draw(ctx(drawn), 0, 0, 48, 1, 800, 600, () => open()); expect(drawn.length).toBe(5000);
    l.draw(ctx(drawn), 0, 0, CAR_LIGHTS_FROM, 1, 800, 600, () => open()); expect(drawn.length).toBe(5000);
  });

  it('notes the roofs in front of a road, and an open road as open', () => {
    const w = world(), W = w.grid.width;
    w.layers.roadClass[5 * W + 5] = 1;
    const at = (l: ReturnType<typeof chunkLights>) => Math.min(...l.roofs.slice((5 * 16 + 5) * 4, (5 * 16 + 5) * 4 + 4));
    expect(at(chunkLights(w, 0, 0, [], false))).toBeGreaterThanOrEqual(6);
    expect(at(chunkLights(w, 0, 0, [tower(5, 6)], false))).toBeLessThan(5.5);
  });
});

describe('lights made ahead', () => {
  it('are kept when the map piece is only drawn again, and read again when it shows something else', () => {
    const n = new NightLights(), chunks = (n as unknown as { chunks: Map<number, { stale: boolean; paint: number | null }> }).chunks;
    const c = { stale: false, paint: 7 };
    chunks.set(3, c);
    n.painted(3, 7); expect(c.stale).toBe(false);
    n.painted(3, 8); expect(c.stale).toBe(true); expect(c.paint).toBe(8);
    n.painted(99, 1);   // a piece whose lights were never read
  });
});

describe('the coarse picture', () => {
  it('knows a lit home from a dark, an empty and an abandoned one, and lamps from the road between', () => {
    const w = world(), W = w.grid.width, L = w.layers, name = (x: number, y: number) => KINDS[kindAt(w, x, y)];
    for (let x = 20; x < 30; x++) L.roadClass[20 * W + x] = 1;
    expect([name(22, 20), name(23, 20)]).toEqual(['lamp', 'road']);
    const i = 21 * W + 22;
    L.zone[i] = 1; expect(name(22, 21)).toBe('none');
    L.devLevel[i] = 2; L.power[i] = 1; expect(name(22, 21)).toBe('home');
    L.power[i] = 0; expect(name(22, 21)).toBe('none');
    L.power[i] = 1; L.abandoned[i] = 1; expect(name(22, 21)).toBe('none');
    expect(name(-1, 5)).toBe('none');
  });

  it('makes one picture a frame, those in view first, and then rests', () => {
    let made = 0;
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ createImageData: (a: number, b: number) => ({ data: new Uint8ClampedArray(a * b * 4) }), putImageData: () => { made++; } }) }) });
    const c = new CoarseLights(), w = world(), go = () => c.prepare(w, 0, 0, 10, 10, 12, 1, false);
    expect(go()).toBe(false); expect(made).toBe(1);
    for (let k = 0; k < 20; k++) go();
    expect(made).toBeLessThanOrEqual(4);
    vi.unstubAllGlobals();
  });
});

describe('hotels and student houses', () => {
  it('lights a hotel by its sign, a student house by its string, and nothing else there', () => {
    expect(townGlow('com-3-c/tourist-4z')?.paint).toBeTypeOf('function');
    expect(townGlow('com-3-g/tourist-1t0z')).not.toBeNull();
    expect(townGlow('com-3-b/tourist-4z')).toBeNull();
    expect(townGlow('com-3-c')).toBeNull();
    const g = townGlow('res-1/student-2--1')!;
    expect(g.bulbs.length).toBe(6);
    for (const b of g.bulbs) { expect(b.x).toBeGreaterThan(0); expect(b.x).toBeLessThan(1); expect(b.y).toBeLessThan(1); }
  });

  it('hides the glass behind a stall, where one stands', () => {
    expect(stallBoxes('com-3-c/tourist-2sz').length).toBe(1);
    expect(stallBoxes('com-3-c/tourist-2z')).toEqual([]);   // no stall on this lot
    expect(stallBoxes('com-3-c/nightlife-2')).toEqual([]);
  });
});
