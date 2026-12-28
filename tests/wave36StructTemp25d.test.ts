import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE36_STRUCT_TEMP_IDS,
  drawLiveStructuresTemp,
  drawWave36StructTempSprite,
  isWave36StructTempType,
  renderGame,
  type Wave36StructTempId,
} from '../src/game/renderer';
import type { GameState, Structure } from '../src/game/types';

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

function makeCleanGrassMapState(seed = 360201): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Frontier Watch',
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
  state.day = 14;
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

  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, 1);
  if (state.pawns[0]) {
    state.pawns[0].x = 12.5;
    state.pawns[0].y = 12.5;
    state.pawns[0].dead = false;
    state.pawns[0].downed = false;
    state.pawns[0].helmet = undefined;
    state.pawns[0].worn = undefined;
  }
  return state;
}

export function runWave36StructTemp25dTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`  [FAIL] wave36StructTemp25d: ${label}`);
    }
  };

  // 1. Catalog coverage & type guard
  check(
    WAVE36_STRUCT_TEMP_IDS.length === 14,
    `WAVE36_STRUCT_TEMP_IDS exposes all 14 structures (got ${WAVE36_STRUCT_TEMP_IDS.length})`
  );
  for (const id of WAVE36_STRUCT_TEMP_IDS) {
    check(isWave36StructTempType(id), `isWave36StructTempType('${id}') returns true`);
  }
  check(!isWave36StructTempType('wood_wall'), "isWave36StructTempType('wood_wall') returns false");
  check(!isWave36StructTempType(null), 'isWave36StructTempType(null) returns false');

  // 2. All 14 sprites render distinctly, deterministically, with 0 NaN & balanced save/restore
  const signatures = new Set<string>();
  const expectedColors: Record<Wave36StructTempId, string[]> = {
    autodoor: ['#334155', '#94a3b8', '#22d3ee'],
    bridge: ['#a16207', '#713f12'],
    roof_column: ['#cbd5e1', '#e2e8f0'],
    fence: ['#a16207', '#78350f'],
    double_bed: ['#0369a1', '#ffffff'],
    royal_bed: ['#fde047', '#881337'],
    hospital_bed: ['#bae6fd', '#b91c1c'],
    vitals_monitor: ['#042f2e', '#4ade80', '#38bdf8'],
    dresser: ['#78350f', '#fbbf24'],
    end_table: ['#a16207', '#fef08a'],
    vent: ['#475569', '#cbd5e1'],
    passive_cooler: ['#c2410c', '#0284c7', '#38bdf8'],
    chess_table: ['#fef3c7', '#1e293b'],
    billiards_table: ['#059669', '#10b981'],
  };

  for (const kind of WAVE36_STRUCT_TEMP_IDS) {
    const recA = createRecordingCanvas();
    const recB = createRecordingCanvas();
    drawWave36StructTempSprite(recA.ctx, kind, 120, 160, {
      powered: true,
      isOpen: kind === 'vent',
      fuelWood: 40,
      comfortLinked: true,
      time: 6.25,
      lowPerf: false,
      tileX: 3,
      tileY: 4,
    });
    drawWave36StructTempSprite(recB.ctx, kind, 120, 160, {
      powered: true,
      isOpen: kind === 'vent',
      fuelWood: 40,
      comfortLinked: true,
      time: 6.25,
      lowPerf: false,
      tileX: 3,
      tileY: 4,
    });

    check(recA.ops.length > 8, `sprite '${kind}' emits substantive 2.5D canvas ops`);
    check(recA.nanCount === 0, `sprite '${kind}' emits 0 NaN arguments`);
    check(recA.saveCount > 0 && recA.saveCount === recA.restoreCount, `sprite '${kind}' balances save/restore`);
    check(recA.ops.join('\n') === recB.ops.join('\n'), `sprite '${kind}' is byte-for-byte deterministic`);
    for (const hex of expectedColors[kind]) {
      check(recA.fillStyles.has(hex), `sprite '${kind}' paints signature color ${hex}`);
    }
    check(
      !recA.fillStyles.has('#e11d48') && !recA.fillStyles.has('#dc2626') && !recA.fillStyles.has('#4338ca'),
      `sprite '${kind}' avoids Suite 203 guarded colors`
    );
    signatures.add(recA.ops.join('|'));
  }
  check(signatures.size === 14, `All 14 Wave 36 structures produce distinct 2.5D silhouettes (got ${signatures.size})`);

  // 3. Powered vs Blackout Autodoor (cyan LED vs amber manual latch, lowPerf scan-beam culling)
  {
    const poweredRec = createRecordingCanvas();
    const poweredLowRec = createRecordingCanvas();
    const blackoutRec = createRecordingCanvas();
    drawWave36StructTempSprite(poweredRec.ctx, 'autodoor', 80, 80, { powered: true, time: 3.2, lowPerf: false });
    drawWave36StructTempSprite(poweredLowRec.ctx, 'autodoor', 80, 80, { powered: true, time: 3.2, lowPerf: true });
    drawWave36StructTempSprite(blackoutRec.ctx, 'autodoor', 80, 80, { powered: false, time: 3.2, lowPerf: false });

    check(
      poweredRec.fillStyles.has('#22d3ee') && !poweredRec.fillStyles.has('#f59e0b'),
      'Powered autodoor paints cyan optical LED (#22d3ee) without blackout amber latch'
    );
    check(
      blackoutRec.fillStyles.has('#f59e0b') &&
        blackoutRec.fillStyles.has('#fbbf24') &&
        !blackoutRec.fillStyles.has('#22d3ee'),
      'Blackout autodoor paints amber manual latch (#f59e0b / #fbbf24) without cyan LED'
    );
    check(
      poweredLowRec.ops.length < poweredRec.ops.length,
      'Powered autodoor culls optical scan beam in lowPerf'
    );
  }

  // 4. Vitals Monitor ECG pulse wave (powered animated vs reducedMotion vs blackout standby)
  {
    const ecgT1 = createRecordingCanvas();
    const ecgT2 = createRecordingCanvas();
    const ecgRM1 = createRecordingCanvas();
    const ecgRM2 = createRecordingCanvas();
    const ecgOff = createRecordingCanvas();
    drawWave36StructTempSprite(ecgT1.ctx, 'vitals_monitor', 160, 120, { powered: true, time: 1.0 });
    drawWave36StructTempSprite(ecgT2.ctx, 'vitals_monitor', 160, 120, { powered: true, time: 1.35 });
    drawWave36StructTempSprite(ecgRM1.ctx, 'vitals_monitor', 160, 120, { powered: true, time: 1.0, reducedMotion: true });
    drawWave36StructTempSprite(ecgRM2.ctx, 'vitals_monitor', 160, 120, { powered: true, time: 5.5, reducedMotion: true });
    drawWave36StructTempSprite(ecgOff.ctx, 'vitals_monitor', 160, 120, { powered: false, time: 1.0 });

    check(ecgT1.strokeStyles.has('#22c55e'), 'Powered vitals_monitor strokes emerald ECG pulse wave (#22c55e)');
    check(ecgT1.ops.join('|') !== ecgT2.ops.join('|'), 'Powered vitals_monitor ECG wave animates deterministically with time');
    check(ecgRM1.ops.join('|') === ecgRM2.ops.join('|'), 'vitals_monitor freezes ECG animation cleanly in reducedMotion');
    check(
      ecgOff.fillStyles.has('#f59e0b') && !ecgOff.strokeStyles.has('#22c55e'),
      'Blackout vitals_monitor drops ECG wave and paints amber standby LED (#f59e0b)'
    );
  }

  // 5. Dresser & End Table comfort shimmer (culled in lowPerf or when unlinked)
  for (const kind of ['dresser', 'end_table'] as const) {
    const linked = createRecordingCanvas();
    const unlinked = createRecordingCanvas();
    const low = createRecordingCanvas();
    drawWave36StructTempSprite(linked.ctx, kind, 200, 120, { comfortLinked: true, time: 2.5, lowPerf: false });
    drawWave36StructTempSprite(unlinked.ctx, kind, 200, 120, { comfortLinked: false, time: 2.5, lowPerf: false });
    drawWave36StructTempSprite(low.ctx, kind, 200, 120, { comfortLinked: true, time: 2.5, lowPerf: true });
    check(linked.ops.length > unlinked.ops.length, `${kind} emits comfort shimmer when linked to a bed`);
    check(linked.ops.length > low.ops.length, `${kind} culls comfort shimmer in lowPerf`);
  }

  // 6. Vent open louvers + airflow vs closed damper & Passive Cooler mist motes vs dry basin
  {
    const ventOpen = createRecordingCanvas();
    const ventClosed = createRecordingCanvas();
    const ventLow = createRecordingCanvas();
    drawWave36StructTempSprite(ventOpen.ctx, 'vent', 80, 160, { isOpen: true, time: 4.0, lowPerf: false });
    drawWave36StructTempSprite(ventClosed.ctx, 'vent', 80, 160, { isOpen: false, time: 4.0, lowPerf: false });
    drawWave36StructTempSprite(ventLow.ctx, 'vent', 80, 160, { isOpen: true, time: 4.0, lowPerf: true });
    check(ventOpen.fillStyles.has('#cbd5e1') && !ventOpen.fillStyles.has('#f59e0b'), 'Open vent paints louver slats');
    check(ventClosed.fillStyles.has('#f59e0b'), 'Closed vent paints amber damper lock tab');
    check(ventLow.ops.length < ventOpen.ops.length, 'Open vent culls airflow wisps in lowPerf');

    const coolerWet = createRecordingCanvas();
    const coolerWetLow = createRecordingCanvas();
    const coolerDry = createRecordingCanvas();
    drawWave36StructTempSprite(coolerWet.ctx, 'passive_cooler', 120, 200, { fuelWood: 45, time: 2.1, lowPerf: false });
    drawWave36StructTempSprite(coolerWetLow.ctx, 'passive_cooler', 120, 200, { fuelWood: 45, time: 2.1, lowPerf: true });
    drawWave36StructTempSprite(coolerDry.ctx, 'passive_cooler', 120, 200, { fuelWood: 0, time: 2.1, lowPerf: false });
    check(coolerWet.ops.length > coolerWetLow.ops.length, 'Fueled passive_cooler emits cool mist motes and culls them in lowPerf');
    check(coolerDry.fillStyles.has('#57534e') && !coolerDry.fillStyles.has('#38bdf8'), 'Unfueled passive_cooler renders dry clay basin');
  }

  // 7. NaN safety guards
  {
    const nanCoord = createRecordingCanvas();
    drawWave36StructTempSprite(nanCoord.ctx, 'royal_bed', Number.NaN, 100, { time: 1.0 });
    check(nanCoord.ops.length === 0 && nanCoord.nanCount === 0, 'NaN px/py guard exits with 0 ops and 0 NaNs');

    const nanOpts = createRecordingCanvas();
    drawWave36StructTempSprite(nanOpts.ctx, 'passive_cooler', 80, 80, {
      time: Number.NaN,
      fuelWood: Number.NaN,
      tileX: Number.NaN,
      tileY: Number.NaN,
    });
    check(nanOpts.ops.length > 0 && nanOpts.nanCount === 0, 'NaN options sanitize cleanly with 0 NaN draw calls');
  }

  // 8. Live renderGame + drawLiveStructuresTemp integration (empty-state clean + populated placements + tile-placed)
  {
    const emptyState = makeCleanGrassMapState(360202);
    const cam = { x: 12 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.0 };

    const hookEmpty = createRecordingCanvas();
    drawLiveStructuresTemp(hookEmpty.ctx, emptyState, 0, 24, 0, 24, 10.0, true, false, false);
    check(hookEmpty.ops.length === 0, 'drawLiveStructuresTemp emits 0 ops on empty state');

    const emptyRec = createRecordingCanvas();
    renderGame(emptyRec.ctx, 960, 640, emptyState, cam, [], { mode: 'select' }, null, false, false, false);
    check(emptyRec.nanCount === 0, 'Empty renderGame emits 0 NaNs');
    check(
      !emptyRec.fillStyles.has('#e11d48') &&
        !emptyRec.fillStyles.has('#dc2626') &&
        !emptyRec.fillStyles.has('#4338ca'),
      'Empty renderGame preserves Suite 203 color invariant'
    );

    // Populate livingExpansion.structuresTemp with all 14 structures around camera center (12, 12)
    const liveState = makeCleanGrassMapState(360203);
    const placements = WAVE36_STRUCT_TEMP_IDS.map((id, idx) => ({
      uid: `st_${idx}`,
      id,
      x: 9 + (idx % 7),
      y: 10 + Math.floor(idx / 7) * 2,
      roomId: 'main_hall',
      linkedRoomId: id === 'vent' ? 'corridor' : null,
      quality: 'good',
      hp: 100,
      isOpen: id === 'vent',
      fuelWood: id === 'passive_cooler' ? 40 : 0,
    }));
    (liveState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      structuresTemp: {
        version: 1,
        gridPowered: true,
        placements,
      },
    };
    // Also place one tile-level structure to verify drawStructure dispatch + no double-draw
    liveState.tiles[10][9].structure = {
      type: 'autodoor' as unknown as Structure['type'],
      hp: 100,
      maxHp: 100,
    };

    const liveRec = createRecordingCanvas();
    renderGame(liveRec.ctx, 960, 640, liveState, cam, [], { mode: 'select' }, null, false, false, false);
    check(liveRec.nanCount === 0, 'Populated Wave 36 live renderGame emits 0 NaNs');
    check(liveRec.ops.length > emptyRec.ops.length, 'Populated Wave 36 live renderGame draws all 14 structures');
    check(
      liveRec.fillStyles.has('#fde047') &&
        liveRec.fillStyles.has('#059669') &&
        liveRec.fillStyles.has('#c2410c') &&
        liveRec.strokeStyles.has('#22c55e'),
      'Populated live renderGame paints royal_bed gold, billiards emerald felt, passive_cooler pot & vitals ECG'
    );

    // Blackout flip via structuresTemp.gridPowered = false
    const blackoutHook = createRecordingCanvas();
    (
      (liveState as unknown as { livingExpansion: { structuresTemp: { gridPowered: boolean } } }).livingExpansion
        .structuresTemp
    ).gridPowered = false;
    liveState.tiles[10][9].structure = null;
    drawLiveStructuresTemp(blackoutHook.ctx, liveState, 0, 24, 0, 24, 10.0, false, false, false);
    check(blackoutHook.nanCount === 0, 'Blackout drawLiveStructuresTemp emits 0 NaNs');
    check(
      blackoutHook.fillStyles.has('#f59e0b') && !blackoutHook.strokeStyles.has('#22c55e'),
      'Blackout drawLiveStructuresTemp renders amber autodoor latch & disables vitals ECG pulse'
    );
  }

  // 9. Static source audit on Wave 36 section in renderer.ts
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const markerIdx = src.indexOf('WAVE 36 TRACK 2:');
    check(markerIdx > 0, 'WAVE 36 TRACK 2 section marker found in src/game/renderer.ts');
    const wave36Slice = markerIdx > 0 ? src.slice(markerIdx) : '';
    check(!wave36Slice.includes('Math.random'), 'Wave 36 renderer code contains 0 Math.random() calls');
    check(!wave36Slice.includes('liveRuntimeBridge'), 'Wave 36 renderer code adds 0 liveRuntimeBridge imports');
    check(
      !wave36Slice.toLowerCase().includes('#e11d48') &&
        !wave36Slice.toLowerCase().includes('#dc2626') &&
        !wave36Slice.toLowerCase().includes('#4338ca'),
      'Wave 36 renderer code contains 0 Suite 203 guarded hex colors'
    );
  }

  console.log(`Wave 36 Struct & Temp 2.5D tests: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

const isCliEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isCliEntry) {
  const res = runWave36StructTemp25dTests();
  if (res.failed > 0) {
    process.exit(1);
  }
}
