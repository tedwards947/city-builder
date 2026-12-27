// Made by art/clay-set/games/build-arena.mjs: where the pictures (public/sprites/clay/arena) and moving parts go. Never edit by hand.
/** The pictures' plot in their pixels, as ClaySpriteMeta. */
export const ARENA_META = { w: 456, h: 480, left: 26, right: 429, bottom: 473 } as const;
/** On screen, in tiles from the plot's top-left. `eye`: the awning's round opening, all that shows of the floor. `court` and `stage`: their floors. */
export const ARENA_PLACE = {
  eye: { x: 2, y: 1.07953, r: 1.14706 },
  court: { x0: 1.32353, x1: 2.67647, y0: 1.28282, y1: 2.01812 },
  stage: { x0: 1.44118, x1: 2.55882, y0: 0.96812, y1: 1.35047 },
  /** The balcony in the play's set: where its player stands. */
  balcony: { x: 1.70588, y: 1.06706 },
  screen: { x: 1.64706, y: 0.71059, w: 0.70588, h: 0.224 },
  rig: { x0: 1.50588, x1: 2.49412, y: 0.96494 },
} as const;
