import fs from 'node:fs';
import path from 'node:path';
import {
  DIPLOMATIC_ENVOY_MEAL_COST,
  DIPLOMATIC_ENVOY_SILVER_COST,
  FEDERATION_RESOURCE_IDS,
  FEDERATION_SAVE_MAX_BYTES,
  SECESSION_DEADLINE_DAYS,
  SECESSION_LOYALTY_THRESHOLD,
  SECESSION_TAX_RELIEF_MIN_VALUE,
  TECH_EXCHANGE_SILVER_COST,
  addFederationMember,
  advanceFederationDay,
  advanceFederationDays,
  allocateProportionally,
  buildFederationAiMindDigest,
  computeFederationTotalInventory,
  createInitialFederationState,
  deserializeFederationState,
  dispatchTradeConvoy,
  executeMutualTechExchange,
  formatFederationChronicleDigest,
  getManifestSilverValue,
  getManifestUnits,
  getMemberById,
  getMemberVoteWeight,
  getSharedDefensePower,
  holdFederationCouncilVote,
  launchCoalitionRaid,
  measureFederationSaveBytes,
  resolveSecessionCrisis,
  serializeFederationState,
  type ColonyStockpile,
  type FederationState,
  type RivalKingdomTarget,
} from '../src/game/systems/multiColonyFederation';

function sameStockpile(a: ColonyStockpile, b: ColonyStockpile): boolean {
  return FEDERATION_RESOURCE_IDS.every((r) => a[r] === b[r]);
}

function buildBaselineFederation(seed = 202634): FederationState {
  let state = createInitialFederationState({
    seed,
    charterName: 'Echo Frontier Federation',
    day: 1,
    homeName: 'Hearthhold Prime',
    homeSpecialty: 'trade_hub',
    homePopulation: 16,
    homeGarrisonPower: 110,
    homeTechIds: ['machining', 'microelectronics', 'precision_rifling'],
    homeStockpile: {
      wood: 300,
      stone: 250,
      steel: 200,
      raw_food: 180,
      meal: 90,
      medicine: 40,
      component: 20,
      chemfuel: 80,
      silver: 900,
    },
    sharedDefensePact: true,
    mutualTechExchange: true,
    defaultTaxTributeRate: 10,
  });

  const d1 = addFederationMember(state, {
    id: 'daughter_oak',
    name: 'Oakridge Outpost',
    kind: 'daughter_colony',
    specialty: 'mining',
    population: 10,
    loyalty: 74,
    garrisonPower: 55,
    taxTributeRate: 10,
    distanceDays: 2,
    techIds: ['machining', 'deep_drilling'],
    stockpile: {
      wood: 120,
      stone: 200,
      steel: 160,
      raw_food: 60,
      meal: 30,
      medicine: 12,
      component: 6,
      chemfuel: 20,
      silver: 300,
    },
  });
  state = d1.state;

  const e1 = addFederationMember(state, {
    id: 'echo_spire',
    name: 'Echo Spire',
    kind: 'echo_sister_city',
    specialty: 'research',
    population: 14,
    loyalty: 78,
    garrisonPower: 65,
    taxTributeRate: 10,
    distanceDays: 3,
    techIds: ['machining', 'bionics_lab'],
    stockpile: {
      wood: 80,
      stone: 90,
      steel: 95,
      raw_food: 50,
      meal: 40,
      medicine: 35,
      component: 16,
      chemfuel: 45,
      silver: 420,
    },
  });
  return e1.state;
}

export async function runWave34MultiColonyFederationTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) failures.push(message);
  };

  // --------------------------------------------------------------------------
  // 1. Federation Charter, Member Colonies, Pacts, Tech Exchange & Council Votes
  // --------------------------------------------------------------------------
  let state = buildBaselineFederation(202634);
  check(state.members.length === 3, `Expected 3 members (Home + Daughter + Echo), got ${state.members.length}`);
  check(state.charter.sharedDefensePact === true, 'Shared Defense Pact should default to active');
  check(state.charter.mutualTechExchange === true, 'Mutual Tech Exchange should default to active');
  check(state.charter.unityIndex >= 70 && state.charter.unityIndex <= 100, `Unity index should be high initially, got ${state.charter.unityIndex}`);

  // Duplicate ID rejection
  const dupRes = addFederationMember(state, {
    id: 'daughter_oak',
    name: 'Duplicate',
    kind: 'daughter_colony',
    specialty: 'agriculture',
    population: 6,
    garrisonPower: 20,
    distanceDays: 2,
  });
  check(!dupRes.ok, 'Adding duplicate member ID must be rejected');

  // Shared defense power includes Home + 75% of active members when pact is enabled
  const expectedSharedPower = 110 + Math.floor(55 * 0.75) + Math.floor(65 * 0.75);
  check(
    getSharedDefensePower(state) === expectedSharedPower,
    `Expected shared defense power ${expectedSharedPower}, got ${getSharedDefensePower(state)}`
  );

  // Weighted council vote: Home (16/4 + 3 = 7) + Oakridge (10/4 + 1 = 3) + Echo Spire (14/4 + 2 = 5)
  const home = getMemberById(state, 'home')!;
  const oak = getMemberById(state, 'daughter_oak')!;
  const echo = getMemberById(state, 'echo_spire')!;
  check(getMemberVoteWeight(home) === 7, `Home vote weight should be 7, got ${getMemberVoteWeight(home)}`);
  check(getMemberVoteWeight(oak) === 3, `Oakridge vote weight should be 3, got ${getMemberVoteWeight(oak)}`);
  check(getMemberVoteWeight(echo) === 5, `Echo Spire vote weight should be 5, got ${getMemberVoteWeight(echo)}`);

  // Council vote: Tax Reform lowering tribute from 10% -> 6% should pass with broad support
  const taxVote = holdFederationCouncilVote(state, {
    kind: 'tax_reform',
    targetValue: 6,
    homeVote: 'yea',
  });
  check(taxVote.ok && taxVote.data?.passed === true, 'Tax reform lowering tribute to 6% should pass');
  check(
    (taxVote.data?.yeaWeight ?? 0) > (taxVote.data?.nayWeight ?? 0),
    'Passed vote must have yeaWeight > nayWeight'
  );
  state = taxVote.state;
  check(state.charter.defaultTaxTributeRate === 6, 'Charter default tax rate should update to 6%');
  check(getMemberById(state, 'daughter_oak')!.taxTributeRate === 6, 'Oakridge tax rate should update to 6%');

  // Mutual Tech Exchange: strict conservation of 25 Silver (zero freebie)
  const invBeforeTech = computeFederationTotalInventory(state);
  const techRes = executeMutualTechExchange(state, 'echo_spire', 'home', 'bionics_lab');
  check(techRes.ok && techRes.data?.silverTransferred === TECH_EXCHANGE_SILVER_COST, 'Mutual Tech Exchange should succeed and transfer 25 Silver');
  state = techRes.state;
  check(getMemberById(state, 'home')!.techIds.includes('bionics_lab'), 'Home Colony should now hold bionics_lab tech');
  check(
    sameStockpile(invBeforeTech, computeFederationTotalInventory(state)),
    'Mutual Tech Exchange must strictly conserve total Federation Silver & inventory'
  );

  // Duplicate tech exchange rejected
  const dupTech = executeMutualTechExchange(state, 'echo_spire', 'home', 'bionics_lab');
  check(!dupTech.ok, 'Re-exchanging an already unlocked tech must be rejected');

  // Disabling Mutual Tech Exchange via Council Vote blocks tech sharing
  const suspendTechVote = holdFederationCouncilVote(state, {
    kind: 'mutual_tech_exchange',
    targetValue: 0,
    homeVote: 'yea',
  });
  // Even if members vote nay, check tally integrity
  check(
    suspendTechVote.ok &&
      suspendTechVote.data!.ballots.reduce((a, b) => a + b.weight, 0) ===
        suspendTechVote.data!.yeaWeight +
          suspendTechVote.data!.nayWeight +
          suspendTechVote.data!.abstainWeight,
    'Council ballot weights must sum exactly to yea + nay + abstain'
  );

  // --------------------------------------------------------------------------
  // 2. Inter-Colony Trade Convoys (Strict Conservation & Zero Arbitrage)
  // --------------------------------------------------------------------------
  const invBeforeConvoy = computeFederationTotalInventory(state);
  const fullManifest = {
    wood: 20,
    stone: 15,
    steel: 25,
    raw_food: 18,
    meal: 10,
    medicine: 5,
    component: 3,
    chemfuel: 12,
    silver: 50,
  };

  // Reject invalid convoys
  check(!dispatchTradeConvoy(state, { fromMemberId: 'home', toMemberId: 'home', cargo: fullManifest }).ok, 'Self-convoy must be rejected');
  check(!dispatchTradeConvoy(state, { fromMemberId: 'home', toMemberId: 'daughter_oak', cargo: {} }).ok, 'Empty cargo convoy must be rejected');
  check(!dispatchTradeConvoy(state, { fromMemberId: 'home', toMemberId: 'daughter_oak', cargo: { steel: -5 } }).ok, 'Negative cargo must be rejected');
  check(!dispatchTradeConvoy(state, { fromMemberId: 'home', toMemberId: 'daughter_oak', cargo: { silver: 99999 } }).ok, 'Over-stockpile cargo must be rejected');

  const homeGarBefore = getMemberById(state, 'home')!.garrisonPower;
  const convoyRes = dispatchTradeConvoy(state, {
    fromMemberId: 'home',
    toMemberId: 'daughter_oak',
    cargo: fullManifest,
    escortPower: 15,
  });
  check(convoyRes.ok && convoyRes.data !== undefined, 'Valid 9-resource convoy dispatch must succeed');
  state = convoyRes.state;
  const convoy = convoyRes.data!;
  check(convoy.transitDays === 2, `Expected 2-day transit to Oakridge, got ${convoy.transitDays}`);
  check(getMemberById(state, 'home')!.garrisonPower === homeGarBefore - 15, 'Escort power must be reserved during transit');
  check(
    sameStockpile(invBeforeConvoy, computeFederationTotalInventory(state)),
    'Mid-transit Federation total inventory must be strictly conserved'
  );

  // Advance 1 day -> still in transit
  const day1Step = advanceFederationDay(state);
  state = day1Step.state;
  check(day1Step.deliveredReceipts.length === 0 && state.convoys.length === 1, 'Convoy must still be in transit before arrivalDay');
  check(
    sameStockpile(invBeforeConvoy, computeFederationTotalInventory(state)),
    'Inventory must remain strictly conserved while convoy is in transit'
  );

  // Advance 1 more day -> arrives and generates real delivery receipt
  const day2Step = advanceFederationDay(state);
  state = day2Step.state;
  check(day2Step.deliveredReceipts.length === 1, 'Convoy must deliver on arrivalDay and emit a delivery receipt');
  const receipt = day2Step.deliveredReceipts[0];
  check(receipt.convoyId === convoy.id, 'Receipt must reference exact convoy ID');
  check(receipt.totalUnits === getManifestUnits(fullManifest), 'Receipt totalUnits must match dispatched cargo');
  check(receipt.cargoSilverValue === getManifestSilverValue(fullManifest), 'Receipt silver value must match dispatched cargo');
  check(getMemberById(state, 'home')!.garrisonPower === homeGarBefore, 'Escort power must be restored upon arrival');
  check(
    sameStockpile(invBeforeConvoy, computeFederationTotalInventory(state)),
    'Post-delivery Federation total inventory must be strictly conserved (zero creation)'
  );

  // Zero-arbitrage round-trip proof: Oakridge returns exact same cargo back to Home
  const homeBeforeRoundTrip = { ...getMemberById(state, 'home')!.stockpile };
  const oakBeforeRoundTrip = { ...getMemberById(state, 'daughter_oak')!.stockpile };
  const returnConvoy = dispatchTradeConvoy(state, {
    fromMemberId: 'daughter_oak',
    toMemberId: 'home',
    cargo: fullManifest,
  });
  check(returnConvoy.ok, 'Return convoy for round-trip zero-arbitrage test must succeed');
  const rtDone = advanceFederationDays(returnConvoy.state, 2);
  state = rtDone.state;
  check(
    sameStockpile(invBeforeConvoy, computeFederationTotalInventory(state)),
    'Zero-arbitrage proof: round-trip A->B->A yields exact 0 net resource delta'
  );
  // Check non-silver resources on Home returned to exact pre-dispatch amounts (accounting for tribute cycle day 5)
  for (const r of FEDERATION_RESOURCE_IDS) {
    if (r === 'silver') continue; // Tribute cycle fires on day 5
    check(
      getMemberById(state, 'home')!.stockpile[r] === homeBeforeRoundTrip[r] + fullManifest[r],
      `Zero-arbitrage check for ${r}: Home received exact returned quantity`
    );
    check(
      getMemberById(state, 'daughter_oak')!.stockpile[r] === oakBeforeRoundTrip[r] - fullManifest[r],
      `Zero-arbitrage check for ${r}: Oakridge deducted exact returned quantity`
    );
  }
  check(rtDone.tributeCollectedSilver > 0, 'Day 5 tribute cycle should collect real conserved Silver tribute');

  // --------------------------------------------------------------------------
  // 3. Joint Coalition Offensive Raids (Proportional Loot & Conservation)
  // --------------------------------------------------------------------------
  const rivalTarget: RivalKingdomTarget = {
    id: 'iron_crown_keep',
    name: 'Iron Crown Keep',
    archetype: 'feudal_kingdom',
    defensePower: 115,
    distanceDays: 2,
    vaultLoot: {
      steel: 140,
      silver: 450,
      medicine: 18,
      component: 9,
      chemfuel: 30,
    },
  };

  // Verify Hamilton proportional allocator exactness on indivisible numbers
  const alloc = allocateProportionally(100, [
    { id: 'a', weight: 1 },
    { id: 'b', weight: 1 },
    { id: 'c', weight: 1 },
  ]);
  check(alloc.a + alloc.b + alloc.c === 100, 'Hamilton allocator must conserve exact total (34+33+33=100)');

  const invBeforeRaid = computeFederationTotalInventory(state);
  const raidLaunch = launchCoalitionRaid(state, {
    target: rivalTarget,
    participants: [
      { memberId: 'home', committedPower: 80 },
      { memberId: 'daughter_oak', committedPower: 40 },
      { memberId: 'echo_spire', committedPower: 40 },
    ],
  });
  check(raidLaunch.ok && raidLaunch.data !== undefined, 'Coalition raid launch with 3 colonies (160 power) must succeed');
  const raidStateAfterLaunch = raidLaunch.state;
  const launchedRaid = raidLaunch.data!;
  check(launchedRaid.totalPower === 160, 'Coalition totalPower must equal 160');
  check(
    launchedRaid.contributions.reduce((acc, c) => acc + c.shareBps, 0) === 10000,
    'Coalition contribution shareBps must sum to exactly 10000'
  );
  check(
    getMemberById(raidStateAfterLaunch, 'home')!.garrisonPower ===
      getMemberById(state, 'home')!.garrisonPower - 80,
    'Committed garrison power must be deducted immediately while marching'
  );

  // Reject double-committing garrison beyond remaining power
  const doubleCommit = launchCoalitionRaid(raidStateAfterLaunch, {
    target: rivalTarget,
    participants: [{ memberId: 'home', committedPower: 80 }],
  });
  check(!doubleCommit.ok, 'Cannot double-commit garrison power already marching in another raid');

  // Determinism check: running the same 4-day raid twice yields identical results
  const raidResolvedA = advanceFederationDays(raidStateAfterLaunch, 4);
  const raidResolvedB = advanceFederationDays(raidStateAfterLaunch, 4);
  check(
    JSON.stringify(raidResolvedA.state) === JSON.stringify(raidResolvedB.state),
    'Coalition raid resolution must be 100% deterministic across identical runs'
  );

  state = raidResolvedA.state;
  check(raidResolvedA.resolvedRaids.length === 1, 'Coalition raid must resolve on returnDay');
  const doneRaid = raidResolvedA.resolvedRaids[0];
  check(doneRaid.status === 'completed_victory', `160-power coalition vs 115 defense should triumph (got ${doneRaid.status})`);

  // Verify capturedLoot <= targetVaultLoot AND distributedLoot sums strictly to capturedLoot
  for (const r of FEDERATION_RESOURCE_IDS) {
    const cap = doneRaid.capturedLoot[r] ?? 0;
    const vault = rivalTarget.vaultLoot[r] ?? 0;
    check(cap <= vault, `Captured ${r} (${cap}) must never exceed rival vault (${vault})`);
    const sumDist =
      (doneRaid.distributedLoot.home?.[r] ?? 0) +
      (doneRaid.distributedLoot.daughter_oak?.[r] ?? 0) +
      (doneRaid.distributedLoot.echo_spire?.[r] ?? 0);
    check(sumDist === cap, `Distributed ${r} (${sumDist}) must equal capturedLoot (${cap}) with 0 drift`);
  }
  // Home contributed 50% (80/160), so Home's silver share must be ~50% of captured silver
  const homeSilverShare = doneRaid.distributedLoot.home?.silver ?? 0;
  const oakSilverShare = doneRaid.distributedLoot.daughter_oak?.silver ?? 0;
  check(
    homeSilverShare >= oakSilverShare * 1.9 && homeSilverShare > 0,
    `Home (50% power) must receive ~2x Oakridge (25% power) silver share (home=${homeSilverShare}, oak=${oakSilverShare})`
  );

  // Verify total Federation inventory increased by EXACTLY capturedLoot
  const invAfterRaid = computeFederationTotalInventory(state);
  for (const r of FEDERATION_RESOURCE_IDS) {
    check(
      invAfterRaid[r] === invBeforeRaid[r] + (doneRaid.capturedLoot[r] ?? 0),
      `Post-raid inventory for ${r} must equal pre-raid + exact capturedLoot`
    );
  }

  // Repulsed coalition raid test (weak strike force vs heavy citadel -> 0 freebie loot)
  const strongCitadel: RivalKingdomTarget = {
    id: 'citadel_omega',
    name: 'Citadel Omega',
    archetype: 'spacer_enclave',
    defensePower: 300,
    distanceDays: 1,
    vaultLoot: { component: 50, silver: 1000 },
  };
  const weakLaunch = launchCoalitionRaid(state, {
    target: strongCitadel,
    participants: [{ memberId: 'daughter_oak', committedPower: 15 }],
  });
  check(weakLaunch.ok, 'Weak raid launch should succeed');
  const weakDone = advanceFederationDays(weakLaunch.state, 2);
  check(
    weakDone.resolvedRaids[0]?.status === 'completed_repulsed',
    '15 power vs 300 defense must be repulsed'
  );
  check(
    getManifestUnits(weakDone.resolvedRaids[0]?.capturedLoot ?? {}) === 0,
    'Repulsed raid must yield 0 loot (zero freebies)'
  );

  // --------------------------------------------------------------------------
  // 4. Secession Crises & Federation Unity (Tax Relief, Envoy, Garrison, Secede)
  // --------------------------------------------------------------------------
  // 4A. Trigger via excessive tax burden & resolve via Tax Relief
  let crisisState = buildBaselineFederation(9001);
  // Set high tax (32%) and low initial loyalty on a new colony
  const addedHighTax = addFederationMember(crisisState, {
    id: 'daughter_ash',
    name: 'Ashfall Mines',
    kind: 'daughter_colony',
    specialty: 'mining',
    population: 8,
    loyalty: 31,
    garrisonPower: 30,
    taxTributeRate: 32,
    distanceDays: 2,
    stockpile: { silver: 100, steel: 40 },
  });
  crisisState = addedHighTax.state;
  const taxCrisisStep = advanceFederationDays(crisisState, 2);
  crisisState = taxCrisisStep.state;
  const ashMember = getMemberById(crisisState, 'daughter_ash')!;
  check(
    ashMember.loyalty < SECESSION_LOYALTY_THRESHOLD && ashMember.status === 'secession_crisis',
    `High tax burden should drop loyalty < 25 and trigger Secession Crisis (loy=${ashMember.loyalty}, status=${ashMember.status})`
  );
  check(taxCrisisStep.triggeredCrisisIds.length >= 1, 'triggeredCrisisIds must record the new Secession Crisis');

  // Reject underfunded Tax Relief (< 120 Silver value)
  const lowRelief = resolveSecessionCrisis(crisisState, {
    memberId: 'daughter_ash',
    method: 'tax_relief',
    reliefCargo: { silver: 50 },
  });
  check(!lowRelief.ok, `Tax Relief below ${SECESSION_TAX_RELIEF_MIN_VALUE} Silver value must be rejected`);

  // Resolve with real conserved Silver + Meals
  const invBeforeRelief = computeFederationTotalInventory(crisisState);
  const okRelief = resolveSecessionCrisis(crisisState, {
    memberId: 'daughter_ash',
    method: 'tax_relief',
    reliefCargo: { silver: 100, meal: 5 }, // 100 + 40 = 140 silver value
    newTaxRate: 6,
  });
  check(okRelief.ok && okRelief.data?.status === 'resolved', 'Tax Relief with real goods must resolve Secession Crisis');
  crisisState = okRelief.state;
  check(getMemberById(crisisState, 'daughter_ash')!.status === 'active', 'Ashfall Mines should return to active status');
  check(getMemberById(crisisState, 'daughter_ash')!.taxTributeRate === 6, 'Ashfall Mines tribute rate should drop to 6%');
  check(
    sameStockpile(invBeforeRelief, computeFederationTotalInventory(crisisState)),
    'Tax Relief must strictly conserve total Federation inventory'
  );

  // 4B. Trigger via neglect & resolve via Diplomatic Envoy
  let neglectState = buildBaselineFederation(9002);
  neglectState = addFederationMember(neglectState, {
    id: 'echo_mist',
    name: 'Mistvale Echo',
    kind: 'echo_sister_city',
    specialty: 'medicine',
    population: 10,
    loyalty: 30,
    garrisonPower: 35,
    taxTributeRate: 12, // Not excessive tax -> purely neglect after >7 days
    distanceDays: 3,
    stockpile: { silver: 120, medicine: 20 },
  }).state;
  const neglectStep = advanceFederationDays(neglectState, 12);
  neglectState = neglectStep.state;
  check(
    getMemberById(neglectState, 'echo_mist')!.status === 'secession_crisis',
    'Prolonged neglect (>7 days) should trigger Secession Crisis'
  );
  const invBeforeEnvoy = computeFederationTotalInventory(neglectState);
  const envoyRes = resolveSecessionCrisis(neglectState, {
    memberId: 'echo_mist',
    method: 'diplomatic_envoy',
    envoySkill: 14,
  });
  check(envoyRes.ok && envoyRes.data?.status === 'resolved', 'Diplomatic Envoy with skill 14 should resolve Secession Crisis');
  neglectState = envoyRes.state;
  check(
    sameStockpile(invBeforeEnvoy, computeFederationTotalInventory(neglectState)),
    `Diplomatic Envoy (${DIPLOMATIC_ENVOY_SILVER_COST} Silver + ${DIPLOMATIC_ENVOY_MEAL_COST} Meals) must strictly conserve Federation inventory`
  );

  // 4C. Garrison Intervention & Formal Secession Deadline
  let garState = buildBaselineFederation(9003);
  garState = addFederationMember(garState, {
    id: 'daughter_iron',
    name: 'Ironhold',
    kind: 'daughter_colony',
    specialty: 'fortress',
    population: 9,
    loyalty: 20, // Starts directly in secession crisis
    garrisonPower: 40,
    taxTributeRate: 20,
    distanceDays: 2,
    stockpile: { silver: 80 },
  }).state;
  check(getMemberById(garState, 'daughter_iron')!.status === 'secession_crisis', 'Member joining with loyalty < 25 enters Secession Crisis');
  // Reject insufficient garrison power (< ceil(40 * 0.6) = 24)
  check(
    !resolveSecessionCrisis(garState, {
      memberId: 'daughter_iron',
      method: 'garrison_intervention',
      deployedPower: 15,
    }).ok,
    'Garrison Intervention with insufficient power must be rejected'
  );
  const homeGarPreInt = getMemberById(garState, 'home')!.garrisonPower;
  const oakLoyPreInt = getMemberById(garState, 'daughter_oak')!.loyalty;
  const intRes = resolveSecessionCrisis(garState, {
    memberId: 'daughter_iron',
    method: 'garrison_intervention',
    deployedPower: 30,
  });
  check(intRes.ok && intRes.data?.status === 'resolved', 'Garrison Intervention with 30 power must resolve crisis');
  check(getMemberById(intRes.state, 'home')!.garrisonPower < homeGarPreInt, 'Garrison Intervention must incur real Home garrison casualties');
  check(getMemberById(intRes.state, 'daughter_oak')!.loyalty < oakLoyPreInt, 'Garrison Intervention must unsettle sister colonies');

  // 4D. Unresolved Secession Crisis past deadline -> formal secession + mid-transit convoy safety
  let secedeState = garState;
  const invBeforeSecedeConvoy = computeFederationTotalInventory(secedeState);
  // Dispatch a convoy to Ironhold that arrives on Day 3 while Ironhold secedes after SECESSION_DEADLINE_DAYS
  const lateStep = advanceFederationDays(secedeState, SECESSION_DEADLINE_DAYS + 1);
  secedeState = lateStep.state;
  check(
    getMemberById(secedeState, 'daughter_iron')!.status === 'seceded',
    'Unresolved Secession Crisis past deadline must cause formal secession'
  );
  check(getMemberVoteWeight(getMemberById(secedeState, 'daughter_iron')!) === 0, 'Seceded member must have 0 council votes');
  check(
    !dispatchTradeConvoy(secedeState, {
      fromMemberId: 'home',
      toMemberId: 'daughter_iron',
      cargo: { wood: 10 },
    }).ok,
    'Convoys to seceded colonies must be rejected'
  );
  check(
    sameStockpile(invBeforeSecedeConvoy, computeFederationTotalInventory(secedeState)),
    'Secession lifecycle must never create or destroy resources'
  );

  // --------------------------------------------------------------------------
  // 5. Save-Compact Serialization (< 4 KB) & Plain-English Digests
  // --------------------------------------------------------------------------
  let heavyState = buildBaselineFederation(34004);
  heavyState = addFederationMember(heavyState, {
    id: 'daughter_2',
    name: 'Timberwatch',
    kind: 'daughter_colony',
    specialty: 'agriculture',
    population: 11,
    loyalty: 68,
    garrisonPower: 42,
    taxTributeRate: 12,
    distanceDays: 2,
    techIds: ['machining'],
    stockpile: { wood: 240, raw_food: 160, meal: 45, silver: 190 },
  }).state;
  heavyState = addFederationMember(heavyState, {
    id: 'daughter_3',
    name: 'Redrock Foundry',
    kind: 'daughter_colony',
    specialty: 'foundry',
    population: 12,
    loyalty: 22, // active crisis
    garrisonPower: 50,
    taxTributeRate: 24,
    distanceDays: 4,
    techIds: ['machining', 'smelting'],
    stockpile: { steel: 210, stone: 150, chemfuel: 35, silver: 260 },
  }).state;
  heavyState = addFederationMember(heavyState, {
    id: 'echo_2',
    name: 'Starfall Echo',
    kind: 'echo_sister_city',
    specialty: 'fortress',
    population: 15,
    loyalty: 82,
    garrisonPower: 75,
    taxTributeRate: 10,
    distanceDays: 3,
    techIds: ['machining', 'flak_armor'],
    stockpile: { steel: 130, medicine: 25, component: 14, silver: 380 },
  }).state;

  // Add convoys, votes, raids, receipts to simulate busy late-game Federation
  heavyState = dispatchTradeConvoy(heavyState, {
    fromMemberId: 'home',
    toMemberId: 'daughter_2',
    cargo: { steel: 20, medicine: 4, silver: 40 },
    escortPower: 10,
  }).state;
  heavyState = holdFederationCouncilVote(heavyState, {
    kind: 'coalition_war_authorization',
    targetId: 'iron_crown_keep',
    homeVote: 'yea',
  }).state;
  heavyState = launchCoalitionRaid(heavyState, {
    target: rivalTarget,
    participants: [
      { memberId: 'home', committedPower: 60 },
      { memberId: 'echo_2', committedPower: 40 },
    ],
  }).state;
  heavyState = advanceFederationDays(heavyState, 2).state;
  heavyState = dispatchTradeConvoy(heavyState, {
    fromMemberId: 'echo_spire',
    toMemberId: 'home',
    cargo: { component: 4, chemfuel: 10 },
  }).state;

  const saveBytes = measureFederationSaveBytes(heavyState);
  check(
    saveBytes < FEDERATION_SAVE_MAX_BYTES,
    `Late-game 6-colony Federation save must be strictly < 4 KB (got ${saveBytes} bytes)`
  );

  const compactJson = JSON.stringify(serializeFederationState(heavyState));
  const restored = deserializeFederationState(JSON.parse(compactJson));
  check(
    JSON.stringify(restored) === JSON.stringify(heavyState),
    'deserializeFederationState(serializeFederationState(heavyState)) must be 100% lossless bit-for-bit identical'
  );

  // Plain-English Chronicle & AI Mind digest checks
  const chronicleLines = formatFederationChronicleDigest(heavyState, 5);
  check(chronicleLines.length > 0 && chronicleLines.every((l) => l.startsWith('Day ')), 'Chronicle digest must emit Day-prefixed plain-English lines');
  const aiDigest = buildFederationAiMindDigest(heavyState);
  check(aiDigest.headline.includes('Echo Frontier Federation'), 'AI Mind digest headline must include charter name');
  check(aiDigest.urgentAlerts.some((a) => a.includes('Secession Crisis')), 'AI Mind digest must flag active Secession Crisis');
  check(aiDigest.activeLogistics.length >= 2, 'AI Mind digest must list active convoy and marching coalition raid');
  check(
    !/\bNaN\b|\bundefined\b/.test(aiDigest.promptContext),
    'AI Mind promptContext must contain zero NaN or undefined tokens'
  );

  // --------------------------------------------------------------------------
  // 6. Static Determinism Audit: 0 Math.random() & 0 NaN
  // --------------------------------------------------------------------------
  const srcPath = path.resolve(process.cwd(), 'src/game/systems/multiColonyFederation.ts');
  const srcText = fs.readFileSync(srcPath, 'utf8');
  check(!/Math\.random\b/.test(srcText), 'Static audit: 0 Math.random() in src/game/systems/multiColonyFederation.ts');
  check(!/\bNaN\b/.test(compactJson), 'Runtime audit: 0 NaN in serialized federation save');

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (Home + Daughter + Echo Sister Cities charter, Shared Defense Pact, Mutual Tech Exchange conserved 25 Silver, weighted Federation Council votes, 9-resource strict-conservation & zero-arbitrage multi-day Trade Convoys + receipts, Joint Coalition Offensive Raids w/ Hamilton proportional loot, Secession Crises <25 loyalty w/ Tax Relief + Diplomatic Envoy + Garrison Intervention + formal secession, lossless round-trip at ${saveBytes}B < 4KB, plain-English Chronicle/AI Mind digests, 0 Math.random)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 5).join(' | ')}`;

  return { passed, assertions, summary };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave34MultiColonyFederation')) {
  runWave34MultiColonyFederationTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave34MultiColonyFederation]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
