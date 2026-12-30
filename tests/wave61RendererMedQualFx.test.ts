import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  computeSpeechBubbleHudSafeRect,
  drawLiveWave61MedQualMultiverseFx,
  drawMedicalImmunityArc25d,
  drawMultiverseConstellationCrest25d,
  drawMultiverseRiftBeacon25d,
  drawQualityInspirationAura25d,
  placeSpeechBubbleInHudSafeZone,
  renderGame,
  resolveLiveWave61MedQualMultiverseVisualState,
  type SpeechBubbleRect,
} from '../src/game/renderer';
import type { GameState, Pawn } from '../src/game/types';

interface DrawnRoundRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

interface DrawnText {
  text: string;
  x: number;
  y: number;
}

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  roundRects: DrawnRoundRect[];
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

function createRecordingCanvas(width = 840, height = 560): RecordedCanvas {
  const ops: string[] = [];
  const roundRects: DrawnRoundRect[] = [];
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
      roundRects.push({ x, y, w, h, r: rad });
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
    measureText: (txt: string) => ({ width: String(txt).length * 6.5 }),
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
    roundRects,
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

function makeCleanDay1World(seed = 610401): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Frontier Haven',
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
  state.floatingTexts = [];
  state.relationships = {};
  state.sculptures = [];
  state.screenShake = 0;
  state.gameTime = 120.0;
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
  const names = ['Lina', 'Bram', 'Dax', 'Sera', 'Kael'];
  const colonists: Pawn[] = names.map((name, idx) => {
    const cloned = structuredClone(baseColonists[idx] ?? template);
    if (cloned.appearance) {
      cloned.appearance = {
        ...cloned.appearance,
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
      id: `w61_col_${idx + 1}`,
      name,
      faction: 'colony',
      look: { ...(cloned.look ?? {}), top: 'scout_tunic', accessory: 'none' },
      x: 18 + idx * 2,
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
  markGridDirty(state);
  return state;
}

function screenToTile(
  sx: number,
  sy: number,
  width: number,
  height: number,
  cam: { x: number; y: number; zoom: number }
): { x: number; y: number } {
  return {
    x: ((sx - width / 2) / cam.zoom + cam.x) / TILE_SIZE,
    y: ((sy - height / 2) / cam.zoom + cam.y) / TILE_SIZE,
  };
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function runWave61RendererMedQualFxTests(): {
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

  const monoMeasure = (s: string) => s.length * 6.5;

  // =========================================================================
  // 1. 390x844 Portrait Plans/Watch Left-Button Clearance & Below-456 Wide Lane
  // =========================================================================
  {
    const plansBtn = { x: 6, y: 350, w: 56, h: 46 }; // x=6..62, y=350..396
    const watchBtn = { x: 6, y: 402, w: 56, h: 46 }; // x=6..62, y=402..448
    const portraitCalm = computeSpeechBubbleHudSafeRect(390, 844, false);
    const portraitHostiles = computeSpeechBubbleHudSafeRect(390, 844, true);

    check(
      portraitCalm.isNarrowPortrait &&
        portraitCalm.safeLeft === 12 &&
        portraitCalm.safeRight === 332 &&
        portraitCalm.safeTop === 326 &&
        portraitCalm.safeBottom === 726 &&
        portraitCalm.leftRailClearX === 68 &&
        portraitCalm.leftRailTop === 344 &&
        portraitCalm.leftRailBottom === 456,
      '390x844 calm portrait safe rect defines leftRailClearX=68 for y=344..456 while keeping safeLeft=12 for wide lane'
    );

    check(
      portraitHostiles.isNarrowPortrait &&
        portraitHostiles.safeLeft === 12 &&
        portraitHostiles.safeRight === 332 &&
        portraitHostiles.safeTop === 380 &&
        portraitHostiles.leftRailClearX === 68 &&
        portraitHostiles.leftRailTop === 344 &&
        portraitHostiles.leftRailBottom === 456,
      '390x844 hostiles portrait preserves Plans/Watch clearance (68, 344..456) alongside safeTop=380'
    );

    // Exhaustive sweep across Plans (350..396) & Watch (402..448) vertical band
    const railBandYs = [330, 344, 350, 372, 396, 402, 424, 448, 455];
    const leftPawnXs = [10, 32, 58];
    let railBandAllClear = true;
    let railBandZeroBtnOverlap = true;
    for (const py of railBandYs) {
      for (const px of leftPawnXs) {
        const placed = placeSpeechBubbleInHudSafeZone({
          pawnX: px,
          pawnY: Math.max(portraitCalm.safeTop + 4, py + 24),
          preferredY: py,
          text: 'Inspecting perimeter walls!',
          hasGlyph: true,
          safeRect: portraitCalm,
          measureTextWidth: monoMeasure,
        });
        if (!placed) {
          railBandAllClear = false;
          continue;
        }
        if (placed.pillLeft < 68 - 0.01 || placed.pillRight > 332 + 0.01) {
          railBandAllClear = false;
        }
        const pillBox = { x: placed.pillLeft, y: placed.y, w: placed.w, h: placed.h };
        if (rectsOverlap(pillBox, plansBtn) || rectsOverlap(pillBox, watchBtn)) {
          railBandZeroBtnOverlap = false;
        }
      }
    }
    check(
      railBandAllClear,
      'All 27 speech bubble placements across y=330..455 strictly enforce pillLeft >= 68 and pillRight <= 332'
    );
    check(
      railBandZeroBtnOverlap,
      'Zero geometric overlap with Plans (x=6..62, y=350..396) or Watch (x=6..62, y=402..448) across entire sweep'
    );

    // Above 344 boundary (y=326, pillH=18 -> bottom=344 <= 344) clears Plans vertically and uses [12, 332]
    const aboveRail = placeSpeechBubbleInHudSafeZone({
      pawnX: 34,
      pawnY: 368,
      preferredY: 326,
      text: 'Dawn watch clear!',
      hasGlyph: false,
      safeRect: portraitCalm,
      measureTextWidth: monoMeasure,
    });
    check(
      aboveRail !== null &&
        aboveRail.pillLeft >= 12 &&
        aboveRail.pillLeft < 68 &&
        !rectsOverlap({ x: aboveRail.pillLeft, y: aboveRail.y, w: aboveRail.w, h: aboveRail.h }, plansBtn),
      'Bubble at y=326..344 sits strictly above Plans button and keeps full [12, 332] lane'
    );

    // Below 456 wide-lane proof (y=456, 488, 560, 640)
    const wideYs = [456, 488, 560, 640];
    let allWideLane = true;
    for (const wy of wideYs) {
      const placed = placeSpeechBubbleInHudSafeZone({
        pawnX: 36,
        pawnY: wy + 36,
        preferredY: wy,
        text: 'Harvesting golden barley!',
        hasGlyph: true,
        safeRect: portraitCalm,
        measureTextWidth: monoMeasure,
      });
      if (
        !placed ||
        placed.pillLeft < 12 - 0.01 ||
        placed.pillLeft >= 68 ||
        placed.pillRight > 332 + 0.01 ||
        rectsOverlap({ x: placed.pillLeft, y: placed.y, w: placed.w, h: placed.h }, watchBtn)
      ) {
        allWideLane = false;
      }
    }
    check(
      allWideLane,
      'Bubbles at and below y >= 456 enjoy full [12, 332] wide lane (pillLeft < 68) with 0 Watch overlap'
    );

    // Long text gets full 320px width below y>=456 vs 264px inside Plans/Watch band
    const longSpeech = 'Lina · Crafting a legendary solar sculpture inside the northern hall!';
    const inBandLong = placeSpeechBubbleInHudSafeZone({
      pawnX: 200,
      pawnY: 440,
      preferredY: 398,
      text: longSpeech,
      hasGlyph: true,
      safeRect: portraitCalm,
      measureTextWidth: monoMeasure,
    });
    const belowBandLong = placeSpeechBubbleInHudSafeZone({
      pawnX: 200,
      pawnY: 540,
      preferredY: 498,
      text: longSpeech,
      hasGlyph: true,
      safeRect: portraitCalm,
      measureTextWidth: monoMeasure,
    });
    check(
      inBandLong !== null &&
        belowBandLong !== null &&
        inBandLong.pillLeft >= 68 &&
        inBandLong.w <= 332 - 68 + 0.01 &&
        belowBandLong.pillLeft >= 12 &&
        belowBandLong.w > inBandLong.w &&
        belowBandLong.w <= 332 - 12 + 0.01,
      'Long speech uses [68, 332] (<=264px) inside Plans/Watch band and expands to [12, 332] (<=320px) below y>=456'
    );

    // Stacking upward from below 456 into 344..456 automatically shifts right of x=68
    const occBelow: SpeechBubbleRect[] = [{ left: 10, right: 200, top: 460, bottom: 482 }];
    const stackedIntoRail = placeSpeechBubbleInHudSafeZone({
      pawnX: 38,
      pawnY: 505,
      preferredY: 466,
      text: 'Stacked upward!',
      hasGlyph: false,
      safeRect: portraitCalm,
      measureTextWidth: monoMeasure,
      occupied: occBelow,
    });
    check(
      stackedIntoRail !== null &&
        stackedIntoRail.y < 456 &&
        stackedIntoRail.pillLeft >= 68 &&
        !rectsOverlap(
          { x: stackedIntoRail.pillLeft, y: stackedIntoRail.y, w: stackedIntoRail.w, h: stackedIntoRail.h },
          watchBtn
        ),
      'Bubble stacking upward from y=466 into Watch band (y<456) automatically clamps to x >= 68'
    );

    // Full renderGame 390x844 proof with pawns directly beside Plans, Watch, and below 456
    const W = 390;
    const H = 844;
    const cam = { x: 20 * TILE_SIZE, y: 20 * TILE_SIZE, zoom: 1.0 };
    const state = makeCleanDay1World(610402);

    const pPlans = screenToTile(34, 412, W, H, cam); // preferredY = 369 (Plans band)
    state.pawns[0].x = pPlans.x;
    state.pawns[0].y = pPlans.y;
    state.pawns[0].speechBubble = {
      from: state.gameTime - 1,
      icon: '🔨',
      text: 'Building plans ready!',
      until: state.gameTime + 10,
    };

    const pWatch = screenToTile(36, 462, W, H, cam); // preferredY = 419 (Watch band)
    state.pawns[1].x = pWatch.x;
    state.pawns[1].y = pWatch.y;
    state.pawns[1].speechBubble = {
      from: state.gameTime - 1,
      icon: '👁️',
      text: 'Watching the perimeter!',
      until: state.gameTime + 10,
    };

    const pWide = screenToTile(36, 560, W, H, cam); // preferredY = 517 (below 456 wide lane!)
    state.pawns[2].x = pWide.x;
    state.pawns[2].y = pWide.y;
    state.pawns[2].speechBubble = {
      from: state.gameTime - 1,
      icon: '🏠',
      text: 'Wide lane cozy hearth!',
      until: state.gameTime + 10,
    };

    const rec = createRecordingCanvas(W, H);
    renderGame(rec.ctx, W, H, state, cam, [], { category: 'select' }, null, false, true, false);
    const pills = rec.roundRects.filter((r) => Math.abs(r.h - 18) < 0.1 && Math.abs(r.r - 6) < 0.1);
    const plansPill = pills.find((p) => p.y >= 344 && p.y < 398);
    const watchPill = pills.find((p) => p.y >= 398 && p.y < 456);
    const widePill = pills.find((p) => p.y >= 456);

    check(pills.length === 3, `390x844 live renderGame draws all 3 test speech pills (got ${pills.length})`);
    check(
      plansPill !== undefined &&
        plansPill.x >= 68 - 0.01 &&
        plansPill.x + plansPill.w <= 332.01 &&
        !rectsOverlap(plansPill, plansBtn),
      '390x844 renderGame speech pill beside Plans button strictly clears x >= 68 with 0 Plans overlap'
    );
    check(
      watchPill !== undefined &&
        watchPill.x >= 68 - 0.01 &&
        watchPill.x + watchPill.w <= 332.01 &&
        !rectsOverlap(watchPill, watchBtn),
      '390x844 renderGame speech pill beside Watch button strictly clears x >= 68 with 0 Watch overlap'
    );
    check(
      widePill !== undefined &&
        widePill.x >= 12 - 0.01 &&
        widePill.x < 68 &&
        widePill.x + widePill.w <= 332.01,
      '390x844 renderGame speech pill below y >= 456 uses full [12, 332] wide lane (x < 68)'
    );
    check(
      rec.nanCount === 0 && rec.saveCount === rec.restoreCount && hasNoSuite203Hex(rec),
      '390x844 Plans/Watch renderGame stays 0 NaN, balanced save/restore, Suite 203 clean'
    );
  }

  // =========================================================================
  // 2. drawMedicalImmunityArc25d — Direct 2.5D Volumetric Unit Tests
  // =========================================================================
  {
    const winA = createRecordingCanvas(320, 240);
    const winB = createRecordingCanvas(320, 240);
    drawMedicalImmunityArc25d(winA.ctx, 160, 120, {
      immunity: 0.78,
      severity: 0.46,
      tended: true,
      hospitalBed: true,
      diseaseName: 'Plague',
      timeSec: 4.2,
    });
    drawMedicalImmunityArc25d(winB.ctx, 160, 120, {
      immunity: 0.78,
      severity: 0.46,
      tended: true,
      hospitalBed: true,
      diseaseName: 'Plague',
      timeSec: 4.2,
    });

    check(
      winA.ops.length > 20 && winA.nanCount === 0 && winA.saveCount === winA.restoreCount,
      `drawMedicalImmunityArc25d emits rich deterministic ops (${winA.ops.length}), 0 NaN, balanced save/restore`
    );
    check(
      winA.ops.join('|') === winB.ops.join('|'),
      'drawMedicalImmunityArc25d achieves byte-for-byte deterministic parity'
    );
    check(
      winA.strokeStyles.has('#059669') &&
        winA.strokeStyles.has('#10b981') &&
        winA.fillStyles.has('#6ee7b7'),
      'drawMedicalImmunityArc25d paints crisp emerald immunity arc & leading pearl'
    );
    check(
      winA.strokeStyles.has('#d97706') &&
        winA.strokeStyles.has('#fbbf24') &&
        winA.fillStyles.has('#fde68a'),
      'drawMedicalImmunityArc25d paints crisp amber disease severity arc & leading pearl'
    );
    check(
      winA.strokeStyles.has('#38bdf8') && winA.fillStyles.has('#22d3ee'),
      'drawMedicalImmunityArc25d highlights Hospital Bed bezel & clinical tended vitals pip'
    );
    check(
      winA.gradientCount >= 1 && hasNoSuite203Hex(winA),
      'drawMedicalImmunityArc25d renders volumetric aura gradient with 0 Suite 203 guarded hexes'
    );

    // Critical severity trailing immunity
    const crit = createRecordingCanvas(320, 240);
    drawMedicalImmunityArc25d(crit.ctx, 160, 120, {
      immunity: 0.32,
      severity: 0.86,
      tended: false,
      hospitalBed: false,
      timeSec: 2.5,
    });
    check(
      crit.strokeStyles.has('#f97316') &&
        crit.strokeStyles.has('#fb923c') &&
        crit.nanCount === 0 &&
        hasNoSuite203Hex(crit),
      'drawMedicalImmunityArc25d escalates critical severity ring to Suite-203-safe burnt-orange/amber'
    );

    // lowPerf culls gradients; reducedMotion freezes phase across time
    const lp = createRecordingCanvas(320, 240);
    drawMedicalImmunityArc25d(lp.ctx, 160, 120, {
      immunity: 0.6,
      severity: 0.5,
      lowPerf: true,
      timeSec: 3.1,
    });
    check(
      lp.gradientCount === 0 && lp.arcCount >= 4 && lp.nanCount === 0 && lp.saveCount === lp.restoreCount,
      'drawMedicalImmunityArc25d lowPerf emits 0 gradients while preserving dual immunity/severity arcs'
    );

    const rm1 = createRecordingCanvas(320, 240);
    const rm2 = createRecordingCanvas(320, 240);
    drawMedicalImmunityArc25d(rm1.ctx, 160, 120, {
      immunity: 0.65,
      severity: 0.55,
      reducedMotion: true,
      timeSec: 0,
    });
    drawMedicalImmunityArc25d(rm2.ctx, 160, 120, {
      immunity: 0.65,
      severity: 0.55,
      reducedMotion: true,
      timeSec: 17.5,
    });
    check(
      rm1.ops.join('|') === rm2.ops.join('|'),
      'drawMedicalImmunityArc25d reducedMotion freezes animation deterministically across time'
    );

    // NaN / zero guards
    const nanRec = createRecordingCanvas(320, 240);
    drawMedicalImmunityArc25d(nanRec.ctx, Number.NaN, 120, { immunity: 0.5, severity: 0.5 });
    drawMedicalImmunityArc25d(nanRec.ctx, 160, 120, { immunity: 0, severity: 0 });
    check(
      nanRec.ops.length === 0 && nanRec.nanCount === 0 && nanRec.saveCount === nanRec.restoreCount,
      'drawMedicalImmunityArc25d safely no-ops on NaN coordinates or zero immunity/severity'
    );

    const clamped = createRecordingCanvas(320, 240);
    drawMedicalImmunityArc25d(clamped.ctx, 160, 120, {
      immunity: 1.9,
      severity: -0.4,
      scale: Number.NaN,
      timeSec: Number.POSITIVE_INFINITY,
    });
    check(
      clamped.ops.length > 0 && clamped.nanCount === 0 && clamped.saveCount === clamped.restoreCount,
      'drawMedicalImmunityArc25d clamps out-of-range immunity/severity/scale/time cleanly with 0 NaN'
    );
  }

  // =========================================================================
  // 3. drawQualityInspirationAura25d — Masterwork/Legendary Glint & Inspiration Halo
  // =========================================================================
  {
    const mwA = createRecordingCanvas(320, 240);
    const mwB = createRecordingCanvas(320, 240);
    drawQualityInspirationAura25d(mwA.ctx, 140, 110, {
      mode: 'quality_glint',
      quality: 'masterwork',
      timeSec: 3.4,
    });
    drawQualityInspirationAura25d(mwB.ctx, 140, 110, {
      mode: 'quality_glint',
      quality: 'masterwork',
      timeSec: 3.4,
    });
    check(
      mwA.ops.length > 15 &&
        mwA.ops.join('|') === mwB.ops.join('|') &&
        mwA.nanCount === 0 &&
        mwA.saveCount === mwA.restoreCount &&
        hasNoSuite203Hex(mwA),
      'drawQualityInspirationAura25d masterwork glint is deterministic, balanced, 0 NaN & Suite 203 clean'
    );
    check(
      mwA.fillStyles.has('#fbbf24') && mwA.fillStyles.has('#fffbeb') && mwA.gradientCount >= 1,
      'Masterwork glint draws shimmering golden volumetric star & luminous ivory core'
    );

    const legSculp = createRecordingCanvas(320, 240);
    drawQualityInspirationAura25d(legSculp.ctx, 140, 110, {
      mode: 'quality_glint',
      quality: 'legendary',
      isSculpture: true,
      timeSec: 3.4,
    });
    check(
      legSculp.ops.length > mwA.ops.length &&
        legSculp.fillStyles.has('#f59e0b') &&
        legSculp.strokeStyles.has('#fcd34d') &&
        legSculp.ellipseCount >= 1 &&
        legSculp.nanCount === 0 &&
        hasNoSuite203Hex(legSculp),
      'Legendary sculpture glint renders enhanced double starburst, champagne ring & gilded pedestal shimmer'
    );

    // Inspiration laurel halo across 3 distinct inspiration kinds
    const inspCreate = createRecordingCanvas(320, 240);
    const inspSurg = createRecordingCanvas(320, 240);
    const inspFrenzy = createRecordingCanvas(320, 240);
    drawQualityInspirationAura25d(inspCreate.ctx, 160, 120, {
      mode: 'inspiration_halo',
      inspirationKind: 'inspired_creativity',
      timeSec: 5.0,
    });
    drawQualityInspirationAura25d(inspSurg.ctx, 160, 120, {
      inspirationKind: 'inspired_surgery', // tests mode inference!
      timeSec: 5.0,
    });
    drawQualityInspirationAura25d(inspFrenzy.ctx, 160, 120, {
      mode: 'inspiration_halo',
      inspirationKind: 'go_frenzy',
      timeSec: 5.0,
    });

    check(
      inspCreate.ellipseCount >= 8 &&
        inspCreate.strokeStyles.has('#f59e0b') &&
        inspCreate.strokeStyles.has('#fde047') &&
        inspCreate.fillStyles.has('#fef9c3') &&
        inspCreate.nanCount === 0 &&
        inspCreate.saveCount === inspCreate.restoreCount &&
        hasNoSuite203Hex(inspCreate),
      'Inspiration laurel halo draws tilted golden halo, 6 sculpted laurel leaves & orbiting starlight beads'
    );
    check(
      inspSurg.fillStyles.has('#34d399') &&
        inspFrenzy.fillStyles.has('#38bdf8') &&
        inspCreate.fillStyles.has('#fde047') &&
        hasNoSuite203Hex(inspSurg) &&
        hasNoSuite203Hex(inspFrenzy),
      'Inspiration laurel halo infers mode & tints apex diamond gem by inspiration kind (gold/emerald/sky)'
    );

    // Motion & reducedMotion & lowPerf & NaN guards
    const inspT1 = createRecordingCanvas(320, 240);
    const inspT2 = createRecordingCanvas(320, 240);
    drawQualityInspirationAura25d(inspT1.ctx, 160, 120, { mode: 'inspiration_halo', timeSec: 1.0 });
    drawQualityInspirationAura25d(inspT2.ctx, 160, 120, { mode: 'inspiration_halo', timeSec: 2.3 });
    check(
      inspT1.ops.join('|') !== inspT2.ops.join('|'),
      'Inspiration laurel halo smoothly orbits golden starlight beads across time'
    );

    const inspRm1 = createRecordingCanvas(320, 240);
    const inspRm2 = createRecordingCanvas(320, 240);
    drawQualityInspirationAura25d(inspRm1.ctx, 160, 120, {
      mode: 'inspiration_halo',
      reducedMotion: true,
      timeSec: 0,
    });
    drawQualityInspirationAura25d(inspRm2.ctx, 160, 120, {
      mode: 'inspiration_halo',
      reducedMotion: true,
      timeSec: 42,
    });
    check(
      inspRm1.ops.join('|') === inspRm2.ops.join('|'),
      'drawQualityInspirationAura25d reducedMotion freezes halo orbit deterministically'
    );

    const inspLp = createRecordingCanvas(320, 240);
    drawQualityInspirationAura25d(inspLp.ctx, 160, 120, {
      mode: 'inspiration_halo',
      lowPerf: true,
      timeSec: 2.0,
    });
    check(
      inspLp.gradientCount === 0 && inspLp.ops.length > 10 && inspLp.nanCount === 0,
      'drawQualityInspirationAura25d lowPerf emits 0 gradients while preserving laurel geometry'
    );

    const auraNan = createRecordingCanvas(320, 240);
    drawQualityInspirationAura25d(auraNan.ctx, 100, Number.NaN, { mode: 'quality_glint' });
    check(auraNan.ops.length === 0 && auraNan.nanCount === 0, 'drawQualityInspirationAura25d safely skips NaN coords');
  }

  // =========================================================================
  // 4. drawMultiverseRiftBeacon25d & drawMultiverseConstellationCrest25d Direct Tests
  // =========================================================================
  {
    const gateU1A = createRecordingCanvas(400, 320);
    const gateU1B = createRecordingCanvas(400, 320);
    drawMultiverseRiftBeacon25d(gateU1A.ctx, 200, 200, {
      universeNumber: 1,
      hasPhaseGate: true,
      quantumAnchors: 1,
      timeSec: 6.5,
    });
    drawMultiverseRiftBeacon25d(gateU1B.ctx, 200, 200, {
      universeNumber: 1,
      hasPhaseGate: true,
      quantumAnchors: 1,
      timeSec: 6.5,
    });
    check(
      gateU1A.ops.length > 40 &&
        gateU1A.ops.join('|') === gateU1B.ops.join('|') &&
        gateU1A.nanCount === 0 &&
        gateU1A.saveCount === gateU1A.restoreCount &&
        hasNoSuite203Hex(gateU1A),
      `drawMultiverseRiftBeacon25d emits rich deterministic ops (${gateU1A.ops.length}), 0 NaN, balanced save/restore, Suite 203 clean`
    );
    check(
      gateU1A.strokeStyles.has('#22d3ee') &&
        gateU1A.strokeStyles.has('#7c3aed') &&
        gateU1A.strokeStyles.has('#38bdf8') &&
        gateU1A.strokeStyles.has('#c084fc') &&
        gateU1A.fillStyles.has('#fde047') &&
        gateU1A.ellipseCount >= 5,
      'drawMultiverseRiftBeacon25d renders dimensional rift halo & counter-tilted orbiting quantum anchor rings'
    );
    check(
      gateU1A.texts.some((t) => t.text === 'Phase Gate · Dimensional Rift') &&
        gateU1A.texts.every((t) => !t.text.includes('_')),
      'Universe #1 phase_gate beacon displays plain-English sky constellation crest with 0 raw snake_case'
    );

    // Universe #2, #3, #4 parallel universes
    const u2 = createRecordingCanvas(400, 320);
    const u3 = createRecordingCanvas(400, 320);
    const u4 = createRecordingCanvas(400, 320);
    drawMultiverseRiftBeacon25d(u2.ctx, 200, 200, {
      universeNumber: 2,
      universeId: 'aetherium_realm',
      quantumAnchors: 2,
      timeSec: 6.5,
    });
    drawMultiverseRiftBeacon25d(u3.ctx, 200, 200, {
      universeNumber: 3,
      universeId: 'chronos_echo',
      quantumAnchors: 3,
      timeSec: 6.5,
    });
    drawMultiverseRiftBeacon25d(u4.ctx, 200, 200, {
      universeNumber: 4,
      universeId: 'void_singularity',
      quantumAnchors: 4,
      timeSec: 6.5,
    });
    check(
      u2.strokeStyles.has('#fbbf24') &&
        u2.ops.length > gateU1A.ops.length &&
        u2.texts.some((t) => t.text === 'Universe #2 · Aetherium Realm') &&
        u3.texts.some((t) => t.text === 'Universe #3 · Chronos-Echo') &&
        u4.texts.some((t) => t.text === 'Universe #4 · Void-Singularity') &&
        [u2, u3, u4].every(
          (r) =>
            r.nanCount === 0 &&
            r.saveCount === r.restoreCount &&
            hasNoSuite203Hex(r) &&
            r.texts.every((t) => !t.text.includes('_'))
        ),
      'Universes #2..#4 add outer golden quantum anchor ring & crisp plain-English constellation crests (0 snake_case, Suite 203 clean)'
    );

    // showSkyCrest: false omits inline crest label
    const noCrest = createRecordingCanvas(400, 320);
    drawMultiverseRiftBeacon25d(noCrest.ctx, 200, 200, {
      universeNumber: 2,
      showSkyCrest: false,
      timeSec: 3.0,
    });
    check(
      noCrest.texts.length === 0 && noCrest.ops.length > 25 && noCrest.nanCount === 0,
      'drawMultiverseRiftBeacon25d(showSkyCrest: false) draws rift + quantum rings without duplicating upper-sky crest'
    );

    // Standalone constellation crest helper + lowPerf + reducedMotion + NaN guard
    const crestOnly = createRecordingCanvas(400, 120);
    drawMultiverseConstellationCrest25d(crestOnly.ctx, 200, 48, {
      universeNumber: 2,
      universeId: 'aetherium_realm',
      hasPhaseGate: true,
      timeSec: 4.0,
    });
    check(
      crestOnly.texts.some((t) => t.text === 'Universe #2 · Aetherium Realm') &&
        crestOnly.gradientCount >= 1 &&
        crestOnly.nanCount === 0 &&
        crestOnly.saveCount === crestOnly.restoreCount &&
        hasNoSuite203Hex(crestOnly),
      'drawMultiverseConstellationCrest25d draws upper-sky star crown & Universe #2 crest cleanly'
    );

    const riftLp = createRecordingCanvas(400, 320);
    drawMultiverseRiftBeacon25d(riftLp.ctx, 200, 200, {
      universeNumber: 2,
      lowPerf: true,
      timeSec: 5.0,
    });
    check(
      riftLp.gradientCount === 0 && riftLp.ops.length > 20 && riftLp.nanCount === 0,
      'drawMultiverseRiftBeacon25d lowPerf emits 0 gradients while preserving rift tear & quantum anchor rings'
    );

    const riftRm1 = createRecordingCanvas(400, 320);
    const riftRm2 = createRecordingCanvas(400, 320);
    drawMultiverseRiftBeacon25d(riftRm1.ctx, 200, 200, { universeNumber: 2, reducedMotion: true, timeSec: 1 });
    drawMultiverseRiftBeacon25d(riftRm2.ctx, 200, 200, { universeNumber: 2, reducedMotion: true, timeSec: 29 });
    check(
      riftRm1.ops.join('|') === riftRm2.ops.join('|'),
      'drawMultiverseRiftBeacon25d reducedMotion freezes quantum ring orbits deterministically'
    );

    const riftNan = createRecordingCanvas(400, 320);
    drawMultiverseRiftBeacon25d(riftNan.ctx, Number.NaN, 200, { universeNumber: 2 });
    drawMultiverseConstellationCrest25d(riftNan.ctx, 200, Number.NaN, { universeNumber: 2 });
    check(
      riftNan.ops.length === 0 && riftNan.nanCount === 0,
      'Multiverse rift & constellation helpers safely emit 0 ops on NaN coordinates'
    );
  }

  // =========================================================================
  // 5. Day-1 Empty World Zero-Op + Full renderGame Integration Proof
  // =========================================================================
  {
    const cam = { x: 20 * TILE_SIZE, y: 20 * TILE_SIZE, zoom: 1.0 };

    // Build all test states BEFORE installing the Math.random guard (mapGen uses simulationRandom)
    const day1 = makeCleanDay1World(610403);
    const day1Before = JSON.stringify(day1);

    // Rich Frontier Life Colony: ALL 3 Wave 61 FX active together inside renderGame!
    const activeState = makeCleanDay1World(610404);
    activeState.day = 28;
    activeState.gameTime = 2400.0;

    // (A1) Sick colonist resting in native med_bed
    activeState.tiles[19][18].structure = {
      type: 'med_bed',
      hp: 100,
      maxHp: 100,
    };
    activeState.pawns[0].x = 18.5;
    activeState.pawns[0].y = 19.5;
    activeState.pawns[0].illness = { name: 'Plague', severity: 0.54, immunity: 0.72 };
    activeState.pawns[0].job = { type: 'sleep', label: 'Resting in Med Bed', targetX: 18, targetY: 19 };

    // (A2) Sick colonist resting on Wave 36 hospital_bed with duck-typed medicalQuality record
    activeState.pawns[1].x = 20.5;
    activeState.pawns[1].y = 19.5;
    activeState.pawns[1].job = { type: 'sleep', label: 'Hospital Bed Rest', targetX: 20, targetY: 19 };

    // (B1) Masterwork structure, Legendary structure & Masterwork sculpture
    activeState.tiles[18][21].structure = {
      type: 'art_bench',
      hp: 120,
      maxHp: 120,
      quality: 'masterwork',
    };
    (activeState.tiles[18][22] as unknown as { structure: Record<string, unknown> }).structure = {
      type: 'table',
      hp: 250,
      maxHp: 250,
      quality: 'legendary',
    };
    activeState.sculptures = [
      {
        id: 'sc_w61_1',
        title: 'Starborn Dawn',
        artist: 'Dax',
        quality: 'masterwork',
        beauty: 85,
        silverValue: 420,
        createdDay: 24,
      },
    ];

    // (B2) Inspired colonists (via pawn property + thought + duck-typed moodMental map)
    activeState.pawns[2].x = 22.4;
    activeState.pawns[2].y = 20.4;
    (activeState.pawns[2] as unknown as Record<string, unknown>).inspiration = {
      kind: 'inspired_creativity',
      remainingDays: 3,
    };
    activeState.pawns[3].x = 17.4;
    activeState.pawns[3].y = 21.4;
    activeState.pawns[3].thoughts = [
      {
        id: 'inspired_surgery',
        label: 'Inspired Surgery',
        delta: 8,
        expiresAt: activeState.gameTime + 600,
      },
    ];

    // (C) Built `phase_gate` + Universe #2 (Aetherium Realm) with 3 Quantum Anchors
    activeState.tiles[21][21].structure = {
      type: 'phase_gate',
      hp: 400,
      maxHp: 400,
    };
    (activeState as unknown as Record<string, unknown>).livingExpansion = {
      structuresTemp: {
        placements: [{ id: 'hospital_bed', x: 20, y: 19, quality: 'masterwork' }],
      },
      medicalQuality: {
        patients: {
          [activeState.pawns[1].id]: {
            diseaseId: 'malaria',
            severity: 0.78,
            immunity: 0.44,
            tended: true,
            inBed: true,
          },
        },
      },
      moodMental: {
        inspirations: {
          [activeState.pawns[4].id]: { kind: 'go_frenzy', remainingDays: 2.5 },
        },
      },
      multiUniverse: {
        currentUniverseNumber: 2,
        currentUniverseId: 'aetherium_realm',
        quantumAnchors: 3,
      },
    };
    markGridDirty(activeState);
    const activeBefore = JSON.stringify(activeState);

    // Universe #1 with built phase_gate only
    const u1Gate = makeCleanDay1World(610407);
    u1Gate.tiles[20][20].structure = { type: 'phase_gate', hp: 400, maxHp: 400 };
    markGridDirty(u1Gate);
    const u1GateBefore = JSON.stringify(u1Gate);

    // Universe #3 without a built phase_gate yet
    const u3NoGate = makeCleanDay1World(610405);
    (u3NoGate as unknown as Record<string, unknown>).livingExpansion = {
      multiUniverse: { currentUniverseNumber: 3, currentUniverseId: 'chronos_echo' },
    };

    // Sick colonist NOT resting in a hospital/med bed
    const walkingSick = makeCleanDay1World(610406);
    walkingSick.pawns[0].illness = { name: 'Flu', severity: 0.4, immunity: 0.5 };
    walkingSick.pawns[0].job = { type: 'idle', label: 'Wandering' };

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in Wave 61 renderer FX');
    };

    try {
      const day1Visual = resolveLiveWave61MedQualMultiverseVisualState(day1);
      check(
        day1Visual === null,
        'resolveLiveWave61MedQualMultiverseVisualState returns null on Day-1 empty world'
      );

      const noopRec = createRecordingCanvas(840, 560);
      drawLiveWave61MedQualMultiverseFx(noopRec.ctx, day1, cam, 5.0, false, false);
      check(
        noopRec.ops.length === 0 && noopRec.saveCount === 0 && noopRec.restoreCount === 0,
        'drawLiveWave61MedQualMultiverseFx emits strictly 0 canvas ops & 0 save/restore on Day-1 empty world'
      );

      // Day-1 full renderGame check (Suite 203 guarded-hex clean, deterministic, 0 mutation)
      const day1RecA = createRecordingCanvas(840, 560);
      const day1RecB = createRecordingCanvas(840, 560);
      renderGame(day1RecA.ctx, 840, 560, day1, cam, [], { category: 'select' }, null, false, false, false);
      renderGame(day1RecB.ctx, 840, 560, day1, cam, [], { category: 'select' }, null, false, false, false);

      check(
        day1RecA.nanCount === 0 &&
          day1RecA.saveCount === day1RecA.restoreCount &&
          day1RecA.ops.join('|') === day1RecB.ops.join('|'),
        'Day-1 full renderGame achieves byte-for-byte deterministic parity with 0 NaN & balanced save/restore'
      );
      check(
        hasNoSuite203Hex(day1RecA),
        'Day-1 full renderGame remains 100% Suite 203 guarded-hex clean (#e11d48/#dc2626/#4338ca absent)'
      );
      check(
        JSON.stringify(day1) === day1Before,
        'Day-1 full renderGame performs 0 state mutation'
      );

      const resolved = resolveLiveWave61MedQualMultiverseVisualState(activeState);
      check(
        resolved !== null && resolved.medicalPatients.length === 2,
        'Active frontier visual resolver detects both native med_bed & Wave 36 hospital_bed sick patients'
      );
      check(
        resolved !== null &&
          resolved.medicalPatients.some((p) => !p.hospitalBed) &&
          resolved.medicalPatients.some((p) => p.hospitalBed),
        'Medical visual resolver distinguishes standard Med Bed vs clinical Hospital Bed patients'
      );
      check(
        resolved !== null &&
          resolved.qualityStructures.length >= 3 &&
          resolved.qualityStructures.some((q) => q.quality === 'masterwork') &&
          resolved.qualityStructures.some((q) => q.quality === 'legendary') &&
          resolved.qualityStructures.some((q) => q.isSculpture),
        'Quality visual resolver extracts masterwork, legendary & sculpture golden glint targets'
      );
      check(
        resolved !== null && resolved.inspiredPawns.length === 3,
        'Inspiration visual resolver extracts all 3 inspired colonists (pawn prop, thought & moodMental map)'
      );
      check(
        resolved !== null &&
          resolved.multiverse !== null &&
          resolved.multiverse.universeNumber === 2 &&
          resolved.multiverse.universeName === 'Aetherium Realm' &&
          resolved.multiverse.hasPhaseGate &&
          resolved.multiverse.phaseGateTiles.length === 1,
        'Multiverse visual resolver extracts Universe #2 Aetherium Realm & built phase_gate anchor'
      );

      // Direct passive pass check
      const liveFxA = createRecordingCanvas(840, 560);
      const liveFxB = createRecordingCanvas(840, 560);
      drawLiveWave61MedQualMultiverseFx(liveFxA.ctx, activeState, cam, 12.5, false, false);
      drawLiveWave61MedQualMultiverseFx(liveFxB.ctx, activeState, cam, 12.5, false, false);
      check(
        liveFxA.ops.length > 150 &&
          liveFxA.ops.join('|') === liveFxB.ops.join('|') &&
          liveFxA.nanCount === 0 &&
          liveFxA.saveCount === liveFxA.restoreCount &&
          hasNoSuite203Hex(liveFxA),
        `drawLiveWave61MedQualMultiverseFx renders full combo deterministically (${liveFxA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203 clean)`
      );
      check(
        liveFxA.strokeStyles.has('#10b981') &&
          liveFxA.strokeStyles.has('#fbbf24') &&
          liveFxA.fillStyles.has('#fde047') &&
          liveFxA.strokeStyles.has('#7c3aed') &&
          liveFxA.strokeStyles.has('#22d3ee') &&
          liveFxA.texts.some((t) => t.text === 'Universe #2 · Aetherium Realm'),
        'Live Wave 61 FX paints emerald/amber immunity arcs, golden quality/inspiration auras, dimensional rift rings & Universe #2 sky crest'
      );

      // Full renderGame integration test (including native med_bed + Wave 36 hospital_bed + all 3 Wave 61 FX)
      const fullA = createRecordingCanvas(840, 560);
      const fullB = createRecordingCanvas(840, 560);
      renderGame(fullA.ctx, 840, 560, activeState, cam, [], { category: 'select' }, null, false, false, false);
      renderGame(fullB.ctx, 840, 560, activeState, cam, [], { category: 'select' }, null, false, false, false);

      check(
        fullA.nanCount === 0 &&
          fullB.nanCount === 0 &&
          fullA.saveCount === fullA.restoreCount &&
          fullA.ops.join('|') === fullB.ops.join('|'),
        `Full active renderGame achieves byte-for-byte deterministic parity (${fullA.ops.length} ops, 0 NaN, balanced save/restore)`
      );
      check(
        fullA.texts.some((t) => t.text === 'Universe #2 · Aetherium Realm') &&
          fullA.strokeStyles.has('#10b981') &&
          fullA.strokeStyles.has('#c084fc'),
        'Full renderGame invokes Wave 61 medical, quality/inspiration & multiverse sky crest overlays live'
      );

      // Suite-203-clean full renderGame with ALL 3 Wave 61 FX active (Wave 36 hospital_bed + Masterwork/Legendary + Inspired + Phase Gate + Universe #2)
      const activeSafe = structuredClone(activeState);
      activeSafe.tiles[19][18].structure = null; // isolate Wave 61 FX & Wave 36 hospital_bed from legacy med_bed's pre-existing #dc2626 cross
      markGridDirty(activeSafe);
      const fullSafe = createRecordingCanvas(840, 560);
      renderGame(fullSafe.ctx, 840, 560, activeSafe, cam, [], { category: 'select' }, null, false, false, false);
      check(
        fullSafe.nanCount === 0 &&
          fullSafe.saveCount === fullSafe.restoreCount &&
          hasNoSuite203Hex(fullSafe) &&
          fullSafe.strokeStyles.has('#10b981') &&
          fullSafe.strokeStyles.has('#c084fc') &&
          fullSafe.texts.some((t) => t.text === 'Universe #2 · Aetherium Realm'),
        'Full active renderGame with all 3 Wave 61 FX (hospital_bed + quality/inspiration + multiverse rift) stays 100% Suite 203 guarded-hex clean'
      );
      check(
        JSON.stringify(activeState) === activeBefore,
        'Full active renderGame performs strictly 0 state mutation'
      );

      // lowPerf & reducedMotion pass of drawLiveWave61MedQualMultiverseFx
      const liveLowPerf = createRecordingCanvas(840, 560);
      drawLiveWave61MedQualMultiverseFx(liveLowPerf.ctx, activeState, cam, 12.5, true, false);
      check(
        liveLowPerf.gradientCount === 0 &&
          liveLowPerf.ops.length > 80 &&
          liveLowPerf.nanCount === 0 &&
          liveLowPerf.saveCount === liveLowPerf.restoreCount &&
          hasNoSuite203Hex(liveLowPerf),
        'drawLiveWave61MedQualMultiverseFx lowPerf emits 0 gradients while preserving all core FX geometry'
      );

      const liveRm1 = createRecordingCanvas(840, 560);
      const liveRm2 = createRecordingCanvas(840, 560);
      drawLiveWave61MedQualMultiverseFx(liveRm1.ctx, activeState, cam, 1.0, false, true);
      drawLiveWave61MedQualMultiverseFx(liveRm2.ctx, activeState, cam, 29.0, false, true);
      check(
        liveRm1.ops.join('|') === liveRm2.ops.join('|') && liveRm1.nanCount === 0,
        'drawLiveWave61MedQualMultiverseFx reducedMotion freezes all animated FX cleanly across time'
      );

      // Universe #1 built phase_gate inside full renderGame
      const u1GateRec = createRecordingCanvas(840, 560);
      renderGame(u1GateRec.ctx, 840, 560, u1Gate, cam, [], { category: 'select' }, null, false, false, false);
      check(
        u1GateRec.texts.some((t) => t.text === 'Phase Gate · Dimensional Rift') &&
          u1GateRec.nanCount === 0 &&
          u1GateRec.saveCount === u1GateRec.restoreCount &&
          hasNoSuite203Hex(u1GateRec) &&
          JSON.stringify(u1Gate) === u1GateBefore,
        'Universe #1 colony with built phase_gate activates dimensional rift beacon & Phase Gate sky crest in renderGame'
      );

      // Universe #3 without a built phase_gate still paints upper-sky multiverse constellation crest
      const u3Rec = createRecordingCanvas(840, 560);
      drawLiveWave61MedQualMultiverseFx(u3Rec.ctx, u3NoGate, cam, 3.0, false, false);
      check(
        u3Rec.texts.some((t) => t.text === 'Universe #3 · Chronos-Echo') &&
          u3Rec.nanCount === 0 &&
          u3Rec.saveCount === u3Rec.restoreCount &&
          hasNoSuite203Hex(u3Rec),
        'Universe #3+ colony without phase_gate still displays subtle upper-sky Chronos-Echo constellation crest'
      );

      // Camera culling: far-away viewport culls world tiles cleanly (0 NaN, balanced save/restore)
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
      const culledRec = createRecordingCanvas(320, 240);
      drawLiveWave61MedQualMultiverseFx(culledRec.ctx, activeState, farCam, 4.0, false, false);
      check(
        culledRec.ops.length < liveFxA.ops.length &&
          culledRec.nanCount === 0 &&
          culledRec.saveCount === culledRec.restoreCount,
        'Camera culling cleanly skips off-screen Wave 61 FX tiles while preserving sky crest'
      );

      // Sick colonist NOT resting in a hospital/med bed must NOT trigger the bed-resting immunity arc
      check(
        resolveLiveWave61MedQualMultiverseVisualState(walkingSick) === null,
        'Sick colonist walking outside a Hospital/Med bed does not trigger bed-resting immunity arc'
      );
    } finally {
      Math.random = origRandom;
    }

    check(randomCalls === 0, `0 Math.random() calls across all Wave 61 renderGame passes (got ${randomCalls})`);
  }

  // =========================================================================
  // 6. Static Renderer Audit (0 Math.random, 0 Bridge, 0 Suite 203 Hexes)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w61Idx = src.indexOf('Wave 61 Track 4: 2.5D Volumetric Frontier Life FX Pack');
    const w61Slice = w61Idx >= 0 ? src.slice(w61Idx).toLowerCase() : '';

    check(!src.includes(forbiddenRng), 'src/game/renderer.ts contains 0 occurrences of forbidden Math.random()');
    check(!src.includes(forbiddenBridge), 'src/game/renderer.ts contains 0 occurrences of forbidden liveRuntimeBridge');
    check(
      w61Idx >= 0 &&
        src.includes('export function drawMedicalImmunityArc25d') &&
        src.includes('export function drawQualityInspirationAura25d') &&
        src.includes('export function drawMultiverseRiftBeacon25d') &&
        src.includes('export function drawLiveWave61MedQualMultiverseFx'),
      'All Wave 61 Track 4 pure deterministic 2.5D render helpers are exported from src/game/renderer.ts'
    );
    check(
      w61Slice.length > 0 &&
        !w61Slice.includes(SUITE_203_GUARDED_HEXES[0]) &&
        !w61Slice.includes(SUITE_203_GUARDED_HEXES[1]) &&
        !w61Slice.includes(SUITE_203_GUARDED_HEXES[2]) &&
        !w61Slice.includes(WAVE_21_FROST_HEX),
      'Wave 61 Track 4 renderer section contains 0 Suite 203 guarded hexes and 0 Wave 21 frost sentinel hexes'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 61 Track 4 2.5D Volumetric Med/Quality/Inspiration/Multiverse FX & 390x844 Plans/Watch Speech Clearance: ${assertions}/${assertions} assertions passed (Plans/Watch x>=68 y=344..456 zero-overlap + below-456 [12,332] wide lane, medical immunity dual-arc, masterwork/legendary & inspiration laurel aura, multiverse rift beacon + sky constellation crest, Day-1 zero-op, 0 Math.random, 0 NaN, deterministic parity, 0 state mutation, Suite 203 clean).`
    : `Wave 61 Track 4 2.5D Volumetric FX & Speech Clearance: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 5).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave61RendererMedQualFx') ||
    process.argv[1].includes('w61_renderer_med_qual_fx'));

if (isDirectRun) {
  const res = runWave61RendererMedQualFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
