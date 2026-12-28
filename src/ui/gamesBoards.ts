// The scoreboard over each venue of the Games' session under way (drawn by render/clay/fairPin.ts), so a player looking
// at the pool sees from the map that the arena is in trouble. Each venue on its own: how many get in and its streets'
// jam, against the session's medal lines, and the worse of the two in words. The session's medal, which also counts
// residents stuck in the whole city, is the quest log's card's to say.

import { bigEventDef, bigSessionOn, type Medal } from '../sim/bigEvents';
import { sessionVenues, venueStats, type GamesVenue } from '../sim/games';
import { t } from '../i18n';
import type { World } from '../sim/World';
import { gauge, type FairStats } from './fairStats';

const TICKS_PER_SECOND = 2;   // at 1×
const WORTH: Record<Medal, number> = { bronze: 0, silver: 1, gold: 2 };
const pct = (x: number): string => Math.round(x * 100) + '%';

/** Venue `v`'s numbers in the session under way there, or null. */
export function gamesBoard(world: World, v: GamesVenue): FairStats | null {
  const e = world.bigEvent, def = bigEventDef('games');
  if (!def || e?.kind !== 'games' || !bigSessionOn(world) || !sessionVenues(world, e.session).some((s) => s.v === v)) return null;
  const tal = e.tallies[e.session], ticks = def.sessions[e.session].ticks, left = Math.max(0, tal.start + ticks - world.tick);
  const out: FairStats = { head: t(`ui.gamesBoard.${v}`) + ' · ' + t('ui.fair.secondsLeft', { n: Math.ceil(left / TICKS_PER_SECOND) }), progress: Math.min(1, 1 - left / ticks) };
  const now = venueStats(tal)[v];
  if (!now) return out;
  const { gold: g, silver: s } = def.medals;
  const fill = gauge(t('ui.fair.gauge.in'), pct(now.fill), now.fill, 0, s.fill, g.fill, 1), jam = gauge(t('ui.gamesBoard.jamGauge'), pct(now.jam), now.jam, Math.min(1, 2 * s.jam), s.jam, g.jam, 0);
  out.gauges = [fill, jam];
  const worse = WORTH[fill.medal] < WORTH[jam.medal] ? fill : jam;
  out.track = { medal: worse.medal, text: t(worse.medal !== 'bronze' ? 'ui.gamesBoard.ok' : worse === fill ? 'ui.gamesBoard.fill' : 'ui.gamesBoard.jam') };
  return out;
}
