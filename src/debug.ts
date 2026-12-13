// Developer-only UI (traffic numbers in the tile inspector, the tuning panel)
// is shown when the page is opened with ?debug=true.

// The neighborhood prototype (local trust per neighborhood cell, its refusal toasts and Inspect rows, the
// Neighborhoods view; its identity types are retired, see sim/districts.ts) is off until it is useful: ?trust=on turns it on,
// with or without ?debug=true. PC_DESIGN.md, docs/PC_OUTCOMES.md.
export const TRUST: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('trust') === 'on';

/** ?annex=1: new games start on one plot and buy the rest (sim/annex.ts). Off for everyone else until the owner has played it. */
export const ANNEX: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('annex') === '1';

export const DEBUG: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('debug') === 'true';
