# Localisation glossary: Simplified Chinese and Japanese

Terms every translation uses. Source: `src/i18n/locales/en.ts`. Reference points: the Cities: Skylines and SimCity localisations, and how the terms appear in the Chinese and Japanese versions of those games. Where a market has two common words, the one a city-builder player would expect is first.

Status: drafted 2026-12-06 by HAIKU1 for review by CITY-ONCALL (QC). Anything marked **(QC)** is a choice worth checking.

## Name and brand

| English | Simplified Chinese (zh) | Japanese (ja) | Note |
|---|---|---|---|
| Concretta | Concretta | Concretta | Kept in Latin in both languages, including the title and tutorial. No reading in parentheses. |
| Build With Love | 用爱建造 | 愛をこめて建てよう | Tagline. Playful; keep it short. |

## Core game terms

| English | zh | ja | Note |
|---|---|---|---|
| political capital | 政治资本 | 政治資本 | Prose. |
| PC (abbreviation) | PC | PC | Kept as "PC" next to numbers (style guide). |
| vibe | 氛围 | 雰囲気 | Neighborhood vibe overlay. |
| neighborhood | 街区 | 地区 | (QC) zh 街区 is the standard city-builder word. |
| neighborhood trust | 街区信任 | 地区の信頼 | Gloss in tutorial later; see style guide. |
| identity (neighborhood type) | 街区性格 | 地区の性格 | Player term once the PC redesign ships. |
| level | 级 | レベル | "level 2 of 3" becomes 第 2 级 / 全 3 级 and レベル 2 / 3. |
| bulldoze | 拆除 | 撤去 | The tool and its verb. "Bulldoze" in the English is a verb; the Japanese noun 撤去 keeps it neutral. (QC) |
| ordinance | 市政条例 | 条例 | |
| capstone | 标志建筑 | シンボル建築 | Large unique buildings that replace older ones. |
| visitor spending | 游客消费 | 観光客の消費 | Economy line. |
| commute | 通勤 | 通勤 | Used in the commute badge and trip lines. |
| day | 天 / 每天 | 日 / 毎日 | "/day" becomes "/天" in zh and "/日" in ja in labels. (QC) |
| quarter (90 days) | 季度 | 四半期 | Felt-tax window. |
| tick | 更新 | ティック | Developer term. Player copy should use day (TODO 18 will remove most of these). |

## Roads and transport

| English | zh | ja | Note |
|---|---|---|---|
| street | 街道 | 通り | |
| avenue | 林荫大道 | 大通り | Wider street. |
| highway | 高速公路 | ハイウェイ | The starting road link to the region. |
| freeway | 快速路 | 高速道路 | Raised; unlocks at 20k residents. |
| ramp | 匝道 | ランプ | |
| freeway end | 快速路终端 | 高速道路の終端 | The "trumpet" piece where a freeway comes down to ground. |
| cloverleaf | 苜蓿叶立交 | クローバー型インター | Standard term in both. (QC) |
| track | 轨道 | 線路 | Rail track. |
| station | 车站 | 駅 | |
| subway | 地铁 | 地下鉄 | |
| seaport | 海港 | 港 | |
| airport | 机场 | 空港 | |

## Zones

| English | zh | ja |
|---|---|---|
| Residential | 住宅 | 住宅 |
| Commercial | 商业 | 商業 |
| Industrial | 工业 | 工業 |
| zone (noun) | 分区 | ゾーン |

## Services and buildings

| English | zh | ja |
|---|---|---|
| police station | 警察局 | 警察署 |
| fire station | 消防站 | 消防署 |
| school | 学校 | 学校 |
| hospital | 医院 | 病院 |
| park | 公园 | 公園 |
| power plant | 发电厂 | 発電所 |
| water tower | 水塔 | 給水塔 |
| sewage plant | 污水处理厂 | 下水処理場 |
| stadium | 体育场 | スタジアム |
| museum | 博物馆 | 博物館 |
| university | 大学 | 大学 |

## Brand parodies (transcreated, not translated)

These are light parodies of the English names, in the spirit of the originals. Each one is chosen so the joke survives in the target language.

| English | zh | ja |
|---|---|---|
| B-Mart | 贝买超市 | ビーマート |
| Gas-N-Go | 加油走 | ガスンGO |
| Freshly | 鲜鲜 | フレッシュリー |
| ByteShop | 比特店 | バイトショップ |
| The Cup | 那一杯 | ザ・カップ |
| Pizza-X | 披萨X | ピザックス |
| AutoZone | 汽修区 | カーゾーン |
| MegaDrug | 巨无霸药房 | メガクスリ |
| QuickStop | 快停 | クイックストップ |
| EcoMart | 绿购超市 | エコマート |
| L-Shop | 廉价店 | エルショップ |
| StarCoffee | 星咖啡 | スターコーヒー |
| SubWay | 地铁堡 | サブウェー |
| Fruit | 水果 | フルーツ |
| Run | 跑 | ラン |

## Style rules for the translators

- Keep every `{placeholder}` exactly as written.
- Keep the symbols ✗ ⚠ ● ✓ ✦ ◆ and the arrows as they are.
- Arabic numerals and `$` stay. Currency sits where the English puts it.
- Keep UI labels short; they must fit the same buttons and tabs as English.
- Chinese: concise UI style, no polite particles in labels. Japanese: polite but concise, noun phrases in labels, full sentences with 。 in tooltips and toasts.
- Chinese and Japanese have no plural. Where the English has `one` and `many` forms, give the same string twice.
- Keep the game's own voice in playful strings (title, tutorial, toasts about city life), and stay neutral in warnings and tooltips, as the style guide says.
