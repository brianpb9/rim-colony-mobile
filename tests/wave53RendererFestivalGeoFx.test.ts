import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE53_COALITION_BANNER_THRESHOLD,
  WAVE53_FESTIVAL_BANNER_MAX_ZOOM,
  WAVE53_FESTIVAL_BANNER_MIN_ZOOM,
  WAVE53_FESTIVAL_IDS,
  WAVE53_FESTIVAL_THEMES,
  drawFestivalSpectacle25d,
  drawGeopoliticalCrusadeBanner25d,
  drawGeopoliticalMissionaryStandard25d,
  drawLiveFestivalAndGeoFx,
  renderGame,
  resolveLiveFestivalAndGeoVisualState,
  type Wave53FestivalId,
  type Wave53FestivalVisualTheme,
} from '../src/game/renderer';
import {
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  hostTownFestival,
  serializeLivingTownMemoirs,
} from '../src/game/systems/livingTownMemoirs';
import {
  createRivalGeopoliticsState,
  serializeRivalGeopolitics,
} from '../src/game/systems/rivalGeopolitics';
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

function makeCleanColonyState(day = 1, seed = 530301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Hearthvale Prime',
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
  state.gameTime = 418.5;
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

function attachLivingExpansion(
  state: GameState,
  payload: { townMemoirs?: unknown; rivalGeopolitics?: unknown }
): GameState {
  (state as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
    ...payload,
  };
  return state;
}

interface FestivalTestCase {
  id: Wave53FestivalId;
  visualTheme: Wave53FestivalVisualTheme;
  festivalName: string;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  category: 'seasonal' | 'milestone';
  attendeeCount: number;
}

const FESTIVAL_TEST_CASES: readonly FestivalTestCase[] = [
  {
    id: 'spring_blossom_fair',
    visualTheme: 'blossom_parade',
    festivalName: 'Spring Blossom Fair',
    season: 'spring',
    category: 'seasonal',
    attendeeCount: 9,
  },
  {
    id: 'midsummer_harvest_revel',
    visualTheme: 'harvest_bonfire',
    festivalName: 'Mid-Summer Harvest Revel',
    season: 'summer',
    category: 'seasonal',
    attendeeCount: 11,
  },
  {
    id: 'autumn_lantern_parade',
    visualTheme: 'lantern_procession',
    festivalName: 'Autumn Lantern Parade',
    season: 'autumn',
    category: 'seasonal',
    attendeeCount: 12,
  },
  {
    id: 'winter_hearth_solstice',
    visualTheme: 'solstice_hearth',
    festivalName: 'Winter Hearth Solstice',
    season: 'winter',
    category: 'seasonal',
    attendeeCount: 10,
  },
  {
    id: 'grand_wedding_banquet',
    visualTheme: 'wedding_banquet',
    festivalName: 'Grand Wedding Banquet',
    season: 'spring',
    category: 'milestone',
    attendeeCount: 14,
  },
  {
    id: 'schoolhouse_graduation_feast',
    visualTheme: 'graduation_feast',
    festivalName: 'Schoolhouse Graduation Feast',
    season: 'summer',
    category: 'milestone',
    attendeeCount: 8,
  },
  {
    id: 'alien_tech_exhibition',
    visualTheme: 'xeno_showcase',
    festivalName: 'Alien Tech Exhibition',
    season: 'autumn',
    category: 'milestone',
    attendeeCount: 13,
  },
] as const;

export function runWave53RendererFestivalGeoFxTests(): {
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
  // 1. Strict Zero-Cost No-Op on Day 1, Quiet Days & Malformed Inputs
  // =========================================================================
  {
    const day1 = makeCleanColonyState(1, 530301);
    const snapDay1 = JSON.stringify(day1);
    const resolvedDay1 = resolveLiveFestivalAndGeoVisualState(day1);
    check(
      resolvedDay1 === null,
      'resolveLiveFestivalAndGeoVisualState returns null on bare Day-1 colony'
    );
    check(
      JSON.stringify(day1) === snapDay1,
      'resolveLiveFestivalAndGeoVisualState performs 0 mutation on Day 1'
    );

    const d1Landing = landingOf(day1);
    const cam = { x: d1Landing.x * TILE_SIZE, y: d1Landing.y * TILE_SIZE, zoom: 1.0 };
    const noopRec = createRecordingCanvas();
    drawLiveFestivalAndGeoFx(noopRec.ctx, day1, cam, 14.5, false, false);
    check(
      noopRec.ops.length === 0 && noopRec.saveCount === 0 && noopRec.restoreCount === 0,
      `Day-1 colony emits 0 canvas ops and 0 save/restore (got ops=${noopRec.ops.length}, save=${noopRec.saveCount})`
    );
    check(hasNoSuite203Hex(noopRec), 'Day-1 no-op stays Suite 203 clean');

    // Day 1 with injected festival + geopolitics must STILL return null and emit 0 ops
    const day1Injected = attachLivingExpansion(makeCleanColonyState(1, 530302), {
      townMemoirs: {
        activeFestival: {
          id: 'autumn_lantern_parade',
          visualTheme: 'lantern_procession',
          festivalName: 'Autumn Lantern Parade',
          attendeeCount: 8,
        },
      },
      rivalGeopolitics: {
        activeUltimatums: [{ id: 'ult-1', empireId: 'iron_crown_dominion' }],
        activeCrusadeRaids: [{ id: 'raid-1', empireId: 'iron_crown_dominion', raidStrength: 85 }],
        activeMissionaries: [{ id: 'mis-1', empireId: 'solstice_synod', intensity: 2 }],
        coalitionThreat: 80,
      },
    });
    const d1InjRec = createRecordingCanvas();
    check(
      resolveLiveFestivalAndGeoVisualState(day1Injected) === null,
      'Day-1 guard returns null immediately even if payloads are present'
    );
    drawLiveFestivalAndGeoFx(d1InjRec.ctx, day1Injected, cam, 5.2, false, false);
    check(
      d1InjRec.ops.length === 0 && d1InjRec.saveCount === 0 && d1InjRec.restoreCount === 0,
      'Day-1 guard emits strictly 0 canvas ops & 0 save/restore'
    );

    // Ordinary quiet Day 16 with initialized empty Wave 52 states (compact & full) -> 0 ops
    const emptyTownCore = createLivingTownMemoirsState(5303, 16, 'summer');
    const emptyGeoCore = createRivalGeopoliticsState(5303, 16);
    const quietCompactState = attachLivingExpansion(makeCleanColonyState(16, 530303), {
      townMemoirs: { v: 1, d: 16, p: JSON.parse(serializeLivingTownMemoirs(emptyTownCore)) },
      rivalGeopolitics: { v: 1, d: 16, p: JSON.parse(serializeRivalGeopolitics(emptyGeoCore)) },
    });
    const quietRec = createRecordingCanvas();
    check(
      resolveLiveFestivalAndGeoVisualState(quietCompactState) === null,
      'Ordinary quiet Day-16 colony with empty townMemoirs & rivalGeopolitics resolves to null'
    );
    drawLiveFestivalAndGeoFx(quietRec.ctx, quietCompactState, cam, 8.0, false, false);
    check(
      quietRec.ops.length === 0 && quietRec.saveCount === 0 && quietRec.restoreCount === 0,
      'Ordinary quiet Day-16 colony emits strictly 0 ops & 0 save/restore'
    );

    // Low coalitionThreat (< threshold) with no ultimatums/raids/missionaries stays quiet (0 ops)
    const lowTensionState = attachLivingExpansion(makeCleanColonyState(18, 530304), {
      rivalGeopolitics: {
        activeUltimatums: [],
        activeCrusadeRaids: [],
        activeMissionaries: [],
        coalitionThreat: WAVE53_COALITION_BANNER_THRESHOLD - 15,
      },
    });
    check(
      resolveLiveFestivalAndGeoVisualState(lowTensionState) === null,
      'Low coalitionThreat without ultimatums/raids/missionaries remains quiet (returns null)'
    );

    // Malformed payloads never throw and resolve to null with 0 ops
    const malformedList: readonly unknown[] = [
      '{bad json',
      '',
      99,
      [],
      {},
      { activeFestival: null },
      { activeFestival: 'unknown_festival_xyz' },
      { activeUltimatums: [], activeCrusadeRaids: [], activeMissionaries: [], coalitionThreat: Number.NaN },
    ];
    for (let i = 0; i < malformedList.length; i++) {
      const badSt = attachLivingExpansion(makeCleanColonyState(12, 530305 + i), {
        townMemoirs: malformedList[i],
        rivalGeopolitics: malformedList[i],
      });
      const badRec = createRecordingCanvas();
      check(
        resolveLiveFestivalAndGeoVisualState(badSt) === null,
        `Malformed Wave 53 payload #${i + 1} safely resolves to null`
      );
      drawLiveFestivalAndGeoFx(badRec.ctx, badSt, cam, 3.0, false, false);
      check(
        badRec.ops.length === 0 && badRec.saveCount === 0 && badRec.restoreCount === 0,
        `Malformed Wave 53 payload #${i + 1} emits 0 canvas ops`
      );
    }

    // Day-1 full renderGame remains deterministic, balanced & Suite 203 clean
    const d1A = createRecordingCanvas();
    const d1B = createRecordingCanvas();
    renderGame(d1A.ctx, 960, 640, day1, cam, [], { category: 'select' }, null);
    renderGame(d1B.ctx, 960, 640, day1, cam, [], { category: 'select' }, null);
    check(
      d1A.nanCount === 0 && d1A.saveCount === d1A.restoreCount && hasNoSuite203Hex(d1A),
      'Day-1 full renderGame has 0 NaN, balanced save/restore & 0 Suite 203 hexes'
    );
    check(
      d1A.ops.join('|') === d1B.ops.join('|'),
      'Day-1 full renderGame keeps exact byte-for-byte deterministic parity'
    );
  }

  // =========================================================================
  // 2. Pure Zero-Mutation Resolver Across All 7 Festivals & Geopolitics Shapes
  // =========================================================================
  {
    check(
      WAVE53_FESTIVAL_IDS.length === 7 && WAVE53_FESTIVAL_THEMES.length === 7,
      'WAVE53_FESTIVAL_IDS & WAVE53_FESTIVAL_THEMES export all 7 seasonal & milestone festivals'
    );

    for (const tc of FESTIVAL_TEST_CASES) {
      // (a) Direct livingExpansion.townMemoirs object
      const stDirect = attachLivingExpansion(makeCleanColonyState(12, 530320), {
        townMemoirs: {
          activeFestival: {
            id: tc.id,
            visualTheme: tc.visualTheme,
            festivalName: tc.festivalName,
            attendeeCount: tc.attendeeCount,
          },
        },
      });
      const snapBefore = JSON.stringify(stDirect);
      const visDirect = resolveLiveFestivalAndGeoVisualState(stDirect);
      check(
        JSON.stringify(stDirect) === snapBefore,
        `resolveLiveFestivalAndGeoVisualState (${tc.id}) performs 0 state mutation`
      );
      check(
        visDirect !== null &&
          visDirect.festival !== null &&
          visDirect.festival.festivalId === tc.id &&
          visDirect.festival.visualTheme === tc.visualTheme &&
          visDirect.festival.festivalName === tc.festivalName &&
          !visDirect.festival.festivalName.includes('_') &&
          visDirect.festival.attendeeCount === tc.attendeeCount &&
          visDirect.festival.category === tc.category &&
          visDirect.geopolitics === null,
        `Direct livingExpansion.townMemoirs resolves ${tc.id} -> ${tc.visualTheme} ("${tc.festivalName}", ${tc.attendeeCount} attendees)`
      );

      // (b) Real serialized Wave 52 LivingTownMemoirs compact envelope `{ v: 1, d, p }`
      const core = createLivingTownMemoirsState(5303, 12, tc.season);
      const supplies = createTownFestivalSupplyPool({ meal: 80, wood: 140, silver: 240 });
      const hostRes = hostTownFestival(core, tc.id, supplies, {
        day: 12,
        season: tc.season,
        participants: ['Elena Vance', 'Marcus Hale', 'Sera Lin', 'Toby Reed', 'Nora Pike'],
        colonyPopulation: 6,
      });
      check(hostRes.ok && core.activeFestival !== null, `Wave 52 hostTownFestival succeeds for ${tc.id}`);
      const compactEnvelope = {
        v: 1,
        d: 12,
        p: JSON.parse(serializeLivingTownMemoirs(core)),
      };
      const stCompact = attachLivingExpansion(makeCleanColonyState(12, 530330), {
        townMemoirs: compactEnvelope,
      });
      const visCompact = resolveLiveFestivalAndGeoVisualState(stCompact);
      check(
        visCompact !== null &&
          visCompact.festival !== null &&
          visCompact.festival.festivalId === tc.id &&
          visCompact.festival.visualTheme === tc.visualTheme &&
          visCompact.festival.attendeeCount === 5,
        `Compact serialized Wave 52 envelope resolves ${tc.id} cleanly (${tc.visualTheme})`
      );

      // (c) Theme-only shorthand payload
      const stThemeOnly = attachLivingExpansion(makeCleanColonyState(14, 530340), {
        townMemoirs: {
          activeFestival: tc.visualTheme,
          attendeeCount: tc.attendeeCount,
        },
      });
      const visTheme = resolveLiveFestivalAndGeoVisualState(stThemeOnly);
      check(
        visTheme !== null &&
          visTheme.festival !== null &&
          visTheme.festival.festivalId === tc.id &&
          visTheme.festival.festivalName === tc.festivalName,
        `visualTheme alias "${tc.visualTheme}" normalizes cleanly to ${tc.id}`
      );
    }

    // Milestone anchor grounding: school_desk & xeno_lab
    const stAnchored = makeCleanColonyState(16, 530345);
    const lnd = landingOf(stAnchored);
    stAnchored.tiles[lnd.y - 2][lnd.x + 3].structure = { type: 'school_desk', hp: 100, maxHp: 100 };
    stAnchored.tiles[lnd.y + 3][lnd.x - 4].structure = { type: 'xeno_lab', hp: 200, maxHp: 200 };
    attachLivingExpansion(stAnchored, {
      townMemoirs: { activeFestival: 'schoolhouse_graduation_feast', attendeeCount: 8 },
    });
    const visSchool = resolveLiveFestivalAndGeoVisualState(stAnchored);
    check(
      visSchool?.festival?.anchorX === lnd.x + 3 && visSchool?.festival?.anchorY === lnd.y - 2,
      'Schoolhouse Graduation Feast anchors directly at colony school_desk when present'
    );
    attachLivingExpansion(stAnchored, {
      townMemoirs: { activeFestival: 'alien_tech_exhibition', attendeeCount: 10 },
    });
    const visXeno = resolveLiveFestivalAndGeoVisualState(stAnchored);
    check(
      visXeno?.festival?.anchorX === lnd.x - 4 && visXeno?.festival?.anchorY === lnd.y + 3,
      'Alien Tech Exhibition anchors directly at colony xeno_lab when present'
    );

    // Geopolitics resolver: direct fields, compact Wave 52 envelope & high coalitionThreat
    const stGeoDirect = attachLivingExpansion(makeCleanColonyState(18, 530350), {
      rivalGeopolitics: {
        activeUltimatums: [
          { id: 'ult-1', empireId: 'iron_crown_dominion', empireName: 'Iron Crown Dominion' },
        ],
        activeCrusadeRaids: [
          {
            id: 'raid-1',
            empireId: 'cyber_archon_cult',
            empireName: 'Cyber-Archon Cult',
            raidStrength: 88,
          },
        ],
        activeMissionaries: [
          {
            id: 'mis-1',
            empireId: 'solstice_synod',
            empireName: 'Solstice Synod',
            ethos: 'solstice_orthodox',
            intensity: 2,
          },
        ],
        coalitionThreat: 74,
      },
    });
    const snapGeo = JSON.stringify(stGeoDirect);
    const visGeo = resolveLiveFestivalAndGeoVisualState(stGeoDirect);
    check(JSON.stringify(stGeoDirect) === snapGeo, 'Geopolitics resolver performs 0 state mutation');
    check(
      visGeo !== null &&
        visGeo.festival === null &&
        visGeo.geopolitics !== null &&
        visGeo.geopolitics.activeUltimatumCount === 1 &&
        visGeo.geopolitics.activeCrusadeRaidCount === 1 &&
        visGeo.geopolitics.activeMissionaryCount === 1 &&
        visGeo.geopolitics.coalitionThreat === 74 &&
        visGeo.geopolitics.crusadeBanners.length === 2 &&
        visGeo.geopolitics.crusadeBanners[0].severity === 'raid' &&
        visGeo.geopolitics.crusadeBanners[1].severity === 'ultimatum' &&
        visGeo.geopolitics.missionaryEnvoys.length === 1,
      'Direct rivalGeopolitics resolves Crusade Raid + Ultimatum banners + Missionary Envoy + coalitionThreat'
    );

    // Compact Wave 52 RivalGeopolitics serialized envelope `{ v: 1, d, p }`
    const geoCore = createRivalGeopoliticsState(5303, 20);
    geoCore.coalitionThreat = 68;
    geoCore.activeUltimatums.push({
      id: 'ult-2',
      empireId: 'iron_crown_dominion',
      empireName: 'Iron Crown Dominion',
      ethos: 'iron_martial',
      ethosLabel: 'Iron Martial',
      issuedDay: 19,
      deadlineDay: 22,
      reason: 'Demands tribute to curb your expanding frontier dominion.',
      reasonIndex: 0,
      tributeCost: { silver: 160, steel: 30 },
      summitCost: { silver: 140, meal: 24 },
      projectedRaidStrength: 82,
      projectedRaiderMultiplier: 1.35,
      valorPrestigeOnSurvival: 48,
    });
    geoCore.activeMissionaries.push({
      id: 'mis-2',
      empireId: 'emerald_covenant',
      empireName: 'Emerald Covenant',
      ethos: 'verdant_harmony',
      ethosLabel: 'Verdant Harmony',
      doctrineTheme: 'Verdant Stewardship vs Industrial Extraction',
      themeIndex: 3,
      arrivedDay: 19,
      expiresDay: 23,
      intensity: 2,
      counterCost: { silver: 65, books: 1 },
    });
    const stGeoCompact = attachLivingExpansion(makeCleanColonyState(20, 530352), {
      rivalGeopolitics: { v: 1, d: 20, p: JSON.parse(serializeRivalGeopolitics(geoCore)) },
    });
    const visGeoCompact = resolveLiveFestivalAndGeoVisualState(stGeoCompact);
    check(
      visGeoCompact !== null &&
        visGeoCompact.geopolitics !== null &&
        visGeoCompact.geopolitics.activeUltimatumCount === 1 &&
        visGeoCompact.geopolitics.activeMissionaryCount === 1 &&
        visGeoCompact.geopolitics.coalitionThreat === 68 &&
        visGeoCompact.geopolitics.crusadeBanners.length === 1 &&
        visGeoCompact.geopolitics.missionaryEnvoys.length === 1 &&
        visGeoCompact.geopolitics.missionaryEnvoys[0].ethos === 'verdant_harmony',
      'Compact serialized Wave 52 rivalGeopolitics envelope resolves cleanly with exact ethos & threat'
    );

    // Coalition threat alone (>= threshold) activates coalition Crusade Banner
    const stCoalition = attachLivingExpansion(makeCleanColonyState(21, 530353), {
      rivalGeopolitics: {
        activeUltimatums: [],
        activeCrusadeRaids: [],
        activeMissionaries: [],
        coalitionThreat: WAVE53_COALITION_BANNER_THRESHOLD + 12,
      },
    });
    const visCoal = resolveLiveFestivalAndGeoVisualState(stCoalition);
    check(
      visCoal !== null &&
        visCoal.geopolitics !== null &&
        visCoal.geopolitics.crusadeBanners.length === 1 &&
        visCoal.geopolitics.crusadeBanners[0].severity === 'coalition',
      'High coalitionThreat (>= 60) resolves perimeter coalition war-standard banner'
    );
  }

  // =========================================================================
  // 3. Standalone 2.5D Centerpieces: All 7 Festivals + Crusade & Missionary FX
  // =========================================================================
  {
    const festOpsSigs: string[] = [];
    const festPaletteSigs: string[] = [];

    for (const tc of FESTIVAL_TEST_CASES) {
      const recA = createRecordingCanvas();
      const recB = createRecordingCanvas();
      const recAnim = createRecordingCanvas();
      const recLow = createRecordingCanvas();
      const recRm1 = createRecordingCanvas();
      const recRm2 = createRecordingCanvas();
      const recNan = createRecordingCanvas();

      drawFestivalSpectacle25d(recA.ctx, 260, 220, {
        festivalId: tc.id,
        timeSec: 1.6,
        phaseOffset: 0.35,
      });
      drawFestivalSpectacle25d(recB.ctx, 260, 220, {
        visualTheme: tc.visualTheme,
        timeSec: 1.6,
        phaseOffset: 0.35,
      });
      drawFestivalSpectacle25d(recAnim.ctx, 260, 220, {
        festivalId: tc.id,
        timeSec: 6.2,
        phaseOffset: 0.35,
      });
      drawFestivalSpectacle25d(recLow.ctx, 260, 220, {
        festivalId: tc.id,
        timeSec: 1.6,
        phaseOffset: 0.35,
        lowPerf: true,
      });
      drawFestivalSpectacle25d(recRm1.ctx, 260, 220, {
        festivalId: tc.id,
        timeSec: 1.2,
        reducedMotion: true,
      });
      drawFestivalSpectacle25d(recRm2.ctx, 260, 220, {
        festivalId: tc.id,
        timeSec: 34.7,
        reducedMotion: true,
      });
      drawFestivalSpectacle25d(recNan.ctx, Number.NaN, Number.POSITIVE_INFINITY, {
        festivalId: tc.id,
      });

      check(
        recA.ops.length >= 40 &&
          recA.nanCount === 0 &&
          recA.saveCount === recA.restoreCount &&
          recA.saveCount >= 1 &&
          recA.ellipses >= 1 &&
          hasNoSuite203Hex(recA),
        `Festival (${tc.festivalName}) renders rich 2.5D volumetric centerpiece + drop shadow (${recA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203 clean)`
      );
      check(
        recA.ops.join('|') === recB.ops.join('|'),
        `Festival (${tc.festivalName}) festivalId & visualTheme produce identical deterministic stream`
      );
      check(
        recA.ops.join('|') !== recAnim.ops.join('|'),
        `Festival (${tc.festivalName}) animates smoothly across frames`
      );
      check(
        recLow.ops.length < recA.ops.length &&
          recLow.radialGradients === 0 &&
          recLow.linearGradients === 0 &&
          recLow.nanCount === 0 &&
          recLow.saveCount === recLow.restoreCount,
        `Festival (${tc.festivalName}) lowPerf emits 0 gradients & fewer ops (${recLow.ops.length} < ${recA.ops.length})`
      );
      check(
        recRm1.ops.join('|') === recRm2.ops.join('|'),
        `Festival (${tc.festivalName}) reducedMotion is strictly frame-invariant`
      );
      check(
        recNan.ops.length === 0 && recNan.nanCount === 0 && recNan.saveCount === recNan.restoreCount,
        `Festival (${tc.festivalName}) guards non-finite coords with 0 ops`
      );

      // Theme-specific signature art assertions
      if (tc.id === 'spring_blossom_fair') {
        check(
          recA.fillStyles.has('#f472b6') &&
            recA.fillStyles.has('#f9a8d4') &&
            recA.fillStyles.has('#fffbeb') &&
            recA.strokeStyles.has('#16a34a') &&
            recA.quadraticCurves >= 4,
          'Spring Blossom Fair draws sakura/ivory floral rosettes & curved leafy ribbon arch'
        );
      } else if (tc.id === 'midsummer_harvest_revel') {
        check(
          recA.fillStyles.has('#f59e0b') &&
            recA.fillStyles.has('#fbbf24') &&
            recA.fillStyles.has('#fde047') &&
            recA.fillStyles.has('#c2410c') &&
            recA.quadraticCurves >= 5,
          'Mid-Summer Harvest Revel draws golden garland pennants & twin harvest fire-braziers'
        );
      } else if (tc.id === 'autumn_lantern_parade') {
        check(
          recA.fillStyles.has('#d97706') &&
            recA.fillStyles.has('#fbbf24') &&
            recA.fillStyles.has('#fffbeb') &&
            recA.radialGradients >= 3,
          'Autumn Lantern Parade draws glowing warm amber/gold paper sky-lanterns with soft halos'
        );
      } else if (tc.id === 'winter_hearth_solstice') {
        check(
          recA.fillStyles.has('#f59e0b') &&
            recA.fillStyles.has('#fde68a') &&
            recA.fillStyles.has('#e0f2fe') &&
            recA.fillStyles.has('#0f766e'),
          'Winter Hearth Solstice draws frosted evergreens & warm solstice hearth-lantern glow'
        );
      } else if (tc.id === 'grand_wedding_banquet') {
        check(
          recA.fillStyles.has('#fffbeb') &&
            recA.fillStyles.has('#fb7185') &&
            recA.strokeStyles.has('#fbbf24') &&
            recA.strokeStyles.has('#fde047'),
          'Grand Wedding Banquet draws floral ivory canopy pavilion & twin golden wedding rings'
        );
      } else if (tc.id === 'schoolhouse_graduation_feast') {
        check(
          recA.fillStyles.has('#0284c7') &&
            recA.fillStyles.has('#1e293b') &&
            recA.strokeStyles.has('#fbbf24') &&
            recA.fillStyles.has('#fef3c7'),
          'Schoolhouse Graduation Feast draws scholar mortarboard cap, diploma scroll & twin banners'
        );
      } else {
        check(
          recA.fillStyles.has('#06b6d4') &&
            recA.fillStyles.has('#22d3ee') &&
            recA.fillStyles.has('#a5f3fc') &&
            recA.strokeStyles.has('#c084fc') &&
            recA.ellipses >= 5,
          'Alien Tech Exhibition draws holographic cyan exhibition prism & tilted telemetry ring'
        );
      }

      festOpsSigs.push(recA.ops.join('|'));
      festPaletteSigs.push([...recA.fillStyles, ...recA.strokeStyles].sort().join(','));
    }

    check(new Set(festOpsSigs).size === 7, 'All 7 festival themes have distinct 2.5D geometry signatures');
    check(new Set(festPaletteSigs).size === 7, 'All 7 festival themes have distinct color palette signatures');

    // Crusade War-Standard Banner (Ultimatum vs Raid, safe bronze/terracotta hexes only!)
    const ultA = createRecordingCanvas();
    const ultB = createRecordingCanvas();
    const ultAnim = createRecordingCanvas();
    const ultLow = createRecordingCanvas();
    const ultRm1 = createRecordingCanvas();
    const ultRm2 = createRecordingCanvas();
    const raidA = createRecordingCanvas();
    const raidLow = createRecordingCanvas();
    const bannerNan = createRecordingCanvas();

    drawGeopoliticalCrusadeBanner25d(ultA.ctx, 300, 180, { severity: 'ultimatum', timeSec: 1.4 });
    drawGeopoliticalCrusadeBanner25d(ultB.ctx, 300, 180, { severity: 'ultimatum', timeSec: 1.4 });
    drawGeopoliticalCrusadeBanner25d(ultAnim.ctx, 300, 180, { severity: 'ultimatum', timeSec: 4.9 });
    drawGeopoliticalCrusadeBanner25d(ultLow.ctx, 300, 180, { severity: 'ultimatum', timeSec: 1.4, lowPerf: true });
    drawGeopoliticalCrusadeBanner25d(ultRm1.ctx, 300, 180, { severity: 'ultimatum', timeSec: 1.0, reducedMotion: true });
    drawGeopoliticalCrusadeBanner25d(ultRm2.ctx, 300, 180, { severity: 'ultimatum', timeSec: 22.0, reducedMotion: true });
    drawGeopoliticalCrusadeBanner25d(raidA.ctx, 300, 180, { severity: 'raid', timeSec: 1.4 });
    drawGeopoliticalCrusadeBanner25d(raidLow.ctx, 300, 180, { severity: 'raid', timeSec: 1.4, lowPerf: true });
    drawGeopoliticalCrusadeBanner25d(bannerNan.ctx, Number.NaN, 180, { severity: 'raid' });

    check(
      ultA.fillStyles.has('#9a3412') &&
        ultA.fillStyles.has('#b45309') &&
        ultA.fillStyles.has('#c2410c') &&
        ultA.fillStyles.has('#7c2d12') &&
        ultA.fillStyles.has('#f59e0b') &&
        hasNoSuite203Hex(ultA) &&
        ultA.nanCount === 0 &&
        ultA.saveCount === ultA.restoreCount &&
        ultA.quadraticCurves >= 2,
      'Crusade Banner uses safe hammered-bronze/terracotta palette (#9a3412, #b45309, #c2410c, #7c2d12, #f59e0b) with 0 Suite 203 hexes'
    );
    check(ultA.ops.join('|') === ultB.ops.join('|'), 'Crusade Banner maintains exact deterministic parity');
    check(ultA.ops.join('|') !== ultAnim.ops.join('|'), 'Crusade Banner pennant flutters smoothly across frames');
    check(
      raidA.ops.length > ultA.ops.length && hasNoSuite203Hex(raidA),
      `Crusade Raid Banner adds battle warning ring & embers above ultimatum (${raidA.ops.length} > ${ultA.ops.length})`
    );
    check(
      ultLow.ops.length < ultA.ops.length &&
        ultLow.radialGradients === 0 &&
        raidLow.ops.length < raidA.ops.length &&
        raidLow.radialGradients === 0,
      'Crusade Banner lowPerf emits 0 gradients & fewer ops'
    );
    check(ultRm1.ops.join('|') === ultRm2.ops.join('|'), 'Crusade Banner reducedMotion is strictly frame-invariant');
    check(bannerNan.ops.length === 0 && bannerNan.nanCount === 0, 'Crusade Banner guards NaN coordinates');

    // Missionary Envoy Lantern Standard
    const misA = createRecordingCanvas();
    const misB = createRecordingCanvas();
    const misAnim = createRecordingCanvas();
    const misLow = createRecordingCanvas();
    const misRm1 = createRecordingCanvas();
    const misRm2 = createRecordingCanvas();
    const misVerdant = createRecordingCanvas();
    const misNan = createRecordingCanvas();

    drawGeopoliticalMissionaryStandard25d(misA.ctx, 180, 260, { ethos: 'solstice_orthodox', timeSec: 1.8 });
    drawGeopoliticalMissionaryStandard25d(misB.ctx, 180, 260, { ethos: 'solstice_orthodox', timeSec: 1.8 });
    drawGeopoliticalMissionaryStandard25d(misAnim.ctx, 180, 260, { ethos: 'solstice_orthodox', timeSec: 5.3 });
    drawGeopoliticalMissionaryStandard25d(misLow.ctx, 180, 260, { ethos: 'solstice_orthodox', timeSec: 1.8, lowPerf: true });
    drawGeopoliticalMissionaryStandard25d(misRm1.ctx, 180, 260, { ethos: 'solstice_orthodox', timeSec: 0.9, reducedMotion: true });
    drawGeopoliticalMissionaryStandard25d(misRm2.ctx, 180, 260, { ethos: 'solstice_orthodox', timeSec: 19.5, reducedMotion: true });
    drawGeopoliticalMissionaryStandard25d(misVerdant.ctx, 180, 260, { ethos: 'verdant_harmony', timeSec: 1.8 });
    drawGeopoliticalMissionaryStandard25d(misNan.ctx, 180, Number.NaN, { ethos: 'cyber_singularity' });

    check(
      misA.ops.length >= 35 &&
        misA.fillStyles.has('#0d9488') &&
        misA.fillStyles.has('#fbbf24') &&
        misA.fillStyles.has('#fffbeb') &&
        misA.radialGradients >= 1 &&
        hasNoSuite203Hex(misA) &&
        misA.nanCount === 0 &&
        misA.saveCount === misA.restoreCount,
      'Missionary Envoy Standard draws glowing lantern, shepherd-crook staff & teal-gold ribbon with 0 Suite 203 hexes'
    );
    check(misA.ops.join('|') === misB.ops.join('|'), 'Missionary Envoy Standard keeps exact deterministic parity');
    check(misA.ops.join('|') !== misAnim.ops.join('|'), 'Missionary Envoy Standard sways & glows smoothly across frames');
    check(
      misVerdant.fillStyles.has('#34d399') && misVerdant.ops.join('|') !== misA.ops.join('|'),
      'Missionary Envoy Standard reflects ethos lantern color cleanly'
    );
    check(
      misLow.ops.length < misA.ops.length && misLow.radialGradients === 0 && misLow.linearGradients === 0,
      `Missionary Envoy Standard lowPerf emits 0 gradients & trims ops (${misLow.ops.length} < ${misA.ops.length})`
    );
    check(misRm1.ops.join('|') === misRm2.ops.join('|'), 'Missionary Envoy Standard reducedMotion is frame-invariant');
    check(misNan.ops.length === 0 && misNan.nanCount === 0, 'Missionary Envoy Standard guards NaN coordinates');
  }

  // =========================================================================
  // 4. Full drawLiveFestivalAndGeoFx: All 7 Themes, Camera Culling & Zoom Gate
  // =========================================================================
  {
    const liveFestivalSigs: string[] = [];
    for (const tc of FESTIVAL_TEST_CASES) {
      const st = attachLivingExpansion(makeCleanColonyState(14, 530360), {
        townMemoirs: {
          activeFestival: {
            id: tc.id,
            visualTheme: tc.visualTheme,
            festivalName: tc.festivalName,
            attendeeCount: tc.attendeeCount,
          },
        },
      });
      const lnd = landingOf(st);
      const cam = { x: lnd.x * TILE_SIZE, y: lnd.y * TILE_SIZE, zoom: 1.0 };

      const recA = createRecordingCanvas();
      const recB = createRecordingCanvas();
      const recAnim = createRecordingCanvas();
      const recLow = createRecordingCanvas();
      const recRm1 = createRecordingCanvas();
      const recRm2 = createRecordingCanvas();

      drawLiveFestivalAndGeoFx(recA.ctx, st, cam, 2.2, false, false);
      drawLiveFestivalAndGeoFx(recB.ctx, st, cam, 2.2, false, false);
      drawLiveFestivalAndGeoFx(recAnim.ctx, st, cam, 7.6, false, false);
      drawLiveFestivalAndGeoFx(recLow.ctx, st, cam, 2.2, true, false);
      drawLiveFestivalAndGeoFx(recRm1.ctx, st, cam, 1.3, false, true);
      drawLiveFestivalAndGeoFx(recRm2.ctx, st, cam, 42.9, false, true);

      check(
        recA.ops.length >= 100 &&
          recA.nanCount === 0 &&
          recA.saveCount === recA.restoreCount &&
          hasNoSuite203Hex(recA) &&
          recA.fillTexts.includes(tc.festivalName),
        `drawLiveFestivalAndGeoFx (${tc.festivalName}) renders full spectacle + ambient FX + plain-English ribbon (${recA.ops.length} ops)`
      );
      check(recA.ops.join('|') === recB.ops.join('|'), `Live ${tc.festivalName} has deterministic frame parity`);
      check(recA.ops.join('|') !== recAnim.ops.join('|'), `Live ${tc.festivalName} animates smoothly across frames`);
      check(
        recLow.ops.length < recA.ops.length &&
          recLow.radialGradients === 0 &&
          recLow.linearGradients === 0 &&
          recLow.nanCount === 0 &&
          recLow.saveCount === recLow.restoreCount,
        `Live ${tc.festivalName} lowPerf eliminates gradients & reduces ops (${recLow.ops.length} < ${recA.ops.length})`
      );
      check(
        recRm1.ops.join('|') === recRm2.ops.join('|') && recRm1.saveCount === recRm1.restoreCount,
        `Live ${tc.festivalName} reducedMotion is strictly frame-invariant`
      );
      liveFestivalSigs.push(recA.ops.join('|'));
    }
    check(
      new Set(liveFestivalSigs).size === 7,
      'drawLiveFestivalAndGeoFx emits 7 visually distinct streams across all 7 festivals'
    );

    // Camera frustum culling & zoom gating on combined Festival + Crusade Raid + Missionary scene
    const combinedState = attachLivingExpansion(makeCleanColonyState(20, 530370), {
      townMemoirs: {
        activeFestival: {
          id: 'autumn_lantern_parade',
          visualTheme: 'lantern_procession',
          festivalName: 'Autumn Lantern Parade',
          attendeeCount: 12,
        },
      },
      rivalGeopolitics: {
        activeUltimatums: [{ id: 'ult-9', empireId: 'iron_crown_dominion' }],
        activeCrusadeRaids: [{ id: 'raid-9', empireId: 'cyber_archon_cult', raidStrength: 90 }],
        activeMissionaries: [{ id: 'mis-9', empireId: 'solstice_synod', intensity: 3 }],
        coalitionThreat: 82,
      },
    });
    const lnd = landingOf(combinedState);
    const fullMapRec = createRecordingCanvas();
    const tightSquareRec = createRecordingCanvas();
    const farCornerRec = createRecordingCanvas();
    const offMapRec = createRecordingCanvas();
    const nanCamRec = createRecordingCanvas();
    const zoomOutRec = createRecordingCanvas();
    const zoomInRec = createRecordingCanvas();

    drawLiveFestivalAndGeoFx(fullMapRec.ctx, combinedState, undefined, 3.0, false, false);
    drawLiveFestivalAndGeoFx(
      tightSquareRec.ctx,
      combinedState,
      { minX: lnd.x - 1, maxX: lnd.x + 1, minY: lnd.y - 1, maxY: lnd.y + 1, zoom: 1.0 },
      3.0,
      false,
      false
    );
    drawLiveFestivalAndGeoFx(
      farCornerRec.ctx,
      combinedState,
      { minX: 0, maxX: 2, minY: 0, maxY: 2, zoom: 1.2 },
      3.0,
      false,
      false
    );
    drawLiveFestivalAndGeoFx(
      offMapRec.ctx,
      combinedState,
      { x: 9600, y: 9600, zoom: 1.5 },
      3.0,
      false,
      false
    );
    drawLiveFestivalAndGeoFx(
      nanCamRec.ctx,
      combinedState,
      { x: Number.NaN, y: 120, zoom: 1.0 },
      3.0,
      false,
      false
    );
    drawLiveFestivalAndGeoFx(
      zoomOutRec.ctx,
      combinedState,
      { x: lnd.x * TILE_SIZE, y: lnd.y * TILE_SIZE, zoom: WAVE53_FESTIVAL_BANNER_MIN_ZOOM - 0.25 },
      3.0,
      false,
      false
    );
    drawLiveFestivalAndGeoFx(
      zoomInRec.ctx,
      combinedState,
      { x: lnd.x * TILE_SIZE, y: lnd.y * TILE_SIZE, zoom: WAVE53_FESTIVAL_BANNER_MAX_ZOOM + 0.45 },
      3.0,
      false,
      false
    );

    check(
      fullMapRec.ops.length > tightSquareRec.ops.length && tightSquareRec.ops.length > 0,
      `Camera culling scales cleanly from full-map (${fullMapRec.ops.length}) > tight square (${tightSquareRec.ops.length})`
    );
    check(
      farCornerRec.ops.length === 0 &&
        farCornerRec.saveCount === 0 &&
        offMapRec.ops.length === 0 &&
        offMapRec.saveCount === 0,
      'Far corner & off-map cameras cull completely to 0 ops & 0 save/restore'
    );
    check(
      nanCamRec.ops.length === 0 && nanCamRec.nanCount === 0 && nanCamRec.saveCount === 0,
      'Non-finite camera safely emits 0 ops & 0 NaN'
    );
    check(
      fullMapRec.fillTexts.includes('Autumn Lantern Parade') &&
        !zoomOutRec.fillTexts.includes('Autumn Lantern Parade') &&
        !zoomInRec.fillTexts.includes('Autumn Lantern Parade'),
      'Festival ribbon crest shows at normal zoom and hides cleanly outside zoom bounds'
    );
  }

  // =========================================================================
  // 5. Full End-to-End renderGame Pipeline + Runtime Zero-RNG Guard
  // =========================================================================
  {
    const quietBase = makeCleanColonyState(18, 530380);
    quietBase.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
    const lnd = landingOf(quietBase);
    const cam = { x: lnd.x * TILE_SIZE, y: lnd.y * TILE_SIZE, zoom: 1.0 };

    const activeState = attachLivingExpansion(makeCleanColonyState(18, 530380), {
      townMemoirs: {
        activeFestival: {
          id: 'autumn_lantern_parade',
          visualTheme: 'lantern_procession',
          festivalName: 'Autumn Lantern Parade',
          attendeeCount: 12,
        },
      },
      rivalGeopolitics: {
        activeUltimatums: [{ id: 'ult-rg', empireId: 'iron_crown_dominion' }],
        activeCrusadeRaids: [{ id: 'raid-rg', empireId: 'cyber_archon_cult', raidStrength: 86 }],
        activeMissionaries: [{ id: 'mis-rg', empireId: 'solstice_synod', intensity: 2 }],
        coalitionThreat: 78,
      },
    });
    activeState.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
    const snapActive = JSON.stringify(activeState);

    const activeLow = structuredClone(activeState);
    activeLow.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
    markGridDirty(activeLow);

    const activeRm1 = structuredClone(activeState);
    activeRm1.hudPrefs = { reducedMotion: true, lowPerf: false, noShake: true };
    activeRm1.gameTime = 162.5;
    markGridDirty(activeRm1);

    const activeRm2 = structuredClone(activeRm1);
    activeRm2.gameTime = 948.75;
    markGridDirty(activeRm2);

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
      const rA = createRecordingCanvas();
      const rB = createRecordingCanvas();
      const rLow = createRecordingCanvas();
      const rRm1 = createRecordingCanvas();
      const rRm2 = createRecordingCanvas();

      renderGame(baseRec.ctx, 960, 640, quietBase, cam, [], { category: 'select' }, null);
      renderGame(rA.ctx, 960, 640, activeState, cam, [], { category: 'select' }, null);
      renderGame(rB.ctx, 960, 640, activeState, cam, [], { category: 'select' }, null);
      renderGame(rLow.ctx, 960, 640, activeLow, cam, [], { category: 'select' }, null);
      renderGame(rRm1.ctx, 960, 640, activeRm1, cam, [], { category: 'select' }, null);
      renderGame(rRm2.ctx, 960, 640, activeRm2, cam, [], { category: 'select' }, null);

      check(
        JSON.stringify(activeState) === snapActive,
        'Full renderGame with active festival & geopolitics performs 0 state mutation'
      );
      check(
        rA.ops.length > baseRec.ops.length + 180,
        `Full renderGame paints volumetric festival & geopolitical heraldry above baseline (+${rA.ops.length - baseRec.ops.length} ops)`
      );
      check(
        rA.fillTexts.includes('Autumn Lantern Parade') &&
          rA.fillStyles.has('#9a3412') &&
          rA.fillStyles.has('#b45309') &&
          rA.fillStyles.has('#0d9488'),
        'Full renderGame renders Autumn Lantern Parade ribbon, hammered-bronze Crusade Banner & Missionary Envoy Standard'
      );
      check(
        rA.ops.join('|') === rB.ops.join('|'),
        'Full renderGame maintains exact byte-for-byte deterministic parity'
      );
      check(
        rA.nanCount === 0 && rA.saveCount === rA.restoreCount && hasNoSuite203Hex(rA),
        'Full renderGame has 0 NaN, balanced save/restore & 0 Suite 203 guarded hexes'
      );
      check(
        rLow.ops.length < rA.ops.length && rLow.nanCount === 0 && rLow.saveCount === rLow.restoreCount,
        `Full renderGame lowPerf reduces draw ops cleanly (${rLow.ops.length} < ${rA.ops.length})`
      );
      check(
        rRm1.ops.join('|') === rRm2.ops.join('|') &&
          rRm1.nanCount === 0 &&
          rRm1.saveCount === rRm1.restoreCount,
        'Full renderGame reducedMotion stays strictly frame-invariant across gameTime ticks'
      );
    } finally {
      mathObj[rngKey] = origRng;
    }

    check(rngCalls === 0, `0 runtime RNG calls across all full renderGame passes (got ${rngCalls})`);
  }

  // =========================================================================
  // 6. Strict Renderer & Test Source Hygiene Audit (path.resolve, 0 URL helpers)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const rendererSrc = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w53Marker = '// Wave 53 Track 3: 2.5D Seasonal Grand Festival Parades, Floating Lanterns,';
    const w53Idx = rendererSrc.indexOf(w53Marker);
    const w53Slice = w53Idx > 0 ? rendererSrc.slice(w53Idx) : '';
    const w53Lower = w53Slice.toLowerCase();

    check(w53Idx > 0, 'Wave 53 Track 3 section marker present in src/game/renderer.ts');
    check(!rendererSrc.includes(forbiddenRng), 'src/game/renderer.ts has 0 occurrences of forbidden RNG call');
    check(!rendererSrc.includes(forbiddenBridge), 'src/game/renderer.ts has 0 occurrences of forbidden bridge token');
    check(
      !w53Lower.includes(SUITE_203_GUARDED[0]) &&
        !w53Lower.includes(SUITE_203_GUARDED[1]) &&
        !w53Lower.includes(SUITE_203_GUARDED[2]),
      'Wave 53 Track 3 renderer section has 0 Suite 203 guarded hex literals'
    );

    const selfPath = resolve(process.cwd(), 'tests/wave53RendererFestivalGeoFx.test.ts');
    const selfSrc = readFileSync(selfPath, 'utf8');
    const selfLower = selfSrc.toLowerCase();
    const forbiddenUrlHelper = 'fileURL' + 'ToPath';
    check(
      !selfSrc.includes(forbiddenUrlHelper),
      'tests/wave53RendererFestivalGeoFx.test.ts uses path.resolve(process.cwd(), ...) with 0 URL path helpers'
    );
    check(
      !selfSrc.includes(forbiddenBridge),
      'tests/wave53RendererFestivalGeoFx.test.ts has 0 occurrences of forbidden bridge token'
    );
    check(
      !selfSrc.includes(forbiddenRng),
      'tests/wave53RendererFestivalGeoFx.test.ts has 0 occurrences of forbidden RNG token'
    );
    check(
      !selfLower.includes(SUITE_203_GUARDED[0]) &&
        !selfLower.includes(SUITE_203_GUARDED[1]) &&
        !selfLower.includes(SUITE_203_GUARDED[2]),
      'tests/wave53RendererFestivalGeoFx.test.ts has 0 raw Suite 203 guarded hex literals'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 53 Track 3 2.5D Seasonal Grand Festival Parades, Floating Lanterns & Geopolitical Crusade Banners: ${assertions}/${assertions} assertions passed (Day-1 & quiet-day zero-op, all 7 festival themes distinct geometry & palettes, hammered-bronze Crusade Banners + Missionary Envoy Standards, camera culling, lowPerf 0 gradients, reducedMotion frame-invariant, 0 NaN, balanced save/restore, deterministic parity, Suite 203 clean).`
    : `Wave 53 Track 3 2.5D Seasonal Grand Festival Parades, Floating Lanterns & Geopolitical Crusade Banners: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 5).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave53RendererFestivalGeoFx') ||
    process.argv[1].includes('w53_renderer'));

if (isDirectRun) {
  const res = runWave53RendererFestivalGeoFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
