import type { World } from '../World';
import { ZONE_R } from '../constants';
import { BALANCE } from '../../data/balance';
import { lateStudents, educationCap } from '../students';

/**
 * EducationSystem manages the persistent education levels of residential zones.
 * If a residential zone has school coverage, its education level increases.
 * If coverage is lost, education slowly decays.
 * Education level is persistent and tied to the residential population.
 */
export class EducationSystem {
  update(world: World): void {
    const { width } = world.grid;
    const zone = world.layers.zone;
    const school = world.layers.school;
    const education = world.layers.education;
    const b = BALANCE.education;
    // Students in traffic (prototype, sim/students.ts): late students hold a covered home's education below full.
    const late = lateStudents(world);

    const area = world.index.area(world);
    for (let y = area.y0; y <= area.y1; y++) {
    for (let i = y * width + area.x0, rowEnd = y * width + area.x1; i <= rowEnd; i++) {
      if (zone[i] !== ZONE_R) {
        // Non-residential zones don't track education level (or it decays immediately).
        education[i] = 0;
        continue;
      }

      const current = education[i];
      let next = current;

      if (school[i] === 1) {
        // Covered by school: education level rises (toward the cap late students leave, falling to it if above).
        if (late !== null && late[i] !== 0) {
          const cap = educationCap(late[i]);
          next = current < cap ? Math.min(cap, current + b.baseRate) : Math.max(cap, current - b.decayRate);
        } else next += b.baseRate;
      } else {
        // No school coverage: education level decays.
        next -= b.decayRate;
      }

      // Clamp to 0-255.
      education[i] = Math.min(255, Math.max(0, Math.floor(next)));
    }
    }
  }
}
