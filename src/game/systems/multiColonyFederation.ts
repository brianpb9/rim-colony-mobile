/**
 * RimFront Wave 34 Track 4 — Multi-Colony Echo Federation Diplomacy,
 * Trade Convoys & Coalition Wars.
 *
 * Pure, 100% deterministic (zero non-seeded RNG), zero-freebie, zero-arbitrage,
 * save-compact (< 4 KB) Multi-Colony Federation engine linking the Home Colony,
 * Daughter Colonies, and Echo Sister Cities.
 */

// ── CONSTANTS & CANONICAL CATALOGS ───────────────────────────────────────────

export const FEDERATION_SAVE_VERSION = 1;
export const FEDERATION_SAVE_MAX_BYTES = 4096;

export const SECESSION_LOYALTY_THRESHOLD = 25;
export const SECESSION_DEADLINE_DAYS = 6;
export const TRIBUTE_CYCLE_DAYS = 5;
export const NEGLECT_GRACE_DAYS = 7;
export const MAX_TAX_TRIBUTE_RATE = 35;
export const TECH_EXCHANGE_SILVER_COST = 25;
export const SECESSION_TAX_RELIEF_MIN_VALUE = 120;
export const DIPLOMATIC_ENVOY_SILVER_COST = 40;
export const DIPLOMATIC_ENVOY_MEAL_COST = 6;

export const MAX_RETAINED_RECEIPTS = 10;
export const MAX_RETAINED_RAIDS = 6;
export const MAX_RETAINED_VOTES = 6;
export const MAX_RETAINED_CRISES = 6;
export const MAX_RETAINED_CHRONICLE = 10;

export const FEDERATION_RESOURCE_IDS = [
  'wood',
  'stone',
  'steel',
  'raw_food',
  'meal',
  'medicine',
  'component',
  'chemfuel',
  'silver',
] as const;

export type FederationResourceId = (typeof FEDERATION_RESOURCE_IDS)[number];

export type ResourceManifest = Partial<Record<FederationResourceId, number>>;
export type ColonyStockpile = Record<FederationResourceId, number>;

export const RESOURCE_SILVER_VALUE: Readonly<Record<FederationResourceId, number>> = {
  wood: 2,
  stone: 2,
  steel: 5,
  raw_food: 3,
  meal: 8,
  medicine: 22,
  component: 35,
  chemfuel: 12,
  silver: 1,
};

export const RESOURCE_LABELS: Readonly<Record<FederationResourceId, string>> = {
  wood: 'Wood',
  stone: 'Stone',
  steel: 'Steel',
  raw_food: 'Raw Food',
  meal: 'Meals',
  medicine: 'Medicine',
  component: 'Components',
  chemfuel: 'Chemfuel',
  silver: 'Silver',
};

export const COLONY_KINDS = [
  'home_colony',
  'daughter_colony',
  'echo_sister_city',
] as const;
export type ColonyKind = (typeof COLONY_KINDS)[number];

export const COLONY_SPECIALTIES = [
  'agriculture',
  'mining',
  'foundry',
  'medicine',
  'research',
  'fortress',
  'trade_hub',
] as const;
export type ColonySpecialty = (typeof COLONY_SPECIALTIES)[number];

export const MEMBER_STATUSES = [
  'active',
  'secession_crisis',
  'seceded',
] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const CONVOY_STATUSES = [
  'in_transit',
  'delivered',
  'cancelled',
] as const;
export type ConvoyStatus = (typeof CONVOY_STATUSES)[number];

export const RIVAL_ARCHETYPES = [
  'feudal_kingdom',
  'viking_clan',
  'outlaw_syndicate',
  'spacer_enclave',
  'sacred_citadel',
] as const;
export type RivalKingdomArchetype = (typeof RIVAL_ARCHETYPES)[number];

export const COALITION_RAID_STATUSES = [
  'marching',
  'completed_victory',
  'completed_repulsed',
] as const;
export type CoalitionRaidStatus = (typeof COALITION_RAID_STATUSES)[number];

export const COUNCIL_PROPOSAL_KINDS = [
  'tax_reform',
  'shared_defense_pact',
  'mutual_tech_exchange',
  'coalition_war_authorization',
  'member_relief_grant',
] as const;
export type CouncilProposalKind = (typeof COUNCIL_PROPOSAL_KINDS)[number];

export const COUNCIL_VOTE_CHOICES = ['yea', 'nay', 'abstain'] as const;
export type CouncilVoteChoice = (typeof COUNCIL_VOTE_CHOICES)[number];

export const SECESSION_TRIGGER_REASONS = [
  'excessive_tax',
  'neglect',
  'combined_grievance',
] as const;
export type SecessionTriggerReason = (typeof SECESSION_TRIGGER_REASONS)[number];

export const SECESSION_CRISIS_STATUSES = [
  'active',
  'resolved',
  'seceded',
] as const;
export type SecessionCrisisStatus = (typeof SECESSION_CRISIS_STATUSES)[number];

export const SECESSION_RESOLUTION_METHODS = [
  'tax_relief',
  'diplomatic_envoy',
  'garrison_intervention',
] as const;
export type SecessionResolutionMethod = (typeof SECESSION_RESOLUTION_METHODS)[number];

export const CHRONICLE_KINDS = [
  'charter_founded',
  'member_joined',
  'convoy_dispatched',
  'convoy_delivered',
  'tribute_collected',
  'tech_exchanged',
  'council_vote',
  'coalition_launched',
  'coalition_resolved',
  'secession_triggered',
  'secession_resolved',
  'member_seceded',
] as const;
export type FederationChronicleKind = (typeof CHRONICLE_KINDS)[number];

// ── CORE INTERFACES ──────────────────────────────────────────────────────────

export interface MemberColony {
  id: string;
  name: string;
  kind: ColonyKind;
  specialty: ColonySpecialty;
  status: MemberStatus;
  population: number;
  loyalty: number; // 0..100
  garrisonPower: number;
  taxTributeRate: number; // integer percentage 0..35
  distanceDays: number; // 0 for Home Colony, 1..8 for members
  techIds: string[];
  stockpile: ColonyStockpile;
  lastContactDay: number;
  joinedDay: number;
}

export interface FederationCharter {
  name: string;
  foundedDay: number;
  sharedDefensePact: boolean;
  mutualTechExchange: boolean;
  defaultTaxTributeRate: number; // 0..35
  unityIndex: number; // 0..100
}

export interface TradeConvoy {
  id: string;
  fromMemberId: string;
  toMemberId: string;
  cargo: ResourceManifest;
  escortPower: number;
  dispatchedDay: number;
  transitDays: number;
  arrivalDay: number;
  status: ConvoyStatus;
  cargoSilverValue: number;
}

export interface ConvoyDeliveryReceipt {
  receiptId: string;
  convoyId: string;
  fromMemberId: string;
  toMemberId: string;
  dispatchedDay: number;
  deliveredDay: number;
  cargo: ResourceManifest;
  totalUnits: number;
  cargoSilverValue: number;
}

export interface RivalKingdomTarget {
  id: string;
  name: string;
  archetype: RivalKingdomArchetype;
  defensePower: number;
  distanceDays: number;
  vaultLoot: ResourceManifest;
}

export interface CoalitionContribution {
  memberId: string;
  committedPower: number;
  casualties: number;
  shareBps: number; // sums to 10000
}

export interface CoalitionRaid {
  id: string;
  targetId: string;
  targetName: string;
  targetArchetype: RivalKingdomArchetype;
  targetDefensePower: number;
  launchedDay: number;
  returnDay: number;
  contributions: CoalitionContribution[];
  totalPower: number;
  status: CoalitionRaidStatus;
  targetVaultLoot: ResourceManifest;
  capturedLoot: ResourceManifest;
  distributedLoot: Record<string, ResourceManifest>;
}

export interface CouncilBallot {
  memberId: string;
  weight: number;
  choice: CouncilVoteChoice;
}

export interface CouncilVoteRecord {
  id: string;
  day: number;
  kind: CouncilProposalKind;
  title: string;
  targetValue: number | null;
  targetId: string | null;
  ballots: CouncilBallot[];
  yeaWeight: number;
  nayWeight: number;
  abstainWeight: number;
  passed: boolean;
}

export interface SecessionCrisis {
  id: string;
  memberId: string;
  triggeredDay: number;
  deadlineDay: number;
  triggerReason: SecessionTriggerReason;
  status: SecessionCrisisStatus;
  resolutionMethod: SecessionResolutionMethod | null;
  resolvedDay: number | null;
}

export interface FederationChronicleEntry {
  id: string;
  day: number;
  kind: FederationChronicleKind;
  text: string;
}

export interface FederationState {
  seed: number;
  day: number;
  nextSeq: number;
  charter: FederationCharter;
  members: MemberColony[];
  convoys: TradeConvoy[];
  receipts: ConvoyDeliveryReceipt[];
  raids: CoalitionRaid[];
  votes: CouncilVoteRecord[];
  crises: SecessionCrisis[];
  chronicle: FederationChronicleEntry[];
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  reason?: string;
  state: FederationState;
  data?: T;
}

export interface FederationAiMindDigest {
  headline: string;
  unitySummary: string;
  urgentAlerts: string[];
  activeLogistics: string[];
  diplomaticRecommendation: string;
  promptContext: string;
}

// ── DETERMINISTIC HASH & MATH HELPERS ────────────────────────────────────────

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Pure FNV-1a 32-bit hash for 100% deterministic seeded simulation.
 */
export function hashFederationSeed(seed: number, salt: string, step = 0): number {
  let h = (2166136261 ^ (seed >>> 0) ^ ((step * 2654435761) >>> 0)) >>> 0;
  for (let i = 0; i < salt.length; i += 1) {
    h ^= salt.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

/**
 * Returns a deterministic floating point number in [0, 1).
 */
export function deterministicRoll(seed: number, salt: string, step = 0): number {
  return hashFederationSeed(seed, salt, step) / 4294967296;
}

// ── RESOURCE & CONSERVATION HELPERS ──────────────────────────────────────────

export function createEmptyStockpile(initial?: ResourceManifest): ColonyStockpile {
  const bag: ColonyStockpile = {
    wood: 0,
    stone: 0,
    steel: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    component: 0,
    chemfuel: 0,
    silver: 0,
  };
  if (initial) {
    for (const r of FEDERATION_RESOURCE_IDS) {
      const qty = initial[r];
      if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
        bag[r] = Math.floor(qty);
      }
    }
  }
  return bag;
}

export function normalizeManifest(manifest: ResourceManifest): ResourceManifest {
  const out: ResourceManifest = {};
  for (const r of FEDERATION_RESOURCE_IDS) {
    const qty = manifest[r];
    if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
      const floored = Math.floor(qty);
      if (floored > 0) out[r] = floored;
    }
  }
  return out;
}

export function getManifestUnits(manifest: ResourceManifest): number {
  let total = 0;
  for (const r of FEDERATION_RESOURCE_IDS) {
    const qty = manifest[r];
    if (typeof qty === 'number' && qty > 0) total += Math.floor(qty);
  }
  return total;
}

export function getManifestSilverValue(manifest: ResourceManifest): number {
  let total = 0;
  for (const r of FEDERATION_RESOURCE_IDS) {
    const qty = manifest[r];
    if (typeof qty === 'number' && qty > 0) {
      total += Math.floor(qty) * RESOURCE_SILVER_VALUE[r];
    }
  }
  return total;
}

export function hasSufficientStockpile(
  stockpile: ColonyStockpile,
  manifest: ResourceManifest
): boolean {
  for (const r of FEDERATION_RESOURCE_IDS) {
    const needed = manifest[r] ?? 0;
    if (needed < 0 || !Number.isInteger(needed)) return false;
    if (needed > 0 && (stockpile[r] ?? 0) < needed) return false;
  }
  return true;
}

function deductStockpile(stockpile: ColonyStockpile, manifest: ResourceManifest): ColonyStockpile {
  const next = { ...stockpile };
  for (const r of FEDERATION_RESOURCE_IDS) {
    const qty = manifest[r] ?? 0;
    if (qty > 0) next[r] = Math.max(0, next[r] - qty);
  }
  return next;
}

function creditStockpile(stockpile: ColonyStockpile, manifest: ResourceManifest): ColonyStockpile {
  const next = { ...stockpile };
  for (const r of FEDERATION_RESOURCE_IDS) {
    const qty = manifest[r] ?? 0;
    if (qty > 0) next[r] += qty;
  }
  return next;
}

export function formatManifestPlainEnglish(manifest: ResourceManifest): string {
  const parts: string[] = [];
  for (const r of FEDERATION_RESOURCE_IDS) {
    const qty = manifest[r];
    if (typeof qty === 'number' && qty > 0) {
      parts.push(`${qty} ${RESOURCE_LABELS[r]}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'no cargo';
}

/**
 * Computes the exact conserved total inventory across all Federation member
 * stockpiles plus all in-transit trade convoys.
 */
export function computeFederationTotalInventory(state: FederationState): ColonyStockpile {
  const total = createEmptyStockpile();
  for (const m of state.members) {
    for (const r of FEDERATION_RESOURCE_IDS) {
      total[r] += m.stockpile[r];
    }
  }
  for (const c of state.convoys) {
    if (c.status === 'in_transit') {
      for (const r of FEDERATION_RESOURCE_IDS) {
        total[r] += c.cargo[r] ?? 0;
      }
    }
  }
  return total;
}

function cloneState(state: FederationState): FederationState {
  return {
    seed: state.seed,
    day: state.day,
    nextSeq: state.nextSeq,
    charter: { ...state.charter },
    members: state.members.map((m) => ({
      ...m,
      techIds: [...m.techIds],
      stockpile: { ...m.stockpile },
    })),
    convoys: state.convoys.map((c) => ({
      ...c,
      cargo: { ...c.cargo },
    })),
    receipts: state.receipts.map((rc) => ({
      ...rc,
      cargo: { ...rc.cargo },
    })),
    raids: state.raids.map((rd) => ({
      ...rd,
      contributions: rd.contributions.map((ct) => ({ ...ct })),
      targetVaultLoot: { ...rd.targetVaultLoot },
      capturedLoot: { ...rd.capturedLoot },
      distributedLoot: Object.fromEntries(
        Object.entries(rd.distributedLoot).map(([k, v]) => [k, { ...v }])
      ),
    })),
    votes: state.votes.map((vt) => ({
      ...vt,
      ballots: vt.ballots.map((b) => ({ ...b })),
    })),
    crises: state.crises.map((sc) => ({ ...sc })),
    chronicle: state.chronicle.map((ch) => ({ ...ch })),
  };
}

function nextId(state: FederationState, prefix: string): string {
  state.nextSeq += 1;
  return `${prefix}_${state.nextSeq}`;
}

function appendChronicle(
  state: FederationState,
  kind: FederationChronicleKind,
  text: string
): void {
  const entry: FederationChronicleEntry = {
    id: nextId(state, 'ch'),
    day: state.day,
    kind,
    text,
  };
  state.chronicle.push(entry);
  if (state.chronicle.length > MAX_RETAINED_CHRONICLE) {
    state.chronicle = state.chronicle.slice(state.chronicle.length - MAX_RETAINED_CHRONICLE);
  }
}

export function computeFederationUnityIndex(members: readonly MemberColony[]): number {
  const nonHome = members.filter((m) => m.kind !== 'home_colony');
  if (nonHome.length === 0) return 100;
  let weightedSum = 0;
  let totalWeight = 0;
  for (const m of nonHome) {
    const w = Math.max(1, m.population);
    const effectiveLoyalty =
      m.status === 'seceded'
        ? 0
        : m.status === 'secession_crisis'
          ? Math.floor(m.loyalty * 0.75)
          : m.loyalty;
    weightedSum += effectiveLoyalty * w;
    totalWeight += w;
  }
  return clampInt(weightedSum / Math.max(1, totalWeight), 0, 100);
}

// ── 1. FEDERATION CHARTER & MEMBER COLONIES ──────────────────────────────────

export interface CreateFederationInput {
  seed: number;
  charterName?: string;
  day?: number;
  homeName?: string;
  homeSpecialty?: ColonySpecialty;
  homePopulation?: number;
  homeGarrisonPower?: number;
  homeTechIds?: string[];
  homeStockpile?: ResourceManifest;
  sharedDefensePact?: boolean;
  mutualTechExchange?: boolean;
  defaultTaxTributeRate?: number;
}

export function createInitialFederationState(input: CreateFederationInput): FederationState {
  const day = Math.max(1, Math.floor(input.day ?? 1));
  const defaultTax = clampInt(input.defaultTaxTributeRate ?? 10, 0, MAX_TAX_TRIBUTE_RATE);
  const homeMember: MemberColony = {
    id: 'home',
    name: input.homeName?.trim() || 'Hearthhold Prime',
    kind: 'home_colony',
    specialty: input.homeSpecialty ?? 'trade_hub',
    status: 'active',
    population: Math.max(1, Math.floor(input.homePopulation ?? 12)),
    loyalty: 100,
    garrisonPower: Math.max(0, Math.floor(input.homeGarrisonPower ?? 80)),
    taxTributeRate: 0,
    distanceDays: 0,
    techIds: Array.from(new Set(input.homeTechIds ?? ['machining'])),
    stockpile: createEmptyStockpile(input.homeStockpile),
    lastContactDay: day,
    joinedDay: day,
  };

  const state: FederationState = {
    seed: Math.floor(input.seed) >>> 0,
    day,
    nextSeq: 0,
    charter: {
      name: input.charterName?.trim() || 'Echo Frontier Federation',
      foundedDay: day,
      sharedDefensePact: input.sharedDefensePact ?? true,
      mutualTechExchange: input.mutualTechExchange ?? true,
      defaultTaxTributeRate: defaultTax,
      unityIndex: 100,
    },
    members: [homeMember],
    convoys: [],
    receipts: [],
    raids: [],
    votes: [],
    crises: [],
    chronicle: [],
  };

  appendChronicle(
    state,
    'charter_founded',
    `${state.charter.name} charter ratified by ${homeMember.name}.`
  );
  return state;
}

export interface AddMemberColonyInput {
  id: string;
  name: string;
  kind: Exclude<ColonyKind, 'home_colony'>;
  specialty: ColonySpecialty;
  population: number;
  loyalty?: number;
  garrisonPower: number;
  taxTributeRate?: number;
  distanceDays: number;
  techIds?: string[];
  stockpile?: ResourceManifest;
}

export function addFederationMember(
  prevState: FederationState,
  input: AddMemberColonyInput
): ActionResult<MemberColony> {
  const id = input.id.trim();
  if (!id || prevState.members.some((m) => m.id === id)) {
    return { ok: false, reason: 'Invalid or duplicate member colony ID.', state: prevState };
  }
  const state = cloneState(prevState);
  const loyalty = clampInt(input.loyalty ?? 70, 0, 100);
  const taxRate = clampInt(
    input.taxTributeRate ?? state.charter.defaultTaxTributeRate,
    0,
    MAX_TAX_TRIBUTE_RATE
  );
  const member: MemberColony = {
    id,
    name: input.name.trim() || id,
    kind: input.kind,
    specialty: input.specialty,
    status: loyalty < SECESSION_LOYALTY_THRESHOLD ? 'secession_crisis' : 'active',
    population: Math.max(1, Math.floor(input.population)),
    loyalty,
    garrisonPower: Math.max(0, Math.floor(input.garrisonPower)),
    taxTributeRate: taxRate,
    distanceDays: clampInt(input.distanceDays, 1, 8),
    techIds: Array.from(new Set(input.techIds ?? [])),
    stockpile: createEmptyStockpile(input.stockpile),
    lastContactDay: state.day,
    joinedDay: state.day,
  };
  state.members.push(member);
  if (member.status === 'secession_crisis') {
    openSecessionCrisis(state, member, 'combined_grievance');
  }
  state.charter.unityIndex = computeFederationUnityIndex(state.members);
  const kindLabel = member.kind === 'daughter_colony' ? 'Daughter Colony' : 'Echo Sister City';
  appendChronicle(
    state,
    'member_joined',
    `${member.name} (${kindLabel}) joined ${state.charter.name} with ${member.population} citizens.`
  );
  return { ok: true, state, data: member };
}

export function getMemberById(
  state: FederationState,
  memberId: string
): MemberColony | undefined {
  return state.members.find((m) => m.id === memberId);
}

export function getMemberVoteWeight(member: MemberColony): number {
  if (member.status === 'seceded') return 0;
  const popVotes = Math.max(1, Math.floor(member.population / 4));
  const kindBonus =
    member.kind === 'home_colony' ? 3 : member.kind === 'echo_sister_city' ? 2 : 1;
  const baseWeight = popVotes + kindBonus;
  if (member.status === 'secession_crisis') {
    return Math.max(1, Math.floor(baseWeight / 2));
  }
  return baseWeight;
}

export function getSharedDefensePower(state: FederationState): number {
  let total = 0;
  for (const m of state.members) {
    if (m.kind === 'home_colony') {
      total += m.garrisonPower;
    } else if (m.status === 'active' && state.charter.sharedDefensePact) {
      total += Math.floor(m.garrisonPower * 0.75);
    }
  }
  return total;
}

export interface CouncilProposalInput {
  kind: CouncilProposalKind;
  title?: string;
  targetValue?: number;
  targetId?: string;
  homeVote: CouncilVoteChoice;
}

export function holdFederationCouncilVote(
  prevState: FederationState,
  input: CouncilProposalInput
): ActionResult<CouncilVoteRecord> {
  const state = cloneState(prevState);
  const ballots: CouncilBallot[] = [];
  let yeaWeight = 0;
  let nayWeight = 0;
  let abstainWeight = 0;

  for (const m of state.members) {
    const weight = getMemberVoteWeight(m);
    if (weight <= 0) continue;

    let choice: CouncilVoteChoice = 'abstain';
    if (m.kind === 'home_colony') {
      choice = input.homeVote;
    } else {
      choice = evaluateMemberCouncilBallot(state, m, input);
    }

    ballots.push({ memberId: m.id, weight, choice });
    if (choice === 'yea') yeaWeight += weight;
    else if (choice === 'nay') nayWeight += weight;
    else abstainWeight += weight;
  }

  const passed = yeaWeight > nayWeight;
  const title = input.title?.trim() || defaultProposalTitle(input);

  if (passed) {
    applyPassedProposal(state, input);
  }

  const record: CouncilVoteRecord = {
    id: nextId(state, 'vt'),
    day: state.day,
    kind: input.kind,
    title,
    targetValue: typeof input.targetValue === 'number' ? Math.round(input.targetValue) : null,
    targetId: input.targetId ?? null,
    ballots,
    yeaWeight,
    nayWeight,
    abstainWeight,
    passed,
  };

  state.votes.push(record);
  if (state.votes.length > MAX_RETAINED_VOTES) {
    state.votes = state.votes.slice(state.votes.length - MAX_RETAINED_VOTES);
  }

  state.charter.unityIndex = computeFederationUnityIndex(state.members);
  appendChronicle(
    state,
    'council_vote',
    `Federation Council ${passed ? 'passed' : 'rejected'} "${title}" (${yeaWeight} yea to ${nayWeight} nay).`
  );
  return { ok: true, state, data: record };
}

function defaultProposalTitle(input: CouncilProposalInput): string {
  switch (input.kind) {
    case 'tax_reform':
      return `Set Federation tribute rate to ${clampInt(input.targetValue ?? 10, 0, MAX_TAX_TRIBUTE_RATE)}%`;
    case 'shared_defense_pact':
      return `${(input.targetValue ?? 1) > 0 ? 'Ratify' : 'Suspend'} Shared Defense Pact`;
    case 'mutual_tech_exchange':
      return `${(input.targetValue ?? 1) > 0 ? 'Enable' : 'Suspend'} Mutual Tech Exchange`;
    case 'coalition_war_authorization':
      return `Authorize Coalition Offensive against ${input.targetId ?? 'Rival Kingdom'}`;
    case 'member_relief_grant':
      return `Approve Emergency Relief Grant for ${input.targetId ?? 'Member Colony'}`;
  }
}

function evaluateMemberCouncilBallot(
  state: FederationState,
  member: MemberColony,
  input: CouncilProposalInput
): CouncilVoteChoice {
  let score = 0;
  switch (input.kind) {
    case 'tax_reform': {
      const proposed = clampInt(input.targetValue ?? state.charter.defaultTaxTributeRate, 0, MAX_TAX_TRIBUTE_RATE);
      score = (member.taxTributeRate - proposed) * 3 + (member.loyalty - 50) * 0.4;
      break;
    }
    case 'shared_defense_pact': {
      const enable = (input.targetValue ?? 1) > 0;
      const base = member.specialty === 'fortress' || member.garrisonPower < 40 ? 25 : 12;
      score = (enable ? base : -base) + (member.loyalty - 40) * 0.5;
      break;
    }
    case 'mutual_tech_exchange': {
      const enable = (input.targetValue ?? 1) > 0;
      const base = member.specialty === 'research' || member.techIds.length < 3 ? 25 : 10;
      score = (enable ? base : -base) + (member.loyalty - 40) * 0.5;
      break;
    }
    case 'coalition_war_authorization': {
      score =
        (member.loyalty - 45) +
        (member.garrisonPower >= 35 ? 15 : -10) +
        (state.charter.sharedDefensePact ? 12 : -8);
      break;
    }
    case 'member_relief_grant': {
      if (input.targetId === member.id) {
        score = 60;
      } else {
        score = member.loyalty - 42;
      }
      break;
    }
  }
  if (score >= 8) return 'yea';
  if (score <= -8) return 'nay';
  return 'abstain';
}

function applyPassedProposal(state: FederationState, input: CouncilProposalInput): void {
  switch (input.kind) {
    case 'tax_reform': {
      const rate = clampInt(
        input.targetValue ?? state.charter.defaultTaxTributeRate,
        0,
        MAX_TAX_TRIBUTE_RATE
      );
      state.charter.defaultTaxTributeRate = rate;
      for (const m of state.members) {
        if (m.kind !== 'home_colony' && m.status !== 'seceded') {
          const prevRate = m.taxTributeRate;
          m.taxTributeRate = rate;
          if (rate < prevRate) {
            m.loyalty = clampInt(m.loyalty + Math.min(12, prevRate - rate), 0, 100);
          } else if (rate > prevRate) {
            m.loyalty = clampInt(m.loyalty - Math.min(12, rate - prevRate), 0, 100);
          }
        }
      }
      break;
    }
    case 'shared_defense_pact': {
      state.charter.sharedDefensePact = (input.targetValue ?? 1) > 0;
      break;
    }
    case 'mutual_tech_exchange': {
      state.charter.mutualTechExchange = (input.targetValue ?? 1) > 0;
      break;
    }
    case 'member_relief_grant': {
      // Conservation-safe: transfers silver from Home Colony to target member if available
      const home = state.members.find((m) => m.kind === 'home_colony');
      const target = input.targetId
        ? state.members.find((m) => m.id === input.targetId && m.status !== 'seceded')
        : undefined;
      if (home && target && home.id !== target.id) {
        const grant = Math.min(
          home.stockpile.silver,
          Math.max(0, Math.floor(input.targetValue ?? 80))
        );
        if (grant > 0) {
          home.stockpile.silver -= grant;
          target.stockpile.silver += grant;
          target.loyalty = clampInt(target.loyalty + Math.min(15, Math.floor(grant / 8)), 0, 100);
          target.lastContactDay = state.day;
        }
      }
      break;
    }
    case 'coalition_war_authorization': {
      // Authorization recorded in votes & boosts morale slightly for active members
      for (const m of state.members) {
        if (m.kind !== 'home_colony' && m.status === 'active') {
          m.loyalty = clampInt(m.loyalty + 2, 0, 100);
        }
      }
      break;
    }
  }
}

/**
 * Mutual Tech Exchange between two active Federation members.
 * Zero-freebie & conserved: recipient transfers TECH_EXCHANGE_SILVER_COST (25 Silver)
 * directly to the sharing colony to fund archive copying and courier transfer.
 */
export function executeMutualTechExchange(
  prevState: FederationState,
  fromMemberId: string,
  toMemberId: string,
  techId: string
): ActionResult<{ techId: string; silverTransferred: number }> {
  if (!prevState.charter.mutualTechExchange) {
    return { ok: false, reason: 'Mutual Tech Exchange is not enabled in the Federation Charter.', state: prevState };
  }
  if (fromMemberId === toMemberId) {
    return { ok: false, reason: 'Source and recipient colonies must be different.', state: prevState };
  }
  const cleanTech = techId.trim();
  if (!cleanTech) {
    return { ok: false, reason: 'Tech ID is required.', state: prevState };
  }

  const state = cloneState(prevState);
  const from = getMemberById(state, fromMemberId);
  const to = getMemberById(state, toMemberId);
  if (!from || !to) {
    return { ok: false, reason: 'Unknown member colony.', state: prevState };
  }
  if (from.status !== 'active' || to.status !== 'active') {
    return { ok: false, reason: 'Both colonies must be active Federation members.', state: prevState };
  }
  if (!from.techIds.includes(cleanTech)) {
    return { ok: false, reason: `${from.name} does not possess tech "${cleanTech}".`, state: prevState };
  }
  if (to.techIds.includes(cleanTech)) {
    return { ok: false, reason: `${to.name} already unlocked "${cleanTech}".`, state: prevState };
  }
  if (to.stockpile.silver < TECH_EXCHANGE_SILVER_COST) {
    return {
      ok: false,
      reason: `${to.name} needs ${TECH_EXCHANGE_SILVER_COST} Silver to fund Mutual Tech Exchange.`,
      state: prevState,
    };
  }

  // Strictly conserved Silver transfer
  to.stockpile.silver -= TECH_EXCHANGE_SILVER_COST;
  from.stockpile.silver += TECH_EXCHANGE_SILVER_COST;
  to.techIds.push(cleanTech);
  to.lastContactDay = state.day;
  from.lastContactDay = state.day;
  if (from.kind !== 'home_colony') from.loyalty = clampInt(from.loyalty + 3, 0, 100);
  if (to.kind !== 'home_colony') to.loyalty = clampInt(to.loyalty + 4, 0, 100);
  state.charter.unityIndex = computeFederationUnityIndex(state.members);

  appendChronicle(
    state,
    'tech_exchanged',
    `${from.name} shared ${cleanTech} schematics with ${to.name} for ${TECH_EXCHANGE_SILVER_COST} Silver.`
  );

  return {
    ok: true,
    state,
    data: { techId: cleanTech, silverTransferred: TECH_EXCHANGE_SILVER_COST },
  };
}

// ── 2. INTER-COLONY TRADE CONVOYS (STRICT CONSERVATION, ZERO ARBITRAGE) ──────

export function computeConvoyTransitDays(from: MemberColony, to: MemberColony): number {
  if (from.id === to.id) return 0;
  if (from.kind === 'home_colony') return Math.max(1, to.distanceDays);
  if (to.kind === 'home_colony') return Math.max(1, from.distanceDays);
  return Math.max(2, Math.ceil((from.distanceDays + to.distanceDays) * 0.75));
}

export interface DispatchTradeConvoyInput {
  fromMemberId: string;
  toMemberId: string;
  cargo: ResourceManifest;
  escortPower?: number;
}

export function dispatchTradeConvoy(
  prevState: FederationState,
  input: DispatchTradeConvoyInput
): ActionResult<TradeConvoy> {
  if (input.fromMemberId === input.toMemberId) {
    return { ok: false, reason: 'Cannot dispatch a convoy to the same colony.', state: prevState };
  }

  // Reject any negative or non-integer cargo quantities strictly
  for (const r of FEDERATION_RESOURCE_IDS) {
    const rawQty = input.cargo[r];
    if (rawQty !== undefined && (!Number.isInteger(rawQty) || rawQty < 0)) {
      return { ok: false, reason: `Invalid cargo quantity for ${r}.`, state: prevState };
    }
  }

  const cargo = normalizeManifest(input.cargo);
  if (getManifestUnits(cargo) <= 0) {
    return { ok: false, reason: 'Trade convoy cargo cannot be empty.', state: prevState };
  }

  const state = cloneState(prevState);
  const from = getMemberById(state, input.fromMemberId);
  const to = getMemberById(state, input.toMemberId);
  if (!from || !to) {
    return { ok: false, reason: 'Unknown source or destination colony.', state: prevState };
  }
  if (from.status === 'seceded' || to.status === 'seceded') {
    return { ok: false, reason: 'Cannot route Federation convoys through seceded colonies.', state: prevState };
  }
  if (!hasSufficientStockpile(from.stockpile, cargo)) {
    return { ok: false, reason: `${from.name} lacks sufficient stockpile for the requested cargo.`, state: prevState };
  }

  const escortPower = Math.max(0, Math.floor(input.escortPower ?? 0));
  if (escortPower > from.garrisonPower) {
    return { ok: false, reason: `${from.name} lacks enough garrison power for escort.`, state: prevState };
  }

  // Strictly deduct real cargo & escort power at dispatch (zero duplication!)
  from.stockpile = deductStockpile(from.stockpile, cargo);
  from.garrisonPower -= escortPower;
  from.lastContactDay = state.day;

  const transitDays = computeConvoyTransitDays(from, to);
  const convoy: TradeConvoy = {
    id: nextId(state, 'cv'),
    fromMemberId: from.id,
    toMemberId: to.id,
    cargo,
    escortPower,
    dispatchedDay: state.day,
    transitDays,
    arrivalDay: state.day + transitDays,
    status: 'in_transit',
    cargoSilverValue: getManifestSilverValue(cargo),
  };

  state.convoys.push(convoy);
  appendChronicle(
    state,
    'convoy_dispatched',
    `Trade convoy departed ${from.name} for ${to.name} carrying ${formatManifestPlainEnglish(cargo)} (${transitDays}d transit).`
  );

  return { ok: true, state, data: convoy };
}

function deliverArrivingConvoys(state: FederationState): ConvoyDeliveryReceipt[] {
  const deliveredNow: ConvoyDeliveryReceipt[] = [];
  const remainingConvoys: TradeConvoy[] = [];

  for (const convoy of state.convoys) {
    if (convoy.status !== 'in_transit' || convoy.arrivalDay > state.day) {
      if (convoy.status === 'in_transit') {
        remainingConvoys.push(convoy);
      }
      continue;
    }

    const from = getMemberById(state, convoy.fromMemberId);
    const to = getMemberById(state, convoy.toMemberId);

    // Return escort power to sender
    if (from && convoy.escortPower > 0) {
      from.garrisonPower += convoy.escortPower;
    }

    // If destination seceded mid-transit, return exact cargo to sender (strict conservation)
    const recipient = to && to.status !== 'seceded' ? to : from;
    if (recipient) {
      recipient.stockpile = creditStockpile(recipient.stockpile, convoy.cargo);
      recipient.lastContactDay = state.day;
      if (recipient.id === to?.id && recipient.kind !== 'home_colony') {
        recipient.loyalty = clampInt(recipient.loyalty + 2, 0, 100);
      }
    }

    const receipt: ConvoyDeliveryReceipt = {
      receiptId: nextId(state, 'rc'),
      convoyId: convoy.id,
      fromMemberId: convoy.fromMemberId,
      toMemberId: recipient ? recipient.id : convoy.toMemberId,
      dispatchedDay: convoy.dispatchedDay,
      deliveredDay: state.day,
      cargo: { ...convoy.cargo },
      totalUnits: getManifestUnits(convoy.cargo),
      cargoSilverValue: convoy.cargoSilverValue,
    };

    deliveredNow.push(receipt);
    state.receipts.push(receipt);

    const fromName = from?.name ?? convoy.fromMemberId;
    const toName = recipient?.name ?? convoy.toMemberId;
    appendChronicle(
      state,
      'convoy_delivered',
      `Trade convoy from ${fromName} delivered ${formatManifestPlainEnglish(convoy.cargo)} to ${toName}.`
    );
  }

  state.convoys = remainingConvoys;
  if (state.receipts.length > MAX_RETAINED_RECEIPTS) {
    state.receipts = state.receipts.slice(state.receipts.length - MAX_RETAINED_RECEIPTS);
  }
  return deliveredNow;
}

// ── 3. JOINT COALITION OFFENSIVE RAIDS ───────────────────────────────────────

export interface CoalitionParticipantCommit {
  memberId: string;
  committedPower: number;
}

export interface LaunchCoalitionRaidInput {
  target: RivalKingdomTarget;
  participants: CoalitionParticipantCommit[];
}

/**
 * Deterministic Hamilton (largest-remainder) proportional allocation.
 * Guarantees sum(allocated[i]) === totalAmount for every resource, with 0 drift.
 */
export function allocateProportionally(
  totalAmount: number,
  weights: readonly { id: string; weight: number }[]
): Record<string, number> {
  const result: Record<string, number> = {};
  const cleanTotal = Math.max(0, Math.floor(totalAmount));
  if (cleanTotal === 0 || weights.length === 0) {
    for (const w of weights) result[w.id] = 0;
    return result;
  }

  const sumWeights = weights.reduce((acc, w) => acc + Math.max(0, w.weight), 0);
  if (sumWeights <= 0) {
    for (const w of weights) result[w.id] = 0;
    return result;
  }

  const shares = weights.map((w, idx) => {
    const exact = (cleanTotal * Math.max(0, w.weight)) / sumWeights;
    const base = Math.floor(exact);
    return {
      id: w.id,
      idx,
      base,
      remainder: exact - base,
      weight: w.weight,
    };
  });

  let allocated = shares.reduce((acc, s) => acc + s.base, 0);
  const leftover = cleanTotal - allocated;

  const ranked = [...shares].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.idx - b.idx;
  });

  for (let i = 0; i < leftover; i += 1) {
    ranked[i % ranked.length].base += 1;
  }

  for (const s of shares) {
    result[s.id] = s.base;
  }
  return result;
}

export function launchCoalitionRaid(
  prevState: FederationState,
  input: LaunchCoalitionRaidInput
): ActionResult<CoalitionRaid> {
  if (!input.target || !input.target.id.trim()) {
    return { ok: false, reason: 'Rival Kingdom target is required.', state: prevState };
  }
  if (input.target.defensePower <= 0 || input.target.distanceDays < 1) {
    return { ok: false, reason: 'Invalid target defense power or distance.', state: prevState };
  }
  if (!input.participants || input.participants.length === 0) {
    return { ok: false, reason: 'At least one participating colony is required.', state: prevState };
  }

  const seen = new Set<string>();
  const state = cloneState(prevState);
  let totalPower = 0;

  for (const p of input.participants) {
    if (seen.has(p.memberId)) {
      return { ok: false, reason: `Duplicate participant ${p.memberId}.`, state: prevState };
    }
    seen.add(p.memberId);
    const member = getMemberById(state, p.memberId);
    if (!member) {
      return { ok: false, reason: `Unknown member colony ${p.memberId}.`, state: prevState };
    }
    if (member.status !== 'active') {
      return { ok: false, reason: `${member.name} cannot join a coalition raid while ${member.status}.`, state: prevState };
    }
    const committed = Math.floor(p.committedPower);
    if (committed <= 0 || committed > member.garrisonPower) {
      return { ok: false, reason: `${member.name} lacks ${committed} available garrison power.`, state: prevState };
    }
    totalPower += committed;
  }

  if (totalPower <= 0) {
    return { ok: false, reason: 'Coalition strike force must have positive power.', state: prevState };
  }

  // Reserve garrison power from each participating member immediately
  const shareAlloc = allocateProportionally(
    10000,
    input.participants.map((p) => ({ id: p.memberId, weight: Math.floor(p.committedPower) }))
  );

  const contributions: CoalitionContribution[] = input.participants.map((p) => {
    const member = getMemberById(state, p.memberId)!;
    const committed = Math.floor(p.committedPower);
    member.garrisonPower -= committed;
    member.lastContactDay = state.day;
    return {
      memberId: p.memberId,
      committedPower: committed,
      casualties: 0,
      shareBps: shareAlloc[p.memberId] ?? 0,
    };
  });

  const roundTripDays = Math.max(2, Math.floor(input.target.distanceDays) * 2);
  const raid: CoalitionRaid = {
    id: nextId(state, 'rd'),
    targetId: input.target.id.trim(),
    targetName: input.target.name.trim() || input.target.id.trim(),
    targetArchetype: input.target.archetype,
    targetDefensePower: Math.floor(input.target.defensePower),
    launchedDay: state.day,
    returnDay: state.day + roundTripDays,
    contributions,
    totalPower,
    status: 'marching',
    targetVaultLoot: normalizeManifest(input.target.vaultLoot),
    capturedLoot: {},
    distributedLoot: {},
  };

  state.raids.push(raid);
  if (state.raids.length > MAX_RETAINED_RAIDS) {
    // Keep all marching raids + most recent completed raids
    const marching = state.raids.filter((r) => r.status === 'marching');
    const completed = state.raids.filter((r) => r.status !== 'marching');
    const keepCompleted = Math.max(0, MAX_RETAINED_RAIDS - marching.length);
    state.raids = [...completed.slice(completed.length - keepCompleted), ...marching];
  }

  appendChronicle(
    state,
    'coalition_launched',
    `Coalition force (${totalPower} power from ${contributions.length} colonies) marched on ${raid.targetName} (${roundTripDays}d campaign).`
  );

  return { ok: true, state, data: raid };
}

function resolveReturningRaids(state: FederationState): CoalitionRaid[] {
  const resolvedNow: CoalitionRaid[] = [];

  for (const raid of state.raids) {
    if (raid.status !== 'marching' || raid.returnDay > state.day) continue;

    // Deterministic tactical variance in [0.92, 1.08]
    const roll = deterministicRoll(state.seed, `coalition:${raid.id}:${raid.targetId}`, state.day);
    const tacticalFactor = 0.92 + roll * 0.16;
    const pactBonus = state.charter.sharedDefensePact ? 1.06 : 1.0;
    const effectiveAttack = raid.totalPower * tacticalFactor * pactBonus;
    const victory = effectiveAttack >= raid.targetDefensePower;

    const powerRatio = effectiveAttack / Math.max(1, raid.targetDefensePower);
    const casualtyRate = victory
      ? Math.max(0.05, Math.min(0.32, 0.28 / Math.max(0.85, powerRatio)))
      : Math.max(0.22, Math.min(0.55, 0.42 / Math.max(0.5, powerRatio)));

    for (const c of raid.contributions) {
      const member = getMemberById(state, c.memberId);
      const losses = clampInt(Math.floor(c.committedPower * casualtyRate), 0, c.committedPower);
      c.casualties = losses;
      if (member) {
        member.garrisonPower += Math.max(0, c.committedPower - losses);
        member.lastContactDay = state.day;
        if (member.kind !== 'home_colony' && member.status !== 'seceded') {
          member.loyalty = clampInt(member.loyalty + (victory ? 5 : -3), 0, 100);
        }
      }
    }

    if (victory) {
      raid.status = 'completed_victory';
      // Capture 60%..100% of finite real vaultLoot (NEVER exceeds targetVaultLoot!)
      const captureFraction = Math.min(1, Math.max(0.6, 0.55 + (powerRatio - 1) * 0.45));
      const captured: ResourceManifest = {};
      const distributed: Record<string, ResourceManifest> = {};
      for (const c of raid.contributions) {
        distributed[c.memberId] = {};
      }

      const weights = raid.contributions.map((c) => ({
        id: c.memberId,
        weight: c.committedPower,
      }));

      for (const r of FEDERATION_RESOURCE_IDS) {
        const available = raid.targetVaultLoot[r] ?? 0;
        if (available <= 0) continue;
        const capQty = Math.min(available, Math.floor(available * captureFraction));
        if (capQty <= 0) continue;
        captured[r] = capQty;

        const split = allocateProportionally(capQty, weights);
        for (const c of raid.contributions) {
          const share = split[c.memberId] ?? 0;
          if (share > 0) {
            distributed[c.memberId][r] = share;
            const member = getMemberById(state, c.memberId);
            if (member) {
              member.stockpile[r] += share;
            }
          }
        }
      }

      raid.capturedLoot = captured;
      raid.distributedLoot = distributed;
      appendChronicle(
        state,
        'coalition_resolved',
        `Coalition assault on ${raid.targetName} triumphed, securing ${formatManifestPlainEnglish(captured)} split proportionally.`
      );
    } else {
      raid.status = 'completed_repulsed';
      raid.capturedLoot = {};
      raid.distributedLoot = {};
      appendChronicle(
        state,
        'coalition_resolved',
        `Coalition assault on ${raid.targetName} was repulsed; surviving garrisons returned home.`
      );
    }

    resolvedNow.push(raid);
  }

  return resolvedNow;
}

// ── 4. SECESSION CRISES & FEDERATION UNITY ───────────────────────────────────

function openSecessionCrisis(
  state: FederationState,
  member: MemberColony,
  reason: SecessionTriggerReason
): SecessionCrisis {
  member.status = 'secession_crisis';
  const existing = state.crises.find(
    (sc) => sc.memberId === member.id && sc.status === 'active'
  );
  if (existing) return existing;

  const crisis: SecessionCrisis = {
    id: nextId(state, 'sc'),
    memberId: member.id,
    triggeredDay: state.day,
    deadlineDay: state.day + SECESSION_DEADLINE_DAYS,
    triggerReason: reason,
    status: 'active',
    resolutionMethod: null,
    resolvedDay: null,
  };
  state.crises.push(crisis);
  if (state.crises.length > MAX_RETAINED_CRISES) {
    const active = state.crises.filter((c) => c.status === 'active');
    const closed = state.crises.filter((c) => c.status !== 'active');
    const keepClosed = Math.max(0, MAX_RETAINED_CRISES - active.length);
    state.crises = [...closed.slice(closed.length - keepClosed), ...active];
  }

  const reasonText =
    reason === 'excessive_tax'
      ? 'excessive tribute burden'
      : reason === 'neglect'
        ? 'prolonged diplomatic neglect'
        : 'tribute pressure and neglect';
  appendChronicle(
    state,
    'secession_triggered',
    `${member.name} entered a Secession Crisis (loyalty ${member.loyalty}) due to ${reasonText}; deadline Day ${crisis.deadlineDay}.`
  );
  return crisis;
}

export interface ResolveSecessionInput {
  memberId: string;
  method: SecessionResolutionMethod;
  /** Required for tax_relief: real Silver/goods transferred from Home Colony to member. */
  reliefCargo?: ResourceManifest;
  /** Optional new tax tribute rate (0..10) applied during tax_relief. */
  newTaxRate?: number;
  /** Used for diplomatic_envoy (social skill 1..20, default 10). */
  envoySkill?: number;
  /** Required for garrison_intervention: Home Colony garrison power deployed. */
  deployedPower?: number;
}

export function resolveSecessionCrisis(
  prevState: FederationState,
  input: ResolveSecessionInput
): ActionResult<SecessionCrisis> {
  const state = cloneState(prevState);
  const home = state.members.find((m) => m.kind === 'home_colony');
  const member = getMemberById(state, input.memberId);
  if (!home || !member || member.kind === 'home_colony') {
    return { ok: false, reason: 'Invalid member colony for secession resolution.', state: prevState };
  }

  const crisis = state.crises.find(
    (sc) => sc.memberId === member.id && sc.status === 'active'
  );
  if (!crisis || member.status !== 'secession_crisis') {
    return { ok: false, reason: `${member.name} has no active Secession Crisis.`, state: prevState };
  }

  if (input.method === 'tax_relief') {
    const cargo = normalizeManifest(input.reliefCargo ?? {});
    const value = getManifestSilverValue(cargo);
    if (value < SECESSION_TAX_RELIEF_MIN_VALUE) {
      return {
        ok: false,
        reason: `Tax Relief requires at least ${SECESSION_TAX_RELIEF_MIN_VALUE} Silver value in real goods/Silver (got ${value}).`,
        state: prevState,
      };
    }
    if (!hasSufficientStockpile(home.stockpile, cargo)) {
      return { ok: false, reason: `${home.name} lacks sufficient stockpile for Tax Relief.`, state: prevState };
    }

    // Strictly conserved real transfer from Home Colony to member
    home.stockpile = deductStockpile(home.stockpile, cargo);
    member.stockpile = creditStockpile(member.stockpile, cargo);
    member.taxTributeRate = clampInt(input.newTaxRate ?? Math.min(member.taxTributeRate, 8), 0, 10);
    const loyaltyGain = clampInt(26 + Math.floor((value - SECESSION_TAX_RELIEF_MIN_VALUE) / 25), 26, 40);
    member.loyalty = clampInt(member.loyalty + loyaltyGain, 0, 100);
    member.status = 'active';
    member.lastContactDay = state.day;

    crisis.status = 'resolved';
    crisis.resolutionMethod = 'tax_relief';
    crisis.resolvedDay = state.day;

    appendChronicle(
      state,
      'secession_resolved',
      `Secession Crisis in ${member.name} resolved via Tax Relief (${formatManifestPlainEnglish(cargo)}, tribute lowered to ${member.taxTributeRate}%).`
    );
  } else if (input.method === 'diplomatic_envoy') {
    const envoyManifest: ResourceManifest = {
      silver: DIPLOMATIC_ENVOY_SILVER_COST,
      meal: DIPLOMATIC_ENVOY_MEAL_COST,
    };
    if (!hasSufficientStockpile(home.stockpile, envoyManifest)) {
      return {
        ok: false,
        reason: `Diplomatic Envoy requires ${DIPLOMATIC_ENVOY_SILVER_COST} Silver and ${DIPLOMATIC_ENVOY_MEAL_COST} Meals from ${home.name}.`,
        state: prevState,
      };
    }

    // Strictly conserved hospitality gift transfer
    home.stockpile = deductStockpile(home.stockpile, envoyManifest);
    member.stockpile = creditStockpile(member.stockpile, envoyManifest);

    const skill = clampInt(input.envoySkill ?? 10, 1, 20);
    const pactBonus = state.charter.sharedDefensePact ? 4 : 0;
    const taxPenalty = member.taxTributeRate > 20 ? 6 : 0;
    const loyaltyGain = Math.max(14, 16 + skill + pactBonus - taxPenalty);
    member.loyalty = clampInt(member.loyalty + loyaltyGain, 0, 100);
    member.lastContactDay = state.day;

    if (member.loyalty >= SECESSION_LOYALTY_THRESHOLD) {
      member.status = 'active';
      crisis.status = 'resolved';
      crisis.resolutionMethod = 'diplomatic_envoy';
      crisis.resolvedDay = state.day;
      appendChronicle(
        state,
        'secession_resolved',
        `Diplomatic Envoy reconciled ${member.name} back into ${state.charter.name} (loyalty ${member.loyalty}).`
      );
    } else {
      appendChronicle(
        state,
        'secession_triggered',
        `Diplomatic Envoy eased tensions in ${member.name} (loyalty ${member.loyalty}), but crisis remains unresolved.`
      );
    }
  } else if (input.method === 'garrison_intervention') {
    const minRequired = Math.max(20, Math.ceil(member.garrisonPower * 0.6));
    const deployed = Math.floor(input.deployedPower ?? 0);
    if (deployed < minRequired) {
      return {
        ok: false,
        reason: `Garrison Intervention requires at least ${minRequired} power (got ${deployed}).`,
        state: prevState,
      };
    }
    if (deployed > home.garrisonPower) {
      return { ok: false, reason: `${home.name} lacks ${deployed} garrison power.`, state: prevState };
    }

    // Real deterministic attrition cost on both Home and target + federation-wide unity penalty
    const homeLosses = Math.max(2, Math.floor(deployed * 0.12));
    const memberLosses = Math.max(2, Math.floor(member.garrisonPower * 0.18));
    home.garrisonPower = Math.max(0, home.garrisonPower - homeLosses);
    member.garrisonPower = Math.max(0, member.garrisonPower - memberLosses);
    member.loyalty = Math.max(member.loyalty, 30);
    member.status = 'active';
    member.lastContactDay = state.day;

    for (const other of state.members) {
      if (other.kind !== 'home_colony' && other.id !== member.id && other.status !== 'seceded') {
        other.loyalty = clampInt(other.loyalty - 4, 0, 100);
      }
    }

    crisis.status = 'resolved';
    crisis.resolutionMethod = 'garrison_intervention';
    crisis.resolvedDay = state.day;

    appendChronicle(
      state,
      'secession_resolved',
      `Garrison Intervention restored order in ${member.name} (${homeLosses} Home casualties; sister colonies unsettled).`
    );
  }

  state.charter.unityIndex = computeFederationUnityIndex(state.members);
  return { ok: true, state, data: crisis };
}

// ── DAILY SIMULATION TICK ────────────────────────────────────────────────────

export interface FederationDayStepResult {
  state: FederationState;
  deliveredReceipts: ConvoyDeliveryReceipt[];
  resolvedRaids: CoalitionRaid[];
  tributeCollectedSilver: number;
  triggeredCrisisIds: string[];
  secededMemberIds: string[];
}

export function advanceFederationDay(prevState: FederationState): FederationDayStepResult {
  const state = cloneState(prevState);
  state.day += 1;

  // 1. Deliver arriving inter-colony convoys (strict conservation)
  const deliveredReceipts = deliverArrivingConvoys(state);

  // 2. Resolve returning coalition offensive raids (proportional conserved loot)
  const resolvedRaids = resolveReturningRaids(state);

  // 3. Collect periodic tax tribute (strictly conserved Silver from member -> Home)
  let tributeCollectedSilver = 0;
  const home = state.members.find((m) => m.kind === 'home_colony');
  if (home && state.day % TRIBUTE_CYCLE_DAYS === 0) {
    for (const m of state.members) {
      if (m.kind === 'home_colony' || m.status !== 'active') continue;
      if (m.taxTributeRate <= 0 || m.stockpile.silver <= 0) continue;
      const due = Math.floor((m.stockpile.silver * m.taxTributeRate) / 100);
      if (due > 0) {
        m.stockpile.silver -= due;
        home.stockpile.silver += due;
        tributeCollectedSilver += due;
      }
    }
    if (tributeCollectedSilver > 0) {
      appendChronicle(
        state,
        'tribute_collected',
        `${home.name} collected ${tributeCollectedSilver} Silver in Federation tribute.`
      );
    }
  }

  // 4. Update member loyalty, trigger Secession Crises (< 25), and enforce deadlines
  const triggeredCrisisIds: string[] = [];
  const secededMemberIds: string[] = [];

  for (const m of state.members) {
    if (m.kind === 'home_colony' || m.status === 'seceded') continue;

    const daysSinceContact = state.day - m.lastContactDay;
    const taxExcess = Math.max(0, m.taxTributeRate - 15);
    const neglectDays = Math.max(0, daysSinceContact - NEGLECT_GRACE_DAYS);

    let delta = 0;
    if (taxExcess > 0) {
      delta -= Math.ceil(taxExcess / 4);
    }
    if (neglectDays > 0) {
      delta -= Math.min(5, 1 + Math.floor(neglectDays / 2));
    }
    if (taxExcess === 0 && daysSinceContact <= 4) {
      if (m.taxTributeRate <= 10) delta += 1;
      if (state.charter.sharedDefensePact && m.loyalty < 85) delta += 1;
    }

    m.loyalty = clampInt(m.loyalty + delta, 0, 100);

    if (m.status === 'active' && m.loyalty < SECESSION_LOYALTY_THRESHOLD) {
      const reason: SecessionTriggerReason =
        taxExcess > 0 && neglectDays > 0
          ? 'combined_grievance'
          : taxExcess > 0
            ? 'excessive_tax'
            : 'neglect';
      const crisis = openSecessionCrisis(state, m, reason);
      triggeredCrisisIds.push(crisis.id);
    } else if (m.status === 'secession_crisis') {
      const activeCrisis = state.crises.find(
        (sc) => sc.memberId === m.id && sc.status === 'active'
      );
      if (activeCrisis && state.day >= activeCrisis.deadlineDay && m.loyalty < SECESSION_LOYALTY_THRESHOLD) {
        m.status = 'seceded';
        activeCrisis.status = 'seceded';
        activeCrisis.resolvedDay = state.day;
        secededMemberIds.push(m.id);
        appendChronicle(
          state,
          'member_seceded',
          `${m.name} formally seceded from ${state.charter.name} after an unresolved Secession Crisis.`
        );
      }
    }
  }

  state.charter.unityIndex = computeFederationUnityIndex(state.members);

  return {
    state,
    deliveredReceipts,
    resolvedRaids,
    tributeCollectedSilver,
    triggeredCrisisIds,
    secededMemberIds,
  };
}

export function advanceFederationDays(
  prevState: FederationState,
  days: number
): FederationDayStepResult {
  const steps = Math.max(0, Math.floor(days));
  let cur = prevState;
  const allReceipts: ConvoyDeliveryReceipt[] = [];
  const allRaids: CoalitionRaid[] = [];
  let totalTribute = 0;
  const allCrises: string[] = [];
  const allSeceded: string[] = [];

  for (let i = 0; i < steps; i += 1) {
    const res = advanceFederationDay(cur);
    cur = res.state;
    allReceipts.push(...res.deliveredReceipts);
    allRaids.push(...res.resolvedRaids);
    totalTribute += res.tributeCollectedSilver;
    allCrises.push(...res.triggeredCrisisIds);
    allSeceded.push(...res.secededMemberIds);
  }

  return {
    state: cur,
    deliveredReceipts: allReceipts,
    resolvedRaids: allRaids,
    tributeCollectedSilver: totalTribute,
    triggeredCrisisIds: allCrises,
    secededMemberIds: allSeceded,
  };
}

// ── 5. SAVE-COMPACT SERIALIZATION (< 4 KB) ───────────────────────────────────

type SparseCargoTuple = [number, number]; // [resourceIdx, qty]

type CompactMemberTuple = [
  string, // 0: id
  string, // 1: name
  number, // 2: kindIdx
  number, // 3: specialtyIdx
  number, // 4: statusIdx
  number, // 5: population
  number, // 6: loyalty
  number, // 7: garrisonPower
  number, // 8: taxTributeRate
  number, // 9: distanceDays
  number, // 10: lastContactDay
  number, // 11: joinedDay
  string[], // 12: techIds
  SparseCargoTuple[], // 13: stockpile
];

type CompactConvoyTuple = [
  string, // id
  string, // fromMemberId
  string, // toMemberId
  SparseCargoTuple[], // cargo
  number, // escortPower
  number, // dispatchedDay
  number, // transitDays
  number, // arrivalDay
  number, // statusIdx
];

type CompactReceiptTuple = [
  string, // receiptId
  string, // convoyId
  string, // fromMemberId
  string, // toMemberId
  number, // dispatchedDay
  number, // deliveredDay
  SparseCargoTuple[], // cargo
];

type CompactRaidTuple = [
  string, // id
  string, // targetId
  string, // targetName
  number, // archetypeIdx
  number, // targetDefensePower
  number, // launchedDay
  number, // returnDay
  number, // statusIdx
  [string, number, number, number][], // contributions: [memberId, committedPower, casualties, shareBps]
  SparseCargoTuple[], // targetVaultLoot
  SparseCargoTuple[], // capturedLoot
  [string, SparseCargoTuple[]][], // distributedLoot
];

type CompactVoteTuple = [
  string, // id
  number, // day
  number, // kindIdx
  string, // title
  number | null, // targetValue
  string | null, // targetId
  [string, number, number][], // ballots: [memberId, weight, choiceIdx]
  number, // passed (0/1)
];

type CompactCrisisTuple = [
  string, // id
  string, // memberId
  number, // triggeredDay
  number, // deadlineDay
  number, // reasonIdx
  number, // statusIdx
  number, // methodIdx (-1 if null)
  number | null, // resolvedDay
];

type CompactChronicleTuple = [
  string, // id
  number, // day
  number, // kindIdx
  string, // text
];

export interface CompactFederationSave {
  v: number;
  sd: number;
  d: number;
  sq: number;
  ch: [string, number, number, number, number]; // [name, foundedDay, flagsBitmask, defaultTax, unityIndex]
  m: CompactMemberTuple[];
  cv: CompactConvoyTuple[];
  rc: CompactReceiptTuple[];
  rd: CompactRaidTuple[];
  vt: CompactVoteTuple[];
  sc: CompactCrisisTuple[];
  cr: CompactChronicleTuple[];
}

function encodeManifestSparse(manifest: ResourceManifest | ColonyStockpile): SparseCargoTuple[] {
  const out: SparseCargoTuple[] = [];
  for (let i = 0; i < FEDERATION_RESOURCE_IDS.length; i += 1) {
    const qty = manifest[FEDERATION_RESOURCE_IDS[i]];
    if (typeof qty === 'number' && qty > 0) {
      out.push([i, Math.floor(qty)]);
    }
  }
  return out;
}

function decodeManifestSparse(tuples: readonly SparseCargoTuple[]): ResourceManifest {
  const out: ResourceManifest = {};
  for (const [idx, qty] of tuples) {
    const res = FEDERATION_RESOURCE_IDS[idx];
    if (res && typeof qty === 'number' && qty > 0) {
      out[res] = Math.floor(qty);
    }
  }
  return out;
}

function decodeStockpileSparse(tuples: readonly SparseCargoTuple[]): ColonyStockpile {
  return createEmptyStockpile(decodeManifestSparse(tuples));
}

export function serializeFederationState(state: FederationState): CompactFederationSave {
  const flags =
    (state.charter.sharedDefensePact ? 1 : 0) |
    (state.charter.mutualTechExchange ? 2 : 0);

  return {
    v: FEDERATION_SAVE_VERSION,
    sd: state.seed >>> 0,
    d: state.day,
    sq: state.nextSeq,
    ch: [
      state.charter.name,
      state.charter.foundedDay,
      flags,
      state.charter.defaultTaxTributeRate,
      state.charter.unityIndex,
    ],
    m: state.members.map((m) => [
      m.id,
      m.name,
      COLONY_KINDS.indexOf(m.kind),
      COLONY_SPECIALTIES.indexOf(m.specialty),
      MEMBER_STATUSES.indexOf(m.status),
      m.population,
      m.loyalty,
      m.garrisonPower,
      m.taxTributeRate,
      m.distanceDays,
      m.lastContactDay,
      m.joinedDay,
      [...m.techIds],
      encodeManifestSparse(m.stockpile),
    ]),
    cv: state.convoys.map((c) => [
      c.id,
      c.fromMemberId,
      c.toMemberId,
      encodeManifestSparse(c.cargo),
      c.escortPower,
      c.dispatchedDay,
      c.transitDays,
      c.arrivalDay,
      CONVOY_STATUSES.indexOf(c.status),
    ]),
    rc: state.receipts.slice(-MAX_RETAINED_RECEIPTS).map((rc) => [
      rc.receiptId,
      rc.convoyId,
      rc.fromMemberId,
      rc.toMemberId,
      rc.dispatchedDay,
      rc.deliveredDay,
      encodeManifestSparse(rc.cargo),
    ]),
    rd: state.raids.slice(-MAX_RETAINED_RAIDS).map((rd) => [
      rd.id,
      rd.targetId,
      rd.targetName,
      RIVAL_ARCHETYPES.indexOf(rd.targetArchetype),
      rd.targetDefensePower,
      rd.launchedDay,
      rd.returnDay,
      COALITION_RAID_STATUSES.indexOf(rd.status),
      rd.contributions.map((ct) => [ct.memberId, ct.committedPower, ct.casualties, ct.shareBps]),
      encodeManifestSparse(rd.targetVaultLoot),
      encodeManifestSparse(rd.capturedLoot),
      Object.entries(rd.distributedLoot).map(([k, v]) => [k, encodeManifestSparse(v)]),
    ]),
    vt: state.votes.slice(-MAX_RETAINED_VOTES).map((vt) => [
      vt.id,
      vt.day,
      COUNCIL_PROPOSAL_KINDS.indexOf(vt.kind),
      vt.title,
      vt.targetValue,
      vt.targetId,
      vt.ballots.map((b) => [b.memberId, b.weight, COUNCIL_VOTE_CHOICES.indexOf(b.choice)]),
      vt.passed ? 1 : 0,
    ]),
    sc: state.crises.slice(-MAX_RETAINED_CRISES).map((sc) => [
      sc.id,
      sc.memberId,
      sc.triggeredDay,
      sc.deadlineDay,
      SECESSION_TRIGGER_REASONS.indexOf(sc.triggerReason),
      SECESSION_CRISIS_STATUSES.indexOf(sc.status),
      sc.resolutionMethod ? SECESSION_RESOLUTION_METHODS.indexOf(sc.resolutionMethod) : -1,
      sc.resolvedDay,
    ]),
    cr: state.chronicle.slice(-MAX_RETAINED_CHRONICLE).map((ch) => [
      ch.id,
      ch.day,
      CHRONICLE_KINDS.indexOf(ch.kind),
      ch.text,
    ]),
  };
}

export function deserializeFederationState(raw: CompactFederationSave): FederationState {
  const [name, foundedDay, flags, defaultTax, unityIndex] = raw.ch;

  const members: MemberColony[] = (raw.m ?? []).map((t) => ({
    id: t[0],
    name: t[1],
    kind: COLONY_KINDS[t[2]] ?? 'daughter_colony',
    specialty: COLONY_SPECIALTIES[t[3]] ?? 'agriculture',
    status: MEMBER_STATUSES[t[4]] ?? 'active',
    population: t[5],
    loyalty: t[6],
    garrisonPower: t[7],
    taxTributeRate: t[8],
    distanceDays: t[9],
    techIds: [...t[12]],
    stockpile: decodeStockpileSparse(t[13]),
    lastContactDay: t[10],
    joinedDay: t[11],
  }));

  const convoys: TradeConvoy[] = (raw.cv ?? []).map((t) => {
    const cargo = decodeManifestSparse(t[3]);
    return {
      id: t[0],
      fromMemberId: t[1],
      toMemberId: t[2],
      cargo,
      escortPower: t[4],
      dispatchedDay: t[5],
      transitDays: t[6],
      arrivalDay: t[7],
      status: CONVOY_STATUSES[t[8]] ?? 'in_transit',
      cargoSilverValue: getManifestSilverValue(cargo),
    };
  });

  const receipts: ConvoyDeliveryReceipt[] = (raw.rc ?? []).map((t) => {
    const cargo = decodeManifestSparse(t[6]);
    return {
      receiptId: t[0],
      convoyId: t[1],
      fromMemberId: t[2],
      toMemberId: t[3],
      dispatchedDay: t[4],
      deliveredDay: t[5],
      cargo,
      totalUnits: getManifestUnits(cargo),
      cargoSilverValue: getManifestSilverValue(cargo),
    };
  });

  const raids: CoalitionRaid[] = (raw.rd ?? []).map((t) => {
    const contributions: CoalitionContribution[] = t[8].map((ct) => ({
      memberId: ct[0],
      committedPower: ct[1],
      casualties: ct[2],
      shareBps: ct[3],
    }));
    const distributedLoot: Record<string, ResourceManifest> = {};
    for (const [memberId, sparse] of t[11]) {
      distributedLoot[memberId] = decodeManifestSparse(sparse);
    }
    return {
      id: t[0],
      targetId: t[1],
      targetName: t[2],
      targetArchetype: RIVAL_ARCHETYPES[t[3]] ?? 'feudal_kingdom',
      targetDefensePower: t[4],
      launchedDay: t[5],
      returnDay: t[6],
      contributions,
      totalPower: contributions.reduce((acc, c) => acc + c.committedPower, 0),
      status: COALITION_RAID_STATUSES[t[7]] ?? 'marching',
      targetVaultLoot: decodeManifestSparse(t[9]),
      capturedLoot: decodeManifestSparse(t[10]),
      distributedLoot,
    };
  });

  const votes: CouncilVoteRecord[] = (raw.vt ?? []).map((t) => {
    const ballots: CouncilBallot[] = t[6].map((b) => ({
      memberId: b[0],
      weight: b[1],
      choice: COUNCIL_VOTE_CHOICES[b[2]] ?? 'abstain',
    }));
    let yeaWeight = 0;
    let nayWeight = 0;
    let abstainWeight = 0;
    for (const b of ballots) {
      if (b.choice === 'yea') yeaWeight += b.weight;
      else if (b.choice === 'nay') nayWeight += b.weight;
      else abstainWeight += b.weight;
    }
    return {
      id: t[0],
      day: t[1],
      kind: COUNCIL_PROPOSAL_KINDS[t[2]] ?? 'tax_reform',
      title: t[3],
      targetValue: t[4],
      targetId: t[5],
      ballots,
      yeaWeight,
      nayWeight,
      abstainWeight,
      passed: t[7] === 1,
    };
  });

  const crises: SecessionCrisis[] = (raw.sc ?? []).map((t) => ({
    id: t[0],
    memberId: t[1],
    triggeredDay: t[2],
    deadlineDay: t[3],
    triggerReason: SECESSION_TRIGGER_REASONS[t[4]] ?? 'combined_grievance',
    status: SECESSION_CRISIS_STATUSES[t[5]] ?? 'active',
    resolutionMethod: t[6] >= 0 ? (SECESSION_RESOLUTION_METHODS[t[6]] ?? null) : null,
    resolvedDay: t[7],
  }));

  const chronicle: FederationChronicleEntry[] = (raw.cr ?? []).map((t) => ({
    id: t[0],
    day: t[1],
    kind: CHRONICLE_KINDS[t[2]] ?? 'charter_founded',
    text: t[3],
  }));

  return {
    seed: raw.sd >>> 0,
    day: raw.d,
    nextSeq: raw.sq,
    charter: {
      name,
      foundedDay,
      sharedDefensePact: (flags & 1) !== 0,
      mutualTechExchange: (flags & 2) !== 0,
      defaultTaxTributeRate: defaultTax,
      unityIndex,
    },
    members,
    convoys,
    receipts,
    raids,
    votes,
    crises,
    chronicle,
  };
}

export function measureFederationSaveBytes(state: FederationState): number {
  const json = JSON.stringify(serializeFederationState(state));
  return new TextEncoder().encode(json).length;
}

// ── PLAIN-ENGLISH CHRONICLE & AI MIND DIGEST HELPERS ─────────────────────────

export function formatFederationChronicleDigest(
  state: FederationState,
  maxEntries = 6
): string[] {
  const limit = Math.max(1, Math.floor(maxEntries));
  return state.chronicle
    .slice(-limit)
    .map((entry) => `Day ${entry.day}: ${entry.text}`);
}

export function buildFederationAiMindDigest(state: FederationState): FederationAiMindDigest {
  const activeMembers = state.members.filter((m) => m.status === 'active');
  const crisisMembers = state.members.filter((m) => m.status === 'secession_crisis');
  const secededMembers = state.members.filter((m) => m.status === 'seceded');
  const inTransitConvoys = state.convoys.filter((c) => c.status === 'in_transit');
  const marchingRaids = state.raids.filter((r) => r.status === 'marching');

  const headline = `${state.charter.name} (Day ${state.day}): ${activeMembers.length} active colonies, Unity ${state.charter.unityIndex}/100`;
  const unitySummary =
    `Charter holds ${activeMembers.length} active members` +
    (crisisMembers.length > 0 ? `, ${crisisMembers.length} in secession crisis` : '') +
    (secededMembers.length > 0 ? `, ${secededMembers.length} seceded` : '') +
    `. Shared Defense ${state.charter.sharedDefensePact ? 'active' : 'inactive'} (${getSharedDefensePower(state)} combined power); ` +
    `Mutual Tech Exchange ${state.charter.mutualTechExchange ? 'active' : 'inactive'}.`;

  const urgentAlerts: string[] = [];
  for (const sc of state.crises) {
    if (sc.status !== 'active') continue;
    const m = getMemberById(state, sc.memberId);
    const daysLeft = Math.max(0, sc.deadlineDay - state.day);
    urgentAlerts.push(
      `Secession Crisis in ${m?.name ?? sc.memberId} (loyalty ${m?.loyalty ?? 0}, ${daysLeft}d until secession).`
    );
  }
  for (const m of activeMembers) {
    if (m.kind !== 'home_colony' && m.loyalty < 40) {
      urgentAlerts.push(
        `${m.name} loyalty is low (${m.loyalty}/100, tribute ${m.taxTributeRate}%); consider tax relief or a trade convoy.`
      );
    }
  }

  const activeLogistics: string[] = [];
  for (const c of inTransitConvoys) {
    const fromName = getMemberById(state, c.fromMemberId)?.name ?? c.fromMemberId;
    const toName = getMemberById(state, c.toMemberId)?.name ?? c.toMemberId;
    activeLogistics.push(
      `Convoy ${fromName} -> ${toName} (${formatManifestPlainEnglish(c.cargo)}, arrives Day ${c.arrivalDay}).`
    );
  }
  for (const r of marchingRaids) {
    activeLogistics.push(
      `Coalition assault on ${r.targetName} (${r.totalPower} power, returns Day ${r.returnDay}).`
    );
  }

  let diplomaticRecommendation: string;
  if (crisisMembers.length > 0) {
    diplomaticRecommendation = `Prioritize resolving the Secession Crisis in ${crisisMembers[0].name} via Tax Relief or a Diplomatic Envoy before the deadline.`;
  } else if (marchingRaids.length > 0) {
    diplomaticRecommendation = `Support the ongoing coalition campaign against ${marchingRaids[0].targetName} and keep member loyalties steady.`;
  } else if (inTransitConvoys.length === 0 && activeMembers.length > 1) {
    diplomaticRecommendation = `Dispatch an inter-colony trade convoy or hold a Federation Council session to keep member ties strong.`;
  } else {
    diplomaticRecommendation = `Federation unity is stable; maintain fair tribute rates and coordinate mutual tech sharing.`;
  }

  const promptContext = [
    headline,
    unitySummary,
    urgentAlerts.length > 0 ? `Alerts: ${urgentAlerts.join(' ')}` : 'Alerts: None.',
    activeLogistics.length > 0 ? `Logistics: ${activeLogistics.join(' ')}` : 'Logistics: All convoys and garrisons idle.',
    `Recommendation: ${diplomaticRecommendation}`,
  ].join('\n');

  return {
    headline,
    unitySummary,
    urgentAlerts,
    activeLogistics,
    diplomaticRecommendation,
    promptContext,
  };
}
