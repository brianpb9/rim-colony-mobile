import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE43_CHILD_GROWTH_STAGES,
  WAVE43_INNOVATION_DOMAINS,
  drawChildSchoolingSprite25d,
  drawInnovationHologram25d,
  drawLiveDynastyInnovFx,
  drawWeddingCeremonyFx25d,
  renderGame,
  resolveLiveDynastyInnovVisual,
} from '../src/game/renderer';
import type { GameState } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  radialGradients: number;
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(): RecordedCanvas {
  const ops: string[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
  let radialGradients = 0;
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
    if (kind === 'createRadialGradient') radialGradients++;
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
    get radialGradients() {
      return radialGradients;
    },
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

function makeCleanGrassMapState(day = 15, seed = 430301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Starlight Hearth',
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
  state.gameTime = 910.5;
  state.day = day;
  state.hour = 13;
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
    state.pawns[0].x = 12;
    state.pawns[0].y = 12;
  }
  if (state.pawns[1]) {
    state.pawns[1].x = 14;
    state.pawns[1].y = 12;
  }
  return state;
}

function makeFullDynastyInnovPayload() {
  return {
    unlocked: true,
    marriages: [
      {
        id: 'wed-1',
        spouseA: 'Elena',
        spouseB: 'Marcus',
        day: 15,
        ceremonyActive: true,
        anchorX: 10,
        anchorY: 11,
      },
    ],
    children: [
      {
        id: 'kid-1',
        name: 'Talia',
        stage: 'child',
        schooling: 62,
        trait: 'Curious',
        anchorX: 13,
        anchorY: 11,
      },
      {
        id: 'kid-2',
        name: 'Rowan',
        stage: 'apprentice',
        schooling: 88,
        trait: 'Crafty',
        anchorX: 15,
        anchorY: 11,
      },
    ],
    innovations: [
      {
        id: 'inn-1',
        title: 'Geothermal Greenhouse Dome',
        domain: 'agronomy',
        status: 'researching',
        progress: 68,
        anchorX: 12,
        anchorY: 14,
      },
    ],
  };
}

export function runWave43WeddingKids25dTests(): { passed: number; failed: number } {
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

  // 1. Inactive / empty / locked states emit strictly 0 draw calls and 0 state mutation
  {
    const inactiveState = makeCleanGrassMapState(10, 430302);
    const before = JSON.stringify(inactiveState);
    const resolved = resolveLiveDynastyInnovVisual(inactiveState);
    const rec = createRecordingCanvas();
    drawLiveDynastyInnovFx(rec.ctx, inactiveState, 0, 32, 0, 32, 2.5, false, false);
    check(resolved === null, 'Missing dynastyInnov resolves to null');
    check(rec.ops.length === 0, 'Missing dynastyInnov emits strictly 0 draw calls');
    check(JSON.stringify(inactiveState) === before, 'Inactive resolver performs 0 state mutation');

    const emptyState = makeCleanGrassMapState(15, 430303);
    (emptyState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      dynastyInnov: { marriages: [], children: [], innovations: [] },
    };
    const emptyRec = createRecordingCanvas();
    drawLiveDynastyInnovFx(emptyRec.ctx, emptyState, 0, 32, 0, 32, 3.0, false, false);
    check(
      resolveLiveDynastyInnovVisual(emptyState) === null && emptyRec.ops.length === 0,
      'Empty dynastyInnov payload emits strictly 0 draw calls'
    );

    const lockedState = makeCleanGrassMapState(16, 430304);
    (lockedState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      dynastyInnov: { ...makeFullDynastyInnovPayload(), unlocked: false },
    };
    const lockedRec = createRecordingCanvas();
    drawLiveDynastyInnovFx(lockedRec.ctx, lockedState, 0, 32, 0, 32, 3.0, false, false);
    check(
      resolveLiveDynastyInnovVisual(lockedState) === null && lockedRec.ops.length === 0,
      'Explicit unlocked:false dynastyInnov emits strictly 0 draw calls'
    );
  }

  // 2. Direct 2.5D sprite/FX determinism, palette, 0 NaN, balanced save/restore
  {
    // 2a. Wedding Arch & Drifting Blossom Petals
    const wA = createRecordingCanvas();
    const wB = createRecordingCanvas();
    drawWeddingCeremonyFx25d(wA.ctx, 220, 220, { time: 4.25, lowPerf: false, reducedMotion: false });
    drawWeddingCeremonyFx25d(wB.ctx, 220, 220, { time: 4.25, lowPerf: false, reducedMotion: false });
    check(wA.ops.length > 40, `drawWeddingCeremonyFx25d emits rich arch & petal ops (${wA.ops.length})`);
    check(wA.ops.join('|') === wB.ops.join('|'), 'drawWeddingCeremonyFx25d is 100% deterministic');
    check(wA.nanCount === 0, 'drawWeddingCeremonyFx25d emits 0 NaNs');
    check(
      wA.saveCount === wA.restoreCount && wA.saveCount > 0,
      `drawWeddingCeremonyFx25d balances save/restore (${wA.saveCount}/${wA.restoreCount})`
    );
    check(
      (wA.fillStyles.has('#f59e0b') || wA.strokeStyles.has('#f59e0b')) &&
        wA.fillStyles.has('#f472b6') &&
        hasNoSuite203GuardedHex(wA),
      'Wedding Arch uses warm gold #f59e0b & soft rose #f472b6 with 0 Suite 203 guarded hexes'
    );

    // 2b. Child / Apprentice Schooling Sprite across all 4 growth stages
    for (const stage of WAVE43_CHILD_GROWTH_STAGES) {
      const cA = createRecordingCanvas();
      const cB = createRecordingCanvas();
      drawChildSchoolingSprite25d(cA.ctx, 260, 240, {
        stage,
        schooling: 74,
        time: 5.1,
        lowPerf: false,
        reducedMotion: false,
      });
      drawChildSchoolingSprite25d(cB.ctx, 260, 240, {
        stage,
        schooling: 74,
        time: 5.1,
        lowPerf: false,
        reducedMotion: false,
      });
      check(
        cA.ops.length > 30 && cA.ops.join('|') === cB.ops.join('|'),
        `drawChildSchoolingSprite25d (${stage}) renders deterministically (${cA.ops.length} ops)`
      );
      check(
        cA.nanCount === 0 && cA.saveCount === cA.restoreCount && hasNoSuite203GuardedHex(cA),
        `drawChildSchoolingSprite25d (${stage}) has 0 NaN, balanced save/restore, 0 Suite 203 hexes`
      );
    }

    // 2c. Innovation Blueprint Hologram Projector across all 6 domains
    for (const domain of WAVE43_INNOVATION_DOMAINS) {
      const hA = createRecordingCanvas();
      const hB = createRecordingCanvas();
      drawInnovationHologram25d(hA.ctx, 300, 260, {
        domain,
        progress: 65,
        time: 6.4,
        lowPerf: false,
        reducedMotion: false,
      });
      drawInnovationHologram25d(hB.ctx, 300, 260, {
        domain,
        progress: 65,
        time: 6.4,
        lowPerf: false,
        reducedMotion: false,
      });
      check(
        hA.ops.length > 25 && hA.ops.join('|') === hB.ops.join('|'),
        `drawInnovationHologram25d (${domain}) renders deterministically (${hA.ops.length} ops)`
      );
      check(
        hA.nanCount === 0 && hA.saveCount === hA.restoreCount && hasNoSuite203GuardedHex(hA),
        `drawInnovationHologram25d (${domain}) has 0 NaN, balanced save/restore, 0 Suite 203 hexes`
      );
    }

    // 2d. Non-finite pixel coords safely emit 0 draw calls
    const nanRec = createRecordingCanvas();
    drawWeddingCeremonyFx25d(nanRec.ctx, Number.NaN, 120);
    drawChildSchoolingSprite25d(nanRec.ctx, 120, Number.POSITIVE_INFINITY);
    drawInnovationHologram25d(nanRec.ctx, Number.NEGATIVE_INFINITY, 120);
    check(
      nanRec.ops.length === 0 && nanRec.nanCount === 0,
      'Non-finite pixel coordinates safely emit 0 draw calls and 0 NaNs'
    );
  }

  // 3. lowPerf culling & reducedMotion invariance for all 3 visuals
  {
    const pairs: Array<{
      name: string;
      draw: (ctx: CanvasRenderingContext2D, lowPerf: boolean, reducedMotion: boolean, time: number) => void;
    }> = [
      {
        name: 'WeddingCeremony',
        draw: (ctx, lowPerf, reducedMotion, time) =>
          drawWeddingCeremonyFx25d(ctx, 220, 220, { lowPerf, reducedMotion, time }),
      },
      {
        name: 'ChildSchooling',
        draw: (ctx, lowPerf, reducedMotion, time) =>
          drawChildSchoolingSprite25d(ctx, 220, 220, {
            stage: 'apprentice',
            schooling: 75,
            lowPerf,
            reducedMotion,
            time,
          }),
      },
      {
        name: 'InnovationHologram',
        draw: (ctx, lowPerf, reducedMotion, time) =>
          drawInnovationHologram25d(ctx, 220, 220, {
            domain: 'cybernetics',
            progress: 82,
            lowPerf,
            reducedMotion,
            time,
          }),
      },
    ];

    for (const entry of pairs) {
      const fullRec = createRecordingCanvas();
      const lowRec = createRecordingCanvas();
      entry.draw(fullRec.ctx, false, false, 3.5);
      entry.draw(lowRec.ctx, true, false, 3.5);
      check(
        lowRec.ops.length > 0 &&
          lowRec.ops.length < fullRec.ops.length &&
          lowRec.radialGradients === 0 &&
          fullRec.radialGradients > 0,
        `${entry.name} lowPerf culls radial glows & particles (${lowRec.ops.length} < ${fullRec.ops.length} ops)`
      );
      check(
        lowRec.nanCount === 0 && lowRec.saveCount === lowRec.restoreCount,
        `${entry.name} lowPerf maintains 0 NaN and balanced save/restore`
      );

      const rmA = createRecordingCanvas();
      const rmB = createRecordingCanvas();
      entry.draw(rmA.ctx, false, true, 0.5);
      entry.draw(rmB.ctx, false, true, 88.9);
      check(
        rmA.ops.join('|') === rmB.ops.join('|'),
        `${entry.name} reducedMotion freezes animation across time`
      );
    }
  }

  // 4. Compact wire payload, passive Research Bench anchor resolution, and viewport culling
  {
    const benchState = makeCleanGrassMapState(16, 430310);
    benchState.tiles[14][18].structure = 'research_bench';
    benchState.tiles[10][9].structure = 'hearth_cafe';
    (benchState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      dynastyInnov: JSON.stringify({
        v: 1,
        u: 1,
        m: [{ id: 'w1', a: 'Kai', b: 'Nora', d: 16, ca: 1 }],
        c: [{ id: 'c1', n: 'Lia', st: 'app', sc: 55, tr: 'Diligent' }],
        in: [{ id: 'i1', n: 'Acoustic Peace-Bell', dom: 'culture', st: 'active', p: 42 }],
      }),
    };
    const beforeBench = JSON.stringify(benchState);
    const resolved = resolveLiveDynastyInnovVisual(benchState);
    check(
      resolved !== null &&
        resolved.weddings.length === 1 &&
        resolved.children.length === 1 &&
        resolved.children[0].stage === 'apprentice' &&
        resolved.innovations.length === 1 &&
        resolved.innovations[0].anchorX === 18 &&
        resolved.innovations[0].anchorY === 14 &&
        resolved.weddings[0].anchorX === 9 &&
        resolved.weddings[0].anchorY === 10,
      'Compact serialized JSON payload resolves passive hearth_cafe & research_bench anchors'
    );
    check(
      JSON.stringify(benchState) === beforeBench,
      'Compact passive anchor resolution performs strictly 0 state mutation'
    );

    const culledRec = createRecordingCanvas();
    drawLiveDynastyInnovFx(culledRec.ctx, benchState, 26, 32, 26, 32, 2.0, false, false);
    check(
      culledRec.ops.length === 0,
      'drawLiveDynastyInnovFx viewport-culls off-screen sprites & holograms cleanly'
    );
  }

  // 5. Full renderGame integration: passive read-only, 0 NaN, balanced save/restore, 0 Suite 203 hexes
  {
    const baseState = makeCleanGrassMapState(15, 430320);
    const liveState = makeCleanGrassMapState(15, 430320);
    (liveState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      dynastyInnov: makeFullDynastyInnovPayload(),
    };

    const beforeLive = JSON.stringify(liveState);
    const baseRec = createRecordingCanvas();
    const liveRec = createRecordingCanvas();
    const camera = { x: 12.5 * TILE_SIZE, y: 12.5 * TILE_SIZE, zoom: 1 };
    renderGame(baseRec.ctx, 960, 640, baseState, camera, [], { mode: 'select' }, null, false, false, false);
    renderGame(liveRec.ctx, 960, 640, liveState, camera, [], { mode: 'select' }, null, false, false, false);
    const afterLive = JSON.stringify(liveState);

    check(
      liveRec.ops.length > baseRec.ops.length + 100,
      `Populated renderGame draws Wedding Arch, Children Schooling & Innovation Hologram (+${liveRec.ops.length - baseRec.ops.length} ops)`
    );
    check(liveRec.nanCount === 0, 'Populated renderGame emits 0 NaNs');
    check(
      liveRec.saveCount === liveRec.restoreCount,
      `Populated renderGame balances save/restore (${liveRec.saveCount}/${liveRec.restoreCount})`
    );
    check(beforeLive === afterLive, 'renderGame with dynastyInnov performs strictly 0 state mutation');
    check(
      hasNoSuite203GuardedHex(liveRec),
      'Populated renderGame emits 0 Suite 203 guarded hex colors'
    );
  }

  // 6. Static source hygiene audit on src/game/renderer.ts
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const marker =
      '// Wave 43 Track 3 — 2.5D Wedding Pavilion Garlands, Children/Schooling & Innovation Hologram FX';
    const startIdx = src.indexOf(marker);
    check(startIdx > 0, 'Wave 43 Track 3 section marker exists in src/game/renderer.ts');
    const wave43Chunk = startIdx > 0 ? src.slice(startIdx) : '';
    check(!wave43Chunk.includes('Math.random'), 'Wave 43 renderer code contains 0 Math.random() calls');
    check(
      !wave43Chunk.toLowerCase().includes('#e11d48') &&
        !wave43Chunk.toLowerCase().includes('#dc2626') &&
        !wave43Chunk.toLowerCase().includes('#4338ca'),
      'Wave 43 renderer code contains 0 Suite 203 guarded hex colors'
    );
    check(
      !src.includes('liveRuntimeBridge'),
      'src/game/renderer.ts contains 0 occurrences of liveRuntimeBridge'
    );
  }

  return { passed, failed };
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  const { passed, failed } = runWave43WeddingKids25dTests();
  console.log(`Wave 43 2.5D Wedding/Kids/Innovation FX Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}
