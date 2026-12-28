import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTileContextViewModel,
  type MachineTileContextViewModel,
} from '../src/components/TileContextCard';
import {
  buildMachineMaintenanceUiViewModel,
} from '../src/components/ResearchTradeModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import {
  brewFrontierAleAtBrewery,
  craftChemfuelAtRefinery,
  dispenseNutrientPasteMeal,
  fabricateComponentAtBench,
  getWorkshopLinkBonus,
  repairBrokenMachine,
  triggerMachineBreakdown,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, StructureType } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_INTERNAL_ID_RE =
  /\b(stonecutter|machining_table|tool_cabinet|multi_analyzer|butcher_table|nutrient_paste|hydroponics_basin|biofuel_refinery|fabrication_bench|ship_reactor|col_[a-z0-9_]+|pawn_[a-z0-9_]+)\b/;

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'components', 'TileContextCard.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 270201): GameState {
  const s = runWithClock({ rng: seed, sequence: 27, remainder: 0 }, () =>
    createInitialGameState(
      'Ironworks Mesa',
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
  );
  s.day = 9;
  s.hour = 12;
  s.gameTime = 1600;
  s.speed = 1;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.nextEventAt = 1e7;
  s.crashPods = [];
  s.alerts = [];
  s.eventHistory = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = undefined;
    p.x = 20.5 + i;
    p.y = 20.5;
    p.hp = p.maxHp;
    p.mood = 72;
    p.thoughts = [];
  }
  for (const row of s.tiles) {
    for (const tile of row) {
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
  Object.assign(s.resources, {
    wood: 80,
    steel: 90,
    stone: 60,
    raw_food: 40,
    meal: 10,
    medicine: 8,
    silver: 200,
    component: 4,
    chemfuel: 0,
  });
  s.research.unlocked.electricity = true;
  s.research.unlocked.armory = true;
  markGridDirty(s);
  return s;
}

function placeStructure(s: GameState, x: number, y: number, type: StructureType, hp?: number) {
  const maxHp = STRUCTURES[type].maxHp;
  const tile = s.tiles[y][x];
  tile.terrain = 'grass';
  tile.natural = 'none';
  tile.blueprint = null;
  tile.designation = 'none';
  tile.fire = 0;
  tile.structure = {
    type,
    hp: hp ?? maxHp,
    maxHp,
  };
  markGridDirty(s);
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
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

export function runWave27MachineRepairUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave27MachineRepairUi] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. All 10 Wave 26/27 Machines in buildTileContextViewModel + Zero Mutation
  // =========================================================================
  {
    const s = makeTestColony(270201);
    // Provide generous daytime solar power (4 * 420W = 1680W)
    placeStructure(s, 4, 4, 'solar_panel');
    placeStructure(s, 5, 4, 'solar_panel');
    placeStructure(s, 6, 4, 'solar_panel');
    placeStructure(s, 7, 4, 'solar_panel');

    // Non-machine non-broken structures still return null
    placeStructure(s, 4, 8, 'bed');
    placeStructure(s, 5, 8, 'wood_wall');
    check(buildTileContextViewModel(s, 4, 8) === null, 'Bed tile continues returning null');
    check(buildTileContextViewModel(s, 5, 8) === null, 'Wood wall continues returning null');
    check(buildTileContextViewModel(s, 3, 3) === null, 'Empty grass continues returning null');

    const machines: Array<{
      type: StructureType;
      x: number;
      y: number;
      electric: boolean;
      expectedTitle: string;
    }> = [
      { type: 'stonecutter', x: 10, y: 10, electric: false, expectedTitle: "Stonecutter's Table" },
      { type: 'machining_table', x: 12, y: 10, electric: true, expectedTitle: 'Machining Table' },
      { type: 'tool_cabinet', x: 11, y: 11, electric: false, expectedTitle: 'Tool Cabinet' },
      { type: 'multi_analyzer', x: 18, y: 10, electric: true, expectedTitle: 'Multi-Analyzer' },
      { type: 'butcher_table', x: 10, y: 14, electric: false, expectedTitle: 'Butcher Table' },
      { type: 'nutrient_paste', x: 12, y: 14, electric: true, expectedTitle: 'Nutrient Paste Dispenser' },
      { type: 'brewery', x: 14, y: 14, electric: false, expectedTitle: 'Brewery & Barrel' },
      { type: 'hydroponics_basin', x: 16, y: 14, electric: true, expectedTitle: 'Hydroponics Basin' },
      { type: 'biofuel_refinery', x: 18, y: 14, electric: true, expectedTitle: 'Biofuel Refinery' },
      { type: 'fabrication_bench', x: 20, y: 14, electric: true, expectedTitle: 'Fabrication Bench' },
    ];

    for (const m of machines) {
      placeStructure(s, m.x, m.y, m.type);
    }
    // Add Research Desk adjacent to Multi-Analyzer so +20% Research link activates
    placeStructure(s, 18, 12, 'research_bench');
    // Add second Tool Cabinet near stonecutter/machining_table for +24% Work link
    placeStructure(s, 11, 9, 'tool_cabinet');

    const snapBefore = JSON.stringify(s);
    for (const m of machines) {
      const rawVm = buildTileContextViewModel(s, m.x, m.y);
      check(rawVm !== null && rawVm.kind === 'machine', `${m.type} resolves to kind='machine'`);
      const vm = rawVm as MachineTileContextViewModel;
      check(vm.title === m.expectedTitle, `${m.type} title is "${m.expectedTitle}" (got "${vm.title}")`);
      check(vm.electric === m.electric, `${m.type} electric=${m.electric}`);
      check(
        m.electric ? vm.powerTag.startsWith('Electric (') : vm.powerTag === 'Non-Electric (0W)',
        `${m.type} powerTag is accurate ("${vm.powerTag}")`
      );
      check(
        vm.brokenDown === false &&
          vm.operational === true &&
          vm.statusBadge === (m.electric ? 'Powered' : 'Operational'),
        `${m.type} reports operational status badge (${vm.statusBadge})`
      );
      check(vm.hp === STRUCTURES[m.type].maxHp && vm.maxHp === STRUCTURES[m.type].maxHp, `${m.type} reports exact HP`);

      const displayText = [
        vm.title,
        vm.description,
        vm.powerTag,
        vm.statusBadge,
        vm.linkBonusLabel ?? '',
        vm.machineAction?.label ?? '',
        vm.machineAction?.costLabel ?? '',
        vm.machineAction?.disabledReason ?? '',
      ].join(' ');
      check(!RAW_INTERNAL_ID_RE.test(displayText), `${m.type} view model has zero raw internal IDs`);
      check(!FORBIDDEN_NON_ENGLISH_UI.test(displayText), `${m.type} view model is 100% English`);
    }
    check(
      JSON.stringify(s) === snapBefore,
      'buildTileContextViewModel performs strictly ZERO state mutation across all 10 machines'
    );

    // Verify live workshop link bonuses match getWorkshopLinkBonus(state, tx, ty)
    const stoneVm = buildTileContextViewModel(s, 10, 10) as MachineTileContextViewModel;
    const stoneBonus = getWorkshopLinkBonus(s, 10, 10);
    check(
      stoneVm.toolCabinetCount === 2 &&
        stoneVm.toolCabinetCount === stoneBonus.toolCabinetCount &&
        stoneVm.workSpeedBonusPct === 24 &&
        stoneVm.linkBonusLabel === 'Tool Cabinets: 2/2 (+24% Work)',
      `Stonecutter reflects live 2/2 Tool Cabinets bonus ("${stoneVm.linkBonusLabel}")`
    );

    const analyzerVm = buildTileContextViewModel(s, 18, 10) as MachineTileContextViewModel;
    check(
      analyzerVm.multiAnalyzerLinked === true &&
        analyzerVm.researchSpeedMultiplier === 1.2 &&
        analyzerVm.linkBonusLabel === 'Multi-Analyzer Linked (+20% Research)',
      `Multi-Analyzer adjacent to Research Desk shows "${analyzerVm.linkBonusLabel}"`
    );

    const hydroVm = buildTileContextViewModel(s, 16, 14) as MachineTileContextViewModel;
    check(
      hydroVm.hydroponicsYieldPerDay !== null && hydroVm.hydroponicsYieldPerDay > 0,
      `Powered Hydroponics Basin surfaces positive daily indoor food output (+${hydroVm.hydroponicsYieldPerDay})`
    );
  }

  // =========================================================================
  // 2. Broken Electric Machine 1-Tap Repair (Wave 26/27 & Core Electric Tiles)
  // =========================================================================
  {
    const s = makeTestColony(270202);
    placeStructure(s, 5, 5, 'solar_panel');
    placeStructure(s, 6, 5, 'solar_panel');
    // Core electric machine (stove) + Wave 26 machine (machining_table)
    placeStructure(s, 12, 12, 'stove');
    placeStructure(s, 14, 12, 'machining_table');

    // Non-broken stove returns null (not in Wave 26/27 machine set)
    check(buildTileContextViewModel(s, 12, 12) === null, 'Healthy stove returns null');

    // Break both electric machines cleanly via engine triggerMachineBreakdown
    check(triggerMachineBreakdown(s, 12, 12) === true, 'triggerMachineBreakdown breaks electric stove');
    check(triggerMachineBreakdown(s, 14, 12) === true, 'triggerMachineBreakdown breaks Machining Table');

    // With 0 Components -> disabled cleanly with "Need 1 Component" & zero free repairs
    s.resources.component = 0;
    const stoveZeroVm = buildTileContextViewModel(s, 12, 12) as MachineTileContextViewModel;
    check(
      stoveZeroVm !== null &&
        stoveZeroVm.kind === 'machine' &&
        stoveZeroVm.brokenDown === true &&
        stoveZeroVm.statusBadge === 'Broken Down' &&
        stoveZeroVm.repairLabel === 'Repair Machine (1 Component)' &&
        stoveZeroVm.canRepair === false &&
        stoveZeroVm.repairDisabledReason === 'Need 1 Component',
      'Broken stove with 0 Components surfaces disabled Repair Machine (1 Component) + Need 1 Component'
    );
    check(
      repairBrokenMachine(s, 12, 12) === false && s.tiles[12][12].structure?.brokenDown === true,
      'repairBrokenMachine refuses repair with 0 Components (zero freebies)'
    );

    // Grant 2 real Components -> 1-tap repair spends exact 1 Component and restores machine
    s.resources.component = 2;
    const machBrokenVm = buildTileContextViewModel(s, 14, 12) as MachineTileContextViewModel;
    check(
      machBrokenVm.kind === 'machine' &&
        machBrokenVm.brokenDown === true &&
        machBrokenVm.canRepair === true &&
        machBrokenVm.repairDisabledReason === null,
      'Broken Machining Table with 2 Components enables 1-tap Repair Machine (1 Component)'
    );
    check(repairBrokenMachine(s, 14, 12) === true, '1-tap repairBrokenMachine succeeds on Machining Table');
    check(s.resources.component === 1, `Exact 1 Component deducted (remaining=${s.resources.component})`);
    const machFixedVm = buildTileContextViewModel(s, 14, 12) as MachineTileContextViewModel;
    check(
      machFixedVm.brokenDown === false &&
        machFixedVm.operational === true &&
        machFixedVm.statusBadge === 'Powered',
      'Repaired Machining Table immediately flips back to Powered operational state'
    );

    // Repair broken stove with final Component -> reverts to non-broken
    check(repairBrokenMachine(s, 12, 12) === true && s.resources.component === 0, 'Broken stove repaired with final Component');
    check(buildTileContextViewModel(s, 12, 12) === null, 'Repaired stove cleanly exits broken-machine context mode');
  }

  // =========================================================================
  // 3. Machine-Specific 1-Tap Paid Actions (Paste, Brewery, Refinery, Fabrication)
  // =========================================================================
  {
    const s = makeTestColony(270203);
    placeStructure(s, 10, 10, 'nutrient_paste');
    placeStructure(s, 12, 10, 'brewery');
    placeStructure(s, 14, 10, 'biofuel_refinery');
    placeStructure(s, 16, 10, 'fabrication_bench');

    // Unpowered grid: electric actions disabled with power reason, non-electric Brewery still enabled!
    const unpPaste = buildTileContextViewModel(s, 10, 10) as MachineTileContextViewModel;
    const unpRefinery = buildTileContextViewModel(s, 14, 10) as MachineTileContextViewModel;
    const unpFab = buildTileContextViewModel(s, 16, 10) as MachineTileContextViewModel;
    const unpBrew = buildTileContextViewModel(s, 12, 10) as MachineTileContextViewModel;
    check(
      unpPaste.statusBadge === 'Unpowered' &&
        unpPaste.machineAction?.label === 'Dispense 4 Paste Meals' &&
        unpPaste.machineAction?.canRun === false &&
        Boolean(unpPaste.machineAction?.disabledReason?.includes('power')),
      'Unpowered Nutrient Paste Dispenser disables Dispense 4 Paste Meals with power reason'
    );
    check(
      unpRefinery.machineAction?.label === 'Refine 8 Chemfuel' &&
        unpRefinery.machineAction?.canRun === false &&
        Boolean(unpRefinery.machineAction?.disabledReason?.includes('power')),
      'Unpowered Biofuel Refinery disables Refine 8 Chemfuel with power reason'
    );
    check(
      unpFab.machineAction?.label === 'Fabricate 1 Component' &&
        unpFab.machineAction?.canRun === false &&
        Boolean(unpFab.machineAction?.disabledReason?.includes('power')),
      'Unpowered Fabrication Bench disables Fabricate 1 Component with power reason'
    );
    check(
      unpBrew.statusBadge === 'Operational' &&
        unpBrew.machineAction?.label === 'Brew Frontier Ale' &&
        unpBrew.machineAction?.canRun === true,
      'Non-electric Brewery & Barrel remains operational and enabled even without grid power'
    );

    // Bring grid power online (3 * 420W = 1260W > 200+170+250W)
    placeStructure(s, 4, 4, 'solar_panel');
    placeStructure(s, 5, 4, 'solar_panel');
    placeStructure(s, 6, 4, 'solar_panel');

    // 3a. Dispense 4 Paste Meals (4 Raw Food -> 4 Meals)
    s.resources.raw_food = 3;
    const lowPaste = buildTileContextViewModel(s, 10, 10) as MachineTileContextViewModel;
    check(
      lowPaste.machineAction?.canRun === false && lowPaste.machineAction?.disabledReason === 'Need 4 Raw Food',
      'Nutrient Paste Dispenser shows Need 4 Raw Food when raw_food < 4'
    );
    s.resources.raw_food = 12;
    s.resources.meal = 2;
    const readyPaste = buildTileContextViewModel(s, 10, 10) as MachineTileContextViewModel;
    check(readyPaste.machineAction?.canRun === true && readyPaste.machineAction?.costLabel === '4 Raw Food', 'Nutrient Paste action enabled when powered & raw_food >= 4');
    const pasteRes = dispenseNutrientPasteMeal(s);
    check(
      pasteRes.ok && pasteRes.mealsProduced === 4 && s.resources.raw_food === 8 && s.resources.meal === 6,
      'Dispense 4 Paste Meals spends 4 Raw Food and yields 4 Meals'
    );

    // 3b. Brew Frontier Ale (4 Raw Food + 2 Wood -> +28 Silver + Mood + Cooldown)
    s.resources.wood = 20;
    s.resources.silver = 100;
    const brewRes = brewFrontierAleAtBrewery(s);
    check(
      brewRes.ok &&
        brewRes.silverGained === 28 &&
        s.resources.raw_food === 4 &&
        s.resources.wood === 18 &&
        s.resources.silver === 128,
      'Brew Frontier Ale spends 4 Raw Food + 2 Wood and grants +28 Silver'
    );
    const coolBrew = buildTileContextViewModel(s, 12, 10) as MachineTileContextViewModel;
    check(
      coolBrew.machineAction?.canRun === false &&
        Boolean(coolBrew.machineAction?.disabledReason?.includes('cooldown')),
      'Brewery view model reflects bounded fermentation cooldown right after brewing'
    );

    // 3c. Refine 8 Chemfuel (Wood primary, Raw Food fallback)
    s.resources.wood = 12;
    s.resources.raw_food = 10;
    s.resources.chemfuel = 0;
    const woodRefVm = buildTileContextViewModel(s, 14, 10) as MachineTileContextViewModel;
    check(
      woodRefVm.machineAction?.canRun === true &&
        woodRefVm.machineAction?.feedstock === 'wood' &&
        woodRefVm.machineAction?.costLabel === '12 Wood',
      'Biofuel Refinery selects 12 Wood feedstock when available'
    );
    const chemWoodRes = craftChemfuelAtRefinery(s, woodRefVm.machineAction!.feedstock);
    check(
      chemWoodRes.ok && chemWoodRes.chemfuelProduced === 8 && s.resources.wood === 0 && s.resources.chemfuel === 8,
      'Refine 8 Chemfuel spends 12 Wood and produces 8 Chemfuel'
    );

    // Now Wood=0, Raw Food=10 -> automatically switches to 10 Raw Food fallback!
    const foodRefVm = buildTileContextViewModel(s, 14, 10) as MachineTileContextViewModel;
    check(
      foodRefVm.machineAction?.canRun === true &&
        foodRefVm.machineAction?.feedstock === 'raw_food' &&
        foodRefVm.machineAction?.costLabel === '10 Raw Food',
      'Biofuel Refinery switches cleanly to 10 Raw Food fallback when wood < 12'
    );
    const chemFoodRes = craftChemfuelAtRefinery(s, foodRefVm.machineAction!.feedstock);
    check(
      chemFoodRes.ok && chemFoodRes.chemfuelProduced === 8 && s.resources.raw_food === 0 && s.resources.chemfuel === 16,
      'Refine 8 Chemfuel fallback spends 10 Raw Food and produces 8 Chemfuel'
    );
    const emptyRefVm = buildTileContextViewModel(s, 14, 10) as MachineTileContextViewModel;
    check(
      emptyRefVm.machineAction?.canRun === false &&
        emptyRefVm.machineAction?.disabledReason === 'Need 12 Wood or 10 Raw Food',
      'Biofuel Refinery disables with exact material reason when both feedstocks are depleted'
    );

    // 3d. Fabricate 1 Component (10 Steel -> 1 Component)
    s.resources.steel = 9;
    s.resources.component = 1;
    const lowFabVm = buildTileContextViewModel(s, 16, 10) as MachineTileContextViewModel;
    check(
      lowFabVm.machineAction?.canRun === false && lowFabVm.machineAction?.disabledReason === 'Need 10 Steel',
      'Fabrication Bench disables with Need 10 Steel when steel < 10'
    );
    s.resources.steel = 25;
    const readyFabVm = buildTileContextViewModel(s, 16, 10) as MachineTileContextViewModel;
    check(
      readyFabVm.machineAction?.canRun === true && readyFabVm.machineAction?.costLabel === '10 Steel',
      'Fabrication Bench enables Fabricate 1 Component when powered & steel >= 10'
    );
    const fabRes = fabricateComponentAtBench(s);
    check(
      fabRes.ok && fabRes.componentsProduced === 1 && s.resources.steel === 15 && s.resources.component === 2,
      'Fabricate 1 Component spends exact 10 Steel and produces 1 Component'
    );
  }

  // =========================================================================
  // 4. buildMachineMaintenanceUiViewModel (ResearchTradeModal Overview Card)
  // =========================================================================
  {
    const fresh = makeTestColony(270204);
    fresh.resources.component = 5;
    fresh.resources.chemfuel = 12;
    const beforeFresh = JSON.stringify(fresh);
    const freshVm = buildMachineMaintenanceUiViewModel(fresh);
    check(
      JSON.stringify(fresh) === beforeFresh,
      'buildMachineMaintenanceUiViewModel performs strictly ZERO state mutation'
    );
    check(
      freshVm.components === 5 &&
        freshVm.chemfuel === 12 &&
        freshVm.brokenMachines.length === 0 &&
        freshVm.hasRefinery === false &&
        freshVm.hasFabrication === false &&
        freshVm.canCraftChemfuel === false &&
        freshVm.canFabricateComponent === false,
      'Fresh colony reports accurate Components/Chemfuel stock, 0 broken machines, and false refinery/fabrication flags'
    );

    // Sparse / legacy save compatibility (omitted tiles, resources, weather, shipLaunch)
    const sparse = { colonyName: 'Legacy Camp', day: 2 } as unknown as GameState;
    const beforeSparse = JSON.stringify(sparse);
    const sparseVm = buildMachineMaintenanceUiViewModel(sparse);
    check(JSON.stringify(sparse) === beforeSparse, 'Sparse/legacy state stays unmutated');
    check(
      sparseVm.components === 0 &&
        sparseVm.chemfuel === 0 &&
        sparseVm.brokenMachines.length === 0 &&
        sparseVm.hasRefinery === false &&
        sparseVm.hasFabrication === false &&
        sparseVm.canCraftChemfuel === false &&
        sparseVm.canFabricateComponent === false,
      'Sparse/legacy save produces safe zeroed maintenance view model with zero crashes'
    );

    // Add powered Refinery + Fabrication Bench + broken Turret
    placeStructure(fresh, 4, 4, 'solar_panel');
    placeStructure(fresh, 5, 4, 'solar_panel');
    placeStructure(fresh, 6, 4, 'solar_panel');
    placeStructure(fresh, 14, 14, 'biofuel_refinery');
    placeStructure(fresh, 16, 14, 'fabrication_bench');
    placeStructure(fresh, 18, 14, 'turret');
    check(triggerMachineBreakdown(fresh, 18, 14) === true, 'Turret breaks down for overview card test');

    const activeVm = buildMachineMaintenanceUiViewModel(fresh);
    check(
      activeVm.hasRefinery === true &&
        activeVm.hasFabrication === true &&
        activeVm.canCraftChemfuel === true &&
        activeVm.canFabricateComponent === true &&
        activeVm.brokenMachines.length === 1 &&
        activeVm.brokenMachines[0].x === 18 &&
        activeVm.brokenMachines[0].y === 14 &&
        activeVm.brokenMachines[0].type === 'turret' &&
        activeVm.brokenMachines[0].name === STRUCTURES.turret.name &&
        activeVm.brokenMachines[0].canRepair === true,
      'Overview maintenance view model surfaces broken turret + active Refinery & Fabrication Bench controls'
    );
    check(
      !RAW_INTERNAL_ID_RE.test(activeVm.brokenMachines.map((b) => b.name).join(' ')) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(activeVm.brokenMachines.map((b) => b.name).join(' ')),
      'Broken machine display names are 100% clean English with zero raw IDs'
    );

    // 1-tap repair from Overview card spends 1 Component and clears brokenMachines list
    check(repairBrokenMachine(fresh, 18, 14) === true && fresh.resources.component === 4, 'Overview 1-tap repair deducts 1 real Component');
    const afterRepairVm = buildMachineMaintenanceUiViewModel(fresh);
    check(afterRepairVm.brokenMachines.length === 0 && afterRepairVm.components === 4, 'Repaired machine disappears cleanly from brokenMachines list');

    // Solar flare blocks both Refine Chemfuel and Fabricate Component cleanly
    fresh.weather = { type: 'solar_flare', endsAt: 1e7 };
    const flareVm = buildMachineMaintenanceUiViewModel(fresh);
    check(
      flareVm.hasRefinery === true &&
        flareVm.hasFabrication === true &&
        flareVm.canCraftChemfuel === false &&
        flareVm.canFabricateComponent === false,
      'Solar flare disables both Refine Chemfuel and Fabricate Component cleanly'
    );
  }

  // =========================================================================
  // 5. Static UI Contract: >= 44px Buttons, disabled:text-slate-400, 390px Fit,
  //    100% English & Entry JS Bundle <= 285 kB
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const tileCardSrc = fs.readFileSync(path.join(root, 'src', 'components', 'TileContextCard.tsx'), 'utf8');
    const tradeModalSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ResearchTradeModal.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');

    // App.tsx wiring checks (all 10 machines + brokenDown + onMutate)
    for (const st of [
      'stonecutter',
      'machining_table',
      'tool_cabinet',
      'multi_analyzer',
      'butcher_table',
      'nutrient_paste',
      'brewery',
      'hydroponics_basin',
      'biofuel_refinery',
      'fabrication_bench',
    ]) {
      check(appSrc.includes(`'${st}'`), `App.tsx TILE_CONTEXT_STRUCTURES includes '${st}'`);
    }
    check(
      appSrc.includes('inspectedTile.structure.brokenDown === true') &&
        appSrc.includes('<TileContextCard') &&
        appSrc.includes('onMutate={forceUiSync}'),
      'App.tsx opens TileContextCard on brokenDown structures and syncs state via onMutate'
    );

    // TileContextCard.tsx machine UI & button checks
    check(
      tileCardSrc.includes('data-testid="tile-context-repair-machine-btn"') &&
        tileCardSrc.includes('data-testid="tile-context-link-bonus"') &&
        tileCardSrc.includes('repairBrokenMachine(') &&
        tileCardSrc.includes('dispenseNutrientPasteMeal(') &&
        tileCardSrc.includes('brewFrontierAleAtBrewery(') &&
        tileCardSrc.includes('craftChemfuelAtRefinery(') &&
        tileCardSrc.includes('fabricateComponentAtBench('),
      'TileContextCard.tsx wires 1-tap repair & all 4 paid machine actions'
    );
    const tileButtons = extractJsxButtonOpenTags(tileCardSrc);
    check(tileButtons.length >= 7, `TileContextCard buttons audited (${tileButtons.length})`);
    for (let i = 0; i < tileButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tileButtons[i]),
        `TileContextCard button #${i + 1} enforces >= 44px tap height`
      );
      if (tileButtons[i].includes('disabled=')) {
        check(
          tileButtons[i].includes('disabled:text-slate-400'),
          `TileContextCard disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    // ResearchTradeModal.tsx machine-maintenance-card checks
    const cardStart = tradeModalSrc.indexOf('data-testid="machine-maintenance-card"');
    const depotStart = tradeModalSrc.indexOf('data-testid="indoor-depot-ledger-card"');
    check(
      cardStart > 0 && depotStart > cardStart,
      'ResearchTradeModal renders machine-maintenance-card cleanly inside Overview tab'
    );
    const cardBlock = tradeModalSrc.slice(cardStart, depotStart);
    check(
      cardBlock.includes('Industrial Machines &amp; Components') &&
        cardBlock.includes('data-testid="machine-stock-components"') &&
        cardBlock.includes('data-testid="machine-stock-chemfuel"') &&
        cardBlock.includes('data-testid="machine-refine-chemfuel-btn"') &&
        cardBlock.includes('data-testid="machine-fabricate-component-btn"') &&
        cardBlock.includes('Repair (1 Comp)') &&
        cardBlock.includes('grid-cols-2') &&
        cardBlock.includes('flex-wrap') &&
        cardBlock.includes('min-w-0'),
      'machine-maintenance-card enforces 390px-safe responsive grid, wrapping, and required controls'
    );

    const cardButtons = extractJsxButtonOpenTags(cardBlock);
    check(cardButtons.length === 3, `machine-maintenance-card has 3 interactive action buttons (got ${cardButtons.length})`);
    for (let i = 0; i < cardButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(cardButtons[i]) &&
          cardButtons[i].includes('disabled:text-slate-400'),
        `machine-maintenance-card button #${i + 1} enforces >= 44px tap target & disabled:text-slate-400`
      );
    }

    // 100% English across all 3 owned UI files
    for (const [label, src] of [
      ['src/components/TileContextCard.tsx', tileCardSrc],
      ['src/components/ResearchTradeModal.tsx', tradeModalSrc],
      ['src/App.tsx', appSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);
    }

    // Strict <= 285 kB entry JS bundle check
    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 285, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 285 kB`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 27 Track 2 verified: 1-tap TileContextCard machine inspection across all 10 Wave 26/27 machines & broken electric machines (live Tool Cabinet & Multi-Analyzer links, 1-Component breakdown repair, paid Paste/Brewery/Refinery/Fabrication actions with strict zero mutation), Overview Industrial Machines & Components card (buildMachineMaintenanceUiViewModel), >=44px tap targets, disabled:text-slate-400, 390px zero-overflow, 100% English & <=285 kB entry JS.',
  };
}

export const runAllTests = runWave27MachineRepairUiTests;
