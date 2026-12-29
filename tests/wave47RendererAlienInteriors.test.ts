import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE47_ALIEN_STRUCTURE_IDS,
  WAVE47_ALIEN_WEAPON_IDS,
  WAVE47_ORGANIZED_ROOM_PROP_KINDS,
  drawAlienAscensionStructures25d,
  drawAlienWeaponFx25d,
  drawAntiGravSkimmerPad25d,
  drawArmoryVaultProp25d,
  drawBioAlloyWallTrim25d,
  drawFurnishedBedroomProp25d,
  drawGranaryFreezerProp25d,
  drawHolographicDreamDome25d,
  drawMaterialsWarehouseProp25d,
  drawOrganizedRoomProps25d,
  drawPhaseGateTeleporter25d,
  drawWave36StructTempSprite,
  drawXenoAndroidOverlay25d,
  drawZeroPointGenerator25d,
  renderGame,
  resolveColonistAlienWeaponVisual,
  resolveColonistXenoAndroidVisual,
  resolveLiveAlienAscensionVisual,
} from '../src/game/renderer';
import type { GameState, Pawn, StructureType } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(): RecordedCanvas {
  const ops: string[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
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
    fillText: (text: string, ...a: unknown[]) => record('fillText', [text, ...a]),
    strokeText: (text: string, ...a: unknown[]) => record('strokeText', [text, ...a]),
    measureText: (text: string) => ({ width: String(text).length * 6.2 }),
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

function makeCleanState(seed = 4701): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Starlight Citadel',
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
  state.day = 18;
  state.hour = 14;
  state.gameTime = 240.0;
  state.resources = {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
    component: 0,
  };
  state.weaponStash = {};
  state.helmetStash = [];
  state.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [], tools: [] };
  markGridDirty(state);
  return state;
}

function putStruct(state: GameState, x: number, y: number, type: StructureType) {
  const maxHp = STRUCTURES[type].maxHp;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
}

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wallType: 'wood_wall' | 'stone_wall' = 'stone_wall'
) {
  const doorX = x0 + Math.floor(w / 2);
  const doorY = y0 + h - 1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const border = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (border) {
        putStruct(state, x, y, x === doorX && y === doorY ? 'door' : wallType);
      } else {
        state.tiles[y][x].terrain = wallType === 'stone_wall' ? 'stone_floor' : 'wood_floor';
      }
    }
  }
}

export function runWave47RendererAlienInteriorsTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`  [FAIL] ${label}`);
    }
  };

  // =========================================================================
  // 1. Passive Alien Ascension State Resolver (compact, mirror, full, empty)
  // =========================================================================
  {
    const empty = makeCleanState(4701);
    const snapBefore = JSON.stringify({
      day: empty.day,
      resources: empty.resources,
      pawns: empty.pawns.map((p) => p.id),
    });

    check(
      resolveLiveAlienAscensionVisual(empty) === null,
      'resolveLiveAlienAscensionVisual returns null on clean state without alienAscension'
    );
    check(
      WAVE47_ALIEN_STRUCTURE_IDS.length === 5 &&
        WAVE47_ALIEN_WEAPON_IDS.length === 3 &&
        WAVE47_ORGANIZED_ROOM_PROP_KINDS.length === 4,
      'Wave 47 exported structure, weapon, and room prop catalogs have expected sizes'
    );

    const inactiveDraw = createRecordingCanvas();
    drawAlienAscensionStructures25d(inactiveDraw.ctx, empty, 0, 32, 0, 32, 5.0, true, false, false);
    check(
      inactiveDraw.ops.length === 0,
      'drawAlienAscensionStructures25d emits strictly 0 draw calls when inactive'
    );

    const firstColonist = empty.pawns.find((p) => p.faction === 'colony') as Pawn;
    check(
      resolveColonistXenoAndroidVisual(empty, firstColonist) === null &&
        resolveColonistAlienWeaponVisual(empty, firstColonist) === null,
      'Colonist android & alien weapon resolvers return null when alien ascension is inactive'
    );

    // Compact wrapped envelope under state.livingExpansion.alienAscension
    const compactEnvelope = {
      v: 1,
      d: 20,
      p: {
        v: 1,
        s: 4701,
        d: 20,
        sv: [2, 2, 1, 1],
        u: [0, 3, 4, 5, 6, 8, 11, 12],
        ad: null,
        eq: [1, 1, 1, 1],
        an: [[firstColonist.id, firstColonist.name, 17, 0, 6]],
        tr: [1, 1, 0],
        cv: [1, 0, 0, 1, 1, 0],
      },
    };
    (empty as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      alienAscension: compactEnvelope,
    };

    const resolvedCompact = resolveLiveAlienAscensionVisual(empty);
    check(
      resolvedCompact !== null &&
        resolvedCompact.androids.length === 1 &&
        resolvedCompact.androids[0].colonistId === firstColonist.id &&
        resolvedCompact.androids[0].stance === 'revered',
      'resolveLiveAlienAscensionVisual decodes compact wrapped Xeno-Androids accurately'
    );
    check(
      resolvedCompact !== null &&
        resolvedCompact.structures.holographic_dream_dome === 1 &&
        resolvedCompact.structures.anti_grav_skimmer === 1 &&
        resolvedCompact.structures.phase_gate_teleporter === 1 &&
        resolvedCompact.structures.zero_point_generator === 1 &&
        resolvedCompact.structures.bio_alloy_wall === 1,
      'resolveLiveAlienAscensionVisual decodes all 5 built alien structures from compact envelope'
    );
    check(
      resolvedCompact !== null &&
        resolvedCompact.weapons.phase_lance_rifle === 1 &&
        resolvedCompact.weapons.singularity_arc_cannon === 1 &&
        resolvedCompact.weapons.plasma_edge_glaive === 1 &&
        resolvedCompact.exoArmorCount === 1,
      'resolveLiveAlienAscensionVisual decodes forged alien weapons & exo-armor from compact envelope'
    );

    const androidVisual = resolveColonistXenoAndroidVisual(empty, firstColonist);
    check(
      androidVisual !== null && androidVisual.stance === 'revered' && androidVisual.hasExoArmor,
      'resolveColonistXenoAndroidVisual matches ascended colonist & exo-armor state'
    );
    const nonAndroid = empty.pawns.find((p) => p.faction === 'colony' && p.id !== firstColonist.id);
    if (nonAndroid) {
      check(
        resolveColonistXenoAndroidVisual(empty, nonAndroid) === null,
        'resolveColonistXenoAndroidVisual returns null for non-ascended colonist'
      );
    }

    const assignedWeapon = resolveColonistAlienWeaponVisual(empty, firstColonist);
    check(
      assignedWeapon === 'singularity_arc_cannon',
      'resolveColonistAlienWeaponVisual prioritizes ascended Xeno-Android for top forged alien weapon'
    );

    // Mirror state.wave46AlienAscension with JSON-string payload
    const mirrorState = makeCleanState(4702);
    (mirrorState as unknown as Record<string, unknown>).wave46AlienAscension = {
      v: 1,
      d: 22,
      p: JSON.stringify(compactEnvelope.p),
    };
    const resolvedMirror = resolveLiveAlienAscensionVisual(mirrorState);
    check(
      resolvedMirror !== null && resolvedMirror.structures.zero_point_generator === 1,
      'resolveLiveAlienAscensionVisual decodes state.wave46AlienAscension mirror with stringified p'
    );

    // Full object state format
    const fullState = makeCleanState(4703);
    (fullState as unknown as Record<string, unknown>).wave46AlienAscension = {
      day: 24,
      androids: [{ colonistId: 'c9', colonistName: 'Aria', ideoligionStance: 'celebrated' }],
      craftedEquipment: {
        phase_lance_rifle: 2,
        singularity_arc_cannon: 0,
        plasma_edge_glaive: 1,
        adaptive_phase_exo_armor: 1,
      },
      builtTransports: { anti_grav_skimmer: 1, phase_gate_teleporter: 1 },
      builtCivics: { holographic_dream_dome: 1, zero_point_generator: 1, bio_alloy_wall: 1 },
    };
    const resolvedFull = resolveLiveAlienAscensionVisual(fullState);
    check(
      resolvedFull !== null &&
        resolvedFull.androids.length === 1 &&
        resolvedFull.weapons.phase_lance_rifle === 2 &&
        resolvedFull.structures.phase_gate_teleporter === 1,
      'resolveLiveAlienAscensionVisual decodes full AlienTechAscensionState payloads'
    );

    check(
      JSON.stringify({
        day: empty.day,
        resources: empty.resources,
        pawns: empty.pawns.map((p) => p.id),
      }) === snapBefore,
      'Passive alien visual resolvers cause strictly zero GameState mutation'
    );
  }

  // =========================================================================
  // 2. 2.5D Xeno-Android Overlay & Alien Weapons FX
  // =========================================================================
  {
    const fullA = createRecordingCanvas();
    const fullB = createRecordingCanvas();
    const fullLater = createRecordingCanvas();
    const exoRec = createRecordingCanvas();
    const lowRec = createRecordingCanvas();
    const rmA = createRecordingCanvas();
    const rmB = createRecordingCanvas();

    drawXenoAndroidOverlay25d(fullA.ctx, { bob: -0.8, time: 1.5, lowPerf: false, reducedMotion: false });
    drawXenoAndroidOverlay25d(fullB.ctx, { bob: -0.8, time: 1.5, lowPerf: false, reducedMotion: false });
    drawXenoAndroidOverlay25d(fullLater.ctx, { bob: -0.8, time: 2.8, lowPerf: false, reducedMotion: false });
    drawXenoAndroidOverlay25d(exoRec.ctx, { bob: -0.8, time: 1.5, lowPerf: false, hasExoArmor: true });
    drawXenoAndroidOverlay25d(lowRec.ctx, { bob: -0.8, time: 1.5, lowPerf: true, reducedMotion: false });
    drawXenoAndroidOverlay25d(rmA.ctx, { bob: -0.8, time: 1.0, reducedMotion: true });
    drawXenoAndroidOverlay25d(rmB.ctx, { bob: -0.8, time: 19.0, reducedMotion: true });

    check(
      fullA.ops.length > 50 && fullA.ops.join('|') === fullB.ops.join('|'),
      `drawXenoAndroidOverlay25d renders deterministically (${fullA.ops.length} ops)`
    );
    check(
      fullA.nanCount === 0 && fullA.saveCount === fullA.restoreCount && hasNoSuite203Hex(fullA),
      'drawXenoAndroidOverlay25d emits 0 NaN, balanced save/restore, 0 Suite 203 hexes'
    );
    check(
      fullA.fillStyles.has('#0f172a') &&
        fullA.fillStyles.has('#cbd5e1') &&
        fullA.fillStyles.has('#22d3ee') &&
        fullA.fillStyles.has('#7c3aed') &&
        fullA.strokeStyles.has('#a78bfa'),
      'drawXenoAndroidOverlay25d paints obsidian/chrome chassis, cyan/violet optical visor & energy shoulder trim'
    );
    check(
      fullA.ops.join('|') !== fullLater.ops.join('|'),
      'drawXenoAndroidOverlay25d animates visor scanner glint deterministically across frames'
    );
    check(
      rmA.ops.join('|') === rmB.ops.join('|'),
      'drawXenoAndroidOverlay25d honors reducedMotion invariance'
    );
    check(
      lowRec.ops.length < fullA.ops.length,
      `drawXenoAndroidOverlay25d culls secondary optical bloom in lowPerf (${lowRec.ops.length} < ${fullA.ops.length})`
    );
    check(
      exoRec.ops.length > fullA.ops.length,
      'drawXenoAndroidOverlay25d adds adaptive phase exo-armor arc when hasExoArmor=true'
    );

    const nanAndroid = createRecordingCanvas();
    drawXenoAndroidOverlay25d(nanAndroid.ctx, { bob: Number.NaN, time: Number.POSITIVE_INFINITY });
    check(
      nanAndroid.ops.length > 0 && nanAndroid.nanCount === 0 && nanAndroid.saveCount === nanAndroid.restoreCount,
      'drawXenoAndroidOverlay25d sanitizes NaN bob/time cleanly'
    );

    // All 3 Alien Weapons FX
    const weaponSigs = new Set<string>();
    for (const wk of WAVE47_ALIEN_WEAPON_IDS) {
      const wFull = createRecordingCanvas();
      const wLow = createRecordingCanvas();
      const wRm1 = createRecordingCanvas();
      const wRm2 = createRecordingCanvas();
      drawAlienWeaponFx25d(wFull.ctx, wk, { bob: 0.5, angle: 0.3, time: 2.2, lowPerf: false });
      drawAlienWeaponFx25d(wLow.ctx, wk, { bob: 0.5, angle: 0.3, time: 2.2, lowPerf: true });
      drawAlienWeaponFx25d(wRm1.ctx, wk, { bob: 0.5, angle: 0.3, time: 1.0, reducedMotion: true });
      drawAlienWeaponFx25d(wRm2.ctx, wk, { bob: 0.5, angle: 0.3, time: 9.0, reducedMotion: true });

      check(
        wFull.ops.length > 18 && wFull.nanCount === 0 && wFull.saveCount === wFull.restoreCount && hasNoSuite203Hex(wFull),
        `drawAlienWeaponFx25d (${wk}) renders cleanly with 0 NaN, balanced save/restore & 0 Suite 203 hexes`
      );
      check(
        wLow.ops.length < wFull.ops.length,
        `drawAlienWeaponFx25d (${wk}) culls glow/aura in lowPerf (${wLow.ops.length} < ${wFull.ops.length})`
      );
      check(
        wRm1.ops.join('|') === wRm2.ops.join('|'),
        `drawAlienWeaponFx25d (${wk}) honors reducedMotion invariance`
      );
      weaponSigs.add(wFull.ops.join('|'));
    }
    check(weaponSigs.size === 3, 'All 3 Alien Weapons emit distinct 2.5D silhouettes');
  }

  // =========================================================================
  // 3. All 5 2.5D Alien Ascension Structures (Standalone + Live Hook)
  // =========================================================================
  {
    const structureDrawers = [
      { id: 'holographic_dream_dome', fn: drawHolographicDreamDome25d, minOps: 45 },
      { id: 'anti_grav_skimmer', fn: drawAntiGravSkimmerPad25d, minOps: 55 },
      { id: 'phase_gate_teleporter', fn: drawPhaseGateTeleporter25d, minOps: 55 },
      { id: 'zero_point_generator', fn: drawZeroPointGenerator25d, minOps: 55 },
      { id: 'bio_alloy_wall', fn: drawBioAlloyWallTrim25d, minOps: 28 },
    ] as const;

    const structSigs = new Set<string>();
    for (const entry of structureDrawers) {
      const fullA = createRecordingCanvas();
      const fullB = createRecordingCanvas();
      const fullLater = createRecordingCanvas();
      const low = createRecordingCanvas();
      const rmA = createRecordingCanvas();
      const rmB = createRecordingCanvas();
      const nanRec = createRecordingCanvas();

      entry.fn(fullA.ctx, 160, 160, { time: 1.4, powered: true, lowPerf: false, tileX: 4, tileY: 4 });
      entry.fn(fullB.ctx, 160, 160, { time: 1.4, powered: true, lowPerf: false, tileX: 4, tileY: 4 });
      entry.fn(fullLater.ctx, 160, 160, { time: 3.1, powered: true, lowPerf: false, tileX: 4, tileY: 4 });
      entry.fn(low.ctx, 160, 160, { time: 1.4, powered: true, lowPerf: true, tileX: 4, tileY: 4 });
      entry.fn(rmA.ctx, 160, 160, { time: 1.0, powered: true, reducedMotion: true, tileX: 4, tileY: 4 });
      entry.fn(rmB.ctx, 160, 160, { time: 14.5, powered: true, reducedMotion: true, tileX: 4, tileY: 4 });
      entry.fn(nanRec.ctx, Number.NaN, 160, { time: 1.4 });

      check(
        fullA.ops.length >= entry.minOps && fullA.ops.join('|') === fullB.ops.join('|'),
        `${entry.id} renders rich deterministic 2.5D silhouette (${fullA.ops.length} ops)`
      );
      check(
        fullA.nanCount === 0 && fullA.saveCount === fullA.restoreCount && hasNoSuite203Hex(fullA),
        `${entry.id} emits 0 NaN, balanced save/restore, 0 Suite 203 hexes`
      );
      check(
        fullA.ops.join('|') !== fullLater.ops.join('|'),
        `${entry.id} animates deterministically across frames`
      );
      check(
        rmA.ops.join('|') === rmB.ops.join('|'),
        `${entry.id} honors reducedMotion invariance`
      );
      check(
        low.ops.length < fullA.ops.length,
        `${entry.id} culls secondary FX in lowPerf (${low.ops.length} < ${fullA.ops.length})`
      );
      check(
        nanRec.ops.length === 0 && nanRec.nanCount === 0,
        `${entry.id} guards NaN coordinates cleanly`
      );
      structSigs.add(fullA.ops.join('|'));
    }
    check(structSigs.size === 5, 'All 5 2.5D Alien Ascension structures have distinct silhouettes');

    // Powered vs unpowered visual state differentiation for powered marvels
    const domeOff = createRecordingCanvas();
    const domeOn = createRecordingCanvas();
    drawHolographicDreamDome25d(domeOff.ctx, 160, 160, { powered: false, time: 2.0 });
    drawHolographicDreamDome25d(domeOn.ctx, 160, 160, { powered: true, time: 2.0 });
    check(
      domeOn.ops.length > domeOff.ops.length,
      'Holographic Dream-Dome renders floating stardust rings only when powered'
    );

    const gateOff = createRecordingCanvas();
    const gateOn = createRecordingCanvas();
    drawPhaseGateTeleporter25d(gateOff.ctx, 160, 160, { powered: false, time: 2.0 });
    drawPhaseGateTeleporter25d(gateOn.ctx, 160, 160, { powered: true, time: 2.0 });
    check(
      gateOn.ops.length > gateOff.ops.length && gateOn.strokeStyles.has('#22d3ee') && gateOn.strokeStyles.has('#a78bfa'),
      'Phase-Gate Teleporter renders active cyan/violet vortex rings when powered'
    );

    // Live drawAlienAscensionStructures25d hook with compact state + stone citadel walls
    const liveAlien = makeCleanState(4708);
    const cx = Math.floor(liveAlien.width / 2);
    const cy = Math.floor(liveAlien.height / 2);
    putStruct(liveAlien, cx, cy, 'research_bench');
    putStruct(liveAlien, cx - 2, cy - 3, 'stone_wall');
    putStruct(liveAlien, cx - 1, cy - 3, 'stone_wall');
    putStruct(liveAlien, cx, cy - 3, 'stone_wall');
    markGridDirty(liveAlien);
    (liveAlien as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      alienAscension: {
        v: 1,
        d: 25,
        p: {
          v: 1,
          s: 4708,
          d: 25,
          sv: [1, 1, 1, 1],
          u: [4, 5, 6, 8, 11, 12],
          ad: null,
          eq: [1, 1, 0, 1],
          an: [],
          tr: [1, 1, 0],
          cv: [1, 0, 0, 1, 1, 0],
        },
      },
    };

    const hookA = createRecordingCanvas();
    const hookB = createRecordingCanvas();
    const hookLow = createRecordingCanvas();
    drawAlienAscensionStructures25d(hookA.ctx, liveAlien, 0, liveAlien.width, 0, liveAlien.height, 2.0, true, false, false);
    drawAlienAscensionStructures25d(hookB.ctx, liveAlien, 0, liveAlien.width, 0, liveAlien.height, 4.3, true, false, false);
    drawAlienAscensionStructures25d(hookLow.ctx, liveAlien, 0, liveAlien.width, 0, liveAlien.height, 2.0, true, true, false);
    check(
      hookA.ops.length > 260 &&
        hookA.nanCount === 0 &&
        hookA.saveCount === hookA.restoreCount &&
        hasNoSuite203Hex(hookA),
      `drawAlienAscensionStructures25d live hook renders all 5 alien marvels & wall trim cleanly (${hookA.ops.length} ops)`
    );
    check(
      hookA.ops.join('|') !== hookB.ops.join('|'),
      'drawAlienAscensionStructures25d animates across frames'
    );
    check(
      hookLow.ops.length < hookA.ops.length,
      `drawAlienAscensionStructures25d culls secondary FX in lowPerf (${hookLow.ops.length} < ${hookA.ops.length})`
    );
  }

  // =========================================================================
  // 4. 2.5D Rich Organized Room Interior Props (Standalone + Live Hook)
  // =========================================================================
  {
    const granFull = createRecordingCanvas();
    const granLow = createRecordingCanvas();
    const granRm1 = createRecordingCanvas();
    const granRm2 = createRecordingCanvas();
    const granUnpow = createRecordingCanvas();
    drawGranaryFreezerProp25d(granFull.ctx, 120, 120, { powered: true, time: 2.0, lowPerf: false });
    drawGranaryFreezerProp25d(granLow.ctx, 120, 120, { powered: true, time: 2.0, lowPerf: true });
    drawGranaryFreezerProp25d(granRm1.ctx, 120, 120, { powered: true, time: 1.0, reducedMotion: true });
    drawGranaryFreezerProp25d(granRm2.ctx, 120, 120, { powered: true, time: 10.0, reducedMotion: true });
    drawGranaryFreezerProp25d(granUnpow.ctx, 120, 120, { powered: false, time: 2.0, lowPerf: false });

    check(
      granFull.ops.length > 50 &&
        granFull.nanCount === 0 &&
        granFull.saveCount === granFull.restoreCount &&
        hasNoSuite203Hex(granFull),
      `drawGranaryFreezerProp25d renders frosty mist & stacked 3D grain crates cleanly (${granFull.ops.length} ops)`
    );
    check(
      granFull.fillStyles.has('#facc15') && granFull.fillStyles.has('#bae6fd'),
      'drawGranaryFreezerProp25d paints golden grain sacks & icy freezer rime'
    );
    check(granLow.ops.length < granFull.ops.length, 'drawGranaryFreezerProp25d culls mist/rime in lowPerf');
    check(granFull.ops.length > granUnpow.ops.length, 'drawGranaryFreezerProp25d omits frosty mist when unpowered');
    check(granRm1.ops.join('|') === granRm2.ops.join('|'), 'drawGranaryFreezerProp25d honors reducedMotion invariance');

    const armFull = createRecordingCanvas();
    const armLow = createRecordingCanvas();
    const armAlien = createRecordingCanvas();
    drawArmoryVaultProp25d(armFull.ctx, 120, 120, { lowPerf: false, hasAlienGear: false });
    drawArmoryVaultProp25d(armLow.ctx, 120, 120, { lowPerf: true, hasAlienGear: false });
    drawArmoryVaultProp25d(armAlien.ctx, 120, 120, { lowPerf: false, hasAlienGear: true });

    check(
      armFull.ops.length > 55 &&
        armFull.nanCount === 0 &&
        armFull.saveCount === armFull.restoreCount &&
        hasNoSuite203Hex(armFull),
      `drawArmoryVaultProp25d renders 3D armor torso mannequin & upright weapon stand cleanly (${armFull.ops.length} ops)`
    );
    check(
      armFull.fillStyles.has('#94a3b8') && armFull.fillStyles.has('#f59e0b') && armFull.fillStyles.has('#78350f'),
      'drawArmoryVaultProp25d paints steel cuirass, brass trim & walnut weapon rack'
    );
    check(armLow.ops.length < armFull.ops.length, 'drawArmoryVaultProp25d culls specular glints in lowPerf');
    check(armAlien.fillStyles.has('#22d3ee'), 'drawArmoryVaultProp25d highlights forged alien gear when present');

    const whFull = createRecordingCanvas();
    const whLow = createRecordingCanvas();
    const whWoodOnly = createRecordingCanvas();
    const whEmpty = createRecordingCanvas();
    drawMaterialsWarehouseProp25d(whFull.ctx, 120, 120, { lowPerf: false, hasWood: true, hasSteel: true, hasComponents: true });
    drawMaterialsWarehouseProp25d(whLow.ctx, 120, 120, { lowPerf: true, hasWood: true, hasSteel: true, hasComponents: true });
    drawMaterialsWarehouseProp25d(whWoodOnly.ctx, 120, 120, { hasWood: true, hasSteel: false, hasComponents: false });
    drawMaterialsWarehouseProp25d(whEmpty.ctx, 120, 120, { hasWood: false, hasSteel: false, hasComponents: false });

    check(
      whFull.ops.length > 75 &&
        whFull.nanCount === 0 &&
        whFull.saveCount === whFull.restoreCount &&
        hasNoSuite203Hex(whFull),
      `drawMaterialsWarehouseProp25d renders timber beams, steel ingot pallets & component crates cleanly (${whFull.ops.length} ops)`
    );
    check(
      whFull.fillStyles.has('#f3d5a5') && whFull.fillStyles.has('#cbd5e1') && whFull.fillStyles.has('#fbbf24'),
      'drawMaterialsWarehouseProp25d paints timber end-grain, forged steel ingots & brass component crate badge'
    );
    check(whLow.ops.length < whFull.ops.length, 'drawMaterialsWarehouseProp25d culls straps & specular shine in lowPerf');
    check(whWoodOnly.ops.length < whFull.ops.length && whEmpty.ops.length === 0, 'drawMaterialsWarehouseProp25d obeys real inventory flags');

    const bedSuite = createRecordingCanvas();
    const bedLow = createRecordingCanvas();
    const bedEnd = createRecordingCanvas();
    const bedDresser = createRecordingCanvas();
    const bedRm1 = createRecordingCanvas();
    const bedRm2 = createRecordingCanvas();
    drawFurnishedBedroomProp25d(bedSuite.ctx, 120, 120, { variant: 'suite', time: 2.0, darkness: 0.6, lowPerf: false });
    drawFurnishedBedroomProp25d(bedLow.ctx, 120, 120, { variant: 'suite', time: 2.0, darkness: 0.6, lowPerf: true });
    drawFurnishedBedroomProp25d(bedEnd.ctx, 120, 120, { variant: 'end_table', time: 2.0, darkness: 0.6 });
    drawFurnishedBedroomProp25d(bedDresser.ctx, 120, 120, { variant: 'dresser', time: 2.0, darkness: 0.6 });
    drawFurnishedBedroomProp25d(bedRm1.ctx, 120, 120, { variant: 'end_table', time: 1.0, reducedMotion: true });
    drawFurnishedBedroomProp25d(bedRm2.ctx, 120, 120, { variant: 'end_table', time: 15.0, reducedMotion: true });

    check(
      bedSuite.ops.length > 80 &&
        bedSuite.nanCount === 0 &&
        bedSuite.saveCount === bedSuite.restoreCount &&
        hasNoSuite203Hex(bedSuite),
      `drawFurnishedBedroomProp25d renders bedside end_table + amber lamp + carved dresser cleanly (${bedSuite.ops.length} ops)`
    );
    check(
      bedEnd.fillStyles.has('#a16207') &&
        bedEnd.fillStyles.has('#fef08a') &&
        bedDresser.fillStyles.has('#78350f') &&
        bedDresser.fillStyles.has('#fbbf24'),
      'Furnished bedroom end_table & dresser paint signature warm walnut, amber lamp & brass pull palette'
    );
    check(bedLow.ops.length < bedSuite.ops.length, 'drawFurnishedBedroomProp25d culls amber halo & mirror trim in lowPerf');
    check(bedRm1.ops.join('|') === bedRm2.ops.join('|'), 'drawFurnishedBedroomProp25d honors reducedMotion invariance');

    // Upgraded Wave 36 dresser & end_table parity check
    const w36Dresser = createRecordingCanvas();
    const w36End = createRecordingCanvas();
    drawWave36StructTempSprite(w36Dresser.ctx, 'dresser', 120, 120, { comfortLinked: true, time: 2.0 });
    drawWave36StructTempSprite(w36End.ctx, 'end_table', 160, 120, { comfortLinked: true, time: 2.0 });
    check(
      w36Dresser.fillStyles.has('#f8fafc') &&
        w36Dresser.nanCount === 0 &&
        w36End.fillStyles.has('#fde68a') &&
        w36End.nanCount === 0,
      'Upgraded Wave 36 dresser & end_table include carved 2.5D linen runner & pleated lampshade with 0 NaN'
    );

    // Distinctness across all 4 room prop archetypes + NaN guards
    const propSigs = new Set([
      granFull.ops.join('|'),
      armFull.ops.join('|'),
      whFull.ops.join('|'),
      bedSuite.ops.join('|'),
    ]);
    check(propSigs.size === 4, 'All 4 organized room prop archetypes produce distinct 2.5D silhouettes');

    const nanProps = createRecordingCanvas();
    drawGranaryFreezerProp25d(nanProps.ctx, Number.NaN, 120);
    drawArmoryVaultProp25d(nanProps.ctx, 120, Number.NEGATIVE_INFINITY);
    drawMaterialsWarehouseProp25d(nanProps.ctx, Number.NaN, Number.NaN);
    drawFurnishedBedroomProp25d(nanProps.ctx, Number.POSITIVE_INFINITY, 120);
    check(nanProps.ops.length === 0 && nanProps.nanCount === 0, 'All 4 room prop renderers guard non-finite coordinates');
  }

  // =========================================================================
  // 5. Live drawOrganizedRoomProps25d (Empty Cleanliness + 4-Room Colony)
  // =========================================================================
  {
    const openMap = makeCleanState(4711);
    const openRec = createRecordingCanvas();
    drawOrganizedRoomProps25d(openRec.ctx, openMap, 0, openMap.width, 0, openMap.height, 4.0, true, 0.3, false, false);
    check(openRec.ops.length === 0, 'drawOrganizedRoomProps25d emits 0 draw calls on open map without rooms');

    // Empty enclosed depot (Suite 203 baseline: 0 resources, 0 weapons, no cooler, no beds)
    const emptyDepot = makeCleanState(4712);
    buildEnclosedRoom(emptyDepot, 8, 8, 6, 5, 'wood_wall');
    putStruct(emptyDepot, 9, 9, 'shelf');
    emptyDepot.tiles[10][10].zone = 'stockpile';
    markGridDirty(emptyDepot);
    const emptyDepotRec = createRecordingCanvas();
    drawOrganizedRoomProps25d(emptyDepotRec.ctx, emptyDepot, 0, emptyDepot.width, 0, emptyDepot.height, 4.0, true, 0.2, false, false);
    check(
      emptyDepotRec.ops.length === 0,
      'drawOrganizedRoomProps25d emits 0 draw calls on empty depot hall (preserves Suite 203 truthfulness)'
    );

    // Rich 4-room organized colony: Granary/Freezer + Armory Vault + Materials Warehouse + Furnished Bedroom
    const colony = makeCleanState(4713);
    colony.resources.wood = 220;
    colony.resources.steel = 140;
    colony.resources.component = 12;
    colony.resources.raw_food = 180;
    colony.weaponStash = { rifle: 2, charge_rifle: 1 };
    colony.research.unlocked.armory = true;

    // Room 1: Granary / Freezer (x=4..9, y=4..8)
    buildEnclosedRoom(colony, 4, 4, 6, 5, 'stone_wall');
    putStruct(colony, 5, 5, 'cooler');
    putStruct(colony, 6, 5, 'shelf');
    colony.tiles[6][6].zone = 'stockpile';

    // Room 2: Armory Vault (x=12..17, y=4..8)
    buildEnclosedRoom(colony, 12, 4, 6, 5, 'stone_wall');
    putStruct(colony, 13, 5, 'shelf');
    putStruct(colony, 14, 5, 'shelf');

    // Room 3: Materials Warehouse (x=4..9, y=11..15)
    buildEnclosedRoom(colony, 4, 11, 6, 5, 'wood_wall');
    colony.tiles[12][5].zone = 'stockpile';
    colony.tiles[12][6].zone = 'stockpile';
    colony.tiles[13][5].zone = 'stockpile';

    // Room 4: Furnished Bedroom (x=12..17, y=11..15)
    buildEnclosedRoom(colony, 12, 11, 6, 5, 'wood_wall');
    putStruct(colony, 13, 12, 'bed');
    markGridDirty(colony);

    const roomsFull = createRecordingCanvas();
    const roomsLow = createRecordingCanvas();
    const roomsRm1 = createRecordingCanvas();
    const roomsRm2 = createRecordingCanvas();
    drawOrganizedRoomProps25d(roomsFull.ctx, colony, 0, colony.width, 0, colony.height, 3.0, true, 0.5, false, false);
    drawOrganizedRoomProps25d(roomsLow.ctx, colony, 0, colony.width, 0, colony.height, 3.0, true, 0.5, true, false);
    drawOrganizedRoomProps25d(roomsRm1.ctx, colony, 0, colony.width, 0, colony.height, 1.0, true, 0.5, false, true);
    drawOrganizedRoomProps25d(roomsRm2.ctx, colony, 0, colony.width, 0, colony.height, 18.0, true, 0.5, false, true);

    check(
      roomsFull.ops.length > 350 &&
        roomsFull.nanCount === 0 &&
        roomsFull.saveCount === roomsFull.restoreCount &&
        hasNoSuite203Hex(roomsFull),
      `drawOrganizedRoomProps25d renders all 4 organized rooms richly (${roomsFull.ops.length} ops, 0 NaN, 0 Suite 203 hexes)`
    );
    check(
      roomsFull.fillStyles.has('#bae6fd') &&
        roomsFull.fillStyles.has('#facc15') &&
        roomsFull.fillStyles.has('#94a3b8') &&
        roomsFull.fillStyles.has('#f3d5a5') &&
        roomsFull.fillStyles.has('#fef08a') &&
        roomsFull.fillStyles.has('#fbbf24'),
      'drawOrganizedRoomProps25d paints signature colors for Granary, Armory, Warehouse & Furnished Bedroom'
    );
    check(
      roomsLow.ops.length < roomsFull.ops.length,
      `drawOrganizedRoomProps25d culls secondary details in lowPerf (${roomsLow.ops.length} < ${roomsFull.ops.length})`
    );
    check(
      roomsRm1.ops.join('|') === roomsRm2.ops.join('|'),
      'drawOrganizedRoomProps25d honors reducedMotion invariance'
    );

    // =========================================================================
    // 6. End-to-End Full Frame renderGame Smoke Test (Alien Citadel + 4 Rooms)
    // =========================================================================
    const hero = colony.pawns.find((p) => p.faction === 'colony') as Pawn;
    hero.x = 11.0;
    hero.y = 9.5;
    (colony as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      alienAscension: {
        v: 1,
        d: 26,
        p: {
          v: 1,
          s: 4713,
          d: 26,
          sv: [2, 2, 2, 2],
          u: [0, 1, 2, 3, 4, 5, 6, 8, 11, 12],
          ad: null,
          eq: [1, 1, 1, 1],
          an: [[hero.id, hero.name, 20, 0, 6]],
          tr: [1, 1, 0],
          cv: [1, 0, 0, 1, 1, 0],
        },
      },
    };

    const cam = { x: 11 * TILE_SIZE, y: 10 * TILE_SIZE, zoom: 1.0 };
    const frameA = createRecordingCanvas();
    const frameB = createRecordingCanvas();
    renderGame(frameA.ctx, 960, 640, colony, cam, [hero.id], { category: 'select' }, null, false, false, false);
    renderGame(frameB.ctx, 960, 640, colony, cam, [hero.id], { category: 'select' }, null, false, false, false);

    check(
      frameA.ops.length > 600 &&
        frameA.nanCount === 0 &&
        frameA.saveCount === frameA.restoreCount &&
        frameA.ops.join('|') === frameB.ops.join('|'),
      `End-to-end renderGame with Xeno-Androids, Alien Marvels & 4 Organized Rooms passes deterministically (${frameA.ops.length} ops, 0 NaN)`
    );
  }

  // =========================================================================
  // 7. Critical Static Guardrails on src/game/renderer.ts
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    check(!src.includes('Math.random'), 'src/game/renderer.ts contains ZERO occurrences of Math.random');
    check(!src.includes('liveRuntimeBridge'), 'src/game/renderer.ts contains ZERO occurrences of liveRuntimeBridge');

    const w47Marker = '// Wave 47 Track 4: 2.5D Alien Tech, Xeno-Androids & Rich Organized Room Interiors';
    const w47Idx = src.indexOf(w47Marker);
    check(w47Idx > 0, 'Wave 47 Track 4 section marker present in src/game/renderer.ts');
    const w47Slice = w47Idx > 0 ? src.slice(w47Idx).toLowerCase() : '';
    for (const hex of SUITE_203_GUARDED) {
      check(!w47Slice.includes(hex), `Wave 47 Track 4 section contains ZERO Suite 203 hex (${hex})`);
    }
  }

  return { passed, failed };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.includes('wave47RendererAlienInteriors');

if (isCli) {
  const { passed, failed } = runWave47RendererAlienInteriorsTests();
  console.log(`Wave 47 Renderer Alien Interiors 2.5D: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}
