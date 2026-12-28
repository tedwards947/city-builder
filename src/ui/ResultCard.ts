// A big event's result, when the whole event is over: the medal, each session's medal, what was won, one button.
// Gold has a laurel wreath and confetti, silver the wreath, bronze is plainer and says what to fix. It is not a
// dialog: the game runs on, and only the card itself takes clicks. It knows nothing of any one event; each event
// builds its ResultCardSpec (the fair's: ui/fairResult.ts).

import type { Medal } from '../sim/bigEvents';
import { colorMedals } from './medalText';

export interface ResultCardSpec {
  /** Left out for an event that ended with none (called off): no medal is drawn. */
  medal?: Medal;
  /** The event's name, and its headline for this medal. */
  event: string;
  headline: string;
  /** One sentence naming the medal. */
  result: string;
  sessions: readonly { label: string; medal: Medal }[];
  /** The bonus for good, set apart above the rest of what was won: its label and one line. */
  lasting?: { label: string; text: string };
  /** What was won, a line each. */
  won: readonly string[];
  /** What cost the most, and a word of encouragement (bronze). */
  tip?: string;
  cheer?: string;
  button: string;
}

const CONFETTI_MS = 3000;
const METAL: Record<Medal, [string, string]> = { gold: ['#ffd24a', '#b8860b'], silver: ['#cfdded', '#7f93a8'], bronze: ['#e0915a', '#8c4f28'] };

/** The medal on its ribbon, in a laurel wreath for gold and silver. Drawn here: no art files. */
export function medalSvg(medal: Medal): string {
  const [face, rim] = METAL[medal];
  let leaves = '';
  if (medal !== 'bronze') {
    // Two branches up from the foot, a pair of leaves at each step.
    for (const side of [-1, 1]) for (let k = 0; k < 8; k++) {
      const a = (25 + k * 18.5) * Math.PI / 180;
      for (const [r, tilt] of [[52, -28], [42, 28]]) {
        const x = 60 + side * Math.sin(a) * r, y = 60 + Math.cos(a) * r, turn = side * (90 - a * 180 / Math.PI + tilt);
        leaves += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="8" ry="3.2" transform="rotate(${turn.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
      }
    }
  }
  const star = Array.from({ length: 10 }, (_, i) => {
    const a = i * Math.PI / 5, r = i % 2 ? 6 : 14;
    return `${(60 + Math.sin(a) * r).toFixed(1)},${(66 - Math.cos(a) * r).toFixed(1)}`;
  }).join(' ');
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><g fill="${medal === 'gold' ? '#8fbf4d' : '#8fae9a'}">${leaves}</g>`
    + `<path d="M44 20h14l8 30-11 4z" fill="#c94f4f"/><path d="M76 20H62l-8 30 11 4z" fill="#4f7fc9"/>`
    + `<circle cx="60" cy="66" r="26" fill="${face}" stroke="${rim}" stroke-width="4"/><polygon points="${star}" fill="${rim}"/></svg>`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export class ResultCard {
  private card: HTMLElement | null = null;
  private confetti: HTMLCanvasElement | null = null;
  private frame = 0;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.card) return;
      this.close();
      e.stopImmediatePropagation();
    }, true);
  }

  get open(): boolean { return this.card !== null; }

  show(spec: ResultCardSpec): void {
    this.close();
    const card = el('section', 'result-card' + (spec.medal ? ' medal-card-' + spec.medal : ''));
    card.setAttribute('aria-label', spec.event);
    const art = el('div', 'result-medal');
    if (spec.medal) art.innerHTML = medalSvg(spec.medal);
    card.append(el('div', 'result-event', spec.event), ...(spec.medal ? [art] : []), el('h2', 'result-headline', spec.headline));
    const result = el('div', 'result-line', spec.result);
    if (spec.medal) colorMedals(result, [spec.medal]);
    card.append(result);
    const days = el('div', 'result-sessions');
    for (const s of spec.sessions) {
      const chip = el('span', '', s.label);
      colorMedals(chip, [s.medal]);
      days.append(chip);
    }
    card.append(days);
    if (spec.lasting) {
      const box = el('div', 'result-lasting');
      box.append(el('div', 'result-lasting-label', spec.lasting.label), el('div', 'result-lasting-text', spec.lasting.text));
      card.append(box);
    }
    for (const line of spec.won) card.append(el('div', 'result-won', line));
    if (spec.tip) card.append(el('div', 'result-tip', spec.tip));
    if (spec.cheer) card.append(el('div', 'result-cheer', spec.cheer));
    const button = el('button', 'result-button', spec.button);
    button.type = 'button';
    button.addEventListener('click', () => this.close());
    card.append(button);
    document.body.append(card);
    document.body.classList.add('result-open');
    this.card = card;
    if (spec.medal === 'gold' && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.throwConfetti(card.getBoundingClientRect());
  }

  close(): void {
    cancelAnimationFrame(this.frame);
    this.confetti?.remove();
    this.confetti = null;
    this.card?.remove();
    this.card = null;
    document.body.classList.remove('result-open');
  }

  /** About three seconds of paper falling over the screen, and on a big one a burst from behind the card. It takes no clicks. */
  private throwConfetti(card: DOMRect): void {
    const canvas = el('canvas', 'result-confetti');
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    document.body.append(canvas);
    this.confetti = canvas;
    const colors = ['#ffd24a', '#ff6b6b', '#6bd4ff', '#8fe07a', '#d79bff', '#ffffff'];
    // A big screen has room, and needs more: a phone keeps to the rain.
    const big = w >= 700 && h >= 500;
    const paper = (i: number) => ({ spin: Math.random() * 6, turn: 3 + Math.random() * 7, size: 5 + Math.random() * 5, color: colors[i % colors.length] });
    const rain = Array.from({ length: big ? 440 : Math.round(Math.min(220, 60 + w / 8)) }, (_, i) => ({
      ...paper(i), x: Math.random() * w, y: -20 - Math.random() * h * 0.6, vx: (Math.random() - 0.5) * 60, vy: h * (0.3 + Math.random() * 0.3),
    }));
    // The burst: from a point on the card's edge, outwards, slowing and then falling.
    const burst = Array.from({ length: big ? 180 : 0 }, (_, i) => {
      const a = Math.random() * Math.PI * 2, speed = 500 + Math.random() * 900;
      return { ...paper(i), x: card.left + card.width * (0.5 + Math.cos(a) / 2), y: card.top + card.height * (0.5 + Math.sin(a) / 2), vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 250 };
    });
    let start = -1;
    const draw = (now: number): void => {
      if (start < 0) start = now;
      const ms = now - start, s = ms / 1000;
      if (ms >= CONFETTI_MS) { canvas.remove(); this.confetti = null; return; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = Math.min(1, (CONFETTI_MS - ms) / 600);
      const put = (b: ReturnType<typeof paper>, x: number, y: number): void => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(b.spin + b.turn * s);
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
        ctx.restore();
      };
      for (const b of rain) put(b, b.x + b.vx * s, b.y + b.vy * s);
      const slowed = (1 - Math.exp(-3 * s)) / 3;
      for (const b of burst) put(b, b.x + b.vx * slowed, b.y + b.vy * slowed + h * 0.18 * s * s);
      this.frame = requestAnimationFrame(draw);
    };
    this.frame = requestAnimationFrame(draw);
  }
}
