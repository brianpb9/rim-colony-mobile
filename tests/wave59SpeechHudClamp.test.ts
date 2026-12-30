import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  classifySemanticSpeechBubble,
  computeSpeechBubbleHudSafeRect,
  getMinimapRect,
  placeSpeechBubbleInHudSafeZone,
  renderGame,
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
  font: string;
}

interface RecordedCanvas {
  ctx: CanvasRenderingContext2D;
  ops: string[];
  roundRects: DrawnRoundRect[];
  texts: DrawnText[];
  fillStyles: Set<string>;
  strokeStyles: Set<string>;
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

function createRecordingCanvas(width = 390, height = 844): RecordedCanvas {
  const ops: string[] = [];
  const roundRects: DrawnRoundRect[] = [];
  const texts: DrawnText[] = [];
  const fillStyles = new Set<string>();
  const strokeStyles = new Set<string>();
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
    arc: (x: number, y: number, r: number, s: number, e: number, ccw?: boolean) =>
      record('arc', [x, y, r, s, e, ccw ?? false]),
    ellipse: (
      x: number,
      y: number,
      rx: number,
      ry: number,
      rot: number,
      s: number,
      e: number,
      ccw?: boolean
    ) => record('ellipse', [x, y, rx, ry, rot, s, e, ccw ?? false]),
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
      texts.push({ text: String(txt), x, y, font: currentFont });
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

function makeCleanSpeechHudState(seed = 590301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Safe Clamp Outpost',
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
  state.screenShake = 0;
  state.gameTime = 240.0;
  state.day = 4;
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
      id: `w59_col_${idx + 1}`,
      name,
      faction: 'colony',
      look: { ...(cloned.look ?? {}), top: 'scout_tunic', accessory: 'none' },
      x: 20,
      y: 20,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      joy: 82,
      mood: 84,
      targetMood: 84,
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

/** Convert desired canvas screen pixel `(sx, sy)` into world tile `(tx, ty)`. */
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

const SUITE_203_GUARDED_HEXES = ['#e11d48', '#dc2626', '#4338ca'];

function hasNoSuite203Hex(rec: RecordedCanvas): boolean {
  for (const hex of SUITE_203_GUARDED_HEXES) {
    if (rec.fillStyles.has(hex) || rec.strokeStyles.has(hex)) return false;
  }
  return true;
}

export function runWave59SpeechHudClampTests(): {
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
  // 1. computeSpeechBubbleHudSafeRect Geometry Across Portrait, Landscape & Desktop
  // =========================================================================
  {
    const portraitCalm = computeSpeechBubbleHudSafeRect(390, 844, false);
    const portraitHostiles = computeSpeechBubbleHudSafeRect(390, 844, true);
    const landscapeCalm = computeSpeechBubbleHudSafeRect(844, 390, false);
    const landscapeHostiles = computeSpeechBubbleHudSafeRect(844, 390, true);
    const desktopCalm = computeSpeechBubbleHudSafeRect(840, 560, false);
    const desktopHostiles = computeSpeechBubbleHudSafeRect(840, 560, true);
    const fallbackNan = computeSpeechBubbleHudSafeRect(Number.NaN, -120, false);

    check(
      portraitCalm.isNarrowPortrait &&
        !portraitCalm.isCompactLandscape &&
        portraitCalm.safeTop === 326 &&
        portraitCalm.safeBottom === 726 &&
        portraitCalm.safeRight === 332 &&
        portraitCalm.leftRailClearX === 68 &&
        portraitCalm.leftRailTop === 344 &&
        portraitCalm.leftRailBottom === 456 &&
        portraitCalm.safeLeft === 12 &&
        portraitCalm.safeRight - portraitCalm.safeLeft >= 300,
      `390x844 calm portrait safe rect clears top HUD + Lina/Bram/Dax row (326), bottom dock (726), Plans/Watch left-rail band (x>=68 for y=344..456), wide left margin (12 below 456) & right Zoom rail (332)`
    );

    check(
      portraitHostiles.safeTop === 380 &&
        portraitHostiles.safeTop > portraitCalm.safeTop &&
        portraitHostiles.safeBottom === 726 &&
        portraitHostiles.safeRight === 332 &&
        portraitHostiles.leftRailClearX === 68 &&
        portraitHostiles.leftRailTop === 344 &&
        portraitHostiles.leftRailBottom === 456 &&
        portraitHostiles.safeLeft === 12,
      `390x844 hostiles portrait raises safeTop to ${portraitHostiles.safeTop} while preserving Plans/Watch left-rail clearance (x>=68, y=344..456)`
    );

    check(
      landscapeCalm.isCompactLandscape &&
        !landscapeCalm.isNarrowPortrait &&
        landscapeCalm.safeTop === 104 &&
        landscapeCalm.safeBottom === 306 &&
        landscapeCalm.safeRight === 786 &&
        landscapeCalm.leftRailClearX >= 206 &&
        landscapeCalm.safeLeft >= 206 &&
        landscapeHostiles.safeTop === 104 &&
        landscapeHostiles.safeBottom === 306,
      `844x390 compact landscape safe rect clears top resource bar (+0W/+All, top=${landscapeCalm.safeTop}), bottom dock (${landscapeCalm.safeBottom}), left portrait rail (>=206, got ${landscapeCalm.leftRailClearX}) & right Zoom rail (786)`
    );

    check(
      !desktopCalm.isNarrowPortrait &&
        !desktopCalm.isCompactLandscape &&
        desktopCalm.safeLeft === 12 &&
        desktopCalm.safeRight === 828 &&
        desktopCalm.safeTop === 124 &&
        desktopCalm.safeBottom === 442 &&
        desktopHostiles.safeTop === 156,
      'Desktop 840x560 safe rect keeps wide horizontal span [12, 828] without mobile left-rail offset'
    );

    check(
      Number.isFinite(fallbackNan.safeLeft) &&
        Number.isFinite(fallbackNan.safeRight) &&
        Number.isFinite(fallbackNan.safeTop) &&
        Number.isFinite(fallbackNan.safeBottom) &&
        fallbackNan.safeRight > fallbackNan.safeLeft &&
        fallbackNan.safeBottom > fallbackNan.safeTop,
      'computeSpeechBubbleHudSafeRect guards NaN/negative inputs cleanly with finite bounds'
    );
  }

  // =========================================================================
  // 2. placeSpeechBubbleInHudSafeZone: Portrait Row / Plans & Watch Rail /
  //    Below-456 Wide Lane / Hostiles / Zoom Rail, Landscape Shift & Purity
  // =========================================================================
  {
    const portraitRect = computeSpeechBubbleHudSafeRect(390, 844, false);
    const portraitHostileRect = computeSpeechBubbleHudSafeRect(390, 844, true);
    const landscapeRect = computeSpeechBubbleHudSafeRect(844, 390, false);

    // 2a. 390x844 Plans/Watch band (y=344..456 -> pillLeft >= 68) AND below-456 wide band ([12, 332])
    const plansWatchBandShifted = placeSpeechBubbleInHudSafeZone({
      pawnX: 42,
      pawnY: 420,
      preferredY: 377,
      text: 'Hauling warm coats south!',
      hasGlyph: true,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
    });
    const below456WideLeft = placeSpeechBubbleInHudSafeZone({
      pawnX: 42,
      pawnY: 540,
      preferredY: 497,
      text: 'Hauling warm coats south!',
      hasGlyph: true,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
    });
    const offEdgeShifted = placeSpeechBubbleInHudSafeZone({
      pawnX: 4,
      pawnY: 540,
      preferredY: 497,
      text: 'Hauling warm coats south!',
      hasGlyph: true,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
    });
    check(
      plansWatchBandShifted !== null &&
        plansWatchBandShifted.pillLeft >= 68 &&
        plansWatchBandShifted.pillRight <= 332 &&
        plansWatchBandShifted.y >= portraitRect.safeTop &&
        plansWatchBandShifted.y + plansWatchBandShifted.h <= portraitRect.safeBottom &&
        !plansWatchBandShifted.showTail,
      '390x844 bubble inside Plans/Watch vertical band (y=344..456) strictly clears x >= 68 and suppresses detached tail over buttons'
    );
    check(
      below456WideLeft !== null &&
        below456WideLeft.pillLeft >= 12 &&
        below456WideLeft.pillLeft < 68 &&
        below456WideLeft.pillRight <= 332 &&
        below456WideLeft.y >= 456 &&
        below456WideLeft.showTail &&
        below456WideLeft.tailX === 42 &&
        offEdgeShifted !== null &&
        offEdgeShifted.pillLeft >= 12 &&
        !offEdgeShifted.showTail,
      '390x844 bubble below y >= 456 enjoys full [12, 332] wide lane with aligned tail and suppresses detached tail off-edge'
    );

    // 2b. 390x844 right Zoom-rail clamping & long text clean ellipsis re-truncation (both bands)
    const longMsg =
      'Lina · Building the fortified granite perimeter wall before the winter raid arrives!';
    const rightClampedInRail = placeSpeechBubbleInHudSafeZone({
      pawnX: 376,
      pawnY: 460,
      preferredY: 417,
      text: longMsg,
      hasGlyph: true,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
    });
    const rightClampedWide = placeSpeechBubbleInHudSafeZone({
      pawnX: 376,
      pawnY: 560,
      preferredY: 517,
      text: longMsg,
      hasGlyph: true,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
    });
    check(
      rightClampedInRail !== null &&
        rightClampedInRail.pillLeft >= 68 &&
        rightClampedInRail.pillRight <= 332 &&
        rightClampedInRail.w <= 332 - 68 &&
        rightClampedInRail.truncated &&
        rightClampedInRail.text.endsWith('…') &&
        !rightClampedInRail.text.endsWith('……') &&
        monoMeasure(rightClampedInRail.text) + 12 + rightClampedInRail.glyphSlot <=
          rightClampedInRail.w + 0.01 &&
        rightClampedWide !== null &&
        rightClampedWide.pillLeft >= 12 &&
        rightClampedWide.pillRight <= 332 &&
        rightClampedWide.w > rightClampedInRail.w &&
        rightClampedWide.truncated &&
        rightClampedWide.text.endsWith('…'),
      `390x844 long right-edge bubble truncates cleanly with single ellipsis inside [68, 332] in Plans/Watch band and uses wider [12, 332] lane below y>=456`
    );

    // 2c. 844x390 landscape left-rail clear (>=206) & right Zoom-rail zero clipping (<=786)
    const landLeft = placeSpeechBubbleInHudSafeZone({
      pawnX: 64,
      pawnY: 220,
      preferredY: 177,
      text: 'Stoking the hearth fire!',
      hasGlyph: true,
      safeRect: landscapeRect,
      measureTextWidth: monoMeasure,
    });
    const landRight = placeSpeechBubbleInHudSafeZone({
      pawnX: 836,
      pawnY: 225,
      preferredY: 182,
      text: 'Checking the eastern perimeter watchtower!',
      hasGlyph: false,
      safeRect: landscapeRect,
      measureTextWidth: monoMeasure,
    });
    check(
      landLeft !== null &&
        landLeft.pillLeft >= 206 &&
        landLeft.pillRight <= 786 &&
        landLeft.y >= 104 &&
        landLeft.y + 18 <= 306,
      '844x390 landscape left pawn bubble clears Dax portrait rail (>=206) and top/bottom HUD'
    );
    check(
      landRight !== null &&
        landRight.pillLeft >= 206 &&
        landRight.pillRight <= 786 &&
        landRight.y >= 104 &&
        landRight.y + 18 <= 306,
      '844x390 landscape right-edge pawn bubble stays strictly <= 786 (clears right Zoom rail)'
    );

    // 2d. Automatic vertical suppression under top Resource Bar, Hostiles Active badge & bottom Dock
    const suppressedPortraitTop = placeSpeechBubbleInHudSafeZone({
      pawnX: 240,
      pawnY: 96,
      preferredY: 53,
      text: 'Hidden under top bar',
      hasGlyph: false,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
    });
    const suppressedPortraitPeekingTop = placeSpeechBubbleInHudSafeZone({
      pawnX: 240,
      pawnY: 145,
      preferredY: 102,
      text: 'Peeking into resource bar',
      hasGlyph: false,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
    });
    const suppressedPortraitHostilesBadge = placeSpeechBubbleInHudSafeZone({
      pawnX: 240,
      pawnY: 148,
      preferredY: 105,
      text: 'Behind Hostiles Active badge',
      hasGlyph: true,
      safeRect: portraitHostileRect,
      measureTextWidth: monoMeasure,
    });
    const suppressedPortraitBottom = placeSpeechBubbleInHudSafeZone({
      pawnX: 240,
      pawnY: 742,
      preferredY: 699,
      text: 'Parked under bottom dock',
      hasGlyph: false,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
    });
    const suppressedLandscapeTop = placeSpeechBubbleInHudSafeZone({
      pawnX: 280,
      pawnY: 88,
      preferredY: 45,
      text: 'Peeking under +0W/+All bar',
      hasGlyph: false,
      safeRect: landscapeRect,
      measureTextWidth: monoMeasure,
    });
    const suppressedLandscapeBottom = placeSpeechBubbleInHudSafeZone({
      pawnX: 420,
      pawnY: 320,
      preferredY: 277,
      text: 'Parked under landscape dock',
      hasGlyph: false,
      safeRect: landscapeRect,
      measureTextWidth: monoMeasure,
    });

    check(
      suppressedPortraitTop === null &&
        suppressedPortraitPeekingTop === null &&
        suppressedPortraitHostilesBadge === null &&
        suppressedPortraitBottom === null &&
        suppressedLandscapeTop === null &&
        suppressedLandscapeBottom === null,
      'Automatic suppression cleanly skips bubbles parked under Top Bar, Resource Bar, Hostiles Active badge, or Bottom Dock'
    );

    // 2e. Non-mutation of occupied[] + stacking upward stays inside [safeTop, safeBottom]
    const occupiedList: SpeechBubbleRect[] = [];
    const occupiedSnapshot = JSON.stringify(occupiedList);
    const first = placeSpeechBubbleInHudSafeZone({
      pawnX: 220,
      pawnY: 392,
      preferredY: 349,
      text: 'First speech',
      hasGlyph: false,
      safeRect: portraitRect,
      measureTextWidth: monoMeasure,
      occupied: occupiedList,
    });
    check(
      first !== null && JSON.stringify(occupiedList) === occupiedSnapshot,
      'placeSpeechBubbleInHudSafeZone performs 0 mutation on occupied array'
    );
    if (first) {
      occupiedList.push(first.reservedRect);
      // Second bubble stacks upward to y = 349 - 21 = 328 >= 326 (fits!)
      const second = placeSpeechBubbleInHudSafeZone({
        pawnX: 220,
        pawnY: 392,
        preferredY: 349,
        text: 'Second speech',
        hasGlyph: false,
        safeRect: portraitRect,
        measureTextWidth: monoMeasure,
        occupied: occupiedList,
      });
      check(
        second !== null &&
          second.y >= portraitRect.safeTop &&
          second.y + second.h <= first.y,
        'Second stacked bubble fits cleanly above first bubble inside safeTop'
      );
      if (second) {
        occupiedList.push(second.reservedRect);
        // Third bubble would stack to y = 349 - 42 = 307 < 326 -> must suppress!
        const third = placeSpeechBubbleInHudSafeZone({
          pawnX: 220,
          pawnY: 392,
          preferredY: 349,
          text: 'Third speech pushes past top HUD',
          hasGlyph: false,
          safeRect: portraitRect,
          measureTextWidth: monoMeasure,
          occupied: occupiedList,
        });
        check(
          third === null,
          'Stacked bubble pushed above safeTop (<326) is cleanly suppressed instead of entering portrait HUD'
        );
      }
    }

    // 2f. NaN guard on inputs
    const nanPlaced = placeSpeechBubbleInHudSafeZone({
      pawnX: Number.NaN,
      pawnY: 420,
      preferredY: 380,
      text: 'Bad coord',
      hasGlyph: false,
      safeRect: portraitRect,
      measureTextWidth: () => Number.NaN,
    });
    check(nanPlaced === null, 'Non-finite coordinates return null cleanly with 0 NaN');
  }

  // =========================================================================
  // 3. Full renderGame Canvas Smoke Test — 390x844 Portrait (Calm + Hostiles)
  // =========================================================================
  {
    const W = 390;
    const H = 844;
    const cam = { x: 20 * TILE_SIZE, y: 20 * TILE_SIZE, zoom: 1.0 };

    const state = makeCleanSpeechHudState(590302);
    // Lina: left side below portrait row (sx=44, sy=450) -> must stay in [12, 332]
    const posLina = screenToTile(44, 450, W, H, cam);
    state.pawns[0].x = posLina.x;
    state.pawns[0].y = posLina.y;
    state.pawns[0].speechBubble = {
      from: state.gameTime - 1,
      icon: '👑',
      text: 'Hauling warm coats across the entire south frontier!',
      until: state.gameTime + 10,
    };

    // Bram: near right Zoom-in button (sx=372, sy=480) -> must clamp <= 332 (0 Zoom rail overlap)
    const posBram = screenToTile(372, 480, W, H, cam);
    state.pawns[1].x = posBram.x;
    state.pawns[1].y = posBram.y;
    state.pawns[1].speechBubble = {
      from: state.gameTime - 1,
      icon: '💰',
      text: 'Checking the eastern caravan market supplies today!',
      until: state.gameTime + 10,
    };

    // Dax: parked behind Dax portrait card (sx=180, sy=266) -> MUST be suppressed
    const posDax = screenToTile(180, 266, W, H, cam);
    state.pawns[2].x = posDax.x;
    state.pawns[2].y = posDax.y;
    state.pawns[2].speechBubble = {
      from: state.gameTime - 1,
      icon: '💬',
      text: 'TOP_BAR_SUPPRESSED_BUBBLE',
      until: state.gameTime + 10,
    };

    // Sera: parked under bottom Dock (sx=220, sy=768) -> MUST be suppressed
    const posSera = screenToTile(220, 768, W, H, cam);
    state.pawns[3].x = posSera.x;
    state.pawns[3].y = posSera.y;
    state.pawns[3].speechBubble = {
      from: state.gameTime - 1,
      icon: '💬',
      text: 'BOTTOM_DOCK_SUPPRESSED_BUBBLE',
      until: state.gameTime + 10,
    };

    // Kael: open middle safe lane (sx=220, sy=560) -> MUST render cleanly
    const posKael = screenToTile(220, 560, W, H, cam);
    state.pawns[4].x = posKael.x;
    state.pawns[4].y = posKael.y;
    state.pawns[4].speechBubble = {
      from: state.gameTime - 1,
      icon: '🏠',
      text: 'Hearth fire feels warm!',
      until: state.gameTime + 10,
    };

    // FloatingTexts: one under top bar (suppressed), one under bottom dock (suppressed), one safe right-edge (clamped)
    const ftTop = screenToTile(200, 200, W, H, cam);
    const ftBot = screenToTile(200, 780, W, H, cam);
    const ftSafeRight = screenToTile(380, 580, W, H, cam);
    state.floatingTexts = [
      { id: 'ft_top', text: 'FT_TOP_SUPPRESSED', x: ftTop.x, y: ftTop.y, color: '#f8fafc', life: 1, maxLife: 1 },
      { id: 'ft_bot', text: 'FT_BOT_SUPPRESSED', x: ftBot.x, y: ftBot.y, color: '#f8fafc', life: 1, maxLife: 1 },
      { id: 'ft_safe', text: '+12 Wood', x: ftSafeRight.x, y: ftSafeRight.y, color: '#22c55e', life: 1, maxLife: 1 },
    ];

    const beforeJson = JSON.stringify(state);
    const safeRect = computeSpeechBubbleHudSafeRect(W, H, false);
    const minimap = getMinimapRect(W, H);

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in renderGame');
    };

    try {
      const recA = createRecordingCanvas(W, H);
      const recB = createRecordingCanvas(W, H);
      renderGame(recA.ctx, W, H, state, cam, [], { category: 'select' }, null, false, true, false);
      renderGame(recB.ctx, W, H, state, cam, [], { category: 'select' }, null, false, true, false);

      check(
        recA.nanCount === 0 && recB.nanCount === 0 && recA.saveCount === recA.restoreCount,
        '390x844 renderGame emits 0 NaN and balanced save/restore'
      );
      check(
        recA.ops.length === recB.ops.length && recA.ops.join('|') === recB.ops.join('|'),
        `390x844 renderGame achieves byte-for-byte deterministic parity (${recA.ops.length} ops)`
      );

      const speechPills = recA.roundRects.filter(
        (r) => Math.abs(r.h - 18) < 0.1 && Math.abs(r.r - 6) < 0.1
      );
      check(
        speechPills.length === 3,
        `390x844 renders exactly 3 safe speech pills (Lina, Bram, Kael) while suppressing top portrait/bottom HUD pawns (got ${speechPills.length})`
      );

      let allInsideSafe = true;
      let anyOverlap = false;
      let anyMinimapOverlap = false;
      let anyPlansWatchOverlap = false;
      const mmBox = { x: minimap.mx - 3, y: minimap.my - 3, w: minimap.mw + 6, h: minimap.mh + 6 };
      const plansBtnBox = { x: 6, y: 350, w: 56, h: 46 };
      const watchBtnBox = { x: 6, y: 402, w: 56, h: 46 };
      for (let i = 0; i < speechPills.length; i++) {
        const p = speechPills[i];
        const inLeftButtonsBand = p.y + p.h > safeRect.leftRailTop && p.y < safeRect.leftRailBottom;
        const requiredLeft = inLeftButtonsBand ? Math.max(safeRect.safeLeft, safeRect.leftRailClearX) : safeRect.safeLeft;
        if (
          p.x < requiredLeft - 0.01 ||
          p.x + p.w > safeRect.safeRight + 0.01 ||
          p.x + p.w > 332.01 ||
          p.y < safeRect.safeTop - 0.01 ||
          p.y + p.h > safeRect.safeBottom + 0.01
        ) {
          allInsideSafe = false;
        }
        if (rectsOverlap(p, plansBtnBox) || rectsOverlap(p, watchBtnBox)) anyPlansWatchOverlap = true;
        if (rectsOverlap(p, mmBox)) anyMinimapOverlap = true;
        for (let j = i + 1; j < speechPills.length; j++) {
          if (rectsOverlap(p, speechPills[j])) anyOverlap = true;
        }
      }
      check(
        allInsideSafe && !anyOverlap && !anyMinimapOverlap && !anyPlansWatchOverlap,
        '390x844 EVERY drawn speech pill roundRect lies strictly inside HUD-safe bounds with 0 portrait-row/Plans-Watch/Zoom-rail/minimap/pairwise overlap'
      );

      const drawnTexts = recA.texts.map((t) => t.text);
      check(
        !drawnTexts.some((t) => t.includes('TOP_BAR_SUPPRESSED')) &&
          !drawnTexts.some((t) => t.includes('BOTTOM_DOCK_SUPPRESSED')) &&
          drawnTexts.some((t) => t.includes('Hearth fire feels warm!')),
        '390x844 suppresses top-portrait/bottom HUD speech texts while keeping safe-zone bubble text crisp'
      );

      const safeFloatDrawn = recA.texts.find((t) => t.text === '+12 Wood');
      const ftW = monoMeasure('+12 Wood') + 4;
      check(
        !drawnTexts.includes('FT_TOP_SUPPRESSED') &&
          !drawnTexts.includes('FT_BOT_SUPPRESSED') &&
          safeFloatDrawn !== undefined &&
          safeFloatDrawn.x - ftW / 2 >= 8 - 0.01 &&
          safeFloatDrawn.x + ftW / 2 <= W - 8 + 0.01 &&
          safeFloatDrawn.y - 12 >= safeRect.safeTop - 0.01 &&
          safeFloatDrawn.y + 4 <= safeRect.safeBottom + 0.01,
        '390x844 floatingTexts suppress top/bottom HUD entries and clamp right-edge floating text inside [8, width-8] & [safeTop, safeBottom]'
      );

      // Hostiles active variant on 390x844: pawn under Hostiles Active badge (sy=346) must be suppressed
      const hostileState = structuredClone(state);
      const posRaider = screenToTile(220, 620, W, H, cam);
      hostileState.pawns.push({
        ...structuredClone(hostileState.pawns[0]),
        id: 'w59_raider_1',
        name: 'Raider',
        faction: 'raider',
        x: posRaider.x,
        y: posRaider.y,
        speechBubble: null,
      });
      const posUnderHostiles = screenToTile(200, 346, W, H, cam);
      hostileState.pawns[2].x = posUnderHostiles.x;
      hostileState.pawns[2].y = posUnderHostiles.y;
      hostileState.pawns[2].speechBubble = {
        from: hostileState.gameTime - 1,
        icon: '⚔️',
        text: 'HOSTILES_BADGE_SUPPRESSED',
        until: hostileState.gameTime + 10,
      };
      const hostileSafe = computeSpeechBubbleHudSafeRect(W, H, true);
      const recHostile = createRecordingCanvas(W, H);
      renderGame(recHostile.ctx, W, H, hostileState, cam, [], { category: 'select' }, null, false, true, false);
      const hostilePills = recHostile.roundRects.filter(
        (r) => Math.abs(r.h - 18) < 0.1 && Math.abs(r.r - 6) < 0.1
      );
      check(
        recHostile.nanCount === 0 &&
          hostilePills.length === 3 &&
          hostilePills.every(
            (p) =>
              p.x >= hostileSafe.safeLeft - 0.01 &&
              p.x + p.w <= hostileSafe.safeRight + 0.01 &&
              p.y >= hostileSafe.safeTop - 0.01 &&
              p.y + p.h <= hostileSafe.safeBottom + 0.01
          ) &&
          !recHostile.texts.some((t) => t.text.includes('HOSTILES_BADGE_SUPPRESSED')),
        '390x844 with active raiders enforces safeTop=380 and suppresses bubbles behind Hostiles Active badge'
      );
    } finally {
      Math.random = origRandom;
    }

    check(randomCalls === 0, `0 Math.random() calls in 390x844 renderGame (got ${randomCalls})`);
    check(JSON.stringify(state) === beforeJson, '390x844 renderGame performs 0 state mutation');
  }

  // =========================================================================
  // 4. Full renderGame Canvas Smoke Test — 844x390 Compact Landscape
  // =========================================================================
  {
    const W = 844;
    const H = 390;
    const cam = { x: 20 * TILE_SIZE, y: 20 * TILE_SIZE, zoom: 1.0 };

    const state = makeCleanSpeechHudState(590304);
    // Lina: behind left portrait rail (sx=72, sy=210) -> must shift >= 168
    const posLina = screenToTile(72, 210, W, H, cam);
    state.pawns[0].x = posLina.x;
    state.pawns[0].y = posLina.y;
    state.pawns[0].speechBubble = {
      from: state.gameTime - 1,
      icon: '💬',
      text: 'Sorting dry oak planks in the workshop!',
      until: state.gameTime + 10,
    };

    // Bram: near right viewport edge (sx=828, sy=205) -> must clamp <= 832 (0 clipping)
    const posBram = screenToTile(828, 205, W, H, cam);
    state.pawns[1].x = posBram.x;
    state.pawns[1].y = posBram.y;
    state.pawns[1].speechBubble = {
      from: state.gameTime - 1,
      icon: '💬',
      text: 'Patrolling the eastern frontier treeline!',
      until: state.gameTime + 10,
    };

    // Dax: under top-left resource bar (+0W/+All) at (sx=190, sy=84) -> MUST be suppressed
    const posDax = screenToTile(190, 84, W, H, cam);
    state.pawns[2].x = posDax.x;
    state.pawns[2].y = posDax.y;
    state.pawns[2].speechBubble = {
      from: state.gameTime - 1,
      icon: '💬',
      text: 'LANDSCAPE_TOP_RESBAR_SUPPRESSED',
      until: state.gameTime + 10,
    };

    // Sera: under bottom dock at (sx=440, sy=336) -> MUST be suppressed
    const posSera = screenToTile(440, 336, W, H, cam);
    state.pawns[3].x = posSera.x;
    state.pawns[3].y = posSera.y;
    state.pawns[3].speechBubble = {
      from: state.gameTime - 1,
      icon: '💬',
      text: 'LANDSCAPE_BOTTOM_DOCK_SUPPRESSED',
      until: state.gameTime + 10,
    };

    // Kael: open center safe band (sx=450, sy=220) -> MUST render cleanly
    const posKael = screenToTile(450, 220, W, H, cam);
    state.pawns[4].x = posKael.x;
    state.pawns[4].y = posKael.y;
    state.pawns[4].speechBubble = {
      from: state.gameTime - 1,
      icon: '💬',
      text: 'Clear skies over the colony!',
      until: state.gameTime + 10,
    };

    // Landscape floatingTexts check (top resource bar suppressed, safe band rendered)
    const ftRes = screenToTile(220, 72, W, H, cam);
    const ftMid = screenToTile(500, 230, W, H, cam);
    state.floatingTexts = [
      { id: 'ft_land_top', text: 'FT_LAND_RES_SUPPRESSED', x: ftRes.x, y: ftRes.y, color: '#f8fafc', life: 1, maxLife: 1 },
      { id: 'ft_land_mid', text: '+8 Steel', x: ftMid.x, y: ftMid.y, color: '#38bdf8', life: 1, maxLife: 1 },
    ];

    const beforeJson = JSON.stringify(state);
    const safeRect = computeSpeechBubbleHudSafeRect(W, H, false);
    const minimap = getMinimapRect(W, H);

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in renderGame');
    };

    try {
      const recA = createRecordingCanvas(W, H);
      const recB = createRecordingCanvas(W, H);
      renderGame(recA.ctx, W, H, state, cam, [], { category: 'select' }, null, false, true, false);
      renderGame(recB.ctx, W, H, state, cam, [], { category: 'select' }, null, false, true, false);

      check(
        recA.nanCount === 0 && recB.nanCount === 0 && recA.saveCount === recA.restoreCount,
        '844x390 renderGame emits 0 NaN and balanced save/restore'
      );
      check(
        recA.ops.length === recB.ops.length && recA.ops.join('|') === recB.ops.join('|'),
        `844x390 renderGame achieves byte-for-byte deterministic parity (${recA.ops.length} ops)`
      );
      check(
        hasNoSuite203Hex(recA),
        '844x390 neutral-bubble empty-depot renderGame stays 100% Suite 203 guarded-hex clean'
      );

      const speechPills = recA.roundRects.filter(
        (r) => Math.abs(r.h - 18) < 0.1 && Math.abs(r.r - 6) < 0.1
      );
      check(
        speechPills.length === 3,
        `844x390 renders exactly 3 safe speech pills while suppressing top-resource-bar & bottom-dock pawns (got ${speechPills.length})`
      );

      let allInsideSafe = true;
      let anyOverlap = false;
      let anyMinimapOverlap = false;
      const mmBox = { x: minimap.mx - 3, y: minimap.my - 3, w: minimap.mw + 6, h: minimap.mh + 6 };
      for (let i = 0; i < speechPills.length; i++) {
        const p = speechPills[i];
        if (
          p.x < safeRect.safeLeft - 0.01 ||
          p.x < 168 ||
          p.x + p.w > safeRect.safeRight + 0.01 ||
          p.y < safeRect.safeTop - 0.01 ||
          p.y + p.h > safeRect.safeBottom + 0.01
        ) {
          allInsideSafe = false;
        }
        if (rectsOverlap(p, mmBox)) anyMinimapOverlap = true;
        for (let j = i + 1; j < speechPills.length; j++) {
          if (rectsOverlap(p, speechPills[j])) anyOverlap = true;
        }
      }
      check(
        allInsideSafe && !anyOverlap && !anyMinimapOverlap,
        '844x390 EVERY drawn speech pill roundRect lies strictly inside HUD-safe bounds with 0 top-resource-bar/left-rail/right-edge/minimap overlap'
      );

      const drawnTexts = recA.texts.map((t) => t.text);
      check(
        !drawnTexts.some((t) => t.includes('LANDSCAPE_TOP_RESBAR_SUPPRESSED')) &&
          !drawnTexts.some((t) => t.includes('LANDSCAPE_BOTTOM_DOCK_SUPPRESSED')) &&
          drawnTexts.some((t) => t.includes('Clear skies over the colony!')) &&
          !drawnTexts.includes('FT_LAND_RES_SUPPRESSED') &&
          drawnTexts.includes('+8 Steel'),
        '844x390 suppresses top-left resource-bar & bottom-dock speech/floatingTexts while rendering safe-zone speech & floatingTexts'
      );
    } finally {
      Math.random = origRandom;
    }

    check(randomCalls === 0, `0 Math.random() calls in 844x390 renderGame (got ${randomCalls})`);
    check(JSON.stringify(state) === beforeJson, '844x390 renderGame performs 0 state mutation');
  }

  // =========================================================================
  // 5. Preserve Semantic Speech Bubble Classification & Static Renderer Audit
  // =========================================================================
  {
    const badge = classifySemanticSpeechBubble({ icon: '👑', text: 'Hold the frontier!' }, null, null);
    check(
      badge.category === 'leader_decree' && badge.glyphKind === 'crown' && badge.cleanText === 'Hold the frontier!',
      'classifySemanticSpeechBubble semantics remain 100% intact'
    );

    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    check(!src.includes(forbiddenRng), 'src/game/renderer.ts contains 0 occurrences of forbidden RNG call');
    check(!src.includes(forbiddenBridge), 'src/game/renderer.ts contains 0 occurrences of forbidden bridge import');
    check(
      src.includes('export function computeSpeechBubbleHudSafeRect') &&
        src.includes('export function placeSpeechBubbleInHudSafeZone'),
      'Wave 59 exported pure HUD safe-zone helpers are present in src/game/renderer.ts'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 59 Track 3 Speech Bubble HUD Safe-Zone Clamping: ${assertions}/${assertions} assertions passed (390x844 portrait & 844x390 landscape safe-rect clamping, left-rail non-overlap, top Resource Bar / Hostiles Active & bottom Dock suppression, clean right-edge ellipsis truncation, floatingTexts HUD bounds, 0 Math.random, 0 NaN, 0 state mutation, deterministic parity, Suite 203 clean).`
    : `Wave 59 Track 3 Speech Bubble HUD Safe-Zone Clamping: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 4).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave59SpeechHudClamp') ||
    process.argv[1].includes('w59_speech_hud_clamp'));

if (isDirectRun) {
  const res = runWave59SpeechHudClampTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
