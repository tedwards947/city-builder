import type { EventEar, Place } from '../audio/eventEar';

/** An ear for the event sound tests: near and on screen unless told otherwise, keeping what was played and when. */
export class FakeEar implements EventEar {
  now = 1_000_000; speed = 1; tile = 40; visible = true;
  played: { name: string; at: number; delay: number }[] = [];
  onScreen(_at: Place): boolean { return this.visible; }
  nearness(_at: Place): number { return this.visible ? 1 : 0; }
  play(name: string, opts: { delay?: number }): boolean { this.played.push({ name, at: this.now, delay: opts.delay ?? 0 }); return true; }
  names(): string[] { return this.played.map((p) => p.name); }
}
