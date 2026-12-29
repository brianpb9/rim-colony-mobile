import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE43_CHILD_GROWTH_STAGES,
  WAVE48_CHILD_FRONTIER_NAMES,
  computeLivingChildMotion25d,
  drawLiveDynastyInnovFx,
  renderGame,
  resolveLiveChildActivityW57,
  resolveLiveDynastyInnovVisual,
  resolveTrackedLiveChildMotion25d,
} from '../src/game/renderer';
import type { GameState, StructureType } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  translates: Array<{ x: number; y: number }>;
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  texts: string[];
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(): RecordedCanvas {
  const ops: string[] = [];
  const translates: Array<{ x: number; y: number }> = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
  const texts: string[] = [];
  let nanCount = 0;
  let saveCount = 0;
  let restoreCount = 0;

  let currentFill: unknown = '#000000';
  let currentStroke: unknown = '#000000';
  let currentLineWidth = 1;
  let currentAlpha = 1;

  const fmtArg = (a: unknown): string => {
    if (typeof a === 'number') {
      if (!Number.isFinite(a)) {
        nanCount++;
        return 'NaN';
      }
      return a.toFixed(3);
    }
    if (typeof a === 'string') return a;
    if (Array.isArray(a)) return `[${a.map(fmtArg).join(',')}]`;
    return String(a);
  };

  const record = (name: string, args: unknown[]) => {
    ops.push(`${name}(${args.map(fmtArg).join(',')})`);
  };

  const makeGrad = (kind: string, args: unknown[]) => {
    record(kind, args);
    return {
      addColorStop: (offset: number, color: string) => {
        if (!Number.isFinite(offset)) nanCount++;
        record('stop', [offset, color]);
      },
    };
  };

  const ctxObj: Record<string, unknown> = {
    canvas: { width: 960, height: 640 },
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(v: unknown) {
      currentFill = v;
      if (typeof v === 'string') {
        fillStyles.add(v.toLowerCase());
        ops.push(`fillStyle=${v}`);
      } else {
        ops.push('fillStyle=[grad]');
      }
    },
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(v: unknown) {
      currentStroke = v;
      if (typeof v === 'string') {
        strokeStyles.add(v.toLowerCase());
        ops.push(`strokeStyle=${v}`);
      } else {
        ops.push('strokeStyle=[grad]');
      }
    },
    get lineWidth() {
      return currentLineWidth;
    },
    set lineWidth(v: number) {
      if (!Number.isFinite(v)) nanCount++;
      currentLineWidth = v;
      ops.push(`lineWidth=${fmtArg(v)}`);
    },
    get globalAlpha() {
      return currentAlpha;
    },
    set globalAlpha(v: number) {
      if (!Number.isFinite(v)) nanCount++;
      currentAlpha = v;
      ops.push(`globalAlpha=${fmtArg(v)}`);
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    globalCompositeOperation: 'source-over',
    save: () => {
      saveCount++;
      ops.push('save');
    },
    restore: () => {
      restoreCount++;
      ops.push('restore');
    },
    translate: (x: number, y: number) => {
      translates.push({ x, y });
      record('translate', [x, y]);
    },
    scale: (...a: unknown[]) => record('scale', a),
    rotate: (...a: unknown[]) => record('rotate', a),
    setTransform: (...a: unknown[]) => record('setTransform', a),
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    moveTo: (...a: unknown[]) => record('moveTo', a),
    lineTo: (...a: unknown[]) => record('lineTo', a),
    quadraticCurveTo: (...a: unknown[]) => record('quadraticCurveTo', a),
    bezierCurveTo: (...a: unknown[]) => record('bezierCurveTo', a),
    arc: (...a: unknown[]) => record('arc', a),
    ellipse: (...a: unknown[]) => record('ellipse', a),
    rect: (...a: unknown[]) => record('rect', a),
    roundRect: (...a: unknown[]) => record('roundRect', a),
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke'),
    clip: () => ops.push('clip'),
    clearRect: (...a: unknown[]) => record('clearRect', a),
    fillRect: (...a: unknown[]) => record('fillRect', a),
    strokeRect: (...a: unknown[]) => record('strokeRect', a),
    fillText: (text: string, ...a: unknown[]) => {
      texts.push(String(text));
      record('fillText', [text, ...a]);
    },
    strokeText: (text: string, ...a: unknown[]) => {
      texts.push(String(text));
      record('strokeText', [text, ...a]);
    },
    measureText: (text: string) => ({ width: String(text ?? '').length * 6.0 }),
    setLineDash: (...a: unknown[]) => record('setLineDash', a),
    drawImage: (...a: unknown[]) => record('drawImage', a),
    createLinearGradient: (...a: unknown[]) => makeGrad('createLinearGradient', a),
    createRadialGradient: (...a: unknown[]) => makeGrad('createRadialGradient', a),
  };

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    ops,
    translates,
    fillStyles,
    strokeStyles,
    texts,
    get nanCount() {
      return nanCount;
    },
    get saveCount() {
      return saveCount;
    },
    get restoreCount() {
      return restoreCount;
    },
  };
}

const SUITE_203_GUARDED = [
  '#' + 'e11d48',
  '#' + 'dc2626',
  '#' + '4338ca',
] as const;

function hasNoSuite203Hex(rec: RecordedCanvas): boolean {
  for (const hex of SUITE_203_GUARDED) {
    if (rec.fillStyles.has(hex) || rec.strokeStyles.has(hex)) return false;
  }
  return true;
}

function makeCleanState(seed = 570201): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Smooth Horizon',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    false,
    false,
    false,
    false,
    seed
  );
  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.zone = 'none';
      tile.zonePolicy = undefined;
      tile.designation = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.filth = 0;
    }
  }
  state.groundItems = [];
  state.crashPods = [];
  state.projectiles = [];
  state.particles = [];
  state.decals = [];
  state.relationships = {};
  state.screenShake = 0;
  state.gameTime = 600.0;
  state.day = 18;
  state.hour = 12;
  state.season = 'summer';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  state.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [], tools: [] };
  state.weaponStash = {};
  state.helmetStash = [];
  state.productionQueue = { serial: 0, flour: 0, picks: 0, tools: 0, orders: [] };
  state.stockDelivery = { items: [], serial: 0 };
  state.animalHusbandry = undefined;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, 2);
  if (state.pawns[0]) {
    state.pawns[0].x = 12;
    state.pawns[0].y = 12;
  }
  if (state.pawns[1]) {
    state.pawns[1].x = 14;
    state.pawns[1].y = 12;
  }
  const deskMaxHp = STRUCTURES.school_desk?.maxHp ?? 120;
  state.tiles[12][14].structure = { type: 'school_desk' as StructureType, hp: deskMaxHp, maxHp: deskMaxHp };
  markGridDirty(state);
  return state;
}

export function runWave57SmoothKidsRendererTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  let failed = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string) => {
    assertions++;
    if (!cond) {
      failed++;
      failures.push(label);
      console.error(`  [FAIL] ${label}`);
    }
  };

  // =========================================================================
  // 1. resolveLiveDynastyInnovVisual detects hasLivePos & liveActivityCode
  // =========================================================================
  {
    const state = makeCleanState(570201);
    (state as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      dynastyInnov: {
        v: 1,
        d: 18,
        c: [
          { id: 'c-live-0', n: 'Sora', st: 1, sc: 65, x: 15.35, y: 11.72, ac: 0, dta: 4 },
          { id: 'c-live-1', n: 'Mina', st: 2, sc: 82, x: 17.1, y: 13.4, ac: 1, dta: 2 },
          { id: 'c-live-2', n: 'Taro', st: 1, sc: 40, x: 13.8, y: 12.25, ac: 2, dta: 5 },
          { id: 'c-live-3', n: '', st: 0, sc: 12, x: 14.0, y: 12.0, ac: 3, dta: 10 },
          { id: 'c-legacy', n: 'Lina', st: 1, sc: 50, anchorX: 16, anchorY: 14, dta: 4 },
          { id: 'c-nan', n: 'Kael', st: 1, sc: 50, x: Number.NaN, y: 12, ac: 99 },
        ],
      },
    };

    const resolved = resolveLiveDynastyInnovVisual(state);
    check(resolved !== null && resolved.children.length === 6, 'Resolves all 6 mixed live/legacy/nan children');
    if (resolved) {
      const [c0, c1, c2, c3, cLegacy, cNan] = resolved.children;
      check(
        c0.hasLivePos === true &&
          c0.anchorX === 15.35 &&
          c0.anchorY === 11.72 &&
          c0.liveActivityCode === 0 &&
          c0.name === 'Sora',
        'Live child c0 sets hasLivePos=true, exact float (x,y), and liveActivityCode=0'
      );
      check(
        c1.hasLivePos === true && c1.liveActivityCode === 1 && c1.stage === 'apprentice',
        'Live child c1 sets hasLivePos=true and liveActivityCode=1'
      );
      check(
        c2.hasLivePos === true && c2.liveActivityCode === 2,
        'Live child c2 sets hasLivePos=true and liveActivityCode=2'
      );
      check(
        c3.hasLivePos === true &&
          c3.liveActivityCode === 3 &&
          WAVE48_CHILD_FRONTIER_NAMES.includes(c3.name),
        'Live child c3 sets hasLivePos=true, liveActivityCode=3, and real frontier name'
      );
      check(
        cLegacy.hasLivePos === false &&
          cLegacy.anchorX === 16 &&
          cLegacy.anchorY === 14 &&
          cLegacy.liveActivityCode === undefined,
        'Legacy fixture with anchorX/anchorY (no item.x/item.y) keeps hasLivePos=false'
      );
      check(
        cNan.hasLivePos === false &&
          Number.isFinite(cNan.anchorX) &&
          Number.isFinite(cNan.anchorY) &&
          cNan.liveActivityCode === 3,
        'Non-finite item.x falls back cleanly with hasLivePos=false, finite anchor, clamped ac=3'
      );
    }

    // Activity mapping verification
    check(resolveLiveChildActivityW57(0, 'child', 50, true) === 'courtyard_play', 'ac=0 -> courtyard_play');
    check(resolveLiveChildActivityW57(1, 'apprentice', 80, true) === 'mentor_shadow', 'ac=1 -> mentor_shadow');
    check(resolveLiveChildActivityW57(2, 'child', 50, true) === 'light_errands', 'ac=2 -> light_errands');
    check(resolveLiveChildActivityW57(3, 'child', 50, false) === 'study_desk', 'ac=3 -> study_desk');
  }

  // =========================================================================
  // 2. Live-coord children draw at EXACT live (x, y) — ZERO stacked patrol offset
  // =========================================================================
  {
    const state = makeCleanState(570202);
    const liveX = 15.35;
    const liveY = 11.72;
    const expectedWorldX = (liveX + 0.5) * TILE_SIZE;
    const expectedWorldY = (liveY + 0.5) * TILE_SIZE;

    (state as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      dynastyInnov: {
        v: 1,
        d: 18,
        c: [{ id: 'sora-exact', n: 'Sora', st: 1, sc: 65, x: liveX, y: liveY, ac: 0, dta: 4 }],
      },
    };

    const beforeJson = JSON.stringify(state);
    // Test across multiple animTime values where computeLivingChildMotion25d would add >1.2 tiles offset!
    for (const animT of [0.0, 4.5, 13.5, 22.5, 31.5]) {
      const rec = createRecordingCanvas();
      drawLiveDynastyInnovFx(rec.ctx, state, 0, 32, 0, 32, animT, false, false);
      const rootTranslate = rec.translates[0];
      const errPx = rootTranslate
        ? Math.hypot(rootTranslate.x - expectedWorldX, rootTranslate.y - expectedWorldY)
        : Number.POSITIVE_INFINITY;
      check(
        errPx < 0.01 &&
          rec.nanCount === 0 &&
          rec.saveCount === rec.restoreCount &&
          hasNoSuite203Hex(rec),
        `Live child draws at EXACT live (${liveX}, ${liveY}) at t=${animT}s without stacked patrol offset (err=${errPx.toFixed(4)}px)`
      );
      check(
        rec.texts.includes('Sora · Child (4d)'),
        `Live child renders crisp named 2.5D pill "Sora · Child (4d)" at t=${animT}s`
      );
    }

    // Contrast check: computeLivingChildMotion25d WOULD have offset by > 0.7 tiles at t=22.5s
    const syntheticAt22 = computeLivingChildMotion25d(liveX, liveY, 22.5, 0, 'child', 65, false, {
      weather: 'clear',
      hour: 12,
    });
    const syntheticOffset = Math.hypot(
      syntheticAt22.worldX - expectedWorldX,
      syntheticAt22.worldY - expectedWorldY
    );
    check(
      syntheticOffset > 0.7 * TILE_SIZE,
      `Sanity check: synthetic patrol at t=22.5s has ${(syntheticOffset / TILE_SIZE).toFixed(2)}-tile offset, confirming live path bypassed it`
    );
    check(JSON.stringify(state) === beforeJson, 'Live child tracking performs strictly 0 state mutation');
  }

  // =========================================================================
  // 3. Smooth Continuous Movement Tracking (<= 0.14 * TILE_SIZE max visual step)
  // =========================================================================
  {
    const state = makeCleanState(570203);
    const liveChild = {
      id: 'kid-walk',
      n: 'Sora',
      st: 1,
      sc: 68,
      x: 12.0,
      y: 12.0,
      ac: 0 as 0 | 1 | 2 | 3,
      dta: 4,
    };
    (state as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      dynastyInnov: { v: 1, d: 18, c: [liveChild] },
    };

    const strictMaxStepPx = 0.14 * TILE_SIZE + 1e-6;
    let prevDrawPos: { x: number; y: number } | null = null;
    let maxDrawStepPx = 0;
    let totalDrawTravelPx = 0;
    let sawEastFacing = false;
    let sawWestFacing = false;
    let sawMoving = false;
    let sawIdleAfterStop = false;
    let walkingOpsCount = 0;
    let dwellingStudyOpsCount = 0;

    // 140 continuous ticks at dt = 0.05s:
    // 0..39: walk east (x: 12.0 -> 15.2, ac=0 courtyard_play)
    // 40..69: walk south-west (x: 15.2 -> 13.4, y: 12.0 -> 13.8, ac=1 mentor_shadow)
    // 70..99: walk back toward desk (x: 13.4 -> 14.0, y: 13.8 -> 12.0, ac=3 study_desk)
    // 100..139: dwell calmly at desk (ac=3 study_desk)
    for (let k = 0; k < 140; k++) {
      const animT = k * 0.05;
      if (k > 0 && k < 40) {
        liveChild.x = Number((12.0 + (k / 39) * 3.2).toFixed(3));
        liveChild.ac = 0;
      } else if (k >= 40 && k < 70) {
        const f = (k - 39) / 30;
        liveChild.x = Number((15.2 - f * 1.8).toFixed(3));
        liveChild.y = Number((12.0 + f * 1.8).toFixed(3));
        liveChild.ac = 1;
      } else if (k >= 70 && k < 100) {
        const f = (k - 69) / 30;
        liveChild.x = Number((13.4 + f * 0.6).toFixed(3));
        liveChild.y = Number((13.8 - f * 1.8).toFixed(3));
        liveChild.ac = 3;
      } else if (k >= 100) {
        liveChild.x = 14.0;
        liveChild.y = 12.0;
        liveChild.ac = 3;
      }

      const rec = createRecordingCanvas();
      drawLiveDynastyInnovFx(rec.ctx, state, 0, 32, 0, 32, animT, false, false);
      const pos = rec.translates[0];
      check(
        Boolean(pos) && rec.nanCount === 0 && rec.saveCount === rec.restoreCount,
        `Tick ${k} renders cleanly with 0 NaN`
      );
      if (pos && prevDrawPos) {
        const stepPx = Math.hypot(pos.x - prevDrawPos.x, pos.y - prevDrawPos.y);
        if (stepPx > maxDrawStepPx) maxDrawStepPx = stepPx;
        totalDrawTravelPx += stepPx;
      }
      if (pos) prevDrawPos = pos;

      // Also inspect exact same-frame tracker output (idempotent at same animT!)
      const visual = resolveLiveDynastyInnovVisual(state)!;
      const m = resolveTrackedLiveChildMotion25d(state, visual.children[0], animT, 0, false);
      if (k === 20 && m.facing === 1) sawEastFacing = true;
      if (k === 55 && m.facing === -1) sawWestFacing = true;
      if (m.isMoving && m.strideAmp > 0.1) sawMoving = true;
      if (k === 85) walkingOpsCount = rec.ops.length;
      if (k === 135) {
        if (!m.isMoving && m.strideAmp === 0) sawIdleAfterStop = true;
        dwellingStudyOpsCount = rec.ops.length;
      }
    }

    check(
      maxDrawStepPx <= strictMaxStepPx,
      `Continuous 140-tick walk max visual step ${maxDrawStepPx.toFixed(3)}px <= ${(0.14 * TILE_SIZE).toFixed(2)}px`
    );
    check(
      totalDrawTravelPx > 5.0 * TILE_SIZE,
      `Continuous 140-tick walk travels smoothly across rooms (${(totalDrawTravelPx / TILE_SIZE).toFixed(2)} tiles)`
    );
    check(
      sawEastFacing && sawWestFacing && sawMoving && sawIdleAfterStop,
      `Tracker derives facing (+1/${sawEastFacing}, -1/${sawWestFacing}), moving stride (${sawMoving}), and calm dwell (${sawIdleAfterStop})`
    );
    check(
      dwellingStudyOpsCount > walkingOpsCount,
      `Dwelling at study_desk shows wooden mentor desk (${dwellingStudyOpsCount} > ${walkingOpsCount} walking ops)`
    );
  }

  // =========================================================================
  // 4. Legacy Integer Jump Smoothing, >12-Tile Camera/Load Reset & Bounded Map
  // =========================================================================
  {
    const state = makeCleanState(570204);
    const entry = {
      id: 'kid-legacy-int',
      name: 'Mina',
      stage: 'child' as const,
      schooling: 55,
      trait: 'Curious',
      anchorX: 10,
      anchorY: 10,
      hasLivePos: true,
      liveActivityCode: 2 as const,
    };

    const strictMaxStepPx = 0.14 * TILE_SIZE + 1e-6;
    const initM = resolveTrackedLiveChildMotion25d(state, entry, 0, 0, false);
    check(
      initM.worldX === 10.5 * TILE_SIZE && initM.worldY === 10.5 * TILE_SIZE,
      'Unseen live child initializes directly at exact live coordinate'
    );

    // Sudden 2-tile legacy integer jump (10 -> 12)
    entry.anchorX = 12;
    let prevX = initM.worldX;
    let prevY = initM.worldY;
    let maxLegacyStep = 0;
    let finalM = initM;
    for (let f = 1; f <= 25; f++) {
      const m = resolveTrackedLiveChildMotion25d(state, entry, f * 0.05, 0, false);
      const step = Math.hypot(m.worldX - prevX, m.worldY - prevY);
      if (step > maxLegacyStep) maxLegacyStep = step;
      prevX = m.worldX;
      prevY = m.worldY;
      finalM = m;
    }
    check(
      maxLegacyStep <= strictMaxStepPx && Math.abs(finalM.worldX - 12.5 * TILE_SIZE) < 0.5,
      `Legacy 2-tile integer jump glides smoothly with maxStep=${maxLegacyStep.toFixed(3)}px <= ${(0.14 * TILE_SIZE).toFixed(2)}px and converges to target`
    );

    // Major > 12-tile jump (camera/load reset): snaps immediately without trailing across map
    entry.anchorX = 28;
    entry.anchorY = 24;
    const resetM = resolveTrackedLiveChildMotion25d(state, entry, 2.0, 0, false);
    check(
      resetM.worldX === 28.5 * TILE_SIZE && resetM.worldY === 24.5 * TILE_SIZE && !resetM.isMoving,
      'Far jump (> 12 tiles on camera/load) cleanly re-initializes directly at new live coord'
    );

    // Bounded tracker eviction stress (40 distinct child IDs on frozen state -> 0 mutation, 0 NaN)
    const frozenState = Object.freeze(makeCleanState(570205));
    let allFinite = true;
    for (let idx = 0; idx < 40; idx++) {
      const m = resolveTrackedLiveChildMotion25d(
        frozenState,
        {
          id: `child-evict-${idx}`,
          name: 'Sora',
          stage: 'child',
          schooling: 50,
          trait: 'Curious',
          anchorX: 10 + (idx % 5),
          anchorY: 10 + Math.floor(idx / 5),
          hasLivePos: true,
          liveActivityCode: (idx % 4) as 0 | 1 | 2 | 3,
        },
        idx * 0.1,
        0,
        false
      );
      if (!Number.isFinite(m.worldX) || !Number.isFinite(m.worldY)) allFinite = false;
    }
    check(allFinite, 'Bounded WeakMap tracker handles 40+ child IDs on Object.freeze(state) with 0 NaN & 0 mutation');
  }

  // =========================================================================
  // 5. Smooth Dawn (06:00) & Dusk (20:00) Transitions in computeLivingChildMotion25d
  // =========================================================================
  {
    const strictMaxStepPx = 0.14 * TILE_SIZE;
    const hoursPerTick = (0.05 / SECONDS_PER_DAY) * 24; // 0.01 hours per 0.05s tick

    // 5a. Continuous real-time sweep across dawn (5.50..6.50) & dusk (19.50..20.50)
    //     for ALL 4 growth stages, anchored right on worst-case Waypoint 2 (t0 = 18.0s)
    for (const stage of WAVE43_CHILD_GROWTH_STAGES) {
      for (const windowSpec of [
        { label: 'dawn-06:00', startHour: 5.5, endHour: 6.5 },
        { label: 'dusk-20:00', startHour: 19.5, endHour: 20.5 },
      ] as const) {
        let maxRealtimeStep = 0;
        let maxStaticTimeStep = 0;
        let nonFinite = false;

        const steps = Math.round((windowSpec.endHour - windowSpec.startHour) / hoursPerTick);
        let prevRT = computeLivingChildMotion25d(14, 14, 18.0, 0, stage, 60, false, {
          weather: 'clear',
          hour: windowSpec.startHour,
        });
        let prevStatic = computeLivingChildMotion25d(14, 14, 21.6, 0, stage, 60, false, {
          weather: 'clear',
          hour: windowSpec.startHour,
        });

        for (let k = 1; k <= steps; k++) {
          const h = windowSpec.startHour + k * hoursPerTick;
          const curRT = computeLivingChildMotion25d(14, 14, 18.0 + k * 0.05, 0, stage, 60, false, {
            weather: 'clear',
            hour: h,
          });
          const curStatic = computeLivingChildMotion25d(14, 14, 21.6, 0, stage, 60, false, {
            weather: 'clear',
            hour: h,
          });
          if (
            !Number.isFinite(curRT.worldX) ||
            !Number.isFinite(curRT.worldY) ||
            !Number.isFinite(curStatic.worldX) ||
            !Number.isFinite(curStatic.worldY)
          ) {
            nonFinite = true;
          }
          const dRT = Math.hypot(curRT.worldX - prevRT.worldX, curRT.worldY - prevRT.worldY);
          const dStatic = Math.hypot(
            curStatic.worldX - prevStatic.worldX,
            curStatic.worldY - prevStatic.worldY
          );
          if (dRT > maxRealtimeStep) maxRealtimeStep = dRT;
          if (dStatic > maxStaticTimeStep) maxStaticTimeStep = dStatic;
          prevRT = curRT;
          prevStatic = curStatic;
        }

        check(
          !nonFinite && maxRealtimeStep <= strictMaxStepPx && maxStaticTimeStep <= strictMaxStepPx,
          `computeLivingChildMotion25d ${windowSpec.label} (${stage}): 0 teleporting (rtMax=${maxRealtimeStep.toFixed(3)}px, staticMax=${maxStaticTimeStep.toFixed(3)}px <= ${strictMaxStepPx.toFixed(2)}px)`
        );
      }
    }

    // 5b. Exact boundary parity outside 0.5h windows & symmetric midpoint at 06:00 and 20:00
    const indoorRef = computeLivingChildMotion25d(12, 12, 19.0, 0.2, 'child', 60, false, true);
    const outdoorRef = computeLivingChildMotion25d(12, 12, 19.0, 0.2, 'child', 60, false, false);
    const preDawn = computeLivingChildMotion25d(12, 12, 19.0, 0.2, 'child', 60, false, {
      weather: 'clear',
      hour: 5.75,
    });
    const postDawn = computeLivingChildMotion25d(12, 12, 19.0, 0.2, 'child', 60, false, {
      weather: 'clear',
      hour: 6.25,
    });
    const exactDawn = computeLivingChildMotion25d(12, 12, 19.0, 0.2, 'child', 60, false, {
      weather: 'clear',
      hour: 6.0,
    });
    const preDusk = computeLivingChildMotion25d(12, 12, 19.0, 0.2, 'child', 60, false, {
      weather: 'clear',
      hour: 19.75,
    });
    const postDusk = computeLivingChildMotion25d(12, 12, 19.0, 0.2, 'child', 60, false, {
      weather: 'clear',
      hour: 20.25,
    });
    const exactDusk = computeLivingChildMotion25d(12, 12, 19.0, 0.2, 'child', 60, false, {
      weather: 'clear',
      hour: 20.0,
    });

    check(
      preDawn.worldX === indoorRef.worldX &&
        preDawn.worldY === indoorRef.worldY &&
        postDusk.worldX === indoorRef.worldX &&
        postDusk.worldY === indoorRef.worldY,
      'hour <= 5.75 and hour >= 20.25 match boolean indoorOnly=true bit-for-bit'
    );
    check(
      postDawn.worldX === outdoorRef.worldX &&
        postDawn.worldY === outdoorRef.worldY &&
        preDusk.worldX === outdoorRef.worldX &&
        preDusk.worldY === outdoorRef.worldY,
      'hour >= 6.25 and hour <= 19.75 match boolean indoorOnly=false bit-for-bit'
    );
    check(
      Math.abs(exactDawn.worldX - exactDusk.worldX) < 1e-6 &&
        Math.abs(exactDawn.worldY - exactDusk.worldY) < 1e-6 &&
        Math.hypot(exactDawn.worldX - indoorRef.worldX, exactDawn.worldY - indoorRef.worldY) > 1.0 &&
        Math.hypot(exactDawn.worldX - outdoorRef.worldX, exactDawn.worldY - outdoorRef.worldY) > 1.0,
      'Exact 06:00 and 20:00 sit symmetrically midway between indoor and outdoor waypoints'
    );
  }

  // =========================================================================
  // 6. Full renderGame End-to-End Integration, Parity, reducedMotion, 0 Math.random
  // =========================================================================
  {
    const state = makeCleanState(570210);
    (state as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      dynastyInnov: {
        v: 1,
        d: 18,
        c: [
          { id: 'live-sora', n: 'Sora', st: 1, sc: 64, x: 14.25, y: 12.15, ac: 3, dta: 4 },
          { id: 'live-mina', n: 'Mina', st: 2, sc: 88, x: 15.8, y: 13.4, ac: 1, dta: 2 },
        ],
      },
    };
    state.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };

    const lowState = structuredClone(state);
    lowState.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
    markGridDirty(lowState);

    const rmState = structuredClone(state);
    rmState.hudPrefs = { reducedMotion: true, lowPerf: false, noShake: false };
    markGridDirty(rmState);

    const beforeJson = JSON.stringify(state);
    const cam = { x: 14 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.0 };

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };

    try {
      const recA = createRecordingCanvas();
      const recB = createRecordingCanvas();
      const recLow = createRecordingCanvas();
      const recRm1 = createRecordingCanvas();
      const recRm2 = createRecordingCanvas();

      renderGame(recA.ctx, 960, 640, state, cam, [], { category: 'select' }, null);
      renderGame(recB.ctx, 960, 640, state, cam, [], { category: 'select' }, null);
      renderGame(recLow.ctx, 960, 640, lowState, cam, [], { category: 'select' }, null);

      drawLiveDynastyInnovFx(recRm1.ctx, rmState, 0, 32, 0, 32, 1.0, false, true);
      drawLiveDynastyInnovFx(recRm2.ctx, rmState, 0, 32, 0, 32, 27.5, false, true);

      check(
        recA.ops.join('|') === recB.ops.join('|') && recA.nanCount === 0 && recA.saveCount === recA.restoreCount,
        `Full renderGame with live-coord children achieves byte-for-byte deterministic parity (${recA.ops.length} ops, 0 NaN)`
      );
      check(
        hasNoSuite203Hex(recA),
        'Full renderGame with live-coord children has 0 Suite 203 guarded hex colors'
      );
      check(
        recA.texts.some((t) => t.includes('Sora · Child (4d)')) &&
          recA.texts.some((t) => t.includes('Mina · Apprentice (2d)')),
        'Full renderGame renders named 2.5D pills for live-coord children ("Sora · Child (4d)", "Mina · Apprentice (2d)")'
      );
      check(
        recLow.ops.length < recA.ops.length &&
          recLow.nanCount === 0 &&
          recLow.texts.some((t) => t.includes('Sora · Child (4d)')),
        `lowPerf reduces draw ops (${recLow.ops.length} < ${recA.ops.length}) while preserving named child pills`
      );
      check(
        recRm1.ops.join('|') === recRm2.ops.join('|') && recRm1.nanCount === 0,
        'reducedMotion keeps live-coord child rendering invariant across animTime'
      );
    } finally {
      Math.random = origRandom;
    }

    check(randomCalls === 0, `0 runtime RNG calls during full renderGame (got ${randomCalls})`);
    check(JSON.stringify(state) === beforeJson, 'Full renderGame with live-coord children performs 0 state mutation');
  }

  // =========================================================================
  // 7. Static Source Hygiene Audit on src/game/renderer.ts
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    check(!src.includes(forbiddenRng), 'src/game/renderer.ts contains 0 occurrences of forbidden RNG call');
    check(!src.includes(forbiddenBridge), 'src/game/renderer.ts contains 0 occurrences of forbidden bridge import');
    check(
      src.includes('resolveTrackedLiveChildMotion25d') && src.includes('resolveIndoorBlendWeightW57'),
      'Wave 57 live child tracker and dawn/dusk smoothstep blend helpers present in src/game/renderer.ts'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 57 Track 2 Smooth Kids 2.5D Renderer: ${assertions}/${assertions} assertions passed (exact live (x,y) without stacked patrol offset, <=0.14*TILE_SIZE continuous tracking & legacy jump glide, C1 smooth dawn/dusk 06:00 & 20:00 blend, named 2.5D sprites, 0 Math.random, 0 NaN, Suite 203 clean).`
    : `Wave 57 Track 2 Smooth Kids 2.5D Renderer: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 3).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave57SmoothKidsRenderer') ||
    process.argv[1].includes('w57_smooth_kids_renderer'));

if (isDirectRun) {
  const res = runWave57SmoothKidsRendererTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
