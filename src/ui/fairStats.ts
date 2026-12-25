// The county fair's live numbers in words, for the pin over the fairground (render/clay/fairPin.ts) and its Inspect
// pane (TileInfoPanel.ts), so nobody has to keep the quest log open. The same strings as the quest log's card.

import type { World } from '../sim/World';
import { bigEventDef, bigSessionOn, sessionSeats, tallyJam, tallyShare, tallyStuck, visitorsIn, type Medal } from '../sim/bigEvents';
import { eventOn } from '../sim/eventDays';
import { BALANCE } from '../data/balance';
import { t } from '../i18n';

const TICKS_PER_SECOND = 2;   // at 1×
const num = (n: number): string => Math.round(n).toLocaleString('en-US');
const pct = (x: number): string => Math.round(x * 100) + '%';

export interface FairStats {
  /** What is going on and for how long: "Fair day 2 of 3 · 40 s left". */
  head: string;
  /** "1,204 of 1,800 visitors in", while a day is on. */
  visitors?: string;
  /** "342 residents stuck in traffic", while a day is on and someone is. */
  stuck?: string;
  /** The day so far as it is judged: "In 80% · stuck 0.4% · streets jammed 12%". */
  score?: string;
  /** The days judged so far, in words, and their medals (to colour the words). */
  medals?: { text: string; won: Medal[] };
  /** How far through the day, 0–1; undefined when no day is on. */
  progress?: number;
}

/** The fair's numbers now, or null with no fair being prepared or run. */
export function fairStats(world: World): FairStats | null {
  const e = world.bigEvent, def = e && bigEventDef(e.kind);
  if (!e || !def || e.kind !== 'fair' || e.phase === 'done') return null;
  if (e.phase === 'preparing') return { head: t('ui.fair.daysLeft', { n: Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay)) }) };
  const tal = e.tallies[e.session], out: FairStats = { head: '' };
  if (tal && tal.start >= 0 && bigSessionOn(world)) {
    const ticks = def.sessions[e.session].ticks, left = Math.max(0, tal.start + ticks - world.tick);
    out.head = t('ui.fair.day', { n: e.session + 1, of: def.sessions.length }) + ' · ' + t('ui.fair.secondsLeft', { n: Math.ceil(left / TICKS_PER_SECOND) });
    out.visitors = t('ui.fair.visitors', { n: num(visitorsIn(world)), seats: num(sessionSeats(world, def)) });
    if (Math.round(tal.stuckNow) > 0) out.stuck = t('ui.fair.stuck', { n: num(tal.stuckNow) });
    out.progress = Math.min(1, 1 - left / ticks);
  } else {
    const wait = Math.max(0, Math.ceil((e.nextStart - world.tick) / TICKS_PER_SECOND));
    out.head = wait === 0 && eventOn(world) ? t('ui.fair.waitingGame') : t('ui.fair.break', { n: e.session + 1, s: wait });
  }
  if (tal && tal.judged > 0) out.score = t('ui.fair.score', { fill: pct(tallyShare(tal)), stuck: (tallyStuck(tal) * 100).toFixed(1) + '%', jam: pct(tallyJam(tal)) });
  const won = e.tallies.map((x) => x.medal).filter((m) => m !== null);
  if (won.length) out.medals = { text: won.map((m, k) => t('ui.fair.dayMedal', { n: k + 1, medal: t('ui.fair.medal.' + m) })).join(' · '), won };
  return out;
}
