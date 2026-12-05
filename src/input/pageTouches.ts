// Touches down on the page but not on the map (a finger on ✓, ✗, a pane, the toolbar). A finger on the map while one is
// down is half of a two-finger gesture (InputController.outsideTouches). Because a lost "up" would leave an entry
// behind and make every later map touch look like half a pinch, the set is also cleared whenever it cannot be true:
// the window loses focus or the page is hidden, or a touch lands on the map that is the browser's primary
// touch (the first finger of a gesture, so no other is down).

export class PageTouches {
  private readonly ids = new Set<number>();

  get size(): number { return this.ids.size; }
  add(id: number): void { this.ids.add(id); }
  remove(id: number): void { this.ids.delete(id); }
  clear(): void { this.ids.clear(); }

  /** A touch went down on the map: if it is the primary one, no other finger is down, so anything still listed is stale. */
  mapDown(isPrimary: boolean): void { if (isPrimary) this.ids.clear(); }
}
