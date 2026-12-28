// The marathon's live numbers in words, in the fair's shape (ui/fairStats.ts), so the same scoreboard pin (drawn at
// graphics' marathonPinAt, by the start/finish) and the same Inspect rows (on any course tile) show it.
//
//   Preparing  the days to the race, and real minutes.
//   A wave     "Wave 1 of 2 · 40 s left", spectators out, residents held up, the medal it is on track for, two gauges
//              (spectators in, the jam at the finish), and held up and crossing as information.
//   The break  "Break · wave 2 in 50 s", and the wave just over's gauges and medal: what to fix (move the finish) before the next.

import { gamePaused, realSeconds } from '../gameSpeed';
import type { World } from '../sim/World';
import { bigEventDef, bigSessionOn, sessionSeats, visitorsShown, type Medal, type SessionTally } from '../sim/bigEvents';
import { MARATHON, tallyCross, tallyCrowdJam, tallyFill, tallyHeld, waveMedal } from '../sim/marathon';
import { eventOn } from '../sim/eventDays';
import { BALANCE } from '../data/balance';
import { t } from '../i18n';
import { gauge, type FairGauge, type FairStats } from './fairStats';

const num = (n: number): string => Math.round(n).toLocaleString('en-US');
const pct = (x: number): string => Math.round(x * 100) + '%';
const pct1 = (x: number): string => (x * 100).toFixed(1) + '%';
/** Real minutes at 1× for some game days. */
export const realMinutes = (days: number): number => Math.max(1, Math.round(realSeconds(days * BALANCE.ticksPerDay) / 60));

/** A wave's two gauges, what its medal is: spectators in (a minimum) and the finish crowd's jam. */
export function waveGauges(tal: SessionTally): FairGauge[] {
  const { gold: g, silver: s } = MARATHON.medals, fill = tallyFill(tal), jam = tallyCrowdJam(tal);
  return [
    gauge(t('ui.marathon.gauge.in'), pct(fill), fill, 0, s.fill, g.fill, 1),
    gauge(t('ui.marathon.gauge.jam'), pct(jam), jam, Math.min(1, 2 * s.jam), s.jam, g.jam, 0),
  ];
}

export const raceDaysLeft = (n: number): string => t(n === 1 ? 'ui.marathon.daysLeftOne' : 'ui.marathon.daysLeft', { n, min: realMinutes(n) });

/** The marathon's numbers now, or null with none being prepared or run. */
export function marathonStats(world: World): FairStats | null {
  const e = world.bigEvent, def = bigEventDef('marathon');
  if (!e || !def || e.kind !== 'marathon' || e.phase === 'done') return null;
  if (e.phase === 'preparing') {
    const days = Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay));
    return { head: raceDaysLeft(days) };
  }
  const tal = e.tallies[e.session], out: FairStats = { head: '' };
  const judged = (x: SessionTally | undefined) => !!x && (x.seen ?? 0) > (x.skipped ?? MARATHON.settlePasses);
  if (tal && tal.start >= 0 && bigSessionOn(world)) {
    const ticks = def.sessions[e.session].ticks, left = Math.max(0, tal.start + ticks - world.tick);
    out.head = t('ui.marathon.waveHead', { n: e.session + 1, of: def.sessions.length }) + ' · ' + t('ui.fair.secondsLeft', { n: realSeconds(left) });
    out.visitors = t('ui.marathon.spectators', { n: num(visitorsShown(world)), seats: num(sessionSeats(world, def)) });
    if (Math.round(tal.heldNow ?? 0) > 0) out.stuck = t('ui.marathon.held', { n: num(tal.heldNow ?? 0) });
    out.progress = Math.min(1, 1 - left / ticks);
  } else if (e.session === 0 && world.tick >= e.nextStart && eventOn(world)) {
    out.head = t('ui.marathon.waitGame');   // wave 1 is due but waits for the stadium game under way
  } else {
    const wait = realSeconds(e.nextStart - world.tick);
    out.head = wait === 0 && gamePaused() ? t('ui.marathon.unpause', { n: e.session + 1 }) : t('ui.marathon.breakHead', { n: e.session + 1, s: wait });
  }
  const shown = out.progress !== undefined ? tal : e.tallies[e.session - 1];   // in the break, what to fix: the wave just over
  if (judged(shown)) {
    out.gauges = waveGauges(shown!);
    out.score = t('ui.marathon.score', { fill: pct(tallyFill(shown!)), jam: pct(tallyCrowdJam(shown!)) });
    out.info = t('ui.marathon.info', { held: pct1(tallyHeld(shown!)), cross: pct(tallyCross(shown!)) });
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
