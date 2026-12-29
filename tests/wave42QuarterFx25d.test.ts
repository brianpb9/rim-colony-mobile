import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE42_CITY_QUARTER_IDS,
  drawCityQuarterBanner25d,
  drawLiveCityQuartersFx,
  renderGame,
  resolveLiveCityQuartersVisual,
  type Wave42CityQuarterId,
  type Wave42CityQuarterTierLevel,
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

function makeCleanGrassMapState(day = 16, seed = 420301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Citadel Bannerwatch',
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
  state.gameTime = 780.25;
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

function makeFullCityQuartersPayload() {
  return {
    day: 16,
    unlocked: true,
    overallScore: 76,
    cityTier: 'regional_city',
    quarters: [
      {
        id: 'residential_estate',
        name: 'Residential Estate Quarter',
        score: 44,
        tier: 'developing',
        structureCount: 8,
        roomCount: 2,
        anchor: { x: 10, y: 10 },
      },
      {
        id: 'industrial_forge',
        name: 'Industrial Forge Quarter',
        score: 68,
        tier: 'established',
        structureCount: 11,
        roomCount: 2,
        anchor: { x: 15, y: 10 },
      },
      {
        id: 'biotech_research',
        name: 'Biotech & Research Quarter',
        score: 91,
        tier: 'metropolitan',
        structureCount: 9,
        roomCount: 2,
        anchor: { x: 10, y: 15 },
      },
      {
        id: 'fortified_bastion',
        name: 'Fortified Bastion Perimeter',
        score: 88,
        tier: 'metropolitan',
        structureCount: 16,
        roomCount: 1,
        anchor: { x: 15, y: 15 },
      },
    ],
  };
}

export function runWave42QuarterFx25dTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`[FAIL] ${label}`);
    }
  };

  // 1. Inactive & Day < 14 guards: strictly 0 draw calls and 0 state mutation
  {
    const day13 = makeCleanGrassMapState(13, 420301);
    (day13 as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      cityQuarters: makeFullCityQuartersPayload(),
    };
    const beforeDay13 = JSON.stringify(day13);
    check(
      resolveLiveCityQuartersVisual(day13) === null,
      'resolveLiveCityQuartersVisual returns null on Day 13 even if cityQuarters is present'
    );
    const rec13 = createRecordingCanvas();
    drawLiveCityQuartersFx(rec13.ctx, day13, 0, 32, 0, 32, 1.25, false, false);
    check(rec13.ops.length === 0, 'drawLiveCityQuartersFx emits 0 draw calls on Day < 14');
    check(JSON.stringify(day13) === beforeDay13, 'Day 13 read performs strictly zero state mutation');

    const day16Empty = makeCleanGrassMapState(16, 420302);
    const beforeEmpty = JSON.stringify(day16Empty);
    check(
      resolveLiveCityQuartersVisual(day16Empty) === null,
      'resolveLiveCityQuartersVisual returns null when livingExpansion.cityQuarters is absent'
    );
    const recEmpty = createRecordingCanvas();
    drawLiveCityQuartersFx(recEmpty.ctx, day16Empty, 0, 32, 0, 32, 1.25, false, false);
    check(recEmpty.ops.length === 0, 'drawLiveCityQuartersFx emits 0 draw calls when cityQuarters is absent');
    check(JSON.stringify(day16Empty) === beforeEmpty, 'Absent cityQuarters read performs zero state mutation');

    // Locked / empty / corrupt payloads
    const day16Locked = makeCleanGrassMapState(16, 420303);
    (day16Locked as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      cityQuarters: { unlocked: false, quarters: makeFullCityQuartersPayload().quarters },
    };
    check(
      resolveLiveCityQuartersVisual(day16Locked) === null,
      'resolveLiveCityQuartersVisual returns null when unlocked === false'
    );

    const day16NoAnchors = makeCleanGrassMapState(16, 420304);
    (day16NoAnchors as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      cityQuarters: {
        unlocked: true,
        quarters: [
          { id: 'residential_estate', score: 0, tier: 'nascent', structureCount: 0, anchor: null },
        ],
      },
    };
    const recNoAnchors = createRecordingCanvas();
    drawLiveCityQuartersFx(recNoAnchors.ctx, day16NoAnchors, 0, 32, 0, 32, 1.0, false, false);
    check(
      resolveLiveCityQuartersVisual(day16NoAnchors) === null && recNoAnchors.ops.length === 0,
      'Inactive/null-anchor quarters resolve to null and emit 0 draw calls'
    );

    const day16Corrupt = makeCleanGrassMapState(16, 420305);
    (day16Corrupt as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      cityQuarters: '{not-valid-json',
    };
    check(
      resolveLiveCityQuartersVisual(day16Corrupt) === null,
      'Corrupt JSON string in livingExpansion.cityQuarters safely returns null'
    );
  }

  // 2. All 4 quarters x Tiers 1..3 render distinctly, deterministically, with 0 NaN & balanced save/restore
  {
    const expectedPrimaryHex: Record<Wave42CityQuarterId, string> = {
      residential_estate: '#d97706',
      industrial_forge: '#c2410c',
      biotech_research: '#0e7490',
      fortified_bastion: '#334155',
    };

    check(WAVE42_CITY_QUARTER_IDS.length === 4, 'WAVE42_CITY_QUARTER_IDS exposes all 4 named quarters');

    for (const qId of WAVE42_CITY_QUARTER_IDS) {
      const tierOpCounts: number[] = [];
      for (const tier of [1, 2, 3] as Wave42CityQuarterTierLevel[]) {
        const recA = createRecordingCanvas();
        const recB = createRecordingCanvas();
        drawCityQuarterBanner25d(recA.ctx, 320, 240, {
          quarterId: qId,
          tier,
          time: 2.75,
          lowPerf: false,
          reducedMotion: false,
          phaseOffset: 0.6,
        });
        drawCityQuarterBanner25d(recB.ctx, 320, 240, {
          quarterId: qId,
          tier,
          time: 2.75,
          lowPerf: false,
          reducedMotion: false,
          phaseOffset: 0.6,
        });

        check(recA.ops.length > 20, `${qId} Tier ${tier} renders rich 2.5D banner ops (${recA.ops.length})`);
        check(recA.nanCount === 0, `${qId} Tier ${tier} emits 0 NaN draw coordinates`);
        check(
          recA.saveCount > 0 && recA.saveCount === recA.restoreCount,
          `${qId} Tier ${tier} balances save/restore (${recA.saveCount}/${recA.restoreCount})`
        );
        check(
          recA.ops.join('|') === recB.ops.join('|'),
          `${qId} Tier ${tier} is 100% deterministic across repeated calls`
        );
        check(
          recA.fillStyles.has(expectedPrimaryHex[qId]),
          `${qId} Tier ${tier} uses its distinct heraldic cloth hex (${expectedPrimaryHex[qId]})`
        );
        check(hasNoSuite203GuardedHex(recA), `${qId} Tier ${tier} emits 0 Suite 203 guarded hexes`);
        tierOpCounts.push(recA.ops.length);
      }

      check(
        tierOpCounts[2] > tierOpCounts[0],
        `${qId} scales visual richness from Tier 1 (${tierOpCounts[0]} ops) to Tier 3 (${tierOpCounts[2]} ops)`
      );
    }

    // Verify Fortified Bastion watch-fire brazier uses flame colors (#f97316 + #fef08a)
    const bastionRec = createRecordingCanvas();
    drawCityQuarterBanner25d(bastionRec.ctx, 400, 300, {
      quarterId: 'fortified_bastion',
      tier: 3,
      time: 1.5,
      lowPerf: false,
      reducedMotion: false,
    });
    check(
      bastionRec.fillStyles.has('#f97316') && bastionRec.fillStyles.has('#fef08a'),
      'Fortified Bastion Perimeter renders watch-fire brazier flames (#f97316 + #fef08a)'
    );

    // Non-finite coords guard
    const nanRec = createRecordingCanvas();
    drawCityQuarterBanner25d(nanRec.ctx, Number.NaN, 120, {
      quarterId: 'residential_estate',
      tier: 2,
    });
    drawCityQuarterBanner25d(nanRec.ctx, 120, Number.POSITIVE_INFINITY, {
      quarterId: 'biotech_research',
      tier: 3,
    });
    check(
      nanRec.ops.length === 0 && nanRec.nanCount === 0,
      'Non-finite pixel coordinates safely emit 0 draw calls and 0 NaNs'
    );
  }

  // 3. lowPerf culling & reducedMotion invariance
  {
    for (const qId of WAVE42_CITY_QUARTER_IDS) {
      const fullRec = createRecordingCanvas();
      const lowRec = createRecordingCanvas();
      drawCityQuarterBanner25d(fullRec.ctx, 256, 256, {
        quarterId: qId,
        tier: 3,
        time: 4.2,
        lowPerf: false,
        reducedMotion: false,
      });
      drawCityQuarterBanner25d(lowRec.ctx, 256, 256, {
        quarterId: qId,
        tier: 3,
        time: 4.2,
        lowPerf: true,
        reducedMotion: false,
      });
      check(
        lowRec.ops.length > 0 &&
          lowRec.ops.length < fullRec.ops.length &&
          lowRec.radialGradients === 0 &&
          fullRec.radialGradients > 0,
        `${qId} lowPerf culls radial glows & extra particles (${lowRec.ops.length} < ${fullRec.ops.length} ops)`
      );
      check(
        lowRec.nanCount === 0 && lowRec.saveCount === lowRec.restoreCount,
        `${qId} lowPerf maintains 0 NaN and balanced save/restore`
      );
    }

    const rmA = createRecordingCanvas();
    const rmB = createRecordingCanvas();
    drawCityQuarterBanner25d(rmA.ctx, 256, 256, {
      quarterId: 'industrial_forge',
      tier: 3,
      time: 0.5,
      lowPerf: false,
      reducedMotion: true,
    });
    drawCityQuarterBanner25d(rmB.ctx, 256, 256, {
      quarterId: 'industrial_forge',
      tier: 3,
      time: 99.7,
      lowPerf: false,
      reducedMotion: true,
    });
    check(
      rmA.ops.join('|') === rmB.ops.join('|'),
      'reducedMotion freezes banner sway, flame flicker, and glow pulse across time'
    );
  }

  // 4. Compact JSON string, tuple, and map payload resolution + viewport culling
  {
    const compactState = makeCleanGrassMapState(18, 420310);
    (compactState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      cityQuarters: JSON.stringify({
        v: 1,
        u: 1,
        os: 81,
        ct: 'regional_city',
        q: [
          ['residential_estate', 40, 1, 8, 8, 6],
          ['industrial_forge', 65, 2, 12, 8, 9],
          ['biotech_research', 90, 3, 8, 12, 8],
          ['fortified_bastion', 88, 3, 12, 12, 14],
        ],
      }),
    };
    const resolved = resolveLiveCityQuartersVisual(compactState);
    check(
      resolved !== null &&
        resolved.quarters.length === 4 &&
        resolved.quarters[0].tier === 1 &&
        resolved.quarters[1].tier === 2 &&
        resolved.quarters[2].tier === 3 &&
        resolved.quarters[3].tier === 3,
      'Compact serialized JSON tuple payload decodes all 4 quarters and tiers (1..3)'
    );

    const mapState = makeCleanGrassMapState(19, 420311);
    (mapState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      cityQuarters: {
        quarters: {
          residential_estate: { score: 52, tier: 'developing', ax: 10, ay: 10 },
          fortified_bastion: { score: 92, tier: 'metropolitan', anchor: [16, 16] },
        },
      },
    };
    const mapResolved = resolveLiveCityQuartersVisual(mapState);
    check(
      mapResolved !== null &&
        mapResolved.quarters.length === 2 &&
        mapResolved.quarters[1].id === 'fortified_bastion' &&
        mapResolved.quarters[1].tier === 3,
      'Map-shaped cityQuarters payload decodes quarter anchors and tiers accurately'
    );

    // Viewport culling check: quarters at (8..12, 8..12) culled when viewport is (24..32, 24..32)
    const culledRec = createRecordingCanvas();
    drawLiveCityQuartersFx(culledRec.ctx, compactState, 24, 32, 24, 32, 2.0, false, false);
    check(
      culledRec.ops.length === 0,
      'drawLiveCityQuartersFx viewport-culls off-screen quarter banners cleanly'
    );

    // Track 2 CompactLiveCityQuartersSave compatibility ({ v: 1, d, lb, os, ct, q: [{ id, sc, t, ht, st, rm }] })
    const bridgeWireState = makeCleanGrassMapState(20, 420312);
    bridgeWireState.tiles[9][11].structure = 'bed';
    bridgeWireState.tiles[11][13].structure = 'turret';
    (bridgeWireState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      cityQuarters: {
        v: 1,
        d: 20,
        lb: 780,
        os: 72,
        ct: 2,
        tp: 3,
        tm: 2,
        q: [
          { id: 'residential_estate', sc: 64, t: 2, ht: 2, st: 7, rm: 2 },
          { id: 'fortified_bastion', sc: 88, t: 3, ht: 3, st: 12, rm: 1 },
        ],
      },
    };
    const beforeWire = JSON.stringify(bridgeWireState);
    const wireRes = resolveLiveCityQuartersVisual(bridgeWireState);
    check(
      wireRes !== null &&
        wireRes.quarters.length === 2 &&
        wireRes.quarters[0].score === 64 &&
        wireRes.quarters[0].tier === 2 &&
        wireRes.quarters[0].anchorX === 11 &&
        wireRes.quarters[0].anchorY === 9 &&
        wireRes.quarters[1].score === 88 &&
        wireRes.quarters[1].tier === 3 &&
        wireRes.quarters[1].anchorX === 13 &&
        wireRes.quarters[1].anchorY === 11,
      'CompactLiveCityQuartersSave wire shape decodes sc/st/t and passive tile-centroid anchors accurately'
    );
    check(
      JSON.stringify(bridgeWireState) === beforeWire,
      'CompactLiveCityQuartersSave passive tile-centroid resolution performs zero state mutation'
    );
  }

  // 5. Full renderGame integration: passive read-only, 0 NaN, balanced save/restore, 0 Suite 203 hexes
  {
    const baseState = makeCleanGrassMapState(16, 420320);
    const liveState = makeCleanGrassMapState(16, 420320);
    (liveState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      cityQuarters: makeFullCityQuartersPayload(),
    };

    const beforeLive = JSON.stringify(liveState);
    const baseRec = createRecordingCanvas();
    const liveRec = createRecordingCanvas();
    const camera = { x: 12.5 * TILE_SIZE, y: 12.5 * TILE_SIZE, zoom: 1 };
    renderGame(baseRec.ctx, 960, 640, baseState, camera, [], { mode: 'select' }, null, false, false, false);
    renderGame(liveRec.ctx, 960, 640, liveState, camera, [], { mode: 'select' }, null, false, false, false);
    const afterLive = JSON.stringify(liveState);

    check(
      liveRec.ops.length > baseRec.ops.length + 80,
      `Populated Day 16 renderGame draws all 4 quarter banners (+${liveRec.ops.length - baseRec.ops.length} ops)`
    );
    check(liveRec.nanCount === 0, 'Populated Day 16 renderGame emits 0 NaNs');
    check(
      liveRec.saveCount === liveRec.restoreCount,
      `Populated Day 16 renderGame balances save/restore (${liveRec.saveCount}/${liveRec.restoreCount})`
    );
    check(beforeLive === afterLive, 'renderGame with cityQuarters performs strictly zero state mutation');
    check(
      hasNoSuite203GuardedHex(liveRec),
      'Populated Day 16 renderGame never leaks Suite 203 guarded hex colors'
    );
  }

  // 6. Static source audit on Wave 42 section in src/game/renderer.ts
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const marker = '// Wave 42 Track 3 — 2.5D Multi-District Quarter Banners & Bastion Pennants FX';
    const startIdx = src.indexOf(marker);
    check(startIdx > 0, 'Wave 42 Track 3 section marker exists in src/game/renderer.ts');
    const wave42Chunk = startIdx > 0 ? src.slice(startIdx) : '';
    check(!wave42Chunk.includes('Math.random'), 'Wave 42 renderer code contains 0 Math.random() calls');
    check(
      !wave42Chunk.toLowerCase().includes('#e11d48') &&
        !wave42Chunk.toLowerCase().includes('#dc2626') &&
        !wave42Chunk.toLowerCase().includes('#4338ca'),
      'Wave 42 renderer code contains 0 Suite 203 guarded hex colors'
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
  const { passed, failed } = runWave42QuarterFx25dTests();
  console.log(`Wave 42 2.5D City Quarter Banners FX Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}
