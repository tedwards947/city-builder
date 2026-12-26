// Made by art/clay-set/games/build-pool.mjs: where the pictures (public/sprites/clay/pool) and moving parts go. Never edit by hand.
/** The pictures' plot in their pixels, as ClaySpriteMeta. */
export const POOL_META = { w: 557, h: 412, left: 26, right: 530, bottom: 405 } as const;
/** On screen, in tiles from the plot's top-left: the water of the lanes and of the diving pool, and the tips of the diving boards, low to high. */
export const POOL_PLACE = {
  race: { x0: 0.58824, x1: 3.52941, y0: 1.47059, y1: 2.55294 },
  dive: { x0: 3.67647, x1: 4.41176, y0: 1.47059, y1: 2.47059 },
  boards: [{ x: 4.21176, y: 1.62071 }, { x: 4.21176, y: 1.49271 }, { x: 4.21176, y: 1.36471 }],
  /** The water under the boards. */
  foot: 1.76471,
} as const;
