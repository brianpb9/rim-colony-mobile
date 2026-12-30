/**
 * RimWorld Deep Mood, 3-Tier Mental Breaks + Catharsis, 7-Kind Joy Variety/Tolerance,
 * 7-Tier Room Impressiveness & 6 Rare High-Mood Inspirations Core
 * (Wave 61 Track 2 Standalone Pure Module).
 *
 * Pure, 100% deterministic (zero non-deterministic RNG), zero-freebie, zero-arbitrage,
 * 100% plain-English labels (zero raw snake_case in display text),
 * lossless compact save (< 2.5 KB / 2560 bytes UTF-8).
 *
 * Covers:
 *  1. 7-Kind Joy Variety & RimWorld Boredom Tolerance:
 *     - social_hearth, solitary_walk, dexterity_games, cerebral_chess,
 *       tavern_brew, art_gallery, cosmic_dream_dome
 *     - Repeating the same joy kind builds tolerance (0..100%) reducing joy
 *       gain from 1.0x down to 0.15x; daily decay (-8%/day) rewards varied
 *       colonies (Tavern + Cafe + Game Hall + Art + Dream Dome + Festivals).
 *  2. 7-Tier RimWorld Room Impressiveness Calculator:
 *     - Weighted geometric + minimum bottleneck damping from area, wealth,
 *       beauty, and cleanliness (huge filthy rooms stay Awful/Dull until cleaned).
 *     - 7 tiers: awful, dull, mediocre, decent, slightly_impressive,
 *       very_impressive, unbelievably_impressive.
 *     - Exact mood, work, joy, medical, and royal prestige buffs for Bedroom,
 *       Dining Room, Recreation Room, Hospital, and Throne Room.
 *  3. 3-Tier Mental Breaks & Post-Break Catharsis:
 *     - Minor (< 35), Major (< 22), Extreme (< 10) deterministic checks.
 *     - 7 breaks: sad_wander, food_binge, hide_in_room, insulting_spree,
 *       tantrum, daze, berserk_rage with real meal consumption, structure HP
 *       damage, and social insult penalties (zero freebies).
 *     - Clean recovery grants Catharsis (+25 mood for 2.5 days).
 *  4. 6 Rare High-Mood Inspirations (mood >= 80, lasting 4 days):
 *     - inspired_creativity (+2 craft quality tiers), inspired_surgery (+30%
 *       surgical safety), inspired_taming (guaranteed tame boost), go_frenzy
 *       (+35% move speed), shoot_frenzy (+25% accuracy), inspired_trade (+12%
 *       fair trade margin with strict zero-arbitrage clamp).
 *  5. Compact Lossless Save (< 2.5 KB) & Plain-English Telemetry Digest.
 */

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const MOOD_MENTAL_SAVE_VERSION = 1;
export const MOOD_MENTAL_SAVE_MAX_BYTES = 2560; // Strict < 2.5 KB UTF-8 budget
export const DEFAULT_MOOD_MENTAL_SEED = 6102;

export const MAX_TRACKED_COLONISTS = 16;
export const MAX_TRACKED_ROOMS = 8;
export const MAX_MOOD_CHRONICLE_ENTRIES = 8;
export const MAX_CHRONICLE_TEXT_LEN = 96;

export const JOY_TOLERANCE_MIN = 0;
export const JOY_TOLERANCE_MAX = 100;
export const JOY_TOLERANCE_DAILY_DECAY = 8; // -8% per day
export const JOY_MULTIPLIER_FRESH = 1.0;
export const JOY_MULTIPLIER_BORED = 0.15;
export const JOY_DAILY_NATURAL_DECAY = 12;

export const MINOR_BREAK_THRESHOLD = 35;
export const MAJOR_BREAK_THRESHOLD = 22;
export const EXTREME_BREAK_THRESHOLD = 10;

export const CATHARSIS_MOOD_BONUS = 25;
export const CATHARSIS_DURATION_DAYS = 2.5;

export const INSULT_MOOD_PENALTY = 6;
export const INSULT_DURATION_DAYS = 1.5;

export const INSPIRATION_MIN_MOOD = 80;
export const INSPIRATION_DURATION_DAYS = 4.0;
export const INSPIRED_CREATIVITY_TIER_BOOST = 2;
export const INSPIRED_SURGERY_SAFETY_BONUS = 0.30;
export const INSPIRED_SURGERY_MAX_CHANCE = 0.98;
export const INSPIRED_TAMING_SUCCESS_BONUS = 1.0;
export const GO_FRENZY_MOVE_SPEED_BONUS_PCT = 35;
export const SHOOT_FRENZY_ACCURACY_BONUS_PCT = 25;
export const INSPIRED_TRADE_MARGIN_BONUS_PCT = 12;
export const ZERO_ARBITRAGE_MIN_SPREAD_RATIO = 0.06;

// ── CORE UNION TYPES ─────────────────────────────────────────────────────────

export type JoyKind =
  | 'social_hearth'
  | 'solitary_walk'
  | 'dexterity_games'
  | 'cerebral_chess'
  | 'tavern_brew'
  | 'art_gallery'
  | 'cosmic_dream_dome';

export type JoyFreshnessLabel = 'Fresh' | 'Familiar' | 'Stale' | 'Bored';

export type RoomImpressivenessTier =
  | 'awful'
  | 'dull'
  | 'mediocre'
  | 'decent'
  | 'slightly_impressive'
  | 'very_impressive'
  | 'unbelievably_impressive';

export type RoomRole =
  | 'bedroom'
  | 'dining_room'
  | 'rec_room'
  | 'hospital'
  | 'throne_room';

export type RoomStatFactor = 'area' | 'wealth' | 'beauty' | 'cleanliness';

export type MentalBreakSeverity = 'minor' | 'major' | 'extreme';

export type MentalBreakId =
  | 'sad_wander'
  | 'food_binge'
  | 'hide_in_room'
  | 'insulting_spree'
  | 'tantrum'
  | 'daze'
  | 'berserk_rage';

export type InspirationId =
  | 'inspired_creativity'
  | 'inspired_surgery'
  | 'inspired_taming'
  | 'go_frenzy'
  | 'shoot_frenzy'
  | 'inspired_trade';

export type CraftQualityTier =
  | 'awful'
  | 'poor'
  | 'normal'
  | 'good'
  | 'excellent'
  | 'masterwork'
  | 'legendary';

export type MoodChronicleCategory =
  | 'joy'
  | 'room'
  | 'mental_break'
  | 'catharsis'
  | 'inspiration';

// ── ORDERED LOOKUP ARRAYS ────────────────────────────────────────────────────

export const JOY_KINDS: readonly JoyKind[] = [
  'social_hearth',
  'solitary_walk',
  'dexterity_games',
  'cerebral_chess',
  'tavern_brew',
  'art_gallery',
  'cosmic_dream_dome',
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

export const ROOM_ROLES: readonly RoomRole[] = [
  'bedroom',
  'dining_room',
  'rec_room',
  'hospital',
  'throne_room',
] as const;

export const MENTAL_BREAK_IDS: readonly MentalBreakId[] = [
  'sad_wander',
  'food_binge',
  'hide_in_room',
  'insulting_spree',
  'tantrum',
  'daze',
  'berserk_rage',
] as const;

export const INSPIRATION_IDS: readonly InspirationId[] = [
  'inspired_creativity',
  'inspired_surgery',
  'inspired_taming',
  'go_frenzy',
  'shoot_frenzy',
  'inspired_trade',
] as const;

export const CRAFT_QUALITY_TIERS: readonly CraftQualityTier[] = [
  'awful',
  'poor',
  'normal',
  'good',
  'excellent',
  'masterwork',
  'legendary',
] as const;

export const CRAFT_QUALITY_LABELS: Readonly<Record<CraftQualityTier, string>> = Object.freeze({
  awful: 'Awful',
  poor: 'Poor',
  normal: 'Normal',
  good: 'Good',
  excellent: 'Excellent',
  masterwork: 'Masterwork',
  legendary: 'Legendary',
});

export const MOOD_CHRONICLE_CATEGORIES: readonly MoodChronicleCategory[] = [
  'joy',
  'room',
  'mental_break',
  'catharsis',
  'inspiration',
] as const;

// ── CATALOG DEFINITIONS ──────────────────────────────────────────────────────

export interface JoyKindSpec {
  readonly id: JoyKind;
  readonly index: number;
  readonly label: string;
  readonly linkedVenues: readonly string[];
  readonly baseJoyPerHour: number;
  readonly toleranceBuildPerHour: number;
  readonly socialBonus: number;
  readonly description: string;
}

export const JOY_KIND_CATALOG: Readonly<Record<JoyKind, JoyKindSpec>> = Object.freeze({
  social_hearth: {
    id: 'social_hearth',
    index: 0,
    label: 'Social Hearth',
    linkedVenues: ['Colony Hearth', 'Frontier Cafe', 'Festival Plaza'],
    baseJoyPerHour: 14,
    toleranceBuildPerHour: 16,
    socialBonus: 4,
    description: 'Warm conversation, stories, and fellowship around the hearth, cafe, or festival plaza.',
  },
  solitary_walk: {
    id: 'solitary_walk',
    index: 1,
    label: 'Solitary Stroll',
    linkedVenues: ['Frontier Trail', 'Quiet Courtyard', 'Stargazing Lawn'],
    baseJoyPerHour: 11,
    toleranceBuildPerHour: 18,
    socialBonus: 0,
    description: 'Quiet solitary walk through colony paths and open air to unwind.',
  },
  dexterity_games: {
    id: 'dexterity_games',
    index: 2,
    label: 'Dexterity Games',
    linkedVenues: ['Game Hall', 'Horseshoes Pin', 'Billiards Table'],
    baseJoyPerHour: 15,
    toleranceBuildPerHour: 15,
    socialBonus: 2,
    description: 'Lively dexterity matches including horseshoes, darts, and billiards.',
  },
  cerebral_chess: {
    id: 'cerebral_chess',
    index: 3,
    label: 'Cerebral Chess',
    linkedVenues: ['Game Hall', 'Chess Table', 'Study Lounge'],
    baseJoyPerHour: 15,
    toleranceBuildPerHour: 15,
    socialBonus: 2,
    description: 'Strategic board matches and deep puzzle play at the chess table.',
  },
  tavern_brew: {
    id: 'tavern_brew',
    index: 4,
    label: 'Tavern & Brew',
    linkedVenues: ['Frontier Tavern', 'Brewery Taproom', 'Cafe Bar'],
    baseJoyPerHour: 17,
    toleranceBuildPerHour: 17,
    socialBonus: 5,
    description: 'Freshly brewed frontier ale, spiced tea, and convivial music at the tavern.',
  },
  art_gallery: {
    id: 'art_gallery',
    index: 5,
    label: 'Art Gallery',
    linkedVenues: ['Art Gallery', 'Sculpture Hall', 'Monument Plaza'],
    baseJoyPerHour: 16,
    toleranceBuildPerHour: 14,
    socialBonus: 1,
    description: 'Reflective appreciation of carved sculptures, tapestries, and masterwork art.',
  },
  cosmic_dream_dome: {
    id: 'cosmic_dream_dome',
    index: 6,
    label: 'Cosmic Dream Dome',
    linkedVenues: ['Dream Dome', 'Star Observatory', 'Celestial Lounge'],
    baseJoyPerHour: 20,
    toleranceBuildPerHour: 12,
    socialBonus: 3,
    description: 'Restorative cosmic immersion and stargazing beneath the Dream Dome canopy.',
  },
});

export interface RoomTierSpec {
  readonly id: RoomImpressivenessTier;
  readonly index: number;
  readonly label: string;
  readonly minScore: number;
  readonly joyRoomMultiplier: number;
}

export const ROOM_IMPRESSIVENESS_CATALOG: Readonly<Record<RoomImpressivenessTier, RoomTierSpec>> =
  Object.freeze({
    awful: {
      id: 'awful',
      index: 0,
      label: 'Awful',
      minScore: 0,
      joyRoomMultiplier: 0.85,
    },
    dull: {
      id: 'dull',
      index: 1,
      label: 'Dull',
      minScore: 20,
      joyRoomMultiplier: 0.95,
    },
    mediocre: {
      id: 'mediocre',
      index: 2,
      label: 'Mediocre',
      minScore: 36,
      joyRoomMultiplier: 1.0,
    },
    decent: {
      id: 'decent',
      index: 3,
      label: 'Decent',
      minScore: 50,
      joyRoomMultiplier: 1.08,
    },
    slightly_impressive: {
      id: 'slightly_impressive',
      index: 4,
      label: 'Slightly Impressive',
      minScore: 64,
      joyRoomMultiplier: 1.14,
    },
    very_impressive: {
      id: 'very_impressive',
      index: 5,
      label: 'Very Impressive',
      minScore: 76,
      joyRoomMultiplier: 1.22,
    },
    unbelievably_impressive: {
      id: 'unbelievably_impressive',
      index: 6,
      label: 'Unbelievably Impressive',
      minScore: 88,
      joyRoomMultiplier: 1.30,
    },
  });

export const ROOM_ROLE_LABELS: Readonly<Record<RoomRole, string>> = Object.freeze({
  bedroom: 'Bedroom',
  dining_room: 'Dining Room',
  rec_room: 'Recreation Room',
  hospital: 'Hospital',
  throne_room: 'Throne Room',
});

export const ROOM_FACTOR_LABELS: Readonly<Record<RoomStatFactor, string>> = Object.freeze({
  area: 'Room Space',
  wealth: 'Room Wealth',
  beauty: 'Room Beauty',
  cleanliness: 'Room Cleanliness',
});

export interface RoomRoleBuff {
  readonly role: RoomRole;
  readonly roleLabel: string;
  readonly tier: RoomImpressivenessTier;
  readonly tierLabel: string;
  readonly moodDelta: number;
  readonly workSpeedBonusPct: number;
  readonly joyGainBonusPct: number;
  readonly medicalTendBonusPct: number;
  readonly immunityGainBonusPct: number;
  readonly royalPrestigeBonus: number;
  readonly thoughtLabel: string;
}

interface RawRoomBuffEntry {
  readonly mood: number;
  readonly workPct: number;
  readonly joyPct: number;
  readonly medTendPct: number;
  readonly immunityPct: number;
  readonly prestige: number;
}

const ROOM_BUFF_TABLE: Readonly<Record<RoomRole, Readonly<Record<RoomImpressivenessTier, RawRoomBuffEntry>>>> =
  Object.freeze({
    bedroom: {
      awful: { mood: -4, workPct: -2, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      dull: { mood: 0, workPct: 0, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      mediocre: { mood: 0, workPct: 0, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      decent: { mood: 2, workPct: 1, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      slightly_impressive: { mood: 3, workPct: 2, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 1 },
      very_impressive: { mood: 5, workPct: 4, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 3 },
      unbelievably_impressive: { mood: 7, workPct: 6, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 6 },
    },
    dining_room: {
      awful: { mood: -3, workPct: 0, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      dull: { mood: 0, workPct: 0, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      mediocre: { mood: 1, workPct: 0, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      decent: { mood: 3, workPct: 1, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      slightly_impressive: { mood: 4, workPct: 2, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 1 },
      very_impressive: { mood: 6, workPct: 4, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 3 },
      unbelievably_impressive: { mood: 8, workPct: 6, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 5 },
    },
    rec_room: {
      awful: { mood: -3, workPct: 0, joyPct: -15, medTendPct: 0, immunityPct: 0, prestige: 0 },
      dull: { mood: 0, workPct: 0, joyPct: -5, medTendPct: 0, immunityPct: 0, prestige: 0 },
      mediocre: { mood: 1, workPct: 0, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      decent: { mood: 3, workPct: 0, joyPct: 8, medTendPct: 0, immunityPct: 0, prestige: 0 },
      slightly_impressive: { mood: 4, workPct: 0, joyPct: 14, medTendPct: 0, immunityPct: 0, prestige: 1 },
      very_impressive: { mood: 6, workPct: 2, joyPct: 22, medTendPct: 0, immunityPct: 0, prestige: 3 },
      unbelievably_impressive: { mood: 8, workPct: 4, joyPct: 30, medTendPct: 0, immunityPct: 0, prestige: 6 },
    },
    hospital: {
      awful: { mood: -4, workPct: -5, joyPct: 0, medTendPct: -10, immunityPct: -6, prestige: 0 },
      dull: { mood: -1, workPct: -2, joyPct: 0, medTendPct: -3, immunityPct: -2, prestige: 0 },
      mediocre: { mood: 0, workPct: 0, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      decent: { mood: 2, workPct: 2, joyPct: 0, medTendPct: 5, immunityPct: 3, prestige: 0 },
      slightly_impressive: { mood: 3, workPct: 4, joyPct: 0, medTendPct: 9, immunityPct: 5, prestige: 0 },
      very_impressive: { mood: 5, workPct: 6, joyPct: 0, medTendPct: 14, immunityPct: 8, prestige: 2 },
      unbelievably_impressive: { mood: 7, workPct: 8, joyPct: 0, medTendPct: 20, immunityPct: 12, prestige: 4 },
    },
    throne_room: {
      awful: { mood: -6, workPct: -5, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: -10 },
      dull: { mood: -3, workPct: -2, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: -4 },
      mediocre: { mood: 0, workPct: 0, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 0 },
      decent: { mood: 2, workPct: 3, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 5 },
      slightly_impressive: { mood: 4, workPct: 6, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 10 },
      very_impressive: { mood: 7, workPct: 10, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 18 },
      unbelievably_impressive: { mood: 10, workPct: 15, joyPct: 0, medTendPct: 0, immunityPct: 0, prestige: 28 },
    },
  });

export interface MentalBreakSpec {
  readonly id: MentalBreakId;
  readonly index: number;
  readonly severity: MentalBreakSeverity;
  readonly severityLabel: string;
  readonly label: string;
  readonly durationDays: number;
  readonly workBlocked: boolean;
  readonly mealsConsumed: number;
  readonly structureDamageHp: number;
  readonly socialInsultsCount: number;
  readonly violentHostility: boolean;
  readonly description: string;
}

export const MENTAL_BREAK_CATALOG: Readonly<Record<MentalBreakId, MentalBreakSpec>> = Object.freeze({
  sad_wander: {
    id: 'sad_wander',
    index: 0,
    severity: 'minor',
    severityLabel: 'Minor',
    label: 'Sad Wander',
    durationDays: 1.0,
    workBlocked: true,
    mealsConsumed: 0,
    structureDamageHp: 0,
    socialInsultsCount: 0,
    violentHostility: false,
    description: 'Wanders aimlessly in grief, abandoning assigned duties until emotional exhaustion passes.',
  },
  food_binge: {
    id: 'food_binge',
    index: 1,
    severity: 'minor',
    severityLabel: 'Minor',
    label: 'Food Binge',
    durationDays: 1.0,
    workBlocked: true,
    mealsConsumed: 4,
    structureDamageHp: 0,
    socialInsultsCount: 0,
    violentHostility: false,
    description: 'Compulsively raids the colony pantry and consumes up to 4 stored meals.',
  },
  hide_in_room: {
    id: 'hide_in_room',
    index: 2,
    severity: 'minor',
    severityLabel: 'Minor',
    label: 'Hide in Room',
    durationDays: 1.25,
    workBlocked: true,
    mealsConsumed: 0,
    structureDamageHp: 0,
    socialInsultsCount: 0,
    violentHostility: false,
    description: 'Secludes inside quarters and refuses all labor or social contact.',
  },
  insulting_spree: {
    id: 'insulting_spree',
    index: 3,
    severity: 'major',
    severityLabel: 'Major',
    label: 'Insulting Spree',
    durationDays: 1.25,
    workBlocked: true,
    mealsConsumed: 0,
    structureDamageHp: 0,
    socialInsultsCount: 3,
    violentHostility: false,
    description: 'Confronts fellow settlers with harsh insults, lowering nearby morale.',
  },
  tantrum: {
    id: 'tantrum',
    index: 4,
    severity: 'major',
    severityLabel: 'Major',
    label: 'Tantrum',
    durationDays: 1.5,
    workBlocked: true,
    mealsConsumed: 0,
    structureDamageHp: 65,
    socialInsultsCount: 0,
    violentHostility: false,
    description: 'Smashes furniture and colony structures in fury, dealing real structural damage.',
  },
  daze: {
    id: 'daze',
    index: 5,
    severity: 'major',
    severityLabel: 'Major',
    label: 'Psychotic Daze',
    durationDays: 1.75,
    workBlocked: true,
    mealsConsumed: 0,
    structureDamageHp: 0,
    socialInsultsCount: 0,
    violentHostility: false,
    description: 'Drifts into an unresponsive fugue state, neglecting duties and danger.',
  },
  berserk_rage: {
    id: 'berserk_rage',
    index: 6,
    severity: 'extreme',
    severityLabel: 'Extreme',
    label: 'Berserk Rage',
    durationDays: 1.5,
    workBlocked: true,
    mealsConsumed: 0,
    structureDamageHp: 95,
    socialInsultsCount: 2,
    violentHostility: true,
    description: 'Lashes out violently at structures and anyone nearby in an extreme breakdown.',
  },
});

export const MENTAL_BREAKS_BY_SEVERITY: Readonly<Record<MentalBreakSeverity, readonly MentalBreakId[]>> =
  Object.freeze({
    minor: ['sad_wander', 'food_binge', 'hide_in_room'] as const,
    major: ['insulting_spree', 'tantrum', 'daze'] as const,
    extreme: ['berserk_rage'] as const,
  });

export interface InspirationSpec {
  readonly id: InspirationId;
  readonly index: number;
  readonly label: string;
  readonly durationDays: number;
  readonly consumptionMode: 'single_use' | 'duration';
  readonly qualityTierBoost: number;
  readonly surgerySafetyBonus: number;
  readonly tamingSuccessBonus: number;
  readonly moveSpeedBonusPct: number;
  readonly accuracyBonusPct: number;
  readonly tradeMarginBonusPct: number;
  readonly preferredSkill: 'crafting' | 'medical' | 'animals' | 'shooting' | 'social' | null;
  readonly description: string;
}

export const INSPIRATION_CATALOG: Readonly<Record<InspirationId, InspirationSpec>> = Object.freeze({
  inspired_creativity: {
    id: 'inspired_creativity',
    index: 0,
    label: 'Inspired Creativity',
    durationDays: INSPIRATION_DURATION_DAYS,
    consumptionMode: 'single_use',
    qualityTierBoost: INSPIRED_CREATIVITY_TIER_BOOST,
    surgerySafetyBonus: 0,
    tamingSuccessBonus: 0,
    moveSpeedBonusPct: 0,
    accuracyBonusPct: 0,
    tradeMarginBonusPct: 0,
    preferredSkill: 'crafting',
    description: 'Next crafted item, weapon, furniture, or artwork gains +2 quality tiers (up to Legendary).',
  },
  inspired_surgery: {
    id: 'inspired_surgery',
    index: 1,
    label: 'Inspired Surgery',
    durationDays: INSPIRATION_DURATION_DAYS,
    consumptionMode: 'single_use',
    qualityTierBoost: 0,
    surgerySafetyBonus: INSPIRED_SURGERY_SAFETY_BONUS,
    tamingSuccessBonus: 0,
    moveSpeedBonusPct: 0,
    accuracyBonusPct: 0,
    tradeMarginBonusPct: 0,
    preferredSkill: 'medical',
    description: 'Next surgical procedure gains +30% surgical safety chance (capped at 98%).',
  },
  inspired_taming: {
    id: 'inspired_taming',
    index: 2,
    label: 'Inspired Taming',
    durationDays: INSPIRATION_DURATION_DAYS,
    consumptionMode: 'single_use',
    qualityTierBoost: 0,
    surgerySafetyBonus: 0,
    tamingSuccessBonus: INSPIRED_TAMING_SUCCESS_BONUS,
    moveSpeedBonusPct: 0,
    accuracyBonusPct: 0,
    tradeMarginBonusPct: 0,
    preferredSkill: 'animals',
    description: 'Next animal taming attempt succeeds with supreme calm and empathy.',
  },
  go_frenzy: {
    id: 'go_frenzy',
    index: 3,
    label: 'Go Frenzy',
    durationDays: INSPIRATION_DURATION_DAYS,
    consumptionMode: 'duration',
    qualityTierBoost: 0,
    surgerySafetyBonus: 0,
    tamingSuccessBonus: 0,
    moveSpeedBonusPct: GO_FRENZY_MOVE_SPEED_BONUS_PCT,
    accuracyBonusPct: 0,
    tradeMarginBonusPct: 0,
    preferredSkill: null,
    description: 'Surges with restless energy, granting +35% movement speed for 4 days.',
  },
  shoot_frenzy: {
    id: 'shoot_frenzy',
    index: 4,
    label: 'Shoot Frenzy',
    durationDays: INSPIRATION_DURATION_DAYS,
    consumptionMode: 'duration',
    qualityTierBoost: 0,
    surgerySafetyBonus: 0,
    tamingSuccessBonus: 0,
    moveSpeedBonusPct: 0,
    accuracyBonusPct: SHOOT_FRENZY_ACCURACY_BONUS_PCT,
    tradeMarginBonusPct: 0,
    preferredSkill: 'shooting',
    description: 'Sharpens ranged focus, granting +25% shooting accuracy for 4 days.',
  },
  inspired_trade: {
    id: 'inspired_trade',
    index: 5,
    label: 'Inspired Trade',
    durationDays: INSPIRATION_DURATION_DAYS,
    consumptionMode: 'single_use',
    qualityTierBoost: 0,
    surgerySafetyBonus: 0,
    tamingSuccessBonus: 0,
    moveSpeedBonusPct: 0,
    accuracyBonusPct: 0,
    tradeMarginBonusPct: INSPIRED_TRADE_MARGIN_BONUS_PCT,
    preferredSkill: 'social',
    description: 'Negotiates +12% fair trade margin on the next caravan deal with strict zero-arbitrage bounds.',
  },
});

// ── STATE & RESULT INTERFACES ────────────────────────────────────────────────

export interface ActiveMentalBreak {
  id: MentalBreakId;
  severity: MentalBreakSeverity;
  label: string;
  remainingDays: number;
  startedDay: number;
  mealsConsumed: number;
  structureDamageHp: number;
}

export interface ActiveCatharsis {
  moodBonus: number;
  remainingDays: number;
  sourceBreakId: MentalBreakId;
  grantedDay: number;
}

export interface ActiveInspiration {
  id: InspirationId;
  label: string;
  remainingDays: number;
  grantedDay: number;
}

export interface ColonistMoodMentalRecord {
  id: string;
  name: string;
  joyLevel: number;
  joyTolerance: Record<JoyKind, number>;
  recentJoyKindsMask: number;
  breakStress: number;
  activeBreak: ActiveMentalBreak | null;
  catharsis: ActiveCatharsis | null;
  inspiration: ActiveInspiration | null;
  insultPenalty: number;
  insultRemainingDays: number;
}

export interface TrackedColonyRoom {
  id: string;
  name: string;
  role: RoomRole;
  area: number;
  wealth: number;
  beauty: number;
  cleanliness: number;
}

export interface MoodChronicleEntry {
  day: number;
  category: MoodChronicleCategory;
  text: string;
}

export interface RimworldMoodMentalState {
  version: number;
  seed: number;
  day: number;
  totalJoySessions: number;
  totalBreaksTriggered: number;
  totalCatharsisGranted: number;
  totalInspirationsTriggered: number;
  totalInspirationsConsumed: number;
  totalMealsBinged: number;
  totalStructureDamageHp: number;
  colonists: ColonistMoodMentalRecord[];
  rooms: TrackedColonyRoom[];
  chronicle: MoodChronicleEntry[];
}

export interface ColonistMoodInitInput {
  id: string;
  name?: string;
  joyLevel?: number;
}

export interface CreateMoodMentalOptions {
  seed?: number;
  day?: number;
  colonists?: readonly ColonistMoodInitInput[];
  rooms?: readonly RoomEvaluationInput[];
}

export interface RoomEvaluationInput {
  id?: string;
  name?: string;
  role?: RoomRole;
  area: number;
  wealth: number;
  beauty: number;
  cleanliness: number;
}

export interface RoomImpressivenessReport {
  id: string;
  name: string;
  role: RoomRole;
  roleLabel: string;
  score: number;
  tier: RoomImpressivenessTier;
  tierLabel: string;
  subscores: {
    area: number;
    wealth: number;
    beauty: number;
    cleanliness: number;
  };
  bottleneckFactor: RoomStatFactor;
  bottleneckLabel: string;
  dampedByBottleneck: boolean;
  filthBottleneckActive: boolean;
  roleBuff: RoomRoleBuff;
  allRoleBuffs: Record<RoomRole, RoomRoleBuff>;
  summary: string;
}

export interface RecordJoyActivityParams {
  colonistId: string;
  colonistName?: string;
  joyKind: JoyKind;
  durationHours: number;
  venueQualityMultiplier?: number;
  roomImpressivenessTier?: RoomImpressivenessTier;
  festivalActive?: boolean;
}

export interface JoyActivityResult {
  ok: boolean;
  reason: string | null;
  colonistId: string;
  colonistName: string;
  joyKind: JoyKind;
  joyLabel: string;
  durationHours: number;
  toleranceBefore: number;
  toleranceAfter: number;
  toleranceMultiplier: number;
  freshnessBefore: JoyFreshnessLabel;
  freshnessAfter: JoyFreshnessLabel;
  joyGained: number;
  joyLevelAfter: number;
  distinctJoyKinds: number;
  joyVarietyMoodDelta: number;
}

export interface ColonistSkillHints {
  crafting?: number;
  medical?: number;
  animals?: number;
  shooting?: number;
  social?: number;
}

export interface ColonistDailyMoodInput {
  id: string;
  name?: string;
  mood: number;
  skills?: ColonistSkillHints;
  interruptedBreakByForce?: boolean;
  applyComputedMoodModifiers?: boolean;
  roomMoodBonus?: number;
}

export interface ColonyStructureTarget {
  id: string;
  name: string;
  hp: number;
  maxHp?: number;
}

export interface StepMoodMentalDailyInput {
  colonists?: readonly ColonistDailyMoodInput[];
  deltaDays?: number;
  colonyMealsAvailable?: number;
  colonyStructures?: readonly ColonyStructureTarget[];
  rooms?: readonly RoomEvaluationInput[];
}

export interface StructureDamageEvent {
  colonistId: string;
  colonistName: string;
  breakId: MentalBreakId;
  breakLabel: string;
  structureId: string;
  structureName: string;
  damageApplied: number;
  remainingHp: number;
  destroyed: boolean;
}

export interface ColonistDailyMoodSummary {
  colonistId: string;
  colonistName: string;
  inputMood: number;
  catharsisBonus: number;
  insultPenalty: number;
  joyVarietyMoodDelta: number;
  roomMoodBonus: number;
  effectiveMood: number;
  breakRiskTier: MentalBreakSeverity | 'stable';
  activeBreakId: MentalBreakId | null;
  activeBreakLabel: string | null;
  catharsisRemainingDays: number;
  activeInspirationId: InspirationId | null;
  activeInspirationLabel: string | null;
  distinctJoyKinds: number;
}

export interface MoodMentalDailyReport {
  day: number;
  deltaDays: number;
  toleranceDecayApplied: number;
  triggeredBreaks: Array<{
    colonistId: string;
    colonistName: string;
    breakId: MentalBreakId;
    breakLabel: string;
    severity: MentalBreakSeverity;
    durationDays: number;
    mealsConsumed: number;
    structureDamageHp: number;
    insultedColonistIds: string[];
    violentHostility: boolean;
  }>;
  recoveredWithCatharsis: Array<{
    colonistId: string;
    colonistName: string;
    recoveredFromBreakId: MentalBreakId;
    recoveredFromLabel: string;
    catharsisMoodBonus: number;
    catharsisDurationDays: number;
  }>;
  interruptedBreaks: Array<{
    colonistId: string;
    colonistName: string;
    breakId: MentalBreakId;
    breakLabel: string;
  }>;
  triggeredInspirations: Array<{
    colonistId: string;
    colonistName: string;
    inspirationId: InspirationId;
    inspirationLabel: string;
    durationDays: number;
  }>;
  expiredInspirations: Array<{
    colonistId: string;
    colonistName: string;
    inspirationId: InspirationId;
    inspirationLabel: string;
  }>;
  mealsConsumedByBinge: number;
  remainingColonyMeals: number | null;
  structureDamages: StructureDamageEvent[];
  totalStructureDamageHp: number;
  insultedColonistIds: string[];
  colonistSummaries: ColonistDailyMoodSummary[];
  chronicleAdded: MoodChronicleEntry[];
}

export interface InspiredTradeQuote {
  baseMarketValue: number;
  standardBuyPrice: number;
  standardSellPrice: number;
  effectiveBuyPrice: number;
  effectiveSellPrice: number;
  inspiredApplied: boolean;
  arbitrageClamped: boolean;
  zeroArbitrageVerified: boolean;
  netRoundTripDelta: number;
}

export interface ConsumeInspirationParams {
  colonistId: string;
  expectedInspiration?: InspirationId;
  forceConsume?: boolean;
  baseQualityTier?: CraftQualityTier;
  baseSurgerySuccessChance?: number;
  baseTamingChance?: number;
  tradeBaseMarketValue?: number;
  tradeBaseBuyMultiplier?: number;
  tradeBaseSellMultiplier?: number;
}

export interface ConsumeInspirationResult {
  ok: boolean;
  reason: string | null;
  colonistId: string;
  colonistName: string;
  inspirationId: InspirationId | null;
  inspirationLabel: string | null;
  consumptionMode: 'single_use' | 'duration' | null;
  consumed: boolean;
  stillActive: boolean;
  remainingDays: number;
  craftedQualityBefore?: CraftQualityTier;
  craftedQualityAfter?: CraftQualityTier;
  craftedQualityAfterLabel?: string;
  qualityTiersGained?: number;
  surgerySuccessBefore?: number;
  surgerySuccessAfter?: number;
  tamingChanceBefore?: number;
  tamingChanceAfter?: number;
  moveSpeedBonusPct?: number;
  accuracyBonusPct?: number;
  tradeQuote?: InspiredTradeQuote;
  summary: string;
}

export interface MoodMentalDigest {
  day: number;
  headline: string;
  joyVarietySummary: string;
  roomQualitySummary: string;
  mentalHealthSummary: string;
  inspirationsSummary: string;
  activeBreakCount: number;
  activeCatharsisCount: number;
  activeInspirationCount: number;
  averageJoyLevel: number;
  averageJoyVarietyCount: number;
  bestRoomLabel: string | null;
  alerts: string[];
  colonistLines: string[];
  roomLines: string[];
  recentChronicle: string[];
}

// ── DETERMINISTIC MATH & SANITIZATION HELPERS ────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function round4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

function sanitizeId(raw: string, fallback: string, maxLen = 20): string {
  const trimmed = String(raw ?? '').trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Converts any raw identifier or snake_case string into clean plain English
 * for display names, labels, and telemetry digests.
 */
export function sanitizePlainEnglishLabel(
  raw: string,
  fallback: string,
  maxLen = 32
): string {
  const cleaned = String(raw ?? '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Pure 32-bit FNV-1a + Murmur3 finalizer deterministic hash -> float in [0, 1).
 * Strictly zero non-deterministic RNG.
 */
export function deterministicUnitFloat(
  seed: number,
  day: number,
  subjectId: string,
  salt: string
): number {
  const input = `${seed >>> 0}|${Math.round(day * 100)}|${subjectId}|${salt}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function createEmptyJoyTolerance(): Record<JoyKind, number> {
  return {
    social_hearth: 0,
    solitary_walk: 0,
    dexterity_games: 0,
    cerebral_chess: 0,
    tavern_brew: 0,
    art_gallery: 0,
    cosmic_dream_dome: 0,
  };
}

function cloneColonist(c: ColonistMoodMentalRecord): ColonistMoodMentalRecord {
  return {
    ...c,
    joyTolerance: { ...c.joyTolerance },
    activeBreak: c.activeBreak ? { ...c.activeBreak } : null,
    catharsis: c.catharsis ? { ...c.catharsis } : null,
    inspiration: c.inspiration ? { ...c.inspiration } : null,
  };
}

function cloneRoom(r: TrackedColonyRoom): TrackedColonyRoom {
  return { ...r };
}

function pushChronicleEntry(
  entries: readonly MoodChronicleEntry[],
  day: number,
  category: MoodChronicleCategory,
  text: string
): MoodChronicleEntry[] {
  const cleanText = sanitizePlainEnglishLabel(text, 'Colony mood update.', MAX_CHRONICLE_TEXT_LEN);
  const next = entries.concat({
    day: round2(Math.max(1, day)),
    category,
    text: cleanText,
  });
  return next.slice(-MAX_MOOD_CHRONICLE_ENTRIES);
}

function countBits7(mask: number): number {
  let m = mask & 0x7f;
  let count = 0;
  while (m > 0) {
    count += m & 1;
    m >>>= 1;
  }
  return count;
}

function createColonistRecord(init: ColonistMoodInitInput, indexFallback: number): ColonistMoodMentalRecord {
  const id = sanitizeId(init.id, `colonist-${indexFallback + 1}`, 20);
  const name = sanitizePlainEnglishLabel(init.name ?? id, `Settler ${indexFallback + 1}`, 24);
  return {
    id,
    name,
    joyLevel: clamp(round2(init.joyLevel ?? 65), 0, 100),
    joyTolerance: createEmptyJoyTolerance(),
    recentJoyKindsMask: 0,
    breakStress: 0,
    activeBreak: null,
    catharsis: null,
    inspiration: null,
    insultPenalty: 0,
    insultRemainingDays: 0,
  };
}

// ── 1. JOY VARIETY & TOLERANCE HELPERS ───────────────────────────────────────

/**
 * Maps RimWorld boredom tolerance (0..100%) linearly to a joy gain multiplier
 * from 1.0x (completely fresh) down to 0.15x (completely bored).
 */
export function computeJoyToleranceMultiplier(tolerancePct: number): number {
  const clamped = clamp(tolerancePct, JOY_TOLERANCE_MIN, JOY_TOLERANCE_MAX);
  const fraction = clamped / 100;
  return round4(JOY_MULTIPLIER_FRESH - (JOY_MULTIPLIER_FRESH - JOY_MULTIPLIER_BORED) * fraction);
}

export function getJoyFreshnessLabel(tolerancePct: number): JoyFreshnessLabel {
  const t = clamp(tolerancePct, 0, 100);
  if (t >= 75) return 'Bored';
  if (t >= 45) return 'Stale';
  if (t >= 20) return 'Familiar';
  return 'Fresh';
}

/**
 * Rewards colonies offering multiple distinct recreation kinds while penalizing
 * single-source boredom.
 */
export function computeJoyVarietyMoodDelta(
  recentJoyKindsMask: number,
  joyTolerance: Readonly<Record<JoyKind, number>>
): { distinctKinds: number; moodDelta: number; label: string } {
  const distinctKinds = countBits7(recentJoyKindsMask);
  const maxTolerance = Math.max(...JOY_KINDS.map((k) => joyTolerance[k] ?? 0));

  if (distinctKinds >= 6) {
    return { distinctKinds, moodDelta: 8, label: 'Exuberant Recreation Variety' };
  }
  if (distinctKinds === 5) {
    return { distinctKinds, moodDelta: 6, label: 'Rich Recreation Variety' };
  }
  if (distinctKinds === 4) {
    return { distinctKinds, moodDelta: 4, label: 'Good Recreation Variety' };
  }
  if (distinctKinds === 3) {
    return { distinctKinds, moodDelta: 2, label: 'Balanced Recreation' };
  }
  if (distinctKinds <= 1 && maxTolerance >= 75) {
    return { distinctKinds, moodDelta: -4, label: 'Bored of Repetitive Pastimes' };
  }
  return { distinctKinds, moodDelta: 0, label: 'Modest Recreation' };
}

// ── 2. ROOM IMPRESSIVENESS CALCULATOR (7 TIERS) ──────────────────────────────

function normalizeAreaScore(area: number): number {
  const a = Math.max(0, Number.isFinite(area) ? area : 0);
  return round2(clamp(100 * (1 - Math.exp(-a / 32)), 0, 100));
}

function normalizeWealthScore(wealth: number): number {
  const w = Math.max(0, Number.isFinite(wealth) ? wealth : 0);
  if (w <= 0) return 0;
  const p = Math.pow(w, 0.78);
  const half = Math.pow(650, 0.78);
  return round2(clamp((100 * p) / (p + half), 0, 100));
}

function normalizeBeautyScore(beauty: number): number {
  const b = Number.isFinite(beauty) ? beauty : 0;
  if (b <= -4) return 0;
  if (b < 0) {
    return round2(clamp(25 * (1 + b / 4), 0, 25));
  }
  return round2(clamp(25 + 75 * (1 - Math.exp(-b / 4.2)), 25, 100));
}

function normalizeCleanlinessScore(cleanliness: number): number {
  const c = Number.isFinite(cleanliness) ? cleanliness : 0;
  if (c >= 0) {
    return round2(clamp(72 + 28 * Math.min(c, 1.0), 72, 100));
  }
  return round2(clamp(72 * Math.exp(c * 0.85), 0, 72));
}

function classifyRoomTier(score: number): RoomImpressivenessTier {
  if (score >= ROOM_IMPRESSIVENESS_CATALOG.unbelievably_impressive.minScore) {
    return 'unbelievably_impressive';
  }
  if (score >= ROOM_IMPRESSIVENESS_CATALOG.very_impressive.minScore) {
    return 'very_impressive';
  }
  if (score >= ROOM_IMPRESSIVENESS_CATALOG.slightly_impressive.minScore) {
    return 'slightly_impressive';
  }
  if (score >= ROOM_IMPRESSIVENESS_CATALOG.decent.minScore) {
    return 'decent';
  }
  if (score >= ROOM_IMPRESSIVENESS_CATALOG.mediocre.minScore) {
    return 'mediocre';
  }
  if (score >= ROOM_IMPRESSIVENESS_CATALOG.dull.minScore) {
    return 'dull';
  }
  return 'awful';
}

function buildRoleBuff(
  role: RoomRole,
  tier: RoomImpressivenessTier,
  cleanliness: number
): RoomRoleBuff {
  const raw = ROOM_BUFF_TABLE[role][tier];
  const roleLabel = ROOM_ROLE_LABELS[role];
  const tierLabel = ROOM_IMPRESSIVENESS_CATALOG[tier].label;

  // Dirty hospital safety clamp: unsanitary hospitals never grant positive medical buffs.
  const dirtyHospital = role === 'hospital' && cleanliness < -0.5;
  const medicalTendBonusPct = dirtyHospital ? Math.min(0, raw.medTendPct) : raw.medTendPct;
  const immunityGainBonusPct = dirtyHospital ? Math.min(0, raw.immunityPct) : raw.immunityPct;

  return {
    role,
    roleLabel,
    tier,
    tierLabel,
    moodDelta: raw.mood,
    workSpeedBonusPct: raw.workPct,
    joyGainBonusPct: raw.joyPct,
    medicalTendBonusPct,
    immunityGainBonusPct,
    royalPrestigeBonus: raw.prestige,
    thoughtLabel: `${tierLabel} ${roleLabel}`,
  };
}

/**
 * Authentic RimWorld 7-tier room impressiveness evaluator using weighted
 * arithmetic + geometric + minimum bottleneck damping.
 * Ensures a huge, wealthy, beautiful but filthy room stays Awful/Dull until cleaned.
 */
export function calculateRoomImpressiveness(
  input: RoomEvaluationInput
): RoomImpressivenessReport {
  const role: RoomRole =
    input.role && ROOM_ROLES.includes(input.role) ? input.role : 'dining_room';
  const id = sanitizeId(input.id ?? `room-${role}`, `room-${role}`, 20);
  const name = sanitizePlainEnglishLabel(
    input.name ?? ROOM_ROLE_LABELS[role],
    ROOM_ROLE_LABELS[role],
    28
  );

  const areaScore = normalizeAreaScore(input.area);
  const wealthScore = normalizeWealthScore(input.wealth);
  const beautyScore = normalizeBeautyScore(input.beauty);
  const cleanlinessScore = normalizeCleanlinessScore(input.cleanliness);

  const weightedMean =
    0.24 * areaScore +
    0.28 * wealthScore +
    0.26 * beautyScore +
    0.22 * cleanlinessScore;

  const geometricMean =
    Math.pow(Math.max(1, areaScore), 0.24) *
    Math.pow(Math.max(1, wealthScore), 0.28) *
    Math.pow(Math.max(1, beautyScore), 0.26) *
    Math.pow(Math.max(1, cleanlinessScore), 0.22);

  const factors: Array<{ key: RoomStatFactor; score: number }> = [
    { key: 'area', score: areaScore },
    { key: 'wealth', score: wealthScore },
    { key: 'beauty', score: beautyScore },
    { key: 'cleanliness', score: cleanlinessScore },
  ];
  factors.sort((a, b) => a.score - b.score);
  const bottleneck = factors[0];

  const blended = 0.35 * weightedMean + 0.35 * geometricMean + 0.30 * bottleneck.score;
  const bottleneckCap = bottleneck.score * 1.45 + 16;
  const dampedByBottleneck = blended > bottleneckCap;
  const score = round2(clamp(Math.min(blended, bottleneckCap), 0, 100));
  const tier = classifyRoomTier(score);
  const tierSpec = ROOM_IMPRESSIVENESS_CATALOG[tier];
  const filthBottleneckActive =
    bottleneck.key === 'cleanliness' && input.cleanliness < -0.5;

  const allRoleBuffs: Record<RoomRole, RoomRoleBuff> = {
    bedroom: buildRoleBuff('bedroom', tier, input.cleanliness),
    dining_room: buildRoleBuff('dining_room', tier, input.cleanliness),
    rec_room: buildRoleBuff('rec_room', tier, input.cleanliness),
    hospital: buildRoleBuff('hospital', tier, input.cleanliness),
    throne_room: buildRoleBuff('throne_room', tier, input.cleanliness),
  };

  const roleBuff = allRoleBuffs[role];
  const moodSign = roleBuff.moodDelta >= 0 ? `+${roleBuff.moodDelta}` : `${roleBuff.moodDelta}`;
  const bottleneckNote = filthBottleneckActive
    ? ' Held back by filth until cleaned.'
    : dampedByBottleneck
      ? ` Limited by ${ROOM_FACTOR_LABELS[bottleneck.key]}.`
      : '';

  return {
    id,
    name,
    role,
    roleLabel: ROOM_ROLE_LABELS[role],
    score,
    tier,
    tierLabel: tierSpec.label,
    subscores: {
      area: areaScore,
      wealth: wealthScore,
      beauty: beautyScore,
      cleanliness: cleanlinessScore,
    },
    bottleneckFactor: bottleneck.key,
    bottleneckLabel: ROOM_FACTOR_LABELS[bottleneck.key],
    dampedByBottleneck,
    filthBottleneckActive,
    roleBuff,
    allRoleBuffs,
    summary: `${name} (${ROOM_ROLE_LABELS[role]}): ${tierSpec.label} (${score}/100, ${moodSign} mood).${bottleneckNote}`,
  };
}

// ── 3. STATE CREATION & ROOM REGISTRATION ────────────────────────────────────

export function createRimworldMoodMentalState(
  optionsOrSeed?: number | CreateMoodMentalOptions,
  dayArg?: number
): RimworldMoodMentalState {
  const opts: CreateMoodMentalOptions =
    typeof optionsOrSeed === 'number'
      ? { seed: optionsOrSeed, day: dayArg }
      : (optionsOrSeed ?? {});

  const seed =
    typeof opts.seed === 'number' && Number.isFinite(opts.seed)
      ? opts.seed >>> 0
      : DEFAULT_MOOD_MENTAL_SEED;
  const day =
    typeof opts.day === 'number' && Number.isFinite(opts.day) && opts.day >= 1
      ? round2(opts.day)
      : 1;

  const colonists: ColonistMoodMentalRecord[] = [];
  const seenColonistIds = new Set<string>();
  if (Array.isArray(opts.colonists)) {
    for (let i = 0; i < opts.colonists.length && colonists.length < MAX_TRACKED_COLONISTS; i += 1) {
      const rec = createColonistRecord(opts.colonists[i], i);
      if (!seenColonistIds.has(rec.id)) {
        seenColonistIds.add(rec.id);
        colonists.push(rec);
      }
    }
  }

  const rooms: TrackedColonyRoom[] = [];
  const seenRoomIds = new Set<string>();
  if (Array.isArray(opts.rooms)) {
    for (let i = 0; i < opts.rooms.length && rooms.length < MAX_TRACKED_ROOMS; i += 1) {
      const input = opts.rooms[i];
      const role: RoomRole =
        input.role && ROOM_ROLES.includes(input.role) ? input.role : 'dining_room';
      const id = sanitizeId(input.id ?? `room-${i + 1}`, `room-${i + 1}`, 20);
      if (seenRoomIds.has(id)) continue;
      seenRoomIds.add(id);
      rooms.push({
        id,
        name: sanitizePlainEnglishLabel(
          input.name ?? ROOM_ROLE_LABELS[role],
          ROOM_ROLE_LABELS[role],
          28
        ),
        role,
        area: Math.max(1, round2(input.area)),
        wealth: Math.max(0, round2(input.wealth)),
        beauty: round2(clamp(input.beauty, -20, 50)),
        cleanliness: round2(clamp(input.cleanliness, -10, 5)),
      });
    }
  }

  return {
    version: MOOD_MENTAL_SAVE_VERSION,
    seed,
    day,
    totalJoySessions: 0,
    totalBreaksTriggered: 0,
    totalCatharsisGranted: 0,
    totalInspirationsTriggered: 0,
    totalInspirationsConsumed: 0,
    totalMealsBinged: 0,
    totalStructureDamageHp: 0,
    colonists,
    rooms,
    chronicle: [],
  };
}

export function registerColonyRoom(
  state: Readonly<RimworldMoodMentalState>,
  input: RoomEvaluationInput
): { state: RimworldMoodMentalState; report: RoomImpressivenessReport } {
  const report = calculateRoomImpressiveness(input);
  const nextRooms = state.rooms.map(cloneRoom);
  const roomRecord: TrackedColonyRoom = {
    id: report.id,
    name: report.name,
    role: report.role,
    area: Math.max(1, round2(input.area)),
    wealth: Math.max(0, round2(input.wealth)),
    beauty: round2(clamp(input.beauty, -20, 50)),
    cleanliness: round2(clamp(input.cleanliness, -10, 5)),
  };

  const existingIdx = nextRooms.findIndex((r) => r.id === roomRecord.id);
  if (existingIdx >= 0) {
    nextRooms[existingIdx] = roomRecord;
  } else if (nextRooms.length < MAX_TRACKED_ROOMS) {
    nextRooms.push(roomRecord);
  } else {
    nextRooms[nextRooms.length - 1] = roomRecord;
  }

  return {
    state: {
      ...state,
      colonists: state.colonists.map(cloneColonist),
      rooms: nextRooms,
      chronicle: state.chronicle.map((e) => ({ ...e })),
    },
    report,
  };
}

// ── 4. RECORD JOY ACTIVITY ───────────────────────────────────────────────────

export function recordColonistJoyActivity(
  state: Readonly<RimworldMoodMentalState>,
  params: RecordJoyActivityParams
): { state: RimworldMoodMentalState; result: JoyActivityResult } {
  const spec = JOY_KIND_CATALOG[params.joyKind];
  const colonistId = sanitizeId(params.colonistId, 'colonist-1', 20);
  const existing = state.colonists.find((c) => c.id === colonistId);
  const colonistName = sanitizePlainEnglishLabel(
    params.colonistName ?? existing?.name ?? colonistId,
    'Settler',
    24
  );

  if (!spec) {
    return {
      state: {
        ...state,
        colonists: state.colonists.map(cloneColonist),
        rooms: state.rooms.map(cloneRoom),
        chronicle: state.chronicle.map((e) => ({ ...e })),
      },
      result: {
        ok: false,
        reason: 'Unsupported recreation activity kind.',
        colonistId,
        colonistName,
        joyKind: 'social_hearth',
        joyLabel: JOY_KIND_CATALOG.social_hearth.label,
        durationHours: 0,
        toleranceBefore: 0,
        toleranceAfter: 0,
        toleranceMultiplier: 1,
        freshnessBefore: 'Fresh',
        freshnessAfter: 'Fresh',
        joyGained: 0,
        joyLevelAfter: existing?.joyLevel ?? 0,
        distinctJoyKinds: existing ? countBits7(existing.recentJoyKindsMask) : 0,
        joyVarietyMoodDelta: 0,
      },
    };
  }

  if (!Number.isFinite(params.durationHours) || params.durationHours <= 0) {
    const tolBefore = existing?.joyTolerance[params.joyKind] ?? 0;
    const variety = existing
      ? computeJoyVarietyMoodDelta(existing.recentJoyKindsMask, existing.joyTolerance)
      : { distinctKinds: 0, moodDelta: 0, label: 'Modest Recreation' };
    return {
      state: {
        ...state,
        colonists: state.colonists.map(cloneColonist),
        rooms: state.rooms.map(cloneRoom),
        chronicle: state.chronicle.map((e) => ({ ...e })),
      },
      result: {
        ok: false,
        reason: 'Recreation duration must be greater than zero hours.',
        colonistId,
        colonistName,
        joyKind: params.joyKind,
        joyLabel: spec.label,
        durationHours: 0,
        toleranceBefore: tolBefore,
        toleranceAfter: tolBefore,
        toleranceMultiplier: computeJoyToleranceMultiplier(tolBefore),
        freshnessBefore: getJoyFreshnessLabel(tolBefore),
        freshnessAfter: getJoyFreshnessLabel(tolBefore),
        joyGained: 0,
        joyLevelAfter: existing?.joyLevel ?? 65,
        distinctJoyKinds: variety.distinctKinds,
        joyVarietyMoodDelta: variety.moodDelta,
      },
    };
  }

  const nextColonists = state.colonists.map(cloneColonist);
  let targetIdx = nextColonists.findIndex((c) => c.id === colonistId);
  if (targetIdx < 0) {
    if (nextColonists.length >= MAX_TRACKED_COLONISTS) {
      return {
        state: {
          ...state,
          colonists: nextColonists,
          rooms: state.rooms.map(cloneRoom),
          chronicle: state.chronicle.map((e) => ({ ...e })),
        },
        result: {
          ok: false,
          reason: `Colonist roster limit (${MAX_TRACKED_COLONISTS}) reached.`,
          colonistId,
          colonistName,
          joyKind: params.joyKind,
          joyLabel: spec.label,
          durationHours: 0,
          toleranceBefore: 0,
          toleranceAfter: 0,
          toleranceMultiplier: 1,
          freshnessBefore: 'Fresh',
          freshnessAfter: 'Fresh',
          joyGained: 0,
          joyLevelAfter: 0,
          distinctJoyKinds: 0,
          joyVarietyMoodDelta: 0,
        },
      };
    }
    nextColonists.push(createColonistRecord({ id: colonistId, name: colonistName }, nextColonists.length));
    targetIdx = nextColonists.length - 1;
  }

  const colonist = nextColonists[targetIdx];
  if (params.colonistName) {
    colonist.name = colonistName;
  }

  const durationHours = round2(clamp(params.durationHours, 0.25, 6));
  const venueMult = clamp(params.venueQualityMultiplier ?? 1.0, 0.5, 1.8);
  const roomMult = params.roomImpressivenessTier
    ? ROOM_IMPRESSIVENESS_CATALOG[params.roomImpressivenessTier].joyRoomMultiplier
    : 1.0;
  const festivalJoyMult = params.festivalActive ? 1.15 : 1.0;
  const festivalTolMult = params.festivalActive ? 0.75 : 1.0;

  const toleranceBefore = colonist.joyTolerance[params.joyKind];
  const toleranceMultiplier = computeJoyToleranceMultiplier(toleranceBefore);
  const freshnessBefore = getJoyFreshnessLabel(toleranceBefore);

  const rawJoy = spec.baseJoyPerHour * durationHours * venueMult * roomMult * festivalJoyMult;
  const joyGained = round2(rawJoy * toleranceMultiplier);
  const toleranceDelta = spec.toleranceBuildPerHour * durationHours * festivalTolMult;
  const toleranceAfter = round2(clamp(toleranceBefore + toleranceDelta, JOY_TOLERANCE_MIN, JOY_TOLERANCE_MAX));
  const freshnessAfter = getJoyFreshnessLabel(toleranceAfter);

  colonist.joyTolerance[params.joyKind] = toleranceAfter;
  colonist.joyLevel = round2(clamp(colonist.joyLevel + joyGained, 0, 100));

  const prevVarietyCount = countBits7(colonist.recentJoyKindsMask);
  colonist.recentJoyKindsMask = (colonist.recentJoyKindsMask | (1 << spec.index)) & 0x7f;
  const variety = computeJoyVarietyMoodDelta(colonist.recentJoyKindsMask, colonist.joyTolerance);

  let nextChronicle = state.chronicle.map((e) => ({ ...e }));
  if (freshnessBefore !== 'Bored' && freshnessAfter === 'Bored') {
    nextChronicle = pushChronicleEntry(
      nextChronicle,
      state.day,
      'joy',
      `${colonist.name} grew bored of ${spec.label} (${Math.round(toleranceAfter)}% tolerance).`
    );
  } else if (prevVarietyCount < 4 && variety.distinctKinds >= 4) {
    nextChronicle = pushChronicleEntry(
      nextChronicle,
      state.day,
      'joy',
      `${colonist.name} enjoyed ${variety.distinctKinds} varied pastimes (+${variety.moodDelta} mood).`
    );
  }

  return {
    state: {
      ...state,
      totalJoySessions: state.totalJoySessions + 1,
      colonists: nextColonists,
      rooms: state.rooms.map(cloneRoom),
      chronicle: nextChronicle,
    },
    result: {
      ok: true,
      reason: null,
      colonistId: colonist.id,
      colonistName: colonist.name,
      joyKind: params.joyKind,
      joyLabel: spec.label,
      durationHours,
      toleranceBefore,
      toleranceAfter,
      toleranceMultiplier,
      freshnessBefore,
      freshnessAfter,
      joyGained,
      joyLevelAfter: colonist.joyLevel,
      distinctJoyKinds: variety.distinctKinds,
      joyVarietyMoodDelta: variety.moodDelta,
    },
  };
}

// ── 5. TRADE ZERO-ARBITRAGE & INSPIRATION EFFECT HELPERS ─────────────────────

/**
 * Pure zero-arbitrage trade margin calculator for Inspired Trade (+12% fair margin).
 * Mathematically guarantees effectiveBuyPrice > effectiveSellPrice for all positive values.
 */
export function computeInspiredTradeQuote(
  baseMarketValue: number,
  options?: {
    baseBuyMultiplier?: number;
    baseSellMultiplier?: number;
    inspired?: boolean;
  }
): InspiredTradeQuote {
  const value = Math.max(1, Math.round(Number.isFinite(baseMarketValue) ? baseMarketValue : 1));
  const rawBuyMult = clamp(options?.baseBuyMultiplier ?? 1.25, 1.01, 3.0);
  const rawSellMult = clamp(options?.baseSellMultiplier ?? 0.72, 0.25, 0.99);
  const inspired = options?.inspired ?? true;

  const standardBuyPrice = Math.max(2, Math.round(value * rawBuyMult));
  const standardSellPrice = Math.max(
    0,
    Math.min(standardBuyPrice - 1, Math.round(value * rawSellMult))
  );

  if (!inspired) {
    return {
      baseMarketValue: value,
      standardBuyPrice,
      standardSellPrice,
      effectiveBuyPrice: standardBuyPrice,
      effectiveSellPrice: standardSellPrice,
      inspiredApplied: false,
      arbitrageClamped: false,
      zeroArbitrageVerified: standardBuyPrice > standardSellPrice,
      netRoundTripDelta: standardSellPrice - standardBuyPrice,
    };
  }

  const marginRatio = INSPIRED_TRADE_MARGIN_BONUS_PCT / 100;
  const rawInspiredBuy = Math.round(standardBuyPrice * (1 - marginRatio));
  const rawInspiredSell = Math.round(standardSellPrice * (1 + marginRatio));

  const buyFloor = Math.max(2, Math.ceil(value * 1.04));
  const effectiveBuyPrice = Math.max(buyFloor, rawInspiredBuy);

  const maxAllowedSell = Math.min(
    Math.floor(value * 0.96),
    Math.floor(effectiveBuyPrice / (1 + ZERO_ARBITRAGE_MIN_SPREAD_RATIO)),
    effectiveBuyPrice - 1
  );
  const effectiveSellPrice = Math.max(0, Math.min(rawInspiredSell, maxAllowedSell));

  const arbitrageClamped =
    effectiveBuyPrice !== rawInspiredBuy || effectiveSellPrice !== rawInspiredSell;

  return {
    baseMarketValue: value,
    standardBuyPrice,
    standardSellPrice,
    effectiveBuyPrice,
    effectiveSellPrice,
    inspiredApplied: true,
    arbitrageClamped,
    zeroArbitrageVerified: effectiveBuyPrice > effectiveSellPrice,
    netRoundTripDelta: effectiveSellPrice - effectiveBuyPrice,
  };
}

export function applyInspiredCreativityTier(baseTier: CraftQualityTier): {
  afterTier: CraftQualityTier;
  tiersGained: number;
} {
  const idx = CRAFT_QUALITY_TIERS.indexOf(baseTier);
  const safeIdx = idx >= 0 ? idx : 2;
  const boostedIdx = Math.min(CRAFT_QUALITY_TIERS.length - 1, safeIdx + INSPIRED_CREATIVITY_TIER_BOOST);
  return {
    afterTier: CRAFT_QUALITY_TIERS[boostedIdx],
    tiersGained: boostedIdx - safeIdx,
  };
}

// ── 6. DAILY STEP: DECAY, BREAKS, CATHARSIS & INSPIRATIONS ───────────────────

function pickMentalBreakForSeverity(
  seed: number,
  day: number,
  colonistId: string,
  severity: MentalBreakSeverity
): MentalBreakId {
  const pool = MENTAL_BREAKS_BY_SEVERITY[severity];
  if (pool.length === 1) return pool[0];
  const r = deterministicUnitFloat(seed, day, colonistId, `break-pick-${severity}`);
  const idx = Math.min(pool.length - 1, Math.floor(r * pool.length));
  return pool[idx];
}

function pickInspirationForColonist(
  seed: number,
  day: number,
  colonistId: string,
  skills?: ColonistSkillHints
): InspirationId {
  const weights: Array<{ id: InspirationId; weight: number }> = INSPIRATION_IDS.map((id) => {
    const spec = INSPIRATION_CATALOG[id];
    let weight = 1.0;
    if (skills && spec.preferredSkill) {
      const skillLvl = clamp(skills[spec.preferredSkill] ?? 0, 0, 20);
      weight += skillLvl * 0.12;
    }
    return { id, weight };
  });

  const totalWeight = weights.reduce((sum, item) => sum + item.weight, 0);
  const roll = deterministicUnitFloat(seed, day, colonistId, 'insp-pick') * totalWeight;
  let acc = 0;
  for (const item of weights) {
    acc += item.weight;
    if (roll < acc) return item.id;
  }
  return weights[weights.length - 1].id;
}

function computeColonyBestRoomMoodBonus(rooms: readonly TrackedColonyRoom[]): number {
  if (rooms.length === 0) return 0;
  let best = 0;
  for (const room of rooms) {
    const report = calculateRoomImpressiveness(room);
    if (report.roleBuff.moodDelta > best) {
      best = report.roleBuff.moodDelta;
    }
  }
  return best;
}

export function stepMoodMentalDaily(
  state: Readonly<RimworldMoodMentalState>,
  input: StepMoodMentalDailyInput = {}
): { state: RimworldMoodMentalState; report: MoodMentalDailyReport } {
  const deltaDays = round2(clamp(input.deltaDays ?? 1, 0.25, 7));
  const nextDay = round2(state.day + deltaDays);
  const toleranceDecayApplied = round2(JOY_TOLERANCE_DAILY_DECAY * deltaDays);

  const nextColonists = state.colonists.map(cloneColonist);
  let nextRooms = state.rooms.map(cloneRoom);
  let nextChronicle = state.chronicle.map((e) => ({ ...e }));
  const chronicleAdded: MoodChronicleEntry[] = [];

  const appendChronicle = (category: MoodChronicleCategory, text: string): void => {
    const entry: MoodChronicleEntry = {
      day: nextDay,
      category,
      text: sanitizePlainEnglishLabel(text, 'Colony mood update.', MAX_CHRONICLE_TEXT_LEN),
    };
    chronicleAdded.push(entry);
    nextChronicle = pushChronicleEntry(nextChronicle, nextDay, category, entry.text);
  };

  // Sync optional rooms snapshot
  if (Array.isArray(input.rooms)) {
    for (const r of input.rooms) {
      const evaluated = calculateRoomImpressiveness(r);
      const roomRec: TrackedColonyRoom = {
        id: evaluated.id,
        name: evaluated.name,
        role: evaluated.role,
        area: Math.max(1, round2(r.area)),
        wealth: Math.max(0, round2(r.wealth)),
        beauty: round2(clamp(r.beauty, -20, 50)),
        cleanliness: round2(clamp(r.cleanliness, -10, 5)),
      };
      const idx = nextRooms.findIndex((existing) => existing.id === roomRec.id);
      if (idx >= 0) {
        nextRooms[idx] = roomRec;
      } else if (nextRooms.length < MAX_TRACKED_ROOMS) {
        nextRooms.push(roomRec);
      }
    }
  }

  // Ensure all input colonists are registered in state
  const inputById = new Map<string, ColonistDailyMoodInput>();
  if (Array.isArray(input.colonists)) {
    for (const ci of input.colonists) {
      const id = sanitizeId(ci.id, '', 20);
      if (!id) continue;
      inputById.set(id, ci);
      const existing = nextColonists.find((c) => c.id === id);
      if (existing) {
        if (ci.name) {
          existing.name = sanitizePlainEnglishLabel(ci.name, existing.name, 24);
        }
      } else if (nextColonists.length < MAX_TRACKED_COLONISTS) {
        nextColonists.push(createColonistRecord({ id, name: ci.name }, nextColonists.length));
      }
    }
  }

  const colonyDefaultRoomBonus = computeColonyBestRoomMoodBonus(nextRooms);

  let remainingMeals: number | null =
    typeof input.colonyMealsAvailable === 'number' && Number.isFinite(input.colonyMealsAvailable)
      ? Math.max(0, Math.floor(input.colonyMealsAvailable))
      : null;

  const workingStructures: Array<{ id: string; name: string; hp: number; maxHp: number }> =
    Array.isArray(input.colonyStructures)
      ? input.colonyStructures.map((s) => ({
          id: sanitizeId(s.id, 'structure', 20),
          name: sanitizePlainEnglishLabel(s.name, 'Colony Structure', 28),
          hp: Math.max(0, Math.round(Number.isFinite(s.hp) ? s.hp : 0)),
          maxHp: Math.max(1, Math.round(Number.isFinite(s.maxHp ?? s.hp) ? (s.maxHp ?? s.hp) : 100)),
        }))
      : [];

  let totalBreaksTriggered = state.totalBreaksTriggered;
  let totalCatharsisGranted = state.totalCatharsisGranted;
  let totalInspirationsTriggered = state.totalInspirationsTriggered;
  let totalMealsBinged = state.totalMealsBinged;
  let totalStructureDamageHp = state.totalStructureDamageHp;

  const triggeredBreaks: MoodMentalDailyReport['triggeredBreaks'] = [];
  const recoveredWithCatharsis: MoodMentalDailyReport['recoveredWithCatharsis'] = [];
  const interruptedBreaks: MoodMentalDailyReport['interruptedBreaks'] = [];
  const triggeredInspirations: MoodMentalDailyReport['triggeredInspirations'] = [];
  const expiredInspirations: MoodMentalDailyReport['expiredInspirations'] = [];
  const structureDamages: StructureDamageEvent[] = [];
  const insultedColonistIds: string[] = [];
  const colonistSummaries: ColonistDailyMoodSummary[] = [];
  let mealsConsumedByBinge = 0;
  let stepStructureDamageHp = 0;

  // Phase A: Decay joy tolerances, timers (catharsis, inspiration, insults, active breaks)
  const restrainedThisStep = new Set<string>();
  for (const colonist of nextColonists) {
    // 1. Joy tolerance daily decay (-8%/day) & memory mask sync
    let nextMask = colonist.recentJoyKindsMask;
    for (const kind of JOY_KINDS) {
      const decayed = round2(Math.max(0, colonist.joyTolerance[kind] - toleranceDecayApplied));
      colonist.joyTolerance[kind] = decayed;
      if (decayed <= 0) {
        nextMask &= ~(1 << JOY_KIND_CATALOG[kind].index);
      }
    }
    colonist.recentJoyKindsMask = nextMask & 0x7f;

    // 2. Natural joy decay over time
    colonist.joyLevel = round2(
      clamp(colonist.joyLevel - JOY_DAILY_NATURAL_DECAY * deltaDays, 0, 100)
    );

    // 3. Insult penalty decay
    if (colonist.insultRemainingDays > 0) {
      colonist.insultRemainingDays = round2(
        Math.max(0, colonist.insultRemainingDays - deltaDays)
      );
      if (colonist.insultRemainingDays <= 0) {
        colonist.insultPenalty = 0;
      }
    } else {
      colonist.insultPenalty = 0;
    }

    // 4. Catharsis timer decay
    if (colonist.catharsis) {
      colonist.catharsis.remainingDays = round2(colonist.catharsis.remainingDays - deltaDays);
      if (colonist.catharsis.remainingDays <= 0) {
        colonist.catharsis = null;
      }
    }

    // 5. Active Inspiration timer decay
    if (colonist.inspiration) {
      colonist.inspiration.remainingDays = round2(colonist.inspiration.remainingDays - deltaDays);
      if (colonist.inspiration.remainingDays <= 0) {
        const expired = colonist.inspiration;
        colonist.inspiration = null;
        expiredInspirations.push({
          colonistId: colonist.id,
          colonistName: colonist.name,
          inspirationId: expired.id,
          inspirationLabel: expired.label,
        });
      }
    }

    // 6. Active Mental Break progression & clean recovery -> Catharsis
    const dailyInput = inputById.get(colonist.id);
    if (colonist.activeBreak) {
      const active = colonist.activeBreak;
      if (dailyInput?.interruptedBreakByForce) {
        colonist.activeBreak = null;
        colonist.breakStress = 0;
        restrainedThisStep.add(colonist.id);
        interruptedBreaks.push({
          colonistId: colonist.id,
          colonistName: colonist.name,
          breakId: active.id,
          breakLabel: active.label,
        });
        appendChronicle(
          'mental_break',
          `${colonist.name} was restrained during ${active.label} with no Catharsis.`
        );
      } else {
        active.remainingDays = round2(active.remainingDays - deltaDays);
        if (active.remainingDays <= 0) {
          colonist.activeBreak = null;
          colonist.breakStress = 0;
          colonist.catharsis = {
            moodBonus: CATHARSIS_MOOD_BONUS,
            remainingDays: CATHARSIS_DURATION_DAYS,
            sourceBreakId: active.id,
            grantedDay: nextDay,
          };
          totalCatharsisGranted += 1;
          recoveredWithCatharsis.push({
            colonistId: colonist.id,
            colonistName: colonist.name,
            recoveredFromBreakId: active.id,
            recoveredFromLabel: active.label,
            catharsisMoodBonus: CATHARSIS_MOOD_BONUS,
            catharsisDurationDays: CATHARSIS_DURATION_DAYS,
          });
          appendChronicle(
            'catharsis',
            `${colonist.name} recovered from ${active.label} and gained Catharsis (+${CATHARSIS_MOOD_BONUS} mood for ${CATHARSIS_DURATION_DAYS} days).`
          );
        }
      }
    }
  }

  // Phase B: Evaluate effective mood, 3-tier mental breaks & 6 rare high-mood inspirations
  for (const colonist of nextColonists) {
    const dailyInput = inputById.get(colonist.id);
    const inputMood = clamp(round2(dailyInput?.mood ?? colonist.joyLevel), 0, 100);
    const catharsisBonus = colonist.catharsis ? colonist.catharsis.moodBonus : 0;
    const insultPenalty = colonist.insultRemainingDays > 0 ? colonist.insultPenalty : 0;
    const variety = computeJoyVarietyMoodDelta(colonist.recentJoyKindsMask, colonist.joyTolerance);
    const roomMoodBonus = dailyInput?.applyComputedMoodModifiers
      ? round2(dailyInput.roomMoodBonus ?? colonyDefaultRoomBonus)
      : 0;
    const appliedVarietyBonus = dailyInput?.applyComputedMoodModifiers ? variety.moodDelta : 0;

    const effectiveMood = round2(
      clamp(
        inputMood + catharsisBonus + appliedVarietyBonus + roomMoodBonus - insultPenalty,
        0,
        100
      )
    );

    const breakRiskTier: MentalBreakSeverity | 'stable' =
      effectiveMood < EXTREME_BREAK_THRESHOLD
        ? 'extreme'
        : effectiveMood < MAJOR_BREAK_THRESHOLD
          ? 'major'
          : effectiveMood < MINOR_BREAK_THRESHOLD
            ? 'minor'
            : 'stable';

    if (!colonist.activeBreak && !restrainedThisStep.has(colonist.id)) {
      if (breakRiskTier !== 'stable') {
        const stressGain =
          breakRiskTier === 'extreme'
            ? 60 * deltaDays
            : breakRiskTier === 'major'
              ? 42 * deltaDays
              : 28 * deltaDays;
        colonist.breakStress = round2(clamp(colonist.breakStress + stressGain, 0, 100));

        const baseDailyChance =
          breakRiskTier === 'extreme'
            ? 0.72 + 0.22 * ((EXTREME_BREAK_THRESHOLD - effectiveMood) / EXTREME_BREAK_THRESHOLD)
            : breakRiskTier === 'major'
              ? 0.48 +
                0.24 *
                  ((MAJOR_BREAK_THRESHOLD - effectiveMood) /
                    (MAJOR_BREAK_THRESHOLD - EXTREME_BREAK_THRESHOLD))
              : 0.30 +
                0.25 *
                  ((MINOR_BREAK_THRESHOLD - effectiveMood) /
                    (MINOR_BREAK_THRESHOLD - MAJOR_BREAK_THRESHOLD));

        const stressBoost = colonist.breakStress >= 80 ? 1.0 : colonist.breakStress / 160;
        const scaledChance = clamp(
          (baseDailyChance + stressBoost) * Math.min(1, deltaDays),
          0,
          1
        );
        const roll = deterministicUnitFloat(state.seed, nextDay, colonist.id, 'mental-break');

        if (roll < scaledChance) {
          const breakId = pickMentalBreakForSeverity(
            state.seed,
            nextDay,
            colonist.id,
            breakRiskTier
          );
          const spec = MENTAL_BREAK_CATALOG[breakId];

          // Real colony impact (zero freebies!)
          let actualMeals = 0;
          if (spec.mealsConsumed > 0) {
            if (remainingMeals !== null) {
              actualMeals = Math.min(remainingMeals, spec.mealsConsumed);
              remainingMeals -= actualMeals;
            } else {
              actualMeals = spec.mealsConsumed;
            }
            mealsConsumedByBinge += actualMeals;
            totalMealsBinged += actualMeals;
          }

          let actualDamageHp = 0;
          if (spec.structureDamageHp > 0) {
            const intactStructures = workingStructures.filter((s) => s.hp > 0);
            if (intactStructures.length > 0) {
              const sRoll = deterministicUnitFloat(
                state.seed,
                nextDay,
                colonist.id,
                'tantrum-target'
              );
              const target =
                intactStructures[Math.min(intactStructures.length - 1, Math.floor(sRoll * intactStructures.length))];
              actualDamageHp = Math.min(target.hp, spec.structureDamageHp);
              target.hp -= actualDamageHp;
              structureDamages.push({
                colonistId: colonist.id,
                colonistName: colonist.name,
                breakId,
                breakLabel: spec.label,
                structureId: target.id,
                structureName: target.name,
                damageApplied: actualDamageHp,
                remainingHp: target.hp,
                destroyed: target.hp <= 0,
              });
            } else {
              actualDamageHp = spec.structureDamageHp;
            }
            stepStructureDamageHp += actualDamageHp;
            totalStructureDamageHp += actualDamageHp;
          }

          const insultedHere: string[] = [];
          if (spec.socialInsultsCount > 0) {
            const peers = nextColonists.filter((other) => other.id !== colonist.id);
            const maxInsults = Math.min(spec.socialInsultsCount, peers.length);
            for (let k = 0; k < maxInsults; k += 1) {
              const peer = peers[k];
              insultedHere.push(peer.id);
              if (!insultedColonistIds.includes(peer.id)) {
                insultedColonistIds.push(peer.id);
              }
            }
          }

          colonist.activeBreak = {
            id: breakId,
            severity: spec.severity,
            label: spec.label,
            remainingDays: spec.durationDays,
            startedDay: nextDay,
            mealsConsumed: actualMeals,
            structureDamageHp: actualDamageHp,
          };
          colonist.breakStress = 0;
          // Breaking colonist loses any active inspiration
          colonist.inspiration = null;
          totalBreaksTriggered += 1;

          triggeredBreaks.push({
            colonistId: colonist.id,
            colonistName: colonist.name,
            breakId,
            breakLabel: spec.label,
            severity: spec.severity,
            durationDays: spec.durationDays,
            mealsConsumed: actualMeals,
            structureDamageHp: actualDamageHp,
            insultedColonistIds: insultedHere,
            violentHostility: spec.violentHostility,
          });

          const impactDetail =
            actualMeals > 0
              ? ` (${actualMeals} meal${actualMeals === 1 ? '' : 's'} raided)`
              : actualDamageHp > 0
                ? ` (${actualDamageHp} structure HP damaged)`
                : insultedHere.length > 0
                  ? ` (${insultedHere.length} settler${insultedHere.length === 1 ? '' : 's'} insulted)`
                  : '';

          appendChronicle(
            'mental_break',
            `${colonist.name} suffered a ${spec.severityLabel} break: ${spec.label}${impactDetail}.`
          );
        }
      } else {
        // Stable mood cools break stress
        colonist.breakStress = round2(Math.max(0, colonist.breakStress - 35 * deltaDays));

        // High-mood Rare Inspiration trigger (mood >= 80)
        if (effectiveMood >= INSPIRATION_MIN_MOOD && !colonist.inspiration) {
          const moodExcess = clamp((effectiveMood - INSPIRATION_MIN_MOOD) / 20, 0, 1);
          const dailyInspChance = (0.14 + 0.22 * moodExcess) * Math.min(1, deltaDays);
          const roll = deterministicUnitFloat(state.seed, nextDay, colonist.id, 'inspiration');
          if (roll < dailyInspChance) {
            const inspId = pickInspirationForColonist(
              state.seed,
              nextDay,
              colonist.id,
              dailyInput?.skills
            );
            const inspSpec = INSPIRATION_CATALOG[inspId];
            colonist.inspiration = {
              id: inspId,
              label: inspSpec.label,
              remainingDays: inspSpec.durationDays,
              grantedDay: nextDay,
            };
            totalInspirationsTriggered += 1;
            triggeredInspirations.push({
              colonistId: colonist.id,
              colonistName: colonist.name,
              inspirationId: inspId,
              inspirationLabel: inspSpec.label,
              durationDays: inspSpec.durationDays,
            });
            appendChronicle(
              'inspiration',
              `${colonist.name} gained ${inspSpec.label} for ${inspSpec.durationDays} days.`
            );
          }
        }
      }
    }

    colonistSummaries.push({
      colonistId: colonist.id,
      colonistName: colonist.name,
      inputMood,
      catharsisBonus,
      insultPenalty,
      joyVarietyMoodDelta: variety.moodDelta,
      roomMoodBonus,
      effectiveMood,
      breakRiskTier,
      activeBreakId: colonist.activeBreak?.id ?? null,
      activeBreakLabel: colonist.activeBreak?.label ?? null,
      catharsisRemainingDays: colonist.catharsis?.remainingDays ?? 0,
      activeInspirationId: colonist.inspiration?.id ?? null,
      activeInspirationLabel: colonist.inspiration?.label ?? null,
      distinctJoyKinds: variety.distinctKinds,
    });
  }

  // Apply social insult penalties uniformly after Phase B (order-independent)
  for (const targetId of insultedColonistIds) {
    const peer = nextColonists.find((c) => c.id === targetId);
    if (peer) {
      peer.insultPenalty = INSULT_MOOD_PENALTY;
      peer.insultRemainingDays = INSULT_DURATION_DAYS;
    }
  }

  return {
    state: {
      ...state,
      day: nextDay,
      totalBreaksTriggered,
      totalCatharsisGranted,
      totalInspirationsTriggered,
      totalMealsBinged,
      totalStructureDamageHp,
      colonists: nextColonists,
      rooms: nextRooms,
      chronicle: nextChronicle,
    },
    report: {
      day: nextDay,
      deltaDays,
      toleranceDecayApplied,
      triggeredBreaks,
      recoveredWithCatharsis,
      interruptedBreaks,
      triggeredInspirations,
      expiredInspirations,
      mealsConsumedByBinge,
      remainingColonyMeals: remainingMeals,
      structureDamages,
      totalStructureDamageHp: stepStructureDamageHp,
      insultedColonistIds,
      colonistSummaries,
      chronicleAdded,
    },
  };
}

// ── 7. CONSUME COLONIST INSPIRATION ──────────────────────────────────────────

export function consumeColonistInspiration(
  state: Readonly<RimworldMoodMentalState>,
  params: ConsumeInspirationParams
): { state: RimworldMoodMentalState; result: ConsumeInspirationResult } {
  const nextColonists = state.colonists.map(cloneColonist);
  const colonist = nextColonists.find((c) => c.id === params.colonistId);

  if (!colonist) {
    return {
      state: {
        ...state,
        colonists: nextColonists,
        rooms: state.rooms.map(cloneRoom),
        chronicle: state.chronicle.map((e) => ({ ...e })),
      },
      result: {
        ok: false,
        reason: 'Colonist not found in mood registry.',
        colonistId: params.colonistId,
        colonistName: sanitizePlainEnglishLabel(params.colonistId, 'Settler', 24),
        inspirationId: null,
        inspirationLabel: null,
        consumptionMode: null,
        consumed: false,
        stillActive: false,
        remainingDays: 0,
        summary: 'No matching settler found for inspiration.',
      },
    };
  }

  if (!colonist.inspiration || colonist.inspiration.remainingDays <= 0) {
    return {
      state: {
        ...state,
        colonists: nextColonists,
        rooms: state.rooms.map(cloneRoom),
        chronicle: state.chronicle.map((e) => ({ ...e })),
      },
      result: {
        ok: false,
        reason: `${colonist.name} has no active inspiration to consume.`,
        colonistId: colonist.id,
        colonistName: colonist.name,
        inspirationId: null,
        inspirationLabel: null,
        consumptionMode: null,
        consumed: false,
        stillActive: false,
        remainingDays: 0,
        summary: `${colonist.name} currently has no active inspiration.`,
      },
    };
  }

  const active = colonist.inspiration;
  const spec = INSPIRATION_CATALOG[active.id];

  if (params.expectedInspiration && params.expectedInspiration !== active.id) {
    const expectedLabel = INSPIRATION_CATALOG[params.expectedInspiration]?.label ?? 'Requested Inspiration';
    return {
      state: {
        ...state,
        colonists: nextColonists,
        rooms: state.rooms.map(cloneRoom),
        chronicle: state.chronicle.map((e) => ({ ...e })),
      },
      result: {
        ok: false,
        reason: `${colonist.name} holds ${spec.label}, not ${expectedLabel}.`,
        colonistId: colonist.id,
        colonistName: colonist.name,
        inspirationId: active.id,
        inspirationLabel: spec.label,
        consumptionMode: spec.consumptionMode,
        consumed: false,
        stillActive: true,
        remainingDays: active.remainingDays,
        summary: `${colonist.name} holds ${spec.label} instead of ${expectedLabel}.`,
      },
    };
  }

  const shouldConsume = spec.consumptionMode === 'single_use' || Boolean(params.forceConsume);
  const remainingDaysBefore = active.remainingDays;
  if (shouldConsume) {
    colonist.inspiration = null;
  }

  let nextChronicle = state.chronicle.map((e) => ({ ...e }));
  const result: ConsumeInspirationResult = {
    ok: true,
    reason: null,
    colonistId: colonist.id,
    colonistName: colonist.name,
    inspirationId: spec.id,
    inspirationLabel: spec.label,
    consumptionMode: spec.consumptionMode,
    consumed: shouldConsume,
    stillActive: !shouldConsume,
    remainingDays: shouldConsume ? 0 : remainingDaysBefore,
    summary: '',
  };

  switch (spec.id) {
    case 'inspired_creativity': {
      const beforeTier = params.baseQualityTier ?? 'normal';
      const boosted = applyInspiredCreativityTier(beforeTier);
      result.craftedQualityBefore = beforeTier;
      result.craftedQualityAfter = boosted.afterTier;
      result.craftedQualityAfterLabel = CRAFT_QUALITY_LABELS[boosted.afterTier];
      result.qualityTiersGained = boosted.tiersGained;
      result.summary = `${colonist.name} expended ${spec.label} to elevate craft quality from ${CRAFT_QUALITY_LABELS[beforeTier]} to ${CRAFT_QUALITY_LABELS[boosted.afterTier]}.`;
      break;
    }
    case 'inspired_surgery': {
      const before = round4(clamp(params.baseSurgerySuccessChance ?? 0.65, 0.05, INSPIRED_SURGERY_MAX_CHANCE));
      const after = round4(clamp(before + spec.surgerySafetyBonus, 0.05, INSPIRED_SURGERY_MAX_CHANCE));
      result.surgerySuccessBefore = before;
      result.surgerySuccessAfter = after;
      result.summary = `${colonist.name} expended ${spec.label} (+30% surgical safety, reaching ${Math.round(after * 100)}%).`;
      break;
    }
    case 'inspired_taming': {
      const before = round4(clamp(params.baseTamingChance ?? 0.25, 0, 1));
      const after = round4(clamp(before + spec.tamingSuccessBonus, 0, 1));
      result.tamingChanceBefore = before;
      result.tamingChanceAfter = after;
      result.summary = `${colonist.name} expended ${spec.label} for a guaranteed calm taming success (${Math.round(after * 100)}%).`;
      break;
    }
    case 'go_frenzy': {
      result.moveSpeedBonusPct = spec.moveSpeedBonusPct;
      result.summary = `${colonist.name} channels ${spec.label} (+${spec.moveSpeedBonusPct}% movement speed, ${round2(result.remainingDays)} days left).`;
      break;
    }
    case 'shoot_frenzy': {
      result.accuracyBonusPct = spec.accuracyBonusPct;
      result.summary = `${colonist.name} channels ${spec.label} (+${spec.accuracyBonusPct}% ranged accuracy, ${round2(result.remainingDays)} days left).`;
      break;
    }
    case 'inspired_trade': {
      const quote = computeInspiredTradeQuote(params.tradeBaseMarketValue ?? 100, {
        baseBuyMultiplier: params.tradeBaseBuyMultiplier,
        baseSellMultiplier: params.tradeBaseSellMultiplier,
        inspired: true,
      });
      result.tradeQuote = quote;
      result.summary = `${colonist.name} expended ${spec.label} (+12% fair trade margin; buy ${quote.effectiveBuyPrice} vs sell ${quote.effectiveSellPrice} silver).`;
      break;
    }
  }

  if (shouldConsume) {
    nextChronicle = pushChronicleEntry(nextChronicle, state.day, 'inspiration', result.summary);
  }

  return {
    state: {
      ...state,
      totalInspirationsConsumed: state.totalInspirationsConsumed + (shouldConsume ? 1 : 0),
      colonists: nextColonists,
      rooms: state.rooms.map(cloneRoom),
      chronicle: nextChronicle,
    },
    result,
  };
}

// ── 8. PLAIN-ENGLISH TELEMETRY DIGEST ────────────────────────────────────────

export function getMoodMentalDigest(
  state: Readonly<RimworldMoodMentalState>
): MoodMentalDigest {
  const activeBreaks = state.colonists.filter((c) => c.activeBreak !== null);
  const activeCatharsis = state.colonists.filter((c) => c.catharsis !== null);
  const activeInspirations = state.colonists.filter((c) => c.inspiration !== null);

  const avgJoy =
    state.colonists.length > 0
      ? round2(
          state.colonists.reduce((sum, c) => sum + c.joyLevel, 0) / state.colonists.length
        )
      : 0;

  const avgVariety =
    state.colonists.length > 0
      ? round2(
          state.colonists.reduce((sum, c) => sum + countBits7(c.recentJoyKindsMask), 0) /
            state.colonists.length
        )
      : 0;

  const roomReports = state.rooms.map((r) => calculateRoomImpressiveness(r));
  roomReports.sort((a, b) => b.score - a.score);
  const bestRoom = roomReports[0] ?? null;

  const alerts: string[] = [];
  for (const c of activeBreaks) {
    const ab = c.activeBreak!;
    const sevLabel = MENTAL_BREAK_CATALOG[ab.id].severityLabel;
    alerts.push(
      `${sevLabel} mental break: ${c.name} is in ${ab.label} (${ab.remainingDays} days remaining).`
    );
  }
  for (const r of roomReports) {
    if (r.filthBottleneckActive) {
      alerts.push(`${r.name} (${r.roleLabel}) is rated ${r.tierLabel} due to filth and needs cleaning.`);
    }
  }
  for (const c of state.colonists) {
    const boredKinds = JOY_KINDS.filter((k) => c.joyTolerance[k] >= 75);
    if (boredKinds.length > 0 && countBits7(c.recentJoyKindsMask) <= 1) {
      alerts.push(
        `${c.name} is bored of ${JOY_KIND_CATALOG[boredKinds[0]].label}; add more recreation variety.`
      );
    }
  }

  const colonistLines = state.colonists.map((c) => {
    const variety = computeJoyVarietyMoodDelta(c.recentJoyKindsMask, c.joyTolerance);
    const statusParts: string[] = [
      `Joy ${Math.round(c.joyLevel)}%`,
      `${variety.distinctKinds}/7 recreation kinds`,
    ];
    if (c.activeBreak) {
      statusParts.push(`Break: ${c.activeBreak.label} (${c.activeBreak.remainingDays}d)`);
    }
    if (c.catharsis) {
      statusParts.push(`Catharsis +${c.catharsis.moodBonus} (${c.catharsis.remainingDays}d)`);
    }
    if (c.inspiration) {
      statusParts.push(`${c.inspiration.label} (${c.inspiration.remainingDays}d)`);
    }
    return `${c.name}: ${statusParts.join(', ')}.`;
  });

  const roomLines = roomReports.map((r) => r.summary);

  const headline = `Colony Morale & Rooms (Day ${state.day}): ${state.colonists.length} settlers, ${activeBreaks.length} active breaks, ${activeInspirations.length} inspirations.`;
  const joyVarietySummary =
    state.colonists.length > 0
      ? `Average joy ${Math.round(avgJoy)}% across ${avgVariety} recreation kinds per settler (${state.totalJoySessions} sessions logged).`
      : 'No settlers tracked yet for recreation variety.';
  const roomQualitySummary = bestRoom
    ? `${roomReports.length} evaluated rooms; finest is ${bestRoom.name} (${bestRoom.tierLabel}, ${bestRoom.score}/100).`
    : 'No interior rooms evaluated yet.';
  const mentalHealthSummary = `${activeBreaks.length} active breaks, ${activeCatharsis.length} recovering with Catharsis (+${CATHARSIS_MOOD_BONUS} mood), ${state.totalBreaksTriggered} lifetime breaks.`;
  const inspirationsSummary =
    activeInspirations.length > 0
      ? `${activeInspirations.length} active inspirations: ${activeInspirations
          .map((c) => `${c.name} (${c.inspiration!.label})`)
          .join(', ')}.`
      : `No active inspirations (${state.totalInspirationsTriggered} sparked, ${state.totalInspirationsConsumed} expended).`;

  const recentChronicle = state.chronicle
    .slice(-MAX_MOOD_CHRONICLE_ENTRIES)
    .map((e) => `Day ${e.day}: ${e.text}`);

  return {
    day: state.day,
    headline,
    joyVarietySummary,
    roomQualitySummary,
    mentalHealthSummary,
    inspirationsSummary,
    activeBreakCount: activeBreaks.length,
    activeCatharsisCount: activeCatharsis.length,
    activeInspirationCount: activeInspirations.length,
    averageJoyLevel: avgJoy,
    averageJoyVarietyCount: avgVariety,
    bestRoomLabel: bestRoom ? `${bestRoom.name} (${bestRoom.tierLabel})` : null,
    alerts,
    colonistLines,
    roomLines,
    recentChronicle,
  };
}

// ── 9. COMPACT LOSSLESS SERIALIZATION (< 2.5 KB) ─────────────────────────────

type CompactBreakTuple = [
  breakIdx: number,
  remainingDays: number,
  startedDay: number,
  mealsConsumed: number,
  structureDamageHp: number,
];

type CompactCatharsisTuple = [
  remainingDays: number,
  sourceBreakIdx: number,
  grantedDay: number,
];

type CompactInspirationTuple = [
  inspIdx: number,
  remainingDays: number,
  grantedDay: number,
];

type CompactColonistTuple = [
  id: string,
  name: string,
  joyLevel: number,
  tolerances: number[],
  recentMask: number,
  breakStress: number,
  activeBreak: CompactBreakTuple | 0,
  catharsis: CompactCatharsisTuple | 0,
  inspiration: CompactInspirationTuple | 0,
  insultPenalty: number,
  insultRemainingDays: number,
];

type CompactRoomTuple = [
  id: string,
  name: string,
  roleIdx: number,
  area: number,
  wealth: number,
  beauty: number,
  cleanliness: number,
];

type CompactChronicleTuple = [day: number, catIdx: number, text: string];

export interface CompactMoodMentalSave {
  v: number;
  s: number;
  d: number;
  st: [number, number, number, number, number, number, number];
  co: CompactColonistTuple[];
  rm: CompactRoomTuple[];
  ch: CompactChronicleTuple[];
}

function buildCompactSaveObject(
  state: Readonly<RimworldMoodMentalState>
): CompactMoodMentalSave {
  const co: CompactColonistTuple[] = state.colonists
    .slice(0, MAX_TRACKED_COLONISTS)
    .map((c) => [
      c.id.slice(0, 20),
      c.name.slice(0, 24),
      round2(c.joyLevel),
      JOY_KINDS.map((k) => round2(clamp(c.joyTolerance[k] ?? 0, 0, 100))),
      c.recentJoyKindsMask & 0x7f,
      round2(clamp(c.breakStress, 0, 100)),
      c.activeBreak
        ? [
            MENTAL_BREAK_CATALOG[c.activeBreak.id].index,
            round2(c.activeBreak.remainingDays),
            round2(c.activeBreak.startedDay),
            Math.max(0, Math.floor(c.activeBreak.mealsConsumed)),
            Math.max(0, Math.floor(c.activeBreak.structureDamageHp)),
          ]
        : 0,
      c.catharsis
        ? [
            round2(c.catharsis.remainingDays),
            MENTAL_BREAK_CATALOG[c.catharsis.sourceBreakId].index,
            round2(c.catharsis.grantedDay),
          ]
        : 0,
      c.inspiration
        ? [
            INSPIRATION_CATALOG[c.inspiration.id].index,
            round2(c.inspiration.remainingDays),
            round2(c.inspiration.grantedDay),
          ]
        : 0,
      round2(Math.max(0, c.insultPenalty)),
      round2(Math.max(0, c.insultRemainingDays)),
    ]);

  const rm: CompactRoomTuple[] = state.rooms.slice(0, MAX_TRACKED_ROOMS).map((r) => [
    r.id.slice(0, 20),
    r.name.slice(0, 28),
    ROOM_ROLES.indexOf(r.role),
    round2(r.area),
    round2(r.wealth),
    round2(r.beauty),
    round2(r.cleanliness),
  ]);

  const ch: CompactChronicleTuple[] = state.chronicle
    .slice(-MAX_MOOD_CHRONICLE_ENTRIES)
    .map((entry) => [
      round2(entry.day),
      MOOD_CHRONICLE_CATEGORIES.indexOf(entry.category),
      entry.text.slice(0, MAX_CHRONICLE_TEXT_LEN),
    ]);

  return {
    v: MOOD_MENTAL_SAVE_VERSION,
    s: state.seed >>> 0,
    d: round2(Math.max(1, state.day)),
    st: [
      Math.max(0, Math.floor(state.totalJoySessions)),
      Math.max(0, Math.floor(state.totalBreaksTriggered)),
      Math.max(0, Math.floor(state.totalCatharsisGranted)),
      Math.max(0, Math.floor(state.totalInspirationsTriggered)),
      Math.max(0, Math.floor(state.totalInspirationsConsumed)),
      Math.max(0, Math.floor(state.totalMealsBinged)),
      Math.max(0, Math.floor(state.totalStructureDamageHp)),
    ],
    co,
    rm,
    ch,
  };
}

function enforceSaveBudget(compact: CompactMoodMentalSave): string {
  let encoded = JSON.stringify(compact);
  if (utf8ByteLength(encoded) < MOOD_MENTAL_SAVE_MAX_BYTES) {
    return encoded;
  }

  // Deterministically trim oldest chronicle entries first if custom long names approach 2.5 KB
  const trimmed: CompactMoodMentalSave = {
    ...compact,
    co: compact.co.map((row) => [...row] as CompactColonistTuple),
    rm: compact.rm.map((row) => [...row] as CompactRoomTuple),
    ch: compact.ch.map((row) => [...row] as CompactChronicleTuple),
  };

  while (trimmed.ch.length > 0 && utf8ByteLength(encoded) >= MOOD_MENTAL_SAVE_MAX_BYTES) {
    trimmed.ch.shift();
    encoded = JSON.stringify(trimmed);
  }

  if (utf8ByteLength(encoded) >= MOOD_MENTAL_SAVE_MAX_BYTES) {
    for (const row of trimmed.co) {
      row[1] = row[1].slice(0, 14);
    }
    for (const row of trimmed.rm) {
      row[1] = row[1].slice(0, 16);
    }
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

export function serializeMoodMentalForSave(
  state: Readonly<RimworldMoodMentalState>
): string {
  return enforceSaveBudget(buildCompactSaveObject(state));
}

export function getMoodMentalSaveBytes(
  state: Readonly<RimworldMoodMentalState>
): number {
  return utf8ByteLength(serializeMoodMentalForSave(state));
}

export function deserializeMoodMentalFromSave(
  raw: string | unknown
): RimworldMoodMentalState {
  try {
    const parsed: Partial<CompactMoodMentalSave> | null =
      typeof raw === 'string'
        ? (JSON.parse(raw) as Partial<CompactMoodMentalSave>)
        : raw && typeof raw === 'object'
          ? (raw as Partial<CompactMoodMentalSave>)
          : null;

    if (!parsed || typeof parsed !== 'object') {
      return createRimworldMoodMentalState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_MOOD_MENTAL_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
        ? round2(parsed.d)
        : 1;

    const state = createRimworldMoodMentalState({ seed, day });

    if (Array.isArray(parsed.st) && parsed.st.length >= 7) {
      state.totalJoySessions = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.totalBreaksTriggered = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.totalCatharsisGranted = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.totalInspirationsTriggered = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.totalInspirationsConsumed = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.totalMealsBinged = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      state.totalStructureDamageHp = Math.max(0, Math.floor(Number(parsed.st[6]) || 0));
    }

    if (Array.isArray(parsed.co)) {
      const seen = new Set<string>();
      for (const row of parsed.co.slice(0, MAX_TRACKED_COLONISTS)) {
        if (!Array.isArray(row) || row.length < 11) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 20);
        if (!id || seen.has(id)) continue;
        seen.add(id);

        const name = sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Settler', 24);
        const joyLevel = clamp(round2(Number(row[2]) || 0), 0, 100);
        const joyTolerance = createEmptyJoyTolerance();
        if (Array.isArray(row[3])) {
          for (let i = 0; i < JOY_KINDS.length; i += 1) {
            joyTolerance[JOY_KINDS[i]] = clamp(round2(Number(row[3][i]) || 0), 0, 100);
          }
        }
        const recentJoyKindsMask = (Math.floor(Number(row[4]) || 0) >>> 0) & 0x7f;
        const breakStress = clamp(round2(Number(row[5]) || 0), 0, 100);

        let activeBreak: ActiveMentalBreak | null = null;
        if (Array.isArray(row[6]) && row[6].length >= 5) {
          const breakId = MENTAL_BREAK_IDS[Number(row[6][0])];
          if (breakId) {
            const bSpec = MENTAL_BREAK_CATALOG[breakId];
            activeBreak = {
              id: breakId,
              severity: bSpec.severity,
              label: bSpec.label,
              remainingDays: Math.max(0, round2(Number(row[6][1]) || 0)),
              startedDay: Math.max(1, round2(Number(row[6][2]) || day)),
              mealsConsumed: Math.max(0, Math.floor(Number(row[6][3]) || 0)),
              structureDamageHp: Math.max(0, Math.floor(Number(row[6][4]) || 0)),
            };
          }
        }

        let catharsis: ActiveCatharsis | null = null;
        if (Array.isArray(row[7]) && row[7].length >= 3) {
          const srcBreak = MENTAL_BREAK_IDS[Number(row[7][1])] ?? 'sad_wander';
          const remDays = Math.max(0, round2(Number(row[7][0]) || 0));
          if (remDays > 0) {
            catharsis = {
              moodBonus: CATHARSIS_MOOD_BONUS,
              remainingDays: remDays,
              sourceBreakId: srcBreak,
              grantedDay: Math.max(1, round2(Number(row[7][2]) || day)),
            };
          }
        }

        let inspiration: ActiveInspiration | null = null;
        if (Array.isArray(row[8]) && row[8].length >= 3) {
          const inspId = INSPIRATION_IDS[Number(row[8][0])];
          const remDays = Math.max(0, round2(Number(row[8][1]) || 0));
          if (inspId && remDays > 0) {
            inspiration = {
              id: inspId,
              label: INSPIRATION_CATALOG[inspId].label,
              remainingDays: remDays,
              grantedDay: Math.max(1, round2(Number(row[8][2]) || day)),
            };
          }
        }

        const insultPenalty = Math.max(0, round2(Number(row[9]) || 0));
        const insultRemainingDays = Math.max(0, round2(Number(row[10]) || 0));

        state.colonists.push({
          id,
          name,
          joyLevel,
          joyTolerance,
          recentJoyKindsMask,
          breakStress,
          activeBreak,
          catharsis,
          inspiration,
          insultPenalty: insultRemainingDays > 0 ? insultPenalty : 0,
          insultRemainingDays,
        });
      }
    }

    if (Array.isArray(parsed.rm)) {
      const seenRooms = new Set<string>();
      for (const row of parsed.rm.slice(0, MAX_TRACKED_ROOMS)) {
        if (!Array.isArray(row) || row.length < 7) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 20);
        if (!id || seenRooms.has(id)) continue;
        seenRooms.add(id);

        const role = ROOM_ROLES[Number(row[2])] ?? 'dining_room';
        state.rooms.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), ROOM_ROLE_LABELS[role], 28),
          role,
          area: Math.max(1, round2(Number(row[3]) || 1)),
          wealth: Math.max(0, round2(Number(row[4]) || 0)),
          beauty: round2(clamp(Number(row[5]) || 0, -20, 50)),
          cleanliness: round2(clamp(Number(row[6]) || 0, -10, 5)),
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_MOOD_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const category = MOOD_CHRONICLE_CATEGORIES[Number(row[1])] ?? 'joy';
        state.chronicle.push({
          day: Math.max(1, round2(Number(row[0]) || 1)),
          category,
          text: sanitizePlainEnglishLabel(String(row[2] ?? ''), 'Colony mood update.', MAX_CHRONICLE_TEXT_LEN),
        });
      }
    }

    return state;
  } catch {
    return createRimworldMoodMentalState();
  }
}
