// A new big event's UI is one file that registers an EventUi (ui/events). This registers a made-up one and checks that
// the quest log, the toasts, the result card, the live numbers, the Inspect hooks and the tips all pick it up.

import { describe, it, expect, vi } from 'vitest';
import { eventCards, eventCardsSig, anyEventCardShown, eventResult, eventStats, eventUis, registerEventUi, heldKeyFor, type EventHost, type EventUi } from '../ui/events';
import { eventRows } from '../ui/TileInfoPanel';
import { pcTooltip } from '../ui/pcTooltip';
import { drawFairPin, keepFairPin } from '../render/clay/fairPin';
import { ToastPanel } from '../ui/ToastPanel';
import { Tips } from '../ui/Tips';
import { World } from '../sim/World';
import { registerBigEvent, type BigEventKind, type BigEventState } from '../sim/bigEvents';
import { FAIR_DEF } from '../sim/countyFair';

const kind = 'expo' as BigEventKind;
const card = { id: 'games-card' } as unknown as HTMLElement;
const toast = (title: string) => () => ({ title, message: title + ' message', type: 'info' as const });
const games: EventUi = {
  kind,
  cardShown: () => true,
  cardSig: () => 'games-sig',
  holdsOthers: () => 'waiting for the games',
  card: (_w, host) => { host.bid(kind); return card; },
  result: (_w, p) => (p.medal ? { medal: p.medal as 'gold', event: 'Games', headline: '', result: '', sessions: [], won: [], button: '' } : null),
  toasts: { bid: (days) => ({ title: 'bid ' + days, message: '', type: 'info' }), start: toast('start'), waiting: toast('waiting'), session: () => toast('session')(), off: toast('off') },
  heldKey: 'ui.toast.raceOn',
  inspect: (_w, i) => ({ live: i === 5, note: 'games note' }),
  pcLine: () => 'games pc line',
  stats: () => ({ head: 'games head' }),
  pin: 'venue',
  tip: { title: () => 'Games', text: () => 'Host them', due: () => true, known: () => false, free: () => true },
};

describe('a big event registers its UI', () => {
  registerBigEvent({ ...FAIR_DEF, kind });
  registerEventUi(games);
  const world = () => new World(16, 16, 1);

  it('after the two there are, in quest log order', () => {
    expect(eventUis().map((u) => u.kind)).toEqual(['fair', 'marathon', 'games', 'expo']);
  });

  it('gets its card, signature, result and live numbers', () => {
    const w = world(), host = { bid: vi.fn() } as unknown as EventHost;
    expect(anyEventCardShown(w)).toBe(true);
    expect(eventCardsSig(w)).toBe('###games-sig');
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

  it('goes first while it is under way, with the others a line each', () => {
    const w = world(), rows: { className: string; append(...c: unknown[]): void }[] = [];
    w.stats.population = 500_000;   // the fair, the marathon and the Games (live since 1.1) have offers to make
    w.bigEvent = { kind, phase: 'running' } as unknown as BigEventState;
    const before = globalThis.document;
    globalThis.document = { createElement: () => ({ className: '', textContent: '', append: vi.fn() }) } as unknown as Document;
    try {
      expect(eventCardsSig(w)).toBe(`${kind}:games-sig#fair,marathon,games`);
      const all = eventCards(w, { bid: vi.fn() } as unknown as EventHost) as unknown as { append: ReturnType<typeof vi.fn> };
      rows.push(...(all.append.mock.calls[0] as typeof rows));
    } finally { globalThis.document = before; }
    expect(rows[0]).toBe(card);
    expect(rows.slice(1).map((r) => r.className)).toEqual(Array(rows.length - 1).fill('rq-row fair-card event-waiting'));
    expect(rows.length).toBeGreaterThan(1);
  });

  it('cannot be registered twice', () => {
    expect(() => registerEventUi(games)).toThrow(/twice/);
  });

  it('gets its Inspect rows, its political capital line and its words for a held tile', () => {
    const w = world();
    w.bigEvent = { kind, phase: 'running' } as unknown as BigEventState;
    expect(eventRows(w, 5, 0)).toContain('games head');
    expect(eventRows(w, 5, 0)).toContain('games note');
    expect(eventRows(w, 6, 0)).not.toContain('games head');
    expect(pcTooltip(w)).toContain('games pc line');
    expect(heldKeyFor(kind)).toBe('ui.toast.raceOn');
    expect(heldKeyFor(undefined)).toBe('ui.toast.eventOn');
  });

  it('gets its pin on the map', () => {
    const w = world(), written: string[] = [];
    w.bigEvent = { kind, phase: 'running' } as unknown as BigEventState;
    // A canvas that only notes what is written on it.
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => o[k] ?? (k === 'measureText' ? () => ({ width: 10 }) : k === 'fillText' ? (s: string) => { written.push(s); } : () => {}),
    }) as unknown as CanvasRenderingContext2D;
    keepFairPin(w, 100, 100, 32);
    drawFairPin(ctx);
    expect(written).toContain('games head');
  });

  it('gets its tip', () => {
    const w = world(), said: string[] = [];
    const tips = new Tips(null, (id) => said.push(id), () => true);
    tips.setWorld(w);
    tips.update(10_000);
    expect(said).toEqual([kind]);
  });
});
