import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE43_CHILD_GROWTH_STAGES,
  WAVE46_CHILD_ACTIVITY_KINDS,
  WAVE48_ALL_PHYSICAL_STRUCTURE_IDS,
  WAVE48_CHILD_FRONTIER_NAMES,
  WAVE48_PHYSICAL_ALIEN_STRUCTURE_IDS,
  computeLivingChildMotion25d,
  drawChildSchoolingSprite25d,
  drawLiveDynastyInnovFx,
  drawPhysicalAlienStructure25d,
  drawSchoolDeskPlayroom25d,
  isWave48PhysicalStructureType,
  renderGame,
  resolveLiveDynastyInnovVisual,
  resolveRealChildNameW48,
} from '../src/game/renderer';
import type { GameState, StructureType } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  texts: string[];
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(): RecordedCanvas {
  const ops: string[] = [];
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
    translate: (...a: unknown[]) => record('translate', a),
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

const SUITE_203_GUARDED = ['#e11d48', '#dc2626', '#4338ca'] as const;

function hasNoSuite203Hex(rec: RecordedCanvas): boolean {
  for (const hex of SUITE_203_GUARDED) {
    if (rec.fillStyles.has(hex) || rec.strokeStyles.has(hex)) return false;
  }
  return true;
}

function makeCleanGrassState(seed = 480301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Starlight Academy',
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
  state.gameTime = 420.5;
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
  markGridDirty(state);
  return state;
}

function placeStructure(state: GameState, x: number, y: number, type: StructureType): void {
  const maxHp = STRUCTURES[type]?.maxHp ?? 200;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
}

export function runWave48RendererSmoothKidsAlienTests(): {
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
  // 1. P0 Zero-Teleport Continuity Proof across 720 steps (t = 0..36s, dt = 0.05s)
  // =========================================================================
  {
    const dt = 0.05;
    const steps = 720; // full 36.0s closed patrol loop
    const strictMaxStep = 0.14 * TILE_SIZE;
    const hardMaxStep = 0.15 * TILE_SIZE;

    for (const stage of WAVE43_CHILD_GROWTH_STAGES) {
      for (const indoorOnly of [false, true] as const) {
        let maxJump = 0;
        let totalTravel = 0;
        let maxDistFromAnchor = 0;
        let sawMoving = false;
        let sawDwelling = false;
        let nonFinite = false;
        const anchorPxX = (14 + 0.5) * TILE_SIZE;
        const anchorPxY = (14 + 0.5) * TILE_SIZE;

        let prev = computeLivingChildMotion25d(14, 14, 0, 0.37, stage, 60, false, indoorOnly);
        for (let k = 1; k <= steps; k++) {
          const t = k * dt;
          const cur = computeLivingChildMotion25d(14, 14, t, 0.37, stage, 60, false, indoorOnly);
          if (
            !Number.isFinite(cur.worldX) ||
            !Number.isFinite(cur.worldY) ||
            !Number.isFinite(cur.stridePhase) ||
            !Number.isFinite(cur.strideAmp) ||
            !Number.isFinite(cur.bob)
          ) {
            nonFinite = true;
          }
          const stepDist = Math.hypot(cur.worldX - prev.worldX, cur.worldY - prev.worldY);
          if (stepDist > maxJump) maxJump = stepDist;
          totalTravel += stepDist;
          const dAnchor = Math.hypot(cur.worldX - anchorPxX, cur.worldY - anchorPxY);
          if (dAnchor > maxDistFromAnchor) maxDistFromAnchor = dAnchor;
          if (cur.isMoving) sawMoving = true;
          else sawDwelling = true;
          prev = cur;
        }

        // Verify wrap closure back to t=0 is also zero-teleport
        const wrapStart = computeLivingChildMotion25d(14, 14, 0, 0.37, stage, 60, false, indoorOnly);
        const wrapEnd = computeLivingChildMotion25d(14, 14, 36.0, 0.37, stage, 60, false, indoorOnly);
        const wrapGap = Math.hypot(wrapEnd.worldX - wrapStart.worldX, wrapEnd.worldY - wrapStart.worldY);

        check(
          !nonFinite && maxJump <= strictMaxStep && maxJump < hardMaxStep && wrapGap < 0.01,
          `C1-smooth 36s patrol (${stage}, indoor=${indoorOnly}): maxJump=${maxJump.toFixed(3)}px <= ${strictMaxStep.toFixed(2)}px, wrapGap=${wrapGap.toFixed(4)}px`
        );
        check(
          totalTravel > TILE_SIZE * 1.1 && sawMoving && sawDwelling,
          `Living patrol (${stage}, indoor=${indoorOnly}) visibly walks & gently dwells (travel=${totalTravel.toFixed(1)}px)`
        );
        if (indoorOnly) {
          check(
            maxDistFromAnchor < 0.9 * TILE_SIZE,
            `Indoor-only patrol (${stage}) stays snugly inside schoolhouse playroom (${(maxDistFromAnchor / TILE_SIZE).toFixed(2)} tiles)`
          );
        } else if (stage !== 'infant') {
          check(
            maxDistFromAnchor > 1.35 * TILE_SIZE,
            `Clear-day patrol (${stage}) ventures smoothly out to courtyard play (${(maxDistFromAnchor / TILE_SIZE).toFixed(2)} tiles)`
          );
        }
      }
    }

    // Weather & Night env object support (rain/storm/night -> indoor playroom, clear noon -> courtyard)
    const sampleMaxRadius = (env: { weather?: string; hour?: number }) => {
      const ax = (10 + 0.5) * TILE_SIZE;
      const ay = (10 + 0.5) * TILE_SIZE;
      let maxR = 0;
      for (let t = 0; t < 36; t += 0.5) {
        const m = computeLivingChildMotion25d(10, 10, t, 0, 'child', 55, false, env);
        const r = Math.hypot(m.worldX - ax, m.worldY - ay);
        if (r > maxR) maxR = r;
      }
      return maxR;
    };
    const clearRadius = sampleMaxRadius({ weather: 'clear', hour: 13 });
    const rainRadius = sampleMaxRadius({ weather: 'rain', hour: 13 });
    const stormRadius = sampleMaxRadius({ weather: 'storm', hour: 13 });
    const nightRadius = sampleMaxRadius({ weather: 'clear', hour: 22 });
    check(
      rainRadius < 0.9 * TILE_SIZE && stormRadius < 0.9 * TILE_SIZE && nightRadius < 0.9 * TILE_SIZE,
      `Rain/storm/night keep children smoothly walking indoors near school_desk (${(rainRadius / TILE_SIZE).toFixed(2)}, ${(stormRadius / TILE_SIZE).toFixed(2)}, ${(nightRadius / TILE_SIZE).toFixed(2)} tiles)`
    );
    check(
      clearRadius > rainRadius + 0.6 * TILE_SIZE,
      `Clear daytime expands smoothly to outdoor courtyard play (${(clearRadius / TILE_SIZE).toFixed(2)} > ${(rainRadius / TILE_SIZE).toFixed(2)} tiles)`
    );

    // Non-finite inputs guarded cleanly
    const nanMotion = computeLivingChildMotion25d(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN, Number.NaN);
    check(
      Number.isFinite(nanMotion.worldX) && Number.isFinite(nanMotion.worldY),
      'computeLivingChildMotion25d sanitizes non-finite anchor/time inputs'
    );
  }

  // =========================================================================
  // 2. Schoolhouse Anchor Priority, Sibling Graduation Invariance & Name-from-Birth
  // =========================================================================
  {
    const state = makeCleanGrassState(480302);
    placeStructure(state, 8, 8, 'table');
    placeStructure(state, 10, 9, 'hearth_cafe');
    placeStructure(state, 12, 10, 'research_bench');
    placeStructure(state, 15, 14, 'bed');
    placeStructure(state, 20, 17, 'school_desk');
    markGridDirty(state);

    (state as unknown as Record<string, unknown>).dynastyInnov = {
      unlocked: true,
      children: [
        { id: 'dyn-child-alpha', name: '', stage: 'infant', schooling: 12, daysToAdult: 10 },
        { id: 'dyn-child-beta', name: 'Apprentice 1', stage: 'child', schooling: 58, daysToAdult: 4 },
        { id: 'dyn-child-gamma', name: 'Sora', stage: 'apprentice', schooling: 84, daysToAdult: 2 },
      ],
    };

    const resolvedBefore = resolveLiveDynastyInnovVisual(state);
    check(
      resolvedBefore !== null && resolvedBefore.children.length === 3,
      'resolveLiveDynastyInnovVisual resolves all 3 living children'
    );

    if (resolvedBefore) {
      for (const ch of resolvedBefore.children) {
        const distToDesk = Math.hypot(ch.anchorX - 20, ch.anchorY - 17);
        const distToTable = Math.hypot(ch.anchorX - 8, ch.anchorY - 8);
        check(
          distToDesk < 2.2 && distToDesk < distToTable,
          `Child ${ch.name} (${ch.id}) anchors at school_desk (20,17), not old table (8,8) [dist=${distToDesk.toFixed(2)}]`
        );
      }

      // Real frontier names guaranteed from birth (empty & "Apprentice 1" replaced; "Sora" kept)
      const alpha = resolvedBefore.children[0];
      const beta = resolvedBefore.children[1];
      const gamma = resolvedBefore.children[2];
      check(
        WAVE48_CHILD_FRONTIER_NAMES.includes(alpha.name),
        `Empty newborn name deterministically resolves to real frontier name (${alpha.name})`
      );
      check(
        WAVE48_CHILD_FRONTIER_NAMES.includes(beta.name) && beta.name !== 'Apprentice 1',
        `Generic placeholder "Apprentice 1" replaced with real frontier name (${beta.name})`
      );
      check(gamma.name === 'Sora', `Explicit frontier name "Sora" preserved cleanly (${gamma.name})`);

      // Sibling graduation stability: removing alpha must NOT shift beta or gamma anchors or phaseOffset!
      (state as unknown as Record<string, unknown>).dynastyInnov = {
        unlocked: true,
        children: [
          { id: 'dyn-child-beta', name: 'Apprentice 1', stage: 'child', schooling: 58, daysToAdult: 4 },
          { id: 'dyn-child-gamma', name: 'Sora', stage: 'apprentice', schooling: 84, daysToAdult: 2 },
        ],
      };
      const resolvedAfter = resolveLiveDynastyInnovVisual(state);
      check(
        resolvedAfter !== null &&
          resolvedAfter.children.length === 2 &&
          resolvedAfter.children[0].anchorX === beta.anchorX &&
          resolvedAfter.children[0].anchorY === beta.anchorY &&
          resolvedAfter.children[0].phaseOffset === beta.phaseOffset &&
          resolvedAfter.children[0].name === beta.name,
        'Sibling beta keeps identical anchorX, anchorY, phaseOffset & name after sibling alpha graduates'
      );
      check(
        resolvedAfter !== null &&
          resolvedAfter.children[1].anchorX === gamma.anchorX &&
          resolvedAfter.children[1].anchorY === gamma.anchorY &&
          resolvedAfter.children[1].phaseOffset === gamma.phaseOffset &&
          resolvedAfter.children[1].name === gamma.name,
        'Sibling gamma keeps identical anchorX, anchorY, phaseOffset & name after sibling alpha graduates'
      );
    }

    // Direct resolveRealChildNameW48 checks
    check(resolveRealChildNameW48('Mina', 'c-1') === 'Mina', 'resolveRealChildNameW48 preserves Mina');
    check(
      resolveRealChildNameW48('Child 2', 'c-2') !== 'Child 2' &&
        WAVE48_CHILD_FRONTIER_NAMES.includes(resolveRealChildNameW48('Child 2', 'c-2')),
      'resolveRealChildNameW48 replaces generic "Child 2" with real frontier name'
    );
    check(
      resolveRealChildNameW48(undefined, 'c-9') === resolveRealChildNameW48(undefined, 'c-9'),
      'resolveRealChildNameW48 fallback is strictly deterministic by child.id'
    );
  }

  // =========================================================================
  // 3. Named Overhead Pill Badge & Walking Sprite Proof (`drawChildSchoolingSprite25d`)
  // =========================================================================
  {
    const sampleNames = ['Sora', 'Mina', 'Taro', 'Lina'] as const;
    for (let i = 0; i < WAVE43_CHILD_GROWTH_STAGES.length; i++) {
      const stage = WAVE43_CHILD_GROWTH_STAGES[i];
      const name = sampleNames[i];
      const activity = WAVE46_CHILD_ACTIVITY_KINDS[i];
      const days = stage === 'infant' ? 10 : stage === 'child' ? 4 : stage === 'apprentice' ? 2 : 1;
      const expectedStageLabel =
        stage === 'infant'
          ? 'Infant'
          : stage === 'child'
            ? 'Child'
            : stage === 'apprentice'
              ? 'Apprentice'
              : 'Youth';
      const expectedPill = `${name} · ${expectedStageLabel} (${days}d)`;

      const full = createRecordingCanvas();
      const low = createRecordingCanvas();
      drawChildSchoolingSprite25d(full.ctx, 240, 220, {
        name,
        stage,
        schooling: 66,
        time: 4.5,
        activity,
        daysToAdult: days,
        stridePhase: 1.7,
        strideAmp: 0.9,
        isMoving: activity !== 'study_desk',
        facing: 1,
        lowPerf: false,
        reducedMotion: false,
      });
      drawChildSchoolingSprite25d(low.ctx, 240, 220, {
        name,
        stage,
        schooling: 66,
        time: 4.5,
        activity,
        daysToAdult: days,
        stridePhase: 1.7,
        strideAmp: 0.9,
        isMoving: activity !== 'study_desk',
        facing: 1,
        lowPerf: true,
        reducedMotion: false,
      });

      check(
        full.texts.includes(expectedPill),
        `drawChildSchoolingSprite25d renders named pill "${expectedPill}" via fillText (got ${JSON.stringify(full.texts)})`
      );
      check(
        full.nanCount === 0 && full.saveCount === full.restoreCount && hasNoSuite203Hex(full),
        `Named child sprite (${name}/${stage}) renders with 0 NaN, balanced save/restore, 0 Suite 203 hexes`
      );
      check(
        low.ops.length < full.ops.length && low.texts.includes(expectedPill),
        `Named child sprite (${name}/${stage}) keeps name pill while culling secondary detail in lowPerf`
      );
    }

    // Even if name is omitted or generic, drawChildSchoolingSprite25d NEVER draws a nameless badge!
    const fallbackRec = createRecordingCanvas();
    drawChildSchoolingSprite25d(fallbackRec.ctx, 180, 180, {
      name: 'Apprentice 1',
      stage: 'child',
      daysToAdult: 5,
      activity: 'courtyard_play',
    });
    const drawnLabel = fallbackRec.texts[0] ?? '';
    check(
      WAVE48_CHILD_FRONTIER_NAMES.some((n) => drawnLabel.startsWith(`${n} · Child (5d)`)),
      `Unnamed/generic child badge resolves to real frontier name (got "${drawnLabel}")`
    );

    // Walking away from study_desk does not drag desk; dwelling at study_desk renders desk + lantern
    const dwellingRec = createRecordingCanvas();
    const walkingRec = createRecordingCanvas();
    drawChildSchoolingSprite25d(dwellingRec.ctx, 200, 200, {
      name: 'Sora',
      stage: 'child',
      activity: 'study_desk',
      isMoving: false,
    });
    drawChildSchoolingSprite25d(walkingRec.ctx, 200, 200, {
      name: 'Sora',
      stage: 'child',
      activity: 'study_desk',
      isMoving: true,
      strideAmp: 0.9,
      stridePhase: 1.4,
    });
    check(
      dwellingRec.ops.length > walkingRec.ops.length,
      `Dwelling at study_desk draws wooden mentor desk (${dwellingRec.ops.length} > ${walkingRec.ops.length} walking ops)`
    );
  }

  // =========================================================================
  // 4. All 10 New Physical Alien & Schoolhouse Structures — Standalone 2.5D Proof
  // =========================================================================
  {
    check(
      WAVE48_ALL_PHYSICAL_STRUCTURE_IDS.length === 10 &&
        WAVE48_PHYSICAL_ALIEN_STRUCTURE_IDS.length === 9,
      'Exactly 10 Wave 48 physical structures exported (9 alien + school_desk)'
    );

    const uniqueTraces = new Set<string>();
    for (const structId of WAVE48_ALL_PHYSICAL_STRUCTURE_IDS) {
      check(
        isWave48PhysicalStructureType(structId) && Boolean(STRUCTURES[structId]),
        `Structure "${structId}" recognized by renderer guard and defined in STRUCTURES`
      );

      const fullA = createRecordingCanvas();
      const fullB = createRecordingCanvas();
      const low = createRecordingCanvas();
      const rmA = createRecordingCanvas();
      const rmB = createRecordingCanvas();
      const frameT2 = createRecordingCanvas();

      drawPhysicalAlienStructure25d(fullA.ctx, structId, 160, 160, {
        powered: true,
        time: 2.4,
        lowPerf: false,
        reducedMotion: false,
        tileX: 4,
        tileY: 4,
      });
      drawPhysicalAlienStructure25d(fullB.ctx, structId, 160, 160, {
        powered: true,
        time: 2.4,
        lowPerf: false,
        reducedMotion: false,
        tileX: 4,
        tileY: 4,
      });
      drawPhysicalAlienStructure25d(low.ctx, structId, 160, 160, {
        powered: true,
        time: 2.4,
        lowPerf: true,
        reducedMotion: false,
        tileX: 4,
        tileY: 4,
      });
      drawPhysicalAlienStructure25d(rmA.ctx, structId, 160, 160, {
        powered: true,
        time: 1.0,
        lowPerf: false,
        reducedMotion: true,
        tileX: 4,
        tileY: 4,
      });
      drawPhysicalAlienStructure25d(rmB.ctx, structId, 160, 160, {
        powered: true,
        time: 19.5,
        lowPerf: false,
        reducedMotion: true,
        tileX: 4,
        tileY: 4,
      });
      drawPhysicalAlienStructure25d(frameT2.ctx, structId, 160, 160, {
        powered: true,
        time: 6.1,
        lowPerf: false,
        reducedMotion: false,
        tileX: 4,
        tileY: 4,
      });

      const traceA = fullA.ops.join('|');
      uniqueTraces.add(traceA);

      check(
        fullA.ops.length >= 25 && fullA.nanCount === 0 && fullA.saveCount === fullA.restoreCount && fullA.saveCount > 0,
        `Structure "${structId}" emits rich 2.5D primitives (${fullA.ops.length} ops), 0 NaN, balanced save/restore`
      );
      check(
        traceA === fullB.ops.join('|'),
        `Structure "${structId}" achieves byte-for-byte deterministic render parity`
      );
      check(
        hasNoSuite203Hex(fullA),
        `Structure "${structId}" uses 0 Suite 203 guarded hex colors`
      );
      check(
        low.ops.length > 0 && low.ops.length < fullA.ops.length && low.nanCount === 0,
        `Structure "${structId}" culls secondary detail in lowPerf (${low.ops.length} < ${fullA.ops.length})`
      );
      check(
        rmA.ops.join('|') === rmB.ops.join('|') && rmA.nanCount === 0,
        `Structure "${structId}" honors reducedMotion stability across time`
      );
      check(
        traceA !== frameT2.ops.join('|'),
        `Structure "${structId}" animates smoothly across frames when reducedMotion=false`
      );
    }

    check(
      uniqueTraces.size === 10,
      `All 10 physical structures render 10 distinct volumetric 2.5D silhouettes (${uniqueTraces.size}/10 unique)`
    );

    // Direct drawSchoolDeskPlayroom25d & bio_alloy_wall neighbor connection & NaN guards
    const deskDirect = createRecordingCanvas();
    drawSchoolDeskPlayroom25d(deskDirect.ctx, 120, 120, { time: 3.0, tileX: 3, tileY: 3 });
    check(
      deskDirect.ops.length >= 60 && deskDirect.nanCount === 0 && hasNoSuite203Hex(deskDirect),
      `drawSchoolDeskPlayroom25d renders full desk, chalkboard, books, play blocks & rug (${deskDirect.ops.length} ops)`
    );

    const wallSolo = createRecordingCanvas();
    const wallConn = createRecordingCanvas();
    drawPhysicalAlienStructure25d(wallSolo.ctx, 'bio_alloy_wall', 120, 120, { time: 2.0 });
    drawPhysicalAlienStructure25d(wallConn.ctx, 'bio_alloy_wall', 120, 120, {
      time: 2.0,
      neighbors: { n: true, s: true, e: true, w: false },
    });
    check(
      wallSolo.ops.join('|') !== wallConn.ops.join('|') && wallConn.nanCount === 0,
      'bio_alloy_wall adapts beveled organic-alloy geometry seamlessly to adjacent walls'
    );

    const nanGuard = createRecordingCanvas();
    drawPhysicalAlienStructure25d(nanGuard.ctx, 'xeno_lab', Number.NaN, 120);
    drawSchoolDeskPlayroom25d(nanGuard.ctx, 120, Number.POSITIVE_INFINITY);
    check(
      nanGuard.ops.length === 0 && nanGuard.nanCount === 0,
      'Non-finite coordinates safely emit 0 ops and 0 NaN'
    );
  }

  // =========================================================================
  // 5. Full renderGame End-to-End Integration (All 10 Structures + Named Smooth Kids)
  // =========================================================================
  {
    const baseState = makeCleanGrassState(480310);
    const liveState = makeCleanGrassState(480310);

    // Place all 10 new physical structures in a clean visible plaza around (10..19, 10..14)
    const placements: ReadonlyArray<readonly [number, number, StructureType]> = [
      [10, 10, 'xeno_lab'],
      [12, 10, 'xeno_forge'],
      [14, 10, 'android_cradle'],
      [16, 10, 'synth_kitchen'],
      [18, 10, 'zero_point_gen'],
      [10, 13, 'bio_alloy_wall'],
      [11, 13, 'bio_alloy_wall'],
      [13, 13, 'dream_dome'],
      [15, 13, 'grav_pad'],
      [17, 13, 'phase_gate'],
      [14, 12, 'school_desk'],
    ];
    for (const [tx, ty, st] of placements) {
      placeStructure(liveState, tx, ty, st);
    }
    (liveState as unknown as Record<string, unknown>).dynastyInnov = {
      unlocked: true,
      children: [
        { id: 'kid-sora', name: 'Sora', stage: 'child', schooling: 64, daysToAdult: 4 },
        { id: 'kid-mina', name: 'Mina', stage: 'apprentice', schooling: 88, daysToAdult: 2 },
        { id: 'kid-newborn', name: '', stage: 'infant', schooling: 10, daysToAdult: 10 },
      ],
    };
    liveState.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
    markGridDirty(liveState);

    const lowState = structuredClone(liveState);
    lowState.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
    markGridDirty(lowState);

    const stormState = makeCleanGrassState(480311);
    placeStructure(stormState, 14, 12, 'school_desk');
    stormState.weather = { type: 'storm', endsAt: 1e6 };
    (stormState as unknown as Record<string, unknown>).dynastyInnov = {
      unlocked: true,
      children: [{ id: 'kid-sora', name: 'Sora', stage: 'child', schooling: 64, daysToAdult: 4 }],
    };
    markGridDirty(stormState);

    const beforeJson = JSON.stringify(liveState);
    const cam = { x: 14 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.0 };

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };

    try {
      const baseRec = createRecordingCanvas();
      const liveA = createRecordingCanvas();
      const liveB = createRecordingCanvas();
      const liveLow = createRecordingCanvas();

      renderGame(baseRec.ctx, 960, 640, baseState, cam, [], { category: 'select' }, null);
      renderGame(liveA.ctx, 960, 640, liveState, cam, [], { category: 'select' }, null);
      renderGame(liveB.ctx, 960, 640, liveState, cam, [], { category: 'select' }, null);
      renderGame(liveLow.ctx, 960, 640, lowState, cam, [], { category: 'select' }, null);

      check(
        liveA.ops.length > baseRec.ops.length + 500,
        `renderGame renders all 10 physical structures + 3 named smooth children (+${liveA.ops.length - baseRec.ops.length} ops)`
      );
      check(
        liveA.ops.length === liveB.ops.length && liveA.ops.join('|') === liveB.ops.join('|'),
        `Full renderGame with all 10 structures + smooth kids has byte-for-byte deterministic parity (${liveA.ops.length} ops)`
      );
      check(
        liveA.nanCount === 0 && liveA.saveCount === liveA.restoreCount && hasNoSuite203Hex(liveA),
        'Full renderGame has 0 NaN, balanced save/restore, and 0 Suite 203 guarded hex colors'
      );
      check(
        liveA.texts.some((t) => t.includes('Sora · Child (4d)')) &&
          liveA.texts.some((t) => t.includes('Mina · Apprentice (2d)')),
        'Full renderGame renders named child badges ("Sora · Child (4d)" and "Mina · Apprentice (2d)")'
      );
      check(
        liveLow.ops.length < liveA.ops.length && liveLow.nanCount === 0 && liveLow.saveCount === liveLow.restoreCount,
        `Full renderGame lowPerf reduces draw ops cleanly (${liveLow.ops.length} < ${liveA.ops.length})`
      );

      // Storm weather live FX check
      const stormRec = createRecordingCanvas();
      drawLiveDynastyInnovFx(stormRec.ctx, stormState, 0, 32, 0, 32, 22.0, false, false);
      check(
        stormRec.nanCount === 0 &&
          stormRec.saveCount === stormRec.restoreCount &&
          stormRec.texts.some((t) => t.includes('Sora · Child (4d)')),
        'drawLiveDynastyInnovFx renders Sora indoors cleanly during storm weather'
      );
    } finally {
      Math.random = origRandom;
    }

    check(randomCalls === 0, `0 runtime RNG calls during full Wave 48 renderGame (got ${randomCalls})`);
    check(
      JSON.stringify(liveState) === beforeJson,
      'renderGame with all 10 structures + smooth children performs 0 state mutation'
    );
  }

  // =========================================================================
  // 6. Strict Renderer Source Hygiene Audit (path.resolve, ZERO fileURLToPath)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const marker43 =
      '// Wave 43 Track 3 — 2.5D Wedding Pavilion Garlands, Children/Schooling & Innovation Hologram FX';
    const marker48 = '// Wave 48 Track 3: Full 2.5D Volumetric Art for All 10 Physical Alien &';
    const idx43 = src.indexOf(marker43);
    const idx48 = src.indexOf(marker48);
    const chunk43Plus = idx43 > 0 ? src.slice(idx43) : '';
    const chunk48 = idx48 > 0 ? src.slice(idx48) : '';

    check(idx48 > idx43 && idx43 > 0, 'Wave 48 Track 3 renderer section marker present after Wave 43');
    check(!src.includes(forbiddenBridge), 'src/game/renderer.ts has 0 occurrences of forbidden bridge token');
    check(!chunk43Plus.includes(forbiddenRng), 'Wave 43-48 renderer code has 0 occurrences of forbidden RNG call');
    check(
      !chunk48.toLowerCase().includes(SUITE_203_GUARDED[0]) &&
        !chunk48.toLowerCase().includes(SUITE_203_GUARDED[1]) &&
        !chunk48.toLowerCase().includes(SUITE_203_GUARDED[2]),
      'Wave 48 Track 3 renderer code has 0 Suite 203 guarded hex colors'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 48 Track 3 Renderer Smooth Kids & 10 Physical Alien/Schoolhouse 2.5D Structures: ${assertions}/${assertions} assertions passed (0 teleports across 720 steps, named badges from birth, school_desk anchor, 10 distinct 2.5D structures).`
    : `Wave 48 Track 3 Renderer Smooth Kids & 10 Physical Alien/Schoolhouse 2.5D Structures: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 3).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave48RendererSmoothKidsAlien') ||
    process.argv[1].includes('w48_renderer'));

if (isDirectRun) {
  const res = runWave48RendererSmoothKidsAlienTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
