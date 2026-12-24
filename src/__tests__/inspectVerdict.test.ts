// Inspect pane redesign, step 1: a verdict line per tile type, only the exceptions shown, the rest folded into Details.
import { describe, it, expect } from 'vitest';
import { ROAD_STREET, BUILDING_POLICE, BUILDING_PARK, BUILDING_POWER_PLANT, BUILDING_STATION } from '../sim/constants';
import { landWorld, home } from './pcTestWorld';
import { tileInfoHtml, tileVerdict } from '../ui/TileInfoPanel';

const visibleLines = (html: string) => (html.replace(/<details[\s\S]*<\/details>/, '').match(/<div/g) ?? []).length;
const text = (html: string) => html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

function town() {
  const w = landWorld(32);
  for (let x = 2; x < 20; x++) w.setRoad(x, 10, ROAD_STREET);
  home(w, 8, 9, 2);
  return w;
}

describe('a service with no road beside it (#923)', () => {
  it('is not connected (a park only a warning), and fine once a street runs beside it', () => {
    const w = landWorld(32);
    expect(w.placeBuilding(10, 20, BUILDING_POLICE)).toBe(true);
    expect(w.placeBuilding(20, 20, BUILDING_PARK)).toBe(true);
    expect(tileVerdict(w, 10, 20)).toMatchObject({ key: 'notConnected', tone: 'bad' });
    expect(tileVerdict(w, 20, 20)).toMatchObject({ key: 'notConnected', tone: 'warn' });
    for (let x = 2; x < 28; x++) w.setRoad(x, 19, ROAD_STREET);
    expect(tileVerdict(w, 10, 20)).toMatchObject({ key: 'ok', tone: 'ok' });
    expect(tileVerdict(w, 20, 20)).toMatchObject({ key: 'ok', tone: 'ok' });
  });
});

describe('verdict per type', () => {
  it('a home: stuck on its first missing need; growing once all are met; abandoned with no road', () => {
    const w = town();
    const i = w.grid.idx(8, 9), L = w.layers;
    expect(tileVerdict(w, 8, 9)).toMatchObject({ key: 'stuckPowerWater', tone: 'warn' });   // both missing: both named
    L.water[i] = 1;
    expect(tileVerdict(w, 8, 9)).toMatchObject({ key: 'stuck', tone: 'warn' });             // one missing: that one
    L.power[i] = 1; L.water[i] = 1; L.sewage[i] = 1; L.services[i] = 1; L.education[i] = 255;
    w.stats.powerSupply = w.stats.waterSupply = w.stats.sewageSupply = 10;
    expect(tileVerdict(w, 8, 9)).toMatchObject({ key: 'growing', tone: 'ok' });
    L.abandoned[i] = 1;
    expect(tileVerdict(w, 8, 9)).toMatchObject({ key: 'abandoned' });          // the cause has passed: none is named
    L.services[i] = 0; L.sewage[i] = 0;                                        // needs of the next level: never why
    expect(tileVerdict(w, 8, 9)!.key).toBe('abandoned');
    expect(tileInfoHtml(w, 8, 9)).toContain('Zone it again or bulldoze it');
    L.power[i] = 0; L.water[i] = 0;
    expect(tileVerdict(w, 8, 9)).toMatchObject({ key: 'abandonedWhy', params: { why: 'no power, no water' } });
    L.power[i] = 1; L.water[i] = 1;
    L.fireRisk[i] = 200;
    expect(tileVerdict(w, 8, 9)!.params).toEqual({ why: 'high fire risk' });
    L.fire[i] = 5;
    expect(tileVerdict(w, 8, 9)!.params).toEqual({ why: 'on fire' });
    L.fire[i] = 0;
    L.fireRisk[i] = 0; L.crime[i] = 255;
    expect(tileVerdict(w, 8, 9)!.params).toEqual({ why: 'high crime' });
    const lone = landWorld(32); home(lone, 8, 9, 2);
    lone.layers.abandoned[lone.grid.idx(8, 9)] = 1;
    expect(tileVerdict(lone, 8, 9)).toMatchObject({ key: 'abandonedWhy', params: { why: expect.stringMatching(/^no street or avenue/) }, tone: 'bad' });
  });
  it('a road: clear, busy, jammed by congestion', () => {
    const w = town(), i = w.grid.idx(5, 10);
    expect(tileVerdict(w, 5, 10)!.key).toBe('clear');
    w.layers.congestion[i] = 100;
    expect(tileVerdict(w, 5, 10)!.key).toBe('busy');
    w.layers.congestion[i] = 200;
    expect(tileVerdict(w, 5, 10)).toMatchObject({ key: 'jammed', tone: 'bad' });
  });
  it('a service building is OK; a plant is short when the city demands more than it supplies', () => {
    const w = town();
    expect(w.placeBuilding(12, 11, BUILDING_POLICE)).toBe(true);
    expect(tileVerdict(w, 12, 11)).toMatchObject({ key: 'ok' });
    expect(w.placeBuilding(15, 11, BUILDING_POWER_PLANT)).toBe(true);
    w.stats.powerDemand = 120; w.stats.powerSupply = 90;
    expect(tileVerdict(w, 15, 11)).toMatchObject({ key: 'plantShort', params: { supply: '90', demand: '120' }, tone: 'bad' });
    w.stats.powerSupply = 200;
    expect(tileVerdict(w, 15, 11)!.key).toBe('ok');
  });
  it('a plant with no road beside it does not claim to supply anything', () => {
    const w = landWorld(32);
    expect(w.placeBuilding(15, 20, BUILDING_POWER_PLANT)).toBe(true);
    w.stats.powerDemand = 400; w.stats.powerSupply = 350;   // from plants elsewhere
    expect(tileVerdict(w, 15, 20)).toMatchObject({ key: 'notConnected' });
    expect(tileInfoHtml(w, 15, 20)).toContain('Supplying 0 units');
    for (let x = 2; x < 28; x++) w.setRoad(x, 19, ROAD_STREET);
    expect(tileInfoHtml(w, 15, 20)).toContain('Supplying 350 units');
  });
  it('a station with no road is flagged', () => {
    const w = landWorld(32);
    expect(w.placeBuilding(10, 10, BUILDING_STATION)).toBe(true);
    expect(tileVerdict(w, 10, 10)).toMatchObject({ key: 'stationNoRoad', tone: 'bad' });
  });
  it('an empty tile has none', () => {
    expect(tileVerdict(town(), 25, 25)).toBeNull();
  });
});

describe('the pane', () => {
  it('shows the verdict, the unmet needs with a count, and the rest under a collapsed Details', () => {
    const w = town();
    const html = tileInfoHtml(w, 8, 9, false, false);
    const lines = visibleLines(html);
    expect(lines).toBeLessThanOrEqual(10);   // a home with nothing served: the worst case (was 26)
    expect(html).toContain('ti-verdict');
    expect(text(html)).toMatch(/missing for level 3:/);
    expect(html).toMatch(/<details class="ti-details">/);   // collapsed
    expect(text(html)).toContain('Land value');
    expect(html.indexOf('Land value')).toBeGreaterThan(html.indexOf('<details'));
  });
  it('the hint to hold Shift shows only while Details is closed', () => {
    const w = town();
    expect(tileInfoHtml(w, 8, 9, false, false, false)).toContain('Hold Shift for details');
    const open = tileInfoHtml(w, 8, 9, false, false, true);   // Shift held
    expect(open).not.toContain('Hold Shift for details');
    expect(open).toMatch(/<details class="ti-details" open>/);
  });
  it('?debug=true opens Details and adds the raw numbers', () => {
    const w = town();
    const html = tileInfoHtml(w, 8, 9, false, true);
    expect(html).toMatch(/<details class="ti-details" open>/);
  });
  it('a healthy home is a heading, a verdict and the Details toggle', () => {
    const w = town(), i = w.grid.idx(8, 9), L = w.layers;
    L.power[i] = 1; L.water[i] = 1; L.sewage[i] = 1; L.services[i] = 1; L.education[i] = 255;
    w.stats.powerSupply = w.stats.waterSupply = w.stats.sewageSupply = 10;
    const html = tileInfoHtml(w, 8, 9, false, false);
    expect(text(html)).toContain('Growing');
    expect(visibleLines(html)).toBeLessThanOrEqual(8);
  });
});

describe('Details hint on touch (mobile audit A4)', () => {
  it('a touch screen says "Tap for details" (and how to hide them), never Shift; a desktop is unchanged', () => {
    const w = town();
    const closed = tileInfoHtml(w, 8, 9, false, false, false, true);
    expect(closed).toContain('Tap for details');
    expect(closed).not.toContain('Shift');
    const open = tileInfoHtml(w, 8, 9, false, false, true, true);
    expect(open).toContain('Tap to hide details');
    expect(open).toContain('<details class="ti-details" open');
    // Desktop: the Shift hint only while closed, as before.
    expect(tileInfoHtml(w, 8, 9, false, false, false)).toContain('Hold Shift for details');
    expect(tileInfoHtml(w, 8, 9, false, false, true)).not.toContain('ti-hint');
  });
});
