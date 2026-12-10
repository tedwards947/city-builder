// One palette for the vibe's six meanings, shared by the Vibe view (CanvasRenderer.ts vibeTint) and the Districts
// view and its key (districtMap.ts), so "Affordable" is the same blue in both (PM, 2026-12-10).

type Rgb = readonly [number, number, number];

/** The tint of each end of each axis: [positive, negative] for green, egalitarian (home values), planned. */
export const VIBE_COLORS: readonly (readonly [Rgb, Rgb])[] = [
  [[64, 200, 80], [226, 110, 34]],    // green: Green (green) / Industrial (rust)
  [[70, 120, 245], [215, 70, 180]],   // home values: Affordable (blue) / Upscale (magenta)
  [[50, 210, 215], [235, 210, 60]],   // layout: Planned (cyan) / Organic (yellow)
];
