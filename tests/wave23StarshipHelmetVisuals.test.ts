import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  SHIP_MODULE_KINDS,
  computeStockpileVisualSlots,
  drawColonistHelmet,
  drawShipModuleStructure,
  drawStockpileItemSprite,
  isShipModuleType,
  renderGame,
  type ShipModuleKind,
  type StockpileItemKind,
} from '../src/game/renderer';
import type { GameState, HelmetItem, Pawn, StructureType } from '../src/game/types';

function makeWave23VisualState(seed = 230223): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Starforge Bastion',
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
  state.day = 15;
  state.hour = 12;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  state.resources = {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
  };
  state.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [], tools: [] };
  state.weaponStash = {};
  state.helmetStash = [];
  state.productionQueue = { serial: 0, flour: 0, picks: 0, tools: 0, orders: [] };
  state.stockDelivery = { items: [], serial: 0 };

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const colonists: Pawn[] = [];
  for (let i = 0; i < 4; i++) {
    const src = baseColonists[i] ?? template;
    colonists.push({
      ...structuredClone(src),
      id: `w23_col_${i + 1}`,
      name: ['Nova', 'Vex', 'Orion', 'Lyra'][i] ?? `Pilot ${i + 1}`,
      faction: 'colony',
      x: 11.5 + i * 2.0,
      y: 17.5,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      joy: 84,
      mood: 85,
      targetMood: 85,
      mentalBreakUntil: 0,
      illness: null,
      scars: [],
      familyIds: [],
      awayOnExpeditionId: null,
      speechBubble: null,
      welcome: undefined,
      carrying: null,
      worn: undefined,
      workGear: undefined,
      helmet: undefined,
      weapon: 'fists',
      path: [],
      job: { type: 'idle', label: 'Idle' },
      thoughts: [],
    });
  }
  state.pawns = colonists;
  markGridDirty(state);
  return state;
}

function putStruct(state: GameState, x: number, y: number, type: StructureType) {
  const maxHp = STRUCTURES[type]?.maxHp ?? 250;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
}

function buildArmoryRoom(state: GameState, x0: number, y0: number, w: number, h: number) {
  const doorX = x0 + Math.floor(w / 2);
  const doorY = y0 + h - 1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const border = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (border) {
        putStruct(state, x, y, x === doorX && y === doorY ? 'door' : 'wood_wall');
      } else {
        state.tiles[y][x].terrain = 'wood_floor';
      }
    }
  }
}

function createRecordingCanvasContext() {
  const nonFiniteCalls: string[] = [];
  const opTrace: string[] = [];
  const fillStylesUsed = new Set<string>();
  const strokeStylesUsed = new Set<string>();
  let drawCalls = 0;
  let quadraticCurves = 0;
  let arcCalls = 0;
  let currentFillStyle = '';
  let currentStrokeStyle = '';

  const record = (name: string, args: unknown[]) => {
    drawCalls++;
    const formatted: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const v = args[i];
      if (typeof v === 'number') {
        if (!Number.isFinite(v)) {
          nonFiniteCalls.push(`${name}(arg[${i}]=${String(v)})`);
        }
        formatted.push(v.toFixed(2));
      } else if (typeof v === 'string') {
        formatted.push(v);
      } else if (Array.isArray(v)) {
        formatted.push(`[${v.map((n) => (typeof n === 'number' ? n.toFixed(1) : String(n))).join(',')}]`);
      }
    }
    opTrace.push(`${name}(${formatted.join(',')})`);
  };

  const makeGradient = (kind: string, args: unknown[]) => {
    record(kind, args);
    return {
      addColorStop: (offset: number, color: string) => {
        if (!Number.isFinite(offset)) {
          nonFiniteCalls.push(`${kind}.addColorStop(offset=${String(offset)})`);
        }
        opTrace.push(`stop(${offset.toFixed(2)},${color})`);
      },
    };
  };

  const mock = {
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(val: unknown) {
      if (typeof val === 'string') {
        currentFillStyle = val;
        fillStylesUsed.add(val.toLowerCase());
        opTrace.push(`fillStyle=${val}`);
      } else {
        currentFillStyle = '[gradient]';
        opTrace.push('fillStyle=[gradient]');
      }
    },
    get strokeStyle() {
      return currentStrokeStyle;
    },
    set strokeStyle(val: unknown) {
      if (typeof val === 'string') {
        currentStrokeStyle = val;
        strokeStylesUsed.add(val.toLowerCase());
        opTrace.push(`strokeStyle=${val}`);
      } else {
        currentStrokeStyle = '[gradient]';
        opTrace.push('strokeStyle=[gradient]');
      }
    },
    set globalAlpha(val: number) {
      if (!Number.isFinite(val)) nonFiniteCalls.push(`globalAlpha=${String(val)}`);
      opTrace.push(`alpha=${val.toFixed(3)}`);
    },
    set lineWidth(val: number) {
      if (!Number.isFinite(val)) nonFiniteCalls.push(`lineWidth=${String(val)}`);
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    globalCompositeOperation: 'source-over',
    save: () => opTrace.push('save'),
    restore: () => opTrace.push('restore'),
    beginPath: () => opTrace.push('beginPath'),
    closePath: () => opTrace.push('closePath'),
    moveTo: (...args: unknown[]) => record('moveTo', args),
    lineTo: (...args: unknown[]) => record('lineTo', args),
    quadraticCurveTo: (...args: unknown[]) => {
      quadraticCurves++;
      record('quadraticCurveTo', args);
    },
    bezierCurveTo: (...args: unknown[]) => record('bezierCurveTo', args),
    arc: (...args: unknown[]) => {
      arcCalls++;
      record('arc', args);
    },
    ellipse: (...args: unknown[]) => record('ellipse', args),
    rect: (...args: unknown[]) => record('rect', args),
    roundRect: (...args: unknown[]) => record('roundRect', args),
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    clearRect: (...args: unknown[]) => record('clearRect', args),
    fill: () => record('fill', [currentFillStyle]),
    stroke: () => record('stroke', [currentStrokeStyle]),
    clip: () => opTrace.push('clip'),
    translate: (...args: unknown[]) => record('translate', args),
    rotate: (...args: unknown[]) => record('rotate', args),
    scale: (...args: unknown[]) => record('scale', args),
    setLineDash: (segs: number[]) => record('setLineDash', [segs]),
    fillText: (text: string, x: number, y: number) => record('fillText', [text, x, y]),
    strokeText: (text: string, x: number, y: number) => record('strokeText', [text, x, y]),
    measureText: (text: string) => ({ width: String(text).length * 5.6 }),
    createRadialGradient: (...args: unknown[]) => makeGradient('createRadialGradient', args),
    createLinearGradient: (...args: unknown[]) => makeGradient('createLinearGradient', args),
    drawImage: (...args: unknown[]) => record('drawImage', args),
  };

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    nonFiniteCalls,
    opTrace,
    fillStylesUsed,
    strokeStylesUsed,
    getDrawCalls: () => drawCalls,
    getQuadraticCurves: () => quadraticCurves,
    getArcCalls: () => arcCalls,
  };
}

export function runWave23StarshipHelmetVisualsTests() {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave23StarshipHelmetVisuals FAIL: ${msg}`);
  };

  // =========================================================================
  // 1. Static Renderer Invariant: ZERO Math.random() in src/game/renderer.ts
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const source = readFileSync(rendererPath, 'utf8');
    const matches = source.match(/Math\.random\s*\(/g) ?? [];
    check(
      matches.length === 0,
      `Expected 0 Math.random() calls in src/game/renderer.ts, found ${matches.length}`
    );
  }

  // =========================================================================
  // 2. All 5 Modular Starship Module Sprites (Calm, Connected & Active Launch)
  // =========================================================================
  {
    check(
      SHIP_MODULE_KINDS.length === 5 &&
        SHIP_MODULE_KINDS.every((k) => isShipModuleType(k)) &&
        !isShipModuleType('wood_wall') &&
        !isShipModuleType(undefined),
      'isShipModuleType recognizes all 5 modular starship structures cleanly'
    );

    const s = makeWave23VisualState(2301);
    const traces = new Map<ShipModuleKind, string>();

    for (const kind of SHIP_MODULE_KINDS) {
      const rec = createRecordingCanvasContext();
      drawShipModuleStructure(rec.ctx, s, s.tiles[12][14], kind, 560, 480, 12.4, false, false);
      check(rec.nonFiniteCalls.length === 0, `${kind} calm sprite produces 0 NaN calls`);
      check(rec.getDrawCalls() >= 10, `${kind} calm sprite has rich 2.5D geometry (${rec.getDrawCalls()} calls)`);
      traces.set(kind, rec.opTrace.join('|'));
    }

    // All 5 ship modules must have distinct visual signatures
    const uniqueShipTraces = new Set(traces.values());
    check(
      uniqueShipTraces.size === 5,
      `All 5 ship module sprites produce distinct visual geometry (${uniqueShipTraces.size}/5)`
    );

    // 2a. ship_beam auto-connecting orthogonal bridge struts to any adjacent ship tile
    const beamIsolated = createRecordingCanvasContext();
    drawShipModuleStructure(beamIsolated.ctx, s, s.tiles[12][14], 'ship_beam', 560, 480, 10, false, false);

    putStruct(s, 14, 12, 'ship_beam');
    putStruct(s, 14, 11, 'ship_reactor');
    putStruct(s, 14, 13, 'ship_engine');
    putStruct(s, 13, 12, 'ship_ai_core');
    putStruct(s, 15, 12, 'ship_casket');
    const beamConnected = createRecordingCanvasContext();
    drawShipModuleStructure(beamConnected.ctx, s, s.tiles[12][14], 'ship_beam', 560, 480, 10, false, false);
    check(beamConnected.nonFiniteCalls.length === 0, 'Connected ship_beam renders with 0 NaN calls');
    check(
      beamConnected.getDrawCalls() > beamIsolated.getDrawCalls() + 20,
      `Connected ship_beam draws orthogonal bridge struts to all 4 adjacent ship tiles (${beamConnected.getDrawCalls()} > ${beamIsolated.getDrawCalls()})`
    );
    check(
      beamConnected.fillStylesUsed.has('#0ea5e9') && beamConnected.fillStylesUsed.has('#f8fafc'),
      'Connected ship_beam renders titanium rivets and power conduit struts'
    );

    // 2b. ship_reactor: octagonal housing + golden fins + pulsing cyan/amber launch ring + lowPerf culling
    const reactorCalm = createRecordingCanvasContext();
    drawShipModuleStructure(reactorCalm.ctx, s, s.tiles[11][14], 'ship_reactor', 560, 440, 8.2, false, false);
    check(
      reactorCalm.strokeStylesUsed.has('#f59e0b') && reactorCalm.strokeStylesUsed.has('#22d3ee'),
      'ship_reactor renders radial golden turbine fins and cyan containment ring'
    );

    s.shipLaunch.active = true;
    const reactorLaunchT1 = createRecordingCanvasContext();
    const reactorLaunchT2 = createRecordingCanvasContext();
    drawShipModuleStructure(reactorLaunchT1.ctx, s, s.tiles[11][14], 'ship_reactor', 560, 440, 8.2, false, false);
    drawShipModuleStructure(reactorLaunchT2.ctx, s, s.tiles[11][14], 'ship_reactor', 560, 440, 8.75, false, false);
    const reactorLaunchLow = createRecordingCanvasContext();
    drawShipModuleStructure(reactorLaunchLow.ctx, s, s.tiles[11][14], 'ship_reactor', 560, 440, 8.2, true, false);
    check(
      reactorLaunchT1.strokeStylesUsed.has('#fbbf24') &&
        Array.from(reactorLaunchT1.fillStylesUsed).some((c) => c.startsWith('rgba(251, 191, 36,')),
      'ship_reactor displays pulsing amber-gold launch plasma ring when shipLaunch.active'
    );
    check(
      reactorLaunchT1.opTrace.join('|') !== reactorLaunchT2.opTrace.join('|'),
      'ship_reactor plasma pulse and turbine arcs animate deterministically across time'
    );
    check(
      reactorLaunchLow.getArcCalls() < reactorLaunchT1.getArcCalls() &&
        reactorLaunchLow.nonFiniteCalls.length === 0,
      `ship_reactor lowPerf culls animated turbine arcs (${reactorLaunchLow.getArcCalls()} < ${reactorLaunchT1.getArcCalls()})`
    );

    // 2c. ship_engine: twin nacelles + golden heat baffles + animated deterministic blue-orange exhaust plumes + lowPerf culling
    s.shipLaunch.active = false;
    const engineCalm = createRecordingCanvasContext();
    drawShipModuleStructure(engineCalm.ctx, s, s.tiles[13][14], 'ship_engine', 560, 520, 4.0, false, false);
    check(
      engineCalm.fillStylesUsed.has('#d97706') &&
        engineCalm.fillStylesUsed.has('#facc15') &&
        engineCalm.getQuadraticCurves() === 0,
      'ship_engine renders brushed-steel nacelles & golden heat baffles with 0 exhaust plumes when calm'
    );

    s.shipLaunch.active = true;
    const engineLaunchT1 = createRecordingCanvasContext();
    const engineLaunchT2 = createRecordingCanvasContext();
    drawShipModuleStructure(engineLaunchT1.ctx, s, s.tiles[13][14], 'ship_engine', 560, 520, 4.0, false, false);
    drawShipModuleStructure(engineLaunchT2.ctx, s, s.tiles[13][14], 'ship_engine', 560, 520, 4.18, false, false);
    const engineLaunchLow = createRecordingCanvasContext();
    drawShipModuleStructure(engineLaunchLow.ctx, s, s.tiles[13][14], 'ship_engine', 560, 520, 4.0, true, false);
    check(
      engineLaunchT1.getQuadraticCurves() >= 8 &&
        engineLaunchT1.fillStylesUsed.has('#38bdf8') &&
        Array.from(engineLaunchT1.fillStylesUsed).some((c) => c.startsWith('rgba(249, 115, 22,')),
      `ship_engine ignites twin blue-orange plasma exhaust plumes during launch (${engineLaunchT1.getQuadraticCurves()} curves)`
    );
    check(
      engineLaunchT1.opTrace.join('|') !== engineLaunchT2.opTrace.join('|'),
      'ship_engine plasma exhaust flames animate deterministically across time'
    );
    check(
      engineLaunchLow.getQuadraticCurves() === 0 &&
        engineLaunchLow.getDrawCalls() < engineLaunchT1.getDrawCalls() &&
        engineLaunchLow.nonFiniteCalls.length === 0,
      `ship_engine lowPerf culls animated thruster plumes cleanly (${engineLaunchLow.getQuadraticCurves()} curves)`
    );

    // 2d. ship_ai_core: hexagonal flight core + cyan sensor dish + rotating radar sweep + lowPerf culling
    const aiT1 = createRecordingCanvasContext();
    const aiT2 = createRecordingCanvasContext();
    const aiLow = createRecordingCanvasContext();
    drawShipModuleStructure(aiT1.ctx, s, s.tiles[12][13], 'ship_ai_core', 520, 480, 2.0, false, false);
    drawShipModuleStructure(aiT2.ctx, s, s.tiles[12][13], 'ship_ai_core', 520, 480, 2.8, false, false);
    drawShipModuleStructure(aiLow.ctx, s, s.tiles[12][13], 'ship_ai_core', 520, 480, 2.0, true, false);
    check(
      aiT1.strokeStylesUsed.has('#22d3ee') &&
        aiT1.strokeStylesUsed.has('#67e8f9') &&
        aiT1.fillStylesUsed.has('rgba(34, 211, 238, 0.28)'),
      'ship_ai_core renders cyan orbital sensor dish and rotating radar sweep wedge'
    );
    check(
      aiT1.opTrace.join('|') !== aiT2.opTrace.join('|'),
      'ship_ai_core radar sweep rotates deterministically across time'
    );
    check(
      !aiLow.fillStylesUsed.has('rgba(34, 211, 238, 0.28)') &&
        aiLow.getDrawCalls() < aiT1.getDrawCalls() &&
        aiLow.nonFiniteCalls.length === 0,
      `ship_ai_core lowPerf culls rotating radar sweep (${aiLow.getDrawCalls()} < ${aiT1.getDrawCalls()})`
    );

    // 2e. ship_casket: white-titanium oval pod + frosted glass visor + emerald/cyan life-support LEDs
    const casketCalm = createRecordingCanvasContext();
    s.shipLaunch.active = false;
    drawShipModuleStructure(casketCalm.ctx, s, s.tiles[12][15], 'ship_casket', 600, 480, 5.0, false, false);
    check(
      casketCalm.fillStylesUsed.has('#f8fafc') &&
        casketCalm.strokeStylesUsed.has('#bae6fd') &&
        casketCalm.fillStylesUsed.has('#10b981') &&
        casketCalm.fillStylesUsed.has('#22d3ee') &&
        casketCalm.nonFiniteCalls.length === 0,
      'ship_casket renders white-titanium capsule, frosted cyan visor, and emerald/cyan life-support LEDs'
    );
  }

  // =========================================================================
  // 3. Colonist Helmets (cloth_hood, steel_helmet, flak_helmet + masterwork glint)
  // =========================================================================
  {
    const hood: HelmetItem = { id: 'h1', kind: 'cloth_hood', quality: 'normal', condition: 100 };
    const steel: HelmetItem = { id: 'h2', kind: 'steel_helmet', quality: 'good', condition: 95 };
    const flak: HelmetItem = { id: 'h3', kind: 'flak_helmet', quality: 'normal', condition: 100 };
    const flakMw: HelmetItem = { id: 'h4', kind: 'flak_helmet', quality: 'masterwork', condition: 100 };

    const recHood = createRecordingCanvasContext();
    const recSteel = createRecordingCanvasContext();
    const recFlak = createRecordingCanvasContext();
    const recFlakMwT1 = createRecordingCanvasContext();
    const recFlakMwT2 = createRecordingCanvasContext();
    const recFlakMwLow = createRecordingCanvasContext();

    drawColonistHelmet(recHood.ctx, hood, 0, 5.0, false, false);
    drawColonistHelmet(recSteel.ctx, steel, 0, 5.0, false, false);
    drawColonistHelmet(recFlak.ctx, flak, 0, 5.0, false, false);
    drawColonistHelmet(recFlakMwT1.ctx, flakMw, 0, 5.0, false, false);
    drawColonistHelmet(recFlakMwT2.ctx, flakMw, 0, 5.4, false, false);
    drawColonistHelmet(recFlakMwLow.ctx, flakMw, 0, 5.0, true, false);

    check(
      recHood.nonFiniteCalls.length === 0 &&
        recSteel.nonFiniteCalls.length === 0 &&
        recFlak.nonFiniteCalls.length === 0 &&
        recFlakMwT1.nonFiniteCalls.length === 0 &&
        recFlakMwLow.nonFiniteCalls.length === 0,
      'All colonist helmet renders emit 0 NaN calls'
    );
    check(
      recHood.fillStylesUsed.has('#92633e') && recHood.fillStylesUsed.has('#b07d4f'),
      'cloth_hood renders warm woven frontier hood colors'
    );
    check(
      recSteel.fillStylesUsed.has('#94a3b8') &&
        recSteel.fillStylesUsed.has('#cbd5e1') &&
        recSteel.fillStylesUsed.has('#f8fafc'),
      'steel_helmet renders brushed-steel dome and steel brow rivets'
    );
    check(
      recFlak.fillStylesUsed.has('#334155') &&
        recFlak.fillStylesUsed.has('#f59e0b') &&
        recFlak.fillStylesUsed.has('#fef08a'),
      'flak_helmet renders charcoal-slate ballistic shell with amber goggle visor'
    );
    check(
      recFlakMwT1.fillStylesUsed.has('#facc15') &&
        recFlakMwT1.fillStylesUsed.has('#fef9c3') &&
        !recFlak.fillStylesUsed.has('#facc15'),
      'Masterwork flak_helmet adds golden star glint absent on normal flak_helmet'
    );
    check(
      recFlakMwT1.opTrace.join('|') !== recFlakMwT2.opTrace.join('|'),
      'Masterwork helmet golden star glint animates deterministically over time'
    );
    check(
      !recFlakMwLow.fillStylesUsed.has('#fef9c3') &&
        recFlakMwLow.getDrawCalls() < recFlakMwT1.getDrawCalls(),
      `lowPerf gracefully culls animated masterwork helmet star glint (${recFlakMwLow.getDrawCalls()} < ${recFlakMwT1.getDrawCalls()})`
    );

    const uniqueHelmetTraces = new Set([
      recHood.opTrace.join('|'),
      recSteel.opTrace.join('|'),
      recFlak.opTrace.join('|'),
      recFlakMwT1.opTrace.join('|'),
    ]);
    check(
      uniqueHelmetTraces.size === 4,
      `All 3 helmet tiers + masterwork variant have distinct draw traces (${uniqueHelmetTraces.size}/4)`
    );

    // Verify drawPawnBody renders equipped helmets inside full renderGame
    const s = makeWave23VisualState(2302);
    const cam = { x: 14.5 * TILE_SIZE, y: 17.5 * TILE_SIZE, zoom: 1.25 };
    const bareScene = createRecordingCanvasContext();
    renderGame(bareScene.ctx, 640, 440, s, cam, [], { category: 'select' }, null);

    s.pawns[0].helmet = hood;
    s.pawns[1].helmet = steel;
    s.pawns[2].helmet = flak;
    s.pawns[3].helmet = flakMw;
    const helmetedScene = createRecordingCanvasContext();
    renderGame(helmetedScene.ctx, 640, 440, s, cam, [], { category: 'select' }, null);

    check(
      helmetedScene.nonFiniteCalls.length === 0 &&
        helmetedScene.getDrawCalls() > bareScene.getDrawCalls() + 20,
      `renderGame visibly draws equipped helmets on colonists (${helmetedScene.getDrawCalls()} > ${bareScene.getDrawCalls()})`
    );
    check(
      helmetedScene.fillStylesUsed.has('#92633e') &&
        helmetedScene.fillStylesUsed.has('#f59e0b') &&
        helmetedScene.fillStylesUsed.has('#fef9c3'),
      'Full renderGame pawn pass emits cloth_hood, amber flak visor, and masterwork star glint'
    );
  }

  // =========================================================================
  // 4. Stored state.helmetStash Helmets on Indoor Armory Shelves
  // =========================================================================
  {
    const s = makeWave23VisualState(2303);
    buildArmoryRoom(s, 8, 8, 6, 5);
    putStruct(s, 9, 9, 'shelf');
    putStruct(s, 10, 9, 'shelf');
    markGridDirty(s);

    const emptySlots = computeStockpileVisualSlots(s, { lowPerf: false });
    const emptyItems = emptySlots.flatMap((sl) => sl.items);
    check(emptyItems.length === 0, 'Empty helmetStash allocates 0 shelf helmet sprites');

    s.helmetStash = [
      { id: 'sh1', kind: 'cloth_hood', quality: 'normal', condition: 100 },
      { id: 'sh2', kind: 'steel_helmet', quality: 'good', condition: 95 },
      { id: 'sh3', kind: 'flak_helmet', quality: 'masterwork', condition: 100 },
    ];
    const stockedSlots = computeStockpileVisualSlots(s, { lowPerf: false });
    const indoorShelfItems = stockedSlots.filter((sl) => sl.indoor && sl.surface === 'shelf').flatMap((sl) => sl.items);
    const kinds = new Set(indoorShelfItems.map((it) => it.kind));

    check(
      kinds.has('helmet_cloth') && kinds.has('helmet_steel') && kinds.has('helmet_flak'),
      `Stored helmetStash items placed on indoor armory shelves (${Array.from(kinds).join(', ')})`
    );
    const mwShelfItem = indoorShelfItems.find((it) => it.kind === 'helmet_flak');
    check(
      mwShelfItem?.tint === '#facc15',
      'Masterwork stored helmet carries golden #facc15 glint tint on shelf'
    );

    // Direct drawStockpileItemSprite check for all 3 stored helmet kinds
    const shelfSpriteKinds: StockpileItemKind[] = ['helmet_cloth', 'helmet_steel', 'helmet_flak'];
    const spriteTraces = new Set<string>();
    for (const sk of shelfSpriteKinds) {
      const rec = createRecordingCanvasContext();
      drawStockpileItemSprite(rec.ctx, sk, 100, 100, sk === 'helmet_flak' ? '#facc15' : undefined);
      check(rec.nonFiniteCalls.length === 0, `Stored shelf sprite ${sk} has 0 NaN calls`);
      check(rec.getDrawCalls() >= 5, `Stored shelf sprite ${sk} draws recognizable helmet geometry`);
      spriteTraces.add(rec.opTrace.join('|'));
    }
    check(spriteTraces.size === 3, 'All 3 stored shelf helmet sprites have distinct geometry');
  }

  // =========================================================================
  // 5. Full Integrated Scene: Parity, Zero Math.random(), lowPerf & Immutability
  // =========================================================================
  {
    const s = makeWave23VisualState(2304);
    // Indoor Armory with forged helmets
    buildArmoryRoom(s, 7, 8, 5, 5);
    putStruct(s, 8, 9, 'shelf');
    putStruct(s, 9, 9, 'shelf');
    s.helmetStash = [
      { id: 'st1', kind: 'cloth_hood', quality: 'normal', condition: 100 },
      { id: 'st2', kind: 'steel_helmet', quality: 'good', condition: 100 },
      { id: 'st3', kind: 'flak_helmet', quality: 'masterwork', condition: 100 },
    ];

    // Full Connected Modular Starship (Reactor + 2 Beams + 2 Engines + AI Core + 2 Caskets)
    putStruct(s, 15, 11, 'ship_reactor');
    putStruct(s, 15, 12, 'ship_beam');
    putStruct(s, 14, 12, 'ship_beam');
    putStruct(s, 15, 13, 'ship_engine');
    putStruct(s, 14, 13, 'ship_engine');
    putStruct(s, 15, 10, 'ship_ai_core');
    putStruct(s, 16, 12, 'ship_casket');
    putStruct(s, 13, 12, 'ship_casket');
    s.shipLaunch.active = true;

    // Equip helmets on all 4 colonists
    s.pawns[0].helmet = { id: 'p1', kind: 'cloth_hood', quality: 'normal', condition: 100 };
    s.pawns[1].helmet = { id: 'p2', kind: 'steel_helmet', quality: 'good', condition: 100 };
    s.pawns[2].helmet = { id: 'p3', kind: 'flak_helmet', quality: 'normal', condition: 100 };
    s.pawns[3].helmet = { id: 'p4', kind: 'flak_helmet', quality: 'masterwork', condition: 100 };
    markGridDirty(s);

    const cam = { x: 13 * TILE_SIZE, y: 12.5 * TILE_SIZE, zoom: 1.1 };
    const beforeSnap = JSON.stringify({
      shipLaunch: s.shipLaunch,
      helmetStash: s.helmetStash,
      helmets: s.pawns.map((p) => p.helmet),
    });

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };

    try {
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const fullA = createRecordingCanvasContext();
      const fullB = createRecordingCanvasContext();
      renderGame(fullA.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
      renderGame(fullB.ctx, 840, 560, s, cam, [], { category: 'select' }, null);

      check(
        fullA.nonFiniteCalls.length === 0 && fullB.nonFiniteCalls.length === 0,
        'Integrated full-mode modular starship + helmets scene has 0 NaN calls'
      );
      check(
        fullA.opTrace.length === fullB.opTrace.length &&
          fullA.opTrace.join('|') === fullB.opTrace.join('|'),
        `Integrated full-mode scene achieves byte-for-byte deterministic parity (${fullA.opTrace.length} ops)`
      );

      s.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
      const lowA = createRecordingCanvasContext();
      const lowB = createRecordingCanvasContext();
      renderGame(lowA.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
      renderGame(lowB.ctx, 840, 560, s, cam, [], { category: 'select' }, null);

      check(
        lowA.nonFiniteCalls.length === 0 && lowB.nonFiniteCalls.length === 0,
        'Integrated lowPerf modular starship + helmets scene has 0 NaN calls'
      );
      check(
        lowA.opTrace.length === lowB.opTrace.length &&
          lowA.opTrace.join('|') === lowB.opTrace.join('|'),
        `Integrated lowPerf scene achieves byte-for-byte deterministic parity (${lowA.opTrace.length} ops)`
      );
      check(
        lowA.getDrawCalls() < fullA.getDrawCalls(),
        `Integrated lowPerf culls animated plumes/radar/glints cleanly (${lowA.getDrawCalls()} < ${fullA.getDrawCalls()})`
      );
    } finally {
      Math.random = origRandom;
    }

    const afterSnap = JSON.stringify({
      shipLaunch: s.shipLaunch,
      helmetStash: s.helmetStash,
      helmets: s.pawns.map((p) => p.helmet),
    });
    check(beforeSnap === afterSnap, 'renderGame performs zero state mutations on ship or helmet data');
    check(randomCalls === 0, `0 Math.random() calls across all Wave 23 renderGame runs (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 23 Track 2 2.5D Modular Starship Hull/Thrusters/Cryopods & Visible Colonist Helmets: all 5 ship module sprites (auto-connecting ship_beam truss, enhanced octagonal ship_reactor with radial golden fins & pulsing cyan/amber plasma ring, twin-nacelle ship_engine with golden heat baffles & deterministic blue-orange launch exhaust flames, hexagonal ship_ai_core with glowing cyan dish & rotating radar sweep, pressurized white-titanium ship_casket with frosted visor & emerald/cyan life-support LEDs), all 3 colonist helmet tiers (cloth_hood, steel_helmet, flak_helmet + masterwork golden star glint), stored helmetStash helmets on indoor armory shelves, 0 Math.random(), 0 NaN, lowPerf culling, and byte-for-byte deterministic parity',
  };
}
