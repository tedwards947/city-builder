// Mobile audit A8/A9: on touch, a tap with a building tool aims (nothing is placed) and a finished drag waits for ✓.
// A mouse is exactly as before. Synthetic pointer events against a fake canvas (as input-drag.test.ts does).
import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { Camera } from '../render/Camera';
import { TILE_SIZE } from '../render/Projection';
import { CommandHistory } from '../commands/CommandHistory';
import { InputController } from '../input/InputController';
import { PageTouches } from '../input/pageTouches';
import type { Tool } from '../input/InputController';
import { addFreewayConnection } from '../sim/connections';
import type { FailReason } from '../commands/Command';
import { ZONE_NONE, ZONE_R, BUILDING_PARK, BUILDING_NONE, TERRAIN_WATER } from '../sim/constants';

type Handler = (e: unknown) => void;
class FakeCanvas {
  handlers = new Map<string, Handler>();
  addEventListener(type: string, h: Handler): void { this.handlers.set(type, h); }
  getBoundingClientRect() { return { left: 0, top: 0 }; }
  setPointerCapture(): void {}
  fire(type: string, props: Record<string, unknown>): void {
    this.handlers.get(type)?.({ defaultPrevented: false, preventDefault() {}, button: 0, pointerId: 1, pointerType: 'touch', ...props });
  }
}

function dryBlock(world: World, w: number, h: number): { tx: number; ty: number } {
  for (let ty = 1; ty + h < world.grid.height; ty++) for (let tx = 1; tx + w < world.grid.width; tx++) {
    let ok = true;
    for (let dy = 0; dy < h && ok; dy++) for (let dx = 0; dx < w; dx++) if (world.getTerrain(tx + dx, ty + dy) === TERRAIN_WATER) { ok = false; break; }
    if (ok) return { tx, ty };
  }
  throw new Error('no dry block');
}

describe('touch: tap to aim, then confirm', () => {
  let world: World, history: CommandHistory, camera: Camera, canvas: FakeCanvas, tool: Tool, o: { tx: number; ty: number };
  let at: (dx: number, dy: number) => { clientX: number; clientY: number };
  let input: InputController;
  let roadMode: 'manual' | 'auto' = 'manual';
  let rejected: FailReason[] = [];
  const tapAt = (dx: number, dy: number, pointerType = 'touch', pointerId = 1) => {
    const p = at(dx, dy);
    canvas.fire('pointerdown', { ...p, pointerType, pointerId });
    canvas.fire('pointerup', { ...p, pointerType, pointerId });
  };
  const dragAt = (from: [number, number], to: [number, number], pointerType = 'touch') => {
    const a = at(...from), b = at(...to);
    canvas.fire('pointerdown', { ...a, pointerType });
    for (let k = 1; k <= 6; k++) canvas.fire('pointermove', { clientX: a.clientX + (b.clientX - a.clientX) * k / 6, clientY: a.clientY + (b.clientY - a.clientY) * k / 6, pointerType });
    canvas.fire('pointerup', { ...b, pointerType });
  };
  const zones = () => { let n = 0; for (let i = 0; i < world.layers.zone.length; i++) if (world.layers.zone[i] !== ZONE_NONE) n++; return n; };
  const parkAt = (dx: number, dy: number) => world.layers.building[world.grid.idx(o.tx + dx, o.ty + dy)] === BUILDING_PARK;

  beforeEach(() => {
    world = new World(64, 64, 1);
    history = new CommandHistory(world);
    camera = new Camera(800, 600);
    camera.zoom = 1;
    canvas = new FakeCanvas();
    tool = 'none';
    o = dryBlock(world, 12, 12);
    camera.centerOnTile(o.tx + 6, o.ty + 6);
    const camX0 = camera.x, camY0 = camera.y, zoom0 = camera.zoom;
    at = (dx, dy) => ({ clientX: ((o.tx + dx + 0.5) * TILE_SIZE - camX0) * zoom0, clientY: ((o.ty + dy + 0.5) * TILE_SIZE - camY0) * zoom0 });
    input = new InputController(canvas as unknown as HTMLCanvasElement, camera, () => world, () => history, () => tool, () => {}, (r) => rejected.push(r), () => roadMode);
    world.budget.money = 1_000_000;
    roadMode = 'manual';
    rejected = [];
  });

  it('the bulldozer: a stroke that takes homes\' last road keeps a tally for the tag, without a home it then bulldozes, and not across a new city', () => {
    // One street tile with a home on each side.
    world.setRoad(o.tx + 3, o.ty + 3, 1);
    for (const dy of [2, 4]) { world.setZone(o.tx + 3, o.ty + dy, ZONE_R); world.layers.devLevel[world.grid.idx(o.tx + 3, o.ty + dy)] = 2; }
    world.budget.politicalCapital = 1e6;
    tool = 'bulldoze';
    expect(input.strokeRoadLost).toBeNull();
    tapAt(3, 3);                                   // touch: the road goes at once and waits for ✓ or ✗
    const both = input.strokeRoadLost!;
    expect(both.tiles).toEqual([{ tx: o.tx + 3, ty: o.ty + 2 }, { tx: o.tx + 3, ty: o.ty + 4 }]);
    expect(both.residents).toBeGreaterThan(0);
    expect(both.pc).toBeGreaterThan(0);
    input.cancelAim();
    expect(input.strokeRoadLost).toBeNull();
    // A drag from the road down over one of the homes: that home is bulldozed, so only the other is cut off.
    dragAt([3, 3], [3, 4]);
    const one = input.strokeRoadLost!;
    expect(one.tiles).toEqual([{ tx: o.tx + 3, ty: o.ty + 2 }]);
    expect(one.residents).toBe(both.residents / 2);
    expect(one.pc).toBeGreaterThanOrEqual(both.pc);   // the PC total keeps the bulldozed home's charge
    // A new city while the stroke is open: nothing of the old one is shown.
    const old = world;
    world = new World(64, 64, 2);
    expect(input.strokeRoadLost).toBeNull();
    world = old;
    input.cancelAim();
  });

  it('a mouse still builds on the click', () => {
    tool = 'park';
    tapAt(3, 3, 'mouse');
    expect(parkAt(3, 3)).toBe(true);
    expect(input.aim).toBeNull();
  });

  it('a tap with a building tool aims and places nothing; ✓ places it; ✗ drops it', () => {
    tool = 'park';
    tapAt(3, 3);
    expect(parkAt(3, 3)).toBe(false);
    expect(input.aim).toMatchObject({ kind: 'tap', tool: 'park', tile: { tx: o.tx + 3, ty: o.ty + 3 } });
    input.confirmAim();
    expect(parkAt(3, 3)).toBe(true);
    expect(input.aim).toBeNull();
    expect(history.canUndo).toBe(true);
    tapAt(6, 6);
    expect(input.cancelAim()).toBe(true);
    expect(parkAt(6, 6)).toBe(false);
    expect(input.aim).toBeNull();
    expect(input.cancelAim()).toBe(false);
  });

  it('a dragged plan counts as open until ✓ or ✗ (the tutorial waits on it)', () => {
    for (const answer of [() => input.confirmAim(), () => { input.cancelAim(); }]) {
      tool = 'zoneR';
      dragAt([1, 1], [4, 1]);
      expect(input.strokeOpen).toBe(true);
      expect(zones()).toBeGreaterThan(0);
      answer();
      expect(input.strokeOpen).toBe(false);
    }
  });

  it('tapping elsewhere aims again', () => {
    tool = 'park';
    tapAt(2, 2);
    tapAt(5, 4);
    expect(input.aim!.tile).toEqual({ tx: o.tx + 5, ty: o.ty + 4 });
    input.confirmAim();
    expect(parkAt(2, 2)).toBe(false);
    expect(parkAt(5, 4)).toBe(true);
  });

  it('a one-finger drag with a building tool still pans, and keeps the aim', () => {
    tool = 'park';
    tapAt(3, 3);
    const x0 = camera.x;
    dragAt([8, 8], [4, 8]);
    expect(camera.x).not.toBe(x0);
    expect(input.aim!.tile).toEqual({ tx: o.tx + 3, ty: o.ty + 3 });
    expect(parkAt(3, 3)).toBe(false);
  });

  it('a drag with a zone tool shows its plan: ✓ commits it as one step, ✗ takes it all back', () => {
    tool = 'zoneR';
    const money = world.budget.money;
    dragAt([2, 2], [6, 2]);
    expect(input.aim).toMatchObject({ kind: 'stroke', tool: 'zoneR' });
    const n = zones();
    expect(n).toBeGreaterThan(1);
    expect(input.cancelAim()).toBe(true);
    expect(zones()).toBe(0);
    expect(world.budget.money).toBe(money);
    expect(history.canUndo).toBe(false);

    dragAt([2, 2], [6, 2]);
    expect(zones()).toBe(n);
    input.confirmAim();
    expect(input.aim).toBeNull();
    expect(zones()).toBe(n);
    history.undo();                         // one undo step takes the whole stroke
    expect(zones()).toBe(0);
  });

  it('a new drag replaces the waiting plan, and a tap re-aims with a one-tile plan', () => {
    tool = 'zoneR';
    dragAt([2, 2], [6, 2]);
    const first = zones();
    dragAt([2, 8], [4, 8]);                 // a new plan: the old one is taken back
    expect(zones()).toBeLessThan(first);
    expect(world.layers.zone[world.grid.idx(o.tx + 2, o.ty + 2)]).toBe(ZONE_NONE);
    expect(world.layers.zone[world.grid.idx(o.tx + 3, o.ty + 8)]).toBe(ZONE_R);
    tapAt(9, 9);                            // a tap: aim again, one tile
    expect(zones()).toBe(1);
    expect(input.aim).toMatchObject({ kind: 'stroke', tile: { tx: o.tx + 9, ty: o.ty + 9 } });
    input.cancelAim();
    expect(zones()).toBe(0);
  });

  it('a second finger (a two-finger pan) leaves the waiting plan alone', () => {
    tool = 'zoneR';
    dragAt([2, 2], [6, 2]);
    const n = zones();
    const a = at(8, 8), b = at(10, 8);
    canvas.fire('pointerdown', { ...a, pointerId: 1 });
    canvas.fire('pointerdown', { ...b, pointerId: 2 });
    canvas.fire('pointermove', { clientX: a.clientX + 20, clientY: a.clientY, pointerId: 1 });
    canvas.fire('pointermove', { clientX: b.clientX + 20, clientY: b.clientY, pointerId: 2 });
    canvas.fire('pointerup', { ...a, pointerId: 1 });
    canvas.fire('pointerup', { ...b, pointerId: 2 });
    expect(zones()).toBe(n);
    expect(input.aim).toMatchObject({ kind: 'stroke' });
  });

  it('picking another tool drops the aim', () => {
    tool = 'park';
    tapAt(3, 3);
    expect(input.aim).not.toBeNull();
    tool = 'police';
    expect(input.aim).toBeNull();
    expect(parkAt(3, 3)).toBe(false);
  });

  it('a mouse drag still paints at once, with no plan waiting', () => {
    tool = 'zoneR';
    dragAt([2, 2], [6, 2], 'mouse');
    expect(zones()).toBeGreaterThan(1);
    expect(input.aim).toBeNull();
    expect(history.canUndo).toBe(true);
  });

  it('a tap whose finger wobbles over a tile edge lays one tile of road, not two (and a real drag still paints)', () => {
    tool = 'highway';
    const roadAt = (dx: number) => world.layers.roadClass[world.grid.idx(o.tx + dx, o.ty + 3)];
    // Down 2 px short of tile 3's right edge, wobble 4 px across into tile 4, lift there.
    const c = at(3, 3), edge = c.clientX + TILE_SIZE / 2;
    canvas.fire('pointerdown', { clientX: edge - 2, clientY: c.clientY });
    canvas.fire('pointermove', { clientX: edge + 2, clientY: c.clientY });
    canvas.fire('pointerup', { clientX: edge + 2, clientY: c.clientY });
    expect(input.aim).toMatchObject({ kind: 'stroke', from: { tx: o.tx + 3, ty: o.ty + 3 }, tile: { tx: o.tx + 3, ty: o.ty + 3 } });
    input.confirmAim();
    expect(roadAt(3)).toBeGreaterThan(0);
    expect(roadAt(4)).toBe(0);
    dragAt([6, 3], [8, 3]);
    input.confirmAim();
    expect([roadAt(6), roadAt(7), roadAt(8)].every((r) => r > 0)).toBe(true);
  });

  it('auto mode: two wobbly taps on the same tile lay one tile of road', () => {
    tool = 'highway';
    roadMode = 'auto';
    const roadAt = (dx: number) => world.layers.roadClass[world.grid.idx(o.tx + dx, o.ty + 3)];
    const c = at(3, 3), edge = c.clientX + TILE_SIZE / 2;
    for (let k = 0; k < 2; k++) {
      canvas.fire('pointerdown', { clientX: edge - 2, clientY: c.clientY });
      canvas.fire('pointermove', { clientX: edge + 2, clientY: c.clientY });
      canvas.fire('pointerup', { clientX: edge + 2, clientY: c.clientY });
    }
    input.confirmAim();
    expect(roadAt(3)).toBeGreaterThan(0);
    expect(roadAt(4)).toBe(0);
  });

  it('a highway on a freeway point builds nothing and says why, once (drag and auto mode); a street on the highway point too', () => {
    // A freeway point on the top edge, in view: put the camera so that edge tile is on screen.
    const fx = 20;
    expect(addFreewayConnection(world, world.grid.idx(fx, 0))).toBe(true);
    camera.centerOnTile(fx, 6);
    const cx = camera.x, cy = camera.y, z = camera.zoom;
    const scr = (tx: number, ty: number) => ({ clientX: ((tx + 0.5) * TILE_SIZE - cx) * z, clientY: ((ty + 0.5) * TILE_SIZE - cy) * z });
    const tap = (tx: number, ty: number) => { canvas.fire('pointerdown', scr(tx, ty)); canvas.fire('pointerup', scr(tx, ty)); };
    tool = 'highway';
    tap(fx, 0);
    input.confirmAim();
    expect(world.layers.roadClass[world.grid.idx(fx, 0)]).toBe(0);
    expect(rejected).toEqual(['reservedFreeway']);
    // A drag over both tiles of the point's mouth says it once.
    rejected = [];
    canvas.fire('pointerdown', scr(fx - 1, 0));
    for (const tx of [fx, fx + 1, fx + 2]) canvas.fire('pointermove', scr(tx, 0));
    canvas.fire('pointerup', scr(fx + 2, 0));
    input.confirmAim();
    expect(rejected).toEqual(['reservedFreeway']);
    expect(world.layers.roadClass[world.grid.idx(fx - 1, 0)]).toBe(3);
    // Auto mode: the route is laid but the point's tiles are skipped, and it says why.
    input.cancelAim();
    rejected = [];
    roadMode = 'auto';
    tap(fx + 1, 2);
    tap(fx + 1, 0);
    input.confirmAim();
    expect(world.layers.roadClass[world.grid.idx(fx + 1, 2)]).toBe(3);
    expect(world.layers.roadClass[world.grid.idx(fx + 1, 0)]).toBe(0);
    expect(rejected).toEqual(['reservedFreeway']);
    // A street on the highway point.
    const hp = world.connections.find((c) => c.kind === 'highway');
    expect(hp).toBeDefined();
    if (hp) {
      roadMode = 'manual';
      rejected = [];
      tool = 'road';
      const W = world.grid.width, hx = hp.tile % W, hy = (hp.tile / W) | 0;
      camera.centerOnTile(hx, hy);
      const ax = camera.x, ay = camera.y;
      const p = { clientX: ((hx + 0.5) * TILE_SIZE - ax) * z, clientY: ((hy + 0.5) * TILE_SIZE - ay) * z };
      canvas.fire('pointerdown', p); canvas.fire('pointerup', p);
      input.confirmAim();
      expect(rejected).toEqual(['reservedHighway']);
    }
  });

  it('with no tool, a tap and a drag change nothing', () => {
    tapAt(3, 3);
    dragAt([2, 2], [6, 2]);
    expect(input.aim).toBeNull();
    expect(zones()).toBe(0);
    expect(world.layers.building[world.grid.idx(o.tx + 3, o.ty + 3)]).toBe(BUILDING_NONE);
  });

  it('a different world while a plan waits: the plan goes with the old world and the new one is untouched', () => {
    tool = 'zoneR';
    const oldWorld = world, oldHistory = history;
    dragAt([2, 2], [6, 2]);
    expect(zones()).toBeGreaterThan(1);
    // A load or new game: the controller is asked for the new world and history.
    input.cancelAim();                                  // main.startGame does this before it swaps
    world = new World(64, 64, 2);
    history = new CommandHistory(world);
    world.budget.money = 1_000_000;
    expect(input.aim).toBeNull();
    expect(zones()).toBe(0);                            // the new city has nothing from the old plan
    expect(history.canUndo).toBe(false);
    // The old city's stroke was taken back in the old city, and nothing is left open there.
    expect(oldWorld.layers.zone.every((z) => z === ZONE_NONE)).toBe(true);
    expect(oldHistory.canUndo).toBe(false);
    expect(oldHistory.isBatching).toBe(false);
  });

  it('even without the call first, the swap never reaches the new history', () => {
    tool = 'zoneR';
    const oldWorld = world, oldHistory = history;
    dragAt([2, 2], [6, 2]);
    world = new World(64, 64, 2);
    history = new CommandHistory(world);
    expect(input.aim).toBeNull();                       // the getter drops the plan against its own (old) history
    expect(history.canUndo).toBe(false);
    expect(history.isBatching).toBe(false);
    expect(oldWorld.layers.zone.every((z) => z === ZONE_NONE)).toBe(true);
    expect(oldHistory.isBatching).toBe(false);
  });

  it('another command run after dropping the plan is its own step, and does not carry the plan with it', async () => {
    tool = 'zoneR';
    dragAt([2, 2], [6, 2]);
    expect(history.isBatching).toBe(true);              // the waiting plan holds a step open
    input.cancelAim();                                  // what main does before the capstone dialog, markers, a load
    expect(history.isBatching).toBe(false);
    const { PlaceBuildingCommand } = await import('../commands/PlaceBuildingCommand');
    expect(history.run(new PlaceBuildingCommand(o.tx + 8, o.ty + 8, BUILDING_PARK))).toBe(true);
    expect(parkAt(8, 8)).toBe(true);
    history.undo();
    expect(parkAt(8, 8)).toBe(false);
    expect(history.canUndo).toBe(false);                // nothing of the dropped plan is left on the stack
  });

  it('a finger on the map with another finger on a control (✓, ✗, a pane) is a pan: the waiting plan stays, nothing is painted', () => {
    tool = 'zoneR';
    dragAt([2, 2], [6, 2]);
    const n = zones();
    input.outsideTouches = () => 1;                     // main: a finger is down on ✓
    dragAt([8, 8], [10, 10]);                           // the other finger moves on the map
    expect(zones()).toBe(n);                            // not a new plan, and the old one is not dropped
    expect(input.aim).toMatchObject({ kind: 'stroke', tile: { tx: o.tx + 6, ty: o.ty + 2 } });
    input.outsideTouches = () => 0;
    input.confirmAim();
    expect(zones()).toBe(n);
  });

  it('a second touch on a control while a finger paints on the map takes that stroke back and pans from then on', () => {
    tool = 'zoneR';
    const a = at(2, 2), b = at(6, 2);
    canvas.fire('pointerdown', { ...a });
    canvas.fire('pointermove', { clientX: b.clientX, clientY: b.clientY });
    expect(zones()).toBeGreaterThan(1);                 // painting live
    input.touchElsewhere();                             // a finger lands on ✓
    expect(zones()).toBe(0);                            // that was a pinch, not a stroke
    canvas.fire('pointermove', { clientX: b.clientX + 30, clientY: b.clientY });
    canvas.fire('pointerup', { clientX: b.clientX + 30, clientY: b.clientY });
    expect(zones()).toBe(0);
    expect(input.aim).toBeNull();
  });

  it('a lost "up" leaves no stale outside touch: blur, a hidden page, or a primary touch on the map clears it', () => {
    const touches = new PageTouches();
    input.outsideTouches = () => touches.size;
    tool = 'zoneR';
    // A finger went down on ✓ and its "up" was lost: without a guard every map touch is half a pinch and paints nothing.
    touches.add(7);
    dragAt([2, 2], [6, 2]);
    expect(zones()).toBe(0);
    // The browser's primary touch on the map means no other finger is down: the stale entry goes, and the next drag paints.
    touches.mapDown(true);
    expect(touches.size).toBe(0);
    dragAt([2, 2], [6, 2]);
    expect(zones()).toBeGreaterThan(1);
    input.cancelAim();
    // A real second finger (not primary) leaves the entry alone.
    touches.add(8);
    touches.mapDown(false);
    expect(touches.size).toBe(1);
    // Window blur / page hidden: main calls clear().
    touches.clear();
    expect(touches.size).toBe(0);
    dragAt([2, 2], [6, 2]);
    expect(zones()).toBeGreaterThan(1);
  });
});
