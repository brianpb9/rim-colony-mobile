import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  ResearchTradeModal,
  buildWave54TechChainClarityViewModel,
} from '../src/components/ResearchTradeModal';
import {
  WatchBar,
  buildWave40CivPulseViewModel,
  buildWave49WatchCivGridBadge,
  buildWave54WatchBarMobileAudit,
  buildWatchBarViewModel,
} from '../src/components/WatchBar';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  createAlienTechAscensionState,
  serializeAlienTechAscension,
} from '../src/game/systems/alienTechAscension';
import { computeCityMasterplan } from '../src/game/systems/cityMasterplan';
import {
  LIVING_TOWN_MEMOIRS_SAVE_VERSION,
  createLivingTownMemoirsState,
  serializeLivingTownMemoirs,
} from '../src/game/systems/livingTownMemoirs';
import {
  OFFWORLD_MIGRATION_SAVE_VERSION,
  createOffworldMigrationState,
  serializeOffworldMigration,
} from '../src/game/systems/offworldMigration';
import {
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  createRivalGeopoliticsState,
  serializeRivalGeopolitics,
} from '../src/game/systems/rivalGeopolitics';
import type { GameState, Structure, StructureType, TechId } from '../src/game/types';

export interface Wave54WatchResearchUxPolishReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|sekolah|anak|kampung)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:xeno_lab|xeno_forge|android_cradle|synth_kitchen|zero_point_gen|bio_alloy_wall|dream_dome|grav_pad|phase_gate|school_desk|raw_food|ship_reactor|ship_beam|ship_engine|ship_ai_core|ship_casket|precision_turrets|medicine_craft|bionic_surgery|verdant_gaia|crystalline_forge|archon_relic_world|crimson_frontier|spring_blossom_fair|midsummer_harvest_revel|autumn_lantern_parade|winter_hearth_solstice|harvest_feast|victory_toast|winter_hearth|founding_day|crusade_ultimatum|daughter_colony_raid|frontier_raid|leader_ai|crew_ai|wood_wall|stone_wall|pawn_[a-z0-9_]+|col_[a-z0-9_]+)\b/i;

function resolveProjectRoot(): string {
  const candidates = [process.cwd(), path.resolve(process.cwd(), '..')];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'App.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const prop of Object.values(value as Record<string, unknown>)) {
    if (prop && typeof prop === 'object' && !Object.isFrozen(prop)) {
      deepFreeze(prop);
    }
  }
  return value;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos += 1;
        break;
      }
      pos += 1;
    }
    idx = pos;
  }
  return tags;
}

type Wave54TestState = GameState & {
  livingExpansion?: Record<string, unknown>;
  civicPolitics16?: Record<string, unknown>;
  wave50Offworld?: unknown;
  wave53RivalGeopolitics?: unknown;
  wave53TownMemoirs?: unknown;
};

function makeBlankColony(seed: number, day = 1): Wave54TestState {
  const s = runWithClock({ rng: seed, sequence: 54, remainder: 0 }, () =>
    createInitialGameState(
      'Aurora Reach',
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  ) as Wave54TestState;

  s.day = day;
  s.hour = 11.5;
  s.gameTime = day * 240;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.nextEventAt = 1e7;
  s.crashPods = [];
  s.alerts = [];
  s.eventHistory = [];
  s.eventLog = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);

  const names = ['Elena Vance', 'Marcus Cole', 'Talia Reid'];
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.name = names[i] ?? `Colonist ${i + 1}`;
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = undefined;
    p.x = Math.floor(s.width / 2) - 1 + i;
    p.y = Math.floor(s.height / 2);
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.illness = null;
    p.mood = 78;
    p.skills.intellectual = i === 0 ? 12 : 7;
    p.skills.construction = 10;
    p.roles.researcher = i === 0;
    p.priorities.researcher = i === 0 ? 1 : 0;
  }
  if (s.pawns[0]) {
    s.pawns[0].isMayor = true;
    s.mayorId = s.pawns[0].id;
  }

  for (let y = 0; y < s.height; y += 1) {
    for (let x = 0; x < s.width; x += 1) {
      const tile = s.tiles[y][x];
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
      tile.filth = 0;
    }
  }

  s.landing = { x: Math.floor(s.width / 2), y: Math.floor(s.height / 2) };
  s.resources.wood = 140;
  s.resources.steel = 220;
  s.resources.stone = 120;
  s.resources.meal = 28;
  s.resources.raw_food = 32;
  s.resources.medicine = 10;
  s.resources.silver = 420;
  s.resources.component = 24;
  s.resources.chemfuel = 60;

  markGridDirty(s);
  return s;
}

function placeStructure(
  state: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  brokenDown = false
): void {
  const tile = state.tiles[y]?.[x];
  if (!tile) return;
  const maxHp = STRUCTURES[type].maxHp;
  tile.structure = {
    type,
    hp: maxHp,
    maxHp,
    ...(brokenDown ? { brokenDown: true } : {}),
  };
}

function buildBoxRoom(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall' = 'stone_wall',
  floor: 'wood_floor' | 'stone_floor' = 'stone_floor'
): void {
  const doorDx = Math.floor(w / 2);
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const x = x0 + dx;
      const y = y0 + dy;
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = floor;
      const isBorder = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      if (isBorder) {
        const st: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        placeStructure(state, x, y, st);
      } else {
        tile.structure = null;
      }
    }
  }
}

function buildMidGameColony(seed = 540201): Wave54TestState {
  const s = makeBlankColony(seed, 16);
  placeStructure(s, s.landing!.x, s.landing!.y, 'campfire');
  markGridDirty(s);
  const plan = computeCityMasterplan(s);

  s.research.unlocked.electricity = true;
  s.research.activeTech = 'armory';
  s.research.progress.armory = 95;

  // Enclosed lab with Research Desk + active scholar working at desk
  const ind = plan.districts.industrial_xeno.bounds;
  buildBoxRoom(s, ind.x + 1, ind.y + 1, 6, 5, 'stone_wall', 'stone_floor');
  const deskX = ind.x + 2;
  const deskY = ind.y + 2;
  placeStructure(s, deskX, deskY, 'research_bench');
  s.pawns[0].x = deskX + 0.5;
  s.pawns[0].y = deskY + 1.0;
  s.pawns[0].job = { type: 'research', targetX: deskX, targetY: deskY };

  // Enclosed Indoor Schoolhouse
  const sch = plan.districts.children_schoolhouse.bounds;
  buildBoxRoom(s, sch.x + 1, sch.y, 5, 4, 'wood_wall', 'wood_floor');
  placeStructure(s, sch.x + 2, sch.y + 1, 'school_desk');
  placeStructure(s, sch.x + 4, sch.y + 1, 'school_desk');

  // Power surplus: 2 solar panels + battery
  const sto = plan.districts.storage_quarter.bounds;
  placeStructure(s, sto.x + 2, sto.y + 1, 'solar_panel');
  placeStructure(s, sto.x + 3, sto.y + 1, 'solar_panel');
  placeStructure(s, sto.x + 4, sto.y + 1, 'battery');
  s.batteryCharge = 420;

  // Live Seasonal Festival in compact livingExpansion.townMemoirs
  const town = createLivingTownMemoirsState(seed, 16, 'spring');
  town.activeFestival = {
    id: 'spring_blossom_fair',
    name: 'Spring Blossom Fair',
    category: 'seasonal',
    season: 'spring',
    visualTheme: 'blossom_parade',
    startedDay: 16,
    endsOnDay: 17,
    attendeeCount: 3,
    attendanceRate: 100,
    moraleBoost: 8,
    unityBoost: 8,
    neighborGoodwillDelta: 5,
    invitedNeighborName: 'Ironbound Guild',
    featuredColonistNames: ['Elena Vance', 'Marcus Cole'],
    honoreeNames: ['Elena Vance'],
  };

  s.livingExpansion = {
    townMemoirs: {
      v: LIVING_TOWN_MEMOIRS_SAVE_VERSION,
      d: 16,
      p: JSON.parse(serializeLivingTownMemoirs(town)),
    },
  };

  markGridDirty(s);
  return s;
}

function buildAlienAscensionColony(seed = 540301): Wave54TestState {
  const s = buildMidGameColony(seed);
  s.day = 34;
  s.gameTime = 34 * 240;
  const plan = computeCityMasterplan(s);

  const techs: TechId[] = [
    'horticulture',
    'electricity',
    'stonecutting',
    'armory',
    'medicine_craft',
    'precision_turrets',
    'starship',
  ];
  for (const id of techs) {
    s.research.unlocked[id] = true;
  }
  s.research.activeTech = null;

  // Build all 5 physical Alien facilities (+ 1 broken xeno_lab to test broken honesty)
  const ind = plan.districts.industrial_xeno.bounds;
  buildBoxRoom(s, ind.x + 7, ind.y + 1, 6, 5, 'stone_wall', 'stone_floor');
  placeStructure(s, ind.x + 8, ind.y + 2, 'xeno_lab');
  placeStructure(s, ind.x + 9, ind.y + 2, 'xeno_forge');
  placeStructure(s, ind.x + 10, ind.y + 2, 'zero_point_gen');
  placeStructure(s, ind.x + 8, ind.y + 3, 'android_cradle');
  placeStructure(s, ind.x + 9, ind.y + 3, 'synth_kitchen');
  placeStructure(s, ind.x + 11, ind.y + 2, 'xeno_lab', true);

  // Active Xeno-Decoding project in compact livingExpansion.alienAscension
  const alien = createAlienTechAscensionState(seed, 34);
  alien.salvage.xeno_core = 4;
  alien.salvage.phase_alloy = 4;
  alien.salvage.bio_circuit = 4;
  alien.salvage.zero_point_cell = 4;
  alien.unlockedTechs.push('phase_lance_rifle', 'zero_point_generator');
  alien.activeDecoding = {
    blueprintId: 'xeno_android_chassis',
    startedDay: 33,
    durationDays: 3,
    progressDays: 1.5,
    scientistName: s.pawns[0].name,
    eurekaCount: 1,
    glitchCount: 0,
  };

  s.livingExpansion = {
    ...(s.livingExpansion ?? {}),
    alienAscension: {
      v: ALIEN_ASCENSION_SAVE_VERSION,
      d: 34,
      p: JSON.parse(serializeAlienTechAscension(alien)),
    },
  };

  markGridDirty(s);
  return s;
}

function buildExoplanetWorld2Colony(seed = 540401): Wave54TestState {
  const s = buildAlienAscensionColony(seed);
  s.colonyName = 'Gaia Bastion';
  s.day = 4;
  s.gameTime = 4 * 240;

  const offworld = createOffworldMigrationState(seed, 4);
  offworld.worldNumber = 2;
  offworld.currentExoplanetId = 'verdant_gaia';
  offworld.currentPlanetName = 'Verdant Gaia-IV';
  offworld.totalMigrationsCompleted = 1;

  s.livingExpansion = {
    ...(s.livingExpansion ?? {}),
    activeExoplanet: {
      id: 'verdant_gaia',
      name: 'Verdant Gaia-IV',
      worldNumber: 2,
      dynastyName: 'House Vance',
      vesselMode: 'starship',
      originColonyName: 'Aurora Reach',
    },
    offworld: {
      v: OFFWORLD_MIGRATION_SAVE_VERSION,
      d: 4,
      p: JSON.parse(serializeOffworldMigration(offworld)),
    },
  };

  markGridDirty(s);
  return s;
}

export function runWave54WatchResearchUxPolishTests(): Wave54WatchResearchUxPolishReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`wave54WatchResearchUxPolish failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Day 1 Camp: Pure Zero-Mutation & Determinism (Deep-Freeze)
  // =========================================================================
  {
    const day1 = makeBlankColony(540101, 1);
    const beforeJson = JSON.stringify(day1);
    const frozenDay1 = deepFreeze(structuredClone(day1));

    const watchAudit1 = buildWave54WatchBarMobileAudit(day1);
    const watchAudit2 = buildWave54WatchBarMobileAudit(frozenDay1);
    const techVm1 = buildWave54TechChainClarityViewModel(day1);
    const techVm2 = buildWave54TechChainClarityViewModel(frozenDay1);

    check(JSON.stringify(day1) === beforeJson, 'Day 1 ViewModels perform ZERO state mutation');
    check(
      JSON.stringify(watchAudit1) === JSON.stringify(watchAudit2) &&
        JSON.stringify(techVm1) === JSON.stringify(techVm2),
      'Day 1 ViewModels are 100% deterministic across mutable and deep-frozen state'
    );
    check(
      watchAudit1.worldNumber === 1 &&
        watchAudit1.isExoplanet === false &&
        watchAudit1.activeWorldLabel === 'World #1 · Homeworld',
      `Day 1 WatchBar audit identifies World #1 · Homeworld (got "${watchAudit1.activeWorldLabel}")`
    );
    check(
      watchAudit1.activeFestivalLabel === null &&
        watchAudit1.urgentAlertKind === null &&
        watchAudit1.urgentAlertLabel === null,
      'Calm Day 1 reports no live festival and no urgent raid/ultimatum alert'
    );
    check(
      watchAudit1.gridHealthLabel.includes('Grid ') &&
        watchAudit1.gridHealthLabel.includes('School Pending'),
      `Day 1 WatchBar audit formats gridHealthLabel cleanly ("${watchAudit1.gridHealthLabel}")`
    );

    check(
      techVm1.steps.length === 6 &&
        techVm1.steps.map((st) => st.label).join(' -> ') ===
          'Electricity -> Armory -> Precision Turrets -> Fabrication & Bionics -> Modular Starship -> Xeno-Decoding & Exoplanet Ascension',
      'Day 1 Tech Chain Clarity VM exposes exact 6-step Civilization Tech & Alien Ascension Path'
    );
    check(
      techVm1.completedSteps === 0 &&
        techVm1.steps[0].status === 'active' &&
        techVm1.steps[0].etaLabel === 'Build Research Desk' &&
        techVm1.steps[1].status === 'locked' &&
        techVm1.steps[2].status === 'locked',
      'Day 1 marks default active Electricity project (Build Research Desk ETA) and downstream Armory / Turrets locked'
    );
    const unselectedDay1 = structuredClone(day1);
    unselectedDay1.research.activeTech = null;
    const unselectedVm = buildWave54TechChainClarityViewModel(deepFreeze(unselectedDay1));
    check(
      unselectedVm.steps[0].status === 'ready' &&
        unselectedVm.steps[0].canSelect === true &&
        unselectedVm.activeResearchName === null,
      'Day 1 with no active project marks Electricity ready to select in 1 tap'
    );
    check(
      techVm1.alienFacilities.map((f) => f.label).join('|') ===
        'Xeno-Decoding Lab|Xeno-Forge Foundry|Zero-Point Reactor|Android Ascension Cradle|Molecular Synth-Kitchen',
      'Day 1 exposes all 5 physical Alien facility build-unlock indicators in plain English'
    );
    check(
      techVm1.alienFacilities.every((f) => f.status === 'tech_locked') &&
        techVm1.alienFacilities.find((f) => f.id === 'zero_point_gen')?.powerBadge === '+5,000W Clean Power',
      'Day 1 marks all 5 Alien facilities tech-locked and highlights +5,000W Clean Power on Zero-Point Reactor'
    );
    check(
      !JSON.stringify(watchAudit1).includes('NaN') && !JSON.stringify(techVm1).includes('NaN'),
      'Day 1 ViewModels contain zero NaN'
    );
    check(
      !FORBIDDEN_RAW_SNAKE_IDS.test(watchAudit1.statusSummaryLine) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(techVm1.summaryLine),
      'Day 1 summary lines contain 0 raw snake_case leaks'
    );
  }

  // =========================================================================
  // 2. Mid-Game: Active Scholar ETA, Seasonal Festival & Urgent Alert Priority
  // =========================================================================
  {
    const mid = buildMidGameColony(540201);
    const beforeMid = JSON.stringify(mid);
    const frozenMid = deepFreeze(structuredClone(mid));

    const midAudit = buildWave54WatchBarMobileAudit(frozenMid);
    const midTech = buildWave54TechChainClarityViewModel(frozenMid);
    check(JSON.stringify(mid) === beforeMid, 'Mid-Game ViewModels perform ZERO state mutation');
    check(
      midAudit.activeFestivalName === 'Spring Blossom Fair' &&
        midAudit.activeFestivalLabel === 'Festival Live · Spring Blossom Fair',
      `Mid-Game WatchBar audit surfaces live Seasonal Festival ("${midAudit.activeFestivalLabel}")`
    );
    check(
      midAudit.schoolhouseActive === true &&
        midAudit.powerHeadroomW > 0 &&
        midAudit.gridHealthLabel.includes('School Active') &&
        midAudit.gridHealthLabel.includes('W'),
      `Mid-Game WatchBar audit surfaces School Active & positive power headroom ("${midAudit.gridHealthLabel}")`
    );
    check(
      midTech.completedSteps === 1 &&
        midTech.activeResearchName === 'Composite Armory' &&
        midTech.researchRateRpPerSec > 0 &&
        midTech.activeResearchEtaLabel.startsWith('ETA ~'),
      `Mid-Game Tech Clarity VM computes live research ETA ("${midTech.activeResearchEtaLabel}")`
    );
    const facMap = Object.fromEntries(midTech.alienFacilities.map((f) => [f.id, f]));
    check(
      facMap.xeno_lab.status === 'ready_to_build' &&
        facMap.zero_point_gen.status === 'ready_to_build' &&
        facMap.synth_kitchen.status === 'ready_to_build' &&
        facMap.xeno_forge.status === 'tech_locked' &&
        facMap.android_cradle.status === 'tech_locked',
      'Electricity unlocks Xeno-Decoding Lab, Zero-Point Reactor & Molecular Synth-Kitchen while Armory gates Xeno-Forge & Android Cradle'
    );

    // 2b. Wave 13 Tavern Festival fallback
    const tavernFest = makeBlankColony(540202, 12);
    tavernFest.civicPolitics16 = {
      festivalHistory: [{ id: 'fest-1', kind: 'harvest_feast', day: 12 }],
    };
    const tavernAudit = buildWave54WatchBarMobileAudit(deepFreeze(structuredClone(tavernFest)));
    check(
      tavernAudit.activeFestivalLabel === 'Festival Live · Harvest Feast',
      `Wave 13 Tavern Festival surfaces cleanly ("${tavernAudit.activeFestivalLabel}")`
    );

    // 2c. Urgent Alert Priority: Frontier Raid < Daughter Colony Raid < Crusade Ultimatum
    const alertState = structuredClone(mid);
    const raider1 = {
      ...structuredClone(alertState.pawns[0]),
      id: 'raider_w54_1',
      name: 'Ash Marauder',
      faction: 'raider' as const,
      isMayor: false,
      dead: false,
      downed: false,
      fleeing: false,
      x: 8.5,
      y: 8.5,
    };
    alertState.pawns.push(raider1);
    const frontierAudit = buildWave54WatchBarMobileAudit(deepFreeze(structuredClone(alertState)));
    check(
      frontierAudit.urgentAlertKind === 'frontier_raid' &&
        frontierAudit.urgentAlertLabel === 'Frontier Raid · 1 Raider at Camp',
      `Frontier Raid surfaces accurately ("${frontierAudit.urgentAlertLabel}")`
    );

    const offworldRaid = createOffworldMigrationState(540203, 16);
    offworldRaid.daughterColonies.push({
      id: 'dc-1',
      name: 'Ironspire Outpost',
      regionName: 'Northern Ridge',
      specialization: 'mining_outpost',
      tier: 1,
      status: 'under_raid',
      foundedDay: 12,
      ageDays: 4,
      growthProgress: 25,
      population: 3,
      garrisonStrength: 40,
      integrity: 85,
      daysUntilNextTribute: 2,
      totalTributeShipments: 1,
      lastRaidDay: 16,
      raidsRepelled: 0,
      founders: [{ id: 'f1', name: 'Bram' }],
      activeRaid: {
        id: 'fr-1',
        startedDay: 16,
        deadlineDay: 18,
        raiderFaction: 'Iron Reavers',
        threatStrength: 62,
        reinforceCost: { steel: 40, meal: 12, silver: 60 },
      },
    });
    alertState.livingExpansion = {
      ...(alertState.livingExpansion ?? {}),
      offworld: {
        v: OFFWORLD_MIGRATION_SAVE_VERSION,
        d: 16,
        p: JSON.parse(serializeOffworldMigration(offworldRaid)),
      },
    };
    const daughterAudit = buildWave54WatchBarMobileAudit(deepFreeze(structuredClone(alertState)));
    check(
      daughterAudit.urgentAlertKind === 'daughter_colony_raid' &&
        daughterAudit.urgentAlertLabel === 'Daughter Colony Raid · Ironspire Outpost',
      `Daughter Colony Raid takes priority over camp alert ("${daughterAudit.urgentAlertLabel}")`
    );

    const geo = createRivalGeopoliticsState(540204, 16);
    geo.activeUltimatums.push({
      id: 'ult-1',
      empireId: 'iron_dominion',
      empireName: 'Iron Dominion',
      issuedDay: 16,
      deadlineDay: 18,
      reasonIndex: 0,
      reason: 'Border taxation demand',
      tributeCost: { silver: 150, steel: 40 },
      summitCost: { silver: 120, meal: 20 },
      projectedRaidStrength: 78,
      projectedRaiderMultiplier: 1.35,
      valorPrestigeOnSurvival: 45,
    });
    alertState.livingExpansion.rivalGeopolitics = {
      v: RIVAL_GEOPOLITICS_SAVE_VERSION,
      d: 16,
      p: JSON.parse(serializeRivalGeopolitics(geo)),
    };
    const crusadeAudit = buildWave54WatchBarMobileAudit(deepFreeze(structuredClone(alertState)));
    check(
      crusadeAudit.urgentAlertKind === 'crusade_ultimatum' &&
        crusadeAudit.urgentAlertLabel?.includes('Crusade Ultimatum') === true &&
        crusadeAudit.urgentAlertLabel?.includes('2d left') === true,
      `Crusade Ultimatum takes highest urgent priority ("${crusadeAudit.urgentAlertLabel}")`
    );
  }

  // =========================================================================
  // 3. Alien Ascension Citadel + Physical Facilities + Solar Flare Honesty
  // =========================================================================
  {
    const alienColony = buildAlienAscensionColony(540301);
    const beforeAlien = JSON.stringify(alienColony);
    const frozenAlien = deepFreeze(structuredClone(alienColony));

    const alienTech = buildWave54TechChainClarityViewModel(frozenAlien);
    const alienWatch = buildWave54WatchBarMobileAudit(frozenAlien);
    check(JSON.stringify(alienColony) === beforeAlien, 'Alien Ascension ViewModels perform ZERO state mutation');
    check(
      alienTech.completedSteps === 5 &&
        alienTech.steps[5].status === 'active' &&
        alienTech.steps[5].statusLabel === 'Decoding' &&
        alienTech.activeResearchName === 'Xeno-Decoding: Xeno-Android Chassis' &&
        alienTech.activeResearchEtaLabel.includes('1.5d left'),
      `Alien Ascension Tech Clarity VM tracks Steps 1..5 unlocked + live Xeno-Decoding ETA ("${alienTech.activeResearchEtaLabel}")`
    );
    check(
      alienTech.zeroPointPowerW === 5000 &&
        alienTech.zeroPointPowerLabel === '+5,000W Clean Power' &&
        alienTech.alienFacilitiesOnlineTotal === 5 &&
        alienTech.alienFacilitiesBuiltTotal === 6,
      `Alien Ascension reports 5/6 physical facilities online & +5,000W Clean Power (${alienTech.zeroPointPowerLabel})`
    );
    const xenoLabRow = alienTech.alienFacilities.find((f) => f.id === 'xeno_lab')!;
    const zpRow = alienTech.alienFacilities.find((f) => f.id === 'zero_point_gen')!;
    check(
      xenoLabRow.statusLabel === '1/2 Online · 1 Broken' &&
        zpRow.statusLabel === '1 Online · +5,000W',
      `Physical facility statuses honestly differentiate broken vs online ("${xenoLabRow.statusLabel}", "${zpRow.statusLabel}")`
    );
    check(
      alienWatch.powerHeadroomW >= 3000 && alienWatch.gridHealthLabel.includes('+'),
      `WatchBar grid health reflects +5,000W Zero-Point headroom ("${alienWatch.gridHealthLabel}")`
    );

    // Solar Flare Honesty
    const flare = structuredClone(alienColony);
    flare.weather = { type: 'solar_flare', endsAt: 1e7 };
    const flareTech = buildWave54TechChainClarityViewModel(deepFreeze(structuredClone(flare)));
    const flareWatch = buildWave54WatchBarMobileAudit(deepFreeze(structuredClone(flare)));
    check(
      flareTech.solarFlare === true &&
        flareTech.zeroPointPowerW === 0 &&
        flareTech.zeroPointPowerLabel === '0W · Solar Flare' &&
        flareWatch.gridHealthLabel.includes('Solar Flare 0W'),
      'Solar Flare honestly zeroes Zero-Point power across both WatchBar and Tech Clarity strip'
    );
  }

  // =========================================================================
  // 4. Exoplanet World #2 & #3 Ascension State
  // =========================================================================
  {
    const exo2 = buildExoplanetWorld2Colony(540401);
    const beforeExo = JSON.stringify(exo2);
    const frozenExo = deepFreeze(structuredClone(exo2));

    const exoWatch = buildWave54WatchBarMobileAudit(frozenExo);
    const exoTech = buildWave54TechChainClarityViewModel(frozenExo);
    check(JSON.stringify(exo2) === beforeExo, 'Exoplanet World #2 ViewModels perform ZERO state mutation');
    check(
      exoWatch.worldNumber === 2 &&
        exoWatch.isExoplanet === true &&
        exoWatch.activeWorldLabel === 'Exoplanet #2 · Verdant Gaia-IV',
      `WatchBar audit displays Exoplanet #2 · Verdant Gaia-IV ("${exoWatch.activeWorldLabel}")`
    );
    check(
      exoTech.worldNumber === 2 &&
        exoTech.isExoplanet === true &&
        exoTech.worldLabel === 'Exoplanet #2 · Verdant Gaia-IV' &&
        exoTech.completedSteps === 6 &&
        exoTech.steps[5].status === 'unlocked' &&
        exoTech.steps[5].statusLabel === 'Exoplanet #2',
      `Tech Clarity VM completes all 6/6 milestones on Exoplanet #2 (${exoTech.worldLabel})`
    );

    // Compact offworld-only World #3 Archon Prime fallback
    const exo3 = makeBlankColony(540402, 2);
    const off3 = createOffworldMigrationState(540402, 2);
    off3.worldNumber = 3;
    off3.currentExoplanetId = 'archon_relic_world';
    off3.currentPlanetName = 'Archon Prime';
    exo3.livingExpansion = {
      offworld: {
        v: OFFWORLD_MIGRATION_SAVE_VERSION,
        d: 2,
        p: JSON.parse(serializeOffworldMigration(off3)),
      },
    };
    const exo3Watch = buildWave54WatchBarMobileAudit(deepFreeze(structuredClone(exo3)));
    const exo3Tech = buildWave54TechChainClarityViewModel(deepFreeze(structuredClone(exo3)));
    check(
      exo3Watch.activeWorldLabel === 'Exoplanet #3 · Archon Prime' &&
        exo3Tech.worldLabel === 'Exoplanet #3 · Archon Prime',
      'Compact offworld World #3 Archon Prime decodes identically in WatchBar and ResearchTradeModal'
    );
  }

  // =========================================================================
  // 5. Sparse / Minimal Legacy Save Resilience
  // =========================================================================
  {
    const sparse = { day: 1 } as unknown as GameState;
    const beforeSparse = JSON.stringify(sparse);
    const sparseWatch = buildWave54WatchBarMobileAudit(sparse);
    const sparseTech = buildWave54TechChainClarityViewModel(sparse);
    check(JSON.stringify(sparse) === beforeSparse, 'Sparse save stays 100% unmutated');
    check(
      sparseWatch.activeWorldLabel === 'World #1 · Homeworld' &&
        sparseTech.steps.length === 6 &&
        sparseTech.alienFacilities.length === 5 &&
        !JSON.stringify(sparseWatch).includes('NaN') &&
        !JSON.stringify(sparseTech).includes('NaN'),
      'Sparse save resolves safely with 0 throws and 0 NaN'
    );
  }

  // =========================================================================
  // 6. SSR Render Verification via react-dom/server.browser (BOTH Components
  //    across Day 1, Mid-Game, Alien Ascension & Exoplanet World #2)
  // =========================================================================
  {
    const day1 = makeBlankColony(540601, 1);
    const mid = buildMidGameColony(540602);
    const geo = createRivalGeopoliticsState(540602, 16);
    geo.activeUltimatums.push({
      id: 'ult-ssr',
      empireId: 'iron_dominion',
      empireName: 'Iron Dominion',
      issuedDay: 16,
      deadlineDay: 18,
      reasonIndex: 0,
      reason: 'Frontier tribute',
      tributeCost: { silver: 150 },
      summitCost: { silver: 120, meal: 20 },
      projectedRaidStrength: 75,
      projectedRaiderMultiplier: 1.3,
      valorPrestigeOnSurvival: 40,
    });
    mid.livingExpansion!.rivalGeopolitics = {
      v: RIVAL_GEOPOLITICS_SAVE_VERSION,
      d: 16,
      p: JSON.parse(serializeRivalGeopolitics(geo)),
    };
    const alien = buildAlienAscensionColony(540603);
    const exo2 = buildExoplanetWorld2Colony(540604);

    // 6a. WatchBar CLOSED SSR stays completely uncluttered
    const closedWatchHtml = renderToStaticMarkup(
      React.createElement(WatchBar, {
        state: exo2,
        follow: 'director',
        onFollow: () => {},
        onExit: () => {},
        onOpenLiveDrama: () => {},
        onSpeed: () => {},
        onPlans: () => {},
        onBeginHandsFree: () => {},
        onTakeOver: () => {},
      })
    );
    check(closedWatchHtml.includes('data-testid="watch-mode"'), 'WatchBar closed SSR renders watch-mode');
    check(
      !closedWatchHtml.includes('data-testid="wave54-watch-mobile-audit"') &&
        !closedWatchHtml.includes('data-testid="watchbar-civ-pulse-strip"'),
      'WatchBar closed SSR keeps top HUD bar uncluttered (audit strip lives inside overlay sheet)'
    );

    // 6b. WatchBar OPEN SSR across all 4 lifecycle stages
    const scenarios: Array<{ label: string; state: Wave54TestState; mustInclude: string[] }> = [
      {
        label: 'Day 1',
        state: day1,
        mustInclude: ['World #1 · Homeworld', 'School Pending'],
      },
      {
        label: 'Mid-Game',
        state: mid,
        mustInclude: [
          'World #1 · Homeworld',
          'Festival Live · Spring Blossom Fair',
          'Crusade Ultimatum',
          'School Active',
        ],
      },
      {
        label: 'Alien Ascension',
        state: alien,
        mustInclude: ['World #1 · Homeworld', '+5,000W Zero-Point', 'School Active'],
      },
      {
        label: 'Exoplanet World #2',
        state: exo2,
        mustInclude: ['Exoplanet #2 · Verdant Gaia-IV', 'School Active'],
      },
    ];

    for (const sc of scenarios) {
      activateAutopilot(sc.state);
      const watchOpenHtml = renderToStaticMarkup(
        React.createElement(WatchBar, {
          state: sc.state,
          follow: 'director',
          onFollow: () => {},
          onExit: () => {},
          onOpenLiveDrama: () => {},
          onSpeed: () => {},
          onPlans: () => {},
          onBeginHandsFree: () => {},
          onTakeOver: () => {},
          initialAiMindOpen: true,
        })
      );
      check(
        watchOpenHtml.includes('data-testid="wave54-watch-mobile-audit"') &&
          watchOpenHtml.includes('data-testid="wave54-watch-world-badge"') &&
          watchOpenHtml.includes('data-testid="wave54-watch-grid-health-badge"'),
        `WatchBar open SSR (${sc.label}) renders wave54-watch-mobile-audit & core badges`
      );
      const watchText = stripHtmlTags(watchOpenHtml);
      for (const expected of sc.mustInclude) {
        check(
          watchText.includes(expected),
          `WatchBar open SSR (${sc.label}) displays "${expected}"`
        );
      }
      check(!FORBIDDEN_NON_ENGLISH_UI.test(watchText), `WatchBar open SSR (${sc.label}) is 100% English`);
      const watchSnake = watchText.match(FORBIDDEN_RAW_SNAKE_IDS);
      check(
        !watchSnake,
        `WatchBar open SSR (${sc.label}) has 0 raw snake_case leaks (found: ${watchSnake?.[0] ?? 'none'})`
      );

      // Existing WatchBar VM invariants stay 100% intact
      check(buildWatchBarViewModel(sc.state).competingCalloutCount <= 1, `WatchBar (${sc.label}) keeps single spotlight`);
      check(buildWave40CivPulseViewModel(sc.state).summaryLine.length > 0, `WatchBar (${sc.label}) preserves Wave 40 Civ Pulse`);
      check(buildWave49WatchCivGridBadge(sc.state).summaryLine.length > 0, `WatchBar (${sc.label}) preserves Wave 49 Civ Grid Badge`);
      stopAutopilot(sc.state);

      // 6c. ResearchTradeModal Research tab SSR across all 4 lifecycle stages
      const modalHtml = renderToStaticMarkup(
        React.createElement(ResearchTradeModal, {
          state: sc.state,
          initialTab: 'research',
          onClose: () => {},
          onMutate: () => {},
        })
      );
      check(
        modalHtml.includes('data-testid="wave54-tech-clarity-strip"') &&
          modalHtml.includes('data-testid="wave54-tech-steps-grid"') &&
          modalHtml.includes('data-testid="wave54-alien-facilities-unlock-strip"') &&
          modalHtml.includes('data-testid="wave47-alien-lab-panel"'),
        `ResearchTradeModal SSR (${sc.label}) renders wave54-tech-clarity-strip and preserves wave47-alien-lab-panel`
      );
      for (const facSlug of [
        'xeno-lab',
        'xeno-forge',
        'zero-point-gen',
        'android-cradle',
        'synth-kitchen',
      ]) {
        check(
          modalHtml.includes(`data-testid="wave54-alien-facility-${facSlug}"`),
          `ResearchTradeModal SSR (${sc.label}) renders physical Alien facility indicator "${facSlug}"`
        );
      }

      const modalText = stripHtmlTags(modalHtml);
      for (const mustLabel of [
        'Civilization Tech & Alien Ascension Path',
        'Electricity',
        'Armory',
        'Precision Turrets',
        'Fabrication & Bionics',
        'Modular Starship',
        'Xeno-Decoding & Exoplanet Ascension',
        'Xeno-Decoding Lab',
        'Xeno-Forge Foundry',
        'Zero-Point Reactor',
        '+5,000W',
        'Android Ascension Cradle',
        'Molecular Synth-Kitchen',
      ]) {
        check(
          modalText.includes(mustLabel),
          `ResearchTradeModal SSR (${sc.label}) displays "${mustLabel}"`
        );
      }
      if (sc.label === 'Exoplanet World #2') {
        check(
          modalText.includes('Exoplanet #2 · Verdant Gaia-IV'),
          'ResearchTradeModal SSR (Exoplanet World #2) displays Exoplanet #2 · Verdant Gaia-IV'
        );
      }
      check(!FORBIDDEN_NON_ENGLISH_UI.test(modalText), `ResearchTradeModal SSR (${sc.label}) is 100% English`);
      const modalSnake = modalText.match(FORBIDDEN_RAW_SNAKE_IDS);
      check(
        !modalSnake,
        `ResearchTradeModal SSR (${sc.label}) has 0 raw snake_case leaks (found: ${modalSnake?.[0] ?? 'none'})`
      );
    }
  }

  // =========================================================================
  // 7. Static Mobile UX (390x844 & 844x390), >=44px, flex-col sm:flex-row,
  //    disabled:text-slate-400, Zero Bridge Imports & Zero Non-Deterministic RNG
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
    const modalSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ResearchTradeModal.tsx'), 'utf8');
    const selfSrc = fs.readFileSync(path.join(root, 'tests', 'wave54WatchResearchUxPolish.test.ts'), 'utf8');

    const bridgeRe = /^\s*import\b.*liveRuntimeBridge|import\s*\([^)]*liveRuntimeBridge/m;
    check(!bridgeRe.test(watchSrc), 'WatchBar.tsx has ZERO liveRuntimeBridge imports');
    check(!bridgeRe.test(modalSrc), 'ResearchTradeModal.tsx has ZERO liveRuntimeBridge imports');
    check(!modalSrc.includes('liveRuntimeBridge'), 'ResearchTradeModal.tsx has ZERO reference to liveRuntimeBridge');

    const randomRe = new RegExp('\\bMath\\.' + 'random\\s*\\(');
    check(!randomRe.test(watchSrc), 'WatchBar.tsx has ZERO non-deterministic RNG calls');
    check(!randomRe.test(modalSrc), 'ResearchTradeModal.tsx has ZERO non-deterministic RNG calls');
    check(!randomRe.test(selfSrc), 'wave54WatchResearchUxPolish.test.ts has ZERO non-deterministic RNG calls');

    const forbiddenUrlHelperRe = new RegExp('fileURL' + 'ToPath');
    check(
      !forbiddenUrlHelperRe.test(selfSrc),
      'wave54WatchResearchUxPolish.test.ts uses path.resolve(process.cwd(), ...) with 0 URL path helper imports'
    );

    // 100% English source audit on both owned components
    for (const [name, src] of [
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/components/ResearchTradeModal.tsx', modalSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${name} remains 100% English-only`);
    }

    // Audit EVERY <button> in WatchBar.tsx for >= 44px touch targets
    const allWatchButtons = extractJsxButtonOpenTags(watchSrc);
    check(allWatchButtons.length >= 16, `WatchBar.tsx interactive buttons audited (${allWatchButtons.length})`);
    for (let i = 0; i < allWatchButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(allWatchButtons[i]),
        `WatchBar.tsx button #${i + 1} enforces >= 44px touch target`
      );
    }

    // Audit Wave 54 WatchBar mobile audit section
    const watchAuditMatch = watchSrc.match(/data-testid="wave54-watch-mobile-audit"[\s\S]*?<\/section>/);
    check(Boolean(watchAuditMatch), 'WatchBar.tsx renders wave54-watch-mobile-audit inside overlay section');
    check(
      watchAuditMatch![0].includes('flex-col sm:flex-row') &&
        watchAuditMatch![0].includes('min-w-0') &&
        watchAuditMatch![0].includes('truncate') &&
        watchAuditMatch![0].includes('break-words'),
      'WatchBar wave54-watch-mobile-audit enforces flex-col sm:flex-row, min-w-0, truncate & break-words'
    );

    // Audit Wave 54 Tech Chain Clarity Strip in ResearchTradeModal.tsx
    const w54Start = modalSrc.indexOf('export const Wave54TechChainClaritySection');
    check(w54Start > 0, 'ResearchTradeModal.tsx exports Wave54TechChainClaritySection');
    const w54Src = modalSrc.slice(w54Start);
    check(
      w54Src.includes('data-testid="wave54-tech-clarity-strip"') &&
        w54Src.includes('flex-col sm:flex-row') &&
        w54Src.includes('min-w-0') &&
        w54Src.includes('break-words') &&
        w54Src.includes('overflow-hidden'),
      'Wave54TechChainClaritySection enforces flex-col sm:flex-row, min-w-0, break-words & overflow-hidden'
    );
    check(
      !/\bw-\[(?:3[4-9]\d|[4-9]\d\d|\d{4,})px\]/.test(w54Src),
      'Wave54TechChainClaritySection avoids fixed wide pixel widths that overflow 390px'
    );
    const w54Buttons = extractJsxButtonOpenTags(w54Src);
    check(w54Buttons.length >= 1, `Wave54TechChainClaritySection interactive buttons audited (${w54Buttons.length})`);
    for (let i = 0; i < w54Buttons.length; i += 1) {
      check(
        w54Buttons[i].includes('min-h-[44px]') && w54Buttons[i].includes('disabled:text-slate-400'),
        `Wave54TechChainClaritySection button #${i + 1} enforces min-h-[44px] & disabled:text-slate-400`
      );
    }

    // Preserve Wave 11 rw-follow & Suite 232 pgBlock contracts
    const firstLabel = watchSrc.match(/<label[\s\S]*?<\/label>/);
    check(Boolean(firstLabel && firstLabel[0].includes('rw-follow')), 'WatchBar preserves rw-follow as first <label>');
    const pgStart = modalSrc.indexOf('const PowerGridBreakdownCard');
    const pgEnd = modalSrc.indexOf('function formatTimer', pgStart);
    check(
      pgStart > 0 && pgEnd > pgStart && extractJsxButtonOpenTags(modalSrc.slice(pgStart, pgEnd)).length === 2,
      'ResearchTradeModal preserves Suite 232 PowerGridBreakdownCard (exact 2 buttons)'
    );
  }

  const summary =
    `Wave 54 Track 3 Mobile WatchBar & Research/Alien Lab Modal UX Polish verified (${assertions} assertions): ` +
    'pure zero-mutation buildWave54WatchBarMobileAudit(state) (World #1 vs Exoplanet #2+, live Seasonal/Tavern Festivals, Crusade Ultimatum > Daughter Colony Raid > Frontier Raid urgent alerts, City Grid + Schoolhouse + Power headroom), ' +
    'pure zero-mutation buildWave54TechChainClarityViewModel(state) (6-step Electricity -> Armory -> Precision Turrets -> Fabrication & Bionics -> Modular Starship -> Xeno-Decoding & Exoplanet Ascension path, prerequisite pills, active research/Xeno-Decoding ETA & 5 physical Alien facility build-unlock indicators incl. Zero-Point +5,000W & Solar Flare honesty), ' +
    'SSR via react-dom/server.browser across Day 1, Mid-Game, Alien Ascension & Exoplanet World #2, >=44px tap targets, flex-col sm:flex-row, min-w-0, break-words, disabled:text-slate-400, 100% English, 0 raw snake_case, 0 non-deterministic RNG & 0 liveRuntimeBridge imports.';

  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave54WatchResearchUxPolishTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave54WatchResearchUxPolish.test.ts')
) {
  const res = runWave54WatchResearchUxPolishTests();
  console.log(`PASS wave54WatchResearchUxPolish (${res.assertions} assertions): ${res.summary}`);
  process.exit(0);
}
