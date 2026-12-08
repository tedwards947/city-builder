// Owner, 2026-12-07: on a phone the map could get stuck treating every one-finger touch as half of a pinch, so nothing
// could be placed. Cause not found (no scripted sequence stuck in Chrome); the way it can happen is a finger whose
// "up" never reaches the map, left in InputController's list for good. These pin the self-heal: such a finger is
// dropped on the next primary touch, when the browser's count of fingers down says so, when capture is lost, and on
// blur / a hidden page. Synthetic pointer events against a fake canvas, as touchAim.test.ts does.
import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { Camera } from '../render/Camera';
import { TILE_SIZE } from '../render/Projection';
import { CommandHistory } from '../commands/CommandHistory';
import { InputController } from '../input/InputController';
import type { Tool } from '../input/InputController';
import { TERRAIN_WATER } from '../sim/constants';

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

describe('touch: a finger whose "up" never arrives does not leave the map stuck in zoom', () => {
  let world: World, camera: Camera, canvas: FakeCanvas, input: InputController, tool: Tool;
  let at: (dx: number, dy: number) => { clientX: number; clientY: number };
  /** A one-finger tap with the park tool: it aims (and waits for ✓) unless the map thinks it is half a pinch. */
  const tapAims = (dx: number, dy: number, pointerId: number, isPrimary: boolean | undefined = true): boolean => {
    input.cancelAim();
    const p = at(dx, dy);
    canvas.fire('pointerdown', { ...p, pointerId, isPrimary });
    canvas.fire('pointerup', { ...p, pointerId, isPrimary });
    return input.aim !== null;
  };
  /** Finger `id` goes down and its up is lost. */
  const lostUp = (id: number, isPrimary = true) => canvas.fire('pointerdown', { ...at(2, 2), pointerId: id, isPrimary });

  beforeEach(() => {
    world = new World(64, 64, 1);
    camera = new Camera(800, 600);
    camera.zoom = 1;
    canvas = new FakeCanvas();
    tool = 'park';
    const o = dryBlock(world, 12, 12);
    camera.centerOnTile(o.tx + 6, o.ty + 6);
    const camX0 = camera.x, camY0 = camera.y, zoom0 = camera.zoom;
    at = (dx, dy) => ({ clientX: ((o.tx + dx + 0.5) * TILE_SIZE - camX0) * zoom0, clientY: ((o.ty + dy + 0.5) * TILE_SIZE - camY0) * zoom0 });
    const history = new CommandHistory(world);
    input = new InputController(canvas as unknown as HTMLCanvasElement, camera, () => world, () => history, () => tool, () => {});
    world.budget.money = 1_000_000;
  });

  it('a lost up: the next primary touch drops the stale finger and taps as one finger', () => {
    lostUp(1);
    expect(tapAims(4, 4, 2)).toBe(true);
    expect(tapAims(5, 5, 3)).toBe(true);
  });

  it('without a primary flag, the browser\'s count of fingers down drops it on the next touch (one touch late at most)', () => {
    lostUp(1, false);
    // The next finger is taken for a pinch's second finger, but its touchstart says only 1 finger is down…
    const p = at(4, 4);
    canvas.fire('pointerdown', { ...p, pointerId: 2, isPrimary: false });
    canvas.fire('touchstart', { touches: { length: 1 } });
    canvas.fire('pointerup', { ...p, pointerId: 2, isPrimary: false });
    canvas.fire('touchend', { touches: { length: 0 } });
    // …so the touch after it is a plain tap again.
    expect(tapAims(5, 5, 3, false)).toBe(true);
  });

  it('capture lost without an up drops the finger', () => {
    lostUp(1);
    canvas.fire('lostpointercapture', { pointerId: 1 });
    expect(tapAims(4, 4, 2, false)).toBe(true);
  });

  it('blur or a hidden page drops every finger (main.ts calls resetTouches)', () => {
    lostUp(1);
    canvas.fire('pointerdown', { ...at(6, 6), pointerId: 2, isPrimary: false });
    input.resetTouches();
    expect(tapAims(4, 4, 3, false)).toBe(true);
  });

  it('a real pinch still zooms and places nothing, and a cancel ends it', () => {
    const z0 = camera.zoom;
    canvas.fire('pointerdown', { ...at(2, 2), pointerId: 1, isPrimary: true });
    canvas.fire('pointerdown', { ...at(6, 2), pointerId: 2, isPrimary: false });
    canvas.fire('touchstart', { touches: { length: 2 } });   // both really down: nothing dropped
    canvas.fire('pointermove', { ...at(0, 2), pointerId: 1 });
    canvas.fire('pointermove', { ...at(8, 2), pointerId: 2 });
    expect(camera.zoom).toBeGreaterThan(z0);
    canvas.fire('pointercancel', { pointerId: 1 });
    canvas.fire('pointercancel', { pointerId: 2 });
    expect(input.aim).toBeNull();
    expect(tapAims(4, 4, 3, true)).toBe(true);
  });

  it('a mouse is never touched by the touch bookkeeping', () => {
    lostUp(1);
    input.resetTouches();
    const p = at(3, 3);
    canvas.fire('pointerdown', { ...p, pointerId: 9, pointerType: 'mouse' });
    canvas.fire('pointerup', { ...p, pointerId: 9, pointerType: 'mouse' });
    expect(world.buildings.length).toBe(1);                  // a mouse click builds at once
  });
});
