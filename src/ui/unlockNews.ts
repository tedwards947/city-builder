// The card that says a capstone, or the first landmarks, can now be built (owner 2026-12-25). The toolbar hides both
// until then (ui/Toolbar.ts), so this is how the player hears of them.
//
// "Now" is the city's largest population so far (world.politics.peakPopulation, saved) passing the unlock, so each is
// told once per city and nothing new is saved: a loaded city starts from the peak in its save, whatever its age.
// Where a milestone or a new city title comes at the same population, its own card carries the unlock (MilestoneBanner).

import type { World } from '../sim/World';
import type { Tool } from '../input/InputController';
import { unlockPopulation } from '../sim/leisure';
import { landmarkKinds, landmarkReleased } from '../sim/landmarks';
import { isPractice } from '../persistence/practice';
import { TOOLBAR, buildingKindForTool } from './Toolbar';
import { t } from '../i18n';

/** What a card is about: capstones by their tools (nearly always one), or the landmarks' picker. */
export type Unlock = { kind: 'capstones'; tools: Tool[] } | { kind: 'landmarks' };

/** Each capstone on the toolbar and the residents it unlocks at, in the toolbar's order. */
function capstones(): { tool: Tool; at: number }[] {
  const family = TOOLBAR.find((e) => e !== 'sep' && 'family' in e && e.family === 'capstones');
  if (!family || family === 'sep' || !('family' in family)) return [];
  return family.items.flatMap((i) => (i.tool === undefined ? [] : [{ tool: i.tool, at: unlockPopulation(buildingKindForTool(i.tool) ?? -1) }]));
}

/** The residents at which the first landmark every player can build unlocks. */
function landmarksAt(): number {
  return Math.min(...landmarkKinds().filter(landmarkReleased).map(unlockPopulation));
}

/** What unlocks as the city's largest population goes from `from` to `to`. */
export function unlockedBetween(from: number, to: number): Unlock[] {
  const now = (at: number): boolean => at > 0 && at > from && at <= to;
  const tools = capstones().filter((c) => now(c.at)).map((c) => c.tool);
  return [...(tools.length ? [{ kind: 'capstones' as const, tools }] : []), ...(now(landmarksAt()) ? [{ kind: 'landmarks' as const }] : [])];
}

/** A card's title and its line on what the thing does. */
export function unlockText(u: Unlock): { title: string; what: string } {
  if (u.kind === 'landmarks') return { title: t('ui.unlocked.title', { name: t('ui.toolbar.landmarks') }), what: t('ui.unlocked.what.landmarks') };
  if (u.tools.length === 1) return { title: t('ui.unlocked.title', { name: t('ui.toolbar.' + u.tools[0]) }), what: t('ui.unlocked.what.' + u.tools[0]) };
  return { title: t('ui.unlocked.title', { name: t('ui.toolbar.capstones') }), what: u.tools.map((x) => t('ui.toolbar.' + x)).join(' · ') };
}

export class UnlockNews {
  private world: World | null = null;
  /** The largest population whose unlocks have been told, and those told ahead of it by `at`. */
  private peak = 0;
  private readonly told = new Set<number>();

  /** The city in play (call again after New Game or Load): what it has already passed is not news. */
  setWorld(world: World): void {
    this.world = world;
    this.peak = world.politics.peakPopulation;
    this.told.clear();
  }

  /** What unlocks at exactly `population`, for the card already announcing that population. It is not told again. */
  at(population: number): Unlock | null {
    if (!this.world || isPractice(this.world) || population <= this.peak) return null;
    const [u] = unlockedBetween(population - 1, population);
    if (!u) return null;
    this.told.add(population);
    return u;
  }

  /** Call every frame: what has unlocked since the last call and no other card has told. */
  check(): Unlock[] {
    if (!this.world) return [];
    const from = this.peak, to = this.world.politics.peakPopulation;
    if (to <= from) return [];
    this.peak = to;
    const toldNow = new Set([...this.told].flatMap((p) => unlockedBetween(p - 1, p)).flatMap((u) => (u.kind === 'landmarks' ? ['landmarks'] : u.tools)));
    this.told.clear();
    if (isPractice(this.world)) return [];
    return unlockedBetween(from, to).flatMap((u): Unlock[] => {
      if (u.kind === 'landmarks') return toldNow.has('landmarks') ? [] : [u];
      const tools = u.tools.filter((x) => !toldNow.has(x));
      return tools.length ? [{ kind: 'capstones', tools }] : [];
    });
  }
}
