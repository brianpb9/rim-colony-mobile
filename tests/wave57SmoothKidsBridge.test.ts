import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_CHILD_ADULT_GRADUATION_DAYS,
  LIVE_DYNASTY_START_DAY,
  compactLivingExpansionMetadata,
  getLiveDynastyInnovSnapshot,
  stepLiveRuntimeBridge,
  type CompactDynastyChildEntry,
  type CompactLiveDynastyInnovSave,
  type DynastyChildActivity,
  type LivingExpansionStorage,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { isTileWalkable } from '../src/game/pathfinding';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Structure, StructureType } from '../src/game/types';

export interface Wave57SmoothKidsBridgeReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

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

function gameTimeForDayHour(day: number, hour: number): number {
  // Matches engine.ts: totalHours = 7.5 + (gameTime / SECONDS_PER_DAY) * 24; day = floor(totalHours/24) + 1
  const totalHours = (day - 1) * 24 + hour;
  return Math.max(0, ((totalHours - 7.5) / 24) * SECONDS_PER_DAY);
}

interface SmoothKidsColonyAnchors {
  cx: number;
  cy: number;
  schoolhouse: { x: number; y: number };
  courtyard: { x: number; y: number };
  home: { x: number; y: number };
  workshop: { x: number; y: number };
}

function makeWave57Colony(
  seed = 570101,
  day = 12,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>,
  opts?: { withSchoolhouse?: boolean; withAutopilot?: boolean }
): { state: GameState; anchors: SmoothKidsColonyAnchors } {
  const s = runWithClock({ rng: seed, sequence: 57000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave57SmoothKids-${seed}`,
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
  s.gameTime = gameTimeForDayHour(day, hour);
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 1e9 };

  while (s.pawns.length < 5) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w57-pawn-${idx}`,
      name: `Settler ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 9, intellectual: 10 },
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
    p.food = 92;
    p.rest = 92;
    p.joy = 84;
    p.mood = 86;
    p.targetMood = 86;
    p.mentalBreakUntil = 0;
    p.x = cx - 2 + i;
    p.y = cy;
    p.job = { type: 'idle', label: 'Ready' };
    p.skills.intellectual = Math.max(8, p.skills.intellectual);
    p.skills.construction = Math.max(8, p.skills.construction);
  }

  // Spread the 4 anchors widely (11-18 tiles apart) so any old snap-jump would be > 10 tiles,
  // while smooth walking at 0.60 tiles/sec (21.6 tiles/36s) reaches every anchor cleanly in 1 window.
  const home = { x: cx - 7, y: cy - 6 };
  const workshop = { x: cx + 7, y: cy - 6 };
  const courtyard = { x: cx - 7, y: cy + 5 };
  const schoolhouse = { x: cx + 7, y: cy + 5 };

  // Home dorm (NW)
  buildBoxRoom(s, home.x - 1, home.y - 1, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, home.x, home.y, 'bed');
  placeBuilt(s, home.x + 1, home.y, 'bed');
  placeBuilt(s, home.x + 2, home.y, 'bed');
  placeBuilt(s, home.x, home.y + 1, 'bed');
  placeBuilt(s, home.x + 2, home.y + 1, 'bed');

  // Workshop (NE)
  buildBoxRoom(s, workshop.x - 1, workshop.y - 1, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, workshop.x, workshop.y, 'research_bench');
  placeBuilt(s, workshop.x + 1, workshop.y, 'forge');

  // Courtyard Hearth Cafe (SW)
  buildBoxRoom(s, courtyard.x - 1, courtyard.y - 1, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, courtyard.x, courtyard.y, 'hearth_cafe');
  placeBuilt(s, courtyard.x + 1, courtyard.y, 'table');

  // Enclosed Children's Schoolhouse (SE)
  if (opts?.withSchoolhouse !== false) {
    buildBoxRoom(s, schoolhouse.x - 2, schoolhouse.y - 2, 5, 5, 'stone_wall', 'wood_floor');
    placeBuilt(s, schoolhouse.x, schoolhouse.y, 'school_desk');
  }

  placeBuilt(s, cx - 14, cy, 'solar_panel');
  placeBuilt(s, cx - 14, cy + 1, 'geothermal_generator');
  placeBuilt(s, cx - 15, cy, 'battery');
  s.batteryCharge = 280;

  s.resources.wood = 900;
  s.resources.stone = 800;
  s.resources.steel = 700;
  s.resources.component = 40;
  s.resources.meal = 180;
  s.resources.raw_food = 120;
  s.resources.medicine = 35;
  s.resources.silver = 900;
  s.resources.chemfuel = 120;

  if (opts?.withAutopilot !== false) {
    startHandsFree(s);
    setPolicy(s, { mode: 'delegate', radius: 24, reserve: 30, woodTarget: 120 });
    activateAutopilot(s);
    if (s.autonomy) s.autonomy.nextCheck = 1e9;
  }
  markGridDirty(s);

  return {
    state: s,
    anchors: { cx, cy, schoolhouse, courtyard, home, workshop },
  };
}

function getRawDynasty(s: GameState): CompactLiveDynastyInnovSave | undefined {
  return (s as unknown as { livingExpansion?: { dynastyInnov?: CompactLiveDynastyInnovSave } })
    .livingExpansion?.dynastyInnov;
}

export function runWave57SmoothKidsBridgeTests(): Wave57SmoothKidsBridgeReport {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(msg);
    }
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  let maxStep30Hz = 0;
  let maxStep60Hz = 0;
  let maxCoarseStep = 0;
  let totalWalked30Hz = 0;
  let day63LeBytes = 0;
  let day300LeBytes = 0;
  let day300SaveKb = 0;

  try {
    // =========================================================================
    // 1. Strict Day 1-9 (and Day 1-11) Isolation
    // =========================================================================
    for (const earlyDay of [1, 5, 9, 11]) {
      const { state: early } = makeWave57Colony(570000 + earlyDay, earlyDay, 10);
      for (let q = 0; q < 16; q++) {
        early.gameTime += 0.25;
        stepLiveRuntimeBridge(early, 1 / 30);
      }
      const raw = getRawDynasty(early);
      const snap = getLiveDynastyInnovSnapshot(early);
      check(
        LIVE_DYNASTY_START_DAY === 12 &&
          raw === undefined &&
          !snap.initialized &&
          snap.children.length === 0 &&
          snap.saveBytes === 0,
        `Day ${earlyDay} must leave dynastyInnov 100% untouched (got ${JSON.stringify(raw)})`
      );
      stopAutopilot(early);
    }

    // =========================================================================
    // 2. Full Day 12 -> Day 22 Continuously Stepped Sim at 30Hz & 60Hz:
    //    0 Teleports (> 0.4 tiles/step), Smooth Walking, Graduation & 30Hz===60Hz Parity
    // =========================================================================
    const parityCrew = generateStartingCrew('crashlanded', false);
    const runDay12To22 = (hz: 30 | 60) => {
      const { state: col } = makeWave57Colony(570222, 12, 10, parityCrew, {
        withAutopilot: false,
      });
      const dt = 1 / hz;
      const totalSeconds = 10 * SECONDS_PER_DAY; // Day 12 10:00 -> Day 22 10:00 (1200 game-sec)
      const totalTicks = totalSeconds * hz;
      const prevPos = new Map<string, { x: number; y: number }>();
      let maxStep = 0;
      let teleportsOver04 = 0;
      let totalDistance = 0;
      let fractionalSamples = 0;
      let graduatedObserved = false;
      const activitiesSeen = new Set<DynastyChildActivity>();
      const childIdsSeen = new Set<string>();

      for (let tick = 0; tick < totalTicks; tick++) {
        // Keep pawns healthy & peaceful so full Day 12->22 life cycle runs uninterrupted
        col.pendingEvent = null;
        col.pendingRaidNegotiation = null;
        col.defense = undefined;
        col.nextEventAt = 1e9;
        if ((col.speed as number) === 0) col.speed = 1;
        if (tick % (hz * 10) === 0) {
          for (const p of col.pawns) {
            if (p.faction === 'colony' && !p.dead) {
              p.food = Math.max(p.food, 80);
              p.rest = Math.max(p.rest, 80);
              p.mood = Math.max(p.mood, 82);
              p.hp = p.maxHp;
            }
          }
        }

        stepSimulation(col, dt);

        const rawDyn = getRawDynasty(col);
        if (rawDyn && rawDyn.c.length > 0) {
          for (const ch of rawDyn.c) {
            childIdsSeen.add(ch.id);
            if (typeof ch.ac === 'number') {
              const actMap: readonly DynastyChildActivity[] = [
                'playing_courtyard',
                'shadowing_mentor',
                'light_errands',
                'schooling_desk',
              ];
              activitiesSeen.add(actMap[Math.max(0, Math.min(3, ch.ac))]);
            }
            if (ch.ap) graduatedObserved = true;
            if (typeof ch.x === 'number' && typeof ch.y === 'number') {
              if (!Number.isInteger(ch.x) || !Number.isInteger(ch.y)) {
                fractionalSamples += 1;
              }
              const prev = prevPos.get(ch.id);
              if (prev) {
                const dist = Math.hypot(ch.x - prev.x, ch.y - prev.y);
                if (dist > maxStep) maxStep = dist;
                if (dist > 0.4) teleportsOver04 += 1;
                totalDistance += dist;
              }
              prevPos.set(ch.id, { x: ch.x, y: ch.y });
            }
          }
        }
      }

      const finalSnap = getLiveDynastyInnovSnapshot(col);
      const finalRaw = getRawDynasty(col);
      const finalWire = JSON.stringify(finalRaw);
      const finalSnapWire = JSON.stringify(finalSnap);
      const finalDay = col.day;
      const graduatedPawnIds = finalSnap.children
        .map((c) => c.adultPawnId)
        .filter((id): id is string => Boolean(id));
      const allGradPawnsPresent = graduatedPawnIds.every((id) =>
        col.pawns.some((p) => p.id === id && p.faction === 'colony' && !p.dead)
      );
      stopAutopilot(col);

      return {
        finalDay,
        maxStep,
        teleportsOver04,
        totalDistance,
        fractionalSamples,
        graduatedObserved,
        allGradPawnsPresent,
        activitiesSeen,
        childIdsSeen,
        finalWire,
        finalSnapWire,
        finalSnap,
      };
    };

    const sim30 = runDay12To22(30);
    const sim60 = runDay12To22(60);
    maxStep30Hz = sim30.maxStep;
    maxStep60Hz = sim60.maxStep;
    totalWalked30Hz = sim30.totalDistance;

    check(
      sim30.finalDay >= 22 && sim60.finalDay >= 22,
      `Continuous Day 12->22 sim must reach Day 22 (30Hz=${sim30.finalDay}, 60Hz=${sim60.finalDay})`
    );
    check(
      sim30.childIdsSeen.size >= 2 &&
        sim30.graduatedObserved &&
        sim30.allGradPawnsPresent,
      `Day 12->22 sim must raise >=2 children and graduate a real adult pawn (kids=${sim30.childIdsSeen.size}, grad=${sim30.graduatedObserved}, pawnsOk=${sim30.allGradPawnsPresent})`
    );
    check(
      sim30.teleportsOver04 === 0 &&
        sim30.maxStep <= 0.16 &&
        sim60.teleportsOver04 === 0 &&
        sim60.maxStep <= 0.16,
      `ZERO teleports (>0.4 tiles/step) across full Day 12->22 at 30Hz & 60Hz (30Hz: max=${sim30.maxStep.toFixed(4)}, tp=${sim30.teleportsOver04}; 60Hz: max=${sim60.maxStep.toFixed(4)}, tp=${sim60.teleportsOver04})`
    );
    check(
      sim30.totalDistance >= 20 && sim30.fractionalSamples > 100,
      `Children must genuinely walk continuously with 2-decimal fractional coordinates (totalDist=${sim30.totalDistance.toFixed(2)}, fracSamples=${sim30.fractionalSamples})`
    );
    check(
      sim30.activitiesSeen.size >= 3,
      `Children must cycle through >= 3 distinct activities over Day 12->22 (seen=${Array.from(sim30.activitiesSeen).join(',')})`
    );
    check(
      sim30.finalWire === sim60.finalWire && sim30.finalSnapWire === sim60.finalSnapWire,
      `30Hz === 60Hz bit-exact parity must hold across full Day 12->22 smooth child walking (wireEq=${sim30.finalWire === sim60.finalWire}, snapEq=${sim30.finalSnapWire === sim60.finalSnapWire})`
    );

    // Direct stepLiveRuntimeBridge 30Hz === 60Hz parity (bypassing stepSimulation fixed-step)
    {
      const runDirectBridgeParity = (hz: 30 | 60) => {
        const { state: col } = makeWave57Colony(570333, 12, 10, parityCrew);
        stepLiveRuntimeBridge(col, 1 / hz);
        col.day = 13;
        col.gameTime = gameTimeForDayHour(13, 10);
        stepLiveRuntimeBridge(col, 1 / hz);
        col.day = 16;
        col.gameTime = gameTimeForDayHour(16, 10);
        stepLiveRuntimeBridge(col, 1 / hz);

        const ticks = 45 * hz; // 45 game-seconds spanning a 36s schedule boundary
        for (let i = 0; i < ticks; i++) {
          col.gameTime += 1 / hz;
          stepLiveRuntimeBridge(col, 1 / hz);
        }
        const wire = JSON.stringify(getRawDynasty(col));
        stopAutopilot(col);
        return wire;
      };
      const direct30 = runDirectBridgeParity(30);
      const direct60 = runDirectBridgeParity(60);
      check(
        direct30 === direct60 && direct30.includes('"c":['),
        `Direct stepLiveRuntimeBridge 30Hz === 60Hz parity must match bit-for-bit on quarter-second child motion`
      );
    }

    // =========================================================================
    // 3. Coarse-Step Clamp (0.5s, 1.0s, 4.0s Cadences <= 0.35 tiles/step)
    // =========================================================================
    for (const stepSec of [0.5, 1.0, 4.0]) {
      const { state: coarse } = makeWave57Colony(570400 + Math.round(stepSec * 10), 12, 10);
      stepLiveRuntimeBridge(coarse, 1 / 30);
      coarse.day = 13;
      coarse.gameTime = gameTimeForDayHour(13, 10);
      stepLiveRuntimeBridge(coarse, 1 / 30);
      coarse.day = 16;
      coarse.gameTime = gameTimeForDayHour(16, 10);
      stepLiveRuntimeBridge(coarse, 1 / 30);

      let prev = getLiveDynastyInnovSnapshot(coarse).children[0];
      let movedCount = 0;
      for (let i = 0; i < 60; i++) {
        coarse.gameTime += stepSec;
        stepLiveRuntimeBridge(coarse, 1 / 30);
        const cur = getLiveDynastyInnovSnapshot(coarse).children[0];
        const dist = Math.hypot(cur.x - prev.x, cur.y - prev.y);
        if (dist > maxCoarseStep) maxCoarseStep = dist;
        if (dist > 0.01) movedCount += 1;
        check(
          dist <= 0.35,
          `Coarse ${stepSec}s step must clamp distance <= 0.35 tiles (got ${dist.toFixed(4)} at step ${i})`
        );
        prev = cur;
      }
      check(
        movedCount >= 10,
        `Coarse ${stepSec}s stepper must still advance child smoothly over time (movedSteps=${movedCount})`
      );
      stopAutopilot(coarse);
    }

    // =========================================================================
    // 4. Birth Anchor Init, Stable Personal Seat Offsets, 36s Activity Stability,
    //    Weather/Night Shelter & Smooth Convergence to Schoolhouse/Courtyard/Home/Mentor
    // =========================================================================
    {
      const { state: col, anchors } = makeWave57Colony(570501, 12, 10);
      stepLiveRuntimeBridge(col, 1 / 30);

      // Day 13 birth: must initialize directly at anchors.schoolhouse (+ stable seat offset in [-0.6..+0.6])
      col.day = 13;
      col.gameTime = gameTimeForDayHour(13, 10);
      stepLiveRuntimeBridge(col, 1 / 30);
      const newborn = getLiveDynastyInnovSnapshot(col).children[0];
      check(
        Boolean(newborn) &&
          Math.abs(newborn.x - anchors.schoolhouse.x) <= 0.61 &&
          Math.abs(newborn.y - anchors.schoolhouse.y) <= 0.61 &&
          newborn.x >= 1 &&
          newborn.x <= col.width - 2 &&
          newborn.y >= 1 &&
          newborn.y <= col.height - 2,
        `Newborn with enclosed schoolhouse must initialize at anchors.schoolhouse +/- 0.6 (got ${newborn?.x},${newborn?.y} vs schoolhouse ${anchors.schoolhouse.x},${anchors.schoolhouse.y})`
      );
      stopAutopilot(col);

      // Without schoolhouse: must initialize directly at anchors.home (+/- 0.6)
      const { state: noSchoolCol, anchors: nsAnchors } = makeWave57Colony(570502, 12, 10, undefined, {
        withSchoolhouse: false,
      });
      stepLiveRuntimeBridge(noSchoolCol, 1 / 30);
      noSchoolCol.day = 13;
      noSchoolCol.gameTime = gameTimeForDayHour(13, 10);
      stepLiveRuntimeBridge(noSchoolCol, 1 / 30);
      const nsKid = getLiveDynastyInnovSnapshot(noSchoolCol).children[0];
      check(
        Boolean(nsKid) &&
          Math.abs(nsKid.x - nsAnchors.home.x) <= 0.61 &&
          Math.abs(nsKid.y - nsAnchors.home.y) <= 0.61,
        `Newborn without schoolhouse must initialize at anchors.home +/- 0.6 (got ${nsKid?.x},${nsKid?.y} vs home ${nsAnchors.home.x},${nsAnchors.home.y})`
      );
      stopAutopilot(noSchoolCol);
    }

    // Multiple children personal seat offsets (distinct, stable, never shifting every 4s!)
    {
      const { state: multiCol, anchors } = makeWave57Colony(570503, 18, 22); // Night -> all 3 target schoolhouse
      stepLiveRuntimeBridge(multiCol, 1 / 30);
      const raw = getRawDynasty(multiCol)!;
      raw.c = [
        { id: 'c1', n: 'Sora', pa: 'A', pb: 'B', bd: 13, st: 2, sc: 60, tr: 'Quick Learner', m: multiCol.pawns[2].id },
        { id: 'c2', n: 'Mina', pa: 'A', pb: 'B', bd: 14, st: 1, sc: 35, tr: 'Steadfast', m: multiCol.pawns[2].id },
        { id: 'c3', n: 'Taro', pa: 'A', pb: 'B', bd: 15, st: 1, sc: 25, tr: 'Warm Heart', m: multiCol.pawns[2].id },
      ];
      // First step initializes all 3 at schoolhouse + distinct personal seat offsets
      multiCol.gameTime += 0.25;
      stepLiveRuntimeBridge(multiCol, 1 / 30);
      const initSnap = getLiveDynastyInnovSnapshot(multiCol).children;
      const posSet = new Set(initSnap.map((c) => `${c.x},${c.y}`));
      check(
        initSnap.length === 3 && posSet.size === 3,
        `3 children at the same anchor must occupy 3 distinct personal seat offsets (coords=${Array.from(posSet).join(' | ')})`
      );

      // Step 20 game-seconds (crossing five 4-second boundaries!) during night -> positions must stay rock-solid stable!
      for (let q = 0; q < 80; q++) {
        multiCol.gameTime += 0.25;
        stepLiveRuntimeBridge(multiCol, 1 / 30);
      }
      const after20s = getLiveDynastyInnovSnapshot(multiCol).children;
      for (let i = 0; i < 3; i++) {
        check(
          after20s[i].x === initSnap[i].x &&
            after20s[i].y === initSnap[i].y &&
            Math.abs(after20s[i].x - anchors.schoolhouse.x) <= 0.61 &&
            Math.abs(after20s[i].y - anchors.schoolhouse.y) <= 0.61,
          `Child ${after20s[i].id} personal seat offset must NEVER jump every 4s (init=${initSnap[i].x},${initSnap[i].y} after20s=${after20s[i].x},${after20s[i].y})`
        );
      }
      stopAutopilot(multiCol);
    }

    // 36s schedule stability + smooth walking across Schoolhouse, Courtyard, Home, Mentor & Weather/Night shelter
    {
      const { state: walkCol, anchors } = makeWave57Colony(570504, 19, 10);
      stepLiveRuntimeBridge(walkCol, 1 / 30);
      const mentor = walkCol.pawns[3];
      // Place mentor far away in the north-center meadow (distinct from all 4 building anchors!)
      mentor.x = anchors.cx;
      mentor.y = anchors.cy - 12;

      const raw = getRawDynasty(walkCol)!;
      raw.c = [
        {
          id: 'c1',
          n: 'Sora',
          pa: walkCol.pawns[0].name,
          pb: walkCol.pawns[1].name,
          bd: 13, // ageDays = 6 (apprentice -> full pool [3, 1, 0, 2])
          st: 2,
          sc: 75,
          tr: 'Quick Learner',
          m: mentor.id,
          mn: mentor.name,
          x: anchors.cx,
          y: anchors.cy,
        },
      ];

      // Align cleanly to the start of a 36s bucket
      const baseBucket = Math.ceil(walkCol.gameTime / 36) * 36;
      walkCol.gameTime = baseBucket;
      walkCol.hour = 10;
      walkCol.weather = { type: 'clear', endsAt: 1e9 };
      stepLiveRuntimeBridge(walkCol, 1 / 30);

      // Walk through 4 consecutive 36-second schedule buckets (144 game-seconds) in 0.25s steps
      const targetReached = {
        schoolhouse: false,
        courtyard: false,
        home: false,
        mentor: false,
      };
      let maxAnchorWalkStep = 0;
      let activityChangesInsideBucket = 0;

      for (let b = 0; b < 4; b++) {
        // Sample activity right after entering this 36s bucket
        walkCol.gameTime = baseBucket + b * 36 + 0.25;
        stepLiveRuntimeBridge(walkCol, 1 / 30);
        const bucketStartChild = getLiveDynastyInnovSnapshot(walkCol).children[0];
        const expectedAc = bucketStartChild.activity;
        let prev = bucketStartChild;

        // Walk the full remaining 35.5s of this 36s bucket (142 quarter-seconds)
        for (let q = 2; q <= 143; q++) {
          walkCol.gameTime = baseBucket + b * 36 + q * 0.25;
          stepLiveRuntimeBridge(walkCol, 1 / 30);
          const cur = getLiveDynastyInnovSnapshot(walkCol).children[0];
          const stepDist = Math.hypot(cur.x - prev.x, cur.y - prev.y);
          if (stepDist > maxAnchorWalkStep) maxAnchorWalkStep = stepDist;
          if (cur.activity !== expectedAc) activityChangesInsideBucket += 1;
          prev = cur;
        }

        const endChild = getLiveDynastyInnovSnapshot(walkCol).children[0];
        if (expectedAc === 'schooling_desk') {
          targetReached.schoolhouse =
            Math.hypot(endChild.x - anchors.schoolhouse.x, endChild.y - anchors.schoolhouse.y) <= 1.2;
        } else if (expectedAc === 'playing_courtyard') {
          targetReached.courtyard =
            Math.hypot(endChild.x - anchors.courtyard.x, endChild.y - anchors.courtyard.y) <= 1.2;
        } else if (expectedAc === 'light_errands') {
          targetReached.home =
            Math.hypot(endChild.x - anchors.home.x, endChild.y - anchors.home.y) <= 1.2;
        } else if (expectedAc === 'shadowing_mentor') {
          targetReached.mentor =
            Math.hypot(endChild.x - mentor.x, endChild.y - mentor.y) <= 1.2;
        }
      }

      check(
        activityChangesInsideBucket === 0,
        `Child activity must remain 100% stable inside each 36s window (unexpected changes=${activityChangesInsideBucket})`
      );
      check(
        maxAnchorWalkStep <= 0.16,
        `Walking across all 4 distant anchors must clamp every 0.25s step <= 0.16 tiles (got ${maxAnchorWalkStep.toFixed(4)})`
      );
      check(
        targetReached.schoolhouse &&
          targetReached.courtyard &&
          targetReached.home &&
          targetReached.mentor,
        `Apprentice must smoothly walk to and reach all 4 anchors (schoolhouse=${targetReached.schoolhouse}, courtyard=${targetReached.courtyard}, home=${targetReached.home}, mentor=${targetReached.mentor})`
      );

      // Now test Night (hour = 22) and Bad Weather (rain, cold_snap, storm, snow) shelter awareness!
      const badConditions: Array<{ label: string; hour: number; weather: string }> = [
        { label: 'night-22h', hour: 22, weather: 'clear' },
        { label: 'night-03h', hour: 3, weather: 'clear' },
        { label: 'rain', hour: 12, weather: 'rain' },
        { label: 'cold_snap', hour: 12, weather: 'cold_snap' },
        { label: 'storm', hour: 12, weather: 'storm' },
        { label: 'snow', hour: 12, weather: 'snow' },
      ];
      for (const cond of badConditions) {
        // Place child out in the courtyard before triggering night/bad weather
        const dynNow = getRawDynasty(walkCol)!;
        dynNow.c[0].x = anchors.courtyard.x;
        dynNow.c[0].y = anchors.courtyard.y;
        walkCol.hour = cond.hour;
        walkCol.weather = { type: cond.weather as GameState['weather']['type'], endsAt: 1e9 };

        let prev = { x: anchors.courtyard.x, y: anchors.courtyard.y };
        let condMaxStep = 0;
        // Walk up to 40 game-seconds (160 quarter-steps -> 24 tiles max) from courtyard (cx-10) to schoolhouse (cx+10)
        for (let q = 0; q < 160; q++) {
          walkCol.gameTime += 0.25;
          stepLiveRuntimeBridge(walkCol, 1 / 30);
          const cur = getLiveDynastyInnovSnapshot(walkCol).children[0];
          const d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
          if (d > condMaxStep) condMaxStep = d;
          prev = cur;
        }
        const finalDist = Math.hypot(
          prev.x - anchors.schoolhouse.x,
          prev.y - anchors.schoolhouse.y
        );
        check(
          condMaxStep <= 0.16 && finalDist <= 1.0,
          `${cond.label} must smoothly shelter child indoors to schoolhouse with 0 teleports (maxStep=${condMaxStep.toFixed(4)}, finalDist=${finalDist.toFixed(2)})`
        );
      }

      stopAutopilot(walkCol);
    }

    // =========================================================================
    // 5. Adult Pawn Graduation Spawn (Walkable + Non-Walkable Snap) & Smooth Post-Grad Follow
    // =========================================================================
    {
      // 5a. Walkable tile graduation -> adult pawn spawns at exact smooth (child.x, child.y)
      const { state: gradWalkCol, anchors } = makeWave57Colony(570601, 20, 12);
      stepLiveRuntimeBridge(gradWalkCol, 1 / 30);
      const rawA = getRawDynasty(gradWalkCol)!;
      const smoothX = anchors.cx + 1.43;
      const smoothY = anchors.cy - 1.28;
      rawA.c = [
        {
          id: 'c1',
          n: 'Sora',
          pa: gradWalkCol.pawns[0].name,
          pb: gradWalkCol.pawns[1].name,
          bd: 13,
          st: 3,
          sc: 100,
          tr: 'Quick Learner',
          x: smoothX,
          y: smoothY,
        },
      ];
      // Roll to Day 21 (ageDays = 8 = LIVE_CHILD_ADULT_GRADUATION_DAYS)
      gradWalkCol.day = 13 + LIVE_CHILD_ADULT_GRADUATION_DAYS;
      gradWalkCol.gameTime += 0.25;
      stepLiveRuntimeBridge(gradWalkCol, 1 / 30);
      const gradSnapA = getLiveDynastyInnovSnapshot(gradWalkCol).children[0];
      const adultA = gradWalkCol.pawns.find((p) => p.id === gradSnapA.adultPawnId);
      check(
        Boolean(adultA) &&
          Math.abs(adultA!.x - smoothX) < 0.02 &&
          Math.abs(adultA!.y - smoothY) < 0.02 &&
          Math.hypot(gradSnapA.x - smoothX, gradSnapA.y - smoothY) <= 0.16,
        `Walkable-tile graduation must spawn adult pawn directly at smooth child coords (${smoothX},${smoothY} -> pawn ${adultA?.x},${adultA?.y}, child ${gradSnapA.x},${gradSnapA.y})`
      );

      // Move liveAdult 16 tiles away -> child.x/y must follow smoothly (<= 0.16/step, 2 decimals, NO snapping!)
      adultA!.x = anchors.cx - 12.37;
      adultA!.y = anchors.cy + 8.64;
      let prevFollow = { x: gradSnapA.x, y: gradSnapA.y };
      let maxFollowStep = 0;
      for (let q = 0; q < 200; q++) {
        gradWalkCol.gameTime += 0.25;
        stepLiveRuntimeBridge(gradWalkCol, 1 / 30);
        const cur = getLiveDynastyInnovSnapshot(gradWalkCol).children[0];
        const stepD = Math.hypot(cur.x - prevFollow.x, cur.y - prevFollow.y);
        if (stepD > maxFollowStep) maxFollowStep = stepD;
        prevFollow = cur;
      }
      const distToAdultAfter = Math.hypot(prevFollow.x - adultA!.x, prevFollow.y - adultA!.y);
      check(
        maxFollowStep <= 0.16 && distToAdultAfter <= 0.05,
        `Post-graduation child must smoothly follow liveAdult without snapping (maxStep=${maxFollowStep.toFixed(4)}, distAfter=${distToAdultAfter.toFixed(4)})`
      );
      stopAutopilot(gradWalkCol);

      // 5b. Non-walkable tile graduation (on school_desk) -> adult pawn snaps to nearest walkable tile, child glides smoothly!
      const { state: gradDeskCol, anchors: deskAnchors } = makeWave57Colony(570602, 20, 12);
      stepLiveRuntimeBridge(gradDeskCol, 1 / 30);
      const deskTile = gradDeskCol.tiles[deskAnchors.schoolhouse.y][deskAnchors.schoolhouse.x];
      check(
        !isTileWalkable(deskTile, 'colony'),
        'Precondition: school_desk tile must be non-walkable'
      );
      const rawB = getRawDynasty(gradDeskCol)!;
      const deskChildX = deskAnchors.schoolhouse.x + 0.22;
      const deskChildY = deskAnchors.schoolhouse.y + 0.18;
      rawB.c = [
        {
          id: 'c2',
          n: 'Mina',
          pa: gradDeskCol.pawns[0].name,
          pb: gradDeskCol.pawns[1].name,
          bd: 13,
          st: 3,
          sc: 100,
          tr: 'Steadfast',
          x: deskChildX,
          y: deskChildY,
        },
      ];
      gradDeskCol.day = 13 + LIVE_CHILD_ADULT_GRADUATION_DAYS;
      gradDeskCol.gameTime += 0.25;
      stepLiveRuntimeBridge(gradDeskCol, 1 / 30);
      const gradSnapB = getLiveDynastyInnovSnapshot(gradDeskCol).children[0];
      const adultB = gradDeskCol.pawns.find((p) => p.id === gradSnapB.adultPawnId);
      const spawnedTileB = adultB
        ? gradDeskCol.tiles[Math.floor(adultB.y)]?.[Math.floor(adultB.x)]
        : undefined;
      const childStepOnGrad = Math.hypot(gradSnapB.x - deskChildX, gradSnapB.y - deskChildY);
      check(
        Boolean(adultB && spawnedTileB && isTileWalkable(spawnedTileB, 'colony')) &&
          Math.hypot(adultB!.x - deskChildX, adultB!.y - deskChildY) <= 1.8 &&
          childStepOnGrad <= 0.16,
        `Non-walkable desk graduation must spawn adult on nearest walkable tile and glide child smoothly (adult=${adultB?.x},${adultB?.y}, childStep=${childStepOnGrad.toFixed(4)})`
      );
      stopAutopilot(gradDeskCol);
    }

    // =========================================================================
    // 6. 2-Decimal Float Preservation Across Save/Reload & Compaction
    // =========================================================================
    {
      const { state: saveCol } = makeWave57Colony(570701, 15, 10);
      stepLiveRuntimeBridge(saveCol, 1 / 30);
      // Seed a child mid-walk at exact 2-decimal fractional coordinates
      const raw = getRawDynasty(saveCol)!;
      raw.c = [
        {
          id: 'c1',
          n: 'Lina',
          pa: saveCol.pawns[0].name,
          pb: saveCol.pawns[1].name,
          bd: 13,
          st: 1,
          sc: 42,
          tr: 'Nimble Hands',
          x: 21.37,
          y: 18.64,
        },
      ];
      // Step 5 quarter-seconds so live bridge encodes and advances with 2-decimal floats
      for (let q = 0; q < 5; q++) {
        saveCol.gameTime += 0.25;
        stepLiveRuntimeBridge(saveCol, 1 / 30);
      }

      const preSaveRaw = getRawDynasty(saveCol)!.c[0];
      const preSaveSnap = getLiveDynastyInnovSnapshot(saveCol).children[0];
      const hasFractional = !Number.isInteger(preSaveRaw.x) || !Number.isInteger(preSaveRaw.y);
      const isTwoDecimals =
        Math.abs(Math.round(preSaveRaw.x! * 100) - preSaveRaw.x! * 100) < 1e-6 &&
        Math.abs(Math.round(preSaveRaw.y! * 100) - preSaveRaw.y! * 100) < 1e-6;
      check(
        hasFractional && isTwoDecimals,
        `encodeCompactDynastyInnovForSave must preserve 2-decimal floats instead of Math.floor (got x=${preSaveRaw.x}, y=${preSaveRaw.y})`
      );

      // Verify compactLivingExpansionMetadata (both normal and aggressive) preserves 2-decimal floats
      const compNormal = compactLivingExpansionMetadata(saveCol, false);
      const compAgg = compactLivingExpansionMetadata(saveCol, true);
      check(
        compNormal?.dynastyInnov?.c[0]?.x === preSaveRaw.x &&
          compNormal?.dynastyInnov?.c[0]?.y === preSaveRaw.y &&
          compAgg?.dynastyInnov?.c[0]?.x === preSaveRaw.x &&
          compAgg?.dynastyInnov?.c[0]?.y === preSaveRaw.y,
        `compactLivingExpansionMetadata must preserve exact 2-decimal child coords (pre=${preSaveRaw.x},${preSaveRaw.y})`
      );

      // Full saveGame -> loadSaveSlot round-trip
      const saveRes = saveGame(saveCol);
      check(saveRes.ok, `saveGame must succeed (${saveRes.error ?? ''})`);
      createdSlotIds.push(saveCol.colonyId);
      const loaded = loadSaveSlot(saveCol.colonyId);
      check(loaded !== null, 'loadSaveSlot must reload saved colony cleanly');
      const reloadedChild = getLiveDynastyInnovSnapshot(loaded!).children[0];
      check(
        reloadedChild.x === preSaveSnap.x && reloadedChild.y === preSaveSnap.y,
        `Save/reload must preserve exact 2-decimal child floats (before=${preSaveSnap.x},${preSaveSnap.y}, after=${reloadedChild.x},${reloadedChild.y})`
      );

      // Step reloaded colony continuously for 10s -> 0 teleports on/after reload!
      let prevAfterReload = { x: reloadedChild.x, y: reloadedChild.y };
      let maxReloadStep = 0;
      for (let q = 0; q < 40; q++) {
        loaded!.gameTime += 0.25;
        stepLiveRuntimeBridge(loaded!, 1 / 30);
        const cur = getLiveDynastyInnovSnapshot(loaded!).children[0];
        const d = Math.hypot(cur.x - prevAfterReload.x, cur.y - prevAfterReload.y);
        if (d > maxReloadStep) maxReloadStep = d;
        prevAfterReload = cur;
      }
      check(
        maxReloadStep <= 0.16,
        `Post-reload quarter-second stepping must produce ZERO teleports (maxStep=${maxReloadStep.toFixed(4)})`
      );
      stopAutopilot(saveCol);
    }

    // =========================================================================
    // 7. Save Budget & livingExpansion < 9.6 KB at Day 63 & Day 300, Day-300 Save < 115 KB
    // =========================================================================
    {
      const { state: longCol } = makeWave57Colony(570801, 12, 10);
      const floatChildren: CompactDynastyChildEntry[] = [
        { id: 'c1', n: 'Sora', pa: 'Elena', pb: 'Marcus', bd: 55, st: 2, sc: 78, tr: 'Quick Learner', m: longCol.pawns[2].id, mn: longCol.pawns[2].name, ac: 3, x: 24.67, y: 19.34 },
        { id: 'c2', n: 'Mina', pa: 'Elena', pb: 'Marcus', bd: 58, st: 1, sc: 45, tr: 'Steadfast', m: longCol.pawns[3].id, mn: longCol.pawns[3].name, ac: 0, x: 14.82, y: 27.19 },
        { id: 'c3', n: 'Taro', pa: 'Elena', pb: 'Marcus', bd: 61, st: 0, sc: 12, tr: 'Warm Heart', m: longCol.pawns[4].id, mn: longCol.pawns[4].name, ac: 2, x: 12.45, y: 15.88 },
      ];

      // Day 63 check
      longCol.day = 63;
      longCol.gameTime = gameTimeForDayHour(63, 12);
      stepLiveRuntimeBridge(longCol, 1 / 30);
      const raw63 = getRawDynasty(longCol)!;
      raw63.c = floatChildren.map((c) => ({ ...c }));
      longCol.gameTime += 0.25;
      stepLiveRuntimeBridge(longCol, 1 / 30);
      const le63 = (longCol as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion!;
      day63LeBytes = utf8Bytes(JSON.stringify(le63));
      const dyn63Bytes = utf8Bytes(JSON.stringify(le63.dynastyInnov));
      check(
        day63LeBytes < 9600 && dyn63Bytes < 1200,
        `Day-63 livingExpansion (<9.6KB) and dynastyInnov (<1.2KB) budgets with 3 float kids must hold (le=${day63LeBytes}B, dyn=${dyn63Bytes}B)`
      );

      // Day 300 check
      longCol.day = 300;
      longCol.gameTime = gameTimeForDayHour(300, 12);
      stepLiveRuntimeBridge(longCol, 1 / 30);
      const raw300 = getRawDynasty(longCol)!;
      raw300.c = floatChildren.map((c) => ({ ...c, bd: 295 }));
      longCol.gameTime += 0.25;
      stepLiveRuntimeBridge(longCol, 1 / 30);
      const le300 = (longCol as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion!;
      day300LeBytes = utf8Bytes(JSON.stringify(le300));
      const dyn300Bytes = utf8Bytes(JSON.stringify(le300.dynastyInnov));
      check(
        day300LeBytes < 9600 && dyn300Bytes < 1200,
        `Day-300 livingExpansion (<9.6KB) and dynastyInnov (<1.2KB) budgets with 3 float kids must hold (le=${day300LeBytes}B, dyn=${dyn300Bytes}B)`
      );

      const save300 = saveGame(longCol);
      check(save300.ok, `Day-300 saveGame must succeed (${save300.error ?? ''})`);
      createdSlotIds.push(longCol.colonyId);
      day300SaveKb = (save300.bytes ?? 0) / 1024;
      check(
        day300SaveKb > 1 && day300SaveKb < 115,
        `Full Day-300 save with 2-decimal float smooth kids must stay strictly < 115 KB (got ${day300SaveKb.toFixed(2)} KB)`
      );
      stopAutopilot(longCol);
    }

    // =========================================================================
    // 8. Static Audits (0 Math.random(), No Math.floor(entry.x/y), No fileURLToPath)
    // =========================================================================
    {
      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const bridgeCodeOnly = bridgeSrc
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      const forbiddenRng = 'Math.ran' + 'dom(';
      check(
        !bridgeCodeOnly.includes(forbiddenRng),
        'src/game/liveRuntimeBridge.ts must contain 0 Math.random() calls'
      );
      const encStart = bridgeSrc.indexOf('function encodeCompactDynastyInnovForSave');
      const encEnd = bridgeSrc.indexOf('function recordDynastyInnovThoughtAndChronicle', encStart);
      const encSlice = encStart >= 0 && encEnd > encStart ? bridgeSrc.slice(encStart, encEnd) : '';
      check(
        encSlice.length > 200 &&
          !encSlice.includes('Math.floor(entry.x)') &&
          !encSlice.includes('Math.floor(entry.y)'),
        'encodeCompactDynastyInnovForSave must NEVER call Math.floor(entry.x) or Math.floor(entry.y)'
      );

      const testSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'tests/wave57SmoothKidsBridge.test.ts'),
        'utf8'
      );
      const testCodeOnly = testSrc
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      const forbiddenUrl = 'fileURLTo' + 'Path(';
      check(
        !testCodeOnly.includes(forbiddenUrl),
        'tests/wave57SmoothKidsBridge.test.ts must never use fileURLToPath'
      );
    }

    if (failures.length > 0) {
      throw new Error(
        `Wave 57 Smooth Kids Bridge FAIL (${failures.length} failure(s)):\n- ${failures.join('\n- ')}`
      );
    }

    return {
      passed: true,
      assertions,
      summary: `Wave 57 Smooth Kids Bridge verified (${assertions} assertions: Day 12->22 30Hz maxStep=${maxStep30Hz.toFixed(3)}t, 60Hz maxStep=${maxStep60Hz.toFixed(3)}t, 0 teleports >0.4t, walked=${totalWalked30Hz.toFixed(1)}t, coarseMax=${maxCoarseStep.toFixed(3)}t <=0.35t, 30Hz===60Hz parity, Schoolhouse/Courtyard/Home/Mentor + night/weather shelter, walkable graduation + smooth adult follow, 2-decimal float save/reload, Day-63 le=${day63LeBytes}B <9.6KB, Day-300 le=${day300LeBytes}B <9.6KB, Day-300 save=${day300SaveKb.toFixed(1)}KB <115KB, 0 Math.random()).`,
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

if (process.argv[1]?.includes('wave57SmoothKidsBridge.test')) {
  const res = runWave57SmoothKidsBridgeTests();
  console.log(`PASS wave57SmoothKidsBridge (${res.assertions} assertions) — ${res.summary}`);
}
