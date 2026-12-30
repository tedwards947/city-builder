// Made by art/clay-set/drivein/build.mjs: where the drive-in's pictures (public/sprites/clay/drivein) go. Never edit by hand.
/** The pictures' plot in their pixels, as ClaySpriteMeta. */
export const DRIVE_IN_META = { w: 355, h: 336, left: 26, right: 328, bottom: 329 } as const;
/** The cruise's atlas: cells of `px` pixels, `cell` tiles wide. A row for each look, a column for each heading clockwise from east; the lowrider level; its nose up in `lifts` steps heading east, then west. */
export const CRUISE_CARS = { px: 80, cell: 0.625, heads: 16, looks: 13, lifts: 8 } as const;
