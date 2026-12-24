// Where the tutorial card sits on a phone. It must not cover the button it points at, an open panel or fly-out,
// or a message, whatever the current step is: so it looks at what is on screen, not at the step. On a desktop
// screen there is room, and it keeps its place (index.html).

export interface Box { left: number; top: number; right: number; bottom: number }

/** What the card must keep off: the things pointed at, panels, fly-outs, the ✓ ✗ pair and notices. */
const KEEP_CLEAR = '.tb-fly, .tb-pulse, .tut-pulse, #econ-panel, #ordinance-panel, #request-log, #landmark-panel, #tile-info, #land-card, #aim-yes, #aim-no, #debt-countdown, #milestone-banner';

const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** The first of `places` that covers nothing, else the one that covers least. */
export function choosePlace(places: readonly Box[], obstacles: readonly Box[]): number {
  let best = 0, least = Infinity;
  for (let i = 0; i < places.length; i++) {
    const covered = obstacles.reduce((sum, o) => sum + overlap(places[i], o), 0);
    if (covered < least) { best = i; least = covered; }
    if (covered === 0) break;
  }
  return best;
}

/** Give the card the style sheet's place back, and the messages theirs. */
export function releaseCard(card: HTMLElement): void {
  Object.assign(card.style, { left: '', top: '', right: '', bottom: '', transform: '' });
  document.body.classList.remove('tut-lift');
}

/** Move the card clear of what it must not cover, and lift the messages above it when it is at the bottom. */
export function placeCard(card: HTMLElement): void {
  const vw = window.innerWidth, vh = window.innerHeight;
  if (card.hidden || !document.body.classList.contains('hud-touch') || !window.matchMedia('(max-width: 600px), (max-height: 500px)').matches) { releaseCard(card); return; }
  Object.assign(card.style, { left: '', top: '', right: '', bottom: '', transform: '' });
  const home = card.getBoundingClientRect(), w = home.width, h = home.height;
  const bar = document.getElementById('speedbar')?.getBoundingClientRect();
  const top = (bar?.bottom ?? 44) + 6;
  const at = (left: number, y: number): Box => ({ left, top: y, right: left + w, bottom: y + h });
  // Upright, the card is the screen's width: below or above. On its side it can also go to the right.
  const places = vw <= 600 ? [home, at(home.left, top)]
    : [home, at(vw - w - home.left, home.top), at(home.left, top), at(vw - w - home.left, top)];
  const obstacles = [...document.querySelectorAll(KEEP_CLEAR)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  const chosen = places[choosePlace(places, obstacles)];
  if (chosen !== home) Object.assign(card.style, { left: `${chosen.left}px`, top: `${chosen.top}px`, right: 'auto', bottom: 'auto', transform: 'none' });
  // The messages sit at the bottom left: above the card when it is there.
  const lift = chosen.top > vh / 3 && chosen.left < vw / 2;
  if (lift) document.body.style.setProperty('--tut-lift', `${Math.round(vh - chosen.top + 8)}px`);
  document.body.classList.toggle('tut-lift', lift);
}
