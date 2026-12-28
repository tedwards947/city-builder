# The Herculean Games: rules (stage 1b)

**Status: rules 1–8 and the village rule approved by the owner, 2026-12-28; the same day the owner made rule 6 all or nothing and chose rule 9 (the monument's land lift, with airport traffic still to be proposed).** The numbers can still be tuned; in code they live in `balance.ts` (`BALANCE.games`).

*Draft for the owner, from ENG3's stand-in runs, 2026-12-27. Plan: EVENTS_DESIGN.md §3. Kind `games`.*

**How it was tested:** 112 Games on 100k, 123k (with rail), 126k and 267k cities. The city's football stadium (built if missing) plus two 6×6 stand-in venues: together (9–22 tiles from the stadium) or apart (30–220 tiles), with and without rail, beside a station or not, with streets widened before the Games or in a break. One crowd market for all venues; each venue judged on its own. Probe: `src/balance/gamesProbe.ts` (local scratch, not in the repo).

## What the runs say
| Setup | Result | What the player sees |
|---|---|---|
| Rail city, venues beside existing stations, apart, crowd = stadium seats | **Gold** (G G G S): 60–73% walk in, jam 1–13% | Gold just for siting by the line |
| Same, with walkers lifting at most half the jam | Silver (S G G B) | The stadium's streets still matter |
| Same city, roads only | Bronze: the stadium fills only 61–85% | Streets solid at every venue |
| 126k, roads only, apart, crowd ×0.6–0.8 | **Silver** (B S S B at ×0.7) | Two different jams; the closing costs the medal (3.5% stuck) |
| 126k, roads only, together, any crowd | Bronze: the arena fills only 54–67% | One crowd blocks the other's streets |
| 100k generated city (thin grid), any crowd | Bronze: 1–7% of residents stuck | Hopeless without real preparation |
| Streets near the worse venue widened in a break | 0–7 points less jam, no medal changed | "I did something and nothing happened" |
| Tickets moved toward the calmer venue in a break (70/30) | The jam moves (49/36 → 26/54); stuck −30 to −45% on a jammed city; no medal gained on a coping one | The change shows in the very next session |

## The rules
1. **Crowds:** base = 0.7 × the stadium's seats (0.875% of residents), with sessions ×1, ×1.1, ×1.65 and ×2, split 55/45 between aquatics and arena. At the stadium's full size, roads gave bronze everywhere; ×0.7 gives silver on a well-laid 126k city by road.

   | City | Opening | Swimming + gymnastics | Finals | Closing |
   |---|---|---|---|---|
   | 100k | 875 | 960 (530 + 430) | 1,445 (795 + 650) | 1,750 |
   | 150k | 1,310 | 1,445 (795 + 650) | 2,165 (1,190 + 975) | 2,625 |
   | 235k | 2,055 | 2,260 (1,245 + 1,015) | 3,395 (1,865 + 1,530) | 4,110 |

2. **Trains don't make gold free:** walkers lift at most half the jam (at the fair they can lift all of it). Tested on the rail city: G G G S became S G G B.
3. **Medals add up, and gold takes four good sessions:** gold 3, silver 2, bronze 1; **gold needs 11 points or more** (at most one silver), **silver 6 or more**, bronze anything less. With the fair's averaging, G G G B (10 points) is gold. That was the rail city at ×0.7 with the half cap, so gold came from three easy sessions. Under this rule it's silver, and gold needs the closing handled too. Roads only at ×0.7 (B S S B, 6 points) stays silver.
4. **Two venues, one score:** each venue's jam counts its own streets (8 tiles, gates as one tile), and the session's jam is the two weighted by crowd. Every venue must reach the fill minimum. Residents stuck are counted once, city-wide: a home stuck by either crowd counts once. Thresholds as at the fair.
5. **The break lever is a ticket split:** in each break, the player moves the next session's tickets between the two venues (up to 80/20), like dragging the marathon's finish. It spreads a jam rather than removing it, so it rescues a bad session, not a good one. **Building in a break counts too** (stage 2 runs on the real venues, 2026-12-28): a new station beside the pool on a line already there took 24% of its crowd off the roads in the very next session, and turned the rail city's silver (G G S B) into gold (G G G S), apart or sited by the line. Wider streets in a break moved the jam a few points only. The card hints at a station in the break.
   **When the split works** (runs on the real venues, 2026-12-28, the finals at 55/45, 65/35 and 80/20 each way). Moving tickets off a venue lowers its jam wherever the two venues are apart: on the rail city, 80/20 to the pool took the arena from 20% to 4%. It wins a medal only when one venue copes better than the other. With the pool by a station and the arena without one, 65/35 or 80/20 toward the pool turned the finals and the whole Games from silver into gold; 80/20 the wrong way made the finals bronze. With both venues equally placed it won no medal in 12 runs. **No split where the venues share streets:** each venue's jam is measured on its own 8-tile ring, so two venues side by side measure the same streets and cars. On the rail city, 8 tiles apart, both read 61% at every split. On golden-1, 12 apart, 80/20 away from the pool took its jam from 5% to 22%. So the split is off, and the card says why, when the two venues share at least a quarter of the smaller one's ring (`splitShared`). Side-by-side pairs share 65–71%; the closest apart layout tested shares 20%. **And only where exactly one venue has a station** within walking distance (PM, 2026-12-28): equally placed venues won nothing, so there the control could only make the jam worse. The card points toward the venue with the station (`splitToward`). If the player builds the second station in the break after choosing, the next session goes back to 55/45.
6. **All or nothing** (owner, 2026-12-28; this replaces "a medal less per missing venue"). The Games open only when the stadium, the pool, the arena and the village all stand and are ready (the village needs power, water, sewage, services and a road). If anything is missing or not ready at the deadline, the Games are called off: no sessions, no medal, no prize, and the bid isn't refunded. The buildings stay. Finding room is the player's problem: bulldoze (which is why PC matters) or fill in water. So that no one loses a bid by surprise, the card shows what each venue and the village still lack and the days left. After a call-off the next bid waits `calledOffDays`, 1,440 days (four game years, about 96 minutes at 1×) for now. That is the same as after a held Games; the owner is deciding whether it should be shorter. Once the sessions have begun, the old rules hold: a venue lost mid-session makes that session bronze, and a village that stops being ready costs a medal from the next session on.
7. **Locks from Start to the end:** all three venues and their gate roads, for the whole Games rather than per session. Otherwise bulldozing a weak venue before its session would turn its bronze into a skip. Stations and other roads aren't held: a new one helps from the next pass (a station built in a break won a medal in the runs), and removing one only hurts. Pool and arena visits pause during sessions, since they'd use the same gates, and run in the breaks.
8. **Preparation: 1 game year (24 min), not 2,** with Open available as soon as every venue stands and the village is ready; the deadline opens them if everything is ready, and otherwise calls them off (rule 6). Building takes minutes, and the venues' cost (30–45 days of income) is about 2–3 minutes at 1×. A 48-minute deadline would only block the fair and the marathon (one event at a time) for no gain.
9. **For good: the monument lifts land value round it** (owner, 2026-12-28). Its bonus and radius go with the best medal: 30 over 6 tiles (bronze), 45 over 12 (silver), 60 over 16 (gold). It has no upkeep, so even a bronze one never costs more than it brings. Measured over two game years on the rail city: $50–200 a day at bronze, about +1% of income at silver, +2–2.7% at gold. The monument can be moved; the lift follows it. **More airport traffic** is the second part, "to start": a proposal with sizes is going to the owner, and it waits for an airport built later and gives nothing without one. Earlier options, for the record: residential demand +2/4/6% (not run); the pool and arena kept busy (+0.6–0.8% of income); a larger PC cap (needs care, because PC costs scale with the cap).

## Tick cost
I measured no extra cost: two venues share the one crowd market. Per tick, a two-venue session against an ordinary tick (in the dev loader, so slower than the game): 126k 45–70 ms vs 50–60 ms; 267k 115–160 ms vs 135–170 ms.

## Not answered yet
- **Together with a station:** on the rail city, no 6×6 fitted within a station's reach near the stadium. The real venues (5×4, 4×4) are smaller, so this needs re-running on them.
- **235k:** the 267k test city is generated and spread out. Most of its homes are beyond the crowd's travel limit, so its venues filled only 8–35%. The PM's run on the owner's 235k city should set the 235k row.
- **Visitors from outside** (by rail, freeway and air in the finals and closing): left at a fixed 100, to tune with the real venues.
