// Developer-only UI (traffic numbers in the tile inspector, the tuning panel)
// is shown when the page is opened with ?debug=true.

/** ?annex=1: new games start on one plot and buy the rest (sim/annex.ts). Off for everyone else until the owner has played it. */
export const ANNEX: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('annex') === '1';

export const DEBUG: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('debug') === 'true';
