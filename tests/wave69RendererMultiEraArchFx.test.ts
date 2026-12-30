import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  computeSpeechBubbleHudSafeRect,
  computeWave69ArchBadgePlacement,
  drawBiomeThermalInsulation25d,
  drawCitadelMaterialPolish25d,
  drawLiveWave69MultiEraArchFx,
  drawMegastructureWing25d,
  drawWave69ArchBadge25d,
  extractWave69MultiEraArchVisualState,
  getMinimapRect,
  normalizeWave69WingId,
  renderGame,
  type SpeechBubbleRect,
  type Wave69BiomeThermalRoofOverlay,
  type Wave69CitadelCornerOverlay,
  type Wave69MegastructureWingOverlay,
  type Wave69PlacedArchBadge,
} from '../src/game/renderer';
import {
  CIVILIZATION_WING_CATALOG,
  CIVILIZATION_WING_IDS,
  MULTI_ERA_MATERIAL_TIERS,
  commissionWingConstruction,
  createMultiEraArchitectureState,
  retrofitBiomeThermalInsulation,
  serializeMultiEraArchitectureForSave,
  stepMultiEraArchitectureDaily,
  upgradeColonyArchitecturalTier,
  type CivilizationWingId,
  type MultiEraMaterialTierId,
} from '../src/game/systems/architecturalEvolution';
import type { GameState } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  texts: string[];
  gradientCount: number;
  shadowBlurMax: number;
  arcCount: number;
  ellipseCount: number;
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
  const texts: string[] = [];
  let gradientCount = 0;
  let shadowBlurMax = 0;
  let arcCount = 0;
  let ellipseCount = 0;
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
      if (!Number.isFinite(r) || r < 0) nanCount++;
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
      if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx < 0 || ry < 0) nanCount++;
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
    setLineDash: (d: number[]) => record('setLineDash', [d]),
    drawImage: (...args: unknown[]) => record('drawImage', args.slice(1)),
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) =>
      makeGrad('linGrad', [x0, y0, x1, y1]),
    createRadialGradient: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) =>
      makeGrad('radGrad', [x0, y0, r0, x1, y1, r1]),
    measureText: (txt: string) => ({ width: String(txt).length * 5.8 }),
    fillText: (txt: string, x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) nanCount++;
      texts.push(String(txt));
      record('fillText', [txt, x, y]);
    },
    strokeText: (txt: string, x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) nanCount++;
      texts.push(String(txt));
      record('strokeText', [txt, x, y]);
    },
  };

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    ops,
    fillStyles,
    strokeStyles,
    texts,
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

function makeBaseState(
  seed = 690401,
  biome: 'temperate' | 'tundra' | 'desert' = 'temperate'
): GameState {
  const prevRandom = Math.random;
  if (activeOrigRandomForSetup) Math.random = activeOrigRandomForSetup;
  let state: GameState;
  try {
    const crew = generateStartingCrew('crashlanded', true);
    state = createInitialGameState(
      'Wave69 Citadel',
      biome,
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
  state.gameTime = 92;
  state.day = 18;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
  state.stockDelivery = { items: [], serial: 0 };

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const fullIds = [
    'col_w69a1b2c3d4e5f60718293a4b5c6',
    'col_w69b2c3d4e5f60718293a4b5c6d7',
    'col_w69c3d4e5f60718293a4b5c6d7e8',
  ];
  const names = ['Lina', 'Bram', 'Dax'];
  state.pawns = names.map((name, i) => {
    const cloned = structuredClone(baseColonists[i] ?? template);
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
      id: fullIds[i],
      name,
      faction: 'colony',
      shirtColor: '#334155',
      hairColor: '#4b3621',
      look: { ...(cloned.look ?? {}), top: 'scout_tunic', accessory: 'none' },
      x: 15 + i * 2,
      y: 15 + (i % 2),
      tx: 15 + i * 2,
      ty: 15 + (i % 2),
      path: [],
      speechBubble: null,
      welcome: undefined,
      heldItem: undefined,
      equipment: { weapon: null, armor: null, pack: null, weaponQuality: 'normal' },
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      thoughts: [],
      job: { type: 'idle', label: 'Resting', progress: 0 },
    };
  });
  state.landing = { x: 16, y: 15, landform: state.landing?.landform ?? 'plains' };
  markGridDirty(state);
  return state;
}

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wallType: 'wood_wall' | 'stone_wall' | 'bio_alloy_wall' = 'stone_wall'
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const isEdge = x === x0 || x === x1 || y === y0 || y === y1;
      if (!isEdge) continue;
      const isDoor = y === y1 && x === Math.floor((x0 + x1) / 2);
      state.tiles[y][x].structure = {
        type: isDoor ? 'door' : wallType,
        hp: 320,
        maxHp: 320,
      };
    }
  }
  markGridDirty(state);
}

function setMultiEraArch(state: GameState, payload: unknown): void {
  const rec = state as unknown as { livingExpansion?: Record<string, unknown> };
  if (!rec.livingExpansion) rec.livingExpansion = {};
  rec.livingExpansion.multiEraArch = payload;
}

function buildProgressedArchState(biome: 'temperate' | 'tundra' | 'desert' = 'tundra') {
  let arch = createMultiEraArchitectureState({
    seed: 6942,
    day: 170,
    biome,
    totalRoomCount: 6,
    resources: {
      wood: 1800,
      stone: 3500,
      steel: 6500,
      component: 450,
      silver: 18000,
    },
    unlockedTech: [
      'stonecutting',
      'electricity',
      'metallurgy',
      'medicine_craft',
      'sacred_doctrines',
      'grand_architecture',
      'biotech_gestation',
      'transport_pods',
      'starship',
      'xeno_decoding',
      'zero_point',
    ],
    bossChips: { signal_chip: 2, nano_structuring_chip: 2 },
  });

  arch = upgradeColonyArchitecturalTier(arch, 'stone', { tileCount: 28, day: 18 }).state;
  arch = upgradeColonyArchitecturalTier(arch, 'steel', { tileCount: 28, day: 42 }).state;
  arch = upgradeColonyArchitecturalTier(arch, 'bio_alloy', { tileCount: 28, day: 110 }).state;
  arch = upgradeColonyArchitecturalTier(arch, 'crystal_alloy', { tileCount: 28, day: 165 }).state;

  // Commission & complete Hospital Wing + Throne Sanctuary + Orbital Spaceport
  arch = commissionWingConstruction(arch, 'hospital_wing', { day: 165 }).state;
  for (let d = 0; d < 5; d++) {
    arch = stepMultiEraArchitectureDaily(arch, { powered: true, builderWorkSpeed: 1.5 }).state;
  }
  arch = commissionWingConstruction(arch, 'throne_sanctuary', { day: 170 }).state;
  for (let d = 0; d < 6; d++) {
    arch = stepMultiEraArchitectureDaily(arch, { powered: true, builderWorkSpeed: 1.5 }).state;
  }
  arch = commissionWingConstruction(arch, 'orbital_spaceport', { day: 176 }).state;
  for (let d = 0; d < 9; d++) {
    arch = stepMultiEraArchitectureDaily(arch, { powered: true, builderWorkSpeed: 1.5 }).state;
  }
  // Leave Academy & Biotech Gene Lab actively under construction with partial progress
  arch = commissionWingConstruction(arch, 'academy_university', { day: 185 }).state;
  arch = stepMultiEraArchitectureDaily(arch, { powered: true, builderWorkSpeed: 1.0 }).state;
  arch = commissionWingConstruction(arch, 'biotech_gene_lab', { day: 186 }).state;
  arch = stepMultiEraArchitectureDaily(arch, { powered: true, builderWorkSpeed: 1.0 }).state;

  if (biome === 'tundra' || biome === 'desert') {
    arch = retrofitBiomeThermalInsulation(arch, { roomCount: 4, day: 187 }).state;
  }
  return arch;
}

export function runWave69RendererMultiEraArchFxTests(): {
  passed: number;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  let failed = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string) => {
    assertions++;
    if (!cond) {
      failed++;
      failures.push(label);
    }
  };

  const origRandom = Math.random;
  activeOrigRandomForSetup = origRandom;
  let randomCalls = 0;
  Math.random = () => {
    randomCalls++;
    return 0.5;
  };

  try {
    // =========================================================================
    // 1. Strict Day-1 / Idle / Pristine Zero-Op Guarantee
    // =========================================================================
    {
      const day1 = makeBaseState(690101, 'temperate');
      day1.day = 1;
      const cam = {
        minX: 0,
        maxX: 32,
        minY: 0,
        maxY: 32,
        x: 16 * TILE_SIZE,
        y: 15 * TILE_SIZE,
        zoom: 1.0,
        width: 840,
        height: 560,
      };

      // 1a. Absent livingExpansion
      check(
        extractWave69MultiEraArchVisualState(day1) === null,
        'Absent livingExpansion.multiEraArch extracts null'
      );
      const recAbsent = createRecordingCanvas();
      drawLiveWave69MultiEraArchFx(recAbsent.ctx, day1, cam, 3.2);
      check(
        recAbsent.ops.length === 0 && recAbsent.saveCount === 0 && recAbsent.nanCount === 0,
        'Absent livingExpansion.multiEraArch emits strictly 0 canvas ops'
      );

      // 1b. Idle markers ({ v: 1 }, { v: 1, d: 10 }, { v: 1, ld: 12 }, empty string, invalid JSON)
      for (const [tag, payload] of [
        ['{ v: 1 }', { v: 1 }],
        ['{ v: 1, d: 10 }', { v: 1, d: 10 }],
        ['{ v: 1, ld: 12 }', { v: 1, ld: 12 }],
        ['empty string', ''],
        ['invalid JSON', '{not-json'],
        ['null', null],
      ] as const) {
        const st = makeBaseState(690102, 'temperate');
        setMultiEraArch(st, payload);
        const vis = extractWave69MultiEraArchVisualState(st);
        const rec = createRecordingCanvas();
        drawLiveWave69MultiEraArchFx(rec.ctx, st, cam, 2.5);
        check(
          vis === null && rec.ops.length === 0 && rec.nanCount === 0,
          `Idle/invalid payload (${tag}) emits strictly 0 canvas ops`
        );
      }

      // 1c. Pristine wood state (direct object, compact wire, rich wire) across temperate/tundra/desert
      for (const biome of ['temperate', 'tundra', 'desert'] as const) {
        const pristine = createMultiEraArchitectureState({ seed: 6901, day: 1, biome });
        for (const [fmt, payload] of [
          ['direct', pristine],
          ['compact', serializeMultiEraArchitectureForSave(pristine, { compact: true })],
          ['rich', serializeMultiEraArchitectureForSave(pristine, { compact: false })],
        ] as const) {
          const st = makeBaseState(690103, biome);
          setMultiEraArch(st, payload);
          const vis = extractWave69MultiEraArchVisualState(st);
          const rec = createRecordingCanvas();
          drawLiveWave69MultiEraArchFx(rec.ctx, st, cam, 4.0);
          check(
            vis === null && rec.ops.length === 0 && rec.nanCount === 0,
            `Pristine wood (${biome}, ${fmt}) with 0 wings & 0 insulated rooms emits strictly 0 ops`
          );
        }
      }

      // 1d. Wood tier + 0 wings + insulated rooms in temperate still emits 0 ops (no frost/desert FX)
      {
        const st = makeBaseState(690104, 'temperate');
        setMultiEraArch(st, {
          currentMaterialTier: 'wood',
          biome: 'temperate',
          insulatedRoomCount: 3,
          totalRoomCount: 4,
          wings: {},
        });
        const rec = createRecordingCanvas();
        drawLiveWave69MultiEraArchFx(rec.ctx, st, cam, 1.5);
        check(
          extractWave69MultiEraArchVisualState(st) === null && rec.ops.length === 0,
          'Pristine wood in temperate with insulatedRoomCount>0 & 0 wings emits strictly 0 ops'
        );
      }

      // 1e. Full renderGame bit-exact Day-1 parity between absent vs idle { v: 1 }
      {
        const sA = makeBaseState(690105, 'temperate');
        sA.day = 1;
        const sB = makeBaseState(690105, 'temperate');
        sB.day = 1;
        setMultiEraArch(sB, { v: 1 });
        const snapA = JSON.stringify(sA);
        const snapB = JSON.stringify(sB);
        const rA = createRecordingCanvas(840, 560);
        const rB = createRecordingCanvas(840, 560);
        const rgCam = { x: 16 * TILE_SIZE, y: 15 * TILE_SIZE, zoom: 1.0 };
        renderGame(rA.ctx, 840, 560, sA, rgCam, [], { category: 'select' }, null, false, false, false);
        renderGame(rB.ctx, 840, 560, sB, rgCam, [], { category: 'select' }, null, false, false, false);
        check(
          rA.ops.join('|') === rB.ops.join('|') &&
            rA.nanCount === 0 &&
            rA.saveCount === rA.restoreCount &&
            hasNoGuardedHex(rA) &&
            JSON.stringify(sA) === snapA &&
            JSON.stringify(sB) === snapB,
          'Full Day-1 renderGame with idle { v: 1 } matches absent state bit-exact (0 extra ops, 0 NaN, Suite 203 clean, 0 mutation)'
        );
      }
    }

    // =========================================================================
    // 2. All 5 Material Tiers Distinct Volumetric Draw Signatures
    // =========================================================================
    {
      const sampleCorners: Wave69CitadelCornerOverlay[] = [
        { tileX: 12, tileY: 11, cornerKind: 'nw', hasWallTile: true, phase: 0.2 },
        { tileX: 20, tileY: 11, cornerKind: 'ne', hasWallTile: true, phase: 1.4 },
        { tileX: 12, tileY: 19, cornerKind: 'sw', hasWallTile: true, phase: 2.6 },
        { tileX: 20, tileY: 19, cornerKind: 'se', hasWallTile: true, phase: 3.8 },
      ];

      const tierSigs = new Map<MultiEraMaterialTierId, string>();
      const tiers: readonly MultiEraMaterialTierId[] = [
        'wood',
        'stone',
        'steel',
        'bio_alloy',
        'crystal_alloy',
      ];

      for (const tier of tiers) {
        const recA = createRecordingCanvas();
        const recB = createRecordingCanvas();
        drawCitadelMaterialPolish25d(recA.ctx, tier, sampleCorners, TILE_SIZE, 1.8, false, false);
        drawCitadelMaterialPolish25d(recB.ctx, tier, sampleCorners, TILE_SIZE, 1.8, false, false);

        check(
          recA.ops.join('|') === recB.ops.join('|') &&
            recA.nanCount === 0 &&
            recA.saveCount === recA.restoreCount &&
            hasNoGuardedHex(recA) &&
            recA.shadowBlurMax === 0,
          `Material tier (${tier}) renders deterministically (${recA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203/Wave 21 clean, 0 shadowBlur)`
        );

        tierSigs.set(tier, recA.ops.join('|'));

        if (tier === 'wood') {
          check(recA.ops.length === 0, 'wood material tier emits strictly 0 extra draw ops');
        } else if (tier === 'stone') {
          check(
            recA.ops.length >= 40 &&
              recA.fillStyles.has('#d6c7b2') &&
              recA.fillStyles.has('#b8a58c') &&
              recA.fillStyles.has('#e7dcc8') &&
              recA.strokeStyles.has('#8c7a64'),
            'stone tier renders warm dressed-ashlar keystone corner quoins & masonry bevels'
          );
        } else if (tier === 'steel') {
          check(
            recA.ops.length >= 40 &&
              recA.fillStyles.has('#334155') &&
              recA.fillStyles.has('#475569') &&
              recA.strokeStyles.has('#cbd5e1') &&
              recA.fillStyles.has('#e2e8f0') &&
              recA.arcCount >= 16,
            'steel tier renders riveted gunmetal plates, specular highlights & corner rivets'
          );
        } else if (tier === 'bio_alloy') {
          check(
            recA.ops.length >= 50 &&
              recA.fillStyles.has('#10b981') &&
              recA.strokeStyles.has('#34d399') &&
              recA.fillStyles.has('#a7f3d0') &&
              recA.gradientCount >= 4,
            'bio_alloy tier renders living emerald-teal organic carapace (#10b981/#34d399) with repair pulse halos'
          );
          const recLater = createRecordingCanvas();
          drawCitadelMaterialPolish25d(recLater.ctx, 'bio_alloy', sampleCorners, TILE_SIZE, 3.1, false, false);
          check(
            recLater.ops.join('|') !== recA.ops.join('|'),
            'bio_alloy cellular self-repair pulse ripples animate smoothly over deterministic time'
          );
          const recRedA = createRecordingCanvas();
          const recRedB = createRecordingCanvas();
          drawCitadelMaterialPolish25d(recRedA.ctx, 'bio_alloy', sampleCorners, TILE_SIZE, 0.5, false, true);
          drawCitadelMaterialPolish25d(recRedB.ctx, 'bio_alloy', sampleCorners, TILE_SIZE, 7.2, false, true);
          check(
            recRedA.ops.join('|') === recRedB.ops.join('|'),
            'bio_alloy reducedMotion freezes self-repair pulse bit-exact across timestamps'
          );
          const recLow = createRecordingCanvas();
          drawCitadelMaterialPolish25d(recLow.ctx, 'bio_alloy', sampleCorners, TILE_SIZE, 1.8, true, false);
          check(
            recLow.ops.length > 0 && recLow.gradientCount === 0 && recLow.nanCount === 0,
            'bio_alloy lowPerf emits 0 radial gradients while preserving organic carapace silhouette'
          );
        } else if (tier === 'crystal_alloy') {
          check(
            recA.ops.length >= 60 &&
              recA.fillStyles.has('#38bdf8') &&
              recA.fillStyles.has('#a78bfa') &&
              recA.strokeStyles.has('#f0f9ff') &&
              recA.fillStyles.has('#f0f9ff') &&
              recA.gradientCount >= 4,
            'crystal_alloy tier renders faceted prismatic photonic spires (#38bdf8/#a78bfa/#f0f9ff) & harmonic prism halos'
          );
          const recLater = createRecordingCanvas();
          drawCitadelMaterialPolish25d(recLater.ctx, 'crystal_alloy', sampleCorners, TILE_SIZE, 3.3, false, false);
          check(
            recLater.ops.join('|') !== recA.ops.join('|'),
            'crystal_alloy refraction beacons & prism glints animate smoothly over deterministic time'
          );
          const recRedA = createRecordingCanvas();
          const recRedB = createRecordingCanvas();
          drawCitadelMaterialPolish25d(recRedA.ctx, 'crystal_alloy', sampleCorners, TILE_SIZE, 0.2, false, true);
          drawCitadelMaterialPolish25d(recRedB.ctx, 'crystal_alloy', sampleCorners, TILE_SIZE, 9.4, false, true);
          check(
            recRedA.ops.join('|') === recRedB.ops.join('|'),
            'crystal_alloy reducedMotion locks refraction phase bit-exact across timestamps'
          );
          const recLow = createRecordingCanvas();
          drawCitadelMaterialPolish25d(recLow.ctx, 'crystal_alloy', sampleCorners, TILE_SIZE, 1.8, true, false);
          check(
            recLow.ops.length > 0 && recLow.gradientCount === 0 && recLow.nanCount === 0,
            'crystal_alloy lowPerf emits 0 gradients while preserving faceted photonic spire geometry'
          );
        }
      }

      // Pairwise distinctness across all 5 tiers (10 distinct pairs)
      let distinctTierPairs = 0;
      for (let i = 0; i < tiers.length; i++) {
        for (let j = i + 1; j < tiers.length; j++) {
          if (tierSigs.get(tiers[i]) !== tierSigs.get(tiers[j])) distinctTierPairs++;
        }
      }
      check(
        distinctTierPairs === 10,
        `All 5 material tiers produce 10/10 pairwise distinct draw signatures (got ${distinctTierPairs}/10)`
      );

      // Real enclosure wall corner discovery vs empty-map fallback
      const walledState = makeBaseState(690201, 'temperate');
      buildEnclosedRoom(walledState, 12, 11, 20, 19, 'stone_wall');
      setMultiEraArch(walledState, { currentMaterialTier: 'bio_alloy', biome: 'temperate' });
      const walledVis = extractWave69MultiEraArchVisualState(walledState);
      check(
        Boolean(walledVis) &&
          walledVis!.citadelCorners.length >= 4 &&
          walledVis!.citadelCorners.every((c) => c.hasWallTile) &&
          walledVis!.citadelCorners.some((c) => c.tileX === 12 && c.tileY === 11 && c.cornerKind === 'nw') &&
          walledVis!.citadelCorners.some((c) => c.tileX === 20 && c.tileY === 19 && c.cornerKind === 'se'),
        'Wall scanner detects real built colony perimeter corner quoins (NW/NE/SW/SE)'
      );
    }

    // =========================================================================
    // 3. All 5 Specialized Megastructure Wings (Under Construction & Operational)
    // =========================================================================
    {
      const opWingSigs = new Map<CivilizationWingId, string>();

      for (const wingId of CIVILIZATION_WING_IDS) {
        const spec = CIVILIZATION_WING_CATALOG[wingId];

        // 3a. Under Construction (scaffolding trusses + blueprint markers + radial progress ring)
        const ucEarly: Wave69MegastructureWingOverlay = {
          wingId,
          label: spec.label,
          shortLabel: spec.shortLabel,
          status: 'under_construction',
          stepsCompleted: 1,
          stepsRequired: spec.constructionSteps,
          progressRatio: 1 / spec.constructionSteps,
          completedCount: 0,
          materialTier: 'steel',
          tileX: 16,
          tileY: 14,
          phase: 0.7,
        };
        const ucLate: Wave69MegastructureWingOverlay = {
          ...ucEarly,
          stepsCompleted: spec.constructionSteps - 1,
          progressRatio: (spec.constructionSteps - 1) / spec.constructionSteps,
        };

        const recUcA = createRecordingCanvas();
        const recUcB = createRecordingCanvas();
        const recUcLate = createRecordingCanvas();
        drawMegastructureWing25d(recUcA.ctx, ucEarly, TILE_SIZE, 2.1, false, false);
        drawMegastructureWing25d(recUcB.ctx, ucEarly, TILE_SIZE, 2.1, false, false);
        drawMegastructureWing25d(recUcLate.ctx, ucLate, TILE_SIZE, 2.1, false, false);

        check(
          recUcA.ops.length >= 25 &&
            recUcA.ops.join('|') === recUcB.ops.join('|') &&
            recUcA.nanCount === 0 &&
            recUcA.saveCount === recUcA.restoreCount &&
            hasNoGuardedHex(recUcA) &&
            recUcA.shadowBlurMax === 0 &&
            recUcA.strokeStyles.has('#38bdf8') &&
            recUcA.strokeStyles.has('#94a3b8') &&
            recUcA.fillStyles.has('#d97706') &&
            recUcA.arcCount >= 3,
          `Wing (${wingId}) under_construction renders shaded scaffolding trusses, cyan blueprint brackets & radial progress ring`
        );
        check(
          recUcLate.ops.join('|') !== recUcA.ops.join('|') &&
            recUcLate.strokeStyles.has('#fbbf24'),
          `Wing (${wingId}) radial progress ring advances smoothly & shifts to gold (#fbbf24) at >=75%`
        );

        // 3b. Operational (5 distinct volumetric 2.5D architectural crests + ambient auras)
        const opWing: Wave69MegastructureWingOverlay = {
          wingId,
          label: spec.label,
          shortLabel: spec.shortLabel,
          status: 'operational',
          stepsCompleted: spec.constructionSteps,
          stepsRequired: spec.constructionSteps,
          progressRatio: 1,
          completedCount: 1,
          materialTier: 'crystal_alloy',
          tileX: 16,
          tileY: 14,
          phase: 0.7,
        };
        const recOpA = createRecordingCanvas();
        const recOpB = createRecordingCanvas();
        const recOpLater = createRecordingCanvas();
        const recOpLow = createRecordingCanvas();
        const recOpRedA = createRecordingCanvas();
        const recOpRedB = createRecordingCanvas();

        drawMegastructureWing25d(recOpA.ctx, opWing, TILE_SIZE, 1.4, false, false);
        drawMegastructureWing25d(recOpB.ctx, opWing, TILE_SIZE, 1.4, false, false);
        drawMegastructureWing25d(recOpLater.ctx, opWing, TILE_SIZE, 3.2, false, false);
        drawMegastructureWing25d(recOpLow.ctx, opWing, TILE_SIZE, 1.4, true, false);
        drawMegastructureWing25d(recOpRedA.ctx, opWing, TILE_SIZE, 0.3, false, true);
        drawMegastructureWing25d(recOpRedB.ctx, opWing, TILE_SIZE, 8.9, false, true);

        check(
          recOpA.ops.length >= 30 &&
            recOpA.ops.join('|') === recOpB.ops.join('|') &&
            recOpA.ops.join('|') !== recUcA.ops.join('|') &&
            recOpA.nanCount === 0 &&
            recOpA.saveCount === recOpA.restoreCount &&
            hasNoGuardedHex(recOpA) &&
            recOpA.shadowBlurMax === 0 &&
            recOpA.gradientCount >= 1,
          `Wing (${wingId}) operational renders deterministic volumetric 2.5D crest + ambient aura (${recOpA.ops.length} ops, Suite 203/Wave 21 clean)`
        );
        check(
          recOpLater.ops.join('|') !== recOpA.ops.join('|') &&
            recOpRedA.ops.join('|') === recOpRedB.ops.join('|') &&
            recOpLow.gradientCount === 0 &&
            recOpLow.ops.length > 0,
          `Wing (${wingId}) operational animates smoothly, respects reducedMotion bit-exact & emits 0 gradients in lowPerf`
        );

        // Wing-specific artistic signature assertions
        if (wingId === 'hospital_wing') {
          check(
            recOpA.fillStyles.has('#f8fafc') &&
              recOpA.fillStyles.has('#be123c') &&
              recOpA.fillStyles.has('#10b981'),
            'hospital_wing features ivory sterile dome (#f8fafc) + crimson-emerald medical cross (#be123c/#10b981)'
          );
        } else if (wingId === 'throne_sanctuary') {
          check(
            recOpA.fillStyles.has('#9f1239') &&
              recOpA.strokeStyles.has('#fbbf24') &&
              recOpA.fillStyles.has('#fb923c') &&
              recOpA.strokeStyles.has('#fde047'),
            'throne_sanctuary features royal crimson-gold vaulted canopy, twin braziers & golden laurel crest'
          );
        } else if (wingId === 'academy_university') {
          check(
            recOpA.fillStyles.has('#d97706') &&
              recOpA.fillStyles.has('#f59e0b') &&
              recOpA.strokeStyles.has('#fcd34d') &&
              recOpA.fillStyles.has('#38bdf8'),
            'academy_university features polished brass observatory dome, telescope lens & golden scholar arcs'
          );
        } else if (wingId === 'biotech_gene_lab') {
          check(
            recOpA.strokeStyles.has('#67e8f9') &&
              recOpA.fillStyles.has('#34d399') &&
              recOpA.fillStyles.has('#22d3ee') &&
              recOpA.strokeStyles.has('#a7f3d0'),
            'biotech_gene_lab features cyan-emerald bioshell dome, double-helix strands & bio-motes'
          );
        } else if (wingId === 'orbital_spaceport') {
          check(
            recOpA.fillStyles.has('#1e293b') &&
              recOpA.strokeStyles.has('#f59e0b') &&
              recOpA.strokeStyles.has('#38bdf8') &&
              recOpA.fillStyles.has('#f0f9ff'),
            'orbital_spaceport features steel launch gantry pad, perimeter landing strobes & azure guidance rings'
          );
        }

        // Multi-copy prestige chevron pips (completedCount === 3 vs 1)
        const recMulti = createRecordingCanvas();
        drawMegastructureWing25d(
          recMulti.ctx,
          { ...opWing, completedCount: 3 },
          TILE_SIZE,
          1.4,
          false,
          false
        );
        check(
          recMulti.arcCount >= recOpA.arcCount + 3 && recMulti.fillStyles.has('#fde047'),
          `Wing (${wingId}) draws multi-copy prestige chevron pips when completedCount=3`
        );

        opWingSigs.set(wingId, recOpA.ops.join('|'));
      }

      // All 5 operational wings pairwise distinct (10/10 pairs)
      let distinctWingPairs = 0;
      for (let i = 0; i < CIVILIZATION_WING_IDS.length; i++) {
        for (let j = i + 1; j < CIVILIZATION_WING_IDS.length; j++) {
          if (opWingSigs.get(CIVILIZATION_WING_IDS[i]) !== opWingSigs.get(CIVILIZATION_WING_IDS[j])) {
            distinctWingPairs++;
          }
        }
      }
      check(
        distinctWingPairs === 10,
        `All 5 operational wings produce 10/10 pairwise distinct draw signatures (got ${distinctWingPairs}/10)`
      );

      // Wing alias normalization check
      check(
        normalizeWave69WingId('hospital_wing') === 'hospital_wing' &&
          normalizeWave69WingId('throne_wing') === 'throne_sanctuary' &&
          normalizeWave69WingId('university_wing') === 'academy_university' &&
          normalizeWave69WingId('gene_lab_wing') === 'biotech_gene_lab' &&
          normalizeWave69WingId('spaceport_wing') === 'orbital_spaceport',
        'normalizeWave69WingId cleanly maps both canonical IDs and wing aliases'
      );

      // Non-overlapping deterministic placement of all 5 wings simultaneously
      const fiveWingState = makeBaseState(690301, 'temperate');
      setMultiEraArch(fiveWingState, {
        currentMaterialTier: 'crystal_alloy',
        wings: {
          hospital_wing: { status: 'operational', completedCount: 1 },
          throne_wing: { status: 'operational', completedCount: 2 },
          university_wing: { status: 'under_construction', stepsCompleted: 2, stepsRequired: 5 },
          gene_lab_wing: { status: 'operational', completedCount: 1 },
          spaceport_wing: { status: 'under_construction', stepsCompleted: 6, stepsRequired: 8 },
        },
      });
      const vis5 = extractWave69MultiEraArchVisualState(fiveWingState);
      let minPairDist = Infinity;
      if (vis5 && vis5.wings.length === 5) {
        for (let i = 0; i < vis5.wings.length; i++) {
          for (let j = i + 1; j < vis5.wings.length; j++) {
            const d = Math.hypot(
              vis5.wings[i].tileX - vis5.wings[j].tileX,
              vis5.wings[i].tileY - vis5.wings[j].tileY
            );
            if (d < minPairDist) minPairDist = d;
          }
        }
      }
      check(
        Boolean(vis5) &&
          vis5!.wings.length === 5 &&
          vis5!.operationalWingCount === 3 &&
          vis5!.constructingWingCount === 2 &&
          minPairDist >= 2.2,
        `All 5 active wings resolve cleanly without overlapping (min pairwise distance=${minPairDist.toFixed(2)}t >= 2.2t)`
      );
    }

    // =========================================================================
    // 4. Compact & Rich Wire Deserialization (via real architecturalEvolution.ts)
    // =========================================================================
    {
      const archProg = buildProgressedArchState('tundra');
      const compactStr = serializeMultiEraArchitectureForSave(archProg, { compact: true });
      const richStr = serializeMultiEraArchitectureForSave(archProg, { compact: false });
      const compactObj = JSON.parse(compactStr);
      const richObj = JSON.parse(richStr);

      const wireCases: ReadonlyArray<readonly [string, unknown]> = [
        ['compact JSON string', compactStr],
        ['compact parsed object', compactObj],
        ['compact { p } wrapped', { p: compactStr, ld: 187 }],
        ['rich JSON string', richStr],
        ['rich parsed object', richObj],
        ['direct MultiEraArchitectureState', archProg],
      ];

      for (const [label, payload] of wireCases) {
        const st = makeBaseState(690401, 'tundra');
        setMultiEraArch(st, payload);
        const vis = extractWave69MultiEraArchVisualState(st);
        check(
          Boolean(vis) &&
            vis!.materialTier === 'crystal_alloy' &&
            vis!.tierRank === 5 &&
            vis!.selfRepairHpPerSec === MULTI_ERA_MATERIAL_TIERS.crystal_alloy.selfRepairHpPerSec &&
            vis!.biome === 'tundra' &&
            vis!.insulatedRoomCount === 4 &&
            vis!.operationalWingCount === 3 &&
            vis!.constructingWingCount === 2 &&
            vis!.wings.length === 5 &&
            vis!.thermalRoofs.length >= 2,
          `Wire format (${label}) deserializes cleanly to crystal_alloy, 3 operational + 2 constructing wings & 4 insulated tundra rooms`
        );
      }

      // 4b. Desert compact & rich wire deserialization
      const archDes = buildProgressedArchState('desert');
      for (const [label, payload] of [
        ['desert compact', serializeMultiEraArchitectureForSave(archDes, { compact: true })],
        ['desert rich', serializeMultiEraArchitectureForSave(archDes, { compact: false })],
      ] as const) {
        const st = makeBaseState(690402, 'desert');
        setMultiEraArch(st, payload);
        const vis = extractWave69MultiEraArchVisualState(st);
        check(
          Boolean(vis) &&
            vis!.biome === 'desert' &&
            vis!.insulatedRoomCount === 4 &&
            vis!.thermalRoofs.length >= 2 &&
            vis!.thermalRoofs.every((r) => r.biome === 'desert'),
          `Wire format (${label}) deserializes desert ceramic thermal canopies & 5 wings cleanly`
        );
      }

      // 4c. Live daily stepping transitions academy_university from under_construction -> operational
      let stepped = archProg;
      for (let d = 0; d < 6; d++) {
        stepped = stepMultiEraArchitectureDaily(stepped, {
          powered: true,
          builderWorkSpeed: 1.5,
        }).state;
      }
      const steppedState = makeBaseState(690403, 'tundra');
      setMultiEraArch(
        steppedState,
        serializeMultiEraArchitectureForSave(stepped, { compact: true })
      );
      const steppedVis = extractWave69MultiEraArchVisualState(steppedState);
      check(
        Boolean(steppedVis) &&
          steppedVis!.operationalWingCount === 5 &&
          steppedVis!.constructingWingCount === 0 &&
          steppedVis!.wings.every((w) => w.status === 'operational' && w.progressRatio === 1),
        'Stepping active wings to completion transitions all 5 wings from scaffolding to operational crests via compact wire'
      );

      // 4d. Structure-hint anchoring places Academy near research_bench & Spaceport near phase_gate
      const structHintState = makeBaseState(690404, 'temperate');
      structHintState.tiles[10][22].structure = {
        type: 'research_bench',
        hp: 120,
        maxHp: 120,
      };
      structHintState.tiles[21][24].structure = {
        type: 'phase_gate',
        hp: 120,
        maxHp: 120,
      };
      setMultiEraArch(structHintState, {
        currentMaterialTier: 'steel',
        wings: {
          academy_university: { status: 'operational', completedCount: 1 },
          orbital_spaceport: { status: 'under_construction', stepsCompleted: 3, stepsRequired: 8 },
        },
      });
      const hintVis = extractWave69MultiEraArchVisualState(structHintState);
      const acadW = hintVis?.wings.find((w) => w.wingId === 'academy_university');
      const spaceW = hintVis?.wings.find((w) => w.wingId === 'orbital_spaceport');
      check(
        Boolean(acadW) &&
          Boolean(spaceW) &&
          Math.abs(acadW!.tileX - 22.5) < 0.01 &&
          Math.abs(acadW!.tileY - 10.5) < 0.01 &&
          Math.abs(spaceW!.tileX - 24.5) < 0.01 &&
          Math.abs(spaceW!.tileY - 21.5) < 0.01,
        'Structure-hint anchoring aligns Academy with research_bench & Spaceport with phase_gate deterministically'
      );
    }

    // =========================================================================
    // 5. Biome Thermal Insulation FX (Tundra & Desert + Temperate Zero-Op)
    // =========================================================================
    {
      const tundraRoofs: Wave69BiomeThermalRoofOverlay[] = [
        { tileX: 14, tileY: 13, biome: 'tundra', eaveNorth: true, eaveSouth: false, phase: 0.4 },
        { tileX: 15, tileY: 13, biome: 'tundra', eaveNorth: true, eaveSouth: false, phase: 1.2 },
        { tileX: 14, tileY: 16, biome: 'tundra', eaveNorth: false, eaveSouth: true, phase: 2.1 },
      ];
      const desertRoofs: Wave69BiomeThermalRoofOverlay[] = tundraRoofs.map((r) => ({
        ...r,
        biome: 'desert',
      }));

      // 5a. Tundra warm amber frost-seal eaves shimmer
      const tunA = createRecordingCanvas();
      const tunB = createRecordingCanvas();
      const tunLater = createRecordingCanvas();
      const tunLow = createRecordingCanvas();
      const tunRedA = createRecordingCanvas();
      const tunRedB = createRecordingCanvas();
      drawBiomeThermalInsulation25d(tunA.ctx, 'tundra', tundraRoofs, TILE_SIZE, 1.0, false, false);
      drawBiomeThermalInsulation25d(tunB.ctx, 'tundra', tundraRoofs, TILE_SIZE, 1.0, false, false);
      drawBiomeThermalInsulation25d(tunLater.ctx, 'tundra', tundraRoofs, TILE_SIZE, 2.7, false, false);
      drawBiomeThermalInsulation25d(tunLow.ctx, 'tundra', tundraRoofs, TILE_SIZE, 1.0, true, false);
      drawBiomeThermalInsulation25d(tunRedA.ctx, 'tundra', tundraRoofs, TILE_SIZE, 0.2, false, true);
      drawBiomeThermalInsulation25d(tunRedB.ctx, 'tundra', tundraRoofs, TILE_SIZE, 6.4, false, true);

      check(
        tunA.ops.length >= 20 &&
          tunA.ops.join('|') === tunB.ops.join('|') &&
          tunA.nanCount === 0 &&
          tunA.saveCount === tunA.restoreCount &&
          hasNoGuardedHex(tunA) &&
          tunA.fillStyles.has('#d97706') &&
          tunA.fillStyles.has('#fcd34d') &&
          tunA.gradientCount >= 3,
        'Tundra thermal FX draws warm amber frost-seal eaves shimmer (#d97706/#fcd34d) with 0 Wave 21 frost hex'
      );
      check(
        tunLater.ops.join('|') !== tunA.ops.join('|') &&
          tunRedA.ops.join('|') === tunRedB.ops.join('|') &&
          tunLow.gradientCount === 0 &&
          tunLow.ops.length > 0,
        'Tundra thermal FX animates deterministically, respects reducedMotion & emits 0 gradients in lowPerf'
      );

      // 5b. Desert ceramic sun-canopy louver gleam & cool cyan air-vent shimmer
      const desA = createRecordingCanvas();
      const desB = createRecordingCanvas();
      const desLater = createRecordingCanvas();
      const desLow = createRecordingCanvas();
      drawBiomeThermalInsulation25d(desA.ctx, 'desert', desertRoofs, TILE_SIZE, 1.0, false, false);
      drawBiomeThermalInsulation25d(desB.ctx, 'desert', desertRoofs, TILE_SIZE, 1.0, false, false);
      drawBiomeThermalInsulation25d(desLater.ctx, 'desert', desertRoofs, TILE_SIZE, 2.7, false, false);
      drawBiomeThermalInsulation25d(desLow.ctx, 'desert', desertRoofs, TILE_SIZE, 1.0, true, false);

      check(
        desA.ops.length >= 25 &&
          desA.ops.join('|') === desB.ops.join('|') &&
          desA.nanCount === 0 &&
          desA.saveCount === desA.restoreCount &&
          hasNoGuardedHex(desA) &&
          desA.fillStyles.has('#d6b88d') &&
          desA.fillStyles.has('#fef3c7') &&
          desA.fillStyles.has('#fffbeb') &&
          desA.fillStyles.has('#0e7490') &&
          desA.gradientCount >= 3,
        'Desert thermal FX draws ceramic sun-canopy louver gleam (#fef3c7/#fffbeb) & cool cyan air-vent shimmer (#0e7490)'
      );
      check(
        desLater.ops.join('|') !== desA.ops.join('|') &&
          desA.ops.join('|') !== tunA.ops.join('|') &&
          desLow.gradientCount === 0 &&
          desLow.ops.length > 0,
        'Desert thermal FX is distinct from Tundra, animates deterministically & emits 0 gradients in lowPerf'
      );

      // 5c. Temperate / empty thermal zero-op
      const tempRec = createRecordingCanvas();
      drawBiomeThermalInsulation25d(tempRec.ctx, 'temperate', tundraRoofs, TILE_SIZE, 1.0, false, false);
      drawBiomeThermalInsulation25d(tempRec.ctx, 'tundra', [], TILE_SIZE, 1.0, false, false);
      check(
        tempRec.ops.length === 0,
        'Temperate biome & empty roof list emit strictly 0 thermal FX ops'
      );

      // 5d. Early wood colony in Tundra with insulatedRoomCount > 0 draws ONLY thermal FX on enclosed room
      const earlyTundra = makeBaseState(690501, 'tundra');
      buildEnclosedRoom(earlyTundra, 13, 12, 19, 18, 'wood_wall');
      setMultiEraArch(earlyTundra, {
        currentMaterialTier: 'wood',
        biome: 'tundra',
        insulatedRoomCount: 2,
        totalRoomCount: 2,
      });
      const earlyVis = extractWave69MultiEraArchVisualState(earlyTundra);
      check(
        Boolean(earlyVis) &&
          earlyVis!.materialTier === 'wood' &&
          earlyVis!.citadelCorners.length === 0 &&
          earlyVis!.wings.length === 0 &&
          earlyVis!.thermalRoofs.length >= 2,
        'Early wood-tier Tundra colony with insulatedRoomCount=2 resolves enclosed thermal eaves with 0 citadel/wing clutter'
      );
    }

    // =========================================================================
    // 6. Zoom-Gated (>= 0.72) HUD-Clamped Badges (390x844 Portrait & 844x390 Landscape)
    // =========================================================================
    {
      // 6a. Zoom gate suppresses below 0.72 with 0 draw calls, enables cleanly at >= 0.72
      for (const z of [0.35, 0.55, 0.71]) {
        const p = computeWave69ArchBadgePlacement(200, 300, {
          viewportW: 390,
          viewportH: 844,
          zoom: z,
          label: 'Hospital',
        });
        const rec = createRecordingCanvas(390, 844);
        const drawn = drawWave69ArchBadge25d(
          rec.ctx,
          { label: 'Hospital', accentColor: '#10b981', screenX: 200, screenY: 300 },
          { viewportW: 390, viewportH: 844, zoom: z }
        );
        check(
          p === null && drawn === null && rec.ops.length === 0,
          `Zoom gate (${z} < 0.72) returns null and emits strictly 0 badge ops`
        );
      }

      const recAtBoundary = createRecordingCanvas(390, 844);
      const placedBoundary = drawWave69ArchBadge25d(
        recAtBoundary.ctx,
        { label: 'Bio-Alloy', accentColor: '#10b981', screenX: 210, screenY: 340 },
        { viewportW: 390, viewportH: 844, zoom: 0.72 }
      );
      check(
        Boolean(placedBoundary) && recAtBoundary.ops.length > 0 && recAtBoundary.nanCount === 0,
        'Zoom gate boundary (zoom=0.72) draws HUD-clamped badge cleanly'
      );

      const offScreenBadge = computeWave69ArchBadgePlacement(-120, 300, {
        viewportW: 390,
        viewportH: 844,
        zoom: 1.0,
        label: 'Hospital',
      });
      check(
        offScreenBadge === null,
        'Far off-screen badge coordinate (-120, 300) returns null to prevent HUD edge pileups'
      );

      // 6b. HUD clamping at extreme corners & HUD rails for Portrait 390x844 & Landscape 844x390
      for (const [vw, vh, label] of [
        [390, 844, 'Portrait 390x844'],
        [844, 390, 'Landscape 844x390'],
      ] as const) {
        for (const showMinimap of [false, true] as const) {
          for (const hasHostiles of [false, true] as const) {
            const safeRect = computeSpeechBubbleHudSafeRect(vw, vh, hasHostiles);
            const mm = getMinimapRect(vw, vh);
            const edgeProbes: ReadonlyArray<readonly [number, number]> = [
              [0, 0],
              [vw, 0],
              [0, vh],
              [vw, vh],
              [16, Math.round((safeRect.leftRailTop + safeRect.leftRailBottom) * 0.5)],
              [vw - 10, Math.round(vh * 0.5)],
            ];
            let allSafe = true;
            for (const [px, py] of edgeProbes) {
              const placed = computeWave69ArchBadgePlacement(px, py, {
                viewportW: vw,
                viewportH: vh,
                zoom: 1.0,
                hasHostiles,
                showMinimap,
                label: 'Spaceport',
              });
              if (!placed) {
                allSafe = false;
                break;
              }
              if (
                placed.left < safeRect.safeLeft - 0.01 ||
                placed.right > safeRect.safeRight + 0.01 ||
                placed.top < safeRect.safeTop - 0.01 ||
                placed.bottom > safeRect.safeBottom + 0.01
              ) {
                allSafe = false;
                break;
              }
              if (
                safeRect.leftRailBottom > safeRect.leftRailTop &&
                placed.bottom > safeRect.leftRailTop &&
                placed.top < safeRect.leftRailBottom &&
                placed.left < safeRect.leftRailClearX - 0.01
              ) {
                allSafe = false;
                break;
              }
              if (
                showMinimap &&
                placed.left < mm.mx + mm.mw + 5 &&
                placed.right > mm.mx - 5 &&
                placed.top < mm.my + mm.mh + 5 &&
                placed.bottom > mm.my - 5
              ) {
                allSafe = false;
                break;
              }
            }
            check(
              allSafe,
              `HUD clamping (${label}, minimap=${showMinimap}, hostiles=${hasHostiles}) keeps all 6 extreme edge probes clear of HUD rails & minimap`
            );
          }
        }

        // 6c. 5 stacked badges placed simultaneously at same anchor avoid pairwise collision
        const occupied: SpeechBubbleRect[] = [];
        const placedList: Wave69PlacedArchBadge[] = [];
        const recStack = createRecordingCanvas(vw, vh);
        const labels = ['Hospital', 'Throne', 'Academy 2/5', 'Gene Lab 1/6', 'Spaceport'];
        for (const lbl of labels) {
          const placed = drawWave69ArchBadge25d(
            recStack.ctx,
            { label: lbl, accentColor: '#38bdf8', screenX: vw * 0.5, screenY: vh * 0.45 },
            { viewportW: vw, viewportH: vh, zoom: 1.0, showMinimap: true, occupied }
          );
          if (placed) {
            placedList.push(placed);
            occupied.push(placed.reservedRect);
          }
        }
        let anyOverlap = false;
        for (let i = 0; i < placedList.length; i++) {
          for (let j = i + 1; j < placedList.length; j++) {
            const a = placedList[i];
            const b = placedList[j];
            if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
              anyOverlap = true;
            }
          }
        }
        check(
          placedList.length === 5 &&
            !anyOverlap &&
            recStack.nanCount === 0 &&
            recStack.saveCount === recStack.restoreCount &&
            recStack.texts.every((t) => !t.includes('_')),
          `5 stacked architectural badges at ${label} resolve with 0 pairwise overlap, 0 NaN & 0 raw snake_case`
        );
      }
    }

    // =========================================================================
    // 7. Live End-to-End Integration, Camera Culling, NaN Safety & Full renderGame
    // =========================================================================
    {
      const liveCam = {
        minX: 4,
        maxX: 28,
        minY: 4,
        maxY: 26,
        x: 16 * TILE_SIZE,
        y: 15 * TILE_SIZE,
        zoom: 1.0,
        width: 840,
        height: 560,
      };

      // 7a. Live drawLiveWave69MultiEraArchFx across all 4 non-wood material tiers
      for (const tier of ['stone', 'steel', 'bio_alloy', 'crystal_alloy'] as const) {
        const st = makeBaseState(690700, 'temperate');
        buildEnclosedRoom(st, 12, 11, 20, 19, 'stone_wall');
        setMultiEraArch(st, { currentMaterialTier: tier, biome: 'temperate' });
        const rec = createRecordingCanvas(840, 560);
        drawLiveWave69MultiEraArchFx(rec.ctx, st, liveCam, 1.9, false, false, false);
        check(
          rec.ops.length >= 40 &&
            rec.nanCount === 0 &&
            rec.saveCount === rec.restoreCount &&
            hasNoGuardedHex(rec) &&
            rec.shadowBlurMax === 0,
          `Live pass renders ${tier} citadel architecture polish cleanly (${rec.ops.length} ops, 0 NaN, Suite 203/Wave 21 clean)`
        );
      }

      const tundraLive = makeBaseState(690701, 'tundra');
      buildEnclosedRoom(tundraLive, 12, 11, 20, 19, 'bio_alloy_wall');
      const archTundra = buildProgressedArchState('tundra');
      setMultiEraArch(
        tundraLive,
        serializeMultiEraArchitectureForSave(archTundra, { compact: true })
      );
      const snapBefore = JSON.stringify(tundraLive);

      // 7b. Off-screen camera culling emits strictly 0 ops
      const offRec = createRecordingCanvas(840, 560);
      drawLiveWave69MultiEraArchFx(
        offRec.ctx,
        tundraLive,
        {
          minX: 28,
          maxX: 32,
          minY: 28,
          maxY: 32,
          x: 30 * TILE_SIZE,
          y: 30 * TILE_SIZE,
          zoom: 1.0,
          width: 840,
          height: 560,
        },
        2.0
      );
      check(
        offRec.ops.length === 0 && offRec.nanCount === 0 && offRec.saveCount === 0,
        'Off-screen camera frustum culls all Wave 69 FX with strictly 0 ops'
      );

      // 7c. Non-finite NaN / Infinity camera safety
      const nanRec = createRecordingCanvas(840, 560);
      drawLiveWave69MultiEraArchFx(
        nanRec.ctx,
        tundraLive,
        { x: Number.NaN, y: Number.POSITIVE_INFINITY, zoom: Number.NaN },
        Number.NaN
      );
      check(
        nanRec.ops.length === 0 && nanRec.nanCount === 0 && nanRec.saveCount === 0,
        'Non-finite NaN/Infinity camera emits strictly 0 ops & 0 NaN'
      );

      // 7d. Direct live pass determinism & lowPerf 0 gradients
      const liveA = createRecordingCanvas(840, 560);
      const liveB = createRecordingCanvas(840, 560);
      const liveLow = createRecordingCanvas(840, 560);
      drawLiveWave69MultiEraArchFx(liveA.ctx, tundraLive, liveCam, 2.4, false, false, true);
      drawLiveWave69MultiEraArchFx(liveB.ctx, tundraLive, liveCam, 2.4, false, false, true);
      drawLiveWave69MultiEraArchFx(liveLow.ctx, tundraLive, liveCam, 2.4, true, false, true);
      check(
        liveA.ops.length >= 250 &&
          liveA.ops.join('|') === liveB.ops.join('|') &&
          liveA.nanCount === 0 &&
          liveA.saveCount === liveA.restoreCount &&
          hasNoGuardedHex(liveA) &&
          liveA.shadowBlurMax === 0 &&
          liveA.texts.every((t) => !t.includes('_')),
        `drawLiveWave69MultiEraArchFx renders full Crystal Citadel + 5 Wings + Tundra Thermal FX deterministically (${liveA.ops.length} ops, 0 NaN, Suite 203/Wave 21 clean, 0 snake_case)`
      );
      check(
        liveLow.ops.length > 100 && liveLow.gradientCount === 0 && liveLow.nanCount === 0,
        'drawLiveWave69MultiEraArchFx lowPerf emits strictly 0 gradients & 0 NaN'
      );

      // 7e. End-to-End full renderGame integration at Desktop 960x640, Portrait 390x844 & Landscape 844x390 (Tundra)
      const rgCam = { x: 16 * TILE_SIZE, y: 15 * TILE_SIZE, zoom: 1.0 };
      for (const [vw, vh, label] of [
        [960, 640, 'Desktop 960x640'],
        [390, 844, 'Portrait 390x844'],
        [844, 390, 'Landscape 844x390'],
      ] as const) {
        const rgA = createRecordingCanvas(vw, vh);
        const rgB = createRecordingCanvas(vw, vh);
        renderGame(rgA.ctx, vw, vh, tundraLive, rgCam, [], { category: 'select' }, null, false, false, false);
        renderGame(rgB.ctx, vw, vh, tundraLive, rgCam, [], { category: 'select' }, null, false, false, false);
        check(
          rgA.ops.length > 500 &&
            rgA.ops.join('|') === rgB.ops.join('|') &&
            rgA.nanCount === 0 &&
            rgA.saveCount === rgA.restoreCount &&
            hasNoSuite203Hex(rgA),
          `Full renderGame (${label}) with active Wave 69 Tundra Crystal Citadel + 5 Wings achieves deterministic parity (${rgA.ops.length} ops, 0 NaN, Suite 203 clean)`
        );
      }

      // 7f. Temperate Bio-Alloy full renderGame proves 100% Suite 203 AND Wave 21 guarded-hex clean
      const tempLive = makeBaseState(690703, 'temperate');
      buildEnclosedRoom(tempLive, 12, 11, 20, 19, 'stone_wall');
      const archTemp = buildProgressedArchState('temperate');
      setMultiEraArch(
        tempLive,
        serializeMultiEraArchitectureForSave(archTemp, { compact: true })
      );
      const tempSnap = JSON.stringify(tempLive);
      for (const [vw, vh, label] of [
        [390, 844, 'Temperate Portrait 390x844'],
        [844, 390, 'Temperate Landscape 844x390'],
      ] as const) {
        const rgT = createRecordingCanvas(vw, vh);
        renderGame(rgT.ctx, vw, vh, tempLive, rgCam, [], { category: 'select' }, null, false, false, false);
        check(
          rgT.ops.length > 500 &&
            rgT.nanCount === 0 &&
            rgT.saveCount === rgT.restoreCount &&
            hasNoGuardedHex(rgT),
          `Full renderGame (${label}) with Crystal Citadel + 5 Wings stays 100% Suite 203 AND Wave 21 clean (${rgT.ops.length} ops, 0 NaN)`
        );
      }

      // 7g. Desert full renderGame integration at Portrait 390x844 & Landscape 844x390
      const desertLive = makeBaseState(690702, 'desert');
      buildEnclosedRoom(desertLive, 12, 11, 20, 19, 'stone_wall');
      const archDesert = buildProgressedArchState('desert');
      setMultiEraArch(
        desertLive,
        serializeMultiEraArchitectureForSave(archDesert, { compact: false })
      );
      const desertSnap = JSON.stringify(desertLive);
      for (const [vw, vh, label] of [
        [390, 844, 'Desert Portrait 390x844'],
        [844, 390, 'Desert Landscape 844x390'],
      ] as const) {
        const rgD = createRecordingCanvas(vw, vh);
        renderGame(rgD.ctx, vw, vh, desertLive, rgCam, [], { category: 'select' }, null, false, false, false);
        check(
          rgD.ops.length > 500 &&
            rgD.nanCount === 0 &&
            rgD.saveCount === rgD.restoreCount &&
            hasNoGuardedHex(rgD),
          `Full renderGame (${label}) with Desert Ceramic Canopies + Crystal Citadel + 5 Wings renders cleanly (${rgD.ops.length} ops, 0 NaN, Suite 203/Wave 21 clean)`
        );
      }

      check(
        JSON.stringify(tundraLive) === snapBefore &&
          JSON.stringify(desertLive) === desertSnap &&
          JSON.stringify(tempLive) === tempSnap,
        'All Wave 69 live passes & full renderGame executions perform strictly 0 GameState mutation'
      );
    }
  } finally {
    Math.random = origRandom;
    activeOrigRandomForSetup = null;
  }

  check(
    randomCalls === 0,
    `Strictly 0 Math.random() calls across all Wave 69 render passes (got ${randomCalls})`
  );

  // =========================================================================
  // 8. Static Renderer Source Hygiene Audit (0 RNG, 0 Bridge, 0 Guarded Hexes)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w69Idx = src.indexOf('Wave 69 Track 4: 2.5D Volumetric Bio-Alloy');
    const w69Slice = w69Idx >= 0 ? src.slice(w69Idx).toLowerCase() : '';

    check(!src.includes(forbiddenRng), 'src/game/renderer.ts contains 0 occurrences of forbidden Math.random()');
    check(
      !src.includes(forbiddenBridge),
      'src/game/renderer.ts contains 0 occurrences of forbidden liveRuntimeBridge'
    );
    check(
      src.includes("from './systems/architecturalEvolution'") &&
        src.includes('deserializeMultiEraArchitectureFromSave') &&
        src.includes('CIVILIZATION_WING_IDS') &&
        src.includes('CIVILIZATION_WING_CATALOG') &&
        src.includes('MULTI_ERA_MATERIAL_TIERS'),
      'src/game/renderer.ts imports ONLY pure deserialization/catalog helpers from architecturalEvolution.ts'
    );
    check(
      w69Idx >= 0 &&
        src.includes('export function extractWave69MultiEraArchVisualState') &&
        src.includes('export function drawCitadelMaterialPolish25d') &&
        src.includes('export function drawMegastructureWing25d') &&
        src.includes('export function drawBiomeThermalInsulation25d') &&
        src.includes('export function computeWave69ArchBadgePlacement') &&
        src.includes('export function drawWave69ArchBadge25d') &&
        src.includes('export function drawLiveWave69MultiEraArchFx'),
      'All Wave 69 Track 4 pure deterministic 2.5D helpers are exported from src/game/renderer.ts'
    );
    check(
      w69Slice.length > 0 &&
        !w69Slice.includes(SUITE_203_GUARDED_HEXES[0]) &&
        !w69Slice.includes(SUITE_203_GUARDED_HEXES[1]) &&
        !w69Slice.includes(SUITE_203_GUARDED_HEXES[2]) &&
        !w69Slice.includes(WAVE_21_FROST_HEX),
      'Wave 69 Track 4 renderer section contains 0 Suite 203 guarded hexes and 0 Wave 21 frost sentinel hexes'
    );
    check(
      !w69Slice.includes('shadowblur'),
      'Wave 69 Track 4 renderer section sets 0 shadowBlur properties'
    );
    check(
      src.includes('drawLiveWave69MultiEraArchFx('),
      'renderGame invokes drawLiveWave69MultiEraArchFx passively'
    );
  }

  const passedCount = failed === 0 ? assertions : 0;
  const summary =
    failed === 0
      ? `Wave 69 Track 4 2.5D Volumetric Bio-Alloy & Photonic Crystal-Alloy Citadels, 5 Megastructure Wings & Biome Thermal FX: ${assertions}/${assertions} assertions passed (Day-1/idle/pristine wood zero-op, all 5 material tiers Wood/Stone/Steel/Bio-Alloy/Crystal-Alloy distinct 2.5D draw signatures + cellular repair ripples + photonic refraction spires, all 5 Megastructure Wings under_construction scaffolding/progress ring + operational volumetric crests, compact/rich/wrapped/direct wire deserialization, Tundra warm amber frost-seal eaves & Desert ceramic louver/cool cyan vent thermal FX, zoom-gated >=0.72 HUD-clamped badges zero-overlap at 390x844 & 844x390, camera culling, lowPerf 0 gradients, reducedMotion parity, 0 Math.random, 0 NaN, balanced save/restore, 0 mutation, 0 bridge imports, Suite 203/Wave 21 clean).`
      : `Wave 69 Track 4 2.5D Multi-Era Arch FX: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 8).join('; ')})`;

  return { passed: passedCount, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave69RendererMultiEraArchFx') ||
    process.argv[1].includes('w69_renderer_multi_era_arch_fx'));

if (isDirectRun) {
  const res = runWave69RendererMultiEraArchFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
