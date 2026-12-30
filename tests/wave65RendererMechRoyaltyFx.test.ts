import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  computeWave65MechClusterAnchor,
  drawImperialNobleCrown25d,
  drawLiveWave65MechRoyaltyFx,
  drawMechanoidClusterEncampment25d,
  drawMechanoidClusterStructure25d,
  drawMechanoidUnit25d,
  drawNeuralHeatWarningRing25d,
  drawPsycastRippleAndMotes25d,
  drawThroneRoomMajestyRadiance25d,
  drawWave65MechClustersFx,
  drawWave65RoyaltyPsycastFx,
  extractWave65MechRoyaltyVisualState,
  renderGame,
} from '../src/game/renderer';
import {
  createMechanoidClustersState,
  fireEmpStrikeOnCluster,
  serializeMechanoidClustersForSave,
  spawnMechanoidCluster,
  type ClusterBuildingType,
  type MechanoidUnitType,
} from '../src/game/systems/rimworldMechanoidClusters';
import {
  castTacticalPsycast,
  createRimworldRoyaltyPsycastsState,
  registerRoyaltyColonist,
  serializeRoyaltyPsycastsForSave,
  type NobleRankId,
} from '../src/game/systems/rimworldRoyaltyPsycasts';
import type { GameState, Pawn } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  gradientCount: number;
  shadowBlurMax: number;
  arcCount: number;
  ellipseCount: number;
  dashCount: number;
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

const SUITE_203_GUARDED_HEXES = ['#' + 'e11d48', '#' + 'dc2626', '#' + '4338ca'] as const;
const WAVE_21_FROST_HEX = '#' + 'e0f2fe';

function hasNoSuite203Hex(rec: RecordedCanvas): boolean {
  for (const hex of SUITE_203_GUARDED_HEXES) {
    if (rec.fillStyles.has(hex) || rec.strokeStyles.has(hex)) return false;
  }
  return true;
}

function hasNoGuardedHex(rec: RecordedCanvas): boolean {
  if (!hasNoSuite203Hex(rec)) return false;
  if (rec.fillStyles.has(WAVE_21_FROST_HEX) || rec.strokeStyles.has(WAVE_21_FROST_HEX)) {
    return false;
  }
  return true;
}

function createRecordingCanvas(width = 840, height = 560): RecordedCanvas {
  const ops: string[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
  let gradientCount = 0;
  let shadowBlurMax = 0;
  let arcCount = 0;
  let ellipseCount = 0;
  let dashCount = 0;
  let nanCount = 0;
  let saveCount = 0;
  let restoreCount = 0;

  let currentFill: unknown = '#000000';
  let currentStroke: unknown = '#000000';
  let currentLineWidth = 1;
  let currentAlpha = 1;
  let currentFont = '12px sans-serif';
  let currentShadowBlur = 0;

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
    gradientCount++;
    record(kind, args);
    return {
      addColorStop: (offset: number, color: string) => {
        if (!Number.isFinite(offset)) nanCount++;
        record('stop', [offset, color]);
      },
    };
  };

  const ctxObj: Record<string, unknown> = {
    canvas: { width, height },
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
    get font() {
      return currentFont;
    },
    set font(v: string) {
      currentFont = v;
    },
    get shadowBlur() {
      return currentShadowBlur;
    },
    set shadowBlur(v: number) {
      if (!Number.isFinite(v)) nanCount++;
      currentShadowBlur = v;
      if (v > shadowBlurMax) shadowBlurMax = v;
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    imageSmoothingEnabled: true,
    save: () => {
      saveCount++;
      ops.push('save()');
    },
    restore: () => {
      restoreCount++;
      ops.push('restore()');
    },
    translate: (x: number, y: number) => record('translate', [x, y]),
    scale: (x: number, y: number) => record('scale', [x, y]),
    rotate: (a: number) => record('rotate', [a]),
    setTransform: (...args: unknown[]) => record('setTransform', args),
    beginPath: () => ops.push('beginPath()'),
    closePath: () => ops.push('closePath()'),
    moveTo: (x: number, y: number) => record('moveTo', [x, y]),
    lineTo: (x: number, y: number) => record('lineTo', [x, y]),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) =>
      record('quadraticCurveTo', [cx, cy, x, y]),
    bezierCurveTo: (c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) =>
      record('bezierCurveTo', [c1x, c1y, c2x, c2y, x, y]),
    arc: (x: number, y: number, r: number, s: number, e: number, ccw?: boolean) => {
      arcCount++;
      record('arc', [x, y, r, s, e, ccw ?? false]);
    },
    ellipse: (
      x: number,
      y: number,
      rx: number,
      ry: number,
      rot: number,
      s: number,
      e: number,
      ccw?: boolean
    ) => {
      ellipseCount++;
      record('ellipse', [x, y, rx, ry, rot, s, e, ccw ?? false]);
    },
    rect: (x: number, y: number, w: number, h: number) => record('rect', [x, y, w, h]),
    roundRect: (x: number, y: number, w: number, h: number, r: number | number[] = 0) => {
      const rad = Array.isArray(r) ? (r[0] ?? 0) : r;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(w) ||
        !Number.isFinite(h) ||
        !Number.isFinite(rad)
      ) {
        nanCount++;
      }
      record('roundRect', [x, y, w, h, rad]);
    },
    fillRect: (x: number, y: number, w: number, h: number) => record('fillRect', [x, y, w, h]),
    strokeRect: (x: number, y: number, w: number, h: number) => record('strokeRect', [x, y, w, h]),
    clearRect: (x: number, y: number, w: number, h: number) => record('clearRect', [x, y, w, h]),
    fill: () => ops.push('fill()'),
    stroke: () => ops.push('stroke()'),
    clip: () => ops.push('clip()'),
    setLineDash: (d: number[]) => {
      if (d.length > 0) dashCount++;
      record('setLineDash', [d]);
    },
    drawImage: (...args: unknown[]) => record('drawImage', args.slice(1)),
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) =>
      makeGrad('linGrad', [x0, y0, x1, y1]),
    createRadialGradient: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) =>
      makeGrad('radGrad', [x0, y0, r0, x1, y1, r1]),
    measureText: (txt: string) => ({ width: String(txt).length * 5.8 }),
    fillText: (txt: string, x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) nanCount++;
      record('fillText', [txt, x, y]);
    },
    strokeText: (txt: string, x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) nanCount++;
      record('strokeText', [txt, x, y]);
    },
  };

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    ops,
    fillStyles,
    strokeStyles,
    get gradientCount() {
      return gradientCount;
    },
    get shadowBlurMax() {
      return shadowBlurMax;
    },
    get arcCount() {
      return arcCount;
    },
    get ellipseCount() {
      return ellipseCount;
    },
    get dashCount() {
      return dashCount;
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

let activeOrigRandomForSetup: (() => number) | null = null;

function makeBaseState(seed = 650401): GameState {
  const prevRandom = Math.random;
  if (activeOrigRandomForSetup) Math.random = activeOrigRandomForSetup;
  let state: GameState;
  try {
    const crew = generateStartingCrew('crashlanded', true);
    state = createInitialGameState(
      'Wave65 Bastion',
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
  } finally {
    Math.random = prevRandom;
  }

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
      tile.cropGrowth = 0;
    }
  }

  state.groundItems = [];
  state.crashPods = [];
  state.projectiles = [];
  state.particles = [];
  state.decals = [];
  state.floatingTexts = [];
  state.relationships = {};
  state.sculptures = [];
  state.screenShake = 0;
  state.gameTime = 140.0;
  state.day = 1;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
  state.resources = {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
  };
  state.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [], tools: [] };
  state.weaponStash = {};
  state.productionQueue = { serial: 0, flour: 0, picks: 0, tools: 0, orders: [] };
  state.stockDelivery = { items: [], serial: 0 };

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const names = ['Aurelia', 'Cassian', 'Vespera', 'Torin'];
  const colonists: Pawn[] = names.map((name, idx) => {
    const cloned = structuredClone(baseColonists[idx] ?? template);
    const clonedRec = cloned as unknown as { appearance?: Record<string, unknown> };
    if (clonedRec.appearance) {
      clonedRec.appearance = {
        ...clonedRec.appearance,
        outfitStyle: 'tunic',
        shirtColor: '#334155',
        outfitColor: '#334155',
        accentColor: '#64748b',
        hairColor: '#4b3621',
        accessory: 'none',
      };
    }
    return {
      ...cloned,
      id: `col_w65_noble_${idx + 1}_id_000${idx + 1}`,
      name,
      faction: 'colony',
      shirtColor: '#334155',
      hairColor: '#4b3621',
      look: { ...(cloned.look ?? {}), top: 'scout_tunic', accessory: 'none' },
      x: Math.floor(state.landing.x) - 2 + idx * 2,
      y: Math.floor(state.landing.y),
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 92,
      rest: 92,
      joy: 86,
      mood: 88,
      targetMood: 88,
      thoughts: [],
      job: { type: 'idle', label: 'Resting', progress: 0 },
    };
  });
  state.pawns = colonists;
  markGridDirty(state);
  return state;
}

function buildRichMechanoidState() {
  let ms = createMechanoidClustersState({ seed: 6501, day: 18 });
  ms.stockpile.empShells = 4;
  ms.stockpile.components = 10;
  ms.stockpile.silver = 500;
  const spawned = spawnMechanoidCluster(ms, {
    id: 'mc-alpha-65',
    name: 'Iron Bastion Cluster',
    status: 'awakened',
    hasProximityActivator: true,
    proximityRadiusTiles: 10,
    hasCountdownActivator: true,
    countdownDaysRemaining: 2,
    distanceFromColonyTiles: 28,
    buildings: [
      'auto_mortar',
      'high_shield',
      'low_shield',
      'psychic_suppressor',
      'defoliator_ship',
      'toxic_spewer',
    ],
    units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster'],
  });
  ms = spawned.state;
  return { ms, clusterId: spawned.result.clusterId ?? 'mc-alpha-65' };
}

function buildRichRoyaltyState(state: GameState) {
  let rs = createRimworldRoyaltyPsycastsState({ seed: 6502, day: 18 });
  const colPawns = state.pawns.filter((p) => p.faction === 'colony');
  const p0 = colPawns[0];
  const p1 = colPawns[1];
  const p2 = colPawns[2];
  const p3 = colPawns[3];

  rs = registerRoyaltyColonist(rs, {
    id: p0.id,
    name: p0.name,
    title: 'count',
    honor: 40,
    psylinkLevel: 6,
    unlockedPsycasts: ['burden', 'stun', 'waterskip', 'berserk_pulse'],
    meditationFocus: 'throne',
    psyfocus: 78,
    neuralHeat: 24,
    wearingCrown: true,
    wearingPrestigeArmor: true,
    courtRooms: {
      hasThrone: true,
      hasRoyalBed: true,
      throneRoomImpressiveness: 92,
      throneRoomAreaTiles: 42,
      bedroomImpressiveness: 84,
      bedroomAreaTiles: 24,
    },
  }).state;

  // Cast an active tactical psycast with duration (stun, 4s) on p0 so activeEffects has a real live record
  rs = castTacticalPsycast(rs, {
    colonistId: p0.id,
    psycastId: 'stun',
    targetLabel: 'Raider Vanguard',
    targetKind: 'hostile',
    targetCount: 1,
    enforceHeatLimiter: false,
  }).state;

  // p1: Knight with Neural Heat >= 75% max (Lv 3 base 70, 56/70 = 80%)
  rs = registerRoyaltyColonist(rs, {
    id: p1.id,
    name: p1.name,
    title: 'knight',
    honor: 12,
    psylinkLevel: 3,
    unlockedPsycasts: ['burden', 'stun', 'waterskip'],
    meditationFocus: 'artistic',
    psyfocus: 60,
    neuralHeat: 56,
    wearingCrown: false,
    courtRooms: {
      hasThrone: true,
      hasRoyalBed: false,
      throneRoomImpressiveness: 65,
      throneRoomAreaTiles: 24,
    },
  }).state;

  // p2: Praetor in Psychic Coma
  const r2 = registerRoyaltyColonist(rs, {
    id: p2.id,
    name: p2.name,
    title: 'praetor',
    honor: 18,
    psylinkLevel: 4,
    meditationFocus: 'anima_tree',
    psyfocus: 35,
    neuralHeat: 42,
    wearingCrown: true,
  });
  rs = r2.state;
  const p2Rec = rs.colonists.find((c) => c.id === p2.id);
  if (p2Rec) p2Rec.psychicComaDays = 2;

  // p3: Untracked commoner (should be skipped cleanly)
  rs = registerRoyaltyColonist(rs, {
    id: p3.id,
    name: p3.name,
    title: 'none',
    honor: 0,
    psylinkLevel: 0,
    psyfocus: 0,
    neuralHeat: 0,
  }).state;

  return rs;
}

export function runWave65RendererMechRoyaltyFxTests(): {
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

  // Monkey-patch Math.random across all Wave 65 render & extractor passes to prove strictly 0 calls
  const origRandom = Math.random;
  activeOrigRandomForSetup = origRandom;
  let randomCalls = 0;
  Math.random = () => {
    randomCalls++;
    return origRandom();
  };

  try {
    // =========================================================================
    // 1. Strict Day-1 / Inactive Zero-Op & Malformed Payload Safety
    // =========================================================================
    {
      const day1 = makeBaseState();
      const day1Snap = JSON.stringify(day1);

      check(
        extractWave65MechRoyaltyVisualState(day1) === null,
        'Day-1 clean GameState extracts null Wave 65 visual state'
      );

      const recMech = createRecordingCanvas();
      drawWave65MechClustersFx(recMech.ctx, day1, null, 5.0, false, false);
      check(
        recMech.ops.length === 0 && recMech.saveCount === 0 && recMech.restoreCount === 0,
        'Day-1 drawWave65MechClustersFx emits strictly 0 canvas ops & 0 save/restore'
      );

      const recRoy = createRecordingCanvas();
      drawWave65RoyaltyPsycastFx(recRoy.ctx, day1, null, 5.0, false, false);
      check(
        recRoy.ops.length === 0 && recRoy.saveCount === 0 && recRoy.restoreCount === 0,
        'Day-1 drawWave65RoyaltyPsycastFx emits strictly 0 canvas ops & 0 save/restore'
      );

      const recBoth = createRecordingCanvas();
      drawLiveWave65MechRoyaltyFx(recBoth.ctx, day1, null, 5.0, false, false);
      check(
        recBoth.ops.length === 0 && recBoth.saveCount === 0 && recBoth.restoreCount === 0,
        'Day-1 drawLiveWave65MechRoyaltyFx emits strictly 0 canvas ops & 0 save/restore'
      );

      // Empty freshly initialized Wave 64 states (0 clusters, 0 titled nobles) -> zero-op
      const emptyActive = makeBaseState();
      const emptyMech = createMechanoidClustersState({ seed: 100, day: 10 });
      let emptyRoy = createRimworldRoyaltyPsycastsState({ seed: 101, day: 10 });
      emptyRoy = registerRoyaltyColonist(emptyRoy, {
        id: emptyActive.pawns[0].id,
        name: emptyActive.pawns[0].name,
        title: 'none',
        psylinkLevel: 0,
        psyfocus: 0,
        neuralHeat: 0,
      }).state;
      (emptyActive as unknown as Record<string, unknown>).livingExpansion = {
        mechClusters: JSON.parse(serializeMechanoidClustersForSave(emptyMech)),
        royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(emptyRoy)),
      };
      check(
        extractWave65MechRoyaltyVisualState(emptyActive) === null,
        'Empty clusters + untitled commoner-only royalty state extracts null (zero-op)'
      );
      const recEmpty = createRecordingCanvas();
      drawLiveWave65MechRoyaltyFx(recEmpty.ctx, emptyActive, null, 12.0, false, false);
      check(
        recEmpty.ops.length === 0 && recEmpty.saveCount === 0 && recEmpty.restoreCount === 0,
        'Empty clusters + commoner-only state emits strictly 0 canvas ops'
      );

      // Cleared cluster only -> zero-op
      const clearedState = makeBaseState();
      let clearedMech = createMechanoidClustersState({ seed: 102, day: 15 });
      clearedMech = spawnMechanoidCluster(clearedMech, {
        id: 'mc-cleared',
        status: 'awakened',
        buildings: ['auto_mortar'],
        units: ['pikeman'],
      }).state;
      clearedMech.clusters[0].status = 'cleared';
      (clearedState as unknown as Record<string, unknown>).livingExpansion = {
        mechClusters: clearedMech,
      };
      check(
        extractWave65MechRoyaltyVisualState(clearedState) === null,
        'Cleared mechanoid cluster extracts null (zero-op)'
      );

      // Malformed / garbage payloads -> safe null, 0 exceptions, 0 ops
      const badState = makeBaseState();
      (badState as unknown as Record<string, unknown>).livingExpansion = {
        mechClusters: '{not valid json',
        royaltyPsycasts: { p: 'broken{{json' },
      };
      check(
        extractWave65MechRoyaltyVisualState(badState) === null,
        'Malformed JSON / wrapper payloads safely extract null without throwing'
      );

      check(JSON.stringify(day1) === day1Snap, 'Day-1 zero-op checks cause strictly 0 state mutation');
    }

    // =========================================================================
    // 2. All 6 Cluster Structures + Active Cyan Shield vs EMP-Disabled Amber Arcs
    // =========================================================================
    {
      const allBuildings: readonly ClusterBuildingType[] = [
        'auto_mortar',
        'high_shield',
        'low_shield',
        'psychic_suppressor',
        'defoliator_ship',
        'toxic_spewer',
      ];
      const sigByBuilding = new Map<ClusterBuildingType, string>();

      for (const bType of allBuildings) {
        const recA = createRecordingCanvas();
        const recB = createRecordingCanvas();
        drawMechanoidClusterStructure25d(recA.ctx, 200, 180, {
          type: bType,
          shieldActive: true,
          empDisabledDays: 0,
          recoilActive: true,
          defoliatorRadiusTiles: 9,
          timeSec: 6.4,
          phaseOffset: 0.7,
          lowPerf: false,
          reducedMotion: false,
        });
        drawMechanoidClusterStructure25d(recB.ctx, 200, 180, {
          type: bType,
          shieldActive: true,
          empDisabledDays: 0,
          recoilActive: true,
          defoliatorRadiusTiles: 9,
          timeSec: 6.4,
          phaseOffset: 0.7,
          lowPerf: false,
          reducedMotion: false,
        });

        const joined = recA.ops.join('|');
        sigByBuilding.set(bType, joined);

        check(
          recA.ops.length >= 18 &&
            joined === recB.ops.join('|') &&
            recA.nanCount === 0 &&
            recA.saveCount === recA.restoreCount &&
            recA.shadowBlurMax === 0 &&
            hasNoGuardedHex(recA),
          `Cluster structure (${bType}) renders deterministically (${recA.ops.length} ops, 0 NaN, balanced save/restore, 0 shadowBlur, Suite 203/Wave 21 clean)`
        );

        // lowPerf emits 0 gradients & 0 shadowBlur
        const recLp = createRecordingCanvas();
        drawMechanoidClusterStructure25d(recLp.ctx, 200, 180, {
          type: bType,
          shieldActive: true,
          recoilActive: true,
          defoliatorRadiusTiles: 9,
          timeSec: 6.4,
          lowPerf: true,
          reducedMotion: false,
        });
        check(
          recLp.gradientCount === 0 &&
            recLp.shadowBlurMax === 0 &&
            recLp.ops.length > 10 &&
            recLp.nanCount === 0 &&
            recLp.saveCount === recLp.restoreCount &&
            hasNoGuardedHex(recLp),
          `Cluster structure (${bType}) lowPerf emits 0 gradients & 0 shadowBlur`
        );

        // reducedMotion is strictly frame-invariant across different timestamps
        const recRm1 = createRecordingCanvas();
        const recRm2 = createRecordingCanvas();
        drawMechanoidClusterStructure25d(recRm1.ctx, 200, 180, {
          type: bType,
          shieldActive: true,
          recoilActive: true,
          timeSec: 1.25,
          reducedMotion: true,
        });
        drawMechanoidClusterStructure25d(recRm2.ctx, 200, 180, {
          type: bType,
          shieldActive: true,
          recoilActive: true,
          timeSec: 88.9,
          reducedMotion: true,
        });
        check(
          recRm1.ops.join('|') === recRm2.ops.join('|') && recRm1.nanCount === 0,
          `Cluster structure (${bType}) reducedMotion is bit-exact frame-invariant`
        );
      }

      // Verify all 6 structures are pairwise visually distinct
      const uniqueStructSigs = new Set(sigByBuilding.values());
      check(
        uniqueStructSigs.size === 6,
        `All 6 cluster structures emit 6 distinct 2.5D silhouettes (got ${uniqueStructSigs.size})`
      );

      // Verify Auto-Mortar glowing recoil flash vs EMP-paused amber sparks
      const mortarActive = createRecordingCanvas();
      drawMechanoidClusterStructure25d(mortarActive.ctx, 200, 180, {
        type: 'auto_mortar',
        recoilActive: true,
        empDisabledDays: 0,
        timeSec: 4.2,
      });
      const mortarPaused = createRecordingCanvas();
      drawMechanoidClusterStructure25d(mortarPaused.ctx, 200, 180, {
        type: 'auto_mortar',
        recoilActive: false,
        empDisabledDays: 1.5,
        timeSec: 4.2,
      });
      check(
        mortarActive.fillStyles.has('#fb923c') &&
          mortarActive.fillStyles.has('#fef08a') &&
          mortarActive.gradientCount >= 2,
        'Auto-Mortar draws volumetric shaded barrel & glowing recoil flash (#fb923c / #fef08a)'
      );
      check(
        mortarPaused.strokeStyles.has('#f59e0b') &&
          mortarPaused.strokeStyles.has('#fde68a') &&
          !mortarPaused.fillStyles.has('#fb923c'),
        'Auto-Mortar EMP-paused state switches muzzle flash to crackling amber EMP arcs'
      );

      // Verify High & Low Bullet Shields: translucent cyan #38bdf8 dome when active -> crackling amber arcs when empDisabledDays > 0
      for (const sType of ['high_shield', 'low_shield'] as const) {
        const activeDome = createRecordingCanvas();
        drawMechanoidClusterStructure25d(activeDome.ctx, 200, 180, {
          type: sType,
          shieldActive: true,
          empDisabledDays: 0,
          timeSec: 3.1,
        });
        const empDisabledDome = createRecordingCanvas();
        drawMechanoidClusterStructure25d(empDisabledDome.ctx, 200, 180, {
          type: sType,
          shieldActive: false,
          empDisabledDays: 1.5,
          timeSec: 3.1,
        });

        check(
          activeDome.strokeStyles.has('#38bdf8') &&
            activeDome.fillStyles.has('#38bdf8') &&
            activeDome.ellipseCount >= 5 &&
            activeDome.gradientCount >= 1 &&
            hasNoGuardedHex(activeDome),
          `${sType} renders translucent cyan #38bdf8 hemisphere dome when active`
        );
        check(
          empDisabledDome.strokeStyles.has('#f59e0b') &&
            empDisabledDome.strokeStyles.has('#fbbf24') &&
            empDisabledDome.fillStyles.has('#fde68a') &&
            !empDisabledDome.strokeStyles.has('#38bdf8') &&
            empDisabledDome.dashCount >= 1 &&
            hasNoGuardedHex(empDisabledDome),
          `${sType} switches from cyan dome to crackling amber EMP-disabled arcs when empDisabledDays > 0`
        );
      }

      // Verify Psychic Suppressor pulsing violet concentric drone rings
      const psyRec = createRecordingCanvas();
      drawMechanoidClusterStructure25d(psyRec.ctx, 200, 180, {
        type: 'psychic_suppressor',
        timeSec: 5.5,
      });
      check(
        psyRec.strokeStyles.has('#a855f7') &&
          psyRec.strokeStyles.has('#c084fc') &&
          psyRec.fillStyles.has('#e9d5ff') &&
          psyRec.ellipseCount >= 5 &&
          hasNoGuardedHex(psyRec),
        'Psychic Suppressor renders pulsing violet concentric drone rings & crystal core (Suite 203 safe)'
      );

      // Verify Defoliator Ship withered amber dead-zone ring scales with defoliatorRadiusTiles
      const defolSmall = createRecordingCanvas();
      const defolBig = createRecordingCanvas();
      drawMechanoidClusterStructure25d(defolSmall.ctx, 200, 180, {
        type: 'defoliator_ship',
        defoliatorRadiusTiles: 4,
        timeSec: 2.0,
        reducedMotion: true,
      });
      drawMechanoidClusterStructure25d(defolBig.ctx, 200, 180, {
        type: 'defoliator_ship',
        defoliatorRadiusTiles: 14,
        timeSec: 2.0,
        reducedMotion: true,
      });
      check(
        defolSmall.strokeStyles.has('#d97706') &&
          defolSmall.strokeStyles.has('#b45309') &&
          defolSmall.dashCount >= 1 &&
          defolSmall.ops.join('|') !== defolBig.ops.join('|') &&
          hasNoGuardedHex(defolBig),
        'Defoliator Ship renders withered amber expanding dead-zone ring scaling with defoliatorRadiusTiles'
      );

      // Verify Toxic Spewer olive smog plumes
      const toxRec = createRecordingCanvas();
      drawMechanoidClusterStructure25d(toxRec.ctx, 200, 180, {
        type: 'toxic_spewer',
        timeSec: 7.3,
      });
      check(
        toxRec.fillStyles.has('#84cc16') &&
          toxRec.strokeStyles.has('#3f6212') &&
          toxRec.gradientCount >= 5 &&
          hasNoGuardedHex(toxRec),
        'Toxic Spewer renders industrial vents & volumetric olive smog plumes'
      );

      // NaN coordinate guard
      const nanStruct = createRecordingCanvas();
      drawMechanoidClusterStructure25d(nanStruct.ctx, Number.NaN, 100, { type: 'auto_mortar' });
      check(
        nanStruct.ops.length === 0 && nanStruct.nanCount === 0,
        'drawMechanoidClusterStructure25d safely skips NaN coordinates with 0 ops'
      );
    }

    // =========================================================================
    // 3. All 4 Distinct Mechanoid Unit Silhouettes + Cyan EMP-Stun Spark Ring
    // =========================================================================
    {
      const allUnits: readonly MechanoidUnitType[] = [
        'pikeman',
        'scyther',
        'lancer',
        'centipede_blaster',
      ];
      const unitSigs = new Map<MechanoidUnitType, string>();

      for (const uType of allUnits) {
        const normalA = createRecordingCanvas();
        const normalB = createRecordingCanvas();
        drawMechanoidUnit25d(normalA.ctx, 180, 160, {
          type: uType,
          isStunned: false,
          timeSec: 3.7,
          phaseOffset: 0.4,
        });
        drawMechanoidUnit25d(normalB.ctx, 180, 160, {
          type: uType,
          isStunned: false,
          timeSec: 3.7,
          phaseOffset: 0.4,
        });
        const sig = normalA.ops.join('|');
        unitSigs.set(uType, sig);

        check(
          normalA.ops.length >= 16 &&
            sig === normalB.ops.join('|') &&
            normalA.nanCount === 0 &&
            normalA.saveCount === normalA.restoreCount &&
            normalA.shadowBlurMax === 0 &&
            hasNoGuardedHex(normalA),
          `Mechanoid unit (${uType}) renders deterministically (${normalA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203 clean)`
        );

        // Stunned state adds cyan EMP-stun spark ring & arcs
        const stunned = createRecordingCanvas();
        drawMechanoidUnit25d(stunned.ctx, 180, 160, {
          type: uType,
          empStunDays: 0.75,
          timeSec: 3.7,
          phaseOffset: 0.4,
        });
        check(
          stunned.strokeStyles.has('#38bdf8') &&
            stunned.strokeStyles.has('#22d3ee') &&
            stunned.ops.length > normalA.ops.length &&
            stunned.nanCount === 0 &&
            stunned.saveCount === stunned.restoreCount &&
            hasNoGuardedHex(stunned),
          `Mechanoid unit (${uType}) stunned adds cyan #38bdf8/#22d3ee EMP-stun spark ring & arcs`
        );

        // lowPerf & reducedMotion on unit
        const uLp = createRecordingCanvas();
        drawMechanoidUnit25d(uLp.ctx, 180, 160, {
          type: uType,
          empStunDays: 0.5,
          timeSec: 3.7,
          lowPerf: true,
        });
        check(
          uLp.gradientCount === 0 && uLp.shadowBlurMax === 0 && uLp.nanCount === 0,
          `Mechanoid unit (${uType}) lowPerf emits 0 gradients & 0 shadowBlur`
        );

        const uRm1 = createRecordingCanvas();
        const uRm2 = createRecordingCanvas();
        drawMechanoidUnit25d(uRm1.ctx, 180, 160, {
          type: uType,
          empStunDays: 0.5,
          timeSec: 0.5,
          reducedMotion: true,
        });
        drawMechanoidUnit25d(uRm2.ctx, 180, 160, {
          type: uType,
          empStunDays: 0.5,
          timeSec: 91.2,
          reducedMotion: true,
        });
        check(
          uRm1.ops.join('|') === uRm2.ops.join('|'),
          `Mechanoid unit (${uType}) reducedMotion is frame-invariant`
        );
      }

      check(
        new Set(unitSigs.values()).size === 4,
        'All 4 mechanoid unit types (pikeman, scyther, lancer, centipede_blaster) produce distinct silhouettes'
      );

      // EMP-adapted non-stunned indicator
      const adapted = createRecordingCanvas();
      drawMechanoidUnit25d(adapted.ctx, 180, 160, {
        type: 'centipede_blaster',
        isStunned: false,
        isEmpAdapted: true,
        timeSec: 2.0,
      });
      check(
        adapted.strokeStyles.has('rgba(217, 119, 6, 0.55)') && adapted.nanCount === 0,
        'EMP-adapted mechanoid displays grounded amber adaptation indicator arc'
      );
    }

    // =========================================================================
    // 4. Imperial Royalty & Psycast FX Helpers
    //    (Crowns Yeoman..Count, Throne Majesty Radiance, Psycast Ripple & Motes,
    //     Neural Heat >= 75% & Psychic Coma Warning Ring)
    // =========================================================================
    {
      // 4a. Imperial Crown / Circlet: rank 0 zero-op, ranks 1..6 monotonically scaling prominence
      const noneCrown = createRecordingCanvas();
      drawImperialNobleCrown25d(noneCrown.ctx, 120, 100, { rank: 'none' });
      check(
        noneCrown.ops.length === 0 && noneCrown.saveCount === 0,
        'Imperial Crown for rank "none" is strictly zero-op'
      );

      const ranks: readonly NobleRankId[] = [
        'yeoman',
        'acolyte',
        'knight',
        'praetor',
        'baron',
        'count',
      ];
      const crownSigs: string[] = [];
      const crownOpsCounts: number[] = [];

      for (const rk of ranks) {
        const rec = createRecordingCanvas();
        drawImperialNobleCrown25d(rec.ctx, 120, 100, {
          rank: rk,
          timeSec: 4.1,
          lowPerf: false,
          reducedMotion: false,
        });
        crownSigs.push(rec.ops.join('|'));
        crownOpsCounts.push(rec.ops.length);
        check(
          rec.ops.length >= 16 &&
            rec.fillStyles.has('#fde047') &&
            rec.strokeStyles.has('#78350f') &&
            rec.nanCount === 0 &&
            rec.saveCount === rec.restoreCount &&
            rec.shadowBlurMax === 0 &&
            hasNoGuardedHex(rec),
          `Imperial Crown (${rk}) renders crisp golden crest cleanly (${rec.ops.length} ops, 0 NaN, Suite 203 clean)`
        );
      }

      check(
        new Set(crownSigs).size === 6 && crownOpsCounts[5] > crownOpsCounts[0],
        `Imperial Crowns scale crest prominence across all 6 ranks Yeoman..Count (Yeoman ${crownOpsCounts[0]} ops -> Count ${crownOpsCounts[5]} ops)`
      );

      const countLp = createRecordingCanvas();
      drawImperialNobleCrown25d(countLp.ctx, 120, 100, {
        rank: 'count',
        timeSec: 4.1,
        lowPerf: true,
      });
      check(
        countLp.gradientCount === 0 &&
          countLp.shadowBlurMax === 0 &&
          countLp.fillStyles.has('#fbbf24'),
        'Imperial Crown (count) lowPerf emits 0 gradients & 0 shadowBlur'
      );

      // 4b. Throne Room Majesty Floor Radiance
      const throneA = createRecordingCanvas();
      const throneB = createRecordingCanvas();
      drawThroneRoomMajestyRadiance25d(throneA.ctx, 240, 200, {
        rankIndex: 5,
        impressiveness: 88,
        isRoyalBed: true,
        timeSec: 5.2,
      });
      drawThroneRoomMajestyRadiance25d(throneB.ctx, 240, 200, {
        rankIndex: 5,
        impressiveness: 88,
        isRoyalBed: true,
        timeSec: 5.2,
      });
      check(
        throneA.ops.length >= 20 &&
          throneA.ops.join('|') === throneB.ops.join('|') &&
          throneA.strokeStyles.has('#fbbf24') &&
          throneA.strokeStyles.has('#fde047') &&
          throneA.gradientCount >= 1 &&
          throneA.nanCount === 0 &&
          throneA.saveCount === throneA.restoreCount &&
          hasNoGuardedHex(throneA),
        'Throne Room Majesty floor radiance renders deterministically with subtle gold filigree & motes'
      );

      const throneLp = createRecordingCanvas();
      drawThroneRoomMajestyRadiance25d(throneLp.ctx, 240, 200, {
        rankIndex: 5,
        timeSec: 5.2,
        lowPerf: true,
      });
      check(
        throneLp.gradientCount === 0 && throneLp.shadowBlurMax === 0 && throneLp.ops.length > 10,
        'Throne Room Majesty lowPerf emits 0 gradients & 0 shadowBlur'
      );

      // 4c. Concentric Violet-Gold Psycast Ripple & Meditation Light Motes
      const psyRipple = createRecordingCanvas();
      drawPsycastRippleAndMotes25d(psyRipple.ctx, 260, 220, {
        psylinkLevel: 5,
        psyfocusPct: 80,
        activePsycastId: 'berserk_pulse',
        timeSec: 8.4,
      });
      check(
        psyRipple.strokeStyles.has('#a855f7') &&
          psyRipple.strokeStyles.has('#fbbf24') &&
          psyRipple.fillStyles.has('#c084fc') &&
          psyRipple.fillStyles.has('#fde68a') &&
          psyRipple.ellipseCount >= 3 &&
          psyRipple.arcCount >= 10 &&
          psyRipple.gradientCount >= 1 &&
          psyRipple.nanCount === 0 &&
          psyRipple.saveCount === psyRipple.restoreCount &&
          hasNoGuardedHex(psyRipple),
        'Psycast Ripple & meditation light motes render concentric violet-gold rings & rising motes cleanly'
      );

      const waterRipple = createRecordingCanvas();
      drawPsycastRippleAndMotes25d(waterRipple.ctx, 260, 220, {
        psylinkLevel: 2,
        activePsycastId: 'waterskip',
        timeSec: 8.4,
      });
      check(
        waterRipple.strokeStyles.has('#38bdf8') && waterRipple.strokeStyles.has('#fbbf24'),
        'Waterskip psycast accents concentric ripples with sky-blue & gold'
      );

      // 4d. Pulsing Crimson Neural Heat Warning Ring (>= 75% max or Psychic Coma, Suite 203 hex-safe!)
      const safeHeat = createRecordingCanvas();
      drawNeuralHeatWarningRing25d(safeHeat.ctx, 260, 220, {
        neuralHeatRatio: 0.74,
        psychicComaDays: 0,
        timeSec: 3.0,
      });
      check(
        safeHeat.ops.length === 0 && safeHeat.saveCount === 0,
        'Neural Heat Warning is strictly zero-op below 75% max heat (0.74)'
      );

      const warnHeat = createRecordingCanvas();
      drawNeuralHeatWarningRing25d(warnHeat.ctx, 260, 220, {
        neuralHeatRatio: 0.75,
        psychicComaDays: 0,
        timeSec: 3.0,
      });
      check(
        warnHeat.ops.length >= 20 &&
          warnHeat.strokeStyles.has('#f43f5e') &&
          warnHeat.strokeStyles.has('#fb7185') &&
          warnHeat.dashCount >= 1 &&
          warnHeat.gradientCount >= 1 &&
          warnHeat.nanCount === 0 &&
          warnHeat.saveCount === warnHeat.restoreCount &&
          hasNoGuardedHex(warnHeat),
        'Neural Heat Warning triggers pulsing Suite-203-safe crimson ring at >= 75% max heat'
      );

      const comaHeat = createRecordingCanvas();
      drawNeuralHeatWarningRing25d(comaHeat.ctx, 260, 220, {
        neuralHeatRatio: 0.1,
        psychicComaDays: 3,
        timeSec: 3.0,
      });
      check(
        comaHeat.strokeStyles.has('#be123c') &&
          comaHeat.fillStyles.has('#991b1b') &&
          comaHeat.strokeStyles.has('#fda4af') &&
          comaHeat.ops.length > warnHeat.ops.length &&
          comaHeat.nanCount === 0 &&
          comaHeat.saveCount === comaHeat.restoreCount &&
          hasNoGuardedHex(comaHeat),
        'Psychic Coma triggers deep crimson warning ring + overhead coma crest (0 Suite 203 hexes)'
      );

      const heatLp = createRecordingCanvas();
      drawNeuralHeatWarningRing25d(heatLp.ctx, 260, 220, {
        neuralHeatRatio: 0.92,
        psychicComaDays: 2,
        timeSec: 3.0,
        lowPerf: true,
      });
      check(
        heatLp.gradientCount === 0 && heatLp.shadowBlurMax === 0 && hasNoGuardedHex(heatLp),
        'Neural Heat Warning lowPerf emits 0 gradients & 0 shadowBlur'
      );
    }

    // =========================================================================
    // 5. All 5 Wire Formats + Deterministic Outer-Edge Anchoring + EMP Strike
    // =========================================================================
    {
      const baseState = makeBaseState();
      // Add an explicit royal_bed tile to verify direct Throne Room Majesty anchoring
      const rxTile = Math.max(4, Math.min(baseState.width - 5, Math.floor(baseState.landing.x) + 1));
      const ryTile = Math.max(4, Math.min(baseState.height - 5, Math.floor(baseState.landing.y)));
      baseState.tiles[ryTile][rxTile].structure = {
        type: 'royal_bed' as unknown as GameState['tiles'][number][number]['structure'] extends { type: infer T } | null ? T : never,
        hp: 150,
        maxHp: 150,
      };

      const { ms, clusterId } = buildRichMechanoidState();
      const rs = buildRichRoyaltyState(baseState);
      const mechJson = serializeMechanoidClustersForSave(ms);
      const royaltyJson = serializeRoyaltyPsycastsForSave(rs);
      const mechCompactObj = JSON.parse(mechJson) as Record<string, unknown>;
      const royaltyCompactObj = JSON.parse(royaltyJson) as Record<string, unknown>;

      const wireFixtures: Array<{ label: string; mech: unknown; royalty: unknown }> = [
        { label: 'full state objects', mech: ms, royalty: rs },
        { label: 'compact save objects', mech: mechCompactObj, royalty: royaltyCompactObj },
        { label: 'JSON strings', mech: mechJson, royalty: royaltyJson },
        { label: '{ p } JSON-string wrappers', mech: { p: mechJson }, royalty: { p: royaltyJson } },
        {
          label: '{ p } compact-object wrappers',
          mech: { p: mechCompactObj, ld: 18 },
          royalty: { p: royaltyCompactObj, ld: 18 },
        },
      ];

      let baselineClusterCoords: { x: number; y: number } | null = null;
      for (const wf of wireFixtures) {
        const st = makeBaseState();
        st.day = 18;
        const baseCol = baseState.pawns.filter((p) => p.faction === 'colony');
        const stCol = st.pawns.filter((p) => p.faction === 'colony');
        for (let idx = 0; idx < Math.min(baseCol.length, stCol.length); idx++) {
          stCol[idx].id = baseCol[idx].id;
          stCol[idx].name = baseCol[idx].name;
        }
        st.tiles[ryTile][rxTile].structure = {
          type: 'royal_bed' as unknown as GameState['tiles'][number][number]['structure'] extends { type: infer T } | null ? T : never,
          hp: 150,
          maxHp: 150,
        };
        (st as unknown as Record<string, unknown>).livingExpansion = {
          mechClusters: wf.mech,
          royaltyPsycasts: wf.royalty,
        };

        const before = JSON.stringify(st);
        const vis = extractWave65MechRoyaltyVisualState(st);
        const after = JSON.stringify(st);

        check(after === before, `Wire format (${wf.label}) extraction causes 0 state mutation`);
        check(
          vis !== null &&
            vis.clusters.length === 1 &&
            vis.clusters[0].buildings.length === 6 &&
            vis.clusters[0].units.length === 4 &&
            vis.nobles.length === 3 &&
            vis.throneAnchors.length >= 1,
          `Wire format (${wf.label}) extracts 1 cluster (6 structures, 4 units), 3 active nobles (skipping untitled commoner) & >=1 throne anchor`
        );

        if (vis && vis.clusters[0]) {
          const cl = vis.clusters[0];
          const isOuterBand =
            cl.tileX <= 8.5 ||
            cl.tileX >= st.width - 8.5 ||
            cl.tileY <= 8.5 ||
            cl.tileY >= st.height - 8.5;
          check(
            isOuterBand,
            `Wire format (${wf.label}) anchors cluster deterministically on outer map edge (${cl.tileX.toFixed(1)}, ${cl.tileY.toFixed(1)})`
          );
          if (!baselineClusterCoords) {
            baselineClusterCoords = { x: cl.tileX, y: cl.tileY };
          } else {
            check(
              Math.abs(cl.tileX - baselineClusterCoords.x) < 1e-6 &&
                Math.abs(cl.tileY - baselineClusterCoords.y) < 1e-6,
              `Wire format (${wf.label}) produces identical deterministic cluster coordinates`
            );
          }

          // Verify Count + Knight (>=75% heat) + Praetor (Coma) + royal_bed throne anchor
          const countNoble = vis.nobles.find((n) => n.rank === 'count');
          const knightNoble = vis.nobles.find((n) => n.rank === 'knight');
          const praetorNoble = vis.nobles.find((n) => n.rank === 'praetor');
          check(
            Boolean(countNoble?.hasCrown) &&
              Boolean(countNoble?.hasPsycastRipple) &&
              countNoble?.activePsycastId === 'stun' &&
              countNoble?.neuralHeatWarning === false &&
              Boolean(knightNoble?.neuralHeatWarning) &&
              Boolean(praetorNoble?.neuralHeatWarning) &&
              (praetorNoble?.psychicComaDays ?? 0) >= 2 &&
              vis.throneAnchors.some((t) => Math.floor(t.tileX) === rxTile && Math.floor(t.tileY) === ryTile),
            `Wire format (${wf.label}) accurately extracts Count Stun ripple, Knight >=75% heat warning, Praetor Psychic Coma & royal_bed throne anchor`
          );
        }
      }

      // Real EMP Strike transitions high/low shields to empDisabledDays > 0 and stuns mechs across save/reload!
      const empOut = fireEmpStrikeOnCluster(ms, { clusterId, deliveryMode: 'emp_shell' });
      check(empOut.result.ok, 'Real fireEmpStrikeOnCluster succeeds on test cluster');
      const empState = makeBaseState();
      empState.day = 18;
      (empState as unknown as Record<string, unknown>).livingExpansion = {
        mechClusters: { p: serializeMechanoidClustersForSave(empOut.state) },
      };
      const empVis = extractWave65MechRoyaltyVisualState(empState);
      const empHigh = empVis?.clusters[0]?.buildings.find((b) => b.type === 'high_shield');
      const empLow = empVis?.clusters[0]?.buildings.find((b) => b.type === 'low_shield');
      const stunnedUnits = empVis?.clusters[0]?.units.filter((u) => u.isStunned) ?? [];
      check(
        Boolean(empHigh) &&
          (empHigh?.empDisabledDays ?? 0) > 0 &&
          empHigh?.shieldActive === false &&
          Boolean(empLow) &&
          (empLow?.empDisabledDays ?? 0) > 0 &&
          empLow?.shieldActive === false &&
          stunnedUnits.length > 0,
        `Post-EMP compact wire extracts empDisabledDays > 0 on High/Low Shields and ${stunnedUnits.length} stunned mechanoids`
      );

      // Verify post-EMP encampment switches shield domes to crackling amber arcs & stunned cyan sparks
      const empCanvas = createRecordingCanvas();
      drawMechanoidClusterEncampment25d(empCanvas.ctx, 320, 260, empVis!.clusters[0], {
        timeSec: 9.2,
      });
      check(
        empCanvas.strokeStyles.has('#f59e0b') &&
          empCanvas.strokeStyles.has('#fbbf24') &&
          empCanvas.strokeStyles.has('#22d3ee') &&
          empCanvas.nanCount === 0 &&
          empCanvas.saveCount === empCanvas.restoreCount &&
          hasNoGuardedHex(empCanvas),
        'Post-EMP cluster encampment renders crackling amber disabled shields + cyan stunned unit sparks'
      );

      // Verify deterministic anchor solver directly across distinct seeds & slots
      const a1 = computeWave65MechClusterAnchor('mc-1', 6501, 28, 40, 32, 20, 16, 0);
      const a2 = computeWave65MechClusterAnchor('mc-1', 6501, 28, 40, 32, 20, 16, 0);
      const a3 = computeWave65MechClusterAnchor('mc-2', 6501, 28, 40, 32, 20, 16, 1);
      check(
        a1.tileX === a2.tileX &&
          a1.tileY === a2.tileY &&
          (a1.tileX !== a3.tileX || a1.tileY !== a3.tileY) &&
          Number.isFinite(a1.tileX) &&
          Number.isFinite(a1.tileY),
        'computeWave65MechClusterAnchor is deterministic and separates distinct cluster slots'
      );
    }

    // =========================================================================
    // 6. Live Pass, Camera Culling, lowPerf, reducedMotion, Full renderGame &
    //    Zero Mutation + Suite 203/367/371/379 Compatibility
    // =========================================================================
    {
      const liveState = makeBaseState();
      liveState.day = 18;
      const { ms } = buildRichMechanoidState();
      const rs = buildRichRoyaltyState(liveState);

      // Place a Wave 36 structuresTemp royal_bed placement too
      (liveState as unknown as Record<string, unknown>).livingExpansion = {
        mechClusters: JSON.parse(serializeMechanoidClustersForSave(ms)),
        royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(rs)),
        structuresTemp: {
          placements: [
            {
              id: 'royal_bed',
              x: Math.floor(liveState.landing.x),
              y: Math.floor(liveState.landing.y) + 1,
            },
          ],
        },
      };

      const fullCam = {
        x: (liveState.width * TILE_SIZE) / 2,
        y: (liveState.height * TILE_SIZE) / 2,
        zoom: 1.0,
        minX: 0,
        maxX: liveState.width - 1,
        minY: 0,
        maxY: liveState.height - 1,
        width: 1200,
        height: 900,
      };

      const snapBefore = JSON.stringify(liveState);

      // 6a. Standalone drawWave65MechClustersFx & drawWave65RoyaltyPsycastFx
      const mechPassA = createRecordingCanvas(1200, 900);
      const mechPassB = createRecordingCanvas(1200, 900);
      drawWave65MechClustersFx(mechPassA.ctx, liveState, fullCam, 12.5, false, false);
      drawWave65MechClustersFx(mechPassB.ctx, liveState, fullCam, 12.5, false, false);
      check(
        mechPassA.ops.length > 150 &&
          mechPassA.ops.join('|') === mechPassB.ops.join('|') &&
          mechPassA.strokeStyles.has('#38bdf8') &&
          mechPassA.strokeStyles.has('#a855f7') &&
          mechPassA.strokeStyles.has('#d97706') &&
          mechPassA.fillStyles.has('#84cc16') &&
          mechPassA.nanCount === 0 &&
          mechPassA.saveCount === mechPassA.restoreCount &&
          mechPassA.shadowBlurMax === 0 &&
          hasNoGuardedHex(mechPassA),
        `drawWave65MechClustersFx renders full encampment deterministically (${mechPassA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203/Wave 21 clean)`
      );

      const royPassA = createRecordingCanvas(1200, 900);
      const royPassB = createRecordingCanvas(1200, 900);
      drawWave65RoyaltyPsycastFx(royPassA.ctx, liveState, fullCam, 12.5, false, false);
      drawWave65RoyaltyPsycastFx(royPassB.ctx, liveState, fullCam, 12.5, false, false);
      check(
        royPassA.ops.length > 120 &&
          royPassA.ops.join('|') === royPassB.ops.join('|') &&
          royPassA.fillStyles.has('#fde047') &&
          royPassA.strokeStyles.has('#fbbf24') &&
          royPassA.strokeStyles.has('#f43f5e') &&
          royPassA.strokeStyles.has('#be123c') &&
          royPassA.nanCount === 0 &&
          royPassA.saveCount === royPassA.restoreCount &&
          royPassA.shadowBlurMax === 0 &&
          hasNoGuardedHex(royPassA),
        `drawWave65RoyaltyPsycastFx renders Crowns, Throne Radiance, Psycast Ripple & Neural Heat/Coma Warnings deterministically (${royPassA.ops.length} ops, Suite 203 clean)`
      );

      // 6b. Unified drawLiveWave65MechRoyaltyFx lowPerf & reducedMotion
      const unifiedFull = createRecordingCanvas(1200, 900);
      drawLiveWave65MechRoyaltyFx(unifiedFull.ctx, liveState, fullCam, 12.5, false, false);
      const unifiedLp = createRecordingCanvas(1200, 900);
      drawLiveWave65MechRoyaltyFx(unifiedLp.ctx, liveState, fullCam, 12.5, true, false);
      check(
        unifiedLp.gradientCount === 0 &&
          unifiedLp.shadowBlurMax === 0 &&
          unifiedLp.ops.length > 180 &&
          unifiedLp.ops.length < unifiedFull.ops.length &&
          unifiedLp.nanCount === 0 &&
          unifiedLp.saveCount === unifiedLp.restoreCount &&
          hasNoGuardedHex(unifiedLp),
        `drawLiveWave65MechRoyaltyFx lowPerf emits 0 gradients & 0 shadowBlur (${unifiedLp.ops.length} < ${unifiedFull.ops.length} ops)`
      );

      const unifiedRm1 = createRecordingCanvas(1200, 900);
      const unifiedRm2 = createRecordingCanvas(1200, 900);
      drawLiveWave65MechRoyaltyFx(unifiedRm1.ctx, liveState, fullCam, 2.0, false, true);
      drawLiveWave65MechRoyaltyFx(unifiedRm2.ctx, liveState, fullCam, 77.7, false, true);
      check(
        unifiedRm1.ops.join('|') === unifiedRm2.ops.join('|') && unifiedRm1.nanCount === 0,
        'drawLiveWave65MechRoyaltyFx reducedMotion is bit-exact frame-invariant across time'
      );

      // 6c. Strict Camera Viewport Culling (off-screen emits strictly 0 ops; NaN camera emits 0 ops)
      const offscreenCam = {
        x: -200 * TILE_SIZE,
        y: -200 * TILE_SIZE,
        zoom: 1.0,
        minX: -210,
        maxX: -190,
        minY: -210,
        maxY: -190,
        width: 320,
        height: 240,
      };
      const culledMech = createRecordingCanvas(320, 240);
      drawWave65MechClustersFx(culledMech.ctx, liveState, offscreenCam, 12.5, false, false);
      const culledRoy = createRecordingCanvas(320, 240);
      drawWave65RoyaltyPsycastFx(culledRoy.ctx, liveState, offscreenCam, 12.5, false, false);
      check(
        culledMech.ops.length === 0 &&
          culledMech.saveCount === 0 &&
          culledRoy.ops.length === 0 &&
          culledRoy.saveCount === 0,
        'Camera viewport culling emits strictly 0 ops & 0 save/restore when clusters & nobles are off-screen'
      );

      const nanCam = createRecordingCanvas(320, 240);
      drawLiveWave65MechRoyaltyFx(
        nanCam.ctx,
        liveState,
        { x: Number.NaN, y: 100, zoom: 1 },
        5.0,
        false,
        false
      );
      check(
        nanCam.ops.length === 0 && nanCam.nanCount === 0 && nanCam.saveCount === nanCam.restoreCount,
        'Non-finite NaN camera safely emits strictly 0 ops & 0 NaN'
      );

      // 6d. Full renderGame end-to-end deterministic parity, zero mutation, Suite 203/Wave 21 clean
      const rgCam = { x: (liveState.width * TILE_SIZE) / 2, y: (liveState.height * TILE_SIZE) / 2, zoom: 1.0 };
      const rgA = createRecordingCanvas(960, 640);
      const rgB = createRecordingCanvas(960, 640);
      renderGame(rgA.ctx, 960, 640, liveState, rgCam, [], { category: 'select' }, null, false, false, false);
      renderGame(rgB.ctx, 960, 640, liveState, rgCam, [], { category: 'select' }, null, false, false, false);
      check(
        rgA.ops.length > 500 &&
          rgA.ops.join('|') === rgB.ops.join('|') &&
          rgA.nanCount === 0 &&
          rgA.saveCount === rgA.restoreCount &&
          hasNoGuardedHex(rgA),
        `Full renderGame with live Wave 65 Mechanoid Cluster + Imperial Royalty FX achieves deterministic parity (${rgA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203/Wave 21 clean)`
      );

      check(
        JSON.stringify(liveState) === snapBefore,
        'All Wave 65 live passes and full renderGame cause strictly 0 state mutation'
      );

      // Day-1 full renderGame stays clean and deterministic
      const day1Clean = makeBaseState();
      const day1CleanSnap = JSON.stringify(day1Clean);
      const rgDay1A = createRecordingCanvas(840, 560);
      const rgDay1B = createRecordingCanvas(840, 560);
      const day1Cam = { x: day1Clean.landing.x * TILE_SIZE, y: day1Clean.landing.y * TILE_SIZE, zoom: 1.0 };
      renderGame(rgDay1A.ctx, 840, 560, day1Clean, day1Cam, [], { category: 'select' }, null, false, false, false);
      renderGame(rgDay1B.ctx, 840, 560, day1Clean, day1Cam, [], { category: 'select' }, null, false, false, false);
      check(
        rgDay1A.ops.join('|') === rgDay1B.ops.join('|') &&
          rgDay1A.nanCount === 0 &&
          rgDay1A.saveCount === rgDay1A.restoreCount &&
          hasNoGuardedHex(rgDay1A) &&
          JSON.stringify(day1Clean) === day1CleanSnap,
        'Day-1 full renderGame stays deterministic, 0 NaN, balanced save/restore, Suite 203/Wave 21 clean & 0 mutation'
      );
    }
  } finally {
    Math.random = origRandom;
    activeOrigRandomForSetup = null;
  }

  check(
    randomCalls === 0,
    `Strictly 0 Math.random() calls across all Wave 65 render passes (got ${randomCalls})`
  );

  // =========================================================================
  // 7. Static Renderer Source Hygiene Audit (0 RNG, 0 Bridge, 0 Guarded Hexes)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w65Idx = src.indexOf('Wave 65 Track 4: 2.5D Volumetric Mechanoid Clusters');
    const w65Slice = w65Idx >= 0 ? src.slice(w65Idx).toLowerCase() : '';

    check(
      !src.includes(forbiddenRng),
      'src/game/renderer.ts contains 0 occurrences of forbidden Math.random()'
    );
    check(
      !src.includes(forbiddenBridge),
      'src/game/renderer.ts contains 0 occurrences of forbidden liveRuntimeBridge'
    );
    check(
      w65Idx >= 0 &&
        src.includes('export function extractWave65MechRoyaltyVisualState') &&
        src.includes('export function drawWave65MechClustersFx') &&
        src.includes('export function drawWave65RoyaltyPsycastFx') &&
        src.includes('export function drawLiveWave65MechRoyaltyFx') &&
        src.includes('export function drawMechanoidClusterStructure25d') &&
        src.includes('export function drawMechanoidUnit25d') &&
        src.includes('export function drawImperialNobleCrown25d') &&
        src.includes('export function drawThroneRoomMajestyRadiance25d') &&
        src.includes('export function drawPsycastRippleAndMotes25d') &&
        src.includes('export function drawNeuralHeatWarningRing25d'),
      'All Wave 65 Track 4 pure deterministic 2.5D helpers are exported from src/game/renderer.ts'
    );
    check(
      w65Slice.length > 0 &&
        !w65Slice.includes(SUITE_203_GUARDED_HEXES[0]) &&
        !w65Slice.includes(SUITE_203_GUARDED_HEXES[1]) &&
        !w65Slice.includes(SUITE_203_GUARDED_HEXES[2]) &&
        !w65Slice.includes(WAVE_21_FROST_HEX),
      'Wave 65 Track 4 renderer section contains 0 Suite 203 guarded hexes and 0 Wave 21 frost sentinel hexes'
    );
    check(
      !w65Slice.includes('shadowblur'),
      'Wave 65 Track 4 renderer section sets 0 shadowBlur properties'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 65 Track 4 2.5D Volumetric Mechanoid Clusters, Bullet Shield Domes, Psychic Suppressor Waves & Imperial Royalty/Psycast FX: ${assertions}/${assertions} assertions passed (hexagonal dark-titanium platform, all 6 cluster structures, cyan #38bdf8 active vs amber EMP-disabled shields, all 4 mech silhouettes + cyan EMP-stun spark rings, Imperial Crowns Yeoman..Count, Throne Room Majesty floor radiance, violet-gold Psycast Ripple & meditation motes, pulsing crimson Neural Heat >=75% / Psychic Coma ring, all 5 wire formats, Day-1 zero-op, camera culling, lowPerf 0 gradients/0 shadowBlur, reducedMotion parity, 0 Math.random, 0 NaN, balanced save/restore, 0 mutation, 0 bridge imports, Suite 203/367/371/379 clean).`
    : `Wave 65 Track 4 2.5D Mech/Royalty FX: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 6).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave65RendererMechRoyaltyFx') ||
    process.argv[1].includes('w65_renderer_mech_royalty_fx'));

if (isDirectRun) {
  const res = runWave65RendererMechRoyaltyFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
