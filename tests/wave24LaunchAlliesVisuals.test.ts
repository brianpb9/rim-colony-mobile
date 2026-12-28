import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  computeActiveCraftVisuals,
  drawActiveCraftVisuals,
  drawAlliedRangerMantle,
  drawAlliedRangerShieldBadge,
  drawShipModuleStructure,
  getShipLaunchVisualStage,
  isAlliedRangerPawn,
  renderGame,
} from '../src/game/renderer';
import type { GameState, Pawn } from '../src/game/types';

function makeWave24VisualState(seed = 240424): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnbreak Ascent',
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
  state.gameTime = 512.25;
  state.day = 18;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  state.resources = {
    wood: 120,
    steel: 140,
    stone: 80,
    raw_food: 40,
    meal: 30,
    medicine: 12,
    silver: 250,
  };
  state.wardrobe = { version: 1, fiber: 20, cloth: 20, serial: 0, shelf: [], tools: [] };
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
      id: `w24_col_${i + 1}`,
      name: ['Astra', 'Kael', 'Mirei', 'Bram'][i] ?? `Crew ${i + 1}`,
      faction: 'colony',
      x: 6.5 + i * 2.0,
      y: 22.5,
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
  markGridDirty(state);
  return state;
}

function putStruct(
  state: GameState,
  x: number,
  y: number,
  type: NonNullable<GameState['tiles'][number][number]['structure']>['type']
) {
  const maxHp = STRUCTURES[type]?.maxHp ?? 250;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
}

function createRecordingCanvasContext() {
  const nonFiniteCalls: string[] = [];
  const opTrace: string[] = [];
  const fillStylesUsed = new Set<string>();
  const strokeStylesUsed = new Set<string>();
  let drawCalls = 0;
  let quadraticCurves = 0;
  let arcCalls = 0;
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
    getRadialGradients: () => radialGradients,
  };
}

export function runWave24LaunchAlliesVisualsTests() {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave24LaunchAlliesVisuals FAIL: ${msg}`);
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
  // 2. Multi-Stage Starship Launch Spectacle (0%, 20%, 50%, 90% + lowPerf)
  // =========================================================================
  {
    // Stage classification & clamping invariants
    check(getShipLaunchVisualStage({ active: false, progress: 0 }).stage === 0, 'Inactive ship launch is stage 0');
    check(getShipLaunchVisualStage({ active: true, progress: 0 }).stage === 1, 'Active 0% is stage 1');
    check(getShipLaunchVisualStage({ active: true, progress: 20 }).stage === 1, 'Active 20% is stage 1 (Ignition Warmup)');
    check(getShipLaunchVisualStage({ active: true, progress: 33 }).stage === 1, 'Active 33% is stage 1');
    check(getShipLaunchVisualStage({ active: true, progress: 34 }).stage === 2, 'Active 34% is stage 2');
    check(getShipLaunchVisualStage({ active: true, progress: 50 }).stage === 2, 'Active 50% is stage 2 (Reactor Overdrive)');
    check(getShipLaunchVisualStage({ active: true, progress: 66 }).stage === 2, 'Active 66% is stage 2');
    check(getShipLaunchVisualStage({ active: true, progress: 67 }).stage === 3, 'Active 67% is stage 3');
    check(getShipLaunchVisualStage({ active: true, progress: 90 }).stage === 3, 'Active 90% is stage 3 (Orbital Ascent Ready)');
    const nanStage = getShipLaunchVisualStage({ active: true, progress: Number.NaN });
    const overStage = getShipLaunchVisualStage({ active: true, progress: 145 });
    const underStage = getShipLaunchVisualStage({ active: true, progress: -25 });
    check(
      nanStage.stage === 1 && nanStage.progress === 0 && overStage.progress === 100 && underStage.progress === 0,
      'getShipLaunchVisualStage clamps NaN, negative, and >100 progress cleanly'
    );

    const s = makeWave24VisualState(2401);
    // Assemble connected starship layout
    putStruct(s, 14, 12, 'ship_beam');
    putStruct(s, 14, 11, 'ship_reactor');
    putStruct(s, 14, 13, 'ship_engine');
    putStruct(s, 13, 12, 'ship_ai_core');
    putStruct(s, 15, 12, 'ship_casket');
    markGridDirty(s);

    // Move colonists far away initially so casket staged check is tested cleanly
    for (let i = 0; i < s.pawns.length; i++) {
      s.pawns[i].x = 4 + i;
      s.pawns[i].y = 26;
    }

    const renderAllModulesAt = (
      active: boolean,
      progress: number,
      t: number,
      lowPerf = false
    ) => {
      s.shipLaunch = { active, progress, nextWaveAt: 0, wavesSpawned: 0 };
      const beam = createRecordingCanvasContext();
      const reactor = createRecordingCanvasContext();
      const engine = createRecordingCanvasContext();
      const ai = createRecordingCanvasContext();
      const casket = createRecordingCanvasContext();
      drawShipModuleStructure(beam.ctx, s, s.tiles[12][14], 'ship_beam', 560, 480, t, lowPerf, false);
      drawShipModuleStructure(reactor.ctx, s, s.tiles[11][14], 'ship_reactor', 560, 440, t, lowPerf, false);
      drawShipModuleStructure(engine.ctx, s, s.tiles[13][14], 'ship_engine', 560, 520, t, lowPerf, false);
      drawShipModuleStructure(ai.ctx, s, s.tiles[12][13], 'ship_ai_core', 520, 480, t, lowPerf, false);
      drawShipModuleStructure(casket.ctx, s, s.tiles[12][15], 'ship_casket', 600, 480, t, lowPerf, false);
      return { beam, reactor, engine, ai, casket };
    };

    const st0 = renderAllModulesAt(false, 0, 10.2, false);
    const st1 = renderAllModulesAt(true, 20, 10.2, false);
    const st2 = renderAllModulesAt(true, 50, 10.2, false);
    const st2Later = renderAllModulesAt(true, 50, 10.65, false);
    const st3Unstaged = renderAllModulesAt(true, 90, 10.2, false);

    // Stage a colonist right beside ship_casket at (15, 12) for Stage 3 boarding check
    s.pawns[0].x = 15.6;
    s.pawns[0].y = 12.8;
    s.pawns[0].job = { type: 'move', label: 'Boarding Casket', targetX: 15, targetY: 12 };
    const st3 = renderAllModulesAt(true, 90, 10.2, false);
    const st3Low = renderAllModulesAt(true, 90, 10.2, true);

    // 0 NaN across all checkpoints
    for (const [label, bundle] of [
      ['0% calm', st0],
      ['20% stage1', st1],
      ['50% stage2', st2],
      ['90% stage3', st3],
      ['90% lowPerf', st3Low],
    ] as const) {
      for (const [mod, rec] of Object.entries(bundle)) {
        check(rec.nonFiniteCalls.length === 0, `${label} ${mod} produces 0 NaN calls`);
      }
    }

    // Stage 1 (20% Ignition Warmup): warm amber reactor core glow + compact thruster ignition cones
    check(
      Array.from(st1.reactor.fillStylesUsed).some((c) => c.startsWith('rgba(245, 158, 11,')) &&
        Array.from(st1.reactor.fillStylesUsed).some((c) => c.startsWith('rgba(251, 191, 36,')),
      'Stage 1 (20%) ship_reactor renders warm amber core glow'
    );
    check(
      st0.engine.getQuadraticCurves() === 0 &&
        st1.engine.getQuadraticCurves() === 8 &&
        st1.engine.fillStylesUsed.has('#38bdf8'),
      `Stage 1 (20%) ship_engine renders compact twin thruster ignition cones (${st1.engine.getQuadraticCurves()} curves)`
    );

    // Stage 2 (50% Reactor Overdrive): cyan-gold power-conduit surge pulses on connected ship_beam + double-layer thruster exhaust + radar sweep intensification on ship_ai_core
    check(
      st2.beam.fillStylesUsed.has('#fde047') &&
        !st1.beam.fillStylesUsed.has('#fde047') &&
        st2.beam.getDrawCalls() > st1.beam.getDrawCalls() &&
        st2.beam.opTrace.join('|') !== st2Later.beam.opTrace.join('|'),
      `Stage 2 (50%) connected ship_beam fires animated cyan-gold conduit surge pulses (${st2.beam.getDrawCalls()} > ${st1.beam.getDrawCalls()})`
    );
    check(
      st2.engine.getQuadraticCurves() > st1.engine.getQuadraticCurves() &&
        Array.from(st2.engine.fillStylesUsed).some((c) => c.startsWith('rgba(250, 204, 21,')),
      `Stage 2 (50%) ship_engine upgrades to double-layer thruster plasma exhaust (${st2.engine.getQuadraticCurves()} > ${st1.engine.getQuadraticCurves()})`
    );
    check(
      st2.ai.fillStylesUsed.has('rgba(250, 204, 21, 0.24)') &&
        st2.ai.strokeStylesUsed.has('#fde047') &&
        st2.ai.getDrawCalls() > st1.ai.getDrawCalls(),
      `Stage 2 (50%) ship_ai_core intensifies radar sweep with golden counter-sweep & lock ring (${st2.ai.getDrawCalls()} > ${st1.ai.getDrawCalls()})`
    );

    // Stage 3 (90% Orbital Ascent Ready): radiant golden-cyan harmonic halo around ship_reactor + full-length multi-core thruster plumes + emerald-gold ship_casket visor when staged
    check(
      st3.reactor.getRadialGradients() >= 1 &&
        st2.reactor.getRadialGradients() === 0 &&
        st3.reactor.strokeStylesUsed.has('#fde047') &&
        st3.reactor.strokeStylesUsed.has('#67e8f9') &&
        st3.reactor.getDrawCalls() > st2.reactor.getDrawCalls(),
      `Stage 3 (90%) ship_reactor adds radiant golden-cyan harmonic radial halo (${st3.reactor.getRadialGradients()} grad, ${st3.reactor.getDrawCalls()} > ${st2.reactor.getDrawCalls()})`
    );
    check(
      st3.engine.getRadialGradients() >= 2 &&
        st3.engine.fillStylesUsed.has('#ffffff') &&
        st3.engine.getDrawCalls() > st2.engine.getDrawCalls(),
      `Stage 3 (90%) ship_engine renders full-length multi-core thruster plumes & heat halos (${st3.engine.getDrawCalls()} > ${st2.engine.getDrawCalls()})`
    );
    check(
      st3.casket.fillStylesUsed.has('rgba(52, 211, 153, 0.84)') &&
        st3.casket.strokeStylesUsed.has('#fde047') &&
        st3.casket.strokeStylesUsed.has('#fbbf24') &&
        !st3Unstaged.casket.fillStylesUsed.has('rgba(52, 211, 153, 0.84)'),
      'Stage 3 (90%) ship_casket illuminates emerald-gold stasis visor when colonists are staged/boarding nearby'
    );

    // Distinct visual signatures across 0%, 20%, 50%, 90%
    const stageSignatures = new Set([
      st0.reactor.opTrace.join('|') + st0.engine.opTrace.join('|'),
      st1.reactor.opTrace.join('|') + st1.engine.opTrace.join('|'),
      st2.reactor.opTrace.join('|') + st2.engine.opTrace.join('|'),
      st3.reactor.opTrace.join('|') + st3.engine.opTrace.join('|'),
    ]);
    check(stageSignatures.size === 4, `All 4 launch states (0%, 20%, 50%, 90%) have distinct visuals (${stageSignatures.size}/4)`);

    // lowPerf graceful culling on all 5 modules at Stage 3
    check(
      st3Low.beam.getDrawCalls() < st3.beam.getDrawCalls() &&
        !st3Low.beam.fillStylesUsed.has('#fde047') &&
        st3Low.reactor.getRadialGradients() === 0 &&
        st3Low.reactor.getDrawCalls() < st3.reactor.getDrawCalls() &&
        st3Low.engine.getQuadraticCurves() === 0 &&
        st3Low.engine.getRadialGradients() === 0 &&
        st3Low.ai.getDrawCalls() < st3.ai.getDrawCalls() &&
        !st3Low.ai.fillStylesUsed.has('rgba(253, 224, 71, 0.34)') &&
        st3Low.casket.getDrawCalls() < st3.casket.getDrawCalls(),
      'Stage 3 lowPerf gracefully culls conduit pulses, harmonic halo, thruster plumes, radar sweeps, and casket aura'
    );
  }

  // =========================================================================
  // 3. Allied Frontier Ranger Visual Distinction (Mantle/Clasp & Shield Badge)
  // =========================================================================
  {
    const s = makeWave24VisualState(2402);
    const baseVisitor = structuredClone(s.pawns[0]);

    const rangerById: Pawn = {
      ...structuredClone(baseVisitor),
      id: 'ally-ranger-1',
      name: 'Warden Sol',
      faction: 'visitor',
      x: 13.5,
      y: 14.5,
      hp: 75,
      maxHp: 100,
      weapon: 'rifle',
      job: { type: 'attack', label: 'Patrol Perimeter' },
    };
    const rangerByLabel: Pawn = {
      ...structuredClone(baseVisitor),
      id: 'visitor-escort-7',
      name: 'Scout Vane',
      faction: 'visitor',
      x: 16.5,
      y: 14.5,
      hp: 100,
      maxHp: 100,
      weapon: 'smg',
      job: { type: 'attack', label: 'Allied Ranger' },
    };
    const ordinaryTraveler: Pawn = {
      ...structuredClone(baseVisitor),
      id: 'inn_traveler_1',
      name: 'Pipa',
      faction: 'visitor',
      x: 19.5,
      y: 14.5,
      hp: 100,
      maxHp: 100,
      job: { type: 'idle', label: 'Visiting Inn' },
    };

    check(
      isAlliedRangerPawn(rangerById) &&
        isAlliedRangerPawn(rangerByLabel) &&
        !isAlliedRangerPawn(ordinaryTraveler) &&
        !isAlliedRangerPawn(s.pawns[0]),
      'isAlliedRangerPawn identifies ally-ranger-* and job.label==="Allied Ranger" visitors only'
    );

    // Direct helper geometry + NaN safety checks
    const mantleRec = createRecordingCanvasContext();
    drawAlliedRangerMantle(mantleRec.ctx, 0.5);
    drawAlliedRangerMantle(mantleRec.ctx, Number.NaN);
    check(
      mantleRec.nonFiniteCalls.length === 0 &&
        mantleRec.fillStylesUsed.has('#047857') &&
        mantleRec.fillStylesUsed.has('#10b981') &&
        mantleRec.fillStylesUsed.has('#fbbf24') &&
        mantleRec.fillStylesUsed.has('#fef9c3'),
      'drawAlliedRangerMantle renders emerald-gold shoulder mantle & clasp with 0 NaN'
    );

    const badgeRec = createRecordingCanvasContext();
    drawAlliedRangerShieldBadge(badgeRec.ctx, 100, 100);
    drawAlliedRangerShieldBadge(badgeRec.ctx, Number.NaN, 100);
    check(
      badgeRec.nonFiniteCalls.length === 0 &&
        badgeRec.fillStylesUsed.has('#f59e0b') &&
        badgeRec.fillStylesUsed.has('#059669') &&
        badgeRec.strokeStylesUsed.has('#fef08a'),
      'drawAlliedRangerShieldBadge renders golden chevron/shield badge with 0 NaN'
    );

    // Full renderGame verification: traveler-only scene vs Allied Rangers scene
    const cam = { x: 16.5 * TILE_SIZE, y: 14.5 * TILE_SIZE, zoom: 1.2 };
    s.pawns = [ordinaryTraveler];
    const travelerOnly = createRecordingCanvasContext();
    renderGame(travelerOnly.ctx, 720, 480, s, cam, [], { category: 'select' }, null);

    s.pawns = [rangerById, rangerByLabel, ordinaryTraveler];
    const withRangers = createRecordingCanvasContext();
    renderGame(withRangers.ctx, 720, 480, s, cam, [], { category: 'select' }, null);

    check(withRangers.nonFiniteCalls.length === 0, 'Full renderGame with Allied Rangers emits 0 NaN calls');
    check(
      withRangers.fillStylesUsed.has('#047857') &&
        !travelerOnly.fillStylesUsed.has('#047857') &&
        withRangers.fillStylesUsed.has('rgba(6, 95, 70, 0.95)') &&
        !travelerOnly.fillStylesUsed.has('rgba(6, 95, 70, 0.95)') &&
        withRangers.strokeStylesUsed.has('#fef08a') &&
        withRangers.fillStylesUsed.has('#059669'),
      'renderGame visibly distinguishes Allied Frontier Rangers via emerald-gold mantle, emerald nameplate pill & golden chevron/shield badge'
    );
  }

  // =========================================================================
  // 4. Gear Mending & Forge Refurbish Micro-Feedback (sewing_table, loom, forge)
  // =========================================================================
  {
    const s = makeWave24VisualState(2403);
    putStruct(s, 12, 12, 'forge');
    putStruct(s, 15, 12, 'sewing_table');
    putStruct(s, 18, 12, 'loom');
    markGridDirty(s);

    // Idle colonists -> 0 specs & 0 draw calls
    check(computeActiveCraftVisuals(s).length === 0, 'Unstaffed forge/sewing_table/loom produce 0 craft specs');

    // Assign active workers to forge (refurbish), sewing_table (mend), and loom (weave)
    s.pawns[0].x = 12.5;
    s.pawns[0].y = 12.9;
    s.pawns[0].job = { type: 'craft_weapon', label: 'Refurbishing Rifle', targetX: 12, targetY: 12 };

    s.pawns[1].x = 15.5;
    s.pawns[1].y = 12.9;
    s.pawns[1].job = { type: 'tailor', label: 'Mending Parka', targetX: 15, targetY: 12 };

    s.pawns[2].x = 18.5;
    s.pawns[2].y = 12.9;
    s.pawns[2].job = { type: 'tailor', label: 'Weaving Cloth', targetX: 18, targetY: 12 };

    const specs = computeActiveCraftVisuals(s);
    const structSet = new Set(specs.map((sp) => sp.structureType));
    check(
      specs.length === 3 && structSet.has('forge') && structSet.has('sewing_table') && structSet.has('loom'),
      `Active forge, sewing_table, and loom are all detected (${Array.from(structSet).join(', ')})`
    );

    // Render forge alone to verify silver anvil sparks
    const forgeRecT1 = createRecordingCanvasContext();
    const forgeRecT2 = createRecordingCanvasContext();
    drawActiveCraftVisuals(forgeRecT1.ctx, s, 11, 13, 11, 13, 24.1, 0.2, false, false);
    drawActiveCraftVisuals(forgeRecT2.ctx, s, 11, 13, 11, 13, 24.55, 0.2, false, false);
    check(
      forgeRecT1.nonFiniteCalls.length === 0 &&
        (forgeRecT1.fillStylesUsed.has('#f8fafc') || forgeRecT1.fillStylesUsed.has('#cbd5e1')) &&
        Array.from(forgeRecT1.strokeStylesUsed).some((c) => c.startsWith('rgba(226, 232, 240,')) &&
        forgeRecT1.opTrace.join('|') !== forgeRecT2.opTrace.join('|'),
      'Active forge renders deterministic animated silver anvil sparks & hammer glint'
    );

    // Render sewing_table & loom to verify golden needle-thread shimmer motes
    const tailorRecT1 = createRecordingCanvasContext();
    const tailorRecT2 = createRecordingCanvasContext();
    drawActiveCraftVisuals(tailorRecT1.ctx, s, 14, 19, 11, 13, 24.1, 0.2, false, false);
    drawActiveCraftVisuals(tailorRecT2.ctx, s, 14, 19, 11, 13, 24.55, 0.2, false, false);
    check(
      tailorRecT1.nonFiniteCalls.length === 0 &&
        tailorRecT1.getQuadraticCurves() >= 2 &&
        Array.from(tailorRecT1.strokeStylesUsed).some((c) => c.startsWith('rgba(253, 224, 71,')) &&
        tailorRecT1.strokeStylesUsed.has('#e2e8f0') &&
        tailorRecT1.fillStylesUsed.has('#fde047') &&
        tailorRecT1.fillStylesUsed.has('#fef9c3') &&
        tailorRecT1.opTrace.join('|') !== tailorRecT2.opTrace.join('|'),
      'Active sewing_table & loom render deterministic golden needle-thread shimmer curve & motes'
    );

    // lowPerf culls all mending/forge motes cleanly
    const lowRec = createRecordingCanvasContext();
    drawActiveCraftVisuals(lowRec.ctx, s, 0, s.width, 0, s.height, 24.1, 0.2, true, false);
    check(
      lowRec.getDrawCalls() === 0 && computeActiveCraftVisuals(s, { lowPerf: true }).length === 0,
      'lowPerf cleanly culls all active forge/sewing_table/loom micro-feedback'
    );

    // NaN time + reducedMotion resilience
    const nanRec = createRecordingCanvasContext();
    drawActiveCraftVisuals(nanRec.ctx, s, 0, s.width, 0, s.height, Number.NaN, Number.NaN, false, true);
    check(
      nanRec.nonFiniteCalls.length === 0 && nanRec.getDrawCalls() > 0,
      'Active mending/forge motes handle NaN animTime & reducedMotion with 0 NaN calls'
    );
  }

  // =========================================================================
  // 5. Full Integrated Scene: Zero Math.random(), 0 NaN, lowPerf & Byte Parity
  // =========================================================================
  {
    const s = makeWave24VisualState(2404);
    // Stage 3 Starship complex
    putStruct(s, 14, 11, 'ship_reactor');
    putStruct(s, 14, 12, 'ship_beam');
    putStruct(s, 13, 12, 'ship_beam');
    putStruct(s, 14, 13, 'ship_engine');
    putStruct(s, 13, 13, 'ship_engine');
    putStruct(s, 14, 10, 'ship_ai_core');
    putStruct(s, 15, 12, 'ship_casket');
    // Active mending/forge stations
    putStruct(s, 10, 12, 'forge');
    putStruct(s, 10, 14, 'sewing_table');
    putStruct(s, 11, 14, 'loom');
    s.shipLaunch = { active: true, progress: 90, nextWaveAt: 0, wavesSpawned: 3 };

    // Position colonists at craft stations and staged by casket
    s.pawns[0].x = 15.6;
    s.pawns[0].y = 12.6;
    s.pawns[0].job = { type: 'move', label: 'Boarding Casket', targetX: 15, targetY: 12 };

    s.pawns[1].x = 10.4;
    s.pawns[1].y = 12.8;
    s.pawns[1].job = { type: 'craft_weapon', label: 'Refurbishing Gear', targetX: 10, targetY: 12 };

    s.pawns[2].x = 10.4;
    s.pawns[2].y = 14.8;
    s.pawns[2].job = { type: 'tailor', label: 'Mending Coat', targetX: 10, targetY: 14 };

    s.pawns[3].x = 11.4;
    s.pawns[3].y = 14.8;
    s.pawns[3].job = { type: 'tailor', label: 'Weaving Cloth', targetX: 11, targetY: 14 };

    // Add Allied Frontier Ranger + ordinary visitor + raider
    s.pawns.push(
      {
        ...structuredClone(s.pawns[0]),
        id: 'ally-ranger-42',
        name: 'Ranger Kor',
        faction: 'visitor',
        x: 17.5,
        y: 13.5,
        hp: 90,
        maxHp: 100,
        weapon: 'rifle',
        job: { type: 'attack', label: 'Allied Ranger' },
      },
      {
        ...structuredClone(s.pawns[0]),
        id: 'inn_guest_9',
        name: 'Lina',
        faction: 'visitor',
        x: 18.5,
        y: 15.5,
        hp: 100,
        maxHp: 100,
        weapon: 'fists',
        job: { type: 'idle', label: 'Visiting' },
      }
    );
    markGridDirty(s);

    const cam = { x: 14 * TILE_SIZE, y: 13 * TILE_SIZE, zoom: 1.15 };
    const beforeSnap = JSON.stringify({
      shipLaunch: s.shipLaunch,
      pawns: s.pawns.map((p) => ({ id: p.id, x: p.x, y: p.y, hp: p.hp })),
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
      renderGame(fullA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(fullB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);

      check(
        fullA.nonFiniteCalls.length === 0 && fullB.nonFiniteCalls.length === 0,
        'Integrated Wave 24 full-mode scene produces 0 NaN calls'
      );
      check(
        fullA.opTrace.length === fullB.opTrace.length &&
          fullA.opTrace.join('|') === fullB.opTrace.join('|'),
        `Integrated Wave 24 full-mode scene achieves byte-for-byte deterministic parity (${fullA.opTrace.length} ops)`
      );

      s.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
      const lowA = createRecordingCanvasContext();
      const lowB = createRecordingCanvasContext();
      renderGame(lowA.ctx, 900, 600, s, cam, [], { category: 'select' }, null);
      renderGame(lowB.ctx, 900, 600, s, cam, [], { category: 'select' }, null);

      check(
        lowA.nonFiniteCalls.length === 0 && lowB.nonFiniteCalls.length === 0,
        'Integrated Wave 24 lowPerf scene produces 0 NaN calls'
      );
      check(
        lowA.opTrace.length === lowB.opTrace.length &&
          lowA.opTrace.join('|') === lowB.opTrace.join('|'),
        `Integrated Wave 24 lowPerf scene achieves byte-for-byte deterministic parity (${lowA.opTrace.length} ops)`
      );
      check(
        lowA.getDrawCalls() < fullA.getDrawCalls(),
        `Integrated Wave 24 lowPerf culls extra pulses/plumes/halos/motes cleanly (${lowA.getDrawCalls()} < ${fullA.getDrawCalls()})`
      );
    } finally {
      Math.random = origRandom;
    }

    const afterSnap = JSON.stringify({
      shipLaunch: s.shipLaunch,
      pawns: s.pawns.map((p) => ({ id: p.id, x: p.x, y: p.y, hp: p.hp })),
    });
    check(beforeSnap === afterSnap, 'renderGame performs zero state mutations across Wave 24 visuals');
    check(randomCalls === 0, `0 Math.random() calls across all Wave 24 renderGame runs (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 24 Track 4 2.5D Multi-Stage Starship Launch Spectacle (Stage 1 Ignition Warmup, Stage 2 Reactor Overdrive conduit pulses/double-layer exhaust/intensified radar, Stage 3 Orbital Ascent Ready golden-cyan harmonic reactor halo/multi-core plumes/emerald-gold staged casket visors), Allied Frontier Ranger emerald-gold shoulder mantle & golden chevron/shield nameplate badge, active forge silver anvil sparks & sewing_table/loom golden needle-thread shimmer motes, lowPerf culling, 0 Math.random(), 0 NaN, and byte-for-byte deterministic render parity',
  };
}
