import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  WAVE38_ANOM_ODYS_IDS,
  drawLiveAnomalyOdyssey,
  drawWave38AnomOdysSprite,
  isWave38AnomOdysType,
  renderGame,
  type Wave38AnomOdysId,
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

function makeCleanGrassMapState(seed = 380301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Odyssey Watch',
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
  state.gameTime = 620.5;
  state.day = 20;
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

export function runWave38AnomOdys25dTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error(`  [FAIL] wave38AnomOdys25d: ${label}`);
    }
  };

  // 1. Catalog coverage & type guard
  check(
    WAVE38_ANOM_ODYS_IDS.length === 4,
    `WAVE38_ANOM_ODYS_IDS exposes all 4 Anomaly/Odyssey sprites (got ${WAVE38_ANOM_ODYS_IDS.length})`
  );
  for (const id of WAVE38_ANOM_ODYS_IDS) {
    check(isWave38AnomOdysType(id), `isWave38AnomOdysType('${id}') returns true`);
  }
  check(!isWave38AnomOdysType('comms_console'), "isWave38AnomOdysType('comms_console') returns false");
  check(!isWave38AnomOdysType(null), 'isWave38AnomOdysType(null) returns false');

  // 2. All 4 sprites render distinctly, deterministically, with 0 NaN & balanced save/restore
  const signatures = new Set<string>();
  const expectedColors: Record<Wave38AnomOdysId, string[]> = {
    void_monolith: ['#0f172a', '#1e293b', '#a855f7'],
    containment_cell: ['#334155', '#1e293b', '#10b981'],
    bioferrite_harvester: ['#334155', '#1e1b4b', '#a855f7'],
    gravship_pad: ['#cbd5e1', '#0ea5e9', '#38bdf8'],
  };

  for (const kind of WAVE38_ANOM_ODYS_IDS) {
    const recA = createRecordingCanvas();
    const recB = createRecordingCanvas();
    const commonOpts = {
      powered: true,
      monolithLevel: 2,
      entityId: kind === 'containment_cell' ? 'sightstealer' : null,
      hasHarvester: kind === 'containment_cell',
      hasInhibitor: kind === 'containment_cell',
      reinforcementLevel: 1,
      gravcoreTier: 2,
      thrustersTier: 2,
      chemfuelTankTier: 2,
      crewCabinsTier: 2,
      time: 4.5,
      lowPerf: false,
      tileX: 6,
      tileY: 7,
    };
    drawWave38AnomOdysSprite(recA.ctx, kind, 192, 224, commonOpts);
    drawWave38AnomOdysSprite(recB.ctx, kind, 192, 224, commonOpts);

    check(recA.ops.length > 12, `sprite '${kind}' emits substantive 2.5D canvas ops`);
    check(recA.nanCount === 0, `sprite '${kind}' emits 0 NaN arguments`);
    check(recA.saveCount > 0 && recA.saveCount === recA.restoreCount, `sprite '${kind}' balances save/restore`);
    check(recA.ops.join('\n') === recB.ops.join('\n'), `sprite '${kind}' is byte-for-byte deterministic`);
    for (const hex of expectedColors[kind]) {
      check(recA.fillStyles.has(hex), `sprite '${kind}' paints signature color ${hex}`);
    }
    check(
      !recA.fillStyles.has('#e11d48') &&
        !recA.fillStyles.has('#dc2626') &&
        !recA.fillStyles.has('#4338ca') &&
        !recA.strokeStyles.has('#e11d48') &&
        !recA.strokeStyles.has('#dc2626') &&
        !recA.strokeStyles.has('#4338ca'),
      `sprite '${kind}' avoids Suite 203 guarded colors`
    );
    signatures.add(recA.ops.join('|'));
  }
  check(signatures.size === 4, `All 4 Wave 38 sprites produce distinct 2.5D silhouettes (got ${signatures.size})`);

  // 3. Void Monolith: obsidian obelisk + pulsing violet/indigo Level 0->3 runes + reducedMotion & lowPerf
  {
    const levelSigs = new Set<string>();
    const recs = [0, 1, 2, 3].map((lvl) => {
      const r = createRecordingCanvas();
      drawWave38AnomOdysSprite(r.ctx, 'void_monolith', 96, 96, {
        monolithLevel: lvl,
        time: 2.0,
        lowPerf: false,
        tileX: 3,
        tileY: 3,
      });
      levelSigs.add(r.ops.join('|'));
      return r;
    });

    check(levelSigs.size === 4, 'void_monolith Levels 0->3 produce 4 distinct visual tiers');
    check(recs[0].strokeStyles.has('#312e81'), 'void_monolith Level 0 paints dormant deep-indigo runes (#312e81)');
    check(recs[1].strokeStyles.has('#6366f1'), 'void_monolith Level 1 paints stirring indigo runes (#6366f1)');
    check(recs[2].strokeStyles.has('#8b5cf6'), 'void_monolith Level 2 paints resonating violet runes (#8b5cf6)');
    check(
      recs[3].strokeStyles.has('#c084fc') && recs[3].fillStyles.has('#e879f9'),
      'void_monolith Level 3 paints ascendant violet/fuchsia crown runes (#c084fc, #e879f9)'
    );

    const mT2 = createRecordingCanvas();
    const mRM1 = createRecordingCanvas();
    const mRM2 = createRecordingCanvas();
    const mLow = createRecordingCanvas();
    drawWave38AnomOdysSprite(mT2.ctx, 'void_monolith', 96, 96, { monolithLevel: 3, time: 3.4, tileX: 3, tileY: 3 });
    drawWave38AnomOdysSprite(mRM1.ctx, 'void_monolith', 96, 96, {
      monolithLevel: 3,
      time: 1.0,
      reducedMotion: true,
      tileX: 3,
      tileY: 3,
    });
    drawWave38AnomOdysSprite(mRM2.ctx, 'void_monolith', 96, 96, {
      monolithLevel: 3,
      time: 9.5,
      reducedMotion: true,
      tileX: 3,
      tileY: 3,
    });
    drawWave38AnomOdysSprite(mLow.ctx, 'void_monolith', 96, 96, {
      monolithLevel: 3,
      time: 2.0,
      lowPerf: true,
      tileX: 3,
      tileY: 3,
    });

    check(recs[3].ops.join('|') !== mT2.ops.join('|'), 'void_monolith pulses & orbits shards deterministically');
    check(mRM1.ops.join('|') === mRM2.ops.join('|'), 'void_monolith freezes animation in reducedMotion');
    check(mLow.ops.length < recs[3].ops.length, 'void_monolith culls radial aura & orbiting shards in lowPerf');
  }

  // 4. Containment Cell & Bioferrite Harvester: steel cage + field + siphon + blackout red flicker
  {
    const cSafe = createRecordingCanvas();
    const cBlackout1 = createRecordingCanvas();
    const cBlackout2 = createRecordingCanvas();
    const cLow = createRecordingCanvas();

    drawWave38AnomOdysSprite(cSafe.ctx, 'containment_cell', 128, 128, {
      powered: true,
      entityId: 'metalhorror',
      hasHarvester: true,
      hasInhibitor: true,
      reinforcementLevel: 2,
      time: 1.2,
      tileX: 4,
      tileY: 4,
    });
    drawWave38AnomOdysSprite(cBlackout1.ctx, 'containment_cell', 128, 128, {
      powered: false,
      entityId: 'metalhorror',
      hasHarvester: true,
      time: 0.1,
      tileX: 4,
      tileY: 4,
    });
    drawWave38AnomOdysSprite(cBlackout2.ctx, 'containment_cell', 128, 128, {
      powered: false,
      entityId: 'metalhorror',
      hasHarvester: true,
      time: 0.35,
      tileX: 4,
      tileY: 4,
    });
    drawWave38AnomOdysSprite(cLow.ctx, 'containment_cell', 128, 128, {
      powered: true,
      entityId: 'metalhorror',
      hasHarvester: true,
      hasInhibitor: true,
      reinforcementLevel: 2,
      time: 1.2,
      lowPerf: true,
      tileX: 4,
      tileY: 4,
    });

    check(
      cSafe.strokeStyles.has('#38bdf8') && cSafe.fillStyles.has('#a855f7') && cSafe.fillStyles.has('#10b981'),
      'Powered containment_cell paints cyan inhibitor field, violet harvester siphon & emerald LED'
    );
    check(
      (cBlackout1.strokeStyles.has('#ef4444') || cBlackout1.strokeStyles.has('#b91c1c')) &&
        (cBlackout1.fillStyles.has('#f87171') || cBlackout1.fillStyles.has('#ef4444')),
      'Blackout occupied containment_cell triggers flickering red escape danger visuals'
    );
    check(
      cBlackout1.ops.join('|') !== cBlackout2.ops.join('|'),
      'Blackout containment_cell danger alarm flickers deterministically across time'
    );
    check(cLow.ops.length < cSafe.ops.length, 'containment_cell culls radial containment halo in lowPerf');

    // Verify all 4 Frontier Anomaly entity silhouettes render distinctly inside containment_cell
    const entitySigs = new Set<string>();
    for (const ent of ['sightstealer', 'shambler_pack', 'metalhorror', 'obelisk_shard']) {
      const r = createRecordingCanvas();
      drawWave38AnomOdysSprite(r.ctx, 'containment_cell', 128, 128, {
        powered: true,
        entityId: ent,
        time: 1.0,
        tileX: 4,
        tileY: 4,
      });
      check(r.nanCount === 0, `containment_cell with '${ent}' emits 0 NaNs`);
      entitySigs.add(r.ops.join('|'));
    }
    check(entitySigs.size === 4, 'All 4 contained Anomaly entities produce distinct silhouettes');

    // Bioferrite Harvester powered vs blackout danger
    const hPow = createRecordingCanvas();
    const hDanger = createRecordingCanvas();
    const hLow = createRecordingCanvas();
    drawWave38AnomOdysSprite(hPow.ctx, 'bioferrite_harvester', 160, 128, { powered: true, time: 1.5 });
    drawWave38AnomOdysSprite(hDanger.ctx, 'bioferrite_harvester', 160, 128, { powered: false, time: 1.5 });
    drawWave38AnomOdysSprite(hLow.ctx, 'bioferrite_harvester', 160, 128, { powered: true, time: 1.5, lowPerf: true });

    check(
      hPow.fillStyles.has('#a855f7') && hPow.fillStyles.has('#f43f5e') && hPow.fillStyles.has('#38bdf8'),
      'Powered bioferrite_harvester paints violet/crimson bioferrite siphon & cyan power LED'
    );
    check(
      hDanger.fillStyles.has('#ef4444') || hDanger.fillStyles.has('#b91c1c') || hDanger.fillStyles.has('#f87171'),
      'Blackout bioferrite_harvester switches to flickering red danger alarm'
    );
    check(hLow.ops.length < hPow.ops.length, 'bioferrite_harvester culls radial siphon glow in lowPerf');
  }

  // 5. Gravship Pad / Modular Gravship: sleek hull + blue gravcore + twin thrusters + hover aura + away mode
  {
    const gDocked1 = createRecordingCanvas();
    const gDocked2 = createRecordingCanvas();
    const gRM1 = createRecordingCanvas();
    const gRM2 = createRecordingCanvas();
    const gLow = createRecordingCanvas();
    const gAway = createRecordingCanvas();
    const gDamaged = createRecordingCanvas();

    drawWave38AnomOdysSprite(gDocked1.ctx, 'gravship_pad', 192, 160, {
      powered: true,
      gravcoreTier: 3,
      thrustersTier: 3,
      chemfuelTankTier: 2,
      crewCabinsTier: 3,
      hullPct: 100,
      time: 1.0,
      tileX: 6,
      tileY: 5,
    });
    drawWave38AnomOdysSprite(gDocked2.ctx, 'gravship_pad', 192, 160, {
      powered: true,
      gravcoreTier: 3,
      thrustersTier: 3,
      chemfuelTankTier: 2,
      crewCabinsTier: 3,
      hullPct: 100,
      time: 2.3,
      tileX: 6,
      tileY: 5,
    });
    drawWave38AnomOdysSprite(gRM1.ctx, 'gravship_pad', 192, 160, {
      powered: true,
      gravcoreTier: 2,
      thrustersTier: 2,
      reducedMotion: true,
      time: 1.0,
      tileX: 6,
      tileY: 5,
    });
    drawWave38AnomOdysSprite(gRM2.ctx, 'gravship_pad', 192, 160, {
      powered: true,
      gravcoreTier: 2,
      thrustersTier: 2,
      reducedMotion: true,
      time: 8.0,
      tileX: 6,
      tileY: 5,
    });
    drawWave38AnomOdysSprite(gLow.ctx, 'gravship_pad', 192, 160, {
      powered: true,
      gravcoreTier: 3,
      thrustersTier: 3,
      chemfuelTankTier: 2,
      crewCabinsTier: 3,
      lowPerf: true,
      time: 1.0,
      tileX: 6,
      tileY: 5,
    });
    drawWave38AnomOdysSprite(gAway.ctx, 'gravship_pad', 192, 160, {
      powered: true,
      expeditionActive: true,
      time: 1.0,
      tileX: 6,
      tileY: 5,
    });
    drawWave38AnomOdysSprite(gDamaged.ctx, 'gravship_pad', 192, 160, {
      powered: true,
      gravcoreTier: 1,
      thrustersTier: 1,
      hullPct: 35,
      time: 1.0,
      tileX: 6,
      tileY: 5,
    });

    check(
      gDocked1.fillStyles.has('#cbd5e1') &&
        gDocked1.fillStyles.has('#0ea5e9') &&
        gDocked1.fillStyles.has('#7dd3fc') &&
        gDocked1.fillStyles.has('#38bdf8') &&
        gDocked1.fillStyles.has('#fb923c'),
      'Docked gravship_pad paints sleek ceramic hull, blue gravcore glow, twin thrusters & saddle fuel tanks'
    );
    check(gDocked1.ops.join('|') !== gDocked2.ops.join('|'), 'Docked gravship_pad animates hover bob & thrusters');
    check(gRM1.ops.join('|') === gRM2.ops.join('|'), 'gravship_pad freezes hover animation in reducedMotion');
    check(gLow.ops.length < gDocked1.ops.length, 'gravship_pad culls hover aura & thruster glint in lowPerf');
    check(
      gAway.ops.length < gDocked1.ops.length && gAway.strokeStyles.has('#38bdf8'),
      'Away gravship_pad draws empty pad with blue recall beacon ring'
    );
    check(gDamaged.strokeStyles.has('#ef4444'), 'Low-hull gravship_pad draws hull damage scorch indicator');
  }

  // 6. NaN safety guards
  {
    const nanCoord = createRecordingCanvas();
    drawWave38AnomOdysSprite(nanCoord.ctx, 'void_monolith', Number.NaN, 100, { time: 1.0 });
    check(nanCoord.ops.length === 0 && nanCoord.nanCount === 0, 'NaN px/py guard exits with 0 ops and 0 NaNs');

    const nanOpts = createRecordingCanvas();
    drawWave38AnomOdysSprite(nanOpts.ctx, 'gravship_pad', 96, 96, {
      time: Number.NaN,
      monolithLevel: Number.NaN,
      reinforcementLevel: Number.NaN,
      escapeRiskPct: Number.NaN,
      agitation: Number.NaN,
      gravcoreTier: Number.NaN,
      thrustersTier: Number.NaN,
      chemfuelTankTier: Number.NaN,
      crewCabinsTier: Number.NaN,
      hullPct: Number.NaN,
      tileX: Number.NaN,
      tileY: Number.NaN,
    });
    check(nanOpts.ops.length > 0 && nanOpts.nanCount === 0, 'NaN options sanitize cleanly with 0 NaN draw calls');
  }

  // 7. Live renderGame + drawLiveAnomalyOdyssey integration (empty-state clean + populated + blackout)
  {
    const emptyState = makeCleanGrassMapState(380302);
    const cam = { x: 12 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 1.0 };

    const hookEmpty = createRecordingCanvas();
    drawLiveAnomalyOdyssey(hookEmpty.ctx, emptyState, 0, 24, 0, 24, 10.0, true, false, false);
    check(hookEmpty.ops.length === 0, 'drawLiveAnomalyOdyssey emits 0 ops on empty state');

    const emptyRec = createRecordingCanvas();
    renderGame(emptyRec.ctx, 960, 640, emptyState, cam, [], { mode: 'select' }, null, false, false, false);
    check(emptyRec.nanCount === 0, 'Empty renderGame emits 0 NaNs');
    check(
      !emptyRec.fillStyles.has('#e11d48') &&
        !emptyRec.fillStyles.has('#dc2626') &&
        !emptyRec.fillStyles.has('#4338ca'),
      'Empty renderGame preserves Suite 203 color invariant'
    );

    const liveState = makeCleanGrassMapState(380303);
    (liveState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      anomalyOdyssey: {
        day: 20,
        gridPowered: true,
        monolith: { level: 3, x: 9, y: 11 },
        cells: [
          {
            uid: 'cell_1',
            x: 11,
            y: 11,
            hp: 200,
            maxHp: 200,
            reinforcementLevel: 2,
            hasHarvester: true,
            hasInhibitor: true,
            entityId: 'sightstealer',
            agitation: 12,
          },
        ],
        structures: [{ id: 'bioferrite_harvester', x: 12, y: 11 }],
        gravship: {
          x: 14,
          y: 11,
          modules: { gravcore: 2, thrusters: 2, chemfuel_tank: 2, crew_cabins: 2 },
          hull: 180,
          maxHull: 200,
          activeExpedition: null,
        },
        recentIncidents: [],
      },
    };
    // Also place a tile-level void_monolith at (8, 11) and duplicate at (9, 11) to verify drawStructure & dedup
    liveState.tiles[11][8].structure = {
      type: 'void_monolith' as unknown as Structure['type'],
      hp: 500,
      maxHp: 500,
      monolithLevel: 2,
    } as unknown as Structure;
    liveState.tiles[11][9].structure = {
      type: 'void_monolith' as unknown as Structure['type'],
      hp: 500,
      maxHp: 500,
      monolithLevel: 3,
    } as unknown as Structure;

    const liveRec = createRecordingCanvas();
    renderGame(liveRec.ctx, 960, 640, liveState, cam, [], { mode: 'select' }, null, false, false, false);
    check(liveRec.nanCount === 0, 'Populated Wave 38 live renderGame emits 0 NaNs');
    check(liveRec.ops.length > emptyRec.ops.length, 'Populated Wave 38 live renderGame draws Anomaly & Gravship sprites');
    check(
      liveRec.fillStyles.has('#e879f9') &&
        liveRec.fillStyles.has('#a855f7') &&
        liveRec.fillStyles.has('#0ea5e9') &&
        liveRec.strokeStyles.has('#38bdf8'),
      'Populated live renderGame paints monolith runes, containment/harvester glow & gravship gravcore/hover aura'
    );
    check(
      !liveRec.fillStyles.has('#e11d48') &&
        !liveRec.fillStyles.has('#dc2626') &&
        !liveRec.fillStyles.has('#4338ca'),
      'Populated Wave 38 live renderGame never leaks Suite 203 guarded hexes'
    );

    // Blackout flip triggers red escape danger on occupied cell + bioferrite harvester
    const blackoutHook = createRecordingCanvas();
    (
      (liveState as unknown as { livingExpansion: { anomalyOdyssey: { gridPowered: boolean } } }).livingExpansion
        .anomalyOdyssey
    ).gridPowered = false;
    liveState.tiles[11][8].structure = null;
    liveState.tiles[11][9].structure = null;
    drawLiveAnomalyOdyssey(blackoutHook.ctx, liveState, 0, 24, 0, 24, 0.1, false, false, false);
    check(blackoutHook.nanCount === 0, 'Blackout drawLiveAnomalyOdyssey emits 0 NaNs');
    check(
      (blackoutHook.strokeStyles.has('#ef4444') || blackoutHook.strokeStyles.has('#b91c1c')) &&
        (blackoutHook.fillStyles.has('#f87171') || blackoutHook.fillStyles.has('#ef4444')),
      'Blackout drawLiveAnomalyOdyssey triggers flickering red escape danger visuals'
    );
  }

  // 8. Static source audit on Wave 38 section in renderer.ts
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const src = readFileSync(rendererPath, 'utf8');
    const markerIdx = src.indexOf('WAVE 38 TRACK 3:');
    check(markerIdx > 0, 'WAVE 38 TRACK 3 section marker found in src/game/renderer.ts');
    const wave38Slice = markerIdx > 0 ? src.slice(markerIdx) : '';
    check(!wave38Slice.includes('Math.random'), 'Wave 38 renderer code contains 0 Math.random() calls');
    check(!wave38Slice.includes('liveRuntimeBridge'), 'Wave 38 renderer code adds 0 liveRuntimeBridge imports');
    check(
      !wave38Slice.toLowerCase().includes('#e11d48') &&
        !wave38Slice.toLowerCase().includes('#dc2626') &&
        !wave38Slice.toLowerCase().includes('#4338ca'),
      'Wave 38 renderer code contains 0 Suite 203 guarded hex colors'
    );
  }

  console.log(`Wave 38 Anomaly & Odyssey 2.5D tests: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

const isCliEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isCliEntry) {
  const res = runWave38AnomOdys25dTests();
  if (res.failed > 0) {
    process.exit(1);
  }
}
