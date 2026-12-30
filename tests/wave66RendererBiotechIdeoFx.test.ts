import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/game/ai/adviser';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  computeWave66CombatMechPosition,
  drawBiotechCombatMech25d,
  drawIdeologyAltarSanctuary25d,
  drawLiveWave66BiotechIdeoFx,
  drawMoralGuideLanternHalo25d,
  drawWastepackClusterAndPollution25d,
  drawWave66BiotechXenoFx,
  drawWave66IdeologyPreceptsFx,
  drawXenogermDnaHelix25d,
  extractWave66BiotechIdeoVisualState,
  renderGame,
  type Wave66CombatMechType,
  type Wave66IdeologyRitualId,
  type Wave66SacredRelicId,
} from '../src/game/renderer';
import {
  assembleXenogerm,
  assignMechanitor,
  configureWastepackFreezer,
  createBiotechXenogeneticsState,
  extractColonistGene,
  gestateCombatMech,
  implantXenogerm,
  installBandNode,
  registerBiotechColonist,
  serializeBiotechXenogeneticsForSave,
  stepBiotechXenogeneticsDaily,
  type RimworldBiotechXenogeneticsState,
} from '../src/game/systems/rimworldBiotechXenogenetics';
import {
  advanceRelicInvestigation,
  assignMoralGuide,
  configureAltarSanctuary,
  createIdeologyPreceptsState,
  enshrineSacredRelic,
  performIdeologyRitual,
  performMoralConversion,
  recoverSacredRelic,
  registerIdeologyColonist,
  serializeIdeologyPreceptsForSave,
  type RimworldIdeologyPreceptsState,
  type SacredRelicId,
} from '../src/game/systems/rimworldIdeologyPrecepts';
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

function makeBaseState(seed = 660401): GameState {
  const prevRandom = Math.random;
  if (activeOrigRandomForSetup) Math.random = activeOrigRandomForSetup;
  let state: GameState;
  try {
    const crew = generateStartingCrew('crashlanded', true);
    state = createInitialGameState(
      'Wave66 Bastion',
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
  state.minute = 15;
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
  const names = ['Lyra', 'Kaelen', 'Seraphina', 'Orin'];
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
      id: `col_w66_bioideo_${idx + 1}_uid_000${idx + 1}`,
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

function buildRichBiotechState(state: GameState): RimworldBiotechXenogeneticsState {
  const colonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const c0 = colonists[0];
  const c1 = colonists[1] ?? c0;
  const c2 = colonists[2] ?? c0;
  const longMechanitorId = c2.id;

  let bs = createBiotechXenogeneticsState({
    seed: 6603,
    day: 16,
    stockpile: {
      steel: 1400,
      components: 40,
      medicine: 12,
      silver: 2200,
      mechlinks: 2,
      basicSubcores: 3,
      standardSubcores: 3,
      highSubcores: 2,
    },
    freezerCapacity: 2,
    freezerPowered: true,
    freezerTempC: -8,
  });

  // Donor with heritable genes + active implanted xenohuman (awake)
  bs = registerBiotechColonist(bs, {
    id: c0.id,
    name: c0.name,
    xenotypeName: 'Hussar Vanguard',
    endogenes: ['robust', 'fire_spew'],
    xenogenes: ['very_fast_runner', 'great_shooting'],
  }).state;

  // Second colonist: extract gene -> assemble xenogerm -> implant -> 2-day Implantation Coma!
  bs = registerBiotechColonist(bs, {
    id: c1.id,
    name: c1.name,
    xenotypeName: 'Baseliner',
  }).state;
  const ext = extractColonistGene(bs, {
    colonistId: c0.id,
    targetGeneId: 'robust',
    extractorPowered: true,
    availablePowerW: 600,
    geneBankRefrigerated: true,
  });
  if (!ext.result.ok || !ext.result.genepack) {
    throw new Error(`extractColonistGene fixture failed: ${ext.result.reason}`);
  }
  bs = ext.state;

  const asm = assembleXenogerm(bs, {
    name: 'Ironblood Strain',
    genepackIds: [ext.result.genepack.id],
    assemblerPowered: true,
    availablePowerW: 700,
    geneProcessors: 2,
    workPointsProvided: 400,
  });
  if (!asm.result.ok || !asm.result.xenogerm) {
    throw new Error(`assembleXenogerm fixture failed: ${asm.result.reason}`);
  }
  bs = asm.state;

  const imp = implantXenogerm(bs, {
    colonistId: c1.id,
    xenogermId: asm.result.xenogerm.id,
    doctorSkill: 10,
  });
  if (!imp.result.ok) {
    throw new Error(`implantXenogerm fixture failed: ${imp.result.reason}`);
  }
  bs = imp.state;

  // Third colonist: Baseliner Mechanitor with Band Nodes commanding all 4 Combat Mechs (1+2+3+4 = 10 BW)
  bs = registerBiotechColonist(bs, {
    id: longMechanitorId,
    name: c2.name,
    xenotypeName: 'Baseliner',
  }).state;
  const am = assignMechanitor(bs, {
    colonistId: longMechanitorId,
    mechlinkTier: 1,
    consumeMechlinkItem: true,
  });
  if (!am.result.ok) {
    throw new Error(`assignMechanitor fixture failed: ${am.result.reason}`);
  }
  bs = am.state;

  const bn = installBandNode(bs, {
    mechanitorId: longMechanitorId,
    count: 2,
    availablePowerW: 1200,
  });
  if (!bn.result.ok) {
    throw new Error(`installBandNode fixture failed: ${bn.result.reason}`);
  }
  bs = bn.state;

  for (const mType of ['militor', 'scorcher', 'tunneler', 'diabolus'] as const) {
    const gm = gestateCombatMech(bs, {
      mechanitorId: longMechanitorId,
      mechType: mType,
      gestatorPowered: true,
      availablePowerW: 1400,
    });
    if (!gm.result.ok) {
      throw new Error(`gestateCombatMech(${mType}) fixture failed: ${gm.result.reason}`);
    }
    bs = gm.state;
  }

  // Trigger a partial wastepack rupture so both frozen (2) & unfrozen wastepacks + tile pollution exist
  const stepped = stepBiotechXenogeneticsDaily(bs, {
    days: 1,
    freezerCapacity: 2,
    freezerPowered: true,
    freezerTempC: -8,
  });
  bs = stepped.state;

  // Re-implant c1 isn't needed: after 1 day c1 still has implantationComaDays === 1 (> 0)
  return bs;
}

function buildRichIdeologyState(state: GameState): RimworldIdeologyPreceptsState {
  const colonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const c0 = colonists[0];
  const c1 = colonists[1] ?? c0;
  const c2 = colonists[2] ?? c0;

  let is = createIdeologyPreceptsState({
    seed: 6604,
    day: 17,
    creedId: 'creed_hearth_beacon',
    creedName: 'Hearth Beacon Charter',
    memes: ['collectivist', 'transhumanist'],
    festivalStockpile: {
      meals: 40,
      wood: 120,
      silver: 600,
      teaBrew: 12,
    },
  });

  is = registerIdeologyColonist(is, { id: c0.id, name: c0.name, certaintyPct: 92 });
  is = registerIdeologyColonist(is, { id: c1.id, name: c1.name, certaintyPct: 84 });
  is = registerIdeologyColonist(is, { id: c2.id, name: c2.name, certaintyPct: 88 });

  is = configureAltarSanctuary(is, {
    hasAltar: true,
    hasIdeogram: true,
    roomTier: 'very_impressive',
    reliquarySlots: 3,
  });

  const mg = assignMoralGuide(is, c0.id);
  if (!mg.result.ok) {
    throw new Error(`assignMoralGuide fixture failed: ${mg.result.reason}`);
  }
  is = mg.state;

  // Discover, recover & enshrine all 3 Sacred Relics
  const relicIds: SacredRelicId[] = ['solar_chalice', 'archon_codex', 'hearthstone_crown'];
  const clueSources = ['completed_quest', 'ancient_vault', 'raid_intel'] as const;
  for (let r = 0; r < relicIds.length; r++) {
    const rid = relicIds[r];
    for (let k = 0; k < 3; k++) {
      const adv = advanceRelicInvestigation(is, {
        relicId: rid,
        source: clueSources[k],
        sourceRefId: `clue_${rid}_${k + 1}`,
        evidenceVerified: true,
      });
      if (!adv.result.ok) {
        throw new Error(`advanceRelicInvestigation(${rid}) failed: ${adv.result.reason}`);
      }
      is = adv.state;
    }
    const rec = recoverSacredRelic(is, {
      relicId: rid,
      expeditionPower: 140,
      autoEnshrine: false,
    });
    if (!rec.result.ok || !rec.result.recovered) {
      throw new Error(`recoverSacredRelic(${rid}) failed: ${rec.result.reason}`);
    }
    is = rec.state;
    const ens = enshrineSacredRelic(is, rid);
    if (!ens.result.ok) {
      throw new Error(`enshrineSacredRelic(${rid}) failed: ${ens.result.reason}`);
    }
    is = ens.state;
  }

  // Host a real paid Lantern Festival Altar Ritual on current day
  const rit = performIdeologyRitual(is, {
    ritualId: 'lantern_festival',
    participantIds: [c0.id, c1.id, c2.id],
    moralGuidePresent: true,
    guideSocialSkill: 11,
  });
  if (!rit.result.ok) {
    throw new Error(`performIdeologyRitual fixture failed: ${rit.result.reason}`);
  }
  is = rit.state;

  return is;
}

export function runWave66RendererBiotechIdeoFxTests(): {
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

  const origRandom = Math.random;
  activeOrigRandomForSetup = origRandom;
  let randomCalls = 0;
  Math.random = () => {
    randomCalls++;
    return 0.5;
  };

  try {
    // =========================================================================
    // 1. Strict Day-1 / Inactive / Empty / Malformed Zero-Op Verification
    // =========================================================================
    {
      const day1 = makeBaseState();
      const day1Snap = JSON.stringify(day1);
      const day1Vis = extractWave66BiotechIdeoVisualState(day1);
      check(day1Vis === null, 'Day-1 fresh state extracts null Wave 66 visual state');

      const bioZero = createRecordingCanvas();
      const ideoZero = createRecordingCanvas();
      const liveZero = createRecordingCanvas();
      drawWave66BiotechXenoFx(bioZero.ctx, day1, undefined, 1.5, false, false);
      drawWave66IdeologyPreceptsFx(ideoZero.ctx, day1, undefined, 1.5, false, false);
      drawLiveWave66BiotechIdeoFx(liveZero.ctx, day1, undefined, 1.5, false, false);
      check(
        bioZero.ops.length === 0 &&
          bioZero.saveCount === 0 &&
          ideoZero.ops.length === 0 &&
          ideoZero.saveCount === 0 &&
          liveZero.ops.length === 0 &&
          liveZero.saveCount === 0,
        'Day-1 fresh state emits strictly 0 canvas ops & 0 save/restore across all Wave 66 passes'
      );
      check(JSON.stringify(day1) === day1Snap, 'Day-1 Wave 66 check performs strictly 0 state mutation');

      // Malformed / empty / inactive payloads across all 5 wire edge cases -> 0 ops
      const malformedFixtures: Array<{ label: string; le: Record<string, unknown> }> = [
        { label: 'empty livingExpansion', le: {} },
        { label: 'null fields', le: { biotechXeno: null, ideologyPrecepts: null } },
        { label: 'corrupt JSON strings', le: { biotechXeno: '{broken', ideologyPrecepts: 'not-json' } },
        { label: 'primitive numbers & arrays', le: { biotechXeno: 42, ideologyPrecepts: [] } },
        {
          label: '{ p } malformed wrappers',
          le: { biotechXeno: { p: '{bad' }, ideologyPrecepts: { p: null } },
        },
        {
          label: 'Day-1 baseline biotech (Baseliners, 0 packs) & baseline ideology (no altar/guide/relics)',
          le: {
            biotechXeno: registerBiotechColonist(createBiotechXenogeneticsState(), {
              id: 'col_baseliner_01',
              name: 'Nora',
              xenotypeName: 'Baseliner',
            }).state,
            ideologyPrecepts: registerIdeologyColonist(createIdeologyPreceptsState(), {
              id: 'col_baseliner_01',
              name: 'Nora',
            }),
          },
        },
        {
          label: 'only destroyed mechs & dead xenohuman',
          le: {
            biotechXeno: {
              colonists: [
                {
                  id: 'col_dead_01',
                  name: 'Fallen',
                  endogenes: ['robust'],
                  xenogenes: ['fire_spew'],
                  alive: false,
                  implantationComaDays: 2,
                },
              ],
              mechs: [
                {
                  id: 'mech_dead_1',
                  mechType: 'diabolus',
                  mechanitorId: 'col_dead_01',
                  status: 'destroyed',
                },
              ],
              wastepacksStored: 0,
              tilePollutionPct: 0,
            },
          },
        },
      ];

      for (const mf of malformedFixtures) {
        const st = makeBaseState();
        (st as unknown as Record<string, unknown>).livingExpansion = mf.le;
        const c = createRecordingCanvas();
        const vis = extractWave66BiotechIdeoVisualState(st);
        drawLiveWave66BiotechIdeoFx(c.ctx, st, undefined, 4.0, false, false);
        check(
          vis === null && c.ops.length === 0 && c.nanCount === 0 && c.saveCount === 0,
          `Inactive/malformed fixture (${mf.label}) cleanly returns null with 0 ops & 0 NaN`
        );
      }
    }

    // =========================================================================
    // 2. Xenogerm DNA Helix Shimmer & 2-Day Implantation Coma Pulse
    // =========================================================================
    {
      const activeA = createRecordingCanvas();
      const activeB = createRecordingCanvas();
      drawXenogermDnaHelix25d(activeA.ctx, 220, 180, {
        geneCount: 4,
        inImplantationComa: false,
        hasFireSpew: true,
        timeSec: 3.2,
      });
      drawXenogermDnaHelix25d(activeB.ctx, 220, 180, {
        geneCount: 4,
        inImplantationComa: false,
        hasFireSpew: true,
        timeSec: 3.2,
      });
      check(
        activeA.ops.length > 35 &&
          activeA.ops.join('|') === activeB.ops.join('|') &&
          activeA.strokeStyles.has('#10b981') &&
          activeA.strokeStyles.has('#22d3ee') &&
          activeA.strokeStyles.has('#a7f3d0') &&
          activeA.fillStyles.has('#fb923c') &&
          !activeA.strokeStyles.has('#d97706') &&
          activeA.gradientCount >= 1 &&
          activeA.shadowBlurMax === 0 &&
          activeA.nanCount === 0 &&
          activeA.saveCount === activeA.restoreCount &&
          hasNoGuardedHex(activeA),
        `Active Xenogerm DNA Helix renders emerald #10b981 / cyan #22d3ee double helix + fire_spew spark deterministically (${activeA.ops.length} ops, 0 NaN, Suite 203 clean)`
      );

      // 2-Day Implantation Coma switches to warm amber coma pulse
      const comaA = createRecordingCanvas();
      drawXenogermDnaHelix25d(comaA.ctx, 220, 180, {
        geneCount: 3,
        inImplantationComa: true,
        implantationComaDays: 2,
        timeSec: 3.2,
      });
      check(
        comaA.ops.length > 25 &&
          comaA.strokeStyles.has('#f59e0b') &&
          comaA.strokeStyles.has('#fbbf24') &&
          comaA.strokeStyles.has('#d97706') &&
          comaA.strokeStyles.has('#fde68a') &&
          !comaA.strokeStyles.has('#10b981') &&
          !comaA.strokeStyles.has('#22d3ee') &&
          comaA.ops.join('|') !== activeA.ops.join('|') &&
          comaA.nanCount === 0 &&
          comaA.saveCount === comaA.restoreCount &&
          hasNoGuardedHex(comaA),
        'Implantation Coma switches from emerald-cyan helix to warm amber coma pulse (#f59e0b/#fbbf24/#d97706)'
      );

      // lowPerf (0 gradients) & reducedMotion (bit-exact frame invariant)
      const dnaLp = createRecordingCanvas();
      drawXenogermDnaHelix25d(dnaLp.ctx, 220, 180, {
        geneCount: 4,
        inImplantationComa: false,
        timeSec: 3.2,
        lowPerf: true,
      });
      const comaLp = createRecordingCanvas();
      drawXenogermDnaHelix25d(comaLp.ctx, 220, 180, {
        geneCount: 3,
        inImplantationComa: true,
        timeSec: 3.2,
        lowPerf: true,
      });
      check(
        dnaLp.gradientCount === 0 &&
          dnaLp.shadowBlurMax === 0 &&
          dnaLp.ops.length < activeA.ops.length &&
          comaLp.gradientCount === 0 &&
          comaLp.shadowBlurMax === 0 &&
          comaLp.ops.length < comaA.ops.length,
        'Xenogerm DNA Helix & Coma lowPerf mode emits 0 gradients, 0 shadowBlur & strictly fewer ops'
      );

      const dnaRm1 = createRecordingCanvas();
      const dnaRm2 = createRecordingCanvas();
      drawXenogermDnaHelix25d(dnaRm1.ctx, 220, 180, { geneCount: 3, timeSec: 1.0, reducedMotion: true });
      drawXenogermDnaHelix25d(dnaRm2.ctx, 220, 180, { geneCount: 3, timeSec: 55.5, reducedMotion: true });
      check(
        dnaRm1.ops.join('|') === dnaRm2.ops.join('|') && dnaRm1.nanCount === 0,
        'Xenogerm DNA Helix reducedMotion is bit-exact frame-invariant across timestamps'
      );

      // Real implantation -> coma -> wake transition verified via Biotech simulation
      const base = makeBaseState();
      const col = base.pawns.find((p) => p.faction === 'colony')!;
      let sim = createBiotechXenogeneticsState({ day: 14 });
      sim = registerBiotechColonist(sim, { id: 'donor_1', name: 'Donor', endogenes: ['robust'] }).state;
      sim = registerBiotechColonist(sim, { id: col.id, name: col.name }).state;
      const ex = extractColonistGene(sim, {
        colonistId: 'donor_1',
        targetGeneId: 'robust',
        extractorPowered: true,
        availablePowerW: 500,
      });
      const as = assembleXenogerm(ex.state, {
        name: 'Bulwark',
        genepackIds: [ex.result.genepack!.id],
        assemblerPowered: true,
        availablePowerW: 600,
        workPointsProvided: 300,
      });
      const im = implantXenogerm(as.state, { colonistId: col.id, xenogermId: as.result.xenogerm!.id });
      (base as unknown as Record<string, unknown>).livingExpansion = { biotechXeno: im.state };
      const comaVis = extractWave66BiotechIdeoVisualState(base);
      const colComaRec = comaVis?.xenohumans.find((x) => x.colonistId === col.id);

      const awakeStep = stepBiotechXenogeneticsDaily(im.state, { days: 2 });
      (base as unknown as Record<string, unknown>).livingExpansion = { biotechXeno: awakeStep.state };
      const awakeVis = extractWave66BiotechIdeoVisualState(base);
      const colAwakeRec = awakeVis?.xenohumans.find((x) => x.colonistId === col.id);
      check(
        Boolean(colComaRec?.inImplantationComa) &&
          colComaRec?.implantationComaDays === 2 &&
          Boolean(colAwakeRec) &&
          colAwakeRec?.inImplantationComa === false &&
          (colAwakeRec?.xenoGeneCount ?? 0) >= 1,
        'Real implantXenogerm -> 2-day Coma -> stepBiotechXenogeneticsDaily(2d) transitions cleanly from amber coma to active emerald-cyan DNA shimmer'
      );

      // Non-finite coords safely no-op
      const nanDna = createRecordingCanvas();
      drawXenogermDnaHelix25d(nanDna.ctx, Number.NaN, 100, {});
      check(nanDna.ops.length === 0 && nanDna.nanCount === 0, 'drawXenogermDnaHelix25d safely skips NaN coordinates');
    }

    // =========================================================================
    // 3. All 4 Combat Mech Silhouettes + Zero-Teleport Smooth Orbital Solver
    // =========================================================================
    {
      const mechTypes: Wave66CombatMechType[] = ['militor', 'scorcher', 'tunneler', 'diabolus'];
      const signatures = new Map<Wave66CombatMechType, string>();

      for (const mType of mechTypes) {
        const recA = createRecordingCanvas();
        const recB = createRecordingCanvas();
        drawBiotechCombatMech25d(recA.ctx, 300, 240, { mechType: mType, status: 'active', timeSec: 5.4 });
        drawBiotechCombatMech25d(recB.ctx, 300, 240, { mechType: mType, status: 'active', timeSec: 5.4 });
        const sig = recA.ops.join('|');
        signatures.set(mType, sig);

        check(
          recA.ops.length > 20 &&
            sig === recB.ops.join('|') &&
            recA.gradientCount >= 1 &&
            recA.shadowBlurMax === 0 &&
            recA.nanCount === 0 &&
            recA.saveCount === recA.restoreCount &&
            hasNoGuardedHex(recA),
          `Combat Mech (${mType}) renders deterministic 2.5D shaded silhouette (${recA.ops.length} ops, 0 NaN, Suite 203 clean)`
        );

        const lp = createRecordingCanvas();
        drawBiotechCombatMech25d(lp.ctx, 300, 240, { mechType: mType, status: 'active', timeSec: 5.4, lowPerf: true });
        check(
          lp.gradientCount === 0 && lp.shadowBlurMax === 0 && lp.ops.length > 10 && lp.ops.length < recA.ops.length,
          `Combat Mech (${mType}) lowPerf emits 0 gradients & fewer ops (${lp.ops.length} < ${recA.ops.length})`
        );

        const rm1 = createRecordingCanvas();
        const rm2 = createRecordingCanvas();
        drawBiotechCombatMech25d(rm1.ctx, 300, 240, { mechType: mType, timeSec: 1.0, reducedMotion: true });
        drawBiotechCombatMech25d(rm2.ctx, 300, 240, { mechType: mType, timeSec: 79.3, reducedMotion: true });
        check(
          rm1.ops.join('|') === rm2.ops.join('|'),
          `Combat Mech (${mType}) reducedMotion is bit-exact frame-invariant`
        );
      }

      // All 4 silhouettes must be pairwise distinct
      let pairwiseDistinct = true;
      for (let i = 0; i < mechTypes.length; i++) {
        for (let j = i + 1; j < mechTypes.length; j++) {
          if (signatures.get(mechTypes[i]) === signatures.get(mechTypes[j])) {
            pairwiseDistinct = false;
          }
        }
      }
      check(pairwiseDistinct, 'All 4 Combat Mech silhouettes (militor, scorcher, tunneler, diabolus) are pairwise distinct');

      // Characteristic visual signatures per chassis
      const milRec = createRecordingCanvas();
      drawBiotechCombatMech25d(milRec.ctx, 300, 240, { mechType: 'militor', timeSec: 2.0 });
      check(milRec.fillStyles.has('#38bdf8') && milRec.fillStyles.has('#334155'), 'Militor renders cyan sentry optic & shotgun barrel');

      const scoRec = createRecordingCanvas();
      drawBiotechCombatMech25d(scoRec.ctx, 300, 240, { mechType: 'scorcher', timeSec: 2.0 });
      check(
        scoRec.fillStyles.has('#f97316') && scoRec.fillStyles.has('#fde047') && scoRec.gradientCount >= 3,
        'Scorcher renders twin pressurized chemfuel flank tanks & flame pilot glow'
      );

      const tunRec = createRecordingCanvas();
      drawBiotechCombatMech25d(tunRec.ctx, 300, 240, { mechType: 'tunneler', timeSec: 2.0 });
      check(
        tunRec.fillStyles.has('#eab308') && tunRec.fillStyles.has('#cbd5e1') && tunRec.fillStyles.has('#fbbf24'),
        'Tunneler renders hazard-gold bulwark shoulders, conical rotary drill & amber work beacon'
      );

      const diaRec = createRecordingCanvas();
      drawBiotechCombatMech25d(diaRec.ctx, 300, 240, { mechType: 'diabolus', timeSec: 2.0 });
      check(
        diaRec.strokeStyles.has('#b45309') &&
          diaRec.fillStyles.has('#ea580c') &&
          diaRec.fillStyles.has('#f97316') &&
          diaRec.fillStyles.has('#fef08a') &&
          diaRec.ops.some((op) => op.startsWith('quadraticCurveTo(')),
        'Diabolus renders curved twin demonic horns, bronze dreadnought trim & molten Hellsphere core'
      );

      // Recharging, unlinked & destroyed states
      const rechRec = createRecordingCanvas();
      drawBiotechCombatMech25d(rechRec.ctx, 300, 240, {
        mechType: 'militor',
        status: 'recharging',
        energyPct: 22,
        timeSec: 2.0,
      });
      check(
        rechRec.strokeStyles.has('#38bdf8') && rechRec.fillStyles.has('#fbbf24'),
        'Recharging combat mech renders cyan charge arc & low-energy indicator'
      );

      const unlRec = createRecordingCanvas();
      drawBiotechCombatMech25d(unlRec.ctx, 300, 240, { mechType: 'diabolus', status: 'unlinked', timeSec: 2.0 });
      check(
        unlRec.fillStyles.has('#94a3b8') && !unlRec.fillStyles.has('#fef08a'),
        'Unlinked dormant combat mech mutes core/optic glow to desaturated slate'
      );

      const destRec = createRecordingCanvas();
      drawBiotechCombatMech25d(destRec.ctx, 300, 240, { mechType: 'diabolus', status: 'destroyed', timeSec: 2.0 });
      check(destRec.ops.length === 0 && destRec.saveCount === 0, 'Destroyed combat mech emits strictly 0 ops');

      // Zero-teleport smooth orbital solver around Mechanitor
      const p0 = computeWave66CombatMechPosition('m-1', 'diabolus', 16, 14, 0, 4, 40, 32, 10.0, false, 'active');
      const p1 = computeWave66CombatMechPosition('m-1', 'diabolus', 16, 14, 0, 4, 40, 32, 10.0 + 1 / 60, false, 'active');
      const pSame = computeWave66CombatMechPosition('m-1', 'diabolus', 16, 14, 0, 4, 40, 32, 10.0, false, 'active');
      const pOtherSlot = computeWave66CombatMechPosition('m-2', 'militor', 16, 14, 1, 4, 40, 32, 10.0, false, 'active');
      const frameDelta = Math.hypot(p1.tileX - p0.tileX, p1.tileY - p0.tileY);
      const distToMaster = Math.hypot(p0.tileX - 16, p0.tileY - 14);
      check(
        p0.tileX === pSame.tileX &&
          p0.tileY === pSame.tileY &&
          frameDelta > 0 &&
          frameDelta < 0.015 &&
          distToMaster >= 0.7 &&
          distToMaster <= 2.2 &&
          Math.hypot(p0.tileX - pOtherSlot.tileX, p0.tileY - pOtherSlot.tileY) > 0.4,
        `computeWave66CombatMechPosition is deterministic, orbits near Mechanitor (d=${distToMaster.toFixed(2)}t) with zero teleports (60Hz step=${frameDelta.toFixed(4)}t)`
      );

      const rmPosA = computeWave66CombatMechPosition('m-1', 'scorcher', 16, 14, 0, 2, 40, 32, 1.0, true, 'active');
      const rmPosB = computeWave66CombatMechPosition('m-1', 'scorcher', 16, 14, 0, 2, 40, 32, 99.0, true, 'active');
      check(
        rmPosA.tileX === rmPosB.tileX && rmPosA.tileY === rmPosB.tileY,
        'computeWave66CombatMechPosition is strictly frame-invariant in reducedMotion mode'
      );
    }

    // =========================================================================
    // 4. Frozen vs Unfrozen Toxic Wastepacks Barrel Cluster & Pollution Haze
    // =========================================================================
    {
      // 4a. Unfrozen + Polluted -> lime-olive barrels + pollution haze (0 frost-blue)
      const toxicRec = createRecordingCanvas();
      drawWastepackClusterAndPollution25d(toxicRec.ctx, 260, 220, {
        wastepacksStored: 6,
        frozenWastepacks: 0,
        unfrozenWastepacks: 6,
        tilePollutionPct: 35,
        toxicFalloutActive: false,
        timeSec: 4.5,
      });
      check(
        toxicRec.ops.length > 35 &&
          toxicRec.strokeStyles.has('#84cc16') &&
          toxicRec.fillStyles.has('#a3e635') &&
          toxicRec.strokeStyles.has('#bef264') &&
          !toxicRec.fillStyles.has('#38bdf8') &&
          !toxicRec.strokeStyles.has('#7dd3fc') &&
          toxicRec.gradientCount >= 2 &&
          toxicRec.shadowBlurMax === 0 &&
          toxicRec.nanCount === 0 &&
          toxicRec.saveCount === toxicRec.restoreCount &&
          hasNoGuardedHex(toxicRec),
        `Unfrozen Toxic Wastepacks render lime-olive barrels + pollution haze (${toxicRec.ops.length} ops, Suite 203/Wave 21 clean)`
      );

      // 4b. Toxic Fallout (>=50% pollution) expands wisps
      const falloutRec = createRecordingCanvas();
      drawWastepackClusterAndPollution25d(falloutRec.ctx, 260, 220, {
        wastepacksStored: 6,
        frozenWastepacks: 0,
        unfrozenWastepacks: 6,
        tilePollutionPct: 68,
        toxicFalloutActive: true,
        timeSec: 4.5,
      });
      check(
        falloutRec.arcCount > toxicRec.arcCount && falloutRec.nanCount === 0 && hasNoGuardedHex(falloutRec),
        `Toxic Fallout intensifies wastepack hazard with additional drifting toxic wisps (${falloutRec.arcCount} > ${toxicRec.arcCount} arcs)`
      );

      // 4c. Fully Frozen Wastepacks -> crisp frost-blue highlight, ZERO toxic lime haze, ZERO Wave 21 #e0f2fe
      const frozenRec = createRecordingCanvas();
      drawWastepackClusterAndPollution25d(frozenRec.ctx, 260, 220, {
        wastepacksStored: 6,
        frozenWastepacks: 6,
        unfrozenWastepacks: 0,
        tilePollutionPct: 0,
        toxicFalloutActive: false,
        timeSec: 4.5,
      });
      check(
        frozenRec.ops.length > 30 &&
          frozenRec.fillStyles.has('#38bdf8') &&
          frozenRec.strokeStyles.has('#7dd3fc') &&
          frozenRec.fillStyles.has('#bae6fd') &&
          !frozenRec.strokeStyles.has('#84cc16') &&
          !frozenRec.fillStyles.has('#a3e635') &&
          frozenRec.nanCount === 0 &&
          frozenRec.saveCount === frozenRec.restoreCount &&
          hasNoGuardedHex(frozenRec),
        'Fully frozen Wastepacks render crisp frost-blue barrel highlights with 0 toxic lime haze & 0 Wave 21 sentinel hex'
      );

      // 4d. Mixed Frozen + Unfrozen renders both frost-blue & lime-olive barrels + pollution haze
      const mixedRec = createRecordingCanvas();
      drawWastepackClusterAndPollution25d(mixedRec.ctx, 260, 220, {
        wastepacksStored: 8,
        frozenWastepacks: 4,
        unfrozenWastepacks: 4,
        tilePollutionPct: 22,
        timeSec: 4.5,
      });
      check(
        mixedRec.fillStyles.has('#38bdf8') &&
          mixedRec.fillStyles.has('#bae6fd') &&
          mixedRec.strokeStyles.has('#84cc16') &&
          mixedRec.fillStyles.has('#a3e635') &&
          hasNoGuardedHex(mixedRec),
        'Mixed frozen/unfrozen Wastepacks render both frost-blue frozen drums & lime-olive venting drums + pollution haze'
      );

      // 4e. Zero wastepacks & 0% pollution -> strictly 0 ops; lowPerf & reducedMotion
      const emptyWp = createRecordingCanvas();
      drawWastepackClusterAndPollution25d(emptyWp.ctx, 260, 220, {
        wastepacksStored: 0,
        frozenWastepacks: 0,
        unfrozenWastepacks: 0,
        tilePollutionPct: 0,
      });
      check(emptyWp.ops.length === 0 && emptyWp.saveCount === 0, '0 wastepacks & 0% pollution emits strictly 0 ops');

      const wpLp = createRecordingCanvas();
      drawWastepackClusterAndPollution25d(wpLp.ctx, 260, 220, {
        wastepacksStored: 6,
        unfrozenWastepacks: 6,
        tilePollutionPct: 35,
        timeSec: 4.5,
        lowPerf: true,
      });
      const wpRm1 = createRecordingCanvas();
      const wpRm2 = createRecordingCanvas();
      drawWastepackClusterAndPollution25d(wpRm1.ctx, 260, 220, {
        wastepacksStored: 6,
        unfrozenWastepacks: 6,
        tilePollutionPct: 35,
        timeSec: 2.0,
        reducedMotion: true,
      });
      drawWastepackClusterAndPollution25d(wpRm2.ctx, 260, 220, {
        wastepacksStored: 6,
        unfrozenWastepacks: 6,
        tilePollutionPct: 35,
        timeSec: 63.0,
        reducedMotion: true,
      });
      check(
        wpLp.gradientCount === 0 &&
          wpLp.shadowBlurMax === 0 &&
          wpLp.ops.length < toxicRec.ops.length &&
          wpRm1.ops.join('|') === wpRm2.ops.join('|'),
        'Wastepack cluster lowPerf (0 gradients) & reducedMotion (frame-invariant) verified'
      );
    }

    // =========================================================================
    // 5. Deep Ideology Altar Sanctuary, 1..3 Sacred Relics, Ritual Beams & Moral Guide Halo
    // =========================================================================
    {
      // 5a. Altar without vs with Ideogram
      const altarPlain = createRecordingCanvas();
      drawIdeologyAltarSanctuary25d(altarPlain.ctx, 320, 260, {
        hasAltar: true,
        hasIdeogram: false,
        roomTierIdx: 3,
        enshrinedRelics: [],
        ritualBeamActive: false,
        timeSec: 4.0,
      });
      const altarIdeo = createRecordingCanvas();
      drawIdeologyAltarSanctuary25d(altarIdeo.ctx, 320, 260, {
        hasAltar: true,
        hasIdeogram: true,
        roomTierIdx: 5,
        enshrinedRelics: [],
        ritualBeamActive: false,
        timeSec: 4.0,
      });
      check(
        altarPlain.ops.length > 30 &&
          altarPlain.fillStyles.has('#fefce8') &&
          altarPlain.fillStyles.has('#f59e0b') &&
          altarPlain.fillStyles.has('#fde047') &&
          altarIdeo.ops.length > altarPlain.ops.length &&
          altarPlain.nanCount === 0 &&
          altarPlain.saveCount === altarPlain.restoreCount &&
          hasNoGuardedHex(altarIdeo),
        `Altar Pedestal renders golden-ivory marble sanctuary and Ideogram adds geometric floor rays (${altarIdeo.ops.length} > ${altarPlain.ops.length} ops)`
      );

      // 5b. Scaling 0 -> 1 -> 2 -> 3 Enshrined Sacred Relic Halos (golden/sapphire motes)
      const relicSets: Wave66SacredRelicId[][] = [
        [],
        ['solar_chalice'],
        ['solar_chalice', 'archon_codex'],
        ['solar_chalice', 'archon_codex', 'hearthstone_crown'],
      ];
      const relicRecs = relicSets.map((relics) => {
        const c = createRecordingCanvas();
        drawIdeologyAltarSanctuary25d(c.ctx, 320, 260, {
          hasAltar: true,
          hasIdeogram: true,
          roomTierIdx: 5,
          enshrinedRelics: relics,
          ritualBeamActive: false,
          timeSec: 6.2,
        });
        return c;
      });
      check(
        relicRecs[0].arcCount < relicRecs[1].arcCount &&
          relicRecs[1].arcCount < relicRecs[2].arcCount &&
          relicRecs[2].arcCount < relicRecs[3].arcCount &&
          relicRecs[0].ops.length < relicRecs[1].ops.length &&
          relicRecs[1].ops.length < relicRecs[2].ops.length &&
          relicRecs[2].ops.length < relicRecs[3].ops.length,
        `Orbiting Sacred Relic halos scale monotonically across 0..3 relics (arcs: ${relicRecs.map((r) => r.arcCount).join(' < ')})`
      );
      check(
        relicRecs[1].fillStyles.has('#fde047') &&
          relicRecs[1].strokeStyles.has('#f59e0b') &&
          !relicRecs[1].fillStyles.has('#38bdf8') &&
          relicRecs[2].fillStyles.has('#38bdf8') &&
          relicRecs[2].strokeStyles.has('#2563eb') &&
          relicRecs[3].strokeStyles.has('#60a5fa') &&
          relicRecs.every((r) => r.nanCount === 0 && r.saveCount === r.restoreCount && hasNoGuardedHex(r)),
        'Sacred Relics 1..3 render golden (Solar Chalice), celestial sapphire (Archon Codex) & dual gold-sapphire (Hearthstone Crown) orbiting motes cleanly'
      );

      // 5c. Rising Warm Altar Ritual Lantern / Consecration Beams
      const altarRitual = createRecordingCanvas();
      drawIdeologyAltarSanctuary25d(altarRitual.ctx, 320, 260, {
        hasAltar: true,
        hasIdeogram: true,
        roomTierIdx: 5,
        enshrinedRelics: ['solar_chalice', 'archon_codex', 'hearthstone_crown'],
        ritualBeamActive: true,
        recentRitualId: 'lantern_festival',
        ritualBeamIntensity: 0.95,
        timeSec: 6.2,
      });
      check(
        altarRitual.ops.length > relicRecs[3].ops.length + 20 &&
          altarRitual.gradientCount > relicRecs[3].gradientCount &&
          altarRitual.strokeStyles.has('#fef3c7') &&
          altarRitual.fillStyles.has('#fbbf24') &&
          altarRitual.fillStyles.has('#f97316') &&
          altarRitual.nanCount === 0 &&
          altarRitual.saveCount === altarRitual.restoreCount &&
          hasNoGuardedHex(altarRitual),
        `Altar Ritual Lantern / Consecration Beams add ascending warm light shaft & floating lantern motes (${altarRitual.ops.length} > ${relicRecs[3].ops.length} ops)`
      );

      // Altar lowPerf & reducedMotion
      const altarLp = createRecordingCanvas();
      drawIdeologyAltarSanctuary25d(altarLp.ctx, 320, 260, {
        hasAltar: true,
        hasIdeogram: true,
        enshrinedRelics: ['solar_chalice', 'archon_codex', 'hearthstone_crown'],
        ritualBeamActive: true,
        ritualBeamIntensity: 0.95,
        timeSec: 6.2,
        lowPerf: true,
      });
      const altarRm1 = createRecordingCanvas();
      const altarRm2 = createRecordingCanvas();
      drawIdeologyAltarSanctuary25d(altarRm1.ctx, 320, 260, {
        hasAltar: true,
        enshrinedRelics: ['solar_chalice', 'archon_codex'],
        ritualBeamActive: true,
        timeSec: 1.5,
        reducedMotion: true,
      });
      drawIdeologyAltarSanctuary25d(altarRm2.ctx, 320, 260, {
        hasAltar: true,
        enshrinedRelics: ['solar_chalice', 'archon_codex'],
        ritualBeamActive: true,
        timeSec: 91.5,
        reducedMotion: true,
      });
      check(
        altarLp.gradientCount === 0 &&
          altarLp.shadowBlurMax === 0 &&
          altarLp.ops.length < altarRitual.ops.length &&
          altarRm1.ops.join('|') === altarRm2.ops.join('|'),
        'Altar Sanctuary + Relics + Ritual Beams lowPerf (0 gradients) & reducedMotion (frame-invariant) verified'
      );

      // 5d. Moral Guide Lantern Halo (standard vs recent conversion pulse)
      const mgBase = createRecordingCanvas();
      drawMoralGuideLanternHalo25d(mgBase.ctx, 200, 180, {
        recentConversionActive: false,
        timeSec: 3.1,
      });
      const mgConv = createRecordingCanvas();
      drawMoralGuideLanternHalo25d(mgConv.ctx, 200, 180, {
        recentConversionActive: true,
        timeSec: 3.1,
      });
      const mgLp = createRecordingCanvas();
      drawMoralGuideLanternHalo25d(mgLp.ctx, 200, 180, {
        recentConversionActive: true,
        timeSec: 3.1,
        lowPerf: true,
      });
      const mgRm1 = createRecordingCanvas();
      const mgRm2 = createRecordingCanvas();
      drawMoralGuideLanternHalo25d(mgRm1.ctx, 200, 180, { timeSec: 1.0, reducedMotion: true });
      drawMoralGuideLanternHalo25d(mgRm2.ctx, 200, 180, { timeSec: 44.0, reducedMotion: true });
      check(
        mgBase.ops.length > 15 &&
          mgBase.strokeStyles.has('#fde047') &&
          mgBase.strokeStyles.has('#fef3c7') &&
          mgBase.fillStyles.has('#f59e0b') &&
          mgBase.fillStyles.has('#fef9c3') &&
          mgConv.ops.length > mgBase.ops.length &&
          mgConv.strokeStyles.has('#fbbf24') &&
          mgLp.gradientCount === 0 &&
          mgLp.shadowBlurMax === 0 &&
          mgRm1.ops.join('|') === mgRm2.ops.join('|') &&
          mgConv.nanCount === 0 &&
          mgConv.saveCount === mgConv.restoreCount &&
          hasNoGuardedHex(mgConv),
        'Moral Guide Lantern Halo renders golden-ivory halo + lantern crest, recent-conversion rays, lowPerf 0 gradients & reducedMotion parity'
      );
    }

    // =========================================================================
    // 6. All 5 Wire Formats Parity & Zero State Mutation
    // =========================================================================
    {
      const baseState = makeBaseState();
      baseState.day = 17;
      const bs = buildRichBiotechState(baseState);
      const is = buildRichIdeologyState(baseState);

      const bioJson = serializeBiotechXenogeneticsForSave(bs);
      const ideoJson = serializeIdeologyPreceptsForSave(is);
      const bioCompactObj = JSON.parse(bioJson) as Record<string, unknown>;
      const ideoCompactObj = JSON.parse(ideoJson) as Record<string, unknown>;

      const wireFixtures: Array<{ label: string; biotech: unknown; ideo: unknown }> = [
        { label: 'full state objects', biotech: bs, ideo: is },
        { label: 'compact save objects', biotech: bioCompactObj, ideo: ideoCompactObj },
        { label: 'JSON strings', biotech: bioJson, ideo: ideoJson },
        { label: '{ p } JSON-string wrappers', biotech: { p: bioJson }, ideo: { p: ideoJson } },
        {
          label: '{ p } compact-object wrappers',
          biotech: { p: bioCompactObj, ld: 17 },
          ideo: { p: ideoCompactObj, ld: 17 },
        },
      ];

      let baselineKey = '';
      for (const wf of wireFixtures) {
        const st = makeBaseState();
        st.day = 17;
        // Align colony pawn IDs & names with baseState
        const baseCols = baseState.pawns.filter((p) => p.faction === 'colony');
        const stCols = st.pawns.filter((p) => p.faction === 'colony');
        for (let idx = 0; idx < Math.min(baseCols.length, stCols.length); idx++) {
          stCols[idx].id = baseCols[idx].id;
          stCols[idx].name = baseCols[idx].name;
          stCols[idx].x = baseCols[idx].x;
          stCols[idx].y = baseCols[idx].y;
        }
        (st as unknown as Record<string, unknown>).livingExpansion = {
          biotechXeno: wf.biotech,
          ideologyPrecepts: wf.ideo,
        };

        const before = JSON.stringify(st);
        const vis = extractWave66BiotechIdeoVisualState(st);
        const after = JSON.stringify(st);

        check(after === before, `Wire format (${wf.label}) causes strictly 0 state mutation`);

        const mechTypesFound = new Set(vis?.combatMechs.map((m) => m.mechType) ?? []);
        const hasComaXeno = Boolean(vis?.xenohumans.some((x) => x.inImplantationComa));
        const hasActiveXeno = Boolean(vis?.xenohumans.some((x) => !x.inImplantationComa && x.geneCount >= 3));
        const expectedMechanitorId = baseCols[2]?.id ?? baseCols[0].id;
        const allMechsKeepMechanitor = Boolean(
          vis &&
            vis.combatMechs.length === 4 &&
            vis.combatMechs.every((m) => m.mechanitorId === expectedMechanitorId)
        );

        check(
          vis !== null &&
            vis.xenohumans.length === 2 &&
            hasActiveXeno &&
            hasComaXeno &&
            mechTypesFound.size === 4 &&
            allMechsKeepMechanitor &&
            vis.wastepackCluster !== null &&
            vis.wastepackCluster.frozenWastepacks === 2 &&
            vis.wastepackCluster.unfrozenWastepacks > 0 &&
            vis.wastepackCluster.tilePollutionPct > 0 &&
            vis.altar !== null &&
            vis.altar.hasAltar &&
            vis.altar.hasIdeogram &&
            vis.altar.enshrinedRelics.length === 3 &&
            vis.altar.ritualBeamActive &&
            vis.altar.recentRitualId === 'lantern_festival' &&
            vis.moralGuide !== null &&
            vis.moralGuide.colonistId === baseCols[0].id,
          `Wire format (${wf.label}) extracts 2 xenohumans (active + coma), all 4 mechs w/ full Mechanitor ID, frozen+unfrozen wastepacks, 3 enshrined relics, Lantern Festival ritual beam & Moral Guide`
        );

        if (vis) {
          const sigKey = JSON.stringify({
            x: vis.xenohumans.map((u) => [u.colonistId, u.inImplantationComa, u.geneCount, u.tileX.toFixed(3), u.tileY.toFixed(3)]),
            m: vis.combatMechs.map((m) => [m.mechId, m.mechType, m.mechanitorId, m.tileX.toFixed(3), m.tileY.toFixed(3)]),
            w: vis.wastepackCluster
              ? [
                  vis.wastepackCluster.frozenWastepacks,
                  vis.wastepackCluster.unfrozenWastepacks,
                  vis.wastepackCluster.tilePollutionPct,
                  vis.wastepackCluster.tileX.toFixed(3),
                  vis.wastepackCluster.tileY.toFixed(3),
                ]
              : null,
            a: vis.altar
              ? [
                  vis.altar.enshrinedRelics,
                  vis.altar.ritualBeamActive,
                  vis.altar.recentRitualId,
                  vis.altar.tileX.toFixed(3),
                  vis.altar.tileY.toFixed(3),
                ]
              : null,
            g: vis.moralGuide ? [vis.moralGuide.colonistId, vis.moralGuide.tileX.toFixed(3), vis.moralGuide.tileY.toFixed(3)] : null,
          });
          if (!baselineKey) {
            baselineKey = sigKey;
          } else {
            check(
              sigKey === baselineKey,
              `Wire format (${wf.label}) produces bit-identical extracted visual state & coordinates`
            );
          }
        }
      }

      // Verify frozen-only compact wire extracts frozenWastepacks > 0 & unfrozenWastepacks === 0
      const frozenBs = configureWastepackFreezer(
        {
          ...createBiotechXenogeneticsState({ day: 18 }),
          wastepacksStored: 6,
          tilePollutionPct: 0,
        },
        { freezerCapacity: 10, freezerPowered: true, freezerTempC: -10 }
      );
      const frozenSt = makeBaseState();
      frozenSt.day = 18;
      (frozenSt as unknown as Record<string, unknown>).livingExpansion = {
        biotechXeno: { p: serializeBiotechXenogeneticsForSave(frozenBs) },
      };
      const frozenVis = extractWave66BiotechIdeoVisualState(frozenSt);
      check(
        frozenVis !== null &&
          frozenVis.wastepackCluster !== null &&
          frozenVis.wastepackCluster.frozenWastepacks === 6 &&
          frozenVis.wastepackCluster.unfrozenWastepacks === 0 &&
          frozenVis.wastepackCluster.tilePollutionPct === 0,
        'Frozen-only compact { p } wire extracts 6 frozen / 0 unfrozen wastepacks & 0% pollution'
      );

      // 6b. Deep Edge-Case Coverage: All 5 Rituals, Tile/Placement Anchors, Real Conversion Pulse,
      //     Cross-Track Zero-Op Isolation, Dead/Away Skipping, 32-char IDs & NaN Safety
      const allRitualIds: Wave66IdeologyRitualId[] = [
        'lantern_festival',
        'duel_gladiator',
        'conversion_ceremony',
        'funeral_remembrance',
        'relic_veneration',
      ];
      for (const rId of allRitualIds) {
        const rRec = createRecordingCanvas();
        drawIdeologyAltarSanctuary25d(rRec.ctx, 320, 260, {
          hasAltar: true,
          hasIdeogram: true,
          enshrinedRelics: ['solar_chalice'],
          ritualBeamActive: true,
          recentRitualId: rId,
          ritualBeamIntensity: 0.9,
          timeSec: 5.5,
        });
        check(
          rRec.ops.length > 70 &&
            rRec.strokeStyles.has('#fef3c7') &&
            rRec.fillStyles.has('#fbbf24') &&
            rRec.nanCount === 0 &&
            rRec.saveCount === rRec.restoreCount &&
            hasNoGuardedHex(rRec),
          `Altar Ritual (${rId}) renders warm consecration beams & lantern motes cleanly (${rRec.ops.length} ops, Suite 203 clean)`
        );
      }

      // Explicit frontier_altar tile & cooler tile anchoring
      const anchorSt = makeBaseState();
      anchorSt.day = 19;
      const axTile = Math.floor(anchorSt.landing.x) + 3;
      const ayTile = Math.floor(anchorSt.landing.y) - 2;
      const cxTile = Math.floor(anchorSt.landing.x) - 3;
      const cyTile = Math.floor(anchorSt.landing.y) + 2;
      anchorSt.tiles[ayTile][axTile].structure = {
        type: 'frontier_altar' as unknown as NonNullable<GameState['tiles'][number][number]['structure']>['type'],
        hp: 160,
        maxHp: 160,
      };
      anchorSt.tiles[cyTile][cxTile].structure = {
        type: 'cooler',
        hp: 120,
        maxHp: 120,
      };
      (anchorSt as unknown as Record<string, unknown>).livingExpansion = {
        biotechXeno: {
          wastepacksStored: 4,
          freezerCapacity: 6,
          freezerPowered: true,
          freezerTempC: -6,
          tilePollutionPct: 0,
        },
        ideologyPrecepts: {
          day: 19,
          altar: { hasAltar: true, hasIdeogram: false, roomTier: 'decent', reliquarySlots: 3 },
          relics: {
            solar_chalice: { status: 'enshrined' },
          },
        },
      };
      const anchorVis = extractWave66BiotechIdeoVisualState(anchorSt);
      check(
        anchorVis !== null &&
          anchorVis.altar !== null &&
          Math.floor(anchorVis.altar.tileX) === axTile &&
          Math.floor(anchorVis.altar.tileY) === ayTile,
        'Explicit frontier_altar tile in state.tiles anchors Altar Sanctuary precisely on that tile'
      );
      check(
        anchorVis !== null &&
          anchorVis.wastepackCluster !== null &&
          Math.floor(anchorVis.wastepackCluster.tileX) === cxTile &&
          Math.floor(anchorVis.wastepackCluster.tileY) === cyTile &&
          anchorVis.wastepackCluster.frozenWastepacks === 4 &&
          anchorVis.wastepackCluster.unfrozenWastepacks === 0,
        'Explicit cooler tile in state.tiles anchors frozen Wastepacks precisely on that cooler tile'
      );

      // Wave 36 structuresTemp placement frontier_altar anchor
      const plSt = makeBaseState();
      plSt.day = 19;
      const plX = Math.floor(plSt.landing.x) + 4;
      const plY = Math.floor(plSt.landing.y) + 1;
      (plSt as unknown as Record<string, unknown>).livingExpansion = {
        structuresTemp: {
          placements: [{ id: 'frontier_altar', x: plX, y: plY }],
        },
        ideologyPrecepts: {
          day: 19,
          altar: { hasAltar: true, hasIdeogram: true, roomTier: 'very_impressive', reliquarySlots: 3 },
        },
      };
      const plVis = extractWave66BiotechIdeoVisualState(plSt);
      check(
        plVis !== null &&
          plVis.altar !== null &&
          Math.floor(plVis.altar.tileX) === plX &&
          Math.floor(plVis.altar.tileY) === plY,
        'Wave 36 structuresTemp frontier_altar placement anchors Altar Sanctuary cleanly'
      );

      // Real performMoralConversion activates Moral Guide recentConversionActive across compact save
      const convSt = makeBaseState();
      convSt.day = 20;
      const guidePawn = convSt.pawns[0];
      const dissenterPawn = convSt.pawns[1];
      let convIdeo = createIdeologyPreceptsState({ day: 20, seed: 6699 });
      convIdeo = registerIdeologyColonist(convIdeo, { id: guidePawn.id, name: guidePawn.name, certaintyPct: 95 });
      convIdeo = registerIdeologyColonist(convIdeo, {
        id: dissenterPawn.id,
        name: dissenterPawn.name,
        creedId: 'creed_outsider_band',
        creedName: 'Outsider Band',
        certaintyPct: 35,
      });
      convIdeo = assignMoralGuide(convIdeo, guidePawn.id).state;
      const convRes = performMoralConversion(convIdeo, {
        targetColonistId: dissenterPawn.id,
        guideColonistId: guidePawn.id,
        guideSocialSkill: 14,
      });
      check(convRes.result.ok, 'Real performMoralConversion executes cleanly for Moral Guide halo test');
      (convSt as unknown as Record<string, unknown>).livingExpansion = {
        ideologyPrecepts: serializeIdeologyPreceptsForSave(convRes.state),
      };
      const convVis = extractWave66BiotechIdeoVisualState(convSt);
      check(
        convVis !== null &&
          convVis.moralGuide !== null &&
          convVis.moralGuide.colonistId === guidePawn.id &&
          convVis.moralGuide.recentConversionActive === true,
        'Real performMoralConversion activates moralGuide.recentConversionActive across compact JSON save'
      );

      // Expired Altar Ritual (> 3 days ago, no active ritual mood) turns off ritual beams while keeping Altar & Relics
      const expRitualSt = makeBaseState();
      expRitualSt.day = 28;
      (expRitualSt as unknown as Record<string, unknown>).livingExpansion = {
        ideologyPrecepts: {
          day: 28,
          altar: { hasAltar: true, hasIdeogram: false, roomTier: 'decent', reliquarySlots: 3 },
          ritualLastPerformedDay: { lantern_festival: 20 },
          relics: { archon_codex: { status: 'enshrined' } },
          totalRitualsHeld: 1,
          colonists: [{ id: expRitualSt.pawns[0].id, ritualMoodDelta: 0, ritualMoodRemainingDays: 0 }],
        },
      };
      const expRitualVis = extractWave66BiotechIdeoVisualState(expRitualSt);
      check(
        expRitualVis !== null &&
          expRitualVis.altar !== null &&
          expRitualVis.altar.ritualBeamActive === false &&
          expRitualVis.altar.enshrinedRelics.length === 1 &&
          expRitualVis.altar.enshrinedRelics[0] === 'archon_codex',
        'Expired Altar Ritual (> 3 days old) clears ritual beams while preserving Altar Pedestal & enshrined Archon Codex'
      );

      // Strict Cross-Track Zero-Op Isolation (Biotech-only -> Ideology pass 0 ops; Ideology-only -> Biotech pass 0 ops)
      const bioOnlySt = makeBaseState();
      bioOnlySt.day = 18;
      (bioOnlySt as unknown as Record<string, unknown>).livingExpansion = {
        biotechXeno: { wastepacksStored: 4, unfrozenWastepacks: 4, tilePollutionPct: 20 },
      };
      const ideoZeroOnBio = createRecordingCanvas();
      const bioActiveOnBio = createRecordingCanvas();
      drawWave66IdeologyPreceptsFx(ideoZeroOnBio.ctx, bioOnlySt, undefined, 2.0, false, false);
      drawWave66BiotechXenoFx(bioActiveOnBio.ctx, bioOnlySt, undefined, 2.0, false, false);
      check(
        ideoZeroOnBio.ops.length === 0 && ideoZeroOnBio.saveCount === 0 && bioActiveOnBio.ops.length > 25,
        'Biotech-only state emits strictly 0 ops in drawWave66IdeologyPreceptsFx while rendering Biotech FX'
      );

      const ideoOnlySt = makeBaseState();
      ideoOnlySt.day = 18;
      (ideoOnlySt as unknown as Record<string, unknown>).livingExpansion = {
        ideologyPrecepts: {
          day: 18,
          altar: { hasAltar: true, hasIdeogram: false, roomTier: 'decent', reliquarySlots: 3 },
          moralGuideId: ideoOnlySt.pawns[0].id,
        },
      };
      const bioZeroOnIdeo = createRecordingCanvas();
      const ideoActiveOnIdeo = createRecordingCanvas();
      drawWave66BiotechXenoFx(bioZeroOnIdeo.ctx, ideoOnlySt, undefined, 2.0, false, false);
      drawWave66IdeologyPreceptsFx(ideoActiveOnIdeo.ctx, ideoOnlySt, undefined, 2.0, false, false);
      check(
        bioZeroOnIdeo.ops.length === 0 && bioZeroOnIdeo.saveCount === 0 && ideoActiveOnIdeo.ops.length > 35,
        'Ideology-only state emits strictly 0 ops in drawWave66BiotechXenoFx while rendering Ideology FX'
      );

      // Dead live pawns are skipped cleanly (dead Xenohuman & dead Moral Guide -> 0 ops)
      const deadSt = makeBaseState();
      deadSt.day = 18;
      deadSt.pawns[0].dead = true;
      (deadSt as unknown as Record<string, unknown>).livingExpansion = {
        biotechXeno: {
          colonists: [
            { id: deadSt.pawns[0].id, name: deadSt.pawns[0].name, xenogenes: ['robust'], alive: true },
          ],
        },
        ideologyPrecepts: {
          day: 18,
          altar: { hasAltar: false, hasIdeogram: false, roomTier: 'mediocre', reliquarySlots: 3 },
          moralGuideId: deadSt.pawns[0].id,
        },
      };
      const deadVis = extractWave66BiotechIdeoVisualState(deadSt);
      const deadCanvas = createRecordingCanvas();
      drawLiveWave66BiotechIdeoFx(deadCanvas.ctx, deadSt, undefined, 2.0, false, false);
      check(
        deadVis === null && deadCanvas.ops.length === 0 && deadCanvas.saveCount === 0,
        'Dead live camp pawns are cleanly skipped for Xenohuman DNA shimmer & Moral Guide halo (0 ops)'
      );

      // Full 32-char uid('col') ID preservation across compact save for Xenohuman, Mech & Moral Guide
      const id32St = makeBaseState();
      id32St.day = 21;
      const full32Id = 'col_1740823912_wave66_biotech99'; // 31 chars (realistic uid('col') <= 32)
      id32St.pawns[0].id = full32Id;
      let bs32 = createBiotechXenogeneticsState({ day: 21, stockpile: { steel: 800, components: 20, mechlinks: 1, basicSubcores: 2 } });
      bs32 = registerBiotechColonist(bs32, { id: full32Id, name: id32St.pawns[0].name, endogenes: ['robust'] }).state;
      bs32 = assignMechanitor(bs32, { colonistId: full32Id, consumeMechlinkItem: true }).state;
      bs32 = gestateCombatMech(bs32, { mechanitorId: full32Id, mechType: 'militor', gestatorPowered: true, availablePowerW: 800 }).state;
      let is32 = createIdeologyPreceptsState({ day: 21 });
      is32 = registerIdeologyColonist(is32, { id: full32Id, name: id32St.pawns[0].name, certaintyPct: 90 });
      is32 = assignMoralGuide(is32, full32Id).state;
      (id32St as unknown as Record<string, unknown>).livingExpansion = {
        biotechXeno: serializeBiotechXenogeneticsForSave(bs32),
        ideologyPrecepts: serializeIdeologyPreceptsForSave(is32),
      };
      const vis32 = extractWave66BiotechIdeoVisualState(id32St);
      check(
        vis32 !== null &&
          vis32.xenohumans.some((x) => x.colonistId === full32Id) &&
          vis32.combatMechs.some((m) => m.mechanitorId === full32Id) &&
          vis32.moralGuide?.colonistId === full32Id,
        'Full 31-32 char colonist IDs are preserved losslessly across compact JSON wire for Xenohumans, Combat Mechs & Moral Guide'
      );

      // Genes Regrowing recovery shimmer (genesRegrowingDays > 0 on Baseliner donor)
      const regrowSt = makeBaseState();
      regrowSt.day = 18;
      (regrowSt as unknown as Record<string, unknown>).livingExpansion = {
        biotechXeno: {
          colonists: [
            {
              id: regrowSt.pawns[0].id,
              name: regrowSt.pawns[0].name,
              endogenes: [],
              xenogenes: [],
              genesRegrowingDays: 3,
              alive: true,
            },
          ],
        },
      };
      const regrowVis = extractWave66BiotechIdeoVisualState(regrowSt);
      check(
        regrowVis !== null &&
          regrowVis.xenohumans.length === 1 &&
          regrowVis.xenohumans[0].genesRegrowingDays === 3 &&
          regrowVis.xenohumans[0].inImplantationComa === false,
        'Colonist with genesRegrowingDays > 0 cleanly extracts for Biotech DNA recovery shimmer'
      );

      // Non-finite coordinate safety across ALL 5 exported 2.5D primitive drawers
      const nanAll = createRecordingCanvas();
      drawXenogermDnaHelix25d(nanAll.ctx, Number.POSITIVE_INFINITY, 100, {});
      drawBiotechCombatMech25d(nanAll.ctx, Number.NaN, 100, { mechType: 'diabolus' });
      drawWastepackClusterAndPollution25d(nanAll.ctx, 100, Number.NaN, { wastepacksStored: 5, unfrozenWastepacks: 5 });
      drawIdeologyAltarSanctuary25d(nanAll.ctx, Number.NEGATIVE_INFINITY, 100, { hasAltar: true, ritualBeamActive: true });
      drawMoralGuideLanternHalo25d(nanAll.ctx, 100, Number.NaN, { recentConversionActive: true });
      check(
        nanAll.ops.length === 0 && nanAll.nanCount === 0 && nanAll.saveCount === 0,
        'All 5 exported Wave 66 2.5D primitive drawers emit strictly 0 ops & 0 NaN on non-finite coordinates'
      );
    }

    // =========================================================================
    // 7. Live Passes, Camera Culling, lowPerf, reducedMotion, Full renderGame &
    //    Zero Mutation + Suite 203/367/371/379/387 Compatibility
    // =========================================================================
    {
      const liveState = makeBaseState();
      liveState.day = 17;
      const bs = buildRichBiotechState(liveState);
      const is = buildRichIdeologyState(liveState);

      (liveState as unknown as Record<string, unknown>).livingExpansion = {
        biotechXeno: JSON.parse(serializeBiotechXenogeneticsForSave(bs)),
        ideologyPrecepts: JSON.parse(serializeIdeologyPreceptsForSave(is)),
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

      // 7a. Standalone drawWave66BiotechXenoFx & drawWave66IdeologyPreceptsFx
      const bioPassA = createRecordingCanvas(1200, 900);
      const bioPassB = createRecordingCanvas(1200, 900);
      drawWave66BiotechXenoFx(bioPassA.ctx, liveState, fullCam, 11.2, false, false);
      drawWave66BiotechXenoFx(bioPassB.ctx, liveState, fullCam, 11.2, false, false);
      check(
        bioPassA.ops.length > 220 &&
          bioPassA.ops.join('|') === bioPassB.ops.join('|') &&
          bioPassA.strokeStyles.has('#10b981') &&
          bioPassA.strokeStyles.has('#22d3ee') &&
          bioPassA.strokeStyles.has('#f59e0b') &&
          bioPassA.strokeStyles.has('#84cc16') &&
          bioPassA.fillStyles.has('#bae6fd') &&
          bioPassA.fillStyles.has('#eab308') &&
          bioPassA.fillStyles.has('#fef08a') &&
          bioPassA.nanCount === 0 &&
          bioPassA.saveCount === bioPassA.restoreCount &&
          bioPassA.shadowBlurMax === 0 &&
          hasNoGuardedHex(bioPassA),
        `drawWave66BiotechXenoFx renders DNA helix, coma pulse, all 4 combat mechs & mixed wastepacks deterministically (${bioPassA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203/Wave 21 clean)`
      );

      const ideoPassA = createRecordingCanvas(1200, 900);
      const ideoPassB = createRecordingCanvas(1200, 900);
      drawWave66IdeologyPreceptsFx(ideoPassA.ctx, liveState, fullCam, 11.2, false, false);
      drawWave66IdeologyPreceptsFx(ideoPassB.ctx, liveState, fullCam, 11.2, false, false);
      check(
        ideoPassA.ops.length > 120 &&
          ideoPassA.ops.join('|') === ideoPassB.ops.join('|') &&
          ideoPassA.fillStyles.has('#fefce8') &&
          ideoPassA.fillStyles.has('#fde047') &&
          ideoPassA.fillStyles.has('#38bdf8') &&
          ideoPassA.strokeStyles.has('#2563eb') &&
          ideoPassA.strokeStyles.has('#fef3c7') &&
          ideoPassA.nanCount === 0 &&
          ideoPassA.saveCount === ideoPassA.restoreCount &&
          ideoPassA.shadowBlurMax === 0 &&
          hasNoGuardedHex(ideoPassA),
        `drawWave66IdeologyPreceptsFx renders Altar Pedestal, 3 Sacred Relic halos, Ritual Beams & Moral Guide Halo deterministically (${ideoPassA.ops.length} ops, Suite 203/Wave 21 clean)`
      );

      // 7b. Unified drawLiveWave66BiotechIdeoFx lowPerf & reducedMotion
      const unifiedFull = createRecordingCanvas(1200, 900);
      drawLiveWave66BiotechIdeoFx(unifiedFull.ctx, liveState, fullCam, 11.2, false, false);
      const unifiedLp = createRecordingCanvas(1200, 900);
      drawLiveWave66BiotechIdeoFx(unifiedLp.ctx, liveState, fullCam, 11.2, true, false);
      check(
        unifiedLp.gradientCount === 0 &&
          unifiedLp.shadowBlurMax === 0 &&
          unifiedLp.ops.length > 180 &&
          unifiedLp.ops.length < unifiedFull.ops.length &&
          unifiedLp.nanCount === 0 &&
          unifiedLp.saveCount === unifiedLp.restoreCount &&
          hasNoGuardedHex(unifiedLp),
        `drawLiveWave66BiotechIdeoFx lowPerf emits 0 gradients & 0 shadowBlur (${unifiedLp.ops.length} < ${unifiedFull.ops.length} ops)`
      );

      const unifiedRm1 = createRecordingCanvas(1200, 900);
      const unifiedRm2 = createRecordingCanvas(1200, 900);
      drawLiveWave66BiotechIdeoFx(unifiedRm1.ctx, liveState, fullCam, 3.0, false, true);
      drawLiveWave66BiotechIdeoFx(unifiedRm2.ctx, liveState, fullCam, 88.4, false, true);
      check(
        unifiedRm1.ops.join('|') === unifiedRm2.ops.join('|') && unifiedRm1.nanCount === 0,
        'drawLiveWave66BiotechIdeoFx reducedMotion is bit-exact frame-invariant across timestamps'
      );

      // 7c. Camera Viewport Culling (off-screen emits strictly 0 ops; NaN camera emits 0 ops)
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
      const culledBio = createRecordingCanvas(320, 240);
      drawWave66BiotechXenoFx(culledBio.ctx, liveState, offscreenCam, 11.2, false, false);
      const culledIdeo = createRecordingCanvas(320, 240);
      drawWave66IdeologyPreceptsFx(culledIdeo.ctx, liveState, offscreenCam, 11.2, false, false);
      check(
        culledBio.ops.length === 0 &&
          culledBio.saveCount === 0 &&
          culledIdeo.ops.length === 0 &&
          culledIdeo.saveCount === 0,
        'Camera viewport culling emits strictly 0 ops & 0 save/restore when Biotech & Ideology entities are off-screen'
      );

      const nanCam = createRecordingCanvas(320, 240);
      drawLiveWave66BiotechIdeoFx(
        nanCam.ctx,
        liveState,
        { x: Number.NaN, y: 120, zoom: 1.0 },
        5.0,
        false,
        false
      );
      check(
        nanCam.ops.length === 0 && nanCam.nanCount === 0 && nanCam.saveCount === nanCam.restoreCount,
        'Non-finite NaN camera safely emits strictly 0 ops & 0 NaN'
      );

      // 7d. Full renderGame end-to-end parity, zero mutation, Suite 203/Wave 21 clean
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
        `Full renderGame with live Wave 66 Biotech + Ideology FX achieves deterministic parity (${rgA.ops.length} ops, 0 NaN, balanced save/restore, Suite 203/Wave 21 clean)`
      );

      check(
        JSON.stringify(liveState) === snapBefore,
        'All Wave 66 live passes and full renderGame cause strictly 0 state mutation'
      );

      // Day-1 clean full renderGame stays deterministic, 0 NaN, Suite 203/Wave 21 clean & 0 mutation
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
    `Strictly 0 Math.random() calls across all Wave 66 render passes (got ${randomCalls})`
  );

  // =========================================================================
  // 8. Static Renderer Source Hygiene Audit (0 RNG, 0 Bridge, 0 Guarded Hexes)
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const forbiddenRng = 'Math' + '.random';
    const forbiddenBridge = 'liveRuntime' + 'Bridge';
    const w66Idx = src.indexOf('Wave 66 Track 4: 2.5D Volumetric Biotech Xenogenetics');
    const w66Slice = w66Idx >= 0 ? src.slice(w66Idx).toLowerCase() : '';

    check(
      !src.includes(forbiddenRng),
      'src/game/renderer.ts contains 0 occurrences of forbidden Math.random()'
    );
    check(
      !src.includes(forbiddenBridge),
      'src/game/renderer.ts contains 0 occurrences of forbidden liveRuntimeBridge'
    );
    check(
      w66Idx >= 0 &&
        src.includes('export function extractWave66BiotechIdeoVisualState') &&
        src.includes('export function drawWave66BiotechXenoFx') &&
        src.includes('export function drawWave66IdeologyPreceptsFx') &&
        src.includes('export function drawLiveWave66BiotechIdeoFx') &&
        src.includes('export function computeWave66CombatMechPosition') &&
        src.includes('export function drawXenogermDnaHelix25d') &&
        src.includes('export function drawBiotechCombatMech25d') &&
        src.includes('export function drawWastepackClusterAndPollution25d') &&
        src.includes('export function drawIdeologyAltarSanctuary25d') &&
        src.includes('export function drawMoralGuideLanternHalo25d'),
      'All Wave 66 Track 4 pure deterministic 2.5D helpers are exported from src/game/renderer.ts'
    );
    check(
      w66Slice.length > 0 &&
        !w66Slice.includes(SUITE_203_GUARDED_HEXES[0]) &&
        !w66Slice.includes(SUITE_203_GUARDED_HEXES[1]) &&
        !w66Slice.includes(SUITE_203_GUARDED_HEXES[2]) &&
        !w66Slice.includes(WAVE_21_FROST_HEX),
      'Wave 66 Track 4 renderer section contains 0 Suite 203 guarded hexes and 0 Wave 21 frost sentinel hexes'
    );
    check(
      !w66Slice.includes('shadowblur'),
      'Wave 66 Track 4 renderer section sets 0 shadowBlur properties'
    );
  }

  const passed = failed === 0;
  const summary = passed
    ? `Wave 66 Track 4 2.5D Volumetric Biotech Xenogenetics, 4 Combat Mechs, Toxic/Frozen Wastepacks & Deep Ideology Altar Sanctuary / Sacred Relics / Ritual Beams / Moral Guide Halo FX: ${assertions}/${assertions} assertions passed (emerald-cyan DNA helix shimmer + 2-day warm amber implantation coma pulse, all 4 shaded 2.5D combat mechs militor/scorcher/tunneler/diabolus w/ zero-teleport orbital positioning, unfrozen lime-olive wastepacks + pollution haze vs crisp frost-blue frozen highlight, golden-ivory Altar Pedestal w/ 1..3 orbiting golden/sapphire Sacred Relic halos, rising warm Altar Ritual Lantern beams, Moral Guide Lantern Halo, all 5 wire formats, Day-1 zero-op, camera culling, lowPerf 0 gradients/0 shadowBlur, reducedMotion parity, 0 Math.random, 0 NaN, balanced save/restore, 0 mutation, 0 bridge imports, Suite 203/367/371/379/387 clean).`
    : `Wave 66 Track 4 2.5D Biotech/Ideology FX: ${assertions - failed}/${assertions} passed, ${failed} failed (${failures.slice(0, 6).join('; ')})`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  (process.argv[1].includes('wave66RendererBiotechIdeoFx') ||
    process.argv[1].includes('w66_renderer_biotech_ideo_fx'));

if (isDirectRun) {
  const res = runWave66RendererBiotechIdeoFxTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
