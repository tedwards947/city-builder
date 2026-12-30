// How neighbourhoods change over the years (docs/people-mock/CHANGE.md; the PM, 2026-12-30). Debug only, and off unless
// PEOPLE_CHANGE.enabled: people.ts calls in here at a few points, and each call does nothing while it is off.
//
// Each patch (4 × 4 tiles, as in people.ts) remembers two numbers, saved with the city while this is on:
//   scene    how known its art scene is. It grows while artists are concentrated round it and fades once they've gone.
//            Artists like a new scene and go off a famous one; techies like any scene. That is what moves them on.
//   doneUp   how much nicer its homes have become. It grows while techies and the wealthy are ARRIVING (not merely
//            living there) where there is a scene, and homes age. The people read it as land value: the rich like it, the rest are priced out.
//            NOTHING ELSE READS IT: not the game's land value, tax or growth. It shows only through who lives there and the feel.
//
// The story: factories close or a place is cheap and near old industry → artists gather → the scene grows → techies come
// → homes are done up → artists leave for somewhere new → the scene fades → the homes age. A park slows it, a station
// speeds it up; nothing stops it.
//
// No world.rng: each place's small quirk comes from where it is. A city loaded without these numbers starts with no
// scene and nothing done up, its people where people.ts puts them, and changes from there.

import { PEOPLE_CHANGE as C } from '../data/peopleChange';
import { DAYS_PER_YEAR } from './established';
import type { World } from './World';

const NG = 8, SIN = 1, ART = 2, TEC = 3, WOR = 4, WEA = 6, P = 4;

/** What people.ts keeps per world, as far as this file needs it. */
export interface PeopleState {
  n: number; cols: number; rows: number;
  mix: Float32Array; goalMix: Float32Array;
  lives: Uint8Array;
  /** Each group's share of the city. */
  sizes: Float64Array;
}

/** The saved part: per patch, py * cols + px. */
export interface PeopleChangeSaved { scene: Float32Array; doneUp: Float32Array }

interface Run {
  /** The people's land-value rank of each patch, before doneUp (0 to 1). */
  rank: Float32Array;
  /** Techies and the wealthy at each patch yesterday (−1: not known yet). */
  rich: Float32Array;
  /** What the feel reads: scene and doneUp round each patch. */
  roundScene: Float32Array; roundUp: Float32Array;
  /** The people right round each patch (itself twice, its 8 neighbours once), RESIDENTS order; −1 first where nobody lives. */
  roundMix: Float32Array;
}
const runs = new WeakMap<World, Run>();

export const peopleChangeOn = (): boolean => C.enabled === true;

const sizeOf = (world: World): number => Math.ceil(world.grid.width / P) * Math.ceil(world.grid.height / P);

function runOf(world: World): Run {
  let r = runs.get(world);
  const n = sizeOf(world);
  if (!r || r.rank.length !== n) {
    r = { rank: new Float32Array(n).fill(0.5), rich: new Float32Array(n).fill(-1), roundScene: new Float32Array(n), roundUp: new Float32Array(n), roundMix: new Float32Array(n * NG) };
    runs.set(world, r);
  }
  return r;
}

/** A fresh, empty set of saved numbers for this map. */
export function emptyPeopleChange(world: World): PeopleChangeSaved {
  const n = sizeOf(world);
  return { scene: new Float32Array(n), doneUp: new Float32Array(n) };
}

// ── Hooks for people.ts ──────────────────────────────────────────────────────────────────────────────────

/** The land-value rank the people read at patch q: the city's own, plus how much it has been done up. */
export function doneUpRank(world: World, q: number, rank: number): number {
  if (!C.enabled) return rank;
  runOf(world).rank[q] = rank;
  const saved = world.peopleChange;
  return saved ? rank + saved.doneUp[q] : rank;
}

/** A place's fixed quirk for group j, −1 to 1, from where it is. */
export function quirkOf(px: number, py: number, j: number): number {
  const h = Math.imul((px * 73856093) ^ (py * 19349663) ^ ((j + 1) * 83492791), 2654435761) >>> 0;
  return (h / 4294967296) * 2 - 1;
}

/** Adds the scene and the place's quirk to each group's liking `u` (RESIDENTS order) of patch q. */
export function changeLikings(world: World, q: number, cols: number, u: Float64Array): void {
  if (!C.enabled) return;
  const sc = world.peopleChange?.scene[q] ?? 0;
  u[ART] += C.artScene * sc - C.artFame * sc * sc;
  u[TEC] += C.tecScene * sc;
  if (C.quirk) { const px = q % cols, py = (q - px) / cols; for (let j = 0; j < NG; j++) u[j] += C.quirk * quirkOf(px, py, j); }
}

/**
 * The feel at patch q, with history: Hipster reads the scene, and Post-gentrified (feel 5) needs the place to have been done up.
 * `round` holds the people round about at `a` (RESIDENTS order). Feel numbers as people.ts FEELS.
 */
export function changeFeel(world: World, q: number, round: ArrayLike<number>, a: number, scores: Float64Array): void {
  if (!C.enabled) return;
  const r = runOf(world);
  // These two read the people right round the place (people.ts reads a wider circle): a scene is a block or two.
  const t = q * NG, tight = r.roundMix[t] >= 0;
  const at = (j: number): number => (tight ? r.roundMix[t + j] : round[a + j]);
  scores[4] += 2.6 * (at(ART) - round[a + ART]) + 0.3 * (at(SIN) - round[a + SIN]) - 0.3 * (at(WEA) - round[a + WEA]) + C.hipsterScene * Math.min(1, r.roundScene[q]);
  // people.ts's own score, with "done up" in place of its stand-in for history (near old industry), and needed in full.
  const tec = at(TEC), wea = at(WEA), wor = at(WOR), art = at(ART), up = Math.min(1, r.roundUp[q] / C.gentrifiedDoneUp);
  scores[5] = (1.75 * tec + 0.5 * wea + 0.7 * Math.min(art, 0.2) - 0.25 * wor - 0.08 + 0.3) * up;
}

/** How strong a scene the artists round patch q make today, 0 to 1. */
function sceneTarget(s: PeopleState, mix: Float32Array, q: number): number {
  const A = Math.max(1e-6, s.sizes[ART]), cols = s.cols, x = q % cols;
  let a = mix[q * NG + ART], w = 1;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const xx = x + dx, o = q + dy * cols + dx;
    if (xx < 0 || xx >= cols || o < 0 || o >= s.n || !s.lives[o]) continue;
    a += C.sceneSpread * mix[o * NG + ART]; w += C.sceneSpread;
  }
  const from = Math.max(C.sceneFrom * A, C.sceneAtLeast);
  return Math.max(0, Math.min(1, (a / w - from) / Math.max(C.sceneSpan * A, C.sceneAtLeast)));
}

/** The scene and doneUp round each patch, for the feel. */
function rounds(world: World, s: PeopleState, mix: Float32Array): void {
  const r = runOf(world), saved = world.peopleChange!, cols = s.cols, rm = r.roundMix;
  for (let q = 0; q < s.n; q++) {
    const x = q % cols, t = q * NG;
    let sc = 0, up = 0, w = 0;
    for (let j = 0; j < NG; j++) rm[t + j] = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, o = q + dy * cols + dx;
      if (xx < 0 || xx >= cols || o < 0 || o >= s.n || !s.lives[o]) continue;
      const f = dx || dy ? 1 : 2;
      sc += f * saved.scene[o]; up += f * saved.doneUp[o]; w += f;
      for (let j = 0; j < NG; j++) rm[t + j] += f * mix[o * NG + j];
    }
    r.roundScene[q] = w ? sc / w : 0; r.roundUp[q] = w ? up / w : 0;
    if (w) for (let j = 0; j < NG; j++) rm[t + j] /= w;
    else rm[t] = -1;
  }
}

/**
 * Right after people.ts has settled a city it has just begun or loaded. A city without saved numbers starts with no scene
 * and nothing done up: its people are where people.ts puts them, nothing jumps at load, and scenes build from there.
 * Returns true if people.ts should look again (it never needs to now; kept so the hook can settle more if it must).
 */
export function restChange(world: World, s: PeopleState): boolean {
  if (!C.enabled) return false;
  if (!world.peopleChange || world.peopleChange.scene.length !== s.n) world.peopleChange = emptyPeopleChange(world);
  rounds(world, s, s.goalMix);
  runOf(world).rich.fill(-1);
  return false;
}

/** A game day: scenes grow and fade, homes are done up where the rich are arriving, and every home ages a day. */
export function changeDay(world: World, s: PeopleState): void {
  if (!C.enabled || !world.peopleChange) return;
  const r = runOf(world), saved = world.peopleChange, dt = 1 / DAYS_PER_YEAR;
  for (let q = 0; q < s.n; q++) {
    if (!s.lives[q]) {
      if (saved.scene[q] !== 0 || saved.doneUp[q] !== 0) { saved.scene[q] *= 1 - C.sceneFade * dt; saved.doneUp[q] *= 1 - C.doneUpFade * dt; }
      r.rich[q] = -1;
      continue;
    }
    const sc = saved.scene[q];
    saved.scene[q] = Math.min(C.sceneMax, Math.max(0, sc + dt * (C.sceneRise * sceneTarget(s, s.mix, q) - C.sceneFade * sc)));
    const rich = s.mix[q * NG + TEC] + s.mix[q * NG + WEA], before = r.rich[q];
    // Only where there is a scene: the rich come after the artists. Elsewhere their coming and going does nothing to the homes.
    const arriving = before >= 0 ? Math.max(0, (rich - before) / dt) * Math.min(1, saved.scene[q]) : 0;
    const up = saved.doneUp[q];
    saved.doneUp[q] = Math.min(C.doneUpMax, Math.max(0, up + dt * (C.doneUpRate * arriving * Math.max(0, 1 - r.rank[q] - up) - C.doneUpFade * up)));
    r.rich[q] = rich;
  }
  rounds(world, s, s.mix);
}

// ── Saving ───────────────────────────────────────────────────────────────────────────────────────────────

/** As saved: [patch, scene, doneUp, …] for the patches with either, each a byte (scene 0–sceneMax, doneUp 0–doneUpMax). */
export interface PeopleChangeSnapshot { patches: number[] }

export function savePeopleChange(world: World): PeopleChangeSnapshot | null {
  const saved = world.peopleChange;
  if (!C.enabled || !saved) return null;
  const patches: number[] = [];
  for (let q = 0; q < saved.scene.length; q++) {
    const a = Math.round(255 * Math.min(1, saved.scene[q] / C.sceneMax)), b = Math.round(255 * Math.min(1, saved.doneUp[q] / C.doneUpMax));
    if (a || b) patches.push(q, a, b);
  }
  return { patches };
}

export function loadPeopleChange(world: World, snap: PeopleChangeSnapshot | undefined): void {
  if (!snap || !Array.isArray(snap.patches)) return;
  const saved = emptyPeopleChange(world), n = saved.scene.length, p = snap.patches;
  for (let k = 0; k + 2 < p.length; k += 3) {
    const q = p[k];
    if (!Number.isInteger(q) || q < 0 || q >= n) continue;
    saved.scene[q] = (Math.max(0, Math.min(255, p[k + 1] | 0)) / 255) * C.sceneMax;
    saved.doneUp[q] = (Math.max(0, Math.min(255, p[k + 2] | 0)) / 255) * C.doneUpMax;
  }
  world.peopleChange = saved;
}
