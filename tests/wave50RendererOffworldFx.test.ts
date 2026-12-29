import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE50_DAUGHTER_SPECIALIZATIONS,
  drawDaughterColonyConvoy25d,
  drawExoplanetStarLaunchBeacon25d,
  drawInterstellarLegacyCrest25d,
  drawLiveOffworldExpansionFx,
  renderGame,
  resolveLiveOffworldVisualState,
} from '../src/game/renderer';
import {
  createColonySupplyPool,
  createOffworldMigrationState,
  executeOffworldPlanetMigration,
  foundDaughterColony,
  serializeOffworldMigration,
  stepOffworldMigrationDaily,
  upgradeDaughterColony,
} from '../src/game/systems/offworldMigration';
import type { GameState, StructureType } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  radialGradients: number;
  linearGradients: number;
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(): RecordedCanvas {
  const ops: string[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
  let radialGradients = 0;
  let linearGradients = 0;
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
    quadraticCurveTo: (...args: unknown[]) => record('quadraticCurveTo', args),
    bezierCurveTo: (...args: unknown[]) => record('bezierCurveTo', args),
    arc: (...args: unknown[]) => record('arc', args),
    ellipse: (...args: unknown[]) => record('ellipse', args),
    rect: (...args: unknown[]) => record('rect', args),
    roundRect: (...args: unknown[]) => record('roundRect', args),
    fill: () => ops.push('fill()'),
    stroke: () => ops.push('stroke()'),
    clip: () => ops.push('clip()'),
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    clearRect: (...args: unknown[]) => record('clearRect', args),
    fillText: (...args: unknown[]) => record('fillText', args),
    strokeText: (...args: unknown[]) => record('strokeText', args),
    measureText: (text: string) => ({ width: String(text ?? '').length * 6.0 }),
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
    get linearGradients() {
      return linearGradients;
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

const SUITE_203_GUARDED = ['#e11d48', '#dc2626', '#4338ca'] as const;

function hasNoSuite203Hex(rec: RecordedCanvas): boolean {
  for (const hex of SUITE_203_GUARDED) {
    if (rec.fillStyles.has(hex) || rec.strokeStyles.has(hex)) return false;
  }
  return true;
}

function makeCleanColonyState(day = 1, seed = 500301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Starhaven Prime',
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
  state.landing = { x: cx, y: cy };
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

function placeStructure(state: GameState, tx: number, ty: number, type: StructureType): void {
  state.tiles[ty][tx].structure = { type, hp: 300, maxHp: 300 };
}

function placeCompleteModularStarship(state: GameState, rx: number, ry: number): void {
  placeStructure(state, rx, ry, 'ship_reactor');
  placeStructure(state, rx - 1, ry, 'ship_beam');
  placeStructure(state, rx + 1, ry, 'ship_beam');
  placeStructure(state, rx - 1, ry + 1, 'ship_engine');
  placeStructure(state, rx + 1, ry + 1, 'ship_engine');
  placeStructure(state, rx, ry - 1, 'ship_ai_core');
  placeStructure(state, rx, ry + 1, 'ship_casket');
  markGridDirty(state);
}

function buildPopulatedOffworldCore(seed = 500399) {
  const off = createOffworldMigrationState(seed, 16);
  const supplies = createColonySupplyPool({
    wood: 1500,
    steel: 1500,
    stone: 800,
    raw_food: 600,
    meal: 500,
    cloth: 300,
    silver: 4000,
    component: 40,
    chemfuel: 900,
  });

  // Perform 2 planet ascensions so worldsAscended === 2 and worldNumber === 3
  for (let w = 0; w < 2; w++) {
    const res = executeOffworldPlanetMigration(off, {
      day: 16 + w * 2,
      colonyName: w === 0 ? 'Dawnwatch' : 'Gaia Bastion',
      dynastyName: 'House Solis',
      eraReached: w === 0 ? 'spacer' : 'alien',
      exoplanetId: w === 0 ? 'verdant_gaia' : 'crystalline_forge',
      starship: {
        hasReactor: true,
        connectedBeams: 2,
        connectedEngines: 2,
        connectedAiCores: 1,
        connectedCaskets: 2,
        hullComplete: true,
      },
      alienTech: {
        xenoDriveGravshipBuilt: 1,
        decodedAlienBlueprints: ['xeno_drive_gravship', 'anti_grav_skimmer'],
        ascendedAndroidCount: 1,
      },
      supplies,
      manifest: {
        founders: [{ id: `f-${w}`, name: w === 0 ? 'Aurelia' : 'Caspian' }],
        androids: [{ id: `a-${w}`, name: 'Orion-IX' }],
        knowledgeBooks: [{ id: `b-${w}`, title: 'Orbital Treatise', doctrineId: 'navigation' }],
        decodedAlienBlueprints: ['xeno_drive_gravship'],
      },
    });
    if (!res.ok) throw new Error(`Setup migration failed: ${res.reason}`);
  }

  // Found all 3 distinct Daughter Colony specializations on the current world
  const f1 = foundDaughterColony(off, {
    day: 21,
    specialization: 'mining_outpost',
    founders: [{ id: 'p-1', name: 'Doran', isAdult: true }],
    supplies,
  });
  const f2 = foundDaughterColony(off, {
    day: 21,
    specialization: 'agrarian_breadbasket',
    founders: [{ id: 'p-2', name: 'Lyra', isAdult: true }],
    supplies,
  });
  const f3 = foundDaughterColony(off, {
    day: 21,
    specialization: 'xeno_research_citadel',
    founders: [{ id: 'p-3', name: 'Vex', isAdult: true }],
    supplies,
  });
  if (!f1.ok || !f2.ok || !f3.ok || !f1.colony || !f2.colony || !f3.colony) {
    throw new Error('Setup daughter colonies failed');
  }

  // Upgrade agrarian colony to Tier 2 and trigger a live frontier raid on mining colony
  upgradeDaughterColony(off, f2.colony.id, { day: 22, supplies });
  stepOffworldMigrationDaily(off, {
    day: 23,
    supplies,
    forceRaidColonyId: f1.colony.id,
  });

  return off;
}

export function runWave50RendererOffworldFxTests(): {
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
  // 1. Zero-Cost No-Op on Day 1 Empty Colony & Suite 203 Cleanliness
  // =========================================================================
  {
    const day1 = makeCleanColonyState(1, 500301);
    const beforeDay1 = JSON.stringify(day1);
    const resolvedDay1 = resolveLiveOffworldVisualState(day1);
    check(resolvedDay1 === null, 'resolveLiveOffworldVisualState returns null on Day 1 empty colony');
    check(JSON.stringify(day1) === beforeDay1, 'resolveLiveOffworldVisualState performs 0 mutation on Day 1');

    const fxRec = createRecordingCanvas();
    const cam = { x: day1.landing.x * TILE_SIZE, y: day1.landing.y * TILE_SIZE, zoom: 1.0 };
    drawLiveOffworldExpansionFx(fxRec.ctx, day1, cam, 14.2, false, false);
    check(
      fxRec.ops.length === 0 && fxRec.saveCount === 0 && fxRec.restoreCount === 0,
      `drawLiveOffworldExpansionFx emits 0 canvas ops on Day 1 empty colony (got ${fxRec.ops.length})`
    );
    check(hasNoSuite203Hex(fxRec), 'Day 1 empty no-op has 0 Suite 203 guarded hexes');

    // Initialized-but-empty offworld state on Day 12 (0 colonies, 0 worlds ascended, 0 fuel) is also zero-cost no-op
    const emptyOffworldState = makeCleanColonyState(12, 500302);
    const emptyCore = createOffworldMigrationState(500302, 12);
    (emptyOffworldState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      offworld: { v: 1, d: 12, p: JSON.parse(serializeOffworldMigration(emptyCore)) },
    };
    const emptyOffRec = createRecordingCanvas();
    check(
      resolveLiveOffworldVisualState(emptyOffworldState) === null,
      'Initialized-but-empty livingExpansion.offworld resolves to null'
    );
    drawLiveOffworldExpansionFx(emptyOffRec.ctx, emptyOffworldState, cam, 5.0, false, false);
    check(
      emptyOffRec.ops.length === 0,
      'drawLiveOffworldExpansionFx emits 0 ops when offworld has 0 colonies, 0 worlds ascended & no beacon'
    );

    // Bare grav_pad alone (like Suite 330) without offworld/gravship/fuel must stay null
    const barePadState = makeCleanColonyState(18, 500303);
    placeStructure(barePadState, barePadState.landing.x, barePadState.landing.y, 'grav_pad');
    markGridDirty(barePadState);
    check(
      resolveLiveOffworldVisualState(barePadState) === null,
      'Bare grav_pad without offworld/gravship/fuel resolves to null (preserves Suite 330)'
    );

    // Full renderGame on Day 1 empty colony stays Suite 203 clean & byte-for-byte deterministic
    const d1A = createRecordingCanvas();
    const d1B = createRecordingCanvas();
    renderGame(d1A.ctx, 960, 640, day1, cam, [], { category: 'select' }, null);
    renderGame(d1B.ctx, 960, 640, day1, cam, [], { category: 'select' }, null);
    check(
      d1A.nanCount === 0 && d1A.saveCount === d1A.restoreCount && hasNoSuite203Hex(d1A),
      'Day 1 renderGame has 0 NaN, balanced save/restore & 0 Suite 203 guarded hex colors'
    );
    check(
      d1A.ops.join('|') === d1B.ops.join('|'),
      'Day 1 renderGame maintains byte-for-byte deterministic parity'
    );
  }

  // =========================================================================
  // 2. Pure Read-Only resolveLiveOffworldVisualState Across Storage Formats
  // =========================================================================
  {
    const offCore = buildPopulatedOffworldCore(500310);
    const compactJson = serializeOffworldMigration(offCore);
    const compactObj = JSON.parse(compactJson) as Record<string, unknown>;

    // (a) Full OffworldMigrationState under state.livingExpansion.offworld
    const stFull = makeCleanColonyState(23, 500311);
    const cx = stFull.landing.x;
    const cy = stFull.landing.y;
    placeCompleteModularStarship(stFull, cx + 4, cy - 3);
    placeStructure(stFull, cx - 3, cy - 2, 'dream_dome');
    stFull.resources.chemfuel = 240;
    stFull.resources.meal = 70;
    (stFull as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      offworld: offCore,
    };
    markGridDirty(stFull);
    const snapFull = JSON.stringify(stFull);
    const visFull = resolveLiveOffworldVisualState(stFull);
    check(visFull !== null, 'resolveLiveOffworldVisualState resolves populated livingExpansion.offworld');
    check(JSON.stringify(stFull) === snapFull, 'resolveLiveOffworldVisualState performs 0 mutation on full state');
    check(visFull?.worldsAscended === 2, `Full state reports worldsAscended=2 (got ${visFull?.worldsAscended})`);
    check(visFull?.worldNumber === 3, `Full state reports worldNumber=3 (got ${visFull?.worldNumber})`);
    check(visFull?.daughterColonies.length === 3, 'Full state resolves all 3 active Daughter Colonies');
    check(visFull?.convoys.length === 3, 'Full state resolves 3 arriving convoys/skimmers');
    check(
      visFull?.convoys.some((c) => c.specialization === 'mining_outpost' && c.underRaid) === true,
      'Mining outpost convoy resolves active frontier raid flag'
    );
    check(
      visFull?.convoys.some((c) => c.specialization === 'agrarian_breadbasket' && c.tier === 2) === true,
      'Agrarian breadbasket convoy resolves Tier 2 upgrade'
    );
    check(
      visFull?.convoys.some(
        (c) => c.specialization === 'xeno_research_citadel' && c.isAntiGravSkimmer
      ) === true,
      'Xeno-Research outpost convoy automatically uses Anti-Grav Cargo Skimmer mode'
    );
    check(
      visFull?.launchBeacon !== null &&
        visFull?.launchBeacon?.ready === true &&
        visFull?.launchBeacon?.anchorKind === 'ship_reactor' &&
        visFull?.launchBeacon?.anchorX === cx + 4 &&
        visFull?.launchBeacon?.anchorY === cy - 3 &&
        visFull?.launchBeacon?.vesselMode === 'modular_starship',
      'Launch beacon anchors directly above built ship_reactor when Modular Starship + fuel are ready'
    );
    check(
      visFull?.legacyCrest !== null &&
        visFull?.legacyCrest?.worldsAscended === 2 &&
        visFull?.legacyCrest?.totalLegacyPrestige === offCore.totalLegacyPrestige,
      'Interstellar Legacy Crest activates when worldsAscended >= 1 with accurate prestige'
    );

    // (b) Compact serialized JSON string under livingExpansion.offworld
    const stJson = makeCleanColonyState(23, 500312);
    placeStructure(stJson, cx + 2, cy - 2, 'grav_pad');
    stJson.resources.chemfuel = 280;
    stJson.resources.meal = 80;
    (stJson as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      offworld: compactJson,
      alienAscension: {
        v: 1,
        d: 23,
        p: { v: 1, s: 500312, d: 23, tr: [1, 0, 1] },
      },
    };
    const visJson = resolveLiveOffworldVisualState(stJson);
    check(
      visJson !== null &&
        visJson.worldsAscended === 2 &&
        visJson.daughterColonies.length === 3 &&
        visJson.launchBeacon?.anchorKind === 'grav_pad' &&
        visJson.launchBeacon?.vesselMode === 'xeno_drive_gravship',
      'Compact JSON string + Xeno-Drive Gravship resolves 3 convoys, worldsAscended=2 & grav_pad beacon'
    );
    check(
      visJson?.convoys.every((c) => c.isAntiGravSkimmer) === true,
      'Built grav_pad / anti_grav_skimmer upgrades colony convoys to Anti-Grav Cargo Skimmers'
    );

    // (c) Wrapped compact save envelope { v, d, p } under legacy top-level mirror `wave50Offworld`
    const stMirror = makeCleanColonyState(20, 500313);
    (stMirror as unknown as Record<string, unknown>).wave50Offworld = {
      v: 1,
      d: 20,
      p: compactObj,
    };
    const visMirror = resolveLiveOffworldVisualState(stMirror);
    check(
      visMirror !== null &&
        visMirror.worldsAscended === 2 &&
        visMirror.daughterColonies.length === 3 &&
        visMirror.launchBeacon?.recentlyAscended === true,
      'Legacy mirror wave50Offworld envelope resolves recentlyAscended beacon (day 20 vs launchDay 18)'
    );

    // (d) Dual-fleet beacon when both Modular Starship & Xeno-Drive Gravship exist
    const stDual = makeCleanColonyState(25, 500314);
    placeCompleteModularStarship(stDual, cx + 3, cy - 2);
    placeStructure(stDual, cx - 3, cy - 2, 'grav_pad');
    stDual.resources.chemfuel = 300;
    stDual.resources.meal = 80;
    (stDual as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      alienAscension: { builtTransports: { anti_grav_skimmer: 1, xeno_drive_gravship: 1 } },
    };
    const visDual = resolveLiveOffworldVisualState(stDual);
    check(
      visDual?.launchBeacon?.ready === true &&
        visDual?.launchBeacon?.vesselMode === 'dual_fleet' &&
        visDual?.launchBeacon?.anchorKind === 'ship_reactor',
      'Dual-fleet colony resolves vesselMode=dual_fleet anchored on ship_reactor'
    );
    check(
      visDual?.legacyCrest === null && visDual?.worldsAscended === 0,
      'Colony with ready dual-fleet but 0 ascensions keeps legacyCrest null'
    );

    // (e) Anchor finiteness, in-bounds & mutual separation across 3 convoys + beacon + legacy crest
    if (visFull && visFull.launchBeacon && visFull.legacyCrest) {
      for (const c of visFull.convoys) {
        check(
          Number.isFinite(c.anchorX) &&
            Number.isFinite(c.anchorY) &&
            c.anchorX >= 2 &&
            c.anchorX <= stFull.width - 3 &&
            c.anchorY >= 2 &&
            c.anchorY <= stFull.height - 3,
          `Convoy ${c.id} anchor (${c.anchorX}, ${c.anchorY}) stays finite & inside colony map bounds`
        );
      }
      const d01 = Math.hypot(
        visFull.convoys[0].anchorX - visFull.convoys[1].anchorX,
        visFull.convoys[0].anchorY - visFull.convoys[1].anchorY
      );
      const d02 = Math.hypot(
        visFull.convoys[0].anchorX - visFull.convoys[2].anchorX,
        visFull.convoys[0].anchorY - visFull.convoys[2].anchorY
      );
      const d12 = Math.hypot(
        visFull.convoys[1].anchorX - visFull.convoys[2].anchorX,
        visFull.convoys[1].anchorY - visFull.convoys[2].anchorY
      );
      check(
        d01 >= 1.5 && d02 >= 1.5 && d12 >= 1.5,
        'All 3 Daughter Colony supply convoys occupy distinct non-overlapping staging slots'
      );
      const dCrestBeacon = Math.hypot(
        visFull.legacyCrest.anchorX - visFull.launchBeacon.anchorX,
        visFull.legacyCrest.anchorY - visFull.launchBeacon.anchorY
      );
      check(
        dCrestBeacon >= 1.4,
        `Legacy Star Crest and Star-Launch Beacon maintain clean plaza separation (${dCrestBeacon.toFixed(2)} tiles)`
      );
    }

    // (f) Active shipLaunch countdown & all 4 exoplanet display names (0 snake_case)
    const exoChecks: ReadonlyArray<readonly [string, string]> = [
      ['verdant_gaia', 'Verdant Gaia-IV'],
      ['crystalline_forge', 'Crystalline Forge-IX'],
      ['archon_relic_world', 'Archon Prime'],
      ['crimson_frontier', 'Crimson Frontier'],
    ];
    for (const [exoId, expectedName] of exoChecks) {
      const stExo = makeCleanColonyState(26, 500315);
      stExo.shipLaunch = { active: true, progress: 42, nextWaveAt: 999, wavesSpawned: 1 };
      (stExo as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
        offworld: { targetExoplanet: exoId, launchReady: true },
      };
      const visExo = resolveLiveOffworldVisualState(stExo);
      check(
        visExo?.launchBeacon?.activeCountdown === true &&
          visExo?.launchBeacon?.targetExoplanetName === expectedName &&
          !visExo.launchBeacon.targetExoplanetName.includes('_'),
        `Target exoplanet ${exoId} resolves to clean display name "${expectedName}" with activeCountdown=true`
      );
    }

    // (g) Resilience against malformed / garbage offworld payloads (never throws, returns null)
    const malformedPayloads: readonly unknown[] = ['{broken json', '', 42, [], { v: 1, p: '{bad' }];
    for (let i = 0; i < malformedPayloads.length; i++) {
      const stBad = makeCleanColonyState(14, 500316 + i);
      (stBad as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
        offworld: malformedPayloads[i],
      };
      check(
        resolveLiveOffworldVisualState(stBad) === null,
        `Malformed offworld payload #${i + 1} safely returns null without throwing`
      );
    }
  }

  // =========================================================================
  // 3. Standalone drawDaughterColonyConvoy25d (All 3 Specializations & Modes)
  // =========================================================================
  {
    check(
      WAVE50_DAUGHTER_SPECIALIZATIONS.length === 3 &&
        WAVE50_DAUGHTER_SPECIALIZATIONS.includes('mining_outpost') &&
        WAVE50_DAUGHTER_SPECIALIZATIONS.includes('agrarian_breadbasket') &&
        WAVE50_DAUGHTER_SPECIALIZATIONS.includes('xeno_research_citadel'),
      'WAVE50_DAUGHTER_SPECIALIZATIONS exports all 3 Daughter Colony specializations'
    );

    const specSigs: string[] = [];
    for (const spec of WAVE50_DAUGHTER_SPECIALIZATIONS) {
      const recA = createRecordingCanvas();
      const recB = createRecordingCanvas();
      const recAnim = createRecordingCanvas();
      const recLow = createRecordingCanvas();
      const recRm1 = createRecordingCanvas();
      const recRm2 = createRecordingCanvas();

      const mode = spec === 'xeno_research_citadel' ? 'skimmer' : 'wagon';
      drawDaughterColonyConvoy25d(recA.ctx, 220, 180, {
        specialization: spec,
        tier: 2,
        vehicleMode: mode,
        time: 2.4,
        phaseOffset: 0.5,
      });
      drawDaughterColonyConvoy25d(recB.ctx, 220, 180, {
        specialization: spec,
        tier: 2,
        vehicleMode: mode,
        time: 2.4,
        phaseOffset: 0.5,
      });
      drawDaughterColonyConvoy25d(recAnim.ctx, 220, 180, {
        specialization: spec,
        tier: 2,
        vehicleMode: mode,
        time: 6.1,
        phaseOffset: 0.5,
      });
      drawDaughterColonyConvoy25d(recLow.ctx, 220, 180, {
        specialization: spec,
        tier: 2,
        vehicleMode: mode,
        time: 2.4,
        phaseOffset: 0.5,
        lowPerf: true,
      });
      drawDaughterColonyConvoy25d(recRm1.ctx, 220, 180, {
        specialization: spec,
        tier: 2,
        vehicleMode: mode,
        time: 1.5,
        reducedMotion: true,
      });
      drawDaughterColonyConvoy25d(recRm2.ctx, 220, 180, {
        specialization: spec,
        tier: 2,
        vehicleMode: mode,
        time: 11.9,
        reducedMotion: true,
      });

      check(
        recA.ops.length >= 60 && recA.nanCount === 0 && recA.saveCount === recA.restoreCount,
        `Convoy (${spec}) draws rich volumetric geometry with 0 NaN & balanced save/restore (${recA.ops.length} ops)`
      );
      check(hasNoSuite203Hex(recA), `Convoy (${spec}) has 0 Suite 203 guarded hex colors`);
      check(
        recA.ops.join('|') === recB.ops.join('|'),
        `Convoy (${spec}) has byte-for-byte deterministic parity`
      );
      check(
        recA.ops.join('|') !== recAnim.ops.join('|'),
        `Convoy (${spec}) animates wheels/hover/pennant across frames`
      );
      check(
        recLow.ops.length < recA.ops.length &&
          recLow.radialGradients === 0 &&
          recLow.nanCount === 0 &&
          recLow.saveCount === recLow.restoreCount,
        `Convoy (${spec}) lowPerf culls radial blooms & trims draw ops (${recLow.ops.length} < ${recA.ops.length})`
      );
      check(
        recRm1.ops.join('|') === recRm2.ops.join('|'),
        `Convoy (${spec}) reducedMotion is strictly frame-invariant`
      );

      // Specialization banner palette signature verification
      if (spec === 'mining_outpost') {
        check(
          recA.fillStyles.has('#f59e0b') && recA.fillStyles.has('#94a3b8'),
          'Mining Outpost convoy displays amber-steel banner & crates (#f59e0b, #94a3b8)'
        );
      } else if (spec === 'agrarian_breadbasket') {
        check(
          recA.fillStyles.has('#10b981') && recA.fillStyles.has('#facc15'),
          'Agrarian Breadbasket convoy displays emerald-gold banner & grain crates (#10b981, #facc15)'
        );
      } else {
        check(
          recA.fillStyles.has('#22d3ee') && recA.fillStyles.has('#8b5cf6'),
          'Xeno-Research Outpost skimmer displays cyan-violet banner & pods (#22d3ee, #8b5cf6)'
        );
      }
      specSigs.push([...recA.fillStyles].sort().join(','));
    }

    check(
      new Set(specSigs).size === 3,
      'All 3 Daughter Colony specialization convoys render visually distinct color palettes'
    );

    // Wagon vs Skimmer, Tier 1 vs Tier 3, Under-Raid distress glint, Facing -1, NaN guard
    const wagonRec = createRecordingCanvas();
    const skimmerRec = createRecordingCanvas();
    const tier1Rec = createRecordingCanvas();
    const tier3Rec = createRecordingCanvas();
    const raidRec = createRecordingCanvas();
    const nanRec = createRecordingCanvas();

    drawDaughterColonyConvoy25d(wagonRec.ctx, 160, 160, {
      specialization: 'mining_outpost',
      vehicleMode: 'wagon',
      tier: 1,
      time: 3.0,
    });
    drawDaughterColonyConvoy25d(skimmerRec.ctx, 160, 160, {
      specialization: 'mining_outpost',
      vehicleMode: 'skimmer',
      tier: 1,
      time: 3.0,
    });
    drawDaughterColonyConvoy25d(tier1Rec.ctx, 160, 160, {
      specialization: 'agrarian_breadbasket',
      vehicleMode: 'wagon',
      tier: 1,
      time: 2.0,
    });
    drawDaughterColonyConvoy25d(tier3Rec.ctx, 160, 160, {
      specialization: 'agrarian_breadbasket',
      vehicleMode: 'wagon',
      tier: 3,
      facing: -1,
      time: 2.0,
    });
    drawDaughterColonyConvoy25d(raidRec.ctx, 160, 160, {
      specialization: 'mining_outpost',
      vehicleMode: 'wagon',
      tier: 2,
      underRaid: true,
      time: 2.0,
    });
    drawDaughterColonyConvoy25d(nanRec.ctx, Number.NaN, Number.POSITIVE_INFINITY, {
      specialization: 'mining_outpost',
    });

    check(
      wagonRec.ops.join('|') !== skimmerRec.ops.join('|') && skimmerRec.fillStyles.has('#22d3ee'),
      'Wagon mode and Anti-Grav Cargo Skimmer mode render distinct locomotion geometry'
    );
    check(
      tier3Rec.ops.length > tier1Rec.ops.length && tier3Rec.nanCount === 0,
      `Tier 3 convoy loads extra shaded supply crates (${tier3Rec.ops.length} > ${tier1Rec.ops.length})`
    );
    check(
      raidRec.strokeStyles.has('#f97316') && raidRec.fillStyles.has('#fbbf24') && hasNoSuite203Hex(raidRec),
      'Under-raid convoy renders amber-orange distress beacon while staying Suite 203 clean'
    );
    check(
      nanRec.ops.length === 0 && nanRec.nanCount === 0 && nanRec.saveCount === nanRec.restoreCount,
      'drawDaughterColonyConvoy25d safely skips NaN/Infinity coordinates with 0 ops'
    );
  }

  // =========================================================================
  // 4. Standalone drawExoplanetStarLaunchBeacon25d
  // =========================================================================
  {
    const bA = createRecordingCanvas();
    const bB = createRecordingCanvas();
    const bAnim = createRecordingCanvas();
    const bXeno = createRecordingCanvas();
    const bAscended = createRecordingCanvas();
    const bCountdown = createRecordingCanvas();
    const bLow = createRecordingCanvas();
    const bRm1 = createRecordingCanvas();
    const bRm2 = createRecordingCanvas();
    const bNan = createRecordingCanvas();

    drawExoplanetStarLaunchBeacon25d(bA.ctx, 320, 220, {
      ready: true,
      vesselMode: 'modular_starship',
      time: 1.8,
    });
    drawExoplanetStarLaunchBeacon25d(bB.ctx, 320, 220, {
      ready: true,
      vesselMode: 'modular_starship',
      time: 1.8,
    });
    drawExoplanetStarLaunchBeacon25d(bAnim.ctx, 320, 220, {
      ready: true,
      vesselMode: 'modular_starship',
      time: 4.9,
    });
    drawExoplanetStarLaunchBeacon25d(bXeno.ctx, 320, 220, {
      ready: true,
      vesselMode: 'dual_fleet',
      time: 1.8,
    });
    drawExoplanetStarLaunchBeacon25d(bAscended.ctx, 320, 220, {
      ready: false,
      recentlyAscended: true,
      vesselMode: 'xeno_drive_gravship',
      time: 1.8,
    });
    drawExoplanetStarLaunchBeacon25d(bCountdown.ctx, 320, 220, {
      ready: true,
      activeCountdown: true,
      vesselMode: 'modular_starship',
      time: 1.8,
    });
    drawExoplanetStarLaunchBeacon25d(bLow.ctx, 320, 220, {
      ready: true,
      vesselMode: 'modular_starship',
      time: 1.8,
      lowPerf: true,
    });
    drawExoplanetStarLaunchBeacon25d(bRm1.ctx, 320, 220, {
      ready: true,
      vesselMode: 'modular_starship',
      time: 0.7,
      reducedMotion: true,
    });
    drawExoplanetStarLaunchBeacon25d(bRm2.ctx, 320, 220, {
      ready: true,
      vesselMode: 'modular_starship',
      time: 14.3,
      reducedMotion: true,
    });
    drawExoplanetStarLaunchBeacon25d(bNan.ctx, Number.NaN, 120);

    check(
      bA.ops.length >= 65 && bA.nanCount === 0 && bA.saveCount === bA.restoreCount,
      `Star-Launch Beacon draws orbital telemetry arc & projection rings cleanly (${bA.ops.length} ops)`
    );
    check(
      bA.strokeStyles.has('#22d3ee') && bA.strokeStyles.has('#fbbf24') && bA.strokeStyles.has('#38bdf8'),
      'Star-Launch Beacon displays cyan-gold telemetry arcs & emitter rings (#22d3ee, #fbbf24, #38bdf8)'
    );
    check(
      hasNoSuite203Hex(bA) &&
        hasNoSuite203Hex(bXeno) &&
        hasNoSuite203Hex(bAscended) &&
        hasNoSuite203Hex(bCountdown),
      'Star-Launch Beacon variants have 0 Suite 203 guarded hexes'
    );
    check(bA.ops.join('|') === bB.ops.join('|'), 'Star-Launch Beacon has byte-for-byte deterministic parity');
    check(bA.ops.join('|') !== bAnim.ops.join('|'), 'Star-Launch Beacon animates ascension rings & telemetry probe');
    check(
      bXeno.strokeStyles.has('#a78bfa') && bXeno.ops.length > bA.ops.length,
      'Dual-fleet / Xeno-Drive Gravship beacon renders secondary violet harmonic orbital arc'
    );
    check(
      bAscended.ops.length > bA.ops.length && bAscended.fillStyles.has('#fbbf24'),
      'Recently-ascended beacon renders golden starburst crown rays'
    );
    check(
      bCountdown.ops.length > bA.ops.length && bCountdown.nanCount === 0 && bCountdown.saveCount === bCountdown.restoreCount,
      'Active launch countdown beacon intensifies telemetry spire & crown rays cleanly'
    );
    check(
      bLow.ops.length < bA.ops.length &&
        bLow.radialGradients === 0 &&
        bLow.linearGradients === 0 &&
        bLow.nanCount === 0 &&
        bLow.saveCount === bLow.restoreCount,
      `Star-Launch Beacon lowPerf culls gradients, corona & motes (${bLow.ops.length} < ${bA.ops.length})`
    );
    check(bRm1.ops.join('|') === bRm2.ops.join('|'), 'Star-Launch Beacon reducedMotion is frame-invariant');
    check(bNan.ops.length === 0 && bNan.nanCount === 0, 'Star-Launch Beacon guards non-finite coordinates');
  }

  // =========================================================================
  // 5. Standalone drawInterstellarLegacyCrest25d
  // =========================================================================
  {
    const c1A = createRecordingCanvas();
    const c1B = createRecordingCanvas();
    const c1Anim = createRecordingCanvas();
    const c3 = createRecordingCanvas();
    const c5 = createRecordingCanvas();
    const c12 = createRecordingCanvas();
    const c14 = createRecordingCanvas();
    const cLow = createRecordingCanvas();
    const cRm1 = createRecordingCanvas();
    const cRm2 = createRecordingCanvas();
    const cNan = createRecordingCanvas();

    drawInterstellarLegacyCrest25d(c1A.ctx, 420, 260, {
      worldsAscended: 1,
      alliedPartners: 0,
      time: 2.2,
    });
    drawInterstellarLegacyCrest25d(c1B.ctx, 420, 260, {
      worldsAscended: 1,
      alliedPartners: 0,
      time: 2.2,
    });
    drawInterstellarLegacyCrest25d(c1Anim.ctx, 420, 260, {
      worldsAscended: 1,
      alliedPartners: 0,
      time: 7.4,
    });
    drawInterstellarLegacyCrest25d(c3.ctx, 420, 260, {
      worldsAscended: 3,
      alliedPartners: 0,
      time: 2.2,
    });
    drawInterstellarLegacyCrest25d(c5.ctx, 420, 260, {
      worldsAscended: 5,
      alliedPartners: 3,
      time: 2.2,
    });
    drawInterstellarLegacyCrest25d(c12.ctx, 420, 260, {
      worldsAscended: 12,
      alliedPartners: 4,
      time: 2.2,
    });
    drawInterstellarLegacyCrest25d(c14.ctx, 420, 260, {
      worldsAscended: 14,
      alliedPartners: 4,
      time: 2.2,
    });
    drawInterstellarLegacyCrest25d(cLow.ctx, 420, 260, {
      worldsAscended: 5,
      alliedPartners: 3,
      time: 2.2,
      lowPerf: true,
    });
    drawInterstellarLegacyCrest25d(cRm1.ctx, 420, 260, {
      worldsAscended: 3,
      time: 1.0,
      reducedMotion: true,
    });
    drawInterstellarLegacyCrest25d(cRm2.ctx, 420, 260, {
      worldsAscended: 3,
      time: 18.5,
      reducedMotion: true,
    });
    drawInterstellarLegacyCrest25d(cNan.ctx, 100, Number.NaN, { worldsAscended: 2 });

    check(
      c1A.ops.length >= 65 && c1A.nanCount === 0 && c1A.saveCount === c1A.restoreCount,
      `Interstellar Legacy Crest renders civic dais, star monument & pip cleanly (${c1A.ops.length} ops)`
    );
    check(
      c1A.fillStyles.has('#f59e0b') &&
        c1A.fillStyles.has('#fde68a') &&
        c1A.fillStyles.has('#fef08a') &&
        c1A.fillStyles.has('#38bdf8'),
      'Interstellar Legacy Crest renders golden star crest & orbital star pips (#f59e0b, #fde68a, #fef08a, #38bdf8)'
    );
    check(
      hasNoSuite203Hex(c1A) &&
        hasNoSuite203Hex(c3) &&
        hasNoSuite203Hex(c5) &&
        hasNoSuite203Hex(c12) &&
        hasNoSuite203Hex(c14),
      'Interstellar Legacy Crest variants have 0 Suite 203 guarded hexes'
    );
    check(c1A.ops.join('|') === c1B.ops.join('|'), 'Interstellar Legacy Crest has byte-for-byte deterministic parity');
    check(c1A.ops.join('|') !== c1Anim.ops.join('|'), 'Interstellar Legacy Crest animates orbital star pips & hover');
    check(
      c3.ops.length > c1A.ops.length && c5.ops.length > c3.ops.length && c12.ops.length > c5.ops.length,
      `Orbital star pips scale monotonically across 1 -> 3 -> 5 -> 12 worlds (${c1A.ops.length} < ${c3.ops.length} < ${c5.ops.length} < ${c12.ops.length})`
    );
    check(
      c5.fillStyles.has('#34d399'),
      'Allied Star-Federation partners render emerald-cyan apron pips on civic dais'
    );
    check(
      c14.ops.length > c12.ops.length && c14.strokeStyles.has('#fef08a') && c14.nanCount === 0,
      '14 colonized worlds caps orbital pips at 12 & adds veteran empire crown ring'
    );
    check(
      cLow.ops.length < c5.ops.length &&
        cLow.radialGradients === 0 &&
        cLow.nanCount === 0 &&
        cLow.saveCount === cLow.restoreCount,
      `Interstellar Legacy Crest lowPerf culls aura bloom & pip halos (${cLow.ops.length} < ${c5.ops.length})`
    );
    check(cRm1.ops.join('|') === cRm2.ops.join('|'), 'Interstellar Legacy Crest reducedMotion is frame-invariant');
    check(cNan.ops.length === 0 && cNan.nanCount === 0, 'Interstellar Legacy Crest guards non-finite coordinates');
  }

  // =========================================================================
  // 6. Camera Culling & End-to-End Full renderGame Integration
  // =========================================================================
  {
    const baseState = makeCleanColonyState(23, 500320);
    const liveState = makeCleanColonyState(23, 500320);
    const cx = liveState.landing.x;
    const cy = liveState.landing.y;

    placeCompleteModularStarship(baseState, cx + 4, cy - 3);
    placeStructure(baseState, cx - 3, cy - 2, 'dream_dome');
    markGridDirty(baseState);

    placeCompleteModularStarship(liveState, cx + 4, cy - 3);
    placeStructure(liveState, cx - 3, cy - 2, 'dream_dome');
    placeStructure(liveState, cx - 5, cy + 1, 'grav_pad');
    liveState.resources.chemfuel = 260;
    liveState.resources.meal = 80;
    const offCore = buildPopulatedOffworldCore(500320);
    (liveState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      offworld: { v: 1, d: 23, p: JSON.parse(serializeOffworldMigration(offCore)) },
      alienAscension: {
        v: 1,
        d: 23,
        p: { v: 1, s: 500320, d: 23, tr: [1, 0, 1] },
      },
    };
    liveState.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
    markGridDirty(liveState);

    const lowState = structuredClone(liveState);
    lowState.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
    markGridDirty(lowState);

    const rmStateA = structuredClone(liveState);
    rmStateA.hudPrefs = { reducedMotion: true, lowPerf: false, noShake: true };
    rmStateA.gameTime = 120.25;
    markGridDirty(rmStateA);

    const rmStateB = structuredClone(rmStateA);
    rmStateB.gameTime = 987.75;
    markGridDirty(rmStateB);

    const cam = { x: cx * TILE_SIZE, y: cy * TILE_SIZE, zoom: 1.0 };

    // Camera culling check directly on drawLiveOffworldExpansionFx (Camera, tile bounds & undefined fallback)
    const inViewRec = createRecordingCanvas();
    const fallbackCamRec = createRecordingCanvas();
    const outViewBoundsRec = createRecordingCanvas();
    const outViewCamRec = createRecordingCanvas();
    drawLiveOffworldExpansionFx(inViewRec.ctx, liveState, cam, 3.5, false, false);
    drawLiveOffworldExpansionFx(fallbackCamRec.ctx, liveState, undefined, 3.5, false, false);
    drawLiveOffworldExpansionFx(
      outViewBoundsRec.ctx,
      liveState,
      { minX: 90, maxX: 100, minY: 90, maxY: 100 },
      3.5,
      false,
      false
    );
    drawLiveOffworldExpansionFx(
      outViewCamRec.ctx,
      liveState,
      { x: 9000, y: 9000, zoom: 2.0 },
      3.5,
      false,
      false
    );

    check(
      inViewRec.ops.length > 320 &&
        inViewRec.nanCount === 0 &&
        inViewRec.saveCount === inViewRec.restoreCount &&
        hasNoSuite203Hex(inViewRec),
      `drawLiveOffworldExpansionFx renders all 3 convoys + star-launch beacon + legacy crest in-view (${inViewRec.ops.length} ops)`
    );
    check(
      fallbackCamRec.ops.length === inViewRec.ops.length && fallbackCamRec.nanCount === 0,
      'drawLiveOffworldExpansionFx handles omitted camera argument safely via map bounds'
    );
    check(
      outViewBoundsRec.ops.length === 0 && outViewCamRec.ops.length === 0,
      'drawLiveOffworldExpansionFx culls all sprites to 0 ops when outside camera bounds'
    );

    // Full renderGame verification with runtime RNG guard & zero mutation check
    const beforeLiveJson = JSON.stringify(liveState);
    const origRng = Math.random;
    let rngCalls = 0;
    Math.random = () => {
      rngCalls++;
      return 0.5;
    };

    try {
      const baseRec = createRecordingCanvas();
      const liveA = createRecordingCanvas();
      const liveB = createRecordingCanvas();
      const liveLow = createRecordingCanvas();
      const liveRm1 = createRecordingCanvas();
      const liveRm2 = createRecordingCanvas();

      renderGame(baseRec.ctx, 960, 640, baseState, cam, [], { category: 'select' }, null);
      renderGame(liveA.ctx, 960, 640, liveState, cam, [], { category: 'select' }, null);
      renderGame(liveB.ctx, 960, 640, liveState, cam, [], { category: 'select' }, null);
      renderGame(liveLow.ctx, 960, 640, lowState, cam, [], { category: 'select' }, null);
      renderGame(liveRm1.ctx, 960, 640, rmStateA, cam, [], { category: 'select' }, null);
      renderGame(liveRm2.ctx, 960, 640, rmStateB, cam, [], { category: 'select' }, null);

      check(
        liveA.ops.length > baseRec.ops.length + 300,
        `Full renderGame renders all Wave 50 offworld FX (+${liveA.ops.length - baseRec.ops.length} ops over baseline)`
      );
      check(
        liveA.ops.join('|') === liveB.ops.join('|'),
        `Full renderGame maintains exact byte-for-byte deterministic parity (${liveA.ops.length} ops)`
      );
      check(
        liveA.nanCount === 0 && liveA.saveCount === liveA.restoreCount && hasNoSuite203Hex(liveA),
        'Full renderGame has 0 NaN, balanced save/restore & 0 Suite 203 guarded hex colors'
      );
      check(
        liveLow.ops.length < liveA.ops.length &&
          liveLow.nanCount === 0 &&
          liveLow.saveCount === liveLow.restoreCount,
        `Full renderGame lowPerf reduces draw ops cleanly (${liveLow.ops.length} < ${liveA.ops.length})`
      );
      check(
        liveRm1.ops.join('|') === liveRm2.ops.join('|') &&
          liveRm1.nanCount === 0 &&
          liveRm1.saveCount === liveRm1.restoreCount,
        'Full renderGame reducedMotion keeps offworld FX strictly frame-invariant across gameTime ticks'
      );
    } finally {
      Math.random = origRng;
    }

    check(rngCalls === 0, `0 runtime RNG calls during full Wave 50 renderGame (got ${rngCalls})`);
    check(
      JSON.stringify(liveState) === beforeLiveJson,
      'Full renderGame with active Wave 50 offworld FX performs 0 state mutation'
    );
  }

  // =========================================================================
  // 7. Strict Renderer Source Hygiene Audit (path.resolve, ZERO URL path helpers)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const rendererSrc = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w50Marker = '// Wave 50 Track 3: 2.5D Daughter Colony Supply Convoys, Orbital Star-Launch';
    const w50Idx = rendererSrc.indexOf(w50Marker);
    const w50Slice = w50Idx > 0 ? rendererSrc.slice(w50Idx) : '';
    const w50Lower = w50Slice.toLowerCase();

    check(w50Idx > 0, 'Wave 50 Track 3 section marker present in src/game/renderer.ts');
    check(!rendererSrc.includes(forbiddenRng), 'src/game/renderer.ts has 0 occurrences of forbidden RNG call');
    check(
      !rendererSrc.includes(forbiddenBridge),
      'src/game/renderer.ts has 0 occurrences of forbidden bridge token'
    );
    check(
      !w50Lower.includes(SUITE_203_GUARDED[0]) &&
        !w50Lower.includes(SUITE_203_GUARDED[1]) &&
        !w50Lower.includes(SUITE_203_GUARDED[2]),
      'Wave 50 Track 3 renderer section has 0 Suite 203 guarded hex colors'
    );

    const selfPath = resolve(process.cwd(), 'tests/wave50RendererOffworldFx.test.ts');
    const selfSrc = readFileSync(selfPath, 'utf8');
    const forbiddenUrlHelper = 'fileURL' + 'ToPath';
    check(
      !selfSrc.includes(forbiddenUrlHelper),
      'tests/wave50RendererOffworldFx.test.ts uses path.resolve(process.cwd(), ...) with 0 URL path helpers'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 50 Track 3 2.5D Daughter Colony Convoys, Star-Launch Beacon & Interstellar Legacy Crest: ${assertions}/${assertions} assertions passed (0 NaN, balanced save/restore, Day-1 no-op, camera culling, lowPerf, reducedMotion, deterministic parity, Suite 203 clean).`
    : `Wave 50 Track 3 2.5D Daughter Colony Convoys, Star-Launch Beacon & Interstellar Legacy Crest: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 4).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave50RendererOffworldFx') ||
    process.argv[1].includes('w50_renderer'));

if (isDirectRun) {
  const res = runWave50RendererOffworldFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
