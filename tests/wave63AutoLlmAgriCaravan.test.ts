import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_DISPATCH_CARAVAN_MIN_DAY,
  LEADER_DISPATCH_CARAVAN_MIN_HOME_MEAL_RESERVE,
  LEADER_QUARANTINE_BLIGHT_MIN_DAY,
  LEADER_TRAIN_ANIMAL_MIN_DAY,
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
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_AGRI_CARAVAN_MIN_DAY,
  AUTO_ANIMAL_TRAIN_COOLDOWN_SEC,
  AUTO_ANIMAL_TRAIN_MIN_DAY,
  AUTO_ANIMAL_TRAIN_MIN_RAW_FOOD,
  AUTO_BLIGHT_QUARANTINE_COOLDOWN_SEC,
  AUTO_QUEST_CARAVAN_COOLDOWN_SEC,
  AUTO_QUEST_CARAVAN_MIN_ADULTS,
  AUTO_QUEST_CARAVAN_MIN_DAY,
  AUTO_QUEST_CARAVAN_MIN_MEALS,
  AUTO_QUEST_CARAVAN_MIN_SILVER,
  AUTO_QUEST_CARAVAN_SILVER_COST,
  releaseIndustry,
  setIndustryPaused,
  stepAutoIndustry,
  stepAutopilotAgriCaravanCare,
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
} from '../src/game/systems/anomalyOdysseyFrontier';
import {
  buildCommsStructure,
  createInitialCommsOrbitalPodsState,
  generateOrbitalTradeShip,
} from '../src/game/systems/commsOrbitalPods';
import {
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  registerExiledLeader,
  stepExiledNemeses,
} from '../src/game/systems/emergentSandboxEvents';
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
  AGRI_TAMING_SAVE_VERSION,
  ANIMAL_SPECIES_CATALOG,
  ANIMAL_TRAINING_CATALOG,
  computeCaravanCarryCapacityKg,
  createAgriTamingCaravanState,
  deserializeAgriTamingFromSave,
  registerCropPlot,
  serializeAgriTamingForSave,
  spawnWorldQuest,
  stepAgriTamingCaravanDaily,
  triggerClimateHazard,
  triggerCropBlight,
  type AgriTamingCaravanState,
} from '../src/game/systems/rimworldAgriTamingCaravans';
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
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  createRivalGeopoliticsState,
  serializeRivalGeopolitics,
} from '../src/game/systems/rivalGeopolitics';
import {
  createInitialStrategicSiegeState,
  launchStrategicRaid,
  serializeStrategicSiegeState,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

type AgriExpandedState = GameState & {
  livingExpansion?: Record<string, unknown>;
};

const RAW_SNAKE_CASE_RE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function utf8Bytes(obj: unknown): number {
  return new TextEncoder().encode(typeof obj === 'string' ? obj : JSON.stringify(obj)).length;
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

function seedAgriOnState(
  s: AgriExpandedState,
  agri: AgriTamingCaravanState,
  format: 'compact_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeAgriTamingForSave(agri);
  if (format === 'string') {
    s.livingExpansion.rimworldAgri = serialized;
  } else if (format === 'wrapped_obj') {
    const wrapped: Record<string, unknown> = {
      v: AGRI_TAMING_SAVE_VERSION,
      d: Math.max(1, Math.floor(agri.day)),
      p: JSON.parse(serialized),
    };
    if (bridgeMeta?.ld !== undefined) wrapped.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) wrapped.hd = bridgeMeta.hd;
    s.livingExpansion.rimworldAgri = wrapped;
  } else if (format === 'full_obj') {
    s.livingExpansion.rimworldAgri = agri;
  } else {
    const compact = JSON.parse(serialized) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) compact.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) compact.hd = bridgeMeta.hd;
    s.livingExpansion.rimworldAgri = compact;
  }
}

function readAgriFromState(s: AgriExpandedState): AgriTamingCaravanState {
  const raw = s.livingExpansion?.rimworldAgri;
  if (!raw) return createAgriTamingCaravanState({ seed: 6301, day: s.day });
  if (typeof raw === 'object' && !Array.isArray(raw) && 'p' in (raw as Record<string, unknown>)) {
    return deserializeAgriTamingFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeAgriTamingFromSave(raw);
}

function makeWave63Colony(
  seed = 630301,
  opts: {
    day?: number;
    adults?: number;
    rawFood?: number;
    meal?: number;
    silver?: number;
    wood?: number;
    steel?: number;
    medicine?: number;
    growSkill?: number;
    socialSkill?: number;
    enableAutopilot?: boolean;
    bareEarly?: boolean;
  } = {},
): AgriExpandedState {
  const s = runWithClock({ rng: seed, sequence: 163000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 63 Frontier ${seed}`,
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
  ) as AgriExpandedState;

  const targetAdults = opts.adults ?? 4;
  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, targetAdults);
  while (crew.length < targetAdults) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(28 + crew.length, 21, crew.length, 'rifle', used));
  }
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 14);

  const growSkill = opts.growSkill ?? 11;
  const socialSkill = opts.socialSkill ?? 10;
  for (let i = 0; i < crew.length; i++) {
    crew[i].x = lx - 3 + (i % 5);
    crew[i].y = ly + 3 + Math.floor(i / 5);
    crew[i].weapon = 'rifle';
    crew[i].age = 26 + i * 3;
    crew[i].isYouth = false;
    crew[i].hp = crew[i].maxHp;
    crew[i].food = 90;
    crew[i].rest = 90;
    crew[i].joy = 78;
    crew[i].mood = 76;
    crew[i].thoughts = [];
    crew[i].downed = false;
    crew[i].drafted = false;
    crew[i].bleeding = 0;
    crew[i].mentalBreakUntil = 0;
    crew[i].gearLocked = false;
    crew[i].job = { type: 'idle', label: 'Idle' };
    crew[i].skills.shooting = 9;
    crew[i].skills.melee = 7;
    crew[i].skills.construction = 9;
    crew[i].skills.growing = i === 0 ? growSkill : Math.max(4, growSkill - 2);
    crew[i].skills.mining = 8;
    crew[i].skills.intellectual = 9;
    crew[i].skills.medical = 8;
    crew[i].origin = {
      version: 1,
      profession: 'Frontier Steward',
      ambition: 'Build a thriving settlement',
      limitation: 'Cautious on long trails',
      reason: 'Sought fertile valleys',
      socialSkill: i === 0 ? socialSkill : Math.max(4, socialSkill - 2),
    };
    crew[i].roles = {
      builder: true,
      cook: true,
      grower: true,
      hauler: true,
      miner: true,
      doctor: i === 0,
      researcher: true,
      warden: true,
    };
    crew[i].priorities = {
      builder: 1,
      cook: 2,
      grower: 1,
      miner: 1,
      researcher: 2,
      doctor: i === 0 ? 1 : 2,
      hauler: 2,
      hunter: 3,
    };
  }
  s.pawns = crew;

  s.day = opts.day ?? 12;
  s.hour = 12;
  s.gameTime = s.day * 600;
  s.weather = { type: 'clear', endsAt: s.gameTime + 10000 };
  s.season = 'summer';
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.shipLaunch = { ...s.shipLaunch, active: false };
  s.resources.wood = opts.wood ?? 240;
  s.resources.steel = opts.steel ?? 220;
  s.resources.stone = 80;
  s.resources.raw_food = opts.rawFood ?? 60;
  s.resources.meal = opts.meal ?? 45;
  s.resources.silver = opts.silver ?? 280;
  s.resources.medicine = opts.medicine ?? 10;
  s.resources.component = 10;
  s.resources.chemfuel = 16;

  if (!opts.bareEarly) {
    placeStructure(s, lx - 2, ly - 1, 'stove');
    placeStructure(s, lx + 2, ly - 1, 'research_bench');
    placeStructure(s, lx + 4, ly - 1, 'solar_panel');
    for (const dx of [-4, -3]) {
      const t1 = s.tiles[ly + 5]?.[lx + dx];
      if (t1) {
        t1.terrain = 'soil';
        t1.structure = null;
        t1.natural = 'tree';
        t1.naturalHp = 35;
        t1.designation = 'chop';
      }
    }
    for (const dx of [-5, -6]) {
      const r1 = s.tiles[ly + 5]?.[lx + dx];
      if (r1) {
        r1.terrain = 'soil';
        r1.structure = null;
        r1.natural = 'rock';
        r1.naturalHp = 40;
        r1.designation = 'mine';
      }
    }
  }

  for (let y = 0; y < s.tiles.length; y++) {
    for (let x = 0; x < s.tiles[y].length; x++) {
      s.tiles[y][x].blueprint = null;
      s.tiles[y][x].fire = 0;
    }
  }

  markGridDirty(s);
  if (opts.enableAutopilot !== false) {
    activateAutopilot(s, 'balanced');
    startHandsFree(s);
  }
  return s;
}

export async function runWave63AutoLlmAgriCaravanTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave63AutoLlmAgriCaravan]: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Static Architecture, Purity & Guardrail Audit
  // =========================================================================
  const autoIndustrySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
    'utf8',
  );
  const adviserSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/game/ai/adviser.ts'),
    'utf8',
  );
  const testSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'tests/wave63AutoLlmAgriCaravan.test.ts'),
    'utf8',
  );

  const nonSeededRngRe = new RegExp('Math\\.' + 'random\\s*\\(');
  const bridgeImportRe = new RegExp('import[^;]*liveRuntime' + 'Bridge');

  assert(
    autoIndustrySrc.includes("from './systems/rimworldAgriTamingCaravans'"),
    'autoIndustry.ts imports pure helpers directly from rimworldAgriTamingCaravans.ts',
  );
  assert(
    adviserSrc.includes("from '../systems/rimworldAgriTamingCaravans'"),
    'adviser.ts imports pure helpers directly from rimworldAgriTamingCaravans.ts',
  );
  assert(!bridgeImportRe.test(autoIndustrySrc), 'autoIndustry.ts has ZERO liveRuntimeBridge imports');
  assert(!bridgeImportRe.test(adviserSrc), 'adviser.ts has ZERO liveRuntimeBridge imports');
  assert(!nonSeededRngRe.test(autoIndustrySrc), 'autoIndustry.ts has ZERO non-seeded RNG calls');
  assert(!nonSeededRngRe.test(adviserSrc), 'adviser.ts has ZERO non-seeded RNG calls');
  assert(!nonSeededRngRe.test(testSrc), 'wave63AutoLlmAgriCaravan.test.ts has ZERO non-seeded RNG calls');
  assert(!testSrc.includes('fileURLTo' + 'Path('), 'test avoids fileURLToPath');
  assert(
    autoIndustrySrc.includes('stepAutopilotAgriCaravanCare(s)'),
    'stepAutopilotAgriCaravanCare(s) is wired cleanly into stepAutoIndustry(s)',
  );
  assert(
    autoIndustrySrc.includes('blightQuarantineCooldown.delete(s)') &&
      autoIndustrySrc.includes('animalTrainCooldown.delete(s)') &&
      autoIndustrySrc.includes('questCaravanCooldown.delete(s)'),
    'releaseIndustry(s) clears all 3 Wave 63 WeakMap cooldowns cleanly',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('quarantine_crop_blight') &&
      ALLOWED_LEADER_VOTE_KEYS.has('train_colony_animal') &&
      ALLOWED_LEADER_VOTE_KEYS.has('dispatch_quest_caravan'),
    'ALLOWED_LEADER_VOTE_KEYS includes all 3 Wave 63 Leader-only directives',
  );
  assert(
    adviserSrc.includes(
      'Crew model may only return tactical choice, reason, and optional crew_speech. Local AI continues.',
    ),
    'Suite 149 exact Crew isolation error substring preserved',
  );
  assert(
    adviserSrc.includes('never emit colony-wide district or quota directives'),
    'Suite 149 exact Crew instruction substring preserved',
  );

  // =========================================================================
  // 2. Autopilot Day 1-7 Isolation & Suite 61 / 64 / 106 / 110 / Raid Shields
  // =========================================================================
  assert(AUTO_AGRI_CARAVAN_MIN_DAY === 8, 'AUTO_AGRI_CARAVAN_MIN_DAY is 8');
  assert(AUTO_ANIMAL_TRAIN_MIN_DAY === 10, 'AUTO_ANIMAL_TRAIN_MIN_DAY is 10');
  assert(AUTO_ANIMAL_TRAIN_MIN_RAW_FOOD === 30, 'AUTO_ANIMAL_TRAIN_MIN_RAW_FOOD is 30');
  assert(AUTO_QUEST_CARAVAN_MIN_DAY === 12, 'AUTO_QUEST_CARAVAN_MIN_DAY is 12');
  assert(AUTO_QUEST_CARAVAN_MIN_MEALS === 24, 'AUTO_QUEST_CARAVAN_MIN_MEALS is 24');
  assert(AUTO_QUEST_CARAVAN_MIN_SILVER === 80, 'AUTO_QUEST_CARAVAN_MIN_SILVER is 80');
  assert(AUTO_QUEST_CARAVAN_MIN_ADULTS === 4, 'AUTO_QUEST_CARAVAN_MIN_ADULTS is 4');

  // Day 7 zero-touch isolation even with blighted plot, untrained husky, and open quest
  const d7 = makeWave63Colony(630302, { day: 7, rawFood: 80, meal: 50, silver: 300 });
  let d7Agri = createAgriTamingCaravanState({
    seed: 6302,
    day: 7,
    plots: [{ id: 'rice-1', name: 'East Rice Field', cropId: 'rice', soilType: 'rich_soil', totalTiles: 16, growthProgress: 0.65 }],
    animals: [{ id: 'an-h1', name: 'Barnaby', speciesId: 'husky' }],
    quests: [{ id: 'q-pt1', questType: 'peace_talks', distanceTiles: 5, expiryDays: 10 }],
  });
  d7Agri = triggerCropBlight(d7Agri, { plotId: 'rice-1', initialBlightedPct: 24, force: true }).state;
  seedAgriOnState(d7, d7Agri);
  const d7Snap = JSON.stringify(d7);
  const d7Res = stepAutopilotAgriCaravanCare(d7);
  assert(!d7Res.acted && d7Res.reason === 'day_gate', `Day 7 strictly blocked (got ${d7Res.reason})`);
  assert(d7Snap === JSON.stringify(d7), 'Day 1-7 performs ZERO state/resource mutation');

  // Absent rimworldAgri state on Day 12 returns cleanly with zero mutation
  const noAgriSt = makeWave63Colony(630303, { day: 12 });
  const noAgriSnap = JSON.stringify(noAgriSt);
  const noAgriRes = stepAutopilotAgriCaravanCare(noAgriSt);
  assert(!noAgriRes.acted && noAgriRes.reason === 'no_agri_state', 'Absent rimworldAgri returns no_agri_state');
  assert(noAgriSnap === JSON.stringify(noAgriSt), 'Absent rimworldAgri performs zero mutation');

  // Game Over / Victory blocked
  const endedSt = makeWave63Colony(630304, { day: 12 });
  seedAgriOnState(endedSt, d7Agri);
  endedSt.gameOver = true;
  assert(stepAutopilotAgriCaravanCare(endedSt).reason === 'game_ended', 'gameOver blocks autopilot agri/caravan care');
  endedSt.gameOver = false;
  endedSt.victory = true;
  assert(stepAutopilotAgriCaravanCare(endedSt).reason === 'game_ended', 'victory blocks autopilot agri/caravan care');

  // Suite 64 Manual silence (Autopilot disabled & paused industry)
  const manualSt = makeWave63Colony(630305, { day: 12, enableAutopilot: false });
  seedAgriOnState(manualSt, d7Agri);
  const manSnap = JSON.stringify(manualSt);
  const manRes = stepAutopilotAgriCaravanCare(manualSt);
  assert(!manRes.acted && manRes.reason === 'not_permitted', 'Suite 64: manual mode blocks autopilot agri/caravan');
  assert(manSnap === JSON.stringify(manualSt), 'Suite 64: manual mode performs zero mutation');

  const pausedSt = makeWave63Colony(630306, { day: 12 });
  seedAgriOnState(pausedSt, d7Agri);
  setIndustryPaused(pausedSt, true);
  assert(stepAutopilotAgriCaravanCare(pausedSt).reason === 'not_permitted', 'Paused industry blocks autopilot agri/caravan');

  // Suite 61 trader-care shield
  const careSt = makeWave63Colony(630307, { day: 12 });
  seedAgriOnState(careSt, d7Agri);
  careSt.care = {
    active: true,
    visitorId: 'trader-w63',
    startedAt: careSt.gameTime,
    until: careSt.gameTime + 120,
  } as unknown as GameState['care'];
  const careRes = stepAutopilotAgriCaravanCare(careSt);
  assert(!careRes.acted && careRes.reason === 'care_active', 'Suite 61: trader care blocks autopilot agri/caravan');

  // Active Raid shields (s.defense, live raider pawn, active strategic siege)
  const raidDefSt = makeWave63Colony(630308, { day: 12 });
  seedAgriOnState(raidDefSt, d7Agri);
  raidDefSt.defense = { active: true, startedAt: raidDefSt.gameTime } as unknown as GameState['defense'];
  assert(stepAutopilotAgriCaravanCare(raidDefSt).reason === 'active_raid', 'Active s.defense raid blocks autopilot agri/caravan');

  const raidPawnSt = makeWave63Colony(630309, { day: 12 });
  seedAgriOnState(raidPawnSt, d7Agri);
  const raiderPawn = { ...raidPawnSt.pawns[0], id: 'raider-1', name: 'Ash Marauder', faction: 'raider' as const, fleeing: false };
  raidPawnSt.pawns.push(raiderPawn);
  assert(stepAutopilotAgriCaravanCare(raidPawnSt).reason === 'active_raid', 'Living raider at camp blocks autopilot agri/caravan');

  const siegeRaidSt = makeWave63Colony(630310, { day: 12 });
  seedAgriOnState(siegeRaidSt, d7Agri);
  const siegeObj = createInitialStrategicSiegeState(6310, 12);
  launchStrategicRaid(siegeObj, {
    colonyDay: 12,
    colonyWealth: 12000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: {
      width: siegeRaidSt.width,
      height: siegeRaidSt.height,
      colonyCenter: { x: 24, y: 24 },
      walls: [],
      turrets: [],
      interiorTargets: [],
    },
  });
  siegeRaidSt.livingExpansion!.strategicSiege = serializeStrategicSiegeState(siegeObj);
  assert(stepAutopilotAgriCaravanCare(siegeRaidSt).reason === 'active_raid', 'Active strategic siege raid blocks autopilot agri/caravan');

  // Active fire shield (unsafe)
  const fireSt = makeWave63Colony(630311, { day: 12 });
  seedAgriOnState(fireSt, d7Agri);
  fireSt.tiles[20][20].fire = 0.9;
  markGridDirty(fireSt);
  assert(stepAutopilotAgriCaravanCare(fireSt).reason === 'unsafe', 'Active fire blocks autopilot agri/caravan');

  // Suite 106/110/358/364 weaponQueue shield (blocks training & caravans, preserves Priority 1 urgent blight quarantine!)
  const wqSt = makeWave63Colony(630312, { day: 14, rawFood: 80, meal: 50, silver: 240 });
  if (wqSt.landing) {
    placeStructure(wqSt, wqSt.landing.x + 1, wqSt.landing.y, 'forge');
    markGridDirty(wqSt);
  }
  const wqAgriClean = createAgriTamingCaravanState({
    seed: 6312,
    day: 14,
    animals: [{ id: 'an-m1', name: 'Bramble', speciesId: 'muffalo' }],
    quests: [{ id: 'q-pt2', questType: 'peace_talks', distanceTiles: 5, expiryDays: 10 }],
  });
  seedAgriOnState(wqSt, wqAgriClean);
  const wqOk = queueWeapon(wqSt, 'bow');
  assert(wqOk && weaponQueue(wqSt).length > 0, 'Weapon queued for Suite 110 weaponQueue shield check');
  const wqRawBefore = wqSt.resources.raw_food;
  const wqMealBefore = wqSt.resources.meal;
  const wqSilverBefore = wqSt.resources.silver;
  const wqRes = stepAutopilotAgriCaravanCare(wqSt);
  assert(
    !wqRes.acted && wqRes.reason === 'weapon_queue_shield',
    `Suite 110: weaponQueue shields Animal Training & Quest Caravans (got ${wqRes.reason})`,
  );
  assert(
    wqSt.resources.raw_food === wqRawBefore &&
      wqSt.resources.meal === wqMealBefore &&
      wqSt.resources.silver === wqSilverBefore,
    'weaponQueue shield spends ZERO Raw Food, Meals, or Silver',
  );

  // Urgent Priority 1 blight quarantine STILL saves crops even while weaponQueue is active (0 material cost)
  let wqAgriBlight = registerCropPlot(wqAgriClean, {
    id: 'corn-wq',
    name: 'South Corn Field',
    cropId: 'corn',
    soilType: 'rich_soil',
    totalTiles: 16,
    growthProgress: 0.7,
  }).state;
  wqAgriBlight = triggerCropBlight(wqAgriBlight, { plotId: 'corn-wq', initialBlightedPct: 20, force: true }).state;
  seedAgriOnState(wqSt, wqAgriBlight);
  const wqBlightRes = stepAutopilotAgriCaravanCare(wqSt);
  assert(
    wqBlightRes.acted && wqBlightRes.kind === 'blight_quarantine' && wqSt.resources.raw_food === wqRawBefore,
    'Priority 1 urgent blight quarantine still protects fields during weaponQueue with zero resource cost',
  );

  // =========================================================================
  // 3. Autopilot Priority 1 (Day 8+): Urgent Crop Blight Quarantine
  // =========================================================================
  const blightSt = makeWave63Colony(630313, { day: 8, rawFood: 40, meal: 30 });
  let bAgri = createAgriTamingCaravanState({
    seed: 6313,
    day: 8,
    plots: [
      { id: 'plot-low', name: 'North Potato Patch', cropId: 'potato', soilType: 'normal_soil', totalTiles: 16, growthProgress: 0.5 },
      { id: 'plot-high', name: 'River Rice Terrace', cropId: 'rice', soilType: 'rich_soil', totalTiles: 20, growthProgress: 0.8 },
    ],
  });
  bAgri = triggerCropBlight(bAgri, { plotId: 'plot-low', initialBlightedPct: 14, force: true }).state;
  bAgri = triggerCropBlight(bAgri, { plotId: 'plot-high', initialBlightedPct: 32, force: true }).state;
  seedAgriOnState(blightSt, bAgri, 'compact_obj', { ld: 8, hd: 5 });

  const bRawPre = blightSt.resources.raw_food;
  const bMealPre = blightSt.resources.meal;
  const bRes1 = stepAutopilotAgriCaravanCare(blightSt);
  assert(bRes1.acted && bRes1.kind === 'blight_quarantine', 'Day 8 blight quarantine executes immediately');
  assert(bRes1.plotId === 'plot-high', `Most severely blighted plot quarantined first (got ${bRes1.plotId})`);
  assert((bRes1.tilesDestroyed ?? 0) > 0 && (bRes1.remainingIntactRatio ?? 1) < 1, 'Infected crop tiles genuinely destroyed');
  assert(
    blightSt.resources.raw_food === bRawPre && blightSt.resources.meal === bMealPre,
    'ZERO free harvest granted from cutting blighted crops',
  );
  assert(Boolean(bRes1.note) && !RAW_SNAKE_CASE_RE.test(bRes1.note!), `Plain-English quarantine note (${bRes1.note})`);
  const savedBlightObj = blightSt.livingExpansion?.rimworldAgri as Record<string, unknown>;
  assert(utf8Bytes(savedBlightObj) <= 900, `Compact rimworldAgri <= 900 B (got ${utf8Bytes(savedBlightObj)} B)`);
  assert(savedBlightObj.ld === 8 && savedBlightObj.hd === 5, 'Bridge metadata ld/hd preserved across blight quarantine');

  // Cooldown enforced, then second plot quarantined after cooldown
  const bCd = stepAutopilotAgriCaravanCare(blightSt);
  assert(!bCd.acted && bCd.reason === 'cooldown', `Blight quarantine cooldown enforced (${AUTO_BLIGHT_QUARANTINE_COOLDOWN_SEC}s)`);
  blightSt.gameTime += AUTO_BLIGHT_QUARANTINE_COOLDOWN_SEC + 1;
  const bRes2 = stepAutopilotAgriCaravanCare(blightSt);
  assert(bRes2.acted && bRes2.plotId === 'plot-low', 'Second blighted plot quarantined cleanly after cooldown');
  assert(
    readAgriFromState(blightSt).plots.every(p => p.blightedPct === 0),
    'All plots reach 0% blight after quarantine',
  );

  // Multi-day blight survival proof: Autopilot saves field vs unquarantined +18%/day wipeout (zero blight nerfs!)
  const blightAuto = makeWave63Colony(630314, { day: 9 });
  let autoPlotState = createAgriTamingCaravanState({
    seed: 6314,
    day: 9,
    plots: [{ id: 'corn-1', name: 'Valley Corn', cropId: 'corn', soilType: 'rich_soil', totalTiles: 20, growthProgress: 0.65 }],
  });
  autoPlotState = triggerCropBlight(autoPlotState, { plotId: 'corn-1', initialBlightedPct: 20, force: true }).state;
  let unquarantinedCtrl = deserializeAgriTamingFromSave(serializeAgriTamingForSave(autoPlotState));
  seedAgriOnState(blightAuto, autoPlotState);
  stepAutopilotAgriCaravanCare(blightAuto);
  let savedPlotState = readAgriFromState(blightAuto);
  for (let d = 0; d < 5; d++) {
    savedPlotState = stepAgriTamingCaravanDaily(savedPlotState, { days: 1 }).state;
    unquarantinedCtrl = stepAgriTamingCaravanDaily(unquarantinedCtrl, { days: 1 }).state;
  }
  assert(
    savedPlotState.totalHarvests >= 1 && savedPlotState.stockpile.food > unquarantinedCtrl.stockpile.food,
    `Autopilot quarantine saves real harvest (${savedPlotState.stockpile.food} vs unquarantined ${unquarantinedCtrl.stockpile.food})`,
  );
  assert(
    unquarantinedCtrl.plots[0].growthProgress < 0.65 || unquarantinedCtrl.stockpile.food === 0,
    'Unquarantined +18%/day control blight genuinely ruins the harvest (zero blight nerfs)',
  );

  // Atomic rollback trap for Autopilot Priority 1
  const bTrap = makeWave63Colony(630315, { day: 9 });
  const bTrapInitial = JSON.parse(serializeAgriTamingForSave(autoPlotState));
  const bTrapContainer: Record<string, unknown> = {};
  Object.defineProperty(bTrapContainer, 'rimworldAgri', {
    configurable: true,
    enumerable: true,
    get: () => bTrapInitial,
    set: () => {
      throw new Error('simulated_blight_persist_fail');
    },
  });
  bTrap.livingExpansion = bTrapContainer;
  const bTrapRes = stepAutopilotAgriCaravanCare(bTrap);
  assert(!bTrapRes.acted && bTrapRes.reason === 'persist_failed_rollback', 'Autopilot blight quarantine rolls back cleanly on persist error');

  // =========================================================================
  // 4. Autopilot Priority 2 (Day 10+, raw_food >= 30): Animal Training Maintenance
  // =========================================================================
  // Day 9 blocked
  const tDay9 = makeWave63Colony(630316, { day: AUTO_ANIMAL_TRAIN_MIN_DAY - 1, rawFood: 60 });
  const tBaseAgri = createAgriTamingCaravanState({
    seed: 6316,
    day: 9,
    animals: [{ id: 'an-h1', name: 'Rex', speciesId: 'husky' }],
  });
  seedAgriOnState(tDay9, tBaseAgri);
  assert(!stepAutopilotAgriCaravanCare(tDay9).acted && tDay9.resources.raw_food === 60, 'Day 9 strictly blocks autonomous animal training');

  // raw_food === 29 (< 30) blocked with zero deduction
  const tLowFood = makeWave63Colony(630317, { day: 10, rawFood: AUTO_ANIMAL_TRAIN_MIN_RAW_FOOD - 1 });
  seedAgriOnState(tLowFood, tBaseAgri);
  assert(
    !stepAutopilotAgriCaravanCare(tLowFood).acted && tLowFood.resources.raw_food === AUTO_ANIMAL_TRAIN_MIN_RAW_FOOD - 1,
    'raw_food < 30 blocks autonomous animal training with ZERO food spent',
  );

  // Insufficient handler skill for Warg (needs Handling 8, crew has 5) blocked with zero deduction
  const tLowSkill = makeWave63Colony(630318, { day: 10, rawFood: 60, growSkill: 5, socialSkill: 5 });
  const wargAgri = createAgriTamingCaravanState({
    seed: 6318,
    day: 10,
    animals: [{ id: 'an-w1', name: 'Fenrir', speciesId: 'warg' }],
  });
  seedAgriOnState(tLowSkill, wargAgri);
  assert(
    !stepAutopilotAgriCaravanCare(tLowSkill).acted && tLowSkill.resources.raw_food === 60,
    'Insufficient handler skill blocks Warg training with ZERO food spent',
  );

  // Priority ranking: decaying wildness animal prioritized ahead of fresh animal; Obedience -> Haul / Release Attack progression
  const tSt = makeWave63Colony(630319, { day: 11, rawFood: 70, growSkill: 16, socialSkill: 14 });
  const tMultiAgri = createAgriTamingCaravanState({
    seed: 6319,
    day: 11,
    animals: [
      { id: 'an-h1', name: 'Scout', speciesId: 'husky', training: { obedience: 0 } },
      { id: 'an-w1', name: 'Fang', speciesId: 'warg', training: { obedience: 3, release_attack: 1 } },
    ],
  });
  tMultiAgri.animals[1].trainingDecayProgress = 72; // High wildness decay on Warg!
  seedAgriOnState(tSt, tMultiAgri, 'compact_obj', { ld: 11, hd: 9 });

  const tRaw1 = tSt.resources.raw_food;
  const tRes1 = stepAutopilotAgriCaravanCare(tSt);
  assert(tRes1.acted && tRes1.kind === 'animal_train', 'Day 11 autonomous animal training executes');
  assert(tRes1.animalId === 'an-w1', `Decaying Warg prioritized first (got ${tRes1.animalId})`);
  assert(tRes1.trainingSkill === 'release_attack', `Obedient Warg trains Release Attack next (got ${tRes1.trainingSkill})`);
  assert(
    tRes1.rawFoodSpent === ANIMAL_SPECIES_CATALOG.warg.trainFoodCost &&
      tSt.resources.raw_food === tRaw1 - ANIMAL_SPECIES_CATALOG.warg.trainFoodCost,
    `Exact real Raw Food deducted (-${ANIMAL_SPECIES_CATALOG.warg.trainFoodCost})`,
  );
  assert(Boolean(tRes1.note) && !RAW_SNAKE_CASE_RE.test(tRes1.note!), `Plain-English training note (${tRes1.note})`);
  const savedTrainObj = tSt.livingExpansion?.rimworldAgri as Record<string, unknown>;
  assert(utf8Bytes(savedTrainObj) <= 900, `Post-train rimworldAgri <= 900 B (got ${utf8Bytes(savedTrainObj)} B)`);
  assert(savedTrainObj.ld === 11 && savedTrainObj.hd === 9, 'Bridge metadata ld/hd preserved across animal training');

  // Cooldown enforced & cleared by releaseIndustry
  const tCd = stepAutopilotAgriCaravanCare(tSt);
  assert(!tCd.acted && tCd.reason === 'cooldown', `Animal training cooldown enforced (${AUTO_ANIMAL_TRAIN_COOLDOWN_SEC}s)`);
  releaseIndustry(tSt);

  // Next call trains Husky in Obedience (prerequisite first!)
  const postTrain1 = readAgriFromState(tSt);
  // Make sure Warg has 0 decay so untrained Husky needing Obedience is picked cleanly
  postTrain1.animals[1].trainingDecayProgress = 0;
  postTrain1.animals[1].training.release_attack = ANIMAL_TRAINING_CATALOG.release_attack.stepsRequired;
  postTrain1.animals[1].training.rescue = ANIMAL_TRAINING_CATALOG.rescue.stepsRequired;
  postTrain1.animals[1].training.haul = ANIMAL_TRAINING_CATALOG.haul.stepsRequired;
  seedAgriOnState(tSt, postTrain1);
  const tRaw2 = tSt.resources.raw_food;
  const tRes2 = stepAutopilotAgriCaravanCare(tSt);
  assert(
    tRes2.acted && tRes2.animalId === 'an-h1' && tRes2.trainingSkill === 'obedience',
    `Untrained Husky drills Obedience first after releaseIndustry (got ${tRes2.animalId}/${tRes2.trainingSkill})`,
  );
  assert(
    tSt.resources.raw_food === tRaw2 - ANIMAL_SPECIES_CATALOG.husky.trainFoodCost,
    'Husky training deducted exact 2 real Raw Food',
  );

  // Obedient Husky advances Haul next!
  const postTrain2 = readAgriFromState(tSt);
  postTrain2.animals[0].training.obedience = ANIMAL_TRAINING_CATALOG.obedience.stepsRequired;
  seedAgriOnState(tSt, postTrain2);
  tSt.gameTime += AUTO_ANIMAL_TRAIN_COOLDOWN_SEC + 2;
  const tRes3 = stepAutopilotAgriCaravanCare(tSt);
  assert(
    tRes3.acted && tRes3.animalId === 'an-h1' && tRes3.trainingSkill === 'haul',
    `Obedient Husky advances Haul next (got ${tRes3.trainingSkill})`,
  );

  // Atomic rollback trap for Autopilot Priority 2
  const tTrap = makeWave63Colony(630320, { day: 11, rawFood: 60, growSkill: 14 });
  const tTrapInit = JSON.parse(serializeAgriTamingForSave(tBaseAgri));
  const tTrapContainer: Record<string, unknown> = {};
  Object.defineProperty(tTrapContainer, 'rimworldAgri', {
    configurable: true,
    enumerable: true,
    get: () => tTrapInit,
    set: () => {
      throw new Error('simulated_train_persist_fail');
    },
  });
  tTrap.livingExpansion = tTrapContainer;
  const tTrapRes = stepAutopilotAgriCaravanCare(tTrap);
  assert(
    !tTrapRes.acted && tTrapRes.reason === 'persist_failed_rollback' && tTrap.resources.raw_food === 60,
    'Autopilot animal training atomically rolls back Raw Food on persist error',
  );

  // =========================================================================
  // 5. Autopilot Priority 3 (Day 12+, meal >= 24, silver >= 80, adults >= 4): Autonomous Quest Caravans
  // =========================================================================
  const fullyTrainedPackAgri = (day: number, questType: 'item_stash' | 'peace_talks' | 'trade_request' | 'bandit_camp' = 'peace_talks') => {
    const base = createAgriTamingCaravanState({
      seed: 6321,
      day,
      stockpile: { muffalo_wool: 40 },
      animals: [
        {
          id: 'an-horse1',
          name: 'Comet',
          speciesId: 'horse',
          training: { obedience: 3, release_attack: 4, rescue: 5, haul: 6 },
        },
        {
          id: 'an-muf1',
          name: 'Bluebell',
          speciesId: 'muffalo',
          training: { obedience: 3, release_attack: 4, rescue: 5, haul: 6 },
        },
      ],
    });
    return spawnWorldQuest(base, {
      id: `q-${questType.slice(0, 4)}`,
      questType,
      distanceTiles: 5,
      expiryDays: 10,
      ...(questType === 'trade_request' ? { requiredGoodId: 'muffalo_wool' as const, requiredGoodQty: 20 } : {}),
    }).state;
  };

  // Gate checks: Day 11, meal 23, silver 79, adults 3, ineligible bandit_camp, no pack animals
  const cDay11 = makeWave63Colony(630321, { day: AUTO_QUEST_CARAVAN_MIN_DAY - 1, meal: 40, silver: 120, adults: 4 });
  seedAgriOnState(cDay11, fullyTrainedPackAgri(11));
  assert(!stepAutopilotAgriCaravanCare(cDay11).acted && cDay11.resources.meal === 40, 'Day 11 blocks autonomous quest caravan');

  const cLowMeal = makeWave63Colony(630322, { day: 12, meal: AUTO_QUEST_CARAVAN_MIN_MEALS - 1, silver: 120, adults: 4 });
  seedAgriOnState(cLowMeal, fullyTrainedPackAgri(12));
  assert(!stepAutopilotAgriCaravanCare(cLowMeal).acted && cLowMeal.resources.meal === AUTO_QUEST_CARAVAN_MIN_MEALS - 1, 'meal < 24 blocks autonomous quest caravan');

  const cLowSilver = makeWave63Colony(630323, { day: 12, meal: 40, silver: AUTO_QUEST_CARAVAN_MIN_SILVER - 1, adults: 4 });
  seedAgriOnState(cLowSilver, fullyTrainedPackAgri(12));
  assert(!stepAutopilotAgriCaravanCare(cLowSilver).acted && cLowSilver.resources.silver === AUTO_QUEST_CARAVAN_MIN_SILVER - 1, 'silver < 80 blocks autonomous quest caravan');

  const cFewAdults = makeWave63Colony(630324, { day: 12, meal: 40, silver: 120, adults: AUTO_QUEST_CARAVAN_MIN_ADULTS - 1 });
  seedAgriOnState(cFewAdults, fullyTrainedPackAgri(12));
  assert(!stepAutopilotAgriCaravanCare(cFewAdults).acted && cFewAdults.resources.meal === 40, 'living camp adults < 4 blocks autonomous quest caravan');

  const cBandit = makeWave63Colony(630325, { day: 12, meal: 40, silver: 120, adults: 4 });
  seedAgriOnState(cBandit, fullyTrainedPackAgri(12, 'bandit_camp'));
  assert(!stepAutopilotAgriCaravanCare(cBandit).acted, 'High-risk bandit_camp is NOT auto-dispatched by Autopilot');

  const cNoPack = makeWave63Colony(630326, { day: 12, meal: 40, silver: 120, adults: 4 });
  const huskyOnlyAgri = createAgriTamingCaravanState({
    seed: 6326,
    day: 12,
    animals: [{ id: 'an-h2', name: 'Biscuit', speciesId: 'husky', training: { obedience: 3, release_attack: 4, rescue: 5, haul: 6 } }],
    quests: [{ id: 'q-pt-np', questType: 'peace_talks', distanceTiles: 5, expiryDays: 10 }],
  });
  seedAgriOnState(cNoPack, huskyOnlyAgri);
  assert(!stepAutopilotAgriCaravanCare(cNoPack).acted, 'Requires available muffalo/horse pack animals for autonomous caravan');

  // Successful Day 12 autonomous pack-animal Peace Talks caravan (real Meals + Silver deducted, kg cap respected)
  const cOk = makeWave63Colony(630327, { day: 12, meal: 34, silver: 140, adults: 4 });
  seedAgriOnState(cOk, fullyTrainedPackAgri(12, 'peace_talks'), 'compact_obj', { ld: 12, hd: 10 });
  const cRes1 = stepAutopilotAgriCaravanCare(cOk);
  assert(cRes1.acted && cRes1.kind === 'quest_caravan', 'Day 12 autonomous pack-animal caravan dispatches cleanly');
  assert(cRes1.questType === 'peace_talks', `Dispatched toward Peace Talks quest (got ${cRes1.questType})`);
  assert((cRes1.packAnimalIds?.length ?? 0) === 2, 'Selected available Horse & Muffalo pack animals');
  assert(
    (cRes1.mealsSpent ?? 0) >= 6 &&
      cOk.resources.meal === 34 - (cRes1.mealsSpent ?? 0) &&
      cOk.resources.meal >= 12,
    `Deducted real trail Meals (${cRes1.mealsSpent}) while preserving >= 12 home reserve (left=${cOk.resources.meal})`,
  );
  assert(
    cRes1.silverSpent === AUTO_QUEST_CARAVAN_SILVER_COST &&
      cOk.resources.silver === 140 - AUTO_QUEST_CARAVAN_SILVER_COST,
    `Deducted real outfitting Silver (-${AUTO_QUEST_CARAVAN_SILVER_COST})`,
  );
  assert(
    (cRes1.totalCargoKg ?? 0) > 0 && (cRes1.totalCargoKg ?? 9999) <= (cRes1.maxCarryCapacityKg ?? 0),
    `Strictly within real kg carry cap (${cRes1.totalCargoKg}/${cRes1.maxCarryCapacityKg} kg)`,
  );
  assert(Boolean(cRes1.note) && !RAW_SNAKE_CASE_RE.test(cRes1.note!), `Plain-English caravan note (${cRes1.note})`);
  const savedCvObj = cOk.livingExpansion?.rimworldAgri as Record<string, unknown>;
  assert(utf8Bytes(savedCvObj) <= 900, `Post-caravan rimworldAgri <= 900 B (got ${utf8Bytes(savedCvObj)} B)`);
  assert(savedCvObj.ld === 12 && savedCvObj.hd === 10, 'Bridge metadata ld/hd preserved across caravan dispatch');

  // Active caravan blocks dispatching a second autonomous caravan (even after cooldown)
  cOk.gameTime += AUTO_QUEST_CARAVAN_COOLDOWN_SEC + 5;
  const cAfter1 = readAgriFromState(cOk);
  const cWithSecondQ = spawnWorldQuest(cAfter1, { id: 'q-stash2', questType: 'item_stash', distanceTiles: 5, expiryDays: 12 }).state;
  seedAgriOnState(cOk, cWithSecondQ);
  assert(!stepAutopilotAgriCaravanCare(cOk).acted, 'activeCaravans.length > 0 blocks second autonomous caravan');

  // Trade Request autonomous caravan deducts real muffalo_wool stockpile & skips unfunded requests!
  const cTrade = makeWave63Colony(630328, { day: 13, meal: 36, silver: 150, adults: 4 });
  const trAgri = fullyTrainedPackAgri(13, 'trade_request');
  trAgri.stockpile.muffalo_wool = 5; // Shortfall (< 20 required)
  seedAgriOnState(cTrade, trAgri);
  assert(!stepAutopilotAgriCaravanCare(cTrade).acted, 'Unfunded trade_request skipped with zero freebies');
  trAgri.stockpile.muffalo_wool = 28;
  seedAgriOnState(cTrade, trAgri);
  const cTradeRes = stepAutopilotAgriCaravanCare(cTrade);
  assert(cTradeRes.acted && cTradeRes.questType === 'trade_request', 'Funded trade_request caravan dispatches cleanly');
  assert(readAgriFromState(cTrade).stockpile.muffalo_wool === 8, 'Deducted exact 20 Muffalo Wool from stockpile (28 -> 8)');

  // End-to-end execution via stepAutoIndustry(s) for item_stash quest
  const cE2e = makeWave63Colony(630329, { day: 14, meal: 42, silver: 200, adults: 4 });
  seedAgriOnState(cE2e, fullyTrainedPackAgri(14, 'item_stash'));
  const mealPreE2e = cE2e.resources.meal;
  stepAutoIndustry(cE2e);
  assert(
    readAgriFromState(cE2e).caravans.length === 1 && cE2e.resources.meal < mealPreE2e,
    'stepAutoIndustry(s) executes stepAutopilotAgriCaravanCare(s) end-to-end for Item Stash caravan',
  );

  // Atomic rollback trap for Autopilot Priority 3
  const cTrap = makeWave63Colony(630330, { day: 14, meal: 40, silver: 180, adults: 4 });
  const cTrapInit = JSON.parse(serializeAgriTamingForSave(fullyTrainedPackAgri(14, 'peace_talks')));
  const cTrapContainer: Record<string, unknown> = {};
  Object.defineProperty(cTrapContainer, 'rimworldAgri', {
    configurable: true,
    enumerable: true,
    get: () => cTrapInit,
    set: () => {
      throw new Error('simulated_caravan_persist_fail');
    },
  });
  cTrap.livingExpansion = cTrapContainer;
  const cTrapRes = stepAutopilotAgriCaravanCare(cTrap);
  assert(
    !cTrapRes.acted &&
      cTrapRes.reason === 'persist_failed_rollback' &&
      cTrap.resources.meal === 40 &&
      cTrap.resources.silver === 180,
    'Autopilot quest caravan atomically rolls back Meals & Silver on persist error',
  );

  // =========================================================================
  // 6. Leader LLM Read-Only Telemetry (civ.agriCaravan) & <=1600/<=1650 Budgets
  // =========================================================================
  // 6A. Day 1-7 strictly omits civ.agriCaravan even when seeded
  const day7Tel = makeWave63Colony(630331, { day: 7, bareEarly: true });
  seedAgriOnState(day7Tel, d7Agri);
  const day7TelBefore = JSON.stringify(day7Tel);
  const day7Brief = buildColonyBrief(day7Tel);
  const day7Json = JSON.stringify(day7Brief);
  assert(day7Brief.civ.agriCaravan === undefined, 'Day 1-7 strictly omits civ.agriCaravan');
  assert(day7Json.length <= 1600, `Day 7 brief stays <= 1600 chars (got ${day7Json.length})`);
  assert(day7TelBefore === JSON.stringify(day7Tel), 'Suite 108: Day 7 brief causes ZERO state mutation');
  for (const p of day7Tel.pawns) {
    assert(!day7Json.includes(p.name), `Zero PII: Day 7 brief never leaks name "${p.name}"`);
  }

  // 6B. Day 10 all-zero/calm rimworldAgri omits civ.agriCaravan
  const day10Zero = makeWave63Colony(630332, { day: 10, bareEarly: true });
  seedAgriOnState(day10Zero, createAgriTamingCaravanState({ seed: 6332, day: 10 }));
  const day10ZeroBrief = buildColonyBrief(day10Zero);
  assert(day10ZeroBrief.civ.agriCaravan === undefined, 'Day 10 all-zero/calm agri state omits civ.agriCaravan');
  assert(
    JSON.stringify(day10ZeroBrief).length <= 1600,
    `Day 10 calm brief <= 1600 chars (got ${JSON.stringify(day10ZeroBrief).length})`,
  );

  // 6C. All 4 wire formats decode exact civ.agriCaravan with ZERO state mutation (Suite 108)
  for (const fmt of ['compact_obj', 'wrapped_obj', 'string', 'full_obj'] as const) {
    const st = makeWave63Colony(630333, { day: 14 });
    let richAgri = createAgriTamingCaravanState({
      seed: 6333,
      day: 14,
      plots: [{ id: 'p-r1', name: 'East Rice', cropId: 'rice', soilType: 'rich_soil', totalTiles: 16 }],
      animals: [
        { id: 'a-1', name: 'Luna', speciesId: 'husky', bondedColonistId: st.pawns[0].id, bondedColonistName: st.pawns[0].name },
        { id: 'a-2', name: 'Bramble', speciesId: 'muffalo' },
      ],
      quests: [
        { id: 'q-1', questType: 'peace_talks', distanceTiles: 5, expiryDays: 10 },
        { id: 'q-2', questType: 'item_stash', distanceTiles: 6, expiryDays: 12 },
      ],
    });
    richAgri = triggerCropBlight(richAgri, { plotId: 'p-r1', initialBlightedPct: 22, force: true }).state;
    richAgri = triggerClimateHazard(richAgri, { hazardId: 'heat_wave', durationDays: 3 }).state;
    richAgri = triggerClimateHazard(richAgri, { hazardId: 'toxic_fallout', durationDays: 4 }).state;
    seedAgriOnState(st, richAgri, fmt);
    const snap = JSON.stringify(st);
    const ctx = adviserContext(st);
    assert(snap === JSON.stringify(st), `Suite 108: read-only agri decode (${fmt}) performs ZERO mutation`);
    assert(
      ctx.agriCaravan?.blighted === 1 &&
        ctx.agriCaravan?.hazard === 'toxic_fallout' &&
        ctx.agriCaravan?.tamed === 2 &&
        ctx.agriCaravan?.bonded === 1 &&
        ctx.agriCaravan?.caravans === 0 &&
        ctx.agriCaravan?.quests === 2,
      `Wire format "${fmt}" decodes exact civ.agriCaravan (${JSON.stringify(ctx.agriCaravan)})`,
    );
  }

  // 6D. Max-Stress Late-Game Brief <= 1650 chars, zero mutation, zero PII/secret leaks
  const stressSecret = 'sk-proj-Wave63SecretAgriToken884422';
  const stress = makeWave63Colony(630334, {
    day: 26,
    wood: 500,
    steel: 500,
    rawFood: 140,
    meal: 120,
    silver: 900,
    medicine: 20,
  });
  stress.colonyName = `Citadel ${stressSecret}`;
  const slx = stress.landing?.x ?? 24;
  const sly = stress.landing?.y ?? 24;
  placeStructure(stress, slx + 1, sly + 1, 'xeno_forge');
  placeStructure(stress, slx + 2, sly + 1, 'zero_point_gen');
  placeStructure(stress, slx + 3, sly + 1, 'school_desk');
  markGridDirty(stress);

  registerAutonomousCity(stress, {
    cityId: 'echo_w63_city_1',
    cityName: 'Dawnwatch',
    factionId: 'traders',
    leader: { id: 'off_w63_1', name: 'Mayor Lin', title: 'mayor', trait: 'mercantile', approval: 86, tenureDays: 14 },
    council: [],
    policy: 'open_trade',
    isEchoOrigin: true,
    population: 18,
    reserves: { meals: 90, steel: 160, wood: 180, silver: 290 },
    officialRelations: { colony_home: 55 },
    treaties: ['mutual_trade_pact'],
  });
  stepRegionalMarketCycle(stress);
  generateArtisanContract(stress, { force: true });
  awardFrontierRelic(stress, 'archon_solar_lens');

  const w31Court = createInitialNorlandCourtCombatState();
  w31Court.mandates.push(issueStewardMandate(stress.pawns[0].id, 3, 20));
  const w31Horses = spawnWildHorses([], 26, 6334, 2);
  const w31Gov = { ...createInitialGovernmentState({ lastStepDay: 26 }), dictatorshipDrift: 38 };
  const w31Pets = createMayorPetsCivState();
  w31Pets.pets = adoptCompanionPet(w31Pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stress.pawns[0].id,
    bondedMasterName: stress.pawns[0].name,
    day: 26,
    seed: 6334,
  }).pets;
  attachWave31AdviserState(stress, { horses: w31Horses, norland: w31Court, government: w31Gov, mayorPets: w31Pets });

  const em = createInitialEmergentSandboxState(6334);
  em.aiSchism.stage = 'civic_proposal';
  em.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(em, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(em, {
    id: 'nem-w63',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(em, nem.returnDay);
  attachWave33EmergentState(stress, em);

  let fed = createInitialFederationState({
    seed: 6334,
    day: 26,
    charterName: 'Frontier Union',
    homeName: 'Home',
    homePopulation: 4,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  fed = addFederationMember(fed, { id: 'east_haven', name: 'East Haven', population: 8, garrisonPower: 60, loyalty: 40 }).state;
  attachWave35FederationState(stress, fed);

  let orb = createInitialCommsOrbitalPodsState({ seed: 6334, day: 26 });
  const orbPool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  orb = buildCommsStructure(orb, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: orbPool,
    unlockedTechs: ['electricity', 'transport_pods'],
  }).state;
  orb = generateOrbitalTradeShip(orb, 26).state;
  attachWave38OrbitalState(stress, orb);

  let anom = createInitialAnomalyOdysseyState({ seed: 6334, day: 26 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500 };
  anom = awakenVoidMonolith(anom, { day: 26, resources: anomPool }).state;
  anom = buildContainmentCell(anom, { x: 12, y: 12, resources: anomPool }).state;
  anom = captureAnomalyEntity(anom, { entityId: 'sightstealer', cellId: anom.cells[0].id, day: 26, resources: anomPool }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = refuelGravship(anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stress, anom);
  attachWave40HelperMechs(stress, [{ id: 'm1', kind: 'lifter', active: true, builtDay: 20 }]);

  const siege = createInitialStrategicSiegeState(6334, 26);
  launchStrategicRaid(siege, {
    colonyDay: 26,
    colonyWealth: 20000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: { width: stress.width, height: stress.height, colonyCenter: { x: 24, y: 24 }, walls: [], turrets: [], interiorTargets: [] },
  });
  attachWave41StrategicSiegeState(stress, siege);

  const off = createOffworldMigrationState(6334, 26);
  foundDaughterColony(off, {
    day: 20,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_f1', name: 'Rowan Vance', isAdult: true }],
    supplies: createColonySupplyPool({ wood: 500, steel: 300, meal: 100, silver: 500 }),
  });
  const geo = createRivalGeopoliticsState(6334, 26);
  const town = createLivingTownMemoirsState(6334, 26, 'summer');
  hostTownFestival(town, 'summer_solstice_games', createTownFestivalSupplyPool({ meal: 40, wood: 80, silver: 120 }), {
    day: 26,
    season: 'summer',
    participants: stress.pawns.map(p => ({ id: p.id, name: p.name })),
    colonyPopulation: stress.pawns.length,
    colonyName: stress.colonyName,
  });
  const sMed = createRimworldMedicalQualityState(6334, 26, stress.colonyName);
  triggerDiseaseOutbreak(sMed, { colonistId: stress.pawns[0].id, colonistName: stress.pawns[0].name, diseaseId: 'plague', day: 26 });
  let sMood = createRimworldMoodMentalState({ seed: 6334, day: 26, colonists: stress.pawns.map(p => ({ id: p.id, name: p.name })) });
  sMood = registerColonyRoom(sMood, { id: 'r1', name: 'Hall', role: 'dining_room', area: 32, wealth: 4000, beauty: 8, cleanliness: 0.4 }).state;
  let sAgri = fullyTrainedPackAgri(26, 'item_stash');
  sAgri = registerCropPlot(sAgri, { id: 'p-s1', name: 'Hydro Rice', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 16, roofed: true, powered: true, sunLampActive: true }).state;
  sAgri = triggerCropBlight(sAgri, { plotId: 'p-s1', initialBlightedPct: 18, force: true }).state;
  sAgri = triggerClimateHazard(sAgri, { hazardId: 'volcanic_winter', durationDays: 6 }).state;

  stress.livingExpansion = {
    ...(stress.livingExpansion ?? {}),
    offworld: { v: OFFWORLD_MIGRATION_SAVE_VERSION, d: 26, p: JSON.parse(serializeOffworldMigration(off)) },
    rivalGeopolitics: { v: RIVAL_GEOPOLITICS_SAVE_VERSION, d: 26, p: JSON.parse(serializeRivalGeopolitics(geo)) },
    townMemoirs: { v: LIVING_TOWN_MEMOIRS_SAVE_VERSION, d: 26, p: JSON.parse(serializeLivingTownMemoirs(town)) },
    rimworldMedQual: JSON.parse(serializeMedicalQualityForSave(sMed)),
    rimworldMoodMental: JSON.parse(serializeMoodMentalForSave(sMood)),
    rimworldAgri: JSON.parse(serializeAgriTamingForSave(sAgri)),
  };

  const stressBefore = JSON.stringify(stress);
  const stressBrief = buildColonyBrief(stress);
  const stressJson = JSON.stringify(stressBrief);
  assert(stressJson.length <= 1650, `Max-stress late-game brief STRICTLY <= 1650 chars (got ${stressJson.length})`);
  assert(stressBefore === JSON.stringify(stress), 'Suite 108: max-stress brief causes ZERO state mutation');
  assert(!stressJson.includes(stressSecret), 'Zero secret leaks in max-stress brief');
  for (const p of stress.pawns) {
    assert(!stressJson.includes(p.name), `Zero PII: max-stress brief never leaks colonist name "${p.name}"`);
  }

  // =========================================================================
  // 7. Leader-Only Directives: Parsing, Paid Costs, Carry Cap, Rollback & Crew Isolation
  // =========================================================================
  const secretToken = 'sk-ant-Wave63SecretBlocked5533';
  const parsedGood = parseLeaderDirectives(
    {
      quarantine_crop_blight: { cropId: 'rice', allBlighted: true },
      train_colony_animal: { animalName: 'Comet', skill: 'obedience' },
      dispatch_quest_caravan: { questType: 'item_stash', mealsPacked: 10, silver: 25 },
    },
    secretToken,
  );
  assert(
    Boolean(parsedGood?.quarantine_crop_blight) &&
      Boolean(parsedGood?.train_colony_animal) &&
      Boolean(parsedGood?.dispatch_quest_caravan),
    'parseLeaderDirectives parses all 3 valid Wave 63 directives',
  );
  const parsedBad = parseLeaderDirectives(
    {
      quarantine_crop_blight: { cropId: 'space_weed', plotId: secretToken },
      train_colony_animal: { animalName: '<script>alert(1)</script>', skill: 'flying', extra: 1 },
      dispatch_quest_caravan: { questType: 'free_loot', mealsPacked: -5, silver: Number.NaN },
    },
    secretToken,
  );
  assert(parsedBad === undefined, 'parseLeaderDirectives safely rejects invalid/secret/HTML/negative payloads');

  // 7B. Directive 1: quarantine_crop_blight
  const qDay7 = makeWave63Colony(630335, { day: LEADER_QUARANTINE_BLIGHT_MIN_DAY - 1 });
  seedAgriOnState(qDay7, d7Agri);
  const rQ7 = applyCivDirectives(qDay7, { quarantine_crop_blight: true });
  assert(!rQ7.cropBlightQuarantined && rQ7.rejected.length > 0, 'quarantine_crop_blight rejected on Day 7');

  const qDir = makeWave63Colony(630336, { day: 10, rawFood: 45, meal: 30 });
  let qDirAgri = createAgriTamingCaravanState({
    seed: 6336,
    day: 10,
    plots: [
      { id: 'p-rice', name: 'East Rice', cropId: 'rice', soilType: 'rich_soil', totalTiles: 16, growthProgress: 0.7 },
      { id: 'p-corn', name: 'West Corn', cropId: 'corn', soilType: 'normal_soil', totalTiles: 16, growthProgress: 0.5 },
    ],
  });
  seedAgriOnState(qDir, qDirAgri);
  assert(!applyCivDirectives(qDir, { quarantine_crop_blight: true }).cropBlightQuarantined, 'quarantine_crop_blight rejected when 0 blighted plots');

  qDirAgri = triggerCropBlight(qDirAgri, { plotId: 'p-rice', initialBlightedPct: 26, force: true }).state;
  qDirAgri = triggerCropBlight(qDirAgri, { plotId: 'p-corn', initialBlightedPct: 16, force: true }).state;
  seedAgriOnState(qDir, qDirAgri, 'compact_obj', { ld: 10, hd: 7 });

  const rQOk = applyCivDirectives(qDir, { quarantine_crop_blight: { allBlighted: true } });
  assert(
    Boolean(rQOk.cropBlightQuarantined) && !RAW_SNAKE_CASE_RE.test(rQOk.cropBlightQuarantined!),
    `quarantine_crop_blight succeeded in plain English (${rQOk.cropBlightQuarantined})`,
  );
  assert(qDir.resources.raw_food === 45 && qDir.resources.meal === 30, 'quarantine_crop_blight gives ZERO free harvest');
  assert(readAgriFromState(qDir).plots.every(p => p.blightedPct === 0), 'quarantine_crop_blight cleared all blighted plots');
  assert(Boolean(getCivDirectives(qDir)?.lastCropBlightQuarantineOutcome), 'getCivDirectives exposes lastCropBlightQuarantineOutcome');
  const qSaved = qDir.livingExpansion?.rimworldAgri as Record<string, unknown>;
  assert(utf8Bytes(qSaved) <= 900 && qSaved.ld === 10 && qSaved.hd === 7, 'quarantine_crop_blight persisted <= 900 B with ld/hd');

  // Atomic rollback trap for quarantine_crop_blight
  const qTrap = makeWave63Colony(630337, { day: 10, rawFood: 45 });
  const qTrapInit = JSON.parse(serializeAgriTamingForSave(qDirAgri));
  const qTrapBox: Record<string, unknown> = {};
  Object.defineProperty(qTrapBox, 'rimworldAgri', {
    configurable: true,
    enumerable: true,
    get: () => qTrapInit,
    set: () => {
      throw new Error('simulated_q_persist_fail');
    },
  });
  qTrap.livingExpansion = qTrapBox;
  const rQTrap = applyCivDirectives(qTrap, { quarantine_crop_blight: true });
  assert(
    !rQTrap.cropBlightQuarantined && rQTrap.rejected.some(m => m.includes('rolled back')),
    'quarantine_crop_blight atomically rolls back on persistence failure',
  );

  // 7C. Directive 2: train_colony_animal
  const trDay7 = makeWave63Colony(630338, { day: LEADER_TRAIN_ANIMAL_MIN_DAY - 1, rawFood: 50 });
  seedAgriOnState(trDay7, tBaseAgri);
  const rTr7 = applyCivDirectives(trDay7, { train_colony_animal: true });
  assert(!rTr7.colonyAnimalTrained && trDay7.resources.raw_food === 50, 'train_colony_animal rejected on Day 7');

  const trDir = makeWave63Colony(630339, { day: 11, rawFood: 50, growSkill: 14, socialSkill: 12 });
  const trDirAgri = createAgriTamingCaravanState({
    seed: 6339,
    day: 11,
    animals: [
      { id: 'an-h3', name: 'Maple', speciesId: 'husky', training: { obedience: 1 } },
      { id: 'an-th1', name: 'Ivory', speciesId: 'thrumbo', training: { obedience: 0 } },
    ],
  });
  seedAgriOnState(trDir, trDirAgri, 'compact_obj', { ld: 11, hd: 6 });

  // Prerequisite enforced (cannot train haul before Obedience mastered!)
  const rTrPrereq = applyCivDirectives(trDir, { train_colony_animal: { animalName: 'Maple', skill: 'haul' } });
  assert(
    !rTrPrereq.colonyAnimalTrained && trDir.resources.raw_food === 50,
    'train_colony_animal rejects Haul before Obedience mastered with ZERO food deduction',
  );

  // Insufficient Raw Food rejected with ZERO deduction
  trDir.resources.raw_food = ANIMAL_SPECIES_CATALOG.thrumbo.trainFoodCost - 1;
  const rTrShort = applyCivDirectives(trDir, { train_colony_animal: { animalName: 'Ivory', skill: 'obedience' } });
  assert(
    !rTrShort.colonyAnimalTrained && trDir.resources.raw_food === ANIMAL_SPECIES_CATALOG.thrumbo.trainFoodCost - 1,
    'train_colony_animal rejects Raw Food shortfall with ZERO deduction',
  );

  // Paid execution on Husky Maple deducts exact real 2 Raw Food
  trDir.resources.raw_food = 50;
  const rTrOk = applyCivDirectives(trDir, { train_colony_animal: { animalName: 'Maple', skill: 'obedience' } });
  assert(
    Boolean(rTrOk.colonyAnimalTrained) && !RAW_SNAKE_CASE_RE.test(rTrOk.colonyAnimalTrained!),
    `train_colony_animal succeeded in plain English (${rTrOk.colonyAnimalTrained})`,
  );
  assert(
    trDir.resources.raw_food === 50 - ANIMAL_SPECIES_CATALOG.husky.trainFoodCost,
    'train_colony_animal deducted exact 2 real Raw Food',
  );
  assert(Boolean(getCivDirectives(trDir)?.lastAnimalTrainingOutcome), 'getCivDirectives exposes lastAnimalTrainingOutcome');
  const trSaved = trDir.livingExpansion?.rimworldAgri as Record<string, unknown>;
  assert(utf8Bytes(trSaved) <= 900 && trSaved.ld === 11 && trSaved.hd === 6, 'train_colony_animal persisted <= 900 B with ld/hd');

  // Atomic rollback trap for train_colony_animal
  const trTrap = makeWave63Colony(630340, { day: 11, rawFood: 50, growSkill: 14 });
  const trTrapInit = JSON.parse(serializeAgriTamingForSave(trDirAgri));
  const trTrapBox: Record<string, unknown> = {};
  Object.defineProperty(trTrapBox, 'rimworldAgri', {
    configurable: true,
    enumerable: true,
    get: () => trTrapInit,
    set: () => {
      throw new Error('simulated_tr_persist_fail');
    },
  });
  trTrap.livingExpansion = trTrapBox;
  const rTrTrap = applyCivDirectives(trTrap, { train_colony_animal: { animalName: 'Maple', skill: 'obedience' } });
  assert(
    !rTrTrap.colonyAnimalTrained &&
      trTrap.resources.raw_food === 50 &&
      rTrTrap.rejected.some(m => m.includes('rolled back')),
    'train_colony_animal atomically rolls back Raw Food on persistence failure',
  );

  // 7D. Directive 3: dispatch_quest_caravan
  const cvDay9 = makeWave63Colony(630341, { day: LEADER_DISPATCH_CARAVAN_MIN_DAY - 1, meal: 40, silver: 200 });
  seedAgriOnState(cvDay9, fullyTrainedPackAgri(9));
  const rCv9 = applyCivDirectives(cvDay9, { dispatch_quest_caravan: true });
  assert(!rCv9.questCaravanDispatched && cvDay9.resources.meal === 40, 'dispatch_quest_caravan rejected before Day 10');

  const cvDir = makeWave63Colony(630342, { day: 12, meal: 40, silver: 250, adults: 4 });
  let cvDirAgri = fullyTrainedPackAgri(12, 'item_stash');
  cvDirAgri = spawnWorldQuest(cvDirAgri, { id: 'q-pt-dir', questType: 'peace_talks', distanceTiles: 5, expiryDays: 14 }).state;
  seedAgriOnState(cvDir, cvDirAgri, 'compact_obj', { ld: 12, hd: 8 });

  // Active raid blocks dispatch_quest_caravan
  cvDir.defense = { active: true, startedAt: cvDir.gameTime } as unknown as GameState['defense'];
  assert(!applyCivDirectives(cvDir, { dispatch_quest_caravan: true }).questCaravanDispatched && cvDir.resources.meal === 40, 'Active raid blocks dispatch_quest_caravan');
  cvDir.defense = undefined;

  // Home meal reserve floor enforced (meal=12, mealsPacked=8 -> leaves 4 < 8 reserve -> rejected!)
  cvDir.resources.meal = 12;
  const rCvLowMeal = applyCivDirectives(cvDir, { dispatch_quest_caravan: { questType: 'item_stash', mealsPacked: 8 } });
  assert(
    !rCvLowMeal.questCaravanDispatched && cvDir.resources.meal === 12,
    `dispatch_quest_caravan protects home meal reserve (>= ${LEADER_DISPATCH_CARAVAN_MIN_HOME_MEAL_RESERVE}) with ZERO deductions`,
  );

  // Silver shortfall rejected with ZERO deductions
  cvDir.resources.meal = 40;
  cvDir.resources.silver = 40;
  const rCvLowSilv = applyCivDirectives(cvDir, { dispatch_quest_caravan: { questType: 'item_stash', mealsPacked: 8, silver: 60 } });
  assert(
    !rCvLowSilv.questCaravanDispatched && cvDir.resources.meal === 40 && cvDir.resources.silver === 40,
    'dispatch_quest_caravan rejects Silver shortfall with ZERO deductions',
  );

  // Real pack-animal kg carry capacity strictly enforced!
  // 1 settler on foot (animalIds: []) has 35 kg cap; 8 meals (4 kg) + 50 kg extraCargoKg = 54 kg > 35 kg -> REJECTED!
  cvDir.resources.silver = 250;
  const footCap = computeCaravanCarryCapacityKg(1, []);
  const packCap = computeCaravanCarryCapacityKg(1, [cvDirAgri.animals[1]]); // +75 kg Muffalo = 110 kg!
  assert(footCap === 35 && packCap === 110, `Carry cap math verified (foot=${footCap} kg, with Muffalo=${packCap} kg)`);
  const rCvOverKg = applyCivDirectives(cvDir, {
    dispatch_quest_caravan: {
      questType: 'item_stash',
      colonistCount: 1,
      animalIds: [],
      mealsPacked: 8,
      extraCargoKg: 50,
    },
  });
  assert(
    !rCvOverKg.questCaravanDispatched &&
      rCvOverKg.rejected.some(m => m.includes('exceeds pack-animal')) &&
      cvDir.resources.meal === 40 &&
      cvDir.resources.silver === 250,
    'dispatch_quest_caravan strictly rejects cargo exceeding real kg carry cap with ZERO deductions',
  );

  // Same 54 kg load SUCCEEDS when a Muffalo pack animal (+75 kg -> 110 kg total) joins!
  const rCvOk1 = applyCivDirectives(cvDir, {
    dispatch_quest_caravan: {
      questType: 'item_stash',
      colonistCount: 1,
      animalIds: ['an-muf1'],
      mealsPacked: 8,
      silver: 50,
      extraCargoKg: 50,
    },
  });
  assert(
    Boolean(rCvOk1.questCaravanDispatched) && !RAW_SNAKE_CASE_RE.test(rCvOk1.questCaravanDispatched!),
    `dispatch_quest_caravan succeeded with Muffalo pack animal (${rCvOk1.questCaravanDispatched})`,
  );
  assert(
    cvDir.resources.meal === 32 && cvDir.resources.silver === 200,
    'dispatch_quest_caravan deducted exact 8 Meals & 50 Silver',
  );
  assert(Boolean(getCivDirectives(cvDir)?.lastQuestCaravanOutcome), 'getCivDirectives exposes lastQuestCaravanOutcome');
  const cvSaved = cvDir.livingExpansion?.rimworldAgri as Record<string, unknown>;
  assert(utf8Bytes(cvSaved) <= 900 && cvSaved.ld === 12 && cvSaved.hd === 8, 'dispatch_quest_caravan persisted <= 900 B with ld/hd');

  // Second caravan on same day gets collision-free ID and uses Horse ('an-horse1')!
  const rCvOk2 = applyCivDirectives(cvDir, {
    dispatch_quest_caravan: {
      questType: 'peace_talks',
      colonistCount: 1,
      animalIds: ['an-horse1'],
      mealsPacked: 6,
    },
  });
  assert(
    Boolean(rCvOk2.questCaravanDispatched) && readAgriFromState(cvDir).caravans.length === 2,
    'Second same-day caravan dispatches with collision-free ID',
  );

  // Atomic rollback trap for dispatch_quest_caravan
  const cvTrap = makeWave63Colony(630343, { day: 12, meal: 40, silver: 250 });
  const cvTrapInit = JSON.parse(serializeAgriTamingForSave(fullyTrainedPackAgri(12, 'peace_talks')));
  const cvTrapBox: Record<string, unknown> = {};
  Object.defineProperty(cvTrapBox, 'rimworldAgri', {
    configurable: true,
    enumerable: true,
    get: () => cvTrapInit,
    set: () => {
      throw new Error('simulated_cv_persist_fail');
    },
  });
  cvTrap.livingExpansion = cvTrapBox;
  const rCvTrap = applyCivDirectives(cvTrap, {
    dispatch_quest_caravan: { questType: 'peace_talks', mealsPacked: 8, silver: 30 },
  });
  assert(
    !rCvTrap.questCaravanDispatched &&
      cvTrap.resources.meal === 40 &&
      cvTrap.resources.silver === 250 &&
      rCvTrap.rejected.some(m => m.includes('rolled back')),
    'dispatch_quest_caravan atomically rolls back Meals & Silver on persistence failure',
  );

  // =========================================================================
  // 8. Hybrid Council, Prompt Documentation & Suite 149 Strict Crew Isolation
  // =========================================================================
  const councilSt = makeWave63Colony(630344, { day: 14, rawFood: 80, meal: 60, silver: 300 });
  let councilAgri = fullyTrainedPackAgri(14, 'item_stash');
  councilAgri = registerCropPlot(councilAgri, { id: 'p-c1', name: 'East Rice', cropId: 'rice', soilType: 'rich_soil', totalTiles: 16 }).state;
  councilAgri = triggerCropBlight(councilAgri, { plotId: 'p-c1', initialBlightedPct: 24, force: true }).state;
  councilAgri = triggerClimateHazard(councilAgri, { hazardId: 'cold_snap', durationDays: 4 }).state;
  seedAgriOnState(councilSt, councilAgri);
  clearAdvice(councilSt);
  clearCouncilFeed(councilSt);

  const workBrief = briefFor(councilSt);
  const workCrew = crewFor(councilSt, workBrief);
  const civCtx = adviserContext(councilSt);
  assert(workBrief.options.length >= 2, `Council colony has >= 2 work options (got ${workBrief.options.length})`);
  assert(
    civCtx.agriCaravan?.blighted === 1 && civCtx.agriCaravan?.hazard === 'cold_snap',
    'Council civContext carries live civ.agriCaravan telemetry',
  );

  let capturedLeaderPrompt = '';
  let capturedLeaderInstructions = '';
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
          reason: 'Quarantine crop blight, drill companions, and dispatch quest convoy.',
          quarantine_crop_blight: 'rice',
          train_colony_animal: { animalName: 'Comet', skill: 'obedience' },
          dispatch_quest_caravan: { questType: 'item_stash', mealsPacked: 8, silver: 20 },
        });
      }
      return JSON.stringify({
        choice: 0,
        reason: 'Assign best available worker to shift.',
        crew_speech: 'Heading straight to the fields!',
      });
    },
  );
  assert(capturedLeaderPrompt.includes('"agriCaravan"'), 'Leader prompt receives sanitized civ.agriCaravan');
  assert(
    capturedLeaderInstructions.includes('"quarantine_crop_blight"') &&
      capturedLeaderInstructions.includes('"train_colony_animal"') &&
      capturedLeaderInstructions.includes('"dispatch_quest_caravan"'),
    'leaderInstructions documents all 3 Wave 63 Leader directives',
  );
  assert(
    leaderVote.directives?.quarantine_crop_blight === 'rice' &&
      Boolean(leaderVote.directives?.train_colony_animal) &&
      Boolean(leaderVote.directives?.dispatch_quest_caravan),
    'Hybrid Council Leader vote parsed all 3 Wave 63 directives cleanly',
  );

  // Suite 149: Crew attempting ANY of the 3 Wave 63 Leader directives MUST be strictly rejected!
  for (const forbiddenKey of [
    'quarantine_crop_blight',
    'train_colony_animal',
    'dispatch_quest_caravan',
  ] as const) {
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
        return JSON.stringify({
          choice: 0,
          reason: 'Crew trying forbidden Wave 63 Leader directive.',
          [forbiddenKey]: true,
        });
      },
    );
    assert(
      crewAttempt.memberFailed === true && crewAttempt.worker === undefined,
      `Suite 149: Crew model strictly rejected when emitting "${forbiddenKey}"`,
    );
  }

  // Ultra-dense <= 900 B persistence stress test (6 plots, 6 animals, 5 quests, 2 hazards, 6 chronicles)
  const denseSt = makeWave63Colony(630345, { day: 18, rawFood: 80, meal: 60, silver: 300 });
  let denseAgri = createAgriTamingCaravanState({
    seed: 6345,
    day: 18,
    plots: [
      { id: 'p1', name: 'Northern Terraced Rice Field', cropId: 'rice', soilType: 'rich_soil', totalTiles: 20 },
      { id: 'p2', name: 'Southern Valley Corn Plot', cropId: 'corn', soilType: 'normal_soil', totalTiles: 20 },
      { id: 'p3', name: 'Western Stony Potato Field', cropId: 'potato', soilType: 'stony_soil', totalTiles: 16 },
      { id: 'p4', name: 'Indoor Hydroponics Healroot', cropId: 'healroot', soilType: 'hydroponics_basin', totalTiles: 12, roofed: true, powered: true, sunLampActive: true },
      { id: 'p5', name: 'Eastern Devilstrand Garden', cropId: 'devilstrand', soilType: 'rich_soil', totalTiles: 16 },
      { id: 'p6', name: 'Hillside Emergency Rice Bed', cropId: 'rice', soilType: 'normal_soil', totalTiles: 12 },
    ],
    animals: [
      { id: 'a1', name: 'Silverwind Horse', speciesId: 'horse', bondedColonistId: denseSt.pawns[0].id, bondedColonistName: denseSt.pawns[0].name },
      { id: 'a2', name: 'Thundercloud Muffalo', speciesId: 'muffalo' },
      { id: 'a3', name: 'Frostfang Warg', speciesId: 'warg' },
      { id: 'a4', name: 'Hearthwatch Husky', speciesId: 'husky' },
      { id: 'a5', name: 'Snowdrift Muffalo', speciesId: 'muffalo' },
      { id: 'a6', name: 'Starlight Thrumbo', speciesId: 'thrumbo' },
    ],
    quests: [
      { id: 'q1', questType: 'item_stash', title: 'Northern Canyon Cache', distanceTiles: 6, expiryDays: 14 },
      { id: 'q2', questType: 'peace_talks', title: 'Outlander Border Parley', distanceTiles: 5, expiryDays: 12 },
      { id: 'q3', questType: 'prisoner_rescue', title: 'Raider Stockade Rescue', distanceTiles: 7, expiryDays: 12 },
      { id: 'q4', questType: 'bandit_camp', title: 'Crimson Ridge Outpost', distanceTiles: 8, expiryDays: 15 },
      { id: 'q5', questType: 'ancient_vault', title: 'Subterranean Mech Vault', distanceTiles: 9, expiryDays: 16 },
    ],
  });
  denseAgri = triggerCropBlight(denseAgri, { plotId: 'p1', initialBlightedPct: 30, force: true }).state;
  denseAgri = triggerClimateHazard(denseAgri, { hazardId: 'toxic_fallout', durationDays: 5 }).state;
  denseAgri = triggerClimateHazard(denseAgri, { hazardId: 'cold_snap', durationDays: 4 }).state;
  seedAgriOnState(denseSt, denseAgri, 'compact_obj', { ld: 18, hd: 16 });
  const denseRes = applyCivDirectives(denseSt, { quarantine_crop_blight: true });
  assert(denseRes.cropBlightQuarantined !== undefined, 'Ultra-dense colony executes quarantine_crop_blight cleanly');
  const denseBytes = utf8Bytes(denseSt.livingExpansion?.rimworldAgri);
  const denseSavedObj = denseSt.livingExpansion?.rimworldAgri as Record<string, unknown>;
  assert(denseBytes <= 900, `Ultra-dense persisted rimworldAgri strictly <= 900 B (got ${denseBytes} B)`);
  assert(denseSavedObj.ld === 18 && denseSavedObj.hd === 16, 'Ultra-dense compaction preserves ld/hd metadata');

  return {
    passed: true,
    assertions,
    summary:
      'Wave 63 Track 3 Autopilot Crop Blight Quarantine / Animal Training / Autonomous Pack-Animal Quest Caravans & Leader LLM Agri/Caravan Directives: stepAutopilotAgriCaravanCare wired into stepAutoIndustry (Day 1-7 untouched, Suite 61/64/106/110/358/364 & active raid shields, Priority 1 blight quarantine with 0 free harvest, Priority 2 Day 10+ paid real Raw Food animal training maintenance, Priority 3 Day 12+ paid pack-animal quest caravans within real kg carry cap), compact read-only civ.agriCaravan telemetry (<=1600 early / <=1650 max-stress, Suite 108 zero-mutation & zero-PII/secret), and 3 paid atomic-rollback Leader-only directives (quarantine_crop_blight, train_colony_animal, dispatch_quest_caravan) with strict Suite 149 Crew isolation, <=900 B compact persistence, zero liveRuntimeBridge imports, zero non-seeded RNG & zero raw snake_case',
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave63AutoLlmAgriCaravan');

if (isCli) {
  runWave63AutoLlmAgriCaravanTests()
    .then(res => {
      console.log(`PASS [wave63AutoLlmAgriCaravan]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
