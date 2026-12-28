import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getSteamGeysers, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { getWindTurbineOutput } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE29_POWER_STRUCTURE_KINDS,
  drawSteamGeysers,
  drawWave29PowerStructure,
  isStructureBrokenDown,
  isWave29PowerStructure,
  renderGame,
  type Wave29PowerStructureKind,
} from '../src/game/renderer';
import type { GameState, Pawn } from '../src/game/types';

function makeWave29VisualState(seed = 290429): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Turbine Gorge',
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
  state.gameTime = 914.5;
  state.day = 18;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  state.resources = {
    wood: 220,
    steel: 320,
    stone: 180,
    raw_food: 70,
    meal: 45,
    medicine: 18,
    silver: 650,
    component: 18,
    chemfuel: 30,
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
      id: `w29_col_${i + 1}`,
      name: ['Nadia', 'Bram', 'Kira'][i] ?? `Crew ${i + 1}`,
      faction: 'colony',
      x: 11.5 + i * 2.0,
      y: 19.5,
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
  state.landing = { x: 16, y: 16, landform: 'meadow' };
  markGridDirty(state);
  return state;
}

function putStruct(
  state: GameState,
  x: number,
  y: number,
  type: NonNullable<GameState['tiles'][number][number]['structure']>['type'],
  opts?: {
    brokenDown?: boolean;
    hp?: number;
    maxHp?: number;
    fuelLevel?: number;
    switchOff?: boolean;
  }
) {
  const maxHp = opts?.maxHp ?? STRUCTURES[type]?.maxHp ?? 180;
  state.tiles[y][x].structure = {
    type,
    hp: opts?.hp ?? maxHp,
    maxHp,
    ...(opts?.brokenDown !== undefined ? { brokenDown: opts.brokenDown } : {}),
    ...(opts?.fuelLevel !== undefined ? { fuelLevel: opts.fuelLevel } : {}),
    ...(opts?.switchOff !== undefined ? { switchOff: opts.switchOff } : {}),
  };
}

function createRecordingCanvasContext() {
  const nonFiniteCalls: string[] = [];
  const opTrace: string[] = [];
  const fillStylesUsed = new Set<string>();
  const strokeStylesUsed = new Set<string>();
  const gradientStops: string[] = [];
  const fillRectCalls: Array<{ style: string; x: number; y: number; w: number; h: number }> = [];
  const roundRectCalls: Array<{ style: string; x: number; y: number; w: number; h: number }> = [];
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
        formatted.push(
          `[${v.map((n) => (typeof n === 'number' ? n.toFixed(1) : String(n))).join(',')}]`
        );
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
    roundRect: (...args: unknown[]) => {
      if (
        typeof args[0] === 'number' &&
        typeof args[1] === 'number' &&
        typeof args[2] === 'number' &&
        typeof args[3] === 'number'
      ) {
        roundRectCalls.push({
          style: currentFillStyle.toLowerCase(),
          x: args[0],
          y: args[1],
          w: args[2],
          h: args[3],
        });
      }
      record('roundRect', args);
    },
    fillRect: (...args: unknown[]) => {
      if (
        typeof args[0] === 'number' &&
        typeof args[1] === 'number' &&
        typeof args[2] === 'number' &&
        typeof args[3] === 'number'
      ) {
        fillRectCalls.push({
          style: currentFillStyle.toLowerCase(),
          x: args[0],
          y: args[1],
          w: args[2],
          h: args[3],
        });
      }
      record('fillRect', args);
    },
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
    fillRectCalls,
    roundRectCalls,
    getDrawCalls: () => drawCalls,
    getQuadraticCurves: () => quadraticCurves,
    getArcCalls: () => arcCalls,
    getEllipseCalls: () => ellipseCalls,
    getRadialGradients: () => radialGradients,
  };
}

export async function runWave29PowerGridVisualsTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave29PowerGridVisuals FAIL: ${msg}`);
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
  // 2. Predicate & Deterministic Untapped Steam Geyser Visuals
  // =========================================================================
  {
    const expectedKinds: Wave29PowerStructureKind[] = [
      'wood_generator',
      'chemfuel_generator',
      'wind_turbine',
      'watermill_generator',
      'geothermal_generator',
      'vanometric_cell',
      'power_switch',
    ];
    check(
      WAVE29_POWER_STRUCTURE_KINDS.length === 7 &&
        expectedKinds.every((k) => isWave29PowerStructure(k)),
      'isWave29PowerStructure recognizes all 7 Wave 29 power structures'
    );
    check(
      !isWave29PowerStructure('solar_panel') &&
        !isWave29PowerStructure('battery') &&
        !isWave29PowerStructure('electric_smelter') &&
        !isWave29PowerStructure(null),
      'isWave29PowerStructure ignores legacy/Wave 28/null structures'
    );

    const s = makeWave29VisualState(2901);
    const geysers = getSteamGeysers(s);
    check(geysers.length >= 3, `Expected >= 3 deterministic steam geysers, got ${geysers.length}`);

    const g0 = geysers[0];
    const gFullA = createRecordingCanvasContext();
    const gFullA2 = createRecordingCanvasContext();
    const gFullB = createRecordingCanvasContext();
    const gLow = createRecordingCanvasContext();
    const gRed = createRecordingCanvasContext();

    drawSteamGeysers(gFullA.ctx, s, 0, s.width - 1, 0, s.height - 1, 12.0, false, false);
    drawSteamGeysers(gFullA2.ctx, s, 0, s.width - 1, 0, s.height - 1, 12.0, false, false);
    drawSteamGeysers(gFullB.ctx, s, 0, s.width - 1, 0, s.height - 1, 13.8, false, false);
    drawSteamGeysers(gLow.ctx, s, 0, s.width - 1, 0, s.height - 1, 12.0, true, false);
    drawSteamGeysers(gRed.ctx, s, 0, s.width - 1, 0, s.height - 1, 12.0, false, true);

    check(
      gFullA.nonFiniteCalls.length === 0 &&
        gLow.nonFiniteCalls.length === 0 &&
        gRed.nonFiniteCalls.length === 0,
      'drawSteamGeysers emits 0 NaN across full, lowPerf, and reducedMotion modes'
    );
    check(
      gFullA.opTrace.join('|') === gFullA2.opTrace.join('|') &&
        gFullA.opTrace.join('|') !== gFullB.opTrace.join('|'),
      'drawSteamGeysers achieves byte-for-byte deterministic parity and animates steam wisps over time'
    );
    check(
      gFullA.fillStylesUsed.has('#1e293b') &&
        gFullA.fillStylesUsed.has('#334155') &&
        gFullA.fillStylesUsed.has('#0e7490') &&
        gFullA.fillStylesUsed.has('#06b6d4') &&
        gFullA.fillStylesUsed.has('#a5f3fc') &&
        gFullA.fillStylesUsed.has('#f0fdfa') &&
        gFullA.getRadialGradients() === geysers.length &&
        Array.from(gFullA.fillStylesUsed).some((c) => c.startsWith('rgba(241, 245, 249')),
      'drawSteamGeysers renders dark mineral rock rim, warm aqua-white thermal vent pool, mist glow, and rising steam wisps'
    );
    check(
      !gFullA.fillStylesUsed.has('#dc2626') &&
        !gFullA.fillStylesUsed.has('#e11d48') &&
        !gFullA.fillStylesUsed.has('#4338ca') &&
        !gFullA.fillStylesUsed.has('#e0f2fe'),
      'drawSteamGeysers avoids Suite 203 sentinel hexes and Wave 21 winter frost hex (#e0f2fe)'
    );
    check(
      gLow.getDrawCalls() < gFullA.getDrawCalls() &&
        gLow.getRadialGradients() === 0 &&
        !Array.from(gLow.fillStylesUsed).some((c) => c.startsWith('rgba(241, 245, 249')) &&
        gLow.fillStylesUsed.has('#06b6d4') &&
        gLow.fillStylesUsed.has('#a5f3fc'),
      `lowPerf drawSteamGeysers culls steam wisps & mist glow cleanly (${gLow.getDrawCalls()} < ${gFullA.getDrawCalls()}) while keeping thermal pool readable`
    );

    // Tapping a geyser with geothermal_generator cleanly suppresses untapped vent rendering on that tile
    putStruct(s, g0.x, g0.y, 'geothermal_generator');
    const gTapped = createRecordingCanvasContext();
    drawSteamGeysers(gTapped.ctx, s, g0.x, g0.x, g0.y, g0.y, 12.0, false, false);
    check(
      gTapped.getDrawCalls() === 0,
      'Tapped Steam Geyser with geothermal_generator is skipped by drawSteamGeysers'
    );

    // Non-finite viewport guard
    const gNan = createRecordingCanvasContext();
    drawSteamGeysers(gNan.ctx, s, Number.NaN, 10, 0, 10, Number.NaN, false, false);
    check(
      gNan.nonFiniteCalls.length === 0 && gNan.getDrawCalls() === 0,
      'drawSteamGeysers aborts safely on non-finite viewport bounds'
    );
  }

  // =========================================================================
  // 3. All 7 Wave 29 2.5D Power Structures: Fueled/Dry, Wind Clearance,
  //    Switch ON/OFF, BrokenDown, Solar Flare, lowPerf Culling, Zero NaN
  // =========================================================================
  {
    const s = makeWave29VisualState(2902);
    const geysers = getSteamGeysers(s);
    const gGeo = geysers[0];
    // Place riverbank water adjacent to watermill tile (18, 12)
    s.tiles[12][19].terrain = 'water';
    s.tiles[13][19].terrain = 'water';

    const coords: Record<Wave29PowerStructureKind, [number, number]> = {
      wood_generator: [12, 12],
      chemfuel_generator: [14, 12],
      wind_turbine: [24, 12],
      watermill_generator: [18, 12],
      geothermal_generator: [gGeo.x, gGeo.y],
      vanometric_cell: [12, 16],
      power_switch: [14, 16],
    };

    putStruct(s, ...coords.wood_generator, 'wood_generator', { fuelLevel: 0.75 });
    putStruct(s, ...coords.chemfuel_generator, 'chemfuel_generator', { fuelLevel: 0.8 });
    putStruct(s, ...coords.wind_turbine, 'wind_turbine');
    putStruct(s, ...coords.watermill_generator, 'watermill_generator');
    putStruct(s, ...coords.geothermal_generator, 'geothermal_generator');
    putStruct(s, ...coords.vanometric_cell, 'vanometric_cell');
    putStruct(s, ...coords.power_switch, 'power_switch', { switchOff: false });
    markGridDirty(s);

    const renderOne = (
      kind: Wave29PowerStructureKind,
      opts?: {
        brokenDown?: boolean;
        fuelLevel?: number | null;
        switchOff?: boolean;
        lowPerf?: boolean;
        reducedMotion?: boolean;
        animTime?: number;
        weather?: GameState['weather']['type'];
      }
    ) => {
      const [x, y] = coords[kind];
      const tile = s.tiles[y][x];
      const st = tile.structure!;
      const prevBroken = st.brokenDown;
      const prevFuel = st.fuelLevel;
      const prevSwitch = st.switchOff;
      const prevWeather = s.weather.type;

      if (opts?.brokenDown !== undefined) st.brokenDown = opts.brokenDown;
      if (opts?.fuelLevel === null) {
        delete st.fuelLevel;
      } else if (opts?.fuelLevel !== undefined) {
        st.fuelLevel = opts.fuelLevel;
      }
      if (opts?.switchOff !== undefined) st.switchOff = opts.switchOff;
      if (opts?.weather !== undefined) s.weather.type = opts.weather;

      const rec = createRecordingCanvasContext();
      drawWave29PowerStructure(
        rec.ctx,
        s,
        tile,
        kind,
        x * TILE_SIZE,
        y * TILE_SIZE,
        opts?.animTime ?? 42.5,
        true,
        Boolean(opts?.lowPerf),
        Boolean(opts?.reducedMotion)
      );

      st.brokenDown = prevBroken;
      st.fuelLevel = prevFuel;
      st.switchOff = prevSwitch;
      s.weather.type = prevWeather;
      return rec;
    };

    // Universal invariants across all 7 structures
    for (const k of WAVE29_POWER_STRUCTURE_KINDS) {
      const full = renderOne(k);
      const low = renderOne(k, { lowPerf: true });
      const red = renderOne(k, { reducedMotion: true });
      const broken = renderOne(k, { brokenDown: true });
      const flare = renderOne(k, { weather: 'solar_flare' });

      check(
        full.nonFiniteCalls.length === 0 &&
          low.nonFiniteCalls.length === 0 &&
          red.nonFiniteCalls.length === 0 &&
          broken.nonFiniteCalls.length === 0 &&
          flare.nonFiniteCalls.length === 0,
        `${k} emits 0 NaN across full/lowPerf/reducedMotion/brokenDown/solarFlare`
      );
      check(
        !full.fillStylesUsed.has('#dc2626') &&
          !full.fillStylesUsed.has('#e11d48') &&
          !full.fillStylesUsed.has('#4338ca') &&
          !full.fillStylesUsed.has('#e0f2fe') &&
          !broken.fillStylesUsed.has('#dc2626') &&
          !broken.fillStylesUsed.has('#e11d48') &&
          !broken.fillStylesUsed.has('#4338ca'),
        `${k} never paints forbidden Suite 203 sentinel hexes (#dc2626, #e11d48, #4338ca) or Wave 21 #e0f2fe`
      );
      check(
        low.getDrawCalls() < full.getDrawCalls(),
        `${k} lowPerf strictly culls secondary flourishes (${low.getDrawCalls()} < ${full.getDrawCalls()})`
      );
    }

    // 3a. wood_generator: riveted boiler, timber feed hatch, firebox glow + exhaust puffs vs dry/cold
    const wgRunA = renderOne('wood_generator', { fuelLevel: 0.75, animTime: 10.0 });
    const wgRunB = renderOne('wood_generator', { fuelLevel: 0.75, animTime: 11.4 });
    const wgDry = renderOne('wood_generator', { fuelLevel: 0 });
    const wgUndef = renderOne('wood_generator', { fuelLevel: null });
    const wgBroken = renderOne('wood_generator', { fuelLevel: 0.75, brokenDown: true });
    const wgLow = renderOne('wood_generator', { fuelLevel: 0.75, lowPerf: true });
    check(
      wgRunA.fillStylesUsed.has('#1e293b') &&
        wgRunA.fillStylesUsed.has('#78350f') &&
        wgRunA.fillStylesUsed.has('#ea580c') &&
        wgRunA.fillStylesUsed.has('#f97316') &&
        wgRunA.fillStylesUsed.has('#fef08a') &&
        wgRunA.getRadialGradients() === 1 &&
        Array.from(wgRunA.fillStylesUsed).some((c) => c.startsWith('rgba(148, 163, 184')),
      'Fueled wood_generator renders cast-iron boiler, timber feed hatch, warm orange firebox glow, and exhaust smoke puffs'
    );
    check(
      wgRunA.opTrace.join('|') !== wgRunB.opTrace.join('|'),
      'Fueled wood_generator exhaust puffs & firebox glow animate deterministically over animTime'
    );
    check(
      !wgDry.fillStylesUsed.has('#ea580c') &&
        !wgDry.fillStylesUsed.has('#f97316') &&
        wgDry.fillStylesUsed.has('#27272a') &&
        wgDry.getRadialGradients() === 0 &&
        !wgUndef.fillStylesUsed.has('#ea580c') &&
        !wgBroken.fillStylesUsed.has('#ea580c') &&
        wgBroken.getRadialGradients() === 0,
      'Dry (fuelLevel=0 or undefined) and brokenDown wood_generator appear visibly dark/cold with zero exhaust puffs'
    );
    check(
      wgLow.fillStylesUsed.has('#ea580c') &&
        wgLow.getRadialGradients() === 0 &&
        !Array.from(wgLow.fillStylesUsed).some((c) => c.startsWith('rgba(148, 163, 184')),
      'lowPerf wood_generator culls exhaust puffs & radial glow while preserving lit firebox'
    );

    // 3b. chemfuel_generator: olive-steel housing, amber tank showing real fuelLevel height, brass muffler, pulse LED & shimmer
    const cgHigh = renderOne('chemfuel_generator', { fuelLevel: 0.95, animTime: 20.0 });
    const cgLowFuel = renderOne('chemfuel_generator', { fuelLevel: 0.2, animTime: 20.0 });
    const cgDry = renderOne('chemfuel_generator', { fuelLevel: 0, animTime: 20.0 });
    const cgLowPerf = renderOne('chemfuel_generator', { fuelLevel: 0.95, lowPerf: true, animTime: 20.0 });

    const highBar = cgHigh.fillRectCalls.find((r) => r.style === '#f59e0b');
    const lowBar = cgLowFuel.fillRectCalls.find((r) => r.style === '#f59e0b');
    const dryBar = cgDry.fillRectCalls.find((r) => r.style === '#f59e0b');
    check(
      cgHigh.fillStylesUsed.has('#365314') &&
        cgHigh.fillStylesUsed.has('#4d7c0f') &&
        cgHigh.fillStylesUsed.has('#b45309') &&
        cgHigh.fillStylesUsed.has('#f59e0b') &&
        (cgHigh.fillStylesUsed.has('#22c55e') || cgHigh.fillStylesUsed.has('#34d399')) &&
        cgHigh.getQuadraticCurves() >= 2 &&
        cgHigh.getRadialGradients() === 1,
      'Running chemfuel_generator renders olive-steel housing, amber chemfuel tank, brass muffler, pulse LED, and exhaust shimmer'
    );
    check(
      highBar !== undefined && lowBar !== undefined && highBar.h > lowBar.h * 3 && dryBar === undefined,
      `chemfuel_generator amber tank liquid height tracks real fuelLevel (high=${highBar?.h.toFixed(1)}, low=${lowBar?.h.toFixed(1)}, dry=none)`
    );
    check(
      !cgDry.fillStylesUsed.has('#22c55e') &&
        !cgDry.fillStylesUsed.has('#34d399') &&
        cgDry.getQuadraticCurves() === 0,
      'Dry chemfuel_generator turns off running LED and exhaust shimmer'
    );
    check(
      cgLowPerf.fillStylesUsed.has('#f59e0b') &&
        cgLowPerf.getQuadraticCurves() === 0 &&
        cgLowPerf.getRadialGradients() === 0,
      'lowPerf chemfuel_generator culls exhaust shimmer & radial glow while preserving amber fuel tank & LED'
    );

    // 3c. wind_turbine: pale-steel pylon, 3 rotating blades scaled by getWindTurbineOutput, shadow sweep, brokenDown stall
    const [wx, wy] = coords.wind_turbine;
    const clearWind = getWindTurbineOutput(s, wx, wy);
    const wtClearA = renderOne('wind_turbine', { animTime: 10.0 });
    const wtClearB = renderOne('wind_turbine', { animTime: 11.2 });
    const wtLowPerf = renderOne('wind_turbine', { animTime: 10.0, lowPerf: true });
    const wtBrokenA = renderOne('wind_turbine', { animTime: 10.0, brokenDown: true });
    const wtBrokenB = renderOne('wind_turbine', { animTime: 24.5, brokenDown: true });

    // Place 4 obstructing trees in the turbine's 6x3 clearance zone
    s.tiles[wy][wx - 2].natural = 'tree';
    s.tiles[wy][wx - 1].natural = 'tree';
    s.tiles[wy][wx + 1].natural = 'tree';
    s.tiles[wy][wx + 2].natural = 'tree';
    const obstructedWind = getWindTurbineOutput(s, wx, wy);
    const wtObstructed = renderOne('wind_turbine', { animTime: 10.0 });
    // Restore clear tiles
    s.tiles[wy][wx - 2].natural = 'none';
    s.tiles[wy][wx - 1].natural = 'none';
    s.tiles[wy][wx + 1].natural = 'none';
    s.tiles[wy][wx + 2].natural = 'none';

    check(
      clearWind.clearancePct === 100 &&
        obstructedWind.clearancePct < clearWind.clearancePct &&
        obstructedWind.watts < clearWind.watts,
      `Wind turbine clearance drops cleanly with obstructions (${clearWind.watts}W -> ${obstructedWind.watts}W)`
    );
    check(
      wtClearA.fillStylesUsed.has('#cbd5e1') &&
        wtClearA.fillStylesUsed.has('#f1f5f9') &&
        wtClearA.fillStylesUsed.has('#f8fafc') &&
        wtClearA.fillStylesUsed.has('#38bdf8') &&
        wtClearA.strokeStylesUsed.has('rgba(15, 23, 42, 0.22)') &&
        Array.from(wtClearA.strokeStylesUsed).some((c) => c.startsWith('rgba(203, 213, 225')),
      'Spinning wind_turbine renders pale-steel pylon, 3 aerodynamic blades, shadow sweep, and blade motion trails'
    );
    check(
      wtClearA.opTrace.join('|') !== wtClearB.opTrace.join('|') &&
        wtClearA.opTrace.join('|') !== wtObstructed.opTrace.join('|'),
      'Wind turbine rotor animates deterministically over time and scales rotation speed cleanly with getWindTurbineOutput clearance'
    );
    check(
      wtBrokenA.opTrace.join('|') === wtBrokenB.opTrace.join('|') &&
        !Array.from(wtBrokenA.strokeStylesUsed).some((c) => c.startsWith('rgba(203, 213, 225')),
      'Broken-down wind_turbine stalls rotor completely across time and disables blade motion trails'
    );
    check(
      !Array.from(wtLowPerf.strokeStylesUsed).some((c) => c.startsWith('rgba(203, 213, 225')) &&
        wtLowPerf.fillStylesUsed.has('#f8fafc'),
      'lowPerf wind_turbine culls blade motion trail arcs while preserving pylon and 3 blades'
    );

    // 3d. watermill_generator: timber mill house, turning wooden paddlewheel, aqua water-foam ripples & droplets
    const wmA = renderOne('watermill_generator', { animTime: 15.0 });
    const wmB = renderOne('watermill_generator', { animTime: 16.3 });
    const wmBroken = renderOne('watermill_generator', { animTime: 15.0, brokenDown: true });
    const wmBrokenB = renderOne('watermill_generator', { animTime: 28.0, brokenDown: true });
    const wmLow = renderOne('watermill_generator', { animTime: 15.0, lowPerf: true });
    check(
      wmA.fillStylesUsed.has('#78350f') &&
        wmA.fillStylesUsed.has('#b8763b') &&
        wmA.fillStylesUsed.has('#b45309') &&
        wmA.strokeStylesUsed.has('#67e8f9') &&
        wmA.strokeStylesUsed.has('#a5f3fc') &&
        Array.from(wmA.fillStylesUsed).some((c) => c.startsWith('rgba(165, 243, 252')),
      'Operational watermill_generator renders timber mill house, wooden paddlewheel, aqua water-foam ripples, and foam droplets'
    );
    check(
      wmA.opTrace.join('|') !== wmB.opTrace.join('|') &&
        wmBroken.opTrace.join('|') === wmBrokenB.opTrace.join('|') &&
        !wmBroken.strokeStylesUsed.has('#67e8f9'),
      'Watermill paddlewheel rotates deterministically when operational and stops with foam cleared when brokenDown'
    );
    check(
      wmLow.strokeStylesUsed.has('#67e8f9') &&
        !Array.from(wmLow.fillStylesUsed).some((c) => c.startsWith('rgba(165, 243, 252')),
      'lowPerf watermill_generator culls spraying foam droplets while keeping mill house, wheel, and ripple arc'
    );

    // 3e. geothermal_generator: heavy-plate turbine hall, dual copper pressure pipes, twin rising cool-white steam vents
    const geoA = renderOne('geothermal_generator', { animTime: 22.0 });
    const geoB = renderOne('geothermal_generator', { animTime: 23.6 });
    const geoBroken = renderOne('geothermal_generator', { animTime: 22.0, brokenDown: true });
    const geoLow = renderOne('geothermal_generator', { animTime: 22.0, lowPerf: true });
    check(
      geoA.fillStylesUsed.has('#1e293b') &&
        geoA.fillStylesUsed.has('#334155') &&
        geoA.strokeStylesUsed.has('#b45309') &&
        geoA.strokeStylesUsed.has('#d97706') &&
        geoA.fillStylesUsed.has('#10b981') &&
        Array.from(geoA.fillStylesUsed).some((c) => c.startsWith('rgba(241, 245, 249')) &&
        Array.from(geoA.fillStylesUsed).some((c) => c.startsWith('rgba(248, 250, 252')),
      'Operational geothermal_generator renders heavy-plate turbine hall, dual copper pressure pipes, emerald status strip, and twin rising cool-white steam vents'
    );
    check(
      geoA.opTrace.join('|') !== geoB.opTrace.join('|') &&
        !Array.from(geoBroken.fillStylesUsed).some((c) => c.startsWith('rgba(241, 245, 249')) &&
        !geoBroken.fillStylesUsed.has('#10b981'),
      'Geothermal steam plumes animate deterministically and extinguish cleanly when brokenDown'
    );
    check(
      Array.from(geoLow.fillStylesUsed).some((c) => c.startsWith('rgba(241, 245, 249')) &&
        !Array.from(geoLow.fillStylesUsed).some((c) => c.startsWith('rgba(248, 250, 252')) &&
        geoLow.getDrawCalls() < geoA.getDrawCalls(),
      'lowPerf geothermal_generator culls secondary steam plumes while preserving primary twin vents and copper pipes'
    );

    // 3f. vanometric_cell: sleek white-gold & cyan archotech obelisk with floating geometric ring halo (#38bdf8/#fbbf24)
    const vcA = renderOne('vanometric_cell', { animTime: 30.0 });
    const vcB = renderOne('vanometric_cell', { animTime: 31.7 });
    const vcLow = renderOne('vanometric_cell', { animTime: 30.0, lowPerf: true });
    const vcFlare = renderOne('vanometric_cell', { animTime: 30.0, weather: 'solar_flare' });
    check(
      vcA.fillStylesUsed.has('#f8fafc') &&
        vcA.fillStylesUsed.has('#fbbf24') &&
        vcA.fillStylesUsed.has('#38bdf8') &&
        vcA.fillStylesUsed.has('#cffafe') &&
        vcA.strokeStylesUsed.has('#38bdf8') &&
        vcA.strokeStylesUsed.has('#fbbf24') &&
        vcA.getEllipseCalls() >= 2 &&
        vcA.getRadialGradients() === 1,
      'Operational vanometric_cell renders white-gold & cyan archotech obelisk, floating geometric ring halo (#38bdf8/#fbbf24), and crisp radial glow'
    );
    check(
      vcA.opTrace.join('|') !== vcB.opTrace.join('|'),
      'vanometric_cell floating geometric halo and orbiting nodes animate deterministically over time'
    );
    check(
      vcLow.getEllipseCalls() === 0 &&
        vcLow.getRadialGradients() === 0 &&
        vcLow.fillStylesUsed.has('#38bdf8') &&
        vcLow.fillStylesUsed.has('#fbbf24'),
      'lowPerf vanometric_cell culls floating ring halo and radial glow cleanly while keeping obelisk & cyan core crisp'
    );
    check(
      vcFlare.getEllipseCalls() === 0 && !vcFlare.fillStylesUsed.has('#cffafe'),
      'vanometric_cell dims archotech core and halo cleanly during solar_flare'
    );

    // 3g. power_switch: compact steel breaker with heavy industrial lever (emerald #10b981 UP vs amber #f59e0b DOWN)
    const [sx, sy] = coords.power_switch;
    const switchCenterY = sy * TILE_SIZE + TILE_SIZE / 2;
    const swOn = renderOne('power_switch', { switchOff: false });
    const swOff = renderOne('power_switch', { switchOff: true });
    const swLow = renderOne('power_switch', { switchOff: false, lowPerf: true });

    const onHandle = swOn.roundRectCalls.find((r) => r.style === '#10b981');
    const offHandle = swOff.roundRectCalls.find((r) => r.style === '#f59e0b');
    check(
      swOn.fillStylesUsed.has('#1e293b') &&
        swOn.fillStylesUsed.has('#334155') &&
        swOn.fillStylesUsed.has('#10b981') &&
        onHandle !== undefined &&
        onHandle.y < switchCenterY &&
        swOn.getRadialGradients() === 1,
      `ON power_switch draws steel breaker housing with emerald (#10b981) lever UP (handleY=${onHandle?.y.toFixed(1)} < cy=${switchCenterY})`
    );
    check(
      swOff.fillStylesUsed.has('#f59e0b') &&
        offHandle !== undefined &&
        offHandle.y > switchCenterY &&
        swOff.getRadialGradients() === 1,
      `OFF power_switch (switchOff=true) flips lever DOWN in warm amber (#f59e0b) (handleY=${offHandle?.y.toFixed(1)} > cy=${switchCenterY})`
    );
    check(
      swLow.getRadialGradients() === 0 && swLow.fillStylesUsed.has('#10b981'),
      'lowPerf power_switch culls radial bloom while keeping emerald breaker lever crisp'
    );

    // Non-finite coordinate safety guard
    const nanRec = createRecordingCanvasContext();
    drawWave29PowerStructure(
      nanRec.ctx,
      s,
      s.tiles[12][12],
      'wood_generator',
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NaN,
      true,
      false,
      false
    );
    check(
      nanRec.nonFiniteCalls.length === 0 && nanRec.getDrawCalls() === 0,
      'drawWave29PowerStructure safely aborts on non-finite coordinates with 0 NaN calls'
    );
  }

  // =========================================================================
  // 4. Wave 26 BrokenDown Machine Indicator Inheritance on ALL 5 Breakable
  //    Wave 29 Generators (wood, chemfuel, wind, watermill, geothermal)
  // =========================================================================
  {
    const breakableGenerators: Wave29PowerStructureKind[] = [
      'wood_generator',
      'chemfuel_generator',
      'wind_turbine',
      'watermill_generator',
      'geothermal_generator',
    ];
    for (const k of breakableGenerators) {
      const s = makeWave29VisualState(2910);
      const g0 = getSteamGeysers(s)[0];
      const tx = k === 'geothermal_generator' ? g0.x : 14;
      const ty = k === 'geothermal_generator' ? g0.y : 14;
      if (k === 'watermill_generator') {
        s.tiles[ty][tx + 1].terrain = 'water';
      }
      putStruct(s, tx, ty, k, {
        brokenDown: false,
        ...(k === 'wood_generator' || k === 'chemfuel_generator' ? { fuelLevel: 0.7 } : {}),
      });
      markGridDirty(s);

      const cam = { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE, zoom: 1.25 };
      const healthyRec = createRecordingCanvasContext();
      renderGame(healthyRec.ctx, 560, 400, s, cam, [], { category: 'select' }, null);

      s.tiles[ty][tx].structure!.brokenDown = true;
      check(isStructureBrokenDown(s.tiles[ty][tx].structure), `${k} brokenDown flag detected`);
      const brokenRec = createRecordingCanvasContext();
      renderGame(brokenRec.ctx, 560, 400, s, cam, [], { category: 'select' }, null);

      check(
        healthyRec.nonFiniteCalls.length === 0 && brokenRec.nonFiniteCalls.length === 0,
        `${k} healthy & brokenDown renderGame scenes emit 0 NaN`
      );
      check(
        brokenRec.fillStylesUsed.has('#dc2626') &&
          brokenRec.strokeStylesUsed.has('#fbbf24') &&
          brokenRec.fillStylesUsed.has('#fef08a') &&
          brokenRec.strokeStylesUsed.has('#38bdf8'),
        `${k} cleanly inherits drawBrokenDownMachineIndicator (amber-blue sparks + red-amber bolt/wrench alert badge) when brokenDown === true`
      );
    }
  }

  // =========================================================================
  // 5. Full Integrated renderGame: Untapped Steam Geysers, All 7 Structures,
  //    Minimap Palette, Night Light Halos, lowPerf Culling, 0 Math.random(),
  //    0 NaN, Zero State Mutation, & Byte-for-Byte Deterministic Parity
  // =========================================================================
  {
    const s = makeWave29VisualState(2905);
    const geysers = getSteamGeysers(s);
    check(geysers.length >= 2, 'Integrated scene has >= 2 steam geysers (1 tapped, >=1 untapped)');
    const gTapped = geysers[0];
    const gUntapped = geysers[1];

    // Water channel next to watermill
    s.tiles[14][19].terrain = 'water';
    s.tiles[15][19].terrain = 'water';

    putStruct(s, 13, 14, 'wood_generator', { fuelLevel: 0.8 });
    putStruct(s, 15, 14, 'chemfuel_generator', { fuelLevel: 0.75 });
    putStruct(s, 13, 18, 'wind_turbine');
    putStruct(s, 18, 14, 'watermill_generator');
    putStruct(s, gTapped.x, gTapped.y, 'geothermal_generator');
    putStruct(s, 15, 16, 'vanometric_cell');
    putStruct(s, 17, 16, 'power_switch', { switchOff: false });
    putStruct(s, 19, 16, 'power_switch', { switchOff: true });
    markGridDirty(s);

    // Center camera zoomed slightly out so tapped geyser, untapped geyser, and all 7 structures fit
    const camX = ((gTapped.x + gUntapped.x + 16) / 3) * TILE_SIZE;
    const camY = ((gTapped.y + gUntapped.y + 15) / 3) * TILE_SIZE;
    const cam = { x: camX, y: camY, zoom: 0.65 };

    const snapBefore = JSON.stringify({
      resources: s.resources,
      mapSeed: s.mapSeed,
      structures: [
        s.tiles[14][13].structure,
        s.tiles[14][15].structure,
        s.tiles[18][13].structure,
        s.tiles[14][18].structure,
        s.tiles[gTapped.y][gTapped.x].structure,
        s.tiles[gUntapped.y][gUntapped.x].structure,
        s.tiles[16][15].structure,
        s.tiles[16][17].structure,
        s.tiles[16][19].structure,
      ],
    });

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };

    try {
      // 5a. Daytime full-mode byte-for-byte deterministic render parity
      s.hour = 13;
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const fullA = createRecordingCanvasContext();
      const fullB = createRecordingCanvasContext();
      renderGame(fullA.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);
      renderGame(fullB.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);

      check(
        fullA.nonFiniteCalls.length === 0 && fullB.nonFiniteCalls.length === 0,
        'Integrated Wave 29 daytime renderGame emits 0 NaN calls'
      );
      check(
        fullA.opTrace.length === fullB.opTrace.length &&
          fullA.opTrace.join('|') === fullB.opTrace.join('|'),
        `Integrated Wave 29 daytime scene achieves byte-for-byte deterministic parity (${fullA.opTrace.length} ops)`
      );
      check(
        fullA.fillStylesUsed.has('#ea580c') &&
          fullA.fillStylesUsed.has('#365314') &&
          fullA.fillStylesUsed.has('#f59e0b') &&
          fullA.fillStylesUsed.has('#cbd5e1') &&
          fullA.fillStylesUsed.has('#b8763b') &&
          fullA.fillStylesUsed.has('#10b981') &&
          fullA.fillStylesUsed.has('#38bdf8') &&
          fullA.fillStylesUsed.has('#f0fdfa'),
        'Integrated renderGame paints untapped steam geysers and all 7 Wave 29 power structures visibly'
      );

      // 5b. Minimap palette verification across all 7 Wave 29 structures (incl. switch ON/OFF) + Steam Geysers
      const prevDoc = (globalThis as { document?: unknown }).document;
      const miniRec = createRecordingCanvasContext();
      try {
        (globalThis as { document?: unknown }).document = {
          createElement: () => ({
            width: 0,
            height: 0,
            getContext: () => miniRec.ctx,
          }),
        };
        const prevColonyId = s.colonyId;
        s.colonyId = 'w29_minimap_palette_verify';
        const mainRec = createRecordingCanvasContext();
        renderGame(mainRec.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);
        s.colonyId = prevColonyId;
        check(
          miniRec.nonFiniteCalls.length === 0 &&
            miniRec.fillStylesUsed.has('#b45309') &&
            miniRec.fillStylesUsed.has('#f59e0b') &&
            miniRec.fillStylesUsed.has('#cbd5e1') &&
            miniRec.fillStylesUsed.has('#0284c7') &&
            miniRec.fillStylesUsed.has('#14b8a6') &&
            miniRec.fillStylesUsed.has('#38bdf8') &&
            miniRec.fillStylesUsed.has('#10b981') &&
            miniRec.fillStylesUsed.has('#d97706') &&
            miniRec.fillStylesUsed.has('#67e8f9'),
          'Minimap terrain cache paints distinct colors for all 7 Wave 29 power structures (incl. switch ON/OFF) and untapped Steam Geysers with 0 NaN'
        );
      } finally {
        if (prevDoc === undefined) {
          delete (globalThis as { document?: unknown }).document;
        } else {
          (globalThis as { document?: unknown }).document = prevDoc;
        }
      }

      // 5c. Daytime lowPerf render parity & culling
      s.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
      const lowA = createRecordingCanvasContext();
      const lowB = createRecordingCanvasContext();
      renderGame(lowA.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);
      renderGame(lowB.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);

      check(
        lowA.nonFiniteCalls.length === 0 && lowB.nonFiniteCalls.length === 0,
        'Integrated Wave 29 lowPerf renderGame emits 0 NaN calls'
      );
      check(
        lowA.opTrace.length === lowB.opTrace.length &&
          lowA.opTrace.join('|') === lowB.opTrace.join('|'),
        `Integrated Wave 29 lowPerf scene achieves byte-for-byte deterministic parity (${lowA.opTrace.length} ops)`
      );
      check(
        lowA.getDrawCalls() < fullA.getDrawCalls(),
        `Integrated Wave 29 lowPerf cleanly culls wisps, puffs, trails, droplets, secondary plumes & ring halo (${lowA.getDrawCalls()} < ${fullA.getDrawCalls()})`
      );

      // 5d. Night light halos (hour = 23): firebox wood_generator, amber chemfuel_generator,
      //     cyan-gold vanometric_cell, emerald geothermal_generator, green/amber power_switch
      s.hour = 23;
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const nightA = createRecordingCanvasContext();
      const nightB = createRecordingCanvasContext();
      renderGame(nightA.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);
      renderGame(nightB.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);

      check(
        nightA.nonFiniteCalls.length === 0 &&
          nightA.opTrace.join('|') === nightB.opTrace.join('|'),
        'Integrated Wave 29 night lighting pass achieves 0 NaN & byte-for-byte deterministic parity'
      );
      check(
        nightA.gradientStops.some((st) => st.includes('249, 115, 22')) &&
          nightA.gradientStops.some((st) => st.includes('245, 158, 11')) &&
          nightA.gradientStops.some((st) => st.includes('56, 189, 248')) &&
          nightA.gradientStops.some((st) => st.includes('251, 191, 36')) &&
          nightA.gradientStops.some((st) => st.includes('16, 185, 129')),
        'Night lighting pass renders firebox wood_generator (249, 115, 22), amber chemfuel/switch-off (245, 158, 11), cyan-gold vanometric_cell (56, 189, 248 / 251, 191, 36), and emerald geothermal/switch-on (16, 185, 129) halos'
      );

      // Verify dry wood/chemfuel generators extinguish their firebox/amber night halos
      s.tiles[14][13].structure!.fuelLevel = 0;
      s.tiles[14][15].structure!.fuelLevel = 0;
      s.tiles[16][19].structure!.switchOff = false;
      const nightDry = createRecordingCanvasContext();
      renderGame(nightDry.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);
      check(
        nightDry.nonFiniteCalls.length === 0 &&
          !nightDry.gradientStops.some((st) => st.includes('249, 115, 22')) &&
          !nightDry.gradientStops.some((st) => st.includes('245, 158, 11')) &&
          nightDry.gradientStops.some((st) => st.includes('56, 189, 248')) &&
          nightDry.gradientStops.some((st) => st.includes('16, 185, 129')),
        'Dry wood/chemfuel generators extinguish their firebox & amber night halos while vanometric_cell and geothermal/switch-on stay illuminated'
      );

      // Verify solar_flare extinguishes electrical night halos cleanly
      s.weather.type = 'solar_flare';
      const nightFlare = createRecordingCanvasContext();
      renderGame(nightFlare.ctx, 1200, 800, s, cam, [], { category: 'select' }, null);
      check(
        nightFlare.nonFiniteCalls.length === 0 &&
          !nightFlare.gradientStops.some((st) => st.includes('56, 189, 248')) &&
          !nightFlare.gradientStops.some((st) => st.includes('16, 185, 129')),
        'Solar flare extinguishes electrical night light halos cleanly with 0 NaN'
      );

      // Restore temporary test toggles before final zero-mutation check
      s.weather.type = 'clear';
      s.tiles[14][13].structure!.fuelLevel = 0.8;
      s.tiles[14][15].structure!.fuelLevel = 0.75;
      s.tiles[16][19].structure!.switchOff = true;
    } finally {
      Math.random = origRandom;
    }

    const snapAfter = JSON.stringify({
      resources: s.resources,
      mapSeed: s.mapSeed,
      structures: [
        s.tiles[14][13].structure,
        s.tiles[14][15].structure,
        s.tiles[18][13].structure,
        s.tiles[14][18].structure,
        s.tiles[gTapped.y][gTapped.x].structure,
        s.tiles[gUntapped.y][gUntapped.x].structure,
        s.tiles[16][15].structure,
        s.tiles[16][17].structure,
        s.tiles[16][19].structure,
      ],
    });
    check(
      snapBefore === snapAfter,
      'renderGame performs zero state mutations across Wave 29 power grid visuals'
    );
    check(
      randomCalls === 0,
      `0 Math.random() calls across all Wave 29 renderGame runs (got ${randomCalls})`
    );
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 29 Track 4 2.5D RimWorld Power Grid & Steam Geyser Visuals (untapped Steam Geysers, wood_generator, chemfuel_generator, wind_turbine clearance scaling, watermill_generator, geothermal_generator, vanometric_cell, power_switch ON/OFF), brokenDown badge inheritance on all 5 breakable generators, minimap colors, night light halos, lowPerf culling, 0 Math.random(), 0 NaN, zero state mutation, and byte-for-byte deterministic render parity',
  };
}
