// The pictures of the Herculean Games' buildings (poolArt, arenaArt, villageArt, monumentArt): public/sprites/clay/<dir>/.
// Each is fetched the first time it is asked for, so a city without the building fetches none, and one with it only
// those of the use it shows.

import { artImage } from '../frameReport';
import { plainClaySprite, type ClaySprite } from './ClaySprites';
import type { ClaySpriteMeta } from './claySpriteData';

let arrived = 0;
/** How many of these pictures have loaded: a building measured before may be another shape now (CanvasRenderer _bigRises). */
export const venueArtLoaded = (): number => arrived;

export interface VenueSprites {
  /** Picture `name`, or undefined until it has loaded (asking starts it). */
  get(name: string): ClaySprite | undefined;
  /** The building's own picture for `use`. While that loads: the last one shown, so a change of use never flashes the stand-in. */
  base(use: string): { sprite: ClaySprite; ready: boolean } | null;
}

export function venueSprites(dir: string, meta: ClaySpriteMeta): VenueSprites {
  const had = new Map<string, ClaySprite | null>();
  let last: ClaySprite | null = null;
  const get = (name: string): ClaySprite | undefined => {
    const s = had.get(name);
    if (s !== undefined || typeof Image === 'undefined') return s ?? undefined;
    had.set(name, null);
    const img = artImage();
    img.onload = () => { arrived++; had.set(name, plainClaySprite(`${dir}/${name}`, img, meta)); };
    img.src = `${import.meta.env.BASE_URL}sprites/clay/${dir}/${name}.png`;
    return undefined;
  };
  return {
    get,
    base: (use) => {
      const s = get(use);
      if (s) last = s;
      return last && { sprite: last, ready: s !== undefined };
    },
  };
}
