import { describe, it, expect } from 'vitest';
import { isAccessRoad, isLimitedAccess } from '../sim/roadRules';
import { ROAD_AVENUE, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET } from '../sim/constants';

describe('road rules', () => {
  it('only the highway is limited access', () => {
    expect(isLimitedAccess(ROAD_HIGHWAY)).toBe(true);
    for (const rc of [ROAD_NONE, ROAD_STREET, ROAD_AVENUE]) expect(isLimitedAccess(rc)).toBe(false);
  });
  it('streets and avenues are access roads; nothing and the highway are not', () => {
    expect(isAccessRoad(ROAD_STREET)).toBe(true);
    expect(isAccessRoad(ROAD_AVENUE)).toBe(true);
    expect(isAccessRoad(ROAD_NONE)).toBe(false);
    expect(isAccessRoad(ROAD_HIGHWAY)).toBe(false);
  });
  it('matches the old hand comparison for every class', () => {
    for (let rc = 0; rc <= 3; rc++) expect(isAccessRoad(rc)).toBe(rc !== ROAD_NONE && rc !== ROAD_HIGHWAY);
  });
});
