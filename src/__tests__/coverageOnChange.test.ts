// Service coverage and the park lookup keep their answers in the game until a road or building changes
// (World.layoutVersion with World.indexOnChange), not every time a tile is marked dirty: the same answers as a
// world that works them out afresh.

import './pcOffBaseline';
import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { BUILDING_PARK, BUILDING_POLICE, ZONE_R } from '../sim/constants';
import { coveredBy } from '../sim/serviceValue';
import { leisureGrowthMult } from '../sim/leisureTraffic';
import { BALANCE } from '../data/balance';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { landWorld, home } from './pcTestWorld';

function town(game: boolean): { w: World; h: CommandHistory } {
  const w = landWorld(48);
  w.budget.money = 1e9;
  w.indexOnChange = game;
  for (let x = 4; x <= 30; x++) w.setRoad(x, 10, 1);
  for (let x = 5; x <= 29; x += 2) home(w, x, 11, 2);
  return { w, h: new CommandHistory(w) };
}

/** What both lookups say, for comparing two worlds. */
function answers(w: World): string {
  const parks = [...coveredBy(w, BUILDING_PARK).entries()].sort((a, b) => a[0] - b[0]);
  const police = [...coveredBy(w, BUILDING_POLICE).keys()].sort((a, b) => a - b);
  const need: number[] = [];
  for (let x = 5; x <= 29; x += 2) need.push(leisureGrowthMult(w, w.grid.idx(x, 11), BALANCE.leisure.need.fromLevel));
  return JSON.stringify({ parks, police, need });
}

describe('coverage kept until a road or building changes', () => {
  it('gives the same answers as a world that works them out afresh, through builds, bulldozes and undos', () => {
    const game = town(true), plain = town(false);
    const both = (step: (t: { w: World; h: CommandHistory }) => void) => {
      step(game); step(plain);
      game.w.tick++; plain.w.tick++;
      expect(answers(game.w)).toBe(answers(plain.w));
      // Tiles marked dirty (lots growing) between askings change nothing, and must not make it stale.
      for (let k = 0; k < 5; k++) { game.w.grid.markDirty(k, k); plain.w.grid.markDirty(k, k); }
      expect(answers(game.w)).toBe(answers(plain.w));
    };
    both(() => {});
    const before = answers(game.w);
    both((t) => { expect(t.h.run(new PlaceBuildingCommand(8, 9, BUILDING_PARK))).toBe(true); });
    expect(answers(game.w)).not.toBe(before);            // the park covers homes now
    both((t) => { expect(t.h.run(new PlaceBuildingCommand(20, 9, BUILDING_POLICE))).toBe(true); });
    both((t) => { for (let y = 11; y <= 16; y++) t.h.run(new BuildRoadCommand(31, y)); });   // more road: coverage reaches further
    both((t) => { expect(t.h.run(new BulldozeCommand(15, 10))).toBe(true); });               // the road cut: coverage stops there
    const cut = answers(game.w);
    both((t) => { t.h.undo(); });
    expect(answers(game.w)).not.toBe(cut);
    both((t) => { expect(t.h.run(new BulldozeCommand(8, 9))).toBe(true); });                 // the park gone
    both((t) => { t.h.undo(); });
    both((t) => { t.w.setZone(40, 40, ZONE_R); });
  });

  it('within one tick, a home marked dirty as it grows does not hide a park built in the same tick', () => {
    const { w, h } = town(true);
    const i = w.grid.idx(9, 11);
    const need = BALANCE.leisure.need;
    expect(leisureGrowthMult(w, i, need.fromLevel)).toBe(need.growthMult);
    w.grid.markDirty(9, 11);
    expect(leisureGrowthMult(w, i, need.fromLevel)).toBe(need.growthMult);
    h.run(new PlaceBuildingCommand(8, 9, BUILDING_PARK));
    expect(leisureGrowthMult(w, i, need.fromLevel)).toBe(1);
  });
});
