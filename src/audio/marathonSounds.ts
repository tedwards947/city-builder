// The marathon's sounds (sfx/marathon.ts), timed to the race as it is drawn:
//
//   off       a wave starts: the paper horn, at the arch
//   finish    a pack reaches the arch: a plink each, at most once a minute (packs come round about every half minute)
//   held up   the finish crowd is stuck in traffic: once per jam, when the finish is on screen; again only once it has cleared
//   loops     the runners' feet, and the crowd at the finish

import type { World } from '../sim/World';
import { finishTile, MARATHON } from '../sim/marathon';
import { inPack } from '../render/clay/marathonCourse';
import { marathonCourse, marathonView } from '../render/marathonView';
import { RACE_FROM } from '../render/marathonRoute';
import { closeness, oneOffGain, QUIET, type BigEventSounds, type EventEar, type EventLoops, type Place } from './eventEar';

/** Least real time between two finishes, from the horn to a finish, and between two jams (ms). */
const FINISH_EVERY = 60_000, AFTER_HORN = 8000, STUCK_EVERY = 30_000;
/**
 * The finish crowd's jam on one traffic pass, against the medals' own limits: over silver's is a jam, and it lasts until
 * it is within gold's. (Residents held up and traffic crossing run high all through some gold races, so they tell nothing.)
 */
const JAM = MARATHON.medals.silver.jam, CLEAR = MARATHON.medals.gold.jam;

export class MarathonSounds implements BigEventSounds {
  /** Whether runners were at the arch when last looked; null: not known. */
  private atArch: boolean | null = null;
  private finishAt = -Infinity;
  private hornAt = -Infinity;
  private stuckAt = -Infinity;
  private jamHeard = false;
  /** The traffic pass last seen, and the crowd's jam on it (null: not known yet). */
  private pass: { session: number; seen: number; sum: number } | null = null;
  private jam: number | null = null;

  reset(): void { this.atArch = null; this.finishAt = this.hornAt = this.stuckAt = -Infinity; this.jamHeard = false; this.pass = null; this.jam = null; }

  /** A wave sets off (`bigEventSession`). */
  sessionStarts(world: World, _wave: number, ear: EventEar): void {
    const i = finishTile(world), W = world.grid.width;
    this.atArch = null;
    this.hornAt = ear.now;
    if (i < 0) return;
    const at = { tx: i % W, ty: Math.floor(i / W) };
    if (ear.onScreen(at)) ear.play('raceStart', { at, gain: oneOffGain(ear.tile) });
  }

  /** `sec`: the clock the runners are drawn by. */
  listen(world: World, ear: EventEar, sec: number): EventLoops {
    const e = world.bigEvent;
    if (e?.kind !== 'marathon' || e.phase !== 'running') { this.jamHeard = false; this.pass = null; this.jam = this.atArch = null; return QUIET; }
    if (ear.speed === 0) return QUIET;
    this.listenJam(world, ear);
    if (ear.tile <= RACE_FROM) { this.atArch = null; return QUIET; }
    const view = marathonView(world), course = view?.phase === 'race' ? marathonCourse(world, view) : null;
    if (!view || !course) { this.atArch = null; return QUIET; }

    const arch = course.tiles[course.start], finish: Place | null = arch ? { tx: arch.x, ty: arch.y } : null;
    if (view.wave && finish) {
      const here = inPack(course, course.start + 0.5, sec), arrives = here && this.atArch === false;
      this.atArch = here;
      if (arrives && ear.now - this.finishAt >= FINISH_EVERY && ear.now - this.hornAt >= AFTER_HORN && ear.onScreen(finish)
        && ear.play('raceFinish', { at: finish, gain: oneOffGain(ear.tile) })) this.finishAt = ear.now;
    } else this.atArch = null;

    const close = closeness(ear.tile);
    let feet = 0;
    if (view.wave) for (const t of course.tiles) {
      if (feet >= 1) break;
      const near = ear.nearness({ tx: t.x, ty: t.y });
      if (near > feet && inPack(course, course.at.get(t.i)! + 0.5, sec)) feet = near;
    }
    return { littleFeet: feet * close, venueHush: finish ? ear.nearness(finish) * close * (view.crowd ?? 0) : 0 };
  }

  private listenJam(world: World, ear: EventEar): void {
    const e = world.bigEvent!, tally = e.tallies[e.session];
    if (!tally || tally.start < 0 || tally.crowdJamSum === undefined) return;   // the break, or no pass judged yet: whatever was heard stays heard
    const seen = tally.seen ?? 0, sum = tally.crowdJamSum, was = this.pass;
    if (!was || was.session !== e.session || seen < was.seen) this.jam = null;
    else if (seen > was.seen) this.jam = (sum - was.sum) / (seen - was.seen);
    this.pass = { session: e.session, seen, sum };
    if (this.jam === null) return;
    if (this.jam <= CLEAR) { this.jamHeard = false; return; }
    if (this.jamHeard || this.jam <= JAM || ear.now - this.stuckAt < STUCK_EVERY) return;
    const i = finishTile(world), W = world.grid.width, at = { tx: i % W, ty: Math.floor(i / W) };
    if (i >= 0 && ear.onScreen(at) && ear.play('raceStuck', { at, gain: oneOffGain(ear.tile) })) { this.jamHeard = true; this.stuckAt = ear.now; }
  }
}
