// Students in traffic (owner 2026-12-07, TODO dd option B; sim/students.ts). A ?debug=true prototype:
// off it adds nothing; on, homes send students to the nearest school with room, the university draws
// from the whole city and from outside, and students late for school hold their home's education down.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_SCHOOL, BUILDING_UNIVERSITY, ROAD_HIGHWAY, ROAD_STREET, ZONE_R } from '../sim/constants';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { EducationSystem } from '../sim/systems/EducationSystem';
import { resetConnections } from '../sim/connections';
import { educationCap, lateShare, lateStudents, regionalStudents, studentsAt } from '../sim/students';
import { studentsBuildingText, studentsHomeText } from '../ui/studentInfo';
import { jamLine } from '../ui/jamInfo';
import { landWorld } from './pcTestWorld';
import { tileInfoHtml } from '../ui/TileInfoPanel';

const FLOW = BALANCE.transit.flowInterval;
interface StudentNumbers {
  enabled: boolean; perLevel: number; schoolSeats: number; campusPerLevel: number; campusSeats: number; campusWeight: number;
  regional: { rail: number; perFreeway: number; perEntry: number }; lateAt: number; lostAt: number; maxLoss: number; share: number;
}
const S = BALANCE.students as unknown as StudentNumbers;
const saved = JSON.stringify(BALANCE.students);
const SIZE = 128, ROW = 64;

let w: World;
let transit: TransitSystem;
let pass = 0;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const home = (x: number, y: number, level = 2) => { w.layers.zone[idx(x, y)] = ZONE_R; w.layers.devLevel[idx(x, y)] = level; };
const traffic = () => { w.tick = ++pass * FLOW; transit.update(w); return w.traffic!; };
const settle = (n = 4) => { for (let k = 0; k < n; k++) traffic(); return w.traffic!; };

beforeEach(() => {
  w = landWorld(SIZE);
  for (let x = 10; x <= 110; x++) w.setRoad(x, ROW, ROAD_STREET);
  transit = new TransitSystem();
  pass = 0;
  S.enabled = true;
});
afterEach(() => { Object.assign(BALANCE.students, JSON.parse(saved)); });

describe('students in traffic: shipped', () => {
  it('is on in the base game, with the road hierarchy and waterfront (owner, 2026-12-07)', () => {
    const shipped = JSON.parse(saved) as { enabled: boolean };
    expect(shipped.enabled).toBe(true);
    expect(BALANCE.roads.hierarchy.enabled).toBe(true);
    expect(BALANCE.waterfront.enabled).toBe(true);
  });
});

describe('students in traffic: off', () => {
  it('adds nothing: no student trips and education rises as before', () => {
    S.enabled = false;
    expect(w.placeBuilding(20, ROW - 1, BUILDING_SCHOOL)).toBe(true);
    for (let x = 30; x < 40; x++) home(x, ROW + 1);
    const d = settle();
    expect(d.students.field.demand).toBe(0);
    expect(d.students.field.count).toBe(0);
    expect(lateStudents(w)).toBeNull();
    expect(studentsAt(w, 20, ROW - 1)).toBeNull();
  });
});

describe('students in traffic: schools', () => {
  it('homes send students to the nearest school, which counts them against its seats', () => {
    expect(w.placeBuilding(20, ROW - 1, BUILDING_SCHOOL)).toBe(true);
    for (let x = 22; x < 32; x++) home(x, ROW + 1);          // 10 level-2 homes: 10 × 2 × perLevel students
    const d = settle();
    const wanted = 10 * 2 * S.perLevel;
    expect(d.students.field.demand).toBeCloseTo(wanted, 3);
    expect(studentsAt(w, 20, ROW - 1)!.arriving).toBeCloseTo(wanted, 3);
    expect(d.students.volume[idx(21, ROW)]).toBeGreaterThan(0);   // on the street beside the school
    expect(studentsBuildingText(w, 20, ROW - 1)).toMatch(/^Students: \d+ arriving of \d+ seats$/);
  });

  it('a full school passes its students on to the next one with room', () => {
    S.schoolSeats = 1;
    expect(w.placeBuilding(20, ROW - 1, BUILDING_SCHOOL)).toBe(true);
    expect(w.placeBuilding(60, ROW - 1, BUILDING_SCHOOL)).toBe(true);
    for (let x = 22; x < 32; x++) home(x, ROW + 1);
    S.perLevel = 0.1;                                           // 2 students: the near school takes 1, the far one the other
    const d = settle();
    expect(studentsAt(w, 20, ROW - 1)!.arriving).toBeCloseTo(1, 2);
    expect(studentsAt(w, 60, ROW - 1)!.arriving).toBeCloseTo(1, 2);
    expect(d.students.volume[idx(45, ROW)]).toBeGreaterThan(0);   // some drive past toward the far school
    expect(d.students.field.stranded).toBeCloseTo(0, 3);
  });

  it('students nobody has room for stay home (stranded)', () => {
    S.schoolSeats = 1; S.perLevel = 0.1;
    expect(w.placeBuilding(20, ROW - 1, BUILDING_SCHOOL)).toBe(true);
    for (let x = 22; x < 32; x++) home(x, ROW + 1);
    const d = settle();
    expect(d.students.field.stranded).toBeCloseTo(1, 2);
  });

  it('the jam line names students heading to the school', () => {
    S.perLevel = 2; S.schoolSeats = 1000;                       // far more students than a street carries
    expect(w.placeBuilding(20, ROW - 1, BUILDING_SCHOOL)).toBe(true);
    for (let x = 22; x < 42; x++) home(x, ROW + 1, 3);
    settle(8);
    expect(jamLine(w, 30, ROW)).toMatch(/students heading to the school (west|nearby)/);
  });
});

describe('students in traffic: late students', () => {
  it('the share late rises from lateAt to lostAt', () => {
    expect(lateShare(S.lateAt)).toBe(0);
    expect(lateShare((S.lateAt + S.lostAt) / 2)).toBeCloseTo(0.5, 6);
    expect(lateShare(S.lostAt)).toBe(1);
    expect(lateShare(Infinity)).toBe(1);
    expect(educationCap(0)).toBe(255);
    expect(educationCap(255)).toBe(Math.round(255 * (1 - S.maxLoss)));
  });

  it('a covered home far from its school is held below full education; one near it is not', () => {
    S.lateAt = 10; S.lostAt = 30;
    expect(w.placeBuilding(12, ROW - 1, BUILDING_SCHOOL)).toBe(true);
    home(14, ROW + 1); home(100, ROW + 1);
    settle();
    // Both have school coverage (the walk's reach is 20 road steps, so cover the far one by hand).
    w.layers.school[idx(14, ROW + 1)] = 1; w.layers.school[idx(100, ROW + 1)] = 1;
    w.traffic!.version++;                                       // the late map follows the coverage on the next pass
    const late = lateStudents(w)!;
    expect(late[idx(14, ROW + 1)]).toBe(0);
    expect(late[idx(100, ROW + 1)]).toBe(255);                 // 86 tiles away: all late
    expect(studentsHomeText(w, 100, ROW + 1)).toMatch(/^\d+ students? can't reach a school in time \(\d+ tiles away with traffic\)$/);
    expect(studentsHomeText(w, 14, ROW + 1)).toBe('');
    // The player's Inspect (no ?debug, details open) says it plainly, without the travel time; the school counts its students.
    const player = tileInfoHtml(w, 100, ROW + 1, false, false, true);
    expect(player).toMatch(/\d+ students? can't reach a school in time</);
    expect(player).not.toContain('tiles away with traffic');
    expect(tileInfoHtml(w, 14, ROW + 1, false, false, true)).not.toContain("can't reach a school");
    expect(tileInfoHtml(w, 12, ROW - 1, false, false, true)).toMatch(/Students: \d+ arriving of \d+ seats/);
    const edu = new EducationSystem();
    w.layers.education[idx(14, ROW + 1)] = 0; w.layers.education[idx(100, ROW + 1)] = 0;
    for (let t = 0; t < 200; t++) edu.update(w);
    expect(w.layers.education[idx(14, ROW + 1)]).toBe(255);
    expect(w.layers.education[idx(100, ROW + 1)]).toBe(educationCap(255));
    // Education above the cap falls to it, gently (decayRate a tick).
    w.layers.education[idx(100, ROW + 1)] = 255;
    edu.update(w);
    expect(w.layers.education[idx(100, ROW + 1)]).toBe(255 - BALANCE.education.decayRate);
  });
});

describe('students in traffic: the university', () => {
  it('draws students from the whole city, and from outside by an open highway point while it has room', () => {
    for (let x = 0; x <= 9; x++) w.setRoad(x, ROW, ROAD_HIGHWAY);
    resetConnections(w);
    expect(w.placeBuilding(100, ROW - 8, BUILDING_UNIVERSITY)).toBe(true);
    for (let x = 12; x < 22; x++) home(x, ROW + 1);            // 90 tiles from the university: no reach limit
    settle(6);
    const d = w.traffic!;
    expect(d.campus.field.demand).toBeGreaterThan(10 * 2 * S.campusPerLevel - 1e-6);
    const r = regionalStudents(w);
    expect(r.byRoad.size).toBe(1);
    expect(r.total).toBe(Math.min(S.regional.perEntry, Math.floor(S.campusSeats - 10 * 2 * S.campusPerLevel)));
    expect(studentsBuildingText(w, 100, ROW - 8)).toMatch(/ · \d+ come from outside the city: \d+ by highway$/);
    // No room left: nobody comes from outside.
    S.campusSeats = 0.1;
    settle(4);
    expect(regionalStudents(w).total).toBe(0);
  });
});
