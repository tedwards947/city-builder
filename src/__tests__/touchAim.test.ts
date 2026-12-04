// Mobile audit A8/A9: on touch, a tap with a building tool aims (nothing is placed) and a finished drag waits for ✓.
// A mouse is exactly as before. Synthetic pointer events against a fake canvas (as input-drag.test.ts does).
import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { Camera } from '../render/Camera';
import { TILE_SIZE } from '../render/Projection';
import { CommandHistory } from '../commands/CommandHistory';
import { InputController } from '../input/InputController';
import type { Tool } from '../input/InputController';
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
    input = new InputController(canvas as unknown as HTMLCanvasElement, camera, () => world, () => history, () => tool, () => {});
    world.budget.money = 1_000_000;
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

  it('with no tool, a tap and a drag change nothing', () => {
    tapAt(3, 3);
    dragAt([2, 2], [6, 2]);
    expect(input.aim).toBeNull();
    expect(zones()).toBe(0);
    expect(world.layers.building[world.grid.idx(o.tx + 3, o.ty + 3)]).toBe(BUILDING_NONE);
  });
});
