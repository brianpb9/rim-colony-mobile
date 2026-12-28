import { getColonyIndex, getRoomAt, markGridDirty } from '../src/game/colonyIndex';
import {
  BASE_UNIT_PRICES,
  BUILD_MENU_ORDER,
  DEFAULT_TRADER_STOCK,
  SECONDS_PER_DAY,
  STRUCTURES,
  TRADE_OFFERS,
} from '../src/game/constants';
import {
  applyToolAtTile,
  canAfford,
  executeTrade,
  getColonyFoodPreservationFactor,
  getColonyPower,
  getWorkshopLinkBonus,
  isElectricMachineStructure,
  repairBrokenMachine,
  stepElectricBreakdowns,
  stepSimulation,
  triggerMachineBreakdown,
} from '../src/game/engine';
import {
  createInitialGameState,
  generateStartingCrew,
  getStartingResources,
} from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, ScenarioType, StructureType } from '../src/game/types';
import { getOfferEffectivePrice } from '../src/game/world/livingWorld';

function makeFixture(seed = 26101, scenario: ScenarioType = 'crashlanded'): GameState {
  const s = runWithClock({ rng: seed, sequence: 26, remainder: 0 }, () =>
    createInitialGameState(
      `Wave26Machines-${seed}`,
      'temperate',
      'chill',
      scenario,
      generateStartingCrew(scenario, true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = 5;
  s.hour = 12;
  s.season = 'spring';
  s.gameTime = SECONDS_PER_DAY * 4.5;
  s.speed = 1;
  s.nextEventAt = 1e6;
  s.crashPods = [];
  s.groundItems = [];
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.autonomy!.policy.mode = 'manual';
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y]?.[x];
      if (!t) continue;
      t.zone = 'none';
      t.designation = 'none';
      t.blueprint = null;
      t.structure = null;
      t.fire = 0;
      t.filth = 0;
      if (x >= 10 && x <= 32 && y >= 10 && y <= 28) {
        t.terrain = 'grass';
        t.natural = 'none';
      }
    }
  }

  for (const [i, p] of s.pawns.entries()) {
    p.x = 18.5 + i;
    p.y = 18.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
    p.food = 95;
    p.rest = 95;
    p.joy = 90;
    p.social = 85;
    p.mood = 85;
    p.mentalBreakUntil = 0;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
  }
  markGridDirty(s);
  return s;
}

function placeStructure(
  state: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const def = STRUCTURES[type];
  const t = state.tiles[y][x];
  t.terrain = 'grass';
  t.natural = 'none';
  t.blueprint = null;
  t.designation = 'none';
  t.fire = 0;
  t.structure = {
    type,
    hp: def.maxHp,
    maxHp: def.maxHp,
  };
  markGridDirty(state);
}

function isCleanEnglish(text: string): boolean {
  return typeof text === 'string' && text.trim().length > 0 && !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text);
}

export function runWave26ProductionMachinesTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave26ProductionMachines] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. New Component Resource, Starting Stocks & Legacy Save Compatibility
  // =========================================================================
  {
    const crashRes = getStartingResources('crashlanded', 'temperate', 'classic');
    const richRes = getStartingResources('rich_explorer', 'temperate', 'classic');
    const tribeRes = getStartingResources('lost_tribe', 'temperate', 'classic');
    const nakedRes = getStartingResources('naked_brutality', 'temperate', 'classic');

    check(crashRes.component === 6, `Crashlanded starts with 6 Components (got ${crashRes.component})`);
    check(richRes.component === 10, `Rich Explorer starts with 10 Components (got ${richRes.component})`);
    check(tribeRes.component === 0, `Lost Tribe starts with 0 Components (got ${tribeRes.component})`);
    check(nakedRes.component === 0, `Naked Brutality starts with 0 Components (got ${nakedRes.component})`);

    const sCrash = makeFixture(26101, 'crashlanded');
    check(sCrash.resources.component === 6, 'createInitialGameState crashlanded has 6 Components');
    const sRich = makeFixture(26102, 'rich_explorer');
    check(sRich.resources.component === 10, 'createInitialGameState rich_explorer has 10 Components');
    const sTribe = makeFixture(26103, 'lost_tribe');
    check(sTribe.resources.component === 0, 'createInitialGameState lost_tribe has 0 Components');
    const sNaked = makeFixture(26104, 'naked_brutality');
    check(sNaked.resources.component === 0, 'createInitialGameState naked_brutality has 0 Components');

    // Legacy save with omitted component defaults safely to 0
    const sLegacy = makeFixture(26105, 'crashlanded');
    delete sLegacy.resources.component;
    check(
      !canAfford(sLegacy, { component: 1 }),
      'Legacy save with undefined component safely fails canAfford({ component: 1 })'
    );
    check(
      canAfford(sLegacy, { wood: 10 }),
      'Legacy save with undefined component still passes core resource checks'
    );
  }

  // =========================================================================
  // 2. Component Fair Pricing & Strict Zero-Arbitrage Trade Offers
  // =========================================================================
  {
    check(BASE_UNIT_PRICES.component === 32, `BASE_UNIT_PRICES.component is 32 Silver (got ${BASE_UNIT_PRICES.component})`);
    const buyOffer = TRADE_OFFERS.find((o) => o.resource === 'component' && o.side === 'buy');
    const sellOffer = TRADE_OFFERS.find((o) => o.resource === 'component' && o.side === 'sell');
    check(Boolean(buyOffer), 'TRADE_OFFERS includes a buy Components offer');
    check(Boolean(sellOffer), 'TRADE_OFFERS includes a sell Components offer');
    check((DEFAULT_TRADER_STOCK.component ?? 0) >= 2, 'DEFAULT_TRADER_STOCK carries Components');

    for (const mult of [0.82, 1.0, 1.25]) {
      const buyEff = getOfferEffectivePrice(buyOffer!, { component: mult });
      const sellEff = getOfferEffectivePrice(sellOffer!, { component: mult });
      check(
        buyEff.receiveAmount === buyOffer!.receive.amount,
        `Buy component quantity stays fixed at mult=${mult}`
      );
      check(
        sellEff.giveAmount === sellOffer!.give.amount,
        `Sell component quantity stays fixed at mult=${mult}`
      );
      check(
        buyEff.unitPrice > sellEff.unitPrice * 1.35,
        `Component buy (${buyEff.unitPrice}) strictly > 1.35x sell (${sellEff.unitPrice}) at mult=${mult}`
      );

      // Live round-trip executeTrade check: buy then sell net 0 components -> strict negative Silver delta
      const s = makeFixture(26110);
      s.marketMultipliers = { component: mult };
      s.resources.silver = 1000;
      s.resources.component = 0;
      s.trader = {
        available: true,
        leavesAt: s.gameTime + 999,
        name: 'Orbital Parts Guild',
        factionId: 'starfarer_guild',
        stock: { ...DEFAULT_TRADER_STOCK, component: 20 },
        traderSilver: 1000,
        visitId: `comp_rt_${mult}`,
      };
      const startSilver = s.resources.silver;
      check(executeTrade(s, buyOffer!.id), `buy_components succeeds at mult=${mult}`);
      check((s.resources.component ?? 0) === buyOffer!.quantity, `Received exact component qty at mult=${mult}`);
      check(executeTrade(s, sellOffer!.id), `sell_components succeeds at mult=${mult}`);
      check((s.resources.component ?? 0) === 0, `Round-trip net components is 0 at mult=${mult}`);
      check(
        s.resources.silver < startSilver,
        `Round-trip component trade yields strict negative Silver delta (${s.resources.silver - startSilver}) at mult=${mult}`
      );
    }
  }

  // =========================================================================
  // 3. All 4 New RimWorld Architect Structures, Costs, Tech Gates & ColonyIndex
  // =========================================================================
  {
    const newStructs: StructureType[] = [
      'stonecutter',
      'machining_table',
      'tool_cabinet',
      'multi_analyzer',
    ];
    for (const st of newStructs) {
      check(Boolean(STRUCTURES[st]), `STRUCTURES defines ${st}`);
      check(BUILD_MENU_ORDER.includes(st), `BUILD_MENU_ORDER includes ${st}`);
      check(isCleanEnglish(STRUCTURES[st].name), `${st} name is clean English`);
      check(isCleanEnglish(STRUCTURES[st].description), `${st} description is clean English`);
    }

    check(STRUCTURES.stonecutter.name === "Stonecutter's Table", "stonecutter name is Stonecutter's Table");
    check((STRUCTURES.stonecutter.powerDraw ?? 0) === 0, 'stonecutter powerDraw is 0');
    check(STRUCTURES.stonecutter.cost.wood === 25 && STRUCTURES.stonecutter.cost.steel === 10, 'stonecutter costs 25 wood, 10 steel');

    check(STRUCTURES.machining_table.name === 'Machining Table', 'machining_table name is Machining Table');
    check(STRUCTURES.machining_table.powerDraw === 150, 'machining_table powerDraw is 150');
    check(
      STRUCTURES.machining_table.requiresTech === 'electricity' || STRUCTURES.machining_table.requiresTech === 'armory',
      'machining_table requires electricity or armory'
    );
    check(
      STRUCTURES.machining_table.cost.steel === 45 &&
        STRUCTURES.machining_table.cost.wood === 15 &&
        STRUCTURES.machining_table.cost.component === 2,
      'machining_table costs 45 steel, 15 wood, 2 component'
    );

    check(STRUCTURES.tool_cabinet.name === 'Tool Cabinet', 'tool_cabinet name is Tool Cabinet');
    check((STRUCTURES.tool_cabinet.powerDraw ?? 0) === 0, 'tool_cabinet powerDraw is 0');
    check(STRUCTURES.tool_cabinet.cost.steel === 30 && STRUCTURES.tool_cabinet.cost.wood === 10, 'tool_cabinet costs 30 steel, 10 wood');

    check(STRUCTURES.multi_analyzer.name === 'Multi-Analyzer', 'multi_analyzer name is Multi-Analyzer');
    check(STRUCTURES.multi_analyzer.powerDraw === 120, 'multi_analyzer powerDraw is 120');
    check(STRUCTURES.multi_analyzer.requiresTech === 'electricity', 'multi_analyzer requires electricity');
    check(
      STRUCTURES.multi_analyzer.cost.steel === 40 &&
        STRUCTURES.multi_analyzer.cost.silver === 35 &&
        STRUCTURES.multi_analyzer.cost.component === 2,
      'multi_analyzer costs 40 steel, 35 silver, 2 component'
    );

    // Real component spend when placing blueprints via applyToolAtTile
    const s = makeFixture(26120);
    s.research.unlocked.electricity = true;
    s.resources.steel = 200;
    s.resources.wood = 100;
    s.resources.silver = 100;
    s.resources.component = 4;

    check(
      applyToolAtTile(s, 15, 15, { category: 'build', structure: 'machining_table' }, true),
      'applyToolAtTile places machining_table blueprint'
    );
    check(s.resources.component === 2, 'Placing machining_table spends 2 real Components');
    check(
      applyToolAtTile(s, 17, 15, { category: 'build', structure: 'multi_analyzer' }, true),
      'applyToolAtTile places multi_analyzer blueprint'
    );
    check(s.resources.component === 0, 'Placing multi_analyzer spends 2 real Components');
    check(
      !applyToolAtTile(s, 19, 15, { category: 'build', structure: 'machining_table' }, true),
      'Cannot place another machining_table with 0 Components'
    );

    // ColonyIndex classification check
    const sIdx = makeFixture(26121);
    placeStructure(sIdx, 14, 14, 'stonecutter');
    placeStructure(sIdx, 15, 14, 'machining_table');
    placeStructure(sIdx, 16, 14, 'tool_cabinet');
    placeStructure(sIdx, 17, 14, 'multi_analyzer');
    const idx = getColonyIndex(sIdx);
    check(idx.structureCounts.stonecutter === 1, 'ColonyIndex tracks stonecutter count');
    check(idx.structureCounts.machining_table === 1, 'ColonyIndex tracks machining_table count');
    check(idx.structureCounts.tool_cabinet === 1, 'ColonyIndex tracks tool_cabinet count');
    check(idx.structureCounts.multi_analyzer === 1, 'ColonyIndex tracks multi_analyzer count');
    check(idx.productionStationCount === 2, `productionStationCount includes stonecutter & machining_table (got ${idx.productionStationCount})`);
    check(idx.workshopCount === 3, `workshopCount includes stonecutter, machining_table & multi_analyzer (got ${idx.workshopCount})`);

    // Room classification with enclosed walls around stonecutter
    for (let x = 20; x <= 24; x++) {
      placeStructure(sIdx, x, 20, 'wood_wall');
      placeStructure(sIdx, x, 24, x === 22 ? 'door' : 'wood_wall');
    }
    for (let y = 21; y <= 23; y++) {
      placeStructure(sIdx, 20, y, 'wood_wall');
      placeStructure(sIdx, 24, y, 'wood_wall');
    }
    placeStructure(sIdx, 22, 22, 'stonecutter');
    const room = getRoomAt(sIdx, 22, 22);
    check(room !== null && room.kind === 'workshop', `Enclosed room with stonecutter classifies as workshop (got ${room?.kind})`);
  }

  // =========================================================================
  // 4. getWorkshopLinkBonus: Tool Cabinets (0/1/2/3 cap) & Multi-Analyzer (+20%)
  // =========================================================================
  {
    const s = makeFixture(26130);
    placeStructure(s, 20, 20, 'stonecutter');

    // 0 tool cabinets
    const b0 = getWorkshopLinkBonus(s, 20, 20);
    check(b0.toolCabinetCount === 0 && b0.workSpeedMultiplier === 1.0, '0 Tool Cabinets => 1.00x work speed');

    // Out-of-range tool cabinet (> 5 tiles) does not link
    placeStructure(s, 26, 20, 'tool_cabinet');
    const bFar = getWorkshopLinkBonus(s, 20, 20);
    check(bFar.toolCabinetCount === 0 && bFar.workSpeedMultiplier === 1.0, 'Tool Cabinet at dist 6 does NOT link');

    // 1 tool cabinet within <= 5 tiles
    placeStructure(s, 25, 20, 'tool_cabinet'); // dist 5.0
    const b1 = getWorkshopLinkBonus(s, 20, 20);
    check(b1.toolCabinetCount === 1 && b1.workSpeedMultiplier === 1.12, `1 Tool Cabinet => 1.12x (got ${b1.workSpeedMultiplier})`);

    // 2 tool cabinets within <= 5 tiles
    placeStructure(s, 20, 23, 'tool_cabinet'); // dist 3.0
    const b2 = getWorkshopLinkBonus(s, 20, 20);
    check(b2.toolCabinetCount === 2 && b2.workSpeedMultiplier === 1.24, `2 Tool Cabinets => 1.24x (got ${b2.workSpeedMultiplier})`);

    // 3rd tool cabinet within <= 5 tiles is strictly capped at 2 (+24%)
    placeStructure(s, 18, 20, 'tool_cabinet'); // dist 2.0
    const b3 = getWorkshopLinkBonus(s, 20, 20);
    check(b3.toolCabinetCount === 2 && b3.workSpeedMultiplier === 1.24, `3 Tool Cabinets capped at 2 => 1.24x (got ${b3.toolCabinetCount} / ${b3.workSpeedMultiplier})`);

    // Multi-Analyzer link to research_bench
    const sLab = makeFixture(26131);
    placeStructure(sLab, 18, 18, 'research_bench');
    placeStructure(sLab, 21, 18, 'multi_analyzer'); // dist 3.0

    // Unpowered Multi-Analyzer => NO bonus
    check(!getColonyPower(sLab).powered, 'Lab starts unpowered without Solar Panel');
    const labUnpowered = getWorkshopLinkBonus(sLab, 18, 18);
    check(
      !labUnpowered.multiAnalyzerLinked && labUnpowered.researchSpeedMultiplier === 1.0,
      'Unpowered Multi-Analyzer does NOT grant +20% research bonus'
    );

    // Add daytime Solar Panel => Powered Multi-Analyzer => +20% (1.20x)
    placeStructure(sLab, 12, 12, 'solar_panel');
    sLab.hour = 12;
    check(getColonyPower(sLab).powered, 'Lab is powered with Solar Panel at noon');
    const labPowered = getWorkshopLinkBonus(sLab, 18, 18);
    check(
      labPowered.multiAnalyzerLinked && labPowered.researchSpeedMultiplier === 1.2,
      `Powered operational Multi-Analyzer grants 1.20x research speed (got ${labPowered.researchSpeedMultiplier})`
    );

    // Solar flare cuts power => NO bonus
    sLab.weather = { type: 'solar_flare', endsAt: sLab.gameTime + 60 };
    const labFlare = getWorkshopLinkBonus(sLab, 18, 18);
    check(
      !labFlare.multiAnalyzerLinked && labFlare.researchSpeedMultiplier === 1.0,
      'Solar flare disables Multi-Analyzer link bonus'
    );
    sLab.weather = { type: 'clear', endsAt: 1e6 };

    // Broken-down Multi-Analyzer => NO bonus until repaired
    check(triggerMachineBreakdown(sLab, 21, 18), 'Multi-Analyzer can suffer electrical breakdown');
    const labBroken = getWorkshopLinkBonus(sLab, 18, 18);
    check(
      !labBroken.multiAnalyzerLinked && labBroken.researchSpeedMultiplier === 1.0,
      'Broken-down Multi-Analyzer grants NO research bonus'
    );

    // Live research progression speed check: powered linked Multi-Analyzer advances RP 1.20x faster (zero free resources)
    const runResearchProbe = (withAnalyzer: boolean): number => {
      const sR = makeFixture(26132);
      sR.day = 1; // < 4 so no random breakdown
      sR.gameTime = 20; // 7.5 + (20/120)*24 = 11:30 AM (daytime solar online!)
      sR.hour = 11.5;
      placeStructure(sR, 12, 12, 'solar_panel');
      placeStructure(sR, 18, 18, 'research_bench');
      if (withAnalyzer) placeStructure(sR, 20, 18, 'multi_analyzer');
      sR.research.activeTech = 'stonecutting';
      sR.research.progress.stonecutting = 0;
      const researcher = sR.pawns[0];
      researcher.x = 18.5;
      researcher.y = 19.2;
      researcher.skills.intellectual = 8;
      researcher.roles.researcher = true;
      if (researcher.priorities) researcher.priorities.researcher = 1;
      researcher.job = {
        type: 'research',
        targetX: 18,
        targetY: 18,
        label: 'Researching',
      };
      for (let i = 0; i < 60; i++) {
        stepSimulation(sR, 1 / 30);
      }
      return sR.research.progress.stonecutting;
    };
    const rpBase = runResearchProbe(false);
    const rpLinked = runResearchProbe(true);
    const ratio = rpLinked / Math.max(0.0001, rpBase);
    check(
      rpBase > 0 && Math.abs(ratio - 1.2) < 0.03,
      `Live research with Multi-Analyzer progresses ~1.20x faster (base=${rpBase.toFixed(3)}, linked=${rpLinked.toFixed(3)}, ratio=${ratio.toFixed(3)})`
    );
  }

  // =========================================================================
  // 5. Authentic Electric-Only Breakdown Rule & Real Component Repair
  // =========================================================================
  {
    const electricTypes: StructureType[] = [
      'machining_table',
      'multi_analyzer',
      'stove',
      'turret',
      'cooler',
      'heater',
      'lamp',
      'ship_reactor',
    ];
    for (const et of electricTypes) {
      check(isElectricMachineStructure(et), `isElectricMachineStructure('${et}') === true`);
    }

    const nonElectricTypes: StructureType[] = [
      'stonecutter',
      'tool_cabinet',
      'campfire',
      'sewing_table',
      'loom',
      'forge',
      'mill',
      'herb_bench',
      'table',
      'research_bench',
      'wood_wall',
      'bed',
    ];
    for (const nt of nonElectricTypes) {
      check(!isElectricMachineStructure(nt), `isElectricMachineStructure('${nt}') === false`);
    }

    const s = makeFixture(26140);
    placeStructure(s, 14, 14, 'stonecutter');
    placeStructure(s, 15, 14, 'forge');
    placeStructure(s, 16, 14, 'loom');
    placeStructure(s, 17, 14, 'research_bench');
    placeStructure(s, 18, 14, 'tool_cabinet');
    placeStructure(s, 19, 14, 'campfire');
    placeStructure(s, 20, 14, 'machining_table');
    placeStructure(s, 21, 14, 'cooler');
    placeStructure(s, 12, 12, 'solar_panel');

    // Non-electric benches strictly NEVER break down
    for (const [x, name] of [
      [14, 'stonecutter'],
      [15, 'forge'],
      [16, 'loom'],
      [17, 'research_bench'],
      [18, 'tool_cabinet'],
      [19, 'campfire'],
    ] as const) {
      check(!triggerMachineBreakdown(s, x, 14), `triggerMachineBreakdown refuses non-electric ${name}`);
      check(!s.tiles[14][x].structure?.brokenDown, `Non-electric ${name} never gets brokenDown flag`);
    }

    // Electric machining_table breaks down cleanly
    const alertsBefore = s.alerts.length;
    check(triggerMachineBreakdown(s, 20, 14), 'triggerMachineBreakdown succeeds on electric machining_table');
    check(s.tiles[14][20].structure?.brokenDown === true, 'machining_table marked brokenDown=true');
    check(getColonyIndex(s).brokenMachineTiles.length === 1, 'ColonyIndex tracks 1 broken machine');
    check(s.alerts.length >= alertsBefore, 'Breakdown logs clear alert');
    check(
      isCleanEnglish(s.alerts[0]?.title ?? '') && isCleanEnglish(s.alerts[0]?.detail ?? ''),
      'Breakdown alert is 100% clean English'
    );
    // Double breakdown on already-broken tile is a no-op
    check(!triggerMachineBreakdown(s, 20, 14), 'Already broken machining_table rejects second breakdown');

    // Broken cooler stops cold-chain preservation
    check(getColonyFoodPreservationFactor(s) === 0.55, 'Operational powered cooler gives 0.55 food preservation');
    check(triggerMachineBreakdown(s, 21, 14), 'Electric cooler can break down');
    check(
      getColonyFoodPreservationFactor(s) === 1.0,
      'Broken cooler loses cold-chain preservation (returns 1.0)'
    );

    // Repair strictly requires 1 real Component (ZERO free repairs!)
    s.resources.component = 0;
    check(!repairBrokenMachine(s, 20, 14), 'repairBrokenMachine fails at 0 Components');
    check(s.tiles[14][20].structure?.brokenDown === true, 'Machine remains broken at 0 Components');
    check(s.resources.component === 0, 'Component count never goes negative');

    // Legacy undefined component also fails repair
    delete s.resources.component;
    check(!repairBrokenMachine(s, 20, 14), 'repairBrokenMachine fails when component is undefined');
    check(s.tiles[14][20].structure?.brokenDown === true, 'Machine remains broken when component is undefined');

    // Real repair spends 1 real Component and clears brokenDown
    s.resources.component = 3;
    check(repairBrokenMachine(s, 20, 14), 'repairBrokenMachine succeeds with 3 Components');
    check(s.resources.component === 2, 'repairBrokenMachine spent exactly 1 Component (3 -> 2)');
    check(s.tiles[14][20].structure?.brokenDown === false, 'machining_table brokenDown cleared to false');
    check(
      !repairBrokenMachine(s, 20, 14),
      'repairBrokenMachine refuses already-operational machine (spends 0 Components)'
    );
    check(s.resources.component === 2, 'Refused repair does not spend any Component');

    // Repairing cooler restores cold-chain preservation
    check(repairBrokenMachine(s, 21, 14), 'Repairing broken cooler spends 1 Component');
    check(s.resources.component === 1, 'Component count decremented to 1');
    check(getColonyFoodPreservationFactor(s) === 0.55, 'Repaired cooler restores 0.55 food preservation');

    // stepElectricBreakdowns guards: day < 4 NEVER breaks down; non-electric-only camp NEVER breaks down
    const sEarly = makeFixture(26145);
    sEarly.day = 3;
    sEarly.gameTime = SECONDS_PER_DAY * 2.5;
    placeStructure(sEarly, 12, 12, 'solar_panel');
    placeStructure(sEarly, 20, 14, 'machining_table');
    let earlyTriggered = false;
    runWithClock({ rng: 26145, sequence: 0, remainder: 0 }, () => {
      for (let i = 0; i < 400; i++) {
        if (stepElectricBreakdowns(sEarly, 10)) earlyTriggered = true;
      }
    });
    check(!earlyTriggered, 'stepElectricBreakdowns NEVER fires before day 4');

    const sManualOnly = makeFixture(26146);
    sManualOnly.day = 10;
    sManualOnly.gameTime = SECONDS_PER_DAY * 10;
    placeStructure(sManualOnly, 12, 12, 'solar_panel');
    placeStructure(sManualOnly, 14, 14, 'stonecutter');
    placeStructure(sManualOnly, 15, 14, 'forge');
    placeStructure(sManualOnly, 16, 14, 'loom');
    let manualBroke = false;
    runWithClock({ rng: 26146, sequence: 0, remainder: 0 }, () => {
      for (let i = 0; i < 400; i++) {
        if (stepElectricBreakdowns(sManualOnly, 10)) manualBroke = true;
      }
    });
    check(!manualBroke, 'stepElectricBreakdowns NEVER breaks non-electric benches even on day 10+');

    // On day >= 4 with powered electric machine & off cooldown, bounded breakdown eventually triggers and respects cooldown
    const sLate = makeFixture(26147);
    sLate.day = 8;
    sLate.gameTime = SECONDS_PER_DAY * 8;
    placeStructure(sLate, 12, 12, 'solar_panel');
    placeStructure(sLate, 20, 14, 'machining_table');
    placeStructure(sLate, 21, 14, 'multi_analyzer');
    let lateCount = 0;
    runWithClock({ rng: 26147, sequence: 0, remainder: 0 }, () => {
      for (let i = 0; i < 5000; i++) {
        sLate.gameTime += 1;
        if (stepElectricBreakdowns(sLate, 1)) lateCount += 1;
      }
    });
    check(lateCount === 1, `stepElectricBreakdowns triggers once and respects strict cooldown/cap (got ${lateCount})`);
  }

  // =========================================================================
  // 6. < 120 KB Save Round-Trip Preserving Component, New Structures & brokenDown
  // =========================================================================
  {
    const s = makeFixture(26150);
    s.resources.component = 7;
    placeStructure(s, 14, 14, 'stonecutter');
    placeStructure(s, 15, 14, 'machining_table');
    placeStructure(s, 16, 14, 'tool_cabinet');
    placeStructure(s, 17, 14, 'multi_analyzer');
    check(triggerMachineBreakdown(s, 15, 14), 'Break machining_table before save');

    const json = exportCurrentProgress(s);
    const bytes = new TextEncoder().encode(json).length;
    check(bytes < 120 * 1024, `Save payload stays < 120 KB (got ${(bytes / 1024).toFixed(1)} KB)`);

    const parsed = JSON.parse(json);
    const tiles = decodeTiles(parsed.encodedTiles);
    const loaded = migrateGameState({ ...parsed, tiles } as GameState);
    check(loaded.resources.component === 7, `Round-trip preserved component=7 (got ${loaded.resources.component})`);
    check(loaded.tiles[14][14].structure?.type === 'stonecutter', 'Round-trip preserved stonecutter');
    check(loaded.tiles[14][15].structure?.type === 'machining_table', 'Round-trip preserved machining_table');
    check(loaded.tiles[14][15].structure?.brokenDown === true, 'Round-trip preserved machining_table brokenDown=true');
    check(loaded.tiles[14][16].structure?.type === 'tool_cabinet', 'Round-trip preserved tool_cabinet');
    check(loaded.tiles[14][17].structure?.type === 'multi_analyzer', 'Round-trip preserved multi_analyzer');
  }

  return {
    assertions,
    detail: `${assertions} assertions passed (4 RimWorld machines, component stocks & zero-arbitrage trade, Tool Cabinet +24% cap & Multi-Analyzer +20% links, authentic electric-only breakdowns & 1-Component repairs, <120KB round-trip)`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave26ProductionMachines')) {
  const res = runWave26ProductionMachinesTests();
  console.log(`PASS [wave26ProductionMachines]: ${res.detail}`);
}
