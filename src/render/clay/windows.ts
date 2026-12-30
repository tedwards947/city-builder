import { WINDOW_DATA } from './windowData';

/** A rectangle in sprite pixels: x, y, w, h. */
export type PaneRect = [number, number, number, number];
const NONE: PaneRect[][] = [];
const read = new Map<string, PaneRect[][]>();

/** The window panes of a building sprite, each a few rectangles, for lit windows at night; empty when it has none.
 *  Made by art/clay-set/windows.mjs. */
export function windowPanes(id: string): PaneRect[][] {
  let panes = read.get(id);
  if (panes) return panes;
  const data = WINDOW_DATA[id];
  if (!data) return NONE;
  panes = [];
  const s = atob(data);
  for (let i = 0; i < s.length; i += 4) {
    const v = (s.charCodeAt(i) | (s.charCodeAt(i + 1) << 8) | (s.charCodeAt(i + 2) << 16) | (s.charCodeAt(i + 3) << 24)) >>> 0;
    const rect: PaneRect = [v >>> 22, (v >>> 12) & 1023, ((v >>> 7) & 31) + 1, ((v >>> 1) & 63) + 1];
    if (v & 1) panes[panes.length - 1].push(rect); else panes.push([rect]);
  }
  read.set(id, panes);
  return panes;
}
