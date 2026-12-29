import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MarathonSounds } from '../audio/marathonSounds';
import { GAP, inPack, layCourse, PACE, type Course } from '../render/clay/marathonCourse';
import { World } from '../sim/World';
import { FakeEar } from './fakeEar';

const race = vi.hoisted(() => ({ view: null as any, course: null as any }));
vi.mock('../render/marathonView', () => ({ marathonView: () => race.view, marathonCourse: () => race.course }));
vi.mock('../sim/marathon', async (orig) => ({ ...(await orig<typeof import('../sim/marathon')>()), finishTile: () => 5 * 64 + 5 }));

/** A square loop, 12 tiles a side, on a 64-tile map. */
function loop(): number[] {
  const out: number[] = [], n = 12;
  for (let k = 0; k < n; k++) out.push(5 * 64 + 5 + k);
  for (let k = 0; k < n; k++) out.push((5 + k) * 64 + 5 + n);
  for (let k = 0; k < n; k++) out.push((5 + n) * 64 + 5 + n - k);
  for (let k = 0; k < n; k++) out.push((5 + n - k) * 64 + 5);
  return out;
}

describe('the marathon\'s sounds', () => {
  let world: World, ear: FakeEar, sounds: MarathonSounds, sec: number, tally: any, course: Course;
  /** Runs the listener for `s` real seconds, as SoundEffects does. */
  const run = (s: number) => { for (let t = 0; t < s; t += 0.25) { ear.now += 250; if (ear.speed > 0) sec += 0.25 * (1 + 0.15 * (ear.speed - 1)); sounds.listen(world, ear, sec); } };
  const count = (name: string) => ear.names().filter((n) => n === name).length;
  beforeEach(() => {
    world = new World(64, 64, 7);
    tally = { start: 0, pop: 1000 };
    world.bigEvent = { kind: 'marathon', phase: 'running', session: 0, tallies: [tally, { start: -1 }] } as any;
    course = race.course = layCourse(loop(), 64, () => 1);
    race.view = { phase: 'race', routes: [], wave: true, crowd: 1 };
    ear = new FakeEar(); sounds = new MarathonSounds(); sec = 0;
  });

  it('plays the horn as each wave sets off, only with the arch on screen', () => {
    sounds.sessionStarts(world, 0, ear);
    ear.visible = false;
    sounds.sessionStarts(world, 0, ear);
    expect(ear.names()).toEqual(['raceStart']);
  });

  it('plays the finish as a pack reaches the arch, at most once a minute at any speed', () => {
    for (const speed of [1, 3]) {
      ear.speed = speed; ear.played = []; sounds.reset();
      run(600);
      const at = ear.played.map((p) => p.at);
      expect(at.length).toBeGreaterThanOrEqual(5);
      for (let k = 1; k < at.length; k++) expect(at[k] - at[k - 1]).toBeGreaterThanOrEqual(60_000);
    }
  });

  it('times the finish to the front of the pack', () => {
    let front = 0;
    const s = course.start + 0.5;
    while (inPack(course, s, front)) front += 0.01;
    while (!inPack(course, s, front)) front += 0.01;
    sec = front - 0.6; run(0.5);
    expect(count('raceFinish')).toBe(0);
    run(0.5);
    expect(count('raceFinish')).toBe(1);
    expect(GAP / PACE).toBeGreaterThan(1);   // the gap lasts longer than a listener tick
  });

  it('leaves the finish out right after the horn, off screen, zoomed out, and between the waves', () => {
    ear.visible = false; run(120);
    ear.visible = true; ear.tile = 10; run(120);
    ear.tile = 40; race.view.wave = false; run(120);
    expect(count('raceFinish')).toBe(0);
  });

  /** `s` seconds with a traffic pass judged every 2 s, the finish crowd's jam at `jam` on each. */
  const traffic = (s: number, jam: number) => { for (let k = 0; k < s / 2; k++) { tally.seen = (tally.seen ?? 0) + 1; tally.crowdJamSum = (tally.crowdJamSum ?? 0) + jam; run(2); } };

  it('plays the pile-up once per jam, and again only after it has cleared', () => {
    ear.tile = 10;   // the course's own sounds out of the way
    traffic(60, 0.3); expect(count('raceStuck')).toBe(0);
    traffic(300, 0.5); expect(count('raceStuck')).toBe(1);
    traffic(60, 0.3); traffic(60, 0.5);                       // eased, not cleared
    expect(count('raceStuck')).toBe(1);
    traffic(6, 0.1); traffic(60, 0.5);
    expect(count('raceStuck')).toBe(2);
  });

  it('counts a jam still there in the next wave as the same one', () => {
    ear.tile = 10;
    traffic(60, 0.5); expect(count('raceStuck')).toBe(1);
    world.bigEvent!.session = 1; run(60);                      // the break
    tally = { start: 100, pop: 1000 }; world.bigEvent!.tallies[1] = tally;
    run(4); traffic(60, 0.5);
    expect(count('raceStuck')).toBe(1);
  });

  it('keeps a jam off screen for when the player looks at it', () => {
    ear.visible = false; traffic(30, 0.5);
    expect(count('raceStuck')).toBe(0);
    ear.visible = true; run(1);
    expect(count('raceStuck')).toBe(1);
  });

  it('runs the feet and the crowd close by, and neither when paused, far out or over', () => {
    expect(sounds.listen(world, ear, 0)).toEqual({ littleFeet: 1, venueHush: 1 });
    race.view.wave = false;
    expect(sounds.listen(world, ear, 0)).toEqual({ littleFeet: 0, venueHush: 1 });
    race.view.wave = true;
    ear.speed = 0; expect(sounds.listen(world, ear, 0)).toEqual({});
    ear.speed = 1; ear.tile = 12; expect(sounds.listen(world, ear, 0)).toEqual({});
    ear.tile = 40; world.bigEvent!.phase = 'done'; expect(sounds.listen(world, ear, 0)).toEqual({});
  });
});
