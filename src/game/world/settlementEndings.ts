import { availableForAssignment } from '../character/journey';
import { simulationId, simulationRandom } from '../simulation';
import { addPawnMemory } from '../social/social';
import {
  GameState,
  Pawn,
  ResourceType,
} from '../types';
import { getLocalColonyDay, getWorldDay } from './worldCalendar';

export type StayProsperDilemmaId = 'refugee_shelter' | 'winter_reserve' | 'neighbor_relief';

export type RefugeeShelterChoiceId = 'open_gates' | 'staged_camp' | 'fortify_inner';
export type WinterReserveChoiceId = 'full_granary' | 'shared_ration_pact' | 'lean_gambit';
export type NeighborReliefChoiceId = 'dispatch_convoy' | 'medical_beacon' | 'declined_relief';
export type StayProsperChoiceId =
  | RefugeeShelterChoiceId
  | WinterReserveChoiceId
  | NeighborReliefChoiceId;

export type BoardingChoiceId = 'wait_for_patient' | 'send_pickup_team' | 'hold_perimeter';

export type PowerSplitChoiceId =
  | 'prioritize_ship'
  | 'prioritize_clinic'
  | 'coordinate_old_city_aid';

export type EpilogueBranchId =
  | 'cold_ascent'
  | 'mercy_before_orbit'
  | 'shared_horizon';

export type CampaignEndingKind =
  | 'stay_and_prosper'
  | EpilogueBranchId
  | 'starship_escape';

export interface StayProsperPillarStatus {
  population: { met: boolean; current: number; required: number };
  shelter: { met: boolean; beds: number; required: number };
  foodReserve: { met: boolean; effectiveMeals: number; required: number };
  stability: { met: boolean; avgMood: number; required: number };
  civicBase: { met: boolean; structures: number; required: number };
}

export interface StayProsperReadiness {
  ready: boolean;
  score: number;
  unmetRequirements: string[];
  pillars: StayProsperPillarStatus;
}

export interface StayProsperChoiceOption {
  id: StayProsperChoiceId;
  label: string;
  description: string;
  costs: Partial<Record<ResourceType, number>>;
  charterTag: string;
}

export interface StayProsperDilemma {
  id: StayProsperDilemmaId;
  title: string;
  prompt: string;
  resolvedChoiceId?: StayProsperChoiceId;
  resolvedWorldDay?: number;
  outcomeSummary?: string;
  options: StayProsperChoiceOption[];
}

export interface StayProsperResolution {
  ok: boolean;
  reason?: string;
  dilemmaId: StayProsperDilemmaId;
  choiceId: StayProsperChoiceId;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  charterTag?: string;
  summary: string;
}

export interface FinalWaveBoardingDilemma {
  id: string;
  waveNumber: number;
  patientPawnId: string;
  patientName: string;
  title: string;
  prompt: string;
  createdWorldDay: number;
  resolvedChoiceId?: BoardingChoiceId;
  pickupPawnIds?: string[];
  outcomeSummary?: string;
  choices: Array<{
    id: BoardingChoiceId;
    label: string;
    costSummary: string;
  }>;
}

export interface BoardingChoiceResolution {
  ok: boolean;
  reason?: string;
  dilemmaId: string;
  choiceId: BoardingChoiceId;
  reactorProgressDelta: number;
  patientBoarded: boolean;
  patientLeftBehind: boolean;
  pickupPawnIds: string[];
  woundedPickupIds: string[];
  resourcesSpent: Partial<Record<ResourceType, number>>;
  summary: string;
}

export interface OldCityAidCandidate {
  echoId: string;
  echoName: string;
  leaderName: string;
  goodwill: number;
  steelRequired: number;
  silverRequired: number;
  eligible: boolean;
  ineligibleReason?: string;
}

export interface PowerSplitDilemma {
  id: string;
  title: string;
  prompt: string;
  patientPawnIds: string[];
  patientNames: string[];
  reactorProgress: number;
  oldCityAidAvailable: boolean;
  oldCityCandidate?: OldCityAidCandidate;
  oldCityRefusalReason?: string;
  createdWorldDay: number;
  resolvedChoiceId?: PowerSplitChoiceId;
  branch?: EpilogueBranchId;
  outcomeSummary?: string;
  choices: Array<{
    id: PowerSplitChoiceId;
    label: string;
    available: boolean;
    costSummary: string;
    resultingBranch: EpilogueBranchId;
  }>;
}

export interface PowerSplitResolution {
  ok: boolean;
  reason?: string;
  choiceId: PowerSplitChoiceId;
  branch?: EpilogueBranchId;
  reactorProgressDelta: number;
  patientsStabilizedIds: string[];
  patientsHarmedIds: string[];
  echoAidUsed?: {
    echoId: string;
    echoName: string;
    leaderName: string;
    steelDeducted: number;
    silverDeducted: number;
  };
  summary: string;
}

export interface CampaignEpilogue {
  endingKind: CampaignEndingKind;
  powerBranch?: EpilogueBranchId;
  title: string;
  subtitle: string;
  charterName?: string;
  worldDay: number;
  colonyDay: number;
  summary: string;
  paragraphs: string[];
  boardedNames: string[];
  leftBehindNames: string[];
  savedPatientNames: string[];
  oldCityAllyName?: string;
  oldCityLeaderName?: string;
  stayProsperDecisions: Partial<Record<StayProsperDilemmaId, StayProsperChoiceId>>;
  legacyTags: string[];
}

export interface SettlementEndingsState {
  version: 1;
  stayProsperActive: boolean;
  stayProsperStartedWorldDay?: number;
  stayProsperDilemmas: Record<StayProsperDilemmaId, StayProsperDilemma>;
  stayProsperCharterTags: string[];
  boardingDilemmas: FinalWaveBoardingDilemma[];
  boardedPawnIds: string[];
  leftBehindPawnIds: string[];
  savedPatientPawnIds: string[];
  powerSplitDilemma?: PowerSplitDilemma;
  powerBranch?: EpilogueBranchId;
  oldCityAlly?: {
    echoId: string;
    echoName: string;
    leaderName: string;
    steelDeducted: number;
    silverDeducted: number;
  };
  finalEpilogue?: CampaignEpilogue;
}

type GameStateWithEndings = GameState & {
  settlementEndings?: SettlementEndingsState;
};

function makeId(prefix: string): string {
  const scoped = simulationId(prefix);
  if (scoped) return scoped;
  return `${prefix}_${Math.floor(simulationRandom() * 1e9).toString(36)}`;
}

function createDefaultStayProsperDilemmas(): Record<StayProsperDilemmaId, StayProsperDilemma> {
  return {
    refugee_shelter: {
      id: 'refugee_shelter',
      title: 'Refugee Shelter Charter',
      prompt:
        'A column of frostbitten frontier refugees reaches your outer lamps asking for winter shelter and a permanent hearth.',
      options: [
        {
          id: 'open_gates',
          label: 'Open Inner Gates & Share Hearths',
          description:
            'Commit 45 Wood & 10 Meals to house the newcomers inside the perimeter (+20 Outlander Goodwill, Sanctuary Charter).',
          costs: { wood: 45, meal: 10 },
          charterTag: 'sanctuary_hearth',
        },
        {
          id: 'staged_camp',
          label: 'Build Outer Waystation',
          description:
            'Commit 25 Wood & 5 Meals for a supervised traveler camp (+10 Outlander Goodwill, Wayfarer Charter).',
          costs: { wood: 25, meal: 5 },
          charterTag: 'wayfarer_outpost',
        },
        {
          id: 'fortify_inner',
          label: 'Hold Strict Perimeter',
          description:
            'Keep all stores for current citizens (0 cost, -12 Outlander Goodwill, Bastion Charter).',
          costs: {},
          charterTag: 'iron_bastion',
        },
      ],
    },
    winter_reserve: {
      id: 'winter_reserve',
      title: 'Next-Season Food Reserve',
      prompt:
        'Before declaring a permanent home on Drift-7, the council must decide how to lock in the next season’s pantry.',
      options: [
        {
          id: 'full_granary',
          label: 'Seal Full Season Granary',
          description:
            'Commit 12 Meals into permanent cold-season reserves (+10 colony Mood, Granary Charter).',
          costs: { meal: 12 },
          charterTag: 'full_granary',
        },
        {
          id: 'shared_ration_pact',
          label: 'Sign Caravan Ration Pact',
          description:
            'Commit 6 Meals & 50 Silver to guarantee Starfarer winter supply runs (+12 Guild Goodwill).',
          costs: { meal: 6, silver: 50 },
          charterTag: 'caravan_breadbasket',
        },
        {
          id: 'lean_gambit',
          label: 'Lean Reserve Gambit',
          description:
            'Hold back 4 Meals only and gamble on early spring planting (-6 colony Mood, Lean Frontier).',
          costs: { meal: 4 },
          charterTag: 'lean_frontier',
        },
      ],
    },
    neighbor_relief: {
      id: 'neighbor_relief',
      title: 'Neighboring Settlement Relief',
      prompt:
        'A neighboring Drift-7 homestead lost its clinic roof during an autumn storm and requests emergency medicine and repair steel.',
      options: [
        {
          id: 'dispatch_convoy',
          label: 'Dispatch Full Relief Convoy',
          description:
            'Send 25 Steel, 6 Meals & 2 Medicine (+22 Outlander Goodwill, +12 Guild Goodwill, Regional Beacon).',
          costs: { steel: 25, meal: 6, medicine: 2 },
          charterTag: 'regional_beacon',
        },
        {
          id: 'medical_beacon',
          label: 'Send Field Medkits & Blueprints',
          description:
            'Send 1 Medicine & 25 Silver (+10 Outlander Goodwill, Good Neighbor).',
          costs: { medicine: 1, silver: 25 },
          charterTag: 'good_neighbor',
        },
        {
          id: 'declined_relief',
          label: 'Decline External Relief',
          description:
            'Keep all stockpiles home (0 cost, -14 Outlander Goodwill, Self-Reliant Enclave).',
          costs: {},
          charterTag: 'self_reliant_enclave',
        },
      ],
    },
  };
}

export function ensureSettlementEndings(state: GameState): SettlementEndingsState {
  const s = state as GameStateWithEndings;
  if (s.settlementEndings && s.settlementEndings.version === 1) {
    return s.settlementEndings;
  }
  const created: SettlementEndingsState = {
    version: 1,
    stayProsperActive: false,
    stayProsperDilemmas: createDefaultStayProsperDilemmas(),
    stayProsperCharterTags: [],
    boardingDilemmas: [],
    boardedPawnIds: [],
    leftBehindPawnIds: [],
    savedPatientPawnIds: [],
  };
  s.settlementEndings = created;
  return created;
}

function adjustGoodwill(state: GameState, factionId: string, delta: number): void {
  const f = state.factions?.find((x) => x.id === factionId);
  if (!f) return;
  f.goodwill = Math.max(-100, Math.min(100, Math.round(f.goodwill + delta)));
}

function livingColonists(state: GameState): Pawn[] {
  return state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
}

// ---------------------------------------------------------------------------
// 1. Independent "Stay & Prosper" Settlement Ending Path (RF-040)
// ---------------------------------------------------------------------------

export function evaluateStayAndProsperReadiness(state: GameState): StayProsperReadiness {
  const colonists = livingColonists(state);
  const popRequired = 3;
  const popMet = colonists.length >= popRequired;

  let beds = 0;
  let civicStructures = 0;
  for (const row of state.tiles) {
    for (const t of row) {
      const st = t.structure?.type;
      if (!st) continue;
      if (st === 'bed' || st === 'med_bed') beds += 1;
      if (
        st === 'stove' ||
        st === 'table' ||
        st === 'campfire' ||
        st === 'heater' ||
        st === 'cooler' ||
        st === 'turret' ||
        st === 'research_bench' ||
        st === 'solar_panel' ||
        st === 'med_bed'
      ) {
        civicStructures += 1;
      }
    }
  }

  const bedsRequired = Math.max(popRequired, colonists.length);
  const shelterMet = beds >= bedsRequired;

  const effectiveMeals =
    Math.max(0, Math.floor(state.resources.meal ?? 0)) +
    Math.floor(Math.max(0, state.resources.raw_food ?? 0) * 0.5);
  const foodRequired = Math.max(12, colonists.length * 4);
  const foodMet = effectiveMeals >= foodRequired;

  const avgMood =
    colonists.length > 0
      ? Math.round(colonists.reduce((sum, p) => sum + (p.mood ?? 50), 0) / colonists.length)
      : 0;
  const moodRequired = 55;
  const stabilityMet = colonists.length > 0 && avgMood >= moodRequired;

  const civicRequired = 3;
  const civicMet = civicStructures >= civicRequired;

  const unmetRequirements: string[] = [];
  if (!popMet) unmetRequirements.push(`Need at least ${popRequired} living colonists (have ${colonists.length}).`);
  if (!shelterMet) unmetRequirements.push(`Need beds for all residents (${beds}/${bedsRequired}).`);
  if (!foodMet) {
    unmetRequirements.push(
      `Need next-season food reserve of ${foodRequired} effective meals (have ${effectiveMeals}).`
    );
  }
  if (!stabilityMet) {
    unmetRequirements.push(`Need average colony mood >= ${moodRequired} (currently ${avgMood}).`);
  }
  if (!civicMet) {
    unmetRequirements.push(`Need at least ${civicRequired} civic/utility structures (have ${civicStructures}).`);
  }

  const pillars: StayProsperPillarStatus = {
    population: { met: popMet, current: colonists.length, required: popRequired },
    shelter: { met: shelterMet, beds, required: bedsRequired },
    foodReserve: { met: foodMet, effectiveMeals, required: foodRequired },
    stability: { met: stabilityMet, avgMood, required: moodRequired },
    civicBase: { met: civicMet, structures: civicStructures, required: civicRequired },
  };

  const metCount = [popMet, shelterMet, foodMet, stabilityMet, civicMet].filter(Boolean).length;
  return {
    ready: unmetRequirements.length === 0,
    score: Math.round((metCount / 5) * 100),
    unmetRequirements,
    pillars,
  };
}

export function startStayAndProsperPath(state: GameState): {
  ok: boolean;
  reason?: string;
  readiness: StayProsperReadiness;
  dilemmas: StayProsperDilemma[];
} {
  const readiness = evaluateStayAndProsperReadiness(state);
  const endings = ensureSettlementEndings(state);
  if (state.gameOver) {
    return {
      ok: false,
      reason: 'colony_fallen',
      readiness,
      dilemmas: Object.values(endings.stayProsperDilemmas),
    };
  }
  if (state.victory) {
    return {
      ok: false,
      reason: 'already_won',
      readiness,
      dilemmas: Object.values(endings.stayProsperDilemmas),
    };
  }

  endings.stayProsperActive = true;
  if (!endings.stayProsperStartedWorldDay) {
    endings.stayProsperStartedWorldDay = getWorldDay(state);
  }
  return {
    ok: true,
    readiness,
    dilemmas: Object.values(endings.stayProsperDilemmas),
  };
}

export function resolveStayAndProsperDilemma(
  state: GameState,
  dilemmaId: StayProsperDilemmaId,
  choiceId: StayProsperChoiceId
): StayProsperResolution {
  const endings = ensureSettlementEndings(state);
  const dilemma = endings.stayProsperDilemmas[dilemmaId];
  if (!dilemma) {
    return {
      ok: false,
      reason: 'unknown_dilemma',
      dilemmaId,
      choiceId,
      resourcesSpent: {},
      summary: `Unknown Stay & Prosper dilemma "${dilemmaId}".`,
    };
  }
  if (dilemma.resolvedChoiceId) {
    return {
      ok: false,
      reason: 'already_resolved',
      dilemmaId,
      choiceId,
      resourcesSpent: {},
      summary: `${dilemma.title} was already resolved (${dilemma.resolvedChoiceId}).`,
    };
  }

  const option = dilemma.options.find((o) => o.id === choiceId);
  if (!option) {
    return {
      ok: false,
      reason: 'invalid_choice',
      dilemmaId,
      choiceId,
      resourcesSpent: {},
      summary: `Choice "${choiceId}" is not valid for ${dilemma.title}.`,
    };
  }

  // Strictly check resource affordability before committing
  for (const [resKey, cost] of Object.entries(option.costs) as Array<[ResourceType, number]>) {
    if ((state.resources[resKey] ?? 0) < cost) {
      return {
        ok: false,
        reason: 'insufficient_resources',
        dilemmaId,
        choiceId,
        resourcesSpent: {},
        summary: `Cannot choose "${option.label}": need ${cost} ${resKey} (have ${state.resources[resKey] ?? 0}).`,
      };
    }
  }

  const resourcesSpent: Partial<Record<ResourceType, number>> = {};
  for (const [resKey, cost] of Object.entries(option.costs) as Array<[ResourceType, number]>) {
    if (cost > 0) {
      state.resources[resKey] -= cost;
      resourcesSpent[resKey] = cost;
    }
  }

  const colonists = livingColonists(state);
  const worldDay = getWorldDay(state);
  let summary = '';

  if (dilemmaId === 'refugee_shelter') {
    if (choiceId === 'open_gates') {
      adjustGoodwill(state, 'outlander_union', 20);
      for (const p of colonists) {
        p.thoughts.push({
          id: 'stay_sanctuary_pride',
          label: 'Opened gates to frontier refugees',
          moodDelta: 8,
          expiresAt: state.gameTime + 600,
        });
      }
      summary = 'Opened inner gates to frontier refugees (+20 Outlander Goodwill, Sanctuary Hearth charter).';
    } else if (choiceId === 'staged_camp') {
      adjustGoodwill(state, 'outlander_union', 10);
      summary = 'Established a supervised outer waystation for refugees (+10 Outlander Goodwill).';
    } else {
      adjustGoodwill(state, 'outlander_union', -12);
      summary = 'Held a strict closed perimeter (-12 Outlander Goodwill, Iron Bastion charter).';
    }
  } else if (dilemmaId === 'winter_reserve') {
    if (choiceId === 'full_granary') {
      for (const p of colonists) {
        p.thoughts.push({
          id: 'stay_full_granary',
          label: 'Next-season granary sealed and secure',
          moodDelta: 10,
          expiresAt: state.gameTime + 600,
        });
      }
      summary = 'Sealed a full next-season granary reserve (+10 colony Mood).';
    } else if (choiceId === 'shared_ration_pact') {
      adjustGoodwill(state, 'starfarer_guild', 12);
      summary = 'Signed Starfarer winter ration corridor pact (+12 Starfarer Guild Goodwill).';
    } else {
      for (const p of colonists) {
        p.thoughts.push({
          id: 'stay_lean_gambit',
          label: 'Worried about thin winter reserves',
          moodDelta: -6,
          expiresAt: state.gameTime + 480,
        });
      }
      summary = 'Committed to a lean reserve gambit (-6 colony Mood, conserved stocks).';
    }
  } else {
    // neighbor_relief
    if (choiceId === 'dispatch_convoy') {
      adjustGoodwill(state, 'outlander_union', 22);
      adjustGoodwill(state, 'starfarer_guild', 12);
      summary = 'Dispatched a full relief convoy to the storm-struck neighbor (+22 Outlander, +12 Guild Goodwill).';
    } else if (choiceId === 'medical_beacon') {
      adjustGoodwill(state, 'outlander_union', 10);
      summary = 'Dispatched field medkits and clinic plans to the neighbor (+10 Outlander Goodwill).';
    } else {
      adjustGoodwill(state, 'outlander_union', -14);
      summary = 'Declined neighbor relief to safeguard local stockpiles (-14 Outlander Goodwill).';
    }
  }

  endings.stayProsperActive = true;
  dilemma.resolvedChoiceId = choiceId;
  dilemma.resolvedWorldDay = worldDay;
  dilemma.outcomeSummary = summary;
  if (!endings.stayProsperCharterTags.includes(option.charterTag)) {
    endings.stayProsperCharterTags.push(option.charterTag);
  }

  return {
    ok: true,
    dilemmaId,
    choiceId,
    resourcesSpent,
    charterTag: option.charterTag,
    summary,
  };
}

/**
 * Completes the independent "Stay & Prosper" settlement ending path without
 * requiring a starship reactor (RF-040). Idempotent once completed.
 */
export function completeStayAndProsperEnding(state: GameState): {
  ok: boolean;
  reason?: string;
  epilogue?: CampaignEpilogue;
} {
  const endings = ensureSettlementEndings(state);
  if (endings.finalEpilogue && endings.finalEpilogue.endingKind === 'stay_and_prosper') {
    return { ok: false, reason: 'already_completed', epilogue: endings.finalEpilogue };
  }
  if (state.gameOver) {
    return { ok: false, reason: 'colony_fallen' };
  }
  if (state.victory) {
    return { ok: false, reason: 'already_won', epilogue: endings.finalEpilogue };
  }

  const readiness = evaluateStayAndProsperReadiness(state);
  if (!readiness.ready) {
    return {
      ok: false,
      reason: `unmet_readiness: ${readiness.unmetRequirements.join(' ')}`,
    };
  }

  const resolvedCount = Object.values(endings.stayProsperDilemmas).filter((d) =>
    Boolean(d.resolvedChoiceId)
  ).length;
  if (resolvedCount === 0) {
    return {
      ok: false,
      reason: 'no_charter_dilemma_resolved',
    };
  }

  endings.stayProsperActive = true;
  state.victory = true;
  state.speed = 0;
  state.pauseReason = 'victory';
  state.pauseDetail = `${state.colonyName} ratified its Stay & Prosper Charter on Drift-7.`;

  const epilogue = buildCampaignEpilogue(state, 'stay_and_prosper');
  endings.finalEpilogue = epilogue;
  return { ok: true, epilogue };
}

// ---------------------------------------------------------------------------
// 2. Costly Final-Wave Boarding & Evacuation Choices (RF-042)
// ---------------------------------------------------------------------------

export function createFinalWaveBoardingDilemma(
  state: GameState,
  options?: { patientPawnId?: string; waveNumber?: number }
): FinalWaveBoardingDilemma | null {
  const colonists = livingColonists(state).filter((p) => !p.awayOnExpeditionId);
  if (colonists.length === 0) return null;

  let patient = options?.patientPawnId
    ? colonists.find((p) => p.id === options.patientPawnId)
    : undefined;
  if (!patient) {
    patient =
      colonists.find((p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.7) ?? colonists[0];
  }
  if (!patient) return null;

  const waveNumber = options?.waveNumber ?? Math.max(1, state.shipLaunch?.wavesSpawned ?? 1);
  const endings = ensureSettlementEndings(state);
  const dilemma: FinalWaveBoardingDilemma = {
    id: makeId('board'),
    waveNumber,
    patientPawnId: patient.id,
    patientName: patient.name,
    title: `Final Wave ${waveNumber}: Stranded Patient (${patient.name})`,
    prompt: `${patient.name} is pinned outside the boarding hatch as hostile waves surge toward the reactor pad. How do you handle evacuation?`,
    createdWorldDay: getWorldDay(state),
    choices: [
      {
        id: 'wait_for_patient',
        label: `Hold Hatch & Wait for ${patient.name}`,
        costSummary: 'Delays reactor launch (-12% progress), spends 1 Medicine if stocked; stabilizes and boards patient.',
      },
      {
        id: 'send_pickup_team',
        label: `Send Pickup Team for ${patient.name}`,
        costSummary: 'Commits 1-2 healthy volunteers (-10 HP risk each, -4% reactor progress, 10 Steel ammo); fast extraction.',
      },
      {
        id: 'hold_perimeter',
        label: 'Hold Perimeter & Seal Hatch',
        costSummary: 'Protects reactor (+4% progress, zero defender injuries), but leaves patient stranded (-12 crew Mood).',
      },
    ],
  };

  endings.boardingDilemmas.push(dilemma);
  return dilemma;
}

export function resolveFinalWaveBoardingChoice(
  state: GameState,
  dilemmaId: string,
  choiceId: BoardingChoiceId,
  options?: { pickupPawnIds?: string[]; rng?: () => number }
): BoardingChoiceResolution {
  const endings = ensureSettlementEndings(state);
  const dilemma = endings.boardingDilemmas.find((d) => d.id === dilemmaId);
  const fail = (reason: string, summary: string): BoardingChoiceResolution => ({
    ok: false,
    reason,
    dilemmaId,
    choiceId,
    reactorProgressDelta: 0,
    patientBoarded: false,
    patientLeftBehind: false,
    pickupPawnIds: [],
    woundedPickupIds: [],
    resourcesSpent: {},
    summary,
  });

  if (!dilemma) return fail('unknown_dilemma', 'Boarding dilemma not found.');
  if (dilemma.resolvedChoiceId) {
    return fail('already_resolved', `Boarding dilemma already resolved (${dilemma.resolvedChoiceId}).`);
  }

  const patient = state.pawns.find((p) => p.id === dilemma.patientPawnId && !p.dead);
  if (!patient) return fail('patient_missing', 'Target patient is no longer alive.');

  const resourcesSpent: Partial<Record<ResourceType, number>> = {};
  const woundedPickupIds: string[] = [];
  let pickupPawnIds: string[] = [];
  let reactorProgressDelta = 0;
  let patientBoarded = false;
  let patientLeftBehind = false;
  let summary = '';

  if (choiceId === 'wait_for_patient') {
    const before = state.shipLaunch.progress;
    state.shipLaunch.progress = Math.max(0, Number((before - 12).toFixed(2)));
    reactorProgressDelta = Number((state.shipLaunch.progress - before).toFixed(2));

    if ((state.resources.medicine ?? 0) >= 1) {
      state.resources.medicine -= 1;
      resourcesSpent.medicine = 1;
    }

    patient.downed = false;
    patient.bleeding = 0;
    patient.hp = Math.max(Math.min(patient.maxHp, 35), patient.hp);
    patientBoarded = true;
    if (!endings.boardedPawnIds.includes(patient.id)) endings.boardedPawnIds.push(patient.id);
    if (!endings.savedPatientPawnIds.includes(patient.id)) {
      endings.savedPatientPawnIds.push(patient.id);
    }

    for (const p of livingColonists(state)) {
      p.thoughts.push({
        id: 'boarding_waited_patient',
        label: `Held the hatch to bring ${patient.name} aboard`,
        moodDelta: 8,
        expiresAt: state.gameTime + 480,
      });
    }
    summary = `Held the boarding hatch for ${patient.name} (${reactorProgressDelta}% reactor progress; patient stabilized and boarded).`;
  } else if (choiceId === 'send_pickup_team') {
    const requestedIds = options?.pickupPawnIds ?? [];
    const eligibleVolunteers = livingColonists(state).filter(
      (p) =>
        p.id !== patient.id &&
        !p.downed &&
        !p.awayOnExpeditionId &&
        availableForAssignment(state, p)
    );
    const chosenVolunteers =
      requestedIds.length > 0
        ? eligibleVolunteers.filter((p) => requestedIds.includes(p.id)).slice(0, 2)
        : eligibleVolunteers.slice(0, Math.min(2, eligibleVolunteers.length));

    if (chosenVolunteers.length === 0) {
      return fail(
        'no_pickup_volunteers',
        'No healthy, present colonists are available to form a pickup team.'
      );
    }

    pickupPawnIds = chosenVolunteers.map((p) => p.id);
    const before = state.shipLaunch.progress;
    state.shipLaunch.progress = Math.max(0, Number((before - 4).toFixed(2)));
    reactorProgressDelta = Number((state.shipLaunch.progress - before).toFixed(2));

    if ((state.resources.steel ?? 0) >= 10) {
      state.resources.steel -= 10;
      resourcesSpent.steel = 10;
    }

    for (const v of chosenVolunteers) {
      const dmg = Math.min(Math.max(0, v.hp - 20), 10);
      if (dmg > 0) {
        v.hp -= dmg;
        woundedPickupIds.push(v.id);
      }
      addPawnMemory(state, v, {
        kind: 'saved_life',
        otherId: patient.id,
        otherName: patient.name,
        moodDelta: 10,
        opinionDelta: 20,
        summary: `Sprinted through final-wave fire to haul ${patient.name} to the ship hatch.`,
      });
    }

    patient.downed = false;
    patient.bleeding = 0;
    patient.hp = Math.max(Math.min(patient.maxHp, 30), patient.hp);
    patientBoarded = true;
    if (!endings.boardedPawnIds.includes(patient.id)) endings.boardedPawnIds.push(patient.id);
    if (!endings.savedPatientPawnIds.includes(patient.id)) {
      endings.savedPatientPawnIds.push(patient.id);
    }

    summary = `Pickup team (${chosenVolunteers.map((v) => v.name).join(', ')}) extracted ${patient.name} under fire (${reactorProgressDelta}% reactor progress, pickup squad took scrapes).`;
  } else {
    // hold_perimeter
    const before = state.shipLaunch.progress;
    state.shipLaunch.progress = Math.min(99, Number((before + 4).toFixed(2)));
    reactorProgressDelta = Number((state.shipLaunch.progress - before).toFixed(2));

    patientLeftBehind = true;
    if (!endings.leftBehindPawnIds.includes(patient.id)) {
      endings.leftBehindPawnIds.push(patient.id);
    }
    endings.boardedPawnIds = endings.boardedPawnIds.filter((id) => id !== patient.id);

    for (const p of livingColonists(state)) {
      if (p.id === patient.id) continue;
      p.thoughts.push({
        id: 'boarding_left_behind',
        label: `Forced to leave ${patient.name} outside the launch perimeter`,
        moodDelta: -12,
        expiresAt: state.gameTime + 600,
      });
      addPawnMemory(state, p, {
        kind: 'grief',
        otherId: patient.id,
        otherName: patient.name,
        moodDelta: -10,
        opinionDelta: 0,
        summary: `Held the reactor perimeter and left ${patient.name} behind during final boarding.`,
      });
    }
    summary = `Held the perimeter (+${reactorProgressDelta}% reactor progress), leaving ${patient.name} stranded outside the hatch (-12 crew Mood).`;
  }

  dilemma.resolvedChoiceId = choiceId;
  dilemma.pickupPawnIds = pickupPawnIds;
  dilemma.outcomeSummary = summary;

  return {
    ok: true,
    dilemmaId,
    choiceId,
    reactorProgressDelta,
    patientBoarded,
    patientLeftBehind,
    pickupPawnIds,
    woundedPickupIds,
    resourcesSpent,
    summary,
  };
}

// ---------------------------------------------------------------------------
// 3. Split Clinic vs Ship Power Dilemma + Conditional Old-City Aid -> 3-Branch Epilogue (RF-043)
// ---------------------------------------------------------------------------

const OLD_CITY_POWER_AID_STEEL = 25;
const OLD_CITY_POWER_AID_SILVER = 45;
const OLD_CITY_POWER_AID_MIN_GOODWILL = 45;

export function evaluateOldCityPowerAid(
  state: GameState,
  preferredEchoId?: string
): { available: boolean; candidate?: OldCityAidCandidate; refusalReason?: string } {
  const echos = state.echoColonies ?? [];
  if (echos.length === 0) {
    return {
      available: false,
      refusalReason: 'No former Echo Colony exists on Drift-7 to relay emergency power.',
    };
  }

  const ordered = preferredEchoId
    ? [...echos.filter((e) => e.id === preferredEchoId), ...echos.filter((e) => e.id !== preferredEchoId)]
    : echos;

  let lastReason = 'No Echo Colony meets readiness criteria.';

  for (const ec of ordered) {
    const leaderName = ec.leaderName ?? 'Settlement Council';
    if (ec.status === 'abandoned' || ec.population <= 0) {
      lastReason = `${ec.name} is an abandoned ghost outpost — no crew remains to run power relays.`;
      continue;
    }
    if (ec.status === 'struggling') {
      lastReason = `${ec.name} is struggling to survive and cannot spare emergency power cells.`;
      continue;
    }
    if (ec.goodwill < OLD_CITY_POWER_AID_MIN_GOODWILL) {
      lastReason = `${ec.name} (Goodwill ${ec.goodwill}) lacks sufficient trust (need ${OLD_CITY_POWER_AID_MIN_GOODWILL}+) for emergency relay aid.`;
      continue;
    }
    const steel = Math.max(0, Math.round(ec.stockpile?.steel ?? 0));
    const silver = Math.max(0, Math.round(ec.stockpile?.silver ?? 0));
    const hasSteelReserve = steel >= OLD_CITY_POWER_AID_STEEL + Math.max(10, ec.population * 2);
    const hasSilverReserve = silver >= OLD_CITY_POWER_AID_SILVER + Math.max(15, ec.population * 3);
    if (!hasSteelReserve && !hasSilverReserve) {
      lastReason = `${ec.name}'s storeroom (${steel} Steel, ${silver} Silver) lacks surplus reserves to mount an emergency power convoy.`;
      continue;
    }

    return {
      available: true,
      candidate: {
        echoId: ec.id,
        echoName: ec.name,
        leaderName,
        goodwill: ec.goodwill,
        steelRequired: hasSteelReserve ? OLD_CITY_POWER_AID_STEEL : 0,
        silverRequired: hasSteelReserve ? Math.min(20, Math.max(0, silver - 15)) : OLD_CITY_POWER_AID_SILVER,
        eligible: true,
      },
    };
  }

  return {
    available: false,
    refusalReason: lastReason,
  };
}

export function createPowerSplitDilemma(
  state: GameState,
  preferredEchoId?: string
): PowerSplitDilemma {
  const endings = ensureSettlementEndings(state);
  const colonists = livingColonists(state);
  const patients = colonists.filter(
    (p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp || Boolean(p.illness)
  );
  const effectivePatients = patients.length > 0 ? patients : colonists.slice(0, 1);
  const oldCityCheck = evaluateOldCityPowerAid(state, preferredEchoId);

  const dilemma: PowerSplitDilemma = {
    id: makeId('power_split'),
    title: 'Grid Overload: Clinic Life Support vs Starship Reactor',
    prompt:
      'A final-stage power surge cannot feed both the Starship Reactor coils and the Infirmary life-support beds simultaneously. Choose where the grid holds:',
    patientPawnIds: effectivePatients.map((p) => p.id),
    patientNames: effectivePatients.map((p) => p.name),
    reactorProgress: state.shipLaunch?.progress ?? 0,
    oldCityAidAvailable: oldCityCheck.available,
    oldCityCandidate: oldCityCheck.candidate,
    oldCityRefusalReason: oldCityCheck.refusalReason,
    createdWorldDay: getWorldDay(state),
    choices: [
      {
        id: 'prioritize_ship',
        label: 'Divert Full Grid to Ship Reactor',
        available: true,
        costSummary: '+14% Reactor Progress, but Clinic browns out (patients worsen & crew suffers guilt) -> Cold Ascent epilogue.',
        resultingBranch: 'cold_ascent',
      },
      {
        id: 'prioritize_clinic',
        label: 'Protect Infirmary Life Support',
        available: true,
        costSummary: 'Stabilizes & heals clinic patients (+12 solidarity Mood), but Reactor drops -15% progress -> Mercy Before Orbit epilogue.',
        resultingBranch: 'mercy_before_orbit',
      },
      {
        id: 'coordinate_old_city_aid',
        label: oldCityCheck.candidate
          ? `Call Emergency Power Relay from ${oldCityCheck.candidate.echoName}`
          : 'Call Old-City Emergency Power Relay (Unavailable)',
        available: oldCityCheck.available,
        costSummary: oldCityCheck.candidate
          ? `Draws real surplus (${oldCityCheck.candidate.steelRequired} Steel, ${oldCityCheck.candidate.silverRequired} Silver) from ${oldCityCheck.candidate.echoName} to save BOTH Clinic & Reactor (+8% progress) -> Shared Horizon epilogue.`
          : oldCityCheck.refusalReason ?? 'No thriving allied Echo Colony available.',
        resultingBranch: 'shared_horizon',
      },
    ],
  };

  endings.powerSplitDilemma = dilemma;
  return dilemma;
}

export function resolvePowerSplitChoice(
  state: GameState,
  choiceId: PowerSplitChoiceId,
  preferredEchoId?: string
): PowerSplitResolution {
  const endings = ensureSettlementEndings(state);
  const dilemma = endings.powerSplitDilemma ?? createPowerSplitDilemma(state, preferredEchoId);

  const fail = (reason: string, summary: string): PowerSplitResolution => ({
    ok: false,
    reason,
    choiceId,
    reactorProgressDelta: 0,
    patientsStabilizedIds: [],
    patientsHarmedIds: [],
    summary,
  });

  if (dilemma.resolvedChoiceId) {
    return fail(
      'already_resolved',
      `Power split dilemma already resolved (${dilemma.resolvedChoiceId}).`
    );
  }

  const patients = dilemma.patientPawnIds
    .map((id) => state.pawns.find((p) => p.id === id && !p.dead))
    .filter((p): p is Pawn => Boolean(p));

  const patientsStabilizedIds: string[] = [];
  const patientsHarmedIds: string[] = [];
  let reactorProgressDelta = 0;
  let branch: EpilogueBranchId;
  let echoAidUsed: PowerSplitResolution['echoAidUsed'];
  let summary = '';

  if (choiceId === 'prioritize_ship') {
    branch = 'cold_ascent';
    const before = state.shipLaunch.progress;
    state.shipLaunch.progress = Math.min(100, Number((before + 14).toFixed(2)));
    reactorProgressDelta = Number((state.shipLaunch.progress - before).toFixed(2));

    for (const p of patients) {
      p.hp = Math.max(12, p.hp - 18);
      p.bleeding = Math.max(p.bleeding, 0.25);
      patientsHarmedIds.push(p.id);
    }
    for (const c of livingColonists(state)) {
      c.thoughts.push({
        id: 'power_split_cold_ascent',
        label: 'Cut clinic power to push the starship launch',
        moodDelta: -10,
        expiresAt: state.gameTime + 600,
      });
    }
    summary = `Diverted grid to Ship Reactor (+${reactorProgressDelta}% progress). Clinic life support browned out — ${patients.length} patient(s) deteriorated.`;
  } else if (choiceId === 'prioritize_clinic') {
    branch = 'mercy_before_orbit';
    const before = state.shipLaunch.progress;
    state.shipLaunch.progress = Math.max(0, Number((before - 15).toFixed(2)));
    reactorProgressDelta = Number((state.shipLaunch.progress - before).toFixed(2));

    for (const p of patients) {
      p.downed = false;
      p.bleeding = 0;
      p.hp = Math.min(p.maxHp, p.hp + 20);
      patientsStabilizedIds.push(p.id);
      if (!endings.savedPatientPawnIds.includes(p.id)) endings.savedPatientPawnIds.push(p.id);
    }
    for (const c of livingColonists(state)) {
      c.thoughts.push({
        id: 'power_split_mercy',
        label: 'Chose clinic lives over reactor speed',
        moodDelta: 12,
        expiresAt: state.gameTime + 600,
      });
    }
    summary = `Held clinic life support steady — stabilized ${patientsStabilizedIds.length} patient(s) (+20 HP, +12 crew Mood) while reactor dropped ${reactorProgressDelta}%.`;
  } else {
    // coordinate_old_city_aid — strictly conditional on real Echo Colony surplus!
    const oldCityCheck = evaluateOldCityPowerAid(state, preferredEchoId);
    if (!oldCityCheck.available || !oldCityCheck.candidate) {
      return fail(
        'no_qualifying_echo_aid',
        oldCityCheck.refusalReason ?? 'No thriving allied Echo Colony is available to relay emergency power.'
      );
    }

    const cand = oldCityCheck.candidate;
    const echo = state.echoColonies?.find((e) => e.id === cand.echoId);
    if (!echo || !echo.stockpile) {
      return fail('echo_stockpile_missing', 'Selected Echo Colony has no verifiable stockpile.');
    }

    echo.stockpile.steel = Math.max(0, echo.stockpile.steel - cand.steelRequired);
    echo.stockpile.silver = Math.max(0, echo.stockpile.silver - cand.silverRequired);
    const worldDay = getWorldDay(state);
    if (!echo.chronicle) echo.chronicle = [];
    echo.chronicle.push(
      `World Day ${worldDay}: ${cand.leaderName} dispatched emergency power relay cells (-${cand.steelRequired} Steel, -${cand.silverRequired} Silver) to save ${state.colonyName}'s clinic and starship.`
    );

    branch = 'shared_horizon';
    const before = state.shipLaunch.progress;
    state.shipLaunch.progress = Math.min(100, Number((before + 8).toFixed(2)));
    reactorProgressDelta = Number((state.shipLaunch.progress - before).toFixed(2));

    for (const p of patients) {
      p.downed = false;
      p.bleeding = 0;
      p.hp = Math.min(p.maxHp, p.hp + 15);
      patientsStabilizedIds.push(p.id);
      if (!endings.savedPatientPawnIds.includes(p.id)) endings.savedPatientPawnIds.push(p.id);
    }
    for (const c of livingColonists(state)) {
      c.thoughts.push({
        id: 'power_split_shared_horizon',
        label: `Saved by emergency power relay from ${echo.name}`,
        moodDelta: 15,
        expiresAt: state.gameTime + 720,
      });
    }

    echoAidUsed = {
      echoId: echo.id,
      echoName: echo.name,
      leaderName: cand.leaderName,
      steelDeducted: cand.steelRequired,
      silverDeducted: cand.silverRequired,
    };
    endings.oldCityAlly = echoAidUsed;
    summary = `${cand.leaderName} of ${echo.name} bridged the grid with real surplus cells (-${cand.steelRequired} Steel, -${cand.silverRequired} Silver): clinic patients stabilized AND reactor surged +${reactorProgressDelta}%!`;
  }

  dilemma.resolvedChoiceId = choiceId;
  dilemma.branch = branch;
  dilemma.outcomeSummary = summary;
  endings.powerBranch = branch;

  return {
    ok: true,
    choiceId,
    branch,
    reactorProgressDelta,
    patientsStabilizedIds,
    patientsHarmedIds,
    echoAidUsed,
    summary,
  };
}

/**
 * Generates the final campaign epilogue covering Stay & Prosper (RF-040),
 * Final-Wave Boarding sacrifices (RF-042), and the 3-Branch Clinic vs Ship
 * Power Climax (RF-043: `cold_ascent`, `mercy_before_orbit`, `shared_horizon`).
 */
export function buildCampaignEpilogue(
  state: GameState,
  overrideKind?: CampaignEndingKind
): CampaignEpilogue {
  const endings = ensureSettlementEndings(state);
  const worldDay = getWorldDay(state);
  const colonyDay = getLocalColonyDay(state);
  const living = livingColonists(state);

  const nameById = (id: string) => state.pawns.find((p) => p.id === id)?.name ?? id;
  const leftBehindNames = endings.leftBehindPawnIds.map(nameById);
  const savedPatientNames = endings.savedPatientPawnIds.map(nameById);
  const boardedNames =
    endings.boardedPawnIds.length > 0
      ? endings.boardedPawnIds.map(nameById)
      : living.filter((p) => !endings.leftBehindPawnIds.includes(p.id)).map((p) => p.name);

  const stayProsperDecisions: Partial<Record<StayProsperDilemmaId, StayProsperChoiceId>> = {};
  for (const d of Object.values(endings.stayProsperDilemmas)) {
    if (d.resolvedChoiceId) stayProsperDecisions[d.id] = d.resolvedChoiceId;
  }

  const resolvedKind: CampaignEndingKind =
    overrideKind ??
    endings.powerBranch ??
    (endings.stayProsperActive && Object.keys(stayProsperDecisions).length > 0
      ? 'stay_and_prosper'
      : 'starship_escape');

  const legacyTags = [...endings.stayProsperCharterTags];
  if (leftBehindNames.length > 0) legacyTags.push('left_one_behind');
  if (savedPatientNames.length > 0) legacyTags.push('no_one_left_behind');
  if (endings.oldCityAlly) legacyTags.push('echo_alliance_saved');

  if (resolvedKind === 'stay_and_prosper') {
    const charterName = endings.stayProsperCharterTags.includes('sanctuary_hearth')
      ? `Sanctuary Charter of ${state.colonyName}`
      : endings.stayProsperCharterTags.includes('regional_beacon')
        ? `Beacon League of ${state.colonyName}`
        : `Permanent Charter of ${state.colonyName}`;

    const paragraphs = [
      `On World Day ${worldDay} (Colony Day ${colonyDay}), the ${living.length} citizens of ${state.colonyName} chose roots over orbit and ratified the ${charterName}.`,
      ...Object.values(endings.stayProsperDilemmas)
        .filter((d) => d.outcomeSummary)
        .map((d) => d.outcomeSummary!),
      `No starship lifted from the pad—instead, Drift-7 gained a lasting home built to outlive the winter.`,
    ];

    return {
      endingKind: 'stay_and_prosper',
      title: 'Stay & Prosper: A Permanent Home on Drift-7',
      subtitle: charterName,
      charterName,
      worldDay,
      colonyDay,
      summary: `${state.colonyName} chose to stay on Drift-7 with ${living.length} citizens on World Day ${worldDay}.`,
      paragraphs,
      boardedNames: [],
      leftBehindNames: [],
      savedPatientNames,
      stayProsperDecisions,
      legacyTags,
    };
  }

  if (resolvedKind === 'cold_ascent') {
    const paragraphs = [
      `On World Day ${worldDay}, ${state.colonyName}'s starship punched through Drift-7's cloud ceiling after engineers cut infirmary power to feed the reactor coils.`,
      `The launch succeeded in time, but the silence on the medical deck—and every hard perimeter call—stayed etched into the survivors' logs.`,
      leftBehindNames.length > 0
        ? `Left on the pad: ${leftBehindNames.join(', ')}.`
        : `Boarded crew: ${boardedNames.join(', ')}.`,
    ];
    return {
      endingKind: 'cold_ascent',
      powerBranch: 'cold_ascent',
      title: 'Cold Ascent: Orbit at Heavy Cost',
      subtitle: 'Ship Reactor Prioritized Over Clinic Power',
      worldDay,
      colonyDay,
      summary: `Launched from ${state.colonyName} on World Day ${worldDay} after diverting infirmary power to the reactor.`,
      paragraphs,
      boardedNames,
      leftBehindNames,
      savedPatientNames,
      stayProsperDecisions,
      legacyTags: [...legacyTags, 'cold_ascent'],
    };
  }

  if (resolvedKind === 'mercy_before_orbit') {
    const paragraphs = [
      `On World Day ${worldDay}, ${state.colonyName} refused to trade infirmary lives for reactor speed, holding clinic power steady even as the launch coils browned out.`,
      savedPatientNames.length > 0
        ? `Stabilized and carried forward: ${savedPatientNames.join(', ')}.`
        : `Every patient on the ward survived the climax.`,
      `Whether they lift off on the next clear window or rebuild beside the pad, the colony left Drift-7—or stayed upon it—with its conscience unbroken.`,
    ];
    return {
      endingKind: 'mercy_before_orbit',
      powerBranch: 'mercy_before_orbit',
      title: 'Mercy Before Orbit: Lives Over Steel',
      subtitle: 'Clinic Life Support Protected Through the Surge',
      worldDay,
      colonyDay,
      summary: `Protected clinic patients on World Day ${worldDay}, accepting reactor delay so no wounded colonist was sacrificed.`,
      paragraphs,
      boardedNames,
      leftBehindNames,
      savedPatientNames,
      stayProsperDecisions,
      legacyTags: [...legacyTags, 'mercy_before_orbit'],
    };
  }

  if (resolvedKind === 'shared_horizon') {
    const allyName = endings.oldCityAlly?.echoName ?? 'your legacy settlement';
    const allyLeader = endings.oldCityAlly?.leaderName ?? 'the Echo council';
    const paragraphs = [
      `On World Day ${worldDay}, when ${state.colonyName}'s grid buckled between infirmary beds and reactor coils, ${allyLeader} of ${allyName} answered the distress channel with real surplus power cells.`,
      `Both the clinic and the starship held steady—proving that the frontier remembers who kept faith across generations.`,
      savedPatientNames.length > 0
        ? `Patients stabilized and carried into the shared horizon: ${savedPatientNames.join(', ')}.`
        : `Boarded together: ${boardedNames.join(', ')}.`,
    ];
    return {
      endingKind: 'shared_horizon',
      powerBranch: 'shared_horizon',
      title: 'Shared Horizon: Carried by Legacy',
      subtitle: `Clinic & Reactor Saved by ${allyName}`,
      worldDay,
      colonyDay,
      summary: `${allyLeader} of ${allyName} supplied emergency power on World Day ${worldDay}, saving both clinic and starship.`,
      paragraphs,
      boardedNames,
      leftBehindNames,
      savedPatientNames,
      oldCityAllyName: allyName,
      oldCityLeaderName: allyLeader,
      stayProsperDecisions,
      legacyTags: [...legacyTags, 'shared_horizon'],
    };
  }

  return {
    endingKind: 'starship_escape',
    title: 'Orbital Departure: Beyond Drift-7',
    subtitle: `${state.colonyName} Lifted Off on World Day ${worldDay}`,
    worldDay,
    colonyDay,
    summary: `${boardedNames.length} colonist(s) escaped Drift-7 aboard ${state.colonyName}'s starship on World Day ${worldDay}.`,
    paragraphs: [
      `On World Day ${worldDay} (Colony Day ${colonyDay}), ${state.colonyName}'s reactor reached full charge and lifted clear of Drift-7.`,
      leftBehindNames.length > 0
        ? `Remembered on the surface: ${leftBehindNames.join(', ')}.`
        : `Every living defender reached the hatch in time.`,
    ],
    boardedNames,
    leftBehindNames,
    savedPatientNames,
    stayProsperDecisions,
    legacyTags,
  };
}
