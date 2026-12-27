import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';
import {
  addItemToContainer,
  addStock,
  advanceMaterialSpoilage,
  applyFireToMaterialStructure,
  applyGearWear,
  assignWorkerToConditionalBill,
  burnWoodToCharcoal,
  cancelMaterialReservation,
  checkSafeHuntEligibility,
  checkVesselRequirementForRecipe,
  compareProvisionTiers,
  compareSmeltingMethods,
  completeLeatherTanning,
  computeMaterialStructureSpec,
  conductGeologicalSurvey,
  constructMaterialStructure,
  consumeDeliveredMaterials,
  consumeTravelRationsForJourney,
  craftLeatherGear,
  createConditionalBill,
  deliverReservedMaterials,
  deserializeMaterialChains15,
  dispatchReservedMaterials,
  dispatchWorkshopBuffer,
  drainMiningShaft,
  equipCarryContainer,
  equipPawnApparel,
  evaluateConditionalBills,
  evaluateMiningDepthPlan,
  evaluateWorkQuality,
  executeBatchCraft,
  executeConditionalBillRun,
  executeMiningExtraction,
  executeSafeHunt,
  fireClayVessel,
  gatherClay,
  getAvailableStock,
  getMaterialChains15Ledger,
  getPawnCarrySummary,
  getPawnProtectionProfile,
  getReservedStock,
  getTotalStock,
  knapStoneTool,
  listQualifyingTools,
  maintainWorkshopFacility,
  performTaskWithTool,
  planBatchProduction,
  prepareProvisionLot,
  registerApparelInstance,
  registerToolInstance,
  registerWorkshopFacility,
  releaseWorkshopWorker,
  repairGearInstance,
  reserveMaterialsForOrder,
  resolveBodyPartHit,
  restoreMaterialChains15,
  runWorkshopShift,
  serializeMaterialChains15,
  setWildlifePopulation,
  smeltOreBatch,
  startLeatherTanning,
  unequipCarryContainer,
  unequipPawnApparel,
} from '../src/game/production/materialChains15';

function makeColonyFixture(seed = 15801): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const s = createInitialGameState(
    'MaterialChains v1.5 Test',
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
  s.hour = 10;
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
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.awayOnExpeditionId = null;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.illness = null;
    p.food = 80;
    p.rest = 85;
    p.mood = 80;
    p.mentalBreakUntil = 0;
    p.job = { type: 'idle', label: 'Idle' };
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
  }
  return s;
}

function reloadGameState(s: GameState): GameState {
  const raw = JSON.parse(exportCurrentProgress(s));
  raw.tiles = decodeTiles(raw.encodedTiles);
  return migrateGameState(raw);
}

export async function runMaterialChains15Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`MaterialChains15 · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. RF-230: Material-Dependent Structures (Wood vs Stone vs Steel)
  // =========================================================================
  {
    const s = makeColonyFixture(15801);
    const builder = s.pawns[0];
    builder.skills.construction = 8;

    const woodDoor = computeMaterialStructureSpec('door', 'wood');
    const stoneDoor = computeMaterialStructureSpec('door', 'stone');
    const steelDoor = computeMaterialStructureSpec('door', 'steel');

    check(
      woodDoor.maxHp < stoneDoor.maxHp && stoneDoor.maxHp < steelDoor.maxHp,
      `RF-230: door HP scales wood (${woodDoor.maxHp}) < stone (${stoneDoor.maxHp}) < steel (${steelDoor.maxHp})`
    );
    check(
      woodDoor.workSeconds < steelDoor.workSeconds && steelDoor.workSeconds < stoneDoor.workSeconds,
      `RF-230: build time varies measurably across wood (${woodDoor.workSeconds}s), steel (${steelDoor.workSeconds}s), stone (${stoneDoor.workSeconds}s)`
    );
    check(
      (woodDoor.cost.wood ?? 0) < (stoneDoor.cost.stone ?? 0) &&
        (stoneDoor.cost.stone ?? 0) < (steelDoor.cost.steel ?? 0),
      'RF-230: material cost scales across wood, stone, steel'
    );
    check(
      woodDoor.flammability > 0.7 && stoneDoor.fireproof && !woodDoor.fireproof && steelDoor.flammability < 0.15,
      'RF-230: flammability differs sharply (wood flammable, stone fireproof, steel fire-resistant)'
    );

    // Negative case: cannot build without real stock
    const noStock = constructMaterialStructure(s, 'door', 'stone', 12, 12, builder);
    check(!noStock.ok, 'RF-230: refuses structure build with zero stock');

    s.resources.wood = 40;
    s.resources.stone = 40;
    s.resources.steel = 40;

    const builtWood = constructMaterialStructure(s, 'door', 'wood', 12, 12, builder);
    const builtStone = constructMaterialStructure(s, 'door', 'stone', 13, 12, builder);
    const builtSteel = constructMaterialStructure(s, 'door', 'steel', 14, 12, builder);
    check(builtWood.ok && builtStone.ok && builtSteel.ok, 'RF-230: builds all 3 material variants of same shape');

    if (builtWood.ok && builtStone.ok && builtSteel.ok) {
      check(
        s.resources.wood === 40 - (woodDoor.cost.wood ?? 0) &&
          s.resources.stone === 40 - (stoneDoor.cost.stone ?? 0) &&
          s.resources.steel === 40 - (steelDoor.cost.steel ?? 0),
        'RF-230: exact real resource debit for wood, stone, steel builds'
      );

      // Fire exposure test at 0.6 intensity for 5 seconds
      const fireWood = applyFireToMaterialStructure(s, builtWood.structure.id, 0.6, 5);
      const fireStone = applyFireToMaterialStructure(s, builtStone.structure.id, 0.6, 5);
      const fireSteel = applyFireToMaterialStructure(s, builtSteel.structure.id, 0.6, 5);

      check(fireWood.ignited && fireWood.damageDealt > 20, 'RF-230: wood door ignites and takes heavy fire damage');
      check(!fireStone.ignited && fireStone.damageDealt === 0, 'RF-230: stone door is fireproof (0 damage)');
      check(
        !fireSteel.ignited && fireSteel.damageDealt < fireWood.damageDealt / 5,
        'RF-230: steel door resists ignition and takes far less fire damage than wood'
      );
    }
  }

  // =========================================================================
  // 2. RF-232: Material Reservation Ledger (Reserve, Deliver, Route Break, Cancel)
  // =========================================================================
  {
    const s = makeColonyFixture(15802);
    s.resources.wood = 20;
    s.resources.steel = 10;

    // Reserve 15 wood for Project A
    const resA = reserveMaterialsForOrder(s, {
      orderId: 'proj-wall-1',
      purpose: 'North gate wall',
      destination: { x: 18, y: 18 },
      items: { wood: 15 },
    });
    check(resA.ok, 'RF-232: reserves 15 wood for Project A');
    check(getReservedStock(s, 'wood') === 15 && getAvailableStock(s, 'wood') === 5, 'RF-232: reserved vs available wood accurate');

    // Negative case: Project B cannot double-book reserved wood
    const resB = reserveMaterialsForOrder(s, {
      orderId: 'proj-bed-2',
      purpose: 'Barracks bed',
      destination: { x: 16, y: 16 },
      items: { wood: 10 },
    });
    check(!resB.ok && (resB.missing?.wood ?? 0) === 5, 'RF-232: competing order rejected when unreserved stock insufficient');

    if (resA.ok) {
      // Negative case: broken route detected & releases cleanly when requested
      const blocked = dispatchReservedMaterials(s, resA.reservation.id, s.pawns[0].id, {
        forceRouteBroken: true,
        releaseOnRouteBreak: true,
      });
      check(!blocked.ok && blocked.routeBlocked && blocked.status === 'released', 'RF-232: broken route detected and cleanly released');
      check(
        getReservedStock(s, 'wood') === 0 && getAvailableStock(s, 'wood') === 20 && s.resources.wood === 20,
        'RF-232: zero phantom stock after route-break release'
      );

      // Idempotent cancel after already released returns false without adding phantom stock
      const secondCancel = cancelMaterialReservation(s, resA.reservation.id, 'duplicate');
      check(!secondCancel.ok && s.resources.wood === 20, 'RF-232: duplicate cancellation cannot mint phantom stock');
    }

    // Reserve -> Deliver -> Cancel BEFORE consumption -> returns staged stock back to colony cleanly
    const resC = reserveMaterialsForOrder(s, {
      orderId: 'proj-bench-3',
      purpose: 'Smelter bench',
      destination: { x: 15, y: 15 },
      items: { wood: 12, steel: 6 },
    });
    check(resC.ok, 'RF-232: reserves wood+steel for Project C');
    if (resC.ok) {
      const disp = dispatchReservedMaterials(s, resC.reservation.id, s.pawns[0].id);
      check(disp.ok && disp.status === 'in_transit', 'RF-232: dispatches reservation into transit');
      const deliv = deliverReservedMaterials(s, resC.reservation.id);
      check(deliv.ok && s.resources.wood === 8 && s.resources.steel === 4, 'RF-232: delivery moves stock from colony store to site staging');

      const cancelDelivered = cancelMaterialReservation(s, resC.reservation.id, 'Project scrapped');
      check(
        cancelDelivered.ok &&
          cancelDelivered.returnedFromSite &&
          s.resources.wood === 20 &&
          s.resources.steel === 10 &&
          getReservedStock(s, 'wood') === 0,
        'RF-232: cancelling delivered-but-unconsumed order returns staged stock with exact conservation'
      );
    }

    // Reserve -> Deliver -> Consume lifecycle
    const resD = reserveMaterialsForOrder(s, {
      orderId: 'proj-door-4',
      purpose: 'South door',
      destination: { x: 20, y: 20 },
      items: { wood: 10 },
    });
    check(resD.ok, 'RF-232: reserves for consumption lifecycle');
    if (resD.ok) {
      deliverReservedMaterials(s, resD.reservation.id);
      const consumed = consumeDeliveredMaterials(s, resD.reservation.id);
      check(consumed.ok && consumed.consumed?.wood === 10 && s.resources.wood === 10, 'RF-232: consumed site stock stays permanently spent');
      const cancelAfterConsume = cancelMaterialReservation(s, resD.reservation.id);
      check(!cancelAfterConsume.ok && s.resources.wood === 10, 'RF-232: cannot cancel already consumed reservation');
    }
  }

  // =========================================================================
  // 3. RF-233 (Quality Determinants) & RF-289 (Batch Setup Amortization + Wear)
  // =========================================================================
  {
    const s = makeColonyFixture(15803);
    const master = s.pawns[0];
    const novice = s.pawns[1];

    master.skills.construction = 15;
    master.hp = master.maxHp;
    master.mood = 92;
    master.rest = 90;
    master.food = 90;

    novice.skills.construction = 2;
    novice.hp = novice.maxHp;
    novice.mood = 65;

    const qMaster = evaluateWorkQuality({
      worker: master,
      skillKey: 'construction',
      pacing: 'careful',
      materialGrade: 'high_grade',
    });
    const qNovice = evaluateWorkQuality({
      worker: novice,
      skillKey: 'construction',
      pacing: 'careful',
      materialGrade: 'high_grade',
    });
    check(qMaster.score > qNovice.score + 20, 'RF-233: worker skill strongly impacts quality score');

    const qRushed = evaluateWorkQuality({
      worker: master,
      skillKey: 'construction',
      pacing: 'rushed',
      materialGrade: 'standard',
    });
    const qCareful = evaluateWorkQuality({
      worker: master,
      skillKey: 'construction',
      pacing: 'careful',
      materialGrade: 'standard',
    });
    check(
      qCareful.score > qRushed.score + 20 && qRushed.workTimeMult < 1 && qCareful.workTimeMult > 1,
      'RF-233: careful pacing increases quality at higher time cost vs rushed'
    );

    const qCrude = evaluateWorkQuality({
      worker: master,
      skillKey: 'construction',
      pacing: 'normal',
      materialGrade: 'crude',
    });
    const qHighGrade = evaluateWorkQuality({
      worker: master,
      skillKey: 'construction',
      pacing: 'normal',
      materialGrade: 'high_grade',
    });
    check(qHighGrade.score > qCrude.score + 20, 'RF-233: material grade measurably elevates quality');

    // Injured & miserable worker produces degraded quality
    const injured: Pawn = {
      ...master,
      hp: Math.floor(master.maxHp * 0.4),
      bleeding: 0.4,
      mood: 18,
      rest: 15,
    };
    const qHealthy = evaluateWorkQuality({
      worker: master,
      skillKey: 'construction',
      pacing: 'normal',
      materialGrade: 'standard',
    });
    const qInjured = evaluateWorkQuality({
      worker: injured,
      skillKey: 'construction',
      pacing: 'normal',
      materialGrade: 'standard',
    });
    check(qHealthy.score > qInjured.score + 18, 'RF-233: poor worker health/mood/rest noticeably lowers quality');

    // RF-289: Batch setup amortization + individual wear + non-duplicating repair
    const plan = planBatchProduction({
      itemKind: 'iron_spear',
      count: 4,
      setupSeconds: 6,
      perUnitSeconds: 5,
      unitCost: { steel: 3, wood: 2 },
      pacing: 'normal',
    });
    check(
      plan.totalSeconds === 26 && plan.naiveSeconds === 44 && plan.setupTimeSavedSeconds === 18,
      `RF-289: batch of 4 amortizes 3 setups (saved ${plan.setupTimeSavedSeconds}s)`
    );

    // Negative case: zero stock rejects batch
    const failedBatch = executeBatchCraft(s, {
      worker: master,
      category: 'weapon',
      itemKind: 'iron_spear',
      name: 'Forged Spear',
      skillKey: 'construction',
      count: 4,
      setupSeconds: 6,
      perUnitSeconds: 5,
      unitCost: { steel: 3, wood: 2 },
      baseMaxCondition: 100,
    });
    check(!failedBatch.ok, 'RF-289: batch craft fails cleanly with insufficient stock');

    s.resources.steel = 20;
    s.resources.wood = 12;
    const batch = executeBatchCraft(s, {
      worker: master,
      category: 'weapon',
      itemKind: 'iron_spear',
      name: 'Forged Spear',
      skillKey: 'construction',
      count: 4,
      setupSeconds: 6,
      perUnitSeconds: 5,
      unitCost: { steel: 3, wood: 2 },
      baseMaxCondition: 100,
      materialGrade: 'refined',
      pacing: 'careful',
      registerInLineage: true,
    });
    check(batch.ok && batch.items.length === 4, 'RF-289: creates 4 distinct tracked weapon instances');
    check(s.resources.steel === 8 && s.resources.wood === 4, 'RF-289: atomic batch material debit');

    if (batch.ok) {
      const [spear1, spear2] = batch.items;
      check(
        spear1.id !== spear2.id &&
          spear1.makerId === master.id &&
          spear1.makerName === master.name &&
          spear1.effectivenessMult > 1,
        'RF-233/RF-289: each item retains bound maker, quality, and effectiveness benefit'
      );

      // Individual wear on spear1 does NOT wear spear2
      const wear1 = applyGearWear(s, spear1.id, 45);
      check(
        wear1.ok && spear1.condition === spear1.maxCondition - 45 && spear2.condition === spear2.maxCondition,
        'RF-289: individual wear tracked per weapon without affecting batch siblings'
      );

      const steelBeforeRepair = s.resources.steel;
      const rep1 = repairGearInstance(s, spear1.id, master, {
        repairOrderId: 'rep-spear-1',
        materialKey: 'steel',
      });
      check(
        rep1.ok &&
          !rep1.alreadyApplied &&
          spear1.condition === spear1.maxCondition &&
          s.resources.steel < steelBeforeRepair,
        'RF-289: repair spends real steel and restores condition'
      );

      // Idempotency / anti-duplication guard on same repairOrderId
      const steelAfterFirstRepair = s.resources.steel;
      const gearCountBefore = getMaterialChains15Ledger(s).gear.length;
      const repDup = repairGearInstance(s, spear1.id, master, {
        repairOrderId: 'rep-spear-1',
        materialKey: 'steel',
      });
      check(
        repDup.ok &&
          repDup.alreadyApplied === true &&
          s.resources.steel === steelAfterFirstRepair &&
          getMaterialChains15Ledger(s).gear.length === gearCountBefore,
        'RF-289: duplicate repairOrderId does not double-charge or duplicate items'
      );
    }
  }

  // =========================================================================
  // 4. RF-282 (Stone/Clay), RF-283 (Ore/Fuel/Metal), RF-254 (Workshops), RF-263 (Geology)
  // =========================================================================
  {
    const s = makeColonyFixture(15804);
    const worker1 = s.pawns[0];
    const worker2 = s.pawns[1];
    worker1.skills.mining = 8;
    worker1.skills.construction = 9;
    worker1.skills.intellectual = 7;

    // --- RF-282: Early Craft (stone tools & clay vessels) ---
    const noVesselCheck = checkVesselRequirementForRecipe(s, 'boiled_stew');
    check(!noVesselCheck.allowed, 'RF-282: vessel-dependent cooking blocked before clay vessels are fired');

    s.resources.stone = 10;
    s.resources.wood = 10;
    const clayRes = gatherClay(s, worker1, 6);
    check(clayRes.ok && getTotalStock(s, 'clay') >= 6, 'RF-282: gathers raw clay');

    const knapped = knapStoneTool(s, worker1, 'stone_hand_axe', 1);
    check(knapped.ok && getTotalStock(s, 'stone_tool') === 1 && s.resources.stone === 7, 'RF-282: knaps starter stone tool from stone+wood');

    const fired = fireClayVessel(s, worker1, 2);
    check(fired.ok && getTotalStock(s, 'clay_vessel') === 2, 'RF-282: fires clay vessels using clay + wood fuel');
    check(checkVesselRequirementForRecipe(s, 'boiled_stew').allowed, 'RF-282: fired clay vessels unlock vessel-based cooking & storage');

    // --- RF-283: Distinct Ore, Fuel & Two Smelting Methods ---
    const cmp = compareSmeltingMethods();
    check(
      cmp.crucible_blast.metalPurity > cmp.bloomery.metalPurity &&
        cmp.crucible_blast.orePerIngot < cmp.bloomery.orePerIngot &&
        cmp.crucible_blast.yieldPerBatch > cmp.bloomery.yieldPerBatch,
      'RF-283: smelting comparison quantifies purity, ore efficiency, and batch yield trade-offs'
    );

    addStock(s, 'raw_ore', 12);
    // Negative case: raw ore alone cannot smelt without fuel
    const noFuelSmelt = smeltOreBatch(s, worker1, 'bloomery', 1);
    check(!noFuelSmelt.ok, 'RF-283: raw ore cannot be smelted without fuel');

    s.resources.wood = 12;
    const charRes = burnWoodToCharcoal(s, worker1, 2);
    check(charRes.ok && getTotalStock(s, 'charcoal_fuel') === 4, 'RF-283: wood converts cleanly to charcoal_fuel');

    const bloomRes = smeltOreBatch(s, worker1, 'bloomery', 1);
    check(
      bloomRes.ok &&
        bloomRes.outputKey === 'wrought_iron' &&
        bloomRes.metalProduced === 2 &&
        bloomRes.materialGrade === 'standard',
      'RF-283: bloomery smelts raw_ore + charcoal_fuel into standard wrought_iron'
    );

    addStock(s, 'coal_fuel', 4);
    const crucibleRes = smeltOreBatch(s, worker1, 'crucible_blast', 1);
    check(
      crucibleRes.ok &&
        crucibleRes.outputKey === 'crucible_steel' &&
        crucibleRes.metalProduced === 4 &&
        crucibleRes.materialGrade === 'high_grade' &&
        bloomRes.ok &&
        crucibleRes.metalPurity > bloomRes.metalPurity,
      'RF-283: crucible_blast yields higher-purity high_grade crucible_steel'
    );

    // --- RF-254: Workshop Capacity, Schedule, Wages, Wear & Buffer Dispatch ---
    const ws = registerWorkshopFacility(s, {
      name: 'West Smelter',
      kind: 'smelter',
      maxConcurrentWorkers: 1,
      shiftStartHour: 6,
      shiftEndHour: 20,
      wageSilverPerHour: 3,
    });

    s.resources.silver = 25;
    s.resources.wood = 20;

    // Negative case: outside shift hours refused without overtime
    s.hour = 2;
    const nightShift = runWorkshopShift(s, ws.id, worker1, {
      laborHours: 2,
      inputs: { wood: 2 },
      outputs: { charcoal_fuel: 2 },
    });
    check(!nightShift.ok, 'RF-254: rejects workshop shift outside scheduled hours');

    // Valid daytime shift with worker1 occupying the single slot
    s.hour = 10;
    const dayShift = runWorkshopShift(s, ws.id, worker1, {
      laborHours: 2,
      inputs: { wood: 3 },
      outputs: { charcoal_fuel: 2 },
      keepWorkerOccupied: true,
    });
    check(
      dayShift.ok &&
        dayShift.wagePaidSilver === 6 &&
        ws.equipmentWear > 0 &&
        ws.localOutputBuffer.charcoal_fuel === 2,
      'RF-254: daytime shift pays silver wages, adds wear, and stages output in local buffer'
    );

    // Negative case: capacity cap blocks 2nd concurrent worker
    const capBlocked = runWorkshopShift(s, ws.id, worker2, {
      laborHours: 1,
      inputs: { wood: 3 },
      outputs: { charcoal_fuel: 2 },
    });
    check(!capBlocked.ok, 'RF-254: workshop capacity limit blocks excess concurrent worker');
    releaseWorkshopWorker(s, ws.id, worker1.id);

    const charBeforeDispatch = getTotalStock(s, 'charcoal_fuel');
    const dispBuf = dispatchWorkshopBuffer(s, ws.id);
    check(
      dispBuf.ok && getTotalStock(s, 'charcoal_fuel') === charBeforeDispatch + 2 && !ws.localOutputBuffer.charcoal_fuel,
      'RF-254: dispatching workshop buffer moves local output into colony storage'
    );

    s.resources.steel = 5;
    const wearBeforeMaint = ws.equipmentWear;
    const maint = maintainWorkshopFacility(s, ws.id, worker1);
    check(maint.ok && ws.equipmentWear < wearBeforeMaint, 'RF-254: workshop maintenance spends real materials to reduce wear');

    // --- RF-263: Geological Survey & Mining Depth Trade-offs ---
    const unsurveyedDeep = evaluateMiningDepthPlan(s, 'ridge-alpha', 'deep_seam', { x: 25, y: 18 });
    const site = conductGeologicalSurvey(s, worker1, 'ridge-alpha', 25, 18);
    check(site.surveyed && site.surveyAccuracy >= 0.7, 'RF-263: geological survey reveals strata with skill-based accuracy');

    const surfacePlan = evaluateMiningDepthPlan(s, 'ridge-alpha', 'surface');
    const shallowPlan = evaluateMiningDepthPlan(s, 'ridge-alpha', 'shallow_shaft');
    const surveyedDeep = evaluateMiningDepthPlan(s, 'ridge-alpha', 'deep_seam');
    const bracedPumpedDeep = evaluateMiningDepthPlan(s, 'ridge-alpha', 'deep_seam', {
      hasTimberBracing: true,
      hasPumpDrain: true,
    });

    check(
      surfacePlan.expectedRawOreYield < shallowPlan.expectedRawOreYield &&
        shallowPlan.expectedRawOreYield < surveyedDeep.expectedRawOreYield,
      'RF-263: deeper mining tiers yield progressively more raw ore'
    );
    check(
      surfacePlan.laborHours < shallowPlan.laborHours && shallowPlan.laborHours < surveyedDeep.laborHours,
      'RF-263: deeper mining tiers demand progressively more labor'
    );
    check(
      surveyedDeep.collapseRisk < unsurveyedDeep.collapseRisk &&
        bracedPumpedDeep.collapseRisk < surveyedDeep.collapseRisk &&
        bracedPumpedDeep.waterIngressRisk < surveyedDeep.waterIngressRisk,
      'RF-263: survey, timber bracing, and pump drainage measurably reduce collapse and water-ingress risks'
    );

    // Negative case: unsurveyed deep extraction with bad hazard roll causes collapse + flooding
    const hpBeforeMine = worker1.hp;
    const riskyMine = executeMiningExtraction(s, worker1, 'ridge-beta', 'deep_seam', {
      x: 32,
      y: 22,
      hazardRollOverride: 0.02,
    });
    check(
      riskyMine.ok && riskyMine.collapseOccurred && riskyMine.waterIngressOccurred && riskyMine.shaftFlooded && worker1.hp < hpBeforeMine,
      'RF-263: high-risk deep mining can trigger collapse injury and shaft flooding'
    );

    // Negative case: flooded shaft blocks further underground mining until drained
    const floodedBlocked = executeMiningExtraction(s, worker1, 'ridge-beta', 'deep_seam');
    check(!floodedBlocked.ok && floodedBlocked.shaftFlooded, 'RF-263: flooded shaft blocks underground mining');

    s.resources.wood = 10;
    const drained = drainMiningShaft(s, 'ridge-beta', 2);
    check(drained.ok && s.resources.wood === 8, 'RF-263: draining shaft spends wood fuel and clears flood');
    const resumedMine = executeMiningExtraction(s, worker1, 'ridge-beta', 'shallow_shaft', {
      hasTimberBracing: true,
      hazardRollOverride: 0.99,
    });
    check(resumedMine.ok && !resumedMine.collapseOccurred && resumedMine.rawOreYield > 0, 'RF-263: mining resumes safely after drainage');
  }

  // =========================================================================
  // 5. RF-196 & RF-284: Safe Hunting, Meat/Hide Separation, Spoilage & Tanning
  // =========================================================================
  {
    const s = makeColonyFixture(15805);
    const hunter = s.pawns[0];
    const tailor = s.pawns[1];
    tailor.skills.construction = 10;
    s.resources.wood = 30;

    // Negative case: safe population floor blocks hunting
    setWildlifePopulation(s, 'deer', 3); // floor is 3
    const floorCheck = checkSafeHuntEligibility(s, 'deer');
    check(!floorCheck.allowed, 'RF-196: safe hunt eligibility refuses hunting at ecological floor');
    const blockedHunt = executeSafeHunt(s, hunter, 'deer');
    check(!blockedHunt.ok && blockedHunt.remainingPopulation === 3, 'RF-196: hunt refuses when herd at population floor');

    // Positive hunt: separate meat & raw hide
    setWildlifePopulation(s, 'boar', 6);
    setWildlifePopulation(s, 'wolf', 5);
    const boarHunt = executeSafeHunt(s, hunter, 'boar');
    check(
      boarHunt.ok &&
        boarHunt.meatAdded === 8 &&
        boarHunt.rawHideLot.quantity === 4 &&
        boarHunt.rawHideLot.hauledSeparatelyFromMeat &&
        s.resources.raw_food === 8 &&
        getTotalStock(s, 'meat_cuts') === 8,
      'RF-196/RF-284: safe hunt separates meat food stock from timestamped raw hide lot'
    );

    // Negative case: raw hide spoils if untanned past shelf life
    if (boarHunt.ok) {
      const spoilRes = advanceMaterialSpoilage(s, 25); // boar shelf life is 20h
      check(
        spoilRes.spoiledHideLotIds.includes(boarHunt.rawHideLot.id),
        'RF-284: untanned raw hide spoils after shelf-life window'
      );
      const tanSpoiled = startLeatherTanning(s, tailor, boarHunt.rawHideLot.id);
      check(!tanSpoiled.ok, 'RF-284: rejects tanning spoiled raw hide');
    }

    // Fresh hunts for boar & wolf -> tan in time -> carry source animal traits into crafted leather gear!
    const freshBoar = executeSafeHunt(s, hunter, 'boar');
    const freshWolf = executeSafeHunt(s, hunter, 'wolf');
    check(freshBoar.ok && freshWolf.ok, 'RF-196: hunts fresh boar and wolf');

    if (freshBoar.ok && freshWolf.ok) {
      const tanBoar = startLeatherTanning(s, tailor, freshBoar.rawHideLot.id);
      const tanWolf = startLeatherTanning(s, tailor, freshWolf.rawHideLot.id);
      check(tanBoar.ok && tanWolf.ok, 'RF-196: starts tanning fresh boar and wolf hides with wood bark');

      if (tanBoar.ok && tanWolf.ok) {
        // Premature completion rejected
        const tooEarly = completeLeatherTanning(s, tanBoar.batch.id);
        check(!tooEarly.ok, 'RF-284: rejects collecting tanning batch before tanning duration finishes');

        advanceMaterialSpoilage(s, 20); // exceeds both 16h (wolf) and 18h (boar)
        const doneBoar = completeLeatherTanning(s, tanBoar.batch.id);
        const doneWolf = completeLeatherTanning(s, tanWolf.batch.id);
        check(
          doneBoar.ok &&
            doneWolf.ok &&
            getTotalStock(s, 'leather_boar') === 4 &&
            getTotalStock(s, 'leather_wolf') === 3,
          'RF-196/RF-284: completed tanning produces species-specific leather stocks'
        );

        // Negative case: reserveBuffer prevents consuming reserved leather stock
        const blockedByReserve = craftLeatherGear(s, tailor, {
          species: 'boar',
          garmentKind: 'leather_vest', // costs 3
          reserveBuffer: 2, // 4 - 3 = 1 < 2 -> rejected!
        });
        check(!blockedByReserve.ok, 'RF-196: leather crafting respects material reserve buffer');

        const boarVest = craftLeatherGear(s, tailor, {
          species: 'boar',
          garmentKind: 'leather_vest',
          reserveBuffer: 1,
        });
        // Add 2 more wolf leather so we can craft a 4-leather coat
        addStock(s, 'leather_wolf', 2);
        const wolfCoat = craftLeatherGear(s, tailor, {
          species: 'wolf',
          garmentKind: 'leather_coat',
        });
        check(boarVest.ok && wolfCoat.ok, 'RF-196/RF-284: crafts durable leather gear from tanned stock');

        if (boarVest.ok && wolfCoat.ok) {
          check(
            boarVest.item.sourceSpecies === 'boar' &&
              wolfCoat.item.sourceSpecies === 'wolf' &&
              (wolfCoat.item.warmthC ?? 0) > (boarVest.item.warmthC ?? 0) &&
              (boarVest.item.armorMitigation ?? 0) > (wolfCoat.item.armorMitigation ?? 0),
            'RF-284: crafted leather gear preserves origin animal properties (wolf warmer, boar tougher armor)'
          );
        }
      }
    }
  }

  // =========================================================================
  // 6. RF-285: Fresh vs Preserved vs Travel Rations
  // =========================================================================
  {
    const s = makeColonyFixture(15806);
    const cook = s.pawns[0];
    const cmp = compareProvisionTiers();
    check(
      cmp.fresh_meal.shelfLifeHours < cmp.preserved_store.shelfLifeHours &&
        cmp.preserved_store.shelfLifeHours < cmp.travel_ration.shelfLifeHours &&
        cmp.travel_ration.bulkPerPortion < cmp.fresh_meal.bulkPerPortion &&
        cmp.fresh_meal.moodDelta > cmp.travel_ration.moodDelta &&
        cmp.travel_ration.expeditionSafe &&
        !cmp.fresh_meal.expeditionSafe,
      'RF-285: provision comparison contrasts shelf life, bulk, mood, and expedition suitability'
    );

    s.resources.raw_food = 30;
    s.resources.wood = 20;

    // Negative case: preserved_store requires fired clay vessel
    const noVesselPres = prepareProvisionLot(s, cook, 'preserved_store', 1);
    check(!noVesselPres.ok, 'RF-285/RF-282: preserved jar preparation requires clay vessel');

    addStock(s, 'clay_vessel', 2);
    const freshLot = prepareProvisionLot(s, cook, 'fresh_meal', 1);
    const presLot = prepareProvisionLot(s, cook, 'preserved_store', 1);
    const travelLot = prepareProvisionLot(s, cook, 'travel_ration', 2); // 8 portions
    check(freshLot.ok && presLot.ok && travelLot.ok, 'RF-285: prepares fresh, preserved, and travel ration lots');

    // Advance 30 hours: fresh spoils (24h), preserved (168h) & travel (360h) survive
    const sp1 = advanceMaterialSpoilage(s, 30);
    check(
      freshLot.ok &&
        sp1.spoiledProvisionLotIds.includes(freshLot.lot.id) &&
        getTotalStock(s, 'fresh_meal') === 0 &&
        getTotalStock(s, 'preserved_store') === 3 &&
        getTotalStock(s, 'travel_ration') === 8,
      'RF-285: fresh meal spoils after 30h while preserved & travel rations remain intact'
    );

    // Advance another 160 hours (total 190h): preserved spoils (168h), travel survives (360h)
    const sp2 = advanceMaterialSpoilage(s, 160);
    check(
      presLot.ok &&
        sp2.spoiledProvisionLotIds.includes(presLot.lot.id) &&
        getTotalStock(s, 'preserved_store') === 0 &&
        getTotalStock(s, 'travel_ration') === 8,
      'RF-285: preserved store spoils after 190h while travel rations survive'
    );

    // Consume travel rations for a 2-traveler, 2-day journey (needs 8 portions)
    const tooLongTrip = consumeTravelRationsForJourney(s, 2, 3); // needs 12
    check(!tooLongTrip.ok && tooLongTrip.shortfall === 4, 'RF-285: reports exact travel ration shortfall');

    const okTrip = consumeTravelRationsForJourney(s, 2, 2); // needs 8
    check(okTrip.ok && okTrip.portionsConsumed === 8 && getTotalStock(s, 'travel_ration') === 0, 'RF-285: consumes unspoiled travel rations for expedition');
  }

  // =========================================================================
  // 7. RF-286: Multi-Tool Qualification
  // =========================================================================
  {
    const s = makeColonyFixture(15807);
    const smith = s.pawns[0];
    smith.skills.construction = 10;

    const stoneAxe = registerToolInstance(s, 'stone_hand_axe', smith);
    const ironHatchet = registerToolInstance(s, 'iron_hatchet', smith);
    const steelKit = registerToolInstance(s, 'steel_carpenter_kit', smith);
    const knife = registerToolInstance(s, 'hunting_knife', smith);
    check(stoneAxe.ok && ironHatchet.ok && steelKit.ok && knife.ok, 'RF-286: registers multi-tier tools');

    const buildTools = listQualifyingTools(s, 'build');
    check(
      buildTools.length === 3 && steelKit.ok && buildTools[0].gear.id === steelKit.tool.id,
      'RF-286: multiple tools qualify for build capability and best tier ranks first'
    );

    if (stoneAxe.ok && steelKit.ok && knife.ok) {
      // Negative case: hunting knife does not qualify for 'build'
      const wrongTool = performTaskWithTool(s, 'build', 10, knife.tool.id);
      check(!wrongTool.ok, 'RF-286: rejects tool lacking required task capability');

      const stoneRun = performTaskWithTool(s, 'build', 10, stoneAxe.tool.id);
      const steelRun = performTaskWithTool(s, 'build', 10, steelKit.tool.id);
      check(
        stoneRun.ok &&
          steelRun.ok &&
          steelRun.actualWorkSeconds < stoneRun.actualWorkSeconds &&
          steelRun.qualityBonus > stoneRun.qualityBonus &&
          steelRun.wearApplied < stoneRun.wearApplied,
        'RF-286: better qualifying tool finishes faster, yields higher quality bonus, and suffers less wear'
      );

      // Broken tool excluded/rejected
      applyGearWear(s, stoneAxe.tool.id, stoneAxe.tool.maxCondition);
      const brokenRun = performTaskWithTool(s, 'build', 10, stoneAxe.tool.id);
      check(!brokenRun.ok, 'RF-286: broken tool at 0 condition cannot qualify for work');
    }
  }

  // =========================================================================
  // 8. RF-287: Body-Part Armor Coverage, Slot Conflicts & Clean Restore
  // =========================================================================
  {
    const s = makeColonyFixture(15808);
    const guard = s.pawns[0];
    guard.skills.construction = 8;

    const baseProfile = getPawnProtectionProfile(s, guard.id);
    check(
      baseProfile.coverage.head === 0 &&
        baseProfile.coverage.torso === 0 &&
        baseProfile.moveSpeedMult === 1 &&
        baseProfile.workSpeedMult === 1,
      'RF-287: unarmored baseline has 0 coverage and 1.0x speed multipliers'
    );

    const helmet = registerApparelInstance(s, 'steel_helmet', guard);
    const cap = registerApparelInstance(s, 'leather_cap', guard);
    const plate = registerApparelInstance(s, 'steel_breastplate', guard);
    const parka = registerApparelInstance(s, 'quilted_parka', guard);

    const eqHelm = equipPawnApparel(s, guard.id, helmet.id);
    const eqPlate = equipPawnApparel(s, guard.id, plate.id);
    check(eqHelm.ok && eqPlate.ok, 'RF-287: equips steel helmet and breastplate');

    // Negative case 1: slot conflict (second headgear)
    const capConflict = equipPawnApparel(s, guard.id, cap.id);
    check(
      !capConflict.ok && capConflict.conflict === 'slot_occupied' && capConflict.conflictingGearId === helmet.id,
      'RF-287: rejects second headgear in occupied slot'
    );

    // Negative case 2: incompatible layer conflict (parka over steel breastplate)
    const layerConflict = equipPawnApparel(s, guard.id, parka.id);
    check(
      !layerConflict.ok && layerConflict.conflict === 'incompatible_layer' && layerConflict.conflictingGearId === plate.id,
      'RF-287: rejects incompatible outer layer over steel breastplate'
    );

    // Body-part localized hit resolution
    const torsoHit = resolveBodyPartHit(s, guard.id, 'torso', 40);
    const headHit = resolveBodyPartHit(s, guard.id, 'head', 40);
    const legHit = resolveBodyPartHit(s, guard.id, 'left_leg', 40);
    check(
      torsoHit.protected &&
        torsoHit.finalDamage < 20 &&
        headHit.protected &&
        headHit.finalDamage < 22 &&
        !legHit.protected &&
        legHit.finalDamage === 40,
      'RF-287: armor mitigates hits only on covered body parts, leaving uncovered legs vulnerable'
    );

    const armoredProfile = getPawnProtectionProfile(s, guard.id);
    check(
      armoredProfile.moveSpeedMult < 1 && armoredProfile.workSpeedMult < 1,
      'RF-287: heavy armor imposes measurable movement & work speed penalties'
    );

    // Clean restoration on unequip
    unequipPawnApparel(s, guard.id, plate.id);
    unequipPawnApparel(s, guard.id, helmet.id);
    const restoredProfile = getPawnProtectionProfile(s, guard.id);
    check(
      restoredProfile.coverage.torso === 0 &&
        restoredProfile.coverage.head === 0 &&
        restoredProfile.moveSpeedMult === 1 &&
        restoredProfile.workSpeedMult === 1,
      'RF-287: unequipping armor cleanly restores prior coverage and speed state'
    );
  }

  // =========================================================================
  // 9. RF-288: Physical Carry Capacity (Weight, Volume/Bulk, Shape & Removal)
  // =========================================================================
  {
    const s = makeColonyFixture(15809);
    const hauler = s.pawns[0];

    const pouch = equipCarryContainer(s, hauler.id, 'belt_pouch'); // 6kg, 8L, compact only
    const pack = equipCarryContainer(s, hauler.id, 'canvas_pack'); // 24kg, 32L, compact+bulky

    // Negative case 1: shape rejection ('long' pike in belt pouch)
    const badShape = addItemToContainer(s, hauler.id, pouch.id, {
      itemKey: 'iron_spear',
      label: 'Long Spear',
      quantity: 1,
      unitWeightKg: 2.5,
      unitVolumeL: 4,
      shape: 'long',
    });
    check(!badShape.ok && badShape.reason === 'shape_rejected', 'RF-288: rejects incompatible item shape for belt pouch');

    // Negative case 2: volume/bulk limit exceeded (light straw bales, 12L x 3 = 36L > 32L)
    const badBulk = addItemToContainer(s, hauler.id, pack.id, {
      itemKey: 'straw_bale',
      label: 'Loose Straw Bale',
      quantity: 3,
      unitWeightKg: 2,
      unitVolumeL: 12,
      shape: 'bulky',
    });
    check(!badBulk.ok && badBulk.reason === 'volume_exceeded', 'RF-288: rejects bulky cargo exceeding container volume limit');

    // Negative case 3: weight limit exceeded (dense iron ore, 10kg x 3 = 30kg > 24kg)
    const badWeight = addItemToContainer(s, hauler.id, pack.id, {
      itemKey: 'raw_ore',
      label: 'Iron Ore Chunk',
      quantity: 3,
      unitWeightKg: 10,
      unitVolumeL: 3,
      shape: 'compact',
    });
    check(!badWeight.ok && badWeight.reason === 'weight_exceeded', 'RF-288: rejects dense cargo exceeding container weight limit');

    // Load valid items into pack (one small enough to transfer to hands, one too bulky to fit in remaining space)
    const addSmall = addItemToContainer(s, hauler.id, pack.id, {
      itemKey: 'medicine',
      label: 'Bandage Roll',
      quantity: 2,
      unitWeightKg: 1,
      unitVolumeL: 1.5,
      shape: 'compact',
    });
    const addLarge = addItemToContainer(s, hauler.id, pack.id, {
      itemKey: 'wood',
      label: 'Timber Bundle',
      quantity: 2,
      unitWeightKg: 7,
      unitVolumeL: 11,
      shape: 'bulky',
    });
    check(addSmall.ok && addLarge.ok, 'RF-288: loads valid compact and bulky items into daypack');

    // Remove pack: small item transfers to remaining container, large item drops safely to ground (0 lost!)
    const removePack = unequipCarryContainer(s, hauler.id, pack.id, 'transfer_to_pawn');
    check(
      removePack.ok &&
        removePack.transferredToPawn.length === 1 &&
        removePack.droppedToGround.length === 1 &&
        getMaterialChains15Ledger(s).droppedCargo.length === 1,
      'RF-288: removing bag transfers fitting items and drops overflow cleanly without losing items'
    );

    // Load wood in pouch and remove directly to colony_storage
    addItemToContainer(s, hauler.id, pouch.id, {
      itemKey: 'silver',
      label: 'Silver Coins',
      quantity: 15,
      unitWeightKg: 0.1,
      unitVolumeL: 0.1,
      shape: 'compact',
    });
    const removePouch = unequipCarryContainer(s, hauler.id, pouch.id, 'colony_storage');
    check(
      removePouch.ok && removePouch.storedInColony.length === 1 && s.resources.silver === 15,
      'RF-288: removing pouch in colony_storage mode deposits contents into colony stock'
    );
    const carrySummary = getPawnCarrySummary(s, hauler.id);
    check(carrySummary.containerCount === 1 && carrySummary.itemCount === 1, 'RF-288: carry summary reflects remaining hands & transferred item');
  }

  // =========================================================================
  // 10. RF-264: Conditional Waiting & Repeating Bills (Vital Work Protection)
  // =========================================================================
  {
    const s = makeColonyFixture(15810);
    const [p1, p2, p3] = s.pawns;
    p1.skills.construction = 12;
    p2.skills.construction = 7;
    p3.skills.construction = 4;

    s.resources.wood = 11; // reserve floor is 10, input is 3 -> cannot run yet!
    const bill = createConditionalBill(s, {
      name: 'Maintain 6 Charcoal Reserve',
      workshopKind: 'smelter',
      role: 'builder',
      skillKey: 'construction',
      mode: 'maintain_stock_target',
      outputKey: 'charcoal_fuel',
      outputPerRun: 2,
      inputs: { wood: 3 },
      targetStock: 6,
      resumeAtStock: 4,
      minIngredientReserve: { wood: 10 },
    });
    check(bill.status === 'waiting_materials', 'RF-264: conditional bill waits cleanly when wood would dip below reserve');

    // Supply enough wood -> bill automatically wakes to active
    s.resources.wood = 30;
    evaluateConditionalBills(s);
    check(bill.status === 'active', 'RF-264: waiting bill automatically activates once materials arrive');

    // Negative case: all colonists busy with vital tasks -> nobody gets interrupted!
    p1.job = { type: 'tend', label: 'Tending patient' };
    p2.job = { type: 'firefight', label: 'Fighting fire' };
    p3.drafted = true;
    const vitalBlock = assignWorkerToConditionalBill(s, bill.id);
    check(!vitalBlock.assigned, 'RF-264: refuses to pull colonists off vital jobs (tend/firefight/drafted)');

    // Free p2 (while p1 stays tending a patient) -> assigns p2 without interrupting p1!
    p2.job = { type: 'idle', label: 'Idle' };
    const assigned = assignWorkerToConditionalBill(s, bill.id);
    check(assigned.assigned && assigned.workerId === p2.id, 'RF-264: picks available non-vital worker p2 while leaving vital medic p1 untouched');

    // Repeat bill until targetStock (6) is reached -> transitions to 'target_met'
    const run1 = executeConditionalBillRun(s, bill.id);
    const run2 = executeConditionalBillRun(s, bill.id);
    const run3 = executeConditionalBillRun(s, bill.id);
    check(
      run1.ok &&
        run2.ok &&
        run3.ok &&
        getTotalStock(s, 'charcoal_fuel') === 6 &&
        run3.nextStatus === 'target_met',
      'RF-264: repeating bill stops automatically upon meeting stock target'
    );

    // Extra run rejected while target_met
    const run4 = executeConditionalBillRun(s, bill.id);
    check(!run4.ok && getTotalStock(s, 'charcoal_fuel') === 6, 'RF-264: does not overproduce past targetStock');

    // Consumption drops charcoal to 2 (<= resumeAtStock 4) -> bill automatically resumes!
    getMaterialChains15Ledger(s).extendedStocks.charcoal_fuel = 2;
    evaluateConditionalBills(s);
    check(bill.status === 'active', 'RF-264: bill resumes automatically when stock dips below resume threshold');
  }

  // =========================================================================
  // 11. Save / Reload Serialization Round-Trip & Corrupt Payload Resilience
  // =========================================================================
  {
    const s = makeColonyFixture(15811);
    const worker = s.pawns[0];
    worker.skills.construction = 11;
    worker.skills.mining = 9;
    s.resources.wood = 60;
    s.resources.stone = 40;
    s.resources.steel = 40;
    s.resources.raw_food = 30;
    s.resources.silver = 30;

    const built = constructMaterialStructure(s, 'wall', 'steel', 14, 14, worker);
    const res = reserveMaterialsForOrder(s, {
      orderId: 'save-res-1',
      purpose: 'Vault door',
      destination: { x: 18, y: 18 },
      items: { steel: 10 },
    });
    const batch = executeBatchCraft(s, {
      worker,
      category: 'tool',
      itemKind: 'tempered_pickaxe',
      name: 'Tempered Pick',
      skillKey: 'construction',
      count: 2,
      setupSeconds: 5,
      perUnitSeconds: 4,
      unitCost: { steel: 4, wood: 2 },
      baseMaxCondition: 120,
      toolSpecId: 'tempered_pickaxe',
    });
    if (batch.ok) {
      applyGearWear(s, batch.items[0].id, 30);
      repairGearInstance(s, batch.items[0].id, worker, { repairOrderId: 'save-rep-1', materialKey: 'steel' });
    }
    const ws = registerWorkshopFacility(s, { name: 'Save Forge', kind: 'forge', maxConcurrentWorkers: 2 });
    conductGeologicalSurvey(s, worker, 'save-ridge', 22, 22);
    executeSafeHunt(s, worker, 'elk');
    prepareProvisionLot(s, cookOf(s), 'travel_ration', 1);
    const helm = registerApparelInstance(s, 'steel_helmet', worker);
    equipPawnApparel(s, worker.id, helm.id);
    const bag = equipCarryContainer(s, worker.id, 'frame_backpack');
    addItemToContainer(s, worker.id, bag.id, {
      itemKey: 'raw_ore',
      label: 'Ore Sample',
      quantity: 2,
      unitWeightKg: 4,
      unitVolumeL: 3,
      shape: 'compact',
    });
    createConditionalBill(s, {
      name: 'Save Bill',
      workshopKind: 'forge',
      role: 'builder',
      skillKey: 'construction',
      mode: 'maintain_stock_target',
      outputKey: 'charcoal_fuel',
      outputPerRun: 2,
      inputs: { wood: 3 },
      targetStock: 8,
    });

    const payload = serializeMaterialChains15(s);
    const reloaded = reloadGameState(s);
    const restoredLedger = restoreMaterialChains15(reloaded, payload);

    check(built.ok && restoredLedger.builtStructures.length === 1, 'Save/Reload: preserves built material structures');
    check(res.ok && getReservedStock(reloaded, 'steel') === 10, 'Save/Reload: preserves active material reservations');
    check(restoredLedger.gear.length >= 3 && restoredLedger.workshops.some((w) => w.id === ws.id), 'Save/Reload: preserves tracked gear and workshops');
    check(restoredLedger.geologySites.some((g) => g.id === 'save-ridge' && g.surveyed), 'Save/Reload: preserves geological survey data');
    check(restoredLedger.rawHideLots.length === 1 && getTotalStock(reloaded, 'travel_ration') === 4, 'Save/Reload: preserves raw hide and travel ration lots');
    check(getPawnProtectionProfile(reloaded, worker.id).coverage.head > 0.4, 'Save/Reload: preserves body-part armor loadout');
    check(getPawnCarrySummary(reloaded, worker.id).totalWeightKg === 8, 'Save/Reload: preserves carry containers and contents');
    check(restoredLedger.conditionalBills.length === 1, 'Save/Reload: preserves conditional bills');

    // Cross-reload repair idempotency guard
    if (batch.ok) {
      const steelBefore = reloaded.resources.steel;
      const dupAfterReload = repairGearInstance(reloaded, batch.items[0].id, worker, {
        repairOrderId: 'save-rep-1',
        materialKey: 'steel',
      });
      check(
        dupAfterReload.ok && dupAfterReload.alreadyApplied && reloaded.resources.steel === steelBefore,
        'Save/Reload: repairOrderId idempotency holds across save/reload'
      );
    }

    // Corrupt payload resilience
    const corrupt1 = deserializeMaterialChains15('{bad json');
    const corrupt2 = deserializeMaterialChains15({ version: 999 });
    const corrupt3 = deserializeMaterialChains15(null);
    check(
      corrupt1.version === 1 && corrupt2.version === 1 && corrupt3.version === 1,
      'Save/Reload: corrupt/unknown payloads fall back cleanly without throwing'
    );
  }

  return {
    assertions,
    detail: `MaterialChains15 passed ${assertions} assertions (RF-196, RF-230, RF-232, RF-233, RF-254, RF-263, RF-264, RF-282..RF-289 + save/reload)`,
  };
}

function cookOf(s: GameState): Pawn {
  return s.pawns[0];
}
