// Made by art/clay-set/games/build-village.mjs: where the pictures (public/sprites/clay/village) and moving parts go. Never edit by hand.
/** The pictures' plot in their pixels, as ClaySpriteMeta. */
export const VILLAGE_META = { w: 860, h: 612, left: 26, right: 833, bottom: 605 } as const;
/** On screen, in tiles from the plot's top-left: the walk down the middle, the paths across, the fountain, the Games' fire bowl and the flags. */
export const VILLAGE_PLACE = {
  walk: { x0: 3.70588, x1: 4.29412, y0: 0.47059, y1: 4.23529 },
  paths: [1.61765, 3.02941],
  fountain: { x: 4, y: 4.94118, r: 0.29412, bowl: 4.80118 },
  /** The rim of the Games' fire bowl. */
  fire: { x: 4, y: 4.57718, r: 0.19412 },
  /** The Games' flags: their poles, and the height of a pole's top. */
  flags: { x: [0.52941, 0.91176, 1.29412, 1.67647, 2.05882, 5.94118, 6.32353, 6.70588, 7.08824, 7.47059], y: 4.46353 },
} as const;
