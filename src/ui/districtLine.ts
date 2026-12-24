// Inspect's line about the district a building stands in: its name, what stands out there and what that comes from
// ("Monte Alto: upscale. Land under its homes is worth 29% more than the city average."). It says only what the game
// counts: parks and trees, the share of industry, pollution, and the land value of the homes against the city's.

import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_NONE, ZONE_I } from '../sim/constants';
import { countsAsPark } from '../sim/leisure';
import { districtAt, districtName, districtPatches, type District } from '../sim/districts';
import { CHARACTER_RGB, districtCharacters, type Character } from '../render/districtMap';
import { getLocale, t } from '../i18n';

interface Counts { parks: number; trees: number; industry: number }
/** Counted once per district and listing (sim/districts.ts makes new District objects each game day). */
const counted = new WeakMap<District, Counts>();

function countsOf(world: World, d: District): Counts {
  const had = counted.get(d);
  if (had) return had;
  const P = districtPatches(world), L = world.layers, W = world.grid.width, c: Counts = { parks: 0, trees: 0, industry: 0 };
  for (let y = d.bounds.y0; y <= d.bounds.y1; y++) for (let x = d.bounds.x0; x <= d.bounds.x1; x++) {
    if (P.own[Math.floor(y / P.size) * P.cols + Math.floor(x / P.size)] !== d.index) continue;
    const i = y * W + x;
    if (L.building[i]) { if (countsAsPark(L.building[i])) c.parks++; }
    else if (L.zone[i] && L.devLevel[i]) { if (L.zone[i] === ZONE_I && !L.abandoned[i]) c.industry++; }
    else if (L.vegetation[i] && L.roadClass[i] === ROAD_NONE) c.trees++;
  }
  counted.set(d, c);
  return c;
}

function reason(world: World, d: District, c: Character): string {
  if (c === 'upscale' || c === 'affordable') return t(`ui.district.why.${c}`, { n: Math.round(Math.abs(d.wealth - 1) * 100) });
  const { parks, trees, industry } = countsOf(world, d);
  if (c === 'leafy') return t(`ui.district.why.${parks && trees ? 'parksAndTrees' : parks ? 'parks' : trees ? 'trees' : 'nearby'}`);
  // Industrial takes industry of its own or pollution (sim/districts.ts axesOf).
  const share = industry / Math.max(1, d.lots);
  return share >= BALANCE.districts.industryShare ? t('ui.district.why.industry', { n: Math.min(100, Math.round(share * 100)) }) : t('ui.district.why.pollution');
}

/** The line as HTML; empty where there is no district. */
export function districtPlainLine(world: World, tx: number, ty: number): string {
  const d = districtAt(world, tx, ty);
  if (!d) return '';
  const chars = districtCharacters(d.axes);
  // The blue is too dark for text on the card.
  const colour = !chars.length ? '#fff' : chars[0] === 'affordable' ? '#82a5ff' : `rgb(${CHARACTER_RGB[chars[0]]})`;
  const name = `<b style="color:${colour}">${districtName(d, getLocale()) ?? t('ui.district.unnamed')}</b>`;
  const words = chars.map((c) => t(`ui.district.character.${c}`).toLocaleLowerCase());
  const traits = words.length > 1 ? t('ui.district.both', { a: words[0], b: words[1] }) : words[0];
  const text = chars.length ? t('ui.district.line', { name, traits, reason: reason(world, d, chars[0]) }) : t('ui.district.plainLine', { name });
  return `<div class="ti-detail" style="margin:4px 0">${text}</div>`;
}
