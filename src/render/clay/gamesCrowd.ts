// The Herculean Games' crowds round their venues, while a session is on (sim/games.ts):
//
//   AT THE DOORS   people walk in from the street as the session fills and out again as it empties, on the venue's own
//                  ground (owner: no fans on the streets, they would clash with the traffic). As on the stadium's plaza
//                  on a match day (stadiumCrowd.ts).
//   THE STADIUM    hosts the opening and the closing: its seats fill as for a match, and in place of the football the
//                  athletes parade.
//   HOW MANY       the session's crowd, coming and going, times how full the venue is getting (venueFull), so a venue
//                  nobody can reach stands half empty.
//
// People are left out when zoomed out, and stand still with Reduce animation. Who sits inside the pool and the arena is
// clay/gamesArt.ts; the scoreboard over each venue is ui/gamesBoards.ts, drawn by fairPin.ts.

import { BALANCE } from '../../data/balance';
import { sessionIntensity } from '../../sim/bigEvents';
import { gamesVenue, sessionVenues, venueStats, type GamesVenue } from '../../sim/games';
import { eventStatus, type EventStatus } from '../../sim/eventDays';
import type { World } from '../../sim/World';
import { ambientMoves } from '../ambient';
import { DoorWalkers, person, walkRateAt } from './stadiumCrowd';

/** The clothes of the crowds painted at the pool's and the arena's doors. Eight: the walkers' `look` goes up in sevens, so seven would dress them all alike. */
export const SHIRTS = ['#d8483e', '#f2b93b', '#3b62b5', '#3f8f56', '#f1ece0', '#7d4ba0', '#e07f33', '#2f4a7a'];

/** Which part of the session it is: people arriving, everyone in, people leaving. */
export type CrowdStage = 'ramp' | 'peak' | 'drain';
export interface VenueCrowd { stage: CrowdStage; /** The crowd in now, 0–1. */ full: number; /** How full it gets, 0–1. */ fill: number }

/** The crowd at Games venue `v` now, or null when no session is on there. */
export function venueCrowd(world: World, v: GamesVenue): VenueCrowd | null {
  const e = world.bigEvent;
  if (e?.kind !== 'games' || e.phase !== 'running' || gamesVenue(world, v) === null || !sessionVenues(world, e.session).some((s) => s.v === v)) return null;
  const now = sessionIntensity(world), tally = e.tallies[e.session];
  if (now === 0 || !tally) return null;
  const t = world.tick - tally.start, G = BALANCE.games, ticks = sessionLength(e.session);
  const fill = venueStats(tally)[v]?.fill ?? 1;   // not judged yet: as if everyone gets in
  return { stage: t < G.ramp ? 'ramp' : t >= ticks - G.drain ? 'drain' : 'peak', full: now * fill, fill };
}

/** Session k's length in ticks (each has its own: BALANCE.games.sessions). */
function sessionLength(k: number): number {
  const G = BALANCE.games;
  return G.sessions[k]?.ticks ?? G.sessionTicks;
}

// ── At the doors of the pool and the arena ──────────────────────────────────

/** Where people walk, in tiles from the plot's top-left: along the street (x0–x1), to the steps (g0–g1), in at the door. */
const PATHS = {
  aquatics: { x0: 0.25, x1: 4.6, street: 3.97, g0: 2.05, g1: 2.95, gate: 3.86, door: 3.6 },
  arena: { x0: 0.2, x1: 3.8, street: 3.97, g0: 1.8, g1: 2.2, gate: 3.68, door: 3.5 },
} as const;
const walkers = { aquatics: new DoorWalkers(SHIRTS), arena: new DoorWalkers(SHIRTS) };

/** The people going in and out of the pool or the arena, its plot's top-left at (L, T), `tile` px a tile, at `sec` on the game clock. */
export function drawVenueWalkers(ctx: CanvasRenderingContext2D, world: World, v: 'aquatics' | 'arena', L: number, T: number, tile: number, sec: number): void {
  const c = venueCrowd(world, v), p = PATHS[v];
  walkers[v].draw(ctx, { x0: L + p.x0 * tile, x1: L + p.x1 * tile, street: T + p.street * tile, g0: L + p.g0 * tile, g1: L + p.g1 * tile, gate: T + p.gate * tile, door: T + p.door * tile },
    tile, c ? walkRateAt(c.stage === 'peak', c.fill) : 0, c?.stage === 'drain', sec);
}

// ── The opening and the closing, at the stadium ─────────────────────────────

/**
 * The stadium's status with the Games' crowd in it while it hosts a session; its own on any other day. `ceremony`:
 * the opening or the closing (the parade); athletics and finals night fill it without one.
 */
export function stadiumStatus(world: World): { status: EventStatus | null; ceremony: boolean } {
  const own = eventStatus(world), c = own && venueCrowd(world, 'stadium');
  if (!own || !c) return { status: own, ceremony: false };
  const k = world.bigEvent!.session, key = BALANCE.games.sessions[k]?.key;
  const t = world.tick - world.bigEvent!.tallies[k].start, ticks = sessionLength(k);
  return { ceremony: key === 'opening' || key === 'closing', status: { ...own, eventToday: true, ticksToEvent: 0, ticksLeft: ticks - t, stage: c.stage, phase: t / ticks, intensity: sessionIntensity(world), fans: c.fill * own.seats } };
}

/** The teams in the parade: their flags and shirts. */
const TEAMS = ['#d8483e', '#f2c53d', '#3b62b5', '#3f8f56', '#8e5aa8', '#e07f33', '#2f8f8a', '#f1ece0'];
const RANKS = 2, FILES = 4;
/** Where team `n` is on the field at `t` (0–1 through the session): u 0 its left end to 1 its right, or null when off it. They march in one after another, stand, and march out. */
export function teamAt(n: number, t: number): { u: number; walking: boolean } | null {
  const stand = (n + 0.5) / TEAMS.length;
  const set = 0.04 + (TEAMS.length - 1 - n) * 0.022, off = 0.72 + (TEAMS.length - 1 - n) * 0.016, pace = 0.2, leave = 0.16;   // the far end first, both ways
  if (t < set || t >= off + (1 - stand) * leave) return null;
  if (t < set + stand * pace) return { u: (t - set) / pace, walking: true };
  return t < off ? { u: stand, walking: false } : { u: stand + (t - off) / leave, walking: true };
}

/** The athletes' parade on the stadium's field (the field's corners on screen, `side` the bowl's plot), `t` 0–1 through the session, `sec` on the game clock. */
export function drawParade(ctx: CanvasRenderingContext2D, f: { x0: number; x1: number; far: number; near: number; side: number }, tile: number, t: number, sec: number): void {
  if (tile <= 12) return;
  const still = !ambientMoves(), h = f.side * 0.0155, wide = f.x1 - f.x0, deep = f.near - f.far, was = ctx.globalAlpha, fade = Math.min(1, (tile - 12) / 6);
  TEAMS.forEach((colour, n) => {
    const at = still ? { u: (n + 0.5) / TEAMS.length, walking: false } : teamAt(n, t);
    if (!at) return;
    ctx.globalAlpha = was * fade * Math.min(1, at.u * 25, (1 - at.u) * 25);
    const x = f.x0 + at.u * wide, gap = wide / TEAMS.length * 0.3;
    for (let r = 0; r < FILES; r++) for (let k = 0; k < RANKS; k++) {
      const step = at.walking ? Math.abs(Math.sin(sec * 7 + k + r)) * h * 0.08 : 0;
      person(ctx, x - k * gap, f.far + deep * (0.3 + r * 0.17) - step, h, n * 5 + r * 3 + k, [colour]);
    }
    // The flag, carried ahead.
    const px = x + gap, py = f.far + deep * 0.58, top = py - h * 2.6, wave = still ? 0 : Math.sin(sec * 3 + n) * h * 0.12;
    person(ctx, px, py, h, n * 5 + 1, ['#fbf7ee']);
    ctx.strokeStyle = '#e9e2d0'; ctx.lineWidth = Math.max(0.6, h * 0.1); ctx.beginPath(); ctx.moveTo(px + h * 0.25, py - h * 0.3); ctx.lineTo(px + h * 0.25, top); ctx.stroke();
    ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(px + h * 0.25, top); ctx.lineTo(px + h * 1.45, top + wave); ctx.lineTo(px + h * 1.45, top + h * 0.8 + wave); ctx.lineTo(px + h * 0.25, top + h * 0.8); ctx.closePath(); ctx.fill();
  });
  ctx.globalAlpha = was;
}
