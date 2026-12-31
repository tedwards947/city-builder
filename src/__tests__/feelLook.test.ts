// Which designs lots take on by their place's feel (render/clay/feelLook.ts): look only, slow, and never flickering.
import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { FEELS, peopleMap, settlePeople } from '../sim/people';
import { feelDesigns, feelLookAt, feelLookVersion, inNightlife, updateFeelLooks } from '../render/clay/feelLook';
import { DUSK, pavedRows, tintPaving } from '../render/clay/nightPaving';
import { HOTELS } from '../render/clay/tourProps';
import { CLAY_SPRITE_DATA } from '../render/clay/claySpriteData';
import { ROAD_STREET, TERRAIN_GRASS, ZONE_C, ZONE_R } from '../sim/constants';

const DAY = BALANCE.ticksPerDay, HIP = FEELS.indexOf('hipster'), NIGHT = FEELS.indexOf('nightlife');
/** Homes and shops at level 3 on 64 × 64, with every place set to one feel. */
function block(feel: number): World {
  const w = new World(64, 64, 3);
  w.layers.terrain.fill(TERRAIN_GRASS);
  for (let y = 8; y < 56; y++) for (let x = 8; x < 56; x++) {
    if (y % 5 === 0) { w.setRoad(x, y, ROAD_STREET); continue; }
    w.setZone(x, y, x % 9 < 6 ? ZONE_R : ZONE_C);
    w.layers.devLevel[w.grid.idx(x, y)] = 3;
  }
  w.stats.population = 50_000; w.invalidateIndex();
  settlePeople(w);
  paintFeel(w, feel);
  return w;
}
const paintFeel = (w: World, feel: number, half = false): void => {
  const m = peopleMap(w)!;
  for (let q = 0; q < m.feel.length; q++) if (m.feel[q] !== 255) { m.feel[q] = half && q % m.cols >= 8 ? 0 : feel; m.strength[q] = 255; }
};
const looks = (w: World): (string | null)[] => Array.from({ length: 64 * 64 }, (_, i) => feelLookAt(w, i));
const days = (w: World, n: number, each?: () => void): void => { for (let k = 0; k < n * DAY; k++) { w.tick++; updateFeelLooks(w, () => {}); each?.(); } };

describe('nightlife paving', () => {
  const shops = (w: World): number[] => Array.from(w.layers.zone.keys()).filter((i) => w.layers.zone[i] === ZONE_C && w.layers.devLevel[i] > 0);
  it('every shop of a nightlife place has it, dressed or not; no home and no other place does', () => {
    const w = block(NIGHT);
    updateFeelLooks(w, () => {});
    const all = new Set(shops(w));
    expect(shops(w).some((i) => feelLookAt(w, i) === null)).toBe(true);
    for (let i = 0; i < 64 * 64; i++) expect(inNightlife(w, i)).toBe(all.has(i));
    const other = block(HIP);
    updateFeelLooks(other, () => {});
    expect(shops(other).some((i) => inNightlife(other, i))).toBe(false);
  });

  it('comes only once the place has held, and is redrawn then', () => {
    const w = block(0);
    updateFeelLooks(w, () => {});
    const lit = (): number => shops(w).filter((i) => inNightlife(w, i)).length;
    for (let k = 0; k < 6; k++) { paintFeel(w, k % 2 ? 0 : NIGHT); days(w, 10); }
    expect(lit()).toBe(0);
    paintFeel(w, NIGHT); days(w, 45);
    expect(lit()).toBe(shops(w).length);
  });

  it('tints the grey paving round the building, not the building, its white wall or the grass', () => {
    const w = 20, d = new Uint8ClampedArray(w * w * 4);
    const put = (x: number, y: number, c: number[]): void => d.set([...c, 255], (y * w + x) * 4);
    const at = (x: number, y: number): number[] => [...d.slice((y * w + x) * 4, (y * w + x) * 4 + 3)];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) put(x, y, x < 3 ? [90, 170, 70] : x > 7 && x < 14 && y > 4 && y < 14 ? (y < 9 ? [250, 250, 250] : [150, 150, 150]) : [200, 200, 204]);
    tintPaving(d, w, 0, 0, w - 1, w - 1);
    expect(at(5, 5)).toEqual([200 * DUSK[0], 200 * DUSK[1], 204].map(Math.round));
    expect(at(10, 6)).toEqual([250, 250, 250]);
    expect(at(10, 11)).toEqual([150, 150, 150]);
    expect(at(1, 5)).toEqual([90, 170, 70]);
  });

  it('leaves a building as grey as its paving alone, and reaches the back of a lot two deep', () => {
    const w = 10, d = new Uint8ClampedArray(w * w * 4).fill(200);
    for (let i = 3; i < d.length; i += 4) d[i] = 255;
    expect(tintPaving(d, w, 0, 0, w - 1, w - 1, DUSK, [[3, 3, 6, 6]])).toBe(84);
    expect(d[(4 * w + 4) * 4]).toBe(200);
    expect(pavedRows('com-3', 200, 100)[0]).toBe(112);
    expect(pavedRows('pairs/c-tall-a-wealthy', 200, 100)[0]).toBe(12);
    expect(pavedRows('pairs/c-wide-a', 200, 100)[0]).toBe(162);
  });
});

describe('designs by feel', () => {
  it('does nothing while people are not running', () => {
    const w = new World(32, 32, 1);
    updateFeelLooks(w, () => { throw new Error('nothing may be redrawn'); });
    expect(feelDesigns(w, 40)).toBeUndefined();
    expect(feelLookAt(w, 40)).toBeNull();
  });

  it('most lots take the look at once on a loaded city, the rest keep their own; only real designs of their level', () => {
    const w = block(NIGHT);
    updateFeelLooks(w, () => {});
    let lots = 0, taken = 0;
    looks(w).forEach((f, i) => {
      if (!w.layers.devLevel[i]) { expect(f).toBeNull(); return; }
      lots++; if (f) taken++;
      for (const id of feelDesigns(w, i) ?? []) { expect(CLAY_SPRITE_DATA[id], id).toBeDefined(); expect(id).toMatch(/^(res|com)-3/); }
    });
    expect(taken / lots).toBeGreaterThan(0.6);
    expect(taken / lots).toBeLessThan(0.82);
  });

  it('a feel that comes and goes changes nothing; one that stays turns the street lot by lot', () => {
    const w = block(0);
    updateFeelLooks(w, () => {});
    expect(looks(w).every((f) => f === null)).toBe(true);
    for (let k = 0; k < 6; k++) { paintFeel(w, k % 2 ? 0 : HIP); days(w, 10); }
    expect(feelLookVersion(w)).toBe(0);
    paintFeel(w, HIP);
    let before = 0, most = 0;
    days(w, 45, () => { const v = feelLookVersion(w); most = Math.max(most, v - before); before = v; });
    const changed = looks(w).filter(Boolean).length;
    expect(changed).toBeGreaterThan(800);
    expect(feelLookVersion(w)).toBe(changed);          // each lot changed once
    expect(most).toBeLessThan(changed / 20);           // never the whole street in a tick
    days(w, 60);
    expect(feelLookVersion(w)).toBe(changed);          // and then holds
  });

  it('a rebuilt lot chooses at once; a merged shop keeps its building and takes the feel for its front only', () => {
    const w = block(0), L = w.layers;
    updateFeelLooks(w, () => {});
    paintFeel(w, NIGHT);
    const lots = Array.from(L.devLevel.keys()).filter((i) => L.devLevel[i] === 3);
    for (const i of lots.slice(0, 400)) L.devLevel[i] = 2;
    days(w, 2);
    const shops = lots.slice(0, 400).filter((i) => L.zone[i] === ZONE_C);
    expect(shops.filter((i) => feelLookAt(w, i)).length / shops.length).toBeGreaterThan(0.6);
    expect(lots.slice(400).some((i) => feelLookAt(w, i))).toBe(false);
    for (const i of shops) L.lot[i] = 1;
    const homes = lots.slice(0, 400).filter((i) => L.zone[i] === ZONE_R);
    for (const i of homes) L.lot[i] = 1;
    days(w, 2);
    expect(shops.filter((i) => feelLookAt(w, i) === 'nightlife').length / shops.length).toBeGreaterThan(0.6);
    expect([...shops, ...homes].some((i) => feelDesigns(w, i))).toBe(false);
    expect(homes.some((i) => feelLookAt(w, i))).toBe(false);
    paintFeel(w, FEELS.indexOf('college')); days(w, 45);   // a feel with nothing to stand on a merged lot's front
    expect(shops.some((i) => feelLookAt(w, i))).toBe(false);
  });

  it('on a post-gentrified street no design has its own like nearby, and no two glass-topped ones are neighbours', () => {
    const w = block(FEELS.indexOf('gentrified')), W = w.grid.width, at = new Map<number, string>();
    days(w, 2);
    w.layers.zone.forEach((_, i) => { const d = feelDesigns(w, i); if (d) { expect(d).toHaveLength(1); at.set(i, d[0]); } });
    expect(at.size).toBeGreaterThan(50);
    for (const [i, id] of at) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx || dy) expect(at.get(i + dy * W + dx)).not.toBe(id);
      if (id.includes('loft')) for (const j of [i - 1, i + 1, i - W, i + W]) expect(at.get(j) ?? '').not.toContain('loft');
    }
    expect([...at.values()].filter((id) => id.includes('loft')).length / at.size).toBeLessThan(0.4);
  });

  it('on a tourist strip one dressed shop in five is a hotel, never two side by side or straight across a street, and no other design takes over', () => {
    const w = block(FEELS.indexOf('tourist')), W = w.grid.width, L = w.layers, hotels = new Set<number>(), others = new Map<string, number>();
    days(w, 2);
    const shops = Array.from(L.zone.keys()).filter((i) => L.zone[i] === ZONE_C && feelDesigns(w, i));   // the ones in the look
    for (const i of shops) {
      const d = feelDesigns(w, i)!;
      if (d.every((id) => HOTELS[id])) hotels.add(i); else { expect(d).toHaveLength(1); expect(HOTELS[d[0]]).toBeUndefined(); others.set(d[0], (others.get(d[0]) ?? 0) + 1); }
    }
    expect(hotels.size / shops.length).toBeGreaterThan(0.15);
    expect(hotels.size / shops.length).toBeLessThan(0.25);
    // Side by side, corner to corner, and straight across a street of one or two tiles.
    for (const i of hotels) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1], [2, 0], [0, 2], [3, 0], [0, 3]]) expect(hotels.has(i + dy * W + dx), `${dx},${dy}`).toBe(false);
    expect(others.size).toBe(4);
    expect(Math.max(...others.values()) / shops.length).toBeLessThan(0.27);
  });

  it('in a suburb every level 1 or 2 home is a detached house, the same one as it goes up', () => {
    const w = block(FEELS.indexOf('suburb')), L = w.layers, homes = Array.from(L.zone.keys()).filter((i) => L.zone[i] === ZONE_R);
    const base = (i: number): string => { const d = feelDesigns(w, i)!; return d[L.visualVariant[i] % d.length]; };
    const at = (level: number, nicer: number): string[] => {
      for (const i of homes) { L.devLevel[i] = level; w.house[i] = nicer; }
      days(w, 2);
      return homes.map((i) => { expect(feelLookAt(w, i)).toBe('suburb'); return base(i); });
    };
    const one = at(1, 0);
    expect(new Set(one).size).toBe(5);
    expect(one.every((id) => /^res-1(-[b-e])?$/.test(id))).toBe(true);
    expect(at(2, 0)).toEqual(one);
    expect(at(2, 1)).toEqual(one);
  });

  it('every feel with a look has real designs of the lot\'s own level (detached houses in a suburb or a college town); bougie and post-gentrified share none', () => {
    const w = block(0), L = w.layers, used: Record<string, Set<string>> = {};
    for (const [f, feel] of FEELS.entries()) {
      const set = used[feel] = new Set<string>();
      for (const level of [1, 2, 3]) {
        for (let i = 0; i < L.zone.length; i++) if (L.zone[i]) L.devLevel[i] = level;
        paintFeel(w, f); days(w, 2);   // rebuilt, so they choose at once
        for (let i = 0; i < L.zone.length; i++) if (L.zone[i] && feelLookAt(w, i) === feel) for (const id of feelDesigns(w, i)!) {
          expect(CLAY_SPRITE_DATA[id], id).toBeDefined();
          expect(id.slice(0, 5), feel).toBe((feel === 'suburb' || (feel === 'college' && level < 3)) && L.zone[i] === ZONE_R ? 'res-1' : `${L.zone[i] === ZONE_R ? 'res' : 'com'}-${level}`);
          set.add(id);
        }
      }
      expect(set.size > 0, feel).toBe(feel !== 'everyday' && feel !== 'industrial');
    }
    expect([...used.bougie].filter((id) => used.gentrified.has(id))).toEqual([]);
  });

  it('the edge of a feel is mixed', () => {
    const w = block(0);
    paintFeel(w, HIP, true);                           // the west half, up to x = 32
    updateFeelLooks(w, () => {});
    const share = (x0: number, x1: number): number => {
      let n = 0, on = 0;
      for (let y = 8; y < 56; y++) for (let x = x0; x < x1; x++) { const i = y * 64 + x; if (w.layers.devLevel[i]) { n++; if (feelLookAt(w, i)) on++; } }
      return on / n;
    };
    expect(share(20, 28)).toBeGreaterThan(0.6);
    expect(share(30, 32)).toBeGreaterThan(0.3); expect(share(30, 32)).toBeLessThan(share(20, 28));
    expect(share(32, 34)).toBeGreaterThan(0.05); expect(share(32, 34)).toBeLessThan(share(30, 32));
    expect(share(35, 56)).toBe(0);
  });
});
