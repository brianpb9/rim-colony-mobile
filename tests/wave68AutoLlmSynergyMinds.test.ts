import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_CONSECRATE_PSYCHIC_WARD_MIN_DAY,
  LEADER_RESOLVE_SIM_PROPOSAL_MIN_DAY,
  LEADER_SUMMON_MECHANOID_BOSS_MIN_DAY,
  WAVE68_COMPACT_MAX_BYTES,
  adviserContext,
  applyCivDirectives,
  attachWave31AdviserState,
  attachWave33EmergentState,
  attachWave35FederationState,
  attachWave38AnomalyOdysseyState,
  attachWave38OrbitalState,
  attachWave40HelperMechs,
  attachWave41StrategicSiegeState,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  parseLeaderDirectives,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { queueWeapon } from '../src/game/ai/weaponOrders';
import {
  AUTO_BOSS_ASSAULT_MIN_MEDICINE,
  AUTO_BOSS_ASSAULT_MIN_SQUAD,
  AUTO_BOSS_EMP_MIN_COMPONENTS,
  AUTO_BOSS_EMP_MIN_SILVER,
  AUTO_BOSS_EMP_MIN_STEEL,
  AUTO_BOSS_SALVAGE_MIN_SILVER_RESERVE,
  AUTO_COURT_WARD_MIN_DAY,
  AUTO_CROSS_DLC_MIN_DAY,
  AUTO_SCHISM_SILVER_RESERVE_FLOOR,
  AUTO_SIM_PROPOSAL_RESERVE_FLOORS,
  AUTO_VOID_WARD_MIN_MONOLITH_LEVEL,
  AUTO_VOID_WARD_SILVER_RESERVE_FLOOR,
  AUTO_WAVE68_COMPACT_MAX_BYTES,
  releaseIndustry,
  setIndustryPaused,
  stepAutoIndustry,
  stepAutopilotCrossDlcAndSimMinds,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  awakenVoidMonolith,
  buildContainmentCell,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  installOrUpgradeGravshipModule,
  refuelGravship,
  serializeAnomalyOdysseyState,
} from '../src/game/systems/anomalyOdysseyFrontier';
import {
  buildCommsStructure,
  createInitialCommsOrbitalPodsState,
  generateOrbitalTradeShip,
  serializeCommsOrbitalPodsState,
} from '../src/game/systems/commsOrbitalPods';
import {
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  registerExiledLeader,
  stepExiledNemeses,
} from '../src/game/systems/emergentSandboxEvents';
import {
  SIM_PROPOSAL_CATALOG,
  assignOrEvolveColonistLifeGoal,
  createFreeThinkingSimMindsState,
  deliberateProposalAmongSims,
  deserializeFreeThinkingSimMindsFromSave,
  generateAutonomousSimProposal,
  serializeFreeThinkingSimMindsForSave,
  type FreeThinkingSimMindsState,
} from '../src/game/systems/freeThinkingSimMinds';
import { spawnWildHorses } from '../src/game/systems/frontierTransport';
import { createInitialGovernmentState } from '../src/game/systems/governmentCivilWar';
import {
  LIVING_TOWN_MEMOIRS_SAVE_VERSION,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  hostTownFestival,
  serializeLivingTownMemoirs,
} from '../src/game/systems/livingTownMemoirs';
import { adoptCompanionPet, createMayorPetsCivState } from '../src/game/systems/mayorPetsAndCivDrive';
import { addFederationMember, createInitialFederationState } from '../src/game/systems/multiColonyFederation';
import { createInitialNorlandCourtCombatState, issueStewardMandate } from '../src/game/systems/norlandCourtCombat';
import {
  OFFWORLD_MIGRATION_SAVE_VERSION,
  createColonySupplyPool,
  createOffworldMigrationState,
  foundDaughterColony,
  serializeOffworldMigration,
} from '../src/game/systems/offworldMigration';
import {
  createAgriTamingCaravanState,
  registerCropPlot,
  serializeAgriTamingForSave,
  triggerClimateHazard,
  triggerCropBlight,
} from '../src/game/systems/rimworldAgriTamingCaravans';
import {
  assignMechanitor,
  createBiotechXenogeneticsState,
  deserializeBiotechXenogeneticsFromSave,
  gestateCombatMech,
  registerBiotechColonist,
  serializeBiotechXenogeneticsForSave,
  type RimworldBiotechXenogeneticsState,
} from '../src/game/systems/rimworldBiotechXenogenetics';
import {
  CROSS_DLC_SYNERGY_SAVE_VERSION,
  MECHANOID_BOSS_CATALOG,
  SCHISM_RESOLUTION_CATALOG,
  VOID_WARD_BIOFERRITE_COST,
  VOID_WARD_SILVER_COST,
  createCrossDlcSynergyState,
  deserializeCrossDlcSynergyFromSave,
  registerCourtSchismCrisis,
  serializeCrossDlcSynergyForSave,
  summonMechanoidBoss,
  verifyBossSalvageZeroArbitrage,
  type CrossDlcSynergyState,
} from '../src/game/systems/rimworldCrossDlcSynergy';
import {
  advanceRelicInvestigation,
  assignMoralGuide,
  createIdeologyPreceptsState,
  recoverSacredRelic,
  serializeIdeologyPreceptsForSave,
  type RimworldIdeologyPreceptsState,
} from '../src/game/systems/rimworldIdeologyPrecepts';
import {
  createMechanoidClustersState,
  serializeMechanoidClustersForSave,
  spawnMechanoidCluster,
} from '../src/game/systems/rimworldMechanoidClusters';
import {
  createRimworldMedicalQualityState,
  serializeMedicalQualityForSave,
  triggerDiseaseOutbreak,
} from '../src/game/systems/rimworldMedicalQuality';
import {
  createRimworldMoodMentalState,
  registerColonyRoom,
  serializeMoodMentalForSave,
} from '../src/game/systems/rimworldMoodMental';
import {
  awardImperialHonor,
  conductBestowingCeremony,
  createRimworldRoyaltyPsycastsState,
  deserializeRoyaltyPsycastsFromSave,
  registerRoyaltyColonist,
  serializeRoyaltyPsycastsForSave,
  type RimworldRoyaltyPsycastsState,
} from '../src/game/systems/rimworldRoyaltyPsycasts';
import {
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  createRivalGeopoliticsState,
  serializeRivalGeopolitics,
} from '../src/game/systems/rivalGeopolitics';
import {
  createInitialStrategicSiegeState,
  launchStrategicRaid,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState, Pawn, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

type Wave68ExpandedState = GameState & {
  livingExpansion?: Record<string, unknown>;
};

const RAW_SNAKE_CASE_RE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function utf8Bytes(obj: unknown): number {
  return new TextEncoder().encode(typeof obj === 'string' ? obj : JSON.stringify(obj)).length;
}

function make32CharColId(tag: string, index: number): string {
  const raw = `col-${tag}-${String(index).padStart(2, '0')}-abcdef0123456789abcdef`;
  return raw.slice(0, 32);
}

function placeStructure(s: GameState, x: number, y: number, type: Structure['type']): void {
  const row = s.tiles[y];
  if (!row || !row[x]) return;
  const spec = STRUCTURES[type];
  row[x].terrain = 'soil';
  row[x].natural = 'none';
  row[x].naturalHp = 0;
  row[x].blueprint = null;
  row[x].designation = 'none';
  row[x].fire = 0;
  row[x].structure = {
    type,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    ...(type === 'wood_generator' || type === 'chemfuel_generator' ? { fuelLevel: 1 } : {}),
  };
}

function clearArea(s: GameState, cx: number, cy: number, radius = 14): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      const t = s.tiles[ty]?.[tx];
      if (!t || tx < 2 || ty < 2 || tx >= s.width - 2 || ty >= s.height - 2) continue;
      if (t.terrain === 'water' || t.terrain === 'rich_soil') {
        t.terrain = 'soil';
      }
      t.natural = 'none';
      t.naturalHp = 0;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.zonePolicy = undefined;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.fire = 0;
    }
  }
}

function makeWave68Colony(
  seed: number,
  opts?: {
    day?: number;
    adults?: number;
    wood?: number;
    steel?: number;
    component?: number;
    silver?: number;
    meal?: number;
    raw_food?: number;
    medicine?: number;
    mood?: number;
    armed?: boolean;
    withXenoLab?: boolean;
    withCommsConsole?: boolean;
    workTargets?: boolean;
  },
): Wave68ExpandedState {
  const s = runWithClock({ rng: seed, sequence: 168000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave68 Bastion ${seed}`,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed,
    ),
  ) as Wave68ExpandedState;
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 14);

  const desiredAdults = Math.max(3, opts?.adults ?? 4);
  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, desiredAdults);
  while (crew.length < desiredAdults) {
    const idx = crew.length;
    const used = new Set(crew.map(p => p.name));
    crew.push(
      runWithClock({ rng: seed + idx * 17, sequence: 168500 + idx, remainder: 0 }, () =>
        createColonist(
          lx + ((idx % 4) - 2),
          ly + 1 + Math.floor(idx / 4),
          idx,
          opts?.armed === false ? 'fists' : idx % 2 === 0 ? 'charge_rifle' : 'rifle',
          used,
        ),
      ),
    );
  }
  s.pawns = crew;

  const cleanNames = ['Mira', 'Bram', 'Dax', 'Lina', 'Soren', 'Kira', 'Taro', 'Nora'];
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.id = make32CharColId(`w68${seed % 997}`, i + 1);
    p.name = cleanNames[i % cleanNames.length] + (i >= cleanNames.length ? ` ${i}` : '');
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.isYouth = false;
    p.age = 24 + i;
    p.hp = 100;
    p.maxHp = 100;
    p.bleeding = 0;
    p.food = 88;
    p.rest = 88;
    p.mood = opts?.mood ?? 72;
    p.mentalBreakUntil = 0;
    p.x = lx - 2 + (i % 4);
    p.y = ly + 1 + Math.floor(i / 4);
    p.job = { type: 'idle', label: 'Idle' };
    p.weapon = opts?.armed === false ? 'fists' : i % 2 === 0 ? 'charge_rifle' : 'rifle';
    p.hasArmor = opts?.armed !== false;
    p.skills.shooting = 12 + (i % 4);
    p.skills.melee = 9 + (i % 3);
    p.skills.construction = 11 + (i % 4);
    p.skills.intellectual = 11 + (i % 5);
    p.skills.medical = 10 + (i % 3);
    p.skills.growing = 9 + (i % 4);
    p.skills.mining = 9 + (i % 3);
    p.skills.cooking = 9 + (i % 3);
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
    p.isMayor = i === 0;
  }
  s.mayorId = s.pawns[0].id;

  placeStructure(s, lx - 4, ly - 2, 'campfire');
  placeStructure(s, lx - 3, ly - 2, 'bed');
  placeStructure(s, lx - 2, ly - 2, 'bed');
  placeStructure(s, lx - 1, ly - 2, 'bed');
  placeStructure(s, lx, ly - 2, 'bed');
  placeStructure(s, lx + 2, ly - 2, 'research_bench');
  if (opts?.withXenoLab) {
    placeStructure(s, lx + 4, ly - 2, 'xeno_lab');
  }
  if (opts?.withCommsConsole) {
    let orb = createInitialCommsOrbitalPodsState({ seed: seed + 11, day: opts?.day ?? 14 });
    orb = buildCommsStructure(orb, {
      id: 'comms_console',
      x: lx + 5,
      y: ly - 2,
      resources: { steel: 500, component: 20, chemfuel: 100, silver: 500 },
      unlockedTechs: ['electricity'],
    }).state;
    if (!s.livingExpansion) s.livingExpansion = {};
    s.livingExpansion.commsOrbital = serializeCommsOrbitalPodsState(orb);
  }
  if (opts?.workTargets) {
    const tTree1 = s.tiles[ly + 4]?.[lx + 4];
    const tTree2 = s.tiles[ly + 4]?.[lx + 5];
    if (tTree1) {
      tTree1.natural = 'tree';
      tTree1.naturalHp = 35;
      tTree1.designation = 'chop';
    }
    if (tTree2) {
      tTree2.natural = 'tree';
      tTree2.naturalHp = 35;
      tTree2.designation = 'chop';
    }
    const tRock1 = s.tiles[ly + 5]?.[lx + 4];
    const tRock2 = s.tiles[ly + 5]?.[lx + 5];
    if (tRock1) {
      tRock1.natural = 'rock';
      tRock1.naturalHp = 40;
      tRock1.designation = 'mine';
    }
    if (tRock2) {
      tRock2.natural = 'steel_ore';
      tRock2.naturalHp = 40;
      tRock2.designation = 'mine';
    }
  }

  s.day = opts?.day ?? 14;
  s.timeOfDay = 0.48;
  s.gameTime = 900 + s.day * 40;
  s.resources.wood = opts?.wood ?? 240;
  s.resources.steel = opts?.steel ?? 280;
  s.resources.stone = 180;
  s.resources.component = opts?.component ?? 16;
  s.resources.silver = opts?.silver ?? 480;
  s.resources.meal = opts?.meal ?? 44;
  s.resources.raw_food = opts?.raw_food ?? 40;
  s.resources.medicine = opts?.medicine ?? 8;
  s.research.unlocked.electricity = true;
  s.research.unlocked.armory = true;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = null;
  s.care = { active: false, triageIds: [] } as unknown as GameState['care'];
  s.weather = { type: 'clear', label: 'Clear', until: s.gameTime + 600, intensity: 0 };

  activateAutopilot(s);
  startHandsFree(s);
  setIndustryPaused(s, false);
  releaseIndustry(s);
  markGridDirty(s);
  return s;
}

function seedCrossDlcOnState(
  s: Wave68ExpandedState,
  syn: CrossDlcSynergyState,
  format: 'compact_obj' | 'rich_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const compactStr = serializeCrossDlcSynergyForSave(syn, { compact: true });
  const richStr = serializeCrossDlcSynergyForSave(syn, { compact: false });
  if (format === 'string') {
    s.livingExpansion.crossDlcSynergy = compactStr;
  } else if (format === 'wrapped_obj') {
    const wrapped: Record<string, unknown> = {
      v: CROSS_DLC_SYNERGY_SAVE_VERSION,
      d: Math.max(1, Math.floor(syn.day)),
      p: JSON.parse(compactStr),
    };
    if (bridgeMeta?.ld !== undefined) wrapped.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) wrapped.hd = bridgeMeta.hd;
    s.livingExpansion.crossDlcSynergy = wrapped;
  } else if (format === 'rich_obj') {
    const obj = JSON.parse(richStr) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) obj.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) obj.hd = bridgeMeta.hd;
    s.livingExpansion.crossDlcSynergy = obj;
  } else if (format === 'full_obj') {
    s.livingExpansion.crossDlcSynergy = syn;
  } else {
    const obj = JSON.parse(compactStr) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) obj.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) obj.hd = bridgeMeta.hd;
    s.livingExpansion.crossDlcSynergy = obj;
  }
}

function readCrossDlcFromState(s: Wave68ExpandedState): CrossDlcSynergyState {
  const raw = s.livingExpansion?.crossDlcSynergy;
  if (!raw) return createCrossDlcSynergyState();
  if (typeof raw === 'string') return deserializeCrossDlcSynergyFromSave(raw);
  if (typeof raw === 'object' && 'p' in (raw as Record<string, unknown>)) {
    return deserializeCrossDlcSynergyFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeCrossDlcSynergyFromSave(raw);
}

function seedSimMindsOnState(
  s: Wave68ExpandedState,
  minds: FreeThinkingSimMindsState,
  format: 'compact_obj' | 'rich_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const compactStr = serializeFreeThinkingSimMindsForSave(minds, { compact: true });
  const richStr = serializeFreeThinkingSimMindsForSave(minds, { compact: false });
  if (format === 'string') {
    s.livingExpansion.freeSimMinds = compactStr;
  } else if (format === 'wrapped_obj') {
    const wrapped: Record<string, unknown> = {
      v: 1,
      d: Math.max(1, Math.floor(minds.day)),
      p: JSON.parse(compactStr),
    };
    if (bridgeMeta?.ld !== undefined) wrapped.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) wrapped.hd = bridgeMeta.hd;
    s.livingExpansion.freeSimMinds = wrapped;
  } else if (format === 'rich_obj') {
    const obj = JSON.parse(richStr) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) obj.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) obj.hd = bridgeMeta.hd;
    s.livingExpansion.freeSimMinds = obj;
  } else if (format === 'full_obj') {
    s.livingExpansion.freeSimMinds = minds;
  } else {
    const obj = JSON.parse(compactStr) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) obj.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) obj.hd = bridgeMeta.hd;
    s.livingExpansion.freeSimMinds = obj;
  }
}

function readSimMindsFromState(s: Wave68ExpandedState): FreeThinkingSimMindsState {
  const raw = s.livingExpansion?.freeSimMinds;
  if (!raw) return createFreeThinkingSimMindsState();
  if (typeof raw === 'string') return deserializeFreeThinkingSimMindsFromSave(raw);
  if (typeof raw === 'object' && 'p' in (raw as Record<string, unknown>)) {
    return deserializeFreeThinkingSimMindsFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeFreeThinkingSimMindsFromSave(raw);
}

function seedRoyaltyPsycaster(
  s: Wave68ExpandedState,
  pawn: Pawn,
  opts?: { psyfocus?: number; neuralHeat?: number; honor?: number },
): RimworldRoyaltyPsycastsState {
  let roy = createRimworldRoyaltyPsycastsState({ seed: 6810, day: Math.max(1, Math.floor(s.day)) });
  roy = registerRoyaltyColonist(roy, {
    id: pawn.id,
    name: pawn.name,
    title: 'acolyte',
    psylinkLevel: 2,
    unlockedPsycasts: ['burden', 'stun', 'waterskip', 'beckon'],
    psyfocus: opts?.psyfocus ?? 72,
    neuralHeat: opts?.neuralHeat ?? 8,
    honor: opts?.honor ?? 8,
  }).state;
  if (!s.livingExpansion) s.livingExpansion = {};
  s.livingExpansion.royaltyPsycasts = JSON.parse(serializeRoyaltyPsycastsForSave(roy));
  return roy;
}

function seedBiotechCombatMechs(
  s: Wave68ExpandedState,
  mechanitor: Pawn,
): RimworldBiotechXenogeneticsState {
  let bio = createBiotechXenogeneticsState({
    seed: 6815,
    day: Math.max(1, Math.floor(s.day)),
    stockpile: { steel: 500, components: 20, mechlinks: 1, basicSubcores: 3, standardSubcores: 2 },
  });
  bio = registerBiotechColonist(bio, {
    id: mechanitor.id,
    name: mechanitor.name,
    endogenes: ['robust', 'great_shooting'],
  }).state;
  bio = assignMechanitor(bio, { colonistId: mechanitor.id, consumeMechlinkItem: true }).state;
  bio = gestateCombatMech(bio, {
    mechanitorId: mechanitor.id,
    mechType: 'militor',
    gestatorPowered: true,
    availablePowerW: 600,
  }).state;
  bio = gestateCombatMech(bio, {
    mechanitorId: mechanitor.id,
    mechType: 'scorcher',
    gestatorPowered: true,
    availablePowerW: 600,
  }).state;
  if (!s.livingExpansion) s.livingExpansion = {};
  s.livingExpansion.biotechXeno = JSON.parse(serializeBiotechXenogeneticsForSave(bio));
  return bio;
}

function seedIdeologyWithGuideAndRelic(
  s: Wave68ExpandedState,
  opts?: {
    enshrined?: boolean;
    withMoralGuide?: boolean;
    memes?: ('flesh_purity' | 'collectivist' | 'transhumanist' | 'high_life')[];
  },
): RimworldIdeologyPreceptsState {
  const day = Math.max(1, Math.floor(s.day));
  let ideo = createIdeologyPreceptsState({
    seed: 6820,
    day,
    creedId: 'creed_frontier_bastion',
    creedName: 'Frontier Bastion Creed',
    memes: opts?.memes ?? ['flesh_purity', 'collectivist'],
    altar: { hasAltar: true, hasIdeogram: false, roomTier: 'impressive', reliquarySlots: 3 },
    colonists: s.pawns.map(p => ({ id: p.id, name: p.name, certaintyPct: 86 })),
  });
  if (opts?.withMoralGuide !== false) {
    ideo = assignMoralGuide(ideo, s.pawns[0].id).state;
  }
  if (opts?.enshrined !== false) {
    for (let c = 1; c <= 3; c++) {
      ideo = advanceRelicInvestigation(ideo, {
        relicId: 'solar_chalice',
        source: 'completed_quest',
        sourceRefId: `w68-relic-${c}`,
        evidenceVerified: true,
      }).state;
    }
    ideo = recoverSacredRelic(ideo, {
      relicId: 'solar_chalice',
      expeditionPower: 95,
      availableResources: { silver: 250, meals: 20 },
      autoEnshrine: true,
    }).state;
  }
  if (!s.livingExpansion) s.livingExpansion = {};
  s.livingExpansion.ideologyPrecepts = JSON.parse(serializeIdeologyPreceptsForSave(ideo));
  return ideo;
}

function seedMonolithOnState(s: Wave68ExpandedState, targetLevel: 0 | 1 | 2): void {
  const day = Math.max(1, Math.floor(s.day));
  const pool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500, bioferrite: 80 };
  let anom = createInitialAnomalyOdysseyState({ seed: 6825, day });
  if (targetLevel >= 1) {
    anom = awakenVoidMonolith(anom, { day, resources: pool }).state;
    anom = buildContainmentCell(anom, { x: 10, y: 10, resources: pool }).state;
    anom = captureAnomalyEntity(anom, { entityId: 'sightstealer', cellId: anom.cells[0].id, day, resources: pool }).state;
  }
  if (targetLevel >= 2) {
    anom.monolith.darkResearch = 90;
    anom.monolith.totalStudiesCompleted = 5;
    anom = awakenVoidMonolith(anom, { day, resources: pool }).state;
  }
  if (!s.livingExpansion) s.livingExpansion = {};
  s.livingExpansion.anomalyOdyssey = serializeAnomalyOdysseyState(anom);
}

export async function runWave68AutoLlmSynergyMindsTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 68 Track 3 test failed (#${assertions}): ${msg}`);
    }
  };

  // =========================================================================
  // 1. Source Hygiene & Architecture Invariants (0 Bridge Imports, 0 Math.random)
  // =========================================================================
  const rootDir = path.resolve(process.cwd());
  const autoSrc = fs.readFileSync(path.join(rootDir, 'src/game/autoIndustry.ts'), 'utf8');
  const adviserSrc = fs.readFileSync(path.join(rootDir, 'src/game/ai/adviser.ts'), 'utf8');
  const testSrc = fs.readFileSync(path.join(rootDir, 'tests/wave68AutoLlmSynergyMinds.test.ts'), 'utf8');

  const nonSeededRngRe = new RegExp('\\bMath\\.' + 'random\\s*\\(');
  const bridgeRefToken = ['live', 'Runtime', 'Bridge'].join('');
  assert(!autoSrc.includes(bridgeRefToken), 'autoIndustry.ts has ZERO runtime bridge imports/references');
  assert(!adviserSrc.includes(bridgeRefToken), 'adviser.ts has ZERO runtime bridge imports/references');
  assert(!nonSeededRngRe.test(autoSrc), 'autoIndustry.ts has 0 non-seeded RNG calls');
  assert(!nonSeededRngRe.test(adviserSrc), 'adviser.ts has 0 non-seeded RNG calls');
  assert(!nonSeededRngRe.test(testSrc), 'tests/wave68AutoLlmSynergyMinds.test.ts has 0 non-seeded RNG calls');
  assert(
    AUTO_CROSS_DLC_MIN_DAY === 10 &&
      AUTO_COURT_WARD_MIN_DAY === 12 &&
      AUTO_WAVE68_COMPACT_MAX_BYTES === 850 &&
      WAVE68_COMPACT_MAX_BYTES === 850,
    'Wave 68 day gates (10/12) and compact byte caps (850 B) are exported accurately',
  );
  assert(
    LEADER_SUMMON_MECHANOID_BOSS_MIN_DAY === 10 &&
      LEADER_CONSECRATE_PSYCHIC_WARD_MIN_DAY === 10 &&
      LEADER_RESOLVE_SIM_PROPOSAL_MIN_DAY === 10,
    'All 3 Wave 68 Leader directive day gates are Day 10+',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('summon_mechanoid_boss') &&
      ALLOWED_LEADER_VOTE_KEYS.has('consecrate_psychic_ward') &&
      ALLOWED_LEADER_VOTE_KEYS.has('resolve_sim_proposal'),
    'ALLOWED_LEADER_VOTE_KEYS exposes all 3 Wave 68 Leader-only directives',
  );

  // =========================================================================
  // 2. Day 1-9 Zero-Touch & Strict Shields (Suite 61/64/106/110/295/304/358/364/374/378/386/390)
  // =========================================================================
  for (const earlyDay of [1, 5, 9]) {
    const earlySt = makeWave68Colony(68001 + earlyDay, { day: earlyDay, withXenoLab: true });
    let syn = createCrossDlcSynergyState({
      seed: 6801,
      day: earlyDay,
      resources: { steel: 300, component: 12, silver: 400, empShells: 2, bioferrite: 30, honor: 6 },
    });
    syn = summonMechanoidBoss(syn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
    seedCrossDlcOnState(earlySt, syn);
    seedSimMindsOnState(earlySt, createFreeThinkingSimMindsState({ seed: 6802, day: earlyDay }));
    const snapBefore = JSON.stringify(earlySt);
    const resEarly = stepAutopilotCrossDlcAndSimMinds(earlySt);
    assert(
      !resEarly.acted && resEarly.reason === 'day_gate' && JSON.stringify(earlySt) === snapBefore,
      `Day ${earlyDay} strictly untouched by stepAutopilotCrossDlcAndSimMinds (zero mutation)`,
    );
  }

  // No-state zero-touch on Day 14 (protects all legacy suites with no Wave 68 state!)
  const noStateSt = makeWave68Colony(68010, { day: 14 });
  const snapNoState = JSON.stringify(noStateSt);
  const resNoState = stepAutopilotCrossDlcAndSimMinds(noStateSt);
  assert(
    !resNoState.acted && resNoState.reason === 'no_synergy_minds_state' && JSON.stringify(noStateSt) === snapNoState,
    'Day 14+ colony without crossDlcSynergy/freeSimMinds is strictly untouched',
  );

  // Suite 61 care.active shield, Autopilot off shield, active raid, active fire, weaponQueue, pending modal, gameOver
  const shieldSt = makeWave68Colony(68011, { day: 14 });
  seedSimMindsOnState(shieldSt, createFreeThinkingSimMindsState({ seed: 6811, day: 14 }));

  shieldSt.care = { active: true, triageIds: [shieldSt.pawns[0].id] } as unknown as GameState['care'];
  assert(stepAutopilotCrossDlcAndSimMinds(shieldSt).reason === 'care_active', 'Suite 61 s.care.active blocks Wave 68 Autopilot');
  shieldSt.care = { active: false, triageIds: [] } as unknown as GameState['care'];

  shieldSt.autopilot = { enabled: false };
  assert(stepAutopilotCrossDlcAndSimMinds(shieldSt).reason === 'not_permitted', 'Disabled Autopilot blocks Wave 68 Autopilot');
  activateAutopilot(shieldSt);

  shieldSt.pendingEvent = { id: 'ev_1' } as unknown as GameState['pendingEvent'];
  assert(stepAutopilotCrossDlcAndSimMinds(shieldSt).reason === 'pending_modal', 'Pending modal blocks Wave 68 Autopilot');
  shieldSt.pendingEvent = null;

  shieldSt.defense = { active: true } as unknown as GameState['defense'];
  assert(stepAutopilotCrossDlcAndSimMinds(shieldSt).reason === 'active_raid', 'Active raid blocks Wave 68 Autopilot');
  shieldSt.defense = null;

  const fireTile = shieldSt.tiles[shieldSt.landing!.y + 2][shieldSt.landing!.x + 2];
  fireTile.fire = 0.8;
  markGridDirty(shieldSt);
  assert(stepAutopilotCrossDlcAndSimMinds(shieldSt).reason === 'active_fire', 'Active camp fire blocks Wave 68 Autopilot');
  fireTile.fire = 0;
  markGridDirty(shieldSt);

  placeStructure(shieldSt, shieldSt.landing!.x - 1, shieldSt.landing!.y + 2, 'table');
  markGridDirty(shieldSt);
  const queuedBow = queueWeapon(shieldSt, 'bow');
  assert(Boolean(queuedBow), 'Real bow order queued onto weaponQueue');
  assert(stepAutopilotCrossDlcAndSimMinds(shieldSt).reason === 'weapon_queue_shield', 'weaponQueue blocks Wave 68 Autopilot');
  shieldSt.weaponOrders = undefined;

  shieldSt.gameOver = true;
  assert(stepAutopilotCrossDlcAndSimMinds(shieldSt).reason === 'game_ended', 'gameOver blocks Wave 68 Autopilot');
  shieldSt.gameOver = false;

  // =========================================================================
  // 3. Priority 1 (Day 10+ Active Mechanoid Boss Counterplay & Wreckage Salvage)
  // =========================================================================
  // 3A. Waterskip psycast douses Diabolus Hellfire & spends real Psyfocus/Neural Heat
  const wsSt = makeWave68Colony(68020, { day: 12, withXenoLab: true });
  seedRoyaltyPsycaster(wsSt, wsSt.pawns[0], { psyfocus: 75, neuralHeat: 10 });
  let wsSyn = createCrossDlcSynergyState({
    seed: 6820,
    day: 12,
    resources: { steel: 200, component: 10, silver: 300, empShells: 1 },
  });
  wsSyn = summonMechanoidBoss(wsSyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
  assert(wsSyn.activeBoss?.hellfireCharging === true, 'Summoned Diabolus starts with Hellfire charging');
  seedCrossDlcOnState(wsSt, wsSyn, 'wrapped_obj', { ld: 12, hd: 11 });

  const rWs = stepAutopilotCrossDlcAndSimMinds(wsSt);
  assert(
    rWs.acted && rWs.kind === 'boss_waterskip' && rWs.bossId === 'diabolus_boss' && rWs.colonistId === wsSt.pawns[0].id,
    `Priority 1A-i casts Waterskip to douse Diabolus Hellfire (${rWs.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rWs.note ?? ''), `Waterskip note is 100% plain English (${rWs.note})`);
  const wsSynAfter = readCrossDlcFromState(wsSt);
  const wsRoyAfter = deserializeRoyaltyPsycastsFromSave(wsSt.livingExpansion?.royaltyPsycasts);
  assert(wsSynAfter.activeBoss?.hellfireDousedThisTurn === true && wsSynAfter.counters.hellfiresDoused === 1, 'Diabolus Hellfire marked doused in persisted crossDlcSynergy');
  assert(
    wsRoyAfter.colonists[0].psyfocus < 75 && wsRoyAfter.colonists[0].neuralHeat > 10 && wsRoyAfter.colonists[0].id.length === 32,
    'Waterskip deducted real Psyfocus, added real Neural Heat, and preserved 32-char ID',
  );
  const wsSavedObj = wsSt.livingExpansion?.crossDlcSynergy as Record<string, unknown>;
  assert(utf8Bytes(wsSavedObj) <= 850 && wsSavedObj.ld === 12 && wsSavedObj.hd === 11, `Persisted crossDlcSynergy <= 850 B (${utf8Bytes(wsSavedObj)} B) and preserved ld/hd`);

  // 3B. Next step (after Waterskip doused Hellfire): Paid EMP Strike stuns unadapted boss!
  wsSt.gameTime += 5;
  const silverPreEmp = wsSt.resources.silver;
  const compPreEmp = wsSt.resources.component ?? 0;
  const rEmpShell = stepAutopilotCrossDlcAndSimMinds(wsSt);
  assert(
    rEmpShell.acted &&
      rEmpShell.kind === 'boss_emp_strike' &&
      rEmpShell.deliveryMode === 'emp_shell' &&
      rEmpShell.bossStunned === true &&
      wsSt.resources.silver === silverPreEmp - 25 &&
      (wsSt.resources.component ?? 0) === compPreEmp,
    `Priority 1A-ii fires paid EMP Mortar Shell (-25 Silver, 1 EMP shell) and stuns Diabolus (${rEmpShell.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rEmpShell.note ?? ''), 'EMP strike note has 0 raw snake_case');

  // Verify EMP Launcher fallback when empShells === 0 (spends real 1 Component + 35 Silver)
  const empLSt = makeWave68Colony(68021, { day: 12, steel: 120, component: 6, silver: 200, withXenoLab: true });
  let empLSyn = createCrossDlcSynergyState({
    seed: 6821,
    day: 12,
    resources: { steel: 120, component: 6, silver: 200, empShells: 0 },
  });
  empLSyn = summonMechanoidBoss(empLSyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
  empLSyn.activeBoss!.hellfireCharging = false;
  seedCrossDlcOnState(empLSt, empLSyn, 'string');
  const rEmpL = stepAutopilotCrossDlcAndSimMinds(empLSt);
  assert(
    rEmpL.acted &&
      rEmpL.kind === 'boss_emp_strike' &&
      rEmpL.deliveryMode === 'emp_launcher' &&
      (empLSt.resources.component ?? 0) === 5 &&
      empLSt.resources.silver === 165,
    'EMP Launcher spends real 1 Component + 35 Silver when 0 EMP shells stocked',
  );

  // Verify EMP Adaptation anti-cheese: already adapted boss skips EMP & does NOT waste components/silver!
  const empAdaptSt = makeWave68Colony(68022, { day: 12, medicine: 0, steel: 120, component: 6, silver: 200, withXenoLab: true });
  let adaptSyn = createCrossDlcSynergyState({
    seed: 6822,
    day: 12,
    resources: { steel: 120, component: 6, silver: 200, empShells: 0 },
  });
  adaptSyn = summonMechanoidBoss(adaptSyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
  adaptSyn.activeBoss!.hellfireCharging = false;
  adaptSyn.activeBoss!.empAdaptedUntilDay = 16; // Adapted until Day 16!
  seedCrossDlcOnState(empAdaptSt, adaptSyn);
  const rAdapt = stepAutopilotCrossDlcAndSimMinds(empAdaptSt);
  assert(
    !rAdapt.acted &&
      rAdapt.reason === 'emp_adapted_skip' &&
      (empAdaptSt.resources.component ?? 0) === 6 &&
      empAdaptSt.resources.silver === 200,
    'EMP-adapted boss cleanly skips EMP strike without wasting Components/Silver (anti-cheese!)',
  );

  // Verify EMP reserve floor guard
  const empLowSt = makeWave68Colony(68023, { day: 12, steel: AUTO_BOSS_EMP_MIN_STEEL - 5, component: AUTO_BOSS_EMP_MIN_COMPONENTS - 1, silver: AUTO_BOSS_EMP_MIN_SILVER - 5, medicine: 0 });
  let lowSyn = createCrossDlcSynergyState({ seed: 6823, day: 12, resources: { steel: 100, component: 4, silver: 100 } });
  lowSyn = summonMechanoidBoss(lowSyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
  lowSyn.activeBoss!.hellfireCharging = false;
  seedCrossDlcOnState(empLowSt, lowSyn);
  const rEmpLow = stepAutopilotCrossDlcAndSimMinds(empLowSt);
  assert(!rEmpLow.acted && rEmpLow.reason === 'insufficient_reserves', 'EMP reserve floor protects low Steel/Component/Silver');

  // 3C. Squad + Biotech Combat Mech Assault (medkit & squad health guards + genuine combat + defeat -> wreckage!)
  const assaultSt = makeWave68Colony(68024, { day: 13, adults: 5, armed: true, medicine: AUTO_BOSS_ASSAULT_MIN_MEDICINE + 4 });
  seedBiotechCombatMechs(assaultSt, assaultSt.pawns[0]);
  let aSyn = createCrossDlcSynergyState({ seed: 6824, day: 13, resources: { steel: 200, component: 8, silver: 250 } });
  aSyn = summonMechanoidBoss(aSyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
  aSyn.activeBoss!.hellfireCharging = false;
  aSyn.activeBoss!.empStunDays = 1;
  aSyn.activeBoss!.empAdaptedUntilDay = 17;
  aSyn.activeBoss!.hp = 120; // Damaged boss ready to be finished by combined squad + Biotech combat mechs
  seedCrossDlcOnState(assaultSt, aSyn, 'full_obj');

  // Medkit guard check first
  assaultSt.resources.medicine = AUTO_BOSS_ASSAULT_MIN_MEDICINE - 1;
  const rNoMed = stepAutopilotCrossDlcAndSimMinds(assaultSt);
  assert(!rNoMed.acted && rNoMed.reason === 'insufficient_medkits', 'Boss assault requires healthy medkit stock (>= 2 Medicine)');
  assaultSt.resources.medicine = 6;

  // Squad size guard check
  for (let i = 2; i < assaultSt.pawns.length; i++) assaultSt.pawns[i].weapon = 'fists';
  const rSmallSq = stepAutopilotCrossDlcAndSimMinds(assaultSt);
  assert(!rSmallSq.acted && rSmallSq.reason === 'insufficient_squad', `Boss assault requires >= ${AUTO_BOSS_ASSAULT_MIN_SQUAD} healthy armed adults`);
  for (let i = 2; i < assaultSt.pawns.length; i++) assaultSt.pawns[i].weapon = 'charge_rifle';

  const rAssault = stepAutopilotCrossDlcAndSimMinds(assaultSt);
  assert(
    rAssault.acted &&
      rAssault.kind === 'boss_squad_assault' &&
      (rAssault.friendlyMechsDeployed ?? 0) === 2 &&
      rAssault.bossDefeated === true &&
      rAssault.droppedChip === 'signal_chip',
    `Priority 1A-iii executes combined Squad + 2 Biotech Combat Mechs assault defeating Diabolus & recovering Signal Chip (${rAssault.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rAssault.note ?? ''), 'Boss assault note has 0 raw snake_case');
  const bioAfterAssault = deserializeBiotechXenogeneticsFromSave(assaultSt.livingExpansion?.biotechXeno);
  assert(bioAfterAssault.mechs.length === 2, 'Biotech combat mechs remained persisted after boss assault');
  const synAfterDefeat = readCrossDlcFromState(assaultSt);
  assert(
    synAfterDefeat.activeBoss === null &&
      synAfterDefeat.chips.signal_chip === 1 &&
      synAfterDefeat.unlocks.warqueenTier === true &&
      synAfterDefeat.bossWreckages.some(w => !w.salvaged),
    'Defeated Diabolus unlocks Warqueen tier, drops Signal Chip, and leaves unsalvaged wreckage',
  );

  // 3D. Paid Zero-Arbitrage Boss Wreckage Salvage into s.resources.steel / component
  const salvSilverBefore = assaultSt.resources.silver;
  const salvSteelBefore = assaultSt.resources.steel;
  const salvCompBefore = assaultSt.resources.component ?? 0;
  // Verify silver reserve floor blocks salvage when silver < tooling + 60
  assaultSt.resources.silver = MECHANOID_BOSS_CATALOG.diabolus_boss.salvage.toolingSilverCost + AUTO_BOSS_SALVAGE_MIN_SILVER_RESERVE - 10;
  const rSalvLow = stepAutopilotCrossDlcAndSimMinds(assaultSt);
  assert(!rSalvLow.acted && rSalvLow.reason === 'insufficient_reserves', 'Boss wreckage salvage respects silver reserve floor');
  assaultSt.resources.silver = salvSilverBefore;

  const rSalv = stepAutopilotCrossDlcAndSimMinds(assaultSt);
  assert(
    rSalv.acted &&
      rSalv.kind === 'boss_wreckage_salvage' &&
      rSalv.silverSpent === 45 &&
      (rSalv.steelGained ?? 0) >= 1 &&
      assaultSt.resources.silver === salvSilverBefore - 45 &&
      assaultSt.resources.steel === salvSteelBefore + (rSalv.steelGained ?? 0) &&
      (assaultSt.resources.component ?? 0) === salvCompBefore + (rSalv.componentsGained ?? 0),
    `Priority 1B executes paid zero-arbitrage Boss Wreckage Salvage (-45 Silver, +${rSalv.steelGained} Steel, +${rSalv.componentsGained} Comp)`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rSalv.note ?? ''), 'Boss salvage note has 0 raw snake_case');
  const arbAudit = verifyBossSalvageZeroArbitrage(
    'diabolus_boss',
    { steel: rSalv.steelGained ?? 0, component: rSalv.componentsGained ?? 0, plasteel: rSalv.plasteelGained ?? 0 },
    45,
  );
  assert(arbAudit.isZeroArbitrage && arbAudit.spreadRatio >= 0.2, 'Boss salvage mathematically satisfies >=20% zero-arbitrage spread');

  // =========================================================================
  // 4. Priority 2 (Day 12+ Court Schism Resolution & Void Psychic Ward Care)
  // =========================================================================
  // Day 11 skips Priority 2 (Court Schism & Void Ward gate = Day 12)
  const schismDay11 = makeWave68Colony(68030, { day: 11, silver: 400 });
  seedRoyaltyPsycaster(schismDay11, schismDay11.pawns[0], { honor: 8 });
  let schSyn11 = createCrossDlcSynergyState({ seed: 6830, day: 11, resources: { silver: 400, honor: 4 } });
  schSyn11 = registerCourtSchismCrisis(schSyn11, {
    nobles: [
      {
        colonistId: schismDay11.pawns[1].id,
        colonistName: schismDay11.pawns[1].name,
        royaltyRank: 'knight',
        isSchemer: true,
        royalDiscontentMoodDelta: -6,
        ideologyCertaintyPct: 32,
      },
    ],
  }).state;
  seedCrossDlcOnState(schismDay11, schSyn11);
  assert(!stepAutopilotCrossDlcAndSimMinds(schismDay11).acted, 'Priority 2 strictly dormant on Day 11 (< AUTO_COURT_WARD_MIN_DAY 12)');

  // Day 12+ resolves Succession Intrigue via paid throne_edict respecting silver reserve floor
  const schismSt = makeWave68Colony(68031, { day: 13, silver: 320 });
  seedRoyaltyPsycaster(schismSt, schismSt.pawns[0], { honor: 6 });
  let schSyn = createCrossDlcSynergyState({ seed: 6831, day: 13, resources: { silver: 320, honor: 3 } });
  schSyn = registerCourtSchismCrisis(schSyn, {
    nobles: [
      {
        colonistId: schismSt.pawns[1].id,
        colonistName: schismSt.pawns[1].name,
        royaltyRank: 'baron',
        isSchemer: true,
        royalDiscontentMoodDelta: -8,
        ideologyCertaintyPct: 75,
      },
    ],
  }).state;
  seedCrossDlcOnState(schismSt, schSyn, 'rich_obj', { ld: 13 });

  // Silver reserve floor check
  schismSt.resources.silver = SCHISM_RESOLUTION_CATALOG.throne_edict.silverCost + AUTO_SCHISM_SILVER_RESERVE_FLOOR - 15;
  assert(
    !stepAutopilotCrossDlcAndSimMinds(schismSt).acted,
    'Court Schism throne_edict strictly respects silver reserve floor (cost + 60)',
  );
  schismSt.resources.silver = 320;

  const rSchism = stepAutopilotCrossDlcAndSimMinds(schismSt);
  assert(
    rSchism.acted &&
      rSchism.kind === 'court_schism_resolved' &&
      rSchism.schismResolution === 'throne_edict' &&
      rSchism.silverSpent === 120 &&
      rSchism.honorSpent === 2 &&
      schismSt.resources.silver === 200,
    `Priority 2A resolves active Court Schism via paid throne_edict (-120 Silver, -2 Honor; ${rSchism.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rSchism.note ?? ''), 'Court Schism note has 0 raw snake_case');
  assert(readCrossDlcFromState(schismSt).activeSchism === null && readCrossDlcFromState(schismSt).courtEdictCalmDaysRemaining === 4, 'Court Schism cleared and 4d royal calm persisted');

  // Day 12+ resolves Heretic Schism via paid moral_inquisition when Moral Guide is active
  const hereticSt = makeWave68Colony(68032, { day: 14, silver: 260 });
  seedIdeologyWithGuideAndRelic(hereticSt, { withMoralGuide: true, enshrined: false });
  let herSyn = createCrossDlcSynergyState({ seed: 6832, day: 14, resources: { silver: 260, honor: 2 } });
  herSyn = registerCourtSchismCrisis(herSyn, {
    nobles: [
      {
        colonistId: hereticSt.pawns[2].id,
        colonistName: hereticSt.pawns[2].name,
        royaltyRank: 'knight',
        isSchemer: true,
        royalDiscontentMoodDelta: 0,
        ideologyCertaintyPct: 24,
      },
    ],
  }).state;
  seedCrossDlcOnState(hereticSt, herSyn);
  const rHeretic = stepAutopilotCrossDlcAndSimMinds(hereticSt);
  assert(
    rHeretic.acted &&
      rHeretic.kind === 'court_schism_resolved' &&
      rHeretic.schismResolution === 'moral_inquisition' &&
      rHeretic.silverSpent === 80 &&
      hereticSt.resources.silver === 180,
    `Priority 2A resolves Heretic Schism via paid moral_inquisition (-80 Silver, -1 Honor)`,
  );

  // Priority 2B: Consecrate 4-day Psychic Ward if Void Monolith Lv >= 2 + Enshrined Relic + Void Dread active
  const wardSt = makeWave68Colony(68033, { day: 15, silver: 300, mood: 64 });
  seedIdeologyWithGuideAndRelic(wardSt, { withMoralGuide: true, enshrined: true, memes: ['flesh_purity', 'collectivist'] });
  seedCrossDlcOnState(wardSt, createCrossDlcSynergyState({ seed: 6833, day: 15, resources: { silver: 300, bioferrite: 24 } }), 'compact_obj', { ld: 15, hd: 14 });

  // Monolith Lv 1 should NOT trigger Autopilot Void Ward (requires Lv >= 2!)
  seedMonolithOnState(wardSt, 1);
  assert(!stepAutopilotCrossDlcAndSimMinds(wardSt).acted, `Void Psychic Ward Autopilot requires Monolith Lv >= ${AUTO_VOID_WARD_MIN_MONOLITH_LEVEL}`);

  // Upgrade to Monolith Lv 2, test silver reserve floor first
  seedMonolithOnState(wardSt, 2);
  wardSt.resources.silver = VOID_WARD_SILVER_COST + AUTO_VOID_WARD_SILVER_RESERVE_FLOOR - 10;
  assert(!stepAutopilotCrossDlcAndSimMinds(wardSt).acted, 'Void Psychic Ward respects silver reserve floor (cost + 60)');
  wardSt.resources.silver = 300;

  const rWard = stepAutopilotCrossDlcAndSimMinds(wardSt);
  assert(
    rWard.acted &&
      rWard.kind === 'void_psychic_ward' &&
      rWard.wardDaysGranted === 4 &&
      (rWard.containmentBonusPct ?? 0) >= 18 &&
      rWard.silverSpent === VOID_WARD_SILVER_COST &&
      rWard.bioferriteSpent === VOID_WARD_BIOFERRITE_COST &&
      wardSt.resources.silver === 300 - VOID_WARD_SILVER_COST,
    `Priority 2B consecrates 4-day Psychic Ward (-75 Silver, -12 Bioferrite; ${rWard.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rWard.note ?? ''), 'Psychic Ward note has 0 raw snake_case');
  const wardSynAfter = readCrossDlcFromState(wardSt);
  assert(
    wardSynAfter.voidWard.activeDaysRemaining === 4 &&
      wardSynAfter.voidWard.moralGuideId === wardSt.pawns[0].id &&
      wardSynAfter.voidWard.moralGuideId.length === 32 &&
      wardSynAfter.resources.bioferrite === 12,
    'Persisted Psychic Ward stores 4d duration, full 32-char Moral Guide ID, and deducted 12 Bioferrite',
  );

  // =========================================================================
  // 5. Priority 3 (Day 10+ Hands-Free Free-Thinking Sim Proposals — Zero Autopilot Nag!)
  // =========================================================================
  // 5A. Approve path with healthy reserves above AUTO_SIM_PROPOSAL_RESERVE_FLOORS
  const simApproveSt = makeWave68Colony(68040, {
    day: 12,
    adults: 4,
    silver: 600,
    wood: 300,
    steel: 340,
    component: 16,
    meal: 60,
    raw_food: 40,
  });
  seedSimMindsOnState(simApproveSt, createFreeThinkingSimMindsState({ seed: 6840, day: 12 }), 'wrapped_obj', { ld: 12, hd: 10 });
  const simSilv0 = simApproveSt.resources.silver;
  const simWood0 = simApproveSt.resources.wood;
  const simSteel0 = simApproveSt.resources.steel;
  const simComp0 = simApproveSt.resources.component ?? 0;

  const rSimApp = stepAutopilotCrossDlcAndSimMinds(simApproveSt);
  assert(
    rSimApp.acted &&
      rSimApp.kind === 'sim_proposal_governed' &&
      rSimApp.ambitionsSynced === 4 &&
      (rSimApp.debateLineCount ?? 0) >= 2 &&
      rSimApp.proposalDecision === 'approved',
    `Priority 3 syncs 4 Life Ambitions, generates proposal, holds multi-sim debate (${rSimApp.debateLineCount} lines), and hands-free approves (${rSimApp.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rSimApp.note ?? ''), `Sim proposal note is 100% plain English (${rSimApp.note})`);
  const propSpecApp = SIM_PROPOSAL_CATALOG[rSimApp.proposalKind!];
  assert(
    simApproveSt.resources.silver === simSilv0 - propSpecApp.cost.silver &&
      simApproveSt.resources.wood === simWood0 - propSpecApp.cost.wood &&
      simApproveSt.resources.steel === simSteel0 - propSpecApp.cost.steel &&
      (simApproveSt.resources.component ?? 0) === simComp0 - propSpecApp.cost.component &&
      simApproveSt.resources.silver >= AUTO_SIM_PROPOSAL_RESERVE_FLOORS.silver &&
      simApproveSt.resources.wood >= AUTO_SIM_PROPOSAL_RESERVE_FLOORS.wood &&
      simApproveSt.resources.steel >= AUTO_SIM_PROPOSAL_RESERVE_FLOORS.steel &&
      (simApproveSt.resources.component ?? 0) >= AUTO_SIM_PROPOSAL_RESERVE_FLOORS.component,
    'Hands-free Approve deducted exact real proposal costs while staying above ALL reserve floors (zero freebies!)',
  );
  const mindsAppAfter = readSimMindsFromState(simApproveSt);
  assert(
    mindsAppAfter.minds.length === 4 &&
      mindsAppAfter.minds.every(m => m.id.length === 32 && simApproveSt.pawns.some(p => p.id === m.id)),
    'All 4 synced Sim Minds preserve full 32-char uid(col) IDs after compact persistence',
  );
  const mindsAppObj = simApproveSt.livingExpansion?.freeSimMinds as Record<string, unknown>;
  assert(utf8Bytes(mindsAppObj) <= 850 && mindsAppObj.ld === 12 && mindsAppObj.hd === 10, `freeSimMinds persisted <= 850 B (${utf8Bytes(mindsAppObj)} B) preserving ld/hd`);

  // 5B. Defer path when reserves would breach strict floor (0 cost spent!)
  const simDeferSt = makeWave68Colony(68041, {
    day: 12,
    adults: 4,
    silver: 220,
    wood: 70, // Spendable above 60 floor = 10 -> cannot afford wood cost -> defers!
    steel: 75, // Spendable above 60 floor = 15 -> cannot afford steel cost -> defers!
    component: 4,
    meal: 50,
  });
  let deferMinds = createFreeThinkingSimMindsState({ seed: 6841, day: 12 });
  for (const p of simDeferSt.pawns) {
    deferMinds = assignOrEvolveColonistLifeGoal(deferMinds, { id: p.id, name: p.name }).state;
  }
  deferMinds = generateAutonomousSimProposal(deferMinds, {
    day: 12,
    era: 'frontier',
    preferredKind: 'expand_hydroponics_wing',
  }).state;
  seedSimMindsOnState(simDeferSt, deferMinds);
  const rSimDef = stepAutopilotCrossDlcAndSimMinds(simDeferSt);
  assert(
    rSimDef.acted &&
      rSimDef.kind === 'sim_proposal_governed' &&
      rSimDef.proposalDecision === 'deferred' &&
      simDeferSt.resources.silver === 220 &&
      simDeferSt.resources.wood === 70 &&
      simDeferSt.resources.steel === 75 &&
      (simDeferSt.resources.component ?? 0) === 4,
    `Hands-free Leader defers proposal to protect reserve floors with 0 spend (${rSimDef.note})`,
  );

  // 5C. Veto path when food is critical (< 3 food days) on non-essential proposal (0 cost spent!)
  const simVetoSt = makeWave68Colony(68042, {
    day: 12,
    adults: 4,
    silver: 500,
    wood: 300,
    steel: 300,
    component: 12,
    meal: 4,
    raw_food: 2, // 5 meals / 8 daily = 0.6 food days (< 3.0 floor!)
  });
  let vetoMinds = createFreeThinkingSimMindsState({ seed: 6842, day: 12 });
  for (const p of simVetoSt.pawns) {
    vetoMinds = assignOrEvolveColonistLifeGoal(vetoMinds, { id: p.id, name: p.name }).state;
  }
  vetoMinds = generateAutonomousSimProposal(vetoMinds, {
    day: 12,
    era: 'frontier',
    preferredKind: 'host_lantern_festival',
  }).state;
  seedSimMindsOnState(simVetoSt, vetoMinds);
  const rSimVeto = stepAutopilotCrossDlcAndSimMinds(simVetoSt);
  assert(
    rSimVeto.acted &&
      rSimVeto.kind === 'sim_proposal_governed' &&
      rSimVeto.proposalDecision === 'vetoed' &&
      simVetoSt.resources.silver === 500 &&
      simVetoSt.resources.wood === 300,
    `Hands-free Leader vetoes non-essential festival during critical food shortage with 0 spend (${rSimVeto.note})`,
  );

  // 5D. End-to-end wiring via stepAutoIndustry(s) on Day 14+
  const wiredSt = makeWave68Colony(68043, { day: 14, silver: 600, wood: 300, steel: 340, component: 16, meal: 60 });
  seedSimMindsOnState(wiredSt, createFreeThinkingSimMindsState({ seed: 6843, day: 14 }));
  runWithClock(wiredSt, () => stepAutoIndustry(wiredSt));
  const wiredMindsAfter = readSimMindsFromState(wiredSt);
  assert(
    wiredMindsAfter.minds.length >= 4 && wiredMindsAfter.proposals.length >= 1,
    'stepAutoIndustry(s) triggers wired stepAutopilotCrossDlcAndSimMinds on Day 14+',
  );

  // 5E. Autopilot atomic rollback traps (Boss EMP, Court Schism, Void Ward, Sim Proposal Approve)
  const autoEmpTrap = makeWave68Colony(68044, { day: 13, steel: 200, component: 8, silver: 240 });
  let aetSyn = createCrossDlcSynergyState({ seed: 6844, day: 13, resources: { steel: 200, component: 8, silver: 240 } });
  aetSyn = summonMechanoidBoss(aetSyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
  aetSyn.activeBoss!.hellfireCharging = false;
  const aetInit = JSON.parse(serializeCrossDlcSynergyForSave(aetSyn, { compact: true }));
  const aetBox: Record<string, unknown> = {};
  Object.defineProperty(aetBox, 'crossDlcSynergy', {
    configurable: true,
    enumerable: true,
    get: () => aetInit,
    set: () => {
      throw new Error('simulated_auto_boss_emp_fail');
    },
  });
  autoEmpTrap.livingExpansion = aetBox;
  const rAet = stepAutopilotCrossDlcAndSimMinds(autoEmpTrap);
  assert(
    !rAet.acted &&
      rAet.reason === 'persist_failed_rollback' &&
      (autoEmpTrap.resources.component ?? 0) === 8 &&
      autoEmpTrap.resources.silver === 240,
    'Autopilot Boss EMP Strike atomically rolls back Components & Silver on persistence failure',
  );

  const autoPropTrap = makeWave68Colony(68045, { day: 14, silver: 600, wood: 300, steel: 340, component: 16, meal: 60, mood: 70 });
  const aptInit = JSON.parse(
    serializeFreeThinkingSimMindsForSave(createFreeThinkingSimMindsState({ seed: 6845, day: 14 }), { compact: true }),
  );
  const aptBox: Record<string, unknown> = {};
  Object.defineProperty(aptBox, 'freeSimMinds', {
    configurable: true,
    enumerable: true,
    get: () => aptInit,
    set: () => {
      throw new Error('simulated_auto_sim_proposal_fail');
    },
  });
  autoPropTrap.livingExpansion = aptBox;
  const rApt = stepAutopilotCrossDlcAndSimMinds(autoPropTrap);
  assert(
    !rApt.acted &&
      rApt.reason === 'persist_failed_rollback' &&
      autoPropTrap.resources.silver === 600 &&
      autoPropTrap.resources.wood === 300 &&
      autoPropTrap.resources.steel === 340 &&
      (autoPropTrap.resources.component ?? 0) === 16 &&
      autoPropTrap.pawns.every(p => p.mood === 70),
    'Autopilot Sim Proposal Governance atomically rolls back Silver, Wood, Steel, Components & pawn moods on persistence failure',
  );

  // =========================================================================
  // 6. Read-Only Telemetry civ.synMinds & Brief Budget (earlyBrief <= 1600, maxStressBrief <= 1650, Suite 108)
  // =========================================================================
  const earlyTelSt = makeWave68Colony(68050, { day: 9, workTargets: true });
  let earlySyn = createCrossDlcSynergyState({ seed: 6850, day: 9, resources: { steel: 200, component: 10, silver: 300 } });
  earlySyn = summonMechanoidBoss(earlySyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
  seedCrossDlcOnState(earlyTelSt, earlySyn);
  let earlyMinds = createFreeThinkingSimMindsState({ seed: 6850, day: 9 });
  earlyMinds = assignOrEvolveColonistLifeGoal(earlyMinds, { id: earlyTelSt.pawns[0].id, name: earlyTelSt.pawns[0].name }).state;
  seedSimMindsOnState(earlyTelSt, earlyMinds);

  assert(adviserContext(earlyTelSt).synMinds === undefined, 'civ.synMinds is strictly omitted on Day 1-9');
  const earlyBrief = buildColonyBrief(earlyTelSt);
  const earlyBriefLen = JSON.stringify(earlyBrief).length;
  assert(earlyBriefLen <= 1600, `Early Day 9 brief strictly <= 1600 chars (got ${earlyBriefLen})`);

  // Day 10+ all-zero empty states strictly omit civ.synMinds
  const zeroTelSt = makeWave68Colony(68051, { day: 12, workTargets: true });
  seedCrossDlcOnState(zeroTelSt, createCrossDlcSynergyState({ seed: 6851, day: 12 }));
  seedSimMindsOnState(zeroTelSt, createFreeThinkingSimMindsState({ seed: 6851, day: 12, factionTension: 0 }));
  assert(adviserContext(zeroTelSt).synMinds === undefined, 'civ.synMinds strictly omitted when all counts/flags are zero');

  // Day 10+ rich colony telemetry: accurate counts, zero PII/secrets, zero state mutation (Suite 108!)
  const telSt = makeWave68Colony(68052, { day: 16, workTargets: true });
  telSt.pawns[0].name = 'SecretLeaderAlpha';
  let telSyn = createCrossDlcSynergyState({
    seed: 6852,
    day: 16,
    resources: { steel: 300, component: 12, silver: 400, bioferrite: 30 },
    chips: { signal_chip: 1 },
  });
  telSyn = summonMechanoidBoss(telSyn, { bossId: 'warqueen_boss', hasXenoLab: true }).state;
  telSyn = registerCourtSchismCrisis(telSyn, {
    nobles: [
      {
        colonistId: telSt.pawns[1].id,
        colonistName: telSt.pawns[1].name,
        royaltyRank: 'knight',
        isSchemer: true,
        royalDiscontentMoodDelta: -5,
        ideologyCertaintyPct: 30,
      },
    ],
  }).state;
  seedCrossDlcOnState(telSt, telSyn, 'compact_obj', { ld: 16 });
  seedIdeologyWithGuideAndRelic(telSt, { withMoralGuide: true, enshrined: true, memes: ['flesh_purity'] });
  seedMonolithOnState(telSt, 2);

  let telMinds = createFreeThinkingSimMindsState({ seed: 6852, day: 16, factionTension: 27 });
  for (const p of telSt.pawns) {
    telMinds = assignOrEvolveColonistLifeGoal(telMinds, { id: p.id, name: p.name }).state;
  }
  telMinds = generateAutonomousSimProposal(telMinds, { day: 16, era: 'industrial' }).state;
  seedSimMindsOnState(telSt, telMinds, 'wrapped_obj', { ld: 16 });

  const beforeTelJson = JSON.stringify(telSt);
  const telCtx = adviserContext(telSt);
  const telBrief = buildColonyBrief(telSt);
  const afterTelJson = JSON.stringify(telSt);
  assert(beforeTelJson === afterTelJson, 'Suite 108: adviserContext & buildColonyBrief cause ZERO state mutation');
  assert(
    telCtx.synMinds !== undefined &&
      telCtx.synMinds.boss === 'warqueen_boss' &&
      telCtx.synMinds.bossHpPct === 100 &&
      telCtx.synMinds.chips === 1 &&
      telCtx.synMinds.schism === 1 &&
      telCtx.synMinds.wardDays === 0 &&
      telCtx.synMinds.voidDread === 1 &&
      telCtx.synMinds.minds === 4 &&
      telCtx.synMinds.proposals === 1 &&
      telCtx.synMinds.tension === 27,
    `civ.synMinds reports exact read-only counts (${JSON.stringify(telCtx.synMinds)})`,
  );
  const telBriefJson = JSON.stringify(telBrief);
  assert(
    !telBriefJson.includes('SecretLeaderAlpha') &&
      !telBriefJson.includes(telSt.pawns[0].id) &&
      !telBriefJson.includes('sk-'),
    'civ.synMinds & ColonyBrief contain ZERO colonist names, IDs, PII, or secrets',
  );

  // Max-stress brief with EVERY expansion (Wave 17..68) simultaneously active -> strictly <= 1650 chars!
  const stressSt = makeWave68Colony(68053, { day: 28, adults: 6, workTargets: true, withXenoLab: true, withCommsConsole: true });
  const slx = stressSt.landing?.x ?? 20;
  const sly = stressSt.landing?.y ?? 20;
  placeStructure(stressSt, slx + 3, sly + 1, 'school_desk');
  markGridDirty(stressSt);

  registerAutonomousCity(stressSt, {
    cityId: 'echo_w68_city_1',
    cityName: 'Dawnwatch',
    factionId: 'traders',
    leader: { id: 'off_w68_1', name: 'Mayor Lin', title: 'mayor', trait: 'mercantile', approval: 86, tenureDays: 14 },
    council: [],
    policy: 'open_trade',
    isEchoOrigin: true,
    population: 18,
    reserves: { meals: 90, steel: 160, wood: 180, silver: 290 },
    officialRelations: { colony_home: 55 },
    treaties: ['mutual_trade_pact'],
  });
  stepRegionalMarketCycle(stressSt);
  generateArtisanContract(stressSt, { force: true });
  awardFrontierRelic(stressSt, 'archon_solar_lens');

  const w31Court = createInitialNorlandCourtCombatState();
  w31Court.mandates.push(issueStewardMandate(stressSt.pawns[0].id, 3, 20));
  const w31Horses = spawnWildHorses([], 28, 6853, 2);
  const w31Gov = { ...createInitialGovernmentState({ lastStepDay: 28 }), dictatorshipDrift: 38 };
  const w31Pets = createMayorPetsCivState();
  w31Pets.pets = adoptCompanionPet(w31Pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stressSt.pawns[0].id,
    bondedMasterName: stressSt.pawns[0].name,
    day: 28,
    seed: 6853,
  }).pets;
  attachWave31AdviserState(stressSt, { horses: w31Horses, norland: w31Court, government: w31Gov, mayorPets: w31Pets });

  const em = createInitialEmergentSandboxState(6853);
  em.aiSchism.stage = 'civic_proposal';
  em.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(em, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(em, {
    id: 'nem-w68',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(em, nem.returnDay);
  attachWave33EmergentState(stressSt, em);

  let fed = createInitialFederationState({
    seed: 6853,
    day: 28,
    charterName: 'Frontier Union',
    homeName: 'Home',
    homePopulation: 6,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  fed = addFederationMember(fed, { id: 'east_haven', name: 'East Haven', population: 8, garrisonPower: 60, loyalty: 40 }).state;
  attachWave35FederationState(stressSt, fed);

  let orb = createInitialCommsOrbitalPodsState({ seed: 6853, day: 28 });
  const orbPool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  orb = buildCommsStructure(orb, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: orbPool,
    unlockedTechs: ['electricity', 'transport_pods'],
  }).state;
  orb = generateOrbitalTradeShip(orb, 28).state;
  attachWave38OrbitalState(stressSt, orb);

  let anom = createInitialAnomalyOdysseyState({ seed: 6853, day: 28 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500, bioferrite: 80 };
  anom = awakenVoidMonolith(anom, { day: 28, resources: anomPool }).state;
  anom = buildContainmentCell(anom, { x: 12, y: 12, resources: anomPool }).state;
  anom = captureAnomalyEntity(anom, { entityId: 'sightstealer', cellId: anom.cells[0].id, day: 28, resources: anomPool }).state;
  anom.monolith.darkResearch = 90;
  anom.monolith.totalStudiesCompleted = 5;
  anom = awakenVoidMonolith(anom, { day: 28, resources: anomPool }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = refuelGravship(anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stressSt, anom);
  attachWave40HelperMechs(stressSt, [{ id: 'm1', kind: 'lifter', active: true, builtDay: 20 }]);

  const siege = createInitialStrategicSiegeState(6853, 28);
  launchStrategicRaid(siege, {
    colonyDay: 28,
    colonyWealth: 20000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: { width: stressSt.width, height: stressSt.height, colonyCenter: { x: 24, y: 24 }, walls: [], turrets: [], interiorTargets: [] },
  });
  attachWave41StrategicSiegeState(stressSt, siege);

  const off = createOffworldMigrationState(6853, 28);
  foundDaughterColony(off, {
    day: 20,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_f1', name: 'Rowan Vance', isAdult: true }],
    supplies: createColonySupplyPool({ wood: 500, steel: 300, meal: 100, silver: 500 }),
  });
  const geo = createRivalGeopoliticsState(6853, 28);
  const town = createLivingTownMemoirsState(6853, 28);
  hostTownFestival(town, {
    festivalId: 'spring_planting',
    day: 28,
    season: 'summer',
    participants: stressSt.pawns.map(p => ({ id: p.id, name: p.name })),
    colonyPopulation: stressSt.pawns.length,
    colonyName: stressSt.colonyName,
    supplies: createTownFestivalSupplyPool({ meal: 80, wood: 100, silver: 120 }),
  });
  const med = createRimworldMedicalQualityState(6853, 28, stressSt.colonyName);
  triggerDiseaseOutbreak(med, { colonistId: stressSt.pawns[0].id, colonistName: stressSt.pawns[0].name, diseaseId: 'plague', day: 28 });
  let mood = createRimworldMoodMentalState({ seed: 6853, day: 28, colonists: stressSt.pawns.map(p => ({ id: p.id, name: p.name })) });
  mood = registerColonyRoom(mood, { id: 'r1', name: 'Hall', role: 'dining_room', area: 32, wealth: 4000, beauty: 8, cleanliness: 0.4 }).state;
  let agri = createAgriTamingCaravanState({ seed: 6853, day: 28 });
  agri = registerCropPlot(agri, { id: 'p-s1', name: 'Hydro Rice', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 16, roofed: true, powered: true, sunLampActive: true }).state;
  agri = triggerCropBlight(agri, { plotId: 'p-s1', initialBlightedPct: 18, force: true }).state;
  agri = triggerClimateHazard(agri, { hazardId: 'volcanic_winter', durationDays: 6 }).state;
  const mechC = spawnMechanoidCluster(createMechanoidClustersState({ seed: 6853, day: 28 }), {
    id: 'mc-stress',
    name: 'Siege Cluster',
    status: 'awakened',
    buildings: ['high_shield', 'auto_mortar'],
    units: ['lancer', 'pikeman'],
  }).state;
  seedRoyaltyPsycaster(stressSt, stressSt.pawns[0]);
  seedBiotechCombatMechs(stressSt, stressSt.pawns[0]);
  seedIdeologyWithGuideAndRelic(stressSt, { withMoralGuide: true, enshrined: true, memes: ['flesh_purity'] });
  seedCrossDlcOnState(stressSt, telSyn);
  seedSimMindsOnState(stressSt, telMinds);
  stressSt.livingExpansion = {
    ...(stressSt.livingExpansion ?? {}),
    offworld: { v: OFFWORLD_MIGRATION_SAVE_VERSION, d: 28, p: JSON.parse(serializeOffworldMigration(off)) },
    rivalGeopolitics: { v: RIVAL_GEOPOLITICS_SAVE_VERSION, d: 28, p: JSON.parse(serializeRivalGeopolitics(geo)) },
    townMemoirs: { v: LIVING_TOWN_MEMOIRS_SAVE_VERSION, d: 28, p: JSON.parse(serializeLivingTownMemoirs(town)) },
    rimworldMedQual: JSON.parse(serializeMedicalQualityForSave(med)),
    rimworldMoodMental: JSON.parse(serializeMoodMentalForSave(mood)),
    rimworldAgri: JSON.parse(serializeAgriTamingForSave(agri)),
    mechClusters: JSON.parse(serializeMechanoidClustersForSave(mechC)),
  };

  const stressBrief = buildColonyBrief(stressSt);
  const stressBriefJson = JSON.stringify(stressBrief);
  assert(
    stressBriefJson.length <= 1650,
    `Max-stress ColonyBrief with ALL Wave 17..68 systems strictly <= 1650 chars (got ${stressBriefJson.length})`,
  );

  // =========================================================================
  // 7. Leader-Only Directives Parsing, Execution & Atomic Rollback (adviser.ts)
  // =========================================================================
  // 7A. parseLeaderDirectives validation (valid payloads vs injection/secret rejection)
  const parsedGood = parseLeaderDirectives({
    summon_mechanoid_boss: 'warqueen_boss',
    consecrate_psychic_ward: true,
    resolve_sim_proposal: { decision: 'approve', proposalId: 'prop-1-12' },
  });
  assert(
    parsedGood?.summon_mechanoid_boss === 'warqueen_boss' &&
      parsedGood?.consecrate_psychic_ward === true &&
      typeof parsedGood?.resolve_sim_proposal === 'object' &&
      parsedGood.resolve_sim_proposal.decision === 'approve' &&
      parsedGood.resolve_sim_proposal.proposalId === 'prop-1-12',
    'parseLeaderDirectives accepts all 3 valid Wave 68 directives',
  );
  const parsedBad = parseLeaderDirectives(
    {
      summon_mechanoid_boss: { bossId: 'fake_boss', evil: 1 },
      consecrate_psychic_ward: { moralGuideName: 'sk-proj-secretkey999999999' },
      resolve_sim_proposal: { decision: 'destroy_everything' },
    },
    'sk-proj-secretkey999999999',
  );
  assert(parsedBad === undefined, 'parseLeaderDirectives safely ignores invalid enums, extra keys & secret strings without throwing');

  // Day 1-9 strictly rejects all 3 Leader directives with 0 debit!
  const earlyDirSt = makeWave68Colony(68060, { day: 9, withXenoLab: true, steel: 300, component: 15, silver: 500, wood: 250 });
  seedIdeologyWithGuideAndRelic(earlyDirSt, { withMoralGuide: true, enshrined: true });
  seedCrossDlcOnState(earlyDirSt, createCrossDlcSynergyState({ seed: 6860, day: 9, resources: { bioferrite: 30 } }));
  let earlyDirMinds = createFreeThinkingSimMindsState({ seed: 6860, day: 9 });
  earlyDirMinds = assignOrEvolveColonistLifeGoal(earlyDirMinds, { id: earlyDirSt.pawns[0].id, name: earlyDirSt.pawns[0].name }).state;
  earlyDirMinds = generateAutonomousSimProposal(earlyDirMinds, { day: 9, era: 'frontier' }).state;
  seedSimMindsOnState(earlyDirSt, earlyDirMinds);

  const rEarlyDir = applyCivDirectives(earlyDirSt, {
    summon_mechanoid_boss: true,
    consecrate_psychic_ward: true,
    resolve_sim_proposal: 'approve',
  });
  assert(
    !rEarlyDir.mechanoidBossSummoned &&
      !rEarlyDir.psychicWardConsecrated &&
      !rEarlyDir.simProposalResolved &&
      earlyDirSt.resources.steel === 300 &&
      (earlyDirSt.resources.component ?? 0) === 15 &&
      earlyDirSt.resources.silver === 500 &&
      earlyDirSt.resources.wood === 250,
    'Day 9 strictly rejects all 3 Wave 68 Leader directives with 0 resource debit',
  );

  // 7B. Directive 1: summon_mechanoid_boss (relay gate, chip gates, material gates, Diabolus -> Warqueen -> Apocriton, rollback!)
  const bossDirSt = makeWave68Colony(68061, { day: 15, steel: 300, component: 20, silver: 400 });
  // No Comms Console or Xeno Lab -> rejected with 0 debit!
  const rNoRelay = applyCivDirectives(bossDirSt, { summon_mechanoid_boss: 'diabolus_boss' });
  assert(!rNoRelay.mechanoidBossSummoned && bossDirSt.resources.steel === 300 && (bossDirSt.resources.component ?? 0) === 20, 'summon_mechanoid_boss rejected without Comms Console or Xeno Lab (0 debit)');

  // Add Xeno Lab -> test chip gate for Warqueen & Apocriton (0 debit!)
  placeStructure(bossDirSt, bossDirSt.landing!.x + 4, bossDirSt.landing!.y - 2, 'xeno_lab');
  markGridDirty(bossDirSt);
  const rNoSigChip = applyCivDirectives(bossDirSt, { summon_mechanoid_boss: 'warqueen_boss' });
  assert(!rNoSigChip.mechanoidBossSummoned && bossDirSt.resources.steel === 300, 'warqueen_boss rejected without Signal Chip (0 debit)');
  const rNoPwrChip = applyCivDirectives(bossDirSt, { summon_mechanoid_boss: 'apocriton_boss' });
  assert(!rNoPwrChip.mechanoidBossSummoned && bossDirSt.resources.silver === 400, 'apocriton_boss rejected without Powerfocus Chip (0 debit)');

  // Steel shortfall -> rejected with 0 debit!
  bossDirSt.resources.steel = 10;
  const rNoSteel = applyCivDirectives(bossDirSt, { summon_mechanoid_boss: true });
  assert(!rNoSteel.mechanoidBossSummoned && bossDirSt.resources.steel === 10 && (bossDirSt.resources.component ?? 0) === 20, 'summon_mechanoid_boss rejected on Steel shortfall (0 debit)');
  bossDirSt.resources.steel = 300;

  // Auto-select Tier 1 Diabolus via `true` -> spends 25 Steel, 2 Comp!
  seedCrossDlcOnState(bossDirSt, createCrossDlcSynergyState({ seed: 6861, day: 15 }), 'compact_obj', { ld: 15, hd: 14 });
  const rDiab = applyCivDirectives(bossDirSt, { summon_mechanoid_boss: true });
  assert(
    Boolean(rDiab.mechanoidBossSummoned) &&
      !RAW_SNAKE_CASE_RE.test(rDiab.mechanoidBossSummoned!) &&
      bossDirSt.resources.steel === 275 &&
      (bossDirSt.resources.component ?? 0) === 18 &&
      readCrossDlcFromState(bossDirSt).activeBoss?.bossId === 'diabolus_boss',
    `Leader summon_mechanoid_boss(true) summons Diabolus (-25 Steel, -2 Comp; ${rDiab.mechanoidBossSummoned})`,
  );
  assert(Boolean(getCivDirectives(bossDirSt)?.lastMechanoidBossOutcome), 'getCivDirectives exposes lastMechanoidBossOutcome');

  // Cannot summon second boss while Diabolus is active (0 debit!)
  const rDupBoss = applyCivDirectives(bossDirSt, { summon_mechanoid_boss: 'diabolus_boss' });
  assert(!rDupBoss.mechanoidBossSummoned && bossDirSt.resources.steel === 275, 'Cannot summon another boss while one is active (0 debit)');

  // Progression Tier 2 Warqueen (with Signal Chip, auto-selected by `true`!) -> spends 40 Steel, 3 Comp!
  const wqReadySyn = createCrossDlcSynergyState({ seed: 6861, day: 16, chips: { signal_chip: 1 } });
  seedCrossDlcOnState(bossDirSt, wqReadySyn, 'compact_obj', { ld: 16, hd: 14 });
  const rWq = applyCivDirectives(bossDirSt, { summon_mechanoid_boss: true });
  assert(
    Boolean(rWq.mechanoidBossSummoned) &&
      bossDirSt.resources.steel === 235 &&
      (bossDirSt.resources.component ?? 0) === 15 &&
      readCrossDlcFromState(bossDirSt).activeBoss?.bossId === 'warqueen_boss',
    `Leader summon_mechanoid_boss(true) progresses to Warqueen with Signal Chip (-40 Steel, -3 Comp)`,
  );

  // Progression Tier 3 Apocriton (with Powerfocus Chip, auto-selected by `true`!) -> spends 60 Steel, 4 Comp, 150 Silver!
  const apReadySyn = createCrossDlcSynergyState({ seed: 6861, day: 18, chips: { signal_chip: 1, powerfocus_chip: 1 } });
  seedCrossDlcOnState(bossDirSt, apReadySyn, 'compact_obj', { ld: 18, hd: 14 });
  const rAp = applyCivDirectives(bossDirSt, { summon_mechanoid_boss: true });
  assert(
    Boolean(rAp.mechanoidBossSummoned) &&
      bossDirSt.resources.steel === 175 &&
      (bossDirSt.resources.component ?? 0) === 11 &&
      bossDirSt.resources.silver === 250 &&
      readCrossDlcFromState(bossDirSt).activeBoss?.bossId === 'apocriton_boss',
    `Leader summon_mechanoid_boss(true) progresses to Apocriton with Powerfocus Chip (-60 Steel, -4 Comp, -150 Silver)`,
  );
  const apSaved = bossDirSt.livingExpansion?.crossDlcSynergy as Record<string, unknown>;
  assert(utf8Bytes(apSaved) <= 850 && apSaved.ld === 18 && apSaved.hd === 14, `Apocriton summon persisted <= 850 B (${utf8Bytes(apSaved)} B) preserving ld/hd`);

  // Atomic rollback trap for summon_mechanoid_boss
  const bossTrap = makeWave68Colony(68062, { day: 15, withXenoLab: true, steel: 200, component: 10, silver: 300 });
  const btInit = JSON.parse(serializeCrossDlcSynergyForSave(createCrossDlcSynergyState({ seed: 6862, day: 15 }), { compact: true }));
  const btBox: Record<string, unknown> = {};
  Object.defineProperty(btBox, 'crossDlcSynergy', {
    configurable: true,
    enumerable: true,
    get: () => btInit,
    set: () => {
      throw new Error('simulated_leader_boss_persist_fail');
    },
  });
  bossTrap.livingExpansion = btBox;
  const rBt = applyCivDirectives(bossTrap, { summon_mechanoid_boss: 'diabolus_boss' });
  assert(
    !rBt.mechanoidBossSummoned &&
      bossTrap.resources.steel === 200 &&
      (bossTrap.resources.component ?? 0) === 10 &&
      bossTrap.resources.silver === 300 &&
      rBt.rejected.some(m => m.includes('rolled back')),
    'Leader summon_mechanoid_boss atomically rolls back Steel, Components & Silver on persistence failure',
  );

  // 7C. Directive 2: consecrate_psychic_ward (prerequisites, real debits, cooldown, rollback!)
  const wardDirSt = makeWave68Colony(68063, { day: 16, silver: 260, mood: 62 });
  seedCrossDlcOnState(wardDirSt, createCrossDlcSynergyState({ seed: 6863, day: 16, resources: { bioferrite: 24 } }), 'compact_obj', { ld: 16, hd: 15 });
  // Without Moral Guide -> rejected (0 debit)
  seedIdeologyWithGuideAndRelic(wardDirSt, { withMoralGuide: false, enshrined: true });
  const rNoGuide = applyCivDirectives(wardDirSt, { consecrate_psychic_ward: true });
  assert(!rNoGuide.psychicWardConsecrated && wardDirSt.resources.silver === 260, 'consecrate_psychic_ward rejected without Moral Guide (0 debit)');
  // Without Enshrined Relic -> rejected (0 debit)
  seedIdeologyWithGuideAndRelic(wardDirSt, { withMoralGuide: true, enshrined: false });
  const rNoRelic = applyCivDirectives(wardDirSt, { consecrate_psychic_ward: true });
  assert(!rNoRelic.psychicWardConsecrated && wardDirSt.resources.silver === 260, 'consecrate_psychic_ward rejected without Enshrined Relic (0 debit)');
  // Bioferrite shortfall -> rejected (0 debit)
  seedIdeologyWithGuideAndRelic(wardDirSt, { withMoralGuide: true, enshrined: true });
  seedCrossDlcOnState(wardDirSt, createCrossDlcSynergyState({ seed: 6863, day: 16, resources: { bioferrite: 4 } }), 'compact_obj', { ld: 16, hd: 15 });
  const rNoBio = applyCivDirectives(wardDirSt, { consecrate_psychic_ward: true });
  assert(!rNoBio.psychicWardConsecrated && wardDirSt.resources.silver === 260, 'consecrate_psychic_ward rejected on Bioferrite shortfall (0 debit)');

  // Valid consecrate_psychic_ward -> spends 75 Silver & 12 Bioferrite, grants 4d ward & +18% containment!
  seedCrossDlcOnState(wardDirSt, createCrossDlcSynergyState({ seed: 6863, day: 16, resources: { bioferrite: 24 } }), 'compact_obj', { ld: 16, hd: 15 });
  const rWardDir = applyCivDirectives(wardDirSt, { consecrate_psychic_ward: { moralGuideId: wardDirSt.pawns[0].id } });
  assert(
    Boolean(rWardDir.psychicWardConsecrated) &&
      !RAW_SNAKE_CASE_RE.test(rWardDir.psychicWardConsecrated!) &&
      wardDirSt.resources.silver === 260 - VOID_WARD_SILVER_COST &&
      readCrossDlcFromState(wardDirSt).voidWard.activeDaysRemaining === 4 &&
      readCrossDlcFromState(wardDirSt).resources.bioferrite === 24 - VOID_WARD_BIOFERRITE_COST,
    `Leader consecrate_psychic_ward activates 4d ward (-75 Silver, -12 Bioferrite; ${rWardDir.psychicWardConsecrated})`,
  );
  assert(Boolean(getCivDirectives(wardDirSt)?.lastPsychicWardOutcome), 'getCivDirectives exposes lastPsychicWardOutcome');
  // Cooldown blocks immediate recast (0 debit)
  const rWardCd = applyCivDirectives(wardDirSt, { consecrate_psychic_ward: true });
  assert(!rWardCd.psychicWardConsecrated && wardDirSt.resources.silver === 260 - VOID_WARD_SILVER_COST, 'consecrate_psychic_ward cooldown blocks duplicate cast (0 debit)');

  // Atomic rollback trap for consecrate_psychic_ward
  const wardTrap = makeWave68Colony(68064, { day: 16, silver: 260, mood: 62 });
  seedIdeologyWithGuideAndRelic(wardTrap, { withMoralGuide: true, enshrined: true });
  const wtInit = JSON.parse(
    serializeCrossDlcSynergyForSave(createCrossDlcSynergyState({ seed: 6864, day: 16, resources: { bioferrite: 24 } }), { compact: true }),
  );
  const wtBox: Record<string, unknown> = { ...(wardTrap.livingExpansion ?? {}) };
  Object.defineProperty(wtBox, 'crossDlcSynergy', {
    configurable: true,
    enumerable: true,
    get: () => wtInit,
    set: () => {
      throw new Error('simulated_leader_ward_persist_fail');
    },
  });
  wardTrap.livingExpansion = wtBox;
  const rWt = applyCivDirectives(wardTrap, { consecrate_psychic_ward: true });
  assert(
    !rWt.psychicWardConsecrated &&
      wardTrap.resources.silver === 260 &&
      wardTrap.pawns.every(p => p.mood === 62) &&
      rWt.rejected.some(m => m.includes('rolled back')),
    'Leader consecrate_psychic_ward atomically rolls back Silver & pawn moods on persistence failure',
  );

  // 7D. Directive 3: resolve_sim_proposal (approve/defer/veto + shortfall rollback + duplicate block + trap rollback!)
  const propDirSt = makeWave68Colony(68065, { day: 16, silver: 500, wood: 250, steel: 260, component: 14, meal: 50, mood: 68 });
  // No proposals on docket -> rejected (0 debit)
  const rNoProp = applyCivDirectives(propDirSt, { resolve_sim_proposal: 'approve' });
  assert(!rNoProp.simProposalResolved && propDirSt.resources.silver === 500, 'resolve_sim_proposal rejected when docket is empty (0 debit)');

  let pdMinds = createFreeThinkingSimMindsState({ seed: 6865, day: 16 });
  for (const p of propDirSt.pawns) {
    pdMinds = assignOrEvolveColonistLifeGoal(pdMinds, { id: p.id, name: p.name }).state;
  }
  const gen1 = generateAutonomousSimProposal(pdMinds, { day: 16, era: 'frontier', preferredKind: 'expand_hydroponics_wing' });
  pdMinds = gen1.state;
  const p1Id = gen1.proposal!.id;
  pdMinds = deliberateProposalAmongSims(
    pdMinds,
    p1Id,
    propDirSt.pawns.slice(1).map(p => ({ id: p.id, name: p.name })),
  ).state;
  const gen2 = generateAutonomousSimProposal(pdMinds, { day: 16, era: 'frontier', preferredKind: 'host_lantern_festival' });
  pdMinds = gen2.state;
  const p2Id = gen2.proposal!.id;
  const gen3 = generateAutonomousSimProposal(pdMinds, { day: 16, era: 'frontier', preferredKind: 'reinforce_bastion_defenses' });
  pdMinds = gen3.state;
  const p3Id = gen3.proposal!.id;
  seedSimMindsOnState(propDirSt, pdMinds, 'compact_obj', { ld: 16, hd: 15 });

  // Shortfall atomic rollback on approve!
  propDirSt.resources.silver = 10;
  const rShortApp = applyCivDirectives(propDirSt, { resolve_sim_proposal: { decision: 'approve', proposalId: p1Id } });
  assert(
    !rShortApp.simProposalResolved &&
      propDirSt.resources.silver === 10 &&
      propDirSt.resources.wood === 250 &&
      propDirSt.resources.steel === 260 &&
      (propDirSt.resources.component ?? 0) === 14 &&
      readSimMindsFromState(propDirSt).proposals.find(pr => pr.id === p1Id)?.status !== 'approved',
    'Leader resolve_sim_proposal(approve) atomically rolls back on Silver shortfall (0 debit)',
  );
  propDirSt.resources.silver = 500;

  // Approve p1Id -> deducts exact expand_hydroponics_wing cost (120 Silver, 45 Wood, 60 Steel, 2 Comp)
  const hCost = SIM_PROPOSAL_CATALOG.expand_hydroponics_wing.cost;
  const rPropApp = applyCivDirectives(propDirSt, { resolve_sim_proposal: { decision: 'approve', proposalId: p1Id } });
  assert(
    Boolean(rPropApp.simProposalResolved) &&
      !RAW_SNAKE_CASE_RE.test(rPropApp.simProposalResolved!) &&
      propDirSt.resources.silver === 500 - hCost.silver &&
      propDirSt.resources.wood === 250 - hCost.wood &&
      propDirSt.resources.steel === 260 - hCost.steel &&
      (propDirSt.resources.component ?? 0) === 14 - hCost.component &&
      readSimMindsFromState(propDirSt).proposals.find(pr => pr.id === p1Id)?.status === 'approved',
    `Leader resolve_sim_proposal(approve) deducted exact real costs (${rPropApp.simProposalResolved})`,
  );
  assert(Boolean(getCivDirectives(propDirSt)?.lastSimProposalOutcome), 'getCivDirectives exposes lastSimProposalOutcome');

  // Duplicate resolution blocked (0 debit)
  const rPropDup = applyCivDirectives(propDirSt, { resolve_sim_proposal: { decision: 'approve', proposalId: p1Id } });
  assert(!rPropDup.simProposalResolved && propDirSt.resources.silver === 500 - hCost.silver, 'Duplicate proposal approval blocked (0 debit)');

  // Defer p2Id -> 0 cost spent, status deferred
  const silvBeforeDef = propDirSt.resources.silver;
  const rPropDef = applyCivDirectives(propDirSt, { resolve_sim_proposal: { decision: 'defer', proposalId: p2Id } });
  assert(
    Boolean(rPropDef.simProposalResolved) &&
      propDirSt.resources.silver === silvBeforeDef &&
      readSimMindsFromState(propDirSt).proposals.find(pr => pr.id === p2Id)?.status === 'deferred',
    'Leader resolve_sim_proposal(defer) queues proposal with 0 cost spent',
  );

  // Veto p3Id -> 0 cost spent, status vetoed
  const rPropVeto = applyCivDirectives(propDirSt, { resolve_sim_proposal: { decision: 'veto', proposalId: p3Id } });
  assert(
    Boolean(rPropVeto.simProposalResolved) &&
      propDirSt.resources.silver === silvBeforeDef &&
      readSimMindsFromState(propDirSt).proposals.find(pr => pr.id === p3Id)?.status === 'vetoed',
    'Leader resolve_sim_proposal(veto) rejects proposal with 0 cost spent',
  );

  // Atomic rollback trap for resolve_sim_proposal(approve)
  const propTrap = makeWave68Colony(68066, { day: 16, silver: 500, wood: 250, steel: 260, component: 14, mood: 70 });
  let ptMinds = createFreeThinkingSimMindsState({ seed: 6866, day: 16 });
  for (const p of propTrap.pawns) {
    ptMinds = assignOrEvolveColonistLifeGoal(ptMinds, { id: p.id, name: p.name }).state;
  }
  const ptGen = generateAutonomousSimProposal(ptMinds, { day: 16, era: 'frontier', preferredKind: 'expand_hydroponics_wing' });
  ptMinds = ptGen.state;
  const ptInit = JSON.parse(serializeFreeThinkingSimMindsForSave(ptMinds, { compact: true }));
  const ptBox: Record<string, unknown> = {};
  Object.defineProperty(ptBox, 'freeSimMinds', {
    configurable: true,
    enumerable: true,
    get: () => ptInit,
    set: () => {
      throw new Error('simulated_leader_proposal_persist_fail');
    },
  });
  propTrap.livingExpansion = ptBox;
  const rPt = applyCivDirectives(propTrap, { resolve_sim_proposal: 'approve' });
  assert(
    !rPt.simProposalResolved &&
      propTrap.resources.silver === 500 &&
      propTrap.resources.wood === 250 &&
      propTrap.resources.steel === 260 &&
      (propTrap.resources.component ?? 0) === 14 &&
      propTrap.pawns.every(p => p.mood === 70) &&
      rPt.rejected.some(m => m.includes('rolled back')),
    'Leader resolve_sim_proposal atomically rolls back Silver, Wood, Steel, Components & pawn moods on persistence failure',
  );

  // =========================================================================
  // 8. Hybrid Council (Suite 137), Prompt Docs & Strict Crew Isolation (Suite 149)
  // =========================================================================
  const councilSt = makeWave68Colony(68070, { day: 16, workTargets: true, withXenoLab: true });
  seedCrossDlcOnState(councilSt, telSyn);
  seedSimMindsOnState(councilSt, telMinds);
  seedIdeologyWithGuideAndRelic(councilSt, { withMoralGuide: true, enshrined: true, memes: ['flesh_purity'] });
  seedMonolithOnState(councilSt, 2);
  clearAdvice(councilSt);
  clearCouncilFeed(councilSt);

  const workBrief = briefFor(councilSt);
  const workCrew = crewFor(councilSt, workBrief);
  const civCtx = adviserContext(councilSt);
  assert(workBrief.options.length >= 2, `Council colony has >= 2 work options (got ${workBrief.options.length})`);
  assert((workCrew[0]?.length ?? 0) >= 2, `Council choice 0 has >= 2 eligible crew candidates`);
  assert(civCtx.synMinds?.boss === 'warqueen_boss' && civCtx.synMinds?.proposals === 1, 'Council civContext carries live civ.synMinds telemetry');

  let capturedLeaderPrompt = '';
  let capturedLeaderInstructions = '';
  let capturedCrewPrompt = '';
  let capturedCrewInstructions = '';
  const leaderVote = await requestCouncilAdvice(
    {
      provider: 'openai',
      leaderModel: 'gpt-4o-mini',
      crewModel: 'gpt-4o-mini',
      civContext: civCtx,
    },
    workBrief,
    workCrew,
    async req => {
      if (req.role === 'leader') {
        capturedLeaderPrompt = req.prompt;
        capturedLeaderInstructions = req.instructions;
        return JSON.stringify({
          choice: 0,
          reason: 'Summon Diabolus, consecrate Psychic Ward, and approve the Hydroponics proposal.',
          summon_mechanoid_boss: 'diabolus_boss',
          consecrate_psychic_ward: true,
          resolve_sim_proposal: 'approve',
        });
      }
      capturedCrewPrompt = req.prompt;
      capturedCrewInstructions = req.instructions;
      return JSON.stringify({
        choice: 0,
        reason: 'Assign top technician to priority shift.',
        crew_speech: 'Heading to the frontier station right away!',
      });
    },
  );
  assert(capturedLeaderPrompt.includes('"synMinds"'), 'Leader prompt receives sanitized civ.synMinds');
  assert(
    capturedLeaderInstructions.includes('"summon_mechanoid_boss"') &&
      capturedLeaderInstructions.includes('"consecrate_psychic_ward"') &&
      capturedLeaderInstructions.includes('"resolve_sim_proposal"'),
    'leaderInstructions documents all 3 Wave 68 Leader directives',
  );
  assert(
    !capturedCrewPrompt.includes('synMinds') &&
      !capturedCrewInstructions.includes('summon_mechanoid_boss') &&
      !capturedCrewInstructions.includes('consecrate_psychic_ward') &&
      !capturedCrewInstructions.includes('resolve_sim_proposal'),
    'Suite 149: Crew prompt & instructions NEVER expose Wave 68 Leader directives or synMinds',
  );
  assert(
    leaderVote.directives?.summon_mechanoid_boss === 'diabolus_boss' &&
      leaderVote.directives?.consecrate_psychic_ward === true &&
      leaderVote.directives?.resolve_sim_proposal === 'approve' &&
      leaderVote.used === 2,
    'Suite 137: Hybrid Council Leader+Crew vote parsed all 3 Wave 68 directives cleanly (used=2)',
  );

  // Suite 149: Crew attempting ANY of the 3 Wave 68 Leader directives MUST be strictly rejected!
  for (const forbiddenKey of [
    'summon_mechanoid_boss',
    'consecrate_psychic_ward',
    'resolve_sim_proposal',
  ] as const) {
    let crewInvoked = false;
    const crewAttempt = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-4o-mini',
        crewModel: 'gpt-4o-mini',
        civContext: civCtx,
      },
      workBrief,
      workCrew,
      async req => {
        if (req.role === 'leader') {
          return JSON.stringify({ choice: 0, reason: 'Steady frontier shift.' });
        }
        crewInvoked = true;
        return JSON.stringify({
          choice: 0,
          reason: 'Crew attempting forbidden Wave 68 Leader directive.',
          [forbiddenKey]: forbiddenKey === 'resolve_sim_proposal' ? 'approve' : true,
        });
      },
    );
    assert(
      crewInvoked && crewAttempt.memberFailed === true && crewAttempt.worker === undefined,
      `Suite 149: Crew model genuinely invoked and strictly rejected when emitting "${forbiddenKey}"`,
    );
  }

  // =========================================================================
  // 9. Ultra-Dense <= 850 B Compact Persistence Stress (32-Char IDs Intact!)
  // =========================================================================
  const denseSt = makeWave68Colony(68080, {
    day: 26,
    adults: 8,
    withXenoLab: true,
    steel: 600,
    component: 30,
    silver: 900,
    wood: 400,
    meal: 80,
  });
  seedIdeologyWithGuideAndRelic(denseSt, { withMoralGuide: true, enshrined: true, memes: ['flesh_purity'] });
  seedMonolithOnState(denseSt, 2);

  // Ultra-dense Cross-DLC state: Apocriton + 4 escorts + 3 wreckages + active Schism (32-char ID) + Psychic Ward (32-char ID) + ld/hd!
  let denseSyn = createCrossDlcSynergyState({
    seed: 6880,
    day: 26,
    resources: { steel: 600, component: 30, silver: 900, bioferrite: 40, honor: 8 },
    chips: { signal_chip: 2, powerfocus_chip: 2 },
  });
  denseSyn = registerCourtSchismCrisis(denseSyn, {
    nobles: [
      {
        colonistId: denseSt.pawns[3].id,
        colonistName: denseSt.pawns[3].name,
        royaltyRank: 'baron',
        isSchemer: true,
        royalDiscontentMoodDelta: -9,
        ideologyCertaintyPct: 28,
      },
    ],
  }).state;
  denseSyn.bossWreckages = [
    { id: 'bwk-1-20-1', bossId: 'diabolus_boss', defeatedDay: 20, integrityPct: 88, salvaged: false },
    { id: 'bwk-2-23-2', bossId: 'warqueen_boss', defeatedDay: 23, integrityPct: 82, salvaged: false },
    { id: 'bwk-3-25-3', bossId: 'apocriton_boss', defeatedDay: 25, integrityPct: 79, salvaged: false },
  ];
  seedCrossDlcOnState(denseSt, denseSyn, 'compact_obj', { ld: 26, hd: 25 });

  const rDenseBoss = applyCivDirectives(denseSt, { summon_mechanoid_boss: 'apocriton_boss' });
  const rDenseWard = applyCivDirectives(denseSt, { consecrate_psychic_ward: true });
  assert(Boolean(rDenseBoss.mechanoidBossSummoned) && Boolean(rDenseWard.psychicWardConsecrated), 'Ultra-dense crossDlcSynergy executes Apocriton summon + Psychic Ward cleanly');
  const denseSynBytes = utf8Bytes(denseSt.livingExpansion?.crossDlcSynergy);
  const denseSynSaved = denseSt.livingExpansion?.crossDlcSynergy as Record<string, unknown>;
  assert(denseSynBytes <= 850, `Ultra-dense persisted crossDlcSynergy strictly <= 850 B (got ${denseSynBytes} B)`);
  assert(denseSynSaved.ld === 26 && denseSynSaved.hd === 25, 'Ultra-dense crossDlcSynergy preserves ld/hd bridge metadata');
  const denseSynReload = readCrossDlcFromState(denseSt);
  assert(
    denseSynReload.activeBoss?.bossId === 'apocriton_boss' &&
      denseSynReload.activeSchism?.instigatorId === denseSt.pawns[3].id &&
      denseSynReload.activeSchism?.instigatorId.length === 32 &&
      denseSynReload.voidWard.moralGuideId === denseSt.pawns[0].id &&
      denseSynReload.voidWard.moralGuideId.length === 32,
    'Ultra-dense crossDlcSynergy compaction NEVER truncates 32-char instigator/moralGuide IDs',
  );

  // Ultra-dense Free-Thinking Sim Minds state: 8 colonists (32-char IDs) + 4 debated proposals + ld/hd!
  let denseMinds = createFreeThinkingSimMindsState({ seed: 6881, day: 26 });
  for (const p of denseSt.pawns) {
    denseMinds = assignOrEvolveColonistLifeGoal(denseMinds, { id: p.id, name: p.name, progressDelta: 35 }).state;
  }
  const kinds4 = [
    'expand_hydroponics_wing',
    'reinforce_bastion_defenses',
    'host_lantern_festival',
    'fund_schoolhouse_expansion',
  ] as const;
  let lastPropId = '';
  for (const k of kinds4) {
    const g = generateAutonomousSimProposal(denseMinds, { day: 26, era: 'industrial', preferredKind: k });
    denseMinds = g.state;
    if (g.proposal) {
      lastPropId = g.proposal.id;
      denseMinds = deliberateProposalAmongSims(
        denseMinds,
        g.proposal.id,
        denseSt.pawns.slice(1, 5).map(p => ({ id: p.id, name: p.name })),
      ).state;
    }
  }
  seedSimMindsOnState(denseSt, denseMinds, 'compact_obj', { ld: 26, hd: 24 });

  const rDenseProp = applyCivDirectives(denseSt, { resolve_sim_proposal: { decision: 'approve', proposalId: lastPropId } });
  assert(Boolean(rDenseProp.simProposalResolved), 'Ultra-dense freeSimMinds executes resolve_sim_proposal cleanly');
  const denseMindsBytes = utf8Bytes(denseSt.livingExpansion?.freeSimMinds);
  const denseMindsSaved = denseSt.livingExpansion?.freeSimMinds as Record<string, unknown>;
  assert(denseMindsBytes <= 850, `Ultra-dense persisted freeSimMinds strictly <= 850 B (got ${denseMindsBytes} B)`);
  assert(denseMindsSaved.ld === 26 && denseMindsSaved.hd === 24, 'Ultra-dense freeSimMinds preserves ld/hd bridge metadata');
  const denseMindsReload = readSimMindsFromState(denseSt);
  assert(
    denseMindsReload.minds.length >= 1 &&
      denseMindsReload.minds.every(m => m.id.length === 32 && denseSt.pawns.some(p => p.id === m.id)) &&
      denseMindsReload.proposals.every(pr => pr.proposerId.length === 32),
    'Ultra-dense freeSimMinds compaction NEVER truncates 32-char colonist or proposer IDs',
  );

  // =========================================================================
  // 10. All 5 Wire Formats Matrix, Cooldowns, Rollback Traps, Comms Relay & Determinism
  // =========================================================================
  // 10A. Verify ALL 5 wire formats decode losslessly in both adviserContext & Autopilot
  const wireFormats = ['compact_obj', 'rich_obj', 'wrapped_obj', 'string', 'full_obj'] as const;
  for (const fmt of wireFormats) {
    const wfSt = makeWave68Colony(68090, { day: 16, withCommsConsole: true, silver: 550, wood: 300, steel: 320, component: 16 });
    let wfSyn = createCrossDlcSynergyState({
      seed: 6890,
      day: 16,
      resources: { steel: 320, component: 16, silver: 550, bioferrite: 24, honor: 4 },
      chips: { signal_chip: 1 },
    });
    wfSyn = summonMechanoidBoss(wfSyn, { bossId: 'warqueen_boss', hasCommsConsole: true }).state;
    seedCrossDlcOnState(wfSt, wfSyn, fmt, { ld: 16, hd: 15 });

    let wfMinds = createFreeThinkingSimMindsState({ seed: 6890, day: 16, factionTension: 21 });
    for (const p of wfSt.pawns) {
      wfMinds = assignOrEvolveColonistLifeGoal(wfMinds, { id: p.id, name: p.name }).state;
    }
    wfMinds = generateAutonomousSimProposal(wfMinds, { day: 16, era: 'industrial', preferredKind: 'expand_hydroponics_wing' }).state;
    seedSimMindsOnState(wfSt, wfMinds, fmt, { ld: 16, hd: 15 });

    const wfCtx = adviserContext(wfSt);
    assert(
      wfCtx.synMinds?.boss === 'warqueen_boss' &&
        wfCtx.synMinds?.chips === 1 &&
        wfCtx.synMinds?.minds === 4 &&
        wfCtx.synMinds?.proposals === 1 &&
        wfCtx.synMinds?.tension === 21,
      `Wire format "${fmt}" decodes exact civ.synMinds telemetry in adviserContext`,
    );

    const wfAuto = stepAutopilotCrossDlcAndSimMinds(wfSt);
    assert(
      wfAuto.acted && wfAuto.kind === 'boss_emp_strike' && wfAuto.bossId === 'warqueen_boss',
      `Wire format "${fmt}" executes Autopilot Boss EMP Strike cleanly`,
    );
    assert(
      utf8Bytes(wfSt.livingExpansion?.crossDlcSynergy) <= 850,
      `Wire format "${fmt}" re-persists crossDlcSynergy strictly <= 850 B`,
    );
  }

  // 10B. Verify Comms Console ALONE (without Xeno Lab) satisfies summon_mechanoid_boss relay gate
  const commsOnlySt = makeWave68Colony(68091, { day: 15, withCommsConsole: true, withXenoLab: false, steel: 150, component: 8, silver: 200 });
  const rCommsBoss = applyCivDirectives(commsOnlySt, {
    summon_mechanoid_boss: { bossId: 'diabolus_boss', mechanitorId: commsOnlySt.pawns[0].id },
  });
  assert(
    Boolean(rCommsBoss.mechanoidBossSummoned) &&
      commsOnlySt.resources.steel === 125 &&
      (commsOnlySt.resources.component ?? 0) === 6,
    'Operational Comms Console (without Xeno Lab) satisfies summon_mechanoid_boss relay gate',
  );

  // 10C. Cooldown enforcement & releaseIndustry(s) reset across Autopilot actions
  const cdSt = makeWave68Colony(68092, { day: 15, silver: 700, wood: 350, steel: 360, component: 18, meal: 60 });
  seedSimMindsOnState(cdSt, createFreeThinkingSimMindsState({ seed: 6892, day: 15 }));
  const rCd1 = stepAutopilotCrossDlcAndSimMinds(cdSt);
  assert(rCd1.acted && rCd1.kind === 'sim_proposal_governed', 'First Autopilot Sim Proposal governance acts cleanly');
  const rCd2 = stepAutopilotCrossDlcAndSimMinds(cdSt);
  assert(!rCd2.acted && rCd2.reason === 'cooldown', 'Immediate repeat Sim Proposal governance strictly obeys cooldown');
  releaseIndustry(cdSt);
  const rCd3 = stepAutopilotCrossDlcAndSimMinds(cdSt);
  assert(rCd3.acted && rCd3.kind === 'sim_proposal_governed', 'releaseIndustry(s) cleanly resets Wave 68 Autopilot cooldowns');

  // 10D. Additional Autopilot atomic rollback traps (Boss Assault, Boss Salvage, Court Schism, Void Ward)
  const autoAssaultTrap = makeWave68Colony(68093, { day: 14, adults: 4, armed: true, medicine: 6 });
  let aatSyn = createCrossDlcSynergyState({ seed: 6893, day: 14, resources: { steel: 200, component: 8, silver: 240 } });
  aatSyn = summonMechanoidBoss(aatSyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
  aatSyn.activeBoss!.hellfireCharging = false;
  aatSyn.activeBoss!.empStunDays = 1;
  const aatInit = JSON.parse(serializeCrossDlcSynergyForSave(aatSyn, { compact: true }));
  const aatBox: Record<string, unknown> = {};
  Object.defineProperty(aatBox, 'crossDlcSynergy', {
    configurable: true,
    enumerable: true,
    get: () => aatInit,
    set: () => {
      throw new Error('simulated_auto_boss_assault_fail');
    },
  });
  autoAssaultTrap.livingExpansion = aatBox;
  const rAat = stepAutopilotCrossDlcAndSimMinds(autoAssaultTrap);
  assert(
    !rAat.acted &&
      rAat.reason === 'persist_failed_rollback' &&
      autoAssaultTrap.pawns.every(p => p.hp === 100 && !p.downed && p.rest === 88),
    'Autopilot Boss Squad Assault atomically rolls back pawn HP, downed status & rest on persistence failure',
  );

  const autoSalvTrap = makeWave68Colony(68094, { day: 14, silver: 260, steel: 100, component: 4 });
  const astSyn = createCrossDlcSynergyState({ seed: 6894, day: 14, resources: { silver: 260 } });
  astSyn.bossWreckages.push({ id: 'bwk-1-14-1', bossId: 'diabolus_boss', defeatedDay: 14, integrityPct: 85, salvaged: false });
  const astInit = JSON.parse(serializeCrossDlcSynergyForSave(astSyn, { compact: true }));
  const astBox: Record<string, unknown> = {};
  Object.defineProperty(astBox, 'crossDlcSynergy', {
    configurable: true,
    enumerable: true,
    get: () => astInit,
    set: () => {
      throw new Error('simulated_auto_boss_salvage_fail');
    },
  });
  autoSalvTrap.livingExpansion = astBox;
  const rAst = stepAutopilotCrossDlcAndSimMinds(autoSalvTrap);
  assert(
    !rAst.acted &&
      rAst.reason === 'persist_failed_rollback' &&
      autoSalvTrap.resources.silver === 260 &&
      autoSalvTrap.resources.steel === 100 &&
      (autoSalvTrap.resources.component ?? 0) === 4,
    'Autopilot Boss Wreckage Salvage atomically rolls back Silver, Steel & Components on persistence failure',
  );

  const autoWardTrap = makeWave68Colony(68095, { day: 15, silver: 300, mood: 64 });
  seedIdeologyWithGuideAndRelic(autoWardTrap, { withMoralGuide: true, enshrined: true, memes: ['flesh_purity'] });
  seedMonolithOnState(autoWardTrap, 2);
  const awtInit = JSON.parse(
    serializeCrossDlcSynergyForSave(createCrossDlcSynergyState({ seed: 6895, day: 15, resources: { silver: 300, bioferrite: 24 } }), { compact: true }),
  );
  const awtBox: Record<string, unknown> = { ...(autoWardTrap.livingExpansion ?? {}) };
  Object.defineProperty(awtBox, 'crossDlcSynergy', {
    configurable: true,
    enumerable: true,
    get: () => awtInit,
    set: () => {
      throw new Error('simulated_auto_void_ward_fail');
    },
  });
  autoWardTrap.livingExpansion = awtBox;
  const rAwt = stepAutopilotCrossDlcAndSimMinds(autoWardTrap);
  assert(
    !rAwt.acted &&
      rAwt.reason === 'persist_failed_rollback' &&
      autoWardTrap.resources.silver === 300 &&
      autoWardTrap.pawns.every(p => p.mood === 64),
    'Autopilot Void Psychic Ward atomically rolls back Silver & pawn moods on persistence failure',
  );

  const autoSchismTrap = makeWave68Colony(68096, { day: 15, silver: 320 });
  seedRoyaltyPsycaster(autoSchismTrap, autoSchismTrap.pawns[0], { honor: 6 });
  let schTrapSyn = createCrossDlcSynergyState({ seed: 6896, day: 15, resources: { silver: 320, honor: 4 } });
  schTrapSyn = registerCourtSchismCrisis(schTrapSyn, {
    nobles: [
      {
        colonistId: autoSchismTrap.pawns[1].id,
        colonistName: autoSchismTrap.pawns[1].name,
        royaltyRank: 'baron',
        isSchemer: true,
        royalDiscontentMoodDelta: -8,
        ideologyCertaintyPct: 75,
      },
    ],
  }).state;
  const aschtInit = JSON.parse(serializeCrossDlcSynergyForSave(schTrapSyn, { compact: true }));
  const aschtBox: Record<string, unknown> = { ...(autoSchismTrap.livingExpansion ?? {}) };
  Object.defineProperty(aschtBox, 'crossDlcSynergy', {
    configurable: true,
    enumerable: true,
    get: () => aschtInit,
    set: () => {
      throw new Error('simulated_auto_schism_fail');
    },
  });
  autoSchismTrap.livingExpansion = aschtBox;
  const rAscht = stepAutopilotCrossDlcAndSimMinds(autoSchismTrap);
  assert(
    !rAscht.acted && rAscht.reason === 'persist_failed_rollback' && autoSchismTrap.resources.silver === 320,
    'Autopilot Court Schism resolution atomically rolls back Silver on persistence failure',
  );

  // 10E. Zero-PII & Zero-Mutation verification across EVERY colonist in Max-Stress Brief
  const stressCheckBefore = JSON.stringify(stressSt);
  const stressBriefAgain = buildColonyBrief(stressSt);
  assert(stressCheckBefore === JSON.stringify(stressSt), 'Suite 108: max-stress buildColonyBrief causes ZERO state mutation');
  const stressAgainJson = JSON.stringify(stressBriefAgain);
  for (const p of stressSt.pawns) {
    assert(
      !stressAgainJson.includes(p.name) && !stressAgainJson.includes(p.id),
      `Zero PII: max-stress brief never leaks "${p.name}" or 32-char ID`,
    );
  }

  // 10F. Expanded parseLeaderDirectives security checks (XSS/HTML, URLs, oversized strings, valid object forms)
  const parsedObjForms = parseLeaderDirectives({
    summon_mechanoid_boss: { bossId: 'apocriton_boss', mechanitorId: make32CharColId('op', 1), mechanitorName: 'Mira' },
    consecrate_psychic_ward: { moralGuideId: make32CharColId('mg', 1), moralGuideName: 'Bram' },
    resolve_sim_proposal: 'veto',
  });
  assert(
    typeof parsedObjForms?.summon_mechanoid_boss === 'object' &&
      parsedObjForms.summon_mechanoid_boss.bossId === 'apocriton_boss' &&
      typeof parsedObjForms.consecrate_psychic_ward === 'object' &&
      parsedObjForms.consecrate_psychic_ward.moralGuideName === 'Bram' &&
      parsedObjForms.resolve_sim_proposal === 'veto',
    'parseLeaderDirectives accepts valid object & string forms for all 3 Wave 68 directives',
  );
  assert(
    parseLeaderDirectives({ summon_mechanoid_boss: { mechanitorName: '<script>alert(1)</script>' } }) === undefined,
    'parseLeaderDirectives rejects HTML/XSS payload in summon_mechanoid_boss',
  );
  assert(
    parseLeaderDirectives({ consecrate_psychic_ward: { moralGuideName: 'https://evil.example/hook' } }) === undefined,
    'parseLeaderDirectives rejects URL injection in consecrate_psychic_ward',
  );
  assert(
    parseLeaderDirectives({ resolve_sim_proposal: { decision: 'approve', proposalId: 'x'.repeat(40) } }) === undefined,
    'parseLeaderDirectives rejects oversized proposalId in resolve_sim_proposal',
  );

  // 10G. Deterministic repeatability check (two identical seeded runs match bit-for-bit!)
  const detA = makeWave68Colony(68099, { day: 15, silver: 600, wood: 300, steel: 320, component: 16, meal: 55 });
  const detB = makeWave68Colony(68099, { day: 15, silver: 600, wood: 300, steel: 320, component: 16, meal: 55 });
  seedSimMindsOnState(detA, createFreeThinkingSimMindsState({ seed: 6899, day: 15 }));
  seedSimMindsOnState(detB, createFreeThinkingSimMindsState({ seed: 6899, day: 15 }));
  const rDetA = stepAutopilotCrossDlcAndSimMinds(detA);
  const rDetB = stepAutopilotCrossDlcAndSimMinds(detB);
  assert(
    rDetA.acted === rDetB.acted &&
      rDetA.proposalKind === rDetB.proposalKind &&
      rDetA.proposalDecision === rDetB.proposalDecision &&
      rDetA.debateLineCount === rDetB.debateLineCount &&
      JSON.stringify(detA.livingExpansion?.freeSimMinds) === JSON.stringify(detB.livingExpansion?.freeSimMinds),
    'Deterministic repeatability: identical seeded colonies produce bit-exact Sim Proposal & persisted state',
  );

  // Verify no raw snake_case in ANY applied Leader directive summary or outcome
  for (const outText of [
    rDiab.mechanoidBossSummoned,
    rWq.mechanoidBossSummoned,
    rAp.mechanoidBossSummoned,
    rWardDir.psychicWardConsecrated,
    rPropApp.simProposalResolved,
    rPropDef.simProposalResolved,
    rPropVeto.simProposalResolved,
    rCommsBoss.mechanoidBossSummoned,
  ]) {
    assert(
      Boolean(outText) && !RAW_SNAKE_CASE_RE.test(outText!),
      `Leader directive output is 100% plain English (0 raw snake_case): "${outText}"`,
    );
  }

  assert(assertions >= 140, `Wave 68 test suite has >= 140 assertions (got ${assertions})`);

  return {
    passed: true,
    assertions,
    summary:
      `Wave 68 Track 3 Autopilot Mechanoid Boss Counterplay / Hands-Free Sim Proposal Governance & Leader LLM Directives (earlyBrief=${earlyBriefLen}<=1600, maxStressBrief=${stressBriefJson.length}<=1650, denseCrossDlc=${denseSynBytes}B<=850B, denseSimMinds=${denseMindsBytes}B<=850B): stepAutopilotCrossDlcAndSimMinds wired into stepAutoIndustry (Day 1-9 untouched, care/weaponQueue/raid/fire/reserve shields, Priority 1 Waterskip Hellfire / paid EMP with adaptation anti-cheese / Squad+Biotech Mech assault / zero-arbitrage salvage, Priority 2 Day 12+ paid throne_edict/moral_inquisition & 4d Psychic Ward, Priority 3 Day 10+ Life Ambition sync + autonomous proposal + multi-sim debate + hands-free Approve/Defer/Veto), compact read-only civ.synMinds telemetry (Suite 108 zero-mutation & zero-PII), and 3 paid atomic-rollback Leader-only directives (summon_mechanoid_boss, consecrate_psychic_ward, resolve_sim_proposal) with strict Suite 149 Crew isolation, Suite 137 Hybrid Council intact, 32-char ID preservation, 0 bridge imports, 0 non-seeded RNG & 0 raw snake_case`,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave68AutoLlmSynergyMinds');

if (isCli) {
  runWave68AutoLlmSynergyMindsTests()
    .then(res => {
      console.log(`PASS [wave68AutoLlmSynergyMinds]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
