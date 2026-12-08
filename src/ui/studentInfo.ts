// Inspect rows for students in traffic (sim/students.ts, STUDENTS_DESIGN.md). studentsBuildingText and
// studentsLateRow are the player's (i18n); studentsHomeText is the ?debug=true detail (with the travel time).

import type { World } from '../sim/World';
import { t, tPlural } from '../i18n';
import { lateAtHome, regionalStudents, studentsAt } from '../sim/students';

/** "Students: 31 arriving of 40 seats" on a school or the university, '' when students are off. */
export function studentsBuildingText(world: World, tx: number, ty: number): string {
  const s = studentsAt(world, tx, ty);
  if (!s) return '';
  let text = t('ui.tileInfo.studentsArriving', { n: Math.round(s.arriving), seats: s.seats });
  if (s.university) {
    const r = regionalStudents(world);
    if (r.total > 0) {
      const parts: string[] = [];
      const sum = (m: Map<number, number>): number => { let n = 0; for (const v of m.values()) n += v; return n; };
      if (r.byRail.size) parts.push(t('ui.tileInfo.studentsByRail', { n: sum(r.byRail) }));
      if (r.byFreeway.size) parts.push(t('ui.tileInfo.studentsByFreeway', { n: sum(r.byFreeway) }));
      if (r.byRoad.size) parts.push(t('ui.tileInfo.studentsByHighway', { n: sum(r.byRoad) }));
      text += ' · ' + t('ui.tileInfo.studentsOutside', { n: r.total, by: parts.join(t('ui.tileInfo.listSeparator')) });
    }
  }
  return text;
}

/** "4 students can't reach a school in time" on a home whose students are late, else ''. */
export function studentsLateRow(world: World, tx: number, ty: number): string {
  const l = lateAtHome(world, ty * world.grid.width + tx);
  return l ? tPlural('ui.tileInfo.studentsLateOne', 'ui.tileInfo.studentsLateMany', l.late) : '';
}

/** Debug: "4 students can't reach a school in time (31 tiles away with traffic)" on a home whose students are late, else ''. */
export function studentsHomeText(world: World, tx: number, ty: number): string {
  const l = lateAtHome(world, ty * world.grid.width + tx);
  if (!l) return '';
  const time = l.time < Infinity ? ` (${Math.round(l.time)} tiles away with traffic)` : ' (no way there)';
  return `${l.late} student${l.late === 1 ? '' : 's'} can't reach a school in time${time}`;
}
