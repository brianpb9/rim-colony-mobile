import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE39_HELPER_MECH_KINDS,
  WAVE39_MECHS_COURT_IDS,
  drawLiveMechsCourt,
  drawNobleStewardCirclet,
  drawSchemerIntrigueWhisper,
  drawWave39HelperMechSprite,
  drawWave39MechsCourtSprite,
  isWave39HelperMechType,
  isWave39MechsCourtType,
  renderGame,
  resolvePawnNorlandCourtVisual,
  type Wave39HelperMechKind,
  type Wave39MechsCourtId,
} from '../src/game/renderer';
import type { GameState, Structure } from '../src/game/types';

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

function makeCleanGrassMapState(seed = 390301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Norland Bastion',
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
  state.gameTime = 720.5;
  state.day = 14;
  state.hour = 12;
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

  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, 2);
  if (state.pawns[0]) {
    state.pawns[0].x = 11.5;
    state.pawns[0].y = 12.5;
    state.pawns[0].dead = false;
    state.pawns[0].downed = false;
    state.pawns[0].helmet = undefined;
    state.pawns[0].worn = undefined;
  }
  if (state.pawns[1]) {
    state.pawns[1].x = 14.5;
    state.pawns[1].y = 12.5;
    state.pawns[1].dead = false;
    state.pawns[1].downed = false;
    state.pawns[1].helmet = undefined;
    state.pawns[1].worn = undefined;
  }
  return state;
}

function hasNoSuite203GuardedHex(rec: RecordedCanvas): boolean {
  return (
    !rec.fillStyles.has('#e11d48') &&
    !rec.fillStyles.has('#dc2626') &&
    !rec.fillStyles.has('#4338ca') &&
    !rec.strokeStyles.has('#e11d48') &&
    !rec.strokeStyles.has('#dc2626') &&
    !rec.strokeStyles.has('#4338ca')
  );
}

export function runWave39MechsCourt25dTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`  [FAIL] wave39MechsCourt25d: ${label}`);
    }
  };

  // 1. Catalog coverage & type guards
  check(
    WAVE39_MECHS_COURT_IDS.length === 4,
    `WAVE39_MECHS_COURT_IDS exposes all 4 mech sprites (got ${WAVE39_MECHS_COURT_IDS.length})`
  );
  check(
    WAVE39_HELPER_MECH_KINDS.length === 3,
    `WAVE39_HELPER_MECH_KINDS exposes all 3 helper mechs (got ${WAVE39_HELPER_MECH_KINDS.length})`
  );
  for (const id of WAVE39_MECHS_COURT_IDS) {
    check(isWave39MechsCourtType(id), `isWave39MechsCourtType('${id}') returns true`);
  }
  for (const kind of WAVE39_HELPER_MECH_KINDS) {
    check(isWave39HelperMechType(kind), `isWave39HelperMechType('${kind}') returns true`);
  }
  check(!isWave39HelperMechType('mech_gestator'), "isWave39HelperMechType('mech_gestator') returns false");
  check(!isWave39MechsCourtType('void_monolith'), "isWave39MechsCourtType('void_monolith') returns false");
  check(!isWave39MechsCourtType(null), 'isWave39MechsCourtType(null) returns false');

  // 2. All 4 sprites render distinctly, deterministically, with 0 NaN, balanced save/restore & 0 Suite 203 hexes
  const signatures = new Set<string>();
  const expectedColors: Record<Wave39MechsCourtId, string[]> = {
    mech_gestator: ['#083344', '#22d3ee', '#a5f3fc', '#334155'],
    agrihand: ['#059669', '#10b981', '#34d399', '#6ee7b7'],
    lifter: ['#d97706', '#f59e0b', '#fbbf24', '#fde68a'],
    constructoid: ['#0284c7', '#0ea5e9', '#38bdf8', '#bae6fd'],
  };

  for (const kind of WAVE39_MECHS_COURT_IDS) {
    const recA = createRecordingCanvas();
    const recB = createRecordingCanvas();
    const opts = {
      powered: true,
      gestating: 'agrihand',
      progress: 0.72,
      active: true,
      carrying: true,
      welding: true,
      time: 3.5,
      lowPerf: false,
      reducedMotion: false,
      tileX: 8,
      tileY: 9,
    };
    drawWave39MechsCourtSprite(recA.ctx, kind, 256, 288, opts);
    drawWave39MechsCourtSprite(recB.ctx, kind, 256, 288, opts);

    check(recA.ops.length > 15, `sprite '${kind}' emits substantive 2.5D canvas ops`);
    check(recA.nanCount === 0, `sprite '${kind}' emits 0 NaN arguments`);
    check(recA.saveCount > 0 && recA.saveCount === recA.restoreCount, `sprite '${kind}' balances save/restore`);
    check(recA.ops.join('\n') === recB.ops.join('\n'), `sprite '${kind}' is byte-for-byte deterministic`);
    for (const hex of expectedColors[kind]) {
      check(recA.fillStyles.has(hex), `sprite '${kind}' paints signature color ${hex}`);
    }
    check(hasNoSuite203GuardedHex(recA), `sprite '${kind}' avoids Suite 203 guarded colors`);
    signatures.add(recA.ops.join('|'));
  }
  check(signatures.size === 4, `All 4 Wave 39 mech sprites produce distinct silhouettes (got ${signatures.size})`);

  // 3. mech_gestator: rising bubble motes animate across time, freeze in reducedMotion, powered vs unpowered, lowPerf culls aura
  {
    const gT0 = createRecordingCanvas();
    const gT1 = createRecordingCanvas();
    const gReducedA = createRecordingCanvas();
    const gReducedB = createRecordingCanvas();
    const gUnpowered = createRecordingCanvas();
    const gLowPerf = createRecordingCanvas();

    drawWave39MechsCourtSprite(gT0.ctx, 'mech_gestator', 96, 96, { powered: true, time: 1.0, lowPerf: false });
    drawWave39MechsCourtSprite(gT1.ctx, 'mech_gestator', 96, 96, { powered: true, time: 2.25, lowPerf: false });
    drawWave39MechsCourtSprite(gReducedA.ctx, 'mech_gestator', 96, 96, { powered: true, time: 1.0, reducedMotion: true });
    drawWave39MechsCourtSprite(gReducedB.ctx, 'mech_gestator', 96, 96, { powered: true, time: 9.7, reducedMotion: true });
    drawWave39MechsCourtSprite(gUnpowered.ctx, 'mech_gestator', 96, 96, { powered: false, time: 1.0 });
    drawWave39MechsCourtSprite(gLowPerf.ctx, 'mech_gestator', 96, 96, { powered: true, time: 1.0, lowPerf: true });

    check(gT0.ops.join('|') !== gT1.ops.join('|'), 'mech_gestator rising bubble motes animate deterministically over time');
    check(
      gReducedA.ops.join('|') === gReducedB.ops.join('|'),
      'mech_gestator freezes bubble animation cleanly under reducedMotion'
    );
    check(
      gT0.fillStyles.has('#a5f3fc') && !gUnpowered.fillStyles.has('#a5f3fc'),
      'mech_gestator renders rising cyan bubbles only when powered'
    );
    check(
      gT0.ops.some((op) => op.startsWith('createRadialGradient(')) &&
        !gLowPerf.ops.some((op) => op.startsWith('createRadialGradient(')),
      'mech_gestator culls radial cyan aura cleanly under lowPerf'
    );
    check(gLowPerf.ops.length < gT0.ops.length, 'mech_gestator reduces bubble/aura draw calls in lowPerf');
  }

  // 4. Helper Mechs: state variants & centered drawWave39HelperMechSprite wrapper
  {
    const lifterCarry = createRecordingCanvas();
    const lifterEmpty = createRecordingCanvas();
    drawWave39HelperMechSprite(lifterCarry.ctx, 'lifter', 120, 120, { active: true, carrying: true, time: 2.0 });
    drawWave39HelperMechSprite(lifterEmpty.ctx, 'lifter', 120, 120, { active: true, carrying: false, time: 2.0 });
    check(
      lifterCarry.fillStyles.has('#b45309') && !lifterEmpty.fillStyles.has('#b45309'),
      'lifter renders strapped cargo crate (#b45309) when carrying'
    );

    const weldOn = createRecordingCanvas();
    const weldOff = createRecordingCanvas();
    drawWave39HelperMechSprite(weldOn.ctx, 'constructoid', 120, 120, { active: true, welding: true, time: 2.0 });
    drawWave39HelperMechSprite(weldOff.ctx, 'constructoid', 120, 120, { active: true, welding: false, time: 2.0 });
    check(
      weldOn.fillStyles.has('#bae6fd') && !weldOff.fillStyles.has('#bae6fd'),
      'constructoid renders cyan-white plasma welding spark (#bae6fd) when welding'
    );

    const agriT0 = createRecordingCanvas();
    const agriT1 = createRecordingCanvas();
    drawWave39HelperMechSprite(agriT0.ctx, 'agrihand', 120, 120, { active: true, time: 0.4 });
    drawWave39HelperMechSprite(agriT1.ctx, 'agrihand', 120, 120, { active: true, time: 1.9 });
    check(agriT0.ops.join('|') !== agriT1.ops.join('|'), 'agrihand cultivator claws animate deterministically');
  }

  // 5. Noble Steward gold circlet & Schemer intrigue whisper indicator
  {
    const activeCirclet = createRecordingCanvas();
    const renewCirclet = createRecordingCanvas();
    const lowPerfCirclet = createRecordingCanvas();
    drawNobleStewardCirclet(activeCirclet.ctx, 160, 140, 2.4, { mandateActive: true, lowPerf: false });
    drawNobleStewardCirclet(renewCirclet.ctx, 160, 140, 2.4, { mandateActive: false, needsRenewal: true, lowPerf: false });
    drawNobleStewardCirclet(lowPerfCirclet.ctx, 160, 140, 2.4, { mandateActive: true, lowPerf: true });

    check(activeCirclet.ops.length > 10, 'drawNobleStewardCirclet emits substantive 2.5D ops');
    check(activeCirclet.nanCount === 0, 'drawNobleStewardCirclet emits 0 NaN');
    check(
      activeCirclet.saveCount === activeCirclet.restoreCount && activeCirclet.saveCount > 0,
      'drawNobleStewardCirclet balances save/restore'
    );
    check(
      activeCirclet.fillStyles.has('#f59e0b') &&
        activeCirclet.fillStyles.has('#fbbf24') &&
        activeCirclet.fillStyles.has('#38bdf8'),
      'active Noble Steward circlet paints forged gold (#f59e0b/#fbbf24) + sapphire crest (#38bdf8)'
    );
    check(
      renewCirclet.fillStyles.has('#f97316') && !renewCirclet.fillStyles.has('#38bdf8'),
      'expired Noble Steward circlet shifts crest jewel to renewal amber (#f97316)'
    );
    check(
      activeCirclet.ops.some((op) => op.startsWith('createRadialGradient(')) &&
        !lowPerfCirclet.ops.some((op) => op.startsWith('createRadialGradient(')),
      'drawNobleStewardCirclet culls golden aura in lowPerf'
    );
    check(hasNoSuite203GuardedHex(activeCirclet), 'drawNobleStewardCirclet avoids Suite 203 guarded hexes');

    const calmWhisper = createRecordingCanvas();
    const urgentWhisper = createRecordingCanvas();
    const lowPerfWhisper = createRecordingCanvas();
    const rmWhisperA = createRecordingCanvas();
    const rmWhisperB = createRecordingCanvas();

    drawSchemerIntrigueWhisper(calmWhisper.ctx, 180, 130, 1.8, { coupPlotProgress: 20, exposed: false });
    drawSchemerIntrigueWhisper(urgentWhisper.ctx, 180, 130, 1.8, { coupPlotProgress: 75, exposed: true });
    drawSchemerIntrigueWhisper(lowPerfWhisper.ctx, 180, 130, 1.8, { coupPlotProgress: 20, lowPerf: true });
    drawSchemerIntrigueWhisper(rmWhisperA.ctx, 180, 130, 1.1, { coupPlotProgress: 20, reducedMotion: true });
    drawSchemerIntrigueWhisper(rmWhisperB.ctx, 180, 130, 8.6, { coupPlotProgress: 20, reducedMotion: true });

    check(calmWhisper.ops.length > 10, 'drawSchemerIntrigueWhisper emits substantive 2.5D ops');
    check(calmWhisper.nanCount === 0, 'drawSchemerIntrigueWhisper emits 0 NaN');
    check(
      calmWhisper.saveCount === calmWhisper.restoreCount && calmWhisper.saveCount > 0,
      'drawSchemerIntrigueWhisper balances save/restore'
    );
    check(
      calmWhisper.fillStyles.has('#1e1b4b') &&
        calmWhisper.strokeStyles.has('#a855f7') &&
        calmWhisper.fillStyles.has('#d8b4fe'),
      'calm Schemer intrigue whisper paints velvet plume (#1e1b4b), violet rim (#a855f7), and whisper dots (#d8b4fe)'
    );
    check(
      urgentWhisper.strokeStyles.has('#f59e0b'),
      'escalated/exposed Schemer intrigue whisper highlights amber warning trim (#f59e0b)'
    );
    check(
      !lowPerfWhisper.ops.some((op) => op.startsWith('createRadialGradient(')),
      'drawSchemerIntrigueWhisper culls shadow haze in lowPerf'
    );
    check(
      rmWhisperA.ops.join('|') === rmWhisperB.ops.join('|'),
      'drawSchemerIntrigueWhisper freezes motion cleanly under reducedMotion'
    );
    check(hasNoSuite203GuardedHex(calmWhisper) && hasNoSuite203GuardedHex(urgentWhisper), 'Schemer whisper avoids Suite 203 hexes');
  }

  // 6. NaN coordinate safety across all exported Wave 39 draw helpers
  {
    const rec = createRecordingCanvas();
    drawWave39MechsCourtSprite(rec.ctx, 'mech_gestator', Number.NaN, 100);
    drawWave39MechsCourtSprite(rec.ctx, 'agrihand', 100, Number.POSITIVE_INFINITY);
    drawWave39HelperMechSprite(rec.ctx, 'lifter', Number.NaN, Number.NaN);
    drawNobleStewardCirclet(rec.ctx, Number.NaN, 50, Number.NaN);
    drawSchemerIntrigueWhisper(rec.ctx, 50, Number.NEGATIVE_INFINITY, Number.NaN);
    check(rec.ops.length === 0 && rec.nanCount === 0, 'All Wave 39 draw helpers safely no-op on non-finite coordinates');
  }

  // 7. Empty-map Suite 203 regression guard & passive zero-draw invariant
  {
    const emptyState = makeCleanGrassMapState(390203);
    const directRec = createRecordingCanvas();
    drawLiveMechsCourt(directRec.ctx, emptyState, 0, 24, 0, 24, 4.0, true, false, false);
    check(directRec.ops.length === 0, 'drawLiveMechsCourt emits 0 ops when livingExpansion.norlandCourt is absent');

    const p0Role = resolvePawnNorlandCourtVisual(emptyState, emptyState.pawns[0]);
    check(!p0Role.isSteward && !p0Role.isSchemer, 'resolvePawnNorlandCourtVisual returns inactive on empty state');

    const fullRec = createRecordingCanvas();
    const cam = { x: 12 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.2 };
    renderGame(fullRec.ctx, 960, 640, emptyState, cam, [], { mode: 'select' }, null, false, false, false);
    check(fullRec.nanCount === 0, 'Empty renderGame emits 0 NaN');
    check(fullRec.saveCount === fullRec.restoreCount, 'Empty renderGame balances save/restore');
    check(hasNoSuite203GuardedHex(fullRec), 'Empty renderGame preserves Suite 203 color invariant');
  }

  // 8. Live renderGame with populated livingExpansion.norlandCourt + tile mech_gestator (array & count-map shapes)
  {
    const liveState = makeCleanGrassMapState(390302);
    const stewardPawn = liveState.pawns[0];
    const schemerPawn = liveState.pawns[1];

    // Place a tile-based mech_gestator structure on the map
    liveState.tiles[11][12].structure = {
      type: 'mech_gestator' as unknown as Structure['type'],
      hp: 160,
      maxHp: 160,
      powered: true,
      gestating: 'constructoid',
      progress: 0.8,
    } as unknown as Structure;

    // Attach livingExpansion.norlandCourt with Steward mandate, Schemer intrigue, and all 3 active Biotech Helper Mechs
    (liveState as unknown as Record<string, unknown>).livingExpansion = {
      norlandCourt: {
        version: 1,
        lastSteppedDay: 14,
        mandates: [
          {
            stewardId: stewardPawn.id,
            assignedBuildingCount: 4,
            issuedDay: 13,
            expiresDay: 16,
          },
        ],
        nobles: [
          {
            nobleId: schemerPawn.id,
            name: schemerPawn.name,
            loyalty: 24,
            ambition: 88,
            jealousy: 72,
            companionLongingDays: 2,
            personalSilver: 180,
            isSchemer: true,
            coupPlotProgress: 60,
            exposed: false,
          },
        ],
        helperMechs: [
          { id: 'mech-agri-1', kind: 'agrihand' as Wave39HelperMechKind, x: 10.5, y: 11.5, active: true },
          { id: 'mech-lift-1', kind: 'lifter' as Wave39HelperMechKind, x: 13.5, y: 11.5, active: true },
          { id: 'mech-cons-1', kind: 'constructoid' as Wave39HelperMechKind, x: 12.5, y: 13.5, active: true },
        ],
      },
    };

    const beforeSnapshot = JSON.stringify((liveState as unknown as Record<string, unknown>).livingExpansion);

    const stewardRole = resolvePawnNorlandCourtVisual(liveState, stewardPawn);
    const schemerRole = resolvePawnNorlandCourtVisual(liveState, schemerPawn);
    check(stewardRole.isSteward && stewardRole.mandateActive && !stewardRole.isSchemer, 'Steward pawn resolved cleanly');
    check(schemerRole.isSchemer && schemerRole.coupPlotProgress === 60, 'Schemer pawn resolved cleanly');

    const liveRec = createRecordingCanvas();
    const cam = { x: 12 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.2 };
    renderGame(liveRec.ctx, 960, 640, liveState, cam, [], { mode: 'select' }, null, false, false, false);

    const afterSnapshot = JSON.stringify((liveState as unknown as Record<string, unknown>).livingExpansion);
    check(beforeSnapshot === afterSnapshot, 'Live Wave 39 rendering is 100% read-only (0 state mutation)');
    check(liveRec.nanCount === 0, 'Populated Wave 39 renderGame emits 0 NaN');
    check(liveRec.saveCount === liveRec.restoreCount, 'Populated Wave 39 renderGame balances save/restore');
    check(hasNoSuite203GuardedHex(liveRec), 'Populated Wave 39 renderGame never leaks Suite 203 guarded hexes');
    check(liveRec.fillStyles.has('#a5f3fc') && liveRec.fillStyles.has('#22d3ee'), 'Live renderGame paints mech_gestator cyan vat & bubbles');
    check(liveRec.fillStyles.has('#059669') && liveRec.fillStyles.has('#6ee7b7'), 'Live renderGame paints active agrihand emerald bot');
    check(liveRec.fillStyles.has('#d97706') && liveRec.fillStyles.has('#fde68a'), 'Live renderGame paints active lifter amber bot');
    check(liveRec.fillStyles.has('#0284c7') && liveRec.fillStyles.has('#bae6fd'), 'Live renderGame paints active constructoid cyan bot');
    check(liveRec.fillStyles.has('#f59e0b') && liveRec.fillStyles.has('#38bdf8'), 'Live renderGame paints Noble Steward gold circlet');
    check(liveRec.fillStyles.has('#1e1b4b') && liveRec.fillStyles.has('#d8b4fe'), 'Live renderGame paints Schemer intrigue whisper');

    // Also verify count-map shape (`helperMechs: { agrihand: 1, lifter: 1, constructoid: 1 }`)
    const countMapState = makeCleanGrassMapState(390303);
    (countMapState as unknown as Record<string, unknown>).livingExpansion = {
      norlandCourt: {
        helperMechs: { agrihand: 1, lifter: 1, constructoid: 1 },
      },
    };
    const cmRec = createRecordingCanvas();
    drawLiveMechsCourt(
      cmRec.ctx,
      countMapState,
      0,
      countMapState.width,
      0,
      countMapState.height,
      5.0,
      true,
      false,
      false
    );
    check(
      cmRec.nanCount === 0 &&
        cmRec.fillStyles.has('#a5f3fc') &&
        cmRec.fillStyles.has('#059669') &&
        cmRec.fillStyles.has('#d97706') &&
        cmRec.fillStyles.has('#0284c7'),
      'drawLiveMechsCourt supports count-map helperMechs shape and auto-positions gestator + 3 bots'
    );
  }

  // 9. Static source audit on Wave 39 section in renderer.ts (0 Math.random(), 0 Suite 203 hexes, 0 liveRuntimeBridge imports)
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const marker = '// Wave 39 — 2.5D Biotech Helper Mechs & Norland Noble Court Sprites';
    const startIdx = src.indexOf(marker);
    check(startIdx > 0, 'Wave 39 section header exists in src/game/renderer.ts');
    const wave39Chunk = startIdx > 0 ? src.slice(startIdx) : '';
    check(!wave39Chunk.includes('Math.random'), 'Wave 39 renderer code contains 0 Math.random() calls');
    check(
      !wave39Chunk.toLowerCase().includes('#e11d48') &&
        !wave39Chunk.toLowerCase().includes('#dc2626') &&
        !wave39Chunk.toLowerCase().includes('#4338ca'),
      'Wave 39 renderer code contains 0 Suite 203 guarded hex colors'
    );
    check(
      !src.includes("from './liveRuntimeBridge'") && !src.includes('from "./liveRuntimeBridge"'),
      'src/game/renderer.ts has 0 liveRuntimeBridge imports'
    );
  }

  return { passed, failed };
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  const { passed, failed } = runWave39MechsCourt25dTests();
  console.log(`Wave 39 2.5D Mechs & Court Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}
