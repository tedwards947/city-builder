# Mobile audit (2026-12-04)

ENGINEER 3, for the owner, via the PM. It builds on the phone HUD (#633: fold the toolbar and the city pane) and the phone layout (#634).

## How it was tested

- **Tool:** Playwright driving Chrome with touch on, muted (`?music=off`), on a 25k test city.
- **Touch:** real multi-touch events (Chrome DevTools Protocol), so pan, pinch and two-finger gestures are the real code paths, not mouse stand-ins.
- **Sizes** (CSS pixels), each in portrait and landscape:

  | Device | Portrait | Notes |
  |---|---|---|
  | iPhone SE | 375 × 667 | small phone |
  | iPhone Pro Max | 430 × 932 | big phone; the owner plays on an iPhone |
  | Pixel 8 Pro | 412 × 915 | big Android phone |
  | iPad | 810 × 1080 | tablet |

- **Covered on every size:**
  - the title screen, the New game, Load and Save dialogs, the tutorial and its "start a tutorial?" ask;
  - the HUD folded and unfolded, the city pane folded and full;
  - the Budget, Ordinances and Requests panes, each alone and with the tools folded;
  - Inspect;
  - the Views fly-out and the traffic view with its key;
  - the music box and its song list;
  - the capstone prompt;
  - rotating mid-game.
- **Measured on every screen:**
  - how much of the map is still visible and tappable;
  - controls off-screen or under 44 px;
  - text under 11 px;
  - HUD boxes that overlap.
- **The session:** a short real one on an iPhone SE in portrait, touch only, with panes used as a player would. It is described under *Playability with panes*.
- **Not covered:**
  - iOS Safari itself: no real Safari, notch or home bar. The safe-area and keyboard findings come from reading the CSS.
  - The emoji glyphs in the music box (⏭, the money arrow) show as boxes on the test machine's fonts. That is not a game bug.

**Fix status:**
- *Fixed* means fixed in this PR: CSS in `index.html` and one line in `src/input/InputController.ts`.
- *Proposal* means it is for the owner, because it is either:
  - graphics-owned (`render/`, `Toolbar.ts`), or
  - a change to how touch works.

## Top 5, in play terms

1. **Inspect reported the wrong place.** On a phone, tapping a home with Inspect showed nothing, or showed the last spot your finger had dragged over. "Why isn't this growing?" gave the answer for a different tile, and the tutorial's "tap a home" step could stall. *Fixed:* a tap now inspects the tile you tapped.
2. **With the phone on its side, half the toolbar was off the bottom of the screen**, including Undo, Redo, Budget, Requests and the Menu (save, load, new city). Rotating mid-game did the same. The New game dialog's Start button was off-screen too. *Fixed:* the toolbar goes four wide on a short screen, and dialogs scroll.
3. **A pane sits on the part of the city you are working on, and you can't close it quickly.**
   - On an iPhone SE in portrait, Budget leaves only 28% of the map visible, or 47% with the tools folded. In landscape, before this PR, it left 19%.
   - Toasts and the Inspect pane stack on top of it, on the same left side.
   - Panes have no close button, and a map tap does not close them. With the tools folded, closing one takes three taps: unfold, tap Budget again, fold.
   - *Fixed:* the panes were squeezed to a word per line, and fly-outs drew under them.
   - *Proposal:* a × on each pane, and a toast lane for phones.
4. **The Inspect pane covers the tile you tapped, and its Details can't be opened.** It sits mid-left. In 1–3 of every 5 test taps it covered the tapped tile; on the SE in portrait it was 3 of 5. It ignores touches, and its hint says "Hold Shift for details". *Fixed:* the Shift hint is hidden on touch. *Proposal:* put the pane on the side away from the tap, and let a tap open Details.
5. **Building blind.**
   - A building tool builds on the first tap, so you never see the ghost or the price first: one tap cost $1,200 for a police station.
   - A one-finger drag with a road, zone or bulldoze tool always paints. To pan you need two fingers, and nothing says so; the tutorial says "Drag to look around, scroll to zoom".
   - At the starting zoom a tile is 24 px, under a fingertip. My own scripted zone drag landed one row off the street, and the block had no road access.
   - *Proposal:* tap to aim, then confirm. Touch wording in the tutorial. A closer starting zoom on phones.

## Ranked list

Size: **S** under a day, **M** a few days, **L** a week or more.

### Blockers

| # | Where | Repro | Fix | Size | Status |
|---|---|---|---|---|---|
| B1 | All touch devices | Pick Inspect, drag the map, then tap a home without moving your finger. The pane shows the tile where the drag ended, or nothing on a first tap. | `InputController` reports the tile under the finger when it touches down. A finger has no hover, and the pane, the placement preview and the tutorial's "tap a home" check all read the hover tile. | S | **Fixed** (+ test) |
| B2 | Every phone in landscape; also after rotating mid-game | Hold the phone sideways and open the tools. The toolbar (2 wide, 557 px tall) runs past a 375–430 px screen. Ordinances, Requests, Undo, Redo and Menu are off the bottom and can't be scrolled to. | Four wide on short touch screens. Undo, Menu and the rest now fit. | S | **Fixed** |
| B3 | Every phone in landscape | Title → New. The dialog is taller than the screen: Cancel and Start Game sit below the edge, and the page can't scroll. | Dialogs scroll, with tighter padding on short screens. | S | **Fixed** |

### Annoying

| # | Where | Repro | Fix | Size | Status |
|---|---|---|---|---|---|
| A1 | Phones, both ways | Open Budget, Ordinances or Requests. In portrait the text is squeezed to a word per line ("Fix / the / traffic") and the "Show on map" button is cut off. In landscape Budget covers two-thirds of the screen. The cause: `main.ts` sets the panes' `right` inline (the desktop spot beside the HUD), which overrode the phone CSS from #634. | Phone CSS wins (`right: auto !important`). Each pane gets a set width, left of the toolbar's column whether or not the tools are folded, so the right-hand strip of the map stays playable. Panes stop above the music box. | S | **Fixed** |
| A2 | All touch devices | Open a pane and try to close it. It has no ×, a map tap leaves it open, and with the tools folded you must unfold them first (three taps). | A × in each pane's header (Budget, Ordinances, Requests). Optionally, a map tap with View closes it. | S | Proposal (interaction) |
| A3 | All; worst on small phones in portrait | Inspect a tile in the left third of the screen. The pane (240 px wide, up to 470 px tall on an SE) sits over it. | Place the pane on the side away from the tapped tile, or dock it as a short sheet at the top in portrait. That needs `TileInfoPanel` to know where the tile is on screen. | S | Proposal |
| A4 | All touch devices | In Inspect, try to open "Details". The pane ignores touches, so the tap inspects the tile under it. The hint said "Hold Shift for details". | Hint hidden on touch (done). Then either make the pane tappable on touch, or open Details by default on touch. | S | Hint **fixed**; touch path is a proposal |
| A5 | Phones, portrait | Tap Residential (or any family) with the tools out. The fly-out opens left of the toolbar and runs off the left edge ("…IES", "…ag / …nt tile by tile"). | The fly-out wraps and keeps on screen. In landscape a tall fly-out (Views) scrolls. | S | **Fixed** |
| A6 | Phones | Open Requests, then the Views fly-out. The list draws under the open pane: the toolbar's blur makes a stacking layer below the panes. | The HUD layer goes above the panes on touch, and the speed bar above that. | S | **Fixed** |
| A7 | Phones, portrait | Play with Budget open and a few things happening. Two toasts, the Budget pane and the Inspect pane stack on the left. Toasts also cover the city pane's date line. | A toast lane for phones: one line, at the bottom above the music box, tap to expand. | M | Proposal |
| A8 | All touch devices | Arm Police and tap the map. It is built at once ($1,200) with no ghost, rings or price shown first. A mis-tap means Undo. | Tap to aim (ghost, price, coverage), then tap again or press a Build chip to place it. | M | Proposal (interaction; also in #633's "next") |
| A9 | All touch devices | With a road, zone or bulldoze tool armed, one finger always paints, so panning needs two fingers. Nothing teaches this. At the starting zoom a tile is 24 px. | Touch wording in the tutorial ("Pinch to zoom; with a building tool, pan with two fingers"). A closer starting zoom on phones (2× rather than 1.5×). | S | Proposal |
| A10 | All touch devices | Road tool in Auto mode: tap a start, then change your mind. You can only drop it with Esc or a right-click. On touch you must switch tools. | A ✗ shows alone beside the start after the first tap and drops it; once an end is aimed, ✗ drops the end and the start together (owner, 2026-12-05). | S | **Fixed** |
| A11 | Phones, portrait | Turn on the Traffic view. Its key runs off the right edge ("4× ov…") and sits under the music box. | Wrap the key into rows that fit the width, above the music box. The key is drawn on the canvas, in `render/`. | S | Proposal (graphics) |
| A12 | All touch devices | Drag a freeway (or a road with a price) towards the right edge. The tag beside the finger is cut off ("Some…"), and on a real phone your thumb sits on it. | On touch, draw the tag above the finger and flip it at the edges. This is in `render/`. | S | Proposal (graphics) |
| A13 | All touch devices (owner, 2026-12-05) | A one-tile highway (say, off an outside connection) could not be laid by touch. With a road tool in drag mode the first finger painted at once, and a few pixels of wobble over a tile edge made the tap a two-tile road. In Auto mode, and when re-aiming, the tile was read where the finger lifted, so two taps on "the same" tile could land on neighbours. | On touch a painting finger is a tap on its first tile until it moves past the 6 px drag threshold, and taps read the tile where the finger went down (`InputController`). A mouse and a pen are unchanged. Also: a road tool on a connection tile kept for another kind (a highway on a freeway or rail point, a street on the highway point) built nothing and said nothing, so ✓ looked broken; it now says why ("This tile is a freeway's way into the map. Only the Freeway tool can join it."), once per stroke or Auto route. | S | **Fixed** |

### Polish

| # | Where | Repro | Fix | Size | Status |
|---|---|---|---|---|---|
| P1 | All touch devices | Small targets: the zone +/− in Budget were 22 px, the song list rows 24 px, the speed buttons 28 px tall. | Raised to about 34 px on touch. | S | **Fixed** |
| P2 | All touch devices | Still small: the music box buttons (28 px) and volume sliders (12 px tall), and the ordinance switches (34 × 18; the whole row is tappable, so this is fine). The toolbar tiles are 40 px with 4 px gaps, which is acceptable. | Grow the music box on touch. Its width is tight in landscape. | S | Proposal |
| P3 | iOS | The seed field was 13 px. iOS zooms the page when such a field is focused, and leaves it zoomed. | 16 px on touch. (There is no city-name field; the seed number pad is the only keyboard in the game.) | S | **Fixed** |
| P4 | iOS | A long press on the HUD or a pane starts selecting its text. | No selection or callout on touch. | S | **Fixed** |
| P5 | All touch devices | Desktop wording: the tutorial's "scroll to zoom" and "Pick the Inspect tool (I), then click a home", the paused chip's "Paused: press Space", and hotkeys in tooltips. | Touch versions of these lines, chosen when `hud-touch` is on. | S | Proposal |
| P6 | All touch devices | Text under 11 px: "Now Playing", ♪ and FX in the music box (9 px), tool counts (10 px), the tile coordinates in Inspect (10 px). | 11 px minimum on touch. | S | Proposal |
| P7 | iOS (notch) | The viewport has no `viewport-fit=cover`, so `env(safe-area-inset-*)` is 0. iOS letterboxes landscape. | Add it, then give the right-hand HUD (toolbar, city pane) its inset. Check on a real iPhone. | S–M | Proposal |
| P8 | Phones, landscape | The tutorial card sat over the bottom of the toolbar. | It sits left of the toolbar on short screens. | S | **Fixed** |
| P9 | Phones | The music box is under the tutorial card during the tutorial. | Fine as it is (no music controls are needed then). | – | No change |
| P11 | iPhone SE, portrait | With the city pane unfolded **and** the tools out, the toolbar (now three wide so panes have room) ends past the bottom: the Menu tile is off-screen. One tap folds the city pane. | Fold the city pane when the tools open on a short portrait screen, or move Menu up. | S | Known, after this PR |
| P10 | iPad | Panes overlap the music box by 34 px at the bottom. Otherwise everything fits and 66–79% of the map stays visible with a pane open. In landscape, with the city pane unfolded and the tools out, the Menu tile is just off the bottom (as before this PR). | Panes stop above the music box on tablets too. | S | Proposal |

### Hover-only things with no touch path

| Thing | What a mouse gets | What a finger gets |
|---|---|---|
| Toolbar tooltips | Name, description, cost, upkeep, PC, hotkey | Fly-out rows show the name and price only. Single tiles show nothing. |
| Resident request badges on the map | A tooltip with the ask, days left and what is at stake (switched off for touch in `BadgeTooltip`) | The Requests pane has the same facts. |
| Inspect "Details" | Hold Shift | Nothing (A4) |
| Price and PC tag before building | Follows the pointer | Only while dragging, and only for paint tools. Buildings build on the first tap (A8). |
| Request outline under the pointer (Inspect) | Shown | Not shown |
| Cancel an Auto road | Right-click or Esc | Switch tools (A10) |
| Turn the seaport | X | None |
| Landscape brush size | [ and ] | The fly-out's size buttons |

## Touch that works

- **One-finger pan** with View or Inspect, and with a building tool armed (a drag pans, a tap builds).
- **Pinch zoom** about the fingers: 1.5× → 4× → 1.5× in the test. Two fingers also pan.
- **A second finger cancels the first one's stroke** with a road, zone or bulldoze tool. Nothing is charged: the test checked a quick second finger and one 150 ms late after a 20 px slide.
- **Freeway drag by finger.** The plan previews while you drag and turns red when blocked. It is laid only when you let go. A second finger cancels it.
- **Scrolling inside a pane by finger** (Budget, Ordinances, Requests) scrolls the pane, not the map.
- **Budget slider:** the tax slider drags by finger.
- **Prices:** the fly-outs show them.
- **Rotation:** turning the phone resizes the map correctly.

## Playability with panes

**Map visible** is the share of the screen where a tap still reaches the map. Before → after this PR, on each screen:

| Screen | SE ▯ | SE ▭ | Pro Max ▯ | Pro Max ▭ | Pixel ▯ | Pixel ▭ | iPad ▯ | iPad ▭ |
|---|---|---|---|---|---|---|---|---|
| Tools and city pane folded | 84→83 | 83→84 | 91→90 | 90 | 88→87 | 87→86 | 94 | 94 |
| Tools out | 64 | 71→65 | 79→77 | 81→77 | 75 | 78→74 | 88 | 88 |
| Budget, tools out | 35→28 | 19→38 | 47→43 | 33→49 | 45→39 | 30→45 | 74 | 73 |
| Budget, tools folded | 55→47 | 49→57 | 59→56 | 41→61 | 58→52 | 40→58 | 79 | 78 |
| Ordinances, tools out | 36→28 | 19→38 | 46→43 | 32→49 | 44→40 | 21→45 | 67 | 68→66 |
| Requests, tools out | 44→38 | 29→46 | 66 | 50→60 | 51→61 | 26→56 | 79 | 79 |
| Requests, tools folded | 64→57 | 61→66 | 78→79 | 53→73 | 63→74 | 49→69 | 83→85 | 84 |
| Inspect (tools folded) | 79 | 78→79 | 88→87 | 87→86 | 84 | 83 | 94→92 | 92 |
| Traffic view, tools out | 59→60 | 35→63 | 76→74 | 78→74 | 72→71 | 73→71 | 88 | 88 |
| Song list open | 35→33 | 52→47 | 51→49 | 66→63 | 47→46 | 62→59 | 75→77 | 78 |

▯ portrait, ▭ landscape. Percent of the screen where a tap reaches the map.

- **Landscape phones gain 10–24 points with a pane open.** The panes no longer spread over two-thirds of the screen.
- **Portrait phones lose 4–8 points with a pane open.** The panes now take a readable width instead of a word per line. That is the trade I chose.
- **The cure for both is a pane you can close in one tap, and a shorter pane (A2, A7).**

**Inspect covering the tapped tile:** unchanged by this PR (A3 is a proposal). On the iPhone SE in portrait it covered 3 of 5 test taps; on big phones in portrait, 2 of 5; landscape and iPad, 1 of 5 (the far left).

**Per pane, on an iPhone SE in portrait** (the hardest case), then what changes on a big phone or a tablet:

| Pane | See your area? | Pan, build, bulldoze with it open? | Covers what it describes? | Close in one tap? | Stacks with another? |
|---|---|---|---|---|---|
| Budget | The left 55% of the screen is covered from below the city pane to the music box (28% of the map visible with the tools out, 47% folded). The right strip stays clear. | Pan: yes, in the clear strip. Bulldoze: needs the tools out, leaving 30% of the map. | n/a | No. With the tools folded: unfold, tap Budget, fold. | Opening Ordinances or Requests replaces it (one at a time, which is good). Inspect and toasts draw on top of it on the same side. |
| Ordinances | As Budget | As Budget | n/a | As Budget | As Budget |
| Requests | Shorter, so about 10 points more map than Budget | Yes | "Show on map" moves the camera and blinks the place, but the pane stays over the left of the screen, where the place may be | As Budget | As Budget |
| Inspect | Yes. The pane is about 240 × 120–470 px, mid-left. | Inspect is its own tool. Switching to bulldoze hides the pane. | **Yes**: it covers the tapped tile for taps in the left third (3 of 5 test taps on an SE) | Switch tool | Under Budget, Ordinances and Requests; toasts on top |
| View (traffic) | Yes | Yes | The key runs off the right edge and sits under the music box | Tap the view again | Fine |
| City pane, full | Takes the top-right corner | Yes | n/a | One tap on the pane | Fine |
| Tools out | About 20 points of map in portrait | Yes | n/a | One tap on × | The fly-out now draws over panes |

- **Big phones in portrait:** each pane leaves about 10 points more map.
- **Landscape phones:** the panes are now narrower than the old two-thirds of the screen.
- **iPad:** everything is comfortable. A pane leaves 67–79% of the map visible, and Inspect covers the tap only at the far left.

### The session: zone a block, find out why it isn't growing, fix it, check the budget (iPhone SE, portrait, touch only)

1. **Panning to an empty street took five one-finger drags.** That was fine.
2. **Zoning.** I unfolded the tools and tapped Residential. The fly-out opened and covered 205 × 200 px of map, and ran off the left edge (now fixed). To get it out of the way I folded the tools: a tap on the map would have zoned a tile. Then one drag along the street zoned six tiles, for free. It took 2 taps plus the drag.
   - *Friction:* at 24 px a tile, the drag landed one row off the street. Nothing warned me before I let go.
3. **Waiting.** Tapping 3× then 1× was easy.
4. **Why isn't it growing?** I unfolded the tools, tapped Inspect, folded them, and tapped a zoned tile. The pane showed the tile my zoning drag had ended on, not the one I tapped (B1, now fixed). A second tap on another tile showed the same stale tile. With a 2 px wiggle it showed the right tile: "Stuck: needs direct road access… 3 of 6 missing: road access, power, water".
   - That answer is good and readable.
   - But the pane covered the tile I had tapped (A3). "Hold Shift for details" was useless on a phone. Tapping "Details" just inspected the map under it (A4).
5. **The fix.** The fix was to zone the right row. A mis-placed zone costs nothing to undo, but with a building it would have cost money (A8).
6. **Budget.** I unfolded the tools and tapped Budget. The pane opened 165 px wide with wrapped labels (now set wide). The tax slider worked by finger.
   - The zone +/− buttons were 22 px (now 34).
   - The pane scrolled by finger.
   - With Budget open and the tools folded, 47% of the map was visible, and the block I had just zoned was under the pane.
   - Two toasts ("Request missed", "Fire alert") then appeared on the same left side, over Budget and over the Inspect pane underneath it.
   - Closing Budget took unfold, Budget, fold.

The session took 23 taps and drags.

- **Clumsiest part:** the fold, unfold, tool, fold dance around every pane and tool change. A × on panes (A2) and Inspect on the far side (A3) would remove most of it.
- **Most frustrating:** Inspect showing the wrong tile, which is fixed.
- **Nicest:** pinch and two-finger pan feel right, and a second finger never cost money.

## What changed in this PR

- **`src/input/InputController.ts`:** a finger touching down reports its tile (B1). Test in `src/__tests__/input-drag.test.ts`.
- **`index.html` (CSS only):**
  - phone panes take a set width and ignore the inline `right` (A1);
  - the toolbar is four wide on short screens and three wide on portrait phones (B2);
  - dialogs scroll (B3);
  - fly-outs wrap and scroll and draw above panes (A5, A6);
  - bigger small targets (P1);
  - 16 px fields (P3);
  - no text selection on the HUD (P4);
  - the Shift hint is hidden on touch (A4);
  - the tutorial card sits beside the toolbar in landscape (P8).
- **Untouched:** `Toolbar.ts` and `render/`.
