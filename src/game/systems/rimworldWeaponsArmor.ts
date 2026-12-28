/**
 * RimWorld Weapons, Layered Armor & Shield Belt Combat System
 * (Wave 33 Track 2 Standalone Core Module).
 *
 * Pure, 100% deterministic (zero non-deterministic RNG), zero-freebie, zero-arbitrage,
 * save-compact (< 4 KB) combat equipment, crafting, layered armor roll, and
 * energy shield belt engine.
 */

import {
  normalizeUnlockedTechs,
  type DeepTechId,
  type UnlockedTechInput,
} from './deepTechTree';

// ── CONSTANTS & TYPES ────────────────────────────────────────────────────────

export const ARMORY_SAVE_VERSION = 1;
export const ARMORY_SAVE_MAX_BYTES = 4096;

export type WorkbenchTier = 'smithy' | 'machining' | 'fabrication';

export type QualityTier =
  | 'awful'
  | 'poor'
  | 'normal'
  | 'good'
  | 'excellent'
  | 'masterwork'
  | 'legendary';

export type DamageType = 'sharp' | 'blunt' | 'heat' | 'emp';

export type BodyPart = 'head' | 'torso' | 'legs' | 'arms';

export type ArmorLayer = 'skin' | 'middle' | 'outer' | 'headgear' | 'belt';

export type CraftMaterialType = 'wood' | 'steel' | 'cloth' | 'chemfuel' | 'component';

export type WeaponId =
  | 'short_bow'
  | 'gladius'
  | 'longsword'
  | 'steel_mace'
  | 'bolt_action_rifle'
  | 'heavy_smg'
  | 'assault_rifle'
  | 'chain_shotgun'
  | 'sniper_rifle'
  | 'charge_rifle';

export type ArmorId =
  | 'cloth_duster'
  | 'flak_vest'
  | 'flak_pants'
  | 'flak_helmet'
  | 'recon_armor'
  | 'recon_helmet'
  | 'marine_armor'
  | 'marine_helmet'
  | 'cataphract_armor'
  | 'cataphract_helmet';

export type UtilityBeltId = 'shield_belt';

export type EquipmentId = WeaponId | ArmorId | UtilityBeltId;

export type EquipmentKind = 'weapon' | 'armor' | 'shield_belt';

export type CraftCost = Partial<Record<CraftMaterialType, number>>;

export interface QualitySpec {
  readonly id: QualityTier;
  readonly index: number;
  readonly label: string;
  readonly statMultiplier: number;
  readonly sellMultiplier: number;
  readonly shieldMaxHp: number;
}

export interface WeaponSpec {
  readonly id: WeaponId;
  readonly kind: 'weapon';
  readonly name: string;
  readonly workbenchTier: WorkbenchTier;
  readonly requiredTech: DeepTechId | null;
  readonly isRanged: boolean;
  readonly damageType: Exclude<DamageType, 'emp'>;
  readonly damage: number;
  readonly armorPenetration: number;
  readonly stoppingPower: number;
  readonly burstCount: number;
  readonly warmupTicks: number;
  readonly cooldownTicks: number;
  readonly range: number;
  readonly craftCost: Readonly<CraftCost>;
  readonly workTicks: number;
  readonly baseSellValue: number;
}

export interface ArmorSpec {
  readonly id: ArmorId;
  readonly kind: 'armor';
  readonly name: string;
  readonly progressionTier: 'cloth_flak' | 'recon' | 'marine' | 'cataphract';
  readonly workbenchTier: WorkbenchTier;
  readonly requiredTech: DeepTechId | null;
  readonly occupiedLayers: readonly Exclude<ArmorLayer, 'belt'>[];
  readonly coverage: readonly BodyPart[];
  readonly sharpArmor: number;
  readonly bluntArmor: number;
  readonly heatArmor: number;
  readonly moveSpeedPenalty: number;
  readonly craftCost: Readonly<CraftCost>;
  readonly workTicks: number;
  readonly baseSellValue: number;
}

export interface ShieldBeltSpec {
  readonly id: UtilityBeltId;
  readonly kind: 'shield_belt';
  readonly name: string;
  readonly workbenchTier: WorkbenchTier;
  readonly requiredTech: DeepTechId | null;
  readonly occupiedLayers: readonly ['belt'];
  readonly baseMaxEnergy: number;
  readonly minMaxEnergy: number;
  readonly maxMaxEnergy: number;
  readonly baseRechargePerTick: number;
  readonly resetCooldownTicks: number;
  readonly empStunTicks: number;
  readonly craftCost: Readonly<CraftCost>;
  readonly workTicks: number;
  readonly baseSellValue: number;
}

export type EquipmentSpec = WeaponSpec | ArmorSpec | ShieldBeltSpec;

export interface WeaponInstance {
  uid: string;
  id: WeaponId;
  kind: 'weapon';
  quality: QualityTier;
}

export interface ArmorInstance {
  uid: string;
  id: ArmorId;
  kind: 'armor';
  quality: QualityTier;
}

export interface ShieldBeltInstance {
  uid: string;
  id: UtilityBeltId;
  kind: 'shield_belt';
  quality: QualityTier;
  maxEnergy: number;
  energy: number;
  broken: boolean;
  resetCooldownTicks: number;
  empStunTicks: number;
}

export type EquipmentInstance = WeaponInstance | ArmorInstance | ShieldBeltInstance;

export interface EffectiveWeaponStats {
  id: WeaponId;
  name: string;
  quality: QualityTier;
  isRanged: boolean;
  damageType: Exclude<DamageType, 'emp'>;
  damage: number;
  armorPenetration: number;
  stoppingPower: number;
  burstCount: number;
  warmupTicks: number;
  cooldownTicks: number;
  range: number;
  dps: number;
}

export interface EffectiveArmorStats {
  id: ArmorId;
  name: string;
  quality: QualityTier;
  occupiedLayers: readonly Exclude<ArmorLayer, 'belt'>[];
  coverage: readonly BodyPart[];
  sharpArmor: number;
  bluntArmor: number;
  heatArmor: number;
  moveSpeedPenalty: number;
}

export interface ColonistCombatLoadout {
  colonistId: string;
  weapon: WeaponInstance | null;
  armor: ArmorInstance[];
  shieldBelt: ShieldBeltInstance | null;
  staggerTicks: number;
  stunTicks: number;
}

export interface ResourceBag {
  wood?: number;
  steel?: number;
  cloth?: number;
  chemfuel?: number;
  component?: number;
  silver?: number;
  [key: string]: number | undefined;
}

export interface CraftingOrder {
  orderId: string;
  itemId: EquipmentId;
  crafterSkill: number;
  workTicksTotal: number;
  workTicksRemaining: number;
  seed: number;
  inspired: boolean;
}

export interface ColonyArmoryState {
  version: number;
  nextItemSeq: number;
  stockpile: EquipmentInstance[];
  colonistLoadouts: Record<string, ColonistCombatLoadout>;
  activeOrders: CraftingOrder[];
}

export type ArmorRollOutcome = 'deflected' | 'halved' | 'full';

export interface ArmorLayerResolution {
  armorId: ArmorId;
  quality: QualityTier;
  layer: Exclude<ArmorLayer, 'belt'>;
  incomingDamage: number;
  incomingDamageType: Exclude<DamageType, 'emp'>;
  armorRating: number;
  armorPenetration: number;
  effectiveArmor: number;
  roll: number;
  outcome: ArmorRollOutcome;
  outgoingDamage: number;
  outgoingDamageType: Exclude<DamageType, 'emp'>;
}

export interface HitResolutionInput {
  damage: number;
  damageType: DamageType;
  armorPenetration: number;
  stoppingPower: number;
  isRanged: boolean;
  bodyPart: BodyPart;
  seed: number;
  /** Optional explicit rolls in [0, 1) for deterministic boundary verification. */
  rollsOverride?: readonly number[];
}

export interface HitResolutionResult {
  bodyPart: BodyPart;
  initialDamage: number;
  initialDamageType: DamageType;
  finalDamage: number;
  finalDamageType: DamageType;
  shieldAbsorbed: number;
  shieldPopped: boolean;
  empPoppedShield: boolean;
  empStunTicksApplied: number;
  staggerTicksApplied: number;
  deflected: boolean;
  layerResolutions: ArmorLayerResolution[];
  updatedLoadout: ColonistCombatLoadout;
}

export interface AttackResolutionResult {
  allowed: boolean;
  blockedReason: 'no_weapon' | 'shield_belt_blocks_ranged' | 'attacker_stunned' | 'out_of_range' | null;
  shotsFired: number;
  totalDamage: number;
  totalShieldAbsorbed: number;
  anyShieldPopped: boolean;
  staggerTicksApplied: number;
  hits: HitResolutionResult[];
  updatedDefender: ColonistCombatLoadout;
}

export interface ZeroArbitrageEntryReport {
  itemId: EquipmentId;
  craftCostSilver: number;
  maxSellValueSilver: number;
  marginSilver: number;
  valid: boolean;
}

export interface ZeroArbitrageAuditReport {
  valid: boolean;
  entries: ZeroArbitrageEntryReport[];
  violations: string[];
}

// ── MATERIAL REFERENCE PRICES (MATCHING RIMFRONT ECONOMY) ────────────────────

export const MATERIAL_REFERENCE_PRICES: Readonly<Record<CraftMaterialType, number>> = Object.freeze({
  wood: 1.15,
  steel: 2.0,
  cloth: 1.5,
  chemfuel: 2.5,
  component: 32.0,
});

export const WORKBENCH_TIER_ORDER: Readonly<Record<WorkbenchTier, number>> = Object.freeze({
  smithy: 1,
  machining: 2,
  fabrication: 3,
});

// ── 7 QUALITY TIERS ──────────────────────────────────────────────────────────

export const QUALITY_TIERS: readonly QualityTier[] = Object.freeze([
  'awful',
  'poor',
  'normal',
  'good',
  'excellent',
  'masterwork',
  'legendary',
]);

export const QUALITY_SPECS: Readonly<Record<QualityTier, QualitySpec>> = Object.freeze({
  awful: {
    id: 'awful',
    index: 0,
    label: 'Awful',
    statMultiplier: 0.8,
    sellMultiplier: 0.6,
    shieldMaxHp: 120,
  },
  poor: {
    id: 'poor',
    index: 1,
    label: 'Poor',
    statMultiplier: 0.9,
    sellMultiplier: 0.8,
    shieldMaxHp: 130,
  },
  normal: {
    id: 'normal',
    index: 2,
    label: 'Normal',
    statMultiplier: 1.0,
    sellMultiplier: 1.0,
    shieldMaxHp: 140,
  },
  good: {
    id: 'good',
    index: 3,
    label: 'Good',
    statMultiplier: 1.1,
    sellMultiplier: 1.12,
    shieldMaxHp: 150,
  },
  excellent: {
    id: 'excellent',
    index: 4,
    label: 'Excellent',
    statMultiplier: 1.18,
    sellMultiplier: 1.24,
    shieldMaxHp: 160,
  },
  masterwork: {
    id: 'masterwork',
    index: 5,
    label: 'Masterwork',
    statMultiplier: 1.25,
    sellMultiplier: 1.35,
    shieldMaxHp: 170,
  },
  legendary: {
    id: 'legendary',
    index: 6,
    label: 'Legendary',
    statMultiplier: 1.45,
    sellMultiplier: 1.45,
    shieldMaxHp: 180,
  },
});

export const BODY_PARTS: readonly BodyPart[] = Object.freeze(['head', 'torso', 'legs', 'arms']);

/** Body part hit weights summing to 1.0 (torso most common, head rarest). */
export const BODY_PART_HIT_WEIGHTS: Readonly<Record<BodyPart, number>> = Object.freeze({
  head: 0.14,
  torso: 0.46,
  legs: 0.22,
  arms: 0.18,
});

/** Armor layer evaluation order: outermost hit first, innermost last. */
const LAYER_EVAL_ORDER: Readonly<Record<Exclude<ArmorLayer, 'belt'>, number>> = Object.freeze({
  headgear: 0,
  outer: 1,
  middle: 2,
  skin: 3,
});

// ── 10 ICONIC RIMWORLD WEAPONS ───────────────────────────────────────────────

export const WEAPON_IDS: readonly WeaponId[] = Object.freeze([
  'short_bow',
  'gladius',
  'longsword',
  'steel_mace',
  'bolt_action_rifle',
  'heavy_smg',
  'assault_rifle',
  'chain_shotgun',
  'sniper_rifle',
  'charge_rifle',
]);

export const WEAPON_CATALOG: Readonly<Record<WeaponId, WeaponSpec>> = Object.freeze({
  short_bow: {
    id: 'short_bow',
    kind: 'weapon',
    name: 'Short Bow',
    workbenchTier: 'smithy',
    requiredTech: null,
    isRanged: true,
    damageType: 'sharp',
    damage: 11,
    armorPenetration: 0.16,
    stoppingPower: 0.5,
    burstCount: 1,
    warmupTicks: 90,
    cooldownTicks: 90,
    range: 22,
    craftCost: Object.freeze({ wood: 30 }),
    workTicks: 120,
    baseSellValue: 18,
  },
  gladius: {
    id: 'gladius',
    kind: 'weapon',
    name: 'Gladius',
    workbenchTier: 'smithy',
    requiredTech: 'primitive_smithing',
    isRanged: false,
    damageType: 'sharp',
    damage: 15,
    armorPenetration: 0.22,
    stoppingPower: 1.0,
    burstCount: 1,
    warmupTicks: 0,
    cooldownTicks: 105,
    range: 1.5,
    craftCost: Object.freeze({ steel: 50 }),
    workTicks: 210,
    baseSellValue: 52,
  },
  longsword: {
    id: 'longsword',
    kind: 'weapon',
    name: 'Longsword',
    workbenchTier: 'smithy',
    requiredTech: 'primitive_smithing',
    isRanged: false,
    damageType: 'sharp',
    damage: 23,
    armorPenetration: 0.34,
    stoppingPower: 1.5,
    burstCount: 1,
    warmupTicks: 0,
    cooldownTicks: 145,
    range: 1.5,
    craftCost: Object.freeze({ steel: 100 }),
    workTicks: 340,
    baseSellValue: 105,
  },
  steel_mace: {
    id: 'steel_mace',
    kind: 'weapon',
    name: 'Steel Mace',
    workbenchTier: 'smithy',
    requiredTech: 'primitive_smithing',
    isRanged: false,
    damageType: 'blunt',
    damage: 16,
    armorPenetration: 0.24,
    stoppingPower: 2.0,
    burstCount: 1,
    warmupTicks: 0,
    cooldownTicks: 120,
    range: 1.5,
    craftCost: Object.freeze({ steel: 70 }),
    workTicks: 240,
    baseSellValue: 74,
  },
  bolt_action_rifle: {
    id: 'bolt_action_rifle',
    kind: 'weapon',
    name: 'Bolt-Action Rifle',
    workbenchTier: 'machining',
    requiredTech: 'armory',
    isRanged: true,
    damageType: 'sharp',
    damage: 18,
    armorPenetration: 0.27,
    stoppingPower: 1.5,
    burstCount: 1,
    warmupTicks: 102,
    cooldownTicks: 90,
    range: 36,
    craftCost: Object.freeze({ steel: 60, component: 3 }),
    workTicks: 420,
    baseSellValue: 115,
  },
  heavy_smg: {
    id: 'heavy_smg',
    kind: 'weapon',
    name: 'Heavy SMG',
    workbenchTier: 'machining',
    requiredTech: 'armory',
    isRanged: true,
    damageType: 'sharp',
    damage: 12,
    armorPenetration: 0.18,
    stoppingPower: 1.0,
    burstCount: 3,
    warmupTicks: 54,
    cooldownTicks: 99,
    range: 22,
    craftCost: Object.freeze({ steel: 75, component: 4 }),
    workTicks: 480,
    baseSellValue: 145,
  },
  assault_rifle: {
    id: 'assault_rifle',
    kind: 'weapon',
    name: 'Assault Rifle',
    workbenchTier: 'machining',
    requiredTech: 'armory',
    isRanged: true,
    damageType: 'sharp',
    damage: 11,
    armorPenetration: 0.16,
    stoppingPower: 1.0,
    burstCount: 3,
    warmupTicks: 102,
    cooldownTicks: 102,
    range: 30,
    craftCost: Object.freeze({ steel: 60, component: 7 }),
    workTicks: 640,
    baseSellValue: 180,
  },
  chain_shotgun: {
    id: 'chain_shotgun',
    kind: 'weapon',
    name: 'Chain Shotgun',
    workbenchTier: 'machining',
    requiredTech: 'armory',
    isRanged: true,
    damageType: 'sharp',
    damage: 18,
    armorPenetration: 0.14,
    stoppingPower: 2.5,
    burstCount: 3,
    warmupTicks: 66,
    cooldownTicks: 75,
    range: 12,
    craftCost: Object.freeze({ steel: 70, component: 5 }),
    workTicks: 520,
    baseSellValue: 158,
  },
  sniper_rifle: {
    id: 'sniper_rifle',
    kind: 'weapon',
    name: 'Sniper Rifle',
    workbenchTier: 'machining',
    requiredTech: 'armory',
    isRanged: true,
    damageType: 'sharp',
    damage: 25,
    armorPenetration: 0.38,
    stoppingPower: 1.5,
    burstCount: 1,
    warmupTicks: 210,
    cooldownTicks: 138,
    range: 44,
    craftCost: Object.freeze({ steel: 60, component: 8 }),
    workTicks: 720,
    baseSellValue: 198,
  },
  charge_rifle: {
    id: 'charge_rifle',
    kind: 'weapon',
    name: 'Charge Rifle',
    workbenchTier: 'fabrication',
    requiredTech: 'fabrication',
    isRanged: true,
    damageType: 'sharp',
    damage: 15,
    armorPenetration: 0.35,
    stoppingPower: 1.0,
    burstCount: 3,
    warmupTicks: 60,
    cooldownTicks: 120,
    range: 26,
    craftCost: Object.freeze({ steel: 50, component: 10, chemfuel: 20 }),
    workTicks: 960,
    baseSellValue: 245,
  },
});

// ── LAYERED ARMOR PROGRESSION (CLOTH/FLAK -> RECON -> MARINE -> CATAPHRACT) ──

export const ARMOR_IDS: readonly ArmorId[] = Object.freeze([
  'cloth_duster',
  'flak_vest',
  'flak_pants',
  'flak_helmet',
  'recon_armor',
  'recon_helmet',
  'marine_armor',
  'marine_helmet',
  'cataphract_armor',
  'cataphract_helmet',
]);

export const ARMOR_CATALOG: Readonly<Record<ArmorId, ArmorSpec>> = Object.freeze({
  cloth_duster: {
    id: 'cloth_duster',
    kind: 'armor',
    name: 'Cloth Duster',
    progressionTier: 'cloth_flak',
    workbenchTier: 'smithy',
    requiredTech: null,
    occupiedLayers: Object.freeze(['outer'] as const),
    coverage: Object.freeze(['torso', 'arms', 'legs'] as const),
    sharpArmor: 0.12,
    bluntArmor: 0.06,
    heatArmor: 0.22,
    moveSpeedPenalty: 0,
    craftCost: Object.freeze({ cloth: 80 }),
    workTicks: 180,
    baseSellValue: 62,
  },
  flak_vest: {
    id: 'flak_vest',
    kind: 'armor',
    name: 'Flak Vest',
    progressionTier: 'cloth_flak',
    workbenchTier: 'machining',
    requiredTech: 'armory',
    occupiedLayers: Object.freeze(['middle'] as const),
    coverage: Object.freeze(['torso'] as const),
    sharpArmor: 1.0,
    bluntArmor: 0.36,
    heatArmor: 0.27,
    moveSpeedPenalty: 0.12,
    craftCost: Object.freeze({ cloth: 30, steel: 60, component: 1 }),
    workTicks: 340,
    baseSellValue: 104,
  },
  flak_pants: {
    id: 'flak_pants',
    kind: 'armor',
    name: 'Flak Pants',
    progressionTier: 'cloth_flak',
    workbenchTier: 'machining',
    requiredTech: 'armory',
    occupiedLayers: Object.freeze(['skin'] as const),
    coverage: Object.freeze(['legs'] as const),
    sharpArmor: 0.4,
    bluntArmor: 0.08,
    heatArmor: 0.1,
    moveSpeedPenalty: 0.1,
    craftCost: Object.freeze({ cloth: 30, steel: 40, component: 1 }),
    workTicks: 280,
    baseSellValue: 82,
  },
  flak_helmet: {
    id: 'flak_helmet',
    kind: 'armor',
    name: 'Flak Helmet',
    progressionTier: 'cloth_flak',
    workbenchTier: 'machining',
    requiredTech: 'armory',
    occupiedLayers: Object.freeze(['headgear'] as const),
    coverage: Object.freeze(['head'] as const),
    sharpArmor: 0.7,
    bluntArmor: 0.36,
    heatArmor: 0.27,
    moveSpeedPenalty: 0,
    craftCost: Object.freeze({ cloth: 20, steel: 40, component: 2 }),
    workTicks: 300,
    baseSellValue: 92,
  },
  recon_armor: {
    id: 'recon_armor',
    kind: 'armor',
    name: 'Recon Power Armor',
    progressionTier: 'recon',
    workbenchTier: 'fabrication',
    requiredTech: 'fabrication',
    occupiedLayers: Object.freeze(['middle', 'outer'] as const),
    coverage: Object.freeze(['torso', 'arms', 'legs'] as const),
    sharpArmor: 0.92,
    bluntArmor: 0.4,
    heatArmor: 0.46,
    moveSpeedPenalty: 0,
    craftCost: Object.freeze({ steel: 100, component: 6, chemfuel: 20 }),
    workTicks: 900,
    baseSellValue: 235,
  },
  recon_helmet: {
    id: 'recon_helmet',
    kind: 'armor',
    name: 'Recon Power Helmet',
    progressionTier: 'recon',
    workbenchTier: 'fabrication',
    requiredTech: 'fabrication',
    occupiedLayers: Object.freeze(['headgear'] as const),
    coverage: Object.freeze(['head'] as const),
    sharpArmor: 0.92,
    bluntArmor: 0.4,
    heatArmor: 0.46,
    moveSpeedPenalty: 0,
    craftCost: Object.freeze({ steel: 40, component: 3, chemfuel: 10 }),
    workTicks: 460,
    baseSellValue: 106,
  },
  marine_armor: {
    id: 'marine_armor',
    kind: 'armor',
    name: 'Marine Power Armor',
    progressionTier: 'marine',
    workbenchTier: 'fabrication',
    requiredTech: 'fabrication',
    occupiedLayers: Object.freeze(['middle', 'outer'] as const),
    coverage: Object.freeze(['torso', 'arms', 'legs'] as const),
    sharpArmor: 1.06,
    bluntArmor: 0.45,
    heatArmor: 0.54,
    moveSpeedPenalty: 0.4,
    craftCost: Object.freeze({ steel: 120, component: 8, chemfuel: 30 }),
    workTicks: 1150,
    baseSellValue: 300,
  },
  marine_helmet: {
    id: 'marine_helmet',
    kind: 'armor',
    name: 'Marine Power Helmet',
    progressionTier: 'marine',
    workbenchTier: 'fabrication',
    requiredTech: 'fabrication',
    occupiedLayers: Object.freeze(['headgear'] as const),
    coverage: Object.freeze(['head'] as const),
    sharpArmor: 1.06,
    bluntArmor: 0.45,
    heatArmor: 0.54,
    moveSpeedPenalty: 0,
    craftCost: Object.freeze({ steel: 50, component: 4, chemfuel: 15 }),
    workTicks: 560,
    baseSellValue: 140,
  },
  cataphract_armor: {
    id: 'cataphract_armor',
    kind: 'armor',
    name: 'Cataphract Power Armor',
    progressionTier: 'cataphract',
    workbenchTier: 'fabrication',
    requiredTech: 'fabrication',
    occupiedLayers: Object.freeze(['middle', 'outer'] as const),
    coverage: Object.freeze(['torso', 'arms', 'legs'] as const),
    sharpArmor: 1.2,
    bluntArmor: 0.5,
    heatArmor: 0.6,
    moveSpeedPenalty: 0.8,
    craftCost: Object.freeze({ steel: 160, component: 12, chemfuel: 40 }),
    workTicks: 1500,
    baseSellValue: 420,
  },
  cataphract_helmet: {
    id: 'cataphract_helmet',
    kind: 'armor',
    name: 'Cataphract Power Helmet',
    progressionTier: 'cataphract',
    workbenchTier: 'fabrication',
    requiredTech: 'fabrication',
    occupiedLayers: Object.freeze(['headgear'] as const),
    coverage: Object.freeze(['head'] as const),
    sharpArmor: 1.2,
    bluntArmor: 0.5,
    heatArmor: 0.6,
    moveSpeedPenalty: 0,
    craftCost: Object.freeze({ steel: 65, component: 5, chemfuel: 20 }),
    workTicks: 700,
    baseSellValue: 180,
  },
});

// ── SHIELD BELT ──────────────────────────────────────────────────────────────

export const SHIELD_BELT_SPEC: ShieldBeltSpec = Object.freeze({
  id: 'shield_belt',
  kind: 'shield_belt',
  name: 'Shield Belt',
  workbenchTier: 'machining',
  requiredTech: 'armory',
  occupiedLayers: Object.freeze(['belt'] as const),
  baseMaxEnergy: 140,
  minMaxEnergy: 120,
  maxMaxEnergy: 180,
  baseRechargePerTick: 0.25,
  resetCooldownTicks: 300,
  empStunTicks: 120,
  craftCost: Object.freeze({ steel: 50, component: 4, chemfuel: 10 }),
  workTicks: 520,
  baseSellValue: 132,
});

export const ALL_EQUIPMENT_IDS: readonly EquipmentId[] = Object.freeze([
  ...WEAPON_IDS,
  ...ARMOR_IDS,
  'shield_belt',
]);

export const EQUIPMENT_CATALOG: Readonly<Record<EquipmentId, EquipmentSpec>> = Object.freeze({
  ...WEAPON_CATALOG,
  ...ARMOR_CATALOG,
  shield_belt: SHIELD_BELT_SPEC,
});

const EQUIPMENT_ID_TO_INDEX: Readonly<Record<EquipmentId, number>> = Object.freeze(
  ALL_EQUIPMENT_IDS.reduce((acc, id, idx) => {
    acc[id] = idx;
    return acc;
  }, {} as Record<EquipmentId, number>)
);

// ── DETERMINISTIC HASH / PRNG (ZERO NON-DETERMINISTIC RNG) ───────────────────

function mixUint32(seed: number, salt: number): number {
  let h = ((seed >>> 0) ^ Math.imul((salt >>> 0) + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Deterministic uniform float in [0, 1) derived purely from integer seed + salt. */
export function deterministicFloat01(seed: number, salt = 0): number {
  return mixUint32(seed, salt) / 4294967296;
}

/** Deterministic body part selection weighted by BODY_PART_HIT_WEIGHTS. */
export function rollHitBodyPart(seed: number, salt = 0): BodyPart {
  const r = deterministicFloat01(seed, salt);
  let acc = 0;
  for (const part of BODY_PARTS) {
    acc += BODY_PART_HIT_WEIGHTS[part];
    if (r < acc) return part;
  }
  return 'torso';
}

/**
 * Deterministic RimWorld-style quality roll from crafter skill (0..20) + seed.
 * Inspired crafters shift the rolled quality up by +2 tiers (capped at legendary).
 */
export function rollCraftQuality(
  crafterSkill: number,
  seed: number,
  inspired = false
): QualityTier {
  const skill = Math.max(0, Math.min(20, Math.floor(Number.isFinite(crafterSkill) ? crafterSkill : 0)));
  // Box-Muller-free triangular bell curve in [-1, 1] from 2 deterministic uniforms
  const u1 = deterministicFloat01(seed, 101);
  const u2 = deterministicFloat01(seed, 202);
  const bell = (u1 + u2 - 1) * 1.45; // [-1.45, +1.45], centered at 0

  // Skill 0 -> mean index ~0.7 (awful/poor), Skill 10 -> ~2.6 (normal/good), Skill 20 -> ~4.4 (excellent/masterwork)
  const meanIdx = 0.7 + skill * 0.185;
  let idx = Math.round(meanIdx + bell);
  if (inspired) idx += 2;
  idx = Math.max(0, Math.min(QUALITY_TIERS.length - 1, idx));
  return QUALITY_TIERS[idx];
}

// ── STAT COMPUTATION & ECONOMIC PROOF ────────────────────────────────────────

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isWeaponId(id: string): id is WeaponId {
  return Object.prototype.hasOwnProperty.call(WEAPON_CATALOG, id);
}

export function isArmorId(id: string): id is ArmorId {
  return Object.prototype.hasOwnProperty.call(ARMOR_CATALOG, id);
}

export function isEquipmentId(id: string): id is EquipmentId {
  return Object.prototype.hasOwnProperty.call(EQUIPMENT_CATALOG, id);
}

export function getEffectiveWeaponStats(
  id: WeaponId,
  quality: QualityTier = 'normal'
): EffectiveWeaponStats {
  const spec = WEAPON_CATALOG[id];
  const qMult = QUALITY_SPECS[quality].statMultiplier;
  const damage = round2(spec.damage * qMult);
  // Quality scales AP moderately (same RimWorld spirit, clamped to [0, 1.5])
  const armorPenetration = round2(Math.min(1.5, spec.armorPenetration * qMult));
  const cycleTicks = Math.max(1, spec.warmupTicks + spec.cooldownTicks);
  // Assuming 60 ticks/sec for standard DPS telemetry
  const dps = round2((damage * spec.burstCount * 60) / cycleTicks);

  return {
    id: spec.id,
    name: spec.name,
    quality,
    isRanged: spec.isRanged,
    damageType: spec.damageType,
    damage,
    armorPenetration,
    stoppingPower: spec.stoppingPower,
    burstCount: spec.burstCount,
    warmupTicks: spec.warmupTicks,
    cooldownTicks: spec.cooldownTicks,
    range: spec.range,
    dps,
  };
}

export function getEffectiveArmorStats(
  id: ArmorId,
  quality: QualityTier = 'normal'
): EffectiveArmorStats {
  const spec = ARMOR_CATALOG[id];
  const qMult = QUALITY_SPECS[quality].statMultiplier;
  return {
    id: spec.id,
    name: spec.name,
    quality,
    occupiedLayers: spec.occupiedLayers,
    coverage: spec.coverage,
    // RimWorld caps single-piece armor rating at 2.0 (200%)
    sharpArmor: round2(Math.min(2.0, spec.sharpArmor * qMult)),
    bluntArmor: round2(Math.min(2.0, spec.bluntArmor * qMult)),
    heatArmor: round2(Math.min(2.0, spec.heatArmor * qMult)),
    moveSpeedPenalty: spec.moveSpeedPenalty,
  };
}

export function getShieldBeltMaxEnergy(quality: QualityTier = 'normal'): number {
  return QUALITY_SPECS[quality].shieldMaxHp;
}

export function getShieldBeltRechargePerTick(quality: QualityTier = 'normal'): number {
  return round2(SHIELD_BELT_SPEC.baseRechargePerTick * QUALITY_SPECS[quality].statMultiplier);
}

export function getCraftCostSilver(itemId: EquipmentId): number {
  const cost = EQUIPMENT_CATALOG[itemId].craftCost;
  let total = 0;
  for (const [mat, qty] of Object.entries(cost) as [CraftMaterialType, number | undefined][]) {
    if (typeof qty === 'number' && qty > 0) {
      total += qty * MATERIAL_REFERENCE_PRICES[mat];
    }
  }
  return round2(total);
}

export function getItemSellValue(itemId: EquipmentId, quality: QualityTier = 'normal'): number {
  const spec = EQUIPMENT_CATALOG[itemId];
  const rawSell = round2(spec.baseSellValue * QUALITY_SPECS[quality].sellMultiplier);
  // Hard invariant guard: sell value can never equal or exceed material craft cost
  const craftCost = getCraftCostSilver(itemId);
  return Math.min(rawSell, round2(craftCost - 0.01));
}

export function verifyZeroArbitrageCatalog(): ZeroArbitrageAuditReport {
  const entries: ZeroArbitrageEntryReport[] = [];
  const violations: string[] = [];

  for (const itemId of ALL_EQUIPMENT_IDS) {
    const spec = EQUIPMENT_CATALOG[itemId];
    const craftCostSilver = getCraftCostSilver(itemId);
    let maxSell = 0;

    for (const q of QUALITY_TIERS) {
      const rawSell = round2(spec.baseSellValue * QUALITY_SPECS[q].sellMultiplier);
      if (rawSell > maxSell) maxSell = rawSell;
      if (rawSell >= craftCostSilver) {
        violations.push(
          `${itemId} (${q}): rawSell ${rawSell} >= craftCostSilver ${craftCostSilver}`
        );
      }
    }

    const valid = maxSell < craftCostSilver && craftCostSilver > 0 && spec.workTicks > 0;
    if (craftCostSilver <= 0) {
      violations.push(`${itemId}: craftCostSilver must be > 0`);
    }
    if (spec.workTicks <= 0) {
      violations.push(`${itemId}: workTicks must be > 0`);
    }

    entries.push({
      itemId,
      craftCostSilver,
      maxSellValueSilver: maxSell,
      marginSilver: round2(craftCostSilver - maxSell),
      valid,
    });
  }

  return {
    valid: violations.length === 0,
    entries,
    violations,
  };
}

// ── INSTANCE FACTORIES & LOADOUT MANAGEMENT ──────────────────────────────────

export function createWeaponInstance(
  uid: string,
  id: WeaponId,
  quality: QualityTier = 'normal'
): WeaponInstance {
  return { uid, id, kind: 'weapon', quality };
}

export function createArmorInstance(
  uid: string,
  id: ArmorId,
  quality: QualityTier = 'normal'
): ArmorInstance {
  return { uid, id, kind: 'armor', quality };
}

export function createShieldBeltInstance(
  uid: string,
  quality: QualityTier = 'normal'
): ShieldBeltInstance {
  const maxEnergy = getShieldBeltMaxEnergy(quality);
  return {
    uid,
    id: 'shield_belt',
    kind: 'shield_belt',
    quality,
    maxEnergy,
    energy: maxEnergy,
    broken: false,
    resetCooldownTicks: 0,
    empStunTicks: 0,
  };
}

export function createEquipmentInstance(
  uid: string,
  itemId: EquipmentId,
  quality: QualityTier = 'normal'
): EquipmentInstance {
  if (isWeaponId(itemId)) return createWeaponInstance(uid, itemId, quality);
  if (isArmorId(itemId)) return createArmorInstance(uid, itemId, quality);
  return createShieldBeltInstance(uid, quality);
}

export function createColonistLoadout(colonistId: string): ColonistCombatLoadout {
  return {
    colonistId,
    weapon: null,
    armor: [],
    shieldBelt: null,
    staggerTicks: 0,
    stunTicks: 0,
  };
}

export function createInitialArmoryState(): ColonyArmoryState {
  return {
    version: ARMORY_SAVE_VERSION,
    nextItemSeq: 1,
    stockpile: [],
    colonistLoadouts: {},
    activeOrders: [],
  };
}

/**
 * Equip an item onto a colonist loadout, returning the updated loadout and any
 * displaced items (e.g., old weapon, overlapping armor layer, or old shield belt).
 */
export function equipItemOnLoadout(
  loadout: ColonistCombatLoadout,
  item: EquipmentInstance
): { loadout: ColonistCombatLoadout; unequipped: EquipmentInstance[] } {
  const unequipped: EquipmentInstance[] = [];
  const next: ColonistCombatLoadout = {
    ...loadout,
    armor: [...loadout.armor],
    shieldBelt: loadout.shieldBelt ? { ...loadout.shieldBelt } : null,
  };

  if (item.kind === 'weapon') {
    if (next.weapon) unequipped.push(next.weapon);
    next.weapon = { ...item };
    return { loadout: next, unequipped };
  }

  if (item.kind === 'shield_belt') {
    if (next.shieldBelt) unequipped.push(next.shieldBelt);
    next.shieldBelt = { ...item };
    return { loadout: next, unequipped };
  }

  // Armor: displace any existing armor piece that shares at least one occupiedLayer AND bodyPart
  const newSpec = ARMOR_CATALOG[item.id];
  const kept: ArmorInstance[] = [];
  for (const existing of next.armor) {
    const exSpec = ARMOR_CATALOG[existing.id];
    const layerOverlap = exSpec.occupiedLayers.some((l) => newSpec.occupiedLayers.includes(l));
    const partOverlap = exSpec.coverage.some((p) => newSpec.coverage.includes(p));
    if (layerOverlap && partOverlap) {
      unequipped.push(existing);
    } else {
      kept.push(existing);
    }
  }
  kept.push({ ...item });
  next.armor = kept;
  return { loadout: next, unequipped };
}

export function getTotalArmorMovePenalty(loadout: ColonistCombatLoadout): number {
  let total = 0;
  for (const piece of loadout.armor) {
    total += ARMOR_CATALOG[piece.id].moveSpeedPenalty;
  }
  return round2(total);
}

/**
 * RimWorld Shield Belt rule: wearing a Shield Belt prevents firing ranged weapons
 * (melee-only!), even while the shield is recharging.
 */
export function canFireRangedWeapon(loadout: ColonistCombatLoadout): {
  allowed: boolean;
  reason: 'no_weapon' | 'not_ranged' | 'shield_belt_blocks_ranged' | 'stunned' | null;
} {
  if (!loadout.weapon) {
    return { allowed: false, reason: 'no_weapon' };
  }
  const spec = WEAPON_CATALOG[loadout.weapon.id];
  if (!spec.isRanged) {
    return { allowed: false, reason: 'not_ranged' };
  }
  if (loadout.shieldBelt !== null) {
    return { allowed: false, reason: 'shield_belt_blocks_ranged' };
  }
  if (loadout.stunTicks > 0) {
    return { allowed: false, reason: 'stunned' };
  }
  return { allowed: true, reason: null };
}

// ── SHIELD BELT & STATUS TICKING ─────────────────────────────────────────────

export function tickShieldBelt(
  shield: ShieldBeltInstance,
  deltaTicks = 1
): ShieldBeltInstance {
  const dt = Math.max(0, Math.floor(deltaTicks));
  if (dt === 0) return { ...shield };

  let { energy, broken, resetCooldownTicks, empStunTicks } = shield;
  const maxEnergy = shield.maxEnergy;
  const rechargeRate = getShieldBeltRechargePerTick(shield.quality);

  if (empStunTicks > 0) {
    empStunTicks = Math.max(0, empStunTicks - dt);
  }

  let remainingTicks = dt;
  if (broken) {
    if (remainingTicks >= resetCooldownTicks) {
      remainingTicks -= resetCooldownTicks;
      resetCooldownTicks = 0;
      broken = false;
      // Boot charge on shield recovery (20% of max HP)
      energy = round2(maxEnergy * 0.2);
    } else {
      resetCooldownTicks -= remainingTicks;
      remainingTicks = 0;
    }
  }

  if (!broken && remainingTicks > 0 && energy < maxEnergy) {
    energy = Math.min(maxEnergy, round2(energy + rechargeRate * remainingTicks));
  }

  return {
    ...shield,
    energy,
    broken,
    resetCooldownTicks,
    empStunTicks,
  };
}

export function tickColonistLoadout(
  loadout: ColonistCombatLoadout,
  deltaTicks = 1
): ColonistCombatLoadout {
  const dt = Math.max(0, Math.floor(deltaTicks));
  return {
    ...loadout,
    staggerTicks: Math.max(0, loadout.staggerTicks - dt),
    stunTicks: Math.max(0, loadout.stunTicks - dt),
    shieldBelt: loadout.shieldBelt ? tickShieldBelt(loadout.shieldBelt, dt) : null,
  };
}

// ── RIMWORLD 3-TIER LAYERED ARMOR ROLL & COMBAT RESOLUTION ───────────────────

function getArmorRatingForDamageType(
  stats: EffectiveArmorStats,
  damageType: Exclude<DamageType, 'emp'>
): number {
  if (damageType === 'sharp') return stats.sharpArmor;
  if (damageType === 'blunt') return stats.bluntArmor;
  return stats.heatArmor;
}

/**
 * Pure RimWorld 3-tier armor roll:
 *   effectiveArmor = clamp(max(0, armorRating - armorPenetration), 0, 2.0)
 *   roll in [0, 1):
 *     roll < effectiveArmor * 0.5  => 'deflected' (0% damage)
 *     roll < effectiveArmor        => 'halved'    (50% damage; sharp converts to blunt!)
 *     roll >= effectiveArmor       => 'full'      (100% damage)
 */
export function resolveSingleArmorRoll(
  damage: number,
  damageType: Exclude<DamageType, 'emp'>,
  armorRating: number,
  armorPenetration: number,
  roll: number
): {
  effectiveArmor: number;
  outcome: ArmorRollOutcome;
  outgoingDamage: number;
  outgoingDamageType: Exclude<DamageType, 'emp'>;
} {
  const clampedRoll = Math.max(0, Math.min(0.999999999, roll));
  const effectiveArmor = round2(Math.max(0, Math.min(2.0, armorRating - armorPenetration)));
  const halfThreshold = effectiveArmor * 0.5;

  if (clampedRoll < halfThreshold) {
    return {
      effectiveArmor,
      outcome: 'deflected',
      outgoingDamage: 0,
      outgoingDamageType: damageType,
    };
  }

  if (clampedRoll < effectiveArmor) {
    return {
      effectiveArmor,
      outcome: 'halved',
      outgoingDamage: round2(damage * 0.5),
      outgoingDamageType: damageType === 'sharp' ? 'blunt' : damageType,
    };
  }

  return {
    effectiveArmor,
    outcome: 'full',
    outgoingDamage: round2(damage),
    outgoingDamageType: damageType,
  };
}

/**
 * Returns armor pieces covering `bodyPart`, sorted from outermost to innermost layer.
 */
export function getCoveringArmorOrdered(
  loadout: ColonistCombatLoadout,
  bodyPart: BodyPart
): { piece: ArmorInstance; outerLayer: Exclude<ArmorLayer, 'belt'> }[] {
  const covering: { piece: ArmorInstance; outerLayer: Exclude<ArmorLayer, 'belt'> }[] = [];
  for (const piece of loadout.armor) {
    const spec = ARMOR_CATALOG[piece.id];
    if (!spec.coverage.includes(bodyPart)) continue;
    // Choose the outermost occupied layer for ordering
    let outerLayer = spec.occupiedLayers[0];
    for (const l of spec.occupiedLayers) {
      if (LAYER_EVAL_ORDER[l] < LAYER_EVAL_ORDER[outerLayer]) {
        outerLayer = l;
      }
    }
    covering.push({ piece, outerLayer });
  }
  covering.sort((a, b) => LAYER_EVAL_ORDER[a.outerLayer] - LAYER_EVAL_ORDER[b.outerLayer]);
  return covering;
}

/**
 * Resolves a single incoming hit against a defender's Shield Belt + Layered Armor.
 * 100% pure & deterministic.
 */
export function resolveIncomingHit(
  defender: ColonistCombatLoadout,
  hit: HitResolutionInput
): HitResolutionResult {
  const nextDefender: ColonistCombatLoadout = {
    ...defender,
    armor: [...defender.armor],
    shieldBelt: defender.shieldBelt ? { ...defender.shieldBelt } : null,
  };

  let remainingDamage = Math.max(0, round2(hit.damage));
  let currentDamageType: DamageType = hit.damageType;
  let shieldAbsorbed = 0;
  let shieldPopped = false;
  let empPoppedShield = false;
  let empStunTicksApplied = 0;
  const layerResolutions: ArmorLayerResolution[] = [];

  // 1. EMP hit immediately pops Shield Belt & stuns wearer!
  if (currentDamageType === 'emp') {
    if (nextDefender.shieldBelt) {
      nextDefender.shieldBelt.energy = 0;
      nextDefender.shieldBelt.broken = true;
      nextDefender.shieldBelt.resetCooldownTicks = SHIELD_BELT_SPEC.resetCooldownTicks;
      nextDefender.shieldBelt.empStunTicks = SHIELD_BELT_SPEC.empStunTicks;
      nextDefender.stunTicks = Math.max(nextDefender.stunTicks, SHIELD_BELT_SPEC.empStunTicks);
      shieldPopped = true;
      empPoppedShield = true;
      empStunTicksApplied = SHIELD_BELT_SPEC.empStunTicks;
    }
    // EMP deals no direct flesh damage to unshielded biological targets
    return {
      bodyPart: hit.bodyPart,
      initialDamage: hit.damage,
      initialDamageType: hit.damageType,
      finalDamage: 0,
      finalDamageType: 'emp',
      shieldAbsorbed: 0,
      shieldPopped,
      empPoppedShield,
      empStunTicksApplied,
      staggerTicksApplied: 0,
      deflected: false,
      layerResolutions,
      updatedLoadout: nextDefender,
    };
  }

  // 2. Shield Belt absorbs incoming RANGED damage while active (melee bypasses shield!)
  if (hit.isRanged && nextDefender.shieldBelt && !nextDefender.shieldBelt.broken && nextDefender.shieldBelt.energy > 0) {
    const shield = nextDefender.shieldBelt;
    const absorbed = Math.min(remainingDamage, shield.energy);
    shieldAbsorbed = round2(absorbed);
    shield.energy = round2(Math.max(0, shield.energy - absorbed));
    remainingDamage = round2(Math.max(0, remainingDamage - absorbed));

    if (shield.energy <= 0) {
      shield.energy = 0;
      shield.broken = true;
      shield.resetCooldownTicks = SHIELD_BELT_SPEC.resetCooldownTicks;
      shieldPopped = true;
    }

    if (remainingDamage <= 0) {
      return {
        bodyPart: hit.bodyPart,
        initialDamage: hit.damage,
        initialDamageType: hit.damageType,
        finalDamage: 0,
        finalDamageType: currentDamageType,
        shieldAbsorbed,
        shieldPopped,
        empPoppedShield: false,
        empStunTicksApplied: 0,
        staggerTicksApplied: 0,
        deflected: false,
        layerResolutions,
        updatedLoadout: nextDefender,
      };
    }
  }

  // 3. Layered Armor resolution from outermost to innermost covering `hit.bodyPart`
  const covering = getCoveringArmorOrdered(nextDefender, hit.bodyPart);
  let deflected = false;

  for (let i = 0; i < covering.length; i++) {
    if (remainingDamage <= 0) break;
    const { piece, outerLayer } = covering[i];
    const effStats = getEffectiveArmorStats(piece.id, piece.quality);
    const armorRating = getArmorRatingForDamageType(effStats, currentDamageType);
    const roll =
      hit.rollsOverride && i < hit.rollsOverride.length
        ? hit.rollsOverride[i]
        : deterministicFloat01(hit.seed, 1000 + i * 37);

    const step = resolveSingleArmorRoll(
      remainingDamage,
      currentDamageType,
      armorRating,
      hit.armorPenetration,
      roll
    );

    layerResolutions.push({
      armorId: piece.id,
      quality: piece.quality,
      layer: outerLayer,
      incomingDamage: remainingDamage,
      incomingDamageType: currentDamageType,
      armorRating,
      armorPenetration: hit.armorPenetration,
      effectiveArmor: step.effectiveArmor,
      roll,
      outcome: step.outcome,
      outgoingDamage: step.outgoingDamage,
      outgoingDamageType: step.outgoingDamageType,
    });

    remainingDamage = step.outgoingDamage;
    currentDamageType = step.outgoingDamageType;
    if (step.outcome === 'deflected') {
      deflected = true;
      break;
    }
  }

  // 4. Stopping Power -> stagger ticks (human-sized targets stagger at stoppingPower >= 1.0 when damage lands)
  let staggerTicksApplied = 0;
  if (remainingDamage > 0 && hit.stoppingPower >= 1.0) {
    staggerTicksApplied = Math.round(hit.stoppingPower * 45);
    nextDefender.staggerTicks = Math.max(nextDefender.staggerTicks, staggerTicksApplied);
  }

  return {
    bodyPart: hit.bodyPart,
    initialDamage: hit.damage,
    initialDamageType: hit.damageType,
    finalDamage: remainingDamage,
    finalDamageType: currentDamageType,
    shieldAbsorbed,
    shieldPopped,
    empPoppedShield: false,
    empStunTicksApplied: 0,
    staggerTicksApplied,
    deflected,
    layerResolutions,
    updatedLoadout: nextDefender,
  };
}

/**
 * Resolves a full weapon volley (1..burstCount shots) from attacker to defender.
 */
export function resolveWeaponAttack(
  attacker: ColonistCombatLoadout,
  defender: ColonistCombatLoadout,
  options: {
    distance: number;
    seed: number;
    bodyPartOverride?: BodyPart;
    rollsOverride?: readonly number[];
  }
): AttackResolutionResult {
  if (!attacker.weapon) {
    return {
      allowed: false,
      blockedReason: 'no_weapon',
      shotsFired: 0,
      totalDamage: 0,
      totalShieldAbsorbed: 0,
      anyShieldPopped: false,
      staggerTicksApplied: 0,
      hits: [],
      updatedDefender: defender,
    };
  }

  if (attacker.stunTicks > 0) {
    return {
      allowed: false,
      blockedReason: 'attacker_stunned',
      shotsFired: 0,
      totalDamage: 0,
      totalShieldAbsorbed: 0,
      anyShieldPopped: false,
      staggerTicksApplied: 0,
      hits: [],
      updatedDefender: defender,
    };
  }

  const stats = getEffectiveWeaponStats(attacker.weapon.id, attacker.weapon.quality);

  // Enforce RimWorld Shield Belt melee-only rule!
  if (stats.isRanged && attacker.shieldBelt !== null) {
    return {
      allowed: false,
      blockedReason: 'shield_belt_blocks_ranged',
      shotsFired: 0,
      totalDamage: 0,
      totalShieldAbsorbed: 0,
      anyShieldPopped: false,
      staggerTicksApplied: 0,
      hits: [],
      updatedDefender: defender,
    };
  }

  if (options.distance > stats.range) {
    return {
      allowed: false,
      blockedReason: 'out_of_range',
      shotsFired: 0,
      totalDamage: 0,
      totalShieldAbsorbed: 0,
      anyShieldPopped: false,
      staggerTicksApplied: 0,
      hits: [],
      updatedDefender: defender,
    };
  }

  let currentDef = defender;
  const hits: HitResolutionResult[] = [];
  let totalDamage = 0;
  let totalShieldAbsorbed = 0;
  let anyShieldPopped = false;
  let maxStagger = 0;

  for (let shot = 0; shot < stats.burstCount; shot++) {
    const shotSeed = mixUint32(options.seed, shot + 17);
    const bodyPart = options.bodyPartOverride ?? rollHitBodyPart(shotSeed, 77);
    const res = resolveIncomingHit(currentDef, {
      damage: stats.damage,
      damageType: stats.damageType,
      armorPenetration: stats.armorPenetration,
      stoppingPower: stats.stoppingPower,
      isRanged: stats.isRanged,
      bodyPart,
      seed: shotSeed,
      rollsOverride: options.rollsOverride,
    });
    hits.push(res);
    currentDef = res.updatedLoadout;
    totalDamage = round2(totalDamage + res.finalDamage);
    totalShieldAbsorbed = round2(totalShieldAbsorbed + res.shieldAbsorbed);
    if (res.shieldPopped) anyShieldPopped = true;
    if (res.staggerTicksApplied > maxStagger) maxStagger = res.staggerTicksApplied;
  }

  return {
    allowed: true,
    blockedReason: null,
    shotsFired: stats.burstCount,
    totalDamage,
    totalShieldAbsorbed,
    anyShieldPopped,
    staggerTicksApplied: maxStagger,
    hits,
    updatedDefender: currentDef,
  };
}

// ── REAL CRAFTING (TECH GATES, WORKBENCHES, EXACT MATERIAL DEDUCTION) ────────

export interface CraftEligibilityResult {
  canCraft: boolean;
  reason: 'ok' | 'missing_tech' | 'workbench_tier_too_low' | 'insufficient_materials';
  missingTech: DeepTechId | null;
  missingMaterials: Partial<Record<CraftMaterialType, number>>;
}

export function canCraftEquipment(
  itemId: EquipmentId,
  resources: ResourceBag,
  unlockedTechs: UnlockedTechInput,
  availableWorkbenchTier: WorkbenchTier
): CraftEligibilityResult {
  const spec = EQUIPMENT_CATALOG[itemId];
  const unlocked = normalizeUnlockedTechs(unlockedTechs);

  if (spec.requiredTech !== null && !unlocked.has(spec.requiredTech)) {
    return {
      canCraft: false,
      reason: 'missing_tech',
      missingTech: spec.requiredTech,
      missingMaterials: {},
    };
  }

  if (WORKBENCH_TIER_ORDER[availableWorkbenchTier] < WORKBENCH_TIER_ORDER[spec.workbenchTier]) {
    return {
      canCraft: false,
      reason: 'workbench_tier_too_low',
      missingTech: null,
      missingMaterials: {},
    };
  }

  const missingMaterials: Partial<Record<CraftMaterialType, number>> = {};
  let hasMissing = false;
  for (const [mat, needed] of Object.entries(spec.craftCost) as [CraftMaterialType, number | undefined][]) {
    if (!needed || needed <= 0) continue;
    const have = Math.max(0, Number(resources[mat] ?? 0));
    if (have < needed) {
      missingMaterials[mat] = round2(needed - have);
      hasMissing = true;
    }
  }

  if (hasMissing) {
    return {
      canCraft: false,
      reason: 'insufficient_materials',
      missingTech: null,
      missingMaterials,
    };
  }

  return {
    canCraft: true,
    reason: 'ok',
    missingTech: null,
    missingMaterials: {},
  };
}

/**
 * Starts a real crafting order: validates tech + workbench + materials,
 * deducts exact materials immediately (zero freebies!), and queues workTicks.
 */
export function startCraftingOrder(
  armory: ColonyArmoryState,
  resources: ResourceBag,
  options: {
    itemId: EquipmentId;
    unlockedTechs: UnlockedTechInput;
    availableWorkbenchTier: WorkbenchTier;
    crafterSkill: number;
    seed: number;
    inspired?: boolean;
  }
): {
  ok: boolean;
  reason: CraftEligibilityResult['reason'];
  armory: ColonyArmoryState;
  resources: ResourceBag;
  order: CraftingOrder | null;
} {
  const check = canCraftEquipment(
    options.itemId,
    resources,
    options.unlockedTechs,
    options.availableWorkbenchTier
  );

  if (!check.canCraft) {
    return {
      ok: false,
      reason: check.reason,
      armory,
      resources,
      order: null,
    };
  }

  const spec = EQUIPMENT_CATALOG[options.itemId];
  const nextResources: ResourceBag = { ...resources };
  for (const [mat, needed] of Object.entries(spec.craftCost) as [CraftMaterialType, number | undefined][]) {
    if (!needed || needed <= 0) continue;
    nextResources[mat] = round2((nextResources[mat] ?? 0) - needed);
  }

  const order: CraftingOrder = {
    orderId: `ord_${armory.nextItemSeq}`,
    itemId: options.itemId,
    crafterSkill: Math.max(0, Math.min(20, Math.floor(options.crafterSkill))),
    workTicksTotal: spec.workTicks,
    workTicksRemaining: spec.workTicks,
    seed: options.seed >>> 0,
    inspired: Boolean(options.inspired),
  };

  const nextArmory: ColonyArmoryState = {
    ...armory,
    nextItemSeq: armory.nextItemSeq + 1,
    activeOrders: [...armory.activeOrders, order],
  };

  return {
    ok: true,
    reason: 'ok',
    armory: nextArmory,
    resources: nextResources,
    order,
  };
}

/**
 * Advances a queued crafting order by `workDeltaTicks`.
 * Only produces the EquipmentInstance once `workTicksRemaining <= 0`.
 */
export function advanceCraftingOrder(
  armory: ColonyArmoryState,
  orderId: string,
  workDeltaTicks: number
): {
  armory: ColonyArmoryState;
  completedItem: EquipmentInstance | null;
} {
  const dt = Math.max(0, Math.floor(workDeltaTicks));
  const idx = armory.activeOrders.findIndex((o) => o.orderId === orderId);
  if (idx === -1 || dt === 0) {
    return { armory, completedItem: null };
  }

  const target = armory.activeOrders[idx];
  const remaining = Math.max(0, target.workTicksRemaining - dt);

  if (remaining > 0) {
    const nextOrders = [...armory.activeOrders];
    nextOrders[idx] = { ...target, workTicksRemaining: remaining };
    return {
      armory: { ...armory, activeOrders: nextOrders },
      completedItem: null,
    };
  }

  const quality = rollCraftQuality(target.crafterSkill, target.seed, target.inspired);
  const uid = `eq_${armory.nextItemSeq}`;
  const item = createEquipmentInstance(uid, target.itemId, quality);
  const nextOrders = armory.activeOrders.filter((o) => o.orderId !== orderId);

  return {
    armory: {
      ...armory,
      nextItemSeq: armory.nextItemSeq + 1,
      stockpile: [...armory.stockpile, item],
      activeOrders: nextOrders,
    },
    completedItem: item,
  };
}

// ── SAVE-COMPACT SERIALIZATION (< 4 KB) ──────────────────────────────────────

// Compact tuple formats:
// Weapon/Armor: [uid, itemIdx, qualityIdx]
// ShieldBelt:   [uid, itemIdx, qualityIdx, energy, broken(0|1), resetCd, empStun]
type CompactItemTuple =
  | [string, number, number]
  | [string, number, number, number, number, number, number];

type CompactLoadoutTuple = [
  string, // colonistId
  CompactItemTuple | null, // weapon
  CompactItemTuple[], // armor
  CompactItemTuple | null, // shieldBelt
  number, // staggerTicks
  number, // stunTicks
];

type CompactOrderTuple = [
  string, // orderId
  number, // itemIdx
  number, // crafterSkill
  number, // workTicksTotal
  number, // workTicksRemaining
  number, // seed
  number, // inspired (0|1)
];

export interface CompactArmorySave {
  v: number;
  n: number;
  s: CompactItemTuple[];
  l: CompactLoadoutTuple[];
  o: CompactOrderTuple[];
}

function encodeItem(item: EquipmentInstance): CompactItemTuple {
  const idx = EQUIPMENT_ID_TO_INDEX[item.id];
  const qIdx = QUALITY_SPECS[item.quality].index;
  if (item.kind === 'shield_belt') {
    return [
      item.uid,
      idx,
      qIdx,
      round2(item.energy),
      item.broken ? 1 : 0,
      item.resetCooldownTicks,
      item.empStunTicks,
    ];
  }
  return [item.uid, idx, qIdx];
}

function decodeItem(tuple: CompactItemTuple): EquipmentInstance | null {
  if (!Array.isArray(tuple) || tuple.length < 3) return null;
  const uid = String(tuple[0]);
  const itemId = ALL_EQUIPMENT_IDS[tuple[1]];
  const quality = QUALITY_TIERS[tuple[2]];
  if (!itemId || !quality) return null;

  if (itemId === 'shield_belt') {
    const maxEnergy = getShieldBeltMaxEnergy(quality);
    const energy = typeof tuple[3] === 'number' ? Math.max(0, Math.min(maxEnergy, round2(tuple[3]))) : maxEnergy;
    const broken = Boolean(tuple[4]);
    const resetCooldownTicks = typeof tuple[5] === 'number' ? Math.max(0, Math.floor(tuple[5])) : 0;
    const empStunTicks = typeof tuple[6] === 'number' ? Math.max(0, Math.floor(tuple[6])) : 0;
    return {
      uid,
      id: 'shield_belt',
      kind: 'shield_belt',
      quality,
      maxEnergy,
      energy,
      broken,
      resetCooldownTicks,
      empStunTicks,
    };
  }

  return createEquipmentInstance(uid, itemId, quality);
}

export function serializeArmoryState(state: ColonyArmoryState): CompactArmorySave {
  const loadoutKeys = Object.keys(state.colonistLoadouts);
  const compactLoadouts: CompactLoadoutTuple[] = loadoutKeys.map((cid) => {
    const lo = state.colonistLoadouts[cid];
    return [
      lo.colonistId,
      lo.weapon ? encodeItem(lo.weapon) : null,
      lo.armor.map(encodeItem),
      lo.shieldBelt ? encodeItem(lo.shieldBelt) : null,
      lo.staggerTicks,
      lo.stunTicks,
    ];
  });

  const compactOrders: CompactOrderTuple[] = state.activeOrders.map((ord) => [
    ord.orderId,
    EQUIPMENT_ID_TO_INDEX[ord.itemId],
    ord.crafterSkill,
    ord.workTicksTotal,
    ord.workTicksRemaining,
    ord.seed >>> 0,
    ord.inspired ? 1 : 0,
  ]);

  return {
    v: state.version,
    n: state.nextItemSeq,
    s: state.stockpile.map(encodeItem),
    l: compactLoadouts,
    o: compactOrders,
  };
}

export function deserializeArmoryState(raw: unknown): ColonyArmoryState {
  if (!raw || typeof raw !== 'object') {
    return createInitialArmoryState();
  }
  const obj = raw as Partial<CompactArmorySave>;
  const version = typeof obj.v === 'number' ? obj.v : ARMORY_SAVE_VERSION;
  const nextItemSeq = typeof obj.n === 'number' && obj.n >= 1 ? Math.floor(obj.n) : 1;

  const stockpile: EquipmentInstance[] = [];
  if (Array.isArray(obj.s)) {
    for (const t of obj.s) {
      const decoded = decodeItem(t);
      if (decoded) stockpile.push(decoded);
    }
  }

  const colonistLoadouts: Record<string, ColonistCombatLoadout> = {};
  if (Array.isArray(obj.l)) {
    for (const row of obj.l) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const colonistId = String(row[0]);
      const weaponDecoded = row[1] ? decodeItem(row[1]) : null;
      const armorDecoded: ArmorInstance[] = [];
      if (Array.isArray(row[2])) {
        for (const aTuple of row[2]) {
          const d = decodeItem(aTuple);
          if (d && d.kind === 'armor') armorDecoded.push(d);
        }
      }
      const shieldDecoded = row[3] ? decodeItem(row[3]) : null;
      colonistLoadouts[colonistId] = {
        colonistId,
        weapon: weaponDecoded && weaponDecoded.kind === 'weapon' ? weaponDecoded : null,
        armor: armorDecoded,
        shieldBelt: shieldDecoded && shieldDecoded.kind === 'shield_belt' ? shieldDecoded : null,
        staggerTicks: typeof row[4] === 'number' ? Math.max(0, Math.floor(row[4])) : 0,
        stunTicks: typeof row[5] === 'number' ? Math.max(0, Math.floor(row[5])) : 0,
      };
    }
  }

  const activeOrders: CraftingOrder[] = [];
  if (Array.isArray(obj.o)) {
    for (const row of obj.o) {
      if (!Array.isArray(row) || row.length < 7) continue;
      const itemId = ALL_EQUIPMENT_IDS[row[1]];
      if (!itemId) continue;
      activeOrders.push({
        orderId: String(row[0]),
        itemId,
        crafterSkill: Math.max(0, Math.min(20, Math.floor(row[2]))),
        workTicksTotal: Math.max(1, Math.floor(row[3])),
        workTicksRemaining: Math.max(0, Math.floor(row[4])),
        seed: row[5] >>> 0,
        inspired: Boolean(row[6]),
      });
    }
  }

  return {
    version,
    nextItemSeq,
    stockpile,
    colonistLoadouts,
    activeOrders,
  };
}

export function measureArmorySaveBytes(state: ColonyArmoryState): number {
  const json = JSON.stringify(serializeArmoryState(state));
  return new TextEncoder().encode(json).length;
}
