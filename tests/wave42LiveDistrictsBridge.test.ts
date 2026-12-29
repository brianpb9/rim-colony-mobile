import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_CITY_QUARTERS_START_DAY,
  getLiveAiMindStream,
  getLiveCityQuartersSnapshot,
  stepLiveRuntimeBridge,
  type CompactLiveCityQuartersSave,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Structure, StructureType } from '../src/game/types';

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
  wall: 'wood_wall' | 'stone_wall',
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
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function listActiveBlueprints(
  s: GameState
): Array<{ x: number; y: number; structure: StructureType; projectId?: string }> {
  const bps: Array<{ x: number; y: number; structure: StructureType; projectId?: string }> = [];
  for (const row of s.tiles) {
    for (const t of row) {
      if (t.blueprint) {
        bps.push({
          x: t.x,
          y: t.y,
          structure: t.blueprint.structure,
          projectId: t.blueprint.projectId,
        });
      }
    }
  }
  return bps;
}

function makeWave42Colony(
  seed = 420101,
  day = 14,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>
): GameState {
  const s = runWithClock({ rng: seed, sequence: 42000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave42City-${seed}`,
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
  clearArea(s, cx - 20, cy - 20, cx + 20, cy + 20);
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
      id: `w42-pawn-${idx}`,
      name: `Citizen ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 9, intellectual: 8 },
      roles: { ...base.roles, builder: true, hauler: true },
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
    p.mood = 82;
    p.targetMood = 82;
    p.mentalBreakUntil = 0;
    p.weapon = 'charge_rifle';
    p.hasArmor = true;
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.roles.builder = true;
    p.roles.hauler = true;
    p.priorities = { ...(p.priorities ?? {}), builder: 1 };
    p.skills.construction = Math.max(8, p.skills.construction);
  }

  // Starter dorm + workshop + social hall + power grid
  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');
  placeBuilt(s, cx - 4, cy - 3, 'bed');

  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  placeBuilt(s, cx + 3, cy - 4, 'forge');
  placeBuilt(s, cx + 4, cy - 4, 'mill');
  placeBuilt(s, cx + 5, cy - 4, 'herb_bench');
  placeBuilt(s, cx + 2, cy - 3, 'sewing_table');

  buildBoxRoom(s, cx - 7, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy + 5, 'tavern_bar');
  placeBuilt(s, cx - 5, cy + 5, 'hearth_cafe');
  placeBuilt(s, cx - 4, cy + 5, 'game_hall');
  placeBuilt(s, cx - 3, cy + 5, 'table');

  for (let x = cx - 6; x <= cx + 5; x++) {
    s.tiles[cy][x].terrain = 'stone_floor';
  }
  placeBuilt(s, cx - 1, cy + 1, 'campfire');

  // Ample power generation
  placeBuilt(s, cx - 10, cy - 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy, 'solar_panel');
  placeBuilt(s, cx - 10, cy + 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy + 2, 'geothermal_generator');
  placeBuilt(s, cx - 11, cy - 1, 'battery');
  placeBuilt(s, cx - 11, cy, 'battery');
  placeBuilt(s, cx - 11, cy + 1, 'battery');
  s.batteryCharge = 260;

  s.research.unlocked = {
    ...s.research.unlocked,
    stonecutting: true,
    electricity: true,
    metallurgy: true,
    medicine_craft: true,
    armory: true,
    precision_turrets: true,
    milling: true,
    herbalism: true,
    weaving: true,
  };

  s.resources.wood = 900;
  s.resources.stone = 900;
  s.resources.steel = 700;
  s.resources.component = 35;
  s.resources.meal = 80;
  s.resources.raw_food = 80;
  s.resources.medicine = 30;
  s.resources.silver = 600;
  s.resources.chemfuel = 120;

  startHandsFree(s);
  setPolicy(s, { mode: 'delegate', radius: 24, reserve: 30, woodTarget: 120 });
  activateAutopilot(s);
  if (s.autonomy) s.autonomy.nextCheck = 1e9;
  markGridDirty(s);
  return s;
}

export function runWave42LiveDistrictsBridgeTests(): {
  assertions: number;
  detail: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 42 Live Districts Bridge FAIL: ${msg}`);
    }
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // 1. Strict Day 1-13 untouched & pure read-only getLiveCityQuartersSnapshot
    // ------------------------------------------------------------------------
    check(
      LIVE_CITY_QUARTERS_START_DAY === 14,
      `LIVE_CITY_QUARTERS_START_DAY must be 14 (got ${LIVE_CITY_QUARTERS_START_DAY})`
    );

    for (const earlyDay of [1, 7, 13]) {
      const early = makeWave42Colony(420000 + earlyDay, earlyDay, 10);
      const keysBefore = Object.keys(early).sort().join(',');

      const snapBefore = getLiveCityQuartersSnapshot(early);
      check(
        !snapBefore.initialized &&
          !snapBefore.unlocked &&
          snapBefore.unlockDay === 14 &&
          snapBefore.saveBytes === 0 &&
          snapBefore.quarters.length === 4,
        `Day ${earlyDay} pure getter must report initialized=false, unlocked=false, 4 quarters`
      );
      check(
        Object.keys(early).sort().join(',') === keysBefore &&
          !(early as unknown as { livingExpansion?: { cityQuarters?: unknown } }).livingExpansion
            ?.cityQuarters &&
          !(early as unknown as { wave42CityQuarters?: unknown }).wave42CityQuarters,
        `Day ${earlyDay} getLiveCityQuartersSnapshot must not mutate GameState`
      );

      stepLiveRuntimeBridge(early, 1 / 30);
      early.gameTime += 25;
      stepLiveRuntimeBridge(early, 1 / 30);
      const snapAfterEarly = getLiveCityQuartersSnapshot(early);
      const districtBpsEarly = listActiveBlueprints(early).filter((bp) =>
        bp.projectId?.startsWith('civ-district-')
      );
      check(
        !(early as unknown as { livingExpansion?: { cityQuarters?: unknown } }).livingExpansion
          ?.cityQuarters &&
          !(early as unknown as { wave42CityQuarters?: unknown }).wave42CityQuarters &&
          !snapAfterEarly.initialized &&
          snapAfterEarly.totalPlansExecuted === 0 &&
          snapAfterEarly.saveBytes === 0 &&
          districtBpsEarly.length === 0,
        `Day ${earlyDay} stepLiveRuntimeBridge must leave cityQuarters 100% untouched with 0 district blueprints`
      );
      stopAutopilot(early);
    }

    // ------------------------------------------------------------------------
    // 2. Day 14+ lazy-init, 4 named quarters & real-cost planning (zero freebies)
    // ------------------------------------------------------------------------
    const day14 = makeWave42Colony(420014, 14, 10);
    const totalMatBefore =
      day14.resources.wood +
      day14.resources.stone +
      day14.resources.steel +
      (day14.resources.component ?? 0) +
      (day14.resources.silver ?? 0);

    stepLiveRuntimeBridge(day14, 1 / 30);

    const leQuarters = (
      day14 as unknown as { livingExpansion?: { cityQuarters?: CompactLiveCityQuartersSave } }
    ).livingExpansion?.cityQuarters;
    check(
      Boolean(leQuarters && leQuarters.v === 1 && leQuarters.d === 14 && leQuarters.q.length === 4),
      'Day 14+ stepLiveRuntimeBridge must lazily initialize livingExpansion.cityQuarters with 4 quarters'
    );

    const snap14 = getLiveCityQuartersSnapshot(day14);
    const qNames = snap14.quarters.map((q) => q.name);
    check(
      snap14.initialized &&
        snap14.unlocked &&
        qNames[0] === 'Residential Estate Quarter' &&
        qNames[1] === 'Industrial Forge Quarter' &&
        qNames[2] === 'Biotech & Research Quarter' &&
        qNames[3] === 'Fortified Bastion Perimeter',
      `Snapshot must expose all 4 exact named quarters (got ${JSON.stringify(qNames)})`
    );

    const totalMatAfter =
      day14.resources.wood +
      day14.resources.stone +
      day14.resources.steel +
      (day14.resources.component ?? 0) +
      (day14.resources.silver ?? 0);
    const bps14 = listActiveBlueprints(day14);
    check(
      snap14.totalPlansExecuted >= 1 &&
        bps14.length >= 1 &&
        totalMatAfter < totalMatBefore &&
        Boolean(snap14.lastPlannedSummary),
      `Day 14+ live bridge must run real-cost district planning (plans=${snap14.totalPlansExecuted}, bps=${bps14.length}, matDelta=${totalMatBefore - totalMatAfter})`
    );

    const payloadBytes14 = new TextEncoder().encode(JSON.stringify(leQuarters)).length;
    check(
      payloadBytes14 > 0 && payloadBytes14 < 1536 && snap14.saveBytes === payloadBytes14,
      `livingExpansion.cityQuarters payload must stay strictly < 1.5 KB (got ${payloadBytes14}B)`
    );

    // Zero freebies on broke Day 14 colony
    const broke14 = makeWave42Colony(420015, 14, 10);
    broke14.resources.wood = 40;
    broke14.resources.stone = 20;
    broke14.resources.steel = 30;
    broke14.resources.component = 1;
    broke14.resources.silver = 25;
    stepLiveRuntimeBridge(broke14, 1 / 30);
    const snapBroke = getLiveCityQuartersSnapshot(broke14);
    check(
      snapBroke.initialized &&
        snapBroke.totalPlansExecuted === 0 &&
        listActiveBlueprints(broke14).length === 0 &&
        broke14.resources.wood === 40 &&
        broke14.resources.stone === 20 &&
        broke14.resources.steel === 30,
      'Zero freebies: broke Day 14 colony must initialize snapshot without placing blueprints or deducting resources'
    );
    stopAutopilot(broke14);

    // ------------------------------------------------------------------------
    // 3. Quarter milestone tier transition -> plain-English Chronicle & AI Mind
    // ------------------------------------------------------------------------
    const biotechBefore = snap14.quarters.find((q) => q.id === 'biotech_research')!;
    const bastionBefore = snap14.quarters.find((q) => q.id === 'fortified_bastion')!;
    const milestonesBefore = snap14.totalMilestonesReached;
    const cx = Math.floor(day14.width / 2);
    const cy = Math.floor(day14.height / 2);

    // Add Biotech & Bastion structures to push quarters across tier milestone(s)
    placeBuilt(day14, cx + 5, cy - 3, 'multi_analyzer');
    placeBuilt(day14, cx + 3, cy - 3, 'med_bed');
    placeBuilt(day14, cx + 4, cy - 3, 'drug_lab');
    placeBuilt(day14, cx + 5, cy - 2, 'med_bed');
    placeBuilt(day14, cx - 12, cy, 'turret');
    placeBuilt(day14, cx - 12, cy + 1, 'mortar');
    placeBuilt(day14, cx - 12, cy - 1, 'sandbag');
    placeBuilt(day14, cx - 12, cy + 2, 'turret');
    placeBuilt(day14, cx - 12, cy - 2, 'sandbag');
    markGridDirty(day14);

    // Advance by 1s bucket and step bridge
    day14.gameTime += 1;
    stepLiveRuntimeBridge(day14, 1 / 30);

    const snapAfterMilestone = getLiveCityQuartersSnapshot(day14);
    const biotechAfter = snapAfterMilestone.quarters.find((q) => q.id === 'biotech_research')!;
    const bastionAfter = snapAfterMilestone.quarters.find((q) => q.id === 'fortified_bastion')!;
    check(
      (biotechAfter.tierRank > biotechBefore.tierRank ||
        bastionAfter.tierRank > bastionBefore.tierRank) &&
        snapAfterMilestone.totalMilestonesReached > milestonesBefore,
      `Advancing quarter tier must increment totalMilestonesReached (biotech ${biotechBefore.tierRank}->${biotechAfter.tierRank}, bastion ${bastionBefore.tierRank}->${bastionAfter.tierRank}, milestones=${snapAfterMilestone.totalMilestonesReached})`
    );

    const mindAfter = getLiveAiMindStream(day14);
    const architectThoughts = mindAfter.thoughts.filter(
      (t) => t.actorId === 'city_district_architect'
    );
    const milestoneNews = (day14.campNews?.entries ?? []).filter(
      (e) => e.title.includes('Reached Tier') || e.title.includes('District Expansion')
    );
    check(
      architectThoughts.length >= 1 &&
        milestoneNews.length >= 1 &&
        milestoneNews.every((e) => !e.title.includes('_') && !e.text.includes('_')),
      'Quarter milestones & plans must log plain-English Colony Chronicle & AI Mind Thought Stream entries'
    );
    stopAutopilot(day14);

    // ------------------------------------------------------------------------
    // 4. Full Day-61 save < 116 KB & lossless reload
    // ------------------------------------------------------------------------
    const day61 = makeWave42Colony(420061, 61, 10);
    stepLiveRuntimeBridge(day61, 1 / 30);
    const d61Cx = Math.floor(day61.width / 2);
    const d61Cy = Math.floor(day61.height / 2);
    placeBuilt(day61, d61Cx + 5, d61Cy - 3, 'multi_analyzer');
    placeBuilt(day61, d61Cx + 3, d61Cy - 3, 'med_bed');
    placeBuilt(day61, d61Cx + 4, d61Cy - 3, 'drug_lab');
    markGridDirty(day61);
    day61.gameTime += 1;
    stepLiveRuntimeBridge(day61, 1 / 30);

    const d61SnapBefore = getLiveCityQuartersSnapshot(day61);
    check(
      d61SnapBefore.initialized && d61SnapBefore.saveBytes > 0 && d61SnapBefore.saveBytes < 1536,
      `Day-61 cityQuarters compact payload must stay strictly < 1.5 KB (got ${d61SnapBefore.saveBytes}B)`
    );

    const saveRes = saveGame(day61);
    check(saveRes.ok, `Day-61 saveGame must succeed (${saveRes.error ?? ''})`);
    createdSlotIds.push(day61.colonyId);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      saveKb > 1 && saveKb < 116,
      `Full Day-61 Autopilot save with Live City Quarters must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const loaded = loadSaveSlot(day61.colonyId);
    check(loaded !== null, 'Day-61 save with Live City Quarters must load cleanly');
    const reloadedSnap = getLiveCityQuartersSnapshot(loaded!);
    check(
      reloadedSnap.initialized &&
        reloadedSnap.lastEvaluatedDay === d61SnapBefore.lastEvaluatedDay &&
        reloadedSnap.lastEvaluatedBucket === d61SnapBefore.lastEvaluatedBucket &&
        reloadedSnap.totalPlansExecuted === d61SnapBefore.totalPlansExecuted &&
        reloadedSnap.totalMilestonesReached === d61SnapBefore.totalMilestonesReached &&
        reloadedSnap.lastPlannedSummary === d61SnapBefore.lastPlannedSummary &&
        reloadedSnap.quarters.every(
          (q, idx) =>
            q.score === d61SnapBefore.quarters[idx].score &&
            q.highestTierRank === d61SnapBefore.quarters[idx].highestTierRank
        ),
      'Save/load round-trip must losslessly preserve Live City Quarters state & milestones'
    );
    stopAutopilot(day61);

    // ------------------------------------------------------------------------
    // 5. 30Hz === 60Hz deterministic parity
    // ------------------------------------------------------------------------
    const crewTemplate = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const col = makeWave42Colony(420777, 14, 10, crewTemplate);
      const dt = 1 / hz;
      const totalTicks = 20 * hz; // 20 full seconds across Day 14
      for (let i = 0; i < totalTicks; i++) {
        stepSimulation(col, dt);
      }
      const snap = getLiveCityQuartersSnapshot(col);
      const raw = (
        col as unknown as { livingExpansion?: { cityQuarters?: CompactLiveCityQuartersSave } }
      ).livingExpansion?.cityQuarters;
      stopAutopilot(col);
      return {
        snap,
        wire: JSON.stringify(raw),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.snap.initialized &&
        r30.wire === r60.wire &&
        JSON.stringify(r30.snap) === JSON.stringify(r60.snap),
      `30Hz === 60Hz Live City Quarters parity must match bit-for-bit (wireEq=${r30.wire === r60.wire}, lb30=${r30.snap.lastEvaluatedBucket}, lb60=${r60.snap.lastEvaluatedBucket})`
    );

    // ------------------------------------------------------------------------
    // 6. Static 0 Math.random() audit on Wave 42 bridge & Wave 40 planner
    // ------------------------------------------------------------------------
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const w42Idx = bridgeSrc.indexOf('Wave 42 Track 2 — Live Multi-District City Planner Bridge');
    const pubIdx = bridgeSrc.indexOf('// Public Entry Points', w42Idx);
    const w42Slice = w42Idx >= 0 && pubIdx > w42Idx ? bridgeSrc.slice(w42Idx, pubIdx) : '';
    const neighborhoodSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/ai/neighborhood.ts'),
      'utf8'
    );
    const w40Idx = neighborhoodSrc.indexOf('WAVE 40 TRACK 3');
    const w40Slice = w40Idx >= 0 ? neighborhoodSrc.slice(w40Idx) : '';

    check(
      w42Slice.length > 500 &&
        !w42Slice.includes('Math.random(') &&
        w40Slice.length > 500 &&
        !w40Slice.includes('Math.random('),
      'Wave 42 live districts bridge & Wave 40 multi-district planner must contain 0 Math.random() calls'
    );

    return {
      assertions,
      detail: `Wave 42 live Multi-District City Planner bridge verified (Day 1-13 untouched, Day 14+ lazy-init & real-cost planning, tier milestone Chronicle+AI Mind logging, payload=${d61SnapBefore.saveBytes}B < 1.5KB, Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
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

if (process.argv[1]?.includes('wave42LiveDistrictsBridge.test')) {
  const res = runWave42LiveDistrictsBridgeTests();
  console.log(`PASS wave42LiveDistrictsBridge (${res.assertions} assertions) — ${res.detail}`);
}
