import {
  EdictId,
  ExtendedResourceType,
  HelmetKind,
  HelmetQuality,
  PrefabId,
  ResourceType,
  RoleType,
  ScenarioType,
  StructureType,
  TechId,
  WeaponType,
} from './types';

export const MAP_WIDTH = 72;
export const MAP_HEIGHT = 50;
export const TILE_SIZE = 40;

// 1 game day = 120 real seconds at 1x speed (38s at 3x, 24s at 5x)
export const TREE_WOOD = 22;
export const SECONDS_PER_DAY = 120;
export const DAYS_PER_SEASON = 3; // 4 seasons * 3 days = 12-day Frontier Year!

export interface StructureDef {
  id: StructureType;
  name: string;
  shortName: string;
  category: 'structure' | 'furniture' | 'defense' | 'floor' | 'special' | 'production';
  cost: Partial<Record<ExtendedResourceType, number>>;
  maxHp: number;
  work: number;
  walkable: boolean;
  moveCost: number;
  cover: number;
  lightRadius: number;
  powerUse?: number;
  powerDraw?: number;
  description: string;
  helpTip?: string;
  gridNote?: string;
  color: string;
  requiresTech?: TechId;
}

export const STRUCTURES: Record<StructureType, StructureDef> = {
  wood_wall: {
    id: 'wood_wall',
    name: 'Wood Wall',
    shortName: 'Wall',
    category: 'structure',
    cost: { wood: 5 },
    maxHp: 140,
    work: 2.0,
    walkable: false,
    moveCost: 999,
    cover: 0.72,
    lightRadius: 0,
    description: 'Blocks enemies and encloses warm rooms. Drag 3x3+ for hollow walls.',
    helpTip: 'Drag to draw a hollow room automatically. Enclose walls + 1 Door to shelter beds inside.',
    color: '#8b5a2b',
  },
  stone_wall: {
    id: 'stone_wall',
    name: 'Stone Wall',
    shortName: 'Stone',
    category: 'structure',
    cost: { stone: 5 },
    maxHp: 340,
    work: 3.4,
    walkable: false,
    moveCost: 999,
    cover: 0.82,
    lightRadius: 0,
    description: 'Fireproof fortified wall with high HP.',
    helpTip: 'Drag to draw a hollow room automatically. Enclose walls + 1 Door to shelter beds inside.',
    color: '#7c8594',
  },
  door: {
    id: 'door',
    name: 'Wood Door',
    shortName: 'Door',
    category: 'structure',
    cost: { wood: 12 },
    maxHp: 110,
    work: 2.2,
    walkable: true,
    moveCost: 1.25,
    cover: 0.3,
    lightRadius: 0,
    description: 'Tap any wall to swap directly into a door. Colonists pass freely.',
    helpTip: 'Tap any wall to swap in a Door so colonists can enter and the room stays enclosed.',
    color: '#b07b42',
  },
  bed: {
    id: 'bed',
    name: 'Bed',
    shortName: 'Bed',
    category: 'furniture',
    cost: { wood: 18 },
    maxHp: 90,
    work: 2.8,
    walkable: true,
    moveCost: 1.25,
    cover: 0.15,
    lightRadius: 0,
    description: 'Fast rest & +5 Mood. Put in an enclosed room for Bedroom bonus.',
    helpTip: 'Gives colonists restful sleep. Must be inside an enclosed room (walls/rock + door) to count as a Sheltered Bed.',
    color: '#3b82f6',
  },
  med_bed: {
    id: 'med_bed',
    name: 'Med Bed',
    shortName: 'MedBed',
    category: 'furniture',
    cost: { steel: 15, wood: 12 },
    maxHp: 120,
    work: 3.8,
    walkable: true,
    moveCost: 1.25,
    cover: 0.15,
    lightRadius: 0,
    description: 'Heals injuries & boosts illness immunity 2x faster. Requires Field Medicine.',
    helpTip: 'Speeds up injury healing & counts as a Sheltered Bed when placed inside an enclosed room.',
    color: '#e2e8f0',
    requiresTech: 'medicine_craft',
  },
  prison_bed: {
    id: 'prison_bed',
    name: 'Prison Cot',
    shortName: 'Prison',
    category: 'furniture',
    cost: { wood: 14 },
    maxHp: 85,
    work: 2.2,
    walkable: true,
    moveCost: 1.25,
    cover: 0.1,
    lightRadius: 0,
    description: 'Designates a Prison Cell for captured raiders & lowers recruit cost.',
    color: '#f59e0b',
  },
  table: {
    id: 'table',
    name: 'Dining Table',
    shortName: 'Table',
    category: 'furniture',
    cost: { wood: 15 },
    maxHp: 85,
    work: 2.2,
    walkable: false,
    moveCost: 999,
    cover: 0.25,
    lightRadius: 0,
    description: 'Prevents "Ate without table -3" & hosts social colony meals (+4 Mood).',
    color: '#a16207',
  },
  shelf: {
    id: 'shelf',
    name: 'Storage Shelf',
    shortName: 'Shelf',
    category: 'furniture',
    cost: { wood: 12 },
    maxHp: 80,
    work: 1.8,
    walkable: true,
    moveCost: 1.2,
    cover: 0.2,
    lightRadius: 0,
    description: 'Tidy storage that boosts room impressiveness & +3 Colony Beauty.',
    color: '#92400e',
  },
  tool_cabinet: {
    id: 'tool_cabinet',
    name: 'Tool Cabinet',
    shortName: 'Tool Cab',
    category: 'furniture',
    cost: { steel: 30, wood: 10 },
    maxHp: 110,
    work: 3.0,
    walkable: false,
    moveCost: 999,
    cover: 0.3,
    lightRadius: 0,
    powerDraw: 0,
    description: 'Passive mechanics chest boosting nearby workshop work speed +12% each (max 2 cabinets = +24% within 5 tiles). No power needed.',
    helpTip: 'Place within 5 tiles of workshops (Forge, Mill, Loom, Sewing, Stonecutter, Machining Table) for +12% speed per cabinet, capped at 2 (+24%).',
    color: '#dc2626',
  },
  horseshoe_pin: {
    id: 'horseshoe_pin',
    name: 'Horseshoe Pin',
    shortName: 'Fun',
    category: 'furniture',
    cost: { wood: 10 },
    maxHp: 55,
    work: 1.4,
    walkable: true,
    moveCost: 1.05,
    cover: 0,
    lightRadius: 0,
    description: 'Recreation activity! Restores Joy & gives +6 Mood.',
    color: '#eab308',
  },
  tavern_bar: {
    id: 'tavern_bar',
    name: 'Frontier Tavern Bar',
    shortName: 'Tavern',
    category: 'furniture',
    cost: { wood: 25, steel: 8 },
    maxHp: 130,
    work: 4.0,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 4.5,
    description: 'Polished timber bar counter with warm amber lanterns. Hosts evening drinks & stories (+10 Mood, Joy & Social).',
    helpTip: 'Place inside an enclosed hall to establish a Frontier Tavern where colonists unwind and bond after shifts.',
    color: '#b45309',
  },
  hearth_cafe: {
    id: 'hearth_cafe',
    name: 'Hearth Cafe Counter',
    shortName: 'Cafe',
    category: 'furniture',
    cost: { wood: 22, stone: 10 },
    maxHp: 135,
    work: 3.8,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 4.2,
    description: 'Brick hearth oven and cafe counter serving warm brews & pastries (+9 Mood, Comfort & Joy).',
    helpTip: 'Place inside an enclosed hall to establish a Hearth Cafe that radiates gentle warmth and restores morale.',
    color: '#d97706',
  },
  game_hall: {
    id: 'game_hall',
    name: 'Game & Music Table',
    shortName: 'Games',
    category: 'furniture',
    cost: { wood: 18, steel: 6 },
    maxHp: 110,
    work: 3.2,
    walkable: false,
    moveCost: 999,
    cover: 0.25,
    lightRadius: 2.5,
    description: 'Carved board-game & music recreation table with stools. Relieves stress & strengthens friendships (+9 Mood & Joy).',
    helpTip: 'Place inside an enclosed hall to create an Entertainment Hall for evening games, music, and stress relief.',
    color: '#9333ea',
  },
  grave: {
    id: 'grave',
    name: 'Stone Grave',
    shortName: 'Grave',
    category: 'furniture',
    cost: { stone: 8 },
    maxHp: 140,
    work: 2.6,
    walkable: true,
    moveCost: 1.2,
    cover: 0.15,
    lightRadius: 0,
    description: 'Bury fallen colonists with honor & epitaphs so friends can visit.',
    color: '#94a3b8',
  },
  lamp: {
    id: 'lamp',
    name: 'Standing Lamp',
    shortName: 'Lamp',
    category: 'furniture',
    cost: { steel: 8 },
    maxHp: 60,
    work: 1.4,
    walkable: true,
    moveCost: 1.05,
    cover: 0,
    lightRadius: 7.5,
    powerUse: 40,
    powerDraw: 40,
    description: 'Bright electric indoor/outdoor lamp (40W). Requires Electricity.',
    helpTip: 'Lights a wide radius and prevents dark-room mood penalties. Draws -40W (auto-linked to colony grid, no cables needed).',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#fde047',
    requiresTech: 'electricity',
  },
  heater: {
    id: 'heater',
    name: 'Electric Heater',
    shortName: 'Heater',
    category: 'furniture',
    cost: { steel: 16 },
    maxHp: 85,
    work: 2.4,
    walkable: true,
    moveCost: 1.15,
    cover: 0.1,
    lightRadius: 2.2,
    powerUse: 90,
    powerDraw: 90,
    description: 'Warms enclosed rooms through Winter & Cold Snaps (90W). Requires Electricity.',
    helpTip: 'Warms rooms in freezing weather. Draws -90W (auto-linked colony-wide, no wires needed).',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#fb7185',
    requiresTech: 'electricity',
  },
  cooler: {
    id: 'cooler',
    name: 'Freezer Cooler',
    shortName: 'Cooler',
    category: 'furniture',
    cost: { steel: 18 },
    maxHp: 85,
    work: 2.6,
    walkable: false,
    moveCost: 999,
    cover: 0.3,
    lightRadius: 0,
    powerUse: 110,
    powerDraw: 110,
    description: 'Cools rooms in Heatwaves & stops food spoilage (110W). Requires Electricity.',
    helpTip: 'Cools rooms & preserves food in heatwaves. Draws -110W (auto-linked colony-wide, no wires needed).',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#38bdf8',
    requiresTech: 'electricity',
  },
  solar_panel: {
    id: 'solar_panel',
    name: 'Solar Panel',
    shortName: 'Solar',
    category: 'special',
    cost: { steel: 25, wood: 10 },
    maxHp: 130,
    work: 3.6,
    walkable: false,
    moveCost: 999,
    cover: 0.3,
    lightRadius: 0,
    description: 'Generates +420W during daytime (06:00–19:00). Pair with Batteries!',
    helpTip: 'Generates +420W in daylight (06:00–19:00). Auto-connects colony-wide to ALL Batteries & machines — no cables or distance limit! Pair with a Battery for night power.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#0284c7',
    requiresTech: 'electricity',
  },
  battery: {
    id: 'battery',
    name: 'Power Battery',
    shortName: 'Battery',
    category: 'special',
    cost: { steel: 18 },
    maxHp: 100,
    work: 2.8,
    walkable: false,
    moveCost: 999,
    cover: 0.25,
    lightRadius: 0,
    description: 'Stores 600 Wh from Solar Panels to power turrets & stoves overnight.',
    helpTip: 'Stores 600 Wh (supplies up to 320W overnight). Auto-connects to Solar Panels at ANY distance across the map — no wires needed! Place indoors to keep safe from raiders.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#10b981',
    requiresTech: 'electricity',
  },
  spike_trap: {
    id: 'spike_trap',
    name: 'Spike Trap',
    shortName: 'Trap',
    category: 'defense',
    cost: { wood: 12, steel: 6 },
    maxHp: 60,
    work: 2.4,
    walkable: true,
    moveCost: 1.05,
    cover: 0,
    lightRadius: 0,
    description: 'Snaps on raiders for 42 dmg + heavy bleed!',
    helpTip: 'Hidden spike trap that damages & slows raiders crossing it.',
    color: '#dc2626',
  },
  campfire: {
    id: 'campfire',
    name: 'Campfire',
    shortName: 'Fire',
    category: 'furniture',
    cost: { wood: 12 },
    maxHp: 70,
    work: 1.8,
    walkable: true,
    moveCost: 1.4,
    cover: 0,
    lightRadius: 6.2,
    description: 'Cooks Simple Meals, warms colonists & anchors evening hearth gatherings.',
    helpTip: 'Cooks raw food and radiates warmth (6-tile radius) with zero electricity needed.',
    color: '#f97316',
  },
  stove: {
    id: 'stove',
    name: 'Electric Stove',
    shortName: 'Stove',
    category: 'furniture',
    cost: { steel: 22, wood: 10 },
    maxHp: 140,
    work: 4.0,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 2.8,
    powerUse: 140,
    powerDraw: 140,
    description: 'Cooks Fine Meals 2x faster when powered (140W). Requires Electricity.',
    helpTip: 'Draws 140 W. Autopilot switches its own stoves off between meals and uses a campfire when charge is low.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#64748b',
    requiresTech: 'electricity',
  },
  sewing_table: {
    id:'sewing_table', name:'Sewing table', shortName:'Sewing', category:'production',
    cost:{wood:18,steel:5}, maxHp:120, work:4, walkable:false, moveCost:999, cover:0.3,
    lightRadius:0, color:'#79bdb0', description:'Order coats and work gear for individual residents. Uses cloth from harvested fibers.',
  },
  loom: {
    id:'loom', name:'Weaving loom', shortName:'Loom', category:'production',
    cost:{wood:22,steel:3}, maxHp:120, work:4, walkable:false, moveCost:999, cover:0.3,
    lightRadius:0, color:'#d09974', description:'Weave harvested fiber into cloth for clothing orders.',
  },
  mill: {
    id:'mill', name:'Grain mill', shortName:'Mill', category:'production',
    cost:{wood:18,steel:4}, maxHp:120, work:4, walkable:false, moveCost:999, cover:0.3,
    lightRadius:0, color:'#edbd72', description:'Mill raw food into flour and bake travel bread. A miller works here.',
  },
  forge: {
    id:'forge', name:'Charcoal forge', shortName:'Forge', category:'production',
    cost:{wood:12,steel:12}, maxHp:120, work:4, walkable:false, moveCost:999, cover:0.3,
    lightRadius:0, color:'#e98752', description:'Work steel into tools and fittings. Uses wood as fuel.',
  },
  herb_bench: {
    id:'herb_bench', name:'Herbalist bench', shortName:'Herbalist', category:'production',
    cost:{wood:16,steel:4}, maxHp:120, work:4, walkable:false, moveCost:999, cover:0.3,
    lightRadius:0, color:'#92c37c', description:'Turn plant fiber and food into bandages for the infirmary.',
  },
  irrigator: {
    id:'irrigator', name:'Irrigation tank', shortName:'Irrigation', category:'production',
    cost:{wood:16,steel:12}, maxHp:120, work:4, walkable:false, moveCost:999, cover:0.3,
    lightRadius:0, color:'#73c8e7', description:'Gravity-fed water. Crops within five tiles grow 35% faster in total. No power needed.', requiresTech:'irrigation',
  },
  stonecutter: {
    id: 'stonecutter',
    name: "Stonecutter's Table",
    shortName: 'Stonecut',
    category: 'production',
    cost: { wood: 25, steel: 10 },
    maxHp: 130,
    work: 4.0,
    walkable: false,
    moveCost: 999,
    cover: 0.3,
    lightRadius: 0,
    powerDraw: 0,
    description: 'Manual stoneworking bench for cutting masonry blocks. Non-electric (0W) and never suffers electrical breakdowns.',
    helpTip: 'Non-electric production bench. Links with nearby Tool Cabinets (+12% work speed each, max 2 = +24%). Never breaks down.',
    color: '#94a3b8',
  },
  machining_table: {
    id: 'machining_table',
    name: 'Machining Table',
    shortName: 'Machine',
    category: 'production',
    cost: { steel: 45, wood: 15, component: 2 },
    maxHp: 150,
    work: 5.5,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 1.8,
    powerUse: 150,
    powerDraw: 150,
    description: 'Electric lathe & assembly bench (150W) for crafting firearms and precision components. Links with Tool Cabinets.',
    helpTip: 'Draws 150W on the colony grid. Links with up to 2 Tool Cabinets (+24% speed). Electric machine: rare breakdowns cost 1 Component to repair.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#3b82f6',
    requiresTech: 'electricity',
  },
  butcher_table: {
    id: 'butcher_table',
    name: 'Butcher Table',
    shortName: 'Butcher',
    category: 'production',
    cost: { wood: 35, steel: 8 },
    maxHp: 125,
    work: 3.5,
    walkable: false,
    moveCost: 999,
    cover: 0.3,
    lightRadius: 0,
    powerDraw: 0,
    description: 'Solid oak butcher block increasing hunted wildlife meat yield by +25%. Non-electric (0W) and never suffers electrical breakdowns.',
    helpTip: 'Non-electric production bench (+25% bonus Raw Food from wildlife hunts). Links with Tool Cabinets (+12% each, max 2). Never breaks down.',
    color: '#b45309',
  },
  nutrient_paste: {
    id: 'nutrient_paste',
    name: 'Nutrient Paste Dispenser',
    shortName: 'Paste',
    category: 'production',
    cost: { steel: 45, component: 2 },
    maxHp: 165,
    work: 5.2,
    walkable: false,
    moveCost: 999,
    cover: 0.4,
    lightRadius: 2.0,
    powerUse: 200,
    powerDraw: 200,
    description: 'High-efficiency electric food hopper (200W) dispensing 4 Paste Meals from 4 Raw Food (2x more efficient than stove cooking).',
    helpTip: 'Draws 200W on the colony grid. Converts 4 Raw Food into 4 Meals. Electric machine: rare breakdowns cost 1 Component to repair.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#10b981',
    requiresTech: 'electricity',
  },
  brewery: {
    id: 'brewery',
    name: 'Brewery & Barrel',
    shortName: 'Brewery',
    category: 'production',
    cost: { wood: 30, steel: 10 },
    maxHp: 130,
    work: 3.8,
    walkable: false,
    moveCost: 999,
    cover: 0.3,
    lightRadius: 1.5,
    powerDraw: 0,
    description: 'Copper mash kettle and oak barrel brewing Frontier Ale from 4 Raw Food & 2 Wood for tavern Silver and +4 colonist Mood. Non-electric (0W).',
    helpTip: 'Non-electric production bench. Brews Frontier Ale on a bounded fermentation cooldown for Silver and morale. Never breaks down.',
    color: '#d97706',
  },
  hydroponics_basin: {
    id: 'hydroponics_basin',
    name: 'Hydroponics Basin',
    shortName: 'Hydro',
    category: 'production',
    cost: { steel: 35, component: 1 },
    maxHp: 120,
    work: 4.4,
    walkable: false,
    moveCost: 999,
    cover: 0.25,
    lightRadius: 2.4,
    powerUse: 70,
    powerDraw: 70,
    description: 'Powered indoor grow trough (70W) yielding steady Raw Food year-round, even through Winter frost, Tundra snow, or Desert heat.',
    helpTip: 'Draws 70W on the colony grid. Harvests periodic Raw Food whenever powered and operational regardless of season. Electric machine.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#06b6d4',
    requiresTech: 'electricity',
  },
  biofuel_refinery: {
    id: 'biofuel_refinery',
    name: 'Biofuel Refinery',
    shortName: 'Refinery',
    category: 'production',
    cost: { steel: 45, wood: 10, component: 2 },
    maxHp: 160,
    work: 5.5,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 2.0,
    powerUse: 170,
    powerDraw: 170,
    description: 'Electric chemical distillery (170W) refining 12 Wood or 10 Raw Food into 8 Chemfuel for industry and trade.',
    helpTip: 'Draws 170W on the colony grid. Converts Timber or Raw Food into Chemfuel. Links with Tool Cabinets. Electric machine.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#f59e0b',
    requiresTech: 'electricity',
  },
  fabrication_bench: {
    id: 'fabrication_bench',
    name: 'Fabrication Bench',
    shortName: 'Fabricate',
    category: 'production',
    cost: { steel: 70, silver: 40, component: 3 },
    maxHp: 180,
    work: 6.5,
    walkable: false,
    moveCost: 999,
    cover: 0.4,
    lightRadius: 2.6,
    powerUse: 250,
    powerDraw: 250,
    description: 'Spacer-grade CNC fabricator (250W) assembling 10 Steel into 1 precision Component. Requires Composite Armory.',
    helpTip: 'Draws 250W on the colony grid. Turns 10 Steel into 1 Component so mature colonies never run dry. Links with Tool Cabinets. Electric machine.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#38bdf8',
    requiresTech: 'armory',
  },
  electric_smelter: {
    id: 'electric_smelter',
    name: 'Electric Smelter',
    shortName: 'Smelter',
    category: 'production',
    cost: { steel: 65, stone: 25, component: 2 },
    maxHp: 170,
    work: 5.8,
    walkable: false,
    moveCost: 999,
    cover: 0.4,
    lightRadius: 2.6,
    powerUse: 175,
    powerDraw: 175,
    description: 'Electric furnace (175W) that melts stone slag and surplus weapons into usable Steel. Requires Electricity.',
    helpTip: 'Draws 175W on the colony grid. Smelts 14 Stone & 4 Wood into +8 Steel, or melts surplus armory weapons for bonus Steel. Links with Tool Cabinets. Electric machine.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#ea580c',
    requiresTech: 'electricity',
  },
  deep_drill: {
    id: 'deep_drill',
    name: 'Deep Drill',
    shortName: 'Drill',
    category: 'production',
    cost: { steel: 75, component: 3 },
    maxHp: 185,
    work: 6.2,
    walkable: false,
    moveCost: 999,
    cover: 0.4,
    lightRadius: 2.0,
    powerUse: 200,
    powerDraw: 200,
    description: 'Powered deep-core drill (200W) that extracts underground Steel and Stone ore once electricity is online.',
    helpTip: 'Draws 200W on the colony grid. Extracts 8 Steel & 6 Stone per day while powered (up to 3 counting drills), plus manual core extraction. Electric machine.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#f59e0b',
    requiresTech: 'stonecutting',
  },
  drug_lab: {
    id: 'drug_lab',
    name: 'Drug Lab',
    shortName: 'Drug Lab',
    category: 'production',
    cost: { wood: 35, steel: 30, stone: 15 },
    maxHp: 140,
    work: 4.5,
    walkable: false,
    moveCost: 999,
    cover: 0.3,
    lightRadius: 1.6,
    powerDraw: 0,
    description: 'Non-electric apothecary bench (0W) for synthesizing field Medicine; never suffers electric breakdowns.',
    helpTip: 'Non-electric production bench (0W). Synthesizes +2 Medicine from 12 Raw Food, 12 Wood, and 10 Silver. Links with Tool Cabinets (+12% each, max 2). Never breaks down.',
    color: '#10b981',
    requiresTech: 'medicine_craft',
  },
  art_bench: {
    id: 'art_bench',
    name: 'Art Bench',
    shortName: 'Art',
    category: 'production',
    cost: { wood: 45, stone: 20 },
    maxHp: 130,
    work: 4.0,
    walkable: false,
    moveCost: 999,
    cover: 0.3,
    lightRadius: 0,
    powerDraw: 0,
    description: "Non-electric sculptor's bench (0W) for carving Frontier Sculptures that boost colony morale and trade value; never suffers electric breakdowns.",
    helpTip: 'Non-electric production bench (0W). Carves Frontier Sculptures from 24 Stone & 16 Wood for permanent colony beauty (+12 max) or Silver trade. Links with Tool Cabinets. Never breaks down.',
    color: '#a78bfa',
  },
  sun_lamp: {
    id: 'sun_lamp',
    name: 'Sun Lamp',
    shortName: 'Sun Lamp',
    category: 'production',
    cost: { steel: 35, component: 1 },
    maxHp: 110,
    work: 3.6,
    walkable: true,
    moveCost: 1.15,
    cover: 0.1,
    lightRadius: 6.5,
    powerUse: 350,
    powerDraw: 350,
    description: 'Daytime-only 350W horticultural grow lamp boosting nearby hydroponics basins by +35% during 06:00-20:00 (0W at night).',
    helpTip: 'Draws 350W during 06:00-20:00 and sleeps at 0W overnight (20:00-06:00). Boosts powered Hydroponics Basins within 4 tiles by +35% (max 1 lamp per basin). Electric machine.',
    gridNote: 'Auto-linked colony-wide (06:00-20:00 active)',
    color: '#facc15',
    requiresTech: 'electricity',
  },
  research_bench: {
    id: 'research_bench',
    name: 'Research Desk',
    shortName: 'Desk',
    category: 'special',
    cost: { wood: 25, steel: 15 },
    maxHp: 110,
    work: 4.2,
    walkable: false,
    moveCost: 999,
    cover: 0.25,
    lightRadius: 2.4,
    powerUse: 80,
    powerDraw: 0,
    description: 'Unlocks Electricity, Armory, Medicine, Turrets & Starship (+35% faster when powered; +20% with Multi-Analyzer).',
    helpTip: 'Unlocks tech tree projects. Works unpowered, or draws -80W on the auto-linked grid for faster research. Link a Multi-Analyzer within 5 tiles for +20% speed.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#a855f7',
  },
  multi_analyzer: {
    id: 'multi_analyzer',
    name: 'Multi-Analyzer',
    shortName: 'Analyzer',
    category: 'special',
    cost: { steel: 40, silver: 35, component: 2 },
    maxHp: 140,
    work: 5.5,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 3.5,
    powerUse: 120,
    powerDraw: 120,
    description: 'Electric research link pedestal (120W) that boosts nearby Research Desk speed by +20% within 5 tiles.',
    helpTip: 'Place within 5 tiles of a Research Desk with grid power for +20% research speed. Electric machine: rare breakdowns cost 1 Component to repair.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#06b6d4',
    requiresTech: 'electricity',
  },
  torch: {
    id: 'torch',
    name: 'Torch',
    shortName: 'Torch',
    category: 'furniture',
    cost: { wood: 8 },
    maxHp: 50,
    work: 1.1,
    walkable: true,
    moveCost: 1.05,
    cover: 0,
    lightRadius: 6.8,
    description: 'Warm firelight that cuts through night darkness and warms nearby tiles.',
    color: '#fbbf24',
  },
  sandbag: {
    id: 'sandbag',
    name: 'Sandbags',
    shortName: 'Cover',
    category: 'defense',
    cost: { wood: 4, stone: 3 },
    maxHp: 180,
    work: 1.8,
    walkable: true,
    moveCost: 1.8,
    cover: 0.6,
    lightRadius: 0,
    description: '60% ballistic cover for drafted shooters.',
    helpTip: 'Gives drafted colonists strong ballistic cover during raids.',
    color: '#c2a679',
  },
  turret: {
    id: 'turret',
    name: 'Auto-Turret',
    shortName: 'Turret',
    category: 'defense',
    cost: { steel: 32, wood: 10 },
    maxHp: 160,
    work: 5.0,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 2.5,
    powerUse: 150,
    powerDraw: 150,
    description: 'Automated defense gun (requires 150W power; offline during blackouts/flares).',
    helpTip: 'Auto-fires at hostiles. Draws -150W from the colony grid (auto-linked, no wires needed). Pair Solar + Battery so turrets stay online at night.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#38bdf8',
    requiresTech: 'precision_turrets',
  },
  mortar: {
    id: 'mortar',
    name: 'Mortar Artillery',
    shortName: 'Mortar',
    category: 'defense',
    cost: { steel: 50, wood: 20 },
    maxHp: 180,
    work: 6.0,
    walkable: false,
    moveCost: 999,
    cover: 0.4,
    lightRadius: 0,
    description: 'Long-range 26-tile explosive shells (AoE blast!).',
    color: '#f97316',
    requiresTech: 'precision_turrets',
  },
  ship_reactor: {
    id: 'ship_reactor',
    name: 'Ship Reactor',
    shortName: 'Ship',
    category: 'special',
    cost: { steel: 90, wood: 40, stone: 30 },
    maxHp: 450,
    work: 8.0,
    walkable: false,
    moveCost: 999,
    cover: 0.5,
    lightRadius: 7.5,
    powerUse: 200,
    powerDraw: 200,
    description: 'Endgame! Connect Structural Beams, Thrusters, AI Core & Caskets + 200W grid power to lift off from Drift-7.',
    helpTip: 'Core of your Modular Starship. Link 2+ Structural Beams, 2+ Thruster Engines, 1+ AI Core & Cryptosleep Caskets orthogonally, with +200W colony power.',
    gridNote: 'Auto-linked colony-wide (no distance limit)',
    color: '#22d3ee',
    requiresTech: 'starship',
  },
  ship_beam: {
    id: 'ship_beam',
    name: 'Ship Structural Beam',
    shortName: 'Beam',
    category: 'special',
    cost: { steel: 18, wood: 6 },
    maxHp: 320,
    work: 4.0,
    walkable: false,
    moveCost: 999,
    cover: 0.55,
    lightRadius: 0,
    description: 'Reinforced titanium hull spine connecting modular starship components orthogonally.',
    helpTip: 'Connect Ship Reactor, Thruster Engines, AI Computer Core & Cryptosleep Caskets orthogonally (2+ Beams required).',
    color: '#94a3b8',
    requiresTech: 'starship',
  },
  ship_engine: {
    id: 'ship_engine',
    name: 'Ship Thruster Engine',
    shortName: 'Thruster',
    category: 'special',
    cost: { steel: 36, wood: 12, stone: 8 },
    maxHp: 360,
    work: 6.0,
    walkable: false,
    moveCost: 999,
    cover: 0.45,
    lightRadius: 3.0,
    description: 'Orbital thruster nacelle providing escape propulsion. Connect 2+ to the ship hull.',
    helpTip: 'Attach orthogonally to the Ship Reactor or Structural Beams. At least 2 connected Thruster Engines are required for launch.',
    color: '#f97316',
    requiresTech: 'starship',
  },
  ship_ai_core: {
    id: 'ship_ai_core',
    name: 'Ship Computer & Sensor Core',
    shortName: 'AI Core',
    category: 'special',
    cost: { steel: 45, wood: 16, stone: 12 },
    maxHp: 300,
    work: 6.5,
    walkable: false,
    moveCost: 999,
    cover: 0.4,
    lightRadius: 4.5,
    description: 'Orbital flight computer & sensor cluster for ascent navigation. Connect 1+ to the ship hull.',
    helpTip: 'Attach orthogonally to the Ship Reactor or Structural Beams. Required for launch telemetry & orbital guidance.',
    color: '#38bdf8',
    requiresTech: 'starship',
  },
  ship_casket: {
    id: 'ship_casket',
    name: 'Ship Cryptosleep Casket',
    shortName: 'Casket',
    category: 'special',
    cost: { steel: 22, wood: 8 },
    maxHp: 280,
    work: 4.5,
    walkable: false,
    moveCost: 999,
    cover: 0.4,
    lightRadius: 2.0,
    description: 'Pressurized stasis pod protecting escaping colonists. Connect 1 per settler (up to 6).',
    helpTip: 'Attach orthogonally to the Ship Reactor or Structural Beams. Build 1 connected Casket per camp colonist (capped at 6).',
    color: '#34d399',
    requiresTech: 'starship',
  },
  wood_floor: {
    id: 'wood_floor',
    name: 'Wood Floor',
    shortName: 'W.Floor',
    category: 'floor',
    cost: { wood: 2 },
    maxHp: 100,
    work: 0.8,
    walkable: true,
    moveCost: 0.82,
    cover: 0,
    lightRadius: 0,
    description: '+18% walk speed & boosts room impressiveness.',
    color: '#9a6b3e',
  },
  stone_floor: {
    id: 'stone_floor',
    name: 'Stone Tile',
    shortName: 'S.Floor',
    category: 'floor',
    cost: { stone: 2 },
    maxHp: 150,
    work: 1.0,
    walkable: true,
    moveCost: 0.8,
    cover: 0,
    lightRadius: 0,
    description: '+20% walk speed, fireproof & durable room floor.',
    color: '#8892a0',
  },
};

export interface TechDef {
  id: TechId;
  name: string;
  cost: number;
  requires?: TechId[];
  discoveryHint?: string;
  description: string;
  effectSummary: string;
  color: string;
}

export const TECH_TREE: TechDef[] = [
  {
    id: 'electricity',
    name: 'Solar & Batteries',
    cost: 120,
    discoveryHint: 'Build a Research Desk and mine steel ore (+20% discovery boost).',
    description: 'Harness solar grids and battery banks for modern frontier machines.',
    effectSummary: 'Unlocks Solar Panel, Battery, Electric Stove, Lamp, Heater & Freezer!',
    color: '#eab308',
  },
  {
    id: 'stonecutting',
    name: 'Advanced Mining',
    cost: 130,
    discoveryHint: 'Mine 3+ stone or ore veins (+20% discovery boost).',
    description: 'Improved core drills and reinforced stone masonry techniques.',
    effectSummary: '+50% Steel & Stone yield when mining.',
    color: '#94a3b8',
  },
  {
    id: 'armory',
    name: 'Composite Armory',
    cost: 190,
    requires: ['electricity'],
    discoveryHint: 'Repel a frontier raid or salvage enemy gear (+20% discovery boost).',
    description: 'Forge Composite Vests and precision frontier firearms.',
    effectSummary: 'Unlocks Composite Vest (-35% dmg), Heavy SMG & Arc-Rail Carbine crafting.',
    color: '#f59e0b',
  },
  {
    id: 'medicine_craft',
    name: 'Field Medicine',
    cost: 165,
    discoveryHint: 'Treat an injured colonist in camp (+20% discovery boost).',
    description: 'Surgical med beds, limb triage, and antiseptic compounds.',
    effectSummary: 'Unlocks Med Bed, +50% heal/immunity speed & +4 Medicine.',
    color: '#ef4444',
  },
  {
    id: 'precision_turrets',
    name: 'Gun Turrets & Mortars',
    cost: 260,
    requires: ['electricity', 'armory'],
    discoveryHint: 'Defeat 2 raids or scout an Outpost (+15% discovery boost).',
    description: 'Automated optical turrets (150W) and long-range mortar batteries.',
    effectSummary: 'Unlocks Auto-Turret & Mortar Artillery!',
    color: '#38bdf8',
  },
  {
    id: 'starship',
    name: 'Orbital Launch Drive',
    cost: 420,
    requires: ['electricity', 'precision_turrets'],
    discoveryHint: 'Investigate a Drift-7 Signal or Bunker node (+15% discovery boost).',
    description: 'Design a modular orbital starship with reactor, structural beams, thruster engines, AI sensor core & cryptosleep caskets.',
    effectSummary: 'Unlocks Ship Reactor, Structural Beams, Thruster Engines, AI Core & Cryptosleep Caskets to launch & win!',
    color: '#22d3ee',
  },
  {
    id:'weaving', name:'Pattern cutting', cost:105, requires:[], color:'#79bdb0',
    description:'Cut durable patterns for specialist work gear.', effectSummary:'Unlock advanced garments at the sewing table.',
  },
  {
    id:'horticulture', name:'Horticulture', cost:100, requires:[], color:'#d09974',
    description:'Select high-yield seeds and improve field care.', effectSummary:'+1 yield for food crops and yarrow.',
  },
  {
    id:'irrigation', name:'Gravity irrigation', cost:130, requires:['horticulture'], color:'#edbd72',
    description:'Water the fields with raised storage tanks.', effectSummary:'+15% growth everywhere. Tanks raise this to +35% nearby.',
  },
  {
    id:'milling', name:'Stone milling', cost:115, requires:['horticulture'], color:'#e98752',
    description:'Improve stone grinding and preserve extra flour.', effectSummary:'Mill 3 flour per batch instead of 2.',
  },
  {
    id:'metallurgy', name:'Tool steel', cost:150, requires:['stonecutting'], color:'#92c37c',
    description:'Shape hardened edges for work in the quarry.', effectSummary:'Forge durable picks for faster mining.',
  },
  {
    id:'herbalism', name:'Herbal remedies', cost:130, requires:['horticulture'], color:'#73c8e7',
    description:'Prepare medicinal compounds from harvested plants.', effectSummary:'Unlock concentrated medicine at the herbalist bench.',
  },
];

export interface WeaponDef {
  id: WeaponType;
  name: string;
  range: number;
  damage: number;
  cooldown: number;
  accuracy: number;
  projectileSpeed: number;
  color: string;
  melee: boolean;
  craftCost?: Partial<Record<ResourceType, number>>;
  requiresTech?: TechId;
}

export const WEAPONS: Record<WeaponType, WeaponDef> = {
  fists: {
    id: 'fists',
    name: 'Fists',
    range: 1.35,
    damage: 7,
    cooldown: 0.9,
    accuracy: 0.82,
    projectileSpeed: 0,
    color: '#f8fafc',
    melee: true,
  },
  club: {
    id: 'club',
    name: 'Wood Club',
    range: 1.4,
    damage: 13,
    cooldown: 1.05,
    accuracy: 0.84,
    projectileSpeed: 0,
    color: '#b45309',
    melee: true,
    craftCost: { wood: 14 },
  },
  knife: {
    id: 'knife',
    name: 'Steel Knife',
    range: 1.4,
    damage: 15,
    cooldown: 0.82,
    accuracy: 0.88,
    projectileSpeed: 0,
    color: '#cbd5e1',
    melee: true,
    craftCost: { steel: 12 },
  },
  bow: {
    id: 'bow',
    name: 'Recurve Bow',
    range: 8.5,
    damage: 14,
    cooldown: 1.35,
    accuracy: 0.72,
    projectileSpeed: 18,
    color: '#fde68a',
    melee: false,
    craftCost: { wood: 22 },
  },
  pistol: {
    id: 'pistol',
    name: 'Autopistol',
    range: 9.5,
    damage: 15,
    cooldown: 1.0,
    accuracy: 0.76,
    projectileSpeed: 24,
    color: '#fef08a',
    melee: false,
    craftCost: { steel: 22 },
  },
  rifle: {
    id: 'rifle',
    name: 'Bolt Rifle',
    range: 13.5,
    damage: 25,
    cooldown: 1.65,
    accuracy: 0.84,
    projectileSpeed: 30,
    color: '#fbbf24',
    melee: false,
    craftCost: { steel: 32, wood: 12 },
  },
  smg: {
    id: 'smg',
    name: 'Heavy SMG',
    range: 8.5,
    damage: 11,
    cooldown: 0.55,
    accuracy: 0.66,
    projectileSpeed: 25,
    color: '#38bdf8',
    melee: false,
    craftCost: { steel: 36 },
    requiresTech: 'armory',
  },
  charge_rifle: {
    id: 'charge_rifle',
    name: 'Arc-Rail Carbine',
    range: 12.5,
    damage: 29,
    cooldown: 0.85,
    accuracy: 0.86,
    projectileSpeed: 34,
    color: '#22d3ee',
    melee: false,
    craftCost: { steel: 55 },
    requiresTech: 'armory',
  },
};

export interface HelmetDef {
  id: HelmetKind;
  name: string;
  armorPct: number;
  headshotMitigationPct: number;
  accuracyBonus: number;
  cost: Partial<Record<ResourceType, number>>;
  clothCost?: number;
  requiresTech?: TechId;
  requiresAnyTech?: TechId[];
  description: string;
}

export const HELMETS: Record<HelmetKind, HelmetDef> = {
  cloth_hood: {
    id: 'cloth_hood',
    name: 'Reinforced Hood',
    armorPct: 6,
    headshotMitigationPct: 20,
    accuracyBonus: 0,
    cost: { wood: 4 },
    clothCost: 2,
    description: 'Layered frontier hood (+6% armor, -20% headshot severity). Uses 2 cloth or 4 wood.',
  },
  steel_helmet: {
    id: 'steel_helmet',
    name: 'Steel Frontier Helmet',
    armorPct: 16,
    headshotMitigationPct: 45,
    accuracyBonus: 0.04,
    cost: { steel: 12, wood: 4 },
    requiresAnyTech: ['metallurgy', 'armory'],
    description: 'Forged steel dome (+16% armor, -45% headshot severity, +4% combat composure).',
  },
  flak_helmet: {
    id: 'flak_helmet',
    name: 'Tactical Flak Helmet',
    armorPct: 24,
    headshotMitigationPct: 65,
    accuracyBonus: 0.07,
    cost: { steel: 20, wood: 4 },
    requiresTech: 'armory',
    description: 'Composite tactical helmet (+24% armor, -65% headshot severity, +7% combat accuracy).',
  },
};

export const HELMET_QUALITY_ARMOR_BONUS: Record<HelmetQuality, number> = {
  normal: 0,
  good: 4,
  masterwork: 8,
};

export const COAT_ARMOR_PCT = {
  coat: 6,
  wrap: 5,
  parka: 14,
} as const;

export const MAX_COMBAT_ARMOR_PCT = 62;

export const ROLE_LABELS: Record<RoleType, { label: string; short: string; color: string }> = {
  builder: { label: 'Builder', short: 'Build', color: '#f59e0b' },
  miner: { label: 'Miner', short: 'Mine', color: '#94a3b8' },
  grower: { label: 'Grower', short: 'Grow', color: '#22c55e' },
  cook: { label: 'Cook', short: 'Cook', color: '#fb923c' },
  doctor: { label: 'Doctor', short: 'Doc', color: '#ef4444' },
  hauler: { label: 'Hauler', short: 'Haul', color: '#38bdf8' },
  researcher: { label: 'Research', short: 'Tech', color: '#a855f7' },
};

export const COLONIST_FIRST_NAMES = [
  'Kira',
  'Jaxon',
  'Mina',
  'Tarek',
  'Sora',
  'Vex',
  'Nadia',
  'Orin',
  'Lina',
  'Dax',
  'Raya',
  'Bram',
  'Elena',
  'Caleb',
  'Zara',
  'Rowan',
  'Freya',
  'Silas',
  'Iris',
  'Kael',
  'Nora',
  'Theo',
  'Yuki',
  'Milo',
];

export const COLONIST_BACKSTORIES = [
  'Orbital Botanist',
  'Ex-Frontier Medic',
  'Scrapyard Mechanic',
  'Caravan Scout',
  'Colony Chef',
  'Deep-Shaft Miner',
  'Disgraced Officer',
  'Wandering Bard',
  'Starship Engineer',
  'Coreworld Archivist',
  'Outpost Architect',
  'Ranch Hand',
  'Smuggler Navigator',
  'Field Surgeon',
];

export const RAIDER_NAMES = [
  'Scar',
  'Viper',
  'Grim',
  'Ash',
  'Fang',
  'Rusk',
  'Krill',
  'Bane',
  'Jagged',
  'Cinder',
  'Hex',
  'Gorge',
];

export interface TraitDef {
  name: string;
  desc: string;
  flaw?: boolean;
}

export const TRAIT_POOL: TraitDef[] = [
  { name: 'Optimist', desc: '+10 permanent Mood' },
  { name: 'Pessimist', desc: '-8 Mood, sharp survival instincts', flaw: true },
  { name: 'Kind', desc: 'Never insults; cheers up nearby friends (+Social)' },
  { name: 'Abrasive', desc: 'Harsh tongue — sparks rivalries & social fights', flaw: true },
  { name: 'Fast Walker', desc: '+22% move speed' },
  { name: 'Industrious', desc: '+30% work speed' },
  { name: 'Lazy', desc: '-20% work speed, loves lounging', flaw: true },
  { name: 'Trigger-Happy', desc: '+25% faster firing' },
  { name: 'Tough', desc: '+30 Max HP & -20% pain' },
  { name: 'Wimp', desc: 'Flees combat early when hurt', flaw: true },
  { name: 'Brave', desc: 'Rescues downed allies even under fire' },
  { name: 'Iron Stomach', desc: 'Gets hungry 25% slower' },
  { name: 'Gourmand', desc: 'Hungers faster; binge-eats when stressed', flaw: true },
  { name: 'Night Owl', desc: '+8 Mood at night; prefers night shifts' },
  { name: 'Socialite', desc: 'Builds friendships & romance 2x faster' },
  { name: 'Loner', desc: 'Prefers solitude; social need decays 50% slower' },
  { name: 'Bloodlust', desc: 'Gains Mood boost from winning battles', flaw: true },
  { name: 'Pyromaniac', desc: 'Fascinated by fire; risky during mental breaks', flaw: true },
];

export const SECRET_TRAITS = [
  { id: 'ex_pirate', label: 'Former Bloodclaw Pirate Scout' },
  { id: 'noble_heir', label: 'Runaway Coreworld Heir' },
  { id: 'fire_obsessed', label: 'Secret Firestarter' },
  { id: 'field_hero', label: 'Decorated Veteran (Hidden Grit)' },
  { id: 'smuggler_contact', label: 'Knows Black-Market Frequencies' },
];

export const SKIN_TONES = ['#f5cfa0', '#e8b686', '#d69969', '#b8784c', '#8d5533'];
export const HAIR_COLORS = ['#1e293b', '#451a03', '#92400e', '#d97706', '#991b1b', '#e2e8f0'];
export const SHIRT_COLORS = ['#2563eb', '#16a34a', '#9333ea', '#0891b2', '#ca8a04', '#db2777'];

export const BUILD_MENU_ORDER: StructureType[] = [
  'wood_wall',
  'stone_wall',
  'door',
  'sandbag',
  'spike_trap',
  'bed',
  'med_bed',
  'prison_bed',
  'table',
  'shelf',
  'tool_cabinet',
  'horseshoe_pin',
  'tavern_bar',
  'hearth_cafe',
  'game_hall',
  'campfire',
  'stove',
  'torch',
  'lamp',
  'heater',
  'cooler',
  'grave',
  'solar_panel',
  'battery',
  'research_bench',
  'multi_analyzer',
  'sewing_table', 'loom', 'mill', 'forge', 'herb_bench', 'irrigator', 'stonecutter', 'machining_table',
  'butcher_table', 'nutrient_paste', 'brewery', 'hydroponics_basin', 'biofuel_refinery', 'fabrication_bench',
  'electric_smelter', 'deep_drill', 'drug_lab', 'art_bench', 'sun_lamp',
  'turret',
  'mortar',
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
  'wood_floor',
  'stone_floor',
];

export const SHIP_MODULE_TYPES = [
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
] as const;

export function isShipModuleType(type: StructureType | string | undefined | null): boolean {
  return (
    type === 'ship_reactor' ||
    type === 'ship_beam' ||
    type === 'ship_engine' ||
    type === 'ship_ai_core' ||
    type === 'ship_casket'
  );
}

export interface PrefabDef {
  id: PrefabId;
  name: string;
  shortName: string;
  desc: string;
  width: number;
  height: number;
  cells: Array<{ dx: number; dy: number; structure: StructureType }>;
}

// One order per tile. Workstations face the open aisle, with a door to the south.
function furnishedRoom(back: StructureType[], front: StructureType[]): PrefabDef['cells'] {
  const cells: PrefabDef['cells'] = [];
  const width = back.length + 2;
  for (let y=0; y<4; y++) for (let x=0; x<width; x++) {
    const frame = !x || x===width-1 || !y || y===3;
    const door = y===3 && x===Math.floor((width-1)/2);
    const structure = door?'door':frame?'wood_wall':(y===1?back:front)[x-1];
    cells.push({dx:x,dy:y,structure});
  }
  return cells;
}

export const ROOM_PREFABS: PrefabDef[] = [
  {
    id: 'cabin_4x4',
    name: '4x4 Wood Cabin',
    shortName: '4x4 Cabin',
    desc: 'Enclosed room with a door, bed and torch.',
    width: 4,
    height: 4,
    cells: [
      { dx: 0, dy: 0, structure: 'wood_wall' },
      { dx: 1, dy: 0, structure: 'wood_wall' },
      { dx: 2, dy: 0, structure: 'wood_wall' },
      { dx: 3, dy: 0, structure: 'wood_wall' },
      { dx: 0, dy: 1, structure: 'wood_wall' },
      { dx: 3, dy: 1, structure: 'wood_wall' },
      { dx: 0, dy: 2, structure: 'wood_wall' },
      { dx: 3, dy: 2, structure: 'wood_wall' },
      { dx: 0, dy: 3, structure: 'wood_wall' },
      { dx: 1, dy: 3, structure: 'door' },
      { dx: 2, dy: 3, structure: 'wood_wall' },
      { dx: 3, dy: 3, structure: 'wood_wall' },
      { dx: 1, dy: 1, structure: 'bed' },
      { dx: 2, dy: 1, structure: 'torch' },
    ],
  },
  {
    id: 'dorm_3bed',
    name: '5x4 Crew Dorm',
    shortName: '3-Bed Dorm',
    desc: 'Warm starter barracks with 3 beds, door & torch.',
    width: 5,
    height: 4,
    cells: [
      { dx: 0, dy: 0, structure: 'wood_wall' },
      { dx: 1, dy: 0, structure: 'wood_wall' },
      { dx: 2, dy: 0, structure: 'wood_wall' },
      { dx: 3, dy: 0, structure: 'wood_wall' },
      { dx: 4, dy: 0, structure: 'wood_wall' },
      { dx: 0, dy: 1, structure: 'wood_wall' },
      { dx: 4, dy: 1, structure: 'wood_wall' },
      { dx: 0, dy: 2, structure: 'wood_wall' },
      { dx: 4, dy: 2, structure: 'wood_wall' },
      { dx: 0, dy: 3, structure: 'wood_wall' },
      { dx: 1, dy: 3, structure: 'wood_wall' },
      { dx: 2, dy: 3, structure: 'door' },
      { dx: 3, dy: 3, structure: 'wood_wall' },
      { dx: 4, dy: 3, structure: 'wood_wall' },
      { dx: 1, dy: 1, structure: 'bed' },
      { dx: 2, dy: 1, structure: 'bed' },
      { dx: 3, dy: 1, structure: 'bed' },
      { dx: 1, dy: 2, structure: 'torch' },
    ],
  },
  {
    id: 'lantern_annex', name: 'Lantern Annex', shortName: 'Lantern Annex',
    desc: 'A spare bedroom with a torch and a plank entry.',
    width: 4, height: 4,
    cells: furnishedRoom(['bed','torch'],['wood_floor','wood_floor']),
  },
  {
    id: 'weavers_hall', name: 'Weaver’s Hall', shortName: 'Weaver’s Hall',
    desc: 'A loom and sewing table across a lit work aisle.',
    width: 5, height: 4,
    cells: furnishedRoom(['loom','torch','sewing_table'],['wood_floor','wood_floor','wood_floor']),
  },
  {
    id: 'mill_house', name: 'Mill House', shortName: 'Mill House',
    desc: 'A grain mill, storage shelf and hearth light beside a plank aisle.',
    width: 5, height: 4,
    cells: furnishedRoom(['mill','shelf','torch'],['wood_floor','wood_floor','wood_floor']),
  },
  {
    id: 'dining_hearth',
    name: 'Dining Hearth',
    shortName: 'Hearth Hub',
    desc: 'Campfire, Dining Table, Shelf & Horseshoe Pin.',
    width: 4,
    height: 3,
    cells: [
      { dx: 1, dy: 1, structure: 'campfire' },
      { dx: 2, dy: 1, structure: 'table' },
      { dx: 0, dy: 0, structure: 'shelf' },
      { dx: 3, dy: 2, structure: 'horseshoe_pin' },
    ],
  },
  {
    id: 'pillbox_def',
    name: 'Defense Pillbox',
    shortName: 'Pillbox',
    desc: 'Sandbag firing line backed by 2 Spike Traps.',
    width: 5,
    height: 2,
    cells: [
      { dx: 0, dy: 0, structure: 'wood_wall' },
      { dx: 1, dy: 0, structure: 'sandbag' },
      { dx: 2, dy: 0, structure: 'sandbag' },
      { dx: 3, dy: 0, structure: 'sandbag' },
      { dx: 4, dy: 0, structure: 'wood_wall' },
      { dx: 1, dy: 1, structure: 'spike_trap' },
      { dx: 3, dy: 1, structure: 'spike_trap' },
    ],
  },
];

export interface EdictDef {
  id: EdictId;
  name: string;
  effect: string;
  tradeoff: string;
}

export const COLONY_EDICTS: EdictDef[] = [
  {
    id: 'balanced',
    name: 'Balanced Charter',
    effect: 'Standard work pace, fair rations, steady morale.',
    tradeoff: 'No penalties.',
  },
  {
    id: 'generous_rations',
    name: 'Generous Rations',
    effect: '+7 Mood across the colony & faster friendships.',
    tradeoff: 'Food drains 20% faster.',
  },
  {
    id: 'overtime',
    name: 'Emergency Overtime',
    effect: '+25% build, mining & research speed.',
    tradeoff: '-6 Mood & rest drains 18% faster.',
  },
  {
    id: 'open_hospitality',
    name: 'Open Frontier',
    effect: '+50% Trade Caravan & friendly Visitor frequency + Faction Goodwill.',
    tradeoff: 'Higher chance of disguised wanderers.',
  },
  {
    id: 'martial_law',
    name: 'Frontier Militia',
    effect: '+18% ranged/melee combat effectiveness & faster recovery.',
    tradeoff: '-5 Mood from strict curfews.',
  },
];

export interface TradeOffer {
  id: string;
  label: string;
  side: 'sell' | 'buy';
  resource: Exclude<ExtendedResourceType, 'silver'>;
  quantity: number;
  give: { type: ExtendedResourceType; amount: number };
  receive: { type: ExtendedResourceType; amount: number };
}

/**
 * Canonical fair-value silver unit prices.
 * Buy price >= 1.35x base; Sell price <= 0.72x base -> zero same-trader arbitrage guaranteed!
 */
export const BASE_UNIT_PRICES: Record<Exclude<ExtendedResourceType, 'silver'>, number> = {
  wood: 1.15,
  stone: 1.75,
  steel: 2.0,
  raw_food: 3.0,
  meal: 11.0,
  medicine: 17.5,
  component: 32.0,
  chemfuel: 14.0,
};

export const TRADE_OFFERS: TradeOffer[] = [
  {
    id: 'sell_wood',
    label: 'Sell 40 Wood',
    side: 'sell',
    resource: 'wood',
    quantity: 40,
    give: { type: 'wood', amount: 40 },
    receive: { type: 'silver', amount: 32 }, // 0.80 Ag/wood
  },
  {
    id: 'sell_stone',
    label: 'Sell 30 Stone',
    side: 'sell',
    resource: 'stone',
    quantity: 30,
    give: { type: 'stone', amount: 30 },
    receive: { type: 'silver', amount: 36 }, // 1.20 Ag/stone
  },
  {
    id: 'sell_meals',
    label: 'Sell 5 Meals',
    side: 'sell',
    resource: 'meal',
    quantity: 5,
    give: { type: 'meal', amount: 5 },
    receive: { type: 'silver', amount: 40 }, // 8.00 Ag/meal
  },
  {
    id: 'sell_components',
    label: 'Sell 2 Components',
    side: 'sell',
    resource: 'component',
    quantity: 2,
    give: { type: 'component', amount: 2 },
    receive: { type: 'silver', amount: 44 }, // 22.00 Ag/component (<= 0.72x base 32 -> zero arbitrage!)
  },
  {
    id: 'sell_chemfuel',
    label: 'Sell 5 Chemfuel',
    side: 'sell',
    resource: 'chemfuel',
    quantity: 5,
    give: { type: 'chemfuel', amount: 5 },
    receive: { type: 'silver', amount: 45 }, // 9.00 Ag/chemfuel (<= 0.72x base 14 -> zero arbitrage!)
  },
  {
    id: 'buy_steel',
    label: 'Buy 35 Steel',
    side: 'buy',
    resource: 'steel',
    quantity: 35,
    give: { type: 'silver', amount: 88 }, // 2.51 Ag/steel
    receive: { type: 'steel', amount: 35 },
  },
  {
    id: 'buy_meds',
    label: 'Buy 4 Medicine',
    side: 'buy',
    resource: 'medicine',
    quantity: 4,
    give: { type: 'silver', amount: 96 }, // 24.00 Ag/med
    receive: { type: 'medicine', amount: 4 },
  },
  {
    id: 'buy_meals',
    label: 'Buy 6 Meals',
    side: 'buy',
    resource: 'meal',
    quantity: 6,
    give: { type: 'silver', amount: 90 }, // 15.00 Ag/meal (vs 8.00 sell -> zero arbitrage!)
    receive: { type: 'meal', amount: 6 },
  },
  {
    id: 'buy_components',
    label: 'Buy 2 Components',
    side: 'buy',
    resource: 'component',
    quantity: 2,
    give: { type: 'silver', amount: 92 }, // 46.00 Ag/component (vs 22.00 sell -> 2.09x spread, zero arbitrage!)
    receive: { type: 'component', amount: 2 },
  },
  {
    id: 'buy_chemfuel',
    label: 'Buy 5 Chemfuel',
    side: 'buy',
    resource: 'chemfuel',
    quantity: 5,
    give: { type: 'silver', amount: 100 }, // 20.00 Ag/chemfuel (vs 9.00 sell -> 2.22x spread, zero arbitrage!)
    receive: { type: 'chemfuel', amount: 5 },
  },
];

export const DEFAULT_TRADER_STOCK: Partial<Record<ExtendedResourceType, number>> = {
  steel: 140,
  medicine: 12,
  meal: 24,
  wood: 160,
  stone: 90,
  component: 6,
  chemfuel: 10,
};

export const DEFAULT_TRADER_SILVER = 420;

export interface DirectorDef {
  id: 'vera' | 'kestrel' | 'zero_signal';
  difficulty: 'chill' | 'classic' | 'merciless';
  name: string;
  tagline: string;
  summary: string;
  eventCadenceMult: number;
  threatScaleMult: number;
  color: string;
}

export const DIRECTORS: DirectorDef[] = [
  {
    id: 'vera',
    difficulty: 'chill',
    name: 'Arbiter Vera',
    tagline: 'Measured Growth',
    summary: 'Longer breaks between raids. After day six, raiding parties scale with residents and defenses until launch.',
    eventCadenceMult: 1.35,
    threatScaleMult: 0.72,
    color: '#71BD88',
  },
  {
    id: 'kestrel',
    difficulty: 'classic',
    name: 'Director Kestrel',
    tagline: 'Rising Frontier',
    summary: 'Classic escalating pressure: calm build phases alternating with tactical crises.',
    eventCadenceMult: 1.0,
    threatScaleMult: 1.0,
    color: '#E8AD55',
  },
  {
    id: 'zero_signal',
    difficulty: 'merciless',
    name: 'Zero-Signal',
    tagline: 'Unpredictable Drift',
    summary: 'Erratic overlapping storms, surprise double raids, and sudden windfalls.',
    eventCadenceMult: 0.78,
    threatScaleMult: 1.28,
    color: '#E56358',
  },
];

export interface ScenarioDef {
  id: ScenarioType;
  name: string;
  tag: string;
  pawnsCount: number;
  summary: string;
  weapons: WeaponType[];
  hasPet: boolean;
  startResources: Record<ResourceType, number> & { component: number };
  startArmor?: boolean;
}

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'crashlanded',
    name: 'Drop-Pod Survivors',
    tag: 'Classic',
    pawnsCount: 3,
    summary: '3 survivors + Rex · Bolt Rifle, Autopistol, Knife · Balanced starter drop.',
    weapons: ['rifle', 'pistol', 'knife'],
    hasPet: true,
    startResources: { wood: 130, steel: 80, stone: 45, raw_food: 10, meal: 13, medicine: 8, silver: 120, component: 6 },
  },
  {
    id: 'lost_tribe',
    name: 'Wayfarer Clan',
    tag: '5 Settlers',
    pawnsCount: 5,
    summary: '5 frontier settlers + Rex · Bows & Clubs · Abundant timber & rations, 0 Steel.',
    weapons: ['bow', 'bow', 'bow', 'club', 'knife'],
    hasPet: true,
    startResources: { wood: 185, steel: 0, stone: 60, raw_food: 24, meal: 16, medicine: 6, silver: 40, component: 0 },
  },
  {
    id: 'rich_explorer',
    name: 'Charter Envoy',
    tag: 'Elite Solo',
    pawnsCount: 1,
    summary: '1 elite pioneer · Arc-Rail Carbine + Composite Vest + 450 Silver & 150 Steel.',
    weapons: ['charge_rifle'],
    hasPet: false,
    startArmor: true,
    startResources: { wood: 90, steel: 150, stone: 40, raw_food: 6, meal: 14, medicine: 10, silver: 450, component: 10 },
  },
  {
    id: 'naked_brutality',
    name: 'Zero-Manifest',
    tag: 'Hardcore',
    pawnsCount: 1,
    summary: '1 lone survivor · Bare fists, zero cargo, zero drop crates · Pure grit.',
    weapons: ['fists'],
    hasPet: false,
    startResources: { wood: 0, steel: 0, stone: 0, raw_food: 0, meal: 0, medicine: 0, silver: 0, component: 0 },
  },
];

export interface HeroCrewPreset {
  name: string;
  age: number;
  backstory: string;
  trait: string;
  traitDesc: string;
  skinColor: string;
  hairColor: string;
  shirtColor: string;
  hatColor?: string;
}

export const HERO_CREW_PRESETS: HeroCrewPreset[] = [
  {
    name: 'Lina',
    age: 28,
    backstory: 'Outpost Architect',
    trait: 'Industrious',
    traitDesc: '+30% work speed',
    skinColor: '#e8b686',
    hairColor: '#451a03',
    shirtColor: '#2563eb',
  },
  {
    name: 'Bram',
    age: 34,
    backstory: 'Scrapyard Mechanic',
    trait: 'Tough',
    traitDesc: '+30 Max HP & -20% pain',
    skinColor: '#d69969',
    hairColor: '#92400e',
    shirtColor: '#16a34a',
  },
  {
    name: 'Dax',
    age: 31,
    backstory: 'Caravan Scout',
    trait: 'Brave',
    traitDesc: 'Rescues downed allies even under fire',
    skinColor: '#b8784c',
    hairColor: '#1e293b',
    shirtColor: '#ca8a04',
  },
  {
    name: 'Raya',
    age: 36,
    backstory: 'Field Surgeon',
    trait: 'Fast Walker',
    traitDesc: '+22% move speed',
    skinColor: '#f5cfa0',
    hairColor: '#991b1b',
    shirtColor: '#0891b2',
  },
  {
    name: 'Tarek',
    age: 26,
    backstory: 'Orbital Botanist',
    trait: 'Optimist',
    traitDesc: '+10 permanent Mood',
    skinColor: '#8d5533',
    hairColor: '#1e293b',
    shirtColor: '#9333ea',
  },
];
