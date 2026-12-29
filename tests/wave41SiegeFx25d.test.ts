import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE41_SIEGE_FX_KINDS,
  drawArcingMortarTracer,
  drawBreacherEmpShockwave,
  drawBreachingAxeFlash,
  drawEnemyMortarTubeSprite,
  drawIncomingShellTargetReticle,
  drawLiveStrategicSiegeFx,
  drawSapperTunnelDustAndSparks,
  drawSiegeAmmoCrateSprite,
  drawSiegeSandbagSegmentSprite,
  drawSiegeStagingCamp25d,
  renderGame,
  resolveLiveStrategicSiegeVisual,
  type Wave41SiegeCampRenderInput,
} from '../src/game/renderer';
import {
  buildSiegeStagingCamp,
  createInitialStrategicSiegeState,
  launchStrategicRaid,
  serializeStrategicSiegeState,
  type ColonyTacticalSnapshot,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState } from '../src/game/types';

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
    globalCompositeOperation: 'source-over',
    save: () => {
      saveCount++;
      ops.push('save()');
    },
    restore: () => {
      restoreCount++;
      ops.push('restore()');
    },
    translate: (...args: unknown[]) => record('translate', args),
    rotate: (...args: unknown[]) => record('rotate', args),
    scale: (...args: unknown[]) => record('scale', args),
    setTransform: (...args: unknown[]) => record('setTransform', args),
    beginPath: () => ops.push('beginPath()'),
    closePath: () => ops.push('closePath()'),
    moveTo: (...args: unknown[]) => record('moveTo', args),
    lineTo: (...args: unknown[]) => record('lineTo', args),
    arc: (...args: unknown[]) => record('arc', args),
    ellipse: (...args: unknown[]) => record('ellipse', args),
    rect: (...args: unknown[]) => record('rect', args),
    roundRect: (...args: unknown[]) => record('roundRect', args),
    quadraticCurveTo: (...args: unknown[]) => record('quadraticCurveTo', args),
    bezierCurveTo: (...args: unknown[]) => record('bezierCurveTo', args),
    fill: () => ops.push('fill()'),
    stroke: () => ops.push('stroke()'),
    clip: () => ops.push('clip()'),
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    clearRect: (...args: unknown[]) => record('clearRect', args),
    fillText: (...args: unknown[]) => record('fillText', args),
    strokeText: (...args: unknown[]) => record('strokeText', args),
    measureText: (text: string) => ({ width: String(text ?? '').length * 6.5 }),
    setLineDash: (...args: unknown[]) => record('setLineDash', args),
    createLinearGradient: (...args: unknown[]) => makeGrad('createLinearGradient', args),
    createRadialGradient: (...args: unknown[]) => makeGrad('createRadialGradient', args),
    drawImage: (...args: unknown[]) => record('drawImage', args),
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

function hasNoSuite203GuardedHex(rec: RecordedCanvas): boolean {
  return (
    !rec.fillStyles.has('#e11d48') &&
    !rec.fillStyles.has('#dc2626') &&
    !rec.fillStyles.has('#4338ca') &&
    !rec.strokeStyles.has('#e11d48') &&
    !rec.strokeStyles.has('#dc2626') &&
    !rec.strokeStyles.has('#4338ca')
  );
}

function makeCleanGrassMapState(seed = 410201): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Ironwatch Outpost',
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
  state.gameTime = 720.5;
  state.day = 16;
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
    state.pawns[0].x = 11.5;
    state.pawns[0].y = 12.5;
    state.pawns[0].dead = false;
    state.pawns[0].downed = false;
    state.pawns[0].helmet = undefined;
    state.pawns[0].worn = undefined;
  }
  if (state.pawns[1]) {
    state.pawns[1].x = 14.5;
    state.pawns[1].y = 12.5;
    state.pawns[1].dead = false;
    state.pawns[1].downed = false;
    state.pawns[1].helmet = undefined;
    state.pawns[1].worn = undefined;
  }
  return state;
}

function makeSampleTacticalSnapshot(mapW = 32, mapH = 32): ColonyTacticalSnapshot {
  return {
    width: mapW,
    height: mapH,
    colonyCenter: { x: Math.floor(mapW * 0.5), y: Math.floor(mapH * 0.5) },
    walls: [
      { id: 'w-north-1', x: 14, y: 10, material: 'wood', hp: 140, maxHp: 180 },
      { id: 'w-east-1', x: 20, y: 16, material: 'stone', hp: 320, maxHp: 320 },
    ],
    turrets: [
      {
        id: 't-south',
        x: 16,
        y: 22,
        range: 10,
        powered: true,
        facingDeg: 180,
        coneHalfAngleDeg: 60,
      },
    ],
    interiorTargets: [
      { id: 'bed-1', kind: 'bedroom', x: 15, y: 13 },
      { id: 'depot-1', kind: 'depot', x: 16, y: 15 },
    ],
    powerConduits: [{ id: 'conduit-1', kind: 'power_conduit', x: 17, y: 15 }],
    shieldBeltWearers: [{ id: 'col-1', x: 16, y: 16, shieldCharge: 120 }],
  };
}

export function runWave41SiegeFx25dTests(): { passed: number; failed: number } {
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

  // 1. Taxonomy & 0-draw invariant when no siege is active
  {
    check(WAVE41_SIEGE_FX_KINDS.length === 6, 'WAVE41_SIEGE_FX_KINDS exposes 6 tactical FX kinds');
    const emptyState = makeCleanGrassMapState(410201);
    check(
      resolveLiveStrategicSiegeVisual(emptyState) === null,
      'resolveLiveStrategicSiegeVisual returns null when no siege exists'
    );

    const recEmpty = createRecordingCanvas();
    drawLiveStrategicSiegeFx(
      recEmpty.ctx,
      emptyState,
      0,
      emptyState.width,
      0,
      emptyState.height,
      4.5,
      false,
      false
    );
    check(recEmpty.ops.length === 0, 'drawLiveStrategicSiegeFx emits 0 draw calls when no siege is active');

    // Also test explicit activeRaid: null and repelled raid
    (emptyState as unknown as Record<string, unknown>).livingExpansion = {
      strategicSiege: createInitialStrategicSiegeState(410201, 16),
    };
    const recNullRaid = createRecordingCanvas();
    drawLiveStrategicSiegeFx(
      recNullRaid.ctx,
      emptyState,
      0,
      emptyState.width,
      0,
      emptyState.height,
      4.5,
      false,
      false
    );
    check(recNullRaid.ops.length === 0, 'drawLiveStrategicSiegeFx emits 0 draw calls when activeRaid is null');

    (emptyState as unknown as Record<string, unknown>).livingExpansion = {
      strategicSiege: {
        activeRaid: {
          id: 'repelled-1',
          archetype: 'mortar_siege',
          phase: 'repelled',
          flank: 'N',
          raidersAlive: 0,
        },
      },
    };
    const recRepelled = createRecordingCanvas();
    drawLiveStrategicSiegeFx(
      recRepelled.ctx,
      emptyState,
      0,
      emptyState.width,
      0,
      emptyState.height,
      4.5,
      false,
      false
    );
    check(recRepelled.ops.length === 0, 'drawLiveStrategicSiegeFx emits 0 draw calls when raid is repelled');
  }

  // 2. Enemy fortified sandbag staging camp (8 sandbags + enemy mortar tubes + HE/Incendiary crates)
  {
    const builtCamp = buildSiegeStagingCamp({
      campId: 'camp-w41',
      x: 12,
      y: 6,
      flank: 'N',
      colonyWealth: 18500,
    });
    const campInput: Wave41SiegeCampRenderInput = {
      id: builtCamp.id,
      x: builtCamp.x,
      y: builtCamp.y,
      flank: builtCamp.flank,
      status: 'shelling',
      shellIntervalSec: builtCamp.shellIntervalSec,
      shellTimerSec: 9,
      heShells: 10,
      incendiaryShells: 6,
      ammoCookoffTriggered: false,
      sandbags: builtCamp.sandbags,
      mortars: builtCamp.mortars,
    };
    check(campInput.sandbags.length === 8, 'Staging camp builds 8 fortified sandbags');

    const campA = createRecordingCanvas();
    const campB = createRecordingCanvas();
    drawSiegeStagingCamp25d(campA.ctx, campInput, { time: 3.25, lowPerf: false, reducedMotion: false });
    drawSiegeStagingCamp25d(campB.ctx, campInput, { time: 3.25, lowPerf: false, reducedMotion: false });

    check(campA.ops.length > 80, 'drawSiegeStagingCamp25d renders full 2.5D camp geometry');
    check(campA.ops.join('|') === campB.ops.join('|'), 'drawSiegeStagingCamp25d is 100% deterministic');
    check(campA.nanCount === 0, 'drawSiegeStagingCamp25d emits 0 NaN coordinates');
    check(campA.saveCount === campA.restoreCount, 'drawSiegeStagingCamp25d balances save/restore');
    check(hasNoSuite203GuardedHex(campA), 'drawSiegeStagingCamp25d avoids Suite 203 guarded hexes');
    check(
      campA.fillStyles.has('#a18868') && campA.fillStyles.has('#c4ab89'),
      'Staging camp paints burlap sandbag shading'
    );
    check(
      campA.fillStyles.has('#334155') && campA.fillStyles.has('#475569') && campA.fillStyles.has('#94a3b8'),
      'Staging camp paints cast-iron enemy mortar tubes'
    );
    check(
      campA.fillStyles.has('#4d5d3b') && campA.fillStyles.has('#eab308'),
      'Staging camp paints HE shell ammo crate'
    );
    check(
      campA.fillStyles.has('#44403c') && campA.fillStyles.has('#f97316'),
      'Staging camp paints Incendiary shell ammo crate'
    );

    // Individual sprites: damaged rubble sandbag, stunned/destroyed mortar, HE vs Incendiary crates
    const rubbleRec = createRecordingCanvas();
    drawSiegeSandbagSegmentSprite(rubbleRec.ctx, 128, 128, { hpRatio: 0 });
    check(
      rubbleRec.nanCount === 0 && rubbleRec.fillStyles.has('#6b5b47') && rubbleRec.saveCount === rubbleRec.restoreCount,
      'Destroyed sandbag renders burlap rubble cleanly'
    );

    const stunnedMortarRec = createRecordingCanvas();
    drawEnemyMortarTubeSprite(stunnedMortarRec.ctx, 160, 128, { operational: true, stunned: true, time: 2.1 });
    check(
      stunnedMortarRec.nanCount === 0 &&
        stunnedMortarRec.strokeStyles.has('#38bdf8') &&
        stunnedMortarRec.saveCount === stunnedMortarRec.restoreCount,
      'EMP-stunned enemy mortar renders electric #38bdf8 stun arcs'
    );

    const destroyedMortarRec = createRecordingCanvas();
    drawEnemyMortarTubeSprite(destroyedMortarRec.ctx, 160, 128, { operational: false, hpRatio: 0 });
    check(
      destroyedMortarRec.nanCount === 0 &&
        destroyedMortarRec.fillStyles.has('#1e293b') &&
        destroyedMortarRec.saveCount === destroyedMortarRec.restoreCount,
      'Counter-battered mortar renders wreckage cleanly'
    );

    const heCrateRec = createRecordingCanvas();
    const incCrateRec = createRecordingCanvas();
    drawSiegeAmmoCrateSprite(heCrateRec.ctx, 'he', 96, 96);
    drawSiegeAmmoCrateSprite(incCrateRec.ctx, 'incendiary', 96, 96);
    check(
      heCrateRec.ops.join('|') !== incCrateRec.ops.join('|') &&
        hasNoSuite203GuardedHex(heCrateRec) &&
        hasNoSuite203GuardedHex(incCrateRec),
      'HE and Incendiary ammo crates render distinctly with 0 Suite 203 hexes'
    );

    // Cookoff crater state
    const cookoffRec = createRecordingCanvas();
    drawSiegeStagingCamp25d(cookoffRec.ctx, { ...campInput, ammoCookoffTriggered: true }, { time: 4.0 });
    check(
      cookoffRec.nanCount === 0 && cookoffRec.fillStyles.has('#292524') && cookoffRec.strokeStyles.has('#f97316'),
      'Ammo cook-off renders scorched crater ring'
    );
  }

  // 3. Pulsing crimson incoming-shell target reticle & arcing mortar tracer
  {
    const retT1 = createRecordingCanvas();
    const retT2 = createRecordingCanvas();
    const retLow = createRecordingCanvas();
    const retRm1 = createRecordingCanvas();
    const retRm2 = createRecordingCanvas();
    drawIncomingShellTargetReticle(retT1.ctx, 320, 240, { time: 0.2, lowPerf: false, reducedMotion: false });
    drawIncomingShellTargetReticle(retT2.ctx, 320, 240, { time: 1.7, lowPerf: false, reducedMotion: false });
    drawIncomingShellTargetReticle(retLow.ctx, 320, 240, { time: 0.2, lowPerf: true, reducedMotion: false });
    drawIncomingShellTargetReticle(retRm1.ctx, 320, 240, { time: 0.2, lowPerf: false, reducedMotion: true });
    drawIncomingShellTargetReticle(retRm2.ctx, 320, 240, { time: 4.9, lowPerf: false, reducedMotion: true });

    check(retT1.nanCount === 0 && retT1.saveCount === retT1.restoreCount, 'Incoming-shell reticle emits 0 NaN & balanced save/restore');
    check(hasNoSuite203GuardedHex(retT1), 'Incoming-shell crimson reticle avoids Suite 203 guarded hexes');
    check(
      retT1.strokeStyles.has('#b91c1c') && retT1.strokeStyles.has('#ef4444') && retT1.strokeStyles.has('#991b1b'),
      'Incoming-shell reticle uses safe crimson tactical palette'
    );
    check(retT1.ops.join('|') !== retT2.ops.join('|'), 'Incoming-shell reticle pulses over time');
    check(retLow.ops.length < retT1.ops.length, 'Incoming-shell reticle simplifies under lowPerf');
    check(retRm1.ops.join('|') === retRm2.ops.join('|'), 'Incoming-shell reticle freezes pulse under reducedMotion');

    const arcA = createRecordingCanvas();
    const arcB = createRecordingCanvas();
    const arcLow = createRecordingCanvas();
    const arcRm1 = createRecordingCanvas();
    const arcRm2 = createRecordingCanvas();
    drawArcingMortarTracer(arcA.ctx, 120, 90, 420, 310, { time: 1.0, shellKind: 'he' });
    drawArcingMortarTracer(arcB.ctx, 120, 90, 420, 310, { time: 2.2, shellKind: 'incendiary' });
    drawArcingMortarTracer(arcLow.ctx, 120, 90, 420, 310, { time: 1.0, lowPerf: true });
    drawArcingMortarTracer(arcRm1.ctx, 120, 90, 420, 310, { time: 0.5, reducedMotion: true });
    drawArcingMortarTracer(arcRm2.ctx, 120, 90, 420, 310, { time: 9.5, reducedMotion: true });

    check(arcA.nanCount === 0 && arcA.saveCount === arcA.restoreCount, 'Arcing mortar tracer emits 0 NaN & balanced save/restore');
    check(
      arcA.ops.some((op) => op.startsWith('quadraticCurveTo(')),
      'Arcing mortar tracer draws parabolic Bezier trajectory'
    );
    check(
      arcA.fillStyles.has('#fef08a') && arcA.fillStyles.has('#b91c1c'),
      'HE mortar tracer paints glowing warhead core'
    );
    check(
      arcB.fillStyles.has('#f97316') && hasNoSuite203GuardedHex(arcA) && hasNoSuite203GuardedHex(arcB),
      'Incendiary mortar tracer paints flame core and avoids Suite 203 hexes'
    );
    check(arcLow.ops.length < arcA.ops.length, 'Arcing mortar tracer simplifies under lowPerf');
    check(arcRm1.ops.join('|') === arcRm2.ops.join('|'), 'Arcing mortar tracer freezes motion under reducedMotion');
  }

  // 4. Wall-sapper tunnel dust plume & pickaxe sparks
  {
    const sapA = createRecordingCanvas();
    const sapB = createRecordingCanvas();
    const sapLow = createRecordingCanvas();
    const sapRm1 = createRecordingCanvas();
    const sapRm2 = createRecordingCanvas();
    const path = [
      { x: 10, y: 6 },
      { x: 12, y: 8 },
      { x: 14, y: 10 },
    ];
    drawSapperTunnelDustAndSparks(sapA.ctx, 14 * TILE_SIZE, 10 * TILE_SIZE, { time: 1.1, approachPath: path });
    drawSapperTunnelDustAndSparks(sapB.ctx, 14 * TILE_SIZE, 10 * TILE_SIZE, { time: 2.3, approachPath: path });
    drawSapperTunnelDustAndSparks(sapLow.ctx, 14 * TILE_SIZE, 10 * TILE_SIZE, { time: 1.1, lowPerf: true, approachPath: path });
    drawSapperTunnelDustAndSparks(sapRm1.ctx, 14 * TILE_SIZE, 10 * TILE_SIZE, { time: 1.1, reducedMotion: true });
    drawSapperTunnelDustAndSparks(sapRm2.ctx, 14 * TILE_SIZE, 10 * TILE_SIZE, { time: 6.4, reducedMotion: true });

    check(sapA.nanCount === 0 && sapA.saveCount === sapA.restoreCount, 'Sapper tunnel dust & sparks emit 0 NaN & balanced save/restore');
    check(hasNoSuite203GuardedHex(sapA), 'Sapper tunnel dust & sparks avoid Suite 203 guarded hexes');
    check(
      sapA.fillStyles.has('#44403c') && sapA.fillStyles.has('#a8a29e') && sapA.fillStyles.has('#d6d3d1'),
      'Sapper FX paints earthen breach rubble & rising tunnel dust plume'
    );
    check(
      sapA.strokeStyles.has('#facc15') && sapA.strokeStyles.has('#f97316') && sapA.fillStyles.has('#fef08a'),
      'Sapper FX paints metallic pickaxe sparks & hot strike core'
    );
    check(sapA.ops.join('|') !== sapB.ops.join('|'), 'Sapper tunnel dust & sparks animate deterministically');
    check(sapLow.ops.length < sapA.ops.length, 'Sapper tunnel dust & sparks reduce draw load under lowPerf');
    check(sapRm1.ops.join('|') === sapRm2.ops.join('|'), 'Sapper FX freezes under reducedMotion');
  }

  // 5. Drop-pod breacher EMP shockwave ring (#38bdf8) & breaching axe flash
  {
    const empA = createRecordingCanvas();
    const empB = createRecordingCanvas();
    const empLow = createRecordingCanvas();
    const empRm1 = createRecordingCanvas();
    const empRm2 = createRecordingCanvas();
    drawBreacherEmpShockwave(empA.ctx, 360, 280, { time: 0.4, empRadiusTiles: 4 });
    drawBreacherEmpShockwave(empB.ctx, 360, 280, { time: 1.2, empRadiusTiles: 4 });
    drawBreacherEmpShockwave(empLow.ctx, 360, 280, { time: 0.4, lowPerf: true, empRadiusTiles: 4 });
    drawBreacherEmpShockwave(empRm1.ctx, 360, 280, { time: 0.4, reducedMotion: true });
    drawBreacherEmpShockwave(empRm2.ctx, 360, 280, { time: 8.8, reducedMotion: true });

    check(empA.nanCount === 0 && empA.saveCount === empA.restoreCount, 'Breacher EMP shockwave emits 0 NaN & balanced save/restore');
    check(hasNoSuite203GuardedHex(empA), 'Breacher EMP shockwave avoids Suite 203 guarded hexes');
    check(
      empA.strokeStyles.has('#38bdf8') && empA.strokeStyles.has('#7dd3fc') && empA.strokeStyles.has('#bae6fd'),
      'Breacher EMP shockwave paints #38bdf8 electric ring & jagged lightning arcs'
    );
    check(empA.ops.join('|') !== empB.ops.join('|'), 'Breacher EMP shockwave expands over time');
    check(empLow.ops.length < empA.ops.length, 'Breacher EMP shockwave simplifies under lowPerf');
    check(empRm1.ops.join('|') === empRm2.ops.join('|'), 'Breacher EMP shockwave freezes under reducedMotion');

    const axeA = createRecordingCanvas();
    const axeB = createRecordingCanvas();
    const axeLow = createRecordingCanvas();
    const axeRm1 = createRecordingCanvas();
    const axeRm2 = createRecordingCanvas();
    drawBreachingAxeFlash(axeA.ctx, 380, 270, { time: 0.3 });
    drawBreachingAxeFlash(axeB.ctx, 380, 270, { time: 1.4 });
    drawBreachingAxeFlash(axeLow.ctx, 380, 270, { time: 0.3, lowPerf: true });
    drawBreachingAxeFlash(axeRm1.ctx, 380, 270, { time: 0.3, reducedMotion: true });
    drawBreachingAxeFlash(axeRm2.ctx, 380, 270, { time: 7.7, reducedMotion: true });

    check(axeA.nanCount === 0 && axeA.saveCount === axeA.restoreCount, 'Breaching axe flash emits 0 NaN & balanced save/restore');
    check(hasNoSuite203GuardedHex(axeA), 'Breaching axe flash avoids Suite 203 guarded hexes');
    check(
      axeA.strokeStyles.has('#f8fafc') && axeA.fillStyles.has('#475569') && axeA.fillStyles.has('#f59e0b'),
      'Breaching axe flash paints sweeping steel cleave arc, axe head & impact sparks'
    );
    check(axeA.ops.join('|') !== axeB.ops.join('|'), 'Breaching axe flash animates over time');
    check(axeLow.ops.length < axeA.ops.length, 'Breaching axe flash simplifies under lowPerf');
    check(axeRm1.ops.join('|') === axeRm2.ops.join('|'), 'Breaching axe flash freezes under reducedMotion');
  }

  // 6. NaN / Infinity coordinate resilience
  {
    const nanRec = createRecordingCanvas();
    drawSiegeSandbagSegmentSprite(nanRec.ctx, Number.NaN, Number.POSITIVE_INFINITY);
    drawEnemyMortarTubeSprite(nanRec.ctx, Number.NaN, 100);
    drawSiegeAmmoCrateSprite(nanRec.ctx, 'he', 100, Number.NaN);
    drawIncomingShellTargetReticle(nanRec.ctx, Number.NaN, 200, { time: Number.NaN });
    drawArcingMortarTracer(nanRec.ctx, Number.NaN, 10, 20, 30, { progress: Number.NaN });
    drawSapperTunnelDustAndSparks(nanRec.ctx, Number.POSITIVE_INFINITY, 10);
    drawBreacherEmpShockwave(nanRec.ctx, 10, Number.NEGATIVE_INFINITY);
    drawBreachingAxeFlash(nanRec.ctx, Number.NaN, Number.NaN);
    check(nanRec.nanCount === 0 && nanRec.ops.length === 0, 'All Wave 41 draw helpers safely guard non-finite coords with 0 NaN');
  }

  // 7. Live passive renderGame wiring across all 3 active siege archetypes + compact serialized wire + Suite 203 clean
  {
    const cleanState = makeCleanGrassMapState(410205);
    const cleanRec = createRecordingCanvas();
    renderGame(
      cleanRec.ctx,
      960,
      640,
      cleanState,
      { x: cleanState.width * TILE_SIZE * 0.5, y: cleanState.height * TILE_SIZE * 0.5, zoom: 1 },
      [],
      { mode: 'select' },
      null,
      false,
      false,
      false
    );
    check(cleanRec.nanCount === 0, 'Empty clean map renderGame emits 0 NaN');
    check(hasNoSuite203GuardedHex(cleanRec), 'Empty clean map renderGame preserves Suite 203 color invariant');

    const snap = makeSampleTacticalSnapshot(cleanState.width, cleanState.height);

    // 7a. Full StrategicSiegeState (mortar_siege) via renderGame
    const mortarState = createInitialStrategicSiegeState(410210, 16);
    launchStrategicRaid(mortarState, {
      snapshot: snap,
      colonyDay: 16,
      colonyWealth: 18500,
      forceArchetype: 'mortar_siege',
    });
    const liveMortarGame = makeCleanGrassMapState(410210);
    (liveMortarGame as unknown as Record<string, unknown>).livingExpansion = {
      strategicSiege: mortarState,
    };
    const beforeMortar = JSON.stringify((liveMortarGame as unknown as Record<string, unknown>).livingExpansion);
    const liveMortarRec = createRecordingCanvas();
    renderGame(
      liveMortarRec.ctx,
      960,
      640,
      liveMortarGame,
      { x: liveMortarGame.width * TILE_SIZE * 0.5, y: liveMortarGame.height * TILE_SIZE * 0.5, zoom: 0.45 },
      [],
      { mode: 'select' },
      null,
      false,
      false,
      false
    );
    const afterMortar = JSON.stringify((liveMortarGame as unknown as Record<string, unknown>).livingExpansion);
    check(beforeMortar === afterMortar, 'Live mortar_siege renderGame is 100% read-only (0 state mutation)');
    check(liveMortarRec.nanCount === 0, 'Live mortar_siege renderGame emits 0 NaN');
    check(liveMortarRec.saveCount === liveMortarRec.restoreCount, 'Live mortar_siege renderGame balances save/restore');
    check(hasNoSuite203GuardedHex(liveMortarRec), 'Live mortar_siege renderGame never leaks Suite 203 guarded hexes');
    check(
      liveMortarRec.fillStyles.has('#a18868') &&
        liveMortarRec.strokeStyles.has('#b91c1c') &&
        liveMortarRec.ops.some((op) => op.startsWith('quadraticCurveTo(')),
      'Live mortar_siege renderGame draws staging camp, crimson reticle & arcing mortar tracer'
    );

    // 7b. Serialized JSON string wire format (wall_sapper)
    const sapperState = createInitialStrategicSiegeState(410211, 16);
    launchStrategicRaid(sapperState, {
      snapshot: snap,
      colonyDay: 16,
      colonyWealth: 18500,
      forceArchetype: 'wall_sapper',
    });
    const sapperJson = serializeStrategicSiegeState(sapperState);
    const liveSapperGame = makeCleanGrassMapState(410211);
    (liveSapperGame as unknown as Record<string, unknown>).livingExpansion = {
      strategicSiege: sapperJson,
    };
    const sapRec = createRecordingCanvas();
    drawLiveStrategicSiegeFx(
      sapRec.ctx,
      liveSapperGame,
      0,
      liveSapperGame.width,
      0,
      liveSapperGame.height,
      3.5,
      false,
      false
    );
    check(
      sapRec.nanCount === 0 &&
        sapRec.saveCount === sapRec.restoreCount &&
        hasNoSuite203GuardedHex(sapRec) &&
        sapRec.fillStyles.has('#a8a29e') &&
        sapRec.strokeStyles.has('#facc15'),
      'Serialized wire JSON string wall_sapper renders tunnel dust plume & pickaxe sparks cleanly'
    );

    // 7c. Parsed compact wire object (drop_pod_breacher)
    const breacherState = createInitialStrategicSiegeState(410212, 16);
    launchStrategicRaid(breacherState, {
      snapshot: snap,
      colonyDay: 16,
      colonyWealth: 18500,
      forceArchetype: 'drop_pod_breacher',
    });
    const breacherWireObj = JSON.parse(serializeStrategicSiegeState(breacherState));
    const liveBreacherGame = makeCleanGrassMapState(410212);
    (liveBreacherGame as unknown as Record<string, unknown>).livingExpansion = {
      strategicSiege: breacherWireObj,
    };
    const brRec = createRecordingCanvas();
    drawLiveStrategicSiegeFx(
      brRec.ctx,
      liveBreacherGame,
      0,
      liveBreacherGame.width,
      0,
      liveBreacherGame.height,
      2.4,
      false,
      false
    );
    check(
      brRec.nanCount === 0 &&
        brRec.saveCount === brRec.restoreCount &&
        hasNoSuite203GuardedHex(brRec) &&
        brRec.strokeStyles.has('#38bdf8') &&
        brRec.strokeStyles.has('#f8fafc'),
      'Compact wire object drop_pod_breacher renders #38bdf8 EMP shockwave & breaching axe flash cleanly'
    );
  }

  // 8. Static source audit on Wave 41 section in renderer.ts
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const marker = '// Wave 41 Track 2 — 2.5D Strategic Enemy Sieges, Sappers & Breachers FX';
    const startIdx = src.indexOf(marker);
    check(startIdx > 0, 'Wave 41 Track 2 section header exists in src/game/renderer.ts');
    const wave41Chunk = startIdx > 0 ? src.slice(startIdx) : '';
    check(!wave41Chunk.includes('Math.random'), 'Wave 41 renderer code contains 0 Math.random() calls');
    check(
      !wave41Chunk.toLowerCase().includes('#e11d48') &&
        !wave41Chunk.toLowerCase().includes('#dc2626') &&
        !wave41Chunk.toLowerCase().includes('#4338ca'),
      'Wave 41 renderer code contains 0 Suite 203 guarded hex colors'
    );
    check(
      !src.includes("from './liveRuntimeBridge'") && !src.includes('from "./liveRuntimeBridge"'),
      'src/game/renderer.ts has 0 liveRuntimeBridge imports'
    );
  }

  return { passed, failed };
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  const { passed, failed } = runWave41SiegeFx25dTests();
  console.log(`Wave 41 2.5D Strategic Siege FX Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}
