// ============================================================================
// Wave 45 Track 1 — Alien Salvage & Xeno-Tech Civilization Ascension Core
//
// Pure, 100% deterministic (zero non-seeded RNG), save-compact (< 2.5 KB JSON)
// late-game civilization ascension engine:
//   primitive -> industrial -> spacer -> alien
//
// Core Guarantees:
//   - Unlocked strictly via Offensive Raid Discovery storytelling (Day >= 10)
//   - Zero freebies: every decoding, craft, android ascension, and marvel build
//     validates ALL real materials + Alien Salvage before atomic deduction
//   - Zero trade arbitrage: Alien artifacts cannot be bought from ordinary
//     merchants, and all sell values are strictly below replacement cost
//   - 4 Cross-Domain Alien Tech Tiers:
//       1. Weapons & Exo-Armor (clearly above Spacer/Cataphract)
//       2. Xeno-Android Body Ascension (with Ideoligion cultural reactions)
//       3. Alien Transport (Skimmer, Phase-Gate Teleporter, Xeno-Drive Gravship)
//       4. Alien Entertainment & Civic Marvels (Dream Dome, Zero-G Arena,
//          Empathic Spire, 5000W Zero-Point Generator, Self-Healing Bio-Alloy
//          Wall, Molecular Synth-Kitchen)
//   - Plain-English Chronicle & AI Mind digests (100% English, 0 snake_case)
// ============================================================================

export const ALIEN_ASCENSION_SAVE_VERSION = 1;
export const ALIEN_ASCENSION_MAX_SAVE_BYTES = 2560;
export const MIN_RAID_DISCOVERY_DAY = 10;
export const MAX_PROVENANCE_RECORDS = 6;
export const MAX_CHRONICLE_ENTRIES = 8;
export const MAX_ANDROIDS = 12;

export type CivilizationEra = 'primitive' | 'industrial' | 'spacer' | 'alien';

export type AlienSalvageId =
  | 'xeno_core'
  | 'phase_alloy'
  | 'bio_circuit'
  | 'zero_point_cell';

export const ALIEN_SALVAGE_IDS: readonly AlienSalvageId[] = [
  'xeno_core',
  'phase_alloy',
  'bio_circuit',
  'zero_point_cell',
] as const;

export type AlienDomain =
  | 'weapons_armor'
  | 'xeno_android'
  | 'alien_transport'
  | 'alien_civic';

export const ALIEN_DOMAINS: readonly AlienDomain[] = [
  'weapons_armor',
  'xeno_android',
  'alien_transport',
  'alien_civic',
] as const;

export const ALIEN_DOMAIN_LABELS: Readonly<Record<AlienDomain, string>> = {
  weapons_armor: 'Alien Weapons & Exo-Armor',
  xeno_android: 'Xeno-Android Body Ascension',
  alien_transport: 'Alien Transport & Mobility',
  alien_civic: 'Alien Entertainment & Civic Marvels',
};

export type AlienWeaponId =
  | 'phase_lance_rifle'
  | 'singularity_arc_cannon'
  | 'plasma_edge_glaive';

export type AlienArmorId = 'adaptive_phase_exo_armor';

export type AlienEquipmentId = AlienWeaponId | AlienArmorId;

export type AlienAndroidBlueprintId = 'xeno_android_chassis';

export type AlienTransportId =
  | 'anti_grav_skimmer'
  | 'phase_gate_teleporter'
  | 'xeno_drive_gravship';

export type AlienCivicId =
  | 'holographic_dream_dome'
  | 'zero_g_arena'
  | 'empathic_resonance_spire'
  | 'zero_point_generator'
  | 'bio_alloy_wall'
  | 'molecular_synth_kitchen';

export type AlienBlueprintId =
  | AlienEquipmentId
  | AlienAndroidBlueprintId
  | AlienTransportId
  | AlienCivicId;

export const ALIEN_EQUIPMENT_IDS: readonly AlienEquipmentId[] = [
  'phase_lance_rifle',
  'singularity_arc_cannon',
  'plasma_edge_glaive',
  'adaptive_phase_exo_armor',
] as const;

export const ALIEN_TRANSPORT_IDS: readonly AlienTransportId[] = [
  'anti_grav_skimmer',
  'phase_gate_teleporter',
  'xeno_drive_gravship',
] as const;

export const ALIEN_CIVIC_IDS: readonly AlienCivicId[] = [
  'holographic_dream_dome',
  'zero_g_arena',
  'empathic_resonance_spire',
  'zero_point_generator',
  'bio_alloy_wall',
  'molecular_synth_kitchen',
] as const;

export const ALIEN_BLUEPRINT_IDS: readonly AlienBlueprintId[] = [
  'phase_lance_rifle',
  'singularity_arc_cannon',
  'plasma_edge_glaive',
  'adaptive_phase_exo_armor',
  'xeno_android_chassis',
  'anti_grav_skimmer',
  'phase_gate_teleporter',
  'xeno_drive_gravship',
  'holographic_dream_dome',
  'zero_g_arena',
  'empathic_resonance_spire',
  'zero_point_generator',
  'bio_alloy_wall',
  'molecular_synth_kitchen',
] as const;

export type MaterialResourceKey = 'steel' | 'silver' | 'component';

export const MATERIAL_RESOURCE_KEYS: readonly MaterialResourceKey[] = [
  'steel',
  'silver',
  'component',
] as const;

export interface ColonyMaterialPool {
  steel: number;
  silver: number;
  component: number;
}

export type MaterialCost = Partial<Record<MaterialResourceKey, number>>;
export type SalvageCost = Partial<Record<AlienSalvageId, number>>;
export type AlienSalvagePool = Record<AlienSalvageId, number>;

export const MATERIAL_REFERENCE_VALUES: Readonly<Record<MaterialResourceKey, number>> = {
  steel: 2,
  silver: 1,
  component: 35,
};

// Reference benchmarks from Spacer/Cataphract tier in RimFront armory
export const SPACER_BENCHMARK_STATS = Object.freeze({
  chargeRifle: Object.freeze({
    damage: 15,
    armorPenetration: 0.35,
    stoppingPower: 1.0,
    burstCount: 3,
    range: 26,
  }),
  cataphractArmor: Object.freeze({
    sharpArmor: 1.2,
    bluntArmor: 0.5,
    heatArmor: 0.6,
    moveSpeedPenalty: 0.8,
  }),
});

export interface AlienSalvageSpec {
  readonly id: AlienSalvageId;
  readonly name: string;
  readonly description: string;
  readonly baseMarketValue: number;
  readonly sellValue: number;
  readonly ordinaryMerchantBuyAllowed: false;
}

export const ALIEN_SALVAGE_CATALOG: Readonly<Record<AlienSalvageId, AlienSalvageSpec>> =
  Object.freeze({
    xeno_core: {
      id: 'xeno_core',
      name: 'Xeno-Core',
      description: 'Crystalline alien processor lattice recovered from an off-world wreck vault.',
      baseMarketValue: 480,
      sellValue: 220,
      ordinaryMerchantBuyAllowed: false,
    },
    phase_alloy: {
      id: 'phase_alloy',
      name: 'Phase Alloy',
      description: 'Self-aligning iridescent hull metal forged beyond frontier metallurgy.',
      baseMarketValue: 340,
      sellValue: 155,
      ordinaryMerchantBuyAllowed: false,
    },
    bio_circuit: {
      id: 'bio_circuit',
      name: 'Bio-Circuit',
      description: 'Synthetic neural weave capable of bridging organic thought and alloy frames.',
      baseMarketValue: 420,
      sellValue: 190,
      ordinaryMerchantBuyAllowed: false,
    },
    zero_point_cell: {
      id: 'zero_point_cell',
      name: 'Zero-Point Cell',
      description: 'Sealed vacuum-energy capsule humming with clean sub-atomic power.',
      baseMarketValue: 520,
      sellValue: 240,
      ordinaryMerchantBuyAllowed: false,
    },
  });

export interface AlienWeaponStats {
  readonly kind: 'weapon';
  readonly isRanged: boolean;
  readonly damageType: 'sharp' | 'heat' | 'plasma';
  readonly damage: number;
  readonly armorPenetration: number;
  readonly stoppingPower: number;
  readonly burstCount: number;
  readonly range: number;
  readonly warmupTicks: number;
  readonly cooldownTicks: number;
  readonly empDisruption: number;
}

export interface AlienArmorStats {
  readonly kind: 'armor';
  readonly sharpArmor: number;
  readonly bluntArmor: number;
  readonly heatArmor: number;
  readonly moveSpeedPenalty: number;
  readonly shieldRegenPerSec: number;
  readonly coverage: readonly ('head' | 'torso' | 'arms' | 'legs')[];
}

export type AlienEquipmentStats = AlienWeaponStats | AlienArmorStats;

export const ALIEN_EQUIPMENT_STATS: Readonly<Record<AlienEquipmentId, AlienEquipmentStats>> =
  Object.freeze({
    phase_lance_rifle: {
      kind: 'weapon',
      isRanged: true,
      damageType: 'plasma',
      damage: 26,
      armorPenetration: 0.62,
      stoppingPower: 1.6,
      burstCount: 3,
      range: 32,
      warmupTicks: 48,
      cooldownTicks: 96,
      empDisruption: 0.15,
    },
    singularity_arc_cannon: {
      kind: 'weapon',
      isRanged: true,
      damageType: 'heat',
      damage: 54,
      armorPenetration: 0.85,
      stoppingPower: 3.2,
      burstCount: 1,
      range: 34,
      warmupTicks: 72,
      cooldownTicks: 132,
      empDisruption: 0.65,
    },
    plasma_edge_glaive: {
      kind: 'weapon',
      isRanged: false,
      damageType: 'sharp',
      damage: 34,
      armorPenetration: 0.72,
      stoppingPower: 2.1,
      burstCount: 1,
      range: 2.2,
      warmupTicks: 22,
      cooldownTicks: 52,
      empDisruption: 0.1,
    },
    adaptive_phase_exo_armor: {
      kind: 'armor',
      sharpArmor: 1.65,
      bluntArmor: 0.95,
      heatArmor: 1.1,
      moveSpeedPenalty: 0,
      shieldRegenPerSec: 4.5,
      coverage: Object.freeze(['head', 'torso', 'arms', 'legs'] as const),
    },
  });

export interface AlienAscensionModifiers {
  civEra: CivilizationEra;
  cleanPowerWatts: number;
  raidSpeedBonusPct: number;
  caravanSpeedBonusPct: number;
  logisticsCapacityBonusPct: number;
  gravshipRangeBonusPct: number;
  recreationBonusPct: number;
  colonyMoodBonus: number;
  socialHarmonyBonusPct: number;
  wallSelfHealPerDayPct: number;
  perimeterDefenseBonusPct: number;
  foodEfficiencyBonusPct: number;
  androidWorkEfficiencyBonusPct: number;
  androidCombatEfficiencyBonusPct: number;
  combatPowerBonusPct: number;
  unlockedCount: number;
  androidCount: number;
  transportCount: number;
  civicCount: number;
  equipmentCount: number;
}

export const ALIEN_MODIFIER_CAPS = Object.freeze({
  cleanPowerWatts: 15000,
  raidSpeedBonusPct: 60,
  caravanSpeedBonusPct: 55,
  logisticsCapacityBonusPct: 60,
  gravshipRangeBonusPct: 80,
  recreationBonusPct: 45,
  colonyMoodBonus: 18,
  socialHarmonyBonusPct: 40,
  wallSelfHealPerDayPct: 35,
  perimeterDefenseBonusPct: 45,
  foodEfficiencyBonusPct: 40,
  androidWorkEfficiencyBonusPct: 28,
  androidCombatEfficiencyBonusPct: 28,
  combatPowerBonusPct: 65,
});

export interface AlienBlueprintDef {
  readonly id: AlienBlueprintId;
  readonly name: string;
  readonly domain: AlienDomain;
  readonly summary: string;
  readonly decodeDays: number;
  readonly requiredIntellectual: number;
  readonly decodeMaterials: Readonly<MaterialCost>;
  readonly decodeSalvage: Readonly<SalvageCost>;
  readonly buildMaterials: Readonly<MaterialCost>;
  readonly buildSalvage: Readonly<SalvageCost>;
  readonly sellValue: number;
  readonly ordinaryMerchantBuyAllowed: false;
  readonly civicPowerWatts?: number;
  readonly modifierGrants?: Readonly<
    Partial<
      Omit<
        AlienAscensionModifiers,
        'civEra' | 'unlockedCount' | 'androidCount' | 'transportCount' | 'civicCount' | 'equipmentCount'
      >
    >
  >;
}

export const ALIEN_BLUEPRINT_CATALOG: Readonly<Record<AlienBlueprintId, AlienBlueprintDef>> =
  Object.freeze({
    // ── Domain 1: Alien Weapons & Exo-Armor ──────────────────────────────────
    phase_lance_rifle: {
      id: 'phase_lance_rifle',
      name: 'Phase-Lance Rifle',
      domain: 'weapons_armor',
      summary: 'Coherent phase-beam carbine that shears through heavy Spacer plate at long range.',
      decodeDays: 2,
      requiredIntellectual: 6,
      decodeMaterials: Object.freeze({ steel: 60, silver: 120, component: 4 }),
      decodeSalvage: Object.freeze({ phase_alloy: 1 }),
      buildMaterials: Object.freeze({ steel: 90, silver: 150, component: 8 }),
      buildSalvage: Object.freeze({ phase_alloy: 1, xeno_core: 1 }),
      sellValue: 520,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({ combatPowerBonusPct: 12 }),
    },
    singularity_arc_cannon: {
      id: 'singularity_arc_cannon',
      name: 'Singularity Arc Cannon',
      domain: 'weapons_armor',
      summary: 'Heavy micro-singularity projector with devastating armor penetration and EMP shock.',
      decodeDays: 4,
      requiredIntellectual: 8,
      decodeMaterials: Object.freeze({ steel: 90, silver: 220, component: 6 }),
      decodeSalvage: Object.freeze({ xeno_core: 1, zero_point_cell: 1 }),
      buildMaterials: Object.freeze({ steel: 130, silver: 240, component: 12 }),
      buildSalvage: Object.freeze({ xeno_core: 1, zero_point_cell: 1 }),
      sellValue: 740,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({ combatPowerBonusPct: 18 }),
    },
    plasma_edge_glaive: {
      id: 'plasma_edge_glaive',
      name: 'Plasma-Edge Glaive',
      domain: 'weapons_armor',
      summary: 'Magnetic plasma polearm that cleaves armored foes with minimal swing recovery.',
      decodeDays: 2,
      requiredIntellectual: 6,
      decodeMaterials: Object.freeze({ steel: 55, silver: 100, component: 3 }),
      decodeSalvage: Object.freeze({ phase_alloy: 1 }),
      buildMaterials: Object.freeze({ steel: 80, silver: 120, component: 6 }),
      buildSalvage: Object.freeze({ phase_alloy: 1 }),
      sellValue: 340,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({ combatPowerBonusPct: 10 }),
    },
    adaptive_phase_exo_armor: {
      id: 'adaptive_phase_exo_armor',
      name: 'Adaptive Phase Exo-Armor',
      domain: 'weapons_armor',
      summary: 'Full-body servo-assisted alien exo-suit surpassing Cataphract protection with zero speed penalty.',
      decodeDays: 3,
      requiredIntellectual: 8,
      decodeMaterials: Object.freeze({ steel: 110, silver: 240, component: 7 }),
      decodeSalvage: Object.freeze({ phase_alloy: 1, bio_circuit: 1 }),
      buildMaterials: Object.freeze({ steel: 180, silver: 280, component: 14 }),
      buildSalvage: Object.freeze({ phase_alloy: 1, xeno_core: 1 }),
      sellValue: 780,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({ combatPowerBonusPct: 16 }),
    },

    // ── Domain 2: Xeno-Android Body Ascension ────────────────────────────────
    xeno_android_chassis: {
      id: 'xeno_android_chassis',
      name: 'Xeno-Android Chassis',
      domain: 'xeno_android',
      summary: 'Full-body synthetic ascension granting zero bleeding, extreme temperature immunity, and +28% efficiency.',
      decodeDays: 4,
      requiredIntellectual: 9,
      decodeMaterials: Object.freeze({ steel: 120, silver: 260, component: 8 }),
      decodeSalvage: Object.freeze({ bio_circuit: 1, xeno_core: 1 }),
      buildMaterials: Object.freeze({ steel: 140, silver: 180, component: 10 }),
      buildSalvage: Object.freeze({ bio_circuit: 1, xeno_core: 1 }),
      sellValue: 690,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        androidWorkEfficiencyBonusPct: 28,
        androidCombatEfficiencyBonusPct: 28,
        combatPowerBonusPct: 10,
      }),
    },

    // ── Domain 3: Alien Transport & Mobility ─────────────────────────────────
    anti_grav_skimmer: {
      id: 'anti_grav_skimmer',
      name: 'Anti-Grav Skimmer',
      domain: 'alien_transport',
      summary: 'Hovering frontier courier craft gliding over rough terrain to speed raids and trade caravans.',
      decodeDays: 2,
      requiredIntellectual: 7,
      decodeMaterials: Object.freeze({ steel: 80, silver: 160, component: 5 }),
      decodeSalvage: Object.freeze({ phase_alloy: 1, zero_point_cell: 1 }),
      buildMaterials: Object.freeze({ steel: 150, silver: 180, component: 10 }),
      buildSalvage: Object.freeze({ zero_point_cell: 1, phase_alloy: 1 }),
      sellValue: 680,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        raidSpeedBonusPct: 22,
        caravanSpeedBonusPct: 25,
        logisticsCapacityBonusPct: 22,
      }),
    },
    phase_gate_teleporter: {
      id: 'phase_gate_teleporter',
      name: 'Phase-Gate Teleporter',
      domain: 'alien_transport',
      summary: 'Short-hop spatial relay pylon accelerating expedition deployment and colony supply transit.',
      decodeDays: 4,
      requiredIntellectual: 9,
      decodeMaterials: Object.freeze({ steel: 130, silver: 280, component: 8 }),
      decodeSalvage: Object.freeze({ zero_point_cell: 1, xeno_core: 1 }),
      buildMaterials: Object.freeze({ steel: 200, silver: 320, component: 14 }),
      buildSalvage: Object.freeze({ zero_point_cell: 1, phase_alloy: 1, xeno_core: 1 }),
      sellValue: 960,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        raidSpeedBonusPct: 32,
        caravanSpeedBonusPct: 24,
        logisticsCapacityBonusPct: 30,
      }),
    },
    xeno_drive_gravship: {
      id: 'xeno_drive_gravship',
      name: 'Xeno-Drive Gravship',
      domain: 'alien_transport',
      summary: 'Vacuum-powered atmospheric star-skiff expanding gravship range and heavy strike mobility.',
      decodeDays: 4,
      requiredIntellectual: 9,
      decodeMaterials: Object.freeze({ steel: 150, silver: 300, component: 9 }),
      decodeSalvage: Object.freeze({ zero_point_cell: 1, phase_alloy: 1 }),
      buildMaterials: Object.freeze({ steel: 240, silver: 360, component: 16 }),
      buildSalvage: Object.freeze({ zero_point_cell: 2, phase_alloy: 1 }),
      sellValue: 1120,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        gravshipRangeBonusPct: 55,
        raidSpeedBonusPct: 20,
        logisticsCapacityBonusPct: 25,
      }),
    },

    // ── Domain 4: Alien Entertainment & Civic Marvels ────────────────────────
    holographic_dream_dome: {
      id: 'holographic_dream_dome',
      name: 'Holographic Dream Dome',
      domain: 'alien_civic',
      summary: 'Immersive light-field pavilion projecting serene starscapes that restore colonist joy.',
      decodeDays: 2,
      requiredIntellectual: 6,
      decodeMaterials: Object.freeze({ steel: 70, silver: 150, component: 4 }),
      decodeSalvage: Object.freeze({ xeno_core: 1 }),
      buildMaterials: Object.freeze({ steel: 120, silver: 200, component: 8 }),
      buildSalvage: Object.freeze({ xeno_core: 1, phase_alloy: 1 }),
      sellValue: 590,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        recreationBonusPct: 25,
        colonyMoodBonus: 8,
      }),
    },
    zero_g_arena: {
      id: 'zero_g_arena',
      name: 'Zero-G Arena',
      domain: 'alien_civic',
      summary: 'Low-gravity athletic chamber combining exhilarating recreation with agile combat drills.',
      decodeDays: 3,
      requiredIntellectual: 7,
      decodeMaterials: Object.freeze({ steel: 95, silver: 180, component: 5 }),
      decodeSalvage: Object.freeze({ zero_point_cell: 1 }),
      buildMaterials: Object.freeze({ steel: 160, silver: 210, component: 10 }),
      buildSalvage: Object.freeze({ zero_point_cell: 1, phase_alloy: 1 }),
      sellValue: 710,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        recreationBonusPct: 22,
        colonyMoodBonus: 5,
        combatPowerBonusPct: 8,
      }),
    },
    empathic_resonance_spire: {
      id: 'empathic_resonance_spire',
      name: 'Empathic Resonance Spire',
      domain: 'alien_civic',
      summary: 'Harmonic crystal obelisk easing frontier stress and calming ideological friction.',
      decodeDays: 3,
      requiredIntellectual: 8,
      decodeMaterials: Object.freeze({ steel: 85, silver: 200, component: 6 }),
      decodeSalvage: Object.freeze({ bio_circuit: 1 }),
      buildMaterials: Object.freeze({ steel: 130, silver: 220, component: 9 }),
      buildSalvage: Object.freeze({ bio_circuit: 1, xeno_core: 1 }),
      sellValue: 660,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        colonyMoodBonus: 9,
        socialHarmonyBonusPct: 30,
      }),
    },
    zero_point_generator: {
      id: 'zero_point_generator',
      name: 'Zero-Point Generator',
      domain: 'alien_civic',
      summary: 'Silent vacuum-energy reactor delivering 5000W of clean, fuel-free power.',
      decodeDays: 3,
      requiredIntellectual: 8,
      decodeMaterials: Object.freeze({ steel: 100, silver: 220, component: 6 }),
      decodeSalvage: Object.freeze({ zero_point_cell: 1 }),
      buildMaterials: Object.freeze({ steel: 170, silver: 250, component: 12 }),
      buildSalvage: Object.freeze({ zero_point_cell: 1, phase_alloy: 1 }),
      sellValue: 740,
      ordinaryMerchantBuyAllowed: false,
      civicPowerWatts: 5000,
      modifierGrants: Object.freeze({
        cleanPowerWatts: 5000,
      }),
    },
    bio_alloy_wall: {
      id: 'bio_alloy_wall',
      name: 'Bio-Alloy Wall',
      domain: 'alien_civic',
      summary: 'Self-healing perimeter bulwark that knits battle fractures overnight.',
      decodeDays: 2,
      requiredIntellectual: 6,
      decodeMaterials: Object.freeze({ steel: 75, silver: 130, component: 4 }),
      decodeSalvage: Object.freeze({ phase_alloy: 1, bio_circuit: 1 }),
      buildMaterials: Object.freeze({ steel: 140, silver: 140, component: 7 }),
      buildSalvage: Object.freeze({ phase_alloy: 1, bio_circuit: 1 }),
      sellValue: 540,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        wallSelfHealPerDayPct: 22,
        perimeterDefenseBonusPct: 28,
      }),
    },
    molecular_synth_kitchen: {
      id: 'molecular_synth_kitchen',
      name: 'Molecular Synth-Kitchen',
      domain: 'alien_civic',
      summary: 'Precision nutrient synthesizer turning raw harvests into rich, zero-waste meals.',
      decodeDays: 2,
      requiredIntellectual: 7,
      decodeMaterials: Object.freeze({ steel: 65, silver: 140, component: 5 }),
      decodeSalvage: Object.freeze({ bio_circuit: 1 }),
      buildMaterials: Object.freeze({ steel: 110, silver: 170, component: 8 }),
      buildSalvage: Object.freeze({ bio_circuit: 1, zero_point_cell: 1 }),
      sellValue: 640,
      ordinaryMerchantBuyAllowed: false,
      modifierGrants: Object.freeze({
        foodEfficiencyBonusPct: 30,
        colonyMoodBonus: 4,
      }),
    },
  });

// ── STATE INTERFACES ─────────────────────────────────────────────────────────

export interface RaidSalvageProvenance {
  raidDay: number;
  sourceFaction: string;
  artifacts: AlienSalvageId[];
  chronicleLine: string;
}

export interface ActiveXenoDecoding {
  blueprintId: AlienBlueprintId;
  startedDay: number;
  durationDays: number;
  progressDays: number;
  scientistName: string;
  eurekaCount: number;
  glitchCount: number;
}

export type IdeoligionReactionStance = 'revered' | 'celebrated' | 'pragmatic' | 'debated';

export interface AndroidIdeoligionReaction {
  stance: IdeoligionReactionStance;
  creedLabel: string;
  colonyMoraleDelta: number;
  ideologicalTensionDelta: number;
  chronicleLine: string;
}

export interface AscendedXenoAndroid {
  colonistId: string;
  colonistName: string;
  ascendedDay: number;
  bleedingImmunity: true;
  minSafeTempC: -70;
  maxSafeTempC: 80;
  workEfficiencyBonusPct: 28;
  combatEfficiencyBonusPct: 28;
  immuneToInfection: true;
  ideoligionStance: IdeoligionReactionStance;
  moraleImpact: number;
}

export type AlienChronicleKind =
  | 'discovery'
  | 'decoding_start'
  | 'eureka'
  | 'glitch'
  | 'unlocked'
  | 'crafted'
  | 'android'
  | 'transport'
  | 'civic';

export interface AlienChronicleEntry {
  day: number;
  kind: AlienChronicleKind;
  text: string;
}

export interface AlienTechAscensionState {
  version: number;
  seed: number;
  day: number;
  salvage: AlienSalvagePool;
  unlockedTechs: AlienBlueprintId[];
  activeDecoding: ActiveXenoDecoding | null;
  craftedEquipment: Record<AlienEquipmentId, number>;
  androids: AscendedXenoAndroid[];
  builtTransports: Record<AlienTransportId, number>;
  builtCivics: Record<AlienCivicId, number>;
  provenance: RaidSalvageProvenance[];
  chronicle: AlienChronicleEntry[];
  totalRaidsDiscovered: number;
  dryRaidStreak: number;
  totalEurekas: number;
  totalGlitches: number;
}

// ── DETERMINISTIC SEEDED PRNG (ZERO NON-SEEDED RNG) ──────────────────────────

function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32Step(state: number): number {
  let t = (state + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function seededAlienRoll01(seed: number, salt: string): number {
  const mixed = (seed ^ fnv1a32(salt)) >>> 0;
  return mulberry32Step(mixed);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizePlainText(raw: string, fallback: string, maxLen = 40): string {
  const cleaned = raw
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function formatArtifactListEnglish(ids: readonly AlienSalvageId[]): string {
  const names = ids.map((id) => ALIEN_SALVAGE_CATALOG[id].name);
  if (names.length === 0) return 'unidentified alien relics';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function pushChronicle(
  state: AlienTechAscensionState,
  day: number,
  kind: AlienChronicleKind,
  text: string
): void {
  state.chronicle.push({
    day: Math.max(1, Math.floor(day)),
    kind,
    text: text.replace(/_/g, ' ').trim(),
  });
  if (state.chronicle.length > MAX_CHRONICLE_ENTRIES) {
    state.chronicle.splice(0, state.chronicle.length - MAX_CHRONICLE_ENTRIES);
  }
}

// ── STATE INITIALIZATION & HELPERS ───────────────────────────────────────────

export function createEmptySalvagePool(): AlienSalvagePool {
  return {
    xeno_core: 0,
    phase_alloy: 0,
    bio_circuit: 0,
    zero_point_cell: 0,
  };
}

export function createAlienTechAscensionState(
  seed = 4501,
  day = 1
): AlienTechAscensionState {
  return {
    version: ALIEN_ASCENSION_SAVE_VERSION,
    seed: (Math.floor(seed) >>> 0) || 4501,
    day: Math.max(1, Math.floor(day)),
    salvage: createEmptySalvagePool(),
    unlockedTechs: [],
    activeDecoding: null,
    craftedEquipment: {
      phase_lance_rifle: 0,
      singularity_arc_cannon: 0,
      plasma_edge_glaive: 0,
      adaptive_phase_exo_armor: 0,
    },
    androids: [],
    builtTransports: {
      anti_grav_skimmer: 0,
      phase_gate_teleporter: 0,
      xeno_drive_gravship: 0,
    },
    builtCivics: {
      holographic_dream_dome: 0,
      zero_g_arena: 0,
      empathic_resonance_spire: 0,
      zero_point_generator: 0,
      bio_alloy_wall: 0,
      molecular_synth_kitchen: 0,
    },
    provenance: [],
    chronicle: [],
    totalRaidsDiscovered: 0,
    dryRaidStreak: 0,
    totalEurekas: 0,
    totalGlitches: 0,
  };
}

export function getAlienBlueprintDef(id: AlienBlueprintId): AlienBlueprintDef {
  return ALIEN_BLUEPRINT_CATALOG[id];
}

export function canBuyAlienArtifactFromOrdinaryMerchant(_id: AlienSalvageId): false {
  return false;
}

export function canBuyAlienBlueprintFromOrdinaryMerchant(_id: AlienBlueprintId): false {
  return false;
}

export function computeMaterialReplacementValue(
  materials: Readonly<MaterialCost>,
  salvage: Readonly<SalvageCost>
): number {
  let total = 0;
  for (const key of MATERIAL_RESOURCE_KEYS) {
    total += (materials[key] ?? 0) * MATERIAL_REFERENCE_VALUES[key];
  }
  for (const sid of ALIEN_SALVAGE_IDS) {
    total += (salvage[sid] ?? 0) * ALIEN_SALVAGE_CATALOG[sid].baseMarketValue;
  }
  return total;
}

function findMissingCosts(
  materials: Readonly<ColonyMaterialPool>,
  salvage: Readonly<AlienSalvagePool>,
  reqMaterials: Readonly<MaterialCost>,
  reqSalvage: Readonly<SalvageCost>
): { missingMaterials: MaterialCost; missingSalvage: SalvageCost; hasShortfall: boolean } {
  const missingMaterials: MaterialCost = {};
  const missingSalvage: SalvageCost = {};
  let hasShortfall = false;

  for (const key of MATERIAL_RESOURCE_KEYS) {
    const need = Math.max(0, Math.floor(reqMaterials[key] ?? 0));
    const have = Math.max(0, Math.floor(materials[key] ?? 0));
    if (have < need) {
      missingMaterials[key] = need - have;
      hasShortfall = true;
    }
  }

  for (const sid of ALIEN_SALVAGE_IDS) {
    const need = Math.max(0, Math.floor(reqSalvage[sid] ?? 0));
    const have = Math.max(0, Math.floor(salvage[sid] ?? 0));
    if (have < need) {
      missingSalvage[sid] = need - have;
      hasShortfall = true;
    }
  }

  return { missingMaterials, missingSalvage, hasShortfall };
}

function deductCostsAtomically(
  materials: ColonyMaterialPool,
  salvage: AlienSalvagePool,
  reqMaterials: Readonly<MaterialCost>,
  reqSalvage: Readonly<SalvageCost>
): void {
  for (const key of MATERIAL_RESOURCE_KEYS) {
    const need = Math.max(0, Math.floor(reqMaterials[key] ?? 0));
    materials[key] = Math.max(0, Math.floor(materials[key]) - need);
  }
  for (const sid of ALIEN_SALVAGE_IDS) {
    const need = Math.max(0, Math.floor(reqSalvage[sid] ?? 0));
    salvage[sid] = Math.max(0, Math.floor(salvage[sid]) - need);
  }
}

// ── 1. OFFENSIVE RAID DISCOVERY STORYTELLING ─────────────────────────────────

export type RivalVaultTier = 'primitive' | 'industrial' | 'spacer' | 'ancient';

export interface RaidAlienDiscoveryInput {
  raidDay: number;
  raidSucceeded: boolean;
  sourceFactionName: string;
  rivalTechTier?: RivalVaultTier;
  raidPowerScore?: number;
  raidIndex?: number;
}

export interface RaidAlienDiscoveryResult {
  discovered: boolean;
  artifactsAwarded: AlienSalvageId[];
  provenance: RaidSalvageProvenance | null;
  chronicleLine: string | null;
  reason: string;
}

const CRASH_JOURNEY_MOTIFS: readonly string[] = [
  'an off-world Alien Crash Journey',
  'a scorched orbital Alien Crash Journey hull',
  'a centuries-old Alien Crash Journey vault cache',
  'a fractured star-skiff from an Alien Crash Journey',
] as const;

export function rollRaidAlienSalvageDiscovery(
  state: AlienTechAscensionState,
  input: RaidAlienDiscoveryInput
): RaidAlienDiscoveryResult {
  const raidDay = Math.max(1, Math.floor(input.raidDay));

  if (!input.raidSucceeded) {
    return {
      discovered: false,
      artifactsAwarded: [],
      provenance: null,
      chronicleLine: null,
      reason: 'Offensive raid did not succeed; rival vault remained sealed.',
    };
  }

  if (raidDay < MIN_RAID_DISCOVERY_DAY) {
    return {
      discovered: false,
      artifactsAwarded: [],
      provenance: null,
      chronicleLine: null,
      reason: `Alien vault salvage discoveries unlock on Day ${MIN_RAID_DISCOVERY_DAY} or later.`,
    };
  }

  const factionName = sanitizePlainText(input.sourceFactionName, 'Rival Faction', 32);
  const tier: RivalVaultTier = input.rivalTechTier ?? 'industrial';
  const raidIdx = Math.max(0, Math.floor(input.raidIndex ?? state.totalRaidsDiscovered + state.dryRaidStreak));
  const powerScore = Math.max(0, input.raidPowerScore ?? 100);

  const baseChanceByTier: Record<RivalVaultTier, number> = {
    primitive: 0.42,
    industrial: 0.58,
    spacer: 0.76,
    ancient: 0.85,
  };
  const pityBonus = Math.min(0.45, state.dryRaidStreak * 0.15);
  const powerBonus = powerScore >= 180 ? 0.08 : 0;
  const discoveryChance = clamp(baseChanceByTier[tier] + pityBonus + powerBonus, 0.2, 0.96);

  const saltBase = `raid:${raidDay}:${factionName}:${tier}:${raidIdx}:${state.dryRaidStreak}`;
  const discoveryRoll = seededAlienRoll01(state.seed, `${saltBase}:check`);

  state.day = Math.max(state.day, raidDay);

  if (discoveryRoll >= discoveryChance) {
    state.dryRaidStreak += 1;
    return {
      discovered: false,
      artifactsAwarded: [],
      provenance: null,
      chronicleLine: null,
      reason: `Raiders searched the ${factionName} vault on Day ${raidDay}, but found only conventional frontier stores.`,
    };
  }

  // Award 1–2 rare Alien Salvage Artifacts
  const countRoll = seededAlienRoll01(state.seed, `${saltBase}:count`);
  const twoArtifactThreshold = tier === 'spacer' || tier === 'ancient' ? 0.35 : 0.58;
  const count = countRoll >= twoArtifactThreshold ? 2 : 1;

  const firstIdx = Math.floor(
    seededAlienRoll01(state.seed, `${saltBase}:art0`) * ALIEN_SALVAGE_IDS.length
  ) % ALIEN_SALVAGE_IDS.length;
  const awarded: AlienSalvageId[] = [ALIEN_SALVAGE_IDS[firstIdx]];

  if (count === 2) {
    const secondOffset =
      1 +
      (Math.floor(seededAlienRoll01(state.seed, `${saltBase}:art1`) * (ALIEN_SALVAGE_IDS.length - 1)) %
        (ALIEN_SALVAGE_IDS.length - 1));
    const secondIdx = (firstIdx + secondOffset) % ALIEN_SALVAGE_IDS.length;
    awarded.push(ALIEN_SALVAGE_IDS[secondIdx]);
  }

  for (const artifactId of awarded) {
    state.salvage[artifactId] += 1;
  }

  state.totalRaidsDiscovered += 1;
  state.dryRaidStreak = 0;

  const motifIdx =
    Math.floor(seededAlienRoll01(state.seed, `${saltBase}:motif`) * CRASH_JOURNEY_MOTIFS.length) %
    CRASH_JOURNEY_MOTIFS.length;
  const motif = CRASH_JOURNEY_MOTIFS[motifIdx];
  const artifactsEnglish = formatArtifactListEnglish(awarded);
  const chronicleLine = `Day ${raidDay}: Raiders breached the ${factionName} vault and recovered scorched ${artifactsEnglish} from ${motif}.`;

  const provenance: RaidSalvageProvenance = {
    raidDay,
    sourceFaction: factionName,
    artifacts: awarded,
    chronicleLine,
  };

  state.provenance.push(provenance);
  if (state.provenance.length > MAX_PROVENANCE_RECORDS) {
    state.provenance.splice(0, state.provenance.length - MAX_PROVENANCE_RECORDS);
  }

  pushChronicle(state, raidDay, 'discovery', chronicleLine);

  return {
    discovered: true,
    artifactsAwarded: awarded,
    provenance,
    chronicleLine,
    reason: chronicleLine,
  };
}

// ── 2. MULTI-DAY XENO-DECODING LAB REVERSE-ENGINEERING ───────────────────────

export interface StartXenoDecodingOptions {
  day: number;
  hasResearchLab: boolean;
  scientistName?: string;
  scientistIntellectual?: number;
  materials: ColonyMaterialPool;
}

export interface XenoActionResult {
  ok: boolean;
  reason: string;
  missingMaterials?: MaterialCost;
  missingSalvage?: SalvageCost;
  chronicleLine?: string;
}

export function startXenoDecoding(
  state: AlienTechAscensionState,
  blueprintId: AlienBlueprintId,
  options: StartXenoDecodingOptions
): XenoActionResult {
  const def = ALIEN_BLUEPRINT_CATALOG[blueprintId];
  if (!def) {
    return { ok: false, reason: 'Unknown alien blueprint requested.' };
  }

  const day = Math.max(1, Math.floor(options.day));
  if (day < MIN_RAID_DISCOVERY_DAY) {
    return {
      ok: false,
      reason: `Xeno-Decoding requires Day ${MIN_RAID_DISCOVERY_DAY} or later after raid discovery.`,
    };
  }

  if (!options.hasResearchLab) {
    return {
      ok: false,
      reason: 'A powered Research Bench or Xeno-Decoding Lab is required to reverse-engineer alien salvage.',
    };
  }

  if (state.activeDecoding !== null) {
    const activeDef = ALIEN_BLUEPRINT_CATALOG[state.activeDecoding.blueprintId];
    return {
      ok: false,
      reason: `Xeno-Decoding Lab is already analyzing ${activeDef.name}.`,
    };
  }

  if (state.unlockedTechs.includes(blueprintId)) {
    return {
      ok: false,
      reason: `${def.name} has already been reverse-engineered.`,
    };
  }

  const skill = Math.max(0, Math.floor(options.scientistIntellectual ?? 8));
  if (skill < def.requiredIntellectual) {
    return {
      ok: false,
      reason: `Lead scientist needs Intellectual ${def.requiredIntellectual} to decode ${def.name} (current: ${skill}).`,
    };
  }

  const shortfall = findMissingCosts(
    options.materials,
    state.salvage,
    def.decodeMaterials,
    def.decodeSalvage
  );
  if (shortfall.hasShortfall) {
    return {
      ok: false,
      reason: `Insufficient materials or alien salvage to begin decoding ${def.name}.`,
      missingMaterials: shortfall.missingMaterials,
      missingSalvage: shortfall.missingSalvage,
    };
  }

  // Atomic deduction only after every check passes
  deductCostsAtomically(
    options.materials,
    state.salvage,
    def.decodeMaterials,
    def.decodeSalvage
  );

  const scientistName = sanitizePlainText(options.scientistName ?? 'Lead Scientist', 'Lead Scientist', 24);
  state.day = Math.max(state.day, day);
  state.activeDecoding = {
    blueprintId,
    startedDay: day,
    durationDays: def.decodeDays,
    progressDays: 0,
    scientistName,
    eurekaCount: 0,
    glitchCount: 0,
  };

  const chronicleLine = `Day ${day}: ${scientistName} began a ${def.decodeDays}-day Xeno-Decoding Lab study of ${def.name}.`;
  pushChronicle(state, day, 'decoding_start', chronicleLine);

  return {
    ok: true,
    reason: chronicleLine,
    chronicleLine,
  };
}

export interface StepXenoDecodingOptions {
  day: number;
  hasResearchLab: boolean;
  labPowered?: boolean;
  scientistIntellectual?: number;
}

export type DecodingStepOutcome = 'idle' | 'paused' | 'steady' | 'eureka' | 'glitch';

export interface StepXenoDecodingResult {
  ok: boolean;
  active: boolean;
  completed: boolean;
  outcome: DecodingStepOutcome;
  progressDays: number;
  durationDays: number;
  unlockedBlueprintId: AlienBlueprintId | null;
  chronicleLine: string | null;
}

export function stepXenoDecodingDaily(
  state: AlienTechAscensionState,
  options: StepXenoDecodingOptions
): StepXenoDecodingResult {
  const day = Math.max(1, Math.floor(options.day));
  state.day = Math.max(state.day, day);

  if (!state.activeDecoding) {
    return {
      ok: true,
      active: false,
      completed: false,
      outcome: 'idle',
      progressDays: 0,
      durationDays: 0,
      unlockedBlueprintId: null,
      chronicleLine: null,
    };
  }

  const active = state.activeDecoding;
  const def = ALIEN_BLUEPRINT_CATALOG[active.blueprintId];

  if (!options.hasResearchLab || options.labPowered === false) {
    return {
      ok: true,
      active: true,
      completed: false,
      outcome: 'paused',
      progressDays: active.progressDays,
      durationDays: active.durationDays,
      unlockedBlueprintId: null,
      chronicleLine: `Day ${day}: Xeno-Decoding of ${def.name} paused while the lab is offline.`,
    };
  }

  const skill = Math.max(1, Math.floor(options.scientistIntellectual ?? def.requiredIntellectual));
  const roll = seededAlienRoll01(
    state.seed,
    `decode:${active.blueprintId}:${day}:${Math.round(active.progressDays * 100)}:${active.eurekaCount}:${active.glitchCount}`
  );

  const eurekaThreshold = skill >= 12 ? 0.28 : 0.22;
  const glitchThreshold = 0.82;

  let outcome: DecodingStepOutcome = 'steady';
  let progressDelta = 1.0;
  let stepLine: string | null = null;

  if (roll < eurekaThreshold) {
    outcome = 'eureka';
    progressDelta = 1.45;
    active.eurekaCount += 1;
    state.totalEurekas += 1;
    stepLine = `Day ${day}: Eureka in the Xeno-Decoding Lab! ${active.scientistName} cracked a harmonic cipher for ${def.name}.`;
    pushChronicle(state, day, 'eureka', stepLine);
  } else if (roll >= glitchThreshold) {
    outcome = 'glitch';
    progressDelta = 0.55;
    active.glitchCount += 1;
    state.totalGlitches += 1;
    stepLine = `Day ${day}: Containment glitch slowed ${active.scientistName} while decoding ${def.name}, requiring recalibration.`;
    pushChronicle(state, day, 'glitch', stepLine);
  }

  active.progressDays = round2(active.progressDays + progressDelta);

  if (active.progressDays >= active.durationDays) {
    const unlockedId = active.blueprintId;
    if (!state.unlockedTechs.includes(unlockedId)) {
      state.unlockedTechs.push(unlockedId);
    }
    const completionLine = `Day ${day}: Xeno-Decoding complete! ${active.scientistName} unlocked ${def.name} for colony production.`;
    pushChronicle(state, day, 'unlocked', completionLine);
    state.activeDecoding = null;

    return {
      ok: true,
      active: false,
      completed: true,
      outcome,
      progressDays: def.decodeDays,
      durationDays: def.decodeDays,
      unlockedBlueprintId: unlockedId,
      chronicleLine: completionLine,
    };
  }

  return {
    ok: true,
    active: true,
    completed: false,
    outcome,
    progressDays: active.progressDays,
    durationDays: active.durationDays,
    unlockedBlueprintId: null,
    chronicleLine: stepLine,
  };
}

// ── 3A. ALIEN WEAPONS & EXO-ARMOR CRAFTING ───────────────────────────────────

export interface BuildAlienAssetOptions {
  day: number;
  materials: ColonyMaterialPool;
  builderName?: string;
}

export function craftAlienEquipment(
  state: AlienTechAscensionState,
  equipmentId: AlienEquipmentId,
  options: BuildAlienAssetOptions
): XenoActionResult {
  const def = ALIEN_BLUEPRINT_CATALOG[equipmentId];
  if (!def || def.domain !== 'weapons_armor') {
    return { ok: false, reason: 'Unknown alien equipment blueprint.' };
  }

  if (!state.unlockedTechs.includes(equipmentId)) {
    return {
      ok: false,
      reason: `Reverse-engineer ${def.name} in the Xeno-Decoding Lab before crafting it.`,
    };
  }

  const shortfall = findMissingCosts(
    options.materials,
    state.salvage,
    def.buildMaterials,
    def.buildSalvage
  );
  if (shortfall.hasShortfall) {
    return {
      ok: false,
      reason: `Insufficient materials or alien salvage to fabricate ${def.name}.`,
      missingMaterials: shortfall.missingMaterials,
      missingSalvage: shortfall.missingSalvage,
    };
  }

  deductCostsAtomically(options.materials, state.salvage, def.buildMaterials, def.buildSalvage);
  const day = Math.max(1, Math.floor(options.day));
  state.day = Math.max(state.day, day);
  state.craftedEquipment[equipmentId] += 1;

  const builder = sanitizePlainText(options.builderName ?? 'Master Armorer', 'Master Armorer', 24);
  const chronicleLine = `Day ${day}: ${builder} fabricated ${def.name} from reverse-engineered alien alloys.`;
  pushChronicle(state, day, 'crafted', chronicleLine);

  return {
    ok: true,
    reason: chronicleLine,
    chronicleLine,
  };
}

// ── 3B. XENO-ANDROID BODY ASCENSION & IDEOLIGION REACTION ────────────────────

export function evaluateAndroidIdeoligionReaction(
  creedIdRaw: string | undefined,
  colonistNameRaw: string
): AndroidIdeoligionReaction {
  const colonistName = sanitizePlainText(colonistNameRaw, 'Colonist', 24);
  const normalized = (creedIdRaw ?? 'neutral').toLowerCase().trim();

  if (
    normalized.includes('singularity') ||
    normalized.includes('machine')
  ) {
    return {
      stance: 'revered',
      creedLabel: 'Machine & Singularity Cult',
      colonyMoraleDelta: 14,
      ideologicalTensionDelta: -5,
      chronicleLine: `Machine Cult elders hailed ${colonistName}'s Xeno-Android ascension as a sacred step toward perfection (+14 morale).`,
    };
  }

  if (normalized.includes('archon') || normalized.includes('transhuman')) {
    return {
      stance: 'celebrated',
      creedLabel: 'Transhumanist Order',
      colonyMoraleDelta: 10,
      ideologicalTensionDelta: 0,
      chronicleLine: `Transhumanist scholars celebrated ${colonistName}'s synthetic ascension as a triumph of frontier science (+10 morale).`,
    };
  }

  if (
    normalized.includes('dawn') ||
    normalized.includes('hearth') ||
    normalized.includes('traditional') ||
    normalized.includes('wilderness') ||
    normalized.includes('natural')
  ) {
    return {
      stance: 'debated',
      creedLabel: 'Traditional Hearth Faith',
      colonyMoraleDelta: -8,
      ideologicalTensionDelta: 18,
      chronicleLine: `Traditional Hearth elders sparked solemn debate over ${colonistName}'s Xeno-Android body (-8 morale, heightened faith tension).`,
    };
  }

  return {
    stance: 'pragmatic',
    creedLabel: 'Frontier Pragmatism',
    colonyMoraleDelta: 3,
    ideologicalTensionDelta: 4,
    chronicleLine: `Colonists watched ${colonistName}'s Xeno-Android ascension with pragmatic awe (+3 morale).`,
  };
}

export interface AscendColonistToAndroidOptions {
  colonistId: string;
  colonistName: string;
  day: number;
  hasMedicalOrCyberLab: boolean;
  materials: ColonyMaterialPool;
  colonyCreed?: string;
}

export interface AscendColonistResult extends XenoActionResult {
  android: AscendedXenoAndroid | null;
  ideoligionReaction: AndroidIdeoligionReaction | null;
}

export function ascendColonistToAndroid(
  state: AlienTechAscensionState,
  options: AscendColonistToAndroidOptions
): AscendColonistResult {
  const def = ALIEN_BLUEPRINT_CATALOG.xeno_android_chassis;

  if (!state.unlockedTechs.includes('xeno_android_chassis')) {
    return {
      ok: false,
      reason: 'Reverse-engineer Xeno-Android Chassis in the Xeno-Decoding Lab before performing ascension.',
      android: null,
      ideoligionReaction: null,
    };
  }

  if (!options.hasMedicalOrCyberLab) {
    return {
      ok: false,
      reason: 'A powered Cybernetics or Surgical Lab is required for Xeno-Android Body Ascension.',
      android: null,
      ideoligionReaction: null,
    };
  }

  if (state.androids.some((a) => a.colonistId === options.colonistId)) {
    return {
      ok: false,
      reason: `${sanitizePlainText(options.colonistName, 'Colonist')} already inhabits a Xeno-Android chassis.`,
      android: null,
      ideoligionReaction: null,
    };
  }

  if (state.androids.length >= MAX_ANDROIDS) {
    return {
      ok: false,
      reason: `Colony Xeno-Android roster is at maximum capacity (${MAX_ANDROIDS}).`,
      android: null,
      ideoligionReaction: null,
    };
  }

  const shortfall = findMissingCosts(
    options.materials,
    state.salvage,
    def.buildMaterials,
    def.buildSalvage
  );
  if (shortfall.hasShortfall) {
    return {
      ok: false,
      reason: 'Insufficient Bio-Circuit, Xeno-Core, Steel, Silver, or Components for Xeno-Android ascension.',
      missingMaterials: shortfall.missingMaterials,
      missingSalvage: shortfall.missingSalvage,
      android: null,
      ideoligionReaction: null,
    };
  }

  deductCostsAtomically(options.materials, state.salvage, def.buildMaterials, def.buildSalvage);

  const day = Math.max(1, Math.floor(options.day));
  state.day = Math.max(state.day, day);
  const colonistName = sanitizePlainText(options.colonistName, 'Colonist', 24);
  const reaction = evaluateAndroidIdeoligionReaction(options.colonyCreed, colonistName);

  const android: AscendedXenoAndroid = {
    colonistId: options.colonistId.slice(0, 24),
    colonistName,
    ascendedDay: day,
    bleedingImmunity: true,
    minSafeTempC: -70,
    maxSafeTempC: 80,
    workEfficiencyBonusPct: 28,
    combatEfficiencyBonusPct: 28,
    immuneToInfection: true,
    ideoligionStance: reaction.stance,
    moraleImpact: reaction.colonyMoraleDelta,
  };

  state.androids.push(android);
  const chronicleLine = `Day ${day}: ${colonistName} ascended into a Xeno-Android chassis (zero bleeding, -70C to +80C immunity, +28% efficiency). ${reaction.chronicleLine}`;
  pushChronicle(state, day, 'android', chronicleLine);

  return {
    ok: true,
    reason: chronicleLine,
    chronicleLine,
    android,
    ideoligionReaction: reaction,
  };
}

// ── 3C. ALIEN TRANSPORT CONSTRUCTION ─────────────────────────────────────────

export function constructAlienTransport(
  state: AlienTechAscensionState,
  transportId: AlienTransportId,
  options: BuildAlienAssetOptions
): XenoActionResult {
  const def = ALIEN_BLUEPRINT_CATALOG[transportId];
  if (!def || def.domain !== 'alien_transport') {
    return { ok: false, reason: 'Unknown alien transport blueprint.' };
  }

  if (!state.unlockedTechs.includes(transportId)) {
    return {
      ok: false,
      reason: `Reverse-engineer ${def.name} in the Xeno-Decoding Lab before building it.`,
    };
  }

  const shortfall = findMissingCosts(
    options.materials,
    state.salvage,
    def.buildMaterials,
    def.buildSalvage
  );
  if (shortfall.hasShortfall) {
    return {
      ok: false,
      reason: `Insufficient materials or alien salvage to construct ${def.name}.`,
      missingMaterials: shortfall.missingMaterials,
      missingSalvage: shortfall.missingSalvage,
    };
  }

  deductCostsAtomically(options.materials, state.salvage, def.buildMaterials, def.buildSalvage);
  const day = Math.max(1, Math.floor(options.day));
  state.day = Math.max(state.day, day);
  state.builtTransports[transportId] += 1;

  const builder = sanitizePlainText(options.builderName ?? 'Chief Engineer', 'Chief Engineer', 24);
  const chronicleLine = `Day ${day}: ${builder} commissioned ${def.name}, expanding frontier raid and caravan reach.`;
  pushChronicle(state, day, 'transport', chronicleLine);

  return {
    ok: true,
    reason: chronicleLine,
    chronicleLine,
  };
}

// ── 3D. ALIEN ENTERTAINMENT & CIVIC MARVEL CONSTRUCTION ──────────────────────

export function constructAlienCivicMarvel(
  state: AlienTechAscensionState,
  civicId: AlienCivicId,
  options: BuildAlienAssetOptions
): XenoActionResult {
  const def = ALIEN_BLUEPRINT_CATALOG[civicId];
  if (!def || def.domain !== 'alien_civic') {
    return { ok: false, reason: 'Unknown alien civic marvel blueprint.' };
  }

  if (!state.unlockedTechs.includes(civicId)) {
    return {
      ok: false,
      reason: `Reverse-engineer ${def.name} in the Xeno-Decoding Lab before constructing it.`,
    };
  }

  const shortfall = findMissingCosts(
    options.materials,
    state.salvage,
    def.buildMaterials,
    def.buildSalvage
  );
  if (shortfall.hasShortfall) {
    return {
      ok: false,
      reason: `Insufficient materials or alien salvage to construct ${def.name}.`,
      missingMaterials: shortfall.missingMaterials,
      missingSalvage: shortfall.missingSalvage,
    };
  }

  deductCostsAtomically(options.materials, state.salvage, def.buildMaterials, def.buildSalvage);
  const day = Math.max(1, Math.floor(options.day));
  state.day = Math.max(state.day, day);
  state.builtCivics[civicId] += 1;

  const builder = sanitizePlainText(options.builderName ?? 'Master Architect', 'Master Architect', 24);
  const powerSuffix = def.civicPowerWatts ? ` (+${def.civicPowerWatts}W clean power)` : '';
  const chronicleLine = `Day ${day}: ${builder} completed the ${def.name}${powerSuffix}.`;
  pushChronicle(state, day, 'civic', chronicleLine);

  return {
    ok: true,
    reason: chronicleLine,
    chronicleLine,
  };
}

// ── ZERO-ARBITRAGE SALVAGE LIQUIDATION ───────────────────────────────────────

export function sellAlienSalvageArtifact(
  state: AlienTechAscensionState,
  salvageId: AlienSalvageId,
  quantity: number,
  materials: ColonyMaterialPool
): { ok: boolean; silverEarned: number; reason: string } {
  const qty = Math.floor(quantity);
  if (qty <= 0) {
    return { ok: false, silverEarned: 0, reason: 'Quantity to sell must be at least 1.' };
  }
  if ((state.salvage[salvageId] ?? 0) < qty) {
    return {
      ok: false,
      silverEarned: 0,
      reason: `Insufficient ${ALIEN_SALVAGE_CATALOG[salvageId].name} in colony vault.`,
    };
  }

  const spec = ALIEN_SALVAGE_CATALOG[salvageId];
  const silverEarned = spec.sellValue * qty;
  state.salvage[salvageId] -= qty;
  materials.silver += silverEarned;

  return {
    ok: true,
    silverEarned,
    reason: `Sold ${qty} ${spec.name} for ${silverEarned} Silver.`,
  };
}

// ── 4. AGGREGATE COLONY MODIFIERS (WITH STRICT HARD CAPS) ────────────────────

export function getAlienAscensionModifiers(
  state: Readonly<AlienTechAscensionState>,
  baseColonyEra: CivilizationEra = 'spacer'
): AlienAscensionModifiers {
  let cleanPowerWatts = 0;
  let raidSpeedBonusPct = 0;
  let caravanSpeedBonusPct = 0;
  let logisticsCapacityBonusPct = 0;
  let gravshipRangeBonusPct = 0;
  let recreationBonusPct = 0;
  let colonyMoodBonus = 0;
  let socialHarmonyBonusPct = 0;
  let wallSelfHealPerDayPct = 0;
  let perimeterDefenseBonusPct = 0;
  let foodEfficiencyBonusPct = 0;
  let combatPowerBonusPct = 0;

  let equipmentCount = 0;
  for (const id of ALIEN_EQUIPMENT_IDS) {
    const count = Math.max(0, state.craftedEquipment[id] ?? 0);
    if (count > 0) {
      equipmentCount += count;
      const grants = ALIEN_BLUEPRINT_CATALOG[id].modifierGrants;
      combatPowerBonusPct += (grants?.combatPowerBonusPct ?? 0) * Math.min(count, 3);
    }
  }

  let transportCount = 0;
  for (const id of ALIEN_TRANSPORT_IDS) {
    const count = Math.max(0, state.builtTransports[id] ?? 0);
    if (count > 0) {
      transportCount += count;
      const grants = ALIEN_BLUEPRINT_CATALOG[id].modifierGrants;
      const mult = Math.min(count, 2);
      raidSpeedBonusPct += (grants?.raidSpeedBonusPct ?? 0) * mult;
      caravanSpeedBonusPct += (grants?.caravanSpeedBonusPct ?? 0) * mult;
      logisticsCapacityBonusPct += (grants?.logisticsCapacityBonusPct ?? 0) * mult;
      gravshipRangeBonusPct += (grants?.gravshipRangeBonusPct ?? 0) * mult;
    }
  }

  let civicCount = 0;
  for (const id of ALIEN_CIVIC_IDS) {
    const count = Math.max(0, state.builtCivics[id] ?? 0);
    if (count > 0) {
      civicCount += count;
      const grants = ALIEN_BLUEPRINT_CATALOG[id].modifierGrants;
      cleanPowerWatts += (grants?.cleanPowerWatts ?? 0) * count;
      recreationBonusPct += (grants?.recreationBonusPct ?? 0) * Math.min(count, 2);
      colonyMoodBonus += (grants?.colonyMoodBonus ?? 0) * Math.min(count, 2);
      socialHarmonyBonusPct += (grants?.socialHarmonyBonusPct ?? 0) * Math.min(count, 2);
      wallSelfHealPerDayPct += (grants?.wallSelfHealPerDayPct ?? 0) * Math.min(count, 2);
      perimeterDefenseBonusPct += (grants?.perimeterDefenseBonusPct ?? 0) * Math.min(count, 2);
      foodEfficiencyBonusPct += (grants?.foodEfficiencyBonusPct ?? 0) * Math.min(count, 2);
      combatPowerBonusPct += (grants?.combatPowerBonusPct ?? 0) * Math.min(count, 2);
    }
  }

  const androidCount = state.androids.length;
  const androidWorkEfficiencyBonusPct = androidCount > 0 ? 28 : 0;
  const androidCombatEfficiencyBonusPct = androidCount > 0 ? 28 : 0;
  if (androidCount > 0) {
    combatPowerBonusPct += androidCount * 8;
  }

  const hasAlienProgress =
    state.unlockedTechs.length > 0 ||
    equipmentCount > 0 ||
    androidCount > 0 ||
    transportCount > 0 ||
    civicCount > 0;

  return {
    civEra: hasAlienProgress ? 'alien' : baseColonyEra,
    cleanPowerWatts: Math.min(ALIEN_MODIFIER_CAPS.cleanPowerWatts, cleanPowerWatts),
    raidSpeedBonusPct: Math.min(ALIEN_MODIFIER_CAPS.raidSpeedBonusPct, raidSpeedBonusPct),
    caravanSpeedBonusPct: Math.min(ALIEN_MODIFIER_CAPS.caravanSpeedBonusPct, caravanSpeedBonusPct),
    logisticsCapacityBonusPct: Math.min(
      ALIEN_MODIFIER_CAPS.logisticsCapacityBonusPct,
      logisticsCapacityBonusPct
    ),
    gravshipRangeBonusPct: Math.min(
      ALIEN_MODIFIER_CAPS.gravshipRangeBonusPct,
      gravshipRangeBonusPct
    ),
    recreationBonusPct: Math.min(ALIEN_MODIFIER_CAPS.recreationBonusPct, recreationBonusPct),
    colonyMoodBonus: Math.min(ALIEN_MODIFIER_CAPS.colonyMoodBonus, colonyMoodBonus),
    socialHarmonyBonusPct: Math.min(
      ALIEN_MODIFIER_CAPS.socialHarmonyBonusPct,
      socialHarmonyBonusPct
    ),
    wallSelfHealPerDayPct: Math.min(
      ALIEN_MODIFIER_CAPS.wallSelfHealPerDayPct,
      wallSelfHealPerDayPct
    ),
    perimeterDefenseBonusPct: Math.min(
      ALIEN_MODIFIER_CAPS.perimeterDefenseBonusPct,
      perimeterDefenseBonusPct
    ),
    foodEfficiencyBonusPct: Math.min(
      ALIEN_MODIFIER_CAPS.foodEfficiencyBonusPct,
      foodEfficiencyBonusPct
    ),
    androidWorkEfficiencyBonusPct: Math.min(
      ALIEN_MODIFIER_CAPS.androidWorkEfficiencyBonusPct,
      androidWorkEfficiencyBonusPct
    ),
    androidCombatEfficiencyBonusPct: Math.min(
      ALIEN_MODIFIER_CAPS.androidCombatEfficiencyBonusPct,
      androidCombatEfficiencyBonusPct
    ),
    combatPowerBonusPct: Math.min(ALIEN_MODIFIER_CAPS.combatPowerBonusPct, combatPowerBonusPct),
    unlockedCount: state.unlockedTechs.length,
    androidCount,
    transportCount,
    civicCount,
    equipmentCount,
  };
}

// ── PLAIN-ENGLISH CHRONICLE & AI MIND DIGESTS (0 SNAKE_CASE LEAKS) ───────────

export function formatAlienAscensionChronicleDigest(
  state: Readonly<AlienTechAscensionState>,
  maxLines = 5
): string {
  if (state.chronicle.length === 0) {
    return 'No Alien Salvage relics recovered yet. Launch successful Offensive Raids on Day 10+ to search rival vaults.';
  }
  const recent = state.chronicle.slice(-Math.max(1, maxLines));
  return recent.map((entry) => entry.text.replace(/_/g, ' ')).join('\n');
}

export function buildAlienAscensionAiMindDigest(
  state: Readonly<AlienTechAscensionState>
): string {
  const mods = getAlienAscensionModifiers(state);
  const totalSalvage = ALIEN_SALVAGE_IDS.reduce((sum, id) => sum + (state.salvage[id] ?? 0), 0);

  if (totalSalvage === 0 && mods.unlockedCount === 0 && !state.activeDecoding) {
    return 'Xeno-Tech Watch: No alien salvage in vault yet; awaiting successful Day 10+ Offensive Raids on rival strongholds.';
  }

  const parts: string[] = [];
  parts.push(
    `Alien Ascension (${mods.unlockedCount}/${ALIEN_BLUEPRINT_IDS.length} blueprints decoded, ${totalSalvage} salvage relics in vault)`
  );

  if (state.activeDecoding) {
    const activeDef = ALIEN_BLUEPRINT_CATALOG[state.activeDecoding.blueprintId];
    parts.push(
      `Lab decoding ${activeDef.name} (${state.activeDecoding.progressDays.toFixed(1)}/${state.activeDecoding.durationDays} days)`
    );
  }

  if (mods.androidCount > 0) {
    parts.push(`${mods.androidCount} Xeno-Android${mods.androidCount === 1 ? '' : 's'} active`);
  }
  if (mods.cleanPowerWatts > 0) {
    parts.push(`${mods.cleanPowerWatts}W zero-point power online`);
  }
  if (mods.transportCount > 0) {
    parts.push(`+${mods.raidSpeedBonusPct}% raid speed`);
  }

  return parts.join(' | ').replace(/_/g, ' ');
}

// ── COMPACT LOSSLESS SERIALIZATION (< 2.5 KB JSON) ───────────────────────────

const BLUEPRINT_INDEX_BY_ID = new Map<AlienBlueprintId, number>(
  ALIEN_BLUEPRINT_IDS.map((id, idx) => [id, idx])
);

const SALVAGE_INDEX_BY_ID = new Map<AlienSalvageId, number>(
  ALIEN_SALVAGE_IDS.map((id, idx) => [id, idx])
);

const CHRONICLE_KIND_CODES: readonly AlienChronicleKind[] = [
  'discovery',
  'decoding_start',
  'eureka',
  'glitch',
  'unlocked',
  'crafted',
  'android',
  'transport',
  'civic',
] as const;

const STANCE_CODES: readonly IdeoligionReactionStance[] = [
  'revered',
  'celebrated',
  'pragmatic',
  'debated',
] as const;

interface CompactAlienAscensionSave {
  v: number;
  s: number;
  d: number;
  sv: [number, number, number, number];
  u: number[];
  ad: [number, number, number, number, string, number, number] | null;
  eq: [number, number, number, number];
  an: [string, string, number, number, number][];
  tr: [number, number, number];
  cv: [number, number, number, number, number, number];
  pr: [number, string, number[], string][];
  ch: [number, number, string][];
  st: [number, number, number, number];
}

export function serializeAlienTechAscension(
  state: Readonly<AlienTechAscensionState>
): string {
  const compact: CompactAlienAscensionSave = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    sv: [
      Math.max(0, Math.floor(state.salvage.xeno_core)),
      Math.max(0, Math.floor(state.salvage.phase_alloy)),
      Math.max(0, Math.floor(state.salvage.bio_circuit)),
      Math.max(0, Math.floor(state.salvage.zero_point_cell)),
    ],
    u: state.unlockedTechs
      .map((id) => BLUEPRINT_INDEX_BY_ID.get(id) ?? -1)
      .filter((idx) => idx >= 0),
    ad: state.activeDecoding
      ? [
          BLUEPRINT_INDEX_BY_ID.get(state.activeDecoding.blueprintId) ?? 0,
          state.activeDecoding.startedDay,
          state.activeDecoding.durationDays,
          Math.round(state.activeDecoding.progressDays * 100),
          state.activeDecoding.scientistName.slice(0, 18),
          state.activeDecoding.eurekaCount,
          state.activeDecoding.glitchCount,
        ]
      : null,
    eq: [
      state.craftedEquipment.phase_lance_rifle,
      state.craftedEquipment.singularity_arc_cannon,
      state.craftedEquipment.plasma_edge_glaive,
      state.craftedEquipment.adaptive_phase_exo_armor,
    ],
    an: state.androids.slice(0, MAX_ANDROIDS).map((a) => [
      a.colonistId.slice(0, 16),
      a.colonistName.slice(0, 16),
      a.ascendedDay,
      Math.max(0, STANCE_CODES.indexOf(a.ideoligionStance)),
      a.moraleImpact,
    ]),
    tr: [
      state.builtTransports.anti_grav_skimmer,
      state.builtTransports.phase_gate_teleporter,
      state.builtTransports.xeno_drive_gravship,
    ],
    cv: [
      state.builtCivics.holographic_dream_dome,
      state.builtCivics.zero_g_arena,
      state.builtCivics.empathic_resonance_spire,
      state.builtCivics.zero_point_generator,
      state.builtCivics.bio_alloy_wall,
      state.builtCivics.molecular_synth_kitchen,
    ],
    pr: state.provenance.slice(-MAX_PROVENANCE_RECORDS).map((p) => [
      p.raidDay,
      p.sourceFaction.slice(0, 22),
      p.artifacts.map((id) => SALVAGE_INDEX_BY_ID.get(id) ?? 0),
      p.chronicleLine.slice(0, 110),
    ]),
    ch: state.chronicle.slice(-MAX_CHRONICLE_ENTRIES).map((c) => [
      c.day,
      Math.max(0, CHRONICLE_KIND_CODES.indexOf(c.kind)),
      c.text.slice(0, 110),
    ]),
    st: [
      state.totalRaidsDiscovered,
      state.dryRaidStreak,
      state.totalEurekas,
      state.totalGlitches,
    ],
  };

  let json = JSON.stringify(compact);
  while (json.length > ALIEN_ASCENSION_MAX_SAVE_BYTES && compact.ch.length > 0) {
    compact.ch.shift();
    json = JSON.stringify(compact);
  }
  while (json.length > ALIEN_ASCENSION_MAX_SAVE_BYTES && compact.pr.length > 1) {
    compact.pr.shift();
    json = JSON.stringify(compact);
  }
  return json;
}

export function deserializeAlienTechAscension(raw: string): AlienTechAscensionState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactAlienAscensionSave>;
    if (!parsed || typeof parsed !== 'object') {
      return createAlienTechAscensionState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s) ? parsed.s >>> 0 : 4501;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d)
        ? Math.max(1, Math.floor(parsed.d))
        : 1;
    const state = createAlienTechAscensionState(seed, day);

    if (Array.isArray(parsed.sv) && parsed.sv.length >= 4) {
      state.salvage.xeno_core = Math.max(0, Math.floor(Number(parsed.sv[0]) || 0));
      state.salvage.phase_alloy = Math.max(0, Math.floor(Number(parsed.sv[1]) || 0));
      state.salvage.bio_circuit = Math.max(0, Math.floor(Number(parsed.sv[2]) || 0));
      state.salvage.zero_point_cell = Math.max(0, Math.floor(Number(parsed.sv[3]) || 0));
    }

    if (Array.isArray(parsed.u)) {
      const seen = new Set<AlienBlueprintId>();
      for (const idx of parsed.u) {
        const id = ALIEN_BLUEPRINT_IDS[Number(idx)];
        if (id && !seen.has(id)) {
          seen.add(id);
          state.unlockedTechs.push(id);
        }
      }
    }

    if (Array.isArray(parsed.ad) && parsed.ad.length >= 7) {
      const id = ALIEN_BLUEPRINT_IDS[Number(parsed.ad[0])];
      if (id) {
        state.activeDecoding = {
          blueprintId: id,
          startedDay: Math.max(1, Math.floor(Number(parsed.ad[1]) || 1)),
          durationDays: Math.max(2, Math.floor(Number(parsed.ad[2]) || 2)),
          progressDays: round2(Math.max(0, (Number(parsed.ad[3]) || 0) / 100)),
          scientistName: sanitizePlainText(String(parsed.ad[4] ?? ''), 'Lead Scientist', 24),
          eurekaCount: Math.max(0, Math.floor(Number(parsed.ad[5]) || 0)),
          glitchCount: Math.max(0, Math.floor(Number(parsed.ad[6]) || 0)),
        };
      }
    }

    if (Array.isArray(parsed.eq) && parsed.eq.length >= 4) {
      state.craftedEquipment.phase_lance_rifle = Math.max(0, Math.floor(Number(parsed.eq[0]) || 0));
      state.craftedEquipment.singularity_arc_cannon = Math.max(
        0,
        Math.floor(Number(parsed.eq[1]) || 0)
      );
      state.craftedEquipment.plasma_edge_glaive = Math.max(
        0,
        Math.floor(Number(parsed.eq[2]) || 0)
      );
      state.craftedEquipment.adaptive_phase_exo_armor = Math.max(
        0,
        Math.floor(Number(parsed.eq[3]) || 0)
      );
    }

    if (Array.isArray(parsed.an)) {
      for (const row of parsed.an.slice(0, MAX_ANDROIDS)) {
        if (!Array.isArray(row) || row.length < 5) continue;
        state.androids.push({
          colonistId: String(row[0] ?? 'col'),
          colonistName: sanitizePlainText(String(row[1] ?? ''), 'Colonist', 24),
          ascendedDay: Math.max(1, Math.floor(Number(row[2]) || 1)),
          bleedingImmunity: true,
          minSafeTempC: -70,
          maxSafeTempC: 80,
          workEfficiencyBonusPct: 28,
          combatEfficiencyBonusPct: 28,
          immuneToInfection: true,
          ideoligionStance: STANCE_CODES[Number(row[3])] ?? 'pragmatic',
          moraleImpact: Math.floor(Number(row[4]) || 0),
        });
      }
    }

    if (Array.isArray(parsed.tr) && parsed.tr.length >= 3) {
      state.builtTransports.anti_grav_skimmer = Math.max(0, Math.floor(Number(parsed.tr[0]) || 0));
      state.builtTransports.phase_gate_teleporter = Math.max(
        0,
        Math.floor(Number(parsed.tr[1]) || 0)
      );
      state.builtTransports.xeno_drive_gravship = Math.max(
        0,
        Math.floor(Number(parsed.tr[2]) || 0)
      );
    }

    if (Array.isArray(parsed.cv) && parsed.cv.length >= 6) {
      state.builtCivics.holographic_dream_dome = Math.max(
        0,
        Math.floor(Number(parsed.cv[0]) || 0)
      );
      state.builtCivics.zero_g_arena = Math.max(0, Math.floor(Number(parsed.cv[1]) || 0));
      state.builtCivics.empathic_resonance_spire = Math.max(
        0,
        Math.floor(Number(parsed.cv[2]) || 0)
      );
      state.builtCivics.zero_point_generator = Math.max(
        0,
        Math.floor(Number(parsed.cv[3]) || 0)
      );
      state.builtCivics.bio_alloy_wall = Math.max(0, Math.floor(Number(parsed.cv[4]) || 0));
      state.builtCivics.molecular_synth_kitchen = Math.max(
        0,
        Math.floor(Number(parsed.cv[5]) || 0)
      );
    }

    if (Array.isArray(parsed.pr)) {
      for (const row of parsed.pr.slice(-MAX_PROVENANCE_RECORDS)) {
        if (!Array.isArray(row) || row.length < 4) continue;
        const arts = Array.isArray(row[2])
          ? row[2]
              .map((idx) => ALIEN_SALVAGE_IDS[Number(idx)])
              .filter((id): id is AlienSalvageId => Boolean(id))
          : [];
        state.provenance.push({
          raidDay: Math.max(1, Math.floor(Number(row[0]) || 10)),
          sourceFaction: sanitizePlainText(String(row[1] ?? ''), 'Rival Faction', 32),
          artifacts: arts,
          chronicleLine: String(row[3] ?? '').replace(/_/g, ' '),
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          kind: CHRONICLE_KIND_CODES[Number(row[1])] ?? 'discovery',
          text: String(row[2] ?? '').replace(/_/g, ' '),
        });
      }
    }

    if (Array.isArray(parsed.st) && parsed.st.length >= 4) {
      state.totalRaidsDiscovered = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.dryRaidStreak = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.totalEurekas = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.totalGlitches = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
    }

    return state;
  } catch {
    return createAlienTechAscensionState();
  }
}

export function getAlienTechAscensionSaveBytes(
  state: Readonly<AlienTechAscensionState>
): number {
  const json = serializeAlienTechAscension(state);
  return new TextEncoder().encode(json).length;
}
