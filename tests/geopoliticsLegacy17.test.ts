import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveCopy } from '../src/game/storage';
import type { GameState } from '../src/game/types';
import {
  adjustOfficialRelation,
  admitLodgingGuest,
  applyGovernanceUpkeepTick,
  applyLeadershipTurnover,
  applySelectedLegacyModifiers,
  commitTrustGatedCaravan,
  computeColonyWealth,
  corroborateEyewitnessIntel,
  decideAnomalyInvestigation,
  deriveLegacyModifiersFromArchive,
  deserializeGeopoliticsLegacy17State,
  ensureGeopoliticsLegacy17,
  evaluateExpansionOverhead,
  evaluateIdentityEmphasisProgress,
  evaluateInterOfficialRequest,
  evaluateTrustGatedCaravan,
  executeCrimeCrackdown,
  executeRegionalTrade,
  expireOverduePopulationOffers,
  generatePopulationAwareOffer,
  generatePreLandingSitePlan,
  generatePreLandingWorldHistory,
  importVeteranOrDescendant,
  launchPostOrbitFollowUpMission,
  leverageIntelOnTradeTreaty,
  prepareAnomalyContainmentRoom,
  previewAnomalyRiskVsBenefit,
  previewRegionalTrade,
  rallyRegionalCoalition,
  recordEyewitnessIntel,
  recordHistoricalArc,
  recordPostOrbitDiscovery,
  recordScoutMapKnowledge,
  registerAutonomousCity,
  registerCrossCampaignLineage,
  registerRegionalCorridor,
  registerUnknownArtifact,
  resolveCampaignOutcomeBranch,
  resolveCompoundActionOutcome,
  resolveHistoricalArcEvent,
  respondToPopulationOffer,
  restoreGeopoliticsLegacy17State,
  reviewExpeditionDeparture,
  selectHistoryDrivenWorldEvent,
  selectIdentityEmphasisProfile,
  serializeGeopoliticsLegacy17State,
  shareScoutMapKnowledge,
  stepAutonomousCityPolitics,
  stepLodgingGuestsDay,
  stepPostOrbitMissions,
  triggerGuestReturn,
} from '../src/game/world/geopoliticsLegacy17';
import { advanceWorldDay } from '../src/game/world/worldCalendar';

function ensureHeadlessLocalStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    key(index: number) {
      if (index < 0 || index >= store.size) return null;
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    clear() {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    writable: true,
    configurable: true,
  });
}

function makeSeededState(name: string, seed = 17701, extraColonists = 2): GameState {
  const s = runWithClock({ rng: seed, sequence: 100, remainder: 0 }, () =>
    createInitialGameState(
      name,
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const usedNames = new Set(s.pawns.map((p) => p.name));
  for (let i = 0; i < extraColonists; i++) {
    const col = createColonist(22.5 + i, 18.5, 6, 'rifle', usedNames);
    usedNames.add(col.name);
    s.pawns.push(col);
  }
  for (const p of s.pawns) {
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.awayOnExpeditionId = null;
    p.mood = 80;
    p.food = 90;
    p.rest = 95;
  }
  s.resources = {
    wood: 220,
    steel: 180,
    stone: 140,
    raw_food: 60,
    meal: 70,
    medicine: 14,
    silver: 420,
  };
  s.nextEventAt = 1e6;
  s.weather = { type: 'clear', endsAt: 1e6 };
  return s;
}

function roundTripSave(state: GameState): GameState {
  ensureHeadlessLocalStorage();
  const saved = saveCopy(state);
  if (!saved.result.ok) {
    throw new Error(`Save failed: ${saved.result.error ?? 'unknown'}`);
  }
  try {
    const loaded = loadSaveSlot(saved.copy.colonyId!);
    if (!loaded) throw new Error('Loaded state was null');
    return loaded;
  } finally {
    deleteSaveSlot(saved.copy.colonyId!);
  }
}

export function runGeopoliticsLegacy17Tests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
  };
  const checkEq = <T>(actual: T, expected: T, msg: string) => {
    assertions += 1;
    if (actual !== expected) {
      throw new Error(
        `Assertion failed: ${msg} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`
      );
    }
  };

  // ==========================================================================
  // 1. RF-095: History-driven world event selector
  // ==========================================================================
  {
    const s = makeSeededState('HistoryCamp', 17701);
    checkEq(selectHistoryDrivenWorldEvent(s), null, 'RF-095: Clean world with no unresolved arcs returns null');
    checkEq(
      recordHistoricalArc(s, {
        kind: 'upstream_talin',
        title: '   ',
        involvedNames: ['Talin'],
        originRegion: 'Upper Weir',
      }),
      null,
      'RF-095: Empty title rejected'
    );

    const talinArc = recordHistoricalArc(s, {
      id: 'arc_talin',
      kind: 'upstream_talin',
      title: 'Talin Upstream Sluice Dispute',
      involvedNames: ['Talin Vane'],
      originRegion: 'Upper Talin Reach',
      factionId: 'outlander_union',
      severity: 9,
      causalEvidenceIds: ['ev_river_01'],
    });
    check(talinArc !== null, 'RF-095: Upstream Talin arc recorded');
    checkEq(
      recordHistoricalArc(s, {
        id: 'arc_talin',
        kind: 'upstream_talin',
        title: 'Duplicate Talin',
        involvedNames: ['Talin'],
        originRegion: 'Upper',
      }),
      null,
      'RF-095: Duplicate arc ID rejected'
    );

    const daxArc = recordHistoricalArc(s, {
      id: 'arc_dax',
      kind: 'former_comrade_dax',
      title: 'Dax Old Watch Debt',
      involvedNames: ['Dax Korro'],
      originRegion: 'Ridge Watch',
      factionId: 'outlander_union',
      severity: 7,
    });
    const cookArc = recordHistoricalArc(s, {
      id: 'arc_cook',
      kind: 'cook_apprentice_medicine',
      title: 'Apprentice Hearth Promise',
      involvedNames: ['Sora the Apprentice'],
      originRegion: 'Mill Road',
      factionId: 'starfarer_guild',
      severity: 5,
    });
    const debtArc = recordHistoricalArc(s, {
      id: 'arc_debt',
      kind: 'unpaid_debt',
      title: 'Unpaid Winter Timber Ledger',
      involvedNames: ['Factor Bram'],
      originRegion: 'Salt Crossing',
      factionId: 'starfarer_guild',
      severity: 6,
    });
    check(Boolean(daxArc && cookArc && debtArc), 'RF-095: All 4 arc kinds registered');

    advanceWorldDay(s, 5);
    const ev1 = selectHistoryDrivenWorldEvent(s);
    check(ev1 !== null && ev1.arcId === 'arc_talin', 'RF-095: Highest severity upstream Talin arc chosen first');
    check(ev1!.causalReason.includes('ev_river_01'), 'RF-095: Event cites causal evidence ID');

    // Non-resolving choice escalates arc
    const escRes = resolveHistoricalArcEvent(s, ev1!.id, 'fortify_downstream_weir');
    check(escRes.ok && escRes.arcStatus === 'escalated', 'RF-095: Deflecting choice escalates arc');
    checkEq(
      resolveHistoricalArcEvent(s, ev1!.id, 'broker_watershed_pact').ok,
      false,
      'RF-095: Cannot resolve same event twice'
    );

    // Cooldown prevents immediate re-trigger of talinArc, selects next highest (Dax)
    const ev2 = selectHistoryDrivenWorldEvent(s, { minCooldownDays: 3 });
    check(ev2 !== null && ev2.arcId === 'arc_dax', 'RF-095: Cooldown routes to former comrade Dax arc');
    const daxRes = resolveHistoricalArcEvent(s, ev2!.id, 'honor_watch_oath');
    check(daxRes.ok && daxRes.arcStatus === 'resolved', 'RF-095: Honoring watch oath resolves Dax arc');

    // Insufficient silver blocks paying debt
    const evDebt = selectHistoryDrivenWorldEvent(s, { preferredKind: 'unpaid_debt' });
    check(evDebt !== null && evDebt.arcKind === 'unpaid_debt', 'RF-095: Unpaid debt follow-up selected');
    s.resources.silver = 10;
    const debtFail = resolveHistoricalArcEvent(s, evDebt!.id, 'settle_ledger_full');
    check(!debtFail.ok && debtFail.reason === 'insufficient_resources', 'RF-095: Cannot settle debt without silver');
    s.resources.silver = 100;
    const debtOk = resolveHistoricalArcEvent(s, evDebt!.id, 'settle_ledger_full');
    check(debtOk.ok && debtOk.arcStatus === 'resolved', 'RF-095: Settling debt resolves arc cleanly');

    // Cook's apprentice delivers medicine
    const medBefore = s.resources.medicine;
    const evCook = selectHistoryDrivenWorldEvent(s, { preferredKind: 'cook_apprentice_medicine' });
    check(evCook !== null, 'RF-095: Cook apprentice follow-up selected');
    const cookOk = resolveHistoricalArcEvent(s, evCook!.id, 'accept_and_repay_hospitality');
    check(cookOk.ok && s.resources.medicine === medBefore + 3, 'RF-095: Cook apprentice delivers medicine');
  }

  // ==========================================================================
  // 2. RF-134: Scout map knowledge, medical-backup & permission review
  // ==========================================================================
  {
    const s = makeSeededState('ScoutCamp', 17702, 2);
    for (const p of s.pawns) p.skills.medical = 1;
    const [scout, medic1, medic2, carrier] = s.pawns;
    scout.skills.medical = 2;
    medic1.skills.medical = 8;
    medic2.skills.medical = 1; // Not yet qualified backup
    carrier.skills.medical = 1;

    const mapRec = recordScoutMapKnowledge(
      s,
      scout.id,
      'site_ridge_outpost',
      'Ridge Outpost',
      ['site_hidden_vault'],
      ['icy switchback']
    );
    check(mapRec !== null, 'RF-134: Scout acquires individual map knowledge');

    // Blocked: party without scout knowledge
    const revNoMap = reviewExpeditionDeparture(s, {
      targetSiteId: 'site_hidden_vault',
      partyPawnIds: [carrier.id],
      commanderPermission: true,
    });
    check(
      !revNoMap.authorized && revNoMap.reasons.includes('missing_scout_knowledge'),
      'RF-134: Blocks departure when no party member holds scout knowledge'
    );

    // Blocked: primary medic departs leaving zero qualified home medical backup
    const revNoMed = reviewExpeditionDeparture(s, {
      targetSiteId: 'site_hidden_vault',
      partyPawnIds: [scout.id, medic1.id],
      commanderPermission: true,
    });
    check(
      !revNoMed.authorized &&
        !revNoMed.medicalCoverageOk &&
        revNoMed.reasons.includes('no_home_medical_backup'),
      'RF-134: Blocks departure when home camp lacks medical backup'
    );

    // Blocked: missing explicit commander permission
    const revNoPerm = reviewExpeditionDeparture(s, {
      targetSiteId: 'site_hidden_vault',
      partyPawnIds: [scout.id],
      commanderPermission: false,
    });
    check(
      !revNoPerm.authorized && revNoPerm.reasons.includes('permission_not_granted'),
      'RF-134: Blocks departure without explicit permission'
    );

    // Share knowledge from scout to carrier -> carrier can lead follow-up while scout stays home
    checkEq(
      shareScoutMapKnowledge(s, mapRec!.id, scout.id).ok,
      false,
      'RF-134: Scout cannot share knowledge with self'
    );
    check(
      shareScoutMapKnowledge(s, mapRec!.id, carrier.id).ok,
      'RF-134: Scout briefs carrier with route map'
    );

    // Now train medic2 so home has backup when medic1 leaves
    medic2.skills.medical = 6;
    const revOk = reviewExpeditionDeparture(s, {
      targetSiteId: 'site_hidden_vault',
      partyPawnIds: [carrier.id, medic1.id],
      commanderPermission: true,
      approverName: 'Mayor Kestrel',
    });
    check(
      revOk.authorized &&
        revOk.medicalCoverageOk &&
        revOk.remainingMedicIds.includes(medic2.id) &&
        revOk.scoutKnowledgeUsedId === mapRec!.id,
      'RF-134: Authorized once shared map knowledge, home medical backup, and permission all pass'
    );

    // Negative: dead scout cannot record or share map knowledge
    scout.dead = true;
    checkEq(
      recordScoutMapKnowledge(s, scout.id, 'site_x', 'X', []),
      null,
      'RF-134: Dead scout cannot record knowledge'
    );
    checkEq(
      shareScoutMapKnowledge(s, mapRec!.id, medic2.id).ok,
      false,
      'RF-134: Dead scout cannot brief another pawn'
    );
  }

  // ==========================================================================
  // 3. RF-219 & RF-262: Pre-landing world history + site-plan differentiator
  // ==========================================================================
  {
    const s = makeSeededState('SurveyCamp', 17703);
    const histA1 = generatePreLandingWorldHistory(s, 4242, { biome: 'temperate', regionCount: 3 });
    const histA2 = generatePreLandingWorldHistory(s, 4242, { biome: 'temperate', regionCount: 3 });
    const histB = generatePreLandingWorldHistory(s, 9898, { biome: 'tundra', regionCount: 3 });

    checkEq(
      JSON.stringify(histA1),
      JSON.stringify(histA2),
      'RF-262: Same seed generates identical pre-landing world history'
    );
    check(
      histA1.figures[0].name !== histB.figures[0].name || histA1.biome !== histB.biome,
      'RF-262: Distinct seeds produce divergent histories'
    );
    check(histA1.figures.length >= 4 && histA1.conflicts.length === 3, 'RF-262: Generates named figures & past conflicts');
    check(
      histA1.settlementOrigins.every(
        (o) =>
          histA1.figures.some((f) => f.id === o.founderId) &&
          histA1.conflicts.some((c) => c.id === o.conflictId) &&
          o.currentConditionExplanation.length > 20
      ),
      'RF-262: Every settlement origin links to a real historical figure and past conflict'
    );

    // Re-generate histA1 so state holds temperate origins for RF-219 linkage
    generatePreLandingWorldHistory(s, 4242, { biome: 'temperate', regionCount: 3 });
    const linkedSiteId = ensureGeopoliticsLegacy17(s).preLandingHistory!.settlementOrigins[0].siteId;

    const riverPlan = generatePreLandingSitePlan(s, {
      siteId: linkedSiteId,
      siteName: 'Talin Ford',
      biome: 'temperate',
      accessRoutes: ['river_corridor'],
      hazards: ['seasonal_flooding'],
      watershedQuality: 85,
      neighborPosture: 'cooperative',
      historicalImprint: 'old_mill_foundation',
    });
    const tundraPlan = generatePreLandingSitePlan(s, {
      siteId: 'site_frost_pass',
      siteName: 'Frost Ridge',
      biome: 'tundra',
      accessRoutes: ['frozen_ridge', 'mountain_pass'],
      hazards: ['deep_freeze', 'bandit_corridor'],
      watershedQuality: 30,
      neighborPosture: 'hostile',
    });
    const desertPlan = generatePreLandingSitePlan(s, {
      siteId: 'site_salt_basin',
      siteName: 'Salt Cistern',
      biome: 'desert',
      accessRoutes: ['arid_caravan_track'],
      hazards: ['heat_drought'],
      watershedQuality: 25,
      neighborPosture: 'wary',
    });

    checkEq(riverPlan.recommendedDoctrine, 'river_trade_hub', 'RF-219: Temperate river site chooses river trade hub');
    checkEq(tundraPlan.recommendedDoctrine, 'insulated_fortress', 'RF-219: Tundra hostile site chooses insulated fortress');
    checkEq(desertPlan.recommendedDoctrine, 'arid_water_bastion', 'RF-219: Desert site chooses arid water bastion');
    check(
      riverPlan.distinctPlanSignature !== tundraPlan.distinctPlanSignature &&
        tundraPlan.distinctPlanSignature !== desertPlan.distinctPlanSignature,
      'RF-219: Different biomes/routes/hazards produce distinct plan signatures'
    );
    check(
      tundraPlan.initialRationDaysRecommended > riverPlan.initialRationDaysRecommended,
      'RF-219: Harsh frozen ridge demands larger starting ration buffer'
    );
    check(
      riverPlan.priorityBuilds.includes('flood_levee') &&
        riverPlan.historicalModifiers.some((m) => m.includes('origin:')),
      'RF-219: Flood hazard adds levee & links RF-262 settlement origin'
    );
  }

  // ==========================================================================
  // 4. RF-221: Population-aware quests & offers without railroading
  // ==========================================================================
  {
    const small = makeSeededState('SmallCamp', 17704, 0); // 3 pawns
    const large = makeSeededState('LargeTown', 17705, 6); // 9 pawns

    const smallOffer = generatePopulationAwareOffer(small, {
      factionId: 'outlander_union',
      kind: 'refugee_escort',
      deadlineDays: 4,
    });
    const largeOffer = generatePopulationAwareOffer(large, {
      factionId: 'outlander_union',
      kind: 'refugee_escort',
      deadlineDays: 4,
    });

    checkEq(smallOffer.requiresPopulationGrowth, false, 'RF-221: Small colony offer never forces growth');
    checkEq(largeOffer.requiresPopulationGrowth, false, 'RF-221: Large colony offer never forces growth');
    check(
      smallOffer.benefits.silver < largeOffer.benefits.silver &&
        smallOffer.hazards.rationDrain < largeOffer.hazards.rationDrain,
      'RF-221: Stakes scale proportionally to colony population band'
    );

    const gwBefore = small.factions!.find((f) => f.id === 'outlander_union')!.goodwill;
    const popBefore = small.pawns.filter((p) => !p.dead).length;
    const refuseRes = respondToPopulationOffer(small, smallOffer.id, 'refuse');
    check(refuseRes.ok && refuseRes.status === 'refused', 'RF-221: Refusing offer succeeds cleanly');
    checkEq(
      small.pawns.filter((p) => !p.dead).length,
      popBefore,
      'RF-221: Refusing does not railroad population changes'
    );
    check(
      small.factions!.find((f) => f.id === 'outlander_union')!.goodwill < gwBefore,
      'RF-221: Refusal applies transparent goodwill cost'
    );

    // Subsequent offer reflects long-term refusal cooldown discount
    const followOffer = generatePopulationAwareOffer(small, {
      factionId: 'outlander_union',
      kind: 'refugee_escort',
      deadlineDays: 2,
    });
    check(
      followOffer.benefits.silver < smallOffer.benefits.silver,
      'RF-221: Refusal cooldown trims next contract payout'
    );

    // Deadline enforcement
    advanceWorldDay(small, 5);
    const lateTry = respondToPopulationOffer(small, followOffer.id, 'accept');
    check(!lateTry.ok && lateTry.reason === 'offer_expired', 'RF-221: Expired offer cannot be accepted');

    // Accept path with insufficient meals blocked
    const freshOffer = generatePopulationAwareOffer(small, {
      factionId: 'starfarer_guild',
      kind: 'seasonal_contract',
      deadlineDays: 5,
    });
    small.resources.meal = 0;
    checkEq(
      respondToPopulationOffer(small, freshOffer.id, 'accept').reason,
      'insufficient_meals_for_contract',
      'RF-221: Accepting blocked when meals cannot cover ration drain'
    );
    small.resources.meal = 30;
    check(
      respondToPopulationOffer(small, freshOffer.id, 'accept').ok,
      'RF-221: Accepting succeeds with adequate rations'
    );
    checkEq(expireOverduePopulationOffers(small), 0, 'RF-221: No remaining overdue open offers');
  }

  // ==========================================================================
  // 5. RF-234: Dynamic regional pricing & caravan risk + transparent preview
  // ==========================================================================
  {
    const s = makeSeededState('TradeCamp', 17706);
    checkEq(
      previewRegionalTrade(s, {
        regionId: 'r_north',
        factionId: 'outlander_union',
        resource: 'medicine',
        quantity: 0,
        side: 'buy',
        distanceDays: 2,
        regionalSupplyRatio: 1,
      }),
      null,
      'RF-234: Zero quantity quote rejected'
    );
    checkEq(
      previewRegionalTrade(s, {
        regionId: 'r_north',
        factionId: 'outlander_union',
        resource: 'silver',
        quantity: 10,
        side: 'buy',
        distanceDays: 2,
        regionalSupplyRatio: 1,
      }),
      null,
      'RF-234: Cannot trade silver for silver'
    );

    const abundantQuote = previewRegionalTrade(s, {
      regionId: 'r_valley',
      factionId: 'outlander_union',
      resource: 'steel',
      quantity: 10,
      side: 'buy',
      distanceDays: 2,
      regionalSupplyRatio: 1.8,
      routeThreatLevel: 0.1,
    })!;
    const scarceFarQuote = previewRegionalTrade(s, {
      regionId: 'r_far',
      factionId: 'outlander_union',
      resource: 'steel',
      quantity: 10,
      side: 'buy',
      distanceDays: 7,
      regionalSupplyRatio: 0.35,
      routeThreatLevel: 0.65,
    })!;

    check(
      scarceFarQuote.finalUnitPrice > abundantQuote.finalUnitPrice,
      'RF-234: Scarcity + distance raise unit price'
    );
    check(
      scarceFarQuote.caravanAmbushRisk > abundantQuote.caravanAmbushRisk,
      'RF-234: Distance + threat raise caravan ambush risk'
    );
    check(
      scarceFarQuote.warnings.length >= 2 && scarceFarQuote.transparentSummary.includes('ambush risk'),
      'RF-234: Preview exposes clear warnings and consequence summary before accepting'
    );

    // Higher colony wealth increases ambush risk
    const wealthBefore = computeColonyWealth(s);
    s.resources.silver += 5000;
    const wealthyQuote = previewRegionalTrade(s, {
      regionId: 'r_valley',
      factionId: 'outlander_union',
      resource: 'steel',
      quantity: 10,
      side: 'buy',
      distanceDays: 2,
      regionalSupplyRatio: 1.8,
      routeThreatLevel: 0.1,
    })!;
    check(
      computeColonyWealth(s) > wealthBefore &&
        wealthyQuote.caravanAmbushRisk > abundantQuote.caravanAmbushRisk,
      'RF-234: Higher colony wealth increases caravan ambush risk'
    );

    // Must confirm after preview
    const unconfirmed = executeRegionalTrade(
      s,
      {
        regionId: 'r_valley',
        factionId: 'outlander_union',
        resource: 'steel',
        quantity: 10,
        side: 'buy',
        distanceDays: 2,
        regionalSupplyRatio: 1.0,
      },
      false
    );
    check(!unconfirmed.ok && unconfirmed.reason === 'preview_confirmation_required', 'RF-234: Blocks blind unconfirmed trade');

    const steelBefore = s.resources.steel;
    const silverBefore = s.resources.silver;
    const execOk = executeRegionalTrade(
      s,
      {
        regionId: 'r_valley',
        factionId: 'outlander_union',
        resource: 'steel',
        quantity: 10,
        side: 'buy',
        distanceDays: 2,
        regionalSupplyRatio: 1.0,
      },
      true
    );
    check(
      execOk.ok &&
        s.resources.steel === steelBefore + 10 &&
        s.resources.silver === silverBefore - execOk.preview!.totalSilver,
      'RF-234: Confirmed trade applies exact previewed deltas'
    );
    // Cascading scarcity makes immediate second buy slightly pricier
    const secondQuote = previewRegionalTrade(s, {
      regionId: 'r_valley',
      factionId: 'outlander_union',
      resource: 'steel',
      quantity: 10,
      side: 'buy',
      distanceDays: 2,
      regionalSupplyRatio: 1.0,
    })!;
    check(
      secondQuote.scarcityMultiplier > execOk.preview!.scarcityMultiplier,
      'RF-234: Cascading regional scarcity tightens supply after purchase'
    );
  }

  // ==========================================================================
  // 6. RF-237: Trust-gated mutual aid & caravan opportunity cost
  // ==========================================================================
  {
    const s = makeSeededState('CaravanCamp', 17707, 1);
    const outlander = s.factions!.find((f) => f.id === 'outlander_union')!;
    for (const p of s.pawns) p.skills.medical = 1;
    const [p0, p1] = s.pawns;
    p0.skills.medical = 8;

    // Hostile faction blocks trade
    outlander.goodwill = -25;
    const closedPlan = evaluateTrustGatedCaravan(s, {
      factionId: 'outlander_union',
      targetRegionId: 'cor_1',
      purpose: 'trade',
      pawnIds: [p1.id],
      roundTripDays: 3,
      cargo: { wood: 10 },
    });
    check(
      !closedPlan.allowed && closedPlan.tier === 'closed' && closedPlan.denialReasons.includes('trust_below_trade_threshold'),
      'RF-237: Hostile faction blocks trade caravan'
    );

    // Neutral faction allows trade, blocks mutual_aid
    outlander.goodwill = 10;
    const aidBlocked = evaluateTrustGatedCaravan(s, {
      factionId: 'outlander_union',
      targetRegionId: 'cor_1',
      purpose: 'mutual_aid',
      pawnIds: [p1.id],
      roundTripDays: 3,
      cargo: { medicine: 2 },
    });
    check(
      !aidBlocked.allowed && aidBlocked.denialReasons.includes('trust_below_mutual_aid_threshold'),
      'RF-237: Mutual aid requires >= 35 goodwill'
    );

    // High trust opens mutual aid, but overweight cargo is blocked without pack animals
    outlander.goodwill = 55;
    const overweight = evaluateTrustGatedCaravan(s, {
      factionId: 'outlander_union',
      targetRegionId: 'cor_1',
      purpose: 'mutual_aid',
      pawnIds: [p1.id],
      roundTripDays: 3,
      cargo: { stone: 40 }, // 120 kg > 32 kg single pawn capacity
    });
    check(
      !overweight.allowed && overweight.denialReasons.includes('cargo_overweight'),
      'RF-237: Overweight caravan blocked without pack animals'
    );

    // Sending everyone leaves home camp unmanned -> blocked
    const unmanned = evaluateTrustGatedCaravan(s, {
      factionId: 'outlander_union',
      targetRegionId: 'cor_1',
      purpose: 'mutual_aid',
      pawnIds: s.pawns.map((p) => p.id),
      roundTripDays: 2,
      cargo: { medicine: 2 },
    });
    check(
      !unmanned.allowed && unmanned.denialReasons.includes('home_camp_left_unmanned'),
      'RF-237: Cannot leave home camp completely unmanned'
    );

    // Sending sole doctor exposes criticalRoleVacancies: ['doctor'] in opportunity cost
    const mealsBefore = s.resources.meal;
    const medBefore = s.resources.medicine;
    const commitRes = commitTrustGatedCaravan(s, {
      factionId: 'outlander_union',
      targetRegionId: 'cor_1',
      purpose: 'mutual_aid',
      pawnIds: [p0.id],
      roundTripDays: 3,
      cargo: { medicine: 3 },
      packAnimals: 1,
    });
    check(commitRes.ok && commitRes.record !== undefined, 'RF-237: Valid trust-gated mutual aid caravan commits');
    check(
      commitRes.plan.homeCampOpportunityCost.criticalRoleVacancies.includes('doctor') &&
        commitRes.plan.homeCampOpportunityCost.lostWorkHoursPerDay === 10,
      'RF-237: Opportunity cost reports lost work hours and doctor vacancy'
    );
    check(
      s.resources.meal === mealsBefore - commitRes.plan.rationsRequiredMeals &&
        s.resources.medicine === medBefore - 3,
      'RF-237: Commit debits exact rations and outbound cargo'
    );
  }

  // ==========================================================================
  // 7. RF-238: Distinct campaign outcome branches & persistent aftermath
  // ==========================================================================
  {
    const s = makeSeededState('EndingCamp', 17708, 1);
    s.pawns[3].dead = true; // One fallen colonist to verify preservation
    const livingIds = s.pawns.filter((p) => !p.dead).map((p) => p.id);

    const stay = resolveCampaignOutcomeBranch(s, 'stay_and_endure', {
      stayCharterNote: 'River Charter of Year 4',
    });
    const migrate = resolveCampaignOutcomeBranch(s, 'migrate_frontier', {
      destinationName: 'Cedar Highlands',
    });
    const orbit = resolveCampaignOutcomeBranch(s, 'leave_world_orbit', {
      boardingPawnIds: [livingIds[0], livingIds[1]], // 1 stays behind!
    });

    check(stay.ok && migrate.ok && orbit.ok, 'RF-238: All 3 distinct campaign outcome branches resolve');
    check(
      stay.outcome!.colonistFates.length === s.pawns.length &&
        stay.outcome!.colonistFates.some((c) => c.fate === 'fallen_in_memory') &&
        stay.outcome!.colonistFates.some((c) => c.fate === 'remained_homestead'),
      'RF-238: Stay branch preserves all named living and fallen colonists'
    );
    check(
      orbit.outcome!.colonistFates.some((c) => c.fate === 'departed_orbit') &&
        orbit.outcome!.colonistFates.some((c) => c.fate === 'stayed_behind_after_launch'),
      'RF-238: Orbit branch distinguishes boarders from ground stay-behinds'
    );
    check(
      stay.outcome!.persistentAftermath.worldRegionStatus !==
        migrate.outcome!.persistentAftermath.worldRegionStatus &&
        migrate.outcome!.persistentAftermath.worldRegionStatus !==
          orbit.outcome!.persistentAftermath.worldRegionStatus,
      'RF-238: Each branch produces distinct persistent world aftermath'
    );

    // Negative: orbit with invalid boarders fails
    checkEq(
      resolveCampaignOutcomeBranch(s, 'leave_world_orbit', { boardingPawnIds: ['nonexistent'] }).reason,
      'no_valid_orbit_boarders',
      'RF-238: Orbit branch rejects empty valid boarder list'
    );
    // Negative: colony with zero living colonists fails
    for (const p of s.pawns) p.dead = true;
    checkEq(
      resolveCampaignOutcomeBranch(s, 'stay_and_endure').reason,
      'no_living_colonists',
      'RF-238: Cannot finalize ending with zero living colonists'
    );
  }

  // ==========================================================================
  // 8. RF-243: Optional original anomaly investigation & containment room
  // ==========================================================================
  {
    const s = makeSeededState('AnomalyCamp', 17709);
    const mono = registerUnknownArtifact(s, {
      artifactKind: 'resonance_monolith',
      artifactName: 'Singing Basalt Pillar',
      siteId: 'site_quarry_01',
    })!;
    const geode = registerUnknownArtifact(s, {
      artifactKind: 'pale_geode_core',
      artifactName: 'Pale Amber Geode',
      siteId: 'site_creek_02',
    })!;
    checkEq(mono.status, 'ignored_unopened', 'RF-243: Newly found artifact defaults to optional ignored_unopened');

    // Unprepared containment room fails
    const weakRoom = prepareAnomalyContainmentRoom(s, {
      roomLabel: 'Timber Shack',
      stoneWallIntegrity: 40,
      doubleDoorAirlock: false,
      powerShielding: false,
      dedicatedGuardAssigned: false,
    });
    check(!weakRoom.ready && weakRoom.deficiencies.length === 3, 'RF-243: Weak room flagged with deficiencies');
    checkEq(
      decideAnomalyInvestigation(s, mono.id, 'study_deep', weakRoom.id).reason,
      'containment_room_not_ready',
      'RF-243: Blocks deep study in unprepared room'
    );
    checkEq(
      decideAnomalyInvestigation(s, mono.id, 'observe_cautiously').reason,
      'containment_room_required',
      'RF-243: Blocks observation without a containment room'
    );

    // Seal-and-leave is always allowed without containment (optional path)
    const sealRes = decideAnomalyInvestigation(s, geode.id, 'seal_and_leave');
    check(
      sealRes.ok &&
        sealRes.anomaly!.status === 'sealed_permanently' &&
        !sealRes.anomaly!.residualRiskActive,
      'RF-243: Optional seal-and-leave succeeds with zero residual hazard'
    );

    // Prepared vault enables transparent preview + study
    const vault = prepareAnomalyContainmentRoom(s, {
      roomLabel: 'Basalt Vault A',
      stoneWallIntegrity: 92,
      doubleDoorAirlock: true,
      powerShielding: true,
      dedicatedGuardAssigned: false,
    });
    check(vault.ready, 'RF-243: Properly fortified vault is ready');
    const prev = previewAnomalyRiskVsBenefit(s, mono.id, vault.id)!;
    check(
      prev.containmentReady &&
        prev.projectedGainDeepStudy > prev.projectedGainCautiousObserve &&
        prev.estimatedRiskDeepStudy > prev.estimatedRiskCautiousObserve &&
        prev.sealOptionSafe,
      'RF-243: Preview transparently contrasts deep study vs cautious observation vs sealing'
    );

    const studyRes = decideAnomalyInvestigation(s, mono.id, 'study_deep', vault.id);
    check(
      studyRes.ok &&
        studyRes.anomaly!.researchYieldAwarded === prev.projectedGainDeepStudy &&
        studyRes.anomaly!.residualRiskActive,
      'RF-243: Unguarded deep study grants full yield with documented residual risk'
    );
    checkEq(
      decideAnomalyInvestigation(s, mono.id, 'seal_and_leave').reason,
      'anomaly_already_decided',
      'RF-243: Prevents re-deciding an already handled anomaly'
    );
  }

  // ==========================================================================
  // 9 & 10. RF-244 & RF-281: Post-orbit discoveries & late-game missions
  // ==========================================================================
  {
    const s = makeSeededState('OrbitCamp', 17710, 2);
    const [eng, sci, rookie] = s.pawns;
    eng.skills.construction = 10;
    eng.skills.intellectual = 4;
    sci.skills.intellectual = 11;
    sci.skills.construction = 3;
    rookie.skills.construction = 2;
    rookie.skills.intellectual = 2;

    // Blocked before orbit achieved
    const preOrbit = recordPostOrbitDiscovery(s, {
      sourceVoyageId: 'voy_0',
      orbitAchieved: false,
      discoveryName: 'High Belt Relay',
      unlockedSiteId: 'site_belt_01',
      unlockedSiteName: 'Belt Relay Spire',
      unlockedTechKey: 'orbital_hydro_lattice',
      requiredCargo: { steel: 40, medicine: 4 },
      requiredSpecialists: [{ skill: 'intellectual', minLevel: 9, roleLabel: 'Astrogator' }],
    });
    check(!preOrbit.ok && preOrbit.reason === 'orbit_or_major_voyage_not_achieved', 'RF-244: Discovery gated behind orbit/major voyage');

    const discRes = recordPostOrbitDiscovery(s, {
      sourceVoyageId: 'voy_orbit_1',
      orbitAchieved: true,
      discoveryName: 'High Belt Relay',
      unlockedSiteId: 'site_belt_01',
      unlockedSiteName: 'Belt Relay Spire',
      unlockedTechKey: 'orbital_hydro_lattice',
      requiredCargo: { steel: 40, medicine: 4 },
      requiredSpecialists: [
        { skill: 'intellectual', minLevel: 9, roleLabel: 'Astrogator' },
        { skill: 'construction', minLevel: 8, roleLabel: 'Orbital Rigger' },
      ],
    });
    check(discRes.ok && discRes.discovery !== undefined, 'RF-244: Post-orbit discovery unlocks distant site and tech');

    // RF-281: Missing specialist or cargo manifest fails cleanly
    const badSpec = launchPostOrbitFollowUpMission(s, {
      discoveryId: discRes.discovery!.id,
      specialistPawnIds: [rookie.id],
      cargoToLoad: { steel: 40, medicine: 4 },
      transitDays: 6,
    });
    check(
      !badSpec.ok && badSpec.reasons.some((r) => r.startsWith('missing_specialist:')),
      'RF-281: Rejects mission without required late-game specialists'
    );

    const badCargo = launchPostOrbitFollowUpMission(s, {
      discoveryId: discRes.discovery!.id,
      specialistPawnIds: [eng.id, sci.id],
      cargoToLoad: { steel: 10, medicine: 4 },
      transitDays: 6,
    });
    check(
      !badCargo.ok && badCargo.reasons.includes('insufficient_manifest_cargo:steel'),
      'RF-281: Rejects mission with incomplete cargo manifest'
    );

    const steelBefore = s.resources.steel;
    const launchOk = launchPostOrbitFollowUpMission(s, {
      discoveryId: discRes.discovery!.id,
      specialistPawnIds: [eng.id, sci.id],
      cargoToLoad: { steel: 40, medicine: 4 },
      transitDays: 6,
    });
    check(
      launchOk.ok &&
        s.resources.steel === steelBefore - 40 &&
        launchOk.mission!.sharedCalendarSpanDays === 6,
      'RF-281: Valid late-game mission debits manifest cargo and tracks shared world calendar'
    );

    advanceWorldDay(s, 3);
    checkEq(stepPostOrbitMissions(s).length, 0, 'RF-281: Mission remains en_route before arrival day');
    advanceWorldDay(s, 4);
    const done = stepPostOrbitMissions(s);
    check(
      done.length === 1 &&
        done[0].status === 'completed' &&
        ensureGeopoliticsLegacy17(s).unlockedLateTechKeys.includes('orbital_hydro_lattice'),
      'RF-244/281: Mission completes on shared calendar and unlocks late-game tech'
    );
  }

  // ==========================================================================
  // 11. RF-257: Autonomous distant-city leadership & inter-official relations
  // ==========================================================================
  {
    const s = makeSeededState('DiplomacyCamp', 17711);
    const city = registerAutonomousCity(s, {
      cityId: 'city_highford',
      cityName: 'Highford',
      factionId: 'outlander_union',
      leader: {
        id: 'off_1',
        name: 'Mayor Aldric',
        title: 'mayor',
        trait: 'mercantile',
        approval: 40,
        tenureDays: 20,
      },
      council: [
        {
          id: 'off_2',
          name: 'Marshal Vesper',
          title: 'marshal',
          trait: 'hawkish',
          approval: 72,
          tenureDays: 10,
        },
      ],
      policy: 'open_trade',
      prosperity: 65,
      unrest: 50,
      officialRelations: { colony_home: 18 },
    })!;
    check(city !== null, 'RF-257: Autonomous distant city registered');

    // Open trade grants travel permit even at modest relation
    const permitOpen = evaluateInterOfficialRequest(s, 'city_highford', 'colony_home', 'travel_permit')!;
    check(permitOpen.approved && permitOpen.tariffModifier < 0, 'RF-257: Open trade expedites travel permit');

    // Heavy raid + famine pressure spikes unrest -> autonomous leadership replacement & policy pivot
    const step = stepAutonomousCityPolitics(s, 'city_highford', 10, {
      raidPressure: 75,
      faminePressure: 60,
    });
    check(step.leaderReplaced && step.city!.leader.name === 'Marshal Vesper', 'RF-257: Unrest triggers autonomous leadership replacement');
    check(
      step.policyChanged && step.city!.policy === 'martial_conscription',
      'RF-257: Hawkish successor under raid pressure pivots to martial_conscription'
    );
    checkEq(step.city!.leadershipHistory.length, 1, 'RF-257: Leadership replacement logged in history');

    // Under martial_conscription, aid requires relation >= 45 AND prosperity >= 30
    const aidDenied = evaluateInterOfficialRequest(s, 'city_highford', 'colony_home', 'aid')!;
    check(!aidDenied.approved, 'RF-257: Martial conscription denies aid to low-standing official');
    adjustOfficialRelation(s, 'city_highford', 'colony_home', 40);
    const aidStillStrained = evaluateInterOfficialRequest(s, 'city_highford', 'colony_home', 'aid')!;
    check(
      !aidStillStrained.approved && step.city!.prosperity < 30,
      'RF-257: Devastated city prosperity (<30) still prevents sending aid'
    );
    stepAutonomousCityPolitics(s, 'city_highford', 5, { tradeBoom: 60 });
    const aidOk = evaluateInterOfficialRequest(s, 'city_highford', 'colony_home', 'aid')!;
    check(aidOk.approved, 'RF-257: Recovered prosperity + raised inter-official relation unlocks aid');
  }

  // ==========================================================================
  // 12. RF-258: Eyewitness intelligence shifting trade treaties & coalitions
  // ==========================================================================
  {
    const s = makeSeededState('IntelCamp', 17712);
    s.factions!.find((f) => f.id === 'outlander_union')!.goodwill = 20;
    s.factions!.find((f) => f.id === 'starfarer_guild')!.goodwill = 15;

    const intel = recordEyewitnessIntel(s, {
      witnessName: 'Courier Orin',
      sourceLocationId: 'site_salt_road',
      subjectFactionId: 'bloodclaw_pirates',
      claimKind: 'imminent_invasion',
      credibility: 42,
    })!;
    check(intel !== null, 'RF-258: Eyewitness intelligence recorded');

    // Uncorroborated rumor (< 50) rejected for treaty & coalition
    checkEq(
      leverageIntelOnTradeTreaty(s, intel.id, 'starfarer_guild', 'renegotiate_discount').reason,
      'uncorroborated_intel_too_weak',
      'RF-258: Weak rumor cannot shift trade treaty'
    );
    checkEq(
      corroborateEyewitnessIntel(s, intel.id, 'Courier Orin').reason,
      'duplicate_witness',
      'RF-258: Same witness cannot self-corroborate'
    );

    const cor = corroborateEyewitnessIntel(s, intel.id, 'Watchman Rina');
    check(cor.ok && cor.credibility! >= 65, 'RF-258: Second independent witness lifts credibility');

    // Now shifts trade treaty discount (and reflects in RF-234 pricing!)
    const priceBefore = previewRegionalTrade(s, {
      regionId: 'r_guild',
      factionId: 'starfarer_guild',
      resource: 'medicine',
      quantity: 2,
      side: 'buy',
      distanceDays: 2,
      regionalSupplyRatio: 1.0,
    })!.finalUnitPrice;

    const treatyRes = leverageIntelOnTradeTreaty(
      s,
      intel.id,
      'starfarer_guild',
      'renegotiate_discount'
    );
    check(treatyRes.ok && treatyRes.treatyDelta! < 0, 'RF-258: Corroborated intel secures trade treaty discount');

    const priceAfter = previewRegionalTrade(s, {
      regionId: 'r_guild',
      factionId: 'starfarer_guild',
      resource: 'medicine',
      quantity: 2,
      side: 'buy',
      distanceDays: 2,
      regionalSupplyRatio: 1.0,
    })!.finalUnitPrice;
    check(priceAfter < priceBefore, 'RF-258 + RF-234: Treaty discount lowers actual regional trade price');

    // Rally multi-faction coalition against bloodclaw_pirates
    const coalFailSingle = rallyRegionalCoalition(s, {
      coalitionName: 'Too Small',
      targetThreatFactionId: 'bloodclaw_pirates',
      candidateFactionIds: ['outlander_union'],
      intelIds: [intel.id],
    });
    check(
      !coalFailSingle.ok && coalFailSingle.reason === 'not_enough_coalition_members',
      'RF-258: Coalition requires at least 2 member factions'
    );

    const coalOk = rallyRegionalCoalition(s, {
      coalitionName: 'Northern Accord',
      targetThreatFactionId: 'bloodclaw_pirates',
      candidateFactionIds: ['outlander_union', 'starfarer_guild', 'bloodclaw_pirates'],
      intelIds: [intel.id],
    });
    check(
      coalOk.ok &&
        coalOk.coalition!.memberFactionIds.length === 2 &&
        !coalOk.coalition!.memberFactionIds.includes('bloodclaw_pirates'),
      'RF-258: Credible eyewitness intel rallies multi-faction coalition excluding the threat'
    );
  }

  // ==========================================================================
  // 13. RF-267: Seasonal lodging guests (pay, assist, return partner/rival)
  // ==========================================================================
  {
    const s = makeSeededState('InnCamp', 17713);
    checkEq(
      admitLodgingGuest(s, {
        name: 'NoBed',
        originFactionId: 'outlander_union',
        skill: 'cooking',
        skillLevel: 6,
        dailyBedFeeSilver: 8,
        dailyMealFeeSilver: 4,
        availableGuestBeds: 0,
      }).reason,
      'no_available_guest_beds',
      'RF-267: Rejects guest when no guest beds available'
    );
    checkEq(
      admitLodgingGuest(s, {
        name: 'NegFee',
        originFactionId: 'outlander_union',
        skill: 'cooking',
        skillLevel: 6,
        dailyBedFeeSilver: -5,
        dailyMealFeeSilver: 4,
        availableGuestBeds: 2,
      }).reason,
      'negative_lodging_fee',
      'RF-267: Rejects negative lodging fee'
    );

    const goodGuest = admitLodgingGuest(s, {
      name: 'Nadia the Mason',
      originFactionId: 'outlander_union',
      skill: 'construction',
      skillLevel: 8,
      dailyBedFeeSilver: 10,
      dailyMealFeeSilver: 6,
      seasonLengthDays: 4,
      availableGuestBeds: 2,
    }).guest!;

    const silverStart = s.resources.silver;
    for (let d = 0; d < 4; d++) {
      advanceWorldDay(s, 1);
      stepLodgingGuestsDay(s, { mealsProvidedPerGuest: 2, bedComfortScore: 80 });
    }
    checkEq(goodGuest.status, 'departed_amicable', 'RF-267: Well-hosted guest departs amicably after season');
    check(
      goodGuest.silverPaid === 64 &&
        s.resources.silver === silverStart + 64 &&
        goodGuest.workHoursContributed >= 20,
      'RF-267: Guest paid bed+food silver and contributed seasonal work hours'
    );

    const partnerRet = triggerGuestReturn(s, goodGuest.id, 'partner');
    check(
      partnerRet.ok && partnerRet.status === 'returned_partner' && partnerRet.goodwillDelta! > 0,
      'RF-267: Amicable guest returns as trade partner'
    );
    checkEq(
      triggerGuestReturn(s, goodGuest.id, 'recruit').reason,
      'guest_already_returned',
      'RF-267: Guest cannot return twice'
    );

    // Neglected unfed guest departs soured -> returns as rival
    const badGuest = admitLodgingGuest(s, {
      name: 'Bram the Drifter',
      originFactionId: 'starfarer_guild',
      skill: 'shooting',
      skillLevel: 6,
      dailyBedFeeSilver: 8,
      dailyMealFeeSilver: 4,
      seasonLengthDays: 3,
      availableGuestBeds: 2,
    }).guest!;
    s.resources.meal = 0;
    for (let d = 0; d < 3; d++) {
      advanceWorldDay(s, 1);
      stepLodgingGuestsDay(s, { mealsProvidedPerGuest: 2, bedComfortScore: 20 });
    }
    checkEq(badGuest.status, 'departed_soured', 'RF-267: Unfed neglected guest departs soured');
    const rivalRet = triggerGuestReturn(s, badGuest.id, 'partner');
    check(
      rivalRet.ok && rivalRet.status === 'returned_rival' && rivalRet.goodwillDelta! < 0,
      'RF-267: Soured guest returns as rival even if player hopes for partner'
    );
  }

  // ==========================================================================
  // 14. RF-271: Leadership turnover & crime crackdowns on corridors
  // ==========================================================================
  {
    const s = makeSeededState('CorridorCamp', 17714);
    const cor = registerRegionalCorridor(s, {
      corridorId: 'cor_salt',
      name: 'Salt Basin Highway',
      controllingFactionId: 'outlander_union',
      safetyScore: 70,
      crimeIndex: 25,
      priceIndexMultiplier: 1.0,
    })!;
    check(cor !== null, 'RF-271: Regional corridor registered');

    const quoteBefore = previewRegionalTrade(s, {
      regionId: 'cor_salt',
      factionId: 'outlander_union',
      resource: 'wood',
      quantity: 10,
      side: 'buy',
      distanceDays: 2,
      regionalSupplyRatio: 1.0,
    })!;

    applyLeadershipTurnover(s, 'cor_salt', {
      newControllerFactionId: 'bloodclaw_pirates',
      transitionKind: 'violent_coup',
      newLeaderName: 'Captain Krag',
    });
    check(
      cor.controllingFactionId === 'bloodclaw_pirates' &&
        cor.safetyScore < 50 &&
        cor.crimeIndex >= 50 &&
        cor.priceIndexMultiplier > 1.25,
      'RF-271: Violent coup flips control, lowers safety, spikes crime and local prices'
    );

    const quoteAfterCoup = previewRegionalTrade(s, {
      regionId: 'cor_salt',
      factionId: 'outlander_union',
      resource: 'wood',
      quantity: 10,
      side: 'buy',
      distanceDays: 2,
      regionalSupplyRatio: 1.0,
    })!;
    check(
      quoteAfterCoup.finalUnitPrice > quoteBefore.finalUnitPrice &&
        quoteAfterCoup.caravanAmbushRisk > quoteBefore.caravanAmbushRisk,
      'RF-271 + RF-234: Corridor upheaval raises market prices and caravan ambush risk'
    );

    // Crime reaches dominant level -> martial sweep reclaims district & restores safety
    cor.crimeIndex = 75;
    executeCrimeCrackdown(s, 'cor_salt', {
      intensity: 'martial_sweep',
      enforcingFactionId: 'outlander_union',
    });
    check(
      cor.controllingFactionId === 'outlander_union' &&
        cor.crimeIndex < 45 &&
        cor.safetyScore > 60 &&
        cor.priceIndexMultiplier < 1.25,
      'RF-271: Crime crackdown restores safety, lowers prices, and reclaims territory'
    );
  }

  // ==========================================================================
  // 15. RF-277: Administrative overhead, law upkeep & diplomatic expansion cap
  // ==========================================================================
  {
    const s = makeSeededState('GovCamp', 17715);
    const smallRep = evaluateExpansionOverhead(s, {
      controlledDistricts: 2,
      garrisonStrength: 4,
      activeAnnexations: 0,
      neighborFactionCount: 2,
      averageNeighborGoodwill: 25,
    });
    const runawayRep = evaluateExpansionOverhead(s, {
      controlledDistricts: 6,
      garrisonStrength: 22,
      activeAnnexations: 3,
      neighborFactionCount: 4,
      averageNeighborGoodwill: -20,
    });

    check(
      !smallRep.expansionCapped && smallRep.sustainabilityStatus === 'balanced',
      'RF-277: Modest 2-district footprint stays balanced'
    );
    check(
      runawayRep.expansionCapped &&
        runawayRep.sustainabilityStatus === 'overextended' &&
        runawayRep.adminOverheadSilverPerDay > smallRep.adminOverheadSilverPerDay * 8 &&
        runawayRep.diplomaticFrictionPerDay > smallRep.diplomaticFrictionPerDay * 5,
      'RF-277: Runaway expansion incurs superlinear admin overhead, law upkeep, and diplomatic friction'
    );

    // Deficit tick blocks annexation and increments deficit streak
    s.resources.silver = 10;
    const tick = applyGovernanceUpkeepTick(s, {
      controlledDistricts: 6,
      garrisonStrength: 22,
      activeAnnexations: 3,
      neighborFactionCount: 4,
      averageNeighborGoodwill: -20,
    });
    check(
      !tick.covered &&
        tick.annexationBlocked &&
        ensureGeopoliticsLegacy17(s).governanceDeficitStreak === 1,
      'RF-277: Uncovered upkeep triggers deficit streak and blocks further annexation'
    );
  }

  // ==========================================================================
  // 16. RF-306: Historically accurate veteran/descendant return (anti-clone/dupe)
  // ==========================================================================
  {
    const s = makeSeededState('LineageCamp', 17716);
    advanceWorldDay(s, 1500); // World day ~1501 (~25 years elapsed)

    const regOk = registerCrossCampaignLineage(
      s,
      {
        canonicalPersonId: 'pers_maren',
        fullName: 'Maren Ashford',
        generation: 1,
        originColonyId: 'col_alpha',
        birthWorldDay: 100,
        status: 'archived_echo',
        currentColonyId: 'col_alpha',
        carriedHeirloomIds: ['heir_blade_01'],
        obligationIds: ['ob_open_01', 'ob_settled_01'],
      },
      [
        {
          assetId: 'heir_blade_01',
          label: 'Ashford Forged Cleaver',
          ownerCanonicalPersonId: 'pers_maren',
          currentColonyId: 'col_alpha',
          transferHistory: [],
        },
      ],
      [
        {
          obligationId: 'ob_open_01',
          description: 'Owed timber tribute to Guild',
          debtorCanonicalPersonId: 'pers_maren',
          creditorFactionId: 'starfarer_guild',
          activeColonyId: 'col_alpha',
          settled: false,
        },
        {
          obligationId: 'ob_settled_01',
          description: 'Old settled debt',
          debtorCanonicalPersonId: 'pers_maren',
          creditorFactionId: 'outlander_union',
          activeColonyId: 'col_alpha',
          settled: true,
        },
      ]
    );
    check(regOk.ok, 'RF-306: Registered canonical veteran, heirloom, and obligations');

    // Negative: cannot resurrect settled obligation
    const settledTry = importVeteranOrDescendant(s, {
      canonicalPersonId: 'pers_maren',
      mode: 'veteran_return',
      targetColonyId: 'col_beta',
      requestedObligationIds: ['ob_settled_01'],
    });
    check(
      !settledTry.ok && settledTry.reason === 'obligation_already_settled:ob_settled_01',
      'RF-306: Blocks resurrecting settled obligation'
    );

    // Valid veteran return moves person + heirloom + open obligation atomically
    const vetOk = importVeteranOrDescendant(s, {
      canonicalPersonId: 'pers_maren',
      mode: 'veteran_return',
      targetColonyId: 'col_beta',
      requestedHeirloomIds: ['heir_blade_01'],
      requestedObligationIds: ['ob_open_01'],
    });
    check(
      vetOk.ok &&
        vetOk.transferredHeirloomIds.includes('heir_blade_01') &&
        vetOk.transferredObligationIds.includes('ob_open_01'),
      'RF-306: Veteran return moves identity, heirloom, and open obligation cleanly'
    );

    // STRICT anti-cloning: cannot re-import already active veteran!
    const cloneTry = importVeteranOrDescendant(s, {
      canonicalPersonId: 'pers_maren',
      mode: 'veteran_return',
      targetColonyId: 'col_gamma',
    });
    check(
      !cloneTry.ok && cloneTry.reason === 'veteran_already_active_elsewhere_or_here',
      'RF-306: Anti-cloning blocks importing an already active veteran'
    );

    // Timeline paradox guard on descendant
    const paradoxTry = importVeteranOrDescendant(s, {
      canonicalPersonId: 'pers_maren',
      mode: 'descendant_arrival',
      targetColonyId: 'col_gamma',
      descendantName: 'Lina Ashford',
      descendantBirthWorldDay: 200, // Only 100 days after parent's birth -> impossible!
    });
    check(
      !paradoxTry.ok && paradoxTry.reason === 'historical_timeline_paradox',
      'RF-306: Rejects historically impossible descendant birth date'
    );

    // Valid descendant inherits heirloom atomically (moving it from col_beta -> col_gamma)
    const descOk = importVeteranOrDescendant(s, {
      canonicalPersonId: 'pers_maren',
      mode: 'descendant_arrival',
      targetColonyId: 'col_gamma',
      descendantName: 'Lina Ashford',
      descendantBirthWorldDay: 1200,
      requestedHeirloomIds: ['heir_blade_01'],
    });
    check(
      descOk.ok && descOk.importedPersonId !== undefined,
      'RF-306: Historically valid descendant arrives and inherits heirloom'
    );
    const blade = ensureGeopoliticsLegacy17(s).lineageRegistry.heirlooms.find(
      (h) => h.assetId === 'heir_blade_01'
    )!;
    check(
      blade.currentColonyId === 'col_gamma' &&
        blade.ownerCanonicalPersonId === descOk.importedPersonId &&
        blade.transferHistory.length === 2,
      'RF-306: Heirloom has single canonical owner and full transfer ledger (zero duplication)'
    );

    // Anti-item-duplication: cannot re-import the same heirloom into col_gamma again
    const dupeBladeTry = importVeteranOrDescendant(s, {
      canonicalPersonId: 'pers_maren',
      mode: 'descendant_arrival',
      targetColonyId: 'col_gamma',
      descendantName: 'Taro Ashford',
      descendantBirthWorldDay: 1250,
      requestedHeirloomIds: ['heir_blade_01'],
    });
    check(!dupeBladeTry.ok, 'RF-306: Anti-item-duplication prevents cloning heirloom');
  }

  // ==========================================================================
  // 17. RF-311: Compound context outcome resolver
  // ==========================================================================
  {
    const s = makeSeededState('ContextCamp', 17717);
    const pawnId = s.pawns[0].id;

    const ideal = resolveCompoundActionOutcome(s, {
      actionKind: 'frontier_rescue',
      actorPawnId: pawnId,
      weather: 'clear',
      dependentCount: 0,
      apparelInsulation: 60,
      activeEventSeverity: 'none',
      allyRelationshipScore: 70,
    });
    const harshColdRags = resolveCompoundActionOutcome(s, {
      actionKind: 'frontier_rescue',
      actorPawnId: pawnId,
      weather: 'cold_snap',
      dependentCount: 2,
      apparelInsulation: 15,
      activeEventSeverity: 'major',
      allyRelationshipScore: -45,
    });
    const harshColdCoated = resolveCompoundActionOutcome(s, {
      actionKind: 'frontier_rescue',
      actorPawnId: pawnId,
      weather: 'cold_snap',
      dependentCount: 2,
      apparelInsulation: 85,
      activeEventSeverity: 'major',
      allyRelationshipScore: -45,
    });
    const heatwaveHeavyCoat = resolveCompoundActionOutcome(s, {
      actionKind: 'field_harvest',
      actorPawnId: pawnId,
      weather: 'heatwave',
      dependentCount: 0,
      apparelInsulation: 90,
      activeEventSeverity: 'none',
      allyRelationshipScore: 20,
    });

    check(
      ideal.outcomeTier === 'triumph' && harshColdRags.outcomeTier === 'setback',
      'RF-311: Identical action diverges cleanly from triumph to setback by context'
    );
    check(
      harshColdCoated.successScore > harshColdRags.successScore,
      'RF-311: Heavy insulated coat measurably offsets cold snap'
    );
    check(
      heatwaveHeavyCoat.causalFactors.find((f) => f.domain === 'apparel')!.impact < 0,
      'RF-311: Heavy coat causes negative overheating impact during heatwave'
    );
    checkEq(ideal.causalFactors.length, 5, 'RF-311: All 5 causal domains traced');
    const sumDelta = ideal.causalFactors.reduce((acc, f) => acc + f.impact, 0);
    checkEq(
      ideal.successScore,
      Math.max(0, Math.min(100, ideal.baseScore + sumDelta)),
      'RF-311: Causal factors sum transparently to exact successScore'
    );
  }

  // ==========================================================================
  // 18. RF-312: Controlled campaign-legacy challenge modifiers (zero free goods)
  // ==========================================================================
  {
    const s = makeSeededState('LegacyModCamp', 17718);
    const resSnapshot = JSON.stringify(s.resources);

    const derived = deriveLegacyModifiersFromArchive(s, [
      {
        colonyName: 'Old Talin',
        memoryTag: 'winter_oath_memory',
        summary: 'Kept the hearth lit for refugees in Year 2',
      },
      {
        colonyName: 'Salt Camp',
        memoryTag: 'broken_truce_shadow',
        summary: 'Walked away from the ridge parley',
      },
    ]);
    checkEq(derived.length, 2, 'RF-312: Derived 2 opt-in legacy modifiers from archive');
    check(
      derived.every((m) => m.freeStartingGoodsGranted === 0 && m.preservesInitialChoices),
      'RF-312: Derived legacy modifiers grant zero free starting goods and preserve initial choices'
    );

    // Opting out applies nothing
    const optOut = applySelectedLegacyModifiers(s, ['winter_oath_memory'], false);
    checkEq(optOut.appliedCount, 0, 'RF-312: Opt-out applies zero modifiers');

    // Opting in applies bounded challenge/diplomacy shifts with ZERO free goods
    const gwBefore = s.factions!.find((f) => f.id === 'outlander_union')!.goodwill;
    const optIn = applySelectedLegacyModifiers(s, ['winter_oath_memory'], true);
    check(
      optIn.appliedCount === 1 &&
        optIn.freeGoodsGranted === 0 &&
        optIn.initialChoicesPreserved &&
        optIn.totalHazardDelta > 0 &&
        s.factions!.find((f) => f.id === 'outlander_union')!.goodwill ===
          gwBefore + optIn.totalDiplomacyDelta,
      'RF-312: Opt-in applies bounded challenge & diplomacy shift'
    );
    checkEq(
      JSON.stringify(s.resources),
      resSnapshot,
      'RF-312: STRICT invariant — zero free starting goods added to resources'
    );
  }

  // ==========================================================================
  // 19. RF-317: RimFront original identity emphasis profiles
  // ==========================================================================
  {
    const s = makeSeededState('IdentityCamp', 17719);
    const artisan = selectIdentityEmphasisProfile(s, 'multi_gen_artisans');
    check(
      artisan.worldFocusWeights.craftMastery === 0.6 && artisan.objectives.length === 2,
      'RF-317: multi_gen_artisans emphasizes craft mastery'
    );
    const artProg = evaluateIdentityEmphasisProgress(s, {
      masterworkHeirlooms: 3,
      apprenticeLineages: 1,
    })!;
    check(
      artProg.completedCount === 1 && artProg.replayHooksUnlocked.length === 1,
      'RF-317: Progress tracks multi-gen artisan milestones and unlocks replay hooks'
    );

    const cityNet = selectIdentityEmphasisProfile(s, 'city_network');
    checkEq(cityNet.worldFocusWeights.interCityDiplomacy, 0.6, 'RF-317: city_network emphasizes inter-city diplomacy');
    const cityProg = evaluateIdentityEmphasisProgress(s, {
      alliedCities: 2,
      activeTradeCorridors: 2,
    })!;
    checkEq(cityProg.completionRatio, 1, 'RF-317: city_network completes all long-horizon objectives');

    const family = selectIdentityEmphasisProfile(s, 'frontier_family');
    checkEq(family.worldFocusWeights.householdContinuity, 0.6, 'RF-317: frontier_family emphasizes household continuity');
    check(family.epilogueReplayReasons.length >= 2, 'RF-317: frontier_family exposes distinct replay reasons');
  }

  // ==========================================================================
  // 20. Compact Save/Reload Serialization & Corrupt-Payload Safety
  // ==========================================================================
  {
    const s = makeSeededState('PersistCamp', 17720, 2);
    generatePreLandingWorldHistory(s, 5555, { biome: 'temperate', regionCount: 3 });
    recordHistoricalArc(s, {
      id: 'arc_save_1',
      kind: 'upstream_talin',
      title: 'Saved River Arc',
      involvedNames: ['Talin'],
      originRegion: 'North Reach',
    });
    registerRegionalCorridor(s, {
      corridorId: 'cor_save',
      name: 'Saved Highway',
      controllingFactionId: 'outlander_union',
    });
    selectIdentityEmphasisProfile(s, 'city_network');
    registerUnknownArtifact(s, {
      artifactKind: 'amber_chronolith',
      artifactName: 'Saved Chronolith',
      siteId: 'site_save',
    });

    const raw = serializeGeopoliticsLegacy17State(s);
    check(raw.length > 50 && raw.length < 15000, 'Serialization: Compact JSON size');
    const parsed = deserializeGeopoliticsLegacy17State(raw);
    check(
      parsed !== null &&
        parsed.version === 1 &&
        parsed.historicalArcs.length === 1 &&
        parsed.corridors.length === 1 &&
        parsed.identityEmphasis?.activeProfile === 'city_network',
      'Serialization: Standalone deserialize preserves full state'
    );

    // Corrupt-payload safety checks
    const corruptPayloads = [
      '',
      '   ',
      '{not valid json',
      'null',
      '[]',
      '"hello"',
      '42',
      JSON.stringify({ version: 2, serial: 1, lineageRegistry: { persons: [], heirlooms: [], obligations: [] } }),
      JSON.stringify({ version: 1, serial: -5, lineageRegistry: { persons: [], heirlooms: [], obligations: [] } }),
      JSON.stringify({ version: 1, serial: 'bad', lineageRegistry: { persons: [], heirlooms: [], obligations: [] } }),
      JSON.stringify({ version: 1, serial: 1 }), // missing lineageRegistry
      JSON.stringify({ version: 1, serial: 1, lineageRegistry: { persons: 'bad', heirlooms: [], obligations: [] } }),
    ];
    for (let i = 0; i < corruptPayloads.length; i++) {
      checkEq(
        deserializeGeopoliticsLegacy17State(corruptPayloads[i]),
        null,
        `Serialization: Corrupt payload #${i} safely returns null`
      );
    }

    // Partial valid payload with non-finite map values gets safely sanitized
    const partialValid = JSON.stringify({
      version: 1,
      serial: 3,
      lineageRegistry: { persons: [], heirlooms: [], obligations: [] },
      regionalScarcityOverrides: { good: 1.2, bad: 'NaN' },
      historicalArcs: 'corrupted_not_array',
    });
    const hydrated = deserializeGeopoliticsLegacy17State(partialValid);
    check(
      hydrated !== null &&
        Array.isArray(hydrated.historicalArcs) &&
        hydrated.regionalScarcityOverrides.good === 1.2 &&
        hydrated.regionalScarcityOverrides.bad === undefined,
      'Serialization: Partial/dirty valid payload sanitized defensively'
    );

    // Full GameState storage round-trip via saveCopy / loadSaveSlot
    const reloaded = roundTripSave(s);
    const modAfter = ensureGeopoliticsLegacy17(reloaded);
    checkEq(modAfter.historicalArcs[0]?.id, 'arc_save_1', 'Full Save/Reload: Historical arc preserved');
    checkEq(modAfter.corridors[0]?.corridorId, 'cor_save', 'Full Save/Reload: Corridor preserved');
    checkEq(
      modAfter.identityEmphasis?.activeProfile,
      'city_network',
      'Full Save/Reload: Identity emphasis preserved'
    );
    check(modAfter.preLandingHistory !== null, 'Full Save/Reload: Pre-landing world history preserved');

    // Explicit restore onto fresh colony state
    const freshTarget = makeSeededState('RestoreCamp', 17721);
    check(!restoreGeopoliticsLegacy17State(freshTarget, '{bad'), 'Restore: Rejects corrupt payload');
    check(restoreGeopoliticsLegacy17State(freshTarget, raw), 'Restore: Hydrates clean payload');
    checkEq(
      ensureGeopoliticsLegacy17(freshTarget).anomalies[0]?.artifactName,
      'Saved Chronolith',
      'Restore: Anomaly state restored cleanly'
    );
  }

  return {
    assertions,
    detail:
      'All 20 1.7.0 Geopolitics, History, Guests, Anomaly & Campaign Legacy RFs (RF-095, RF-134, RF-219, RF-221, RF-234, RF-237, RF-238, RF-243, RF-244, RF-257, RF-258, RF-262, RF-267, RF-271, RF-277, RF-281, RF-306, RF-311, RF-312, RF-317) + corrupt-safe compact save/reload serialization',
  };
}
