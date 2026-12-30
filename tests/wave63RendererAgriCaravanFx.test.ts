import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  computeWave63CaravanTrailPosition,
  drawClimateHazardAtmosphere25d,
  drawCropBlightSpores25d,
  drawLiveWave63AgriCaravanFx,
  drawPackAnimalCaravanTrail25d,
  drawTrainedCompanionAnimalBadge25d,
  renderGame,
  resolveLiveWave63AgriCaravanVisualState,
} from '../src/game/renderer';
import {
  createAgriTamingCaravanState,
  dispatchWorldCaravan,
  serializeAgriTamingForSave,
  triggerClimateHazard,
  triggerCropBlight,
} from '../src/game/systems/rimworldAgriTamingCaravans';
import type { GameState, Pawn } from '../src/game/types';

interface DrawnText {
  text: string;
  x: number;
  y: number;
}

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  texts: DrawnText[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  gradientCount: number;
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
  const texts: DrawnText[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
  let gradientCount = 0;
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
    lineCap: 'butt',
    lineJoin: 'miter',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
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
    setLineDash: (d: number[]) => record('setLineDash', [d]),
    drawImage: (...args: unknown[]) => record('drawImage', args.slice(1)),
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) =>
      makeGrad('linGrad', [x0, y0, x1, y1]),
    createRadialGradient: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) =>
      makeGrad('radGrad', [x0, y0, r0, x1, y1, r1]),
    measureText: (txt: string) => ({ width: String(txt).length * 5.8 }),
    fillText: (txt: string, x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) nanCount++;
      texts.push({ text: String(txt), x, y });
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
    texts,
    fillStyles,
    strokeStyles,
    get gradientCount() {
      return gradientCount;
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

function makeCleanDay1World(seed = 630401): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Harvest Vale',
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
  state.hour = 12;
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
  const names = ['Lina', 'Bram', 'Dax', 'Sera'];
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
      id: `w63_col_${idx + 1}`,
      name,
      faction: 'colony',
      shirtColor: '#334155',
      hairColor: '#4b3621',
      look: { ...(cloned.look ?? {}), top: 'scout_tunic', accessory: 'none' },
      x: 19 + idx * 2,
      y: 20,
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
      mentalBreakUntil: 0,
      illness: null,
      scars: [],
      familyIds: [],
      awayOnExpeditionId: null,
      welcome: undefined,
      speechBubble: null,
      job: { type: 'idle', label: 'Idle' },
    };
  });

  state.pawns = colonists;
  state.landing = { x: 20, y: 20, landform: 'meadow' };
  markGridDirty(state);
  return state;
}

export function runWave63RendererAgriCaravanFxTests(): {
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
  // 1. Volumetric 2.5D Crop Blight Spores (drawCropBlightSpores25d)
  // =========================================================================
  {
    const blA = createRecordingCanvas(320, 240);
    const blB = createRecordingCanvas(320, 240);
    drawCropBlightSpores25d(blA.ctx, 160, 120, {
      blightedPct: 42,
      cropId: 'corn',
      timeSec: 4.5,
      phaseOffset: 0.7,
    });
    drawCropBlightSpores25d(blB.ctx, 160, 120, {
      blightedPct: 42,
      cropId: 'corn',
      timeSec: 4.5,
      phaseOffset: 0.7,
    });

    check(
      blA.ops.length > 35 && blA.nanCount === 0 && blA.saveCount === blA.restoreCount,
      `drawCropBlightSpores25d renders rich deterministic ops (${blA.ops.length}), 0 NaN, balanced save/restore`
    );
    check(
      blA.ops.join('|') === blB.ops.join('|'),
      'drawCropBlightSpores25d achieves byte-for-byte deterministic parity'
    );
    check(
      blA.fillStyles.has('#bef264') &&
        blA.fillStyles.has('#f59e0b') &&
        blA.fillStyles.has('#a3e635') &&
        blA.fillStyles.has('#ecfccb'),
      'drawCropBlightSpores25d renders pulsing chartreuse-amber sickly spore motes & luminous spore highlights'
    );
    check(
      blA.strokeStyles.has('#4d5e24') &&
        blA.ellipseCount >= 3 &&
        blA.fillStyles.has('#65a30d') &&
        blA.strokeStyles.has('#365314'),
      'drawCropBlightSpores25d draws dark wilt furrow rings & sculpted biohazard leaf crest'
    );
    check(
      blA.gradientCount >= 1 && hasNoGuardedHex(blA),
      'drawCropBlightSpores25d draws volumetric blight aura gradient with 0 Suite 203 / Wave 21 guarded hexes'
    );

    // Motion across time
    const blT2 = createRecordingCanvas(320, 240);
    drawCropBlightSpores25d(blT2.ctx, 160, 120, {
      blightedPct: 42,
      cropId: 'corn',
      timeSec: 6.2,
      phaseOffset: 0.7,
    });
    check(
      blA.ops.join('|') !== blT2.ops.join('|') && blT2.nanCount === 0,
      'drawCropBlightSpores25d rises and sways sickly spore motes smoothly across time'
    );

    // lowPerf culls gradients & reduces motes
    const blLp = createRecordingCanvas(320, 240);
    drawCropBlightSpores25d(blLp.ctx, 160, 120, {
      blightedPct: 42,
      cropId: 'corn',
      timeSec: 4.5,
      lowPerf: true,
    });
    check(
      blLp.gradientCount === 0 &&
        blLp.ops.length > 20 &&
        blLp.ops.length < blA.ops.length &&
        blLp.nanCount === 0 &&
        blLp.saveCount === blLp.restoreCount &&
        hasNoGuardedHex(blLp),
      'drawCropBlightSpores25d lowPerf emits 0 gradients & reduces mote count while preserving wilt ring & leaf crest'
    );

    // reducedMotion freezes motion across time
    const blRm1 = createRecordingCanvas(320, 240);
    const blRm2 = createRecordingCanvas(320, 240);
    drawCropBlightSpores25d(blRm1.ctx, 160, 120, { blightedPct: 42, reducedMotion: true, timeSec: 0 });
    drawCropBlightSpores25d(blRm2.ctx, 160, 120, { blightedPct: 42, reducedMotion: true, timeSec: 39.5 });
    check(
      blRm1.ops.join('|') === blRm2.ops.join('|') && blRm1.nanCount === 0,
      'drawCropBlightSpores25d reducedMotion freezes spore animation deterministically across time'
    );

    // Inactive (blightedPct=0) & NaN/Infinity guards
    const blNoop = createRecordingCanvas(320, 240);
    drawCropBlightSpores25d(blNoop.ctx, 160, 120, { blightedPct: 0 });
    drawCropBlightSpores25d(blNoop.ctx, Number.NaN, 120, { blightedPct: 40 });
    drawCropBlightSpores25d(blNoop.ctx, 160, Number.POSITIVE_INFINITY, { blightedPct: 40 });
    check(
      blNoop.ops.length === 0 && blNoop.nanCount === 0 && blNoop.saveCount === blNoop.restoreCount,
      'drawCropBlightSpores25d emits strictly 0 ops on zero blight or non-finite coordinates'
    );

    const blClamp = createRecordingCanvas(320, 240);
    drawCropBlightSpores25d(blClamp.ctx, 160, 120, {
      blightedPct: 999,
      scale: Number.NaN,
      timeSec: Number.POSITIVE_INFINITY,
      phaseOffset: Number.NaN,
    });
    check(
      blClamp.ops.length > 20 && blClamp.nanCount === 0 && blClamp.saveCount === blClamp.restoreCount,
      'drawCropBlightSpores25d clamps extreme/NaN options safely with 0 NaN canvas args'
    );
  }

  // =========================================================================
  // 2. Prolonged RimWorld Climate Hazard Atmosphere Overlays (All 4 Hazards)
  // =========================================================================
  {
    const hazards = ['toxic_fallout', 'volcanic_winter', 'cold_snap', 'heat_wave'] as const;
    const normals: Record<string, RecordedCanvas> = {};

    for (const hz of hazards) {
      const recA = createRecordingCanvas(840, 560);
      const recB = createRecordingCanvas(840, 560);
      drawClimateHazardAtmosphere25d(recA.ctx, 0, 0, 840, 560, {
        hazardId: hz,
        remainingDays: 5,
        timeSec: 8.2,
        seedHash: 6304,
      });
      drawClimateHazardAtmosphere25d(recB.ctx, 0, 0, 840, 560, {
        hazardId: hz,
        remainingDays: 5,
        timeSec: 8.2,
        seedHash: 6304,
      });
      normals[hz] = recA;

      check(
        recA.ops.length > 25 &&
          recA.ops.join('|') === recB.ops.join('|') &&
          recA.nanCount === 0 &&
          recA.saveCount === recA.restoreCount &&
          hasNoGuardedHex(recA),
        `drawClimateHazardAtmosphere25d(${hz}) is deterministic (${recA.ops.length} ops), 0 NaN, balanced save/restore & Suite 203/Wave 21 clean`
      );

      // lowPerf check: 0 gradients & fewer ops
      const lp = createRecordingCanvas(840, 560);
      drawClimateHazardAtmosphere25d(lp.ctx, 0, 0, 840, 560, {
        hazardId: hz,
        remainingDays: 5,
        timeSec: 8.2,
        seedHash: 6304,
        lowPerf: true,
      });
      check(
        lp.gradientCount === 0 &&
          lp.ops.length > 10 &&
          lp.ops.length < recA.ops.length &&
          lp.nanCount === 0 &&
          lp.saveCount === lp.restoreCount &&
          hasNoGuardedHex(lp),
        `drawClimateHazardAtmosphere25d(${hz}) lowPerf emits 0 gradients & fewer ops cleanly`
      );

      // reducedMotion check: frozen across time
      const rm1 = createRecordingCanvas(840, 560);
      const rm2 = createRecordingCanvas(840, 560);
      drawClimateHazardAtmosphere25d(rm1.ctx, 0, 0, 840, 560, {
        hazardId: hz,
        timeSec: 0,
        reducedMotion: true,
      });
      drawClimateHazardAtmosphere25d(rm2.ctx, 0, 0, 840, 560, {
        hazardId: hz,
        timeSec: 44.8,
        reducedMotion: true,
      });
      check(
        rm1.ops.join('|') === rm2.ops.join('|') && rm1.nanCount === 0,
        `drawClimateHazardAtmosphere25d(${hz}) reducedMotion freezes hazard drift across time`
      );
    }

    // Distinct visual palette assertions for each of the 4 RimWorld climate hazards
    check(
      normals.toxic_fallout.gradientCount >= 1 &&
        normals.toxic_fallout.fillStyles.has('#a3b829') &&
        normals.toxic_fallout.fillStyles.has('#ca8a04') &&
        normals.toxic_fallout.fillStyles.has('#bef264'),
      'toxic_fallout paints eerie olive-amber perimeter hazard tint & drifting radioactive ash motes'
    );
    check(
      normals.volcanic_winter.gradientCount >= 1 &&
        normals.volcanic_winter.fillStyles.has('#94a3b8') &&
        normals.volcanic_winter.fillStyles.has('#cbd5e1') &&
        normals.volcanic_winter.ellipseCount >= 14,
      'volcanic_winter paints dim slate-indigo volcanic ash veil & drifting ash flakes'
    );
    check(
      normals.cold_snap.gradientCount >= 1 &&
        normals.cold_snap.strokeStyles.has('#7dd3fc') &&
        normals.cold_snap.strokeStyles.has('#bae6fd') &&
        normals.cold_snap.fillStyles.has('#cffafe') &&
        !normals.cold_snap.fillStyles.has(WAVE_21_FROST_HEX) &&
        !normals.cold_snap.strokeStyles.has(WAVE_21_FROST_HEX),
      'cold_snap paints crisp crystalline pale-cyan frost vignette rim with 0 Wave 21 frost sentinel hexes'
    );
    check(
      normals.heat_wave.gradientCount >= 1 &&
        normals.heat_wave.fillStyles.has('#fde047') &&
        normals.heat_wave.fillStyles.has('#fbbf24') &&
        normals.heat_wave.strokeStyles.has('rgba(253, 224, 71, 0.22)'),
      'heat_wave paints warm golden upper-horizon shimmer bands & thermal motes'
    );

    // Motion proof across time for toxic_fallout
    const tfT2 = createRecordingCanvas(840, 560);
    drawClimateHazardAtmosphere25d(tfT2.ctx, 0, 0, 840, 560, {
      hazardId: 'toxic_fallout',
      timeSec: 12.6,
      seedHash: 6304,
    });
    check(
      normals.toxic_fallout.ops.join('|') !== tfT2.ops.join('|'),
      'Climate hazard atmosphere motes drift smoothly across time when reducedMotion is false'
    );

    // Invalid viewport & NaN guards
    const hzNoop = createRecordingCanvas(840, 560);
    drawClimateHazardAtmosphere25d(hzNoop.ctx, Number.NaN, 0, 840, 560, { hazardId: 'toxic_fallout' });
    drawClimateHazardAtmosphere25d(hzNoop.ctx, 0, 0, 0, 560, { hazardId: 'cold_snap' });
    drawClimateHazardAtmosphere25d(hzNoop.ctx, 0, 0, 840, 560, {
      hazardId: 'unknown_storm' as unknown as 'toxic_fallout',
    });
    check(
      hzNoop.ops.length === 0 && hzNoop.nanCount === 0 && hzNoop.saveCount === hzNoop.restoreCount,
      'drawClimateHazardAtmosphere25d emits strictly 0 ops on invalid viewport, NaN, or unknown hazard'
    );
  }

  // =========================================================================
  // 3. 2.5D Trained Companion Animal Pack Saddles, Training Collars & Bond Hearts
  // =========================================================================
  {
    // Pack beast: Muffalo with leather saddlebags + haul/obedience + Bond Heart
    const mufA = createRecordingCanvas(320, 240);
    const mufB = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(mufA.ctx, 160, 120, {
      speciesId: 'muffalo',
      obedience: 3,
      haul: 4,
      bonded: true,
      timeSec: 5.0,
    });
    drawTrainedCompanionAnimalBadge25d(mufB.ctx, 160, 120, {
      speciesId: 'muffalo',
      obedience: 3,
      haul: 4,
      bonded: true,
      timeSec: 5.0,
    });
    check(
      mufA.ops.length > 45 &&
        mufA.ops.join('|') === mufB.ops.join('|') &&
        mufA.nanCount === 0 &&
        mufA.saveCount === mufA.restoreCount &&
        hasNoGuardedHex(mufA),
      `drawTrainedCompanionAnimalBadge25d(muffalo) is deterministic (${mufA.ops.length} ops), 0 NaN, balanced save/restore & Suite 203 clean`
    );
    check(
      mufA.fillStyles.has('#b45309') &&
        mufA.fillStyles.has('#78350f') &&
        mufA.fillStyles.has('#92400e') &&
        mufA.fillStyles.has('#d97706'),
      'Pack Muffalo renders layered 2.5D volumetric leather pack-saddle bags & brass buckles'
    );
    check(
      mufA.fillStyles.has('#fbbf24') &&
        mufA.fillStyles.has('#fef08a') &&
        mufA.fillStyles.has('#f59e0b') &&
        mufA.fillStyles.has('#fef3c7') &&
        mufA.gradientCount >= 1,
      'Bonded trained Muffalo renders golden training collar medallion & warm amber Bond Heart crest'
    );

    // Pack Horse
    const horseRec = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(horseRec.ctx, 160, 120, {
      speciesId: 'horse',
      obedience: 3,
      bonded: false,
      timeSec: 5.0,
    });
    check(
      horseRec.fillStyles.has('#78350f') &&
        horseRec.fillStyles.has('#b45309') &&
        horseRec.fillStyles.has('#fbbf24') &&
        horseRec.gradientCount === 0 &&
        horseRec.nanCount === 0 &&
        hasNoGuardedHex(horseRec),
      'Trained unbonded Horse renders pack-saddle & golden obedience collar without Bond Heart glow'
    );

    // Trained Husky (obedience + rescue + haul + bonded)
    const huskyRec = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(huskyRec.ctx, 160, 120, {
      speciesId: 'husky',
      obedience: 3,
      rescue: 5,
      haul: 6,
      bonded: true,
      timeSec: 5.0,
    });
    check(
      huskyRec.fillStyles.has('#f1f5f9') &&
        huskyRec.fillStyles.has('#fbbf24') &&
        huskyRec.fillStyles.has('#fde047') &&
        huskyRec.fillStyles.has('#10b981') &&
        huskyRec.fillStyles.has('#f59e0b') &&
        huskyRec.nanCount === 0 &&
        hasNoGuardedHex(huskyRec),
      'Trained bonded Husky renders obedience/rescue/haul golden collar tags & warm amber Bond Heart'
    );

    // Trained Warg (obedience + releaseAttack)
    const wargRec = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(wargRec.ctx, 160, 120, {
      speciesId: 'warg',
      obedience: 3,
      releaseAttack: 4,
      bonded: false,
      timeSec: 5.0,
    });
    check(
      wargRec.fillStyles.has('#334155') &&
        wargRec.fillStyles.has('#fbbf24') &&
        wargRec.fillStyles.has('#fb923c') &&
        wargRec.nanCount === 0 &&
        hasNoGuardedHex(wargRec),
      'Trained Warg renders war-hound silhouette, golden collar & orange release-attack specialty pip'
    );

    // Trained bonded Thrumbo
    const thrumboRec = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(thrumboRec.ctx, 160, 120, {
      speciesId: 'thrumbo',
      obedience: 3,
      rescue: 4,
      releaseAttack: 4,
      bonded: true,
      timeSec: 5.0,
    });
    check(
      thrumboRec.fillStyles.has('#f8fafc') &&
        thrumboRec.strokeStyles.has('#d97706') &&
        thrumboRec.fillStyles.has('#fbbf24') &&
        thrumboRec.gradientCount >= 1 &&
        thrumboRec.nanCount === 0 &&
        hasNoGuardedHex(thrumboRec),
      'Trained bonded Thrumbo renders ivory titan silhouette, curved horn, golden collar & Bond Heart'
    );

    // Overlay-only mode (drawSilhouette: false) for live ranch livestock attachment
    const overlayOnly = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(overlayOnly.ctx, 160, 120, {
      speciesId: 'muffalo',
      obedience: 3,
      haul: 4,
      bonded: true,
      drawSilhouette: false,
      timeSec: 5.0,
    });
    check(
      overlayOnly.ops.length > 25 &&
        overlayOnly.ops.length < mufA.ops.length &&
        overlayOnly.fillStyles.has('#78350f') &&
        overlayOnly.fillStyles.has('#fbbf24') &&
        overlayOnly.fillStyles.has('#f59e0b') &&
        overlayOnly.nanCount === 0,
      'drawSilhouette:false cleanly attaches pack-saddle, collar & Bond Heart onto existing ranch animal'
    );

    // lowPerf & reducedMotion & NaN guards
    const mufLp = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(mufLp.ctx, 160, 120, {
      speciesId: 'muffalo',
      obedience: 3,
      bonded: true,
      lowPerf: true,
      timeSec: 5.0,
    });
    check(
      mufLp.gradientCount === 0 &&
        mufLp.ops.length < mufA.ops.length &&
        mufLp.fillStyles.has('#78350f') &&
        mufLp.fillStyles.has('#f59e0b') &&
        mufLp.nanCount === 0,
      'drawTrainedCompanionAnimalBadge25d lowPerf emits 0 gradients while keeping saddle, collar & Bond Heart'
    );

    const anRm1 = createRecordingCanvas(320, 240);
    const anRm2 = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(anRm1.ctx, 160, 120, {
      speciesId: 'husky',
      obedience: 3,
      bonded: true,
      reducedMotion: true,
      timeSec: 1.0,
    });
    drawTrainedCompanionAnimalBadge25d(anRm2.ctx, 160, 120, {
      speciesId: 'husky',
      obedience: 3,
      bonded: true,
      reducedMotion: true,
      timeSec: 27.5,
    });
    check(
      anRm1.ops.join('|') === anRm2.ops.join('|'),
      'drawTrainedCompanionAnimalBadge25d reducedMotion freezes breathing & Bond Heart orbit across time'
    );

    const anNoop = createRecordingCanvas(320, 240);
    drawTrainedCompanionAnimalBadge25d(anNoop.ctx, Number.NaN, 120, { speciesId: 'husky' });
    drawTrainedCompanionAnimalBadge25d(anNoop.ctx, 160, 120, {
      speciesId: 'dragon' as unknown as 'husky',
    });
    check(
      anNoop.ops.length === 0 && anNoop.nanCount === 0 && anNoop.saveCount === anNoop.restoreCount,
      'drawTrainedCompanionAnimalBadge25d emits strictly 0 ops on NaN coords or invalid species'
    );
  }

  // =========================================================================
  // 4. 2.5D Pack-Animal Caravan Trail Silhouettes & Zero-Teleportation Motion
  // =========================================================================
  {
    const outA = createRecordingCanvas(400, 240);
    const outB = createRecordingCanvas(400, 240);
    drawPackAnimalCaravanTrail25d(outA.ctx, 200, 130, {
      status: 'outbound',
      animalSpecies: ['muffalo', 'horse'],
      hasCargo: true,
      timeSec: 6.4,
    });
    drawPackAnimalCaravanTrail25d(outB.ctx, 200, 130, {
      status: 'outbound',
      animalSpecies: ['muffalo', 'horse'],
      hasCargo: true,
      timeSec: 6.4,
    });

    check(
      outA.ops.length > 50 &&
        outA.ops.join('|') === outB.ops.join('|') &&
        outA.nanCount === 0 &&
        outA.saveCount === outA.restoreCount &&
        hasNoGuardedHex(outA),
      `drawPackAnimalCaravanTrail25d(outbound) is deterministic (${outA.ops.length} ops), 0 NaN, balanced save/restore & Suite 203 clean`
    );
    check(
      outA.fillStyles.has('#475569') &&
        outA.fillStyles.has('#92400e') &&
        outA.fillStyles.has('#a16207') &&
        outA.fillStyles.has('#fef3c7') &&
        outA.fillStyles.has('#78350f') &&
        outA.fillStyles.has('#f59e0b') &&
        outA.fillStyles.has('#d6b480'),
      'Outbound caravan paints pack-muffalo & horse silhouettes, cargo bundles, signpost pennant & dust motes'
    );
    check(
      outA.texts.some((t) => t.text === 'Caravan · Outbound') &&
        outA.texts.every((t) => !t.text.includes('_')),
      'Outbound caravan renders clean plain-English label with 0 raw snake_case'
    );

    const atSiteRec = createRecordingCanvas(400, 240);
    const retRec = createRecordingCanvas(400, 240);
    drawPackAnimalCaravanTrail25d(atSiteRec.ctx, 200, 130, {
      status: 'at_site',
      animalSpecies: ['thrumbo'],
      timeSec: 6.4,
    });
    drawPackAnimalCaravanTrail25d(retRec.ctx, 200, 130, {
      status: 'returning',
      animalSpecies: ['horse', 'muffalo'],
      timeSec: 6.4,
    });
    check(
      atSiteRec.fillStyles.has('#38bdf8') &&
        atSiteRec.texts.some((t) => t.text === 'Caravan · At Site') &&
        retRec.fillStyles.has('#10b981') &&
        retRec.texts.some((t) => t.text === 'Caravan · Returning') &&
        atSiteRec.nanCount === 0 &&
        retRec.nanCount === 0 &&
        hasNoGuardedHex(atSiteRec) &&
        hasNoGuardedHex(retRec),
      'At-site (sky pennant) & returning (emerald pennant, reversed facing) caravans render cleanly with 0 snake_case'
    );

    // showLabel: false, lowPerf, reducedMotion, NaN/inactive status guards
    const noLabel = createRecordingCanvas(400, 240);
    drawPackAnimalCaravanTrail25d(noLabel.ctx, 200, 130, {
      status: 'outbound',
      showLabel: false,
      timeSec: 3.0,
    });
    check(
      noLabel.texts.length === 0 && noLabel.ops.length > 40 && noLabel.nanCount === 0,
      'drawPackAnimalCaravanTrail25d(showLabel: false) omits tag while keeping silhouettes & signpost'
    );

    const cvLp = createRecordingCanvas(400, 240);
    drawPackAnimalCaravanTrail25d(cvLp.ctx, 200, 130, {
      status: 'outbound',
      animalSpecies: ['muffalo', 'horse', 'muffalo'],
      lowPerf: true,
      timeSec: 6.4,
    });
    const cvFull3 = createRecordingCanvas(400, 240);
    drawPackAnimalCaravanTrail25d(cvFull3.ctx, 200, 130, {
      status: 'outbound',
      animalSpecies: ['muffalo', 'horse', 'muffalo'],
      lowPerf: false,
      timeSec: 6.4,
    });
    check(
      cvLp.gradientCount === 0 &&
        cvLp.ops.length < cvFull3.ops.length &&
        cvLp.nanCount === 0 &&
        cvLp.saveCount === cvLp.restoreCount,
      'drawPackAnimalCaravanTrail25d lowPerf caps beasts & dust motes cleanly with 0 gradients'
    );

    const cvRm1 = createRecordingCanvas(400, 240);
    const cvRm2 = createRecordingCanvas(400, 240);
    drawPackAnimalCaravanTrail25d(cvRm1.ctx, 200, 130, {
      status: 'outbound',
      reducedMotion: true,
      timeSec: 0,
    });
    drawPackAnimalCaravanTrail25d(cvRm2.ctx, 200, 130, {
      status: 'outbound',
      reducedMotion: true,
      timeSec: 23.0,
    });
    check(
      cvRm1.ops.join('|') === cvRm2.ops.join('|'),
      'drawPackAnimalCaravanTrail25d reducedMotion freezes stride, pennant & dust motes deterministically'
    );

    const cvNoop = createRecordingCanvas(400, 240);
    drawPackAnimalCaravanTrail25d(cvNoop.ctx, Number.NaN, 130, { status: 'outbound' });
    drawPackAnimalCaravanTrail25d(cvNoop.ctx, 200, 130, {
      status: 'returned' as unknown as 'outbound',
    });
    drawPackAnimalCaravanTrail25d(cvNoop.ctx, 200, 130, {
      status: 'lost' as unknown as 'outbound',
    });
    check(
      cvNoop.ops.length === 0 && cvNoop.nanCount === 0 && cvNoop.saveCount === cvNoop.restoreCount,
      'drawPackAnimalCaravanTrail25d safely emits 0 ops on NaN coords or returned/lost status'
    );

    // Zero-teleportation continuous trail position proof across 180 consecutive 60Hz frames
    let maxStep60Hz = 0;
    for (const st of ['outbound', 'at_site', 'returning'] as const) {
      let prev = computeWave63CaravanTrailPosition(14, 26, 25.4, st, 0.45, 0, 0.3, false);
      for (let f = 1; f <= 180; f++) {
        const cur = computeWave63CaravanTrailPosition(14, 26, 25.4, st, 0.45, f / 60, 0.3, false);
        const step = Math.hypot(cur.tileX - prev.tileX, cur.tileY - prev.tileY);
        if (step > maxStep60Hz) maxStep60Hz = step;
        prev = cur;
      }
    }
    const outEarly = computeWave63CaravanTrailPosition(14, 26, 25.4, 'outbound', 0.1, 0, 0, true);
    const outLate = computeWave63CaravanTrailPosition(14, 26, 25.4, 'outbound', 0.9, 0, 0, true);
    const retEarly = computeWave63CaravanTrailPosition(14, 26, 25.4, 'returning', 0.1, 0, 0, true);
    const retLate = computeWave63CaravanTrailPosition(14, 26, 25.4, 'returning', 0.9, 0, 0, true);
    const rmFixedA = computeWave63CaravanTrailPosition(14, 26, 25.4, 'outbound', 0.5, 0, 0.5, true);
    const rmFixedB = computeWave63CaravanTrailPosition(14, 26, 25.4, 'outbound', 0.5, 99, 0.5, true);

    check(
      maxStep60Hz > 0 && maxStep60Hz <= 0.05,
      `Caravan trail motion has strictly zero teleportation across 180 frames per status (max 60Hz delta = ${maxStep60Hz.toFixed(4)} tiles <= 0.05)`
    );
    check(
      outEarly.facing === 1 &&
        outLate.tileX > outEarly.tileX &&
        retEarly.facing === -1 &&
        retLate.tileX < retEarly.tileX,
      'Outbound caravan advances rightward (+1) and returning caravan returns leftward (-1) along frontier road'
    );
    check(
      rmFixedA.tileX === rmFixedB.tileX && rmFixedA.tileY === rmFixedB.tileY,
      'computeWave63CaravanTrailPosition freezes exact tile coordinates when reducedMotion is enabled'
    );
  }

  // =========================================================================
  // 5. Wire-Format Decoding, Day-1 Zero-Op, Camera Culling & Full renderGame
  // =========================================================================
  {
    const cam = { x: 20 * TILE_SIZE, y: 20 * TILE_SIZE, zoom: 1.0 };

    // Build real Wave 62 Agri/Taming/Caravan engine state BEFORE installing Math.random guard
    let agri = createAgriTamingCaravanState({
      seed: 6304,
      day: 16,
      stockpile: { food: 120, silver: 400 },
      plots: [
        { id: 'plot_corn', name: 'South Cornfield', cropId: 'corn', soilType: 'rich_soil', totalTiles: 12, growthProgress: 0.55 },
        { id: 'plot_rice', name: 'East Rice Terrace', cropId: 'rice', soilType: 'normal_soil', totalTiles: 8, growthProgress: 0.40 },
      ],
      animals: [
        {
          id: 'an_muf_1',
          name: 'Bramble',
          speciesId: 'muffalo',
          training: { obedience: 3, haul: 4 },
          bondedColonistId: 'w63_col_1',
          bondedColonistName: 'Lina',
        },
        {
          id: 'an_horse_1',
          name: 'Cinder',
          speciesId: 'horse',
          training: { obedience: 3 },
        },
        {
          id: 'an_husky_1',
          name: 'Pip',
          speciesId: 'husky',
          training: { obedience: 3, rescue: 5, haul: 6 },
          bondedColonistId: 'w63_col_2',
          bondedColonistName: 'Bram',
        },
        {
          id: 'an_warg_1',
          name: 'Fang',
          speciesId: 'warg',
          training: { obedience: 3, release_attack: 4 },
        },
        {
          id: 'an_thrumbo_1',
          name: 'Ivory',
          speciesId: 'thrumbo',
          training: { obedience: 3, release_attack: 4, rescue: 3 },
          bondedColonistId: 'w63_col_3',
          bondedColonistName: 'Dax',
        },
        {
          id: 'an_pack_caravan',
          name: 'Tundra',
          speciesId: 'muffalo',
          training: { obedience: 3 },
        },
      ],
      quests: [
        {
          id: 'q_stash_1',
          questType: 'item_stash',
          title: 'Highland Supply Cache',
          distanceTiles: 6,
          expiryDays: 12,
          rewardSilver: 180,
        },
      ],
    });
    const blightRes = triggerCropBlight(agri, { plotId: 'plot_corn', initialBlightedPct: 32, force: true });
    agri = blightRes.state;
    const hazRes = triggerClimateHazard(agri, { hazardId: 'toxic_fallout', durationDays: 6 });
    agri = hazRes.state;
    const disp = dispatchWorldCaravan(agri, {
      id: 'cv_timber_1',
      name: 'Timber Ridge Caravan',
      questId: 'q_stash_1',
      colonistCount: 2,
      colonistCombatPower: 80,
      animalIds: ['an_pack_caravan'],
      mealsPacked: 20,
    });
    agri = disp.state;
    check(blightRes.ok && hazRes.ok && disp.result.ok, 'Real Agri/Taming/Caravan triggers & dispatchWorldCaravan succeed for active fixture');
    if (agri.caravans[0]) {
      agri.caravans[0].progressTiles = 2.4;
    }

    const compactJson = serializeAgriTamingForSave(agri);
    const compactParsed = { ...(JSON.parse(compactJson) as Record<string, unknown>), ld: 16, hd: 16 };

    const day1 = makeCleanDay1World(630402);
    const day1Before = JSON.stringify(day1);

    // Calm/inactive rimworldAgri (healthy plots, no hazards, no animals, only returned caravan)
    const calmAgriState = makeCleanDay1World(630403);
    (calmAgriState as unknown as Record<string, unknown>).livingExpansion = {
      rimworldAgri: {
        plots: [{ id: 'p_ok', cropId: 'rice', blightedPct: 0, intactRatio: 1 }],
        activeHazards: [],
        animals: [],
        caravans: [{ id: 'c_done', status: 'returned', distanceTiles: 4, progressTiles: 4 }],
      },
    };

    const malformedState = makeCleanDay1World(630404);
    (malformedState as unknown as Record<string, unknown>).livingExpansion = {
      rimworldAgri: '{broken_json',
    };

    // Full active frontier colony with grow tiles, ranch pen, and all 4 Wave 63 FX active!
    const activeState = makeCleanDay1World(630405);
    activeState.day = 16;
    activeState.gameTime = 1640.0;
    for (let gx = 16; gx <= 18; gx++) {
      for (let gy = 17; gy <= 18; gy++) {
        activeState.tiles[gy][gx].zone = 'grow';
        activeState.tiles[gy][gx].cropGrowth = 0.65;
      }
    }
    activeState.animalHusbandry = {
      pens: [{ id: 'pen_1', name: 'North Ranch', x: 22, y: 17, width: 4, height: 3, enclosed: true, fenceCount: 14, area: 12 }],
      animals: [
        {
          id: 'ranch_muf_1',
          name: 'Bramble',
          species: 'muffalo',
          kind: 'livestock',
          ageDays: 40,
          tamedDay: 8,
          penId: 'pen_1',
          bondedPawnId: 'w63_col_1',
          health: 100,
          hunger: 85,
          dead: false,
          milkCooldown: 0,
          woolCooldown: 0,
          eggCooldown: 0,
          trainLevel: 3,
        } as unknown as NonNullable<GameState['animalHusbandry']>['animals'][number],
      ],
      totalShearings: 0,
      totalMilkings: 0,
      totalEggs: 0,
      totalButchers: 0,
      lastTickDay: 16,
    } as unknown as GameState['animalHusbandry'];

    (activeState as unknown as Record<string, unknown>).livingExpansion = {
      rimworldAgri: compactParsed,
    };
    markGridDirty(activeState);
    const activeBefore = JSON.stringify(activeState);

    // Clone variants for all 4 wire formats (full object, JSON string, { p } object wrapper, { p } JSON string wrapper)
    const fullObjState = structuredClone(activeState);
    (fullObjState as unknown as Record<string, unknown>).livingExpansion = { rimworldAgri: agri };

    const jsonStrState = structuredClone(activeState);
    (jsonStrState as unknown as Record<string, unknown>).livingExpansion = { rimworldAgri: compactJson };

    const pWrapObjState = structuredClone(activeState);
    (pWrapObjState as unknown as Record<string, unknown>).livingExpansion = {
      rimworldAgri: { v: 1, ld: 16, p: compactParsed },
    };

    const pWrapStrState = structuredClone(activeState);
    (pWrapStrState as unknown as Record<string, unknown>).livingExpansion = {
      rimworldAgri: { v: 1, ld: 16, p: compactJson },
    };

    // World-only active state (blighted crops + trained animals + active caravan, NO viewport climate hazard)
    const worldOnlyState = structuredClone(activeState);
    const agriNoHazard = structuredClone(agri);
    agriNoHazard.activeHazards = [];
    (worldOnlyState as unknown as Record<string, unknown>).livingExpansion = {
      rimworldAgri: agriNoHazard,
    };

    // Separate climate hazard test states for volcanic_winter, cold_snap, heat_wave
    const makeHazardState = (hzId: 'volcanic_winter' | 'cold_snap' | 'heat_wave') => {
      const s = makeCleanDay1World(630410);
      (s as unknown as Record<string, unknown>).livingExpansion = {
        rimworldAgri: {
          activeHazards: [{ id: hzId, remainingDays: 4 }],
        },
      };
      return s;
    };
    const vwState = makeHazardState('volcanic_winter');
    const csState = makeHazardState('cold_snap');
    const hwState = makeHazardState('heat_wave');

    // Clean full renderGame fixture without legacy livestock sprite (proves all 4 Wave 63 FX stay Suite 203 & Wave 21 clean inside full renderGame)
    const activeNoLivestock = structuredClone(activeState);
    activeNoLivestock.animalHusbandry = undefined;
    markGridDirty(activeNoLivestock);

    // Duck-typed activeCaravans alias (returning + at_site), blightedTiles fallback, courtyard fallback (0 grow tiles) & pet pawn attachment
    const duckEdgeState = makeCleanDay1World(630411);
    const petPawn = structuredClone(duckEdgeState.pawns[0]);
    petPawn.id = 'w63_pet_1';
    petPawn.name = 'Scout Hound';
    petPawn.faction = 'pet';
    petPawn.x = 21.5;
    petPawn.y = 20.5;
    duckEdgeState.pawns.push(petPawn);
    (duckEdgeState as unknown as Record<string, unknown>).livingExpansion = {
      rimworldAgri: {
        plots: [{ id: 'duck_blight', cropId: 'healroot', blightedTiles: 4 }],
        animals: [
          { id: 'duck_husky', speciesId: 'husky', obedience: 3, rescue: 4, bonded: true },
        ],
        activeCaravans: [
          { id: 'cv_ret', status: 'returning', animalSpecies: ['horse', 'muffalo'], distanceTiles: 8, progressTiles: 3.2 },
          { id: 'cv_site', status: 'at_site', animalSpecies: ['muffalo'], distanceTiles: 6, progressTiles: 6.0 },
        ],
      },
    };
    markGridDirty(duckEdgeState);

    // Hydroponics basin tile anchoring for blighted indoor crop plots
    const hydroBlightState = makeCleanDay1World(630412);
    hydroBlightState.tiles[19][22].structure = {
      type: 'hydroponics_basin',
      hp: 100,
      maxHp: 100,
    };
    (hydroBlightState as unknown as Record<string, unknown>).livingExpansion = {
      rimworldAgri: {
        plots: [{ id: 'hydro_rice', cropId: 'rice', blighted: true }],
      },
    };
    markGridDirty(hydroBlightState);

    // Patch Math.random to strictly fail if anything inside render calls it!
    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in Wave 63 renderer FX');
    };

    try {
      // Day-1 zero-op proofs
      check(
        resolveLiveWave63AgriCaravanVisualState(day1) === null,
        'resolveLiveWave63AgriCaravanVisualState returns null on Day-1 empty world'
      );
      check(
        resolveLiveWave63AgriCaravanVisualState(calmAgriState) === null,
        'resolveLiveWave63AgriCaravanVisualState returns null when rimworldAgri is completely calm/inactive'
      );
      check(
        resolveLiveWave63AgriCaravanVisualState(malformedState) === null,
        'resolveLiveWave63AgriCaravanVisualState safely returns null on malformed JSON payload'
      );

      const noopRec = createRecordingCanvas(840, 560);
      drawLiveWave63AgriCaravanFx(noopRec.ctx, day1, cam, 5.0, false, false);
      drawLiveWave63AgriCaravanFx(noopRec.ctx, calmAgriState, cam, 5.0, false, false);
      drawLiveWave63AgriCaravanFx(noopRec.ctx, malformedState, cam, 5.0, false, false);
      check(
        noopRec.ops.length === 0 && noopRec.saveCount === 0 && noopRec.restoreCount === 0,
        'drawLiveWave63AgriCaravanFx emits strictly 0 canvas ops & 0 save/restore on Day-1 / calm / malformed states'
      );

      // Day-1 full renderGame parity, zero mutation, Suite 203 clean
      const day1RecA = createRecordingCanvas(840, 560);
      const day1RecB = createRecordingCanvas(840, 560);
      renderGame(day1RecA.ctx, 840, 560, day1, cam, [], { category: 'select' }, null, false, false, false);
      renderGame(day1RecB.ctx, 840, 560, day1, cam, [], { category: 'select' }, null, false, false, false);
      check(
        day1RecA.nanCount === 0 &&
          day1RecA.saveCount === day1RecA.restoreCount &&
          day1RecA.ops.join('|') === day1RecB.ops.join('|') &&
          hasNoGuardedHex(day1RecA) &&
          JSON.stringify(day1) === day1Before,
        'Day-1 full renderGame stays deterministic, 0 NaN, balanced save/restore, Suite 203 clean & 0 mutation'
      );

      // All 4 wire formats decode identically!
      const vCompact = resolveLiveWave63AgriCaravanVisualState(activeState);
      const vFull = resolveLiveWave63AgriCaravanVisualState(fullObjState);
      const vJson = resolveLiveWave63AgriCaravanVisualState(jsonStrState);
      const vPObj = resolveLiveWave63AgriCaravanVisualState(pWrapObjState);
      const vPStr = resolveLiveWave63AgriCaravanVisualState(pWrapStrState);

      check(
        vCompact !== null &&
          vCompact.blightedCrops.length >= 2 &&
          vCompact.activeHazards.length === 1 &&
          vCompact.activeHazards[0].hazardId === 'toxic_fallout' &&
          vCompact.tamedAnimals.length === 5 &&
          vCompact.activeCaravans.length === 1 &&
          vCompact.activeCaravans[0].status === 'outbound',
        'Compact wire resolver extracts blighted grow tiles, toxic_fallout hazard, 5 at-camp tamed animals (excluding caravan beast) & 1 active outbound caravan'
      );
      check(
        vCompact !== null &&
          vCompact.blightedCrops.every((c) => c.tileX >= 16 && c.tileX <= 18 && c.tileY >= 17 && c.tileY <= 18),
        'Blighted crop overlays anchor directly onto the colony grow zone tiles'
      );
      check(
        vCompact !== null &&
          vCompact.activeCaravans[0].animalSpecies.includes('muffalo'),
        'Caravan resolver maps compact caravan animalIds back to real pack animal species (muffalo)'
      );
      check(
        JSON.stringify(vCompact) === JSON.stringify(vFull) &&
          JSON.stringify(vCompact) === JSON.stringify(vJson) &&
          JSON.stringify(vCompact) === JSON.stringify(vPObj) &&
          JSON.stringify(vCompact) === JSON.stringify(vPStr),
        'All 5 wire formats (full object, compact object+ld/hd, JSON string, {p:obj}, {p:str}) decode to identical visual state'
      );

      // Direct live FX pass: determinism, all 4 feature signatures, Suite 203 clean
      const liveFxA = createRecordingCanvas(840, 560);
      const liveFxB = createRecordingCanvas(840, 560);
      drawLiveWave63AgriCaravanFx(liveFxA.ctx, activeState, cam, 14.5, false, false);
      drawLiveWave63AgriCaravanFx(liveFxB.ctx, activeState, cam, 14.5, false, false);
      check(
        liveFxA.ops.length > 260 &&
          liveFxA.ops.join('|') === liveFxB.ops.join('|') &&
          liveFxA.nanCount === 0 &&
          liveFxA.saveCount === liveFxA.restoreCount &&
          hasNoGuardedHex(liveFxA),
        `drawLiveWave63AgriCaravanFx renders full 4-feature combo deterministically (${liveFxA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203/Wave 21 clean)`
      );
      check(
        liveFxA.fillStyles.has('#bef264') &&
          liveFxA.fillStyles.has('#a3b829') &&
          liveFxA.fillStyles.has('#78350f') &&
          liveFxA.fillStyles.has('#fbbf24') &&
          liveFxA.fillStyles.has('#f59e0b') &&
          liveFxA.texts.some((t) => t.text === 'Caravan · Outbound'),
        'Live Wave 63 FX draws crop blight spores, toxic fallout atmosphere, pack-saddle/collar/Bond Heart & Caravan · Outbound silhouette'
      );

      // Remaining 3 climate hazards via live pass
      const vwRec = createRecordingCanvas(840, 560);
      const csRec = createRecordingCanvas(840, 560);
      const hwRec = createRecordingCanvas(840, 560);
      drawLiveWave63AgriCaravanFx(vwRec.ctx, vwState, cam, 9.0, false, false);
      drawLiveWave63AgriCaravanFx(csRec.ctx, csState, cam, 9.0, false, false);
      drawLiveWave63AgriCaravanFx(hwRec.ctx, hwState, cam, 9.0, false, false);
      check(
        vwRec.fillStyles.has('#94a3b8') &&
          csRec.strokeStyles.has('#7dd3fc') &&
          hwRec.fillStyles.has('#fde047') &&
          [vwRec, csRec, hwRec].every(
            (r) => r.nanCount === 0 && r.saveCount === r.restoreCount && hasNoGuardedHex(r)
          ),
        'Live Wave 63 pass renders volcanic_winter, cold_snap & heat_wave overlays cleanly with 0 NaN & Suite 203/Wave 21 clean'
      );

      // Full renderGame integration with ALL 4 Wave 63 FX active (including live ranch livestock attachment)!
      const fullA = createRecordingCanvas(840, 560);
      const fullB = createRecordingCanvas(840, 560);
      renderGame(fullA.ctx, 840, 560, activeState, cam, [], { category: 'select' }, null, false, false, false);
      renderGame(fullB.ctx, 840, 560, activeState, cam, [], { category: 'select' }, null, false, false, false);
      check(
        fullA.nanCount === 0 &&
          fullB.nanCount === 0 &&
          fullA.saveCount === fullA.restoreCount &&
          fullA.ops.join('|') === fullB.ops.join('|') &&
          hasNoSuite203Hex(fullA),
        `Full active renderGame with all 4 Wave 63 FX achieves deterministic parity (${fullA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203 clean)`
      );
      check(
        fullA.fillStyles.has('#bef264') &&
          fullA.fillStyles.has('#a3b829') &&
          fullA.texts.some((t) => t.text === 'Caravan · Outbound'),
        'Full renderGame executes live Wave 63 blight, climate hazard, animal & caravan overlays seamlessly'
      );
      check(
        fullA.texts.every((t) => !t.text.includes('_')),
        'All rendered canvas text labels remain 100% plain English with 0 raw snake_case'
      );
      check(
        JSON.stringify(activeState) === activeBefore,
        'Full active renderGame performs strictly 0 state mutation'
      );

      // Full renderGame without legacy livestock muffalo proves all 4 Wave 63 FX are 100% Suite 203 AND Wave 21 frost-hex clean
      const fullNoLive = createRecordingCanvas(840, 560);
      renderGame(fullNoLive.ctx, 840, 560, activeNoLivestock, cam, [], { category: 'select' }, null, false, false, false);
      check(
        fullNoLive.nanCount === 0 &&
          fullNoLive.saveCount === fullNoLive.restoreCount &&
          hasNoGuardedHex(fullNoLive) &&
          fullNoLive.fillStyles.has('#bef264') &&
          fullNoLive.fillStyles.has('#a3b829') &&
          fullNoLive.texts.some((t) => t.text === 'Caravan · Outbound'),
        'Full renderGame with courtyard Wave 63 FX stays 100% Suite 203 AND Wave 21 frost-hex clean'
      );

      // Duck-typed activeCaravans alias, blightedTiles fallback, courtyard garden fallback & pet pawn attachment
      const duckVis = resolveLiveWave63AgriCaravanVisualState(duckEdgeState);
      check(
        duckVis !== null &&
          duckVis.blightedCrops.length === 1 &&
          duckVis.tamedAnimals.length === 1 &&
          duckVis.tamedAnimals[0].tileX === 21.5 &&
          duckVis.tamedAnimals[0].tileY === 20.5 &&
          duckVis.tamedAnimals[0].drawSilhouette === false &&
          duckVis.activeCaravans.length === 2,
        'Duck-typed resolver supports blightedTiles, courtyard garden fallback, live pet pawn attachment & activeCaravans alias'
      );
      const duckRec = createRecordingCanvas(840, 560);
      drawLiveWave63AgriCaravanFx(duckRec.ctx, duckEdgeState, cam, 11.0, false, false);
      check(
        duckRec.texts.some((t) => t.text === 'Caravan · Returning') &&
          duckRec.texts.some((t) => t.text === 'Caravan · At Site') &&
          duckRec.fillStyles.has('#10b981') &&
          duckRec.fillStyles.has('#38bdf8') &&
          duckRec.nanCount === 0 &&
          duckRec.saveCount === duckRec.restoreCount &&
          hasNoGuardedHex(duckRec),
        'Live Wave 63 FX renders returning & at_site caravans from activeCaravans alias cleanly with 0 NaN & Suite 203/Wave 21 clean'
      );

      // Hydroponics basin blight tile anchoring
      const hydroVis = resolveLiveWave63AgriCaravanVisualState(hydroBlightState);
      check(
        hydroVis !== null &&
          hydroVis.blightedCrops.length === 1 &&
          hydroVis.blightedCrops[0].tileX === 22 &&
          hydroVis.blightedCrops[0].tileY === 19,
        'Blighted indoor crop plot anchors spores cleanly onto live hydroponics_basin tile'
      );

      // lowPerf & reducedMotion on live full combo
      const liveLp = createRecordingCanvas(840, 560);
      drawLiveWave63AgriCaravanFx(liveLp.ctx, activeState, cam, 14.5, true, false);
      check(
        liveLp.gradientCount === 0 &&
          liveLp.ops.length > 90 &&
          liveLp.ops.length < liveFxA.ops.length &&
          liveLp.nanCount === 0 &&
          liveLp.saveCount === liveLp.restoreCount &&
          hasNoGuardedHex(liveLp),
        'drawLiveWave63AgriCaravanFx lowPerf emits 0 gradients & fewer ops while preserving all 4 FX layers'
      );

      const liveRm1 = createRecordingCanvas(840, 560);
      const liveRm2 = createRecordingCanvas(840, 560);
      drawLiveWave63AgriCaravanFx(liveRm1.ctx, activeState, cam, 2.0, false, true);
      drawLiveWave63AgriCaravanFx(liveRm2.ctx, activeState, cam, 58.0, false, true);
      check(
        liveRm1.ops.join('|') === liveRm2.ops.join('|') && liveRm1.nanCount === 0,
        'drawLiveWave63AgriCaravanFx reducedMotion freezes all 4 FX layers deterministically across time'
      );

      // Camera frustum culling proofs
      const farCam = {
        x: 2 * TILE_SIZE,
        y: 2 * TILE_SIZE,
        zoom: 1.0,
        minX: 0,
        maxX: 4,
        minY: 0,
        maxY: 4,
        width: 320,
        height: 240,
      };
      const worldCulled = createRecordingCanvas(320, 240);
      drawLiveWave63AgriCaravanFx(worldCulled.ctx, worldOnlyState, farCam, 14.5, false, false);
      check(
        worldCulled.ops.length === 0 && worldCulled.saveCount === 0 && worldCulled.restoreCount === 0,
        'Camera frustum culling emits strictly 0 ops when blighted crops, animals & caravans are off-screen'
      );

      const comboCulled = createRecordingCanvas(320, 240);
      drawLiveWave63AgriCaravanFx(comboCulled.ctx, activeState, farCam, 14.5, false, false);
      check(
        comboCulled.ops.length > 0 &&
          comboCulled.ops.length < liveFxA.ops.length &&
          comboCulled.nanCount === 0 &&
          comboCulled.saveCount === comboCulled.restoreCount,
        'Camera culling skips off-screen world FX while still rendering viewport-wide climate hazard cleanly'
      );

      const nanCamRec = createRecordingCanvas(320, 240);
      drawLiveWave63AgriCaravanFx(
        nanCamRec.ctx,
        activeState,
        { x: Number.NaN, y: 20, zoom: 1 },
        5.0,
        false,
        false
      );
      check(
        nanCamRec.ops.length === 0 && nanCamRec.nanCount === 0 && nanCamRec.saveCount === nanCamRec.restoreCount,
        'Non-finite camera safely emits 0 ops & 0 NaN'
      );
    } finally {
      Math.random = origRandom;
    }

    check(randomCalls === 0, `0 Math.random() calls across all Wave 63 render passes (got ${randomCalls})`);
  }

  // =========================================================================
  // 6. Static Renderer Source Hygiene Audit
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w63Idx = src.indexOf('Wave 63 Track 4: 2.5D Volumetric Agriculture');
    const w63Slice = w63Idx >= 0 ? src.slice(w63Idx).toLowerCase() : '';

    check(!src.includes(forbiddenRng), 'src/game/renderer.ts contains 0 occurrences of forbidden Math.random()');
    check(!src.includes(forbiddenBridge), 'src/game/renderer.ts contains 0 occurrences of forbidden liveRuntimeBridge');
    check(
      w63Idx >= 0 &&
        src.includes('export function drawCropBlightSpores25d') &&
        src.includes('export function drawClimateHazardAtmosphere25d') &&
        src.includes('export function drawTrainedCompanionAnimalBadge25d') &&
        src.includes('export function drawPackAnimalCaravanTrail25d') &&
        src.includes('export function computeWave63CaravanTrailPosition') &&
        src.includes('export function resolveLiveWave63AgriCaravanVisualState') &&
        src.includes('export function drawLiveWave63AgriCaravanFx'),
      'All Wave 63 Track 4 pure deterministic 2.5D render helpers are exported from src/game/renderer.ts'
    );
    check(
      w63Slice.length > 0 &&
        !w63Slice.includes(SUITE_203_GUARDED_HEXES[0]) &&
        !w63Slice.includes(SUITE_203_GUARDED_HEXES[1]) &&
        !w63Slice.includes(SUITE_203_GUARDED_HEXES[2]) &&
        !w63Slice.includes(WAVE_21_FROST_HEX),
      'Wave 63 Track 4 renderer section contains 0 Suite 203 guarded hexes and 0 Wave 21 frost sentinel hexes'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 63 Track 4 2.5D Volumetric Crop Blight, Climate Hazards, Trained Companion Animals & Pack-Animal Caravan FX: ${assertions}/${assertions} assertions passed (blight spores + wilt rings + biohazard leaf crest, all 4 climate hazards, leather pack-saddles + golden training collars + amber Bond Hearts, zero-teleport pack caravan silhouettes, all 5 wire formats, Day-1 zero-op, camera culling, lowPerf/reducedMotion, 0 Math.random, 0 NaN, balanced save/restore, 0 state mutation, 0 bridge imports, Suite 203/371 clean).`
    : `Wave 63 Track 4 2.5D Agri/Caravan FX: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 5).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave63RendererAgriCaravanFx') ||
    process.argv[1].includes('w63_renderer_agri_caravan_fx'));

if (isDirectRun) {
  const res = runWave63RendererAgriCaravanFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
