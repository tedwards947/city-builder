// Developer-only UI (traffic numbers in the tile inspector, the tuning panel)
// is shown when the page is opened with ?debug=true.

/** New games start on one plot and buy the rest (sim/annex.ts; on for everyone since 1.0, owner 2026-12-24). ?annex=off turns it off for debugging: new cities then own their whole map. */
export const ANNEX: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('annex') !== 'off';

/** Named districts (sim/districts.ts; on for everyone since 1.0, owner 2026-12-24). ?districts=off turns them off: nothing forms or is named, the Vibe view is the old tint; a city's saved districts are kept. */
export const DISTRICTS: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('districts') !== 'off';

export const DEBUG: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('debug') === 'true';

/** Neighborhoods, suburbs, and day and night (NEIGHBORHOODS_DESIGN.md; on for everyone since 1.3). ?places=off turns them off for debugging: homes grow as before 1.3, no place has a look or a name, and it stays day. */
export const PLACES: boolean =
  typeof location === 'undefined' || new URLSearchParams(location.search).get('places') !== 'off';
