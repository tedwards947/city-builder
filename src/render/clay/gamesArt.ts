// The Herculean Games' buildings on the map (sim/gamesVenues.ts): what each shows now, and its picture.
//
//                      day to day                            while the Games run
//   aquatics center    a public pool                         swimming races (finals night too), diving (poolArt.ts)
//   arena              its shows, one after another          gymnastics, volleyball (finals night too) (arenaArt.ts)
//   athletes' village  waiting: nobody in, nothing hung up   athletes, flags and the fire (villageArt.ts)
//   neighborhood       homes; nobody about while it stands empty for want of power, water or a road
//   monument           the city's best medal (monumentArt.ts)
//
// The Games' crowds follow the session under way (clay/gamesCrowd.ts), at the venues that session uses: the opening and
// the closing are at the stadium, so the pool and the arena stand ready and empty (the Games open only with both: all
// or nothing, sim/games.ts). A pool or arena with no road has nobody in it.

import { BALANCE } from '../../data/balance';
import { venueOfKinds } from '../../sim/bigEvents';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_GAMES_MONUMENT, BUILDING_VILLAGE, BUILDING_VILLAGE_HOMES } from '../../sim/constants';
import { isGamesKind, monumentMedal, villageLook } from '../../sim/gamesVenues';
import { landmarkOccupancy } from '../../sim/landmarkCapacity';
import type { World } from '../../sim/World';
import { ambientMoves } from '../ambient';
import { drawArena, drawArenaShow } from './arenaArt';
import { heldShow, showAt, SmoothDays } from './arenaShows';
import { keepGamesPin } from './fairPin';
import { drawVenueWalkers, venueCrowd } from './gamesCrowd';
import { drawMonument, type Medal } from './monumentArt';
import { drawPool, type PoolLook } from './poolArt';
import { gameClock } from './stadiumField';
import { drawVillage, type VillageLook } from './villageArt';

export type GamesLook =
  | { at: 'pool'; look: PoolLook }
  | { at: 'arena'; /** The Games' crowd, or null for the arena's own shows. */ crowd: 0 | 1 | 2 | null; open: boolean; /** The Games' sport on its floor. */ sport?: 'gymnastics' | 'volleyball' }
  | { at: 'village'; look: VillageLook }
  | { at: 'monument'; medal: Medal };

/** What the Games' building of `kind` anchored at tile `anchor` shows now; null for any other building. */
export function gamesLook(world: World, kind: number, anchor: number): GamesLook | null {
  if (!isGamesKind(kind)) return null;
  if (kind === BUILDING_GAMES_MONUMENT) return { at: 'monument', medal: monumentMedal(world) ?? 'bronze' };
  if (kind === BUILDING_VILLAGE || kind === BUILDING_VILLAGE_HOMES) {
    const W = world.grid.width, b = world.buildings.find((v) => v.kind === kind && v.ty * W + v.tx === anchor), use = b ? villageLook(world, b) : 'empty';
    if (use === 'homes') return { at: 'village', look: { use: 'home', crowd: b && landmarkOccupancy(world, b) > 0 ? 2 : 0 } };
    return { at: 'village', look: use === 'games' ? { use, crowd: 2 } : { use: 'empty', crowd: 0 } };
  }
  if (kind !== BUILDING_ARENA && kind !== BUILDING_AQUATICS) return null;
  const v = kind === BUILDING_ARENA ? 'arena' : 'aquatics', e = world.bigEvent;
  const on = e?.kind === 'games' && e.phase === 'running';
  const full = on ? venueCrowd(world, v)?.full ?? 0 : 0, crowd = full > 0.6 ? 2 : full > 0.1 ? 1 : 0;
  const open = venueOfKinds(world, [kind]).roads.length > 0;
  // Each session its sport (BALANCE.games.sessions): the arena's gymnastics at athletics, volleyball on its own and on
  // finals night; the pool's swimming, diving on its own.
  const key = on ? BALANCE.games.sessions[e!.session]?.key : undefined;
  if (kind === BUILDING_ARENA) return on ? { at: 'arena', crowd, open, sport: key === 'athletics' ? 'gymnastics' : 'volleyball' } : { at: 'arena', crowd: null, open };
  return { at: 'pool', look: on ? { use: key === 'diving' ? 'dive' : 'race', crowd } : { use: 'public', crowd: open ? 2 : 0 } };
}

let days: SmoothDays | null = null;

/** What a venue has while the Games are on: people at its doors, and its scoreboard. */
function host(ctx: CanvasRenderingContext2D, world: World, v: 'aquatics' | 'arena', L: number, T: number, tile: number, sec: number): void {
  drawVenueWalkers(ctx, world, v, L, T, tile, sec);
  keepGamesPin(world, v, L + (v === 'arena' ? 2 : 2.5) * tile, T - (v === 'arena' ? 0.75 : 0.15) * tile, tile);   // the arena's awning rises over its plot
}

/**
 * Draws the Games' building of `kind` anchored at tile `anchor`, its plot's top-left at (L, T), `tile` px a tile. False
 * (nothing drawn) for any other building, or while its art loads, so the stand-in shows. `speed`: the game's (0 paused).
 */
export function drawGamesBuilding(ctx: CanvasRenderingContext2D, world: World, kind: number, anchor: number, L: number, T: number, tile: number, now: number, speed: number): boolean {
  const g = gamesLook(world, kind, anchor);
  if (!g) return false;
  if (g.at === 'monument') return drawMonument(ctx, g.medal, L, T, tile);
  const sec = gameClock(now, speed), moving = speed > 0;
  if (g.at === 'village') return drawVillage(ctx, g.look, L, T, tile, sec, moving);
  if (g.at === 'pool') {
    if (!drawPool(ctx, g.look, L, T, tile, sec, moving)) return false;
    if (g.look.use !== 'public') host(ctx, world, 'aquatics', L, T, tile, sec);
    return true;
  }
  if (g.crowd !== null) {
    if (!drawArena(ctx, { use: g.sport ?? 'volleyball', crowd: g.crowd }, L, T, tile, sec, moving)) return false;
    host(ctx, world, 'arena', L, T, tile, sec);
    return true;
  }
  if (!g.open) return drawArena(ctx, { use: 'quiet', crowd: 0 }, L, T, tile, sec, moving);
  const show = showAt((days ??= new SmoothDays(BALANCE.ticksPerDay)).at(world.tick, now, speed), anchor);
  return drawArenaShow(ctx, ambientMoves() ? show : heldShow(show), L, T, tile, sec, moving);
}
