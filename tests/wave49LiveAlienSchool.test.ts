import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  WAVE49_DREAM_DOME_JOY_BONUS,
  WAVE49_DREAM_DOME_MOOD_BONUS,
  WAVE49_DREAM_DOME_TENSION_CALM,
  WAVE49_FACILITY_SYNERGY_START_DAY,
  WAVE49_GRAV_PAD_SPEED_MULTIPLIER,
  WAVE49_PHASE_GATE_LOGISTICS_BONUS_PCT,
  WAVE49_SCHOOLHOUSE_BONUS_PCT,
  WAVE49_SCHOOLHOUSE_DAILY_BONUS,
  WAVE49_XENO_LAB_SPEED_MULTIPLIER,
  dispatchLiveFederationConvoy,
  getColonyPhysicalFacilitySynergies,
  getLiveAiMindStream,
  getLiveAlienAscensionSnapshot,
  getLiveDynamicStorytellerSnapshot,
  getLiveDynastyInnovSnapshot,
  getLiveFederationState,
  getLiveMaritimePoliticsSnapshot,
  launchLiveCoalitionRaid,
  startLiveXenoDecoding,
  stepLiveAlienTechDaily,
  stepLiveDynamicStorytellerDaily,
  stepLiveRuntimeBridge,
  stepMaritimeTradePoliticsDaily,
  triggerLiveRaidAlienSalvageDiscovery,
  triggerLiveStorytellerEvent,
  type CompactLiveAlienAscensionSave,
  type CompactLiveDynamicStorytellerSave,
  type CompactLiveDynastyInnovSave,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Structure, StructureType } from '../src/game/types';

const FORBIDDEN_RAW_SNAKE_PROSE =
  /\b(?:school_desk|xeno_lab|xeno_forge|android_cradle|synth_kitchen|zero_point_gen|bio_alloy_wall|dream_dome|grav_pad|phase_gate|xeno_android_chassis|phase_lance_rifle|holographic_dream_dome|anti_grav_skimmer|phase_gate_teleporter|w49_schoolhouse_\d+|w46_xeno_[a-z0-9_]+)\b/i;

function ensureTestLocalStorage(): () => void {
  const g = globalThis as unknown as { localStorage?: Storage };
  if (g.localStorage) return () => {};
  const map = new Map<string, string>();
  g.localStorage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  return () => {
    delete g.localStorage;
  };
}

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.fire = 0;
      t.filth = 0;
    }
  }
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall' | 'bio_alloy_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  brokenDown = false
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = brokenDown
    ? { type, hp, maxHp: hp, brokenDown: true }
    : { type, hp, maxHp: hp };
}

function makeWave49Colony(
  seed = 490101,
  day = 12,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>,
  opts?: { withPower?: boolean; withResearchBench?: boolean; withAutopilot?: boolean }
): GameState {
  const s = runWithClock({ rng: seed, sequence: 49000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave49Facility-${seed}`,
      'temperate',
      'summer',
      'crashlanded',
      crewOverride ? structuredClone(crewOverride) : generateStartingCrew('crashlanded', false),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 18, cy - 18, cx + 18, cy + 18);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = hour;
  s.season = 'summer';
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 1e9 };

  while (s.pawns.length < 5) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w49-pawn-${idx}`,
      name: `Pioneer ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 10, intellectual: 11 },
      roles: { ...base.roles, builder: true, hauler: true, researcher: true },
    });
  }
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.joy = 72;
    p.mood = 72;
    p.targetMood = 72;
    p.mentalBreakUntil = 0;
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.job = { type: 'idle', label: 'Ready' };
    p.skills.intellectual = Math.max(10, p.skills.intellectual);
    p.skills.construction = Math.max(9, p.skills.construction);
  }

  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');
  placeBuilt(s, cx - 4, cy - 3, 'bed');

  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  if (opts?.withResearchBench !== false) {
    placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  }
  placeBuilt(s, cx + 3, cy - 4, 'forge');
  placeBuilt(s, cx + 4, cy - 4, 'table');

  buildBoxRoom(s, cx - 7, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy + 5, 'hearth_cafe');
  placeBuilt(s, cx - 5, cy + 5, 'tavern_bar');
  placeBuilt(s, cx - 4, cy + 5, 'table');

  if (opts?.withPower !== false) {
    placeBuilt(s, cx - 10, cy - 1, 'solar_panel');
    placeBuilt(s, cx - 10, cy, 'geothermal_generator');
    placeBuilt(s, cx - 11, cy - 1, 'battery');
    s.batteryCharge = 260;
  } else {
    s.batteryCharge = 0;
  }

  s.resources.wood = 900;
  s.resources.stone = 800;
  s.resources.steel = 1500;
  s.resources.component = 90;
  s.resources.meal = 80;
  s.resources.raw_food = 80;
  s.resources.medicine = 25;
  s.resources.silver = 2500;
  s.resources.chemfuel = 120;

  if (opts?.withAutopilot !== false) {
    startHandsFree(s);
    setPolicy(s, { mode: 'delegate', radius: 24, reserve: 30, woodTarget: 120 });
    activateAutopilot(s);
    if (s.autonomy) s.autonomy.nextCheck = 1e9;
  }
  markGridDirty(s);
  return s;
}

function seedSalvagePool(
  s: GameState,
  counts: { xeno_core: number; phase_alloy: number; bio_circuit: number; zero_point_cell: number }
): void {
  const aug = s as unknown as {
    livingExpansion?: { alienAscension?: CompactLiveAlienAscensionSave };
    wave46AlienAscension?: CompactLiveAlienAscensionSave;
  };
  const saved = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;
  if (!saved || !saved.p) return;
  (saved.p as { sv?: number[] }).sv = [
    counts.xeno_core,
    counts.phase_alloy,
    counts.bio_circuit,
    counts.zero_point_cell,
  ];
}

export function runWave49LiveAlienSchoolTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 49 Live Alien & Schoolhouse Bridge FAIL: ${msg}`);
    }
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ========================================================================
    // 1. Pure Read-Only getColonyPhysicalFacilitySynergies(s)
    // ========================================================================
    check(
      WAVE49_FACILITY_SYNERGY_START_DAY === 10 &&
        WAVE49_SCHOOLHOUSE_DAILY_BONUS === 8 &&
        WAVE49_SCHOOLHOUSE_BONUS_PCT === 40 &&
        WAVE49_XENO_LAB_SPEED_MULTIPLIER === 1.35 &&
        WAVE49_DREAM_DOME_MOOD_BONUS === 4 &&
        WAVE49_DREAM_DOME_JOY_BONUS === 6 &&
        WAVE49_DREAM_DOME_TENSION_CALM === 2 &&
        WAVE49_GRAV_PAD_SPEED_MULTIPLIER === 1.35 &&
        WAVE49_PHASE_GATE_LOGISTICS_BONUS_PCT === 35,
      'Wave 49 exported literal constants must match exact tuning specification'
    );

    const baseCol = makeWave49Colony(490001, 12, 10);
    const beforeBaseJson = JSON.stringify(baseCol);
    const baseSyn = getColonyPhysicalFacilitySynergies(baseCol);
    const afterBaseJson = JSON.stringify(baseCol);

    check(
      beforeBaseJson === afterBaseJson,
      'getColonyPhysicalFacilitySynergies must perform ZERO state mutation on unbuilt colony'
    );
    check(
      baseSyn.schoolhouseBonusPct === 0,
      `Unbuilt colony schoolhouseBonusPct must be 0 (got ${baseSyn.schoolhouseBonusPct})`
    );
    check(
      baseSyn.xenoLabSpeedMultiplier === 1,
      `Unbuilt colony xenoLabSpeedMultiplier must be 1 (got ${baseSyn.xenoLabSpeedMultiplier})`
    );
    check(
      baseSyn.dreamDomeMoodBonus === 0,
      `Unbuilt colony dreamDomeMoodBonus must be 0 (got ${baseSyn.dreamDomeMoodBonus})`
    );
    check(
      baseSyn.gravPadExpeditionSpeedMultiplier === 1,
      `Unbuilt colony gravPadExpeditionSpeedMultiplier must be 1 (got ${baseSyn.gravPadExpeditionSpeedMultiplier})`
    );
    check(
      baseSyn.phaseGateLogisticsBonusPct === 0,
      `Unbuilt colony phaseGateLogisticsBonusPct must be 0 (got ${baseSyn.phaseGateLogisticsBonusPct})`
    );
    check(
      baseSyn.zeroPointActiveW === 0 && baseSyn.bioAlloyWallCount === 0,
      `Unbuilt colony zeroPointActiveW & bioAlloyWallCount must be 0 (got ${baseSyn.zeroPointActiveW}W, ${baseSyn.bioAlloyWallCount})`
    );

    // Outdoor school_desk must NOT count as an enclosed Schoolhouse
    const cx = Math.floor(baseCol.width / 2);
    const cy = Math.floor(baseCol.height / 2);
    placeBuilt(baseCol, cx + 10, cy + 10, 'school_desk');
    markGridDirty(baseCol);
    check(
      getColonyPhysicalFacilitySynergies(baseCol).schoolhouseBonusPct === 0,
      'Outdoor unenclosed school_desk must report schoolhouseBonusPct === 0'
    );

    // Enclosed school_desk + full powered Alien facility suite
    buildBoxRoom(baseCol, cx + 8, cy + 4, 5, 5, 'stone_wall', 'wood_floor');
    placeBuilt(baseCol, cx + 10, cy + 6, 'school_desk');
    placeBuilt(baseCol, cx + 3, cy - 3, 'xeno_lab');
    placeBuilt(baseCol, cx + 4, cy - 3, 'xeno_forge');
    placeBuilt(baseCol, cx + 5, cy - 3, 'android_cradle');
    placeBuilt(baseCol, cx + 5, cy - 4, 'synth_kitchen');
    placeBuilt(baseCol, cx - 10, cy + 2, 'zero_point_gen');
    placeBuilt(baseCol, cx - 9, cy + 2, 'dream_dome');
    placeBuilt(baseCol, cx - 12, cy + 2, 'grav_pad');
    placeBuilt(baseCol, cx - 13, cy + 2, 'phase_gate');
    placeBuilt(baseCol, cx - 14, cy - 2, 'bio_alloy_wall');
    placeBuilt(baseCol, cx - 14, cy - 1, 'bio_alloy_wall');
    placeBuilt(baseCol, cx - 14, cy, 'bio_alloy_wall');
    placeBuilt(baseCol, cx - 14, cy + 1, 'bio_alloy_wall');
    markGridDirty(baseCol);

    const beforeBuiltJson = JSON.stringify(baseCol);
    const builtSyn = getColonyPhysicalFacilitySynergies(baseCol);
    const afterBuiltJson = JSON.stringify(baseCol);
    check(
      beforeBuiltJson === afterBuiltJson,
      'getColonyPhysicalFacilitySynergies must perform ZERO state mutation on full Alien citadel'
    );
    check(
      builtSyn.schoolhouseBonusPct === 40,
      `Enclosed school_desk must report schoolhouseBonusPct === 40 (got ${builtSyn.schoolhouseBonusPct})`
    );
    check(
      builtSyn.xenoLabSpeedMultiplier === 1.35,
      `Powered operational xeno_lab must report xenoLabSpeedMultiplier === 1.35 (got ${builtSyn.xenoLabSpeedMultiplier})`
    );
    check(
      builtSyn.dreamDomeMoodBonus === 4,
      `Powered operational dream_dome must report dreamDomeMoodBonus === 4 (got ${builtSyn.dreamDomeMoodBonus})`
    );
    check(
      builtSyn.gravPadExpeditionSpeedMultiplier === 1.35,
      `Powered operational grav_pad must report gravPadExpeditionSpeedMultiplier === 1.35 (got ${builtSyn.gravPadExpeditionSpeedMultiplier})`
    );
    check(
      builtSyn.phaseGateLogisticsBonusPct === 35,
      `Powered operational phase_gate must report phaseGateLogisticsBonusPct === 35 (got ${builtSyn.phaseGateLogisticsBonusPct})`
    );
    check(
      builtSyn.zeroPointActiveW === 5000,
      `Operational zero_point_gen must report zeroPointActiveW === 5000 (got ${builtSyn.zeroPointActiveW})`
    );
    check(
      builtSyn.bioAlloyWallCount === 4,
      `4 bio_alloy_wall tiles must report bioAlloyWallCount === 4 (got ${builtSyn.bioAlloyWallCount})`
    );

    // Solar flare disables electric synergies & Zero-Point output while keeping non-electric school_desk & bio_alloy_wall
    baseCol.weather = { type: 'solar_flare', endsAt: 1e9 };
    const flareSyn = getColonyPhysicalFacilitySynergies(baseCol);
    check(
      flareSyn.xenoLabSpeedMultiplier === 1 &&
        flareSyn.dreamDomeMoodBonus === 0 &&
        flareSyn.gravPadExpeditionSpeedMultiplier === 1 &&
        flareSyn.phaseGateLogisticsBonusPct === 0 &&
        flareSyn.zeroPointActiveW === 0 &&
        flareSyn.schoolhouseBonusPct === 40 &&
        flareSyn.bioAlloyWallCount === 4,
      `Solar flare must suspend electric synergies & zeroPointActiveW while preserving enclosed school_desk and bio_alloy_wall (${JSON.stringify(flareSyn)})`
    );

    // Broken machines report zero synergy even in clear powered weather
    baseCol.weather = { type: 'clear', endsAt: 1e9 };
    baseCol.tiles[cy - 3][cx + 3].structure!.brokenDown = true; // xeno_lab
    baseCol.tiles[cy + 2][cx - 9].structure!.brokenDown = true; // dream_dome
    baseCol.tiles[cy + 2][cx - 12].structure!.brokenDown = true; // grav_pad
    baseCol.tiles[cy + 2][cx - 13].structure!.brokenDown = true; // phase_gate
    const brokenSyn = getColonyPhysicalFacilitySynergies(baseCol);
    check(
      brokenSyn.xenoLabSpeedMultiplier === 1 &&
        brokenSyn.dreamDomeMoodBonus === 0 &&
        brokenSyn.gravPadExpeditionSpeedMultiplier === 1 &&
        brokenSyn.phaseGateLogisticsBonusPct === 0 &&
        brokenSyn.zeroPointActiveW === 5000,
      `Broken physical facilities must grant 0 synergy (${JSON.stringify(brokenSyn)})`
    );
    stopAutopilot(baseCol);

    // ========================================================================
    // 2. Indoor Children's Schoolhouse & Playroom (school_desk) Live Synergy
    // ========================================================================
    const schoolCrew = generateStartingCrew('crashlanded', false);
    const colNoDesk = makeWave49Colony(490020, 12, 10, schoolCrew);
    const colOutdoorDesk = makeWave49Colony(490020, 12, 10, schoolCrew);
    const colIndoorDesk = makeWave49Colony(490020, 12, 10, schoolCrew);

    const scx = Math.floor(colIndoorDesk.width / 2);
    const scy = Math.floor(colIndoorDesk.height / 2);
    placeBuilt(colOutdoorDesk, scx + 11, scy + 10, 'school_desk');
    markGridDirty(colOutdoorDesk);

    buildBoxRoom(colIndoorDesk, scx + 8, scy + 4, 5, 5, 'stone_wall', 'wood_floor');
    placeBuilt(colIndoorDesk, scx + 10, scy + 6, 'school_desk');
    markGridDirty(colIndoorDesk);

    // Day 12 (marriage) -> Day 13 (child born)
    for (const c of [colNoDesk, colOutdoorDesk, colIndoorDesk]) {
      stepLiveRuntimeBridge(c, 1 / 30);
      c.day = 13;
      c.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(c, 1 / 30);
    }

    const kidBirthBase = getLiveDynastyInnovSnapshot(colNoDesk).children[0];
    const kidBirthIndoor = getLiveDynastyInnovSnapshot(colIndoorDesk).children[0];
    check(
      Boolean(kidBirthBase && kidBirthIndoor) &&
        kidBirthBase.name === kidBirthIndoor.name &&
        kidBirthBase.schoolingPct === 0 &&
        kidBirthIndoor.schoolingPct === 0,
      'Day 13 newborn children must start identically at 0% schooling across baseline and Schoolhouse colonies'
    );

    // Day 14: First schooling day
    for (const c of [colNoDesk, colOutdoorDesk, colIndoorDesk]) {
      c.day = 14;
      c.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(c, 1 / 30);
    }

    const kid14Base = getLiveDynastyInnovSnapshot(colNoDesk).children[0];
    const kid14Outdoor = getLiveDynastyInnovSnapshot(colOutdoorDesk).children[0];
    const kid14Indoor = getLiveDynastyInnovSnapshot(colIndoorDesk).children[0];

    check(
      kid14Outdoor.schoolingPct === kid14Base.schoolingPct,
      `Outdoor unenclosed school_desk must match baseline schooling (${kid14Outdoor.schoolingPct} vs ${kid14Base.schoolingPct})`
    );
    check(
      kid14Indoor.schoolingPct === kid14Base.schoolingPct + WAVE49_SCHOOLHOUSE_DAILY_BONUS,
      `Enclosed school_desk must grant exact +8 daily schooling progress on Day 14 (got ${kid14Indoor.schoolingPct} vs baseline ${kid14Base.schoolingPct})`
    );
    check(
      kid14Indoor.stage === 'child' && kid14Indoor.schoolingPct <= 100 && kid14Indoor.schoolingPct >= 0,
      `Enclosed school_desk must preserve smooth stage transition (infant -> child) without skipping (stage=${kid14Indoor.stage}, sc=${kid14Indoor.schoolingPct})`
    );

    // Check heartwarming plain-English Chronicle & AI Mind moment naming the real child
    const schoolChronicles = (colIndoorDesk.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Schoolhouse Playroom')
    );
    const baseSchoolChronicles = (colNoDesk.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Schoolhouse Playroom')
    );
    const schoolThoughts = getLiveAiMindStream(colIndoorDesk).thoughts.filter(
      (t) => t.actorName === 'Schoolhouse Mentor AI'
    );
    check(
      baseSchoolChronicles.length === 0,
      'Baseline colony without enclosed school_desk must emit 0 Schoolhouse Playroom Chronicle entries'
    );
    check(
      schoolChronicles.length === 1 &&
        schoolChronicles[0].text.includes(kid14Indoor.name) &&
        schoolChronicles[0].text.includes('Schoolhouse Playroom'),
      `Enclosed school_desk must emit heartwarming Chronicle naming real child ${kid14Indoor.name} (got: ${schoolChronicles[0]?.text ?? 'none'})`
    );
    check(
      schoolThoughts.length >= 1 &&
        schoolThoughts[0].actionTaken.includes(kid14Indoor.name) &&
        schoolThoughts[0].actionTaken.includes('Schoolhouse Playroom'),
      `Enclosed school_desk must emit plain-English AI Mind moment naming ${kid14Indoor.name}`
    );
    check(
      schoolChronicles.every(
        (e) =>
          !e.title.includes('_') &&
          !e.text.includes('_') &&
          !FORBIDDEN_RAW_SNAKE_PROSE.test(`${e.title} ${e.text}`)
      ) &&
        schoolThoughts.every(
          (t) =>
            !FORBIDDEN_RAW_SNAKE_PROSE.test(
              `${t.situation} ${t.decision} ${t.actionTaken} ${t.outcome}`
            )
        ),
      'Schoolhouse Playroom Chronicle & AI Mind entries must contain 0 snake_case tokens'
    );

    // Verify Schoolhouse added ZERO resource mutations compared to identical baseline & outdoor colonies
    check(
      JSON.stringify(colIndoorDesk.resources) === JSON.stringify(colNoDesk.resources) &&
        JSON.stringify(colIndoorDesk.resources) === JSON.stringify(colOutdoorDesk.resources),
      'Enclosed school_desk daily schooling synergy must perform ZERO resource mutations relative to baseline'
    );

    // Day 15: Second schooling day (another +8 over baseline; no duplicate Chronicle spam on consecutive day)
    for (const c of [colNoDesk, colIndoorDesk]) {
      c.day = 15;
      c.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(c, 1 / 30);
    }
    const kid15Base = getLiveDynastyInnovSnapshot(colNoDesk).children[0];
    const kid15Indoor = getLiveDynastyInnovSnapshot(colIndoorDesk).children[0];
    const schoolChroniclesDay15 = (colIndoorDesk.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Schoolhouse Playroom')
    );
    check(
      kid15Indoor.schoolingPct === Math.min(100, kid15Base.schoolingPct + 16) &&
        kid15Indoor.stage === 'apprentice',
      `Day 15 enclosed school_desk must continue accelerating schooling smoothly into apprentice (${kid15Indoor.schoolingPct} vs ${kid15Base.schoolingPct})`
    );
    check(
      schoolChroniclesDay15.length === 1,
      `Schoolhouse Playroom Chronicle must stay periodic (no consecutive-day spam; count=${schoolChroniclesDay15.length})`
    );

    // Day 16: Reaches 100% graduation earlier & emits next periodic Schoolhouse Playroom moment
    for (const c of [colNoDesk, colIndoorDesk]) {
      c.day = 16;
      c.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(c, 1 / 30);
    }
    const kid16Base = getLiveDynastyInnovSnapshot(colNoDesk).children[0];
    const kid16Indoor = getLiveDynastyInnovSnapshot(colIndoorDesk).children[0];
    const schoolChroniclesDay16 = (colIndoorDesk.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Schoolhouse Playroom')
    );
    check(
      kid16Indoor.schoolingPct === 100 && kid16Base.schoolingPct < 100,
      `Enclosed school_desk must allow child to reach 100% schooling a full day ahead of baseline (indoor=${kid16Indoor.schoolingPct}, base=${kid16Base.schoolingPct})`
    );
    check(
      schoolChroniclesDay16.length === 2,
      `Day 16 must emit second periodic Schoolhouse Playroom Chronicle entry (count=${schoolChroniclesDay16.length})`
    );

    for (const c of [colNoDesk, colOutdoorDesk, colIndoorDesk]) stopAutopilot(c);

    // ========================================================================
    // 3. Operational Powered Xeno-Decoding Lab (xeno_lab) Live Synergy
    // ========================================================================
    const labCrew = generateStartingCrew('crashlanded', false);
    const labBase = makeWave49Colony(490030, 10, 10, labCrew);
    const labBroken = makeWave49Colony(490030, 10, 10, labCrew);
    const labPowered = makeWave49Colony(490030, 10, 10, labCrew);
    const labUnpoweredOnly = makeWave49Colony(490030, 10, 10, labCrew, {
      withPower: false,
      withResearchBench: false,
    });

    const lcx = Math.floor(labBase.width / 2);
    const lcy = Math.floor(labBase.height / 2);
    placeBuilt(labBroken, lcx + 3, lcy - 3, 'xeno_lab', true);
    markGridDirty(labBroken);
    placeBuilt(labPowered, lcx + 3, lcy - 3, 'xeno_lab', false);
    placeBuilt(labPowered, lcx - 10, lcy + 2, 'zero_point_gen', false);
    markGridDirty(labPowered);
    placeBuilt(labUnpoweredOnly, lcx + 3, lcy - 3, 'xeno_lab', false);
    markGridDirty(labUnpoweredOnly);

    for (const c of [labBase, labBroken, labPowered, labUnpoweredOnly]) {
      triggerLiveRaidAlienSalvageDiscovery(c, {
        raidSucceeded: true,
        sourceFactionName: 'Starfall Vault',
        rivalTechTier: 'ancient',
        forceVaultBreach: true,
      });
      seedSalvagePool(c, {
        xeno_core: 5,
        phase_alloy: 5,
        bio_circuit: 5,
        zero_point_cell: 5,
      });
      const startRes = startLiveXenoDecoding(c, 'xeno_android_chassis');
      check(
        startRes.ok,
        `startLiveXenoDecoding(xeno_android_chassis) must succeed (${startRes.reason})`
      );
    }

    const labPoweredSteelBefore = labPowered.resources.steel;
    const labPoweredSilverBefore = labPowered.resources.silver;
    const labPoweredCompBefore = labPowered.resources.component ?? 0;

    // Advance 1 day (Day 10 -> Day 11)
    for (const c of [labBase, labBroken, labPowered, labUnpoweredOnly]) {
      c.day = 11;
      c.gameTime += SECONDS_PER_DAY;
      stepLiveAlienTechDaily(c);
    }

    const snapLabBase = getLiveAlienAscensionSnapshot(labBase);
    const snapLabBroken = getLiveAlienAscensionSnapshot(labBroken);
    const snapLabPowered = getLiveAlienAscensionSnapshot(labPowered);
    const snapLabUnpoweredOnly = getLiveAlienAscensionSnapshot(labUnpoweredOnly);

    check(
      Boolean(snapLabBase.activeDecoding && snapLabBroken.activeDecoding && snapLabPowered.activeDecoding),
      'All three decoding colonies must still be actively decoding 3-day Xeno-Android Chassis after Day 1'
    );
    check(
      snapLabBroken.activeDecoding!.progressDays === snapLabBase.activeDecoding!.progressDays,
      `Broken xeno_lab must match unbuilt baseline progress (${snapLabBroken.activeDecoding!.progressDays} vs ${snapLabBase.activeDecoding!.progressDays})`
    );
    const expectedBoostedProgress =
      Math.round(snapLabBase.activeDecoding!.progressDays * WAVE49_XENO_LAB_SPEED_MULTIPLIER * 100) /
      100;
    check(
      Math.abs(snapLabPowered.activeDecoding!.progressDays - expectedBoostedProgress) < 0.02 &&
        snapLabPowered.activeDecoding!.progressDays > snapLabBase.activeDecoding!.progressDays,
      `Operational powered xeno_lab must accelerate daily decoding by +35% (got ${snapLabPowered.activeDecoding!.progressDays} vs expected ${expectedBoostedProgress}, baseline ${snapLabBase.activeDecoding!.progressDays})`
    );
    check(
      snapLabUnpoweredOnly.activeDecoding!.progressDays === 0,
      `Unpowered standalone xeno_lab must pause decoding cleanly at 0 progress (got ${snapLabUnpoweredOnly.activeDecoding!.progressDays})`
    );
    check(
      labPowered.resources.steel === labPoweredSteelBefore &&
        labPowered.resources.silver === labPoweredSilverBefore &&
        (labPowered.resources.component ?? 0) === labPoweredCompBefore,
      'Physical xeno_lab daily acceleration must grant ZERO free resources or extra charges'
    );

    const labAiNotes = getLiveAiMindStream(labPowered).thoughts.filter(
      (t) =>
        t.actorId === 'xeno_decoding_director' &&
        t.actionTaken.includes('Powered Xeno-Decoding Lab') &&
        t.actionTaken.includes('35%')
    );
    check(
      labAiNotes.length >= 1 &&
        labAiNotes.every(
          (t) =>
            !FORBIDDEN_RAW_SNAKE_PROSE.test(
              `${t.situation} ${t.decision} ${t.actionTaken} ${t.outcome}`
            )
        ),
      'Operational powered xeno_lab must log a crisp plain-English AI Mind progress note with 0 snake_case'
    );

    // Advance 2 more days -> powered xeno_lab completes Xeno-Android Chassis ahead of or strictly >= baseline
    for (let d = 12; d <= 13; d++) {
      labBase.day = d;
      labBase.gameTime += SECONDS_PER_DAY;
      stepLiveAlienTechDaily(labBase);
      labPowered.day = d;
      labPowered.gameTime += SECONDS_PER_DAY;
      stepLiveAlienTechDaily(labPowered);
    }
    check(
      getLiveAlienAscensionSnapshot(labPowered).unlockedTechs.includes('xeno_android_chassis'),
      'Operational powered xeno_lab must complete decoding Xeno-Android Chassis cleanly'
    );

    for (const c of [labBase, labBroken, labPowered, labUnpoweredOnly]) stopAutopilot(c);

    // ========================================================================
    // 4. Operational Powered Holographic Dream-Dome (dream_dome) Live Synergy
    // ========================================================================
    const dreamCrew = generateStartingCrew('crashlanded', false);
    const dreamBase = makeWave49Colony(490040, 10, 10, dreamCrew);
    const dreamActive = makeWave49Colony(490040, 10, 10, dreamCrew);
    const dreamUnpowered = makeWave49Colony(490040, 10, 10, dreamCrew, { withPower: false });

    const dcx = Math.floor(dreamActive.width / 2);
    const dcy = Math.floor(dreamActive.height / 2);
    placeBuilt(dreamActive, dcx - 9, dcy + 2, 'dream_dome');
    markGridDirty(dreamActive);
    placeBuilt(dreamUnpowered, dcx - 9, dcy + 2, 'dream_dome');
    markGridDirty(dreamUnpowered);

    // Initialize Dynamic Storyteller cleanly on Day 10 on all 3 colonies so tension is active
    for (const c of [dreamBase, dreamActive, dreamUnpowered]) {
      triggerLiveStorytellerEvent(c, 'meteorite_ore_fall');
      const aug = c as unknown as {
        livingExpansion?: { storyteller?: CompactLiveDynamicStorytellerSave };
      };
      if (aug.livingExpansion?.storyteller?.p) {
        (aug.livingExpansion.storyteller.p as { t?: number; ae?: unknown }).t = 44;
        (aug.livingExpansion.storyteller.p as { ae?: unknown }).ae = null;
      }
      // Put pawn[0] asleep and pawns[1..4] awake at camp with room below cap
      c.pawns[0].job = { type: 'sleep', label: 'Sleeping' };
      c.pawns[0].mood = 70;
      c.pawns[0].joy = 70;
      for (let i = 1; i < c.pawns.length; i++) {
        c.pawns[i].job = { type: 'idle', label: 'Awake' };
        c.pawns[i].mood = 70;
        c.pawns[i].joy = 68;
      }
      // Prime Day 10 alienAscension state so Day 11 executes a single clean daily boundary
      stepLiveAlienTechDaily(c);
      // Reset pawn mood/joy right after Day 10 init to measure exact single-day Day 11 delta
      c.pawns[0].mood = 70;
      c.pawns[0].joy = 70;
      for (let i = 1; i < c.pawns.length; i++) {
        c.pawns[i].mood = 70;
        c.pawns[i].joy = 68;
      }
    }

    const dreamResBefore = JSON.stringify(dreamActive.resources);
    const dreamStoryTensionBefore = getLiveDynamicStorytellerSnapshot(dreamActive).colonyTension;
    check(
      dreamStoryTensionBefore === 44,
      `Pre-step storyteller tension must be 44 (got ${dreamStoryTensionBefore})`
    );

    // Advance 1 day (Day 10 -> Day 11)
    for (const c of [dreamBase, dreamActive, dreamUnpowered]) {
      c.day = 11;
      c.gameTime += SECONDS_PER_DAY;
      stepLiveAlienTechDaily(c);
      stepLiveDynamicStorytellerDaily(c);
    }

    check(
      dreamActive.pawns[1].mood === dreamBase.pawns[1].mood + WAVE49_DREAM_DOME_MOOD_BONUS &&
        dreamActive.pawns[1].joy === dreamBase.pawns[1].joy + WAVE49_DREAM_DOME_JOY_BONUS,
      `Powered dream_dome must lift awake camp colonist by +4 mood & +6 joy (got mood=${dreamActive.pawns[1].mood}/${dreamBase.pawns[1].mood}, joy=${dreamActive.pawns[1].joy}/${dreamBase.pawns[1].joy})`
    );
    check(
      dreamActive.pawns[0].mood === dreamBase.pawns[0].mood &&
        dreamActive.pawns[0].joy === dreamBase.pawns[0].joy,
      `Sleeping colonist must NOT receive awake dream_dome boost (mood=${dreamActive.pawns[0].mood}, joy=${dreamActive.pawns[0].joy})`
    );
    check(
      dreamUnpowered.pawns[1].mood === dreamBase.pawns[1].mood &&
        dreamUnpowered.pawns[1].joy === dreamBase.pawns[1].joy,
      'Unpowered dream_dome must grant ZERO mood/joy boost'
    );

    const baseTension11 = getLiveDynamicStorytellerSnapshot(dreamBase).colonyTension;
    const activeTension11 = getLiveDynamicStorytellerSnapshot(dreamActive).colonyTension;
    const unpoweredTension11 = getLiveDynamicStorytellerSnapshot(dreamUnpowered).colonyTension;
    check(
      activeTension11 === Math.max(0, baseTension11 - WAVE49_DREAM_DOME_TENSION_CALM),
      `Powered dream_dome must calm storyteller tension by -2 (got ${activeTension11} vs baseline ${baseTension11})`
    );
    check(
      unpoweredTension11 === baseTension11,
      `Unpowered dream_dome must leave storyteller tension unchanged (got ${unpoweredTension11} vs ${baseTension11})`
    );
    check(
      JSON.stringify(dreamActive.resources) === dreamResBefore &&
        JSON.stringify(dreamActive.resources) === JSON.stringify(dreamBase.resources),
      'Powered dream_dome must grant ZERO free resources'
    );

    // Cap check: mood & joy never exceed 100
    dreamActive.pawns[1].mood = 99;
    dreamActive.pawns[1].joy = 98;
    dreamActive.day = 12;
    dreamActive.gameTime += SECONDS_PER_DAY;
    stepLiveAlienTechDaily(dreamActive);
    check(
      dreamActive.pawns[1].mood === 100 && dreamActive.pawns[1].joy === 100,
      `Powered dream_dome must cap mood/joy cleanly at 100 (mood=${dreamActive.pawns[1].mood}, joy=${dreamActive.pawns[1].joy})`
    );

    for (const c of [dreamBase, dreamActive, dreamUnpowered]) stopAutopilot(c);

    // ========================================================================
    // 5. Anti-Grav Skimmer Pad (grav_pad) & Phase-Gate Teleporter (phase_gate)
    //    Live Federation Convoy, Coalition Raid & Maritime Arrival Acceleration
    // ========================================================================
    const logCrew = generateStartingCrew('crashlanded', false);
    const fedBase = makeWave49Colony(490050, 12, 10, logCrew);
    const fedPhase = makeWave49Colony(490050, 12, 10, logCrew);
    const fedGrav = makeWave49Colony(490050, 12, 10, logCrew);
    const fedUnpowered = makeWave49Colony(490050, 12, 10, logCrew, { withPower: false });

    const fcx = Math.floor(fedBase.width / 2);
    const fcy = Math.floor(fedBase.height / 2);
    placeBuilt(fedPhase, fcx - 12, fcy + 2, 'phase_gate');
    markGridDirty(fedPhase);
    placeBuilt(fedGrav, fcx - 12, fcy + 2, 'grav_pad');
    markGridDirty(fedGrav);
    placeBuilt(fedUnpowered, fcx - 12, fcy + 2, 'phase_gate');
    markGridDirty(fedUnpowered);

    // Prime Federation state on Day 12
    for (const c of [fedBase, fedPhase, fedGrav, fedUnpowered]) {
      stepLiveRuntimeBridge(c, 1 / 30);
    }
    const sisterMember = getLiveFederationState(fedBase).members.find(
      (m) => m.id !== 'home' && m.status === 'active'
    );
    check(Boolean(sisterMember), 'Federation must have an active sister member colony on Day 12');
    const sisterId = sisterMember!.id;

    // 5a. Federation Convoy 1-day faster arrival
    const convoyBase = dispatchLiveFederationConvoy(fedBase, {
      fromMemberId: 'home',
      toMemberId: sisterId,
      cargo: { steel: 20, silver: 30 },
    });
    const convoyPhase = dispatchLiveFederationConvoy(fedPhase, {
      fromMemberId: 'home',
      toMemberId: sisterId,
      cargo: { steel: 20, silver: 30 },
    });
    const convoyGrav = dispatchLiveFederationConvoy(fedGrav, {
      fromMemberId: 'home',
      toMemberId: sisterId,
      cargo: { steel: 20, silver: 30 },
    });
    const convoyUnpowered = dispatchLiveFederationConvoy(fedUnpowered, {
      fromMemberId: 'home',
      toMemberId: sisterId,
      cargo: { steel: 20, silver: 30 },
    });

    check(
      convoyBase.ok && convoyPhase.ok && convoyGrav.ok && convoyUnpowered.ok,
      'Federation trade convoy dispatch must succeed across all test colonies'
    );
    check(
      Boolean(convoyBase.data && convoyPhase.data && convoyGrav.data && convoyUnpowered.data),
      'Federation trade convoy dispatch must return convoy data for all test colonies'
    );
    check(
      convoyBase.data!.transitDays > 1,
      `Baseline Federation convoy transitDays must be > 1 (got ${convoyBase.data!.transitDays})`
    );
    check(
      convoyPhase.data!.arrivalDay === convoyBase.data!.arrivalDay - 1,
      `Powered phase_gate must deliver Federation convoy 1 day earlier (base=${convoyBase.data!.arrivalDay}, phase=${convoyPhase.data!.arrivalDay})`
    );
    check(
      convoyGrav.data!.arrivalDay === convoyBase.data!.arrivalDay - 1,
      `Powered grav_pad must deliver Federation convoy 1 day earlier (base=${convoyBase.data!.arrivalDay}, grav=${convoyGrav.data!.arrivalDay})`
    );
    check(
      convoyUnpowered.data!.arrivalDay === convoyBase.data!.arrivalDay,
      `Unpowered phase_gate must NOT accelerate convoy arrival (${convoyUnpowered.data!.arrivalDay} vs ${convoyBase.data!.arrivalDay})`
    );
    check(
      fedPhase.resources.steel === fedBase.resources.steel &&
        fedPhase.resources.silver === fedBase.resources.silver,
      'Accelerated convoy must deduct exact identical cargo with ZERO freebies'
    );

    // 5b. Federation Coalition Raid 1-day faster return/cooldown recovery
    const raidTarget = {
      id: 'w49_fortress',
      name: 'Obsidian Keep',
      archetype: 'raider_fortress' as const,
      distanceDays: 3,
      defensePower: 90,
      vaultLoot: { silver: 120, steel: 40 },
    };
    const raidBase = launchLiveCoalitionRaid(fedBase, {
      target: raidTarget,
      participants: [{ memberId: 'home', committedPower: 30 }],
    });
    const raidGrav = launchLiveCoalitionRaid(fedGrav, {
      target: raidTarget,
      participants: [{ memberId: 'home', committedPower: 30 }],
    });
    const raidUnpowered = launchLiveCoalitionRaid(fedUnpowered, {
      target: raidTarget,
      participants: [{ memberId: 'home', committedPower: 30 }],
    });
    check(
      raidBase.ok && raidGrav.ok && raidUnpowered.ok && Boolean(raidBase.data && raidGrav.data),
      'Federation coalition raid launch must succeed'
    );
    check(
      raidGrav.data!.returnDay === raidBase.data!.returnDay - 1,
      `Powered grav_pad must recover coalition raid 1 day earlier (base=${raidBase.data!.returnDay}, grav=${raidGrav.data!.returnDay})`
    );
    check(
      raidUnpowered.data!.returnDay === raidBase.data!.returnDay,
      `Unpowered phase_gate must NOT accelerate coalition raid return (${raidUnpowered.data!.returnDay} vs ${raidBase.data!.returnDay})`
    );

    // Step to the accelerated convoy arrival day and prove phase_gate convoy delivers 1 day before baseline!
    const fastArrivalDay = convoyPhase.data!.arrivalDay;
    fedBase.day = fastArrivalDay;
    fedBase.gameTime += (fastArrivalDay - 12) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(fedBase, 1 / 30);
    fedPhase.day = fastArrivalDay;
    fedPhase.gameTime += (fastArrivalDay - 12) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(fedPhase, 1 / 30);
    check(
      getLiveFederationState(fedPhase).receipts.length >= 1 &&
        getLiveFederationState(fedBase).receipts.length === 0,
      `On Day ${fastArrivalDay}, powered phase_gate convoy must already be delivered while baseline is still in transit`
    );

    // 5c. Maritime Galleon 1-day faster arrival cooldown recovery
    const marBase = makeWave49Colony(490055, 10, 10, logCrew);
    const marPhase = makeWave49Colony(490055, 10, 10, logCrew);
    placeBuilt(marPhase, fcx - 12, fcy + 2, 'phase_gate');
    markGridDirty(marPhase);

    stepMaritimeTradePoliticsDaily(marBase);
    stepMaritimeTradePoliticsDaily(marPhase);

    let departureDayBase = -1;
    let etaBaseAfterDepart = -1;
    let etaPhaseAfterDepart = -1;
    for (let d = 11; d <= 20; d++) {
      marBase.day = d;
      marBase.gameTime += SECONDS_PER_DAY;
      const rB = stepMaritimeTradePoliticsDaily(marBase);
      marPhase.day = d;
      marPhase.gameTime += SECONDS_PER_DAY;
      stepMaritimeTradePoliticsDaily(marPhase);
      if (rB?.galleonDeparted) {
        departureDayBase = d;
        etaBaseAfterDepart = getLiveMaritimePoliticsSnapshot(marBase).nextGalleonArrivalDay;
        etaPhaseAfterDepart = getLiveMaritimePoliticsSnapshot(marPhase).nextGalleonArrivalDay;
        break;
      }
    }
    check(
      departureDayBase > 0,
      `Maritime galleon must depart cleanly within Days 11-20 (departDay=${departureDayBase})`
    );
    check(
      etaPhaseAfterDepart === etaBaseAfterDepart - 1,
      `Powered phase_gate must shorten Maritime galleon arrival cooldown by 1 day (baseETA=${etaBaseAfterDepart}, phaseETA=${etaPhaseAfterDepart})`
    );
    // Advance to etaPhaseAfterDepart -> phase_gate galleon docks 1 full day before baseline!
    marBase.day = etaPhaseAfterDepart;
    marBase.gameTime += (etaPhaseAfterDepart - departureDayBase) * SECONDS_PER_DAY;
    stepMaritimeTradePoliticsDaily(marBase);
    marPhase.day = etaPhaseAfterDepart;
    marPhase.gameTime += (etaPhaseAfterDepart - departureDayBase) * SECONDS_PER_DAY;
    stepMaritimeTradePoliticsDaily(marPhase);
    check(
      Boolean(getLiveMaritimePoliticsSnapshot(marPhase).activeGalleon) &&
        !getLiveMaritimePoliticsSnapshot(marBase).activeGalleon,
      `On Day ${etaPhaseAfterDepart}, powered phase_gate harbor must already dock the next merchant galleon 1 day ahead of baseline`
    );

    for (const c of [fedBase, fedPhase, fedGrav, fedUnpowered, marBase, marPhase]) {
      stopAutopilot(c);
    }

    // ========================================================================
    // 6. Strict Day 1-9 Legacy Isolation (0 unintended mutations)
    // ========================================================================
    for (const earlyDay of [1, 3, 5, 9]) {
      const early = makeWave49Colony(490060 + earlyDay, earlyDay, 10);
      const ecx = Math.floor(early.width / 2);
      const ecy = Math.floor(early.height / 2);
      buildBoxRoom(early, ecx + 8, ecy + 4, 5, 5, 'stone_wall', 'wood_floor');
      placeBuilt(early, ecx + 10, ecy + 6, 'school_desk');
      placeBuilt(early, ecx + 3, ecy - 3, 'xeno_lab');
      placeBuilt(early, ecx - 9, ecy + 2, 'dream_dome');
      placeBuilt(early, ecx - 12, ecy + 2, 'grav_pad');
      placeBuilt(early, ecx - 13, ecy + 2, 'phase_gate');
      markGridDirty(early);

      const moodBefore = early.pawns[1].mood;
      const joyBefore = early.pawns[1].joy;
      stepLiveRuntimeBridge(early, 1 / 30);

      const earlyAlien = getLiveAlienAscensionSnapshot(early);
      const earlyDynasty = getLiveDynastyInnovSnapshot(early);
      const earlyMaritime = getLiveMaritimePoliticsSnapshot(early);
      const earlyStory = getLiveDynamicStorytellerSnapshot(early);

      check(
        !earlyAlien.initialized && !earlyDynasty.initialized && !earlyMaritime.initialized,
        `Day ${earlyDay} must leave Alien, Dynasty & Maritime bridges uninitialized`
      );
      check(
        early.pawns[1].mood === moodBefore && early.pawns[1].joy === joyBefore,
        `Day ${earlyDay} must apply 0 Dream-Dome mood/joy boost before Day 10`
      );
      if (earlyDay <= 3) {
        check(
          !earlyStory.initialized,
          `Day ${earlyDay} (<= 3) must leave Dynamic Storyteller completely untouched`
        );
      }
      stopAutopilot(early);
    }

    // ========================================================================
    // 7. 30Hz === 60Hz Exact Deterministic Parity
    // ========================================================================
    const parityCrew = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const sim = makeWave49Colony(490777, 14, 10, parityCrew);
      const pcx = Math.floor(sim.width / 2);
      const pcy = Math.floor(sim.height / 2);
      buildBoxRoom(sim, pcx + 8, pcy + 4, 5, 5, 'stone_wall', 'wood_floor');
      placeBuilt(sim, pcx + 10, pcy + 6, 'school_desk');
      placeBuilt(sim, pcx + 3, pcy - 3, 'xeno_lab');
      placeBuilt(sim, pcx - 9, pcy + 2, 'dream_dome');
      placeBuilt(sim, pcx - 12, pcy + 2, 'grav_pad');
      placeBuilt(sim, pcx - 13, pcy + 2, 'phase_gate');
      placeBuilt(sim, pcx - 10, pcy + 2, 'zero_point_gen');
      markGridDirty(sim);

      triggerLiveRaidAlienSalvageDiscovery(sim, {
        raidSucceeded: true,
        sourceFactionName: 'Void Marauders',
        forceVaultBreach: true,
      });
      seedSalvagePool(sim, {
        xeno_core: 3,
        phase_alloy: 3,
        bio_circuit: 3,
        zero_point_cell: 3,
      });
      startLiveXenoDecoding(sim, 'xeno_android_chassis');

      const dt = 1 / hz;
      const ticks = 15 * hz;
      for (let i = 0; i < ticks; i++) {
        stepSimulation(sim, dt);
      }
      // Step 1 full integer day rollover identically
      sim.day += 1;
      sim.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(sim, dt);

      const synWire = JSON.stringify(getColonyPhysicalFacilitySynergies(sim));
      const aug = sim as unknown as {
        livingExpansion?: {
          alienAscension?: CompactLiveAlienAscensionSave;
          dynastyInnov?: CompactLiveDynastyInnovSave;
          storyteller?: CompactLiveDynamicStorytellerSave;
        };
      };
      const result = {
        synWire,
        alienWire: JSON.stringify(aug.livingExpansion?.alienAscension),
        dynastyWire: JSON.stringify(aug.livingExpansion?.dynastyInnov),
        storyWire: JSON.stringify(aug.livingExpansion?.storyteller),
      };
      stopAutopilot(sim);
      return result;
    };

    const p30 = runParity(30);
    const p60 = runParity(60);
    check(
      p30.synWire === p60.synWire,
      '30Hz === 60Hz deterministic parity: getColonyPhysicalFacilitySynergies must match bit-for-bit'
    );
    check(
      p30.alienWire === p60.alienWire,
      '30Hz === 60Hz deterministic parity: alienAscension with powered xeno_lab must match bit-for-bit'
    );
    check(
      p30.dynastyWire === p60.dynastyWire,
      '30Hz === 60Hz deterministic parity: dynastyInnov with enclosed school_desk must match bit-for-bit'
    );
    check(
      p30.storyWire === p60.storyWire,
      '30Hz === 60Hz deterministic parity: storyteller with powered dream_dome must match bit-for-bit'
    );

    // ========================================================================
    // 8. Day-61 Save < 105 KB & Lossless Save/Load Round-Trip
    // ========================================================================
    const day61 = makeWave49Colony(490061, 61, 10);
    const d61cx = Math.floor(day61.width / 2);
    const d61cy = Math.floor(day61.height / 2);
    buildBoxRoom(day61, d61cx + 8, d61cy + 4, 5, 5, 'bio_alloy_wall', 'wood_floor');
    placeBuilt(day61, d61cx + 10, d61cy + 6, 'school_desk');
    placeBuilt(day61, d61cx + 3, d61cy - 3, 'xeno_lab');
    placeBuilt(day61, d61cx + 4, d61cy - 3, 'xeno_forge');
    placeBuilt(day61, d61cx + 5, d61cy - 3, 'android_cradle');
    placeBuilt(day61, d61cx + 5, d61cy - 4, 'synth_kitchen');
    placeBuilt(day61, d61cx - 10, d61cy + 2, 'zero_point_gen');
    placeBuilt(day61, d61cx - 9, d61cy + 2, 'dream_dome');
    placeBuilt(day61, d61cx - 12, d61cy + 2, 'grav_pad');
    placeBuilt(day61, d61cx - 13, d61cy + 2, 'phase_gate');
    markGridDirty(day61);

    stepLiveRuntimeBridge(day61, 1 / 30);
    triggerLiveRaidAlienSalvageDiscovery(day61, {
      raidSucceeded: true,
      sourceFactionName: 'Orion Remnant',
      rivalTechTier: 'ancient',
      forceVaultBreach: true,
    });
    seedSalvagePool(day61, {
      xeno_core: 3,
      phase_alloy: 3,
      bio_circuit: 3,
      zero_point_cell: 3,
    });
    startLiveXenoDecoding(day61, 'phase_lance_rifle');
    day61.day = 62;
    day61.gameTime += SECONDS_PER_DAY;
    stepLiveRuntimeBridge(day61, 1 / 30);

    const synBeforeSave = getColonyPhysicalFacilitySynergies(day61);
    const saveRes = saveGame(day61);
    check(saveRes.ok, `Day-61 saveGame must succeed (${saveRes.error ?? ''})`);
    createdSlotIds.push(day61.colonyId);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      saveKb > 1 && saveKb < 105,
      `Full Day-61 save with all 10 physical Wave 48 facilities must stay strictly < 105 KB (got ${saveKb.toFixed(2)} KB)`
    );

    const loaded = loadSaveSlot(day61.colonyId);
    check(loaded !== null, 'Day-61 save must reload cleanly');
    const synAfterReload = getColonyPhysicalFacilitySynergies(loaded!);
    check(
      JSON.stringify(synAfterReload) === JSON.stringify(synBeforeSave),
      `getColonyPhysicalFacilitySynergies must match byte-for-byte after save/load round-trip (before=${JSON.stringify(synBeforeSave)}, after=${JSON.stringify(synAfterReload)})`
    );
    check(
      synAfterReload.schoolhouseBonusPct === 40 &&
        synAfterReload.xenoLabSpeedMultiplier === 1.35 &&
        synAfterReload.dreamDomeMoodBonus === 4 &&
        synAfterReload.gravPadExpeditionSpeedMultiplier === 1.35 &&
        synAfterReload.phaseGateLogisticsBonusPct === 35 &&
        synAfterReload.zeroPointActiveW === 5000 &&
        synAfterReload.bioAlloyWallCount > 0,
      'Reloaded Day-61 colony must preserve all 7 physical facility synergy readings intact'
    );
    check(
      getLiveAlienAscensionSnapshot(loaded!).initialized &&
        getLiveDynastyInnovSnapshot(loaded!).initialized &&
        getLiveMaritimePoliticsSnapshot(loaded!).initialized &&
        getLiveDynamicStorytellerSnapshot(loaded!).initialized,
      'Reloaded Day-61 save must preserve Alien Ascension, Dynasty, Maritime & Dynamic Storyteller bridges cleanly'
    );
    stopAutopilot(day61);

    // ========================================================================
    // 9. Static Hygiene & Rollup Circular TDZ Audits (path.resolve, 0 Math.random)
    // ========================================================================
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const bridgeCodeOnly = bridgeSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    const w49Start = bridgeSrc.indexOf(
      'Wave 49 Track 2 — Live Physical Schoolhouse, Xeno-Lab, Dream-Dome'
    );
    const w49End = bridgeSrc.indexOf('// Public Entry Points', w49Start);
    const w49Slice = w49Start >= 0 && w49End > w49Start ? bridgeSrc.slice(w49Start, w49End) : '';

    check(
      w49Slice.length > 500 && !w49Slice.includes('Math.random('),
      'Wave 49 physical facility synergy section must contain 0 Math.random() calls'
    );
    check(
      !bridgeCodeOnly.includes('Math.random('),
      'src/game/liveRuntimeBridge.ts executable code must contain 0 Math.random() calls'
    );
    check(
      w49Slice.includes('export const WAVE49_FACILITY_SYNERGY_START_DAY = 10;') &&
        w49Slice.includes('export const WAVE49_SCHOOLHOUSE_DAILY_BONUS = 8;') &&
        w49Slice.includes('export const WAVE49_XENO_LAB_SPEED_MULTIPLIER = 1.35;') &&
        w49Slice.includes('export const WAVE49_DREAM_DOME_MOOD_BONUS = 4;') &&
        w49Slice.includes('export const WAVE49_GRAV_PAD_SPEED_MULTIPLIER = 1.35;') &&
        w49Slice.includes('export const WAVE49_PHASE_GATE_LOGISTICS_BONUS_PCT = 35;'),
      'Wave 49 top-level constants must use literal numbers (Rollup circular TDZ guard)'
    );

    const testSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'tests/wave49LiveAlienSchool.test.ts'),
      'utf8'
    );
    const testCodeOnly = testSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    const forbiddenUrlHelper = 'fileURLTo' + 'Path(';
    check(
      !testCodeOnly.includes(forbiddenUrlHelper),
      'tests/wave49LiveAlienSchool.test.ts must NEVER use fileURLToPath with import.meta.url'
    );

    const storageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/storage.ts'),
      'utf8'
    );
    check(
      storageSrc.includes('pRec.psych') &&
        storageSrc.includes('sl.secretHooks') &&
        storageSrc.includes('sd.history') &&
        storageSrc.includes('100 * 1024'),
      'src/game/storage.ts Save Diet Hardening must include pawn.psych, secretHooks, storyletDirector18.history, and 100 KB aggressivePrune guard'
    );

    const summary = `Wave 49 Live Physical Schoolhouse, Xeno-Lab, Dream-Dome, Grav-Pad & Phase-Gate Synergy Bridge + Save Diet Hardening verified (${assertions} assertions: pure read-only synergies, enclosed school_desk +8 schooling & named Playroom Chronicle/AI Mind, powered xeno_lab +35% decoding & AI Mind note, powered dream_dome +4 mood/+6 joy/-2 tension, grav_pad/phase_gate 1-day faster Federation/Maritime logistics, Day 1-9 isolation, 30Hz===60Hz parity, Day-61 save=${saveKb.toFixed(1)}KB < 105KB, 0 Math.random()).`;

    return {
      passed: true,
      assertions,
      summary,
    };
  } finally {
    for (const id of createdSlotIds) {
      try {
        deleteSaveSlot(id);
      } catch {
        // ignore cleanup error
      }
    }
    restoreLs();
  }
}

if (process.argv[1]?.includes('wave49LiveAlienSchool.test')) {
  const res = runWave49LiveAlienSchoolTests();
  console.log(`PASS wave49LiveAlienSchool (${res.assertions} assertions) — ${res.summary}`);
}
