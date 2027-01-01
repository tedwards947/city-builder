import { BALANCE } from '../data/balance';
import { World } from '../sim/World';
import type { CityEvents } from '../sim/EventBus';
import type { AbandonCause } from '../sim/abandonCauses';
import { eventUi, type EventToast } from './events';
import { t } from '../i18n';
import type { Medal } from '../sim/bigEvents';
import { colorMedals } from './medalText';
import { BUILDING_NAME, abandonWhy } from './TileInfoPanel';
import { pcAmount } from './pcFormat';
import { buildingSeats, hasCapacity } from '../sim/serviceCapacity';
import { farmsteadAt } from '../sim/farmland';
import { eventOn } from '../sim/eventDays';
import { BUILDING_DRIVE_IN, BUILDING_FARMSTEAD } from '../sim/constants';
import { drawsTourists, hasGateway } from '../sim/leisureTraffic';

export type ToastType = 'info' | 'warning' | 'alert';

/** Where a toast is about, in tiles (inclusive corners). A single tile has x0 = x1, y0 = y1. */
export interface ToastPlace { x0: number; y0: number; x1: number; y1: number }
const tile = (tx: number, ty: number): ToastPlace => ({ x0: tx, y0: ty, x1: tx, y1: ty });

/** "3 fires burning with no fire station in reach · 2 buildings damaged". Empty when there is nothing to say. */
export function fireReportText(burning: number, damaged: number): string {
  const hurt = damaged === 1 ? t('ui.toast.fireDamagedOne', { n: 1 }) : damaged > 1 ? t('ui.toast.fireDamagedMany', { n: damaged }) : '';
  if (burning <= 0) {
    return damaged === 1 ? t('ui.toast.fireDamagedOnlyOne', { n: 1 }) : damaged > 1 ? t('ui.toast.fireDamagedOnlyMany', { n: damaged }) : '';
  }
  const fires = burning === 1 ? t('ui.toast.fireBurningOne', { n: 1 }) : t('ui.toast.fireBurningMany', { n: burning });
  return hurt ? `${fires} · ${hurt}` : fires;
}

/** True when a just-placed building draws tourists but the city has no airport to bring them. */
export function residentsOnlyWarning(world: World, kind: number): boolean {
  return drawsTourists(kind) && !hasGateway(world);
}

/** The game-day toast for an `eventDayEnded` result, or null when nobody wanted to come. */
export function eventDayToast(p: { wanted: number; arrived: number; stuckResidents: number; pc: number; declined: number }): { title: string; text: string; type: ToastType } | null {
  if (p.wanted <= 0) return null;
  let text = t('ui.toast.eventDayFans', { arrived: Math.round(p.arrived), wanted: Math.round(p.wanted) });
  if (p.stuckResidents > 0) text += t('ui.toast.eventDayStuck', { n: Math.round(p.stuckResidents).toLocaleString('en-US'), pc: pcAmount(p.pc) });
  if (p.declined > 0) text += t('ui.toast.eventDayDeclined', { n: p.declined });
  return { title: t('ui.toast.eventDayTitle'), text, type: p.stuckResidents > 0 ? 'warning' : 'info' };
}

/** Anchors of buildings already announced as full, per world (one toast per building). */
const announcedFull = new WeakMap<World, Set<number>>();
const lastCheckDay = new WeakMap<World, number>();

/** Capacity-limited service buildings that have started turning residents away since the last call: their anchor tile and how many are left out. */
export function newlyFullBuildings(world: World): { tx: number; ty: number; kind: number; n: number }[] {
  let seen = announcedFull.get(world);
  if (!seen) { seen = new Set(); announcedFull.set(world, seen); }
  const out: { tx: number; ty: number; kind: number; n: number }[] = [];
  for (const b of world.buildings) {
    if (!hasCapacity(b.kind)) continue;
    const key = b.ty * world.grid.width + b.tx;
    if (seen.has(key)) continue;
    const s = buildingSeats(world, b.tx, b.ty);
    if (s && s.inReachUnseated > 0) { seen.add(key); out.push({ tx: b.tx, ty: b.ty, kind: b.kind, n: Math.round(s.inReachUnseated) }); }
  }
  return out;
}

/** Several events of one kind waiting to be shown are told in one toast: `text` puts everything in `items` into words. */
export interface ToastGroup<T = any> { key: string; items: T[]; text: (items: T[]) => { title: string; message: string } }
export interface ToastOptions { /** Medal words in the title and message, to colour. */ medals?: Medal[]; ms?: number; full?: boolean; onClick?: () => void; keep?: boolean; /** The answer to what the player just did (a refusal): it shows at once, whatever is up. */ now?: boolean; /** A day's or wave's result: stale once the next is under way, so it goes ahead of the city's alerts. */ result?: boolean; group?: ToastGroup; /** Called once it has been readable for its full time, or tapped: not while it was pushed off or the page hidden. */ onRead?: () => void }
interface Toast { title: string; message: string; type: ToastType; place?: ToastPlace; opts: ToastOptions; /** Had its time, or was dismissed: it is fading out and does not come back. */ done?: boolean; /** Times another was shown from the line before it. */ passed?: number }
const RANK: Record<ToastType, number> = { info: 0, warning: 1, alert: 2 };
/** Being passed over makes a toast more serious: after two turns at most even an info goes next, and nothing pushes it out. */
const rank = (m: Toast): number => m.opts.result ? 3 : Math.min(2, RANK[m.type] + (m.passed ?? 0));

/**
 * Who shows and who waits. At most `max` toasts are up. When it is full a more serious one takes the place of the
 * oldest of the least serious, and a warning or an alert always gets its turn: one pushed out, or with no room,
 * waits in line (the most serious first). Plain info is news, not a problem: a newer one replaces it, one pushed out
 * is gone, and only the latest waits. `keep` makes an info wait its turn like a warning. `now` takes a place at once
 * (what it pushes out waits its turn as usual). A `result` outranks alerts, and a newer one takes the older one's
 * place. Of a group (fires, abandoned
 * buildings) only one is up at a time; what comes meanwhile waits as one.
 */
export class ToastLine {
  shown: Toast[] = [];
  waiting: Toast[] = [];

  private static lasting = (m: Toast): boolean => !m.done && (m.type !== 'info' || m.opts.keep === true);

  /** Adds a toast. Returns what to take down now to make room, and whether to show it. */
  offer(m: Toast, max: number): { show: boolean; remove: Toast | null } {
    if (m.opts.result) this.waiting = this.waiting.filter((w) => !w.opts.result);
    if (this.isUp(m.opts.group)) { this.wait(m); return { show: false, remove: null }; }
    if (this.shown.length < max) { this.shown.push(m); return { show: true, remove: null }; }
    let out: Toast | null = null;
    for (const s of this.shown) if (!out || rank(s) < rank(out)) out = s;
    const older = m.opts.result ? this.shown.find((s) => s.opts.result) : undefined;
    if (older) out = older;
    // An answer to the player's own tap does not wait behind an alert (a phone shows one toast: the refusal came 10 s late, or never).
    const gives = out !== null && (m.opts.now === true || older !== undefined || rank(out) < rank(m) || (m.type === 'info' && !ToastLine.lasting(out)));
    if (!gives) { this.wait(m); return { show: false, remove: null }; }
    this.shown.splice(this.shown.indexOf(out!), 1);
    // A pushed-out answer to a tap does not come back: it would repeat, stale, after whatever pushed it out (a newer
    // refusal replaces an older one). Anything else that lasts waits its turn again.
    if (ToastLine.lasting(out!) && out!.opts.now !== true && out !== older) this.waiting.unshift(out!);
    this.shown.push(m);
    return { show: true, remove: out };
  }

  /** A toast's time is up, or it was dismissed. */
  gone(m: Toast): void {
    const k = this.shown.indexOf(m);
    if (k >= 0) this.shown.splice(k, 1);
  }

  /** The next to show if there is room now, or null. */
  next(max: number): Toast | null {
    if (this.shown.length >= max) return null;
    let k = -1;
    this.waiting.forEach((m, j) => { if (!this.isUp(m.opts.group) && (k < 0 || rank(m) > rank(this.waiting[k]))) k = j; });
    if (k < 0) return null;
    const [m] = this.waiting.splice(k, 1);
    for (const w of this.waiting) w.passed = (w.passed ?? 0) + 1;
    this.shown.push(m);
    return m;
  }

  private isUp(g?: ToastGroup): boolean { return g !== undefined && this.shown.some((s) => s.opts.group?.key === g.key); }

  private wait(m: Toast): void {
    const g = m.opts.group, same = g && this.waiting.find((w) => w.opts.group?.key === g.key);
    if (g && same) {
      const items = [...same.opts.group!.items, ...g.items];
      Object.assign(same, g.text(items), { place: m.place, opts: { ...m.opts, group: { ...g, items } } });
      return;
    }
    if (!ToastLine.lasting(m)) this.waiting = this.waiting.filter(ToastLine.lasting);
    this.waiting.push(m);
  }
}

/** The text for one abandoned building, or for several told together: every cause among them, the commonest first. */
export function abandonedText(list: readonly CityEvents['tileAbandoned'][]): { title: string; message: string } {
  if (list.length === 1) {
    const [p] = list;
    return { title: t('ui.toast.buildingAbandonedTitle'), message: t('ui.toast.buildingAbandonedMsg', { level: p.level, tx: p.tx, ty: p.ty, why: abandonWhy(p.causes, 2) }) };
  }
  const n = new Map<AbandonCause, number>();
  for (const p of list) for (const c of p.causes) n.set(c, (n.get(c) ?? 0) + 1);
  const causes = [...n.keys()].sort((a, b) => n.get(b)! - n.get(a)!);
  return { title: t('ui.toast.buildingsAbandonedTitle', { n: list.length }), message: t('ui.toast.buildingsAbandonedMsg', { why: abandonWhy(causes) }) };
}

export class ToastPanel {
  private container: HTMLDivElement;
  private world: World | null = null;
  private readonly handlers: Record<string, (payload: any) => void> = {};
  private readonly line = new ToastLine();
  /** The element and the timer of each toast that is up. */
  private readonly up = new Map<Toast, { el: HTMLDivElement; timer: ReturnType<typeof setTimeout>; unwatch?: () => void }>();
  /** Called when the player clicks a toast that is about a place. Set by main.ts (moves the camera). */
  public onGo: ((place: ToastPlace) => void) | null = null;
  /** While true no toast is shown, and what is asked for is dropped (the title screen: the city behind is not the player's). */
  public quiet = false;

  constructor() {
    this.container = document.createElement('div');
    this.container.id = 'toast-container';
    document.body.appendChild(this.container);

    this.setupHandlers();
  }

  /** Called every frame: once a game day, toasts each service building that has just turned residents away (once per building). */
  public checkFull(world: World): void {
    const day = Math.floor(world.tick / BALANCE.ticksPerDay);
    if (lastCheckDay.get(world) === day) return;
    const first = !lastCheckDay.has(world);
    lastCheckDay.set(world, day);
    // The first look at a world (a loaded save) only notes what is already full, so it does not toast all at once.
    if (this.quiet || first) { newlyFullBuildings(world); return; }
    for (const f of newlyFullBuildings(world)) {
      const name = BUILDING_NAME[f.kind] ? t(BUILDING_NAME[f.kind]) : t('buildings.building');
      this.showToast(t('ui.toast.buildingFullTitle', { name }), t('ui.toast.buildingFullMsg', { n: f.n.toLocaleString('en-US') }), 'warning', tile(f.tx, f.ty));
    }
  }

  public setWorld(world: World): void {
    if (this.world) {
      // Unsubscribe from old world
      for (const [type, handler] of Object.entries(this.handlers)) {
        this.world.events.off(type, handler);
      }
    }

    this.world = world;
    this.line.waiting = [];   // they were about the city before
    this.startWaiting = null;

    // Subscribe to new world
    for (const [type, handler] of Object.entries(this.handlers)) {
      this.world.events.on(type, handler);
    }
  }

  /** Whether the no-road farmstead toast has been shown (once a session). */
  private farmWarned = false;
  /** Cities told of the cruise when their drive-in went up: once each a session (a redo or a rebuild says nothing more). */
  private readonly driveInTold = new WeakSet<World>();
  /** A big event started during a stadium game: its start toast waits for the first session. */
  private startWaiting: string | null = null;

  private showEvent(toast: EventToast, place?: ReturnType<typeof tile>, opts: ToastOptions = {}): void {
    if (toast.medals) this.showToast(toast.title, toast.message, toast.type, place, { ...opts, medals: toast.medals });
    else if (opts.result) this.showToast(toast.title, toast.message, toast.type, place, opts);
    else if (place) this.showToast(toast.title, toast.message, toast.type, place);
    else this.showToast(toast.title, toast.message, toast.type);
  }

  private setupHandlers(): void {
    this.handlers['buildingPlaced'] = (p: { tx: number; ty: number; kind: number }) => {
      // The first farmstead placed with no road (and none within a driveway's reach): it would earn nothing, silently.
      if (this.world && p.kind === BUILDING_FARMSTEAD && !this.farmWarned && farmsteadAt(this.world, p.tx, p.ty)?.alive === false) {
        this.farmWarned = true;
        this.showToast(t('ui.toast.farmNoRoadTitle'), t('ui.toast.farmNoRoadMsg'), 'warning', tile(p.tx, p.ty));
      }
      if (this.world && residentsOnlyWarning(this.world, p.kind)) {
        this.showToast(t('ui.toast.residentsOnlyTitle'), t('ui.toast.residentsOnlyMsg'), 'warning', tile(p.tx, p.ty));
      }
      // The first drive-in: its yearly cruise has a card in Requests. Said once a city a session, and only while it has held none.
      // After the warning above and `now`: it answers what the player just did, so on a phone (one toast) it shows at once and the
      // warning takes its turn after it. `keep`: pushed out by an alert, it comes back.
      if (this.world && p.kind === BUILDING_DRIVE_IN && this.world.cruise === null && !this.driveInTold.has(this.world)) {
        this.driveInTold.add(this.world);
        this.showToast(t('ui.toast.driveInBuiltTitle'), t('ui.toast.driveInBuiltMsg', { panel: t('ui.toolbar.requests') }), 'info', tile(p.tx, p.ty), { now: true, keep: true, full: true });
      }
    };
    this.handlers['eventStarted'] = (p: CityEvents['eventStarted']) => {
      this.showToast(t('ui.toast.eventStartedTitle'), t('ui.toast.eventStartedMsg'), 'info', tile(p.tx, p.ty));
    };
    this.handlers['eventDayEnded'] = (p: CityEvents['eventDayEnded']) => {
      const toast = eventDayToast(p);
      if (toast) this.showToast(toast.title, toast.text, toast.type, tile(p.tx, p.ty));
    };
    // The big events (sim/bigEvents.ts): the same moments for each, in its own words (ui/events).
    this.handlers['bigEventBid'] = (p: CityEvents['bigEventBid']) => {
      const ui = eventUi(p.kind);
      if (!ui) return;
      const days = this.world ? Math.max(0, Math.round((p.deadlineTick - this.world.tick) / BALANCE.ticksPerDay)) : 0;
      this.showEvent(ui.toasts.bid(days));
    };
    // Started while a stadium game is on, the first day or wave waits for it (sim/bigEvents.ts tickBigEvents): say so,
    // and save "they're off" for when it really begins.
    // The drive-in's car cruise (sim/cruise.ts): out, and back with what the shops get.
    this.handlers['cruiseStart'] = (p: CityEvents['cruiseStart']) => this.showEvent({ title: t('ui.toast.cruiseStartTitle'), message: t('ui.toast.cruiseStartMsg'), type: 'info' }, tile(p.tx, p.ty));
    // `keep` (showEvent passes no options on): a phone shows one toast, and a newer info would replace this one unseen.
    this.handlers['cruiseOver'] = (p: CityEvents['cruiseOver']) => this.showToast(t('ui.toast.cruiseOverTitle'), p.shops > 0 ? t('ui.toast.cruiseOverMsg', { shops: p.shops, pct: Math.round(100 * BALANCE.cruise.shopBonus), days: p.days }) : t('ui.toast.cruiseOverNone'), 'info', undefined, { keep: true });
    this.handlers['bigEventStarted'] = (p: CityEvents['bigEventStarted']) => {
      const ui = eventUi(p.kind);
      if (!ui) return;
      if (this.world && eventOn(this.world)) {
        this.startWaiting = p.kind;
        this.showEvent(ui.toasts.waiting(), tile(p.tx, p.ty));
        return;
      }
      this.startWaiting = null;
      this.showEvent(ui.toasts.start(), tile(p.tx, p.ty));
    };
    this.handlers['bigEventSession'] = (p: CityEvents['bigEventSession']) => {
      const ui = eventUi(p.kind);
      if (!ui) return;
      if (p.start && p.session === 0 && this.startWaiting === p.kind) { this.startWaiting = null; this.showEvent(ui.toasts.start(), tile(p.tx, p.ty)); return; }
      const toast = ui.toasts.session(this.world, p);
      // `keep`: an info result pushed out by a refusal comes back.
      if (toast) this.showEvent(toast, tile(p.tx, p.ty), !p.start && p.medal ? { result: true, keep: true } : {});
    };
    this.handlers['bigEventEnded'] = (p: CityEvents['bigEventEnded']) => {
      const ui = eventUi(p.kind);
      // A medal gets the result card (ui/ResultCard.ts), not a toast.
      if (ui && p.medal === null) this.showEvent(ui.toasts.off(), p.tx >= 0 ? tile(p.tx, p.ty) : undefined);
    };
    this.handlers['powerShortage'] = (p: CityEvents['powerShortage']) => {
      this.showToast(t('ui.toast.resourceShortage'), t('ui.toast.powerDemandExceeds', { deficit: p.deficit }), 'alert');
    };
    this.handlers['powerRestored'] = () => {
      this.showToast(t('ui.toast.resourceRestored'), t('ui.toast.powerStabilized'), 'info');
    };
    this.handlers['waterShortage'] = (p: CityEvents['waterShortage']) => {
      this.showToast(t('ui.toast.resourceShortage'), t('ui.toast.waterDemandExceeds', { deficit: p.deficit }), 'alert');
    };
    this.handlers['waterRestored'] = () => {
      this.showToast(t('ui.toast.resourceRestored'), t('ui.toast.waterStabilized'), 'info');
    };
    this.handlers['sewageShortage'] = (p: CityEvents['sewageShortage']) => {
      this.showToast(t('ui.toast.resourceShortage'), t('ui.toast.sewageCapacityExceeded', { deficit: p.deficit }), 'alert');
    };
    this.handlers['sewageRestored'] = () => {
      this.showToast(t('ui.toast.resourceRestored'), t('ui.toast.sewageStabilized'), 'info');
    };
    this.handlers['crimeSpike'] = (p: CityEvents['crimeSpike']) => {
      this.showToast(t('ui.toast.crimeWaveTitle'), t('ui.toast.crimeWaveMsg', { affectedTiles: p.affectedTiles }), 'warning', tile(p.tx, p.ty));
    };
    // Fires: one grouped toast from the sim's summary, and only for fires no
    // station can reach. A fire inside fire cover goes out by itself, so each
    // ignition no longer toasts (a big city had one every half second).
    this.handlers['fireReport'] = (p: CityEvents['fireReport']) => {
      const text = fireReportText(p.burning, p.damaged);
      if (!text) return;
      // Reports waiting together: what burns now is the latest one's, the damage is all of theirs.
      const say = (list: CityEvents['fireReport'][]) => ({ title: t('ui.toast.fireAlertTitle'), message: fireReportText(list[list.length - 1].burning, list.reduce((n, q) => n + q.damaged, 0)) });
      this.showToast(t('ui.toast.fireAlertTitle'), text, 'alert', tile(p.tx, p.ty), { group: { key: 'fire', items: [p], text: say } });
    };
    this.handlers['healthcareCrisis'] = (p: CityEvents['healthcareCrisis']) => {
      this.showToast(t('ui.toast.healthcareCrisisTitle'), t('ui.toast.healthcareCrisisMsg', { affectedTiles: p.affectedTiles }), 'alert', tile(p.tx, p.ty));
    };
    this.handlers['budgetWarning'] = (p: CityEvents['budgetWarning']) => {
      this.showToast(t('ui.toast.lowFundsTitle'), t('ui.toast.lowFundsMsg', { days: Math.max(1, Math.round(p.daysLeft)) }), 'warning');
    };
    this.handlers['debtWarning'] = (p: CityEvents['debtWarning']) => {
      const money = (n: number) => '$' + Math.round(Math.abs(n)).toLocaleString('en-US');
      if (p.level === 'half') this.showToast(t('ui.toast.debtHalfTitle'), t('ui.toast.debtHalfMsg', { money: money(p.money), limit: money(p.limit) }), 'warning');
      // With the countdown off (debtGraceDays 0) there is no vote to warn of.
      else this.showToast(t('ui.toast.debtLimitTitle'), t(BALANCE.budget.debtGraceDays > 0 ? 'ui.toast.debtLimitMsg' : 'ui.toast.debtLimitNoVoteMsg', { limit: money(p.limit) }), 'alert');
    };
    this.handlers['debtEntered'] = () => {
      this.showToast(t('ui.toast.debtTitle'), t('ui.toast.debtMsg'), 'alert');
    };
    this.handlers['debtCleared'] = () => {
      this.showToast(t('ui.toast.debtClearedTitle'), t('ui.toast.debtClearedMsg'), 'info');
    };
    // An action cut buildings off from their road: say which, and a click goes to the first.
    this.handlers['roadLost'] = (p: CityEvents['roadLost']) => {
      const list = p.buildings;
      if (list.length === 0) return;
      const name = (kind: number) => BUILDING_NAME[kind] ? t(BUILDING_NAME[kind]) : t('buildings.building');
      const first = list[0];
      const place = { x0: first.x0, y0: first.y0, x1: first.x1, y1: first.y1 };
      if (list.length === 1) {
        this.showToast(t('ui.toast.roadLostTitle', { name: name(first.kind) }), t('ui.toast.roadLostMsg'), 'alert', place);
      } else {
        const names = [...new Set(list.map((b) => name(b.kind)))].join(', ');
        this.showToast(t('ui.toast.roadLostManyTitle', { n: list.length }), t('ui.toast.roadLostManyMsg', { names }), 'alert', place);
      }
    };
    this.handlers['lotMerged'] = (p: CityEvents['lotMerged']) => {
      this.showToast(t('ui.toast.lotMergedTitle'), t(p.shape === 'square' ? 'ui.toast.lotMergedMsg' : 'ui.toast.lotMergedPairMsg'), 'info', tile(p.tx, p.ty));
    };
    this.handlers['tileAbandoned'] = (p: CityEvents['tileAbandoned']) => {
      // Only notify for higher level buildings to avoid spam
      if (p.level >= 2) {
const { title, message } = abandonedText([p]);
        this.showToast(title, message, 'warning', tile(p.tx, p.ty), { group: { key: 'abandoned', items: [p], text: abandonedText } });
      }
    };
  }

  /** How many toasts may be up at once: two, or one on a phone, whose lane at the bottom left has room for no more. */
  private max(): number {
    return typeof matchMedia === 'function' && document.body.classList.contains('hud-touch') && matchMedia('(max-width: 600px), (max-height: 500px)').matches ? 1 : 2;
  }

  /**
   * `place`: where the toast is about. Such a toast shows a chevron, and a click goes there instead of dismissing it.
   * `opts`: `ms` how long it stays (10 s if left out); `full` shows the whole message on a phone, where a toast is
   * otherwise cut to two lines; `onClick` runs when it is clicked, before it goes; `keep` and `group`: see ToastLine.
   * With no room it waits its turn, and then stays its full time.
   */
  public showToast(title: string, message: string, type: ToastType = 'info', place?: ToastPlace, opts: ToastOptions = {}): void {
    if (this.quiet) return;
    // One still waiting to be read is not told twice.
    if (opts.onRead) this.forget(title);
    const m: Toast = { title, message, type, place, opts };
    const { show, remove } = this.line.offer(m, this.max());
    if (remove) this.takeDown(remove);
    if (show) this.putUp(m);
  }

  private takeDown(m: Toast): void {
    const u = this.up.get(m);
    if (!u) return;
    clearTimeout(u.timer);
    u.unwatch?.();
    this.up.delete(m);
    if (u.el.parentNode === this.container) this.container.removeChild(u.el);
  }

  private forget(title: string): void {
    const same = (m: Toast): boolean => m.opts.onRead !== undefined && m.title === title;
    this.line.waiting = this.line.waiting.filter((m) => !same(m));
    for (const m of this.line.shown.filter(same)) { this.takeDown(m); this.line.gone(m); }
  }

  /** Fades a toast out, then lets the next in line have its place. */
  private fade(m: Toast): void {
    const u = this.up.get(m);
    if (!u || m.done) return;
    m.done = true;
    clearTimeout(u.timer);
    u.el.classList.add('toast-out');
    u.timer = setTimeout(() => {
      this.takeDown(m);
      this.line.gone(m);
      if (this.quiet) this.line.waiting = [];
      for (let n = this.line.next(this.max()); n; n = this.line.next(this.max())) this.putUp(n);
    }, 300); // the fade-out animation
  }

  private putUp(m: Toast): void {
    const { title, message, type, place, opts } = m;
    const toast = document.createElement('div');
    toast.className = `toast ${type}` + (place || opts.onClick ? ' go' : '') + (opts.full ? ' toast-full' : '');

    const titleEl = document.createElement('div');
    titleEl.className = 'toast-title';
    titleEl.textContent = title;
    if (opts.medals) colorMedals(titleEl, opts.medals);
    toast.appendChild(titleEl);

    const messageEl = document.createElement('div');
    messageEl.textContent = message;
    if (opts.medals) colorMedals(messageEl, opts.medals);
    toast.appendChild(messageEl);

    this.container.appendChild(toast);
    const ms = opts.ms ?? 10000;
    const expire = (): void => {
      if (opts.onRead && document.visibilityState !== 'hidden') opts.onRead();
      this.fade(m);
    };
    const u: { el: HTMLDivElement; timer: ReturnType<typeof setTimeout>; unwatch?: () => void } = { el: toast, timer: setTimeout(expire, ms) };
    this.up.set(m, u);
    // A message that has to be read starts its time again when the page comes back into view.
    if (opts.onRead) {
      const again = (): void => { clearTimeout(u.timer); if (document.visibilityState !== 'hidden') u.timer = setTimeout(expire, ms); };
      document.addEventListener('visibilitychange', again);
      u.unwatch = () => document.removeEventListener('visibilitychange', again);
    }

    // A toast about a place: a click goes there, and the toast stays. Any other: a click dismisses it.
    toast.addEventListener('click', () => {
      if (place) { this.onGo?.(place); return; }
      opts.onRead?.();
      opts.onClick?.();
      this.fade(m);
    });
  }
}
