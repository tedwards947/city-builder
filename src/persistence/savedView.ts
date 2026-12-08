// The camera view a city was saved with (owner, 2026-12-07): a loaded city, autosaves included,
// opens where the player left it. Stored in the save's meta as `view` (SaveFormat.ts); a save
// without it opens at the centre of the map, as before.
//
// SaveManager writes it on every save (slot, autosave, file) from its `viewSource`, and keeps
// what a load read for the caller (savedViewOf). main.ts applies it in startGame, for the
// player's own cities only: never the title's showcase, the tutorial city or a new city.
//
// Leaving the page (a refresh, a closed tab, a phone app switch) also saves the autosave, but that
// save is asynchronous (IndexedDB) and does not land before the page is gone. So the view on
// leaving is ALSO written synchronously to localStorage (writeLeaveView), tagged with the savedAt
// of the autosave the city on screen matches; at startup it is used only if the autosave loaded is
// still that very save (leaveViewFor). A different city, or a newer autosave, ignores it.

import type { World } from '../sim/World';
import { TILE_SIZE } from '../render/Projection';

/** Where the camera looked: the tile at the middle of the view (fractional), and the zoom. */
export interface SavedView { x: number; y: number; zoom: number }

/** The slice of the Camera this needs. */
export interface ViewCamera {
  x: number; y: number; zoom: number;
  viewportW: number; viewportH: number;
  readonly minZoom: number; readonly maxZoom: number;
}

/** The view `camera` shows now. */
export function viewOfCamera(camera: ViewCamera): SavedView {
  const round = (v: number): number => Math.round(v * 100) / 100;
  return {
    x: round((camera.x + camera.viewportW / (2 * camera.zoom)) / TILE_SIZE),
    y: round((camera.y + camera.viewportH / (2 * camera.zoom)) / TILE_SIZE),
    zoom: round(camera.zoom),
  };
}

/** `raw` as a view, or null if it is missing or not one (an old save, or a damaged field). */
export function readView(raw: unknown): SavedView | null {
  const v = raw as Partial<SavedView> | null | undefined;
  if (!v || typeof v !== 'object') return null;
  if (![v.x, v.y, v.zoom].every(n => typeof n === 'number' && Number.isFinite(n))) return null;
  if (v.zoom! <= 0) return null;
  return { x: v.x!, y: v.y!, zoom: v.zoom! };
}

/** Put `camera` on `view`, the centre kept on a `width` × `height` map and the zoom within the camera's limits. */
export function applyView(camera: ViewCamera, view: SavedView, width: number, height: number): void {
  const zoom = Math.max(camera.minZoom, Math.min(camera.maxZoom, view.zoom));
  const x = Math.max(0, Math.min(width, view.x)), y = Math.max(0, Math.min(height, view.y));
  camera.zoom = zoom;
  camera.x = x * TILE_SIZE - camera.viewportW / (2 * zoom);
  camera.y = y * TILE_SIZE - camera.viewportH / (2 * zoom);
}

/** Where the view on leaving is kept (localStorage). */
export const LEAVE_VIEW_KEY = 'city-builder:leaveView';

/** Keep `view` as the view on leaving the autosave saved at `savedAt`. Never throws (no storage, or full). */
export function writeLeaveView(storage: Storage | null, view: SavedView, savedAt: number): void {
  try { storage?.setItem(LEAVE_VIEW_KEY, JSON.stringify({ view, savedAt })); } catch { /* the autosave's own view stands */ }
}

/** The view kept on leaving, if it was kept for the autosave saved at `savedAt`; null otherwise. */
export function leaveViewFor(storage: Storage | null, savedAt: number): SavedView | null {
  try {
    const raw = JSON.parse(storage?.getItem(LEAVE_VIEW_KEY) ?? 'null') as { view?: unknown; savedAt?: unknown } | null;
    return raw && raw.savedAt === savedAt ? readView(raw.view) : null;
  } catch {
    return null;
  }
}

const loaded = new WeakMap<World, SavedView>();

/** Remember the view a load read for `world` (nothing for none). */
export function rememberView(world: World, raw: unknown): void {
  const view = readView(raw);
  if (view) loaded.set(world, view); else loaded.delete(world);
}

/** The view `world` was saved with, if it came from a save that has one. */
export function savedViewOf(world: World): SavedView | null {
  return loaded.get(world) ?? null;
}
