import fs from 'node:fs';
import path from 'node:path';
import {
  ARCHITECTURE_EPOCHS,
  AUTODOOR_POWER_DRAW_W,
  AUTODOOR_SPEED_MULTIPLIER,
  BIOTECH_MECH_SPECS,
  GRAND_BLUEPRINTS,
  MAX_COLONY_HELPER_MECHS,
  MECH_GESTATOR_POWER_DRAW_W,
  MECHANIZED_AGRI_SPECS,
  UPGRADE_COSTS,
  computeWallUpgradeBatch,
  createInitialArchitecturalEvolutionState,
  deserializeArchitecturalEvolutionState,
  determineArchitectureTier,
  getGrandBlueprintForTier,
  getMechanizedFarmingOutput,
  planNextCivilizationExpansion,
  serializeArchitecturalEvolutionState,
  startMechGestation,
  startMechanizedAgriBuild,
  stepMechGestation,
  stepMechanizedAgriAssembly,
  type ActiveHelperMech,
  type ArchitecturalEvolutionState,
  type BiotechHelperMech,
  type CivilizationSnapshot,
  type GrandBlueprintId,
  type MechGestationJob,
  type MechanizedAgriInstance,
  type UpgradeableTile,
} from '../src/game/systems/architecturalEvolution';

export async function runWave33ArchitecturalEvolutionModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  function check(cond: boolean, message: string): void {
    assertions++;
    if (!cond) {
      failures.push(message);
      throw new Error(`FAIL [wave33ArchitecturalEvolutionModule]: ${message}`);
    }
  }

  // =========================================================================
  // 1. Civilization Architectural Epochs (Tier 1 -> 2 -> 3) & Core Specs
  // =========================================================================
  {
    check(ARCHITECTURE_EPOCHS[1].id === 'frontier_timber', 'Tier 1 epoch id is frontier_timber');
    check(ARCHITECTURE_EPOCHS[1].wallKind === 'wood_wall', 'Tier 1 wallKind is wood_wall');
    check(ARCHITECTURE_EPOCHS[1].floorKind === 'wood_floor', 'Tier 1 floorKind is wood_floor');

    check(ARCHITECTURE_EPOCHS[2].id === 'stone_masonry', 'Tier 2 epoch id is stone_masonry');
    check(ARCHITECTURE_EPOCHS[2].wallKind === 'stone_wall', 'Tier 2 wallKind is stone_wall');
    check(ARCHITECTURE_EPOCHS[2].floorKind === 'stone_floor', 'Tier 2 floorKind is stone_floor');
    check(
      ARCHITECTURE_EPOCHS[2].unlocks.includes('grand_family_estate') &&
        ARCHITECTURE_EPOCHS[2].unlocks.includes('double_bed') &&
        ARCHITECTURE_EPOCHS[2].unlocks.includes('royal_bed') &&
        ARCHITECTURE_EPOCHS[2].unlocks.includes('dresser') &&
        ARCHITECTURE_EPOCHS[2].unlocks.includes('end_table'),
      'Tier 2 unlocks 7x7 Grand Family Estates with double/royal bed, dresser & end table'
    );

    check(ARCHITECTURE_EPOCHS[3].id === 'steel_citadel', 'Tier 3 epoch id is steel_citadel');
    check(ARCHITECTURE_EPOCHS[3].wallKind === 'steel_wall', 'Tier 3 wallKind is steel_wall');
    check(
      ARCHITECTURE_EPOCHS[3].fortifiedWallKind === 'plasteel_wall',
      'Tier 3 fortifiedWallKind is plasteel_wall'
    );
    check(ARCHITECTURE_EPOCHS[3].doorKind === 'autodoor', 'Tier 3 doorKind is autodoor');

    check(UPGRADE_COSTS.woodWallToStone.stone === 6, 'Tier 2 wood_wall->stone_wall costs exact 6 Stone');
    check(UPGRADE_COSTS.woodFloorToStone.stone === 3, 'Tier 2 wood_floor->stone_floor costs exact 3 Stone');
    check(
      UPGRADE_COSTS.wallToSteelCitadel.steel === 10 &&
        UPGRADE_COSTS.wallToSteelCitadel.component === 1,
      'Tier 3 wall upgrade costs exact 10 Steel + 1 Component'
    );
    check(AUTODOOR_SPEED_MULTIPLIER === 4, 'Autodoor speed multiplier is 4x');
    check(AUTODOOR_POWER_DRAW_W === 50, 'Autodoor power draw is 50W');
    check(MAX_COLONY_HELPER_MECHS === 6, 'Biotech Helper Mech hard cap is 6');
    check(MECH_GESTATOR_POWER_DRAW_W === 200, 'Mech Gestator power draw is 200W');
  }

  // =========================================================================
  // 2. Wall/Floor/Door Upgrade Batches (Exact Real Costs & Zero Freebies)
  // =========================================================================
  {
    const starterTiles: UpgradeableTile[] = [
      { x: 10, y: 10, kind: 'wood_wall', role: 'perimeter' },
      { x: 11, y: 10, kind: 'wood_wall', role: 'perimeter' },
      { x: 12, y: 10, kind: 'wood_wall', role: 'hall' },
      { x: 13, y: 10, kind: 'wood_wall', role: 'interior' },
      { x: 10, y: 11, kind: 'wood_floor', role: 'interior' },
      { x: 11, y: 11, kind: 'wood_floor', role: 'interior' },
      { x: 12, y: 11, kind: 'wood_floor', role: 'interior' },
      { x: 13, y: 11, kind: 'stone_wall', role: 'perimeter' }, // already Tier 2
    ];
    const resTier2 = { wood: 50, stone: 40, steel: 10, component: 0 };
    const snapshotBefore = JSON.stringify({ starterTiles, resTier2 });

    // Tier 1 -> Tier 2 full affordable batch (4 wood walls * 6 = 24, 3 wood floors * 3 = 9 => 33 Stone)
    const batch2 = computeWallUpgradeBatch(starterTiles, 2, resTier2, 10);
    check(batch2.epochId === 'stone_masonry', 'Tier 2 batch reports stone_masonry epoch');
    check(batch2.eligibleCount === 7, 'Tier 2 ignores already-stone wall (7 eligible tiles)');
    check(batch2.upgrades.length === 7, 'Tier 2 upgrades all 7 eligible wood tiles');
    check(batch2.totalCost.stone === 33, `Exact Tier 2 cost 4*6 + 3*3 = 33 Stone (got ${batch2.totalCost.stone})`);
    check(
      batch2.totalCost.stone + batch2.remainingResources.stone === resTier2.stone,
      'Exact Stone conservation across Tier 2 wall/floor batch'
    );
    check(batch2.upgrades[0].role === 'perimeter' && batch2.upgrades[0].to === 'stone_wall', 'Perimeter wood walls upgrade first to stone_wall');
    check(batch2.upgrades[6].from === 'wood_floor' && batch2.upgrades[6].to === 'stone_floor', 'Wood floors upgrade to stone_floor');
    check(
      batch2.upgrades.every((u) => u.cost.stone + u.cost.steel + u.cost.component + u.cost.wood > 0),
      'Zero free upgrades in Tier 2 batch'
    );
    check(
      JSON.stringify({ starterTiles, resTier2 }) === snapshotBefore,
      'computeWallUpgradeBatch does not mutate caller inputs'
    );

    // Partial Stone budget (15 Stone => 2 walls (12) + 1 floor (3) = 15 Stone!)
    const partialBatch2 = computeWallUpgradeBatch(starterTiles, 2, { stone: 15 }, 10);
    check(partialBatch2.upgrades.length === 3, `Partial 15 Stone affords 2 walls + 1 floor (got ${partialBatch2.upgrades.length})`);
    check(partialBatch2.totalCost.stone === 15, 'Partial batch debits exact 15 Stone');
    check(partialBatch2.remainingResources.stone === 0, 'Partial batch leaves 0 Stone');
    check(partialBatch2.skippedInsufficientResources === 4, 'Partial batch skips remaining 4 tiles');

    // Insufficient resources rejection (2 Stone -> 0 upgrades, zero freebies!)
    const poorBatch2 = computeWallUpgradeBatch(starterTiles, 2, { stone: 2 }, 8);
    check(poorBatch2.upgrades.length === 0, '2 Stone rejects all Tier 2 upgrades (zero freebies)');
    check(poorBatch2.totalCost.stone === 0, 'Rejected batch debits 0 Stone');
    check(poorBatch2.blockedReason === 'insufficient_resources', 'Rejected batch reports insufficient_resources');
    check(poorBatch2.shortfall.stone >= 1, 'Rejected batch reports positive Stone shortfall');

    // Batch cap enforcement
    const cappedBatch2 = computeWallUpgradeBatch(starterTiles, 2, { stone: 200 }, 3);
    check(cappedBatch2.upgrades.length === 3, 'Batch cap strictly limits to 3 tiles');
    check(cappedBatch2.deferredByBatchCap === 4, 'Reports 4 deferred tiles due to batch cap');

    // Tier 2 -> Tier 3 Citadel Fortification (steel_wall / plasteel_wall + autodoor + sterile_floor)
    const tier2ColonyTiles: UpgradeableTile[] = [
      { x: 5, y: 5, kind: 'stone_wall', role: 'perimeter' },
      { x: 6, y: 5, kind: 'stone_wall', role: 'hall' },
      { x: 7, y: 5, kind: 'door', role: 'entry' },
      { x: 8, y: 5, kind: 'stone_floor', role: 'hospital' },
      { x: 9, y: 5, kind: 'steel_wall', role: 'hall' }, // already Tier 3
    ];
    const batch3 = computeWallUpgradeBatch(
      tier2ColonyTiles,
      3,
      { steel: 100, component: 10 },
      10
    );
    check(batch3.epochId === 'steel_citadel', 'Tier 3 batch reports steel_citadel epoch');
    check(batch3.upgrades.length === 4, 'Tier 3 upgrades perimeter wall, hall wall, door, and hospital floor');

    const perimUp = batch3.upgrades.find((u) => u.x === 5 && u.y === 5)!;
    const hallUp = batch3.upgrades.find((u) => u.x === 6 && u.y === 5)!;
    const doorUp = batch3.upgrades.find((u) => u.x === 7 && u.y === 5)!;
    const floorUp = batch3.upgrades.find((u) => u.x === 8 && u.y === 5)!;

    check(
      perimUp.to === 'plasteel_wall' && perimUp.cost.steel === 10 && perimUp.cost.component === 1,
      'Perimeter stone_wall upgrades to plasteel_wall for exact 10 Steel + 1 Component'
    );
    check(
      hallUp.to === 'steel_wall' && hallUp.cost.steel === 10 && hallUp.cost.component === 1,
      'Hall stone_wall upgrades to steel_wall for exact 10 Steel + 1 Component'
    );
    check(
      doorUp.to === 'autodoor' &&
        doorUp.speedMultiplier === 4 &&
        doorUp.powerDrawW === 50 &&
        doorUp.cost.steel === 12 &&
        doorUp.cost.component === 1,
      'Door upgrades to 4x-speed 50W autodoor for exact 12 Steel + 1 Component'
    );
    check(
      floorUp.to === 'sterile_floor' && floorUp.cost.steel === 4,
      'Hospital stone_floor upgrades to sterile_floor for exact 4 Steel'
    );
    check(batch3.totalCost.steel === 36, `Tier 3 batch total steel is 10+10+12+4=36 (got ${batch3.totalCost.steel})`);
    check(batch3.totalCost.component === 3, `Tier 3 batch total components is 3 (got ${batch3.totalCost.component})`);
    check(batch3.addedPowerDrawW === 50, 'Tier 3 batch accurately tracks +50W autodoor power draw');

    // Tier 3 rejection when Components = 0 (even with abundant Steel!)
    const noCompBatch3 = computeWallUpgradeBatch(
      tier2ColonyTiles.slice(0, 3),
      3,
      { steel: 500, component: 0 },
      10
    );
    check(noCompBatch3.upgrades.length === 0, '0 Components blocks all Tier 3 fortified wall & autodoor upgrades');
    check(noCompBatch3.shortfall.component === 1, 'Reports exact 1 Component shortfall');
    check(noCompBatch3.blockedReason === 'insufficient_resources', 'Reports insufficient_resources when missing Components');

    // Target Tier 1 returns no-op cleanly
    const baseBatch = computeWallUpgradeBatch(starterTiles, 1, { wood: 100, stone: 100 }, 8);
    check(baseBatch.upgrades.length === 0 && baseBatch.blockedReason === 'target_tier_is_base', 'Target Tier 1 safely returns 0 upgrades');
  }

  // =========================================================================
  // 3. All 5 Grand Monumental Room Blueprints (>= 7x5, Zero Tiny Boxes!)
  // =========================================================================
  {
    const expectedIds: GrandBlueprintId[] = [
      'grand_family_estate',
      'great_market_hall',
      'bionic_hospital_wing',
      'cathedral_temple_nave',
      'fortified_bastion',
    ];
    check(
      Object.keys(GRAND_BLUEPRINTS).length === 5,
      'GRAND_BLUEPRINTS exports all 5 monumental room blueprints'
    );

    for (const id of expectedIds) {
      const bp = GRAND_BLUEPRINTS[id];
      check(Boolean(bp), `Blueprint ${id} exists`);
      check(
        bp.width >= 7 && bp.height >= 5,
        `Blueprint ${id} (${bp.width}x${bp.height}) is >= 7x5 — zero tiny 3x3 boxes!`
      );
      check(
        bp.interiorArea === (bp.width - 2) * (bp.height - 2),
        `Blueprint ${id} interiorArea matches (w-2)*(h-2)`
      );
      check(
        bp.cells.length === bp.width * bp.height,
        `Blueprint ${id} defines every cell across its ${bp.width}x${bp.height} footprint`
      );

      // Verify zero duplicate coordinates, complete enclosure, >= 1 door, interior flooring
      const seen = new Set<string>();
      let doorCount = 0;
      let perimeterWallCount = 0;
      let interiorFloorCount = 0;
      for (const c of bp.cells) {
        const key = `${c.dx},${c.dy}`;
        check(!seen.has(key), `Blueprint ${id} has no duplicate cell at (${key})`);
        seen.add(key);
        check(
          c.dx >= 0 && c.dx < bp.width && c.dy >= 0 && c.dy < bp.height,
          `Blueprint ${id} cell (${key}) is within bounds`
        );
        const isPerim = c.dx === 0 || c.dy === 0 || c.dx === bp.width - 1 || c.dy === bp.height - 1;
        if (isPerim) {
          if (c.structure === 'door' || c.structure === 'autodoor') {
            doorCount++;
          } else {
            check(
              c.structure === 'stone_wall' ||
                c.structure === 'steel_wall' ||
                c.structure === 'plasteel_wall' ||
                c.structure === 'embrasure_wall',
              `Blueprint ${id} perimeter (${key}) has enclosing wall structure`
            );
            perimeterWallCount++;
          }
        } else {
          if (c.floor) interiorFloorCount++;
        }
      }
      check(doorCount >= 1, `Blueprint ${id} has >= 1 entrance door`);
      check(perimeterWallCount >= 16, `Blueprint ${id} has complete enclosed perimeter walls`);
      check(
        interiorFloorCount === bp.interiorArea,
        `Blueprint ${id} floors 100% of its ${bp.interiorArea} interior tiles`
      );
      const totalMat =
        bp.materialCost.wood +
        bp.materialCost.stone +
        bp.materialCost.steel +
        bp.materialCost.component;
      check(totalMat > 0, `Blueprint ${id} has non-zero real material cost`);
    }

    // Specific dimensions & signature furnishings for each blueprint
    const estate = GRAND_BLUEPRINTS.grand_family_estate;
    check(estate.width === 7 && estate.height === 7, 'grand_family_estate is 7x7');
    const estateStructs = new Set(estate.cells.map((c) => c.structure).filter(Boolean));
    check(
      estateStructs.has('double_bed') &&
        estateStructs.has('dresser') &&
        estateStructs.has('end_table') &&
        estateStructs.has('hearth_lamp') &&
        estateStructs.has('sculpture_plinth'),
      'grand_family_estate contains double_bed, dresser, end_table, hearth_lamp & sculpture_plinth'
    );

    const estateTier3 = getGrandBlueprintForTier('grand_family_estate', 3);
    const estateT3Structs = new Set(estateTier3.cells.map((c) => c.structure).filter(Boolean));
    check(
      estateT3Structs.has('royal_bed') &&
        estateT3Structs.has('steel_wall') &&
        estateT3Structs.has('autodoor') &&
        estateTier3.powerDrawW === AUTODOOR_POWER_DRAW_W,
      'Tier 3 Grand Family Estate upgrades to royal_bed, steel_wall & 50W autodoor'
    );

    const market = GRAND_BLUEPRINTS.great_market_hall;
    check(market.width === 9 && market.height === 7, 'great_market_hall is 9x7');
    const marketStructs = new Set(market.cells.map((c) => c.structure).filter(Boolean));
    check(
      marketStructs.has('table') &&
        marketStructs.has('trade_stall') &&
        marketStructs.has('shelf') &&
        marketStructs.has('lantern'),
      'great_market_hall contains table, trade_stall, shelf & lantern'
    );

    const hospital = GRAND_BLUEPRINTS.bionic_hospital_wing;
    check(hospital.width === 7 && hospital.height === 7, 'bionic_hospital_wing is 7x7');
    const hospitalStructs = new Set(hospital.cells.map((c) => c.structure).filter(Boolean));
    const hospitalFloors = new Set(hospital.cells.map((c) => c.floor).filter(Boolean));
    check(
      hospitalFloors.has('sterile_floor') &&
        hospitalStructs.has('hospital_bed') &&
        hospitalStructs.has('vitals_monitor') &&
        hospitalStructs.has('medicine_shelf') &&
        hospitalStructs.has('drug_lab') &&
        hospitalStructs.has('autodoor'),
      'bionic_hospital_wing contains sterile_floor, hospital_bed, vitals_monitor, medicine_shelf, drug_lab & autodoor'
    );

    const temple = GRAND_BLUEPRINTS.cathedral_temple_nave;
    check(temple.width === 9 && temple.height === 7, 'cathedral_temple_nave is 9x7');
    const templeStructs = new Set(temple.cells.map((c) => c.structure).filter(Boolean));
    const pewCount = temple.cells.filter((c) => c.structure === 'pew').length;
    check(
      templeStructs.has('altar') &&
        pewCount >= 8 &&
        templeStructs.has('lantern') &&
        templeStructs.has('relic_pedestal'),
      'cathedral_temple_nave contains central altar, >=8 pew seating rows, lanterns & relic_pedestals'
    );

    const bastion = GRAND_BLUEPRINTS.fortified_bastion;
    check(bastion.width === 7 && bastion.height === 5, 'fortified_bastion is 7x5');
    const bastionStructs = new Set(bastion.cells.map((c) => c.structure).filter(Boolean));
    const turretPadCount = bastion.cells.filter((c) => c.structure === 'turret_pad').length;
    check(
      bastionStructs.has('embrasure_wall') &&
        bastionStructs.has('sandbag') &&
        turretPadCount === 2 &&
        bastionStructs.has('power_switch'),
      'fortified_bastion contains embrasure_wall, sandbag, twin turret_pad (2) & power_switch'
    );

    const bastionTier3 = getGrandBlueprintForTier('fortified_bastion', 3);
    check(
      bastionTier3.cells.some((c) => c.structure === 'plasteel_wall') &&
        bastionTier3.cells.some((c) => c.structure === 'autodoor'),
      'Tier 3 Fortified Bastion upgrades masonry walls to plasteel_wall and rear door to autodoor'
    );
  }

  // =========================================================================
  // 4. Continuous Day 10 -> Day 28 -> Day 38 -> Day 60 Expansion Progression
  //    (Proving ZERO Day 28–38 Stall, Real Material Debits, Multi-Epoch Growth!)
  // =========================================================================
  {
    const sim: CivilizationSnapshot = {
      day: 10,
      population: 5,
      marriedCouples: 1,
      unlockedTech: ['stonecutting'],
      resources: { wood: 200, stone: 300, steel: 140, component: 10 },
      woodWallCount: 16,
      stoneWallCount: 0,
      steelWallCount: 0,
      woodFloorCount: 14,
      stoneFloorCount: 0,
      doorCount: 3,
      autodoorCount: 0,
      builtBlueprints: {},
      mechanizedAgriUnits: {},
      activeMechsCount: 0,
      activeGestationJobsCount: 0,
      activeMechsByKind: {},
      hasMechGestator: true,
      powerSurplusW: 600,
    };

    const executedByDay: Array<{ day: number; action: string; detail: string; tier: number }> = [];
    const actionsDay28To38: string[] = [];
    let reachedTier2Day = 0;
    let reachedTier3Day = 0;

    for (let day = 10; day <= 60; day += 2) {
      sim.day = day;
      // Realistic steady colony growth & industrial output (mining, stonecutting, deep drill, fabrication bench)
      sim.population = Math.min(14, 5 + Math.floor((day - 10) / 5));
      sim.marriedCouples = Math.min(4, 1 + Math.floor((day - 10) / 14));
      sim.resources.wood = (sim.resources.wood ?? 0) + 70;
      sim.resources.stone = (sim.resources.stone ?? 0) + 120;
      sim.resources.steel = (sim.resources.steel ?? 0) + (day >= 24 ? 140 : 50);
      sim.resources.component = (sim.resources.component ?? 0) + (day >= 24 ? 8 : 2);

      const plan = planNextCivilizationExpansion(sim);
      check(Boolean(plan.action) && plan.rationale.length > 10, `Day ${day} planner emits actionable plan`);

      if (plan.canExecuteNow) {
        // Debit exact real costs (zero freebies!)
        sim.resources.wood = (sim.resources.wood ?? 0) - plan.cost.wood;
        sim.resources.stone = (sim.resources.stone ?? 0) - plan.cost.stone;
        sim.resources.steel = (sim.resources.steel ?? 0) - plan.cost.steel;
        sim.resources.component = (sim.resources.component ?? 0) - plan.cost.component;
        check(
          (sim.resources.wood ?? 0) >= 0 &&
            (sim.resources.stone ?? 0) >= 0 &&
            (sim.resources.steel ?? 0) >= 0 &&
            (sim.resources.component ?? 0) >= 0,
          `Day ${day} real-cost deduction stays non-negative for ${plan.action}`
        );

        let detail: string = plan.action;
        if (plan.action === 'research_milestone' && plan.recommendedTech) {
          sim.unlockedTech = [...sim.unlockedTech, plan.recommendedTech];
          detail = `tech:${plan.recommendedTech}`;
        } else if (plan.action === 'upgrade_walls_to_stone' && plan.upgradeTileCount) {
          const n = Math.min(sim.woodWallCount, plan.upgradeTileCount);
          sim.woodWallCount -= n;
          sim.stoneWallCount += n;
          detail = `stone_walls:+${n}`;
        } else if (plan.action === 'upgrade_floors_to_stone' && plan.upgradeTileCount) {
          const n = Math.min(sim.woodFloorCount, plan.upgradeTileCount);
          sim.woodFloorCount -= n;
          sim.stoneFloorCount += n;
          detail = `stone_floors:+${n}`;
        } else if (plan.action === 'upgrade_walls_to_steel' && plan.upgradeTileCount) {
          const n = Math.min(sim.stoneWallCount + sim.woodWallCount, plan.upgradeTileCount);
          const fromStone = Math.min(sim.stoneWallCount, n);
          sim.stoneWallCount -= fromStone;
          sim.woodWallCount -= n - fromStone;
          sim.steelWallCount += n;
          detail = `steel_walls:+${n}`;
        } else if (plan.action === 'upgrade_doors_to_autodoor' && plan.upgradeTileCount) {
          const n = Math.min(sim.doorCount ?? 0, plan.upgradeTileCount);
          sim.doorCount = (sim.doorCount ?? 0) - n;
          sim.autodoorCount = (sim.autodoorCount ?? 0) + n;
          detail = `autodoors:+${n}`;
        } else if (
          (plan.action === 'build_grand_blueprint' ||
            plan.action === 'citadel_monument_expansion') &&
          plan.blueprintId
        ) {
          sim.builtBlueprints[plan.blueprintId] =
            (sim.builtBlueprints[plan.blueprintId] ?? 0) + 1;
          detail = `bp:${plan.blueprintId}`;
        } else if (plan.action === 'deploy_mechanized_agri' && plan.agriUnitId) {
          sim.mechanizedAgriUnits![plan.agriUnitId] =
            (sim.mechanizedAgriUnits![plan.agriUnitId] ?? 0) + 1;
          detail = `agri:${plan.agriUnitId}`;
        } else if (plan.action === 'gestate_helper_mech' && plan.mechKind) {
          sim.activeMechsCount = (sim.activeMechsCount ?? 0) + 1;
          sim.activeMechsByKind![plan.mechKind] =
            (sim.activeMechsByKind![plan.mechKind] ?? 0) + 1;
          detail = `mech:${plan.mechKind}`;
        }

        const tierNow = determineArchitectureTier(sim);
        if (tierNow >= 2 && reachedTier2Day === 0) reachedTier2Day = day;
        if (tierNow >= 3 && reachedTier3Day === 0) reachedTier3Day = day;

        executedByDay.push({ day, action: plan.action, detail, tier: tierNow });
        if (day >= 28 && day <= 38) {
          actionsDay28To38.push(detail);
        }
      }
    }

    check(
      reachedTier2Day >= 10 && reachedTier2Day <= 16,
      `Colony transitions into Tier 2 Stone Masonry early (Day ${reachedTier2Day})`
    );
    check(
      reachedTier3Day >= 24 && reachedTier3Day <= 42,
      `Colony advances into Tier 3 Steel Citadel cleanly (Day ${reachedTier3Day})`
    );
    check(
      actionsDay28To38.length >= 4,
      `ZERO Day 28–38 stall: executed ${actionsDay28To38.length} real-cost upgrades/expansions during Days 28–38 (${actionsDay28To38.join(', ')})`
    );
    check(
      sim.woodWallCount === 0 && sim.woodFloorCount === 0,
      'All starter timber walls & plank floors upgraded out of Tier 1'
    );
    check(sim.steelWallCount >= 8, `Fortified >= 8 Steel/Plasteel Citadel walls by Day 60 (got ${sim.steelWallCount})`);
    check((sim.autodoorCount ?? 0) >= 2, `Upgraded >= 2 doors to Autodoors by Day 60 (got ${sim.autodoorCount})`);
    check(
      (sim.builtBlueprints.grand_family_estate ?? 0) >= 2 &&
        (sim.builtBlueprints.great_market_hall ?? 0) >= 1 &&
        (sim.builtBlueprints.bionic_hospital_wing ?? 0) >= 1 &&
        (sim.builtBlueprints.cathedral_temple_nave ?? 0) >= 1 &&
        (sim.builtBlueprints.fortified_bastion ?? 0) >= 1,
      'By Day 60, civilization constructed ALL 5 Grand Monumental Blueprints (Estates, Market, Bionic Hospital, Temple Nave, Bastion)'
    );
    check(
      (sim.mechanizedAgriUnits?.auto_irrigator ?? 0) >= 1 &&
        (sim.mechanizedAgriUnits?.agri_harvester ?? 0) >= 1,
      'By Day 60, deployed both Auto-Irrigator and Automated Agri-Harvester'
    );
    check(
      (sim.activeMechsCount ?? 0) >= 3 && (sim.activeMechsCount ?? 0) <= MAX_COLONY_HELPER_MECHS,
      `By Day 60, gestated active Biotech Helper Mechs within cap 6 (got ${sim.activeMechsCount})`
    );

    // Day 85 late-game endless expansion check (all core milestones maxed -> still never stalls!)
    const day85Plan = planNextCivilizationExpansion({
      day: 85,
      population: 14,
      marriedCouples: 4,
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'medicine_craft', 'mechanized_farming'],
      resources: { wood: 1000, stone: 1500, steel: 1500, component: 80 },
      woodWallCount: 0,
      stoneWallCount: 0,
      steelWallCount: 48,
      woodFloorCount: 0,
      stoneFloorCount: 80,
      doorCount: 0,
      autodoorCount: 8,
      builtBlueprints: {
        grand_family_estate: 4,
        great_market_hall: 2,
        bionic_hospital_wing: 2,
        cathedral_temple_nave: 1,
        fortified_bastion: 4,
      },
      mechanizedAgriUnits: { auto_irrigator: 3, agri_harvester: 3 },
      activeMechsCount: 6,
      powerSurplusW: 1000,
    });
    check(
      day85Plan.action === 'citadel_monument_expansion' &&
        day85Plan.canExecuteNow &&
        Boolean(day85Plan.blueprintId),
      'Day 85 mature Steel Citadel continues monumental district expansion without stalling'
    );

    // Power-gated plan emits expand_power_grid with real cost
    const lowPowerPlan = planNextCivilizationExpansion({
      day: 36,
      population: 8,
      marriedCouples: 1,
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'medicine_craft', 'mechanized_farming'],
      resources: { wood: 200, stone: 200, steel: 400, component: 30 },
      woodWallCount: 0,
      stoneWallCount: 0,
      steelWallCount: 24,
      woodFloorCount: 0,
      stoneFloorCount: 40,
      doorCount: 0,
      autodoorCount: 4,
      builtBlueprints: {
        grand_family_estate: 2,
        great_market_hall: 1,
        cathedral_temple_nave: 1,
        fortified_bastion: 2,
        bionic_hospital_wing: 1,
      },
      mechanizedAgriUnits: {},
      activeMechsCount: 0,
      powerSurplusW: 0,
    });
    check(
      lowPowerPlan.action === 'expand_power_grid' &&
        lowPowerPlan.cost.steel === 25 &&
        lowPowerPlan.cost.component === 1,
      'Zero power surplus before electric expansion emits real-cost expand_power_grid plan'
    );

    // Empty resources emits canExecuteNow = false with explicit blockers
    const brokePlan = planNextCivilizationExpansion({
      day: 12,
      population: 5,
      marriedCouples: 1,
      unlockedTech: ['stonecutting'],
      resources: { wood: 0, stone: 0, steel: 0, component: 0 },
      woodWallCount: 10,
      stoneWallCount: 0,
      steelWallCount: 0,
      woodFloorCount: 0,
      stoneFloorCount: 0,
      builtBlueprints: {},
    });
    check(
      !brokePlan.canExecuteNow && brokePlan.blockers.length > 0,
      'Zero resources marks expansion plan canExecuteNow=false with exact blockers'
    );
  }

  // =========================================================================
  // 5. Mechanized Agriculture: Real Tech, Cost, 2.0-Day Assembly, Power & Fuel
  // =========================================================================
  {
    const irrSpec = MECHANIZED_AGRI_SPECS.auto_irrigator;
    const harvSpec = MECHANIZED_AGRI_SPECS.agri_harvester;
    check(
      irrSpec.cost.steel === 35 &&
        irrSpec.cost.component === 2 &&
        irrSpec.powerDrawW === 120 &&
        irrSpec.cropGrowthSpeedBonus === 0.4 &&
        irrSpec.effectRadiusTiles === 5,
      'auto_irrigator spec matches 35 Steel + 2 Components + 120W -> +40% growth in 5-tile radius'
    );
    check(
      harvSpec.cost.steel === 65 &&
        harvSpec.cost.component === 4 &&
        harvSpec.powerDrawW === 150 &&
        harvSpec.chemfuelPerDay === 2 &&
        harvSpec.autoHarvestsPerDay === 18 &&
        harvSpec.assemblyDays === 2.0,
      'agri_harvester spec matches 65 Steel + 4 Components + 150W + 2 Chemfuel/day -> 18 crops/day after 2.0 days assembly'
    );

    // Tech gate rejection
    const noTechBuild = startMechanizedAgriBuild({
      unitKind: 'auto_irrigator',
      x: 20,
      y: 20,
      resources: { steel: 200, component: 20 },
      unlockedTech: ['electricity'],
      currentDay: 28,
    });
    check(!noTechBuild.ok && noTechBuild.reason === 'missing_tech', 'Blocks mechanized agri without mechanized_farming tech');

    // Insufficient resource rejection
    const poorBuild = startMechanizedAgriBuild({
      unitKind: 'agri_harvester',
      x: 22,
      y: 20,
      resources: { steel: 50, component: 3 },
      unlockedTech: ['mechanized_farming'],
      currentDay: 28,
    });
    check(
      !poorBuild.ok &&
        poorBuild.reason === 'insufficient_resources' &&
        poorBuild.shortfall.steel === 15 &&
        poorBuild.shortfall.component === 1,
      'Blocks agri_harvester when resources short (reports exact 15 Steel + 1 Component shortfall)'
    );

    // Build both units with exact real debits
    const buildIrr = startMechanizedAgriBuild({
      unitKind: 'auto_irrigator',
      x: 20,
      y: 20,
      resources: { steel: 120, component: 10 },
      unlockedTech: ['mechanized_farming'],
      currentDay: 30,
      nextSequenceId: 1,
    });
    check(
      buildIrr.ok &&
        buildIrr.debitedCost.steel === 35 &&
        buildIrr.debitedCost.component === 2 &&
        buildIrr.remainingResources.steel === 85 &&
        buildIrr.remainingResources.component === 8,
      'startMechanizedAgriBuild debits exact 35 Steel + 2 Components for auto_irrigator'
    );

    const buildHarv = startMechanizedAgriBuild({
      unitKind: 'agri_harvester',
      x: 24,
      y: 20,
      resources: buildIrr.remainingResources,
      unlockedTech: ['mechanized_farming'],
      currentDay: 30,
      nextSequenceId: 2,
    });
    check(
      buildHarv.ok &&
        buildHarv.debitedCost.steel === 65 &&
        buildHarv.debitedCost.component === 4 &&
        buildHarv.remainingResources.steel === 20 &&
        buildHarv.remainingResources.component === 4,
      'startMechanizedAgriBuild debits exact 65 Steel + 4 Components for agri_harvester'
    );

    let units: MechanizedAgriInstance[] = [buildIrr.unit!, buildHarv.unit!];

    // Before assembly completes (Day +1.5): irrigator ready (1.0d), harvester STILL assembling (1.5/2.0d)!
    const step15 = stepMechanizedAgriAssembly(units, 1.5);
    units = step15.units;
    check(step15.operationalCount === 1 && step15.assemblingCount === 1, 'At 1.5 days: auto_irrigator ready, agri_harvester still assembling');

    const midOut = getMechanizedFarmingOutput(units, [], true, 10);
    check(
      midOut.cropGrowthSpeedMultiplier === 1.4 &&
        midOut.irrigatedRadiusTiles === 5 &&
        midOut.harvesterCropsPerDay === 0 &&
        midOut.chemfuelConsumedPerDay === 0,
      'Unassembled agri_harvester yields 0 crops & consumes 0 chemfuel while irrigator boosts +40%'
    );

    // Complete harvester assembly (+0.5 days => 2.0 total days!)
    const step20 = stepMechanizedAgriAssembly(units, 0.5);
    units = step20.units;
    check(
      step20.operationalCount === 2 && step20.newlyOperationalIds.includes(buildHarv.unit!.id),
      'After exact 2.0 game days, agri_harvester finishes assembly and comes online'
    );

    // Gate 1: Powered + 0 Chemfuel -> irrigator runs (+40%), harvester halted (0 crops!)
    const noFuelOut = getMechanizedFarmingOutput(units, [], true, 0);
    check(
      noFuelOut.cropGrowthSpeedMultiplier === 1.4 &&
        noFuelOut.harvesterCropsPerDay === 0 &&
        noFuelOut.unfueledHarvesters === 1 &&
        noFuelOut.chemfuelConsumedPerDay === 0,
      'Zero Chemfuel halts agri_harvester (0 crops) while powered auto_irrigator stays +40%'
    );

    // Gate 2: Powered + 1 Chemfuel (insufficient for 2/day cycle) -> still 0 crops!
    const halfFuelOut = getMechanizedFarmingOutput(units, [], true, 1);
    check(
      halfFuelOut.harvesterCropsPerDay === 0 && halfFuelOut.chemfuelConsumedPerDay === 0,
      '1 Chemfuel cannot run 2-Chemfuel/day harvester (zero freebies)'
    );

    // Gate 3: Powered + 4 Chemfuel -> 18 mature crops/day, 2 Chemfuel consumed, 270W power draw!
    const fueledOut = getMechanizedFarmingOutput(units, [], true, 4);
    check(
      fueledOut.cropGrowthSpeedMultiplier === 1.4 &&
        fueledOut.harvesterCropsPerDay === 18 &&
        fueledOut.totalAutoHarvestsPerDay === 18 &&
        fueledOut.chemfuelConsumedPerDay === 2 &&
        fueledOut.totalPowerDrawW === 270,
      'Powered & fueled mechanized farm outputs 1.4x growth, 18 crops/day, 2 Chemfuel/day, 270W draw'
    );

    // Gate 4: Unpowered + abundant Chemfuel -> EVERYTHING halts!
    const unpoweredOut = getMechanizedFarmingOutput(units, [], false, 50);
    check(
      unpoweredOut.unpoweredHalted &&
        unpoweredOut.cropGrowthSpeedMultiplier === 1.0 &&
        unpoweredOut.totalAutoHarvestsPerDay === 0 &&
        unpoweredOut.chemfuelConsumedPerDay === 0,
      'Power blackout halts all electric mechanized farming units cleanly'
    );
  }

  // =========================================================================
  // 6. Biotech Helper Mechs (Agrihand/Lifter/Constructoid, Multi-Day, Cap 6)
  // =========================================================================
  {
    check(
      BIOTECH_MECH_SPECS.agrihand.gestationDays === 2.5 &&
        BIOTECH_MECH_SPECS.lifter.gestationDays === 3.0 &&
        BIOTECH_MECH_SPECS.constructoid.gestationDays === 3.5,
      'Mech gestation times span authentic 2.5–3.5 game days'
    );

    // Gate checks: missing gestator, missing tech, insufficient materials
    const noStation = startMechGestation({
      mechKind: 'agrihand',
      existingMechs: [],
      activeJobs: [],
      resources: { steel: 200, component: 20 },
      unlockedTech: ['electricity', 'mechanized_farming'],
      hasMechGestator: false,
      currentDay: 32,
    });
    check(!noStation.ok && noStation.reason === 'missing_mech_gestator', 'Blocks gestation without mech_gestator');

    const noTech = startMechGestation({
      mechKind: 'lifter',
      existingMechs: [],
      activeJobs: [],
      resources: { steel: 200, component: 20 },
      unlockedTech: ['electricity'],
      hasMechGestator: true,
      currentDay: 32,
    });
    check(!noTech.ok && noTech.reason === 'missing_tech', 'Blocks gestation without mechanized_farming/biotech_mechs tech');

    const noMats = startMechGestation({
      mechKind: 'constructoid',
      existingMechs: [],
      activeJobs: [],
      resources: { steel: 54, component: 4 },
      unlockedTech: ['electricity', 'mechanized_farming'],
      hasMechGestator: true,
      currentDay: 32,
    });
    check(
      !noMats.ok && noMats.reason === 'insufficient_resources' && noMats.shortfall.steel === 1,
      'Blocks gestation at 54 Steel (exact 55 Steel + 4 Components required)'
    );

    // Start 3 jobs: agrihand (2.5d), lifter (3.0d), constructoid (3.5d)
    let pool = { wood: 0, stone: 0, steel: 500, component: 40 };
    let jobs: MechGestationJob[] = [];
    let mechs: ActiveHelperMech[] = [];
    const starterKinds: BiotechHelperMech[] = ['agrihand', 'lifter', 'constructoid'];

    for (let i = 0; i < starterKinds.length; i++) {
      const res = startMechGestation({
        mechKind: starterKinds[i],
        existingMechs: mechs,
        activeJobs: jobs,
        resources: pool,
        unlockedTech: ['electricity', 'mechanized_farming'],
        hasMechGestator: true,
        currentDay: 32,
        nextSequenceId: i + 1,
      });
      check(
        res.ok &&
          res.job !== null &&
          res.debitedCost.steel === 55 &&
          res.debitedCost.component === 4 &&
          res.job.powerDrawW === 200 &&
          res.job.station === 'mech_gestator',
        `Started ${starterKinds[i]} gestation with exact 55 Steel + 4 Components + 200W draw`
      );
      pool = res.remainingResources;
      jobs = [...jobs, res.job!];
    }
    check(pool.steel === 335 && pool.component === 28, 'Exact total debit 165 Steel + 12 Components for 3 mechs');

    // Unpowered pause check: stepping 5.0 full days WITHOUT power advances 0 progress!
    const pausedStep = stepMechGestation(jobs, 5.0, false, 37);
    check(
      pausedStep.completedMechs.length === 0 &&
        pausedStep.pausedCount === 3 &&
        pausedStep.activePowerDrawW === 0 &&
        pausedStep.remainingJobs.every((j) => j.daysElapsed === 0 && j.pausedNoPower),
      'Unpowered mech_gestator pauses all gestation jobs with zero elapsed progress'
    );
    jobs = pausedStep.remainingJobs;

    // Powered Day +2.0: none finished yet (2.0 < 2.5), drawing 600W
    const p20 = stepMechGestation(jobs, 2.0, true, 34);
    check(
      p20.completedMechs.length === 0 &&
        p20.remainingJobs.length === 3 &&
        p20.activePowerDrawW === 600 &&
        p20.remainingJobs.every((j) => !j.pausedNoPower && j.daysElapsed === 2.0),
      'After 2.0 powered days: all 3 mechs still gestating, 600W total draw'
    );
    jobs = p20.remainingJobs;

    // Powered +0.5 (2.5d total): Agrihand finishes!
    const p25 = stepMechGestation(jobs, 0.5, true, 34.5);
    check(
      p25.completedMechs.length === 1 &&
        p25.completedMechs[0].kind === 'agrihand' &&
        p25.remainingJobs.length === 2 &&
        p25.activePowerDrawW === 400,
      'At 2.5 powered days: Agrihand completes, Lifter & Constructoid continue (400W)'
    );
    mechs = [...mechs, ...p25.completedMechs];
    jobs = p25.remainingJobs;

    // Powered +0.5 (3.0d total): Lifter finishes!
    const p30 = stepMechGestation(jobs, 0.5, true, 35);
    check(
      p30.completedMechs.length === 1 &&
        p30.completedMechs[0].kind === 'lifter' &&
        p30.remainingJobs.length === 1 &&
        p30.activePowerDrawW === 200,
      'At 3.0 powered days: Lifter completes, Constructoid continues (200W)'
    );
    mechs = [...mechs, ...p30.completedMechs];
    jobs = p30.remainingJobs;

    // Powered +0.5 (3.5d total): Constructoid finishes!
    const p35 = stepMechGestation(jobs, 0.5, true, 35.5);
    check(
      p35.completedMechs.length === 1 &&
        p35.completedMechs[0].kind === 'constructoid' &&
        p35.remainingJobs.length === 0 &&
        p35.activePowerDrawW === 0,
      'At 3.5 powered days: Constructoid completes, 0 jobs left (0W)'
    );
    mechs = [...mechs, ...p35.completedMechs];
    jobs = p35.remainingJobs;

    // Verify mech outputs when powered vs unpowered
    const mechOutPowered = getMechanizedFarmingOutput([], mechs, true, 0);
    check(
      mechOutPowered.activeAgrihands === 1 &&
        mechOutPowered.activeLifters === 1 &&
        mechOutPowered.activeConstructoids === 1 &&
        mechOutPowered.mechCropsPerDay === 10 &&
        mechOutPowered.cropGrowthSpeedMultiplier === 1.1 &&
        mechOutPowered.lifterHaulTripsPerDay === 36 &&
        mechOutPowered.constructoidWorkPerDay === 24,
      'Active Agrihand/Lifter/Constructoid deliver exact powered farming, hauling & build outputs'
    );
    const mechOutDark = getMechanizedFarmingOutput([], mechs, false, 0);
    check(
      mechOutDark.totalAutoHarvestsPerDay === 0 &&
        mechOutDark.lifterHaulTripsPerDay === 0 &&
        mechOutDark.constructoidWorkPerDay === 0,
      'Unpowered state halts all helper mech daily outputs'
    );

    // Enforce Hard Cap of 6 Mechs (3 active + 3 new jobs = 6; 7th MUST fail!)
    for (let i = 0; i < 3; i++) {
      const r = startMechGestation({
        mechKind: starterKinds[i],
        existingMechs: mechs,
        activeJobs: jobs,
        resources: pool,
        unlockedTech: ['electricity', 'mechanized_farming'],
        hasMechGestator: true,
        currentDay: 38,
        nextSequenceId: 4 + i,
      });
      check(r.ok && r.job !== null, `Slot ${4 + i}/6 gestation succeeds`);
      pool = r.remainingResources;
      jobs = [...jobs, r.job!];
    }

    const capBlocked = startMechGestation({
      mechKind: 'agrihand',
      existingMechs: mechs,
      activeJobs: jobs,
      resources: { steel: 500, component: 50 },
      unlockedTech: ['electricity', 'mechanized_farming'],
      hasMechGestator: true,
      currentDay: 38,
      nextSequenceId: 7,
    });
    check(
      !capBlocked.ok &&
        capBlocked.reason === 'mech_cap_reached' &&
        capBlocked.debitedCost.steel === 0 &&
        capBlocked.debitedCost.component === 0,
      'Hard cap of 6 mechs (active + in-gestation) rejects 7th mech with zero debit'
    );
  }

  // =========================================================================
  // 7. Zero Math.random(), Determinism Parity & < 4 KB Save Serialization
  // =========================================================================
  {
    const modulePath = path.resolve(
      process.cwd(),
      'src/game/systems/architecturalEvolution.ts'
    );
    const sourceText = fs.readFileSync(modulePath, 'utf8');
    check(
      !sourceText.includes('Math.random'),
      'Zero Math.random() calls in src/game/systems/architecturalEvolution.ts'
    );

    // Deterministic parity check across two identical runs
    const runDeterministicSample = (): string => {
      const walls: UpgradeableTile[] = [
        { x: 4, y: 8, kind: 'wood_wall', role: 'interior' },
        { x: 2, y: 2, kind: 'wood_wall', role: 'perimeter' },
        { x: 3, y: 2, kind: 'door', role: 'entry' },
        { x: 5, y: 5, kind: 'stone_wall', role: 'hall' },
      ];
      const b = computeWallUpgradeBatch(walls, 3, { steel: 80, component: 8 }, 4);
      const p = planNextCivilizationExpansion({
        day: 32,
        population: 9,
        marriedCouples: 2,
        unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'medicine_craft', 'mechanized_farming'],
        resources: { wood: 300, stone: 400, steel: 250, component: 18 },
        woodWallCount: 0,
        stoneWallCount: 16,
        steelWallCount: 4,
        woodFloorCount: 0,
        stoneFloorCount: 30,
        doorCount: 2,
        autodoorCount: 1,
        builtBlueprints: { grand_family_estate: 1, great_market_hall: 1 },
        mechanizedAgriUnits: { auto_irrigator: 1 },
        activeMechsCount: 1,
        existingWalls: walls,
      });
      return JSON.stringify({ b, p });
    };
    check(
      runDeterministicSample() === runDeterministicSample(),
      '100% deterministic parity across repeated executions'
    );

    // Max-loaded late-game serialization < 4 KB + round-trip fidelity
    const heavyState: ArchitecturalEvolutionState = {
      ...createInitialArchitecturalEvolutionState(),
      currentTier: 3,
      epochId: 'steel_citadel',
      totalWallsUpgradedToStone: 64,
      totalFloorsUpgradedToStone: 140,
      totalWallsUpgradedToSteel: 52,
      totalDoorsUpgradedToAutodoor: 12,
      builtBlueprints: {
        grand_family_estate: 4,
        great_market_hall: 2,
        bionic_hospital_wing: 2,
        cathedral_temple_nave: 1,
        fortified_bastion: 4,
      },
      agriUnits: Array.from({ length: 8 }, (_, idx) => ({
        id: `agri_${idx % 2 === 0 ? 'auto_irrigator' : 'agri_harvester'}_d${30 + idx}_${idx + 1}`,
        kind: idx % 2 === 0 ? 'auto_irrigator' : 'agri_harvester',
        x: 10 + idx * 3,
        y: 15 + idx,
        assemblyDaysCompleted: idx % 2 === 0 ? 1.0 : 2.0,
        assemblyDaysRequired: idx % 2 === 0 ? 1.0 : 2.0,
        operational: true,
      })),
      gestationJobs: [
        {
          id: 'mech_constructoid_d58_6',
          mechKind: 'constructoid',
          station: 'mech_gestator',
          startedDay: 58,
          daysElapsed: 1.75,
          daysRequired: 3.5,
          powerDrawW: 200,
          pausedNoPower: false,
        },
      ],
      helperMechs: [
        { id: 'mech_agrihand_d34_1', kind: 'agrihand', gestatedDay: 36.5, chargePct: 95, active: true },
        { id: 'mech_lifter_d36_2', kind: 'lifter', gestatedDay: 39, chargePct: 88, active: true },
        { id: 'mech_constructoid_d39_3', kind: 'constructoid', gestatedDay: 42.5, chargePct: 92, active: true },
        { id: 'mech_agrihand_d45_4', kind: 'agrihand', gestatedDay: 47.5, chargePct: 100, active: true },
        { id: 'mech_lifter_d50_5', kind: 'lifter', gestatedDay: 53, chargePct: 84, active: true },
        { id: 'mech_constructoid_d55_6', kind: 'constructoid', gestatedDay: 58.5, chargePct: 91, active: true },
      ],
      lastPlannedDay: 60,
      lastPlannedAction: 'citadel_monument_expansion',
    };

    const serialized = serializeArchitecturalEvolutionState(heavyState);
    const byteLength = new TextEncoder().encode(serialized).length;
    check(
      byteLength < 4096,
      `Heavy late-game save serialization strictly < 4 KB (got ${byteLength} bytes)`
    );

    const restored = deserializeArchitecturalEvolutionState(serialized);
    check(restored.currentTier === 3 && restored.epochId === 'steel_citadel', 'Round-trip preserves Tier 3 steel_citadel');
    check(
      restored.totalWallsUpgradedToStone === 64 &&
        restored.totalFloorsUpgradedToStone === 140 &&
        restored.totalWallsUpgradedToSteel === 52 &&
        restored.totalDoorsUpgradedToAutodoor === 12,
      'Round-trip preserves all architectural upgrade counters'
    );
    check(
      restored.builtBlueprints.grand_family_estate === 4 &&
        restored.builtBlueprints.bionic_hospital_wing === 2 &&
        restored.builtBlueprints.fortified_bastion === 4,
      'Round-trip preserves built Grand Blueprint counts'
    );
    check(
      restored.agriUnits.length === 8 &&
        restored.gestationJobs.length === 1 &&
        restored.helperMechs.length === 6,
      'Round-trip preserves mechanized agri units, gestation jobs & capped 6 helper mechs'
    );

    // Corrupted JSON resilience
    const fallback = deserializeArchitecturalEvolutionState('{not-valid-json');
    check(
      fallback.currentTier === 1 && fallback.helperMechs.length === 0,
      'Corrupted JSON cleanly falls back to safe initial state'
    );
  }

  return {
    passed: failures.length === 0,
    assertions,
    summary: `${assertions} assertions passed (Tier 1->2->3 real-cost wall/floor/autodoor upgrades & shortfall rejection, all 5 monumental 7x5–9x7 Grand Blueprints, continuous Day 10->28->38->60->85 anti-stall progression, Mechanized Farming assembly/power/chemfuel gates, multi-day Biotech Helper Mech gestation with power pause & cap 6, zero Math.random(), <4KB save serialization)`,
  };
}

if (
  typeof process !== 'undefined' &&
  process.argv[1]?.includes('wave33ArchitecturalEvolutionModule')
) {
  runWave33ArchitecturalEvolutionModuleTests()
    .then((res) => {
      console.log(`PASS [wave33ArchitecturalEvolutionModule]: ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
