# Neighborhoods with a feel

*Agreed with the owner on 2026-12-30, in conversation. Everything here stays behind `?debug=true` until the owner has played it. The original idea is in WISHLIST.md, "Neighborhoods and culture!". This replaces the character part of VIBE_DESIGN.md; district outlines and names stay.*

## Why
The owner wants different parts of a city to have different feels, and that got lost. On two big played cities, 86–92% of homes and shops show their plain look. Every home is level 3 or higher, education is at its maximum, crime is 4–20 of 255 and land values are close together. So those numbers can't tell places apart, and the three vibe axes can't say "nightlife".

## The idea: people make the place
Each small area (a 4×4 patch) keeps a **mix of residents**, as shares. Nobody is simulated one by one, and there are no births or deaths. Groups want different things and compete for places. **There is only so much of each group in a city**, so a perfect city can't be the same everywhere: the question is where each group ends up.

| Group | First guess at its share | Wants |
|---|---|---|
| Students | 9% (few without a university) | near the university, cheap |
| Young singles | 14% | shops, stations, towers, venues |
| Artists | 6% | cheap, beside industry, a station |
| Techies | 10% | downtown, stations, good homes |
| Shopkeepers | 7% | live by their shop: homes and shops mixed, cheap |
| Working families | 27% | affordable homes |
| Comfortable families | 19% | quiet, space, parks |
| The wealthy | 8% | the waterfront and parks, or towers downtown |

**Tourists** visit landmarks and beaches; they don't live there.

## Feels
The people plus what is around them make the feel. About 40% of a city should be **everyday**, with no strong feel: that is what makes the rest special.

| Feel | Comes from |
|---|---|
| Industrial | mostly factories |
| College town | students |
| Nightlife | young people, many shops, few families |
| Hipster | artists beside old industry |
| Post-gentrified | techies and money where artists were. It needs a history: today's mock only looks at who is there |
| Food street | shopkeepers, homes and shops mixed |
| Bougie | the wealthy |
| Tourist strip | shops by a landmark or a beach |
| Suburb | see below |

These are working names. What players read is decided later.

## Suburbs
A place is a suburb only if there is **room** (at least a third of the land nearby open or green) and **nothing pushes it upward**: no station close by, few shops, no towers. There only homes grow, and they **get nicer, not taller**. If a station or shops come, homes nearby can start growing upward. The owner's example, the loose streets by the university in one of their cities, measured as the most open place in it.

## Rules
- **Nothing may denote race** (owner). No group, place, name or picture is based on race, ethnicity or where people come from, or on anything that stands in for them.
- The player steers only by building. No policies, no sliders, no zone types for feels.
- No percentages for the player to manage. Ignoring all this never hurts a city.
- Don't add logic just to protect cities that exist today (owner). Pick the simplest rule. Tell the PM where it changes an existing city in a way a player would notice.
- Tension between groups (noise, rising rents) is for later.

## Nightlife (owner, 2026-12-30)
On the street: a line outside a club, neon, bars, food trucks, and some ambient noise when you zoom in. By day it's a quiet bar street; at night it comes alive.

## Day and night (owner, 2026-12-30)
A slow day and night over the whole city, on its own clock: about 10 real minutes of day and 3 of night, whatever the game's date and speed. It stops when paused, the sim never reads it and saves don't hold it. A switch in the menu turns it off (always day).

## Later
- **Trouble on busy nights:** nightlife brings a little more crime, and a police station nearby handles it. It comes from the late crowds, never from who lives there. Agreed, but after the first version.

## Still open
- How places change over time. The first story: factories close, artists move in, it gets cool, techies follow, land values climb, the artists leave and start again elsewhere. The PM's suggestion is that a player can slow it but not freeze it; not decided.
- What each feel looks like on the street.

## The mock-up
`docs/people-mock/` has the throwaway code behind the map the owner liked: a snapshot that shares the groups out over the homes until both the places and the groups' sizes add up. Its weights are hand-made guesses. It sorted two real cities into believable places (about 45% everyday, no feel but industry above 12%).
