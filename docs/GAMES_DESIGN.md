# The Herculean Games: rules (stage 1b)

**Status: rules 1–8 and the village rule approved by the owner, 2026-12-28.** The numbers can still be tuned; in code they live in `balance.ts` (`BALANCE.games`). Rule 9 is still the owner's to pick.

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
6. **Missing venue:** its part of each session is skipped, and the other venue keeps its own share, not the whole crowd. The best result drops one medal per missing venue. With no stadium the Games are called off, with no refund. **The village** (owner, 2026-12-28): it must be ready (power, water, sewage, services and a road) before the player can open the Games; one missing or not ready at the deadline counts as a missing venue. Tested: a missing arena took the 126k city from silver to bronze.
7. **Locks from Start to the end:** all three venues and their gate roads, for the whole Games rather than per session. Otherwise bulldozing a weak venue before its session would turn its bronze into a skip. Stations and other roads aren't held: a new one helps from the next pass (a station built in a break won a medal in the runs), and removing one only hurts. Pool and arena visits pause during sessions, since they'd use the same gates, and run in the breaks.
8. **Preparation: 1 game year (24 min), not 2,** with Open available as soon as every venue stands. Building takes minutes, and the venues' cost (30–45 days of income) is about 2–3 minutes at 1×. A 48-minute deadline would only block the fair and the marathon (one event at a time) for no gain.
9. **For good, something new: more people want to live here.** From the best Games medal, residential demand rises permanently: +6% (gold), +4% (silver), +2% (bronze). The fair gives PC and the marathon spending; this one makes the city grow. It's untested: the owner decides, then I measure it.

## Tick cost
I measured no extra cost: two venues share the one crowd market. Per tick, a two-venue session against an ordinary tick (in the dev loader, so slower than the game): 126k 45–70 ms vs 50–60 ms; 267k 115–160 ms vs 135–170 ms.

## Not answered yet
- **Together with a station:** on the rail city, no 6×6 fitted within a station's reach near the stadium. The real venues (5×4, 4×4) are smaller, so this needs re-running on them.
- **235k:** the 267k test city is generated and spread out. Most of its homes are beyond the crowd's travel limit, so its venues filled only 8–35%. The PM's run on the owner's 235k city should set the 235k row.
- **Visitors from outside** (by rail, freeway and air in the finals and closing): left at a fixed 100, to tune with the real venues.
