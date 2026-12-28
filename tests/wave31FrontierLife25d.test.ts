import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE31_CIVIC_LANDMARK_KINDS,
  WAVE31_COMPANION_PET_SPECIES,
  WAVE31_MOUNT_OR_VESSEL_KINDS,
  drawCivicLandmarkAccent,
  drawColonistProstheticsOverlay,
  drawCompanionPetSprite,
  drawFrontierMountOrVessel,
  drawLiveCivicLandmarks,
  drawLiveCompanionPets,
  drawLiveMountsAndVessels,
  renderGame,
  resolveColonistProstheticsOverlay,
  type CivicLandmarkAccentKind,
  type ColonistProstheticsOverlaySpec,
  type CompanionPetVisualSpecies,
  type FrontierMountOrVesselKind,
} from '../src/game/renderer';
import type { GameState, Pawn } from '../src/game/types';

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(): RecordedCanvas {
  const ops: string[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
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

function makeCleanWave31State(seed = 310531): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Frontier Watch',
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
  state.gameTime = 420.5;
  state.day = 12;
  state.hour = 12;
  state.season = 'spring';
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

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const cleanColonists: Pawn[] = [];
  for (let i = 0; i < 3; i++) {
    const src = baseColonists[i] ?? template;
    cleanColonists.push({
      ...structuredClone(src),
      id: `w31_col_${i + 1}`,
      name: ['Mara', 'Tovin', 'Sera'][i] ?? `Crew ${i + 1}`,
      faction: 'colony',
      x: 12.5 + i * 2.0,
      y: 12.5,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      joy: 85,
      mood: 88,
      targetMood: 88,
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
  state.pawns = cleanColonists;
  return state;
}

export function runWave31FrontierLife25dTests(): { passed: number; failed: number; errors: string[] } {
  let passed = 0;
  let failed = 0;
  const errors: string[] = [];

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      errors.push(`FAIL: ${label}`);
    }
  };

  // 1. Static source audit of Wave 31 Track 5 section in renderer.ts
  const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
  const rendererSrc = readFileSync(rendererPath, 'utf8');
  const markerIdx = rendererSrc.indexOf('Wave 31 Track 5: 2.5D Frontier Life Visuals');
  check(markerIdx > 0, 'Wave 31 Track 5 section marker exists in src/game/renderer.ts');
  const wave31Src = markerIdx > 0 ? rendererSrc.slice(markerIdx) : '';
  check(!wave31Src.includes('Math.random('), 'Wave 31 Track 5 renderer code contains 0 Math.random() calls');
  check(
    !wave31Src.toLowerCase().includes('#e11d48') &&
      !wave31Src.toLowerCase().includes('#dc2626') &&
      !wave31Src.toLowerCase().includes('#4338ca'),
    'Wave 31 Track 5 renderer code never uses forbidden Suite 203 hex colors (#e11d48, #dc2626, #4338ca)'
  );

  // 2. Prosthetics & Bionics on Colonists
  {
    const emptyRec = createRecordingCanvas();
    drawColonistProstheticsOverlay(emptyRec.ctx, { left_leg: 'natural', right_arm: 'natural' }, 0, 10, false);
    check(emptyRec.ops.length === 0, 'Natural-only implants draw 0 ops');

    const woodSpec: ColonistProstheticsOverlaySpec = { left_leg: 'peg_leg', right_arm: 'wooden_hand' };
    const woodRec = createRecordingCanvas();
    drawColonistProstheticsOverlay(woodRec.ctx, woodSpec, 1.2, 14.5, false);
    check(woodRec.ops.length > 0 && woodRec.nanCount === 0, 'Wooden peg leg & wooden hand render cleanly with 0 NaN');
    check(woodRec.fillStyles.has('#78350f'), 'Wooden prosthetics use signature #78350f timber hue');
    check(woodRec.saveCount === woodRec.restoreCount, 'Wooden prosthetics balance save/restore');

    const steelSpec: ColonistProstheticsOverlaySpec = {
      right_leg: 'steel_prosthetic_leg',
      left_arm: 'steel_prosthetic_arm',
    };
    const steelRec = createRecordingCanvas();
    drawColonistProstheticsOverlay(steelRec.ctx, steelSpec, -0.5, 22.0, false);
    check(steelRec.ops.length > 0 && steelRec.nanCount === 0, 'Brushed steel prosthetics render cleanly with 0 NaN');
    check(steelRec.fillStyles.has('#94a3b8'), 'Brushed steel prosthetics use signature #94a3b8 steel hue');

    const bionicSpec: ColonistProstheticsOverlaySpec = {
      left_leg: 'bionic_leg',
      right_arm: 'bionic_arm',
      eye: 'bionic_eye',
      brain: 'neural_ai_chip',
    };
    const bionicFullA = createRecordingCanvas();
    const bionicFullB = createRecordingCanvas();
    const bionicLow = createRecordingCanvas();
    drawColonistProstheticsOverlay(bionicFullA.ctx, bionicSpec, 0.4, 33.25, false);
    drawColonistProstheticsOverlay(bionicFullB.ctx, bionicSpec, 0.4, 33.25, false);
    drawColonistProstheticsOverlay(bionicLow.ctx, bionicSpec, 0.4, 33.25, true);
    check(bionicFullA.nanCount === 0 && bionicLow.nanCount === 0, 'Bionic & neural halo overlay has 0 NaN');
    check(
      bionicFullA.fillStyles.has('#38bdf8') && bionicFullA.strokeStyles.has('#38bdf8'),
      'Bionic limbs & neural halo use signature #38bdf8 glowing cyan hue'
    );
    check(
      bionicLow.ops.length < bionicFullA.ops.length && bionicLow.ops.length > 0,
      'Bionic overlay lowPerf culling strictly reduces draw ops while keeping core limbs visible'
    );
    check(
      bionicFullA.ops.join('|') === bionicFullB.ops.join('|'),
      'Bionic overlay has byte-for-byte deterministic parity'
    );

    const nanRec = createRecordingCanvas();
    drawColonistProstheticsOverlay(nanRec.ctx, bionicSpec, Number.NaN, Number.POSITIVE_INFINITY, false);
    check(nanRec.nanCount === 0, 'Prosthetics overlay sanitizes NaN/Infinity inputs to 0 NaN');
  }

  // 3. Companion Pets (tracker_dog, hauling_husky, guard_mastiff, hearth_cat)
  for (const species of WAVE31_COMPANION_PET_SPECIES) {
    const recA = createRecordingCanvas();
    const recB = createRecordingCanvas();
    const recLow = createRecordingCanvas();
    const recNan = createRecordingCanvas();

    drawCompanionPetSprite(recA.ctx, 184, 240, species as CompanionPetVisualSpecies, 19.75, false);
    drawCompanionPetSprite(recB.ctx, 184, 240, species as CompanionPetVisualSpecies, 19.75, false);
    drawCompanionPetSprite(recLow.ctx, 184, 240, species as CompanionPetVisualSpecies, 19.75, true);
    drawCompanionPetSprite(recNan.ctx, Number.NaN, Number.NEGATIVE_INFINITY, species as CompanionPetVisualSpecies, Number.NaN, false);

    check(recA.ops.length > 10 && recA.nanCount === 0, `Pet '${species}' renders crisp sprite with 0 NaN`);
    check(recNan.nanCount === 0, `Pet '${species}' sanitizes NaN/Infinity inputs`);
    check(recA.saveCount === recA.restoreCount, `Pet '${species}' balances save/restore`);
    check(
      recLow.ops.length < recA.ops.length && recLow.ops.length > 0,
      `Pet '${species}' lowPerf culling strictly reduces draw ops (${recLow.ops.length} < ${recA.ops.length})`
    );
    check(recA.ops.join('|') === recB.ops.join('|'), `Pet '${species}' has deterministic parity`);
    check(
      !recA.fillStyles.has('#e11d48') && !recA.fillStyles.has('#dc2626') && !recA.fillStyles.has('#4338ca'),
      `Pet '${species}' avoids Suite 203 forbidden colors`
    );
  }

  // 4. Tamed Horses, Mounted Riders & River/Overland Craft
  let wildHorseOps = 0;
  let mountedRiderOps = 0;
  for (const kind of WAVE31_MOUNT_OR_VESSEL_KINDS) {
    const recA = createRecordingCanvas();
    const recB = createRecordingCanvas();
    const recLow = createRecordingCanvas();
    const recNan = createRecordingCanvas();

    drawFrontierMountOrVessel(recA.ctx, 320, 280, kind as FrontierMountOrVesselKind, 42.5, false);
    drawFrontierMountOrVessel(recB.ctx, 320, 280, kind as FrontierMountOrVesselKind, 42.5, false);
    drawFrontierMountOrVessel(recLow.ctx, 320, 280, kind as FrontierMountOrVesselKind, 42.5, true);
    drawFrontierMountOrVessel(recNan.ctx, Number.NaN, 100, kind as FrontierMountOrVesselKind, Number.NaN, false);

    if (kind === 'wild_horse') wildHorseOps = recA.ops.length;
    if (kind === 'mounted_rider') mountedRiderOps = recA.ops.length;

    check(recA.ops.length > 12 && recA.nanCount === 0, `Mount/vessel '${kind}' renders crisp sprite with 0 NaN`);
    check(recNan.nanCount === 0, `Mount/vessel '${kind}' sanitizes NaN inputs`);
    check(recA.saveCount === recA.restoreCount, `Mount/vessel '${kind}' balances save/restore`);
    check(
      recLow.ops.length < recA.ops.length && recLow.ops.length > 0,
      `Mount/vessel '${kind}' lowPerf culling strictly reduces draw ops (${recLow.ops.length} < ${recA.ops.length})`
    );
    check(recA.ops.join('|') === recB.ops.join('|'), `Mount/vessel '${kind}' has deterministic parity`);
    check(
      !recA.fillStyles.has('#e11d48') && !recA.fillStyles.has('#dc2626') && !recA.fillStyles.has('#4338ca'),
      `Mount/vessel '${kind}' avoids Suite 203 forbidden colors`
    );
  }
  check(mountedRiderOps > wildHorseOps, 'mounted_rider renders additional saddle, rider & reins geometry over wild_horse');

  // 5. Civic & Faith Landmarks
  for (const kind of WAVE31_CIVIC_LANDMARK_KINDS) {
    const recA = createRecordingCanvas();
    const recB = createRecordingCanvas();
    const recLow = createRecordingCanvas();
    const recNan = createRecordingCanvas();

    drawCivicLandmarkAccent(recA.ctx, 10 * TILE_SIZE, 10 * TILE_SIZE, kind as CivicLandmarkAccentKind, 51.2, false);
    drawCivicLandmarkAccent(recB.ctx, 10 * TILE_SIZE, 10 * TILE_SIZE, kind as CivicLandmarkAccentKind, 51.2, false);
    drawCivicLandmarkAccent(recLow.ctx, 10 * TILE_SIZE, 10 * TILE_SIZE, kind as CivicLandmarkAccentKind, 51.2, true);
    drawCivicLandmarkAccent(recNan.ctx, Number.NaN, Number.NaN, kind as CivicLandmarkAccentKind, Number.NaN, false);

    check(recA.ops.length > 10 && recA.nanCount === 0, `Landmark '${kind}' renders crisp 2.5D accent with 0 NaN`);
    check(recNan.nanCount === 0, `Landmark '${kind}' sanitizes NaN inputs`);
    check(recA.saveCount === recA.restoreCount, `Landmark '${kind}' balances save/restore`);
    check(
      recLow.ops.length < recA.ops.length && recLow.ops.length > 0,
      `Landmark '${kind}' lowPerf culling strictly reduces draw ops (${recLow.ops.length} < ${recA.ops.length})`
    );
    check(recA.ops.join('|') === recB.ops.join('|'), `Landmark '${kind}' has deterministic parity`);
    check(
      !recA.fillStyles.has('#e11d48') && !recA.fillStyles.has('#dc2626') && !recA.fillStyles.has('#4338ca'),
      `Landmark '${kind}' avoids Suite 203 forbidden colors`
    );
  }

  // 6. Suite 203 Regression Guard: empty grass/depot map renders 0 Wave 31 passive items & 0 forbidden colors
  {
    const emptyState = makeCleanWave31State(310599);
    const petHookRec = createRecordingCanvas();
    drawLiveCompanionPets(petHookRec.ctx, emptyState, 0, 24, 0, 24, 15.0, false);
    check(petHookRec.ops.length === 0, 'Empty state renders 0 live companion pets');

    const mountHookRec = createRecordingCanvas();
    drawLiveMountsAndVessels(mountHookRec.ctx, emptyState, 0, 24, 0, 24, 15.0, false);
    check(mountHookRec.ops.length === 0, 'Empty state renders 0 live mounts or vessels');

    const landmarkHookRec = createRecordingCanvas();
    drawLiveCivicLandmarks(landmarkHookRec.ctx, emptyState, 0, 24, 0, 24, 15.0, false);
    check(landmarkHookRec.ops.length === 0, 'Empty state renders 0 live civic landmarks');

    check(
      resolveColonistProstheticsOverlay(emptyState, emptyState.pawns[0]) === null,
      'Empty state colonist resolves null prosthetics overlay'
    );

    const fullEmptyRender = createRecordingCanvas();
    renderGame(
      fullEmptyRender.ctx,
      960,
      640,
      emptyState,
      { x: 12 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.0 },
      [],
      { mode: 'select' },
      null,
      false,
      false,
      false
    );
    check(fullEmptyRender.nanCount === 0, 'Full renderGame on empty grass map has 0 NaN');
    check(
      !fullEmptyRender.fillStyles.has('#e11d48') &&
        !fullEmptyRender.fillStyles.has('#dc2626') &&
        !fullEmptyRender.fillStyles.has('#4338ca'),
      'Suite 203 invariant: empty grass/depot map never paints #e11d48, #dc2626, or #4338ca'
    );
  }

  // 7. Live populated colony integration: prosthetics, pets, horses/vessels, landmarks all render passively & deterministically
  {
    const liveState = makeCleanWave31State(310600);
    const aug = liveState as unknown as Record<string, unknown>;
    aug.livingExpansion = {
      version: 1,
      lastExpansionDay: 12,
      bionics: {
        colonists: {
          w31_col_1: {
            implants: {
              left_leg: 'peg_leg',
              right_arm: 'steel_prosthetic_arm',
              brain: 'neural_ai_chip',
            },
          },
        },
      },
      mayorPetsCiv: {
        pets: [
          { id: 'pet_1', species: 'tracker_dog', alive: true, bondedColonistId: 'w31_col_1' },
          { id: 'pet_2', species: 'hearth_cat', alive: true, x: 14.0, y: 12.2 },
        ],
        landmarks: [
          { id: 'mayor_manor', built: true, x: 10, y: 11 },
          { id: 'frontier_altar', built: true, x: 11, y: 11 },
        ],
      },
      frontierTransport: {
        piers: [{ id: 'pier_1', x: 9, y: 13 }],
        horses: [
          { id: 'horse_1', alive: true, x: 13.5, y: 13.2 },
          { id: 'horse_2', alive: true, riderColonistId: 'w31_col_2' },
        ],
        fleet: {
          vehicles: [
            { id: 'veh_1', modeId: 'viking_longship', x: 8, y: 13, inTransit: false },
            { id: 'veh_2', modeId: 'steam_rover', x: 15, y: 13, inTransit: false },
          ],
        },
      },
    };

    const resolved = resolveColonistProstheticsOverlay(liveState, liveState.pawns[0]);
    check(
      resolved !== null &&
        resolved.left_leg === 'peg_leg' &&
        resolved.right_arm === 'steel_prosthetic_arm' &&
        resolved.brain === 'neural_ai_chip',
      'Live livingExpansion.bionics resolves colonist prosthetics overlay cleanly'
    );

    const liveA = createRecordingCanvas();
    const liveB = createRecordingCanvas();
    renderGame(
      liveA.ctx,
      960,
      640,
      liveState,
      { x: 12 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.0 },
      [],
      { mode: 'select' },
      null,
      false,
      false,
      false
    );
    renderGame(
      liveB.ctx,
      960,
      640,
      liveState,
      { x: 12 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.0 },
      [],
      { mode: 'select' },
      null,
      false,
      false,
      false
    );
    check(liveA.nanCount === 0, 'Full renderGame with active Wave 31 frontier life has 0 NaN');
    check(liveA.fillStyles.has('#38bdf8') && liveA.fillStyles.has('#78350f'), 'Live render paints bionic cyan & peg-leg timber');
    check(liveA.ops.join('|') === liveB.ops.join('|'), 'Live renderGame with Wave 31 visuals has byte-for-byte deterministic parity');
  }

  return { passed, failed, errors };
}

if (typeof process !== 'undefined' && process.argv[1] && process.argv[1].includes('wave31FrontierLife25d')) {
  const res = runWave31FrontierLife25dTests();
  console.log(`Wave 31 Track 5 Frontier Life 2.5D Visuals: ${res.passed} passed, ${res.failed} failed`);
  if (res.errors.length > 0) {
    for (const err of res.errors) console.error(err);
    process.exit(1);
  }
}
