import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  MAX_ACTIVE_CRAFT_STATIONS,
  MAX_FESTIVAL_SKY_LANTERNS,
  MAX_NIGHTLIFE_VENUES,
  MAX_RAIN_RIPPLES,
  classifySemanticSpeechBubble,
  computeActiveCraftVisuals,
  computeFestivalSkyLanterns,
  computeNightDarkness,
  computeRaindropRipples,
  computeVenueNightlifeSpecs,
  drawActiveCraftVisuals,
  drawFestivalSkyLanterns,
  drawRaindropRipples,
  drawSemanticSpeechGlyph,
  drawVenueNightlife,
  isColonyFestivalVisualActive,
  isRainOrStormWeather,
  isWinterOrColdSnap,
  renderGame,
} from '../src/game/renderer';
import { triggerColonyFestival } from '../src/game/social/civicPolitics16';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeLivingCraftState(seed = 210421): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Amber Hearth Forge',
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
  state.gameTime = 240.25;
  state.day = 15;
  state.hour = 13;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.resources.meal = 48;
  state.resources.silver = 220;
  state.trader = { available: false, leavesAt: 0, name: '' };

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const colonists: Pawn[] = [];
  for (let i = 0; i < 4; i++) {
    const src = baseColonists[i] ?? template;
    colonists.push({
      ...structuredClone(src),
      id: `w21_col_${i + 1}`,
      name: ['Lina', 'Bram', 'Dax', 'Nora'][i] ?? `Settler ${i + 1}`,
      faction: 'colony',
      x: 12.5 + i * 2.0,
      y: 16.5,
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

function buildHall(state: GameState, x0: number, y0: number, w: number, h: number) {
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
  const textsDrawn: Array<{ text: string; x: number; y: number }> = [];
  const roundRectsDrawn: Array<{ x: number; y: number; w: number; h: number }> = [];
  let drawCalls = 0;
  let radialGradients = 0;
  let quadraticCurves = 0;
  let ellipses = 0;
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
    rotate: (...args: unknown[]) => record('rotate', args),
    scale: (...args: unknown[]) => record('scale', args),
    arc: (...args: unknown[]) => record('arc', args),
    ellipse: (...args: unknown[]) => {
      ellipses++;
      record('ellipse', args);
    },
    moveTo: (...args: unknown[]) => record('moveTo', args),
    lineTo: (...args: unknown[]) => record('lineTo', args),
    quadraticCurveTo: (...args: unknown[]) => {
      quadraticCurves++;
      record('quadraticCurveTo', args);
    },
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    roundRect: (...args: unknown[]) => {
      if (args.length >= 4 && typeof args[0] === 'number' && typeof args[1] === 'number' && typeof args[2] === 'number' && typeof args[3] === 'number') {
        roundRectsDrawn.push({ x: args[0], y: args[1], w: args[2], h: args[3] });
      }
      record('roundRect', args);
    },
    fillText: (...args: unknown[]) => {
      if (typeof args[0] === 'string' && typeof args[1] === 'number' && typeof args[2] === 'number') {
        textsDrawn.push({ text: args[0], x: args[1], y: args[2] });
      }
      record('fillText', args);
    },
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
      } else if (key === 'globalAlpha' && typeof value === 'number' && !Number.isFinite(value)) {
        nonFiniteCalls.push(`globalAlpha=${String(value)}`);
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
    textsDrawn,
    roundRectsDrawn,
    getDrawCalls: () => drawCalls,
    getRadialGradients: () => radialGradients,
    getQuadraticCurves: () => quadraticCurves,
    getEllipses: () => ellipses,
  };
}

export function runWave21LivingVisualsTests(): {
  assertions: number;
  detail: string;
} {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`wave21LivingVisuals failed: ${label}`);
    assertions++;
  };

  // =========================================================================
  // 0. Source Invariant: ZERO Math.random() anywhere in src/game/renderer.ts
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const rendererSrc = readFileSync(rendererPath, 'utf8');
    check(
      !/Math\.random\s*\(/.test(rendererSrc),
      'src/game/renderer.ts contains ZERO Math.random() calls anywhere in file'
    );
  }

  // =========================================================================
  // 1. Active Production & Craft Visuals (Forge Sparks, Cooking Steam, Research Halo)
  // =========================================================================
  {
    const s = makeLivingCraftState(21101);
    putStruct(s, 13, 12, 'forge');
    putStruct(s, 16, 12, 'stove');
    putStruct(s, 19, 12, 'research_bench');
    putStruct(s, 22, 12, 'sewing_table');
    putStruct(s, 25, 12, 'mill');
    markGridDirty(s);

    // All colonists idle -> 0 active craft visuals
    check(
      computeActiveCraftVisuals(s).length === 0,
      'Idle colonists produce 0 active craft visual specs'
    );
    const idleRec = createRecordingCanvasContext();
    drawActiveCraftVisuals(idleRec.ctx, s, 0, s.width, 0, s.height, 45.2, 0.1, false, false);
    check(idleRec.getDrawCalls() === 0, 'drawActiveCraftVisuals emits 0 draw calls when stations are unstaffed');

    // Assign active workers to forge, stove, research_bench, and sewing_table
    s.pawns[0].x = 13.4;
    s.pawns[0].y = 12.9;
    s.pawns[0].job = { type: 'craft_weapon', label: 'Forging Blade', targetX: 13, targetY: 12 };

    s.pawns[1].x = 16.5;
    s.pawns[1].y = 12.9;
    s.pawns[1].job = { type: 'cook', label: 'Simmering Stew', targetX: 16, targetY: 12 };

    s.pawns[2].x = 19.5;
    s.pawns[2].y = 12.9;
    s.pawns[2].job = { type: 'research', label: 'Studying Blueprints', targetX: 19, targetY: 12 };

    s.pawns[3].x = 22.5;
    s.pawns[3].y = 12.9;
    s.pawns[3].job = { type: 'tailor', label: 'Stitching Parka', targetX: 22, targetY: 12 };

    const specs = computeActiveCraftVisuals(s);
    const kinds = new Set(specs.map((sp) => sp.effectKind));
    check(
      specs.length === 4 &&
        kinds.has('forge_sparks') &&
        kinds.has('cooking_steam') &&
        kinds.has('research_lamp_halo'),
      `Active workers trigger all 3 craft feedback kinds (count=${specs.length})`
    );
    check(
      specs.length <= MAX_ACTIVE_CRAFT_STATIONS,
      `Active craft visuals respect station cap (${specs.length} <= ${MAX_ACTIVE_CRAFT_STATIONS})`
    );

    // Draw all 3 craft visuals and verify crisp palettes + radial desk lamp halo + curling steam
    const fullRec = createRecordingCanvasContext();
    drawActiveCraftVisuals(fullRec.ctx, s, 0, s.width, 0, s.height, 45.2, 0.35, false, false);
    check(fullRec.nonFiniteCalls.length === 0, 'drawActiveCraftVisuals emits 0 NaN/Infinity calls');
    check(
      (fullRec.fillStylesUsed.has('#fde047') || fullRec.fillStylesUsed.has('#f59e0b')) &&
        fullRec.fillStylesUsed.has('#fef9c3'),
      'Active forge/tailor renders tiny golden forge sparks and bright anvil glint'
    );
    check(
      fullRec.fillStylesUsed.has('#f8fafc') && fullRec.getQuadraticCurves() >= 2,
      'Active stove renders soft white curling cooking steam wisps'
    );
    check(
      fullRec.getRadialGradients() >= 1 && fullRec.fillStylesUsed.has('#fde68a'),
      'Active research bench renders warm amber desk lamp radial halo & blueprint gleam'
    );

    // lowPerf culling
    check(
      computeActiveCraftVisuals(s, { lowPerf: true }).length === 0,
      'computeActiveCraftVisuals returns [] in lowPerf'
    );
    const lowRec = createRecordingCanvasContext();
    drawActiveCraftVisuals(lowRec.ctx, s, 0, s.width, 0, s.height, 45.2, 0.35, true, false);
    check(lowRec.getDrawCalls() === 0, 'drawActiveCraftVisuals gracefully culls all sparks/halos in lowPerf');

    // NaN animTime + reducedMotion safety
    const nanRec = createRecordingCanvasContext();
    drawActiveCraftVisuals(nanRec.ctx, s, 0, s.width, 0, s.height, Number.NaN, Number.NaN, false, true);
    check(
      nanRec.nonFiniteCalls.length === 0 && nanRec.getDrawCalls() > 0,
      'drawActiveCraftVisuals safely handles NaN animTime/darkness under reducedMotion'
    );
  }

  // =========================================================================
  // 2. Tavern / Cafe / Entertainment Nightlife (Colonists + Inn Guests + Dusk)
  // =========================================================================
  {
    const s = makeLivingCraftState(21202);
    buildHall(s, 10, 10, 5, 5); // Enclosed Tavern hall with door at (12, 14)
    putStruct(s, 12, 12, 'tavern_bar');
    putStruct(s, 18, 12, 'hearth_cafe');
    putStruct(s, 22, 12, 'game_hall');
    markGridDirty(s);

    // Daytime + 0 patrons near venues -> 0 nightlife specs
    s.hour = 13;
    s.pawns.forEach((p, idx) => {
      p.x = 5.5 + idx;
      p.y = 5.5;
      p.job = { type: 'idle', label: 'Idle' };
    });
    check(
      computeVenueNightlifeSpecs(s, { darkness: 0 }).length === 0,
      'Daytime empty venues emit 0 nightlife specs'
    );

    // Add a physical Inn guest resting/socializing at the enclosed Tavern + colonist socializing at Entertainment Hall
    const innGuest: Pawn = {
      ...structuredClone(s.pawns[0]),
      id: 'inn_guest_elara',
      name: 'Traveler Elara',
      faction: 'visitor',
      x: 11.8,
      y: 12.6,
      job: { type: 'idle', label: 'Relaxing at Tavern' },
    };
    s.pawns.push(innGuest);
    s.pawns[0].x = 22.4;
    s.pawns[0].y = 12.6;
    s.pawns[0].job = { type: 'recreation', label: 'Playing Dice', targetX: 22, targetY: 12 };

    const patronSpecs = computeVenueNightlifeSpecs(s, { darkness: 0 });
    check(
      patronSpecs.length === 2 &&
        patronSpecs.some((sp) => sp.venueKind === 'tavern' && sp.hasDoor && sp.patronCount === 1) &&
        patronSpecs.some((sp) => sp.venueKind === 'entertainment' && sp.patronCount === 1),
      'Physical Inn guest at enclosed Tavern (door-anchored) + socializing colonist at Entertainment Hall activate nightlife'
    );

    // Dusk/Night (hour = 21) activates all 3 built venues including Cafe
    s.hour = 21;
    const duskDark = computeNightDarkness(s);
    const duskSpecs = computeVenueNightlifeSpecs(s, { darkness: duskDark });
    check(
      duskSpecs.length === 3 && duskSpecs.length <= MAX_NIGHTLIFE_VENUES,
      `Dusk/night activates all 3 built nightlife venues (count=${duskSpecs.length} <= ${MAX_NIGHTLIFE_VENUES})`
    );

    const nightFull = createRecordingCanvasContext();
    drawVenueNightlife(nightFull.ctx, s, 0, s.width, 0, s.height, 88.4, duskDark, false, false);
    const nightLow = createRecordingCanvasContext();
    drawVenueNightlife(nightLow.ctx, s, 0, s.width, 0, s.height, 88.4, duskDark, true, false);

    check(
      nightFull.nonFiniteCalls.length === 0 && nightLow.nonFiniteCalls.length === 0,
      'drawVenueNightlife emits 0 NaN in normal and lowPerf modes'
    );
    check(
      nightFull.getRadialGradients() === 3 &&
        nightFull.fillStylesUsed.has('#fde047') &&
        nightFull.fillStylesUsed.has('#fbbf24') &&
        nightFull.strokeStylesUsed.has('#fef08a'),
      'Nightlife renders warm doorway lantern radial glow + rising musical notes & amber toast sparkles'
    );
    check(
      nightLow.getRadialGradients() === 0 && nightLow.getDrawCalls() < nightFull.getDrawCalls(),
      `Nightlife lowPerf culls gradients & motes cleanly (${nightLow.getDrawCalls()} < ${nightFull.getDrawCalls()})`
    );
  }

  // =========================================================================
  // 3. Weather Atmosphere (Rain/Storm Ripples, Winter/Cold-Snap Frost Eaves,
  //    Festival Sky Lanterns)
  // =========================================================================
  {
    const s = makeLivingCraftState(21303);
    buildHall(s, 11, 10, 5, 5); // Enclosed roofed hall for frost eaves + indoor exclusion
    for (let x = 18; x <= 21; x++) {
      s.tiles[13][x].terrain = 'water';
    }
    markGridDirty(s);

    // 3a. Rain / Storm concentric raindrop ripples (capped <= 12)
    s.weather = { type: 'clear', endsAt: 1e6 };
    check(!isRainOrStormWeather(s), 'Clear weather is not rain/storm');
    check(
      computeRaindropRipples(s, 0, s.width - 1, 0, s.height - 1, 24.0).length === 0,
      'Clear weather emits 0 raindrop ripples'
    );

    s.weather = { type: 'rain', endsAt: 1e6 };
    const rainRipplesT1 = computeRaindropRipples(s, 8, 24, 8, 20, 24.0);
    const rainRipplesT2 = computeRaindropRipples(s, 8, 24, 8, 20, 24.4);
    check(
      rainRipplesT1.length > 0 && rainRipplesT1.length <= MAX_RAIN_RIPPLES,
      `Active rain emits bounded concentric ripples (${rainRipplesT1.length} <= ${MAX_RAIN_RIPPLES})`
    );
    check(
      rainRipplesT1.some((r) => r.isWater) &&
        rainRipplesT1.every((r) => !(r.tileX >= 12 && r.tileX <= 14 && r.tileY >= 11 && r.tileY <= 13)),
      'Rain ripples cover open water/ground and exclude enclosed indoor room tiles'
    );
    check(
      rainRipplesT1[0].radius !== rainRipplesT2[0].radius,
      'Rain ripples expand deterministically as animTime advances'
    );

    // Storm weather alias also triggers rain ripples
    (s.weather as { type: string; endsAt: number }).type = 'storm';
    check(isRainOrStormWeather(s), 'Storm weather activates rain/storm atmosphere');
    const stormRipples = computeRaindropRipples(s, 8, 24, 8, 20, 24.0);
    check(
      stormRipples.length > 0 && stormRipples.length <= MAX_RAIN_RIPPLES,
      `Active storm emits bounded ripples (${stormRipples.length} <= ${MAX_RAIN_RIPPLES})`
    );
    check(
      computeRaindropRipples(s, 8, 24, 8, 20, 24.0, { lowPerf: true }).length === 0,
      'lowPerf culls raindrop ripples completely'
    );

    const ripRec = createRecordingCanvasContext();
    drawRaindropRipples(ripRec.ctx, s, 8, 24, 8, 20, 24.0, false, false);
    check(
      ripRec.nonFiniteCalls.length === 0 && ripRec.getEllipses() >= stormRipples.length,
      `drawRaindropRipples draws concentric elliptical rings with 0 NaN (ellipses=${ripRec.getEllipses()})`
    );

    // 3b. Winter / Cold-Snap pale frost highlights along roof eaves
    s.weather = { type: 'clear', endsAt: 1e6 };
    s.season = 'spring';
    check(!isWinterOrColdSnap(s), 'Spring clear weather has no winter/cold_snap roof frost');
    const cam = { x: 14 * TILE_SIZE, y: 13 * TILE_SIZE, zoom: 1.2 };
    const springRec = createRecordingCanvasContext();
    renderGame(springRec.ctx, 840, 560, s, cam, [], { category: 'select' }, null);

    s.season = 'winter';
    check(isWinterOrColdSnap(s), 'Winter activates roof eave frost highlights');
    const winterRec = createRecordingCanvasContext();
    renderGame(winterRec.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
    check(
      winterRec.nonFiniteCalls.length === 0 &&
        winterRec.fillStylesUsed.has('#e0f2fe') &&
        winterRec.fillStylesUsed.has('#f8fafc') &&
        winterRec.fillStylesUsed.has('#bae6fd') &&
        !springRec.fillStylesUsed.has('#e0f2fe'),
      'Winter renders crisp pale frost highlights & crystalline icicle eaves absent in spring'
    );

    s.season = 'autumn';
    s.weather = { type: 'cold_snap', endsAt: 1e6 };
    check(isWinterOrColdSnap(s), 'cold_snap activates roof eave frost highlights outside winter');
    const coldRec = createRecordingCanvasContext();
    renderGame(coldRec.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
    check(
      coldRec.nonFiniteCalls.length === 0 && coldRec.fillStylesUsed.has('#e0f2fe'),
      'cold_snap renders crisp pale frost roof eaves cleanly'
    );

    // 3c. Festival Sky Lanterns (up to 8 warm glowing amber lanterns drifting upward)
    s.weather = { type: 'clear', endsAt: 1e6 };
    s.season = 'autumn';
    check(!isColonyFestivalVisualActive(s), 'No sky lanterns when no festival is active');
    check(
      computeFestivalSkyLanterns(s, 840, 560, 50.0).length === 0,
      'computeFestivalSkyLanterns returns [] without active festival'
    );

    putStruct(s, 13, 12, 'campfire');
    putStruct(s, 17, 12, 'tavern_bar');
    markGridDirty(s);
    const fest = triggerColonyFestival(s, 'harvest_feast');
    check(fest.ok && isColonyFestivalVisualActive(s), 'Active colony festival enables sky lanterns');

    const lanternsT1 = computeFestivalSkyLanterns(s, 840, 560, 50.0, { darkness: 0.45 });
    const lanternsT2 = computeFestivalSkyLanterns(s, 840, 560, 52.0, { darkness: 0.45 });
    check(
      lanternsT1.length > 0 && lanternsT1.length <= MAX_FESTIVAL_SKY_LANTERNS,
      `Active festival floats up to 8 sky lanterns (count=${lanternsT1.length} <= ${MAX_FESTIVAL_SKY_LANTERNS})`
    );
    check(
      lanternsT1.every((l) => Number.isFinite(l.x) && Number.isFinite(l.y) && Number.isFinite(l.glowAlpha)),
      'All festival sky lanterns have strictly finite coordinates and glow alpha'
    );
    check(
      lanternsT1.some((l, idx) => l.y !== lanternsT2[idx].y),
      'Festival sky lanterns gently drift upward as animTime advances'
    );
    check(
      computeFestivalSkyLanterns(s, 840, 560, 50.0, { lowPerf: true }).length === 0,
      'lowPerf gracefully culls festival sky lanterns'
    );

    const lanternRec = createRecordingCanvasContext();
    drawFestivalSkyLanterns(lanternRec.ctx, s, 840, 560, 50.0, 0.45, false, false);
    check(
      lanternRec.nonFiniteCalls.length === 0 &&
        lanternRec.getRadialGradients() === lanternsT1.length &&
        lanternRec.fillStylesUsed.has('#fef08a') &&
        lanternRec.fillStylesUsed.has('#f59e0b'),
      'drawFestivalSkyLanterns draws warm amber radial glow halos & luminous lantern cores'
    );
  }

  // =========================================================================
  // 4. Crisp Semantic Speech Icons & Non-Overlapping Compact Bubbles
  // =========================================================================
  {
    const s = makeLivingCraftState(21404);
    s.pawns[0].isMayor = true;

    const leaderStyle = classifySemanticSpeechBubble(
      { icon: '👑', text: 'Proclaim Harvest Charter!' },
      s.pawns[0],
      s.pawns[0].id
    );
    const combatStyle = classifySemanticSpeechBubble(
      { icon: '⚔️', text: 'Raiders at north gate!' },
      { ...s.pawns[1], drafted: true },
      s.pawns[0].id
    );
    const tradeStyle = classifySemanticSpeechBubble(
      { icon: '💰', text: 'Fair silver trade today!' },
      { ...s.pawns[2], faction: 'trader' },
      s.pawns[0].id
    );
    const roseBondStyle = classifySemanticSpeechBubble(
      { icon: '🥂', text: 'To the frontier!' },
      s.pawns[3],
      s.pawns[0].id
    );
    const emeraldHearthStyle = classifySemanticSpeechBubble(
      { icon: '🏠', text: 'Warm welcome at the Inn.' },
      { ...s.pawns[3], faction: 'visitor' },
      s.pawns[0].id
    );
    const neutralStyle = classifySemanticSpeechBubble(
      { icon: '💬', text: 'Hauling timber south.' },
      s.pawns[1],
      s.pawns[0].id
    );

    check(
      leaderStyle.category === 'leader_decree' &&
        leaderStyle.glyphKind === 'crown' &&
        leaderStyle.borderColor === '#d97706' &&
        leaderStyle.cleanText === 'Proclaim Harvest Charter!',
      'Leader decree classified with gold crown accent and clean stripped text'
    );
    check(
      combatStyle.category === 'combat_alert' &&
        combatStyle.glyphKind === 'alert' &&
        combatStyle.borderColor === '#dc2626',
      'Combat alert classified with crimson warning glyph & border'
    );
    check(
      tradeStyle.category === 'trade_market' &&
        tradeStyle.glyphKind === 'coin' &&
        tradeStyle.borderColor === '#b45309',
      'Trade/market bubble classified with amber coin glyph & border'
    );
    check(
      roseBondStyle.category === 'hearth_bond' &&
        roseBondStyle.glyphKind === 'heart' &&
        roseBondStyle.borderColor === '#e11d48' &&
        emeraldHearthStyle.category === 'hearth_bond' &&
        emeraldHearthStyle.borderColor === '#059669',
      'Hearth & bond bubbles classified with rose/emerald heart accent borders'
    );
    check(
      neutralStyle.category === 'neutral' && neutralStyle.cleanText === 'Hauling timber south.',
      'Neutral chatter strips raw 💬 prefix cleanly'
    );

    // Direct drawSemanticSpeechGlyph sanity across all 5 glyph kinds
    const glyphRec = createRecordingCanvasContext();
    for (const style of [leaderStyle, combatStyle, tradeStyle, roseBondStyle, emeraldHearthStyle, neutralStyle]) {
      drawSemanticSpeechGlyph(glyphRec.ctx, style.glyphKind, 100, 100, style.accentFill, style.borderColor);
    }
    check(
      glyphRec.nonFiniteCalls.length === 0 && glyphRec.getDrawCalls() > 20,
      'drawSemanticSpeechGlyph draws all 5 crisp geometric glyphs with 0 NaN'
    );

    // Render all 4 semantic bubbles simultaneously in renderGame and verify distinct borders + zero raw emoji text + no bubble overlap
    s.pawns[0].x = 12.0;
    s.pawns[0].y = 14.0;
    s.pawns[0].speechBubble = { from: s.gameTime - 1, icon: '👑', text: 'Proclaim Harvest Charter!', until: s.gameTime + 10 };

    s.pawns[1].x = 14.5;
    s.pawns[1].y = 14.0;
    s.pawns[1].drafted = true;
    s.pawns[1].speechBubble = { from: s.gameTime - 1, icon: '⚔️', text: 'Raiders at north gate!', until: s.gameTime + 10 };

    s.pawns[2].x = 17.0;
    s.pawns[2].y = 14.0;
    s.pawns[2].speechBubble = { from: s.gameTime - 1, icon: '💰', text: 'Fair silver trade!', until: s.gameTime + 10 };

    s.pawns[3].x = 19.5;
    s.pawns[3].y = 14.0;
    s.pawns[3].speechBubble = { from: s.gameTime - 1, icon: '🥂', text: 'To the frontier!', until: s.gameTime + 10 };

    const cam = { x: 15.8 * TILE_SIZE, y: 14 * TILE_SIZE, zoom: 1.15 };
    const speechRec = createRecordingCanvasContext();
    renderGame(speechRec.ctx, 840, 560, s, cam, [], { category: 'select' }, null);

    check(speechRec.nonFiniteCalls.length === 0, 'Semantic speech bubbles render with 0 NaN');
    check(
      speechRec.strokeStylesUsed.has('#d97706') &&
        speechRec.strokeStylesUsed.has('#dc2626') &&
        speechRec.strokeStylesUsed.has('#b45309') &&
        speechRec.strokeStylesUsed.has('#e11d48'),
      'Rendered speech bubbles apply all 4 distinct semantic accent border colors'
    );
    const speechTexts = speechRec.textsDrawn.filter(
      (t) =>
        t.text.includes('Proclaim') ||
        t.text.includes('Raiders') ||
        t.text.includes('Fair silver') ||
        t.text.includes('frontier')
    );
    check(
      speechTexts.length === 4 &&
        speechTexts.every((t) => !/[👑⚔💰🥂]/.test(t.text)),
      `All 4 semantic speech texts render crisply without raw unicode emoji fallback (drawn=${speechTexts.length})`
    );

    // Verify rendered speech pill rectangles (height === 18) do not overlap each other
    const speechPills = speechRec.roundRectsDrawn.filter((r) => Math.abs(r.h - 18) < 0.1);
    let anyOverlap = false;
    for (let i = 0; i < speechPills.length; i++) {
      for (let j = i + 1; j < speechPills.length; j++) {
        const a = speechPills[i];
        const b = speechPills[j];
        if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) {
          anyOverlap = true;
        }
      }
    }
    check(
      speechPills.length === 4 && !anyOverlap,
      `All 4 compact semantic speech pills render with ZERO overlap (pills=${speechPills.length})`
    );
  }

  // =========================================================================
  // 5. Full renderGame Integration: 0 Math.random(), 0 NaN, lowPerf Culling &
  //    Byte-for-Byte Deterministic Parity Across Combined Wave 21 Scenarios
  // =========================================================================
  {
    const s = makeLivingCraftState(21505);
    buildHall(s, 10, 10, 5, 5);
    putStruct(s, 12, 12, 'tavern_bar');
    putStruct(s, 16, 12, 'forge');
    putStruct(s, 18, 12, 'stove');
    putStruct(s, 20, 12, 'research_bench');
    putStruct(s, 14, 16, 'campfire');
    for (let x = 16; x <= 19; x++) {
      s.tiles[15][x].terrain = 'water';
    }
    markGridDirty(s);
    triggerColonyFestival(s, 'harvest_feast');

    s.pawns[0].isMayor = true;
    s.pawns[0].x = 16.4;
    s.pawns[0].y = 12.8;
    s.pawns[0].job = { type: 'craft_weapon', label: 'Forging', targetX: 16, targetY: 12 };
    s.pawns[0].speechBubble = { from: s.gameTime - 1, icon: '👑', text: 'Festival night begins!', until: s.gameTime + 10 };

    s.pawns[1].x = 18.4;
    s.pawns[1].y = 12.8;
    s.pawns[1].job = { type: 'cook', label: 'Cooking', targetX: 18, targetY: 12 };

    s.pawns[2].x = 20.4;
    s.pawns[2].y = 12.8;
    s.pawns[2].job = { type: 'research', label: 'Researching', targetX: 20, targetY: 12 };

    s.pawns[3].x = 12.4;
    s.pawns[3].y = 12.6;
    s.pawns[3].job = { type: 'recreation', label: 'Toasting', targetX: 12, targetY: 12 };
    s.pawns[3].speechBubble = { from: s.gameTime - 1, icon: '🥂', text: 'Cheers to the colony!', until: s.gameTime + 10 };

    // Add a physical Inn guest inside the Tavern
    s.pawns.push({
      ...structuredClone(s.pawns[3]),
      id: 'inn_guest_parity',
      name: 'Guest Ronan',
      faction: 'visitor',
      x: 11.6,
      y: 12.6,
      job: { type: 'idle', label: 'Warming by Hearth' },
      speechBubble: { from: s.gameTime - 1, icon: '💰', text: 'Fine hearth and trade!', until: s.gameTime + 10 },
    });

    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in Wave 21 renderGame');
    };

    try {
      const cam = { x: 16 * TILE_SIZE, y: 13 * TILE_SIZE, zoom: 1.2 };
      const scenarios: Array<{
        label: string;
        season: GameState['season'];
        weather: string;
        hour: number;
        shake: number;
        lowPerf: boolean;
        reducedMotion: boolean;
      }> = [
        { label: 'rain dusk full', season: 'autumn', weather: 'rain', hour: 20, shake: 3.5, lowPerf: false, reducedMotion: false },
        { label: 'rain dusk lowPerf', season: 'autumn', weather: 'rain', hour: 20, shake: 3.5, lowPerf: true, reducedMotion: false },
        { label: 'storm night full', season: 'spring', weather: 'storm', hour: 22, shake: 2.0, lowPerf: false, reducedMotion: false },
        { label: 'winter festival full', season: 'winter', weather: 'clear', hour: 21, shake: 0, lowPerf: false, reducedMotion: false },
        { label: 'cold_snap reducedMotion', season: 'winter', weather: 'cold_snap', hour: 10, shake: 0, lowPerf: false, reducedMotion: true },
      ];

      let rainFullDraws = 0;
      let rainFullGradients = 0;
      let rainLowDraws = 0;
      let rainLowGradients = 0;

      for (const sc of scenarios) {
        s.season = sc.season;
        (s.weather as { type: string; endsAt: number }).type = sc.weather;
        s.hour = sc.hour;
        s.screenShake = sc.shake;
        s.hudPrefs = { reducedMotion: sc.reducedMotion, lowPerf: sc.lowPerf, noShake: false };

        // Byte-for-byte deterministic parity WITHOUT mocking performance.now()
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

        if (sc.label === 'rain dusk full') {
          rainFullDraws = r1.getDrawCalls();
          rainFullGradients = r1.getRadialGradients();
        } else if (sc.label === 'rain dusk lowPerf') {
          rainLowDraws = r1.getDrawCalls();
          rainLowGradients = r1.getRadialGradients();
        }
      }

      check(
        rainLowDraws < rainFullDraws && rainLowGradients < rainFullGradients,
        `lowPerf gracefully culls ripples/sky-lanterns/sparks/halos (draws: ${rainLowDraws} < ${rainFullDraws}, gradients: ${rainLowGradients} < ${rainFullGradients})`
      );
    } finally {
      Math.random = origRandom;
    }

    check(randomCalls === 0, `0 Math.random() calls across all Wave 21 renderGame runs (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 21 Track 4 2.5D Living Craft, Tavern Nightlife, Weather Atmosphere & Semantic Speech Badges: active craft sparks/steam/desk-lamp halos, Tavern/Cafe/Entertainment doorway lantern spill & rising music/toast motes (incl. physical Inn guests), rain/storm concentric ripples (<=12), winter/cold_snap roof frost eaves, festival sky lanterns (<=8), compact non-overlapping semantic speech badges, 0 Math.random() in renderer.ts, 0 NaN, lowPerf culling, and byte-for-byte deterministic parity',
  };
}
