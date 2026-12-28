import './pcOffBaseline';
import { describe, it, expect } from 'vitest';
import { hoverPcPreview, pcActionForTool, pcLabel, roadLostNote, strokeRoadLostPreview } from '../ui/pcPreview';
import { milestoneText } from '../ui/MilestoneBanner';
import { landWorld, home, homes, residents, displacementCost, TEST_NUISANCE, withoutActionCap } from './pcTestWorld';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { ROAD_STREET, BUILDING_PARK, ZONE_C, ZONE_I } from '../sim/constants';
import type { ServiceValueConfig } from '../sim/serviceValue';

// These tests check the PC formulas' own prices: the one-action limit is tested in pcActionCap.test.ts.
withoutActionCap();

// 1 PC per resident for a park; a second park is worth half; closing costs twice what is lost.
const SERVICE_ON: ServiceValueConfig = { perResident: { 8: 1 }, repeatFactor: 0.5, closureMultiplier: 2 };

/** A street along y = 10 with homes on its south side. */
function streetWorld(homesAt: number[]) {
  const w = landWorld();
  for (let tx = 2; tx <= 28; tx++) w.setRoad(tx, 10, ROAD_STREET);
  for (const tx of homesAt) home(w, tx, 11);
  return w;
}


describe('a farmstead preview', () => {
  it('says what it would farm, warns (still allowed) with no street within reach, and clears with one', () => {
    const w = landWorld(64);
    const bare = hoverPcPreview(w, 'farmstead', { tx: 16, ty: 16 });
    expect(bare).not.toBeNull();
    expect(bare!.note).toMatch(/^\+[\d,]+ field tiles/);
    expect(bare!.note).toContain('No street within reach');
    expect(bare!.warning).toBe(true);
    expect(bare!.ok).toBe(true);
    for (let x = 4; x <= 40; x++) w.setRoad(x, 19, ROAD_STREET);
    const ok = hoverPcPreview(w, 'farmstead', { tx: 16, ty: 16 });
    expect(ok!.note).toMatch(/^\+[\d,]+ field tiles$/);
    expect(ok!.warning).toBe(false);
  });
});

describe('political capital preview at the pointer', () => {
  it('is nothing for tools and places where PC does not come into it', () => {
    const w = landWorld();
    expect(hoverPcPreview(w, 'none', { tx: 5, ty: 5 })).toBeNull();
    expect(hoverPcPreview(w, 'inspect', { tx: 5, ty: 5 })).toBeNull();
    expect(hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 5 })).toBeNull();       // empty land
    // A park away from any road costs no PC either, but it does get the no-road warning.
    const park = hoverPcPreview(w, 'park', { tx: 5, ty: 5 }, TEST_NUISANCE)!;
    expect([park.label, park.rings.length, park.tints.length, park.warning]).toEqual(['', 0, 0, true]);
    // With the shipped numbers (all 0) a power plant adds no PC text either, only the same warning: it supplies nothing off a road.
    const plant = hoverPcPreview(w, 'power', { tx: 5, ty: 5 })!;
    expect([plant.label, plant.warning, plant.ok, plant.note]).toEqual(['', true, true, 'Needs a street or avenue beside it, or it supplies nothing']);
  });

  it('says when bulldozing a road would take homes\' last road, and marks those homes', () => {
    // One street tile with a home on each side and no other road: both lose it.
    const w = landWorld();
    w.setRoad(5, 5, ROAD_STREET);
    home(w, 5, 4); home(w, 5, 6);
    const p = hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 5 })!;
    expect(p.note).toBe(`${(2 * residents()).toLocaleString('en-US')} residents would lose their last road`);
    expect(p.tints).toEqual([{ tx: 5, ty: 4, strength: 1 }, { tx: 5, ty: 6, strength: 1 }]);
    // Refused for lack of PC: the same reason, not only "not enough political capital".
    w.budget.politicalCapital = 0;
    const refused = hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 5 })!;
    expect([refused.ok, refused.note]).toEqual([false, p.note]);
    // The toast gives the whole reason; one resident reads in the singular.
    const one = { cost: 5, reward: 0, affordable: false, shortfall: 0, displacedPopulation: 1, parts: [], roadLost: [{ tx: 5, ty: 4, residents: 1 }] };
    expect([roadLostNote(one), roadLostNote(one, true)]).toEqual(['1 resident would lose their last road', 'Not enough political capital: 1 resident would lose their last road.']);
    expect(roadLostNote({ ...one, displacedPopulation: 1240 }, true)).toBe('Not enough political capital: 1,240 residents would lose their last road.');
    // A bulldozer stroke that has already taken the road (touch: waiting for ✓ or ✗): the same tag from the stroke's tally.
    const tag = strokeRoadLostPreview({ tiles: [{ tx: 5, ty: 4 }, { tx: 5, ty: 6 }], residents: 40, pc: 126, at: { tx: 5, ty: 5 } });
    expect([tag.label, tag.note, tag.ok, tag.tints.length, tag.at]).toEqual(['◆ 126', '40 residents would lose their last road', true, 2, { tx: 5, ty: 5 }]);
    // A stroke that also cleared a ruin shows what it earned, as the hover label does.
    expect(strokeRoadLostPreview({ tiles: [{ tx: 5, ty: 4 }], residents: 20, pc: 126, reward: 9, at: { tx: 5, ty: 5 } }).label).toBe('◆ 126 +◆ 9');
    // The home under the bulldozer itself is a plain displacement: no road is lost.
    expect(hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 4 })!.note).not.toBe(p.note);
    // A home with another road beside it keeps one: nothing to say.
    const kept = streetWorld([6]);
    kept.setRoad(6, 12, ROAD_STREET);
    expect(hoverPcPreview(kept, 'bulldoze', { tx: 6, ty: 10 })).toBeNull();
  });

  it('shows the cost of displacing a home under the bulldozer', () => {
    const w = landWorld();
    home(w, 5, 5);
    const p = hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 5 })!;
    expect(p.rings).toEqual([]);
    expect(p.tints).toEqual([]);
    expect(p.label).toBe('◆ ' + displacementCost());
    expect(p.ok).toBe(true);
  });

  it('gives an unpopular building its rings, and reads 0 on empty land', () => {
    const w = landWorld();
    const p = hoverPcPreview(w, 'power', { tx: 16, ty: 16 }, TEST_NUISANCE)!;
    expect(p.rings.map(r => r.within)).toEqual([2, 4, 6]);
    expect(p.tints).toEqual([]);
    expect(p.label).toBe('◆ 0');
    expect(p.ok).toBe(true);
  });

  it('tints the homes that object, stronger the nearer they are', () => {
    const w = landWorld();
    home(w, 17, 16);   // 1 away: full weight
    home(w, 16, 21);   // 5 away: outer band
    home(w, 16, 26);   // 10 away: out of range
    const p = hoverPcPreview(w, 'power', { tx: 16, ty: 16 }, TEST_NUISANCE)!;
    const at = (tx: number, ty: number) => p.tints.find(t => t.tx === tx && t.ty === ty)?.strength;
    expect(at(17, 16)).toBe(1);
    expect(at(16, 21)).toBe(0.25);
    expect(at(16, 26)).toBeUndefined();
    expect(p.label.startsWith('◆ ')).toBe(true);
    expect(p.label).not.toBe('◆ 0');
  });

  it('is not ok when the city cannot cover it', () => {
    const w = landWorld();
    homes(w, 14, 14, 15, 18);
    w.budget.politicalCapital = 1;
    expect(hoverPcPreview(w, 'power', { tx: 16, ty: 16 }, TEST_NUISANCE)!.ok).toBe(false);
    expect(hoverPcPreview(w, 'zoneI', { tx: 16, ty: 16 }, TEST_NUISANCE)!.ok).toBe(false);
  });

  it('shows a ribbon-cutting reward for a service that homes gain', () => {
    const w = streetWorld([4, 5, 6]);
    const p = hoverPcPreview(w, 'park', { tx: 5, ty: 9 }, TEST_NUISANCE, SERVICE_ON)!;
    expect(p.label.startsWith('+◆ ')).toBe(true);
    expect(p.rings).toEqual([]);          // a park upsets nobody
    expect(p.tints).toEqual([]);
    expect(p.note).toBe('ribbon cutting');
    expect(p.ok).toBe(true);
    // Shipped numbers: no reward, so nothing shows.
    expect(hoverPcPreview(w, 'park', { tx: 5, ty: 9 })).toBeNull();
  });

  it('shows what closing a service costs, and says when it takes the last PC', () => {
    const w = streetWorld([4, 5, 6]);
    new CommandHistory(w).run(new PlaceBuildingCommand(5, 9, BUILDING_PARK));
    const p = hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 9 }, TEST_NUISANCE, SERVICE_ON)!;
    expect(p.label.startsWith('◆ ')).toBe(true);
    expect(p.note).toBe('for closing it');
    expect(p.ok).toBe(true);
    w.budget.politicalCapital = 1;
    const last = hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 9 }, TEST_NUISANCE, SERVICE_ON)!;
    expect(last.ok).toBe(true);           // a closure is never refused
    expect(last.label).toBe('◆ 60');     // charged in full: the rest becomes debt
    expect(last.note).toBe('leaves you ◆ 59 in political debt');
    // Already in debt: the note counts what the city will owe in all.
    w.budget.politicalCapital = -20;
    const deeper = hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 9 }, TEST_NUISANCE, SERVICE_ON)!;
    expect(deeper.ok).toBe(true);
    expect(deeper.label).toBe('◆ 60');
    expect(deeper.note).toBe('leaves you ◆ 80 in political debt');
  });

  it('keeps industrial zoning quiet: tint only, the price only when short', () => {
    const w = landWorld();
    home(w, 17, 16);
    const p = hoverPcPreview(w, 'zoneI', { tx: 16, ty: 16 }, TEST_NUISANCE)!;
    expect(p.rings).toEqual([]);
    expect(p.tints).toHaveLength(1);
    expect(p.label).toBe('');
    expect(p.note).toBeUndefined();
    w.budget.politicalCapital = 0.5;
    const short = hoverPcPreview(w, 'zoneI', { tx: 16, ty: 16 }, TEST_NUISANCE)!;
    expect(short.ok).toBe(false);
    expect(short.label).not.toBe('');
    expect(short.note).toBe('not enough political capital');
    // Empty land, nobody near: nothing at all.
    expect(hoverPcPreview(w, 'zoneI', { tx: 2, ty: 2 }, TEST_NUISANCE)).toBeNull();
  });

  it('words a milestone', () => {
    expect(milestoneText(5000, 25)).toEqual({ title: '5,000 residents', body: 'The city is growing up · +◆ 25' });
    expect(milestoneText(1000, 0).body).toBe('The city is growing up');
  });

  it('says the city is in political debt when that is why an action is refused', () => {
    const w = landWorld();
    home(w, 5, 5);
    w.budget.politicalCapital = -5;
    const p = hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 5 })!;
    expect(p.ok).toBe(false);
    expect(p.note).toBe('in political debt');
    w.budget.politicalCapital = 1;
    expect(hoverPcPreview(w, 'bulldoze', { tx: 5, ty: 5 })!.note).toBe('not enough political capital');
  });

  it('warns when a service building would not touch a road, without refusing it', () => {
    const w = streetWorld([4, 5, 6]);
    const off = hoverPcPreview(w, 'police', { tx: 20, ty: 20 })!;     // open land, no road near
    expect(off.warning).toBe(true);
    expect(off.ok).toBe(true);
    expect(off.note).toBe('no road next to it: it will serve only this tile');
    expect(hoverPcPreview(w, 'police', { tx: 5, ty: 9 })).toBeNull();  // beside the street: nothing to say
    expect(hoverPcPreview(w, 'power', { tx: 20, ty: 20 })!.note).toBe('Needs a street or avenue beside it, or it supplies nothing');   // a utility: its own wording
    expect(hoverPcPreview(w, 'power', { tx: 5, ty: 9 })).toBeNull();   // beside the street
  });

  it('maps tools to engine actions', () => {
    expect(pcActionForTool('zoneI', 1, 2)?.type).toBe('zone');
    expect(pcActionForTool('avenue', 1, 2)?.type).toBe('road');
    expect(pcActionForTool('hospital', 1, 2)?.type).toBe('building');
    expect(pcActionForTool('none', 1, 2)).toBeNull();
  });

  it('writes a quote as a price tag', () => {
    const q = { cost: 0, reward: 0, affordable: true, shortfall: 0, displacedPopulation: 0, parts: [] };
    expect(pcLabel(q)).toBe('');
    expect(pcLabel(q, true)).toBe('◆ 0');
    expect(pcLabel({ ...q, cost: 18 })).toBe('◆ 18');
    expect(pcLabel({ ...q, cost: 18, reward: 3 })).toBe('◆ 18 +◆ 3');
  });
});

describe('zoning over a home', () => {
  it('says the home goes and how many live there; bare land and other zones say nothing', () => {
    const w = landWorld();
    home(w, 5, 5);
    const p = hoverPcPreview(w, 'zoneC', { tx: 5, ty: 5 })!;
    expect(p.note).toMatch(/^Removes the home here \(residents: [1-9]\d*\)$/);
    expect([p.ok, p.warning]).toEqual([true, true]);
    expect(p.label).not.toBe('');
    expect(hoverPcPreview(w, 'zoneC', { tx: 9, ty: 9 })?.note).toBeUndefined();
    expect(hoverPcPreview(w, 'zoneR', { tx: 5, ty: 5 })?.note).toBeUndefined();   // already homes: nothing changes
  });

  it('says a shop or a factory goes, with no price; a ruin and its own zone say nothing', () => {
    const w = landWorld(), i = w.grid.idx(5, 5);
    w.setZone(5, 5, ZONE_C); w.layers.devLevel[i] = 1;
    expect(hoverPcPreview(w, 'zoneR', { tx: 5, ty: 5 })).toMatchObject({ note: 'Removes the shop here', label: '', ok: true, warning: true });
    expect(hoverPcPreview(w, 'zoneC', { tx: 5, ty: 5 })).toBeNull();
    w.layers.abandoned[i] = 1;
    expect(hoverPcPreview(w, 'zoneR', { tx: 5, ty: 5 })?.note).toBeUndefined();
    w.setZone(6, 6, ZONE_I); w.layers.devLevel[w.grid.idx(6, 6)] = 1;
    expect(hoverPcPreview(w, 'zoneR', { tx: 6, ty: 6 })?.note).toBe('Removes the factory here');
  });
});
