# Tutorial: Design (rewrite, 2026-12-24)

*Status: approved by the owner on 2026-12-24, with all three recommended picks (the practice town never becomes a real city; one scripted, harmless fire; annexing is a mention and tips). Being built behind `?tutorial=new`; the old tutorial is what players get until the new one plays from start to finish. It replaces the 2026-11-19 plan; what is kept from it is listed in part 2.*

## 1. The two-minute page

### The idea
The current tutorial is a tour of twelve buttons. A player finishes it knowing where things are, but not why a town grows or what to do when it doesn't.

This one teaches a single habit: **something is wrong → ask the map why → fix it → watch it get better.** That habit is what "I get how this works" means, and it is what lets a player learn everything else alone.

It comes in two halves that use the same card:

1. **A practice town** (6 to 9 minutes). Ten cards on a small fixed map. It is called a practice town from the first card, it can't fail, and it never becomes a real city. The last card's main button is **Start my city**.
2. **The first real city.** The same card comes back as a five-line checklist with no explanations: the player now does from memory what they just practised. Annexing, political capital, requests and jams are each one tip, shown the first time they matter.

A player who skips the practice town still gets the checklist, and each of its lines can be opened to show the sentence the practice town would have taught.

### The cards
English, desktop wording. On a phone "scroll" becomes "pinch", and card 2 adds "then tap ✓" and "with a tool picked, move the map with two fingers".

| # | Card | What the player does and sees | 1× time |
|---|---|---|---|
| 1 | "This is a practice town. Drag to look around, scroll to zoom." | Moves the map. | 0.3 min |
| 2 | "A town starts with streets. Pick Street and draw a few blocks from the highway's end, along the marked tiles." (Owner 2026-12-24: a small grid, so there is room for everything later.) Under it: "Undo takes back anything you build, for a full refund." | Draws along a ghost grid of two blocks (33 tiles; 30 pass the card). The Undo button pulses from the first tile laid until the card changes. | 0.7 |
| 3 | "Pick Residential and paint zones along your street. People build the houses themselves." | Paints lots. Nothing gets built: **the first failure, on purpose.** | 0.5 |
| 4 | "Nothing is being built. Pick Inspect and tap an empty lot to find out why." | The lot says no power and no water. | 0.4 |
| 5 | "No power, no water. Build a power plant, a water tower and a sewage plant, each touching a road." | Three ticks on the card. Houses appear within seconds. | 1.2 |
| 6 | "Press ▶▶ and watch people move in. You can pause at any time and still build." | Residents count up to 30. | 0.7 |
| 7 | "The bars show what the town wants: now, jobs. Zone Commercial near homes and Industrial far from them." | The demand bars move as the zones fill. | 1.0 |
| 8 | "A factory is on fire! Build a fire station near it, touching a road." | **The second failure, on purpose.** One building burns and cannot be destroyed. The station puts it out. | 0.8 |
| 9 | "The fire is out: the color shows what the station covers. Police, schools and hospitals work the same way." | The Fire view is already open (it opens when a station is placed). Button: Next. | 0.2 |
| 10 | "Everything you build costs money every day. Keep the daily total, up top, above zero." | The daily total pulses; it just dropped by the station's upkeep. Button: Next. | 0.2 |
| 10b | "Open Budget to see what your town earns and what it spends. Taxes are set there too." (Owner 2026-12-24.) | Opens the Budget pane; the Budget button pulses. | 0.2 |
| End | "That's how it works: connect, zone, watch, fix. Your own city starts on a small plot, and you annex more land as it grows." | The game is paused. Buttons: **Start my city** (main) and Keep practising. | 0.2 |

**Length:** about 6 minutes with a mouse, 8 to 9 on a phone (estimates, not measured). The old one was 13 cards and about 10 minutes.

**Dimmed buttons** (owner, 2026-12-24): in the practice town, every toolbar button a card has not yet introduced is dimmed. A button brightens when its card arrives and stays bright. Dimmed buttons still work, so nothing is blocked. The first real city has no dimming.

### Then, in the real city
- **The checklist** (same card; one line on a phone, "Next: Homes ▸"): Street from the highway · Homes · Power, water and sewage · Shops and industry · Fire station. Lines tick themselves from the state of the city, in any order. When all five are ticked it says "You're set. Next: save up for more land (open Land)." and goes away for good.
- **Tips, once each, when the thing happens:** first plot and "you can afford a plot" (both exist), first district (exists), first resident request, first political capital charge, first jammed street.

### Left out on purpose
| Left out | Why | Where a player meets it |
|---|---|---|
| Annexing by doing | It first matters 12 to 17 minutes into a real city (36 to 42 for a slow player). Taught in the practice town it would be forgotten by then. | End card, then the existing land hints |
| Political capital | It is held full in the practice town, so nothing there can show it. | Tip at the first charge |
| A traffic jam | **Measured:** a 530-person practice town's busiest street reaches 103 of 255 congestion, far from a jam. A real jam would need a much bigger town or a ready-built neighbourhood. | Tip at the first jam |
| Budget panel and taxes | Both playtests found money is not an early problem. Card 10 is enough. | Found alone |
| Requests | A request card explains itself, and they now come at most every 12 days (48 s). | Tip at the first one |
| Saving | The game saves itself. | Found alone |
| Bulldoze, views, districts, parks, rail, freeways, landmarks, ordinances | A player who has the habit finds these. | Found alone |

### Decisions for the owner (all three approved as recommended, 2026-12-24)
1. **Does the practice town ever become a real city?** Recommended: no. "Keep practising" leaves it a sandbox with its safe rules on and a Start my city button always showing. Today it turns into a normal game, and ENG2 found it then fails by itself (fires, then a healthcare crisis around day 47).
2. **A real fire in the tutorial?** Recommended: yes, one scripted fire that cannot destroy or spread. First fires come about 1 minute into a real city, so this is the drill for the first thing that will go wrong. The cheaper option shows only the red risk area in the Fire view.
3. **Annexing: one tip, or a step?** Recommended: tips only, as above. Teaching it by doing costs one more M (plots on the practice map, a practice price, the Land panel inside the card layout) and about a minute.

---

## 2. What is kept, and what changes

**Kept from the 2026-11-19 plan,** because ENG2's playthrough found all of it still right: goals met by the state of the city; nothing is ever blocked; no step needs anything knocked down; skip a step or leave at any time; a reload resumes the step; the step engine (`src/tutorial/steps.ts`), the card, the toolbar pulse and the map ghost; the tutorial-only rules (money floor, political capital held full, no requests); the 48×48 map.

**Changed:**
- "The city is yours afterwards" is dropped. The owner wants a new city, and the handed-over city was in trouble.
- "The city can't fail" becomes true, because the safe rules never end (decision 1).
- Fires stay off except the one scripted fire (decision 2).
- Cut: the second roads step, the Inspect-a-home step and its changing service, the budget panel step, the traffic view step.
- Added: the empty-lot failure, the fire drill, the ending that leads to a new city, the checklist and three tips in the real city.

**The one alternative worth naming: a ready-built town with problems** (a dark block, a jammed bridge, factories beside homes; about 5 minutes). It shows more failures and nobody falls in love with it. I don't recommend it: the player never starts from empty land, which is the first thing the real city asks of them, and a saved built town drifts every time balance changes, so it needs upkeep that an empty map doesn't.

## 3. The seven questions

**1. What must they understand, and what can they find out alone?**
Must (each is a card): a town starts with a street; you zone and people build; nothing grows without power and water, and a plant must touch a road; the demand bars say what to zone next; industry goes away from homes; services cover an area and cost money; Inspect tells you why. Plus two safety nets said in passing: Undo and pause.
Alone: everything in "left out on purpose".

**2. Order, and how each is taught by doing.** The table in part 1. Each card either asks for one thing whose result shows within seconds, or follows a failure the player has just seen. Only cards 9 and 10 are read-only, and each describes something that changed on screen a moment before.

**3. Failures on purpose.** Two, both certain to happen and both safe:
- *Empty lots* (cards 3 to 5). Checked: on the practice map, zoned homes with no utilities stayed empty for 40 game days (2.7 minutes).
- *A fire* (card 8). The building burns until a station covers it and is never destroyed.

Two more appear only if the player causes them, as a line under the card: a plant not touching a road ("Your power plant isn't touching a road, so it supplies nothing"), and industry within 4 tiles of a home ("Factories this close will pollute those homes. Undo, or see what happens").

**4. Annexing and political capital.** Tips in the first real city (decision 3).

**5. Length, and what a skipper misses.** 6 to 9 minutes. A skipper misses the two failures and the practice; they still get the checklist with its openable lines and every tip.

**6. The ending and the first five minutes.** The end card pauses the game. **Start my city** opens the New city dialog with its defaults; naming a city is the first act of owning one. In the new city:
- 0:00: the existing "Your first plot" hint, and the checklist.
- 0 to 2 min: street, homes and utilities tick off. First residents arrive at about 0.5 min.
- About 1 min: the first fire is likely. The player has done this once already.
- 2 to 5 min: shops, industry and the fire station tick off. The checklist says its last line and goes.
- 12 to 17 min: the existing "You can afford a plot" message.

**7. The map.** The owner does not need to build one. The placeholder made by `src/gen/tutorialMap.ts` already has everything the ten cards need, and the probe town of 530 people fitted in its open band. If the owner wants it prettier, the map needs only these, and the steps keep working:
- 48×48, with a highway that comes in from an edge and ends on land;
- flat, treeless land for at least 30 tiles ahead of the highway's end and 9 tiles either side;
- no water inside that band;
- optionally a Focus marker labelled "power" for the suggested plant spot.

To make one: `?debug=true`, Menu → New city → "Tutorial 48×48", paint, Menu → Save → save to file, and replace `public/tutorial/tutorial.citysave.json`.

## 4. Each step: the check, and what happens otherwise

All checks read the city, run a few times a second, and pass at once if already met. Steps never go backwards.

| # | Passes when | If the player does something else |
|---|---|---|
| 1 look | The view has been panned or zoomed (either, not both). | Picking any tool also passes it. |
| 2 street | 30 street or avenue tiles joined to the highway. | A street joined to nothing: line "Join your street to the highway's end." |
| 3 homes | 12 Residential tiles beside a road. | Zoned away from a road: line "Lots must be beside a road." |
| 4 why | An empty Residential lot has been inspected. Also passes if power and water already reach the lots (the impatient player who built plants first). | – |
| 5 utilities | 12 of those lots have power, water and sewage. The card ticks each of the three. | A plant with no road beside it: the line above, naming the plant. |
| 6 grow | 30 residents. | Paused for more than 10 s on this card: line "Press ▶ to let time run." |
| 7 jobs | 8 Commercial and 8 Industrial tiles, anywhere. | Industry within 4 tiles of a home: the pollution line. It does not block. |
| 8 fire | A fire station covers the burning building. If nothing is burning, a station that covers any building. A station built earlier passes it at once and no fire is started. | No free tile beside a road near the fire: line "Draw a short street if you need room." Skip step puts the fire out. |
| 9 cover | Next is pressed. | – |
| 10 money | Next is pressed. | – |
| End | A button is pressed. | Closing the tab: a reload shows the end card again. |

**The fire (card 8).** On entering the step, one grown lot is set alight: industry if any has grown, else a shop, else a home. While the tutorial is running a burning tile is never damaged and never spreads. On a reload the step relights it if nothing is burning and no station covers it. Outside the tutorial nothing changes.

**Dimmed buttons.** A dimmed button looks quieter but is never disabled: a tap picks the tool as usual. This keeps "nothing is ever blocked" true, and it differs from a locked button, which keeps its lock. In the practice town the bright set is the buttons the cards so far have pointed at (Street, Residential, Inspect, the three utilities, the speed buttons, Commercial, Industrial, Fire station), plus Undo, the Menu and the camera. The first real city has no dimming (owner, 2026-12-24). On a phone the same applies to the items inside each toolbar menu, and a menu is bright if any item in it is.

**Skip and leave.** Every card keeps Skip step. "Leave tutorial" becomes "Skip tutorial" and goes to the end card, so every way out offers Start my city.

**Saving.** The practice town gets its own save slot, so starting it no longer replaces the player's city, and a reload resumes it. (Today the title screen warns "This one will be replaced unless you've saved it.")

**The checklist.** A second step list in the same engine, shown all at once instead of one at a time. Shown in the first city made after this ships, until all five lines are ticked or it is closed; remembered in `localStorage`, like `concretta.tutorialDone`. A line is ticked by: 10 road tiles joined to the highway; 12 Residential tiles; 12 lots with all three utilities; 8 Commercial and 8 Industrial tiles; a fire station covering a building.

**The three new tips** (draft copy; ENG3 to confirm the facts in each):
- First request: "A resident is asking for something. Meeting a request earns political capital."
- First charge: "That cost political capital (◆): people living nearby object. It refills over time."
- First jam: "A street is jammed. The Traffic view shows where; an avenue carries four times as much."

The game already shows at most two messages at once.

## 5. Trying to break it

**The impatient player.** Builds plants before reading: card 4 passes by itself. Runs at top speed: every check is on state, so cards cannot be missed. Ignores the fire: the building burns harmlessly and Skip step puts it out. Wants out: Skip tutorial lands on Start my city, one tap from a real game. Skips everything from the title screen: gets the checklist.

**The player who has never seen a city builder.** Cards use the words on the buttons (Residential, Commercial, Industrial, Street), fixing ENG2's "homes" against "Residential". "Touching a road" is backed by the game's own warning when a plant is placed away from one. The weak points: card 4 works only if Inspect on an empty lot says "no power, no water" plainly (the game has a "No power" lot status; whether the card for an empty lot shows it must be checked first, and fixed if not); and "the bars" in card 7 means nothing until the pulse shows which bars.

**The phone player.** Every card is two sentences or fewer before the touch additions; only card 2 carries the ✓ and two-finger notes. ENG2's fixes (#998, #1000, #1001) keep the card clear of what it points at. The fire has no clock, so slow placing costs nothing. The checklist is one line. Risks left: card 5 asks for three buildings from one menu, and the card must stay clear of that menu; card 2 on a phone is the longest card and needs the owner's eye.

**A reload** at any point resumes the same card, including mid-fire and on the end card.

## 6. Build plan

| Who | What | Size |
|---|---|---|
| Engine | New step list with its checks, lines and progress; the scripted fire and its no-damage rule; safe rules that outlast the last card; the checklist's step list; unit tests and the scripted run from first card to last. | M |
| ENG2 | Card: a Next button, lines under the copy, the end card's two buttons leading to New city; "Skip tutorial"; the practice town's own save slot. | M |
| ENG2 | The checklist card in the real city, with its one-line phone form and openable lines. | M |
| ENG2, Graphics | Dimmed toolbar buttons: the look (graphics), and which are bright in the practice town (ENG2; the list comes from the step list). | S |
| ENG2 | Three first-time tips. Check that Inspect on an empty lot names what is missing. | S |
| Graphics | An arrow or pulse on the burning building; the checklist's look; check the empty-lot status can be seen at phone zoom. | S |
| HAIKU1, then CITY-ONCALL | Chinese and Japanese for about 35 strings, with a check of the batch. | S |
| ENG3 | Confirm on the map: the fire always has something to burn; the money floor is never reached in a normal run. | S |
| Owner | The copy, the three decisions, and one run on a real phone. | – |

Order: engine first (the cards can be played with the current card as soon as the step list lands), then ENG2's card work and the checklist side by side, then strings.

## 7. Testing with someone who has never played

Before people: ENG2 replays it with real clicks on desktop and with touch at 375×667, and CITY-ONCALL in Chinese and Japanese.

Then three to five people, at least one on a real phone and at least one who has never played a city builder. Nobody helps them. Watch or record.

- **Measure:** time on each card; every skip; any card where they stop for more than 60 seconds.
- **Then, without a word,** let them start their own city and watch five minutes.
- **Ask afterwards:** "What does a town need to grow?" and "A block stays empty. What do you do?"

It passes if four of five finish the practice town in under 10 minutes, four of five reach 200 residents with a fire station in their own city inside 5 minutes, and the answer to the second question is some form of "tap it and look".

## 8. Checked for this design
A scratch run on the practice map with the ordinary build commands (not kept in the repo):
- Zoned homes with no utilities: 0 built after 40 game days.
- Plants placed one tile off the road supplied nothing, and the whole town stayed empty for 90 days. I made this mistake myself writing the probe, which is the best argument for "touching a road" being on the card.
- A town of 88 Residential tiles with shops and industry: 220 residents by day 5 (20 s at 1×), about 530 by day 60, money rising throughout, with the tutorial rules on.
- Its busiest street tile near the highway: 103 of 255 congestion; 26 after an avenue replaced the street.

- Twelve lots alone: 28 residents by day 8, 36 by day 10 (40 s at 1×), but 50 only after day 30. So card 6 asks for 30, not the 50 first proposed; a test holds it under 45 s at 1×.

Not checked: anything in a browser, on a phone, or in Chinese or Japanese; what Inspect shows on an empty lot.
