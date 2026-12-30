import { Command } from './Command';
import type { World } from '../sim/World';
import { NOT_PLAYER_ACTION } from '../sim/politics';
import { BatchCommand } from './BatchCommand';
import { PlaceBuildingCommand } from './PlaceBuildingCommand';
import { requestBuilding, takeBackReward } from '../sim/requests';
import { roadSnapshot, cutOffSince, type RoadSnapshot, type CutOffBuilding } from '../sim/roadCutoff';
import { heldTiles } from '../sim/bigEvents';
import { cruiseLoopBroken } from '../sim/cruise';
import { serialize } from '../persistence/Serializer';
import { packFarmPlans, unpackFarmPlans } from '../sim/farmland';
import { packAnnex, unpackAnnex } from '../sim/annex';
import type { Rng } from '../sim/rng';
import type { WorldSnapshot } from '../persistence/SaveFormat';
import { ROAD_NONE, BUILDING_NONE, BUILDING_VILLAGE } from '../sim/constants';

/**
 * What a big event under way holds (sim/bigEvents.ts heldTiles: the fair's ground and gate roads, the marathon's
 * course and finish roads), as it is now; null with nothing held, which is nearly always.
 */
type Held = { i: number; road: number; building: number }[];
function heldNow(world: World): Held | null {
  const tiles = heldTiles(world);   // a big event running, or the drive-in's car cruise (sim/cruise.ts)
  if (tiles.length === 0) return null;
  const L = world.layers;
  return tiles.map((i) => ({ i, road: L.roadClass[i], building: L.building[i] }));
}
/** Whether a held road is no longer a road, or a held building no longer that building. */
function heldBroken(world: World, held: Held): boolean {
  const L = world.layers;
  return held.some((h) => (h.road !== ROAD_NONE && L.roadClass[h.i] === ROAD_NONE) || (h.building !== BUILDING_NONE && L.building[h.i] !== h.building))
    || cruiseLoopBroken(world);   // the car cruise's loop must also stay streets and avenues (no highway, no track across)
}

/**
 * Put the city back as `saved` (serialize, taken a moment ago on this same world: same size, same tick): the money
 * and its tallies, the stats, the cut-off marks, the buildings, every saved layer, the farms' plans, the markers, the
 * land and the politics, IN PLACE (the arrays and the
 * budget object keep their identity). Whatever differed is marked changed, so the derived layers, the building index
 * and the drawing follow. Not for loading a save: deserialize does that.
 */
function restoreSaved(world: World, saved: WorldSnapshot): void {
  Object.assign(world.budget, saved.budget);
  Object.assign(world.stats, saved.stats);
  world.cutOff = new Set(saved.cutOff ?? []);
  const same = (a: ArrayLike<number>, b: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  const live: Record<string, Uint8Array | Uint16Array> = { ...(world.layers as unknown as Record<string, Uint8Array | Uint16Array>), developedSince: world.developedSince, lotStreak: world.lotStreak, house: world.house, eventStrain: world.eventStrain, eventStuck: world.eventStuck };
  let changed = false;
  for (const [name, was] of Object.entries(saved.layers) as [string, Uint8Array | Uint16Array | undefined][]) {
    const now = live[name];
    if (!was || !now || same(now, was)) continue;
    now.set(was);
    changed = true;
  }
  // Nicer houses are saved only when there are any: a state with none has no layer, and means none.
  if (!saved.layers.house && world.house.some((v) => v !== 0)) { world.house.fill(0); changed = true; }
  const buildingsSame = world.buildings.length === saved.buildings.length && world.buildings.every((b, k) => JSON.stringify(b) === JSON.stringify(saved.buildings[k]));
  if (!buildingsSame) { world.buildings = saved.buildings.map((b) => ({ ...b })); changed = true; }
  // What else a command's undo can write: the farms' plans, the markers, the land (the ground brush) and the politics.
  // Each only if it differs, which is rare, so the objects keep their identity otherwise.
  const text = (v: unknown) => JSON.stringify(v ?? null);
  if (text(packFarmPlans(world)) !== text(saved.farms ?? [])) { world.farmPlans = unpackFarmPlans(world, saved.farms); world.fieldVersion++; changed = true; }
  if (text(world.markers) !== text(saved.markers ?? [])) world.markers = (saved.markers ?? []).map((m) => ({ ...m })) as World["markers"];
  if (text(packAnnex(world)) !== text(saved.annex)) { world.annex = unpackAnnex(world, saved.annex); changed = true; }
  const politics = serialize(world).politics;
  if (text(politics) !== text(saved.politics)) Object.assign(world.politics, structuredClone(saved.politics));
  if (!changed) return;
  world.rebuildBuildingIds();
  world.recomputeFireCount();
  world.railVersion++;
  world.freewayVersion++;
  world.roadNetDirty = true;
  world.invalidateIndex();
  world.grid.markAllDirty();
}

/**
 * Copy a step's own state (what its execute remembered for its undo: prices paid, tiles as they were, which parts of
 * a stroke ran), the parts of a stroke and a command inside a command included. The function returned puts it all
 * back, in place. A command's fields are plain data, other commands, or lists of commands: nothing else.
 */
function keepCommand(cmd: Command): () => void {
  const own = cmd as unknown as Record<string, unknown>;
  const kept: Record<string, unknown> = {};
  const inner: (() => void)[] = [];
  for (const key of Object.keys(own)) {
    const v = own[key];
    if (v instanceof Command) { kept[key] = v; inner.push(keepCommand(v)); }
    else if (Array.isArray(v) && v.some((x) => x instanceof Command)) { kept[key] = [...v]; for (const x of v) if (x instanceof Command) inner.push(keepCommand(x)); }
    else kept[key] = structuredClone(v);
  }
  return () => {
    for (const key of Object.keys(own)) if (!(key in kept)) delete own[key];
    Object.assign(own, kept);
    for (const f of inner) f();
  };
}

const MAX_STACK = 200;

export class CommandHistory {
  private readonly world: World;
  private readonly stack: Command[] = [];
  private readonly redoStack: Command[] = [];
  // Commands collected between beginBatch() and endBatch(); null when not batching.
  private batch: Command[] | null = null;
  /** Goes up whenever a command, an undo or a redo may have changed the world. */
  changes = 0;
  /**
   * Called before a command, a stroke, an undo or a redo looks at or changes the world. The game sets it to
   * make a sim tick that is spread over frames ready (Scheduler.beforeEdit), so an action lands between two systems.
   */
  beforeChange: (() => void) | null = null;

  // Political-capital changes since the current action began, added up so the
  // whole action can be reported as one `pcAction` event.
  private pcDelta = 0;
  private pcTx: number | undefined;
  private pcTy: number | undefined;

  // The buildings that had a road when the open batch began, so the drag can
  // show which it is cutting off, and the end of it can say so (roadLost).
  private roadBefore: RoadSnapshot | null = null;
  private cutCache: { edits: number; list: CutOffBuilding[] } | null = null;

  // The tick each step on the stack was made at, and the request rewards a step earned: undoing the step that
  // met a request takes the reward back (and is refused if the city no longer has it).
  private readonly madeAt = new WeakMap<Command, number>();
  private readonly earned = new Map<Command, { kind: string; reward: number }[]>();

  constructor(world: World) {
    this.world = world;
    world.events.on('pcChanged', p => {
      // A milestone is paid by the simulation, not by the player's action,
      // even if it lands in the middle of a drag.
      if ((NOT_PLAYER_ACTION as readonly string[]).includes(p.reason as string)) return;
      this.pcDelta += p.delta as number;
      if (p.tx !== undefined) { this.pcTx = p.tx as number; this.pcTy = p.ty as number; }
    });
    // An athletes' village became homes (sim/gamesVenues.ts openVillage): the step that placed it, and every older
    // step (they are undone after it, and some lie under it), can no longer be undone. Undoing the placement would
    // take 5,000 homes away for the village's refund, and redoing it would stand an empty village there.
    world.events.on('villageHomes', p => this._forgetPlacing(BUILDING_VILLAGE, p.tx as number, p.ty as number));
    world.events.on('requestMet', p => this._noteReward(p.kind as string, (p.reward as number | undefined) ?? 0, (p.openedTick as number | undefined) ?? 0));
  }

  /**
   * A request was met: the reward belongs to the building placed since it was asked, the newest of the kind it
   * asked for, else the newest of any kind. A request no building on the stack met (traffic, blight, a need that
   * went away) is nobody's.
   */
  private _noteReward(kind: string, reward: number, openedTick: number): void {
    if (reward <= 0) return;
    const wanted = requestBuilding(kind);
    let any: Command | null = null;
    for (let k = this.stack.length - 1; k >= 0; k--) {
      const step = this.stack[k];
      if ((this.madeAt.get(step) ?? -1) < openedTick) break;
      const placed = (step instanceof BatchCommand ? step.members : [step]).filter((c): c is PlaceBuildingCommand => c instanceof PlaceBuildingCommand);
      if (placed.length === 0) continue;
      any ??= step;
      if (wanted !== undefined && placed.some((c) => c.buildingKind === wanted)) { any = step; break; }
      if (wanted === undefined) break;
    }
    if (any) this.earned.set(any, [...(this.earned.get(any) ?? []), { kind, reward }]);
  }

  private _forgetPlacing(kind: number, tx: number, ty: number): void {
    const places = (step: Command): boolean => (step instanceof BatchCommand ? step.members : [step])
      .some((c) => c instanceof PlaceBuildingCommand && c.buildingKind === kind && c.anchor.tx === tx && c.anchor.ty === ty);
    // Placed in the stroke still open (the swap came mid-drag): what the stroke has done so far is forgotten with
    // everything before it, and the rest of the drag is a step of its own. Cancelling the drag keeps the homes.
    const inStroke = this.batch !== null && this.batch.some(places);
    if (inStroke) this.batch = [];
    let at = inStroke ? this.stack.length - 1 : -1;
    if (!inStroke) for (let k = this.stack.length - 1; k >= 0; k--) if (places(this.stack[k])) { at = k; break; }
    for (const gone of this.stack.splice(0, at + 1)) this.earned.delete(gone);
    // A step waiting to be redone that would place that village again (placed, undone, then the homes came another way) goes too.
    for (let k = this.redoStack.length - 1; k >= 0; k--) if (places(this.redoStack[k])) this.redoStack.splice(k, 1);
    this.changes++;
  }

  private _pcReset(): void {
    this.pcDelta = 0;
    this.pcTx = this.pcTy = undefined;
  }

  /** Report the action's net political-capital change, if any, as one event. */
  private _pcReport(undo: boolean): void {
    // Costs are multiples of 0.5, so sums that cancel come out as exactly 0.
    if (this.pcDelta !== 0) {
      this.world.events.emit('pcAction', { delta: this.pcDelta, tx: this.pcTx, ty: this.pcTy, undo });
    }
    this._pcReset();
  }

  get isBatching(): boolean { return this.batch !== null; }
  get canUndo(): boolean { return this.stack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  run(cmd: Command): boolean {
    this.beforeChange?.();
    if (!this.batch) this._pcReset();
    const before = this.batch ? null : roadSnapshot(this.world);
    const ok = this._execute(cmd);
    if (ok && before) this._roadReport(before);
    if (ok) {
      this.changes++;
      if (this.batch) {
        this.batch.push(cmd);
      } else {
        this._push(cmd);
      }
    }
    if (!this.batch) this._pcReport(false);
    return ok;
  }

  /**
   * Execute `cmd`, unless it would take away something a big event under way holds (whatever the command: a
   * building placed on a course road, a cloverleaf over it, a redo). Then it is taken back at once and fails with
   * 'eventOn', and nothing it emitted is heard.
   */
  private _execute(cmd: Command): boolean {
    const held = heldNow(this.world);
    if (!held) return cmd.execute(this.world);
    this.world.events.hold();
    let ok = false, refused = false;
    try {
      ok = cmd.execute(this.world);
      if (ok && heldBroken(this.world, held)) { cmd.undo(this.world); refused = true; ok = false; }
    } finally {
      this.world.events.release(!refused);
    }
    if (refused) { cmd.failReason = 'eventOn'; this.changes++; }
    return ok;
  }

  /**
   * Start grouping subsequent run() calls into a single undo step.
   * An already-open batch is closed first.
   */
  beginBatch(): void {
    this.beforeChange?.();
    if (this.batch) this.endBatch();
    this.batch = [];
    this._pcReset();
    this.roadBefore = roadSnapshot(this.world);
    this.cutCache = null;
  }

  /** Close the open batch. Pushes one undo step if any command succeeded. */
  endBatch(): void {
    const batch = this.batch;
    this.batch = null;
    if (batch) this._pcReport(false);
    const before = this.roadBefore;
    this.roadBefore = this.cutCache = null;
    if (before && batch && batch.length > 0) this._roadReport(before);
    if (batch && batch.length > 0) {
      this._push(batch.length === 1 ? batch[0] : new BatchCommand(batch));
    }
  }

  /** Abort the open batch, reverting everything it did. Leaves no undo step. */
  cancelBatch(): void {
    this.beforeChange?.();
    const batch = this.batch;
    this.batch = null;
    this.roadBefore = this.cutCache = null;
    if (!batch) return;
    for (let i = batch.length - 1; i >= 0; i--) batch[i].undo(this.world);
    this.changes++;
    this._pcReset();   // nothing happened, so nothing to report
  }

  /**
   * Undo the last step. Does nothing while a stroke is open (it would split the rest of the drag into steps).
   * Returns 'politicalCapital' if the step displaces residents who moved in since and the city can't pay for it,
   * 'eventOn' if it would take away something a big event under way holds (a road built earlier that the marathon
   * now runs on). A refused step stays where it was on the stack.
   */
  undo(): 'politicalCapital' | 'eventOn' | null {
    if (this.batch) return null;
    this.beforeChange?.();
    const cmd = this.stack[this.stack.length - 1];
    if (!cmd) return null;
    const rewards = this.earned.get(cmd) ?? [];
    const owed = cmd.undoPcCost(this.world) + rewards.reduce((s, r) => s + r.reward, 0);
    if (owed > 0 && owed > this.world.budget.politicalCapital) return 'politicalCapital';
    this._pcReset();
    const held = heldNow(this.world);
    if (held) {
      // Tried, and if it broke what is held everything is put back EXACTLY as it was: the city, the step itself and
      // the random numbers. Copies of all three are taken first (only here: an undo while tiles are held). The step
      // is NOT run again: a second run would refuse in debt, half work in a stroke, and remember the city wrongly
      // (CITY-ONCALL on #1177 and #1179), so a later undo would pay out what was never paid.
      const before = serialize(this.world), rng = (this.world.rng as Partial<Rng>).state, step = keepCommand(cmd);
      this.world.events.hold();
      let back = false;
      try {
        cmd.undo(this.world);
        back = heldBroken(this.world, held);
        if (back) {
          restoreSaved(this.world, before);
          step();
          if (rng !== undefined) (this.world.rng as Rng).state = rng;
        }
      } finally {
        this.world.events.release(!back);
      }
      if (back) { this.changes++; this._pcReset(); return 'eventOn'; }
    } else cmd.undo(this.world);
    this.stack.pop();
    for (const r of rewards) takeBackReward(this.world, r.kind, r.reward);
    this.earned.delete(cmd);
    this.changes++;
    this._pcReport(true);
    this.redoStack.push(cmd);
    return null;
  }

  /** Redo the last undone step. 'eventOn' if a big event under way holds what it would take away (the step stays to redo later). */
  redo(): 'eventOn' | null {
    if (this.batch) return null;
    this.beforeChange?.();
    const cmd = this.redoStack.pop();
    if (!cmd) return null;
    // Re-execute against the current world. If it no longer applies
    // (e.g. funds ran out since), the step is dropped.
    this._pcReset();
    const before = roadSnapshot(this.world);
    cmd.failReason = null;
    if (this._execute(cmd)) {
      this.changes++;
      this._roadReport(before);
      this.stack.push(cmd);
      this.madeAt.set(cmd, this.world.tick);
      if (this.stack.length > MAX_STACK) this.earned.delete(this.stack.shift()!);
    } else if (cmd.failReason === 'eventOn') {
      this.redoStack.push(cmd);
      this._pcReset();
      return 'eventOn';
    }
    this._pcReport(false);
    return null;
  }

  /**
   * While a stroke is open: the buildings it has cut off from their road so
   * far (the world changes tile by tile as the player drags). Empty otherwise.
   */
  get cuttingOff(): readonly CutOffBuilding[] {
    if (!this.roadBefore) return [];
    const edits = this.world.grid.edits;
    if (!this.cutCache || this.cutCache.edits !== edits) this.cutCache = { edits, list: cutOffSince(this.world, this.roadBefore) };
    return this.cutCache.list;
  }

  /** Tell the UI which buildings this action left with no road. Undo never reports. */
  private _roadReport(before: RoadSnapshot): void {
    const buildings = cutOffSince(this.world, before);
    if (buildings.length > 0) this.world.events.emit('roadLost', { buildings });
  }

  private _push(cmd: Command): void {
    this.stack.push(cmd);
    this.madeAt.set(cmd, this.world.tick);
    if (this.stack.length > MAX_STACK) this.earned.delete(this.stack.shift()!);
    this.redoStack.length = 0;
  }
}
