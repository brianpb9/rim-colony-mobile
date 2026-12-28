import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE27_PRODUCTION_STRUCTURE_KINDS,
  computeToolCabinetLinkTargets,
  drawWave27ProductionStructure,
  isStructureBrokenDown,
  isWave27ProductionStructure,
  renderGame,
  type Wave27ProductionStructureKind,
} from '../src/game/renderer';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeWave27VisualState(seed = 270427): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Refinery Terrace',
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
  state.gameTime = 712.25;
  state.day = 14;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  state.resources = {
    wood: 180,
    steel: 220,
    stone: 140,
    raw_food: 60,
    meal: 40,
    medicine: 15,
    silver: 600,
    component: 10,
    chemfuel: 24,
  };
  state.wardrobe = { version: 1, fiber: 20, cloth: 20, serial: 0, shelf: [], tools: [] };
  state.weaponStash = {};
  state.helmetStash = [];
  state.productionQueue = { serial: 0, flour: 0, picks: 0, tools: 0, orders: [] };
  state.stockDelivery = { items: [], serial: 0 };
  state.animalHusbandry = undefined;

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const colonists: Pawn[] = [];
  for (let i = 0; i < 3; i++) {
    const src = baseColonists[i] ?? template;
    colonists.push({
      ...structuredClone(src),
      id: `w27_col_${i + 1}`,
      name: ['Hana', 'Tomas', 'Vira'][i] ?? `Crew ${i + 1}`,
      faction: 'colony',
      x: 10.5 + i * 2.0,
      y: 17.5,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      joy: 85,
      mood: 86,
      targetMood: 86,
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
  state.landing = { x: 14, y: 14 };
  markGridDirty(state);
  return state;
}

function putStruct(
  state: GameState,
  x: number,
  y: number,
  type: StructureType,
  opts?: { brokenDown?: boolean; hp?: number; maxHp?: number }
) {
  const maxHp = opts?.maxHp ?? STRUCTURES[type]?.maxHp ?? 160;
  state.tiles[y][x].structure = {
    type,
    hp: opts?.hp ?? maxHp,
    maxHp,
    ...(opts?.brokenDown !== undefined ? { brokenDown: opts.brokenDown } : {}),
  };
}

function createRecordingCanvasContext() {
  const nonFiniteCalls: string[] = [];
  const opTrace: string[] = [];
  const fillStylesUsed = new Set<string>();
  const strokeStylesUsed = new Set<string>();
  const gradientStops: string[] = [];
  let drawCalls = 0;
  let quadraticCurves = 0;
  let arcCalls = 0;
  let ellipseCalls = 0;
  let radialGradients = 0;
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
    if (kind === 'createRadialGradient') radialGradients++;
    record(kind, args);
    return {
      addColorStop: (offset: number, color: string) => {
        if (!Number.isFinite(offset)) {
          nonFiniteCalls.push(`${kind}.addColorStop(offset=${String(offset)})`);
        }
        gradientStops.push(color.toLowerCase());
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
    ellipse: (...args: unknown[]) => {
      ellipseCalls++;
      record('ellipse', args);
    },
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
    gradientStops,
    getDrawCalls: () => drawCalls,
    getQuadraticCurves: () => quadraticCurves,
    getArcCalls: () => arcCalls,
    getEllipseCalls: () => ellipseCalls,
    getRadialGradients: () => radialGradients,
  };
}

export function runWave27MachinesIIVisualsTests() {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave27MachinesIIVisuals FAIL: ${msg}`);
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
  // 2. Predicate & All 6 New 2.5D Production Machines (Powered, Unpowered,
  //    BrokenDown, lowPerf Culling, Zero Forbidden Empty-Depot Colors, 0 NaN)
  // =========================================================================
  {
    const expectedKinds: Wave27ProductionStructureKind[] = [
      'butcher_table',
      'nutrient_paste',
      'brewery',
      'hydroponics_basin',
      'biofuel_refinery',
      'fabrication_bench',
    ];
    check(
      WAVE27_PRODUCTION_STRUCTURE_KINDS.length === 6 &&
        expectedKinds.every((k) => isWave27ProductionStructure(k)),
      'isWave27ProductionStructure recognizes all 6 Wave 27 production machines'
    );
    check(
      !isWave27ProductionStructure('machining_table') && !isWave27ProductionStructure('forge'),
      'isWave27ProductionStructure ignores Wave 26 and legacy structures'
    );

    const s = makeWave27VisualState(2701);
    const coords: Record<Wave27ProductionStructureKind, [number, number]> = {
      butcher_table: [11, 12],
      nutrient_paste: [13, 12],
      brewery: [15, 12],
      hydroponics_basin: [11, 14],
      biofuel_refinery: [13, 14],
      fabrication_bench: [15, 14],
    };
    for (const k of expectedKinds) {
      const [x, y] = coords[k];
      putStruct(s, x, y, k);
    }
    putStruct(s, 13, 13, 'tool_cabinet');
    markGridDirty(s);

    // Tool Cabinet links cleanly to Wave 27 workbenches
    const links = computeToolCabinetLinkTargets(s, 13, 13);
    check(
      links.some((l) => l.type === 'butcher_table') &&
        links.some((l) => l.type === 'brewery') &&
        links.some((l) => l.type === 'biofuel_refinery') &&
        links.some((l) => l.type === 'fabrication_bench'),
      `tool_cabinet links to adjacent Wave 27 workbenches (found ${links.map((l) => l.type).join(',')})`
    );

    // Helper to render a single machine under (powered, brokenDown, lowPerf, reducedMotion)
    const renderOne = (
      kind: Wave27ProductionStructureKind,
      opts: { powered: boolean; brokenDown?: boolean; lowPerf?: boolean; reducedMotion?: boolean; animTime?: number }
    ) => {
      const [x, y] = coords[kind];
      const tile = s.tiles[y][x];
      const prevBroken = (tile.structure as { brokenDown?: boolean } | null)?.brokenDown;
      if (tile.structure) {
        (tile.structure as { brokenDown?: boolean }).brokenDown = Boolean(opts.brokenDown);
      }
      const rec = createRecordingCanvasContext();
      drawWave27ProductionStructure(
        rec.ctx,
        s,
        tile,
        kind,
        x * TILE_SIZE,
        y * TILE_SIZE,
        opts.animTime ?? 55.75,
        opts.powered,
        Boolean(opts.lowPerf),
        Boolean(opts.reducedMotion)
      );
      if (tile.structure) {
        (tile.structure as { brokenDown?: boolean }).brokenDown = prevBroken;
      }
      return rec;
    };

    // Forbidden empty-depot raw hex guard across all 6 healthy Wave 27 machines
    for (const k of expectedKinds) {
      const pow = renderOne(k, { powered: true });
      const unpow = renderOne(k, { powered: false });
      const broken = renderOne(k, { powered: true, brokenDown: true });
      const low = renderOne(k, { powered: true, lowPerf: true });
      const red = renderOne(k, { powered: true, reducedMotion: true });

      check(
        pow.nonFiniteCalls.length === 0 &&
          unpow.nonFiniteCalls.length === 0 &&
          broken.nonFiniteCalls.length === 0 &&
          low.nonFiniteCalls.length === 0 &&
          red.nonFiniteCalls.length === 0,
        `${k} emits 0 NaN calls across powered/unpowered/brokenDown/lowPerf/reducedMotion`
      );
      check(
        !pow.fillStylesUsed.has('#dc2626') &&
          !pow.fillStylesUsed.has('#e11d48') &&
          !pow.fillStylesUsed.has('#4338ca'),
        `${k} avoids raw empty-depot sentinel hexes (#dc2626, #e11d48, #4338ca)`
      );
      check(
        low.getDrawCalls() < pow.getDrawCalls(),
        `${k} lowPerf strictly culls secondary flourishes (${low.getDrawCalls()} < ${pow.getDrawCalls()})`
      );
    }

    // 2a. butcher_table: oak butcher block, steel cleaver, brass hook bar & subtle wood grain
    const btFull = renderOne('butcher_table', { powered: false });
    check(
      btFull.fillStylesUsed.has('#b47439') &&
        btFull.fillStylesUsed.has('#cbd5e1') &&
        btFull.fillStylesUsed.has('#f8fafc') &&
        btFull.fillStylesUsed.has('#eab308') &&
        btFull.fillStylesUsed.has('#5c3317'),
      'butcher_table draws oak butcher block (#b47439), forged steel cleaver (#cbd5e1/#f8fafc), walnut grip (#5c3317), and brass hook bar (#eab308)'
    );

    // 2b. nutrient_paste: brushed-steel tower, emerald glass hopper, stainless tap spout & green LED (powered & !brokenDown)
    const npPow = renderOne('nutrient_paste', { powered: true });
    const npUnpow = renderOne('nutrient_paste', { powered: false });
    const npBroken = renderOne('nutrient_paste', { powered: true, brokenDown: true });
    const npLow = renderOne('nutrient_paste', { powered: true, lowPerf: true });
    check(
      npPow.fillStylesUsed.has('#64748b') &&
        npPow.fillStylesUsed.has('#10b981') &&
        npPow.fillStylesUsed.has('#cbd5e1') &&
        npPow.fillStylesUsed.has('#22c55e') &&
        npPow.fillStylesUsed.has('#bbf7d0'),
      'Powered nutrient_paste draws brushed-steel tower, emerald hopper (#10b981), stainless tap (#cbd5e1), and green LED (#22c55e)'
    );
    check(
      !npUnpow.fillStylesUsed.has('#22c55e') && !npBroken.fillStylesUsed.has('#22c55e'),
      'Unpowered and brokenDown nutrient_paste turn off green LED cleanly'
    );
    check(
      !npLow.fillStylesUsed.has('#a7f3d0') && npLow.fillStylesUsed.has('#22c55e'),
      'lowPerf nutrient_paste keeps green LED while culling hopper bubbles and LED bloom'
    );

    // 2c. brewery: hammered copper mash kettle + oak fermenting barrel + golden amber head + deterministic steam motes (culled in lowPerf)
    const brFullA = renderOne('brewery', { powered: false, animTime: 10.0 });
    const brFullB = renderOne('brewery', { powered: false, animTime: 11.4 });
    const brLow = renderOne('brewery', { powered: false, lowPerf: true, animTime: 10.0 });
    check(
      brFullA.fillStylesUsed.has('#b45309') &&
        brFullA.fillStylesUsed.has('#d97706') &&
        brFullA.fillStylesUsed.has('#8b5a2b') &&
        brFullA.fillStylesUsed.has('#fbbf24') &&
        brFullA.fillStylesUsed.has('#fef08a') &&
        brFullA.getQuadraticCurves() >= 2,
      'brewery renders hammered copper kettle (#b45309/#d97706), oak barrel (#8b5a2b), golden amber head (#fbbf24/#fef08a), and arched copper pipe'
    );
    check(
      brFullA.opTrace.join('|') !== brFullB.opTrace.join('|'),
      'brewery gentle steam motes animate deterministically over simTime'
    );
    check(
      brLow.getArcCalls() === brFullA.getArcCalls() - 3,
      `brewery lowPerf culls all 3 gentle steam motes cleanly (${brLow.getArcCalls()} === ${brFullA.getArcCalls()} - 3)`
    );

    // 2d. hydroponics_basin: gleaming white-steel trough, lush bright-green shoots, shallow aqua water line, cyan-white grow-light aura (powered & !brokenDown)
    const hbPow = renderOne('hydroponics_basin', { powered: true });
    const hbUnpow = renderOne('hydroponics_basin', { powered: false });
    const hbBroken = renderOne('hydroponics_basin', { powered: true, brokenDown: true });
    const hbLow = renderOne('hydroponics_basin', { powered: true, lowPerf: true });
    check(
      hbPow.fillStylesUsed.has('#f8fafc') &&
        hbPow.fillStylesUsed.has('#4ade80') &&
        hbPow.fillStylesUsed.has('#22d3ee') &&
        hbPow.fillStylesUsed.has('#a5f3fc') &&
        hbPow.fillStylesUsed.has('#cffafe') &&
        hbPow.getRadialGradients() === 1,
      'Powered hydroponics_basin renders gleaming white-steel rim (#f8fafc), bright-green shoots (#4ade80), aqua water line (#22d3ee/#a5f3fc), and cyan-white grow-light aura'
    );
    check(
      hbUnpow.getRadialGradients() === 0 &&
        !hbUnpow.fillStylesUsed.has('#cffafe') &&
        hbBroken.getRadialGradients() === 0 &&
        !hbBroken.fillStylesUsed.has('#cffafe'),
      'Unpowered and brokenDown hydroponics_basin turn off cyan-white grow-light aura'
    );
    check(
      hbLow.getRadialGradients() === 0 && hbLow.fillStylesUsed.has('#cffafe'),
      'lowPerf hydroponics_basin culls radial grow-light aura while preserving light bar readability'
    );

    // 2e. biofuel_refinery: riveted dark-steel chem-vat, coiled brass condenser pipe, glowing amber fuel sight-glass, pressure dial
    const refPow = renderOne('biofuel_refinery', { powered: true });
    const refUnpow = renderOne('biofuel_refinery', { powered: false });
    const refBroken = renderOne('biofuel_refinery', { powered: true, brokenDown: true });
    const refLow = renderOne('biofuel_refinery', { powered: true, lowPerf: true });
    check(
      refPow.fillStylesUsed.has('#334155') &&
        refPow.fillStylesUsed.has('#94a3b8') &&
        refPow.strokeStylesUsed.has('#d97706') &&
        refPow.strokeStylesUsed.has('#fbbf24') &&
        refPow.fillStylesUsed.has('#f59e0b') &&
        refPow.fillStylesUsed.has('#fbbf24') &&
        refPow.fillStylesUsed.has('#eab308') &&
        refPow.fillStylesUsed.has('#f8fafc') &&
        refPow.getQuadraticCurves() >= 4,
      'Powered biofuel_refinery draws riveted dark-steel chem-vat, coiled brass condenser pipe, glowing amber sight-glass (#fbbf24), and brass-bezel pressure dial'
    );
    check(
      !refUnpow.fillStylesUsed.has('#fbbf24') && !refBroken.fillStylesUsed.has('#fbbf24'),
      'Unpowered and brokenDown biofuel_refinery dim the glowing amber sight-glass'
    );
    check(
      !refLow.fillStylesUsed.has('#fef08a') && refLow.getDrawCalls() < refPow.getDrawCalls(),
      'lowPerf biofuel_refinery culls sight-glass bloom, bubble, and extra rivets'
    );

    // 2f. fabrication_bench: spacer white-and-slate CNC fabricator, articulated cyan-tipped laser gantry, subtle golden precision shimmer (culled in lowPerf)
    const fabPowA = renderOne('fabrication_bench', { powered: true, animTime: 24.0 });
    const fabPowB = renderOne('fabrication_bench', { powered: true, animTime: 25.1 });
    const fabUnpow = renderOne('fabrication_bench', { powered: false });
    const fabBroken = renderOne('fabrication_bench', { powered: true, brokenDown: true });
    const fabLow = renderOne('fabrication_bench', { powered: true, lowPerf: true });
    check(
      fabPowA.fillStylesUsed.has('#f1f5f9') &&
        fabPowA.fillStylesUsed.has('#1e293b') &&
        fabPowA.fillStylesUsed.has('#22d3ee') &&
        fabPowA.strokeStylesUsed.has('#38bdf8') &&
        fabPowA.strokeStylesUsed.has('#fde047') &&
        fabPowA.fillStylesUsed.has('#fbbf24'),
      'Powered fabrication_bench draws white-and-slate CNC chassis (#f1f5f9/#1e293b), cyan laser gantry (#22d3ee/#38bdf8), and golden precision shimmer (#fde047/#fbbf24)'
    );
    check(
      fabPowA.opTrace.join('|') !== fabPowB.opTrace.join('|'),
      'Powered fabrication_bench articulated laser gantry and shimmer animate deterministically over simTime'
    );
    check(
      !fabUnpow.fillStylesUsed.has('#22d3ee') &&
        !fabUnpow.strokeStylesUsed.has('#fde047') &&
        !fabBroken.fillStylesUsed.has('#22d3ee') &&
        !fabBroken.strokeStylesUsed.has('#fde047'),
      'Unpowered and brokenDown fabrication_bench shut down cyan laser and golden shimmer'
    );
    check(
      fabLow.fillStylesUsed.has('#22d3ee') &&
        !fabLow.strokeStylesUsed.has('#fde047') &&
        !fabLow.fillStylesUsed.has('#fbbf24'),
      'lowPerf fabrication_bench keeps cyan laser gantry readable while cleanly culling golden precision shimmer'
    );

    // 2g. Non-finite coordinate & animTime guard
    const nanRec = createRecordingCanvasContext();
    drawWave27ProductionStructure(
      nanRec.ctx,
      s,
      s.tiles[12][11],
      'fabrication_bench',
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NaN,
      true,
      false,
      false
    );
    check(
      nanRec.nonFiniteCalls.length === 0 && nanRec.getDrawCalls() === 0,
      'drawWave27ProductionStructure safely aborts on non-finite pixel coordinates with 0 NaN calls'
    );
  }

  // =========================================================================
  // 3. Wave 26 BrokenDown Machine Indicator Inheritance on ALL 6 New Machines
  // =========================================================================
  {
    const allKinds: Wave27ProductionStructureKind[] = [...WAVE27_PRODUCTION_STRUCTURE_KINDS];
    for (const k of allKinds) {
      const s = makeWave27VisualState(2710);
      putStruct(s, 10, 11, 'solar_panel');
      putStruct(s, 11, 11, 'solar_panel');
      putStruct(s, 10, 12, 'battery');
      s.batteryCharge = 800;
      putStruct(s, 13, 13, k, { brokenDown: false });
      markGridDirty(s);

      const cam = { x: 13.5 * TILE_SIZE, y: 13.5 * TILE_SIZE, zoom: 1.25 };
      const healthyRec = createRecordingCanvasContext();
      renderGame(healthyRec.ctx, 560, 400, s, cam, [], { category: 'select' }, null);

      (s.tiles[13][13].structure as { brokenDown?: boolean }).brokenDown = true;
      check(isStructureBrokenDown(s.tiles[13][13].structure), `${k} brokenDown flag detected`);
      const brokenRec = createRecordingCanvasContext();
      renderGame(brokenRec.ctx, 560, 400, s, cam, [], { category: 'select' }, null);

      check(
        healthyRec.nonFiniteCalls.length === 0 && brokenRec.nonFiniteCalls.length === 0,
        `${k} healthy & brokenDown renderGame scenes emit 0 NaN calls`
      );
      check(
        brokenRec.fillStylesUsed.has('#dc2626') &&
          brokenRec.strokeStylesUsed.has('#fbbf24') &&
          brokenRec.fillStylesUsed.has('#fef08a') &&
          brokenRec.strokeStylesUsed.has('#38bdf8'),
        `${k} cleanly inherits Wave 26 drawBrokenDownMachineIndicator (amber-blue sparks + red-amber bolt/wrench badge) when brokenDown === true`
      );
    }
  }

  // =========================================================================
  // 4. Full Integrated renderGame: All 6 Machines Powered/Unpowered/BrokenDown,
  //    Night Light Halos, lowPerf Culling, 0 Math.random(), 0 NaN, Zero Mutation,
  //    and Byte-for-Byte Deterministic Render Parity
  // =========================================================================
  {
    const s = makeWave27VisualState(2704);
    putStruct(s, 9, 11, 'solar_panel');
    putStruct(s, 10, 11, 'solar_panel');
    putStruct(s, 11, 11, 'solar_panel');
    putStruct(s, 9, 12, 'battery');
    putStruct(s, 10, 12, 'battery');
    putStruct(s, 11, 12, 'battery');
    s.batteryCharge = 1500;

    putStruct(s, 12, 12, 'butcher_table');
    putStruct(s, 14, 12, 'nutrient_paste');
    putStruct(s, 16, 12, 'brewery');
    putStruct(s, 12, 14, 'hydroponics_basin');
    putStruct(s, 14, 14, 'biofuel_refinery');
    putStruct(s, 16, 14, 'fabrication_bench');
    putStruct(s, 14, 13, 'tool_cabinet');
    putStruct(s, 16, 15, 'biofuel_refinery', { brokenDown: true });
    markGridDirty(s);

    const cam = { x: 14 * TILE_SIZE, y: 13.5 * TILE_SIZE, zoom: 1.15 };
    const snapBefore = JSON.stringify({
      resources: s.resources,
      structures: [
        s.tiles[12][12].structure,
        s.tiles[12][14].structure,
        s.tiles[12][16].structure,
        s.tiles[14][12].structure,
        s.tiles[14][14].structure,
        s.tiles[14][16].structure,
        s.tiles[15][16].structure,
      ],
    });

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };

    try {
      // Daytime full render byte-for-byte parity
      s.hour = 13;
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const fullA = createRecordingCanvasContext();
      const fullB = createRecordingCanvasContext();
      renderGame(fullA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(fullB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);

      check(
        fullA.nonFiniteCalls.length === 0 && fullB.nonFiniteCalls.length === 0,
        'Integrated Wave 27 full-mode scene emits 0 NaN calls'
      );
      check(
        fullA.opTrace.length === fullB.opTrace.length &&
          fullA.opTrace.join('|') === fullB.opTrace.join('|'),
        `Integrated Wave 27 full-mode scene achieves byte-for-byte deterministic parity (${fullA.opTrace.length} ops)`
      );
      check(
        fullA.fillStylesUsed.has('#b47439') &&
          fullA.fillStylesUsed.has('#10b981') &&
          fullA.fillStylesUsed.has('#d97706') &&
          fullA.fillStylesUsed.has('#4ade80') &&
          fullA.fillStylesUsed.has('#f59e0b') &&
          fullA.fillStylesUsed.has('#f1f5f9') &&
          fullA.fillStylesUsed.has('#22d3ee'),
        'Integrated renderGame paints all 6 Wave 27 production machines visibly'
      );

      // Daytime lowPerf render parity & culling
      s.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
      const lowA = createRecordingCanvasContext();
      const lowB = createRecordingCanvasContext();
      renderGame(lowA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(lowB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);

      check(
        lowA.nonFiniteCalls.length === 0 && lowB.nonFiniteCalls.length === 0,
        'Integrated Wave 27 lowPerf scene emits 0 NaN calls'
      );
      check(
        lowA.opTrace.length === lowB.opTrace.length &&
          lowA.opTrace.join('|') === lowB.opTrace.join('|'),
        `Integrated Wave 27 lowPerf scene achieves byte-for-byte deterministic parity (${lowA.opTrace.length} ops)`
      );
      check(
        lowA.getDrawCalls() < fullA.getDrawCalls(),
        `Integrated Wave 27 lowPerf cleanly culls steam motes, grow-light aura, shimmer & link lines (${lowA.getDrawCalls()} < ${fullA.getDrawCalls()})`
      );

      // Night lighting pass parity (powered Wave 27 night halos + warm brewery glow)
      s.hour = 23;
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const nightA = createRecordingCanvasContext();
      const nightB = createRecordingCanvasContext();
      renderGame(nightA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(nightB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      check(
        nightA.nonFiniteCalls.length === 0 &&
          nightA.opTrace.join('|') === nightB.opTrace.join('|'),
        'Integrated Wave 27 night lighting pass achieves 0 NaN & byte-for-byte deterministic parity'
      );
      check(
        nightA.gradientStops.some((st) => st.includes('103, 232, 249')) &&
          nightA.gradientStops.some((st) => st.includes('16, 185, 129')) &&
          nightA.gradientStops.some((st) => st.includes('56, 189, 248')) &&
          nightA.gradientStops.some((st) => st.includes('245, 158, 11')),
        'Night lighting pass renders operational cyan-white hydroponics, emerald paste, spacer fabrication, and warm amber refinery/brewery halos'
      );

      // Unpowered night disables electric machine halos while preserving non-electric brewery warm glow
      s.batteryCharge = 0;
      const nightOff = createRecordingCanvasContext();
      renderGame(nightOff.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      check(
        nightOff.nonFiniteCalls.length === 0 &&
          !nightOff.gradientStops.some((st) => st.includes('16, 185, 129')) &&
          !nightOff.gradientStops.some((st) => st.includes('56, 189, 248')) &&
          nightOff.gradientStops.some((st) => st.includes('245, 158, 11')),
        'Unpowered night extinguishes electric Wave 27 machine halos while preserving non-electric brewery glow'
      );
    } finally {
      Math.random = origRandom;
    }

    const snapAfter = JSON.stringify({
      resources: s.resources,
      structures: [
        s.tiles[12][12].structure,
        s.tiles[12][14].structure,
        s.tiles[12][16].structure,
        s.tiles[14][12].structure,
        s.tiles[14][14].structure,
        s.tiles[14][16].structure,
        s.tiles[15][16].structure,
      ],
    });
    check(snapBefore === snapAfter, 'renderGame performs zero state mutations across Wave 27 machines visuals');
    check(randomCalls === 0, `0 Math.random() calls across all Wave 27 renderGame runs (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 27 Track 4 2.5D RimWorld Production Machines II Visuals (butcher_table, nutrient_paste, brewery + steam motes, hydroponics_basin + grow-light aura, biofuel_refinery + sight-glass/dial, fabrication_bench + cyan laser gantry & golden shimmer), brokenDown indicator inheritance, night light halos, lowPerf culling, 0 Math.random(), 0 NaN, zero mutation, and byte-for-byte deterministic render parity',
  };
}
