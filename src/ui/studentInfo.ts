// Inspect rows for students in traffic (sim/students.ts). Debug only: the prototype is on only with ?debug=true,
// so this text stays outside i18n until it ships.

import type { World } from '../sim/World';
import { lateAtHome, regionalStudents, studentsAt } from '../sim/students';

/** "Students: 31 arriving of 40 seats" on a school or the university, '' when students are off. */
export function studentsBuildingText(world: World, tx: number, ty: number): string {
  const s = studentsAt(world, tx, ty);
  if (!s) return '';
  let text = `Students: ${Math.round(s.arriving)} arriving of ${s.seats} seats`;
  if (s.university) {
    const r = regionalStudents(world);
    if (r.total > 0) {
      const parts: string[] = [];
      const sum = (m: Map<number, number>): number => { let n = 0; for (const v of m.values()) n += v; return n; };
      if (r.byRail.size) parts.push(`${sum(r.byRail)} by rail`);
      if (r.byFreeway.size) parts.push(`${sum(r.byFreeway)} by freeway`);
      if (r.byRoad.size) parts.push(`${sum(r.byRoad)} by highway`);
      text += ` (${r.total} from outside: ${parts.join(', ')})`;
    }
  }
  return text;
}

/** "4 students can't reach a school in time (31 tiles away with traffic)" on a home whose students are late, else ''. */
export function studentsHomeText(world: World, tx: number, ty: number): string {
  const l = lateAtHome(world, ty * world.grid.width + tx);
  if (!l) return '';
  const time = l.time < Infinity ? ` (${Math.round(l.time)} tiles away with traffic)` : ' (no way there)';
  return `${l.late} student${l.late === 1 ? '' : 's'} can't reach a school in time${time}`;
}
