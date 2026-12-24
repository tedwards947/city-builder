import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { ZONE_C, ZONE_I, ZONE_R } from '../sim/constants';
import { RISK_BANDS, riskLevel, drawRiskSpots } from '../render/riskSpots';
import { crimeProblem } from '../render/clay/problemPins';

describe('risk squares in the police and fire views (render/riskSpots.ts)', () => {
  const world = (): World => {
    const w = new World(16, 16);
    [ZONE_R, ZONE_C, ZONE_I].forEach((z, x) => { w.layers.zone[x] = z; w.layers.devLevel[x] = 1; });
    return w;
  };

  it('marks homes, shops and industry by how bad it is, and no empty lot', () => {
    const w = world();
    for (const risk of ['crime', 'fireRisk'] as const) {
      const { raised, high } = RISK_BANDS[risk];
      w.layers[risk][0] = raised - 1; w.layers[risk][1] = raised; w.layers[risk][2] = high; w.layers[risk][3] = 255;
      expect([0, 1, 2, 3].map((i) => riskLevel(w, risk, i))).toEqual([0, 1, 2, 0]);
    }
  });

  it('leaves the crime of policed shops under Fast-Track Permits (43) unmarked, in the view and on the pins', () => {
    const w = world();
    w.stats.population = 100_000;
    for (const [crime, marked] of [[43, false], [59, false], [60, true]] as const) {
      w.layers.crime[1] = crime;
      expect([riskLevel(w, 'crime', 1) > 0, crimeProblem(w, 1)]).toEqual([marked, marked]);
    }
  });

  it('leaves a burning building unmarked in the fire view, so its flames show', () => {
    const w = world();
    w.layers.fireRisk[0] = w.layers.crime[0] = 255; w.layers.fire[0] = 10;
    expect([riskLevel(w, 'fireRisk', 0), riskLevel(w, 'crime', 0)]).toEqual([0, 2]);
  });

  it('draws a bigger square for high than for raised', () => {
    const w = world(), rects: number[][] = [];
    w.layers.crime[0] = RISK_BANDS.crime.raised; w.layers.crime[1] = 255;
    const ctx = { fillStyle: '', fillRect: (...a: number[]) => rects.push(a) } as unknown as CanvasRenderingContext2D;
    drawRiskSpots(ctx, w, 'crime', 0, 0, 24, { x0: 0, y0: 0, x1: 15, y1: 15 });
    expect(rects).toHaveLength(4);   // a white edge and the square, for each lot
    expect(rects[3][2]).toBeGreaterThan(rects[2][2]);
  });
});
