import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_BIONIC_IMPLANT_MIN_DAY,
  LEADER_BIONIC_MIN_DOCTOR_SKILL,
  LEADER_JOY_DRIVE_MEAL_COST,
  LEADER_JOY_DRIVE_MIN_DAY,
  LEADER_JOY_DRIVE_MIN_MEAL,
  LEADER_JOY_DRIVE_MIN_SILVER,
  LEADER_JOY_DRIVE_SILVER_COST,
  LEADER_TEND_OUTBREAK_MEDICINE_COST,
  LEADER_TEND_OUTBREAK_MIN_DAY,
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
  AUTO_BIONIC_ALIEN_COMPONENT_RESERVE,
  AUTO_BIONIC_COMPONENT_RESERVE,
  AUTO_BIONIC_MEDICINE_RESERVE,
  AUTO_BIONIC_MIN_DOCTOR_SKILL,
  AUTO_BIONIC_SILVER_RESERVE,
  AUTO_BIONIC_STEEL_RESERVE,
  AUTO_BIONIC_SURGERY_COOLDOWN_SEC,
  AUTO_BIONIC_SURGERY_MIN_DAY,
  AUTO_INSPIRED_CRAFT_APPAREL_WOOD_COST,
  AUTO_INSPIRED_CRAFT_CLOTH_COST,
  AUTO_INSPIRED_CRAFT_STEEL_COST,
  AUTO_INSPIRED_CRAFT_WOOD_COST,
  AUTO_MED_MOOD_MIN_DAY,
  AUTO_MED_TEND_COOLDOWN_SEC,
  releaseIndustry,
  setIndustryPaused,
  stepAutoIndustry,
  stepAutopilotMedMoodCare,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  createAlienTechAscensionState,
  serializeAlienTechAscension,
} from '../src/game/systems/alienTechAscension';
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
  BIONIC_IMPLANT_CATALOG,
  MEDICAL_QUALITY_SAVE_VERSION,
  createRimworldMedicalQualityState,
  deserializeMedicalQualityFromSave,
  serializeMedicalQualityForSave,
  stepMedicalQualityDaily,
  triggerDiseaseOutbreak,
  type RimworldMedicalQualityState,
} from '../src/game/systems/rimworldMedicalQuality';
import {
  MOOD_MENTAL_SAVE_VERSION,
  createRimworldMoodMentalState,
  deserializeMoodMentalFromSave,
  recordColonistJoyActivity,
  registerColonyRoom,
  serializeMoodMentalForSave,
  type RimworldMoodMentalState,
} from '../src/game/systems/rimworldMoodMental';
import {
  buildStructure,
  createInitialStructuresTempState,
  registerRoom,
  serializeStructuresTempState,
} from '../src/game/systems/rimworldStructuresTemp';
import {
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  createRivalGeopoliticsState,
  serializeRivalGeopolitics,
} from '../src/game/systems/rivalGeopolitics';
import { createInitialStrategicSiegeState, launchStrategicRaid } from '../src/game/systems/strategicSiegeAi';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

type MedMoodExpandedState = GameState & {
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

function buildEnclosedHospital(s: GameState, ox: number, oy: number): void {
  for (let dy = 0; dy <= 4; dy++) {
    for (let dx = 0; dx <= 4; dx++) {
      const isEdge = dy === 0 || dy === 4 || dx === 0 || dx === 4;
      if (isEdge) {
        if (dx === 2 && dy === 4) {
          placeStructure(s, ox + dx, oy + dy, 'door');
        } else {
          placeStructure(s, ox + dx, oy + dy, 'wood_wall');
        }
      }
    }
  }
  placeStructure(s, ox + 2, oy + 2, 'med_bed');
  placeStructure(s, ox + 3, oy + 2, 'med_bed');
}

function seedMedQualOnState(
  s: MedMoodExpandedState,
  med: RimworldMedicalQualityState,
  format: 'compact_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; od?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeMedicalQualityForSave(med);
  if (format === 'string') {
    s.livingExpansion.rimworldMedQual = serialized;
  } else if (format === 'wrapped_obj') {
    s.livingExpansion.rimworldMedQual = {
      v: MEDICAL_QUALITY_SAVE_VERSION,
      d: Math.max(1, Math.floor(med.day)),
      p: JSON.parse(serialized),
    };
  } else if (format === 'full_obj') {
    s.livingExpansion.rimworldMedQual = med;
  } else {
    const compact = JSON.parse(serialized) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) compact.ld = bridgeMeta.ld;
    if (bridgeMeta?.od !== undefined) compact.od = bridgeMeta.od;
    s.livingExpansion.rimworldMedQual = compact;
  }
}

function readMedQualFromState(s: MedMoodExpandedState): RimworldMedicalQualityState {
  const raw = s.livingExpansion?.rimworldMedQual;
  if (!raw) return createRimworldMedicalQualityState(6201, s.day, s.colonyName);
  if (typeof raw === 'string') return deserializeMedicalQualityFromSave(raw);
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      return deserializeMedicalQualityFromSave(
        typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p),
      );
    }
    return deserializeMedicalQualityFromSave(JSON.stringify(obj));
  }
  return createRimworldMedicalQualityState(6201, s.day, s.colonyName);
}

function seedMoodMentalOnState(
  s: MedMoodExpandedState,
  mood: RimworldMoodMentalState,
  format: 'compact_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeMoodMentalForSave(mood);
  if (format === 'string') {
    s.livingExpansion.rimworldMoodMental = serialized;
  } else if (format === 'wrapped_obj') {
    s.livingExpansion.rimworldMoodMental = {
      v: MOOD_MENTAL_SAVE_VERSION,
      d: Math.max(1, Math.floor(mood.day)),
      p: JSON.parse(serialized),
    };
  } else if (format === 'full_obj') {
    s.livingExpansion.rimworldMoodMental = mood;
  } else {
    const compact = JSON.parse(serialized) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) compact.ld = bridgeMeta.ld;
    s.livingExpansion.rimworldMoodMental = compact;
  }
}

function readMoodMentalFromState(s: MedMoodExpandedState): RimworldMoodMentalState {
  const raw = s.livingExpansion?.rimworldMoodMental;
  if (!raw) return createRimworldMoodMentalState({ seed: 6202, day: s.day });
  if (typeof raw === 'object' && !Array.isArray(raw) && 'p' in (raw as Record<string, unknown>)) {
    return deserializeMoodMentalFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeMoodMentalFromSave(raw);
}

function attachHospitalBedAndVitalsTemp(s: MedMoodExpandedState, day: number): void {
  let st = createInitialStructuresTempState({ day, hour: 12 });
  st = registerRoom(st, { id: 'hosp', name: 'Hospital Ward', areaTiles: 16, currentTempC: 21, isRoofed: true });
  let pool = { wood: 200, stone: 100, steel: 300, component: 20, silver: 500 };
  const unlockedTechs = { electricity: true, medicine_craft: true, precision_turrets: true, armory: true };
  const bedRes = buildStructure(st, pool, {
    id: 'hospital_bed',
    x: 10,
    y: 10,
    roomId: 'hosp',
    unlockedTechs,
  });
  st = bedRes.state;
  pool = bedRes.resources;
  const monRes = buildStructure(st, pool, {
    id: 'vitals_monitor',
    x: 11,
    y: 10,
    roomId: 'hosp',
    unlockedTechs,
  });
  st = monRes.state;
  if (!s.livingExpansion) s.livingExpansion = {};
  s.livingExpansion.structuresTemp = serializeStructuresTempState(st);
}

function makeWave62Colony(
  seed = 620301,
  opts: {
    day?: number;
    adults?: number;
    mood?: number;
    wood?: number;
    steel?: number;
    meal?: number;
    silver?: number;
    medicine?: number;
    component?: number;
    cloth?: number;
    doctorSkill?: number;
    craftSkill?: number;
    withHospital?: boolean;
    withVitalsTemp?: boolean;
    withVenues?: boolean;
    enableAutopilot?: boolean;
    bareEarly?: boolean;
  } = {},
): MedMoodExpandedState {
  const s = runWithClock({ rng: seed, sequence: 162000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 62 Frontier ${seed}`,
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
  ) as MedMoodExpandedState;

  const targetAdults = opts.adults ?? 4;
  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, targetAdults);
  while (crew.length < targetAdults) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(28 + crew.length, 21, crew.length, 'rifle', used));
  }
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 14);

  const moodVal = opts.mood ?? 76;
  const docSkill = opts.doctorSkill ?? 11;
  const cSkill = opts.craftSkill ?? 14;
  for (let i = 0; i < crew.length; i++) {
    crew[i].x = lx - 3 + (i % 5);
    crew[i].y = ly + 3 + Math.floor(i / 5);
    crew[i].weapon = 'rifle';
    crew[i].age = 27 + i * 2;
    crew[i].isYouth = false;
    crew[i].hp = crew[i].maxHp;
    crew[i].food = 90;
    crew[i].rest = 90;
    crew[i].joy = 78;
    crew[i].mood = moodVal;
    crew[i].thoughts = [];
    crew[i].downed = false;
    crew[i].drafted = false;
    crew[i].bleeding = 0;
    crew[i].mentalBreakUntil = 0;
    crew[i].gearLocked = false;
    crew[i].job = { type: 'idle', label: 'Idle' };
    crew[i].skills.shooting = 8 + (i === 1 ? 3 : 0);
    crew[i].skills.melee = 7;
    crew[i].skills.construction = i === 1 ? cSkill : 9;
    crew[i].skills.growing = 8;
    crew[i].skills.mining = 8;
    crew[i].skills.intellectual = i === 1 ? cSkill : 9;
    crew[i].skills.medical = i === 0 ? docSkill : Math.max(3, docSkill - 4);
    crew[i].roles = {
      builder: true,
      cook: true,
      grower: true,
      hauler: true,
      miner: true,
      doctor: i === 0 || i === 2,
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
  s.resources.raw_food = 50;
  s.resources.meal = opts.meal ?? 60;
  s.resources.silver = opts.silver ?? 450;
  s.resources.medicine = opts.medicine ?? 12;
  s.resources.component = opts.component ?? 12;
  s.resources.chemfuel = 20;
  if (opts.cloth !== undefined) {
    s.wardrobe = { version: 1, fiber: 6, cloth: opts.cloth, serial: 1, shelf: [] };
  }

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
  if (opts.withHospital) {
    buildEnclosedHospital(s, lx - 8, ly - 8);
  }
  if (opts.withVitalsTemp) {
    attachHospitalBedAndVitalsTemp(s, s.day);
  }
  if (opts.withVenues) {
    placeStructure(s, lx + 6, ly + 1, 'tavern_bar');
    placeStructure(s, lx + 7, ly + 1, 'hearth_cafe');
    placeStructure(s, lx + 8, ly + 1, 'game_hall');
    placeStructure(s, lx + 6, ly + 3, 'art_bench');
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

function makeRichMoodState(
  s: GameState,
  opts: {
    inspiredColonistIdx?: number;
    inspirationKind?: 'inspired_creativity' | 'inspired_surgery';
    minorBreakColonistIdx?: number;
    majorBreakColonistIdx?: number;
    boredSocial?: boolean;
    withRooms?: boolean;
  } = {},
): RimworldMoodMentalState {
  let mood = createRimworldMoodMentalState({
    seed: 6220,
    day: s.day,
    colonists: s.pawns.map(p => ({ id: p.id, name: p.name, joyLevel: 65 })),
  });
  if (opts.withRooms) {
    mood = registerColonyRoom(mood, {
      id: 'hosp-1',
      name: 'Frontier Infirmary',
      role: 'hospital',
      area: 28,
      wealth: 3600,
      beauty: 6,
      cleanliness: 0.6,
    }).state;
    mood = registerColonyRoom(mood, {
      id: 'dine-1',
      name: 'Great Dining Hall',
      role: 'dining_room',
      area: 48,
      wealth: 6800,
      beauty: 10,
      cleanliness: 0.4,
    }).state;
  }
  if (opts.boredSocial) {
    for (const c of mood.colonists) {
      c.joyTolerance.social_hearth = 86;
      c.recentJoyKindsMask = 1; // Only social_hearth
      c.breakStress = 45;
    }
  }
  if (opts.inspiredColonistIdx !== undefined && mood.colonists[opts.inspiredColonistIdx]) {
    const kind = opts.inspirationKind ?? 'inspired_creativity';
    mood.colonists[opts.inspiredColonistIdx].inspiration = {
      id: kind,
      label: kind === 'inspired_surgery' ? 'Inspired Surgery' : 'Inspired Creativity',
      remainingDays: 3.5,
      grantedDay: s.day,
    };
  }
  if (opts.minorBreakColonistIdx !== undefined && mood.colonists[opts.minorBreakColonistIdx]) {
    mood.colonists[opts.minorBreakColonistIdx].activeBreak = {
      id: 'sad_wander',
      severity: 'minor',
      label: 'Sad Wander',
      remainingDays: 0.5,
      startedDay: s.day,
      mealsConsumed: 0,
      structureDamageHp: 0,
    };
  }
  if (opts.majorBreakColonistIdx !== undefined && mood.colonists[opts.majorBreakColonistIdx]) {
    mood.colonists[opts.majorBreakColonistIdx].activeBreak = {
      id: 'tantrum',
      severity: 'major',
      label: 'Tantrum',
      remainingDays: 1.0,
      startedDay: s.day,
      mealsConsumed: 0,
      structureDamageHp: 0,
    };
  }
  return mood;
}

export async function runWave62AutoLlmMedMoodTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave62AutoLlmMedMood]: ${msg}`);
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
    path.resolve(process.cwd(), 'tests/wave62AutoLlmMedMood.test.ts'),
    'utf8',
  );

  const mathRandomRe = new RegExp('Math\\.' + 'random\\s*\\(');
  const bridgeImportRe = new RegExp('import[^;]*liveRuntime' + 'Bridge');

  assert(
    autoIndustrySrc.includes("from './systems/rimworldMedicalQuality'") &&
      autoIndustrySrc.includes("from './systems/rimworldMoodMental'"),
    'autoIndustry.ts imports pure helpers directly from rimworldMedicalQuality & rimworldMoodMental',
  );
  assert(
    adviserSrc.includes("from '../systems/rimworldMedicalQuality'") &&
      adviserSrc.includes("from '../systems/rimworldMoodMental'"),
    'adviser.ts imports pure helpers directly from rimworldMedicalQuality & rimworldMoodMental',
  );
  assert(!bridgeImportRe.test(autoIndustrySrc), 'autoIndustry.ts has ZERO liveRuntimeBridge imports');
  assert(!bridgeImportRe.test(adviserSrc), 'adviser.ts has ZERO liveRuntimeBridge imports');
  assert(!mathRandomRe.test(autoIndustrySrc), 'autoIndustry.ts has ZERO non-seeded RNG calls');
  assert(!mathRandomRe.test(adviserSrc), 'adviser.ts has ZERO non-seeded RNG calls');
  assert(!mathRandomRe.test(testSrc), 'wave62AutoLlmMedMood.test.ts has ZERO non-seeded RNG calls');
  assert(!testSrc.includes('fileURLTo' + 'Path('), 'test avoids fileURLToPath');
  assert(
    autoIndustrySrc.includes('stepAutopilotMedMoodCare(s)'),
    'stepAutopilotMedMoodCare(s) is wired cleanly into stepAutoIndustry(s)',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('tend_disease_outbreak') &&
      ALLOWED_LEADER_VOTE_KEYS.has('commission_bionic_implant') &&
      ALLOWED_LEADER_VOTE_KEYS.has('launch_joy_variety_drive'),
    'ALLOWED_LEADER_VOTE_KEYS includes all 3 Wave 62 Leader-only directives',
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
  // 2. Autopilot Day 1-7 Untouched & Suite 61 / 64 / 106 / 110 Shields
  // =========================================================================
  const d7 = makeWave62Colony(620302, {
    day: 7,
    withHospital: true,
    withVitalsTemp: true,
    steel: 400,
    wood: 400,
    silver: 900,
    medicine: 20,
    component: 20,
  });
  const d7Med = createRimworldMedicalQualityState(6201, 7, d7.colonyName);
  triggerDiseaseOutbreak(d7Med, {
    colonistId: d7.pawns[1].id,
    colonistName: d7.pawns[1].name,
    diseaseId: 'plague',
    day: 7,
  });
  seedMedQualOnState(d7, d7Med);
  seedMoodMentalOnState(d7, makeRichMoodState(d7, { inspiredColonistIdx: 1 }));
  const d7Before = JSON.stringify(d7);
  const d7Res = stepAutopilotMedMoodCare(d7);
  assert(!d7Res.acted && d7Res.reason === 'day_gate', `Day 7 strictly blocked (got ${d7Res.reason})`);
  assert(d7Before === JSON.stringify(d7), 'Day 1-7 performs ZERO state/resource mutation');
  assert(AUTO_MED_MOOD_MIN_DAY === 8, 'AUTO_MED_MOOD_MIN_DAY is 8');

  // Suite 64 Manual silence (Autopilot disabled & paused industry)
  const manualSt = makeWave62Colony(620303, { day: 12, withHospital: true, enableAutopilot: false });
  const manMed = createRimworldMedicalQualityState(6202, 12, manualSt.colonyName);
  triggerDiseaseOutbreak(manMed, {
    colonistId: manualSt.pawns[1].id,
    colonistName: manualSt.pawns[1].name,
    diseaseId: 'plague',
    day: 12,
  });
  seedMedQualOnState(manualSt, manMed);
  const manSnap = JSON.stringify(manualSt);
  const manRes = stepAutopilotMedMoodCare(manualSt);
  assert(!manRes.acted && manRes.reason === 'not_permitted', 'Suite 64: manual mode blocks autopilot care');
  assert(manSnap === JSON.stringify(manualSt), 'Suite 64: manual mode causes zero mutation');

  const pausedSt = makeWave62Colony(620304, { day: 12, withHospital: true });
  seedMedQualOnState(pausedSt, manMed);
  setIndustryPaused(pausedSt, true);
  const pausedRes = stepAutopilotMedMoodCare(pausedSt);
  assert(!pausedRes.acted && pausedRes.reason === 'not_permitted', 'Paused industry blocks autopilot care');

  // Suite 61 trader-care shield
  const careSt = makeWave62Colony(620305, { day: 12, withHospital: true });
  seedMedQualOnState(careSt, manMed);
  careSt.care = {
    active: true,
    visitorId: 'trader-1',
    startedAt: careSt.gameTime,
    until: careSt.gameTime + 120,
  } as unknown as GameState['care'];
  const careBefore = careSt.resources.medicine;
  const careRes = stepAutopilotMedMoodCare(careSt);
  assert(!careRes.acted && careRes.reason === 'care_active', 'Suite 61: trader care blocks autopilot med/mood');
  assert(careSt.resources.medicine === careBefore, 'Suite 61: zero medicine spent while care active');

  // Unsafe shield (fire / hostile raider)
  const fireSt = makeWave62Colony(620306, { day: 12, withHospital: true });
  seedMedQualOnState(fireSt, manMed);
  fireSt.tiles[20][20].fire = 0.8;
  markGridDirty(fireSt);
  const fireRes = stepAutopilotMedMoodCare(fireSt);
  assert(!fireRes.acted && fireRes.reason === 'unsafe', 'Active fire blocks autopilot med/mood');

  // =========================================================================
  // 3. Autopilot Priority 1: Outbreak Auto-Tending (Lethal Priority & Plague Victory)
  // =========================================================================
  const medZero = makeWave62Colony(620307, { day: 10, medicine: 0, withHospital: true });
  const medZeroState = createRimworldMedicalQualityState(6207, 10, medZero.colonyName);
  triggerDiseaseOutbreak(medZeroState, {
    colonistId: medZero.pawns[1].id,
    colonistName: medZero.pawns[1].name,
    diseaseId: 'plague',
    day: 10,
  });
  seedMedQualOnState(medZero, medZeroState);
  const medZeroRes = stepAutopilotMedMoodCare(medZero);
  assert(!medZeroRes.acted, 'Zero medicine blocks outbreak tending (ZERO freebies)');
  assert(medZero.resources.medicine === 0, 'Medicine never drops negative');

  // Lethal priority (Plague prioritized strictly over non-lethal Gut Worms)
  const outSt = makeWave62Colony(620308, {
    day: 10,
    medicine: 6,
    doctorSkill: 13,
    withHospital: true,
    withVitalsTemp: true,
  });
  const outMed = createRimworldMedicalQualityState(6208, 10, outSt.colonyName);
  triggerDiseaseOutbreak(outMed, {
    colonistId: outSt.pawns[2].id,
    colonistName: outSt.pawns[2].name,
    diseaseId: 'gut_worms',
    day: 10,
    initialSeverity: 0.45,
  });
  triggerDiseaseOutbreak(outMed, {
    colonistId: outSt.pawns[1].id,
    colonistName: outSt.pawns[1].name,
    diseaseId: 'plague',
    day: 10,
    initialSeverity: 0.25,
  });
  seedMedQualOnState(outSt, outMed, 'compact_obj', { ld: 10, od: 10 });
  const outMood = makeRichMoodState(outSt, { withRooms: true });
  seedMoodMentalOnState(outSt, outMood);

  const tend1 = stepAutopilotMedMoodCare(outSt);
  assert(tend1.acted && tend1.kind === 'outbreak_tend', 'Day 10 outbreak auto-tending executes');
  assert(tend1.diseaseId === 'plague', `Lethal Plague prioritized ahead of Gut Worms (got ${tend1.diseaseId})`);
  assert(tend1.colonistId === outSt.pawns[1].id, 'Plague patient tended first');
  assert(tend1.doctorId === outSt.pawns[0].id, 'Best available doctor (skill 13) performed tending');
  assert(tend1.medicineSpent === 1 && outSt.resources.medicine === 5, 'Spent exact 1 real Medicine (6 -> 5)');
  assert((tend1.tendQuality ?? 0) >= 0.72, `Doctor + Hospital + Vitals + Cleanliness yields strong tend (${tend1.tendQuality})`);
  assert(Boolean(tend1.note) && !RAW_SNAKE_CASE_RE.test(tend1.note!), `Plain-English tend note (${tend1.note})`);
  const savedMedObj = outSt.livingExpansion?.rimworldMedQual as Record<string, unknown>;
  assert(utf8Bytes(savedMedObj) <= 900, `Compact rimworldMedQual <= 900 B (got ${utf8Bytes(savedMedObj)} B)`);
  assert(savedMedObj.ld === 10 && savedMedObj.od === 10, 'Bridge metadata ld/od preserved across autopilot persist');

  // Cooldown blocks immediate second tend
  const tendCd = stepAutopilotMedMoodCare(outSt);
  assert(!tendCd.acted && tendCd.reason === 'cooldown', `Tend cooldown enforced (${AUTO_MED_TEND_COOLDOWN_SEC}s)`);

  // After cooldown, second untended patient (gut_worms) gets tended, plague NOT double-tended same day
  outSt.gameTime += AUTO_MED_TEND_COOLDOWN_SEC + 1;
  const tend2 = stepAutopilotMedMoodCare(outSt);
  assert(tend2.acted && tend2.diseaseId === 'gut_worms', 'Second untended patient (Gut Worms) tended after cooldown');
  assert(outSt.resources.medicine === 4, 'Spent second real Medicine (5 -> 4)');

  // Multi-day Plague & Malaria victory proof (Autopilot beats Plague & Malaria vs Untended dies!)
  const simAuto = makeWave62Colony(620309, {
    day: 12,
    medicine: 12,
    doctorSkill: 12,
    withHospital: true,
    withVitalsTemp: true,
  });
  const simMed = createRimworldMedicalQualityState(6209, 12, simAuto.colonyName);
  triggerDiseaseOutbreak(simMed, {
    colonistId: simAuto.pawns[1].id,
    colonistName: simAuto.pawns[1].name,
    diseaseId: 'plague',
    day: 12,
  });
  triggerDiseaseOutbreak(simMed, {
    colonistId: simAuto.pawns[2].id,
    colonistName: simAuto.pawns[2].name,
    diseaseId: 'malaria',
    day: 12,
  });
  seedMedQualOnState(simAuto, simMed);
  seedMoodMentalOnState(simAuto, makeRichMoodState(simAuto, { withRooms: true }));

  const untendedControl = createRimworldMedicalQualityState(6209, 12, simAuto.colonyName);
  triggerDiseaseOutbreak(untendedControl, {
    colonistId: simAuto.pawns[1].id,
    colonistName: simAuto.pawns[1].name,
    diseaseId: 'plague',
    day: 12,
  });

  for (let d = 0; d < 5; d++) {
    // Two ticks per day so both Plague & Malaria patients get tended each day
    stepAutopilotMedMoodCare(simAuto);
    simAuto.gameTime += AUTO_MED_TEND_COOLDOWN_SEC + 5;
    stepAutopilotMedMoodCare(simAuto);
    simAuto.gameTime += 540;
    simAuto.day += 1;

    const curMed = readMedQualFromState(simAuto);
    stepMedicalQualityDaily(curMed, {
      day: simAuto.day,
      defaultCare: { inBedRest: true, inHospitalBed: true, hasVitalsMonitor: true, cleanRoom: true },
    });
    seedMedQualOnState(simAuto, curMed);
    stepMedicalQualityDaily(untendedControl, { day: simAuto.day, defaultCare: { inBedRest: false } });
  }
  const finalAutoMed = readMedQualFromState(simAuto);
  assert(
    finalAutoMed.stats.totalCured >= 2 && finalAutoMed.stats.totalFatalities === 0 && finalAutoMed.activeCases.length === 0,
    `Autopilot colony beats BOTH Plague & Malaria (cured=${finalAutoMed.stats.totalCured}, fatal=${finalAutoMed.stats.totalFatalities})`,
  );
  assert(simAuto.resources.medicine < 12, `Autopilot spent real medicine across multi-day outbreak (left=${simAuto.resources.medicine})`);
  assert(
    untendedControl.stats.totalFatalities === 1,
    'Untended control Plague case genuinely dies (zero disease nerfs)',
  );

  // =========================================================================
  // 4. Autopilot Priority 2: Inspired Creativity Masterwork/Legendary Crafting
  // =========================================================================
  // 4A. WeaponQueue shield blocks Inspired Creativity crafting (Suite 106/110)
  const wqCraft = makeWave62Colony(620310, {
    day: 18,
    steel: 320,
    wood: 220,
    component: 16,
    medicine: 14,
    silver: 650,
    withHospital: true,
    doctorSkill: 14,
    craftSkill: 16,
  });
  if (wqCraft.landing) {
    placeStructure(wqCraft, wqCraft.landing.x + 1, wqCraft.landing.y, 'forge');
    markGridDirty(wqCraft);
  }
  seedMoodMentalOnState(wqCraft, makeRichMoodState(wqCraft, { inspiredColonistIdx: 1 }));
  const queued = queueWeapon(wqCraft, 'bow');
  assert(queued && weaponQueue(wqCraft).length > 0, 'Weapon queued for Suite 110 weaponQueue check');
  const wqCraftSteel = wqCraft.resources.steel;
  const wqCraftComp = wqCraft.resources.component ?? 0;
  const wqCraftRes = stepAutopilotMedMoodCare(wqCraft);
  assert(
    !wqCraftRes.acted && wqCraftRes.reason === 'weapon_queue_shield',
    `Suite 110: weaponQueue shields Inspired Creativity crafting & Bionic Surgery (got ${wqCraftRes.reason})`,
  );
  assert(
    wqCraft.resources.steel === wqCraftSteel && (wqCraft.resources.component ?? 0) === wqCraftComp,
    'weaponQueue shield preserves 100% Steel & Components',
  );

  // 4B. Below safety reserves blocks crafting without consuming inspiration
  const lowCraft = makeWave62Colony(620311, { day: 11, steel: 40, wood: 40, cloth: 1, craftSkill: 16 });
  seedMoodMentalOnState(lowCraft, makeRichMoodState(lowCraft, { inspiredColonistIdx: 1 }));
  const lowCraftRes = stepAutopilotMedMoodCare(lowCraft);
  assert(!lowCraftRes.acted, 'Below safety reserves blocks Inspired Creativity craft');
  assert(
    readMoodMentalFromState(lowCraft).colonists[1].inspiration?.id === 'inspired_creativity',
    'Unfunded craft preserves inspired_creativity intact',
  );

  // 4C. Surplus steel+wood crafts Masterwork/Legendary + consumes inspiration cleanly
  const inspSt = makeWave62Colony(620312, { day: 11, steel: 200, wood: 200, craftSkill: 16 });
  seedMoodMentalOnState(inspSt, makeRichMoodState(inspSt, { inspiredColonistIdx: 1 }));
  const steelPre = inspSt.resources.steel;
  const woodPre = inspSt.resources.wood;
  const inspRes = stepAutopilotMedMoodCare(inspSt);
  assert(inspRes.acted && inspRes.kind === 'inspired_craft', 'Day 11 Inspired Creativity triggers craft');
  assert(
    inspRes.craftQuality === 'masterwork' || inspRes.craftQuality === 'legendary' || inspRes.craftQuality === 'excellent',
    `Skilled Inspired Creativity rolls top quality (got ${inspRes.craftQuality})`,
  );
  assert(Boolean(inspRes.engravingTitle), 'Notable inspired craft generates plain-English Art Engraving');
  assert(
    inspRes.steelSpent === AUTO_INSPIRED_CRAFT_STEEL_COST &&
      inspRes.woodSpent === AUTO_INSPIRED_CRAFT_WOOD_COST &&
      inspSt.resources.steel === steelPre - AUTO_INSPIRED_CRAFT_STEEL_COST &&
      inspSt.resources.wood === woodPre - AUTO_INSPIRED_CRAFT_WOOD_COST,
    `Deducts exact real Steel (-${AUTO_INSPIRED_CRAFT_STEEL_COST}) & Wood (-${AUTO_INSPIRED_CRAFT_WOOD_COST})`,
  );
  assert(Boolean(inspRes.note) && !RAW_SNAKE_CASE_RE.test(inspRes.note!), `Plain-English craft note (${inspRes.note})`);
  const postInspMood = readMoodMentalFromState(inspSt);
  assert(
    postInspMood.colonists[1].inspiration === null && postInspMood.totalInspirationsConsumed === 1,
    'Single-use inspired_creativity consumed cleanly',
  );
  assert(
    utf8Bytes(inspSt.livingExpansion?.rimworldMoodMental) <= 900 &&
      utf8Bytes(inspSt.livingExpansion?.rimworldMedQual) <= 900,
    'Both rimworldMedQual and rimworldMoodMental persisted <= 900 B',
  );
  // Second call after cooldown must NOT re-trigger since inspiration is spent
  inspSt.gameTime += 200;
  const inspRepeat = stepAutopilotMedMoodCare(inspSt);
  assert(!inspRepeat.acted, 'Consumed inspiration does not re-trigger on repeat tick');

  // 4D. Surplus cloth+wood fallback (low steel, plenty of cloth + wood)
  const clothCraft = makeWave62Colony(620313, { day: 11, steel: 35, wood: 180, cloth: 6, craftSkill: 15 });
  seedMoodMentalOnState(clothCraft, makeRichMoodState(clothCraft, { inspiredColonistIdx: 1 }));
  const clothRes = stepAutopilotMedMoodCare(clothCraft);
  assert(clothRes.acted && clothRes.kind === 'inspired_craft', 'Cloth+Wood surplus triggers Artisan Apparel craft');
  assert(
    clothRes.clothSpent === AUTO_INSPIRED_CRAFT_CLOTH_COST &&
      clothRes.woodSpent === AUTO_INSPIRED_CRAFT_APPAREL_WOOD_COST &&
      clothCraft.wardrobe?.cloth === 6 - AUTO_INSPIRED_CRAFT_CLOTH_COST &&
      clothCraft.resources.wood === 180 - AUTO_INSPIRED_CRAFT_APPAREL_WOOD_COST,
    'Deducts exact real Cloth (-2) and Wood (-10) without touching Steel',
  );

  // =========================================================================
  // 5. Autopilot Priority 3: Late-Game Bionic Surgery (Day 16+ & Shielded)
  // =========================================================================
  // 5A. Day 15 strictly blocked
  const d15Bio = makeWave62Colony(620314, {
    day: 15,
    withHospital: true,
    withVitalsTemp: true,
    doctorSkill: 12,
    steel: 300,
    component: 16,
    medicine: 14,
    silver: 600,
  });
  const d15Res = stepAutopilotMedMoodCare(d15Bio);
  assert(!d15Res.acted, `Day 15 strictly blocks bionic surgery (min day ${AUTO_BIONIC_SURGERY_MIN_DAY})`);

  // 5B. Missing Hospital Bed blocked
  const noBedBio = makeWave62Colony(620315, {
    day: 18,
    withHospital: false,
    doctorSkill: 12,
    steel: 300,
    component: 16,
    medicine: 14,
    silver: 600,
  });
  assert(!stepAutopilotMedMoodCare(noBedBio).acted, 'Missing Hospital Bed blocks autonomous bionic surgery');

  // 5C. Doctor skill < 8 blocked
  const lowDocBio = makeWave62Colony(620316, {
    day: 18,
    withHospital: true,
    doctorSkill: AUTO_BIONIC_MIN_DOCTOR_SKILL - 1,
    steel: 300,
    component: 16,
    medicine: 14,
    silver: 600,
  });
  assert(!stepAutopilotMedMoodCare(lowDocBio).acted, `Doctor skill < ${AUTO_BIONIC_MIN_DOCTOR_SKILL} blocks autonomous bionic surgery`);

  // 5D. Reserve shields strictly enforced (Steel / Comp / Alien Comp / Med / Silver)
  const heartCost = BIONIC_IMPLANT_CATALOG.bionic_heart.cost;
  const lowSilverBio = makeWave62Colony(620317, {
    day: 18,
    withHospital: true,
    doctorSkill: 12,
    steel: 300,
    component: 14,
    medicine: 12,
    silver: heartCost.silver + AUTO_BIONIC_SILVER_RESERVE - 5,
  });
  assert(!stepAutopilotMedMoodCare(lowSilverBio).acted, 'Silver reserve shield blocks bionic surgery');

  // Alien 6-component reserve shield (Wave 57 harmony!)
  const alienCompBio = makeWave62Colony(620318, {
    day: 18,
    withHospital: true,
    doctorSkill: 12,
    steel: 300,
    component: heartCost.component + AUTO_BIONIC_COMPONENT_RESERVE, // 8: enough for normal (4+4), NOT enough for Alien (4+6=10)!
    medicine: 12,
    silver: 600,
  });
  const alienSt = createAlienTechAscensionState(6218, 18);
  alienSt.salvage.xeno_core = 2;
  alienCompBio.livingExpansion = {
    alienAscension: {
      v: ALIEN_ASCENSION_SAVE_VERSION,
      d: 18,
      p: JSON.parse(serializeAlienTechAscension(alienSt)),
    },
  };
  assert(
    !stepAutopilotMedMoodCare(alienCompBio).acted,
    `Wave 57 Alien component reserve (${AUTO_BIONIC_ALIEN_COMPONENT_RESERVE}) protects components for Xeno facilities`,
  );

  // 5E. Day 18+ rich colony with wounded colonist sponsors Bionic Heart with exact real deductions
  const bioSt = makeWave62Colony(620319, {
    day: 18,
    withHospital: true,
    withVitalsTemp: true,
    doctorSkill: 15,
    steel: heartCost.steel + AUTO_BIONIC_STEEL_RESERVE + 40,
    component: heartCost.component + AUTO_BIONIC_COMPONENT_RESERVE + 4,
    medicine: heartCost.medicine + AUTO_BIONIC_MEDICINE_RESERVE + 4,
    silver: heartCost.silver + AUTO_BIONIC_SILVER_RESERVE + 80,
  });
  bioSt.pawns[2].hp = 72; // Wounded colonist prioritized for Bionic Heart!
  const bSteelPre = bioSt.resources.steel;
  const bCompPre = bioSt.resources.component ?? 0;
  const bMedPre = bioSt.resources.medicine;
  const bSilverPre = bioSt.resources.silver;

  const bioRes = stepAutopilotMedMoodCare(bioSt);
  assert(bioRes.acted && bioRes.kind === 'bionic_surgery', 'Day 18+ surplus colony sponsors autonomous Bionic Surgery');
  assert(bioRes.colonistId === bioSt.pawns[2].id, 'Wounded colonist prioritized for Bionic upgrade');
  assert(bioRes.implantId === 'bionic_heart', `Wounded colonist receives Bionic Heart (got ${bioRes.implantId})`);
  assert(
    bioSt.resources.steel === bSteelPre - heartCost.steel &&
      (bioSt.resources.component ?? 0) === bCompPre - heartCost.component &&
      bioSt.resources.medicine === bMedPre - heartCost.medicine &&
      bioSt.resources.silver === bSilverPre - heartCost.silver,
    'Exact real Steel, Components, Medicine & Silver deducted for autonomous Bionic Surgery',
  );
  assert(Boolean(bioRes.note) && !RAW_SNAKE_CASE_RE.test(bioRes.note!), `Plain-English bionic note (${bioRes.note})`);
  assert(utf8Bytes(bioSt.livingExpansion?.rimworldMedQual) <= 900, 'Bionic state persisted <= 900 B');

  // Cooldown enforced & cleared by releaseIndustry
  const bioCd = stepAutopilotMedMoodCare(bioSt);
  assert(!bioCd.acted && bioCd.reason === 'cooldown', `Bionic cooldown enforced (${AUTO_BIONIC_SURGERY_COOLDOWN_SEC}s)`);
  releaseIndustry(bioSt);
  bioSt.resources.steel += 120;
  bioSt.resources.component = (bioSt.resources.component ?? 0) + 8;
  bioSt.resources.medicine += 6;
  bioSt.resources.silver += 350;
  // End-to-end via stepAutoIndustry(s)
  const beforeStepIndSilver = bioSt.resources.silver;
  stepAutoIndustry(bioSt);
  assert(
    bioSt.resources.silver < beforeStepIndSilver,
    'stepAutoIndustry(s) executes stepAutopilotMedMoodCare(s) end-to-end after releaseIndustry',
  );

  // =========================================================================
  // 6. Leader LLM Read-Only Telemetry (civ.medMood) & <= 1600 / <= 1650 Budgets
  // =========================================================================
  // 6A. Day 1-7 strictly omits civ.medMood even when seeded
  const day7Tel = makeWave62Colony(620320, { day: 7, bareEarly: true });
  seedMedQualOnState(day7Tel, d7Med);
  seedMoodMentalOnState(day7Tel, makeRichMoodState(day7Tel, { inspiredColonistIdx: 1, withRooms: true }));
  const day7TelBefore = JSON.stringify(day7Tel);
  const day7Brief = buildColonyBrief(day7Tel);
  const day7Json = JSON.stringify(day7Brief);
  assert(day7Brief.civ.medMood === undefined, 'Day 1-7 strictly omits civ.medMood');
  assert(day7Json.length <= 1600, `Day 7 brief stays <= 1600 chars (got ${day7Json.length})`);
  assert(day7TelBefore === JSON.stringify(day7Tel), 'Suite 108: Day 7 brief causes ZERO state mutation');
  for (const p of day7Tel.pawns) {
    assert(!day7Json.includes(p.name), `Zero PII: Day 7 brief never leaks name "${p.name}"`);
  }

  // 6B. Day 10 all-zero med/mood state omits civ.medMood
  const day10Zero = makeWave62Colony(620321, { day: 10, bareEarly: true });
  seedMedQualOnState(day10Zero, createRimworldMedicalQualityState(6221, 10, day10Zero.colonyName));
  seedMoodMentalOnState(day10Zero, createRimworldMoodMentalState({ seed: 6222, day: 10 }));
  const day10ZeroBrief = buildColonyBrief(day10Zero);
  assert(day10ZeroBrief.civ.medMood === undefined, 'Day 10 all-zero med/mood omits civ.medMood');
  assert(
    JSON.stringify(day10ZeroBrief).length <= 1600,
    `Day 10 all-zero brief <= 1600 chars (got ${JSON.stringify(day10ZeroBrief).length})`,
  );

  // 6C. All 4 wire formats decode accurately with ZERO state mutation (Suite 108)
  for (const fmt of ['compact_obj', 'wrapped_obj', 'string', 'full_obj'] as const) {
    const st = makeWave62Colony(620322, { day: 14 });
    const med = createRimworldMedicalQualityState(6223, 14, st.colonyName);
    triggerDiseaseOutbreak(med, {
      colonistId: st.pawns[0].id,
      colonistName: st.pawns[0].name,
      diseaseId: 'plague',
      day: 14,
      initialSeverity: 0.62,
      initialImmunity: 0.35,
    });
    triggerDiseaseOutbreak(med, {
      colonistId: st.pawns[1].id,
      colonistName: st.pawns[1].name,
      diseaseId: 'flu',
      day: 14,
      initialSeverity: 0.25,
      initialImmunity: 0.40,
    });
    const mood = makeRichMoodState(st, {
      inspiredColonistIdx: 1,
      minorBreakColonistIdx: 2,
      withRooms: true,
    });
    seedMedQualOnState(st, med, fmt);
    seedMoodMentalOnState(st, mood, fmt);
    const snap = JSON.stringify(st);
    const ctx = adviserContext(st);
    assert(snap === JSON.stringify(st), `Suite 108: read-only decode (${fmt}) performs ZERO mutation`);
    assert(
      ctx.medMood?.diseases === 2 &&
        ctx.medMood?.worstGap === 27 &&
        ctx.medMood?.breaks === 1 &&
        ctx.medMood?.inspirations === 1 &&
        (ctx.medMood?.avgRoom ?? 0) > 40,
      `Wire format "${fmt}" decodes exact civ.medMood (${JSON.stringify(ctx.medMood)})`,
    );
  }

  // 6D. Max-Stress Late-Game Brief <= 1650 chars, zero mutation, zero PII/secret leaks
  const stressSecret = 'sk-proj-Wave62SecretMedMoodToken998877';
  const stress = makeWave62Colony(620323, {
    day: 26,
    wood: 500,
    steel: 500,
    meal: 120,
    silver: 900,
    medicine: 20,
    component: 20,
    withHospital: true,
    withVitalsTemp: true,
    withVenues: true,
  });
  stress.colonyName = `Citadel ${stressSecret}`;
  const slx = stress.landing?.x ?? 24;
  const sly = stress.landing?.y ?? 24;
  placeStructure(stress, slx + 1, sly + 1, 'xeno_forge');
  placeStructure(stress, slx + 2, sly + 1, 'zero_point_gen');
  placeStructure(stress, slx + 3, sly + 1, 'school_desk');
  markGridDirty(stress);

  registerAutonomousCity(stress, {
    cityId: 'echo_w62_city_1',
    cityName: 'Dawnwatch',
    factionId: 'traders',
    leader: {
      id: 'off_w62_1',
      name: 'Mayor Lin',
      title: 'mayor',
      trait: 'mercantile',
      approval: 86,
      tenureDays: 14,
    },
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
  const w31Horses = spawnWildHorses([], 26, 6223, 2);
  const w31Gov = { ...createInitialGovernmentState({ lastStepDay: 26 }), dictatorshipDrift: 38 };
  const w31Pets = createMayorPetsCivState();
  w31Pets.pets = adoptCompanionPet(w31Pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stress.pawns[0].id,
    bondedMasterName: stress.pawns[0].name,
    day: 26,
    seed: 6223,
  }).pets;
  attachWave31AdviserState(stress, {
    horses: w31Horses,
    norland: w31Court,
    government: w31Gov,
    mayorPets: w31Pets,
  });

  const em = createInitialEmergentSandboxState(6223);
  em.aiSchism.stage = 'civic_proposal';
  em.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(em, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(em, {
    id: 'nem-w62',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(em, nem.returnDay);
  attachWave33EmergentState(stress, em);

  let fed = createInitialFederationState({
    seed: 6223,
    day: 26,
    charterName: 'Frontier Union',
    homeName: 'Home',
    homePopulation: 4,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  fed = addFederationMember(fed, {
    id: 'east_haven',
    name: 'East Haven',
    population: 8,
    garrisonPower: 60,
    loyalty: 40,
  }).state;
  attachWave35FederationState(stress, fed);

  let orb = createInitialCommsOrbitalPodsState({ seed: 6223, day: 26 });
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

  let anom = createInitialAnomalyOdysseyState({ seed: 6223, day: 26 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500 };
  anom = awakenVoidMonolith(anom, { day: 26, resources: anomPool }).state;
  anom = buildContainmentCell(anom, { x: 12, y: 12, resources: anomPool }).state;
  anom = captureAnomalyEntity(anom, {
    entityId: 'sightstealer',
    cellId: anom.cells[0].id,
    day: 26,
    resources: anomPool,
  }).state;
  anom = installOrUpgradeGravshipModule(anom, {
    moduleId: 'gravcore',
    resources: anomPool,
    unlockedTechs: ['electricity', 'gravship_propulsion'],
  }).state;
  anom = installOrUpgradeGravshipModule(anom, {
    moduleId: 'thrusters',
    resources: anomPool,
    unlockedTechs: ['electricity', 'gravship_propulsion'],
  }).state;
  anom = refuelGravship(anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stress, anom);
  attachWave40HelperMechs(stress, [{ id: 'm1', kind: 'lifter', active: true, builtDay: 20 }]);

  const siege = createInitialStrategicSiegeState(6223, 26);
  launchStrategicRaid(siege, {
    colonyDay: 26,
    colonyWealth: 20000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: {
      width: stress.width,
      height: stress.height,
      colonyCenter: { x: Math.floor(stress.width / 2), y: Math.floor(stress.height / 2) },
      walls: [],
      turrets: [],
      interiorTargets: [],
    },
  });
  attachWave41StrategicSiegeState(stress, siege);

  const off = createOffworldMigrationState(6223, 26);
  foundDaughterColony(off, {
    day: 20,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_f1', name: 'Rowan Vance', isAdult: true }],
    supplies: createColonySupplyPool({ wood: 500, steel: 300, meal: 100, silver: 500 }),
  });
  const geo = createRivalGeopoliticsState(6223, 26);
  const town = createLivingTownMemoirsState(6223, 26, 'summer');
  hostTownFestival(town, 'summer_solstice_games', createTownFestivalSupplyPool({ meal: 40, wood: 80, silver: 120 }), {
    day: 26,
    season: 'summer',
    participants: stress.pawns.map(p => ({ id: p.id, name: p.name })),
    colonyPopulation: stress.pawns.length,
    colonyName: stress.colonyName,
  });
  stress.livingExpansion = {
    ...(stress.livingExpansion ?? {}),
    offworld: { v: OFFWORLD_MIGRATION_SAVE_VERSION, d: 26, p: JSON.parse(serializeOffworldMigration(off)) },
    rivalGeopolitics: { v: RIVAL_GEOPOLITICS_SAVE_VERSION, d: 26, p: JSON.parse(serializeRivalGeopolitics(geo)) },
    townMemoirs: { v: LIVING_TOWN_MEMOIRS_SAVE_VERSION, d: 26, p: JSON.parse(serializeLivingTownMemoirs(town)) },
  };
  const stressMed = createRimworldMedicalQualityState(6223, 26, stress.colonyName);
  triggerDiseaseOutbreak(stressMed, {
    colonistId: stress.pawns[0].id,
    colonistName: stress.pawns[0].name,
    diseaseId: 'malaria',
    day: 26,
    initialSeverity: 0.54,
    initialImmunity: 0.30,
  });
  seedMedQualOnState(stress, stressMed);
  seedMoodMentalOnState(
    stress,
    makeRichMoodState(stress, { inspiredColonistIdx: 1, minorBreakColonistIdx: 2, withRooms: true }),
  );
  const stressBefore = JSON.stringify(stress);
  const stressBrief = buildColonyBrief(stress);
  const stressJson = JSON.stringify(stressBrief);
  assert(
    stressJson.length <= 1650,
    `Max-stress late-game brief STRICTLY <= 1650 chars (got ${stressJson.length})`,
  );
  assert(stressBefore === JSON.stringify(stress), 'Suite 108: max-stress brief causes ZERO state mutation');
  assert(!stressJson.includes(stressSecret), 'Zero secret leaks in brief');
  for (const p of stress.pawns) {
    assert(!stressJson.includes(p.name), `Zero PII: max-stress brief never leaks colonist name "${p.name}"`);
  }

  // =========================================================================
  // 7. Leader-Only Directives: Parsing, Real Costs, Atomic Rollback & Crew Isolation
  // =========================================================================
  // 7A. parseLeaderDirectives validation & injection/secret blocking
  const secretToken = 'sk-ant-Wave62SecretBlocked9911';
  const parsedGood = parseLeaderDirectives(
    {
      tend_disease_outbreak: { diseaseId: 'plague', medicineTier: 'industrial' },
      commission_bionic_implant: { implantId: 'bionic_heart', colonistName: 'Bram' },
      launch_joy_variety_drive: { joyKind: 'tavern_brew' },
    },
    secretToken,
  );
  assert(
    Boolean(parsedGood?.tend_disease_outbreak) &&
      Boolean(parsedGood?.commission_bionic_implant) &&
      Boolean(parsedGood?.launch_joy_variety_drive),
    'parseLeaderDirectives parses all 3 valid Wave 62 directives',
  );
  const parsedBad = parseLeaderDirectives(
    {
      tend_disease_outbreak: { diseaseId: 'fake_plague', colonistName: secretToken },
      commission_bionic_implant: { implantId: 'bionic_heart', colonistName: '<script>alert(1)</script>', extra: 1 },
      launch_joy_variety_drive: { joyKind: 'infinite_money_glitch' },
    },
    secretToken,
  );
  assert(parsedBad === undefined, 'parseLeaderDirectives safely rejects invalid/secret/HTML payloads');

  // 7B. Directive 1: tend_disease_outbreak
  const d7Dir = makeWave62Colony(620324, { day: 7, medicine: 5, withHospital: true });
  seedMedQualOnState(d7Dir, d7Med);
  const rTendDay7 = applyCivDirectives(d7Dir, { tend_disease_outbreak: true });
  assert(
    !rTendDay7.diseaseOutbreakTended && rTendDay7.rejected.length > 0 && d7Dir.resources.medicine === 5,
    `tend_disease_outbreak rejected on Day 7 (< ${LEADER_TEND_OUTBREAK_MIN_DAY}) with zero deduction`,
  );

  const lTend = makeWave62Colony(620325, {
    day: 10,
    medicine: 4,
    doctorSkill: 14,
    withHospital: true,
    withVitalsTemp: true,
  });
  const rTendNoCase = applyCivDirectives(lTend, { tend_disease_outbreak: true });
  assert(
    !rTendNoCase.diseaseOutbreakTended && lTend.resources.medicine === 4,
    'tend_disease_outbreak rejected when no active disease cases exist',
  );

  const lTendMed = createRimworldMedicalQualityState(6225, 10, lTend.colonyName);
  triggerDiseaseOutbreak(lTendMed, {
    colonistId: lTend.pawns[2].id,
    colonistName: lTend.pawns[2].name,
    diseaseId: 'muscle_parasites',
    day: 10,
  });
  triggerDiseaseOutbreak(lTendMed, {
    colonistId: lTend.pawns[1].id,
    colonistName: lTend.pawns[1].name,
    diseaseId: 'malaria',
    day: 10,
    initialSeverity: 0.48,
    initialImmunity: 0.20,
  });
  seedMedQualOnState(lTend, lTendMed);

  // Zero medicine shortfall
  lTend.resources.medicine = 0;
  const rTendNoMed = applyCivDirectives(lTend, { tend_disease_outbreak: true });
  assert(
    !rTendNoMed.diseaseOutbreakTended && rTendNoMed.rejected.length > 0 && lTend.resources.medicine === 0,
    'tend_disease_outbreak rejected with 0 Medicine (ZERO freebies)',
  );

  // Paid execution on lethal Malaria
  lTend.resources.medicine = 4;
  const rTendOk = applyCivDirectives(lTend, { tend_disease_outbreak: true });
  assert(
    Boolean(rTendOk.diseaseOutbreakTended) &&
      lTend.resources.medicine === 4 - LEADER_TEND_OUTBREAK_MEDICINE_COST &&
      rTendOk.diseaseOutbreakTended!.includes('Malaria') &&
      !RAW_SNAKE_CASE_RE.test(rTendOk.diseaseOutbreakTended!),
    `tend_disease_outbreak spent exact 1 Medicine on lethal Malaria (${rTendOk.diseaseOutbreakTended})`,
  );
  assert(
    Boolean(getCivDirectives(lTend)?.lastDiseaseTendOutcome),
    'getCivDirectives exposes lastDiseaseTendOutcome',
  );
  const tendedCaseAfter = readMedQualFromState(lTend).activeCases.find(c => c.diseaseId === 'malaria');
  assert(
    Boolean(tendedCaseAfter && tendedCaseAfter.tendCount === 1 && tendedCaseAfter.activeTendQuality > 0.7),
    'Hospital-boosted tend persisted accurately to rimworldMedQual',
  );

  // Atomic rollback trap for tend_disease_outbreak
  const tendTrap = makeWave62Colony(620326, { day: 10, medicine: 5, withHospital: true });
  const trapMedState = createRimworldMedicalQualityState(6226, 10, tendTrap.colonyName);
  triggerDiseaseOutbreak(trapMedState, {
    colonistId: tendTrap.pawns[1].id,
    colonistName: tendTrap.pawns[1].name,
    diseaseId: 'plague',
    day: 10,
  });
  const trapInitialCompact = JSON.parse(serializeMedicalQualityForSave(trapMedState));
  const trapContainer: Record<string, unknown> = {};
  Object.defineProperty(trapContainer, 'rimworldMedQual', {
    configurable: true,
    enumerable: true,
    get: () => trapInitialCompact,
    set: () => {
      throw new Error('simulated_persist_failure');
    },
  });
  tendTrap.livingExpansion = trapContainer;
  const rTendTrap = applyCivDirectives(tendTrap, { tend_disease_outbreak: true });
  assert(
    !rTendTrap.diseaseOutbreakTended &&
      tendTrap.resources.medicine === 5 &&
      rTendTrap.rejected.some(m => m.includes('rolled back')),
    'tend_disease_outbreak atomically rolls back Medicine on persistence failure',
  );

  // 7C. Directive 2: commission_bionic_implant
  const bDay11 = makeWave62Colony(620327, { day: LEADER_BIONIC_IMPLANT_MIN_DAY - 1, withHospital: true, doctorSkill: 12 });
  const rBio11 = applyCivDirectives(bDay11, { commission_bionic_implant: 'bionic_heart' });
  assert(!rBio11.bionicImplantCommissioned && bDay11.resources.silver === 450, 'commission_bionic_implant rejected before Day 12');

  const bNoBed = makeWave62Colony(620328, { day: 14, withHospital: false, doctorSkill: 12 });
  assert(
    !applyCivDirectives(bNoBed, { commission_bionic_implant: 'bionic_heart' }).bionicImplantCommissioned,
    'commission_bionic_implant requires Hospital Bed',
  );

  const bLowDoc = makeWave62Colony(620329, {
    day: 14,
    withHospital: true,
    doctorSkill: LEADER_BIONIC_MIN_DOCTOR_SKILL - 1,
  });
  assert(
    !applyCivDirectives(bLowDoc, { commission_bionic_implant: 'bionic_heart' }).bionicImplantCommissioned,
    `commission_bionic_implant requires doctor Medical >= ${LEADER_BIONIC_MIN_DOCTOR_SKILL}`,
  );

  const bDir = makeWave62Colony(620330, {
    day: 16,
    withHospital: true,
    withVitalsTemp: true,
    doctorSkill: 16,
    steel: 160,
    component: 10,
    medicine: 8,
    silver: 600,
  });
  const targetPawn = bDir.pawns[1];

  // Unknown named colonist rejected with zero cost
  const rBioGhost = applyCivDirectives(bDir, {
    commission_bionic_implant: { implantId: 'bionic_eyes', colonistName: 'Nonexistent Settler' },
  });
  assert(!rBioGhost.bionicImplantCommissioned && bDir.resources.steel === 160, 'Unknown named colonist rejected with zero deduction');

  // Exact shortfall (-1 component) rejected with zero cost
  const eyeCost = BIONIC_IMPLANT_CATALOG.bionic_eyes.cost;
  bDir.resources.component = eyeCost.component - 1;
  const rBioShort = applyCivDirectives(bDir, {
    commission_bionic_implant: { implantId: 'bionic_eyes', colonistName: targetPawn.name },
  });
  assert(
    !rBioShort.bionicImplantCommissioned &&
      bDir.resources.steel === 160 &&
      bDir.resources.component === eyeCost.component - 1 &&
      bDir.resources.silver === 600,
    'Insufficient Components rejects bionic surgery with ZERO deductions',
  );

  // Paid execution on named colonist + consumes surgeon's inspired_surgery!
  bDir.resources.component = 10;
  seedMoodMentalOnState(
    bDir,
    makeRichMoodState(bDir, { inspiredColonistIdx: 0, inspirationKind: 'inspired_surgery', withRooms: true }),
  );
  const rBioOk = applyCivDirectives(bDir, {
    commission_bionic_implant: { implantId: 'bionic_eyes', colonistName: targetPawn.name },
  });
  assert(
    Boolean(rBioOk.bionicImplantCommissioned) &&
      !RAW_SNAKE_CASE_RE.test(rBioOk.bionicImplantCommissioned!),
    `commission_bionic_implant executed on named colonist (${rBioOk.bionicImplantCommissioned})`,
  );
  assert(
    bDir.resources.steel === 160 - eyeCost.steel &&
      bDir.resources.component === 10 - eyeCost.component &&
      bDir.resources.medicine === 8 - eyeCost.medicine &&
      bDir.resources.silver === 600 - eyeCost.silver,
    'commission_bionic_implant deducted exact Steel/Component/Medicine/Silver catalog cost',
  );
  assert(
    Boolean(getCivDirectives(bDir)?.lastBionicImplantOutcome),
    'getCivDirectives exposes lastBionicImplantOutcome',
  );
  assert(
    readMoodMentalFromState(bDir).colonists[0].inspiration === null,
    'Surgeon inspired_surgery consumed cleanly on bionic surgery',
  );
  assert(utf8Bytes(bDir.livingExpansion?.rimworldMedQual) <= 900, 'Leader bionic persistence <= 900 B');

  // Duplicate implant rejected if installed
  const postBioMed = readMedQualFromState(bDir);
  const installedEyes = postBioMed.bionicLoadouts
    .find(r => r.colonistId === targetPawn.id)
    ?.implants.includes('bionic_eyes');
  if (installedEyes) {
    const steelAfter1 = bDir.resources.steel;
    const rBioDup = applyCivDirectives(bDir, {
      commission_bionic_implant: { implantId: 'bionic_eyes', colonistName: targetPawn.name },
    });
    assert(
      !rBioDup.bionicImplantCommissioned && bDir.resources.steel === steelAfter1,
      'Duplicate bionic implant rejected with zero deductions',
    );
  }

  // Atomic rollback trap for commission_bionic_implant
  const bioTrap = makeWave62Colony(620331, {
    day: 16,
    withHospital: true,
    doctorSkill: 16,
    steel: 200,
    component: 10,
    medicine: 8,
    silver: 600,
  });
  const bioTrapObj: Record<string, unknown> = {};
  Object.defineProperty(bioTrapObj, 'rimworldMedQual', {
    configurable: true,
    enumerable: true,
    get: () => undefined,
    set: () => {
      throw new Error('simulated_bionic_persist_fail');
    },
  });
  bioTrap.livingExpansion = bioTrapObj;
  const rBioTrap = applyCivDirectives(bioTrap, {
    commission_bionic_implant: { implantId: 'bionic_heart', colonistName: bioTrap.pawns[1].name },
  });
  assert(
    !rBioTrap.bionicImplantCommissioned &&
      bioTrap.resources.steel === 200 &&
      bioTrap.resources.component === 10 &&
      bioTrap.resources.medicine === 8 &&
      bioTrap.resources.silver === 600 &&
      rBioTrap.rejected.some(m => m.includes('rolled back')),
    'commission_bionic_implant atomically rolls back ALL 4 resources on persistence failure',
  );

  // 7D. Directive 3: launch_joy_variety_drive
  const jDay7 = makeWave62Colony(620332, { day: LEADER_JOY_DRIVE_MIN_DAY - 1, silver: 100, meal: 30 });
  const rJoy7 = applyCivDirectives(jDay7, { launch_joy_variety_drive: true });
  assert(!rJoy7.joyVarietyDriveLaunched && jDay7.resources.silver === 100, 'launch_joy_variety_drive rejected on Day 7');

  const jPoor = makeWave62Colony(620333, {
    day: 12,
    silver: LEADER_JOY_DRIVE_MIN_SILVER - 1,
    meal: 30,
    withVenues: true,
  });
  const rJoyNoSilv = applyCivDirectives(jPoor, { launch_joy_variety_drive: true });
  assert(
    !rJoyNoSilv.joyVarietyDriveLaunched && jPoor.resources.silver === LEADER_JOY_DRIVE_MIN_SILVER - 1 && jPoor.resources.meal === 30,
    'launch_joy_variety_drive rejects below Silver cost with zero deductions',
  );

  const jLowMeal = makeWave62Colony(620334, {
    day: 12,
    silver: 120,
    meal: LEADER_JOY_DRIVE_MIN_MEAL - 1,
    withVenues: true,
  });
  const rJoyNoMeal = applyCivDirectives(jLowMeal, { launch_joy_variety_drive: true });
  assert(
    !rJoyNoMeal.joyVarietyDriveLaunched && jLowMeal.resources.silver === 120 && jLowMeal.resources.meal === LEADER_JOY_DRIVE_MIN_MEAL - 1,
    'launch_joy_variety_drive protects safe Meal reserve floor with zero deductions',
  );

  // Full Joy Variety Drive execution: rotates venues, reduces boredom tolerance, calms Minor break (preserves Major break!)
  const jDir = makeWave62Colony(620335, { day: 12, silver: 150, meal: 32, mood: 54, withVenues: true });
  const preMood = makeRichMoodState(jDir, {
    boredSocial: true,
    minorBreakColonistIdx: 1,
    majorBreakColonistIdx: 2,
    withRooms: true,
  });
  seedMoodMentalOnState(jDir, preMood);
  const preMood0 = jDir.pawns[0].mood;
  const rJoyOk = applyCivDirectives(jDir, { launch_joy_variety_drive: true });
  assert(
    Boolean(rJoyOk.joyVarietyDriveLaunched) && !RAW_SNAKE_CASE_RE.test(rJoyOk.joyVarietyDriveLaunched!),
    `launch_joy_variety_drive succeeded in plain English (${rJoyOk.joyVarietyDriveLaunched})`,
  );
  assert(
    jDir.resources.silver === 150 - LEADER_JOY_DRIVE_SILVER_COST &&
      jDir.resources.meal === 32 - LEADER_JOY_DRIVE_MEAL_COST,
    `Deducted exact ${LEADER_JOY_DRIVE_SILVER_COST} Silver & ${LEADER_JOY_DRIVE_MEAL_COST} Meals`,
  );
  assert(
    Boolean(getCivDirectives(jDir)?.lastJoyVarietyDriveOutcome),
    'getCivDirectives exposes lastJoyVarietyDriveOutcome',
  );
  const postJoyMood = readMoodMentalFromState(jDir);
  assert(
    postJoyMood.colonists[0].joyTolerance.social_hearth < 86,
    `Boredom tolerance on stale Social Hearth reduced (86 -> ${postJoyMood.colonists[0].joyTolerance.social_hearth})`,
  );
  assert(
    postJoyMood.colonists[0].recentJoyKindsMask !== 1,
    'Rotated colonists to fresh recreation venues (distinct joy variety mask expanded)',
  );
  assert(
    postJoyMood.colonists[0].breakStress < 45,
    `Break stress reduced (45 -> ${postJoyMood.colonists[0].breakStress})`,
  );
  assert(
    postJoyMood.colonists[1].activeBreak === null,
    'Minor mental break (Sad Wander) calmed cleanly by Joy Variety Drive',
  );
  assert(
    postJoyMood.colonists[2].activeBreak?.id === 'tantrum',
    'Major mental break (Tantrum) NOT bypassed by Joy Variety Drive (authentic RimWorld balance)',
  );
  assert(jDir.pawns[0].mood > preMood0, 'Live colonist mood lifted by Joy Variety Drive');
  assert(utf8Bytes(jDir.livingExpansion?.rimworldMoodMental) <= 900, 'Joy drive persisted <= 900 B');

  // Atomic rollback trap for launch_joy_variety_drive
  const joyTrap = makeWave62Colony(620336, { day: 12, silver: 150, meal: 32, withVenues: true });
  const joyTrapObj: Record<string, unknown> = {};
  Object.defineProperty(joyTrapObj, 'rimworldMoodMental', {
    configurable: true,
    enumerable: true,
    get: () => undefined,
    set: () => {
      throw new Error('simulated_joy_persist_fail');
    },
  });
  joyTrap.livingExpansion = joyTrapObj;
  const joyTrapMood0 = joyTrap.pawns[0].mood;
  const rJoyTrap = applyCivDirectives(joyTrap, { launch_joy_variety_drive: true });
  assert(
    !rJoyTrap.joyVarietyDriveLaunched &&
      joyTrap.resources.silver === 150 &&
      joyTrap.resources.meal === 32 &&
      joyTrap.pawns[0].mood === joyTrapMood0 &&
      rJoyTrap.rejected.some(m => m.includes('rolled back')),
    'launch_joy_variety_drive atomically rolls back Silver, Meals & Pawn mood on failure',
  );

  // =========================================================================
  // 8. Hybrid Council & Suite 149 Strict Crew Isolation
  // =========================================================================
  const councilSt = makeWave62Colony(620337, {
    day: 16,
    withHospital: true,
    withVitalsTemp: true,
    withVenues: true,
    doctorSkill: 14,
    steel: 260,
    component: 12,
    medicine: 12,
    silver: 650,
    meal: 50,
  });
  const councilMed = createRimworldMedicalQualityState(6237, 16, councilSt.colonyName);
  triggerDiseaseOutbreak(councilMed, {
    colonistId: councilSt.pawns[1].id,
    colonistName: councilSt.pawns[1].name,
    diseaseId: 'plague',
    day: 16,
    initialSeverity: 0.45,
    initialImmunity: 0.20,
  });
  seedMedQualOnState(councilSt, councilMed);
  seedMoodMentalOnState(councilSt, makeRichMoodState(councilSt, { boredSocial: true, withRooms: true }));
  clearAdvice(councilSt);
  clearCouncilFeed(councilSt);

  const workBrief = briefFor(councilSt);
  const workCrew = crewFor(councilSt, workBrief);
  const civCtx = adviserContext(councilSt);
  assert(workBrief.options.length >= 2, `Council colony has >= 2 work options (got ${workBrief.options.length})`);
  assert(civCtx.medMood?.diseases === 1, 'Council civContext carries live civ.medMood telemetry');

  let capturedLeaderPrompt = '';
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
        return JSON.stringify({
          choice: 0,
          reason: 'Tend Plague immediately and refresh morale venues.',
          tend_disease_outbreak: 'plague',
          commission_bionic_implant: { implantId: 'bionic_heart', colonistName: councilSt.pawns[2].name },
          launch_joy_variety_drive: true,
        });
      }
      return JSON.stringify({
        choice: 0,
        reason: 'Assign best available worker to shift.',
        crew_speech: 'Heading straight to the work shift!',
      });
    },
  );
  assert(capturedLeaderPrompt.includes('"medMood"'), 'Leader prompt receives sanitized civ.medMood');
  assert(
    leaderVote.directives?.tend_disease_outbreak === 'plague' &&
      Boolean(leaderVote.directives?.commission_bionic_implant) &&
      leaderVote.directives?.launch_joy_variety_drive === true,
    'Hybrid Council Leader vote parsed all 3 Wave 62 directives cleanly',
  );

  // Suite 149: Crew attempting ANY of the 3 Wave 62 Leader directives MUST be strictly rejected!
  for (const forbiddenKey of [
    'tend_disease_outbreak',
    'commission_bionic_implant',
    'launch_joy_variety_drive',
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
          reason: 'Crew trying forbidden Leader directive.',
          [forbiddenKey]: true,
        });
      },
    );
    assert(
      crewAttempt.memberFailed === true && crewAttempt.worker === undefined,
      `Suite 149: Crew model strictly rejected when emitting "${forbiddenKey}"`,
    );
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 62 Track 3 Autopilot Medical Outbreak Tending / Inspired Masterwork Crafting / Late-Game Bionic Care & Leader LLM Med/Mood Directives: stepAutopilotMedMoodCare wired into stepAutoIndustry (Day 1-7 untouched, Suite 61/64/106/110/358/364 shields, lethal-first outbreak auto-tending beating Plague & Malaria with 1 real Medicine, Inspired Creativity Masterwork/Legendary crafting with single-use consumption & Steel/Cloth/Wood real costs, Day 16+ shielded Bionic Surgery), compact read-only civ.medMood telemetry (<=1600 early / <=1650 max-stress, Suite 108 zero-mutation & zero-PII/secret), and 3 paid atomic-rollback Leader-only directives (tend_disease_outbreak, commission_bionic_implant, launch_joy_variety_drive) with strict Suite 149 Crew isolation, <=900 B compact persistence, zero liveRuntimeBridge imports & zero non-seeded RNG',
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave62AutoLlmMedMood');

if (isCli) {
  runWave62AutoLlmMedMoodTests()
    .then(res => {
      console.log(`PASS [wave62AutoLlmMedMood]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
