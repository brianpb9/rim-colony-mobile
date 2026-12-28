import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { isSunLampActiveHour } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE28_PRODUCTION_STRUCTURE_KINDS,
  computeToolCabinetLinkTargets,
  drawWave28ProductionStructure,
  isStructureBrokenDown,
  isWave28ProductionStructure,
  renderGame,
  type Wave28ProductionStructureKind,
} from '../src/game/renderer';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeWave28VisualState(seed = 280428): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Smelter Ridge',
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
  state.gameTime = 842.5;
  state.day = 16;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  state.resources = {
    wood: 200,
    steel: 240,
    stone: 180,
    raw_food: 70,
    meal: 45,
    medicine: 18,
    silver: 650,
    component: 12,
    chemfuel: 20,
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
      id: `w28_col_${i + 1}`,
      name: ['Nadia', 'Bram', 'Kira'][i] ?? `Crew ${i + 1}`,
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
  const maxHp = opts?.maxHp ?? STRUCTURES[type]?.maxHp ?? 180;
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
  let lineDashCalls = 0;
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
    setLineDash: (segs: number[]) => {
      if (segs.length > 0) lineDashCalls++;
      record('setLineDash', [segs]);
    },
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
    getLineDashCalls: () => lineDashCalls,
  };
}

export async function runWave28MachinesIIIVisualsTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave28MachinesIIIVisuals FAIL: ${msg}`);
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
  // 2. Predicate, Tool Cabinet Links & All 5 Wave 28 2.5D Production Machines
  //    (Powered, Unpowered, BrokenDown, Sun Lamp Day vs Night, lowPerf Culling,
  //     Zero Forbidden Suite 203 Hexes, 0 NaN)
  // =========================================================================
  {
    const expectedKinds: Wave28ProductionStructureKind[] = [
      'electric_smelter',
      'deep_drill',
      'drug_lab',
      'art_bench',
      'sun_lamp',
    ];
    check(
      WAVE28_PRODUCTION_STRUCTURE_KINDS.length === 5 &&
        expectedKinds.every((k) => isWave28ProductionStructure(k)),
      'isWave28ProductionStructure recognizes all 5 Wave 28 production machines'
    );
    check(
      !isWave28ProductionStructure('fabrication_bench') &&
        !isWave28ProductionStructure('machining_table') &&
        !isWave28ProductionStructure('forge') &&
        !isWave28ProductionStructure(null),
      'isWave28ProductionStructure ignores Wave 26, Wave 27, legacy, and null structures'
    );

    const s = makeWave28VisualState(2801);
    const coords: Record<Wave28ProductionStructureKind, [number, number]> = {
      electric_smelter: [11, 12],
      deep_drill: [13, 12],
      drug_lab: [15, 12],
      art_bench: [11, 14],
      sun_lamp: [15, 14],
    };
    for (const k of expectedKinds) {
      const [x, y] = coords[k];
      putStruct(s, x, y, k);
    }
    putStruct(s, 13, 13, 'tool_cabinet');
    markGridDirty(s);

    // Tool Cabinet links cleanly to electric_smelter, drug_lab, and art_bench (NOT deep_drill / sun_lamp)
    const links = computeToolCabinetLinkTargets(s, 13, 13);
    check(
      links.some((l) => l.type === 'electric_smelter') &&
        links.some((l) => l.type === 'drug_lab') &&
        links.some((l) => l.type === 'art_bench') &&
        !links.some((l) => l.type === 'deep_drill') &&
        !links.some((l) => l.type === 'sun_lamp'),
      `tool_cabinet links to electric_smelter, drug_lab, and art_bench only (found ${links.map((l) => l.type).join(',')})`
    );

    const renderOne = (
      kind: Wave28ProductionStructureKind,
      opts: {
        powered: boolean;
        brokenDown?: boolean;
        lowPerf?: boolean;
        reducedMotion?: boolean;
        animTime?: number;
        hour?: number;
      }
    ) => {
      const [x, y] = coords[kind];
      const tile = s.tiles[y][x];
      const prevBroken = (tile.structure as { brokenDown?: boolean } | null)?.brokenDown;
      const prevHour = s.hour;
      if (tile.structure) {
        (tile.structure as { brokenDown?: boolean }).brokenDown = Boolean(opts.brokenDown);
      }
      if (opts.hour !== undefined) s.hour = opts.hour;
      const rec = createRecordingCanvasContext();
      drawWave28ProductionStructure(
        rec.ctx,
        s,
        tile,
        kind,
        x * TILE_SIZE,
        y * TILE_SIZE,
        opts.animTime ?? 61.25,
        opts.powered,
        Boolean(opts.lowPerf),
        Boolean(opts.reducedMotion)
      );
      s.hour = prevHour;
      if (tile.structure) {
        (tile.structure as { brokenDown?: boolean }).brokenDown = prevBroken;
      }
      return rec;
    };

    // Universal invariants across all 5 healthy Wave 28 machines
    for (const k of expectedKinds) {
      const pow = renderOne(k, { powered: true, hour: 13 });
      const unpow = renderOne(k, { powered: false, hour: 13 });
      const broken = renderOne(k, { powered: true, brokenDown: true, hour: 13 });
      const low = renderOne(k, { powered: true, lowPerf: true, hour: 13 });
      const red = renderOne(k, { powered: true, reducedMotion: true, hour: 13 });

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
          !pow.fillStylesUsed.has('#4338ca') &&
          !unpow.fillStylesUsed.has('#dc2626') &&
          !unpow.fillStylesUsed.has('#e11d48') &&
          !unpow.fillStylesUsed.has('#4338ca'),
        `${k} avoids raw Suite 203 empty-depot sentinel hexes (#dc2626, #e11d48, #4338ca)`
      );
      check(
        low.getDrawCalls() < pow.getDrawCalls(),
        `${k} lowPerf strictly culls secondary flourishes (${low.getDrawCalls()} < ${pow.getDrawCalls()})`
      );
    }

    // 2a. electric_smelter: riveted cast-iron housing, molten orange-amber crucible (#f59e0b/#ea580c),
    //     deterministic heat shimmer/ember motes (culled in lowPerf), stacked steel ingots
    const smPowA = renderOne('electric_smelter', { powered: true, animTime: 18.0 });
    const smPowB = renderOne('electric_smelter', { powered: true, animTime: 19.3 });
    const smUnpow = renderOne('electric_smelter', { powered: false });
    const smBroken = renderOne('electric_smelter', { powered: true, brokenDown: true });
    const smLow = renderOne('electric_smelter', { powered: true, lowPerf: true });
    check(
      smPowA.fillStylesUsed.has('#334155') &&
        smPowA.fillStylesUsed.has('#94a3b8') &&
        smPowA.fillStylesUsed.has('#ea580c') &&
        smPowA.fillStylesUsed.has('#f59e0b') &&
        smPowA.fillStylesUsed.has('#fbbf24') &&
        smPowA.fillStylesUsed.has('#cbd5e1') &&
        smPowA.fillStylesUsed.has('#f1f5f9') &&
        smPowA.fillStylesUsed.has('#fde047') &&
        smPowA.getRadialGradients() === 1 &&
        smPowA.getQuadraticCurves() >= 2,
      'Powered electric_smelter draws riveted cast-iron housing, molten crucible (#ea580c/#f59e0b), stacked steel ingots, radial glow, shimmer curves, and ember motes'
    );
    check(
      smPowA.opTrace.join('|') !== smPowB.opTrace.join('|'),
      'Powered electric_smelter shimmer and ember motes animate deterministically over simTime'
    );
    check(
      !smUnpow.fillStylesUsed.has('#ea580c') &&
        !smUnpow.fillStylesUsed.has('#f59e0b') &&
        smUnpow.getRadialGradients() === 0 &&
        !smBroken.fillStylesUsed.has('#ea580c') &&
        !smBroken.fillStylesUsed.has('#f59e0b') &&
        smBroken.getRadialGradients() === 0,
      'Unpowered and brokenDown electric_smelter cool the molten crucible and disable shimmer/embers'
    );
    check(
      smLow.fillStylesUsed.has('#ea580c') &&
        smLow.fillStylesUsed.has('#f59e0b') &&
        smLow.getRadialGradients() === 0 &&
        smLow.getQuadraticCurves() === 0 &&
        !smLow.fillStylesUsed.has('#fde047'),
      'lowPerf electric_smelter keeps molten crucible readable while cleanly culling bloom, shimmer, and ember motes'
    );

    // 2b. deep_drill: rugged industrial steel tripod gantry, yellow-amber hazard chevrons,
    //     vertical helical drill auger shaft with rotation lines & rock-dust puffs, bore collar
    const ddPowA = renderOne('deep_drill', { powered: true, animTime: 14.0 });
    const ddPowB = renderOne('deep_drill', { powered: true, animTime: 15.2 });
    const ddUnpow = renderOne('deep_drill', { powered: false });
    const ddBroken = renderOne('deep_drill', { powered: true, brokenDown: true });
    const ddLow = renderOne('deep_drill', { powered: true, lowPerf: true });
    check(
      ddPowA.fillStylesUsed.has('#eab308') &&
        ddPowA.fillStylesUsed.has('#f59e0b') &&
        ddPowA.strokeStylesUsed.has('#1e293b') &&
        ddPowA.strokeStylesUsed.has('#334155') &&
        ddPowA.strokeStylesUsed.has('#f8fafc') &&
        ddPowA.fillStylesUsed.has('#22c55e') &&
        ddPowA.getEllipseCalls() >= 3 &&
        Array.from(ddPowA.fillStylesUsed).some((c) => c.startsWith('rgba(214, 211, 209')),
      'Powered deep_drill draws steel tripod gantry, yellow-amber hazard chevrons (#eab308/#1e293b), bore collar, helical auger spin highlights (#f8fafc), and rock-dust puffs'
    );
    check(
      ddPowA.opTrace.join('|') !== ddPowB.opTrace.join('|'),
      'Powered deep_drill auger rotation lines and rock-dust puffs animate deterministically over simTime'
    );
    check(
      !ddUnpow.fillStylesUsed.has('#22c55e') &&
        !ddUnpow.strokeStylesUsed.has('#f8fafc') &&
        !Array.from(ddUnpow.fillStylesUsed).some((c) => c.startsWith('rgba(214, 211, 209')) &&
        !ddBroken.fillStylesUsed.has('#22c55e') &&
        !ddBroken.strokeStylesUsed.has('#f8fafc') &&
        !Array.from(ddBroken.fillStylesUsed).some((c) => c.startsWith('rgba(214, 211, 209')),
      'Unpowered and brokenDown deep_drill stop spin highlights, dust puffs, and green motor LED'
    );
    check(
      !ddLow.strokeStylesUsed.has('#f8fafc') &&
        !Array.from(ddLow.fillStylesUsed).some((c) => c.startsWith('rgba(214, 211, 209')) &&
        ddLow.fillStylesUsed.has('#22c55e'),
      'lowPerf deep_drill culls dust puffs and spin highlights while keeping hazard gantry and motor LED clear'
    );

    // 2c. drug_lab: non-electric timber-and-steel apothecary bench, emerald (#10b981) & amber vials,
    //     copper alembic condenser coil, ceramic mortar & pestle, warm tabletop oil lamp
    const dlFull = renderOne('drug_lab', { powered: false });
    const dlLow = renderOne('drug_lab', { powered: false, lowPerf: true });
    check(
      dlFull.fillStylesUsed.has('#334155') &&
        dlFull.fillStylesUsed.has('#b47439') &&
        dlFull.fillStylesUsed.has('#10b981') &&
        dlFull.fillStylesUsed.has('#f59e0b') &&
        dlFull.fillStylesUsed.has('#b45309') &&
        dlFull.strokeStylesUsed.has('#d97706') &&
        dlFull.fillStylesUsed.has('#f1f5f9') &&
        dlFull.strokeStylesUsed.has('#f8fafc') &&
        dlFull.fillStylesUsed.has('#fef08a') &&
        dlFull.getQuadraticCurves() >= 2 &&
        dlFull.getRadialGradients() === 1,
      'Non-electric drug_lab renders timber-and-steel bench, emerald (#10b981) & amber vials, copper alembic condenser coil, ceramic mortar & pestle, and warm tabletop oil lamp even without grid power'
    );
    check(
      dlLow.getRadialGradients() === 0 &&
        !dlLow.strokeStylesUsed.has('#fbbf24') &&
        dlLow.fillStylesUsed.has('#10b981') &&
        dlLow.fillStylesUsed.has('#fef08a'),
      'lowPerf drug_lab culls oil-lamp radial bloom and secondary coil glint while preserving vials and flame'
    );

    // 2d. art_bench: non-electric oak sculptor's workbench, pale marble/alabaster bust on carved plinth,
    //     brass chisel & wooden mallet, subtle stone dust curls (culled in lowPerf)
    const abFullA = renderOne('art_bench', { powered: false, animTime: 22.0 });
    const abFullB = renderOne('art_bench', { powered: false, animTime: 23.1 });
    const abLow = renderOne('art_bench', { powered: false, lowPerf: true, animTime: 22.0 });
    check(
      abFullA.fillStylesUsed.has('#b8763b') &&
        abFullA.fillStylesUsed.has('#cbd5e1') &&
        abFullA.fillStylesUsed.has('#f8fafc') &&
        abFullA.fillStylesUsed.has('#f1f5f9') &&
        abFullA.fillStylesUsed.has('#eab308') &&
        abFullA.fillStylesUsed.has('#7c4a21') &&
        abFullA.fillStylesUsed.has('#c08448') &&
        abFullA.getQuadraticCurves() >= 2,
      'art_bench draws oak workbench (#b8763b), carved plinth (#cbd5e1), alabaster bust (#f8fafc/#f1f5f9), brass chisel (#eab308), wooden mallet (#7c4a21/#c08448), and stone dust curls'
    );
    check(
      abFullA.opTrace.join('|') !== abFullB.opTrace.join('|'),
      'art_bench stone dust curls animate deterministically over simTime'
    );
    check(
      abLow.getQuadraticCurves() === 0 && abLow.fillStylesUsed.has('#f8fafc'),
      'lowPerf art_bench culls stone dust curls cleanly while preserving alabaster bust and tools'
    );

    // 2e. sun_lamp: brushed-steel tripod dome reflector with glowing warm-white/golden light cone &
    //     radial grow-aura during daytime (isSunLampActiveHour: 06:00-20:00) when powered & !brokenDown;
    //     visibly dimmed/standby at night
    check(
      isSunLampActiveHour({ hour: 6 }) &&
        isSunLampActiveHour({ hour: 13 }) &&
        isSunLampActiveHour({ hour: 19.5 }) &&
        !isSunLampActiveHour({ hour: 20 }) &&
        !isSunLampActiveHour({ hour: 23 }) &&
        !isSunLampActiveHour({ hour: 5.5 }),
      'Canonical isSunLampActiveHour matches active daytime window [06:00, 20:00) and night standby [20:00, 06:00)'
    );
    const slDay = renderOne('sun_lamp', { powered: true, hour: 13 });
    const slDawn = renderOne('sun_lamp', { powered: true, hour: 6 });
    const slDuskActive = renderOne('sun_lamp', { powered: true, hour: 19.5 });
    const slNight20 = renderOne('sun_lamp', { powered: true, hour: 20 });
    const slNight23 = renderOne('sun_lamp', { powered: true, hour: 23 });
    const slPreDawn = renderOne('sun_lamp', { powered: true, hour: 5.5 });
    const slUnpowDay = renderOne('sun_lamp', { powered: false, hour: 13 });
    const slBrokenDay = renderOne('sun_lamp', { powered: true, brokenDown: true, hour: 13 });
    const slLowDay = renderOne('sun_lamp', { powered: true, lowPerf: true, hour: 13 });

    check(
      slDay.fillStylesUsed.has('#cbd5e1') &&
        slDay.fillStylesUsed.has('#fde047') &&
        slDay.fillStylesUsed.has('#fef9c3') &&
        slDay.fillStylesUsed.has('#ffffff') &&
        slDay.fillStylesUsed.has('rgba(254, 249, 195, 0.38)') &&
        slDay.getRadialGradients() === 1 &&
        slDawn.getRadialGradients() === 1 &&
        slDuskActive.getRadialGradients() === 1,
      'Powered sun_lamp renders brushed-steel dome, warm-white/golden light cone, and radial grow-aura across active daytime hours (06:00-19:59)'
    );
    check(
      slNight20.getRadialGradients() === 0 &&
        slNight23.getRadialGradients() === 0 &&
        slPreDawn.getRadialGradients() === 0 &&
        !slNight23.fillStylesUsed.has('#fde047') &&
        !slNight23.fillStylesUsed.has('#fef9c3') &&
        !slNight23.fillStylesUsed.has('#ffffff') &&
        slNight23.fillStylesUsed.has('#334155') &&
        slNight23.fillStylesUsed.has('#38bdf8'),
      'Powered sun_lamp visibly dims into nighttime standby (20:00-06:00) with no light cone or radial grow-aura'
    );
    check(
      slUnpowDay.getRadialGradients() === 0 &&
        !slUnpowDay.fillStylesUsed.has('#fde047') &&
        slBrokenDay.getRadialGradients() === 0 &&
        !slBrokenDay.fillStylesUsed.has('#fde047'),
      'Unpowered and brokenDown sun_lamp turn off daytime photosynthetic glow cleanly'
    );
    check(
      slLowDay.getRadialGradients() === 0 &&
        slLowDay.fillStylesUsed.has('#fde047') &&
        slLowDay.fillStylesUsed.has('#fef9c3') &&
        slLowDay.getDrawCalls() < slDay.getDrawCalls(),
      'lowPerf daytime sun_lamp culls radial grow-aura while keeping dome reflector and light cone readable'
    );

    // 2f. Non-finite coordinate & animTime safety guard
    const nanRec = createRecordingCanvasContext();
    drawWave28ProductionStructure(
      nanRec.ctx,
      s,
      s.tiles[12][11],
      'electric_smelter',
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NaN,
      true,
      false,
      false
    );
    check(
      nanRec.nonFiniteCalls.length === 0 && nanRec.getDrawCalls() === 0,
      'drawWave28ProductionStructure safely aborts on non-finite coordinates with 0 NaN calls'
    );
  }

  // =========================================================================
  // 3. Wave 26 BrokenDown Machine Indicator Inheritance on Electric Machines
  //    (`electric_smelter`, `deep_drill`, `sun_lamp`)
  // =========================================================================
  {
    const electricKinds: Wave28ProductionStructureKind[] = [
      'electric_smelter',
      'deep_drill',
      'sun_lamp',
    ];
    for (const k of electricKinds) {
      const s = makeWave28VisualState(2810);
      putStruct(s, 10, 11, 'solar_panel');
      putStruct(s, 11, 11, 'solar_panel');
      putStruct(s, 12, 11, 'solar_panel');
      putStruct(s, 10, 12, 'battery');
      s.batteryCharge = 1000;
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
        `${k} automatically inherits Wave 26 drawBrokenDownMachineIndicator (amber-blue sparks + red-amber bolt/wrench badge) when brokenDown === true`
      );
    }
  }

  // =========================================================================
  // 4. Full Integrated renderGame: All 5 Machines, Tool Cabinet Golden Links,
  //    Dusk/Night Light Halos, Sun Lamp Day/Night Halo Parity, lowPerf Culling,
  //    0 Math.random(), 0 NaN, Zero Mutation, & Byte-for-Byte Determinism
  // =========================================================================
  {
    const s = makeWave28VisualState(2804);
    putStruct(s, 8, 11, 'solar_panel');
    putStruct(s, 9, 11, 'solar_panel');
    putStruct(s, 10, 11, 'solar_panel');
    putStruct(s, 11, 11, 'solar_panel');
    putStruct(s, 8, 12, 'battery');
    putStruct(s, 9, 12, 'battery');
    putStruct(s, 10, 12, 'battery');
    putStruct(s, 11, 12, 'battery');
    s.batteryCharge = 2200;

    putStruct(s, 12, 12, 'electric_smelter');
    putStruct(s, 14, 12, 'deep_drill');
    putStruct(s, 16, 12, 'drug_lab');
    putStruct(s, 12, 14, 'art_bench');
    putStruct(s, 16, 14, 'sun_lamp');
    putStruct(s, 14, 13, 'tool_cabinet');
    putStruct(s, 14, 15, 'electric_smelter', { brokenDown: true });
    markGridDirty(s);

    const cam = { x: 14 * TILE_SIZE, y: 13.5 * TILE_SIZE, zoom: 1.15 };
    const snapBefore = JSON.stringify({
      resources: s.resources,
      structures: [
        s.tiles[12][12].structure,
        s.tiles[12][14].structure,
        s.tiles[12][16].structure,
        s.tiles[14][12].structure,
        s.tiles[14][16].structure,
        s.tiles[13][14].structure,
        s.tiles[15][14].structure,
      ],
    });

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };

    try {
      // Daytime full-mode byte-for-byte parity & Tool Cabinet golden link rendering
      s.hour = 13;
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const fullA = createRecordingCanvasContext();
      const fullB = createRecordingCanvasContext();
      renderGame(fullA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(fullB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);

      check(
        fullA.nonFiniteCalls.length === 0 && fullB.nonFiniteCalls.length === 0,
        'Integrated Wave 28 daytime full-mode scene emits 0 NaN calls'
      );
      check(
        fullA.opTrace.length === fullB.opTrace.length &&
          fullA.opTrace.join('|') === fullB.opTrace.join('|'),
        `Integrated Wave 28 daytime full-mode scene achieves byte-for-byte deterministic parity (${fullA.opTrace.length} ops)`
      );
      check(
        fullA.fillStylesUsed.has('#ea580c') &&
          fullA.fillStylesUsed.has('#eab308') &&
          fullA.fillStylesUsed.has('#10b981') &&
          fullA.fillStylesUsed.has('#b8763b') &&
          fullA.fillStylesUsed.has('#fde047') &&
          fullA.fillStylesUsed.has('#fef9c3') &&
          fullA.getLineDashCalls() > 0 &&
          Array.from(fullA.strokeStylesUsed).some((st) => st.includes('251, 191, 36')),
        'Integrated renderGame paints all 5 Wave 28 machines visibly plus golden dotted Tool Cabinet links'
      );

      // Minimap palette verification across all 5 Wave 28 structures (via temporary offscreen stub)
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
        s.colonyId = 'w28_minimap_palette_verify';
        const mainRec = createRecordingCanvasContext();
        renderGame(mainRec.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
        s.colonyId = prevColonyId;
        check(
          miniRec.nonFiniteCalls.length === 0 &&
            miniRec.fillStylesUsed.has('#ea580c') &&
            miniRec.fillStylesUsed.has('#eab308') &&
            miniRec.fillStylesUsed.has('#10b981') &&
            miniRec.fillStylesUsed.has('#e2e8f0') &&
            miniRec.fillStylesUsed.has('#fde047'),
          'Minimap terrain cache paints distinct colors for all 5 Wave 28 structures (#ea580c, #eab308, #10b981, #e2e8f0, #fde047) with 0 NaN'
        );
      } finally {
        if (prevDoc === undefined) {
          delete (globalThis as { document?: unknown }).document;
        } else {
          (globalThis as { document?: unknown }).document = prevDoc;
        }
      }

      // Daytime lowPerf render parity & culling
      s.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
      const lowA = createRecordingCanvasContext();
      const lowB = createRecordingCanvasContext();
      renderGame(lowA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(lowB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);

      check(
        lowA.nonFiniteCalls.length === 0 && lowB.nonFiniteCalls.length === 0,
        'Integrated Wave 28 lowPerf scene emits 0 NaN calls'
      );
      check(
        lowA.opTrace.length === lowB.opTrace.length &&
          lowA.opTrace.join('|') === lowB.opTrace.join('|'),
        `Integrated Wave 28 lowPerf scene achieves byte-for-byte deterministic parity (${lowA.opTrace.length} ops)`
      );
      check(
        lowA.getDrawCalls() < fullA.getDrawCalls(),
        `Integrated Wave 28 lowPerf cleanly culls shimmer/embers, dust puffs, curls, radial grow-aura & link lines (${lowA.getDrawCalls()} < ${fullA.getDrawCalls()})`
      );

      // Active dusk lighting pass (hour = 19: darkness > 0 AND isSunLampActiveHour === true)
      s.hour = 19;
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const duskA = createRecordingCanvasContext();
      const duskB = createRecordingCanvasContext();
      renderGame(duskA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(duskB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      check(
        duskA.nonFiniteCalls.length === 0 &&
          duskA.opTrace.join('|') === duskB.opTrace.join('|'),
        'Integrated Wave 28 dusk lighting pass achieves 0 NaN & byte-for-byte deterministic parity'
      );
      check(
        duskA.gradientStops.some((st) => st.includes('234, 88, 12')) &&
          duskA.gradientStops.some((st) => st.includes('251, 191, 36')) &&
          duskA.gradientStops.some((st) => st.includes('254, 243, 199')),
        'Dusk lighting pass renders warm electric_smelter (234, 88, 12), drug_lab oil lamp (251, 191, 36), and active daytime sun_lamp golden-white halo (254, 243, 199)'
      );

      // Deep night lighting pass (hour = 23: sun_lamp dimmed/standby, electric_smelter & drug_lab stay glowing)
      s.hour = 23;
      const nightA = createRecordingCanvasContext();
      const nightB = createRecordingCanvasContext();
      renderGame(nightA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(nightB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      check(
        nightA.nonFiniteCalls.length === 0 &&
          nightA.opTrace.join('|') === nightB.opTrace.join('|'),
        'Integrated Wave 28 deep night pass achieves 0 NaN & byte-for-byte deterministic parity'
      );
      check(
        nightA.gradientStops.some((st) => st.includes('234, 88, 12')) &&
          nightA.gradientStops.some((st) => st.includes('251, 191, 36')) &&
          !nightA.gradientStops.some((st) => st.includes('254, 243, 199')),
        'Deep night (23:00) keeps electric_smelter & drug_lab warm halos active while extinguishing standby sun_lamp golden-white halo'
      );

      // Unpowered deep night extinguishes electric_smelter halo while preserving non-electric drug_lab oil lamp
      s.batteryCharge = 0;
      const nightOff = createRecordingCanvasContext();
      renderGame(nightOff.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      check(
        nightOff.nonFiniteCalls.length === 0 &&
          !nightOff.gradientStops.some((st) => st.includes('234, 88, 12')) &&
          !nightOff.gradientStops.some((st) => st.includes('254, 243, 199')) &&
          nightOff.gradientStops.some((st) => st.includes('251, 191, 36')),
        'Unpowered deep night extinguishes electric_smelter halo while preserving non-electric drug_lab tabletop oil lamp halo'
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
        s.tiles[14][16].structure,
        s.tiles[13][14].structure,
        s.tiles[15][14].structure,
      ],
    });
    check(snapBefore === snapAfter, 'renderGame performs zero state mutations across Wave 28 machines visuals');
    check(randomCalls === 0, `0 Math.random() calls across all Wave 28 renderGame runs (got ${randomCalls})`);
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 28 Track 4 2.5D RimWorld Production Machines III Visuals (electric_smelter, deep_drill, drug_lab, art_bench, sun_lamp), daytime/nighttime sun_lamp parity, Wave 26 brokenDown badge inheritance, Tool Cabinet golden links, night light halos, lowPerf culling, 0 Math.random(), 0 NaN, zero mutation, and byte-for-byte deterministic render parity',
  };
}
