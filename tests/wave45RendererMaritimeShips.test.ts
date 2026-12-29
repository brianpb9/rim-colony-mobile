import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/game/ai/adviser';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE45_CLIMATE_SHOCK_KINDS,
  drawLiveMaritimeShipsFx,
  drawMaritimeClimateShockFx25d,
  drawMerchantGalleon25d,
  drawVikingLongship25d,
  renderGame,
  resolveLiveMaritimeShipsVisual,
} from '../src/game/renderer';
import {
  createMaritimeTradePoliticsState,
  serializeMaritimeTradePoliticsState,
  stepMaritimeTradePoliticsDay,
} from '../src/game/systems/maritimeTradePolitics';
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

function makeCoastalMapState(day = 16, withWaterCoast = true, seed = 450301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Saltwind Harbor',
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
  for (let y = 0; y < state.tiles.length; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < row.length; x++) {
      const tile = row[x];
      tile.terrain = withWaterCoast && y >= state.tiles.length - 5 ? 'water' : 'grass';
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
  state.gameTime = 1240.25;
  state.day = day;
  state.hour = 14;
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
    state.pawns[1].x = 15;
    state.pawns[1].y = 12;
  }
  return state;
}

export function runWave45RendererMaritimeShipsTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const assert = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`  [FAIL] ${label}`);
    }
  };

  console.log('Running Wave 45 Track 3 2.5D Maritime Ships & Trade Wind FX Renderer Tests...');

  // 1. Static source guardrails on src/game/renderer.ts
  const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
  const rendererSrc = readFileSync(rendererPath, 'utf8');
  const forbiddenBridgeLiteral = 'live' + 'RuntimeBridge';
  assert(
    !rendererSrc.includes(forbiddenBridgeLiteral),
    'renderer.ts contains 0 occurrences of forbidden bridge literal (Suites 281/286/290)'
  );
  assert(
    !rendererSrc.includes('Math.random('),
    'renderer.ts contains 0 occurrences of Math.random()'
  );
  assert(
    WAVE45_CLIMATE_SHOCK_KINDS.length === 5,
    'WAVE45_CLIMATE_SHOCK_KINDS exports all 5 maritime climate shock kinds'
  );

  // 2. Inactive state -> resolver returns null & drawLiveMaritimeShipsFx emits 0 ops
  const inactiveState = makeCoastalMapState(5, true);
  assert(
    resolveLiveMaritimeShipsVisual(inactiveState) === null,
    'resolver returns null when maritimePolitics is absent'
  );
  const inactiveRec = createRecordingCanvas();
  drawLiveMaritimeShipsFx(inactiveRec.ctx, inactiveState, 0, 40, 0, 40, 12.5, false, false);
  assert(
    inactiveRec.ops.length === 0,
    'drawLiveMaritimeShipsFx emits 0 draw calls when maritime state is absent'
  );

  // Calm seas with no galleon and no viking raid -> also returns null (0 draw calls)
  const calmOnlyState = makeCoastalMapState(14, true);
  (calmOnlyState as unknown as Record<string, unknown>).livingExpansion = {
    maritimePolitics: {
      activeGalleon: null,
      activeVikingRaid: null,
      activeShock: { id: 'calm_seas', startedDay: 14, remainingDays: 3, intensity: 1 },
    },
  };
  assert(
    resolveLiveMaritimeShipsVisual(calmOnlyState) === null,
    'resolver returns null when only calm_seas is set with no ships'
  );
  const calmRec = createRecordingCanvas();
  drawLiveMaritimeShipsFx(calmRec.ctx, calmOnlyState, 0, 40, 0, 40, 15, false, false);
  assert(
    calmRec.ops.length === 0,
    'drawLiveMaritimeShipsFx emits 0 draw calls for calm_seas with no ships'
  );

  // 3. Direct Merchant Galleon 2.5D visual verification
  const galleonRecA = createRecordingCanvas();
  drawMerchantGalleon25d(galleonRecA.ctx, 240, 180, {
    time: 1.5,
    lowPerf: false,
    reducedMotion: false,
    factionId: 'hanseatic_league',
    cargoUnits: 210,
  });
  assert(galleonRecA.ops.length > 45, 'Merchant Galleon draws rich layered 2.5D primitives');
  assert(galleonRecA.nanCount === 0, 'Merchant Galleon emits 0 NaN values');
  assert(
    galleonRecA.saveCount > 0 && galleonRecA.saveCount === galleonRecA.restoreCount,
    'Merchant Galleon balances ctx.save()/ctx.restore()'
  );
  assert(
    galleonRecA.fillStyles.has('#451a03') && galleonRecA.fillStyles.has('#78350f'),
    'Merchant Galleon renders curved dark-oak hull tones'
  );
  assert(
    galleonRecA.fillStyles.has('#fef3c7') && galleonRecA.fillStyles.has('#fde68a'),
    'Merchant Galleon renders billowing warm-cream sails'
  );
  assert(
    galleonRecA.fillStyles.has('#fef08a') && galleonRecA.radialGradients >= 1,
    'Merchant Galleon renders golden stern lantern and warm radial halo'
  );
  assert(
    galleonRecA.ops.filter((op) => op.startsWith('fillRect(')).length >= 6,
    'Merchant Galleon renders stacked cargo crates on deck'
  );
  assert(
    galleonRecA.ops.filter((op) => op.startsWith('ellipse(')).length >= 3,
    'Merchant Galleon renders water shadow and subtle wake ripples'
  );
  assert(hasNoSuite203GuardedHex(galleonRecA), 'Merchant Galleon is Suite 203 hex-clean');

  // Determinism & animation sway for Merchant Galleon
  const galleonRecB = createRecordingCanvas();
  drawMerchantGalleon25d(galleonRecB.ctx, 240, 180, {
    time: 1.5,
    lowPerf: false,
    reducedMotion: false,
    factionId: 'hanseatic_league',
    cargoUnits: 210,
  });
  assert(
    galleonRecA.ops.join('|') === galleonRecB.ops.join('|'),
    'Merchant Galleon is 100% deterministic for identical inputs'
  );

  const galleonRecLater = createRecordingCanvas();
  drawMerchantGalleon25d(galleonRecLater.ctx, 240, 180, {
    time: 3.7,
    lowPerf: false,
    reducedMotion: false,
    factionId: 'hanseatic_league',
    cargoUnits: 210,
  });
  assert(
    galleonRecA.ops.join('|') !== galleonRecLater.ops.join('|'),
    'Merchant Galleon sails/wake animate smoothly with time'
  );

  // ReducedMotion freezes Merchant Galleon animation
  const galleonRm1 = createRecordingCanvas();
  const galleonRm2 = createRecordingCanvas();
  drawMerchantGalleon25d(galleonRm1.ctx, 240, 180, { time: 0.5, reducedMotion: true });
  drawMerchantGalleon25d(galleonRm2.ctx, 240, 180, { time: 8.9, reducedMotion: true });
  assert(
    galleonRm1.ops.join('|') === galleonRm2.ops.join('|'),
    'Merchant Galleon reducedMotion freezes animation across time'
  );

  // LowPerf culls Merchant Galleon radial gradient halo
  const galleonLowPerf = createRecordingCanvas();
  drawMerchantGalleon25d(galleonLowPerf.ctx, 240, 180, { time: 1.5, lowPerf: true });
  assert(
    galleonLowPerf.radialGradients === 0 && galleonLowPerf.nanCount === 0,
    'Merchant Galleon lowPerf culls radial gradient halo with 0 NaN'
  );

  // NaN guard for Merchant Galleon
  const galleonNanGuard = createRecordingCanvas();
  drawMerchantGalleon25d(galleonNanGuard.ctx, Number.NaN, 120, { time: Number.NaN, scale: Number.NaN });
  assert(
    galleonNanGuard.ops.length === 0 && galleonNanGuard.nanCount === 0,
    'Merchant Galleon safely skips non-finite coordinates with 0 NaN'
  );

  // 4. Direct Viking Longship 2.5D visual verification
  const vikingRecA = createRecordingCanvas();
  drawVikingLongship25d(vikingRecA.ctx, 420, 220, {
    time: 2.1,
    lowPerf: false,
    reducedMotion: false,
    raiderForce: 185,
  });
  assert(vikingRecA.ops.length > 65, 'Viking Longship draws rich layered 2.5D primitives');
  assert(vikingRecA.nanCount === 0, 'Viking Longship emits 0 NaN values');
  assert(
    vikingRecA.saveCount > 0 && vikingRecA.saveCount === vikingRecA.restoreCount,
    'Viking Longship balances ctx.save()/ctx.restore()'
  );
  assert(
    vikingRecA.fillStyles.has('#29150b') && vikingRecA.fillStyles.has('#57331d'),
    'Viking Longship renders sleek clinker-built hull strakes'
  );
  assert(
    vikingRecA.fillStyles.has('#9a3412') && vikingRecA.fillStyles.has('#fbbf24'),
    'Viking Longship renders carved dragon prow with amber eye'
  );
  assert(
    vikingRecA.fillStyles.has('#b91c1c') && vikingRecA.fillStyles.has('#cbd5e1'),
    'Viking Longship renders crimson raiding pennant and iron-bossed round shields'
  );
  assert(
    vikingRecA.ops.filter((op) => op.startsWith('arc(')).length >= 15,
    'Viking Longship renders row of 5 round painted shields along gunwale'
  );
  assert(
    vikingRecA.ops.filter((op) => op.startsWith('quadraticCurveTo(')).length >= 8,
    'Viking Longship renders curved hull, dragon neck, sail & choppy wake foam'
  );
  assert(
    hasNoSuite203GuardedHex(vikingRecA),
    'Viking Longship is Suite 203 clean (crimson uses #b91c1c, never #e11d48/#dc2626/#4338ca)'
  );

  // Determinism, animation & reducedMotion for Viking Longship
  const vikingRecB = createRecordingCanvas();
  drawVikingLongship25d(vikingRecB.ctx, 420, 220, {
    time: 2.1,
    lowPerf: false,
    reducedMotion: false,
    raiderForce: 185,
  });
  assert(
    vikingRecA.ops.join('|') === vikingRecB.ops.join('|'),
    'Viking Longship is 100% deterministic for identical inputs'
  );

  const vikingRecLater = createRecordingCanvas();
  drawVikingLongship25d(vikingRecLater.ctx, 420, 220, {
    time: 3.4,
    lowPerf: false,
    reducedMotion: false,
    raiderForce: 185,
  });
  assert(
    vikingRecA.ops.join('|') !== vikingRecLater.ops.join('|'),
    'Viking Longship oars, wake foam & pennant animate with time'
  );

  const vikingRm1 = createRecordingCanvas();
  const vikingRm2 = createRecordingCanvas();
  drawVikingLongship25d(vikingRm1.ctx, 420, 220, { time: 0.4, reducedMotion: true });
  drawVikingLongship25d(vikingRm2.ctx, 420, 220, { time: 9.2, reducedMotion: true });
  assert(
    vikingRm1.ops.join('|') === vikingRm2.ops.join('|'),
    'Viking Longship reducedMotion freezes oars & pennant across time'
  );

  const vikingLowPerf = createRecordingCanvas();
  drawVikingLongship25d(vikingLowPerf.ctx, 420, 220, {
    time: 2.1,
    lowPerf: true,
    raiderForce: 200,
  });
  assert(
    vikingLowPerf.radialGradients === 0 && vikingLowPerf.nanCount === 0,
    'Viking Longship lowPerf culls prow radial glow with 0 NaN'
  );

  const vikingNanGuard = createRecordingCanvas();
  drawVikingLongship25d(vikingNanGuard.ctx, 100, Number.POSITIVE_INFINITY, { time: Number.NaN });
  assert(
    vikingNanGuard.ops.length === 0 && vikingNanGuard.nanCount === 0,
    'Viking Longship safely skips non-finite coordinates with 0 NaN'
  );

  // 5. Regional Climate Shock / Trade Wind shimmer FX across all 4 active shock kinds
  const activeShockIds = [
    'trade_wind_boom',
    'sea_fog_blockade',
    'harvest_glut',
    'iron_shortage',
  ] as const;
  for (const shockId of activeShockIds) {
    const shockRec = createRecordingCanvas();
    drawMaritimeClimateShockFx25d(shockRec.ctx, 0, 30, 0, 30, {
      shockId,
      intensity: 2,
      time: 4.2,
      lowPerf: false,
      reducedMotion: false,
      waterEdgePoints: [
        { x: 6, y: 24 },
        { x: 12, y: 24 },
        { x: 18, y: 24 },
      ],
    });
    assert(
      shockRec.ops.length >= 25,
      `Climate Shock FX (${shockId}) renders deterministic coastal wind/water streaks`
    );
    assert(shockRec.nanCount === 0, `Climate Shock FX (${shockId}) emits 0 NaN values`);
    assert(
      shockRec.saveCount === shockRec.restoreCount && shockRec.saveCount > 0,
      `Climate Shock FX (${shockId}) balances save/restore`
    );
    assert(hasNoSuite203GuardedHex(shockRec), `Climate Shock FX (${shockId}) is Suite 203 clean`);
  }

  // Climate shock lowPerf reduces streak count vs normal
  const shockNormal = createRecordingCanvas();
  const shockLowPerf = createRecordingCanvas();
  drawMaritimeClimateShockFx25d(shockNormal.ctx, 0, 30, 0, 30, {
    shockId: 'trade_wind_boom',
    intensity: 3,
    time: 2.0,
    lowPerf: false,
  });
  drawMaritimeClimateShockFx25d(shockLowPerf.ctx, 0, 30, 0, 30, {
    shockId: 'trade_wind_boom',
    intensity: 3,
    time: 2.0,
    lowPerf: true,
  });
  assert(
    shockLowPerf.ops.length < shockNormal.ops.length && shockLowPerf.ops.length > 0,
    'Climate Shock FX lowPerf trims streak count cleanly while remaining visible'
  );

  // 6. Passive resolver with full state, wave45MaritimePolitics fallback, and compact JSON string
  const coastalState = makeCoastalMapState(18, true);
  const maritimeLive = createMaritimeTradePoliticsState(45099, 10);
  for (let d = 11; d <= 18; d++) {
    stepMaritimeTradePoliticsDay(maritimeLive, {
      day: d,
      colonyWealth: 6400,
      colonyDefensePower: 140,
      forceShockId: d === 18 ? 'trade_wind_boom' : undefined,
    });
  }
  // Ensure both a galleon and a viking raid are active for simultaneous coastal visual check
  maritimeLive.activeGalleon = maritimeLive.activeGalleon ?? {
    id: 'freeport_guild_galleon',
    name: 'Freeport Guild Galleon',
    captainName: 'Captain Astrid Solberg',
    factionId: 'northern_federation',
    arrivedDay: 17,
    departureDay: 21,
    silverPurse: 2200,
    stock: { timber: 140, steel: 90, books: 40, components: 24 },
  };
  maritimeLive.activeVikingRaid = maritimeLive.activeVikingRaid ?? {
    raidId: 7,
    clanName: 'Ironfjord Reavers',
    warlordName: 'Jarl Torsten',
    longshipCount: 2,
    raiderForce: 175,
    arrivedDay: 18,
    deadlineDay: 20,
    tributeSilver: 420,
    tributeCommodity: 'steel',
    tributeCommodityQty: 25,
  };
  maritimeLive.activeShock = {
    id: 'trade_wind_boom',
    startedDay: 18,
    remainingDays: 3,
    intensity: 2,
  };

  (coastalState as unknown as Record<string, unknown>).livingExpansion = {
    maritimePolitics: maritimeLive,
  };
  const beforeJson = JSON.stringify(coastalState.livingExpansion);
  const resolvedCoastal = resolveLiveMaritimeShipsVisual(coastalState);
  const afterJson = JSON.stringify(coastalState.livingExpansion);
  assert(beforeJson === afterJson, 'resolveLiveMaritimeShipsVisual performs zero state mutation');
  assert(resolvedCoastal !== null, 'resolver resolves active livingExpansion.maritimePolitics');
  assert(resolvedCoastal?.galleon !== null, 'resolver resolves docked Merchant Galleon');
  assert(resolvedCoastal?.vikingRaid !== null, 'resolver resolves active Viking Longship raid');
  assert(
    resolvedCoastal?.climateShock?.id === 'trade_wind_boom',
    'resolver resolves active regional climate shock'
  );
  assert(
    resolvedCoastal !== null &&
      resolvedCoastal.galleon !== null &&
      coastalState.tiles[resolvedCoastal.galleon.anchorY]?.[resolvedCoastal.galleon.anchorX]
        ?.terrain === 'water',
    'Merchant Galleon anchors onto an actual coastal water tile when water exists'
  );
  assert(
    resolvedCoastal !== null &&
      resolvedCoastal.vikingRaid !== null &&
      coastalState.tiles[resolvedCoastal.vikingRaid.anchorY]?.[resolvedCoastal.vikingRaid.anchorX]
        ?.terrain === 'water',
    'Viking Longship anchors onto an actual outer/coastal water tile when water exists'
  );
  assert(
    (resolvedCoastal?.waterEdgePoints.length ?? 0) > 0,
    'resolver collects coastal water edge points for climate shimmer FX'
  );

  // Compact serialized JSON string compatibility via wave45MaritimePolitics mirror
  const serializedStr = serializeMaritimeTradePoliticsState(maritimeLive);
  const mirrorState = makeCoastalMapState(18, false);
  (mirrorState as unknown as Record<string, unknown>).wave45MaritimePolitics = serializedStr;
  const resolvedFromJson = resolveLiveMaritimeShipsVisual(mirrorState);
  assert(
    resolvedFromJson !== null &&
      resolvedFromJson.galleon !== null &&
      resolvedFromJson.vikingRaid !== null &&
      resolvedFromJson.climateShock?.id === 'trade_wind_boom',
    'resolver parses compact serialized JSON from wave45MaritimePolitics mirror cleanly'
  );
  assert(
    resolvedFromJson !== null &&
      Number.isFinite(resolvedFromJson.galleon?.anchorX) &&
      Number.isFinite(resolvedFromJson.vikingRaid?.anchorX),
    'resolver produces finite coastal edge fallback anchors on all-grass maps'
  );

  // 7. Full live hook drawLiveMaritimeShipsFx + full renderGame integration
  const liveHookRec = createRecordingCanvas();
  drawLiveMaritimeShipsFx(
    liveHookRec.ctx,
    coastalState,
    0,
    coastalState.width,
    0,
    coastalState.height,
    24.5,
    false,
    false
  );
  assert(
    liveHookRec.ops.length > 180,
    'drawLiveMaritimeShipsFx draws galleon + 2-ship Viking formation + climate shock FX'
  );
  assert(liveHookRec.nanCount === 0, 'drawLiveMaritimeShipsFx emits 0 NaN values');
  assert(
    liveHookRec.saveCount === liveHookRec.restoreCount && liveHookRec.saveCount >= 4,
    'drawLiveMaritimeShipsFx balances save/restore across all maritime layers'
  );
  assert(hasNoSuite203GuardedHex(liveHookRec), 'drawLiveMaritimeShipsFx is Suite 203 clean');

  // Full renderGame pass with active maritime state
  const fullRec = createRecordingCanvas();
  const camera = {
    x: coastalState.width * TILE_SIZE * 0.5,
    y: (coastalState.height - 4) * TILE_SIZE,
    zoom: 0.4,
  };
  renderGame(
    fullRec.ctx,
    960,
    640,
    coastalState,
    camera,
    [],
    { type: 'select' },
    null,
    false,
    false,
    false
  );
  assert(fullRec.nanCount === 0, 'full renderGame with active maritime ships emits 0 NaN');
  assert(
    fullRec.saveCount === fullRec.restoreCount,
    'full renderGame balances save/restore with active maritime FX'
  );
  assert(
    fullRec.fillStyles.has('#451a03') && fullRec.fillStyles.has('#b91c1c'),
    'full renderGame draws both Merchant Galleon hull and Viking crimson pennant'
  );
  assert(
    hasNoSuite203GuardedHex(fullRec),
    'full renderGame with active maritime FX stays Suite 203 clean'
  );

  console.log(`Wave 45 Track 3 Maritime Ships Renderer: ${passed} passed, ${failed} failed.`);
  return { passed, failed };
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isMain) {
  const { passed, failed } = runWave45RendererMaritimeShipsTests();
  if (failed > 0 || passed < 50) {
    process.exit(1);
  }
}
