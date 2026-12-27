// The football on the stadium's field (render/clay/footballPlays.ts, stadiumField.ts): it looks like a game, and is there only during one.

import { describe, it, expect } from 'vitest';
import { DOWN, Match, PLAYERS, RATE, type PlayKind } from '../render/clay/footballPlays';
import { FieldGame, gameClock } from '../render/clay/stadiumField';

const N = PLAYERS * 3;

describe('football plays', () => {
  it('mixes the plays, moves the ball both ways and scores now and then', () => {
    const seen = new Map<PlayKind, number>(), spots = new Set<number>();
    let touchdowns = 0, last: PlayKind | null = null, repeats = 0;
    for (let g = 1; g <= 40; g++) {
      const m = new Match(g);
      for (let k = 0; k < 30; k++) {
        const p = m.next();
        seen.set(p.kind, (seen.get(p.kind) ?? 0) + 1);
        spots.add(Math.round(p.ball[0] / 10));
        if (p.touchdown) touchdowns++;
        if (p.kind === last && !['kickoff', 'punt', 'goal'].includes(p.kind)) repeats++;
        last = p.kind;
        expect(m.ballOn).toBeGreaterThanOrEqual(2);
        expect(m.ballOn).toBeLessThanOrEqual(98);
      }
      last = null;
    }
    for (const k of ['kickoff', 'middle', 'sweep', 'short', 'long', 'punt', 'goal'] as const) expect(seen.get(k) ?? 0, k).toBeGreaterThan(20);
    expect(spots.size).toBeGreaterThan(8);
    expect(repeats).toBe(0);
    expect(touchdowns).toBeGreaterThan(40);
  });
  it('keeps every player on the field, at a pace a person can run, with the ball by a tackled carrier', () => {
    let fastest = 0, who = '', tackles = 0, joined = 0;
    for (let g = 1; g <= 20; g++) {
      const m = new Match(g);
      for (let k = 0; k < 20; k++) {
        const p = m.next(), frames = p.players.length / N;
        expect(p.secs).toBeGreaterThan(2);
        expect(p.secs).toBeLessThan(13);
        expect(p.players.every(Number.isFinite) && p.ball.every(Number.isFinite)).toBe(true);
        let outX = 0, outY = 0;   // the furthest from the middle; one expect a play, as one a player a frame took seconds
        for (let f = 0; f < frames; f++) for (let i = 0; i < PLAYERS; i++) {
          const o = f * N + i * 3;
          outX = Math.max(outX, Math.abs(p.players[o] - 50)); outY = Math.max(outY, Math.abs(p.players[o + 1]));
          if (f > 0) { const v = Math.hypot(p.players[o] - p.players[o - N], p.players[o + 1] - p.players[o - N + 1]) * RATE; if (v > fastest) { fastest = v; who = `${p.kind} side ${p.side} player ${i} frame ${f}/${frames}`; } }
        }
        expect(outX).toBeLessThanOrEqual(59.6);
        expect(outY).toBeLessThanOrEqual(26.1);
        const end = (frames - 1) * N, down = Array.from({ length: PLAYERS }, (_, i) => i).filter((i) => p.players[end + i * 3 + 2] === DOWN);
        if (down.length) {
          const b = p.ball.length - 3;
          expect(Math.min(...down.map((i) => Math.hypot(p.players[end + i * 3] - p.ball[b], p.players[end + i * 3 + 1] - p.ball[b + 1])))).toBeLessThan(1);
          tackles++; if (down.length === 2) joined++;
        }
      }
    }
    expect(fastest, who).toBeLessThan(13);
    expect(joined / tackles).toBeGreaterThan(0.9);   // somebody is there to bring them down
  });
});

describe('the game on the field', () => {
  it('is there only while the stands are filled, and plays on in between', () => {
    const g = new FieldGame();
    g.step(1, 0, false, 3); expect(g.mode).toBe('off');
    g.step(0.1, 0.3, true, 3); expect(g.mode).toBe('off');
    g.step(0.1, 0.55, true, 3); expect(g.mode).toBe('walk');
    const modes = new Set<string>();
    for (let k = 0; k < 1200; k++) { g.step(0.05, 1, false, 3); modes.add(g.mode); }
    expect([...modes].sort()).toEqual(['play', 'set', 'walk']);
    for (let k = 0; k < 400; k++) g.step(0.05, 0.4, false, 3);
    expect(g.mode).toBe('leave');
    expect(g.at.every((v, j) => j % 3 !== 1 || v > 44)).toBe(true);   // all in the tunnel
    g.step(0.05, 0, false, 3); expect(g.mode).toBe('off');
  });
  it('nobody jumps from one place to another between plays', () => {
    const g = new FieldGame();
    g.step(0.05, 1, false, 9);
    let was = Float32Array.from(g.at), most = 0;
    for (let k = 0; k < 4000; k++) {
      g.step(0.05, 1, false, 9);
      for (let i = 0; i < PLAYERS; i++) most = Math.max(most, Math.hypot(g.at[i * 3] - was[i * 3], g.at[i * 3 + 1] - was[i * 3 + 1]));
      was = Float32Array.from(g.at);
    }
    expect(most).toBeLessThan(2);
  });
  it('stands still while paused and hurries only a little at 3×', () => {
    const a = gameClock(1000, 1), b = gameClock(1200, 1), c = gameClock(1400, 0), d = gameClock(1600, 3);
    expect(b - a).toBeCloseTo(0.2);
    expect(c).toBe(b);
    expect(d - c).toBeCloseTo(0.26);
  });
});
