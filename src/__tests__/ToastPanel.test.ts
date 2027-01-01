import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Whether a stadium game is on, for the big events' start toast.
const stadium = vi.hoisted(() => ({ on: false }));
vi.mock('../sim/eventDays', async (orig) => {
  const m = await orig<typeof import('../sim/eventDays')>();
  return { ...m, eventOn: (w: Parameters<typeof m.eventOn>[0]) => stadium.on || m.eventOn(w) };
});
import { ToastLine, ToastPanel, abandonedText, fireReportText } from '../ui/ToastPanel';
import { World } from '../sim/World';

describe('ToastPanel', () => {
  let toastPanel: ToastPanel;
  let world: World;
  const originalDocument = globalThis.document;

  beforeEach(() => {
    // Mock basic DOM environment
    globalThis.document = {
      createElement: vi.fn().mockImplementation((tag) => {
        if (tag === 'div') {
          return {
            appendChild: vi.fn(),
            classList: { 
              add: vi.fn(),
              toggle: vi.fn(),
              remove: vi.fn()
            },
            addEventListener: vi.fn(),
            parentNode: null,
            textContent: '',
            className: '',
            style: {},
            children: []
          };
        }
        return {};
      }),
      body: {
        appendChild: vi.fn()
      }
    } as any;

    toastPanel = new ToastPanel();
    
    // Inject mock container for testing removeChild and children.length
    const mockToasts: any[] = [];
    (toastPanel as any).container = {
      appendChild: vi.fn().mockImplementation((el) => {
        el.parentNode = (toastPanel as any).container;
        mockToasts.push(el);
      }),
      removeChild: vi.fn().mockImplementation((el) => {
        const idx = mockToasts.indexOf(el);
        if (idx !== -1) mockToasts.splice(idx, 1);
        el.parentNode = null;
      }),
      id: 'toast-container',
      get children() { return mockToasts; }
    };

    world = new World(10, 10, 0);
    toastPanel.setWorld(world);
  });

  afterEach(() => {
    globalThis.document = originalDocument;
    vi.restoreAllMocks();
  });

  it('counts a message as read only after its full time on screen in one go', () => {
    vi.useFakeTimers();
    const onRead = vi.fn();
    let visibility = 'visible', seen: () => void = () => {};
    Object.assign(globalThis.document, { addEventListener: (_: string, f: () => void) => { seen = f; }, removeEventListener: vi.fn() });
    Object.defineProperty(globalThis.document, 'visibilityState', { get: () => visibility });
    const tell = () => toastPanel.showToast('New', 'Read me', 'info', undefined, { ms: 20000, keep: true, onRead });
    tell();
    vi.advanceTimersByTime(1000);
    toastPanel.showToast('Fire', 'one', 'alert');
    toastPanel.showToast('Fire', 'two', 'alert');   // pushes the message off
    vi.advanceTimersByTime(10300);                   // the alerts go: it is back
    vi.advanceTimersByTime(19000);
    expect(onRead).not.toHaveBeenCalled();
    visibility = 'hidden'; seen();
    vi.advanceTimersByTime(60000);
    expect(onRead).not.toHaveBeenCalled();
    visibility = 'visible'; seen();
    tell();                                          // asked again (another city opened): still one, from the start
    expect((toastPanel as any).container.children.length).toBe(1);
    vi.advanceTimersByTime(19999);
    expect(onRead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onRead).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('tells of the cruise when the first drive-in goes up: once a city, not on a redo or a rebuild, nor after a cruise', () => {
    const show = vi.spyOn(toastPanel, 'showToast');
    const told = () => show.mock.calls.filter((c) => c[0] === 'Drive-in theater').length;
    const place = (w: World) => w.events.emit('buildingPlaced', { tx: 2, ty: 3, kind: 110 });
    place(world);
    expect(told()).toBe(1);
    expect(show.mock.calls.find((c) => c[0] === 'Drive-in theater')![1]).toBe('Once a year it can hold a classic car cruise. Its card is in Requests.');
    place(world); place(world);          // a redo, a rebuild
    expect(told()).toBe(1);
    world.events.emit('buildingPlaced', { tx: 2, ty: 3, kind: 1 });
    expect(told()).toBe(1);
    // Another city (a load): told once there too, unless it has held a cruise.
    const other = new World(10, 10, 0);
    toastPanel.setWorld(other);
    place(other); place(other);
    expect(told()).toBe(2);
    const held = new World(10, 10, 0);
    held.cruise = { tiles: [], start: 0, on: false };
    toastPanel.setWorld(held);
    place(held);
    expect(told()).toBe(2);
  });

  it("the cruise's end message waits its turn (a phone shows one toast): a newer info does not take its place", () => {
    const show = vi.spyOn(toastPanel, 'showToast');
    world.events.emit('cruiseOver', { shops: 0, days: 90 } as never);
    const call = show.mock.calls.find((c) => c[0] === 'The cruise is over')!;
    expect(call[1]).toBe('The cars are back at the drive-in.');
    expect(call[4]).toMatchObject({ keep: true });
    const line = new ToastLine();
    const over = { title: 'over', message: '', type: 'info' as const, opts: { keep: true } }, news = { title: 'news', message: '', type: 'info' as const, opts: {} };
    expect(line.offer(over, 1).show).toBe(true);
    expect(line.offer(news, 1)).toEqual({ show: false, remove: null });
    expect(line.shown).toEqual([over]);
  });

  it('subscribes to world events', () => {
    const onSpy = vi.spyOn(world.events, 'on');
    toastPanel.setWorld(world);
    expect(onSpy).toHaveBeenCalledWith('powerShortage', expect.any(Function));
    expect(onSpy).toHaveBeenCalledWith('crimeSpike', expect.any(Function));
  });

  it('says a race or fair started during a stadium game waits for it, and "they\'re off" when it begins', () => {
    const show = vi.spyOn(toastPanel, 'showToast');
    const at = { x0: 2, y0: 3, x1: 2, y1: 3 };
    for (const [kind, name, wait, off] of [['marathon', 'Marathon', 'The race starts when the stadium game ends.', "And they're off!"], ['fair', 'County fair', 'Waiting for the stadium game to end', 'The fair is open']] as const) {
      show.mockClear();
      stadium.on = true;
      world.events.emit('bigEventStarted', { kind, sessions: 2, tx: 2, ty: 3 });
      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(name, wait, 'info', at);
      stadium.on = false;
      world.events.emit('bigEventSession', { kind, session: 0, of: 2, start: true, medal: null, tx: 2, ty: 3 });
      expect(show).toHaveBeenCalledTimes(2);
      expect(show.mock.calls[1]![0]).toBe(off);
      world.events.emit('bigEventSession', { kind, session: 1, of: 2, start: true, medal: null, tx: 2, ty: 3 });
      expect(show).toHaveBeenCalledTimes(2);   // once only
    }
    // With no game on, "they're off" at once and nothing more when the first wave begins.
    show.mockClear();
    world.events.emit('bigEventStarted', { kind: 'marathon', sessions: 2, tx: 2, ty: 3 });
    world.events.emit('bigEventSession', { kind: 'marathon', session: 0, of: 2, start: true, medal: null, tx: 2, ty: 3 });
    expect(show.mock.calls.map((c) => c[0])).toEqual(["And they're off!"]);
  });

  it('shows toast when powerShortage occurs', () => {
    const showToastSpy = vi.spyOn(toastPanel, 'showToast');
    world.events.emit('powerShortage', { supply: 0, demand: 100, deficit: 100 });
    expect(showToastSpy).toHaveBeenCalledWith('Resource shortage', expect.stringContaining('100 MW'), 'alert');
  });

  it('shows two at once and keeps the other warnings and alerts waiting', () => {
    const container = (toastPanel as any).container;
    
    // Emit 5 events
    world.events.emit('powerShortage', { supply: 0, demand: 100, deficit: 100 });
    world.events.emit('waterShortage', { supply: 0, demand: 100, deficit: 100 });
    world.events.emit('sewageShortage', { supply: 0, demand: 100, deficit: 100 });
    world.events.emit('crimeSpike', { avgCrime: 80, threshold: 60, affectedTiles: 5 });
    world.events.emit('healthcareCrisis', { avgSickness: 100, threshold: 80, affectedTiles: 3 });

    // The alerts come first: the crime warning is the last in line.
    expect(container.children.length).toBe(2);
    expect((toastPanel as any).line.waiting.map((m: any) => m.type)).toEqual(['alert', 'warning', 'alert']);
  });

  it('shows toast when building is abandoned', () => {
    const showToastSpy = vi.spyOn(toastPanel, 'showToast');
    world.events.emit('tileAbandoned', { tx: 1, ty: 1, zone: 1, level: 2, causes: ['noPower', 'noWater', 'crime'] });
    expect(showToastSpy).toHaveBeenCalledWith('Building abandoned', 'A level 2 building was abandoned at 1, 1: no power, no water.', 'warning', { x0: 1, y0: 1, x1: 1, y1: 1 }, expect.anything());
  });

  it('does NOT show toast when low-level building is abandoned', () => {
    const showToastSpy = vi.spyOn(toastPanel, 'showToast');
    world.events.emit('tileAbandoned', { tx: 1, ty: 1, zone: 1, level: 1, causes: ['fire'] });
    expect(showToastSpy).not.toHaveBeenCalled();
  });

  it('shows no toast for a single ignition or a single damaged building', () => {
    const showToastSpy = vi.spyOn(toastPanel, 'showToast');
    world.events.emit('fireIgnition', { tx: 5, ty: 5, zone: 1, devLevel: 1 });
    world.events.emit('fireDamage', { tx: 5, ty: 5, zone: 1, level: 2 });
    expect(showToastSpy).not.toHaveBeenCalled();
  });

  it('shows one grouped toast for the fire report, pointing at the latest fire', () => {
    const showToastSpy = vi.spyOn(toastPanel, 'showToast');
    world.events.emit('fireReport', { burning: 3, started: 3, damaged: 2, tx: 5, ty: 6 });
    expect(showToastSpy).toHaveBeenCalledTimes(1);
    expect(showToastSpy).toHaveBeenCalledWith('Fire alert', '3 fires burning with no fire station in reach · 2 buildings damaged', 'alert', { x0: 5, y0: 6, x1: 5, y1: 6 }, expect.anything());
  });

  it('words the fire report for one fire, no damage, and damage alone', () => {
    expect(fireReportText(1, 0)).toBe('A fire is burning with no fire station in reach');
    expect(fireReportText(2, 1)).toBe('2 fires burning with no fire station in reach · 1 building damaged');
    expect(fireReportText(0, 1)).toBe('Fire damaged a building with no fire station in reach');
    expect(fireReportText(0, 4)).toBe('Fire damaged 4 buildings with no fire station in reach');
    expect(fireReportText(0, 0)).toBe('');
  });
});

describe('the line of toasts', () => {
  const m = (title: string, type: 'info' | 'warning' | 'alert', opts = {}) => ({ title, message: '', type, opts });
  const names = (l: { title: string }[]) => l.map((x) => x.title);

  it('loses no warning or alert, and shows the most serious first', () => {
    const line = new ToastLine();
    for (const x of [m('w1', 'warning'), m('w2', 'warning'), m('a1', 'alert'), m('w3', 'warning'), m('a2', 'alert'), m('a3', 'alert'), m('i', 'info')]) line.offer(x, 2);
    expect(names(line.shown)).toEqual(['a1', 'a2']);
    const order: string[] = [];
    while (line.shown.length) { line.gone(line.shown[0]); const n = line.next(2); if (n) order.push(n.title); }
    expect(order[0]).toBe('a3');
    expect([...order].sort()).toEqual(['a3', 'i', 'w1', 'w2', 'w3']);
    expect(order[order.length - 1]).toBe('i');
  });

  it('lets a message through a steady run of alerts, and nothing pushes it out then', () => {
    const line = new ToastLine(), fire = () => m('fire', 'alert', { group: { key: 'fire', items: [1], text: () => ({ title: 'fire', message: '' }) } });
    line.offer(fire(), 1);
    line.offer(m('hint', 'info', { keep: true }), 1);
    let turns = 0;
    while (line.shown[0].title !== 'hint' && turns < 20) { line.offer(fire(), 1); line.gone(line.shown[0]); line.next(1); turns++; }
    expect(turns).toBeLessThanOrEqual(3);
    expect(line.offer(fire(), 1).show).toBe(false);
    expect(names(line.shown)).toEqual(['hint']);
  });

  it("shows a wave's result ahead of alerts, and only the newest one", () => {
    const line = new ToastLine(), result = (title: string) => m(title, 'info', { result: true, keep: true });
    line.offer(m('fire', 'alert'), 1);
    line.offer(m('fire 2', 'alert'), 1);
    expect(line.offer(result('wave 1'), 1)).toMatchObject({ show: true, remove: { title: 'fire' } });
    expect(line.offer(result('wave 2'), 1)).toMatchObject({ show: true, remove: { title: 'wave 1' } });
    expect(names(line.shown)).toEqual(['wave 2']);
    expect(names(line.waiting).sort()).toEqual(['fire', 'fire 2']);
  });

  it('shows the answer to a tap at once, over an alert, which then has its turn again', () => {
    const line = new ToastLine();
    line.offer(m('fire', 'alert'), 1);
    expect(line.offer(m('refused', 'warning'), 1).show).toBe(false);
    const again = new ToastLine();
    again.offer(m('fire', 'alert'), 1);
    expect(again.offer(m('refused', 'warning', { now: true }), 1)).toMatchObject({ show: true, remove: { title: 'fire' } });
    expect([names(again.shown), names(again.waiting)]).toEqual([['refused'], ['fire']]);
    again.gone(again.shown[0]);
    expect(again.next(1)?.title).toBe('fire');
  });

  it('never shows a refusal twice: a newer one replaces it, and only the alert comes back', () => {
    // A phone (one toast) with an alert up: refuse, refuse again. ALERT, R1, R2, ALERT, and no R1 after it.
    const line = new ToastLine(), seen = ['alert'];
    line.offer(m('alert', 'alert'), 1);
    for (const r of ['r1', 'r2']) { expect(line.offer(m(r, 'warning', { now: true }), 1).show).toBe(true); seen.push(r); }
    expect([names(line.shown), names(line.waiting)]).toEqual([['r2'], ['alert']]);
    while (line.shown.length) { line.gone(line.shown[0]); const n = line.next(1); if (n) seen.push(n.title); }
    expect(seen).toEqual(['alert', 'r1', 'r2', 'alert']);
    // Five refusals in a row: when the last has had its time only the alert is left, once.
    const five = new ToastLine(), after: string[] = [];
    five.offer(m('alert', 'alert'), 1);
    for (let k = 1; k <= 5; k++) five.offer(m('r' + k, 'warning', { now: true }), 1);
    expect([names(five.shown), names(five.waiting)]).toEqual([['r5'], ['alert']]);
    while (five.shown.length) { five.gone(five.shown[0]); const n = five.next(1); if (n) after.push(n.title); }
    expect(after).toEqual(['alert']);
    // With room for two (a desktop), a third refusal replaces the oldest and that one does not return either.
    const two = new ToastLine();
    for (const r of ['r1', 'r2', 'r3']) two.offer(m(r, 'warning', { now: true }), 2);
    expect([names(two.shown), names(two.waiting)]).toEqual([['r2', 'r3'], []]);
  });

  it('lets a newer info replace an older one, but not one marked to keep', () => {
    const line = new ToastLine();
    line.offer(m('hint', 'info', { keep: true }), 1);
    line.offer(m('i1', 'info'), 1); line.offer(m('i2', 'info'), 1);
    expect([names(line.shown), names(line.waiting)]).toEqual([['hint'], ['i2']]);
    line.offer(m('a', 'alert'), 1);
    expect([names(line.shown), names(line.waiting)]).toEqual([['a'], ['hint', 'i2']]);
    const plain = new ToastLine();
    plain.offer(m('i1', 'info'), 1);
    expect(plain.offer(m('i2', 'info'), 1)).toMatchObject({ show: true, remove: { title: 'i1' } });
    expect(plain.waiting).toEqual([]);
  });

  it('tells buildings abandoned while waiting in one toast, with every cause among them', () => {
    const line = new ToastLine(), at = (tx: number, causes: any[]) => ({ tx, ty: 1, zone: 1, level: 2, causes });
    const one = (p: any) => ({ ...abandonedText([p]), type: 'warning' as const, opts: { group: { key: 'abandoned', items: [p], text: abandonedText } } });
    line.offer(m('a1', 'alert'), 1);
    line.offer(one(at(1, ['noPower'])), 1); line.offer(one(at(2, ['fire'])), 1); line.offer(one(at(3, ['noPower', 'crime'])), 1);
    expect(line.waiting).toHaveLength(1);
    expect(line.waiting[0]).toMatchObject({ title: '3 buildings abandoned', message: 'What was wrong: no power, on fire, high crime.' });
    line.gone(line.shown[0]);
    expect(line.next(2)!.title).toBe('3 buildings abandoned');
    expect(line.offer(one(at(4, ['fire'])), 2).show).toBe(false);   // one of a group at a time
    expect(line.next(2)).toBeNull();
    line.gone(line.shown[0]);
    expect(line.next(2)!.title).toBe('Building abandoned');
  });
});
