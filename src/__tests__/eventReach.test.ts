// The stadium event's reach is judged on UNCONGESTED travel time (MarketDef.reachUncongested; the owner's
// island stadium, 2026-12-10). Judged on the congested time, a crowd that shares one way in pushed every home
// past the reach at once: nobody set out on the next pass, the way emptied, and it began again, so the stadium
// was full on about one pass in ten.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { MARKET_DEFS, type MarketDef } from '../sim/TrafficData';
// These towns were laid out round the 4×4 stadium, so they build the small one (it is what older saves hold); the
// events are the same for either size. The 6×6 one's placement and its events hookup are in stadiumSize.test.ts.
import { BUILDING_STADIUM_SMALL as BUILDING_STADIUM, ROAD_STREET, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { newEventClock } from '../sim/eventDays';
import { levelWeight } from '../sim/lots';
import { landWorld } from './pcTestWorld';

const EV = BALANCE.leisure.event;
const LE = BALANCE.leisure as unknown as { gateways: Record<number, number> };
const shipped = { event: JSON.parse(JSON.stringify(EV)), gateways: { ...LE.gateways } };
const eventDef = MARKET_DEFS.find((d) => d.key === 'event') as MarketDef;
const FLOW = BALANCE.transit.flowInterval, START = 800, ROW = 30;

afterEach(() => { Object.assign(EV, JSON.parse(JSON.stringify(shipped.event))); LE.gateways = { ...shipped.gateways }; eventDef.reachUncongested = true; });

/**
 * A street along y = 30, the stadium north of it with its plaza on the street at x = 61, 62, and two groups of
 * level-3 homes south of the street: NEAR (x 30–39: 22 to 31 tiles from the plaza) and FAR (x 5–14: 47 to 56).
 * With a reach of 40, only the near homes are within it on an empty street.
 */
function town(): { w: World; transit: TransitSystem; nearTrips: number } {
  LE.gateways = {};
  Object.assign(EV, { reach: 40, seats: 100000, touristFans: 0 });
  const w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
  const home = (x: number) => { const i = w.grid.idx(x, ROW + 1); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; };
  for (let x = 30; x <= 39; x++) home(x);
  for (let x = 5; x <= 14; x++) home(x);
  expect(w.placeBuilding(60, 25, BUILDING_STADIUM)).toBe(true);
  w.eventClock = newEventClock(START);
  return { w, transit: new TransitSystem(), nearTrips: 10 * levelWeight(3) * EV.fansPerLevel };
}
/** The fans who set out on each of `passes` traffic passes at the event's peak. */
function peakDemand(w: World, transit: TransitSystem, passes: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < passes; k++) {
    w.tick = START + EV.ramp + FLOW * (k + 1);
    transit.update(w);
    out.push(w.traffic!.event.field.demand);
  }
  return out;
}

describe("the stadium event's reach", () => {
  it('is judged on uncongested time: the near homes set out on every pass, however jammed their street; the far homes never', () => {
    Object.assign(EV, { fansPerLevel: 40 });                    // a crowd that jams a street (capacity 20) many times over
    const { w, transit, nearTrips } = town();
    Object.assign(EV, { fansPerLevel: 40 });
    const demand = peakDemand(w, transit, 30);
    const near = 10 * levelWeight(3) * 40;
    void nearTrips;
    for (const d of demand) expect(d).toBeCloseTo(near, 3);     // the same crowd every pass: never zero, never the far homes
    expect(w.traffic!.event.field.stranded).toBeCloseTo(near, 3);   // the far homes' fans (as many again) stay home
    // The street is jammed all the same: the congested time from the near homes is far past the reach.
    expect(w.traffic!.event.field.dist[w.grid.idx(35, ROW)]).toBeGreaterThan(40);
  });

  it('judged on the congested time (the old rule) the same crowd pushes itself out of reach and stays home', () => {
    eventDef.reachUncongested = false;
    Object.assign(EV, { fansPerLevel: 40 });
    const { w, transit } = town();
    Object.assign(EV, { fansPerLevel: 40 });
    const demand = peakDemand(w, transit, 30);
    expect(demand.filter((d) => d === 0).length).toBeGreaterThan(20);   // most passes nobody sets out, though every near home is within reach on an empty street
  });

  it('on a quiet street the two rules agree', () => {
    const a = town(), free = peakDemand(a.w, a.transit, 12);
    eventDef.reachUncongested = false;
    const b = town(), congested = peakDemand(b.w, b.transit, 12);
    expect(free).toEqual(congested);
    expect(free.at(-1)).toBeCloseTo(a.nearTrips, 4);
  });
});
