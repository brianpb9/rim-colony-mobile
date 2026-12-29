// ============================================================================
// Wave 43 Track 1 — Open-Ended Colony Experimental Innovation Engine
//
// Pure, 100% deterministic (zero non-seeded RNG), save-compact (< 2 KB JSON)
// R&D and frontier megaproject engine across 6 Frontier Domains and 12
// distinct out-of-the-box colony innovations.
//
// Features:
//   - 6 Frontier Domains: civic, agronomy, cybernetics, culture, defense, logistics
//   - 12 distinct innovations with real Wood/Steel/Stone/Component/Chemfuel/Silver costs
//   - Skill & technology prerequisites with zero-mutation shortfall/gate refusal
//   - Multi-day R&D progression (0..100%) with seeded Breakthrough vs Minor Setback rolls
//   - Balanced hard-capped colony modifiers (no trade arbitrage, no freebies)
//   - Plain-English Chronicle & AI Mind Thought Stream digests
// ============================================================================

export const EXPERIMENTAL_INNOVATION_SAVE_VERSION = 1;
export const EXPERIMENTAL_INNOVATION_MAX_SAVE_BYTES = 2048;
export const MAX_PENDING_PROPOSALS = 4;
export const MAX_INNOVATION_CHRONICLE = 8;

export type FrontierDomain =
  | 'civic'
  | 'agronomy'
  | 'cybernetics'
  | 'culture'
  | 'defense'
  | 'logistics';

export const FRONTIER_DOMAINS: readonly FrontierDomain[] = [
  'civic',
  'agronomy',
  'cybernetics',
  'culture',
  'defense',
  'logistics',
] as const;

export const FRONTIER_DOMAIN_LABELS: Readonly<Record<FrontierDomain, string>> = {
  civic: 'Civic Architecture',
  agronomy: 'Frontier Agronomy',
  cybernetics: 'Bio-Cybernetics',
  culture: 'Colony Culture',
  defense: 'Perimeter Defense',
  logistics: 'Supply & Logistics',
};

export type InnovationId =
  | 'geothermal_greenhouse_dome'
  | 'cryo_seed_vault'
  | 'acoustic_peace_bell'
  | 'synthetic_spice_brewery'
  | 'bionic_apprenticeship_guild'
  | 'neural_triage_loom'
  | 'solar_night_market'
  | 'holographic_council_chamber'
  | 'kinetic_rail_pylon'
  | 'starlight_observatory'
  | 'atmospheric_dew_harvester'
  | 'clockwork_postal_automata';

export type InnovationResourceKey =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'component'
  | 'chemfuel'
  | 'silver';

export const INNOVATION_RESOURCE_KEYS: readonly InnovationResourceKey[] = [
  'wood',
  'steel',
  'stone',
  'component',
  'chemfuel',
  'silver',
] as const;

export type InnovationSkillKey =
  | 'shooting'
  | 'melee'
  | 'construction'
  | 'mining'
  | 'growing'
  | 'cooking'
  | 'medical'
  | 'intellectual';

export interface ColonyResourcePool {
  wood: number;
  steel: number;
  stone: number;
  component: number;
  chemfuel: number;
  silver: number;
}

export type ResourceCost = Partial<Record<InnovationResourceKey, number>>;
export type SkillGate = Partial<Record<InnovationSkillKey, number>>;

export interface InnovationModifiers {
  cropYieldBonusPct: number;
  coldSnapResiliencePct: number;
  foodSpoilageReductionPct: number;
  moodStabilityBonus: number;
  socialConflictReductionPct: number;
  tradePriceBonusPct: number;
  researchSpeedBonusPct: number;
  surgerySuccessBonusPct: number;
  triageRecoverySpeedPct: number;
  craftQualityBonusPct: number;
  workSpeedBonusPct: number;
  turretAccuracyBonusPct: number;
  perimeterArmorBonusPct: number;
  raidEarlyWarningHours: number;
  haulSpeedBonusPct: number;
}

export const INNOVATION_MODIFIER_CAPS: Readonly<InnovationModifiers> = {
  cropYieldBonusPct: 25,
  coldSnapResiliencePct: 30,
  foodSpoilageReductionPct: 30,
  moodStabilityBonus: 12,
  socialConflictReductionPct: 30,
  tradePriceBonusPct: 12, // Strictly capped to prevent buy/sell trade arbitrage
  researchSpeedBonusPct: 25,
  surgerySuccessBonusPct: 20,
  triageRecoverySpeedPct: 25,
  craftQualityBonusPct: 15,
  workSpeedBonusPct: 15,
  turretAccuracyBonusPct: 15,
  perimeterArmorBonusPct: 20,
  raidEarlyWarningHours: 8,
  haulSpeedBonusPct: 22,
};

export interface ExperimentalInnovationDef {
  readonly id: InnovationId;
  readonly title: string;
  readonly domain: FrontierDomain;
  readonly summary: string;
  readonly minDay: number;
  readonly durationDays: number;
  readonly cost: Readonly<ResourceCost>;
  readonly skillGate: Readonly<SkillGate>;
  readonly techGate: readonly string[];
  readonly modifiers: Readonly<Partial<InnovationModifiers>>;
}

export const EXPERIMENTAL_INNOVATION_CATALOG: readonly ExperimentalInnovationDef[] = [
  {
    id: 'geothermal_greenhouse_dome',
    title: 'Geothermal Greenhouse Dome',
    domain: 'agronomy',
    summary: 'Pressurized glass dome warmed by deep thermal vents for year-round frontier harvests.',
    minDay: 12,
    durationDays: 4,
    cost: { wood: 40, steel: 90, stone: 60, component: 3, chemfuel: 20, silver: 120 },
    skillGate: { growing: 6, intellectual: 5 },
    techGate: ['electricity'],
    modifiers: { cropYieldBonusPct: 16, coldSnapResiliencePct: 22 },
  },
  {
    id: 'cryo_seed_vault',
    title: 'Cryo-Seed Vault',
    domain: 'agronomy',
    summary: 'Sub-zero heirloom seed repository preserving blight-proof cultivars and extending food storage.',
    minDay: 18,
    durationDays: 5,
    cost: { steel: 110, stone: 80, component: 4, chemfuel: 30, silver: 180 },
    skillGate: { growing: 7, intellectual: 7 },
    techGate: ['electricity', 'mechanized_farming'],
    modifiers: { cropYieldBonusPct: 12, foodSpoilageReductionPct: 25, coldSnapResiliencePct: 18 },
  },
  {
    id: 'acoustic_peace_bell',
    title: 'Acoustic Peace-Bell',
    domain: 'culture',
    summary: 'Harmonic bronze-steel carillon whose resonant chimes soothe evening nerves and curb quarrels.',
    minDay: 10,
    durationDays: 3,
    cost: { wood: 50, steel: 75, stone: 70, silver: 140 },
    skillGate: { construction: 6, intellectual: 4 },
    techGate: ['stonecutting'],
    modifiers: { moodStabilityBonus: 6, socialConflictReductionPct: 20 },
  },
  {
    id: 'synthetic_spice_brewery',
    title: 'Synthetic Spice Brewery',
    domain: 'culture',
    summary: 'Bio-fermentation vat crafting aromatic frontier seasonings that elevate rations and trade value.',
    minDay: 13,
    durationDays: 3.5,
    cost: { wood: 35, steel: 65, component: 2, chemfuel: 25, silver: 130 },
    skillGate: { cooking: 7, intellectual: 5 },
    techGate: ['electricity'],
    modifiers: { moodStabilityBonus: 5, tradePriceBonusPct: 8, foodSpoilageReductionPct: 10 },
  },
  {
    id: 'bionic_apprenticeship_guild',
    title: 'Bionic Apprenticeship Guild',
    domain: 'cybernetics',
    summary: 'Precision micro-lathe fellowship pairing master surgeons with apprentices for reliable augments.',
    minDay: 20,
    durationDays: 5,
    cost: { steel: 120, component: 5, silver: 240 },
    skillGate: { medical: 7, intellectual: 8 },
    techGate: ['electricity', 'bionic_surgery'],
    modifiers: { researchSpeedBonusPct: 14, surgerySuccessBonusPct: 12, craftQualityBonusPct: 10 },
  },
  {
    id: 'neural_triage_loom',
    title: 'Neural Triage Loom',
    domain: 'cybernetics',
    summary: 'Diagnostic fiber-optic harness that maps trauma priorities and accelerates post-op recovery.',
    minDay: 16,
    durationDays: 4.5,
    cost: { steel: 95, component: 4, chemfuel: 15, silver: 210 },
    skillGate: { medical: 8, intellectual: 7 },
    techGate: ['electricity', 'medicine_craft'],
    modifiers: { surgerySuccessBonusPct: 15, triageRecoverySpeedPct: 18 },
  },
  {
    id: 'solar_night_market',
    title: 'Solar Night Market',
    domain: 'civic',
    summary: 'Lantern-lit evening bazaar powered by stored solar cells, boosting caravan morale and commerce.',
    minDay: 12,
    durationDays: 3,
    cost: { wood: 70, steel: 55, stone: 40, component: 2, silver: 150 },
    skillGate: { construction: 5, intellectual: 4 },
    techGate: ['electricity'],
    modifiers: { tradePriceBonusPct: 10, moodStabilityBonus: 5, workSpeedBonusPct: 6 },
  },
  {
    id: 'holographic_council_chamber',
    title: 'Holographic Council Chamber',
    domain: 'civic',
    summary: 'Projected topographic assembly hall where settlers debate policy with live colony telemetry.',
    minDay: 17,
    durationDays: 4.5,
    cost: { steel: 100, stone: 90, component: 4, chemfuel: 20, silver: 220 },
    skillGate: { intellectual: 8, construction: 6 },
    techGate: ['electricity', 'grand_architecture'],
    modifiers: { researchSpeedBonusPct: 10, socialConflictReductionPct: 18, moodStabilityBonus: 4 },
  },
  {
    id: 'kinetic_rail_pylon',
    title: 'Kinetic Rail-Pylon',
    domain: 'defense',
    summary: 'Electromagnetic calibration pylon synchronizing perimeter turrets and bracing nearby stonework.',
    minDay: 19,
    durationDays: 5,
    cost: { steel: 150, stone: 60, component: 5, chemfuel: 35, silver: 260 },
    skillGate: { shooting: 6, intellectual: 7, construction: 6 },
    techGate: ['electricity', 'precision_turrets'],
    modifiers: { turretAccuracyBonusPct: 12, perimeterArmorBonusPct: 14 },
  },
  {
    id: 'starlight_observatory',
    title: 'Starlight Observatory',
    domain: 'defense',
    summary: 'High-lens horizon dome spotting distant dust plumes hours before raiders reach the walls.',
    minDay: 16,
    durationDays: 4.5,
    cost: { steel: 110, stone: 100, component: 4, silver: 230 },
    skillGate: { intellectual: 9, construction: 5 },
    techGate: ['electricity', 'stonecutting'],
    modifiers: { raidEarlyWarningHours: 6, researchSpeedBonusPct: 12, turretAccuracyBonusPct: 6 },
  },
  {
    id: 'atmospheric_dew_harvester',
    title: 'Atmospheric Dew Harvester',
    domain: 'logistics',
    summary: 'Radiative condenser sails pulling clean water from dawn fog to irrigate beds and ease hauling.',
    minDay: 13,
    durationDays: 3.5,
    cost: { wood: 30, steel: 85, component: 3, chemfuel: 20, silver: 140 },
    skillGate: { construction: 6, growing: 5 },
    techGate: ['electricity'],
    modifiers: { cropYieldBonusPct: 10, haulSpeedBonusPct: 8, workSpeedBonusPct: 6 },
  },
  {
    id: 'clockwork_postal_automata',
    title: 'Clockwork Postal Automata',
    domain: 'logistics',
    summary: 'Spring-driven pneumatic couriers shuttling tools, components, and blueprints between workshops.',
    minDay: 17,
    durationDays: 4,
    cost: { wood: 45, steel: 105, component: 4, chemfuel: 25, silver: 190 },
    skillGate: { construction: 7, intellectual: 6 },
    techGate: ['electricity', 'fabrication'],
    modifiers: { haulSpeedBonusPct: 18, workSpeedBonusPct: 10, craftQualityBonusPct: 8 },
  },
] as const;

export const EXPERIMENTAL_INNOVATION_IDS: readonly InnovationId[] =
  EXPERIMENTAL_INNOVATION_CATALOG.map((item) => item.id);

const INNOVATION_BY_ID: ReadonlyMap<InnovationId, ExperimentalInnovationDef> = new Map(
  EXPERIMENTAL_INNOVATION_CATALOG.map((item) => [item.id, item])
);

export function getExperimentalInnovationDef(
  id: string
): ExperimentalInnovationDef | undefined {
  return INNOVATION_BY_ID.get(id as InnovationId);
}

// ============================================================================
// Deterministic Seeded Hash & PRNG Helpers (Zero non-seeded RNG)
// ============================================================================

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function hashString32(input: string, seed: number): number {
  let h = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function seededRoll01(seed: number, salt: string): number {
  let x = hashString32(salt, seed);
  x = (x + 0x6d2b79f5) >>> 0;
  let t = Math.imul(x ^ (x >>> 15), 1 | x);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ============================================================================
// State & Action Types
// ============================================================================

export type InnovationStatus = 'proposed' | 'active' | 'completed';

export interface InnovationProposal {
  id: InnovationId;
  domain: FrontierDomain;
  proposerName: string;
  proposedDay: number;
  fundedDay: number | null;
  status: InnovationStatus;
  progressPct: number; // 0..100
  milestonesRolled: number; // 0, 1, 2 (at 35% and 70%)
  breakthroughs: number;
  setbacks: number;
}

export interface CompletedInnovationRecord {
  id: InnovationId;
  completedDay: number;
  proposerName: string;
  breakthroughs: number;
  setbacks: number;
}

export type InnovationChronicleKind =
  | 'proposed'
  | 'funded'
  | 'breakthrough'
  | 'setback'
  | 'completed';

export interface InnovationChronicleEntry {
  day: number;
  kind: InnovationChronicleKind;
  innovationId: InnovationId;
  text: string;
}

export interface ExperimentalInnovationState {
  version: number;
  seed: number;
  day: number;
  proposals: InnovationProposal[];
  activeId: InnovationId | null;
  completed: CompletedInnovationRecord[];
  chronicle: InnovationChronicleEntry[];
  totalBreakthroughs: number;
  totalSetbacks: number;
}

export type UnlockedTechInput =
  | Iterable<string>
  | Readonly<Record<string, boolean | undefined>>;

export interface ProposeInnovationInput {
  day: number;
  proposerName: string;
  innovationId?: InnovationId;
  preferredDomain?: FrontierDomain;
  colonySkills?: Readonly<Partial<Record<InnovationSkillKey, number>>>;
  unlockedTechs?: UnlockedTechInput;
  enforceGates?: boolean;
}

export interface ProposeInnovationResult {
  ok: boolean;
  reason?:
    | 'unknown_innovation'
    | 'already_completed'
    | 'already_proposed'
    | 'proposal_queue_full'
    | 'day_too_early'
    | 'missing_tech'
    | 'missing_skill'
    | 'no_eligible_innovation';
  proposal?: InnovationProposal;
  missingTechs?: string[];
  missingSkills?: Partial<Record<InnovationSkillKey, { required: number; actual: number }>>;
  chronicleEntry?: InnovationChronicleEntry;
}

export interface FundInnovationInput {
  day: number;
  innovationId: InnovationId;
  resources: ColonyResourcePool;
  reserves?: Partial<ColonyResourcePool>;
  colonySkills?: Readonly<Partial<Record<InnovationSkillKey, number>>>;
  unlockedTechs?: UnlockedTechInput;
}

export interface FundInnovationResult {
  ok: boolean;
  reason?:
    | 'not_proposed'
    | 'already_active'
    | 'another_project_active'
    | 'already_completed'
    | 'day_too_early'
    | 'missing_tech'
    | 'missing_skill'
    | 'insufficient_resources';
  paid?: ResourceCost;
  shortfalls?: ResourceCost;
  missingTechs?: string[];
  missingSkills?: Partial<Record<InnovationSkillKey, { required: number; actual: number }>>;
  chronicleEntry?: InnovationChronicleEntry;
}

export type LabRollOutcome = 'none' | 'steady' | 'breakthrough' | 'setback';

export interface StepInnovationLabInput {
  day: number;
  dtDays: number;
  researcherSkill?: number; // 0..20 intellectual skill
  researcherName?: string;
  labEfficiency?: number; // default 1.0, clamped 0.25..2.0
}

export interface StepInnovationLabResult {
  progressed: boolean;
  activeId: InnovationId | null;
  progressBeforePct: number;
  progressAfterPct: number;
  rollOutcome: LabRollOutcome;
  completedId: InnovationId | null;
  chronicleEntries: InnovationChronicleEntry[];
}

export interface InnovationAiMindDigest {
  headline: string;
  summary: string;
  activeInnovationTitle: string | null;
  activeDomainLabel: string | null;
  activeProgressPct: number;
  pendingProposalCount: number;
  completedCount: number;
  totalCatalogCount: number;
  domainCoverage: Record<FrontierDomain, number>;
  thoughts: string[];
}

// ============================================================================
// Gate & Helper Utilities
// ============================================================================

function toUnlockedTechSet(input?: UnlockedTechInput): Set<string> {
  const out = new Set<string>();
  if (!input) return out;
  if (typeof (input as Iterable<string>)[Symbol.iterator] === 'function') {
    for (const id of input as Iterable<string>) {
      if (typeof id === 'string' && id.length > 0) out.add(id);
    }
    return out;
  }
  const rec = input as Readonly<Record<string, boolean | undefined>>;
  for (const [k, v] of Object.entries(rec)) {
    if (v) out.add(k);
  }
  return out;
}

function checkTechGate(def: ExperimentalInnovationDef, unlocked?: UnlockedTechInput): string[] {
  if (def.techGate.length === 0) return [];
  const techSet = toUnlockedTechSet(unlocked);
  return def.techGate.filter((t) => !techSet.has(t));
}

function checkSkillGate(
  def: ExperimentalInnovationDef,
  skills?: Readonly<Partial<Record<InnovationSkillKey, number>>>
): Partial<Record<InnovationSkillKey, { required: number; actual: number }>> {
  const missing: Partial<Record<InnovationSkillKey, { required: number; actual: number }>> = {};
  for (const [key, req] of Object.entries(def.skillGate) as Array<[InnovationSkillKey, number]>) {
    const actual = Math.max(0, Math.floor(skills?.[key] ?? 0));
    if (actual < req) {
      missing[key] = { required: req, actual };
    }
  }
  return missing;
}

function formatCostSummary(cost: Readonly<ResourceCost>): string {
  const labels: Record<InnovationResourceKey, string> = {
    wood: 'Wood',
    steel: 'Steel',
    stone: 'Stone',
    component: 'Components',
    chemfuel: 'Chemfuel',
    silver: 'Silver',
  };
  const parts: string[] = [];
  for (const key of INNOVATION_RESOURCE_KEYS) {
    const amount = cost[key] ?? 0;
    if (amount > 0) parts.push(`${amount} ${labels[key]}`);
  }
  return parts.join(', ');
}

function pushChronicle(
  state: ExperimentalInnovationState,
  entry: InnovationChronicleEntry
): InnovationChronicleEntry {
  state.chronicle.push(entry);
  if (state.chronicle.length > MAX_INNOVATION_CHRONICLE) {
    state.chronicle.splice(0, state.chronicle.length - MAX_INNOVATION_CHRONICLE);
  }
  return entry;
}

function sanitizeName(name: string, fallback: string): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, 24);
}

// ============================================================================
// 1. State Factory
// ============================================================================

export function createExperimentalInnovationState(
  seed = 4301,
  initialDay = 1
): ExperimentalInnovationState {
  const safeSeed = Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 4301;
  const safeDay = Math.max(1, Math.floor(Number.isFinite(initialDay) ? initialDay : 1));
  return {
    version: EXPERIMENTAL_INNOVATION_SAVE_VERSION,
    seed: safeSeed,
    day: safeDay,
    proposals: [],
    activeId: null,
    completed: [],
    chronicle: [],
    totalBreakthroughs: 0,
    totalSetbacks: 0,
  };
}

// ============================================================================
// 2. Propose Colony Innovation
// ============================================================================

export function proposeColonyInnovation(
  state: ExperimentalInnovationState,
  input: ProposeInnovationInput
): ProposeInnovationResult {
  const day = Math.max(1, Math.floor(Number.isFinite(input.day) ? input.day : state.day));
  state.day = Math.max(state.day, day);
  const proposerName = sanitizeName(input.proposerName, 'Lead Researcher');

  const completedSet = new Set(state.completed.map((c) => c.id));
  const proposedSet = new Set(state.proposals.map((p) => p.id));

  if (state.proposals.length >= MAX_PENDING_PROPOSALS) {
    return { ok: false, reason: 'proposal_queue_full' };
  }

  let selectedDef: ExperimentalInnovationDef | undefined;

  if (input.innovationId) {
    selectedDef = getExperimentalInnovationDef(input.innovationId);
    if (!selectedDef) return { ok: false, reason: 'unknown_innovation' };
    if (completedSet.has(selectedDef.id)) return { ok: false, reason: 'already_completed' };
    if (proposedSet.has(selectedDef.id)) return { ok: false, reason: 'already_proposed' };

    if (input.enforceGates !== false) {
      if (day < selectedDef.minDay) {
        return { ok: false, reason: 'day_too_early' };
      }
      if (input.unlockedTechs !== undefined) {
        const missingTechs = checkTechGate(selectedDef, input.unlockedTechs);
        if (missingTechs.length > 0) {
          return { ok: false, reason: 'missing_tech', missingTechs };
        }
      }
      if (input.colonySkills !== undefined) {
        const missingSkills = checkSkillGate(selectedDef, input.colonySkills);
        if (Object.keys(missingSkills).length > 0) {
          return { ok: false, reason: 'missing_skill', missingSkills };
        }
      }
    }
  } else {
    // Deterministically pick an eligible innovation from the catalog
    const candidates = EXPERIMENTAL_INNOVATION_CATALOG.filter((def) => {
      if (completedSet.has(def.id) || proposedSet.has(def.id)) return false;
      if (input.preferredDomain && def.domain !== input.preferredDomain) return false;
      if (input.enforceGates !== false) {
        if (day < def.minDay) return false;
        if (input.unlockedTechs !== undefined && checkTechGate(def, input.unlockedTechs).length > 0) {
          return false;
        }
        if (
          input.colonySkills !== undefined &&
          Object.keys(checkSkillGate(def, input.colonySkills)).length > 0
        ) {
          return false;
        }
      }
      return true;
    });

    if (candidates.length === 0) {
      return { ok: false, reason: 'no_eligible_innovation' };
    }

    // Score deterministically using domain diversity + seeded tie-breaker
    const domainCounts: Record<FrontierDomain, number> = {
      civic: 0,
      agronomy: 0,
      cybernetics: 0,
      culture: 0,
      defense: 0,
      logistics: 0,
    };
    for (const c of state.completed) {
      const def = getExperimentalInnovationDef(c.id);
      if (def) domainCounts[def.domain] += 1;
    }
    for (const p of state.proposals) {
      domainCounts[p.domain] += 1;
    }

    let best = candidates[0];
    let bestScore = -Infinity;
    for (const def of candidates) {
      const noveltyBonus = 10 - domainCounts[def.domain] * 3;
      const roll = seededRoll01(
        state.seed,
        `propose:${day}:${proposerName}:${def.id}:${state.completed.length}:${state.proposals.length}`
      );
      const score = noveltyBonus + roll;
      if (score > bestScore) {
        bestScore = score;
        best = def;
      }
    }
    selectedDef = best;
  }

  const proposal: InnovationProposal = {
    id: selectedDef.id,
    domain: selectedDef.domain,
    proposerName,
    proposedDay: day,
    fundedDay: null,
    status: 'proposed',
    progressPct: 0,
    milestonesRolled: 0,
    breakthroughs: 0,
    setbacks: 0,
  };

  state.proposals.push(proposal);
  const chronicleEntry = pushChronicle(state, {
    day,
    kind: 'proposed',
    innovationId: selectedDef.id,
    text: `${proposerName} proposed the ${selectedDef.title} (${FRONTIER_DOMAIN_LABELS[selectedDef.domain]}). Estimated outlay: ${formatCostSummary(selectedDef.cost)}.`,
  });

  return { ok: true, proposal, chronicleEntry };
}

// ============================================================================
// 3. Fund Innovation Proposal (Real Resource Debit & Strict Shortfall Guard)
// ============================================================================

export function fundInnovationProposal(
  state: ExperimentalInnovationState,
  input: FundInnovationInput
): FundInnovationResult {
  const day = Math.max(1, Math.floor(Number.isFinite(input.day) ? input.day : state.day));
  const def = getExperimentalInnovationDef(input.innovationId);
  if (!def) return { ok: false, reason: 'not_proposed' };

  if (state.completed.some((c) => c.id === input.innovationId)) {
    return { ok: false, reason: 'already_completed' };
  }

  const proposal = state.proposals.find((p) => p.id === input.innovationId);
  if (!proposal) return { ok: false, reason: 'not_proposed' };

  if (proposal.status === 'active') {
    return { ok: false, reason: 'already_active' };
  }
  if (state.activeId !== null && state.activeId !== input.innovationId) {
    return { ok: false, reason: 'another_project_active' };
  }

  // Gate checks BEFORE touching any resource
  if (day < def.minDay) {
    return { ok: false, reason: 'day_too_early' };
  }
  if (input.unlockedTechs !== undefined) {
    const missingTechs = checkTechGate(def, input.unlockedTechs);
    if (missingTechs.length > 0) {
      return { ok: false, reason: 'missing_tech', missingTechs };
    }
  }
  if (input.colonySkills !== undefined) {
    const missingSkills = checkSkillGate(def, input.colonySkills);
    if (Object.keys(missingSkills).length > 0) {
      return { ok: false, reason: 'missing_skill', missingSkills };
    }
  }

  // Strict zero-mutation shortfall check
  const shortfalls: ResourceCost = {};
  let hasShortfall = false;
  for (const key of INNOVATION_RESOURCE_KEYS) {
    const needed = Math.max(0, Math.floor(def.cost[key] ?? 0));
    if (needed === 0) continue;
    const reserve = Math.max(0, Math.floor(input.reserves?.[key] ?? 0));
    const available = Math.max(0, Math.floor(input.resources[key] ?? 0));
    if (available < needed + reserve) {
      shortfalls[key] = needed + reserve - available;
      hasShortfall = true;
    }
  }

  if (hasShortfall) {
    return { ok: false, reason: 'insufficient_resources', shortfalls };
  }

  // Commit real resource debit
  const paid: ResourceCost = {};
  for (const key of INNOVATION_RESOURCE_KEYS) {
    const needed = Math.max(0, Math.floor(def.cost[key] ?? 0));
    if (needed > 0) {
      input.resources[key] = Math.max(0, Math.floor(input.resources[key] ?? 0) - needed);
      paid[key] = needed;
    }
  }

  state.day = Math.max(state.day, day);
  proposal.status = 'active';
  proposal.fundedDay = day;
  state.activeId = proposal.id;

  const chronicleEntry = pushChronicle(state, {
    day,
    kind: 'funded',
    innovationId: def.id,
    text: `Colony funded the ${def.title} for ${formatCostSummary(paid)}. Experimental lab work has begun.`,
  });

  return { ok: true, paid, chronicleEntry };
}

// ============================================================================
// 4. Step Experimental Innovation Lab (Multi-Day R&D + Seeded Breakthrough/Setback)
// ============================================================================

const MILESTONE_THRESHOLDS = [35, 70] as const;

export function stepExperimentalInnovationLab(
  state: ExperimentalInnovationState,
  input: StepInnovationLabInput
): StepInnovationLabResult {
  const day = Math.max(1, Math.floor(Number.isFinite(input.day) ? input.day : state.day));
  state.day = Math.max(state.day, day);
  const dtDays = clamp(input.dtDays, 0, 10);

  if (!state.activeId || dtDays <= 0) {
    return {
      progressed: false,
      activeId: state.activeId,
      progressBeforePct: 0,
      progressAfterPct: 0,
      rollOutcome: 'none',
      completedId: null,
      chronicleEntries: [],
    };
  }

  const proposal = state.proposals.find((p) => p.id === state.activeId && p.status === 'active');
  if (!proposal) {
    state.activeId = null;
    return {
      progressed: false,
      activeId: null,
      progressBeforePct: 0,
      progressAfterPct: 0,
      rollOutcome: 'none',
      completedId: null,
      chronicleEntries: [],
    };
  }

  const def = getExperimentalInnovationDef(proposal.id)!;
  const skill = clamp(input.researcherSkill ?? 6, 0, 20);
  const efficiency = clamp(input.labEfficiency ?? 1.0, 0.25, 2.0);
  const researcherName = sanitizeName(input.researcherName ?? proposal.proposerName, 'Lead Researcher');

  const progressBeforePct = proposal.progressPct;
  // Skill factor: 0.70 at skill 0 -> 1.00 at skill 6 -> 1.42 at skill 20
  const skillFactor = 0.7 + skill * 0.036;
  const baseDeltaPct = (dtDays / def.durationDays) * 100 * skillFactor * efficiency;
  let nextPct = round2(clamp(proposal.progressPct + baseDeltaPct, 0, 100));

  let rollOutcome: LabRollOutcome = 'steady';
  const chronicleEntries: InnovationChronicleEntry[] = [];

  // Check deterministic milestone rolls at 35% and 70%
  while (
    proposal.milestonesRolled < MILESTONE_THRESHOLDS.length &&
    nextPct >= MILESTONE_THRESHOLDS[proposal.milestonesRolled] &&
    nextPct < 100
  ) {
    const milestoneIdx = proposal.milestonesRolled;
    proposal.milestonesRolled += 1;

    const roll = seededRoll01(
      state.seed,
      `lab-roll:${proposal.id}:m${milestoneIdx}:day${proposal.fundedDay ?? day}`
    );
    const breakthroughChance = clamp(0.26 + skill * 0.01, 0.26, 0.44);
    const setbackChance = clamp(0.18 - skill * 0.005, 0.08, 0.18);

    if (roll < breakthroughChance) {
      rollOutcome = 'breakthrough';
      proposal.breakthroughs += 1;
      state.totalBreakthroughs += 1;
      nextPct = round2(clamp(nextPct + 14, 0, 100));
      chronicleEntries.push(
        pushChronicle(state, {
          day,
          kind: 'breakthrough',
          innovationId: def.id,
          text: `Lab breakthrough on the ${def.title}: ${researcherName} unlocked a cleaner prototype (+14% progress).`,
        })
      );
    } else if (roll < breakthroughChance + setbackChance) {
      rollOutcome = 'setback';
      proposal.setbacks += 1;
      state.totalSetbacks += 1;
      nextPct = round2(clamp(nextPct - 8, 5, 99));
      chronicleEntries.push(
        pushChronicle(state, {
          day,
          kind: 'setback',
          innovationId: def.id,
          text: `Minor lab setback on the ${def.title}: a calibration fault cost ${researcherName} time (-8% progress).`,
        })
      );
    }
  }

  proposal.progressPct = nextPct;

  let completedId: InnovationId | null = null;
  if (proposal.progressPct >= 100) {
    proposal.progressPct = 100;
    proposal.status = 'completed';
    completedId = proposal.id;
    state.activeId = null;
    state.proposals = state.proposals.filter((p) => p.id !== proposal.id);
    state.completed.push({
      id: proposal.id,
      completedDay: day,
      proposerName: proposal.proposerName,
      breakthroughs: proposal.breakthroughs,
      setbacks: proposal.setbacks,
    });
    chronicleEntries.push(
      pushChronicle(state, {
        day,
        kind: 'completed',
        innovationId: def.id,
        text: `Innovation completed: the ${def.title} is now operational across the colony (${FRONTIER_DOMAIN_LABELS[def.domain]}).`,
      })
    );
  }

  return {
    progressed: true,
    activeId: state.activeId,
    progressBeforePct,
    progressAfterPct: nextPct,
    rollOutcome,
    completedId,
    chronicleEntries,
  };
}

// ============================================================================
// 5. Balanced Hard-Capped Active Modifiers
// ============================================================================

export function getActiveInnovationModifiers(
  state: Readonly<ExperimentalInnovationState>
): InnovationModifiers {
  const totals: InnovationModifiers = {
    cropYieldBonusPct: 0,
    coldSnapResiliencePct: 0,
    foodSpoilageReductionPct: 0,
    moodStabilityBonus: 0,
    socialConflictReductionPct: 0,
    tradePriceBonusPct: 0,
    researchSpeedBonusPct: 0,
    surgerySuccessBonusPct: 0,
    triageRecoverySpeedPct: 0,
    craftQualityBonusPct: 0,
    workSpeedBonusPct: 0,
    turretAccuracyBonusPct: 0,
    perimeterArmorBonusPct: 0,
    raidEarlyWarningHours: 0,
    haulSpeedBonusPct: 0,
  };

  for (const rec of state.completed) {
    const def = getExperimentalInnovationDef(rec.id);
    if (!def) continue;
    for (const key of Object.keys(totals) as Array<keyof InnovationModifiers>) {
      const delta = def.modifiers[key] ?? 0;
      if (delta > 0) {
        totals[key] += delta;
      }
    }
  }

  // Enforce strict balance caps (no arbitrage, no runaway scaling)
  for (const key of Object.keys(totals) as Array<keyof InnovationModifiers>) {
    totals[key] = Math.min(INNOVATION_MODIFIER_CAPS[key], Math.max(0, totals[key]));
  }

  return totals;
}

// ============================================================================
// 6. Plain-English Chronicle & AI Mind Thought Stream Digests
// ============================================================================

export function formatInnovationChronicleDigest(
  state: Readonly<ExperimentalInnovationState>,
  maxEntries = 5
): string[] {
  const limit = Math.max(1, Math.min(MAX_INNOVATION_CHRONICLE, Math.floor(maxEntries)));
  return state.chronicle
    .slice(-limit)
    .map((entry) => `Day ${entry.day}: ${entry.text}`);
}

export function buildInnovationAiMindDigest(
  state: Readonly<ExperimentalInnovationState>
): InnovationAiMindDigest {
  const domainCoverage: Record<FrontierDomain, number> = {
    civic: 0,
    agronomy: 0,
    cybernetics: 0,
    culture: 0,
    defense: 0,
    logistics: 0,
  };
  for (const rec of state.completed) {
    const def = getExperimentalInnovationDef(rec.id);
    if (def) domainCoverage[def.domain] += 1;
  }

  const activeProposal = state.activeId
    ? state.proposals.find((p) => p.id === state.activeId) ?? null
    : null;
  const activeDef = activeProposal ? getExperimentalInnovationDef(activeProposal.id) ?? null : null;
  const pendingCount = state.proposals.filter((p) => p.status === 'proposed').length;
  const completedCount = state.completed.length;
  const totalCatalogCount = EXPERIMENTAL_INNOVATION_CATALOG.length;

  const thoughts: string[] = [];
  let headline: string;
  let summary: string;

  if (activeProposal && activeDef) {
    const pct = Math.round(activeProposal.progressPct);
    headline = `Experimental lab advancing ${activeDef.title} (${pct}% complete).`;
    summary = `${activeProposal.proposerName}'s ${FRONTIER_DOMAIN_LABELS[activeDef.domain]} prototype is ${pct}% complete with ${activeProposal.breakthroughs} breakthroughs and ${activeProposal.setbacks} minor setbacks.`;
    thoughts.push(
      `Focused on ${activeDef.title} (${pct}% complete) under ${FRONTIER_DOMAIN_LABELS[activeDef.domain]}.`
    );
  } else if (pendingCount > 0) {
    const lead = state.proposals[0];
    const leadDef = getExperimentalInnovationDef(lead.id)!;
    headline = `${pendingCount} colony innovation proposal${pendingCount === 1 ? '' : 's'} awaiting funding.`;
    summary = `${lead.proposerName} proposed the ${leadDef.title} (${FRONTIER_DOMAIN_LABELS[leadDef.domain]}). Allocate real materials to start lab trials.`;
    thoughts.push(
      `Reviewing ${leadDef.title} proposal from ${lead.proposerName}; needs ${formatCostSummary(leadDef.cost)}.`
    );
  } else if (completedCount > 0) {
    const latest = state.completed[state.completed.length - 1];
    const latestDef = getExperimentalInnovationDef(latest.id)!;
    headline = `${completedCount} of ${totalCatalogCount} frontier innovations operational.`;
    summary = `Latest milestone: ${latestDef.title} completed on Day ${latest.completedDay}. Researchers are watching for the next frontier idea.`;
    thoughts.push(
      `${latestDef.title} is running smoothly; ${totalCatalogCount - completedCount} frontier concepts remain unexplored.`
    );
  } else {
    headline = 'Experimental innovation bench idle; no frontier proposals yet.';
    summary = 'Colonists will propose bold multi-domain experiments once skills, tech, and colony supplies mature.';
    thoughts.push('Monitoring colony reserves and specialist skills for a first frontier experiment.');
  }

  if (state.chronicle.length > 0) {
    const last = state.chronicle[state.chronicle.length - 1];
    thoughts.push(`Day ${last.day}: ${last.text}`);
  }

  return {
    headline,
    summary,
    activeInnovationTitle: activeDef ? activeDef.title : null,
    activeDomainLabel: activeDef ? FRONTIER_DOMAIN_LABELS[activeDef.domain] : null,
    activeProgressPct: activeProposal ? activeProposal.progressPct : 0,
    pendingProposalCount: pendingCount,
    completedCount,
    totalCatalogCount,
    domainCoverage,
    thoughts,
  };
}

// ============================================================================
// 7. Compact < 2 KB Lossless Serialization
// ============================================================================

const INNOVATION_INDEX_BY_ID: ReadonlyMap<InnovationId, number> = new Map(
  EXPERIMENTAL_INNOVATION_IDS.map((id, idx) => [id, idx])
);

const CHRONICLE_KIND_CODES: readonly InnovationChronicleKind[] = [
  'proposed',
  'funded',
  'breakthrough',
  'setback',
  'completed',
] as const;

interface CompactExperimentalInnovationSave {
  v: number;
  s: number; // seed
  d: number; // day
  a: number; // active index or -1
  // proposals: [idx, proposerName, proposedDay, fundedDayOrNeg1, statusCode(0=proposed,1=active), progressX100, milestonesRolled, breakthroughs, setbacks]
  p: Array<[number, string, number, number, number, number, number, number, number]>;
  // completed: [idx, completedDay, proposerName, breakthroughs, setbacks]
  c: Array<[number, number, string, number, number]>;
  // chronicle: [day, kindIdx, innovationIdx, text]
  ch: Array<[number, number, number, string]>;
  // stats: [totalBreakthroughs, totalSetbacks]
  st: [number, number];
}

export function serializeExperimentalInnovationState(
  state: Readonly<ExperimentalInnovationState>
): string {
  const activeIdx = state.activeId ? (INNOVATION_INDEX_BY_ID.get(state.activeId) ?? -1) : -1;

  const compact: CompactExperimentalInnovationSave = {
    v: EXPERIMENTAL_INNOVATION_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    a: activeIdx,
    p: state.proposals.slice(0, MAX_PENDING_PROPOSALS).map((p) => [
      INNOVATION_INDEX_BY_ID.get(p.id) ?? 0,
      p.proposerName.slice(0, 18),
      p.proposedDay,
      p.fundedDay === null ? -1 : p.fundedDay,
      p.status === 'active' ? 1 : 0,
      Math.round(clamp(p.progressPct, 0, 100) * 100),
      p.milestonesRolled,
      p.breakthroughs,
      p.setbacks,
    ]),
    c: state.completed.map((c) => [
      INNOVATION_INDEX_BY_ID.get(c.id) ?? 0,
      c.completedDay,
      c.proposerName.slice(0, 18),
      c.breakthroughs,
      c.setbacks,
    ]),
    ch: state.chronicle.slice(-MAX_INNOVATION_CHRONICLE).map((e) => [
      e.day,
      Math.max(0, CHRONICLE_KIND_CODES.indexOf(e.kind)),
      INNOVATION_INDEX_BY_ID.get(e.innovationId) ?? 0,
      e.text.slice(0, 110),
    ]),
    st: [state.totalBreakthroughs, state.totalSetbacks],
  };

  // Guarantee strict < 2 KB payload even under worst-case full 12-innovation completion
  let json = JSON.stringify(compact);
  while (json.length > EXPERIMENTAL_INNOVATION_MAX_SAVE_BYTES && compact.ch.length > 0) {
    compact.ch.shift();
    json = JSON.stringify(compact);
  }
  return json;
}

export function deserializeExperimentalInnovationState(
  raw: string
): ExperimentalInnovationState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactExperimentalInnovationSave>;
    if (!parsed || typeof parsed !== 'object') {
      return createExperimentalInnovationState();
    }

    const seed = typeof parsed.s === 'number' && Number.isFinite(parsed.s) ? parsed.s >>> 0 : 4301;
    const day = typeof parsed.d === 'number' && Number.isFinite(parsed.d) ? Math.max(1, Math.floor(parsed.d)) : 1;
    const state = createExperimentalInnovationState(seed, day);

    if (Array.isArray(parsed.p)) {
      for (const row of parsed.p) {
        if (!Array.isArray(row) || row.length < 9) continue;
        const id = EXPERIMENTAL_INNOVATION_IDS[row[0]];
        const def = id ? getExperimentalInnovationDef(id) : undefined;
        if (!id || !def) continue;
        state.proposals.push({
          id,
          domain: def.domain,
          proposerName: sanitizeName(String(row[1] ?? ''), 'Lead Researcher'),
          proposedDay: Math.max(1, Math.floor(Number(row[2]) || 1)),
          fundedDay: Number(row[3]) >= 1 ? Math.floor(Number(row[3])) : null,
          status: row[4] === 1 ? 'active' : 'proposed',
          progressPct: round2(clamp((Number(row[5]) || 0) / 100, 0, 100)),
          milestonesRolled: Math.max(0, Math.min(2, Math.floor(Number(row[6]) || 0))),
          breakthroughs: Math.max(0, Math.floor(Number(row[7]) || 0)),
          setbacks: Math.max(0, Math.floor(Number(row[8]) || 0)),
        });
      }
    }

    if (typeof parsed.a === 'number' && parsed.a >= 0 && parsed.a < EXPERIMENTAL_INNOVATION_IDS.length) {
      const candidateId = EXPERIMENTAL_INNOVATION_IDS[parsed.a];
      if (state.proposals.some((p) => p.id === candidateId && p.status === 'active')) {
        state.activeId = candidateId;
      }
    }

    if (Array.isArray(parsed.c)) {
      for (const row of parsed.c) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const id = EXPERIMENTAL_INNOVATION_IDS[row[0]];
        if (!id) continue;
        state.completed.push({
          id,
          completedDay: Math.max(1, Math.floor(Number(row[1]) || 1)),
          proposerName: sanitizeName(String(row[2] ?? ''), 'Lead Researcher'),
          breakthroughs: Math.max(0, Math.floor(Number(row[3]) || 0)),
          setbacks: Math.max(0, Math.floor(Number(row[4]) || 0)),
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch) {
        if (!Array.isArray(row) || row.length < 4) continue;
        const id = EXPERIMENTAL_INNOVATION_IDS[row[2]];
        if (!id) continue;
        const kind = CHRONICLE_KIND_CODES[row[1]] ?? 'proposed';
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          kind,
          innovationId: id,
          text: String(row[3] ?? ''),
        });
      }
    }

    if (Array.isArray(parsed.st) && parsed.st.length >= 2) {
      state.totalBreakthroughs = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.totalSetbacks = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
    }

    return state;
  } catch {
    return createExperimentalInnovationState();
  }
}

export function getExperimentalInnovationSaveBytes(
  state: Readonly<ExperimentalInnovationState>
): number {
  const json = serializeExperimentalInnovationState(state);
  return new TextEncoder().encode(json).length;
}
