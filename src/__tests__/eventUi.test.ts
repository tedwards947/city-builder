// A new big event's UI is one file that registers an EventUi (ui/events). This registers a made-up one and checks that
// the quest log, the toasts, the result card, the live numbers, the Inspect hooks and the tips all pick it up.

import { describe, it, expect, vi } from 'vitest';
import { eventCards, eventCardsSig, anyEventCardShown, eventResult, eventStats, eventUis, registerEventUi, type EventHost, type EventUi } from '../ui/events';
import { ToastPanel } from '../ui/ToastPanel';
import { Tips } from '../ui/Tips';
import { World } from '../sim/World';
import type { BigEventKind, BigEventState } from '../sim/bigEvents';

const kind = 'games' as BigEventKind;
const card = { id: 'games-card' } as unknown as HTMLElement;
const toast = (title: string) => () => ({ title, message: title + ' message', type: 'info' as const });
const games: EventUi = {
  kind,
  cardShown: () => true,
  cardSig: () => 'games-sig',
  card: (_w, host) => { host.bid(kind); return card; },
  result: (_w, p) => (p.medal ? { medal: p.medal as 'gold', event: 'Games', headline: '', result: '', sessions: [], won: [], button: '' } : null),
  toasts: { bid: (days) => ({ title: 'bid ' + days, message: '', type: 'info' }), start: toast('start'), waiting: toast('waiting'), session: () => toast('session')(), off: toast('off') },
  heldKey: 'ui.toast.eventOn',
  stats: () => ({ head: 'games head' }),
  pin: 'venue',
  tip: { title: () => 'Games', text: () => 'Host them', due: () => true, known: () => false, free: () => true },
};

describe('a big event registers its UI', () => {
  registerEventUi(games);
  const world = () => new World(16, 16, 1);

  it('after the two there are, in quest log order', () => {
    expect(eventUis().map((u) => u.kind)).toEqual(['fair', 'marathon', 'games']);
  });

  it('gets its card, signature, result and live numbers', () => {
    const w = world(), host = { bid: vi.fn() } as unknown as EventHost;
    expect(anyEventCardShown(w)).toBe(true);
    expect(eventCardsSig(w)).toBe('##games-sig');
    expect(eventCards(w, host)).toBe(card);   // the fair and the marathon have nothing to show a small town
    expect(host.bid).toHaveBeenCalledWith(kind);
    expect(eventResult(w, { kind, medal: 'gold', pc: 1, boostDays: 1, tx: 0, ty: 0, wasBest: null })?.event).toBe('Games');
    expect(eventStats(w)).toBeNull();
    w.bigEvent = { kind, phase: 'running' } as unknown as BigEventState;
    expect(eventStats(w)?.head).toBe('games head');
  });

  it('gets its toasts', () => {
    const w = world(), panel = Object.create(ToastPanel.prototype) as ToastPanel, said: string[] = [];
    // The panel without its page: only what its handlers say.
    Object.assign(panel, { handlers: {}, showToast: (title: string) => { said.push(title); }, startWaiting: null, world: w });
    (panel as unknown as { setupHandlers(): void }).setupHandlers();
    const h = (panel as unknown as { handlers: Record<string, (p: unknown) => void> }).handlers;
    h.bigEventBid({ kind, deadlineTick: w.tick });
    h.bigEventStarted({ kind, sessions: 1, tx: 0, ty: 0 });
    h.bigEventSession({ kind, session: 0, of: 2, start: false, medal: 'gold', tx: 0, ty: 0 });
    h.bigEventEnded({ kind, medal: null, tx: -1, ty: -1 });
    h.bigEventEnded({ kind, medal: 'gold', tx: -1, ty: -1 });   // a medal: the result card, no toast
    expect(said).toEqual(['bid 0', 'start', 'session', 'off']);
  });

  it('gets its tip', () => {
    const w = world(), said: string[] = [];
    const tips = new Tips(null, (id) => said.push(id), () => true);
    tips.setWorld(w);
    tips.update(10_000);
    expect(said).toEqual([kind]);
  });
});
