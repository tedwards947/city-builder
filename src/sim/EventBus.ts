// Contextual event bus. Systems publish events with rich payloads.
// Future systems (political capital, city character, achievements) subscribe
// without knowing about the publisher.

import type { AbandonCause } from './abandonCauses';

export type EventPayload = Record<string, unknown>;
export type EventListener = (payload: EventPayload) => void;

// ── Alert-worthy event catalog ───────────────────────────────────────────────
// Every event type that the toast/alert UI should respond to is declared here.
// Systems must emit with at least these fields — extra fields are fine.
export type CityEvents = {
  // Resource shortages — emitted once on onset, once on recovery.
  powerShortage:    { supply: number; demand: number; deficit: number };
  powerRestored:    { supply: number; demand: number };
  waterShortage:    { supply: number; demand: number; deficit: number };
  waterRestored:    { supply: number; demand: number };
  sewageShortage:   { supply: number; demand: number; deficit: number };
  sewageRestored:   { supply: number; demand: number };
  // Crime
  crimeSpike:       { avgCrime: number; threshold: number; affectedTiles: number; tx: number; ty: number };  // tx, ty: the worst tile
  // Fire
  // `covered`: a fire station reaches the tile, so the fire will be out in a
  // few ticks and do no damage. (Optional so older emitters still type-check.)
  fireIgnition:     { tx: number; ty: number; zone: number; devLevel: number; covered?: boolean };
  fireSpreading:    { tx: number; ty: number };
  // A fire burned out without fire station coverage; `level` is the new dev level.
  fireDamage:       { tx: number; ty: number; zone: number; level: number };
  // The fires with no fire station in reach, summed up: at most one per
  // BALANCE.fire.reportCooldownTicks, and only when burning > 0 or damaged > 0.
  // `burning` = burning right now; `started` = began since the last report
  // (ignitions and spreads); `damaged` = buildings that lost a level since the
  // last report; (tx, ty) = the latest such fire, or the latest damage if none
  // started. Covered fires are never counted.
  fireReport:       { burning: number; started: number; damaged: number; tx: number; ty: number };
  // Budget (emitted by EconomySystem)
  budgetWarning:    { money: number; daysLeft: number }; // cooldown-throttled
  debtEntered:      { money: number };                   // once, when money drops below 0
  debtCleared:      { money: number };                   // once, when money is back to >= 0
  // The player moved the city's tax level (sim/tax.ts); percentages.
  taxLevelChanged:  { level: number; previous: number };
  // Debt as a failure condition (sim/debt.ts). `limit` is how far below zero money may go (positive).
  debtWarning:      { level: 'half' | 'limit'; money: number; limit: number }; // once each time money falls past the mark
  debtCountdown:    { daysLeft: number; money: number; limit: number };        // once a game day while past the limit
  gameOver:         { reason: 'debt'; money: number; limit: number };          // once: the mayor is removed
  debtRevived:      { money: number };                                         // the debug cheat cleared a game over
  // Abandonment (emitted by AbandonmentSystem)
  // `causes`: what was wrong with it at that moment (sim/systems/AbandonmentSystem.ts), never empty.
  tileAbandoned:    { tx: number; ty: number; zone: number; level: number; causes: readonly AbandonCause[] };
  // Zone growth (emitted by ZoneGrowthSystem)
  tileDeveloped:    { tx: number; ty: number; zone: number; level: number };
  // Four top-level lots became one 2×2 building (sim/lots.ts); (tx, ty) is its NW tile.
  lotMerged:        { tx: number; ty: number; zone: number; shape: 'square' | 'wide' | 'tall' };
  // Tax exodus: a home lost one level because the tax level is above neutral.
  // `level` is the level it has now (0 = an empty lot again).
  tileDeclined:     { tx: number; ty: number; zone: number; level: number; reason: 'tax' | 'event' | 'suburb' };
  /** An event day ended and was judged (sim/eventDays.ts EventResult). */
  /** A stadium event began (sim/eventDays.ts); `duration` in sim ticks. `eventDayEnded` is its end. */
  eventStarted:     { tick: number; tx: number; ty: number; duration: number };
  /** Big events (sim/bigEvents.ts): the bid, the start of the sessions, each session's start and end (with its medal), the result (medal null: called off). */
  /** The drive-in's car cruise (sim/cruise.ts): cars out, and back. */
  cruiseStart:      { tx: number; ty: number; tiles: number; shops: number };
  cruiseOver:       { shops: number; days: number };
  bigEventBid:      { kind: string; deadlineTick: number; money: number; pc: number };
  bigEventStarted:  { kind: string; sessions: number; tx: number; ty: number };
  bigEventSession:  { kind: string; session: number; of: number; start: boolean; medal: string | null; tx: number; ty: number };
  /** `wasBest`: the city's best medal in this kind from before this event (null: none), so the result can tell a better medal from a repeat. */
  bigEventEnded:    { kind: string; medal: string | null; wasBest: string | null; pc: number; boostDays: number; tx: number; ty: number };
  eventDayEnded:    { tick: number; tx: number; ty: number; wanted: number; arrived: number; seats: number; stuckResidents: number; pc: number; declined: number };
  // Political capital changed by one command (emitted by changePc in
  // sim/politics.ts; passive regeneration does not emit). `delta` is signed.
  // `undo` is true when the command is being undone. A drag emits one per
  // tile, and a refused auto road / zone fill emits changes and then their
  // reversals: for one message per player action, use pcAction instead.
  pcChanged:        { delta: number; reason: string; tx?: number; ty?: number; undo: boolean };
  // The city's population reached a milestone for the first time and was
  // paid `reward` political capital (emitted by PoliticsSystem; also a
  // pcChanged with reason 'milestone', which pcAction does not include).
  populationMilestone: { population: number; reward: number };
  // The city reached a rung of the growth ladder for the first time (sim/growthLadder.ts): its new title.
  // `reward` is the political capital a milestone at the same population paid (0 if none; that milestone's
  // own populationMilestone is emitted just before).
  cityRung:         { id: string; population: number; reward: number };
  // The city grew past a real city's population for the first time (`population` is that city's).
  biggerThan:       { id: string; population: number };
  // The net political-capital change of one finished player action (emitted
  // by CommandHistory): a single click, a whole drag / auto road / zone fill,
  // or one undo or redo step. Nothing is emitted for a net change of zero or
  // for a batch that was refused and taken back. (tx, ty) is the tile of the
  // action's last change. `undo` is true for an undo step.
  pcAction:         { delta: number; tx?: number; ty?: number; undo: boolean };
  // A player action (bulldozing a road, or upgrading it to a highway) left
  // these buildings with no street or avenue, so they stopped working
  // (sim/roadCutoff.ts; emitted by CommandHistory, never on undo).
  roadLost:         { buildings: import('./roadCutoff').CutOffBuilding[] };
  // Ordinances (src/sim/ordinances.ts). Enact and repeal come from the
  // player; suspend and resume from OrdinanceSystem when PC falls to 0 or
  // below and when it climbs above 0 again.
  ordinanceEnacted:  { id: string; cost: number };
  ordinanceRepealed: { id: string };
  ordinanceSuspended: { id: string };
  ordinanceResumed:  { id: string };
  // Resident requests (emitted by RequestSystem). The area is a tile rect;
  // `deadlineTick` is when it fails if not met.
  requestOpened: { id: number; kind: string; x0: number; y0: number; x1: number; y1: number; deadlineTick: number };
  /** `reward`: the PC paid; `openedTick`: when it was asked (CommandHistory takes the reward back if the step that met it is undone). */
  requestMet:    { id: number; kind: string; x0: number; y0: number; x1: number; y1: number; deadlineTick: number; reward?: number; openedTick?: number };
  requestFailed: { id: number; kind: string; x0: number; y0: number; x1: number; y1: number; deadlineTick: number };
  /** The player muted `kind` ("Stop asking about this"; `closed`: the open requests of it that closed, no penalty or reward), or turned it back on (`muted` false). */
  requestMuted:  { kind: string; muted: boolean; closed: number[] };
  // Healthcare
  deathEvent:       { tx: number; ty: number };
  healthcareCrisis: { avgSickness: number; threshold: number; affectedTiles: number; tx: number; ty: number };  // tx, ty: the sickest home
};

export class EventBus {
  private readonly listeners: Map<string, EventListener[]> = new Map();

  on(type: string, fn: EventListener): void {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type)!.push(fn);
  }

  off(type: string, fn: EventListener): void {
    const ls = this.listeners.get(type);
    if (!ls) return;
    const idx = ls.indexOf(fn);
    if (idx !== -1) ls.splice(idx, 1);
  }

  private kept: [string, EventPayload][] | null = null;

  /**
   * Keep back whatever is emitted from now until release(). For an action that may have to be taken back
   * (commands/CommandHistory.ts, while a big event holds tiles): nobody hears of what did not happen.
   */
  hold(): void { this.kept ??= []; }

  /** End hold(): send what was kept back, in order (`deliver`), or drop it. */
  release(deliver: boolean): void {
    const kept = this.kept;
    this.kept = null;
    if (deliver && kept) for (const [type, payload] of kept) this.emit(type, payload);
  }

  emit(type: string, payload: EventPayload): void {
    if (this.kept) { this.kept.push([type, payload]); return; }
    const ls = this.listeners.get(type);
    if (ls) for (const fn of ls) fn(payload);
  }
}
