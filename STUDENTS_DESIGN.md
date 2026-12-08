# Students in traffic

Owner, 2026-12-01 (TODO dd, option B). Built by ENGINEER 3 on 2026-12-07 as a `?debug=true` prototype; **shipped: in the base game since 2026-12-07** (owner, after playing it), together with the road hierarchy (ROAD_HIERARCHY.md) and waterfront land value. `BALANCE.students.enabled` (on) switches it off for the lab: both markets then hold nothing and cost nothing, and education is as before.

Code: `src/sim/students.ts`, the `students` and `campus` markets in `src/sim/TrafficData.ts`, the hook in `src/sim/systems/EducationSystem.ts`, Inspect rows in `src/ui/studentInfo.ts`, and the jam line in `src/ui/jamInfo.ts`. Numbers: `BALANCE.students`. Tests: `src/__tests__/students.test.ts`.

## Rules

- **Schools (the `students` market).**
  - Every home sends `perLevel` (0.05) trips per level weight to the nearest school.
  - A school's access roads are its doors, holding `schoolSeats` (40) between them.
  - The market is limited, like visitors: a full school's students go on to the next school with room, and any students no school has room for stay home.
  - A school still takes its 1 job trip.
  - The traffic pass is one daily picture, so the morning wave counts once, as it does for commuters.
- **The university (the `campus` market).**
  - Every home sends `campusPerLevel` (0.012) trips per level weight from anywhere in the city, with no reach limit.
  - Students from outside fill the room the city's own students leave (`campusSeats`, 200), the way commuters fill empty jobs. They come by each open rail point first (riding in on the track), then each open freeway point, then each open highway point, up to `regional` per point (30, 30, 10).
  - That is an allowance of their own. Visitors and commuters already fill a rail point's 200 on fullcity (113 + 87), so "after them" would have left rail nothing to do.
  - A university student takes up `campusWeight` (0.25) of a car's road: most walk, cycle or take the bus. At 0.5 the university's one street entrance became the city's worst jam.
- **The hook: late students.**
  - A home's students take the travel time on the students map. That includes jams and trains, and the campus map too while a university runs, whichever is quicker.
  - From `lateAt` (16 street tiles) some miss the start of school, and at `lostAt` (36) all of them do.
  - A covered home's education rises only to 255 × (1 − `maxLoss` × the share late). `maxLoss` is 0.5, so the cap is never below 128. Education above the cap falls to it at the normal decay rate.
  - So a jammed or sprawling district loses some education, never all. The cap stays above the level-3 threshold of 100, so levels are not affected; what is lost is tax (education's ×1.5 at full) and crime.
  - A full school with no other in reach is the seat rule already (`serviceCapacity.ts`): those homes have no school coverage at all.
- **Inspect** (en/zh/ja since it shipped; `?debug=true` adds the travel time on a home).
  - Schools and the university show "Students: N arriving of M seats". The university also shows how many come from outside, by rail, freeway and highway.
  - A home with late students shows "N students can't reach a school in time" (debug adds "(T tiles away with traffic)"). N counts residents × `share` (0.2) × the share late.
  - The jam line names students and university students ("students heading to the school north"). The traffic legend lists School and University.

## Lab (2026-12-07)

Over 60 days, students off → on:

| City | Education (homes) | Levels | Homes with late students | Income a day | Students in the 50 worst jams |
|---|---|---|---|---|---|
| golden-1 (35k, 28 schools) | 243.3 → 243.2 | 3.097 → 3.098 | 0.9% | −1.0% | none (worst school road is #164, load 0.77) |
| fullcity (49k, 21 schools, university) | 255 → 254.3 | unchanged | 3.8% | −0.55% | none (university entrance is #57, load 1.07) |
| gen-s1-t20000 (jammed: 390 tiles over capacity) | 254 → 235 | 2.951 → 2.944 | 51% | −1.9% | none |
| gen-suburban-s2-t20000 (sprawl, 740 over capacity) | 241 → 183 | 2.874 → 2.868 | 71% | −3.7% | none |

- **The university on fullcity** takes 117 of 200 seats: 37 from the city, 60 by rail (its two rail points) and 20 by highway. No lab city has an open freeway point yet; freeway students start on the freeway like commuters (`ON_FREEWAY`).
- **The fix, playtested:**
  - On gen-s1-t20000, 3 new schools where the late homes cluster raise the late homes' education from 191 to 212, and late homes fall from 51% to 45%.
  - On gen-suburban-s2-t20000, 4 new schools raise the late homes' education from 169 to 183. That suburb is spread too thin for four schools to fix it.
  - Both recover within 5–10 game days, about 1–2 real minutes at 1×.
- **Tick cost on fullcity**, measured one run at a time over 20 days: 9.1 → 9.8 ms a tick (the traffic system 2.2 → 2.75 ms, education +0.05 ms).
  - Finding: the first runs cost 3–4 ms more. With students on, the input hash changed every pass, so a traffic pass ran every day instead of being skipped once settled.
  - The cause: one attraction's onward shopping trips, rounded to whole trips from the last pass, flipped 11 ↔ 12 every pass.
  - The fix, in `leisureTraffic.ts` `steadyOnward`: keep the last whole number while the raw value stays within a trip of it. That weakness was already in shipped play: any city whose attraction sits on a half could hit it. Golden fingerprint unchanged.

## Not done

- Time of day: the traffic pass is one daily picture, so the morning rush is not separate from the rest of the day.
- A tuning pass after the owner has played it with `?debug=true`.
