import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { getRelation } from '../src/game/social/social';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import {
  chooseStoppedWatchSite,
  computeTravelerTradePrice,
  cookWithTrackedBerries,
  deserializeSignatureStories16State,
  discoverStoppedWatch,
  eatSharedProvenanceMeal,
  evaluateStoppedWatchLeads,
  getLivingRejectedTravelers,
  getRemainingDeerTrailBerries,
  getRexProfileExplanation,
  getSignatureStories16State,
  harvestDeerTrailBerries,
  initRexAttachment,
  isTravelerLivingForEncounter,
  markRejectedTravelerDead,
  observeDeerShelterBush,
  recordOwnerDepartureForRex,
  recordRejectedTraveler,
  recordRexCareAction,
  recordWatchWitnessMemory,
  recordWeatherObservation,
  renameSharedRecipe,
  resolveReturningTravelerEncounter,
  resolveRexOwnerHomecoming,
  restoreSignatureStories16State,
  serializeSignatureStories16State,
  summarizeSignatureStories16,
  triggerSharedRecipeReunion,
} from '../src/game/story/signatureStories16';
import type { GameState, Pawn } from '../src/game/types';

function makeColony(seed = 165201): GameState {
  return runWithClock({ rng: seed, sequence: 62000, remainder: 0 }, () =>
    createInitialGameState(
      'Watchfire',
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

function roundTripSave(s: GameState, check: (ok: unknown, msg: string) => void): GameState {
  const saved = saveNewColony(s);
  check(saved.ok, 'Save failed: ' + saved.error);
  const raw = exportSaveJson(s.colonyId!);
  check(Boolean(raw), 'Export save JSON failed');
  deleteSaveSlot(s.colonyId!);
  const imported = importSaveJson(raw!);
  check(imported.ok, 'Import save JSON failed: ' + imported.error);
  const loaded = loadSaveSlot(s.colonyId!);
  check(Boolean(loaded), 'Load after import failed');
  deleteSaveSlot(s.colonyId!);
  return loaded!;
}

function ensurePet(s: GameState): Pawn {
  const existing = s.pawns.find((p) => p.faction === 'pet' && !p.dead);
  if (existing) return existing;
  const colonyPawn = s.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
  const rex: Pawn = {
    ...structuredClone(colonyPawn),
    id: 'pet_rex_test',
    name: 'Rex',
    faction: 'pet',
    bondedPetId: colonyPawn.id,
    awayOnExpeditionId: null,
    dead: false,
    downed: false,
    memories: [],
    thoughts: [],
  };
  colonyPawn.bondedPetId = rex.id;
  s.pawns.push(rex);
  return rex;
}

export async function runSignatureStories16Tests(): Promise<{
  assertions: number;
  detail: string;
}> {
  let assertions = 0;
  function check(ok: unknown, msg: string): asserts ok {
    if (!ok) throw new Error(msg);
    assertions++;
  }

  localStorage.clear();

  // =========================================================================
  // 1. RF-052 — Stopped Watch (Weather History + Witness + Honest Uncertainty)
  // =========================================================================
  {
    const s = makeColony(165201);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const finder = crew[0];
    const witness = crew[1];
    s.day = 4;
    s.hour = 11;
    s.gameTime = 960;

    // Discover crash-site watch stopped on Day 2 at 14:00 with NO weather history yet.
    const watchCase = discoverStoppedWatch(s, {
      finderId: finder.id,
      stoppedDay: 2,
      stoppedHour: 14,
      foundAt: { x: 14, y: 12 },
      engraving: 'K.M. - Keep dry',
      siteA: {
        name: 'Sunken Creek Ravine',
        x: 8,
        y: 22,
        expectedWeatherAtImpact: 'rain',
        terrainNote: 'Mudslide tracks left in heavy downpour.',
        clueDetail: 'Rain-washed hull scraps point here.',
      },
      siteB: {
        name: 'Sunlit Ridge Outcrop',
        x: 34,
        y: 9,
        expectedWeatherAtImpact: 'clear',
        terrainNote: 'Dry scorch marks with zero runoff.',
        clueDetail: 'Clear-sky parachute flare sighted here.',
      },
    });
    check(Boolean(watchCase), 'RF-052: Stopped watch case should be created');
    check(
      watchCase!.evaluation?.confidence === 'uncertain' &&
        watchCase!.evaluation?.recommendedSiteId === null,
      'RF-052: Missing weather history + witness must preserve uncertainty'
    );

    // Witness recalls rain, but colony weather history is STILL missing -> MUST remain uncertain!
    recordWatchWitnessMemory(s, witness.id, 'rain', 'I remember pouring rain right after noon.');
    const evalNoHistory = evaluateStoppedWatchLeads(s)!;
    check(
      evalNoHistory.confidence === 'uncertain',
      'RF-052: Incomplete/missing weather history must NEVER fake certainty'
    );
    check(
      evalNoHistory.recommendedSiteId === null,
      'RF-052: Missing weather history must not force a recommended site'
    );
    check(
      evalNoHistory.missingEvidence.length >= 1 && evalNoHistory.witnessAgreedWithHistory === null,
      'RF-052: Missing evidence list must report missing weather log'
    );

    // Record contradictory weather history ('clear') at Day 2 Hour 14 -> conflict keeps uncertainty!
    recordWeatherObservation(s, { day: 2, hour: 14, weather: 'clear', source: 'chronicle' });
    const evalConflict = evaluateStoppedWatchLeads(s)!;
    check(
      evalConflict.confidence === 'uncertain' &&
        evalConflict.witnessAgreedWithHistory === false &&
        evalConflict.recommendedSiteId === null,
      'RF-052: Witness contradicting colony weather history must remain uncertain'
    );

    // Now record matching weather history ('rain') at Day 2 Hour 14 -> high confidence siteA!
    recordWeatherObservation(s, { day: 2, hour: 14, weather: 'rain', source: 'observed' });
    const evalHigh = evaluateStoppedWatchLeads(s)!;
    check(
      evalHigh.confidence === 'high' &&
        evalHigh.recommendedSiteId === 'siteA' &&
        evalHigh.witnessAgreedWithHistory === true &&
        evalHigh.siteAScore > evalHigh.siteBScore,
      'RF-052: Corroborated exact weather match must isolate siteA with high confidence'
    );

    // Choose siteA and verify persistence across full save/export/import/reload!
    const choice = chooseStoppedWatchSite(s, 'siteA');
    check(
      choice.ok && choice.matchedRecommendation && choice.confidenceAtChoice === 'high',
      'RF-052: Choosing recommended siteA should record high-confidence match'
    );

    const reloaded = roundTripSave(s, check);
    const reloadedWatch = getSignatureStories16State(reloaded).stoppedWatch;
    check(
      reloadedWatch?.chosenSiteId === 'siteA' &&
        reloadedWatch.evaluation?.confidence === 'high' &&
        reloadedWatch.stoppedDay === 2 &&
        reloadedWatch.stoppedHour === 14,
      'RF-052: Stopped watch case and evaluation must survive save/reload'
    );

    // Verify ±1h tolerance gives moderate confidence, and ambiguous sites remain uncertain.
    const s2 = makeColony(165202);
    const f2 = s2.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    const w2 = s2.pawns.filter((p) => p.faction === 'colony' && !p.dead)[1];
    recordWeatherObservation(s2, { day: 3, hour: 9, weather: 'cold_snap' });
    discoverStoppedWatch(s2, {
      finderId: f2.id,
      stoppedDay: 3,
      stoppedHour: 10,
      foundAt: { x: 10, y: 10 },
      siteA: {
        name: 'Warm Hollow',
        x: 5,
        y: 5,
        expectedWeatherAtImpact: 'heatwave',
        terrainNote: 'Parched grass.',
        clueDetail: 'Heatwave clue.',
      },
      siteB: {
        name: 'Frosty Bend',
        x: 19,
        y: 19,
        expectedWeatherAtImpact: 'cold_snap',
        terrainNote: 'Rime on wreckage.',
        clueDetail: 'Cold snap clue.',
      },
    });
    // Before witness testimony, must still preserve uncertainty.
    const beforeWitness = evaluateStoppedWatchLeads(s2)!;
    check(
      beforeWitness.confidence === 'uncertain' && beforeWitness.recommendedSiteId === null,
      'RF-052: Weather log without witness corroboration must stay uncertain'
    );

    recordWatchWitnessMemory(s2, w2.id, 'cold_snap');
    const modEval = evaluateStoppedWatchLeads(s2)!;
    check(
      modEval.confidence === 'moderate' &&
        modEval.recommendedSiteId === 'siteB' &&
        modEval.hourOffset === 1,
      'RF-052: ±1h weather match corroborated by witness should produce moderate confidence for siteB'
    );

    // Ambiguous sites (both expect cold_snap) must preserve uncertainty!
    getSignatureStories16State(s2).stoppedWatch!.siteA.expectedWeatherAtImpact = 'cold_snap';
    const ambigEval = evaluateStoppedWatchLeads(s2)!;
    check(
      ambigEval.confidence === 'uncertain' && ambigEval.recommendedSiteId === null,
      'RF-052: Ambiguous candidate sites expecting the same weather must stay uncertain'
    );
  }

  // =========================================================================
  // 2. RF-053 — Soup from the Same Bush (Deer-Trail Berry Provenance & Reunion)
  // =========================================================================
  {
    const s = makeColony(165301);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const harvester = crew[0];
    const cook = crew[1];
    const diner = crew[2] ?? crew[0];
    const pet = ensurePet(s);

    const deerBushX = 12;
    const deerBushY = 12;
    const otherBushX = 15;
    const otherBushY = 12;

    s.tiles[deerBushY][deerBushX].terrain = 'grass';
    s.tiles[deerBushY][deerBushX].natural = 'berry_bush';
    s.tiles[deerBushY][deerBushX].cropGrowth = 1;
    s.tiles[deerBushY][deerBushX].structure = null;

    s.tiles[otherBushY][otherBushX].terrain = 'grass';
    s.tiles[otherBushY][otherBushX].natural = 'berry_bush';
    s.tiles[otherBushY][otherBushX].cropGrowth = 1;
    s.tiles[otherBushY][otherBushX].structure = null;

    s.deerShelter = {
      stage: 'found',
      deerId: 'deer_test_1',
      petId: pet.id,
      ownerId: harvester.id,
      fireX: 8,
      fireY: 8,
      targetX: deerBushX,
      targetY: deerBushY,
      deadline: s.gameTime + 200,
    };

    s.day = 3;
    s.gameTime = 600;
    const rawBeforeSight = s.resources.raw_food;
    const thoughtsBeforeSight = harvester.thoughts.length;
    const memBeforeSight = harvester.memories?.length ?? 0;

    // Negative test: merely SEEING the bush gives ZERO provenance, ZERO berries, ZERO mood bonus!
    const sight = observeDeerShelterBush(s, harvester.id, deerBushX, deerBushY);
    check(
      !sight.trackedLotCreated &&
        sight.bonusGranted === 0 &&
        getRemainingDeerTrailBerries(s) === 0 &&
        s.resources.raw_food === rawBeforeSight &&
        harvester.thoughts.length === thoughtsBeforeSight &&
        (harvester.memories?.length ?? 0) === memBeforeSight,
      'RF-053: Merely seeing the deer-shelter bush must grant ZERO provenance or bonuses'
    );

    // Attempting to cook provenance dish before real harvest MUST fail!
    const cookBeforeHarvest = cookWithTrackedBerries(s, cook.id, 'soup', 2);
    check(
      !cookBeforeHarvest.ok && !cookBeforeHarvest.usedDeerTrailOrigin,
      'RF-053: Cannot cook deer-trail dish when bush was only seen and not harvested'
    );

    // Harvesting a DIFFERENT ordinary berry bush must NOT create deerTrailOrigin provenance!
    const ordinaryHarvest = harvestDeerTrailBerries(s, harvester.id, otherBushX, otherBushY, 4);
    check(
      ordinaryHarvest.ok &&
        !ordinaryHarvest.deerTrailOrigin &&
        !ordinaryHarvest.lot &&
        getRemainingDeerTrailBerries(s) === 0,
      'RF-053: Harvesting an unrelated berry bush must not forge deerTrailOrigin provenance'
    );

    // Real harvest at the verified deer-shelter bush -> creates tracked deerTrailOrigin lot!
    const realHarvest = harvestDeerTrailBerries(s, harvester.id, deerBushX, deerBushY, 4);
    check(
      realHarvest.ok &&
        realHarvest.deerTrailOrigin &&
        realHarvest.lot?.deerTrailOrigin === true &&
        getRemainingDeerTrailBerries(s) === 4,
      'RF-053: Real harvest at deer-shelter bush must track deerTrailOrigin berry lot'
    );

    // Cook dish using tracked berries -> real raw_food deducted, meal created, batch tagged!
    const rawBeforeCook = s.resources.raw_food;
    const mealBeforeCook = s.resources.meal;
    const cooked = cookWithTrackedBerries(s, cook.id, 'soup', 2);
    check(
      cooked.ok &&
        cooked.usedDeerTrailOrigin &&
        Boolean(cooked.batch) &&
        cooked.batch!.deerTrailOrigin === true &&
        getRemainingDeerTrailBerries(s) === 2 &&
        s.resources.raw_food === rawBeforeCook - 2 &&
        s.resources.meal === mealBeforeCook + cooked.batch!.servingsTotal,
      'RF-053: Cooking with tracked berries must deduct tracked lot + raw_food and create provenance batch'
    );

    // Solo eating does NOT name a shared recipe yet.
    const soloEat = eatSharedProvenanceMeal(s, cooked.batch!.id, [harvester.id], 'Quiet Rain Soup');
    check(
      soloEat.ok && !soloEat.shared && !soloEat.namedRecipe,
      'RF-053: Single colonist eating alone should not yet create a shared named recipe'
    );

    // Second colonist eats from the same batch -> shared recipe named, stored persistently, bond boosted!
    const relBeforeShare = getRelation(s, harvester.id, diner.id).opinion;
    const sharedEat = eatSharedProvenanceMeal(
      s,
      cooked.batch!.id,
      [diner.id],
      'Quiet Rain Berry Soup'
    );
    check(
      sharedEat.ok &&
        sharedEat.shared &&
        sharedEat.namedRecipe?.name === 'Quiet Rain Berry Soup' &&
        sharedEat.namedRecipe.deerTrailOrigin === true &&
        sharedEat.namedRecipe.coEaterIds.includes(harvester.id) &&
        sharedEat.namedRecipe.coEaterIds.includes(diner.id),
      'RF-053: Sharing tracked dish across colonists must name and store shared recipe'
    );
    check(
      getRelation(s, harvester.id, diner.id).opinion > relBeforeShare,
      'RF-053: Sharing the named recipe must boost colonist bond'
    );

    // Renaming recipe works and persists across full save/export/import/reload!
    check(
      renameSharedRecipe(s, sharedEat.namedRecipe!.id, 'Deer-Trail Rain Soup'),
      'RF-053: Renaming shared recipe should succeed'
    );
    const reloaded = roundTripSave(s, check);
    const reloadedRecipes = getSignatureStories16State(reloaded).berryProvenance.namedRecipes;
    check(
      reloadedRecipes.length === 1 && reloadedRecipes[0].name === 'Deer-Trail Rain Soup',
      'RF-053: Named shared recipe must survive save/reload'
    );

    // Same-day reunion should be blocked (too soon).
    const tooSoon = triggerSharedRecipeReunion(reloaded, reloadedRecipes[0].id, [
      harvester.id,
      diner.id,
    ]);
    check(!tooSoon.ok && !tooSoon.recalled, 'RF-053: Same-day reunion recall must wait for a later day');

    // Later reunion (Day + 3) recalls the recipe with a bond & mood beat!
    reloaded.day += 3;
    reloaded.gameTime += 720;
    const relBeforeReunion = getRelation(reloaded, harvester.id, diner.id).opinion;
    const reunion = triggerSharedRecipeReunion(reloaded, reloadedRecipes[0].id, [
      harvester.id,
      diner.id,
    ]);
    check(
      reunion.ok &&
        reunion.recalled &&
        reunion.moodDelta > 0 &&
        reunion.opinionDelta > 0 &&
        reunion.line.includes('Deer-Trail Rain Soup') &&
        reloadedRecipes[0].recallCount === 1 &&
        getRelation(reloaded, harvester.id, diner.id).opinion > relBeforeReunion,
      'RF-053: Later reunion must recall stored named recipe with mood & bond beat'
    );

    // Duplicate recall on same day is prevented.
    const dupReunion = triggerSharedRecipeReunion(reloaded, reloadedRecipes[0].id, [
      harvester.id,
      diner.id,
    ]);
    check(!dupReunion.ok, 'RF-053: Duplicate reunion recall on the same day must be prevented');
  }

  // =========================================================================
  // 3. RF-054 — House That Turned Us Away (Prior Aid + Strict No-Resurrection)
  // =========================================================================
  {
    const s = makeColony(165401);
    const responder = s.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    const factionId = s.factions?.[0]?.id ?? 'outlander_union';
    s.day = 2;
    s.gameTime = 400;

    // Resource guard: bandage aid requires real medicine stock!
    s.resources.medicine = 0;
    const noMedRes = recordRejectedTraveler(s, {
      name: 'Nora Vane',
      originFactionId: factionId,
      rejectionReason: 'Bunks full',
      partialAid: 'bandage',
      responderId: responder.id,
    });
    check(!noMedRes.ok, 'RF-054: Bandage partial aid must fail honestly when colony has 0 medicine');

    // Record 3 living rejected travelers with different partial aid levels.
    s.resources.medicine = 3;
    const harsh = recordRejectedTraveler(s, {
      name: 'Taro Vance',
      originFactionId: factionId,
      rejectionReason: 'Gate stayed shut',
      partialAid: 'none',
      responderId: responder.id,
    });
    const guided = recordRejectedTraveler(s, {
      name: 'Mina Sol',
      originFactionId: factionId,
      rejectionReason: 'No room left',
      partialAid: 'directions',
      responderId: responder.id,
    });
    const bandaged = recordRejectedTraveler(s, {
      name: 'Nora Vane',
      originFactionId: factionId,
      rejectionReason: 'Full infirmary, gave bandage and map',
      partialAid: 'bandage_and_directions',
      responderId: responder.id,
    });
    check(
      harsh.ok && guided.ok && bandaged.ok && s.resources.medicine === 2,
      'RF-054: Bandage+directions aid must deduct 1 real medicine and record all 3 travelers'
    );

    // Record a 4th traveler who later dies -> MUST NEVER be resurrected or spawned!
    const fallen = recordRejectedTraveler(s, {
      name: 'Kael Drifter',
      pawnId: 'traveler_kael_dead',
      originFactionId: factionId,
      rejectionReason: 'Storm curfew',
      partialAid: 'none',
    });
    check(fallen.ok && Boolean(fallen.record), 'RF-054: Fallen traveler recorded initially');
    check(
      markRejectedTravelerDead(s, fallen.record!.id, 'Caught in mountain blizzard', 3),
      'RF-054: Marking rejected traveler dead should succeed'
    );

    // Record a 5th traveler linked to a real Pawn in state.pawns who then dies -> auto-synced dead!
    const deadLinkedPawn: Pawn = {
      ...structuredClone(responder),
      id: 'traveler_pawn_linked_dead',
      name: 'Orin Gray',
      faction: 'visitor',
      dead: false,
    };
    s.pawns.push(deadLinkedPawn);
    const linked = recordRejectedTraveler(s, {
      name: 'Orin Gray',
      pawnId: deadLinkedPawn.id,
      rejectionReason: 'Short on rations',
      partialAid: 'directions',
    });
    check(linked.ok && Boolean(linked.record), 'RF-054: Pawn-linked traveler recorded');
    deadLinkedPawn.dead = true;

    // Advance days and save/reload before encounters!
    s.day = 8;
    s.gameTime = 1800;
    const reloaded = roundTripSave(s, check);

    // Strict dead-traveler invariant after save/reload!
    check(
      resolveReturningTravelerEncounter(reloaded, {
        role: 'caravan_trader',
        settlementName: 'Ironford Market',
        factionId,
        preferredTravelerId: fallen.record!.id,
      }) === null,
      'RF-054: Dead rejected traveler must NEVER spawn or resurrect as trader'
    );
    check(
      resolveReturningTravelerEncounter(reloaded, {
        role: 'settlement_representative',
        settlementName: 'Redrock Outpost',
        factionId,
        preferredTravelerId: linked.record!.id,
      }) === null,
      'RF-054: Traveler whose linked pawn died must NEVER spawn or resurrect'
    );
    const livingList = getLivingRejectedTravelers(reloaded);
    check(
      livingList.length === 3 &&
        !livingList.some((t) => t.id === fallen.record!.id || t.id === linked.record!.id),
      'RF-054: Living traveler query must strictly exclude all dead travelers'
    );
    check(
      !isTravelerLivingForEncounter(
        reloaded,
        getSignatureStories16State(reloaded).rejectedTravelers.find((t) => t.id === linked.record!.id)!
      ),
      'RF-054: Linked dead pawn traveler status must sync to dead'
    );

    // Resolve living encounters and verify relation & trade price multipliers reflect prior aid!
    const goodwillBeforeHarsh = reloaded.factions?.find((f) => f.id === factionId)?.goodwill ?? 0;
    const encHarsh = resolveReturningTravelerEncounter(reloaded, {
      role: 'caravan_trader',
      settlementName: 'Dustway Post',
      factionId,
      preferredTravelerId: harsh.record!.id,
    });
    const goodwillAfterHarsh = reloaded.factions?.find((f) => f.id === factionId)?.goodwill ?? 0;

    const encGuided = resolveReturningTravelerEncounter(reloaded, {
      role: 'settlement_representative',
      settlementName: 'Crossroad Camp',
      factionId,
      preferredTravelerId: guided.record!.id,
    });

    const goodwillBeforeBandaged = reloaded.factions?.find((f) => f.id === factionId)?.goodwill ?? 0;
    const encBandaged = resolveReturningTravelerEncounter(reloaded, {
      role: 'settlement_representative',
      settlementName: 'Cedar Haven',
      factionId,
      preferredTravelerId: bandaged.record!.id,
    });
    const goodwillAfterBandaged = reloaded.factions?.find((f) => f.id === factionId)?.goodwill ?? 0;

    check(
      Boolean(encHarsh && encGuided && encBandaged),
      'RF-054: All 3 living rejected travelers should be encounterable in later settlements/traders'
    );
    check(
      encHarsh!.relationDelta < encGuided!.relationDelta &&
        encGuided!.relationDelta < encBandaged!.relationDelta,
      'RF-054: Relation delta must scale monotonically with prior partial aid'
    );
    check(
      goodwillAfterHarsh < goodwillBeforeHarsh && goodwillAfterBandaged > goodwillBeforeBandaged,
      'RF-054: Faction goodwill must reflect harsh rejection vs generous partial aid'
    );

    const buyHarsh = computeTravelerTradePrice(100, encHarsh!, 'buy');
    const buyGuided = computeTravelerTradePrice(100, encGuided!, 'buy');
    const buyBandaged = computeTravelerTradePrice(100, encBandaged!, 'buy');
    const sellHarsh = computeTravelerTradePrice(100, encHarsh!, 'sell');
    const sellBandaged = computeTravelerTradePrice(100, encBandaged!, 'sell');
    check(
      buyBandaged < buyGuided && buyGuided < buyHarsh && sellBandaged > sellHarsh,
      'RF-054: Trade buy/sell prices must reward prior partial aid and penalize empty-handed rejection'
    );
  }

  // =========================================================================
  // 4. RF-055 — Rex Waits for the Wrong Person (Dual-Bond & Homecoming)
  // =========================================================================
  {
    const s = makeColony(165501);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const owner = crew[0];
    const caregiverMain = crew[1];
    const caregiverMinor = crew[2] ?? crew[1];
    const rex = ensurePet(s);
    s.day = 2;
    s.gameTime = 300;

    const init = initRexAttachment(s, {
      petId: rex.id,
      originalOwnerId: owner.id,
      initialOwnerBond: 55,
    });
    check(
      Boolean(init) &&
        init!.originalOwnerId === owner.id &&
        init!.originalOwnerBondWeight === 55 &&
        rex.bondedPetId === owner.id &&
        owner.bondedPetId === rex.id,
      'RF-055: Rex attachment must initialize with original owner bond intact'
    );

    // Original owner departs long-term on expedition!
    owner.awayOnExpeditionId = 'exp_long_ridge';
    recordOwnerDepartureForRex(s, owner.id);

    // 6 days pass while caregiverMain consistently cares for Rex.
    s.day = 8;
    s.gameTime = 1900;
    const c1 = recordRexCareAction(s, caregiverMain.id, 'feed');
    const c2 = recordRexCareAction(s, caregiverMain.id, 'tend_paw');
    const c3 = recordRexCareAction(s, caregiverMain.id, 'shelter_together');
    const c4 = recordRexCareAction(s, caregiverMain.id, 'play');
    const c5 = recordRexCareAction(s, caregiverMain.id, 'feed');
    if (caregiverMinor.id !== caregiverMain.id) {
      recordRexCareAction(s, caregiverMinor.id, 'brush');
    }

    check(
      c1.ok && c2.ok && c3.ok && c4.ok && c5.ok && c5.secondaryFormed,
      'RF-055: Sustained care while owner is away must form secondary attachment'
    );

    const midState = getSignatureStories16State(s).rexAttachment!;
    check(
      midState.secondaryAttachmentId === caregiverMain.id &&
        midState.caregivers[caregiverMain.id].secondaryBondWeight >
          midState.originalOwnerBondWeight,
      'RF-055: Top caregiver must earn secondary bond weight higher than original weight after long absence'
    );
    check(
      midState.originalOwnerBondWeight === 55 &&
        rex.bondedPetId === owner.id &&
        owner.bondedPetId === rex.id,
      'RF-055: Secondary attachment must NEVER erase original owner bond weight or bondedPetId'
    );

    // Save/reload while owner is still away -> verify all caregiver points & original bond survive!
    const reloaded = roundTripSave(s, check);
    const rOwner = reloaded.pawns.find((p) => p.id === owner.id)!;
    const rRex = reloaded.pawns.find((p) => p.id === rex.id)!;

    // Owner returns home!
    rOwner.awayOnExpeditionId = null;
    const homecoming = resolveRexOwnerHomecoming(reloaded, rOwner.id)!;
    check(
      Boolean(homecoming) &&
        homecoming.approachedRole === 'secondary_caregiver' &&
        homecoming.approachedFirstId === caregiverMain.id &&
        homecoming.originalBondPreserved === true &&
        homecoming.originalOwnerWeight === 55 &&
        homecoming.secondaryCaregiverWeight > homecoming.originalOwnerWeight,
      'RF-055: Homecoming must deterministically send Rex to secondary caregiver first when caregiver weight > original weight'
    );
    check(
      rRex.bondedPetId === rOwner.id && rOwner.bondedPetId === rRex.id,
      'RF-055: Homecoming must keep original owner bond strictly preserved'
    );

    const profile = getRexProfileExplanation(reloaded)!;
    check(
      Boolean(profile) &&
        profile.originalOwner.preserved === true &&
        profile.originalOwner.bondWeight === 55 &&
        profile.secondaryCaregiver?.id === caregiverMain.id &&
        profile.reasons.length >= 3 &&
        profile.reasons.some((r) => r.includes(owner.name)) &&
        profile.reasons.some((r) => r.includes(caregiverMain.name)),
      'RF-055: Profile explanation must expose transparent reasons citing both owner and caregiver weights'
    );

    // Scenario B: Short trip / light care -> Rex still approaches original owner first!
    const sShort = makeColony(165502);
    const sCrew = sShort.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const sOwner = sCrew[0];
    const sCaregiver = sCrew[1];
    const sRex = ensurePet(sShort);
    sShort.day = 2;
    initRexAttachment(sShort, {
      petId: sRex.id,
      originalOwnerId: sOwner.id,
      initialOwnerBond: 62,
    });
    sOwner.awayOnExpeditionId = 'exp_short_scout';
    recordOwnerDepartureForRex(sShort, sOwner.id);
    sShort.day = 3;
    recordRexCareAction(sShort, sCaregiver.id, 'brush');
    sOwner.awayOnExpeditionId = null;
    const shortHomecoming = resolveRexOwnerHomecoming(sShort, sOwner.id)!;
    check(
      shortHomecoming.approachedRole === 'original_owner' &&
        shortHomecoming.approachedFirstId === sOwner.id &&
        shortHomecoming.originalBondPreserved === true,
      'RF-055: When original owner bond >= secondary caregiver weight, Rex must approach original owner first'
    );
  }

  // =========================================================================
  // 5. Direct Serialization Helpers, Validation & Combined Summary
  // =========================================================================
  {
    const s = makeColony(165601);
    recordWeatherObservation(s, { day: 1, hour: 8, weather: 'rain' });
    const raw = serializeSignatureStories16State(getSignatureStories16State(s));
    const parsed = deserializeSignatureStories16State(raw);
    check(
      Boolean(parsed) && parsed!.version === 1 && parsed!.weatherHistory.length === 1,
      'Serialize/deserialize round-trip must preserve SignatureStories16State cleanly'
    );

    const target = makeColony(165602);
    check(
      restoreSignatureStories16State(target, raw) &&
        getSignatureStories16State(target).weatherHistory.length === 1,
      'restoreSignatureStories16State must attach validated state cleanly'
    );

    // Corrupted/invalid payloads must return null and never throw.
    check(deserializeSignatureStories16State('{not-json') === null, 'Invalid JSON must return null');
    check(
      deserializeSignatureStories16State(JSON.stringify({ version: 99 })) === null,
      'Unknown version must return null'
    );
    check(
      !restoreSignatureStories16State(target, JSON.stringify({ version: 1, serial: -5 })),
      'Invalid serial must fail restore cleanly'
    );

    const summary = summarizeSignatureStories16(target);
    check(
      summary.weatherObservations === 1 &&
        summary.trackedDeerBerryRemaining === 0 &&
        summary.namedSharedRecipes === 0,
      'summarizeSignatureStories16 must report accurate combined telemetry'
    );
  }

  return {
    assertions,
    detail: `Signature Stories 1.6 (RF-052/053/054/055) passed ${assertions} assertions`,
  };
}
