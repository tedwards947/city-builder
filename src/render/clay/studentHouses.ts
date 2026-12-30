// The student houses of a college town (NEIGHBORHOODS_DESIGN.md; owner 2026-12-30, ?debug=true only): the suburb's painted
// houses (wideHouses.ts) in bright colours, with no drive, hedge or fence, and what students put outside: a sofa, a string
// of lights, bikes, a hammock. About one in nine is a fraternity or sorority house with its letters over the porch.
// Painted into one sprite per design and variant, like the suburb's gardens.
import { lotDraw } from '../../sim/lotLook';
import { paintOver, type Painter } from './propKit';
import { bareLawn, houseScale } from './houseScale';
import { doorAt, drawWideHouse, HOUSE_KIND, housesReady, standOf, type HouseColours, type HouseKind } from './wideHouses';
import type { ClaySprite } from './ClaySprites';

const BRIGHT: readonly HouseColours[] = [
  { wall: '#f3a9bd', roof: '#3b7a78' }, { wall: '#7fcfd0', roof: '#c8604a' }, { wall: '#f6cb4e', roof: '#5b5392' },
  { wall: '#b697e6', roof: '#464c6c' }, { wall: '#f2895e', roof: '#2f7192' }, { wall: '#93d483', roof: '#8d4a70' },
];
const HOUSE: readonly HouseColours[] = [{ wall: '#f4efe2', roof: '#2f3f6e' }, { wall: '#f4efe2', roof: '#8e2f45' }];
/** Made-up letters: no fraternity or sorority was found with either (looked for 2026-12-30). X is a xi, O an omicron. */
const LETTERS = ['XOX', 'OXO'] as const;

/** Which letters stand on tile `i`'s house, or -1. */
export const lettersAt = (i: number): number => { const d = lotDraw(i, 1207); return d < 0.055 ? 0 : d < 0.11 ? 1 : -1; };
/** The painted house a student lot has: one with letters is always the one with the long porch. */
export const studentKind = (id: string, letters: number): HouseKind => (letters < 0 ? HOUSE_KIND[id] : 'twofloor');

function sofa(p: Painter, x: number, y: number, col: string, dark: string, look: number): void {
  p.at(y - 0.03, () => { p.rect(x - 0.075, y - 0.004, 0.17, 0.016, 'rgba(28,46,30,0.25)'); p.rect(x - 0.08, y - 0.085, 0.16, 0.06, dark); });
  p.sit(x - 0.036, y - 0.012, 1, look); p.sit(x + 0.036, y - 0.012, (look % 3) as 0 | 1 | 2, look + 5);
  p.at(y, () => { p.rect(x - 0.08, y - 0.036, 0.16, 0.036, col); for (const d of [-0.095, 0.075]) p.rect(x + d, y - 0.06, 0.02, 0.06, dark); });
}
/** The string of lights by the sofa: its two ends, from the house to a pole. */
const stringOf = (s: ReturnType<typeof standOf>): [number, number, number, number] => { const C = (x: number): number => (s.mirror ? 1 - x : x); return [C(0.62), s.foot / 90.5 - 0.27, C(0.97), 0.93]; };
const BULBS = 7;
const hang = ([x0, y0, x1, y1]: readonly [number, number, number, number], t: number): [number, number] => [x0 + (x1 - x0) * t, y0 + (y1 - 0.2 - y0) * t + 0.16 * t * (1 - t)];
/** Where its bulbs hang, in tiles from the lot's corner: they are lit at night (townGlow.ts). */
export function studentBulbs(id: string, v: number, which: number): { x: number; y: number }[] {
  const at = stringOf(standOf(studentKind(id, which), 2, v));
  return Array.from({ length: BULBS - 1 }, (_, k) => { const [x, y] = hang(at, (k + 1) / BULBS); return { x, y: y + 0.01 }; });
}
function strung(p: Painter, at: readonly [number, number, number, number]): void {
  const [, , x1, y1] = at;
  p.at(y1, () => { p.rect(x1 - 0.005, y1 - 0.2, 0.01, 0.2, '#6d5641'); });
  p.at(1.2, () => {
    const n = BULBS, X = (t: number): number => hang(at, t)[0], Y = (t: number): number => hang(at, t)[1], pts: number[] = [];
    for (let k = 0; k <= n; k++) pts.push(X(k / n), Y(k / n));
    p.line(pts, 'rgba(50,40,50,0.7)', 0.005); for (let k = 1; k < n; k++) p.disc(X(k / n), Y(k / n) + 0.01, 0.011, '#ffdf7a');
  });
}
function hammock(p: Painter, x: number, y: number, col: string): void {
  p.at(y, () => { for (const d of [-0.1, 0.1]) { p.disc(x + d + 0.008, y, 0.016, 'rgba(28,46,30,0.25)', 0.5); p.rect(x + d - 0.006, y - 0.12, 0.012, 0.12, '#6d4a30'); } p.line([x - 0.1, y - 0.1, x - 0.05, y - 0.055, x + 0.05, y - 0.055, x + 0.1, y - 0.1], col, 0.026); });
}
/** Three big letters on a board, its middle at (x, y + 0.08). */
export function letters(p: Painter, x: number, y: number, which: number, size = 0.8): void {
  p.at(1.1, () => {
    const c = p.c, h = 0.115, w = 0.1, W = 0.36; c.save(); c.translate(x, y + 0.08); c.scale(size, size); c.translate(-x, -y - 0.08); p.rect(x - W / 2 + 0.01, y + 0.012, W, h + 0.045, 'rgba(24,20,40,0.35)'); p.rect(x - W / 2, y, W, h + 0.045, ['#2f3f6e', '#8e2f45'][which]); p.rect(x - W / 2, y, W, 0.01, '#f3d48a');
    [...LETTERS[which]].forEach((l, k) => {
      const X = x + (k - 1) * 0.112, Y = y + 0.026;
      if (l === 'X') { p.rect(X - w / 2 + 0.006, Y, w - 0.012, 0.024, '#ffe9a8'); p.rect(X - w / 2 + 0.02, Y + h / 2 - 0.013, w - 0.04, 0.024, '#ffe9a8'); p.rect(X - w / 2 + 0.006, Y + h - 0.026, w - 0.012, 0.024, '#ffe9a8'); }
      else { p.disc(X, Y + h / 2 - 0.001, 0.05, '#ffe9a8', 1.12); p.disc(X, Y + h / 2 - 0.001, 0.027, ['#2f3f6e', '#8e2f45'][which], 1.25); }
    });
    c.restore();
  });
}

export function paintStudent(house: ClaySprite, step: 2, v: number, which: number): ClaySprite | null {
  const lawn = housesReady() && houseScale() < 1 ? bareLawn() : null, kind = studentKind(house.id, which);
  return lawn && paintOver({ ...lawn, id: house.id }, `student-${v}-${which}`, lawn.image, (g) => {
    const s = standOf(kind, step, v), foot = s.foot / 90.5, door = doorAt(kind, step, v), C = (x: number): number => (s.mirror ? 1 - x : x);
    drawWideHouse(g, kind, step, v, which < 0 ? BRIGHT[(v + kind.length) % BRIGHT.length] : HOUSE[which]);
    g.at(-0.4, () => g.rect(door - 0.03, foot, 0.06, 0.985 - foot, '#d8cfbd'));
    // On the side with no wing: the sofa and its lights. On the other: a hammock or a table. Bikes by the pavement.
    const side = C(0.84), far = C(0.12), col = [['#c4574a', '#96392f'], ['#4a7fb0', '#335d85'], ['#d9a23a', '#a87820']][v % 3];
    sofa(g, side, Math.min(0.86, foot + 0.08), col[0], col[1], v * 3); strung(g, stringOf(s));
    if (v % 2) hammock(g, C(0.13), foot + 0.1, ['#f0b63a', '#4f8fd0', '#e2776a'][v % 3]); else g.table(far, foot + 0.12, '#e2776a', v + 2);
    g.bikes(s.mirror ? 0.06 : 0.6, 0.965, 5, v);
    g.tree(C(v % 2 ? 0.1 : 0.9), 0.3 + (v % 3) * 0.04, v % 3 ? 'tree' : 'tree-autumn', 0.36);
    if (which >= 0) { letters(g, s.mirror ? 1 - (0.505 + s.left / 100) : 0.505 + s.left / 100, foot - 0.29, which); g.who(door + 0.08, foot + 0.12, 0, v); g.who(door + 0.14, foot + 0.125, 2, v + 4); }
  });
}
