// Heatwave flair (DISASTERS_DESIGN.md, the heatwave; happenings from #780): while one is under way the city sits
// under a warm, bleached light, a faint haze thickening towards the top of the view, and the beaches fill up
// (clay/beachProps.ts). Still, not animated: one full-view fill a frame, so it never keeps the view from resting
// (render/frameReport.ts). Fades in over the first tenth of the heatwave and out over the last.

import type { World } from '../sim/World';
import { happeningFlair } from '../sim/happenings';

/** How strongly the heat shows now, 0 (none) to 1: by the heatwave's level, eased in and out over its active phase. */
export function heatStrength(world: World): number {
  if (world.happenings.length === 0) return 0;
  for (const f of happeningFlair(world)) {
    if (f.kind !== 'heatwave' || f.phase !== 'active') continue;
    const ramp = Math.min(1, f.progress / 0.1, (1 - f.progress) / 0.1);
    const level = f.level === 'harsh' ? 1 : f.level === 'normal' ? 0.8 : 0.6;
    return Math.max(0, ramp) * level;
  }
  return 0;
}

/** Draws the heat over the map just drawn ((0, 0)–(w, h) in canvas pixels), `s` from heatStrength. */
export function drawHeatHaze(ctx: CanvasRenderingContext2D, w: number, h: number, s: number): void {
  if (s <= 0) return;
  ctx.save();
  // Warm and a little bleached: soft-light lifts and yellows the greens without washing out the buildings.
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = `rgba(255,186,90,${(0.55 * s).toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  // A haze, thicker towards the top of the view (further off).
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(255,226,170,${(0.16 * s).toFixed(3)})`);
  g.addColorStop(0.55, `rgba(255,226,170,${(0.04 * s).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,226,170,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
