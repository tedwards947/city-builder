// The Landmarks picker's list (ui/LandmarkPanel.ts) and the landmark tools.

import './pcOffBaseline';
import { describe, it, expect } from 'vitest';
import { landmarkKinds, landmarkRow, landmarkTool, landmarkToolKind, landmarkReleased } from '../sim/landmarks';
import { landmarkArtUrl } from '../render/clay/landmarkArt';
import { landmarkEntries, landmarkLines, landmarksShown, landmarkWorth, landmarkPcText, landmarkStartRung, landmarkHolds, landmarkNextRung } from '../ui/LandmarkPanel';
import { hasReachedRung, nextRung } from '../sim/growthLadder';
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
    expect(landmarksShown(w, true)).toBe(false);
    let entries = landmarkEntries(w, true);
    expect(entries.length).toBe(21);
    expect(entries.every((e) => e.state === 'locked')).toBe(true);
    expect(entries.slice(0, 5).every((e) => e.rung === 'bigCity')).toBe(true);
    expect(entries[20].rung).toBe('worldCity');

    w.politics.peakPopulation = 120_000;                 // a Metropolis
    expect(landmarksShown(w, true)).toBe(true);
    entries = landmarkEntries(w, true);
    const state = (id: string) => entries.find((e) => e.id === id)!.state;
    expect(state('gardenTower')).toBe('available');
    expect(state('megaMall')).toBe('available');         // its rung is reached
    const mall = (BALANCE.landmarks.kinds as Record<number, { ready: boolean }>)[byId('megaMall')];
    mall.ready = false;                                  // a stub: listed, not yet to be had
    try { expect(landmarkEntries(w, true).find((e) => e.id === 'megaMall')!.state).toBe('soon'); } finally { mall.ready = true; }
    expect(state('shipyard')).toBe('locked');            // Megacity

    expect(new PlaceBuildingCommand(10, 10, byId('officeTower')).execute(w)).toBe(true);   // no needs
    expect(landmarkEntries(w, true).find((e) => e.id === 'officeTower')!.state).toBe('built');
  });

  it("a player's picker (no ?debug) lists only the released ones: those with art (Big City's five, Metropolis's five)", () => {
    const w = landWorld(48);
    expect(landmarksShown(w, false)).toBe(false);
    const ids = landmarkEntries(w, false).map((e) => e.id);
    expect(ids).toEqual(['gardenTower', 'marketHall', 'officeTower', 'brewery', 'logisticsHub', 'riversideLofts', 'megaMall', 'grandHotel', 'researchPark', 'filmStudio']);
    for (const k of landmarkKinds()) expect(landmarkReleased(k)).toBe(ids.includes(landmarkRow(k)!.id));
    for (const k of landmarkKinds().filter(landmarkReleased)) expect(landmarkArtUrl(k)).not.toBeNull();
    w.politics.peakPopulation = 120_000;                 // a Metropolis: the released ten
    expect(landmarksShown(w, false)).toBe(true);
    expect(landmarkEntries(w, false).map((e) => e.state)).toEqual(Array(10).fill('available'));
  });

  it('the bar to the next rung shows only while a listed landmark is still locked', () => {
    const w = landWorld(48);
    const bar = (all: boolean) => landmarkNextRung(landmarkEntries(w, all), nextRung(w))?.id;
    w.politics.peakPopulation = 60_000;
    expect(bar(false)).toBe('metropolis');               // Metropolis's five to come
    w.politics.peakPopulation = 120_000;
    expect(bar(false)).toBeUndefined();                  // all ten unlocked: no promise of more
    expect(bar(true)).toBe('megacity');                  // ?debug lists all 21
    w.politics.peakPopulation = 300_000;
    expect(bar(false)).toBeUndefined();
    w.politics.peakPopulation = 600_000;
    expect(bar(true)).toBeUndefined();
  });

  it("a row's lines say what it holds and what it needs", () => {
    const w = landWorld(32);
    const entries = landmarkEntries(w, true);
    // What it holds; for a job or shop landmark, what it stands for in play (landmarkWorth); then what it needs.
    const market = entries.find((e) => e.id === 'marketHall')!, hub = entries.find((e) => e.id === 'logisticsHub')!;
    expect(landmarkLines(market)).toEqual(['Shops and offices · 5,000 shoppers · 1,500 visitors', landmarkWorth(market)]);
    expect(landmarkLines(hub)).toEqual(['Industry · 2,500 jobs', landmarkWorth(hub), 'Needs freeway access']);
    expect(landmarkLines(entries.find((e) => e.id === 'shipyard')!).at(-1)).toBe('must be next to water · needs a seaport in the city');
  });

  it('opens on the highest reached rung with one to build, and writes political capital out in words', () => {
    const w = landWorld(48);
    const reached = (r: string) => hasReachedRung(w, r);
    expect(landmarkStartRung(landmarkEntries(w, true), reached)).toBe('bigCity');        // nothing reached: the first tab
    w.politics.peakPopulation = 120_000;                                            // a Metropolis
    expect(landmarkStartRung(landmarkEntries(w, true), reached)).toBe('metropolis');
    const office = byId('officeTower');
    expect(landmarkPcText(office)).toBe(`${BALANCE.landmarks.kinds[office].pcCost} political capital`);
    expect(landmarkPcText(office)).not.toContain('◆');
    expect(landmarkHolds(landmarkEntries(w, true).find((e) => e.id === 'marketHall')!)).toBe('5,000 shoppers · 1,500 visitors');
  });
});

