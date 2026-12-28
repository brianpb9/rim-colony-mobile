import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import {
  emitAmbientVenueParticles,
  getLiveRoomTemperatureAt,
  stepAmbientColonistChatter,
  stepSimulation,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  MAX_CANVAS_ROOM_LABELS,
  MIN_ROOM_LABEL_ZOOM,
  buildCanvasRoomLabels,
  computeVenueAmbientEffects,
  renderGame,
} from '../src/game/renderer';
import { applyPawnStress } from '../src/game/social/social';
import { exportCurrentProgress, loadSaveGame, saveGame } from '../src/game/storage';
import type { GameState, Pawn, RelationEdge, StructureType } from '../src/game/types';

function makeLivingTestCamp(colonistCount = 6, seed = 10101): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Drift-7 Living Watch',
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
  state.gameTime = 60;
  state.day = 4;
  state.hour = 14;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.speed = 1;
  state.paused = false;

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const names = ['Mira', 'Bram', 'Kael', 'Nora', 'Taro', 'Sera', 'Vex', 'Lina'];
  const colonists: Pawn[] = [];

  for (let i = 0; i < colonistCount; i++) {
    const src = baseColonists[i] ?? template;
    colonists.push({
      ...structuredClone(src),
      id: `w10_col_${i + 1}`,
      name: names[i] ?? `Colonist ${i + 1}`,
      faction: 'colony',
      x: 12.5 + i * 2.5,
      y: 12.5,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 85,
      rest: 85,
      joy: 75,
      mood: 76,
      targetMood: 76,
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

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wallType: 'wood_wall' | 'stone_wall' = 'stone_wall'
) {
  const place = (x: number, y: number, type: StructureType) => {
    const maxHp = STRUCTURES[type].maxHp;
    state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  };
  const doorX = x0 + Math.floor(w / 2);
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const border = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (border) {
        if (y === y0 + h - 1 && x === doorX) {
          place(x, y, 'door');
        } else {
          place(x, y, wallType);
        }
      } else {
        state.tiles[y][x].terrain = wallType === 'stone_wall' ? 'stone_floor' : 'wood_floor';
      }
    }
  }
}

function putStruct(state: GameState, x: number, y: number, type: StructureType) {
  const maxHp = STRUCTURES[type].maxHp;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
}

function setMutualRelation(
  state: GameState,
  aId: string,
  bId: string,
  opinion: number,
  status: RelationEdge['status']
) {
  state.relationships ??= {};
  state.relationships[aId] ??= {};
  state.relationships[bId] ??= {};
  const edge: RelationEdge = { opinion, status, lastInteractAt: state.gameTime, sharedEvents: 3 };
  state.relationships[aId][bId] = { ...edge };
  state.relationships[bId][aId] = { ...edge };
}

function createStrictCanvasRecorder() {
  const nonFiniteCalls: string[] = [];
  const drawnTexts: string[] = [];
  let drawCalls = 0;

  const checkFinite = (name: string, args: unknown[]) => {
    drawCalls++;
    for (let i = 0; i < args.length; i++) {
      const v = args[i];
      if (typeof v === 'number' && !Number.isFinite(v)) {
        nonFiniteCalls.push(`${name}(arg[${i}]=${String(v)})`);
      }
    }
  };

  const gradient = () => ({ addColorStop() {} });
  const target: Record<string, unknown> = {
    createLinearGradient: (...args: unknown[]) => {
      checkFinite('createLinearGradient', args);
      return gradient();
    },
    createRadialGradient: (...args: unknown[]) => {
      checkFinite('createRadialGradient', args);
      return gradient();
    },
    measureText: (text: string) => ({ width: String(text).length * 5.8 }),
    translate: (...args: unknown[]) => checkFinite('translate', args),
    rotate: (...args: unknown[]) => checkFinite('rotate', args),
    scale: (...args: unknown[]) => checkFinite('scale', args),
    arc: (...args: unknown[]) => checkFinite('arc', args),
    ellipse: (...args: unknown[]) => checkFinite('ellipse', args),
    moveTo: (...args: unknown[]) => checkFinite('moveTo', args),
    lineTo: (...args: unknown[]) => checkFinite('lineTo', args),
    quadraticCurveTo: (...args: unknown[]) => checkFinite('quadraticCurveTo', args),
    fillRect: (...args: unknown[]) => checkFinite('fillRect', args),
    strokeRect: (...args: unknown[]) => checkFinite('strokeRect', args),
    roundRect: (...args: unknown[]) => checkFinite('roundRect', args),
    fillText: (...args: unknown[]) => {
      checkFinite('fillText', args);
      if (typeof args[0] === 'string') drawnTexts.push(args[0]);
    },
    strokeText: (...args: unknown[]) => checkFinite('strokeText', args),
  };

  const ctx = new Proxy(target, {
    get: (obj, key) => (key in obj ? obj[key as string] : () => {}),
  }) as unknown as CanvasRenderingContext2D;

  return { ctx, nonFiniteCalls, drawnTexts, getDrawCalls: () => drawCalls };
}

function makeSeededPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function runWave10LivingMapTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave10LivingMap failed: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Diegetic Room & District Labels on Canvas (buildCanvasRoomLabels)
  // =========================================================================
  {
    const s = makeLivingTestCamp(6, 10110);
    // Power generator so cooler & heater run live
    putStruct(s, 4, 4, 'solar_panel');
    putStruct(s, 5, 4, 'solar_panel');
    putStruct(s, 6, 4, 'battery');

    // 8 iconic enclosed rooms spaced cleanly across the map
    // (a) Frontier Tavern (5x5 at 8,8)
    buildEnclosedRoom(s, 8, 8, 5, 5, 'wood_wall');
    putStruct(s, 10, 10, 'tavern_bar');

    // (b) Hearth Cafe (5x5 at 15,8)
    buildEnclosedRoom(s, 15, 8, 5, 5, 'wood_wall');
    putStruct(s, 17, 10, 'hearth_cafe');

    // (c) Entertainment Hall (5x5 at 22,8)
    buildEnclosedRoom(s, 22, 8, 5, 5, 'wood_wall');
    putStruct(s, 24, 10, 'game_hall');

    // (d) Workshop Hall (5x5 at 29,8)
    buildEnclosedRoom(s, 29, 8, 5, 5, 'stone_wall');
    putStruct(s, 31, 10, 'forge');
    putStruct(s, 32, 10, 'mill');

    // (e) Cold Cellar (5x5 at 8,16) — stone insulated + powered cooler + stockpile
    buildEnclosedRoom(s, 8, 16, 5, 5, 'stone_wall');
    putStruct(s, 9, 17, 'cooler');
    putStruct(s, 11, 17, 'cooler');
    s.tiles[18][10].zone = 'stockpile';

    // (f) Clinic (5x5 at 15,16)
    buildEnclosedRoom(s, 15, 16, 5, 5, 'stone_wall');
    putStruct(s, 17, 18, 'med_bed');

    // (g) Dining Hall (5x5 at 22,16)
    buildEnclosedRoom(s, 22, 16, 5, 5, 'wood_wall');
    putStruct(s, 24, 18, 'table');

    // (h) Barracks (5x5 at 29,16) — heated with heater in winter!
    buildEnclosedRoom(s, 29, 16, 5, 5, 'wood_wall');
    putStruct(s, 30, 18, 'bed');
    putStruct(s, 32, 18, 'bed');
    putStruct(s, 31, 17, 'heater');

    s.season = 'spring';
    s.hour = 13;
    markGridDirty(s);

    // Zoomed-out (< 0.85) returns empty array (zero clutter)
    check(buildCanvasRoomLabels(s, 0.5).length === 0, 'Zoom 0.5 must return zero room labels');
    check(buildCanvasRoomLabels(s, 0.84).length === 0, 'Zoom 0.84 (< 0.85) must return zero room labels');
    check(buildCanvasRoomLabels(s, Number.NaN).length === 0, 'NaN zoom must safely return zero room labels');

    // Zoomed-in (>= 0.85) returns all 8 iconic labels
    const labelsAtMin = buildCanvasRoomLabels(s, MIN_ROOM_LABEL_ZOOM);
    check(labelsAtMin.length === 8, `Expected 8 room labels at zoom 0.85, got ${labelsAtMin.length}`);

    const labels = buildCanvasRoomLabels(s, 1.15);
    check(labels.length === 8, `Expected 8 room labels at zoom 1.15, got ${labels.length}`);

    const byTitle = new Map(labels.map((l) => [l.title, l]));
    check(byTitle.has('Frontier Tavern'), 'Missing Frontier Tavern label');
    check(byTitle.has('Hearth Cafe'), 'Missing Hearth Cafe label');
    check(byTitle.has('Entertainment Hall'), 'Missing Entertainment Hall label');
    check(byTitle.has('Workshop Hall'), 'Missing Workshop Hall label');
    check(byTitle.has('Cold Cellar'), 'Missing Cold Cellar label');
    check(byTitle.has('Clinic'), 'Missing Clinic label');
    check(byTitle.has('Dining Hall'), 'Missing Dining Hall label');
    check(byTitle.has('Barracks'), 'Missing Barracks label');

    // Verify real live temperature from getLiveRoomTemperatureAt matches Cold Cellar & Heated Barracks
    const cellarThermal = getLiveRoomTemperatureAt(s, 10, 18);
    const cellarLabel = byTitle.get('Cold Cellar')!;
    check(cellarThermal.enclosed && cellarThermal.roomTemp < 5, `Cold Cellar must be <5°C (got ${cellarThermal.roomTemp}°C)`);
    check(
      cellarLabel.showTemp &&
        cellarLabel.roomTemp === Math.round(cellarThermal.roomTemp) &&
        cellarLabel.label === `Cold Cellar ${Math.round(cellarThermal.roomTemp)}°C`,
      `Cold Cellar label must display live temp (got "${cellarLabel.label}", thermal=${cellarThermal.roomTemp}°C)`
    );

    const barracksThermal = getLiveRoomTemperatureAt(s, 31, 18);
    const barracksLabel = byTitle.get('Barracks')!;
    check(
      barracksLabel.showTemp &&
        barracksLabel.label === `Barracks ${Math.round(barracksThermal.roomTemp)}°C`,
      `Heated Barracks must display live temp (got "${barracksLabel.label}", thermal=${barracksThermal.roomTemp}°C)`
    );

    const cafeLabel = byTitle.get('Hearth Cafe')!;
    check(cafeLabel.showTemp && cafeLabel.label.startsWith('Hearth Cafe '), 'Heated Hearth Cafe shows live temp');

    const clinicLabel = byTitle.get('Clinic')!;
    check(clinicLabel.label === 'Clinic' && !clinicLabel.showTemp, 'Unheated Clinic renders clean "Clinic" label');

    const diningLabel = byTitle.get('Dining Hall')!;
    check(diningLabel.label === 'Dining Hall', 'Unheated Dining Hall renders clean "Dining Hall" label');

    // Add 6 more enclosed rooms -> must stay strictly bounded <= MAX_CANVAS_ROOM_LABELS and non-overlapping
    for (let i = 0; i < 6; i++) {
      buildEnclosedRoom(s, 8 + i * 6, 24, 5, 5, 'wood_wall');
      putStruct(s, 10 + i * 6, 26, 'bed');
    }
    markGridDirty(s);
    const bounded = buildCanvasRoomLabels(s, 1.0);
    check(
      bounded.length <= MAX_CANVAS_ROOM_LABELS,
      `Room labels must be capped <= ${MAX_CANVAS_ROOM_LABELS} (got ${bounded.length})`
    );
    // Iconic social venues remain prioritized above extra dorms
    check(
      bounded.some((l) => l.title === 'Frontier Tavern') &&
        bounded.some((l) => l.title === 'Hearth Cafe') &&
        bounded.some((l) => l.title === 'Cold Cellar'),
      'Priority keeps Frontier Tavern, Hearth Cafe, and Cold Cellar when bounded'
    );
    // Pairwise non-overlapping check
    const minDx = Math.max(2.6, 3.8 / 1.0);
    const minDy = Math.max(1.4, 2.0 / 1.0);
    let anyOverlap = false;
    for (let i = 0; i < bounded.length; i++) {
      for (let j = i + 1; j < bounded.length; j++) {
        if (Math.abs(bounded[i].x - bounded[j].x) < minDx && Math.abs(bounded[i].y - bounded[j].y) < minDy) {
          anyOverlap = true;
        }
      }
    }
    check(!anyOverlap, 'Returned canvas room labels must never overlap each other');

    // =========================================================================
    // 2. Ambient Workshop & Social Venue Effects (computeVenueAmbientEffects + emitAmbientVenueParticles)
    // =========================================================================
    s.hour = 13; // daytime baseline
    // Idle forge & mill first
    for (const p of s.pawns) {
      p.x = 40.5;
      p.y = 40.5;
      p.job = { type: 'idle', label: 'Idle' };
    }
    const idleEffects = computeVenueAmbientEffects(s);
    check(idleEffects.length === 5, `Expected 5 venue ambient effects, got ${idleEffects.length}`);
    const idleByKind = new Map(idleEffects.map((e) => [e.kind, e]));
    check(idleByKind.get('forge')?.effectType === 'anvil_sparks' && !idleByKind.get('forge')?.active, 'Idle forge is anvil_sparks inactive');
    check(idleByKind.get('hearth_cafe')?.effectType === 'steam_oven_glow' && idleByKind.get('hearth_cafe')!.particleCount > 0, 'Hearth Cafe emits gentle steam even at idle');
    check(idleByKind.get('tavern_bar')?.effectType === 'lantern_cheer', 'Tavern bar has lantern_cheer effect');
    check(idleByKind.get('game_hall')?.effectType === 'candle_shimmer', 'Game hall has candle_shimmer effect');
    check(idleByKind.get('mill')?.effectType === 'flour_dust' && idleByKind.get('mill')?.particleCount === 0, 'Idle mill emits 0 flour dust');

    // Now activate all 5 venues with colonists working/unwinding + evening hour
    s.hour = 20;
    s.pawns[0].x = 31.5;
    s.pawns[0].y = 10.5;
    s.pawns[0].job = { type: 'workshop', label: 'Forging blade', targetX: 31, targetY: 10 };

    s.pawns[1].x = 32.5;
    s.pawns[1].y = 10.5;
    s.pawns[1].job = { type: 'workshop', label: 'Milling flour', targetX: 32, targetY: 10 };

    s.pawns[2].x = 10.5;
    s.pawns[2].y = 10.5;
    s.pawns[2].job = { type: 'recreation', label: 'Unwinding at Tavern', targetX: 10, targetY: 10 };

    s.pawns[3].x = 17.5;
    s.pawns[3].y = 10.5;
    s.pawns[3].job = { type: 'recreation', label: 'Sipping Hearth Tea', targetX: 17, targetY: 10 };

    s.pawns[4].x = 24.5;
    s.pawns[4].y = 10.5;
    s.pawns[4].job = { type: 'recreation', label: 'Playing Chess', targetX: 24, targetY: 10 };

    const activeEffects = computeVenueAmbientEffects(s);
    const activeByKind = new Map(activeEffects.map((e) => [e.kind, e]));
    check(
      activeByKind.get('forge')!.active &&
        activeByKind.get('forge')!.intensity > idleByKind.get('forge')!.intensity &&
        activeByKind.get('forge')!.particleCount >= 5,
      'Active forge boosts anvil sparks intensity and particle count'
    );
    check(
      activeByKind.get('mill')!.active && activeByKind.get('mill')!.particleCount >= 5,
      'Active mill emits soft flour dust puffs while milling'
    );
    check(
      activeByKind.get('tavern_bar')!.active &&
        activeByKind.get('tavern_bar')!.occupantCount === 1 &&
        activeByKind.get('tavern_bar')!.intensity > idleByKind.get('tavern_bar')!.intensity,
      'Occupied evening tavern boosts lantern halo & cheer shimmer'
    );
    check(
      activeByKind.get('hearth_cafe')!.active && activeByKind.get('hearth_cafe')!.occupantCount === 1,
      'Occupied Hearth Cafe activates full steam & oven glow'
    );
    check(
      activeByKind.get('game_hall')!.active && activeByKind.get('game_hall')!.occupantCount === 1,
      'Occupied Game Hall activates candlelight shimmer'
    );

    // Verify emitAmbientVenueParticles uses ZERO Math.random calls
    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };
    try {
      s.particles = [];
      s.gameTime = 60.86; // crosses 0.85s bucket from 60.0 -> 60.86
      const emitted = emitAmbientVenueParticles(s, 0.9);
      check(emitted >= 4, `Expected >=4 deterministic venue particles emitted, got ${emitted}`);
      check(s.particles.length === emitted, 'Emitted particles pushed to state.particles');
      check(randomCalls === 0, `emitAmbientVenueParticles must make 0 Math.random calls (got ${randomCalls})`);
    } finally {
      Math.random = origRandom;
    }

    // =========================================================================
    // 3. Headless Render Verification (0-NaN across zoomed-out, zoomed-in, night, lowPerf)
    // =========================================================================
    const camIn = { x: 16 * TILE_SIZE, y: 14 * TILE_SIZE, zoom: 1.0 };
    const recIn = createStrictCanvasRecorder();
    renderGame(
      recIn.ctx,
      960,
      640,
      s,
      camIn,
      [],
      { category: 'select' },
      null,
      false,
      true,
      false
    );
    check(recIn.nonFiniteCalls.length === 0, `Zoomed-in render had non-finite calls: ${recIn.nonFiniteCalls.join(', ')}`);
    check(recIn.getDrawCalls() > 200, 'Zoomed-in render executed full draw pipeline');
    check(
      recIn.drawnTexts.some((t) => t.startsWith('Frontier Tavern')) &&
        recIn.drawnTexts.some((t) => t.startsWith('Hearth Cafe')) &&
        recIn.drawnTexts.some((t) => t.startsWith('Cold Cellar ')),
      `Zoomed-in canvas render draws diegetic room labels including live Cold Cellar temp (drawn: ${recIn.drawnTexts.filter((t) => t.length > 3).slice(0, 12).join(', ')})`
    );

    // Zoomed-out render must NOT draw room labels and remain 0-NaN
    const camOut = { x: 20 * TILE_SIZE, y: 14 * TILE_SIZE, zoom: 0.65 };
    const recOut = createStrictCanvasRecorder();
    renderGame(
      recOut.ctx,
      960,
      640,
      s,
      camOut,
      [],
      { category: 'select' },
      null,
      false,
      true,
      false
    );
    check(recOut.nonFiniteCalls.length === 0, `Zoomed-out render had non-finite calls: ${recOut.nonFiniteCalls.join(', ')}`);
    check(
      !recOut.drawnTexts.some((t) => t.startsWith('Frontier Tavern') || t.startsWith('Cold Cellar')),
      'Zoomed-out (< 0.85) render draws zero diegetic room labels'
    );

    // LowPerf + ReducedMotion mobile render also 0-NaN
    s.hudPrefs = { ...(s.hudPrefs ?? {}), lowPerf: true, reducedMotion: true };
    const recLow = createStrictCanvasRecorder();
    renderGame(
      recLow.ctx,
      360,
      640,
      s,
      { x: 18 * TILE_SIZE, y: 12 * TILE_SIZE, zoom: 0.95 },
      [],
      { category: 'select' },
      null,
      false,
      false,
      true
    );
    check(recLow.nonFiniteCalls.length === 0, `Mobile lowPerf/reducedMotion render had non-finite calls: ${recLow.nonFiniteCalls.join(', ')}`);
  }

  // =========================================================================
  // 4. Living Two-Way Colonist Chatter & Gossip Bubbles (stepAmbientColonistChatter)
  // =========================================================================
  {
    const runScenario = (
      setup: (s: GameState, a: Pawn, b: Pawn) => void,
      expectedContext: string,
      label: string
    ) => {
      const s = makeLivingTestCamp(2, 10200);
      const [a, b] = s.pawns;
      a.name = 'Mira';
      b.name = 'Bram';
      a.x = 18.2;
      a.y = 18.2;
      b.x = 19.6;
      b.y = 18.4;
      s.gameTime = 90;
      setup(s, a, b);
      markGridDirty(s);

      const moodBefore = [a.mood, b.mood];
      const stressBefore = [a.psych?.stress ?? 0, b.psych?.stress ?? 0];
      const woodBefore = s.resources.wood;

      const origRandom = Math.random;
      let rngCalls = 0;
      Math.random = () => {
        rngCalls++;
        return 0.5;
      };
      let res;
      try {
        res = stepAmbientColonistChatter(s, 0.2);
      } finally {
        Math.random = origRandom;
      }

      check(rngCalls === 0, `${label}: chatter must make 0 Math.random calls`);
      check(res.triggered && res.context === expectedContext, `${label}: expected context=${expectedContext}, got ${JSON.stringify(res)}`);
      check(
        Boolean(a.speechBubble?.text) && Boolean(b.speechBubble?.text),
        `${label}: both colonists must receive two-way speech bubbles`
      );
      const speaker = s.pawns.find((p) => p.id === res.speakerId)!;
      const listener = s.pawns.find((p) => p.id === res.listenerId)!;
      check(
        (listener.speechBubble?.from ?? 0) > (speaker.speechBubble?.from ?? 0),
        `${label}: listener reply bubble must appear after speaker line`
      );
      // Zero gameplay mutation
      check(
        a.mood === moodBefore[0] &&
          b.mood === moodBefore[1] &&
          (a.psych?.stress ?? 0) === stressBefore[0] &&
          (b.psych?.stress ?? 0) === stressBefore[1] &&
          s.resources.wood === woodBefore,
        `${label}: ambient chatter must not mutate gameplay stats or resources`
      );

      // Rate-limiting: immediate re-call is blocked by global cooldown
      const immediate = stepAmbientColonistChatter(s, 0.2);
      check(!immediate.triggered && immediate.reason === 'global_cooldown', `${label}: global cooldown prevents spam`);

      return { s, res, speaker, listener };
    };

    // Bond affection
    const bondRun = runScenario((s, a, b) => {
      setMutualRelation(s, a.id, b.id, 65, 'lover');
    }, 'bond', 'Bond affection chatter');
    check(
      bondRun.res.line!.includes('Bram') || bondRun.res.line!.includes('Mira'),
      `Bond line should mention partner name (got "${bondRun.res.line}")`
    );

    // Rivalry banter
    runScenario((s, a, b) => {
      setMutualRelation(s, a.id, b.id, -45, 'rival');
    }, 'rivalry', 'Rivalry banter chatter');

    // Tavern toast
    runScenario((s) => {
      putStruct(s, 19, 18, 'tavern_bar');
    }, 'tavern', 'Tavern toast chatter');

    // Cafe warmth
    runScenario((s) => {
      putStruct(s, 19, 18, 'hearth_cafe');
    }, 'cafe', 'Cafe warmth chatter');

    // Game hall banter
    runScenario((s) => {
      putStruct(s, 19, 18, 'game_hall');
    }, 'game_hall', 'Game hall chatter');

    // Stress venting
    const stressRun = runScenario((s, a) => {
      applyPawnStress(s, a, 160, 'Long frontier shift', { suppressMentalBreak: true });
      a.speechBubble = null;
    }, 'stress_vent', 'Stress venting chatter');
    check(stressRun.speaker.id === 'w10_col_1', 'Stressed colonist must be the speaker venting stress');

    // Shared meal
    runScenario((_s, a) => {
      a.job = { type: 'eat', label: 'Eating meal' };
    }, 'meal', 'Shared meal chatter');

    // Workshop hall coworkers
    runScenario((s, a, b) => {
      buildEnclosedRoom(s, 16, 16, 6, 6, 'stone_wall');
      a.job = { type: 'workshop', label: 'Forging' };
      b.job = { type: 'workshop', label: 'Milling' };
    }, 'workshop', 'Workshop hall chatter');

    // Raid suppression & save stripping check
    {
      const s = makeLivingTestCamp(2, 10299);
      s.gameTime = 95;
      s.pawns[0].x = 18.2;
      s.pawns[0].y = 18.2;
      s.pawns[1].x = 19.2;
      s.pawns[1].y = 18.2;
      // Add active raider -> must suppress chatter
      s.pawns.push({
        ...structuredClone(s.pawns[0]),
        id: 'raider_1',
        name: 'Raider',
        faction: 'raider',
        x: 35,
        y: 35,
      });
      const raidRes = stepAmbientColonistChatter(s, 0.2);
      check(!raidRes.triggered && raidRes.reason === 'raid_active', 'Chatter must be suppressed during active raid');

      // Remove raider, fire chatter, then verify save strips speechBubble & particles (0 save overhead)
      s.pawns.pop();
      s.particles.push({ x: 18, y: 18, vx: 0, vy: -1, life: 0.5, maxLife: 0.5, size: 2, color: '#fbbf24' });
      const calmRes = stepAmbientColonistChatter(s, 0.2);
      check(calmRes.triggered, 'Chatter fires once raid clears');
      check(Boolean(s.pawns[0].speechBubble), 'Speech bubble exists in live state before save');

      const cleanClone = structuredClone(s);
      for (const p of cleanClone.pawns) p.speechBubble = null;
      cleanClone.particles = [];
      const jsonWithTransient = exportCurrentProgress(s);
      const jsonClean = exportCurrentProgress(cleanClone);
      check(
        jsonWithTransient === jsonClean && !jsonWithTransient.includes(calmRes.line!),
        `Transient speechBubble + particles must add 0 bytes to save payload (${jsonWithTransient.length} vs ${jsonClean.length})`
      );

      const savedWithTransient = saveGame(s);
      check(savedWithTransient.ok, 'Save succeeded');
      const reloaded = loadSaveGame();
      check(Boolean(reloaded), 'Load succeeded');
      check(
        reloaded!.pawns.every((p) => p.speechBubble == null) &&
          reloaded!.particles.length === 0,
        'Save payload strictly strips transient speechBubble and particles'
      );
    }
  }

  // =========================================================================
  // 5. Full Deterministic Simulation Parity (updateGame with seeded PRNG)
  // =========================================================================
  {
    const baseCamp = makeLivingTestCamp(4, 10555);
    buildEnclosedRoom(baseCamp, 10, 10, 6, 6, 'wood_wall');
    putStruct(baseCamp, 12, 12, 'tavern_bar');
    putStruct(baseCamp, 14, 12, 'hearth_cafe');
    buildEnclosedRoom(baseCamp, 18, 10, 6, 6, 'stone_wall');
    putStruct(baseCamp, 20, 12, 'forge');
    putStruct(baseCamp, 22, 12, 'mill');
    baseCamp.pawns[0].x = 12.4;
    baseCamp.pawns[0].y = 13.2;
    baseCamp.pawns[1].x = 13.8;
    baseCamp.pawns[1].y = 13.2;
    baseCamp.pawns[2].x = 20.5;
    baseCamp.pawns[2].y = 13.0;
    baseCamp.pawns[3].x = 22.0;
    baseCamp.pawns[3].y = 13.0;
    markGridDirty(baseCamp);

    const runSeeded = () => {
      const s = structuredClone(baseCamp);
      markGridDirty(s);

      const prng = makeSeededPrng(987654321);
      let rngCount = 0;
      const origRandom = Math.random;
      Math.random = () => {
        rngCount++;
        return prng();
      };
      try {
        for (let tick = 0; tick < 60; tick++) {
          stepSimulation(s, 0.25);
        }
      } finally {
        Math.random = origRandom;
      }

      return {
        rngCount,
        gameTime: Number(s.gameTime.toFixed(4)),
        resources: { ...s.resources },
        pawns: s.pawns.map((p) => ({
          id: p.id,
          x: Number(p.x.toFixed(4)),
          y: Number(p.y.toFixed(4)),
          mood: Number(p.mood.toFixed(4)),
          bubble: p.speechBubble?.text ?? null,
        })),
        particles: s.particles.length,
      };
    };

    const runA = runSeeded();
    const runB = runSeeded();
    check(runA.rngCount === runB.rngCount, `Deterministic RNG call count parity (${runA.rngCount} vs ${runB.rngCount})`);
    check(JSON.stringify(runA) === JSON.stringify(runB), 'Seeded multi-tick simulation with ambient life must be 100% deterministic');
  }

  return {
    assertions,
    detail: 'Diegetic room labels (zoom>=0.85, live temp, bounded non-overlapping), 5 venue ambient effects & zero-RNG particles, two-way contextual colonist chatter, 0-NaN headless renders, and deterministic parity verified.',
  };
}
