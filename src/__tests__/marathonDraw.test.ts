// The marathon's drawn route (sim/marathonDraw.ts): points joined into a loop by the route rules, the reasons for a
// refusal, length and scenery, the prize, the draft with undo, Suggest, the bid and saving. Debug-only event.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { ROAD_AVENUE, ROAD_STREET, ZONE_R, ZONE_C, ZONE_I, BUILDING_HOSPITAL, BUILDING_PARK, BUILDING_MID_PARK, TERRAIN_WATER, RAIL_GROUND } from '../sim/constants';
import { bidBigEvent, bigEventDef, setBigEventDebug, tickBigEvents } from '../sim/bigEvents';
import { MARATHON, marathonView, setMarathonChoosing, lengthMult, sceneryMult, routePrize, loadMult, drawnPrize, busyMult } from '../sim/marathon';
import { MARATHON_DRAW, joinPoints, snapPoint, addDraftPoint, moveDraftPoint, removeDraftPoint, undoDraft, clearDraft, clearDraftPoints, canUndoDraft, setDraftDrag, setDraftFlash, draftPoints, drawnRoute, suggestDraft, sizeOfLength } from '../sim/marathonDraw';
import { findMarathonRoutes, MARATHON_ROUTES, routeContext, courseScenery, courseBusy, thinLoop, isThinLoop, NECK_DRAWN } from '../sim/marathonRoutes';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const SIZE = 96, STEP = 12;
let w: World;
let transit: TransitSystem;

/** Avenues every STEP tiles (6, 18, … 90) both ways; homes west, shops north-east, industry south-east. */
function town(pop = MARATHON.minPopulation): void {
  w = landWorld(SIZE);
  for (let k = 6; k <= 90; k += STEP) for (let t = 6; t <= 90; t++) { w.setRoad(k, t, ROAD_AVENUE); w.setRoad(t, k, ROAD_AVENUE); }
  for (let y = 7; y < 90; y++) for (let x = 7; x < 90; x++) {
    const onEdge = (x - 6) % STEP === 1 || (x - 6) % STEP === STEP - 1 || (y - 6) % STEP === 1 || (y - 6) % STEP === STEP - 1;
    if (!onEdge || w.layers.roadClass[w.grid.idx(x, y)] !== 0) continue;
    const i = w.grid.idx(x, y);
    w.layers.zone[i] = x < 48 ? ZONE_R : (y < 48 ? ZONE_C : ZONE_I);
    w.layers.devLevel[i] = 2;
  }
  w.stats.population = pop;
  w.budget.money = 10_000_000;
  w.budget.politicalCapital = 1000;
  w.tick = 80;
  transit = new TransitSystem();
}
function run(n: number): void { for (let k = 0; k < n; k++) { w.tick++; transit.update(w); tickBigEvents(w); } }
const at = (x: number, y: number) => w.grid.idx(x, y);
/** The four corners of a square of avenues from (x, y), `n` blocks a side, clockwise. */
const square = (x: number, y: number, n: number) => [at(x, y), at(x + n * STEP, y), at(x + n * STEP, y + n * STEP), at(x, y + n * STEP)];

// Live since 2026-12-27: no ?debug=true needed.
beforeEach(() => setBigEventDebug(false));
afterEach(() => setBigEventDebug(false));

describe('marathon: districts cut apart', () => {
  /** Track along row 45: the avenues cross it on the level, so no route gets over. North is the smaller part. */
  function river(): void {
    town();
    for (let x = 0; x < SIZE; x++) w.layers.rail[at(x, 45)] |= RAIL_GROUND;
    transit = new TransitSystem();
  }

  it('runs over a bridge like any road', () => {
    town();
    for (let x = 0; x < SIZE; x++) for (let y = 43; y <= 47; y++) { w.layers.terrain[at(x, y)] = TERRAIN_WATER; w.setRoad(x, y, 0); }
    for (const x of [30, 54]) for (let y = 43; y <= 47; y++) w.setRoad(x, y, ROAD_AVENUE);
    const r = joinPoints(w, [at(30, 30), at(54, 30), at(54, 54), at(30, 54)]);
    expect(r.ok).toBe(true);
    expect(r.tiles).toContain(at(30, 45));
    expect(snapPoint(w, at(30, 45))).toEqual({ tile: at(30, 45) });
  });

  it('takes a route on either side, chosen by the first point, and says why the two can\'t be joined', () => {
    river();
    const c = routeContext(w)!;
    const north = [at(18, 6), at(42, 6), at(42, 30), at(18, 30)], south = at(30, 66);
    expect(c.part[north[0]]).not.toBe(c.part[south]);
    expect(joinPoints(w, north).ok).toBe(true);
    expect(joinPoints(w, [at(18, 54), at(42, 54), at(42, 78), at(18, 78)]).ok).toBe(true);
    expect(joinPoints(w, [north[0], south])).toMatchObject({ ok: false, refusal: 'across', refusedPoint: 1 });
    expect(addDraftPoint(w, north[0]).ok).toBe(true);
    expect(addDraftPoint(w, south)).toEqual({ ok: false, refusal: 'across' });
    expect(snapPoint(w, at(6, 45))).toEqual({ refusal: 'crossing' });
    clearDraft(w);
    // The only point moves where it likes.
    addDraftPoint(w, north[0]);
    expect(moveDraftPoint(w, 0, south).ok).toBe(true);
    clearDraft(w);
  });

  it('keeps the finder to the biggest piece', () => {
    river();
    const c = routeContext(w)!;
    for (const r of findMarathonRoutes(w)) for (const t of r.tiles) expect(c.part[t]).toBe(c.main);
  });

  it('looks for a replacement on the chosen piece before the biggest', () => {
    river();
    const c = routeContext(w)!, north = at(18, 6);
    const routes = findMarathonRoutes(w, [north]);
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) for (const t of r.tiles) expect(c.part[t]).toBe(c.part[north]);
  });

  it('says a stretch too small for a loop is that, not cut off from the city', () => {
    town();
    // A short street of its own past a level crossing.
    for (let y = 91; y < SIZE; y++) w.setRoad(54, y, ROAD_AVENUE);
    w.layers.rail[at(54, 91)] |= RAIL_GROUND;
    expect(snapPoint(w, at(54, 93))).toEqual({ refusal: 'small' });
  });
});

describe('marathon: the drawn route', () => {
  it('joins the points into a closed loop by the quickest way, from the first point', () => {
    town();
    const pts = square(6, 6, 2);
    const r = joinPoints(w, pts);
    expect(r.ok).toBe(true);
    expect(r.length).toBe(4 * 2 * STEP);                                   // round the square's edge
    expect(r.tiles[0]).toBe(pts[0]);
    expect(new Set(r.tiles).size).toBe(r.tiles.length);                     // no tile twice
    for (let k = 0; k < r.tiles.length; k++) {                              // each tile beside the next, the last beside the first
      const a = r.tiles[k], b = r.tiles[(k + 1) % r.tiles.length];
      expect(Math.abs(a % SIZE - b % SIZE) + Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE))).toBe(1);
    }
    for (const p of pts) expect(r.tiles).toContain(p);
    expect(r.size).toBe(sizeOfLength(r.length));
    expect(r.size).toBe('medium');
  });

  it('says why a point or loop is refused, and where', () => {
    town();
    // Too short and too long: the whole loop.
    expect(joinPoints(w, square(6, 6, 1))).toMatchObject({ ok: false, refusal: 'short', refusedAt: [] });
    expect(joinPoints(w, square(6, 6, 7))).toMatchObject({ ok: false, refusal: 'long' });
    expect(MARATHON_DRAW.lengthMin).toBeGreaterThan(4 * STEP);
    // One point is not a loop.
    expect(joinPoints(w, [at(6, 6)]).refusal).toBe('fewPoints');
    // By a hospital's door.
    expect(w.placeBuilding(43, 43, BUILDING_HOSPITAL)).toBe(true);
    const door = w.buildingAccessRoads(43, 43)[0];
    const r = joinPoints(w, [door, at(66, 6), at(66, 30)]);
    expect(r).toMatchObject({ ok: false, refusal: 'service', refusedAt: [door], refusedPoint: 0 });
    // A street off the main network.
    for (let x = 60; x <= 64; x++) w.setRoad(x, 2, ROAD_STREET);
    expect(joinPoints(w, [at(62, 2), at(66, 30), at(90, 30)]).refusal).toBe('apart');
    // A dead end: in and out the same way would use its tiles twice, so no loop passes it.
    for (let x = 1; x <= 5; x++) w.setRoad(x, 30, ROAD_STREET);
    expect(joinPoints(w, [at(1, 30), at(30, 30), at(30, 54)])).toMatchObject({ ok: false, refusal: 'deadEnd', refusedAt: [at(1, 30)], refusedPoint: 0 });
    expect(snapPoint(w, at(3, 30))).toEqual({ refusal: 'deadEnd' });
    // A loop of streets off the grid, joined to it by one street: a point on it needs that street twice.
    for (let y = 30; y <= 40; y++) { w.setRoad(92, y, ROAD_STREET); w.setRoad(95, y, ROAD_STREET); }
    for (let x = 92; x <= 95; x++) { w.setRoad(x, 30, ROAD_STREET); w.setRoad(x, 40, ROAD_STREET); }
    w.setRoad(91, 35, ROAD_STREET);
    const lobe = joinPoints(w, [at(95, 35), at(66, 30), at(66, 54)]);
    expect(lobe).toMatchObject({ ok: false, refusal: 'crosses' });
    // The whole leg that has no way of its own, in order from its point to the next.
    const leg = lobe.refusedAt!;
    expect(leg).toContain(at(91, 35));
    for (let k = 1; k < leg.length; k++) expect(Math.abs(leg[k] % SIZE - leg[k - 1] % SIZE) + Math.abs(Math.floor(leg[k] / SIZE) - Math.floor(leg[k - 1] / SIZE))).toBe(1);
    expect(lobe.tiles.length).toBeGreaterThan(0);                          // the legs joined so far, to draw
  });

  it('joins points tapped in an order that crosses itself when another order of legs avoids it', () => {
    town();
    // Round a block clockwise, then a point back by the start: leg 0 first would wall the closing leg in.
    const r = joinPoints(w, [at(6, 6), at(30, 6), at(30, 30), at(6, 30), at(18, 6)]);
    expect(r.refusal === undefined || r.refusal !== 'noWay').toBe(true);
    // Allowed: a loop two streets a block apart, out along one and back along the next (the area rule is the finder's only).
    for (let x = 6; x <= 42; x++) w.setRoad(x, 9, ROAD_STREET);
    w.setRoad(42, 7, ROAD_STREET); w.setRoad(42, 8, ROAD_STREET);
    const narrow = joinPoints(w, [at(6, 6), at(42, 6), at(42, 9), at(6, 9)]);
    expect(narrow.refusal).not.toBe('thin');
  });

  it('lets a route fold back along the next street one block away, but not along the very next tiles', () => {
    town();
    // A street one block from the avenue on y = 6 (road, one lot, road), joined to it by the avenues on x = 6 and 42.
    for (let x = 6; x <= 42; x++) w.setRoad(x, 8, ROAD_STREET);
    const folded = joinPoints(w, [at(6, 6), at(42, 6), at(42, 8), at(24, 8), at(6, 8)]);
    expect(folded.ok).toBe(true);
    for (let x = 6; x <= 42; x++) { expect(folded.tiles).toContain(at(x, 6)); expect(folded.tiles).toContain(at(x, 8)); }
    expect(folded.length).toBe(2 * 37 + 2);
    // The finder's rule (2 tiles) still calls that loop thin: its own routes, and so Suggest, are as before.
    expect(isThinLoop(folded.tiles, SIZE)).toBe(true);
    expect(thinLoop(folded.tiles, SIZE, false)).not.toBeNull();
    expect(thinLoop(folded.tiles, SIZE, false, NECK_DRAWN)).toBeNull();
    // The same out and back on road tiles that touch: refused as thin, with the stretch to mark.
    for (let x = 6; x <= 42; x++) w.setRoad(x, 7, ROAD_STREET);
    const tight = joinPoints(w, [at(6, 6), at(42, 6), at(42, 7), at(24, 7), at(7, 7)]);
    expect(tight).toMatchObject({ ok: false, refusal: 'thin' });
    expect(tight.refusedAt!.length).toBeGreaterThan(60);
    expect(tight.refusedAt).toContain(at(24, 6));
    expect(tight.refusedAt).toContain(at(24, 7));
  });

  it('does not take corners, staircases or a one-tile jog for stretches side by side', () => {
    const W = 64, t = (x: number, y: number) => y * W + x;
    // A 20 × 20 square with a staircase cut across one corner and a one-tile jog out and back on one side.
    const loop: number[] = [];
    for (let x = 10; x <= 19; x++) loop.push(t(x, 10));
    loop.push(t(19, 9), t(20, 9), t(20, 10));                               // the jog: up, along one, down
    for (let x = 21; x <= 25; x++) loop.push(t(x, 10));
    for (let k = 0; k < 5; k++) loop.push(t(25 + k, 11 + k), t(26 + k, 11 + k));   // the staircase
    for (let y = 16; y <= 30; y++) loop.push(t(30, y));
    for (let x = 29; x >= 10; x--) loop.push(t(x, 30));
    for (let y = 29; y > 10; y--) loop.push(t(10, y));
    expect(new Set(loop).size).toBe(loop.length);
    for (let k = 0; k < loop.length; k++) { const a = loop[k], b = loop[(k + 1) % loop.length]; expect(Math.abs(a % W - b % W) + Math.abs(Math.floor(a / W) - Math.floor(b / W))).toBe(1); }
    const thin = thinLoop(loop, W, false, NECK_DRAWN);
    expect(thin).toBeNull();
    // Nothing at all counted as beside another stretch: a limit of 0% would pass too.
    const saved = MARATHON_ROUTES.sideBySide;
    MARATHON_ROUTES.sideBySide = -1;
    try { expect(thinLoop(loop, W, false, NECK_DRAWN)!.neck).toEqual([]); } finally { MARATHON_ROUTES.sideBySide = saved; }
  });

  it('snaps a tap to the road beside it, but says why on a road that is not allowed', () => {
    town();
    expect(snapPoint(w, at(7, 8))).toEqual({ tile: at(6, 8) });
    expect(snapPoint(w, at(30, 30))).toEqual({ tile: at(30, 30) });
    expect(snapPoint(w, at(12, 12))).toEqual({ refusal: 'noRoad' });
    expect(w.placeBuilding(43, 43, BUILDING_HOSPITAL)).toBe(true);
    expect(snapPoint(w, w.buildingAccessRoads(43, 43)[0])).toEqual({ refusal: 'service' });
  });

  it('scores scenery: by a park or water raises it, beside industry lowers it', () => {
    town();
    const plain = joinPoints(w, square(6, 6, 2));
    expect(plain.scenic.length).toBe(0);
    expect(plain.industrial.length).toBe(0);
    expect(plain.scenery).toBe(0);
    let placed = false;
    for (let x = 8; x < 16 && !placed; x++) placed = w.placeBuilding(x, 8, BUILDING_PARK);
    expect(placed).toBe(true);
    expect(joinPoints(w, square(6, 6, 2)).scenery).toBe(0);                // a 1×1 park is too cheap to count
    placed = false;
    for (let x = 8; x < 16 && !placed; x++) placed = w.placeBuilding(x, 20, BUILDING_MID_PARK);
    expect(placed).toBe(true);
    const park = joinPoints(w, square(6, 6, 2));
    expect(park.scenic.length).toBeGreaterThan(0);
    expect(park.scenery).toBeGreaterThan(0);
    const works = joinPoints(w, square(54, 54, 2));                         // the industrial quarter
    expect(works.ok).toBe(true);
    expect(works.industrial.length).toBeGreaterThan(works.length / 2);
    expect(works.scenery).toBeLessThan(0);
  });

  it('pays more for a more scenic route (and a longer one, if the length part is turned on); a course bid before scenery keeps its prize', () => {
    expect(lengthMult(MARATHON_DRAW.lengthMin)).toBeCloseTo(MARATHON.lengthMult.min);
    expect(lengthMult(MARATHON_DRAW.lengthMax)).toBeCloseTo(MARATHON.lengthMult.max);
    expect(lengthMult(10)).toBeCloseTo(MARATHON.lengthMult.min);
    expect(sceneryMult(-1)).toBeCloseTo(1 - MARATHON.scenery);
    expect(sceneryMult(5)).toBeCloseTo(1 + MARATHON.scenery);
    expect(routePrize(0.015, 100, undefined)).toBe(loadMult(0.015));
    expect(routePrize(0.015, MARATHON_DRAW.lengthMax, 1)).toBeGreaterThanOrEqual(routePrize(0.015, MARATHON_DRAW.lengthMin, 1));
    expect(routePrize(0.015, 100, 0.5)).toBeGreaterThan(routePrize(0.015, 100, -0.5));
    expect(routePrize(1, MARATHON_DRAW.lengthMax, 1)).toBeLessThanOrEqual(MARATHON.prizeMax);   // gold pays at most 60% of the cap
    town();
    const p = drawnPrize(joinPoints(w, square(6, 6, 2)))!;
    expect(p.total).toBeCloseTo(p.load * p.length * p.scenery);
  });

  it('pays for busy roads by how busy they are per tile, not by the share of the whole city, so any city size can move it', () => {
    expect(busyMult(0.5)).toBeCloseTo(0.75);                                  // half as busy as a typical main road
    expect(busyMult(1)).toBeCloseTo(1);
    expect(busyMult(2)).toBeCloseTo(1.5);
    expect(busyMult(0)).toBeCloseTo(MARATHON.loadMin);
    expect(busyMult(9)).toBeCloseTo(MARATHON.loadMax);
    expect(routePrize(0, 100, 0, 2)).toBeCloseTo(1.5);                         // the share of all traffic no longer matters…
    expect(routePrize(0.2, 100, 0, 0.5)).toBeCloseTo(0.75);
    expect(routePrize(0.2, 100, 0)).toBeCloseTo(loadMult(0.2));                // …except for a course bid before busyness
    expect(routePrize(1, MARATHON_DRAW.lengthMax, 1, 99)).toBeLessThanOrEqual(MARATHON.prizeMax);
    town();
    run(16);
    const r = joinPoints(w, square(6, 6, 2));
    expect(r.busy).toBeCloseTo(courseBusy(w, r.tiles));
    expect(r.busy).toBeGreaterThan(0);
    expect(drawnPrize(r)!.load).toBeCloseTo(busyMult(r.busy));
    expect(bidBigEvent(w, 'marathon', { points: square(6, 6, 2) })).toBe(true);
    const course = w.bigEvent!.course!;
    expect(course.busy).toBeCloseTo(r.busy);
    expect(bigEventDef('marathon')!.pcMult!(w, w.bigEvent!)).toBeCloseTo(routePrize(course.load ?? 0, course.tiles.length, course.scenery, course.busy));
  });

  it('keeps a draft of points with move, remove and undo, and shows it to the art', () => {
    town();
    setMarathonChoosing(w, true);
    expect(marathonView(w)).toMatchObject({ phase: 'choosing', routes: [] });   // no points: nothing on the map
    expect(marathonView(w)!.draw).toBeUndefined();
    const [a, b, c, d] = square(6, 6, 2);
    for (const p of [a, b, c]) expect(addDraftPoint(w, p).ok).toBe(true);
    expect(addDraftPoint(w, at(12, 12))).toEqual({ ok: false, refusal: 'noRoad' });
    expect(draftPoints(w)).toEqual([a, b, c]);
    expect(addDraftPoint(w, d).ok).toBe(true);
    const r1 = drawnRoute(w)!;
    expect(r1.ok).toBe(true);
    expect(drawnRoute(w)).toBe(r1);                                          // joined once per change
    const v1 = marathonView(w)!;
    expect(v1).toMatchObject({ phase: 'choosing', routes: [] });
    expect(v1.draw).toMatchObject({ points: [a, b, c, d], ok: true, refused: [] });
    expect(v1.draw!.loop).toBe(r1.tiles);
    expect(marathonView(w)!.draw).toBe(v1.draw);                            // the same object while nothing changes
    expect(moveDraftPoint(w, 2, at(42, 42)).ok).toBe(true);                  // the far corner out a block
    expect(drawnRoute(w)!.length).toBeGreaterThan(r1.length);
    expect(marathonView(w)!.draw).not.toBe(v1.draw);
    removeDraftPoint(w, 3);
    expect(draftPoints(w)).toEqual([a, b, at(42, 42)]);
    expect(undoDraft(w)).toBe(true);
    expect(undoDraft(w)).toBe(true);
    expect(draftPoints(w)).toEqual([a, b, c, d]);
    // A point between two others.
    expect(addDraftPoint(w, at(18, 6), 1).ok).toBe(true);
    expect(draftPoints(w)[1]).toBe(at(18, 6));
    // Clear is one step Undo takes back.
    clearDraftPoints(w);
    expect(draftPoints(w)).toEqual([]);
    expect(marathonView(w)!.draw).toBeUndefined();
    expect(canUndoDraft(w)).toBe(true);                                     // the bar's Undo stays on
    expect(undoDraft(w)).toBe(true);
    expect(draftPoints(w).length).toBe(5);
    // Dragging a point shows the loop as if it stood there, until the drop.
    const before = drawnRoute(w)!;
    setDraftDrag(w, { k: 2, tile: at(42, 6) });
    expect(drawnRoute(w)!.points[2]).toBe(at(42, 6));
    expect(marathonView(w)!.draw!.points[2]).toBe(at(42, 6));
    expect(draftPoints(w)[2]).toBe(before.points[2]);                      // not moved yet
    setDraftDrag(w, null);
    expect(drawnRoute(w)).toBe(before);
    // A refused tap is marked for a moment.
    setDraftFlash(w, at(12, 12));
    expect(marathonView(w)!.draw!.refused).toContain(at(12, 12));
    setDraftFlash(w, null);
    expect(marathonView(w)!.draw!.refused).not.toContain(at(12, 12));
    clearDraft(w);
    expect(draftPoints(w)).toEqual([]);
    expect(undoDraft(w)).toBe(false);
  });

  it('suggests the finder\'s route as points the player can change', () => {
    town();
    expect(suggestDraft(w, 'medium')).toBe(true);
    const r = drawnRoute(w)!;
    expect(r.ok).toBe(true);
    expect(draftPoints(w).length).toBeGreaterThanOrEqual(MARATHON_DRAW.suggestPoints);
    expect(undoDraft(w)).toBe(true);                                        // undoable, like any edit
    expect(draftPoints(w)).toEqual([]);
  });

  it('keeps the finder out of the industrial quarter', () => {
    town();
    const c = routeContext(w)!;
    const share = () => {
      const rs = findMarathonRoutes(w);
      return rs.reduce((s, r) => s + courseScenery(routeContext(w)!, r.tiles).industrial.length / r.tiles.length, 0) / Math.max(1, rs.length);
    };
    expect(c.industryAt.some((x) => x === 1)).toBe(true);
    const shipped = { cost: MARATHON_ROUTES.industryCost, weight: MARATHON_ROUTES.weight.industry };
    const now = share();
    MARATHON_ROUTES.industryCost = 0; MARATHON_ROUTES.weight.industry = 0;
    w.invalidateIndex();                                                     // the layout changed (routeKey): the context again
    try { expect(now).toBeLessThan(share()); } finally { MARATHON_ROUTES.industryCost = shipped.cost; MARATHON_ROUTES.weight.industry = shipped.weight; }
  });

  it('bids for a drawn route, keeps its points and scenery through a save, and refuses one not allowed', () => {
    town();
    run(16);
    expect(bidBigEvent(w, 'marathon', { points: square(6, 6, 1) })).toBe(false);   // too short
    expect(w.bigEvent).toBeFalsy();
    const pts = square(6, 6, 2);
    addDraftPoint(w, pts[0]);
    expect(bidBigEvent(w, 'marathon', { points: pts })).toBe(true);
    const course = w.bigEvent!.course!;
    expect(course.tiles).toEqual([...joinPoints(w, pts).tiles]);
    expect(course.points).toEqual(pts);
    expect(course.size).toBe('medium');
    expect(course.scenery).toBe(0);
    expect(draftPoints(w)).toEqual([]);                                      // the draft is done with
    const def = bigEventDef('marathon')!;
    expect(def.pcMult!(w, w.bigEvent!)).toBeCloseTo(routePrize(course.load ?? 0, course.tiles.length, 0, course.busy));
    const back = deserialize(serialize(w));
    expect(back.bigEvent!.course).toEqual(course);
  });
});
