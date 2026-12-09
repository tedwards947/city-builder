// The Landmarks picker's list (ui/LandmarkPanel.ts) and the landmark tools.

import './pcOffBaseline';
import { describe, it, expect } from 'vitest';
import { landmarkKinds, landmarkRow, landmarkTool, landmarkToolKind } from '../sim/landmarks';
import { landmarkEntries, landmarkLines, landmarksShown } from '../ui/LandmarkPanel';
import { buildingKindForTool, toolPrice } from '../ui/Toolbar';
import { buildingKindForPlacing } from '../input/InputController';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';

const byId = (id: string): number => landmarkKinds().find((k) => landmarkRow(k)!.id === id)!;

describe('landmark tools', () => {
  it('each landmark has a tool that places it and shows its price, without being on the toolbar', () => {
    for (const kind of landmarkKinds()) {
      const tool = landmarkTool(kind);
      expect(landmarkToolKind(tool)).toBe(kind);
      expect(buildingKindForTool(tool)).toBe(kind);
      expect(buildingKindForPlacing(tool)).toBe(kind);
      expect(toolPrice(tool).cost).toBe('$' + BALANCE.buildings[kind].cost.toLocaleString('en-US'));
    }
    expect(landmarkToolKind('landmark5')).toBeUndefined();   // not a landmark kind
    expect(landmarkToolKind('road')).toBeUndefined();
    expect(buildingKindForTool('road')).toBeUndefined();
  });
});

describe('the Landmarks picker', () => {
  it('lists all 21 by rung, and says what the city may do with each', () => {
    const w = landWorld(48);
    w.budget.money = 1e9;
    w.budget.politicalCapital = 1000;
    expect(landmarksShown(w)).toBe(false);
    let entries = landmarkEntries(w);
    expect(entries.length).toBe(21);
    expect(entries.every((e) => e.state === 'locked')).toBe(true);
    expect(entries.slice(0, 5).every((e) => e.rung === 'bigCity')).toBe(true);
    expect(entries[20].rung).toBe('worldCity');

    w.politics.peakPopulation = 120_000;                 // a Metropolis
    expect(landmarksShown(w)).toBe(true);
    entries = landmarkEntries(w);
    const state = (id: string) => entries.find((e) => e.id === id)!.state;
    expect(state('gardenTower')).toBe('available');
    expect(state('megaMall')).toBe('soon');              // its rung is reached, but it is a stub
    expect(state('shipyard')).toBe('locked');            // Megacity

    expect(new PlaceBuildingCommand(10, 10, byId('officeTower')).execute(w)).toBe(true);   // no needs
    expect(landmarkEntries(w).find((e) => e.id === 'officeTower')!.state).toBe('built');
  });

  it("a row's lines say what it holds and what it needs", () => {
    const w = landWorld(32);
    const entries = landmarkEntries(w);
    expect(landmarkLines(entries.find((e) => e.id === 'marketHall')!)).toEqual(['Shops and offices · 5,000 shoppers · 1,500 visitors']);
    expect(landmarkLines(entries.find((e) => e.id === 'logisticsHub')!)).toEqual(['Industry · 2,500 jobs', 'must be near an open freeway point']);
    expect(landmarkLines(entries.find((e) => e.id === 'shipyard')!)[1]).toBe('must be next to water · needs a seaport in the city');
  });
});
