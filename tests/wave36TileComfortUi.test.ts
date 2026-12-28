import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  TileContextCard,
  buildTileContextViewModel,
  buildWave36StructuresTempViewModel,
  executeWave36BuildStructure,
  executeWave36RefuelPassiveCooler,
  type StructuresTempTileContextViewModel,
} from '../src/components/TileContextCard';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  PASSIVE_COOLER_FUEL_WOOD,
  buildStructure,
  createInitialStructuresTempState,
  registerRoom,
  type StructuresTempState,
} from '../src/game/systems/rimworldStructuresTemp';
import type { GameState } from '../src/game/types';

type StateWithLivingStructuresTemp = GameState & {
  livingExpansion?: {
    structuresTemp?: StructuresTempState;
  };
};

export interface Wave36TileComfortUiTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:kampung|penduduk|makanan|kayu|batu|baja|serangan|tidur|bangun|perisai|pilih|batal|simpan|lanjutkan|kembali)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:double_bed|royal_bed|hospital_bed|vitals_monitor|end_table|passive_cooler|chess_table|billiards_table|roof_column|manual_blackout|grand_architecture|medicine_craft|wood_wall|stone_wall|raw_food)\b/;

function makeTestState(colonyName: string, seed: number, day = 12): StateWithLivingStructuresTemp {
  const s = runWithClock({ rng: seed, sequence: 36, remainder: 0 }, () =>
    createInitialGameState(
      colonyName,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  ) as StateWithLivingStructuresTemp;
  s.day = day;
  s.hour = 12;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e7 };
  return s;
}

function clearArea(state: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
    }
  }
  markGridDirty(state);
}

function encloseRoom(state: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const isEdge = x === x0 || x === x1 || y === y0 || y === y1;
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      if (isEdge) {
        tile.structure =
          x === Math.floor((x0 + x1) / 2) && y === y1
            ? { type: 'door', hp: 100, maxHp: 100 }
            : { type: 'stone_wall', hp: 340, maxHp: 340 };
      }
    }
  }
  markGridDirty(state);
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
        pos += 1;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        pos += 1;
        continue;
      }
      if (ch === '{') {
        braceDepth += 1;
        pos += 1;
        continue;
      }
      if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        pos += 1;
        continue;
      }
      if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos += 1;
        break;
      }
      pos += 1;
    }
    idx = pos;
  }
  return tags;
}

function renderCardMarkup(state: GameState, tx: number, ty: number): string {
  return renderToStaticMarkup(
    React.createElement(TileContextCard, {
      state,
      tx,
      ty,
      onClose: () => {},
      onOpenDepotLedger: () => {},
      onDeconstruct: () => {},
      onLaunchStarship: () => {},
    })
  );
}

export async function runWave36TileComfortUiTests(): Promise<Wave36TileComfortUiTestReport> {
  let assertions = 0;
  const check = (cond: boolean, label: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 36 Tile Comfort UI assertion failed: ${label}`);
    }
  };

  // =========================================================================
  // 1. Room Comfort (Dresser & End Table Max-1 Links) + Strictly Zero Mutation
  // =========================================================================
  {
    const state = makeTestState('Comfort Haven', 3601);
    clearArea(state, 4, 4, 20, 20);
    state.resources.wood = 400;
    state.resources.stone = 200;
    state.resources.steel = 200;

    let st = createInitialStructuresTempState(12, 12);
    st = registerRoom(st, {
      id: 'master_bedroom',
      name: 'Master Quarters',
      areaTiles: 24,
      currentTempC: 20,
      ambientTempC: 22,
      isRoofed: true,
      insulation: 0.9,
    });

    let resStock = { wood: 500, stone: 200, steel: 200, cloth: 100, gold: 100, component: 10 };
    const bedBuild = buildStructure(st, resStock, {
      id: 'double_bed',
      x: 10,
      y: 10,
      roomId: 'master_bedroom',
      quality: 'normal',
    });
    check(bedBuild.ok && bedBuild.placed !== null, 'Seeded Double Bed in Master Quarters');
    st = bedBuild.state;
    resStock = { ...resStock, ...bedBuild.resources };

    // Add 2 dressers and 2 end tables within 3 tiles — max 1 each must apply (+10% + +10% = +20%)
    const d1 = buildStructure(st, resStock, { id: 'dresser', x: 12, y: 10, roomId: 'master_bedroom' });
    st = d1.state;
    resStock = { ...resStock, ...d1.resources };
    const d2 = buildStructure(st, resStock, { id: 'dresser', x: 12, y: 11, roomId: 'master_bedroom' });
    st = d2.state;
    resStock = { ...resStock, ...d2.resources };
    const e1 = buildStructure(st, resStock, { id: 'end_table', x: 9, y: 10, roomId: 'master_bedroom' });
    st = e1.state;
    resStock = { ...resStock, ...e1.resources };
    const e2 = buildStructure(st, resStock, { id: 'end_table', x: 9, y: 11, roomId: 'master_bedroom' });
    st = e2.state;
    state.livingExpansion = { structuresTemp: st };

    const beforeJson = JSON.stringify(state);
    const wave36Vm = buildWave36StructuresTempViewModel(state, 10, 10);
    const tileVm = buildTileContextViewModel(state, 10, 10) as StructuresTempTileContextViewModel | null;
    const afterJson = JSON.stringify(state);

    check(
      beforeJson === afterJson,
      'buildWave36StructuresTempViewModel & buildTileContextViewModel perform strictly ZERO mutation'
    );
    check(
      wave36Vm !== null &&
        wave36Vm.hasContext === true &&
        wave36Vm.roomComfort !== null &&
        wave36Vm.roomComfort.dresserLinked === true &&
        wave36Vm.roomComfort.endTableLinked === true &&
        wave36Vm.roomComfort.dresserBonusPct === 10 &&
        wave36Vm.roomComfort.endTableBonusPct === 10 &&
        wave36Vm.roomComfort.baseComfortPct === 75 &&
        wave36Vm.roomComfort.totalComfortPct === 95 &&
        wave36Vm.roomComfort.spouseMoodBonus === 6,
      'Double Bed with 2 Dressers + 2 End Tables enforces max-1 link cap (75% + 10% + 10% = 95% comfort, +6 spouse mood)'
    );
    check(
      tileVm !== null && tileVm.kind === 'structures_temp' && tileVm.title === 'Double Bed',
      'buildTileContextViewModel returns structures_temp card for Double Bed'
    );

    const html = renderCardMarkup(state, 10, 10);
    const visible = stripHtmlTags(html);
    check(
      html.includes('data-testid="tile-context-wave36-structures-temp"') &&
        html.includes('data-testid="tile-context-wave36-room-comfort"') &&
        visible.includes('Room Comfort') &&
        visible.includes('Master Quarters') &&
        visible.includes('95% Comfort') &&
        visible.includes('Dresser Link (Max 1): Linked (+10%)') &&
        visible.includes('End Table Link (Max 1): Linked (+10%)'),
      'TileContextCard SSR renders Room Comfort with max-1 Dresser & End Table links'
    );
    check(
      !FORBIDDEN_RAW_SNAKE_IDS.test(visible) && !FORBIDDEN_NON_ENGLISH_UI.test(visible),
      'Room Comfort SSR copy is 100% English with zero raw snake_case IDs'
    );
  }

  // =========================================================================
  // 2. Cold-Chain Freezer Status (<= -4°C Frozen vs 0–4°C Chilled vs Uncooled)
  // =========================================================================
  {
    const state = makeTestState('Frost Vault', 3602);
    clearArea(state, 4, 4, 22, 22);
    encloseRoom(state, 8, 8, 12, 12);
    state.tiles[10][10].structure = { type: 'shelf', hp: 100, maxHp: 100 };

    let st = createInitialStructuresTempState(12, 12);
    st = registerRoom(st, {
      id: 'freezer_room',
      name: 'Deep Freezer',
      areaTiles: 12,
      currentTempC: -6,
      ambientTempC: 24,
      isRoofed: true,
      insulation: 0.95,
    });
    st = registerRoom(st, {
      id: 'chilled_pantry',
      name: 'Chilled Pantry',
      areaTiles: 12,
      currentTempC: 2,
      ambientTempC: 24,
      isRoofed: true,
      insulation: 0.85,
    });
    const ventBuild = buildStructure(st, { steel: 60 }, { id: 'vent', x: 15, y: 10, roomId: 'chilled_pantry' });
    st = ventBuild.state;
    state.livingExpansion = { structuresTemp: st };

    const freezerVm = buildWave36StructuresTempViewModel(state, 10, 10);
    check(
      freezerVm !== null &&
        freezerVm.coldChain !== null &&
        freezerVm.coldChain.status === 'frozen' &&
        freezerVm.coldChain.stopsSpoilageCompletely === true &&
        freezerVm.coldChain.spoilageReductionPct === 100 &&
        freezerVm.coldChain.spoilageLabel === 'Freezer <= -4°C: 0% spoilage',
      'Indoor shelf in Deep Freezer (-6°C) reports Freezer <= -4°C: 0% spoilage'
    );

    const chilledVm = buildWave36StructuresTempViewModel(state, 15, 10);
    check(
      chilledVm !== null &&
        chilledVm.coldChain !== null &&
        chilledVm.coldChain.status === 'refrigerated' &&
        chilledVm.coldChain.stopsSpoilageCompletely === false &&
        chilledVm.coldChain.spoilageReductionPct === 70 &&
        chilledVm.coldChain.spoilageLabel === 'Chilled 0–4°C: -70% spoilage',
      'Chilled Pantry (2°C) reports Chilled 0–4°C: -70% spoilage'
    );

    const depotHtml = renderCardMarkup(state, 10, 10);
    const depotVisible = stripHtmlTags(depotHtml);
    check(
      depotHtml.includes('data-testid="tile-context-wave36-cold-chain"') &&
        depotVisible.includes('Freezer <= -4°C: 0% spoilage') &&
        depotVisible.includes('Chilled 0–4°C: -70% spoilage') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(depotVisible),
      'Indoor Depot TileContextCard SSR renders Cold-Chain Freezer status with zero raw snake_case'
    );
  }

  // =========================================================================
  // 3. Autodoor 50W Speed (4× Powered vs 0.45× Blackout)
  // =========================================================================
  {
    const state = makeTestState('Vault Gate', 3603);
    clearArea(state, 4, 4, 20, 20);
    // Powered solar panel at noon
    state.tiles[6][6].structure = { type: 'solar_panel', hp: 160, maxHp: 160 };
    markGridDirty(state);

    let st = createInitialStructuresTempState(12, 12);
    const doorBuild = buildStructure(
      st,
      { steel: 60, component: 4 },
      { id: 'autodoor', x: 10, y: 10, unlockedTechs: ['electricity'] }
    );
    check(doorBuild.ok && doorBuild.placed !== null, 'Seeded Autodoor at (10,10)');
    st = doorBuild.state;
    state.livingExpansion = { structuresTemp: st };

    const poweredVm = buildWave36StructuresTempViewModel(state, 10, 10);
    check(
      poweredVm !== null &&
        poweredVm.autodoor !== null &&
        poweredVm.autodoor.powered === true &&
        poweredVm.autodoor.openSpeedMultiplier === 4 &&
        poweredVm.autodoor.powerDrawW === 50 &&
        poweredVm.autodoor.statusBadge === 'Powered 4×',
      'Powered Autodoor reports 4× open speed at 50W draw'
    );
    const poweredHtml = renderCardMarkup(state, 10, 10);
    check(
      poweredHtml.includes('data-testid="tile-context-wave36-autodoor"') &&
        stripHtmlTags(poweredHtml).includes('4× · 50W'),
      'Powered Autodoor SSR displays 4× · 50W'
    );

    // Trigger solar flare blackout -> 0.45× fallback at 0W
    state.weather = { type: 'solar_flare', endsAt: 1e7 };
    const blackoutVm = buildWave36StructuresTempViewModel(state, 10, 10);
    check(
      blackoutVm !== null &&
        blackoutVm.autodoor !== null &&
        blackoutVm.autodoor.powered === false &&
        blackoutVm.autodoor.openSpeedMultiplier === 0.45 &&
        blackoutVm.autodoor.powerDrawW === 0 &&
        blackoutVm.autodoor.statusBadge === 'Blackout 0.45×',
      'Blackout Autodoor drops to 0.45× manual fallback at 0W'
    );
    const blackoutHtml = renderCardMarkup(state, 10, 10);
    check(
      stripHtmlTags(blackoutHtml).includes('0.45× · 0W') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(stripHtmlTags(blackoutHtml)),
      'Blackout Autodoor SSR displays 0.45× · 0W with zero raw snake_case'
    );
  }

  // =========================================================================
  // 4. Passive Cooler Wood Fuel + 1-Tap Paid Refuel & Build Actions (Zero Freebies)
  // =========================================================================
  {
    const state = makeTestState('Cooler Oasis', 3604);
    clearArea(state, 4, 4, 20, 20);
    let st = createInitialStructuresTempState(12, 12);
    st = registerRoom(st, {
      id: 'barracks',
      name: 'South Barracks',
      areaTiles: 18,
      currentTempC: 31,
      ambientTempC: 36,
      isRoofed: true,
      insulation: 0.8,
    });
    const coolerBuild = buildStructure(st, { wood: 80 }, { id: 'passive_cooler', x: 10, y: 10, roomId: 'barracks' });
    check(coolerBuild.ok && coolerBuild.placed !== null, 'Seeded Passive Cooler at (10,10)');
    // Drain cooler wood fuel to 15/50
    st = {
      ...coolerBuild.state,
      placements: coolerBuild.state.placements.map((p) =>
        p.uid === coolerBuild.placed!.uid ? { ...p, fuelWood: 15 } : p
      ),
    };
    state.livingExpansion = { structuresTemp: st };

    // 4a. Refuel shortfall guard: 0 Wood -> blocked, strictly zero mutation
    state.resources.wood = 0;
    const beforeZeroWood = JSON.stringify(state);
    const lowCoolerVm = buildWave36StructuresTempViewModel(state, 10, 10);
    check(
      lowCoolerVm !== null &&
        lowCoolerVm.passiveCooler !== null &&
        lowCoolerVm.passiveCooler.fuelWood === 15 &&
        lowCoolerVm.passiveCooler.fuelPct === 30 &&
        lowCoolerVm.passiveCooler.refuelWoodNeeded === 35 &&
        lowCoolerVm.passiveCooler.canRefuel === false,
      'Depleted Passive Cooler (15/50 Wood) with 0 stock disables Refuel button'
    );
    const blockedRefuel = executeWave36RefuelPassiveCooler(state, coolerBuild.placed!.uid);
    check(
      blockedRefuel.ok === false &&
        blockedRefuel.woodUsed === 0 &&
        JSON.stringify(state) === beforeZeroWood,
      'executeWave36RefuelPassiveCooler refuses freebies with 0 Wood and leaves state untouched'
    );

    const blockedCoolerHtml = renderCardMarkup(state, 10, 10);
    check(
      blockedCoolerHtml.includes('data-testid="tile-context-wave36-refuel-cooler-btn"') &&
        blockedCoolerHtml.includes('disabled=""') &&
        blockedCoolerHtml.includes('disabled:text-slate-400'),
      'Passive Cooler SSR renders disabled Refuel button with disabled:text-slate-400'
    );

    // 4b. Funded refuel: 40 Wood -> debits exact 35 Wood (40 -> 5) and restores 50/50
    state.resources.wood = 40;
    const fundedRefuel = executeWave36RefuelPassiveCooler(state, coolerBuild.placed!.uid);
    check(
      fundedRefuel.ok === true &&
        fundedRefuel.woodUsed === 35 &&
        state.resources.wood === 5,
      'executeWave36RefuelPassiveCooler debits exact 35 Wood (40 -> 5)'
    );
    const fullCoolerVm = buildWave36StructuresTempViewModel(state, 10, 10);
    check(
      fullCoolerVm !== null &&
        fullCoolerVm.passiveCooler !== null &&
        fullCoolerVm.passiveCooler.fuelWood === PASSIVE_COOLER_FUEL_WOOD &&
        fullCoolerVm.passiveCooler.fuelPct === 100 &&
        fullCoolerVm.passiveCooler.canRefuel === false,
      'Refueled Passive Cooler reaches 50/50 Wood (100%) and disables redundant refuel'
    );

    // 4c. 1-tap paid Build shortfall guard (5 Wood < 30 Wood for End Table)
    const beforeShortBuild = JSON.stringify(state);
    const shortBuild = executeWave36BuildStructure(state, {
      id: 'end_table',
      x: 10,
      y: 10,
      roomId: 'barracks',
    });
    check(
      shortBuild.ok === false &&
        shortBuild.placed === null &&
        JSON.stringify(state) === beforeShortBuild,
      'executeWave36BuildStructure refuses freebies on Wood shortfall and leaves state untouched'
    );

    // 4d. 1-tap paid Build with 80 Wood -> builds End Table, debits exact 30 Wood (80 -> 50)
    state.resources.wood = 80;
    const paidBuild = executeWave36BuildStructure(state, {
      id: 'end_table',
      x: 10,
      y: 10,
      roomId: 'barracks',
    });
    check(
      paidBuild.ok === true &&
        paidBuild.placed !== null &&
        paidBuild.costPaid.wood === 30 &&
        state.resources.wood === 50 &&
        (state.livingExpansion?.structuresTemp?.placements.some((p) => p.id === 'end_table') ?? false),
      'executeWave36BuildStructure debits exact 30 Wood (80 -> 50) and places End Table'
    );
  }

  // =========================================================================
  // 5. Recreation Joy (Chess Table & Billiards Table) + Tech Gate Clean Copy
  // =========================================================================
  {
    const state = makeTestState('Rec Hall', 3605);
    clearArea(state, 4, 4, 22, 22);
    let st = createInitialStructuresTempState(12, 12);
    const chessBuild = buildStructure(
      st,
      { wood: 100, stone: 50 },
      { id: 'chess_table', x: 8, y: 8, quality: 'good' }
    );
    st = chessBuild.state;
    const poolBuild = buildStructure(
      st,
      { wood: 100, cloth: 50 },
      { id: 'billiards_table', x: 12, y: 8, quality: 'excellent', unlockedTechs: ['stonecutting'] }
    );
    st = poolBuild.state;
    state.livingExpansion = { structuresTemp: st };

    const chessVm = buildWave36StructuresTempViewModel(state, 8, 8);
    const poolVm = buildWave36StructuresTempViewModel(state, 13, 9); // interior tile of 3x2 footprint!
    check(
      chessVm !== null &&
        chessVm.recreation !== null &&
        chessVm.recreation.recreationKindLabel === 'Cerebral Joy' &&
        chessVm.recreation.trainedSkillLabel === 'Intellect' &&
        chessVm.recreation.xpPerHour === 36 &&
        chessVm.recreation.joyPerHourPct === 16,
      'Good Chess Table reports Cerebral Joy (+16% joy/hr) and +36 Intellect XP/hr'
    );
    check(
      poolVm !== null &&
        poolVm.recreation !== null &&
        poolVm.recreation.recreationKindLabel === 'Dexterity Joy' &&
        poolVm.recreation.trainedSkillLabel === 'Shooting' &&
        poolVm.recreation.xpPerHour === 48 &&
        poolVm.recreation.clearanceLabel.includes('3×2'),
      'Excellent Billiards Table (inspected on interior 3×2 footprint tile) reports Dexterity Joy and +48 Shooting XP/hr'
    );

    const chessHtml = renderCardMarkup(state, 8, 8);
    const poolHtml = renderCardMarkup(state, 12, 8);
    const chessVisible = stripHtmlTags(chessHtml);
    const poolVisible = stripHtmlTags(poolHtml);
    check(
      chessHtml.includes('data-testid="tile-context-wave36-recreation"') &&
        chessVisible.includes('Chess Table') &&
        chessVisible.includes('Cerebral Joy') &&
        chessVisible.includes('Intellect') &&
        poolVisible.includes('Billiards Table') &&
        poolVisible.includes('Dexterity Joy') &&
        poolVisible.includes('Shooting') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(chessVisible) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(poolVisible),
      'Chess Table and Billiards Table SSR render recreation joy & XP cleanly with zero raw snake_case'
    );
  }

  // =========================================================================
  // 6. CRITICAL REGRESSION GUARDS (Suites 211, 224, 266) & Legacy Fallback
  // =========================================================================
  {
    const day1 = makeTestState('Legacy Guard', 3606, 1);
    clearArea(day1, 4, 4, 14, 14);
    delete day1.livingExpansion;

    day1.tiles[6][6].structure = { type: 'bed', hp: 100, maxHp: 100 };
    day1.tiles[6][7].structure = { type: 'wood_wall', hp: 100, maxHp: 100 };
    day1.tiles[6][8].structure = { type: 'table', hp: 100, maxHp: 100 };
    day1.tiles[6][9].structure = { type: 'stove', hp: 120, maxHp: 120 };

    const beforeLegacy = JSON.stringify(day1);
    check(buildTileContextViewModel(day1, 6, 6) === null, 'Regression guard: plain bed STILL returns null');
    check(buildTileContextViewModel(day1, 6, 7) === null, 'Regression guard: Day-1 wood_wall STILL returns null');
    check(buildTileContextViewModel(day1, 6, 8) === null, 'Regression guard: non-interactive table STILL returns null');
    check(buildTileContextViewModel(day1, 6, 9) === null, 'Regression guard: healthy stove STILL returns null');
    check(buildTileContextViewModel(day1, 5, 5) === null, 'Regression guard: empty grass STILL returns null');
    check(
      buildWave36StructuresTempViewModel(day1, -1, 0) === null &&
        buildWave36StructuresTempViewModel(day1, 999, 999) === null &&
        buildWave36StructuresTempViewModel({} as unknown as GameState, 0, 0) === null,
      'buildWave36StructuresTempViewModel safely returns null for out-of-bounds and sparse states'
    );
    check(
      JSON.stringify(day1) === beforeLegacy,
      'Legacy fallback without livingExpansion performs strictly ZERO mutation'
    );
  }

  // =========================================================================
  // 7. Static Source Audit: Direct rimworldStructuresTemp Import, Mobile Headers,
  //    >=44px Tap Targets, disabled:text-slate-400, 100% English & 0 Math.random
  // =========================================================================
  {
    const tileCardPath = path.resolve(process.cwd(), 'src', 'components', 'TileContextCard.tsx');
    const src = fs.readFileSync(tileCardPath, 'utf8');

    check(
      src.includes("from '../game/systems/rimworldStructuresTemp'") &&
        !src.includes('liveRuntimeBridge'),
      'TileContextCard.tsx imports directly from ../game/systems/rimworldStructuresTemp with zero liveRuntimeBridge dependency'
    );

    const secStart = src.indexOf('data-testid="tile-context-wave36-structures-temp"');
    const secEnd = src.indexOf('1-Tap Action Row', secStart);
    check(secStart > 0 && secEnd > secStart, 'Located Wave 36 JSX section cleanly');
    const wave36Block = src.slice(secStart, secEnd);

    check(
      wave36Block.includes('flex-col sm:flex-row') &&
        wave36Block.includes('min-w-0') &&
        wave36Block.includes('break-words'),
      'Wave 36 section uses flex-col sm:flex-row mobile-first headers and overflow-safe wrapping'
    );

    const allButtons = extractJsxButtonOpenTags(src);
    check(allButtons.length >= 12, `Audited all TileContextCard buttons (${allButtons.length})`);
    for (let i = 0; i < allButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(allButtons[i]),
        `TileContextCard button #${i + 1} enforces >= 44px tap target`
      );
      if (allButtons[i].includes('disabled=')) {
        check(
          allButtons[i].includes('disabled:text-slate-400'),
          `TileContextCard disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(stripped) && !wave36Block.includes('Math.random('),
      'TileContextCard.tsx remains 100% English with zero Math.random() calls'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 36 Track 3 Tile Comfort, Cold-Chain Freezer & RimWorld Structures/Furniture UI verified (${assertions} assertions): pure zero-mutation buildWave36StructuresTempViewModel, Room Comfort (max-1 Dresser & End Table links), Cold-Chain Freezer (<= -4°C 0% spoilage vs 0–4°C -70% spoilage), Autodoor 50W speed (4× vs 0.45× blackout), Passive Cooler wood fuel + 1-tap paid Refuel/Build actions with shortfall guards, Chess/Billiards recreation joy, Suites 211/224/266 regression guards preserved, mobile flex-col sm:flex-row headers, >=44px tap targets, disabled:text-slate-400, 100% English & zero raw snake_case.`,
  };
}

export const runAllTests = runWave36TileComfortUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave36TileComfortUi.test.ts')
) {
  runWave36TileComfortUiTests()
    .then((res) => {
      console.log(`PASS wave36TileComfortUi (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
