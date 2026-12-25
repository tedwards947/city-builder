// A banner across the top of the map when the city passes a population
// milestone, with the political capital it earned. It fades after a few
// seconds; a toast carries the same news for anyone who looked away.

import type { World } from '../sim/World';
import type { CityEvents } from '../sim/EventBus';
import { t } from '../i18n';
import { pcDelta } from './pcFormat';
import { BALANCE } from '../data/balance';
import { unlockText, type Unlock } from './unlockNews';

const SHOW_MS = 4500;

export class MilestoneBanner {
  private readonly el: HTMLElement;
  private readonly toast: (title: string, message: string, unlock?: Unlock) => void;
  /** What the city can build from exactly this population on: the toast tells it with the news (ui/unlockNews.ts). */
  private readonly unlockAt: (population: number) => Unlock | null;
  private world: World | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  // The event bus hands listeners an untyped payload (as ToastPanel's handlers take it).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly onMilestone = (e: any) => this.show(e as CityEvents['populationMilestone']);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly onRung = (e: any) => this.put(rungText(e as CityEvents['cityRung']), e.population);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly onBigger = (e: any) => { const { title, body } = biggerThanText(e as CityEvents['biggerThan']); this.toast(title, body); };

  constructor(parent: HTMLElement, toast: (title: string, message: string, unlock?: Unlock) => void, unlockAt: (population: number) => Unlock | null = () => null) {
    this.toast = toast;
    this.unlockAt = unlockAt;
    this.el = document.createElement('div');
    this.el.id = 'milestone-banner';
    this.el.hidden = true;
    parent.append(this.el);
  }

  /** Listen to this world's milestones (call again after New Game or Load). */
  setWorld(world: World): void {
    this.world?.events.off('populationMilestone', this.onMilestone);
    this.world?.events.off('cityRung', this.onRung);
    this.world?.events.off('biggerThan', this.onBigger);
    this.world = world;
    world.events.on('populationMilestone', this.onMilestone);
    world.events.on('cityRung', this.onRung);
    world.events.on('biggerThan', this.onBigger);
    this.el.hidden = true;
  }

  private show(e: CityEvents['populationMilestone']): void {
    // A rung of the growth ladder at the same population says it instead, with the reward (onRung).
    if (BALANCE.growthLadder.rungs.some((r) => r.population === e.population)) return;
    this.put(milestoneText(e.population, e.reward), e.population, e.reward > 0 ? pcDelta(e.reward) : '');
  }

  private put({ title, body }: { title: string; body: string }, population: number, short = body): void {
    this.el.textContent = '';
    this.el.append(title);
    const small = document.createElement('small');
    small.textContent = body;
    this.el.append(small);
    this.el.hidden = false;
    // Restart the fade if a second milestone lands while one is showing.
    this.el.style.animation = 'none';
    void this.el.offsetWidth;
    this.el.style.animation = '';
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.el.hidden = true; this.timer = null; }, SHOW_MS);
    const unlock = this.unlockAt(population);
    if (!unlock) { this.toast(title, body); return; }
    const { title: name, what } = unlockText(unlock);
    this.toast(name, [what, title, short].filter(Boolean).join(' · '), unlock);
  }
}

/** A new rung's two lines: "Your town is now a City" and "20,000 residents · +◆ 80". */
export function rungText(e: { id: string; population: number; reward: number }): { title: string; body: string } {
  const title = t(`ui.ladder.reached.${e.id}` as 'ui.ladder.reached.town');
  const body = t('ui.milestone.title', { n: e.population.toLocaleString('en-US') }) + (e.reward > 0 ? ' · ' + pcDelta(e.reward) : '');
  return { title, body };
}

/** A passed city's toast: "Bigger than Reykjavík" and "Your city has passed Reykjavík (about 140,000 residents)." */
export function biggerThanText(e: { id: string; population: number }): { title: string; body: string } {
  const city = t(`ui.ladder.cities.${e.id}` as 'ui.ladder.cities.banff');
  return { title: t('ui.ladder.biggerTitle', { city }), body: t('ui.ladder.biggerBody', { city, n: e.population.toLocaleString('en-US') }) };
}

/** The banner's two lines: "5,000 residents" and "The city is growing up · +◆ 25". */
export function milestoneText(population: number, reward: number): { title: string; body: string } {
  const title = t('ui.milestone.title', { n: population.toLocaleString('en-US') });
  const body = t('ui.milestone.body') + (reward > 0 ? ' · ' + pcDelta(reward) : '');
  return { title, body };
}
