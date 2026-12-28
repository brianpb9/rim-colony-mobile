# RimFront Mobile — Living Civilization Wave Changelog (Waves 1–50)

> Branch: `codex/rimfront-survival-watch`  
> Live Preview: `https://rimfront-beta.vercel.app/` (Production untouched)  
> Vision: Living-world colony simulation deeper than **RimWorld** & **Norland**, natively built for mobile (`390×844` Portrait & `844×390` Landscape), 100% English in-game UI, zero freebies/nerfs, `< 120 KB` saves, `<= 285 kB` entry JS.

---

## Shipped Waves (Waves 1–25)

| Wave | Commit | Suites / Assertions | Entry JS | Key Highlights |
| :--- | :--- | :--- | :--- | :--- |
| **Waves 1–18** | `...` | 188 suites | `<= 280 kB` | Core survival engine, 15-slot save protection, zero-arbitrage markets, Hybrid Leader+Crew LLM Council, Sticky unlimited API key, Production Hall / Frontier Tavern / Hearth Cafe / Entertainment Hall districts, Family & Generations, Echo Sister Cities, Raider Commander Parley, Dynamic Markets & Artisan Guild Contracts. |
| **Wave 19** | `272c704` | 192 / 41,747 | `273 kB` | Colony Cultural Traditions (max-2 milestone), Public Hearth Assemblies (3 zero-sum dispute rulings), 1-of-1 Ancient Frontier Relics, 2.5D Living Town Square visuals, Live QA micro-polish. |
| **Wave 20** | `5b67336` | 196 / 42,070 | `273 kB` | Wired Culture, Hearings, Frontline Events & Relic modifiers (`+15%` daytime solar, `+18%` cold crops) live across sim, UI & Leader LLM. 16-world 30m survival `16/16`. |
| **Wave 21** | `6049e38` | 200 / 42,329 | `274 kB` | Zero `news-gap` ring buffer (`24` live entries), Seasonal Frontier Fairs, `844×390` Build mode zero-overlap, `390×844` minimap clearance, clean secret reveal grammar, Stage-3 Archon Vault parity, 2.5D craft sparks / nightlife / weather ripples / sky lanterns. |
| **Wave 22** | `8f334f0` | 206 / 42,678 | `274 kB` | Dynamic pop-scaling grow zones + multi-Stove + RimWorld Bulk Cook `×4`; enclosed Indoor Supply & Armory Depot + visible 2.5D stockpiles/shelves & hauler parcels; Goal-driven Tech AI + Socialization Eureka/Inspirations; True Hands-Free Autopilot auto-recruit & auto-trade; Apparel + 3-tier craftable Helmet real combat armor (`62%` cap). |
| **Wave 23** | `bb0da17` | 210 / 43,063 | `274 kB` | RimWorld Modular Starship & Support Hull (`ship_beam`, `ship_engine`, `ship_ai_core`, `ship_casket` + orthogonal BFS `getModularShipChecklist`); 2.5D ship modules & visible colonist/shelf helmets; Combat Armor & Helmet Rack UI + Indoor Depot Ledger & Ship Checklist; Late-game Autopilot ship assembly. 16-world benchmark: `16/16` full survival, **`0` integrity flags (`0 news-gap`)**. |
| **Wave 24** | `0a182aa` | 214 / 43,312 | `275 kB` | 1-Tap `TileContextCard` for Indoor Depots & Modular Starship modules + 3 Wave 23 mobile QA fixes; Paid apparel mending, helmet refurbishing & zero-arbitrage surplus weapon salvage; Paid diplomatic gifts & physical Allied Frontier Rangers; 2.5D 3-stage starship launch spectacle & ally badges. |
| **Wave 25** | `44f5afc` | 218 / 43,600 | `275 kB` | Frontier Diplomacy & Call Allied Rangers UI (`WorldModal`); 1-Tap Mend Coat / Refurbish Helmet / Armory Salvage UI; Leader LLM `send_gift` / `call_allies` directives; Seasonal weather indoor shelter seeking, autumn harvest urgency & cold-chain food preservation (`getColonyFoodPreservationFactor`). Live Mobile QA `390×844` & `844×390`: **0 JS errors, 0px overflow, all checks PASS**. |
| **Wave 26** | *(current)* | 222 / 44,059 | `275 kB` | **RimWorld Production Machines I**: `component` resource + zero-arbitrage trade, `stonecutter`, `machining_table`, `tool_cabinet` (`+12%` ea, max 2 = `+24%` work link), `multi_analyzer` (`+20%` research link), and authentic **electric-only machine breakdowns** requiring 1 real `component` repair (non-electric benches never break). **Living Livestock Ranching & Captive/Warden Governance**: paid `buyLivestock` (Hen/Goat/Sheep/Muffalo, cap 14), daily milk/eggs → `raw_food` & wool → `cloth`, raider detention + Recruit/Ransom/Release UI (`CivicDynastyTab`), `844×390` `LiveDramaRibbon` portrait clearance, and 2.5D machines, golden link lines, electric breakdown sparks & visible grazing herd (`0 Math.random()`). |

---

## RimWorld + Norland Depth Roadmap (Waves 27–50)

- **Wave 27 (IN PROGRESS)**: RimWorld Production & Machines II (`butcher_table`, `nutrient_paste`, `brewery`, `hydroponics_basin`, `sun_lamp`, `electric_smelter`, `biofuel_refinery` -> `chemfuel`, `deep_drill`, `fabrication_bench`) — recipes, power/breakdown integration, TileContextCard repair/control UI & 2.5D sprites.
- **Waves 27–28**: RimWorld Production & Machines II (`butcher_table`, `nutrient_paste` + Hopper, `brewery` & `fermenting_barrel`, `hydroponics_basin` + `sun_lamp`, `electric_smelter`, `biofuel_refinery` -> Chemfuel, `deep_drill`, `drug_lab`, `art_bench`, `fabrication_bench`).
- **Waves 29–30**: RimWorld Power Grid Depth (`wood_generator`, `chemfuel_generator`, `wind_turbine` clearance efficiency, `watermill_generator` riverbank, `geothermal_generator` on steam geysers, `vanometric_cell` quest relic, Battery `Zzzt` & `power_switch` / conduits).
- **Waves 31–33**: RimWorld Weapons & Layered Armor Depth (Damage, Armor Penetration, Stopping Power, Burst Count, Warmup/Cooldown, Quality multipliers; Sharp/Blunt/Heat armor by body coverage; Flak -> Recon / Marine / Cataphract Power Armor; Shield Belts; Smithy -> Machining -> Fabrication tiers).
- **Waves 34–36**: RimWorld Security & Defense (Sandbags/Barricades `55%` cover & Wall corner-peek `75%` cover; Mini-turret, Autocannon, Uranium Slug, Firefoam Turret, Rocketswarm Launcher, Mortar Artillery; Spike Traps & HE/EMP/Firefoam/Incendiary/Smoke IEDs).
- **Waves 37–39**: Structures, Furniture, Temperature & Misc (`autodoor` 4× speed 50W, `bridge`, `roof_column`, `fence`; Double/Royal/Hospital beds, Dresser & End Table comfort links, Room Vents, Passive Cooler, Freezer chain; Comms Console, Orbital Trade Beacon, Transport Pods, Chess/Billiards).
- **Waves 40–43**: RimWorld DLC-Inspired Systems & Norland Court/Dynasty Depth (Ideology Roles/Rituals, Biotech Children/Education/Mech Gestator, Anomaly Monolith/Containment, Odyssey Gravship/Fishing; Norland Noble Houses/Titles, Court Intrigue, Books/Knowledge Lineage, Blackmail/Ambition/Betrayal).
- **Waves 44–47**: Living World AI, Multi-District Autonomous Cities & Hybrid Leader+Crew LLM Orchestration (Autonomous machine/power/defense/ranch/hospital scaling, strategic sieges/breachers, Echo federation diplomacy/trade/wars).
- **Waves 48–50**: 2.5D Visual Masterpiece, Mobile UX 10/10 Pass, Multi-Seed 30m/Day-100/Day-300 Stress Benchmarks, Live Mobile Browser QA (`390×844` & `844×390`) & Wave 50 Final Release Verification.
