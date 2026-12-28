import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTileContextViewModel,
  type PowerTileContextViewModel,
} from '../src/components/TileContextCard';
import {
  buildPowerGridUiViewModel,
} from '../src/components/ResearchTradeModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import {
  getColonyPowerBreakdown,
  getSteamGeysers,
  getWatermillOutput,
  getWindTurbineOutput,
  grantVanometricPowerCell,
  installVanometricCell,
  isColonyLoadShedActive,
  refuelPowerGenerator,
  repairBrokenMachine,
  togglePowerSwitch,
  triggerMachineBreakdown,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, StructureType } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_INTERNAL_ID_RE =
  /\b(wood_generator|chemfuel_generator|wind_turbine|watermill_generator|geothermal_generator|vanometric_cell|power_switch|solar_panel|electric_smelter|deep_drill|biofuel_refinery|fabrication_bench|sun_lamp|col_[a-z0-9_]+|pawn_[a-z0-9_]+)\b/;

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

function makeTestColony(seed = 290201): GameState {
  const s = runWithClock({ rng: seed, sequence: 29, remainder: 0 }, () =>
    createInitialGameState(
      'Volt Ridge',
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
  s.day = 10;
  s.hour = 12;
  s.gameTime = 2400;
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
    p.x = 24.5 + i;
    p.y = 24.5;
    p.hp = p.maxHp;
    p.mood = 75;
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
    wood: 120,
    steel: 240,
    stone: 100,
    raw_food: 50,
    meal: 14,
    medicine: 8,
    silver: 220,
    component: 10,
    chemfuel: 20,
  });
  s.research.unlocked.electricity = true;
  s.batteryCharge = 420;
  markGridDirty(s);
  return s;
}

function placeStructure(
  s: GameState,
  x: number,
  y: number,
  type: StructureType,
  opts?: { hp?: number; fuelLevel?: number; switchOff?: boolean }
) {
  const maxHp = STRUCTURES[type].maxHp;
  const tile = s.tiles[y][x];
  tile.terrain = 'grass';
  tile.natural = 'none';
  tile.blueprint = null;
  tile.designation = 'none';
  tile.fire = 0;
  tile.structure = {
    type,
    hp: opts?.hp ?? maxHp,
    maxHp,
    ...(opts?.fuelLevel !== undefined ? { fuelLevel: opts.fuelLevel } : {}),
    ...(opts?.switchOff !== undefined ? { switchOff: opts.switchOff } : {}),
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

export async function runWave29PowerGridUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave29PowerGridUi] Assertion failed: ${msg}`);
  };

  const root = resolveProjectRoot();
  let measuredEntryKb = 0;

  // =========================================================================
  // 1. All 9 Power Structures in buildTileContextViewModel + Zero Mutation
  // =========================================================================
  {
    const s = makeTestColony(290201);
    const geysers = getSteamGeysers(s);
    check(geysers.length === 3, `Map exposes 3 deterministic Steam Geysers (got ${geysers.length})`);

    // Place river water tile at (6, 20) for Watermill Generator at (7, 20)
    s.tiles[20][6].terrain = 'water';

    // Place all 9 power structures cleanly separated so Wind Turbine (15, 6) has 100% clearance
    placeStructure(s, 5, 5, 'wood_generator', { fuelLevel: 0.65 });
    placeStructure(s, 5, 8, 'chemfuel_generator', { fuelLevel: 0.8 });
    placeStructure(s, 15, 6, 'wind_turbine');
    placeStructure(s, 7, 20, 'watermill_generator');
    placeStructure(s, geysers[0].x, geysers[0].y, 'geothermal_generator');
    grantVanometricPowerCell(s, 'Ancient Spire Quest');
    const vanoInstall = installVanometricCell(s, 8, 12);
    check(vanoInstall.ok && vanoInstall.remaining === 0, 'Installed earned Vanometric Power Cell cleanly');
    placeStructure(s, 12, 12, 'power_switch', { switchOff: false });
    placeStructure(s, 5, 12, 'solar_panel');
    placeStructure(s, 5, 15, 'battery');

    const beforeSnap = JSON.stringify(s);

    const woodVm = buildTileContextViewModel(s, 5, 5) as PowerTileContextViewModel;
    const chemVm = buildTileContextViewModel(s, 5, 8) as PowerTileContextViewModel;
    const windVm = buildTileContextViewModel(s, 15, 6) as PowerTileContextViewModel;
    const waterVm = buildTileContextViewModel(s, 7, 20) as PowerTileContextViewModel;
    const geoVm = buildTileContextViewModel(s, geysers[0].x, geysers[0].y) as PowerTileContextViewModel;
    const vanoVm = buildTileContextViewModel(s, 8, 12) as PowerTileContextViewModel;
    const switchVm = buildTileContextViewModel(s, 12, 12) as PowerTileContextViewModel;
    const solarVm = buildTileContextViewModel(s, 5, 12) as PowerTileContextViewModel;
    const battVm = buildTileContextViewModel(s, 5, 15) as PowerTileContextViewModel;

    check(
      JSON.stringify(s) === beforeSnap,
      'buildTileContextViewModel performs strictly ZERO mutation across all 9 power structures'
    );

    check(
      woodVm?.kind === 'power' &&
        woodVm.title === 'Wood-Fired Generator' &&
        woodVm.liveWatts === 1000 &&
        woodVm.wattageLabel === '+1,000W' &&
        woodVm.statusBadge === 'Generating' &&
        woodVm.hp === STRUCTURES.wood_generator.maxHp &&
        woodVm.fuel?.fuelPct === 65 &&
        woodVm.fuel?.fuelResource === 'wood' &&
        woodVm.fuel?.refuelLabel === 'Refuel Generator' &&
        woodVm.fuel?.canRefuel === true,
      'Wood-Fired Generator inspector shows +1,000W, Generating badge, 65% fuel bar, and enabled Refuel Generator'
    );

    check(
      chemVm?.kind === 'power' &&
        chemVm.title === 'Chemfuel Generator' &&
        chemVm.liveWatts === 1000 &&
        chemVm.wattageLabel === '+1,000W' &&
        chemVm.statusBadge === 'Generating' &&
        chemVm.fuel?.fuelPct === 80 &&
        chemVm.fuel?.fuelResource === 'chemfuel' &&
        chemVm.fuel?.canRefuel === true,
      'Chemfuel Generator inspector shows +1,000W, Generating badge, 80% fuel bar, and enabled Refuel Generator'
    );

    const expectedWind = getWindTurbineOutput(s, 15, 6);
    check(
      windVm?.kind === 'power' &&
        windVm.title === 'Wind Turbine' &&
        windVm.liveWatts === expectedWind.watts &&
        windVm.liveWatts > 0 &&
        windVm.statusBadge === 'Generating' &&
        windVm.wind?.clearancePct === 100 &&
        windVm.wind?.clearanceLabel === 'Clearance: 100%' &&
        windVm.wind?.obstructions === 0 &&
        windVm.wind?.obstructionWarning === null,
      'Clear Wind Turbine inspector shows live W, Clearance: 100%, and zero obstruction warning'
    );

    const expectedWater = getWatermillOutput(s, 7, 20);
    check(
      waterVm?.kind === 'power' &&
        waterVm.title === 'Watermill Generator' &&
        waterVm.liveWatts === expectedWater.watts &&
        waterVm.liveWatts === 1100 &&
        waterVm.wattageLabel === '+1,100W' &&
        waterVm.statusBadge === 'Generating' &&
        waterVm.watermill?.overlapCount === 0 &&
        waterVm.watermill?.overlapWarning === null,
      'Unobstructed riverbank Watermill Generator shows +1,100W and zero overlap warning'
    );

    check(
      geoVm?.kind === 'power' &&
        geoVm.title === 'Geothermal Generator' &&
        geoVm.liveWatts === 3600 &&
        geoVm.wattageLabel === '+3,600W' &&
        geoVm.statusBadge === 'Generating' &&
        geoVm.specialtyBadge === '3,600W Steady (Day & Night)',
      'Geothermal Generator shows +3,600W, Generating badge, and 3,600W Steady (Day & Night) badge'
    );

    check(
      vanoVm?.kind === 'power' &&
        vanoVm.title === 'Vanometric Power Cell' &&
        vanoVm.liveWatts === 1000 &&
        vanoVm.wattageLabel === '+1,000W' &&
        vanoVm.statusBadge === 'Generating' &&
        vanoVm.breakable === false &&
        vanoVm.specialtyBadge === '1,000W Archotech Relic · Never Breaks',
      'Vanometric Power Cell shows +1,000W and 1,000W Archotech Relic · Never Breaks badge'
    );

    check(
      switchVm?.kind === 'power' &&
        switchVm.title === 'Power Switch' &&
        switchVm.statusBadge === 'Load Shed OFF' &&
        switchVm.powerSwitch?.switchOff === false &&
        switchVm.powerSwitch?.canToggle === true &&
        switchVm.powerSwitch?.toggleLabel === 'Flip Switch: Load Shedding ON' &&
        Boolean(switchVm.powerSwitch?.explanation.includes('defenses')) &&
        Boolean(switchVm.powerSwitch?.explanation.includes('kitchen')),
      'Power Switch shows Load Shed OFF, Flip Switch: Load Shedding ON button, and load-shedding explanation'
    );

    check(
      solarVm?.kind === 'power' &&
        solarVm.title === 'Solar Panel' &&
        solarVm.liveWatts === 420 &&
        solarVm.wattageLabel === '+420W' &&
        solarVm.statusBadge === 'Generating',
      'Daytime Solar Panel inspector shows +420W and Generating badge'
    );

    check(
      battVm?.kind === 'power' &&
        battVm.title === 'Power Battery' &&
        battVm.battery?.storedWh === 420 &&
        battVm.battery?.maxWh === 600 &&
        battVm.battery?.chargePct === 70 &&
        battVm.wattageLabel === '+320W Reserve',
      'Power Battery inspector shows live stored Wh, charge %, and +320W Reserve'
    );

    // Zero raw internal IDs & 100% English across all 9 view models
    for (const vm of [woodVm, chemVm, windVm, waterVm, geoVm, vanoVm, switchVm, solarVm, battVm]) {
      const text = [
        vm.title,
        vm.description,
        vm.wattageLabel,
        vm.statusBadge,
        vm.specialtyBadge ?? '',
        vm.fuel?.burnRateLabel ?? '',
        vm.fuel?.refuelLabel ?? '',
        vm.fuel?.refuelDisabledReason ?? '',
        vm.wind?.clearanceLabel ?? '',
        vm.wind?.obstructionWarning ?? '',
        vm.watermill?.overlapWarning ?? '',
        vm.powerSwitch?.toggleLabel ?? '',
        vm.powerSwitch?.explanation ?? '',
      ].join(' ');
      check(!RAW_INTERNAL_ID_RE.test(text), `${vm.structureType} inspector copy has zero raw snake_case IDs`);
      check(!FORBIDDEN_NON_ENGLISH_UI.test(text), `${vm.structureType} inspector copy is 100% English`);
    }

    // Nighttime parity: Solar Panel switches to Night Standby (0W) while Geothermal/Vanometric stay Generating
    s.hour = 22;
    const nightSolar = buildTileContextViewModel(s, 5, 12) as PowerTileContextViewModel;
    const nightGeo = buildTileContextViewModel(s, geysers[0].x, geysers[0].y) as PowerTileContextViewModel;
    const nightVano = buildTileContextViewModel(s, 8, 12) as PowerTileContextViewModel;
    check(
      nightSolar.statusBadge === 'Night Standby' && nightSolar.liveWatts === 0,
      'Solar Panel reports Night Standby (0W) at hour 22'
    );
    check(
      nightGeo.statusBadge === 'Generating' &&
        nightGeo.liveWatts === 3600 &&
        nightVano.statusBadge === 'Generating' &&
        nightVano.liveWatts === 1000,
      'Geothermal (+3,600W) and Vanometric (+1,000W) stay Generating at night'
    );
    s.hour = 12;

    // Solar Flare outage badge on generators
    s.weather = { type: 'solar_flare', endsAt: 1e7 };
    const flareGeo = buildTileContextViewModel(s, geysers[0].x, geysers[0].y) as PowerTileContextViewModel;
    const flareWind = buildTileContextViewModel(s, 15, 6) as PowerTileContextViewModel;
    check(
      flareGeo.statusBadge === 'Solar Flare' &&
        flareGeo.liveWatts === 0 &&
        flareWind.statusBadge === 'Solar Flare' &&
        flareWind.liveWatts === 0,
      'Solar Flare marks generators Solar Flare with 0W output'
    );
    s.weather = { type: 'clear', endsAt: 1e7 };
  }

  // =========================================================================
  // 2. Out-of-Fuel, Paid Refuel Debits, Obstructed Wind, Overlapping Watermill,
  //    Broken-Down Generators & Power Switch Toggle
  // =========================================================================
  {
    const s = makeTestColony(290202);
    const geysers = getSteamGeysers(s);
    s.tiles[20][6].terrain = 'water';

    placeStructure(s, 5, 5, 'wood_generator', { fuelLevel: 0 });
    placeStructure(s, 5, 8, 'chemfuel_generator', { fuelLevel: 0 });
    placeStructure(s, 15, 6, 'wind_turbine');
    placeStructure(s, 7, 20, 'watermill_generator');
    placeStructure(s, geysers[0].x, geysers[0].y, 'geothermal_generator');
    placeStructure(s, 12, 12, 'power_switch', { switchOff: false });
    placeStructure(s, 14, 14, 'electric_smelter');
    placeStructure(s, 16, 14, 'deep_drill');
    placeStructure(s, 18, 14, 'turret');

    // 2a. Out-of-Fuel & insufficient fuel disabled reasons
    s.resources.wood = 2;
    s.resources.chemfuel = 0;
    const dryWoodLowVm = buildTileContextViewModel(s, 5, 5) as PowerTileContextViewModel;
    const dryChemLowVm = buildTileContextViewModel(s, 5, 8) as PowerTileContextViewModel;
    check(
      dryWoodLowVm.statusBadge === 'Out of Fuel' &&
        dryWoodLowVm.liveWatts === 0 &&
        dryWoodLowVm.fuel?.fuelPct === 0 &&
        dryWoodLowVm.fuel?.canRefuel === false &&
        Boolean(dryWoodLowVm.fuel?.refuelDisabledReason?.includes('Wood')),
      'Dry Wood-Fired Generator with 2 Wood shows Out of Fuel and disables Refuel Generator with Wood reason'
    );
    check(
      dryChemLowVm.statusBadge === 'Out of Fuel' &&
        dryChemLowVm.liveWatts === 0 &&
        dryChemLowVm.fuel?.fuelPct === 0 &&
        dryChemLowVm.fuel?.canRefuel === false &&
        Boolean(dryChemLowVm.fuel?.refuelDisabledReason?.includes('Chemfuel')),
      'Dry Chemfuel Generator with 0 Chemfuel shows Out of Fuel and disables Refuel Generator with Chemfuel reason'
    );
    check(
      refuelPowerGenerator(s, 5, 5).ok === false && s.resources.wood === 2,
      'refuelPowerGenerator refuses Wood-Fired Generator refuel when wood < 4 (zero freebies)'
    );
    check(
      refuelPowerGenerator(s, 5, 8).ok === false && s.resources.chemfuel === 0,
      'refuelPowerGenerator refuses Chemfuel Generator refuel when chemfuel < 1 (zero freebies)'
    );

    // 2b. Real paid Refuel debits & >= 98% full-tank guard
    s.resources.wood = 40;
    s.resources.chemfuel = 10;
    const refuelWoodRes = refuelPowerGenerator(s, 5, 5);
    check(
      refuelWoodRes.ok &&
        refuelWoodRes.resourceSpent === 'wood' &&
        refuelWoodRes.amountSpent === 22 &&
        s.resources.wood === 18 &&
        s.tiles[5][5].structure?.fuelLevel === 1,
      'Paid Wood-Fired Generator refuel deducts exact 22 Wood and fills tank to 100%'
    );
    const fullWoodVm = buildTileContextViewModel(s, 5, 5) as PowerTileContextViewModel;
    check(
      fullWoodVm.statusBadge === 'Generating' &&
        fullWoodVm.liveWatts === 1000 &&
        fullWoodVm.fuel?.fuelPct === 100 &&
        fullWoodVm.fuel?.canRefuel === false &&
        Boolean(fullWoodVm.fuel?.refuelDisabledReason?.includes('98%')),
      'Full Wood-Fired Generator switches to Generating (+1,000W) and disables refuel when fuel >= 98%'
    );

    const refuelChemRes = refuelPowerGenerator(s, 5, 8);
    check(
      refuelChemRes.ok &&
        refuelChemRes.resourceSpent === 'chemfuel' &&
        refuelChemRes.amountSpent === 5 &&
        s.resources.chemfuel === 5 &&
        s.tiles[8][5].structure?.fuelLevel === 1,
      'Paid Chemfuel Generator refuel deducts exact 5 Chemfuel and fills tank to 100%'
    );
    const fullChemVm = buildTileContextViewModel(s, 5, 8) as PowerTileContextViewModel;
    check(
      fullChemVm.statusBadge === 'Generating' &&
        fullChemVm.liveWatts === 1000 &&
        fullChemVm.fuel?.canRefuel === false,
      'Full Chemfuel Generator switches to Generating (+1,000W) and disables refuel when >= 98%'
    );

    // 2c. Obstructed Wind Turbine warning & clearance drop
    const clearWindWatts = (buildTileContextViewModel(s, 15, 6) as PowerTileContextViewModel).liveWatts;
    s.tiles[6][13].natural = 'tree';
    s.tiles[6][17].structure = { type: 'wood_wall', hp: 100, maxHp: 100 };
    markGridDirty(s);
    const obsWindVm = buildTileContextViewModel(s, 15, 6) as PowerTileContextViewModel;
    check(
      obsWindVm.wind !== null &&
        obsWindVm.wind.obstructions === 2 &&
        obsWindVm.wind.clearancePct === 70 &&
        obsWindVm.wind.clearanceLabel === 'Clearance: 70%' &&
        obsWindVm.wind.obstructionWarning === 'Clear trees/walls in front/back for 2,300W peak' &&
        obsWindVm.liveWatts < clearWindWatts,
      'Obstructed Wind Turbine reports Clearance: 70%, exact obstruction warning, and reduced wattage'
    );

    // 2d. Overlapping Watermill warning & output drop
    placeStructure(s, 8, 20, 'watermill_generator');
    const overlapWaterVm = buildTileContextViewModel(s, 7, 20) as PowerTileContextViewModel;
    check(
      overlapWaterVm.watermill !== null &&
        overlapWaterVm.watermill.overlapCount === 1 &&
        overlapWaterVm.watermill.efficiencyPct === 67 &&
        overlapWaterVm.liveWatts === Math.round(1100 * 0.67) &&
        Boolean(overlapWaterVm.watermill.overlapWarning?.includes('overlap')),
      'Overlapping Watermill Generator reports overlapCount=1, river overlap warning, and -33% output'
    );

    // 2e. Power Switch toggle -> Load Shedding ON drops industrial demand while keeping turret powered
    const demandBeforeShed = getColonyPowerBreakdown(s).demandW;
    const toggleOn = togglePowerSwitch(s, 12, 12);
    check(
      toggleOn.ok && toggleOn.switchOff === true && toggleOn.loadShedActive === true && isColonyLoadShedActive(s) === true,
      'togglePowerSwitch activates Colony Load Shedding'
    );
    const demandAfterShed = getColonyPowerBreakdown(s).demandW;
    check(
      demandAfterShed < demandBeforeShed && demandAfterShed === 150,
      `Load Shedding sheds smelter+drill to 0W while keeping 150W turret load (${demandBeforeShed}W -> ${demandAfterShed}W)`
    );
    const switchOnVm = buildTileContextViewModel(s, 12, 12) as PowerTileContextViewModel;
    check(
      switchOnVm.statusBadge === 'Load Shed ON' &&
        switchOnVm.powerSwitch?.switchOff === true &&
        switchOnVm.powerSwitch?.toggleLabel === 'Flip Switch: Load Shedding OFF',
      'Flipped Power Switch inspector shows Load Shed ON and Flip Switch: Load Shedding OFF'
    );
    const toggleOff = togglePowerSwitch(s, 12, 12);
    check(
      toggleOff.ok && toggleOff.switchOff === false && toggleOff.loadShedActive === false,
      'Second togglePowerSwitch restores full industrial grid'
    );

    // 2f. Broken-down generators -> 1-tap Repair Machine (1 Component) + Vanometric/Switch immunity
    grantVanometricPowerCell(s, 'Relic Check');
    installVanometricCell(s, 20, 12);
    check(triggerMachineBreakdown(s, 20, 12) === false, 'Vanometric Power Cell never breaks down');
    check(triggerMachineBreakdown(s, 12, 12) === false, 'Power Switch never breaks down');

    const breakableCoords: Array<[number, number, string]> = [
      [5, 5, 'wood_generator'],
      [5, 8, 'chemfuel_generator'],
      [15, 6, 'wind_turbine'],
      [7, 20, 'watermill_generator'],
      [geysers[0].x, geysers[0].y, 'geothermal_generator'],
    ];
    for (const [bx, by, label] of breakableCoords) {
      check(triggerMachineBreakdown(s, bx, by) === true, `${label} can break down`);
      s.resources.component = 0;
      const zeroCompVm = buildTileContextViewModel(s, bx, by) as PowerTileContextViewModel;
      check(
        zeroCompVm.brokenDown === true &&
          zeroCompVm.statusBadge === 'Broken Down' &&
          zeroCompVm.liveWatts === 0 &&
          zeroCompVm.repairLabel === 'Repair Machine (1 Component)' &&
          zeroCompVm.canRepair === false &&
          zeroCompVm.repairDisabledReason === 'Need 1 Component',
        `Broken ${label} with 0 Components shows Broken Down, 0W, and disabled Repair Machine (1 Component)`
      );
      s.resources.component = 2;
      const readyCompVm = buildTileContextViewModel(s, bx, by) as PowerTileContextViewModel;
      check(readyCompVm.canRepair === true, `Broken ${label} enables repair when Components >= 1`);
      check(
        repairBrokenMachine(s, bx, by) === true && s.resources.component === 1,
        `Repairing ${label} spends exact 1 Component`
      );
      const fixedVm = buildTileContextViewModel(s, bx, by) as PowerTileContextViewModel;
      check(
        fixedVm.brokenDown === false && fixedVm.statusBadge === 'Generating' && fixedVm.liveWatts > 0,
        `Repaired ${label} immediately resumes Generating`
      );
    }

    // 2g. Sparse / Legacy save safety in buildTileContextViewModel
    const emptyLegacy = { colonyName: 'Old Save', day: 2 } as unknown as GameState;
    const beforeEmptyLegacy = JSON.stringify(emptyLegacy);
    check(buildTileContextViewModel(emptyLegacy, 0, 0) === null, 'Empty sparse legacy save safely returns null');
    check(JSON.stringify(emptyLegacy) === beforeEmptyLegacy, 'Empty sparse legacy save remains unmutated');

    const minimalGrid = {
      width: 2,
      height: 2,
      tiles: [
        [{ x: 0, y: 0, structure: { type: 'wood_generator' } }, { x: 1, y: 0, structure: { type: 'battery' } }],
        [{ x: 0, y: 1, structure: null }, { x: 1, y: 1, structure: null }],
      ],
    } as unknown as GameState;
    const beforeMinGrid = JSON.stringify(minimalGrid);
    const sparseWoodVm = buildTileContextViewModel(minimalGrid, 0, 0) as PowerTileContextViewModel;
    const sparseBattVm = buildTileContextViewModel(minimalGrid, 1, 0) as PowerTileContextViewModel;
    check(JSON.stringify(minimalGrid) === beforeMinGrid, 'Minimal sparse power tile grid stays strictly unmutated');
    check(
      sparseWoodVm?.kind === 'power' &&
        sparseWoodVm.title === 'Wood-Fired Generator' &&
        sparseWoodVm.fuel?.fuelPct === 50 &&
        sparseBattVm?.kind === 'power' &&
        sparseBattVm.title === 'Power Battery',
      'Sparse power tiles without weather/pawns/resources resolve cleanly without throwing'
    );
  }

  // =========================================================================
  // 3. buildPowerGridUiViewModel (Fresh, Sparse/Legacy, Populated, Refuel, Switch, Flare)
  // =========================================================================
  {
    const fresh = makeTestColony(290203);
    const beforeFresh = JSON.stringify(fresh);
    const freshVm = buildPowerGridUiViewModel(fresh);
    check(JSON.stringify(fresh) === beforeFresh, 'buildPowerGridUiViewModel performs ZERO mutation on fresh colony');
    check(
      freshVm.totalGeneratedW === 0 &&
        freshVm.geysersTotal === 3 &&
        freshVm.geysersTapped === 0 &&
        freshVm.geyserLabel === '0/3 Tapped' &&
        freshVm.loadShedActive === false &&
        freshVm.dryGenerators.length === 0 &&
        freshVm.switches.length === 0,
      'Fresh colony reports 0W generation, 0/3 Tapped geysers, empty dryGenerators & switches'
    );

    // Sparse / legacy save safety
    const sparse = { colonyName: 'Legacy Outpost', day: 3 } as unknown as GameState;
    const beforeSparse = JSON.stringify(sparse);
    const sparseVm = buildPowerGridUiViewModel(sparse);
    check(JSON.stringify(sparse) === beforeSparse, 'buildPowerGridUiViewModel performs ZERO mutation on sparse legacy save');
    check(
      sparseVm.solarW === 0 &&
        sparseVm.woodGenW === 0 &&
        sparseVm.chemfuelGenW === 0 &&
        sparseVm.windW === 0 &&
        sparseVm.watermillW === 0 &&
        sparseVm.geothermalW === 0 &&
        sparseVm.vanometricW === 0 &&
        sparseVm.totalGeneratedW === 0 &&
        sparseVm.demandW === 0 &&
        sparseVm.netW === 0 &&
        sparseVm.storedWh === 0 &&
        sparseVm.maxWh === 0 &&
        sparseVm.loadShedActive === false &&
        sparseVm.geysersTotal === 0 &&
        sparseVm.geysersTapped === 0 &&
        sparseVm.dryGenerators.length === 0 &&
        sparseVm.switches.length === 0,
      'Sparse/legacy save produces safe zeroed buildPowerGridUiViewModel without throwing'
    );

    // Populated grid with every generator type + 2 dry generators + 1 switch + 1 tapped geyser
    const geysers = getSteamGeysers(fresh);
    fresh.tiles[22][6].terrain = 'water';
    placeStructure(fresh, 5, 5, 'solar_panel');
    placeStructure(fresh, 5, 7, 'battery');
    placeStructure(fresh, 5, 9, 'wood_generator', { fuelLevel: 0 });
    placeStructure(fresh, 5, 11, 'chemfuel_generator', { fuelLevel: 0.2 });
    placeStructure(fresh, 16, 6, 'wind_turbine');
    placeStructure(fresh, 7, 22, 'watermill_generator');
    placeStructure(fresh, geysers[0].x, geysers[0].y, 'geothermal_generator');
    grantVanometricPowerCell(fresh, 'Relic');
    installVanometricCell(fresh, 10, 14);
    placeStructure(fresh, 12, 14, 'power_switch', { switchOff: false });
    placeStructure(fresh, 14, 14, 'electric_smelter');

    const beforePop = JSON.stringify(fresh);
    const popVm = buildPowerGridUiViewModel(fresh);
    const engineBd = getColonyPowerBreakdown(fresh);
    check(JSON.stringify(fresh) === beforePop, 'Populated buildPowerGridUiViewModel performs strictly ZERO mutation');

    check(
      popVm.solarW === engineBd.solarW &&
        popVm.solarW === 420 &&
        popVm.woodGenW === 0 &&
        popVm.chemfuelGenW === 1000 &&
        popVm.windW === engineBd.windW &&
        popVm.windW > 0 &&
        popVm.watermillW === 1100 &&
        popVm.geothermalW === 3600 &&
        popVm.vanometricW === 1000 &&
        popVm.totalGeneratedW === engineBd.totalGeneratedW &&
        popVm.demandW === engineBd.demandW &&
        popVm.netW === engineBd.netW &&
        popVm.storedWh === engineBd.storedWh &&
        popVm.maxWh === 600 &&
        popVm.geysersTotal === 3 &&
        popVm.geysersTapped === 1 &&
        popVm.geyserLabel === '1/3 Tapped' &&
        popVm.loadShedActive === false,
      'Populated buildPowerGridUiViewModel matches getColonyPowerBreakdown across all 7 power sources & geysers'
    );

    check(
      popVm.dryGenerators.length === 2 &&
        popVm.dryGenerators[0].type === 'wood_generator' &&
        popVm.dryGenerators[0].name === 'Wood-Fired Generator' &&
        popVm.dryGenerators[0].fuelPct === 0 &&
        popVm.dryGenerators[0].fuelResource === 'wood' &&
        popVm.dryGenerators[0].canRefuel === true &&
        popVm.dryGenerators[1].type === 'chemfuel_generator' &&
        popVm.dryGenerators[1].name === 'Chemfuel Generator' &&
        popVm.dryGenerators[1].fuelPct === 20 &&
        popVm.dryGenerators[1].fuelResource === 'chemfuel' &&
        popVm.dryGenerators[1].canRefuel === true,
      'dryGenerators lists both out-of-fuel (0%) and critically low (20%) generators sorted driest-first'
    );

    check(
      popVm.switches.length === 1 &&
        popVm.switches[0].x === 12 &&
        popVm.switches[0].y === 14 &&
        popVm.switches[0].switchOff === false,
      'switches lists built Power Switch with exact coordinates and switchOff state'
    );

    // 1-tap Refuel from Overview card debits real resources & clears dryGenerators
    const woodBefore = fresh.resources.wood;
    const chemBefore = fresh.resources.chemfuel ?? 0;
    const r1 = refuelPowerGenerator(fresh, popVm.dryGenerators[0].x, popVm.dryGenerators[0].y);
    const r2 = refuelPowerGenerator(fresh, popVm.dryGenerators[1].x, popVm.dryGenerators[1].y);
    check(
      r1.ok &&
        r2.ok &&
        fresh.resources.wood === woodBefore - r1.amountSpent &&
        (fresh.resources.chemfuel ?? 0) === chemBefore - r2.amountSpent,
      'Overview 1-tap Refuel deducts exact real Wood and Chemfuel'
    );

    const afterRefuelVm = buildPowerGridUiViewModel(fresh);
    check(
      afterRefuelVm.dryGenerators.length === 0 &&
        afterRefuelVm.woodGenW === 1000 &&
        afterRefuelVm.chemfuelGenW === 1000,
      'Refueled generators exit dryGenerators and restore +1,000W Wood & Chemfuel generation'
    );

    // 1-tap Flip Breaker updates switches & loadShedActive
    const flipRes = togglePowerSwitch(fresh, popVm.switches[0].x, popVm.switches[0].y);
    check(flipRes.ok && flipRes.switchOff === true, 'Overview 1-tap Flip Breaker flips Power Switch');
    const afterFlipVm = buildPowerGridUiViewModel(fresh);
    check(
      afterFlipVm.loadShedActive === true &&
        afterFlipVm.switches[0].switchOff === true &&
        afterFlipVm.demandW === 0,
      'Flipped Power Switch updates buildPowerGridUiViewModel loadShedActive=true and sheds industrial smelter load'
    );

    // Solar flare zeroes every source cleanly
    fresh.weather = { type: 'solar_flare', endsAt: 1e7 };
    const flareGridVm = buildPowerGridUiViewModel(fresh);
    check(
      flareGridVm.solarFlare === true &&
        flareGridVm.totalGeneratedW === 0 &&
        flareGridVm.sourcePills.length === 0,
      'Solar Flare drops all power sources to 0W in buildPowerGridUiViewModel'
    );

    // Zero raw IDs & 100% English in Overview Power Grid UI text
    const gridCopy = [
      popVm.geyserLabel,
      ...popVm.sourcePills.map((p) => `${p.label} ${p.wattageLabel}`),
      ...popVm.dryGenerators.map((d) => `${d.name} ${d.disabledReason ?? ''}`),
    ].join(' ');
    check(!RAW_INTERNAL_ID_RE.test(gridCopy), 'buildPowerGridUiViewModel display strings contain zero raw snake_case IDs');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(gridCopy), 'buildPowerGridUiViewModel display strings are 100% English');
  }

  // =========================================================================
  // 4. Static UI Contract: >= 44px, disabled:text-slate-400, 390px Fit,
  //    100% English, App.tsx Wiring & dist/assets/index-*.js <= 165 kB
  // =========================================================================
  {
    const tileCardSrc = fs.readFileSync(path.join(root, 'src', 'components', 'TileContextCard.tsx'), 'utf8');
    const tradeModalSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ResearchTradeModal.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');

    const ninePowerTypes = [
      'wood_generator',
      'chemfuel_generator',
      'wind_turbine',
      'watermill_generator',
      'geothermal_generator',
      'vanometric_cell',
      'power_switch',
      'solar_panel',
      'battery',
    ] as const;

    const tileSetStart = appSrc.indexOf('const TILE_CONTEXT_STRUCTURES');
    const tileSetEnd = appSrc.indexOf(']);', tileSetStart);
    check(tileSetStart > 0 && tileSetEnd > tileSetStart, 'App.tsx defines TILE_CONTEXT_STRUCTURES');
    const tileSetBlock = appSrc.slice(tileSetStart, tileSetEnd);
    for (const st of ninePowerTypes) {
      check(tileSetBlock.includes(`'${st}'`), `App.tsx TILE_CONTEXT_STRUCTURES includes '${st}'`);
    }
    check(
      appSrc.includes("def.category === 'power' || def.category === 'special'"),
      'App.tsx Power build tab accepts both power and special categories'
    );

    check(
      tileCardSrc.includes('refuelPowerGenerator(') &&
        tileCardSrc.includes('togglePowerSwitch(') &&
        tileCardSrc.includes('repairBrokenMachine(') &&
        tileCardSrc.includes('getWindTurbineOutput(') &&
        tileCardSrc.includes('getWatermillOutput(') &&
        tileCardSrc.includes('getColonyPowerBreakdown(') &&
        tileCardSrc.includes('data-testid="tile-context-refuel-generator-btn"') &&
        tileCardSrc.includes('data-testid="tile-context-flip-switch-btn"') &&
        tileCardSrc.includes('data-testid="tile-context-wind-obstruction-warning"') &&
        tileCardSrc.includes('data-testid="tile-context-watermill-overlap-warning"') &&
        tileCardSrc.includes('max-w-[min(374px,calc(100vw-16px))]'),
      'TileContextCard.tsx wires all Wave 29 power inspectors, controls, warnings & 390px-safe width'
    );

    const tileButtons = extractJsxButtonOpenTags(tileCardSrc);
    check(tileButtons.length >= 9, `TileContextCard buttons audited (${tileButtons.length})`);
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

    const pgStart = tradeModalSrc.indexOf('const PowerGridBreakdownCard');
    const pgEnd = tradeModalSrc.indexOf('function formatTimer', pgStart);
    check(pgStart > 0 && pgEnd > pgStart, 'ResearchTradeModal defines PowerGridBreakdownCard');
    const pgBlock = tradeModalSrc.slice(pgStart, pgEnd);
    check(
      pgBlock.includes('data-testid="power-grid-breakdown-card"') &&
        pgBlock.includes('Power Grid &amp; Generators') &&
        pgBlock.includes('data-testid="power-grid-geyser-count"') &&
        pgBlock.includes('data-testid="power-grid-load-shed-badge"') &&
        pgBlock.includes('data-testid="power-grid-source-pills"') &&
        pgBlock.includes('data-testid="power-grid-dry-generators"') &&
        pgBlock.includes('data-testid="power-grid-switches"') &&
        pgBlock.includes('Refuel') &&
        pgBlock.includes('Flip Breaker') &&
        pgBlock.includes('grid-cols-2') &&
        pgBlock.includes('flex-wrap') &&
        pgBlock.includes('min-w-0'),
      'PowerGridBreakdownCard renders breakdown pills, geyser count, load shed badge, 1-tap Refuel & Flip Breaker, and 390px-safe layout'
    );

    const pgButtons = extractJsxButtonOpenTags(pgBlock);
    check(pgButtons.length === 2, `PowerGridBreakdownCard has 2 interactive action buttons (got ${pgButtons.length})`);
    for (let i = 0; i < pgButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(pgButtons[i]) &&
          pgButtons[i].includes('disabled:text-slate-400'),
        `PowerGridBreakdownCard button #${i + 1} enforces >= 44px tap target & disabled:text-slate-400`
      );
    }

    check(
      tradeModalSrc.includes('<PowerGridBreakdownCard') &&
        tradeModalSrc.includes('refuelPowerGenerator(state, gen.x, gen.y)') &&
        tradeModalSrc.includes('togglePowerSwitch(state, sw.x, sw.y)'),
      'ResearchTradeModal mounts PowerGridBreakdownCard in Overview tab wired to refuelPowerGenerator & togglePowerSwitch'
    );

    for (const [label, src] of [
      ['src/App.tsx', appSrc],
      ['src/components/TileContextCard.tsx', tileCardSrc],
      ['src/components/ResearchTradeModal.tsx', tradeModalSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);
    }

    // Strict <= 165 kB entry JS bundle diet check
    const assetsDir = path.join(root, 'dist', 'assets');
    check(fs.existsSync(assetsDir), 'dist/assets directory exists after production build');
    const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
    check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
    if (entryChunk) {
      const bytes = fs.statSync(path.join(assetsDir, entryChunk)).size;
      const decimalKb = bytes / 1000;
      const kib = bytes / 1024;
      measuredEntryKb = decimalKb;
      check(
        decimalKb <= 165 && kib <= 165,
        `Entry JS bundle ${entryChunk} (${decimalKb.toFixed(2)} kB / ${kib.toFixed(2)} KiB) stays strictly <= 165 kB`
      );
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 29 Track 2 verified (${assertions} assertions): Entry JS ${measuredEntryKb.toFixed(2)} kB (<= 165 kB budget), 1-tap TileContextCard across all 9 RimWorld power structures (fuel bar & paid Refuel, Wind clearance & obstruction warning, Watermill overlap warning, Geothermal 3,600W Steady, Vanometric Archotech Relic, Power Switch Load Shedding ON/OFF, Solar Panel, Battery Bank & 1-Component Breakdown Repair) + Overview Power Grid & Generators card (buildPowerGridUiViewModel), zero mutation, sparse legacy safe, >=44px tap targets, disabled:text-slate-400, 390px zero-overflow & 100% English.`,
  };
}

export const runAllTests = runWave29PowerGridUiTests;
