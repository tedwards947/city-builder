// Save file schema and storage interface.
//
// VERSION history:
//   1 — initial format
//   2 — added serviceBuildings entity list and services layer (coverage system)
//   3 — added landValue layer; taxRates to budget; demand + avgLandValue to stats
//   4 — added abandoned + distress layers (Phase 7.5 abandonment)
//   5 — added fireRisk, fire, fireStation layers (Phase 7.5 fire)
//   6 — added missing derived layers (crime, education, sickness, etc.) and missing stats
//   7 — unified powerPlants/waterTowers/sewagePlants/serviceBuildings into buildings[]
//   8 — added visualVariant layer (Lot ID for persistent graphics)
//   9 — added politics (peak population for milestones, last PC regeneration)
//  10 — train stations shrank (persistence/stationResize.ts)
//  11 — merged 2×2 lots: devLevel may be 4, with the new `lot` layer (sim/lots.ts). Nothing to upgrade: an
//       older save has no merged lots. The number went up so that an older build refuses a newer save
//       rather than misreading level 4.
//  12 — the derived layers are no longer saved (DERIVED_LAYERS below: coverage, the road networks, congestion
//       and accessibility); a load works them out from the roads and buildings (Serializer.ts). A save FILE
//       also stores each layer run-length packed (SaveFile.ts). Nothing to upgrade: an older save still has
//       the layers and they are used as they are. The number went up so that an older build refuses a newer
//       save rather than loading a city with no coverage.
//  13 — the freeway ramp and diamond changed shape: old ones are removed and refunded (persistence/freewayReshape.ts)
//       Still 13: the freeway diamond was removed (2026-12-05). Any save's diamonds become four ramps each on every
//       load (persistence/freewayDiamond.ts); no number change, as a save without diamonds is as it was and an
//       older build reads the ramps as ramps.
//       Still 13: the Mega Mall shrank from 6×5 to 5×4 (2026-12-15). A mall saved at the old size is cut down
//       inside its old plot on every load (persistence/mallResize.ts); the tiles it gives up become empty land.
//       Still 13: the Police Headquarters shrank from 4×4 to 3×3 the same way (same file). The nuclear plant, the
//       seaport and the stadium GREW: new kinds for the new sizes (constants.ts currentKind), so nothing to upgrade.
//  14 — the Herculean Games went live (1.1, 2026-12-29). Nothing to upgrade. The number went up so that an older
//       build, where the Games were debug-only and dropped on a load, refuses a newer save rather than losing a
//       city's Games.
//  15 — the drive-in theater and its car cruise went live (1.2, 2026-12-29). Nothing to upgrade. The number went up
//       so that an older build, which does not know the 3×3 drive-in (it would cut it down to one tile and drop the
//       cruise), refuses a newer save rather than spoiling it.

import type { PeopleChangeSnapshot } from '../sim/peopleChange';
import { shrinkStations } from './stationResize';
import { removeOldFreewayPieces } from './freewayReshape';
import { convertFreewayDiamonds } from './freewayDiamond';
import { shrinkBuildings } from './mallResize';

export const SAVE_VERSION = 16;   // raising it: builds up to 1.3 delete copies made on leaving that they cannot read (leaveSave.ts LEAVE_SAVE_KEY)

/**
 * Layers that are worked out whole from the roads, the buildings and the last traffic pass, with no
 * memory of their own. Not saved since version 12: a save from before has them, a newer one does not.
 */
export const DERIVED_LAYERS = ['power', 'water', 'sewage', 'services', 'police', 'fireStation', 'school', 'hospital', 'roadNet', 'congestion', 'accessibility'] as const;

// ── Data shapes ──────────────────────────────────────────────────────────────

export interface SaveMeta {
  name: string;
  savedAt: number;    // Date.now()
  tick: number;
  population: number;
  money: number;
  /** The version and commit that wrote it (src/version.ts). Added without a version bump: missing = older. */
  build?: string;
  /** A random id for this one write, so two tabs' saves are never taken for each other (SaveManager). Added without a version bump: missing = written by an older build. */
  writeId?: string;
  /** Only on a copy made on leaving, never in a slot: the writes it was built on (persistence/leaveSave.ts). */
  base?: string[];
  /** Which page's run of this city wrote it, and how many edits it had made by then (SaveManager). Added without a version bump. */
  play?: string;
  edits?: number;
  /** The earlier runs this city holds the play of, each as [play, edits]: the newest few. */
  had?: [string, number][];
  /** Only on a copy made on leaving: it was built on since this page last wrote the city to a slot. */
  unsaved?: boolean;
  // Optional — informational only. Terrain is restored from saved bytes,
  // not regenerated, so these don't affect loading.
  mapSettings?: {
    width: number;
    height: number;
    waterAmount: 'low' | 'medium' | 'high';
    /** The New City "Countryside" choice, in a game with land to buy. Added without a version bump: missing = not chosen. */
    countryside?: 'farmland' | 'mixed' | 'dry' | 'verydry';
  };
  /**
   * The camera when it was saved: the tile at the middle of the view and the zoom (persistence/savedView.ts).
   * Added without a version bump: missing = the city opens at the centre of the map.
   */
  view?: { x: number; y: number; zoom: number };
}

export interface WorldSnapshot {
  width: number;
  height: number;
  seed: number;
  tick: number;
  budget: {
    money: number;
    politicalCapital: number;
    income: number;
    expenses: number;
    taxRates: { R: number; C: number; I: number };
  };
  stats: {
    population: number;
    powerSupply: number;
    powerDemand: number;
    waterSupply: number;
    waterDemand: number;
    sewageSupply: number;
    sewageDemand: number;
    servicesCoveredZones: number;
    rDemand: number;
    cDemand: number;
    iDemand: number;
    avgLandValue: number;
    avgCongestion: number;
    satisfaction: number;
  };
  character: {
    egalitarian: number;
    green: number;
    planned: number;
  };
  /** How neighbourhoods change (sim/peopleChange.ts). Added without a version bump: written only while it is on; missing = a city that settles at rest. */
  peopleChange?: PeopleChangeSnapshot;
  politics: {
    peakPopulation: number;
    regen: number;
    // Added after v9 without a version bump: missing in older saves, which
    // load with no ordinances.
    ordinances?: { active: string[]; suspended: string[] };
    requests?: { id: number; kind: string; x0: number; y0: number; x1: number; y1: number; openedTick: number; deadlineTick: number; needAtOpen?: number; seed?: number; homes?: number[]; samples?: number[]; heldDays?: number; builtAtOpen?: number[] }[];
    nextRequestId?: number;
    /** Added without a version bump: missing in older saves, where every kind may ask. */
    requestNotBefore?: Record<string, number>;
    /** Added without a version bump: the request kinds the player muted (missing or empty: none). */
    requestsMuted?: string[];
  };
  buildings: { tx: number; ty: number; kind: number; rot?: number }[];
  /** Added without a version bump: written only when the city has markers (sim/markers.ts). */
  markers?: { x: number; y: number; kind: string; zoom?: number; label?: string }[];
  /** Added without a version bump: the first real city's checklist, while it shows (tutorial/checklist.ts). */
  checklist?: { done: string[]; streets0?: number };
  /** Added without a version bump: written only while the city is the tutorial city (tutorial/rules.ts). */
  tutorial?: { step: number; graceUntil?: number; v?: number; fire?: number; drilled?: boolean };
  /** world.connections (sim/connections.ts): the outside connection points. Added without a version bump: missing = worked out on load from the map (what already runs to the edge first). */
  connections?: { kind: string; tile: number; unlockAt?: number }[];
  // Saves made before disasters were removed (DISASTERS_DESIGN.md) may also hold happenings, happeningResults,
  // nextHappeningId, disasters and disasterNotBefore. They are no longer read or written.
  /**
   * world.districts (sim/districts.ts). Added without a version bump: missing = none yet; the next game day
   * forms and names them (while districts are on). The few hours of saves from #818 wrote these under
   * `districts`, named before the trait checks and for every player: that key is no longer read or written, so
   * those cities are named afresh once districts are on for them.
   */
  namedDistricts?: { tile: number; name: number; day: number; gone?: number }[];
  /** world.cutOff (sim/politics.ts markCutOff): tile indices. Added without a version bump: missing = none. */
  cutOff?: number[];
  /**
   * world.districtOwn (sim/districts.ts): the districts' outlines, as the patch size and runs of (owner, count)
   * over the patches, owner an index into namedDistricts or -1. Added without a version bump: missing (or made
   * for another patch size) = drawn from the anchors on the next pass.
   */
  districtPatches?: { size: number; runs: number[] };
  /**
   * world.annex (sim/annex.ts): the map's plots (patch size, patch grid, runs of (plot, count) over the patches)
   * and the plots the city owns. Added without a version bump: missing (or not fitting the map) = the whole map
   * is owned, as in every save from before annexing.
   */
  annex?: { size: number; cols: number; rows: number; runs: number[]; owned: number[]; ground?: number[]; farmsteads?: number[]; roads?: number[] };
  /**
   * world.farmPlans (sim/farmland.ts): one list per farmstead the player placed: its anchor tile, the grid corner it
   * works round, then its driveway's tiles. Added without a version bump: missing = none (every farmstead works
   * round its nearest corner and has no driveway, as before).
   */
  farms?: number[][];
  /** No longer read or written: painted farm tiles of ?annex=1 test saves from before farmsteads (2026-12-13). Fields now follow from the farmsteads (sim/farmland.ts). */
  farmland?: number[];
  /** world.startDay: the calendar day the game began on (0–359). Added without a version bump: missing = 0 (1 Jan 1900), as every save before it. */
  startDay?: number;
  /** world.eventClock (sim/eventDays.ts). Added without a version bump: missing = the first event is set from the load. */
  eventClock?: { start: number; n: number; judged: number; wanted: number; arrived: number; stuckNow: number; pc: number; pcOwed: number; byTrain?: number; fares?: number };
  /** The last event's result (sim/eventDays.ts). Added without a version bump: missing = none yet. */
  /** World.landmarkHead (optional: absent in older saves and in cities with no station by a landmark). */
  landmarkHead?: Record<number, [number, number]>;
  /** World.recentTowers as tick, x, y, tick, x, y… (optional: absent in older saves and with no tower in the last game year). */
  recentTowers?: number[];
  lastEvent?: { tick: number; tx: number; ty: number; wanted: number; arrived: number; seats: number; stuckResidents: number; pc: number; declined: number; smooth?: boolean; reward?: number; byTrain?: number; fares?: number };
  /** world.bigEvent and world.bigEventLog (sim/bigEvents.ts). Added without a version bump: missing = none, as every save before them. */
  bigEvent?: import('../sim/bigEvents').BigEventState;
  /** world.cruise (sim/cruise.ts). Missing = none, as every save before it. */
  cruise?: import('../sim/cruise').CruiseState;
  bigEventLog?: Partial<Record<import('../sim/bigEvents').BigEventKind, import('../sim/bigEvents').BigEventRecord>>;
  /**
   * Never saved: set by an upgrade step (migrate) that changed something the
   * player should be told about, and shown once after the load (World.loadNotes).
   */
  upgradeNotes?: { stationsRebuilt?: number; freewayPiecesRemoved?: number; freewayPiecesRefund?: number; freewayDiamondsConverted?: number; freewayDiamondsRemoved?: number; freewayDiamondsRefund?: number };
  // Typed arrays are stored as-is — IndexedDB handles structured clone.
  // For wire transport (Phase 8), Serializer will convert to/from ArrayBuffer.
  // The layers marked optional that are in DERIVED_LAYERS are in saves up to version 11 only.
  layers: {
    terrain:   Uint8Array;
    zone:      Uint8Array;
    roadClass: Uint8Array;
    building:  Uint8Array;
    vegetation: Uint8Array;
    devLevel:  Uint8Array;
    /** Merged 2×2 lots (sim/lots.ts). Optional: saves from before version 11 have none. */
    lot?:      Uint8Array;
    power?:     Uint8Array;
    water?:     Uint8Array;
    sewage?:    Uint8Array;
    services?:  Uint8Array;
    landValue: Uint8Array;
    roadNet?:   Uint16Array;
    pollution: Uint8Array;
    crime:      Uint8Array;
    police?:     Uint8Array;
    congestion?:    Uint8Array;
    accessibility?: Uint8Array;
    abandoned:  Uint8Array;
    distress:   Uint8Array;
    fireRisk:   Uint8Array;
    fire:       Uint8Array;
    fireStation?: Uint8Array;
    school?:     Uint8Array;
    education:  Uint8Array;
    hospital?:   Uint8Array;
    sickness:   Uint8Array;
    recentDeath: Uint8Array;
    visualVariant: Uint8Array;
    // Optional: saves written before the vibe layers existed lack these.
    vibeEgalitarian?: Uint8Array;
    vibeGreen?:       Uint8Array;
    vibePlanned?:     Uint8Array;
    // Optional: saves written before rail existed lack it (no track).
    rail?: Uint8Array;
    /** world.layers.freeway (sim/freeway.ts). Added without a version bump: missing = no freeway. */
    freeway?: Uint16Array;
    // Optional: saves written before lots kept their age lack it (their clocks start at load).
    developedSince?:  Uint16Array;
    /** world.lotStreak (sim/lots.ts). Added without a version bump: missing = every streak starts from 0. */
    lotStreak?:       Uint8Array;
    /** world.house (sim/suburbs.ts): nicer houses. Added without a version bump: written only when a city has one, missing = none. */
    house?:           Uint8Array;
    /** world.eventStrain (sim/eventDays.ts). Added without a version bump: missing = no strain anywhere. */
    eventStrain?:     Uint8Array;
    /** world.eventStuck (sim/eventDays.ts). Added without a version bump: missing = nobody stuck yet. */
    eventStuck?:      Uint8Array;
  };
}

export interface SaveRecord {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16;
  userId: string;
  slot: number;
  meta: SaveMeta;
  snapshot: WorldSnapshot;
}

export interface SlotInfo {
  slot: number;
  meta: SaveMeta;
}

// ── Storage interface ─────────────────────────────────────────────────────────
//
// All methods are scoped to a userId so implementations (local or remote)
// naturally store data per-user. Swap LocalStore for RemoteStore — or use
// both — without changing SaveManager.

export interface IStore {
  /**
   * Copy the record in slot `from` to slot `to` exactly as stored (its save
   * version included, so an old save stays an old save), replacing what is
   * there. Does nothing if `from` is empty.
   */
  copy(userId: string, from: number, to: number): Promise<void>;
  /**
   * With `guard`: the record the slot holds is read and, if `guard` allows it, replaced, as ONE step that no other
   * tab's write can come between. If it refuses, nothing is written and this rejects with SaveConflictError.
   */
  save(userId: string, slot: number, meta: SaveMeta, snapshot: WorldSnapshot, guard?: SaveGuard): Promise<void>;
  load(userId: string, slot: number): Promise<SaveRecord | null>;
  list(userId: string): Promise<SlotInfo[]>;
  delete(userId: string, slot: number): Promise<void>;
}

// ── Migration ─────────────────────────────────────────────────────────────────

export type SaveGuard = (held: SaveRecord | null) => boolean;

/** The slot was written by another tab since this one last read or wrote it: nothing was written. */
export class SaveConflictError extends Error {
  readonly slot: number;
  /** What the slot holds now. */
  readonly meta: SaveMeta;
  readonly version: number;
  constructor(held: SaveRecord) {
    super('This slot was saved by another tab.');
    this.name = 'SaveConflictError';
    this.slot = held.slot;
    this.meta = held.meta;
    this.version = held.version;
  }
}

/** Which write a stored save is: its own id, or for one from an older build the time it was made. Compared for equality only. */
export function saveIdentity(meta: SaveMeta): string {
  return meta.writeId ?? `t${meta.savedAt}`;
}

/** A save written by a newer build than this one: it cannot be read here, and must not be half-loaded. */
export class NewerSaveError extends Error {
  readonly saveVersion: number;
  constructor(saveVersion: number) {
    super(`This city was saved by a newer version of the game (save version ${saveVersion}; this one reads up to ${SAVE_VERSION}). Reload the page to get the latest version.`);
    this.name = 'NewerSaveError';
    this.saveVersion = saveVersion;
  }
}

/** The record upgraded, step by step, to the current save version. Throws NewerSaveError for a save newer than this build. */
export function migrate(raw: unknown): SaveRecord {
  const r = raw as { version?: number };
  let rec = raw as SaveRecord;
  if (!r.version || r.version === 1) rec = upgradeV1toV2(rec);
  if ((rec as { version: number }).version === 2) rec = upgradeV2toV3(rec);
  if ((rec as { version: number }).version === 3) rec = upgradeV3toV4(rec);
  if ((rec as { version: number }).version === 4) rec = upgradeV4toV5(rec);
  if ((rec as { version: number }).version === 5) rec = upgradeV5toV6(rec);
  if ((rec as { version: number }).version === 6) rec = upgradeV6toV7(rec);
  if ((rec as { version: number }).version === 7) rec = upgradeV7toV8(rec);
  if ((rec as { version: number }).version === 8) rec = upgradeV8toV9(rec);
  if ((rec as { version: number }).version === 9) rec = { ...rec, version: 10, snapshot: shrinkStations(rec.snapshot) };
  if ((rec as { version: number }).version === 10) rec = { ...rec, version: 11 };
  if ((rec as { version: number }).version === 11) rec = { ...rec, version: 12 };   // nothing to change: its derived layers are used as saved
  if ((rec as { version: number }).version === 12) rec = { ...rec, version: 13, snapshot: removeOldFreewayPieces(rec.snapshot) };
  // 14 (1.1): nothing to change. The number moved because the Herculean Games went live: a build from before drops a
  // Games under way on a load (it was debug-only there), so it must refuse these saves and ask for a reload instead.
  if ((rec as { version: number }).version === 13) rec = { ...rec, version: 14 };
  // 15 (1.2): nothing to change. The number moved because the drive-in theater went live: a build from before cuts
  // it down to one tile and drops the cruise, so it must refuse these saves and ask for a reload instead.
  if ((rec as { version: number }).version === 14) rec = { ...rec, version: 15 };
  // 16 (1.3): nothing to change. The number moved because neighborhoods went live: a build from before drops a city's
  // nicer houses and how its places have changed, so it must refuse these saves and ask for a reload instead.
  if ((rec as { version: number }).version === 15) rec = { ...rec, version: 16 };
  if ((rec as { version: number }).version === 16) {
    const snapshot = shrinkBuildings(convertFreewayDiamonds(rec.snapshot));   // each gives the same object back when the city has none
    return snapshot === rec.snapshot ? rec : { ...rec, snapshot };
  }
  if ((rec as { version: number }).version > SAVE_VERSION) throw new NewerSaveError((rec as { version: number }).version);
  throw new Error(`Unknown save version: ${(rec as { version: number }).version}`);
}

function upgradeV8toV9(v8: SaveRecord): SaveRecord {
  const snap = v8.snapshot;
  return {
    ...v8,
    version: 9,
    snapshot: {
      ...snap,
      // The city is credited for the people it already has, so population
      // milestones it has passed count as reached and pay nothing on load.
      politics: { peakPopulation: snap.stats?.population ?? 0, regen: 0 },
    },
  };
}

function upgradeV7toV8(v7: SaveRecord): SaveRecord {
  const snap = v7.snapshot;
  const n = snap.width * snap.height;
  return {
    ...v7,
    version: 8,
    snapshot: {
      ...snap,
      layers: {
        ...snap.layers,
        visualVariant: new Uint8Array(n),
      },
    },
  };
}

function upgradeV6toV7(v6: SaveRecord): SaveRecord {
  const snap = v6.snapshot as any;
  const buildings = [
    ...(snap.powerPlants  ?? []).map((p: { tx: number; ty: number }) => ({ ...p, kind: 1 })),
    ...(snap.waterTowers  ?? []).map((p: { tx: number; ty: number }) => ({ ...p, kind: 2 })),
    ...(snap.sewagePlants ?? []).map((p: { tx: number; ty: number }) => ({ ...p, kind: 3 })),
    ...(snap.serviceBuildings ?? []),
  ];
  const { powerPlants: _pp, waterTowers: _wt, sewagePlants: _sp, serviceBuildings: _sb, ...restSnap } = snap;
  return {
    ...v6,
    version: 7,
    snapshot: { ...restSnap, buildings },
  };
}

function upgradeV5toV6(v5: SaveRecord): SaveRecord {
  const snap = v5.snapshot;
  const n = snap.width * snap.height;
  return {
    ...v5,
    version: 6,
    snapshot: {
      ...snap,
      stats: {
        ...snap.stats,
        avgCongestion: 0,
        satisfaction: 1,
      },
      layers: {
        ...snap.layers,
        vegetation: new Uint8Array(n),
        crime:      new Uint8Array(n),
        police:     new Uint8Array(n),
        congestion:    new Uint8Array(n),
        accessibility: new Uint8Array(n),
        school:     new Uint8Array(n),
        education:  new Uint8Array(n),
        hospital:   new Uint8Array(n),
        sickness:   new Uint8Array(n),
        recentDeath: new Uint8Array(n),
      },
    },
  };
}

function upgradeV4toV5(v4: SaveRecord): SaveRecord {
  const snap = v4.snapshot;
  const n = snap.width * snap.height;
  return {
    ...v4,
    version: 5,
    snapshot: {
      ...snap,
      layers: {
        ...snap.layers,
        fireRisk: new Uint8Array(n),
        fire:     new Uint8Array(n),
        fireStation: new Uint8Array(n),
      },
    },
  };
}

function upgradeV3toV4(v3: SaveRecord): SaveRecord {
  const snap = v3.snapshot;
  const n = snap.width * snap.height;
  return {
    ...v3,
    version: 4,
    snapshot: {
      ...snap,
      layers: {
        ...snap.layers,
        abandoned: new Uint8Array(n),
        distress:  new Uint8Array(n),
      },
    },
  };
}

function upgradeV2toV3(v2: SaveRecord): SaveRecord {
  const snap = v2.snapshot;
  const n = snap.width * snap.height;
  return {
    ...v2,
    version: 3,
    snapshot: {
      ...snap,
      budget: {
        ...snap.budget,
        taxRates: { R: 0.8, C: 1.2, I: 1.5 },
      },
      stats: {
        ...snap.stats,
        rDemand: 1, cDemand: 1, iDemand: 1, avgLandValue: 80,
      },
      layers: { ...snap.layers, landValue: new Uint8Array(n).fill(80) },
    },
  };
}

function upgradeV1toV2(v1: SaveRecord): SaveRecord {
  const snap = v1.snapshot as any;
  const n = snap.width * snap.height;
  return {
    ...v1,
    version: 2,
    snapshot: {
      ...snap,
      stats: { ...snap.stats, servicesCoveredZones: 0 },
      serviceBuildings: [],
      layers: { ...snap.layers, services: new Uint8Array(n) },
    },
  };
}
