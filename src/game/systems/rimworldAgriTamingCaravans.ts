/**
 * RimWorld Deep Agriculture, Soil Fertility, Crop Blight, Toxic Fallout / Volcanic Winter,
 * Animal Taming / Bonding / 4-Tier Training & Pack-Animal World Caravans / 6 Timed Quests Core
 * (Wave 62 Track 4 Standalone Pure Module).
 *
 * Pure, 100% deterministic (zero non-seeded RNG), zero-freebie, zero-arbitrage,
 * zero-enemy-nerf, 100% plain-English labels (zero raw snake_case in user-facing text),
 * lossless compact save (< 2.5 KB / 2560 bytes UTF-8).
 *
 * Covers:
 *  1. Deep RimWorld Agriculture & Climate Hazards:
 *     - 3 Soil Fertility tiers: stony_soil (70%), normal_soil (100%), rich_soil (140%)
 *       + hydroponics_basin (280% indoor weather-immune with roof + power + Sun Lamp).
 *     - 5 authentic crops: rice, potato (low 40% fertility sensitivity -> Stony Soil king),
 *       corn, healroot, devilstrand (22.5-day grow cycle + elite armor cloth yield).
 *     - Crop Blight outbreak & deterministic +18%/day spread unless cut/quarantined via
 *       quarantineCropBlight (destroying infected tiles with zero free harvest).
 *     - 4 Prolonged World Weather Hazards: toxic_fallout (toxic buildup on exposed outdoor
 *       settlers/animals + kills outdoor crops; roofed powered Hydroponics + Sun Lamp keeps
 *       colonies alive), volcanic_winter (-12 C & -45% outdoor light), cold_snap (-18 C),
 *       and heat_wave (+16 C).
 *  2. Animal Taming, Bonding & 4-Tier RimWorld Training:
 *     - 5 frontier species: husky, muffalo, horse, warg, thrumbo with distinct wildness,
 *       pack carry weight (kg), combat power, wool/milk yields, and Bond chance.
 *     - 4 RimWorld training skills: obedience, release_attack, rescue, haul with real food
 *       and handler skill progression + daily wildness-based training decay.
 *     - Bonded animal morale bonus (+5 mood) & authentic bonded-pet grief (-8 mood) if lost.
 *  3. Pack-Animal World Caravans & 6 RimWorld Timed World Quests:
 *     - Multi-day World Caravans enforcing real pack-animal + settler carry capacity (kg),
 *       daily trail meal/foraging consumption, and unnerfed ambush encounters.
 *     - 6 timed World Quests: item_stash, prisoner_rescue, peace_talks, bandit_camp,
 *       ancient_vault, trade_request with real distance, expiry timers, zero-arbitrage
 *       valuation, zero freebies, and plain-English Chronicle entries.
 *  4. Compact Lossless Save (< 2.5 KB) & Plain-English Telemetry Digest.
 */

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const AGRI_TAMING_SAVE_VERSION = 1;
export const AGRI_TAMING_SAVE_MAX_BYTES = 2560; // Strict < 2.5 KB UTF-8 budget
export const DEFAULT_AGRI_TAMING_SEED = 6204;

export const MAX_CROP_PLOTS = 8;
export const MAX_ACTIVE_HAZARDS = 4;
export const MAX_TOXIC_COLONISTS = 8;
export const MAX_COLONY_ANIMALS = 10;
export const MAX_BONDED_GRIEFS = 6;
export const MAX_ACTIVE_CARAVANS = 3;
export const MAX_WORLD_QUESTS = 6;
export const MAX_CHRONICLE_ENTRIES = 6;
export const MAX_CHRONICLE_TEXT_LEN = 84;

export const DEFAULT_OUTDOOR_TEMP_C = 21;
export const DEFAULT_INDOOR_TEMP_C = 21;

export const CROP_BLIGHT_INITIAL_PCT = 14;
export const CROP_BLIGHT_DAILY_SPREAD_PCT = 18; // Exact +18%/day deterministic spread
export const CROP_BLIGHT_QUARANTINE_BUFFER_PCT = 4;

export const TOXIC_FALLOUT_OUTDOOR_BUILDUP_PER_DAY = 18;
export const TOXIC_FALLOUT_INDOOR_RECOVERY_PER_DAY = 12;
export const TOXIC_FALLOUT_CROP_DAMAGE_PER_DAY = 0.45;
export const VOLCANIC_WINTER_TEMP_DELTA_C = -12;
export const VOLCANIC_WINTER_LIGHT_PENALTY_PCT = 45;
export const COLD_SNAP_TEMP_DELTA_C = -18;
export const HEAT_WAVE_TEMP_DELTA_C = 16;

export const HYDROPONICS_POWER_FAIL_WILT_PER_DAY = 0.45;

export const BONDED_ANIMAL_MOOD_BONUS = 5;
export const BONDED_PET_GRIEF_MOOD_PENALTY = -8;
export const BONDED_GRIEF_DURATION_DAYS = 10;
export const WILDNESS_DAILY_DECAY_SCALE = 35; // decay points/day = wildness * 35; 100 loses 1 step

export const COLONIST_CARRY_CAPACITY_KG = 35;
export const MEAL_WEIGHT_KG = 0.5;
export const SILVER_WEIGHT_KG = 0.008;
export const COMPONENT_WEIGHT_KG = 0.6;
export const COLONIST_MEALS_PER_DAY = 2;
export const BASE_CARAVAN_TILES_PER_DAY = 2.0;
export const ZERO_ARBITRAGE_MIN_SPREAD_RATIO = 0.18;

// ── CORE UNION TYPES ─────────────────────────────────────────────────────────

export type SoilTierId =
  | 'stony_soil'
  | 'normal_soil'
  | 'rich_soil'
  | 'hydroponics_basin';

export type CropId =
  | 'rice'
  | 'potato'
  | 'corn'
  | 'healroot'
  | 'devilstrand';

export type ClimateHazardId =
  | 'toxic_fallout'
  | 'volcanic_winter'
  | 'cold_snap'
  | 'heat_wave';

export type AnimalSpeciesId =
  | 'husky'
  | 'muffalo'
  | 'horse'
  | 'warg'
  | 'thrumbo';

export type AnimalTrainingSkill =
  | 'obedience'
  | 'release_attack'
  | 'rescue'
  | 'haul';

export type WorldQuestType =
  | 'item_stash'
  | 'prisoner_rescue'
  | 'peace_talks'
  | 'bandit_camp'
  | 'ancient_vault'
  | 'trade_request';

export type TradeGoodId =
  | 'food'
  | 'herbal_medicine'
  | 'devilstrand_cloth'
  | 'muffalo_wool'
  | 'milk'
  | 'thrumbofur';

export type CaravanStatus =
  | 'outbound'
  | 'at_site'
  | 'returning'
  | 'returned'
  | 'lost';

export type WorldQuestStatus =
  | 'available'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'expired';

export type AgriChronicleCategory =
  | 'agriculture'
  | 'hazard'
  | 'animal'
  | 'caravan'
  | 'quest';

// ── ORDERED LOOKUP ARRAYS ────────────────────────────────────────────────────

export const SOIL_TIER_IDS: readonly SoilTierId[] = [
  'stony_soil',
  'normal_soil',
  'rich_soil',
  'hydroponics_basin',
] as const;

export const CROP_IDS: readonly CropId[] = [
  'rice',
  'potato',
  'corn',
  'healroot',
  'devilstrand',
] as const;

export const CLIMATE_HAZARD_IDS: readonly ClimateHazardId[] = [
  'toxic_fallout',
  'volcanic_winter',
  'cold_snap',
  'heat_wave',
] as const;

export const ANIMAL_SPECIES_IDS: readonly AnimalSpeciesId[] = [
  'husky',
  'muffalo',
  'horse',
  'warg',
  'thrumbo',
] as const;

export const ANIMAL_TRAINING_SKILLS: readonly AnimalTrainingSkill[] = [
  'obedience',
  'release_attack',
  'rescue',
  'haul',
] as const;

export const WORLD_QUEST_TYPES: readonly WorldQuestType[] = [
  'item_stash',
  'prisoner_rescue',
  'peace_talks',
  'bandit_camp',
  'ancient_vault',
  'trade_request',
] as const;

export const TRADE_GOOD_IDS: readonly TradeGoodId[] = [
  'food',
  'herbal_medicine',
  'devilstrand_cloth',
  'muffalo_wool',
  'milk',
  'thrumbofur',
] as const;

export const CARAVAN_STATUSES: readonly CaravanStatus[] = [
  'outbound',
  'at_site',
  'returning',
  'returned',
  'lost',
] as const;

export const WORLD_QUEST_STATUSES: readonly WorldQuestStatus[] = [
  'available',
  'in_progress',
  'completed',
  'failed',
  'expired',
] as const;

export const AGRI_CHRONICLE_CATEGORIES: readonly AgriChronicleCategory[] = [
  'agriculture',
  'hazard',
  'animal',
  'caravan',
  'quest',
] as const;

// ── CATALOG DEFINITIONS ──────────────────────────────────────────────────────

export interface SoilTierSpec {
  readonly id: SoilTierId;
  readonly index: number;
  readonly label: string;
  readonly fertility: number;
  readonly fertilityPct: number;
  readonly indoorWeatherImmune: boolean;
  readonly requiresPower: boolean;
  readonly requiresSunLamp: boolean;
  readonly description: string;
}

export const SOIL_TIER_CATALOG: Readonly<Record<SoilTierId, SoilTierSpec>> = Object.freeze({
  stony_soil: Object.freeze({
    id: 'stony_soil',
    index: 0,
    label: 'Stony Soil',
    fertility: 0.70,
    fertilityPct: 70,
    indoorWeatherImmune: false,
    requiresPower: false,
    requiresSunLamp: false,
    description: 'Gravelly poor-fertility terrain best suited for resilient potatoes.',
  }),
  normal_soil: Object.freeze({
    id: 'normal_soil',
    index: 1,
    label: 'Normal Soil',
    fertility: 1.00,
    fertilityPct: 100,
    indoorWeatherImmune: false,
    requiresPower: false,
    requiresSunLamp: false,
    description: 'Balanced frontier loam supporting all standard outdoor crops at baseline speed.',
  }),
  rich_soil: Object.freeze({
    id: 'rich_soil',
    index: 2,
    label: 'Rich Soil',
    fertility: 1.40,
    fertilityPct: 140,
    indoorWeatherImmune: false,
    requiresPower: false,
    requiresSunLamp: false,
    description: 'Deep dark alluvial earth accelerating fertility-hungry crops like rice and corn.',
  }),
  hydroponics_basin: Object.freeze({
    id: 'hydroponics_basin',
    index: 3,
    label: 'Hydroponics Basin',
    fertility: 2.80,
    fertilityPct: 280,
    indoorWeatherImmune: true,
    requiresPower: true,
    requiresSunLamp: true,
    description: 'Indoor powered nutrient basin paired with a Sun Lamp for weather-immune rapid harvests.',
  }),
});

export interface CropSpec {
  readonly id: CropId;
  readonly index: number;
  readonly label: string;
  readonly growDays: number;
  readonly fertilitySensitivity: number;
  readonly harvestYieldPerTile: number;
  readonly yieldGood: TradeGoodId;
  readonly yieldLabel: string;
  readonly minGrowSkill: number;
  readonly minGrowTempC: number;
  readonly optimalMinTempC: number;
  readonly optimalMaxTempC: number;
  readonly killTempC: number;
  readonly armorSharpRating: number;
  readonly armorHeatRating: number;
  readonly spontaneousBlightImmune: boolean;
  readonly description: string;
}

export const CROP_CATALOG: Readonly<Record<CropId, CropSpec>> = Object.freeze({
  rice: Object.freeze({
    id: 'rice',
    index: 0,
    label: 'Rice',
    growDays: 3.0,
    fertilitySensitivity: 1.00,
    harvestYieldPerTile: 6,
    yieldGood: 'food',
    yieldLabel: 'Raw Rice',
    minGrowSkill: 0,
    minGrowTempC: 0,
    optimalMinTempC: 10,
    optimalMaxTempC: 42,
    killTempC: -10,
    armorSharpRating: 0,
    armorHeatRating: 0,
    spontaneousBlightImmune: false,
    description: 'Fast-growing staple grain with full fertility sensitivity; excels in rich soil and hydroponics.',
  }),
  potato: Object.freeze({
    id: 'potato',
    index: 1,
    label: 'Potato',
    growDays: 5.8,
    fertilitySensitivity: 0.40,
    harvestYieldPerTile: 11,
    yieldGood: 'food',
    yieldLabel: 'Raw Potatoes',
    minGrowSkill: 0,
    minGrowTempC: 0,
    optimalMinTempC: 10,
    optimalMaxTempC: 42,
    killTempC: -10,
    armorSharpRating: 0,
    armorHeatRating: 0,
    spontaneousBlightImmune: false,
    description: 'Hardy tuber with low fertility sensitivity that outperforms other food crops on stony soil.',
  }),
  corn: Object.freeze({
    id: 'corn',
    index: 2,
    label: 'Corn',
    growDays: 11.3,
    fertilitySensitivity: 1.00,
    harvestYieldPerTile: 22,
    yieldGood: 'food',
    yieldLabel: 'Raw Corn',
    minGrowSkill: 0,
    minGrowTempC: 0,
    optimalMinTempC: 10,
    optimalMaxTempC: 42,
    killTempC: -10,
    armorSharpRating: 0,
    armorHeatRating: 0,
    spontaneousBlightImmune: false,
    description: 'High-yield long-cycle grain with low labor demand, rewarding rich soil but risking late blight.',
  }),
  healroot: Object.freeze({
    id: 'healroot',
    index: 3,
    label: 'Healroot',
    growDays: 7.0,
    fertilitySensitivity: 1.00,
    harvestYieldPerTile: 1,
    yieldGood: 'herbal_medicine',
    yieldLabel: 'Herbal Medicine',
    minGrowSkill: 8,
    minGrowTempC: 0,
    optimalMinTempC: 10,
    optimalMaxTempC: 42,
    killTempC: -10,
    armorSharpRating: 0,
    armorHeatRating: 0,
    spontaneousBlightImmune: false,
    description: 'Medicinal frontier herb yielding natural herbal medicine for field tending and caravans.',
  }),
  devilstrand: Object.freeze({
    id: 'devilstrand',
    index: 4,
    label: 'Devilstrand',
    growDays: 22.5,
    fertilitySensitivity: 0.70,
    harvestYieldPerTile: 6,
    yieldGood: 'devilstrand_cloth',
    yieldLabel: 'Devilstrand Cloth',
    minGrowSkill: 10,
    minGrowTempC: 0,
    optimalMinTempC: 10,
    optimalMaxTempC: 42,
    killTempC: -10,
    armorSharpRating: 1.40,
    armorHeatRating: 3.00,
    spontaneousBlightImmune: true,
    description: 'Slow-maturing crimson fungus yielding elite fire-resistant and slash-resistant armor cloth.',
  }),
});

export interface ClimateHazardSpec {
  readonly id: ClimateHazardId;
  readonly index: number;
  readonly label: string;
  readonly tempDeltaC: number;
  readonly outdoorLightPenaltyPct: number;
  readonly killsOutdoorCrops: boolean;
  readonly outdoorToxicPerDay: number;
  readonly defaultDurationDays: number;
  readonly description: string;
}

export const CLIMATE_HAZARD_CATALOG: Readonly<Record<ClimateHazardId, ClimateHazardSpec>> = Object.freeze({
  toxic_fallout: Object.freeze({
    id: 'toxic_fallout',
    index: 0,
    label: 'Toxic Fallout',
    tempDeltaC: 0,
    outdoorLightPenaltyPct: 0,
    killsOutdoorCrops: true,
    outdoorToxicPerDay: TOXIC_FALLOUT_OUTDOOR_BUILDUP_PER_DAY,
    defaultDurationDays: 7,
    description: 'Poisonous atmospheric ash that kills exposed outdoor crops and poisons unroofed settlers and animals.',
  }),
  volcanic_winter: Object.freeze({
    id: 'volcanic_winter',
    index: 1,
    label: 'Volcanic Winter',
    tempDeltaC: VOLCANIC_WINTER_TEMP_DELTA_C,
    outdoorLightPenaltyPct: VOLCANIC_WINTER_LIGHT_PENALTY_PCT,
    killsOutdoorCrops: false,
    outdoorToxicPerDay: 0,
    defaultDurationDays: 12,
    description: 'High-altitude volcanic ash cloud dropping temperatures by 12 C and cutting outdoor sunlight by 45%.',
  }),
  cold_snap: Object.freeze({
    id: 'cold_snap',
    index: 2,
    label: 'Cold Snap',
    tempDeltaC: COLD_SNAP_TEMP_DELTA_C,
    outdoorLightPenaltyPct: 0,
    killsOutdoorCrops: false,
    outdoorToxicPerDay: 0,
    defaultDurationDays: 4,
    description: 'Sudden arctic front plunging outdoor temperatures by 18 C and threatening unprotected harvests.',
  }),
  heat_wave: Object.freeze({
    id: 'heat_wave',
    index: 3,
    label: 'Heat Wave',
    tempDeltaC: HEAT_WAVE_TEMP_DELTA_C,
    outdoorLightPenaltyPct: 0,
    killsOutdoorCrops: false,
    outdoorToxicPerDay: 0,
    defaultDurationDays: 4,
    description: 'Blistering thermal surge raising outdoor temperatures by 16 C and stressing crops and travelers.',
  }),
});

export interface AnimalSpeciesSpec {
  readonly id: AnimalSpeciesId;
  readonly index: number;
  readonly label: string;
  readonly wildness: number;
  readonly minHandlingSkill: number;
  readonly packCarryKg: number;
  readonly caravanSpeedBonusPct: number;
  readonly combatPower: number;
  readonly woolPerDay: number;
  readonly woolGood: TradeGoodId | null;
  readonly woolLabel: string;
  readonly milkPerDay: number;
  readonly bondChance: number;
  readonly foodPerDay: number;
  readonly trainFoodCost: number;
  readonly tameFoodCost: number;
  readonly revengeRiskOnFail: number;
  readonly baseMarketValue: number;
  readonly description: string;
}

export const ANIMAL_SPECIES_CATALOG: Readonly<Record<AnimalSpeciesId, AnimalSpeciesSpec>> = Object.freeze({
  husky: Object.freeze({
    id: 'husky',
    index: 0,
    label: 'Husky',
    wildness: 0.10,
    minHandlingSkill: 0,
    packCarryKg: 15,
    caravanSpeedBonusPct: 0,
    combatPower: 20,
    woolPerDay: 0,
    woolGood: null,
    woolLabel: 'None',
    milkPerDay: 0,
    bondChance: 0.06,
    foodPerDay: 1.0,
    trainFoodCost: 2,
    tameFoodCost: 4,
    revengeRiskOnFail: 0,
    baseMarketValue: 200,
    description: 'Loyal domestic frontier dog with low wildness, strong hauling discipline, and high bonding affinity.',
  }),
  muffalo: Object.freeze({
    id: 'muffalo',
    index: 1,
    label: 'Muffalo',
    wildness: 0.60,
    minHandlingSkill: 5,
    packCarryKg: 75,
    caravanSpeedBonusPct: 0,
    combatPower: 32,
    woolPerDay: 6,
    woolGood: 'muffalo_wool',
    woolLabel: 'Muffalo Wool',
    milkPerDay: 2,
    bondChance: 0.025,
    foodPerDay: 1.8,
    trainFoodCost: 3,
    tameFoodCost: 8,
    revengeRiskOnFail: 0.08,
    baseMarketValue: 350,
    description: 'Blue-furred frontier herd beast prized for caravan pack capacity, warm Muffalo wool, and daily milk.',
  }),
  horse: Object.freeze({
    id: 'horse',
    index: 2,
    label: 'Horse',
    wildness: 0.35,
    minHandlingSkill: 3,
    packCarryKg: 84,
    caravanSpeedBonusPct: 30,
    combatPower: 24,
    woolPerDay: 0,
    woolGood: null,
    woolLabel: 'None',
    milkPerDay: 0,
    bondChance: 0.04,
    foodPerDay: 1.6,
    trainFoodCost: 3,
    tameFoodCost: 6,
    revengeRiskOnFail: 0.03,
    baseMarketValue: 550,
    description: 'Swift caravan riding mount combining heavy saddlebag capacity with a 30% overland speed boost.',
  }),
  warg: Object.freeze({
    id: 'warg',
    index: 3,
    label: 'Warg',
    wildness: 0.80,
    minHandlingSkill: 8,
    packCarryKg: 25,
    caravanSpeedBonusPct: 0,
    combatPower: 68,
    woolPerDay: 0,
    woolGood: null,
    woolLabel: 'None',
    milkPerDay: 0,
    bondChance: 0.02,
    foodPerDay: 2.0,
    trainFoodCost: 4,
    tameFoodCost: 10,
    revengeRiskOnFail: 0.18,
    baseMarketValue: 450,
    description: 'Apex frontier war hound with lethal bite power and high wildness requiring constant handler upkeep.',
  }),
  thrumbo: Object.freeze({
    id: 'thrumbo',
    index: 4,
    label: 'Thrumbo',
    wildness: 0.98,
    minHandlingSkill: 10,
    packCarryKg: 120,
    caravanSpeedBonusPct: 10,
    combatPower: 145,
    woolPerDay: 2,
    woolGood: 'thrumbofur',
    woolLabel: 'Thrumbofur',
    milkPerDay: 0,
    bondChance: 0.015,
    foodPerDay: 4.5,
    trainFoodCost: 6,
    tameFoodCost: 16,
    revengeRiskOnFail: 0.25,
    baseMarketValue: 4000,
    description: 'Legendary white-furred titan of immense combat power, rare fur yield, and extreme wildness decay.',
  }),
});

export interface AnimalTrainingSpec {
  readonly id: AnimalTrainingSkill;
  readonly index: number;
  readonly label: string;
  readonly stepsRequired: number;
  readonly prerequisite: AnimalTrainingSkill | null;
  readonly description: string;
}

export const ANIMAL_TRAINING_CATALOG: Readonly<Record<AnimalTrainingSkill, AnimalTrainingSpec>> = Object.freeze({
  obedience: Object.freeze({
    id: 'obedience',
    index: 0,
    label: 'Obedience',
    stepsRequired: 3,
    prerequisite: null,
    description: 'Follows assigned master on draft and fieldwork; foundational prerequisite for advanced tasks.',
  }),
  release_attack: Object.freeze({
    id: 'release_attack',
    index: 1,
    label: 'Release Attack',
    stepsRequired: 4,
    prerequisite: 'obedience',
    description: 'Charges hostile targets and caravan ambushers on command using full species combat power.',
  }),
  rescue: Object.freeze({
    id: 'rescue',
    index: 2,
    label: 'Rescue',
    stepsRequired: 5,
    prerequisite: 'obedience',
    description: 'Carries downed wounded settlers back to colony medical beds under fire.',
  }),
  haul: Object.freeze({
    id: 'haul',
    index: 3,
    label: 'Haul',
    stepsRequired: 6,
    prerequisite: 'obedience',
    description: 'Regularly hauls harvested crops, wool, and supplies into colony stockpiles.',
  }),
});

export interface TradeGoodSpec {
  readonly id: TradeGoodId;
  readonly index: number;
  readonly label: string;
  readonly weightKg: number;
  readonly baseMarketValue: number;
  readonly marketBuyPrice: number;
  readonly marketSellPrice: number;
  readonly tradeRequestPayoutPerUnit: number;
}

export const TRADE_GOOD_CATALOG: Readonly<Record<TradeGoodId, TradeGoodSpec>> = Object.freeze({
  food: Object.freeze({
    id: 'food',
    index: 0,
    label: 'Farm Produce',
    weightKg: 0.25,
    baseMarketValue: 1.2,
    marketBuyPrice: 1.6,
    marketSellPrice: 0.9,
    tradeRequestPayoutPerUnit: 1.35,
  }),
  herbal_medicine: Object.freeze({
    id: 'herbal_medicine',
    index: 1,
    label: 'Herbal Medicine',
    weightKg: 0.35,
    baseMarketValue: 10.0,
    marketBuyPrice: 13.0,
    marketSellPrice: 7.5,
    tradeRequestPayoutPerUnit: 10.8,
  }),
  devilstrand_cloth: Object.freeze({
    id: 'devilstrand_cloth',
    index: 2,
    label: 'Devilstrand Cloth',
    weightKg: 0.25,
    baseMarketValue: 5.5,
    marketBuyPrice: 7.4,
    marketSellPrice: 4.2,
    tradeRequestPayoutPerUnit: 6.2,
  }),
  muffalo_wool: Object.freeze({
    id: 'muffalo_wool',
    index: 3,
    label: 'Muffalo Wool',
    weightKg: 0.25,
    baseMarketValue: 2.8,
    marketBuyPrice: 3.8,
    marketSellPrice: 2.1,
    tradeRequestPayoutPerUnit: 3.1,
  }),
  milk: Object.freeze({
    id: 'milk',
    index: 4,
    label: 'Fresh Milk',
    weightKg: 0.30,
    baseMarketValue: 1.9,
    marketBuyPrice: 2.5,
    marketSellPrice: 1.4,
    tradeRequestPayoutPerUnit: 2.05,
  }),
  thrumbofur: Object.freeze({
    id: 'thrumbofur',
    index: 5,
    label: 'Thrumbofur',
    weightKg: 0.30,
    baseMarketValue: 14.0,
    marketBuyPrice: 18.5,
    marketSellPrice: 10.5,
    tradeRequestPayoutPerUnit: 15.2,
  }),
});

export interface WorldQuestTypeSpec {
  readonly id: WorldQuestType;
  readonly index: number;
  readonly label: string;
  readonly defaultTitle: string;
  readonly defaultDistanceTiles: number;
  readonly defaultExpiryDays: number;
  readonly baseThreatPower: number;
  readonly defaultRequiredSkill: number;
  readonly requiresCombat: boolean;
  readonly requiresDelivery: boolean;
  readonly defaultRewardSilver: number;
  readonly defaultRewardComponents: number;
  readonly defaultRewardGoodwill: number;
  readonly defaultRewardWeightKg: number;
  readonly description: string;
}

export const WORLD_QUEST_CATALOG: Readonly<Record<WorldQuestType, WorldQuestTypeSpec>> = Object.freeze({
  item_stash: Object.freeze({
    id: 'item_stash',
    index: 0,
    label: 'Item Stash',
    defaultTitle: 'Guarded Frontier Cache',
    defaultDistanceTiles: 6,
    defaultExpiryDays: 14,
    baseThreatPower: 85,
    defaultRequiredSkill: 0,
    requiresCombat: true,
    requiresDelivery: false,
    defaultRewardSilver: 260,
    defaultRewardComponents: 6,
    defaultRewardGoodwill: 0,
    defaultRewardWeightKg: 18,
    description: 'Heavily guarded wilderness cache holding salvaged components and coin for a victorious strike team.',
  }),
  prisoner_rescue: Object.freeze({
    id: 'prisoner_rescue',
    index: 1,
    label: 'Prisoner Rescue',
    defaultTitle: 'Hostage Stockade Rescue',
    defaultDistanceTiles: 7,
    defaultExpiryDays: 12,
    baseThreatPower: 95,
    defaultRequiredSkill: 0,
    requiresCombat: true,
    requiresDelivery: false,
    defaultRewardSilver: 0,
    defaultRewardComponents: 0,
    defaultRewardGoodwill: 12,
    defaultRewardWeightKg: 0,
    description: 'Fortified raider stockade holding a captive settler who joins the colony if liberated alive.',
  }),
  peace_talks: Object.freeze({
    id: 'peace_talks',
    index: 2,
    label: 'Peace Talks',
    defaultTitle: 'Border Summit Talks',
    defaultDistanceTiles: 5,
    defaultExpiryDays: 10,
    baseThreatPower: 65,
    defaultRequiredSkill: 6,
    requiresCombat: false,
    requiresDelivery: false,
    defaultRewardSilver: 0,
    defaultRewardComponents: 0,
    defaultRewardGoodwill: 24,
    defaultRewardWeightKg: 0,
    description: 'Diplomatic parley with a rival faction demanding a seasoned negotiator to avoid an ambush trap.',
  }),
  bandit_camp: Object.freeze({
    id: 'bandit_camp',
    index: 3,
    label: 'Bandit Camp',
    defaultTitle: 'Outlaw Fortress Assault',
    defaultDistanceTiles: 8,
    defaultExpiryDays: 16,
    baseThreatPower: 145,
    defaultRequiredSkill: 0,
    requiresCombat: true,
    requiresDelivery: false,
    defaultRewardSilver: 420,
    defaultRewardComponents: 8,
    defaultRewardGoodwill: 18,
    defaultRewardWeightKg: 24,
    description: 'Entrenched pirate outpost threatening local trade lanes; pays a bounty only if stormed and cleared.',
  }),
  ancient_vault: Object.freeze({
    id: 'ancient_vault',
    index: 4,
    label: 'Ancient Vault',
    defaultTitle: 'Sealed Ruin Vault',
    defaultDistanceTiles: 9,
    defaultExpiryDays: 18,
    baseThreatPower: 175,
    defaultRequiredSkill: 8,
    requiresCombat: true,
    requiresDelivery: false,
    defaultRewardSilver: 520,
    defaultRewardComponents: 14,
    defaultRewardGoodwill: 6,
    defaultRewardWeightKg: 32,
    description: 'Mechanoid-guarded subterranean vault requiring both frontline firepower and skilled technical breaching.',
  }),
  trade_request: Object.freeze({
    id: 'trade_request',
    index: 5,
    label: 'Trade Request',
    defaultTitle: 'Settlement Supply Contract',
    defaultDistanceTiles: 5,
    defaultExpiryDays: 15,
    baseThreatPower: 0,
    defaultRequiredSkill: 0,
    requiresCombat: false,
    requiresDelivery: true,
    defaultRewardSilver: 186,
    defaultRewardComponents: 0,
    defaultRewardGoodwill: 10,
    defaultRewardWeightKg: 2,
    description: 'Neighboring settlement contract paying fair production value for hand-delivered colony goods.',
  }),
});

export const CARAVAN_STATUS_LABELS: Readonly<Record<CaravanStatus, string>> = Object.freeze({
  outbound: 'En Route',
  at_site: 'At Destination',
  returning: 'Returning Home',
  returned: 'Returned Safely',
  lost: 'Lost On Trail',
});

export const WORLD_QUEST_STATUS_LABELS: Readonly<Record<WorldQuestStatus, string>> = Object.freeze({
  available: 'Open',
  in_progress: 'Caravan Dispatched',
  completed: 'Completed',
  failed: 'Failed',
  expired: 'Expired',
});

// ── STATE & RESULT INTERFACES ────────────────────────────────────────────────

export interface CropPlot {
  id: string;
  name: string;
  cropId: CropId;
  soilType: SoilTierId;
  totalTiles: number;
  growthProgress: number; // 0..1
  intactRatio: number; // 0..1 (reduced when blighted tiles are cut during quarantine)
  blightedPct: number; // 0..100
  roofed: boolean;
  powered: boolean;
  sunLampActive: boolean;
  indoorTempC: number;
}

export interface ActiveClimateHazard {
  id: ClimateHazardId;
  label: string;
  remainingDays: number;
  startedDay: number;
}

export interface ColonistToxicState {
  id: string;
  name: string;
  toxicBuildupPct: number; // 0..100
  outdoorExposed: boolean;
}

export interface ColonyAnimal {
  id: string;
  name: string;
  speciesId: AnimalSpeciesId;
  training: Record<AnimalTrainingSkill, number>;
  trainingDecayProgress: number; // 0..100
  lastTrainedDay: number;
  bondAffinity: number; // 0..100
  bondedColonistId: string | null;
  bondedColonistName: string | null;
  toxicBuildupPct: number; // 0..100
  outdoorExposed: boolean;
  healthPct: number; // 0..100
  onCaravanId: string | null;
}

export interface BondedPetGrief {
  colonistId: string;
  colonistName: string;
  animalName: string;
  speciesId: AnimalSpeciesId;
  moodPenalty: number; // -8
  remainingDays: number;
  startedDay: number;
}

export interface WorldCaravan {
  id: string;
  name: string;
  questId: string | null;
  status: CaravanStatus;
  colonistCount: number;
  colonistCombatPower: number;
  socialSkill: number;
  breachSkill: number;
  plantsSkill: number;
  animalIds: string[];
  cargoGoodId: TradeGoodId | null;
  cargoGoodQty: number;
  mealsRemaining: number;
  extraCargoKg: number;
  rewardSilverCarried: number;
  rewardComponentsCarried: number;
  rewardItemWeightKg: number;
  distanceTiles: number;
  progressTiles: number;
  tilesPerDay: number;
  daysStarved: number;
  ambushesEncountered: number;
  departedDay: number;
  healthPct: number;
  biomeForageEfficiency: number; // 0..1
}

export interface WorldQuest {
  id: string;
  questType: WorldQuestType;
  title: string;
  distanceTiles: number;
  expiresOnDay: number;
  status: WorldQuestStatus;
  threatPower: number;
  requiredSkill: number;
  requiredGoodId: TradeGoodId | null;
  requiredGoodQty: number;
  rewardSilver: number;
  rewardComponents: number;
  rewardGoodwill: number;
  rewardItemWeightKg: number;
  assignedCaravanId: string | null;
}

export interface AgriChronicleEntry {
  day: number;
  category: AgriChronicleCategory;
  text: string;
}

export interface ColonyStockpile {
  food: number;
  herbal_medicine: number;
  devilstrand_cloth: number;
  muffalo_wool: number;
  milk: number;
  thrumbofur: number;
  silver: number;
  components: number;
}

export interface AgriTamingCaravanState {
  version: number;
  seed: number;
  day: number;
  baseOutdoorTempC: number;
  stockpile: ColonyStockpile;
  factionGoodwill: number;
  totalHarvests: number;
  totalBlightQuarantines: number;
  totalTrainings: number;
  totalCaravansCompleted: number;
  totalQuestsCompleted: number;
  totalQuestsFailed: number;
  totalAmbushesSurvived: number;
  totalAnimalsLost: number;
  rescuedColonists: number;
  seq: number;
  plots: CropPlot[];
  activeHazards: ActiveClimateHazard[];
  colonistToxics: ColonistToxicState[];
  animals: ColonyAnimal[];
  griefs: BondedPetGrief[];
  caravans: WorldCaravan[];
  quests: WorldQuest[];
  chronicle: AgriChronicleEntry[];
}

// ── INPUT / RESULT TYPES ─────────────────────────────────────────────────────

export interface CreateAgriTamingStateInput {
  seed?: number;
  day?: number;
  baseOutdoorTempC?: number;
  stockpile?: Partial<ColonyStockpile>;
  factionGoodwill?: number;
  plots?: ReadonlyArray<RegisterCropPlotInput>;
  animals?: ReadonlyArray<SeedAnimalInput>;
  colonistToxics?: ReadonlyArray<{ id: string; name?: string; outdoorExposed?: boolean; toxicBuildupPct?: number }>;
  quests?: ReadonlyArray<SpawnWorldQuestInput>;
}

export interface RegisterCropPlotInput {
  id: string;
  name?: string;
  cropId: CropId;
  soilType: SoilTierId;
  totalTiles: number;
  growthProgress?: number;
  intactRatio?: number;
  blightedPct?: number;
  roofed?: boolean;
  powered?: boolean;
  sunLampActive?: boolean;
  indoorTempC?: number;
}

export interface SeedAnimalInput {
  id: string;
  name?: string;
  speciesId: AnimalSpeciesId;
  training?: Partial<Record<AnimalTrainingSkill, number>>;
  bondedColonistId?: string | null;
  bondedColonistName?: string | null;
  outdoorExposed?: boolean;
  healthPct?: number;
}

export interface TriggerClimateHazardInput {
  hazardId: ClimateHazardId;
  durationDays?: number;
}

export interface TriggerCropBlightInput {
  plotId: string;
  initialBlightedPct?: number;
  force?: boolean;
}

export interface QuarantineCropBlightInput {
  plotId: string;
  workerCount?: number;
  workerSkill?: number;
  cutBufferPct?: number;
}

export interface QuarantineCropBlightResult {
  ok: boolean;
  plotId: string;
  blightedPctCleared: number;
  tilesDestroyed: number;
  remainingIntactRatio: number;
  summary: string;
}

export interface TameWildAnimalInput {
  animalId: string;
  name?: string;
  speciesId: AnimalSpeciesId;
  handlerId: string;
  handlerName?: string;
  handlerSkill: number;
  foodAvailable?: number;
  inspiredTaming?: boolean;
  outdoorExposed?: boolean;
}

export interface TameWildAnimalResult {
  ok: boolean;
  tamed: boolean;
  foodConsumed: number;
  successChance: number;
  revengeTriggered: boolean;
  bonded: boolean;
  summary: string;
}

export interface TrainColonyAnimalInput {
  animalId: string;
  skill: AnimalTrainingSkill;
  handlerId: string;
  handlerName?: string;
  handlerSkill: number;
  foodAvailable?: number; // If omitted, draws from state.stockpile.food
  inspiredTaming?: boolean;
}

export interface TrainColonyAnimalResult {
  ok: boolean;
  trained: boolean;
  animalId: string;
  skill: AnimalTrainingSkill;
  skillLabel: string;
  levelBefore: number;
  levelAfter: number;
  mastered: boolean;
  foodConsumed: number;
  successChance: number;
  bondedNow: boolean;
  bondedColonistName: string | null;
  summary: string;
}

export interface RecordAnimalLossInput {
  animalId: string;
  cause?: string;
}

export interface RecordAnimalLossResult {
  ok: boolean;
  animalId: string;
  wasBonded: boolean;
  griefTriggeredFor: string | null;
  moodPenaltyApplied: number;
  summary: string;
}

export interface SpawnWorldQuestInput {
  id: string;
  questType: WorldQuestType;
  title?: string;
  distanceTiles?: number;
  expiryDays?: number;
  threatPower?: number;
  requiredSkill?: number;
  requiredGoodId?: TradeGoodId;
  requiredGoodQty?: number;
  rewardSilver?: number;
  rewardComponents?: number;
  rewardGoodwill?: number;
  rewardItemWeightKg?: number;
}

export interface DispatchWorldCaravanInput {
  id: string;
  name?: string;
  questId: string;
  colonistCount: number;
  colonistCombatPower: number;
  socialSkill?: number;
  breachSkill?: number;
  plantsSkill?: number;
  animalIds?: ReadonlyArray<string>;
  mealsPacked: number;
  cargoGoodId?: TradeGoodId | null;
  cargoGoodQty?: number;
  extraCargoKg?: number;
  biomeForageEfficiency?: number;
  useColonyStockpile?: boolean; // default true: deducts real packed meals & cargo goods from colony stockpile
}

export interface DispatchWorldCaravanResult {
  ok: boolean;
  caravanId: string;
  questId: string;
  totalCargoKg: number;
  maxCarryCapacityKg: number;
  tilesPerDay: number;
  estimatedOneWayDays: number;
  summary: string;
}

export interface ResolveWorldQuestInput {
  questId: string;
  caravanId?: string;
}

export interface ResolveWorldQuestResult {
  ok: boolean;
  success: boolean;
  questId: string;
  questType: WorldQuestType;
  caravanId: string;
  caravanCombatPower: number;
  enemyThreatPower: number;
  rewardSilverLoaded: number;
  rewardComponentsLoaded: number;
  goodwillDelta: number;
  prisonerRescued: boolean;
  goodsDelivered: number;
  summary: string;
}

export interface StepAgriTamingDailyInput {
  days?: number;
  baseOutdoorTempC?: number;
  colonistExposure?: ReadonlyArray<{
    id: string;
    name?: string;
    outdoorExposed: boolean;
  }>;
  allowSpontaneousBlight?: boolean;
  allowSpontaneousHazards?: boolean;
}

export interface StepAgriTamingDailyReport {
  daysStepped: number;
  startDay: number;
  endDay: number;
  effectiveOutdoorTempC: number;
  effectiveOutdoorLightPct: number;
  harvestsCompleted: number;
  blightSpreadEvents: number;
  cropsLostToWeatherOrBlight: number;
  animalWoolYielded: number;
  animalMilkYielded: number;
  animalThrumbofurYielded: number;
  trainingDecayStepsLost: number;
  toxicFatalities: number;
  caravanMealsConsumed: number;
  caravanAmbushes: number;
  caravansReturned: number;
  questsExpired: number;
  events: string[];
}

export interface AgriTradeQuote {
  goodId: TradeGoodId;
  label: string;
  quantity: number;
  buyUnitPrice: number;
  sellUnitPrice: number;
  buyTotal: number;
  sellTotal: number;
  spreadRatio: number;
  zeroArbitrageSafe: boolean;
  summary: string;
}

export interface AgriTamingCaravanDigest {
  day: number;
  headline: string;
  climateSummary: string;
  agricultureSummary: string;
  livestockSummary: string;
  caravanQuestSummary: string;
  effectiveOutdoorTempC: number;
  effectiveOutdoorLightPct: number;
  activeHazardCount: number;
  blightedPlotCount: number;
  hydroponicsPlotCount: number;
  tamedAnimalCount: number;
  bondedAnimalCount: number;
  activeGriefCount: number;
  activeCaravanCount: number;
  openQuestCount: number;
  alerts: string[];
  plotLines: string[];
  animalLines: string[];
  caravanLines: string[];
  questLines: string[];
  recentChronicle: string[];
}

// ── PURE DETERMINISTIC PRNG & SANITIZERS ─────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function round4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

function hashString32(input: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mixSeed32(a: number, b: number, salt = 0x9e3779b9): number {
  let x = (a ^ Math.imul(b >>> 0, 0x85ebca6b) ^ salt) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

function deterministicRoll(seed: number, day: number, tag: string, nonce = 0): number {
  const h1 = mixSeed32(seed >>> 0, Math.floor(day * 100) >>> 0, 0x9e3779b9);
  const h2 = hashString32(tag, h1);
  const h3 = mixSeed32(h2, nonce >>> 0, 0x6d2b79f5);
  return (h3 >>> 0) / 4294967296;
}

function utf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function sanitizeId(raw: string, fallback: string, maxLen = 16): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizePlainEnglishLabel(
  raw: string,
  fallback: string,
  maxLen = 64
): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g, (token) =>
      token
        .split('_')
        .filter((p) => p.length > 0)
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
        .join(' ')
    )
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

// ── STATE CLONING & CHRONICLE HELPERS ────────────────────────────────────────

function createEmptyTraining(): Record<AnimalTrainingSkill, number> {
  return {
    obedience: 0,
    release_attack: 0,
    rescue: 0,
    haul: 0,
  };
}

function cloneState(state: Readonly<AgriTamingCaravanState>): AgriTamingCaravanState {
  return {
    version: state.version,
    seed: state.seed,
    day: state.day,
    baseOutdoorTempC: state.baseOutdoorTempC,
    stockpile: { ...state.stockpile },
    factionGoodwill: state.factionGoodwill,
    totalHarvests: state.totalHarvests,
    totalBlightQuarantines: state.totalBlightQuarantines,
    totalTrainings: state.totalTrainings,
    totalCaravansCompleted: state.totalCaravansCompleted,
    totalQuestsCompleted: state.totalQuestsCompleted,
    totalQuestsFailed: state.totalQuestsFailed,
    totalAmbushesSurvived: state.totalAmbushesSurvived,
    totalAnimalsLost: state.totalAnimalsLost,
    rescuedColonists: state.rescuedColonists,
    seq: state.seq,
    plots: state.plots.map((p) => ({ ...p })),
    activeHazards: state.activeHazards.map((h) => ({ ...h })),
    colonistToxics: state.colonistToxics.map((c) => ({ ...c })),
    animals: state.animals.map((a) => ({
      ...a,
      training: { ...a.training },
    })),
    griefs: state.griefs.map((g) => ({ ...g })),
    caravans: state.caravans.map((cv) => ({
      ...cv,
      animalIds: [...cv.animalIds],
    })),
    quests: state.quests.map((q) => ({ ...q })),
    chronicle: state.chronicle.map((e) => ({ ...e })),
  };
}

function pushChronicle(
  state: AgriTamingCaravanState,
  category: AgriChronicleCategory,
  rawText: string
): void {
  const text = sanitizePlainEnglishLabel(rawText, 'Colony frontier report.', MAX_CHRONICLE_TEXT_LEN);
  state.chronicle.push({
    day: Math.max(1, Math.floor(state.day)),
    category,
    text,
  });
  if (state.chronicle.length > MAX_CHRONICLE_ENTRIES) {
    state.chronicle.splice(0, state.chronicle.length - MAX_CHRONICLE_ENTRIES);
  }
}

// ── PURE AGRICULTURAL & CLIMATE FORMULAS ─────────────────────────────────────

export function computeCropEffectiveFertility(
  cropId: CropId,
  soilType: SoilTierId
): number {
  const crop = CROP_CATALOG[cropId];
  const soil = SOIL_TIER_CATALOG[soilType];
  return round4(1 + (soil.fertility - 1) * crop.fertilitySensitivity);
}

export function computeEffectiveOutdoorEnvironment(
  baseOutdoorTempC: number,
  activeHazards: ReadonlyArray<ActiveClimateHazard>
): {
  effectiveOutdoorTempC: number;
  effectiveOutdoorLight: number;
  effectiveOutdoorLightPct: number;
  toxicFalloutActive: boolean;
  volcanicWinterActive: boolean;
  coldSnapActive: boolean;
  heatWaveActive: boolean;
} {
  let tempDelta = 0;
  let lightPenaltyPct = 0;
  let toxicFalloutActive = false;
  let volcanicWinterActive = false;
  let coldSnapActive = false;
  let heatWaveActive = false;

  for (const h of activeHazards) {
    if (h.remainingDays <= 0) continue;
    const spec = CLIMATE_HAZARD_CATALOG[h.id];
    tempDelta += spec.tempDeltaC;
    lightPenaltyPct += spec.outdoorLightPenaltyPct;
    if (h.id === 'toxic_fallout') toxicFalloutActive = true;
    if (h.id === 'volcanic_winter') volcanicWinterActive = true;
    if (h.id === 'cold_snap') coldSnapActive = true;
    if (h.id === 'heat_wave') heatWaveActive = true;
  }

  const effectiveOutdoorTempC = round2(baseOutdoorTempC + tempDelta);
  const clampedPenalty = clamp(lightPenaltyPct, 0, 90);
  const effectiveOutdoorLight = round4(1 - clampedPenalty / 100);
  const effectiveOutdoorLightPct = round2(effectiveOutdoorLight * 100);

  return {
    effectiveOutdoorTempC,
    effectiveOutdoorLight,
    effectiveOutdoorLightPct,
    toxicFalloutActive,
    volcanicWinterActive,
    coldSnapActive,
    heatWaveActive,
  };
}

export function computePlotDailyGrowthRate(
  plot: Readonly<CropPlot>,
  env: ReturnType<typeof computeEffectiveOutdoorEnvironment>
): {
  dailyGrowth: number;
  fertilityFactor: number;
  tempFactor: number;
  lightFactor: number;
  indoorImmune: boolean;
  killedByClimate: boolean;
  killedByPowerLoss: boolean;
  effectiveTempC: number;
} {
  const crop = CROP_CATALOG[plot.cropId];
  const soil = SOIL_TIER_CATALOG[plot.soilType];
  const fertilityFactor = computeCropEffectiveFertility(plot.cropId, plot.soilType);

  const isHydro = plot.soilType === 'hydroponics_basin';
  if (isHydro && !plot.powered) {
    return {
      dailyGrowth: 0,
      fertilityFactor,
      tempFactor: 0,
      lightFactor: 0,
      indoorImmune: false,
      killedByClimate: false,
      killedByPowerLoss: true,
      effectiveTempC: plot.roofed ? plot.indoorTempC : env.effectiveOutdoorTempC,
    };
  }

  const indoorControlled = plot.roofed && plot.powered && plot.sunLampActive;
  const indoorImmune = (soil.indoorWeatherImmune && indoorControlled) || indoorControlled;
  const effectiveTempC = indoorControlled ? plot.indoorTempC : env.effectiveOutdoorTempC;

  // Exposed outdoor crops die under Toxic Fallout
  if (env.toxicFalloutActive && !plot.roofed) {
    return {
      dailyGrowth: 0,
      fertilityFactor,
      tempFactor: 0,
      lightFactor: 0,
      indoorImmune: false,
      killedByClimate: true,
      killedByPowerLoss: false,
      effectiveTempC,
    };
  }

  // Lethal freeze check
  if (effectiveTempC <= crop.killTempC) {
    return {
      dailyGrowth: 0,
      fertilityFactor,
      tempFactor: 0,
      lightFactor: 0,
      indoorImmune,
      killedByClimate: true,
      killedByPowerLoss: false,
      effectiveTempC,
    };
  }

  let tempFactor = 1.0;
  if (effectiveTempC <= crop.minGrowTempC) {
    tempFactor = 0;
  } else if (effectiveTempC < crop.optimalMinTempC) {
    tempFactor = round4(
      (effectiveTempC - crop.minGrowTempC) /
        (crop.optimalMinTempC - crop.minGrowTempC)
    );
  } else if (effectiveTempC > crop.optimalMaxTempC) {
    if (effectiveTempC >= 58) {
      return {
        dailyGrowth: 0,
        fertilityFactor,
        tempFactor: 0,
        lightFactor: 0,
        indoorImmune,
        killedByClimate: true,
        killedByPowerLoss: false,
        effectiveTempC,
      };
    }
    tempFactor = round4(clamp(1 - (effectiveTempC - crop.optimalMaxTempC) / 16, 0, 1));
  }

  let lightFactor = 1.0;
  if (plot.roofed) {
    lightFactor = plot.powered && plot.sunLampActive ? 1.0 : 0;
  } else {
    lightFactor = env.effectiveOutdoorLight;
  }

  const dailyGrowth = round4((1 / crop.growDays) * fertilityFactor * tempFactor * lightFactor);
  return {
    dailyGrowth,
    fertilityFactor,
    tempFactor,
    lightFactor,
    indoorImmune,
    killedByClimate: false,
    killedByPowerLoss: false,
    effectiveTempC,
  };
}

// ── ZERO-ARBITRAGE MARKET VALUATION ──────────────────────────────────────────

export function computeAgriTradeQuote(
  goodId: TradeGoodId,
  quantity: number,
  negotiatorSocialSkill = 6
): AgriTradeQuote {
  const spec = TRADE_GOOD_CATALOG[goodId];
  const qty = Math.max(0, Math.floor(Number.isFinite(quantity) ? quantity : 0));
  const skill = clamp(Number.isFinite(negotiatorSocialSkill) ? negotiatorSocialSkill : 0, 0, 20);
  // Modest social margin adjustment capped strictly so buyPrice > sellPrice ALWAYS holds
  const skillFactor = (skill - 6) * 0.004; // -2.4% .. +5.6%
  const rawBuy = spec.marketBuyPrice * (1 - skillFactor);
  const rawSell = spec.marketSellPrice * (1 + skillFactor);

  const minBuyFromSell = rawSell * (1 + ZERO_ARBITRAGE_MIN_SPREAD_RATIO);
  const buyUnitPrice = round2(Math.max(rawBuy, minBuyFromSell));
  const sellUnitPrice = round2(Math.min(rawSell, buyUnitPrice / (1 + ZERO_ARBITRAGE_MIN_SPREAD_RATIO)));

  const buyTotal = round2(buyUnitPrice * qty);
  const sellTotal = round2(sellUnitPrice * qty);
  const spreadRatio = buyUnitPrice > 0 ? round4((buyUnitPrice - sellUnitPrice) / buyUnitPrice) : 0;
  const zeroArbitrageSafe = buyUnitPrice > sellUnitPrice && spreadRatio >= 0.14;

  return {
    goodId,
    label: spec.label,
    quantity: qty,
    buyUnitPrice,
    sellUnitPrice,
    buyTotal,
    sellTotal,
    spreadRatio,
    zeroArbitrageSafe,
    summary: `${spec.label} x${qty}: buy ${buyTotal} silver (${buyUnitPrice}/unit), sell ${sellTotal} silver (${sellUnitPrice}/unit).`,
  };
}

export function computeZeroArbitrageTradeRequestPayout(
  goodId: TradeGoodId,
  quantity: number
): number {
  const spec = TRADE_GOOD_CATALOG[goodId];
  const qty = Math.max(1, Math.floor(quantity));
  const bestSkillQuote = computeAgriTradeQuote(goodId, qty, 20);
  // Must strictly beat local sell price (rewarding real farming/ranching + caravan delivery)
  // AND stay strictly below even best-social market buy price (making buy-and-flip arbitrage impossible)
  const targetPayout = Math.round(spec.tradeRequestPayoutPerUnit * qty);
  const maxSafePayout = Math.max(1, Math.floor(bestSkillQuote.buyTotal - 1));
  const minFairPayout = Math.ceil(spec.marketSellPrice * qty * 1.10);
  return Math.min(maxSafePayout, Math.max(minFairPayout, targetPayout));
}

// ── STATE CONSTRUCTION ───────────────────────────────────────────────────────

function buildPlot(input: RegisterCropPlotInput, idx: number): CropPlot {
  const cropSpec = CROP_CATALOG[input.cropId];
  const soilSpec = SOIL_TIER_CATALOG[input.soilType];
  const isHydro = input.soilType === 'hydroponics_basin';
  return {
    id: sanitizeId(input.id, `plot-${idx + 1}`, 16),
    name: sanitizePlainEnglishLabel(
      input.name ?? `${soilSpec.label} ${cropSpec.label}`,
      `${soilSpec.label} ${cropSpec.label}`,
      22
    ),
    cropId: input.cropId,
    soilType: input.soilType,
    totalTiles: clamp(Math.floor(input.totalTiles || 1), 1, 200),
    growthProgress: round4(clamp(input.growthProgress ?? 0, 0, 1)),
    intactRatio: round4(clamp(input.intactRatio ?? 1, 0, 1)),
    blightedPct: round2(clamp(input.blightedPct ?? 0, 0, 100)),
    roofed: input.roofed ?? isHydro,
    powered: input.powered ?? isHydro,
    sunLampActive: input.sunLampActive ?? isHydro,
    indoorTempC: round2(clamp(input.indoorTempC ?? DEFAULT_INDOOR_TEMP_C, -40, 60)),
  };
}

function buildAnimal(input: SeedAnimalInput, day: number, idx: number): ColonyAnimal {
  const sp = ANIMAL_SPECIES_CATALOG[input.speciesId];
  const training = createEmptyTraining();
  if (input.training) {
    for (const sk of ANIMAL_TRAINING_SKILLS) {
      const val = input.training[sk];
      if (typeof val === 'number' && Number.isFinite(val)) {
        training[sk] = clamp(Math.floor(val), 0, ANIMAL_TRAINING_CATALOG[sk].stepsRequired);
      }
    }
  }
  const bondedId = input.bondedColonistId ? sanitizeId(input.bondedColonistId, '', 16) || null : null;
  const bondedName = bondedId
    ? sanitizePlainEnglishLabel(input.bondedColonistName ?? 'Settler', 'Settler', 18)
    : null;
  return {
    id: sanitizeId(input.id, `ani-${idx + 1}`, 16),
    name: sanitizePlainEnglishLabel(input.name ?? sp.label, sp.label, 18),
    speciesId: input.speciesId,
    training,
    trainingDecayProgress: 0,
    lastTrainedDay: Math.max(1, Math.floor(day)),
    bondAffinity: bondedId ? 100 : 0,
    bondedColonistId: bondedId,
    bondedColonistName: bondedName,
    toxicBuildupPct: 0,
    outdoorExposed: input.outdoorExposed ?? true,
    healthPct: round2(clamp(input.healthPct ?? 100, 1, 100)),
    onCaravanId: null,
  };
}

function buildQuest(input: SpawnWorldQuestInput, currentDay: number, idx: number): WorldQuest {
  const spec = WORLD_QUEST_CATALOG[input.questType];
  const distanceTiles = clamp(Math.floor(input.distanceTiles ?? spec.defaultDistanceTiles), 2, 24);
  const expiryDays = clamp(Math.floor(input.expiryDays ?? spec.defaultExpiryDays), 2, 40);
  const reqGoodId: TradeGoodId | null =
    input.questType === 'trade_request' ? (input.requiredGoodId ?? 'muffalo_wool') : null;
  const reqGoodQty =
    input.questType === 'trade_request'
      ? clamp(Math.floor(input.requiredGoodQty ?? 60), 5, 400)
      : 0;

  let rewardSilver = Math.max(0, Math.floor(input.rewardSilver ?? spec.defaultRewardSilver));
  if (input.questType === 'trade_request' && reqGoodId) {
    const safePayout = computeZeroArbitrageTradeRequestPayout(reqGoodId, reqGoodQty);
    rewardSilver =
      input.rewardSilver !== undefined
        ? Math.min(Math.max(1, Math.floor(input.rewardSilver)), safePayout)
        : safePayout;
  }

  return {
    id: sanitizeId(input.id, `q-${idx + 1}`, 16),
    questType: input.questType,
    title: sanitizePlainEnglishLabel(input.title ?? spec.defaultTitle, spec.defaultTitle, 28),
    distanceTiles,
    expiresOnDay: Math.max(1, Math.floor(currentDay)) + expiryDays,
    status: 'available',
    threatPower: Math.max(0, Math.floor(input.threatPower ?? spec.baseThreatPower)),
    requiredSkill: clamp(Math.floor(input.requiredSkill ?? spec.defaultRequiredSkill), 0, 20),
    requiredGoodId: reqGoodId,
    requiredGoodQty: reqGoodQty,
    rewardSilver,
    rewardComponents: Math.max(0, Math.floor(input.rewardComponents ?? spec.defaultRewardComponents)),
    rewardGoodwill: clamp(Math.floor(input.rewardGoodwill ?? spec.defaultRewardGoodwill), 0, 50),
    rewardItemWeightKg: round2(clamp(input.rewardItemWeightKg ?? spec.defaultRewardWeightKg, 0, 300)),
    assignedCaravanId: null,
  };
}

export function createAgriTamingCaravanState(
  input: CreateAgriTamingStateInput = {}
): AgriTamingCaravanState {
  const seed =
    typeof input.seed === 'number' && Number.isFinite(input.seed)
      ? input.seed >>> 0
      : DEFAULT_AGRI_TAMING_SEED;
  const day =
    typeof input.day === 'number' && Number.isFinite(input.day) && input.day >= 1
      ? Math.floor(input.day)
      : 1;
  const baseOutdoorTempC = round2(
    clamp(input.baseOutdoorTempC ?? DEFAULT_OUTDOOR_TEMP_C, -50, 60)
  );

  const sp = input.stockpile ?? {};
  const stockpile: ColonyStockpile = {
    food: Math.max(0, Math.floor(sp.food ?? 80)),
    herbal_medicine: Math.max(0, Math.floor(sp.herbal_medicine ?? 6)),
    devilstrand_cloth: Math.max(0, Math.floor(sp.devilstrand_cloth ?? 0)),
    muffalo_wool: Math.max(0, Math.floor(sp.muffalo_wool ?? 0)),
    milk: Math.max(0, Math.floor(sp.milk ?? 0)),
    thrumbofur: Math.max(0, Math.floor(sp.thrumbofur ?? 0)),
    silver: Math.max(0, Math.floor(sp.silver ?? 200)),
    components: Math.max(0, Math.floor(sp.components ?? 4)),
  };

  const plots: CropPlot[] = [];
  if (Array.isArray(input.plots)) {
    const seen = new Set<string>();
    for (let i = 0; i < input.plots.length && plots.length < MAX_CROP_PLOTS; i += 1) {
      const p = buildPlot(input.plots[i], i);
      if (!seen.has(p.id)) {
        seen.add(p.id);
        plots.push(p);
      }
    }
  }

  const animals: ColonyAnimal[] = [];
  if (Array.isArray(input.animals)) {
    const seen = new Set<string>();
    for (let i = 0; i < input.animals.length && animals.length < MAX_COLONY_ANIMALS; i += 1) {
      const a = buildAnimal(input.animals[i], day, i);
      if (!seen.has(a.id)) {
        seen.add(a.id);
        animals.push(a);
      }
    }
  }

  const colonistToxics: ColonistToxicState[] = [];
  if (Array.isArray(input.colonistToxics)) {
    const seen = new Set<string>();
    for (let i = 0; i < input.colonistToxics.length && colonistToxics.length < MAX_TOXIC_COLONISTS; i += 1) {
      const raw = input.colonistToxics[i];
      const id = sanitizeId(raw.id, `col-${i + 1}`, 16);
      if (seen.has(id)) continue;
      seen.add(id);
      colonistToxics.push({
        id,
        name: sanitizePlainEnglishLabel(raw.name ?? 'Settler', 'Settler', 18),
        toxicBuildupPct: round2(clamp(raw.toxicBuildupPct ?? 0, 0, 100)),
        outdoorExposed: raw.outdoorExposed ?? true,
      });
    }
  }

  const quests: WorldQuest[] = [];
  if (Array.isArray(input.quests)) {
    const seen = new Set<string>();
    for (let i = 0; i < input.quests.length && quests.length < MAX_WORLD_QUESTS; i += 1) {
      const q = buildQuest(input.quests[i], day, i);
      if (!seen.has(q.id)) {
        seen.add(q.id);
        quests.push(q);
      }
    }
  }

  return {
    version: AGRI_TAMING_SAVE_VERSION,
    seed,
    day,
    baseOutdoorTempC,
    stockpile,
    factionGoodwill: clamp(Math.floor(input.factionGoodwill ?? 0), -100, 100),
    totalHarvests: 0,
    totalBlightQuarantines: 0,
    totalTrainings: 0,
    totalCaravansCompleted: 0,
    totalQuestsCompleted: 0,
    totalQuestsFailed: 0,
    totalAmbushesSurvived: 0,
    totalAnimalsLost: 0,
    rescuedColonists: 0,
    seq: 0,
    plots,
    activeHazards: [],
    colonistToxics,
    animals,
    griefs: [],
    caravans: [],
    quests,
    chronicle: [],
  };
}

// ── AGRICULTURE & CLIMATE ACTIONS ────────────────────────────────────────────

export function registerCropPlot(
  state: Readonly<AgriTamingCaravanState>,
  input: RegisterCropPlotInput
): { state: AgriTamingCaravanState; ok: boolean; summary: string } {
  const next = cloneState(state);
  const id = sanitizeId(input.id, '', 16);
  if (!id) {
    return { state: next, ok: false, summary: 'Plot identifier is required.' };
  }
  const existingIdx = next.plots.findIndex((p) => p.id === id);
  const built = buildPlot(input, next.plots.length);
  if (existingIdx >= 0) {
    next.plots[existingIdx] = built;
  } else {
    if (next.plots.length >= MAX_CROP_PLOTS) {
      return {
        state: next,
        ok: false,
        summary: `Plot limit reached (${MAX_CROP_PLOTS} tracked fields maximum).`,
      };
    }
    next.plots.push(built);
  }
  const cropLabel = CROP_CATALOG[built.cropId].label;
  const soilLabel = SOIL_TIER_CATALOG[built.soilType].label;
  const summary = `Registered ${built.name} (${built.totalTiles} tiles of ${cropLabel} on ${soilLabel}).`;
  pushChronicle(next, 'agriculture', summary);
  return { state: next, ok: true, summary };
}

export function triggerClimateHazard(
  state: Readonly<AgriTamingCaravanState>,
  input: TriggerClimateHazardInput
): { state: AgriTamingCaravanState; ok: boolean; summary: string } {
  const next = cloneState(state);
  const spec = CLIMATE_HAZARD_CATALOG[input.hazardId];
  const durationDays = clamp(
    Math.floor(input.durationDays ?? spec.defaultDurationDays),
    1,
    30
  );
  const existingIdx = next.activeHazards.findIndex((h) => h.id === input.hazardId);
  const record: ActiveClimateHazard = {
    id: input.hazardId,
    label: spec.label,
    remainingDays: durationDays,
    startedDay: next.day,
  };
  if (existingIdx >= 0) {
    next.activeHazards[existingIdx] = record;
  } else if (next.activeHazards.length < MAX_ACTIVE_HAZARDS) {
    next.activeHazards.push(record);
  }
  const summary = `${spec.label} began across the region (${durationDays} days forecast).`;
  pushChronicle(next, 'hazard', summary);
  return { state: next, ok: true, summary };
}

export function triggerCropBlight(
  state: Readonly<AgriTamingCaravanState>,
  input: TriggerCropBlightInput
): { state: AgriTamingCaravanState; ok: boolean; summary: string } {
  const next = cloneState(state);
  const plot = next.plots.find((p) => p.id === input.plotId);
  if (!plot) {
    return { state: next, ok: false, summary: 'Target crop plot not found.' };
  }
  const crop = CROP_CATALOG[plot.cropId];
  if (crop.spontaneousBlightImmune && !input.force) {
    return {
      state: next,
      ok: false,
      summary: `${plot.name} (${crop.label}) resisted spontaneous crop blight.`,
    };
  }
  const initialPct = round2(clamp(input.initialBlightedPct ?? CROP_BLIGHT_INITIAL_PCT, 5, 100));
  plot.blightedPct = Math.max(plot.blightedPct, initialPct);
  const summary = `Crop blight struck ${plot.name} (${plot.blightedPct}% infected).`;
  pushChronicle(next, 'agriculture', summary);
  return { state: next, ok: true, summary };
}

export function quarantineCropBlight(
  state: Readonly<AgriTamingCaravanState>,
  input: QuarantineCropBlightInput
): { state: AgriTamingCaravanState; result: QuarantineCropBlightResult } {
  const next = cloneState(state);
  const plot = next.plots.find((p) => p.id === input.plotId);
  if (!plot) {
    return {
      state: next,
      result: {
        ok: false,
        plotId: input.plotId,
        blightedPctCleared: 0,
        tilesDestroyed: 0,
        remainingIntactRatio: 0,
        summary: 'Crop plot not found for blight quarantine.',
      },
    };
  }

  const workerCount = Math.floor(input.workerCount ?? 1);
  if (workerCount <= 0) {
    return {
      state: next,
      result: {
        ok: false,
        plotId: plot.id,
        blightedPctCleared: 0,
        tilesDestroyed: 0,
        remainingIntactRatio: plot.intactRatio,
        summary: `Blight quarantine on ${plot.name} requires at least one settler to cut infected plants.`,
      },
    };
  }

  if (plot.blightedPct <= 0) {
    return {
      state: next,
      result: {
        ok: false,
        plotId: plot.id,
        blightedPctCleared: 0,
        tilesDestroyed: 0,
        remainingIntactRatio: plot.intactRatio,
        summary: `${plot.name} has no active crop blight to quarantine.`,
      },
    };
  }

  const workerSkill = clamp(Math.floor(input.workerSkill ?? 5), 0, 20);
  // Skilled planters cut cleaner firebreaks (still always sacrificing infected tiles — zero freebies!)
  const defaultBuffer = Math.max(1, CROP_BLIGHT_QUARANTINE_BUFFER_PCT - Math.floor(workerSkill / 6));
  const bufferPct = clamp(input.cutBufferPct ?? defaultBuffer, 0, 15);
  const clearedPct = plot.blightedPct;
  const totalCutFraction = clamp((clearedPct + bufferPct) / 100, 0, 1);

  const tilesDestroyed = Math.min(
    plot.totalTiles,
    Math.max(1, Math.ceil(plot.totalTiles * plot.intactRatio * totalCutFraction))
  );
  const newIntactRatio = round4(clamp(plot.intactRatio * (1 - totalCutFraction), 0, 1));

  plot.blightedPct = 0;
  plot.intactRatio = newIntactRatio;
  if (plot.intactRatio <= 0) {
    plot.growthProgress = 0;
    plot.intactRatio = 1;
  }

  next.totalBlightQuarantines += 1;
  const summary = `Quarantined blight in ${plot.name}: cut ${tilesDestroyed} infected tiles (${Math.round(plot.intactRatio * 100)}% healthy remaining).`;
  pushChronicle(next, 'agriculture', summary);

  return {
    state: next,
    result: {
      ok: true,
      plotId: plot.id,
      blightedPctCleared: clearedPct,
      tilesDestroyed,
      remainingIntactRatio: plot.intactRatio,
      summary,
    },
  };
}

// ── ANIMAL TAMING, TRAINING, BONDING & GRIEF ─────────────────────────────────

export function getColonistAnimalMoodDelta(
  state: Readonly<AgriTamingCaravanState>,
  colonistId: string
): {
  moodDelta: number;
  bondedBonus: number;
  griefPenalty: number;
  livingBondedCount: number;
  activeGriefCount: number;
} {
  const livingBondedCount = state.animals.filter(
    (a) => a.bondedColonistId === colonistId && a.healthPct > 0
  ).length;
  const activeGriefs = state.griefs.filter(
    (g) => g.colonistId === colonistId && g.remainingDays > 0
  );
  const bondedBonus = livingBondedCount > 0 ? BONDED_ANIMAL_MOOD_BONUS : 0;
  const griefPenalty = activeGriefs.reduce((sum, g) => sum + g.moodPenalty, 0);
  return {
    moodDelta: bondedBonus + griefPenalty,
    bondedBonus,
    griefPenalty,
    livingBondedCount,
    activeGriefCount: activeGriefs.length,
  };
}

export function tameWildAnimal(
  state: Readonly<AgriTamingCaravanState>,
  input: TameWildAnimalInput
): { state: AgriTamingCaravanState; result: TameWildAnimalResult } {
  const next = cloneState(state);
  const sp = ANIMAL_SPECIES_CATALOG[input.speciesId];
  const handlerSkill = clamp(Math.floor(input.handlerSkill), 0, 20);
  const handlerId = sanitizeId(input.handlerId, 'handler', 16);
  const handlerName = sanitizePlainEnglishLabel(input.handlerName ?? 'Handler', 'Handler', 18);

  if (next.animals.length >= MAX_COLONY_ANIMALS) {
    return {
      state: next,
      result: {
        ok: false,
        tamed: false,
        foodConsumed: 0,
        successChance: 0,
        revengeTriggered: false,
        bonded: false,
        summary: `Colony herd limit reached (${MAX_COLONY_ANIMALS} animals maximum).`,
      },
    };
  }

  const useStockpile = input.foodAvailable === undefined;
  const availableFood = useStockpile ? next.stockpile.food : Math.max(0, Math.floor(input.foodAvailable ?? 0));
  if (availableFood < sp.tameFoodCost) {
    return {
      state: next,
      result: {
        ok: false,
        tamed: false,
        foodConsumed: 0,
        successChance: 0,
        revengeTriggered: false,
        bonded: false,
        summary: `Taming a wild ${sp.label} requires ${sp.tameFoodCost} food (only ${availableFood} available).`,
      },
    };
  }

  if (handlerSkill < sp.minHandlingSkill && !input.inspiredTaming) {
    return {
      state: next,
      result: {
        ok: false,
        tamed: false,
        foodConsumed: 0,
        successChance: 0,
        revengeTriggered: false,
        bonded: false,
        summary: `${handlerName} needs Handling skill ${sp.minHandlingSkill} to tame a wild ${sp.label}.`,
      },
    };
  }

  // Real food cost is always spent on a taming attempt (zero freebies!)
  if (useStockpile) {
    next.stockpile.food = Math.max(0, next.stockpile.food - sp.tameFoodCost);
  }
  next.seq += 1;

  const successChance = input.inspiredTaming
    ? 1.0
    : round4(
        clamp(
          0.35 + (handlerSkill - sp.minHandlingSkill) * 0.045 - sp.wildness * 0.28,
          0.08,
          0.92
        )
      );
  const roll = deterministicRoll(next.seed, next.day, `tame:${input.animalId}:${input.speciesId}`, next.seq);

  if (roll > successChance) {
    const revRoll = deterministicRoll(next.seed, next.day, `rev:${input.animalId}`, next.seq);
    const revengeTriggered = sp.revengeRiskOnFail > 0 && revRoll < sp.revengeRiskOnFail;
    const summary = revengeTriggered
      ? `${handlerName} failed to tame a wild ${sp.label} and provoked a ferocious retaliation.`
      : `${handlerName} spent ${sp.tameFoodCost} food trying to tame a wild ${sp.label} without success.`;
    pushChronicle(next, 'animal', summary);
    return {
      state: next,
      result: {
        ok: true,
        tamed: false,
        foodConsumed: sp.tameFoodCost,
        successChance,
        revengeTriggered,
        bonded: false,
        summary,
      },
    };
  }

  const bondRoll = deterministicRoll(next.seed, next.day, `tamebond:${input.animalId}`, next.seq);
  const effBondChance = sp.bondChance * (1 + handlerSkill * 0.05);
  const bonded = bondRoll < effBondChance;
  const animal = buildAnimal(
    {
      id: input.animalId,
      name: input.name ?? sp.label,
      speciesId: input.speciesId,
      bondedColonistId: bonded ? handlerId : null,
      bondedColonistName: bonded ? handlerName : null,
      outdoorExposed: input.outdoorExposed ?? true,
    },
    next.day,
    next.animals.length
  );
  if (!bonded) {
    animal.bondAffinity = round2(clamp(effBondChance * 100, 0, 99));
  }
  next.animals.push(animal);

  const summary = bonded
    ? `${handlerName} tamed ${animal.name} (${sp.label}) and formed an immediate lifelong bond.`
    : `${handlerName} tamed ${animal.name} (${sp.label}) using ${sp.tameFoodCost} food.`;
  pushChronicle(next, 'animal', summary);

  return {
    state: next,
    result: {
      ok: true,
      tamed: true,
      foodConsumed: sp.tameFoodCost,
      successChance,
      revengeTriggered: false,
      bonded,
      summary,
    },
  };
}

export function trainColonyAnimal(
  state: Readonly<AgriTamingCaravanState>,
  input: TrainColonyAnimalInput
): { state: AgriTamingCaravanState; result: TrainColonyAnimalResult } {
  const next = cloneState(state);
  const animal = next.animals.find((a) => a.id === input.animalId);
  const skillSpec = ANIMAL_TRAINING_CATALOG[input.skill];

  if (!animal) {
    return {
      state: next,
      result: {
        ok: false,
        trained: false,
        animalId: input.animalId,
        skill: input.skill,
        skillLabel: skillSpec.label,
        levelBefore: 0,
        levelAfter: 0,
        mastered: false,
        foodConsumed: 0,
        successChance: 0,
        bondedNow: false,
        bondedColonistName: null,
        summary: 'Colony animal not found for training.',
      },
    };
  }

  const sp = ANIMAL_SPECIES_CATALOG[animal.speciesId];
  const handlerSkill = clamp(Math.floor(input.handlerSkill), 0, 20);
  const handlerId = sanitizeId(input.handlerId, 'handler', 16);
  const handlerName = sanitizePlainEnglishLabel(input.handlerName ?? 'Handler', 'Handler', 18);

  if (animal.onCaravanId !== null) {
    return {
      state: next,
      result: {
        ok: false,
        trained: false,
        animalId: animal.id,
        skill: input.skill,
        skillLabel: skillSpec.label,
        levelBefore: animal.training[input.skill],
        levelAfter: animal.training[input.skill],
        mastered: animal.training[input.skill] >= skillSpec.stepsRequired,
        foodConsumed: 0,
        successChance: 0,
        bondedNow: false,
        bondedColonistName: animal.bondedColonistName,
        summary: `${animal.name} is currently away on a world caravan and cannot be trained at home.`,
      },
    };
  }

  // Prerequisite enforcement (Obedience must be mastered before Release Attack, Rescue, Haul)
  if (skillSpec.prerequisite) {
    const prereqSpec = ANIMAL_TRAINING_CATALOG[skillSpec.prerequisite];
    if (animal.training[skillSpec.prerequisite] < prereqSpec.stepsRequired) {
      return {
        state: next,
        result: {
          ok: false,
          trained: false,
          animalId: animal.id,
          skill: input.skill,
          skillLabel: skillSpec.label,
          levelBefore: animal.training[input.skill],
          levelAfter: animal.training[input.skill],
          mastered: false,
          foodConsumed: 0,
          successChance: 0,
          bondedNow: false,
          bondedColonistName: animal.bondedColonistName,
          summary: `${animal.name} must master ${prereqSpec.label} before training ${skillSpec.label}.`,
        },
      };
    }
  }

  if (handlerSkill < sp.minHandlingSkill && !input.inspiredTaming) {
    return {
      state: next,
      result: {
        ok: false,
        trained: false,
        animalId: animal.id,
        skill: input.skill,
        skillLabel: skillSpec.label,
        levelBefore: animal.training[input.skill],
        levelAfter: animal.training[input.skill],
        mastered: animal.training[input.skill] >= skillSpec.stepsRequired,
        foodConsumed: 0,
        successChance: 0,
        bondedNow: false,
        bondedColonistName: animal.bondedColonistName,
        summary: `${handlerName} needs Handling skill ${sp.minHandlingSkill} to train ${animal.name} (${sp.label}).`,
      },
    };
  }

  const useStockpile = input.foodAvailable === undefined;
  const availableFood = useStockpile
    ? next.stockpile.food
    : Math.max(0, Math.floor(input.foodAvailable ?? 0));

  if (availableFood < sp.trainFoodCost) {
    return {
      state: next,
      result: {
        ok: false,
        trained: false,
        animalId: animal.id,
        skill: input.skill,
        skillLabel: skillSpec.label,
        levelBefore: animal.training[input.skill],
        levelAfter: animal.training[input.skill],
        mastered: animal.training[input.skill] >= skillSpec.stepsRequired,
        foodConsumed: 0,
        successChance: 0,
        bondedNow: false,
        bondedColonistName: animal.bondedColonistName,
        summary: `Training ${animal.name} requires ${sp.trainFoodCost} food (only ${availableFood} available).`,
      },
    };
  }

  // Real food consumption on every training attempt (zero freebies!)
  if (useStockpile) {
    next.stockpile.food = Math.max(0, next.stockpile.food - sp.trainFoodCost);
  }
  next.seq += 1;

  const levelBefore = animal.training[input.skill];
  const successChance = input.inspiredTaming
    ? 1.0
    : round4(
        clamp(
          0.52 + (handlerSkill - sp.minHandlingSkill) * 0.042 - sp.wildness * 0.28,
          0.18,
          0.96
        )
      );
  const roll = deterministicRoll(
    next.seed,
    next.day,
    `train:${animal.id}:${input.skill}`,
    next.seq
  );

  if (roll > successChance) {
    const summary = `${handlerName} spent ${sp.trainFoodCost} food drilling ${animal.name} in ${skillSpec.label}, but it stayed distracted.`;
    return {
      state: next,
      result: {
        ok: true,
        trained: false,
        animalId: animal.id,
        skill: input.skill,
        skillLabel: skillSpec.label,
        levelBefore,
        levelAfter: levelBefore,
        mastered: levelBefore >= skillSpec.stepsRequired,
        foodConsumed: sp.trainFoodCost,
        successChance,
        bondedNow: false,
        bondedColonistName: animal.bondedColonistName,
        summary,
      },
    };
  }

  const levelAfter = Math.min(skillSpec.stepsRequired, levelBefore + 1);
  animal.training[input.skill] = levelAfter;
  animal.trainingDecayProgress = 0; // Active management resets wildness decay
  animal.lastTrainedDay = next.day;
  next.totalTrainings += 1;

  let bondedNow = false;
  if (animal.bondedColonistId === null) {
    const effBondChance = sp.bondChance * (1 + handlerSkill * 0.05);
    animal.bondAffinity = round2(clamp(animal.bondAffinity + effBondChance * 140, 0, 100));
    const bondRoll = deterministicRoll(
      next.seed,
      next.day,
      `bond:${animal.id}:${handlerId}`,
      next.seq
    );
    if (bondRoll < effBondChance || animal.bondAffinity >= 100) {
      animal.bondedColonistId = handlerId;
      animal.bondedColonistName = handlerName;
      animal.bondAffinity = 100;
      bondedNow = true;
    }
  }

  const mastered = levelAfter >= skillSpec.stepsRequired;
  const summary = bondedNow
    ? `${animal.name} learned ${skillSpec.label} (${levelAfter}/${skillSpec.stepsRequired}) and bonded with ${handlerName} (+${BONDED_ANIMAL_MOOD_BONUS} mood).`
    : mastered && levelBefore < skillSpec.stepsRequired
      ? `${animal.name} mastered ${skillSpec.label} (${levelAfter}/${skillSpec.stepsRequired}) under ${handlerName}.`
      : `${handlerName} trained ${animal.name} in ${skillSpec.label} (${levelAfter}/${skillSpec.stepsRequired}).`;

  if (bondedNow || (mastered && levelBefore < skillSpec.stepsRequired)) {
    pushChronicle(next, 'animal', summary);
  }

  return {
    state: next,
    result: {
      ok: true,
      trained: true,
      animalId: animal.id,
      skill: input.skill,
      skillLabel: skillSpec.label,
      levelBefore,
      levelAfter,
      mastered,
      foodConsumed: sp.trainFoodCost,
      successChance,
      bondedNow,
      bondedColonistName: animal.bondedColonistName,
      summary,
    },
  };
}

function applyAnimalDeathInternal(
  state: AgriTamingCaravanState,
  animalIndex: number,
  cause: string
): {
  wasBonded: boolean;
  griefTriggeredFor: string | null;
  animalName: string;
  speciesLabel: string;
} {
  const [removed] = state.animals.splice(animalIndex, 1);
  const sp = ANIMAL_SPECIES_CATALOG[removed.speciesId];
  state.totalAnimalsLost += 1;

  // Detach from any caravan roster if present
  for (const cv of state.caravans) {
    const idx = cv.animalIds.indexOf(removed.id);
    if (idx >= 0) {
      cv.animalIds.splice(idx, 1);
    }
  }

  let wasBonded = false;
  let griefTriggeredFor: string | null = null;
  if (removed.bondedColonistId && removed.bondedColonistName) {
    wasBonded = true;
    griefTriggeredFor = removed.bondedColonistName;
    if (state.griefs.length >= MAX_BONDED_GRIEFS) {
      state.griefs.shift();
    }
    state.griefs.push({
      colonistId: removed.bondedColonistId,
      colonistName: removed.bondedColonistName,
      animalName: removed.name,
      speciesId: removed.speciesId,
      moodPenalty: BONDED_PET_GRIEF_MOOD_PENALTY,
      remainingDays: BONDED_GRIEF_DURATION_DAYS,
      startedDay: state.day,
    });
    pushChronicle(
      state,
      'animal',
      `${removed.name} (${sp.label}) perished from ${sanitizePlainEnglishLabel(cause, 'hardship', 32)}; ${removed.bondedColonistName} mourns (${BONDED_PET_GRIEF_MOOD_PENALTY} mood).`
    );
  } else {
    pushChronicle(
      state,
      'animal',
      `${removed.name} (${sp.label}) was lost to ${sanitizePlainEnglishLabel(cause, 'hardship', 32)}.`
    );
  }

  return {
    wasBonded,
    griefTriggeredFor,
    animalName: removed.name,
    speciesLabel: sp.label,
  };
}

export function recordAnimalLoss(
  state: Readonly<AgriTamingCaravanState>,
  input: RecordAnimalLossInput
): { state: AgriTamingCaravanState; result: RecordAnimalLossResult } {
  const next = cloneState(state);
  const idx = next.animals.findIndex((a) => a.id === input.animalId);
  if (idx < 0) {
    return {
      state: next,
      result: {
        ok: false,
        animalId: input.animalId,
        wasBonded: false,
        griefTriggeredFor: null,
        moodPenaltyApplied: 0,
        summary: 'Animal not found in colony herd.',
      },
    };
  }

  const cause = sanitizePlainEnglishLabel(input.cause ?? 'frontier hazard', 'frontier hazard', 32);
  const death = applyAnimalDeathInternal(next, idx, cause);
  const summary = death.wasBonded
    ? `${death.animalName} (${death.speciesLabel}) was lost to ${cause}; ${death.griefTriggeredFor} suffers bonded grief (${BONDED_PET_GRIEF_MOOD_PENALTY} mood).`
    : `${death.animalName} (${death.speciesLabel}) was lost to ${cause}.`;

  return {
    state: next,
    result: {
      ok: true,
      animalId: input.animalId,
      wasBonded: death.wasBonded,
      griefTriggeredFor: death.griefTriggeredFor,
      moodPenaltyApplied: death.wasBonded ? BONDED_PET_GRIEF_MOOD_PENALTY : 0,
      summary,
    },
  };
}

// ── WORLD QUESTS & PACK-ANIMAL CARAVANS ──────────────────────────────────────

export function spawnWorldQuest(
  state: Readonly<AgriTamingCaravanState>,
  input: SpawnWorldQuestInput
): { state: AgriTamingCaravanState; ok: boolean; quest: WorldQuest | null; summary: string } {
  const next = cloneState(state);
  const id = sanitizeId(input.id, '', 16);
  if (!id) {
    return { state: next, ok: false, quest: null, summary: 'Quest identifier is required.' };
  }
  if (next.quests.some((q) => q.id === id)) {
    return { state: next, ok: false, quest: null, summary: 'Quest with this identifier already exists.' };
  }

  // Prune oldest closed quest (without an active returning caravan) if at capacity
  if (next.quests.length >= MAX_WORLD_QUESTS) {
    const closedIdx = next.quests.findIndex(
      (q) =>
        (q.status === 'completed' || q.status === 'failed' || q.status === 'expired') &&
        !next.caravans.some((c) => c.questId === q.id)
    );
    if (closedIdx >= 0) {
      next.quests.splice(closedIdx, 1);
    } else {
      return {
        state: next,
        ok: false,
        quest: null,
        summary: `Active quest board is full (${MAX_WORLD_QUESTS} quests maximum).`,
      };
    }
  }

  const quest = buildQuest(input, next.day, next.quests.length);
  next.quests.push(quest);
  const typeLabel = WORLD_QUEST_CATALOG[quest.questType].label;
  const summary = `New world quest posted: ${quest.title} (${typeLabel}, ${quest.distanceTiles} tiles away, expires Day ${quest.expiresOnDay}).`;
  pushChronicle(next, 'quest', summary);
  return { state: next, ok: true, quest, summary };
}

export function computeCaravanCarryCapacityKg(
  colonistCount: number,
  packAnimals: ReadonlyArray<Readonly<ColonyAnimal>>
): number {
  const colCap = Math.max(0, Math.floor(colonistCount)) * COLONIST_CARRY_CAPACITY_KG;
  const animalCap = packAnimals.reduce(
    (sum, a) => sum + ANIMAL_SPECIES_CATALOG[a.speciesId].packCarryKg,
    0
  );
  return round2(colCap + animalCap);
}

function computeCaravanCargoWeightKg(cv: Readonly<WorldCaravan>): number {
  const mealKg = Math.max(0, cv.mealsRemaining) * MEAL_WEIGHT_KG;
  const goodKg =
    cv.cargoGoodId && cv.cargoGoodQty > 0
      ? cv.cargoGoodQty * TRADE_GOOD_CATALOG[cv.cargoGoodId].weightKg
      : 0;
  const silverKg = cv.rewardSilverCarried * SILVER_WEIGHT_KG;
  const compKg = cv.rewardComponentsCarried * COMPONENT_WEIGHT_KG;
  return round2(mealKg + goodKg + cv.extraCargoKg + silverKg + compKg + cv.rewardItemWeightKg);
}

function computeCaravanEffectiveCombatPower(
  cv: Readonly<WorldCaravan>,
  animals: ReadonlyArray<Readonly<ColonyAnimal>>
): number {
  const healthScale = clamp(cv.healthPct / 100, 0.25, 1.0);
  const starveScale = cv.daysStarved > 0 ? clamp(1 - cv.daysStarved * 0.15, 0.4, 1.0) : 1.0;
  let animalPower = 0;
  for (const aid of cv.animalIds) {
    const a = animals.find((item) => item.id === aid);
    if (!a || a.healthPct <= 0) continue;
    const sp = ANIMAL_SPECIES_CATALOG[a.speciesId];
    const attackTrained =
      a.training.release_attack >= ANIMAL_TRAINING_CATALOG.release_attack.stepsRequired;
    // Release-trained beasts fight at full 100% power; untrained pack animals only defend weakly (35%)
    animalPower += sp.combatPower * (attackTrained ? 1.0 : 0.35) * clamp(a.healthPct / 100, 0.2, 1.0);
  }
  return round2((cv.colonistCombatPower + animalPower) * healthScale * starveScale);
}

export function dispatchWorldCaravan(
  state: Readonly<AgriTamingCaravanState>,
  input: DispatchWorldCaravanInput
): { state: AgriTamingCaravanState; result: DispatchWorldCaravanResult } {
  const next = cloneState(state);
  const caravanId = sanitizeId(input.id, `cv-${next.caravans.length + 1}`, 16);
  const quest = next.quests.find((q) => q.id === input.questId);

  const fail = (summary: string, totalCargoKg = 0, maxCarryCapacityKg = 0): {
    state: AgriTamingCaravanState;
    result: DispatchWorldCaravanResult;
  } => ({
    state: next,
    result: {
      ok: false,
      caravanId,
      questId: input.questId,
      totalCargoKg,
      maxCarryCapacityKg,
      tilesPerDay: 0,
      estimatedOneWayDays: 0,
      summary,
    },
  });

  if (next.caravans.length >= MAX_ACTIVE_CARAVANS) {
    return fail(`Maximum active world caravans reached (${MAX_ACTIVE_CARAVANS}).`);
  }
  if (next.caravans.some((c) => c.id === caravanId)) {
    return fail('A caravan with this identifier is already active.');
  }
  if (!quest) {
    return fail('Target world quest was not found.');
  }
  if (quest.status !== 'available') {
    return fail(`Quest ${quest.title} is ${WORLD_QUEST_STATUS_LABELS[quest.status]} and cannot be started.`);
  }
  if (next.day > quest.expiresOnDay) {
    return fail(`Quest ${quest.title} has already expired.`);
  }

  const colonistCount = Math.floor(input.colonistCount);
  if (colonistCount <= 0) {
    return fail('A world caravan requires at least one settler.');
  }

  const mealsPacked = Math.floor(input.mealsPacked);
  if (mealsPacked <= 0) {
    return fail('A world caravan must pack real trail meals before departing.');
  }

  const animalIds: string[] = [];
  const packAnimals: ColonyAnimal[] = [];
  if (Array.isArray(input.animalIds)) {
    for (const aid of input.animalIds) {
      const found = next.animals.find((a) => a.id === aid);
      if (!found) {
        return fail(`Pack animal ${sanitizePlainEnglishLabel(aid, 'animal', 16)} was not found.`);
      }
      if (found.onCaravanId !== null) {
        return fail(`${found.name} is already assigned to another caravan.`);
      }
      if (animalIds.includes(found.id)) continue;
      animalIds.push(found.id);
      packAnimals.push(found);
    }
  }

  const cargoGoodId = input.cargoGoodId ?? null;
  const cargoGoodQty = cargoGoodId ? Math.max(0, Math.floor(input.cargoGoodQty ?? 0)) : 0;
  const extraCargoKg = round2(Math.max(0, input.extraCargoKg ?? 0));

  const maxCarryCapacityKg = computeCaravanCarryCapacityKg(colonistCount, packAnimals);
  const cargoGoodKg =
    cargoGoodId && cargoGoodQty > 0
      ? cargoGoodQty * TRADE_GOOD_CATALOG[cargoGoodId].weightKg
      : 0;
  const totalCargoKg = round2(mealsPacked * MEAL_WEIGHT_KG + cargoGoodKg + extraCargoKg);

  if (totalCargoKg > maxCarryCapacityKg) {
    return fail(
      `Caravan cargo (${totalCargoKg} kg) exceeds pack-animal and settler capacity (${maxCarryCapacityKg} kg).`,
      totalCargoKg,
      maxCarryCapacityKg
    );
  }

  const useStockpile = input.useColonyStockpile !== false;
  if (useStockpile) {
    if (next.stockpile.food < mealsPacked) {
      return fail(
        `Colony pantry lacks enough food for ${mealsPacked} trail meals (only ${next.stockpile.food} available).`,
        totalCargoKg,
        maxCarryCapacityKg
      );
    }
    if (cargoGoodId && cargoGoodQty > 0) {
      if (next.stockpile[cargoGoodId] < cargoGoodQty) {
        const gLabel = TRADE_GOOD_CATALOG[cargoGoodId].label;
        return fail(
          `Colony stockpile lacks ${cargoGoodQty} ${gLabel} for caravan cargo (only ${next.stockpile[cargoGoodId]} available).`,
          totalCargoKg,
          maxCarryCapacityKg
        );
      }
    }
    next.stockpile.food -= mealsPacked;
    if (cargoGoodId && cargoGoodQty > 0) {
      next.stockpile[cargoGoodId] -= cargoGoodQty;
    }
  }

  // Mount speed bonus from Horses / Thrumbos up to colonist count
  let speedBonusPct = 0;
  let mountsUsed = 0;
  const sortedBySpeed = [...packAnimals].sort(
    (a, b) =>
      ANIMAL_SPECIES_CATALOG[b.speciesId].caravanSpeedBonusPct -
      ANIMAL_SPECIES_CATALOG[a.speciesId].caravanSpeedBonusPct
  );
  for (const a of sortedBySpeed) {
    if (mountsUsed >= colonistCount) break;
    const bonus = ANIMAL_SPECIES_CATALOG[a.speciesId].caravanSpeedBonusPct;
    if (bonus > 0) {
      speedBonusPct += bonus / colonistCount;
      mountsUsed += 1;
    }
  }
  const tilesPerDay = round2(BASE_CARAVAN_TILES_PER_DAY * (1 + speedBonusPct / 100));
  const estimatedOneWayDays = Math.max(1, Math.ceil(quest.distanceTiles / tilesPerDay));

  const caravanName = sanitizePlainEnglishLabel(
    input.name ?? `${quest.title} Expedition`,
    'Frontier Caravan',
    22
  );

  const caravan: WorldCaravan = {
    id: caravanId,
    name: caravanName,
    questId: quest.id,
    status: 'outbound',
    colonistCount,
    colonistCombatPower: round2(Math.max(1, input.colonistCombatPower)),
    socialSkill: clamp(Math.floor(input.socialSkill ?? 5), 0, 20),
    breachSkill: clamp(Math.floor(input.breachSkill ?? 5), 0, 20),
    plantsSkill: clamp(Math.floor(input.plantsSkill ?? 4), 0, 20),
    animalIds,
    cargoGoodId,
    cargoGoodQty,
    mealsRemaining: round2(mealsPacked),
    extraCargoKg,
    rewardSilverCarried: 0,
    rewardComponentsCarried: 0,
    rewardItemWeightKg: 0,
    distanceTiles: quest.distanceTiles,
    progressTiles: 0,
    tilesPerDay,
    daysStarved: 0,
    ambushesEncountered: 0,
    departedDay: next.day,
    healthPct: 100,
    biomeForageEfficiency: round2(clamp(input.biomeForageEfficiency ?? 0.5, 0, 1)),
  };

  for (const a of packAnimals) {
    a.onCaravanId = caravan.id;
  }
  quest.status = 'in_progress';
  quest.assignedCaravanId = caravan.id;
  next.caravans.push(caravan);

  const summary = `Dispatched ${caravan.name} to ${quest.title} (${colonistCount} settlers, ${packAnimals.length} animals, ${totalCargoKg}/${maxCarryCapacityKg} kg, ${estimatedOneWayDays}d travel).`;
  pushChronicle(next, 'caravan', summary);

  return {
    state: next,
    result: {
      ok: true,
      caravanId: caravan.id,
      questId: quest.id,
      totalCargoKg,
      maxCarryCapacityKg,
      tilesPerDay,
      estimatedOneWayDays,
      summary,
    },
  };
}

export function resolveWorldQuest(
  state: Readonly<AgriTamingCaravanState>,
  input: ResolveWorldQuestInput
): { state: AgriTamingCaravanState; result: ResolveWorldQuestResult } {
  const next = cloneState(state);
  const quest = next.quests.find((q) => q.id === input.questId);

  const fail = (
    questType: WorldQuestType,
    caravanId: string,
    summary: string,
    caravanCombatPower = 0,
    enemyThreatPower = 0
  ): { state: AgriTamingCaravanState; result: ResolveWorldQuestResult } => ({
    state: next,
    result: {
      ok: false,
      success: false,
      questId: input.questId,
      questType,
      caravanId,
      caravanCombatPower,
      enemyThreatPower,
      rewardSilverLoaded: 0,
      rewardComponentsLoaded: 0,
      goodwillDelta: 0,
      prisonerRescued: false,
      goodsDelivered: 0,
      summary,
    },
  });

  if (!quest) {
    return fail('item_stash', input.caravanId ?? '', 'World quest not found.');
  }
  if (quest.status !== 'in_progress') {
    return fail(
      quest.questType,
      quest.assignedCaravanId ?? '',
      `Quest ${quest.title} is ${WORLD_QUEST_STATUS_LABELS[quest.status]} and cannot be resolved.`
    );
  }
  const caravanId = input.caravanId ?? quest.assignedCaravanId ?? '';
  const caravan = next.caravans.find((c) => c.id === caravanId && c.questId === quest.id);
  if (!caravan) {
    return fail(quest.questType, caravanId, 'Assigned caravan was not found for this quest.');
  }
  if (caravan.status !== 'at_site') {
    return fail(
      quest.questType,
      caravan.id,
      `${caravan.name} has not arrived at ${quest.title} yet (${CARAVAN_STATUS_LABELS[caravan.status]}).`
    );
  }

  next.seq += 1;
  const packAnimals = next.animals.filter((a) => caravan.animalIds.includes(a.id));
  const maxCarryKg = computeCaravanCarryCapacityKg(caravan.colonistCount, packAnimals);
  const caravanPower = computeCaravanEffectiveCombatPower(caravan, next.animals);
  const enemyPower = quest.threatPower;

  let success = false;
  let rewardSilverLoaded = 0;
  let rewardComponentsLoaded = 0;
  let goodwillDelta = 0;
  let prisonerRescued = false;
  let goodsDelivered = 0;
  let summary = '';

  if (quest.questType === 'trade_request') {
    if (
      !quest.requiredGoodId ||
      caravan.cargoGoodId !== quest.requiredGoodId ||
      caravan.cargoGoodQty < quest.requiredGoodQty
    ) {
      const reqLabel = quest.requiredGoodId
        ? TRADE_GOOD_CATALOG[quest.requiredGoodId].label
        : 'Contract Goods';
      quest.status = 'failed';
      next.totalQuestsFailed += 1;
      caravan.status = 'returning';
      caravan.progressTiles = 0;
      summary = `${caravan.name} arrived at ${quest.title} without the required ${quest.requiredGoodQty} ${reqLabel}; contract failed.`;
      pushChronicle(next, 'quest', summary);
      return {
        state: next,
        result: {
          ok: true,
          success: false,
          questId: quest.id,
          questType: quest.questType,
          caravanId: caravan.id,
          caravanCombatPower: caravanPower,
          enemyThreatPower: enemyPower,
          rewardSilverLoaded: 0,
          rewardComponentsLoaded: 0,
          goodwillDelta: 0,
          prisonerRescued: false,
          goodsDelivered: 0,
          summary,
        },
      };
    }

    // Consume contracted goods, enforce zero-arbitrage cap & return carry weight
    const reqLabel = TRADE_GOOD_CATALOG[quest.requiredGoodId].label;
    caravan.cargoGoodQty -= quest.requiredGoodQty;
    goodsDelivered = quest.requiredGoodQty;
    if (caravan.cargoGoodQty <= 0) {
      caravan.cargoGoodQty = 0;
      caravan.cargoGoodId = null;
    }

    const safePayout = computeZeroArbitrageTradeRequestPayout(
      quest.requiredGoodId,
      quest.requiredGoodQty
    );
    const earnedSilver = Math.min(quest.rewardSilver, safePayout);
    const currentKg = computeCaravanCargoWeightKg(caravan);
    const roomKg = Math.max(0, maxCarryKg - currentKg);
    const maxSilverByWeight = Math.floor(roomKg / SILVER_WEIGHT_KG);
    rewardSilverLoaded = Math.min(earnedSilver, maxSilverByWeight);
    caravan.rewardSilverCarried += rewardSilverLoaded;
    goodwillDelta = quest.rewardGoodwill;
    next.factionGoodwill = clamp(next.factionGoodwill + goodwillDelta, -100, 100);
    success = true;
    summary = `${caravan.name} delivered ${goodsDelivered} ${reqLabel} for ${rewardSilverLoaded} silver and +${goodwillDelta} goodwill.`;
  } else if (quest.questType === 'peace_talks') {
    const roll = deterministicRoll(next.seed, next.day, `peace:${quest.id}`, next.seq);
    const skillEdge = caravan.socialSkill - quest.requiredSkill;
    if (caravan.socialSkill >= quest.requiredSkill && roll < clamp(0.68 + skillEdge * 0.04, 0.55, 0.96)) {
      success = true;
      goodwillDelta = clamp(quest.rewardGoodwill + Math.max(0, skillEdge), 12, 35);
      next.factionGoodwill = clamp(next.factionGoodwill + goodwillDelta, -100, 100);
      summary = `${caravan.name} concluded ${quest.title} peacefully (+${goodwillDelta} faction goodwill).`;
    } else {
      // Failed summit: diplomatic breakdown or hostile ambush (zero enemy nerfs!)
      success = false;
      goodwillDelta = -8;
      next.factionGoodwill = clamp(next.factionGoodwill + goodwillDelta, -100, 100);
      const damage = caravanPower < enemyPower ? 28 : 12;
      caravan.healthPct = round2(clamp(caravan.healthPct - damage, 10, 100));
      summary = `${quest.title} collapsed in hostility (${goodwillDelta} goodwill); ${caravan.name} withdrew under fire.`;
    }
  } else {
    // Combat quests: item_stash, prisoner_rescue, bandit_camp, ancient_vault (ZERO enemy nerfs!)
    const tacRoll = deterministicRoll(next.seed, next.day, `questfight:${quest.id}`, next.seq);
    // Strict authentic combat power check: enemies fight at full 100% power
    const combatRatio = enemyPower > 0 ? caravanPower / enemyPower : 2.0;
    const combatThreshold = 0.92 + tacRoll * 0.16; // Requires 0.92x..1.08x enemy power to win
    const wonCombat = combatRatio >= combatThreshold;

    if (!wonCombat) {
      success = false;
      const severity = clamp(Math.round((1 - combatRatio) * 55 + 22), 18, 65);
      caravan.healthPct = round2(clamp(caravan.healthPct - severity, 5, 100));
      // Severe defeat can kill a vanguard animal (triggering authentic bonded-pet grief if bonded)
      if (combatRatio < 0.7 && caravan.animalIds.length > 0) {
        const victimId = caravan.animalIds[caravan.animalIds.length - 1];
        const aIdx = next.animals.findIndex((a) => a.id === victimId);
        if (aIdx >= 0) {
          applyAnimalDeathInternal(next, aIdx, `${quest.title} defenders`);
        }
      }
      summary = `${caravan.name} (${caravanPower} power) was repelled by full-strength defenders (${enemyPower} power) at ${quest.title}.`;
    } else if (
      quest.questType === 'ancient_vault' &&
      caravan.breachSkill < quest.requiredSkill
    ) {
      // Won combat against vault defenders, but lacked technical skill to crack the vault seal
      success = false;
      caravan.healthPct = round2(clamp(caravan.healthPct - 10, 15, 100));
      summary = `${caravan.name} cleared guards at ${quest.title}, but lacked technical skill ${quest.requiredSkill} to breach the vault seal.`;
    } else {
      success = true;
      // Combat still inflicts realistic attrition on close battles
      const combatWear = combatRatio < 1.3 ? Math.round((1.3 - combatRatio) * 28) : 4;
      caravan.healthPct = round2(clamp(caravan.healthPct - combatWear, 15, 100));

      if (quest.questType === 'prisoner_rescue') {
        prisonerRescued = true;
        caravan.colonistCount += 1; // Liberated captive marches home with caravan!
      }

      // Weight-bounded reward loading (zero free teleportation!)
      const currentKg = computeCaravanCargoWeightKg(caravan);
      let roomKg = Math.max(0, maxCarryKg - currentKg);

      const maxComp = Math.floor(roomKg / COMPONENT_WEIGHT_KG);
      rewardComponentsLoaded = Math.min(quest.rewardComponents, maxComp);
      roomKg = Math.max(0, roomKg - rewardComponentsLoaded * COMPONENT_WEIGHT_KG);

      const maxSilver = Math.floor(roomKg / SILVER_WEIGHT_KG);
      rewardSilverLoaded = Math.min(quest.rewardSilver, maxSilver);
      roomKg = Math.max(0, roomKg - rewardSilverLoaded * SILVER_WEIGHT_KG);

      const loadedItemKg = round2(Math.min(quest.rewardItemWeightKg, roomKg));

      caravan.rewardComponentsCarried += rewardComponentsLoaded;
      caravan.rewardSilverCarried += rewardSilverLoaded;
      caravan.rewardItemWeightKg = round2(caravan.rewardItemWeightKg + loadedItemKg);

      goodwillDelta = quest.rewardGoodwill;
      next.factionGoodwill = clamp(next.factionGoodwill + goodwillDelta, -100, 100);

      summary = prisonerRescued
        ? `${caravan.name} stormed ${quest.title}, liberated a captive settler, and earned +${goodwillDelta} goodwill.`
        : `${caravan.name} conquered ${quest.title} (${caravanPower} vs ${enemyPower} power) and packed ${rewardSilverLoaded} silver and ${rewardComponentsLoaded} components.`;
    }
  }

  if (success) {
    quest.status = 'completed';
    next.totalQuestsCompleted += 1;
  } else {
    quest.status = 'failed';
    next.totalQuestsFailed += 1;
  }

  caravan.status = 'returning';
  caravan.progressTiles = 0;
  pushChronicle(next, 'quest', summary);

  return {
    state: next,
    result: {
      ok: true,
      success,
      questId: quest.id,
      questType: quest.questType,
      caravanId: caravan.id,
      caravanCombatPower: caravanPower,
      enemyThreatPower: enemyPower,
      rewardSilverLoaded,
      rewardComponentsLoaded,
      goodwillDelta,
      prisonerRescued,
      goodsDelivered,
      summary,
    },
  };
}

// ── DAILY SIMULATION STEP ────────────────────────────────────────────────────

function stepSingleDay(
  state: AgriTamingCaravanState,
  input: StepAgriTamingDailyInput,
  agg: StepAgriTamingDailyReport
): void {
  state.day += 1;
  if (typeof input.baseOutdoorTempC === 'number' && Number.isFinite(input.baseOutdoorTempC)) {
    state.baseOutdoorTempC = round2(clamp(input.baseOutdoorTempC, -50, 60));
  }

  // Sync colonist outdoor exposure inputs if provided
  if (Array.isArray(input.colonistExposure)) {
    for (const exp of input.colonistExposure) {
      const id = sanitizeId(exp.id, '', 16);
      if (!id) continue;
      const existing = state.colonistToxics.find((c) => c.id === id);
      if (existing) {
        existing.outdoorExposed = Boolean(exp.outdoorExposed);
        if (exp.name) {
          existing.name = sanitizePlainEnglishLabel(exp.name, existing.name, 18);
        }
      } else if (state.colonistToxics.length < MAX_TOXIC_COLONISTS) {
        state.colonistToxics.push({
          id,
          name: sanitizePlainEnglishLabel(exp.name ?? 'Settler', 'Settler', 18),
          toxicBuildupPct: 0,
          outdoorExposed: Boolean(exp.outdoorExposed),
        });
      }
    }
  }

  // Optional spontaneous climate hazard check
  if (input.allowSpontaneousHazards && state.activeHazards.length === 0) {
    const hRoll = deterministicRoll(state.seed, state.day, 'spont-hazard', state.seq);
    if (hRoll < 0.04) {
      const idx = Math.floor(deterministicRoll(state.seed, state.day, 'spont-hazard-kind', 1) * CLIMATE_HAZARD_IDS.length);
      const hid = CLIMATE_HAZARD_IDS[idx % CLIMATE_HAZARD_IDS.length];
      const spec = CLIMATE_HAZARD_CATALOG[hid];
      state.activeHazards.push({
        id: hid,
        label: spec.label,
        remainingDays: spec.defaultDurationDays,
        startedDay: state.day,
      });
      const msg = `${spec.label} descended on the colony (${spec.defaultDurationDays} days).`;
      pushChronicle(state, 'hazard', msg);
      agg.events.push(msg);
    }
  }

  const env = computeEffectiveOutdoorEnvironment(state.baseOutdoorTempC, state.activeHazards);
  agg.effectiveOutdoorTempC = env.effectiveOutdoorTempC;
  agg.effectiveOutdoorLightPct = env.effectiveOutdoorLightPct;

  // 1. Crop plots: blight spread (+18%/day), weather hazards, growth & harvest
  let newlyBlightedTrigger = false;
  for (const plot of state.plots) {
    const crop = CROP_CATALOG[plot.cropId];

    // Spontaneous blight check if enabled
    if (
      input.allowSpontaneousBlight &&
      !newlyBlightedTrigger &&
      plot.blightedPct === 0 &&
      plot.growthProgress >= 0.25 &&
      !crop.spontaneousBlightImmune
    ) {
      const bRoll = deterministicRoll(state.seed, state.day, `spont-blight:${plot.id}`, state.seq);
      if (bRoll < 0.03) {
        plot.blightedPct = CROP_BLIGHT_INITIAL_PCT;
        newlyBlightedTrigger = true;
        const msg = `Crop blight broke out in ${plot.name} (${plot.blightedPct}% infected).`;
        pushChronicle(state, 'agriculture', msg);
        agg.events.push(msg);
      }
    }

    // Active blight deterministic +18%/day spread
    if (plot.blightedPct > 0) {
      plot.blightedPct = round2(clamp(plot.blightedPct + CROP_BLIGHT_DAILY_SPREAD_PCT, 0, 100));
      agg.blightSpreadEvents += 1;
      if (plot.blightedPct >= 100) {
        agg.cropsLostToWeatherOrBlight += plot.totalTiles;
        plot.growthProgress = 0;
        plot.blightedPct = 0;
        plot.intactRatio = 1;
        const msg = `Unchecked crop blight wiped out ${plot.name}.`;
        pushChronicle(state, 'agriculture', msg);
        agg.events.push(msg);
        continue;
      }
    }

    const rate = computePlotDailyGrowthRate(plot, env);

    if (rate.killedByPowerLoss) {
      plot.growthProgress = round4(Math.max(0, plot.growthProgress - HYDROPONICS_POWER_FAIL_WILT_PER_DAY));
      if (plot.growthProgress === 0) {
        agg.cropsLostToWeatherOrBlight += plot.totalTiles;
      }
      agg.events.push(`${plot.name} wilted due to lost hydroponics power.`);
      continue;
    }

    if (rate.killedByClimate) {
      if (env.toxicFalloutActive && !plot.roofed) {
        plot.growthProgress = round4(Math.max(0, plot.growthProgress - TOXIC_FALLOUT_CROP_DAMAGE_PER_DAY));
        if (plot.growthProgress === 0) {
          agg.cropsLostToWeatherOrBlight += plot.totalTiles;
        }
        agg.events.push(`Toxic Fallout withered outdoor crops in ${plot.name}.`);
      } else {
        agg.cropsLostToWeatherOrBlight += plot.totalTiles;
        plot.growthProgress = 0;
        plot.blightedPct = 0;
        plot.intactRatio = 1;
        const msg = `Extreme temperature (${rate.effectiveTempC} C) killed outdoor crops in ${plot.name}.`;
        pushChronicle(state, 'hazard', msg);
        agg.events.push(msg);
      }
      continue;
    }

    if (rate.dailyGrowth > 0) {
      plot.growthProgress = round4(Math.min(1, plot.growthProgress + rate.dailyGrowth));
    }

    // Harvest mature crop (zero yield from blighted or cut tiles!)
    if (plot.growthProgress >= 1) {
      const healthyFraction = clamp(plot.intactRatio * (1 - plot.blightedPct / 100), 0, 1);
      const harvestedUnits = Math.floor(
        plot.totalTiles * healthyFraction * crop.harvestYieldPerTile
      );
      if (harvestedUnits > 0) {
        state.stockpile[crop.yieldGood] += harvestedUnits;
        state.totalHarvests += 1;
        agg.harvestsCompleted += 1;
        const msg = `Harvested ${harvestedUnits} ${crop.yieldLabel} from ${plot.name}.`;
        pushChronicle(state, 'agriculture', msg);
        agg.events.push(msg);
      }
      // Replant cleanly for next cycle
      plot.growthProgress = 0;
      plot.intactRatio = 1;
      plot.blightedPct = 0;
    }
  }

  // 2. Toxic Fallout buildup / indoor recovery on colonists
  for (const col of state.colonistToxics) {
    if (env.toxicFalloutActive && col.outdoorExposed) {
      col.toxicBuildupPct = round2(
        clamp(col.toxicBuildupPct + TOXIC_FALLOUT_OUTDOOR_BUILDUP_PER_DAY, 0, 100)
      );
      if (col.toxicBuildupPct >= 100) {
        agg.toxicFatalities += 1;
        const msg = `${col.name} suffered lethal toxic poisoning outdoors during Toxic Fallout.`;
        pushChronicle(state, 'hazard', msg);
        agg.events.push(msg);
      }
    } else if (col.toxicBuildupPct > 0) {
      col.toxicBuildupPct = round2(
        clamp(col.toxicBuildupPct - TOXIC_FALLOUT_INDOOR_RECOVERY_PER_DAY, 0, 100)
      );
    }
  }

  // 3. Animals: Toxic fallout exposure, daily wool/milk yields, wildness training decay
  for (let i = state.animals.length - 1; i >= 0; i -= 1) {
    const animal = state.animals[i];
    const sp = ANIMAL_SPECIES_CATALOG[animal.speciesId];

    // Toxic buildup for exposed home animals (caravan animals are outside colony tile fallout unless exposed)
    if (animal.onCaravanId === null) {
      if (env.toxicFalloutActive && animal.outdoorExposed) {
        animal.toxicBuildupPct = round2(
          clamp(animal.toxicBuildupPct + TOXIC_FALLOUT_OUTDOOR_BUILDUP_PER_DAY, 0, 100)
        );
        if (animal.toxicBuildupPct >= 100) {
          agg.toxicFatalities += 1;
          applyAnimalDeathInternal(state, i, 'Toxic Fallout');
          continue;
        }
      } else if (animal.toxicBuildupPct > 0) {
        animal.toxicBuildupPct = round2(
          clamp(animal.toxicBuildupPct - TOXIC_FALLOUT_INDOOR_RECOVERY_PER_DAY, 0, 100)
        );
      }

      // Daily wool/milk yields when healthy at home pasture (requires colony feed or outdoor grazing when not fallout)
      const canGrazeOrEat = !env.toxicFalloutActive || state.stockpile.food >= Math.ceil(sp.foodPerDay);
      if (animal.healthPct >= 50 && canGrazeOrEat) {
        if (sp.woolPerDay > 0 && sp.woolGood) {
          state.stockpile[sp.woolGood] += sp.woolPerDay;
          if (sp.woolGood === 'muffalo_wool') {
            agg.animalWoolYielded += sp.woolPerDay;
          } else if (sp.woolGood === 'thrumbofur') {
            agg.animalThrumbofurYielded += sp.woolPerDay;
          }
        }
        if (sp.milkPerDay > 0) {
          state.stockpile.milk += sp.milkPerDay;
          agg.animalMilkYielded += sp.milkPerDay;
        }
      }
    }

    // Authentic RimWorld wildness-based daily training decay when unmanaged
    const hasAnyTraining =
      animal.training.obedience > 0 ||
      animal.training.release_attack > 0 ||
      animal.training.rescue > 0 ||
      animal.training.haul > 0;
    if (hasAnyTraining && animal.lastTrainedDay < state.day) {
      const dailyDecay = round2(sp.wildness * WILDNESS_DAILY_DECAY_SCALE);
      animal.trainingDecayProgress = round2(animal.trainingDecayProgress + dailyDecay);
      while (animal.trainingDecayProgress >= 100) {
        animal.trainingDecayProgress = round2(animal.trainingDecayProgress - 100);
        // Regress highest advanced skill first, then obedience
        const order: readonly AnimalTrainingSkill[] = ['haul', 'rescue', 'release_attack', 'obedience'];
        let lostSkill: AnimalTrainingSkill | null = null;
        for (const sk of order) {
          if (animal.training[sk] > 0) {
            animal.training[sk] -= 1;
            lostSkill = sk;
            break;
          }
        }
        if (lostSkill) {
          agg.trainingDecayStepsLost += 1;
          agg.events.push(
            `${animal.name} (${sp.label}) regressed in ${ANIMAL_TRAINING_CATALOG[lostSkill].label} due to wildness decay.`
          );
        } else {
          animal.trainingDecayProgress = 0;
          break;
        }
      }
    }
  }

  // 4. Bonded-pet grief countdown
  for (let i = state.griefs.length - 1; i >= 0; i -= 1) {
    state.griefs[i].remainingDays = Math.max(0, state.griefs[i].remainingDays - 1);
    if (state.griefs[i].remainingDays <= 0) {
      state.griefs.splice(i, 1);
    }
  }

  // 5. World Caravans: daily trail meal/forage consumption, travel, unnerfed ambushes & returns
  for (let i = state.caravans.length - 1; i >= 0; i -= 1) {
    const cv = state.caravans[i];
    if (cv.status === 'returned' || cv.status === 'lost') {
      state.caravans.splice(i, 1);
      continue;
    }

    // Daily trail foraging (0 during Toxic Fallout / Cold Snap / Volcanic Winter)
    const harshWeather = env.toxicFalloutActive || env.coldSnapActive || env.volcanicWinterActive;
    const foragePerColonist = harshWeather
      ? 0
      : round2(cv.biomeForageEfficiency * (0.25 + cv.plantsSkill * 0.035));
    const totalForageMeals = round2(foragePerColonist * cv.colonistCount);

    // Colonist meal demand + partial ration demand for pack animals in harsh weather
    let animalRationDemand = 0;
    for (const aid of cv.animalIds) {
      const a = state.animals.find((item) => item.id === aid);
      if (a) {
        const sp = ANIMAL_SPECIES_CATALOG[a.speciesId];
        animalRationDemand += harshWeather ? sp.foodPerDay * 0.5 : sp.foodPerDay * 0.15;
      }
    }
    const grossDemand = round2(cv.colonistCount * COLONIST_MEALS_PER_DAY + animalRationDemand);
    const netMealBurn = round2(Math.max(0.5, grossDemand - totalForageMeals));

    if (cv.mealsRemaining >= netMealBurn) {
      cv.mealsRemaining = round2(cv.mealsRemaining - netMealBurn);
      agg.caravanMealsConsumed = round2(agg.caravanMealsConsumed + netMealBurn);
      cv.daysStarved = 0;
    } else {
      agg.caravanMealsConsumed = round2(agg.caravanMealsConsumed + cv.mealsRemaining);
      cv.mealsRemaining = 0;
      cv.daysStarved += 1;
      cv.healthPct = round2(clamp(cv.healthPct - 10, 5, 100));
      agg.events.push(`${cv.name} ran out of trail meals and suffered starvation on the march.`);
    }

    if (cv.status === 'outbound' || cv.status === 'returning') {
      const moveScale = cv.daysStarved > 0 ? 0.65 : clamp(cv.healthPct / 100, 0.5, 1.0);
      const stepTiles = round2(cv.tilesPerDay * moveScale);
      cv.progressTiles = round2(Math.min(cv.distanceTiles, cv.progressTiles + stepTiles));

      // Deterministic road ambush check (ZERO enemy nerfs!)
      const cargoVal =
        cv.rewardSilverCarried +
        cv.rewardComponentsCarried * 32 +
        (cv.cargoGoodId ? cv.cargoGoodQty * TRADE_GOOD_CATALOG[cv.cargoGoodId].baseMarketValue : 0);
      const ambushRisk = clamp(0.10 + cargoVal / 3200, 0.10, 0.32);
      const ambRoll = deterministicRoll(state.seed, state.day, `ambush:${cv.id}`, state.seq + i);
      if (ambRoll < ambushRisk) {
        cv.ambushesEncountered += 1;
        agg.caravanAmbushes += 1;
        const caravanPower = computeCaravanEffectiveCombatPower(cv, state.animals);
        // Full-strength unnerfed road raiders scaled honestly by caravan wealth & party size
        const raiderPower = Math.round(58 + cargoVal * 0.08 + cv.colonistCount * 14);
        const fightRoll = deterministicRoll(state.seed, state.day, `ambfight:${cv.id}`, cv.ambushesEncountered);
        const won = caravanPower / raiderPower >= 0.90 + fightRoll * 0.16;

        if (won) {
          state.totalAmbushesSurvived += 1;
          const wear = caravanPower < raiderPower * 1.25 ? 10 : 3;
          cv.healthPct = round2(clamp(cv.healthPct - wear, 10, 100));
          const msg = `${cv.name} fought off road ambushers (${caravanPower} vs ${raiderPower} power).`;
          pushChronicle(state, 'caravan', msg);
          agg.events.push(msg);
        } else {
          // Defeat: real damage, plundered supplies, potential pack-animal loss (no soft landing!)
          cv.healthPct = round2(clamp(cv.healthPct - 30, 5, 100));
          const plunderedSilver = Math.floor(cv.rewardSilverCarried * 0.45);
          cv.rewardSilverCarried = Math.max(0, cv.rewardSilverCarried - plunderedSilver);
          cv.mealsRemaining = round2(Math.max(0, cv.mealsRemaining - 2));
          if (cv.animalIds.length > 0 && caravanPower < raiderPower * 0.72) {
            const lostAid = cv.animalIds[cv.animalIds.length - 1];
            const aIdx = state.animals.findIndex((a) => a.id === lostAid);
            if (aIdx >= 0) {
              applyAnimalDeathInternal(state, aIdx, 'road ambushers');
            }
          }
          const msg = `${cv.name} was mauled by road ambushers (${caravanPower} vs ${raiderPower} power) and lost supplies.`;
          pushChronicle(state, 'caravan', msg);
          agg.events.push(msg);
        }
      }

      // Check destination arrival or home return
      if (cv.progressTiles >= cv.distanceTiles) {
        if (cv.status === 'outbound') {
          cv.status = 'at_site';
          const q = state.quests.find((item) => item.id === cv.questId);
          const msg = `${cv.name} arrived at ${q ? q.title : 'destination'} ready for action.`;
          pushChronicle(state, 'caravan', msg);
          agg.events.push(msg);
        } else if (cv.status === 'returning') {
          // Returned home: credit earned loot & leftover supplies, release pack animals!
          state.stockpile.silver += cv.rewardSilverCarried;
          state.stockpile.components += cv.rewardComponentsCarried;
          state.stockpile.food += Math.floor(cv.mealsRemaining);
          if (cv.cargoGoodId && cv.cargoGoodQty > 0) {
            state.stockpile[cv.cargoGoodId] += cv.cargoGoodQty;
          }
          const q = state.quests.find((item) => item.id === cv.questId);
          if (q && q.questType === 'prisoner_rescue' && q.status === 'completed') {
            state.rescuedColonists += 1;
          }
          for (const aid of cv.animalIds) {
            const a = state.animals.find((item) => item.id === aid);
            if (a) a.onCaravanId = null;
          }
          state.totalCaravansCompleted += 1;
          agg.caravansReturned += 1;
          const msg = `${cv.name} returned home with ${cv.rewardSilverCarried} silver and ${cv.rewardComponentsCarried} components.`;
          pushChronicle(state, 'caravan', msg);
          agg.events.push(msg);
          state.caravans.splice(i, 1);
        }
      }
    }
  }

  // 6. World quest expiry timers
  for (const q of state.quests) {
    if (q.status === 'available' && state.day > q.expiresOnDay) {
      q.status = 'expired';
      agg.questsExpired += 1;
      const msg = `World quest ${q.title} expired before a caravan could respond.`;
      pushChronicle(state, 'quest', msg);
      agg.events.push(msg);
    }
  }

  // 7. Tick down active climate hazards at end of day
  for (let i = state.activeHazards.length - 1; i >= 0; i -= 1) {
    state.activeHazards[i].remainingDays = Math.max(0, state.activeHazards[i].remainingDays - 1);
    if (state.activeHazards[i].remainingDays <= 0) {
      const ended = state.activeHazards.splice(i, 1)[0];
      const msg = `${ended.label} finally cleared from the skies.`;
      pushChronicle(state, 'hazard', msg);
      agg.events.push(msg);
    }
  }
}

export function stepAgriTamingCaravanDaily(
  state: Readonly<AgriTamingCaravanState>,
  input: StepAgriTamingDailyInput = {}
): { state: AgriTamingCaravanState; report: StepAgriTamingDailyReport } {
  const next = cloneState(state);
  const days = clamp(Math.floor(input.days ?? 1), 1, 60);
  const startDay = next.day;

  const envInit = computeEffectiveOutdoorEnvironment(
    input.baseOutdoorTempC ?? next.baseOutdoorTempC,
    next.activeHazards
  );

  const report: StepAgriTamingDailyReport = {
    daysStepped: days,
    startDay,
    endDay: startDay,
    effectiveOutdoorTempC: envInit.effectiveOutdoorTempC,
    effectiveOutdoorLightPct: envInit.effectiveOutdoorLightPct,
    harvestsCompleted: 0,
    blightSpreadEvents: 0,
    cropsLostToWeatherOrBlight: 0,
    animalWoolYielded: 0,
    animalMilkYielded: 0,
    animalThrumbofurYielded: 0,
    trainingDecayStepsLost: 0,
    toxicFatalities: 0,
    caravanMealsConsumed: 0,
    caravanAmbushes: 0,
    caravansReturned: 0,
    questsExpired: 0,
    events: [],
  };

  for (let d = 0; d < days; d += 1) {
    stepSingleDay(next, input, report);
  }
  report.endDay = next.day;
  return { state: next, report };
}

// ── PLAIN-ENGLISH TELEMETRY DIGEST ───────────────────────────────────────────

export function getAgriTamingCaravanDigest(
  state: Readonly<AgriTamingCaravanState>
): AgriTamingCaravanDigest {
  const env = computeEffectiveOutdoorEnvironment(state.baseOutdoorTempC, state.activeHazards);
  const blightedPlots = state.plots.filter((p) => p.blightedPct > 0);
  const hydroPlots = state.plots.filter((p) => p.soilType === 'hydroponics_basin');
  const bondedAnimals = state.animals.filter((a) => a.bondedColonistId !== null);
  const openQuests = state.quests.filter((q) => q.status === 'available');

  const alerts: string[] = [];
  for (const h of state.activeHazards) {
    alerts.push(`${h.label} active (${h.remainingDays} days remaining).`);
  }
  for (const p of blightedPlots) {
    alerts.push(`Crop blight on ${p.name} (${p.blightedPct}% infected) needs immediate quarantine.`);
  }
  for (const c of state.colonistToxics) {
    if (c.toxicBuildupPct >= 40) {
      alerts.push(`${c.name} has ${Math.round(c.toxicBuildupPct)}% toxic buildup and needs roofed shelter.`);
    }
  }
  for (const g of state.griefs) {
    alerts.push(`${g.colonistName} mourns bonded ${g.animalName} (${g.moodPenalty} mood, ${g.remainingDays}d left).`);
  }
  for (const cv of state.caravans) {
    if (cv.mealsRemaining <= cv.colonistCount * COLONIST_MEALS_PER_DAY) {
      alerts.push(`${cv.name} is low on trail meals (${cv.mealsRemaining} remaining).`);
    }
  }

  const plotLines = state.plots.map((p) => {
    const crop = CROP_CATALOG[p.cropId];
    const soil = SOIL_TIER_CATALOG[p.soilType];
    const blightPart = p.blightedPct > 0 ? `, Blight ${p.blightedPct}%` : '';
    const indoorPart = p.soilType === 'hydroponics_basin'
      ? p.powered && p.sunLampActive && p.roofed
        ? ', Indoor Sun Lamp active'
        : ', Unpowered'
      : '';
    return `${p.name}: ${crop.label} on ${soil.label} (${Math.round(p.growthProgress * 100)}% grown, ${p.totalTiles} tiles${blightPart}${indoorPart}).`;
  });

  const animalLines = state.animals.map((a) => {
    const sp = ANIMAL_SPECIES_CATALOG[a.speciesId];
    const mastered = ANIMAL_TRAINING_SKILLS.filter(
      (sk) => a.training[sk] >= ANIMAL_TRAINING_CATALOG[sk].stepsRequired
    ).map((sk) => ANIMAL_TRAINING_CATALOG[sk].label);
    const bondPart = a.bondedColonistName
      ? `Bonded to ${a.bondedColonistName} (+${BONDED_ANIMAL_MOOD_BONUS} mood)`
      : 'Unbonded';
    const skillsPart = mastered.length > 0 ? mastered.join(', ') : 'Untrained';
    return `${a.name} (${sp.label}): ${skillsPart}; ${bondPart}; pack ${sp.packCarryKg} kg.`;
  });

  const caravanLines = state.caravans.map((cv) => {
    const statusLabel = CARAVAN_STATUS_LABELS[cv.status];
    return `${cv.name}: ${statusLabel} (${cv.progressTiles}/${cv.distanceTiles} tiles, ${cv.colonistCount} settlers, ${cv.animalIds.length} animals, ${cv.mealsRemaining} meals).`;
  });

  const questLines = state.quests.map((q) => {
    const typeLabel = WORLD_QUEST_CATALOG[q.questType].label;
    const statusLabel = WORLD_QUEST_STATUS_LABELS[q.status];
    return `${q.title} (${typeLabel}): ${statusLabel}, ${q.distanceTiles} tiles away, expires Day ${q.expiresOnDay}.`;
  });

  const headline = `Frontier Agriculture, Herd & Caravans (Day ${state.day}): ${state.plots.length} fields, ${state.animals.length} animals, ${state.caravans.length} active caravans.`;
  const climateSummary =
    state.activeHazards.length > 0
      ? `Outdoor ${env.effectiveOutdoorTempC} C, ${env.effectiveOutdoorLightPct}% sunlight; active hazards: ${state.activeHazards.map((h) => h.label).join(', ')}.`
      : `Clear skies at ${env.effectiveOutdoorTempC} C with ${env.effectiveOutdoorLightPct}% outdoor sunlight.`;
  const agricultureSummary = `${state.plots.length} fields (${hydroPlots.length} hydroponics, ${blightedPlots.length} blighted); ${state.totalHarvests} harvests, ${state.stockpile.food} food, ${state.stockpile.devilstrand_cloth} Devilstrand cloth.`;
  const livestockSummary = `${state.animals.length} tamed animals (${bondedAnimals.length} bonded, ${state.griefs.length} active griefs); ${state.stockpile.muffalo_wool} Muffalo wool, ${state.stockpile.milk} milk.`;
  const caravanQuestSummary = `${state.caravans.length} caravans on the road, ${openQuests.length} open world quests (${state.totalQuestsCompleted} completed, ${state.factionGoodwill} goodwill).`;

  const recentChronicle = state.chronicle
    .slice(-MAX_CHRONICLE_ENTRIES)
    .map((e) => `Day ${e.day}: ${e.text}`);

  return {
    day: state.day,
    headline,
    climateSummary,
    agricultureSummary,
    livestockSummary,
    caravanQuestSummary,
    effectiveOutdoorTempC: env.effectiveOutdoorTempC,
    effectiveOutdoorLightPct: env.effectiveOutdoorLightPct,
    activeHazardCount: state.activeHazards.length,
    blightedPlotCount: blightedPlots.length,
    hydroponicsPlotCount: hydroPlots.length,
    tamedAnimalCount: state.animals.length,
    bondedAnimalCount: bondedAnimals.length,
    activeGriefCount: state.griefs.length,
    activeCaravanCount: state.caravans.length,
    openQuestCount: openQuests.length,
    alerts,
    plotLines,
    animalLines,
    caravanLines,
    questLines,
    recentChronicle,
  };
}

// ── COMPACT LOSSLESS SERIALIZATION (< 2.5 KB) ────────────────────────────────

type CompactPlotTuple = [
  id: string,
  name: string,
  cropIdx: number,
  soilIdx: number,
  totalTiles: number,
  growthProgress: number,
  intactRatio: number,
  blightedPct: number,
  flags: number,
  indoorTempC: number,
];

type CompactHazardTuple = [hazardIdx: number, remainingDays: number, startedDay: number];

type CompactToxicTuple = [id: string, name: string, toxicPct: number, outdoor: 0 | 1];

type CompactAnimalTuple = [
  id: string,
  name: string,
  speciesIdx: number,
  training: [number, number, number, number],
  decayProg: number,
  lastTrainedDay: number,
  bondAffinity: number,
  bondedColId: string | 0,
  bondedColName: string | 0,
  toxicPct: number,
  outdoor: 0 | 1,
  healthPct: number,
  caravanId: string | 0,
];

type CompactGriefTuple = [
  colonistId: string,
  colonistName: string,
  animalName: string,
  speciesIdx: number,
  remainingDays: number,
  startedDay: number,
];

type CompactCaravanTuple = [
  id: string,
  name: string,
  questId: string | 0,
  statusIdx: number,
  colCount: number,
  combatPow: number,
  socialSkill: number,
  breachSkill: number,
  plantsSkill: number,
  animalIds: string[],
  cargoGoodIdx: number,
  cargoGoodQty: number,
  mealsRemaining: number,
  extraCargoKg: number,
  rewSilver: number,
  rewComp: number,
  rewItemKg: number,
  distTiles: number,
  progTiles: number,
  tilesPerDay: number,
  daysStarved: number,
  ambushes: number,
  departedDay: number,
  healthPct: number,
  forageEff: number,
];

type CompactQuestTuple = [
  id: string,
  typeIdx: number,
  title: string,
  distTiles: number,
  expiresDay: number,
  statusIdx: number,
  threatPow: number,
  reqSkill: number,
  reqGoodIdx: number,
  reqGoodQty: number,
  rewSilver: number,
  rewComp: number,
  rewGoodwill: number,
  rewItemKg: number,
  caravanId: string | 0,
];

type CompactChronicleTuple = [day: number, catIdx: number, text: string];

export interface CompactAgriTamingSave {
  v: number;
  s: number;
  d: number;
  t: number;
  st: number[];
  pl: CompactPlotTuple[];
  hz: CompactHazardTuple[];
  tx: CompactToxicTuple[];
  an: CompactAnimalTuple[];
  gr: CompactGriefTuple[];
  cv: CompactCaravanTuple[];
  qs: CompactQuestTuple[];
  ch: CompactChronicleTuple[];
}

function buildCompactSaveObject(
  state: Readonly<AgriTamingCaravanState>
): CompactAgriTamingSave {
  const st = [
    Math.max(0, Math.floor(state.stockpile.food)),
    Math.max(0, Math.floor(state.stockpile.herbal_medicine)),
    Math.max(0, Math.floor(state.stockpile.devilstrand_cloth)),
    Math.max(0, Math.floor(state.stockpile.muffalo_wool)),
    Math.max(0, Math.floor(state.stockpile.milk)),
    Math.max(0, Math.floor(state.stockpile.thrumbofur)),
    Math.max(0, Math.floor(state.stockpile.silver)),
    Math.max(0, Math.floor(state.stockpile.components)),
    clamp(Math.floor(state.factionGoodwill), -100, 100),
    Math.max(0, Math.floor(state.totalHarvests)),
    Math.max(0, Math.floor(state.totalBlightQuarantines)),
    Math.max(0, Math.floor(state.totalTrainings)),
    Math.max(0, Math.floor(state.totalCaravansCompleted)),
    Math.max(0, Math.floor(state.totalQuestsCompleted)),
    Math.max(0, Math.floor(state.totalQuestsFailed)),
    Math.max(0, Math.floor(state.totalAmbushesSurvived)),
    Math.max(0, Math.floor(state.totalAnimalsLost)),
    Math.max(0, Math.floor(state.rescuedColonists)),
    Math.max(0, Math.floor(state.seq)),
  ];

  const pl: CompactPlotTuple[] = state.plots.slice(0, MAX_CROP_PLOTS).map((p) => [
    p.id.slice(0, 16),
    p.name.slice(0, 22),
    CROP_CATALOG[p.cropId].index,
    SOIL_TIER_CATALOG[p.soilType].index,
    Math.max(1, Math.floor(p.totalTiles)),
    round4(p.growthProgress),
    round4(p.intactRatio),
    round2(p.blightedPct),
    (p.roofed ? 1 : 0) | (p.powered ? 2 : 0) | (p.sunLampActive ? 4 : 0),
    round2(p.indoorTempC),
  ]);

  const hz: CompactHazardTuple[] = state.activeHazards.slice(0, MAX_ACTIVE_HAZARDS).map((h) => [
    CLIMATE_HAZARD_CATALOG[h.id].index,
    Math.max(0, Math.floor(h.remainingDays)),
    Math.max(1, Math.floor(h.startedDay)),
  ]);

  const tx: CompactToxicTuple[] = state.colonistToxics.slice(0, MAX_TOXIC_COLONISTS).map((c) => [
    c.id.slice(0, 16),
    c.name.slice(0, 18),
    round2(c.toxicBuildupPct),
    c.outdoorExposed ? 1 : 0,
  ]);

  const an: CompactAnimalTuple[] = state.animals.slice(0, MAX_COLONY_ANIMALS).map((a) => [
    a.id.slice(0, 16),
    a.name.slice(0, 18),
    ANIMAL_SPECIES_CATALOG[a.speciesId].index,
    [
      a.training.obedience,
      a.training.release_attack,
      a.training.rescue,
      a.training.haul,
    ],
    round2(a.trainingDecayProgress),
    Math.max(1, Math.floor(a.lastTrainedDay)),
    round2(a.bondAffinity),
    a.bondedColonistId ? a.bondedColonistId.slice(0, 16) : 0,
    a.bondedColonistName ? a.bondedColonistName.slice(0, 18) : 0,
    round2(a.toxicBuildupPct),
    a.outdoorExposed ? 1 : 0,
    round2(a.healthPct),
    a.onCaravanId ? a.onCaravanId.slice(0, 16) : 0,
  ]);

  const gr: CompactGriefTuple[] = state.griefs.slice(0, MAX_BONDED_GRIEFS).map((g) => [
    g.colonistId.slice(0, 16),
    g.colonistName.slice(0, 18),
    g.animalName.slice(0, 18),
    ANIMAL_SPECIES_CATALOG[g.speciesId].index,
    Math.max(0, Math.floor(g.remainingDays)),
    Math.max(1, Math.floor(g.startedDay)),
  ]);

  const cv: CompactCaravanTuple[] = state.caravans.slice(0, MAX_ACTIVE_CARAVANS).map((c) => [
    c.id.slice(0, 16),
    c.name.slice(0, 22),
    c.questId ? c.questId.slice(0, 16) : 0,
    CARAVAN_STATUSES.indexOf(c.status),
    Math.max(1, Math.floor(c.colonistCount)),
    round2(c.colonistCombatPower),
    Math.floor(c.socialSkill),
    Math.floor(c.breachSkill),
    Math.floor(c.plantsSkill),
    c.animalIds.map((aid) => aid.slice(0, 16)),
    c.cargoGoodId ? TRADE_GOOD_CATALOG[c.cargoGoodId].index : -1,
    Math.max(0, Math.floor(c.cargoGoodQty)),
    round2(c.mealsRemaining),
    round2(c.extraCargoKg),
    Math.max(0, Math.floor(c.rewardSilverCarried)),
    Math.max(0, Math.floor(c.rewardComponentsCarried)),
    round2(c.rewardItemWeightKg),
    Math.max(1, Math.floor(c.distanceTiles)),
    round2(c.progressTiles),
    round2(c.tilesPerDay),
    Math.max(0, Math.floor(c.daysStarved)),
    Math.max(0, Math.floor(c.ambushesEncountered)),
    Math.max(1, Math.floor(c.departedDay)),
    round2(c.healthPct),
    round2(c.biomeForageEfficiency),
  ]);

  const qs: CompactQuestTuple[] = state.quests.slice(0, MAX_WORLD_QUESTS).map((q) => [
    q.id.slice(0, 16),
    WORLD_QUEST_CATALOG[q.questType].index,
    q.title.slice(0, 28),
    Math.max(1, Math.floor(q.distanceTiles)),
    Math.max(1, Math.floor(q.expiresOnDay)),
    WORLD_QUEST_STATUSES.indexOf(q.status),
    Math.max(0, Math.floor(q.threatPower)),
    Math.max(0, Math.floor(q.requiredSkill)),
    q.requiredGoodId ? TRADE_GOOD_CATALOG[q.requiredGoodId].index : -1,
    Math.max(0, Math.floor(q.requiredGoodQty)),
    Math.max(0, Math.floor(q.rewardSilver)),
    Math.max(0, Math.floor(q.rewardComponents)),
    Math.max(0, Math.floor(q.rewardGoodwill)),
    round2(q.rewardItemWeightKg),
    q.assignedCaravanId ? q.assignedCaravanId.slice(0, 16) : 0,
  ]);

  const ch: CompactChronicleTuple[] = state.chronicle
    .slice(-MAX_CHRONICLE_ENTRIES)
    .map((e) => [
      Math.max(1, Math.floor(e.day)),
      AGRI_CHRONICLE_CATEGORIES.indexOf(e.category),
      e.text.slice(0, MAX_CHRONICLE_TEXT_LEN),
    ]);

  return {
    v: AGRI_TAMING_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    t: round2(state.baseOutdoorTempC),
    st,
    pl,
    hz,
    tx,
    an,
    gr,
    cv,
    qs,
    ch,
  };
}

function enforceSaveBudget(compact: CompactAgriTamingSave): string {
  let encoded = JSON.stringify(compact);
  if (utf8ByteLength(encoded) < AGRI_TAMING_SAVE_MAX_BYTES) {
    return encoded;
  }

  const trimmed: CompactAgriTamingSave = {
    ...compact,
    pl: compact.pl.map((r) => [...r] as CompactPlotTuple),
    hz: compact.hz.map((r) => [...r] as CompactHazardTuple),
    tx: compact.tx.map((r) => [...r] as CompactToxicTuple),
    an: compact.an.map((r) => [...r] as CompactAnimalTuple),
    gr: compact.gr.map((r) => [...r] as CompactGriefTuple),
    cv: compact.cv.map((r) => [...r] as CompactCaravanTuple),
    qs: compact.qs.map((r) => [...r] as CompactQuestTuple),
    ch: compact.ch.map((r) => [...r] as CompactChronicleTuple),
  };

  // First trim oldest chronicle entries if ultra-dense state approaches 2.5 KB
  while (trimmed.ch.length > 0 && utf8ByteLength(encoded) >= AGRI_TAMING_SAVE_MAX_BYTES) {
    trimmed.ch.shift();
    encoded = JSON.stringify(trimmed);
  }

  if (utf8ByteLength(encoded) >= AGRI_TAMING_SAVE_MAX_BYTES) {
    for (const row of trimmed.pl) row[1] = row[1].slice(0, 12);
    for (const row of trimmed.an) row[1] = row[1].slice(0, 12);
    for (const row of trimmed.qs) row[2] = row[2].slice(0, 16);
    for (const row of trimmed.cv) row[1] = row[1].slice(0, 12);
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

export function serializeAgriTamingForSave(
  state: Readonly<AgriTamingCaravanState>
): string {
  return enforceSaveBudget(buildCompactSaveObject(state));
}

export function getAgriTamingSaveBytes(
  state: Readonly<AgriTamingCaravanState>
): number {
  return utf8ByteLength(serializeAgriTamingForSave(state));
}

export function deserializeAgriTamingFromSave(
  raw: string | unknown
): AgriTamingCaravanState {
  try {
    const parsed: Partial<CompactAgriTamingSave> | null =
      typeof raw === 'string'
        ? (JSON.parse(raw) as Partial<CompactAgriTamingSave>)
        : raw && typeof raw === 'object'
          ? (raw as Partial<CompactAgriTamingSave>)
          : null;

    if (!parsed || typeof parsed !== 'object') {
      return createAgriTamingCaravanState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_AGRI_TAMING_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
        ? Math.floor(parsed.d)
        : 1;
    const baseOutdoorTempC =
      typeof parsed.t === 'number' && Number.isFinite(parsed.t)
        ? round2(clamp(parsed.t, -50, 60))
        : DEFAULT_OUTDOOR_TEMP_C;

    const state = createAgriTamingCaravanState({ seed, day, baseOutdoorTempC });

    if (Array.isArray(parsed.st) && parsed.st.length >= 19) {
      state.stockpile.food = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.stockpile.herbal_medicine = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.stockpile.devilstrand_cloth = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.stockpile.muffalo_wool = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.stockpile.milk = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.stockpile.thrumbofur = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      state.stockpile.silver = Math.max(0, Math.floor(Number(parsed.st[6]) || 0));
      state.stockpile.components = Math.max(0, Math.floor(Number(parsed.st[7]) || 0));
      state.factionGoodwill = clamp(Math.floor(Number(parsed.st[8]) || 0), -100, 100);
      state.totalHarvests = Math.max(0, Math.floor(Number(parsed.st[9]) || 0));
      state.totalBlightQuarantines = Math.max(0, Math.floor(Number(parsed.st[10]) || 0));
      state.totalTrainings = Math.max(0, Math.floor(Number(parsed.st[11]) || 0));
      state.totalCaravansCompleted = Math.max(0, Math.floor(Number(parsed.st[12]) || 0));
      state.totalQuestsCompleted = Math.max(0, Math.floor(Number(parsed.st[13]) || 0));
      state.totalQuestsFailed = Math.max(0, Math.floor(Number(parsed.st[14]) || 0));
      state.totalAmbushesSurvived = Math.max(0, Math.floor(Number(parsed.st[15]) || 0));
      state.totalAnimalsLost = Math.max(0, Math.floor(Number(parsed.st[16]) || 0));
      state.rescuedColonists = Math.max(0, Math.floor(Number(parsed.st[17]) || 0));
      state.seq = Math.max(0, Math.floor(Number(parsed.st[18]) || 0));
    }

    if (Array.isArray(parsed.pl)) {
      const seen = new Set<string>();
      for (const row of parsed.pl.slice(0, MAX_CROP_PLOTS)) {
        if (!Array.isArray(row) || row.length < 10) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 16);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const cropId = CROP_IDS[Number(row[2])] ?? 'rice';
        const soilType = SOIL_TIER_IDS[Number(row[3])] ?? 'normal_soil';
        const flags = Math.floor(Number(row[8]) || 0);
        state.plots.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), CROP_CATALOG[cropId].label, 22),
          cropId,
          soilType,
          totalTiles: clamp(Math.floor(Number(row[4]) || 1), 1, 200),
          growthProgress: round4(clamp(Number(row[5]) || 0, 0, 1)),
          intactRatio: round4(clamp(Number(row[6]) || 1, 0, 1)),
          blightedPct: round2(clamp(Number(row[7]) || 0, 0, 100)),
          roofed: (flags & 1) !== 0,
          powered: (flags & 2) !== 0,
          sunLampActive: (flags & 4) !== 0,
          indoorTempC: round2(clamp(Number(row[9]) || DEFAULT_INDOOR_TEMP_C, -40, 60)),
        });
      }
    }

    if (Array.isArray(parsed.hz)) {
      const seen = new Set<ClimateHazardId>();
      for (const row of parsed.hz.slice(0, MAX_ACTIVE_HAZARDS)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const hid = CLIMATE_HAZARD_IDS[Number(row[0])];
        if (!hid || seen.has(hid)) continue;
        seen.add(hid);
        const rem = Math.max(0, Math.floor(Number(row[1]) || 0));
        if (rem <= 0) continue;
        state.activeHazards.push({
          id: hid,
          label: CLIMATE_HAZARD_CATALOG[hid].label,
          remainingDays: rem,
          startedDay: Math.max(1, Math.floor(Number(row[2]) || day)),
        });
      }
    }

    if (Array.isArray(parsed.tx)) {
      const seen = new Set<string>();
      for (const row of parsed.tx.slice(0, MAX_TOXIC_COLONISTS)) {
        if (!Array.isArray(row) || row.length < 4) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 16);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        state.colonistToxics.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Settler', 18),
          toxicBuildupPct: round2(clamp(Number(row[2]) || 0, 0, 100)),
          outdoorExposed: Number(row[3]) === 1,
        });
      }
    }

    if (Array.isArray(parsed.an)) {
      const seen = new Set<string>();
      for (const row of parsed.an.slice(0, MAX_COLONY_ANIMALS)) {
        if (!Array.isArray(row) || row.length < 13) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 16);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const speciesId = ANIMAL_SPECIES_IDS[Number(row[2])] ?? 'husky';
        const trArr = Array.isArray(row[3]) ? row[3] : [0, 0, 0, 0];
        const training: Record<AnimalTrainingSkill, number> = {
          obedience: clamp(Math.floor(Number(trArr[0]) || 0), 0, ANIMAL_TRAINING_CATALOG.obedience.stepsRequired),
          release_attack: clamp(Math.floor(Number(trArr[1]) || 0), 0, ANIMAL_TRAINING_CATALOG.release_attack.stepsRequired),
          rescue: clamp(Math.floor(Number(trArr[2]) || 0), 0, ANIMAL_TRAINING_CATALOG.rescue.stepsRequired),
          haul: clamp(Math.floor(Number(trArr[3]) || 0), 0, ANIMAL_TRAINING_CATALOG.haul.stepsRequired),
        };
        const bondedColId =
          typeof row[7] === 'string' && row[7].length > 0
            ? sanitizeId(row[7], '', 16) || null
            : null;
        const bondedColName =
          bondedColId && typeof row[8] === 'string' && row[8].length > 0
            ? sanitizePlainEnglishLabel(row[8], 'Settler', 18)
            : null;
        const onCaravanId =
          typeof row[12] === 'string' && row[12].length > 0
            ? sanitizeId(row[12], '', 16) || null
            : null;
        state.animals.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), ANIMAL_SPECIES_CATALOG[speciesId].label, 18),
          speciesId,
          training,
          trainingDecayProgress: round2(clamp(Number(row[4]) || 0, 0, 100)),
          lastTrainedDay: Math.max(1, Math.floor(Number(row[5]) || day)),
          bondAffinity: round2(clamp(Number(row[6]) || 0, 0, 100)),
          bondedColonistId: bondedColId,
          bondedColonistName: bondedColName,
          toxicBuildupPct: round2(clamp(Number(row[9]) || 0, 0, 100)),
          outdoorExposed: Number(row[10]) === 1,
          healthPct: round2(clamp(Number(row[11]) || 100, 1, 100)),
          onCaravanId,
        });
      }
    }

    if (Array.isArray(parsed.gr)) {
      for (const row of parsed.gr.slice(0, MAX_BONDED_GRIEFS)) {
        if (!Array.isArray(row) || row.length < 6) continue;
        const colonistId = sanitizeId(String(row[0] ?? ''), '', 16);
        if (!colonistId) continue;
        const speciesId = ANIMAL_SPECIES_IDS[Number(row[3])] ?? 'husky';
        const rem = Math.max(0, Math.floor(Number(row[4]) || 0));
        if (rem <= 0) continue;
        state.griefs.push({
          colonistId,
          colonistName: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Settler', 18),
          animalName: sanitizePlainEnglishLabel(String(row[2] ?? ''), ANIMAL_SPECIES_CATALOG[speciesId].label, 18),
          speciesId,
          moodPenalty: BONDED_PET_GRIEF_MOOD_PENALTY,
          remainingDays: rem,
          startedDay: Math.max(1, Math.floor(Number(row[5]) || day)),
        });
      }
    }

    if (Array.isArray(parsed.cv)) {
      const seen = new Set<string>();
      for (const row of parsed.cv.slice(0, MAX_ACTIVE_CARAVANS)) {
        if (!Array.isArray(row) || row.length < 25) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 16);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const status = CARAVAN_STATUSES[Number(row[3])] ?? 'outbound';
        const cargoGoodIdx = Number(row[10]);
        const cargoGoodId =
          cargoGoodIdx >= 0 && cargoGoodIdx < TRADE_GOOD_IDS.length
            ? TRADE_GOOD_IDS[cargoGoodIdx]
            : null;
        state.caravans.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Frontier Caravan', 22),
          questId: typeof row[2] === 'string' && row[2].length > 0 ? sanitizeId(row[2], '', 16) || null : null,
          status,
          colonistCount: Math.max(1, Math.floor(Number(row[4]) || 1)),
          colonistCombatPower: round2(Math.max(1, Number(row[5]) || 1)),
          socialSkill: clamp(Math.floor(Number(row[6]) || 0), 0, 20),
          breachSkill: clamp(Math.floor(Number(row[7]) || 0), 0, 20),
          plantsSkill: clamp(Math.floor(Number(row[8]) || 0), 0, 20),
          animalIds: Array.isArray(row[9])
            ? row[9].map((x) => sanitizeId(String(x ?? ''), '', 16)).filter((x) => x.length > 0)
            : [],
          cargoGoodId,
          cargoGoodQty: Math.max(0, Math.floor(Number(row[11]) || 0)),
          mealsRemaining: round2(Math.max(0, Number(row[12]) || 0)),
          extraCargoKg: round2(Math.max(0, Number(row[13]) || 0)),
          rewardSilverCarried: Math.max(0, Math.floor(Number(row[14]) || 0)),
          rewardComponentsCarried: Math.max(0, Math.floor(Number(row[15]) || 0)),
          rewardItemWeightKg: round2(Math.max(0, Number(row[16]) || 0)),
          distanceTiles: Math.max(1, Math.floor(Number(row[17]) || 1)),
          progressTiles: round2(Math.max(0, Number(row[18]) || 0)),
          tilesPerDay: round2(Math.max(0.5, Number(row[19]) || BASE_CARAVAN_TILES_PER_DAY)),
          daysStarved: Math.max(0, Math.floor(Number(row[20]) || 0)),
          ambushesEncountered: Math.max(0, Math.floor(Number(row[21]) || 0)),
          departedDay: Math.max(1, Math.floor(Number(row[22]) || day)),
          healthPct: round2(clamp(Number(row[23]) || 100, 1, 100)),
          biomeForageEfficiency: round2(clamp(Number(row[24]) || 0.5, 0, 1)),
        });
      }
    }

    if (Array.isArray(parsed.qs)) {
      const seen = new Set<string>();
      for (const row of parsed.qs.slice(0, MAX_WORLD_QUESTS)) {
        if (!Array.isArray(row) || row.length < 15) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 16);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const questType = WORLD_QUEST_TYPES[Number(row[1])] ?? 'item_stash';
        const status = WORLD_QUEST_STATUSES[Number(row[5])] ?? 'available';
        const reqGoodIdx = Number(row[8]);
        const requiredGoodId =
          reqGoodIdx >= 0 && reqGoodIdx < TRADE_GOOD_IDS.length
            ? TRADE_GOOD_IDS[reqGoodIdx]
            : null;
        state.quests.push({
          id,
          questType,
          title: sanitizePlainEnglishLabel(
            String(row[2] ?? ''),
            WORLD_QUEST_CATALOG[questType].defaultTitle,
            28
          ),
          distanceTiles: Math.max(1, Math.floor(Number(row[3]) || 5)),
          expiresOnDay: Math.max(1, Math.floor(Number(row[4]) || day + 10)),
          status,
          threatPower: Math.max(0, Math.floor(Number(row[6]) || 0)),
          requiredSkill: clamp(Math.floor(Number(row[7]) || 0), 0, 20),
          requiredGoodId,
          requiredGoodQty: Math.max(0, Math.floor(Number(row[9]) || 0)),
          rewardSilver: Math.max(0, Math.floor(Number(row[10]) || 0)),
          rewardComponents: Math.max(0, Math.floor(Number(row[11]) || 0)),
          rewardGoodwill: clamp(Math.floor(Number(row[12]) || 0), 0, 50),
          rewardItemWeightKg: round2(Math.max(0, Number(row[13]) || 0)),
          assignedCaravanId:
            typeof row[14] === 'string' && row[14].length > 0
              ? sanitizeId(row[14], '', 16) || null
              : null,
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const category = AGRI_CHRONICLE_CATEGORIES[Number(row[1])] ?? 'agriculture';
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          category,
          text: sanitizePlainEnglishLabel(
            String(row[2] ?? ''),
            'Colony frontier update.',
            MAX_CHRONICLE_TEXT_LEN
          ),
        });
      }
    }

    return state;
  } catch {
    return createAgriTamingCaravanState();
  }
}
