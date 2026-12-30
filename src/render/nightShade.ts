// Night over the map (render/daylight.ts): a multiply over the finished picture of the ground, roads, water,
// buildings and traffic, then a thin blue veil. What must stay readable (pins, badges, previews, guides, the HUD) is
// drawn after both.

import type { Daylight } from './daylight';

type RGB = [number, number, number];

/** What white becomes on the way from day to night, by how dark it is: golden hour, rose, blue, night. */
const STOPS: [number, RGB][] = [
  [0, [255, 255, 255]],
  [0.25, [255, 217, 158]],
  [0.5, [244, 170, 154]],
  [0.75, [150, 138, 188]],
  [1, [92, 130, 198]],
];
/** The veil at full night: multiplying only darkens, so this is what calms strong ground colors (industry's orange). */
const VEIL: RGB = [28, 50, 96], VEIL_ALPHA = 0.24;

/** The color to multiply the map by. A sunrise runs the same way back. */
export function shadeColor({ dark }: Daylight): RGB {
  const d = Math.min(1, Math.max(0, dark));
  const i = Math.max(1, STOPS.findIndex(([at]) => at >= d));
  const [from, a] = STOPS[i - 1], [to, b] = STOPS[i];
  const f = (d - from) / (to - from);
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as RGB;
}

/** How strong the veil is: none until the light has turned blue. */
export function veilAlpha({ dark }: Daylight): number {
  return VEIL_ALPHA * Math.max(0, Math.min(1, (dark - 0.5) * 2));
}

export function drawNightShade(ctx: CanvasRenderingContext2D, light: Daylight, width: number, height: number): void {
  if (light.dark <= 0) return;
  const [r, g, b] = shadeColor(light);
  const was = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = was;
  const veil = veilAlpha(light);
  if (veil <= 0) return;
  ctx.fillStyle = `rgba(${VEIL[0]},${VEIL[1]},${VEIL[2]},${veil.toFixed(3)})`;
  ctx.fillRect(0, 0, width, height);
}
