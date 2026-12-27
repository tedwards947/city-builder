// The quest log redraws an event card only when its signature changes (ui/RequestLog.ts), so everything the card shows
// has to move the signature, with the clock stopped too.

import { describe, it, expect } from 'vitest';
import { fairCardSig } from '../ui/FairCard';
import { marathonCardSig } from '../ui/MarathonCard';
import { World } from '../sim/World';
import { registerBigEvent, setBigEventDebug, type BigEventState } from '../sim/bigEvents';
import { FAIR_DEF, fairSiteOpen } from '../sim/countyFair';
import { MARATHON_DEF } from '../sim/marathon';
import { addDraftPoint, drawnRoute } from '../sim/marathonDraw';
import { ROAD_STREET, BUILDING_STATION } from '../sim/constants';
import { landWorld } from './pcTestWorld';

function city(): World {
  registerBigEvent(FAIR_DEF);
  registerBigEvent(MARATHON_DEF);
  setBigEventDebug(true);
  const w = new World(64, 64, 1);
  w.stats.population = 100_000;
  return w;
}
/** Roads every fifth row: no open 6×6 is left. */
const rows = (w: World, road: number) => { for (let y = 0; y < w.grid.height; y += 5) for (let x = 0; x < w.grid.width; x++) w.setRoad(x, y, road); };

describe('an event card is redrawn when what it shows changes', () => {
  it('the fair offer: the "no open site" warning goes as soon as a site is cleared', () => {
    const w = city();
    rows(w, ROAD_STREET);
    expect(fairSiteOpen(w)).toBe(false);
    const before = fairCardSig(w);
    for (let x = 0; x < w.grid.width; x++) w.setRoad(x, 10, 0);
    expect(fairSiteOpen(w)).toBe(true);
    expect(fairCardSig(w)).not.toBe(before);
  });

  it('the marathon offer while the fair is on: its price and lasting medal', () => {
    const w = city();
    w.bigEvent = { kind: 'fair', phase: 'running', tallies: [], session: 0 } as unknown as BigEventState;
    const before = marathonCardSig(w);
    w.bigEventLog.marathon = { tick: 0, medal: 'gold', held: 1 };
    expect(marathonCardSig(w)).not.toBe(before);
    const then = marathonCardSig(w);
    w.stats.population = 400_000;
    expect(marathonCardSig(w)).not.toBe(then);
  });

  it('the marathon offer: the drafted route\'s summary, when one of its roads is bulldozed', () => {
    city();
    const w = landWorld(64);   // roads that join the map's edge, as a route needs
    w.stats.population = 100_000;
    for (let k = 10; k <= 50; k++) { w.setRoad(k, 10, ROAD_STREET); w.setRoad(k, 50, ROAD_STREET); w.setRoad(10, k, ROAD_STREET); w.setRoad(50, k, ROAD_STREET); }
    for (const [x, y] of [[10, 10], [50, 10], [50, 50], [10, 50]]) expect(addDraftPoint(w, y * 64 + x)).toMatchObject({ ok: true });
    const was = drawnRoute(w)!;
    const before = marathonCardSig(w);
    w.setRoad(30, 10, 0);
    expect(drawnRoute(w)).not.toEqual(was);
    expect(marathonCardSig(w)).not.toBe(before);
  });

  it('a marathon being prepared, clock stopped: the station hint and the finish', () => {
    const w = city();
    w.bigEvent = { kind: 'marathon', phase: 'preparing', deadlineTick: 1000, session: 0, tallies: [], medal: null } as unknown as BigEventState;
    const before = marathonCardSig(w);
    expect(w.placeBuilding(20, 20, BUILDING_STATION, 0)).toBe(true);
    expect(marathonCardSig(w)).not.toBe(before);
  });
});
