// The county fair's live numbers in words (the marathon's, ui/marathonStats.ts, have the same shape), for the pin over the fairground (render/clay/fairPin.ts) and its Inspect
// pane (TileInfoPanel.ts), so nobody has to keep the quest log open. The same strings as the quest log's card.

import { gamePaused, realSeconds } from '../gameSpeed';
import type { World } from '../sim/World';
import { bigEventDef, bigSessionOn, sessionMedal, sessionSeats, tallyJam, tallyShare, tallyStuck, visitorsShown, type BigEventDef, type Medal, type SessionTally } from '../sim/bigEvents';
import { eventOn } from '../sim/eventDays';
import { BALANCE } from '../data/balance';
import { t } from '../i18n';

const num = (n: number): string => Math.round(n).toLocaleString('en-US');
const pct = (x: number): string => Math.round(x * 100) + '%';

/** One of the three things a day is judged on. */
export interface FairGauge {
  label: string;
  value: string;
  /** The medal this one alone is worth now: the day gets the worst of the three. */
  medal: Medal;
  /** Where the marker stands, 0 (worst) to 1 (best): bronze is the first third, silver the second, gold the last. */
  at: number;
}

export interface FairStats {
  /** What is going on and for how long: "Fair day 2 of 3 · 40 s left". */
  head: string;
  /** "1,204 of 1,800 visitors in", while a day is on. */
  visitors?: string;
  /** "342 residents stuck in traffic", while a day is on and someone is. */
  stuck?: string;
  /** The day so far as it is judged: "In 80% · stuck 0.4% · streets jammed 12%". */
  score?: string;
  /** Numbers shown for information, not judged (the marathon: residents held up, traffic crossing). */
  info?: string;
  /** The days judged so far, in words, and their medals (to colour the words). */
  medals?: { text: string; won: Medal[] };
  /** The day so far (in a break: the day just over), as three gauges. */
  gauges?: FairGauge[];
  /** While a day is on: "On track for silver"; in a break: "Day 2: silver". And the medal it names. */
  track?: { text: string; medal: Medal };
  /** Every fair day's medal; null for one still to come or under way. */
  days?: (Medal | null)[];
  /** How far through the day, 0–1; undefined when no day is on. */
  progress?: number;
}

/** `v` on a gauge whose silver starts at `silver` and gold at `gold`, running from `worst` to `best` (either way up). */
export function gauge(label: string, value: string, v: number, worst: number, silver: number, gold: number, best: number): FairGauge {
  const good = (x: number): boolean => best > worst ? v >= x : v <= x;
  const part = (a: number, b: number): number => Math.max(0, Math.min(1, (v - a) / (b - a)));
  if (good(gold)) return { label, value, medal: 'gold', at: (2 + part(gold, best)) / 3 };
  if (good(silver)) return { label, value, medal: 'silver', at: (1 + part(silver, gold)) / 3 };
  return { label, value, medal: 'bronze', at: part(worst, silver) / 3 };
}

function gaugesOf(def: BigEventDef, tal: SessionTally): FairGauge[] {
  const { gold: g, silver: s } = def.medals, fill = tallyShare(tal), stuck = tallyStuck(tal), jam = tallyJam(tal);
  return [
    gauge(t('ui.fair.gauge.in'), pct(fill), fill, 0, s.fill, g.fill, 1),
    gauge(t('ui.fair.gauge.stuck'), (stuck * 100).toFixed(1) + '%', stuck, 2 * s.stuck, s.stuck, g.stuck, 0),
    gauge(t('ui.fair.gauge.jam'), pct(jam), jam, 2 * s.jam, s.jam, g.jam, 0),
  ];
}

export const againIn = (n: number): string => t(n === 1 ? 'ui.fair.waitOne' : 'ui.fair.wait', { n });
export const fairDaysLeft = (n: number): string => t(n === 1 ? 'ui.fair.daysLeftOne' : 'ui.fair.daysLeft', { n });

/** Between days: how long until the next one, what holds it back, or that it waits on the pause. */
export function breakLine(world: World, session: number, nextStart: number): string {
  const wait = realSeconds(nextStart - world.tick);
  if (wait === 0 && eventOn(world)) return t('ui.fair.waitingGame');
  if (wait === 0 && gamePaused()) return t('ui.fair.unpause', { n: session + 1 });
  return t('ui.fair.break', { n: session + 1, s: wait });
}

/** The fair's numbers now, or null with none being prepared or run. Any event's: eventStats (ui/events). */
export function fairStats(world: World): FairStats | null {
  const e = world.bigEvent, def = e && bigEventDef(e.kind);
  if (!e || !def || e.kind !== 'fair' || e.phase === 'done') return null;
  if (e.phase === 'preparing') return { head: fairDaysLeft(Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay))) };
  const tal = e.tallies[e.session], out: FairStats = { head: '' };
  if (tal && tal.start >= 0 && bigSessionOn(world)) {
    const ticks = def.sessions[e.session].ticks, left = Math.max(0, tal.start + ticks - world.tick);
    out.head = t('ui.fair.day', { n: e.session + 1, of: def.sessions.length }) + ' · ' + t('ui.fair.secondsLeft', { n: realSeconds(left) });
    out.visitors = t('ui.fair.visitors', { n: num(visitorsShown(world)), seats: num(sessionSeats(world, def)) });
    if (Math.round(tal.stuckNow) > 0) out.stuck = t('ui.fair.stuck', { n: num(tal.stuckNow) });
    out.progress = Math.min(1, 1 - left / ticks);
  } else {
    out.head = breakLine(world, e.session, e.nextStart);
  }
  if (tal && tal.judged > 0) out.score = t('ui.fair.score', { fill: pct(tallyShare(tal)), stuck: (tallyStuck(tal) * 100).toFixed(1) + '%', jam: pct(tallyJam(tal)) });
  const shown = out.progress !== undefined ? tal : e.tallies[e.session - 1];   // in a break, what to fix: the day just over
  if (shown && shown.judged > 0) out.gauges = gaugesOf(def, shown);
  if (out.progress !== undefined && tal.judged > 0) {
    const medal = sessionMedal(def, tal);
    out.track = { text: t('ui.fair.onTrack', { medal: t('ui.fair.medal.' + medal) }), medal };
  } else if (out.progress === undefined && shown?.medal) {
    out.track = { text: t('ui.fair.dayMedal', { n: e.session, medal: t('ui.fair.medal.' + shown.medal) }), medal: shown.medal };
  }
  out.days = def.sessions.map((_, k) => e.tallies[k]?.medal ?? null);
  const won = e.tallies.map((x) => x.medal).filter((m) => m !== null);
  if (won.length) out.medals = { text: won.map((m, k) => t('ui.fair.dayMedal', { n: k + 1, medal: t('ui.fair.medal.' + m) })).join(' · '), won };
  return out;
}
