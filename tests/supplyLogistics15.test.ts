import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { gatherIngredient, pantry } from '../src/game/recipes';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';
import { equipTrackedItem, registerCraftedItem, wearTrackedItem } from '../src/game/production/itemLineage';
import {
  advanceSpecialtyRecoveryEffects,
  applyGarmentStyleMood,
  applyWarehouseProposal,
  assessKnowledgeSuccessionRisk,
  auditIntegratedMaintenance,
  auditLongHaulLogistics,
  checkSpecialtyDishFeasibility,
  computeDaylightWaitHours,
  deserializeSupplyLogistics15,
  evaluateGarmentStyleFit,
  executeEmergencyFoodTrade,
  executeMaintenanceUpkeep,
  EXPERT_MANUAL_MIN_SKILL,
  EXPERT_MANUAL_WOOD_COST,
  forecastFoodSupplyAndTrade,
  GARMENT_STYLE_MOOD_MAX,
  GARMENT_STYLE_MOOD_MIN,
  GARMENT_STYLE_OPINION_MAX,
  GARMENT_STYLE_OPINION_MIN,
  getActiveDietaryRecoveryEffect,
  getColonistStyleTaste,
  getExpertManual,
  getStyledGarment,
  getSupplyLogistics15Ledger,
  listExpertManuals,
  planTimeToFood,
  prepareSpecialtyDish,
  recommendSpecialtyMenu,
  recordHaulTrip,
  registerStyledGarment,
  repairExpertManual,
  restoreSupplyLogistics15,
  serializeSupplyLogistics15,
  serveSpecialtyDish,
  setColonistStyleTaste,
  SPECIALTY_HEAL_MULT_CAP,
  SPECIALTY_IMMUNITY_MULT_CAP,
  SPECIALTY_MENU_MOOD_CAP,
  SPECIALTY_RECOVERY_HOURS_CAP,
  studyExpertManual,
  writeExpertManual,
} from '../src/game/production/supplyLogistics15';

function makeColonyFixture(seed = 15880): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const s = createInitialGameState(
    'Supply Logistics v1.5 Test',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  s.groundItems = [];
  s.crashPods = [];
  s.day = 5;
  s.hour = 9;
  s.season = 'summer';
  s.weather = { type: 'clear', endsAt: 99999 };
  s.gameTime = 500;
  s.speed = 1;
  s.nextEventAt = 1e6;
  s.resources = {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
  };
  s.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
  s.trader = {
    available: false,
    leavesAt: 0,
    name: '',
    stock: {},
    traderSilver: 0,
  };

  // Normalize map to clean flat grass so tests control exact tiles deterministically
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      delete t.crop;
      delete t.cropPlan;
      t.zone = 'none';
      delete t.zonePolicy;
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }
  s.gridVersion = (s.gridVersion ?? 0) + 1;

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = 12 + i;
    p.y = 12;
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.awayOnExpeditionId = null;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 75;
    p.rest = 85;
    p.mood = 75;
    p.comfort = 70;
    p.thoughts = [];
    p.illness = null;
    p.mentalBreakUntil = 0;
    p.weapon = 'bow';
    p.hasArmor = false;
    p.worn = undefined;
    p.workGear = undefined;
    p.roles.cook = true;
    p.roles.grower = true;
    p.roles.builder = true;
    p.roles.hauler = true;
  }

  return s;
}

function reloadGameState(s: GameState): GameState {
  const raw = JSON.parse(exportCurrentProgress(s));
  raw.tiles = decodeTiles(raw.encodedTiles);
  return migrateGameState(raw);
}

function placeStructure(
  s: GameState,
  x: number,
  y: number,
  type: NonNullable<GameState['tiles'][number][number]['structure']>['type'],
  hp = 120,
  maxHp = 120
): void {
  s.tiles[y][x].structure = { type, hp, maxHp };
  s.gridVersion = (s.gridVersion ?? 0) + 1;
}

function makeHostilePawn(id: string, faction: 'raider' | 'animal' | 'wildlife', x: number, y: number, name: string): Pawn {
  return {
    id,
    name,
    faction,
    x,
    y,
    hp: 80,
    maxHp: 80,
    bleeding: 0,
    downed: false,
    dead: false,
    skinColor: '#d9a066',
    shirtColor: '#666',
    hairColor: '#333',
    food: 80,
    rest: 80,
    mood: 60,
    targetMood: 60,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Wild',
    traitDesc: '',
    skills: {
      shooting: 4,
      melee: 4,
      construction: 1,
      mining: 1,
      growing: 1,
      cooking: 1,
      medical: 1,
      intellectual: 1,
    },
    roles: {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: false,
    },
    weapon: faction === 'raider' ? 'pistol' : 'fists',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    facing: 0,
    bobPhase: 0,
  };
}

export async function runSupplyLogistics15Tests(): Promise<{
  assertions: number;
  detail: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`SupplyLogistics15 · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. RF-131 & RF-174: Time-to-Food Planner & Ripening Harvest vs Live Trade
  // =========================================================================
  {
    // Verify daylight ripening wait math
    check(computeDaylightWaitHours(10, 0) === 0, 'zero growth needed takes 0h');
    check(computeDaylightWaitHours(10, 25) === 5, '25s growth at 10am takes exact 5h (5s/hr)');
    check(
      computeDaylightWaitHours(19, 10) === 12,
      '10s growth starting at 19:00 takes 1h before 20:00 + 10h overnight + 1h after 6:00 = 12h'
    );
    check(
      computeDaylightWaitHours(2, 5) === 5,
      '5s growth at 02:00 waits 4h until 06:00 + 1h daylight = 5h'
    );

    // Scenario A: Raw food + stove beats slower ripening crops and wild hunt
    const s = makeColonyFixture(15881);
    placeStructure(s, 14, 12, 'stove', 120, 120);
    s.resources.raw_food = 10;
    s.resources.meal = 2;
    s.resources.silver = 150;
    // Plant ripening rice at 55% growth
    s.tiles[12][18].zone = 'grow';
    s.tiles[12][18].natural = 'crop_rice';
    s.tiles[12][18].crop = 'rice';
    s.tiles[12][18].cropGrowth = 0.55;
    s.gridVersion = (s.gridVersion ?? 0) + 1;
    // Place wildlife far away
    s.pawns.push(makeHostilePawn('deer-1', 'wildlife', 42, 12, 'Forest Deer'));

    const planA = planTimeToFood(s);
    const cookPath = planA.paths.find((p) => p.kind === 'cook_raw')!;
    const cropPath = planA.paths.find((p) => p.kind === 'ripening_crop')!;
    const huntPath = planA.paths.find((p) => p.kind === 'safe_hunt')!;

    check(planA.paths.length === 5, 'evaluates all 5 food paths');
    check(
      cookPath.available &&
        cookPath.safe &&
        cropPath.available &&
        huntPath.available &&
        cookPath.hoursToEdibleMeal < cropPath.hoursToEdibleMeal &&
        cookPath.hoursToEdibleMeal < huntPath.hoursToEdibleMeal,
      'cooking existing raw food is strictly faster than waiting on unripe crops or long hunt'
    );
    check(
      planA.fastestSafePath?.kind === 'cook_raw' &&
        planA.verdict === 'cook_existing' &&
        !planA.shortageForecast.shouldBuyFromTrader,
      'selects cook_raw as fastest safe path and skips trading'
    );

    // Scenario B: Starvation crisis before slow ripening crop, live trader available -> BUY NOW (RF-131)
    const sCrisis = makeColonyFixture(15882);
    placeStructure(sCrisis, 14, 12, 'campfire', 100, 100);
    sCrisis.resources.meal = 0;
    sCrisis.resources.raw_food = 0;
    sCrisis.resources.silver = 180;
    for (const p of sCrisis.pawns) p.food = 18; // ~3.6h until starvation!
    // Slow squash at 20% growth (takes >20h to ripen)
    sCrisis.tiles[12][18].zone = 'grow';
    sCrisis.tiles[12][18].natural = 'crop_rice';
    sCrisis.tiles[12][18].crop = 'squash';
    sCrisis.tiles[12][18].cropGrowth = 0.2;
    sCrisis.gridVersion = (sCrisis.gridVersion ?? 0) + 1;
    // Active live trader with meals
    sCrisis.trader = {
      available: true,
      leavesAt: sCrisis.gameTime + 20, // 4h left
      name: 'Vanguard Food Caravan',
      stock: { meal: 10 },
      traderSilver: 200,
    };

    const planB = forecastFoodSupplyAndTrade(sCrisis);
    check(
      planB.shortageForecast.severity === 'critical' &&
        planB.shortageForecast.shouldBuyFromTrader &&
        !planB.shortageForecast.shouldWaitForHarvest &&
        planB.verdict === 'buy_now' &&
        planB.fastestSafePath?.kind === 'live_trade',
      'recommends immediate live trade purchase when ripening crops miss starvation window'
    );

    // Execute emergency food trade with strict conservation + idempotency
    const silverBefore = sCrisis.resources.silver;
    const buyRes = executeEmergencyFoodTrade(sCrisis, 4, { tradeId: 'crisis-buy-01' });
    check(
      buyRes.ok &&
        buyRes.mealsBought === 4 &&
        buyRes.silverSpent === 60 &&
        sCrisis.resources.meal === 4 &&
        sCrisis.resources.silver === silverBefore - 60 &&
        sCrisis.trader.stock?.meal === 6,
      'emergency food trade debits exact silver and trader stock and credits colony meals'
    );
    // Replay same tradeId must fail with zero mutation
    const dupBuy = executeEmergencyFoodTrade(sCrisis, 4, { tradeId: 'crisis-buy-01' });
    check(
      !dupBuy.ok && sCrisis.resources.meal === 4 && sCrisis.resources.silver === silverBefore - 60,
      'duplicate tradeId rejected cleanly with zero double-billing'
    );
    // Over-buying beyond trader stock or silver fails cleanly
    const overBuy = executeEmergencyFoodTrade(sCrisis, 50);
    check(!overBuy.ok && sCrisis.resources.meal === 4, 'over-stock trade fails with zero mutation');

    // Scenario C: Ripening crop beats starvation comfortably -> WAIT FOR HARVEST (save silver!)
    const sWait = makeColonyFixture(15883);
    placeStructure(sWait, 14, 12, 'stove', 120, 120);
    sWait.resources.meal = 6; // 3 colonists * 2 meals/day = 24h meal stock!
    sWait.resources.raw_food = 0;
    sWait.resources.silver = 180;
    sWait.tiles[12][16].zone = 'grow';
    sWait.tiles[12][16].natural = 'crop_rice';
    sWait.tiles[12][16].crop = 'tomato'; // fast crop
    sWait.tiles[12][16].cropGrowth = 0.85; // ripens in ~1h!
    sWait.gridVersion = (sWait.gridVersion ?? 0) + 1;
    sWait.trader = {
      available: true,
      leavesAt: sWait.gameTime + 40,
      name: 'Passing Merchant',
      stock: { meal: 10 },
      traderSilver: 200,
    };

    const planC = forecastFoodSupplyAndTrade(sWait);
    check(
      planC.shortageForecast.shouldWaitForHarvest &&
        !planC.shortageForecast.shouldBuyFromTrader &&
        planC.verdict === 'wait_for_harvest',
      'holds silver and waits for fast ripening harvest when meal stock safely bridges the gap'
    );

    // Scenario D: Safety filter rejects hostile-guarded berries & unarmed hunting, picks safe alternative
    const sDanger = makeColonyFixture(15884);
    placeStructure(sDanger, 14, 12, 'stove', 120, 120);
    sDanger.resources.meal = 0;
    sDanger.resources.raw_food = 0;
    sDanger.resources.silver = 0;
    // Ripe berry bush right next to a raider (unsafe!)
    sDanger.tiles[12][18].natural = 'berry_bush';
    sDanger.tiles[12][18].cropGrowth = 1;
    sDanger.pawns.push(makeHostilePawn('raider-1', 'raider', 19, 12, 'Raider Scout'));
    // Unarmed colonists + wildlife (unsafe hunt!)
    for (const p of sDanger.pawns.filter((x) => x.faction === 'colony')) {
      p.weapon = 'fists';
    }
    sDanger.pawns.push(makeHostilePawn('elk-1', 'wildlife', 25, 12, 'Wild Elk'));
    // Safe ripe crop right at camp away from raider
    sDanger.tiles[12][6].zone = 'grow';
    sDanger.tiles[12][6].natural = 'crop_rice';
    sDanger.tiles[12][6].crop = 'rice';
    sDanger.tiles[12][6].cropGrowth = 1;
    sDanger.gridVersion = (sDanger.gridVersion ?? 0) + 1;

    const planD = planTimeToFood(sDanger);
    const forageD = planD.paths.find((p) => p.kind === 'wild_forage')!;
    const huntD = planD.paths.find((p) => p.kind === 'safe_hunt')!;
    const cropD = planD.paths.find((p) => p.kind === 'ripening_crop')!;
    check(
      !forageD.safe && !huntD.safe && cropD.safe && planD.fastestSafePath?.kind === 'ripening_crop',
      'rejects hostile-guarded foraging and unarmed hunting in favor of safe harvest path'
    );

    // Scenario E: Winter freeze blocks outdoor unripe crops
    const sWinter = makeColonyFixture(15885);
    sWinter.biome = 'tundra';
    sWinter.season = 'winter';
    sWinter.weather = { type: 'cold_snap', endsAt: 99999 };
    sWinter.tiles[12][18].zone = 'grow';
    sWinter.tiles[12][18].natural = 'crop_rice';
    sWinter.tiles[12][18].crop = 'rice';
    sWinter.tiles[12][18].cropGrowth = 0.5;
    sWinter.gridVersion = (sWinter.gridVersion ?? 0) + 1;
    const planW = planTimeToFood(sWinter);
    const cropW = planW.paths.find((p) => p.kind === 'ripening_crop')!;
    check(
      !cropW.available && cropW.reason.toLowerCase().includes('frozen'),
      'outdoor unripe crops are recognized as frozen in winter cold snap'
    );
  }

  // =========================================================================
  // 2. RF-185: Long-Haul Warehouse Distance Optimizer
  // =========================================================================
  {
    const s = makeColonyFixture(15886);
    // Central stockpile at (10, 10)..(12, 12)
    for (let y = 10; y <= 12; y++) {
      for (let x = 10; x <= 12; x++) {
        s.tiles[y][x].zone = 'stockpile';
      }
    }
    // Nearby farm & workshop (short haul)
    s.tiles[14][11].zone = 'grow';
    placeStructure(s, 13, 11, 'stove', 120, 120);
    s.gridVersion = (s.gridVersion ?? 0) + 1;

    const shortAudit = auditLongHaulLogistics(s, { distanceThreshold: 12 });
    check(
      !shortAudit.exceedsThreshold &&
        shortAudit.proposal === null &&
        shortAudit.avgOneWayDistance < 6,
      'compact layout does not trigger unnecessary intermediate warehouse proposal'
    );

    // Now add distant farms, mine designations, and workshop cluster at x=44..48, y=30..34
    for (let y = 30; y <= 33; y++) {
      for (let x = 44; x <= 47; x++) {
        s.tiles[y][x].zone = 'grow';
      }
    }
    s.tiles[31][50].natural = 'steel_ore';
    s.tiles[31][50].designation = 'mine';
    s.tiles[32][50].natural = 'steel_ore';
    s.tiles[32][50].designation = 'mine';
    placeStructure(s, 46, 35, 'forge', 120, 120);
    placeStructure(s, 48, 35, 'mill', 120, 120);
    recordHaulTrip(s, 'mine', 50, 31, 11, 11);
    s.gridVersion = (s.gridVersion ?? 0) + 1;

    const longAudit = auditLongHaulLogistics(s, { distanceThreshold: 12 });
    check(
      longAudit.exceedsThreshold &&
        longAudit.avgOneWayDistance > 12 &&
        longAudit.proposal !== null &&
        longAudit.byCategory.farm.count > 0 &&
        longAudit.byCategory.mine.count > 0 &&
        longAudit.byCategory.workshop.count > 0,
      'detects long-haul distances across farms, mines, and workshops and proposes intermediate warehouse'
    );

    const prop = longAudit.proposal!;
    check(
      prop.beforeAvgRoundTrip > prop.afterAvgRoundTrip &&
        prop.roundTripSavingsTiles > 20 &&
        prop.roundTripSavingsPct > 40 &&
        prop.dailyTilesSaved > 0 &&
        prop.hoursSavedPerDay > 0 &&
        prop.servedSourcesCount >= 4,
      'computes concrete positive before/after round-trip savings and daily hours saved'
    );

    // Apply proposal -> paints real stockpile tiles and reduces actual measured haul distance!
    const applied = applyWarehouseProposal(s, prop.id, { paintStockpileZone: true });
    check(applied.ok && applied.tilesDesignated >= 4 && prop.status === 'built', 'warehouse proposal applies cleanly');

    const postAudit = auditLongHaulLogistics(s, { distanceThreshold: 12 });
    check(
      postAudit.avgRoundTripDistance < longAudit.avgRoundTripDistance * 0.5 &&
        !postAudit.exceedsThreshold,
      'post-build haul audit confirms real round-trip distance drops below threshold'
    );
  }

  // =========================================================================
  // 3. RF-088: Integrated Maintenance & Economy Balance
  // =========================================================================
  {
    const s = makeColonyFixture(15887);
    s.resources.wood = 4; // intentionally tight wood buffer
    s.resources.steel = 15;
    s.resources.raw_food = 5;
    s.wardrobe!.cloth = 1;

    // 1. Farms + damaged irrigator
    for (let x = 15; x <= 22; x++) {
      s.tiles[15][x].zone = 'grow';
    }
    placeStructure(s, 18, 14, 'irrigator', 60, 120);

    // 3. Warehouse shelves + damaged cooler
    s.tiles[10][10].zone = 'stockpile';
    placeStructure(s, 10, 11, 'shelf', 80, 80);
    placeStructure(s, 11, 11, 'cooler', 45, 100);

    // 4. Workshops (forge damaged, mill healthy, stove healthy)
    placeStructure(s, 13, 14, 'forge', 50, 120);
    placeStructure(s, 14, 14, 'mill', 120, 120);
    placeStructure(s, 15, 14, 'stove', 120, 120);

    // 5. Gear wear (worn coat <75%, work gear, armor, tracked lineage weapon)
    const [p1, p2] = s.pawns;
    p1.worn = { id: 'coat-1', maker: p2.id, madeFor: p1.id, tint: '#886', condition: 52, pattern: 'parka' };
    p1.hasArmor = true;
    p1.workGear = { id: 'gear-1', kind: 'belt', maker: p2.id, madeFor: p1.id };
    const trackedBlade = registerCraftedItem(s, {
      category: 'weapon',
      baseKind: 'rifle',
      name: 'Frontier Carbine',
      makerId: p2.id,
      makerName: p2.name,
      quality: 'fine',
      materialsUsed: { steel: 15 },
    });
    equipTrackedItem(s, trackedBlade.id, p1);
    wearTrackedItem(s, trackedBlade.id, 40);

    // 2. Livestock override passed cleanly
    const audit = auditIntegratedMaintenance(s, {
      livestockOverride: {
        penCount: 2,
        animalCount: 5,
        dailyFeedUnits: 6.5,
        dailyMilkOrEggYield: 6,
        dailyWoolYield: 3,
      },
    });

    check(
      audit.categories.farms.assetCount === 9 &&
        audit.categories.livestock_pens.assetCount === 7 &&
        audit.categories.warehouses.assetCount >= 2 &&
        audit.categories.workshop_tools.assetCount === 3 &&
        audit.categories.gear_wear.assetCount >= 5,
      'audits all five maintenance domains (farms, livestock pens, warehouses, workshop tools, gear wear)'
    );
    check(
      (audit.totalDailyResourceCost.wood ?? 0) > 0 &&
        (audit.totalDailyResourceCost.steel ?? 0) > 0 &&
        (audit.totalDailyResourceCost.raw_food ?? 0) > 0 &&
        (audit.totalDailyResourceCost.cloth ?? 0) > 0 &&
        audit.totalDailySilverCost > 0 &&
        audit.totalDailyLaborHours > 0 &&
        audit.laborUtilizationRatio > 0,
      'aggregates unified daily resource demand, silver equivalent, and labor utilization'
    );
    check(
      (audit.totalImmediateRepairCost.steel ?? 0) > 0 &&
        (audit.totalImmediateRepairCost.cloth ?? 0) >= 1 &&
        audit.bottlenecks.some((b) => b.kind === 'resource' && (b.resource === 'wood' || b.resource === 'raw_food')),
      'flags immediate repair backlog and tight resource runway bottlenecks'
    );

    // Maintenance upkeep execution: insufficient stock fails cleanly with zero mutation
    const failMaint = executeMaintenanceUpkeep(s, 'workshop_tools', { wood: 20 });
    check(!failMaint.ok && s.resources.wood === 4, 'underfunded maintenance fails with zero mutation');

    // Valid gear upkeep debits cloth and repairs damaged coats
    const okMaint = executeMaintenanceUpkeep(
      s,
      'gear_wear',
      { cloth: 1 },
      { repairDamagedCoats: true, note: 'Mended parka' }
    );
    check(
      okMaint.ok && s.wardrobe!.cloth === 0 && p1.worn.condition === 100,
      'gear maintenance debits exact cloth and restores damaged coat condition'
    );
  }

  // =========================================================================
  // 4. RF-255: Expert Knowledge Manuals
  // =========================================================================
  {
    const s = makeColonyFixture(15888);
    const [masterSmith, retiringMedic, junior] = s.pawns;
    masterSmith.skills.construction = 12; // masterwork threshold
    masterSmith.skills.medical = 3;
    retiringMedic.skills.construction = 3;
    retiringMedic.skills.medical = 9;
    junior.skills.construction = 3;
    junior.skills.medical = 2;
    junior.passions = {
      shooting: 0,
      melee: 0,
      construction: 2,
      mining: 0,
      growing: 0,
      cooking: 0,
      medical: 1,
      intellectual: 1,
    };

    // Succession risk detects sole specialists before manuals are written
    const risksBefore = assessKnowledgeSuccessionRisk(s);
    check(
      risksBefore.some((r) => r.skill === 'construction' && !r.hasManual) &&
        risksBefore.some((r) => r.skill === 'medical' && !r.hasManual),
      'identifies single-point-of-failure specialists lacking manuals'
    );

    // Low-skill junior cannot write a manual
    s.resources.wood = 10;
    const lowSkillWrite = writeExpertManual(s, junior, 'construction');
    check(
      !lowSkillWrite.ok && s.resources.wood === 10,
      `specialist skill < ${EXPERT_MANUAL_MIN_SKILL} rejected with zero wood spent`
    );

    // Zero wood fails cleanly
    s.resources.wood = 0;
    const zeroWoodWrite = writeExpertManual(s, masterSmith, 'construction');
    check(!zeroWoodWrite.ok && s.resources.wood === 0, 'writing manual without wood fails cleanly');

    // Write masterwork construction manual (with techId: 'metallurgy') and standard medical manual
    s.resources.wood = 10;
    s.research.unlocked.metallurgy = false;
    s.research.progress.metallurgy = 0;
    const smithManualRes = writeExpertManual(s, masterSmith, 'construction', {
      techId: 'metallurgy',
    });
    const medManualRes = writeExpertManual(s, retiringMedic, 'medical', {
      techId: 'medicine_craft',
    });

    check(
      smithManualRes.ok &&
        smithManualRes.manual?.quality === 'masterwork' &&
        smithManualRes.manual.targetSkillCap === 10 &&
        medManualRes.ok &&
        medManualRes.manual?.quality === 'standard' &&
        s.resources.wood === 10 - EXPERT_MANUAL_WOOD_COST * 2,
      'high-skill specialists author durable manuals with accurate quality, cap, and exact wood debit'
    );

    // Duplicate manual at same skill level is blocked
    const dupWrite = writeExpertManual(s, masterSmith, 'construction');
    check(!dupWrite.ok, 'prevents duplicate manual at same author skill level');

    // Succession risk now reflects preserved manuals
    const risksAfter = assessKnowledgeSuccessionRisk(s);
    check(
      risksAfter.some((r) => r.skill === 'construction' && r.hasManual),
      'succession risk recognizes written manual'
    );

    // Self-study blocked
    const selfStudy = studyExpertManual(s, masterSmith, smithManualRes.manual!.id);
    check(!selfStudy.ok, 'author cannot study their own manual for extra skill');

    // NOW: masterSmith DIES and retiringMedic RETIRES (removed from pawns)!
    masterSmith.dead = true;
    s.pawns = s.pawns.filter((p) => p.id !== retiringMedic.id);

    const survivingManuals = listExpertManuals(s);
    const smithManual = getExpertManual(s, smithManualRes.manual!.id)!;
    const medManual = getExpertManual(s, medManualRes.manual!.id)!;
    check(
      survivingManuals.length === 2 &&
        smithManual.authorStatus === 'deceased' &&
        smithManual.preservedAfterAuthorLoss &&
        medManual.authorStatus === 'retired' &&
        medManual.preservedAfterAuthorLoss,
      'manuals survive author death and retirement with preserved archival flags'
    );

    // Junior studies deceased masterSmith's manual -> recovers skill AND metallurgy tech!
    const study1 = studyExpertManual(s, junior, smithManual.id);
    check(
      study1.ok &&
        study1.authorWasLost &&
        study1.levelBefore === 3 &&
        study1.levelAfter === 5 && // masterwork + passion >= 1 + gap >= 3 -> +2
        junior.skills.construction === 5 &&
        study1.techProgressAdded === 35 &&
        s.research.progress.metallurgy === 35 &&
        smithManual.durability === 96,
      'junior studies deceased master manual to recover craft skill and tech progress'
    );

    // Same-day study spam is blocked cleanly
    const sameDaySpam = studyExpertManual(s, junior, smithManual.id);
    check(!sameDaySpam.ok && junior.skills.construction === 5, 'blocks same-day study spam');

    // Advance days so junior studies repeatedly -> unlocks metallurgy & caps strictly at targetSkillCap (10)
    for (let d = 1; d <= 8; d++) {
      s.day += 1;
      studyExpertManual(s, junior, smithManual.id);
    }
    check(
      junior.skills.construction === smithManual.targetSkillCap &&
        Boolean(s.research.unlocked.metallurgy),
      'multi-day study recovers metallurgy unlock and caps skill strictly at targetSkillCap'
    );

    // Once at cap + tech unlocked, further study rejects cleanly (no infinite inflation)
    s.day += 1;
    const overCap = studyExpertManual(s, junior, smithManual.id);
    check(
      !overCap.ok && junior.skills.construction === smithManual.targetSkillCap,
      'cannot exceed manual targetSkillCap'
    );

    // Junior also studies retired medic's manual
    const medStudy = studyExpertManual(s, junior, medManual.id);
    check(
      medStudy.ok && medStudy.authorWasLost && junior.skills.medical === 3,
      'junior studies retired specialist manual cleanly'
    );

    // Repair worn manual with 1 wood
    const woodBeforeRep = s.resources.wood;
    const repRes = repairExpertManual(s, smithManual.id);
    check(
      repRes.ok && smithManual.durability === 100 && s.resources.wood === woodBeforeRep - 1,
      'repairExpertManual restores durability for 1 wood'
    );
  }

  // =========================================================================
  // 5A. RF-197: Social / Status / Taste Garment Styling
  // =========================================================================
  {
    const s = makeColonyFixture(15889);
    const [mayor, pragmatist] = s.pawns;
    mayor.isMayor = true;
    mayor.trait = 'Charismatic';
    pragmatist.isMayor = false;
    pragmatist.trait = 'Stoic Grit';
    s.wardrobe!.cloth = 4;

    // Register styled garments with real cloth upgrade cost
    const regRegalia = registerStyledGarment(s, {
      garmentId: 'coat-civic-1',
      label: 'Civic Ceremonial Mantle',
      motif: 'civic_emblem',
      statusTier: 'ceremonial',
      palette: 'indigo',
      clothUpgradeCost: 2,
    });
    const regWork = registerStyledGarment(s, {
      garmentId: 'coat-work-1',
      label: 'Frontier Work Coat',
      motif: 'frontier_plain',
      statusTier: 'workwear',
      palette: 'charcoal',
      clothUpgradeCost: 1,
    });
    const regFest = registerStyledGarment(s, {
      garmentId: 'coat-fest-1',
      label: 'Crimson Festival Brocade',
      motif: 'festival_brocade',
      statusTier: 'artisan',
      palette: 'crimson',
      clothUpgradeCost: 1,
    });
    // Cloth now 0 -> next paid upgrade must fail cleanly
    const failCloth = registerStyledGarment(s, {
      garmentId: 'coat-fail',
      motif: 'guild_trim',
      statusTier: 'artisan',
      clothUpgradeCost: 2,
    });
    check(
      regRegalia.ok && regWork.ok && regFest.ok && !failCloth.ok && s.wardrobe!.cloth === 0,
      'garment styling enforces real cloth conservation'
    );

    // Customize mayor taste to ensure crisp preference contrast
    setColonistStyleTaste(s, mayor.id, {
      preferredMotifs: ['civic_emblem', 'festival_brocade'],
      dislikedMotifs: ['frontier_plain'],
      preferredStatus: 'ceremonial',
      preferredPalette: ['indigo', 'crimson'],
      practicalityBias: 0.2,
    });

    const mayorCivicCouncil = evaluateGarmentStyleFit(s, mayor, regRegalia.record!, 'council');
    const mayorWorkCouncil = evaluateGarmentStyleFit(s, mayor, regWork.record!, 'council');
    const pragWorkShift = evaluateGarmentStyleFit(s, pragmatist, regWork.record!, 'work_shift');
    const pragRegaliaShift = evaluateGarmentStyleFit(s, pragmatist, regRegalia.record!, 'work_shift');
    const pragFestShift = evaluateGarmentStyleFit(s, pragmatist, regFest.record!, 'work_shift');

    check(
      mayorCivicCouncil.tasteAlignment > mayorWorkCouncil.tasteAlignment &&
        mayorCivicCouncil.statusAlignment > mayorWorkCouncil.statusAlignment &&
        mayorCivicCouncil.socialImpression > mayorWorkCouncil.socialImpression &&
        mayorCivicCouncil.boundedMoodDelta > mayorWorkCouncil.boundedMoodDelta,
      'mayor at council gets higher taste, status, social, and mood scores in civic ceremonial regalia than plain workwear'
    );
    check(
      pragWorkShift.boundedMoodDelta > pragRegaliaShift.boundedMoodDelta &&
        pragWorkShift.boundedMoodDelta > pragFestShift.boundedMoodDelta,
      'stoic pragmatist on work shift prefers rugged workwear over ceremonial or brocade attire'
    );

    for (const ev of [mayorCivicCouncil, mayorWorkCouncil, pragWorkShift, pragRegaliaShift, pragFestShift]) {
      check(
        ev.boundedMoodDelta >= GARMENT_STYLE_MOOD_MIN &&
          ev.boundedMoodDelta <= GARMENT_STYLE_MOOD_MAX &&
          ev.boundedOpinionDelta >= GARMENT_STYLE_OPINION_MIN &&
          ev.boundedOpinionDelta <= GARMENT_STYLE_OPINION_MAX,
        `garment styling mood (${ev.boundedMoodDelta}) and opinion (${ev.boundedOpinionDelta}) stay strictly bounded`
      );
    }

    // Applying garment mood uses single non-stacking thought
    applyGarmentStyleMood(s, mayor, 'coat-civic-1', 'council');
    applyGarmentStyleMood(s, mayor, 'coat-fest-1', 'festival');
    const styleThoughts = mayor.thoughts.filter((t) => t.id === 'garment_style_fit');
    check(
      styleThoughts.length === 1 &&
        styleThoughts[0].moodDelta >= GARMENT_STYLE_MOOD_MIN &&
        styleThoughts[0].moodDelta <= GARMENT_STYLE_MOOD_MAX,
      'garment style thought replaces cleanly without stacking'
    );
  }

  // =========================================================================
  // 5B. RF-291: Festive & Medical Menu Diversity
  // =========================================================================
  {
    const s = makeColonyFixture(15890);
    const [cook, patient, celebrant] = s.pawns;
    patient.hp = 45;
    patient.bleeding = 2;
    patient.illness = { name: 'Frontier Fever', severity: 0.4, immunity: 0.3 };

    // Anonymous raw_food cannot satisfy named specialty ingredients
    s.resources.raw_food = 12;
    s.resources.medicine = 2;
    check(
      !checkSpecialtyDishFeasibility(s, 'harvest_banquet_platter').feasible &&
        !checkSpecialtyDishFeasibility(s, 'yarrow_restorative_broth').feasible,
      'anonymous raw_food cannot masquerade as named festive/medical ingredients'
    );
    const anonFail = prepareSpecialtyDish(s, cook, 'yarrow_restorative_broth');
    check(
      !anonFail.ok && s.resources.raw_food === 12 && s.resources.medicine === 2 && s.resources.meal === 0,
      'failed specialty cook leaves all stocks untouched'
    );

    // Gather real named ingredients for both festive and medical dishes
    s.resources.raw_food = 0;
    s.resources.medicine = 2;
    gatherIngredient(s, 'wheat', 2);
    gatherIngredient(s, 'meat', 2);
    gatherIngredient(s, 'squash', 2);
    gatherIngredient(s, 'tomato', 2);
    gatherIngredient(s, 'barley', 2);
    gatherIngredient(s, 'berries', 2);

    // Recommendation adapts to convalescence vs festival occasion
    const recMed = recommendSpecialtyMenu(s, { occasion: 'everyday' });
    const recFest = recommendSpecialtyMenu(s, { occasion: 'festival' });
    check(
      recMed.category === 'medical' && recMed.convalescingCount === 1,
      'recommends medical convalescent dish when a colonist is wounded/ill'
    );
    check(
      recFest.category === 'festive',
      'recommends festive celebratory dish for festival occasion'
    );

    // Prepare Yarrow Restorative Broth (2 raw: 1 barley + 1 berries, 1 medicine)
    const rawBeforeMed = s.resources.raw_food;
    const prepMed = prepareSpecialtyDish(s, cook, 'yarrow_restorative_broth', {
      orderId: 'dish-med-01',
    });
    check(
      prepMed.ok &&
        s.resources.raw_food === rawBeforeMed - 2 &&
        s.resources.medicine === 1 &&
        s.resources.meal === 1 &&
        pantry(s).barley === 1 &&
        pantry(s).berries === 1,
      'preparing medical broth debits exact raw_food, named pantry ingredients, and medicine'
    );
    // Idempotency guard on dish orderId
    const dupDish = prepareSpecialtyDish(s, cook, 'yarrow_restorative_broth', {
      orderId: 'dish-med-01',
    });
    check(!dupDish.ok && s.resources.medicine === 1, 'duplicate dish orderId rejected');

    // Prepare 2 Harvest Banquet Platters (4 raw each: wheat, meat, squash, tomato)
    const prepFest1 = prepareSpecialtyDish(s, cook, 'harvest_banquet_platter');
    const prepFest2 = prepareSpecialtyDish(s, cook, 'harvest_banquet_platter');
    check(prepFest1.ok && prepFest2.ok && s.resources.meal === 3, 'prepared 2 festive banquet platters');

    // Serve medical broth to convalescing patient
    const immBefore = patient.illness!.immunity;
    const serveMed = serveSpecialtyDish(s, patient, 'yarrow_restorative_broth', {
      occasion: 'convalescence',
    });
    check(
      serveMed.ok &&
        serveMed.category === 'medical' &&
        serveMed.healRateMult > 1.2 &&
        serveMed.healRateMult <= SPECIALTY_HEAL_MULT_CAP &&
        serveMed.immunityRateMult > 1.15 &&
        serveMed.immunityRateMult <= SPECIALTY_IMMUNITY_MULT_CAP &&
        serveMed.recoveryHours <= SPECIALTY_RECOVERY_HOURS_CAP &&
        serveMed.boundedMoodDelta <= SPECIALTY_MENU_MOOD_CAP &&
        patient.illness!.immunity > immBefore,
      'medical broth grants bounded convalescent heal/immunity boost and gentle immunity progress'
    );

    // Serve festive banquet platter at festival to celebrant
    const serveFest1 = serveSpecialtyDish(s, celebrant, 'harvest_banquet_platter', {
      occasion: 'festival',
    });
    check(
      serveFest1.ok &&
        serveFest1.category === 'festive' &&
        serveFest1.boundedMoodDelta === SPECIALTY_MENU_MOOD_CAP &&
        serveFest1.socialOpinionBonus >= 3 &&
        serveFest1.healRateMult < serveMed.healRateMult,
      'festive dish grants bounded celebratory mood/social boost while medical dish grants stronger healing'
    );

    // Repeated festive serving applies diminishing returns & non-stacking thought
    const serveFest2 = serveSpecialtyDish(s, celebrant, 'harvest_banquet_platter', {
      occasion: 'festival',
    });
    const menuThoughts = celebrant.thoughts.filter((t) => t.id === 'specialty_menu_meal');
    check(
      serveFest2.ok &&
        serveFest2.repeatedPenaltyApplied &&
        serveFest2.boundedMoodDelta < serveFest1.boundedMoodDelta &&
        menuThoughts.length === 1 &&
        menuThoughts[0].moodDelta <= SPECIALTY_MENU_MOOD_CAP &&
        s.resources.meal === 0,
      'repeated specialty serving applies diminishing returns with single non-stacking bounded thought'
    );

    // Recovery effect decays cleanly over elapsed hours
    const effBefore = getActiveDietaryRecoveryEffect(s, patient.id);
    check(effBefore !== null && effBefore.remainingHours === 12, 'active dietary recovery tracked');
    advanceSpecialtyRecoveryEffects(s, 7);
    const effMid = getActiveDietaryRecoveryEffect(s, patient.id);
    check(effMid !== null && effMid.remainingHours === 5, 'recovery hours decay deterministically');
    advanceSpecialtyRecoveryEffects(s, 10);
    check(
      getActiveDietaryRecoveryEffect(s, patient.id) === null,
      'expired dietary recovery clears cleanly'
    );
  }

  // =========================================================================
  // 6. FULL SAVE / RELOAD ROUND-TRIP & CORRUPT-INPUT SAFETY
  // =========================================================================
  {
    const s = makeColonyFixture(15891);
    const [expert, junior] = s.pawns;
    expert.skills.mining = 11;
    junior.skills.mining = 3;
    s.resources.wood = 20;
    s.resources.silver = 200;
    s.resources.medicine = 2;
    s.wardrobe!.cloth = 3;
    s.trader = {
      available: true,
      leavesAt: s.gameTime + 60,
      name: 'Persistence Caravan',
      stock: { meal: 10 },
      traderSilver: 100,
    };

    // Populate all 5 subsystems in ledger
    planTimeToFood(s);
    executeEmergencyFoodTrade(s, 2, { tradeId: 'save-trade-01' });
    recordHaulTrip(s, 'mine', 48, 30, 10, 10);
    s.tiles[10][10].zone = 'stockpile';
    s.tiles[30][48].natural = 'steel_ore';
    s.tiles[30][48].designation = 'mine';
    s.gridVersion = (s.gridVersion ?? 0) + 1;
    const haulAudit = auditLongHaulLogistics(s, { distanceThreshold: 12 });
    executeMaintenanceUpkeep(s, 'farms', { wood: 1 });
    const manualRes = writeExpertManual(s, expert, 'mining', { techId: 'metallurgy' });
    expert.dead = true; // Specialist dies BEFORE save!

    registerStyledGarment(s, {
      garmentId: 'save-garment-1',
      motif: 'guild_trim',
      statusTier: 'artisan',
      palette: 'sage',
      clothUpgradeCost: 1,
    });
    setColonistStyleTaste(s, junior.id, {
      preferredMotifs: ['guild_trim'],
      dislikedMotifs: ['festival_brocade'],
      preferredStatus: 'artisan',
      preferredPalette: ['sage'],
      practicalityBias: 0.45,
    });
    gatherIngredient(s, 'barley', 2);
    gatherIngredient(s, 'berries', 2);
    prepareSpecialtyDish(s, junior, 'yarrow_restorative_broth', { orderId: 'save-dish-01' });
    prepareSpecialtyDish(s, junior, 'yarrow_restorative_broth');
    junior.hp = 50;
    serveSpecialtyDish(s, junior, 'yarrow_restorative_broth', { occasion: 'convalescence' });

    const serialized = serializeSupplyLogistics15(s);
    const reloaded = reloadGameState(s);
    restoreSupplyLogistics15(reloaded, serialized);

    const ledgerR = getSupplyLogistics15Ledger(reloaded);
    const reloadedManual = getExpertManual(reloaded, manualRes.manual!.id);
    const reloadedJunior = reloaded.pawns.find((p) => p.id === junior.id)!;

    check(
      ledgerR.tradeHistory.length === 1 &&
        ledgerR.haulTrips.length === 1 &&
        ledgerR.warehouseProposals.length === (haulAudit.proposal ? 1 : 0) &&
        ledgerR.maintenanceLog.length === 1 &&
        !!reloadedManual &&
        reloadedManual.authorStatus === 'deceased' &&
        reloadedManual.preservedAfterAuthorLoss &&
        getStyledGarment(reloaded, 'save-garment-1')?.motif === 'guild_trim' &&
        getColonistStyleTaste(reloaded, reloadedJunior).preferredMotifs[0] === 'guild_trim' &&
        ledgerR.preparedSpecialtyMeals.length === 1 &&
        getActiveDietaryRecoveryEffect(reloaded, reloadedJunior.id) !== null,
      'all SupplyLogistics15 subsystems survive full save/reload intact'
    );

    // Post-reload: idempotency guards still hold AND junior can still study deceased specialist's manual
    const replayTrade = executeEmergencyFoodTrade(reloaded, 2, { tradeId: 'save-trade-01' });
    const replayDish = prepareSpecialtyDish(reloaded, reloadedJunior, 'yarrow_restorative_broth', {
      orderId: 'save-dish-01',
    });
    const postReloadStudy = studyExpertManual(reloaded, reloadedJunior, reloadedManual!.id);

    check(
      !replayTrade.ok &&
        !replayDish.ok &&
        postReloadStudy.ok &&
        postReloadStudy.authorWasLost &&
        reloadedJunior.skills.mining === 4,
      'idempotency guards and deceased-specialist manual study work seamlessly after reload'
    );

    // Corrupt / wrong-version input fallback
    const badJson = deserializeSupplyLogistics15('{not-valid-json');
    const badVersion = deserializeSupplyLogistics15({ version: 99, manuals: [{ id: 'x' }] });
    check(
      badJson.version === 1 &&
        badJson.manuals.length === 0 &&
        badVersion.version === 1 &&
        badVersion.manuals.length === 0,
      'corrupt JSON and invalid schema versions fall back safely to empty ledger'
    );
  }

  return {
    assertions,
    detail:
      'v1.5.0 Supply, Trade, Food & Logistics · RF-131/RF-174 time-to-food planner & ripening harvest vs live trade forecast; RF-185 long-haul warehouse distance optimizer & concrete round-trip savings; RF-088 integrated 5-domain maintenance & economy balance; RF-255 durable expert manuals surviving death/retirement; RF-197 social/status/taste garment styling & RF-291 festive/medical menu diversity with bounded effects + full save/reload.',
  };
}
