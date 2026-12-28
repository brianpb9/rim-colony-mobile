import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE34_FORBIDDEN_LAB_INVENTION_IDS,
  WAVE34_POWER_ARMOR_TIERS,
  drawColonistPowerArmorOverlay,
  drawForbiddenLabMarvelSprite,
  drawNemesisRivalBadge,
  renderGame,
  resolveColonistPowerArmorOverlay,
  type ForbiddenLabMarvelId,
  type PowerArmorVisualTier,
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

function makeCleanGrassMapState(seed = 340201): GameState {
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

  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, 1);
  if (state.pawns[0]) {
    state.pawns[0].x = 12.5;
    state.pawns[0].y = 12.5;
    state.pawns[0].dead = false;
    state.pawns[0].downed = false;
    state.pawns[0].helmet = undefined;
    state.pawns[0].worn = undefined;
  }
  return state;
}

export function runWave34ArmorMarvels25dTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`  [FAIL] wave34ArmorMarvels25d: ${label}`);
    }
  };

  // 1. Power Armor Overlay: all 4 tiers render distinctly, deterministically, with 0 NaN & balanced save/restore
  check(
    WAVE34_POWER_ARMOR_TIERS.length === 4 &&
      WAVE34_POWER_ARMOR_TIERS.includes('flak') &&
      WAVE34_POWER_ARMOR_TIERS.includes('recon') &&
      WAVE34_POWER_ARMOR_TIERS.includes('marine') &&
      WAVE34_POWER_ARMOR_TIERS.includes('cataphract'),
    'WAVE34_POWER_ARMOR_TIERS exposes all 4 armor tiers (flak, recon, marine, cataphract)'
  );

  const tierSignatures = new Set<string>();
  const expectedTierColors: Record<PowerArmorVisualTier, string> = {
    flak: '#f59e0b',
    recon: '#22d3ee',
    marine: '#3b82f6',
    cataphract: '#fde047',
  };

  for (const tier of WAVE34_POWER_ARMOR_TIERS) {
    const recA = createRecordingCanvas();
    const recB = createRecordingCanvas();
    drawColonistPowerArmorOverlay(recA.ctx, tier, 0, -1.2, 4.5, false);
    drawColonistPowerArmorOverlay(recB.ctx, tier, 0, -1.2, 4.5, false);

    check(recA.ops.length > 8, `power armor '${tier}' emits substantive 2.5D canvas ops`);
    check(recA.nanCount === 0, `power armor '${tier}' emits 0 NaN arguments`);
    check(recA.saveCount > 0 && recA.saveCount === recA.restoreCount, `power armor '${tier}' balances save/restore`);
    check(
      recA.ops.join('\n') === recB.ops.join('\n'),
      `power armor '${tier}' is byte-for-byte deterministic across runs`
    );
    check(
      recA.fillStyles.has(expectedTierColors[tier]),
      `power armor '${tier}' paints signature color ${expectedTierColors[tier]}`
    );
    tierSignatures.add(recA.ops.join('|'));
  }
  check(tierSignatures.size === 4, 'All 4 power armor tiers produce distinct 2.5D silhouettes/ops');

  // 2. Shield Belt Dome (#38bdf8): renders translucent cyan dome, culls pulsing ripple in lowPerf, no-op when unequipped
  {
    const noneRec = createRecordingCanvas();
    drawColonistPowerArmorOverlay(noneRec.ctx, null, 0, 0, 3.0, false);
    check(noneRec.ops.length === 0, 'drawColonistPowerArmorOverlay is a zero-op when tier=null and shieldPct=0');

    const shieldHi = createRecordingCanvas();
    const shieldLo = createRecordingCanvas();
    const shieldHi2 = createRecordingCanvas();
    drawColonistPowerArmorOverlay(shieldHi.ctx, 'cataphract', 0.85, -0.5, 2.3, false);
    drawColonistPowerArmorOverlay(shieldHi2.ctx, 'cataphract', 0.85, -0.5, 2.3, false);
    drawColonistPowerArmorOverlay(shieldLo.ctx, 'cataphract', 0.85, -0.5, 2.3, true);

    check(shieldHi.nanCount === 0 && shieldLo.nanCount === 0, 'Shield Belt dome emits 0 NaNs in normal & lowPerf');
    check(shieldHi.strokeStyles.has('#38bdf8'), 'Shield Belt dome strokes glowing cyan rim #38bdf8');
    check(
      Array.from(shieldHi.fillStyles).some((c) => c.startsWith('rgba(56, 189, 248,')),
      'Shield Belt dome fills translucent cyan rgba(56, 189, 248, ...)'
    );
    check(
      shieldHi.ops.join('\n') === shieldHi2.ops.join('\n'),
      'Shield Belt dome is byte-for-byte deterministic'
    );
    check(
      shieldLo.ops.length < shieldHi.ops.length,
      `Shield Belt dome culls pulsing ripple & aura in lowPerf (${shieldLo.ops.length} < ${shieldHi.ops.length})`
    );

    // Standalone shield belt (no power armor tier)
    const standaloneShield = createRecordingCanvas();
    drawColonistPowerArmorOverlay(standaloneShield.ctx, null, 0.5, 0, 1.2, false);
    check(
      standaloneShield.ops.length > 8 && standaloneShield.strokeStyles.has('#38bdf8') && standaloneShield.nanCount === 0,
      'Standalone Shield Belt dome draws cleanly without power armor tier'
    );

    // Non-finite inputs safety
    const nanRec = createRecordingCanvas();
    drawColonistPowerArmorOverlay(nanRec.ctx, 'marine', Number.NaN, Number.NaN, Number.POSITIVE_INFINITY, false);
    check(nanRec.nanCount === 0 && nanRec.saveCount === nanRec.restoreCount, 'Power Armor overlay sanitizes NaN/Infinity inputs');
  }

  // 3. Forbidden Lab Marvels: all 6 inventions render distinctly, animate deterministically, and cull in lowPerf
  check(
    WAVE34_FORBIDDEN_LAB_INVENTION_IDS.length === 6,
    'WAVE34_FORBIDDEN_LAB_INVENTION_IDS exposes all 6 Forbidden Lab inventions'
  );

  const marvelSignatures = new Set<string>();
  for (const invId of WAVE34_FORBIDDEN_LAB_INVENTION_IDS) {
    const hiA = createRecordingCanvas();
    const hiB = createRecordingCanvas();
    const hiLater = createRecordingCanvas();
    const lo = createRecordingCanvas();

    drawForbiddenLabMarvelSprite(hiA.ctx, 160, 128, invId, 1.4, false);
    drawForbiddenLabMarvelSprite(hiB.ctx, 160, 128, invId, 1.4, false);
    drawForbiddenLabMarvelSprite(hiLater.ctx, 160, 128, invId, 3.9, false);
    drawForbiddenLabMarvelSprite(lo.ctx, 160, 128, invId, 1.4, true);

    check(hiA.ops.length > 15, `Forbidden Lab marvel '${invId}' emits rich 2.5D canvas ops`);
    check(hiA.nanCount === 0 && lo.nanCount === 0, `Forbidden Lab marvel '${invId}' emits 0 NaNs`);
    check(
      hiA.saveCount > 0 && hiA.saveCount === hiA.restoreCount && lo.saveCount === lo.restoreCount,
      `Forbidden Lab marvel '${invId}' balances save/restore in normal & lowPerf`
    );
    check(
      hiA.ops.join('\n') === hiB.ops.join('\n'),
      `Forbidden Lab marvel '${invId}' is byte-for-byte deterministic`
    );
    check(
      lo.ops.length < hiA.ops.length,
      `Forbidden Lab marvel '${invId}' culls ambient VFX in lowPerf (${lo.ops.length} < ${hiA.ops.length})`
    );
    check(
      hiA.ops.join('\n') !== hiLater.ops.join('\n'),
      `Forbidden Lab marvel '${invId}' animates deterministically over time`
    );
    marvelSignatures.add(hiA.ops.join('|'));
  }
  check(marvelSignatures.size === 6, 'All 6 Forbidden Lab marvels produce distinct 2.5D sprites');

  {
    const badCoordRec = createRecordingCanvas();
    drawForbiddenLabMarvelSprite(badCoordRec.ctx, Number.NaN, 100, 'neural_dream_loom' as ForbiddenLabMarvelId, 1.0, false);
    check(badCoordRec.ops.length === 0 && badCoordRec.nanCount === 0, 'Forbidden Lab marvel bails cleanly on non-finite px/py');
  }

  // 4. Exiled Nemesis Rival Crest: deterministic, cyan bionic eye + ember blades, lowPerf culling, NaN-safe
  {
    const hiA = createRecordingCanvas();
    const hiB = createRecordingCanvas();
    const hiLater = createRecordingCanvas();
    const lo = createRecordingCanvas();

    drawNemesisRivalBadge(hiA.ctx, 220, 96, 0.8, false);
    drawNemesisRivalBadge(hiB.ctx, 220, 96, 0.8, false);
    drawNemesisRivalBadge(hiLater.ctx, 220, 96, 1.7, false);
    drawNemesisRivalBadge(lo.ctx, 220, 96, 0.8, true);

    check(hiA.ops.length > 12, 'Exiled Nemesis Rival Crest emits crisp 2.5D canvas ops');
    check(hiA.nanCount === 0 && lo.nanCount === 0, 'Exiled Nemesis Rival Crest emits 0 NaNs');
    check(hiA.saveCount > 0 && hiA.saveCount === hiA.restoreCount, 'Exiled Nemesis Rival Crest balances save/restore');
    check(hiA.ops.join('\n') === hiB.ops.join('\n'), 'Exiled Nemesis Rival Crest is byte-for-byte deterministic');
    check(hiA.ops.join('\n') !== hiLater.ops.join('\n'), 'Exiled Nemesis Rival Crest hovers deterministically over time');
    check(
      lo.ops.length < hiA.ops.length,
      `Exiled Nemesis Rival Crest culls threat aura in lowPerf (${lo.ops.length} < ${hiA.ops.length})`
    );
    check(
      hiA.fillStyles.has('#38bdf8') && hiA.fillStyles.has('#0f172a') && hiA.strokeStyles.has('#f59e0b'),
      'Exiled Nemesis Rival Crest paints bionic cyan core (#38bdf8), obsidian shield (#0f172a) & gold trim (#f59e0b)'
    );
    check(
      !hiA.fillStyles.has('#e11d48') && !hiA.fillStyles.has('#dc2626') && !hiA.fillStyles.has('#4338ca'),
      'Exiled Nemesis Rival Crest avoids Suite 203 guarded colors (#e11d48, #dc2626, #4338ca)'
    );

    const badCoordRec = createRecordingCanvas();
    drawNemesisRivalBadge(badCoordRec.ctx, 100, Number.NaN, 1.0, false);
    check(badCoordRec.ops.length === 0 && badCoordRec.nanCount === 0, 'Exiled Nemesis Rival Crest bails cleanly on non-finite x/y');
  }

  // 5. Passive live wiring in drawPawnBody & Suite 203 empty-map regression guard
  {
    const baseState = makeCleanGrassMapState();
    const colonist = baseState.pawns[0] as Pawn;

    check(
      resolveColonistPowerArmorOverlay(baseState, colonist) === null,
      'Unequipped colonist resolves to null Power Armor overlay (zero visual change)'
    );

    const camera = { x: 12.5 * TILE_SIZE, y: 12.5 * TILE_SIZE, zoom: 1.0 };
    const emptyRec = createRecordingCanvas();
    renderGame(emptyRec.ctx, 960, 640, baseState, camera, [], { mode: 'select' }, null, false, false, false);
    check(emptyRec.nanCount === 0, 'Clean grass map renderGame emits 0 NaNs');
    check(
      !emptyRec.fillStyles.has('#e11d48') &&
        !emptyRec.fillStyles.has('#dc2626') &&
        !emptyRec.fillStyles.has('#4338ca'),
      'Suite 203 regression guard: clean grass map never paints #e11d48, #dc2626, or #4338ca'
    );

    // Equip Cataphract armor + active Shield Belt via livingExpansion.weaponsArmor.loadouts
    const equippedState = makeCleanGrassMapState();
    const eqColonist = equippedState.pawns[0] as Pawn;
    (equippedState as unknown as Record<string, unknown>).livingExpansion = {
      weaponsArmor: {
        loadouts: {
          [eqColonist.id]: {
            armor: { id: 'cataphract_armor', progressionTier: 'cataphract' },
            shieldBelt: { energy: 72, maxEnergy: 90, broken: false },
          },
        },
      },
    };

    const resolved = resolveColonistPowerArmorOverlay(equippedState, eqColonist);
    check(
      resolved !== null && resolved.tier === 'cataphract' && Math.abs(resolved.shieldPct - 0.8) < 1e-6,
      'resolveColonistPowerArmorOverlay reads livingExpansion.weaponsArmor.loadouts accurately'
    );

    const eqRec = createRecordingCanvas();
    renderGame(eqRec.ctx, 960, 640, equippedState, camera, [], { mode: 'select' }, null, false, false, false);
    check(eqRec.nanCount === 0, 'Equipped colonist live renderGame emits 0 NaNs');
    check(
      eqRec.ops.length > emptyRec.ops.length && eqRec.strokeStyles.has('#38bdf8'),
      'Live drawPawnBody paints Power Armor & #38bdf8 Shield Belt dome when equipped'
    );

    // Dead colonist returns null overlay
    eqColonist.dead = true;
    check(
      resolveColonistPowerArmorOverlay(equippedState, eqColonist) === null,
      'Dead colonist suppresses Power Armor overlay cleanly'
    );
  }

  // 6. Static source audit on Wave 34 section in renderer.ts (0 Math.random(), 0 Suite 203 guarded colors)
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const markerIdx = src.indexOf('WAVE 34 TRACK 2:');
    check(markerIdx > 0, 'WAVE 34 TRACK 2 section marker found in src/game/renderer.ts');
    const wave34Slice = markerIdx > 0 ? src.slice(markerIdx) : '';
    check(!wave34Slice.includes('Math.random'), 'Wave 34 renderer code contains 0 Math.random() calls');
    check(
      !wave34Slice.toLowerCase().includes('#e11d48') &&
        !wave34Slice.toLowerCase().includes('#dc2626') &&
        !wave34Slice.toLowerCase().includes('#4338ca'),
      'Wave 34 renderer code contains 0 Suite 203 guarded hex colors (#e11d48, #dc2626, #4338ca)'
    );
  }

  console.log(`Wave 34 Armor & Marvels 2.5D tests: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}
