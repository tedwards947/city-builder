# The Herculean Games' art, for the owner's look (draft, 2026-12-28)

Drawn in code, no painted images. Taken on the rail city (123k) with `__city.games.show(session, ticks)` (debug only):
- desktop: 1440×900, cropped to the venue;
- phone: 390×844 at 2×, with the toolbar hidden;
- calm: Reduce animation on, desktop.

| Session | Desktop | Phone | Calm |
|---|---|---|---|
| Opening: teams march in under their banners | ![](desk-opening.jpg) | ![](phone-opening.jpg) | ![](desk-calm-opening.jpg) |
| Opening: the fire bowl lit, every team in | ![](desk-opening-fire.jpg) | ![](phone-opening-fire.jpg) | ![](desk-calm-opening-fire.jpg) |
| Opening: fireworks above the stadium, the stands full | ![](desk-opening-fireworks.jpg) | ![](phone-opening-fireworks.jpg) | ![](desk-calm-opening-fireworks.jpg) |
| Swimming: races in eight lanes | ![](desk-swimming.jpg) | ![](phone-swimming.jpg) | ![](desk-calm-swimming.jpg) |
| Athletics: runners round the track | ![](desk-athletics.jpg) | ![](phone-athletics.jpg) | ![](desk-calm-athletics.jpg) |
| Gymnastics: a mat, a tumbler, the judges | ![](desk-gymnastics.jpg) | ![](phone-gymnastics.jpg) | ![](desk-calm-gymnastics.jpg) |
| Diving: two divers taking turns | ![](desk-diving.jpg) | ![](phone-diving.jpg) | ![](desk-calm-diving.jpg) |
| Volleyball: a net and a rally | ![](desk-volleyball.jpg) | ![](phone-volleyball.jpg) | ![](desk-calm-volleyball.jpg) |
| Finals night at the stadium: the final race | ![](desk-finals-stadium.jpg) | ![](phone-finals-stadium.jpg) | ![](desk-calm-finals-stadium.jpg) |
| Closing: half the teams, the bowl still lit | ![](desk-closing.jpg) | ![](phone-closing.jpg) | ![](desk-calm-closing.jpg) |
| Closing: fewer fireworks, the stands still full | ![](desk-closing-fireworks.jpg) | ![](phone-closing-fireworks.jpg) | ![](desk-calm-closing-fireworks.jpg) |

**Frame time** (headless Chrome, software GL, 80 frames each): median 16.7 ms in every scene, at both sizes and in calm. The worst 5% of frames reach 50–100 ms in a few scenes; the same happens with the stadium's own football, so it is the headless machine, not the new drawing.
