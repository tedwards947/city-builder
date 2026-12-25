// One shape for every load line in Inspect: "<label>: Busy (80%) · 160 of 200 cars". The word comes from
// the traffic legend's bands (render/TrafficOverlay.ts LOAD_STOPS: green to 0.5, amber to 1, red at 1,
// magenta at 2×, purple at 4×), so roads, freeways, track, stations and connections can't drift apart.

import { t } from '../i18n';

/** The legend key for a load of `ratio` = count ÷ capacity: Free below half, Busy below full, Full up to 2×, then 2× / 4× over. */
export function loadWordKey(ratio: number): string {
  return ratio < 0.5 ? 'free' : ratio < 1 ? 'busy' : ratio < 2 ? 'full' : ratio < 4 ? 'over2' : 'over4';
}

/** The numbers for a load line's string: {word}, {pct} (rounded, over 100 allowed), {n} and {cap}. `fmt` formats the two counts. */
export function loadParams(n: number, cap: number, fmt: (v: number) => string = (v) => Math.round(v).toLocaleString('en-US')): { word: string; pct: number; n: string; cap: string } {
  const ratio = cap > 0 ? n / cap : 0;
  return { word: t(`ui.trafficLegend.${loadWordKey(ratio)}`), pct: Math.round(ratio * 100), n: fmt(n), cap: fmt(cap) };
}

/** The same for a road, freeway or track: past its capacity it slows but turns nobody away, so it is "over capacity", not "full". */
export function throughLoadParams(n: number, cap: number): ReturnType<typeof loadParams> {
  const line = loadParams(n, cap);
  return cap > 0 && loadWordKey(n / cap) === 'full' ? { ...line, word: t('ui.trafficLegend.overCapacity') } : line;
}
