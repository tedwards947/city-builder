# Events: the plan for 1.1

*Status: **all three events are live (1.1, released 2026-12-29).** Approved by the owner, 2026-12-25 ("love this"); what follows is the plan as written then. Every number is a placeholder for ENGINEER 3 to tune. This replaces LATE_GAME_DESIGN.md §2 and EXPANSION_DESIGN.md §3–4 for 1.1; their other events wait.*

**Goal:** give a growing city something big to aim for, and make the traffic and transit the player already built matter on one exciting day.

| Event | Unlocks | The puzzle | Prepare | The event itself |
|---|---|---|---|---|
| **County fair** | 20k (City) | Bring one crowd to one place | 30 game days (2 min at 1×) | 3 busy days, each bigger than the last, about 7 min |
| **Marathon** | 50k (Big City) | Keep the city moving with roads closed | 60 game days (4 min) | 2 waves, about 5 min |
| **The Herculean Games** | 100k (Metropolis) | Build venues, then move huge crowds around the whole city | 1 game year (24 min) | 4 sessions, about 14 min |

Times are at 1×; at 3× they take a third as long.

## Rules every event shares
1. **Always the player's choice.** A card says the event is available. Ignoring it costs nothing, and the offer stays open.
2. **A bid always wins.** It costs money and political capital (PC). Waiting is never punished, and nobody loses a bid to a dice roll.
3. **One event at a time.** Ordinary stadium games pause while one is running.
4. **A card in the request log** shows the time left, each target and its progress. During the event it shows a live score: visitors in, residents stuck.
5. **Room to react.** Events have several busy days with breaks between them, so the player can see a jam, fix it and do better the next day.
6. **Scored on the city, not the seats:** mostly on how many residents are stuck (as a share of the population) and how long the streets near the venue are jammed. Filling the venue is only a minimum, because venues fill however bad the traffic is: only visitors with a seat travel (#1029). Gold, silver or bronze, and bronze must be within a careless player's reach.
7. **It always goes ahead, and it's never game over.** A bad event pays less and gets a cheeky headline. It never destroys anything.
8. **Everything built stays useful** afterwards.
9. **Costs grow with the city,** so they still matter to a rich one. PC is the main price. **Event PC can go over the cap** (the usual fade above the cap applies), so a city with full PC still gets its reward.
10. **Each event leaves a bonus for good** (owner, 2026-12-26: 90 days is about 6 real minutes, so the old prize was barely noticed). It comes from the city's **best** medal in that event: running it again can raise it, never lower it, and a called-off event changes nothing. Repeats never stack; different events add up. The short boom after an event still runs first, and the bigger of the two counts while it does, so nobody gets less than before. A finished event in an older save counts from its last medal.
11. **Saved with the city,** in the middle of an event too. Nothing in the practice town.

## 1. County fair (20k)
*Small and friendly. It teaches bidding, targets and crowds.*

- **Bid:** $25k or $1.50 per resident, whichever is more, and 10% of the PC cap.
- **Build:** a fairground, 6×6, anywhere on a road. No power or water needed.
- **Get ready:** connect it well. A station within 6 tiles lets visitors walk in, as at the stadium. A good avenue works too. (The older draft asked for bus stops and parking lots; the game has neither.)
- **Start when ready:** 30 game days to open it (the owner, after playing it). It's a deadline, not a wait: once the fairground is built the player can open the fair whenever they like. If the city has no open 6×6 spot by a road, the card says so before the bid.
- **Fair days:** three busy days of about 100 seconds each, with 50-second breaks. Each day is bigger than the last (1×, 1.5×, 2×): day 1 is comfortable, day 2 shows a jam, and day 3 costs the medal unless the player used the breaks to fix it. During a break the card says how many are coming next, and before the bid it shows the final day's size. Day 1 grows gently with the city: about 300 at 20k, 420 at 40k, 730 at 100k and 1,200 at 235k, so day 3 is 2,400 there.
- **Reward:** PC (gold 30% of the cap, bronze 10%), more visitor spending for 120 days, and higher land value nearby for the same time.
- **For good,** from the best fair medal: **political capital earned every day +6%** (gold), +4% (silver), +2% (bronze). It raises the daily passive gain only, not one-off payments, and the cap doesn't change. A small extra: land value **+15 / +10 / +5** within 16 tiles of the fairground while it stands. Demolish the fairground and the lift goes, and comes back with a new one; the PC bonus belongs to the medal and stays. (ENG3's 2-year runs: a land lift alone changed no growth and almost no income, so PC is the prize.)
- **Afterwards:** the fairground is a park. It can host again a year later for just the bid. Repeat fairs pay half the PC, so it isn't a PC farm.

## 2. Marathon (50k)
*A puzzle about reading your own city: where should the finish line go? It needs no new buildings. Revised 2026-12-26 after test races in five cities; the owner approved building this version and, after playing it, shipped it to every player from 50k (2026-12-27). How it works in detail: docs/MARATHON_DESIGN.md.*

- **Start:** 10% of the PC cap, and the player **draws the route** (owner, 2026-12-26: "i'd actually maybe like the player to pick a route"): tap points on the roads, and the game joins them along the streets and closes the loop. A **Suggest a route** button is there for anyone who doesn't want to draw.
- **Length** follows from the drawing: short, medium or long, shown live, with a minimum and a maximum. Length alone doesn't change the prize: in test races a long route was no harder than a short one. Busy roads raise it (how busy the route's roads are per tile, against the city's average main road).
- **Scenery** changes the prize, shown live: parks, landmarks, the stadium and the waterfront raise it; industry lowers it. Real marathons avoid factories, and so do suggested routes.
- **The finish line:** the player **drags it to anywhere along the route**, free, while preparing and again in the break. Most of the crowd heads there, so a spot that's hard to reach jams the streets around it.
- **The game shows what a spot is like before the player commits:** which train stations are close enough to help, and a warning when too few people could reach it.
- **Get ready:** 60 days with the route drawn on the map.
- **Race day:** two waves of about 2 minutes with a break of about a minute. See how the first wave went, move the finish or build something nearby, and do better in the second.
- **The medal is how badly the crowd jams,** as long as enough spectators get in.
- **Shown, but not judged:** residents held up, and cars crossing the route. In the tests almost nothing affordable changed them, so they made some routes impossible to win.
- **Marshals let cars across, slowly.** The route is never a wall.
- **Fair to residents:** nothing loses power, water, cover or its road, and nothing is abandoned or loses growth because of the race.
- **Smaller cities get a smaller crowd,** so 50k is playable. If that doesn't work, the unlock moves to about 80k.
- **Reward:** PC like the fair's, times the route's prize (busy roads × scenery, at most ×2), and more visitor spending for a while.
- **For good,** from the best marathon medal: **people spend more in shops across the city, visitors too**: +25% (gold), +15% (silver), +7% (bronze) on shop tax and visitor spending. That adds about 4.5%, 2.7% and 1.2% to a city's income in 2-year runs. A struggling city stays struggling. The route itself doesn't stay on the map (owner).
- **Again:** once a game year.

## 3. The Herculean Games (100k)
*The big one, and the reason to plan land and transit an hour ahead.*

**The bid:** 30% of the PC cap, plus about $20 per resident ($2M at 100k, $3M at 150k).

**Build within 1 game year** (24 minutes at 1×; the owner, 2026-12-28: rules in docs/GAMES_DESIGN.md). The player can open the Games as soon as every venue stands and the village is ready:

| Venue | Size | Used for | Afterwards |
|---|---|---|---|
| Main stadium | 6×6 | Opening and closing. **The city's football stadium counts,** if it has one | Football stadium |
| Aquatics center | 5×4 | Swimming | A big public pool (leisure) |
| Arena | 4×4 | Gymnastics, basketball | An arena (leisure) that changes for variety: concert, theatre, sports, empty, about 5 game days (20 s at 1×) each. Looks only (owner, 2026-12-26) |
| Athletes' village | 8×6 | Athletes' homes; needs power, water and services | **A new neighborhood of about 5,000 residents** |

The venues also cost money to build and run, and that is the real price of the Games: about 30–45 days of a city's gross income in all, as a first guess. (The bid alone is only 8–11 days.) ENG3 sets each one's cost and upkeep.

The village's 5,000 residents are a set figure for a special building, like the Garden Tower's 5,000 on 3×3, not ordinary lots.

The new venues need about 84 tiles of land. That means annexing a plot or clearing old blocks.

**The choice that matters:** put the venues together and one line serves them all, but every crowd lands on the same streets. Spread them out and the crowds spread too, but each venue needs its own station.

**The Games:** four sessions of about 2½ minutes, with breaks of about 80 seconds.
1. **Opening ceremony:** the main stadium.
2. **Swimming and gymnastics:** two crowds in two places at once.
3. **Finals:** the same two, bigger, with visitors arriving by freeway, rail and air.
4. **Closing ceremony:** the main stadium, at its busiest.

The bigger sessions add visitors arriving from outside the city by rail, freeway and air. Crowds (owner, 2026-12-28): the opening is 0.7 × the stadium's own seats, then ×1.1, ×1.65 and ×2 of that, the middle two split 55/45 between the pool and the arena (at 100k: 875, 960, 1,445, 1,750).

**In each break** the player can move the next session's tickets between the pool and the arena, up to 80/20, when exactly one of them has a station and they don't share streets (only then can it win anything; otherwise the card says why). Trains lift at most half of a jam.

Crowds grow with the city, so a 150k city gets a harder Games than a 100k one.

**Medals:** each session earns gold (3 points), silver (2) or bronze (1), and they add up to the city's result: gold needs 11 points or more (at most one silver), silver 6 or more.

**Reward:**
- A **permanent monument** only host cities can have: a small domed temple like Rome's Pantheon, with a gold, silver or bronze dome to match the result.
- A large PC payout, and a tourism boom for a game year.
- A land value lift around each venue for the boom, and for good around the monument: 30, 45 or 60 by medal (docs/GAMES_DESIGN.md rule 9). More airport traffic for good: the airport's passengers and arrivals ×1.1, ×1.2 or ×1.35 by medal, for any airport, then or later.
- The village becomes a real neighborhood, and the pool and arena stay.
- A line in the city's history: "Host of the 1919 Herculean Games".

**If it isn't ready, all or nothing** (owner, 2026-12-28): every venue and the village must stand and be ready. If anything isn't by the deadline, the Games are called off, with no medal or prize, and the bid isn't refunded; the buildings stay. The card shows what each venue still lacks and the days left.

**Again:** after 4 game years (about 1½ hours), and after a call-off too (`calledOffDays`; the owner, 2026-12-28: "as in real life"). The pool and arena can be reused; a new village is needed.

### Building the Games (started 2026-12-27)
Everything stayed behind `?debug=true` until the owner had played it. **Live for everyone since 2026-12-29 (1.1).**

**What the fair and the marathon taught us:**
- The owner "mostly just watched" the first fair. Every break must give the player something worth fixing, and say what comes next.
- Preparation is a deadline, not a wait: once everything is built, the player can open the Games.
- They must be winnable by roads alone, and with trains gold must not come free.
- A player watching one venue misses the other. The card must say which venue is in trouble, and take the player there.
- Look for ways to cheat a medal by editing the city mid-session (the marathon had one).

**Stages:**
| Stage | What | Who | Size |
|---|---|---|---|
| 1a | **Venues:** aquatics center, arena, village and monument as real buildings that can be placed, saved, bulldozed and undone. Debug only | ENGINE | M |
| 1b | **Rules on paper, then a test:** one page (docs/GAMES_DESIGN.md) and quick runs on several cities. Are two crowds in two places fun and fair? | ENG3 | M |
| 1c | **One way to draw things in front of buildings** (health check, item 3), before any of this art goes in | GRAPHICS | M |
| 2 | **The event:** bid, four sessions, scores, medals, rewards. Then the card, result and tips | ENG3; ENG2 | L; M |
| 2 | **The art goes in,** with crowds at each venue | GRAPHICS | M |
| 3 | **The owner plays it.** Then tuning, translations, phone checks, CITY-ONCALL's review and launch | all | M |

**The Games' bonus for good** (owner, 2026-12-28): the monument's land value lift, with more airport traffic to follow once it is measured (docs/GAMES_DESIGN.md rule 9). The fair raises daily PC and the marathon raises shop spending.

## What it needs
| Piece | Who | Size |
|---|---|---|
| **Landmark fix:** people travel further to work and shop at a landmark, up to what its roads can carry. Not needed by the events, but it comes first because it changes the same traffic code | Engine, ENG3 | M |
| **Shared event system:** bid, card, targets, score, save, and crowds at more than one place at once (today only the stadium can have one) | ENG3; engine reviews | L |
| **County fair** on top of it | ENG3; graphics (fairground) | M |
| **Marathon:** suggested routes, closed roads, detours | ENG3; graphics (runners, barriers) | M |
| **The Games:** three new venues, sessions, medals, conversions, monument | ENG3; engine; graphics | L |
| Tuning, on cities of 20k to 270k | ENG3 | M |
| Chinese and Japanese, phone checks | HAIKU, ENG2 | S each |

**Art:** a fairground, an aquatics center, an arena, the village (before and after) and a monument. Placeholders first. The owner picks a mock-up, then approves the painted art in the game. **No paid images without the owner's OK for each batch.**

## Build order
1. Landmark fix, then the shared event system.
2. **County fair. The owner plays it** before anything else is built on top.
3. Marathon. The owner plays it.
4. The Games, starting with placeholder venues. The owner plays it, then the art goes in.

Now that other people play the live game, each event stays behind `?debug=true` until the owner approves it (`BigEventDef.debugOnly`). The fair shipped to everyone on 2026-12-25, the marathon on 2026-12-27 and the Herculean Games on 2026-12-29 (1.1): no event is behind it now.

## What to check early
- **Several crowds at once:** use one shared event market with doors at every venue, not one market per venue. ENG3's estimate: 2–3 crowds then cost about the same as one (0.1 ms a tick), while a market each risks a stutter on a MacBook Air. Visitors then go to the nearest venue with room, which is fine.
- **Rail fares:** only the stadium charges the $2.50 game-day fare, at its own football games. Event venues don't, or one cheap station beside each would pay for everything.
- **Venues packed together** put every crowd on the same streets. That should be hard, but bronze must still be possible.
- **Closed roads** must not break fire cover, deliveries or the abandonment rules.
- **The practice:** can a player who did well at the fair guess what the Games will ask?

## Not in 1.1
The festival, World Expo, company HQ, farmers market, heatwave and other disasters, and "city fame". The shared system is built so they can be added later.

## Decided (owner, 2026-12-25)
1. **The name is the Herculean Games**: in Greek myth, Hercules founded the original games at Olympia. "Olympics", the rings and the torch are protected trademarks and this is a public game, so never use them, or "Olympic", "Olympian" or "Olympiad", in the game or its code. In code it is `games`. No trademark search has been done on the new name.
2. **The look is ancient Greece and Rome:** laurel wreaths for medals, marble columns at the venues, a bronze bowl lit at the opening ceremony (not a torch), and the domed monument.
3. **Marathon routes:** the game suggests three (PM's pick; the owner approved the plan with it).
4. **Who builds:** longer jobs go to ENGINEER 3, whose machine keeps running when the owner's laptop is closed.
