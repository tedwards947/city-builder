import './pcOffBaseline';
import { describe, it, expect } from 'vitest';
import { TOOLBAR, isDimmed, toolPrice, toolbarItems, hotkeyLabel, toolNuisanceRadius, toolDescParams } from '../ui/Toolbar';
import { TEST_NUISANCE } from './pcTestWorld';
import type { ToolbarItem } from '../ui/Toolbar';
import type { Tool } from '../input/InputController';
import { t } from '../i18n';
import { BALANCE } from '../data/balance';

const items: ToolbarItem[] = toolbarItems();
const families = TOOLBAR.flatMap(e => e !== 'sep' && 'family' in e ? [e.family] : []);

const LARGE: Tool[] = ['largePower', 'largeWater', 'largeSewage'];
// Tools with no hotkey of their own.
const NO_HOTKEY: Tool[] = ['driveIn', ...LARGE, 'aquatics', 'arena', 'village', 'gamesMonument', 'seaport', 'airport', 'rail', 'station', 'stationL', 'railElevated', 'rampElevated', 'stationElevated', 'railSubway', 'rampSubway', 'subwayStation', 'subwayCross', 'addWater', 'removeWater', 'midPark', 'bigPark', 'beachPark', 'lido', 'plaza', 'museum', 'stadium', 'sewageWorks', 'waterworks', 'fireHq', 'policeHq', 'generalHospital', 'nuclearPlant', 'university', 'freeway', 'freewayRamp', 'freewayEnd', 'freewayCloverleaf', 'groundGrass', 'groundScrub', 'groundDesert'];

describe('dimmed buttons (the practice town)', () => {
  const services = TOOLBAR.find(e => e !== 'sep' && 'family' in e && e.family === 'services') as { items: ToolbarItem[] };
  const off = () => false;
  it('dims nothing with no bright set', () => { expect(isDimmed(services.items, null, off)).toBe(false); });
  it('a family is bright if any of its items is, or is in use', () => {
    expect(isDimmed(services.items, new Set(['street']), off)).toBe(true);
    expect(isDimmed(services.items, new Set(['fireStation']), off)).toBe(false);
    expect(isDimmed(services.items, new Set(), i => i.key === 'school')).toBe(false);
    expect(isDimmed(services.items.filter(i => i.key === 'school'), new Set(['fireStation']), off)).toBe(true);
  });
});

describe('toolbar list', () => {
  it('offers the large plants in normal play', () => {
    const large = items.filter(i => LARGE.includes(i.tool as Tool));
    expect(large).toHaveLength(3);
    for (const i of large) expect(i.shown, i.key).toBeUndefined();
  });

  it('offers every tool exactly once', () => {
    const all: Tool[] = ['driveIn', 'aquatics', 'arena', 'village', 'gamesMonument', 'none', 'inspect', 'road', 'avenue', 'highway', 'zoneR', 'zoneC', 'zoneI',
      'power', 'water', 'sewage', 'largePower', 'largeWater', 'largeSewage', 'seaport', 'airport', 'rail', 'station', 'stationL', 'railElevated', 'rampElevated', 'stationElevated', 'railSubway', 'rampSubway', 'subwayStation', 'subwayCross', 'police', 'fire', 'school', 'hospital', 'park', 'midPark', 'bigPark', 'beachPark', 'lido', 'plaza', 'museum', 'stadium', 'sewageWorks', 'waterworks', 'fireHq', 'policeHq', 'generalHospital', 'nuclearPlant', 'university', 'bulldoze', 'trees', 'addWater', 'removeWater', 'freeway', 'freewayRamp', 'freewayEnd', 'freewayCloverleaf', 'farmstead', 'groundGrass', 'groundScrub', 'groundDesert'];
    const offered = items.flatMap(i => i.tool !== undefined ? [i.tool] : []);
    expect([...offered].sort()).toEqual([...all].sort());
  });

  it('gives every item exactly one job', () => {
    for (const i of items) {
      const jobs = [i.tool, i.overlay, i.action].filter(x => x !== undefined);
      expect(jobs, i.key).toHaveLength(1);
    }
  });

  it('has a name and a description for every item, and a name for every family', () => {
    // t() returns the key itself when a string is missing.
    for (const i of items) {
      expect(t('ui.toolbar.' + i.key)).not.toBe('ui.toolbar.' + i.key);
      expect(t('ui.toolbarDesc.' + i.key)).not.toBe('ui.toolbarDesc.' + i.key);
    }
    for (const f of families) expect(t('ui.toolbar.' + f)).not.toBe('ui.toolbar.' + f);
  });

  it('fills every number a description states, from the balance values', () => {
    for (const i of items) {
      const desc = t('ui.toolbarDesc.' + i.key, i.tool !== undefined ? toolDescParams(i.tool) : undefined);
      expect(desc, i.key).not.toContain('{');
    }
    expect(toolDescParams('school')).toEqual({ range: BALANCE.service.coverageRange[6] });
    expect(toolDescParams('largePower')).toEqual({ amount: BALANCE.power.largePlantOutput.toLocaleString('en-US') });
  });

  it('gives every tool and overlay its own hotkey', () => {
    const keys = items.flatMap(i => [i.hotkey, i.altHotkey].filter((k) => k !== undefined));
    expect(new Set(keys).size).toBe(keys.length);
    // The large plants and the water tools have no hotkey of their own: they sit in fly-outs.
    for (const i of items) if ((i.tool !== undefined || i.overlay !== undefined) && !NO_HOTKEY.includes(i.tool as Tool)) expect(i.hotkey, i.key).toBeTruthy();
    expect(keys).not.toContain(' ');   // space is pause
  });

  it('writes hotkeys the way each platform does', () => {
    expect(hotkeyLabel('h', false)).toBe('H');
    expect(hotkeyLabel('mod+shift+z', false)).toBe('Ctrl+Shift+Z');
    expect(hotkeyLabel('mod+shift+z', true)).toBe('⌘⇧Z');
  });

  it('knows which tools can upset neighbours, and how far', () => {
    // Shipped rates are 0: nothing is marked until the costs are switched on.
    expect(toolNuisanceRadius('power')).toBe(0);
    expect(toolNuisanceRadius('zoneI')).toBe(0);
    expect(toolNuisanceRadius('power', TEST_NUISANCE)).toBe(6);
    expect(toolNuisanceRadius('zoneI', TEST_NUISANCE)).toBe(6);
    expect(toolNuisanceRadius('zoneR', TEST_NUISANCE)).toBe(0);
    expect(toolNuisanceRadius('park', TEST_NUISANCE)).toBe(0);
    expect(toolNuisanceRadius('road', TEST_NUISANCE)).toBe(0);
    expect(t('ui.toolbar.pcWithin', { n: 6 })).toContain('6 tiles');
  });

  it('calls a tool with a zero price free', () => {
    const costs = BALANCE.costs as { zoneR: number };
    const was = costs.zoneR;
    costs.zoneR = 0;
    try { expect(toolPrice('zoneR').cost).toBe('Free'); } finally { costs.zoneR = was; }
    if (was > 0) expect(toolPrice('zoneR').cost).toBe('$' + was + ' / tile');
  });

  it('reads prices from BALANCE', () => {
    expect(toolPrice('hospital').cost).toBe('$' + BALANCE.buildings[7].cost.toLocaleString('en-US'));
    expect(toolPrice('road').cost).toBe('$' + BALANCE.roadClasses[1].cost + ' / tile');
    expect(toolPrice('none')).toEqual({});
  });
});

describe('one-per-city items', () => {
  it('show as built once the city has one, and come back when it is bulldozed', async () => {
    const { builtOnce } = await import('../ui/Toolbar');
    const { landWorld } = await import('./pcTestWorld');
    const { CommandHistory } = await import('../commands/CommandHistory');
    const { PlaceBuildingCommand } = await import('../commands/PlaceBuildingCommand');
    const { BulldozeCommand } = await import('../commands/BulldozeCommand');
    const { BUILDING_MUSEUM, BUILDING_PARK } = await import('../sim/constants');
    const w = landWorld(40);
    w.budget.money = 1e7; w.budget.politicalCapital = 1e4; w.politics.peakPopulation = 1e6;
    const h = new CommandHistory(w);
    expect(builtOnce(w, 'museum')).toBe(false);
    expect(h.run(new PlaceBuildingCommand(10, 10, BUILDING_MUSEUM))).toBe(true);
    expect(builtOnce(w, 'museum')).toBe(true);
    expect(builtOnce(w, 'stadium')).toBe(false);
    // Parks repeat: never shown as built.
    expect(h.run(new PlaceBuildingCommand(20, 20, BUILDING_PARK))).toBe(true);
    expect(builtOnce(w, 'park')).toBe(false);
    expect(h.run(new BulldozeCommand(10, 10))).toBe(true);
    expect(builtOnce(w, 'museum')).toBe(false);
    expect(t('ui.toolbar.builtOnce')).not.toBe('ui.toolbar.builtOnce');
  });

  it('cover every onePerCity kind the toolbar offers: the seven capstones, the airport, the museum and the stadium', async () => {
    const { buildingKindForTool } = await import('../ui/Toolbar');
    const { placementRules } = await import('../sim/buildingShapes');
    const once = items.flatMap(i => { const k = i.tool !== undefined ? buildingKindForTool(i.tool) : undefined; return k !== undefined && placementRules(k).onePerCity ? [i.tool] : []; });
    expect([...once].sort()).toEqual(['airport', 'aquatics', 'arena', 'driveIn', 'fireHq', 'gamesMonument', 'generalHospital', 'museum', 'nuclearPlant', 'policeHq', 'sewageWorks', 'stadium', 'university', 'village', 'waterworks']);
  });
});

describe('toolbar prices in other languages', () => {
  it('keeps the amount apart from its unit, and builds both from the locale', async () => {
    const { setLocale, loadLocale } = await import('../i18n');
    const road = toolPrice('road');
    expect(road.amount && road.cost?.startsWith(road.amount)).toBe(true);
    try {
      await loadLocale('ja');
      const ja = toolPrice('road');
      expect(ja.amount).toBe(road.amount);
      expect(ja.cost).toBe(`${road.amount}／マス`);
      expect(ja.upkeep).toMatch(/／マス／日$/);   // per day (ENG2 #757: rates in game days)
      expect(toolPrice('hospital').upkeep).toMatch(/／日$/);
      setLocale('en');
      // The number is the day's upkeep too: a tick's × BALANCE.ticksPerDay.
      const { BALANCE } = await import('../data/balance');
      const perTile = Math.round(BALANCE.roadClasses[1].maintenance * BALANCE.ticksPerDay * 100) / 100;
      expect(toolPrice('road').upkeep).toBe('$' + (Number.isInteger(perTile) ? perTile : perTile.toFixed(2)) + '/tile/day');
    } finally { setLocale('en'); }
  });
});
