import { ResourceType, RoleType, ScenarioType, StructureType, TechId, WeaponType } from './types';

export const MAP_WIDTH = 54;
export const MAP_HEIGHT = 36;
export const TILE_SIZE = 40;

// 1 game day = 120 real seconds at 1x speed (38s at 3x)
export const SECONDS_PER_DAY = 120;

export interface StructureDef {
  id: StructureType;
  name: string;
  shortName: string;
  category: 'structure' | 'furniture' | 'defense' | 'floor' | 'special';
  cost: Partial<Record<ResourceType, number>>;
  maxHp: number;
  work: number;
  walkable: boolean;
  moveCost: number;
  cover: number;
  lightRadius: number;
  description: string;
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
    description: 'Blocks enemies and encloses warm rooms.',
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
    description: 'Fortified wall with high HP.',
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
    description: 'Colonists pass freely; raiders must break it.',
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
    description: 'Fast rest & +5 Mood bonus.',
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
    description: 'Heals injured colonists 2x faster. Requires Field Medicine.',
    color: '#e2e8f0',
    requiresTech: 'medicine_craft',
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
    description: 'Prevents "Ate without table -3" & gives +4 Mood!',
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
    description: 'RimWorld 1.4 tidy storage! Gives +3 Colony Beauty mood.',
    color: '#92400e',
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
    description: 'RimWorld recreation! Gives idle colonists +6 Mood.',
    color: '#eab308',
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
    description: 'Generates +600W Power (+35% boost). Requires Solar & Batteries tech.',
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
    description: 'Stores +350W stable 24/7 power. Requires Solar & Batteries tech.',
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
    lightRadius: 5.5,
    description: 'Cooks Simple Meals & lights up the night.',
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
    lightRadius: 2.5,
    description: 'Cooks Meals 2x faster (+4 Mood). Requires Electricity.',
    color: '#64748b',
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
    lightRadius: 2,
    description: 'Build early to unlock Electricity, Solar, Turrets & Ship!',
    color: '#a855f7',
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
    lightRadius: 6.5,
    description: 'Illuminates dark areas and boosts mood.',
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
    description: 'Automated defense gun. Requires Gun Turrets tech.',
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
    lightRadius: 7.0,
    description: 'Endgame! Build & defend during launch to win.',
    color: '#22d3ee',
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
    description: '+18% walk speed & clean interior.',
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
    description: '+20% walk speed & durable floor.',
    color: '#8892a0',
  },
};

export interface TechDef {
  id: TechId;
  name: string;
  cost: number; // research points
  description: string;
  effectSummary: string;
  color: string;
}

export const TECH_TREE: TechDef[] = [
  {
    id: 'electricity',
    name: 'Solar & Batteries',
    cost: 35,
    description: 'Harness electrical power for modern colony machines.',
    effectSummary: 'Unlocks Solar Panel, Battery & Electric Stove!',
    color: '#eab308',
  },
  {
    id: 'stonecutting',
    name: 'Advanced Mining',
    cost: 40,
    description: 'Improved drills and stone masonry techniques.',
    effectSummary: '+50% Steel & Stone yield when mining.',
    color: '#94a3b8',
  },
  {
    id: 'armory',
    name: 'Flak Armory',
    cost: 55,
    description: 'Craft protective Flak Vests & advanced guns.',
    effectSummary: 'Colonists can craft Flak Armor (-35% dmg) & SMGs.',
    color: '#f59e0b',
  },
  {
    id: 'medicine_craft',
    name: 'Field Medicine',
    cost: 55,
    description: 'Hospital beds, triage, and herbal poultices.',
    effectSummary: 'Unlocks Med Bed, +50% heal speed & +4 Medicine.',
    color: '#ef4444',
  },
  {
    id: 'precision_turrets',
    name: 'Gun Turrets & Mortars',
    cost: 70,
    description: 'Automated optical turrets and long-range artillery.',
    effectSummary: 'Unlocks Auto-Turret & Mortar Artillery!',
    color: '#38bdf8',
  },
  {
    id: 'starship',
    name: 'Starship Escape',
    cost: 100,
    description: 'Design an orbital Escape Ship Reactor.',
    effectSummary: 'Unlocks Ship Reactor to win the game!',
    color: '#22d3ee',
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
  },
  charge_rifle: {
    id: 'charge_rifle',
    name: 'Charge Rifle',
    range: 12.5,
    damage: 29,
    cooldown: 0.85,
    accuracy: 0.86,
    projectileSpeed: 34,
    color: '#22d3ee',
    melee: false,
  },
};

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
];

export const TRAIT_POOL = [
  { name: 'Optimist', desc: '+10 permanent Mood' },
  { name: 'Fast Walker', desc: '+22% move speed' },
  { name: 'Industrious', desc: '+30% work speed' },
  { name: 'Trigger-Happy', desc: '+25% faster firing' },
  { name: 'Tough', desc: '+30 Max HP' },
  { name: 'Iron Stomach', desc: 'Gets hungry 25% slower' },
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
  'table',
  'shelf',
  'horseshoe_pin',
  'campfire',
  'stove',
  'solar_panel',
  'battery',
  'research_bench',
  'torch',
  'turret',
  'mortar',
  'ship_reactor',
  'wood_floor',
  'stone_floor',
];

export interface TradeOffer {
  id: string;
  label: string;
  give: { type: ResourceType; amount: number };
  receive: { type: ResourceType; amount: number };
}

export const TRADE_OFFERS: TradeOffer[] = [
  { id: 'sell_wood', label: 'Sell 40 Wood', give: { type: 'wood', amount: 40 }, receive: { type: 'silver', amount: 45 } },
  { id: 'sell_stone', label: 'Sell 30 Stone', give: { type: 'stone', amount: 30 }, receive: { type: 'silver', amount: 50 } },
  { id: 'sell_meals', label: 'Sell 5 Meals', give: { type: 'meal', amount: 5 }, receive: { type: 'silver', amount: 60 } },
  { id: 'buy_steel', label: 'Buy 35 Steel', give: { type: 'silver', amount: 65 }, receive: { type: 'steel', amount: 35 } },
  { id: 'buy_meds', label: 'Buy 4 Medicine', give: { type: 'silver', amount: 70 }, receive: { type: 'medicine', amount: 4 } },
  { id: 'buy_meals', label: 'Buy 6 Meals', give: { type: 'silver', amount: 55 }, receive: { type: 'meal', amount: 6 } },
];

export interface ScenarioDef {
  id: ScenarioType;
  name: string;
  tag: string;
  pawnsCount: number;
  summary: string;
  weapons: WeaponType[];
  hasPet: boolean;
  startResources: Record<ResourceType, number>;
  startArmor?: boolean;
}

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'crashlanded',
    name: 'Crashlanded',
    tag: 'Classic',
    pawnsCount: 3,
    summary: '3 survivors + Rex · Rifle, Pistol, Knife · Balanced drop pods.',
    weapons: ['rifle', 'pistol', 'knife'],
    hasPet: true,
    startResources: { wood: 130, steel: 80, stone: 45, raw_food: 10, meal: 13, medicine: 8, silver: 120 },
  },
  {
    id: 'lost_tribe',
    name: 'Lost Tribe',
    tag: '5 Pawns',
    pawnsCount: 5,
    summary: '5 tribal settlers + Rex · Bows & Clubs · High Wood/Food, 0 Steel.',
    weapons: ['bow', 'bow', 'bow', 'club', 'knife'],
    hasPet: true,
    startResources: { wood: 185, steel: 0, stone: 60, raw_food: 24, meal: 16, medicine: 6, silver: 40 },
  },
  {
    id: 'rich_explorer',
    name: 'Rich Explorer',
    tag: 'Elite Solo',
    pawnsCount: 1,
    summary: '1 elite explorer · Charge Rifle + Flak Vest + 450 Silver & 150 Steel.',
    weapons: ['charge_rifle'],
    hasPet: false,
    startArmor: true,
    startResources: { wood: 90, steel: 150, stone: 40, raw_food: 6, meal: 14, medicine: 10, silver: 450 },
  },
  {
    id: 'naked_brutality',
    name: 'Naked Brutality',
    tag: 'Hardcore',
    pawnsCount: 1,
    summary: '1 lone survivor · No weapons, no gear, 0 supplies · Pure RimWorld.',
    weapons: ['fists'],
    hasPet: false,
    startResources: { wood: 0, steel: 0, stone: 0, raw_food: 0, meal: 0, medicine: 0, silver: 0 },
  },
];
