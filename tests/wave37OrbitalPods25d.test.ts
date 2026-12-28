import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE37_ORBITAL_POD_IDS,
  drawLiveCommsOrbitalPods,
  drawWave37OrbitalPodSprite,
  isWave37OrbitalPodType,
  renderGame,
  type Wave37OrbitalPodId,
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

function makeCleanGrassMapState(seed = 370301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Orbital Watch',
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
  state.gameTime = 510.25;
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

export function runWave37OrbitalPods25dTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`  [FAIL] wave37OrbitalPods25d: ${label}`);
    }
  };

  // 1. Catalog coverage & type guard
  check(
    WAVE37_ORBITAL_POD_IDS.length === 4,
    `WAVE37_ORBITAL_POD_IDS exposes all 4 orbital/pod structures (got ${WAVE37_ORBITAL_POD_IDS.length})`
  );
  for (const id of WAVE37_ORBITAL_POD_IDS) {
    check(isWave37OrbitalPodType(id), `isWave37OrbitalPodType('${id}') returns true`);
  }
  check(!isWave37OrbitalPodType('autodoor'), "isWave37OrbitalPodType('autodoor') returns false");
  check(!isWave37OrbitalPodType(null), 'isWave37OrbitalPodType(null) returns false');

  // 2. All 4 sprites render distinctly, deterministically, with 0 NaN & balanced save/restore
  const signatures = new Set<string>();
  const expectedColors: Record<Wave37OrbitalPodId, string[]> = {
    comms_console: ['#334155', '#cbd5e1', '#22d3ee'],
    orbital_trade_beacon: ['#334155', '#0284c7', '#22d3ee'],
    pod_launcher: ['#334155', '#f59e0b', '#fb923c'],
    transport_pod: ['#64748b', '#cbd5e1', '#38bdf8'],
  };

  for (const kind of WAVE37_ORBITAL_POD_IDS) {
    const recA = createRecordingCanvas();
    const recB = createRecordingCanvas();
    drawWave37OrbitalPodSprite(recA.ctx, kind, 128, 160, {
      powered: true,
      fuelChemfuel: 90,
      hasPod: kind === 'pod_launcher',
      showTradeRing: true,
      time: 4.5,
      lowPerf: false,
      tileX: 4,
      tileY: 5,
    });
    drawWave37OrbitalPodSprite(recB.ctx, kind, 128, 160, {
      powered: true,
      fuelChemfuel: 90,
      hasPod: kind === 'pod_launcher',
      showTradeRing: true,
      time: 4.5,
      lowPerf: false,
      tileX: 4,
      tileY: 5,
    });

    check(recA.ops.length > 10, `sprite '${kind}' emits substantive 2.5D canvas ops`);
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
  check(signatures.size === 4, `All 4 Wave 37 structures produce distinct 2.5D silhouettes (got ${signatures.size})`);

  // 3. Comms Console: rotating parabolic dish + cyan radio arcs when powered vs blackout & reducedMotion/lowPerf
  {
    const cT1 = createRecordingCanvas();
    const cT2 = createRecordingCanvas();
    const cRM1 = createRecordingCanvas();
    const cRM2 = createRecordingCanvas();
    const cLow = createRecordingCanvas();
    const cOff1 = createRecordingCanvas();
    const cOff2 = createRecordingCanvas();
    const cHailed = createRecordingCanvas();

    drawWave37OrbitalPodSprite(cT1.ctx, 'comms_console', 96, 96, { powered: true, time: 1.0, lowPerf: false });
    drawWave37OrbitalPodSprite(cT2.ctx, 'comms_console', 96, 96, { powered: true, time: 2.2, lowPerf: false });
    drawWave37OrbitalPodSprite(cRM1.ctx, 'comms_console', 96, 96, { powered: true, time: 1.0, reducedMotion: true });
    drawWave37OrbitalPodSprite(cRM2.ctx, 'comms_console', 96, 96, { powered: true, time: 8.5, reducedMotion: true });
    drawWave37OrbitalPodSprite(cLow.ctx, 'comms_console', 96, 96, { powered: true, time: 1.0, lowPerf: true });
    drawWave37OrbitalPodSprite(cOff1.ctx, 'comms_console', 96, 96, { powered: false, time: 1.0 });
    drawWave37OrbitalPodSprite(cOff2.ctx, 'comms_console', 96, 96, { powered: false, time: 5.5 });
    drawWave37OrbitalPodSprite(cHailed.ctx, 'comms_console', 96, 96, {
      powered: true,
      hasActiveShip: true,
      shipHailed: true,
      time: 1.0,
    });

    check(cT1.strokeStyles.has('#22d3ee'), 'Powered comms_console strokes cyan radio arcs (#22d3ee)');
    check(cT1.ops.some((op) => op.startsWith('rotate(')), 'comms_console rotates parabolic dish');
    check(cT1.ops.join('|') !== cT2.ops.join('|'), 'Powered comms_console dish & radio arcs animate deterministically');
    check(cRM1.ops.join('|') === cRM2.ops.join('|'), 'comms_console freezes dish rotation in reducedMotion');
    check(cLow.ops.length < cT1.ops.length, 'comms_console culls radio arcs in lowPerf');
    check(
      cOff1.fillStyles.has('#f59e0b') && !cOff1.strokeStyles.has('#22d3ee'),
      'Blackout comms_console drops cyan radio arcs and shows amber standby LED (#f59e0b)'
    );
    check(cOff1.ops.join('|') === cOff2.ops.join('|'), 'Blackout comms_console halts dish rotation across time');
    check(
      cHailed.strokeStyles.has('#38bdf8') && cHailed.fillStyles.has('#fbbf24'),
      'Hailed orbital ship shifts comms_console signal arc to #38bdf8 and lock LED to #fbbf24'
    );
  }

  // 4. Orbital Trade Beacon: pulsing cyan/amber dome + radius-7 trade ring + drop-pod landing glow
  {
    const bPow = createRecordingCanvas();
    const bLow = createRecordingCanvas();
    const bNoRing = createRecordingCanvas();
    const bOff = createRecordingCanvas();
    const bShip = createRecordingCanvas();
    const bDrop = createRecordingCanvas();

    drawWave37OrbitalPodSprite(bPow.ctx, 'orbital_trade_beacon', 160, 160, {
      powered: true,
      showTradeRing: true,
      time: 2.0,
      lowPerf: false,
    });
    drawWave37OrbitalPodSprite(bLow.ctx, 'orbital_trade_beacon', 160, 160, {
      powered: true,
      showTradeRing: true,
      time: 2.0,
      lowPerf: true,
    });
    drawWave37OrbitalPodSprite(bNoRing.ctx, 'orbital_trade_beacon', 160, 160, {
      powered: true,
      showTradeRing: false,
      time: 2.0,
      lowPerf: false,
    });
    drawWave37OrbitalPodSprite(bOff.ctx, 'orbital_trade_beacon', 160, 160, {
      powered: false,
      showTradeRing: true,
      time: 2.0,
    });
    drawWave37OrbitalPodSprite(bShip.ctx, 'orbital_trade_beacon', 160, 160, {
      powered: true,
      hasActiveShip: true,
      showTradeRing: true,
      time: 2.0,
    });
    drawWave37OrbitalPodSprite(bDrop.ctx, 'orbital_trade_beacon', 160, 160, {
      powered: true,
      landing: true,
      time: 2.0,
    });

    const expectedRadiusStr = (7 * TILE_SIZE).toFixed(3);
    check(
      bPow.ops.some((op) => op.startsWith('arc(') && op.includes(expectedRadiusStr)),
      `Powered orbital_trade_beacon draws radius-7 trade ring (${expectedRadiusStr}px)`
    );
    check(
      bPow.ops.some((op) => op.startsWith('setLineDash([7.000,5.000])')),
      'Powered orbital_trade_beacon uses dashed stroke for subtle radius-7 ring'
    );
    check(bLow.ops.length < bPow.ops.length, 'orbital_trade_beacon culls trade ring & halo in lowPerf');
    check(bNoRing.ops.length < bPow.ops.length, 'orbital_trade_beacon respects showTradeRing=false');
    check(
      bOff.fillStyles.has('#f59e0b') && !bOff.fillStyles.has('#22d3ee'),
      'Unpowered orbital_trade_beacon renders amber standby dome without cyan glow'
    );
    check(
      bShip.strokeStyles.has('#fbbf24'),
      'Active orbital ship tints orbital_trade_beacon trade ring to amber (#fbbf24)'
    );
    check(
      bDrop.ops.length > bPow.ops.length && bDrop.strokeStyles.has('#fbbf24') && bDrop.strokeStyles.has('#38bdf8'),
      'orbital_trade_beacon with landing=true renders orbital drop-pod landing glow & reticle'
    );
  }

  // 5. Pod Launcher & Transport Pod: cradle + fuel gauge + seated pod + fiery launch streak + drop-pod landing
  {
    const lEmpty = createRecordingCanvas();
    const lPod = createRecordingCanvas();
    const lLaunch = createRecordingCanvas();
    const pIdle = createRecordingCanvas();
    const pLaunch1 = createRecordingCanvas();
    const pLaunch2 = createRecordingCanvas();
    const pLaunchLow = createRecordingCanvas();
    const pLanding = createRecordingCanvas();

    drawWave37OrbitalPodSprite(lEmpty.ctx, 'pod_launcher', 192, 128, {
      fuelChemfuel: 0,
      hasPod: false,
      time: 3.0,
    });
    drawWave37OrbitalPodSprite(lPod.ctx, 'pod_launcher', 192, 128, {
      fuelChemfuel: 150,
      hasPod: true,
      time: 3.0,
    });
    drawWave37OrbitalPodSprite(lLaunch.ctx, 'pod_launcher', 192, 128, {
      fuelChemfuel: 90,
      hasPod: true,
      launching: true,
      launchProgress: 0.45,
      time: 3.0,
    });
    drawWave37OrbitalPodSprite(pIdle.ctx, 'transport_pod', 224, 128, {
      fuelChemfuel: 75,
      time: 3.0,
    });
    drawWave37OrbitalPodSprite(pLaunch1.ctx, 'transport_pod', 224, 128, {
      launching: true,
      time: 1.1,
    });
    drawWave37OrbitalPodSprite(pLaunch2.ctx, 'transport_pod', 224, 128, {
      launching: true,
      time: 1.5,
    });
    drawWave37OrbitalPodSprite(pLaunchLow.ctx, 'transport_pod', 224, 128, {
      launching: true,
      time: 1.1,
      lowPerf: true,
    });
    drawWave37OrbitalPodSprite(pLanding.ctx, 'transport_pod', 224, 128, {
      dropPodLanding: true,
      time: 2.4,
    });

    check(lPod.ops.length > lEmpty.ops.length, 'pod_launcher renders seated rocket pod when hasPod=true');
    check(lPod.fillStyles.has('#38bdf8'), 'Full-fuel pod_launcher paints cyan full-gauge bar (#38bdf8)');
    check(
      lLaunch.fillStyles.has('#f97316') && lLaunch.fillStyles.has('#fbbf24') && lLaunch.fillStyles.has('#fef9c3'),
      'Launching pod_launcher paints fiery orange/amber/white-hot launch streak'
    );
    check(pLaunch1.ops.length > pIdle.ops.length, 'Launching transport_pod emits fiery exhaust streak ops');
    check(pLaunch1.ops.join('|') !== pLaunch2.ops.join('|'), 'Launching transport_pod animates deterministically');
    check(pLaunchLow.ops.length < pLaunch1.ops.length, 'Launching transport_pod culls exhaust embers/glow in lowPerf');
    check(
      pLanding.strokeStyles.has('#fb923c') &&
        pLanding.strokeStyles.has('#fde047') &&
        pLanding.strokeStyles.has('#38bdf8'),
      'Landing transport_pod paints orbital reentry heat shield & drop-pod landing glow'
    );
  }

  // 6. NaN safety guards
  {
    const nanCoord = createRecordingCanvas();
    drawWave37OrbitalPodSprite(nanCoord.ctx, 'comms_console', Number.NaN, 100, { time: 1.0 });
    check(nanCoord.ops.length === 0 && nanCoord.nanCount === 0, 'NaN px/py guard exits with 0 ops and 0 NaNs');

    const nanOpts = createRecordingCanvas();
    drawWave37OrbitalPodSprite(nanOpts.ctx, 'pod_launcher', 96, 96, {
      time: Number.NaN,
      fuelChemfuel: Number.NaN,
      maxFuelChemfuel: Number.NaN,
      launchProgress: Number.NaN,
      tradeRadiusTiles: Number.NaN,
      tileX: Number.NaN,
      tileY: Number.NaN,
      launching: true,
    });
    check(nanOpts.ops.length > 0 && nanOpts.nanCount === 0, 'NaN options sanitize cleanly with 0 NaN draw calls');
  }

  // 7. Live renderGame + drawLiveCommsOrbitalPods integration (empty-state clean + populated + blackout)
  {
    const emptyState = makeCleanGrassMapState(370302);
    const cam = { x: 12 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.0 };

    const hookEmpty = createRecordingCanvas();
    drawLiveCommsOrbitalPods(hookEmpty.ctx, emptyState, 0, 24, 0, 24, 10.0, true, false, false);
    check(hookEmpty.ops.length === 0, 'drawLiveCommsOrbitalPods emits 0 ops on empty state');

    const emptyRec = createRecordingCanvas();
    renderGame(emptyRec.ctx, 960, 640, emptyState, cam, [], { mode: 'select' }, null, false, false, false);
    check(emptyRec.nanCount === 0, 'Empty renderGame emits 0 NaNs');
    check(
      !emptyRec.fillStyles.has('#e11d48') &&
        !emptyRec.fillStyles.has('#dc2626') &&
        !emptyRec.fillStyles.has('#4338ca'),
      'Empty renderGame preserves Suite 203 color invariant'
    );

    const liveState = makeCleanGrassMapState(370303);
    (liveState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      commsOrbital: {
        version: 1,
        currentDay: 18,
        gridPowered: true,
        activeShip: {
          id: 'ship_1',
          name: 'Aurora Bulk Freighter',
          archetype: 'bulk_goods',
          hailed: true,
        },
        structures: [
          { uid: 'cc_1', id: 'comms_console', x: 10, y: 11, hp: 250, fuelChemfuel: 0, hasPod: false },
          { uid: 'tb_1', id: 'orbital_trade_beacon', x: 12, y: 11, hp: 100, fuelChemfuel: 0, hasPod: false },
          { uid: 'pl_1', id: 'pod_launcher', x: 14, y: 11, hp: 180, fuelChemfuel: 120, hasPod: true },
          { uid: 'tp_1', id: 'transport_pod', x: 15, y: 11, hp: 120, fuelChemfuel: 90, hasPod: false, landing: true },
        ],
        podMissions: [{ id: 'pm_1', day: 18, kind: 'gift_pod', launcherUid: 'pl_1' }],
        tradeReceipts: [{ id: 'tr_1', day: 18, side: 'buy' }],
      },
    };
    // Also place a tile-level comms_console at (9, 11) with powered=true to verify drawStructure dispatch
    // and place a duplicate at (10, 11) to verify no double-draw
    liveState.tiles[11][9].structure = {
      type: 'comms_console' as unknown as Structure['type'],
      hp: 250,
      maxHp: 250,
      powered: true,
    } as unknown as Structure;
    liveState.tiles[11][10].structure = {
      type: 'comms_console' as unknown as Structure['type'],
      hp: 250,
      maxHp: 250,
      powered: true,
    } as unknown as Structure;

    const liveRec = createRecordingCanvas();
    renderGame(liveRec.ctx, 960, 640, liveState, cam, [], { mode: 'select' }, null, false, false, false);
    check(liveRec.nanCount === 0, 'Populated Wave 37 live renderGame emits 0 NaNs');
    check(liveRec.ops.length > emptyRec.ops.length, 'Populated Wave 37 live renderGame draws all orbital/pod sprites');
    check(
      liveRec.strokeStyles.has('#22d3ee') &&
        liveRec.fillStyles.has('#f97316') &&
        liveRec.strokeStyles.has('#fbbf24') &&
        liveRec.strokeStyles.has('#38bdf8'),
      'Populated live renderGame paints comms radio arcs, trade beacon ring/landing glow & fiery pod launch streak'
    );

    // Blackout flip via commsOrbital.gridPowered = false
    const blackoutHook = createRecordingCanvas();
    (
      (liveState as unknown as { livingExpansion: { commsOrbital: { gridPowered: boolean } } }).livingExpansion
        .commsOrbital
    ).gridPowered = false;
    liveState.tiles[11][9].structure = null;
    liveState.tiles[11][10].structure = null;
    drawLiveCommsOrbitalPods(blackoutHook.ctx, liveState, 0, 24, 0, 24, 10.0, false, false, false);
    check(blackoutHook.nanCount === 0, 'Blackout drawLiveCommsOrbitalPods emits 0 NaNs');
    check(
      blackoutHook.fillStyles.has('#f59e0b') && !blackoutHook.strokeStyles.has('#22d3ee'),
      'Blackout drawLiveCommsOrbitalPods paints amber standby LEDs & disables cyan radio arcs'
    );
  }

  // 8. Static source audit on Wave 37 section in renderer.ts
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const markerIdx = src.indexOf('WAVE 37 TRACK 3:');
    check(markerIdx > 0, 'WAVE 37 TRACK 3 section marker found in src/game/renderer.ts');
    const wave37Slice = markerIdx > 0 ? src.slice(markerIdx) : '';
    check(!wave37Slice.includes('Math.random'), 'Wave 37 renderer code contains 0 Math.random() calls');
    check(!wave37Slice.includes('liveRuntimeBridge'), 'Wave 37 renderer code adds 0 liveRuntimeBridge imports');
    check(
      !wave37Slice.toLowerCase().includes('#e11d48') &&
        !wave37Slice.toLowerCase().includes('#dc2626') &&
        !wave37Slice.toLowerCase().includes('#4338ca'),
      'Wave 37 renderer code contains 0 Suite 203 guarded hex colors'
    );
  }

  console.log(`Wave 37 Orbital & Pods 2.5D tests: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

const isCliEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isCliEntry) {
  const res = runWave37OrbitalPods25dTests();
  if (res.failed > 0) {
    process.exit(1);
  }
}
