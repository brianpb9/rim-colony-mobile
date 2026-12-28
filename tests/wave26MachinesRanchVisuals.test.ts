import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  addAnimalToColony,
  buyLivestock,
  registerAnimalPen,
} from '../src/game/ai/animalHusbandry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  computeLivestockVisualPlacements,
  computeToolCabinetLinkTargets,
  drawBrokenDownMachineIndicator,
  drawLivestockSprite,
  drawLivingLivestockHerd,
  drawProductionLinkLines,
  drawWave26ProductionStructure,
  isStructureBrokenDown,
  isVisibleLivestockSpecies,
  isWave26ProductionStructure,
  renderGame,
  type VisibleLivestockSpecies,
  type Wave26ProductionStructureKind,
} from '../src/game/renderer';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeWave26VisualState(seed = 260426): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Ironworks Ranch',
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
  state.gameTime = 640.5;
  state.day = 12;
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
      id: `w26_col_${i + 1}`,
      name: ['Dara', 'Kieran', 'Nadia'][i] ?? `Crew ${i + 1}`,
      faction: 'colony',
      x: 11.5 + i * 2.0,
      y: 16.5,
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
  const maxHp = opts?.maxHp ?? STRUCTURES[type]?.maxHp ?? 220;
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
  let drawCalls = 0;
  let quadraticCurves = 0;
  let arcCalls = 0;
  let ellipseCalls = 0;
  let dashedCalls = 0;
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
      if (Array.isArray(segs) && segs.length > 0) dashedCalls++;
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
    getDrawCalls: () => drawCalls,
    getQuadraticCurves: () => quadraticCurves,
    getArcCalls: () => arcCalls,
    getEllipseCalls: () => ellipseCalls,
    getDashedCalls: () => dashedCalls,
  };
}

export function runWave26MachinesRanchVisualsTests() {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave26MachinesRanchVisuals FAIL: ${msg}`);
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
  // 2. All 4 New 2.5D Production & Link Structures (Full, Unpowered, lowPerf)
  // =========================================================================
  {
    const kinds: Wave26ProductionStructureKind[] = [
      'stonecutter',
      'machining_table',
      'tool_cabinet',
      'multi_analyzer',
    ];
    for (const k of kinds) {
      check(isWave26ProductionStructure(k), `isWave26ProductionStructure recognizes ${k}`);
    }
    check(!isWave26ProductionStructure('forge'), 'isWave26ProductionStructure ignores legacy forge');

    const s = makeWave26VisualState(2601);
    putStruct(s, 12, 12, 'stonecutter');
    putStruct(s, 14, 12, 'machining_table');
    putStruct(s, 13, 13, 'tool_cabinet');
    putStruct(s, 16, 12, 'multi_analyzer');
    putStruct(s, 17, 12, 'research_bench');
    markGridDirty(s);

    // 2a. stonecutter: timber workbench, slate slab, iron chisel rack, scattered stone chips
    const scFull = createRecordingCanvasContext();
    const scLow = createRecordingCanvasContext();
    drawWave26ProductionStructure(
      scFull.ctx,
      s,
      s.tiles[12][12],
      'stonecutter',
      12 * TILE_SIZE,
      12 * TILE_SIZE,
      42.5,
      true,
      false,
      false
    );
    drawWave26ProductionStructure(
      scLow.ctx,
      s,
      s.tiles[12][12],
      'stonecutter',
      12 * TILE_SIZE,
      12 * TILE_SIZE,
      42.5,
      true,
      true,
      false
    );
    check(scFull.nonFiniteCalls.length === 0 && scLow.nonFiniteCalls.length === 0, 'stonecutter has 0 NaN calls');
    check(
      scFull.fillStylesUsed.has('#8b572e') && scFull.fillStylesUsed.has('#64748b') && scFull.fillStylesUsed.has('#cbd5e1'),
      'stonecutter draws timber workbench (#8b572e), slate slab (#64748b), and iron chisels (#cbd5e1)'
    );
    check(
      scLow.getDrawCalls() < scFull.getDrawCalls(),
      `stonecutter lowPerf culls extra stone chip flecks (${scLow.getDrawCalls()} < ${scFull.getDrawCalls()})`
    );

    // 2b. machining_table: steel-blue bench, vice clamp, articulated lathe arm, green power LED
    const mtPow = createRecordingCanvasContext();
    const mtUnpow = createRecordingCanvasContext();
    const mtLow = createRecordingCanvasContext();
    drawWave26ProductionStructure(
      mtPow.ctx,
      s,
      s.tiles[12][14],
      'machining_table',
      14 * TILE_SIZE,
      12 * TILE_SIZE,
      42.5,
      true,
      false,
      false
    );
    drawWave26ProductionStructure(
      mtUnpow.ctx,
      s,
      s.tiles[12][14],
      'machining_table',
      14 * TILE_SIZE,
      12 * TILE_SIZE,
      42.5,
      false,
      false,
      false
    );
    drawWave26ProductionStructure(
      mtLow.ctx,
      s,
      s.tiles[12][14],
      'machining_table',
      14 * TILE_SIZE,
      12 * TILE_SIZE,
      42.5,
      true,
      true,
      false
    );
    check(
      mtPow.nonFiniteCalls.length === 0 && mtUnpow.nonFiniteCalls.length === 0,
      'machining_table produces 0 NaN calls'
    );
    check(
      mtPow.fillStylesUsed.has('#1e3a5f') &&
        mtPow.fillStylesUsed.has('#f59e0b') &&
        mtPow.fillStylesUsed.has('#22c55e'),
      'Powered machining_table draws steel-blue bench (#1e3a5f), brass vice crank (#f59e0b), and green power LED (#22c55e)'
    );
    check(
      !mtUnpow.fillStylesUsed.has('#22c55e'),
      'Unpowered machining_table turns off green power LED'
    );
    check(
      mtLow.getDrawCalls() < mtPow.getDrawCalls(),
      `machining_table lowPerf culls LED halo bloom (${mtLow.getDrawCalls()} < ${mtPow.getDrawCalls()})`
    );

    // 2c. tool_cabinet: crimson-and-steel chest, brass pulls, dotted golden link lines (culled in lowPerf)
    const tcRec = createRecordingCanvasContext();
    drawWave26ProductionStructure(
      tcRec.ctx,
      s,
      s.tiles[13][13],
      'tool_cabinet',
      13 * TILE_SIZE,
      13 * TILE_SIZE,
      42.5,
      true,
      false,
      false
    );
    check(tcRec.nonFiniteCalls.length === 0, 'tool_cabinet sprite produces 0 NaN calls');
    check(
      tcRec.fillStylesUsed.has('#991b1b') &&
        tcRec.fillStylesUsed.has('#dc2626') &&
        tcRec.fillStylesUsed.has('#eab308'),
      'tool_cabinet renders crimson steel chest (#991b1b/#dc2626) with brass drawer pulls (#eab308)'
    );

    const links = computeToolCabinetLinkTargets(s, 13, 13);
    check(
      links.some((l) => l.type === 'stonecutter') && links.some((l) => l.type === 'machining_table'),
      `tool_cabinet links to adjacent stonecutter & machining_table (found ${links.length} targets)`
    );

    const linkFull = createRecordingCanvasContext();
    const linkLow = createRecordingCanvasContext();
    drawProductionLinkLines(
      linkFull.ctx,
      s,
      { category: 'build', structure: 'tool_cabinet' } as Parameters<typeof drawProductionLinkLines>[2],
      0,
      s.width - 1,
      0,
      s.height - 1,
      42.5,
      true,
      false,
      false
    );
    drawProductionLinkLines(
      linkLow.ctx,
      s,
      { category: 'build', structure: 'tool_cabinet' } as Parameters<typeof drawProductionLinkLines>[2],
      0,
      s.width - 1,
      0,
      s.height - 1,
      42.5,
      true,
      true,
      false
    );
    check(linkFull.nonFiniteCalls.length === 0, 'drawProductionLinkLines emits 0 NaN calls');
    check(
      linkFull.getDashedCalls() >= 2 &&
        Array.from(linkFull.strokeStylesUsed).some((c) => c.includes('251, 191, 36')),
      'tool_cabinet draws dotted golden link lines to adjacent workshops'
    );
    check(
      linkLow.getDrawCalls() === 0,
      `tool_cabinet & multi_analyzer link lines are cleanly culled in lowPerf (got ${linkLow.getDrawCalls()} calls)`
    );

    // 2d. multi_analyzer: hi-tech pedestal, pulsing cyan optic lens, floating cyan-gold rings (culled in lowPerf)
    const maFull = createRecordingCanvasContext();
    const maLow = createRecordingCanvasContext();
    const maUnpow = createRecordingCanvasContext();
    drawWave26ProductionStructure(
      maFull.ctx,
      s,
      s.tiles[12][16],
      'multi_analyzer',
      16 * TILE_SIZE,
      12 * TILE_SIZE,
      42.5,
      true,
      false,
      false
    );
    drawWave26ProductionStructure(
      maLow.ctx,
      s,
      s.tiles[12][16],
      'multi_analyzer',
      16 * TILE_SIZE,
      12 * TILE_SIZE,
      42.5,
      true,
      true,
      false
    );
    drawWave26ProductionStructure(
      maUnpow.ctx,
      s,
      s.tiles[12][16],
      'multi_analyzer',
      16 * TILE_SIZE,
      12 * TILE_SIZE,
      42.5,
      false,
      false,
      false
    );
    check(
      maFull.nonFiniteCalls.length === 0 && maLow.nonFiniteCalls.length === 0,
      'multi_analyzer produces 0 NaN calls'
    );
    check(
      maFull.fillStylesUsed.has('#22d3ee') &&
        maFull.fillStylesUsed.has('#cffafe') &&
        maFull.getEllipseCalls() === 2 &&
        maFull.fillStylesUsed.has('#67e8f9') &&
        maFull.fillStylesUsed.has('#fde047'),
      'Powered multi_analyzer draws pulsing cyan optic lens and 2 floating cyan-gold holographic data rings'
    );
    check(
      maLow.getEllipseCalls() === 0 && maLow.getDrawCalls() < maFull.getDrawCalls(),
      `multi_analyzer culls floating holographic rings cleanly in lowPerf (ellipses=${maLow.getEllipseCalls()}, calls ${maLow.getDrawCalls()} < ${maFull.getDrawCalls()})`
    );
    check(
      !maUnpow.fillStylesUsed.has('#22d3ee') && maUnpow.getEllipseCalls() === 0,
      'Unpowered multi_analyzer disables optic lens glow and holographic rings'
    );
  }

  // =========================================================================
  // 3. Electric Breakdown Indicator (Amber-Blue Fizzle Sparks + Wrench/Bolt Badge)
  // =========================================================================
  {
    const s = makeWave26VisualState(2602);
    putStruct(s, 14, 12, 'machining_table', { brokenDown: false });
    putStruct(s, 16, 12, 'multi_analyzer', { brokenDown: true });
    putStruct(s, 14, 14, 'solar_panel');
    putStruct(s, 15, 14, 'battery');
    s.batteryCharge = 500;
    markGridDirty(s);

    check(!isStructureBrokenDown(s.tiles[12][14].structure), 'Healthy structure has isStructureBrokenDown === false');
    check(isStructureBrokenDown(s.tiles[12][16].structure), 'Broken structure has isStructureBrokenDown === true');

    const bdFull = createRecordingCanvasContext();
    const bdLow = createRecordingCanvasContext();
    drawBrokenDownMachineIndicator(
      bdFull.ctx,
      s.tiles[12][16],
      16 * TILE_SIZE,
      12 * TILE_SIZE,
      88.25,
      false,
      false
    );
    drawBrokenDownMachineIndicator(
      bdLow.ctx,
      s.tiles[12][16],
      16 * TILE_SIZE,
      12 * TILE_SIZE,
      88.25,
      true,
      false
    );
    check(
      bdFull.nonFiniteCalls.length === 0 && bdLow.nonFiniteCalls.length === 0,
      'drawBrokenDownMachineIndicator emits 0 NaN calls'
    );
    check(
      bdFull.strokeStylesUsed.has('#38bdf8') &&
        bdFull.strokeStylesUsed.has('#f59e0b') &&
        bdFull.fillStylesUsed.has('#dc2626') &&
        bdFull.strokeStylesUsed.has('#fbbf24') &&
        bdFull.fillStylesUsed.has('#fef08a'),
      'Breakdown indicator renders amber-blue fizzle sparks (#38bdf8/#f59e0b) and red-amber bolt/wrench badge (#dc2626/#fbbf24/#fef08a)'
    );
    check(
      bdLow.getDrawCalls() < bdFull.getDrawCalls(),
      `Breakdown indicator simplifies spark arcs in lowPerf (${bdLow.getDrawCalls()} < ${bdFull.getDrawCalls()})`
    );

    // Full renderGame comparison: brokenDown machining_table vs healthy machining_table
    const cam = { x: 14.5 * TILE_SIZE, y: 12.5 * TILE_SIZE, zoom: 1.2 };
    const healthyScene = createRecordingCanvasContext();
    renderGame(healthyScene.ctx, 640, 440, s, cam, [], { category: 'select' }, null);

    (s.tiles[12][14].structure as { brokenDown?: boolean }).brokenDown = true;
    const brokenScene = createRecordingCanvasContext();
    renderGame(brokenScene.ctx, 640, 440, s, cam, [], { category: 'select' }, null);

    check(
      brokenScene.nonFiniteCalls.length === 0 &&
        brokenScene.getDrawCalls() > healthyScene.getDrawCalls(),
      `renderGame draws visible electric breakdown overlay when brokenDown toggles true (${brokenScene.getDrawCalls()} > ${healthyScene.getDrawCalls()})`
    );
  }

  // =========================================================================
  // 4. 2.5D Living Livestock Herd (chicken, goat, sheep, muffalo + cap <= 14)
  // =========================================================================
  {
    const speciesList: VisibleLivestockSpecies[] = ['chicken', 'goat', 'sheep', 'muffalo'];
    for (const sp of speciesList) {
      check(isVisibleLivestockSpecies(sp), `isVisibleLivestockSpecies accepts ${sp}`);
    }
    check(!isVisibleLivestockSpecies('pet_dog'), 'isVisibleLivestockSpecies rejects pet_dog');

    // 4a. Direct sprite verification for all 4 species + lowPerf culling
    const speciesPaletteChecks: Record<VisibleLivestockSpecies, (rec: ReturnType<typeof createRecordingCanvasContext>) => boolean> = {
      chicken: (r) =>
        r.fillStylesUsed.has('#f5e6c8') &&
        r.fillStylesUsed.has('#c26b2a') &&
        r.fillStylesUsed.has('#dc2626') &&
        r.fillStylesUsed.has('#f59e0b'),
      goat: (r) =>
        r.fillStylesUsed.has('#d6a76c') &&
        r.strokeStylesUsed.has('#475569') &&
        r.getQuadraticCurves() >= 2,
      sheep: (r) =>
        r.fillStylesUsed.has('#f8f4e8') &&
        r.fillStylesUsed.has('#fffdf7') &&
        r.fillStylesUsed.has('#27272a'),
      muffalo: (r) =>
        r.fillStylesUsed.has('#60a5fa') &&
        r.fillStylesUsed.has('#3b82f6') &&
        r.fillStylesUsed.has('#f1f5f9') &&
        r.strokeStylesUsed.has('#0f172a') &&
        r.getQuadraticCurves() >= 2,
    };

    for (const sp of speciesList) {
      const fullRec = createRecordingCanvasContext();
      const lowRec = createRecordingCanvasContext();
      drawLivestockSprite(fullRec.ctx, sp, 320, 240, 1, 0.75, 0.6, false);
      drawLivestockSprite(lowRec.ctx, sp, 320, 240, -1, 0.75, 0.6, true);
      check(
        fullRec.nonFiniteCalls.length === 0 && lowRec.nonFiniteCalls.length === 0,
        `${sp} 2.5D sprite emits 0 NaN calls`
      );
      check(
        speciesPaletteChecks[sp](fullRec),
        `${sp} 2.5D sprite renders signature species anatomy & palette`
      );
      check(
        lowRec.getDrawCalls() < fullRec.getDrawCalls(),
        `${sp} lowPerf culls secondary shadow/flourish cleanly (${lowRec.getDrawCalls()} < ${fullRec.getDrawCalls()})`
      );
    }

    // 4b. Planner filtering (excludes pets & dead), hard cap <= 14, pen + courtyard fallback, deterministic motion
    const s = makeWave26VisualState(2603);
    registerAnimalPen(s, {
      id: 'pen-north',
      label: 'North Pasture',
      x: 10,
      y: 10,
      width: 5,
      height: 4,
      roofed: false,
      fenced: true,
      capacity: 14,
    });

    // Purchase 1 of each species via Track 2's real buyLivestock
    for (const sp of speciesList) {
      const res = buyLivestock(s, sp);
      check(res.ok, `buyLivestock(${sp}) succeeded for 2.5D visual integration (${res.reason ?? 'ok'})`);
    }

    // Add a pet_dog (must be excluded) and a dead goat (must be excluded)
    addAnimalToColony(s, { id: 'pet-rex-1', name: 'Rex', species: 'pet_dog', x: 12, y: 12 });
    const deadGoat = addAnimalToColony(s, {
      id: 'dead-goat-1',
      name: 'Fallen',
      species: 'goat',
      x: 12,
      y: 12,
      penId: 'pen-north',
    });
    deadGoat.dead = true;

    // Add 14 more living livestock (18 total living -> must cap cleanly at 14!)
    for (let i = 0; i < 14; i++) {
      addAnimalToColony(s, {
        id: `extra-herd-${i}`,
        name: `Herd ${i}`,
        species: speciesList[i % speciesList.length],
        penId: i % 2 === 0 ? 'pen-north' : undefined,
        x: i % 3 === 0 ? Number.NaN : 14,
        y: i % 3 === 0 ? Number.NaN : 14,
      });
    }

    const beforeHerdSnap = JSON.stringify(s.animalHusbandry);
    const placedT1 = computeLivestockVisualPlacements(s, 100.0, { lowPerf: false });
    const placedT2 = computeLivestockVisualPlacements(s, 104.5, { lowPerf: false });
    const placedLow = computeLivestockVisualPlacements(s, 100.0, { lowPerf: true });
    const afterHerdSnap = JSON.stringify(s.animalHusbandry);

    check(beforeHerdSnap === afterHerdSnap, 'computeLivestockVisualPlacements performs zero mutation on animalHusbandry');
    check(placedT1.length === 14, `Living livestock herd is strictly capped at 14 (got ${placedT1.length})`);
    check(
      placedT1.every((p) => p.id !== 'pet-rex-1' && p.id !== 'dead-goat-1'),
      'Pets and dead animals are excluded from livestock herd rendering'
    );
    check(
      placedT1.every(
        (p) =>
          Number.isFinite(p.wx) &&
          Number.isFinite(p.wy) &&
          Number.isFinite(p.bob) &&
          Number.isFinite(p.grazeDip)
      ),
      'All livestock placements (including NaN-coordinate courtyard fallback) have finite coordinates'
    );
    check(
      placedT1.some((p, idx) => Math.abs(p.wx - placedT2[idx].wx) > 0.01 || Math.abs(p.bob - placedT2[idx].bob) > 0.01),
      'Livestock grazing position and bobbing animate deterministically over simTime'
    );
    check(
      placedLow.every((p) => p.bob === 0 && p.grazeDip === 0),
      'lowPerf zeroes secondary livestock bobbing & graze dip cleanly'
    );

    const herdRec = createRecordingCanvasContext();
    drawLivingLivestockHerd(herdRec.ctx, s, 0, s.width - 1, 0, s.height - 1, 100.0, false, false);
    check(
      herdRec.nonFiniteCalls.length === 0 && herdRec.getDrawCalls() > 80,
      `drawLivingLivestockHerd renders all 14 living animals cleanly with 0 NaN (${herdRec.getDrawCalls()} draw calls)`
    );
  }

  // =========================================================================
  // 5. Full Integrated renderGame: 0 Math.random(), 0 NaN, Byte-for-Byte Parity
  //    (Day + Night Lighting + lowPerf Culling + Zero State Mutation)
  // =========================================================================
  {
    const s = makeWave26VisualState(2604);
    putStruct(s, 10, 11, 'solar_panel');
    putStruct(s, 11, 11, 'solar_panel');
    putStruct(s, 10, 12, 'battery');
    putStruct(s, 11, 12, 'battery');
    s.batteryCharge = 1000;
    putStruct(s, 12, 12, 'stonecutter');
    putStruct(s, 14, 12, 'machining_table');
    putStruct(s, 13, 13, 'tool_cabinet');
    putStruct(s, 16, 12, 'multi_analyzer');
    putStruct(s, 17, 12, 'research_bench');
    putStruct(s, 15, 14, 'machining_table', { brokenDown: true });

    registerAnimalPen(s, {
      id: 'camp-pasture',
      label: 'Frontier Ranch',
      x: 11,
      y: 15,
      width: 6,
      height: 4,
      roofed: false,
      fenced: true,
      capacity: 14,
    });
    addAnimalToColony(s, { id: 'hen-1', name: 'Cluck', species: 'chicken', penId: 'camp-pasture', x: 12, y: 16 });
    addAnimalToColony(s, { id: 'goat-1', name: 'Bramble', species: 'goat', penId: 'camp-pasture', x: 13, y: 16 });
    addAnimalToColony(s, { id: 'sheep-1', name: 'Cloud', species: 'sheep', penId: 'camp-pasture', x: 14, y: 17 });
    addAnimalToColony(s, { id: 'muffalo-1', name: 'Boreas', species: 'muffalo', penId: 'camp-pasture', x: 15, y: 17 });
    markGridDirty(s);

    const cam = { x: 14 * TILE_SIZE, y: 14 * TILE_SIZE, zoom: 1.15 };
    const beforeSnap = JSON.stringify({
      animalHusbandry: s.animalHusbandry,
      structures: [
        s.tiles[12][12].structure,
        s.tiles[12][14].structure,
        s.tiles[13][13].structure,
        s.tiles[12][16].structure,
        s.tiles[14][15].structure,
      ],
    });

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };

    try {
      // Daytime full render parity
      s.hour = 13;
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const fullA = createRecordingCanvasContext();
      const fullB = createRecordingCanvasContext();
      renderGame(fullA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(fullB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);

      check(
        fullA.nonFiniteCalls.length === 0 && fullB.nonFiniteCalls.length === 0,
        'Integrated Wave 26 full-mode scene emits 0 NaN calls'
      );
      check(
        fullA.opTrace.length === fullB.opTrace.length &&
          fullA.opTrace.join('|') === fullB.opTrace.join('|'),
        `Integrated Wave 26 full-mode scene achieves byte-for-byte deterministic parity (${fullA.opTrace.length} ops)`
      );
      // Confirm all 4 species + breakdown badge + holographic rings + link lines present in full render
      check(
        fullA.fillStylesUsed.has('#22c55e') &&
          fullA.fillStylesUsed.has('#22d3ee') &&
          fullA.fillStylesUsed.has('#dc2626') &&
          fullA.fillStylesUsed.has('#60a5fa') &&
          fullA.fillStylesUsed.has('#d6a76c') &&
          fullA.fillStylesUsed.has('#f8f4e8') &&
          fullA.fillStylesUsed.has('#f5e6c8'),
        'Integrated renderGame paints all 4 production structures, breakdown badge, and all 4 livestock species'
      );

      // Daytime lowPerf render parity & culling
      s.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
      const lowA = createRecordingCanvasContext();
      const lowB = createRecordingCanvasContext();
      renderGame(lowA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(lowB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);

      check(
        lowA.nonFiniteCalls.length === 0 && lowB.nonFiniteCalls.length === 0,
        'Integrated Wave 26 lowPerf scene emits 0 NaN calls'
      );
      check(
        lowA.opTrace.length === lowB.opTrace.length &&
          lowA.opTrace.join('|') === lowB.opTrace.join('|'),
        `Integrated Wave 26 lowPerf scene achieves byte-for-byte deterministic parity (${lowA.opTrace.length} ops)`
      );
      check(
        lowA.getDrawCalls() < fullA.getDrawCalls(),
        `Integrated Wave 26 lowPerf cleanly culls link lines, holo rings, sparks & herd flourishes (${lowA.getDrawCalls()} < ${fullA.getDrawCalls()})`
      );

      // Night lighting pass parity (powered machining_table & multi_analyzer night lights)
      s.hour = 23;
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const nightA = createRecordingCanvasContext();
      const nightB = createRecordingCanvasContext();
      renderGame(nightA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(nightB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      check(
        nightA.nonFiniteCalls.length === 0 &&
          nightA.opTrace.join('|') === nightB.opTrace.join('|'),
        'Integrated Wave 26 night lighting pass achieves 0 NaN & byte-for-byte deterministic parity'
      );
    } finally {
      Math.random = origRandom;
    }

    const afterSnap = JSON.stringify({
      animalHusbandry: s.animalHusbandry,
      structures: [
        s.tiles[12][12].structure,
        s.tiles[12][14].structure,
        s.tiles[13][13].structure,
        s.tiles[12][16].structure,
        s.tiles[14][15].structure,
      ],
    });
    check(beforeSnap === afterSnap, 'renderGame performs zero state mutations across Wave 26 machines & ranch visuals');
    check(randomCalls === 0, `0 Math.random() calls across all Wave 26 renderGame runs (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 26 Track 4 2.5D RimWorld Production Machines (stonecutter, machining_table, tool_cabinet + golden link lines, multi_analyzer + holographic data rings), Electric Breakdown amber-blue fizzle sparks & red-amber wrench/bolt alert badge, Living 2.5D Livestock Herd (chicken, goat, sheep, muffalo; read-only, cap <= 14), lowPerf culling, 0 Math.random(), 0 NaN, and byte-for-byte deterministic render parity',
  };
}
