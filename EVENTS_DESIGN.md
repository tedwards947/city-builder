# Events: the plan for 1.1

*Status: approved by the owner, 2026-12-25 ("love this"). Nothing is built yet. Every number is a placeholder for ENGINEER 3 to tune. This replaces LATE_GAME_DESIGN.md §2 and EXPANSION_DESIGN.md §3–4 for 1.1; their other events wait.*

**Goal:** give a growing city something big to aim for, and make the traffic and transit the player already built matter on one exciting day.

| Event | Unlocks | The puzzle | Prepare | The event itself |
|---|---|---|---|---|
| **County fair** | 20k (City) | Bring one crowd to one place | 1 game year (24 min at 1×) | 3 busy days, about 7 min |
| **Marathon** | 50k (Big City) | Keep the city moving with roads closed | 60 game days (4 min) | 1 race, about 2 min |
| **The Herculean Games** | 100k (Metropolis) | Build venues, then move huge crowds around the whole city | 2 game years (48 min) | 4 sessions, about 14 min |

Times are at 1×; at 3× they take a third as long.

## Rules every event shares
1. **Always the player's choice.** A card says the event is available. Ignoring it costs nothing, and the offer stays open.
2. **A bid always wins.** It costs money and political capital (PC). Waiting is never punished, and nobody loses a bid to a dice roll.
3. **One event at a time.** Ordinary stadium games pause while one is running.
4. **A card in the request log** shows the time left, each target and its progress. During the event it shows a live score: visitors in, residents stuck.
5. **Room to react.** Events have several busy days with breaks between them, so the player can see a jam, fix it and do better the next day.
6. **Scored on the city:** the share of visitors who get there, and how many residents are stuck. Gold, silver or bronze. A full venue in a jammed city isn't gold.
7. **It always goes ahead, and it's never game over.** A bad event pays less and gets a cheeky headline. It never destroys anything.
8. **Everything built stays useful** afterwards.
9. **Costs grow with the city,** so they still matter to a rich one. PC is the main price.
10. **Saved with the city,** in the middle of an event too. Nothing in the practice town.

## 1. County fair (20k)
*Small and friendly. It teaches bidding, targets and crowds.*

- **Bid:** $25k and 10% of the PC cap.
- **Build:** a fairground, 6×6, anywhere on a road. No power or water needed.
- **Get ready:** connect it well. A station within 6 tiles lets visitors walk in, as at the stadium. A good avenue works too. (The older draft asked for bus stops and parking lots; the game has neither.)
- **Fair days:** three busy days of about 100 seconds each, with 50-second breaks.
- **Reward:** PC (gold 30% of the cap, bronze 10%), more visitor spending for 120 days, and higher land value nearby for the same time.
- **Afterwards:** the fairground is a park. It can host again a year later for just the bid.

## 2. Marathon (50k)
*A new kind of puzzle: the obstacle is the event. It needs no new buildings.*

- **Start:** 10% of the PC cap, and the player picks one of **three routes** the game suggests: short, medium or long. A longer route is harder and pays more.
- **Get ready:** 60 days with the route drawn on the map, to add a detour, a bridge or a rail link.
- **Race day:** the route closes to cars for about 2 minutes. Runners fill it and spectators travel to it. Trains, freeways and roads that pass over or under stay open.
- **Fair to residents:** buildings on the route keep their power, water and services, and none is abandoned because of the race. Fire engines may cross.
- **Reward:** PC, money, and busy shops along the route for a while.
- **Again:** once a game year.

## 3. The Herculean Games (100k)
*The big one, and the reason to plan land and transit an hour ahead.*

**The bid:** 30% of the PC cap, plus about $20 per resident ($2M at 100k, $3M at 150k).

**Build within 2 game years:**

| Venue | Size | Used for | Afterwards |
|---|---|---|---|
| Main stadium | 6×6 | Opening and closing. **The city's football stadium counts,** if it has one | Football stadium |
| Aquatics center | 5×4 | Swimming | A big public pool (leisure) |
| Arena | 4×4 | Gymnastics, basketball | A concert arena (leisure) |
| Athletes' village | 8×6 | Athletes' homes; needs power, water and services | **A new neighborhood of about 5,000 residents** |

The new venues need about 84 tiles of land. That means annexing a plot or clearing old blocks.

**The choice that matters:** put the venues together and one line serves them all, but every crowd lands on the same streets. Spread them out and the crowds spread too, but each venue needs its own station.

**The Games:** four sessions of about 2½ minutes, with breaks of about 80 seconds.
1. **Opening ceremony:** the main stadium.
2. **Swimming and gymnastics:** two crowds in two places at once.
3. **Finals:** the same two, bigger, with visitors arriving by freeway, rail and air.
4. **Closing ceremony:** the main stadium, with the biggest crowd of all.

Crowds grow with the city, so a 150k city gets a harder Games than a 100k one.

**Medals:** each session earns gold, silver or bronze, and they add up to the city's result.

**Reward:**
- A **permanent monument** only host cities can have: a small domed temple like Rome's Pantheon, with a gold, silver or bronze dome to match the result.
- A large PC payout, and a tourism boom for a game year.
- A land value lift around each venue.
- The village becomes a real neighborhood, and the pool and arena stay.
- A line in the city's history: "Host of the 1919 Herculean Games".

**If it isn't ready:** a missing venue doesn't cancel the Games. Its sessions move to the main stadium, which gets more crowded, and the best possible result drops one medal per missing venue. With no stadium either, the Games are called off, and the bid isn't refunded.

**Again:** after 4 game years (about 1½ hours). The pool and arena can be reused; a new village is needed.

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

Now that other people play the live game, each event stays behind `?debug=true` until the owner approves it. The fair can ship to everyone before the Games are ready.

## What to check early
- **Three crowds at once on a big city:** the traffic work per tick must stay smooth on a MacBook Air.
- **One busy station can fill a stadium** today (the owner decided against a limit on 2026-12-25). Spread venues should make several stations worthwhile without one; ENG3 checks.
- **Closed roads** must not break fire cover, deliveries or the abandonment rules.
- **The practice:** can a player who did well at the fair guess what the Games will ask?

## Not in 1.1
The festival, World Expo, company HQ, farmers market, heatwave and other disasters, and "city fame". The shared system is built so they can be added later.

## Decided (owner, 2026-12-25)
1. **The name is the Herculean Games**: in Greek myth, Hercules founded the original games at Olympia. "Olympics", the rings and the torch are protected trademarks and this is a public game, so never use them, or "Olympic", "Olympian" or "Olympiad", in the game or its code. In code it is `games`. No trademark search has been done on the new name.
2. **The look is ancient Greece and Rome:** laurel wreaths for medals, marble columns at the venues, a bronze bowl lit at the opening ceremony (not a torch), and the domed monument.
3. **Marathon routes:** the game suggests three (PM's pick; the owner approved the plan with it).
4. **Who builds:** longer jobs go to ENGINEER 3, whose machine keeps running when the owner's laptop is closed.
