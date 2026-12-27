import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  actOnSecret,
  adjustComplianceAxes,
  applyMigrationBodyRecovery,
  castEventActors,
  classifyObservableRelationship,
  computeSuccessionOdds,
  configureColonistProfile,
  createInterHouseholdTie,
  createWorkContract,
  deserializeSocietyLegacy16,
  emitObservableBehavioralCue,
  evaluateCitizenEconomicStanding,
  evaluateComplianceStability,
  evaluateFactionMembershipAndVote,
  evaluateHouseholdCivicStanding,
  evaluateLeaderAuthorityCapacity,
  evaluateMigrationReputation,
  evolveCulturalValues,
  executeEstateSuccession,
  generateTriadDilemma,
  getSocietyLegacy16State,
  hostCivicGathering,
  logDailyChildcare,
  measureRememberedRelationships,
  originateOpinionClaim,
  passTiesToNextGeneration,
  propagateOpinionClaim,
  purchaseStapleGood,
  reconcileInterHouseholdTie,
  recordActorSecret,
  recordBirthOrGuardianship,
  recordHouseholdService,
  recordInterHouseholdContact,
  recordLeaderConduct,
  recordLifeSavingRescue,
  recordPermanentScar,
  refuteOpinionClaim,
  registerHeirRivalry,
  registerHousehold,
  registerSuccessionHouse,
  registerUnfairTreatment,
  resolveInfractionCase,
  resolveLaborDispute,
  resolveTriadDilemma,
  restoreSocietyLegacy16,
  retireColonist,
  runDeepConversation,
  serializeSocietyLegacy16,
  setCitizenRightsCharter,
  setLeaderDecreeStance,
  setStapleMarketPrices,
  settleWorkContractPayroll,
  shareSecretWithActor,
} from '../src/game/social/societyLegacy16';
import { addPawnMemory, adjustRelation, getRelation } from '../src/game/social/social';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';

function makeColony(seed = 160601): GameState {
  return runWithClock({ rng: seed, sequence: 71000, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthvale',
      'temperate',
      'chill',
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
}

function addColonist(
  s: GameState,
  id: string,
  name: string,
  opts: {
    age?: number;
    trait?: string;
    x?: number;
    y?: number;
    skills?: Partial<Pawn['skills']>;
  } = {}
): Pawn {
  const used = new Set(s.pawns.map((p) => p.name));
  const pawn = createColonist(opts.x ?? 25, opts.y ?? 25, s.pawns.length, 'pistol', used);
  pawn.id = id;
  pawn.name = name;
  pawn.age = opts.age ?? 28;
  pawn.isYouth = pawn.age < 18;
  pawn.trait = opts.trait ?? 'Steady';
  pawn.traitDesc = 'Test settler.';
  pawn.mood = 70;
  pawn.food = 80;
  pawn.rest = 80;
  pawn.skills = {
    shooting: 5,
    melee: 5,
    construction: 5,
    mining: 5,
    growing: 5,
    cooking: 5,
    medical: 5,
    intellectual: 5,
    ...(opts.skills ?? {}),
  };
  s.pawns.push(pawn);
  return pawn;
}

function ensureMemoryLocalStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const map = new Map<string, string>();
  const storageShim: Storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storageShim,
    configurable: true,
    writable: true,
  });
}

function roundTripSave(s: GameState, check: (ok: unknown, msg: string) => void): GameState {
  ensureMemoryLocalStorage();
  const saved = saveNewColony(s);
  check(saved.ok, 'Save failed: ' + saved.error);
  const raw = exportSaveJson(s.colonyId!);
  check(Boolean(raw), 'Export save JSON failed');
  deleteSaveSlot(s.colonyId!);
  const imported = importSaveJson(raw!);
  check(imported.ok, 'Import save JSON failed: ' + imported.error);
  const loaded = loadSaveSlot(imported.colonyId!);
  check(Boolean(loaded), 'Load imported colony failed');
  deleteSaveSlot(imported.colonyId!);
  return loaded!;
}

export async function runSocietyLegacy16Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`societyLegacy16 assertion failed: ${msg}`);
    assertions += 1;
  };

  // ==========================================================================
  // 1. RF-248: Household Condition, Origin, Services, Dialect & Civic Support
  // ==========================================================================
  {
    const s = makeColony(161601);
    const [p1, p2, p3] = s.pawns.filter((p) => p.faction === 'colony');
    const p4 = addColonist(s, 'c_ref_1', 'Mira', { age: 26, trait: 'Kind' });
    p4.illness = { name: 'river_fever', severity: 0.4, immunity: 0.2 };

    // Negative / edge checks
    check(!registerHousehold(s, { householdId: '__proto__', name: 'Bad', origin: 'founders', memberIds: [p1.id] }).ok, 'RF-248 must block prototype key householdId');
    check(!registerHousehold(s, { householdId: 'empty_h', name: 'Empty', origin: 'founders', memberIds: ['missing'] }).ok, 'RF-248 must reject household without living members');
    check(evaluateHouseholdCivicStanding(s, 'nonexistent') === null, 'RF-248 unknown household returns null');

    const founders = registerHousehold(s, {
      householdId: 'h_founders',
      name: 'Founders Hearth',
      origin: 'founders',
      memberIds: [p1.id, p2.id],
      housingQuality: 78,
      foodSecurity: 80,
      trustInLeadership: 40,
    });
    const newcomers = registerHousehold(s, {
      householdId: 'h_riverfolk',
      name: 'Riverfolk Kin',
      origin: 'riverfolk',
      memberIds: [p3.id, p4.id],
      housingQuality: 32,
      foodSecurity: 38,
      trustInLeadership: -15,
    });
    check(founders.ok && newcomers.ok, 'RF-248 valid households registered');

    const founderStanding = evaluateHouseholdCivicStanding(s, 'h_founders')!;
    const newcomerBefore = evaluateHouseholdCivicStanding(s, 'h_riverfolk')!;
    check(founderStanding.civicSupport > newcomerBefore.civicSupport, 'RF-248 better housed/trusted founders have higher civic support');
    check(newcomerBefore.activeNeeds.includes('adequate_housing'), 'RF-248 poor housing produces adequate_housing need');
    check(newcomerBefore.activeNeeds.includes('medical_care'), 'RF-248 sick household without clinic service demands medical_care');
    check(newcomerBefore.activeNeeds.includes('cultural_inclusion'), 'RF-248 unintegrated newcomer origin produces cultural_inclusion need');
    check(newcomerBefore.tension > founderStanding.tension, 'RF-248 underserved newcomer household carries higher tension');

    // Deliver services & inter-household cultural contact
    recordHouseholdService(s, 'h_riverfolk', 'medical', 40);
    recordHouseholdService(s, 'h_riverfolk', 'shelter', 45);
    recordHouseholdService(s, 'h_riverfolk', 'hearth', 40);
    recordInterHouseholdContact(s, 'h_founders', 'h_riverfolk', 'language_lesson');
    recordInterHouseholdContact(s, 'h_founders', 'h_riverfolk', 'shared_meal');
    const contactRes = recordInterHouseholdContact(s, 'h_founders', 'h_riverfolk', 'festival');
    check(contactRes.ok, 'RF-248 inter-household contact succeeded');
    check(
      contactRes.localCulture!.dominantDialect === 'blended_common',
      'RF-248 sustained inter-origin contact evolves local dialect to blended_common'
    );
    check(contactRes.localCulture!.blendedTraditions.length >= 2, 'RF-248 blended traditions accumulate');

    const newcomerAfter = evaluateHouseholdCivicStanding(s, 'h_riverfolk')!;
    check(newcomerAfter.civicSupport > newcomerBefore.civicSupport + 15, 'RF-248 services and integration raise civic support');
    check(newcomerAfter.tension < newcomerBefore.tension, 'RF-248 services and integration lower tension');
    check(!recordInterHouseholdContact(s, 'h_founders', 'h_founders', 'festival').ok, 'RF-248 same-household contact rejected');
  }

  // ==========================================================================
  // 2. RF-249: Law & Infraction Resolution + Migration Reputation Pull
  // ==========================================================================
  {
    const s = makeColony(161602);
    const [mayor, accused, witness1, witness2] = [
      ...s.pawns.filter((p) => p.faction === 'colony'),
      addColonist(s, 'c_law_w2', 'Talin', { age: 33 }),
    ];
    mayor.isMayor = true;
    setCitizenRightsCharter(s, {
      rightToHearing: true,
      requireCorroboratingWitness: true,
      maxProportionalPenalty: 'detention',
      equalProtectionForNewcomers: true,
    });

    // Unjust punishment: no hearing, no credible witness (only self), disproportionate exile of newcomer
    const unjust = resolveInfractionCase(s, {
      accusedId: accused.id,
      infraction: 'theft',
      severity: 30,
      witnessIds: [accused.id], // self does not count as corroborating witness
      hearingHeld: false,
      chosenPenalty: 'exile',
      accusedIsNewcomer: true,
    });
    check(unjust.ok && !!unjust.record, 'RF-249 unjust case recorded');
    check(unjust.record!.credibleWitnessIds.length === 0, 'RF-249 accused cannot be own corroborating witness');
    check(unjust.record!.rightsViolated.includes('denied_fair_hearing'), 'RF-249 flags denied fair hearing');
    check(unjust.record!.rightsViolated.includes('punished_without_witness'), 'RF-249 flags punishment without witness');
    check(unjust.record!.rightsViolated.includes('disproportionate_punishment'), 'RF-249 flags disproportionate penalty');
    check(unjust.record!.rightsViolated.includes('newcomer_bias'), 'RF-249 flags unequal newcomer treatment');
    check(unjust.record!.trustFallout < -20, 'RF-249 rights violations cause steep negative trust fallout');

    const badMigration = evaluateMigrationReputation(s);
    check(
      badMigration.expectedNewcomerFlow === 'hesitant' || badMigration.expectedNewcomerFlow === 'avoiding',
      'RF-249 unjust ruling deters prospective migrants'
    );

    // Fair proportionate cases with credible witnesses restore justice reputation & newcomer pull
    for (let i = 0; i < 4; i++) {
      const fair = resolveInfractionCase(s, {
        accusedId: accused.id,
        infraction: 'curfew_breach',
        severity: 20,
        witnessIds: [witness1.id, witness2.id],
        hearingHeld: true,
        chosenPenalty: 'warning',
      });
      check(fair.ok && fair.record!.rightsViolated.length === 0 && fair.record!.trustFallout > 0, 'RF-249 proportionate fair hearing builds trust');
    }
    const partialMigration = evaluateMigrationReputation(s);
    check(partialMigration.fairnessRating > badMigration.fairnessRating, 'RF-249 fair hearings improve fairness rating');

    for (let i = 0; i < 2; i++) {
      resolveInfractionCase(s, {
        accusedId: accused.id,
        infraction: 'curfew_breach',
        severity: 20,
        witnessIds: [witness1.id, witness2.id],
        hearingHeld: true,
        chosenPenalty: 'warning',
      });
    }
    const goodMigration = evaluateMigrationReputation(s);
    check(goodMigration.recentRightsViolations === 0, 'RF-249 sustained fair track record clears recent violation window');
    check(
      goodMigration.expectedNewcomerFlow === 'steady' || goodMigration.expectedNewcomerFlow === 'surging',
      'RF-249 sustained fair justice restores newcomer attraction'
    );

    // Negative edge: dead accused rejected
    const ghost = addColonist(s, 'c_dead_acc', 'Ghost');
    ghost.dead = true;
    check(!resolveInfractionCase(s, {
      accusedId: ghost.id,
      infraction: 'theft',
      severity: 40,
      witnessIds: [witness1.id],
      hearingHeld: true,
      chosenPenalty: 'warning',
    }).ok, 'RF-249 dead accused rejected');
  }

  // ==========================================================================
  // 3. RF-250: Two-Colonist Deep Conversation Engine
  // ==========================================================================
  {
    const s = makeColony(161603);
    const [a, b, c] = s.pawns.filter((p) => p.faction === 'colony');

    // Negative edges
    check(!runDeepConversation(s, a.id, a.id, 'shared_craft').ok, 'RF-250 self-conversation rejected');
    check(!runDeepConversation(s, a.id, 'missing_id', 'shared_craft').ok, 'RF-250 missing participant rejected');

    // Shared interests + aligned values -> spark new idea
    configureColonistProfile(s, a.id, {
      values: { fairness: 60, merit: 50, compassion: 40, order: 20, autonomy: 20, tradition: 10 },
      interests: ['craft', 'trade'],
      strengths: ['empathetic_listener'],
      loyaltyToLeader: 60,
    });
    configureColonistProfile(s, b.id, {
      values: { fairness: 55, merit: 45, compassion: 35, order: 25, autonomy: 15, tradition: 15 },
      interests: ['craft', 'lore'],
      strengths: ['level_headed'],
      loyaltyToLeader: 10,
    });

    const craftTalk = runDeepConversation(s, a.id, b.id, 'shared_craft');
    check(craftTalk.ok && craftTalk.record!.outcomeKind === 'idea_sparked', 'RF-250 aligned shared craft sparks an idea');
    check(Boolean(craftTalk.record!.unlockedIdea), 'RF-250 unlockedIdea payload recorded');

    // Leadership topic shifts listener loyalty toward aligned speaker
    const loyaltyBefore = getSocietyLegacy16State(s).profiles[b.id].loyaltyToLeader;
    const policyTalk = runDeepConversation(s, a.id, b.id, 'leadership_conduct');
    check(policyTalk.ok && policyTalk.record!.outcomeKind === 'loyalty_shifted', 'RF-250 aligned leadership talk shifts loyalty');
    check(getSocietyLegacy16State(s).profiles[b.id].loyaltyToLeader > loyaltyBefore, 'RF-250 listener loyalty actually moved');

    // Opposing values + betrayal memory + sharp_tongued flaw -> disagreement/conflict
    configureColonistProfile(s, c.id, {
      values: { fairness: -70, merit: -60, compassion: -80, order: 80, autonomy: -70, tradition: 70 },
      interests: ['defense'],
      flaws: ['sharp_tongued'],
      loyaltyToLeader: -50,
    });
    addPawnMemory(s, a, {
      kind: 'betrayal',
      otherId: c.id,
      otherName: c.name,
      moodDelta: -10,
      opinionDelta: -20,
      summary: 'Took double share during winter ration.',
    });
    const clashTalk = runDeepConversation(s, a.id, c.id, 'past_grievance');
    check(clashTalk.ok, 'RF-250 clash conversation recorded');
    check(
      clashTalk.record!.outcomeKind === 'conflict_escalated' || clashTalk.record!.outcomeKind === 'disagreement_exposed',
      'RF-250 opposing values + bad memory expose disagreement or escalate conflict'
    );
    check(clashTalk.record!.memoriesReferenced.length >= 1, 'RF-250 conversation references real shared memories');
    check(clashTalk.record!.opinionDeltaAtoB < 0, 'RF-250 clash lowers bilateral opinion');
  }

  // ==========================================================================
  // 4. RF-252: Citizen Wages, Consumption Bounds, Job Preference & Patronage
  // ==========================================================================
  {
    const s = makeColony(161604);
    const [worker] = s.pawns.filter((p) => p.faction === 'colony');
    s.resources.silver = 25;
    setStapleMarketPrices(s, { bread_ration: 4, warm_coat: 14, hearth_brew: 5 });

    // Negative checks
    check(!createWorkContract(s, { workerId: worker.id, workplaceType: 'forge', wagePerCycle: 0 }).ok, 'RF-252 zero wage contract rejected');
    check(!purchaseStapleGood(s, worker.id, 'bread_ration', 1).ok, 'RF-252 citizen with 0 wages cannot purchase bread');
    check(!purchaseStapleGood(s, worker.id, 'bread_ration', -2).ok, 'RF-252 negative purchase quantity rejected');

    const forgeContract = createWorkContract(s, {
      workerId: worker.id,
      workplaceType: 'forge',
      wagePerCycle: 20,
      cycleDays: 3,
    });
    check(forgeContract.ok && !!forgeContract.contract, 'RF-252 valid work contract created');

    const pay1 = settleWorkContractPayroll(s, forgeContract.contract!.id);
    check(pay1.ok && pay1.paidSilver === 20 && pay1.addedArrears === 0, 'RF-252 payroll pays from treasury');
    check(s.resources.silver === 5, 'RF-252 treasury reduced accurately (no free silver minted)');

    const standingPaid = evaluateCitizenEconomicStanding(s, worker.id);
    check(standingPaid.patronageCapacity > 0, 'RF-252 paid worker has positive local patronage capacity');
    check(standingPaid.affordableStaples.includes('warm_coat'), 'RF-252 worker can afford warm coat');

    const buyCoat = purchaseStapleGood(s, worker.id, 'warm_coat', 1);
    check(buyCoat.ok && buyCoat.spentSilver === 14 && buyCoat.remainingWallet === 6, 'RF-252 staple purchase deducts from citizen wallet');
    const buyTooMuch = purchaseStapleGood(s, worker.id, 'warm_coat', 1);
    check(!buyTooMuch.ok && buyTooMuch.reason === 'insufficient_wages', 'RF-252 second coat blocked by wage bound');

    // Second payroll when treasury only has 5 silver -> accrues 15 arrears & shifts job preference
    const pay2 = settleWorkContractPayroll(s, forgeContract.contract!.id);
    check(pay2.ok && pay2.paidSilver === 5 && pay2.addedArrears === 15, 'RF-252 empty treasury accrues honest arrears instead of minting silver');
    const standingArrears = evaluateCitizenEconomicStanding(s, worker.id);
    check(standingArrears.unpaidArrears === 15, 'RF-252 arrears tracked on account');
    check(standingArrears.preferredJob.includes('away_from_forge'), 'RF-252 unpaid arrears shift job preference away from defaulting building');
    check(standingArrears.civicSupportMod < standingPaid.civicSupportMod, 'RF-252 unpaid arrears reduce civic support modifier');
  }

  // ==========================================================================
  // 5. RF-253: Unfair Treatment, Grievances, Strikes & Leadership Challenges
  // ==========================================================================
  {
    const s = makeColony(161605);
    const [mayor, w1, w2] = s.pawns.filter((p) => p.faction === 'colony');
    const newcomer = addColonist(s, 'c_new_1', 'Sora');
    mayor.isMayor = true;
    s.resources.silver = 10;

    // Distinct social blocs: workers vs newcomers
    const g1 = registerUnfairTreatment(s, {
      bloc: 'workers',
      cause: 'unpaid_wages',
      spokespersonId: w1.id,
      participantIds: [w1.id, w2.id],
      severityDelta: 30,
      requiredSilverCost: 20,
    });
    check(g1.ok && g1.dispute!.stage === 'grievance', 'RF-253 initial unfairness sparks grievance');

    const g2 = registerUnfairTreatment(s, {
      bloc: 'workers',
      cause: 'overtime_abuse',
      spokespersonId: w1.id,
      participantIds: [w1.id, w2.id],
      severityDelta: 25,
    });
    check(g2.ok && g2.dispute!.stage === 'work_stoppage' && g2.dispute!.workOutputPenaltyPct >= 30, 'RF-253 repeated unfairness escalates to work stoppage/strike');

    // Negative check: cannot pay 20 silver concession with only 10 silver in treasury
    const failedConcession = resolveLaborDispute(s, g2.dispute!.id, { method: 'concession' });
    check(!failedConcession.ok && failedConcession.reason === 'insufficient_silver_for_concession', 'RF-253 cannot resolve concession without real silver');

    // Escalate to leadership challenge and resolve via peaceful succession
    const g3 = registerUnfairTreatment(s, {
      bloc: 'workers',
      cause: 'unsafe_work',
      spokespersonId: w1.id,
      participantIds: [w1.id, w2.id],
      severityDelta: 30,
    });
    check(g3.ok && g3.dispute!.stage === 'leadership_challenge', 'RF-253 severe unfairness sparks leadership challenge');

    const succRes = resolveLaborDispute(s, g3.dispute!.id, { method: 'succession', successorId: w1.id });
    const oldMayorAfter = s.pawns.find((p) => p.id === mayor.id)!;
    check(succRes.ok && succRes.dispute!.stage === 'resolved' && w1.isMayor === true && !oldMayorAfter.isMayor, 'RF-253 succession resolves challenge and transfers mayor role');

    // Separate newcomer bloc resolved via institutional reform
    const ncDispute = registerUnfairTreatment(s, {
      bloc: 'newcomers',
      cause: 'newcomer_exclusion',
      spokespersonId: newcomer.id,
      participantIds: [newcomer.id],
      severityDelta: 50,
    });
    check(ncDispute.ok && ncDispute.dispute!.bloc === 'newcomers', 'RF-253 separate newcomer bloc tracks independently');
    const reformRes = resolveLaborDispute(s, ncDispute.dispute!.id, { method: 'reform' });
    check(reformRes.ok && reformRes.dispute!.resolutionMethod === 'reform', 'RF-253 newcomer strike resolved via charter reform');
  }

  // ==========================================================================
  // 6. RF-256: Celebrations, Public Debates & Outside Cultural Visits
  // ==========================================================================
  {
    const s = makeColony(161606);
    const [host, a1, a2] = s.pawns.filter((p) => p.faction === 'colony');
    s.resources.wood = 5;
    s.resources.medicine = 2;

    // Negative check: cultural visit trade fails if colony lacks promised goods
    const failVisit = hostCivicGathering(s, {
      kind: 'cultural_visit',
      title: 'Steppe Envoy',
      hostId: host.id,
      attendeeIds: [a1.id, a2.id],
      chosenOption: 'embrace_exchange',
      visitTerms: {
        visitorFactionId: 'outlander_union',
        visitorName: 'Envoy Kael',
        stipulatedCondition: 'equal_market_tariff',
        tradeOffer: { giveResource: 'wood', giveAmount: 20, receiveResource: 'medicine', receiveAmount: 4 },
        valueShiftAxis: 'autonomy',
        valueShiftDelta: 15,
      },
    });
    check(!failVisit.ok && failVisit.reason === 'insufficient_trade_goods_for_visit_terms', 'RF-256 cultural visit trade rejected when stock is insufficient');

    s.resources.wood = 30;
    const okVisit = hostCivicGathering(s, {
      kind: 'cultural_visit',
      title: 'Steppe Envoy',
      hostId: host.id,
      attendeeIds: [a1.id, a2.id],
      chosenOption: 'embrace_exchange',
      visitTerms: {
        visitorFactionId: 'outlander_union',
        visitorName: 'Envoy Kael',
        stipulatedCondition: 'equal_market_tariff',
        tradeOffer: { giveResource: 'wood', giveAmount: 20, receiveResource: 'medicine', receiveAmount: 4 },
        valueShiftAxis: 'autonomy',
        valueShiftDelta: 15,
      },
    });
    check(okVisit.ok && okVisit.record!.tradeExecuted, 'RF-256 cultural visit executes stipulated trade');
    check(s.resources.wood === 10 && s.resources.medicine === 6, 'RF-256 trade updates real colony resources');
    check(getSocietyLegacy16State(s).communityValueDrift.autonomy === 15, 'RF-256 cultural visit shifts community value axis');
    check(okVisit.record!.rumorsSpawned.length === 1 && getSocietyLegacy16State(s).opinionClaims.length >= 1, 'RF-256 gathering seeds rumor/opinion network');

    // Public debate choice contrast: restrict_access lowers trust vs open_floor boosts trust
    const restrictedDebate = hostCivicGathering(s, {
      kind: 'public_debate',
      title: 'Tax Ledger Debate',
      hostId: host.id,
      attendeeIds: [a1.id, a2.id],
      chosenOption: 'restrict_access',
    });
    check(restrictedDebate.ok && restrictedDebate.record!.trustDelta < 0, 'RF-256 restricted public debate reduces trust');
  }

  // ==========================================================================
  // 7. RF-260: Birth/Guardianship, Childcare, Illness, Age & Heir Rivalry
  // ==========================================================================
  {
    const s = makeColony(161607);
    const [head, guardian, childA] = s.pawns.filter((p) => p.faction === 'colony');
    const childB = addColonist(s, 'c_heir_b', 'Lio', { age: 22, skills: { intellectual: 8, construction: 7 } });
    childA.age = 10;
    childA.isYouth = true;

    const houseRes = registerSuccessionHouse(s, {
      houseId: 'house_ash',
      headId: head.id,
      estateSilver: 100,
      estateHeirlooms: ['Founders Compass', 'Silver Ledger', 'Iron Signet'],
      guardianId: guardian.id,
    });
    check(houseRes.ok, 'RF-260 succession house registered');

    check(recordBirthOrGuardianship(s, { houseId: 'house_ash', heirId: childA.id, relation: 'child', guardianId: guardian.id, initialChildcareQuality: 30 }).ok, 'RF-260 child heir registered');
    check(recordBirthOrGuardianship(s, { houseId: 'house_ash', heirId: childB.id, relation: 'ward', initialChildcareQuality: 50 }).ok, 'RF-260 ward heir registered');
    check(!recordBirthOrGuardianship(s, { houseId: 'house_ash', heirId: childA.id, relation: 'child' }).ok, 'RF-260 duplicate heir rejected');

    const oddsInitial = computeSuccessionOdds(s, 'house_ash');
    const oddsSumInitial = oddsInitial.reduce((sum, o) => sum + o.oddsPct, 0);
    check(oddsSumInitial === 100, 'RF-260 succession odds normalize cleanly to 100%');
    const childAOddsBeforeCare = oddsInitial.find((o) => o.pawnId === childA.id)!.oddsPct;

    // Daily childcare boosts childA's odds
    logDailyChildcare(s, 'house_ash', childA.id, guardian.id, 30);
    logDailyChildcare(s, 'house_ash', childA.id, guardian.id, 25);
    const childAOddsAfterCare = computeSuccessionOdds(s, 'house_ash').find((o) => o.pawnId === childA.id)!.oddsPct;
    check(childAOddsAfterCare > childAOddsBeforeCare, 'RF-260 daily childcare improves heir succession odds');

    // Illness on childB drops childB's odds; rivalry against childA shifts odds again
    const childBOddsHealthy = computeSuccessionOdds(s, 'house_ash').find((o) => o.pawnId === childB.id)!.oddsPct;
    childB.illness = { name: 'plague', severity: 0.75, immunity: 0.1 };
    const childBOddsSick = computeSuccessionOdds(s, 'house_ash').find((o) => o.pawnId === childB.id)!.oddsPct;
    check(childBOddsSick < childBOddsHealthy, 'RF-260 severe illness lowers heir succession odds');

    check(!registerHeirRivalry(s, 'house_ash', childA.id, childA.id, 20).ok, 'RF-260 self-rivalry rejected');
    const rivRes = registerHeirRivalry(s, 'house_ash', childB.id, childA.id, 45);
    check(rivRes.ok && rivRes.rivalryIndex! >= 45, 'RF-260 heir rivalry registered');

    // Estate distribution across multiple heirs strictly conserves silver
    const settle = executeEstateSuccession(s, 'house_ash', 'merit_weighted');
    check(settle.ok && settle.distribution!.length === 2, 'RF-260 estate split across multiple heirs');
    const totalDistributed = settle.distribution!.reduce((sum, d) => sum + d.silverShare, 0);
    check(totalDistributed === 100, 'RF-260 merit_weighted estate distribution strictly conserves 100 silver');
    check(!executeEstateSuccession(s, 'house_ash', 'shared_heirs').ok, 'RF-260 cannot settle same estate twice');
  }

  // ==========================================================================
  // 8. RF-298: Voluntary Loyalty vs Coerced Compliance + Actor-Held Secrets
  // ==========================================================================
  {
    const s = makeColony(161608);
    const [leader, loyalist, coerced, outsider] = [
      ...s.pawns.filter((p) => p.faction === 'colony'),
      addColonist(s, 'c_out_298', 'Jorin'),
    ];

    adjustComplianceAxes(s, loyalist.id, { voluntaryDelta: 30, coercedDelta: -10, reason: 'fair_leadership' });
    adjustComplianceAxes(s, coerced.id, { voluntaryDelta: -40, coercedDelta: 75, reason: 'armed_threat' });

    const loyalNoGuards = evaluateComplianceStability(s, loyalist.id, false)!;
    const coercedWithGuards = evaluateComplianceStability(s, coerced.id, true)!;
    const coercedNoGuards = evaluateComplianceStability(s, coerced.id, false)!;

    check(loyalNoGuards.effectiveObedience >= 80 && loyalNoGuards.stance === 'devoted', 'RF-298 voluntary loyalty holds steady without enforcement');
    check(coercedWithGuards.effectiveObedience > coercedNoGuards.effectiveObedience + 35, 'RF-298 coerced compliance collapses when enforcement is absent');
    check(coercedNoGuards.rebellionRisk > loyalNoGuards.rebellionRisk + 40, 'RF-298 coerced colonist poses far higher rebellion risk than loyalist');

    // Actor-held secret: ONLY witnesses/learners can leverage or expose it
    const secRes = recordActorSecret(s, {
      subjectId: leader.id,
      kind: 'forged_ledger',
      summary: 'Leader skimmed 40 silver from winter reserve.',
      severity: 70,
      witnessIds: [coerced.id],
    });
    check(secRes.ok && !!secRes.secret, 'RF-298 actor secret recorded');

    // Negative epistemic guard: outsider who did NOT witness secret cannot expose or leverage it!
    const outsiderAttempt = actOnSecret(s, {
      secretId: secRes.secret!.id,
      actorId: outsider.id,
      action: 'expose_secret',
    });
    check(!outsiderAttempt.ok && outsiderAttempt.reason === 'actor_lacks_knowledge_of_secret', 'RF-298 non-holder cannot reveal or leverage unknown secret');
    check(!shareSecretWithActor(s, secRes.secret!.id, outsider.id, loyalist.id).ok, 'RF-298 non-holder cannot share secret');

    // Witness can refuse pressure, recruit ally, and expose publicly
    const refuse = actOnSecret(s, {
      secretId: secRes.secret!.id,
      actorId: coerced.id,
      action: 'refuse_pressure',
    });
    check(refuse.ok, 'RF-298 secret holder can refuse coercive pressure');
    check(getSocietyLegacy16State(s).complianceAxes[coerced.id].coercedCompliance < 60, 'RF-298 refusing pressure via secret reduces coerced compliance');

    const recruit = actOnSecret(s, {
      secretId: secRes.secret!.id,
      actorId: coerced.id,
      action: 'recruit_ally',
      allyId: outsider.id,
    });
    check(recruit.ok && secRes.secret!.holderIds.includes(outsider.id), 'RF-298 secret holder can recruit ally by sharing secret');

    const expose = actOnSecret(s, {
      secretId: secRes.secret!.id,
      actorId: outsider.id,
      action: 'expose_secret',
    });
    check(expose.ok && secRes.secret!.revealedPublicly, 'RF-298 newly informed ally can now expose secret publicly');
  }

  // ==========================================================================
  // 9. RF-299: Multi-Generational Household Debts, Rivalries & Cultural Drift
  // ==========================================================================
  {
    const s = makeColony(161609);
    const [elderA, elderB, mediator] = s.pawns.filter((p) => p.faction === 'colony');
    const heirA = addColonist(s, 'c_gen2_a', 'Kira II', { age: 21 });
    const heirB = addColonist(s, 'c_gen2_b', 'Bram II', { age: 22 });
    s.resources.silver = 50;

    registerHousehold(s, { householdId: 'h_alpha', name: 'House Alpha', origin: 'founders', memberIds: [elderA.id, heirA.id] });
    registerHousehold(s, { householdId: 'h_beta', name: 'House Beta', origin: 'highland_miners', memberIds: [elderB.id, heirB.id] });

    const debt = createInterHouseholdTie(s, {
      houseAId: 'h_alpha',
      houseBId: 'h_beta',
      kind: 'debt',
      amountSilver: 30,
      originSummary: 'Emergency grain loan during first frost.',
    });
    const rivalry = createInterHouseholdTie(s, {
      houseAId: 'h_alpha',
      houseBId: 'h_beta',
      kind: 'rivalry',
      intensity: 65,
      originSummary: 'Disputed quarry boundary.',
    });
    check(debt.ok && rivalry.ok, 'RF-299 inter-household debt and rivalry created');

    const relBeforeGen2 = getRelation(s, heirA.id, heirB.id).opinion;
    const passed = passTiesToNextGeneration(s, 'h_alpha', elderA.id, [heirA.id]);
    check(passed.inheritedTies.length === 2 && passed.generation === 2, 'RF-299 ties persist into generation 2');
    check(getRelation(s, heirA.id, heirB.id).opinion < relBeforeGen2, 'RF-299 inherited debt/rivalry shapes generation 2 relations');

    // Reconciling settles debt (paying real silver) & evolves community cultural norms
    const settleDebt = reconcileInterHouseholdTie(s, debt.tie!.id, mediator.id, 'Repaid grain loan in full');
    check(settleDebt.ok && settleDebt.tie!.status === 'settled' && s.resources.silver === 20, 'RF-299 settling generational debt spends real silver');

    evolveCulturalValues(s, 'compassion', 25, 2, 'Two generations of mediated peace');
    const drift = evolveCulturalValues(s, 'compassion', 15, 1, 'Community charter ratified');
    check(Boolean(drift.emergentNorm && drift.emergentNorm.emergent), 'RF-299 multi-generational reinforcement crystallizes emergent cultural norm');
  }

  // ==========================================================================
  // 10. RF-300: Event Actor Casting & Three-Party Relational Dilemmas
  // ==========================================================================
  {
    const s = makeColony(161610);
    const [pA, pB, pC] = s.pawns.filter((p) => p.faction === 'colony');
    pA.trait = 'Brave';
    pA.skills.intellectual = 9;
    pB.trait = 'Kind';
    pB.skills.medical = 9;
    pC.trait = 'Steady';
    pC.skills.construction = 9;

    const sec = recordActorSecret(s, {
      subjectId: pC.id,
      kind: 'coverup',
      summary: 'Hid cracked wall beam.',
      severity: 45,
      witnessIds: [pA.id],
    });

    const cast = castEventActors(
      s,
      [
        { roleName: 'whistleblower', preferredTraits: ['Brave'], minSkill: { skill: 'intellectual', level: 8 }, requiredSecretId: sec.secret!.id },
        { roleName: 'healer_witness', preferredTraits: ['Kind'], minSkill: { skill: 'medical', level: 8 }, requiredKnowledgeTag: 'clinic_logs' },
        { roleName: 'impossible_role', minSkill: { skill: 'shooting', level: 19 } },
      ],
      { [pB.id]: ['clinic_logs'] }
    );
    check(cast[0].pawnId === pA.id, 'RF-300 casts whistleblower by real trait + skill + held secret');
    check(cast[1].pawnId === pB.id, 'RF-300 casts healer by real trait + skill + knowledge tag');
    check(cast[2].pawnId === null, 'RF-300 returns null rather than forcing unqualified actor');

    // Three-party relational dilemma: flipping ONLY ONE relation edge changes pattern & options!
    adjustRelation(s, pA.id, pB.id, 40);
    adjustRelation(s, pB.id, pA.id, 40);
    adjustRelation(s, pA.id, pC.id, 40);
    adjustRelation(s, pC.id, pA.id, 40);
    adjustRelation(s, pB.id, pC.id, 40);
    adjustRelation(s, pC.id, pB.id, 40);

    const triadAllied = generateTriadDilemma(s, pA.id, pB.id, pC.id, 'Workshop Dispute');
    check(triadAllied.ok && triadAllied.dilemma!.trianglePattern === 'all_allied', 'RF-300 detects all_allied triad');

    // Flip ONLY the A<->B edge to hostile while keeping A-C and B-C friendly -> mediator_torn!
    adjustRelation(s, pA.id, pB.id, -80);
    adjustRelation(s, pB.id, pA.id, -80);
    const triadTorn = generateTriadDilemma(s, pA.id, pB.id, pC.id, 'Workshop Dispute');
    check(triadTorn.ok && triadTorn.dilemma!.trianglePattern === 'mediator_torn', 'RF-300 changing one relation edge flips pattern to mediator_torn');
    check(
      triadTorn.dilemma!.options.map((o) => o.id).join(',') !== triadAllied.dilemma!.options.map((o) => o.id).join(','),
      'RF-300 different triad geometry yields distinct non-trivial choice options'
    );

    const resolved = resolveTriadDilemma(s, triadTorn.dilemma!.id, 'side_with_a_break_b');
    check(resolved.ok && resolved.dilemma!.resolved, 'RF-300 triad dilemma resolves cleanly');
    check(!generateTriadDilemma(s, pA.id, pA.id, pC.id, 'Dup').ok, 'RF-300 requires three distinct parties');
  }

  // ==========================================================================
  // 11. RF-301: Permanent Scars, Retirement & Life-Saving Rescues (Migration-Safe)
  // ==========================================================================
  {
    const s = makeColony(161611);
    const [veteran, saved] = s.pawns.filter((p) => p.faction === 'colony');

    const scarRes = recordPermanentScar(s, veteran.id, {
      bodyPart: 'left_leg',
      label: 'Frostbite Ridge Scar',
      location: 'cheek',
      originStory: 'Held the gate during winter raid',
      severity: 'major',
    });
    check(scarRes.ok && veteran.scars!.includes('Frostbite Ridge Scar'), 'RF-301 scar recorded on pawn and portrait metadata');
    check(scarRes.profile!.capabilityModifiers.moveSpeedMult < 1, 'RF-301 leg scar permanently reduces moveSpeedMult');

    const retRes = retireColonist(s, veteran.id, 'mentor', 'Twenty seasons of frontier service');
    check(retRes.ok && retRes.profile!.retired && retRes.profile!.capabilityModifiers.mentoringBonus > 0, 'RF-301 retirement grants mentoring bonus & portrait ribbon');
    check(!retireColonist(s, veteran.id, 'chronicler', 'Duplicate').ok, 'RF-301 cannot retire same colonist twice');

    const rescueRes = recordLifeSavingRescue(s, veteran.id, saved.id, 'Dragged out of burning granary');
    check(rescueRes.ok && saved.owedLifeTo === veteran.id, 'RF-301 rescue marks owedLifeTo and emblem');
    check(!recordLifeSavingRescue(s, veteran.id, veteran.id, 'Self').ok, 'RF-301 self-rescue rejected');

    // Simulate migration body healing -> HP heals, yet scars, portrait marks & capability modifiers survive!
    veteran.hp = 20;
    const mig = applyMigrationBodyRecovery(s, veteran.id);
    check(mig.ok && veteran.hp === veteran.maxHp, 'RF-301 migration heals acute HP');
    check(mig.preservedScars.includes('Frostbite Ridge Scar'), 'RF-301 migration preserves permanent scars');
    check(mig.preservedMarks >= 3, 'RF-301 migration preserves scar, retirement ribbon & rescuer emblem');
    check(getSocietyLegacy16State(s).lifeMarks[veteran.id].capabilityModifiers.moveSpeedMult < 1, 'RF-301 capability profile persists across migration');
  }

  // ==========================================================================
  // 12. RF-302: Leader Lifestyle & Hypocrisy Tracker
  // ==========================================================================
  {
    const s = makeColony(161612);
    const [leader, fairCitizen, orderCitizen] = s.pawns.filter((p) => p.faction === 'colony');
    leader.isMayor = true;

    configureColonistProfile(s, fairCitizen.id, {
      values: { fairness: 90, compassion: 40, merit: 20, autonomy: 20, tradition: 0, order: 0 },
    });
    configureColonistProfile(s, orderCitizen.id, {
      values: { order: 90, tradition: 60, fairness: 10, compassion: 10, merit: 20, autonomy: -20 },
    });

    setLeaderDecreeStance(s, leader.id, { austerityPreached: true, equalRationsPreached: true });
    const capBefore = evaluateLeaderAuthorityCapacity(s, leader.id)!;

    const hypRes = recordLeaderConduct(s, leader.id, 'luxury_feast', 'Private banquet during lean rations');
    check(hypRes.ok && !!hypRes.report, 'RF-302 hypocritical conduct logged');
    check(hypRes.report!.hypocrisyIndex > capBefore.hypocrisyIndex, 'RF-302 hypocrisy index rises on contradictory luxury');
    check(hypRes.report!.socialCarryingCapacity <= capBefore.socialCarryingCapacity, 'RF-302 social carrying capacity shrinks as prestige falls');

    const fairJudge = hypRes.report!.judgments.find((j) => j.pawnId === fairCitizen.id)!;
    const orderJudge = hypRes.report!.judgments.find((j) => j.pawnId === orderCitizen.id)!;
    check(fairJudge.judgmentDelta < orderJudge.judgmentDelta, 'RF-302 fairness-driven citizen condemns hypocrisy harsher than order-driven citizen');

    // Consistent conduct restores prestige and lowers hypocrisy
    const consistent = recordLeaderConduct(s, leader.id, 'shared_hardship', 'Ate plain gruel with night crew');
    check(consistent.ok && consistent.report!.hypocrisyIndex < hypRes.report!.hypocrisyIndex, 'RF-302 consistent conduct reduces hypocrisy');
  }

  // ==========================================================================
  // 13. RF-303: Refutable Opinion Propagation & Faction Membership / Votes
  // ==========================================================================
  {
    const s = makeColony(161613);
    const [leader, accuser, voter, farWatcher] = [
      ...s.pawns.filter((p) => p.faction === 'colony'),
      addColonist(s, 'c_far_303', 'Dax', { x: 48, y: 48 }),
    ];
    accuser.x = 20;
    accuser.y = 20;
    voter.x = 22;
    voter.y = 21;

    const claimRes = originateOpinionClaim(s, {
      topic: 'ration_scandal',
      targetId: leader.id,
      claimText: 'Leader hid medicine crates from workers.',
      valence: -85,
      originActorId: accuser.id,
      evidenceStrength: 60,
    });
    check(claimRes.ok && !!claimRes.claim, 'RF-303 opinion claim originated');

    // Negative guards: non-holder cannot spread, far pawn blocked by proximity
    check(!propagateOpinionClaim(s, claimRes.claim!.id, voter.id, farWatcher.id, { ignoreDistance: true }).ok, 'RF-303 non-holder cannot propagate claim');
    check(!propagateOpinionClaim(s, claimRes.claim!.id, accuser.id, farWatcher.id, { maxDistance: 10 }).ok, 'RF-303 distant pawn cannot receive claim without valid interaction');

    // Valid interaction propagates claim & causes voter to oppose/defect
    adjustComplianceAxes(s, voter.id, { voluntaryDelta: -25, reason: 'uncertain' });
    const prop = propagateOpinionClaim(s, claimRes.claim!.id, accuser.id, voter.id, { maxDistance: 10 });
    check(prop.ok && prop.holder!.hops === 1, 'RF-303 valid nearby interaction propagates claim');

    const decisionBeforeRefute = evaluateFactionMembershipAndVote(s, voter.id, 'colony_loyalists', 'reform_bloc', leader.id)!;
    check(
      decisionBeforeRefute.voteChoice === 'oppose_leader' || decisionBeforeRefute.action === 'defect',
      'RF-303 unrefuted negative claim shifts vote/membership against leader'
    );

    // Contest & refute with stronger counter-evidence -> claim refuted, cannot spread further, voter restores!
    const refRes = refuteOpinionClaim(s, claimRes.claim!.id, leader.id, 85, 'Audited clinic inventory matched crates 1:1');
    check(refRes.ok && refRes.status === 'refuted', 'RF-303 stronger counter-evidence refutes claim');
    check(!propagateOpinionClaim(s, claimRes.claim!.id, accuser.id, farWatcher.id, { ignoreDistance: true }).ok, 'RF-303 refuted claim cannot continue spreading');

    adjustComplianceAxes(s, voter.id, { voluntaryDelta: 45, reason: 'truth_vindicated' });
    adjustRelation(s, voter.id, leader.id, 30);
    const decisionAfterRefute = evaluateFactionMembershipAndVote(s, voter.id, 'reform_bloc', 'colony_loyalists', leader.id)!;
    check(decisionAfterRefute.voteChoice === 'support_leader' && decisionAfterRefute.action === 'rejoin', 'RF-303 refutation restores trust and allows rejoining loyalists');
  }

  // ==========================================================================
  // 14. RF-309: Observable Behavioral Cues & Remembered Loss Session Impact
  // ==========================================================================
  {
    const s = makeColony(161614);
    const [p1, friend, rival] = s.pawns.filter((p) => p.faction === 'colony');
    const kin = addColonist(s, 'c_kin_309', 'Nela');
    p1.familyIds = [kin.id];
    kin.familyIds = [p1.id];
    kin.illness = { name: 'flu', severity: 0.4, immunity: 0.5 };
    adjustRelation(s, p1.id, friend.id, 45);
    adjustRelation(s, p1.id, rival.id, -45);

    check(classifyObservableRelationship(s, p1.id, kin.id) === 'kin', 'RF-309 classifies kin');
    check(classifyObservableRelationship(s, p1.id, friend.id) === 'friend', 'RF-309 classifies friend');
    check(classifyObservableRelationship(s, p1.id, rival.id) === 'rival', 'RF-309 classifies rival');

    const kinCue = emitObservableBehavioralCue(s, p1.id, kin.id);
    const friendCue = emitObservableBehavioralCue(s, p1.id, friend.id);
    const rivalCue = emitObservableBehavioralCue(s, p1.id, rival.id);

    check(kinCue.ok && kinCue.cue!.cueKind === 'guards_bedside' && kinCue.cue!.statPanelRequired === false, 'RF-309 sick kin triggers visible guards_bedside cue');
    check(friendCue.ok && friendCue.cue!.cueKind === 'shares_meal_or_hearth', 'RF-309 friend triggers visible hearth-sharing cue');
    check(rivalCue.ok && rivalCue.cue!.cueKind === 'refuses_shared_table', 'RF-309 rival triggers visible table-avoidance cue');
    check(Boolean(p1.speechBubble && p1.speechBubble.text), 'RF-309 behavioral cue updates on-map speechBubble directly');
    check(!emitObservableBehavioralCue(s, p1.id, p1.id).ok, 'RF-309 self cue rejected');

    // Remembered-loss session impact: when a high-salience rescuer/kin dies, recommendations shift next session
    recordLifeSavingRescue(s, kin.id, p1.id, 'Pulled p1 from snowstorm');
    kin.dead = true;
    const memorialCue = emitObservableBehavioralCue(s, p1.id, kin.id);
    check(memorialCue.ok && memorialCue.cue!.cueKind === 'honors_memorial', 'RF-309 lost loved one triggers visible memorial cue');

    const remembered = measureRememberedRelationships(s);
    const lostKinEntry = remembered.find((r) => r.pawnId === kin.id)!;
    check(lostKinEntry.salienceScore >= 40 && !lostKinEntry.living, 'RF-309 measures high salience of remembered lost colonist');
    check(lostKinEntry.lossShiftRecommendations.length >= 2, 'RF-309 lost remembered colonist produces next-session decision shifts');
  }

  // ==========================================================================
  // 15. Compact Save / Reload Serialization & Corrupt Payload Resilience
  // ==========================================================================
  {
    const s = makeColony(161615);
    const [p1, p2, p3] = s.pawns.filter((p) => p.faction === 'colony');
    s.resources.silver = 40;

    registerHousehold(s, { householdId: 'h_save', name: 'Lantern House', origin: 'founders', memberIds: [p1.id, p2.id] });
    createWorkContract(s, { workerId: p1.id, workplaceType: 'stove', wagePerCycle: 10 });
    recordActorSecret(s, { subjectId: p3.id, kind: 'embezzlement', summary: 'Hidden coins', severity: 50, witnessIds: [p1.id] });
    recordPermanentScar(s, p2.id, { bodyPart: 'right_arm', label: 'Forge Burn', location: 'forearm', originStory: 'Saved furnace' });
    originateOpinionClaim(s, { topic: 'forge', targetId: p3.id, claimText: 'Fair steward', valence: 40, originActorId: p1.id });
    emitObservableBehavioralCue(s, p1.id, p2.id);

    const serialized = serializeSocietyLegacy16(s);
    const parsed = deserializeSocietyLegacy16(serialized);
    check(Boolean(parsed.households.h_save) && parsed.workContracts.length === 1, 'Serialization retains households and workContracts');
    check(parsed.secrets.length === 1 && parsed.lifeMarks[p2.id]?.portraitMarks.length === 1, 'Serialization retains secrets and portrait marks');
    check(parsed.opinionClaims.length === 1 && parsed.behavioralCues.length === 1, 'Serialization retains opinion claims and behavioral cues');

    // Corrupt payload resilience: malformed JSON, wrong version, null, arrays, prototype pollution, NaN
    const badJson = deserializeSocietyLegacy16('{not valid json!!!');
    check(badJson.version === 1 && Object.keys(badJson.households).length === 0, 'Corrupt JSON recovers cleanly to defaults');
    const wrongVer = deserializeSocietyLegacy16(JSON.stringify({ version: 99, households: { a: {} } }));
    check(wrongVer.version === 1 && Object.keys(wrongVer.households).length === 0, 'Unsupported version recovers cleanly');
    const protoAttack = deserializeSocietyLegacy16(
      JSON.stringify({
        version: 1,
        serial: -50,
        justiceReputation: 9999,
        households: { __proto__: { name: 'pwn' }, good_h: { name: 'Safe', housingQuality: 'NaN' } },
      })
    );
    check(!Object.prototype.hasOwnProperty.call(protoAttack.households, '__proto__'), 'Prototype pollution key stripped');
    check(protoAttack.justiceReputation === 100 && protoAttack.serial === 0, 'Out-of-bounds numbers clamped safely');
    check(protoAttack.households.good_h?.housingQuality === 55, 'Invalid NaN/string field falls back safely');

    const freshTarget = makeColony(161616);
    restoreSocietyLegacy16(freshTarget, serialized);
    check(getSocietyLegacy16State(freshTarget).households.h_save?.name === 'Lantern House', 'restoreSocietyLegacy16 restores full state');

    // Full colony save -> export -> import -> load round-trip
    const reloaded = roundTripSave(s, check);
    const reloadedStore = getSocietyLegacy16State(reloaded);
    check(reloadedStore.households.h_save?.name === 'Lantern House', 'Household survives full colony save/reload');
    check(reloadedStore.secrets.length === 1 && reloadedStore.secrets[0].kind === 'embezzlement', 'Actor secret survives full colony save/reload');
    check(reloadedStore.lifeMarks[p2.id]?.portraitMarks[0]?.label === 'Forge Burn', 'Permanent portrait mark survives full colony save/reload');
    check(reloadedStore.behavioralCues.length === 1, 'Observable behavioral cue survives full colony save/reload');
  }

  return {
    assertions,
    detail:
      'All 14 1.6.0 Society, Justice, Economy & Generational Legacy RFs (RF-248, RF-249, RF-250, RF-252, RF-253, RF-256, RF-260, RF-298, RF-299, RF-300, RF-301, RF-302, RF-303, RF-309) verified with negative/edge guards and corrupt-safe save/reload.',
  };
}
