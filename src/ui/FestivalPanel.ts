// ?debug=true only: the festival prototype's panel (sim/festival.ts, LATE_GAME_DESIGN.md §2). Bid for the
// festival (at any size here: the real gate is FESTIVAL.minPopulation), watch the targets and the payoff,
// and, for testing, end the year at once or drop the festival. English only, like the other debug panels.

import type { World } from '../sim/World';
import { FESTIVAL, bidBlocker, bidFestival, bidPcCost, festivalTargets, festivalSpendingMult } from '../sim/festival';
import { BALANCE } from '../data/balance';
import { debugDock, panelFold } from './debugDock';

const BTN = 'font-size:11px;padding:1px 5px;cursor:pointer;border-radius:4px;border:1px solid #556;background:#223;color:#dde;';

export class FestivalPanel {
  private readonly getWorld: () => World;
  private readonly finishTick: () => void;
  private readonly status: HTMLDivElement;
  private sig = '';

  /** `finishTick`: the scheduler's, called before a button changes the city (AGENT.md: nothing lands mid-tick). */
  constructor(getWorld: () => World, finishTick: () => void) {
    this.getWorld = getWorld;
    this.finishTick = finishTick;
    const panel = document.createElement('div');
    panel.id = 'debug-festival';
    panel.style.cssText = 'flex:none;background:rgba(0,0,0,0.8);border:1px solid rgba(255,255,255,0.15);border-radius:8px;'
      + 'padding:10px 12px;font-size:11px;color:#ccd;line-height:1.5;backdrop-filter:blur(8px);';
    for (const type of ['mousedown', 'pointerdown', 'wheel', 'click', 'touchstart', 'keydown']) {
      panel.addEventListener(type, (e) => e.stopPropagation());
    }
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:bold;color:#9ad;margin-bottom:4px;cursor:pointer;';
    panel.appendChild(title);
    const body = document.createElement('div');
    panel.appendChild(body);
    panelFold(title, 'Festival (prototype)', 'festival', [body], false);

    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;margin-bottom:4px;';
    bar.append(
      this.button('Bid', `Pay $${FESTIVAL.bidMoney.toLocaleString('en-US')} and ${FESTIVAL.bidPcShare * 100}% of the PC cap. Any size here; the real gate is ${FESTIVAL.minPopulation.toLocaleString('en-US')} residents.`,
        () => { bidFestival(this.getWorld(), 0); }),
      this.button('End the year now', 'Bring the deadline to the next tick: the festival is judged on what is met now.',
        () => { const f = this.getWorld().festival; if (f?.phase === 'bid') f.deadlineTick = this.getWorld().tick + 1; }),
      this.button('Drop it', 'Forget the festival and any payoff still running.', () => { this.getWorld().festival = null; }),
    );
    body.appendChild(bar);
    this.status = document.createElement('div');
    body.appendChild(this.status);
    debugDock().appendChild(panel);
  }

  /** Call every frame. */
  update(): void {
    const w = this.getWorld(), f = w.festival;
    let lines: string[];
    if (!f) {
      const why = bidBlocker(w, 0);
      lines = [`No festival. Bid costs $${FESTIVAL.bidMoney.toLocaleString('en-US')} and ◆${bidPcCost(w)}.`, why ? `Can't bid: ${why}.` : 'Can bid.'];
    } else if (f.phase === 'bid') {
      const t = festivalTargets(w)!;
      lines = [`Bid running: ${t.daysLeft} days left.`, `Stadium: ${t.stadium ? 'yes' : 'no'}`, `Park tiles near it: ${t.parks} / ${t.parksNeeded}`, `Smooth event days: ${t.smooth} / ${t.smoothNeeded}`];
    } else {
      const days = Math.max(0, Math.ceil((f.payoffUntil - w.tick) / BALANCE.ticksPerDay));
      lines = [`Held: ${f.success ? 'success' : 'fell short'}.`, days > 0 ? `Visitor spending ×${festivalSpendingMult(w)} for ${days} more days.` : 'Payoff over.'];
    }
    const sig = lines.join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    this.status.replaceChildren(...lines.map((l) => { const d = document.createElement('div'); d.textContent = l; return d; }));
  }

  private button(text: string, tip: string, act: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = tip;
    b.style.cssText = BTN;
    b.addEventListener('click', () => { this.finishTick(); act(); });
    return b;
  }
}
