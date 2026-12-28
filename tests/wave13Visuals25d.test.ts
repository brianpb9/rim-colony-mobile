import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  MIN_DOOR_SIGNBOARD_ZOOM,
  MIN_ZOOM_IN_LIFE_ZOOM,
  computeDoorSignboardBadges,
  computeNightDarkness,
  computeNightLightingMetrics,
  computeSignboardSwayAngle,
  findActiveVenuePatronEffect,
  renderGame,
  resolveElectedLeaderId,
} from '../src/game/renderer';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeVillageCamp(colonistCount = 6, seed = 13013): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Cozy Frontier Watch',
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
  state.gameTime = 84.25;
  state.day = 9;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.mayorId = null;

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const colonists: Pawn[] = [];

  for (let i = 0; i < colonistCount; i++) {
    const src = baseColonists[i] ?? template;
    colonists.push({
      ...structuredClone(src),
      id: `w13_col_${i + 1}`,
      name: `Settler ${i + 1}`,
      faction: 'colony',
      x: 10.5 + i * 2.2,
      y: 16.5,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      isMayor: false,
      food: 88,
      rest: 88,
      joy: 78,
      mood: 80,
      targetMood: 80,
      mentalBreakUntil: 0,
      illness: null,
      scars: [],
      familyIds: [],
      owedLifeTo: undefined,
      awayOnExpeditionId: null,
      speechBubble: null,
      welcome: undefined,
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

function buildHall(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wallType: 'wood_wall' | 'stone_wall' = 'wood_wall'
): { doorX: number; doorY: number } {
  const doorX = x0 + Math.floor(w / 2);
  const doorY = y0 + h - 1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const border = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (border) {
        putStruct(state, x, y, x === doorX && y === doorY ? 'door' : wallType);
      } else {
        state.tiles[y][x].terrain = wallType === 'stone_wall' ? 'stone_floor' : 'wood_floor';
      }
    }
  }
  return { doorX, doorY };
}

function createRecordingCanvasContext() {
  const nonFiniteCalls: string[] = [];
  const drawnTexts: string[] = [];
  const opTrace: string[] = [];
  let drawCalls = 0;
  let radialGradients = 0;
  let rotateCalls = 0;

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
    fillText: (...args: unknown[]) => {
      record('fillText', args);
      if (typeof args[0] === 'string') drawnTexts.push(args[0]);
    },
    strokeText: (...args: unknown[]) => record('strokeText', args),
  };

  const ctx = new Proxy(target, {
    get: (obj, key) => (key in obj ? obj[key as string] : () => {}),
  }) as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    nonFiniteCalls,
    drawnTexts,
    opTrace,
    getDrawCalls: () => drawCalls,
    getRadialGradients: () => radialGradients,
    getRotateCalls: () => rotateCalls,
  };
}

export function runWave13Visuals25dTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`wave13Visuals25d failed: ${label}`);
    assertions++;
  };

  // =========================================================================
  // 1. computeDoorSignboardBadges: All 6 Enclosed Hall Types + Exclusions
  // =========================================================================
  const s = makeVillageCamp(6, 13101);
  // Power for Cold Cellar cooler
  putStruct(s, 4, 4, 'solar_panel');
  putStruct(s, 5, 4, 'solar_panel');
  putStruct(s, 6, 4, 'battery');

  // (a) Frontier Tavern
  const tavernDoor = buildHall(s, 6, 8, 5, 5, 'wood_wall');
  putStruct(s, 8, 10, 'tavern_bar');

  // (b) Hearth Cafe
  const cafeDoor = buildHall(s, 13, 8, 5, 5, 'wood_wall');
  putStruct(s, 15, 10, 'hearth_cafe');

  // (c) Entertainment Hall
  const entDoor = buildHall(s, 20, 8, 5, 5, 'wood_wall');
  putStruct(s, 22, 10, 'game_hall');

  // (d) Workshop / Production Hall
  const workDoor = buildHall(s, 27, 8, 5, 5, 'stone_wall');
  putStruct(s, 29, 10, 'forge');

  // (e) Hospital / Infirmary Clinic
  const hospDoor = buildHall(s, 6, 16, 5, 5, 'stone_wall');
  putStruct(s, 8, 18, 'med_bed');

  // (f) Cold Cellar / Cold Storage
  const coldDoor = buildHall(s, 13, 16, 5, 5, 'stone_wall');
  putStruct(s, 15, 18, 'shelf');
  putStruct(s, 16, 18, 'cooler');

  // (g) Excluded rooms: Private Bedroom, Empty Shell, and Open-Air Door
  const bedDoor = buildHall(s, 20, 16, 5, 5, 'wood_wall');
  putStruct(s, 22, 18, 'bed');

  const emptyDoor = buildHall(s, 27, 16, 5, 5, 'wood_wall');
  putStruct(s, 35, 12, 'door'); // Free-standing unenclosed door

  // Outdoor connecting walkways (Wave 12 style) right outside doors
  for (let x = 7; x <= 30; x++) {
    s.tiles[13][x].terrain = x % 2 === 0 ? 'wood_floor' : 'stone_floor';
  }
  for (let x = 7; x <= 17; x++) {
    s.tiles[21][x].terrain = 'stone_floor';
  }

  markGridDirty(s);

  const badges = computeDoorSignboardBadges(s);
  check(
    badges.length === 6,
    `Expected exactly 6 hall door signboards (tavern/cafe/entertainment/workshop/hospital/cold_storage), got ${badges.length} (${badges.map((b) => `${b.kind}@${b.x},${b.y}`).join(', ')})`
  );

  const byCoord = new Map(badges.map((b) => [`${b.x},${b.y}`, b]));
  const bTavern = byCoord.get(`${tavernDoor.doorX},${tavernDoor.doorY}`);
  const bCafe = byCoord.get(`${cafeDoor.doorX},${cafeDoor.doorY}`);
  const bEnt = byCoord.get(`${entDoor.doorX},${entDoor.doorY}`);
  const bWork = byCoord.get(`${workDoor.doorX},${workDoor.doorY}`);
  const bHosp = byCoord.get(`${hospDoor.doorX},${hospDoor.doorY}`);
  const bCold = byCoord.get(`${coldDoor.doorX},${coldDoor.doorY}`);

  check(bTavern?.kind === 'tavern' && bTavern.emblem === 'tankard', 'Tavern door classified with tankard emblem');
  check(bCafe?.kind === 'cafe' && bCafe.emblem === 'teacup', 'Cafe door classified with teacup emblem');
  check(bEnt?.kind === 'entertainment' && bEnt.emblem === 'music', 'Entertainment door classified with music emblem');
  check(bWork?.kind === 'workshop' && bWork.emblem === 'anvil', 'Workshop door classified with anvil emblem');
  check(bHosp?.kind === 'hospital' && bHosp.emblem === 'cross', 'Hospital door classified with cross emblem');
  check(
    bCold?.kind === 'storage' && bCold.emblem === 'frost' && bCold.isColdCellar === true,
    'Cold Cellar door classified as cold storage with frost emblem'
  );

  check(!byCoord.has(`${bedDoor.doorX},${bedDoor.doorY}`), 'Bedroom door excluded from hall signboards');
  check(!byCoord.has(`${emptyDoor.doorX},${emptyDoor.doorY}`), 'Empty walled shell excluded from hall signboards');
  check(!byCoord.has('35,12'), 'Unenclosed standalone door excluded from hall signboards');

  for (const b of badges) {
    check(
      b.outDx === 0 && b.outDy === 1,
      `South-facing hall door ${b.id} resolves exterior porch south (outDx=${b.outDx}, outDy=${b.outDy})`
    );
    check(
      Number.isFinite(b.porchX) && Number.isFinite(b.porchY) && b.porchY > b.y + 0.5,
      `Badge ${b.id} porch coords strictly finite and outside doorway threshold`
    );
  }

  // Deterministic signboard sway angle + reducedMotion freeze + NaN safety
  {
    const expected = Math.sin(10.5 * 1.6 + tavernDoor.doorX) * 0.14;
    const actual = computeSignboardSwayAngle(tavernDoor.doorX, 10.5, false);
    check(Math.abs(actual - expected) < 1e-12, 'computeSignboardSwayAngle uses deterministic Math.sin(t * 1.6 + tile.x)');
    check(computeSignboardSwayAngle(tavernDoor.doorX, 10.5, true) === 0, 'reducedMotion freezes signboard sway to 0');
    check(
      Number.isFinite(computeSignboardSwayAngle(Number.NaN, Number.POSITIVE_INFINITY, false)),
      'computeSignboardSwayAngle guards non-finite inputs'
    );
  }

  // =========================================================================
  // 2. Elected Leader Resolver & Active Venue Patron Effects (Pure, Non-Mutating)
  // =========================================================================
  {
    check(resolveElectedLeaderId(s) === null, 'No leader before election');

    // (a) Standard mayorId
    s.mayorId = s.pawns[0].id;
    check(resolveElectedLeaderId(s) === s.pawns[0].id, 'Resolves leader from state.mayorId');

    // (b) state.leadership?.leaderId (non-mutating)
    const ext = s as GameState & {
      leadership?: { leaderId?: string | null };
      civicLife?: { leaderId?: string | null };
    };
    ext.leadership = { leaderId: s.pawns[1].id };
    const beforeSnap = JSON.stringify({ mayorId: s.mayorId, leadership: ext.leadership });
    check(resolveElectedLeaderId(s) === s.pawns[1].id, 'Resolves leader from state.leadership?.leaderId');
    check(
      JSON.stringify({ mayorId: s.mayorId, leadership: ext.leadership }) === beforeSnap,
      'resolveElectedLeaderId does not mutate state'
    );

    // (c) state.civicLife?.leaderId fallback
    delete ext.leadership;
    ext.civicLife = { leaderId: s.pawns[2].id };
    s.mayorId = null;
    check(resolveElectedLeaderId(s) === s.pawns[2].id, 'Resolves leader from state.civicLife?.leaderId');

    // Cleanly set primary elected leader for rendering tests
    delete ext.civicLife;
    s.mayorId = s.pawns[0].id;
    s.pawns[0].isMayor = true;
    s.pawns[0].x = 11.5;
    s.pawns[0].y = 13.5;

    // Set up active Tavern colonist, Cafe colonist, Game Hall colonist, Physical Inn Guest (inn_*), and Trader
    const tavernCol = s.pawns[1];
    tavernCol.x = 8.4;
    tavernCol.y = 10.6;
    tavernCol.job = { type: 'recreation', label: 'Unwinding at Tavern', targetX: 8, targetY: 10 };

    const cafeCol = s.pawns[2];
    cafeCol.x = 15.4;
    cafeCol.y = 10.6;
    cafeCol.job = { type: 'socialize', label: 'Warming up at Cafe', targetX: 15, targetY: 10 };

    const gameCol = s.pawns[3];
    gameCol.x = 22.4;
    gameCol.y = 10.6;
    gameCol.job = { type: 'recreation', label: 'Playing dice at Game Hall', targetX: 22, targetY: 10 };

    const innGuest: Pawn = {
      ...structuredClone(s.pawns[4]),
      id: 'inn_guest_rowan',
      name: 'Rowan',
      faction: 'visitor',
      x: 9.2,
      y: 10.5,
      job: { type: 'socialize', label: 'Visiting Frontier Tavern', targetX: 8, targetY: 10 },
      path: [],
      speechBubble: null,
    };

    const traderPawn: Pawn = {
      ...structuredClone(s.pawns[5]),
      id: 'trader_mira',
      name: 'Merchant Vega',
      faction: 'trader',
      x: 14.5,
      y: 13.5,
      job: { type: 'idle', label: 'Browsing camp' },
      path: [],
      speechBubble: null,
    };

    s.pawns.push(innGuest, traderPawn);

    check(findActiveVenuePatronEffect(s, tavernCol) === 'tavern', 'Active tavern colonist emits tavern note effect');
    check(findActiveVenuePatronEffect(s, cafeCol) === 'cafe', 'Active cafe colonist emits cafe steam effect');
    check(findActiveVenuePatronEffect(s, gameCol) === 'game_hall', 'Active game hall colonist emits game_hall effect');
    check(findActiveVenuePatronEffect(s, innGuest) === 'tavern', 'Physical Inn guest (inn_*) in tavern emits tavern effect');

    // Worker away from venues emits null
    const outdoorCol = s.pawns[4];
    outdoorCol.x = 32.5;
    outdoorCol.y = 24.5;
    outdoorCol.job = { type: 'chop', label: 'Chopping' };
    check(findActiveVenuePatronEffect(s, outdoorCol) === null, 'Outdoor chopping colonist emits no venue effect');
  }

  // =========================================================================
  // 3. Headless Render Matrix: Zoom (0.6, 0.85, 1.25), Day & Night,
  //    Normal / reducedMotion / lowPerf — 0 NaN, 0 Exceptions, Active Signals
  // =========================================================================
  {
    const cameraBase = { x: 16 * TILE_SIZE, y: 13 * TILE_SIZE };
    const drawCountsByZoom: Record<number, number> = {};
    let dayRadialGradients = 0;
    let nightRadialGradients = 0;

    const scenarios: Array<{
      label: string;
      hour: number;
      zoom: number;
      reducedMotion: boolean;
      lowPerf: boolean;
    }> = [
      { label: 'day z=0.60 normal', hour: 13, zoom: 0.6, reducedMotion: false, lowPerf: false },
      { label: 'day z=0.85 normal', hour: 13, zoom: 0.85, reducedMotion: false, lowPerf: false },
      { label: 'day z=1.25 normal', hour: 13, zoom: 1.25, reducedMotion: false, lowPerf: false },
      { label: 'night z=0.60 normal', hour: 22, zoom: 0.6, reducedMotion: false, lowPerf: false },
      { label: 'night z=0.85 normal', hour: 22, zoom: 0.85, reducedMotion: false, lowPerf: false },
      { label: 'night z=1.25 normal', hour: 22, zoom: 1.25, reducedMotion: false, lowPerf: false },
      { label: 'night z=1.25 reducedMotion', hour: 22, zoom: 1.25, reducedMotion: true, lowPerf: false },
      { label: 'night z=1.25 lowPerf', hour: 22, zoom: 1.25, reducedMotion: false, lowPerf: true },
      { label: 'day z=1.25 lowPerf+reducedMotion', hour: 13, zoom: 1.25, reducedMotion: true, lowPerf: true },
    ];

    for (const sc of scenarios) {
      s.hour = sc.hour;
      s.hudPrefs = {
        ...(s.hudPrefs ?? {}),
        reducedMotion: sc.reducedMotion,
        lowPerf: sc.lowPerf,
        noShake: true,
      };
      const rec = createRecordingCanvasContext();
      renderGame(
        rec.ctx,
        840,
        560,
        s,
        { x: cameraBase.x, y: cameraBase.y, zoom: sc.zoom },
        [s.pawns[0].id],
        { category: 'select' },
        null
      );

      check(
        rec.nonFiniteCalls.length === 0,
        `${sc.label}: 0 NaN/Infinity canvas calls (got ${rec.nonFiniteCalls.slice(0, 3).join(', ')})`
      );
      check(rec.getDrawCalls() > 120, `${sc.label}: emitted active draw calls (${rec.getDrawCalls()})`);

      if (sc.hour === 13 && !sc.reducedMotion && !sc.lowPerf) {
        drawCountsByZoom[sc.zoom] = rec.getDrawCalls();
        if (sc.zoom === 1.25) {
          dayRadialGradients = rec.getRadialGradients();
          check(
            rec.drawnTexts.includes('♪'),
            `day z=1.25 renders deterministic amber musical note ('♪') for active Tavern/Game Hall patrons`
          );
        }
      }
      if (sc.hour === 22 && sc.zoom === 1.25 && !sc.reducedMotion && !sc.lowPerf) {
        nightRadialGradients = rec.getRadialGradients();
      }
    }

    check(MIN_DOOR_SIGNBOARD_ZOOM === 0.72 && MIN_ZOOM_IN_LIFE_ZOOM === 0.9, 'Zoom LOD thresholds match spec (0.72 / 0.90)');
    check(
      drawCountsByZoom[0.85] > 0 && drawCountsByZoom[1.25] > 0,
      `Zoom LOD draw counts recorded cleanly (0.6=${drawCountsByZoom[0.6]}, 0.85=${drawCountsByZoom[0.85]}, 1.25=${drawCountsByZoom[1.25]})`
    );
    check(
      nightRadialGradients > dayRadialGradients,
      `Dusk/night (darkness=${computeNightDarkness(s).toFixed(2)}) casts warm porch & traveler lantern radial glows (night=${nightRadialGradients} > day=${dayRadialGradients})`
    );

    // Night lighting metrics include warm porch lanterns from enclosed hall doors
    s.hour = 22;
    const nightMetrics = computeNightLightingMetrics(s, true, s.gameTime);
    check(
      nightMetrics.warmLightCount >= 6 && nightMetrics.hasCampLegibility,
      `Night lighting incorporates enclosed hall porch lantern warmth (warmLights=${nightMetrics.warmLightCount})`
    );
  }

  // =========================================================================
  // 4. Zero Math.random() Guard & Byte-for-Byte Deterministic Render Parity
  // =========================================================================
  {
    const origRandom = Math.random;
    const origNow = performance.now.bind(performance);
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in Wave 13 render loops');
    };
    performance.now = () => 12345.0;

    try {
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: true };
      s.screenShake = 0;

      for (const [hour, zoom] of [
        [13, 0.6],
        [13, 0.85],
        [13, 1.25],
        [22, 1.25],
      ] as const) {
        s.hour = hour;
        const r1 = createRecordingCanvasContext();
        const r2 = createRecordingCanvasContext();
        const cam = { x: 16 * TILE_SIZE, y: 13 * TILE_SIZE, zoom };
        renderGame(r1.ctx, 840, 560, s, cam, [s.pawns[0].id], { category: 'select' }, null);
        renderGame(r2.ctx, 840, 560, s, cam, [s.pawns[0].id], { category: 'select' }, null);

        check(r1.nonFiniteCalls.length === 0 && r2.nonFiniteCalls.length === 0, `Parity(h=${hour},z=${zoom}): 0 NaN`);
        check(
          r1.opTrace.length === r2.opTrace.length && r1.opTrace.join('|') === r2.opTrace.join('|'),
          `Parity(h=${hour},z=${zoom}): identical deterministic canvas command stream (${r1.opTrace.length} ops)`
        );
      }

      // Also check reducedMotion deterministic parity
      s.hudPrefs = { reducedMotion: true, lowPerf: false, noShake: true };
      s.hour = 22;
      const rm1 = createRecordingCanvasContext();
      const rm2 = createRecordingCanvasContext();
      const cam = { x: 16 * TILE_SIZE, y: 13 * TILE_SIZE, zoom: 1.25 };
      renderGame(rm1.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
      renderGame(rm2.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
      check(
        rm1.opTrace.join('|') === rm2.opTrace.join('|'),
        'reducedMotion night render produces identical deterministic command stream'
      );
    } finally {
      Math.random = origRandom;
      performance.now = origNow;
    }

    check(randomCalls === 0, `Zero Math.random() calls invoked during all render frames (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 13 2.5D cozy frontier village visuals: 6 hall door signboards + dusk/night porch lantern glows, leader crown, Tavern/Cafe/Game Hall musical notes & steam curls, visitor/trader travel packs & lanterns, outdoor walkway trim, 0 NaN, 0 Math.random(), and deterministic render parity',
  };
}
