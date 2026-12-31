// The Herculean Games' crowds round their venues, while a session is on (sim/games.ts):
//
//   AT THE DOORS   people walk in from the street as the session fills and out again as it empties, on the venue's own
//                  ground (owner: no fans on the streets, they would clash with the traffic). As on the stadium's plaza
//                  on a match day (stadiumCrowd.ts).
//   THE STADIUM    hosts the opening and the closing: its seats fill as for a match, and in place of the football the
//                  athletes parade under their banners, the fire bowl is lit and fireworks burst above the stadium while
//                  the teams stand and the stands are full (the closing: fewer teams, fewer fireworks). At athletics and on finals night, runners go round the track.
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

/** What the stadium hosts for the Games: the opening or the closing (a parade), or a race on the track. */
export type StadiumGames = 'opening' | 'closing' | 'athletics';

/**
 * The stadium's status with the Games' crowd in it while it hosts a session; its own on any other day. `games`: what
 * is on the field (null: its own football); `ceremony`: the opening or the closing.
 */
export function stadiumStatus(world: World): { status: EventStatus | null; ceremony: boolean; games: StadiumGames | null } {
  const own = eventStatus(world), c = own && venueCrowd(world, 'stadium');
  if (!own || !c) return { status: own, ceremony: false, games: null };
  const k = world.bigEvent!.session, key = BALANCE.games.sessions[k]?.key;
  const t = world.tick - world.bigEvent!.tallies[k].start, ticks = sessionLength(k);
  const games: StadiumGames = key === 'opening' || key === 'closing' ? key : 'athletics';
  return { games, ceremony: games !== 'athletics', status: { ...own, eventToday: true, ticksToEvent: 0, ticksLeft: ticks - t, stage: c.stage, phase: t / ticks, intensity: sessionIntensity(world), fans: c.fill * own.seats } };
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
/**
 * Whether the fireworks are on at `t` (0–1 through the session): while every team stands on the field and the stands are
 * full, before anyone goes home (the PM, 2026-12-28: they went off over empty stands). The teams are all in by 0.3 and the
 * first leaves at 0.72; the crowd drains from 0.8 (BALANCE.games.drain of a 300-tick ceremony).
 */
export function fireworksOn(t: number, closing = false): boolean { return t >= (closing ? 0.56 : 0.5) && t < 0.7; }

/** The people's size on the field: a spectator's in the stands, about twice that for the parade and the runners, so they read from afar. */
const FIELD_PEOPLE = 0.028;

export function drawParade(ctx: CanvasRenderingContext2D, f: { x0: number; x1: number; far: number; near: number; side: number }, tile: number, t: number, sec: number, closing = false): void {
  if (tile <= 12) return;
  const still = !ambientMoves(), h = f.side * FIELD_PEOPLE, wide = f.x1 - f.x0, deep = f.near - f.far, was = ctx.globalAlpha, fade = Math.min(1, (tile - 12) / 6);
  // The fire bowl at the far end: lit once the teams are in (a third of the way through), out at the closing's end.
  drawFireBowl(ctx, (f.x0 + f.x1) / 2, f.far + deep * 0.1, f.side * 0.05, still ? 1 : closing ? (t < 0.85 ? 1 : 0) : t > 0.33 ? 1 : 0, sec, still);
  // The closing: half the teams, together.
  (closing ? TEAMS.slice(0, TEAMS.length / 2) : TEAMS).forEach((colour, n) => {
    const at = still ? { u: (n + 0.5) / TEAMS.length, walking: false } : teamAt(n, t);
    if (!at) return;
    ctx.globalAlpha = was * fade * Math.min(1, at.u * 25, (1 - at.u) * 25);
    const x = f.x0 + at.u * wide, gap = wide / TEAMS.length * 0.32;
    for (let r = 0; r < FILES; r++) for (let k = 0; k < RANKS; k++) {
      const step = at.walking ? Math.abs(Math.sin(sec * 7 + k + r)) * h * 0.08 : 0;
      person(ctx, x - k * gap, f.far + deep * (0.34 + r * 0.16) - step, h, n * 5 + r * 3 + k, [colour]);
    }
    // The flag, carried ahead.
    const px = x + gap, py = f.far + deep * 0.58, top = py - h * 2.6, wave = still ? 0 : Math.sin(sec * 3 + n) * h * 0.12;
    person(ctx, px, py, h, n * 5 + 1, ['#fbf7ee']);
    ctx.strokeStyle = '#e9e2d0'; ctx.lineWidth = Math.max(0.6, h * 0.1); ctx.beginPath(); ctx.moveTo(px + h * 0.25, py - h * 0.3); ctx.lineTo(px + h * 0.25, top); ctx.stroke();
    ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(px + h * 0.25, top); ctx.lineTo(px + h * 1.45, top + wave); ctx.lineTo(px + h * 1.45, top + h * 0.8 + wave); ctx.lineTo(px + h * 0.25, top + h * 0.8); ctx.closePath(); ctx.fill();
  });
  ctx.globalAlpha = was;
  // Fireworks above the stadium while the stands are full (none with Reduce animation): fewer at the closing.
  if (!still && fireworksOn(t, closing)) {
    burst = [f.x0 - wide * 0.15, f.x1 + wide * 0.15, f.far - f.side * 0.3, f.side * 0.03, sec, closing ? 4 : 7];
    drawFireworks(ctx, ...burst);
  }
}

/** This frame's fireworks, for the night to draw over its shade (clay/venueGlow.ts). */
let burst: [number, number, number, number, number, number] | null = null;
export function drawFireworksAgain(ctx: CanvasRenderingContext2D): void { const b = burst; burst = null; if (b) drawFireworks(ctx, ...b); }

/** The fire bowl on its stand at (x, y): a dark bowl, and over it a flame that flickers (`lit` 0–1; still: steady). */
function drawFireBowl(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, lit: number, sec: number, still: boolean): void {
  ctx.fillStyle = '#8a7a64'; ctx.fillRect(x - h * 0.12, y - h * 0.9, h * 0.24, h * 0.9);
  ctx.fillStyle = '#4a3c2e'; ctx.beginPath(); ctx.ellipse(x, y - h * 0.9, h * 0.55, h * 0.18, 0, 0, Math.PI); ctx.fill();
  if (lit <= 0) return;
  const k = still ? 0 : sec * 9, tall = h * (1.1 + 0.18 * Math.sin(k) + 0.1 * Math.sin(k * 1.7)), was = ctx.globalAlpha;
  ctx.globalAlpha = was * lit;
  for (const [w, t, c] of [[0.5, 1, '#e2541f'], [0.34, 0.75, '#f39a2a'], [0.18, 0.5, '#ffe08a']] as const) {
    ctx.fillStyle = c; ctx.beginPath();
    ctx.moveTo(x - h * w, y - h * 0.92);
    ctx.quadraticCurveTo(x - h * w * 0.6, y - h * 0.92 - tall * t * 0.6, x + (still ? 0 : Math.sin(k * 0.6) * h * 0.06), y - h * 0.92 - tall * t);
    ctx.quadraticCurveTo(x + h * w * 0.6, y - h * 0.92 - tall * t * 0.6, x + h * w, y - h * 0.92);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = was;
}

const SPARKS = ['#ffd24a', '#ff6f61', '#7fd8ff', '#c9a0ff', '#ffffff'];
/**
 * `n` bursts above the stadium between x0 and x1, at about `top` (`h` their scale): each climbs from the stands on a
 * trail, opens into a glow and a double ring of sparks with streaks, and fades as it falls, 2.4 s a burst.
 */
function drawFireworks(ctx: CanvasRenderingContext2D, x0: number, x1: number, top: number, h: number, sec: number, n: number): void {
  const was = ctx.globalAlpha, rise = h * 9;
  for (let i = 0; i < n; i++) {
    const t = (sec + i * 0.53) % 2.4, x = x0 + (x1 - x0) * ((i * 0.37 + 0.12) % 1), y = top - h * (i % 3) * 1.6;
    const colour = SPARKS[i % SPARKS.length]!;
    if (t < 0.6) {
      // The climb: a bright head on a fading trail.
      const k = t / 0.6, hy = y + rise * (1 - k);
      ctx.strokeStyle = 'rgba(255,240,200,0.7)'; ctx.lineWidth = Math.max(1, h * 0.18);
      ctx.beginPath(); ctx.moveTo(x, hy + h * 2.2); ctx.lineTo(x, hy); ctx.stroke();
      ctx.fillStyle = '#fff4c8'; ctx.beginPath(); ctx.arc(x, hy, h * 0.32, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    const k = (t - 0.6) / 1.8, r = h * 5 * Math.sqrt(k), fall = k * k * h * 1.6, fade = 1 - k;
    // The glow behind the burst, brightest as it opens.
    ctx.globalAlpha = was * fade * 0.35;
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y + fall, r * 1.15, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = was * fade;
    ctx.strokeStyle = colour; ctx.lineWidth = Math.max(1, h * 0.16);
    for (let a = 0; a < 18; a++) {
      const ang = a / 18 * Math.PI * 2, cx = Math.cos(ang), cy = Math.sin(ang);
      ctx.beginPath(); ctx.moveTo(x + cx * r * 0.55, y + cy * r * 0.55 + fall); ctx.lineTo(x + cx * r, y + cy * r + fall); ctx.stroke();
      ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x + cx * r, y + cy * r + fall, h * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x + cx * r * 0.62, y + cy * r * 0.62 + fall, h * 0.16, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = was;
  }
}

/**
 * Athletics, and finals night at the stadium: eight runners round the track at the field's edge, a lap every 9 s, each
 * a little behind the last. Still with Reduce animation: spread round the bend.
 */
export function drawTrackRace(ctx: CanvasRenderingContext2D, f: { x0: number; x1: number; far: number; near: number; side: number }, tile: number, sec: number): void {
  if (tile <= 12) return;
  const still = !ambientMoves(), h = f.side * FIELD_PEOPLE * 1.2, was = ctx.globalAlpha, out = f.side * 0.018;
  ctx.globalAlpha = was * Math.min(1, (tile - 12) / 6);
  // The lane: a loop just outside the field, as a rectangle with round ends; u 0–1 round it.
  const x0 = f.x0 - out, x1 = f.x1 + out, y0 = f.far - out, y1 = f.near + out, r = (y1 - y0) / 2, straight = x1 - x0 - 2 * r;
  const lap = 2 * straight + 2 * Math.PI * r;
  const at = (u: number): [number, number] => {
    let d = ((u % 1) + 1) % 1 * lap;
    if (d < straight) return [x0 + r + d, y1];
    d -= straight;
    if (d < Math.PI * r) { const a = d / r; return [x1 - r + Math.sin(a) * r, y0 + r + Math.cos(a) * r]; }
    d -= Math.PI * r;
    if (d < straight) return [x1 - r - d, y0];
    d -= straight;
    const a = d / r; return [x0 + r - Math.sin(a) * r, y0 + r - Math.cos(a) * r];
  };
  // The lane itself, a red band round the field.
  ctx.strokeStyle = 'rgba(196,84,58,0.85)'; ctx.lineWidth = Math.max(1, h * 0.9);
  ctx.beginPath(); ctx.roundRect(x0, y0, x1 - x0, y1 - y0, r); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(0.5, h * 0.06);
  ctx.beginPath(); ctx.roundRect(x0, y0, x1 - x0, y1 - y0, r); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    // Strung out over a third of a lap, each at its own pace.
    const u = still ? 0.55 + i * 0.04 : sec / 9 * (1 - i * 0.012) - i * 0.04, [x, y] = at(u);
    const bob = still ? 0 : Math.abs(Math.sin(sec * 10 + i)) * h * 0.1;
    person(ctx, x, y - bob, h, i, TEAMS);
  }
  ctx.globalAlpha = was;
}
