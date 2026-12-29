import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  MAX_SHELF_ITEMS_PER_TILE,
  MAX_STOCKPILE_ITEMS_LOW_PERF_PER_TILE,
  MAX_VISIBLE_STOCKPILE_ITEMS_LOW_PERF,
  computeStockpileVisualSlots,
  drawHaulerCarryItem,
  drawStockpileItemSprite,
  renderGame,
  resolveHaulerCarryVisual,
  type StockpileItemKind,
} from '../src/game/renderer';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeStockpileVisualState(seed = 220322): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Amber Depot Keep',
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
  state.gameTime = 312.5;
  state.day = 8;
  state.hour = 12;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.trader = { available: false, leavesAt: 0, name: '' };

  // Start completely empty of crafted/depot goods for clean baseline verification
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
  const colonists: Pawn[] = [];
  for (let i = 0; i < 4; i++) {
    const src = baseColonists[i] ?? template;
    const cloned = structuredClone(src);
    if (cloned.appearance) {
      cloned.appearance = {
        ...cloned.appearance,
        outfitStyle: 'tunic',
        shirtColor: '#334155',
        outfitColor: '#334155',
        accentColor: '#64748b',
        hairColor: '#4b3621',
        accessory: 'none',
      };
    }
    colonists.push({
      ...cloned,
      id: `w22_col_${i + 1}`,
      name: ['Sera', 'Bram', 'Kael', 'Tessa'][i] ?? `Settler ${i + 1}`,
      faction: 'colony',
      look: { ...(cloned.look ?? {}), top: 'scout_tunic', accessory: 'none' },
      x: 11.5 + i * 2.0,
      y: 19.5,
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
      carrying: null,
      worn: undefined,
      workGear: undefined,
      weapon: 'fists',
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

function buildDepotHall(state: GameState, x0: number, y0: number, w: number, h: number) {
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
  let quadraticCurves = 0;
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
        formatted.push(v.toFixed(2));
      } else if (typeof v === 'string') {
        formatted.push(v);
      } else if (Array.isArray(v)) {
        formatted.push(`[${v.map((n) => (typeof n === 'number' ? n.toFixed(1) : String(n))).join(',')}]`);
      }
    }
    opTrace.push(`${name}(${formatted.join(',')})`);
  };

  const makeGradient = (kind: string, args: unknown[]) => {
    record(kind, args);
    return {
      addColorStop: (offset: number, color: string) => {
        if (!Number.isFinite(offset)) {
          nonFiniteCalls.push(`${kind}.addColorStop(offset=${String(offset)})`);
        }
        opTrace.push(`stop(${offset.toFixed(2)},${color})`);
      },
    };
  };

  const mock = {
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(val: unknown) {
      if (typeof val === 'string') {
        currentFillStyle = val;
        fillStylesUsed.add(val.toLowerCase());
        opTrace.push(`fillStyle=${val}`);
      } else {
        currentFillStyle = '[gradient]';
        opTrace.push('fillStyle=[gradient]');
      }
    },
    get strokeStyle() {
      return currentStrokeStyle;
    },
    set strokeStyle(val: unknown) {
      if (typeof val === 'string') {
        currentStrokeStyle = val;
        strokeStylesUsed.add(val.toLowerCase());
        opTrace.push(`strokeStyle=${val}`);
      } else {
        currentStrokeStyle = '[gradient]';
        opTrace.push('strokeStyle=[gradient]');
      }
    },
    set globalAlpha(val: number) {
      if (!Number.isFinite(val)) nonFiniteCalls.push(`globalAlpha=${String(val)}`);
      opTrace.push(`alpha=${val.toFixed(3)}`);
    },
    set lineWidth(val: number) {
      if (!Number.isFinite(val)) nonFiniteCalls.push(`lineWidth=${String(val)}`);
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    globalCompositeOperation: 'source-over',
    save: () => opTrace.push('save'),
    restore: () => opTrace.push('restore'),
    beginPath: () => opTrace.push('beginPath'),
    closePath: () => opTrace.push('closePath'),
    moveTo: (...args: unknown[]) => record('moveTo', args),
    lineTo: (...args: unknown[]) => record('lineTo', args),
    quadraticCurveTo: (...args: unknown[]) => {
      quadraticCurves++;
      record('quadraticCurveTo', args);
    },
    bezierCurveTo: (...args: unknown[]) => record('bezierCurveTo', args),
    arc: (...args: unknown[]) => record('arc', args),
    ellipse: (...args: unknown[]) => record('ellipse', args),
    rect: (...args: unknown[]) => record('rect', args),
    roundRect: (...args: unknown[]) => record('roundRect', args),
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    clearRect: (...args: unknown[]) => record('clearRect', args),
    fill: () => record('fill', [currentFillStyle]),
    stroke: () => record('stroke', [currentStrokeStyle]),
    clip: () => opTrace.push('clip'),
    translate: (...args: unknown[]) => record('translate', args),
    rotate: (...args: unknown[]) => record('rotate', args),
    scale: (...args: unknown[]) => record('scale', args),
    setLineDash: (segs: number[]) => record('setLineDash', [segs]),
    fillText: (text: string, x: number, y: number) => record('fillText', [text, x, y]),
    strokeText: (text: string, x: number, y: number) => record('strokeText', [text, x, y]),
    measureText: (text: string) => ({ width: String(text).length * 5.6 }),
    createRadialGradient: (...args: unknown[]) => makeGradient('createRadialGradient', args),
    createLinearGradient: (...args: unknown[]) => makeGradient('createLinearGradient', args),
    drawImage: (...args: unknown[]) => record('drawImage', args),
  };

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    nonFiniteCalls,
    opTrace,
    fillStylesUsed,
    strokeStylesUsed,
    getDrawCalls: () => drawCalls,
    getQuadraticCurves: () => quadraticCurves,
  };
}

export function runWave22VisibleStockpileVisualsTests() {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave22VisibleStockpileVisuals FAIL: ${msg}`);
  };

  // =========================================================================
  // 1. Static Renderer Invariant: ZERO Math.random() in src/game/renderer.ts
  // =========================================================================
  {
    const rendererPath = resolve(process.cwd(), 'src/game/renderer.ts');
    const source = readFileSync(rendererPath, 'utf8');
    const matches = source.match(/Math\.random\s*\(/g) ?? [];
    check(
      matches.length === 0,
      `Expected 0 Math.random() occurrences in src/game/renderer.ts, found ${matches.length}`
    );
  }

  // =========================================================================
  // 2. Empty vs Stocked Shelf & Stockpile Rendering + Priority Distribution
  // =========================================================================
  {
    const s = makeStockpileVisualState(2201);
    // Build an enclosed Indoor Depot Hall (x=10..16, y=10..15)
    buildDepotHall(s, 10, 10, 7, 6);
    // 2 Indoor shelves inside the hall
    putStruct(s, 11, 11, 'shelf');
    putStruct(s, 12, 11, 'shelf');
    // 2 Indoor stockpile tiles inside the hall
    s.tiles[12][11].zone = 'stockpile';
    s.tiles[12][12].zone = 'stockpile';
    // 2 Outdoor stockpile tiles outside the hall
    s.tiles[17][11].zone = 'stockpile';
    s.tiles[17][12].zone = 'stockpile';
    markGridDirty(s);

    const cam = { x: 13.5 * TILE_SIZE, y: 14.5 * TILE_SIZE, zoom: 1.35 };

    // (a) Empty state: shelves show empty walnut slats & pallets show empty slats
    const emptySnapshot = JSON.stringify({
      wardrobe: s.wardrobe,
      weaponStash: s.weaponStash,
      resources: s.resources,
      productionQueue: s.productionQueue,
    });
    const emptySlots = computeStockpileVisualSlots(s);
    check(
      emptySlots.length === 6,
      `Expected 6 storage slots (2 indoor shelves + 2 indoor stockpiles + 2 outdoor stockpiles), got ${emptySlots.length}`
    );
    check(
      emptySlots.every((sl) => sl.items.length === 0),
      'Empty colony inventory must produce 0 item sprites across all shelves & stockpiles'
    );
    check(
      emptySlots[0].indoor && emptySlots[0].surface === 'shelf' &&
        emptySlots[1].indoor && emptySlots[1].surface === 'shelf' &&
        emptySlots[2].indoor && emptySlots[2].surface === 'stockpile' &&
        emptySlots[3].indoor && emptySlots[3].surface === 'stockpile' &&
        !emptySlots[4].indoor && emptySlots[4].surface === 'stockpile' &&
        !emptySlots[5].indoor && emptySlots[5].surface === 'stockpile',
      'Storage slot priority order must be indoor shelves -> indoor stockpiles -> outdoor stockpiles'
    );
    check(
      JSON.stringify({
        wardrobe: s.wardrobe,
        weaponStash: s.weaponStash,
        resources: s.resources,
        productionQueue: s.productionQueue,
      }) === emptySnapshot,
      'computeStockpileVisualSlots must be strictly pure with zero state mutation'
    );

    const emptyRec = createRecordingCanvasContext();
    renderGame(emptyRec.ctx, 720, 480, s, cam, [], { category: 'select' }, null);
    check(emptyRec.nonFiniteCalls.length === 0, 'Empty depot renderGame has 0 NaN calls');
    check(
      emptyRec.fillStylesUsed.has('#3d2412') && emptyRec.fillStylesUsed.has('#854d1e'),
      'Empty shelves render recessed walnut cabinet bays & horizontal walnut slats'
    );
    check(
      !emptyRec.fillStylesUsed.has('#e11d48') &&
        !emptyRec.fillStylesUsed.has('#dc2626') &&
        !emptyRec.fillStylesUsed.has('#4338ca'),
      'Empty depot must NOT paint fake coats, fake red-cross medkits, or fake books'
    );

    // (b) Stocked state: coats (real tints), work gear, weapons, medicine, meals, flour, cloth, tools, picks, manuals, sculptures
    s.wardrobe = {
      version: 1,
      fiber: 6,
      cloth: 8,
      serial: 5,
      shelf: [
        { id: 'c1', maker: 'Sera', madeFor: 'w22_col_1', tint: '#e11d48', condition: 100, pattern: 'coat' },
        { id: 'c2', maker: 'Sera', madeFor: 'w22_col_2', tint: '#0284c7', condition: 94, pattern: 'parka' },
        { id: 'c3', maker: 'Sera', madeFor: 'w22_col_3', tint: '#d97706', condition: 88, pattern: 'wrap' },
      ],
      tools: [
        { id: 'g1', kind: 'vest', maker: 'Sera', madeFor: 'w22_col_1' },
        { id: 'g2', kind: 'mining', maker: 'Sera', madeFor: 'w22_col_2' },
      ],
    };
    (s.wardrobe as unknown as Record<string, unknown>).manuals = [
      { id: 'm1', title: 'Loomcraft Primer', tint: '#4338ca' },
      { id: 'm2', title: 'Field Surgery', tint: '#b45309' },
    ];
    s.weaponStash = {
      bow: 2,
      rifle: 1,
      smg: 1,
      charge_rifle: 1,
      knife: 1,
    };
    (s.weaponStash as Record<string, number>).spear = 1;
    s.resources.medicine = 6;
    s.resources.meal = 14;
    s.productionQueue = { serial: 3, flour: 5, picks: 16, tools: 12, orders: [] };
    (s.workshop as unknown as Record<string, unknown>) = {
      next: 0,
      last: {},
      favors: {},
      results: {},
      sculptures: [
        { id: 'sc1', material: 'stone', tint: '#cbd5e1' },
        { id: 'sc2', material: 'wood', tint: '#9a3412' },
      ],
    };

    const stockedSlots = computeStockpileVisualSlots(s);
    const allItems = stockedSlots.flatMap((sl) => sl.items);
    const kindsPresent = new Set(allItems.map((it) => it.kind));

    // Indoor shelves are filled first up to 4 items each
    check(
      stockedSlots[0].items.length === MAX_SHELF_ITEMS_PER_TILE &&
        stockedSlots[1].items.length === MAX_SHELF_ITEMS_PER_TILE,
      `Both indoor shelves should be packed with ${MAX_SHELF_ITEMS_PER_TILE} visible items each (got ${stockedSlots[0].items.length}, ${stockedSlots[1].items.length})`
    );
    check(
      stockedSlots[2].items.length > 0 && stockedSlots[3].items.length > 0,
      'Overflow items fill indoor stockpile pallets after indoor shelves'
    );
    check(
      kindsPresent.has('coat') && kindsPresent.has('parka') && kindsPresent.has('wrap'),
      'Folded coat, parka, and sun wrap sprites allocated from wardrobe.shelf'
    );
    check(
      allItems.some((it) => it.kind === 'coat' && it.tint === '#e11d48') &&
        allItems.some((it) => it.kind === 'parka' && it.tint === '#0284c7') &&
        allItems.some((it) => it.kind === 'wrap' && it.tint === '#d97706'),
      'Folded garments preserve their real .tint colors (#e11d48, #0284c7, #d97706)'
    );
    check(kindsPresent.has('work_gear'), 'Work gear / padded vest sprites allocated from wardrobe.tools');
    check(
      kindsPresent.has('weapon_bow') &&
        kindsPresent.has('weapon_rifle') &&
        kindsPresent.has('charge_rifle') &&
        kindsPresent.has('smg') &&
        kindsPresent.has('spear'),
      'Distinct weapon silhouettes allocated from weaponStash (bow, rifle, charge_rifle, smg, spear)'
    );
    check(kindsPresent.has('medicine'), 'Medicine kit allocated from resources.medicine');
    check(kindsPresent.has('meal') && kindsPresent.has('flour'), 'Meal box and flour sack allocated');
    check(kindsPresent.has('cloth'), 'Rolled cloth bolt allocated from wardrobe.cloth');
    check(kindsPresent.has('tools') && kindsPresent.has('picks'), 'Carpenter tools and tempered picks allocated');
    check(kindsPresent.has('manual'), 'Frontier skill manuals allocated from optional wardrobe/workshop manuals');
    check(kindsPresent.has('sculpture'), 'Carved sculptures allocated from optional workshop sculptures');

    const stockedRec = createRecordingCanvasContext();
    renderGame(stockedRec.ctx, 720, 480, s, cam, [], { category: 'select' }, null);
    check(stockedRec.nonFiniteCalls.length === 0, 'Stocked depot renderGame has 0 NaN calls');
    check(
      stockedRec.getDrawCalls() > emptyRec.getDrawCalls() + 80,
      `Stocked depot renders significantly more visual details than empty depot (${stockedRec.getDrawCalls()} vs ${emptyRec.getDrawCalls()})`
    );
    check(
      stockedRec.fillStylesUsed.has('#e11d48') &&
        stockedRec.fillStylesUsed.has('#0284c7') &&
        stockedRec.fillStylesUsed.has('#d97706'),
      'Stocked renderGame visibly paints real folded coat/parka/wrap tint colors on indoor shelves'
    );
    check(
      stockedRec.fillStylesUsed.has('#dc2626') && stockedRec.fillStylesUsed.has('#f8fafc'),
      'Stocked renderGame visibly paints red-cross white medicine kits'
    );
    check(
      stockedRec.fillStylesUsed.has('#4338ca') && stockedRec.fillStylesUsed.has('#facc15'),
      'Stocked renderGame visibly paints indigo skill book spine & gold clasp'
    );
    check(
      stockedRec.fillStylesUsed.has('#38bdf8'),
      'Stocked renderGame visibly paints charge rifle cyan energy coil on weapon rack'
    );

    // Also test numeric counter form of optional manuals & sculptures on workshop (Track 2 flexibility)
    const numState = makeStockpileVisualState(2202);
    buildDepotHall(numState, 10, 10, 6, 5);
    putStruct(numState, 11, 11, 'shelf');
    (numState.workshop as unknown as Record<string, unknown>) = {
      next: 0,
      last: {},
      favors: {},
      results: {},
      manuals: 2,
      sculptures: 2,
      flour: 3,
      tools: 6,
      picks: 8,
    };
    markGridDirty(numState);
    const numSlots = computeStockpileVisualSlots(numState);
    const numKinds = new Set(numSlots.flatMap((sl) => sl.items.map((it) => it.kind)));
    check(
      numKinds.has('manual') && numKinds.has('sculpture') && numKinds.has('picks'),
      'Numeric counters on optional workshop.manuals/sculptures/picks also render cleanly'
    );
  }

  // =========================================================================
  // 3. Direct drawStockpileItemSprite Distinct Silhouettes & NaN Guard
  // =========================================================================
  {
    const spriteKinds: StockpileItemKind[] = [
      'coat',
      'parka',
      'wrap',
      'work_gear',
      'weapon_bow',
      'weapon_rifle',
      'smg',
      'charge_rifle',
      'spear',
      'knife',
      'club',
      'medicine',
      'meal',
      'flour',
      'cloth',
      'tools',
      'picks',
      'manual',
      'sculpture',
    ];
    const traces = new Map<string, string>();
    for (const kind of spriteKinds) {
      const rec = createRecordingCanvasContext();
      drawStockpileItemSprite(rec.ctx, kind, 100, 120, kind === 'coat' ? '#9333ea' : undefined);
      check(rec.nonFiniteCalls.length === 0, `drawStockpileItemSprite(${kind}) has 0 NaN calls`);
      check(rec.getDrawCalls() >= 4, `drawStockpileItemSprite(${kind}) draws rich geometry (${rec.getDrawCalls()} calls)`);
      traces.set(kind, rec.opTrace.join('|'));
      if (kind === 'coat') {
        check(rec.fillStylesUsed.has('#9333ea'), 'drawStockpileItemSprite(coat) honors explicit custom tint');
      }
      if (kind === 'weapon_bow') {
        check(rec.getQuadraticCurves() >= 1, 'drawStockpileItemSprite(weapon_bow) draws curved recurve stave');
      }
      if (kind === 'medicine') {
        check(rec.fillStylesUsed.has('#dc2626') && rec.fillStylesUsed.has('#f8fafc'), 'medicine sprite has white box & red cross');
      }
      if (kind === 'manual') {
        check(rec.fillStylesUsed.has('#facc15') && rec.fillStylesUsed.has('#fef3c7'), 'manual sprite has gold clasp & cream pages');
      }
    }
    check(
      traces.get('weapon_bow') !== traces.get('weapon_rifle') &&
        traces.get('weapon_rifle') !== traces.get('spear') &&
        traces.get('coat') !== traces.get('work_gear') &&
        traces.get('manual') !== traces.get('sculpture'),
      'Distinct stockpile item kinds produce distinct geometric silhouettes'
    );

    // Defensive NaN guard check
    const nanRec = createRecordingCanvasContext();
    drawStockpileItemSprite(nanRec.ctx, 'coat', Number.NaN, 120, '#ef4444');
    drawStockpileItemSprite(nanRec.ctx, 'manual', 100, Number.POSITIVE_INFINITY);
    drawHaulerCarryItem(nanRec.ctx, { kind: 'coat', tint: '#ef4444', source: 'parcel' }, '#f1c27d', Number.NaN);
    check(
      nanRec.nonFiniteCalls.length === 0 && nanRec.getDrawCalls() === 0,
      'Non-finite coordinates/bob safely no-op with 0 NaN canvas calls'
    );
  }

  // =========================================================================
  // 4. Visible Carried Item Bundles in Colonist Hands + Floor Parcels
  // =========================================================================
  {
    const s = makeStockpileVisualState(2204);
    buildDepotHall(s, 10, 10, 7, 6);
    putStruct(s, 11, 11, 'shelf');
    markGridDirty(s);

    const [pCoat, pWeapon, pMed, pHaulJob] = s.pawns;
    pCoat.x = 11.5;
    pCoat.y = 14.0;
    pWeapon.x = 13.0;
    pWeapon.y = 14.0;
    pMed.x = 14.5;
    pMed.y = 14.0;
    pHaulJob.x = 15.5;
    pHaulJob.y = 14.0;

    // Colonist 1: carrying a crafted crimson coat via stockDelivery parcel
    pCoat.job = { type: 'haul', label: 'Hauling Patch coat', parcel: 'parcel-coat-1' };
    // Colonist 2: carrying a crafted bow weapon parcel via stockDelivery carrier field
    pWeapon.job = { type: 'haul', label: 'Hauling bow', parcel: 'parcel-bow-2' };
    // Colonist 3: carrying medicine directly via pawn.carrying
    pMed.carrying = { type: 'medicine', amount: 3 };
    // Colonist 4: active haul job inferred from label (rifle) without carrying/parcel
    pHaulJob.job = { type: 'haul', label: 'Hauling steel rifle to armory' };

    s.stockDelivery = {
      serial: 3,
      items: [
        {
          id: 'parcel-coat-1',
          name: 'Patch coat',
          x: 11,
          y: 14,
          carrier: pCoat.id,
          coat: {
            id: 'coat-carry-1',
            maker: 'Sera',
            madeFor: 'w22_col_2',
            tint: '#be123c',
            condition: 100,
            pattern: 'coat',
          },
        },
        {
          id: 'parcel-bow-2',
          name: 'Hunting bow',
          x: 13,
          y: 14,
          carrier: pWeapon.id,
          weapon: { id: 1, weapon: 'bow', maker: 'Bram' },
        },
        // Unassigned finished garment waiting on floor tray
        {
          id: 'parcel-wait-3',
          name: 'Quilted parka',
          x: 12,
          y: 12,
          coat: {
            id: 'parka-wait-3',
            maker: 'Sera',
            madeFor: 'w22_col_3',
            tint: '#0d9488',
            condition: 100,
            pattern: 'parka',
          },
        },
      ],
    };

    const c1 = resolveHaulerCarryVisual(s, pCoat);
    const c2 = resolveHaulerCarryVisual(s, pWeapon);
    const c3 = resolveHaulerCarryVisual(s, pMed);
    const c4 = resolveHaulerCarryVisual(s, pHaulJob);

    check(
      c1?.kind === 'coat' && c1.tint === '#be123c' && c1.source === 'parcel',
      `Carrier of coat parcel resolves folded coat with real tint #be123c (got ${JSON.stringify(c1)})`
    );
    check(
      c2?.kind === 'weapon_bow' && c2.source === 'parcel',
      `Carrier of weapon parcel resolves weapon_bow silhouette (got ${JSON.stringify(c2)})`
    );
    check(
      c3?.kind === 'medicine' && c3.source === 'carrying',
      `Colonist with pawn.carrying medicine resolves medicine bundle (got ${JSON.stringify(c3)})`
    );
    check(
      c4?.kind === 'weapon_rifle' && c4.source === 'haul_job',
      `Active haul job without parcel/carrying resolves weapon_rifle from label (got ${JSON.stringify(c4)})`
    );

    const cam = { x: 13.5 * TILE_SIZE, y: 13.5 * TILE_SIZE, zoom: 1.4 };
    const haulerRec = createRecordingCanvasContext();
    renderGame(haulerRec.ctx, 760, 500, s, cam, [], { category: 'select' }, null);
    check(haulerRec.nonFiniteCalls.length === 0, 'Hauler carry renderGame has 0 NaN calls');
    check(
      haulerRec.fillStylesUsed.has('#be123c'),
      'renderGame paints the hauler’s carried crimson coat (#be123c) in their hands'
    );
    check(
      haulerRec.fillStylesUsed.has('#0d9488'),
      'renderGame paints unassigned floor delivery parka (#0d9488) on its staging pad'
    );
    check(
      haulerRec.fillStylesUsed.has('#dc2626'),
      'renderGame paints red-cross medkit in medicine hauler’s hands'
    );
  }

  // =========================================================================
  // 5. lowPerf Culling, Zero Math.random() Runtime & Byte-for-Byte Parity
  // =========================================================================
  {
    const s = makeStockpileVisualState(2205);
    buildDepotHall(s, 8, 8, 10, 8);
    // 4 indoor shelves + 4 indoor stockpiles + 4 outdoor stockpiles = 12 storage tiles
    for (let dx = 0; dx < 4; dx++) {
      putStruct(s, 9 + dx, 9, 'shelf');
      s.tiles[11][9 + dx].zone = 'stockpile';
      s.tiles[17][9 + dx].zone = 'stockpile';
    }
    s.wardrobe = {
      version: 1,
      fiber: 20,
      cloth: 16,
      serial: 12,
      shelf: [
        { id: 'c1', maker: 'Sera', madeFor: 'w22_col_1', tint: '#e11d48', condition: 100, pattern: 'coat' },
        { id: 'c2', maker: 'Sera', madeFor: 'w22_col_2', tint: '#2563eb', condition: 100, pattern: 'parka' },
        { id: 'c3', maker: 'Sera', madeFor: 'w22_col_3', tint: '#d97706', condition: 100, pattern: 'wrap' },
        { id: 'c4', maker: 'Sera', madeFor: 'w22_col_4', tint: '#16a34a', condition: 100, pattern: 'coat' },
        { id: 'c5', maker: 'Sera', madeFor: 'w22_col_1', tint: '#9333ea', condition: 100, pattern: 'parka' },
        { id: 'c6', maker: 'Sera', madeFor: 'w22_col_2', tint: '#0891b2', condition: 100, pattern: 'coat' },
      ],
      tools: [
        { id: 'g1', kind: 'vest', maker: 'Sera', madeFor: 'w22_col_1' },
        { id: 'g2', kind: 'mining', maker: 'Sera', madeFor: 'w22_col_2' },
        { id: 'g3', kind: 'belt', maker: 'Sera', madeFor: 'w22_col_3' },
      ],
    };
    (s.wardrobe as unknown as Record<string, unknown>).manuals = 3;
    s.weaponStash = { bow: 3, rifle: 3, smg: 2, charge_rifle: 2, knife: 2 };
    s.resources.medicine = 12;
    s.resources.meal = 24;
    s.productionQueue = { serial: 5, flour: 12, picks: 24, tools: 20, orders: [] };
    (s.workshop as unknown as Record<string, unknown>) = {
      next: 0,
      last: {},
      favors: {},
      results: {},
      sculptures: 3,
    };
    s.pawns[0].carrying = { type: 'steel', amount: 10 };
    s.pawns[1].job = { type: 'haul', label: 'Hauling warm coat' };
    markGridDirty(s);

    const fullSlots = computeStockpileVisualSlots(s, { lowPerf: false });
    const lowSlots = computeStockpileVisualSlots(s, { lowPerf: true });
    const fullCount = fullSlots.reduce((acc, sl) => acc + sl.items.length, 0);
    const lowCount = lowSlots.reduce((acc, sl) => acc + sl.items.length, 0);
    const maxLowPerTile = Math.max(...lowSlots.map((sl) => sl.items.length));

    check(
      fullCount > lowCount &&
        lowCount > 0 &&
        lowCount <= MAX_VISIBLE_STOCKPILE_ITEMS_LOW_PERF &&
        maxLowPerTile <= MAX_STOCKPILE_ITEMS_LOW_PERF_PER_TILE,
      `lowPerf gracefully culls visible stockpile items (low=${lowCount} <= ${MAX_VISIBLE_STOCKPILE_ITEMS_LOW_PERF}, maxPerTile=${maxLowPerTile} <= ${MAX_STOCKPILE_ITEMS_LOW_PERF_PER_TILE}, full=${fullCount})`
    );

    const cam = { x: 12.5 * TILE_SIZE, y: 13 * TILE_SIZE, zoom: 1.15 };
    const origRandom = Math.random;
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      return 0.5;
    };

    try {
      // Full mode byte-for-byte parity
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: false };
      const fullA = createRecordingCanvasContext();
      const fullB = createRecordingCanvasContext();
      renderGame(fullA.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
      renderGame(fullB.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
      check(
        fullA.nonFiniteCalls.length === 0 && fullB.nonFiniteCalls.length === 0,
        'Full stocked depot parity runs have 0 NaN calls'
      );
      check(
        fullA.opTrace.length === fullB.opTrace.length &&
          fullA.opTrace.join('|') === fullB.opTrace.join('|'),
        `Full stocked depot byte-for-byte deterministic parity (${fullA.opTrace.length} ops)`
      );

      // lowPerf mode byte-for-byte parity + draw call reduction
      s.hudPrefs = { reducedMotion: false, lowPerf: true, noShake: false };
      const lowA = createRecordingCanvasContext();
      const lowB = createRecordingCanvasContext();
      renderGame(lowA.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
      renderGame(lowB.ctx, 840, 560, s, cam, [], { category: 'select' }, null);
      check(
        lowA.nonFiniteCalls.length === 0 && lowB.nonFiniteCalls.length === 0,
        'lowPerf stocked depot parity runs have 0 NaN calls'
      );
      check(
        lowA.opTrace.length === lowB.opTrace.length &&
          lowA.opTrace.join('|') === lowB.opTrace.join('|'),
        `lowPerf stocked depot byte-for-byte deterministic parity (${lowA.opTrace.length} ops)`
      );
      check(
        lowA.getDrawCalls() < fullA.getDrawCalls(),
        `lowPerf reduces total canvas draw calls (${lowA.getDrawCalls()} < ${fullA.getDrawCalls()})`
      );
    } finally {
      Math.random = origRandom;
    }

    check(randomCalls === 0, `0 Math.random() calls during all Wave 22 renderGame runs (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 22 Track 3 Visible 2.5D Physical Stockpile & Indoor Shelf Goods + Hauler Carry Parcels: live-inventory shelf/stockpile distribution (indoor shelves first, up to 4/shelf, empty walnut slats when stock=0), real coat/parka/wrap tint colors, work gear vests, distinct weapon silhouettes (bow/rifle/SMG/charge_rifle/spear/knife), red-cross medkits, golden meals/flour sacks, cloth bolts, tools/picks, optional skill manuals & carved sculptures, hauler carried item bundles in colonist hands + waiting floor parcel sprites, 0 Math.random(), 0 NaN, lowPerf culling, and byte-for-byte deterministic parity',
  };
}
