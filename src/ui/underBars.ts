// Where a pane may start: below whatever bar at the top of the screen shares its columns. The bars' height is not
// fixed (a long city name, a second row of buttons), so it is measured rather than written into the stylesheet.

export interface Box { left: number; right: number; bottom: number; width: number }

/** The lowest bottom edge among the bars that overlap the pane sideways, plus a gap; 0 when none does. */
export function underBars(pane: Box, bars: readonly (Box | null | undefined)[], gap = 8): number {
  let under = 0;
  for (const bar of bars) {
    if (bar && bar.width > 0 && bar.left < pane.right && bar.right > pane.left) under = Math.max(under, bar.bottom + gap);
  }
  return Math.ceil(under);
}
