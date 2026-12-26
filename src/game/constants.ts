import { ResourceType, RoleType, StructureType, WeaponType } from './types';

export const MAP_WIDTH = 54;
export const MAP_HEIGHT = 36;
export const TILE_SIZE = 40;

// 1 game day = 120 real seconds at 1x speed (40s at 3x) — snappy for mobile sessions
export const SECONDS_PER_DAY = 120;

export interface StructureDef {
  id: StructureType;
  name: string;
  shortName: string;
  category: 'structure' | 'furniture' | 'defense' | 'floor';
  cost: Partial<Record<ResourceType, number>>;
  maxHp: number;
  work: number;
  walkable: boolean;
  moveCost: number;
  cover: number; // 0..1 hit reduction
  lightRadius: number;
  description: string;
  color: string;
}

export const STRUCTURES: Record<StructureType, StructureDef> = {
  wood_wall: {
    id: 'wood_wall',
    name: 'Wood Wall',
    shortName: 'Wall',
    category: 'structure',
    cost: { wood: 5 },
    maxHp: 140,
    work: 2.2,
    walkable: false,
    moveCost: 999,
    cover: 0.72,
    lightRadius: 0,
    description: 'Blocks enemies and protects your base.',
    color: '#8b5a2b',
  },
  stone_wall: {
    id: 'stone_wall',
    name: 'Stone Wall',
    shortName: 'Stone',
    category: 'structure',
    cost: { stone: 5 },
    maxHp: 320,
    work: 3.8,
    walkable: false,
    moveCost: 999,
    cover: 0.8,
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
    work: 2.5,
    walkable: true,
    moveCost: 1.3,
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
    work: 3.0,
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
    work: 4.0,
    walkable: true,
    moveCost: 1.25,
    cover: 0.15,
    lightRadius: 0,
    description: 'Heals injured colonists 2x faster.',
    color: '#e2e8f0',
  },
  campfire: {
    id: 'campfire',
    name: 'Campfire',
    shortName: 'Fire',
    category: 'furniture',
    cost: { wood: 12 },
    maxHp: 70,
    work: 2.0,
    walkable: true,
    moveCost: 1.4,
    cover: 0,
    lightRadius: 5.5,
    description: 'Cooks Simple Meals & lights up the night.',
    color: '#f97316',
  },
  stove: {
    id: 'stove',
    name: 'Steel Stove',
    shortName: 'Stove',
    category: 'furniture',
    cost: { steel: 22, wood: 10 },
    maxHp: 140,
    work: 4.5,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 2.5,
    description: 'Cooks Meals 2x faster with +4 Mood bonus.',
    color: '#64748b',
  },
  torch: {
    id: 'torch',
    name: 'Torch',
    shortName: 'Torch',
    category: 'furniture',
    cost: { wood: 8 },
    maxHp: 50,
    work: 1.2,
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
    work: 2.0,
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
    work: 5.5,
    walkable: false,
    moveCost: 999,
    cover: 0.35,
    lightRadius: 2.5,
    description: 'Automatically shoots nearby raiders!',
    color: '#38bdf8',
  },
  wood_floor: {
    id: 'wood_floor',
    name: 'Wood Floor',
    shortName: 'W.Floor',
    category: 'floor',
    cost: { wood: 2 },
    maxHp: 100,
    work: 0.9,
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
    work: 1.1,
    walkable: true,
    moveCost: 0.8,
    cover: 0,
    lightRadius: 0,
    description: '+20% walk speed & durable floor.',
    color: '#8892a0',
  },
};

export interface WeaponDef {
  id: WeaponType;
  name: string;
  range: number; // tiles
  damage: number;
  cooldown: number; // seconds
  accuracy: number; // 0..1 base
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
};

export const ROLE_LABELS: Record<RoleType, { label: string; short: string; color: string }> = {
  builder: { label: 'Builder', short: 'Build', color: '#f59e0b' },
  miner: { label: 'Miner', short: 'Mine', color: '#94a3b8' },
  grower: { label: 'Grower', short: 'Grow', color: '#22c55e' },
  cook: { label: 'Cook', short: 'Cook', color: '#fb923c' },
  doctor: { label: 'Doctor', short: 'Doc', color: '#ef4444' },
  hauler: { label: 'Hauler', short: 'Haul', color: '#38bdf8' },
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
  'bed',
  'med_bed',
  'campfire',
  'stove',
  'torch',
  'turret',
  'wood_floor',
  'stone_floor',
];
