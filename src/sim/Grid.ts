// Coordinate math and chunk dirty tracking.
// Tiles are addressed in tile-space (tx, ty). Only the renderer converts to screen pixels.
// Chunks are 16×16 groups of tiles used for dirty tracking.

export const CHUNK_SIZE = 16;

export class Grid {
  readonly width: number;
  readonly height: number;
  readonly chunkCols: number;
  readonly chunkRows: number;
  readonly dirtyChunks: Set<number>;
  /**
   * Goes up every time a tile is marked dirty: it means "something needs redrawing". DO NOT KEY A CACHE ON IT.
   * Growth, abandonment and the districts mark tiles on nearly every tick of a big city (100 of 120 ticks on a 235k
   * city), so a cache keyed on it is worked out again almost every tick. Use World.layoutKey for what depends on
   * where roads, zones, buildings, track, freeways and water are, World.growthKey() for what also reads growth.
   * (Older code still keys on it; that is being moved over, not a pattern to copy.)
   */
  edits = 0;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.chunkCols = Math.ceil(width / CHUNK_SIZE);
    this.chunkRows = Math.ceil(height / CHUNK_SIZE);
    this.dirtyChunks = new Set();
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  idx(tx: number, ty: number): number {
    return ty * this.width + tx;
  }

  chunkIdOf(tx: number, ty: number): number {
    const cx = (tx / CHUNK_SIZE) | 0;
    const cy = (ty / CHUNK_SIZE) | 0;
    return cy * this.chunkCols + cx;
  }

  markDirty(tx: number, ty: number): void {
    this.dirtyChunks.add(this.chunkIdOf(tx, ty));
    this.edits++;
  }

  /**
   * Mark the tile and every chunk within `reach` tiles of it. For a change that alters how its NEIGHBOURS are
   * drawn (a freeway piece's foot makes the road beside it a junction): they may be in the next chunk.
   */
  markDirtyNear(tx: number, ty: number, reach = 2): void {
    for (const dy of [-reach, reach]) for (const dx of [-reach, reach]) {
      const x = Math.min(this.width - 1, Math.max(0, tx + dx)), y = Math.min(this.height - 1, Math.max(0, ty + dy));
      this.dirtyChunks.add(this.chunkIdOf(x, y));
    }
    this.markDirty(tx, ty);
  }

  markAllDirty(): void {
    this.edits++;
    for (let i = 0; i < this.chunkCols * this.chunkRows; i++) {
      this.dirtyChunks.add(i);
    }
  }

  clearDirty(): void {
    this.dirtyChunks.clear();
  }
}
