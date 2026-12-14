// Inspect on land the city does not own (ui/TileInfoPanel.ts): says what it is, that it must be annexed first, and the price.
import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { startAnnex, ownedMask } from '../sim/annex';
import { tileInfoHtml } from '../ui/TileInfoPanel';

const shipped = { ...BALANCE.annex };
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

describe('Inspect on land not yet annexed', () => {
  it('names the land, asks to annex it first and quotes the price; owned land has none of that', () => {
    Object.assign(BALANCE.annex, { enabled: true });
    const w = new World(128, 128, 5);
    startAnnex(w);
    const mask = ownedMask(w)!;
    let own = -1, off = -1;
    for (let i = 0; i < mask.length && (own < 0 || off < 0); i++) {
      if (w.layers.building[i] || w.layers.roadClass[i]) continue;
      if (mask[i] === 1 && own < 0) own = i; else if (mask[i] === 0 && off < 0) off = i;
    }
    expect(own).toBeGreaterThanOrEqual(0); expect(off).toBeGreaterThanOrEqual(0);
    const W = w.grid.width;
    const html = tileInfoHtml(w, off % W, Math.floor(off / W));
    expect(html).toContain('Not yours yet. Annex this plot to build here.');
    expect(html).toMatch(/Cost to annex: \$[\d,]+ and \d+ political capital/);
    expect(html).toMatch(/ti-type">(Forest|Farmland|Grassland|Scrub|Desert|Water|Country road|Farmstead|Farm track)</);
    const mine = tileInfoHtml(w, own % W, Math.floor(own / W));
    expect(mine).not.toContain('Not yours yet');
  });

  it('a game with no annexing is untouched', () => {
    const w = new World(32, 32, 1);
    expect(tileInfoHtml(w, 3, 3)).not.toContain('Not yours yet');
  });
});
