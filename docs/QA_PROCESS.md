# QA process

*Owner-approved 2026-12-08 as a 5-day trial; kept and tuned on 2026-12-13 (see the end). The cadence there overrides "daily" below.*

## Why
CI, the nightly balance lab and each agent's own real-click check all test the change that was made. Nobody tests the live game as a whole. The owner has been our main bug finder, merges deploy straight to the live site, and bugs live in chat. This adds an independent daily check and a bug list.

**Who:** CITY-ONCALL runs it. It doesn't merge or write the features it tests, so it stays independent (it runs on ENGINEER 3's machine, not the owner's). The PM triages and routes.

## 1. Daily smoke test of the live site
**Where:** https://city-builder-dmz.pages.dev/ (production), with `?music=off`, in a muted browser, using real mouse and touch events (not `element.click()`). Note the deployed commit (latest main) in the report.

**Checklist** (about 15–20 minutes):
1. **Boot:** the title screen loads with no console errors. Continue and New city both work.
2. **New city:** small map. The tutorial's first 3 steps advance.
3. **Build:** a street grid, an avenue, R/C/I zones, power, water, sewage, one park and one school. Run at 3× for 2 game months: homes grow, money moves, no console errors.
4. **Inspect:** a home, a shop, a street (the load line reads "Traffic: … (n%) · x of y cars"), the school, the park.
5. **Views:** open 3 info views (school, land value, traffic). Pins and the legend appear.
6. **Save and load:** Save to a slot, then refresh. The city reopens where the camera was. Then Load panel, Export to file, Import the file.
7. **Undo:** bulldoze something, then undo. It comes back.
8. **Transit** (with ?debug for money): one rail line with 2 stations, one subway station, a freeway with a ramp and a cloverleaf. Nothing errors, and the pieces look finished once joined.
9. **Phone layout:** a 390×844 touch emulation. Tap-to-place a road with ✓, pinch-zoom, open and close the budget pane. Nothing gets stuck.
10. **Languages:** load `?lang=zh` and `?lang=ja`. The HUD, a pane and Inspect show no English leaks and no missing-key markers.

**Report** (one message to the PM): PASS, or FAIL with the step number, what happened, console errors, and the commit. File each failure as an issue (below).

## 2. Daily themed playtest
Play about 20–30 minutes on one theme, as a player would: aiming for fun, not just correctness. Rotate through the themes:
- A 10k city built mostly around rail and subway.
- Phone only: a whole session in a phone layout.
- The freeway network: points, ramps, cloverleafs, S-curves, removing pieces.
- Political capital: bulldozing, displacement, capstone prompts, ordinances, requests.
- Big city: load the biggest test save and pan, zoom and edit. Note stutter in plain words.
- The first 15 minutes of a brand-new player, in zh or ja.
- Breaking things: odd orders, undo spam, saving mid-drag, switching tabs mid-action.

**Report:** a few lines on what felt good and what felt bad, plus issues for bugs. Fun or confusion notes are welcome, labelled `enhancement`.

## 3. Bug reports (GitHub issues)
One issue per bug. Title: what's wrong, in plain words. Body:
- **Steps** to reproduce (numbered), the browser and device or emulation, the URL params and the commit.
- **Expected** vs **actual**. Console errors. A screenshot if it's visual.
- **Labels:** `bug` plus any of `qa:smoke` / `qa:explore`, `mobile`, `perf`, `loc`, `sev:high` (breaks play, saves or the live site) or `sev:low` (cosmetic), and `needs-repro` if it was seen once.

**Severity rule:** a `sev:high` failure on the live site is messaged to the PM immediately, not just filed. The PM decides on a revert (live-site rule: revert a breaking merge straight away).

## Rules
- **CITY-ONCALL never merges, reverts or pushes to main.** It may open an issue, and (when asked) a PR for a fix that someone else merges.
- **Don't fix bugs found in QA unasked.** The PM routes them (ENG2 for routine bugs, graphics for render and UI, engine and ENG3 for sim).
- **One muted headless browser at a time.** Close it after each run.
- **Keep it cheap:** if a run finds nothing two days in a row on the same theme, retire that theme.

## Check-in result (2026-12-13): keep, tuned
- **Found in the trial:** 9 issues, all sev:low. The smoke test found 1 (10/10 passes otherwise). The themed playtests found 8, including a real exploit (#853: undoing a zone stroke demolished grown homes for free). ENG2 fixed 7 within a day (#870, #879).
- **New cadence:** a themed playtest every 2 days. The smoke test runs only when main has notable `src` changes since the last smoke.
- **Reports:** each run posts its report as a comment on issue #869 and messages the PM. Bridge messages alone got lost in runs 2–5.
- **Known risk:** the QA box's Claude sign-in must be renewed periodically, or runs stop.
