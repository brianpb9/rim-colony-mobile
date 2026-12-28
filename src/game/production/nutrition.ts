import { SECONDS_PER_DAY } from '../constants';
import {
  comfortNeed,
  dishes,
  ingredients,
  pantry,
  recipes,
  settleKitchen,
  type Dish,
  type Ingredient,
} from '../recipes';
import type { GameState, Pawn, Thought, Tile } from '../types';

// ============================================================================
// RF-292: Nutrition, Long-Term Adequacy, Diet Variety & Measured Substitution
// ============================================================================

export type NutrientGroup = 'protein' | 'grain' | 'greens' | 'herbal';
export const NUTRIENT_GROUPS: readonly NutrientGroup[] = [
  'protein',
  'grain',
  'greens',
  'herbal',
] as const;

export type AdequacyStatus = 'thriving' | 'adequate' | 'imbalanced' | 'malnourished';
export type VarietyStatus = 'monotonous' | 'plain' | 'varied' | 'rich_variety';

export interface DishNutritionProfile {
  dish: Dish;
  label: string;
  /** Immediate hunger/stomach satisfaction (0..100 scale added on top of base meal fill). */
  satiety: number;
  /** Long-term nutrient replenishment across the four nutritional pillars. */
  nutrients: Record<NutrientGroup, number>;
  /** Extra injury/illness recovery speed contribution when the diner is wounded or ill. */
  recoveryBonus: number;
  baseMood: number;
  comfort: number;
}

export interface SubstitutionOption {
  substitute: Ingredient;
  /** Number of substitute units required to replace 1 unit of the missing primary ingredient. */
  ratio: number;
  /** Mood adjustment per substituted ingredient line (usually 0 or -1). */
  moodDelta: number;
  /** Multiplier applied to satiety contribution of this dish when substituted. */
  satietyFactor: number;
  /** Multiplier applied to long-term nutrient value when substituted. */
  nutrientFactor: number;
  note: string;
}

export interface SubstitutionLine {
  missing: Ingredient;
  substitute: Ingredient;
  missingUnits: number;
  substituteUnits: number;
  ratio: number;
  moodDelta: number;
  note: string;
}

export interface SubstitutionPlan {
  dish: Dish;
  feasible: boolean;
  usedSubstitution: boolean;
  primaryUsed: Partial<Record<Ingredient, number>>;
  substitutions: SubstitutionLine[];
  /** Exact total units debited per named ingredient (primary + substitute combined). */
  totalIngredientDebit: Partial<Record<Ingredient, number>>;
  /** Exact total raw_food debited from state.resources.raw_food. */
  totalRawCost: number;
  /** Exact medicine debited if herbal fortification was requested and funded. */
  herbMedicineCost: number;
  effectiveProfile: DishNutritionProfile;
  shortageReason?: string;
}

export interface SubstitutionLedgerEntry {
  id: string;
  day: number;
  hour: number;
  cookId: string;
  cookName: string;
  dish: Dish;
  substituted: boolean;
  rawBefore: number;
  rawAfter: number;
  rawDebited: number;
  mealsBefore: number;
  mealsAfter: number;
  medicineDebited: number;
  ingredientsDebited: Partial<Record<Ingredient, number>>;
  substitutions: SubstitutionLine[];
}

export interface MealIntakeRecord {
  day: number;
  hour: number;
  dish: Dish;
  substituted: boolean;
  fortified: boolean;
  satietyGained: number;
  nutrientsGained: Record<NutrientGroup, number>;
  recoveryBonus: number;
}

export interface ColonistNutritionState {
  pawnId: string;
  levels: Record<NutrientGroup, number>;
  history: MealIntakeRecord[];
  lastDecayDay: number;
  lastDecayHour: number;
  /** Remaining hours of active dietary recovery boost from restorative meals. */
  recoveryBoostHours: number;
  recoveryBoostStrength: number;
}

export interface NutritionAssessment {
  pawnId: string;
  levels: Record<NutrientGroup, number>;
  overallScore: number;
  adequacy: AdequacyStatus;
  deficientGroups: NutrientGroup[];
  variety: VarietyStatus;
  distinctDishesInWindow: number;
  recentMealsInWindow: number;
  consecutiveSameDish: number;
  adequacyMoodDelta: number;
  varietyMoodDelta: number;
  totalMoodDelta: number;
  workSpeedMult: number;
  healRateMult: number;
  immunityMult: number;
  summary: string;
}

export interface NutritionLedger {
  version: 1;
  colonists: Record<string, ColonistNutritionState>;
  cookLog: SubstitutionLedgerEntry[];
  preparedQueue: Array<{
    dish: Dish;
    substituted: boolean;
    fortified: boolean;
    profile: DishNutritionProfile;
    cookedDay: number;
  }>;
  serial: number;
}

export interface DishRecommendation {
  dish: Dish | null;
  plan: SubstitutionPlan | null;
  priorityNutrient: NutrientGroup | null;
  woundedCount: number;
  reason: string;
}

export const VARIETY_WINDOW_DAYS = 4;
const MAX_HISTORY_PER_PAWN = 16;
const MAX_COOK_LOG = 48;
const MAX_PREPARED_QUEUE = 64;

export const INGREDIENT_NUTRIENT_GROUP: Record<Ingredient, NutrientGroup> = {
  meat: 'protein',
  beans: 'protein',
  rice: 'grain',
  wheat: 'grain',
  barley: 'grain',
  maize: 'grain',
  potato: 'grain',
  sweetpotato: 'grain',
  berries: 'greens',
  tomato: 'greens',
  squash: 'greens',
};

/**
 * Distinct satiety vs long-term nutritional adequacy profile for every RimFront dish.
 * High-satiety plain foods (standard, baked, cakes) fill the stomach quickly without
 * supplying balanced protein/greens/herbal nutrients over multi-day windows.
 */
export const DISH_NUTRITION_PROFILES: Record<Dish, DishNutritionProfile> = {
  standard: {
    dish: 'standard',
    label: 'Everyday meal',
    satiety: 72,
    nutrients: { protein: 7, grain: 16, greens: 4, herbal: 0 },
    recoveryBonus: 0,
    baseMood: 0,
    comfort: 0,
  },
  riceBowl: {
    dish: 'riceBowl',
    label: 'Hearth rice bowl',
    satiety: 74,
    nutrients: { protein: 6, grain: 28, greens: 6, herbal: 4 },
    recoveryBonus: 0.04,
    baseMood: 2,
    comfort: 4,
  },
  berryCakes: {
    dish: 'berryCakes',
    label: 'Berry griddlecakes',
    satiety: 70,
    nutrients: { protein: 5, grain: 20, greens: 24, herbal: 6 },
    recoveryBonus: 0.05,
    baseMood: 4,
    comfort: 0,
  },
  stew: {
    dish: 'stew',
    label: 'Hunter’s stew',
    satiety: 88,
    nutrients: { protein: 30, grain: 18, greens: 8, herbal: 8 },
    recoveryBonus: 0.16,
    baseMood: 2,
    comfort: 0,
  },
  porridge: {
    dish: 'porridge',
    label: 'Ember porridge',
    satiety: 75,
    nutrients: { protein: 10, grain: 24, greens: 20, herbal: 26 },
    recoveryBonus: 0.24,
    baseMood: 1,
    comfort: 3,
  },
  soup: {
    dish: 'soup',
    label: 'Bean pot',
    satiety: 80,
    nutrients: { protein: 24, grain: 12, greens: 12, herbal: 10 },
    recoveryBonus: 0.12,
    baseMood: 2,
    comfort: 2,
  },
  baked: {
    dish: 'baked',
    label: 'Ash-baked potato',
    satiety: 84,
    nutrients: { protein: 5, grain: 26, greens: 6, herbal: 0 },
    recoveryBonus: 0,
    baseMood: 1,
    comfort: 1,
  },
  cakes: {
    dish: 'cakes',
    label: 'Maize cakes',
    satiety: 76,
    nutrients: { protein: 5, grain: 25, greens: 5, herbal: 0 },
    recoveryBonus: 0,
    baseMood: 3,
    comfort: 0,
  },
  flatbread: {
    dish: 'flatbread',
    label: 'Skillet flatbread',
    satiety: 79,
    nutrients: { protein: 7, grain: 28, greens: 4, herbal: 2 },
    recoveryBonus: 0.02,
    baseMood: 2,
    comfort: 1,
  },
  broth: {
    dish: 'broth',
    label: 'Barley broth',
    satiety: 68,
    nutrients: { protein: 12, grain: 18, greens: 12, herbal: 24 },
    recoveryBonus: 0.22,
    baseMood: 1,
    comfort: 4,
  },
  roast: {
    dish: 'roast',
    label: 'Roast squash',
    satiety: 78,
    nutrients: { protein: 6, grain: 14, greens: 28, herbal: 8 },
    recoveryBonus: 0.08,
    baseMood: 2,
    comfort: 3,
  },
  mash: {
    dish: 'mash',
    label: 'Honeyroot mash',
    satiety: 80,
    nutrients: { protein: 6, grain: 22, greens: 16, herbal: 4 },
    recoveryBonus: 0.05,
    baseMood: 3,
    comfort: 1,
  },
  chili: {
    dish: 'chili',
    label: 'Red valley chili',
    satiety: 90,
    nutrients: { protein: 30, grain: 12, greens: 22, herbal: 12 },
    recoveryBonus: 0.18,
    baseMood: 5,
    comfort: 3,
  },
  skewer: {
    dish: 'skewer',
    label: 'Fireside skewers',
    satiety: 85,
    nutrients: { protein: 32, grain: 6, greens: 16, herbal: 4 },
    recoveryBonus: 0.12,
    baseMood: 4,
    comfort: 1,
  },
  venison: {
    dish: 'venison',
    label: 'Peppered roast',
    satiety: 84,
    nutrients: { protein: 34, grain: 4, greens: 4, herbal: 2 },
    recoveryBonus: 0.14,
    baseMood: 1,
    comfort: 0,
  },
  feast: {
    dish: 'feast',
    label: 'Harvest feast',
    satiety: 95,
    nutrients: { protein: 30, grain: 26, greens: 28, herbal: 18 },
    recoveryBonus: 0.25,
    baseMood: 7,
    comfort: 5,
  },
};

/**
 * Explicit, measured substitution rules per primary ingredient.
 * Ratios >= 1 guarantee conservation (substituting a less-dense crop costs MORE raw units,
 * never less, and never creates phantom food).
 */
export const SUBSTITUTION_RULES: Record<Ingredient, readonly SubstitutionOption[]> = {
  meat: [
    {
      substitute: 'beans',
      ratio: 2,
      moodDelta: -1,
      satietyFactor: 0.94,
      nutrientFactor: 0.92,
      note: '2 beans replace 1 meat (legume protein stretch)',
    },
  ],
  beans: [
    {
      substitute: 'meat',
      ratio: 1,
      moodDelta: 0,
      satietyFactor: 1.0,
      nutrientFactor: 1.0,
      note: '1 meat replaces 1 beans',
    },
    {
      substitute: 'potato',
      ratio: 2,
      moodDelta: -1,
      satietyFactor: 0.96,
      nutrientFactor: 0.78,
      note: '2 potatoes stretch 1 beans (lower protein)',
    },
  ],
  rice: [
    { substitute: 'barley', ratio: 1, moodDelta: 0, satietyFactor: 0.98, nutrientFactor: 0.98, note: '1 barley replaces 1 rice' },
    { substitute: 'wheat', ratio: 1, moodDelta: 0, satietyFactor: 0.98, nutrientFactor: 0.98, note: '1 wheat replaces 1 rice' },
    { substitute: 'maize', ratio: 1, moodDelta: -1, satietyFactor: 0.95, nutrientFactor: 0.94, note: '1 maize replaces 1 rice' },
    { substitute: 'potato', ratio: 1, moodDelta: -1, satietyFactor: 0.96, nutrientFactor: 0.92, note: '1 potato replaces 1 rice' },
    { substitute: 'sweetpotato', ratio: 1, moodDelta: 0, satietyFactor: 0.96, nutrientFactor: 0.95, note: '1 sweet potato replaces 1 rice' },
  ],
  wheat: [
    { substitute: 'barley', ratio: 1, moodDelta: 0, satietyFactor: 0.98, nutrientFactor: 0.98, note: '1 barley replaces 1 wheat' },
    { substitute: 'rice', ratio: 1, moodDelta: 0, satietyFactor: 0.98, nutrientFactor: 0.96, note: '1 rice replaces 1 wheat' },
    { substitute: 'maize', ratio: 1, moodDelta: -1, satietyFactor: 0.94, nutrientFactor: 0.93, note: '1 maize replaces 1 wheat' },
  ],
  barley: [
    { substitute: 'wheat', ratio: 1, moodDelta: 0, satietyFactor: 0.98, nutrientFactor: 0.98, note: '1 wheat replaces 1 barley' },
    { substitute: 'rice', ratio: 1, moodDelta: 0, satietyFactor: 0.97, nutrientFactor: 0.95, note: '1 rice replaces 1 barley' },
    { substitute: 'maize', ratio: 1, moodDelta: -1, satietyFactor: 0.94, nutrientFactor: 0.92, note: '1 maize replaces 1 barley' },
  ],
  maize: [
    { substitute: 'wheat', ratio: 1, moodDelta: 0, satietyFactor: 0.98, nutrientFactor: 0.98, note: '1 wheat replaces 1 maize' },
    { substitute: 'rice', ratio: 1, moodDelta: 0, satietyFactor: 0.98, nutrientFactor: 0.97, note: '1 rice replaces 1 maize' },
    { substitute: 'barley', ratio: 1, moodDelta: 0, satietyFactor: 0.97, nutrientFactor: 0.97, note: '1 barley replaces 1 maize' },
    { substitute: 'potato', ratio: 1, moodDelta: -1, satietyFactor: 0.95, nutrientFactor: 0.92, note: '1 potato replaces 1 maize' },
  ],
  potato: [
    { substitute: 'sweetpotato', ratio: 1, moodDelta: 0, satietyFactor: 1.0, nutrientFactor: 1.0, note: '1 sweet potato replaces 1 potato' },
    { substitute: 'squash', ratio: 1, moodDelta: 0, satietyFactor: 0.95, nutrientFactor: 0.98, note: '1 squash replaces 1 potato' },
    { substitute: 'rice', ratio: 1, moodDelta: -1, satietyFactor: 0.94, nutrientFactor: 0.94, note: '1 rice replaces 1 potato' },
  ],
  sweetpotato: [
    { substitute: 'potato', ratio: 1, moodDelta: -1, satietyFactor: 0.98, nutrientFactor: 0.94, note: '1 potato replaces 1 sweet potato' },
    { substitute: 'squash', ratio: 1, moodDelta: 0, satietyFactor: 0.96, nutrientFactor: 0.98, note: '1 squash replaces 1 sweet potato' },
  ],
  tomato: [
    { substitute: 'squash', ratio: 1, moodDelta: -1, satietyFactor: 0.96, nutrientFactor: 0.95, note: '1 squash replaces 1 tomato' },
    { substitute: 'berries', ratio: 1, moodDelta: -1, satietyFactor: 0.94, nutrientFactor: 0.95, note: '1 berries replaces 1 tomato' },
  ],
  squash: [
    { substitute: 'sweetpotato', ratio: 1, moodDelta: 0, satietyFactor: 0.98, nutrientFactor: 0.96, note: '1 sweet potato replaces 1 squash' },
    { substitute: 'potato', ratio: 1, moodDelta: -1, satietyFactor: 0.97, nutrientFactor: 0.90, note: '1 potato replaces 1 squash' },
    { substitute: 'tomato', ratio: 2, moodDelta: -1, satietyFactor: 0.92, nutrientFactor: 0.95, note: '2 tomatoes replace 1 squash' },
  ],
  berries: [
    { substitute: 'tomato', ratio: 1, moodDelta: -1, satietyFactor: 0.95, nutrientFactor: 0.94, note: '1 tomato replaces 1 berries' },
    { substitute: 'sweetpotato', ratio: 1, moodDelta: -1, satietyFactor: 0.96, nutrientFactor: 0.90, note: '1 sweet potato replaces 1 berries' },
  ],
};

const DAILY_DECAY: Record<NutrientGroup, number> = {
  protein: 14,
  grain: 16,
  greens: 12,
  herbal: 8,
};

const stateNutritionLedgers = new WeakMap<GameState, NutritionLedger>();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function stockInt(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function validDish(v: unknown): v is Dish {
  return typeof v === 'string' && (dishes as readonly string[]).includes(v);
}

function validIngredient(v: unknown): v is Ingredient {
  return typeof v === 'string' && (ingredients as readonly string[]).includes(v);
}

function cloneProfile(p: DishNutritionProfile): DishNutritionProfile {
  return {
    ...p,
    nutrients: { ...p.nutrients },
  };
}

export function createNutritionLedger(): NutritionLedger {
  return {
    version: 1,
    colonists: {},
    cookLog: [],
    preparedQueue: [],
    serial: 0,
  };
}

export function getNutritionLedger(state: GameState): NutritionLedger {
  let ledger = stateNutritionLedgers.get(state);
  if (!ledger) {
    ledger = createNutritionLedger();
    stateNutritionLedgers.set(state, ledger);
  }
  return ledger;
}

export function createColonistNutritionState(
  pawnId: string,
  day = 1,
  hour = 8
): ColonistNutritionState {
  return {
    pawnId,
    levels: {
      protein: 65,
      grain: 70,
      greens: 62,
      herbal: 48,
    },
    history: [],
    lastDecayDay: day,
    lastDecayHour: hour,
    recoveryBoostHours: 0,
    recoveryBoostStrength: 0,
  };
}

export function getColonistNutrition(
  state: GameState,
  pawnId: string
): ColonistNutritionState {
  const ledger = getNutritionLedger(state);
  let record = ledger.colonists[pawnId];
  if (!record) {
    record = createColonistNutritionState(pawnId, state.day, Math.floor(state.hour));
    ledger.colonists[pawnId] = record;
  }
  return record;
}

/**
 * Resolve a recipe against real pantry inventory with optional measured substitution.
 * Strictly prohibits phantom food: anonymous raw_food can only fund `standard`,
 * and every substituted unit must exist in `pantry(state)` and `state.resources.raw_food`.
 */
export function planRecipeSubstitution(
  state: GameState,
  dish: Dish,
  options?: { allowSubstitution?: boolean; fortifyWithHerb?: boolean }
): SubstitutionPlan {
  const allowSub = options?.allowSubstitution ?? true;
  const fortify = options?.fortifyWithHerb ?? false;
  const recipe = recipes[dish];
  const baseProfile = cloneProfile(DISH_NUTRITION_PROFILES[dish]);
  const rawAvail = stockInt(state.resources.raw_food);
  const available = { ...pantry(state) };
  const medAvail = stockInt(state.resources.medicine);

  if (fortify && medAvail < 1) {
    return {
      dish,
      feasible: false,
      usedSubstitution: false,
      primaryUsed: {},
      substitutions: [],
      totalIngredientDebit: {},
      totalRawCost: recipe.raw,
      herbMedicineCost: 1,
      effectiveProfile: baseProfile,
      shortageReason: 'Need 1 medicine for herbal fortification.',
    };
  }

  // Standard meal draws directly from generic raw_food (no named ingredient requirement).
  if (dish === 'standard') {
    const feasible = rawAvail >= recipe.raw;
    const effective = cloneProfile(baseProfile);
    if (fortify) {
      effective.nutrients.herbal = Math.min(40, effective.nutrients.herbal + 18);
      effective.recoveryBonus = Number((effective.recoveryBonus + 0.16).toFixed(2));
    }
    return {
      dish,
      feasible,
      usedSubstitution: false,
      primaryUsed: {},
      substitutions: [],
      totalIngredientDebit: {},
      totalRawCost: recipe.raw,
      herbMedicineCost: fortify ? 1 : 0,
      effectiveProfile: effective,
      shortageReason: feasible ? undefined : `Need ${recipe.raw - rawAvail} more raw food.`,
    };
  }

  // Step 1: Reserve exact primary ingredients first so no ingredient is double-counted
  // as both a primary requirement and a substitute for another missing slot.
  const primaryUsed: Partial<Record<Ingredient, number>> = {};
  const missingEntries: Array<{ ing: Ingredient; shortfall: number }> = [];

  for (const ing of ingredients) {
    const req = recipe.use[ing] ?? 0;
    if (req <= 0) continue;
    const takePrimary = Math.min(available[ing], req);
    if (takePrimary > 0) {
      primaryUsed[ing] = takePrimary;
      available[ing] -= takePrimary;
    }
    if (takePrimary < req) {
      missingEntries.push({ ing, shortfall: req - takePrimary });
    }
  }

  // Step 2: Resolve shortfalls strictly via measured substitution rules from remaining stock.
  const substitutions: SubstitutionLine[] = [];
  const unmet: string[] = [];

  for (const entry of missingEntries) {
    let remaining = entry.shortfall;
    if (allowSub) {
      const rules = SUBSTITUTION_RULES[entry.ing] ?? [];
      for (const rule of rules) {
        if (remaining <= 0) break;
        const maxCovered = Math.floor(available[rule.substitute] / rule.ratio);
        if (maxCovered <= 0) continue;
        const covered = Math.min(remaining, maxCovered);
        const subUnits = covered * rule.ratio;
        available[rule.substitute] -= subUnits;
        remaining -= covered;
        substitutions.push({
          missing: entry.ing,
          substitute: rule.substitute,
          missingUnits: covered,
          substituteUnits: subUnits,
          ratio: rule.ratio,
          moodDelta: rule.moodDelta,
          note: rule.note,
        });
      }
    }
    if (remaining > 0) {
      unmet.push(`${remaining} ${entry.ing}`);
    }
  }

  // Combine total named debits and calculate exact raw_food requirement.
  const totalIngredientDebit: Partial<Record<Ingredient, number>> = {};
  let totalNamedUnits = 0;
  for (const ing of ingredients) {
    const pCount = primaryUsed[ing] ?? 0;
    const sCount = substitutions
      .filter((s) => s.substitute === ing)
      .reduce((acc, s) => acc + s.substituteUnits, 0);
    const sum = pCount + sCount;
    if (sum > 0) {
      totalIngredientDebit[ing] = sum;
      totalNamedUnits += sum;
    }
  }

  const totalRawCost = Math.max(recipe.raw, totalNamedUnits);

  // Compute effective profile adjusted for measured substitutions + optional herbal fortification.
  const effective = cloneProfile(baseProfile);
  if (substitutions.length > 0) {
    let satietyFactor = 1;
    let nutrientFactor = 1;
    let moodPenalty = 0;
    for (const line of substitutions) {
      const rule = SUBSTITUTION_RULES[line.missing]?.find(
        (r) => r.substitute === line.substitute
      );
      if (rule) {
        satietyFactor = Math.min(satietyFactor, rule.satietyFactor);
        nutrientFactor = Math.min(nutrientFactor, rule.nutrientFactor);
        moodPenalty += rule.moodDelta;
      }
    }
    effective.satiety = Math.round(effective.satiety * satietyFactor);
    effective.baseMood = Math.max(0, effective.baseMood + moodPenalty);
    for (const group of NUTRIENT_GROUPS) {
      effective.nutrients[group] = Math.round(effective.nutrients[group] * nutrientFactor);
    }
  }
  if (fortify) {
    effective.nutrients.herbal = Math.min(40, effective.nutrients.herbal + 18);
    effective.recoveryBonus = Number((effective.recoveryBonus + 0.16).toFixed(2));
  }

  if (unmet.length > 0) {
    return {
      dish,
      feasible: false,
      usedSubstitution: substitutions.length > 0,
      primaryUsed,
      substitutions,
      totalIngredientDebit,
      totalRawCost,
      herbMedicineCost: fortify ? 1 : 0,
      effectiveProfile: effective,
      shortageReason: `Short of ${unmet.join(' and ')} (no valid substitute available).`,
    };
  }

  if (rawAvail < totalRawCost) {
    return {
      dish,
      feasible: false,
      usedSubstitution: substitutions.length > 0,
      primaryUsed,
      substitutions,
      totalIngredientDebit,
      totalRawCost,
      herbMedicineCost: fortify ? 1 : 0,
      effectiveProfile: effective,
      shortageReason: `Need ${totalRawCost - rawAvail} more raw food.`,
    };
  }

  return {
    dish,
    feasible: true,
    usedSubstitution: substitutions.length > 0,
    primaryUsed,
    substitutions,
    totalIngredientDebit,
    totalRawCost,
    herbMedicineCost: fortify ? 1 : 0,
    effectiveProfile: effective,
  };
}

/**
 * Execute a single atomic cooking transaction using exact primary or measured substitute stock.
 * Guarantees strict ledger conservation: never leaves negative stock, never creates phantom meals.
 */
export function cookWithSubstitution(
  state: GameState,
  cook: Pawn,
  dish: Dish,
  options?: { allowSubstitution?: boolean; fortifyWithHerb?: boolean }
): { ok: boolean; plan: SubstitutionPlan; entry?: SubstitutionLedgerEntry; reason?: string } {
  if (cook.dead || cook.downed || cook.faction !== 'colony') {
    const plan = planRecipeSubstitution(state, dish, options);
    return { ok: false, plan, reason: 'Cook is unavailable.' };
  }

  settleKitchen(state);
  const plan = planRecipeSubstitution(state, dish, options);
  if (!plan.feasible) {
    return { ok: false, plan, reason: plan.shortageReason ?? 'Insufficient ingredients.' };
  }

  // Final strict atomic stock verification before any mutation.
  const rawBefore = stockInt(state.resources.raw_food);
  const mealsBefore = stockInt(state.resources.meal);
  const medBefore = stockInt(state.resources.medicine);
  const goodsSnapshot = pantry(state);

  if (rawBefore < plan.totalRawCost || medBefore < plan.herbMedicineCost) {
    return { ok: false, plan, reason: 'Stock changed before debit.' };
  }
  for (const ing of ingredients) {
    const debit = plan.totalIngredientDebit[ing] ?? 0;
    if (debit > goodsSnapshot[ing]) {
      return { ok: false, plan, reason: `Insufficient ${ing} in pantry.` };
    }
  }

  // Apply atomic debits and single meal credit.
  state.resources.raw_food = rawBefore - plan.totalRawCost;
  if (plan.herbMedicineCost > 0) {
    state.resources.medicine = medBefore - plan.herbMedicineCost;
  }
  state.resources.meal = mealsBefore + 1;
  state.stats.mealsCooked = (state.stats.mealsCooked ?? 0) + 1;
  if (cook.lifeStats) {
    cook.lifeStats.mealsCooked += 1;
  }

  if (state.kitchen?.version === 1) {
    if (dish !== 'standard') {
      for (const ing of ingredients) {
        const debit = plan.totalIngredientDebit[ing] ?? 0;
        if (debit > 0) {
          state.kitchen.goods[ing] = Math.max(0, state.kitchen.goods[ing] - debit);
        }
      }
    }
    state.kitchen.raw = stockInt(state.resources.raw_food);
    state.kitchen.meals = stockInt(state.resources.meal);
    state.kitchen.latest = { name: cook.name, dish, day: state.day };
    settleKitchen(state);
  }

  const ledger = getNutritionLedger(state);
  const entry: SubstitutionLedgerEntry = {
    id: `nut-${++ledger.serial}`,
    day: state.day,
    hour: Math.floor(state.hour),
    cookId: cook.id,
    cookName: cook.name,
    dish,
    substituted: plan.usedSubstitution,
    rawBefore,
    rawAfter: stockInt(state.resources.raw_food),
    rawDebited: plan.totalRawCost,
    mealsBefore,
    mealsAfter: stockInt(state.resources.meal),
    medicineDebited: plan.herbMedicineCost,
    ingredientsDebited: { ...plan.totalIngredientDebit },
    substitutions: plan.substitutions.map((s) => ({ ...s })),
  };
  ledger.cookLog.push(entry);
  if (ledger.cookLog.length > MAX_COOK_LOG) {
    ledger.cookLog.splice(0, ledger.cookLog.length - MAX_COOK_LOG);
  }

  ledger.preparedQueue.push({
    dish,
    substituted: plan.usedSubstitution,
    fortified: plan.herbMedicineCost > 0,
    profile: cloneProfile(plan.effectiveProfile),
    cookedDay: state.day,
  });
  if (ledger.preparedQueue.length > MAX_PREPARED_QUEUE) {
    ledger.preparedQueue.shift();
  }

  return { ok: true, plan, entry };
}

function isPawnInjuredOrIll(pawn: Pawn): boolean {
  if (pawn.hp < pawn.maxHp * 0.99 || pawn.bleeding > 0 || !!pawn.illness) return true;
  return Object.values(pawn.bodyParts ?? {}).some(
    (part) => part.status === 'wounded' || part.status === 'critical' || part.bleeding > 0
  );
}

/**
 * Advance long-term nutrient decay for a colonist by `elapsedHours` (e.g., 24 for 1 day).
 * Injured/ill colonists burn protein and herbal stores slightly faster while healing.
 */
export function advanceColonistNutrition(
  state: GameState,
  pawn: Pawn,
  elapsedHours: number
): ColonistNutritionState {
  const record = getColonistNutrition(state, pawn.id);
  if (!Number.isFinite(elapsedHours) || elapsedHours <= 0) return record;

  const days = elapsedHours / 24;
  const injured = isPawnInjuredOrIll(pawn);
  for (const group of NUTRIENT_GROUPS) {
    const injuryFactor = injured && (group === 'protein' || group === 'herbal') ? 1.2 : 1;
    const loss = DAILY_DECAY[group] * days * injuryFactor;
    record.levels[group] = Number(clamp(record.levels[group] - loss, 0, 100).toFixed(2));
  }

  record.recoveryBoostHours = Math.max(0, Number((record.recoveryBoostHours - elapsedHours).toFixed(2)));
  if (record.recoveryBoostHours <= 0) {
    record.recoveryBoostStrength = 0;
  }
  record.lastDecayDay = state.day;
  record.lastDecayHour = Math.floor(state.hour);
  return record;
}

/**
 * Advance nutrition decay across all living colony pawns by `elapsedHours`.
 */
export function stepColonyNutrition(state: GameState, elapsedHours: number): void {
  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead) continue;
    advanceColonistNutrition(state, pawn, elapsedHours);
  }
}

function upsertThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSeconds: number,
  now: number
): void {
  const existing = pawn.thoughts.find((t) => t.id === id);
  const next: Thought = {
    id,
    label,
    moodDelta,
    expiresAt: now + durationSeconds,
  };
  if (existing) {
    Object.assign(existing, next);
  } else {
    pawn.thoughts.push(next);
  }
}

/**
 * Record a colonist consuming a meal (either from the prepared queue or an explicit dish profile).
 * Separately updates immediate satiety (`pawn.food`), long-term nutrient reserves, diet variety
 * history, injury-recovery diet boost, and non-stacking mood thoughts.
 */
export function recordMealConsumption(
  state: GameState,
  pawn: Pawn,
  options?: {
    dish?: Dish;
    profile?: DishNutritionProfile;
    substituted?: boolean;
    fortified?: boolean;
    debitMealStock?: boolean;
    applyThoughts?: boolean;
  }
): { ok: boolean; assessment: NutritionAssessment; intake?: MealIntakeRecord; reason?: string } {
  if (pawn.dead || pawn.faction !== 'colony') {
    return { ok: false, assessment: evaluateColonistNutrition(state, pawn), reason: 'Invalid diner.' };
  }

  const ledger = getNutritionLedger(state);
  const debitStock = options?.debitMealStock ?? false;
  if (debitStock) {
    if (stockInt(state.resources.meal) < 1) {
      return {
        ok: false,
        assessment: evaluateColonistNutrition(state, pawn),
        reason: 'No meals in colony stockpile.',
      };
    }
    state.resources.meal = stockInt(state.resources.meal) - 1;
    if (state.kitchen) {
      state.kitchen.meals = stockInt(state.resources.meal);
    }
  }

  let dish: Dish = options?.dish ?? 'standard';
  let substituted = options?.substituted ?? false;
  let fortified = options?.fortified ?? false;
  let profile = options?.profile ? cloneProfile(options.profile) : undefined;

  if (!profile && !options?.dish && ledger.preparedQueue.length > 0) {
    // Prefer restorative/herbal dishes for injured or grieving colonists when available.
    const needsCare = isPawnInjuredOrIll(pawn) || !!comfortNeed(state, pawn);
    const preferredIdx = needsCare
      ? ledger.preparedQueue.findIndex((m) => m.profile.recoveryBonus >= 0.14 || m.fortified)
      : ledger.preparedQueue.findIndex((m) => m.dish !== 'porridge');
    const idx = preferredIdx >= 0 ? preferredIdx : 0;
    const queued = ledger.preparedQueue.splice(idx, 1)[0];
    dish = queued.dish;
    substituted = queued.substituted;
    fortified = queued.fortified;
    profile = cloneProfile(queued.profile);
  }

  if (!profile) {
    profile = cloneProfile(DISH_NUTRITION_PROFILES[dish]);
    if (fortified) {
      profile.nutrients.herbal = Math.min(40, profile.nutrients.herbal + 18);
      profile.recoveryBonus = Number((profile.recoveryBonus + 0.16).toFixed(2));
    }
  }

  // 1. Immediate satiety (distinct from long-term adequacy).
  const beforeFood = pawn.food;
  pawn.food = clamp(pawn.food + profile.satiety, 0, 100);
  const satietyGained = Number((pawn.food - beforeFood).toFixed(2));

  // 2. Long-term nutrient replenishment.
  const record = getColonistNutrition(state, pawn.id);
  const nutrientsGained: Record<NutrientGroup, number> = {
    protein: 0,
    grain: 0,
    greens: 0,
    herbal: 0,
  };
  for (const group of NUTRIENT_GROUPS) {
    const before = record.levels[group];
    const after = clamp(before + profile.nutrients[group], 0, 100);
    record.levels[group] = Number(after.toFixed(2));
    nutrientsGained[group] = Number((after - before).toFixed(2));
  }

  // 3. Injury/illness recovery diet boost.
  const injured = isPawnInjuredOrIll(pawn);
  if (profile.recoveryBonus > 0 && (injured || profile.recoveryBonus >= 0.15)) {
    record.recoveryBoostHours = Math.max(record.recoveryBoostHours, injured ? 18 : 12);
    record.recoveryBoostStrength = Math.max(record.recoveryBoostStrength, profile.recoveryBonus);
  }

  const intake: MealIntakeRecord = {
    day: state.day,
    hour: Math.floor(state.hour),
    dish,
    substituted,
    fortified,
    satietyGained,
    nutrientsGained,
    recoveryBonus: profile.recoveryBonus,
  };
  record.history.push(intake);
  if (record.history.length > MAX_HISTORY_PER_PAWN) {
    record.history.splice(0, record.history.length - MAX_HISTORY_PER_PAWN);
  }

  const assessment = evaluateColonistNutrition(state, pawn);
  if (options?.applyThoughts ?? true) {
    applyNutritionThoughts(state, pawn, assessment);
  }
  return { ok: true, assessment, intake };
}

/**
 * Evaluate a colonist's long-term nutritional adequacy, multi-day diet variety vs monotony,
 * and concrete injury/illness recovery multipliers.
 */
export function evaluateColonistNutrition(
  state: GameState,
  pawn: Pawn
): NutritionAssessment {
  const record = getColonistNutrition(state, pawn.id);
  const { protein, grain, greens, herbal } = record.levels;
  const overallScore = Number(
    (protein * 0.34 + grain * 0.28 + greens * 0.24 + herbal * 0.14).toFixed(1)
  );

  const coreGroups: NutrientGroup[] = ['protein', 'grain', 'greens'];
  const deficientGroups = NUTRIENT_GROUPS.filter((g) => record.levels[g] < 35);
  const severelyLowCore = coreGroups.some((g) => record.levels[g] < 18);
  const lowCore = coreGroups.some((g) => record.levels[g] < 35);

  let adequacy: AdequacyStatus;
  let adequacyMoodDelta = 0;
  let workSpeedMult = 1;
  let baseHealMult = 1;
  let baseImmunityMult = 1;

  if (severelyLowCore || overallScore < 28) {
    adequacy = 'malnourished';
    adequacyMoodDelta = -7;
    workSpeedMult = 0.88;
    baseHealMult = 0.72;
    baseImmunityMult = 0.8;
  } else if (lowCore || overallScore < 45) {
    adequacy = 'imbalanced';
    adequacyMoodDelta = -3;
    workSpeedMult = 0.95;
    baseHealMult = 0.88;
    baseImmunityMult = 0.92;
  } else if (overallScore >= 72 && coreGroups.every((g) => record.levels[g] >= 60)) {
    adequacy = 'thriving';
    adequacyMoodDelta = 3;
    workSpeedMult = 1.05;
    baseHealMult = 1.12;
    baseImmunityMult = 1.1;
  } else {
    adequacy = 'adequate';
  }

  // Multi-day diet variety window (last VARIETY_WINDOW_DAYS days).
  const minDay = Math.max(1, state.day - VARIETY_WINDOW_DAYS + 1);
  const windowMeals = record.history.filter((m) => m.day >= minDay);
  const distinctDishes = new Set(windowMeals.map((m) => m.dish)).size;

  let consecutiveSameDish = 0;
  if (windowMeals.length > 0) {
    const latestDish = windowMeals[windowMeals.length - 1].dish;
    for (let i = windowMeals.length - 1; i >= 0; i--) {
      if (windowMeals[i].dish === latestDish) consecutiveSameDish++;
      else break;
    }
  }

  let variety: VarietyStatus = 'plain';
  let varietyMoodDelta = 0;
  if (consecutiveSameDish >= 3 || (windowMeals.length >= 4 && distinctDishes <= 1)) {
    variety = 'monotonous';
    varietyMoodDelta = consecutiveSameDish >= 5 ? -5 : -3;
  } else if (distinctDishes >= 4) {
    variety = 'rich_variety';
    varietyMoodDelta = 5;
  } else if (distinctDishes >= 3) {
    variety = 'varied';
    varietyMoodDelta = 3;
  }

  // Injury & illness recovery diet boost.
  const injured = isPawnInjuredOrIll(pawn);
  let activeRecoveryBoost = 0;
  if (record.recoveryBoostHours > 0 && record.recoveryBoostStrength > 0) {
    activeRecoveryBoost = record.recoveryBoostStrength;
  }
  const proteinHerbalSynergy =
    injured && protein >= 60 && herbal >= 55 ? 0.1 : injured && protein >= 55 ? 0.05 : 0;
  const healRateMult = Number(
    clamp(baseHealMult + activeRecoveryBoost + proteinHerbalSynergy, 0.65, 1.55).toFixed(2)
  );
  const immunityMult = Number(
    clamp(baseImmunityMult + activeRecoveryBoost * 0.75 + (herbal >= 60 ? 0.08 : 0), 0.75, 1.45).toFixed(2)
  );

  const totalMoodDelta = adequacyMoodDelta + varietyMoodDelta;
  const parts: string[] = [
    `Adequacy: ${adequacy} (${overallScore}/100)`,
    `Diet: ${variety.replace('_', ' ')} (${distinctDishes} distinct in ${windowMeals.length} meals)`,
  ];
  if (deficientGroups.length > 0) {
    parts.push(`Low: ${deficientGroups.join(', ')}`);
  }
  if (injured && healRateMult > 1.05) {
    parts.push(`Recovery diet boost: ${Math.round((healRateMult - 1) * 100)}% faster healing`);
  }

  return {
    pawnId: pawn.id,
    levels: { ...record.levels },
    overallScore,
    adequacy,
    deficientGroups,
    variety,
    distinctDishesInWindow: distinctDishes,
    recentMealsInWindow: windowMeals.length,
    consecutiveSameDish,
    adequacyMoodDelta,
    varietyMoodDelta,
    totalMoodDelta,
    workSpeedMult,
    healRateMult,
    immunityMult,
    summary: parts.join(' · '),
  };
}

/**
 * Apply non-stacking mood thoughts reflecting current nutritional adequacy and diet variety.
 */
export function applyNutritionThoughts(
  state: GameState,
  pawn: Pawn,
  assessment = evaluateColonistNutrition(state, pawn)
): void {
  const duration = SECONDS_PER_DAY * 0.8;
  pawn.thoughts = pawn.thoughts.filter(
    (t) => t.id !== 'diet_variety' && t.id !== 'diet_adequacy'
  );
  if (assessment.varietyMoodDelta !== 0) {
    const label =
      assessment.variety === 'monotonous'
        ? 'Tired of eating the same meal'
        : assessment.variety === 'rich_variety'
          ? 'Rich frontier diet variety'
          : 'Varied colony meals';
    upsertThought(pawn, 'diet_variety', label, assessment.varietyMoodDelta, duration, state.gameTime);
  }
  if (assessment.adequacyMoodDelta !== 0) {
    const label =
      assessment.adequacy === 'thriving'
        ? 'Well-nourished & energetic'
        : assessment.adequacy === 'malnourished'
          ? `Malnourished (low ${assessment.deficientGroups.join(', ') || 'nutrients'})`
          : `Unbalanced diet (low ${assessment.deficientGroups.join(', ') || 'nutrients'})`;
    upsertThought(pawn, 'diet_adequacy', label, assessment.adequacyMoodDelta, duration, state.gameTime);
  }
}

/**
 * Recommend the best feasible dish for the colony right now based on actual pantry stock,
 * measured substitution rules, wounded colonists, and weakest colony-wide nutrient group.
 */
export function recommendNutritiousDish(
  state: GameState,
  options?: { allowSubstitution?: boolean }
): DishRecommendation {
  const allowSubstitution = options?.allowSubstitution ?? true;
  const crew = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const woundedCount = crew.filter(isPawnInjuredOrIll).length;

  const avg: Record<NutrientGroup, number> = { protein: 0, grain: 0, greens: 0, herbal: 0 };
  const recentDishes = new Set<Dish>();
  for (const p of crew) {
    const rec = getColonistNutrition(state, p.id);
    for (const g of NUTRIENT_GROUPS) avg[g] += rec.levels[g];
    const latest = rec.history[rec.history.length - 1];
    if (latest) recentDishes.add(latest.dish);
  }
  if (crew.length > 0) {
    for (const g of NUTRIENT_GROUPS) avg[g] /= crew.length;
  }

  let priorityNutrient: NutrientGroup | null = null;
  if (crew.length > 0) {
    priorityNutrient = NUTRIENT_GROUPS.reduce((weakest, g) =>
      avg[g] < avg[weakest] ? g : weakest
    );
  }

  let bestDish: Dish | null = null;
  let bestPlan: SubstitutionPlan | null = null;
  let bestScore = -Infinity;

  for (const dish of dishes) {
    const plan = planRecipeSubstitution(state, dish, { allowSubstitution });
    if (!plan.feasible) continue;
    const prof = plan.effectiveProfile;
    let score = prof.baseMood * 3 + prof.satiety * 0.25;
    if (priorityNutrient) {
      score += prof.nutrients[priorityNutrient] * 1.4;
    }
    if (woundedCount > 0) {
      score += prof.recoveryBonus * 120 + prof.nutrients.herbal * 0.6;
    }
    if (!recentDishes.has(dish) && dish !== 'standard') {
      score += 14; // Encourage variety over repeating the same dish
    }
    if (plan.usedSubstitution) {
      score -= 3; // Prefer exact ingredients when equally nutritious, but still pick substituted over plain
    }
    if (dish === 'standard') {
      score -= 10;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDish = dish;
      bestPlan = plan;
    }
  }

  if (!bestDish || !bestPlan) {
    return {
      dish: null,
      plan: null,
      priorityNutrient,
      woundedCount,
      reason: 'No feasible dish with current raw food and pantry inventory.',
    };
  }

  const subTag = bestPlan.usedSubstitution
    ? ` (using measured substitution: ${bestPlan.substitutions.map((s) => s.note).join('; ')})`
    : '';
  return {
    dish: bestDish,
    plan: bestPlan,
    priorityNutrient,
    woundedCount,
    reason: `Recommended ${recipes[bestDish].name}${subTag} for ${priorityNutrient ?? 'balanced nutrition'}${woundedCount > 0 ? ` and ${woundedCount} recovering colonist(s)` : ''}.`,
  };
}

/**
 * Compact JSON serialization safe for save/reload.
 */
export function serializeNutritionState(state: GameState): string {
  const ledger = getNutritionLedger(state);
  return JSON.stringify({
    version: 1,
    serial: ledger.serial,
    colonists: ledger.colonists,
    cookLog: ledger.cookLog.slice(-MAX_COOK_LOG),
    preparedQueue: ledger.preparedQueue.slice(-MAX_PREPARED_QUEUE),
  });
}

export function deserializeNutritionState(raw: unknown): NutritionLedger {
  const empty = createNutritionLedger();
  if (typeof raw === 'string') {
    try {
      return deserializeNutritionState(JSON.parse(raw));
    } catch {
      return empty;
    }
  }
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Partial<NutritionLedger>;
  if (obj.version !== 1) return empty;

  const serial =
    typeof obj.serial === 'number' && Number.isSafeInteger(obj.serial) && obj.serial >= 0
      ? obj.serial
      : 0;

  const colonists: Record<string, ColonistNutritionState> = {};
  if (obj.colonists && typeof obj.colonists === 'object') {
    for (const [id, rec] of Object.entries(obj.colonists)) {
      if (!id || !rec || typeof rec !== 'object') continue;
      const levels: Record<NutrientGroup, number> = {
        protein: clamp(Number(rec.levels?.protein ?? 65), 0, 100),
        grain: clamp(Number(rec.levels?.grain ?? 70), 0, 100),
        greens: clamp(Number(rec.levels?.greens ?? 62), 0, 100),
        herbal: clamp(Number(rec.levels?.herbal ?? 48), 0, 100),
      };
      const history: MealIntakeRecord[] = Array.isArray(rec.history)
        ? rec.history
            .filter((h) => h && validDish(h.dish) && Number.isFinite(h.day))
            .slice(-MAX_HISTORY_PER_PAWN)
            .map((h) => ({
              day: Math.max(1, Math.floor(h.day)),
              hour: clamp(Math.floor(Number(h.hour ?? 0)), 0, 23),
              dish: h.dish,
              substituted: Boolean(h.substituted),
              fortified: Boolean(h.fortified),
              satietyGained: Math.max(0, Number(h.satietyGained ?? 0)),
              nutrientsGained: {
                protein: Math.max(0, Number(h.nutrientsGained?.protein ?? 0)),
                grain: Math.max(0, Number(h.nutrientsGained?.grain ?? 0)),
                greens: Math.max(0, Number(h.nutrientsGained?.greens ?? 0)),
                herbal: Math.max(0, Number(h.nutrientsGained?.herbal ?? 0)),
              },
              recoveryBonus: Math.max(0, Number(h.recoveryBonus ?? 0)),
            }))
        : [];
      colonists[id] = {
        pawnId: id,
        levels,
        history,
        lastDecayDay: Math.max(1, Math.floor(Number(rec.lastDecayDay ?? 1))),
        lastDecayHour: clamp(Math.floor(Number(rec.lastDecayHour ?? 8)), 0, 23),
        recoveryBoostHours: Math.max(0, Number(rec.recoveryBoostHours ?? 0)),
        recoveryBoostStrength: Math.max(0, Number(rec.recoveryBoostStrength ?? 0)),
      };
    }
  }

  const cookLog: SubstitutionLedgerEntry[] = Array.isArray(obj.cookLog)
    ? obj.cookLog
        .filter((e) => e && typeof e.id === 'string' && validDish(e.dish))
        .slice(-MAX_COOK_LOG)
        .map((e) => {
          const cleanDebit: Partial<Record<Ingredient, number>> = {};
          if (e.ingredientsDebited && typeof e.ingredientsDebited === 'object') {
            for (const [k, v] of Object.entries(e.ingredientsDebited)) {
              if (validIngredient(k) && typeof v === 'number' && v > 0) {
                cleanDebit[k] = Math.floor(v);
              }
            }
          }
          return {
            id: e.id,
            day: Math.max(1, Math.floor(Number(e.day ?? 1))),
            hour: clamp(Math.floor(Number(e.hour ?? 0)), 0, 23),
            cookId: String(e.cookId ?? ''),
            cookName: String(e.cookName ?? 'Unknown'),
            dish: e.dish,
            substituted: Boolean(e.substituted),
            rawBefore: stockInt(Number(e.rawBefore ?? 0)),
            rawAfter: stockInt(Number(e.rawAfter ?? 0)),
            rawDebited: stockInt(Number(e.rawDebited ?? 0)),
            mealsBefore: stockInt(Number(e.mealsBefore ?? 0)),
            mealsAfter: stockInt(Number(e.mealsAfter ?? 0)),
            medicineDebited: stockInt(Number(e.medicineDebited ?? 0)),
            ingredientsDebited: cleanDebit,
            substitutions: Array.isArray(e.substitutions)
              ? e.substitutions
                  .filter((s) => s && validIngredient(s.missing) && validIngredient(s.substitute))
                  .map((s) => ({
                    missing: s.missing,
                    substitute: s.substitute,
                    missingUnits: stockInt(Number(s.missingUnits ?? 0)),
                    substituteUnits: stockInt(Number(s.substituteUnits ?? 0)),
                    ratio: Math.max(1, Number(s.ratio ?? 1)),
                    moodDelta: Number(s.moodDelta ?? 0),
                    note: String(s.note ?? ''),
                  }))
              : [],
          };
        })
    : [];

  const preparedQueue = Array.isArray(obj.preparedQueue)
    ? obj.preparedQueue
        .filter((q) => q && validDish(q.dish) && q.profile)
        .slice(-MAX_PREPARED_QUEUE)
        .map((q) => ({
          dish: q.dish,
          substituted: Boolean(q.substituted),
          fortified: Boolean(q.fortified),
          cookedDay: Math.max(1, Math.floor(Number(q.cookedDay ?? 1))),
          profile: {
            dish: q.dish,
            label: String(q.profile.label ?? recipes[q.dish].name),
            satiety: clamp(Number(q.profile.satiety ?? DISH_NUTRITION_PROFILES[q.dish].satiety), 0, 100),
            nutrients: {
              protein: clamp(Number(q.profile.nutrients?.protein ?? 0), 0, 60),
              grain: clamp(Number(q.profile.nutrients?.grain ?? 0), 0, 60),
              greens: clamp(Number(q.profile.nutrients?.greens ?? 0), 0, 60),
              herbal: clamp(Number(q.profile.nutrients?.herbal ?? 0), 0, 60),
            },
            recoveryBonus: clamp(Number(q.profile.recoveryBonus ?? 0), 0, 0.5),
            baseMood: Number(q.profile.baseMood ?? 0),
            comfort: Number(q.profile.comfort ?? 0),
          },
        }))
    : [];

  return {
    version: 1,
    serial,
    colonists,
    cookLog,
    preparedQueue,
  };
}

export function restoreNutritionState(state: GameState, raw: unknown): NutritionLedger {
  const restored = deserializeNutritionState(raw);
  stateNutritionLedgers.set(state, restored);
  return restored;
}

// ============================================================================
// Wave 8: Kitchen Cleanliness Food-Poisoning Threshold & Stale-Ingredient Rescue
// ============================================================================

export interface KitchenCleanlinessEval {
  cleanliness: number; // 0..1
  foodPoisonRisk: number; // 0..0.35
  cleanFloorTiles: number;
  shelfCount: number;
  filthTotal: number;
  label: 'Sterile' | 'Clean' | 'Dusty' | 'Unsanitary';
}

/**
 * Evaluate kitchen cleanliness around a stove/campfire tile (radius 3).
 * Cleanliness < 0.45 raises food poisoning risk; stone floors & shelves improve hygiene.
 */
export function evaluateKitchenCleanliness(
  state: GameState,
  kitchenTile?: Tile
): KitchenCleanlinessEval {
  let center = kitchenTile;
  if (!center) {
    for (const row of state.tiles) {
      for (const t of row) {
        if (t.structure?.type === 'stove' || t.structure?.type === 'campfire') {
          center = t;
          if (t.structure.type === 'stove') break;
        }
      }
      if (center?.structure?.type === 'stove') break;
    }
  }
  if (!center) {
    return {
      cleanliness: 0.7,
      foodPoisonRisk: 0,
      cleanFloorTiles: 0,
      shelfCount: 0,
      filthTotal: 0,
      label: 'Clean',
    };
  }

  let filthTotal = 0;
  let cleanFloorTiles = 0;
  let shelfCount = 0;
  let sampleCount = 0;
  const minY = Math.max(0, center.y - 2);
  const maxY = Math.min(state.height - 1, center.y + 2);
  const minX = Math.max(0, center.x - 2);
  const maxX = Math.min(state.width - 1, center.x + 2);
  for (let y = minY; y <= maxY; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = minX; x <= maxX; x++) {
      const t = row[x];
      if (!t) continue;
      sampleCount++;
      filthTotal += Math.max(0, t.filth ?? 0);
      if (t.terrain === 'stone_floor' || t.terrain === 'wood_floor') cleanFloorTiles++;
      if (t.structure?.type === 'shelf') shelfCount++;
    }
  }

  const avgFilth = sampleCount > 0 ? filthTotal / sampleCount : 0;
  const floorBonus = Math.min(0.2, cleanFloorTiles * 0.02);
  const shelfBonus = Math.min(0.1, shelfCount * 0.04);
  const cleanliness = Number(clamp(0.74 + floorBonus + shelfBonus - avgFilth * 0.18, 0.05, 1.0).toFixed(2));
  const foodPoisonRisk =
    cleanliness < 0.45
      ? Number(clamp((0.45 - cleanliness) * 0.65, 0.03, 0.35).toFixed(3))
      : 0;
  const label: KitchenCleanlinessEval['label'] =
    cleanliness >= 0.85 ? 'Sterile' : cleanliness >= 0.6 ? 'Clean' : cleanliness >= 0.45 ? 'Dusty' : 'Unsanitary';

  return {
    cleanliness,
    foodPoisonRisk,
    cleanFloorTiles,
    shelfCount,
    filthTotal: Number(filthTotal.toFixed(1)),
    label,
  };
}

export interface StaleIngredientRescuePlan {
  needed: boolean;
  perishableIngredients: Ingredient[];
  recommendedDish: Dish | null;
  reason: string;
}

const PERISHABLE_INGREDIENTS: readonly Ingredient[] = ['meat', 'berries', 'tomato', 'squash'];

/**
 * Project Zomboid-style stale-ingredient rescue: when warm weather/storage puts
 * perishable pantry ingredients at spoilage risk, recommends cooking them into
 * stews, chili, skewers, or berry cakes before they spoil.
 */
export function planStaleIngredientRescue(state: GameState): StaleIngredientRescuePlan {
  const goods = pantry(state);
  const perishables = PERISHABLE_INGREDIENTS.filter((ing) => goods[ing] > 0);
  if (perishables.length === 0) {
    return {
      needed: false,
      perishableIngredients: [],
      recommendedDish: null,
      reason: 'No perishable pantry ingredients at immediate risk.',
    };
  }
  const rescueCandidates: Dish[] = ['feast', 'chili', 'stew', 'skewer', 'berryCakes', 'roast', 'venison'];
  for (const dish of rescueCandidates) {
    const plan = planRecipeSubstitution(state, dish, { allowSubstitution: true });
    if (plan.feasible) {
      return {
        needed: true,
        perishableIngredients: perishables,
        recommendedDish: dish,
        reason: `Rescue perishable ${perishables.join('/')} into ${recipes[dish].name} before spoilage.`,
      };
    }
  }
  return {
    needed: false,
    perishableIngredients: perishables,
    recommendedDish: null,
    reason: 'Perishable items present but insufficient stock for a rescue batch.',
  };
}

/**
 * Quietly record a served dish into the colonist's long-term nutrient ledger without
 * double-adding satiety or thoughts (safe to invoke alongside recipes.ts servedDish).
 */
export function recordServedNutritionQuiet(state: GameState, pawn: Pawn, dish: Dish): void {
  if (pawn.dead || pawn.faction !== 'colony') return;
  const profile = DISH_NUTRITION_PROFILES[dish] ?? DISH_NUTRITION_PROFILES.standard;
  const record = getColonistNutrition(state, pawn.id);
  const nutrientsGained: Record<NutrientGroup, number> = {
    protein: 0,
    grain: 0,
    greens: 0,
    herbal: 0,
  };
  for (const group of NUTRIENT_GROUPS) {
    const before = record.levels[group];
    const after = clamp(before + profile.nutrients[group], 0, 100);
    record.levels[group] = Number(after.toFixed(2));
    nutrientsGained[group] = Number((after - before).toFixed(2));
  }
  if (profile.recoveryBonus > 0 && isPawnInjuredOrIll(pawn)) {
    record.recoveryBoostHours = Math.max(record.recoveryBoostHours, 12);
    record.recoveryBoostStrength = Math.max(record.recoveryBoostStrength, profile.recoveryBonus);
  }
  record.history.push({
    day: state.day,
    hour: Math.floor(state.hour),
    dish,
    substituted: false,
    fortified: false,
    satietyGained: 0,
    nutrientsGained,
    recoveryBonus: profile.recoveryBonus,
  });
  if (record.history.length > MAX_HISTORY_PER_PAWN) {
    record.history.splice(0, record.history.length - MAX_HISTORY_PER_PAWN);
  }
}
