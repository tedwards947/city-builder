// Made by art/clay-set/fair/build.mjs: where the fairground's pictures (public/sprites/clay/fair) go. Never edit by hand.
/** The full pictures' plot in their pixels, as ClaySpriteMeta. */
export const FAIR_META = { w: 658, h: 590, left: 26, right: 631, bottom: 583 } as const;
/** The wheel, in tiles from the plot's top-left on screen: its centre and radius; its front legs' box; and a cabin's box, from the point it hangs by. */
export const FAIR_WHEEL = {
  x: 4.94118, y: 0.67412, r: 0.61765,
  front: { x: 4.56436, y: 0.56266, w: 0.75248, h: 1.02839 },
  cabin: { x: -0.17647, y: -0.11754, w: 0.35644, h: 0.36103, px: 36, py: 33, n: 5 },
} as const;
