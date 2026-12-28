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
  extractDeepDrillVein,
  getColonySculptureBeautyBonus,
  getDeepDrillYieldPerDay,
  getHydroponicsYieldPerDay,
  getWorkshopLinkBonus,
  hasSunLampNear,
  repairBrokenMachine,
  sculptArtAtBench,
  sellSculptureForSilver,
  smeltSlagAtSmelter,
  synthesizeMedicineAtDrugLab,
  triggerMachineBreakdown,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, StructureType } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_INTERNAL_ID_RE =
  /\b(electric_smelter|deep_drill|drug_lab|art_bench|sun_lamp|hydroponics_basin|biofuel_refinery|fabrication_bench|tool_cabinet|col_[a-z0-9_]+|pawn_[a-z0-9_]+|sculpt_d\d+_\d+_\d+)\b/;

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

function makeTestColony(seed = 280201): GameState {
  const s = runWithClock({ rng: seed, sequence: 28, remainder: 0 }, () =>
    createInitialGameState(
      'Foundry Basin',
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
  s.day = 12;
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
    p.x = 20.5 + i;
    p.y = 20.5;
    p.hp = p.maxHp;
    p.mood = 74;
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
    steel: 100,
    stone: 120,
    raw_food: 60,
    meal: 12,
    medicine: 4,
    silver: 180,
    component: 5,
    chemfuel: 10,
  });
  s.research.unlocked.electricity = true;
  s.research.unlocked.stonecutting = true;
  s.research.unlocked.medicine_craft = true;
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

export async function runWave28BundleDietAndMachineUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave28BundleDietAndMachineUi] Assertion failed: ${msg}`);
  };

  const root = resolveProjectRoot();
  let measuredEntryKb = 0;

  // =========================================================================
  // 1. Entry Bundle Diet (dist/assets/index-*.js <= 260 kB + SW precache)
  // =========================================================================
  {
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
    const viteSrc = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');

    const dietLazyComponents = [
      ['TitleDashboard', './components/TitleDashboard'],
      ['KitchenOrders', './components/KitchenOrders'],
      ['CombatOrders', './components/CombatOrders'],
      ['DefenseCard', './components/DefenseCard'],
      ['SaveConflict', './components/SaveConflict'],
      ['MixSettings', './components/MixSettings'],
      ['RescueBanner', './components/RescueBanner'],
      ['CampDecisions', './components/CampDecisions'],
    ] as const;

    for (const [name, modPath] of dietLazyComponents) {
      const escaped = modPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      check(
        new RegExp(`const\\s+${name}\\s*=\\s*lazy\\([\\s\\S]*?import\\('${escaped}'\\)`).test(appSrc),
        `App.tsx lazy-loads ${name} from ${modPath}`
      );
      check(
        !new RegExp(`^import\\s+(?!type\\b)[^;\\n]*from\\s+['"]${escaped}['"]`, 'm').test(appSrc),
        `App.tsx has zero static value import for ${modPath}`
      );
    }

    check(
      viteSrc.includes("'ui-portraits'") &&
        viteSrc.includes('CharacterPortraitSVG.tsx') &&
        viteSrc.includes("'ui-icons'") &&
        viteSrc.includes('BuildIcon.tsx') &&
        viteSrc.includes('rimfront-offline-shell'),
      'vite.config.ts splits ui-portraits & ui-icons manualChunks while preserving offline SW precache'
    );

    const assetsDir = path.join(root, 'dist', 'assets');
    check(fs.existsSync(assetsDir), 'dist/assets directory exists after production build');
    const assetFiles = fs.readdirSync(assetsDir);
    const entryChunk = assetFiles.find((f) => /^index-[^.]+\.js$/.test(f));
    check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
    if (entryChunk) {
      const bytes = fs.statSync(path.join(assetsDir, entryChunk)).size;
      const decimalKb = bytes / 1000;
      const kib = bytes / 1024;
      measuredEntryKb = decimalKb;
      check(
        decimalKb <= 260 && kib <= 260,
        `Entry JS bundle ${entryChunk} (${decimalKb.toFixed(2)} kB / ${kib.toFixed(2)} KiB) is strictly <= 260 kB`
      );
      check(
        decimalKb <= 255,
        `Entry JS bundle ${entryChunk} (${decimalKb.toFixed(2)} kB) achieves <= 255 kB Bundle Diet target`
      );
    }

    for (const prefix of ['ui-portraits-', 'ui-icons-', 'TitleDashboard-', 'CampDecisions-', 'KitchenOrders-']) {
      check(
        assetFiles.some((f) => f.startsWith(prefix) && f.endsWith('.js')),
        `dist/assets emits split JS chunk starting with ${prefix}`
      );
    }

    const builtSwPath = path.join(root, 'dist', 'sw.js');
    check(fs.existsSync(builtSwPath), 'dist/sw.js is emitted');
    const builtSw = fs.readFileSync(builtSwPath, 'utf8');
    check(!builtSw.includes('/* rimfront-assets */ []'), 'dist/sw.js injects compiled precache manifest');
    check(
      entryChunk ? builtSw.includes(`/assets/${entryChunk}`) : false,
      'dist/sw.js precaches entry index-*.js chunk'
    );
    check(
      builtSw.includes('/assets/ui-portraits-') &&
        builtSw.includes('/assets/ui-icons-') &&
        builtSw.includes('/assets/TitleDashboard-'),
      'dist/sw.js precaches split ui-portraits, ui-icons, and TitleDashboard chunks'
    );
  }

  // =========================================================================
  // 2. All 5 Wave 28 Machines in buildTileContextViewModel + Zero Mutation
  // =========================================================================
  {
    const s = makeTestColony(280201);
    // 5 Solar Panels = 2100W daytime power (more than enough for all electric machines)
    for (let i = 0; i < 5; i++) placeStructure(s, 3 + i, 3, 'solar_panel');

    placeStructure(s, 10, 10, 'electric_smelter');
    placeStructure(s, 14, 10, 'deep_drill');
    placeStructure(s, 10, 13, 'drug_lab');
    placeStructure(s, 12, 13, 'art_bench');
    placeStructure(s, 18, 13, 'sun_lamp');
    placeStructure(s, 19, 13, 'hydroponics_basin');
    // Two Tool Cabinets within 5 tiles of smelter, drug_lab, art_bench (+24% Work)
    placeStructure(s, 11, 11, 'tool_cabinet');
    placeStructure(s, 11, 12, 'tool_cabinet');

    const beforeSnap = JSON.stringify(s);

    const smelterVm = buildTileContextViewModel(s, 10, 10) as MachineTileContextViewModel;
    const drillVm = buildTileContextViewModel(s, 14, 10) as MachineTileContextViewModel;
    const drugVm = buildTileContextViewModel(s, 10, 13) as MachineTileContextViewModel;
    const artVm = buildTileContextViewModel(s, 12, 13) as MachineTileContextViewModel;
    const lampVm = buildTileContextViewModel(s, 18, 13) as MachineTileContextViewModel;
    const hydroVm = buildTileContextViewModel(s, 19, 13) as MachineTileContextViewModel;

    check(JSON.stringify(s) === beforeSnap, 'buildTileContextViewModel performs strictly ZERO state mutation');

    check(
      smelterVm?.kind === 'machine' &&
        smelterVm.title === 'Electric Smelter' &&
        smelterVm.electric === true &&
        smelterVm.powerTag === 'Electric (175W)' &&
        smelterVm.statusBadge === 'Powered' &&
        smelterVm.toolCabinetCount === 2 &&
        smelterVm.workSpeedBonusPct === 24 &&
        smelterVm.linkBonusLabel === 'Tool Cabinets: 2/2 (+24% Work)' &&
        smelterVm.machineAction?.kind === 'smelt_slag' &&
        smelterVm.machineAction.label === 'Smelt Slag (+8 Steel)' &&
        smelterVm.machineAction.costLabel === '14 Stone, 4 Wood' &&
        smelterVm.machineAction.canRun === true,
      'Electric Smelter inspector surfaces 175W, Powered badge, +24% Tool Cabinets link, and Smelt Slag action'
    );

    const expectedDrillYield = getDeepDrillYieldPerDay(s);
    check(
      drillVm?.kind === 'machine' &&
        drillVm.title === 'Deep Drill' &&
        drillVm.electric === true &&
        drillVm.powerTag === 'Electric (200W)' &&
        drillVm.statusBadge === 'Powered' &&
        drillVm.deepDrillYieldPerDay?.steelPerDay === expectedDrillYield.steelPerDay &&
        drillVm.deepDrillYieldPerDay?.stonePerDay === expectedDrillYield.stonePerDay &&
        drillVm.deepDrillYieldPerDay?.activeCount === 1 &&
        drillVm.machineAction?.kind === 'extract_deep_vein' &&
        drillVm.machineAction.label === 'Extract Deep Vein (+4 Steel, +3 Stone)' &&
        drillVm.machineAction.canRun === true,
      'Deep Drill inspector surfaces 200W, daily passive yield, and Extract Deep Vein action'
    );

    const drugLink = getWorkshopLinkBonus(s, 10, 13);
    check(
      drugVm?.kind === 'machine' &&
        drugVm.title === 'Drug Lab' &&
        drugVm.electric === false &&
        drugVm.powerTag === '0W Non-Electric' &&
        drugVm.statusBadge === 'Operational' &&
        drugVm.toolCabinetCount === drugLink.toolCabinetCount &&
        drugVm.workSpeedBonusPct === 24 &&
        drugVm.machineAction?.kind === 'synthesize_medicine' &&
        drugVm.machineAction.label === 'Synthesize Medicine (+2 Med)' &&
        drugVm.machineAction.costLabel === '12 Raw Food, 12 Wood, 10 Silver' &&
        drugVm.machineAction.canRun === true,
      'Drug Lab inspector surfaces 0W Non-Electric, Tool Cabinets +24%, and Synthesize Medicine action'
    );

    check(
      artVm?.kind === 'machine' &&
        artVm.title === 'Art Bench' &&
        artVm.electric === false &&
        artVm.powerTag === '0W Non-Electric' &&
        artVm.statusBadge === 'Operational' &&
        artVm.workSpeedBonusPct === 24 &&
        artVm.sculpturesCount === 0 &&
        artVm.sculptureBeautyBonus === 0 &&
        artVm.machineAction?.kind === 'sculpt_art' &&
        artVm.machineAction.label === 'Sculpt Frontier Art' &&
        artVm.machineAction.costLabel === '24 Stone, 16 Wood' &&
        artVm.machineAction.canRun === true,
      'Art Bench inspector surfaces 0W Non-Electric, Tool Cabinets +24%, gallery stats, and Sculpt Frontier Art action'
    );

    check(
      lampVm?.kind === 'machine' &&
        lampVm.title === 'Sun Lamp' &&
        lampVm.electric === true &&
        lampVm.powerTag === 'Electric (350W Daytime)' &&
        lampVm.statusBadge === 'Daytime Active' &&
        lampVm.sunLampDaytimeActive === true &&
        lampVm.operational === true &&
        Boolean(lampVm.sunLampBoostLabel?.includes('+35%')),
      'Sun Lamp inspector shows 350W Daytime and Daytime Active badge during 06:00-20:00'
    );

    check(
      hasSunLampNear(s, 19, 13) === true &&
        hydroVm?.kind === 'machine' &&
        hydroVm.sunLampBoostActive === true &&
        Boolean(hydroVm.sunLampBoostLabel?.includes('+35%')) &&
        hydroVm.hydroponicsYieldPerDay === getHydroponicsYieldPerDay(s),
      'Lit Hydroponics Basin within 4 tiles of active Sun Lamp surfaces Sun Lamp +35% boost badge'
    );

    // Nighttime Sun Lamp parity (20:00-06:00 -> Night Standby 0W, Hydroponics boost clears)
    s.hour = 22;
    const nightBefore = JSON.stringify(s);
    const nightLampVm = buildTileContextViewModel(s, 18, 13) as MachineTileContextViewModel;
    const nightHydroVm = buildTileContextViewModel(s, 19, 13) as MachineTileContextViewModel;
    check(JSON.stringify(s) === nightBefore, 'Nighttime Sun Lamp inspection performs zero mutation');
    check(
      nightLampVm.statusBadge === 'Night Standby' &&
        nightLampVm.sunLampDaytimeActive === false &&
        nightLampVm.operational === false &&
        Boolean(nightLampVm.sunLampBoostLabel?.includes('0W Night')),
      'Sun Lamp switches cleanly to Night Standby (0W Night) at hour 22'
    );
    check(
      nightHydroVm.sunLampBoostActive === false && nightHydroVm.sunLampBoostLabel === null,
      'Hydroponics Basin clears Sun Lamp +35% badge during nighttime sleep'
    );

    // Zero raw IDs and 100% English across all 5 Wave 28 machine view models
    for (const vm of [smelterVm, drillVm, drugVm, artVm, lampVm, nightLampVm, hydroVm]) {
      const text = [
        vm.title,
        vm.description,
        vm.powerTag,
        vm.statusBadge,
        vm.linkBonusLabel ?? '',
        vm.sunLampBoostLabel ?? '',
        vm.machineAction?.label ?? '',
        vm.machineAction?.costLabel ?? '',
        vm.machineAction?.disabledReason ?? '',
      ].join(' ');
      check(!RAW_INTERNAL_ID_RE.test(text), `${vm.structureType} view model has zero raw internal IDs`);
      check(!FORBIDDEN_NON_ENGLISH_UI.test(text), `${vm.structureType} view model is 100% English`);
    }
  }

  // =========================================================================
  // 3. Real Paid Debits, Cooldowns, Breakdown Repair & Non-Electric Safety
  // =========================================================================
  {
    const s = makeTestColony(280202);
    for (let i = 0; i < 5; i++) placeStructure(s, 3 + i, 3, 'solar_panel');
    placeStructure(s, 10, 10, 'electric_smelter');
    placeStructure(s, 12, 10, 'deep_drill');
    placeStructure(s, 14, 10, 'drug_lab');
    placeStructure(s, 16, 10, 'art_bench');
    placeStructure(s, 18, 10, 'sun_lamp');

    // Non-electric Drug Lab & Art Bench NEVER break down
    check(triggerMachineBreakdown(s, 14, 10) === false, 'Non-electric Drug Lab never breaks down');
    check(triggerMachineBreakdown(s, 16, 10) === false, 'Non-electric Art Bench never breaks down');

    // Electric Sun Lamp & Electric Smelter break down and repair for 1 real Component
    check(triggerMachineBreakdown(s, 18, 10) === true, 'Electric Sun Lamp can break down');
    s.resources.component = 0;
    const brokenLampZeroVm = buildTileContextViewModel(s, 18, 10) as MachineTileContextViewModel;
    check(
      brokenLampZeroVm.brokenDown === true &&
        brokenLampZeroVm.statusBadge === 'Broken Down' &&
        brokenLampZeroVm.repairLabel === 'Repair Machine (1 Component)' &&
        brokenLampZeroVm.canRepair === false &&
        brokenLampZeroVm.repairDisabledReason === 'Need 1 Component',
      'Broken Sun Lamp with 0 Components disables Repair Machine (1 Component)'
    );
    s.resources.component = 2;
    const brokenLampReadyVm = buildTileContextViewModel(s, 18, 10) as MachineTileContextViewModel;
    check(brokenLampReadyVm.canRepair === true, 'Broken Sun Lamp enables repair when component >= 1');
    check(repairBrokenMachine(s, 18, 10) === true && s.resources.component === 1, 'Repair deducts 1 real Component');

    // 3a. Smelt Slag (+8 Steel for 14 Stone + 4 Wood)
    s.resources.stone = 13;
    s.resources.wood = 4;
    const lowStoneSmeltVm = buildTileContextViewModel(s, 10, 10) as MachineTileContextViewModel;
    check(
      lowStoneSmeltVm.machineAction?.canRun === false &&
        lowStoneSmeltVm.machineAction?.disabledReason === 'Need 14 Stone',
      'Electric Smelter disables with Need 14 Stone when stone < 14'
    );
    s.resources.stone = 50;
    s.resources.wood = 40;
    s.resources.steel = 20;
    const smeltRes = smeltSlagAtSmelter(s);
    check(
      smeltRes.ok &&
        smeltRes.steelGained === 8 &&
        s.resources.stone === 36 &&
        s.resources.wood === 36 &&
        s.resources.steel === 28,
      'Smelt Slag deducts exact 14 Stone + 4 Wood and adds +8 Steel'
    );
    const coolSmeltVm = buildTileContextViewModel(s, 10, 10) as MachineTileContextViewModel;
    check(
      coolSmeltVm.machineAction?.canRun === false &&
        Boolean(coolSmeltVm.machineAction?.disabledReason?.includes('Cooling down')),
      'Electric Smelter surfaces live cooldown immediately after smelting'
    );

    // 3b. Extract Deep Vein (+4 Steel, +3 Stone)
    const drillRes = extractDeepDrillVein(s, 12, 10);
    check(
      drillRes.ok &&
        drillRes.steelGained === 4 &&
        drillRes.stoneGained === 3 &&
        s.resources.steel === 32 &&
        s.resources.stone === 39,
      'Extract Deep Vein adds +4 Steel and +3 Stone'
    );
    const coolDrillVm = buildTileContextViewModel(s, 12, 10) as MachineTileContextViewModel;
    check(
      coolDrillVm.machineAction?.canRun === false &&
        Boolean(coolDrillVm.machineAction?.disabledReason?.includes('cooling')),
      'Deep Drill surfaces core bit cooldown right after manual extraction'
    );

    // 3c. Synthesize Medicine (+2 Med for 12 Raw Food + 12 Wood + 10 Silver) — works even unpowered!
    s.resources.raw_food = 30;
    s.resources.wood = 30;
    s.resources.silver = 50;
    s.resources.medicine = 3;
    const medRes = synthesizeMedicineAtDrugLab(s);
    check(
      medRes.ok &&
        medRes.medicineProduced === 2 &&
        s.resources.raw_food === 18 &&
        s.resources.wood === 18 &&
        s.resources.silver === 40 &&
        s.resources.medicine === 5,
      'Synthesize Medicine deducts 12 Raw Food + 12 Wood + 10 Silver and adds +2 Medicine'
    );
    const coolDrugVm = buildTileContextViewModel(s, 14, 10) as MachineTileContextViewModel;
    check(
      coolDrugVm.machineAction?.canRun === false &&
        Boolean(coolDrugVm.machineAction?.disabledReason?.includes('Synthesizing')),
      'Drug Lab surfaces cooldown immediately after synthesis'
    );

    // 3d. Sculpt Frontier Art (24 Stone + 16 Wood) & Sell Sculpture for Silver
    s.resources.stone = 60;
    s.resources.wood = 40;
    s.resources.silver = 100;
    const sculptRes = sculptArtAtBench(s);
    check(
      sculptRes.ok &&
        sculptRes.sculpture !== null &&
        s.resources.stone === 36 &&
        s.resources.wood === 24 &&
        (s.sculptures?.length ?? 0) === 1,
      'Sculpt Frontier Art deducts 24 Stone + 16 Wood and appends compact sculpture'
    );
    const carved = sculptRes.sculpture!;
    const afterSculptArtVm = buildTileContextViewModel(s, 16, 10) as MachineTileContextViewModel;
    check(
      afterSculptArtVm.sculpturesCount === 1 &&
        afterSculptArtVm.sculptureBeautyBonus === getColonySculptureBeautyBonus(s) &&
        afterSculptArtVm.sculptureBeautyBonus > 0 &&
        afterSculptArtVm.machineAction?.canRun === false &&
        Boolean(afterSculptArtVm.machineAction?.disabledReason?.includes('Carving')),
      'Art Bench inspector updates gallery count, beauty bonus, and carving cooldown'
    );

    const sellRes = sellSculptureForSilver(s, carved.id);
    check(
      sellRes.ok &&
        sellRes.silverGained === carved.silverValue &&
        s.resources.silver === 100 + carved.silverValue &&
        (s.sculptures?.length ?? 0) === 0,
      'sellSculptureForSilver removes sculpture and pays exact bounded silverValue'
    );
  }

  // =========================================================================
  // 4. buildMachineMaintenanceUiViewModel (Fresh, Sparse/Legacy, Populated, Broken, Flare)
  // =========================================================================
  {
    const fresh = makeTestColony(280203);
    const beforeFresh = JSON.stringify(fresh);
    const freshVm = buildMachineMaintenanceUiViewModel(fresh);
    check(JSON.stringify(fresh) === beforeFresh, 'buildMachineMaintenanceUiViewModel performs ZERO mutation on fresh save');
    check(
      freshVm.deepDrillsOnline === 0 &&
        freshVm.deepDrillSteelPerDay === 0 &&
        freshVm.hasSmelter === false &&
        freshVm.hasDrugLab === false &&
        freshVm.hasArtBench === false &&
        freshVm.canSmeltSlag === false &&
        freshVm.canSynthesizeMedicine === false &&
        freshVm.canSculptArt === false &&
        freshVm.sculpturesCount === 0 &&
        freshVm.sculptureBeautyBonus === 0 &&
        freshVm.sculptures.length === 0,
      'Fresh colony has clean zeroed Wave 28 maintenance metrics'
    );

    // Sparse / legacy save safety
    const sparse = { colonyName: 'Legacy Outpost', day: 3 } as unknown as GameState;
    const beforeSparse = JSON.stringify(sparse);
    const sparseVm = buildMachineMaintenanceUiViewModel(sparse);
    check(JSON.stringify(sparse) === beforeSparse, 'Sparse/legacy save remains unmutated');
    check(
      sparseVm.deepDrillsOnline === 0 &&
        sparseVm.deepDrillSteelPerDay === 0 &&
        sparseVm.hasSmelter === false &&
        sparseVm.hasDrugLab === false &&
        sparseVm.hasArtBench === false &&
        sparseVm.sculpturesCount === 0 &&
        sparseVm.sculptureBeautyBonus === 0 &&
        sparseVm.sculptures.length === 0,
      'Sparse/legacy save produces safe zeroed Wave 28 maintenance view model without throwing'
    );

    // Populated save with all Wave 28 machines + carved sculpture
    for (let i = 0; i < 6; i++) placeStructure(fresh, 3 + i, 3, 'solar_panel');
    placeStructure(fresh, 10, 12, 'deep_drill');
    placeStructure(fresh, 12, 12, 'deep_drill');
    placeStructure(fresh, 14, 12, 'electric_smelter');
    placeStructure(fresh, 16, 12, 'drug_lab');
    placeStructure(fresh, 18, 12, 'art_bench');

    const scRes = sculptArtAtBench(fresh);
    check(scRes.ok && scRes.sculpture !== null, 'Seeded Frontier Sculpture for Overview gallery test');
    // Advance gameTime past 40s art bench cooldown so canSculptArt is enabled again
    fresh.gameTime += 60;

    const beforePop = JSON.stringify(fresh);
    const popVm = buildMachineMaintenanceUiViewModel(fresh);
    check(JSON.stringify(fresh) === beforePop, 'Populated buildMachineMaintenanceUiViewModel performs ZERO mutation');
    check(
      popVm.deepDrillsOnline === 2 &&
        popVm.deepDrillSteelPerDay === 16 &&
        popVm.hasSmelter === true &&
        popVm.hasDrugLab === true &&
        popVm.hasArtBench === true &&
        popVm.canSmeltSlag === true &&
        popVm.canSynthesizeMedicine === true &&
        popVm.canSculptArt === true &&
        popVm.sculpturesCount === 1 &&
        popVm.sculptureBeautyBonus === scRes.sculpture!.beauty &&
        popVm.sculptures.length === 1 &&
        popVm.sculptures[0].id === scRes.sculpture!.id &&
        popVm.sculptures[0].canSell === true &&
        /^(Normal|Good|Excellent|Masterwork)$/.test(popVm.sculptures[0].qualityLabel),
      'Populated Overview maintenance VM surfaces 2 Deep Drills (+16 Steel/day), Smelter/Drug Lab/Art Bench controls, and sculpture row'
    );

    const scDisplay = [
      popVm.sculptures[0].title,
      popVm.sculptures[0].artist,
      popVm.sculptures[0].qualityLabel,
    ].join(' ');
    check(!RAW_INTERNAL_ID_RE.test(scDisplay), 'Sculpture gallery row has zero raw internal IDs');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(scDisplay), 'Sculpture gallery row is 100% English');

    // Break Electric Smelter -> appears in brokenMachines and blocks Smelt Slag cleanly
    check(triggerMachineBreakdown(fresh, 14, 12) === true, 'Electric Smelter breaks down');
    const brokenSmelterVm = buildMachineMaintenanceUiViewModel(fresh);
    check(
      brokenSmelterVm.brokenMachines.some((bm) => bm.type === 'electric_smelter' && bm.name === 'Electric Smelter') &&
        brokenSmelterVm.canSmeltSlag === false &&
        brokenSmelterVm.smeltSlagDisabledReason === 'Repair Electric Smelter first',
      'Broken Electric Smelter shows in brokenMachines and disables Smelt Slag cleanly'
    );
    check(repairBrokenMachine(fresh, 14, 12) === true, 'Electric Smelter repairs for 1 Component');

    // Solar flare disables Electric Smelter & Deep Drills, while non-electric Drug Lab & Art Bench stay enabled!
    fresh.weather = { type: 'solar_flare', endsAt: 1e7 };
    const flareVm = buildMachineMaintenanceUiViewModel(fresh);
    check(
      flareVm.canSmeltSlag === false &&
        flareVm.deepDrillsOnline === 0 &&
        flareVm.canSynthesizeMedicine === true &&
        flareVm.canSculptArt === true,
      'Solar flare blocks electric Smelter/Deep Drills while non-electric Drug Lab & Art Bench stay enabled'
    );
  }

  // =========================================================================
  // 5. Static UI Contract: >= 44px, disabled:text-slate-400, 390px Fit, 100% English
  // =========================================================================
  {
    const tileCardSrc = fs.readFileSync(path.join(root, 'src', 'components', 'TileContextCard.tsx'), 'utf8');
    const tradeModalSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ResearchTradeModal.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
    const viteSrc = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');

    for (const st of ['electric_smelter', 'deep_drill', 'drug_lab', 'art_bench', 'sun_lamp']) {
      check(appSrc.includes(`'${st}'`), `App.tsx TILE_CONTEXT_STRUCTURES includes '${st}'`);
    }

    check(
      tileCardSrc.includes('smeltSlagAtSmelter(') &&
        tileCardSrc.includes('extractDeepDrillVein(') &&
        tileCardSrc.includes('synthesizeMedicineAtDrugLab(') &&
        tileCardSrc.includes('sculptArtAtBench(') &&
        tileCardSrc.includes('data-testid="tile-context-sun-lamp-boost"') &&
        tileCardSrc.includes('data-testid="tile-context-sun-lamp-status"') &&
        tileCardSrc.includes('data-testid="tile-context-deep-drill-yield"') &&
        tileCardSrc.includes('data-testid="tile-context-art-gallery"'),
      'TileContextCard.tsx wires all 4 Wave 28 actions and Sun Lamp / Deep Drill / Art Gallery indicators'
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

    const w28Start = tradeModalSrc.indexOf('const Wave28MachineProductionSection');
    const w28End = tradeModalSrc.indexOf('type ModalTab =');
    check(w28Start > 0 && w28End > w28Start, 'ResearchTradeModal defines Wave28MachineProductionSection');
    const w28Block = tradeModalSrc.slice(w28Start, w28End);
    check(
      w28Block.includes('data-testid="machine-smelt-slag-btn"') &&
        w28Block.includes('data-testid="machine-synthesize-med-btn"') &&
        w28Block.includes('data-testid="machine-sculpt-art-btn"') &&
        w28Block.includes('data-testid="machine-sculptures-list"') &&
        w28Block.includes('data-testid={`machine-sell-sculpture-btn-${sc.id}`}') &&
        w28Block.includes('grid-cols-2') &&
        w28Block.includes('flex-wrap') &&
        w28Block.includes('min-w-0'),
      'Wave28MachineProductionSection renders all Wave 28 quick buttons, sculpture sell list, and 390px-safe wrapping'
    );
    const w28Buttons = extractJsxButtonOpenTags(w28Block);
    check(w28Buttons.length === 4, `Wave28MachineProductionSection has 4 interactive buttons (got ${w28Buttons.length})`);
    for (let i = 0; i < w28Buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(w28Buttons[i]) &&
          w28Buttons[i].includes('disabled:text-slate-400'),
        `Wave28MachineProductionSection button #${i + 1} enforces >= 44px & disabled:text-slate-400`
      );
    }

    const cardStart = tradeModalSrc.indexOf('data-testid="machine-maintenance-card"');
    const depotStart = tradeModalSrc.indexOf('data-testid="indoor-depot-ledger-card"');
    const cardBlock = tradeModalSrc.slice(cardStart, depotStart);
    check(
      cardBlock.includes('<Wave28MachineProductionSection') &&
        tradeModalSrc.includes('sellSculptureForSilver(state, sc.id)'),
      'ResearchTradeModal mounts Wave28MachineProductionSection inside machine-maintenance-card with sellSculptureForSilver'
    );

    for (const [label, src] of [
      ['src/App.tsx', appSrc],
      ['src/components/TileContextCard.tsx', tileCardSrc],
      ['src/components/ResearchTradeModal.tsx', tradeModalSrc],
      ['vite.config.ts', viteSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 28 Track 2 verified (${assertions} assertions): Entry JS shrunk to ${measuredEntryKb.toFixed(2)} kB (<= 255 kB target, SW precache intact), 1-tap TileContextCard + Overview machine-maintenance-card wired for Electric Smelter, Deep Drill, Drug Lab, Art Bench, Sun Lamp (daytime/night standby + Hydroponics +35% boost) & Frontier Sculptures gallery with real paid debits, zero mutation, >=44px tap targets, disabled:text-slate-400, 390px zero-overflow & 100% English.`,
  };
}

export const runAllTests = runWave28BundleDietAndMachineUiTests;
