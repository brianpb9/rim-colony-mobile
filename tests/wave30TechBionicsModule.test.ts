import fs from 'node:fs';
import path from 'node:path';
import {
  DEEP_TECH_BY_ID,
  DEEP_TECH_TREE,
  TECH_ERAS,
  TECH_ERA_META,
  canResearchTech,
  deserializeDeepTechState,
  getAvailableNextTechs,
  getColonyTechEra,
  getEraProgressSummary,
  getMissingPrerequisites,
  getTechEraIndex,
  getTechNode,
  recommendNextCivilizationTech,
  serializeDeepTechState,
  validateDeepTechTreeDag,
  type DeepTechId,
  type TechEra,
} from '../src/game/systems/deepTechTree';
import {
  CRAFTABLE_IMPLANT_IDS,
  IMPLANT_CATALOG,
  LIMB_SLOTS,
  applyLimbLoss,
  assignMandatoryBedRest,
  computeImplantMaterialValue,
  computeImplantSurgerySuccessChance,
  computeLimbPerformanceModifiers,
  computeRequiredBedRestDays,
  craftImplantItem,
  createInitialMedicalRecoveryState,
  createNaturalImplants,
  deserializeColonyBionicsState,
  isColonistRestrictedToBedRest,
  performImplantSurgery,
  rollCombatLimbLoss,
  serializeColonyBionicsState,
  stepBedRestRecovery,
  type ColonistBionicsRecord,
  type CraftableImplantId,
  type ImplantResourceBag,
  type ImplantStock,
  type ImplantSurgeryStock,
} from '../src/game/systems/prostheticsBionics';

function createRunner() {
  let assertions = 0;
  const failures: string[] = [];

  function check(cond: unknown, msg: string): void {
    assertions += 1;
    if (!cond) {
      failures.push(msg);
    }
  }

  function approx(actual: number, expected: number, eps: number, msg: string): void {
    assertions += 1;
    if (!Number.isFinite(actual) || Math.abs(actual - expected) > eps) {
      failures.push(`${msg} (expected ${expected} +- ${eps}, got ${actual})`);
    }
  }

  return { check, approx, getCount: () => assertions, failures };
}

export async function runWave30TechBionicsModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  const { check, approx, getCount, failures } = createRunner();

  // ── 1. DEEP TECH TREE: 22 NODES, 6 ERAS, DAG INTEGRITY ─────────────────────
  check(DEEP_TECH_TREE.length >= 20, `Expected >= 20 tech nodes, got ${DEEP_TECH_TREE.length}`);
  check(DEEP_TECH_TREE.length === 22, `Expected 22 curated multi-era tech nodes, got ${DEEP_TECH_TREE.length}`);
  check(TECH_ERAS.length === 6, 'All 6 TechEras defined');

  const dag = validateDeepTechTreeDag();
  check(dag.valid, `Tech tree DAG validation failed: ${dag.errors.join('; ')}`);

  const expectedByEra: Record<TechEra, DeepTechId[]> = {
    frontier: ['primitive_smithing', 'horse_taming', 'river_fishing', 'wood_prosthetics'],
    masonry: ['stonecutting', 'grand_architecture', 'sacred_doctrines'],
    industrial: [
      'electricity',
      'geothermal_power',
      'armory',
      'medicine_craft',
      'steel_prosthetics',
      'sailing_wagons',
    ],
    mechanized: ['precision_turrets', 'mechanized_farming', 'deep_drilling', 'fabrication'],
    cybernetic: ['bionic_surgery', 'biotech_gestation', 'neural_ai_chips'],
    orbital: ['transport_pods', 'starship'],
  };

  for (const era of TECH_ERAS) {
    check(Boolean(TECH_ERA_META[era]?.label), `Era meta exists for ${era}`);
    for (const id of expectedByEra[era]) {
      const node = getTechNode(id);
      check(Boolean(node), `Tech node ${id} exists`);
      check(node?.era === era, `Tech ${id} belongs to era ${era}`);
      check(
        Boolean(node && node.cost >= 90 && node.cost <= 650),
        `Tech ${id} cost (${node?.cost}) in 90..650`
      );
      check(
        Boolean(node && node.description.length >= 20 && node.unlocks.length >= 2),
        `Tech ${id} has full English description and unlocks`
      );
    }
  }

  check(getTechNode('nonexistent_tech') === undefined, 'Unknown tech ID returns undefined');
  check(!canResearchTech('nonexistent_tech', []), 'Unknown tech ID cannot be researched');

  // Root techs available on Day 1
  const day1Available = getAvailableNextTechs([]);
  const day1Ids = day1Available.map((t) => t.id);
  check(day1Ids.includes('primitive_smithing'), 'primitive_smithing available at start');
  check(day1Ids.includes('horse_taming'), 'horse_taming available at start');
  check(day1Ids.includes('river_fishing'), 'river_fishing available at start');
  check(!day1Ids.includes('wood_prosthetics'), 'wood_prosthetics gated behind primitive_smithing');
  check(!day1Ids.includes('starship'), 'starship gated at start');
  check(canResearchTech('primitive_smithing', []), 'canResearchTech allows root tech');
  check(!canResearchTech('stonecutting', []), 'canResearchTech blocks unmet prerequisite');
  check(
    !canResearchTech('primitive_smithing', ['primitive_smithing']),
    'canResearchTech rejects already-unlocked tech'
  );
  check(
    canResearchTech('stonecutting', { primitive_smithing: true }),
    'canResearchTech accepts Record<string, boolean> map'
  );
  check(
    canResearchTech('wood_prosthetics', new Set(['primitive_smithing'])),
    'canResearchTech accepts Set<string>'
  );

  // Transitive topological prerequisite ordering for starship
  const starshipPrereqs = getMissingPrerequisites('starship', []);
  check(starshipPrereqs.length >= 10, `Starship requires deep multi-era chain (${starshipPrereqs.length} prereqs)`);
  const seenPrereqs = new Set<DeepTechId>();
  for (const pid of starshipPrereqs) {
    const node = DEEP_TECH_BY_ID[pid];
    for (const dep of node.prerequisites) {
      check(seenPrereqs.has(dep), `Topological order violated: ${dep} must precede ${pid}`);
    }
    seenPrereqs.add(pid);
  }

  // ── 2. ERA PROGRESSION & GOAL-ORIENTED AI RECOMMENDER (DAYS 1 -> 100) ──────
  check(getColonyTechEra([]) === 'frontier', 'Empty colony starts in Frontier era');
  const startSummary = getEraProgressSummary([]);
  check(startSummary.totalUnlocked === 0 && startSummary.totalTechs === 22, 'Start summary counts 0/22');
  check(startSummary.currentEra === 'frontier' && startSummary.nextEra === 'masonry', 'Start nextEra is masonry');

  // Context-sensitive recommendations
  const hungryRec = recommendNextCivilizationTech([], { day: 2, foodDaysReserve: 1.5 });
  check(hungryRec?.tech.id === 'river_fishing', `Low food prioritizes river_fishing (got ${hungryRec?.tech.id})`);

  const amputeeRec = recommendNextCivilizationTech(['primitive_smithing'], {
    day: 4,
    hasMissingLimbs: true,
    foodDaysReserve: 8,
  });
  check(
    amputeeRec?.tech.id === 'wood_prosthetics',
    `Amputee colony prioritizes wood_prosthetics (got ${amputeeRec?.tech.id})`
  );

  const religionRec = recommendNextCivilizationTech(['primitive_smithing', 'stonecutting'], {
    day: 12,
    wantsReligion: true,
    preferredFocus: 'culture',
    foodDaysReserve: 10,
  });
  check(
    religionRec?.tech.id === 'sacred_doctrines',
    `Culture/religion focus prioritizes sacred_doctrines (got ${religionRec?.tech.id})`
  );

  const raidRec = recommendNextCivilizationTech(
    ['primitive_smithing', 'stonecutting', 'electricity'],
    { day: 18, recentRaidThreat: 90, preferredFocus: 'military' }
  );
  check(raidRec?.tech.id === 'armory', `High raid threat prioritizes armory (got ${raidRec?.tech.id})`);

  const powerDeficitRec = recommendNextCivilizationTech(
    ['primitive_smithing', 'stonecutting', 'electricity'],
    { day: 18, powerDeficitW: 320, recentRaidThreat: 10 }
  );
  check(
    powerDeficitRec?.tech.id === 'geothermal_power',
    `Power deficit prioritizes geothermal_power (got ${powerDeficitRec?.tech.id})`
  );

  // Full Day 1 -> Day 100 AI Civilization progression unlocking all 22 techs
  const aiUnlocked = new Set<DeepTechId>();
  const erasReached = new Set<TechEra>(['frontier']);
  let prevEraIdx = 0;

  for (let step = 0; step < DEEP_TECH_TREE.length; step++) {
    const simulatedDay = 1 + step * 4;
    const rec = recommendNextCivilizationTech(aiUnlocked, {
      day: simulatedDay,
      population: 4 + Math.floor(step / 3),
      hasMissingLimbs: step === 3 || step === 9 || step === 15,
      recentRaidThreat: step >= 6 && step <= 12 ? 60 : 20,
      powerDeficitW: step === 6 ? 200 : 0,
      foodDaysReserve: step === 1 ? 2.5 : 7,
      steelStock: step === 11 ? 40 : 140,
      wantsReligion: step === 5,
      wantsStarship: simulatedDay >= 45,
    });
    check(rec !== null, `AI recommender returned tech at step ${step}`);
    if (!rec) break;
    check(
      canResearchTech(rec.tech.id, aiUnlocked),
      `Recommended tech ${rec.tech.id} at step ${step} satisfies all prerequisites`
    );
    aiUnlocked.add(rec.tech.id);
    const currentEra = getColonyTechEra(aiUnlocked);
    const eraIdx = getTechEraIndex(currentEra);
    check(eraIdx >= prevEraIdx, `Colony era never regresses (${prevEraIdx} -> ${eraIdx})`);
    prevEraIdx = eraIdx;
    erasReached.add(currentEra);
  }

  check(aiUnlocked.size === DEEP_TECH_TREE.length, `AI unlocked all 22 techs (got ${aiUnlocked.size})`);
  check(aiUnlocked.has('starship'), 'AI reached Orbital Launch Drive (starship)');
  check(erasReached.size === 6, `AI traversed all 6 eras (${Array.from(erasReached).join(' -> ')})`);
  check(
    recommendNextCivilizationTech(aiUnlocked, { day: 100 }) === null,
    'Recommender returns null once all 22 techs are unlocked'
  );

  const fullSummary = getEraProgressSummary(aiUnlocked);
  check(fullSummary.currentEra === 'orbital', 'Full colony is in Orbital era');
  check(fullSummary.nextEra === null, 'Orbital era has nextEra === null');
  approx(fullSummary.overallCompletionRatio, 1, 0.0001, 'Overall completion ratio is 1.0');
  for (const era of TECH_ERAS) {
    check(fullSummary.byEra[era].completed, `Era ${era} marked completed`);
  }

  // ── 3. MANDATORY MULTI-DAY BED REST RECOVERY ───────────────────────────────
  const healthyRest = computeRequiredBedRestDays(0.95, 0, 'none');
  check(healthyRest === 0, `Healthy colonist needs 0 bed rest (got ${healthyRest})`);

  const criticalRestLow = computeRequiredBedRestDays(0.32, 0, 'none');
  const criticalRestMid = computeRequiredBedRestDays(0.18, 2, 'none');
  const criticalRestSevere = computeRequiredBedRestDays(0.02, 4, 'none');
  const majorBleedRest = computeRequiredBedRestDays(0.55, 2, 'none');
  check(
    criticalRestLow >= 1.5 && criticalRestLow <= 3.5,
    `Critical hp < 35% bed rest in 1.5..3.5d (got ${criticalRestLow})`
  );
  check(
    criticalRestMid >= 1.5 && criticalRestMid <= 3.5 && criticalRestMid > criticalRestLow,
    `Worse critical trauma needs longer bed rest (got ${criticalRestMid})`
  );
  check(
    criticalRestSevere >= 1.5 && criticalRestSevere <= 3.5 && criticalRestSevere >= criticalRestMid,
    `Severe downed trauma capped cleanly at <= 3.5d (got ${criticalRestSevere})`
  );
  check(
    majorBleedRest >= 1.5 && majorBleedRest <= 3.5,
    `Major bleed / 2+ severe wounds requires 1.5..3.5d (got ${majorBleedRest})`
  );

  // Post-surgery additions strictly in 0.75..2.0 days
  const surgWood = computeRequiredBedRestDays(1.0, 0, 'wooden');
  const surgSteel = computeRequiredBedRestDays(1.0, 0, 'steel');
  const surgBionic = computeRequiredBedRestDays(1.0, 0, 'bionic');
  const surgNeural = computeRequiredBedRestDays(1.0, 0, 'neural');
  approx(surgWood, 0.75, 0.001, 'Wooden prosthetic surgery adds 0.75d bed rest');
  approx(surgSteel, 1.25, 0.001, 'Steel prosthetic surgery adds 1.25d bed rest');
  approx(surgBionic, 1.65, 0.001, 'Bionic surgery adds 1.65d bed rest');
  approx(surgNeural, 2.0, 0.001, 'Neural AI chip surgery adds 2.0d bed rest');
  check(
    surgWood < surgSteel && surgSteel < surgBionic && surgBionic < surgNeural,
    'Surgery bed rest scales monotonically across wooden < steel < bionic < neural'
  );

  // Restriction & recovery speed multipliers
  const baseRecovery = assignMandatoryBedRest(
    createInitialMedicalRecoveryState(),
    2.5,
    'Critical gunshot trauma',
    { currentDay: 6 }
  );
  check(isColonistRestrictedToBedRest(baseRecovery), 'Critically injured colonist restricted to bed rest');
  check(!isColonistRestrictedToBedRest(createInitialMedicalRecoveryState()), 'Healthy colonist not restricted');

  // Verify immutability + exact speed rates
  const offBedStep = stepBedRestRecovery(baseRecovery, 1.0, {
    inBed: false,
    inHospitalBed: false,
    hasVitalsMonitor: false,
    doctorSkill: 0,
    tended: false,
    currentHp: 25,
    maxHp: 100,
  });
  check(baseRecovery.bedRestDaysRemaining === 2.5, 'stepBedRestRecovery does not mutate input state');
  approx(offBedStep.recoveryRate, 0.35, 0.0001, 'Forced off-bed rate is 0.35x');
  approx(offBedStep.daysReduced, 0.35, 0.001, 'Forced off-bed progresses 0.35d in 1 game day');
  check(offBedStep.stillRestricted, 'Still restricted after 1 day off-bed');

  const normalBedStep = stepBedRestRecovery(baseRecovery, 1.0, {
    inBed: true,
    inHospitalBed: false,
    hasVitalsMonitor: false,
    doctorSkill: 0,
    tended: false,
    currentHp: 25,
    maxHp: 100,
  });
  approx(normalBedStep.recoveryRate, 1.0, 0.0001, 'Normal bed rate is 1.0x');
  approx(normalBedStep.recovery.bedRestDaysRemaining, 1.5, 0.001, '1d in normal bed leaves 1.5d remaining');
  check((normalBedStep.newHp ?? 0) > 25 && normalBedStep.hpHealed > offBedStep.hpHealed, 'Normal bed heals faster than off-bed');

  const hospitalStep = stepBedRestRecovery(baseRecovery, 1.0, {
    inBed: true,
    inHospitalBed: true,
    hasVitalsMonitor: false,
    doctorSkill: 0,
    tended: false,
    currentHp: 25,
    maxHp: 100,
  });
  approx(hospitalStep.recoveryRate, 1.45, 0.0001, 'Hospital bed rate is 1.45x');

  const hospitalMonitorStep = stepBedRestRecovery(baseRecovery, 1.0, {
    inBed: true,
    inHospitalBed: true,
    hasVitalsMonitor: true,
    doctorSkill: 0,
    tended: false,
    currentHp: 25,
    maxHp: 100,
  });
  approx(hospitalMonitorStep.recoveryRate, 1.74, 0.0001, 'Hospital bed + Vitals Monitor (+20%) = 1.74x');

  const normalTendedStep = stepBedRestRecovery(baseRecovery, 1.0, {
    inBed: true,
    inHospitalBed: false,
    hasVitalsMonitor: false,
    doctorSkill: 0,
    tended: true,
    currentDay: 7,
    currentHp: 25,
    maxHp: 100,
  });
  approx(normalTendedStep.recoveryRate, 1.25, 0.0001, 'Normal bed + Doctor tend (+25% base) = 1.25x');
  check(normalTendedStep.recovery.lastTendedDay === 7, 'Tending records lastTendedDay');

  const eliteHospitalStep = stepBedRestRecovery(baseRecovery, 1.0, {
    inBed: true,
    inHospitalBed: true,
    hasVitalsMonitor: true,
    doctorSkill: 10,
    tended: true,
    currentDay: 7,
    currentHp: 25,
    maxHp: 100,
  });
  approx(eliteHospitalStep.recoveryRate, 2.349, 0.001, 'Hospital + Vitals Monitor + Skill 10 Doctor = 2.349x');
  check(
    eliteHospitalStep.recovery.bedRestDaysRemaining < hospitalMonitorStep.recovery.bedRestDaysRemaining &&
      hospitalMonitorStep.recovery.bedRestDaysRemaining < hospitalStep.recovery.bedRestDaysRemaining &&
      hospitalStep.recovery.bedRestDaysRemaining < normalBedStep.recovery.bedRestDaysRemaining &&
      normalBedStep.recovery.bedRestDaysRemaining < offBedStep.recovery.bedRestDaysRemaining,
    'Strict clinical speed hierarchy: elite hospital > hospital+monitor > hospital > normal bed > off-bed'
  );

  // Full multi-day recovery until cleared for duty
  let curRec = baseRecovery;
  let curHp = 25;
  let halfDays = 0;
  while (isColonistRestrictedToBedRest(curRec) && halfDays < 10) {
    const res = stepBedRestRecovery(curRec, 0.5, {
      inBed: true,
      inHospitalBed: true,
      hasVitalsMonitor: true,
      doctorSkill: 10,
      tended: true,
      currentHp: curHp,
      maxHp: 100,
    });
    curRec = res.recovery;
    curHp = res.newHp ?? curHp;
    halfDays += 1;
  }
  check(!isColonistRestrictedToBedRest(curRec), 'Colonist clears mandatory bed rest after multi-day hospital care');
  check(curRec.bedRestReason === '', 'Cleared recovery resets bedRestReason');
  check(halfDays === 3, `2.5d trauma in elite hospital recovers in 3 half-day ticks (1.5d, got ${halfDays})`);
  check(curHp >= 80, `Gradual HP healing restored colonist HP smoothly (got ${curHp})`);

  // ── 4. COMBAT LIMB LOSS & LIMB PERFORMANCE MODIFIERS ───────────────────────
  // Light / well-armored hits NEVER sever limbs
  const glancingHit = rollCombatLimbLoss(42, 14, 'left_leg', 0);
  check(!glancingHit.crippled && glancingHit.chance === 0, 'Light hit (< 18 dmg) never cripples limb');

  const armoredHit = rollCombatLimbLoss(42, 32, 'left_leg', 0.5);
  check(
    !armoredHit.crippled && armoredHit.effectiveDamage === 16 && armoredHit.chance === 0,
    '50% armor reduces 32 dmg to 16 effective dmg, preventing amputation'
  );

  // Heavy hits deterministically cripple legs, arms, eyes, and NEVER amputate brain
  const heavyUnarmored = rollCombatLimbLoss(1001, 48, 'left_leg', 0);
  const heavyUnarmoredRepeat = rollCombatLimbLoss(1001, 48, 'left_leg', 0);
  check(
    JSON.stringify(heavyUnarmored) === JSON.stringify(heavyUnarmoredRepeat),
    'rollCombatLimbLoss is 100% deterministic'
  );

  const heavyArmored = rollCombatLimbLoss(1001, 48, 'left_leg', 0.45);
  check(
    heavyArmored.chance < heavyUnarmored.chance,
    `Armor strictly lowers limb-loss chance (${heavyArmored.chance} < ${heavyUnarmored.chance})`
  );

  const lostSlotsObserved = new Set<string>();
  for (let s = 1; s <= 120; s++) {
    const r = rollCombatLimbLoss(s * 7919, 52, 'random', 0);
    if (r.crippled && r.lostSlot) {
      check(r.lostSlot !== ('brain' as string), 'Combat limb loss never amputates brain');
      lostSlotsObserved.add(r.lostSlot);
    }
  }
  check(lostSlotsObserved.has('left_leg') || lostSlotsObserved.has('right_leg'), 'Combat can cripple legs');
  check(lostSlotsObserved.has('left_arm') || lostSlotsObserved.has('right_arm'), 'Combat can cripple arms');
  check(lostSlotsObserved.has('eye'), 'Combat can blind/destroy an eye');

  // Verify head/brain target redirects cleanly to eye, never brain
  for (let s = 1; s <= 30; s++) {
    const r = rollCombatLimbLoss(s * 131, 60, 'brain', 0);
    if (r.crippled) {
      check(r.lostSlot === 'eye', `Head/brain trauma cripples eye, never brain (got ${r.lostSlot})`);
    }
  }

  // Performance modifiers across all tiers
  const naturalMods = computeLimbPerformanceModifiers(createNaturalImplants());
  approx(naturalMods.moveSpeedMult, 1.0, 0.0001, 'Natural moveSpeedMult = 1.0');
  approx(naturalMods.workSpeedMult, 1.0, 0.0001, 'Natural workSpeedMult = 1.0');
  approx(naturalMods.accuracyMult, 1.0, 0.0001, 'Natural accuracyMult = 1.0');
  approx(naturalMods.researchMult, 1.0, 0.0001, 'Natural researchMult = 1.0');
  check(!naturalMods.hasMissingLimb && !naturalMods.hasProsthetic && !naturalMods.hasBionic, 'Natural flags all false');

  const missingLegImplants = applyLimbLoss(createNaturalImplants(), 'left_leg');
  const missingLegMods = computeLimbPerformanceModifiers(missingLegImplants);
  approx(missingLegMods.moveSpeedMult, 0.725, 0.0001, 'Missing 1 leg drops move speed to 0.725x');
  check(missingLegMods.hasMissingLimb, 'Missing leg sets hasMissingLimb');

  const missingBothLegsMods = computeLimbPerformanceModifiers(
    applyLimbLoss(missingLegImplants, 'right_leg')
  );
  approx(missingBothLegsMods.moveSpeedMult, 0.45, 0.0001, 'Missing both legs drops move speed to 0.45x');

  const missingArmMods = computeLimbPerformanceModifiers(
    applyLimbLoss(createNaturalImplants(), 'right_arm')
  );
  approx(missingArmMods.workSpeedMult, 0.725, 0.0001, 'Missing 1 arm drops work speed to 0.725x');
  check(missingArmMods.accuracyMult < 1.0, 'Missing arm mildly impairs aim steadiness');

  const missingEyeMods = computeLimbPerformanceModifiers(
    applyLimbLoss(createNaturalImplants(), 'eye')
  );
  approx(missingEyeMods.accuracyMult, 0.45, 0.0001, 'Missing eye drops accuracy to 0.45x');

  // ── 5. ZERO-ARBITRAGE CATALOG, ATOMIC CRAFTING & FULL SURGERY ARC ─────────
  for (const id of CRAFTABLE_IMPLANT_IDS) {
    const entry = IMPLANT_CATALOG[id];
    const baseMatVal = computeImplantMaterialValue(id, 'base');
    const sellFloorVal = computeImplantMaterialValue(id, 'sell_floor');
    check(
      entry.silverValue > 0 && entry.silverValue < baseMatVal,
      `${id} silverValue (${entry.silverValue}) < base material value (${baseMatVal})`
    );
    check(
      entry.silverValue < sellFloorVal,
      `${id} silverValue (${entry.silverValue}) < raw material sell floor (${sellFloorVal}) (zero arbitrage!)`
    );
  }

  // Exact catalog recipe checks
  check(IMPLANT_CATALOG.peg_leg.craftCost.wood === 8, 'Peg leg costs 8 Wood');
  check(IMPLANT_CATALOG.wooden_hand.craftCost.wood === 8, 'Wooden hand costs 8 Wood');
  check(
    IMPLANT_CATALOG.steel_prosthetic_leg.craftCost.steel === 25 &&
      IMPLANT_CATALOG.steel_prosthetic_leg.craftCost.component === 2,
    'Steel prosthetic leg costs 25 Steel + 2 Components'
  );
  check(
    IMPLANT_CATALOG.bionic_leg.craftCost.steel === 45 &&
      IMPLANT_CATALOG.bionic_leg.craftCost.component === 4 &&
      IMPLANT_CATALOG.bionic_leg.craftCost.silver === 40,
    'Bionic leg costs 45 Steel + 4 Components + 40 Silver'
  );
  check(
    IMPLANT_CATALOG.neural_ai_chip.craftCost.steel === 30 &&
      IMPLANT_CATALOG.neural_ai_chip.craftCost.component === 5 &&
      IMPLANT_CATALOG.neural_ai_chip.craftCost.silver === 80,
    'Neural AI chip costs 30 Steel + 5 Components + 80 Silver'
  );

  // Zero-freebies crafting guards (tech lock & partial shortage atomicity)
  const poorResources: ImplantResourceBag = { wood: 100, steel: 45, component: 4, silver: 39 };
  const techLocked = craftImplantItem(poorResources, ['primitive_smithing'], 'peg_leg');
  check(!techLocked.ok && poorResources.wood === 100, 'Locked wood_prosthetics rejects craft with zero deduction');

  const shortSilver = craftImplantItem(poorResources, ['bionic_surgery'], 'bionic_leg');
  check(
    !shortSilver.ok &&
      poorResources.steel === 45 &&
      poorResources.component === 4 &&
      poorResources.silver === 39,
    '1 Silver short rejects bionic_leg with ZERO partial Steel/Component deduction'
  );

  const bogusCraft = craftImplantItem(poorResources, ['bionic_surgery'], 'natural');
  check(!bogusCraft.ok, 'Cannot craft non-craftable baseline entry "natural"');

  // Full Peg Leg -> Steel Prosthetic -> Bionic (1.25x) -> Neural AI Chip (+30%) progression!
  const colonyRes: ImplantResourceBag = {
    wood: 50,
    steel: 400,
    component: 40,
    silver: 400,
    medicine: 12,
  };
  const surgeryStock: ImplantSurgeryStock = { implants: {}, medicine: 12 };
  const unlockedAll = new Set<DeepTechId>([
    'wood_prosthetics',
    'steel_prosthetics',
    'bionic_surgery',
    'neural_ai_chips',
  ]);

  const pawnImplants = applyLimbLoss(createNaturalImplants(), 'left_leg');
  const pawnRecovery = createInitialMedicalRecoveryState();

  // Surgery rejected if implant not yet crafted (zero medicine consumed!)
  const noImplantAttempt = performImplantSurgery(pawnImplants, pawnRecovery, 'peg_leg', surgeryStock, {
    doctorSkill: 12,
    hasMedicine: true,
    inHospitalBed: true,
    hasVitalsMonitor: true,
    seed: 501,
  });
  check(
    !noImplantAttempt.ok && !noImplantAttempt.attempted && surgeryStock.medicine === 12,
    'Surgery with 0 implant stock rejects cleanly without consuming medicine'
  );

  // Craft Peg Leg (deducts 8 wood)
  const pegCraft = craftImplantItem(colonyRes, unlockedAll, 'peg_leg', surgeryStock.implants);
  check(pegCraft.ok && colonyRes.wood === 42 && surgeryStock.implants?.peg_leg === 1, 'Peg leg crafted atomically (-8 Wood)');

  // Surgery rejected if hasMedicine === false (zero implant consumed!)
  const noMedAttempt = performImplantSurgery(pawnImplants, pawnRecovery, 'peg_leg', surgeryStock, {
    doctorSkill: 12,
    hasMedicine: false,
    inHospitalBed: true,
    hasVitalsMonitor: true,
    seed: 501,
  });
  check(
    !noMedAttempt.ok && !noMedAttempt.attempted && surgeryStock.implants?.peg_leg === 1 && surgeryStock.medicine === 12,
    'Surgery without medicine rejects cleanly with zero consumption'
  );

  // Surgery rejected on incompatible slot (peg_leg -> eye)
  const wrongSlotAttempt = performImplantSurgery(pawnImplants, pawnRecovery, 'peg_leg', surgeryStock, {
    doctorSkill: 12,
    hasMedicine: true,
    inHospitalBed: true,
    hasVitalsMonitor: true,
    seed: 501,
    targetSlot: 'eye',
  });
  check(
    !wrongSlotAttempt.ok && !wrongSlotAttempt.attempted && surgeryStock.implants?.peg_leg === 1,
    'Incompatible slot rejects cleanly with zero consumption'
  );

  // Helper to find a guaranteed-success seed for deterministic progression check
  const findSeed = (
    implant: CraftableImplantId,
    wantSuccess: boolean,
    opts: { doctorSkill: number; inHospitalBed: boolean; hasVitalsMonitor: boolean }
  ): number => {
    for (let s = 1; s < 500; s++) {
      const tmpImp = { ...pawnImplants };
      const tmpRec = createInitialMedicalRecoveryState();
      const tmpStock: ImplantSurgeryStock = { [implant]: 1, medicine: 1 };
      const probe = performImplantSurgery(tmpImp, tmpRec, implant, tmpStock, {
        ...opts,
        hasMedicine: true,
        seed: s,
      });
      if (probe.attempted && probe.succeeded === wantSuccess) return s;
    }
    return 1;
  };

  // Step A: Install Peg Leg into missing left_leg
  const pegSeed = findSeed('peg_leg', true, {
    doctorSkill: 12,
    inHospitalBed: true,
    hasVitalsMonitor: true,
  });
  const pegSurg = performImplantSurgery(pawnImplants, pawnRecovery, 'peg_leg', surgeryStock, {
    doctorSkill: 12,
    hasMedicine: true,
    inHospitalBed: true,
    hasVitalsMonitor: true,
    seed: pegSeed,
    currentDay: 10,
  });
  check(pegSurg.ok && pegSurg.succeeded && pegSurg.targetSlot === 'left_leg', 'Peg leg installed on missing left_leg');
  check(pegSurg.consumedImplant && pegSurg.consumedMedicine, 'Surgery consumed 1 implant + 1 medicine');
  check(surgeryStock.implants?.peg_leg === 0 && surgeryStock.medicine === 11, 'Stock decremented cleanly');
  approx(pawnRecovery.bedRestDaysRemaining, 0.75, 0.001, 'Peg leg surgery assigned 0.75d mandatory bed rest');
  check(isColonistRestrictedToBedRest(pawnRecovery), 'Post-op colonist restricted to bed rest');
  const pegMods = computeLimbPerformanceModifiers(pawnImplants);
  approx(pegMods.moveSpeedMult, 0.825, 0.0001, 'Peg leg improves missing leg moveSpeed 0.725 -> 0.825');
  check(pegMods.hasProsthetic && !pegMods.hasMissingLimb, 'Peg leg clears hasMissingLimb and sets hasProsthetic');

  // Recover from peg-leg surgery
  const healedAfterPeg = stepBedRestRecovery(pawnRecovery, 1.0, {
    inBed: true,
    inHospitalBed: true,
    hasVitalsMonitor: true,
    doctorSkill: 12,
    tended: true,
  });
  check(!healedAfterPeg.stillRestricted, 'Colonist clears post-op bed rest');
  Object.assign(pawnRecovery, healedAfterPeg.recovery);

  // Step B: Upgrade Peg Leg -> Steel Prosthetic Leg
  const steelCraft = craftImplantItem(colonyRes, unlockedAll, 'steel_prosthetic_leg', surgeryStock.implants);
  check(
    steelCraft.ok && colonyRes.steel === 375 && colonyRes.component === 38,
    'Steel prosthetic leg crafted atomically (-25 Steel, -2 Components)'
  );
  const steelSeed = findSeed('steel_prosthetic_leg', true, {
    doctorSkill: 12,
    inHospitalBed: true,
    hasVitalsMonitor: true,
  });
  const steelSurg = performImplantSurgery(pawnImplants, pawnRecovery, 'steel_prosthetic_leg', surgeryStock, {
    doctorSkill: 12,
    hasMedicine: true,
    inHospitalBed: true,
    hasVitalsMonitor: true,
    seed: steelSeed,
    currentDay: 14,
  });
  check(
    steelSurg.ok && steelSurg.targetSlot === 'left_leg' && steelSurg.previousTier === 'peg_leg',
    'Steel prosthetic leg auto-upgrades peg_leg slot'
  );
  approx(pawnRecovery.bedRestDaysRemaining, 1.25, 0.001, 'Steel prosthetic surgery assigned 1.25d post-op rest');
  const steelMods = computeLimbPerformanceModifiers(pawnImplants);
  approx(steelMods.moveSpeedMult, 0.94, 0.0001, 'Steel prosthetic leg raises moveSpeed 0.825 -> 0.94');
  pawnRecovery.bedRestDaysRemaining = 0;
  pawnRecovery.surgeryRecoveryDays = 0;

  // Step C: Upgrade BOTH legs to Bionic Legs (1.25x superhuman!) + Bionic Arms (1.25x) + Bionic Eye (1.25x) + Neural AI Chip (1.30x)
  const superUpgrades: CraftableImplantId[] = [
    'bionic_leg',
    'bionic_leg',
    'bionic_arm',
    'bionic_arm',
    'bionic_eye',
    'neural_ai_chip',
  ];
  for (const id of superUpgrades) {
    const crafted = craftImplantItem(colonyRes, unlockedAll, id, surgeryStock.implants);
    check(crafted.ok, `Crafted ${id}`);
    const s = findSeed(id, true, {
      doctorSkill: 16,
      inHospitalBed: true,
      hasVitalsMonitor: true,
    });
    const op = performImplantSurgery(pawnImplants, pawnRecovery, id, surgeryStock, {
      doctorSkill: 16,
      hasMedicine: true,
      inHospitalBed: true,
      hasVitalsMonitor: true,
      seed: s,
      currentDay: 35,
    });
    check(op.ok && op.succeeded && op.postOpBedRestDays >= 1.65, `Installed ${id} with mandatory post-op rest`);
    pawnRecovery.bedRestDaysRemaining = 0;
    pawnRecovery.surgeryRecoveryDays = 0;
  }

  const cyborgMods = computeLimbPerformanceModifiers(pawnImplants);
  approx(cyborgMods.moveSpeedMult, 1.25, 0.0001, 'Dual Bionic Legs deliver 1.25x superhuman moveSpeed');
  approx(cyborgMods.workSpeedMult, 1.25, 0.0001, 'Dual Bionic Arms deliver 1.25x superhuman workSpeed');
  approx(cyborgMods.accuracyMult, 1.25, 0.0001, 'Bionic Eye delivers 1.25x superhuman accuracy');
  approx(cyborgMods.researchMult, 1.3, 0.0001, 'Neural AI Chip delivers +30% (1.30x) research speed');
  check(cyborgMods.hasBionic && !cyborgMods.hasProsthetic && !cyborgMods.hasMissingLimb, 'Full cyborg modifier flags exact');

  // Verify surgery success chance scaling with doctor skill + hospital bed + vitals monitor
  const lowOdds = computeImplantSurgerySuccessChance('bionic_leg', {
    doctorSkill: 2,
    inHospitalBed: false,
    hasVitalsMonitor: false,
  });
  const midOdds = computeImplantSurgerySuccessChance('bionic_leg', {
    doctorSkill: 8,
    inHospitalBed: true,
    hasVitalsMonitor: false,
  });
  const highOdds = computeImplantSurgerySuccessChance('bionic_leg', {
    doctorSkill: 15,
    inHospitalBed: true,
    hasVitalsMonitor: true,
  });
  check(
    lowOdds < midOdds && midOdds < highOdds && highOdds <= 0.98,
    `Surgery success scales with skill+hospital+vitals (${lowOdds} < ${midOdds} < ${highOdds})`
  );

  // Verify deterministic surgical complication / failure path (unskilled doctor on dirt floor, flat stock format)
  const victimImplants = applyLimbLoss(createNaturalImplants(), 'right_arm');
  const victimRec = createInitialMedicalRecoveryState();
  let failSeed = -1;
  for (let s = 1; s <= 400; s++) {
    const probeImp = { ...victimImplants };
    const probeRec = createInitialMedicalRecoveryState();
    const probeStock: ImplantSurgeryStock = { bionic_arm: 1, medicine: 1 };
    const r = performImplantSurgery(probeImp, probeRec, 'bionic_arm', probeStock, {
      doctorSkill: 1,
      hasMedicine: true,
      inHospitalBed: false,
      hasVitalsMonitor: false,
      seed: s,
    });
    if (r.attempted && !r.succeeded) {
      failSeed = s;
      break;
    }
  }
  check(failSeed > 0, `Found deterministic surgical complication seed (${failSeed})`);
  const flatStock: ImplantSurgeryStock = { bionic_arm: 1, medicine: 2 };
  const botched = performImplantSurgery(victimImplants, victimRec, 'bionic_arm', flatStock, {
    doctorSkill: 1,
    hasMedicine: true,
    inHospitalBed: false,
    hasVitalsMonitor: false,
    seed: failSeed,
  });
  check(
    !botched.ok && botched.attempted && !botched.succeeded,
    'Unskilled dirt-floor surgery botch flagged accurately'
  );
  check(
    botched.consumedImplant && botched.consumedMedicine && flatStock.bionic_arm === 0 && flatStock.medicine === 1,
    'Botched surgery consumes 1 implant + 1 medicine (real stakes, flat stock supported)'
  );
  check(
    victimImplants.right_arm === 'missing' && botched.complicationDamage === 18 && victimRec.bedRestDaysRemaining > 2.0,
    'Botched surgery leaves limb missing, inflicts complication damage, and assigns extended bed rest'
  );

  // ── 6. DETERMINISTIC PARITY, SAVE COMPACTNESS (< 4 KB) & ZERO Math.random ──
  const colonyMap: Record<string, ColonistBionicsRecord> = {};
  for (let i = 1; i <= 12; i++) {
    const id = `c${i}`;
    const imp = createNaturalImplants();
    let rec = createInitialMedicalRecoveryState();
    if (i <= 4) {
      imp.left_leg = 'bionic_leg';
      imp.right_arm = 'bionic_arm';
      if (i === 1) imp.brain = 'neural_ai_chip';
      if (i === 2) imp.eye = 'bionic_eye';
    } else if (i === 5) {
      imp.left_leg = 'missing';
      rec = assignMandatoryBedRest(rec, 2.3, 'Critical gunshot trauma', { currentDay: 42 });
    } else if (i === 6) {
      imp.right_arm = 'peg_leg' as never; // test normalizer rejects incompatible slot during serialization
      imp.left_leg = 'peg_leg';
      imp.right_arm = 'wooden_hand';
      rec = assignMandatoryBedRest(rec, 0.75, 'Post-op recovery (Wooden Hook Hand)', {
        isSurgery: true,
        currentDay: 42,
      });
    } else if (i === 7) {
      imp.left_leg = 'steel_prosthetic_leg';
      rec = assignMandatoryBedRest(rec, 1.25, 'Post-op recovery (Steel Prosthetic Leg)', {
        isSurgery: true,
        currentDay: 42,
      });
    }
    colonyMap[id] = { implants: imp, recovery: rec };
  }

  const fullStock: ImplantStock = {
    peg_leg: 2,
    wooden_hand: 1,
    steel_prosthetic_leg: 2,
    steel_prosthetic_arm: 1,
    bionic_leg: 1,
    bionic_arm: 1,
    bionic_eye: 1,
    neural_ai_chip: 1,
  };

  const techSave = serializeDeepTechState(aiUnlocked, null, {});
  const bionicsSave = serializeColonyBionicsState(colonyMap, fullStock);
  const combinedJson = JSON.stringify({ tech: techSave, bionics: bionicsSave });
  const byteSize = Buffer.byteLength(combinedJson, 'utf8');
  check(
    byteSize < 4096,
    `Combined 12-colonist late-game tech + bionics save strictly < 4 KB (got ${byteSize} bytes)`
  );

  // Deterministic parity & lossless round-trip
  const parsed = JSON.parse(combinedJson);
  const restoredTech = deserializeDeepTechState(parsed.tech);
  const restoredBionics = deserializeColonyBionicsState(parsed.bionics);
  check(restoredTech.unlocked.length === 22, 'Round-trip restored all 22 unlocked techs');
  check(
    restoredBionics.colonists.c1.implants.brain === 'neural_ai_chip' &&
      restoredBionics.colonists.c1.implants.left_leg === 'bionic_leg',
    'Round-trip restored bionic + neural implants'
  );
  check(
    restoredBionics.colonists.c5.implants.left_leg === 'missing' &&
      restoredBionics.colonists.c5.recovery.bedRestDaysRemaining === 2.3,
    'Round-trip restored amputated limb and multi-day bed rest timer'
  );
  check(
    restoredBionics.implantStock.neural_ai_chip === 1 && restoredBionics.implantStock.peg_leg === 2,
    'Round-trip restored implant stockpile'
  );

  // Sparse save omits healthy natural colonists (c8..c12) to preserve compactness
  check(!('c12' in (bionicsSave.c ?? {})), 'Natural healthy colonists omitted from compact save');

  // Legacy / corrupt save resilience
  const corruptTech = deserializeDeepTechState({ u: ['bogus', 123, 'electricity'], a: 'electricity' });
  check(
    corruptTech.unlocked.length === 1 && corruptTech.unlocked[0] === 'electricity' && corruptTech.activeTech === null,
    'Corrupt tech save sanitizes invalid IDs and already-unlocked activeTech'
  );
  const emptyBionics = deserializeColonyBionicsState(null);
  check(Object.keys(emptyBionics.colonists).length === 0, 'Null bionics save deserializes safely');

  // Verify LIMB_SLOTS has all 6 required slots
  check(LIMB_SLOTS.length === 6, 'All 6 LimbSlots exported');

  // Static audit: ZERO Math.random in both new modules
  const techSrc = fs.readFileSync(
    path.resolve('src/game/systems/deepTechTree.ts'),
    'utf8'
  );
  const bionicsSrc = fs.readFileSync(
    path.resolve('src/game/systems/prostheticsBionics.ts'),
    'utf8'
  );
  const forbiddenRng = ['Math', 'random'].join('.');
  check(!techSrc.includes(forbiddenRng), 'deepTechTree.ts contains ZERO Math.random calls');
  check(!bionicsSrc.includes(forbiddenRng), 'prostheticsBionics.ts contains ZERO Math.random calls');

  const passed = failures.length === 0;
  const assertions = getCount();
  const summary = passed
    ? `PASS: Wave 30 Deep Tech Tree (22 nodes, 6 eras) + Mandatory Bed Rest & Prosthetics/Bionics verified (${assertions} assertions, combined save ${byteSize} bytes < 4 KB)`
    : `FAIL (${failures.length} failures / ${assertions} assertions): ${failures.slice(0, 5).join(' | ')}`;

  return { passed, assertions, summary };
}
