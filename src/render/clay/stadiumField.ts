// The game on the stadium's field while an event is on (owner, 2026-12-25: "we'll want plays to take place"): two sides
// of eleven and the ball, drawn in code over the painted pitch. What they play is clay/footballPlays.ts.
//
// The players come out of the tunnel once the stands are half full and go back in as they empty. They move by the game
// clock (gameClock): still while the game is paused, and only a little quicker at 2× and 3×, so it never looks
// frantic. With reduced motion they stand in one line-up. Left out when zoomed out, like the fans.

import type { EventStatus } from '../../sim/eventDays';
import { noteMotion, MOTION_FPS } from '../frameReport';
import { DOWN, JOY, Match, PLAYERS, RATE, STAND, type Play } from './footballPlays';

const FROM = 12, FULL = 18;
/** Where the players come out: the gap in the front stand, in the field's yards. */
const TUNNEL = [50.5, 45] as const;
/** The stands are this full (EventStatus intensity) while the players are out. */
const OUT = 0.5;

const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

const clock = { at: -1, sec: 0 };
/** Seconds of play so far: stands still at speed 0, and runs 1×, 1.15×, 1.3× at the three speeds. */
export function gameClock(now: number, speed: number): number {
  const dt = clock.at < 0 ? 0 : Math.max(0, Math.min(250, now - clock.at)) / 1000;
  clock.at = now;
  if (speed > 0) clock.sec += dt * (1 + 0.15 * (Math.min(3, speed) - 1));
  return clock.sec;
}

/** The same clock read without moving it on, for the sounds (audio/). */
export const gameClockNow = (): number => clock.sec;

type Mode = 'off' | 'walk' | 'set' | 'play' | 'leave';
const WAIT = 0.7, LEAVE = 5;

/** The game as it stands: a walk to the next line-up, a breath, the play, and again. */
export class FieldGame {
  mode: Mode = 'off';
  /** Seconds into this mode, and how long it lasts. */
  t = 0;
  len = 0;
  match = new Match(1);
  play: Play | null = null;
  /** x, y, pose of every player now; the ball's x, y, height. */
  readonly at = new Float32Array(PLAYERS * 3);
  readonly ball = new Float32Array(3);
  private from = new Float32Array(PLAYERS * 3);
  private fromTunnel = false;

  /** Moves on by `dt` seconds. `intensity` is the crowd's size (0 between games), `arriving` while it still grows. */
  step(dt: number, intensity: number, arriving: boolean, seed: number): void {
    if (intensity <= 0) { this.mode = 'off'; this.play = null; return; }
    if (this.mode === 'off') {
      if (intensity < OUT) return;
      this.match = new Match(seed);
      this.play = this.match.next();
      this.fromTunnel = arriving && intensity < 0.9;   // else the player has only now looked: the game is under way
      for (let i = 0; i < PLAYERS; i++) { this.from[i * 3] = TUNNEL[0]; this.from[i * 3 + 1] = TUNNEL[1]; }
      this.go(this.fromTunnel ? 'walk' : 'set', this.fromTunnel ? 7 : WAIT);
    }
    this.t += dt;
    // As the crowd leaves: finish the play in hand (unless time is short), then off.
    if (!arriving && this.mode !== 'leave' && intensity < OUT && (this.mode !== 'play' || this.t >= this.len || intensity < 0.25)) { this.from.set(this.at); this.go('leave', LEAVE); }
    while (this.mode !== 'leave' && this.t >= this.len) {
      const over = this.t - this.len;
      if (this.mode === 'walk') this.go('set', WAIT);
      else if (this.mode === 'set') this.go('play', this.play!.secs);
      else {
        this.place(this.play!, this.play!.secs);
        this.from.set(this.at); this.fromTunnel = false;
        this.play = this.match.next();
        let far = 0;
        for (let i = 0; i < PLAYERS; i++) far = Math.max(far, Math.hypot(this.from[i * 3] - this.play.players[i * 3], this.from[i * 3 + 1] - this.play.players[i * 3 + 1]));
        this.go('walk', Math.max(2.6, Math.min(5.5, far / 9)));
      }
      this.t = over;
    }
    this.pose();
  }

  private go(mode: Mode, len: number): void { this.mode = mode; this.t = 0; this.len = len; }

  private pose(): void {
    if (this.mode === 'play') { this.place(this.play!, this.t); return; }
    const p = this.play!;
    if (this.mode === 'set') { this.place(p, 0); return; }
    const leave = this.mode === 'leave', file = leave || this.fromTunnel;
    for (let i = 0; i < PLAYERS; i++) {
      // Through the tunnel one after another; between plays all together, each with a slightly different start.
      const late = file ? (i % 11) / 11 * 0.45 : (i * 7 % 11) / 11 * 0.15, k = Math.max(0, Math.min(1, (this.t / this.len - late) / (file ? 0.55 : 0.85))), e = k * k * (3 - 2 * k), o = i * 3;
      this.at[o] = this.from[o] + ((leave ? TUNNEL[0] : p.players[o]) - this.from[o]) * e;
      this.at[o + 1] = this.from[o + 1] + ((leave ? TUNNEL[1] : p.players[o + 1]) - this.from[o + 1]) * e;
      this.at[o + 2] = STAND;
    }
    // The officials have the ball on its spot for the next play.
    this.ball[0] = p.ball[0]; this.ball[1] = p.ball[1]; this.ball[2] = leave ? -1 : 0;
  }

  private place(p: Play, t: number): void {
    const last = p.ball.length / 3 - 1, f = Math.max(0, Math.min(last, t * RATE)), a = Math.floor(f), b = Math.min(last, a + 1), k = f - a, n = PLAYERS * 3;
    for (let j = 0; j < n; j++) this.at[j] = j % 3 === 2 ? p.players[a * n + j] : p.players[a * n + j] + (p.players[b * n + j] - p.players[a * n + j]) * k;
    for (let j = 0; j < 3; j++) this.ball[j] = p.ball[a * 3 + j] + (p.ball[b * 3 + j] - p.ball[a * 3 + j]) * k;
  }
}

/** Where the painted field is on screen: its middle, the back of its end zones, its touchlines; and the bowl's plot side (px). */
export interface FieldPlace { x0: number; x1: number; far: number; near: number; side: number }

// Side 0 in navy with gold helmets, side 1 in orange-red with white ones: apart in lightness as well as in colour.
const SHIRT = ['#22386f', '#e4512b'], HELMET = ['#f0bf3a', '#fbf7ee'], LEGS = ['#8d94a8', '#5a2018'];

export const field = new FieldGame();
let lastSec = -1;
const order = Array.from({ length: PLAYERS }, (_, i) => i);

/** The players and the ball at `sec` on the game clock. `seed`: another number each game. */
export function drawFieldGame(ctx: CanvasRenderingContext2D, p: FieldPlace, tile: number, status: EventStatus, sec: number, moving: boolean, seed: number): void {
  const dt = lastSec < 0 ? 0 : sec - lastSec;
  lastSec = sec;
  const on = status.eventToday && status.fans > 0 ? status.intensity : 0;
  if (reduced?.matches) {
    // One line-up, standing.
    if (on < OUT) { field.mode = 'off'; return; }
    if (field.mode !== 'set') { field.step(0, 0, false, 1); field.match.after = 'play'; const m = new Match(1); m.after = 'play'; m.ballOn = 42; field.play = m.next('middle'); field.at.set(field.play.players.subarray(0, PLAYERS * 3)); field.ball.set(field.play.ball.subarray(0, 3)); field.mode = 'set'; }
  } else field.step(dt, on, status.stage === 'ramp', seed);
  if (field.mode === 'off' || tile <= FROM) return;

  const was = ctx.globalAlpha, alpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  const yard = (p.x1 - p.x0) / 120, X = (x: number): number => p.x0 + (x + 10) * yard, Y = (y: number): number => (p.far + p.near) / 2 + y / 53.3 * (p.near - p.far);
  const h = p.side * 0.0155, w = h * 0.5, at = field.at;
  order.sort((a, b) => at[a * 3 + 1] - at[b * 3 + 1]);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(16,40,16,0.3)';
  for (const i of order) if (shown(at[i * 3 + 1])) ctx.fillRect(X(at[i * 3]) - w * 0.4, Y(at[i * 3 + 1]) - h * 0.08, w * 1.3, h * 0.2);
  if (field.ball[2] > 1.3) { ctx.beginPath(); ctx.ellipse(X(field.ball[0]), Y(field.ball[1]), h * 0.24, h * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
  for (const i of order) {
    const o = i * 3, team = i < 11 ? 0 : 1, x = X(at[o]);
    let y = Y(at[o + 1]);
    if (!shown(at[o + 1])) continue;
    if (at[o + 2] === DOWN) {
      ctx.fillStyle = LEGS[team]; ctx.fillRect(x - h * 0.5, y - w * 0.7, h * 0.35, w * 0.7);
      ctx.fillStyle = SHIRT[team]; ctx.fillRect(x - h * 0.2, y - w * 0.85, h * 0.42, w * 0.85);
      ctx.fillStyle = HELMET[team]; ctx.beginPath(); ctx.arc(x + h * 0.36, y - w * 0.4, h * 0.19, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    if (at[o + 2] === JOY) y -= h * 0.35 * Math.abs(Math.sin(sec * 7 + i * 1.7));
    // The legs swing with the ground covered, so they stop when the player does.
    const swing = Math.sin((at[o] + at[o + 1]) * 1.9 + i) * h * 0.1;
    ctx.fillStyle = LEGS[team];
    ctx.fillRect(x - w * 0.42 + swing, y - h * 0.34, w * 0.36, h * 0.34); ctx.fillRect(x + w * 0.06 - swing, y - h * 0.34, w * 0.36, h * 0.34);
    ctx.fillStyle = SHIRT[team]; ctx.fillRect(x - w * 0.5, y - h * 0.74, w, h * 0.44);
    if (at[o + 2] === JOY) { ctx.fillRect(x - w * 0.62, y - h * 1.05, w * 0.24, h * 0.4); ctx.fillRect(x + w * 0.38, y - h * 1.05, w * 0.24, h * 0.4); }
    ctx.fillStyle = HELMET[team]; ctx.beginPath(); ctx.arc(x, y - h * 0.84, h * 0.19, 0, Math.PI * 2); ctx.fill();
  }
  if (field.ball[2] >= 0) {
    const x = X(field.ball[0]), y = Y(field.ball[1]) - field.ball[2] * yard * 0.75 - h * 0.1;
    ctx.fillStyle = '#fff6e2'; ctx.beginPath(); ctx.ellipse(x, y, h * 0.27, h * 0.19, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7b3714'; ctx.beginPath(); ctx.ellipse(x, y, h * 0.21, h * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = was;
  if (moving && !reduced?.matches) noteMotion(MOTION_FPS);
}

/** Not those still (or again) inside the tunnel. */
const shown = (y: number): boolean => y < TUNNEL[1] - 2;
