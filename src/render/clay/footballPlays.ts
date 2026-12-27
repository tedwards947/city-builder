// The football played in the stadium on game days (drawn by clay/stadiumField.ts): what happens, with no drawing in it.
//
// A Match keeps the score, the downs and where the ball is, and calls the next play from them: runs and passes, a punt
// or a field goal on fourth down, a kick-off after a score. So the ball works its way up and down the field and no two
// drives look the same. It is only for show: nothing here reaches the sim or a save.
//
// Each play is worked out once, at the snap (simulate): the side with the ball runs its routes, the defenders block,
// mark and chase whoever has it. The result is a list of places ten times a second, which the drawing reads.
//
// Places are in yards: x 0–100 between the goal lines (−10 and 110 the back of the end zones), y −26.65 (the far
// touchline) to 26.65 (the near one). A play is worked out as if the side with the ball goes towards x = 100.

export const PLAYERS = 22, RATE = 10;
export type PlayKind = 'kickoff' | 'middle' | 'sweep' | 'short' | 'long' | 'punt' | 'goal';
/** How a player stands: on their feet, on the ground (tackled), or jumping for joy. */
export const STAND = 0, DOWN = 1, JOY = 2;

export interface Play {
  kind: PlayKind;
  /** The side that snaps or kicks the ball: 0 goes right, 1 left. */
  side: 0 | 1;
  /** How long it lasts (s), with the moment after the whistle. */
  secs: number;
  /** x, y, pose of each player (0–10 side 0, 11–21 side 1), a frame every 1/RATE s. */
  players: Float32Array;
  /** x, y and height of the ball, likewise. */
  ball: Float32Array;
  touchdown: boolean;
}

type Spot = [number, number];
type Path = [t: number, x: number, y: number][];
/** What a player does: follow `path`; else stick with opponent `mark` until `free`, then go for the ball at `speed`. */
interface Job { at: Spot; path?: Path; mark?: number; gap?: Spot; free?: number; speed?: number }
/** Where the ball is until `to` (s): in the hands of `by` (0–10 the side with the snap, 11–21 the other), flying, or lying. */
type Leg = { to: number; by: number } | { to: number; a: Spot; b: Spot; high: number } | { to: number; lie: Spot };
interface Script { off: Job[]; def: Job[]; ball: Leg[]; dead: number; secs: number; tackled: number; joy: number }

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

function along(p: Path, t: number): Spot {
  if (t <= p[0][0]) return [p[0][1], p[0][2]];
  for (let k = 1; k < p.length; k++) if (t < p[k][0]) {
    const f = (t - p[k - 1][0]) / (p[k][0] - p[k - 1][0]);
    return [p[k - 1][1] + (p[k][1] - p[k - 1][1]) * f, p[k - 1][2] + (p[k][2] - p[k - 1][2]) * f];
  }
  return [p[p.length - 1][1], p[p.length - 1][2]];
}

function simulate(s: Script, kind: PlayKind, side: 0 | 1, touchdown: boolean): Play {
  const n = Math.round(s.secs * RATE) + 1, players = new Float32Array(n * PLAYERS * 3), ball = new Float32Array(n * 3);
  const jobs = [...s.off, ...s.def], at: Spot[] = jobs.map((j) => [...j.at]);
  // Where the tackle will be made.
  const end: Spot = s.tackled >= 0 ? along(jobs[s.tackled].path!, s.dead) : [0, 0];
  let near: number[] = [], legStart = 0, leg = 0;
  for (let f = 0; f < n; f++) {
    const t = f / RATE;
    jobs.forEach((j, i) => { if (j.path) at[i] = along(j.path, t); });
    while (leg < s.ball.length - 1 && t >= s.ball[leg].to) legStart = s.ball[leg++].to;
    const b = s.ball[leg];
    const focus: Spot = 'by' in b ? at[b.by] : 'lie' in b ? b.lie : b.b, holder = 'by' in b ? b.by : -1;
    // The two defenders nearest to it make the tackle: they set off in time, at a pace a player can run.
    if (s.tackled >= 0 && near.length === 0 && t >= s.dead - (kind === 'long' ? 3.2 : 1.8)) {
      const them = s.tackled < 11 ? 11 : 0;
      near = Array.from({ length: 11 }, (_, k) => them + k).filter((i) => !jobs[i].path)
        .sort((p, q) => Math.hypot(at[p][0] - end[0], at[p][1] - end[1]) - Math.hypot(at[q][0] - end[0], at[q][1] - end[1])).slice(0, 2);
    }
    const cheer = s.joy >= 0 && t > s.dead;
    jobs.forEach((j, i) => {
      if (j.path || f === 0) return;
      let to: Spot | null = null, v = j.speed ?? 6, stop = 1.3;
      const other = i < 11 ? 11 : 0;
      if (cheer) {
        if (Math.floor(i / 11) === Math.floor(s.joy / 11)) { to = at[s.joy]; v = 8; stop = 2.2; }
      } else if (t >= s.dead) to = null;
      else if (near.includes(i)) { to = s.dead - t > 0.5 ? end : at[s.tackled]; stop = 0.7; v = Math.min(10, Math.max(v, Math.hypot(end[0] - at[i][0], end[1] - at[i][1]) / Math.max(0.1, s.dead - t))); }
      else if (j.mark !== undefined && t < (j.free ?? 99)) { const m = at[other + j.mark], g = j.gap ?? [1, 0]; to = [m[0] + g[0], m[1] + g[1]]; v = 8; stop = 0; }
      else if (t >= (j.free ?? 0)) to = focus;
      if (to) {
        const dx = to[0] - at[i][0], dy = to[1] - at[i][1], d = Math.hypot(dx, dy), go = Math.min(v / RATE, Math.max(0, d - stop));
        if (d > 0.01) at[i] = [at[i][0] + dx / d * go, at[i][1] + dy / d * go];
      }
      // Nobody stands inside somebody else.
      for (let k = 0; k < PLAYERS; k++) if (k !== i && !(near.includes(i) && k === s.tackled)) {
        const dx = at[i][0] - at[k][0], dy = at[i][1] - at[k][1], d = Math.hypot(dx, dy);
        if (d < 1.5 && d > 0.01) at[i] = [at[i][0] + dx / d * (1.5 - d) * 0.2, at[i][1] + dy / d * (1.5 - d) * 0.2];
      }
    });
    at.forEach((p, i) => {
      const x = clamp(p[0], -9.5, 109.5), y = clamp(p[1], -26, 26), o = (f * PLAYERS + (side ? (i + 11) % 22 : i)) * 3;
      players[o] = side ? 100 - x : x; players[o + 1] = side ? -y : y;
      players[o + 2] = t >= s.dead && (i === s.tackled || (s.tackled >= 0 && i === near[0] && Math.hypot(p[0] - end[0], p[1] - end[1]) < 3)) ? DOWN
        : cheer && Math.floor(i / 11) === Math.floor(s.joy / 11) && Math.hypot(p[0] - at[s.joy][0], p[1] - at[s.joy][1]) < 6 ? JOY : STAND;
    });
    let bx: number, by: number, bz: number;
    if ('by' in b) { bx = at[holder][0] + 0.5; by = at[holder][1] + 0.1; bz = holder === s.tackled && t >= s.dead ? 0.1 : 1; }
    else if ('lie' in b) { [bx, by] = b.lie; bz = 0; }
    else { const k = clamp((t - legStart) / (b.to - legStart), 0, 1); bx = b.a[0] + (b.b[0] - b.a[0]) * k; by = b.a[1] + (b.b[1] - b.a[1]) * k; bz = 1.2 + 4 * b.high * k * (1 - k); }
    ball[f * 3] = side ? 100 - bx : bx; ball[f * 3 + 1] = side ? -by : by; ball[f * 3 + 2] = bz;
  }
  return { kind, side, secs: s.secs, players, ball, touchdown };
}

// ── The line-ups ────────────────────────────────────────────────────────────
// With the ball: 0–4 the line, 5 tight end, 6 quarterback, 7 running back, 8–10 receivers. Without: 0–3 the line,
// 4–6 linebackers, 7–8 corners, 9–10 safeties.

const LINE = [-5.2, -2.6, 0, 2.6, 5.2];
const QB = 6, RB = 7, WR = 8;

function offense(x: number, y: number): Spot[] {
  return [...LINE.map((d): Spot => [x - 1, y + d]), [x - 1, y + 7.8], [x - 5, y], [x - 6, y + 3], [x - 1, -21], [x - 1, 21], [x - 2, -13]];
}
function defense(x: number, y: number): Job[] {
  const j = (dx: number, yy: number, o: Partial<Job>): Job => ({ at: [Math.min(108, x + dx), yy], ...o });
  return [
    j(1, y - 3.9, { mark: 0, free: 1.6, speed: 4.5 }), j(1, y - 1.3, { mark: 1, free: 1.8, speed: 4.2 }), j(1, y + 1.3, { mark: 3, free: 1.8, speed: 4.2 }), j(1, y + 3.9, { mark: 4, free: 1.6, speed: 4.5 }),
    j(5, y - 6, { free: 0.7, speed: 5.4 }), j(5.5, y, { free: 0.8, speed: 5 }), j(5, y + 6, { free: 0.7, speed: 5.4 }),
    j(6, -20, { mark: 8, gap: [1.6, 1], free: 2.6, speed: 6.8 }), j(6, 20, { mark: 9, gap: [1.6, -1], free: 2.6, speed: 6.8 }),
    j(13, -9, { free: 1.2, speed: 6 }), j(14, 8, { free: 1.2, speed: 6 }),
  ];
}
/** The routes of the ones without the ball: the line holds (`push` < 0) or drives forward, receivers run downfield. */
function routes(at: Spot[], push: number, secs: number): Job[] {
  return at.map((p, i) => {
    if (i <= 5) return { at: p, path: [[0, ...p], [0.8, p[0] + push * 0.5, p[1] * 1.02], [secs, p[0] + push * 2, p[1] * 1.04]] };
    if (i === QB) return { at: p, path: [[0, ...p], [1.2, p[0] - 1.5, p[1]], [secs, p[0] - 2, p[1]]] };
    if (i === RB) return { at: p, path: [[0, ...p], [1, p[0] + 1, p[1] + 2], [secs, p[0] + 4, p[1] + 5]] };
    return { at: p, path: [[0, ...p], [2, p[0] + 9, p[1] * 0.95], [Math.max(3, secs), p[0] + 13, p[1] * 0.85]] };
  });
}

/** What the last play leads to. */
type Next = 'play' | 'kickoff' | 'extra';

/** One game: which side has the ball, where, on which down; `next` plays on from there. */
export class Match {
  side: 0 | 1 = 0;
  /** The ball's place, as the side with it counts: 0 its own goal line, 100 the other's. */
  ballOn = 35;
  down = 1;
  toGo = 10;
  after: Next = 'kickoff';
  readonly score: [number, number] = [0, 0];
  private prev: PlayKind | null = null;
  private seed: number;

  constructor(seed: number) { this.seed = seed >>> 0; this.side = seed & 1 ? 1 : 0; }

  private rnd(a = 0, b = 1): number {
    this.seed = (this.seed + 0x6D2B79F5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return a + (b - a) * (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  }

  /** What the coach would call here; never the same twice running, but for kicks. */
  call(): PlayKind {
    if (this.after === 'kickoff') return 'kickoff';
    if (this.after === 'extra') return 'goal';
    if (this.down >= 4) return this.ballOn >= 62 ? 'goal' : 'punt';
    const odds: [PlayKind, number][] = [['middle', this.toGo > 8 && this.down > 2 ? 0.5 : 3], ['sweep', 2.4], ['short', 3], ['long', this.ballOn > 85 ? 0 : 2]];
    const open = odds.filter(([k]) => k !== this.prev);
    let r = this.rnd() * open.reduce((a, [, w]) => a + w, 0);
    for (const [k, w] of open) if ((r -= w) <= 0) return k;
    return 'short';
  }

  next(kind: PlayKind = this.call()): Play {
    this.prev = kind;
    if (kind === 'kickoff') return this.kickoff();
    if (kind === 'punt') return this.punt();
    if (kind === 'goal') return this.goal();
    return this.scrimmage(kind);
  }

  private turnOver(ballOn: number): void { this.side = this.side ? 0 : 1; this.ballOn = clamp(ballOn, 3, 97); this.down = 1; this.toGo = 10; this.after = 'play'; }

  private scrimmage(kind: 'middle' | 'sweep' | 'short' | 'long'): Play {
    const x = this.ballOn, y = this.rnd(-3, 3), side = this.side, way = this.rnd() < 0.5 ? -1 : 1;
    let gain: number, caught = true;
    if (kind === 'middle') gain = this.rnd() < 0.12 ? this.rnd(10, 22) : this.rnd(-1, 7);
    else if (kind === 'sweep') gain = this.rnd() < 0.2 ? this.rnd(12, 30) : this.rnd(-1, 9);
    else if (kind === 'short') { caught = this.rnd() < 0.78; gain = 5 + this.rnd(0, 9); }
    else { caught = this.rnd() < 0.6; gain = this.rnd(24, 46); }
    let end = clamp(x + gain, 2, 200);
    const touchdown = caught && end >= 99;
    if (touchdown) end = 105;
    const at = offense(x, y), who = kind === 'middle' || kind === 'sweep' ? RB : kind === 'long' ? WR + (way > 0 ? 1 : 0) : WR + (this.rnd() < 0.5 ? 2 : way > 0 ? 1 : 0);
    let dead: number, ball: Leg[], path: Path;
    if (who === RB) {
      const p = at[RB], hand: Spot = [x - 5.2, y + 1];
      if (kind === 'middle') {
        const hole = y + way * 1.3;
        path = [[0, ...p], [0.8, ...hand], [1.7, x + 0.5, hole]];
        dead = 1.7 + Math.max(0.5, Math.abs(end - x - 0.5) / 6.8);
        path.push([dead, end, hole + way * clamp((end - x) * 0.25, 0, 7)]);
      } else {
        const wide = way * 18;
        path = [[0, ...p], [0.8, ...hand], [0.8 + Math.abs(wide - hand[1]) / 7.6, x - 1.5, wide]];
        dead = path[2][0] + Math.max(0.5, Math.abs(end - x + 1.5) / 7.4);
        path.push([dead, end, wide + way * 3]);
      }
      ball = [{ to: 0.25, a: [x, y], b: at[QB], high: 0.2 }, { to: 0.8, by: QB }, { to: 99, by: RB }];
    } else {
      const p = at[who], deep = kind === 'long', reach = deep ? Math.min(end - (touchdown ? 4 : 2), 104) : x + 5;
      const thrown = deep ? 2.1 : 1.3, fly = deep ? 1.7 : 0.6, meet: Spot = [reach, p[1] * (deep ? 0.72 : 0.62)], quarter: Spot = [x - (deep ? 9 : 7), y];
      path = [[0, ...p], ...(deep ? [] : [[0.8, x + 4, p[1]] as Path[number]]), [thrown + fly, ...meet]];
      dead = thrown + fly + (caught ? Math.max(0.6, Math.abs(end - reach) / 7.6) : 0.3);
      path.push(caught ? [dead, end, meet[1] * 0.8] : [dead + 0.4, meet[0] + 1.5, meet[1]]);
      ball = [{ to: 0.25, a: [x, y], b: at[QB], high: 0.2 }, { to: thrown, by: QB }, { to: thrown + fly, a: quarter, b: meet, high: deep ? 9 : 1.2 }];
      ball.push(caught ? { to: 99, by: who } : { to: 99, lie: [meet[0] + 1.2, meet[1] + 0.6] });
      at[QB] = [x - 5, y];
      const off = routes(at, -0.9, dead);
      off[QB].path = [[0, x - 5, y], [thrown - 0.3, ...quarter], [99, ...quarter]];
      off[who].path = path;
      return this.finish(kind, side, off, ball, dead, end, caught ? who : -1, touchdown, x, y, caught, thrown + fly);
    }
    const off = routes(at, 1, dead);
    off[RB].path = path;
    // On a sweep the guard and the tight end lead the way round.
    if (kind === 'sweep') for (const [i, d] of [[way < 0 ? 1 : 3, 0], [5, 2.5]] as const) off[i].path = [[0, ...at[i]], [path[2][0] - 0.2, x + 1.5, way * (14 - d)], [dead, Math.min(104, Math.max(x + 3, end - 2 + d)), way * (15.5 - d)]];
    return this.finish(kind, side, off, ball, dead, end, RB, touchdown, x, y, true, 0.8);
  }

  private finish(kind: PlayKind, side: 0 | 1, off: Job[], ball: Leg[], dead: number, end: number, who: number, touchdown: boolean, x: number, y: number, moved: boolean, held: number): Play {
    const def = defense(x, y);
    for (const j of def) if (j.mark !== undefined && j.mark >= 8) j.free = Math.max(1.4, held);
    if (touchdown) for (const j of def) j.speed = (j.speed ?? 6) * 0.8;   // nobody catches the scorer
    const secs = dead + (touchdown ? 3.6 : 1.3);
    if (touchdown) { this.score[side] += 6; this.after = 'extra'; }
    else {
      this.after = 'play';
      const got = moved ? end - x : 0;
      this.ballOn = clamp(x + got, 2, 98); this.toGo -= got;
      if (this.toGo <= 0) { this.down = 1; this.toGo = 10; } else this.down++;
    }
    return simulate({ off, def, ball, dead, secs, tackled: touchdown ? -1 : who, joy: touchdown ? who : -1 }, kind, side, touchdown);
  }

  private punt(): Play {
    const x = this.ballOn, side = this.side, land: Spot = [Math.min(94, x + this.rnd(38, 48)), this.rnd(-14, 14)], back = this.rnd(3, 14);
    const at = offense(x, 0), foot: Spot = [x - 13, 0], fly = 2.7, caught = 1.5 + fly, end = land[0] - back, dead = caught + back / 6.5;
    at[QB] = [x - 14.5, 0]; at[RB] = [x - 7, 3];
    const off: Job[] = at.map((p, i) => i === QB ? { at: p, path: [[0, ...p], [0.9, ...p], [1.5, ...foot], [99, foot[0] + 0.01, 0]] } : { at: p, free: i < 8 ? 1.5 : 0.3, speed: i < 8 ? 6.6 : 7.8 });
    const def: Job[] = defense(x, 0).map((j, i) => i === 10
      ? { at: land, path: [[0, land[0] + 3, 0], [caught - 0.6, ...land], [caught, ...land], [dead, end, land[1] * 0.6]] }
      : i < 7 ? { at: j.at, mark: i, gap: [1.2, 0.4], free: 4.6, speed: 5 } : { at: [Math.min(104, x + 18 + i), (i - 8) * 14], speed: 0 });
    this.turnOver(100 - end);
    return simulate({ off, def, ball: [{ to: 0.7, a: [x, 0], b: at[QB], high: 0.6 }, { to: 1.5, by: QB }, { to: caught, a: foot, b: land, high: 15 }, { to: 99, by: 21 }], dead, secs: dead + 1.3, tackled: 21, joy: -1 }, 'punt', side, false);
  }

  private goal(): Play {
    const extra = this.after === 'extra', x = extra ? 85 : this.ballOn, side = this.side, good = this.rnd() < (extra ? 0.97 : 1.25 - (100 - x) / 80);
    const spot: Spot = [x - 7, 0], at = offense(x, 0), fly = 1 + (110 - x) / 28, over = 1.4 + fly;
    at[5] = [x - 1, 7.8]; at[QB] = [x - 7.4, 1.4]; at[RB] = [x - 10.5, -2.4]; at[8] = [x - 1, -7.8]; at[9] = [x - 2, 10.2]; at[10] = [x - 2, -10.2];
    const off: Job[] = at.map((p, i) => ({ at: p, path: i === RB ? [[0, ...p], [0.8, ...p], [1.4, x - 7.6, -0.4], [2, x - 6.4, 0.4], [99, x - 6.39, 0.4]] : [[0, ...p], [1.5, p[0] - (i === QB ? 0 : 0.5), p[1]], [99, p[0] - 0.4, p[1]]] }));
    const def: Job[] = Array.from({ length: 11 }, (_, i): Job => ({ at: i < 9 ? [x + 1, (i - 4) * 2.5] : [x + 5, i === 9 ? -5 : 5], mark: i < 5 ? i : undefined, gap: [1, 0.5], speed: i < 9 ? 1.6 : 0.5 }));
    // The kicker and those round the holder jump when it goes over.
    this.score[side] += good ? extra ? 1 : 3 : 0;
    if (good || extra) { this.after = 'kickoff'; } else this.turnOver(100 - x);
    if (good) off.forEach((j, i) => { if (i !== RB) j.path = [...j.path!.slice(0, 2), [over, j.path![1][1], j.path![1][2]], [over + 1.2, x - 6.4 + Math.cos(i * 0.63) * 3, 0.4 + Math.sin(i * 0.63) * 3.4]]; });
    return simulate({ off, def, ball: [{ to: 0.6, a: [x, 0], b: spot, high: 0.4 }, { to: 1.4, lie: spot }, { to: over, a: spot, b: [109, good ? 0 : 9], high: 9 }, { to: 99, lie: [109.5, good ? 0 : 9.5] }],
      dead: over, secs: over + (good ? 2.6 : 1.4), tackled: -1, joy: good ? RB : -1 }, 'goal', side, false);
  }

  private kickoff(): Play {
    const side = this.side, land: Spot = [this.rnd(92, 98), this.rnd(-10, 10)], end = this.rnd(66, 80), fly = 3.1, hit = 1.3, caught = hit + fly, dead = caught + (land[0] - end) / 7.2;
    const off: Job[] = Array.from({ length: 11 }, (_, i): Job => i === 5
      ? { at: [27, -1.5], path: [[0, 27, -1.5], [hit, 34.6, 0], [2.2, 38, 0.5], [dead, 52, 2]] }
      : { at: [33, (i - 5) * 4.6], free: hit - 0.2, speed: 8 });
    const def: Job[] = Array.from({ length: 11 }, (_, i): Job => i === 10
      ? { at: [97, 0], path: [[0, 97, 0], [caught - 0.8, ...land], [caught, ...land], [dead - (dead - caught) * 0.4, land[0] + (end - land[0]) * 0.6, land[1] * 0.4], [dead, end, land[1] * 0.4 + 4]] }
      : i < 5 ? { at: [47, (i - 2) * 9], mark: i * 2 + (i > 2 ? 1 : 0), gap: [2, 0], free: 5.5, speed: 6 } : { at: [i < 8 ? 64 : 80, ((i < 8 ? i - 6 : (i - 8.5) * 1.3)) * 11], mark: i, gap: [1.6, 0], free: 5.5, speed: 4 });
    for (const j of def.slice(5, 10)) j.mark = undefined, j.speed = 2.5, j.free = 3;
    this.turnOver(100 - end);
    return simulate({ off, def, ball: [{ to: hit, lie: [35, 0] }, { to: caught, a: [35, 0], b: land, high: 16 }, { to: 99, by: 21 }], dead, secs: dead + 1.3, tackled: 21, joy: -1 }, 'kickoff', side, false);
  }
}
