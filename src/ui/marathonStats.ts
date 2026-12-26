// The marathon's live numbers in words, in the fair's shape (ui/fairStats.ts), so the same scoreboard pin (drawn at
// graphics' marathonPinAt, by the start/finish) and the same Inspect rows (on any course tile) show it.
//
//   Preparing  the days to the race, and real minutes.
//   A wave     "Wave 1 of 2 · 40 s left", spectators out, residents held up, the medal it is on track for, three gauges.
//   The break  "Break · wave 2 in 50 s", and the wave just over's gauges and medal: what to fix before the next.

import type { World } from '../sim/World';
import { bigEventDef, bigSessionOn, sessionSeats, visitorsShown, type Medal, type SessionTally } from '../sim/bigEvents';
import { MARATHON, tallyCross, tallyFill, tallyHeld, waveMedal } from '../sim/marathon';
import { BALANCE } from '../data/balance';
import { t } from '../i18n';
import { gauge, type FairGauge, type FairStats } from './fairStats';

const TICKS_PER_SECOND = 2;   // at 1×
const num = (n: number): string => Math.round(n).toLocaleString('en-US');
const pct = (x: number): string => Math.round(x * 100) + '%';
const pct1 = (x: number): string => (x * 100).toFixed(1) + '%';
/** Real minutes at 1× for some game days. */
export const realMinutes = (days: number): number => Math.max(1, Math.round(days * BALANCE.ticksPerDay / TICKS_PER_SECOND / 60));

/** A wave's three gauges: spectators in, residents held up, traffic still crossing the course. */
export function waveGauges(tal: SessionTally): FairGauge[] {
  const { gold: g, silver: s } = MARATHON.medals, fill = tallyFill(tal), held = tallyHeld(tal), cross = tallyCross(tal);
  return [
    gauge(t('ui.marathon.gauge.in'), pct(fill), fill, 0, s.fill, g.fill, 1),
    gauge(t('ui.marathon.gauge.held'), pct1(held), held, 2 * s.held, s.held, g.held, 0),
    gauge(t('ui.marathon.gauge.cross'), pct(cross), cross, Math.min(1, 2 * s.cross), s.cross, g.cross, 0),
  ];
}

/** The marathon's numbers now, or null with none being prepared or run. */
export function marathonStats(world: World): FairStats | null {
  const e = world.bigEvent, def = bigEventDef('marathon');
  if (!e || !def || e.kind !== 'marathon' || e.phase === 'done') return null;
  if (e.phase === 'preparing') {
    const days = Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay));
    return { head: t('ui.marathon.daysLeft', { n: days, min: realMinutes(days) }) };
  }
  const tal = e.tallies[e.session], out: FairStats = { head: '' };
  const judged = (x: SessionTally | undefined) => !!x && (x.seen ?? 0) > (x.skipped ?? MARATHON.settlePasses);
  if (tal && tal.start >= 0 && bigSessionOn(world)) {
    const ticks = def.sessions[e.session].ticks, left = Math.max(0, tal.start + ticks - world.tick);
    out.head = t('ui.marathon.waveHead', { n: e.session + 1, of: def.sessions.length }) + ' · ' + t('ui.fair.secondsLeft', { n: Math.ceil(left / TICKS_PER_SECOND) });
    out.visitors = t('ui.marathon.spectators', { n: num(visitorsShown(world)), seats: num(sessionSeats(world, def)) });
    if (Math.round(tal.heldNow ?? 0) > 0) out.stuck = t('ui.marathon.held', { n: num(tal.heldNow ?? 0) });
    out.progress = Math.min(1, 1 - left / ticks);
  } else {
    out.head = t('ui.marathon.breakHead', { n: e.session + 1, s: Math.max(0, Math.ceil((e.nextStart - world.tick) / TICKS_PER_SECOND)) });
  }
  const shown = out.progress !== undefined ? tal : e.tallies[e.session - 1];   // in the break, what to fix: the wave just over
  if (judged(shown)) {
    out.gauges = waveGauges(shown!);
    out.score = t('ui.marathon.score', { fill: pct(tallyFill(shown!)), held: pct1(tallyHeld(shown!)), cross: pct(tallyCross(shown!)) });
  }
  if (out.progress !== undefined && judged(tal)) {
    const medal = waveMedal(tal);
    out.track = { text: t('ui.fair.onTrack', { medal: t('ui.fair.medal.' + medal) }), medal };
  } else if (out.progress === undefined && shown?.medal) {
    out.track = { text: t('ui.marathon.waveMedal', { n: e.session, medal: t('ui.fair.medal.' + shown.medal) }), medal: shown.medal };
  }
  out.days = def.sessions.map((_, k) => e.tallies[k]?.medal ?? null);
  const won = e.tallies.map((x) => x.medal).filter((m): m is Medal => m !== null);
  if (won.length) out.medals = { text: won.map((m, k) => t('ui.marathon.waveMedal', { n: k + 1, medal: t('ui.fair.medal.' + m) })).join(' · '), won };
  return out;
}
