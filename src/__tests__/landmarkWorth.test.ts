// A job or shop landmark's card says what it stands for in play (ui/LandmarkPanel.ts landmarkWorth): the level-3
// lots of its zone it counts as, and the residents its jobs employ. Homes get no such line.

import { describe, it, expect } from 'vitest';
import { landmarkWorth } from '../ui/LandmarkPanel';
import { landmarkKinds, landmarkRow } from '../sim/landmarks';
import { landmarkLevels } from '../sim/landmarkCapacity';
import { levelWeight } from '../sim/lots';
import { BALANCE } from '../data/balance';

describe('landmark worth', () => {
  it('counts a job or shop landmark as level-3 lots and residents employed, and homes not at all', () => {
    let checked = 0;
    for (const kind of landmarkKinds()) {
      const row = landmarkRow(kind)!;
      const line = landmarkWorth({ kind, zone: row.zone, capacity: row.capacity });
      if (row.zone === 'R') { expect(line).toBeNull(); continue; }
      const lv = landmarkLevels(row), lots = (lv.jobs + (row.zone === 'C' ? lv.shops : 0)) / levelWeight(3);
      if (lots >= 1) expect(line).toMatch(row.zone === 'C' ? /commercial lots/ : /industry lots/);
      if (row.capacity.jobs) {
        const res = row.capacity.jobs / BALANCE.demand.jobsPerResident;
        const digits = Number(line!.match(/jobs for ~([\d,]+)/)![1].replace(/,/g, ''));
        expect(Math.abs(digits - res) / res).toBeLessThan(0.06);   // two significant digits
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(3);
  });
});
