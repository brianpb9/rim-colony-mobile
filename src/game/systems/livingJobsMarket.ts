import type { RoleType, SkillKey, Skills } from '../types';

/**
 * Wave 32 Core Engine Module:
 * Living Professions for Every Colonist + Norland Wage Circulation,
 * Domestic Frontier Market, Commodity Market Cap Saturation, and
 * Extended-Shift Unpaid Captive Labor with Guard Coverage.
 *
 * Design guarantees:
 * - 100% deterministic (zero random calls)
 * - Exact integer Silver conservation across wage payout -> domestic shopping
 * - Zero export/import arbitrage via saturation multiplier & bounded spreads
 * - Compact JSON serialization (< 4 KB)
 */

// ============================================================================
// 1. 14 Living Professions Catalog & Balanced Assignment
// ============================================================================

export type ProfessionId =
  | 'farmer'
  | 'builder'
  | 'chef'
  | 'blacksmith'
  | 'tailor'
  | 'doctor'
  | 'scholar'
  | 'fisherman'
  | 'stablehand'
  | 'merchant'
  | 'preacher'
  | 'guard'
  | 'artisan'
  | 'miner';

export const ALL_PROFESSION_IDS: readonly ProfessionId[] = [
  'farmer',
  'builder',
  'chef',
  'blacksmith',
  'tailor',
  'doctor',
  'scholar',
  'fisherman',
  'stablehand',
  'merchant',
  'preacher',
  'guard',
  'artisan',
  'miner',
] as const;

export type ProfessionCategory =
  | 'sustenance'
  | 'industry'
  | 'infrastructure'
  | 'civic'
  | 'defense';

export interface ProfessionDefinition {
  id: ProfessionId;
  title: string;
  shortBadge: string;
  primarySkill: SkillKey;
  secondarySkill: SkillKey;
  /** Weight relative to colony daily base wage (0.85..1.35). */
  dailyBaseWageWeight: number;
  /** Work priority profile aligned with RimFront RoleType (1=highest..4=low, 0=off). */
  workPriorities: Record<RoleType, 0 | 1 | 2 | 3 | 4>;
  /** RimFront structure / station affinities for this profession. */
  buildingAffinity: readonly string[];
  category: ProfessionCategory;
  essentialTier: 1 | 2 | 3;
  minColonySize: number;
  description: string;
}

export const PROFESSION_CATALOG: Record<ProfessionId, ProfessionDefinition> = {
  farmer: {
    id: 'farmer',
    title: 'Farmer',
    shortBadge: 'Farm',
    primarySkill: 'growing',
    secondarySkill: 'cooking',
    dailyBaseWageWeight: 1.0,
    workPriorities: {
      grower: 1,
      hauler: 2,
      builder: 3,
      cook: 3,
      miner: 4,
      doctor: 4,
      researcher: 0,
    },
    buildingAffinity: ['irrigator', 'hydroponics_basin', 'mill'],
    category: 'sustenance',
    essentialTier: 1,
    minColonySize: 1,
    description: 'Tends crop fields, irrigation lines, and seasonal harvests.',
  },
  builder: {
    id: 'builder',
    title: 'Builder',
    shortBadge: 'Build',
    primarySkill: 'construction',
    secondarySkill: 'mining',
    dailyBaseWageWeight: 1.1,
    workPriorities: {
      builder: 1,
      hauler: 2,
      miner: 2,
      grower: 3,
      cook: 4,
      doctor: 4,
      researcher: 0,
    },
    buildingAffinity: ['stonecutter', 'tool_cabinet', 'wood_wall', 'stone_wall'],
    category: 'infrastructure',
    essentialTier: 1,
    minColonySize: 1,
    description: 'Raises walls, workshops, shelters, and maintains colony structures.',
  },
  chef: {
    id: 'chef',
    title: 'Chef',
    shortBadge: 'Chef',
    primarySkill: 'cooking',
    secondarySkill: 'growing',
    dailyBaseWageWeight: 1.05,
    workPriorities: {
      cook: 1,
      hauler: 2,
      grower: 2,
      doctor: 3,
      builder: 4,
      miner: 4,
      researcher: 0,
    },
    buildingAffinity: ['stove', 'campfire', 'butcher_table', 'brewery', 'hearth_cafe'],
    category: 'sustenance',
    essentialTier: 1,
    minColonySize: 2,
    description: 'Cooks hot daily meals, brews tavern ale, and runs the colony hearth.',
  },
  blacksmith: {
    id: 'blacksmith',
    title: 'Blacksmith',
    shortBadge: 'Smith',
    primarySkill: 'construction',
    secondarySkill: 'mining',
    dailyBaseWageWeight: 1.2,
    workPriorities: {
      builder: 1,
      miner: 2,
      hauler: 3,
      researcher: 3,
      grower: 4,
      cook: 4,
      doctor: 0,
    },
    buildingAffinity: ['forge', 'electric_smelter', 'machining_table', 'fabrication_bench'],
    category: 'industry',
    essentialTier: 2,
    minColonySize: 5,
    description: 'Smelts steel, tempers weapons and helmets, and keeps heavy tools sharp.',
  },
  tailor: {
    id: 'tailor',
    title: 'Tailor',
    shortBadge: 'Tailor',
    primarySkill: 'construction',
    secondarySkill: 'growing',
    dailyBaseWageWeight: 1.05,
    workPriorities: {
      builder: 2,
      hauler: 2,
      grower: 3,
      cook: 3,
      doctor: 3,
      miner: 4,
      researcher: 0,
    },
    buildingAffinity: ['sewing_table', 'loom', 'shelf'],
    category: 'industry',
    essentialTier: 2,
    minColonySize: 6,
    description: 'Weaves cloth, mends coats, and stocks the frontier market with garments.',
  },
  doctor: {
    id: 'doctor',
    title: 'Doctor',
    shortBadge: 'Med',
    primarySkill: 'medical',
    secondarySkill: 'intellectual',
    dailyBaseWageWeight: 1.3,
    workPriorities: {
      doctor: 1,
      researcher: 2,
      cook: 3,
      hauler: 3,
      grower: 4,
      builder: 4,
      miner: 0,
    },
    buildingAffinity: ['med_bed', 'herb_bench', 'drug_lab'],
    category: 'civic',
    essentialTier: 1,
    minColonySize: 3,
    description: 'Treats wounds and illnesses, prepares medicine, and staffs the infirmary.',
  },
  scholar: {
    id: 'scholar',
    title: 'Scholar',
    shortBadge: 'Study',
    primarySkill: 'intellectual',
    secondarySkill: 'medical',
    dailyBaseWageWeight: 1.25,
    workPriorities: {
      researcher: 1,
      doctor: 2,
      hauler: 3,
      cook: 4,
      grower: 4,
      builder: 4,
      miner: 0,
    },
    buildingAffinity: ['research_bench', 'multi_analyzer', 'table'],
    category: 'civic',
    essentialTier: 2,
    minColonySize: 5,
    description: 'Researches frontier technologies, keeps archives, and mentors apprentices.',
  },
  fisherman: {
    id: 'fisherman',
    title: 'Fisherman',
    shortBadge: 'Fish',
    primarySkill: 'growing',
    secondarySkill: 'shooting',
    dailyBaseWageWeight: 0.95,
    workPriorities: {
      grower: 1,
      hauler: 2,
      cook: 2,
      builder: 4,
      miner: 4,
      doctor: 4,
      researcher: 0,
    },
    buildingAffinity: ['butcher_table', 'campfire', 'cooler'],
    category: 'sustenance',
    essentialTier: 3,
    minColonySize: 7,
    description: 'Works river and coastal banks to bring steady protein to the pantry.',
  },
  stablehand: {
    id: 'stablehand',
    title: 'Stablehand',
    shortBadge: 'Stable',
    primarySkill: 'growing',
    secondarySkill: 'melee',
    dailyBaseWageWeight: 0.95,
    workPriorities: {
      hauler: 1,
      grower: 2,
      builder: 3,
      cook: 3,
      doctor: 3,
      miner: 4,
      researcher: 0,
    },
    buildingAffinity: ['mill', 'shelf', 'irrigator'],
    category: 'sustenance',
    essentialTier: 3,
    minColonySize: 8,
    description: 'Feeds herd animals, grooms mounts, and moves bulk freight across town.',
  },
  merchant: {
    id: 'merchant',
    title: 'Merchant',
    shortBadge: 'Trade',
    primarySkill: 'intellectual',
    secondarySkill: 'cooking',
    dailyBaseWageWeight: 1.2,
    workPriorities: {
      hauler: 1,
      researcher: 2,
      cook: 3,
      builder: 4,
      grower: 4,
      doctor: 4,
      miner: 0,
    },
    buildingAffinity: ['tavern_bar', 'hearth_cafe', 'table', 'shelf'],
    category: 'civic',
    essentialTier: 2,
    minColonySize: 6,
    description: 'Runs the domestic market stall, tracks prices, and negotiates caravans.',
  },
  preacher: {
    id: 'preacher',
    title: 'Preacher',
    shortBadge: 'Faith',
    primarySkill: 'intellectual',
    secondarySkill: 'medical',
    dailyBaseWageWeight: 1.1,
    workPriorities: {
      doctor: 2,
      researcher: 2,
      hauler: 3,
      cook: 3,
      grower: 4,
      builder: 4,
      miner: 0,
    },
    buildingAffinity: ['hearth_cafe', 'table', 'grave', 'game_hall'],
    category: 'civic',
    essentialTier: 3,
    minColonySize: 9,
    description: 'Steadies colony morale, counsels grieving neighbors, and calms unrest.',
  },
  guard: {
    id: 'guard',
    title: 'Guard',
    shortBadge: 'Guard',
    primarySkill: 'shooting',
    secondarySkill: 'melee',
    dailyBaseWageWeight: 1.15,
    workPriorities: {
      hauler: 2,
      builder: 2,
      miner: 3,
      doctor: 3,
      grower: 4,
      cook: 4,
      researcher: 0,
    },
    buildingAffinity: ['turret', 'sandbag', 'prison_bed', 'mortar'],
    category: 'defense',
    essentialTier: 1,
    minColonySize: 3,
    description: 'Patrols the perimeter, deters raiders, and oversees captive work gangs.',
  },
  artisan: {
    id: 'artisan',
    title: 'Artisan',
    shortBadge: 'Art',
    primarySkill: 'construction',
    secondarySkill: 'intellectual',
    dailyBaseWageWeight: 1.15,
    workPriorities: {
      builder: 2,
      researcher: 2,
      hauler: 3,
      miner: 3,
      grower: 4,
      cook: 4,
      doctor: 0,
    },
    buildingAffinity: ['art_bench', 'stonecutter', 'fabrication_bench'],
    category: 'industry',
    essentialTier: 3,
    minColonySize: 10,
    description: 'Carves sculptures and fine crafts that elevate beauty and trade exports.',
  },
  miner: {
    id: 'miner',
    title: 'Miner',
    shortBadge: 'Mine',
    primarySkill: 'mining',
    secondarySkill: 'construction',
    dailyBaseWageWeight: 1.1,
    workPriorities: {
      miner: 1,
      builder: 2,
      hauler: 2,
      grower: 4,
      cook: 4,
      doctor: 4,
      researcher: 0,
    },
    buildingAffinity: ['deep_drill', 'stonecutter', 'electric_smelter'],
    category: 'infrastructure',
    essentialTier: 1,
    minColonySize: 4,
    description: 'Excavates steel ore, cuts stone veins, and runs deep frontier drills.',
  },
};

const BACKBONE_PROFESSION_ORDER: readonly ProfessionId[] = [
  'farmer',
  'builder',
  'chef',
  'doctor',
  'guard',
  'miner',
  'blacksmith',
  'tailor',
  'scholar',
  'merchant',
  'fisherman',
  'stablehand',
  'preacher',
  'artisan',
] as const;

const SCALING_REPEAT_ORDER: readonly ProfessionId[] = [
  'farmer',
  'builder',
  'guard',
  'miner',
  'chef',
  'blacksmith',
  'tailor',
  'doctor',
  'artisan',
  'merchant',
  'scholar',
  'fisherman',
  'stablehand',
  'preacher',
] as const;

const TRAIT_PROFESSION_BONUSES: Record<string, Partial<Record<ProfessionId, number>>> = {
  brawler: { guard: 5, blacksmith: 2 },
  tough: { guard: 4, miner: 3 },
  marksman: { guard: 6, fisherman: 2 },
  triggerhappy: { guard: 5 },
  gourmand: { chef: 5, farmer: 2 },
  greenthumb: { farmer: 6, stablehand: 3, fisherman: 2 },
  industrious: { builder: 4, blacksmith: 4, miner: 4, artisan: 3 },
  hardworker: { builder: 3, miner: 3, farmer: 2 },
  clever: { scholar: 5, merchant: 3, doctor: 2 },
  bookworm: { scholar: 6, preacher: 2 },
  kind: { doctor: 4, preacher: 5, stablehand: 2 },
  empath: { preacher: 5, doctor: 3 },
  nimble: { tailor: 4, artisan: 4, guard: 2 },
  artistic: { artisan: 6, tailor: 3 },
  shrewd: { merchant: 6, scholar: 2 },
  pious: { preacher: 6 },
};

export interface ProfessionColonistInput {
  id: string;
  name: string;
  skills: Partial<Skills>;
  passions?: Partial<Record<SkillKey, 0 | 1 | 2>>;
  age?: number;
  isYouth?: boolean;
  dead?: boolean;
  downed?: boolean;
  isCaptive?: boolean;
  currentProfession?: ProfessionId | null;
  trait?: string;
}

export interface ColonyProfessionNeeds {
  foodShortage?: boolean;
  constructionBacklog?: number;
  woundedCount?: number;
  captivesCount?: number;
  raidThreat?: number;
  oreShortage?: boolean;
  apparelShortage?: boolean;
  activeResearch?: boolean;
  moraleCrisis?: boolean;
  hasWaterAccess?: boolean;
  hasLivestock?: boolean;
  activeMarket?: boolean;
  smithingBacklog?: boolean;
  luxuryDemand?: boolean;
  minPerProfession?: Partial<Record<ProfessionId, number>>;
}

export interface ColonistProfessionAssignment {
  colonistId: string;
  colonistName: string;
  profession: ProfessionId;
  title: string;
  primarySkill: SkillKey;
  primarySkillLevel: number;
  fitScore: number;
  dailyWageWeight: number;
  workPriorities: Record<RoleType, 0 | 1 | 2 | 3 | 4>;
  buildingAffinity: readonly string[];
  reason: string;
}

export interface IneligibleColonistEntry {
  colonistId: string;
  colonistName: string;
  reason: 'dead' | 'downed' | 'captive' | 'youth';
}

export interface ColonyProfessionRosterSummary {
  assignments: ColonistProfessionAssignment[];
  byColonistId: Record<string, ColonistProfessionAssignment>;
  countsByProfession: Record<ProfessionId, number>;
  ineligible: IneligibleColonistEntry[];
  metrics: {
    totalColonists: number;
    capableAdults: number;
    assignedAdults: number;
    unassignedAdults: number;
    coveragePct: number;
    distinctProfessions: number;
    averageFitScore: number;
    guardCount: number;
    requiredGuardsForCaptives: number;
    bottlenecksCovered: string[];
    bottlenecksUncovered: string[];
    categoryCounts: Record<ProfessionCategory, number>;
  };
}

interface TargetSlot {
  profession: ProfessionId;
  urgency: number;
  reason: string;
  bottleneckKey?: string;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return val < min ? min : val > max ? max : val;
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function normalizeTraitKey(trait?: string): string {
  if (!trait) return '';
  return trait.toLowerCase().replace(/[^a-z]/g, '');
}

export function calculateProfessionWage(
  professionId: ProfessionId,
  baseDailyWageSilver: number
): number {
  const def = PROFESSION_CATALOG[professionId];
  const clampedBase = clamp(Math.round(baseDailyWageSilver), MIN_DAILY_WAGE, MAX_DAILY_WAGE);
  return Math.max(1, Math.round(clampedBase * def.dailyBaseWageWeight));
}

export function scoreColonistForProfession(
  colonist: ProfessionColonistInput,
  professionId: ProfessionId
): number {
  const def = PROFESSION_CATALOG[professionId];
  const primary = Math.max(0, colonist.skills[def.primarySkill] ?? 0);
  const secondary = Math.max(0, colonist.skills[def.secondarySkill] ?? 0);
  const primaryPassion = colonist.passions?.[def.primarySkill] ?? 0;
  const secondaryPassion = colonist.passions?.[def.secondarySkill] ?? 0;

  let score = primary * 4.0 + secondary * 1.5 + primaryPassion * 3.0 + secondaryPassion * 1.0;

  // Differentiate professions sharing construction/growing/intellectual by auxiliary skills
  if (professionId === 'blacksmith') {
    score += (colonist.skills.mining ?? 0) * 0.8 + (colonist.skills.melee ?? 0) * 0.4;
  } else if (professionId === 'tailor') {
    score += (colonist.skills.growing ?? 0) * 0.6 + (colonist.skills.intellectual ?? 0) * 0.4;
  } else if (professionId === 'artisan') {
    score += (colonist.skills.intellectual ?? 0) * 0.9 + (colonist.skills.construction ?? 0) * 0.5;
  } else if (professionId === 'fisherman') {
    score += (colonist.skills.shooting ?? 0) * 0.7 + (colonist.skills.cooking ?? 0) * 0.5;
  } else if (professionId === 'stablehand') {
    score += (colonist.skills.melee ?? 0) * 0.7 + (colonist.skills.medical ?? 0) * 0.4;
  } else if (professionId === 'merchant') {
    score += (colonist.skills.cooking ?? 0) * 0.5 + (colonist.skills.construction ?? 0) * 0.3;
  } else if (professionId === 'preacher') {
    score += (colonist.skills.medical ?? 0) * 0.6;
  } else if (professionId === 'guard') {
    score += Math.max(colonist.skills.shooting ?? 0, colonist.skills.melee ?? 0) * 1.5;
  }

  const traitKey = normalizeTraitKey(colonist.trait);
  const traitBonus = traitKey ? (TRAIT_PROFESSION_BONUSES[traitKey]?.[professionId] ?? 0) : 0;
  score += traitBonus;

  if (colonist.currentProfession === professionId) {
    score += 1.5;
  }

  return round4(score);
}

/**
 * Deterministic Kuhn-Munkres (Hungarian) maximum-weight bijection for an N x N matrix.
 * Uses integer-scaled non-negative costs so there is zero floating-point drift.
 */
function solveMaxWeightAssignment(scores: number[][]): number[] {
  const n = scores.length;
  if (n === 0) return [];

  let maxScore = -Infinity;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (scores[i][j] > maxScore) maxScore = scores[i][j];
    }
  }

  const cost: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= n; j++) {
      cost[i][j] = Math.round((maxScore - scores[i - 1][j - 1]) * 1000);
    }
  }

  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
    const used = new Array<boolean>(n + 1).fill(false);

    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Number.POSITIVE_INFINITY;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (!used[j]) {
          const cur = cost[i0][j] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const assignment = new Array<number>(n).fill(0);
  for (let j = 1; j <= n; j++) {
    if (p[j] >= 1 && p[j] <= n) {
      assignment[p[j] - 1] = j - 1;
    }
  }
  return assignment;
}

function buildTargetProfessionSlots(
  adultCount: number,
  needs: ColonyProfessionNeeds
): { slots: TargetSlot[]; requestedBottlenecks: string[] } {
  const bottleneckSlots: TargetSlot[] = [];
  const requestedBottlenecks: string[] = [];

  const pushBottleneck = (
    profession: ProfessionId,
    count: number,
    urgency: number,
    reason: string,
    bottleneckKey: string
  ) => {
    if (count <= 0) return;
    if (!requestedBottlenecks.includes(bottleneckKey)) {
      requestedBottlenecks.push(bottleneckKey);
    }
    for (let i = 0; i < count; i++) {
      bottleneckSlots.push({
        profession,
        urgency: urgency - i * 2,
        reason,
        bottleneckKey,
      });
    }
  };

  const captivesCount = Math.max(0, Math.floor(needs.captivesCount ?? 0));
  const requiredGuardsForCaptives = captivesCount > 0 ? Math.ceil(captivesCount / 3) : 0;

  if (requiredGuardsForCaptives > 0) {
    pushBottleneck(
      'guard',
      requiredGuardsForCaptives,
      100,
      `Oversees ${captivesCount} captive worker(s)`,
      'captive_guard'
    );
  }

  const woundedCount = Math.max(0, Math.floor(needs.woundedCount ?? 0));
  if (woundedCount > 0) {
    pushBottleneck(
      'doctor',
      Math.min(2, Math.ceil(woundedCount / 3)),
      98,
      `Tends ${woundedCount} wounded colonist(s)`,
      'medical_care'
    );
  }

  if (needs.foodShortage) {
    pushBottleneck('farmer', 1, 96, 'Addresses urgent food shortage in fields', 'food_shortage');
    pushBottleneck('chef', 1, 94, 'Prepares emergency rations at the stove', 'food_cooking');
  }

  const raidThreat = clamp(needs.raidThreat ?? 0, 0, 100);
  if (raidThreat >= 50) {
    const threatGuards = Math.max(1, Math.min(3, Math.ceil(adultCount / 4)));
    const extraNeeded = Math.max(0, threatGuards - requiredGuardsForCaptives);
    if (extraNeeded > 0) {
      pushBottleneck('guard', extraNeeded, 92, 'Defends frontier against elevated raid threat', 'raid_defense');
    }
  }

  const constructionBacklog = Math.max(0, Math.floor(needs.constructionBacklog ?? 0));
  if (constructionBacklog > 0) {
    pushBottleneck('builder', 1, 90, 'Clears active colony construction backlog', 'construction_backlog');
    if (constructionBacklog >= 5) {
      pushBottleneck('builder', 1, 70, 'Supports heavy colony construction wave', 'construction_heavy');
    }
  }

  if (needs.oreShortage) {
    pushBottleneck('miner', 1, 86, 'Replenishes depleted steel and stone stores', 'ore_shortage');
  }

  if (needs.moraleCrisis) {
    pushBottleneck('preacher', 1, 85, 'Steadies colony morale during unrest', 'morale_crisis');
  }

  if (needs.smithingBacklog) {
    pushBottleneck('blacksmith', 1, 84, 'Clears forge weapon and armor backlog', 'smithing_backlog');
  }

  if (needs.apparelShortage) {
    pushBottleneck('tailor', 1, 83, 'Replaces worn and tattered colony garments', 'apparel_shortage');
  }

  if (needs.activeResearch) {
    pushBottleneck('scholar', 1, 80, 'Advances active frontier research project', 'active_research');
  }

  if (needs.activeMarket) {
    pushBottleneck('merchant', 1, 78, 'Manages domestic frontier market trade', 'active_market');
  }

  if (needs.hasLivestock) {
    pushBottleneck('stablehand', 1, 76, 'Cares for colony livestock and hauling stock', 'livestock_care');
  }

  if (needs.hasWaterAccess) {
    pushBottleneck('fisherman', 1, 74, 'Harvests fish from nearby water banks', 'water_fishing');
  }

  if (needs.luxuryDemand) {
    pushBottleneck('artisan', 1, 72, 'Crafts sculptures for beauty and export', 'luxury_artisan');
  }

  if (needs.minPerProfession) {
    for (const prof of ALL_PROFESSION_IDS) {
      const requested = Math.max(0, Math.floor(needs.minPerProfession[prof] ?? 0));
      if (requested <= 0) continue;
      const alreadyQueued = bottleneckSlots.filter((s) => s.profession === prof).length;
      if (requested > alreadyQueued) {
        pushBottleneck(
          prof,
          requested - alreadyQueued,
          95,
          `Fulfills colony minimum quota for ${PROFESSION_CATALOG[prof].title}`,
          `quota_${prof}`
        );
      }
    }
  }

  bottleneckSlots.sort((a, b) => {
    if (b.urgency !== a.urgency) return b.urgency - a.urgency;
    return ALL_PROFESSION_IDS.indexOf(a.profession) - ALL_PROFESSION_IDS.indexOf(b.profession);
  });

  const selected: TargetSlot[] = bottleneckSlots.slice(0, adultCount);
  const countMap = createEmptyProfessionCounts();
  for (const s of selected) {
    countMap[s.profession] += 1;
  }

  // Fill uncovered professions from the balanced frontier backbone order
  for (const prof of BACKBONE_PROFESSION_ORDER) {
    if (selected.length >= adultCount) break;
    if (countMap[prof] === 0) {
      selected.push({
        profession: prof,
        urgency: 50,
        reason: `Core colony ${PROFESSION_CATALOG[prof].title.toLowerCase()} coverage`,
      });
      countMap[prof] += 1;
    }
  }

  // Scale workforce smoothly beyond 14 adults
  let repeatIdx = 0;
  while (selected.length < adultCount) {
    const prof = SCALING_REPEAT_ORDER[repeatIdx % SCALING_REPEAT_ORDER.length];
    selected.push({
      profession: prof,
      urgency: 30,
      reason: `Expanded workforce ${PROFESSION_CATALOG[prof].title.toLowerCase()} shift`,
    });
    countMap[prof] += 1;
    repeatIdx += 1;
  }

  return { slots: selected, requestedBottlenecks };
}

function createEmptyProfessionCounts(): Record<ProfessionId, number> {
  return {
    farmer: 0,
    builder: 0,
    chef: 0,
    blacksmith: 0,
    tailor: 0,
    doctor: 0,
    scholar: 0,
    fisherman: 0,
    stablehand: 0,
    merchant: 0,
    preacher: 0,
    guard: 0,
    artisan: 0,
    miner: 0,
  };
}

/**
 * Guarantees EVERY capable adult colonist receives an active, skill-matched
 * profession aligned with colony bottlenecks. Zero jobless adults.
 */
export function assignColonyProfessions(
  colonists: readonly ProfessionColonistInput[],
  colonyNeeds: ColonyProfessionNeeds = {}
): ColonyProfessionRosterSummary {
  const capableAdults: ProfessionColonistInput[] = [];
  const ineligible: IneligibleColonistEntry[] = [];

  // Deterministic ordering by colonist id
  const sorted = [...colonists].sort((a, b) => a.id.localeCompare(b.id));

  for (const c of sorted) {
    if (c.dead) {
      ineligible.push({ colonistId: c.id, colonistName: c.name, reason: 'dead' });
    } else if (c.downed) {
      ineligible.push({ colonistId: c.id, colonistName: c.name, reason: 'downed' });
    } else if (c.isCaptive) {
      ineligible.push({ colonistId: c.id, colonistName: c.name, reason: 'captive' });
    } else if (c.isYouth || (c.age !== undefined && c.age < 18)) {
      ineligible.push({ colonistId: c.id, colonistName: c.name, reason: 'youth' });
    } else {
      capableAdults.push(c);
    }
  }

  const countsByProfession = createEmptyProfessionCounts();
  const categoryCounts: Record<ProfessionCategory, number> = {
    sustenance: 0,
    industry: 0,
    infrastructure: 0,
    civic: 0,
    defense: 0,
  };
  const byColonistId: Record<string, ColonistProfessionAssignment> = {};
  const assignments: ColonistProfessionAssignment[] = [];

  const captivesCount = Math.max(0, Math.floor(colonyNeeds.captivesCount ?? 0));
  const requiredGuardsForCaptives = captivesCount > 0 ? Math.ceil(captivesCount / 3) : 0;

  if (capableAdults.length === 0) {
    return {
      assignments,
      byColonistId,
      countsByProfession,
      ineligible,
      metrics: {
        totalColonists: colonists.length,
        capableAdults: 0,
        assignedAdults: 0,
        unassignedAdults: 0,
        coveragePct: 100,
        distinctProfessions: 0,
        averageFitScore: 0,
        guardCount: 0,
        requiredGuardsForCaptives,
        bottlenecksCovered: [],
        bottlenecksUncovered: [],
        categoryCounts,
      },
    };
  }

  const { slots, requestedBottlenecks } = buildTargetProfessionSlots(capableAdults.length, colonyNeeds);
  const scoreMatrix: number[][] = capableAdults.map((colonist) =>
    slots.map((slot) => scoreColonistForProfession(colonist, slot.profession))
  );

  const matchedSlotIndices = solveMaxWeightAssignment(scoreMatrix);
  const coveredBottleneckSet = new Set<string>();
  let totalFit = 0;

  for (let i = 0; i < capableAdults.length; i++) {
    const colonist = capableAdults[i];
    const slotIdx = matchedSlotIndices[i];
    const slot = slots[slotIdx];
    const def = PROFESSION_CATALOG[slot.profession];
    const fitScore = scoreMatrix[i][slotIdx];
    const primarySkillLevel = Math.max(0, colonist.skills[def.primarySkill] ?? 0);

    const entry: ColonistProfessionAssignment = {
      colonistId: colonist.id,
      colonistName: colonist.name,
      profession: def.id,
      title: def.title,
      primarySkill: def.primarySkill,
      primarySkillLevel,
      fitScore,
      dailyWageWeight: def.dailyBaseWageWeight,
      workPriorities: { ...def.workPriorities },
      buildingAffinity: def.buildingAffinity,
      reason: slot.reason,
    };

    assignments.push(entry);
    byColonistId[colonist.id] = entry;
    countsByProfession[def.id] += 1;
    categoryCounts[def.category] += 1;
    totalFit += fitScore;

    if (slot.bottleneckKey) {
      coveredBottleneckSet.add(slot.bottleneckKey);
    }
  }

  const distinctProfessions = ALL_PROFESSION_IDS.filter((p) => countsByProfession[p] > 0).length;
  const bottlenecksCovered = requestedBottlenecks.filter((k) => coveredBottleneckSet.has(k));
  const bottlenecksUncovered = requestedBottlenecks.filter((k) => !coveredBottleneckSet.has(k));

  return {
    assignments,
    byColonistId,
    countsByProfession,
    ineligible,
    metrics: {
      totalColonists: colonists.length,
      capableAdults: capableAdults.length,
      assignedAdults: assignments.length,
      unassignedAdults: capableAdults.length - assignments.length,
      coveragePct: Math.round((assignments.length / capableAdults.length) * 100),
      distinctProfessions,
      averageFitScore: round4(totalFit / capableAdults.length),
      guardCount: countsByProfession.guard,
      requiredGuardsForCaptives,
      bottlenecksCovered,
      bottlenecksUncovered,
      categoryCounts,
    },
  };
}

// ============================================================================
// 2. Norland Domestic Wage Circulation, Price Policy & Speculation Risk
// ============================================================================

export type DomesticGood = 'meal' | 'ale' | 'cloth' | 'medicine';

export const ALL_DOMESTIC_GOODS: readonly DomesticGood[] = [
  'meal',
  'ale',
  'cloth',
  'medicine',
] as const;

export type MarketCommodity =
  | 'steel'
  | 'wood'
  | 'stone'
  | 'ale'
  | 'meal'
  | 'cloth'
  | 'sculpture'
  | 'chemfuel';

export const ALL_MARKET_COMMODITIES: readonly MarketCommodity[] = [
  'steel',
  'wood',
  'stone',
  'ale',
  'meal',
  'cloth',
  'sculpture',
  'chemfuel',
] as const;

export const MIN_DAILY_WAGE = 2;
export const MAX_DAILY_WAGE = 25;
export const MIN_DOMESTIC_PRICE = 1;
export const MAX_DOMESTIC_PRICE = 100;
export const SPECULATION_PRICE_RATIO_THRESHOLD = 0.6;

export const DEFAULT_EXTERNAL_BASE_PRICES: Readonly<Record<DomesticGood, number>> = {
  meal: 11,
  ale: 10,
  cloth: 14,
  medicine: 18,
};

export const DEFAULT_MARKET_COMMODITY_BASE_PRICES: Readonly<Record<MarketCommodity, number>> = {
  steel: 2,
  wood: 1.15,
  stone: 1.75,
  ale: 10,
  meal: 11,
  cloth: 14,
  sculpture: 65,
  chemfuel: 14,
};

export interface DomesticDailyLedger {
  wagesPaid: number;
  marketRevenue: number;
  goodsBought: number;
  goodsBoughtByType: Record<DomesticGood, number>;
  missedPurchases: number;
  pricedOutCount: number;
  unpaidWorkersCount: number;
  smuggledUnits: number;
}

export interface DomesticEconomyState {
  version: 1;
  day: number;
  /** Daily wage per free working colonist (clamped 2..25 Silver). */
  dailyWageSilver: number;
  marketPrices: Record<DomesticGood, number>;
  wallets: Record<string, number>;
  /** Commodity oversupply saturation in [0, 0.70]. */
  marketCapSaturation: Record<MarketCommodity, number>;
  /** 0..100 pressure from underpriced domestic goods attracting smugglers/outsiders. */
  externalSpeculationPressure: number;
  treasurySilver: number;
  dailyLedger: DomesticDailyLedger;
}

export interface MarketColonistInput {
  id: string;
  name: string;
  profession?: ProfessionId;
  dead?: boolean;
  downed?: boolean;
  isCaptive?: boolean;
  isYouth?: boolean;
  age?: number;
  /** 0..100; < 65 triggers ale purchase desire. */
  mood?: number;
  /** 0..100; < 55 triggers ale purchase desire. */
  rest?: number;
  /** 0..100 */
  food?: number;
  /** 0..100; < 45 triggers cloth purchase desire. */
  apparelCondition?: number;
  /** True if sick/injured and seeking medicine at market. */
  needsMedicine?: boolean;
}

export type DomesticStock = Record<DomesticGood, number>;

export interface WagePolicyChangeResult {
  previousWage: number;
  dailyWageSilver: number;
  clamped: boolean;
  mealCoverageRatio: number;
  pricedOutRisk: boolean;
  affordabilityTier: 'starvation' | 'tight' | 'balanced' | 'generous';
  warning: string | null;
}

export interface PricePolicyChangeResult {
  good: DomesticGood;
  previousPrice: number;
  newPrice: number;
  clamped: boolean;
  externalBasePrice: number;
  ratioToExternal: number;
  speculationRisk: boolean;
  pricedOutRisk: boolean;
  warning: string | null;
}

export interface UnderpricedGoodAlert {
  good: DomesticGood;
  domesticPrice: number;
  externalBasePrice: number;
  ratioPct: number;
}

export interface ColonistMarketOutcome {
  colonistId: string;
  colonistName: string;
  wageOwed: number;
  wagePaid: number;
  unpaidWage: boolean;
  bought: DomesticGood[];
  spentSilver: number;
  pricedOut: boolean;
  missedGoods: DomesticGood[];
  moodDelta: number;
  moodReasons: string[];
  walletAfter: number;
}

export interface DailyMarketCycleResult {
  day: number;
  workingColonistsCount: number;
  wagesPaid: number;
  marketRevenue: number;
  goodsBought: number;
  goodsBoughtByType: Record<DomesticGood, number>;
  missedPurchases: number;
  pricedOutCount: number;
  unpaidWorkersCount: number;
  unrestWarning: boolean;
  unrestReason: string | null;
  speculationAlert: boolean;
  externalSpeculationPressure: number;
  underpricedGoods: UnderpricedGoodAlert[];
  smuggledUnits: number;
  smuggledByGood: Record<DomesticGood, number>;
  silverBefore: number;
  silverAfter: number;
  silverConserved: boolean;
  outcomes: ColonistMarketOutcome[];
}

export function createEmptyDomesticGoodCounts(): Record<DomesticGood, number> {
  return { meal: 0, ale: 0, cloth: 0, medicine: 0 };
}

export function createEmptyMarketSaturation(): Record<MarketCommodity, number> {
  return {
    steel: 0,
    wood: 0,
    stone: 0,
    ale: 0,
    meal: 0,
    cloth: 0,
    sculpture: 0,
    chemfuel: 0,
  };
}

export function createInitialDomesticEconomyState(
  initialTreasurySilver = 120,
  dailyWageSilver = 10
): DomesticEconomyState {
  const safeTreasury = Math.max(0, Math.floor(Number.isFinite(initialTreasurySilver) ? initialTreasurySilver : 0));
  const safeWage = clamp(Math.round(dailyWageSilver), MIN_DAILY_WAGE, MAX_DAILY_WAGE);

  return {
    version: 1,
    day: 0,
    dailyWageSilver: safeWage,
    marketPrices: {
      meal: 8,
      ale: 7,
      cloth: 10,
      medicine: 14,
    },
    wallets: {},
    marketCapSaturation: createEmptyMarketSaturation(),
    externalSpeculationPressure: 0,
    treasurySilver: safeTreasury,
    dailyLedger: {
      wagesPaid: 0,
      marketRevenue: 0,
      goodsBought: 0,
      goodsBoughtByType: createEmptyDomesticGoodCounts(),
      missedPurchases: 0,
      pricedOutCount: 0,
      unpaidWorkersCount: 0,
      smuggledUnits: 0,
    },
  };
}

export function getTotalCirculatingSilver(econ: DomesticEconomyState): number {
  let walletSum = 0;
  for (const id of Object.keys(econ.wallets)) {
    walletSum += Math.max(0, Math.floor(econ.wallets[id] ?? 0));
  }
  return Math.max(0, Math.floor(econ.treasurySilver)) + walletSum;
}

export function setDailyWage(
  econ: DomesticEconomyState,
  newWage: number
): WagePolicyChangeResult {
  const previousWage = econ.dailyWageSilver;
  const rounded = Math.round(Number.isFinite(newWage) ? newWage : previousWage);
  const clampedWage = clamp(rounded, MIN_DAILY_WAGE, MAX_DAILY_WAGE);
  econ.dailyWageSilver = clampedWage;

  const mealPrice = Math.max(1, econ.marketPrices.meal);
  const mealCoverageRatio = round4(clampedWage / mealPrice);
  const pricedOutRisk = clampedWage < mealPrice;

  let affordabilityTier: WagePolicyChangeResult['affordabilityTier'] = 'balanced';
  let warning: string | null = null;
  if (pricedOutRisk) {
    affordabilityTier = 'starvation';
    warning = `Daily wage (${clampedWage} Ag) is below domestic meal price (${mealPrice} Ag); workers risk being priced out of food.`;
  } else if (clampedWage < mealPrice + Math.ceil(econ.marketPrices.ale * 0.5)) {
    affordabilityTier = 'tight';
  } else if (clampedWage >= mealPrice + econ.marketPrices.ale) {
    affordabilityTier = 'generous';
  }

  return {
    previousWage,
    dailyWageSilver: clampedWage,
    clamped: clampedWage !== rounded,
    mealCoverageRatio,
    pricedOutRisk,
    affordabilityTier,
    warning,
  };
}

export function setDomesticPrice(
  econ: DomesticEconomyState,
  good: DomesticGood,
  newPrice: number,
  externalBasePrices: Partial<Record<DomesticGood, number>> = DEFAULT_EXTERNAL_BASE_PRICES
): PricePolicyChangeResult {
  const previousPrice = econ.marketPrices[good];
  const rounded = Math.round(Number.isFinite(newPrice) ? newPrice : previousPrice);
  const clampedPrice = clamp(rounded, MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE);
  econ.marketPrices[good] = clampedPrice;

  const externalBasePrice = Math.max(
    1,
    externalBasePrices[good] ?? DEFAULT_EXTERNAL_BASE_PRICES[good]
  );
  const ratioToExternal = round4(clampedPrice / externalBasePrice);
  const speculationRisk = ratioToExternal < SPECULATION_PRICE_RATIO_THRESHOLD;
  const pricedOutRisk = good === 'meal' && econ.dailyWageSilver < clampedPrice;

  let warning: string | null = null;
  if (speculationRisk) {
    warning = `Domestic ${good} price (${clampedPrice} Ag) is under 60% of external base (${externalBasePrice} Ag); smugglers and outside speculators will drain stock.`;
  } else if (pricedOutRisk) {
    warning = `Domestic meal price (${clampedPrice} Ag) exceeds daily wage (${econ.dailyWageSilver} Ag); citizens cannot afford daily food.`;
  }

  return {
    good,
    previousPrice,
    newPrice: clampedPrice,
    clamped: clampedPrice !== rounded,
    externalBasePrice,
    ratioToExternal,
    speculationRisk,
    pricedOutRisk,
    warning,
  };
}

/**
 * Executes one deterministic Norland daily wage-and-market circulation cycle:
 * 1. Pays free working adult colonists `dailyWageSilver` from `treasurySilver` into `wallets[id]`
 *    (strict zero-sum silver conservation; unpaid shortfall logs `unpaidWage` mood hit).
 * 2. Workers shop at the Frontier Market for `meal` (+ `medicine` if ill, `ale` if stressed/tired,
 *    `cloth` if tattered), returning Silver from `wallets[id]` into `treasurySilver` and consuming
 *    real `colonyStock`.
 * 3. Tracks `pricedOutCount` and unrest warning when citizens cannot afford food.
 * 4. Evaluates External Speculation Risk when any domestic price is `< 60%` of external base price,
 *    raising `externalSpeculationPressure` and letting smugglers siphon underpriced stock.
 */
export function stepDailyWageAndMarketCycle(
  econ: DomesticEconomyState,
  colonists: readonly MarketColonistInput[],
  colonyStock: DomesticStock,
  externalBasePrices: Partial<Record<DomesticGood, number>> = DEFAULT_EXTERNAL_BASE_PRICES,
  options: { useProfessionWeights?: boolean } = {}
): DailyMarketCycleResult {
  const silverBefore = getTotalCirculatingSilver(econ);
  econ.day += 1;

  // Deterministic eligible free adult worker order (captives are unpaid and excluded from wages/shopping)
  const workers = [...colonists]
    .filter(
      (c) =>
        !c.dead &&
        !c.downed &&
        !c.isCaptive &&
        !c.isYouth &&
        (c.age === undefined || c.age >= 18)
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  let wagesPaid = 0;
  let marketRevenue = 0;
  let goodsBought = 0;
  const goodsBoughtByType = createEmptyDomesticGoodCounts();
  let missedPurchases = 0;
  let pricedOutCount = 0;
  let unpaidWorkersCount = 0;
  const outcomes: ColonistMarketOutcome[] = [];

  // Normalize colony stock to non-negative integers before shopping
  for (const good of ALL_DOMESTIC_GOODS) {
    colonyStock[good] = Math.max(0, Math.floor(colonyStock[good] ?? 0));
  }

  // Phase 1: Wage payout (Treasury -> Personal Wallets)
  const payoutRecords = workers.map((worker) => {
    const currentWallet = Math.max(0, Math.floor(econ.wallets[worker.id] ?? 0));
    econ.wallets[worker.id] = currentWallet;

    const wageOwed =
      options.useProfessionWeights && worker.profession
        ? calculateProfessionWage(worker.profession, econ.dailyWageSilver)
        : econ.dailyWageSilver;

    const available = Math.max(0, Math.floor(econ.treasurySilver));
    const paid = Math.min(available, wageOwed);

    econ.treasurySilver = available - paid;
    econ.wallets[worker.id] = currentWallet + paid;
    wagesPaid += paid;

    const unpaidWage = paid < wageOwed;
    if (unpaidWage) {
      unpaidWorkersCount += 1;
    }

    return { worker, wageOwed, wagePaid: paid, unpaidWage };
  });

  // Phase 2: Frontier Market shopping (Personal Wallets -> Treasury + real stock consumption)
  const structuralWageDeficit = econ.dailyWageSilver < econ.marketPrices.meal;

  for (const rec of payoutRecords) {
    const { worker, wageOwed, wagePaid, unpaidWage } = rec;
    const bought: DomesticGood[] = [];
    const missedGoods: DomesticGood[] = [];
    const moodReasons: string[] = [];
    let spentSilver = 0;
    let moodDelta = 0;
    let pricedOut = false;

    if (unpaidWage) {
      moodDelta -= 12;
      moodReasons.push('unpaid_wage');
    }

    const tryPurchase = (
      good: DomesticGood,
      isMealStaple: boolean,
      successMood: number,
      successTag: string,
      failMood: number,
      failTag: string
    ) => {
      const price = Math.max(1, Math.floor(econ.marketPrices[good]));
      const wallet = econ.wallets[worker.id] ?? 0;

      if (wallet < price) {
        missedPurchases += 1;
        missedGoods.push(good);
        moodDelta += failMood;
        moodReasons.push(failTag);
        if (isMealStaple) {
          pricedOut = true;
          pricedOutCount += 1;
        }
        return;
      }

      if (colonyStock[good] <= 0) {
        missedPurchases += 1;
        missedGoods.push(good);
        moodDelta += isMealStaple ? -8 : -2;
        moodReasons.push(`${good}_stockout`);
        return;
      }

      econ.wallets[worker.id] = wallet - price;
      econ.treasurySilver += price;
      colonyStock[good] -= 1;
      spentSilver += price;
      marketRevenue += price;
      goodsBought += 1;
      goodsBoughtByType[good] += 1;
      bought.push(good);
      moodDelta += successMood;
      moodReasons.push(successTag);
    };

    // 2a. Daily staple meal
    tryPurchase('meal', true, 2, 'bought_meal', -10, 'priced_out_meal');

    // Warn workers dipping into personal savings when wage < meal price
    if (!pricedOut && structuralWageDeficit && bought.includes('meal')) {
      moodDelta -= 3;
      moodReasons.push('wage_below_meal_price');
    }

    // 2b. Medicine if ill or injured
    let stillNeedsMedicine = false;
    if (worker.needsMedicine) {
      const hadBefore = bought.length;
      tryPurchase('medicine', false, 4, 'bought_medicine', -5, 'could_not_afford_medicine');
      stillNeedsMedicine = bought.length === hadBefore && colonyStock.medicine > 0;
    }

    // 2c. Ale if stressed (mood < 65) or tired (rest < 55) — hold off if saving for needed medicine
    const isStressedOrTired =
      (worker.mood !== undefined && worker.mood < 65) ||
      (worker.rest !== undefined && worker.rest < 55);
    if (isStressedOrTired && !stillNeedsMedicine) {
      tryPurchase('ale', false, 5, 'bought_ale', -3, 'could_not_afford_ale');
    }

    // 2d. Cloth if tattered (apparelCondition < 45) — hold off if saving for needed medicine
    const isTattered =
      worker.apparelCondition !== undefined && worker.apparelCondition < 45;
    if (isTattered && !stillNeedsMedicine) {
      tryPurchase('cloth', false, 4, 'bought_cloth', -4, 'could_not_afford_cloth');
    }

    outcomes.push({
      colonistId: worker.id,
      colonistName: worker.name,
      wageOwed,
      wagePaid,
      unpaidWage,
      bought,
      spentSilver,
      pricedOut,
      missedGoods,
      moodDelta,
      moodReasons,
      walletAfter: econ.wallets[worker.id] ?? 0,
    });
  }

  // Phase 3: Unrest warning evaluation
  let unrestWarning = false;
  let unrestReason: string | null = null;
  if (pricedOutCount > 0) {
    unrestWarning = true;
    unrestReason = `${pricedOutCount} colonist(s) priced out of daily meals (wage ${econ.dailyWageSilver} Ag vs meal ${econ.marketPrices.meal} Ag).`;
  } else if (unpaidWorkersCount > 0) {
    unrestWarning = true;
    unrestReason = `Colony treasury ran dry; ${unpaidWorkersCount} worker(s) went unpaid.`;
  } else if (structuralWageDeficit && workers.length > 0) {
    unrestWarning = true;
    unrestReason = `Daily wage (${econ.dailyWageSilver} Ag) trails meal price (${econ.marketPrices.meal} Ag); household savings are draining.`;
  }

  // Phase 4: External Speculation Risk (< 60% of external trader base price)
  const underpricedGoods: UnderpricedGoodAlert[] = [];
  let pressureGain = 0;

  for (const good of ALL_DOMESTIC_GOODS) {
    const extBase = Math.max(1, externalBasePrices[good] ?? DEFAULT_EXTERNAL_BASE_PRICES[good]);
    const domesticPrice = econ.marketPrices[good];
    const ratio = domesticPrice / extBase;
    if (ratio < SPECULATION_PRICE_RATIO_THRESHOLD) {
      const depth = SPECULATION_PRICE_RATIO_THRESHOLD - ratio;
      pressureGain += Math.round(14 + depth * 60);
      underpricedGoods.push({
        good,
        domesticPrice,
        externalBasePrice: extBase,
        ratioPct: Math.round(ratio * 100),
      });
    }
  }

  let smuggledUnits = 0;
  const smuggledByGood = createEmptyDomesticGoodCounts();

  if (underpricedGoods.length > 0) {
    econ.externalSpeculationPressure = clamp(
      econ.externalSpeculationPressure + pressureGain,
      0,
      100
    );
    // Once speculation pressure crosses 25, smugglers/outsiders siphon underpriced stock
    if (econ.externalSpeculationPressure >= 25) {
      const drainPerGood = Math.max(1, Math.floor(econ.externalSpeculationPressure / 25));
      for (const alert of underpricedGoods) {
        const availableStock = colonyStock[alert.good];
        if (availableStock > 0) {
          const drained = Math.min(availableStock, drainPerGood);
          colonyStock[alert.good] -= drained;
          smuggledByGood[alert.good] += drained;
          smuggledUnits += drained;
        }
      }
    }
  } else {
    econ.externalSpeculationPressure = clamp(econ.externalSpeculationPressure - 15, 0, 100);
  }

  const speculationAlert = underpricedGoods.length > 0 || econ.externalSpeculationPressure >= 25;

  // Update compact daily ledger
  econ.dailyLedger = {
    wagesPaid,
    marketRevenue,
    goodsBought,
    goodsBoughtByType,
    missedPurchases,
    pricedOutCount,
    unpaidWorkersCount,
    smuggledUnits,
  };

  const silverAfter = getTotalCirculatingSilver(econ);

  return {
    day: econ.day,
    workingColonistsCount: workers.length,
    wagesPaid,
    marketRevenue,
    goodsBought,
    goodsBoughtByType,
    missedPurchases,
    pricedOutCount,
    unpaidWorkersCount,
    unrestWarning,
    unrestReason,
    speculationAlert,
    externalSpeculationPressure: econ.externalSpeculationPressure,
    underpricedGoods,
    smuggledUnits,
    smuggledByGood,
    silverBefore,
    silverAfter,
    silverConserved: silverBefore === silverAfter,
    outcomes,
  };
}

// ============================================================================
// 3. Norland Commodity Market Cap (Oversupply Price Crash & Daily Recovery)
// ============================================================================

export const MAX_MARKET_SATURATION = 0.7;
export const LOW_VOLUME_GRACE_SATURATION = 0.08;
export const MIN_SATURATED_EXPORT_MULTIPLIER = 0.38;
export const DAILY_SATURATION_RECOVERY = 0.12;
export const EXPORT_BASE_SELL_FACTOR = 0.72; // Matches RimFront zero-arbitrage sell factor

/** Regional market absorption volume that saturates a single commodity to 0.70. */
export const COMMODITY_MARKET_CAP_UNITS: Readonly<Record<MarketCommodity, number>> = {
  wood: 120,
  stone: 100,
  steel: 90,
  meal: 60,
  ale: 50,
  cloth: 45,
  chemfuel: 40,
  sculpture: 8,
};

export interface CommodityExportSaleResult {
  commodity: MarketCommodity;
  quantity: number;
  previousSaturation: number;
  newSaturation: number;
  previousMultiplier: number;
  newMultiplier: number;
  effectiveBatchMultiplier: number;
  estimatedExportSilver: number;
  isOversupplied: boolean;
}

export interface SaturationDecayResult {
  daysElapsed: number;
  previousSaturation: Record<MarketCommodity, number>;
  newSaturation: Record<MarketCommodity, number>;
  recoveredCommodities: MarketCommodity[];
}

function multiplierFromSaturation(saturation: number): number {
  const sat = clamp(saturation, 0, MAX_MARKET_SATURATION);
  if (sat <= LOW_VOLUME_GRACE_SATURATION) {
    return 1.0;
  }
  const normalized =
    (sat - LOW_VOLUME_GRACE_SATURATION) /
    (MAX_MARKET_SATURATION - LOW_VOLUME_GRACE_SATURATION);
  const mult = 1.0 - normalized * (1.0 - MIN_SATURATED_EXPORT_MULTIPLIER);
  return round4(clamp(mult, MIN_SATURATED_EXPORT_MULTIPLIER, 1.0));
}

/**
 * Returns regional export price multiplier for a commodity:
 * 1.00 at low volume, smoothly dropping down to 0.38 when flooded (0.70 saturation).
 */
export function getSaturatedExportMultiplier(
  econ: DomesticEconomyState,
  commodity: MarketCommodity
): number {
  const sat = econ.marketCapSaturation[commodity] ?? 0;
  return multiplierFromSaturation(sat);
}

/**
 * Records an export sale of `quantity` units of `commodity`, adding regional saturation
 * up to 0.70 so spam-selling a single resource crashes its export multiplier down to 0.38.
 * Uses midpoint-integrated multiplier for batch valuation (preventing split-sale exploits).
 */
export function recordCommodityExportSale(
  econ: DomesticEconomyState,
  commodity: MarketCommodity,
  quantity: number,
  baseUnitPrice: number = DEFAULT_MARKET_COMMODITY_BASE_PRICES[commodity]
): CommodityExportSaleResult {
  const qty = Math.max(0, Math.floor(Number.isFinite(quantity) ? quantity : 0));
  const previousSaturation = clamp(
    econ.marketCapSaturation[commodity] ?? 0,
    0,
    MAX_MARKET_SATURATION
  );
  const previousMultiplier = multiplierFromSaturation(previousSaturation);

  if (qty === 0) {
    return {
      commodity,
      quantity: 0,
      previousSaturation,
      newSaturation: previousSaturation,
      previousMultiplier,
      newMultiplier: previousMultiplier,
      effectiveBatchMultiplier: previousMultiplier,
      estimatedExportSilver: 0,
      isOversupplied: previousSaturation > LOW_VOLUME_GRACE_SATURATION,
    };
  }

  const capUnits = Math.max(1, COMMODITY_MARKET_CAP_UNITS[commodity]);
  const saturationAdded = (qty / capUnits) * MAX_MARKET_SATURATION;
  const newSaturation = round4(
    clamp(previousSaturation + saturationAdded, 0, MAX_MARKET_SATURATION)
  );
  econ.marketCapSaturation[commodity] = newSaturation;

  const newMultiplier = multiplierFromSaturation(newSaturation);
  // Trapezoidal average prevents gaming by splitting one dump into many tiny batches
  const effectiveBatchMultiplier = round4((previousMultiplier + newMultiplier) / 2);
  const safeBase = Math.max(0, Number.isFinite(baseUnitPrice) ? baseUnitPrice : 0);
  const estimatedExportSilver = Math.max(
    0,
    Math.floor(qty * safeBase * EXPORT_BASE_SELL_FACTOR * effectiveBatchMultiplier)
  );

  return {
    commodity,
    quantity: qty,
    previousSaturation,
    newSaturation,
    previousMultiplier,
    newMultiplier,
    effectiveBatchMultiplier,
    estimatedExportSilver,
    isOversupplied: newSaturation > LOW_VOLUME_GRACE_SATURATION,
  };
}

/**
 * Recovers 12% (0.12) saturation per day across all commodities so regional demand
 * organically rebounds when the colony diversifies or pauses exports.
 */
export function decayMarketSaturationDaily(
  econ: DomesticEconomyState,
  days = 1
): SaturationDecayResult {
  const daysElapsed = Math.max(0, Math.floor(Number.isFinite(days) ? days : 1));
  const previousSaturation = createEmptyMarketSaturation();
  const newSaturation = createEmptyMarketSaturation();
  const recoveredCommodities: MarketCommodity[] = [];

  for (const commodity of ALL_MARKET_COMMODITIES) {
    const prev = clamp(econ.marketCapSaturation[commodity] ?? 0, 0, MAX_MARKET_SATURATION);
    previousSaturation[commodity] = prev;
    const next = round4(Math.max(0, prev - DAILY_SATURATION_RECOVERY * daysElapsed));
    econ.marketCapSaturation[commodity] = next;
    newSaturation[commodity] = next;
    if (next < prev) {
      recoveredCommodities.push(commodity);
    }
  }

  return {
    daysElapsed,
    previousSaturation,
    newSaturation,
    recoveredCommodities,
  };
}

// ============================================================================
// 4. Norland Extended-Shift Unpaid Captive Labor & Guard Requirement
// ============================================================================

export interface CaptiveLaborConfig {
  shiftStartHour: number;
  shiftEndHour: number;
  normalWorkerEndHour: number;
  unpaid: true;
  captivesPerGuard?: number;
}

export const DEFAULT_CAPTIVE_LABOR_CONFIG: Readonly<Required<CaptiveLaborConfig>> = {
  shiftStartHour: 6,
  shiftEndHour: 21,
  normalWorkerEndHour: 18,
  unpaid: true,
  captivesPerGuard: 3,
};

export type CaptiveRevoltEventKind =
  | 'none'
  | 'work_slowdown'
  | 'escape_attempt'
  | 'armed_rebellion';

export interface CaptiveLaborDayReport {
  captivesCount: number;
  activeGuardsCount: number;
  requiredGuardsCount: number;
  guardDeficitCount: number;
  guardRatio: number;
  underGuarded: boolean;
  captiveShiftHours: number;
  normalWorkerShiftHours: number;
  outputMultiplierVsNormal: number;
  extraOutputPct: number;
  totalCaptiveLaborHours: number;
  equivalentNormalWorkerDays: number;
  wageCostSilver: number;
  unpaid: true;
  captiveMoraleAvg: number;
  baseRevoltRiskPct: number;
  underGuardSurgePct: number;
  revoltRiskPct: number;
  revoltTriggered: boolean;
  eventTriggered: CaptiveRevoltEventKind;
  summary: string;
}

export function isHourInCaptiveShift(
  hour: number,
  config: CaptiveLaborConfig = DEFAULT_CAPTIVE_LABOR_CONFIG
): boolean {
  return hour >= config.shiftStartHour && hour < config.shiftEndHour;
}

export function isHourInNormalWorkerShift(
  hour: number,
  config: CaptiveLaborConfig = DEFAULT_CAPTIVE_LABOR_CONFIG
): boolean {
  return hour >= config.shiftStartHour && hour < config.normalWorkerEndHour;
}

export function isExtendedCaptiveOvertimeHour(
  hour: number,
  config: CaptiveLaborConfig = DEFAULT_CAPTIVE_LABOR_CONFIG
): boolean {
  return hour >= config.normalWorkerEndHour && hour < config.shiftEndHour;
}

/**
 * Evaluates one day of Norland extended-shift unpaid captive labor (06:00-21:00 = 15h/day,
 * +25% output vs 06:00-18:00 normal 12h shift, 0 Silver wage) and guard supervision ratio
 * (>= 1 active Guard per 3 working captives). Under-guarding surges revolt risk by +35%..+85%.
 */
export function evaluateCaptiveLaborDay(
  captivesCount: number,
  activeGuardsCount: number,
  captiveMoraleAvg: number,
  config: CaptiveLaborConfig = DEFAULT_CAPTIVE_LABOR_CONFIG
): CaptiveLaborDayReport {
  const captives = Math.max(0, Math.floor(Number.isFinite(captivesCount) ? captivesCount : 0));
  const guards = Math.max(0, Math.floor(Number.isFinite(activeGuardsCount) ? activeGuardsCount : 0));
  const morale = clamp(Number.isFinite(captiveMoraleAvg) ? captiveMoraleAvg : 50, 0, 100);

  const captiveShiftHours = Math.max(1, config.shiftEndHour - config.shiftStartHour);
  const normalWorkerShiftHours = Math.max(1, config.normalWorkerEndHour - config.shiftStartHour);
  const outputMultiplierVsNormal = round4(captiveShiftHours / normalWorkerShiftHours);
  const extraOutputPct = Math.round((outputMultiplierVsNormal - 1) * 100);
  const captivesPerGuard = Math.max(1, Math.floor(config.captivesPerGuard ?? 3));

  if (captives === 0) {
    return {
      captivesCount: 0,
      activeGuardsCount: guards,
      requiredGuardsCount: 0,
      guardDeficitCount: 0,
      guardRatio: 1,
      underGuarded: false,
      captiveShiftHours,
      normalWorkerShiftHours,
      outputMultiplierVsNormal,
      extraOutputPct,
      totalCaptiveLaborHours: 0,
      equivalentNormalWorkerDays: 0,
      wageCostSilver: 0,
      unpaid: true,
      captiveMoraleAvg: morale,
      baseRevoltRiskPct: 0,
      underGuardSurgePct: 0,
      revoltRiskPct: 0,
      revoltTriggered: false,
      eventTriggered: 'none',
      summary: 'No captives assigned to labor shifts today.',
    };
  }

  const requiredGuardsCount = Math.ceil(captives / captivesPerGuard);
  const guardDeficitCount = Math.max(0, requiredGuardsCount - guards);
  const guardRatio = round4(guards / requiredGuardsCount);
  const underGuarded = guardRatio < 1;

  // Baseline unrest from extended unpaid work + low morale
  const moraleUnrest = Math.max(0, (60 - morale) * 0.35);
  const overGuardMitigation = guardRatio > 1 ? Math.min(5, (guardRatio - 1) * 5) : 0;
  const baseRevoltRiskPct = Math.round(clamp(3 + moraleUnrest - overGuardMitigation, 1, 25));

  // Under-guarded revolt surge: +35%..+85% based on guard deficit & low morale
  let underGuardSurgePct = 0;
  if (underGuarded) {
    const deficitFraction = clamp(1 - guardRatio, 0, 1);
    const lowMoraleFactor = clamp(1 - morale / 100, 0, 1);
    underGuardSurgePct = Math.round(
      clamp(35 + deficitFraction * 40 + lowMoraleFactor * 10, 35, 85)
    );
  }

  const revoltRiskPct = clamp(baseRevoltRiskPct + underGuardSurgePct, 0, 100);

  let eventTriggered: CaptiveRevoltEventKind = 'none';
  if (revoltRiskPct >= 70) {
    eventTriggered = 'armed_rebellion';
  } else if (revoltRiskPct >= 40) {
    eventTriggered = 'escape_attempt';
  } else if (revoltRiskPct >= 20) {
    eventTriggered = 'work_slowdown';
  }

  const revoltTriggered = eventTriggered === 'escape_attempt' || eventTriggered === 'armed_rebellion';
  const totalCaptiveLaborHours = captives * captiveShiftHours;
  const equivalentNormalWorkerDays = round4(totalCaptiveLaborHours / normalWorkerShiftHours);

  const summary = underGuarded
    ? `ALERT: ${captives} captives under-guarded (${guards}/${requiredGuardsCount} guards, ratio ${guardRatio}); revolt risk surged +${underGuardSurgePct}% to ${revoltRiskPct}% (${eventTriggered.replace('_', ' ')}).`
    : `${captives} captives worked ${captiveShiftHours}h unpaid shifts (+${extraOutputPct}% output) under ${guards}/${requiredGuardsCount} guards; revolt risk steady at ${revoltRiskPct}%.`;

  return {
    captivesCount: captives,
    activeGuardsCount: guards,
    requiredGuardsCount,
    guardDeficitCount,
    guardRatio,
    underGuarded,
    captiveShiftHours,
    normalWorkerShiftHours,
    outputMultiplierVsNormal,
    extraOutputPct,
    totalCaptiveLaborHours,
    equivalentNormalWorkerDays,
    wageCostSilver: 0,
    unpaid: true,
    captiveMoraleAvg: morale,
    baseRevoltRiskPct,
    underGuardSurgePct,
    revoltRiskPct,
    revoltTriggered,
    eventTriggered,
    summary,
  };
}

// ============================================================================
// 5. Compact Serialization (< 4 KB Save Budget)
// ============================================================================

export const MAX_ECONOMY_SAVE_BYTES = 4096;

interface CompactDomesticEconomyPayload {
  v: 1;
  d: number;
  w: number;
  t: number;
  sp: number;
  p: [number, number, number, number];
  s: [number, number, number, number, number, number, number, number];
  wal: Record<string, number>;
  l: [number, number, number, number, number, number, number];
  lb: [number, number, number, number];
}

/**
 * Compact deterministic serialization for `DomesticEconomyState` (stays well under 4 KB).
 */
export function serializeDomesticEconomyState(econ: DomesticEconomyState): string {
  const compactWallets: Record<string, number> = {};
  const walletKeys = Object.keys(econ.wallets).sort();
  for (const id of walletKeys) {
    const bal = Math.max(0, Math.floor(econ.wallets[id] ?? 0));
    if (bal > 0 || walletKeys.length <= 48) {
      compactWallets[id] = bal;
    }
  }

  const payload: CompactDomesticEconomyPayload = {
    v: 1,
    d: Math.max(0, Math.floor(econ.day)),
    w: clamp(Math.round(econ.dailyWageSilver), MIN_DAILY_WAGE, MAX_DAILY_WAGE),
    t: Math.max(0, Math.floor(econ.treasurySilver)),
    sp: clamp(Math.round(econ.externalSpeculationPressure), 0, 100),
    p: [
      clamp(Math.round(econ.marketPrices.meal), MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE),
      clamp(Math.round(econ.marketPrices.ale), MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE),
      clamp(Math.round(econ.marketPrices.cloth), MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE),
      clamp(Math.round(econ.marketPrices.medicine), MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE),
    ],
    s: [
      round4(clamp(econ.marketCapSaturation.steel ?? 0, 0, MAX_MARKET_SATURATION)),
      round4(clamp(econ.marketCapSaturation.wood ?? 0, 0, MAX_MARKET_SATURATION)),
      round4(clamp(econ.marketCapSaturation.stone ?? 0, 0, MAX_MARKET_SATURATION)),
      round4(clamp(econ.marketCapSaturation.ale ?? 0, 0, MAX_MARKET_SATURATION)),
      round4(clamp(econ.marketCapSaturation.meal ?? 0, 0, MAX_MARKET_SATURATION)),
      round4(clamp(econ.marketCapSaturation.cloth ?? 0, 0, MAX_MARKET_SATURATION)),
      round4(clamp(econ.marketCapSaturation.sculpture ?? 0, 0, MAX_MARKET_SATURATION)),
      round4(clamp(econ.marketCapSaturation.chemfuel ?? 0, 0, MAX_MARKET_SATURATION)),
    ],
    wal: compactWallets,
    l: [
      Math.max(0, Math.floor(econ.dailyLedger.wagesPaid)),
      Math.max(0, Math.floor(econ.dailyLedger.marketRevenue)),
      Math.max(0, Math.floor(econ.dailyLedger.goodsBought)),
      Math.max(0, Math.floor(econ.dailyLedger.missedPurchases)),
      Math.max(0, Math.floor(econ.dailyLedger.pricedOutCount)),
      Math.max(0, Math.floor(econ.dailyLedger.unpaidWorkersCount)),
      Math.max(0, Math.floor(econ.dailyLedger.smuggledUnits)),
    ],
    lb: [
      Math.max(0, Math.floor(econ.dailyLedger.goodsBoughtByType.meal)),
      Math.max(0, Math.floor(econ.dailyLedger.goodsBoughtByType.ale)),
      Math.max(0, Math.floor(econ.dailyLedger.goodsBoughtByType.cloth)),
      Math.max(0, Math.floor(econ.dailyLedger.goodsBoughtByType.medicine)),
    ],
  };

  return JSON.stringify(payload);
}

/**
 * Restores a validated `DomesticEconomyState` from compact JSON (or raw full JSON).
 */
export function deserializeDomesticEconomyState(raw: string): DomesticEconomyState {
  const fallback = createInitialDomesticEconomyState();
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return fallback;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fallback;
  }

  if (!parsed || typeof parsed !== 'object') {
    return fallback;
  }

  const obj = parsed as Partial<CompactDomesticEconomyPayload & DomesticEconomyState>;

  // Compact payload v1
  if (obj.v === 1 && Array.isArray(obj.p) && Array.isArray(obj.s)) {
    const wallets: Record<string, number> = {};
    if (obj.wal && typeof obj.wal === 'object') {
      for (const [k, v] of Object.entries(obj.wal)) {
        if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          wallets[k] = Math.floor(v);
        }
      }
    }

    const l = Array.isArray(obj.l) ? obj.l : [0, 0, 0, 0, 0, 0, 0];
    const lb = Array.isArray(obj.lb) ? obj.lb : [0, 0, 0, 0];

    return {
      version: 1,
      day: Math.max(0, Math.floor(Number(obj.d) || 0)),
      dailyWageSilver: clamp(Math.round(Number(obj.w) || 10), MIN_DAILY_WAGE, MAX_DAILY_WAGE),
      marketPrices: {
        meal: clamp(Math.round(Number(obj.p[0]) || 8), MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE),
        ale: clamp(Math.round(Number(obj.p[1]) || 7), MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE),
        cloth: clamp(Math.round(Number(obj.p[2]) || 10), MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE),
        medicine: clamp(Math.round(Number(obj.p[3]) || 14), MIN_DOMESTIC_PRICE, MAX_DOMESTIC_PRICE),
      },
      wallets,
      marketCapSaturation: {
        steel: round4(clamp(Number(obj.s[0]) || 0, 0, MAX_MARKET_SATURATION)),
        wood: round4(clamp(Number(obj.s[1]) || 0, 0, MAX_MARKET_SATURATION)),
        stone: round4(clamp(Number(obj.s[2]) || 0, 0, MAX_MARKET_SATURATION)),
        ale: round4(clamp(Number(obj.s[3]) || 0, 0, MAX_MARKET_SATURATION)),
        meal: round4(clamp(Number(obj.s[4]) || 0, 0, MAX_MARKET_SATURATION)),
        cloth: round4(clamp(Number(obj.s[5]) || 0, 0, MAX_MARKET_SATURATION)),
        sculpture: round4(clamp(Number(obj.s[6]) || 0, 0, MAX_MARKET_SATURATION)),
        chemfuel: round4(clamp(Number(obj.s[7]) || 0, 0, MAX_MARKET_SATURATION)),
      },
      externalSpeculationPressure: clamp(Math.round(Number(obj.sp) || 0), 0, 100),
      treasurySilver: Math.max(0, Math.floor(Number(obj.t) || 0)),
      dailyLedger: {
        wagesPaid: Math.max(0, Math.floor(Number(l[0]) || 0)),
        marketRevenue: Math.max(0, Math.floor(Number(l[1]) || 0)),
        goodsBought: Math.max(0, Math.floor(Number(l[2]) || 0)),
        goodsBoughtByType: {
          meal: Math.max(0, Math.floor(Number(lb[0]) || 0)),
          ale: Math.max(0, Math.floor(Number(lb[1]) || 0)),
          cloth: Math.max(0, Math.floor(Number(lb[2]) || 0)),
          medicine: Math.max(0, Math.floor(Number(lb[3]) || 0)),
        },
        missedPurchases: Math.max(0, Math.floor(Number(l[3]) || 0)),
        pricedOutCount: Math.max(0, Math.floor(Number(l[4]) || 0)),
        unpaidWorkersCount: Math.max(0, Math.floor(Number(l[5]) || 0)),
        smuggledUnits: Math.max(0, Math.floor(Number(l[6]) || 0)),
      },
    };
  }

  return fallback;
}

export function measureEconomySaveBytes(econ: DomesticEconomyState): number {
  return new TextEncoder().encode(serializeDomesticEconomyState(econ)).length;
}
