import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  computeSpeechBubbleHudSafeRect,
  computeWave67SimCrestPlacement,
  computeWave67WarUrchinPosition,
  drawCrossDlcSynergyAura25d,
  drawLiveWave67SynergyBossFx,
  drawMechanoidBoss25d,
  drawSimAmbitionCrest25d,
  extractWave67SynergyBossVisualState,
  getMinimapRect,
  renderGame,
  type SpeechBubbleRect,
  type Wave67MechanoidBossOverlay,
  type Wave67MechanoidBossType,
  type Wave67PlacedSimCrest,
  type Wave67SimCrestIcon,
  type Wave67SimLifeGoalId,
} from '../src/game/renderer';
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
  quadraticCurveCount: number;
  nanCount: number;
  saveCount: number;
  restoreCount: number;
}

const SUITE_203_GUARDED_HEXES = ['#' + 'e11d48', '#' + 'dc2626', '#' + '4338ca'] as const;
const WAVE_21_FROST_HEX = '#' + 'e0f2fe';

function hasNoGuardedHex(rec: RecordedCanvas): boolean {
  for (const hex of SUITE_203_GUARDED_HEXES) {
    if (rec.fillStyles.has(hex) || rec.strokeStyles.has(hex)) return false;
  }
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
  let quadraticCurveCount = 0;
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
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => {
      quadraticCurveCount++;
      record('quadraticCurveTo', [cx, cy, x, y]);
    },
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
    get quadraticCurveCount() {
      return quadraticCurveCount;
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

function makeBaseState(seed = 670401): GameState {
  const prevRandom = Math.random;
  if (activeOrigRandomForSetup) Math.random = activeOrigRandomForSetup;
  let state: GameState;
  try {
    const crew = generateStartingCrew('crashlanded', true);
    state = createInitialGameState(
      'Wave67 Bastion',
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
  state.gameTime = 92;
  state.day = 18;
  state.hour = 13;
  state.minute = 15;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };
  state.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
  state.stockDelivery = { items: [], serial: 0 };

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const fullIds = [
    'col_w67a1b2c3d4e5f60718293a4b5c6',
    'col_w67b2c3d4e5f60718293a4b5c6d7',
    'col_w67c3d4e5f60718293a4b5c6d7e8',
  ];
  const names = ['Lina', 'Bram', 'Dax'];
  const colonists: Pawn[] = names.map((name, i) => {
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
      x: 14 + i * 3,
      y: 14 + (i % 2) * 2,
      tx: 14 + i * 3,
      ty: 14 + (i % 2) * 2,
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
  state.pawns = colonists;
  markGridDirty(state);
  return state;
}

function rectsOverlap(
  a: { left: number; right: number; top: number; bottom: number },
  b: { left: number; right: number; top: number; bottom: number }
): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function assertCrestStrictlyInsideHudSafeRect(
  placed: Wave67PlacedSimCrest,
  viewportW: number,
  viewportH: number,
  hasHostiles: boolean
): boolean {
  const safe = computeSpeechBubbleHudSafeRect(viewportW, viewportH, hasHostiles);
  if (placed.left < safe.safeLeft - 0.001) return false;
  if (placed.right > safe.safeRight + 0.001) return false;
  if (placed.top < safe.safeTop - 0.001) return false;
  if (placed.bottom > safe.safeBottom + 0.001) return false;
  if (
    safe.leftRailBottom > safe.leftRailTop &&
    placed.bottom > safe.leftRailTop &&
    placed.top < safe.leftRailBottom
  ) {
    if (placed.left < safe.leftRailClearX - 0.001) return false;
  }
  return true;
}

export function runWave67RendererSynergyBossFxTests(): {
  passed: boolean;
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

  let randomCalls = 0;
  const origRandom = Math.random;
  activeOrigRandomForSetup = origRandom;
  Math.random = () => {
    randomCalls++;
    return 0.42;
  };

  try {
    // =========================================================================
    // 1. Day-1 / Empty / Inactive Zero-Op & Multi-Wire Format Extraction
    // =========================================================================
    {
      const day1 = makeBaseState(670101);
      day1.day = 1;
      const day1Snap = JSON.stringify(day1);

      check(
        extractWave67SynergyBossVisualState(day1) === null,
        'Day-1 clean colony yields null Wave 67 visual state'
      );

      const recDay1 = createRecordingCanvas(960, 640);
      drawLiveWave67SynergyBossFx(recDay1.ctx, day1, null, 5.0, false, false);
      check(
        recDay1.ops.length === 0 &&
          recDay1.saveCount === 0 &&
          recDay1.restoreCount === 0 &&
          recDay1.nanCount === 0,
        'Day-1 clean colony emits strictly 0 ops & 0 save/restore in drawLiveWave67SynergyBossFx'
      );
      check(
        JSON.stringify(day1) === day1Snap,
        'Day-1 Wave 67 check performs strictly 0 state mutation'
      );

      // Empty, malformed, defeated boss, expired ward, aspirant-only minds, vetoed proposals -> null!
      const inactiveState = makeBaseState(670102);
      const colIds = inactiveState.pawns.filter((p) => p.faction === 'colony').map((p) => p.id);
      (inactiveState as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        crossDlcSynergy: {
          activeBoss: { bossType: 'diabolus_boss', hp: 0, maxHp: 520, alive: false, status: 'defeated' },
          voidWard: { activeDaysRemaining: 0, cooldownDaysRemaining: 3 },
          // Track 1 court schism tuple (`sc`) must NEVER be misread as elite colonists!
          sc: ['schism-1', 0, colIds[0], 'Lord Vane', 12, 30, -8, 45, 2],
        },
        freeSimMinds: {
          minds: [
            { id: colIds[0], name: 'Lina', lifeGoalId: 'master_architect', stage: 'aspirant', progress: 18 },
            { id: colIds[1], name: 'Bram', lifeGoalId: 'grand_artisan', stage: 'practitioner', progress: 48 },
          ],
          proposals: [
            { id: 'prop_1', status: 'vetoed', proposerId: colIds[0], transcript: [{ speakerId: colIds[1], stance: 'oppose' }] },
            { id: 'prop_2', status: 'approved', proposerId: colIds[1], transcript: [{ speakerId: colIds[0], stance: 'endorse' }] },
            { id: 'prop_3', status: 'deferred', proposerId: colIds[0], transcript: [] },
          ],
        },
      };
      check(
        extractWave67SynergyBossVisualState(inactiveState) === null,
        'Defeated boss, expired ward, Court Schism sc tuple, aspirant/practitioner sims & resolved proposals yield strict null'
      );

      const malformedState = makeBaseState(670103);
      (malformedState as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        crossDlcSynergy: '{not-valid-json',
        freeSimMinds: { p: 'broken-wire' },
      };
      check(
        extractWave67SynergyBossVisualState(malformedState) === null,
        'Malformed JSON strings & corrupted { p } wrappers safely return null without throwing'
      );

      // Wire Format A: Rich livingExpansion object with full 32-char uid('col') IDs
      const richState = makeBaseState(670104);
      const rCols = richState.pawns.filter((p) => p.faction === 'colony');
      (richState as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        anomalyOdyssey: { monolith: { level: 3, x: 9, y: 11 } },
        ideologyPrecepts: { altar: { hasAltar: true, x: 18.5, y: 15.5 } },
        crossDlcSynergy: {
          activeBoss: {
            id: 'mboss-diabolus-1',
            bossId: 'diabolus_boss',
            hp: 390,
            maxHp: 520,
            alive: true,
            empStunDays: 0,
            hellfireDousedThisTurn: true,
            tileX: 21.5,
            tileY: 13.5,
          },
          voidWard: { activeDaysRemaining: 4, containmentStabilityBonusPct: 20 },
          eliteColonists: [
            { colonistId: rCols[0].id, qualityTier: 'legendary', hasBionics: true },
            { colonistId: rCols[1].id, qualityTier: 'masterwork', hasGenes: true },
          ],
        },
        freeSimMinds: {
          minds: [
            { id: rCols[0].id, name: rCols[0].name, lifeGoalId: 'grand_artisan', stage: 'fulfilled', progress: 100 },
            { id: rCols[1].id, name: rCols[1].name, lifeGoalId: 'star_voyager', stage: 'luminary', progress: 78 },
            { id: rCols[2].id, name: rCols[2].name, lifeGoalId: 'master_architect', stage: 'aspirant', progress: 12 },
          ],
          proposals: [
            {
              id: 'prop-active-1',
              status: 'debated',
              proposerId: rCols[2].id,
              endorserIds: [rCols[0].id],
              questionerIds: [rCols[1].id],
              transcript: [
                { speakerId: rCols[2].id, stance: 'endorse', line: 'Expand hydroponics.' },
                { speakerId: rCols[1].id, stance: 'question', line: 'Check steel reserves.' },
              ],
            },
          ],
        },
      };

      const richVis = extractWave67SynergyBossVisualState(richState);
      check(richVis !== null, 'Rich livingExpansion payload extracts non-null visual state');
      check(
        richVis !== null &&
          richVis.activeBoss !== null &&
          richVis.activeBoss.bossType === 'diabolus_boss' &&
          Math.abs(richVis.activeBoss.hpRatio - 0.75) < 0.001 &&
          richVis.activeBoss.hellfireDoused === true &&
          richVis.activeBoss.phaseKind === 'hellfire_doused' &&
          richVis.activeBoss.tileX === 21.5 &&
          richVis.activeBoss.tileY === 13.5,
        'Rich Cross-DLC boss preserves bossType, HP ratio (0.75), hellfireDoused phase & tile coords'
      );
      check(
        richVis !== null &&
          richVis.voidRelicWard !== null &&
          richVis.voidRelicWard.active &&
          richVis.voidRelicWard.monolithTileX === 9.5 &&
          richVis.voidRelicWard.monolithTileY === 11.5 &&
          richVis.voidRelicWard.altarTileX === 18.5 &&
          richVis.voidRelicWard.altarTileY === 15.5,
        'Void-Relic Consecration ward resolves exact Monolith (anomalyOdyssey) <-> Altar (ideologyPrecepts) anchors'
      );
      check(
        richVis !== null &&
          richVis.eliteColonists.length === 2 &&
          richVis.eliteColonistIds.includes(rCols[0].id) &&
          richVis.eliteColonistIds.includes(rCols[1].id) &&
          richVis.eliteColonists[0].isLegendary === true &&
          richVis.eliteColonists[1].isLegendary === false,
        'Elite Synergy colonists preserve full 32-char uid(col) IDs and Legendary vs Masterwork tier'
      );
      check(
        richVis !== null &&
          richVis.simCrests.length === 3 &&
          richVis.simCrests.find((c) => c.colonistId === rCols[0].id)?.crestIcon === 'anvil' &&
          richVis.simCrests.find((c) => c.colonistId === rCols[0].id)?.stage === 'fulfilled' &&
          richVis.simCrests.find((c) => c.colonistId === rCols[1].id)?.crestIcon === 'star' &&
          richVis.simCrests.find((c) => c.colonistId === rCols[1].id)?.stage === 'luminary' &&
          richVis.simCrests.find((c) => c.colonistId === rCols[2].id)?.crestIcon === 'scroll' &&
          richVis.simCrests.find((c) => c.colonistId === rCols[2].id)?.isDebateSpeaker === true &&
          richVis.simCrests.find((c) => c.colonistId === rCols[2].id)?.stage === null,
        'Free-Thinking Sim Minds extracts luminary/fulfilled ambition badges (anvil/star) + aspirant debate speaker (scroll)'
      );

      // Wire Format B: Real Track 1 Compact Wire JSON string + Real Track 3 Compact Wire `{ p }` wrapper
      const compactState = makeBaseState(670105);
      const cCols = compactState.pawns.filter((p) => p.faction === 'colony');
      // Track 1 WireCrossDlcSavePayload: ab tuple (warqueen_boss idx=1, hp=510/680=0.75, empStunDays=1.5, flags=1, 2 living war_urchins idx=5) + vw tuple len 6
      const track1CompactJson = JSON.stringify({
        v: 1,
        w: 1,
        s: 670105,
        d: 22,
        st: [120, 4, 80, 6],
        ab: [
          'mboss-wq-compact',
          1,
          20,
          510,
          1.5,
          0,
          1,
          1,
          2,
          0,
          [
            [5, 55, 0, 0, 1],
            [5, 42, 0, 0, 1],
            [5, 50, 0, 0, 1],
            [5, 0, 0, 0, 0],
          ],
        ],
        vw: [3, 0, 18, 21, cCols[0].id, 2],
        el: [[cCols[0].id, 7]],
      });
      // Track 3 CompactMindTuple (len 10: [id, name, (goalIdx<<2)|facIdx, progress, ...]) + CompactProposalTuple (len 13)
      const track3CompactWrapped = {
        p: JSON.stringify({
          v: 1,
          m: 'c',
          s: 670105,
          d: 22,
          t: 12,
          sq: 2,
          lp: 20,
          st: [1, 0, 0, 1, 1],
          co: [
            [cCols[0].id, 'Lina', (2 << 2) | 1, 100, 0, 3, 2, 1, 2, 0], // imperial_diplomat (idx 2), progress 100 -> fulfilled -> crown
            [cCols[1].id, 'Bram', (0 << 2) | 0, 72, 0, 0, 0, 0, 1, 0], // master_architect (idx 0), progress 72 -> luminary -> compass
            [cCols[2].id, 'Dax', (4 << 2) | 2, 20, 0, 0, 0, 0, 0, 0], // void_scholar (idx 4), aspirant (only debate speaker)
          ],
          pr: [
            ['prop-c1', 0, 1, 1, 2, 70, 21, 0, 0, [0], [1], [], 0],
          ],
        }),
      };
      (compactState as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        crossDlcSynergy: track1CompactJson,
        freeSimMinds: track3CompactWrapped,
      };

      const compVis = extractWave67SynergyBossVisualState(compactState);
      check(
        compVis !== null &&
          compVis.activeBoss !== null &&
          compVis.activeBoss.bossType === 'warqueen_boss' &&
          Math.abs(compVis.activeBoss.hpRatio - 0.75) < 0.001 &&
          compVis.activeBoss.empStunned === true &&
          compVis.activeBoss.urchinCount === 3,
        'Track 1 compact wire JSON string decodes Warqueen boss, 0.75 HP ratio, EMP-stun & 3 living War Urchins'
      );
      check(
        compVis !== null &&
          compVis.voidRelicWard !== null &&
          compVis.voidRelicWard.active &&
          compVis.voidRelicWard.remainingDays === 3 &&
          compVis.eliteColonistIds.includes(cCols[0].id),
        'Track 1 compact wire decodes 6-element vw Void-Relic Ward & compact elite colonist bitflags'
      );
      check(
        compVis !== null &&
          compVis.simCrests.length === 3 &&
          compVis.simCrests.find((c) => c.colonistId === cCols[0].id)?.crestIcon === 'crown' &&
          compVis.simCrests.find((c) => c.colonistId === cCols[0].id)?.stage === 'fulfilled' &&
          compVis.simCrests.find((c) => c.colonistId === cCols[1].id)?.crestIcon === 'compass' &&
          compVis.simCrests.find((c) => c.colonistId === cCols[1].id)?.stage === 'luminary' &&
          compVis.simCrests.find((c) => c.colonistId === cCols[2].id)?.crestIcon === 'scroll' &&
          compVis.simCrests.find((c) => c.colonistId === cCols[2].id)?.isDebateSpeaker === true,
        'Track 3 compact { p } wire decodes packed goalIdx/progress (crown/compass) & numeric proposer/endorser refs'
      );

      // Wire Format C: Top-level wave67CrossDlcSynergy / wave67FreeSimMinds fallback + generic compact tuple
      const topFallbackState = makeBaseState(670106);
      const tCols = topFallbackState.pawns.filter((p) => p.faction === 'colony');
      (topFallbackState as unknown as Record<string, unknown>).wave67CrossDlcSynergy = {
        b: ['apocriton_boss', 0.62, 0, 19.5, 11.5],
        eliteColonistIds: [tCols[0].id],
      };
      (topFallbackState as unknown as Record<string, unknown>).wave67FreeSimMinds = {
        activeDebateSpeakerIds: [{ speakerId: tCols[1].id, stance: 'oppose' }],
      };
      const topVis = extractWave67SynergyBossVisualState(topFallbackState);
      check(
        topVis !== null &&
          topVis.activeBoss !== null &&
          topVis.activeBoss.bossType === 'apocriton_boss' &&
          Math.abs(topVis.activeBoss.hpRatio - 0.62) < 0.001 &&
          topVis.activeBoss.tileX === 19.5 &&
          topVis.eliteColonistIds.includes(tCols[0].id) &&
          topVis.debateSpeakerIds.includes(tCols[1].id) &&
          topVis.simCrests[0]?.debateStance === 'oppose',
        'Top-level wave67CrossDlcSynergy & wave67FreeSimMinds fallbacks decode Apocriton boss, elite ID & oppose debate speaker'
      );

      // Wire Format D: `{ state }` / `{ data }` / `{ snapshot }` wrappers & tile-structure Monolith/Altar scan
      const tileAnchorState = makeBaseState(670108);
      tileAnchorState.tiles[9][8].structure = {
        type: 'void_monolith',
        hp: 300,
        maxHp: 300,
        built: true,
      } as unknown as GameState['tiles'][0][0]['structure'];
      tileAnchorState.tiles[16][18].structure = {
        type: 'frontier_altar',
        hp: 160,
        maxHp: 160,
        built: true,
      } as unknown as GameState['tiles'][0][0]['structure'];
      (tileAnchorState as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        crossDlcSynergy: {
          state: {
            voidRelicWardActive: true,
            psychicWardRemainingDays: 3,
          },
        },
        freeSimMinds: {
          snapshot: {
            lifeGoals: {
              [tileAnchorState.pawns[0].id]: { goalId: 'void_scholar', stage: 'fulfilled' },
            },
          },
        },
      };
      const tileVis = extractWave67SynergyBossVisualState(tileAnchorState);
      check(
        tileVis !== null &&
          tileVis.voidRelicWard !== null &&
          tileVis.voidRelicWard.active &&
          tileVis.voidRelicWard.monolithTileX === 8.5 &&
          tileVis.voidRelicWard.monolithTileY === 9.5 &&
          tileVis.voidRelicWard.altarTileX === 18.5 &&
          tileVis.voidRelicWard.altarTileY === 16.5,
        'Void-Relic Ward scans state.tiles for real void_monolith & frontier_altar structures through { state } wrapper'
      );
      check(
        tileVis !== null &&
          tileVis.simCrests.length === 1 &&
          tileVis.simCrests[0].goalId === 'void_scholar' &&
          tileVis.simCrests[0].crestIcon === 'scroll' &&
          tileVis.simCrests[0].stage === 'fulfilled',
        'Record-map lifeGoals inside { snapshot } wrapper extracts void_scholar fulfilled scroll crest'
      );

      // Dead colonist is skipped cleanly from elite & sim crests
      const deadColState = makeBaseState(670107);
      const deadPawn = deadColState.pawns.find((p) => p.faction === 'colony')!;
      deadPawn.dead = true;
      (deadColState as unknown as Record<string, unknown>).wave67CrossDlcSynergy = {
        eliteColonistIds: [deadPawn.id],
      };
      (deadColState as unknown as Record<string, unknown>).wave67FreeSimMinds = {
        activeDebateSpeakerIds: [deadPawn.id],
      };
      check(
        extractWave67SynergyBossVisualState(deadColState) === null,
        'Dead colonist IDs are cleanly filtered out with strict null / zero-op result'
      );
    }

    // =========================================================================
    // 2. All 3 Volumetric 2.5D Mechanoid Boss Renderers (`drawMechanoidBoss25d`)
    // =========================================================================
    {
      // 2a. Diabolus Command Strider — normal Hellfire charging vs hellfireDoused (Waterskipped) vs EMP-stunned
      const diabolusActive: Wave67MechanoidBossOverlay = {
        bossId: 'boss-diabolus-1',
        bossType: 'diabolus_boss',
        hpRatio: 0.84,
        empStunned: false,
        hellfireDoused: false,
        phaseKind: 'hellfire_charging',
        urchinCount: 0,
        tileX: 12,
        tileY: 10,
        phase: 0.5,
      };
      const diaA = createRecordingCanvas(800, 600);
      const diaB = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(diaA.ctx, diabolusActive, TILE_SIZE, 6.4, false, false);
      drawMechanoidBoss25d(diaB.ctx, diabolusActive, TILE_SIZE, 6.4, false, false);
      check(
        diaA.ops.length > 60 && diaA.ops.join('|') === diaB.ops.join('|'),
        `Diabolus Command Strider renders deterministically across identical invocations (${diaA.ops.length} ops)`
      );
      check(
        diaA.strokeStyles.has('#991b1b') &&
          diaA.fillStyles.has('#b91c1c') &&
          diaA.strokeStyles.has('#1e293b') &&
          diaA.fillStyles.has('#0f172a'),
        'Diabolus renders dark-gunmetal + scorched-crimson armored chassis & twin articulated strider legs'
      );
      check(
        diaA.fillStyles.has('#f97316') &&
          diaA.fillStyles.has('#fde047') &&
          diaA.strokeStyles.has('#f97316') &&
          diaA.gradientCount >= 2 &&
          diaA.ellipseCount >= 2,
        'Diabolus active Hellfire renders glowing magma cannon aperture & pulsing thermal ground ring'
      );
      check(
        diaA.shadowBlurMax === 0 &&
          diaA.nanCount === 0 &&
          diaA.saveCount === diaA.restoreCount &&
          hasNoGuardedHex(diaA),
        'Diabolus active render has 0 shadowBlur, 0 NaN, balanced save/restore & 0 guarded hexes'
      );

      // Waterskipped / hellfireDoused switches thermal ring & aperture to cool mist-cyan
      const diabolusDoused: Wave67MechanoidBossOverlay = {
        ...diabolusActive,
        hellfireDoused: true,
        phaseKind: 'hellfire_doused',
      };
      const diaDoused = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(diaDoused.ctx, diabolusDoused, TILE_SIZE, 6.4, false, false);
      check(
        diaDoused.ops.length > 60 && diaDoused.ops.join('|') !== diaA.ops.join('|'),
        'Diabolus hellfireDoused (Waterskipped) produces distinct visual geometry from active Hellfire'
      );
      check(
        diaDoused.strokeStyles.has('#67e8f9') &&
          diaDoused.strokeStyles.has('#bae6fd') &&
          diaDoused.fillStyles.has('#38bdf8') &&
          diaDoused.fillStyles.has('#bae6fd') &&
          !diaDoused.fillStyles.has('#fde047'),
        'Diabolus hellfireDoused switches thermal ground ring & cannon aperture to cool mist-cyan (#38bdf8/#67e8f9/#bae6fd)'
      );
      check(
        diaDoused.shadowBlurMax === 0 &&
          diaDoused.nanCount === 0 &&
          diaDoused.saveCount === diaDoused.restoreCount &&
          hasNoGuardedHex(diaDoused),
        'Diabolus hellfireDoused has 0 shadowBlur, 0 NaN, balanced save/restore & 0 guarded hexes'
      );

      // Diabolus EMP-stunned renders crackling cyan arc ring
      const diabolusEmp: Wave67MechanoidBossOverlay = {
        ...diabolusActive,
        empStunned: true,
        phaseKind: 'emp_stunned',
      };
      const diaEmp = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(diaEmp.ctx, diabolusEmp, TILE_SIZE, 6.4, false, false);
      check(
        diaEmp.strokeStyles.has('#38bdf8') &&
          diaEmp.strokeStyles.has('#67e8f9') &&
          diaEmp.fillStyles.has('#22d3ee') &&
          diaEmp.nanCount === 0 &&
          diaEmp.saveCount === diaEmp.restoreCount &&
          hasNoGuardedHex(diaEmp),
        'Diabolus EMP-stunned renders crackling cyan EMP arc ring (#22d3ee/#38bdf8/#67e8f9)'
      );

      // Diabolus lowPerf & reducedMotion
      const diaLp = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(diaLp.ctx, diabolusActive, TILE_SIZE, 6.4, true, false);
      check(
        diaLp.gradientCount === 0 &&
          diaLp.shadowBlurMax === 0 &&
          diaLp.ops.length > 35 &&
          diaLp.ops.length < diaA.ops.length &&
          diaLp.nanCount === 0 &&
          diaLp.saveCount === diaLp.restoreCount &&
          hasNoGuardedHex(diaLp),
        `Diabolus lowPerf emits 0 gradients, 0 shadowBlur & fewer ops (${diaLp.ops.length} < ${diaA.ops.length})`
      );

      const diaRm1 = createRecordingCanvas(800, 600);
      const diaRm2 = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(diaRm1.ctx, diabolusActive, TILE_SIZE, 1.5, false, true);
      drawMechanoidBoss25d(diaRm2.ctx, diabolusActive, TILE_SIZE, 83.2, false, true);
      check(
        diaRm1.ops.join('|') === diaRm2.ops.join('|') && diaRm1.nanCount === 0,
        'Diabolus reducedMotion produces bit-exact static pose across timestamps'
      );

      // 2b. Warqueen Siege Carrier — hexagonal titanium-brass hull, 3 hatch bays, amber strobes & orbiting War Urchins
      const warqueenActive: Wave67MechanoidBossOverlay = {
        bossId: 'boss-warqueen-1',
        bossType: 'warqueen_boss',
        hpRatio: 0.72,
        empStunned: false,
        hellfireDoused: false,
        phaseKind: 'swarm_deploying',
        urchinCount: 4,
        tileX: 14,
        tileY: 11,
        phase: 1.1,
      };
      const wqA = createRecordingCanvas(800, 600);
      const wqB = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(wqA.ctx, warqueenActive, TILE_SIZE, 7.2, false, false);
      drawMechanoidBoss25d(wqB.ctx, warqueenActive, TILE_SIZE, 7.2, false, false);
      check(
        wqA.ops.length > 90 && wqA.ops.join('|') === wqB.ops.join('|'),
        `Warqueen Siege Carrier renders deterministically (${wqA.ops.length} ops)`
      );
      check(
        wqA.strokeStyles.has('#d97706') &&
          wqA.strokeStyles.has('#b45309') &&
          wqA.strokeStyles.has('#f59e0b') &&
          wqA.fillStyles.has('#fbbf24') &&
          wqA.fillStyles.has('#fef08a') &&
          wqA.fillStyles.has('#fb923c'),
        'Warqueen paints hexagonal titanium-brass hull, 3 dorsal hatch bays, amber strobes & miniature War Urchins'
      );
      check(
        wqA.gradientCount >= 2 &&
          wqA.shadowBlurMax === 0 &&
          wqA.nanCount === 0 &&
          wqA.saveCount === wqA.restoreCount &&
          hasNoGuardedHex(wqA),
        'Warqueen active render has 0 shadowBlur, 0 NaN, balanced save/restore & 0 guarded hexes'
      );

      // Smooth zero-teleport War Urchin orbit proof (<= 0.14 * tileSize/step across 180 frames at 60Hz & 100ms)
      let maxUrchinStep60 = 0;
      let maxUrchinStep100ms = 0;
      let minUrchinMove = Number.POSITIVE_INFINITY;
      for (let ui = 0; ui < 4; ui++) {
        let prev60 = computeWave67WarUrchinPosition('boss-warqueen-1', ui, 4, 14, 11, TILE_SIZE, 0, false, false);
        for (let step = 1; step <= 180; step++) {
          const cur = computeWave67WarUrchinPosition('boss-warqueen-1', ui, 4, 14, 11, TILE_SIZE, step / 60, false, false);
          const d = Math.hypot(cur.px - prev60.px, cur.py - prev60.py);
          if (d > maxUrchinStep60) maxUrchinStep60 = d;
          if (d < minUrchinMove) minUrchinMove = d;
          prev60 = cur;
        }
        let prev100 = computeWave67WarUrchinPosition('boss-warqueen-1', ui, 4, 14, 11, TILE_SIZE, 0, false, false);
        for (let step = 1; step <= 80; step++) {
          const cur = computeWave67WarUrchinPosition('boss-warqueen-1', ui, 4, 14, 11, TILE_SIZE, step * 0.1, false, false);
          const d = Math.hypot(cur.px - prev100.px, cur.py - prev100.py);
          if (d > maxUrchinStep100ms) maxUrchinStep100ms = d;
          prev100 = cur;
        }
      }
      check(
        maxUrchinStep60 > 0 && maxUrchinStep60 <= 0.14 * TILE_SIZE && minUrchinMove > 0.001,
        `Warqueen orbiting War Urchins move smoothly at 60Hz with zero teleport (max=${(maxUrchinStep60 / TILE_SIZE).toFixed(4)}t <= 0.14t)`
      );
      check(
        maxUrchinStep100ms > 0 && maxUrchinStep100ms <= 0.14 * TILE_SIZE,
        `Warqueen orbiting War Urchins stay <= 0.14 * tileSize even at 100ms steps (max=${(maxUrchinStep100ms / TILE_SIZE).toFixed(4)}t)`
      );

      // Reduced motion & EMP stun freeze War Urchins cleanly
      const uRmA = computeWave67WarUrchinPosition('boss-warqueen-1', 0, 4, 14, 11, TILE_SIZE, 0.5, true, false);
      const uRmB = computeWave67WarUrchinPosition('boss-warqueen-1', 0, 4, 14, 11, TILE_SIZE, 99.0, true, false);
      const uEmpA = computeWave67WarUrchinPosition('boss-warqueen-1', 0, 4, 14, 11, TILE_SIZE, 0.5, false, true);
      const uEmpB = computeWave67WarUrchinPosition('boss-warqueen-1', 0, 4, 14, 11, TILE_SIZE, 99.0, false, true);
      check(
        uRmA.px === uRmB.px && uRmA.py === uRmB.py && uEmpA.px === uEmpB.px && uEmpA.py === uEmpB.py,
        'Warqueen War Urchins hold static deterministic orbit pose under reducedMotion & EMP stun'
      );

      // Warqueen EMP-stunned, lowPerf & reducedMotion
      const wqEmp = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(wqEmp.ctx, { ...warqueenActive, empStunned: true }, TILE_SIZE, 7.2, false, false);
      check(
        wqEmp.strokeStyles.has('#38bdf8') &&
          wqEmp.strokeStyles.has('#67e8f9') &&
          wqEmp.fillStyles.has('#22d3ee') &&
          wqEmp.nanCount === 0 &&
          wqEmp.saveCount === wqEmp.restoreCount &&
          hasNoGuardedHex(wqEmp),
        'Warqueen EMP-stunned renders crackling cyan EMP arc ring cleanly'
      );

      const wqLp = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(wqLp.ctx, warqueenActive, TILE_SIZE, 7.2, true, false);
      check(
        wqLp.gradientCount === 0 &&
          wqLp.shadowBlurMax === 0 &&
          wqLp.ops.length > 50 &&
          wqLp.ops.length < wqA.ops.length &&
          wqLp.nanCount === 0 &&
          wqLp.saveCount === wqLp.restoreCount,
        `Warqueen lowPerf emits 0 gradients, 0 shadowBlur & fewer ops (${wqLp.ops.length} < ${wqA.ops.length})`
      );

      const wqRm1 = createRecordingCanvas(800, 600);
      const wqRm2 = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(wqRm1.ctx, warqueenActive, TILE_SIZE, 2.0, false, true);
      drawMechanoidBoss25d(wqRm2.ctx, warqueenActive, TILE_SIZE, 51.4, false, true);
      check(
        wqRm1.ops.join('|') === wqRm2.ops.join('|') && wqRm1.nanCount === 0,
        'Warqueen reducedMotion achieves bit-exact static parity'
      );

      // 2c. Apocriton Psychic Dreadnought — hovering obsidian-violet core, crown fins, Psychic Hate rings & tether filaments
      const apocritonActive: Wave67MechanoidBossOverlay = {
        bossId: 'boss-apocriton-1',
        bossType: 'apocriton_boss',
        hpRatio: 0.65,
        empStunned: false,
        hellfireDoused: false,
        phaseKind: 'psychic_hate',
        urchinCount: 0,
        tileX: 16,
        tileY: 12,
        phase: 2.1,
      };
      const apoA = createRecordingCanvas(800, 600);
      const apoB = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(apoA.ctx, apocritonActive, TILE_SIZE, 8.6, false, false);
      drawMechanoidBoss25d(apoB.ctx, apocritonActive, TILE_SIZE, 8.6, false, false);
      check(
        apoA.ops.length > 75 && apoA.ops.join('|') === apoB.ops.join('|'),
        `Apocriton Psychic Dreadnought renders deterministically (${apoA.ops.length} ops)`
      );
      check(
        apoA.fillStyles.has('#1e1b4b') &&
          apoA.fillStyles.has('#0f172a') &&
          apoA.strokeStyles.has('#a855f7') &&
          apoA.strokeStyles.has('#c084fc') &&
          apoA.fillStyles.has('#e879f9'),
        'Apocriton renders hovering obsidian-violet necromech core & swept dark crown fins'
      );
      check(
        apoA.strokeStyles.has('#be123c') &&
          apoA.strokeStyles.has('#f43f5e') &&
          apoA.quadraticCurveCount >= 4 &&
          apoA.ellipseCount >= 4,
        'Apocriton renders expanding crimson-violet Psychic Hate concentric wave rings & floating tether filaments'
      );
      check(
        apoA.gradientCount >= 2 &&
          apoA.shadowBlurMax === 0 &&
          apoA.nanCount === 0 &&
          apoA.saveCount === apoA.restoreCount &&
          hasNoGuardedHex(apoA),
        'Apocriton active render has 0 shadowBlur, 0 NaN, balanced save/restore & 0 guarded hexes'
      );

      // Apocriton EMP-stunned renders crackling cyan arc ring & suppresses Psychic Hate rings
      const apoEmp = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(
        apoEmp.ctx,
        { ...apocritonActive, empStunned: true, phaseKind: 'emp_stunned' },
        TILE_SIZE,
        8.6,
        false,
        false
      );
      check(
        apoEmp.strokeStyles.has('#38bdf8') &&
          apoEmp.strokeStyles.has('#67e8f9') &&
          apoEmp.fillStyles.has('#22d3ee') &&
          !apoEmp.strokeStyles.has('#be123c') &&
          apoEmp.nanCount === 0 &&
          apoEmp.saveCount === apoEmp.restoreCount &&
          hasNoGuardedHex(apoEmp),
        'Apocriton EMP-stunned suppresses Psychic Hate waves & renders crackling cyan EMP arc ring'
      );

      // Apocriton lowPerf & reducedMotion
      const apoLp = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(apoLp.ctx, apocritonActive, TILE_SIZE, 8.6, true, false);
      check(
        apoLp.gradientCount === 0 &&
          apoLp.shadowBlurMax === 0 &&
          apoLp.ops.length > 40 &&
          apoLp.ops.length < apoA.ops.length &&
          apoLp.nanCount === 0 &&
          apoLp.saveCount === apoLp.restoreCount,
        `Apocriton lowPerf emits 0 gradients, 0 shadowBlur & fewer ops (${apoLp.ops.length} < ${apoA.ops.length})`
      );

      const apoRm1 = createRecordingCanvas(800, 600);
      const apoRm2 = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(apoRm1.ctx, apocritonActive, TILE_SIZE, 3.0, false, true);
      drawMechanoidBoss25d(apoRm2.ctx, apocritonActive, TILE_SIZE, 64.9, false, true);
      check(
        apoRm1.ops.join('|') === apoRm2.ops.join('|') && apoRm1.nanCount === 0,
        'Apocriton reducedMotion achieves bit-exact static parity'
      );

      // All 3 bosses produce distinct silhouettes at identical coordinates & scale cleanly across tile sizes
      const sigs = new Set<string>();
      const allBossTypes: Wave67MechanoidBossType[] = ['diabolus_boss', 'warqueen_boss', 'apocriton_boss'];
      for (const bt of allBossTypes) {
        const rec = createRecordingCanvas(800, 600);
        drawMechanoidBoss25d(rec.ctx, { bossType: bt, tileX: 10, tileY: 10, hpRatio: 1 }, TILE_SIZE, 4.0, false, false);
        sigs.add(rec.ops.join('|'));
      }
      check(sigs.size === 3, 'All 3 Mechanoid Bosses produce 3 distinct volumetric 2.5D silhouettes');

      const scaled24 = createRecordingCanvas(800, 600);
      const scaled48 = createRecordingCanvas(800, 600);
      drawMechanoidBoss25d(scaled24.ctx, diabolusActive, 24, 4.0, false, false);
      drawMechanoidBoss25d(scaled48.ctx, diabolusActive, 48, 4.0, false, false);
      check(
        scaled24.ops.length === scaled48.ops.length &&
          scaled24.ops.join('|') !== scaled48.ops.join('|') &&
          scaled24.nanCount === 0 &&
          scaled48.nanCount === 0,
        'drawMechanoidBoss25d scales geometry proportionally across tileSize=24 vs tileSize=48 with 0 NaN'
      );

      // Non-finite coords & 0-HP guard
      const badBossRec = createRecordingCanvas(400, 400);
      drawMechanoidBoss25d(badBossRec.ctx, { bossType: 'diabolus_boss', tileX: Number.NaN, tileY: 10 }, TILE_SIZE, 1, false, false);
      drawMechanoidBoss25d(badBossRec.ctx, { bossType: 'warqueen_boss', tileX: 10, tileY: 10, hpRatio: 0 }, TILE_SIZE, 1, false, false);
      check(
        badBossRec.ops.length === 0 && badBossRec.nanCount === 0 && badBossRec.saveCount === 0,
        'Non-finite boss coordinates and 0-HP bosses emit strictly 0 ops & 0 NaN'
      );
    }

    // =========================================================================
    // 3. Cross-DLC Synergy Auras (`drawCrossDlcSynergyAura25d`)
    // =========================================================================
    {
      // 3a. Forged-gold Masterwork vs Legendary armor shimmer + emerald-cyan Bionic/Gene kinetic glint
      const legDual = createRecordingCanvas(800, 600);
      const legDualB = createRecordingCanvas(800, 600);
      const legInput = {
        px: 320,
        py: 240,
        hasForgedGoldArmor: true,
        isLegendary: true,
        hasBionicGeneGlint: true,
        phaseOffset: 0.4,
      };
      drawCrossDlcSynergyAura25d(legDual.ctx, legInput, TILE_SIZE, 5.2, false, false);
      drawCrossDlcSynergyAura25d(legDualB.ctx, legInput, TILE_SIZE, 5.2, false, false);
      check(
        legDual.ops.length > 35 && legDual.ops.join('|') === legDualB.ops.join('|'),
        `Elite Legendary + Bionic/Gene colonist aura renders deterministically (${legDual.ops.length} ops)`
      );
      check(
        legDual.strokeStyles.has('#fde047') &&
          legDual.strokeStyles.has('#d97706') &&
          legDual.fillStyles.has('#fef08a'),
        'Elite Legendary colonist aura paints forged-gold armor shimmer & specular star glints'
      );
      check(
        legDual.strokeStyles.has('#10b981') &&
          legDual.strokeStyles.has('#22d3ee') &&
          legDual.fillStyles.has('#34d399') &&
          legDual.fillStyles.has('#67e8f9'),
        'Elite Bionic/Gene colonist aura paints subtle emerald-cyan kinetic glint arcs & nodes'
      );
      check(
        legDual.gradientCount > 0 &&
          legDual.shadowBlurMax === 0 &&
          legDual.nanCount === 0 &&
          legDual.saveCount === legDual.restoreCount &&
          hasNoGuardedHex(legDual),
        'Elite colonist aura maintains 0 shadowBlur, 0 NaN, balanced save/restore & 0 guarded hexes'
      );

      // Armor-only vs Bionic/Gene-only vs Masterwork differentiation
      const armorOnly = createRecordingCanvas(800, 600);
      drawCrossDlcSynergyAura25d(
        armorOnly.ctx,
        { px: 320, py: 240, hasForgedGoldArmor: true, isLegendary: false, hasBionicGeneGlint: false },
        TILE_SIZE,
        5.2,
        false,
        false
      );
      const bionicOnly = createRecordingCanvas(800, 600);
      drawCrossDlcSynergyAura25d(
        bionicOnly.ctx,
        { px: 320, py: 240, hasForgedGoldArmor: false, isLegendary: false, hasBionicGeneGlint: true },
        TILE_SIZE,
        5.2,
        false,
        false
      );
      check(
        armorOnly.strokeStyles.has('#fbbf24') && !armorOnly.strokeStyles.has('#10b981'),
        'Masterwork armor-only aura emits forged-gold shimmer without emerald-cyan bionic arcs'
      );
      check(
        bionicOnly.strokeStyles.has('#10b981') &&
          bionicOnly.strokeStyles.has('#22d3ee') &&
          !bionicOnly.strokeStyles.has('#fbbf24'),
        'Bionic/Gene-only aura emits emerald-cyan kinetic glint without forged-gold shimmer'
      );

      // 3b. Harmonic Golden-Violet Void-Relic Consecration Arc (Void Monolith <-> Altar Sanctuary)
      const wardArcA = createRecordingCanvas(800, 600);
      const wardArcB = createRecordingCanvas(800, 600);
      const activeWard = {
        active: true,
        remainingDays: 4,
        intensity: 0.9,
        monolithTileX: 9.5,
        monolithTileY: 11.5,
        altarTileX: 18.5,
        altarTileY: 15.5,
        phase: 0.8,
      };
      drawCrossDlcSynergyAura25d(wardArcA.ctx, { voidRelicWard: activeWard }, TILE_SIZE, 9.1, false, false);
      drawCrossDlcSynergyAura25d(wardArcB.ctx, { voidRelicWard: activeWard }, TILE_SIZE, 9.1, false, false);
      check(
        wardArcA.ops.length > 30 &&
          wardArcA.ops.join('|') === wardArcB.ops.join('|') &&
          wardArcA.quadraticCurveCount >= 3,
        `Harmonic Void-Relic Consecration arc spans Monolith <-> Altar Sanctuary with braided Bezier splines (${wardArcA.ops.length} ops)`
      );
      check(
        wardArcA.strokeStyles.has('#a855f7') &&
          wardArcA.strokeStyles.has('#c084fc') &&
          wardArcA.strokeStyles.has('#fbbf24') &&
          wardArcA.fillStyles.has('#fde047') &&
          wardArcA.fillStyles.has('#e879f9'),
        'Void-Relic Consecration arc paints golden-violet ward rings, braided splines & traveling harmonic motes'
      );
      check(
        wardArcA.gradientCount > 0 &&
          wardArcA.shadowBlurMax === 0 &&
          wardArcA.nanCount === 0 &&
          wardArcA.saveCount === wardArcA.restoreCount &&
          hasNoGuardedHex(wardArcA),
        'Void-Relic Consecration arc has 0 shadowBlur, 0 NaN, balanced save/restore & 0 guarded hexes'
      );

      // Inactive ward emits strictly 0 ops
      const inactiveWardRec = createRecordingCanvas(800, 600);
      drawCrossDlcSynergyAura25d(
        inactiveWardRec.ctx,
        { voidRelicWard: { ...activeWard, active: false } },
        TILE_SIZE,
        9.1,
        false,
        false
      );
      check(
        inactiveWardRec.ops.length === 0 && inactiveWardRec.saveCount === 0,
        'Inactive Void-Relic Consecration ward emits strictly 0 ops'
      );

      // Synergy aura lowPerf (0 gradients / 0 shadowBlur) & reducedMotion static parity
      const auraLp = createRecordingCanvas(800, 600);
      drawCrossDlcSynergyAura25d(
        auraLp.ctx,
        { ...legInput, voidRelicWard: activeWard },
        TILE_SIZE,
        9.1,
        true,
        false
      );
      check(
        auraLp.gradientCount === 0 &&
          auraLp.shadowBlurMax === 0 &&
          auraLp.ops.length > 35 &&
          auraLp.nanCount === 0 &&
          auraLp.saveCount === auraLp.restoreCount &&
          hasNoGuardedHex(auraLp),
        'Cross-DLC Synergy Auras lowPerf emits 0 gradients & 0 shadowBlur'
      );

      const auraRm1 = createRecordingCanvas(800, 600);
      const auraRm2 = createRecordingCanvas(800, 600);
      drawCrossDlcSynergyAura25d(auraRm1.ctx, { ...legInput, voidRelicWard: activeWard }, TILE_SIZE, 1.0, false, true);
      drawCrossDlcSynergyAura25d(auraRm2.ctx, { ...legInput, voidRelicWard: activeWard }, TILE_SIZE, 77.7, false, true);
      check(
        auraRm1.ops.join('|') === auraRm2.ops.join('|') && auraRm1.nanCount === 0,
        'Cross-DLC Synergy Auras reducedMotion achieves bit-exact static parity'
      );
    }

    // =========================================================================
    // 4. Zoom-Gated & HUD-Clamped Sim Ambition Debate Crests (`390x844` & `844x390`)
    // =========================================================================
    {
      // 4a. Strict Zoom Gate (`zoom >= 0.7`)
      for (const lowZoom of [0.3, 0.55, 0.69]) {
        const zRec = createRecordingCanvas(390, 844);
        const res = drawSimAmbitionCrest25d(
          zRec.ctx,
          { crestIcon: 'crown', screenX: 200, screenY: 500, stage: 'fulfilled' },
          { viewportW: 390, viewportH: 844, zoom: lowZoom }
        );
        check(
          res === null && zRec.ops.length === 0 && zRec.saveCount === 0,
          `Sim Ambition Crest strictly zoom-gated off at zoom=${lowZoom} (0 ops)`
        );
      }

      const zOkRec = createRecordingCanvas(390, 844);
      const zOk = drawSimAmbitionCrest25d(
        zOkRec.ctx,
        { crestIcon: 'crown', screenX: 200, screenY: 500, stage: 'fulfilled' },
        { viewportW: 390, viewportH: 844, zoom: 0.7 }
      );
      check(
        zOk !== null && zOkRec.ops.length > 10 && zOkRec.nanCount === 0 && zOkRec.saveCount === zOkRec.restoreCount,
        'Sim Ambition Crest activates cleanly at exact threshold zoom=0.7'
      );

      // 4b. All 5 Crest Icons (anvil/compass/crown/star/scroll) + Debate Stances produce distinct artwork
      const allIcons: Wave67SimCrestIcon[] = ['anvil', 'compass', 'crown', 'star', 'scroll'];
      const iconSigs = new Set<string>();
      for (const icon of allIcons) {
        const rec = createRecordingCanvas(844, 390);
        const placed = drawSimAmbitionCrest25d(
          rec.ctx,
          {
            crestIcon: icon,
            screenX: 480,
            screenY: 200,
            stage: icon === 'scroll' ? null : 'fulfilled',
            isDebateSpeaker: icon === 'scroll',
            debateStance: icon === 'scroll' ? 'endorse' : 'neutral',
          },
          { viewportW: 844, viewportH: 390, zoom: 1.0, timeSec: 4.0 }
        );
        check(
          placed !== null &&
            rec.ops.length > 10 &&
            rec.shadowBlurMax === 0 &&
            rec.nanCount === 0 &&
            rec.saveCount === rec.restoreCount &&
            hasNoGuardedHex(rec),
          `Sim Ambition Crest icon '${icon}' renders cleanly with 0 NaN, 0 shadowBlur & guarded-hex compliance`
        );
        iconSigs.add(rec.ops.join('|'));
      }
      check(iconSigs.size === 5, 'All 5 Sim Ambition / Debate crest icons produce 5 distinct icon silhouettes');

      // All 8 Life Goals map cleanly through extractor to valid icons
      const all8State = makeBaseState(670408);
      const all8Goals: Wave67SimLifeGoalId[] = [
        'master_architect',
        'grand_artisan',
        'imperial_diplomat',
        'biotech_pioneer',
        'void_scholar',
        'frontier_marshal',
        'dynasty_founder',
        'star_voyager',
      ];
      (all8State as unknown as Record<string, unknown>).wave67FreeSimMinds = {
        minds: all8Goals.map((g, idx) => ({
          id: `col_goal_${idx}_0000000000000000000`,
          name: `Sim${idx}`,
          lifeGoalId: g,
          stage: idx % 2 === 0 ? 'luminary' : 'fulfilled',
          x: 10 + idx,
          y: 12,
        })),
      };
      const all8Vis = extractWave67SynergyBossVisualState(all8State);
      const extractedIcons = new Set((all8Vis?.simCrests ?? []).map((c) => c.crestIcon));
      check(
        all8Vis !== null &&
          all8Vis.simCrests.length === 8 &&
          extractedIcons.has('anvil') &&
          extractedIcons.has('compass') &&
          extractedIcons.has('crown') &&
          extractedIcons.has('star') &&
          extractedIcons.has('scroll'),
        'All 8 Sim Life Goals (master_architect..star_voyager) extract cleanly covering all 5 crest icons'
      );

      // Debate stance border colors: endorse (#10b981), question (#f59e0b), oppose (#f97316)
      const stEndorse = createRecordingCanvas(844, 390);
      const stQuestion = createRecordingCanvas(844, 390);
      const stOppose = createRecordingCanvas(844, 390);
      drawSimAmbitionCrest25d(
        stEndorse.ctx,
        { crestIcon: 'scroll', screenX: 480, screenY: 200, isDebateSpeaker: true, debateStance: 'endorse' },
        { viewportW: 844, viewportH: 390, zoom: 1.0 }
      );
      drawSimAmbitionCrest25d(
        stQuestion.ctx,
        { crestIcon: 'scroll', screenX: 480, screenY: 200, isDebateSpeaker: true, debateStance: 'question' },
        { viewportW: 844, viewportH: 390, zoom: 1.0 }
      );
      drawSimAmbitionCrest25d(
        stOppose.ctx,
        { crestIcon: 'scroll', screenX: 480, screenY: 200, isDebateSpeaker: true, debateStance: 'oppose' },
        { viewportW: 844, viewportH: 390, zoom: 1.0 }
      );
      check(stEndorse.strokeStyles.has('#10b981'), 'Debate stance endorse tints crest rim emerald (#10b981)');
      check(stQuestion.strokeStyles.has('#f59e0b'), 'Debate stance question tints crest rim amber (#f59e0b)');
      check(stOppose.strokeStyles.has('#f97316'), 'Debate stance oppose tints crest rim coral-orange (#f97316)');

      // 4c. STRICT HUD CLAMPING AT 390x844 (MOBILE PORTRAIT — per-zone assertions for both calm & hostiles active)
      const portraitPlansRect = { left: 6, right: 62, top: 350, bottom: 396 };
      const portraitWatchRect = { left: 6, right: 62, top: 402, bottom: 448 };
      const portraitTopCardsRect = { left: 0, right: 390, top: 0, bottom: 318 };
      const portraitHostilesRect = { left: 0, right: 390, top: 0, bottom: 372 };
      const portraitRightButtonsRect = { left: 336, right: 390, top: 0, bottom: 844 };
      const portraitBottomDockRect = { left: 0, right: 390, top: 726, bottom: 844 };
      const portraitMm = getMinimapRect(390, 844);
      const portraitMmRect = {
        left: portraitMm.mx,
        right: portraitMm.mx + portraitMm.mw,
        top: portraitMm.my,
        bottom: portraitMm.my + portraitMm.mh,
      };

      const portraitProbes: ReadonlyArray<readonly [number, number, string]> = [
        [20, 20, 'top-left bar'],
        [180, 140, 'Lina/Bram/Dax portrait row'],
        [195, 310, 'bottom of Lina/Bram/Dax cards'],
        [195, 360, 'Hostiles badge band'],
        [28, 372, 'Plans button'],
        [34, 424, 'Watch button'],
        [365, 500, 'right Zoom/Center buttons'],
        [195, 780, 'Bottom Dock center'],
        [320, 725, 'Bottom-right Minimap corner'],
        [200, 520, 'open center playfield'],
      ];

      for (const hasHostiles of [false, true]) {
        for (const [sx, sy, zoneName] of portraitProbes) {
          const rec = createRecordingCanvas(390, 844);
          const placed = drawSimAmbitionCrest25d(
            rec.ctx,
            { crestIcon: 'anvil', screenX: sx, screenY: sy, isDebateSpeaker: true },
            { viewportW: 390, viewportH: 844, zoom: 1.0, hasHostiles, showMinimap: true }
          );
          const ok =
            placed !== null &&
            assertCrestStrictlyInsideHudSafeRect(placed, 390, 844, hasHostiles) &&
            !rectsOverlap(placed, portraitTopCardsRect) &&
            (!hasHostiles || !rectsOverlap(placed, portraitHostilesRect)) &&
            !rectsOverlap(placed, portraitPlansRect) &&
            !rectsOverlap(placed, portraitWatchRect) &&
            !rectsOverlap(placed, portraitRightButtonsRect) &&
            !rectsOverlap(placed, portraitBottomDockRect) &&
            !rectsOverlap(placed, portraitMmRect);
          check(
            ok,
            `390x844 Portrait (hostiles=${hasHostiles}) probe '${zoneName}' (${sx},${sy}) strictly inside HUD safeRect with ZERO overlap`
          );
        }
      }

      // 4d. STRICT HUD CLAMPING AT 844x390 (MOBILE LANDSCAPE — per-zone assertions for both calm & hostiles active)
      const landscapeTopBarRect = { left: 0, right: 844, top: 0, bottom: 104 };
      const landscapeLeftCardsRect = { left: 0, right: 206, top: 0, bottom: 390 };
      const landscapeRightRailRect = { left: 786, right: 844, top: 0, bottom: 390 };
      const landscapeBottomDockRect = { left: 0, right: 844, top: 306, bottom: 390 };
      const landscapeMm = getMinimapRect(844, 390);
      const landscapeMmRect = {
        left: landscapeMm.mx,
        right: landscapeMm.mx + landscapeMm.mw,
        top: landscapeMm.my,
        bottom: landscapeMm.my + landscapeMm.mh,
      };

      const landscapeProbes: ReadonlyArray<readonly [number, number, string]> = [
        [20, 20, 'top-left bar + Lina card'],
        [100, 180, 'left Bram portrait card'],
        [195, 250, 'left Dax portrait card'],
        [420, 40, 'top resource bar'],
        [810, 190, 'right controls rail'],
        [420, 355, 'Bottom Dock'],
        [750, 290, 'Minimap corner'],
        [480, 200, 'open playfield center'],
      ];

      for (const hasHostiles of [false, true]) {
        for (const [sx, sy, zoneName] of landscapeProbes) {
          const rec = createRecordingCanvas(844, 390);
          const placed = drawSimAmbitionCrest25d(
            rec.ctx,
            { crestIcon: 'compass', screenX: sx, screenY: sy, stage: 'luminary' },
            { viewportW: 844, viewportH: 390, zoom: 1.0, hasHostiles, showMinimap: true }
          );
          const ok =
            placed !== null &&
            assertCrestStrictlyInsideHudSafeRect(placed, 844, 390, hasHostiles) &&
            !rectsOverlap(placed, landscapeTopBarRect) &&
            !rectsOverlap(placed, landscapeLeftCardsRect) &&
            !rectsOverlap(placed, landscapeRightRailRect) &&
            !rectsOverlap(placed, landscapeBottomDockRect) &&
            !rectsOverlap(placed, landscapeMmRect);
          check(
            ok,
            `844x390 Landscape (hostiles=${hasHostiles}) probe '${zoneName}' (${sx},${sy}) strictly inside HUD safeRect with ZERO overlap`
          );
        }
      }

      // 4e. Multi-crest crowd clamping near Plans/Watch (390x844) & Lina/Bram/Dax (844x390) avoids self-overlap too!
      const occupiedPortrait: SpeechBubbleRect[] = [];
      const placedPortraitCrowd: Wave67PlacedSimCrest[] = [];
      for (let i = 0; i < 5; i++) {
        const p = computeWave67SimCrestPlacement(25 + i * 2, 380 + i * 2, {
          viewportW: 390,
          viewportH: 844,
          zoom: 1.0,
          hasHostiles: false,
          occupied: occupiedPortrait,
          icon: allIcons[i],
        });
        if (p) {
          placedPortraitCrowd.push(p);
          occupiedPortrait.push(p.reservedRect);
        }
      }
      let crowdNonOverlapping = placedPortraitCrowd.length === 5;
      for (let i = 0; i < placedPortraitCrowd.length; i++) {
        if (!assertCrestStrictlyInsideHudSafeRect(placedPortraitCrowd[i], 390, 844, false)) {
          crowdNonOverlapping = false;
        }
        for (let j = i + 1; j < placedPortraitCrowd.length; j++) {
          if (rectsOverlap(placedPortraitCrowd[i], placedPortraitCrowd[j])) {
            crowdNonOverlapping = false;
          }
        }
      }
      check(
        crowdNonOverlapping,
        '5 clustered debating colonists near Plans/Watch (390x844) resolve to 5 non-overlapping HUD-safe crest slots'
      );

      // World-space inverse projection check (zoom=1.25): translate(drawWorldX, drawWorldY) projects to exact HUD-clamped (cx, cy)
      const wsRec = createRecordingCanvas(390, 844);
      const wsPlaced = drawSimAmbitionCrest25d(
        wsRec.ctx,
        { crestIcon: 'crown', tileX: 11, tileY: 12, stage: 'fulfilled' },
        {
          viewportW: 390,
          viewportH: 844,
          zoom: 1.25,
          camX: 14 * TILE_SIZE,
          camY: 14 * TILE_SIZE,
          inWorldSpace: true,
        }
      );
      check(
        wsPlaced !== null &&
          assertCrestStrictlyInsideHudSafeRect(wsPlaced, 390, 844, false) &&
          wsRec.ops.some((op) => op.startsWith('scale(0.800,0.800)')),
        'inWorldSpace=true applies inverse 1/zoom scale & projects strictly inside 390x844 HUD safeRect'
      );

      // 4f. Crest lowPerf (0 gradients/0 shadowBlur) & reducedMotion parity
      const crestLp = createRecordingCanvas(390, 844);
      drawSimAmbitionCrest25d(
        crestLp.ctx,
        { crestIcon: 'star', screenX: 200, screenY: 500, stage: 'fulfilled', isDebateSpeaker: true },
        { viewportW: 390, viewportH: 844, zoom: 1.0, lowPerf: true, timeSec: 5.0 }
      );
      const crestRm1 = createRecordingCanvas(390, 844);
      const crestRm2 = createRecordingCanvas(390, 844);
      drawSimAmbitionCrest25d(
        crestRm1.ctx,
        { crestIcon: 'star', screenX: 200, screenY: 500, stage: 'fulfilled', isDebateSpeaker: true },
        { viewportW: 390, viewportH: 844, zoom: 1.0, reducedMotion: true, timeSec: 1.0 }
      );
      drawSimAmbitionCrest25d(
        crestRm2.ctx,
        { crestIcon: 'star', screenX: 200, screenY: 500, stage: 'fulfilled', isDebateSpeaker: true },
        { viewportW: 390, viewportH: 844, zoom: 1.0, reducedMotion: true, timeSec: 99.0 }
      );
      check(
        crestLp.gradientCount === 0 &&
          crestLp.shadowBlurMax === 0 &&
          crestLp.ops.length > 8 &&
          crestRm1.ops.join('|') === crestRm2.ops.join('|') &&
          hasNoGuardedHex(crestLp),
        'Sim Ambition Crest honors lowPerf (0 gradients/0 shadowBlur) & reducedMotion static parity'
      );
    }

    // =========================================================================
    // 5. Unified `drawLiveWave67SynergyBossFx` & Full `renderGame` Integration
    // =========================================================================
    {
      const liveState = makeBaseState(670501);
      const cols = liveState.pawns.filter((p) => p.faction === 'colony');
      (liveState as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        crossDlcSynergy: {
          activeBosses: [
            {
              id: 'live-diabolus',
              bossType: 'diabolus_boss',
              hpRatio: 0.8,
              hellfireDoused: false,
              tileX: 20,
              tileY: 12,
            },
            {
              id: 'live-warqueen',
              bossType: 'warqueen_boss',
              hpRatio: 0.7,
              urchinCount: 3,
              tileX: 22,
              tileY: 16,
            },
            {
              id: 'live-apocriton',
              bossType: 'apocriton_boss',
              hpRatio: 0.6,
              empStunned: true,
              tileX: 19,
              tileY: 19,
            },
          ],
          voidRelicWard: {
            active: true,
            remainingDays: 4,
            monolithX: 10.5,
            monolithY: 11.5,
            altarX: 17.5,
            altarY: 14.5,
          },
          eliteColonists: [
            { colonistId: cols[0].id, qualityTier: 'legendary', hasBionics: true },
            { colonistId: cols[1].id, qualityTier: 'masterwork', hasGenes: true },
          ],
        },
        freeSimMinds: {
          minds: [
            { id: cols[0].id, name: cols[0].name, lifeGoalId: 'grand_artisan', stage: 'fulfilled', progress: 100 },
            { id: cols[1].id, name: cols[1].name, lifeGoalId: 'imperial_diplomat', stage: 'luminary', progress: 75 },
          ],
          activeDebateSpeakerIds: [{ speakerId: cols[2].id, stance: 'question' }],
        },
      };

      const snapBefore = JSON.stringify(liveState);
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

      // 5a. Unified live pass determinism, all palettes present, 0 NaN, balanced save/restore
      const liveA = createRecordingCanvas(1200, 900);
      const liveB = createRecordingCanvas(1200, 900);
      drawLiveWave67SynergyBossFx(liveA.ctx, liveState, fullCam, 12.4, false, false, true);
      drawLiveWave67SynergyBossFx(liveB.ctx, liveState, fullCam, 12.4, false, false, true);
      check(
        liveA.ops.length > 300 && liveA.ops.join('|') === liveB.ops.join('|'),
        `drawLiveWave67SynergyBossFx achieves deterministic parity (${liveA.ops.length} ops)`
      );
      check(
        liveA.strokeStyles.has('#991b1b') &&
          liveA.strokeStyles.has('#d97706') &&
          liveA.strokeStyles.has('#38bdf8') &&
          liveA.strokeStyles.has('#a855f7') &&
          liveA.strokeStyles.has('#fbbf24') &&
          liveA.strokeStyles.has('#10b981') &&
          liveA.strokeStyles.has('#22d3ee') &&
          liveA.quadraticCurveCount >= 3,
        'drawLiveWave67SynergyBossFx paints all 3 bosses, Void-Relic arc, elite auras & ambition crests together'
      );
      check(
        liveA.shadowBlurMax === 0 &&
          liveA.nanCount === 0 &&
          liveA.saveCount === liveA.restoreCount &&
          hasNoGuardedHex(liveA),
        'drawLiveWave67SynergyBossFx has 0 shadowBlur, 0 NaN, balanced save/restore & 0 guarded hexes'
      );

      // 5b. Low-zoom (< 0.7) suppresses crests cleanly while still rendering bosses & auras
      const zoomedOutCam = { ...fullCam, zoom: 0.55 };
      const liveZoomOut = createRecordingCanvas(1200, 900);
      drawLiveWave67SynergyBossFx(liveZoomOut.ctx, liveState, zoomedOutCam, 12.4, false, false, true);
      check(
        liveZoomOut.ops.length > 250 &&
          liveZoomOut.ops.length < liveA.ops.length &&
          liveZoomOut.nanCount === 0 &&
          liveZoomOut.saveCount === liveZoomOut.restoreCount,
        `drawLiveWave67SynergyBossFx skips Sim Ambition Crests when zoom < 0.7 (${liveZoomOut.ops.length} < ${liveA.ops.length} ops)`
      );

      // 5c. Unified lowPerf & reducedMotion
      const liveLp = createRecordingCanvas(1200, 900);
      drawLiveWave67SynergyBossFx(liveLp.ctx, liveState, fullCam, 12.4, true, false, true);
      check(
        liveLp.gradientCount === 0 &&
          liveLp.shadowBlurMax === 0 &&
          liveLp.ops.length > 180 &&
          liveLp.ops.length < liveA.ops.length &&
          liveLp.nanCount === 0 &&
          liveLp.saveCount === liveLp.restoreCount &&
          hasNoGuardedHex(liveLp),
        `drawLiveWave67SynergyBossFx lowPerf emits 0 gradients & 0 shadowBlur (${liveLp.ops.length} < ${liveA.ops.length} ops)`
      );

      const liveRm1 = createRecordingCanvas(1200, 900);
      const liveRm2 = createRecordingCanvas(1200, 900);
      drawLiveWave67SynergyBossFx(liveRm1.ctx, liveState, fullCam, 2.5, false, true, true);
      drawLiveWave67SynergyBossFx(liveRm2.ctx, liveState, fullCam, 77.3, false, true, true);
      check(
        liveRm1.ops.join('|') === liveRm2.ops.join('|') && liveRm1.nanCount === 0,
        'drawLiveWave67SynergyBossFx reducedMotion is bit-exact frame-invariant across timestamps'
      );

      // 5d. Camera Culling (off-screen & NaN camera emit strictly 0 ops)
      const offCam = {
        x: -180 * TILE_SIZE,
        y: -180 * TILE_SIZE,
        zoom: 1.0,
        minX: -190,
        maxX: -170,
        minY: -190,
        maxY: -170,
        width: 320,
        height: 240,
      };
      const culledRec = createRecordingCanvas(320, 240);
      drawLiveWave67SynergyBossFx(culledRec.ctx, liveState, offCam, 12.4, false, false, false);
      check(
        culledRec.ops.length === 0 && culledRec.saveCount === 0 && culledRec.restoreCount === 0,
        'Camera frustum culling emits strictly 0 ops when all Wave 67 entities are off-screen'
      );

      const nanCamRec = createRecordingCanvas(320, 240);
      drawLiveWave67SynergyBossFx(
        nanCamRec.ctx,
        liveState,
        { x: Number.NaN, y: 120, zoom: 1.0 },
        5.0,
        false,
        false,
        false
      );
      check(
        nanCamRec.ops.length === 0 && nanCamRec.nanCount === 0 && nanCamRec.saveCount === 0,
        'Non-finite NaN camera emits strictly 0 ops & 0 NaN'
      );

      // 5e. End-to-End full renderGame integration at desktop (960x640), portrait (390x844), and landscape (844x390)
      const rgCam = { x: 17 * TILE_SIZE, y: 15 * TILE_SIZE, zoom: 1.0 };
      for (const [vw, vh, label] of [
        [960, 640, 'Desktop 960x640'],
        [390, 844, 'Portrait 390x844'],
        [844, 390, 'Landscape 844x390'],
      ] as const) {
        const rgA = createRecordingCanvas(vw, vh);
        const rgB = createRecordingCanvas(vw, vh);
        renderGame(rgA.ctx, vw, vh, liveState, rgCam, [], { category: 'select' }, null, false, false, false);
        renderGame(rgB.ctx, vw, vh, liveState, rgCam, [], { category: 'select' }, null, false, false, false);
        check(
          rgA.ops.length > 500 &&
            rgA.ops.join('|') === rgB.ops.join('|') &&
            rgA.nanCount === 0 &&
            rgA.saveCount === rgA.restoreCount &&
            hasNoGuardedHex(rgA),
          `Full renderGame (${label}) with active Wave 67 FX achieves deterministic parity (${rgA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203/Wave 21 clean)`
        );
      }

      check(
        JSON.stringify(liveState) === snapBefore,
        'All Wave 67 live passes & full renderGame executions perform strictly 0 state mutation'
      );

      // 5f. Day-1 clean full renderGame regression check
      const day1Clean = makeBaseState(670509);
      day1Clean.day = 1;
      const day1Before = JSON.stringify(day1Clean);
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
          JSON.stringify(day1Clean) === day1Before,
        'Day-1 clean full renderGame remains deterministic, 0 NaN, balanced save/restore, guarded-hex clean & 0 mutation'
      );
    }
  } finally {
    Math.random = origRandom;
    activeOrigRandomForSetup = null;
  }

  check(
    randomCalls === 0,
    `Strictly 0 Math.random() calls across all Wave 67 render passes (got ${randomCalls})`
  );

  // =========================================================================
  // 6. Static Renderer Source Hygiene Audit (0 RNG, 0 Bridge, 0 Guarded Hexes)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w67Idx = src.indexOf('Wave 67 Track 4: 2.5D Volumetric Mechanoid Bosses');
    const w67Slice = w67Idx >= 0 ? src.slice(w67Idx).toLowerCase() : '';

    check(!src.includes(forbiddenRng), 'src/game/renderer.ts contains 0 occurrences of forbidden Math.random()');
    check(
      !src.includes(forbiddenBridge),
      'src/game/renderer.ts contains 0 occurrences of forbidden liveRuntimeBridge'
    );
    check(
      w67Idx >= 0 &&
        src.includes('export function extractWave67SynergyBossVisualState') &&
        src.includes('export function computeWave67WarUrchinPosition') &&
        src.includes('export function drawMechanoidBoss25d') &&
        src.includes('export function drawCrossDlcSynergyAura25d') &&
        src.includes('export function computeWave67SimCrestPlacement') &&
        src.includes('export function drawSimAmbitionCrest25d') &&
        src.includes('export function drawLiveWave67SynergyBossFx'),
      'All Wave 67 Track 4 pure deterministic 2.5D helpers are exported from src/game/renderer.ts'
    );
    check(
      w67Slice.length > 0 &&
        !w67Slice.includes(SUITE_203_GUARDED_HEXES[0]) &&
        !w67Slice.includes(SUITE_203_GUARDED_HEXES[1]) &&
        !w67Slice.includes(SUITE_203_GUARDED_HEXES[2]) &&
        !w67Slice.includes(WAVE_21_FROST_HEX),
      'Wave 67 Track 4 renderer section contains 0 Suite 203 guarded hexes and 0 Wave 21 frost sentinel hexes'
    );
    check(
      !w67Slice.includes('shadowblur'),
      'Wave 67 Track 4 renderer section sets 0 shadowBlur properties'
    );
    check(
      src.includes('drawLiveWave67SynergyBossFx(') &&
        src.includes('computeSpeechBubbleHudSafeRect('),
      'renderGame invokes drawLiveWave67SynergyBossFx and Sim Ambition Crests clamp via computeSpeechBubbleHudSafeRect'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 67 Track 4 2.5D Volumetric Mechanoid Bosses, Cross-DLC Synergy Auras & HUD-Clamped Sim Ambition Debate Crests: ${assertions}/${assertions} assertions passed (Diabolus Command Strider normal/Hellfire-doused/EMP, Warqueen Siege Carrier + 3 hatch bays + amber strobes + zero-teleport War Urchins <=0.14t/step, Apocriton Psychic Dreadnought + crown fins + Psychic Hate rings + tether filaments + EMP arc ring, forged-gold Masterwork/Legendary armor shimmer & emerald-cyan Bionic/Gene glint, harmonic golden-violet Void-Relic Consecration arc Monolith<->Altar, zoom-gated >=0.7 HUD-clamped Sim Ambition/Debate Crests zero-overlap at 390x844 & 844x390, all rich/compact/wrapped/fallback wire formats, Day-1 zero-op, camera culling, lowPerf 0 gradients/0 shadowBlur, reducedMotion parity, 0 Math.random, 0 NaN, balanced save/restore, 0 mutation, 0 bridge imports, Suite 203/367/371/379/387/391 clean).`
    : `Wave 67 Track 4 2.5D Synergy/Boss FX: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 6).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave67RendererSynergyBossFx') ||
    process.argv[1].includes('w67_renderer_synergy_boss_fx'));

if (isDirectRun) {
  const res = runWave67RendererSynergyBossFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
