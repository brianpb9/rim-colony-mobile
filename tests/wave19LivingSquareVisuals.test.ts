import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  MAX_CHIMNEY_EMBER_SPARKS,
  MAX_CHIMNEY_SMOKE_PUFFS,
  computeChimneySmokePuffs,
  computeLivingPawnMotion,
  computeMarketStallAnchor,
  computeNightDarkness,
  computeNightLightingMetrics,
  computeRelicMonumentPlacements,
  drawChimneySmokePuffs,
  drawColonistTwilightLantern,
  drawMarketStallAccents,
  drawRelicMonuments,
  renderGame,
  resolveInstalledFrontierRelics,
  shouldCarryTwilightLantern,
} from '../src/game/renderer';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeLivingSquareState(seed = 190319): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Lantern Square Watch',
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
  state.gameTime = 148.5;
  state.day = 12;
  state.hour = 13;
  state.season = 'autumn';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const colonists: Pawn[] = [];
  for (let i = 0; i < 4; i++) {
    const src = baseColonists[i] ?? template;
    colonists.push({
      ...structuredClone(src),
      id: `w19_col_${i + 1}`,
      name: `Townsfolk ${i + 1}`,
      faction: 'colony',
      x: 13.5 + i * 1.3,
      y: 15.5,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 88,
      rest: 88,
      joy: 82,
      mood: 84,
      targetMood: 84,
      mentalBreakUntil: 0,
      illness: null,
      scars: [],
      familyIds: [],
      awayOnExpeditionId: null,
      speechBubble: null,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      thoughts: [],
    });
  }

  state.pawns = colonists;
  markGridDirty(state);
  return state;
}

function putStruct(state: GameState, x: number, y: number, type: StructureType) {
  const maxHp = STRUCTURES[type].maxHp;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
}

function buildCabin(state: GameState, x0: number, y0: number, w: number, h: number) {
  const doorX = x0 + Math.floor(w / 2);
  const doorY = y0 + h - 1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const border = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (border) {
        putStruct(state, x, y, x === doorX && y === doorY ? 'door' : 'wood_wall');
      } else {
        state.tiles[y][x].terrain = 'wood_floor';
      }
    }
  }
}

function createRecordingCanvasContext() {
  const nonFiniteCalls: string[] = [];
  const opTrace: string[] = [];
  const fillStylesUsed = new Set<string>();
  const strokeStylesUsed = new Set<string>();
  let drawCalls = 0;
  let radialGradients = 0;
  let rotateCalls = 0;
  let currentFillStyle = '';
  let currentStrokeStyle = '';

  const record = (name: string, args: unknown[]) => {
    drawCalls++;
    const formatted: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const v = args[i];
      if (typeof v === 'number') {
        if (!Number.isFinite(v)) {
          nonFiniteCalls.push(`${name}(arg[${i}]=${String(v)})`);
        }
        formatted.push(v.toFixed(3));
      } else if (typeof v === 'string') {
        formatted.push(v);
      }
    }
    opTrace.push(`${name}(${formatted.join(',')})`);
  };

  const gradient = () => ({ addColorStop() {} });
  const target: Record<string, unknown> = {
    createLinearGradient: (...args: unknown[]) => {
      record('createLinearGradient', args);
      return gradient();
    },
    createRadialGradient: (...args: unknown[]) => {
      radialGradients++;
      record('createRadialGradient', args);
      return gradient();
    },
    measureText: (text: string) => ({ width: String(text).length * 5.8 }),
    translate: (...args: unknown[]) => record('translate', args),
    rotate: (...args: unknown[]) => {
      rotateCalls++;
      record('rotate', args);
    },
    scale: (...args: unknown[]) => record('scale', args),
    arc: (...args: unknown[]) => record('arc', args),
    ellipse: (...args: unknown[]) => record('ellipse', args),
    moveTo: (...args: unknown[]) => record('moveTo', args),
    lineTo: (...args: unknown[]) => record('lineTo', args),
    quadraticCurveTo: (...args: unknown[]) => record('quadraticCurveTo', args),
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    roundRect: (...args: unknown[]) => record('roundRect', args),
    fillText: (...args: unknown[]) => record('fillText', args),
    strokeText: (...args: unknown[]) => record('strokeText', args),
    fill: () => {
      if (currentFillStyle) fillStylesUsed.add(currentFillStyle);
      record('fill', []);
    },
    stroke: () => {
      if (currentStrokeStyle) strokeStylesUsed.add(currentStrokeStyle);
      record('stroke', []);
    },
  };

  const ctx = new Proxy(target, {
    get: (obj, key) => {
      if (key === 'fillStyle') return currentFillStyle;
      if (key === 'strokeStyle') return currentStrokeStyle;
      return key in obj ? obj[key as string] : () => {};
    },
    set: (_obj, key, value) => {
      if (key === 'fillStyle' && typeof value === 'string') {
        currentFillStyle = value;
        fillStylesUsed.add(value);
      } else if (key === 'strokeStyle' && typeof value === 'string') {
        currentStrokeStyle = value;
        strokeStylesUsed.add(value);
      }
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    nonFiniteCalls,
    opTrace,
    fillStylesUsed,
    strokeStylesUsed,
    getDrawCalls: () => drawCalls,
    getRadialGradients: () => radialGradients,
    getRotateCalls: () => rotateCalls,
  };
}

export function runWave19LivingSquareVisualsTests(): {
  assertions: number;
  detail: string;
} {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`wave19LivingSquareVisuals failed: ${label}`);
    assertions++;
  };

  // =========================================================================
  // 1. Dynamic Hearth, Stove, Campfire & Forge Chimney Smoke + Dusk Embers
  // =========================================================================
  {
    const s = makeLivingSquareState(19101);
    check(
      computeChimneySmokePuffs(s, s.gameTime).length === 0,
      'Empty map emits 0 chimney smoke puffs'
    );

    // Unpowered idle stove emits 0 puffs; active cook activates it cleanly
    putStruct(s, 14, 12, 'stove');
    markGridDirty(s);
    check(
      computeChimneySmokePuffs(s, s.gameTime, { powered: false }).length === 0,
      'Unpowered idle stove emits 0 chimney smoke puffs'
    );

    s.pawns[0].x = 14.4;
    s.pawns[0].y = 12.7;
    s.pawns[0].job = { type: 'cook', label: 'Cooking', targetX: 14, targetY: 12 };
    const cookStovePuffs = computeChimneySmokePuffs(s, s.gameTime, { powered: false });
    check(
      cookStovePuffs.length > 0 && cookStovePuffs.every((p) => p.sourceKind === 'stove' && !p.isEmber),
      'Active cook at unpowered stove emits daytime warm smoke puffs'
    );

    // Add campfire, hearth_cafe, and forge
    putStruct(s, 16, 12, 'campfire');
    putStruct(s, 18, 12, 'hearth_cafe');
    putStruct(s, 20, 12, 'forge');
    putStruct(s, 10, 10, 'solar_panel');
    putStruct(s, 11, 10, 'battery');
    markGridDirty(s);

    // Daytime: all 4 source kinds produce curling smoke puffs, 0 dusk embers
    s.hour = 13;
    const dayPuffs = computeChimneySmokePuffs(s, 52.25, { powered: true, darkness: 0 });
    const dayKinds = new Set(dayPuffs.map((p) => p.sourceKind));
    check(
      dayKinds.has('stove') && dayKinds.has('campfire') && dayKinds.has('hearth') && dayKinds.has('forge'),
      `Daytime chimney smoke covers all 4 source kinds (stove, campfire, hearth, forge)`
    );
    check(
      dayPuffs.every((p) => !p.isEmber && Number.isFinite(p.wx) && Number.isFinite(p.wy) && Number.isFinite(p.radius)),
      'Daytime chimney puffs emit 0 dusk embers and strictly finite coordinates'
    );

    // Dusk/Night (hour = 21): emits BOTH smoke puffs AND amber ember sparks
    s.hour = 21;
    const duskDarkness = computeNightDarkness(s);
    const duskPuffsA = computeChimneySmokePuffs(s, 52.25, { powered: true, darkness: duskDarkness });
    const duskPuffsARepeat = computeChimneySmokePuffs(s, 52.25, { powered: true, darkness: duskDarkness });
    const duskPuffsB = computeChimneySmokePuffs(s, 54.0, { powered: true, darkness: duskDarkness });
    const smokeOnly = duskPuffsA.filter((p) => !p.isEmber);
    const emberOnly = duskPuffsA.filter((p) => p.isEmber);

    check(smokeOnly.length > 0 && emberOnly.length > 0, `Dusk/night emits both smoke (${smokeOnly.length}) and amber embers (${emberOnly.length})`);
    check(
      JSON.stringify(duskPuffsA) === JSON.stringify(duskPuffsARepeat),
      'computeChimneySmokePuffs is strictly deterministic for identical animTime'
    );
    check(
      duskPuffsA[0].wx !== duskPuffsB[0].wx || duskPuffsA[0].wy !== duskPuffsB[0].wy,
      'Chimney smoke puffs curl and rise smoothly as animTime advances'
    );

    // lowPerf gracefully culls chimney smoke puffs
    check(
      computeChimneySmokePuffs(s, 52.25, { powered: true, darkness: duskDarkness, lowPerf: true }).length === 0,
      'lowPerf gracefully culls chimney smoke puffs & embers'
    );

    // reducedMotion & non-finite animTime safety
    const rmPuffs = computeChimneySmokePuffs(s, Number.NaN, {
      powered: true,
      darkness: duskDarkness,
      reducedMotion: true,
    });
    check(
      rmPuffs.length > 0 && rmPuffs.every((p) => Number.isFinite(p.wx) && Number.isFinite(p.wy) && Number.isFinite(p.alpha)),
      'reducedMotion + NaN animTime safely freezes chimney puffs with 0 NaN'
    );

    // Direct drawChimneySmokePuffs smoke + ember draw validation
    const rec = createRecordingCanvasContext();
    drawChimneySmokePuffs(rec.ctx, s, 0, s.width, 0, s.height, 52.25, true, duskDarkness, false, false);
    check(rec.nonFiniteCalls.length === 0 && rec.getDrawCalls() > 10, 'drawChimneySmokePuffs emits clean finite draw calls');
    check(
      rec.fillStylesUsed.has('#f59e0b') && (rec.fillStylesUsed.has('#fde047') || rec.fillStylesUsed.has('#fb923c')),
      'Dusk chimney render draws warm amber ember sparks'
    );

    // Mobile FPS cap check under dense stress (16 active chimneys)
    for (let x = 6; x < 22; x++) {
      putStruct(s, x, 18, x % 2 === 0 ? 'campfire' : 'forge');
    }
    markGridDirty(s);
    const stressPuffs = computeChimneySmokePuffs(s, 52.25, { powered: true, darkness: duskDarkness });
    const stressSmoke = stressPuffs.filter((p) => !p.isEmber).length;
    const stressEmbers = stressPuffs.filter((p) => p.isEmber).length;
    check(
      stressSmoke <= MAX_CHIMNEY_SMOKE_PUFFS && stressEmbers <= MAX_CHIMNEY_EMBER_SPARKS,
      `Dense chimney stress stays capped (smoke=${stressSmoke}<=${MAX_CHIMNEY_SMOKE_PUFFS}, embers=${stressEmbers}<=${MAX_CHIMNEY_EMBER_SPARKS})`
    );
  }

  // =========================================================================
  // 2. Market Stall Striped Canopies & Stacked Trade Crates
  // =========================================================================
  {
    const s = makeLivingSquareState(19202);
    putStruct(s, 15, 13, 'tavern_bar');
    markGridDirty(s);

    // Quiet camp -> no market stall
    check(computeMarketStallAnchor(s) === null, 'Quiet camp with no beacon/trader/contract has no market stall');
    const quietRec = createRecordingCanvasContext();
    drawMarketStallAccents(quietRec.ctx, s, 0, s.width, 0, s.height, 40, 0, false, false);
    check(quietRec.getDrawCalls() === 0, 'drawMarketStallAccents emits 0 draw calls when inactive');

    // Trigger A: open Artisan Guild Contract
    const ext = s as GameState & { artisanContracts?: Array<{ id: string; status: string }> };
    ext.artisanContracts = [{ id: 'artisan_w19_1', status: 'open' }];
    const contractAnchor = computeMarketStallAnchor(s);
    check(
      contractAnchor !== null && contractAnchor.reason === 'artisan_contract' && contractAnchor.openContractCount === 1,
      'Open Artisan Guild Contract activates Market Stall near Tavern square'
    );

    // Trigger B: active trader
    ext.artisanContracts = [];
    s.trader = { available: true, leavesAt: 500, name: 'Caravan Mira' };
    const traderAnchor = computeMarketStallAnchor(s);
    check(
      traderAnchor !== null && traderAnchor.reason === 'active_trader' && traderAnchor.hasActiveTrader,
      'Active trader activates Market Stall'
    );

    // Trigger C: Trade Beacon structure (highest priority)
    (s.tiles[13][20] as { structure: unknown }).structure = { type: 'trade_beacon', hp: 120, maxHp: 120 };
    markGridDirty(s);
    const beaconAnchor = computeMarketStallAnchor(s);
    check(
      beaconAnchor !== null &&
        beaconAnchor.reason === 'trade_beacon' &&
        beaconAnchor.hasTradeBeacon &&
        Math.hypot(beaconAnchor.anchorX - 20.5, beaconAnchor.anchorY - 13.5) <= 2.5,
      'Trade Beacon activates and anchors Market Stall right beside the beacon'
    );

    // Render normal dusk vs lowPerf dusk: verify striped canopy + crates + graceful lowPerf culling
    s.hour = 21;
    const dusk = computeNightDarkness(s);
    const fullRec = createRecordingCanvasContext();
    drawMarketStallAccents(fullRec.ctx, s, 0, s.width, 0, s.height, 40, dusk, false, false);
    const lowRec = createRecordingCanvasContext();
    drawMarketStallAccents(lowRec.ctx, s, 0, s.width, 0, s.height, 40, dusk, true, false);

    check(fullRec.nonFiniteCalls.length === 0 && lowRec.nonFiniteCalls.length === 0, 'Market stall renders with 0 NaN in normal and lowPerf');
    check(
      fullRec.fillStylesUsed.has('#b91c1c') &&
        fullRec.fillStylesUsed.has('#fef3c7') &&
        fullRec.fillStylesUsed.has('#a16207'),
      'Market stall renders crimson/cream striped canvas canopy and timber trade crates'
    );
    check(
      fullRec.getRadialGradients() >= 1 && lowRec.getRadialGradients() === 0,
      'Market stall dusk lantern radial gradient is gracefully culled in lowPerf'
    );
    check(
      lowRec.getDrawCalls() < fullRec.getDrawCalls(),
      `Market stall lowPerf simplifies draw calls (${lowRec.getDrawCalls()} < ${fullRec.getDrawCalls()})`
    );
  }

  // =========================================================================
  // 3. Frontier Relic Monuments / Pedestals (Optional-Chained & All 3 Relics)
  // =========================================================================
  {
    const s = makeLivingSquareState(19303);
    putStruct(s, 15, 13, 'campfire');
    markGridDirty(s);

    // Absent / corrupt / discovered-only frontierRelics -> 0 installed, 0 throws
    check(resolveInstalledFrontierRelics(s).length === 0, 'Absent state.frontierRelics resolves 0 installed relics safely');
    const ext = s as GameState & { frontierRelics?: unknown };
    ext.frontierRelics = { discovered: ['archon_solar_lens'], installed: [], records: { archon_solar_lens: { installed: false } } };
    check(resolveInstalledFrontierRelics(s).length === 0, 'Discovered-only relics do not render installed pedestals');
    ext.frontierRelics = 'corrupt_payload';
    check(resolveInstalledFrontierRelics(s).length === 0, 'Corrupt state.frontierRelics payload fails safe to [] without throwing');

    const baseNightLights = computeNightLightingMetrics(s, true, s.gameTime).lightCount;

    // Test each relic individually with Track 2's exact object shape
    const relicPalettes: Array<{
      id: 'archon_solar_lens' | 'orbital_star_compass' | 'cryo_seed_vault';
      expectedFill: string;
      expectedAccent: string;
    }> = [
      { id: 'archon_solar_lens', expectedFill: '#f59e0b', expectedAccent: '#fef08a' },
      { id: 'orbital_star_compass', expectedFill: '#38bdf8', expectedAccent: '#e0f2fe' },
      { id: 'cryo_seed_vault', expectedFill: '#0f766e', expectedAccent: '#34d399' },
    ];

    for (const rp of relicPalettes) {
      ext.frontierRelics = {
        discovered: [rp.id],
        installed: [rp.id],
        records: { [rp.id]: { id: rp.id, installed: true, installedDay: 12 } },
      };
      const resolved = resolveInstalledFrontierRelics(s);
      check(
        resolved.length === 1 && resolved[0] === rp.id,
        `resolveInstalledFrontierRelics detects installed "${rp.id}"`
      );
      const placements = computeRelicMonumentPlacements(s);
      check(
        placements.length === 1 &&
          Number.isFinite(placements[0].tileX) &&
          Number.isFinite(placements[0].tileY),
        `computeRelicMonumentPlacements places "${rp.id}" cleanly near town square`
      );
      const rec = createRecordingCanvasContext();
      drawRelicMonuments(rec.ctx, s, 0, s.width, 0, s.height, 44.5, 0.35, false, false);
      check(rec.nonFiniteCalls.length === 0, `Relic "${rp.id}" pedestal renders with 0 NaN`);
      check(
        rec.fillStylesUsed.has('#475569') &&
          rec.fillStylesUsed.has(rp.expectedFill) &&
          rec.fillStylesUsed.has(rp.expectedAccent) &&
          rec.getRadialGradients() >= 1,
        `Relic "${rp.id}" renders carved stone pedestal + distinctive glowing centerpiece`
      );
    }

    // All 3 relics installed simultaneously: canonical order, night lighting boost, lowPerf culling
    ext.frontierRelics = {
      discovered: ['cryo_seed_vault', 'archon_solar_lens', 'orbital_star_compass'],
      installed: ['cryo_seed_vault', 'archon_solar_lens', 'orbital_star_compass'],
      records: {
        archon_solar_lens: { id: 'archon_solar_lens', installed: true },
        orbital_star_compass: { id: 'orbital_star_compass', installed: true },
        cryo_seed_vault: { id: 'cryo_seed_vault', installed: true },
      },
    };
    const allResolved = resolveInstalledFrontierRelics(s);
    check(
      allResolved.join(',') === 'archon_solar_lens,orbital_star_compass,cryo_seed_vault',
      'All 3 installed relics sort in strict canonical deterministic order'
    );
    const relicNightLights = computeNightLightingMetrics(s, true, s.gameTime).lightCount;
    check(
      relicNightLights >= baseNightLights + 3,
      `All 3 installed relics contribute glowing night light pools (${relicNightLights} >= ${baseNightLights + 3})`
    );

    const allFull = createRecordingCanvasContext();
    drawRelicMonuments(allFull.ctx, s, 0, s.width, 0, s.height, 44.5, 0.4, false, false);
    const allLow = createRecordingCanvasContext();
    drawRelicMonuments(allLow.ctx, s, 0, s.width, 0, s.height, 44.5, 0.4, true, false);
    check(
      allFull.getRadialGradients() === 3 && allLow.getRadialGradients() === 0,
      'All 3 relic pedestals emit 3 radial glow gradients normally and 0 in lowPerf'
    );
  }

  // =========================================================================
  // 4. Expressive Twilight Lanterns & Living Idle Breathing / Working Sway
  // =========================================================================
  {
    const s = makeLivingSquareState(19404);
    buildCabin(s, 8, 10, 5, 5); // Indoor room covering (9..11, 11..13)
    markGridDirty(s);

    const walker = s.pawns[0];
    walker.x = 16.5;
    walker.y = 15.5;
    walker.path = [{ x: 18, y: 15 }];

    const indoorWalker = s.pawns[1];
    indoorWalker.x = 10.5;
    indoorWalker.y = 12.5;
    indoorWalker.path = [{ x: 11, y: 12 }];

    const idleOutdoor = s.pawns[2];
    idleOutdoor.x = 15.5;
    idleOutdoor.y = 15.5;
    idleOutdoor.path = [];

    // Living breathing & working sway checks
    const idleMotionT1 = computeLivingPawnMotion(idleOutdoor, false, false, 10.0, false);
    const idleMotionT2 = computeLivingPawnMotion(idleOutdoor, false, false, 10.8, false);
    const workMotion = computeLivingPawnMotion(idleOutdoor, true, false, 10.2, false);
    const rmMotion = computeLivingPawnMotion(idleOutdoor, true, false, 10.2, true);
    const sleepMotion = computeLivingPawnMotion(idleOutdoor, false, true, 10.2, false);
    const nanMotion = computeLivingPawnMotion(idleOutdoor, false, false, Number.NaN, false);

    check(
      Number.isFinite(idleMotionT1.breathOffsetY) &&
        Number.isFinite(idleMotionT1.swayRad) &&
        (idleMotionT1.breathOffsetY !== idleMotionT2.breathOffsetY ||
          idleMotionT1.swayRad !== idleMotionT2.swayRad),
      'Conscious idle colonist exhibits smooth deterministic living breathing & posture sway'
    );
    check(
      Math.abs(workMotion.swayRad) <= 0.06 && Number.isFinite(workMotion.swayRad),
      'Working colonist exhibits subtle bounded working sway'
    );
    check(
      rmMotion.breathOffsetY === 0 && rmMotion.swayRad === 0 && sleepMotion.swayRad === 0,
      'reducedMotion and sleeping cleanly zero living breathing & sway'
    );
    check(
      Number.isFinite(nanMotion.breathOffsetY) && Number.isFinite(nanMotion.swayRad),
      'computeLivingPawnMotion guards NaN animTime safely'
    );

    // Twilight lantern hour & indoor/outdoor gating
    s.hour = 13;
    check(!shouldCarryTwilightLantern(s, walker), 'Midday (hour=13) outdoor walker carries no twilight lantern');
    s.hour = 18.5;
    check(!shouldCarryTwilightLantern(s, walker), 'Pre-dusk (hour=18.5) carries no twilight lantern');
    s.hour = 19;
    check(shouldCarryTwilightLantern(s, walker), 'Dusk (hour=19) outdoor walking colonist carries twilight lantern');
    s.hour = 4;
    check(shouldCarryTwilightLantern(s, walker), 'Pre-dawn (hour=4) outdoor walking colonist carries twilight lantern');
    check(!shouldCarryTwilightLantern(s, indoorWalker), 'Indoor walking colonist does not carry outdoor twilight lantern');
    check(!shouldCarryTwilightLantern(s, idleOutdoor), 'Stationary outdoor colonist does not carry walking lantern');

    // Direct drawColonistTwilightLantern full vs lowPerf check
    const lanternFull = createRecordingCanvasContext();
    drawColonistTwilightLantern(lanternFull.ctx, walker, 22.4, 0.5, false, false);
    const lanternLow = createRecordingCanvasContext();
    drawColonistTwilightLantern(lanternLow.ctx, walker, 22.4, 0.5, true, false);
    check(
      lanternFull.nonFiniteCalls.length === 0 &&
        lanternLow.nonFiniteCalls.length === 0 &&
        lanternFull.fillStylesUsed.has('#fde047') &&
        lanternFull.getRadialGradients() === 1 &&
        lanternLow.getRadialGradients() === 0,
      'Handheld twilight lantern renders glowing warm amber halo normally and culls gradient in lowPerf'
    );

    // Night lighting metrics include warm twilight colonist lantern pool
    s.hour = 21;
    const lightsWithWalker = computeNightLightingMetrics(s, true, s.gameTime).warmLightCount;
    walker.path = [];
    const lightsWithoutWalker = computeNightLightingMetrics(s, true, s.gameTime).warmLightCount;
    check(
      lightsWithWalker === lightsWithoutWalker + 1,
      `Outdoor walking colonist at dusk adds 1 warm twilight lantern light pool (${lightsWithWalker} === ${lightsWithoutWalker} + 1)`
    );
  }

  // =========================================================================
  // 5. Full renderGame Integration: 0 Math.random(), 0 NaN, lowPerf Culling,
  //    and Byte-for-Byte Deterministic Parity Across Day/Dusk/Night/Modes
  // =========================================================================
  {
    const s = makeLivingSquareState(19505);
    putStruct(s, 13, 12, 'campfire');
    putStruct(s, 15, 12, 'stove');
    putStruct(s, 17, 12, 'hearth_cafe');
    putStruct(s, 19, 12, 'forge');
    putStruct(s, 15, 14, 'tavern_bar');
    putStruct(s, 11, 10, 'solar_panel');
    putStruct(s, 12, 10, 'battery');
    (s.tiles[14][18] as { structure: unknown }).structure = { type: 'trade_beacon', hp: 120, maxHp: 120 };
    markGridDirty(s);

    const ext = s as GameState & {
      frontierRelics?: unknown;
      artisanContracts?: Array<{ id: string; status: string }>;
    };
    ext.frontierRelics = {
      discovered: ['archon_solar_lens', 'orbital_star_compass', 'cryo_seed_vault'],
      installed: ['archon_solar_lens', 'orbital_star_compass', 'cryo_seed_vault'],
      records: {
        archon_solar_lens: { id: 'archon_solar_lens', installed: true },
        orbital_star_compass: { id: 'orbital_star_compass', installed: true },
        cryo_seed_vault: { id: 'cryo_seed_vault', installed: true },
      },
    };
    ext.artisanContracts = [{ id: 'artisan_square_1', status: 'open' }];

    // Set colonists to walk outdoors + work + stand idle
    s.pawns[0].x = 14.5;
    s.pawns[0].y = 16.0;
    s.pawns[0].path = [{ x: 17, y: 16 }];
    s.pawns[1].x = 19.2;
    s.pawns[1].y = 12.8;
    s.pawns[1].job = { type: 'build', label: 'Forging', targetX: 19, targetY: 12 };
    s.pawns[2].x = 16.0;
    s.pawns[2].y = 15.8;
    s.pawns[2].job = { type: 'idle', label: 'Idle' };

    const origRandom = Math.random;
    const origNow = performance.now.bind(performance);
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in Wave 19 Living Square render loops');
    };
    performance.now = () => 91919.0;

    try {
      const cam = { x: 16 * TILE_SIZE, y: 14 * TILE_SIZE, zoom: 1.25 };
      const scenarios: Array<{ label: string; hour: number; lowPerf: boolean; reducedMotion: boolean }> = [
        { label: 'day full', hour: 13, lowPerf: false, reducedMotion: false },
        { label: 'dusk full', hour: 20, lowPerf: false, reducedMotion: false },
        { label: 'night full', hour: 2, lowPerf: false, reducedMotion: false },
        { label: 'dusk lowPerf', hour: 20, lowPerf: true, reducedMotion: false },
        { label: 'night reducedMotion', hour: 22, lowPerf: false, reducedMotion: true },
      ];

      let duskFullDraws = 0;
      let duskFullGradients = 0;
      let duskLowDraws = 0;
      let duskLowGradients = 0;

      for (const sc of scenarios) {
        s.hour = sc.hour;
        s.hudPrefs = { reducedMotion: sc.reducedMotion, lowPerf: sc.lowPerf, noShake: true };
        s.screenShake = 0;

        const r1 = createRecordingCanvasContext();
        const r2 = createRecordingCanvasContext();
        renderGame(r1.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
        renderGame(r2.ctx, 840, 560, s, cam, [], { category: 'select' }, null);

        check(
          r1.nonFiniteCalls.length === 0 && r2.nonFiniteCalls.length === 0,
          `${sc.label}: 0 NaN/Infinity canvas calls`
        );
        check(
          r1.opTrace.length === r2.opTrace.length && r1.opTrace.join('|') === r2.opTrace.join('|'),
          `${sc.label}: byte-for-byte deterministic render parity (${r1.opTrace.length} ops)`
        );

        if (sc.label === 'dusk full') {
          duskFullDraws = r1.getDrawCalls();
          duskFullGradients = r1.getRadialGradients();
        } else if (sc.label === 'dusk lowPerf') {
          duskLowDraws = r1.getDrawCalls();
          duskLowGradients = r1.getRadialGradients();
        }
      }

      check(
        duskLowDraws < duskFullDraws && duskLowGradients < duskFullGradients,
        `lowPerf gracefully culls heavy Living Square effects (draws: ${duskLowDraws} < ${duskFullDraws}, gradients: ${duskLowGradients} < ${duskFullGradients})`
      );
    } finally {
      Math.random = origRandom;
      performance.now = origNow;
    }

    check(randomCalls === 0, `0 Math.random() calls invoked across all Wave 19 renders (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 19 2.5D Living Town Square Visuals: dynamic hearth/stove/campfire/forge chimney smoke + dusk embers (FPS-capped), striped market stall canopies & stacked trade crates, optional-chained Frontier Relic stone pedestals (solar lens / star compass / cryo seed vault), living colonist breathing/working sway & outdoor twilight lanterns, 0 NaN, 0 Math.random(), lowPerf graceful culling, and byte-for-byte deterministic parity',
  };
}
