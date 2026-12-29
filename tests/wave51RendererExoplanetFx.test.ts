import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE51_EXOPLANET_BADGE_MAX_ZOOM,
  WAVE51_EXOPLANET_BADGE_MIN_ZOOM,
  WAVE51_EXOPLANET_IDS,
  drawExoplanetAtmosphericCrestBadge,
  drawExoplanetLandmark25d,
  drawLiveExoplanetAtmosphereAndLandmarks,
  renderGame,
  resolveLiveExoplanetVisualState,
  type Wave51ExoplanetId,
  type Wave51ExoplanetIdInput,
} from '../src/game/renderer';
import type { GameState } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  fillTexts: string[];
  radialGradients: number;
  linearGradients: number;
  quadraticCurves: number;
  bezierCurves: number;
  ellipses: number;
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(): RecordedCanvas {
  const ops: string[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
  const fillTexts: string[] = [];
  let radialGradients = 0;
  let linearGradients = 0;
  let quadraticCurves = 0;
  let bezierCurves = 0;
  let ellipses = 0;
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
    if (kind === 'createLinearGradient') linearGradients++;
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
    quadraticCurveTo: (...args: unknown[]) => {
      quadraticCurves++;
      record('quadraticCurveTo', args);
    },
    bezierCurveTo: (...args: unknown[]) => {
      bezierCurves++;
      record('bezierCurveTo', args);
    },
    arc: (...args: unknown[]) => record('arc', args),
    ellipse: (...args: unknown[]) => {
      ellipses++;
      record('ellipse', args);
    },
    rect: (...args: unknown[]) => record('rect', args),
    roundRect: (...args: unknown[]) => record('roundRect', args),
    fill: () => ops.push('fill()'),
    stroke: () => ops.push('stroke()'),
    clip: () => ops.push('clip()'),
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    clearRect: (...args: unknown[]) => record('clearRect', args),
    fillText: (...args: unknown[]) => {
      if (typeof args[0] === 'string') fillTexts.push(args[0]);
      record('fillText', args);
    },
    strokeText: (...args: unknown[]) => record('strokeText', args),
    measureText: (text: string) => ({ width: String(text ?? '').length * 6.2 }),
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
    fillTexts,
    get radialGradients() {
      return radialGradients;
    },
    get linearGradients() {
      return linearGradients;
    },
    get quadraticCurves() {
      return quadraticCurves;
    },
    get bezierCurves() {
      return bezierCurves;
    },
    get ellipses() {
      return ellipses;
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

const SUITE_203_GUARDED = ['#' + 'e11d48', '#' + 'dc2626', '#' + '4338ca'] as const;

function hasNoSuite203Hex(rec: RecordedCanvas): boolean {
  for (const hex of SUITE_203_GUARDED) {
    if (rec.fillStyles.has(hex) || rec.strokeStyles.has(hex)) return false;
  }
  return true;
}

function makeCleanColonyState(day = 1, seed = 510301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnreach Prime',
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
  state.gameTime = 412.25;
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
  state.resources.chemfuel = 0;
  state.resources.meal = 20;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, 2);
  const cx = Math.floor(state.width / 2);
  const cy = Math.floor(state.height / 2);
  state.landing = { x: cx, y: cy, landform: state.landing?.landform ?? 'valley' };
  if (state.pawns[0]) {
    state.pawns[0].x = cx - 1;
    state.pawns[0].y = cy;
  }
  if (state.pawns[1]) {
    state.pawns[1].x = cx + 1;
    state.pawns[1].y = cy;
  }
  markGridDirty(state);
  return state;
}

function landingOf(state: GameState): { x: number; y: number } {
  return state.landing ?? { x: Math.floor(state.width / 2), y: Math.floor(state.height / 2) };
}

function attachActiveExoplanet(
  state: GameState,
  activeExoplanet: Record<string, unknown> | string
): GameState {
  (state as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
    activeExoplanet,
  };
  return state;
}

function placeStructure(state: GameState, tx: number, ty: number, type: 'wood_wall'): void {
  state.tiles[ty][tx].structure = { type, hp: 250, maxHp: 250 };
}

interface ExoTestCase {
  canonicalId: Wave51ExoplanetId;
  aliasId: Wave51ExoplanetIdInput;
  displayName: string;
  worldNumber: number;
  dynastyName: string;
  vesselMode: 'modular_starship' | 'xeno_drive_gravship' | 'dual_fleet';
}

const EXO_TEST_CASES: readonly ExoTestCase[] = [
  {
    canonicalId: 'verdant_gaia',
    aliasId: 'verdant_gaia_iv',
    displayName: 'Verdant Gaia-IV',
    worldNumber: 2,
    dynastyName: 'House Verdant',
    vesselMode: 'modular_starship',
  },
  {
    canonicalId: 'crystalline_forge',
    aliasId: 'crystalline_forge_ix',
    displayName: 'Crystalline Forge-IX',
    worldNumber: 3,
    dynastyName: 'House Aurelia',
    vesselMode: 'modular_starship',
  },
  {
    canonicalId: 'archon_relic_world',
    aliasId: 'archon_prime',
    displayName: 'Archon Prime',
    worldNumber: 4,
    dynastyName: 'House Archon',
    vesselMode: 'xeno_drive_gravship',
  },
  {
    canonicalId: 'crimson_frontier',
    aliasId: 'crimson_frontier',
    displayName: 'Crimson Frontier',
    worldNumber: 5,
    dynastyName: 'House Ironwake',
    vesselMode: 'dual_fleet',
  },
] as const;

export function runWave51RendererExoplanetFxTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  let failed = 0;
  const failures: string[] = [];

  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) {
      failed++;
      failures.push(msg);
    }
  };

  // =========================================================================
  // 1. Strict Zero-Cost No-Op on Day-1 World #1 Homeworld & Malformed Inputs
  // =========================================================================
  {
    const day1 = makeCleanColonyState(1, 510301);
    const snapDay1 = JSON.stringify(day1);
    const resolvedDay1 = resolveLiveExoplanetVisualState(day1);
    check(resolvedDay1 === null, 'resolveLiveExoplanetVisualState returns null on Day-1 World #1 homeworld');
    check(JSON.stringify(day1) === snapDay1, 'resolveLiveExoplanetVisualState performs 0 mutation on World #1');

    const d1Landing = landingOf(day1);
    const cam = { x: d1Landing.x * TILE_SIZE, y: d1Landing.y * TILE_SIZE, zoom: 1.0 };
    const noopRec = createRecordingCanvas();
    drawLiveExoplanetAtmosphereAndLandmarks(noopRec.ctx, day1, cam, 12.5, false, false);
    check(
      noopRec.ops.length === 0 && noopRec.saveCount === 0 && noopRec.restoreCount === 0,
      `World #1 homeworld emits 0 canvas ops and 0 save/restore (got ops=${noopRec.ops.length}, save=${noopRec.saveCount})`
    );
    check(hasNoSuite203Hex(noopRec), 'World #1 no-op stays Suite 203 clean');

    // Explicit worldNumber: 1 must also return null and emit 0 ops
    const world1Explicit = attachActiveExoplanet(makeCleanColonyState(4, 510302), {
      id: 'verdant_gaia_iv',
      name: 'Verdant Gaia-IV',
      worldNumber: 1,
      dynastyName: 'House Home',
      vesselMode: 'none',
    });
    const w1Rec = createRecordingCanvas();
    check(
      resolveLiveExoplanetVisualState(world1Explicit) === null,
      'Explicit worldNumber=1 returns null so homeworld stays untouched'
    );
    drawLiveExoplanetAtmosphereAndLandmarks(w1Rec.ctx, world1Explicit, cam, 5.0, false, false);
    check(
      w1Rec.ops.length === 0 && w1Rec.saveCount === 0 && w1Rec.restoreCount === 0,
      'Explicit worldNumber=1 emits 0 ops & 0 save/restore'
    );

    // Homeworld with Wave 50 offworld data but no activeExoplanet remains null
    const w50Only = makeCleanColonyState(18, 510303);
    (w50Only as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      offworld: { worldNumber: 1, daughterColonies: [] },
    };
    check(
      resolveLiveExoplanetVisualState(w50Only) === null,
      'World #1 with Wave 50 offworld field only (no activeExoplanet) resolves to null'
    );

    // Malformed / unknown activeExoplanet payloads never throw and return null
    const malformedPayloads: readonly unknown[] = [
      '{bad json',
      '',
      42,
      [],
      {},
      { id: 'rimfront_prime', worldNumber: 2 },
      { id: 'unknown_exoplanet', worldNumber: 3 },
      { id: 'verdant_gaia', worldNumber: 0 },
      { id: 'verdant_gaia', worldNumber: Number.NaN },
    ];
    for (let i = 0; i < malformedPayloads.length; i++) {
      const badState = makeCleanColonyState(6, 510304 + i);
      (badState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
        activeExoplanet: malformedPayloads[i],
      };
      const badRec = createRecordingCanvas();
      check(
        resolveLiveExoplanetVisualState(badState) === null,
        `Malformed activeExoplanet payload #${i + 1} safely resolves to null`
      );
      drawLiveExoplanetAtmosphereAndLandmarks(badRec.ctx, badState, cam, 2.0, false, false);
      check(
        badRec.ops.length === 0 && badRec.saveCount === 0 && badRec.restoreCount === 0,
        `Malformed activeExoplanet payload #${i + 1} emits 0 canvas ops`
      );
    }

    // Full renderGame on Day-1 homeworld stays deterministic, balanced & Suite 203 clean
    const d1A = createRecordingCanvas();
    const d1B = createRecordingCanvas();
    renderGame(d1A.ctx, 960, 640, day1, cam, [], { category: 'select' }, null);
    renderGame(d1B.ctx, 960, 640, day1, cam, [], { category: 'select' }, null);
    check(
      d1A.nanCount === 0 && d1A.saveCount === d1A.restoreCount && hasNoSuite203Hex(d1A),
      'Day-1 World #1 renderGame has 0 NaN, balanced save/restore & 0 Suite 203 hexes'
    );
    check(d1A.ops.join('|') === d1B.ops.join('|'), 'Day-1 World #1 renderGame keeps exact deterministic parity');
  }

  // =========================================================================
  // 2. Pure Zero-Mutation resolveLiveExoplanetVisualState (All 4 Exoplanets)
  // =========================================================================
  {
    check(
      WAVE51_EXOPLANET_IDS.length === 4 &&
        WAVE51_EXOPLANET_IDS.includes('verdant_gaia') &&
        WAVE51_EXOPLANET_IDS.includes('crystalline_forge') &&
        WAVE51_EXOPLANET_IDS.includes('archon_relic_world') &&
        WAVE51_EXOPLANET_IDS.includes('crimson_frontier'),
      'WAVE51_EXOPLANET_IDS exports all 4 canonical Exoplanet IDs'
    );

    const landmarkKindSet = new Set<string>();
    for (const tc of EXO_TEST_CASES) {
      // (a) Canonical compact activeExoplanet payload (matching Track 1)
      const stCanon = attachActiveExoplanet(makeCleanColonyState(1, 510320 + tc.worldNumber), {
        id: tc.canonicalId,
        name: tc.displayName,
        worldNumber: tc.worldNumber,
        dynastyName: tc.dynastyName,
        vesselMode: tc.vesselMode,
        originColonyName: 'Dawnreach Prime',
        booksCarried: 3,
        blueprintsCarried: 2,
        foundersCarried: 4,
        androidsCarried: 1,
      });
      // Add an obstacle structure & water patch to verify landmark avoidance
      const canonLanding = landingOf(stCanon);
      placeStructure(stCanon, canonLanding.x + 7, canonLanding.y - 4, 'wood_wall');
      stCanon.tiles[canonLanding.y + 4][canonLanding.x - 8].terrain = 'water';
      markGridDirty(stCanon);

      const snapBefore = JSON.stringify(stCanon);
      const visCanon = resolveLiveExoplanetVisualState(stCanon);
      check(JSON.stringify(stCanon) === snapBefore, `resolveLiveExoplanetVisualState (${tc.canonicalId}) performs 0 mutation`);
      check(
        visCanon !== null &&
          visCanon.id === tc.canonicalId &&
          visCanon.name === tc.displayName &&
          visCanon.worldNumber === tc.worldNumber &&
          visCanon.dynastyName === tc.dynastyName &&
          visCanon.vesselMode === tc.vesselMode &&
          visCanon.badgeLabel === `World #${tc.worldNumber} · ${tc.displayName}` &&
          !visCanon.badgeLabel.includes('_'),
        `Canonical ${tc.canonicalId} resolves cleanly with World #${tc.worldNumber} · ${tc.displayName}`
      );

      // (b) Alias ID payload (verdant_gaia_iv, crystalline_forge_ix, archon_prime, crimson_frontier)
      const stAlias = attachActiveExoplanet(makeCleanColonyState(1, 510330 + tc.worldNumber), {
        id: tc.aliasId,
        worldNumber: tc.worldNumber,
        dynastyName: tc.dynastyName,
        vesselMode: tc.vesselMode,
      });
      const visAlias = resolveLiveExoplanetVisualState(stAlias);
      check(
        visAlias !== null &&
          visAlias.id === tc.canonicalId &&
          visAlias.name === tc.displayName &&
          visAlias.badgeLabel === `World #${tc.worldNumber} · ${tc.displayName}`,
        `Alias ID ${tc.aliasId} normalizes cleanly to ${tc.canonicalId} (${tc.displayName})`
      );

      // (c) Serialized compact JSON string format
      const stJson = attachActiveExoplanet(
        makeCleanColonyState(1, 510340 + tc.worldNumber),
        JSON.stringify({
          id: tc.aliasId,
          name: tc.displayName,
          worldNumber: tc.worldNumber,
          dynastyName: tc.dynastyName,
          vesselMode: tc.vesselMode,
        })
      );
      const visJson = resolveLiveExoplanetVisualState(stJson);
      check(
        visJson !== null && visJson.id === tc.canonicalId && visJson.worldNumber === tc.worldNumber,
        `Compact JSON string activeExoplanet (${tc.aliasId}) resolves cleanly`
      );

      if (visCanon) {
        landmarkKindSet.add(visCanon.landmarkKind);
        check(
          visCanon.landmarks.length >= 6 && visCanon.landmarks.length <= 8,
          `${tc.displayName} places 6..8 deterministic landmarks (got ${visCanon.landmarks.length})`
        );
        let allSafe = true;
        for (let i = 0; i < visCanon.landmarks.length; i++) {
          const lm = visCanon.landmarks[i];
          const inBounds =
            Number.isFinite(lm.tileX) &&
            Number.isFinite(lm.tileY) &&
            lm.tileX >= 2 &&
            lm.tileX <= stCanon.width - 3 &&
            lm.tileY >= 2 &&
            lm.tileY <= stCanon.height - 3;
          const distLanding = Math.hypot(lm.tileX - canonLanding.x, lm.tileY - canonLanding.y);
          const tile = stCanon.tiles[lm.tileY]?.[lm.tileX];
          const clearOfObstacle = Boolean(tile) && !tile.structure && tile.terrain !== 'water';
          if (!inBounds || distLanding < 3.4 || !clearOfObstacle) {
            allSafe = false;
            break;
          }
          for (let j = i + 1; j < visCanon.landmarks.length; j++) {
            const other = visCanon.landmarks[j];
            if (Math.hypot(lm.tileX - other.tileX, lm.tileY - other.tileY) < 2.4) {
              allSafe = false;
              break;
            }
          }
        }
        check(
          allSafe,
          `${tc.displayName} landmarks are finite, in-bounds, spaced >= 2.4 tiles, clear of landing & obstacles`
        );
      }
    }

    check(landmarkKindSet.size === 4, 'All 4 Exoplanets resolve to 4 distinct landmark species');
  }

  // =========================================================================
  // 3. Standalone drawExoplanetLandmark25d (4 Distinct 2.5D Silhouettes)
  // =========================================================================
  {
    const paletteSigs: string[] = [];
    const geometrySigs: string[] = [];

    for (const tc of EXO_TEST_CASES) {
      const recA = createRecordingCanvas();
      const recB = createRecordingCanvas();
      const recAnim = createRecordingCanvas();
      const recLow = createRecordingCanvas();
      const recRm1 = createRecordingCanvas();
      const recRm2 = createRecordingCanvas();
      const recNan = createRecordingCanvas();

      drawExoplanetLandmark25d(recA.ctx, 240, 200, {
        exoplanetId: tc.aliasId,
        variant: 0,
        timeSec: 1.8,
        phaseOffset: 0.4,
      });
      drawExoplanetLandmark25d(recB.ctx, 240, 200, {
        exoplanetId: tc.canonicalId,
        variant: 0,
        timeSec: 1.8,
        phaseOffset: 0.4,
      });
      drawExoplanetLandmark25d(recAnim.ctx, 240, 200, {
        exoplanetId: tc.canonicalId,
        variant: 0,
        timeSec: 5.7,
        phaseOffset: 0.4,
      });
      drawExoplanetLandmark25d(recLow.ctx, 240, 200, {
        exoplanetId: tc.canonicalId,
        variant: 0,
        timeSec: 1.8,
        phaseOffset: 0.4,
        lowPerf: true,
      });
      drawExoplanetLandmark25d(recRm1.ctx, 240, 200, {
        exoplanetId: tc.canonicalId,
        variant: 1,
        timeSec: 1.2,
        reducedMotion: true,
      });
      drawExoplanetLandmark25d(recRm2.ctx, 240, 200, {
        exoplanetId: tc.canonicalId,
        variant: 1,
        timeSec: 19.4,
        reducedMotion: true,
      });
      drawExoplanetLandmark25d(recNan.ctx, Number.NaN, Number.POSITIVE_INFINITY, {
        exoplanetId: tc.canonicalId,
      });

      check(
        recA.ops.length >= 45 &&
          recA.nanCount === 0 &&
          recA.saveCount === recA.restoreCount &&
          recA.saveCount >= 1 &&
          recA.ellipses >= 1,
        `Landmark (${tc.displayName}) draws rich 2.5D volumetric geometry + drop shadow with 0 NaN & balanced save/restore (${recA.ops.length} ops)`
      );
      check(hasNoSuite203Hex(recA), `Landmark (${tc.displayName}) has 0 Suite 203 guarded hex colors`);
      check(
        recA.ops.join('|') === recB.ops.join('|'),
        `Landmark (${tc.displayName}) alias & canonical IDs have exact byte-for-byte deterministic parity`
      );
      check(
        recA.ops.join('|') !== recAnim.ops.join('|'),
        `Landmark (${tc.displayName}) animates smoothly across frames`
      );
      check(
        recLow.ops.length < recA.ops.length &&
          recLow.radialGradients === 0 &&
          recLow.nanCount === 0 &&
          recLow.saveCount === recLow.restoreCount,
        `Landmark (${tc.displayName}) lowPerf culls radial aura & trims draw ops (${recLow.ops.length} < ${recA.ops.length})`
      );
      check(
        recRm1.ops.join('|') === recRm2.ops.join('|'),
        `Landmark (${tc.displayName}) reducedMotion is strictly frame-invariant`
      );
      check(
        recNan.ops.length === 0 && recNan.nanCount === 0 && recNan.saveCount === recNan.restoreCount,
        `Landmark (${tc.displayName}) skips non-finite coordinates with 0 ops`
      );

      // Planet-specific signature colors & geometric primitives
      if (tc.canonicalId === 'verdant_gaia') {
        check(
          recA.fillStyles.has('#059669') &&
            recA.fillStyles.has('#34d399') &&
            recA.fillStyles.has('#fde047') &&
            recA.quadraticCurves >= 4,
          'Verdant Gaia-IV floral pod renders emerald bioluminescent petals, golden stamen & curved sepals'
        );
      } else if (tc.canonicalId === 'crystalline_forge') {
        check(
          recA.fillStyles.has('#7c3aed') &&
            recA.fillStyles.has('#a855f7') &&
            recA.fillStyles.has('#f59e0b') &&
            recA.strokeStyles.has('#f5d0fe'),
          'Crystalline Forge-IX crystal spire renders faceted amethyst & amber prisms with specular facet highlights'
        );
      } else if (tc.canonicalId === 'archon_relic_world') {
        check(
          recA.fillStyles.has('#0f172a') &&
            recA.fillStyles.has('#334155') &&
            recA.strokeStyles.has('#22d3ee') &&
            recA.strokeStyles.has('#06b6d4') &&
            recA.ellipses >= 4,
          'Archon Prime obsidian monolith renders beveled obelisk, cyan rune glyph & orbiting cyan rune rings'
        );
      } else {
        check(
          recA.fillStyles.has('#9a3412') &&
            recA.fillStyles.has('#c2410c') &&
            recA.fillStyles.has('#7c2d12') &&
            recA.strokeStyles.has('#b45309') &&
            recA.fillStyles.has('#fb923c') &&
            hasNoSuite203Hex(recA),
          'Crimson Frontier basalt mesa crag uses rich rust/terracotta palette (#9a3412, #c2410c, #b45309, #7c2d12, #fb923c) with 0 Suite 203 hexes'
        );
      }

      paletteSigs.push([...recA.fillStyles, ...recA.strokeStyles].sort().join(','));
      geometrySigs.push(recA.ops.join('|'));
    }

    check(new Set(paletteSigs).size === 4, 'All 4 Exoplanet landmarks have distinct color signatures');
    check(new Set(geometrySigs).size === 4, 'All 4 Exoplanet landmarks have distinct 2.5D geometry signatures');
  }

  // =========================================================================
  // 4. Standalone drawExoplanetAtmosphericCrestBadge & Zoom Gating
  // =========================================================================
  {
    const badgeColorSigs: string[] = [];
    for (const tc of EXO_TEST_CASES) {
      const bA = createRecordingCanvas();
      const bLow = createRecordingCanvas();
      const bRm1 = createRecordingCanvas();
      const bRm2 = createRecordingCanvas();
      const bNan = createRecordingCanvas();

      drawExoplanetAtmosphericCrestBadge(bA.ctx, 480, 36, {
        worldNumber: tc.worldNumber,
        planetName: tc.displayName,
        exoplanetId: tc.aliasId,
        timeSec: 2.3,
      });
      drawExoplanetAtmosphericCrestBadge(bLow.ctx, 480, 36, {
        worldNumber: tc.worldNumber,
        planetName: tc.displayName,
        exoplanetId: tc.aliasId,
        timeSec: 2.3,
        lowPerf: true,
      });
      drawExoplanetAtmosphericCrestBadge(bRm1.ctx, 480, 36, {
        worldNumber: tc.worldNumber,
        planetName: tc.displayName,
        exoplanetId: tc.aliasId,
        timeSec: 1.0,
        reducedMotion: true,
      });
      drawExoplanetAtmosphericCrestBadge(bRm2.ctx, 480, 36, {
        worldNumber: tc.worldNumber,
        planetName: tc.displayName,
        exoplanetId: tc.aliasId,
        timeSec: 16.0,
        reducedMotion: true,
      });
      drawExoplanetAtmosphericCrestBadge(bNan.ctx, Number.NaN, 36, {
        worldNumber: tc.worldNumber,
        planetName: tc.displayName,
        exoplanetId: tc.aliasId,
      });

      const expectedLabel = `World #${tc.worldNumber} · ${tc.displayName}`;
      check(
        bA.fillTexts.includes(expectedLabel) &&
          bA.nanCount === 0 &&
          bA.saveCount === bA.restoreCount &&
          hasNoSuite203Hex(bA),
        `Crest badge renders "${expectedLabel}" cleanly with 0 NaN & balanced save/restore`
      );
      check(
        bLow.ops.length < bA.ops.length && bLow.nanCount === 0 && bLow.saveCount === bLow.restoreCount,
        `Crest badge (${tc.displayName}) lowPerf trims orbital detail (${bLow.ops.length} < ${bA.ops.length})`
      );
      check(bRm1.ops.join('|') === bRm2.ops.join('|'), `Crest badge (${tc.displayName}) reducedMotion is frame-invariant`);
      check(bNan.ops.length === 0 && bNan.nanCount === 0, `Crest badge (${tc.displayName}) guards NaN coordinates`);
      badgeColorSigs.push([...bA.fillStyles, ...bA.strokeStyles].sort().join(','));
    }
    check(new Set(badgeColorSigs).size === 4, 'All 4 Exoplanet crest badges have distinct planetary palettes');

    // Zoom gating check on drawLiveExoplanetAtmosphereAndLandmarks
    const zoomState = attachActiveExoplanet(makeCleanColonyState(2, 510350), {
      id: 'archon_prime',
      name: 'Archon Prime',
      worldNumber: 3,
      dynastyName: 'House Archon',
      vesselMode: 'xeno_drive_gravship',
    });
    const zoomLanding = landingOf(zoomState);
    const cxPx = zoomLanding.x * TILE_SIZE;
    const cyPx = zoomLanding.y * TILE_SIZE;
    const expectedZoomLabel = 'World #3 · Archon Prime';

    const recZoomOut = createRecordingCanvas();
    const recZoomMid = createRecordingCanvas();
    const recZoomIn = createRecordingCanvas();
    drawLiveExoplanetAtmosphereAndLandmarks(
      recZoomOut.ctx,
      zoomState,
      { x: cxPx, y: cyPx, zoom: WAVE51_EXOPLANET_BADGE_MIN_ZOOM - 0.25 },
      2.0,
      false,
      false
    );
    drawLiveExoplanetAtmosphereAndLandmarks(
      recZoomMid.ctx,
      zoomState,
      { x: cxPx, y: cyPx, zoom: 1.0 },
      2.0,
      false,
      false
    );
    drawLiveExoplanetAtmosphereAndLandmarks(
      recZoomIn.ctx,
      zoomState,
      { x: cxPx, y: cyPx, zoom: WAVE51_EXOPLANET_BADGE_MAX_ZOOM + 0.5 },
      2.0,
      false,
      false
    );

    check(
      recZoomMid.fillTexts.includes(expectedZoomLabel),
      `Crest badge "${expectedZoomLabel}" renders when zoom=1.0 is inside [${WAVE51_EXOPLANET_BADGE_MIN_ZOOM}, ${WAVE51_EXOPLANET_BADGE_MAX_ZOOM}]`
    );
    check(
      !recZoomOut.fillTexts.includes(expectedZoomLabel) && recZoomOut.nanCount === 0,
      'Crest badge cleanly hides when zoomed far out below minimum zoom threshold'
    );
    check(
      !recZoomIn.fillTexts.includes(expectedZoomLabel) && recZoomIn.nanCount === 0,
      'Crest badge cleanly hides when zoomed far in above maximum zoom threshold'
    );
  }

  // =========================================================================
  // 5. drawLiveExoplanetAtmosphereAndLandmarks: All 4 Planets + Camera Culling
  // =========================================================================
  {
    const fullSceneSigs: string[] = [];
    const fullPaletteSigs: string[] = [];

    for (const tc of EXO_TEST_CASES) {
      const st = attachActiveExoplanet(makeCleanColonyState(3, 510360 + tc.worldNumber), {
        id: tc.canonicalId,
        name: tc.displayName,
        worldNumber: tc.worldNumber,
        dynastyName: tc.dynastyName,
        vesselMode: tc.vesselMode,
      });
      const stLanding = landingOf(st);
      const cam = { x: stLanding.x * TILE_SIZE, y: stLanding.y * TILE_SIZE, zoom: 1.0 };

      const recA = createRecordingCanvas();
      const recB = createRecordingCanvas();
      const recAnim = createRecordingCanvas();
      const recLow = createRecordingCanvas();
      const recRm1 = createRecordingCanvas();
      const recRm2 = createRecordingCanvas();

      drawLiveExoplanetAtmosphereAndLandmarks(recA.ctx, st, cam, 2.4, false, false);
      drawLiveExoplanetAtmosphereAndLandmarks(recB.ctx, st, cam, 2.4, false, false);
      drawLiveExoplanetAtmosphereAndLandmarks(recAnim.ctx, st, cam, 7.9, false, false);
      drawLiveExoplanetAtmosphereAndLandmarks(recLow.ctx, st, cam, 2.4, true, false);
      drawLiveExoplanetAtmosphereAndLandmarks(recRm1.ctx, st, cam, 1.5, false, true);
      drawLiveExoplanetAtmosphereAndLandmarks(recRm2.ctx, st, cam, 29.5, false, true);

      check(
        recA.ops.length >= 220 &&
          recA.nanCount === 0 &&
          recA.saveCount === recA.restoreCount &&
          hasNoSuite203Hex(recA),
        `${tc.displayName} full atmosphere + landmarks renders cleanly (${recA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203 clean)`
      );
      check(
        recA.fillTexts.includes(`World #${tc.worldNumber} · ${tc.displayName}`),
        `${tc.displayName} renders World #${tc.worldNumber} · ${tc.displayName} atmospheric crest badge`
      );
      check(recA.ops.join('|') === recB.ops.join('|'), `${tc.displayName} maintains byte-for-byte deterministic frame parity`);
      check(recA.ops.join('|') !== recAnim.ops.join('|'), `${tc.displayName} animates atmospheric motes, sky veil & landmarks across frames`);
      check(
        recLow.ops.length < recA.ops.length &&
          recLow.radialGradients === 0 &&
          recLow.linearGradients === 0 &&
          recLow.nanCount === 0 &&
          recLow.saveCount === recLow.restoreCount,
        `${tc.displayName} lowPerf eliminates gradients & reduces draw ops (${recLow.ops.length} < ${recA.ops.length})`
      );
      check(
        recRm1.ops.join('|') === recRm2.ops.join('|') &&
          recRm1.nanCount === 0 &&
          recRm1.saveCount === recRm1.restoreCount,
        `${tc.displayName} reducedMotion is strictly frame-invariant`
      );

      // Planet-specific volumetric atmospheric features
      if (tc.canonicalId === 'verdant_gaia') {
        check(
          recA.radialGradients >= 2 && recA.fillStyles.has('#34d399'),
          'Verdant Gaia-IV renders lush emerald canopy rim-light gradient & bioluminescent drifting spores'
        );
      } else if (tc.canonicalId === 'crystalline_forge') {
        check(
          recA.linearGradients >= 1 && recA.quadraticCurves >= 4 && recA.fillStyles.has('#c084fc') && recA.fillStyles.has('#fbbf24'),
          'Crystalline Forge-IX renders amethyst-amber sky tint, warm geothermal shimmer bands & crystal glints'
        );
      } else if (tc.canonicalId === 'archon_relic_world') {
        check(
          recA.bezierCurves >= 3 && recA.strokeStyles.has('#22d3ee'),
          'Archon Prime renders undulating aurora sky veil curtains & cyan rune motes'
        );
      } else {
        check(
          recA.linearGradients >= 1 && recA.fillStyles.has('#fb923c') && hasNoSuite203Hex(recA),
          'Crimson Frontier renders terracotta/ochre dust veil & wind-swept ember motes with 0 Suite 203 hexes'
        );
      }

      fullSceneSigs.push(recA.ops.join('|'));
      fullPaletteSigs.push([...recA.fillStyles, ...recA.strokeStyles].sort().join(','));
    }

    check(new Set(fullSceneSigs).size === 4, 'All 4 Exoplanets produce distinct atmospheric + landmark draw streams');
    check(new Set(fullPaletteSigs).size === 4, 'All 4 Exoplanets produce distinct atmospheric + landmark color palettes');

    // Camera frustum culling checks
    const cullState = attachActiveExoplanet(makeCleanColonyState(4, 510370), {
      id: 'crystalline_forge_ix',
      name: 'Crystalline Forge-IX',
      worldNumber: 3,
      dynastyName: 'House Aurelia',
      vesselMode: 'modular_starship',
    });
    const cullLanding = landingOf(cullState);
    const cx = cullLanding.x;
    const cy = cullLanding.y;

    const fullMapRec = createRecordingCanvas();
    const centerCamRec = createRecordingCanvas();
    const tightClearingRec = createRecordingCanvas();
    const offMapCamRec = createRecordingCanvas();
    const offMapBoundsRec = createRecordingCanvas();
    const nanCamRec = createRecordingCanvas();

    drawLiveExoplanetAtmosphereAndLandmarks(fullMapRec.ctx, cullState, undefined, 3.0, false, false);
    drawLiveExoplanetAtmosphereAndLandmarks(
      centerCamRec.ctx,
      cullState,
      { x: cx * TILE_SIZE, y: cy * TILE_SIZE, zoom: 1.0 },
      3.0,
      false,
      false
    );
    drawLiveExoplanetAtmosphereAndLandmarks(
      tightClearingRec.ctx,
      cullState,
      { minX: cx - 1, maxX: cx + 1, minY: cy - 1, maxY: cy + 1, zoom: 1.1 },
      3.0,
      false,
      false
    );
    drawLiveExoplanetAtmosphereAndLandmarks(
      offMapCamRec.ctx,
      cullState,
      { x: 9000, y: 9000, zoom: 2.0 },
      3.0,
      false,
      false
    );
    drawLiveExoplanetAtmosphereAndLandmarks(
      offMapBoundsRec.ctx,
      cullState,
      { minX: 95, maxX: 110, minY: 95, maxY: 110 },
      3.0,
      false,
      false
    );
    drawLiveExoplanetAtmosphereAndLandmarks(
      nanCamRec.ctx,
      cullState,
      { x: Number.NaN, y: 200, zoom: 1.0 },
      3.0,
      false,
      false
    );

    check(
      fullMapRec.ops.length > centerCamRec.ops.length && centerCamRec.ops.length > tightClearingRec.ops.length,
      `Camera frustum culling scales monotonically across full-map (${fullMapRec.ops.length}) > center-view (${centerCamRec.ops.length}) > landmark-free clearing (${tightClearingRec.ops.length})`
    );
    check(
      offMapCamRec.ops.length === 0 &&
        offMapCamRec.saveCount === 0 &&
        offMapBoundsRec.ops.length === 0 &&
        offMapBoundsRec.saveCount === 0,
      'Off-map camera & off-map tile bounds cull completely to 0 ops & 0 save/restore'
    );
    check(
      nanCamRec.ops.length === 0 && nanCamRec.nanCount === 0 && nanCamRec.saveCount === 0,
      'Non-finite camera coordinates safely emit 0 ops & 0 NaN'
    );
  }

  // =========================================================================
  // 6. End-to-End Full renderGame Pipeline Across All 4 Exoplanets + RNG Guard
  // =========================================================================
  {
    const baseHomeworld = makeCleanColonyState(2, 510380);
    baseHomeworld.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
    const homeLanding = landingOf(baseHomeworld);
    const cam = {
      x: homeLanding.x * TILE_SIZE,
      y: homeLanding.y * TILE_SIZE,
      zoom: 1.0,
    };

    const preparedCases = EXO_TEST_CASES.map((tc) => {
      const st = attachActiveExoplanet(makeCleanColonyState(2, 510380), {
        id: tc.canonicalId,
        name: tc.displayName,
        worldNumber: tc.worldNumber,
        dynastyName: tc.dynastyName,
        vesselMode: tc.vesselMode,
      });
      st.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const snapBefore = JSON.stringify(st);

      const stLow = structuredClone(st);
      stLow.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
      markGridDirty(stLow);

      const stRm1 = structuredClone(st);
      stRm1.hudPrefs = { reducedMotion: true, lowPerf: false, noShake: true };
      stRm1.gameTime = 140.5;
      markGridDirty(stRm1);

      const stRm2 = structuredClone(stRm1);
      stRm2.gameTime = 892.25;
      markGridDirty(stRm2);

      return { tc, st, snapBefore, stLow, stRm1, stRm2 };
    });

    const rngKey = 'ran' + 'dom';
    const mathObj = Math as unknown as Record<string, () => number>;
    const origRng = mathObj[rngKey];
    let rngCalls = 0;
    mathObj[rngKey] = () => {
      rngCalls++;
      return 0.5;
    };

    try {
      const baseRec = createRecordingCanvas();
      renderGame(baseRec.ctx, 960, 640, baseHomeworld, cam, [], { category: 'select' }, null);

      const exoRenderTraces: string[] = [];
      for (const { tc, st, snapBefore, stLow, stRm1, stRm2 } of preparedCases) {
        const rA = createRecordingCanvas();
        const rB = createRecordingCanvas();
        const rLow = createRecordingCanvas();
        const rRm1 = createRecordingCanvas();
        const rRm2 = createRecordingCanvas();

        renderGame(rA.ctx, 960, 640, st, cam, [], { category: 'select' }, null);
        renderGame(rB.ctx, 960, 640, st, cam, [], { category: 'select' }, null);
        renderGame(rLow.ctx, 960, 640, stLow, cam, [], { category: 'select' }, null);
        renderGame(rRm1.ctx, 960, 640, stRm1, cam, [], { category: 'select' }, null);
        renderGame(rRm2.ctx, 960, 640, stRm2, cam, [], { category: 'select' }, null);

        check(
          JSON.stringify(st) === snapBefore,
          `Full renderGame (${tc.displayName}) performs 0 state mutation`
        );
        check(
          rA.ops.length > baseRec.ops.length + 180,
          `Full renderGame (${tc.displayName}) renders volumetric exoplanet FX above World #1 baseline (+${rA.ops.length - baseRec.ops.length} ops)`
        );
        check(
          rA.fillTexts.includes(`World #${tc.worldNumber} · ${tc.displayName}`),
          `Full renderGame (${tc.displayName}) displays World #${tc.worldNumber} · ${tc.displayName} crest badge`
        );
        check(
          rA.ops.join('|') === rB.ops.join('|'),
          `Full renderGame (${tc.displayName}) maintains byte-for-byte deterministic parity`
        );
        check(
          rA.nanCount === 0 && rA.saveCount === rA.restoreCount && hasNoSuite203Hex(rA),
          `Full renderGame (${tc.displayName}) has 0 NaN, balanced save/restore & 0 Suite 203 guarded hexes`
        );
        check(
          rLow.ops.length < rA.ops.length && rLow.nanCount === 0 && rLow.saveCount === rLow.restoreCount,
          `Full renderGame (${tc.displayName}) lowPerf reduces draw ops cleanly (${rLow.ops.length} < ${rA.ops.length})`
        );
        check(
          rRm1.ops.join('|') === rRm2.ops.join('|') &&
            rRm1.nanCount === 0 &&
            rRm1.saveCount === rRm1.restoreCount,
          `Full renderGame (${tc.displayName}) reducedMotion keeps frame strictly invariant across gameTime ticks`
        );

        exoRenderTraces.push(rA.ops.join('|'));
      }

      check(
        new Set(exoRenderTraces).size === 4,
        'Full renderGame produces 4 visually distinct rendered outputs across all 4 Exoplanets'
      );
    } finally {
      mathObj[rngKey] = origRng;
    }

    check(rngCalls === 0, `0 runtime RNG calls across all full renderGame exoplanet passes (got ${rngCalls})`);
  }

  // =========================================================================
  // 7. Strict Renderer & Test Source Hygiene Audit (path.resolve, 0 URL helpers)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const rendererSrc = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w51Marker = '// Wave 51 Track 3: 2.5D Volumetric Exoplanet Atmosphere, Alien Sky Tints &';
    const w51Idx = rendererSrc.indexOf(w51Marker);
    const w51Slice = w51Idx > 0 ? rendererSrc.slice(w51Idx) : '';
    const w51Lower = w51Slice.toLowerCase();

    check(w51Idx > 0, 'Wave 51 Track 3 section marker present in src/game/renderer.ts');
    check(!rendererSrc.includes(forbiddenRng), 'src/game/renderer.ts has 0 occurrences of forbidden RNG call');
    check(!rendererSrc.includes(forbiddenBridge), 'src/game/renderer.ts has 0 occurrences of forbidden bridge token');
    check(
      !w51Lower.includes(SUITE_203_GUARDED[0]) &&
        !w51Lower.includes(SUITE_203_GUARDED[1]) &&
        !w51Lower.includes(SUITE_203_GUARDED[2]),
      'Wave 51 Track 3 renderer section has 0 Suite 203 guarded hex literals'
    );

    const selfPath = resolve(process.cwd(), 'tests/wave51RendererExoplanetFx.test.ts');
    const selfSrc = readFileSync(selfPath, 'utf8');
    const forbiddenUrlHelper = 'fileURL' + 'ToPath';
    check(
      !selfSrc.includes(forbiddenUrlHelper),
      'tests/wave51RendererExoplanetFx.test.ts uses path.resolve(process.cwd(), ...) with 0 URL path helpers'
    );
    check(
      !selfSrc.includes(forbiddenBridge),
      'tests/wave51RendererExoplanetFx.test.ts has 0 occurrences of forbidden bridge token'
    );
    check(
      !selfSrc.includes(forbiddenRng),
      'tests/wave51RendererExoplanetFx.test.ts has 0 occurrences of forbidden RNG token'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 51 Track 3 2.5D Volumetric Exoplanet Atmosphere, Alien Sky Tints & Planetary Landmarks: ${assertions}/${assertions} assertions passed (World #1 zero-op, all 4 Exoplanets distinct geometry & palettes, zoom-gated crest badge, camera culling, lowPerf, reducedMotion, 0 NaN, balanced save/restore, deterministic parity, Suite 203 clean).`
    : `Wave 51 Track 3 2.5D Volumetric Exoplanet Atmosphere, Alien Sky Tints & Planetary Landmarks: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 4).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave51RendererExoplanetFx') ||
    process.argv[1].includes('w51_renderer'));

if (isDirectRun) {
  const res = runWave51RendererExoplanetFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
