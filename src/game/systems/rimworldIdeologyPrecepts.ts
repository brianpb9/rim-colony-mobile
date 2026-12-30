/**
 * RimWorld Ideology Precepts, 8 Memes, Moral Guide Conversion & Certainty,
 * Altar / Ideogram Ritual Quality Calculator (Awful..Unforgettable) &
 * 3 Sacred Relic Hunt Chains Core Engine
 * (Wave 64 Track 4 Standalone Pure Module).
 *
 * Pure, 100% deterministic (zero non-seeded RNG), zero-freebie, zero-enemy-nerf,
 * zero-arbitrage, 100% plain-English user-facing labels/chronicle/digest
 * (zero raw snake_case leaks), 32-char colonist ID preservation, and
 * lossless compact save strictly under 2.5 KB (<= 2560 bytes UTF-8).
 */

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const IDEOLOGY_SAVE_VERSION = 1;
export const IDEOLOGY_SAVE_MAX_BYTES = 2560; // Strict < 2.5 KB UTF-8 budget
export const DEFAULT_IDEOLOGY_SEED = 6404;

export const MAX_COLONIST_ID_LEN = 32; // Preserves real uid('col') 18-24 char IDs without truncation
export const MAX_CREED_ID_LEN = 32;
export const MAX_TRACKED_COLONISTS = 16;
export const MAX_ACTIVE_MEMES = 3;
export const MAX_IDEOLOGY_CHRONICLE_ENTRIES = 6;
export const MAX_CHRONICLE_TEXT_LEN = 88;

export const CERTAINTY_MIN = 0;
export const CERTAINTY_MAX = 100;
export const POST_CONVERSION_INITIAL_CERTAINTY_PCT = 50;
export const RITUAL_CONVERSION_INITIAL_CERTAINTY_PCT = 60;
export const MORAL_CONVERSION_COOLDOWN_DAYS = 3;
export const DAILY_CERTAINTY_REINFORCEMENT_PCT = 1.5;
export const DAILY_DISSENTER_CERTAINTY_DRIFT_PCT = 0.5;

export const RITUAL_COOLDOWN_DAYS = 6;
export const REFORM_DEVELOPMENT_POINT_COST = 6;

export const FLESH_PURITY_BIONIC_MOOD_PENALTY = -8;
export const FLESH_PURITY_NATURAL_MOOD_BONUS = 5;
export const TRANSHUMANIST_BIONIC_MOOD_BONUS = 6;
export const TRANSHUMANIST_SUPERCHARGER_MOOD_BONUS = 4;
export const TRANSHUMANIST_AGING_FLESH_MOOD_PENALTY = -5;
export const RAIDER_PEACEFUL_RESTLESS_DAYS = 12;
export const RAIDER_PEACEFUL_MOOD_PENALTY = -6;
export const RAIDER_RECENT_RAID_MOOD_BONUS = 6;
export const COLLECTIVIST_WORK_DRIVE_BONUS = 0.12;
export const COLLECTIVIST_LUXURY_MOOD_PENALTY = -4;
export const COLLECTIVIST_HUMBLE_MOOD_BONUS = 3;
export const TREE_CONNECTION_MASS_CUT_THRESHOLD = 5;
export const TREE_CONNECTION_MASS_CUT_PENALTY = -6;
export const TREE_CONNECTION_GROVE_MOOD_BONUS = 5;
export const HIGH_LIFE_BREW_MOOD_BONUS = 5;
export const HIGH_LIFE_DRY_MOOD_PENALTY = -3;
export const HIGH_LIFE_CRAFT_TRADE_BONUS_PCT = 10;
export const VOID_WORSHIP_RESEARCH_BONUS = 0.20;
export const VOID_WORSHIP_STUDY_MOOD_BONUS = 5;
export const VOID_WORSHIP_SUPPRESSION_PENALTY = -6;
export const TUNNELER_MINING_YIELD_BONUS = 0.25;
export const TUNNELER_UNDERGROUND_MOOD_BONUS = 4;
export const TUNNELER_DARKNESS_COMFORT_MOOD_BONUS = 3;
export const DISSENTER_FOREIGN_CREED_MOOD_PENALTY = -3;

export const RELIC_CLUES_REQUIRED = 3;
export const RELIC_RITUAL_QUALITY_BONUS_PCT = 10;
export const RELIC_PILGRIMAGE_GOODWILL_BONUS = 8;
export const RELIC_RECOVERY_MIN_POWER = 50;
export const RELIC_RECOVERY_SILVER_COST = 60;
export const RELIC_RECOVERY_MEALS_COST = 6;
export const RELIC_RECOVERY_DEV_POINTS = 3;

export const ZERO_ARBITRAGE_MIN_SPREAD_RATIO = 0.12;
export const ENEMY_STRENGTH_MULTIPLIER = 1.0; // Strict zero enemy nerfs invariant

// ── CORE UNION TYPES ─────────────────────────────────────────────────────────

export type IdeologyMemeId =
  | 'transhumanist'
  | 'flesh_purity'
  | 'tunneler'
  | 'raider'
  | 'collectivist'
  | 'tree_connection'
  | 'high_life'
  | 'void_worship';

export type PreceptId =
  | 'bionics_stance'
  | 'raiding_stance'
  | 'research_speed'
  | 'mining_yield'
  | 'tree_cutting'
  | 'darkness_comfort'
  | 'charity_stance'
  | 'slavery_stance'
  | 'feast_expectation'
  | 'combat_fervor'
  | 'anomaly_study'
  | 'execution_stance';

export type BionicsStance = 'abhorred' | 'neutral' | 'approved' | 'demanded';
export type RaidingStance = 'prohibited' | 'acceptable' | 'required';
export type ResearchSpeedStance = 'slowed' | 'standard' | 'accelerated' | 'zealous';
export type MiningYieldStance = 'standard' | 'proficient' | 'revered';
export type TreeCuttingStance = 'unrestricted' | 'disapproved' | 'prohibited';
export type DarknessComfortStance = 'disliked' | 'tolerated' | 'preferred';
export type CharityStance = 'unimportant' | 'worthwhile' | 'essential';
export type SlaveryStance = 'horrible' | 'disapproved' | 'honorable';
export type FeastExpectationStance = 'austere' | 'standard' | 'celebratory';
export type CombatFervorStance = 'defensive' | 'steadfast' | 'zealous';
export type AnomalyStudyStance = 'suppress' | 'cautious' | 'embrace';
export type ExecutionStance = 'abhorrent' | 'justified_only' | 'respected';

export interface IdeologyPreceptConfig {
  bionics_stance: BionicsStance;
  raiding_stance: RaidingStance;
  research_speed: ResearchSpeedStance;
  mining_yield: MiningYieldStance;
  tree_cutting: TreeCuttingStance;
  darkness_comfort: DarknessComfortStance;
  charity_stance: CharityStance;
  slavery_stance: SlaveryStance;
  feast_expectation: FeastExpectationStance;
  combat_fervor: CombatFervorStance;
  anomaly_study: AnomalyStudyStance;
  execution_stance: ExecutionStance;
}

export type PreceptStanceValue = IdeologyPreceptConfig[PreceptId];

export type RoomImpressivenessTier =
  | 'awful'
  | 'dull'
  | 'mediocre'
  | 'decent'
  | 'slightly_impressive'
  | 'very_impressive'
  | 'unbelievably_impressive';

export type IdeologyRitualId =
  | 'lantern_festival'
  | 'duel_gladiator'
  | 'conversion_ceremony'
  | 'funeral_remembrance'
  | 'relic_veneration';

export type RitualOutcomeTier = 'awful' | 'boring' | 'fun' | 'unforgettable';

export type SacredRelicId =
  | 'solar_chalice'
  | 'archon_codex'
  | 'hearthstone_crown';

export type RelicStatus = 'rumored' | 'investigating' | 'location_revealed' | 'recovered' | 'enshrined';

export type RelicClueSource =
  | 'completed_quest'
  | 'ancient_vault'
  | 'raid_intel'
  | 'monolith_archive';

export type AnomalyPosture = 'none' | 'studied' | 'suppressed';

export type IdeologyChronicleCategory =
  | 'creed'
  | 'conversion'
  | 'ritual'
  | 'relic'
  | 'precept';

// ── ORDERED LOOKUP ARRAYS ────────────────────────────────────────────────────

export const IDEOLOGY_MEME_IDS: readonly IdeologyMemeId[] = [
  'transhumanist',
  'flesh_purity',
  'tunneler',
  'raider',
  'collectivist',
  'tree_connection',
  'high_life',
  'void_worship',
] as const;

export const PRECEPT_IDS: readonly PreceptId[] = [
  'bionics_stance',
  'raiding_stance',
  'research_speed',
  'mining_yield',
  'tree_cutting',
  'darkness_comfort',
  'charity_stance',
  'slavery_stance',
  'feast_expectation',
  'combat_fervor',
  'anomaly_study',
  'execution_stance',
] as const;

export const ROOM_IMPRESSIVENESS_TIERS: readonly RoomImpressivenessTier[] = [
  'awful',
  'dull',
  'mediocre',
  'decent',
  'slightly_impressive',
  'very_impressive',
  'unbelievably_impressive',
] as const;

export const RITUAL_IDS: readonly IdeologyRitualId[] = [
  'lantern_festival',
  'duel_gladiator',
  'conversion_ceremony',
  'funeral_remembrance',
  'relic_veneration',
] as const;

export const RITUAL_OUTCOME_TIERS: readonly RitualOutcomeTier[] = [
  'awful',
  'boring',
  'fun',
  'unforgettable',
] as const;

export const SACRED_RELIC_IDS: readonly SacredRelicId[] = [
  'solar_chalice',
  'archon_codex',
  'hearthstone_crown',
] as const;

export const RELIC_STATUSES: readonly RelicStatus[] = [
  'rumored',
  'investigating',
  'location_revealed',
  'recovered',
  'enshrined',
] as const;

export const RELIC_CLUE_SOURCES: readonly RelicClueSource[] = [
  'completed_quest',
  'ancient_vault',
  'raid_intel',
  'monolith_archive',
] as const;

export const ANOMALY_POSTURES: readonly AnomalyPosture[] = [
  'none',
  'studied',
  'suppressed',
] as const;

export const IDEOLOGY_CHRONICLE_CATEGORIES: readonly IdeologyChronicleCategory[] = [
  'creed',
  'conversion',
  'ritual',
  'relic',
  'precept',
] as const;

// ── CATALOG DEFINITIONS ──────────────────────────────────────────────────────

export interface IdeologyMemeSpec {
  readonly id: IdeologyMemeId;
  readonly index: number;
  readonly label: string;
  readonly tagline: string;
  readonly description: string;
  readonly conflictsWith: readonly IdeologyMemeId[];
  readonly forcedPrecepts: Readonly<Partial<IdeologyPreceptConfig>>;
}

export const IDEOLOGY_MEME_CATALOG: Readonly<Record<IdeologyMemeId, IdeologyMemeSpec>> = Object.freeze({
  transhumanist: {
    id: 'transhumanist',
    index: 0,
    label: 'Transhumanist',
    tagline: 'Flesh is frail; bionics and neural superchargers are destiny.',
    description:
      'Adherents prize bionic implants, neural superchargers, and accelerated research while resenting unaugmented aging flesh.',
    conflictsWith: ['flesh_purity'],
    forcedPrecepts: {
      bionics_stance: 'demanded',
      research_speed: 'accelerated',
    },
  },
  flesh_purity: {
    id: 'flesh_purity',
    index: 1,
    label: 'Flesh Purity',
    tagline: 'The natural human form is sacred and must remain untouched.',
    description:
      'Adherents cherish natural bodies (+5 mood) and strongly abhor artificial bionic implants (-8 mood).',
    conflictsWith: ['transhumanist'],
    forcedPrecepts: {
      bionics_stance: 'abhorred',
    },
  },
  tunneler: {
    id: 'tunneler',
    index: 2,
    label: 'Tunneler',
    tagline: 'True safety and bounty lie beneath deep mountain stone.',
    description:
      'Adherents excel at underground mining (+25% yield), relish fungal harvests, and comfortably ignore darkness.',
    conflictsWith: [],
    forcedPrecepts: {
      mining_yield: 'revered',
      darkness_comfort: 'preferred',
    },
  },
  raider: {
    id: 'raider',
    index: 3,
    label: 'Raider',
    tagline: 'Strength belongs to those who strike across the frontier.',
    description:
      'Adherents gain combat discipline and morale after offensive raids, but suffer -6 restless mood if peaceful beyond 12 days.',
    conflictsWith: [],
    forcedPrecepts: {
      raiding_stance: 'required',
      combat_fervor: 'zealous',
    },
  },
  collectivist: {
    id: 'collectivist',
    index: 4,
    label: 'Collectivist',
    tagline: 'The colony endures through shared labor and humble unity.',
    description:
      'Adherents drive colony labor 12% faster and reject selfish personal luxury in favor of communal solidarity.',
    conflictsWith: [],
    forcedPrecepts: {
      feast_expectation: 'austere',
    },
  },
  tree_connection: {
    id: 'tree_connection',
    index: 5,
    label: 'Tree Connection',
    tagline: 'Living groves shelter both spirit and settlement.',
    description:
      'Adherents draw peace from untouched groves (+5 mood) and suffer -6 mood when mass tree cutting mars the land.',
    conflictsWith: [],
    forcedPrecepts: {
      tree_cutting: 'prohibited',
    },
  },
  high_life: {
    id: 'high_life',
    index: 6,
    label: 'High Life',
    tagline: 'Warm tea, spirited brews, and artisan craft unite every traveler.',
    description:
      'Adherents celebrate tea and brew festivals (+5 mood) and negotiate fair craft trade margins with frontier merchants.',
    conflictsWith: [],
    forcedPrecepts: {
      feast_expectation: 'celebratory',
    },
  },
  void_worship: {
    id: 'void_worship',
    index: 7,
    label: 'Void Worship',
    tagline: 'The Monolith whispers truths beyond mortal boundaries.',
    description:
      'Adherents embrace Anomaly Monolith and Xeno-Ascension research (+20% speed) and resent void suppression (-6 mood).',
    conflictsWith: [],
    forcedPrecepts: {
      anomaly_study: 'embrace',
      research_speed: 'zealous',
    },
  },
});

export interface PreceptSpec<T extends string = string> {
  readonly id: PreceptId;
  readonly index: number;
  readonly label: string;
  readonly description: string;
  readonly stances: readonly T[];
  readonly stanceLabels: Readonly<Record<T, string>>;
  readonly defaultStance: T;
}

export const PRECEPT_CATALOG: Readonly<Record<PreceptId, PreceptSpec>> = Object.freeze({
  bionics_stance: {
    id: 'bionics_stance',
    index: 0,
    label: 'Body Modification',
    description: 'Governs how settlers feel about bionic parts, neural superchargers, and natural bodies.',
    stances: ['abhorred', 'neutral', 'approved', 'demanded'],
    stanceLabels: {
      abhorred: 'Abhorred',
      neutral: 'Neutral',
      approved: 'Approved',
      demanded: 'Demanded',
    },
    defaultStance: 'neutral',
  },
  raiding_stance: {
    id: 'raiding_stance',
    index: 1,
    label: 'Offensive Raiding',
    description: 'Determines whether settlers expect regular frontier raids or prefer peaceful restraint.',
    stances: ['prohibited', 'acceptable', 'required'],
    stanceLabels: {
      prohibited: 'Prohibited',
      acceptable: 'Acceptable',
      required: 'Required',
    },
    defaultStance: 'acceptable',
  },
  research_speed: {
    id: 'research_speed',
    index: 2,
    label: 'Research Doctrine',
    description: 'Sets the intellectual urgency applied at colony research benches and archives.',
    stances: ['slowed', 'standard', 'accelerated', 'zealous'],
    stanceLabels: {
      slowed: 'Traditional',
      standard: 'Standard',
      accelerated: 'Accelerated',
      zealous: 'Zealous',
    },
    defaultStance: 'standard',
  },
  mining_yield: {
    id: 'mining_yield',
    index: 3,
    label: 'Subterranean Mining',
    description: 'Shapes ore extraction mastery and morale inside mountain tunnels and fungal caverns.',
    stances: ['standard', 'proficient', 'revered'],
    stanceLabels: {
      standard: 'Standard',
      proficient: 'Proficient',
      revered: 'Revered',
    },
    defaultStance: 'standard',
  },
  tree_cutting: {
    id: 'tree_cutting',
    index: 4,
    label: 'Timber Harvesting',
    description: 'Regulates settler reverence for living forests versus clearing timber for construction.',
    stances: ['unrestricted', 'disapproved', 'prohibited'],
    stanceLabels: {
      unrestricted: 'Unrestricted',
      disapproved: 'Disapproved',
      prohibited: 'Prohibited',
    },
    defaultStance: 'unrestricted',
  },
  darkness_comfort: {
    id: 'darkness_comfort',
    index: 5,
    label: 'Darkness Preference',
    description: 'Controls whether dim light dampens spirits or sharpens subterranean focus.',
    stances: ['disliked', 'tolerated', 'preferred'],
    stanceLabels: {
      disliked: 'Disliked',
      tolerated: 'Tolerated',
      preferred: 'Preferred',
    },
    defaultStance: 'disliked',
  },
  charity_stance: {
    id: 'charity_stance',
    index: 6,
    label: 'Frontier Charity',
    description: 'Measures how strongly settlers value aiding refugees, travelers, and wounded strangers.',
    stances: ['unimportant', 'worthwhile', 'essential'],
    stanceLabels: {
      unimportant: 'Unimportant',
      worthwhile: 'Worthwhile',
      essential: 'Essential',
    },
    defaultStance: 'unimportant',
  },
  slavery_stance: {
    id: 'slavery_stance',
    index: 7,
    label: 'Captive Labor',
    description: 'Reflects the colony moral verdict on holding captive workers versus free citizens.',
    stances: ['horrible', 'disapproved', 'honorable'],
    stanceLabels: {
      horrible: 'Horrible',
      disapproved: 'Disapproved',
      honorable: 'Honorable',
    },
    defaultStance: 'disapproved',
  },
  feast_expectation: {
    id: 'feast_expectation',
    index: 8,
    label: 'Festivals and Brews',
    description: 'Balances austere communal discipline against celebratory tea, brews, and artisan markets.',
    stances: ['austere', 'standard', 'celebratory'],
    stanceLabels: {
      austere: 'Austere',
      standard: 'Standard',
      celebratory: 'Celebratory',
    },
    defaultStance: 'standard',
  },
  combat_fervor: {
    id: 'combat_fervor',
    index: 9,
    label: 'Martial Discipline',
    description: 'Guides settler battle focus and composure during frontier defense and expeditions.',
    stances: ['defensive', 'steadfast', 'zealous'],
    stanceLabels: {
      defensive: 'Defensive',
      steadfast: 'Steadfast',
      zealous: 'Zealous',
    },
    defaultStance: 'defensive',
  },
  anomaly_study: {
    id: 'anomaly_study',
    index: 10,
    label: 'Monolith Study',
    description: 'Determines whether settlers suppress strange monolith phenomena or embrace void study.',
    stances: ['suppress', 'cautious', 'embrace'],
    stanceLabels: {
      suppress: 'Suppress',
      cautious: 'Cautious',
      embrace: 'Embrace',
    },
    defaultStance: 'cautious',
  },
  execution_stance: {
    id: 'execution_stance',
    index: 11,
    label: 'Frontier Justice',
    description: 'Establishes settler sentiment toward capital punishment for captured raiders or prisoners.',
    stances: ['abhorrent', 'justified_only', 'respected'],
    stanceLabels: {
      abhorrent: 'Abhorrent',
      justified_only: 'Justified Only',
      respected: 'Respected',
    },
    defaultStance: 'justified_only',
  },
});

export const ROOM_IMPRESSIVENESS_LABELS: Readonly<Record<RoomImpressivenessTier, string>> = Object.freeze({
  awful: 'Awful',
  dull: 'Dull',
  mediocre: 'Mediocre',
  decent: 'Decent',
  slightly_impressive: 'Slightly Impressive',
  very_impressive: 'Very Impressive',
  unbelievably_impressive: 'Unbelievably Impressive',
});

export const ROOM_IMPRESSIVENESS_RITUAL_BONUS: Readonly<Record<RoomImpressivenessTier, number>> = Object.freeze({
  awful: 0,
  dull: 4,
  mediocre: 8,
  decent: 13,
  slightly_impressive: 18,
  very_impressive: 23,
  unbelievably_impressive: 28,
});

export interface FestivalResourceBundle {
  meals: number;
  wood: number;
  silver: number;
  teaBrew: number;
}

export interface RitualSpec {
  readonly id: IdeologyRitualId;
  readonly index: number;
  readonly label: string;
  readonly description: string;
  readonly cooldownDays: number;
  readonly resourceCost: Readonly<FestivalResourceBundle>;
  readonly requiresEnshrinedRelic: boolean;
  readonly requiresDissenterTarget: boolean;
  readonly grantsRecruitOnUnforgettable: boolean;
  readonly synergyMeme: IdeologyMemeId | null;
}

export const RITUAL_CATALOG: Readonly<Record<IdeologyRitualId, RitualSpec>> = Object.freeze({
  lantern_festival: {
    id: 'lantern_festival',
    index: 0,
    label: 'Sky Lantern Festival',
    description:
      'Settlers launch paper lanterns into the frontier night, uplifting spirits and beckoning friendly wanderers.',
    cooldownDays: RITUAL_COOLDOWN_DAYS,
    resourceCost: { meals: 6, wood: 40, silver: 30, teaBrew: 2 },
    requiresEnshrinedRelic: false,
    requiresDissenterTarget: false,
    grantsRecruitOnUnforgettable: true,
    synergyMeme: 'high_life',
  },
  duel_gladiator: {
    id: 'duel_gladiator',
    index: 1,
    label: 'Gladiator Duel',
    description:
      'A ceremonial test of frontier prowess that fires martial fervor and honors fearless combatants.',
    cooldownDays: RITUAL_COOLDOWN_DAYS,
    resourceCost: { meals: 4, wood: 20, silver: 40, teaBrew: 0 },
    requiresEnshrinedRelic: false,
    requiresDissenterTarget: false,
    grantsRecruitOnUnforgettable: true,
    synergyMeme: 'raider',
  },
  conversion_ceremony: {
    id: 'conversion_ceremony',
    index: 2,
    label: 'Conversion Ceremony',
    description:
      'The congregation gathers around the Altar to challenge a dissenter and welcome them into the colony creed.',
    cooldownDays: RITUAL_COOLDOWN_DAYS,
    resourceCost: { meals: 4, wood: 15, silver: 35, teaBrew: 0 },
    requiresEnshrinedRelic: false,
    requiresDissenterTarget: true,
    grantsRecruitOnUnforgettable: false,
    synergyMeme: 'collectivist',
  },
  funeral_remembrance: {
    id: 'funeral_remembrance',
    index: 3,
    label: 'Funeral Remembrance',
    description:
      'A solemn vigil honoring fallen companions, easing grief and binding survivors together.',
    cooldownDays: RITUAL_COOLDOWN_DAYS,
    resourceCost: { meals: 4, wood: 30, silver: 25, teaBrew: 0 },
    requiresEnshrinedRelic: false,
    requiresDissenterTarget: false,
    grantsRecruitOnUnforgettable: false,
    synergyMeme: 'tree_connection',
  },
  relic_veneration: {
    id: 'relic_veneration',
    index: 4,
    label: 'Relic Veneration',
    description:
      'A sacred rite before an enshrined Frontier Relic that inspires pilgrims and strengthens ideological devotion.',
    cooldownDays: RITUAL_COOLDOWN_DAYS,
    resourceCost: { meals: 5, wood: 20, silver: 50, teaBrew: 1 },
    requiresEnshrinedRelic: true,
    requiresDissenterTarget: false,
    grantsRecruitOnUnforgettable: true,
    synergyMeme: 'void_worship',
  },
});

export interface RitualOutcomeSpec {
  readonly tier: RitualOutcomeTier;
  readonly index: number;
  readonly label: string;
  readonly moodDelta: number;
  readonly durationDays: number;
  readonly developmentPoints: number;
  readonly conversionCertaintyShift: number;
  readonly pilgrimageGoodwillBonus: number;
  readonly description: string;
}

export const RITUAL_OUTCOME_CATALOG: Readonly<Record<RitualOutcomeTier, RitualOutcomeSpec>> = Object.freeze({
  awful: {
    tier: 'awful',
    index: 0,
    label: 'Awful',
    moodDelta: -5,
    durationDays: 4,
    developmentPoints: 0,
    conversionCertaintyShift: 6, // Backfires, hardening dissenter certainty
    pilgrimageGoodwillBonus: -2,
    description: 'Disorganized and dreary; attendees leave embarrassed and disheartened.',
  },
  boring: {
    tier: 'boring',
    index: 1,
    label: 'Boring',
    moodDelta: -1,
    durationDays: 3,
    developmentPoints: 0,
    conversionCertaintyShift: -15,
    pilgrimageGoodwillBonus: 0,
    description: 'Routine and uninspired; the ceremony ends without lifting colony spirits.',
  },
  fun: {
    tier: 'fun',
    index: 2,
    label: 'Fun',
    moodDelta: 6,
    durationDays: 5,
    developmentPoints: 1,
    conversionCertaintyShift: -40,
    pilgrimageGoodwillBonus: 6,
    description: 'Warm, memorable, and uplifting; settlers carry renewed morale across the colony.',
  },
  unforgettable: {
    tier: 'unforgettable',
    index: 3,
    label: 'Unforgettable',
    moodDelta: 12,
    durationDays: 6,
    developmentPoints: 2,
    conversionCertaintyShift: -100, // Immediate conversion on Unforgettable Conversion Ceremony
    pilgrimageGoodwillBonus: 14,
    description: 'A transcendent frontier ceremony sparking deep devotion, development points, and renown.',
  },
});

export interface SacredRelicSpec {
  readonly id: SacredRelicId;
  readonly index: number;
  readonly label: string;
  readonly title: string;
  readonly description: string;
  readonly cluesRequired: number;
  readonly ritualQualityBonusPct: number;
  readonly pilgrimageGoodwillBonus: number;
  readonly colonyMoodBonus: number;
  readonly researchBonusPct: number;
  readonly recoveryMinPower: number;
  readonly recoveryCostSilver: number;
  readonly recoveryCostMeals: number;
}

export const SACRED_RELIC_CATALOG: Readonly<Record<SacredRelicId, SacredRelicSpec>> = Object.freeze({
  solar_chalice: {
    id: 'solar_chalice',
    index: 0,
    label: 'Solar Chalice',
    title: 'The Solar Chalice of First Dawn',
    description:
      'A gilded frontier chalice revered by wandering pilgrims; enshrining it uplifts temple hospitality and rites.',
    cluesRequired: RELIC_CLUES_REQUIRED,
    ritualQualityBonusPct: RELIC_RITUAL_QUALITY_BONUS_PCT,
    pilgrimageGoodwillBonus: RELIC_PILGRIMAGE_GOODWILL_BONUS,
    colonyMoodBonus: 2,
    researchBonusPct: 0,
    recoveryMinPower: RELIC_RECOVERY_MIN_POWER,
    recoveryCostSilver: RELIC_RECOVERY_SILVER_COST,
    recoveryCostMeals: RELIC_RECOVERY_MEALS_COST,
  },
  archon_codex: {
    id: 'archon_codex',
    index: 1,
    label: 'Archon Codex',
    title: 'The Obsidian Archon Codex',
    description:
      'An ancient illuminated codex containing lost frontier theorems; enshrining it inspires scholars and pilgrims.',
    cluesRequired: RELIC_CLUES_REQUIRED,
    ritualQualityBonusPct: RELIC_RITUAL_QUALITY_BONUS_PCT,
    pilgrimageGoodwillBonus: RELIC_PILGRIMAGE_GOODWILL_BONUS,
    colonyMoodBonus: 1,
    researchBonusPct: 4,
    recoveryMinPower: RELIC_RECOVERY_MIN_POWER + 5,
    recoveryCostSilver: RELIC_RECOVERY_SILVER_COST,
    recoveryCostMeals: RELIC_RECOVERY_MEALS_COST,
  },
  hearthstone_crown: {
    id: 'hearthstone_crown',
    index: 2,
    label: 'Hearthstone Crown',
    title: 'The Amber Hearthstone Crown',
    description:
      'A hand-forged frontier diadem symbolizing enduring shelter; enshrining it steadies morale across the settlement.',
    cluesRequired: RELIC_CLUES_REQUIRED,
    ritualQualityBonusPct: RELIC_RITUAL_QUALITY_BONUS_PCT,
    pilgrimageGoodwillBonus: RELIC_PILGRIMAGE_GOODWILL_BONUS,
    colonyMoodBonus: 2,
    researchBonusPct: 0,
    recoveryMinPower: RELIC_RECOVERY_MIN_POWER + 10,
    recoveryCostSilver: RELIC_RECOVERY_SILVER_COST,
    recoveryCostMeals: RELIC_RECOVERY_MEALS_COST,
  },
});

export const RELIC_STATUS_LABELS: Readonly<Record<RelicStatus, string>> = Object.freeze({
  rumored: 'Rumored',
  investigating: 'Investigating',
  location_revealed: 'Location Revealed',
  recovered: 'Recovered',
  enshrined: 'Enshrined on Altar',
});

export const RELIC_CLUE_SOURCE_LABELS: Readonly<Record<RelicClueSource, string>> = Object.freeze({
  completed_quest: 'Completed World Quest',
  ancient_vault: 'Ancient Vault Expedition',
  raid_intel: 'Captured Raid Intelligence',
  monolith_archive: 'Monolith Archive Decryption',
});

// ── STATE INTERFACES ─────────────────────────────────────────────────────────

export interface ColonyCreed {
  id: string;
  name: string;
  memes: IdeologyMemeId[];
  precepts: IdeologyPreceptConfig;
  developmentPoints: number;
  reformsCompleted: number;
}

export interface IdeologyColonistRecord {
  id: string; // Preserved up to MAX_COLONIST_ID_LEN (32 chars)
  name: string;
  creedId: string;
  creedName: string;
  certaintyPct: number; // 0..100
  ritualMoodDelta: number;
  ritualMoodRemainingDays: number;
  lastConvertedDay: number;
}

export interface AltarSanctuaryState {
  hasAltar: boolean;
  hasIdeogram: boolean;
  roomTier: RoomImpressivenessTier;
  reliquarySlots: number; // 1..3
}

export interface SacredRelicProgress {
  id: SacredRelicId;
  status: RelicStatus;
  cluesFound: number; // 0..3
  clueSourceHashes: number[]; // Prevents duplicate freebie replay of same quest/vault/raid
  discoveredDay: number;
  recoveredDay: number;
  enshrinedDay: number;
}

export interface ColonyIdeologyHistory {
  lastOffensiveRaidDay: number;
  recentTreesCut: number;
  lastTreeCutDay: number;
  lastCharityDay: number;
  lastCharityRefusedDay: number;
  lastExecutionDay: number;
  lastExecutionWasGuilty: boolean;
  lastTeaBrewDay: number;
  anomalyPosture: AnomalyPosture;
  colonyHasCaptiveLabor: boolean;
}

export interface IdeologyChronicleEntry {
  day: number;
  category: IdeologyChronicleCategory;
  text: string;
}

export interface RimworldIdeologyPreceptsState {
  version: number;
  seed: number;
  day: number;
  creed: ColonyCreed;
  moralGuideId: string | null;
  lastMoralConversionDay: number;
  altar: AltarSanctuaryState;
  festivalStockpile: FestivalResourceBundle;
  ritualLastPerformedDay: Record<IdeologyRitualId, number>;
  relics: Record<SacredRelicId, SacredRelicProgress>;
  pilgrimageGoodwill: number; // 0..100
  history: ColonyIdeologyHistory;
  colonists: IdeologyColonistRecord[];
  chronicle: IdeologyChronicleEntry[];
  totalConversionAttempts: number;
  totalConversions: number;
  totalConversionResistances: number;
  totalRitualsHeld: number;
  totalUnforgettableRituals: number;
  totalInspiredRecruits: number;
  totalCluesDiscovered: number;
  totalRelicsRecovered: number;
}

// ── RESULT & EVALUATION INTERFACES ───────────────────────────────────────────

export interface MemeValidationResult {
  valid: boolean;
  reason: string | null;
  memes: IdeologyMemeId[];
}

export interface PreceptThought {
  source: PreceptId | 'ritual' | 'creed_dissent' | 'relic';
  label: string;
  moodDelta: number;
  detail: string;
}

export interface ColonistPreceptContext {
  colonistId?: string;
  followsColonyCreed?: boolean;
  bionicsCount?: number;
  hasNeuralSupercharger?: boolean;
  ageYears?: number;
  isUnderground?: boolean;
  ateFungusMeal?: boolean;
  inDarkness?: boolean;
  nearSacredGrove?: boolean;
  hasSelfishLuxury?: boolean;
  consumedTeaOrBrew?: boolean;
  inActiveCombat?: boolean;
  daysSinceLastOffensiveRaidOverride?: number;
  recentTreesCutOverride?: number;
  anomalyPostureOverride?: AnomalyPosture;
  colonyHasCaptiveLaborOverride?: boolean;
}

export interface ColonistPreceptModifiers {
  colonistId: string;
  followsColonyCreed: boolean;
  moodDelta: number;
  preceptMoodDelta: number;
  ritualMoodDelta: number;
  relicMoodDelta: number;
  workSpeedMultiplier: number;
  researchSpeedMultiplier: number;
  anomalyResearchMultiplier: number;
  miningYieldMultiplier: number;
  combatPowerMultiplier: number;
  enemyStrengthMultiplier: number; // Strictly 1.0 (zero enemy nerfs)
  tradeCraftMarginBonusPct: number;
  ignoresDarkness: boolean;
  forbidsSelfishLuxury: boolean;
  raiderRestlessActive: boolean;
  thoughts: PreceptThought[];
  summary: string;
}

export interface MoralConversionParams {
  targetColonistId: string;
  guideColonistId?: string;
  guideSocialSkill: number;
  targetStubbornnessPct?: number;
  targetMoodPct?: number;
}

export interface MoralConversionResult {
  ok: boolean;
  reason: string | null;
  guideId: string | null;
  guideName: string | null;
  targetId: string;
  targetName: string | null;
  attempted: boolean;
  resisted: boolean;
  converted: boolean;
  certaintyBefore: number;
  certaintyAfter: number;
  certaintyDelta: number;
  resistanceChancePct: number;
  cooldownDaysApplied: number;
  summary: string;
}

export interface RitualQualityParams {
  ritualId: IdeologyRitualId;
  participantCount: number;
  moralGuidePresent: boolean;
  guideSocialSkill?: number;
  hasAltarOverride?: boolean;
  hasIdeogramOverride?: boolean;
  roomTierOverride?: RoomImpressivenessTier;
  enshrinedRelicCountOverride?: number;
  serveTeaBrewToast?: boolean;
}

export interface RitualQualityBreakdown {
  ritualId: IdeologyRitualId;
  ritualLabel: string;
  qualityPct: number;
  basePct: number;
  altarBonusPct: number;
  roomBonusPct: number;
  roomTier: RoomImpressivenessTier;
  roomTierLabel: string;
  participantCount: number;
  participantBonusPct: number;
  moralGuideBonusPct: number;
  relicShrineBonusPct: number;
  enshrinedRelicCount: number;
  memeSynergyBonusPct: number;
  expectedTier: RitualOutcomeTier;
  expectedTierLabel: string;
  summary: string;
}

export interface PerformIdeologyRitualParams {
  ritualId: IdeologyRitualId;
  participantIds?: readonly string[];
  participantCount?: number;
  moralGuidePresent?: boolean;
  guideSocialSkill?: number;
  targetDissenterId?: string;
  availableResources?: Partial<FestivalResourceBundle>;
  serveTeaBrewToast?: boolean;
  hasAltarOverride?: boolean;
  hasIdeogramOverride?: boolean;
  roomTierOverride?: RoomImpressivenessTier;
}

export interface PerformIdeologyRitualResult {
  ok: boolean;
  reason: string | null;
  ritualId: IdeologyRitualId;
  ritualLabel: string;
  quality: RitualQualityBreakdown | null;
  outcomeTier: RitualOutcomeTier | null;
  outcomeLabel: string | null;
  moodDelta: number;
  moodDurationDays: number;
  developmentPointsAwarded: number;
  inspiredRecruitTriggered: boolean;
  pilgrimageGoodwillDelta: number;
  conversionConverted: boolean;
  conversionCertaintyDelta: number;
  cooldownDaysApplied: number;
  resourcesSpent: FestivalResourceBundle;
  summary: string;
}

export interface AdvanceRelicInvestigationParams {
  relicId: SacredRelicId;
  source: RelicClueSource;
  sourceRefId: string;
  evidenceVerified?: boolean;
}

export interface AdvanceRelicInvestigationResult {
  ok: boolean;
  reason: string | null;
  relicId: SacredRelicId;
  relicLabel: string;
  source: RelicClueSource;
  sourceLabel: string;
  cluesBefore: number;
  cluesAfter: number;
  cluesRequired: number;
  locationRevealed: boolean;
  summary: string;
}

export interface RecoverSacredRelicParams {
  relicId: SacredRelicId;
  expeditionPower: number;
  availableResources?: Partial<FestivalResourceBundle>;
  autoEnshrine?: boolean;
}

export interface RecoverSacredRelicResult {
  ok: boolean;
  reason: string | null;
  relicId: SacredRelicId;
  relicLabel: string;
  recovered: boolean;
  enshrined: boolean;
  repelledByGuardians: boolean;
  requiredPower: number;
  expeditionPower: number;
  developmentPointsAwarded: number;
  silverSpent: number;
  mealsSpent: number;
  summary: string;
}

export interface EnshrineSacredRelicResult {
  ok: boolean;
  reason: string | null;
  relicId: SacredRelicId;
  relicLabel: string;
  enshrinedCount: number;
  ritualQualityBonusPct: number;
  pilgrimageGoodwillDelta: number;
  summary: string;
}

export interface EnshrinedRelicBonuses {
  enshrinedCount: number;
  ritualQualityBonusPct: number;
  pilgrimageGoodwillBonus: number;
  colonyMoodBonus: number;
  researchBonusPct: number;
  enshrinedRelicLabels: string[];
}

export interface IdeologyTradeQuote {
  baseMarketValue: number;
  effectiveBuyPrice: number;
  effectiveSellPrice: number;
  roundTripNetSilver: number;
  highLifeApplied: boolean;
  pilgrimageBonusPct: number;
  arbitrageBlocked: boolean;
  summary: string;
}

export interface IdeologyPreceptsDigest {
  day: number;
  headline: string;
  creedSummary: string;
  conversionSummary: string;
  altarRitualSummary: string;
  relicHuntSummary: string;
  adherentCount: number;
  dissenterCount: number;
  averageCertaintyPct: number;
  enshrinedRelicCount: number;
  pilgrimageGoodwill: number;
  developmentPoints: number;
  memeLabels: string[];
  preceptLines: string[];
  colonistLines: string[];
  relicLines: string[];
  alerts: string[];
  recentChronicle: string[];
}

// ── PURE DETERMINISTIC & SANITIZATION HELPERS ────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function round4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Sanitizes an identifier while preserving up to 32 characters by default
 * so real uid('col') IDs (18-24 chars) never truncate on save/reload.
 */
export function sanitizeId(
  raw: string,
  fallback: string,
  maxLen = MAX_COLONIST_ID_LEN
): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Converts any raw identifier or snake_case text into clean plain English
 * for display labels, summaries, and chronicle entries.
 */
export function sanitizePlainEnglishLabel(
  raw: string,
  fallback: string,
  maxLen = 48
): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g, (token) =>
      token
        .split('_')
        .filter((part) => part.length > 0)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    )
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Deterministic 32-bit FNV-1a hash (unsigned).
 */
function fnv1aHash32(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Pure 32-bit FNV-1a + Murmur3 finalizer returning a deterministic float in [0, 1).
 * Strictly zero non-deterministic RNG.
 */
export function deterministicUnitFloat(
  seed: number,
  day: number,
  subjectId: string,
  salt: string
): number {
  let h = fnv1aHash32(`${seed >>> 0}|${Math.round(day * 100)}|${subjectId}|${salt}`);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function pushChronicleEntry(
  chronicle: readonly IdeologyChronicleEntry[],
  day: number,
  category: IdeologyChronicleCategory,
  rawText: string
): IdeologyChronicleEntry[] {
  const next = chronicle.map((e) => ({ ...e }));
  const cleanText = sanitizePlainEnglishLabel(rawText, 'Colony ideoligion update.', MAX_CHRONICLE_TEXT_LEN);
  next.push({
    day: Math.max(1, round2(day)),
    category,
    text: cleanText,
  });
  return next.slice(-MAX_IDEOLOGY_CHRONICLE_ENTRIES);
}

function createEmptyRitualCooldowns(): Record<IdeologyRitualId, number> {
  return {
    lantern_festival: 0,
    duel_gladiator: 0,
    conversion_ceremony: 0,
    funeral_remembrance: 0,
    relic_veneration: 0,
  };
}

function createDefaultRelics(): Record<SacredRelicId, SacredRelicProgress> {
  return {
    solar_chalice: {
      id: 'solar_chalice',
      status: 'rumored',
      cluesFound: 0,
      clueSourceHashes: [],
      discoveredDay: 0,
      recoveredDay: 0,
      enshrinedDay: 0,
    },
    archon_codex: {
      id: 'archon_codex',
      status: 'rumored',
      cluesFound: 0,
      clueSourceHashes: [],
      discoveredDay: 0,
      recoveredDay: 0,
      enshrinedDay: 0,
    },
    hearthstone_crown: {
      id: 'hearthstone_crown',
      status: 'rumored',
      cluesFound: 0,
      clueSourceHashes: [],
      discoveredDay: 0,
      recoveredDay: 0,
      enshrinedDay: 0,
    },
  };
}

function cloneState(state: Readonly<RimworldIdeologyPreceptsState>): RimworldIdeologyPreceptsState {
  return {
    version: state.version,
    seed: state.seed,
    day: state.day,
    creed: {
      id: state.creed.id,
      name: state.creed.name,
      memes: [...state.creed.memes],
      precepts: { ...state.creed.precepts },
      developmentPoints: state.creed.developmentPoints,
      reformsCompleted: state.creed.reformsCompleted,
    },
    moralGuideId: state.moralGuideId,
    lastMoralConversionDay: state.lastMoralConversionDay,
    altar: { ...state.altar },
    festivalStockpile: { ...state.festivalStockpile },
    ritualLastPerformedDay: { ...state.ritualLastPerformedDay },
    relics: {
      solar_chalice: {
        ...state.relics.solar_chalice,
        clueSourceHashes: [...state.relics.solar_chalice.clueSourceHashes],
      },
      archon_codex: {
        ...state.relics.archon_codex,
        clueSourceHashes: [...state.relics.archon_codex.clueSourceHashes],
      },
      hearthstone_crown: {
        ...state.relics.hearthstone_crown,
        clueSourceHashes: [...state.relics.hearthstone_crown.clueSourceHashes],
      },
    },
    pilgrimageGoodwill: state.pilgrimageGoodwill,
    history: { ...state.history },
    colonists: state.colonists.map((c) => ({ ...c })),
    chronicle: state.chronicle.map((e) => ({ ...e })),
    totalConversionAttempts: state.totalConversionAttempts,
    totalConversions: state.totalConversions,
    totalConversionResistances: state.totalConversionResistances,
    totalRitualsHeld: state.totalRitualsHeld,
    totalUnforgettableRituals: state.totalUnforgettableRituals,
    totalInspiredRecruits: state.totalInspiredRecruits,
    totalCluesDiscovered: state.totalCluesDiscovered,
    totalRelicsRecovered: state.totalRelicsRecovered,
  };
}

// ── 1. MEME VALIDATION & PRECEPT DERIVATION ──────────────────────────────────

/**
 * Validates a list of RimWorld Ideoligion Memes:
 * - Enforces maximum of 3 active memes per colony creed.
 * - Rejects unknown or duplicate memes.
 * - Enforces mutual exclusion guards (e.g., Transhumanist vs Flesh Purity).
 */
export function validateMemeSelection(
  memes: readonly IdeologyMemeId[]
): MemeValidationResult {
  if (!Array.isArray(memes as unknown)) {
    return {
      valid: false,
      reason: 'Meme selection must be a valid list of frontier memes.',
      memes: [],
    };
  }

  const memeList: readonly IdeologyMemeId[] = memes;
  if (memeList.length > MAX_ACTIVE_MEMES) {
    return {
      valid: false,
      reason: `A colony creed may hold at most ${MAX_ACTIVE_MEMES} active memes (${memeList.length} selected).`,
      memes: [],
    };
  }

  const seen = new Set<IdeologyMemeId>();
  const normalized: IdeologyMemeId[] = [];

  for (const memeId of memeList) {
    const spec = IDEOLOGY_MEME_CATALOG[memeId];
    if (!spec) {
      return {
        valid: false,
        reason: 'Unknown ideoligion meme requested.',
        memes: [],
      };
    }
    if (seen.has(memeId)) {
      return {
        valid: false,
        reason: `Duplicate meme selection is not permitted (${spec.label} listed twice).`,
        memes: [],
      };
    }
    seen.add(memeId);
    normalized.push(memeId);
  }

  for (const memeId of normalized) {
    const spec = IDEOLOGY_MEME_CATALOG[memeId];
    for (const conflictId of spec.conflictsWith) {
      if (seen.has(conflictId)) {
        const conflictSpec = IDEOLOGY_MEME_CATALOG[conflictId];
        return {
          valid: false,
          reason: `${spec.label} conflicts with ${conflictSpec.label} and cannot be combined in one creed.`,
          memes: [],
        };
      }
    }
  }

  return {
    valid: true,
    reason: null,
    memes: normalized,
  };
}

/**
 * Derives all 12 concrete precepts cleanly from the active memes,
 * applying optional user overrides only when they do not violate meme mandates.
 */
export function derivePreceptsFromMemes(
  memes: readonly IdeologyMemeId[],
  overrides?: Readonly<Partial<IdeologyPreceptConfig>>
): IdeologyPreceptConfig {
  const memeSet = new Set<IdeologyMemeId>(memes);
  const precepts: IdeologyPreceptConfig = {
    bionics_stance: 'neutral',
    raiding_stance: 'acceptable',
    research_speed: 'standard',
    mining_yield: 'standard',
    tree_cutting: 'unrestricted',
    darkness_comfort: 'disliked',
    charity_stance: 'unimportant',
    slavery_stance: 'disapproved',
    feast_expectation: 'standard',
    combat_fervor: 'defensive',
    anomaly_study: 'cautious',
    execution_stance: 'justified_only',
  };

  // Meme-driven sensible defaults across all 12 precepts
  if (memeSet.has('flesh_purity')) {
    precepts.bionics_stance = 'abhorred';
    precepts.charity_stance = 'worthwhile';
    precepts.anomaly_study = 'suppress';
  }
  if (memeSet.has('transhumanist')) {
    precepts.bionics_stance = 'demanded';
    precepts.research_speed = 'accelerated';
  }
  if (memeSet.has('tunneler')) {
    precepts.mining_yield = 'revered';
    precepts.darkness_comfort = 'preferred';
    precepts.combat_fervor = 'steadfast';
  }
  if (memeSet.has('raider')) {
    precepts.raiding_stance = 'required';
    precepts.combat_fervor = 'zealous';
    precepts.slavery_stance = 'honorable';
    precepts.execution_stance = 'respected';
    precepts.charity_stance = 'unimportant';
  }
  if (memeSet.has('collectivist')) {
    precepts.feast_expectation = 'austere';
    precepts.charity_stance = 'worthwhile';
    if (!memeSet.has('raider')) {
      precepts.slavery_stance = 'horrible';
    }
  }
  if (memeSet.has('tree_connection')) {
    precepts.tree_cutting = 'prohibited';
    if (!memeSet.has('raider')) {
      precepts.slavery_stance = 'horrible';
      precepts.execution_stance = 'abhorrent';
    }
  }
  if (memeSet.has('high_life')) {
    precepts.feast_expectation = 'celebratory';
    if (!memeSet.has('raider')) {
      precepts.execution_stance = 'abhorrent';
    }
  }
  if (memeSet.has('void_worship')) {
    precepts.anomaly_study = 'embrace';
    precepts.research_speed = 'zealous';
    if (precepts.darkness_comfort === 'disliked') {
      precepts.darkness_comfort = 'tolerated';
    }
  }

  // Apply valid caller overrides unless locked by an active meme's core mandate
  if (overrides) {
    const locked = getMemeLockedPrecepts(memes);
    for (const preceptId of PRECEPT_IDS) {
      const candidate = overrides[preceptId];
      if (!candidate) continue;
      if (locked[preceptId] !== undefined) continue;
      const spec = PRECEPT_CATALOG[preceptId];
      if ((spec.stances as readonly string[]).includes(candidate)) {
        (precepts as unknown as Record<PreceptId, string>)[preceptId] = candidate;
      }
    }
  }

  return precepts;
}

function getMemeLockedPrecepts(
  memes: readonly IdeologyMemeId[]
): Partial<IdeologyPreceptConfig> {
  const locked: Partial<IdeologyPreceptConfig> = {};
  const memeSet = new Set(memes);

  if (memeSet.has('transhumanist')) {
    locked.bionics_stance = 'demanded';
  }
  if (memeSet.has('flesh_purity')) {
    locked.bionics_stance = 'abhorred';
  }
  if (memeSet.has('tunneler')) {
    locked.mining_yield = 'revered';
    locked.darkness_comfort = 'preferred';
  }
  if (memeSet.has('raider')) {
    locked.raiding_stance = 'required';
    locked.combat_fervor = 'zealous';
  }
  if (memeSet.has('tree_connection')) {
    locked.tree_cutting = 'prohibited';
  }
  if (memeSet.has('void_worship')) {
    locked.anomaly_study = 'embrace';
    locked.research_speed = 'zealous';
  }
  if (memeSet.has('high_life') && !memeSet.has('collectivist')) {
    locked.feast_expectation = 'celebratory';
  }
  if (memeSet.has('collectivist') && !memeSet.has('high_life')) {
    locked.feast_expectation = 'austere';
  }

  return locked;
}

// ── 2. STATE CREATION & CREED CONFIGURATION ──────────────────────────────────

export interface CreateIdeologyStateOptions {
  seed?: number;
  day?: number;
  creedId?: string;
  creedName?: string;
  memes?: readonly IdeologyMemeId[];
  preceptOverrides?: Readonly<Partial<IdeologyPreceptConfig>>;
  altar?: Partial<AltarSanctuaryState>;
  festivalStockpile?: Partial<FestivalResourceBundle>;
  colonists?: readonly {
    id: string;
    name: string;
    creedId?: string;
    creedName?: string;
    certaintyPct?: number;
  }[];
  moralGuideId?: string | null;
}

export function createIdeologyPreceptsState(
  options: CreateIdeologyStateOptions = {}
): RimworldIdeologyPreceptsState {
  const seed =
    typeof options.seed === 'number' && Number.isFinite(options.seed)
      ? options.seed >>> 0
      : DEFAULT_IDEOLOGY_SEED;
  const day =
    typeof options.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? round2(options.day)
      : 1;

  const creedId = sanitizeId(options.creedId ?? 'creed_frontier_charter', 'creed_frontier_charter', MAX_CREED_ID_LEN);
  const creedName = sanitizePlainEnglishLabel(options.creedName ?? 'Frontier Charter', 'Frontier Charter', 36);

  const requestedMemes = options.memes ?? ['collectivist'];
  const memeCheck = validateMemeSelection(requestedMemes);
  const activeMemes: IdeologyMemeId[] = memeCheck.valid ? memeCheck.memes : ['collectivist'];
  const precepts = derivePreceptsFromMemes(activeMemes, options.preceptOverrides);

  const altar: AltarSanctuaryState = {
    hasAltar: Boolean(options.altar?.hasAltar),
    hasIdeogram: Boolean(options.altar?.hasIdeogram),
    roomTier:
      options.altar?.roomTier && ROOM_IMPRESSIVENESS_TIERS.includes(options.altar.roomTier)
        ? options.altar.roomTier
        : 'mediocre',
    reliquarySlots: clamp(Math.floor(options.altar?.reliquarySlots ?? 3), 1, 3),
  };

  // Zero freebies: default stockpile starts empty unless real colony resources are supplied
  const festivalStockpile: FestivalResourceBundle = {
    meals: Math.max(0, Math.floor(options.festivalStockpile?.meals ?? 0)),
    wood: Math.max(0, Math.floor(options.festivalStockpile?.wood ?? 0)),
    silver: Math.max(0, Math.floor(options.festivalStockpile?.silver ?? 0)),
    teaBrew: Math.max(0, Math.floor(options.festivalStockpile?.teaBrew ?? 0)),
  };

  const colonists: IdeologyColonistRecord[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(options.colonists)) {
    for (const rawCol of options.colonists.slice(0, MAX_TRACKED_COLONISTS)) {
      const id = sanitizeId(rawCol.id, '', MAX_COLONIST_ID_LEN);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const colCreedId = sanitizeId(rawCol.creedId ?? creedId, creedId, MAX_CREED_ID_LEN);
      const colCreedName =
        colCreedId === creedId
          ? creedName
          : sanitizePlainEnglishLabel(rawCol.creedName ?? 'Frontier Outsider Creed', 'Frontier Outsider Creed', 32);
      colonists.push({
        id,
        name: sanitizePlainEnglishLabel(rawCol.name, 'Settler', 24),
        creedId: colCreedId,
        creedName: colCreedName,
        certaintyPct: round2(clamp(rawCol.certaintyPct ?? 75, CERTAINTY_MIN, CERTAINTY_MAX)),
        ritualMoodDelta: 0,
        ritualMoodRemainingDays: 0,
        lastConvertedDay: 0,
      });
    }
  }

  let moralGuideId: string | null = null;
  if (options.moralGuideId) {
    const candidate = sanitizeId(options.moralGuideId, '', MAX_COLONIST_ID_LEN);
    const found = colonists.find((c) => c.id === candidate && c.creedId === creedId);
    if (found) {
      moralGuideId = found.id;
    }
  }

  return {
    version: IDEOLOGY_SAVE_VERSION,
    seed,
    day,
    creed: {
      id: creedId,
      name: creedName,
      memes: activeMemes,
      precepts,
      developmentPoints: 0,
      reformsCompleted: 0,
    },
    moralGuideId,
    lastMoralConversionDay: 0,
    altar,
    festivalStockpile,
    ritualLastPerformedDay: createEmptyRitualCooldowns(),
    relics: createDefaultRelics(),
    pilgrimageGoodwill: 0,
    history: {
      lastOffensiveRaidDay: 0,
      recentTreesCut: 0,
      lastTreeCutDay: 0,
      lastCharityDay: 0,
      lastCharityRefusedDay: 0,
      lastExecutionDay: 0,
      lastExecutionWasGuilty: true,
      lastTeaBrewDay: 0,
      anomalyPosture: 'none',
      colonyHasCaptiveLabor: false,
    },
    colonists,
    chronicle: [],
    totalConversionAttempts: 0,
    totalConversions: 0,
    totalConversionResistances: 0,
    totalRitualsHeld: 0,
    totalUnforgettableRituals: 0,
    totalInspiredRecruits: 0,
    totalCluesDiscovered: 0,
    totalRelicsRecovered: 0,
  };
}

export interface ConfigureCreedResult {
  ok: boolean;
  reason: string | null;
  creedName: string;
  memes: IdeologyMemeId[];
  memeLabels: string[];
  precepts: IdeologyPreceptConfig;
  summary: string;
}

/**
 * Configures the colony's initial ideoligion (up to 3 compatible memes + 12 precepts).
 * Rejects > 3 memes, duplicates, and mutually exclusive pairs (e.g., Transhumanist vs Flesh Purity).
 */
export function configureColonyCreed(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: {
    creedName?: string;
    memes: readonly IdeologyMemeId[];
    preceptOverrides?: Readonly<Partial<IdeologyPreceptConfig>>;
  }
): { state: RimworldIdeologyPreceptsState; result: ConfigureCreedResult } {
  const validation = validateMemeSelection(params.memes);
  if (!validation.valid) {
    return {
      state: cloneState(state),
      result: {
        ok: false,
        reason: validation.reason,
        creedName: state.creed.name,
        memes: [...state.creed.memes],
        memeLabels: state.creed.memes.map((m) => IDEOLOGY_MEME_CATALOG[m].label),
        precepts: { ...state.creed.precepts },
        summary: validation.reason ?? 'Creed configuration rejected.',
      },
    };
  }

  // Validate precept overrides do not contradict active meme mandates
  if (params.preceptOverrides) {
    const locked = getMemeLockedPrecepts(validation.memes);
    for (const preceptId of PRECEPT_IDS) {
      const requested = params.preceptOverrides[preceptId];
      if (!requested) continue;
      const spec = PRECEPT_CATALOG[preceptId];
      if (!(spec.stances as readonly string[]).includes(requested)) {
        const msg = `Invalid stance requested for ${spec.label}.`;
        return {
          state: cloneState(state),
          result: {
            ok: false,
            reason: msg,
            creedName: state.creed.name,
            memes: [...state.creed.memes],
            memeLabels: state.creed.memes.map((m) => IDEOLOGY_MEME_CATALOG[m].label),
            precepts: { ...state.creed.precepts },
            summary: msg,
          },
        };
      }
      if (locked[preceptId] && locked[preceptId] !== requested) {
        const lockedLabel = spec.stanceLabels[locked[preceptId]!];
        const msg = `Active memes mandate ${spec.label} remain set to ${lockedLabel}.`;
        return {
          state: cloneState(state),
          result: {
            ok: false,
            reason: msg,
            creedName: state.creed.name,
            memes: [...state.creed.memes],
            memeLabels: state.creed.memes.map((m) => IDEOLOGY_MEME_CATALOG[m].label),
            precepts: { ...state.creed.precepts },
            summary: msg,
          },
        };
      }
    }
  }

  const next = cloneState(state);
  const nextName = params.creedName
    ? sanitizePlainEnglishLabel(params.creedName, next.creed.name, 36)
    : next.creed.name;
  const nextPrecepts = derivePreceptsFromMemes(validation.memes, params.preceptOverrides);

  next.creed.name = nextName;
  next.creed.memes = validation.memes;
  next.creed.precepts = nextPrecepts;

  for (const col of next.colonists) {
    if (col.creedId === next.creed.id) {
      col.creedName = nextName;
    }
  }

  const memeLabels = validation.memes.map((m) => IDEOLOGY_MEME_CATALOG[m].label);
  const summary =
    memeLabels.length > 0
      ? `${nextName} consecrated with memes: ${memeLabels.join(', ')}.`
      : `${nextName} consecrated as a pragmatic creed with no strict memes.`;
  next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'creed', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      creedName: nextName,
      memes: [...validation.memes],
      memeLabels,
      precepts: { ...nextPrecepts },
      summary,
    },
  };
}

/**
 * Fluid ideoligion reform spending earned Development Points (zero freebies).
 */
export function reformColonyCreed(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: {
    creedName?: string;
    memes: readonly IdeologyMemeId[];
    preceptOverrides?: Readonly<Partial<IdeologyPreceptConfig>>;
  }
): { state: RimworldIdeologyPreceptsState; result: ConfigureCreedResult } {
  if (state.creed.developmentPoints < REFORM_DEVELOPMENT_POINT_COST) {
    const msg = `Creed reform requires ${REFORM_DEVELOPMENT_POINT_COST} Development Points (${state.creed.developmentPoints} earned so far).`;
    return {
      state: cloneState(state),
      result: {
        ok: false,
        reason: msg,
        creedName: state.creed.name,
        memes: [...state.creed.memes],
        memeLabels: state.creed.memes.map((m) => IDEOLOGY_MEME_CATALOG[m].label),
        precepts: { ...state.creed.precepts },
        summary: msg,
      },
    };
  }

  const configured = configureColonyCreed(state, params);
  if (!configured.result.ok) {
    return configured;
  }

  configured.state.creed.developmentPoints -= REFORM_DEVELOPMENT_POINT_COST;
  configured.state.creed.reformsCompleted += 1;
  const reformSummary = `Reformed ${configured.state.creed.name} (${REFORM_DEVELOPMENT_POINT_COST} Development Points spent): ${configured.result.memeLabels.join(', ') || 'Pragmatic'}.`;
  configured.state.chronicle = pushChronicleEntry(
    configured.state.chronicle,
    configured.state.day,
    'creed',
    reformSummary
  );

  return {
    state: configured.state,
    result: {
      ...configured.result,
      summary: reformSummary,
    },
  };
}

// ── 3. COLONIST ROSTER, ALTAR SANCTUARY & STOCKPILE HELPERS ──────────────────

export function registerIdeologyColonist(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: {
    id: string;
    name: string;
    creedId?: string;
    creedName?: string;
    certaintyPct?: number;
  }
): RimworldIdeologyPreceptsState {
  const id = sanitizeId(params.id, '', MAX_COLONIST_ID_LEN);
  if (!id) return cloneState(state);

  const next = cloneState(state);
  const targetCreedId = sanitizeId(params.creedId ?? next.creed.id, next.creed.id, MAX_CREED_ID_LEN);
  const targetCreedName =
    targetCreedId === next.creed.id
      ? next.creed.name
      : sanitizePlainEnglishLabel(params.creedName ?? 'Outsider Creed', 'Outsider Creed', 32);
  const cleanName = sanitizePlainEnglishLabel(params.name, 'Settler', 24);
  const certainty = round2(clamp(params.certaintyPct ?? 75, CERTAINTY_MIN, CERTAINTY_MAX));

  const existing = next.colonists.find((c) => c.id === id);
  if (existing) {
    existing.name = cleanName;
    existing.creedId = targetCreedId;
    existing.creedName = targetCreedName;
    existing.certaintyPct = certainty;
    if (next.moralGuideId === id && targetCreedId !== next.creed.id) {
      next.moralGuideId = null;
    }
    return next;
  }

  if (next.colonists.length >= MAX_TRACKED_COLONISTS) {
    return next;
  }

  next.colonists.push({
    id,
    name: cleanName,
    creedId: targetCreedId,
    creedName: targetCreedName,
    certaintyPct: certainty,
    ritualMoodDelta: 0,
    ritualMoodRemainingDays: 0,
    lastConvertedDay: 0,
  });

  return next;
}

export function assignMoralGuide(
  state: Readonly<RimworldIdeologyPreceptsState>,
  colonistId: string
): {
  state: RimworldIdeologyPreceptsState;
  result: { ok: boolean; reason: string | null; guideId: string | null; guideName: string | null; summary: string };
} {
  const id = sanitizeId(colonistId, '', MAX_COLONIST_ID_LEN);
  const next = cloneState(state);
  const found = next.colonists.find((c) => c.id === id);

  if (!found) {
    const reason = 'Selected settler was not found in the colony roster.';
    return {
      state: next,
      result: { ok: false, reason, guideId: next.moralGuideId, guideName: null, summary: reason },
    };
  }

  if (found.creedId !== next.creed.id) {
    const reason = `${found.name} follows ${found.creedName} and cannot serve as Moral Guide for ${next.creed.name}.`;
    return {
      state: next,
      result: { ok: false, reason, guideId: next.moralGuideId, guideName: null, summary: reason },
    };
  }

  next.moralGuideId = found.id;
  const summary = `${found.name} was appointed Moral Guide of ${next.creed.name}.`;
  next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'creed', summary);

  return {
    state: next,
    result: { ok: true, reason: null, guideId: found.id, guideName: found.name, summary },
  };
}

export function configureAltarSanctuary(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: Partial<AltarSanctuaryState>
): RimworldIdeologyPreceptsState {
  const next = cloneState(state);
  if (typeof params.hasAltar === 'boolean') next.altar.hasAltar = params.hasAltar;
  if (typeof params.hasIdeogram === 'boolean') next.altar.hasIdeogram = params.hasIdeogram;
  if (params.roomTier && ROOM_IMPRESSIVENESS_TIERS.includes(params.roomTier)) {
    next.altar.roomTier = params.roomTier;
  }
  if (typeof params.reliquarySlots === 'number' && Number.isFinite(params.reliquarySlots)) {
    next.altar.reliquarySlots = clamp(Math.floor(params.reliquarySlots), 1, 3);
  }
  return next;
}

export function depositFestivalResources(
  state: Readonly<RimworldIdeologyPreceptsState>,
  bundle: Partial<FestivalResourceBundle>
): RimworldIdeologyPreceptsState {
  const next = cloneState(state);
  next.festivalStockpile.meals = Math.max(0, next.festivalStockpile.meals + Math.max(0, Math.floor(bundle.meals ?? 0)));
  next.festivalStockpile.wood = Math.max(0, next.festivalStockpile.wood + Math.max(0, Math.floor(bundle.wood ?? 0)));
  next.festivalStockpile.silver = Math.max(0, next.festivalStockpile.silver + Math.max(0, Math.floor(bundle.silver ?? 0)));
  next.festivalStockpile.teaBrew = Math.max(0, next.festivalStockpile.teaBrew + Math.max(0, Math.floor(bundle.teaBrew ?? 0)));
  return next;
}

export type ColonyIdeologyEvent =
  | { type: 'offensive_raid_completed' }
  | { type: 'trees_cut'; count: number }
  | { type: 'charity_performed' }
  | { type: 'charity_refused' }
  | { type: 'execution_performed'; guilty: boolean }
  | { type: 'tea_brew_served' }
  | { type: 'anomaly_posture_changed'; posture: AnomalyPosture }
  | { type: 'captive_labor_changed'; active: boolean };

/**
 * Records real frontier colony actions that trigger Ideoligion precept reactions.
 */
export function recordColonyIdeologyEvent(
  state: Readonly<RimworldIdeologyPreceptsState>,
  event: ColonyIdeologyEvent
): RimworldIdeologyPreceptsState {
  const next = cloneState(state);
  switch (event.type) {
    case 'offensive_raid_completed':
      next.history.lastOffensiveRaidDay = next.day;
      next.chronicle = pushChronicleEntry(
        next.chronicle,
        next.day,
        'precept',
        'Offensive frontier raid completed, invigorating martial precepts.'
      );
      break;
    case 'trees_cut': {
      const cutCount = Math.max(0, Math.floor(event.count));
      if (cutCount > 0) {
        next.history.recentTreesCut = Math.min(999, next.history.recentTreesCut + cutCount);
        next.history.lastTreeCutDay = next.day;
        if (
          next.creed.precepts.tree_cutting === 'prohibited' &&
          next.history.recentTreesCut >= TREE_CONNECTION_MASS_CUT_THRESHOLD
        ) {
          next.chronicle = pushChronicleEntry(
            next.chronicle,
            next.day,
            'precept',
            `Mass tree cutting (${next.history.recentTreesCut} trees felled) deeply grieved Tree Connection believers.`
          );
        }
      }
      break;
    }
    case 'charity_performed':
      next.history.lastCharityDay = next.day;
      next.chronicle = pushChronicleEntry(
        next.chronicle,
        next.day,
        'precept',
        'Settlers extended frontier charity to travelers in need.'
      );
      break;
    case 'charity_refused':
      next.history.lastCharityRefusedDay = next.day;
      break;
    case 'execution_performed':
      next.history.lastExecutionDay = next.day;
      next.history.lastExecutionWasGuilty = Boolean(event.guilty);
      break;
    case 'tea_brew_served':
      next.history.lastTeaBrewDay = next.day;
      break;
    case 'anomaly_posture_changed':
      if (ANOMALY_POSTURES.includes(event.posture)) {
        next.history.anomalyPosture = event.posture;
      }
      break;
    case 'captive_labor_changed':
      next.history.colonyHasCaptiveLabor = Boolean(event.active);
      break;
  }
  return next;
}

// ── 4. PURE PRECEPT & MEME MODIFIER EVALUATOR (ALL 12 PRECEPTS) ──────────────

export function getEnshrinedRelicBonuses(
  state: Readonly<RimworldIdeologyPreceptsState>
): EnshrinedRelicBonuses {
  let enshrinedCount = 0;
  let ritualQualityBonusPct = 0;
  let pilgrimageGoodwillBonus = 0;
  let colonyMoodBonus = 0;
  let researchBonusPct = 0;
  const enshrinedRelicLabels: string[] = [];

  for (const relicId of SACRED_RELIC_IDS) {
    const progress = state.relics[relicId];
    if (progress.status === 'enshrined') {
      const spec = SACRED_RELIC_CATALOG[relicId];
      enshrinedCount += 1;
      ritualQualityBonusPct += spec.ritualQualityBonusPct;
      pilgrimageGoodwillBonus += spec.pilgrimageGoodwillBonus;
      colonyMoodBonus += spec.colonyMoodBonus;
      researchBonusPct += spec.researchBonusPct;
      enshrinedRelicLabels.push(spec.label);
    }
  }

  return {
    enshrinedCount,
    ritualQualityBonusPct,
    pilgrimageGoodwillBonus,
    colonyMoodBonus,
    researchBonusPct,
    enshrinedRelicLabels,
  };
}

/**
 * Pure deterministic evaluator calculating real mood deltas and work/research/mining/combat
 * multipliers for a colonist across all 8 Memes and all 12 concrete Precepts.
 * Strictly zero enemy nerfs (enemyStrengthMultiplier is always 1.0).
 */
export function evaluateColonistPreceptModifiers(
  state: Readonly<RimworldIdeologyPreceptsState>,
  context: ColonistPreceptContext = {}
): ColonistPreceptModifiers {
  const colonistId = sanitizeId(context.colonistId ?? 'settler_eval', 'settler_eval', MAX_COLONIST_ID_LEN);
  const record = state.colonists.find((c) => c.id === colonistId) ?? null;

  const followsColonyCreed =
    typeof context.followsColonyCreed === 'boolean'
      ? context.followsColonyCreed
      : record
        ? record.creedId === state.creed.id
        : true;

  const ritualMoodDelta =
    record && record.ritualMoodRemainingDays > 0 ? round2(record.ritualMoodDelta) : 0;

  const thoughts: PreceptThought[] = [];

  if (ritualMoodDelta !== 0) {
    thoughts.push({
      source: 'ritual',
      label: ritualMoodDelta > 0 ? 'Uplifting Colony Ritual' : 'Dismal Colony Ritual',
      moodDelta: ritualMoodDelta,
      detail:
        ritualMoodDelta > 0
          ? `Lingering morale from a recent colony ritual (+${ritualMoodDelta} mood).`
          : `Disappointment from a botched ceremony (${ritualMoodDelta} mood).`,
    });
  }

  // Dissenter following an outside creed experiences ideological friction and no colony-creed meme buffs
  if (!followsColonyCreed) {
    const dissentMood = DISSENTER_FOREIGN_CREED_MOOD_PENALTY;
    thoughts.push({
      source: 'creed_dissent',
      label: 'Foreign Ideoligion Tension',
      moodDelta: dissentMood,
      detail: `Living under ${state.creed.name} conflicts with personal beliefs (${dissentMood} mood).`,
    });

    const inDarkness = Boolean(context.inDarkness);
    let workMult = 1.0;
    let darkMood = 0;
    if (inDarkness) {
      darkMood = -4;
      workMult = 0.92;
      thoughts.push({
        source: 'darkness_comfort',
        label: 'Uncomfortable Darkness',
        moodDelta: darkMood,
        detail: 'Working in darkness lowers mood and slows tasks (-4 mood).',
      });
    }

    const totalMood = round2(dissentMood + darkMood + ritualMoodDelta);
    return {
      colonistId,
      followsColonyCreed: false,
      moodDelta: totalMood,
      preceptMoodDelta: round2(dissentMood + darkMood),
      ritualMoodDelta,
      relicMoodDelta: 0,
      workSpeedMultiplier: round4(workMult),
      researchSpeedMultiplier: 1.0,
      anomalyResearchMultiplier: 1.0,
      miningYieldMultiplier: 1.0,
      combatPowerMultiplier: 1.0,
      enemyStrengthMultiplier: ENEMY_STRENGTH_MULTIPLIER,
      tradeCraftMarginBonusPct: 0,
      ignoresDarkness: false,
      forbidsSelfishLuxury: false,
      raiderRestlessActive: false,
      thoughts,
      summary: `Dissenter under ${state.creed.name}: ${totalMood >= 0 ? '+' : ''}${totalMood} mood, awaiting Moral Guide conversion.`,
    };
  }

  const p = state.creed.precepts;
  const memeSet = new Set(state.creed.memes);

  let preceptMood = 0;
  let workSpeedMultiplier = 1.0;
  let researchSpeedMultiplier = 1.0;
  let anomalyResearchMultiplier = 1.0;
  let miningYieldMultiplier = 1.0;
  let combatPowerMultiplier = 1.0;
  let tradeCraftMarginBonusPct = 0;
  let ignoresDarkness = false;
  let forbidsSelfishLuxury = false;
  let raiderRestlessActive = false;

  const bionicsCount = Math.max(0, Math.floor(context.bionicsCount ?? 0));
  const hasSupercharger = Boolean(context.hasNeuralSupercharger);
  const ageYears = Math.max(0, Number(context.ageYears ?? 25));

  // 1. bionics_stance (Transhumanist vs Flesh Purity)
  if (p.bionics_stance === 'abhorred') {
    if (bionicsCount > 0) {
      preceptMood += FLESH_PURITY_BIONIC_MOOD_PENALTY;
      thoughts.push({
        source: 'bionics_stance',
        label: 'Abhorrent Artificial Part',
        moodDelta: FLESH_PURITY_BIONIC_MOOD_PENALTY,
        detail: `Flesh Purity condemns artificial bionics (${FLESH_PURITY_BIONIC_MOOD_PENALTY} mood).`,
      });
    } else {
      preceptMood += FLESH_PURITY_NATURAL_MOOD_BONUS;
      thoughts.push({
        source: 'bionics_stance',
        label: 'Natural Pure Body',
        moodDelta: FLESH_PURITY_NATURAL_MOOD_BONUS,
        detail: `Cherishes an untouched natural body (+${FLESH_PURITY_NATURAL_MOOD_BONUS} mood).`,
      });
    }
  } else if (p.bionics_stance === 'demanded') {
    if (bionicsCount > 0) {
      preceptMood += TRANSHUMANIST_BIONIC_MOOD_BONUS;
      workSpeedMultiplier += 0.08;
      thoughts.push({
        source: 'bionics_stance',
        label: 'Transhumanist Bionic Joy',
        moodDelta: TRANSHUMANIST_BIONIC_MOOD_BONUS,
        detail: `Delights in bionic enhancement (+${TRANSHUMANIST_BIONIC_MOOD_BONUS} mood, +8% work speed).`,
      });
    } else if (ageYears >= 30 || !hasSupercharger) {
      preceptMood += TRANSHUMANIST_AGING_FLESH_MOOD_PENALTY;
      thoughts.push({
        source: 'bionics_stance',
        label: 'Trapped in Aging Flesh',
        moodDelta: TRANSHUMANIST_AGING_FLESH_MOOD_PENALTY,
        detail: `Resents unaugmented raw flesh and aging (${TRANSHUMANIST_AGING_FLESH_MOOD_PENALTY} mood).`,
      });
    }
    if (hasSupercharger) {
      preceptMood += TRANSHUMANIST_SUPERCHARGER_MOOD_BONUS;
      workSpeedMultiplier += 0.06;
      researchSpeedMultiplier += 0.08;
      thoughts.push({
        source: 'bionics_stance',
        label: 'Neural Supercharger Active',
        moodDelta: TRANSHUMANIST_SUPERCHARGER_MOOD_BONUS,
        detail: `Neural supercharger sharpens mind and reflexes (+${TRANSHUMANIST_SUPERCHARGER_MOOD_BONUS} mood).`,
      });
    }
  } else if (p.bionics_stance === 'approved' && bionicsCount > 0) {
    preceptMood += 3;
    thoughts.push({
      source: 'bionics_stance',
      label: 'Approved Bionic Upgrade',
      moodDelta: 3,
      detail: 'Welcomes practical bionic augmentation (+3 mood).',
    });
  }

  // 2. raiding_stance (Raider restlessness > 12 peaceful days vs raid euphoria)
  const daysSinceRaid =
    typeof context.daysSinceLastOffensiveRaidOverride === 'number'
      ? Math.max(0, context.daysSinceLastOffensiveRaidOverride)
      : state.history.lastOffensiveRaidDay > 0
        ? Math.max(0, round2(state.day - state.history.lastOffensiveRaidDay))
        : Math.max(0, round2(state.day));

  const hasCompletedRecentRaid =
    typeof context.daysSinceLastOffensiveRaidOverride === 'number'
      ? context.daysSinceLastOffensiveRaidOverride <= RAIDER_PEACEFUL_RESTLESS_DAYS
      : state.history.lastOffensiveRaidDay > 0 && daysSinceRaid <= RAIDER_PEACEFUL_RESTLESS_DAYS;

  if (p.raiding_stance === 'required') {
    if (daysSinceRaid > RAIDER_PEACEFUL_RESTLESS_DAYS) {
      raiderRestlessActive = true;
      preceptMood += RAIDER_PEACEFUL_MOOD_PENALTY;
      thoughts.push({
        source: 'raiding_stance',
        label: 'Restless Without Raiding',
        moodDelta: RAIDER_PEACEFUL_MOOD_PENALTY,
        detail: `Peaceful for over ${RAIDER_PEACEFUL_RESTLESS_DAYS} days; Raider creed demands an offensive strike (${RAIDER_PEACEFUL_MOOD_PENALTY} mood).`,
      });
    } else if (hasCompletedRecentRaid) {
      preceptMood += RAIDER_RECENT_RAID_MOOD_BONUS;
      thoughts.push({
        source: 'raiding_stance',
        label: 'Recent Frontier Raid',
        moodDelta: RAIDER_RECENT_RAID_MOOD_BONUS,
        detail: `Exhilarated by a recent offensive raid (+${RAIDER_RECENT_RAID_MOOD_BONUS} mood).`,
      });
    }
  } else if (p.raiding_stance === 'prohibited') {
    if (hasCompletedRecentRaid) {
      preceptMood -= 5;
      thoughts.push({
        source: 'raiding_stance',
        label: 'Disturbed by Offensive Raid',
        moodDelta: -5,
        detail: 'Offensive raiding violates peaceful frontier convictions (-5 mood).',
      });
    } else if (daysSinceRaid >= RAIDER_PEACEFUL_RESTLESS_DAYS) {
      preceptMood += 2;
      thoughts.push({
        source: 'raiding_stance',
        label: 'Peaceful Restraint',
        moodDelta: 2,
        detail: 'Takes quiet pride in avoiding aggressive raids (+2 mood).',
      });
    }
  }

  // 3. research_speed
  if (p.research_speed === 'slowed') {
    researchSpeedMultiplier *= 0.85;
    preceptMood += 2;
    thoughts.push({
      source: 'research_speed',
      label: 'Unhurried Tradition',
      moodDelta: 2,
      detail: 'Values timeless frontier craft over hurried experimentation (+2 mood).',
    });
  } else if (p.research_speed === 'accelerated') {
    researchSpeedMultiplier *= 1.15;
  } else if (p.research_speed === 'zealous') {
    researchSpeedMultiplier *= 1 + VOID_WORSHIP_RESEARCH_BONUS;
  }

  // 4. mining_yield (Tunneler subterranean bonus)
  if (p.mining_yield === 'proficient') {
    miningYieldMultiplier = 1.12;
  } else if (p.mining_yield === 'revered') {
    miningYieldMultiplier = 1 + TUNNELER_MINING_YIELD_BONUS;
    if (context.isUnderground || context.ateFungusMeal) {
      preceptMood += TUNNELER_UNDERGROUND_MOOD_BONUS;
      workSpeedMultiplier += 0.06;
      thoughts.push({
        source: 'mining_yield',
        label: 'Subterranean Sanctuary',
        moodDelta: TUNNELER_UNDERGROUND_MOOD_BONUS,
        detail: `Thrives in mountain tunnels and fungal caverns (+${TUNNELER_UNDERGROUND_MOOD_BONUS} mood, +25% mining yield).`,
      });
    }
  }

  // 5. tree_cutting (Tree Connection grove love vs mass tree cutting -6 mood)
  const recentTreesCut =
    typeof context.recentTreesCutOverride === 'number'
      ? Math.max(0, Math.floor(context.recentTreesCutOverride))
      : state.history.recentTreesCut;

  if (p.tree_cutting === 'prohibited') {
    if (recentTreesCut >= TREE_CONNECTION_MASS_CUT_THRESHOLD) {
      preceptMood += TREE_CONNECTION_MASS_CUT_PENALTY;
      thoughts.push({
        source: 'tree_cutting',
        label: 'Mass Tree Cutting Grief',
        moodDelta: TREE_CONNECTION_MASS_CUT_PENALTY,
        detail: `Devastated by heavy logging across the frontier (${TREE_CONNECTION_MASS_CUT_PENALTY} mood).`,
      });
    } else if (context.nearSacredGrove || recentTreesCut === 0) {
      preceptMood += TREE_CONNECTION_GROVE_MOOD_BONUS;
      thoughts.push({
        source: 'tree_cutting',
        label: 'Intact Living Groves',
        moodDelta: TREE_CONNECTION_GROVE_MOOD_BONUS,
        detail: `Finds deep harmony beneath living trees (+${TREE_CONNECTION_GROVE_MOOD_BONUS} mood).`,
      });
    }
  } else if (p.tree_cutting === 'disapproved') {
    if (recentTreesCut >= TREE_CONNECTION_MASS_CUT_THRESHOLD) {
      preceptMood -= 3;
      thoughts.push({
        source: 'tree_cutting',
        label: 'Regretted Logging',
        moodDelta: -3,
        detail: 'Uneasy about heavy tree clearing (-3 mood).',
      });
    } else if (context.nearSacredGrove) {
      preceptMood += 2;
      thoughts.push({
        source: 'tree_cutting',
        label: 'Preserved Woodland',
        moodDelta: 2,
        detail: 'Appreciates healthy woodland around the settlement (+2 mood).',
      });
    }
  }

  // 6. darkness_comfort (Tunneler ignores darkness & gains focus)
  if (p.darkness_comfort === 'preferred') {
    ignoresDarkness = true;
    if (context.inDarkness) {
      preceptMood += TUNNELER_DARKNESS_COMFORT_MOOD_BONUS;
      combatPowerMultiplier *= 1.05;
      thoughts.push({
        source: 'darkness_comfort',
        label: 'Comfort in Darkness',
        moodDelta: TUNNELER_DARKNESS_COMFORT_MOOD_BONUS,
        detail: `Feels calm and focused in low light (+${TUNNELER_DARKNESS_COMFORT_MOOD_BONUS} mood, no darkness penalty).`,
      });
    }
  } else if (p.darkness_comfort === 'tolerated') {
    ignoresDarkness = true;
  } else if (context.inDarkness) {
    preceptMood -= 4;
    workSpeedMultiplier *= 0.92;
    thoughts.push({
      source: 'darkness_comfort',
      label: 'Gloomy Darkness',
      moodDelta: -4,
      detail: 'Dim light dampens morale and slows labor (-4 mood, -8% work speed).',
    });
  }

  // 7. charity_stance
  const recentCharity =
    state.history.lastCharityDay > 0 && state.day - state.history.lastCharityDay <= 10;
  const recentCharityRefused =
    state.history.lastCharityRefusedDay > 0 && state.day - state.history.lastCharityRefusedDay <= 10;

  if (p.charity_stance === 'worthwhile') {
    if (recentCharity) {
      preceptMood += 4;
      thoughts.push({
        source: 'charity_stance',
        label: 'Generous Frontier Aid',
        moodDelta: 4,
        detail: 'Pleased by recent charity toward travelers (+4 mood).',
      });
    } else if (recentCharityRefused) {
      preceptMood -= 2;
      thoughts.push({
        source: 'charity_stance',
        label: 'Missed Act of Charity',
        moodDelta: -2,
        detail: 'Regrets turning away needy wanderers (-2 mood).',
      });
    }
  } else if (p.charity_stance === 'essential') {
    if (recentCharity) {
      preceptMood += 7;
      thoughts.push({
        source: 'charity_stance',
        label: 'Sacred Charity Fulfilled',
        moodDelta: 7,
        detail: 'Inspired by essential charitable aid (+7 mood).',
      });
    } else if (recentCharityRefused) {
      preceptMood -= 5;
      thoughts.push({
        source: 'charity_stance',
        label: 'Betrayed Charitable Duty',
        moodDelta: -5,
        detail: 'Haunted by refusing essential charity (-5 mood).',
      });
    }
  }

  // 8. slavery_stance
  const hasCaptiveLabor =
    typeof context.colonyHasCaptiveLaborOverride === 'boolean'
      ? context.colonyHasCaptiveLaborOverride
      : state.history.colonyHasCaptiveLabor;

  if (p.slavery_stance === 'horrible') {
    if (hasCaptiveLabor) {
      preceptMood -= 6;
      thoughts.push({
        source: 'slavery_stance',
        label: 'Captive Labor Abhorrence',
        moodDelta: -6,
        detail: 'Deeply outraged by captive labor in the settlement (-6 mood).',
      });
    } else {
      preceptMood += 2;
      thoughts.push({
        source: 'slavery_stance',
        label: 'Free Settlement Pride',
        moodDelta: 2,
        detail: 'Proud to live in a free frontier settlement (+2 mood).',
      });
    }
  } else if (p.slavery_stance === 'disapproved' && hasCaptiveLabor) {
    preceptMood -= 3;
    thoughts.push({
      source: 'slavery_stance',
      label: 'Uneasy Over Captive Labor',
      moodDelta: -3,
      detail: 'Disapproves of holding captive laborers (-3 mood).',
    });
  } else if (p.slavery_stance === 'honorable' && hasCaptiveLabor) {
    preceptMood += 3;
    thoughts.push({
      source: 'slavery_stance',
      label: 'Captive Tribute',
      moodDelta: 3,
      detail: 'Views captured workers as martial tribute (+3 mood).',
    });
  }

  // 9. feast_expectation + Collectivist work drive (+12%) & High Life craft trade
  if (memeSet.has('collectivist')) {
    workSpeedMultiplier += COLLECTIVIST_WORK_DRIVE_BONUS;
    forbidsSelfishLuxury = true;
  }
  if (p.feast_expectation === 'austere') {
    forbidsSelfishLuxury = true;
    if (context.hasSelfishLuxury) {
      preceptMood += COLLECTIVIST_LUXURY_MOOD_PENALTY;
      thoughts.push({
        source: 'feast_expectation',
        label: 'Selfish Luxury Shamed',
        moodDelta: COLLECTIVIST_LUXURY_MOOD_PENALTY,
        detail: `Austere collective rejects private extravagance (${COLLECTIVIST_LUXURY_MOOD_PENALTY} mood).`,
      });
    } else {
      preceptMood += COLLECTIVIST_HUMBLE_MOOD_BONUS;
      thoughts.push({
        source: 'feast_expectation',
        label: 'Shared Humble Discipline',
        moodDelta: COLLECTIVIST_HUMBLE_MOOD_BONUS,
        detail: `Content with shared colony toil (+${COLLECTIVIST_HUMBLE_MOOD_BONUS} mood).`,
      });
    }
  } else if (p.feast_expectation === 'celebratory') {
    const recentTea =
      Boolean(context.consumedTeaOrBrew) ||
      (state.history.lastTeaBrewDay > 0 && state.day - state.history.lastTeaBrewDay <= 10);
    if (recentTea) {
      preceptMood += HIGH_LIFE_BREW_MOOD_BONUS;
      thoughts.push({
        source: 'feast_expectation',
        label: 'Spirited Tea and Brew',
        moodDelta: HIGH_LIFE_BREW_MOOD_BONUS,
        detail: `Savors warm frontier tea and festive brews (+${HIGH_LIFE_BREW_MOOD_BONUS} mood).`,
      });
    } else if (state.day > 10) {
      preceptMood += HIGH_LIFE_DRY_MOOD_PENALTY;
      thoughts.push({
        source: 'feast_expectation',
        label: 'Longing for Brew Festival',
        moodDelta: HIGH_LIFE_DRY_MOOD_PENALTY,
        detail: `Misses celebratory tea and brew gatherings (${HIGH_LIFE_DRY_MOOD_PENALTY} mood).`,
      });
    }
  }
  if (memeSet.has('high_life')) {
    tradeCraftMarginBonusPct += HIGH_LIFE_CRAFT_TRADE_BONUS_PCT;
  }

  // 10. combat_fervor (strictly colonist discipline, zero enemy nerfs)
  if (p.combat_fervor === 'steadfast') {
    combatPowerMultiplier *= 1.06;
  } else if (p.combat_fervor === 'zealous') {
    combatPowerMultiplier *= 1.12;
    if (context.inActiveCombat) {
      preceptMood += 3;
      thoughts.push({
        source: 'combat_fervor',
        label: 'Battlefield Fervor',
        moodDelta: 3,
        detail: 'Steeled by zealous martial conviction during combat (+3 mood).',
      });
    }
  }

  // 11. anomaly_study (Void Worship embraces Monolith +20% & hates suppression)
  const anomalyPosture = context.anomalyPostureOverride ?? state.history.anomalyPosture;
  if (p.anomaly_study === 'embrace') {
    anomalyResearchMultiplier = Math.max(researchSpeedMultiplier, 1 + VOID_WORSHIP_RESEARCH_BONUS);
    if (anomalyPosture === 'studied') {
      preceptMood += VOID_WORSHIP_STUDY_MOOD_BONUS;
      thoughts.push({
        source: 'anomaly_study',
        label: 'Monolith Communion',
        moodDelta: VOID_WORSHIP_STUDY_MOOD_BONUS,
        detail: `Reveres active Anomaly Monolith and Xeno-Ascension study (+${VOID_WORSHIP_STUDY_MOOD_BONUS} mood, +20% research).`,
      });
    } else if (anomalyPosture === 'suppressed') {
      preceptMood += VOID_WORSHIP_SUPPRESSION_PENALTY;
      thoughts.push({
        source: 'anomaly_study',
        label: 'Void Suppression Resentment',
        moodDelta: VOID_WORSHIP_SUPPRESSION_PENALTY,
        detail: `Angered that the Monolith is being suppressed (${VOID_WORSHIP_SUPPRESSION_PENALTY} mood).`,
      });
    }
  } else if (p.anomaly_study === 'suppress') {
    anomalyResearchMultiplier = researchSpeedMultiplier * 0.9;
    if (anomalyPosture === 'suppressed') {
      preceptMood += 3;
      thoughts.push({
        source: 'anomaly_study',
        label: 'Anomaly Contained',
        moodDelta: 3,
        detail: 'Reassured that strange monolith energies are kept sealed (+3 mood).',
      });
    } else if (anomalyPosture === 'studied') {
      preceptMood -= 5;
      thoughts.push({
        source: 'anomaly_study',
        label: 'Forbidden Void Study',
        moodDelta: -5,
        detail: 'Troubled by reckless monolith experiments (-5 mood).',
      });
    }
  } else {
    anomalyResearchMultiplier = researchSpeedMultiplier;
    if (anomalyPosture === 'studied') {
      preceptMood -= 2;
      thoughts.push({
        source: 'anomaly_study',
        label: 'Wary of Monolith Study',
        moodDelta: -2,
        detail: 'Cautious about prolonged anomaly study (-2 mood).',
      });
    }
  }

  // 12. execution_stance
  const recentExecution =
    state.history.lastExecutionDay > 0 && state.day - state.history.lastExecutionDay <= 10;
  if (recentExecution) {
    if (p.execution_stance === 'abhorrent') {
      preceptMood -= 6;
      thoughts.push({
        source: 'execution_stance',
        label: 'Horrified by Execution',
        moodDelta: -6,
        detail: 'Condemns capital execution as abhorrent (-6 mood).',
      });
    } else if (p.execution_stance === 'justified_only' && !state.history.lastExecutionWasGuilty) {
      preceptMood -= 4;
      thoughts.push({
        source: 'execution_stance',
        label: 'Unjustified Execution',
        moodDelta: -4,
        detail: 'Troubled by executing a prisoner without clear guilt (-4 mood).',
      });
    } else if (p.execution_stance === 'respected' && state.history.lastExecutionWasGuilty) {
      preceptMood += 3;
      thoughts.push({
        source: 'execution_stance',
        label: 'Stern Frontier Justice',
        moodDelta: 3,
        detail: 'Approves decisive justice against guilty foes (+3 mood).',
      });
    }
  }

  // Enshrined Sacred Relics bonus
  const relicBonuses = getEnshrinedRelicBonuses(state);
  const relicMoodDelta = relicBonuses.colonyMoodBonus;
  if (relicMoodDelta > 0) {
    thoughts.push({
      source: 'relic',
      label: 'Enshrined Frontier Relics',
      moodDelta: relicMoodDelta,
      detail: `Reverence for ${relicBonuses.enshrinedRelicLabels.join(', ')} (+${relicMoodDelta} mood).`,
    });
  }
  if (relicBonuses.researchBonusPct > 0) {
    researchSpeedMultiplier = round4(researchSpeedMultiplier * (1 + relicBonuses.researchBonusPct / 100));
    anomalyResearchMultiplier = round4(anomalyResearchMultiplier * (1 + relicBonuses.researchBonusPct / 100));
  }

  const totalMood = round2(preceptMood + ritualMoodDelta + relicMoodDelta);
  const workMultRounded = round4(workSpeedMultiplier);
  const researchMultRounded = round4(researchSpeedMultiplier);
  const anomalyResearchRounded = round4(anomalyResearchMultiplier);
  const miningMultRounded = round4(miningYieldMultiplier);
  const combatMultRounded = round4(combatPowerMultiplier);

  return {
    colonistId,
    followsColonyCreed: true,
    moodDelta: totalMood,
    preceptMoodDelta: round2(preceptMood),
    ritualMoodDelta,
    relicMoodDelta,
    workSpeedMultiplier: workMultRounded,
    researchSpeedMultiplier: researchMultRounded,
    anomalyResearchMultiplier: anomalyResearchRounded,
    miningYieldMultiplier: miningMultRounded,
    combatPowerMultiplier: combatMultRounded,
    enemyStrengthMultiplier: ENEMY_STRENGTH_MULTIPLIER,
    tradeCraftMarginBonusPct,
    ignoresDarkness,
    forbidsSelfishLuxury,
    raiderRestlessActive,
    thoughts,
    summary: `${state.creed.name} adherent: ${totalMood >= 0 ? '+' : ''}${totalMood} mood, ${Math.round(workMultRounded * 100)}% work, ${Math.round(researchMultRounded * 100)}% research, ${Math.round(combatMultRounded * 100)}% combat discipline.`,
  };
}

// ── 5. MORAL GUIDE CONVERSION & CERTAINTY (0..100) ───────────────────────────

export function getMoralConversionCooldownRemainingDays(
  state: Readonly<RimworldIdeologyPreceptsState>
): number {
  if (state.lastMoralConversionDay <= 0) return 0;
  return Math.max(0, round2(state.lastMoralConversionDay + MORAL_CONVERSION_COOLDOWN_DAYS - state.day));
}

/**
 * Moral Guide conversion sermon reducing a dissenter's Certainty (0..100)
 * using Social skill, enforcing a real 3-day cooldown and real resistance risk.
 */
export function performMoralConversion(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: MoralConversionParams
): { state: RimworldIdeologyPreceptsState; result: MoralConversionResult } {
  const next = cloneState(state);
  const targetId = sanitizeId(params.targetColonistId, '', MAX_COLONIST_ID_LEN);
  const target = next.colonists.find((c) => c.id === targetId);

  if (!target) {
    const reason = 'Target settler could not be found in the colony roster.';
    return {
      state: next,
      result: {
        ok: false,
        reason,
        guideId: next.moralGuideId,
        guideName: null,
        targetId,
        targetName: null,
        attempted: false,
        resisted: false,
        converted: false,
        certaintyBefore: 0,
        certaintyAfter: 0,
        certaintyDelta: 0,
        resistanceChancePct: 0,
        cooldownDaysApplied: 0,
        summary: reason,
      },
    };
  }

  const resolvedGuideId = params.guideColonistId
    ? sanitizeId(params.guideColonistId, '', MAX_COLONIST_ID_LEN)
    : next.moralGuideId;
  const guide = resolvedGuideId
    ? next.colonists.find((c) => c.id === resolvedGuideId) ?? null
    : null;

  if (!guide || guide.creedId !== next.creed.id) {
    const reason = `An active Moral Guide belonging to ${next.creed.name} is required to lead conversion.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        guideId: resolvedGuideId ?? null,
        guideName: guide?.name ?? null,
        targetId: target.id,
        targetName: target.name,
        attempted: false,
        resisted: false,
        converted: false,
        certaintyBefore: target.certaintyPct,
        certaintyAfter: target.certaintyPct,
        certaintyDelta: 0,
        resistanceChancePct: 0,
        cooldownDaysApplied: 0,
        summary: reason,
      },
    };
  }

  if (guide.id === target.id) {
    const reason = 'The Moral Guide cannot target themselves for a conversion sermon.';
    return {
      state: next,
      result: {
        ok: false,
        reason,
        guideId: guide.id,
        guideName: guide.name,
        targetId: target.id,
        targetName: target.name,
        attempted: false,
        resisted: false,
        converted: false,
        certaintyBefore: target.certaintyPct,
        certaintyAfter: target.certaintyPct,
        certaintyDelta: 0,
        resistanceChancePct: 0,
        cooldownDaysApplied: 0,
        summary: reason,
      },
    };
  }

  if (target.creedId === next.creed.id) {
    const reason = `${target.name} already adheres to ${next.creed.name}.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        guideId: guide.id,
        guideName: guide.name,
        targetId: target.id,
        targetName: target.name,
        attempted: false,
        resisted: false,
        converted: false,
        certaintyBefore: target.certaintyPct,
        certaintyAfter: target.certaintyPct,
        certaintyDelta: 0,
        resistanceChancePct: 0,
        cooldownDaysApplied: 0,
        summary: reason,
      },
    };
  }

  const cooldownRem = getMoralConversionCooldownRemainingDays(next);
  if (cooldownRem > 0) {
    const reason = `Moral Guide conversion is on cooldown for ${cooldownRem} more days.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        guideId: guide.id,
        guideName: guide.name,
        targetId: target.id,
        targetName: target.name,
        attempted: false,
        resisted: false,
        converted: false,
        certaintyBefore: target.certaintyPct,
        certaintyAfter: target.certaintyPct,
        certaintyDelta: 0,
        resistanceChancePct: 0,
        cooldownDaysApplied: 0,
        summary: reason,
      },
    };
  }

  const socialSkill = clamp(round2(params.guideSocialSkill), 0, 20);
  const stubbornness = clamp(round2(params.targetStubbornnessPct ?? 0), 0, 100);
  const targetMood = clamp(round2(params.targetMoodPct ?? 55), 0, 100);
  const certaintyBefore = target.certaintyPct;

  // Authentic resistance risk scales with low Social, high target Certainty, and stubborn traits
  const resistanceChance = clamp(
    0.42 - socialSkill * 0.017 + (certaintyBefore / 100) * 0.16 + (stubbornness / 100) * 0.25,
    0.08,
    0.85
  );
  const resistanceChancePct = round2(resistanceChance * 100);

  const attemptIndex = next.totalConversionAttempts;
  next.totalConversionAttempts += 1;
  next.lastMoralConversionDay = next.day;

  const roll = deterministicUnitFloat(
    next.seed,
    next.day,
    `${guide.id}:${target.id}:${attemptIndex}`,
    'moral_conversion_roll'
  );

  if (roll < resistanceChance) {
    // Real failure/resistance risk: cooldown spent, certainty holds or hardens on sharp pushback
    const backlash = roll < resistanceChance * 0.45 ? 4 : 0;
    const certaintyAfter = round2(clamp(certaintyBefore + backlash, CERTAINTY_MIN, CERTAINTY_MAX));
    const delta = round2(certaintyAfter - certaintyBefore);
    target.certaintyPct = certaintyAfter;
    next.totalConversionResistances += 1;

    const summary =
      backlash > 0
        ? `${target.name} resisted ${guide.name}'s conversion sermon, hardening certainty to ${certaintyAfter}%.`
        : `${target.name} resisted ${guide.name}'s conversion sermon; certainty remained at ${certaintyAfter}%.`;
    next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'conversion', summary);

    return {
      state: next,
      result: {
        ok: true,
        reason: null,
        guideId: guide.id,
        guideName: guide.name,
        targetId: target.id,
        targetName: target.name,
        attempted: true,
        resisted: true,
        converted: false,
        certaintyBefore,
        certaintyAfter,
        certaintyDelta: delta,
        resistanceChancePct,
        cooldownDaysApplied: MORAL_CONVERSION_COOLDOWN_DAYS,
        summary,
      },
    };
  }

  // Persuasive sermon reduces dissenter certainty
  const powerRoll = deterministicUnitFloat(
    next.seed,
    next.day,
    `${guide.id}:${target.id}:${attemptIndex}`,
    'moral_conversion_power'
  );
  const basePower = 14 + socialSkill * 2.1;
  const variance = 0.88 + powerRoll * 0.24;
  const moodMult = targetMood < 35 ? 1.15 : targetMood > 75 ? 0.88 : 1.0;
  const stubbornMult = 1 - stubbornness * 0.004;
  const certaintyDrop = round2(clamp(basePower * variance * moodMult * stubbornMult, 6, 72));
  const rawAfter = round2(certaintyBefore - certaintyDrop);

  if (rawAfter <= 0) {
    target.creedId = next.creed.id;
    target.creedName = next.creed.name;
    target.certaintyPct = POST_CONVERSION_INITIAL_CERTAINTY_PCT;
    target.lastConvertedDay = next.day;
    next.totalConversions += 1;

    const summary = `${guide.name} converted ${target.name} to ${next.creed.name} (new certainty ${POST_CONVERSION_INITIAL_CERTAINTY_PCT}%).`;
    next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'conversion', summary);

    return {
      state: next,
      result: {
        ok: true,
        reason: null,
        guideId: guide.id,
        guideName: guide.name,
        targetId: target.id,
        targetName: target.name,
        attempted: true,
        resisted: false,
        converted: true,
        certaintyBefore,
        certaintyAfter: POST_CONVERSION_INITIAL_CERTAINTY_PCT,
        certaintyDelta: round2(-certaintyBefore),
        resistanceChancePct,
        cooldownDaysApplied: MORAL_CONVERSION_COOLDOWN_DAYS,
        summary,
      },
    };
  }

  target.certaintyPct = rawAfter;
  const summary = `${guide.name} lowered ${target.name}'s certainty from ${certaintyBefore}% to ${rawAfter}% (-${certaintyDrop}%).`;
  next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'conversion', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      guideId: guide.id,
      guideName: guide.name,
      targetId: target.id,
      targetName: target.name,
      attempted: true,
      resisted: false,
      converted: false,
      certaintyBefore,
      certaintyAfter: rawAfter,
      certaintyDelta: round2(rawAfter - certaintyBefore),
      resistanceChancePct,
      cooldownDaysApplied: MORAL_CONVERSION_COOLDOWN_DAYS,
      summary,
    },
  };
}

// ── 6. ALTAR / IDEOGRAM RITUAL QUALITY CALCULATOR & 5 RITUALS ────────────────

export function getRitualCooldownRemainingDays(
  state: Readonly<RimworldIdeologyPreceptsState>,
  ritualId: IdeologyRitualId
): number {
  const lastDay = state.ritualLastPerformedDay[ritualId] ?? 0;
  if (lastDay <= 0) return 0;
  const spec = RITUAL_CATALOG[ritualId];
  return Math.max(0, round2(lastDay + spec.cooldownDays - state.day));
}

function classifyRitualScoreToTier(score: number): RitualOutcomeTier {
  if (score < 25) return 'awful';
  if (score < 55) return 'boring';
  if (score < 83) return 'fun';
  return 'unforgettable';
}

/**
 * Pure Ritual Quality Calculator (0..100%) integrating Altar/Ideogram presence,
 * Room Impressiveness tier, Participant count, Moral Guide presence,
 * Enshrined Sacred Relic Shrine bonus (+10% each), and Meme synergy.
 */
export function calculateRitualQuality(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: RitualQualityParams
): RitualQualityBreakdown {
  const spec = RITUAL_CATALOG[params.ritualId];
  const hasAltar = params.hasAltarOverride ?? state.altar.hasAltar;
  const hasIdeogram = params.hasIdeogramOverride ?? state.altar.hasIdeogram;
  const roomTier =
    params.roomTierOverride && ROOM_IMPRESSIVENESS_TIERS.includes(params.roomTierOverride)
      ? params.roomTierOverride
      : state.altar.roomTier;

  const participantCount = Math.max(0, Math.floor(params.participantCount));
  const enshrinedCount =
    typeof params.enshrinedRelicCountOverride === 'number'
      ? clamp(Math.floor(params.enshrinedRelicCountOverride), 0, 3)
      : getEnshrinedRelicBonuses(state).enshrinedCount;

  const basePct = 5;
  const altarBonusPct = hasAltar ? 22 : hasIdeogram ? 14 : 0;
  const roomBonusPct = ROOM_IMPRESSIVENESS_RITUAL_BONUS[roomTier];
  const participantBonusPct = Math.min(6, participantCount) * 4; // +4%..+24%

  const guideSocial = clamp(Math.floor(params.guideSocialSkill ?? 8), 0, 20);
  const hasValidGuide = Boolean(params.moralGuidePresent);
  const moralGuideBonusPct = hasValidGuide ? 12 + Math.min(4, Math.floor(guideSocial / 5)) : 0;

  // Enshrined relics only confer shrine bonus when an Altar or Ideogram sanctuary exists
  const relicShrineBonusPct =
    hasAltar || hasIdeogram ? enshrinedCount * RELIC_RITUAL_QUALITY_BONUS_PCT : 0;

  let memeSynergyBonusPct = 0;
  if (spec.synergyMeme && state.creed.memes.includes(spec.synergyMeme)) {
    if (spec.synergyMeme === 'high_life') {
      memeSynergyBonusPct = params.serveTeaBrewToast === false ? 2 : 5;
    } else {
      memeSynergyBonusPct = 5;
    }
  }

  const rawQuality =
    basePct +
    altarBonusPct +
    roomBonusPct +
    participantBonusPct +
    moralGuideBonusPct +
    relicShrineBonusPct +
    memeSynergyBonusPct;

  const qualityPct = round2(clamp(rawQuality, 0, 100));
  const expectedTier = classifyRitualScoreToTier(qualityPct);
  const expectedTierLabel = RITUAL_OUTCOME_CATALOG[expectedTier].label;
  const roomTierLabel = ROOM_IMPRESSIVENESS_LABELS[roomTier];

  const summary = `${spec.label} quality ${qualityPct}% (${expectedTierLabel} expected): ${hasAltar ? 'Altar' : hasIdeogram ? 'Ideogram' : 'No Altar'}, ${roomTierLabel} temple, ${participantCount} attendees, ${enshrinedCount} enshrined relics.`;

  return {
    ritualId: spec.id,
    ritualLabel: spec.label,
    qualityPct,
    basePct,
    altarBonusPct,
    roomBonusPct,
    roomTier,
    roomTierLabel,
    participantCount,
    participantBonusPct,
    moralGuideBonusPct,
    relicShrineBonusPct,
    enshrinedRelicCount: enshrinedCount,
    memeSynergyBonusPct,
    expectedTier,
    expectedTierLabel,
    summary,
  };
}

function createZeroResources(): FestivalResourceBundle {
  return { meals: 0, wood: 0, silver: 0, teaBrew: 0 };
}

/**
 * Executes one of the 5 authentic RimWorld Ideology Rituals.
 * Enforces real 6-day cooldowns, real festival resource costs (zero freebies),
 * real Relic requirement for Relic Veneration, and deterministic Awful..Unforgettable outcomes.
 */
export function performIdeologyRitual(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: PerformIdeologyRitualParams
): { state: RimworldIdeologyPreceptsState; result: PerformIdeologyRitualResult } {
  const next = cloneState(state);
  const spec = RITUAL_CATALOG[params.ritualId];

  if (!spec) {
    const reason = 'Requested ritual is not recognized by the colony creed.';
    return {
      state: next,
      result: {
        ok: false,
        reason,
        ritualId: params.ritualId,
        ritualLabel: 'Unknown Ritual',
        quality: null,
        outcomeTier: null,
        outcomeLabel: null,
        moodDelta: 0,
        moodDurationDays: 0,
        developmentPointsAwarded: 0,
        inspiredRecruitTriggered: false,
        pilgrimageGoodwillDelta: 0,
        conversionConverted: false,
        conversionCertaintyDelta: 0,
        cooldownDaysApplied: 0,
        resourcesSpent: createZeroResources(),
        summary: reason,
      },
    };
  }

  // 1. Cooldown guard (6 days)
  const cooldownRem = getRitualCooldownRemainingDays(next, spec.id);
  if (cooldownRem > 0) {
    const reason = `${spec.label} is on cooldown for ${cooldownRem} more days.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        ritualId: spec.id,
        ritualLabel: spec.label,
        quality: null,
        outcomeTier: null,
        outcomeLabel: null,
        moodDelta: 0,
        moodDurationDays: 0,
        developmentPointsAwarded: 0,
        inspiredRecruitTriggered: false,
        pilgrimageGoodwillDelta: 0,
        conversionConverted: false,
        conversionCertaintyDelta: 0,
        cooldownDaysApplied: 0,
        resourcesSpent: createZeroResources(),
        summary: reason,
      },
    };
  }

  // 2. Participant validation
  const participantIds = params.participantIds
    ? params.participantIds
        .map((id) => sanitizeId(id, '', MAX_COLONIST_ID_LEN))
        .filter((id) => id.length > 0)
    : [];
  const participantCount =
    typeof params.participantCount === 'number'
      ? Math.max(0, Math.floor(params.participantCount))
      : participantIds.length > 0
        ? participantIds.length
        : next.colonists.length;

  if (participantCount <= 0) {
    const reason = `${spec.label} requires at least 1 participating settler.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        ritualId: spec.id,
        ritualLabel: spec.label,
        quality: null,
        outcomeTier: null,
        outcomeLabel: null,
        moodDelta: 0,
        moodDurationDays: 0,
        developmentPointsAwarded: 0,
        inspiredRecruitTriggered: false,
        pilgrimageGoodwillDelta: 0,
        conversionConverted: false,
        conversionCertaintyDelta: 0,
        cooldownDaysApplied: 0,
        resourcesSpent: createZeroResources(),
        summary: reason,
      },
    };
  }

  // 3. Relic Veneration requires at least one enshrined Sacred Relic (zero freebies)
  const relicBonuses = getEnshrinedRelicBonuses(next);
  if (spec.requiresEnshrinedRelic && relicBonuses.enshrinedCount <= 0) {
    const reason = `${spec.label} requires at least one Sacred Relic enshrined on the colony Altar.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        ritualId: spec.id,
        ritualLabel: spec.label,
        quality: null,
        outcomeTier: null,
        outcomeLabel: null,
        moodDelta: 0,
        moodDurationDays: 0,
        developmentPointsAwarded: 0,
        inspiredRecruitTriggered: false,
        pilgrimageGoodwillDelta: 0,
        conversionConverted: false,
        conversionCertaintyDelta: 0,
        cooldownDaysApplied: 0,
        resourcesSpent: createZeroResources(),
        summary: reason,
      },
    };
  }

  // 4. Conversion Ceremony requires a valid dissenter target
  let dissenterTarget: IdeologyColonistRecord | null = null;
  if (spec.requiresDissenterTarget) {
    const targetId = params.targetDissenterId
      ? sanitizeId(params.targetDissenterId, '', MAX_COLONIST_ID_LEN)
      : '';
    dissenterTarget =
      (targetId ? next.colonists.find((c) => c.id === targetId) : null) ??
      next.colonists.find((c) => c.creedId !== next.creed.id) ??
      null;

    if (!dissenterTarget || dissenterTarget.creedId === next.creed.id) {
      const reason = `${spec.label} requires a dissenting settler who follows another creed.`;
      return {
        state: next,
        result: {
          ok: false,
          reason,
          ritualId: spec.id,
          ritualLabel: spec.label,
          quality: null,
          outcomeTier: null,
          outcomeLabel: null,
          moodDelta: 0,
          moodDurationDays: 0,
          developmentPointsAwarded: 0,
          inspiredRecruitTriggered: false,
          pilgrimageGoodwillDelta: 0,
          conversionConverted: false,
          conversionCertaintyDelta: 0,
          cooldownDaysApplied: 0,
          resourcesSpent: createZeroResources(),
          summary: reason,
        },
      };
    }
  }

  // 5. Real Festival Resource Cost enforcement (zero freebies!)
  const cost: FestivalResourceBundle = {
    meals: spec.resourceCost.meals,
    wood: spec.resourceCost.wood,
    silver: spec.resourceCost.silver,
    teaBrew: spec.resourceCost.teaBrew,
  };
  const usingExternalResources = Boolean(params.availableResources);
  const pool: FestivalResourceBundle = usingExternalResources
    ? {
        meals: Math.max(0, Math.floor(params.availableResources?.meals ?? 0)),
        wood: Math.max(0, Math.floor(params.availableResources?.wood ?? 0)),
        silver: Math.max(0, Math.floor(params.availableResources?.silver ?? 0)),
        teaBrew: Math.max(0, Math.floor(params.availableResources?.teaBrew ?? 0)),
      }
    : next.festivalStockpile;

  const shortages: string[] = [];
  if (pool.meals < cost.meals) shortages.push(`${cost.meals - pool.meals} meals`);
  if (pool.wood < cost.wood) shortages.push(`${cost.wood - pool.wood} wood`);
  if (pool.silver < cost.silver) shortages.push(`${cost.silver - pool.silver} silver`);
  if (pool.teaBrew < cost.teaBrew) shortages.push(`${cost.teaBrew - pool.teaBrew} tea brew`);

  if (shortages.length > 0) {
    const reason = `${spec.label} cannot begin without festival supplies (missing ${shortages.join(', ')}).`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        ritualId: spec.id,
        ritualLabel: spec.label,
        quality: null,
        outcomeTier: null,
        outcomeLabel: null,
        moodDelta: 0,
        moodDurationDays: 0,
        developmentPointsAwarded: 0,
        inspiredRecruitTriggered: false,
        pilgrimageGoodwillDelta: 0,
        conversionConverted: false,
        conversionCertaintyDelta: 0,
        cooldownDaysApplied: 0,
        resourcesSpent: createZeroResources(),
        summary: reason,
      },
    };
  }

  // Deduct festival supplies if using internal stockpile
  if (!usingExternalResources) {
    next.festivalStockpile.meals -= cost.meals;
    next.festivalStockpile.wood -= cost.wood;
    next.festivalStockpile.silver -= cost.silver;
    next.festivalStockpile.teaBrew -= cost.teaBrew;
  }

  if (cost.teaBrew > 0) {
    next.history.lastTeaBrewDay = next.day;
  }

  // 6. Compute real Ritual Quality & deterministic outcome (Awful..Unforgettable)
  const guidePresent =
    typeof params.moralGuidePresent === 'boolean'
      ? params.moralGuidePresent
      : Boolean(next.moralGuideId);

  const quality = calculateRitualQuality(next, {
    ritualId: spec.id,
    participantCount,
    moralGuidePresent: guidePresent,
    guideSocialSkill: params.guideSocialSkill,
    hasAltarOverride: params.hasAltarOverride,
    hasIdeogramOverride: params.hasIdeogramOverride,
    roomTierOverride: params.roomTierOverride,
    serveTeaBrewToast: params.serveTeaBrewToast ?? cost.teaBrew > 0,
  });

  // Bounded deterministic variance (+/- 6%) preserves dramatic RimWorld uncertainty near thresholds
  // while ensuring clear low/mid/high/grand sanctuaries resolve authentically.
  const outcomeRoll = deterministicUnitFloat(
    next.seed,
    next.day,
    `${spec.id}:${next.totalRitualsHeld}:${participantCount}`,
    'ideology_ritual_outcome'
  );
  const variance = (outcomeRoll - 0.5) * 12; // [-6, +6]
  const effectiveScore = clamp(quality.qualityPct + variance, 0, 100);
  const outcomeTier = classifyRitualScoreToTier(effectiveScore);
  const outcomeSpec = RITUAL_OUTCOME_CATALOG[outcomeTier];

  // Apply ritual mood outcome to participating colonists (or all colony creed adherents)
  const targetIds = new Set(participantIds);
  for (const col of next.colonists) {
    if (targetIds.size === 0 || targetIds.has(col.id)) {
      col.ritualMoodDelta = outcomeSpec.moodDelta;
      col.ritualMoodRemainingDays = outcomeSpec.durationDays;
    }
  }

  // Award Development Points & Inspired Recruit on Unforgettable
  const devPointsAwarded = outcomeSpec.developmentPoints;
  next.creed.developmentPoints += devPointsAwarded;

  const inspiredRecruitTriggered =
    outcomeTier === 'unforgettable' && spec.grantsRecruitOnUnforgettable;
  if (inspiredRecruitTriggered) {
    next.totalInspiredRecruits += 1;
  }

  // Pilgrimage goodwill update (strongest on Relic Veneration)
  let goodwillDelta = 0;
  if (spec.id === 'relic_veneration') {
    goodwillDelta = outcomeSpec.pilgrimageGoodwillBonus;
  } else if (outcomeTier === 'unforgettable' && relicBonuses.enshrinedCount > 0) {
    goodwillDelta = 4;
  }
  if (goodwillDelta !== 0) {
    next.pilgrimageGoodwill = round2(clamp(next.pilgrimageGoodwill + goodwillDelta, 0, 100));
  }

  // Handle Conversion Ceremony certainty shift
  let conversionConverted = false;
  let conversionCertaintyDelta = 0;
  if (spec.id === 'conversion_ceremony' && dissenterTarget) {
    const before = dissenterTarget.certaintyPct;
    const rawAfter = round2(before + outcomeSpec.conversionCertaintyShift);
    if (rawAfter <= 0) {
      dissenterTarget.creedId = next.creed.id;
      dissenterTarget.creedName = next.creed.name;
      dissenterTarget.certaintyPct = RITUAL_CONVERSION_INITIAL_CERTAINTY_PCT;
      dissenterTarget.lastConvertedDay = next.day;
      conversionConverted = true;
      conversionCertaintyDelta = round2(-before);
      next.totalConversions += 1;
    } else {
      const clampedAfter = round2(clamp(rawAfter, CERTAINTY_MIN, CERTAINTY_MAX));
      dissenterTarget.certaintyPct = clampedAfter;
      conversionCertaintyDelta = round2(clampedAfter - before);
    }
  }

  // Record cooldown & counters
  next.ritualLastPerformedDay[spec.id] = next.day;
  next.totalRitualsHeld += 1;
  if (outcomeTier === 'unforgettable') {
    next.totalUnforgettableRituals += 1;
  }

  const moodSign = outcomeSpec.moodDelta >= 0 ? `+${outcomeSpec.moodDelta}` : `${outcomeSpec.moodDelta}`;
  const extras: string[] = [];
  if (devPointsAwarded > 0) extras.push(`+${devPointsAwarded} Development Points`);
  if (inspiredRecruitTriggered) extras.push('inspired frontier recruit attracted');
  if (conversionConverted && dissenterTarget) extras.push(`${dissenterTarget.name} converted`);
  if (goodwillDelta > 0) extras.push(`+${goodwillDelta} Pilgrimage Goodwill`);

  const summary =
    extras.length > 0
      ? `${spec.label} rated ${outcomeSpec.label} (${quality.qualityPct}% quality): ${moodSign} mood for ${outcomeSpec.durationDays}d, ${extras.join(', ')}.`
      : `${spec.label} rated ${outcomeSpec.label} (${quality.qualityPct}% quality): ${moodSign} mood for ${outcomeSpec.durationDays}d.`;

  next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'ritual', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      ritualId: spec.id,
      ritualLabel: spec.label,
      quality,
      outcomeTier,
      outcomeLabel: outcomeSpec.label,
      moodDelta: outcomeSpec.moodDelta,
      moodDurationDays: outcomeSpec.durationDays,
      developmentPointsAwarded: devPointsAwarded,
      inspiredRecruitTriggered,
      pilgrimageGoodwillDelta: goodwillDelta,
      conversionConverted,
      conversionCertaintyDelta,
      cooldownDaysApplied: spec.cooldownDays,
      resourcesSpent: cost,
      summary,
    },
  };
}

// ── 7. 3 SACRED RELIC HUNT CHAINS & ALTAR ENSHRINEMENT ───────────────────────

/**
 * Advances a Sacred Relic investigation by 1 verified clue from a real frontier
 * accomplishment (completed quest, ancient vault, raid intel, monolith archive).
 * Blocks unverified freebies and duplicate replay of the same source reference.
 */
export function advanceRelicInvestigation(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: AdvanceRelicInvestigationParams
): { state: RimworldIdeologyPreceptsState; result: AdvanceRelicInvestigationResult } {
  const next = cloneState(state);
  const spec = SACRED_RELIC_CATALOG[params.relicId];
  const sourceLabel = RELIC_CLUE_SOURCE_LABELS[params.source] ?? 'Frontier Lead';

  if (!spec) {
    const reason = 'Requested Sacred Relic does not belong to this frontier creed.';
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: params.relicId,
        relicLabel: 'Unknown Relic',
        source: params.source,
        sourceLabel,
        cluesBefore: 0,
        cluesAfter: 0,
        cluesRequired: RELIC_CLUES_REQUIRED,
        locationRevealed: false,
        summary: reason,
      },
    };
  }

  const progress = next.relics[spec.id];

  if (!RELIC_CLUE_SOURCES.includes(params.source)) {
    const reason = `Clues for ${spec.label} must come from a verified quest, ancient vault, raid intel, or monolith archive.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        source: params.source,
        sourceLabel,
        cluesBefore: progress.cluesFound,
        cluesAfter: progress.cluesFound,
        cluesRequired: spec.cluesRequired,
        locationRevealed: progress.status === 'location_revealed',
        summary: reason,
      },
    };
  }

  if (params.evidenceVerified === false) {
    const reason = `Unverified rumors cannot advance the ${spec.label} hunt without completed field evidence.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        source: params.source,
        sourceLabel,
        cluesBefore: progress.cluesFound,
        cluesAfter: progress.cluesFound,
        cluesRequired: spec.cluesRequired,
        locationRevealed: progress.status === 'location_revealed',
        summary: reason,
      },
    };
  }

  const cleanRef = sanitizeId(params.sourceRefId, '', 40);
  if (!cleanRef) {
    const reason = `A valid source record is required to log a clue for ${spec.label}.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        source: params.source,
        sourceLabel,
        cluesBefore: progress.cluesFound,
        cluesAfter: progress.cluesFound,
        cluesRequired: spec.cluesRequired,
        locationRevealed: progress.status === 'location_revealed',
        summary: reason,
      },
    };
  }

  if (progress.status === 'recovered' || progress.status === 'enshrined') {
    const reason = `${spec.label} has already been recovered.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        source: params.source,
        sourceLabel,
        cluesBefore: progress.cluesFound,
        cluesAfter: progress.cluesFound,
        cluesRequired: spec.cluesRequired,
        locationRevealed: false,
        summary: reason,
      },
    };
  }

  if (progress.cluesFound >= spec.cluesRequired) {
    const reason = `All ${spec.cluesRequired} clues for ${spec.label} are already gathered; mount a recovery expedition.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        source: params.source,
        sourceLabel,
        cluesBefore: progress.cluesFound,
        cluesAfter: progress.cluesFound,
        cluesRequired: spec.cluesRequired,
        locationRevealed: true,
        summary: reason,
      },
    };
  }

  const sourceHash = fnv1aHash32(`${spec.id}|${params.source}|${cleanRef}`);
  if (progress.clueSourceHashes.includes(sourceHash)) {
    const reason = `That ${sourceLabel} lead was already logged for ${spec.label}; duplicate clues are not allowed.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        source: params.source,
        sourceLabel,
        cluesBefore: progress.cluesFound,
        cluesAfter: progress.cluesFound,
        cluesRequired: spec.cluesRequired,
        locationRevealed: false,
        summary: reason,
      },
    };
  }

  const cluesBefore = progress.cluesFound;
  progress.cluesFound = Math.min(spec.cluesRequired, cluesBefore + 1);
  progress.clueSourceHashes.push(sourceHash);
  next.totalCluesDiscovered += 1;

  const locationRevealed = progress.cluesFound >= spec.cluesRequired;
  if (locationRevealed) {
    progress.status = 'location_revealed';
    progress.discoveredDay = next.day;
  } else {
    progress.status = 'investigating';
  }

  const summary = locationRevealed
    ? `${sourceLabel} yielded clue ${progress.cluesFound}/${spec.cluesRequired} for ${spec.label}: final vault coordinates revealed!`
    : `${sourceLabel} yielded clue ${progress.cluesFound}/${spec.cluesRequired} toward ${spec.label}.`;
  next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'relic', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      relicId: spec.id,
      relicLabel: spec.label,
      source: params.source,
      sourceLabel,
      cluesBefore,
      cluesAfter: progress.cluesFound,
      cluesRequired: spec.cluesRequired,
      locationRevealed,
      summary,
    },
  };
}

/**
 * Mounts a real recovery expedition for a Sacred Relic once all 3 clues are uncovered.
 * Enforces 3/3 clues, real expedition silver & meal supplies, and unnerfed guardian defense.
 */
export function recoverSacredRelic(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: RecoverSacredRelicParams
): { state: RimworldIdeologyPreceptsState; result: RecoverSacredRelicResult } {
  const next = cloneState(state);
  const spec = SACRED_RELIC_CATALOG[params.relicId];

  if (!spec) {
    const reason = 'Requested Sacred Relic is unknown.';
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: params.relicId,
        relicLabel: 'Unknown Relic',
        recovered: false,
        enshrined: false,
        repelledByGuardians: false,
        requiredPower: RELIC_RECOVERY_MIN_POWER,
        expeditionPower: 0,
        developmentPointsAwarded: 0,
        silverSpent: 0,
        mealsSpent: 0,
        summary: reason,
      },
    };
  }

  const progress = next.relics[spec.id];
  const expeditionPower = Math.max(0, round2(params.expeditionPower));

  if (progress.status === 'recovered' || progress.status === 'enshrined') {
    const reason = `${spec.label} has already been recovered by the colony.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        recovered: false,
        enshrined: progress.status === 'enshrined',
        repelledByGuardians: false,
        requiredPower: spec.recoveryMinPower,
        expeditionPower,
        developmentPointsAwarded: 0,
        silverSpent: 0,
        mealsSpent: 0,
        summary: reason,
      },
    };
  }

  if (progress.cluesFound < spec.cluesRequired || progress.status !== 'location_revealed') {
    const reason = `${spec.label} requires ${spec.cluesRequired} verified clues before recovery (${progress.cluesFound}/${spec.cluesRequired} found).`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        recovered: false,
        enshrined: false,
        repelledByGuardians: false,
        requiredPower: spec.recoveryMinPower,
        expeditionPower,
        developmentPointsAwarded: 0,
        silverSpent: 0,
        mealsSpent: 0,
        summary: reason,
      },
    };
  }

  // Real expedition cost (zero freebies)
  const usingExternal = Boolean(params.availableResources);
  const availSilver = usingExternal
    ? Math.max(0, Math.floor(params.availableResources?.silver ?? 0))
    : next.festivalStockpile.silver;
  const availMeals = usingExternal
    ? Math.max(0, Math.floor(params.availableResources?.meals ?? 0))
    : next.festivalStockpile.meals;

  if (availSilver < spec.recoveryCostSilver || availMeals < spec.recoveryCostMeals) {
    const reason = `Expedition for ${spec.label} requires ${spec.recoveryCostSilver} silver and ${spec.recoveryCostMeals} meals in supplies.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        recovered: false,
        enshrined: false,
        repelledByGuardians: false,
        requiredPower: spec.recoveryMinPower,
        expeditionPower,
        developmentPointsAwarded: 0,
        silverSpent: 0,
        mealsSpent: 0,
        summary: reason,
      },
    };
  }

  if (!usingExternal) {
    next.festivalStockpile.silver -= spec.recoveryCostSilver;
    next.festivalStockpile.meals -= spec.recoveryCostMeals;
  }

  // Unnerfed ancient vault guardians test real expedition combat strength
  if (expeditionPower < spec.recoveryMinPower) {
    const summary = `Relic guardians repelled the under-strength expedition for ${spec.label} (${expeditionPower}/${spec.recoveryMinPower} combat strength required).`;
    next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'relic', summary);
    return {
      state: next,
      result: {
        ok: false,
        reason: summary,
        relicId: spec.id,
        relicLabel: spec.label,
        recovered: false,
        enshrined: false,
        repelledByGuardians: true,
        requiredPower: spec.recoveryMinPower,
        expeditionPower,
        developmentPointsAwarded: 0,
        silverSpent: spec.recoveryCostSilver,
        mealsSpent: spec.recoveryCostMeals,
        summary,
      },
    };
  }

  progress.status = 'recovered';
  progress.recoveredDay = next.day;
  next.totalRelicsRecovered += 1;
  next.creed.developmentPoints += RELIC_RECOVERY_DEV_POINTS;

  let enshrined = false;
  let finalState = next;
  let summary = `Recovered ${spec.label} from the ancient frontier vault (+${RELIC_RECOVERY_DEV_POINTS} Development Points)!`;
  finalState.chronicle = pushChronicleEntry(finalState.chronicle, finalState.day, 'relic', summary);

  if (params.autoEnshrine) {
    const enshrinedAttempt = enshrineSacredRelic(finalState, spec.id);
    if (enshrinedAttempt.result.ok) {
      finalState = enshrinedAttempt.state;
      enshrined = true;
      summary = `Recovered and enshrined ${spec.label} on the Altar (+${spec.ritualQualityBonusPct}% Ritual Quality, +${spec.pilgrimageGoodwillBonus} Pilgrimage Goodwill)!`;
    }
  }

  return {
    state: finalState,
    result: {
      ok: true,
      reason: null,
      relicId: spec.id,
      relicLabel: spec.label,
      recovered: true,
      enshrined,
      repelledByGuardians: false,
      requiredPower: spec.recoveryMinPower,
      expeditionPower,
      developmentPointsAwarded: RELIC_RECOVERY_DEV_POINTS,
      silverSpent: spec.recoveryCostSilver,
      mealsSpent: spec.recoveryCostMeals,
      summary,
    },
  };
}

/**
 * Enshrines a recovered Sacred Relic on the colony Altar for colony-wide
 * Pilgrimage Goodwill (+8) and +10% Ritual Quality per enshrined relic.
 */
export function enshrineSacredRelic(
  state: Readonly<RimworldIdeologyPreceptsState>,
  relicId: SacredRelicId
): { state: RimworldIdeologyPreceptsState; result: EnshrineSacredRelicResult } {
  const next = cloneState(state);
  const spec = SACRED_RELIC_CATALOG[relicId];

  if (!spec) {
    const reason = 'Requested Sacred Relic is unknown.';
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId,
        relicLabel: 'Unknown Relic',
        enshrinedCount: getEnshrinedRelicBonuses(next).enshrinedCount,
        ritualQualityBonusPct: getEnshrinedRelicBonuses(next).ritualQualityBonusPct,
        pilgrimageGoodwillDelta: 0,
        summary: reason,
      },
    };
  }

  const progress = next.relics[spec.id];
  const currentBonuses = getEnshrinedRelicBonuses(next);

  if (progress.status === 'enshrined') {
    const reason = `${spec.label} is already enshrined on the colony Altar.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        enshrinedCount: currentBonuses.enshrinedCount,
        ritualQualityBonusPct: currentBonuses.ritualQualityBonusPct,
        pilgrimageGoodwillDelta: 0,
        summary: reason,
      },
    };
  }

  if (progress.status !== 'recovered') {
    const reason = `${spec.label} must be recovered before it can be enshrined on an Altar.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        enshrinedCount: currentBonuses.enshrinedCount,
        ritualQualityBonusPct: currentBonuses.ritualQualityBonusPct,
        pilgrimageGoodwillDelta: 0,
        summary: reason,
      },
    };
  }

  if (!next.altar.hasAltar) {
    const reason = `Build a consecrated Altar before enshrining ${spec.label}.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        enshrinedCount: currentBonuses.enshrinedCount,
        ritualQualityBonusPct: currentBonuses.ritualQualityBonusPct,
        pilgrimageGoodwillDelta: 0,
        summary: reason,
      },
    };
  }

  if (currentBonuses.enshrinedCount >= next.altar.reliquarySlots) {
    const reason = `All ${next.altar.reliquarySlots} Altar reliquary slots are already occupied.`;
    return {
      state: next,
      result: {
        ok: false,
        reason,
        relicId: spec.id,
        relicLabel: spec.label,
        enshrinedCount: currentBonuses.enshrinedCount,
        ritualQualityBonusPct: currentBonuses.ritualQualityBonusPct,
        pilgrimageGoodwillDelta: 0,
        summary: reason,
      },
    };
  }

  progress.status = 'enshrined';
  progress.enshrinedDay = next.day;
  next.pilgrimageGoodwill = round2(
    clamp(next.pilgrimageGoodwill + spec.pilgrimageGoodwillBonus, 0, 100)
  );
  const updatedBonuses = getEnshrinedRelicBonuses(next);

  const summary = `Enshrined ${spec.label} on the colony Altar (+${spec.ritualQualityBonusPct}% Ritual Quality, +${spec.pilgrimageGoodwillBonus} Pilgrimage Goodwill).`;
  next.chronicle = pushChronicleEntry(next.chronicle, next.day, 'relic', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      relicId: spec.id,
      relicLabel: spec.label,
      enshrinedCount: updatedBonuses.enshrinedCount,
      ritualQualityBonusPct: updatedBonuses.ritualQualityBonusPct,
      pilgrimageGoodwillDelta: spec.pilgrimageGoodwillBonus,
      summary,
    },
  };
}

// ── 8. ZERO-ARBITRAGE IDEOLOGY TRADE QUOTE & DAILY STEP ──────────────────────

/**
 * Computes fair frontier trade prices with High Life craft trade and
 * Pilgrimage Goodwill bonuses while strictly enforcing zero trade arbitrage
 * (effectiveSellPrice is ALWAYS strictly less than effectiveBuyPrice).
 */
export function computeIdeologyTradeQuote(
  state: Readonly<RimworldIdeologyPreceptsState>,
  params: {
    baseMarketValue: number;
    isCraftOrBrewGood?: boolean;
    baseBuyMultiplier?: number;
    baseSellMultiplier?: number;
  }
): IdeologyTradeQuote {
  const baseValue = Math.max(1, round2(params.baseMarketValue));
  const rawBuyMult = clamp(params.baseBuyMultiplier ?? 1.28, 1.02, 2.5);
  const rawSellMult = clamp(params.baseSellMultiplier ?? 0.72, 0.25, 0.98);

  const highLifeApplied =
    state.creed.memes.includes('high_life') && params.isCraftOrBrewGood !== false;
  const pilgrimageBonusPct = round2(Math.min(4, state.pilgrimageGoodwill * 0.04));

  const buyDiscountRatio = (highLifeApplied ? 0.04 : 0) + pilgrimageBonusPct / 200;
  const sellBoostRatio = (highLifeApplied ? HIGH_LIFE_CRAFT_TRADE_BONUS_PCT / 100 : 0) + pilgrimageBonusPct / 100;

  const effectiveBuyPrice = Math.max(2, round2(baseValue * Math.max(1.02, rawBuyMult - buyDiscountRatio)));
  const uncappedSellPrice = round2(baseValue * (rawSellMult + sellBoostRatio));
  const maxSafeSellPrice = round2(effectiveBuyPrice * (1 - ZERO_ARBITRAGE_MIN_SPREAD_RATIO));

  const arbitrageBlocked = uncappedSellPrice > maxSafeSellPrice;
  const effectiveSellPrice = Math.max(0.5, Math.min(uncappedSellPrice, maxSafeSellPrice));
  const roundTripNetSilver = round2(effectiveSellPrice - effectiveBuyPrice);

  const summary = highLifeApplied
    ? `High Life artisan trade quote: buy ${effectiveBuyPrice} silver, sell ${effectiveSellPrice} silver (fair non-arbitrage spread).`
    : `Frontier trade quote: buy ${effectiveBuyPrice} silver, sell ${effectiveSellPrice} silver.`;

  return {
    baseMarketValue: baseValue,
    effectiveBuyPrice,
    effectiveSellPrice,
    roundTripNetSilver,
    highLifeApplied,
    pilgrimageBonusPct,
    arbitrageBlocked,
    summary,
  };
}

/**
 * Advances daily ideoligion timers: ritual mood decay, gentle certainty drift,
 * tree-cutting memory recovery, and passive pilgrimage goodwill from enshrined relics.
 */
export function stepIdeologyPreceptsDaily(
  state: Readonly<RimworldIdeologyPreceptsState>,
  days = 1
): RimworldIdeologyPreceptsState {
  const stepDays = clamp(round2(days), 0.1, 30);
  const next = cloneState(state);
  next.day = round2(next.day + stepDays);

  const hasSanctuary = next.altar.hasAltar || next.altar.hasIdeogram;

  for (const col of next.colonists) {
    if (col.ritualMoodRemainingDays > 0) {
      col.ritualMoodRemainingDays = round2(Math.max(0, col.ritualMoodRemainingDays - stepDays));
      if (col.ritualMoodRemainingDays <= 0) {
        col.ritualMoodDelta = 0;
      }
    }

    if (col.creedId === next.creed.id) {
      const gain = (hasSanctuary ? DAILY_CERTAINTY_REINFORCEMENT_PCT : 0.75) * stepDays;
      col.certaintyPct = round2(clamp(col.certaintyPct + gain, CERTAINTY_MIN, CERTAINTY_MAX));
    } else {
      const drift = DAILY_DISSENTER_CERTAINTY_DRIFT_PCT * stepDays;
      col.certaintyPct = round2(clamp(col.certaintyPct - drift, 5, CERTAINTY_MAX));
    }
  }

  // Natural forest recovery gradually eases past tree cutting outrage
  if (next.history.recentTreesCut > 0 && next.day - next.history.lastTreeCutDay >= 2) {
    next.history.recentTreesCut = Math.max(0, next.history.recentTreesCut - Math.floor(stepDays * 2));
  }

  // Enshrined Sacred Relics slowly build Pilgrimage Goodwill with friendly frontier travelers
  const relicBonuses = getEnshrinedRelicBonuses(next);
  if (relicBonuses.enshrinedCount > 0) {
    const goodwillPulse = round2(relicBonuses.enshrinedCount * 0.5 * stepDays);
    next.pilgrimageGoodwill = round2(clamp(next.pilgrimageGoodwill + goodwillPulse, 0, 100));
  }

  return next;
}

// ── 9. PLAIN-ENGLISH TELEMETRY DIGEST ────────────────────────────────────────

export function getIdeologyPreceptsDigest(
  state: Readonly<RimworldIdeologyPreceptsState>
): IdeologyPreceptsDigest {
  const adherents = state.colonists.filter((c) => c.creedId === state.creed.id);
  const dissenters = state.colonists.filter((c) => c.creedId !== state.creed.id);
  const avgCertainty =
    state.colonists.length > 0
      ? round2(
          state.colonists.reduce((acc, c) => acc + c.certaintyPct, 0) / state.colonists.length
        )
      : 0;

  const relicBonuses = getEnshrinedRelicBonuses(state);
  const memeLabels = state.creed.memes.map((m) => IDEOLOGY_MEME_CATALOG[m].label);
  const guide = state.moralGuideId
    ? state.colonists.find((c) => c.id === state.moralGuideId) ?? null
    : null;
  const conversionCd = getMoralConversionCooldownRemainingDays(state);

  const preceptLines = PRECEPT_IDS.map((pid) => {
    const spec = PRECEPT_CATALOG[pid];
    const stance = state.creed.precepts[pid];
    const stanceLabel = spec.stanceLabels[stance] ?? sanitizePlainEnglishLabel(stance, 'Standard');
    return `${spec.label}: ${stanceLabel}`;
  });

  const colonistLines = state.colonists.map((c) => {
    const roleTag = c.id === state.moralGuideId ? ' (Moral Guide)' : '';
    const faithTag = c.creedId === state.creed.id ? state.creed.name : `Dissenter (${c.creedName})`;
    const ritualTag =
      c.ritualMoodRemainingDays > 0 && c.ritualMoodDelta !== 0
        ? `, ritual ${c.ritualMoodDelta > 0 ? '+' : ''}${c.ritualMoodDelta} mood (${c.ritualMoodRemainingDays}d)`
        : '';
    return `${c.name}${roleTag}: ${faithTag}, ${c.certaintyPct}% certainty${ritualTag}.`;
  });

  const relicLines = SACRED_RELIC_IDS.map((rid) => {
    const spec = SACRED_RELIC_CATALOG[rid];
    const prog = state.relics[rid];
    return `${spec.label}: ${RELIC_STATUS_LABELS[prog.status]} (${prog.cluesFound}/${spec.cluesRequired} clues).`;
  });

  const alerts: string[] = [];
  if (dissenters.length > 0) {
    alerts.push(
      `${dissenters.length} dissenting settler${dissenters.length === 1 ? '' : 's'} follow an outside creed; schedule a Moral Guide conversion sermon.`
    );
  }
  if (!state.altar.hasAltar && !state.altar.hasIdeogram) {
    alerts.push('No Altar or Ideogram consecrated; ritual quality will remain severely limited.');
  }
  const daysSinceRaid =
    state.history.lastOffensiveRaidDay > 0
      ? round2(state.day - state.history.lastOffensiveRaidDay)
      : round2(state.day);
  if (state.creed.precepts.raiding_stance === 'required' && daysSinceRaid > RAIDER_PEACEFUL_RESTLESS_DAYS) {
    alerts.push(
      `Raider creed believers are restless (${RAIDER_PEACEFUL_MOOD_PENALTY} mood) after ${daysSinceRaid} peaceful days.`
    );
  }
  if (
    state.creed.precepts.tree_cutting === 'prohibited' &&
    state.history.recentTreesCut >= TREE_CONNECTION_MASS_CUT_THRESHOLD
  ) {
    alerts.push(
      `Mass tree cutting (${state.history.recentTreesCut} trees) is angering Tree Connection believers (${TREE_CONNECTION_MASS_CUT_PENALTY} mood).`
    );
  }
  for (const rid of SACRED_RELIC_IDS) {
    if (state.relics[rid].status === 'location_revealed') {
      alerts.push(`${SACRED_RELIC_CATALOG[rid].label} vault coordinates revealed and ready for recovery.`);
    }
  }

  const readyRituals = RITUAL_IDS.filter((r) => getRitualCooldownRemainingDays(state, r) <= 0).length;

  const headline = `Colony Ideoligion (Day ${state.day}): ${state.creed.name} — ${memeLabels.length} Memes, ${adherents.length}/${state.colonists.length} Adherents, ${relicBonuses.enshrinedCount}/3 Relics.`;
  const creedSummary = `${state.creed.name} (${memeLabels.join(', ') || 'Pragmatic'}), ${state.creed.developmentPoints} Development Points, ${state.creed.reformsCompleted} reforms.`;
  const conversionSummary = guide
    ? `Moral Guide ${guide.name} (${conversionCd > 0 ? `${conversionCd}d cooldown` : 'ready'}); ${adherents.length} adherents, ${dissenters.length} dissenters, ${avgCertainty}% average certainty.`
    : `No Moral Guide assigned; ${adherents.length} adherents, ${dissenters.length} dissenters, ${avgCertainty}% average certainty.`;
  const altarRitualSummary = `${state.altar.hasAltar ? 'Altar' : state.altar.hasIdeogram ? 'Ideogram' : 'No Sanctuary'} in ${ROOM_IMPRESSIVENESS_LABELS[state.altar.roomTier]} hall (+${relicBonuses.ritualQualityBonusPct}% relic quality); ${readyRituals}/5 rituals ready (${state.totalRitualsHeld} held).`;
  const relicHuntSummary = `${relicBonuses.enshrinedCount}/3 Sacred Relics enshrined, ${state.totalCluesDiscovered} clues uncovered, ${state.pilgrimageGoodwill} Pilgrimage Goodwill.`;

  const recentChronicle = state.chronicle
    .slice(-MAX_IDEOLOGY_CHRONICLE_ENTRIES)
    .map((e) => `Day ${e.day}: ${e.text}`);

  return {
    day: state.day,
    headline,
    creedSummary,
    conversionSummary,
    altarRitualSummary,
    relicHuntSummary,
    adherentCount: adherents.length,
    dissenterCount: dissenters.length,
    averageCertaintyPct: avgCertainty,
    enshrinedRelicCount: relicBonuses.enshrinedCount,
    pilgrimageGoodwill: state.pilgrimageGoodwill,
    developmentPoints: state.creed.developmentPoints,
    memeLabels,
    preceptLines,
    colonistLines,
    relicLines,
    alerts,
    recentChronicle,
  };
}

// ── 10. COMPACT LOSSLESS SERIALIZATION (< 2.5 KB UTF-8, 32-CHAR IDS) ─────────

type CompactCreedPaletteEntry = [id: string, name: string];

type CompactColonistTuple = [
  id: string, // Up to 32 chars (NEVER truncated below 32!)
  name: string,
  creedPaletteIdx: number,
  certaintyPct: number,
  ritualMoodDelta: number,
  ritualMoodRemDays: number,
  lastConvertedDay: number,
];

type CompactRelicTuple = [
  statusIdx: number,
  cluesFound: number,
  clueHashes: number[],
  discoveredDay: number,
  recoveredDay: number,
  enshrinedDay: number,
];

type CompactChronicleTuple = [day: number, catIdx: number, text: string];

export interface CompactIdeologyPreceptsSave {
  v: number;
  s: number;
  d: number;
  cr: [
    id: string,
    name: string,
    memeIdxs: number[],
    preceptStanceIdxs: number[],
    devPoints: number,
    reforms: number,
  ];
  mg: [guideId: string, lastConversionDay: number];
  al: [hasAltar: number, hasIdeogram: number, roomTierIdx: number, slots: number];
  fs: [meals: number, wood: number, silver: number, teaBrew: number];
  rc: number[]; // 5 ritual lastPerformedDay values
  rl: CompactRelicTuple[]; // 3 sacred relics
  pg: number; // pilgrimageGoodwill
  hi: [
    lastRaidDay: number,
    recentTreesCut: number,
    lastTreeCutDay: number,
    lastCharityDay: number,
    lastCharityRefusedDay: number,
    lastExecDay: number,
    lastExecGuilty: number,
    lastTeaDay: number,
    anomalyPostureIdx: number,
    captiveLabor: number,
  ];
  st: [
    convAttempts: number,
    conversions: number,
    resistances: number,
    ritualsHeld: number,
    unforgettable: number,
    inspiredRecruits: number,
    cluesDiscovered: number,
    relicsRecovered: number,
  ];
  cp: CompactCreedPaletteEntry[];
  co: CompactColonistTuple[];
  ch: CompactChronicleTuple[];
}

function buildCompactSaveObject(
  state: Readonly<RimworldIdeologyPreceptsState>
): CompactIdeologyPreceptsSave {
  const creedPalette: CompactCreedPaletteEntry[] = [[state.creed.id.slice(0, MAX_CREED_ID_LEN), state.creed.name.slice(0, 36)]];
  const paletteIndexById = new Map<string, number>([[state.creed.id, 0]]);

  const getCreedPaletteIdx = (cid: string, cname: string): number => {
    const cleanCid = sanitizeId(cid, state.creed.id, MAX_CREED_ID_LEN);
    const existing = paletteIndexById.get(cleanCid);
    if (existing !== undefined) return existing;
    const idx = creedPalette.length;
    creedPalette.push([cleanCid, sanitizePlainEnglishLabel(cname, 'Outsider Creed', 32)]);
    paletteIndexById.set(cleanCid, idx);
    return idx;
  };

  const co: CompactColonistTuple[] = state.colonists
    .slice(0, MAX_TRACKED_COLONISTS)
    .map((c) => [
      sanitizeId(c.id, 'col', MAX_COLONIST_ID_LEN),
      c.name.slice(0, 24),
      getCreedPaletteIdx(c.creedId, c.creedName),
      round2(clamp(c.certaintyPct, CERTAINTY_MIN, CERTAINTY_MAX)),
      round2(c.ritualMoodDelta),
      round2(Math.max(0, c.ritualMoodRemainingDays)),
      round2(Math.max(0, c.lastConvertedDay)),
    ]);

  const memeIdxs = state.creed.memes.slice(0, MAX_ACTIVE_MEMES).map((m) => IDEOLOGY_MEME_CATALOG[m].index);
  const preceptStanceIdxs = PRECEPT_IDS.map((pid) => {
    const spec = PRECEPT_CATALOG[pid];
    const idx = (spec.stances as readonly string[]).indexOf(state.creed.precepts[pid]);
    return idx >= 0 ? idx : 0;
  });

  const rl: CompactRelicTuple[] = SACRED_RELIC_IDS.map((rid) => {
    const p = state.relics[rid];
    return [
      Math.max(0, RELIC_STATUSES.indexOf(p.status)),
      clamp(Math.floor(p.cluesFound), 0, RELIC_CLUES_REQUIRED),
      p.clueSourceHashes.slice(0, RELIC_CLUES_REQUIRED).map((h) => h >>> 0),
      round2(Math.max(0, p.discoveredDay)),
      round2(Math.max(0, p.recoveredDay)),
      round2(Math.max(0, p.enshrinedDay)),
    ];
  });

  const ch: CompactChronicleTuple[] = state.chronicle
    .slice(-MAX_IDEOLOGY_CHRONICLE_ENTRIES)
    .map((e) => [
      round2(Math.max(1, e.day)),
      Math.max(0, IDEOLOGY_CHRONICLE_CATEGORIES.indexOf(e.category)),
      e.text.slice(0, MAX_CHRONICLE_TEXT_LEN),
    ]);

  return {
    v: IDEOLOGY_SAVE_VERSION,
    s: state.seed >>> 0,
    d: round2(Math.max(1, state.day)),
    cr: [
      state.creed.id.slice(0, MAX_CREED_ID_LEN),
      state.creed.name.slice(0, 36),
      memeIdxs,
      preceptStanceIdxs,
      Math.max(0, Math.floor(state.creed.developmentPoints)),
      Math.max(0, Math.floor(state.creed.reformsCompleted)),
    ],
    mg: [
      state.moralGuideId ? sanitizeId(state.moralGuideId, '', MAX_COLONIST_ID_LEN) : '',
      round2(Math.max(0, state.lastMoralConversionDay)),
    ],
    al: [
      state.altar.hasAltar ? 1 : 0,
      state.altar.hasIdeogram ? 1 : 0,
      Math.max(0, ROOM_IMPRESSIVENESS_TIERS.indexOf(state.altar.roomTier)),
      clamp(Math.floor(state.altar.reliquarySlots), 1, 3),
    ],
    fs: [
      Math.max(0, Math.floor(state.festivalStockpile.meals)),
      Math.max(0, Math.floor(state.festivalStockpile.wood)),
      Math.max(0, Math.floor(state.festivalStockpile.silver)),
      Math.max(0, Math.floor(state.festivalStockpile.teaBrew)),
    ],
    rc: RITUAL_IDS.map((r) => round2(Math.max(0, state.ritualLastPerformedDay[r] ?? 0))),
    rl,
    pg: round2(clamp(state.pilgrimageGoodwill, 0, 100)),
    hi: [
      round2(Math.max(0, state.history.lastOffensiveRaidDay)),
      Math.max(0, Math.floor(state.history.recentTreesCut)),
      round2(Math.max(0, state.history.lastTreeCutDay)),
      round2(Math.max(0, state.history.lastCharityDay)),
      round2(Math.max(0, state.history.lastCharityRefusedDay)),
      round2(Math.max(0, state.history.lastExecutionDay)),
      state.history.lastExecutionWasGuilty ? 1 : 0,
      round2(Math.max(0, state.history.lastTeaBrewDay)),
      Math.max(0, ANOMALY_POSTURES.indexOf(state.history.anomalyPosture)),
      state.history.colonyHasCaptiveLabor ? 1 : 0,
    ],
    st: [
      Math.max(0, Math.floor(state.totalConversionAttempts)),
      Math.max(0, Math.floor(state.totalConversions)),
      Math.max(0, Math.floor(state.totalConversionResistances)),
      Math.max(0, Math.floor(state.totalRitualsHeld)),
      Math.max(0, Math.floor(state.totalUnforgettableRituals)),
      Math.max(0, Math.floor(state.totalInspiredRecruits)),
      Math.max(0, Math.floor(state.totalCluesDiscovered)),
      Math.max(0, Math.floor(state.totalRelicsRecovered)),
    ],
    cp: creedPalette,
    co,
    ch,
  };
}

function enforceSaveBudget(compact: CompactIdeologyPreceptsSave): string {
  let encoded = JSON.stringify(compact);
  if (utf8ByteLength(encoded) <= IDEOLOGY_SAVE_MAX_BYTES) {
    return encoded;
  }

  // Deterministically trim oldest chronicle entries first while strictly preserving 32-char IDs
  const trimmed: CompactIdeologyPreceptsSave = {
    ...compact,
    co: compact.co.map((row) => [...row] as CompactColonistTuple),
    cp: compact.cp.map((entry) => [...entry] as CompactCreedPaletteEntry),
    ch: compact.ch.map((entry) => [...entry] as CompactChronicleTuple),
  };

  while (trimmed.ch.length > 0 && utf8ByteLength(encoded) > IDEOLOGY_SAVE_MAX_BYTES) {
    trimmed.ch.shift();
    encoded = JSON.stringify(trimmed);
  }

  if (utf8ByteLength(encoded) > IDEOLOGY_SAVE_MAX_BYTES) {
    for (const row of trimmed.co) {
      row[1] = row[1].slice(0, 12); // Only shorten display name; NEVER truncate 32-char ID row[0]!
    }
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

export function serializeIdeologyPreceptsForSave(
  state: Readonly<RimworldIdeologyPreceptsState>
): string {
  return enforceSaveBudget(buildCompactSaveObject(state));
}

export function getIdeologyPreceptsSaveBytes(
  state: Readonly<RimworldIdeologyPreceptsState>
): number {
  return utf8ByteLength(serializeIdeologyPreceptsForSave(state));
}

/**
 * Lossless deserializer accepting BOTH a compact JSON string AND a pre-parsed compact object.
 * Preserves colonist IDs up to 32 characters and falls back cleanly on malformed inputs.
 */
export function deserializeIdeologyPreceptsFromSave(
  raw: string | unknown
): RimworldIdeologyPreceptsState {
  try {
    const parsed: Partial<CompactIdeologyPreceptsSave> | null =
      typeof raw === 'string'
        ? (JSON.parse(raw) as Partial<CompactIdeologyPreceptsSave>)
        : raw && typeof raw === 'object'
          ? (raw as Partial<CompactIdeologyPreceptsSave>)
          : null;

    if (!parsed || typeof parsed !== 'object') {
      return createIdeologyPreceptsState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_IDEOLOGY_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
        ? round2(parsed.d)
        : 1;

    const creedRow = Array.isArray(parsed.cr) ? parsed.cr : null;
    const creedId = sanitizeId(
      String(creedRow?.[0] ?? 'creed_frontier_charter'),
      'creed_frontier_charter',
      MAX_CREED_ID_LEN
    );
    const creedName = sanitizePlainEnglishLabel(
      String(creedRow?.[1] ?? 'Frontier Charter'),
      'Frontier Charter',
      36
    );

    const rawMemes: IdeologyMemeId[] = [];
    if (Array.isArray(creedRow?.[2])) {
      for (const idx of creedRow[2].slice(0, MAX_ACTIVE_MEMES)) {
        const memeId = IDEOLOGY_MEME_IDS[Number(idx)];
        if (memeId) rawMemes.push(memeId);
      }
    }
    const memeValidation = validateMemeSelection(rawMemes);
    const activeMemes: IdeologyMemeId[] = memeValidation.valid ? memeValidation.memes : ['collectivist'];

    const precepts = derivePreceptsFromMemes(activeMemes);
    if (Array.isArray(creedRow?.[3])) {
      for (let i = 0; i < PRECEPT_IDS.length; i += 1) {
        const pid = PRECEPT_IDS[i];
        const spec = PRECEPT_CATALOG[pid];
        const stance = spec.stances[Number(creedRow[3][i])];
        if (stance) {
          (precepts as unknown as Record<PreceptId, string>)[pid] = stance;
        }
      }
    }

    const state = createIdeologyPreceptsState({
      seed,
      day,
      creedId,
      creedName,
      memes: activeMemes,
    });
    state.creed.precepts = precepts;
    state.creed.developmentPoints = Math.max(0, Math.floor(Number(creedRow?.[4]) || 0));
    state.creed.reformsCompleted = Math.max(0, Math.floor(Number(creedRow?.[5]) || 0));

    if (Array.isArray(parsed.al) && parsed.al.length >= 4) {
      state.altar.hasAltar = Boolean(parsed.al[0]);
      state.altar.hasIdeogram = Boolean(parsed.al[1]);
      state.altar.roomTier = ROOM_IMPRESSIVENESS_TIERS[Number(parsed.al[2])] ?? 'mediocre';
      state.altar.reliquarySlots = clamp(Math.floor(Number(parsed.al[3]) || 3), 1, 3);
    }

    if (Array.isArray(parsed.fs) && parsed.fs.length >= 4) {
      state.festivalStockpile.meals = Math.max(0, Math.floor(Number(parsed.fs[0]) || 0));
      state.festivalStockpile.wood = Math.max(0, Math.floor(Number(parsed.fs[1]) || 0));
      state.festivalStockpile.silver = Math.max(0, Math.floor(Number(parsed.fs[2]) || 0));
      state.festivalStockpile.teaBrew = Math.max(0, Math.floor(Number(parsed.fs[3]) || 0));
    }

    if (Array.isArray(parsed.rc)) {
      for (let i = 0; i < RITUAL_IDS.length; i += 1) {
        state.ritualLastPerformedDay[RITUAL_IDS[i]] = Math.max(0, round2(Number(parsed.rc[i]) || 0));
      }
    }

    if (Array.isArray(parsed.rl)) {
      for (let i = 0; i < SACRED_RELIC_IDS.length; i += 1) {
        const row = parsed.rl[i];
        if (!Array.isArray(row) || row.length < 6) continue;
        const rid = SACRED_RELIC_IDS[i];
        const status = RELIC_STATUSES[Number(row[0])] ?? 'rumored';
        const cluesFound = clamp(Math.floor(Number(row[1]) || 0), 0, RELIC_CLUES_REQUIRED);
        const hashes = Array.isArray(row[2])
          ? row[2]
              .slice(0, RELIC_CLUES_REQUIRED)
              .map((h) => (Number(h) || 0) >>> 0)
          : [];
        state.relics[rid] = {
          id: rid,
          status,
          cluesFound,
          clueSourceHashes: hashes,
          discoveredDay: Math.max(0, round2(Number(row[3]) || 0)),
          recoveredDay: Math.max(0, round2(Number(row[4]) || 0)),
          enshrinedDay: Math.max(0, round2(Number(row[5]) || 0)),
        };
      }
    }

    if (typeof parsed.pg === 'number' && Number.isFinite(parsed.pg)) {
      state.pilgrimageGoodwill = round2(clamp(parsed.pg, 0, 100));
    }

    if (Array.isArray(parsed.hi) && parsed.hi.length >= 10) {
      state.history.lastOffensiveRaidDay = Math.max(0, round2(Number(parsed.hi[0]) || 0));
      state.history.recentTreesCut = Math.max(0, Math.floor(Number(parsed.hi[1]) || 0));
      state.history.lastTreeCutDay = Math.max(0, round2(Number(parsed.hi[2]) || 0));
      state.history.lastCharityDay = Math.max(0, round2(Number(parsed.hi[3]) || 0));
      state.history.lastCharityRefusedDay = Math.max(0, round2(Number(parsed.hi[4]) || 0));
      state.history.lastExecutionDay = Math.max(0, round2(Number(parsed.hi[5]) || 0));
      state.history.lastExecutionWasGuilty = Boolean(parsed.hi[6]);
      state.history.lastTeaBrewDay = Math.max(0, round2(Number(parsed.hi[7]) || 0));
      state.history.anomalyPosture = ANOMALY_POSTURES[Number(parsed.hi[8])] ?? 'none';
      state.history.colonyHasCaptiveLabor = Boolean(parsed.hi[9]);
    }

    if (Array.isArray(parsed.st) && parsed.st.length >= 8) {
      state.totalConversionAttempts = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.totalConversions = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.totalConversionResistances = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.totalRitualsHeld = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.totalUnforgettableRituals = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.totalInspiredRecruits = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      state.totalCluesDiscovered = Math.max(0, Math.floor(Number(parsed.st[6]) || 0));
      state.totalRelicsRecovered = Math.max(0, Math.floor(Number(parsed.st[7]) || 0));
    }

    const palette: CompactCreedPaletteEntry[] = [];
    if (Array.isArray(parsed.cp)) {
      for (const entry of parsed.cp) {
        if (!Array.isArray(entry) || entry.length < 2) continue;
        palette.push([
          sanitizeId(String(entry[0] ?? ''), creedId, MAX_CREED_ID_LEN),
          sanitizePlainEnglishLabel(String(entry[1] ?? ''), creedName, 36),
        ]);
      }
    }
    if (palette.length === 0) {
      palette.push([creedId, creedName]);
    }

    if (Array.isArray(parsed.co)) {
      const seen = new Set<string>();
      for (const row of parsed.co.slice(0, MAX_TRACKED_COLONISTS)) {
        if (!Array.isArray(row) || row.length < 7) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', MAX_COLONIST_ID_LEN);
        if (!id || seen.has(id)) continue;
        seen.add(id);

        const palEntry = palette[Number(row[2])] ?? palette[0];
        const colCreedId = palEntry[0];
        const colCreedName = colCreedId === creedId ? creedName : palEntry[1];
        const ritualMoodRem = Math.max(0, round2(Number(row[5]) || 0));
        const ritualMood = ritualMoodRem > 0 ? round2(Number(row[4]) || 0) : 0;

        state.colonists.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Settler', 24),
          creedId: colCreedId,
          creedName: colCreedName,
          certaintyPct: round2(clamp(Number(row[3]) || 0, CERTAINTY_MIN, CERTAINTY_MAX)),
          ritualMoodDelta: ritualMood,
          ritualMoodRemainingDays: ritualMoodRem,
          lastConvertedDay: Math.max(0, round2(Number(row[6]) || 0)),
        });
      }
    }

    if (Array.isArray(parsed.mg) && parsed.mg.length >= 2) {
      const candidateGuide = sanitizeId(String(parsed.mg[0] ?? ''), '', MAX_COLONIST_ID_LEN);
      if (candidateGuide && state.colonists.some((c) => c.id === candidateGuide && c.creedId === creedId)) {
        state.moralGuideId = candidateGuide;
      }
      state.lastMoralConversionDay = Math.max(0, round2(Number(parsed.mg[1]) || 0));
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_IDEOLOGY_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const category = IDEOLOGY_CHRONICLE_CATEGORIES[Number(row[1])] ?? 'creed';
        state.chronicle.push({
          day: Math.max(1, round2(Number(row[0]) || 1)),
          category,
          text: sanitizePlainEnglishLabel(
            String(row[2] ?? ''),
            'Colony ideoligion update.',
            MAX_CHRONICLE_TEXT_LEN
          ),
        });
      }
    }

    return state;
  } catch {
    return createIdeologyPreceptsState();
  }
}
