// The Herculean Games' sounds (sfx/games.ts), timed to what is drawn at the venues:
//
//   sessions    each one opens with the front-of-house chime, at a venue of its own that is on screen
//   ceremonies  the fire bowl catching (opening) and the first fireworks (closing), once each
//   the pool    now and then a dive, its splash on the diver's (or the race's start)
//   the arena   now and then a tumble landing, or a volley; two sounds each, turn about
//   loop        the crowd at the venue nearest the middle of the screen

import { BALANCE } from '../data/balance';
import type { World } from '../sim/World';
import { gamesVenue, sessionVenues, type GamesVenue } from '../sim/games';
import { fireworksOn, stadiumStatus, venueCrowd } from '../render/clay/gamesCrowd';
import { BOARDS } from '../render/clay/poolArt';
import { DIVE, diverAt, raceAt } from '../render/clay/swimming';
import { FIRE_AT, LAND_AT, SPLASH_AT } from './sfx/games';
import { closeness, middle, oneOffGain, QUIET, type BigEventSounds, type EventEar, type EventLoops, type Place } from './eventEar';

/** The bowl is lit this far through the opening (clay/gamesCrowd.ts drawParade). */
const LIT = 0.33;
/** People and players are drawn from this tile size, px (stadiumCrowd.ts; poolArt.ts, arenaArt.ts). */
const STADIUM_FROM = 12, VENUE_FROM = 14;
/** Least real time between two sounds of one venue, and between any two of them (ms). */
export const SPORT_EVERY = 28_000, SPORT_GAP = 9000;
/** How far ahead a moment is looked for beyond its sound's lead: a listener tick, and a little over (s). */
const LOOK = 0.4;
const TUMBLE = 7, LANDS = 4.5, VOLLEY = 1.6;   // arenaArt.ts: a routine and its landing, one crossing of the net (s)

/** Seconds on the drawing's clock until the next splash within `most`, or null. */
export function nextSplash(sec: number, diving: boolean, most: number): number | null {
  const wet = (s: number): boolean => (diving ? diverAt(s + DIVE / 2, BOARDS).splash >= 0 : raceAt(s)[0].is === 'swim');
  let was = wet(sec);
  for (let x = 0.03; x <= most; x += 0.03) {
    const is = wet(sec + x);
    if (is && !was) return x;
    was = is;
  }
  return null;
}
const until = (sec: number, every: number, at: number): number => (((at - sec) % every) + every) % every;

export class GamesSounds implements BigEventSounds {
  /** The ceremony heard: its session and how far through it was when last looked. */
  private stage: { session: number; t: number } | null = null;
  private readonly lastAt = new Map<GamesVenue, number>();
  private anyAt = -Infinity;
  private hops = 0;
  private volleys = 0;

  reset(): void { this.stage = null; this.lastAt.clear(); this.anyAt = -Infinity; }

  /** Session `k` opens (`bigEventSession`). */
  sessionStarts(world: World, k: number, ear: EventEar): void {
    for (const { v } of sessionVenues(world, k)) {
      const g = gamesVenue(world, v), at = g && middle(world, g.tiles);
      if (at && ear.onScreen(at)) { ear.play('gamesSession', { at, gain: oneOffGain(ear.tile) }); return; }
    }
  }

  /** `sec`: the clock the divers and players are drawn by. */
  listen(world: World, ear: EventEar, sec: number): EventLoops {
    const e = world.bigEvent;
    if (e?.kind !== 'games' || e.phase !== 'running') { this.stage = null; return QUIET; }
    if (ear.speed === 0) return QUIET;
    this.listenCeremony(world, ear);
    if (ear.tile <= STADIUM_FROM) return QUIET;
    let hush = 0;
    const key = BALANCE.games.sessions[e.session]?.key;
    for (const { v } of sessionVenues(world, e.session)) {
      const crowd = venueCrowd(world, v), g = crowd && crowd.full > 0 ? gamesVenue(world, v) : null;
      if (!crowd || !g) continue;
      const at = middle(world, g.tiles);
      hush = Math.max(hush, ear.nearness(at) * Math.min(1, crowd.full * 1.3));
      // Nothing is drawn at play before the seats start to fill (gamesArt.ts gamesLook).
      if (v !== 'stadium' && crowd.full > 0.1 && ear.tile > VENUE_FROM && ear.onScreen(at)) this.listenSport(v, key ?? '', at, ear, sec);
    }
    return { venueHush: hush * closeness(ear.tile) };
  }

  private listenCeremony(world: World, ear: EventEar): void {
    const s = stadiumStatus(world), e = world.bigEvent!;
    if (!s.ceremony || !s.status) { this.stage = null; return; }
    const ticks = BALANCE.games.sessions[e.session]?.ticks ?? BALANCE.games.sessionTicks;
    const t = s.status.phase, was = this.stage?.session === e.session ? this.stage.t : null;
    this.stage = { session: e.session, t };
    if (was === null) return;   // just come upon: what has happened already isn't heard late
    // Two ticks a second at 1×: the hum starts early enough for the fire to catch in the picture.
    const lead = FIRE_AT * 2 * ear.speed / ticks;
    const fire = s.games === 'opening' && was <= LIT - lead && t > LIT - lead;
    const rockets = s.games === 'closing' && !fireworksOn(was, true) && fireworksOn(t, true);
    if (!fire && !rockets) return;
    const g = gamesVenue(world, 'stadium'), at = g && middle(world, g.tiles);
    if (at && ear.onScreen(at)) ear.play(fire ? 'gamesFire' : 'gamesFireworks', { at, gain: oneOffGain(ear.tile) });
  }

  private listenSport(v: GamesVenue, key: string, at: Place, ear: EventEar, sec: number): void {
    if (ear.now - (this.lastAt.get(v) ?? -Infinity) < SPORT_EVERY || ear.now - this.anyAt < SPORT_GAP) return;
    const pace = 1 + 0.15 * (ear.speed - 1);   // stadiumField.ts gameClock
    const gain = oneOffGain(ear.tile);
    // Real seconds until the sound must start for its moment, `lead` seconds in, to meet the drawing's.
    const start = (moment: number | null, lead: number): number | null => { const d = moment === null ? -1 : moment / pace - lead; return d >= 0 && d <= LOOK ? d : null; };
    let played = false;
    if (v === 'aquatics') {
      const delay = start(nextSplash(sec, key === 'diving', (SPLASH_AT + LOOK) * pace), SPLASH_AT);
      played = delay !== null && ear.play('gamesDive', { at, gain, delay });
    } else if (key === 'athletics') {
      const delay = start(until(sec, TUMBLE, LANDS), LAND_AT);
      played = delay !== null && ear.play(this.hops % 2 ? 'gamesHop' : 'gamesTumble', { at, gain, delay });
      if (played) this.hops++;
    } else {
      const delay = start(until(sec, VOLLEY, 0), 0);
      played = delay !== null && ear.play(this.volleys % 2 ? 'gamesHuddle' : 'gamesBalloon', { at, gain, delay });
      if (played) this.volleys++;
    }
    if (played) { this.lastAt.set(v, ear.now); this.anyAt = ear.now; }
  }
}
