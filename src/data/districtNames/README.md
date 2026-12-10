# District names

Three parallel lists: `en.json`, `zh.json`, `ja.json`. Entry *i* is the same district in every language: same tags, same geo, same index. A city stores the district as an index, so:

- Keep the three files the same length, in the same order.
- Future additions go at the END of all three files only.
- Never reorder, rename or delete entries: that would rename districts in saved cities.
- Each entry: `{ "name", "tags", "geo"? }`. Tags: `leafy`, `industrial`, `upscale`, `neutral` (one or more). Geo: `water` or `center` (optional).
- zh and ja names are native-style, composed from common place-name morphemes per entry; they are not translations of the English. Review by CITY-ONCALL is pending.
