// The one message about districts: the city's first named district has formed (PM 2026-12-24). Later ones come
// quietly. Nothing is saved for it. A city that has a district when this first sees it (a loaded one) never gets
// it, nor one whose first set was drawn by the first daily pass after loading (a save from before districts).

import { BALANCE } from '../data/balance';
import { districts, districtsEnabled, type District } from '../sim/districts';
import type { World } from '../sim/World';

const watched = new WeakMap<World, { from: number; last: number; done: boolean }>();

/** Call it every frame: it looks once a game day. The city's first named district, once, on the day it has its name; else null. */
export function firstDistrictFormed(world: World): District | null {
  if (!districtsEnabled()) return null;
  const day = Math.floor(world.tick / BALANCE.ticksPerDay), w = watched.get(world);
  if (!w) { watched.set(world, { from: day, last: day, done: world.districts.length > 0 }); return null; }
  if (w.done || w.last === day) return null;
  w.last = day;
  if (world.districts.length === 0) return null;
  if (world.districts[0].day <= w.from + 1) { w.done = true; return null; }   // drawn by the first pass: an older save's set
  const d = districts(world).find((x) => x.nameIndex >= 0) ?? null;
  if (d) w.done = true;
  return d;
}
