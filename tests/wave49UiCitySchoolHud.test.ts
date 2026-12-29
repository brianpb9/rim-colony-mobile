import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  EraForgeRoadmapModal,
  buildWave49CivMasterplanViewModel,
} from '../src/components/EraForgeRoadmapModal';
import {
  WatchBar,
  buildWave49WatchCivGridBadge,
  buildWatchBarViewModel,
} from '../src/components/WatchBar';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { computeCityMasterplan } from '../src/game/systems/cityMasterplan';
import type { GameState, Structure, StructureType, TechId } from '../src/game/types';

export interface Wave49UiCitySchoolHudTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|sekolah|anak|kampung)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:xeno_lab|xeno_forge|android_cradle|synth_kitchen|zero_point_gen|bio_alloy_wall|dream_dome|grav_pad|phase_gate|school_desk|residential_row|industrial_xeno|storage_quarter|children_schoolhouse|civic_square|defense_ring|main_ns_avenue|grand_ew_boulevard|north_school_avenue|south_promenade|wood_wall|stone_wall|wood_floor|stone_floor|raw_food|ship_reactor|ship_beam|ship_engine|ship_ai_core|ship_casket|precision_turrets|medicine_craft|leader_ai|crew_ai)\b/;

function resolveProjectRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), '..'),
  ];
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

function makeBlankCamp(seed: number, day = 1): GameState {
  const s = runWithClock({ rng: seed, sequence: 49, remainder: 0 }, () =>
    createInitialGameState(
      'Solstice Reach',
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
  );
  s.day = day;
  s.hour = 11.5;
  s.gameTime = day * 240;
  s.season = 'summer';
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
    p.isYouth = false;
    p.age = 24 + i * 4;
    p.awayOnExpeditionId = undefined;
    p.x = Math.floor(s.width / 2) - 2 + i;
    p.y = Math.floor(s.height / 2);
    p.hp = p.maxHp;
    p.weapon = 'fists';
    p.hasArmor = false;
    p.skills.construction = 10;
    p.skills.intellectual = 10;
    p.skills.medical = 8;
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
  s.resources.wood = 80;
  s.resources.steel = 60;
  s.resources.stone = 50;
  s.resources.meal = 18;
  s.resources.raw_food = 18;
  s.resources.medicine = 8;
  s.resources.silver = 180;
  s.resources.component = 12;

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

function buildMidGameGridSchoolCity(seed = 490202): GameState {
  const s = makeBlankCamp(seed, 16);
  placeStructure(s, s.landing!.x, s.landing!.y, 'campfire');
  markGridDirty(s);
  const plan = computeCityMasterplan(s);

  // Unlock early-to-mid technologies
  s.research.unlocked.horticulture = true;
  s.research.unlocked.electricity = true;
  s.research.unlocked.stonecutting = true;
  s.research.unlocked.armory = true;

  // Arm & equip defenders
  for (const p of s.pawns) {
    p.weapon = 'rifle';
    p.hasArmor = true;
  }

  // Pave primary 2-tile avenues cleanly with stone_floor
  let pavedGoal = 0;
  for (const key of plan.primaryAvenueTiles) {
    const [xs, ys] = key.split(',');
    const x = Number(xs);
    const y = Number(ys);
    const tile = s.tiles[y]?.[x];
    if (!tile) continue;
    if (pavedGoal % 4 !== 3) {
      tile.terrain = 'stone_floor';
    }
    pavedGoal += 1;
  }

  // 1. Residential Dorm in residential_row
  const res = plan.districts.residential_row.bounds;
  buildBoxRoom(s, res.x + 1, res.y + 1, 6, 5, 'stone_wall', 'wood_floor');
  placeStructure(s, res.x + 2, res.y + 2, 'bed');
  placeStructure(s, res.x + 3, res.y + 2, 'bed');
  placeStructure(s, res.x + 4, res.y + 2, 'bed');
  placeStructure(s, res.x + 5, res.y + 2, 'bed');
  placeStructure(s, res.x + 3, res.y + 4, 'stove');

  // 2. Workshop Hall in industrial_xeno
  const ind = plan.districts.industrial_xeno.bounds;
  buildBoxRoom(s, ind.x + 1, ind.y + 1, 6, 5, 'stone_wall', 'stone_floor');
  placeStructure(s, ind.x + 2, ind.y + 2, 'research_bench');
  placeStructure(s, ind.x + 4, ind.y + 2, 'forge');
  placeStructure(s, ind.x + 5, ind.y + 2, 'machining_table');

  // 3. Indoor Supply Depot in storage_quarter
  const sto = plan.districts.storage_quarter.bounds;
  buildBoxRoom(s, sto.x + 1, sto.y + 1, 5, 5, 'stone_wall', 'stone_floor');
  placeStructure(s, sto.x + 2, sto.y + 2, 'shelf');
  placeStructure(s, sto.x + 3, sto.y + 2, 'shelf');
  placeStructure(s, sto.x + 4, sto.y + 2, 'cooler');
  s.tiles[sto.y + 3][sto.x + 2].zone = 'stockpile';
  s.tiles[sto.y + 3][sto.x + 3].zone = 'stockpile';

  // 4. Civic Tavern in civic_square
  const civ = plan.districts.civic_square.bounds;
  buildBoxRoom(s, civ.x + 1, civ.y + 1, 5, 5, 'stone_wall', 'wood_floor');
  placeStructure(s, civ.x + 2, civ.y + 2, 'tavern_bar');
  placeStructure(s, civ.x + 4, civ.y + 2, 'hearth_cafe');

  // 5. Indoor Children's Schoolhouse & Playroom in children_schoolhouse
  const sch = plan.districts.children_schoolhouse.bounds;
  buildBoxRoom(s, sch.x + 1, sch.y, 5, 4, 'wood_wall', 'wood_floor');
  placeStructure(s, sch.x + 2, sch.y + 1, 'school_desk');
  placeStructure(s, sch.x + 4, sch.y + 1, 'school_desk');

  // Power grid + farms + perimeter cover
  placeStructure(s, sto.x + 7, sto.y + 1, 'solar_panel');
  placeStructure(s, sto.x + 8, sto.y + 1, 'battery');
  s.batteryCharge = 350;
  for (let i = 0; i < 6; i += 1) {
    const farmTile = s.tiles[civ.y + 1]?.[civ.x + 7 + (i % 3) + Math.floor(i / 3) * 0];
    if (farmTile && !farmTile.structure) {
      s.tiles[civ.y + 1 + Math.floor(i / 3)][civ.x + 7 + (i % 3)].zone = 'grow';
    }
  }
  const def = plan.districts.defense_ring.bounds;
  for (let i = 0; i < 8; i += 1) {
    placeStructure(s, def.x + 2 + i, def.y + 1, 'sandbag');
  }

  markGridDirty(s);
  return s;
}

function buildEndgameAlienCitadel(seed = 490303): GameState {
  const s = buildMidGameGridSchoolCity(seed);
  s.day = 48;
  s.gameTime = 48 * 240;
  const plan = computeCityMasterplan(s);

  // Unlock full technology spine up through Starship
  const allTechs: TechId[] = [
    'horticulture',
    'electricity',
    'stonecutting',
    'armory',
    'precision_turrets',
    'medicine_craft',
    'metallurgy',
    'weaving',
    'irrigation',
    'milling',
    'herbalism',
    'starship',
  ];
  for (const techId of allTechs) {
    s.research.unlocked[techId] = true;
  }

  // Pave 100% of primary 2-tile avenues
  for (const key of plan.primaryAvenueTiles) {
    const [xs, ys] = key.split(',');
    const tile = s.tiles[Number(ys)]?.[Number(xs)];
    if (tile) tile.terrain = 'stone_floor';
  }

  // Stage 4-6 milestones: automated turrets, dynasty youth, raid victories
  const def = plan.districts.defense_ring.bounds;
  placeStructure(s, def.x + 2, def.y + 2, 'turret');
  placeStructure(s, def.x + 4, def.y + 2, 'turret');
  for (let i = 0; i < 6; i += 1) {
    placeStructure(s, def.x + 6 + i, def.y + 2, 'bio_alloy_wall');
  }
  s.raidsDefeated = 4;
  s.stats.expeditionsCompleted = 2;
  s.stats.weddingsHeld = 1;
  s.pawns[2].hasBionic = true;

  // Build enclosed Physical Alien Facility Wing in industrial_xeno
  const ind = plan.districts.industrial_xeno.bounds;
  buildBoxRoom(s, ind.x + 7, ind.y + 1, 5, 5, 'stone_wall', 'stone_floor');
  placeStructure(s, ind.x + 8, ind.y + 2, 'xeno_lab');
  placeStructure(s, ind.x + 9, ind.y + 2, 'xeno_forge');
  placeStructure(s, ind.x + 10, ind.y + 2, 'android_cradle');
  placeStructure(s, ind.x + 8, ind.y + 3, 'synth_kitchen');
  placeStructure(s, ind.x + 9, ind.y + 3, 'zero_point_gen');
  // Add a second broken xeno_lab outside to verify operational vs built reporting
  placeStructure(s, ind.x + 10, ind.y + 3, 'xeno_lab', true);

  // Full modular Starship in South defense yard (Stage 7/7!)
  placeStructure(s, def.x + 14, def.y + 1, 'ship_reactor');
  placeStructure(s, def.x + 15, def.y + 1, 'ship_beam');
  placeStructure(s, def.x + 16, def.y + 1, 'ship_engine');
  placeStructure(s, def.x + 17, def.y + 1, 'ship_ai_core');
  placeStructure(s, def.x + 18, def.y + 1, 'ship_casket');

  markGridDirty(s);
  return s;
}

export function runWave49UiCitySchoolHudTests(): Wave49UiCitySchoolHudTestReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`wave49UiCitySchoolHud failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Day 1 Camp: Pure Zero-Mutation ViewModels (Deep-Freeze & Determinism)
  // =========================================================================
  {
    const day1 = makeBlankCamp(490101, 1);
    const beforeJson = JSON.stringify(day1);
    const frozenDay1 = deepFreeze(structuredClone(day1));

    const vm1 = buildWave49CivMasterplanViewModel(day1);
    const vm2 = buildWave49CivMasterplanViewModel(frozenDay1);
    const badge1 = buildWave49WatchCivGridBadge(day1);
    const badge2 = buildWave49WatchCivGridBadge(frozenDay1);

    check(JSON.stringify(day1) === beforeJson, 'Day 1 ViewModels cause ZERO state mutation');
    check(
      JSON.stringify(vm1) === JSON.stringify(vm2) && JSON.stringify(badge1) === JSON.stringify(badge2),
      'Day 1 ViewModels are 100% deterministic across mutable and deep-frozen reads'
    );
    check(vm1.stage === 1 && vm1.totalStages === 7 && vm1.stageBadge === 'Stage 1/7', `Day 1 starts at Stage 1/7 (got ${vm1.stageBadge})`);
    check(vm1.stageTitle === 'Camp & Shelter', `Day 1 stage title is Camp & Shelter (got ${vm1.stageTitle})`);
    check(vm1.stages.length === 7, '7-Stage Mission exposes all 7 stages');
    check(
      vm1.overallProgressPct >= 0 && vm1.overallProgressPct <= 100 && vm1.stageProgressPct >= 0 && vm1.stageProgressPct <= 100,
      'Day 1 progress percentages stay bounded 0..100'
    );
    check(vm1.nextObjective.length >= 12, `Day 1 exposes plain-English nextObjective ("${vm1.nextObjective}")`);
    check(vm1.layoutScore >= 0 && vm1.layoutScore <= 100, `Day 1 layoutScore bounded 0..100 (got ${vm1.layoutScore})`);
    check(vm1.avenueCompletionPct === 0, `Day 1 unpaved avenues report 0% (got ${vm1.avenueCompletionPct}%)`);
    check(
      vm1.specializedRooms.map((r) => r.label).join('|') ===
        'Residential|Workshop|Storage|Schoolhouse|Civic|Alien Forge',
      'Day 1 exposes all 6 specialized room labels cleanly'
    );
    check(
      vm1.schoolhouseActive === false && vm1.schoolDeskBuilt === 0 && vm1.schoolhouseStatusLabel === 'Not Built',
      'Day 1 reports Indoor Children Schoolhouse inactive / Not Built'
    );
    check(
      vm1.alienFacilities.map((f) => f.label).join('|') ===
        'Xeno-Decoding Lab|Xeno-Forge Foundry|Android Ascension Cradle|Molecular Synth-Kitchen|Zero-Point Reactor|Bio-Alloy Citadel Walls',
      'Day 1 exposes all 6 physical Alien facility rows cleanly'
    );
    check(
      vm1.zeroPointPowerW === 0 && vm1.totalAlienMachinesBuilt === 0 && vm1.bioAlloyWallCount === 0,
      'Day 1 reports 0 Alien machines, 0W Zero-Point power, and 0 Bio-Alloy walls'
    );
    check(
      vm1.zeroPointPowerLabel.includes('+5,000W'),
      `Day 1 Zero-Point label explains +5,000W clean output (${vm1.zeroPointPowerLabel})`
    );
    check(
      badge1.stage === 1 &&
        badge1.stageLabel === 'Stage 1/7' &&
        badge1.gridScoreLabel === `Grid ${vm1.layoutScore}/100` &&
        badge1.schoolhouseActive === false &&
        badge1.schoolhouseLabel === 'Schoolhouse Pending' &&
        badge1.zeroPointPowerLabel === '0W Zero-Point',
      `Day 1 WatchBar badge formats cleanly (${badge1.summaryLine})`
    );
    check(!JSON.stringify(vm1).includes('NaN') && !JSON.stringify(badge1).includes('NaN'), 'Day 1 ViewModels contain zero NaN');
    check(!FORBIDDEN_RAW_SNAKE_IDS.test(vm1.summaryLine) && !FORBIDDEN_RAW_SNAKE_IDS.test(badge1.summaryLine), 'Day 1 summaries have zero raw snake_case');
  }

  // =========================================================================
  // 2. Mid-Game Master City Grid + Indoor Children's Schoolhouse Verification
  // =========================================================================
  {
    // 2a. Outdoor school_desk must NOT falsely count as an active Indoor Schoolhouse
    const outdoorSchool = makeBlankCamp(490201, 10);
    placeStructure(outdoorSchool, 10, 10, 'school_desk');
    markGridDirty(outdoorSchool);
    const outdoorVm = buildWave49CivMasterplanViewModel(deepFreeze(structuredClone(outdoorSchool)));
    const outdoorBadge = buildWave49WatchCivGridBadge(deepFreeze(structuredClone(outdoorSchool)));
    check(
      outdoorVm.schoolDeskBuilt === 1 &&
        outdoorVm.schoolhouseRoomCount === 0 &&
        outdoorVm.schoolhouseActive === false &&
        outdoorVm.schoolhouseStatusLabel.includes('Outdoors'),
      `Outdoor school desk stays inactive until enclosed (${outdoorVm.schoolhouseStatusLabel})`
    );
    check(
      outdoorBadge.schoolhouseActive === false && outdoorBadge.schoolhouseLabel === 'Schoolhouse Pending',
      'WatchBar badge does not falsely show Schoolhouse Active for an outdoor desk'
    );

    // 2b. Full Mid-Game Grid City with 2-Tile Paved Avenues & Enclosed Schoolhouse
    const midCity = buildMidGameGridSchoolCity(490202);
    const beforeMid = JSON.stringify(midCity);
    const frozenMid = deepFreeze(structuredClone(midCity));

    const midVm = buildWave49CivMasterplanViewModel(frozenMid);
    const midBadge = buildWave49WatchCivGridBadge(frozenMid);
    check(JSON.stringify(midCity) === beforeMid, 'Mid-game ViewModels cause ZERO state mutation');
    check(midVm.stage >= 3, `Mid-game fortified grid city advances to Stage 3+ (got ${midVm.stageBadge})`);
    check(midVm.layoutScore >= 60, `Mid-game aligned grid city achieves high layout score >= 60 (got ${midVm.layoutScore}/100)`);
    check(midVm.avenueCompletionPct >= 50, `Mid-game 2-tile avenues report >= 50% paved (got ${midVm.avenueCompletionPct}%)`);
    const roomById = Object.fromEntries(midVm.specializedRooms.map((r) => [r.id, r]));
    check(roomById.residential.count >= 1 && roomById.residential.active, 'Mid-game counts Residential room');
    check(roomById.workshop.count >= 1 && roomById.workshop.active, 'Mid-game counts Workshop room');
    check(roomById.storage.count >= 1 && roomById.storage.active, 'Mid-game counts Storage room');
    check(roomById.civic.count >= 1 && roomById.civic.active, 'Mid-game counts Civic room');
    check(roomById.schoolhouse.count >= 1 && roomById.schoolhouse.active, 'Mid-game counts enclosed Schoolhouse room');
    check(
      midVm.schoolhouseActive === true &&
        midVm.schoolDeskBuilt === 2 &&
        midVm.schoolDeskOperational === 2 &&
        midVm.schoolhouseStatusLabel === 'Active (2 Desks)',
      `Mid-game Indoor Children Schoolhouse is Active with 2 Desks (${midVm.schoolhouseStatusLabel})`
    );
    check(
      midBadge.stage === midVm.stage &&
        midBadge.layoutScore === midVm.layoutScore &&
        midBadge.schoolhouseActive === true &&
        midBadge.schoolhouseLabel === 'Schoolhouse Active' &&
        midBadge.zeroPointPowerW === 0,
      `Mid-game WatchBar badge matches grid score & active Schoolhouse (${midBadge.summaryLine})`
    );
  }

  // =========================================================================
  // 3. Endgame Alien Citadel: Stage 7/7, +5,000W Zero-Point Power, All Alien Facilities,
  //    Broken Machine Honesty, Solar Flare Honesty & 2x Reactor Scaling
  // =========================================================================
  {
    const citadel = buildEndgameAlienCitadel(490303);
    const beforeCitadel = JSON.stringify(citadel);
    const frozenCitadel = deepFreeze(structuredClone(citadel));

    const endVm = buildWave49CivMasterplanViewModel(frozenCitadel);
    const endBadge = buildWave49WatchCivGridBadge(frozenCitadel);
    check(JSON.stringify(citadel) === beforeCitadel, 'Endgame Alien Citadel ViewModels cause ZERO state mutation');
    check(
      endVm.stage === 7 &&
        endVm.stageBadge === 'Stage 7/7' &&
        endVm.stageTitle === 'Starship & Off-World Launch',
      `Endgame Alien Citadel reaches Stage 7/7 (${endVm.stageBadge} · ${endVm.stageTitle})`
    );
    check(endVm.overallProgressPct >= 85, `Endgame overall progress >= 85% (got ${endVm.overallProgressPct}%)`);
    check(
      endVm.layoutScore >= 85 && endVm.avenueCompletionPct === 100 && endVm.activeDistrictCategories === 6,
      `Endgame Master City Grid hits 100% avenues, 6/6 districts, score ${endVm.layoutScore}/100`
    );
    check(endVm.schoolhouseActive === true, 'Endgame Alien Citadel keeps Indoor Children Schoolhouse active');
    check(
      endVm.zeroPointReactorsBuilt === 1 &&
        endVm.zeroPointReactorsOperational === 1 &&
        endVm.zeroPointPowerW === 5000 &&
        endVm.zeroPointPowerLabel === '+5,000W Clean Power',
      `Endgame Zero-Point Reactor reports +5,000W Clean Power (${endVm.zeroPointPowerLabel})`
    );
    check(endVm.bioAlloyWallCount === 6, `Endgame counts 6 Bio-Alloy Citadel Walls (got ${endVm.bioAlloyWallCount})`);

    const facById = Object.fromEntries(endVm.alienFacilities.map((f) => [f.id, f]));
    check(
      facById.xenoLab.built === 2 &&
        facById.xenoLab.operational === 1 &&
        facById.xenoLab.broken === 1 &&
        facById.xenoLab.statusLabel === '1/2 Online · 1 Broken',
      `Xeno-Decoding Lab honestly differentiates operational vs broken (${facById.xenoLab.statusLabel})`
    );
    check(
      facById.xenoForge.built === 1 && facById.xenoForge.operational === 1 && facById.xenoForge.statusLabel === '1/1 Online',
      'Xeno-Forge Foundry reports 1/1 Online'
    );
    check(
      facById.androidCradle.built === 1 && facById.androidCradle.operational === 1 && facById.androidCradle.statusLabel === '1/1 Online',
      'Android Ascension Cradle reports 1/1 Online'
    );
    check(
      facById.synthKitchen.built === 1 && facById.synthKitchen.operational === 1 && facById.synthKitchen.statusLabel === '1/1 Online',
      'Molecular Synth-Kitchen reports 1/1 Online'
    );
    check(
      facById.zeroPointGen.built === 1 && facById.zeroPointGen.operational === 1 && facById.zeroPointGen.statusLabel === '1/1 · +5,000W',
      `Zero-Point Reactor row shows +5,000W readout (${facById.zeroPointGen.statusLabel})`
    );
    check(
      facById.bioAlloyWall.built === 6 && facById.bioAlloyWall.statusLabel === '6/6 Intact',
      `Bio-Alloy Citadel Walls row reports 6/6 Intact (${facById.bioAlloyWall.statusLabel})`
    );
    check(
      endBadge.stageLabel === 'Stage 7/7' &&
        endBadge.schoolhouseActive === true &&
        endBadge.schoolhouseLabel === 'Schoolhouse Active' &&
        endBadge.zeroPointPowerW === 5000 &&
        endBadge.zeroPointPowerLabel === '+5,000W Zero-Point',
      `Endgame WatchBar badge renders Stage 7/7, Schoolhouse Active & +5,000W Zero-Point (${endBadge.summaryLine})`
    );

    // 3b. Solar Flare Honesty: Zero-Point Reactor drops to 0W during solar flare
    const flareCitadel = structuredClone(citadel);
    flareCitadel.weather = { type: 'solar_flare', endsAt: 1e7 };
    const flareVm = buildWave49CivMasterplanViewModel(flareCitadel);
    const flareBadge = buildWave49WatchCivGridBadge(flareCitadel);
    check(
      flareVm.solarFlare === true &&
        flareVm.zeroPointPowerW === 0 &&
        flareVm.zeroPointPowerLabel === '0W · Solar Flare',
      `Solar flare honestly zeros Zero-Point power readout (${flareVm.zeroPointPowerLabel})`
    );
    check(
      flareBadge.solarFlare === true &&
        flareBadge.zeroPointPowerW === 0 &&
        flareBadge.zeroPointPowerLabel === 'Solar Flare 0W',
      `WatchBar badge honestly flags Solar Flare 0W (${flareBadge.zeroPointPowerLabel})`
    );

    // 3c. Second operational Zero-Point Reactor scales cleanly to +10,000W
    const dualCitadel = structuredClone(citadel);
    const ind = computeCityMasterplan(dualCitadel).districts.industrial_xeno.bounds;
    placeStructure(dualCitadel, ind.x + 11, ind.y + 3, 'zero_point_gen');
    markGridDirty(dualCitadel);
    const dualVm = buildWave49CivMasterplanViewModel(dualCitadel);
    const dualBadge = buildWave49WatchCivGridBadge(dualCitadel);
    check(
      dualVm.zeroPointPowerW === 10000 && dualVm.zeroPointPowerLabel === '+10,000W Clean Power',
      `2 operational Zero-Point Reactors format as +10,000W Clean Power (${dualVm.zeroPointPowerLabel})`
    );
    check(
      dualBadge.zeroPointPowerW === 10000 && dualBadge.zeroPointPowerLabel === '+10,000W Zero-Point',
      `WatchBar formats 2 reactors as +10,000W Zero-Point (${dualBadge.zeroPointPowerLabel})`
    );
  }

  // =========================================================================
  // 4. Sparse / Minimal Save Resilience
  // =========================================================================
  {
    const sparse = {
      day: 1,
      hour: 8,
      gameTime: 0,
      pawns: [],
      tiles: [],
      resources: {},
      alerts: [],
    } as unknown as GameState;
    const beforeSparse = JSON.stringify(sparse);
    const sparseVm = buildWave49CivMasterplanViewModel(sparse);
    const sparseBadge = buildWave49WatchCivGridBadge(sparse);
    check(JSON.stringify(sparse) === beforeSparse, 'Sparse save stays completely unmutated');
    check(sparseVm.stage === 1 && sparseBadge.stage === 1, 'Sparse save defaults safely to Stage 1/7');
    check(
      !JSON.stringify(sparseVm).includes('NaN') && !JSON.stringify(sparseBadge).includes('NaN'),
      'Sparse save produces zero NaN values'
    );
  }

  // =========================================================================
  // 5. SSR Render Verification via react-dom/server.browser (BOTH Components)
  // =========================================================================
  {
    const day1 = makeBlankCamp(490501, 1);
    const citadel = buildEndgameAlienCitadel(490502);
    activateAutopilot(citadel);

    // 5a. EraForgeRoadmapModal closed renders empty
    const closedEraHtml = renderToStaticMarkup(
      React.createElement(EraForgeRoadmapModal, {
        state: day1,
        open: false,
        onClose: () => {},
        onChange: () => {},
      })
    );
    check(closedEraHtml === '', 'EraForgeRoadmapModal renders empty markup when open=false');

    // 5b. EraForgeRoadmapModal Day 1 SSR
    const day1EraHtml = renderToStaticMarkup(
      React.createElement(EraForgeRoadmapModal, {
        state: day1,
        open: true,
        onClose: () => {},
        onChange: () => {},
      })
    );
    check(day1EraHtml.includes('data-testid="era-forge-roadmap-modal"'), 'EraForgeRoadmapModal Day 1 renders modal root');
    check(day1EraHtml.includes('data-testid="wave49-civ-mission-city-panel"'), 'EraForgeRoadmapModal Day 1 renders wave49-civ-mission-city-panel');
    check(day1EraHtml.includes('Stage 1/7'), 'EraForgeRoadmapModal Day 1 renders Stage 1/7');
    check(day1EraHtml.includes('Camp &amp; Shelter'), 'EraForgeRoadmapModal Day 1 renders Camp & Shelter title');
    check(day1EraHtml.includes('Grid Score'), 'EraForgeRoadmapModal Day 1 renders Grid Score');
    check(day1EraHtml.includes('2-Tile Avenues 0%'), 'EraForgeRoadmapModal Day 1 renders 2-Tile Avenues 0%');
    check(day1EraHtml.includes("Indoor Children&#x27;s Schoolhouse &amp; Playroom") || day1EraHtml.includes("Indoor Children's Schoolhouse &amp; Playroom"), 'EraForgeRoadmapModal Day 1 renders Schoolhouse card');
    const day1EraText = stripHtmlTags(day1EraHtml);
    check(!FORBIDDEN_NON_ENGLISH_UI.test(day1EraText), 'EraForgeRoadmapModal Day 1 SSR text is 100% English');
    check(!FORBIDDEN_RAW_SNAKE_IDS.test(day1EraText), 'EraForgeRoadmapModal Day 1 SSR text has 0 raw snake_case leaks');

    // 5c. EraForgeRoadmapModal Endgame Alien Citadel SSR
    const endEraHtml = renderToStaticMarkup(
      React.createElement(EraForgeRoadmapModal, {
        state: citadel,
        open: true,
        onClose: () => {},
        onChange: () => {},
      })
    );
    check(endEraHtml.includes('data-testid="wave49-civ-mission-city-panel"'), 'EraForgeRoadmapModal Endgame renders wave49-civ-mission-city-panel');
    check(endEraHtml.includes('data-testid="wave49-civ-mission-bar"'), 'EraForgeRoadmapModal Endgame renders 7-Stage Mission Bar');
    check(endEraHtml.includes('data-testid="wave49-master-city-school-card"'), 'EraForgeRoadmapModal Endgame renders Master City Grid & Schoolhouse Card');
    check(endEraHtml.includes('data-testid="wave49-alien-production-strip"'), 'EraForgeRoadmapModal Endgame renders Physical Alien Production Strip');
    check(endEraHtml.includes('data-testid="wave49-schoolhouse-status"'), 'EraForgeRoadmapModal Endgame renders Schoolhouse Status row');
    check(endEraHtml.includes('data-testid="wave49-zero-point-power-badge"'), 'EraForgeRoadmapModal Endgame renders Zero-Point Power readout badge');

    const endEraText = stripHtmlTags(endEraHtml);
    for (const expectedText of [
      'Stage 7/7',
      'Starship & Off-World Launch',
      'Next Objective:',
      '2-Tile Avenues 100%',
      'Residential',
      'Workshop',
      'Storage',
      'Schoolhouse',
      'Civic',
      'Alien Forge',
      "Indoor Children's Schoolhouse & Playroom",
      'Active (2 Desks)',
      'Xeno-Decoding Lab',
      'Xeno-Forge Foundry',
      'Android Ascension Cradle',
      'Molecular Synth-Kitchen',
      'Zero-Point Reactor',
      '+5,000W Clean Power',
      'Bio-Alloy Citadel Walls',
      '6/6 Intact',
    ]) {
      check(
        endEraText.includes(expectedText),
        `EraForgeRoadmapModal Endgame SSR displays "${expectedText}"`
      );
    }
    check(!FORBIDDEN_NON_ENGLISH_UI.test(endEraText), 'EraForgeRoadmapModal Endgame SSR text is 100% English');
    check(!FORBIDDEN_RAW_SNAKE_IDS.test(endEraText), 'EraForgeRoadmapModal Endgame SSR text has 0 raw snake_case leaks');

    // 5d. WatchBar CLOSED SSR: NEVER clutters top/bottom HUD bar!
    const watchClosedHtml = renderToStaticMarkup(
      React.createElement(WatchBar, {
        state: citadel,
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
    check(watchClosedHtml.includes('data-testid="watch-mode"'), 'WatchBar closed SSR renders watch-mode');
    check(!watchClosedHtml.includes('data-testid="watchbar-civ-pulse-strip"'), 'WatchBar closed SSR keeps Civ Pulse inside sheet');
    check(!watchClosedHtml.includes('data-testid="wave49-watch-civ-grid-strip"'), 'WatchBar closed SSR NEVER clutters compact top HUD with Wave 49 badge strip');

    // 5e. WatchBar OPEN SSR: renders compact Stage X/7 · Grid Score · Schoolhouse · Zero-Point Power row inside Civilization Pulse sheet
    const watchOpenHtml = renderToStaticMarkup(
      React.createElement(WatchBar, {
        state: citadel,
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
    check(watchOpenHtml.includes('data-testid="watchbar-civ-pulse-strip"'), 'WatchBar open SSR renders watchbar-civ-pulse-strip');
    check(watchOpenHtml.includes('data-testid="wave49-watch-civ-grid-strip"'), 'WatchBar open SSR renders wave49-watch-civ-grid-strip');
    check(watchOpenHtml.includes('data-testid="wave49-watch-stage-badge"'), 'WatchBar open SSR renders Stage badge');
    check(watchOpenHtml.includes('data-testid="wave49-watch-grid-badge"'), 'WatchBar open SSR renders Grid Score badge');
    check(watchOpenHtml.includes('data-testid="wave49-watch-school-badge"'), 'WatchBar open SSR renders Schoolhouse badge');
    check(watchOpenHtml.includes('data-testid="wave49-watch-power-badge"'), 'WatchBar open SSR renders Zero-Point Power badge');

    const watchOpenText = stripHtmlTags(watchOpenHtml);
    check(watchOpenText.includes('Stage 7/7'), 'WatchBar open SSR displays Stage 7/7');
    check(watchOpenText.includes('Grid '), 'WatchBar open SSR displays Grid Score');
    check(watchOpenText.includes('Schoolhouse Active'), 'WatchBar open SSR displays Schoolhouse Active');
    check(watchOpenText.includes('+5,000W Zero-Point'), 'WatchBar open SSR displays +5,000W Zero-Point');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(watchOpenText), 'WatchBar open SSR text is 100% English');
    check(!FORBIDDEN_RAW_SNAKE_IDS.test(watchOpenText), 'WatchBar open SSR text has 0 raw snake_case leaks');

    const watchVm = buildWatchBarViewModel(citadel);
    check(watchVm.competingCalloutCount <= 1, 'WatchBar preserves single-spotlight invariant');

    stopAutopilot(citadel);
  }

  // =========================================================================
  // 6. Static Mobile UX & Architecture Guardrails Audit (390x844 & 844x390)
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const eraSrc = fs.readFileSync(path.join(root, 'src', 'components', 'EraForgeRoadmapModal.tsx'), 'utf8');
    const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
    const selfTestSrc = fs.readFileSync(path.join(root, 'tests', 'wave49UiCitySchoolHud.test.ts'), 'utf8');

    // ZERO liveRuntimeBridge imports in EITHER component file
    const bridgeImportRe = /^\s*import\b.*liveRuntimeBridge|import\s*\([^)]*liveRuntimeBridge/m;
    check(!bridgeImportRe.test(eraSrc), 'EraForgeRoadmapModal.tsx has ZERO liveRuntimeBridge imports');
    check(!bridgeImportRe.test(watchSrc), 'WatchBar.tsx has ZERO liveRuntimeBridge imports');

    // ZERO non-deterministic RNG calls across all owned files
    const forbiddenRandomRe = new RegExp('\\bMath\\.' + 'random\\s*\\(');
    check(!forbiddenRandomRe.test(eraSrc), 'EraForgeRoadmapModal.tsx contains 0 non-deterministic RNG calls');
    check(!forbiddenRandomRe.test(watchSrc), 'WatchBar.tsx contains 0 non-deterministic RNG calls');
    check(!forbiddenRandomRe.test(selfTestSrc), 'wave49UiCitySchoolHud.test.ts contains 0 non-deterministic RNG calls');

    // Ensure test paths resolve via path.resolve(process.cwd(), ...) cleanly
    const forbiddenUrlHelperRe = new RegExp('fileURL' + 'ToPath');
    check(
      !forbiddenUrlHelperRe.test(selfTestSrc),
      'wave49UiCitySchoolHud.test.ts uses path.resolve(process.cwd(), ...) cleanly'
    );

    // 100% English source audit
    for (const [label, src] of [
      ['src/components/EraForgeRoadmapModal.tsx', eraSrc],
      ['src/components/WatchBar.tsx', watchSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English-only`);
    }

    // Responsive mobile layout checks (390x844 & 844x390)
    const eraPanelMatch = eraSrc.match(/data-testid="wave49-civ-mission-city-panel"[\s\S]*?<\/section>/);
    check(Boolean(eraPanelMatch), 'EraForgeRoadmapModal.tsx renders wave49-civ-mission-city-panel section');
    const eraPanel = eraPanelMatch![0];
    check(
      eraPanel.includes('flex-col sm:flex-row') &&
        eraPanel.includes('min-w-0') &&
        eraPanel.includes('overflow-hidden'),
      'wave49-civ-mission-city-panel enforces flex-col sm:flex-row, min-w-0, and overflow-hidden'
    );

    const eraButtons = extractJsxButtonOpenTags(eraSrc);
    check(eraButtons.length >= 6, `EraForgeRoadmapModal.tsx interactive buttons audited (${eraButtons.length})`);
    for (let i = 0; i < eraButtons.length; i += 1) {
      const btn = eraButtons[i];
      check(/min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(btn), `EraForgeRoadmapModal button #${i + 1} enforces >=44px tap target`);
      if (btn.includes('disabled=')) {
        check(btn.includes('disabled:text-slate-400'), `EraForgeRoadmapModal disabled button #${i + 1} enforces disabled:text-slate-400`);
      }
    }

    // WatchBar Civilization Pulse section retains all Wave 40 invariants + adds Wave 49 badge row
    const pulseSectionMatch = watchSrc.match(/data-testid="watchbar-civ-pulse-strip"[\s\S]*?<\/section>/);
    check(Boolean(pulseSectionMatch), 'WatchBar.tsx renders watchbar-civ-pulse-strip section');
    const pulseSection = pulseSectionMatch![0];
    check(
      pulseSection.includes('data-testid="wave49-watch-civ-grid-strip"') &&
        pulseSection.includes('flex-col sm:flex-row') &&
        pulseSection.includes('grid-cols-2 sm:grid-cols-4') &&
        pulseSection.includes('min-w-0') &&
        pulseSection.includes('overflow-hidden'),
      'WatchBar Civilization Pulse includes wave49-watch-civ-grid-strip with responsive 390x844/844x390 layout guards'
    );

    const watchPulseButtons = extractJsxButtonOpenTags(pulseSection);
    check(watchPulseButtons.length >= 2, `WatchBar Civ Pulse buttons audited (${watchPulseButtons.length})`);
    for (let i = 0; i < watchPulseButtons.length; i += 1) {
      const btn = watchPulseButtons[i];
      check(/min-h-\[(?:4[4-9]|[5-9]\d)px\]/.test(btn), `WatchBar Civ Pulse button #${i + 1} enforces min-h-[44px]`);
      check(btn.includes('disabled:text-slate-400'), `WatchBar Civ Pulse button #${i + 1} enforces disabled:text-slate-400`);
    }

    const hudPulseMatch = watchSrc.match(/data-testid="watch-district-pulse"[\s\S]*?<\/div>/);
    check(
      Boolean(hudPulseMatch && !hudPulseMatch[0].includes('wave49-watch-civ-grid-strip')),
      'Compact top HUD pulse strip remains completely uncluttered by Wave 49 overlay badges'
    );
  }

  const summary =
    `Wave 49 Track 4 Civilization Mission, Master City Grid, Schoolhouse & Physical Alien Facility HUD verified (${assertions} assertions): ` +
    'pure zero-mutation buildWave49CivMasterplanViewModel + buildWave49WatchCivGridBadge across Day 1 camp, mid-game grid city with enclosed Schoolhouse, endgame Stage 7/7 Alien Citadel with +5,000W Zero-Point Reactor & Starship, Solar Flare honesty, SSR via react-dom/server.browser for BOTH EraForgeRoadmapModal & WatchBar, 100% English, 0 raw snake_case, >=44px tap targets, flex-col sm:flex-row, 0 liveRuntimeBridge imports & 0 non-deterministic RNG.';

  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave49UiCitySchoolHudTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave49UiCitySchoolHud.test.ts')
) {
  const res = runWave49UiCitySchoolHudTests();
  console.log(`PASS wave49UiCitySchoolHud (${res.assertions} assertions): ${res.summary}`);
  process.exit(0);
}
