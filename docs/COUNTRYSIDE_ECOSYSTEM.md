# Countryside ecosystem

*Design by ENGINE (prototype on branch `engine-ecosystem`), copied to main by the PM on 2026-12-14 for the owner to answer section 11 inline. Nothing here is built on main yet.*

Engine design note, 2026-12-14. **Status: a proposal with a working prototype (branch `engine-ecosystem`). Nothing here is in the game. The owner decides; the build follows.** Everything was behind `?annex=1` when this was written; annexing has been on for every new city since 2026-12-24 (`?annex=off` turns it off).

## Why

The owner played the countryside of #891 and said it "looks off". Five points:

1. Desert comes in splotches, not regions.
2. Bushy trees stand on desert.
3. Forest sits against desert, or inside it. **Rule: desert never touches forest.**
4. Farm roads look odd and stop dead at the start plot's border.
5. Farms look scattered at random.

The cause is the same for all five: ground, trees, roads and farms were each made on their own. Ground came from a noise that knew nothing of the trees; the trees came from the map generator and knew nothing of the ground; roads followed "mostly farmland" lines; farmsteads were dice along those roads.

## The idea in one paragraph

**One moisture number for every piece of land decides everything.** Moisture is high near water and on the rainy side of the map, low on the dry side. The ground types are bands of that one number, always in the same order, so the wrong neighbors cannot meet. Trees are then fitted to the ground. Farms fill the farmland by a regular rule. Roads are laid last, to serve the farms, and are pruned so none ends nowhere.

## 1. Moisture

For every patch (4 × 4 tiles, the grid the plots already use):

`moisture = base + range × rain + waterWet × nearness to water`

- **Rain** is one slope across the whole map (direction from the seed) plus a very slow noise. So a map has a wet side and a dry side, and regions are large. No fine noise at all: that was the confetti.
- **Nearness to water** is 1 beside a river, lake or sea and falls to 0 forty tiles away. A river through dry country carries a green valley with it.
- **`base` and `range`** come from the New City "Countryside" choice (section 6).

## 2. The bands

From wet to dry, always in this order:

| Band | Where | What stands on it |
|---|---|---|
| **Forest** | The map's own woods, where moisture is high enough. Small woods (under about 190 tiles) are dropped. | Trees, as now. |
| **Farmland** | High moisture, open land. | Fields where a farmstead works it; pasture where none does. No trees. |
| **Grass** (pasture) | The next band down. | Grass. A thin scatter of trees only right beside a wood. |
| **Scrub** (dry grass) | The next. | Dry grass, sagebrush. **No trees.** |
| **Desert** | The driest. | Sand, sparse cactus and scrub. **No trees.** |

Rules that hold on every map:

- **Desert touches only desert and scrub.** A ring of scrub at least 8 tiles wide lies between desert and anything greener. Desert also keeps 12 tiles from forest and from water. So desert can never touch forest, farmland or water.
- **No small regions.** A desert under about 1,000 tiles becomes scrub; farmland under about 770 tiles becomes grass; a scrap of scrub or grass joins what is round it.
- **Farmland keeps to the field grid.** A 16 × 16 field cell is farmland all over or not at all (woods and water in it stay). A farm belt has a square edge, and no field lies half on scrub.
- **Trees fit the ground.** Trees outside forest are removed when the map is made (but for the ragged edge of a wood). This is the whole map, the starting land too.

Measured on 105 prototype maps (3 choices × 5 map types × 3 sizes, several seeds): **0 desert patches touching anything but desert or scrub.**

## 3. Plots

Where land is mostly farmland, a plot's border now runs along the field grid. Each field cell goes whole to the plot that has most of it.

- Why: the owner's rule is that no field is cut by a plot border. With blob-shaped plots, most cells were cut and lay idle; that was a large part of "farms look scattered".
- Away from farmland, plots keep their present shapes.
- Prototype shortcut: this is done after the plots are cut. In the build it belongs inside `makePlots`, before it tidies loose pieces, so no plot can be left in two parts.

## 4. Farms

US section farms: a regular pattern, not dice.

- Section lines run every 32 tiles, north–south and east–west (as now).
- **A farmstead stands every 32 tiles along the north–south lines**, midway between crossings, and works the 32 × 32 block astride its road (4 field cells).
- Then the same along the east–west lines for the cells left over, then at crossings, then a small farm on any single cell still left beside a line.
- A farmstead still needs whole cells inside one plot, mostly clear farmland, and a road it can reach the highway by.
- There are no dice. The same land always gives the same farms.
- Farmland no farmstead works shows as pasture.

Measured: fields cover 40–92% of the farmland (higher on larger maps; rivers and plot borders cut the rest). A 256 Farmland map has 30–46 farmsteads; it had 14–23.

**This is a balance matter the owner should know about:** annexing a plot in a farm belt now brings more farmsteads, so more farm income, than before. The income rate is still a placeholder.

## 5. Country roads

Roads are laid after the farms, to serve them.

- Every farmstead gets the cheapest way along the section lines to the edge highway. Steps over forest, desert and scrub cost more, so roads keep to open farm country and go round a wood.
- A stretch of line with fields on both sides is a road. With fields on one side, usually (dice: 85%).
- **No dead ends.** A road ends only at a farmstead's gate, at another road, or at the map's edge. Loose ends are taken back to the last of those. Measured: 0 loose ends on 105 maps.
- **Roads no longer stop at the start plot's border.** Where a farm's way to the highway runs through the city's own land, it is laid there as a real street, free. So the city starts with one or two streets that lead out into the countryside.
- **Annexing is unchanged** (the owner likes it): a plot's country roads become ordinary streets when it is annexed.

## 6. How the New City choices act

| Choice | What it changes |
|---|---|
| **Countryside: Farmland** (default) | Wet everywhere. Farmland and forest; a little grass; no desert. |
| **Countryside: Mixed** | A wet side and a dry side. Measured: desert 0–30% of the land, scrub 7–21%. |
| **Countryside: Dry** | Dry everywhere but near water. Farm belts follow rivers and shores. Measured: desert 20–87%. |
| **Water amount** | More water means more wet land, so more farmland and less desert. No separate rule. |
| **Vegetation** | How much wood the map has, as now. Woods in land too dry for them are dropped. |

## 7. Saves, golden baseline, performance

- **Old saves keep their countryside.** Ground, roads and farmsteads are saved with the map; only new maps use the new rules.
- **Save format: no bump needed.** Two new ground values (grass, scrub) in the saved ground. An older build would not read them; no older build is in use.
- **Golden baseline: untouched.** All of this runs only with annexing on.
- **Performance:** everything is made once, when the map is made. Whole new-map time measured in a single Node run (not a benchmark): 128 and 256 maps under 30 ms, 512 about 100 ms. Nothing is added per tick or per frame. More farmsteads means more field cells for the farm cache to walk, once per annex.

## 8. What graphics needs to paint

The prototype uses flat placeholder colors.

- **Pasture ground** (grass, and farmland nobody works): the prototype's light green.
- **Dry-grass ground** for scrub, with sagebrush clumps and no trees.
- **Desert flora:** cactus and low scrub sprites, sparse. Today's desert has sagebrush clumps only.
- **Edges between bands** are stair-steps of 4-tile patches. The owner asked for blocky, not rounded; graphics may want a one-tile blend.
- Hedgerows on field edges and the driveway look are already with graphics from #900.

## 9. Before and after

Real screenshots, whole 256 × 256 maps, same seeds and settings. Before is today's game; after is the prototype. The white outline is the start plot.

| Map | Before | After |
|---|---|---|
| River, Farmland | ![](ecosystem/before-a-river-farmland.jpg) | ![](ecosystem/after-a-river-farmland.jpg) |
| Lakes, Mixed | ![](ecosystem/before-b-lakes-mixed.jpg) | ![](ecosystem/after-b-lakes-mixed.jpg) |
| River, Dry (low water, low vegetation) | ![](ecosystem/before-c-river-dry.jpg) | ![](ecosystem/after-c-river-dry.jpg) |
| Coastal, Mixed (high vegetation) | ![](ecosystem/before-d-coastal-mixed.jpg) | ![](ecosystem/after-d-coastal-mixed.jpg) |
| Random, Farmland (high water) | ![](ecosystem/before-e-random-farmland.jpg) | ![](ecosystem/after-e-random-farmland.jpg) |
| Bay, Dry | ![](ecosystem/before-f-bay-dry.jpg) | ![](ecosystem/after-f-bay-dry.jpg) |

The start plot with the streets laid into it (River, Farmland):

![](ecosystem/after-a-start-plot.jpg)

## 10. What is still wrong in the prototype

- **Band edges are straight diagonals in places** (diamond shapes, clearest in Bay, Dry). The slow noise is too simple. The build should use the smoother noise the terrain generator already has.
- **Long connector roads cross empty scrub or desert** to reach a far farm (Bay, Dry; Lakes, Mixed). They obey "no dead ends" but look lonely. Option: do not place a farm whose road would be longer than some limit.
- **Dry is very dry**: up to 87% desert, and a small Dry coastal map got no farms at all. Easy to tune once the owner says how dry Dry should be.
- **Roads do not cross water.** Farmland cut off from the highway by a river gets no farms and stays pasture.
- **Annexed land loses its ground look.** Desert or scrub turns to green lawn the moment it is annexed (as today). Now that desert comes in big regions this shows more: a start plot in a desert is a green shape in the sand (River, Dry).
- **No tests yet** for the new rules, and the old countryside tests were not run against the prototype.

## 11. Decisions for the owner

*The PM's recommendation is under each question. Write your answer on the **Owner:** line (edit this file on GitHub, or comment), and engine builds from it.*

**1. Streets inside the start plot.** Farm roads that pass through the city's land are laid as real streets: 0–285 tiles on day one, with upkeep. Options: (a) as prototyped; (b) laid, but free of upkeep until the player builds beside them; (c) none: route country roads round the start plot.
- *PM:* **(b)**. The roads are there and believable, and a new city isn't charged for streets it didn't build.
- **Owner:** a.. hopefully the farms can offset the cost of the roads

**2. Farmsteads in a belt everywhere** (30–46 on a Medium Farmland map, up from 14–23), so each annexed plot brings more farm income. OK, or thin them out?
- *PM:* **OK.** Income is modest; ENGINEER 3 tunes it later.
- **Owner:** OK

**3. Plot borders follow the 16-tile field grid in farmland** (so fields are whole). OK?
- *PM:* **OK.** It is what makes whole fields work, and borders already step with the plots.
- **Owner:** *(left blank; taken as the PM's OK)*

**4. Trees removed everywhere outside forest**, the start plot included. OK?
- *PM:* **No.** Trees now raise land value for leafy suburbs (#878). Keep light, scattered trees on grass and farmland and in the start plot (per the Vegetation setting). None on desert or scrub.
- **Owner:** agree. 'no.'

**5. Annexed desert and scrub turn to green lawn.** Keep that, or keep their dry look?
- *PM:* **Keep the dry look**; lawns come with buildings.
- **Owner:** keep the dry look.

**6. How dry is "Dry"?** It reaches 87% desert now.
- *PM:* **Too much: cap Dry at about 60% desert.**
- **Owner:** lets make a 'very dry' setting. imagine a desert island or sth. but we'll need a way to paint land type now.

**7. Riparian trees and wetland** (a line of trees along rivers, marsh at lake edges) are left out.
- *PM:* **Add trees along rivers now; wetland later.**
- **Owner:** agree.

**Also from the prototype (section 10):** the diamond-shaped band edges and the long lonely connector roads in dry maps get fixed in the build, not shipped as they are.

## 12. Build plan, after the OK

Size M–L, about two PRs:

1. Ground and trees: moisture, bands, the hard rules, smoother noise, plots on the field grid inside `makePlots`, tests for every rule in section 2, save round-trip of the new ground values.
2. Farms and roads: section farms, served roads, no dead ends, the start-plot choice from decision 1, tests, AGENT.md.

Island maps (a separate order) will use the same rules; with no edge highway, country roads anchor on the bridge landing.

## 13. As built: PR 1, ground and trees

What the first build PR does, where it differs from the prototype above:

- **Trees (decision 4):** only trees on scrub and desert are removed. Woods, the light scatter on grass and farmland, and the start plot keep theirs.
- **Trees along rivers (decision 7):** planted on the banks of narrow water, not on lake or sea shores, and not where the bank is scrub or desert.
- **Annexed desert and scrub keep their look (decision 5).** The start plot too.
- **Dry is capped at 60% desert; a new "Very dry" choice gives about 85% (decision 6).** In Very dry the sea barely wets the shore, so a Very dry island is desert to the beach.
- **Desert may touch water.** The prototype kept desert 12 tiles from any water; that rule is gone (it was mine, not the owner's, and a desert island needs a desert coast). Desert still never touches forest, farmland or grass.
- **Diamond band edges (section 10):** distance to water is now measured round, not in city blocks, and the noise weighs more than the slope. Edges are still stair-steps of 4-tile patches.
- **Plots on the field grid (decision 3)** is inside `makePlots`, so no plot is left in two parts.

| Lakes, Mixed | River, Dry | Island, Very dry |
|---|---|---|
| ![](ecosystem/built-b-lakes-mixed.jpg) | ![](ecosystem/built-c-river-dry.jpg) | ![](ecosystem/built-g-island-verydry.jpg) |

Roads and farms in these pictures are still the old ones: PR 2 replaces them.

## 14. As built: PR 2, farms and roads

- **Section farms and served roads** as in sections 4 and 5, with no dice for the farms.
- **Streets in the start plot (decision 1):** as prototyped. Where a farm's way to the highway crosses the city's land it is a real street, free to lay, with upkeep.
- **Long lonely roads (section 10):** a stretch of road over forest, scrub or desert longer than 24 tiles must serve a farmstead for every 16 tiles of it, or the farms behind it are not placed. So a dry map gets one road out to its farm belt, not a road to each far farm. Section roads no longer find their own way to the highway; they only join roads that farms already need.
- **Islands:** with no highway, the roads start from the tile where the bridge will land.
- **River-bank trees** are planted only on River maps (the other kinds have lakes and sea, no rivers), and a farm does not clear them.
- A farmstead works every whole cell of its plot round its corner, so two neighbors can share a cell; Inspect then says "Shares fields with another farmstead".

| River, Farmland | Lakes, Mixed | River, Dry |
|---|---|---|
| ![](ecosystem/built2-a-river-farmland.jpg) | ![](ecosystem/built2-b-lakes-mixed.jpg) | ![](ecosystem/built2-c-river-dry.jpg) |
