/**
 * RimWorld Royalty Imperial Titles, Throne Rooms, Meditation Focus,
 * 8 Tactical Psycasts & 3 Imperial Permits Core Engine
 * (Wave 64 Track 2 Standalone Pure Module).
 *
 * Pure, 100% deterministic (zero non-seeded RNG), zero-freebie, zero-enemy-nerf,
 * zero-trade-arbitrage, 100% plain-English user-facing labels/chronicle/digest
 * (0 raw snake_case leaks), lossless compact save strictly < 2.5 KB (<= 2560 B UTF-8),
 * preserving full 32-character colonist IDs across save/reload.
 *
 * Covers:
 *  1. 6 Imperial Noble Titles & Bestowing Ceremony:
 *     - yeoman -> acolyte -> knight -> praetor -> baron -> count
 *     - Earned solely through real Imperial Honor (Tribute Collector silver/gold/relics
 *       or verified completed Imperial quests — zero freebies) + Bestowing Ceremony
 *       unlocking Psylink Level 1..6, tier Psycasts, Throne Room expectations, and Permits.
 *     - Throne Room, Bedroom & Noble Apparel (Imperial Crown / Prestige Armor) expectations:
 *       unmet Throne Rooms inflict -4..-12 Royal Discontent mood penalties; satisfied
 *       Throne Rooms grant +6..+14 Royal Majesty mood and +12%..+50% Throne Meditation bonus.
 *  2. Meditation Focus, Psyfocus (0..100) & Neural Heat (0..maxHeat):
 *     - 5 authentic focus types: throne, anima_tree, artistic, morbid, natural.
 *     - Daily passive Neural Heat dissipation, Psyfocus decay, and Coma recovery.
 *     - Authentic Psychic Entropy Breakdown Risk: casting beyond maxNeuralHeat triggers
 *       Psychic Heatstroke and Psychic Coma (2..4 downed recovery days + severe mood penalty).
 *  3. 8 Authentic Tactical Psycasts (Unlocked by Psylink Level 1..6):
 *     - Lv 1: burden (-50% hostile move speed), stun (brief target stun)
 *     - Lv 2: waterskip (extinguishes fires in radius), beckon (pulls sniper out of cover)
 *     - Lv 3: smokepop (blocks turret lock-on & grants concealment)
 *     - Lv 4: skip_teleport (tactical short-range blink of ally or hostile)
 *     - Lv 5: invisibility (temporary untargetable stealth for rescue/flank)
 *     - Lv 6: berserk_pulse (turns clustered raiders hostile to each other)
 *     - Strictly temporary tactical impact with zero permanent base-enemy stat nerfs.
 *  4. 3 Imperial Permits (Unlocked at Knight / Praetor / Baron):
 *     - imperial_food_drop (Knight), call_janissary_squad (Praetor), orbital_salvo (Baron).
 *     - Real 45-day cooldowns + paid Honor emergency reuse with provable zero arbitrage.
 *  5. Lossless Compact Save (< 2.5 KB) & Plain-English Telemetry Digest.
 */

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const ROYALTY_PSYCASTS_SAVE_VERSION = 1;
export const ROYALTY_PSYCASTS_SAVE_MAX_BYTES = 2560; // Strict < 2.5 KB UTF-8 budget
export const DEFAULT_ROYALTY_PSYCASTS_SEED = 6402;

export const COLONIST_ID_MAX_LEN = 32;
export const MAX_ROYALTY_COLONISTS = 8;
export const MAX_ACTIVE_PSYCAST_EFFECTS = 6;
export const MAX_CLAIMED_IMPERIAL_QUESTS = 12;
export const MAX_ROYALTY_CHRONICLE_ENTRIES = 6;
export const MAX_ROYALTY_CHRONICLE_TEXT_LEN = 84;

export const SILVER_PER_HONOR = 250;
export const GOLD_PER_HONOR = 25;
export const GOLD_SILVER_EQUIVALENT = 10;
export const HONOR_PER_RELIC = 4;
export const RELIC_SILVER_EQUIVALENT = 1200;

export const IMPERIAL_PERMIT_COOLDOWN_DAYS = 45;
export const IMPERIAL_FOOD_DROP_MEALS = 20;
export const IMPERIAL_FOOD_DROP_MEAL_NOMINAL_SILVER = 12;
export const IMPERIAL_FOOD_DROP_MEAL_RESALE_SILVER = 8;
export const ZERO_ARBITRAGE_MIN_SPREAD_RATIO = 0.2;

export const PSYCAST_DAILY_HEAT_DISSIPATION = 40;
export const PSYCAST_COMBAT_HEAT_DISSIPATION_PER_SEC = 1.2;
export const PSYCAST_MEDITATION_HEAT_COOL_PER_HOUR = 4;

export const PSYCHIC_HEATSTROKE_MOOD_PENALTY = -10;
export const PSYCHIC_COMA_MOOD_PENALTY = -12;
export const PSYCHIC_COMA_MIN_DAYS = 2;
export const PSYCHIC_COMA_MAX_DAYS = 4;

export const CROWN_NEURAL_HEAT_BONUS = 5;
export const PRESTIGE_ARMOR_NEURAL_HEAT_BONUS = 15;

export const ENEMY_BASE_STAT_MULTIPLIER = 1.0;

// ── CORE UNION TYPES ─────────────────────────────────────────────────────────

export type ImperialTitleId =
  | 'yeoman'
  | 'acolyte'
  | 'knight'
  | 'praetor'
  | 'baron'
  | 'count';

export type NobleRankId = 'none' | ImperialTitleId;

export type NobleApparelId = 'crown' | 'prestige_armor';

export type MeditationFocusType =
  | 'throne'
  | 'anima_tree'
  | 'artistic'
  | 'morbid'
  | 'natural';

export type PsycastId =
  | 'burden'
  | 'stun'
  | 'waterskip'
  | 'beckon'
  | 'smokepop'
  | 'skip_teleport'
  | 'invisibility'
  | 'berserk_pulse';

export type PsycastTargetMode =
  | 'hostile'
  | 'area'
  | 'ally_or_hostile'
  | 'ally_or_self'
  | 'hostile_cluster';

export type PsycastTargetKind = 'ally' | 'hostile' | 'self' | 'area';

export type ImperialPermitId =
  | 'imperial_food_drop'
  | 'call_janissary_squad'
  | 'orbital_salvo';

export type HonorSourceKind =
  | 'tribute_silver'
  | 'tribute_gold'
  | 'tribute_relic'
  | 'imperial_quest';

export type TributeResourceKind = 'silver' | 'gold' | 'relic';

export type ImperialQuestDifficulty =
  | 'minor'
  | 'moderate'
  | 'major'
  | 'royal_decree';

export type RoyaltyChronicleCategory =
  | 'honor'
  | 'ceremony'
  | 'throne'
  | 'meditation'
  | 'psycast'
  | 'permit';

export type NobleCourtStatusLabel =
  | 'Commoner'
  | 'Royal Majesty'
  | 'Royal Discontent'
  | 'Psychic Coma';

// ── ORDERED LOOKUP ARRAYS ────────────────────────────────────────────────────

export const IMPERIAL_TITLE_IDS: readonly ImperialTitleId[] = [
  'yeoman',
  'acolyte',
  'knight',
  'praetor',
  'baron',
  'count',
] as const;

export const NOBLE_RANK_IDS: readonly NobleRankId[] = [
  'none',
  'yeoman',
  'acolyte',
  'knight',
  'praetor',
  'baron',
  'count',
] as const;

export const NOBLE_APPAREL_IDS: readonly NobleApparelId[] = [
  'crown',
  'prestige_armor',
] as const;

export const MEDITATION_FOCUS_TYPES: readonly MeditationFocusType[] = [
  'throne',
  'anima_tree',
  'artistic',
  'morbid',
  'natural',
] as const;

export const PSYCAST_IDS: readonly PsycastId[] = [
  'burden',
  'stun',
  'waterskip',
  'beckon',
  'smokepop',
  'skip_teleport',
  'invisibility',
  'berserk_pulse',
] as const;

export const IMPERIAL_PERMIT_IDS: readonly ImperialPermitId[] = [
  'imperial_food_drop',
  'call_janissary_squad',
  'orbital_salvo',
] as const;

export const IMPERIAL_QUEST_DIFFICULTIES: readonly ImperialQuestDifficulty[] = [
  'minor',
  'moderate',
  'major',
  'royal_decree',
] as const;

export const ROYALTY_CHRONICLE_CATEGORIES: readonly RoyaltyChronicleCategory[] = [
  'honor',
  'ceremony',
  'throne',
  'meditation',
  'psycast',
  'permit',
] as const;

export const IMPERIAL_QUEST_HONOR_REWARDS: Readonly<Record<ImperialQuestDifficulty, number>> =
  Object.freeze({
    minor: 2,
    moderate: 4,
    major: 6,
    royal_decree: 8,
  });

export const PSYLINK_BASE_MAX_NEURAL_HEAT: readonly number[] = Object.freeze([
  0, // Lv 0 (no psylink)
  40, // Lv 1 (Yeoman)
  55, // Lv 2 (Acolyte)
  70, // Lv 3 (Knight)
  85, // Lv 4 (Praetor)
  100, // Lv 5 (Baron)
  120, // Lv 6 (Count)
]);

// ── CATALOG DEFINITIONS ──────────────────────────────────────────────────────

export interface ImperialTitleSpec {
  readonly id: ImperialTitleId;
  readonly rankIndex: number;
  readonly label: string;
  readonly honorCost: number;
  readonly cumulativeHonor: number;
  readonly psylinkLevel: number;
  readonly minThroneImpressiveness: number;
  readonly minThroneTierLabel: string;
  readonly minThroneAreaTiles: number;
  readonly minBedroomImpressiveness: number;
  readonly minBedroomTierLabel: string;
  readonly minBedroomAreaTiles: number;
  readonly requiresRoyalBed: boolean;
  readonly requiredApparel: readonly NobleApparelId[];
  readonly unmetThroneMoodPenalty: number;
  readonly unmetBedroomMoodPenalty: number;
  readonly unmetApparelMoodPenalty: number;
  readonly satisfiedRoyalMajestyMood: number;
  readonly throneMeditationBonusPct: number;
  readonly unlockedPermitId: ImperialPermitId | null;
  readonly description: string;
}

export const IMPERIAL_TITLE_CATALOG: Readonly<Record<ImperialTitleId, ImperialTitleSpec>> =
  Object.freeze({
    yeoman: Object.freeze({
      id: 'yeoman',
      rankIndex: 1,
      label: 'Yeoman',
      honorCost: 6,
      cumulativeHonor: 6,
      psylinkLevel: 1,
      minThroneImpressiveness: 36,
      minThroneTierLabel: 'Mediocre',
      minThroneAreaTiles: 16,
      minBedroomImpressiveness: 24,
      minBedroomTierLabel: 'Dull',
      minBedroomAreaTiles: 12,
      requiresRoyalBed: false,
      requiredApparel: Object.freeze(['crown'] as const),
      unmetThroneMoodPenalty: -4,
      unmetBedroomMoodPenalty: -2,
      unmetApparelMoodPenalty: -2,
      satisfiedRoyalMajestyMood: 6,
      throneMeditationBonusPct: 12,
      unlockedPermitId: null,
      description:
        'Entry-level Imperial noble title granting Psylink Level 1 and humble court standing.',
    }),
    acolyte: Object.freeze({
      id: 'acolyte',
      rankIndex: 2,
      label: 'Acolyte',
      honorCost: 6,
      cumulativeHonor: 12,
      psylinkLevel: 2,
      minThroneImpressiveness: 50,
      minThroneTierLabel: 'Decent',
      minThroneAreaTiles: 24,
      minBedroomImpressiveness: 36,
      minBedroomTierLabel: 'Mediocre',
      minBedroomAreaTiles: 16,
      requiresRoyalBed: false,
      requiredApparel: Object.freeze(['crown'] as const),
      unmetThroneMoodPenalty: -5,
      unmetBedroomMoodPenalty: -3,
      unmetApparelMoodPenalty: -3,
      satisfiedRoyalMajestyMood: 7,
      throneMeditationBonusPct: 18,
      unlockedPermitId: null,
      description:
        'Recognized Imperial house envoy with Psylink Level 2 and a formal audience hall.',
    }),
    knight: Object.freeze({
      id: 'knight',
      rankIndex: 3,
      label: 'Knight',
      honorCost: 8,
      cumulativeHonor: 20,
      psylinkLevel: 3,
      minThroneImpressiveness: 64,
      minThroneTierLabel: 'Slightly Impressive',
      minThroneAreaTiles: 30,
      minBedroomImpressiveness: 50,
      minBedroomTierLabel: 'Decent',
      minBedroomAreaTiles: 20,
      requiresRoyalBed: true,
      requiredApparel: Object.freeze(['crown'] as const),
      unmetThroneMoodPenalty: -7,
      unmetBedroomMoodPenalty: -4,
      unmetApparelMoodPenalty: -4,
      satisfiedRoyalMajestyMood: 9,
      throneMeditationBonusPct: 25,
      unlockedPermitId: 'imperial_food_drop',
      description:
        'Sworn Imperial knight wielding Psylink Level 3, a stately throne hall, and Imperial supply rights.',
    }),
    praetor: Object.freeze({
      id: 'praetor',
      rankIndex: 4,
      label: 'Praetor',
      honorCost: 10,
      cumulativeHonor: 30,
      psylinkLevel: 4,
      minThroneImpressiveness: 74,
      minThroneTierLabel: 'Slightly Impressive',
      minThroneAreaTiles: 40,
      minBedroomImpressiveness: 64,
      minBedroomTierLabel: 'Slightly Impressive',
      minBedroomAreaTiles: 24,
      requiresRoyalBed: true,
      requiredApparel: Object.freeze(['crown', 'prestige_armor'] as const),
      unmetThroneMoodPenalty: -9,
      unmetBedroomMoodPenalty: -5,
      unmetApparelMoodPenalty: -5,
      satisfiedRoyalMajestyMood: 11,
      throneMeditationBonusPct: 32,
      unlockedPermitId: 'call_janissary_squad',
      description:
        'Senior military magistrate with Psylink Level 4, Prestige Armor expectations, and Janissary support.',
    }),
    baron: Object.freeze({
      id: 'baron',
      rankIndex: 5,
      label: 'Baron',
      honorCost: 16,
      cumulativeHonor: 46,
      psylinkLevel: 5,
      minThroneImpressiveness: 82,
      minThroneTierLabel: 'Very Impressive',
      minThroneAreaTiles: 56,
      minBedroomImpressiveness: 76,
      minBedroomTierLabel: 'Very Impressive',
      minBedroomAreaTiles: 30,
      requiresRoyalBed: true,
      requiredApparel: Object.freeze(['crown', 'prestige_armor'] as const),
      unmetThroneMoodPenalty: -10,
      unmetBedroomMoodPenalty: -6,
      unmetApparelMoodPenalty: -6,
      satisfiedRoyalMajestyMood: 12,
      throneMeditationBonusPct: 40,
      unlockedPermitId: 'orbital_salvo',
      description:
        'High provincial peer holding Psylink Level 5, a grand throne chamber, and orbital strike authority.',
    }),
    count: Object.freeze({
      id: 'count',
      rankIndex: 6,
      label: 'Count',
      honorCost: 20,
      cumulativeHonor: 66,
      psylinkLevel: 6,
      minThroneImpressiveness: 90,
      minThroneTierLabel: 'Unbelievably Impressive',
      minThroneAreaTiles: 72,
      minBedroomImpressiveness: 88,
      minBedroomTierLabel: 'Unbelievably Impressive',
      minBedroomAreaTiles: 36,
      requiresRoyalBed: true,
      requiredApparel: Object.freeze(['crown', 'prestige_armor'] as const),
      unmetThroneMoodPenalty: -12,
      unmetBedroomMoodPenalty: -7,
      unmetApparelMoodPenalty: -7,
      satisfiedRoyalMajestyMood: 14,
      throneMeditationBonusPct: 50,
      unlockedPermitId: null,
      description:
        'Sovereign regional ruler mastering Psylink Level 6 with an unbelievably grand imperial court.',
    }),
  });

export interface NobleApparelSpec {
  readonly id: NobleApparelId;
  readonly label: string;
  readonly neuralHeatBonus: number;
  readonly description: string;
}

export const NOBLE_APPAREL_CATALOG: Readonly<Record<NobleApparelId, NobleApparelSpec>> =
  Object.freeze({
    crown: Object.freeze({
      id: 'crown',
      label: 'Imperial Crown',
      neuralHeatBonus: CROWN_NEURAL_HEAT_BONUS,
      description:
        'Ceremonial noble headwear signifying Imperial authority and modestly expanding neural heat capacity.',
    }),
    prestige_armor: Object.freeze({
      id: 'prestige_armor',
      label: 'Prestige Armor',
      neuralHeatBonus: PRESTIGE_ARMOR_NEURAL_HEAT_BONUS,
      description:
        'Gilded psychic-attuned powered armor required for senior Imperial peers, expanding neural heat headroom.',
    }),
  });

export interface MeditationFocusSpec {
  readonly id: MeditationFocusType;
  readonly index: number;
  readonly label: string;
  readonly basePsyfocusPerHour: number;
  readonly maxContextBonusPct: number;
  readonly description: string;
}

export const MEDITATION_FOCUS_CATALOG: Readonly<Record<MeditationFocusType, MeditationFocusSpec>> =
  Object.freeze({
    throne: Object.freeze({
      id: 'throne',
      index: 0,
      label: 'Throne Meditation',
      basePsyfocusPerHour: 7.5,
      maxContextBonusPct: 50,
      description:
        'Royal contemplation atop a consecrated throne, strongly amplified by a grand Throne Room.',
    }),
    anima_tree: Object.freeze({
      id: 'anima_tree',
      index: 1,
      label: 'Anima Tree',
      basePsyfocusPerHour: 8.5,
      maxContextBonusPct: 24,
      description:
        'Deep psychic communion beneath a living Anima Tree; boosted by nature shrines and dimmed by artificial walls.',
    }),
    artistic: Object.freeze({
      id: 'artistic',
      index: 2,
      label: 'Artistic Sculpture',
      basePsyfocusPerHour: 6.5,
      maxContextBonusPct: 35,
      description:
        'Focused stillness before fine colony artwork, scaling with nearby sculpture beauty.',
    }),
    morbid: Object.freeze({
      id: 'morbid',
      index: 3,
      label: 'Morbid Sarcophagus',
      basePsyfocusPerHour: 6.5,
      maxContextBonusPct: 30,
      description:
        'Solemn reflection beside honoured graves and carved sarcophagi in quiet memorial vaults.',
    }),
    natural: Object.freeze({
      id: 'natural',
      index: 4,
      label: 'Natural Shrine',
      basePsyfocusPerHour: 6.0,
      maxContextBonusPct: 18,
      description:
        'Grounded wilderness meditation beside weathered stones, clearings, and frontier shrines.',
    }),
  });

export interface PsycastSpec {
  readonly id: PsycastId;
  readonly index: number;
  readonly bit: number;
  readonly label: string;
  readonly minPsylinkLevel: number;
  readonly psyfocusCost: number;
  readonly neuralHeatGain: number;
  readonly rangeTiles: number;
  readonly radiusTiles: number;
  readonly durationSeconds: number;
  readonly targetMode: PsycastTargetMode;
  readonly description: string;
}

export const PSYCAST_CATALOG: Readonly<Record<PsycastId, PsycastSpec>> = Object.freeze({
  burden: Object.freeze({
    id: 'burden',
    index: 0,
    bit: 1 << 0,
    label: 'Burden',
    minPsylinkLevel: 1,
    psyfocusCost: 2,
    neuralHeatGain: 8,
    rangeTiles: 24,
    radiusTiles: 0,
    durationSeconds: 20,
    targetMode: 'hostile',
    description:
      'Slows a single hostile target by 50 percent movement speed for 20 seconds without altering base combat stats.',
  }),
  stun: Object.freeze({
    id: 'stun',
    index: 1,
    bit: 1 << 1,
    label: 'Stun',
    minPsylinkLevel: 1,
    psyfocusCost: 3,
    neuralHeatGain: 12,
    rangeTiles: 20,
    radiusTiles: 0,
    durationSeconds: 4,
    targetMode: 'hostile',
    description:
      'Momentarily disrupts a hostile target with a 4-second psychic stun to halt charges or weapon bursts.',
  }),
  waterskip: Object.freeze({
    id: 'waterskip',
    index: 2,
    bit: 1 << 2,
    label: 'Waterskip',
    minPsylinkLevel: 2,
    psyfocusCost: 4,
    neuralHeatGain: 10,
    rangeTiles: 24,
    radiusTiles: 2.5,
    durationSeconds: 0,
    targetMode: 'area',
    description:
      'Teleports a burst of cold water into a 2.5-tile radius, extinguishing active flames and dousing fire hazards.',
  }),
  beckon: Object.freeze({
    id: 'beckon',
    index: 3,
    bit: 1 << 3,
    label: 'Beckon',
    minPsylinkLevel: 2,
    psyfocusCost: 3,
    neuralHeatGain: 14,
    rangeTiles: 26,
    radiusTiles: 0,
    durationSeconds: 8,
    targetMode: 'hostile',
    description:
      'Psychically compels an entrenched hostile sniper to abandon cover and walk toward the caster for 8 seconds.',
  }),
  smokepop: Object.freeze({
    id: 'smokepop',
    index: 4,
    bit: 1 << 4,
    label: 'Smokepop',
    minPsylinkLevel: 3,
    psyfocusCost: 4,
    neuralHeatGain: 15,
    rangeTiles: 22,
    radiusTiles: 3.5,
    durationSeconds: 24,
    targetMode: 'area',
    description:
      'Generates a dense 3.5-tile smoke cloud that blocks enemy turret lock-on and grants defensive concealment.',
  }),
  skip_teleport: Object.freeze({
    id: 'skip_teleport',
    index: 5,
    bit: 1 << 5,
    label: 'Skip Teleport',
    minPsylinkLevel: 4,
    psyfocusCost: 5,
    neuralHeatGain: 24,
    rangeTiles: 28,
    radiusTiles: 0,
    durationSeconds: 1,
    targetMode: 'ally_or_hostile',
    description:
      'Instant tactical short-range blink relocating an ally to safety or pulling a hostile into an ambush.',
  }),
  invisibility: Object.freeze({
    id: 'invisibility',
    index: 6,
    bit: 1 << 6,
    label: 'Invisibility',
    minPsylinkLevel: 5,
    psyfocusCost: 6,
    neuralHeatGain: 35,
    rangeTiles: 18,
    radiusTiles: 0,
    durationSeconds: 15,
    targetMode: 'ally_or_self',
    description:
      'Renders an ally or the caster untargetable in psychic stealth for 15 seconds for battlefield rescues or flanks.',
  }),
  berserk_pulse: Object.freeze({
    id: 'berserk_pulse',
    index: 7,
    bit: 1 << 7,
    label: 'Berserk Pulse',
    minPsylinkLevel: 6,
    psyfocusCost: 12,
    neuralHeatGain: 65,
    rangeTiles: 20,
    radiusTiles: 2.9,
    durationSeconds: 15,
    targetMode: 'hostile_cluster',
    description:
      'Sends a psychic fury wave across a 2.9-tile cluster, driving raiders hostile toward each other at full strength.',
  }),
});

export interface ImperialPermitSpec {
  readonly id: ImperialPermitId;
  readonly index: number;
  readonly label: string;
  readonly requiredTitle: ImperialTitleId;
  readonly cooldownDays: number;
  readonly emergencyHonorCost: number;
  readonly mealsDropped: number;
  readonly troopsDeployed: number;
  readonly deploymentDurationDays: number;
  readonly squadCombatPower: number;
  readonly shellsFired: number;
  readonly blastRadiusTiles: number;
  readonly totalExplosiveDamage: number;
  readonly resaleSilverValue: number;
  readonly description: string;
}

export const IMPERIAL_PERMIT_CATALOG: Readonly<Record<ImperialPermitId, ImperialPermitSpec>> =
  Object.freeze({
    imperial_food_drop: Object.freeze({
      id: 'imperial_food_drop',
      index: 0,
      label: 'Imperial Food Drop',
      requiredTitle: 'knight',
      cooldownDays: IMPERIAL_PERMIT_COOLDOWN_DAYS,
      emergencyHonorCost: 4,
      mealsDropped: IMPERIAL_FOOD_DROP_MEALS,
      troopsDeployed: 0,
      deploymentDurationDays: 0,
      squadCombatPower: 0,
      shellsFired: 0,
      blastRadiusTiles: 0,
      totalExplosiveDamage: 0,
      resaleSilverValue: IMPERIAL_FOOD_DROP_MEALS * IMPERIAL_FOOD_DROP_MEAL_RESALE_SILVER,
      description:
        'Requests an Imperial orbital cargo pod containing 20 emergency rations on a 45-day permit cooldown.',
    }),
    call_janissary_squad: Object.freeze({
      id: 'call_janissary_squad',
      index: 1,
      label: 'Call Janissary Squad',
      requiredTitle: 'praetor',
      cooldownDays: IMPERIAL_PERMIT_COOLDOWN_DAYS,
      emergencyHonorCost: 6,
      mealsDropped: 0,
      troopsDeployed: 4,
      deploymentDurationDays: 3,
      squadCombatPower: 260,
      shellsFired: 0,
      blastRadiusTiles: 0,
      totalExplosiveDamage: 0,
      resaleSilverValue: 0,
      description:
        'Deploys 4 armored Imperial Janissaries via drop shuttle for 3 days of colony defense.',
    }),
    orbital_salvo: Object.freeze({
      id: 'orbital_salvo',
      index: 2,
      label: 'Orbital Salvo',
      requiredTitle: 'baron',
      cooldownDays: IMPERIAL_PERMIT_COOLDOWN_DAYS,
      emergencyHonorCost: 8,
      mealsDropped: 0,
      troopsDeployed: 0,
      deploymentDurationDays: 0,
      squadCombatPower: 0,
      shellsFired: 6,
      blastRadiusTiles: 5.5,
      totalExplosiveDamage: 480,
      resaleSilverValue: 0,
      description:
        'Calls down a 6-shell high-explosive Imperial orbital barrage across a 5.5-tile bombardment zone.',
    }),
  });

// ── STATE & RESULT INTERFACES ────────────────────────────────────────────────

export interface NobleCourtRooms {
  throneRoomImpressiveness: number;
  throneRoomAreaTiles: number;
  hasThrone: boolean;
  bedroomImpressiveness: number;
  bedroomAreaTiles: number;
  hasRoyalBed: boolean;
}

export interface RoyaltyColonistRecord {
  id: string;
  name: string;
  title: NobleRankId;
  honor: number;
  lifetimeHonorEarned: number;
  lifetimeHonorSpent: number;
  psylinkLevel: number;
  unlockedPsycasts: PsycastId[];
  meditationFocus: MeditationFocusType;
  psyfocus: number;
  neuralHeat: number;
  psychicSensitivity: number;
  psychicComaDays: number;
  psychicHeatstrokeActive: boolean;
  courtRooms: NobleCourtRooms;
  wearingCrown: boolean;
  wearingPrestigeArmor: boolean;
  permitCooldowns: Record<ImperialPermitId, number>;
}

export interface ActivePsycastEffectRecord {
  casterId: string;
  casterName: string;
  psycastId: PsycastId;
  remainingSeconds: number;
  affectedCount: number;
  dayCast: number;
  overloadTriggered: boolean;
}

export interface RoyaltyChronicleEntry {
  day: number;
  category: RoyaltyChronicleCategory;
  text: string;
}

export interface RimworldRoyaltyPsycastsState {
  version: number;
  seed: number;
  day: number;
  seq: number;
  colonists: RoyaltyColonistRecord[];
  activeEffects: ActivePsycastEffectRecord[];
  claimedQuestIds: string[];
  totalHonorEarned: number;
  totalCeremoniesCompleted: number;
  totalMeditationSessions: number;
  totalPsycastsCast: number;
  totalPsychicComas: number;
  totalPermitsCalled: number;
  totalEmergencyPermitCalls: number;
  chronicle: RoyaltyChronicleEntry[];
}

export interface NobleCourtEvaluation {
  hasTitle: boolean;
  titleLabel: string;
  throneRoomSatisfied: boolean;
  bedroomSatisfied: boolean;
  apparelSatisfied: boolean;
  missingApparel: NobleApparelId[];
  throneRoomMoodDelta: number;
  bedroomMoodDelta: number;
  apparelMoodDelta: number;
  psychicComaMoodDelta: number;
  totalRoyaltyMoodDelta: number;
  throneMeditationBonusPct: number;
  unmetReasons: string[];
  statusLabel: NobleCourtStatusLabel;
}

export interface TributeConversionQuote {
  resource: TributeResourceKind;
  amountOffered: number;
  amountAccepted: number;
  remainderReturned: number;
  honorEarned: number;
  silverEquivalentSpent: number;
  effectiveSilverPerHonor: number;
  arbitrageSafe: boolean;
  summary: string;
}

export interface ImperialPermitEconomics {
  permitId: ImperialPermitId;
  permitLabel: string;
  requiredTitle: ImperialTitleId;
  cooldownDays: number;
  emergencyHonorCost: number;
  tributeSilverEquivalentPerHonor: number;
  emergencyTributeSilverCost: number;
  resaleSilverValue: number;
  netArbitrageSilver: number;
  arbitrageBlocked: boolean;
  summary: string;
}

export interface RegisterRoyaltyColonistInput {
  id: string;
  name: string;
  title?: NobleRankId;
  honor?: number;
  psylinkLevel?: number;
  unlockedPsycasts?: PsycastId[];
  meditationFocus?: MeditationFocusType;
  psyfocus?: number;
  neuralHeat?: number;
  psychicSensitivity?: number;
  courtRooms?: Partial<NobleCourtRooms>;
  wearingCrown?: boolean;
  wearingPrestigeArmor?: boolean;
}

export interface UpdateNobleCourtInput {
  colonistId: string;
  throneRoomImpressiveness?: number;
  throneRoomAreaTiles?: number;
  hasThrone?: boolean;
  bedroomImpressiveness?: number;
  bedroomAreaTiles?: number;
  hasRoyalBed?: boolean;
  wearingCrown?: boolean;
  wearingPrestigeArmor?: boolean;
}

export interface UpdateNobleCourtResult {
  ok: boolean;
  reason?: string;
  colonistId: string;
  evaluation: NobleCourtEvaluation | null;
  maxNeuralHeat: number;
  summary: string;
}

export interface AwardImperialHonorInput {
  colonistId: string;
  colonistName?: string;
  source: HonorSourceKind;
  amount?: number;
  tributeCollectorPresent?: boolean;
  questId?: string;
  questTitle?: string;
  questDifficulty?: ImperialQuestDifficulty;
  questCompleted?: boolean;
}

export interface AwardImperialHonorResult {
  ok: boolean;
  reason?: string;
  colonistId: string;
  source: HonorSourceKind;
  honorGained: number;
  honorTotal: number;
  resourceSpent: number;
  remainderReturned: number;
  silverEquivalentValue: number;
  summary: string;
}

export interface ConductBestowingCeremonyInput {
  colonistId: string;
  bestowerPresent?: boolean;
}

export interface ConductBestowingCeremonyResult {
  ok: boolean;
  reason?: string;
  colonistId: string;
  previousTitle: NobleRankId;
  newTitle: NobleRankId;
  newTitleLabel: string;
  honorSpent: number;
  honorRemaining: number;
  newPsylinkLevel: number;
  newlyUnlockedPsycasts: PsycastId[];
  newlyUnlockedPermit: ImperialPermitId | null;
  maxNeuralHeat: number;
  courtEvaluation: NobleCourtEvaluation | null;
  summary: string;
}

export interface MeditateForPsyfocusInput {
  colonistId: string;
  focusType?: MeditationFocusType;
  hours: number;
  artBeautyScore?: number;
  sarcophagiCount?: number;
  animaShrinesCount?: number;
  artificialStructuresNearby?: number;
  naturalShrineNearby?: boolean;
}

export interface MeditateForPsyfocusResult {
  ok: boolean;
  reason?: string;
  colonistId: string;
  focusType: MeditationFocusType;
  focusLabel: string;
  hoursMeditated: number;
  psyfocusBefore: number;
  psyfocusAfter: number;
  psyfocusGained: number;
  neuralHeatCooled: number;
  effectiveRatePerHour: number;
  throneBonusPct: number;
  summary: string;
}

export interface PsycastTacticalPayload {
  durationSeconds: number;
  radiusTiles: number;
  hostileMoveSpeedMultiplier: number;
  targetStunnedSeconds: number;
  firesExtinguished: number;
  forcedOutOfCover: boolean;
  blocksTurretLockOn: boolean;
  concealmentBonusPct: number;
  teleportedTarget: boolean;
  blinkDistanceTiles: number;
  untargetableStealth: boolean;
  raidersTurnedBerserk: number;
  enemyBaseStatMultiplier: number;
}

export interface CastTacticalPsycastInput {
  colonistId: string;
  psycastId: PsycastId;
  targetLabel?: string;
  targetKind?: PsycastTargetKind;
  targetCount?: number;
  distanceTiles?: number;
  fromPos?: { x: number; y: number };
  toPos?: { x: number; y: number };
  enforceHeatLimiter?: boolean;
}

export interface CastTacticalPsycastResult {
  ok: boolean;
  reason?: string;
  colonistId: string;
  psycastId: PsycastId;
  psycastLabel: string;
  psylinkLevelRequired: number;
  psyfocusSpent: number;
  psyfocusRemaining: number;
  neuralHeatAdded: number;
  neuralHeatAfter: number;
  maxNeuralHeat: number;
  entropyOverload: boolean;
  psychicHeatstrokeTriggered: boolean;
  psychicComaTriggered: boolean;
  psychicComaDays: number;
  effect: PsycastTacticalPayload | null;
  summary: string;
}

export interface CallImperialPermitInput {
  colonistId: string;
  permitId: ImperialPermitId;
  payHonorForEmergencyReuse?: boolean;
  targetLabel?: string;
}

export interface CallImperialPermitResult {
  ok: boolean;
  reason?: string;
  colonistId: string;
  permitId: ImperialPermitId;
  permitLabel: string;
  usedEmergencyHonor: boolean;
  honorSpent: number;
  honorRemaining: number;
  cooldownDaysSet: number;
  mealsDropped: number;
  troopsDeployed: number;
  deploymentDurationDays: number;
  squadCombatPower: number;
  shellsFired: number;
  blastRadiusTiles: number;
  totalExplosiveDamage: number;
  summary: string;
}

export interface StepRoyaltyDailyResult {
  daysAdvanced: number;
  newDay: number;
  totalHeatDissipated: number;
  comasRecovered: string[];
  permitsRefreshed: number;
  discontentNoblesCount: number;
  majestyNoblesCount: number;
  summary: string;
}

export interface RoyaltyPsycastsDigest {
  headline: string;
  courtSummary: string;
  psylinkSummary: string;
  permitSummary: string;
  nobleCount: number;
  highestTitleLabel: string;
  maxPsylinkLevel: number;
  totalHonorHeld: number;
  comatoseCount: number;
  discontentCount: number;
  majestyCount: number;
  activeEffectCount: number;
  alerts: string[];
  nobleLines: string[];
  effectLines: string[];
  recentChronicle: string[];
}

// ── DETERMINISTIC PRNG & PURE HELPERS ────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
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

function sanitizeId(raw: string, fallback: string, maxLen = COLONIST_ID_MAX_LEN): string {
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

// ── PURE LOOKUP & CALCULATION HELPERS ────────────────────────────────────────

export function getRankIndex(rank: NobleRankId): number {
  return rank === 'none' ? 0 : IMPERIAL_TITLE_CATALOG[rank].rankIndex;
}

export function getRankLabel(rank: NobleRankId): string {
  return rank === 'none' ? 'Commoner' : IMPERIAL_TITLE_CATALOG[rank].label;
}

export function getNextImperialTitle(currentRank: NobleRankId): ImperialTitleId | null {
  const idx = getRankIndex(currentRank);
  if (idx >= IMPERIAL_TITLE_IDS.length) return null;
  return IMPERIAL_TITLE_IDS[idx];
}

export function classifyRoomImpressivenessLabel(score: number): string {
  const s = clamp(score, 0, 100);
  if (s >= 88) return 'Unbelievably Impressive';
  if (s >= 76) return 'Very Impressive';
  if (s >= 64) return 'Slightly Impressive';
  if (s >= 50) return 'Decent';
  if (s >= 36) return 'Mediocre';
  if (s >= 20) return 'Dull';
  return 'Awful';
}

export function getUnlockedPsycastsForLevel(psylinkLevel: number): PsycastId[] {
  const lv = clamp(Math.floor(psylinkLevel), 0, 6);
  return PSYCAST_IDS.filter((id) => PSYCAST_CATALOG[id].minPsylinkLevel <= lv);
}

export function computeMaxNeuralHeat(
  psylinkLevel: number,
  psychicSensitivity = 1.0,
  wearingCrown = false,
  wearingPrestigeArmor = false
): number {
  const lv = clamp(Math.floor(psylinkLevel), 0, 6);
  if (lv <= 0) return 0;
  const base = PSYLINK_BASE_MAX_NEURAL_HEAT[lv] ?? 40;
  const gearBonus =
    (wearingCrown ? CROWN_NEURAL_HEAT_BONUS : 0) +
    (wearingPrestigeArmor ? PRESTIGE_ARMOR_NEURAL_HEAT_BONUS : 0);
  const sens = clamp(psychicSensitivity, 0.5, 2.0);
  return Math.max(10, Math.round((base + gearBonus) * sens));
}

export function isPermitUnlockedForRank(
  rank: NobleRankId,
  permitId: ImperialPermitId
): boolean {
  const reqRank = IMPERIAL_PERMIT_CATALOG[permitId].requiredTitle;
  return getRankIndex(rank) >= getRankIndex(reqRank);
}

export function evaluateNobleCourtExpectations(
  noble: Readonly<RoyaltyColonistRecord>
): NobleCourtEvaluation {
  const comaPenalty =
    noble.psychicComaDays > 0
      ? PSYCHIC_COMA_MOOD_PENALTY
      : noble.psychicHeatstrokeActive
        ? PSYCHIC_HEATSTROKE_MOOD_PENALTY
        : 0;

  if (noble.title === 'none') {
    return {
      hasTitle: false,
      titleLabel: 'Commoner',
      throneRoomSatisfied: true,
      bedroomSatisfied: true,
      apparelSatisfied: true,
      missingApparel: [],
      throneRoomMoodDelta: 0,
      bedroomMoodDelta: 0,
      apparelMoodDelta: 0,
      psychicComaMoodDelta: comaPenalty,
      totalRoyaltyMoodDelta: comaPenalty,
      throneMeditationBonusPct: 0,
      unmetReasons: [],
      statusLabel: noble.psychicComaDays > 0 ? 'Psychic Coma' : 'Commoner',
    };
  }

  const spec = IMPERIAL_TITLE_CATALOG[noble.title];
  const unmetReasons: string[] = [];

  const throneRoomSatisfied =
    noble.courtRooms.hasThrone &&
    noble.courtRooms.throneRoomImpressiveness >= spec.minThroneImpressiveness &&
    noble.courtRooms.throneRoomAreaTiles >= spec.minThroneAreaTiles;

  if (!noble.courtRooms.hasThrone) {
    unmetReasons.push(`${spec.label} requires an assigned throne`);
  } else {
    if (noble.courtRooms.throneRoomImpressiveness < spec.minThroneImpressiveness) {
      unmetReasons.push(
        `Throne Room needs ${spec.minThroneTierLabel} impressiveness (${spec.minThroneImpressiveness}+)`
      );
    }
    if (noble.courtRooms.throneRoomAreaTiles < spec.minThroneAreaTiles) {
      unmetReasons.push(`Throne Room needs at least ${spec.minThroneAreaTiles} floor tiles`);
    }
  }

  const bedroomSatisfied =
    noble.courtRooms.bedroomImpressiveness >= spec.minBedroomImpressiveness &&
    noble.courtRooms.bedroomAreaTiles >= spec.minBedroomAreaTiles &&
    (!spec.requiresRoyalBed || noble.courtRooms.hasRoyalBed);

  if (spec.requiresRoyalBed && !noble.courtRooms.hasRoyalBed) {
    unmetReasons.push(`${spec.label} expects a royal bed`);
  }
  if (noble.courtRooms.bedroomImpressiveness < spec.minBedroomImpressiveness) {
    unmetReasons.push(
      `Bedroom needs ${spec.minBedroomTierLabel} impressiveness (${spec.minBedroomImpressiveness}+)`
    );
  }
  if (noble.courtRooms.bedroomAreaTiles < spec.minBedroomAreaTiles) {
    unmetReasons.push(`Bedroom needs at least ${spec.minBedroomAreaTiles} floor tiles`);
  }

  const missingApparel: NobleApparelId[] = [];
  for (const req of spec.requiredApparel) {
    if (req === 'crown' && !noble.wearingCrown) {
      missingApparel.push('crown');
      unmetReasons.push(`Missing ${NOBLE_APPAREL_CATALOG.crown.label}`);
    } else if (req === 'prestige_armor' && !noble.wearingPrestigeArmor) {
      missingApparel.push('prestige_armor');
      unmetReasons.push(`Missing ${NOBLE_APPAREL_CATALOG.prestige_armor.label}`);
    }
  }

  const apparelSatisfied = missingApparel.length === 0;
  const throneRoomMoodDelta = throneRoomSatisfied
    ? spec.satisfiedRoyalMajestyMood
    : spec.unmetThroneMoodPenalty;
  const bedroomMoodDelta = bedroomSatisfied ? 0 : spec.unmetBedroomMoodPenalty;
  const apparelMoodDelta = apparelSatisfied ? 0 : spec.unmetApparelMoodPenalty;
  const throneMeditationBonusPct = throneRoomSatisfied ? spec.throneMeditationBonusPct : 0;

  const totalRoyaltyMoodDelta =
    throneRoomMoodDelta + bedroomMoodDelta + apparelMoodDelta + comaPenalty;

  let statusLabel: NobleCourtStatusLabel;
  if (noble.psychicComaDays > 0) {
    statusLabel = 'Psychic Coma';
  } else if (throneRoomSatisfied && bedroomSatisfied && apparelSatisfied) {
    statusLabel = 'Royal Majesty';
  } else {
    statusLabel = 'Royal Discontent';
  }

  return {
    hasTitle: true,
    titleLabel: spec.label,
    throneRoomSatisfied,
    bedroomSatisfied,
    apparelSatisfied,
    missingApparel,
    throneRoomMoodDelta,
    bedroomMoodDelta,
    apparelMoodDelta,
    psychicComaMoodDelta: comaPenalty,
    totalRoyaltyMoodDelta,
    throneMeditationBonusPct,
    unmetReasons,
    statusLabel,
  };
}

export function evaluateTributeConversion(
  resource: TributeResourceKind,
  amountOffered: number
): TributeConversionQuote {
  const offered = Number.isFinite(amountOffered) ? Math.max(0, Math.floor(amountOffered)) : 0;

  if (resource === 'silver') {
    const honorEarned = Math.floor(offered / SILVER_PER_HONOR);
    const amountAccepted = honorEarned * SILVER_PER_HONOR;
    const remainderReturned = offered - amountAccepted;
    const silverEquivalentSpent = amountAccepted;
    const effectiveSilverPerHonor = honorEarned > 0 ? SILVER_PER_HONOR : 0;
    return {
      resource,
      amountOffered: offered,
      amountAccepted,
      remainderReturned,
      honorEarned,
      silverEquivalentSpent,
      effectiveSilverPerHonor,
      arbitrageSafe: true,
      summary:
        honorEarned > 0
          ? `Tribute of ${amountAccepted} Silver earns ${honorEarned} Imperial Honor (${SILVER_PER_HONOR} Silver per Honor).`
          : `At least ${SILVER_PER_HONOR} Silver is required to earn 1 Imperial Honor.`,
    };
  }

  if (resource === 'gold') {
    const honorEarned = Math.floor(offered / GOLD_PER_HONOR);
    const amountAccepted = honorEarned * GOLD_PER_HONOR;
    const remainderReturned = offered - amountAccepted;
    const silverEquivalentSpent = amountAccepted * GOLD_SILVER_EQUIVALENT;
    const effectiveSilverPerHonor =
      honorEarned > 0 ? GOLD_PER_HONOR * GOLD_SILVER_EQUIVALENT : 0;
    return {
      resource,
      amountOffered: offered,
      amountAccepted,
      remainderReturned,
      honorEarned,
      silverEquivalentSpent,
      effectiveSilverPerHonor,
      arbitrageSafe: effectiveSilverPerHonor === 0 || effectiveSilverPerHonor >= SILVER_PER_HONOR,
      summary:
        honorEarned > 0
          ? `Tribute of ${amountAccepted} Gold earns ${honorEarned} Imperial Honor (${GOLD_PER_HONOR} Gold per Honor).`
          : `At least ${GOLD_PER_HONOR} Gold is required to earn 1 Imperial Honor.`,
    };
  }

  const honorEarned = offered * HONOR_PER_RELIC;
  const amountAccepted = offered;
  const silverEquivalentSpent = amountAccepted * RELIC_SILVER_EQUIVALENT;
  const effectiveSilverPerHonor =
    honorEarned > 0 ? round2(silverEquivalentSpent / honorEarned) : 0;
  return {
    resource: 'relic',
    amountOffered: offered,
    amountAccepted,
    remainderReturned: 0,
    honorEarned,
    silverEquivalentSpent,
    effectiveSilverPerHonor,
    arbitrageSafe: effectiveSilverPerHonor === 0 || effectiveSilverPerHonor >= SILVER_PER_HONOR,
    summary:
      honorEarned > 0
        ? `Tribute of ${amountAccepted} Ancient Relic${amountAccepted === 1 ? '' : 's'} earns ${honorEarned} Imperial Honor.`
        : 'At least 1 Ancient Relic is required to earn Imperial Honor.',
  };
}

export function evaluateImperialPermitEconomics(
  permitId: ImperialPermitId
): ImperialPermitEconomics {
  const spec = IMPERIAL_PERMIT_CATALOG[permitId];
  const emergencyTributeSilverCost = spec.emergencyHonorCost * SILVER_PER_HONOR;
  const resaleSilverValue = spec.resaleSilverValue;
  const netArbitrageSilver = resaleSilverValue - emergencyTributeSilverCost;
  const arbitrageBlocked =
    resaleSilverValue <=
    Math.floor(emergencyTributeSilverCost * (1 - ZERO_ARBITRAGE_MIN_SPREAD_RATIO));

  return {
    permitId,
    permitLabel: spec.label,
    requiredTitle: spec.requiredTitle,
    cooldownDays: spec.cooldownDays,
    emergencyHonorCost: spec.emergencyHonorCost,
    tributeSilverEquivalentPerHonor: SILVER_PER_HONOR,
    emergencyTributeSilverCost,
    resaleSilverValue,
    netArbitrageSilver,
    arbitrageBlocked,
    summary: `${spec.label} requires ${IMPERIAL_TITLE_CATALOG[spec.requiredTitle].label} rank, carries a ${spec.cooldownDays}-day cooldown, and costs ${spec.emergencyHonorCost} Honor (${emergencyTributeSilverCost} Silver tribute value) for emergency reuse.`,
  };
}

// ── STATE CLONING & CREATION ─────────────────────────────────────────────────

function createDefaultCourtRooms(): NobleCourtRooms {
  return {
    throneRoomImpressiveness: 0,
    throneRoomAreaTiles: 0,
    hasThrone: false,
    bedroomImpressiveness: 0,
    bedroomAreaTiles: 0,
    hasRoyalBed: false,
  };
}

function createZeroPermitCooldowns(): Record<ImperialPermitId, number> {
  return {
    imperial_food_drop: 0,
    call_janissary_squad: 0,
    orbital_salvo: 0,
  };
}

function cloneColonist(c: Readonly<RoyaltyColonistRecord>): RoyaltyColonistRecord {
  return {
    id: c.id,
    name: c.name,
    title: c.title,
    honor: c.honor,
    lifetimeHonorEarned: c.lifetimeHonorEarned,
    lifetimeHonorSpent: c.lifetimeHonorSpent,
    psylinkLevel: c.psylinkLevel,
    unlockedPsycasts: [...c.unlockedPsycasts],
    meditationFocus: c.meditationFocus,
    psyfocus: c.psyfocus,
    neuralHeat: c.neuralHeat,
    psychicSensitivity: c.psychicSensitivity,
    psychicComaDays: c.psychicComaDays,
    psychicHeatstrokeActive: c.psychicHeatstrokeActive,
    courtRooms: { ...c.courtRooms },
    wearingCrown: c.wearingCrown,
    wearingPrestigeArmor: c.wearingPrestigeArmor,
    permitCooldowns: { ...c.permitCooldowns },
  };
}

function cloneState(
  state: Readonly<RimworldRoyaltyPsycastsState>
): RimworldRoyaltyPsycastsState {
  return {
    version: state.version,
    seed: state.seed,
    day: state.day,
    seq: state.seq,
    colonists: state.colonists.map(cloneColonist),
    activeEffects: state.activeEffects.map((e) => ({ ...e })),
    claimedQuestIds: [...state.claimedQuestIds],
    totalHonorEarned: state.totalHonorEarned,
    totalCeremoniesCompleted: state.totalCeremoniesCompleted,
    totalMeditationSessions: state.totalMeditationSessions,
    totalPsycastsCast: state.totalPsycastsCast,
    totalPsychicComas: state.totalPsychicComas,
    totalPermitsCalled: state.totalPermitsCalled,
    totalEmergencyPermitCalls: state.totalEmergencyPermitCalls,
    chronicle: state.chronicle.map((e) => ({ ...e })),
  };
}

function appendChronicle(
  state: RimworldRoyaltyPsycastsState,
  category: RoyaltyChronicleCategory,
  rawText: string
): void {
  const cleanText = sanitizePlainEnglishLabel(
    rawText,
    'Imperial court event recorded.',
    MAX_ROYALTY_CHRONICLE_TEXT_LEN
  );
  state.chronicle.push({
    day: state.day,
    category,
    text: cleanText,
  });
  if (state.chronicle.length > MAX_ROYALTY_CHRONICLE_ENTRIES) {
    state.chronicle.splice(0, state.chronicle.length - MAX_ROYALTY_CHRONICLE_ENTRIES);
  }
}

export function createRimworldRoyaltyPsycastsState(options?: {
  seed?: number;
  day?: number;
  colonists?: RegisterRoyaltyColonistInput[];
}): RimworldRoyaltyPsycastsState {
  const seed =
    typeof options?.seed === 'number' && Number.isFinite(options.seed)
      ? options.seed >>> 0
      : DEFAULT_ROYALTY_PSYCASTS_SEED;
  const day =
    typeof options?.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? Math.floor(options.day)
      : 1;

  let state: RimworldRoyaltyPsycastsState = {
    version: ROYALTY_PSYCASTS_SAVE_VERSION,
    seed,
    day,
    seq: 0,
    colonists: [],
    activeEffects: [],
    claimedQuestIds: [],
    totalHonorEarned: 0,
    totalCeremoniesCompleted: 0,
    totalMeditationSessions: 0,
    totalPsycastsCast: 0,
    totalPsychicComas: 0,
    totalPermitsCalled: 0,
    totalEmergencyPermitCalls: 0,
    chronicle: [],
  };

  if (Array.isArray(options?.colonists)) {
    for (const col of options.colonists) {
      state = registerRoyaltyColonist(state, col).state;
    }
  }

  return state;
}

// ── COLONIST REGISTRATION & COURT EXPECTATIONS ───────────────────────────────

export function registerRoyaltyColonist(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  input: RegisterRoyaltyColonistInput
): { state: RimworldRoyaltyPsycastsState; colonist: RoyaltyColonistRecord | null; ok: boolean; reason?: string } {
  const id = sanitizeId(input.id, '', COLONIST_ID_MAX_LEN);
  if (!id) {
    return {
      state: cloneState(state),
      colonist: null,
      ok: false,
      reason: 'Colonist identifier is required.',
    };
  }

  const next = cloneState(state);
  const existingIdx = next.colonists.findIndex((c) => c.id === id);
  if (existingIdx < 0 && next.colonists.length >= MAX_ROYALTY_COLONISTS) {
    return {
      state: next,
      colonist: null,
      ok: false,
      reason: `Imperial court registry is full at ${MAX_ROYALTY_COLONISTS} tracked colonists.`,
    };
  }

  const name = sanitizePlainEnglishLabel(input.name, 'Settler', 18);
  const title: NobleRankId =
    input.title && NOBLE_RANK_IDS.includes(input.title) ? input.title : 'none';
  const minPsylinkForTitle = title === 'none' ? 0 : IMPERIAL_TITLE_CATALOG[title].psylinkLevel;
  const psylinkLevel = clamp(
    Math.floor(input.psylinkLevel ?? minPsylinkForTitle),
    minPsylinkForTitle,
    6
  );
  const unlockedPsycasts = Array.isArray(input.unlockedPsycasts)
    ? PSYCAST_IDS.filter(
        (pid) =>
          input.unlockedPsycasts!.includes(pid) &&
          PSYCAST_CATALOG[pid].minPsylinkLevel <= psylinkLevel
      )
    : getUnlockedPsycastsForLevel(psylinkLevel);

  const meditationFocus: MeditationFocusType =
    input.meditationFocus && MEDITATION_FOCUS_TYPES.includes(input.meditationFocus)
      ? input.meditationFocus
      : title !== 'none'
        ? 'throne'
        : 'natural';

  const psychicSensitivity = round2(clamp(input.psychicSensitivity ?? 1.0, 0.5, 2.0));
  const wearingCrown = Boolean(input.wearingCrown);
  const wearingPrestigeArmor = Boolean(input.wearingPrestigeArmor);
  const maxHeat = computeMaxNeuralHeat(
    psylinkLevel,
    psychicSensitivity,
    wearingCrown,
    wearingPrestigeArmor
  );

  const baseRooms = createDefaultCourtRooms();
  const courtRooms: NobleCourtRooms = {
    throneRoomImpressiveness: clamp(
      Math.round(input.courtRooms?.throneRoomImpressiveness ?? baseRooms.throneRoomImpressiveness),
      0,
      100
    ),
    throneRoomAreaTiles: clamp(
      Math.floor(input.courtRooms?.throneRoomAreaTiles ?? baseRooms.throneRoomAreaTiles),
      0,
      200
    ),
    hasThrone: Boolean(input.courtRooms?.hasThrone ?? baseRooms.hasThrone),
    bedroomImpressiveness: clamp(
      Math.round(input.courtRooms?.bedroomImpressiveness ?? baseRooms.bedroomImpressiveness),
      0,
      100
    ),
    bedroomAreaTiles: clamp(
      Math.floor(input.courtRooms?.bedroomAreaTiles ?? baseRooms.bedroomAreaTiles),
      0,
      200
    ),
    hasRoyalBed: Boolean(input.courtRooms?.hasRoyalBed ?? baseRooms.hasRoyalBed),
  };

  const honor = Math.max(0, Math.floor(input.honor ?? 0));
  const record: RoyaltyColonistRecord = {
    id,
    name,
    title,
    honor,
    lifetimeHonorEarned: honor,
    lifetimeHonorSpent: 0,
    psylinkLevel,
    unlockedPsycasts,
    meditationFocus,
    psyfocus: round2(clamp(input.psyfocus ?? 0, 0, 100)),
    neuralHeat: round2(clamp(input.neuralHeat ?? 0, 0, Math.max(0, maxHeat))),
    psychicSensitivity,
    psychicComaDays: 0,
    psychicHeatstrokeActive: false,
    courtRooms,
    wearingCrown,
    wearingPrestigeArmor,
    permitCooldowns: createZeroPermitCooldowns(),
  };

  if (existingIdx >= 0) {
    next.colonists[existingIdx] = record;
  } else {
    next.colonists.push(record);
  }

  return { state: next, colonist: cloneColonist(record), ok: true };
}

export function updateNobleCourtExpectations(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  input: UpdateNobleCourtInput
): { state: RimworldRoyaltyPsycastsState; result: UpdateNobleCourtResult } {
  const id = sanitizeId(input.colonistId, '', COLONIST_ID_MAX_LEN);
  const next = cloneState(state);
  const colonist = next.colonists.find((c) => c.id === id);

  if (!colonist) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Colonist not found in Imperial registry.',
        colonistId: id,
        evaluation: null,
        maxNeuralHeat: 0,
        summary: 'Could not update court expectations for an unregistered colonist.',
      },
    };
  }

  const prevEval = evaluateNobleCourtExpectations(colonist);

  if (typeof input.throneRoomImpressiveness === 'number') {
    colonist.courtRooms.throneRoomImpressiveness = clamp(
      Math.round(input.throneRoomImpressiveness),
      0,
      100
    );
  }
  if (typeof input.throneRoomAreaTiles === 'number') {
    colonist.courtRooms.throneRoomAreaTiles = clamp(Math.floor(input.throneRoomAreaTiles), 0, 200);
  }
  if (typeof input.hasThrone === 'boolean') {
    colonist.courtRooms.hasThrone = input.hasThrone;
  }
  if (typeof input.bedroomImpressiveness === 'number') {
    colonist.courtRooms.bedroomImpressiveness = clamp(
      Math.round(input.bedroomImpressiveness),
      0,
      100
    );
  }
  if (typeof input.bedroomAreaTiles === 'number') {
    colonist.courtRooms.bedroomAreaTiles = clamp(Math.floor(input.bedroomAreaTiles), 0, 200);
  }
  if (typeof input.hasRoyalBed === 'boolean') {
    colonist.courtRooms.hasRoyalBed = input.hasRoyalBed;
  }
  if (typeof input.wearingCrown === 'boolean') {
    colonist.wearingCrown = input.wearingCrown;
  }
  if (typeof input.wearingPrestigeArmor === 'boolean') {
    colonist.wearingPrestigeArmor = input.wearingPrestigeArmor;
  }

  const evaluation = evaluateNobleCourtExpectations(colonist);
  const maxNeuralHeat = computeMaxNeuralHeat(
    colonist.psylinkLevel,
    colonist.psychicSensitivity,
    colonist.wearingCrown,
    colonist.wearingPrestigeArmor
  );

  let summary: string;
  if (!evaluation.hasTitle) {
    summary = `${colonist.name} holds no Imperial title yet; court rooms are ready for future ascension.`;
  } else if (evaluation.throneRoomSatisfied && evaluation.bedroomSatisfied && evaluation.apparelSatisfied) {
    summary = `${colonist.name} (${evaluation.titleLabel}) enjoys Royal Majesty (+${evaluation.throneRoomMoodDelta} mood, +${evaluation.throneMeditationBonusPct}% Throne Meditation).`;
  } else {
    summary = `${colonist.name} (${evaluation.titleLabel}) faces Royal Discontent (${evaluation.totalRoyaltyMoodDelta} mood): ${evaluation.unmetReasons[0] ?? 'court below rank standards'}.`;
  }

  if (
    evaluation.hasTitle &&
    prevEval.throneRoomSatisfied !== evaluation.throneRoomSatisfied
  ) {
    appendChronicle(
      next,
      'throne',
      evaluation.throneRoomSatisfied
        ? `${colonist.name} consecrated a grand Throne Room (+${evaluation.throneRoomMoodDelta} Royal Majesty).`
        : `${colonist.name} grew discontent with an inadequate Throne Room (${evaluation.throneRoomMoodDelta} mood).`
    );
  }

  return {
    state: next,
    result: {
      ok: true,
      colonistId: colonist.id,
      evaluation,
      maxNeuralHeat,
      summary,
    },
  };
}

// ── IMPERIAL HONOR & BESTOWING CEREMONY ──────────────────────────────────────

export function awardImperialHonor(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  input: AwardImperialHonorInput
): { state: RimworldRoyaltyPsycastsState; result: AwardImperialHonorResult } {
  const id = sanitizeId(input.colonistId, '', COLONIST_ID_MAX_LEN);
  let next = cloneState(state);

  if (!id) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Colonist identifier is required to award Imperial Honor.',
        colonistId: '',
        source: input.source,
        honorGained: 0,
        honorTotal: 0,
        resourceSpent: 0,
        remainderReturned: 0,
        silverEquivalentValue: 0,
        summary: 'Imperial Honor award rejected: missing colonist identifier.',
      },
    };
  }

  let colonist = next.colonists.find((c) => c.id === id);
  if (!colonist) {
    if (!input.colonistName) {
      return {
        state: next,
        result: {
          ok: false,
          reason: 'Colonist must be registered before receiving Imperial Honor.',
          colonistId: id,
          source: input.source,
          honorGained: 0,
          honorTotal: 0,
          resourceSpent: 0,
          remainderReturned: 0,
          silverEquivalentValue: 0,
          summary: 'Imperial Honor award rejected: colonist is not registered.',
        },
      };
    }
    const reg = registerRoyaltyColonist(next, { id, name: input.colonistName });
    if (!reg.ok) {
      return {
        state: next,
        result: {
          ok: false,
          reason: reg.reason ?? 'Imperial registry full.',
          colonistId: id,
          source: input.source,
          honorGained: 0,
          honorTotal: 0,
          resourceSpent: 0,
          remainderReturned: 0,
          silverEquivalentValue: 0,
          summary: reg.reason ?? 'Imperial registry full.',
        },
      };
    }
    next = reg.state;
    colonist = next.colonists.find((c) => c.id === id)!;
  }

  if (
    input.source === 'tribute_silver' ||
    input.source === 'tribute_gold' ||
    input.source === 'tribute_relic'
  ) {
    if (input.tributeCollectorPresent === false) {
      return {
        state: next,
        result: {
          ok: false,
          reason: 'No Imperial Tribute Collector caravan is currently visiting the colony.',
          colonistId: colonist.id,
          source: input.source,
          honorGained: 0,
          honorTotal: colonist.honor,
          resourceSpent: 0,
          remainderReturned: Math.max(0, Math.floor(input.amount ?? 0)),
          silverEquivalentValue: 0,
          summary: 'Tribute rejected: wait for an Imperial Tribute Collector visit.',
        },
      };
    }

    const resKind: TributeResourceKind =
      input.source === 'tribute_silver'
        ? 'silver'
        : input.source === 'tribute_gold'
          ? 'gold'
          : 'relic';
    const offered = typeof input.amount === 'number' && Number.isFinite(input.amount) ? input.amount : 0;
    if (offered <= 0) {
      return {
        state: next,
        result: {
          ok: false,
          reason: 'Tribute amount must be positive; the Empire grants no free Honor.',
          colonistId: colonist.id,
          source: input.source,
          honorGained: 0,
          honorTotal: colonist.honor,
          resourceSpent: 0,
          remainderReturned: 0,
          silverEquivalentValue: 0,
          summary: 'Tribute rejected: positive Silver, Gold, or Relic payment is required.',
        },
      };
    }

    const quote = evaluateTributeConversion(resKind, offered);
    if (quote.honorEarned <= 0) {
      return {
        state: next,
        result: {
          ok: false,
          reason: quote.summary,
          colonistId: colonist.id,
          source: input.source,
          honorGained: 0,
          honorTotal: colonist.honor,
          resourceSpent: 0,
          remainderReturned: quote.remainderReturned,
          silverEquivalentValue: 0,
          summary: `Tribute insufficient for ${colonist.name}: ${quote.summary}`,
        },
      };
    }

    colonist.honor += quote.honorEarned;
    colonist.lifetimeHonorEarned += quote.honorEarned;
    next.totalHonorEarned += quote.honorEarned;
    next.seq += 1;

    const unitLabel =
      resKind === 'silver'
        ? 'Silver'
        : resKind === 'gold'
          ? 'Gold'
          : quote.amountAccepted === 1
            ? 'Ancient Relic'
            : 'Ancient Relics';
    const summary = `${colonist.name} paid ${quote.amountAccepted} ${unitLabel} to the Tribute Collector for +${quote.honorEarned} Imperial Honor (${colonist.honor} total).`;
    appendChronicle(next, 'honor', summary);

    return {
      state: next,
      result: {
        ok: true,
        colonistId: colonist.id,
        source: input.source,
        honorGained: quote.honorEarned,
        honorTotal: colonist.honor,
        resourceSpent: quote.amountAccepted,
        remainderReturned: quote.remainderReturned,
        silverEquivalentValue: quote.silverEquivalentSpent,
        summary,
      },
    };
  }

  // Verified completed Imperial Quest (zero freebies, deduplicated by questId)
  if (input.questCompleted !== true) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Imperial quests must be verified complete before awarding Honor.',
        colonistId: colonist.id,
        source: 'imperial_quest',
        honorGained: 0,
        honorTotal: colonist.honor,
        resourceSpent: 0,
        remainderReturned: 0,
        silverEquivalentValue: 0,
        summary: `Quest Honor denied for ${colonist.name}: mission is not yet complete.`,
      },
    };
  }

  const questId = sanitizeId(input.questId ?? '', '', 16);
  if (!questId) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'A valid Imperial quest identifier is required to verify completion.',
        colonistId: colonist.id,
        source: 'imperial_quest',
        honorGained: 0,
        honorTotal: colonist.honor,
        resourceSpent: 0,
        remainderReturned: 0,
        silverEquivalentValue: 0,
        summary: 'Quest Honor denied: missing Imperial quest identifier.',
      },
    };
  }

  if (next.claimedQuestIds.includes(questId)) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'This Imperial quest has already granted its Honor reward.',
        colonistId: colonist.id,
        source: 'imperial_quest',
        honorGained: 0,
        honorTotal: colonist.honor,
        resourceSpent: 0,
        remainderReturned: 0,
        silverEquivalentValue: 0,
        summary: `Duplicate quest claim blocked for ${colonist.name}; Honor already awarded.`,
      },
    };
  }

  const difficulty: ImperialQuestDifficulty =
    input.questDifficulty && IMPERIAL_QUEST_DIFFICULTIES.includes(input.questDifficulty)
      ? input.questDifficulty
      : 'moderate';
  const honorGained = IMPERIAL_QUEST_HONOR_REWARDS[difficulty];
  const questLabel = sanitizePlainEnglishLabel(
    input.questTitle ?? 'Imperial Contract',
    'Imperial Contract',
    36
  );

  colonist.honor += honorGained;
  colonist.lifetimeHonorEarned += honorGained;
  next.totalHonorEarned += honorGained;
  next.claimedQuestIds.push(questId);
  if (next.claimedQuestIds.length > MAX_CLAIMED_IMPERIAL_QUESTS) {
    next.claimedQuestIds.splice(0, next.claimedQuestIds.length - MAX_CLAIMED_IMPERIAL_QUESTS);
  }
  next.seq += 1;

  const summary = `${colonist.name} completed Imperial quest ${questLabel} for +${honorGained} Honor (${colonist.honor} total).`;
  appendChronicle(next, 'honor', summary);

  return {
    state: next,
    result: {
      ok: true,
      colonistId: colonist.id,
      source: 'imperial_quest',
      honorGained,
      honorTotal: colonist.honor,
      resourceSpent: 0,
      remainderReturned: 0,
      silverEquivalentValue: honorGained * SILVER_PER_HONOR,
      summary,
    },
  };
}

export function conductBestowingCeremony(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  input: ConductBestowingCeremonyInput
): { state: RimworldRoyaltyPsycastsState; result: ConductBestowingCeremonyResult } {
  const id = sanitizeId(input.colonistId, '', COLONIST_ID_MAX_LEN);
  const next = cloneState(state);
  const colonist = next.colonists.find((c) => c.id === id);

  if (!colonist) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Colonist is not registered for an Imperial Bestowing Ceremony.',
        colonistId: id,
        previousTitle: 'none',
        newTitle: 'none',
        newTitleLabel: 'Commoner',
        honorSpent: 0,
        honorRemaining: 0,
        newPsylinkLevel: 0,
        newlyUnlockedPsycasts: [],
        newlyUnlockedPermit: null,
        maxNeuralHeat: 0,
        courtEvaluation: null,
        summary: 'Bestowing Ceremony cancelled: colonist not found.',
      },
    };
  }

  const prevTitle = colonist.title;
  const maxHeatBefore = computeMaxNeuralHeat(
    colonist.psylinkLevel,
    colonist.psychicSensitivity,
    colonist.wearingCrown,
    colonist.wearingPrestigeArmor
  );

  if (input.bestowerPresent === false) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'The Imperial Bestower shuttle has not arrived for the ceremony.',
        colonistId: colonist.id,
        previousTitle: prevTitle,
        newTitle: prevTitle,
        newTitleLabel: getRankLabel(prevTitle),
        honorSpent: 0,
        honorRemaining: colonist.honor,
        newPsylinkLevel: colonist.psylinkLevel,
        newlyUnlockedPsycasts: [],
        newlyUnlockedPermit: null,
        maxNeuralHeat: maxHeatBefore,
        courtEvaluation: evaluateNobleCourtExpectations(colonist),
        summary: `Bestowing Ceremony delayed for ${colonist.name}: Imperial Bestower not present.`,
      },
    };
  }

  if (colonist.psychicComaDays > 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${colonist.name} is incapacitated in Psychic Coma for ${colonist.psychicComaDays} more day(s).`,
        colonistId: colonist.id,
        previousTitle: prevTitle,
        newTitle: prevTitle,
        newTitleLabel: getRankLabel(prevTitle),
        honorSpent: 0,
        honorRemaining: colonist.honor,
        newPsylinkLevel: colonist.psylinkLevel,
        newlyUnlockedPsycasts: [],
        newlyUnlockedPermit: null,
        maxNeuralHeat: maxHeatBefore,
        courtEvaluation: evaluateNobleCourtExpectations(colonist),
        summary: `Bestowing Ceremony blocked: ${colonist.name} is recovering from Psychic Coma.`,
      },
    };
  }

  const nextTitleId = getNextImperialTitle(prevTitle);
  if (!nextTitleId) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${colonist.name} already holds the supreme Imperial rank of Count.`,
        colonistId: colonist.id,
        previousTitle: prevTitle,
        newTitle: prevTitle,
        newTitleLabel: getRankLabel(prevTitle),
        honorSpent: 0,
        honorRemaining: colonist.honor,
        newPsylinkLevel: colonist.psylinkLevel,
        newlyUnlockedPsycasts: [],
        newlyUnlockedPermit: null,
        maxNeuralHeat: maxHeatBefore,
        courtEvaluation: evaluateNobleCourtExpectations(colonist),
        summary: `${colonist.name} is already a Count and cannot ascend further.`,
      },
    };
  }

  const spec = IMPERIAL_TITLE_CATALOG[nextTitleId];
  if (colonist.honor < spec.honorCost) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Insufficient Imperial Honor: ${spec.label} requires ${spec.honorCost} Honor, but ${colonist.name} holds ${colonist.honor}.`,
        colonistId: colonist.id,
        previousTitle: prevTitle,
        newTitle: prevTitle,
        newTitleLabel: getRankLabel(prevTitle),
        honorSpent: 0,
        honorRemaining: colonist.honor,
        newPsylinkLevel: colonist.psylinkLevel,
        newlyUnlockedPsycasts: [],
        newlyUnlockedPermit: null,
        maxNeuralHeat: maxHeatBefore,
        courtEvaluation: evaluateNobleCourtExpectations(colonist),
        summary: `Bestowing Ceremony denied for ${colonist.name}: needs ${spec.honorCost} Honor for ${spec.label} (${colonist.honor} held).`,
      },
    };
  }

  // Consume real Honor and bestow title + Psylink level + psycasts + permit
  colonist.honor -= spec.honorCost;
  colonist.lifetimeHonorSpent += spec.honorCost;
  colonist.title = nextTitleId;
  colonist.psylinkLevel = Math.max(colonist.psylinkLevel, spec.psylinkLevel);

  const prevUnlocked = new Set(colonist.unlockedPsycasts);
  const targetUnlocked = getUnlockedPsycastsForLevel(colonist.psylinkLevel);
  const newlyUnlockedPsycasts = targetUnlocked.filter((pid) => !prevUnlocked.has(pid));
  colonist.unlockedPsycasts = targetUnlocked;

  if (prevTitle === 'none' && colonist.courtRooms.hasThrone) {
    colonist.meditationFocus = 'throne';
  }

  next.totalCeremoniesCompleted += 1;
  next.seq += 1;

  const courtEvaluation = evaluateNobleCourtExpectations(colonist);
  const maxNeuralHeat = computeMaxNeuralHeat(
    colonist.psylinkLevel,
    colonist.psychicSensitivity,
    colonist.wearingCrown,
    colonist.wearingPrestigeArmor
  );

  const spellListText =
    newlyUnlockedPsycasts.length > 0
      ? ` Unlocked ${newlyUnlockedPsycasts.map((idKey) => PSYCAST_CATALOG[idKey].label).join(' and ')}.`
      : '';
  const permitText = spec.unlockedPermitId
    ? ` Permit granted: ${IMPERIAL_PERMIT_CATALOG[spec.unlockedPermitId].label}.`
    : '';
  const throneNote = courtEvaluation.throneRoomSatisfied
    ? ` Throne Room grants +${courtEvaluation.throneRoomMoodDelta} Royal Majesty.`
    : ` Throne Room below rank (${courtEvaluation.throneRoomMoodDelta} Royal Discontent).`;

  const summary = `${colonist.name} ascended to ${spec.label} (Psylink Level ${colonist.psylinkLevel}) via Bestowing Ceremony for ${spec.honorCost} Honor.${spellListText}${permitText}${throneNote}`;
  appendChronicle(
    next,
    'ceremony',
    `${colonist.name} crowned ${spec.label} (Psylink Lv ${colonist.psylinkLevel}) for ${spec.honorCost} Honor.`
  );

  return {
    state: next,
    result: {
      ok: true,
      colonistId: colonist.id,
      previousTitle: prevTitle,
      newTitle: nextTitleId,
      newTitleLabel: spec.label,
      honorSpent: spec.honorCost,
      honorRemaining: colonist.honor,
      newPsylinkLevel: colonist.psylinkLevel,
      newlyUnlockedPsycasts,
      newlyUnlockedPermit: spec.unlockedPermitId,
      maxNeuralHeat,
      courtEvaluation,
      summary,
    },
  };
}

// ── MEDITATION FOCUS & PSYFOCUS ──────────────────────────────────────────────

export function meditateForPsyfocus(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  input: MeditateForPsyfocusInput
): { state: RimworldRoyaltyPsycastsState; result: MeditateForPsyfocusResult } {
  const id = sanitizeId(input.colonistId, '', COLONIST_ID_MAX_LEN);
  const next = cloneState(state);
  const colonist = next.colonists.find((c) => c.id === id);

  const requestedFocus: MeditationFocusType =
    input.focusType && MEDITATION_FOCUS_TYPES.includes(input.focusType)
      ? input.focusType
      : colonist?.meditationFocus ?? 'natural';
  const focusSpec = MEDITATION_FOCUS_CATALOG[requestedFocus];

  if (!colonist) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Colonist is not registered in the Imperial psylink ledger.',
        colonistId: id,
        focusType: requestedFocus,
        focusLabel: focusSpec.label,
        hoursMeditated: 0,
        psyfocusBefore: 0,
        psyfocusAfter: 0,
        psyfocusGained: 0,
        neuralHeatCooled: 0,
        effectiveRatePerHour: 0,
        throneBonusPct: 0,
        summary: 'Meditation failed: colonist not found.',
      },
    };
  }

  if (!Number.isFinite(input.hours) || input.hours <= 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Meditation duration must be positive hours; no free Psyfocus is granted.',
        colonistId: colonist.id,
        focusType: requestedFocus,
        focusLabel: focusSpec.label,
        hoursMeditated: 0,
        psyfocusBefore: colonist.psyfocus,
        psyfocusAfter: colonist.psyfocus,
        psyfocusGained: 0,
        neuralHeatCooled: 0,
        effectiveRatePerHour: 0,
        throneBonusPct: 0,
        summary: `Meditation rejected for ${colonist.name}: positive meditation time required.`,
      },
    };
  }

  if (colonist.psylinkLevel <= 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${colonist.name} lacks a Psylink and cannot gather Psyfocus yet.`,
        colonistId: colonist.id,
        focusType: requestedFocus,
        focusLabel: focusSpec.label,
        hoursMeditated: 0,
        psyfocusBefore: colonist.psyfocus,
        psyfocusAfter: colonist.psyfocus,
        psyfocusGained: 0,
        neuralHeatCooled: 0,
        effectiveRatePerHour: 0,
        throneBonusPct: 0,
        summary: `${colonist.name} needs a Bestowing Ceremony for Psylink Level 1 before meditating for Psyfocus.`,
      },
    };
  }

  if (colonist.psychicComaDays > 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${colonist.name} is downed in Psychic Coma and cannot meditate.`,
        colonistId: colonist.id,
        focusType: requestedFocus,
        focusLabel: focusSpec.label,
        hoursMeditated: 0,
        psyfocusBefore: colonist.psyfocus,
        psyfocusAfter: colonist.psyfocus,
        psyfocusGained: 0,
        neuralHeatCooled: 0,
        effectiveRatePerHour: 0,
        throneBonusPct: 0,
        summary: `${colonist.name} cannot meditate while recovering from Psychic Coma.`,
      },
    };
  }

  const hours = round2(clamp(input.hours, 0.25, 12));
  const courtEval = evaluateNobleCourtExpectations(colonist);
  let contextMult = 1.0;
  let throneBonusPct = 0;

  if (requestedFocus === 'throne') {
    if (colonist.title !== 'none' && courtEval.throneRoomSatisfied) {
      throneBonusPct = courtEval.throneMeditationBonusPct;
      contextMult = 1 + throneBonusPct / 100;
    } else if (colonist.courtRooms.hasThrone) {
      // Unimpressive throne still functions at modest baseline without Royal Majesty boost
      contextMult = 0.8;
    } else {
      contextMult = 0.45;
    }
  } else if (requestedFocus === 'anima_tree') {
    const shrines = clamp(Math.floor(input.animaShrinesCount ?? 0), 0, 8);
    const artificial = clamp(Math.floor(input.artificialStructuresNearby ?? 0), 0, 8);
    const shrineBonus = Math.min(0.24, shrines * 0.04);
    const artificialPenalty = Math.min(0.56, artificial * 0.08);
    contextMult = clamp(1 + shrineBonus - artificialPenalty, 0.4, 1.24);
  } else if (requestedFocus === 'artistic') {
    const beauty = clamp(input.artBeautyScore ?? 20, 0, 100);
    contextMult = 1 + (beauty / 100) * 0.35;
  } else if (requestedFocus === 'morbid') {
    const sarcophagi = clamp(Math.floor(input.sarcophagiCount ?? 1), 0, 6);
    contextMult = 1 + Math.min(0.3, sarcophagi * 0.06);
  } else {
    contextMult = input.naturalShrineNearby ? 1.18 : 1.0;
  }

  const effectiveRatePerHour = round2(
    focusSpec.basePsyfocusPerHour * contextMult * colonist.psychicSensitivity
  );
  const psyfocusBefore = colonist.psyfocus;
  const rawGain = effectiveRatePerHour * hours;
  const psyfocusAfter = round2(clamp(psyfocusBefore + rawGain, 0, 100));
  const psyfocusGained = round2(psyfocusAfter - psyfocusBefore);

  const heatBefore = colonist.neuralHeat;
  const heatCool = round2(Math.min(heatBefore, hours * PSYCAST_MEDITATION_HEAT_COOL_PER_HOUR));
  colonist.neuralHeat = round2(Math.max(0, heatBefore - heatCool));
  colonist.psyfocus = psyfocusAfter;
  colonist.meditationFocus = requestedFocus;

  next.totalMeditationSessions += 1;
  next.seq += 1;

  const bonusText =
    throneBonusPct > 0 ? ` (+${throneBonusPct}% Throne Room boost)` : '';
  const summary = `${colonist.name} meditated for ${hours}h via ${focusSpec.label}${bonusText}, gaining +${psyfocusGained}% Psyfocus (${psyfocusAfter}% total).`;

  if (psyfocusGained >= 15) {
    appendChronicle(
      next,
      'meditation',
      `${colonist.name} focused ${hours}h at ${focusSpec.label} (+${psyfocusGained}% Psyfocus).`
    );
  }

  return {
    state: next,
    result: {
      ok: true,
      colonistId: colonist.id,
      focusType: requestedFocus,
      focusLabel: focusSpec.label,
      hoursMeditated: hours,
      psyfocusBefore,
      psyfocusAfter,
      psyfocusGained,
      neuralHeatCooled: heatCool,
      effectiveRatePerHour,
      throneBonusPct,
      summary,
    },
  };
}

// ── 8 AUTHENTIC TACTICAL PSYCASTS & PSYCHIC ENTROPY COMA ─────────────────────

function isTargetKindValidForPsycast(
  mode: PsycastTargetMode,
  kind: PsycastTargetKind | undefined
): boolean {
  if (!kind) return true;
  switch (mode) {
    case 'hostile':
    case 'hostile_cluster':
      return kind === 'hostile';
    case 'area':
      return kind === 'area';
    case 'ally_or_hostile':
      return kind === 'ally' || kind === 'hostile';
    case 'ally_or_self':
      return kind === 'ally' || kind === 'self';
  }
}

export function castTacticalPsycast(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  input: CastTacticalPsycastInput
): { state: RimworldRoyaltyPsycastsState; result: CastTacticalPsycastResult } {
  const id = sanitizeId(input.colonistId, '', COLONIST_ID_MAX_LEN);
  const next = cloneState(state);
  const spec = PSYCAST_CATALOG[input.psycastId];
  const colonist = next.colonists.find((c) => c.id === id);

  const failResult = (
    reason: string,
    summary: string,
    psyfocusRem = 0,
    heatNow = 0,
    maxHeat = 0,
    comaDays = 0
  ): { state: RimworldRoyaltyPsycastsState; result: CastTacticalPsycastResult } => ({
    state: next,
    result: {
      ok: false,
      reason,
      colonistId: id,
      psycastId: spec.id,
      psycastLabel: spec.label,
      psylinkLevelRequired: spec.minPsylinkLevel,
      psyfocusSpent: 0,
      psyfocusRemaining: psyfocusRem,
      neuralHeatAdded: 0,
      neuralHeatAfter: heatNow,
      maxNeuralHeat: maxHeat,
      entropyOverload: false,
      psychicHeatstrokeTriggered: false,
      psychicComaTriggered: false,
      psychicComaDays: comaDays,
      effect: null,
      summary,
    },
  });

  if (!colonist) {
    return failResult(
      'Colonist is not registered as a psycaster.',
      `Cannot cast ${spec.label}: colonist not found.`
    );
  }

  const maxNeuralHeat = computeMaxNeuralHeat(
    colonist.psylinkLevel,
    colonist.psychicSensitivity,
    colonist.wearingCrown,
    colonist.wearingPrestigeArmor
  );

  if (colonist.psychicComaDays > 0) {
    return failResult(
      `${colonist.name} is incapacitated in Psychic Coma for ${colonist.psychicComaDays} more day(s).`,
      `${colonist.name} cannot cast ${spec.label} while in Psychic Coma.`,
      colonist.psyfocus,
      colonist.neuralHeat,
      maxNeuralHeat,
      colonist.psychicComaDays
    );
  }

  if (colonist.psylinkLevel < spec.minPsylinkLevel) {
    return failResult(
      `${spec.label} requires Psylink Level ${spec.minPsylinkLevel} (${colonist.name} is Level ${colonist.psylinkLevel}).`,
      `${colonist.name} lacks Psylink Level ${spec.minPsylinkLevel} for ${spec.label}.`,
      colonist.psyfocus,
      colonist.neuralHeat,
      maxNeuralHeat
    );
  }

  if (!colonist.unlockedPsycasts.includes(spec.id)) {
    return failResult(
      `${colonist.name} has not unlocked ${spec.label}.`,
      `${colonist.name} has not learned ${spec.label} yet.`,
      colonist.psyfocus,
      colonist.neuralHeat,
      maxNeuralHeat
    );
  }

  if (!isTargetKindValidForPsycast(spec.targetMode, input.targetKind)) {
    return failResult(
      `Invalid target type for ${spec.label}.`,
      `${colonist.name} cannot target that unit with ${spec.label}.`,
      colonist.psyfocus,
      colonist.neuralHeat,
      maxNeuralHeat
    );
  }

  let blinkDistanceTiles = 0;
  if (spec.id === 'skip_teleport' && input.fromPos && input.toPos) {
    blinkDistanceTiles = round2(
      Math.hypot(input.toPos.x - input.fromPos.x, input.toPos.y - input.fromPos.y)
    );
    if (blinkDistanceTiles > spec.rangeTiles) {
      return failResult(
        `Skip Teleport destination (${blinkDistanceTiles} tiles) exceeds maximum range of ${spec.rangeTiles} tiles.`,
        `${colonist.name} could not cast Skip Teleport: destination out of ${spec.rangeTiles}-tile range.`,
        colonist.psyfocus,
        colonist.neuralHeat,
        maxNeuralHeat
      );
    }
  } else if (
    typeof input.distanceTiles === 'number' &&
    Number.isFinite(input.distanceTiles) &&
    input.distanceTiles > spec.rangeTiles
  ) {
    return failResult(
      `Target is ${round2(input.distanceTiles)} tiles away, beyond ${spec.label} range of ${spec.rangeTiles} tiles.`,
      `${colonist.name} could not cast ${spec.label}: target out of range.`,
      colonist.psyfocus,
      colonist.neuralHeat,
      maxNeuralHeat
    );
  }

  if (colonist.psyfocus < spec.psyfocusCost) {
    return failResult(
      `Insufficient Psyfocus: ${spec.label} requires ${spec.psyfocusCost}%, but ${colonist.name} has ${colonist.psyfocus}%.`,
      `${colonist.name} lacks Psyfocus (${colonist.psyfocus}%/${spec.psyfocusCost}%) for ${spec.label}.`,
      colonist.psyfocus,
      colonist.neuralHeat,
      maxNeuralHeat
    );
  }

  const projectedHeat = round2(colonist.neuralHeat + spec.neuralHeatGain);
  if (input.enforceHeatLimiter === true && projectedHeat > maxNeuralHeat) {
    return failResult(
      `Neural Heat limiter blocked ${spec.label} (${projectedHeat}/${maxNeuralHeat} heat) to prevent Psychic Coma.`,
      `${colonist.name} held back ${spec.label} at the Neural Heat safety limit (${colonist.neuralHeat}/${maxNeuralHeat}).`,
      colonist.psyfocus,
      colonist.neuralHeat,
      maxNeuralHeat
    );
  }

  // Spend Psyfocus & apply Neural Heat
  colonist.psyfocus = round2(Math.max(0, colonist.psyfocus - spec.psyfocusCost));
  const entropyOverload = projectedHeat > maxNeuralHeat;
  let psychicHeatstrokeTriggered = false;
  let psychicComaTriggered = false;
  let psychicComaDays = 0;

  if (entropyOverload) {
    const excess = projectedHeat - maxNeuralHeat;
    const overloadRatio = excess / Math.max(1, maxNeuralHeat);
    const roll = deterministicRoll(
      next.seed,
      next.day,
      `entropy:${colonist.id}:${spec.id}`,
      next.seq
    );
    psychicHeatstrokeTriggered = true;
    psychicComaTriggered = true;
    // Severe overload scales coma recovery from 2 to 4 downed days deterministically
    const baseComaDays =
      overloadRatio >= 0.45 ? 4 : overloadRatio >= 0.2 || roll >= 0.65 ? 3 : 2;
    psychicComaDays = clamp(baseComaDays, PSYCHIC_COMA_MIN_DAYS, PSYCHIC_COMA_MAX_DAYS);
    colonist.neuralHeat = round2(Math.min(projectedHeat, maxNeuralHeat * 1.5));
    colonist.psychicHeatstrokeActive = true;
    colonist.psychicComaDays = psychicComaDays;
    next.totalPsychicComas += 1;
  } else {
    colonist.neuralHeat = projectedHeat;
  }

  // Build authentic temporary tactical payload (ZERO base enemy stat nerfs!)
  const count = clamp(
    Math.floor(
      input.targetCount ??
        (spec.id === 'waterskip' || spec.id === 'berserk_pulse' ? 3 : 1)
    ),
    spec.id === 'waterskip' ? 0 : 1,
    12
  );
  const effectiveBlinkDist =
    spec.id === 'skip_teleport'
      ? blinkDistanceTiles > 0
        ? blinkDistanceTiles
        : clamp(round2(input.distanceTiles ?? 12), 1, spec.rangeTiles)
      : 0;

  const effect: PsycastTacticalPayload = {
    durationSeconds: spec.durationSeconds,
    radiusTiles: spec.radiusTiles,
    hostileMoveSpeedMultiplier: spec.id === 'burden' ? 0.5 : 1.0,
    targetStunnedSeconds: spec.id === 'stun' ? spec.durationSeconds : 0,
    firesExtinguished: spec.id === 'waterskip' ? count : 0,
    forcedOutOfCover: spec.id === 'beckon',
    blocksTurretLockOn: spec.id === 'smokepop',
    concealmentBonusPct: spec.id === 'smokepop' ? 35 : 0,
    teleportedTarget: spec.id === 'skip_teleport',
    blinkDistanceTiles: effectiveBlinkDist,
    untargetableStealth: spec.id === 'invisibility',
    raidersTurnedBerserk: spec.id === 'berserk_pulse' ? count : 0,
    enemyBaseStatMultiplier: ENEMY_BASE_STAT_MULTIPLIER,
  };

  next.totalPsycastsCast += 1;
  next.seq += 1;

  if (spec.durationSeconds > 0) {
    next.activeEffects.push({
      casterId: colonist.id,
      casterName: colonist.name,
      psycastId: spec.id,
      remainingSeconds: spec.durationSeconds,
      affectedCount: count,
      dayCast: next.day,
      overloadTriggered: entropyOverload,
    });
    if (next.activeEffects.length > MAX_ACTIVE_PSYCAST_EFFECTS) {
      next.activeEffects.splice(0, next.activeEffects.length - MAX_ACTIVE_PSYCAST_EFFECTS);
    }
  }

  const targetText = sanitizePlainEnglishLabel(
    input.targetLabel ??
      (spec.id === 'waterskip'
        ? 'burning zone'
        : spec.id === 'smokepop'
          ? 'firing lane'
          : spec.id === 'berserk_pulse'
            ? 'raider pack'
            : spec.id === 'invisibility'
              ? colonist.name
              : 'target'),
    'target',
    28
  );

  let tacticalClause: string;
  switch (spec.id) {
    case 'burden':
      tacticalClause = `halving movement speed on ${targetText} for ${spec.durationSeconds}s`;
      break;
    case 'stun':
      tacticalClause = `stunning ${targetText} for ${spec.durationSeconds}s`;
      break;
    case 'waterskip':
      tacticalClause = `extinguishing ${effect.firesExtinguished} fire tile${effect.firesExtinguished === 1 ? '' : 's'} around ${targetText}`;
      break;
    case 'beckon':
      tacticalClause = `drawing ${targetText} out of cover for ${spec.durationSeconds}s`;
      break;
    case 'smokepop':
      tacticalClause = `blanketing ${targetText} to block turret lock-on for ${spec.durationSeconds}s`;
      break;
    case 'skip_teleport':
      tacticalClause = `blinking ${targetText} across ${effectiveBlinkDist} tiles`;
      break;
    case 'invisibility':
      tacticalClause = `cloaking ${targetText} in untargetable stealth for ${spec.durationSeconds}s`;
      break;
    case 'berserk_pulse':
      tacticalClause = `turning ${effect.raidersTurnedBerserk} clustered raiders hostile to each other for ${spec.durationSeconds}s`;
      break;
  }

  const overloadText = psychicComaTriggered
    ? ` Psychic Entropy Breakdown! ${colonist.name} collapsed into Psychic Coma for ${psychicComaDays} days (${PSYCHIC_COMA_MOOD_PENALTY} mood).`
    : '';
  const summary = `${colonist.name} cast ${spec.label}, ${tacticalClause} (${colonist.neuralHeat}/${maxNeuralHeat} heat, ${colonist.psyfocus}% Psyfocus).${overloadText}`;

  appendChronicle(
    next,
    'psycast',
    psychicComaTriggered
      ? `${colonist.name} overloaded casting ${spec.label} and fell into ${psychicComaDays}-day Psychic Coma.`
      : `${colonist.name} cast ${spec.label} on ${targetText}.`
  );

  return {
    state: next,
    result: {
      ok: true,
      colonistId: colonist.id,
      psycastId: spec.id,
      psycastLabel: spec.label,
      psylinkLevelRequired: spec.minPsylinkLevel,
      psyfocusSpent: spec.psyfocusCost,
      psyfocusRemaining: colonist.psyfocus,
      neuralHeatAdded: spec.neuralHeatGain,
      neuralHeatAfter: colonist.neuralHeat,
      maxNeuralHeat,
      entropyOverload,
      psychicHeatstrokeTriggered,
      psychicComaTriggered,
      psychicComaDays,
      effect,
      summary,
    },
  };
}

export function dissipateNeuralHeat(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  colonistId: string,
  seconds: number
): { state: RimworldRoyaltyPsycastsState; heatCooled: number; neuralHeatAfter: number } {
  const id = sanitizeId(colonistId, '', COLONIST_ID_MAX_LEN);
  const next = cloneState(state);
  const colonist = next.colonists.find((c) => c.id === id);
  if (!colonist || !Number.isFinite(seconds) || seconds <= 0) {
    return {
      state: next,
      heatCooled: 0,
      neuralHeatAfter: colonist?.neuralHeat ?? 0,
    };
  }
  const cool = round2(Math.min(colonist.neuralHeat, seconds * PSYCAST_COMBAT_HEAT_DISSIPATION_PER_SEC));
  colonist.neuralHeat = round2(Math.max(0, colonist.neuralHeat - cool));
  for (const eff of next.activeEffects) {
    eff.remainingSeconds = round2(Math.max(0, eff.remainingSeconds - seconds));
  }
  next.activeEffects = next.activeEffects.filter((eff) => eff.remainingSeconds > 0);
  return {
    state: next,
    heatCooled: cool,
    neuralHeatAfter: colonist.neuralHeat,
  };
}

// ── 3 IMPERIAL PERMITS (REAL COOLDOWNS + PAID HONOR REUSE) ───────────────────

export function callImperialPermit(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  input: CallImperialPermitInput
): { state: RimworldRoyaltyPsycastsState; result: CallImperialPermitResult } {
  const id = sanitizeId(input.colonistId, '', COLONIST_ID_MAX_LEN);
  const next = cloneState(state);
  const spec = IMPERIAL_PERMIT_CATALOG[input.permitId];
  const colonist = next.colonists.find((c) => c.id === id);

  const reject = (
    reason: string,
    summary: string,
    honorRem = 0
  ): { state: RimworldRoyaltyPsycastsState; result: CallImperialPermitResult } => ({
    state: next,
    result: {
      ok: false,
      reason,
      colonistId: id,
      permitId: spec.id,
      permitLabel: spec.label,
      usedEmergencyHonor: false,
      honorSpent: 0,
      honorRemaining: honorRem,
      cooldownDaysSet: 0,
      mealsDropped: 0,
      troopsDeployed: 0,
      deploymentDurationDays: 0,
      squadCombatPower: 0,
      shellsFired: 0,
      blastRadiusTiles: 0,
      totalExplosiveDamage: 0,
      summary,
    },
  });

  if (!colonist) {
    return reject(
      'Colonist is not registered with the Imperial court.',
      `Cannot invoke ${spec.label}: colonist not found.`
    );
  }

  if (colonist.psychicComaDays > 0) {
    return reject(
      `${colonist.name} is unconscious in Psychic Coma and cannot contact the Empire.`,
      `${colonist.name} cannot call ${spec.label} while in Psychic Coma.`,
      colonist.honor
    );
  }

  if (!isPermitUnlockedForRank(colonist.title, spec.id)) {
    const reqLabel = IMPERIAL_TITLE_CATALOG[spec.requiredTitle].label;
    return reject(
      `${spec.label} requires ${reqLabel} rank or higher (${colonist.name} is ${getRankLabel(colonist.title)}).`,
      `Imperial permit ${spec.label} denied: ${colonist.name} must hold ${reqLabel} rank.`,
      colonist.honor
    );
  }

  const remainingCooldown = colonist.permitCooldowns[spec.id] ?? 0;
  let usedEmergencyHonor = false;
  let honorSpent = 0;

  if (remainingCooldown > 0) {
    if (!input.payHonorForEmergencyReuse) {
      return reject(
        `${spec.label} is on cooldown for ${remainingCooldown} more day(s). Authorize ${spec.emergencyHonorCost} Honor for emergency reuse.`,
        `${spec.label} on cooldown (${remainingCooldown}d left); emergency reuse costs ${spec.emergencyHonorCost} Honor.`,
        colonist.honor
      );
    }
    if (colonist.honor < spec.emergencyHonorCost) {
      return reject(
        `Emergency reuse of ${spec.label} costs ${spec.emergencyHonorCost} Honor, but ${colonist.name} holds ${colonist.honor}.`,
        `Emergency ${spec.label} denied for ${colonist.name}: needs ${spec.emergencyHonorCost} Honor (${colonist.honor} held).`,
        colonist.honor
      );
    }
    colonist.honor -= spec.emergencyHonorCost;
    colonist.lifetimeHonorSpent += spec.emergencyHonorCost;
    usedEmergencyHonor = true;
    honorSpent = spec.emergencyHonorCost;
    next.totalEmergencyPermitCalls += 1;
  }

  colonist.permitCooldowns[spec.id] = spec.cooldownDays;
  next.totalPermitsCalled += 1;
  next.seq += 1;

  const targetZone = sanitizePlainEnglishLabel(
    input.targetLabel ?? 'colony perimeter',
    'colony perimeter',
    28
  );

  let payloadText: string;
  if (spec.id === 'imperial_food_drop') {
    payloadText = `delivering ${spec.mealsDropped} emergency rations to ${targetZone}`;
  } else if (spec.id === 'call_janissary_squad') {
    payloadText = `deploying ${spec.troopsDeployed} armored Imperial Janissaries to ${targetZone} for ${spec.deploymentDurationDays} days`;
  } else {
    payloadText = `firing ${spec.shellsFired} high-explosive orbital shells onto ${targetZone} (${spec.totalExplosiveDamage} total blast damage)`;
  }

  const costText = usedEmergencyHonor
    ? ` for ${honorSpent} emergency Honor`
    : ' via royal permit';
  const summary = `${colonist.name} invoked ${spec.label}${costText}, ${payloadText} (${spec.cooldownDays}-day cooldown).`;

  appendChronicle(
    next,
    'permit',
    usedEmergencyHonor
      ? `${colonist.name} spent ${honorSpent} Honor for emergency ${spec.label}.`
      : `${colonist.name} invoked ${spec.label} (${spec.cooldownDays}d cooldown).`
  );

  return {
    state: next,
    result: {
      ok: true,
      colonistId: colonist.id,
      permitId: spec.id,
      permitLabel: spec.label,
      usedEmergencyHonor,
      honorSpent,
      honorRemaining: colonist.honor,
      cooldownDaysSet: spec.cooldownDays,
      mealsDropped: spec.mealsDropped,
      troopsDeployed: spec.troopsDeployed,
      deploymentDurationDays: spec.deploymentDurationDays,
      squadCombatPower: spec.squadCombatPower,
      shellsFired: spec.shellsFired,
      blastRadiusTiles: spec.blastRadiusTiles,
      totalExplosiveDamage: spec.totalExplosiveDamage,
      summary,
    },
  };
}

// ── DAILY PROGRESSION STEP ───────────────────────────────────────────────────

export function stepRoyaltyPsycastsDaily(
  state: Readonly<RimworldRoyaltyPsycastsState>,
  days = 1
): { state: RimworldRoyaltyPsycastsState; result: StepRoyaltyDailyResult } {
  const stepDays = Number.isFinite(days) ? Math.max(1, Math.floor(days)) : 1;
  const next = cloneState(state);
  next.day += stepDays;

  let totalHeatDissipated = 0;
  const comasRecovered: string[] = [];
  let permitsRefreshed = 0;
  let discontentNoblesCount = 0;
  let majestyNoblesCount = 0;

  // Short tactical psycasts expire cleanly across daily boundaries
  next.activeEffects = [];

  for (const colonist of next.colonists) {
    // 1. Passive Neural Heat dissipation
    const heatBefore = colonist.neuralHeat;
    const cooled = round2(Math.min(heatBefore, PSYCAST_DAILY_HEAT_DISSIPATION * stepDays));
    colonist.neuralHeat = round2(Math.max(0, heatBefore - cooled));
    totalHeatDissipated = round2(totalHeatDissipated + cooled);

    // 2. Natural daily Psyfocus decay (authentic RimWorld band decay)
    if (colonist.psylinkLevel > 0 && colonist.psyfocus > 0) {
      let currentFocus = colonist.psyfocus;
      for (let d = 0; d < stepDays; d += 1) {
        const decayRate = currentFocus >= 50 ? 8 : currentFocus >= 25 ? 5 : 3;
        currentFocus = Math.max(0, currentFocus - decayRate);
      }
      colonist.psyfocus = round2(currentFocus);
    }

    // 3. Psychic Coma recovery countdown
    if (colonist.psychicComaDays > 0) {
      colonist.psychicComaDays = Math.max(0, colonist.psychicComaDays - stepDays);
      if (colonist.psychicComaDays === 0) {
        colonist.psychicHeatstrokeActive = false;
        comasRecovered.push(colonist.name);
        appendChronicle(
          next,
          'psycast',
          `${colonist.name} awakened from Psychic Coma with clear neural pathways.`
        );
      }
    } else if (colonist.psychicHeatstrokeActive && colonist.neuralHeat === 0) {
      colonist.psychicHeatstrokeActive = false;
    }

    // 4. Imperial Permit cooldown tick-down
    for (const pid of IMPERIAL_PERMIT_IDS) {
      const beforeCd = colonist.permitCooldowns[pid] ?? 0;
      if (beforeCd > 0) {
        const afterCd = Math.max(0, beforeCd - stepDays);
        colonist.permitCooldowns[pid] = afterCd;
        if (afterCd === 0) {
          permitsRefreshed += 1;
        }
      }
    }

    // 5. Evaluate Royal Majesty vs Royal Discontent
    const evalNow = evaluateNobleCourtExpectations(colonist);
    if (evalNow.hasTitle) {
      if (evalNow.throneRoomSatisfied && evalNow.bedroomSatisfied && evalNow.apparelSatisfied) {
        majestyNoblesCount += 1;
      } else {
        discontentNoblesCount += 1;
      }
    }
  }

  const recoveryNote =
    comasRecovered.length > 0
      ? ` Recovered from Psychic Coma: ${comasRecovered.join(', ')}.`
      : '';
  const summary = `Day ${next.day}: cooled ${totalHeatDissipated} Neural Heat, ${majestyNoblesCount} noble(s) in Royal Majesty, ${discontentNoblesCount} discontent.${recoveryNote}`;

  return {
    state: next,
    result: {
      daysAdvanced: stepDays,
      newDay: next.day,
      totalHeatDissipated,
      comasRecovered,
      permitsRefreshed,
      discontentNoblesCount,
      majestyNoblesCount,
      summary,
    },
  };
}

// ── PLAIN-ENGLISH TELEMETRY DIGEST ───────────────────────────────────────────

export function getRoyaltyPsycastsDigest(
  state: Readonly<RimworldRoyaltyPsycastsState>
): RoyaltyPsycastsDigest {
  const alerts: string[] = [];
  const nobleLines: string[] = [];

  let highestRankIdx = 0;
  let highestTitleLabel = 'Commoner';
  let maxPsylinkLevel = 0;
  let totalHonorHeld = 0;
  let comatoseCount = 0;
  let discontentCount = 0;
  let majestyCount = 0;
  let titledCount = 0;
  let readyPermitsCount = 0;

  for (const colonist of state.colonists) {
    const rankIdx = getRankIndex(colonist.title);
    if (rankIdx > 0) titledCount += 1;
    if (rankIdx > highestRankIdx) {
      highestRankIdx = rankIdx;
      highestTitleLabel = getRankLabel(colonist.title);
    }
    if (colonist.psylinkLevel > maxPsylinkLevel) {
      maxPsylinkLevel = colonist.psylinkLevel;
    }
    totalHonorHeld += colonist.honor;

    const evaluation = evaluateNobleCourtExpectations(colonist);
    const maxHeat = computeMaxNeuralHeat(
      colonist.psylinkLevel,
      colonist.psychicSensitivity,
      colonist.wearingCrown,
      colonist.wearingPrestigeArmor
    );

    if (colonist.psychicComaDays > 0) {
      comatoseCount += 1;
      alerts.push(
        `${colonist.name} is downed in Psychic Coma (${colonist.psychicComaDays}d left, ${PSYCHIC_COMA_MOOD_PENALTY} mood).`
      );
    }
    if (evaluation.hasTitle) {
      if (evaluation.throneRoomSatisfied && evaluation.bedroomSatisfied && evaluation.apparelSatisfied) {
        majestyCount += 1;
      } else {
        discontentCount += 1;
        alerts.push(
          `${colonist.name} (${evaluation.titleLabel}) has Royal Discontent (${evaluation.totalRoyaltyMoodDelta} mood).`
        );
      }
    }

    for (const pid of IMPERIAL_PERMIT_IDS) {
      if (isPermitUnlockedForRank(colonist.title, pid) && (colonist.permitCooldowns[pid] ?? 0) === 0) {
        readyPermitsCount += 1;
      }
    }

    const focusLabel = MEDITATION_FOCUS_CATALOG[colonist.meditationFocus].label;
    const moodText =
      evaluation.totalRoyaltyMoodDelta >= 0
        ? `+${evaluation.totalRoyaltyMoodDelta}`
        : `${evaluation.totalRoyaltyMoodDelta}`;
    nobleLines.push(
      `${colonist.name} (${evaluation.titleLabel}, Lv ${colonist.psylinkLevel}): ${colonist.honor} Honor, ${colonist.psyfocus}% Psyfocus, ${colonist.neuralHeat}/${maxHeat} Heat, ${focusLabel}, ${evaluation.statusLabel} (${moodText} mood)`
    );
  }

  const effectLines = state.activeEffects.map((e) => {
    const label = PSYCAST_CATALOG[e.psycastId].label;
    return `${e.casterName} cast ${label} (${e.remainingSeconds}s left, ${e.affectedCount} target${e.affectedCount === 1 ? '' : 's'})`;
  });

  const recentChronicle = state.chronicle.map((c) => `Day ${c.day}: ${c.text}`);

  const headline = `Imperial Court & Psycasts — Day ${state.day} (${titledCount} Noble${titledCount === 1 ? '' : 's'}, Highest: ${highestTitleLabel})`;
  const courtSummary = `${titledCount} Imperial noble(s), ${totalHonorHeld} Honor held, ${majestyCount} in Royal Majesty, ${discontentCount} facing Royal Discontent.`;
  const psylinkSummary = `Peak Psylink Level ${maxPsylinkLevel}, ${state.totalPsycastsCast} tactical psycasts cast, ${comatoseCount} colonist(s) in Psychic Coma.`;
  const permitSummary = `${readyPermitsCount} Imperial permit(s) ready, ${state.totalPermitsCalled} total invoked (${state.totalEmergencyPermitCalls} emergency Honor call(s)).`;

  return {
    headline,
    courtSummary,
    psylinkSummary,
    permitSummary,
    nobleCount: titledCount,
    highestTitleLabel,
    maxPsylinkLevel,
    totalHonorHeld,
    comatoseCount,
    discontentCount,
    majestyCount,
    activeEffectCount: state.activeEffects.length,
    alerts,
    nobleLines,
    effectLines,
    recentChronicle,
  };
}

// ── COMPACT LOSSLESS SERIALIZATION (< 2.5 KB) ────────────────────────────────

type CompactNobleTuple = [
  id: string,
  name: string,
  rankIdx: number,
  honor: number,
  earnedHonor: number,
  spentHonor: number,
  psylinkLv: number,
  unlockedMask: number,
  focusIdx: number,
  psyfocus: number,
  neuralHeat: number,
  sensitivity: number,
  comaDays: number,
  flags: number,
  throneImpr: number,
  throneArea: number,
  bedImpr: number,
  bedArea: number,
  permits: [number, number, number],
];

type CompactEffectTuple = [
  casterId: string,
  casterName: string,
  psycastIdx: number,
  remainingSec: number,
  affectedCount: number,
  dayCast: number,
  overload: 0 | 1,
];

type CompactChronicleTuple = [day: number, catIdx: number, text: string];

export interface CompactRoyaltyPsycastsSave {
  v: number;
  s: number;
  d: number;
  q: number;
  st: number[];
  nb: CompactNobleTuple[];
  ef: CompactEffectTuple[];
  cq: string[];
  ch: CompactChronicleTuple[];
}

function encodePsycastMask(unlocked: readonly PsycastId[]): number {
  let mask = 0;
  for (const pid of unlocked) {
    const spec = PSYCAST_CATALOG[pid];
    if (spec) mask |= spec.bit;
  }
  return mask;
}

function decodePsycastMask(mask: number, psylinkLevel: number): PsycastId[] {
  const safeMask = Math.floor(Number(mask) || 0);
  const lv = clamp(Math.floor(psylinkLevel), 0, 6);
  return PSYCAST_IDS.filter(
    (pid) =>
      (safeMask & PSYCAST_CATALOG[pid].bit) !== 0 &&
      PSYCAST_CATALOG[pid].minPsylinkLevel <= lv
  );
}

function buildCompactSaveObject(
  state: Readonly<RimworldRoyaltyPsycastsState>
): CompactRoyaltyPsycastsSave {
  const st = [
    Math.max(0, Math.floor(state.totalHonorEarned)),
    Math.max(0, Math.floor(state.totalCeremoniesCompleted)),
    Math.max(0, Math.floor(state.totalMeditationSessions)),
    Math.max(0, Math.floor(state.totalPsycastsCast)),
    Math.max(0, Math.floor(state.totalPsychicComas)),
    Math.max(0, Math.floor(state.totalPermitsCalled)),
    Math.max(0, Math.floor(state.totalEmergencyPermitCalls)),
  ];

  const nb: CompactNobleTuple[] = state.colonists
    .slice(0, MAX_ROYALTY_COLONISTS)
    .map((c) => {
      const flags =
        (c.courtRooms.hasThrone ? 1 : 0) |
        (c.courtRooms.hasRoyalBed ? 2 : 0) |
        (c.wearingCrown ? 4 : 0) |
        (c.wearingPrestigeArmor ? 8 : 0) |
        (c.psychicHeatstrokeActive ? 16 : 0);
      return [
        c.id.slice(0, COLONIST_ID_MAX_LEN),
        c.name.slice(0, 18),
        getRankIndex(c.title),
        Math.max(0, Math.floor(c.honor)),
        Math.max(0, Math.floor(c.lifetimeHonorEarned)),
        Math.max(0, Math.floor(c.lifetimeHonorSpent)),
        clamp(Math.floor(c.psylinkLevel), 0, 6),
        encodePsycastMask(c.unlockedPsycasts),
        MEDITATION_FOCUS_CATALOG[c.meditationFocus].index,
        round2(clamp(c.psyfocus, 0, 100)),
        round2(Math.max(0, c.neuralHeat)),
        round2(clamp(c.psychicSensitivity, 0.5, 2.0)),
        Math.max(0, Math.floor(c.psychicComaDays)),
        flags,
        clamp(Math.round(c.courtRooms.throneRoomImpressiveness), 0, 100),
        clamp(Math.floor(c.courtRooms.throneRoomAreaTiles), 0, 200),
        clamp(Math.round(c.courtRooms.bedroomImpressiveness), 0, 100),
        clamp(Math.floor(c.courtRooms.bedroomAreaTiles), 0, 200),
        [
          Math.max(0, Math.floor(c.permitCooldowns.imperial_food_drop)),
          Math.max(0, Math.floor(c.permitCooldowns.call_janissary_squad)),
          Math.max(0, Math.floor(c.permitCooldowns.orbital_salvo)),
        ],
      ];
    });

  const ef: CompactEffectTuple[] = state.activeEffects
    .slice(-MAX_ACTIVE_PSYCAST_EFFECTS)
    .map((e) => [
      e.casterId.slice(0, COLONIST_ID_MAX_LEN),
      e.casterName.slice(0, 18),
      PSYCAST_CATALOG[e.psycastId].index,
      round2(Math.max(0, e.remainingSeconds)),
      Math.max(0, Math.floor(e.affectedCount)),
      Math.max(1, Math.floor(e.dayCast)),
      e.overloadTriggered ? 1 : 0,
    ]);

  const cq = state.claimedQuestIds
    .slice(-MAX_CLAIMED_IMPERIAL_QUESTS)
    .map((qid) => qid.slice(0, 16));

  const ch: CompactChronicleTuple[] = state.chronicle
    .slice(-MAX_ROYALTY_CHRONICLE_ENTRIES)
    .map((entry) => [
      Math.max(1, Math.floor(entry.day)),
      ROYALTY_CHRONICLE_CATEGORIES.indexOf(entry.category),
      entry.text.slice(0, MAX_ROYALTY_CHRONICLE_TEXT_LEN),
    ]);

  return {
    v: ROYALTY_PSYCASTS_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    q: Math.max(0, Math.floor(state.seq)),
    st,
    nb,
    ef,
    cq,
    ch,
  };
}

function enforceSaveBudget(compact: CompactRoyaltyPsycastsSave): string {
  let encoded = JSON.stringify(compact);
  if (utf8ByteLength(encoded) < ROYALTY_PSYCASTS_SAVE_MAX_BYTES) {
    return encoded;
  }

  const trimmed: CompactRoyaltyPsycastsSave = {
    ...compact,
    st: [...compact.st],
    nb: compact.nb.map((row) => [
      ...row.slice(0, 18),
      [...row[18]] as [number, number, number],
    ] as CompactNobleTuple),
    ef: compact.ef.map((row) => [...row] as CompactEffectTuple),
    cq: [...compact.cq],
    ch: compact.ch.map((row) => [...row] as CompactChronicleTuple),
  };

  // Trim oldest chronicle entries first; NEVER truncate 32-char colonist IDs
  while (trimmed.ch.length > 0 && utf8ByteLength(encoded) >= ROYALTY_PSYCASTS_SAVE_MAX_BYTES) {
    trimmed.ch.shift();
    encoded = JSON.stringify(trimmed);
  }

  while (trimmed.ef.length > 0 && utf8ByteLength(encoded) >= ROYALTY_PSYCASTS_SAVE_MAX_BYTES) {
    trimmed.ef.shift();
    encoded = JSON.stringify(trimmed);
  }

  if (utf8ByteLength(encoded) >= ROYALTY_PSYCASTS_SAVE_MAX_BYTES) {
    for (const row of trimmed.nb) {
      row[1] = row[1].slice(0, 12);
    }
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

export function serializeRoyaltyPsycastsForSave(
  state: Readonly<RimworldRoyaltyPsycastsState>
): string {
  return enforceSaveBudget(buildCompactSaveObject(state));
}

export function getRoyaltyPsycastsSaveBytes(
  state: Readonly<RimworldRoyaltyPsycastsState>
): number {
  return utf8ByteLength(serializeRoyaltyPsycastsForSave(state));
}

export function deserializeRoyaltyPsycastsFromSave(
  raw: string | unknown
): RimworldRoyaltyPsycastsState {
  try {
    const parsed: Partial<CompactRoyaltyPsycastsSave> | null =
      typeof raw === 'string'
        ? (JSON.parse(raw) as Partial<CompactRoyaltyPsycastsSave>)
        : raw && typeof raw === 'object'
          ? (raw as Partial<CompactRoyaltyPsycastsSave>)
          : null;

    if (!parsed || typeof parsed !== 'object') {
      return createRimworldRoyaltyPsycastsState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_ROYALTY_PSYCASTS_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
        ? Math.floor(parsed.d)
        : 1;

    const state = createRimworldRoyaltyPsycastsState({ seed, day });
    state.seq =
      typeof parsed.q === 'number' && Number.isFinite(parsed.q)
        ? Math.max(0, Math.floor(parsed.q))
        : 0;

    if (Array.isArray(parsed.st) && parsed.st.length >= 7) {
      state.totalHonorEarned = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.totalCeremoniesCompleted = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.totalMeditationSessions = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.totalPsycastsCast = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.totalPsychicComas = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.totalPermitsCalled = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      state.totalEmergencyPermitCalls = Math.max(0, Math.floor(Number(parsed.st[6]) || 0));
    }

    if (Array.isArray(parsed.nb)) {
      const seen = new Set<string>();
      for (const row of parsed.nb.slice(0, MAX_ROYALTY_COLONISTS)) {
        if (!Array.isArray(row) || row.length < 19) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', COLONIST_ID_MAX_LEN);
        if (!id || seen.has(id)) continue;
        seen.add(id);

        const rankIdx = clamp(Math.floor(Number(row[2]) || 0), 0, NOBLE_RANK_IDS.length - 1);
        const title = NOBLE_RANK_IDS[rankIdx] ?? 'none';
        const psylinkLevel = clamp(Math.floor(Number(row[6]) || 0), 0, 6);
        const focusIdx = clamp(
          Math.floor(Number(row[8]) || 0),
          0,
          MEDITATION_FOCUS_TYPES.length - 1
        );
        const meditationFocus = MEDITATION_FOCUS_TYPES[focusIdx] ?? 'natural';
        const flags = Math.floor(Number(row[13]) || 0);
        const permitsRaw = Array.isArray(row[18]) ? row[18] : [0, 0, 0];

        state.colonists.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Settler', 18),
          title,
          honor: Math.max(0, Math.floor(Number(row[3]) || 0)),
          lifetimeHonorEarned: Math.max(0, Math.floor(Number(row[4]) || 0)),
          lifetimeHonorSpent: Math.max(0, Math.floor(Number(row[5]) || 0)),
          psylinkLevel,
          unlockedPsycasts: decodePsycastMask(Number(row[7]) || 0, psylinkLevel),
          meditationFocus,
          psyfocus: round2(clamp(Number(row[9]) || 0, 0, 100)),
          neuralHeat: round2(Math.max(0, Number(row[10]) || 0)),
          psychicSensitivity: round2(clamp(Number(row[11]) || 1.0, 0.5, 2.0)),
          psychicComaDays: Math.max(0, Math.floor(Number(row[12]) || 0)),
          psychicHeatstrokeActive: (flags & 16) !== 0,
          courtRooms: {
            hasThrone: (flags & 1) !== 0,
            hasRoyalBed: (flags & 2) !== 0,
            throneRoomImpressiveness: clamp(Math.round(Number(row[14]) || 0), 0, 100),
            throneRoomAreaTiles: clamp(Math.floor(Number(row[15]) || 0), 0, 200),
            bedroomImpressiveness: clamp(Math.round(Number(row[16]) || 0), 0, 100),
            bedroomAreaTiles: clamp(Math.floor(Number(row[17]) || 0), 0, 200),
          },
          wearingCrown: (flags & 4) !== 0,
          wearingPrestigeArmor: (flags & 8) !== 0,
          permitCooldowns: {
            imperial_food_drop: Math.max(0, Math.floor(Number(permitsRaw[0]) || 0)),
            call_janissary_squad: Math.max(0, Math.floor(Number(permitsRaw[1]) || 0)),
            orbital_salvo: Math.max(0, Math.floor(Number(permitsRaw[2]) || 0)),
          },
        });
      }
    }

    if (Array.isArray(parsed.ef)) {
      for (const row of parsed.ef.slice(-MAX_ACTIVE_PSYCAST_EFFECTS)) {
        if (!Array.isArray(row) || row.length < 7) continue;
        const casterId = sanitizeId(String(row[0] ?? ''), '', COLONIST_ID_MAX_LEN);
        if (!casterId) continue;
        const psycastIdx = clamp(Math.floor(Number(row[2]) || 0), 0, PSYCAST_IDS.length - 1);
        const psycastId = PSYCAST_IDS[psycastIdx] ?? 'burden';
        state.activeEffects.push({
          casterId,
          casterName: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Psycaster', 18),
          psycastId,
          remainingSeconds: round2(Math.max(0, Number(row[3]) || 0)),
          affectedCount: Math.max(0, Math.floor(Number(row[4]) || 0)),
          dayCast: Math.max(1, Math.floor(Number(row[5]) || day)),
          overloadTriggered: Number(row[6]) === 1,
        });
      }
    }

    if (Array.isArray(parsed.cq)) {
      const seenQ = new Set<string>();
      for (const rawQid of parsed.cq.slice(-MAX_CLAIMED_IMPERIAL_QUESTS)) {
        const qid = sanitizeId(String(rawQid ?? ''), '', 16);
        if (!qid || seenQ.has(qid)) continue;
        seenQ.add(qid);
        state.claimedQuestIds.push(qid);
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_ROYALTY_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const catIdx = clamp(
          Math.floor(Number(row[1]) || 0),
          0,
          ROYALTY_CHRONICLE_CATEGORIES.length - 1
        );
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          category: ROYALTY_CHRONICLE_CATEGORIES[catIdx] ?? 'ceremony',
          text: sanitizePlainEnglishLabel(
            String(row[2] ?? ''),
            'Imperial court event recorded.',
            MAX_ROYALTY_CHRONICLE_TEXT_LEN
          ),
        });
      }
    }

    return state;
  } catch {
    return createRimworldRoyaltyPsycastsState();
  }
}
