// Night over the map (render/daylight.ts): a multiply over the finished picture of the ground, roads, water,
// buildings and traffic. Only a multiply: a colour laid over the map as well (there was a blue veil) lifts the blacks and
// reads as fog (owner, 2026-12-31). What must stay readable (pins, badges, previews, guides, the HUD) is drawn after it.

import type { Daylight } from './daylight';

type RGB = [number, number, number];

/** What white becomes on the way from day to night, by how dark it is: golden hour, rose, blue, night. */
const STOPS: [number, RGB][] = [
  [0, [255, 255, 255]],
  [0.25, [255, 217, 158]],
  [0.5, [244, 170, 154]],
  [0.75, [142, 132, 180]],
  [1, [86, 116, 168]],
];

/** The color to multiply the map by. A sunrise runs the same way back. */
export function shadeColor({ dark }: Daylight): RGB {
  const d = Math.min(1, Math.max(0, dark));
  const i = Math.max(1, STOPS.findIndex(([at]) => at >= d));
  const [from, a] = STOPS[i - 1], [to, b] = STOPS[i];
  const f = (d - from) / (to - from);
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as RGB;
}

export function drawNightShade(ctx: CanvasRenderingContext2D, light: Daylight, width: number, height: number): void {
  if (light.dark <= 0) return;
  const [r, g, b] = shadeColor(light);
  const was = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = was;
}
