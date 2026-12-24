// The seaport's gate and office at real size (docs/SCALE.md): doors a person would use, a one-floor gatehouse, an arm that closes a lane.
import { describe, it, expect } from 'vitest';
import { PORT_PROPS } from '../render/clay/portArt';

const up = (px: number) => px / 128 / 0.04;       // metres, for a height drawn on screen (0.04 tile a metre)
const across = (px: number) => px / 128 * 17;     // metres, for a width

describe('the port props are to scale', () => {
  const { gate, office } = PORT_PROPS;
  it('doors are about two metres', () => {
    for (const p of [gate, office]) { expect(up(p.doorH * p.scale)).toBeGreaterThan(1.9); expect(up(p.doorH * p.scale)).toBeLessThan(2.5); }
  });
  it('the gatehouse is one floor, the office two on a loading-dock base', () => {
    expect(up(gate.wallH * gate.scale)).toBeGreaterThan(2.7);
    expect(up(gate.wallH * gate.scale)).toBeLessThan(3.5);
    expect(up(office.wallH * office.scale)).toBeGreaterThan(7);
    expect(up(office.wallH * office.scale)).toBeLessThan(9);
  });
  it('the arm closes one truck lane', () => {
    const arm = across((gate.armTo - gate.armFrom) * gate.scale * gate.armLong);
    expect(arm).toBeGreaterThan(3.1);
    expect(arm).toBeLessThan(6);
  });
});
