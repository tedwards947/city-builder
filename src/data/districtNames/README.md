# District names

Three parallel lists: `en.json`, `zh.json`, `ja.json`. Entry *i* is the same district in every language: same tags, same geo, same index. A city stores the district as an index, so:

- Keep the three files the same length, in the same order.
- Future additions go at the END of all three files only.
- Never reorder, rename or delete entries: that would rename districts in saved cities.
- Each entry: `{ "name", "tags", "geo"?, "flavor" }`. Tags: `leafy`, `industrial`, `upscale`, `neutral` (one or more). Geo: `water` or `center` (optional).
- zh and ja names are native-style neighborhood names written to fit each entry's tags and geo (industrial, leafy, upscale, neutral; water, center); they are not translations of the English. Rewritten by CITY-ONCALL (2026-12-10): no famous real neighborhoods, no comic compounds, no ending used more than about 35 times.
- en names are American in feel (rewritten by CITY-ONCALL, 2026-12-09): about 60% plainly American (Five Points, Mill Creek, Warehouse Row), about 25% the US's mixed heritage (Spanish, French, Dutch, German: Las Palmas, Bois d'Arc, Vanderkill Works, Little Bavaria) and the rest English-style. No famous real neighborhoods, no brands, no names of Native nations, no ending used more than 18 times.
- `flavor` is the style of the English name: `us` (plain American, including the quirky ones), `es`, `fr`, `nl`, `de` (US heritage styles) or `en` (English-style); mixed or unclear is `us`. It is the same at each index in all three files (naming is by index), so the engine can keep one style from clustering. New entries need it in all three.
