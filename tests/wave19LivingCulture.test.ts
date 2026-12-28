import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  DEFAULT_CIVIC_AUTHORITY,
  MAX_HEARING_HISTORY,
  PUBLIC_HEARING_COOLDOWN_DAYS,
  adjustPatronSilver,
  buildCultureAndHearingsSummary,
  computeColonyReserveFloor,
  conductApprenticeshipLesson,
  convenePublicHearing,
  deserializeCivicPolitics16,
  findActivePublicHearingCase,
  getCivicPolitics16State,
  getPatronSilver,
  openPrivateEnterprise,
  produceEnterpriseStock,
  restockEnterpriseFromSurplus,
  serveEnterprisePatron,
  startApprenticeship,
  stepCulturalTraditionsAndHearings,
  triggerColonyFestival,
  type PublicHearingRuling,
} from '../src/game/social/civicPolitics16';
import {
  adjustRelation,
  applyPawnStress,
  getPawnPsychology,
  getRelation,
} from '../src/game/social/social';
import {
  COLONY_TRADITION_CATALOG,
  COLONY_TRADITION_IDS,
  MAX_COLONY_TRADITIONS,
  adoptColonyTradition,
  checkColonyTraditionUnlock,
  configureColonistProfile,
  deserializeSocietyLegacy16,
  getActiveColonyTraditions,
  getColonyTraditionModifiers,
  originateOpinionClaim,
  registerHousehold,
  type ColonyTraditionId,
} from '../src/game/social/societyLegacy16';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeColony(seed = 19012026): GameState {
  return runWithClock({ rng: seed, sequence: 99000, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthspire',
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
  opts: { age?: number; cooking?: number; construction?: number; x?: number; y?: number } = {}
): Pawn {
  const used = new Set(s.pawns.map((p) => p.name));
  const pawn = createColonist(opts.x ?? 25, opts.y ?? 25, s.pawns.length, 'pistol', used);
  pawn.id = id;
  pawn.name = name;
  pawn.faction = 'colony';
  pawn.age = opts.age ?? 28;
  pawn.isYouth = pawn.age < 18;
  pawn.trait = 'Social';
  pawn.traitDesc = 'Frontier settler.';
  pawn.mood = 72;
  pawn.joy = 60;
  pawn.social = 60;
  pawn.food = 85;
  pawn.rest = 85;
  pawn.bleeding = 0;
  pawn.downed = false;
  pawn.skills = {
    shooting: 6,
    melee: 5,
    construction: opts.construction ?? 6,
    mining: 5,
    growing: 5,
    cooking: opts.cooking ?? 6,
    medical: 5,
    intellectual: 5,
  };
  s.pawns.push(pawn);
  return pawn;
}

function placeStructure(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const maxHp = STRUCTURES[type].maxHp;
  s.tiles[y][x].terrain = 'grass';
  s.tiles[y][x].natural = 'none';
  s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  s.tiles[y][x].blueprint = null;
  s.tiles[y][x].fire = 0;
  markGridDirty(s);
}

function computeTotalSystemSilver(s: GameState, pawnIds: string[]): number {
  const store = getCivicPolitics16State(s);
  const treasury = Math.floor(s.resources.silver ?? 0);
  let patronTotal = 0;
  for (const id of pawnIds) {
    patronTotal += getPatronSilver(s, id);
  }
  let enterpriseTotal = 0;
  for (const ent of store.enterprises) {
    enterpriseTotal += ent.privateSilver;
  }
  return treasury + patronTotal + enterpriseTotal;
}

const RAW_INTERNAL_TOKENS = [
  'frontier_hospitality',
  'iron_guild_oath',
  'hearth_storytellers',
  'vigilant_militia',
  'forgive_and_reconcile',
  'fine_and_restitution',
  'public_censure',
  'debt_dispute',
  'rumor_dispute',
  'camp_tension',
  'tavern_bar',
  'hearth_cafe',
];

function assertNoRawTokens(text: string, pawnIds: string[], context: string): void {
  for (const token of RAW_INTERNAL_TOKENS) {
    if (text.includes(token)) {
      throw new Error(`[wave19LivingCulture] Raw internal token "${token}" leaked in ${context}: "${text}"`);
    }
  }
  for (const pid of pawnIds) {
    if (pid.length >= 4 && text.includes(pid)) {
      throw new Error(`[wave19LivingCulture] Raw pawn ID "${pid}" leaked in ${context}: "${text}"`);
    }
  }
}

export function runWave19LivingCultureTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave19LivingCulture] ${msg}`);
    assertions += 1;
  };

  localStorage.clear();

  // =========================================================================
  // 1. All 4 Colony Cultural Traditions: Milestones, Modifiers & Max-2 Guard
  // =========================================================================
  {
    const s = makeColony(190101);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const pawnIds = crew.map((p) => p.id);

    // Catalog completeness & crisp English check
    check(COLONY_TRADITION_IDS.length === 4, 'Expected exactly 4 colony traditions in catalog');
    for (const id of COLONY_TRADITION_IDS) {
      const def = COLONY_TRADITION_CATALOG[id];
      check(Boolean(def && def.label && def.motto && def.upside && def.tradeoff && def.unlockRequirement), `Tradition ${id} must define full metadata`);
      assertNoRawTokens(`${def.label} ${def.motto} ${def.upside} ${def.tradeoff} ${def.unlockRequirement}`, pawnIds, `catalog.${id}`);
    }

    // Pristine state: pure read-only peek never allocates societyLegacy16
    check(getActiveColonyTraditions(s).length === 0, 'Fresh colony should have 0 active traditions');
    const baseMods = getColonyTraditionModifiers(s);
    check(
      baseMods.visitorAttractionMult === 1 &&
        baseMods.craftQualityBonus === 0 &&
        baseMods.craftSpeedMult === 1 &&
        baseMods.mentoringSpeedMult === 1 &&
        baseMods.combatReadinessMult === 1 &&
        baseMods.dailyStressDelta === 0,
      'Fresh colony tradition modifiers must all be neutral'
    );
    check(
      (s as GameState & { societyLegacy16?: unknown }).societyLegacy16 === undefined,
      'Reading traditions/modifiers on fresh state must not allocate societyLegacy16'
    );

    // All 4 traditions locked on fresh Day 1 state (milestone_not_met)
    for (const id of COLONY_TRADITION_IDS) {
      const status = checkColonyTraditionUnlock(s, id);
      check(!status.unlocked && !status.canAdopt, `Fresh colony must start with ${id} locked`);
      const attempt = adoptColonyTradition(s, id);
      check(!attempt.ok && attempt.reason === 'milestone_not_met', `Adopting locked ${id} must fail with milestone_not_met`);
    }

    // Invalid tradition ID guard
    const invalidRes = adoptColonyTradition(s, 'fake_tradition' as ColonyTraditionId);
    check(!invalidRes.ok && invalidRes.reason === 'invalid_tradition', 'Invalid tradition ID must be rejected');

    // Unlock #1: frontier_hospitality via Tavern structure + verify reserve floor tradeoff
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    const floorBefore = computeColonyReserveFloor(s).meal;
    placeStructure(s, cx, cy, 'tavern_bar');
    check(checkColonyTraditionUnlock(s, 'frontier_hospitality').unlocked, 'Tavern must unlock frontier_hospitality');
    const adoptHosp = adoptColonyTradition(s, 'frontier_hospitality');
    check(adoptHosp.ok && adoptHosp.activeTraditions.length === 1, 'frontier_hospitality adoption should succeed');
    check(
      adoptHosp.modifiers.visitorAttractionMult === 1.15 &&
        adoptHosp.modifiers.hearthMoodBonus === 4 &&
        adoptHosp.modifiers.extraMealReservePerColonist === 1 &&
        adoptHosp.modifiers.workPaceMult === 0.96,
      'frontier_hospitality must apply real upside + meal reserve / work pace tradeoff'
    );
    const floorAfter = computeColonyReserveFloor(s).meal;
    check(floorAfter === floorBefore + crew.length, 'frontier_hospitality must raise meal reserve floor by +1 per colonist');

    // Duplicate adoption guard
    const dupAdopt = adoptColonyTradition(s, 'frontier_hospitality');
    check(!dupAdopt.ok && dupAdopt.reason === 'already_adopted', 'Duplicate tradition adoption must fail');

    // Unlock #2: iron_guild_oath via Forge structure -> adopt 2nd tradition
    placeStructure(s, cx + 2, cy, 'forge');
    check(checkColonyTraditionUnlock(s, 'iron_guild_oath').unlocked, 'Forge must unlock iron_guild_oath');
    const adoptGuild = adoptColonyTradition(s, 'iron_guild_oath');
    check(adoptGuild.ok && adoptGuild.activeTraditions.length === 2, 'iron_guild_oath should be adopted as 2nd tradition');
    check(
      adoptGuild.modifiers.craftQualityBonus === 0.08 &&
        adoptGuild.modifiers.craftSpeedMult === 0.92 &&
        adoptGuild.modifiers.structureDurabilityBonus === 0.06 &&
        adoptGuild.modifiers.tradePriceMult === 1.05,
      'iron_guild_oath must apply real craft quality upside and craft speed/trade markup tradeoff'
    );

    // Unlock #3: vigilant_militia via raid survival -> MUST be blocked by max-2 limit!
    s.raidsDefeated = 1;
    check(checkColonyTraditionUnlock(s, 'vigilant_militia').unlocked, 'Surviving a raid must unlock vigilant_militia');
    check(!checkColonyTraditionUnlock(s, 'vigilant_militia').canAdopt, 'canAdopt must be false once 2 traditions are active');
    const adoptThird = adoptColonyTradition(s, 'vigilant_militia');
    check(
      !adoptThird.ok && adoptThird.reason === 'max_traditions_reached' && getActiveColonyTraditions(s).length === 2,
      `Adopting a 3rd tradition must fail with max_traditions_reached (limit ${MAX_COLONY_TRADITIONS})`
    );
  }

  // Test the other two traditions (hearth_storytellers + vigilant_militia) on a second colony
  {
    const s = makeColony(190102);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    crew[0].skills.construction = 10;
    crew[0].age = 35;
    crew[1].skills.construction = 3;
    crew[1].age = 22;

    // Baseline apprenticeship XP without hearth_storytellers
    const bond = startApprenticeship(s, crew[0].id, crew[1].id, 'construction');
    check(bond.ok && Boolean(bond.bond), 'Apprenticeship should start cleanly');
    const levelPreBefore = crew[1].skills.construction;
    const lessonBefore = conductApprenticeshipLesson(s, bond.bond!.id, 1);
    check(lessonBefore.ok, 'Baseline lesson should succeed');
    const xpBefore = (crew[1].skills.construction - levelPreBefore) * 100 + bond.bond!.xpAccumulated;

    // Apprenticeship unlocks hearth_storytellers
    check(checkColonyTraditionUnlock(s, 'hearth_storytellers').unlocked, 'Apprenticeship must unlock hearth_storytellers');
    const adoptStory = adoptColonyTradition(s, 'hearth_storytellers');
    check(
      adoptStory.ok &&
        adoptStory.modifiers.mentoringSpeedMult === 1.15 &&
        adoptStory.modifiers.stressReliefBonus === 5 &&
        adoptStory.modifiers.bondGainBonus === 3 &&
        adoptStory.modifiers.workPaceMult === 0.95,
      'hearth_storytellers must apply mentoring/stress/bond upsides and work pace tradeoff'
    );

    // Next lesson benefits from +15% mentoring speed
    bond.bond!.xpAccumulated = 0;
    const levelPreAfter = crew[1].skills.construction;
    const lessonAfter = conductApprenticeshipLesson(s, bond.bond!.id, 1);
    const xpAfter = (crew[1].skills.construction - levelPreAfter) * 100 + bond.bond!.xpAccumulated;
    check(lessonAfter.ok && xpAfter > xpBefore, `hearth_storytellers must boost apprenticeship XP gain (${xpBefore} -> ${xpAfter})`);

    // Festival also reflects Hearth Storytellers stress relief bonus & unlocks frontier_hospitality
    s.day = 3;
    s.resources.meal = 40;
    const festRes = triggerColonyFestival(s, 'harvest_feast');
    check(festRes.ok && Boolean(festRes.festival), 'Festival should succeed with surplus meals');
    check(
      checkColonyTraditionUnlock(s, 'frontier_hospitality').unlocked,
      'Hosting a colony festival must unlock frontier_hospitality even without a Tavern'
    );

    // Unlock & adopt vigilant_militia via raid survival
    s.stats.raidersDefeated = 2;
    const adoptMilitia = adoptColonyTradition(s, 'vigilant_militia');
    check(
      adoptMilitia.ok &&
        adoptMilitia.modifiers.combatReadinessMult === 1.1 &&
        adoptMilitia.modifiers.raidSurpriseReduction === 0.08 &&
        adoptMilitia.modifiers.civicOrderBonus === 4 &&
        adoptMilitia.modifiers.dailyStressDelta === 4 &&
        adoptMilitia.modifiers.visitorAttractionMult === 0.9,
      'vigilant_militia must apply combat/order upsides and watch stress/outsider tradeoffs'
    );

    // Daily step applies Vigilant Militia watch stress strictly once per day
    s.day = 5;
    const stressPre = getPawnPsychology(crew[0]).stress;
    const step1 = stepCulturalTraditionsAndHearings(s);
    const stressPost1 = getPawnPsychology(crew[0]).stress;
    const step2 = stepCulturalTraditionsAndHearings(s);
    const stressPost2 = getPawnPsychology(crew[0]).stress;
    check(!step1.skipped && stressPost1 > stressPre, 'Vigilant Militia daily watch stress must apply on daily step');
    check(step2.skipped && stressPost2 === stressPost1, 'Daily culture step must be idempotent within the same day');
  }

  // =========================================================================
  // 2. Public Hearth Assemblies & Dispute Hearings (All 3 Rulings + Conservation)
  // =========================================================================
  {
    const s = makeColony(190201);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    crew[0].name = 'Mira Vance';
    crew[0].age = 32;
    crew[0].isYouth = false;
    crew[0].skills.cooking = 10;
    crew[1].name = 'Bram Mercer';
    crew[1].age = 29;
    crew[1].isYouth = false;
    crew[2].name = 'Tessa Lin';
    crew[2].age = 27;
    crew[2].isYouth = false;
    const extra = addColonist(s, 'col_witness_1', 'Orin Hale', { age: 31 });
    const allPawnIds = [...crew.map((p) => p.id), extra.id];

    s.mayorId = crew[2].id;
    s.day = 6;
    s.resources.silver = 80;
    s.resources.meal = 35;
    s.resources.raw_food = 35;
    s.resources.wood = 80;

    // Negative guards on calm colony
    check(findActivePublicHearingCase(s) === null, 'Calm colony should have no pending hearing dispute');
    const calmRes = convenePublicHearing(s, 'forgive_and_reconcile');
    check(!calmRes.ok && calmRes.reason === 'no_active_dispute', 'Hearing without active dispute must fail with no_active_dispute');
    const badRuling = convenePublicHearing(s, 'exile_now' as PublicHearingRuling);
    check(!badRuling.ok && badRuling.reason === 'invalid_ruling', 'Invalid hearing ruling must be rejected');
    const badSubject = convenePublicHearing(s, 'forgive_and_reconcile', 'ghost_pawn_99');
    check(!badSubject.ok && badSubject.reason === 'invalid_subject', 'Unknown subject pawn must fail with invalid_subject');

    // Place Tavern & open private enterprise for debt/venue realism
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    placeStructure(s, cx, cy, 'tavern_bar');
    const entRes = openPrivateEnterprise(s, {
      proprietorId: crew[0].id,
      name: "Mira's Lantern Tavern",
      kind: 'tavern',
      venueType: 'tavern_bar',
      location: { x: cx, y: cy },
      startingSilver: 20,
    });
    check(entRes.ok && Boolean(entRes.enterprise), 'Tavern enterprise should open');
    const restock = restockEnterpriseFromSurplus(s, entRes.enterprise!.id, { raw_food: 2, wood: 2 });
    check(restock.ok, 'Enterprise restock should succeed');
    const brewed = produceEnterpriseStock(s, entRes.enterprise!.id, 'spiced_brew', 1);
    check(brewed.ok, 'Enterprise brew should succeed');

    // --- Ruling A: forgive_and_reconcile on active rumor + camp tension ---
    originateOpinionClaim(s, {
      originActorId: crew[1].id,
      targetId: crew[0].id,
      topic: 'ration_share',
      claimText: 'Mira keeps the best stew for herself.',
      valence: -35,
      evidenceStrength: 30,
    });
    adjustRelation(s, crew[1].id, crew[0].id, -18, true);
    applyPawnStress(s, crew[1], 36, 'Camp argument');

    const opBeforeForgive = getRelation(s, crew[1].id, crew[0].id).opinion;
    const stressBeforeForgive = getPawnPsychology(crew[1]).stress;
    const silverBeforeForgive = computeTotalSystemSilver(s, allPawnIds);

    const forgiveRes = convenePublicHearing(s, 'forgive_and_reconcile', crew[1].id);
    check(forgiveRes.ok && Boolean(forgiveRes.hearing), `forgive_and_reconcile should succeed: ${forgiveRes.reason}`);
    check(forgiveRes.hearing!.ruling === 'forgive_and_reconcile', 'Hearing ruling recorded accurately');
    check(forgiveRes.hearing!.disputeKind === 'rumor_dispute', 'Should prioritize active negative rumor dispute');
    check(forgiveRes.hearing!.civicAuthorityDelta === -4, 'forgive_and_reconcile must apply -4 civic authority dip');
    check(forgiveRes.civicAuthority === DEFAULT_CIVIC_AUTHORITY - 4, 'Civic authority must drop from 60 to 56');
    check(getRelation(s, crew[1].id, crew[0].id).opinion > opBeforeForgive, 'forgive_and_reconcile must heal relationship opinion');
    check(getPawnPsychology(crew[1]).stress < stressBeforeForgive, 'forgive_and_reconcile must reduce stress');
    check(forgiveRes.hearing!.silverTransferred === 0, 'forgive_and_reconcile transfers 0 silver');
    check(
      computeTotalSystemSilver(s, allPawnIds) === silverBeforeForgive,
      'forgive_and_reconcile must preserve strict silver conservation'
    );
    assertNoRawTokens(forgiveRes.hearing!.narrative, allPawnIds, 'forgive_and_reconcile.narrative');

    // --- 4-day cooldown enforcement ---
    adjustRelation(s, crew[1].id, crew[0].id, -20, true);
    s.day = 8; // only 2 days elapsed (< 4)
    const coolRes = convenePublicHearing(s, 'public_censure', crew[1].id);
    check(
      !coolRes.ok && coolRes.reason === 'hearing_cooldown' && coolRes.cooldownRemainingDays === 2,
      `Expected 2-day cooldown remaining on Day 8, got reason=${coolRes.reason}, rem=${coolRes.cooldownRemainingDays}`
    );

    // --- Ruling B: fine_and_restitution on unpaid tavern debt + STRICT ZERO-SUM SILVER ---
    s.day = 10; // exactly 4 days after Day 6 -> off cooldown!
    // Open a real tavern tab while proprietor trusts patron, then fund patron's purse for restitution hearing
    adjustRelation(s, crew[0].id, crew[1].id, 30, true);
    const tabSale = serveEnterprisePatron(s, entRes.enterprise!.id, crew[1].id, 'spiced_brew', { allowTab: true });
    check(tabSale.ok && Boolean(tabSale.debt), `Patron should accrue real open tavern tab: ${tabSale.reason}`);
    // Fund Bram's personal purse with real silver so fine transfers from his purse -> tavern enterprise
    adjustPatronSilver(s, crew[1].id, 15);
    const silverBeforeFine = computeTotalSystemSilver(s, allPawnIds);
    const bramPurseBefore = getPatronSilver(s, crew[1].id);
    const entSilverBefore = entRes.enterprise!.privateSilver;
    const authorityBeforeFine = forgiveRes.civicAuthority;
    const bramOpBeforeFine = getRelation(s, crew[1].id, crew[0].id).opinion;

    const fineRes = convenePublicHearing(s, 'fine_and_restitution', crew[1].id);
    const silverAfterFine = computeTotalSystemSilver(s, allPawnIds);
    check(fineRes.ok && Boolean(fineRes.hearing), `fine_and_restitution should succeed on Day 10: ${fineRes.reason}`);
    check(fineRes.hearing!.disputeKind === 'debt_dispute', 'Should target open patronage debt');
    check(fineRes.hearing!.silverTransferred > 0, 'fine_and_restitution should transfer real silver from offender purse');
    check(
      silverAfterFine === silverBeforeFine,
      `STRICT ZERO-SUM SILVER VIOLATED on fine_and_restitution: before=${silverBeforeFine}, after=${silverAfterFine}`
    );
    check(
      getPatronSilver(s, crew[1].id) === bramPurseBefore - fineRes.hearing!.silverTransferred,
      'Offender purse must decrease by exact transferred silver'
    );
    check(
      entRes.enterprise!.privateSilver === entSilverBefore + fineRes.hearing!.silverTransferred,
      'Creditor tavern enterprise must receive exact transferred silver'
    );
    check(fineRes.civicAuthority > authorityBeforeFine, 'fine_and_restitution must restore civic authority');
    check(getRelation(s, crew[1].id, crew[0].id).opinion < bramOpBeforeFine, 'Fined pawn should feel modest resentment');
    check(
      Boolean(crew[1].memories?.some((m) => m.eventId === fineRes.hearing!.id)),
      'Fined pawn should record a real memory of the restitution ruling'
    );
    assertNoRawTokens(fineRes.hearing!.narrative, allPawnIds, 'fine_and_restitution.narrative');

    // Also test fine_and_restitution when offender AND colony treasury have 0 silver -> 0 minted!
    const zeroSilverState = makeColony(190202);
    const zCrew = zeroSilverState.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    zeroSilverState.resources.silver = 0;
    adjustRelation(zeroSilverState, zCrew[0].id, zCrew[1].id, -22, true);
    const zTotalBefore = computeTotalSystemSilver(zeroSilverState, zCrew.map((p) => p.id));
    const zFine = convenePublicHearing(zeroSilverState, 'fine_and_restitution', zCrew[0].id);
    const zTotalAfter = computeTotalSystemSilver(zeroSilverState, zCrew.map((p) => p.id));
    check(zFine.ok && zFine.hearing!.silverTransferred === 0, 'Broke colony fine must transfer 0 silver');
    check(zTotalBefore === 0 && zTotalAfter === 0, 'Zero-silver colony must NEVER mint silver during fine_and_restitution');

    // --- Ruling C: public_censure -> authority + witness trust + censured mood/opinion/memory ---
    s.day = 14; // +4 days cooldown elapsed
    registerHousehold(s, {
      householdId: 'hh_witness',
      name: 'Hale Hearth',
      origin: 'founders',
      memberIds: [extra.id],
    });
    configureColonistProfile(s, extra.id, { loyaltyToLeader: 20 });
    adjustRelation(s, crew[1].id, crew[0].id, -25, true);

    const moodBeforeCensure = crew[1].mood;
    const opBeforeCensure = getRelation(s, crew[1].id, crew[2].id).opinion;
    const witnessTrustBefore = getRelation(s, extra.id, crew[2].id).opinion;
    const authorityBeforeCensure = fineRes.civicAuthority;
    const silverBeforeCensure = computeTotalSystemSilver(s, allPawnIds);

    const censureRes = convenePublicHearing(s, 'public_censure', crew[1].id);
    check(censureRes.ok && Boolean(censureRes.hearing), `public_censure should succeed on Day 14: ${censureRes.reason}`);
    check(censureRes.civicAuthority > authorityBeforeCensure, 'public_censure must boost civic order');
    check(
      getRelation(s, extra.id, crew[2].id).opinion > witnessTrustBefore,
      'public_censure must boost witnesses trust toward leadership'
    );
    check(crew[1].mood < moodBeforeCensure, 'public_censure must lower censured pawn mood');
    check(getRelation(s, crew[1].id, crew[2].id).opinion < opBeforeCensure, 'public_censure must cause opinion penalty on censured pawn');
    check(
      Boolean(
        crew[1].memories?.some(
          (m) => m.eventId === censureRes.hearing!.id && m.moodDelta < 0 && m.summary.includes('Publicly censured')
        )
      ),
      'public_censure must record a real memory on the censured pawn'
    );
    check(
      computeTotalSystemSilver(s, allPawnIds) === silverBeforeCensure,
      'public_censure must preserve strict silver conservation'
    );
    assertNoRawTokens(censureRes.hearing!.narrative, allPawnIds, 'public_censure.narrative');

    // --- Bounded hearingHistory <= 6 ---
    for (let i = 0; i < 6; i++) {
      s.day += PUBLIC_HEARING_COOLDOWN_DAYS;
      adjustRelation(s, crew[1].id, crew[0].id, -25, true);
      const r = convenePublicHearing(s, i % 2 === 0 ? 'forgive_and_reconcile' : 'public_censure', crew[1].id);
      check(r.ok, `Repeated hearing #${i + 1} should succeed after 4-day cooldown`);
    }
    const store = getCivicPolitics16State(s);
    check(
      (store.hearingHistory?.length ?? 0) === MAX_HEARING_HISTORY,
      `hearingHistory must stay strictly bounded <= ${MAX_HEARING_HISTORY}, got ${store.hearingHistory?.length}`
    );

    // Unlock and adopt 2 traditions on this state, then verify full save round-trip < 120 KB
    s.raidsDefeated = 1;
    check(adoptColonyTradition(s, 'frontier_hospitality').ok, 'Adopt frontier_hospitality before save');
    check(adoptColonyTradition(s, 'vigilant_militia').ok, 'Adopt vigilant_militia before save');

    const saved = saveNewColony(s);
    check(saved.ok && Boolean(s.colonyId), `saveNewColony should succeed: ${saved.error ?? ''}`);
    const exportedJson = exportSaveJson(s.colonyId!);
    check(Boolean(exportedJson), 'Exported save JSON must exist');
    const saveBytes = new TextEncoder().encode(exportedJson!).length;
    const saveKb = saveBytes / 1024;
    check(saveKb < 120, `Save payload must remain strictly < 120 KB, got ${saveKb.toFixed(1)} KB`);

    deleteSaveSlot(s.colonyId!);
    const imported = importSaveJson(exportedJson!);
    check(imported.ok && Boolean(imported.colonyId), `importSaveJson failed: ${imported.error}`);
    const reloaded = loadSaveSlot(imported.colonyId!);
    check(Boolean(reloaded), 'Reloaded colony must exist');

    const reloadedTraditions = getActiveColonyTraditions(reloaded!);
    check(
      reloadedTraditions.length === 2 &&
        reloadedTraditions[0] === 'frontier_hospitality' &&
        reloadedTraditions[1] === 'vigilant_militia',
      `Reloaded traditions mismatch: ${reloadedTraditions.join(',')}`
    );
    const reloadedCivic = getCivicPolitics16State(reloaded!);
    check(
      reloadedCivic.hearingHistory?.length === MAX_HEARING_HISTORY &&
        reloadedCivic.civicAuthority === store.civicAuthority &&
        reloadedCivic.lastHearingDay === store.lastHearingDay,
      'Reloaded hearingHistory, civicAuthority, and lastHearingDay must match saved state'
    );

    if (imported.colonyId) deleteSaveSlot(imported.colonyId);
  }

  // =========================================================================
  // 3. Pure Read-Only buildCultureAndHearingsSummary & Corrupt Deserialization
  // =========================================================================
  {
    // Fresh Day 1 state: MUST remain 100% pure read-only (zero mutation/allocation)
    const fresh = makeColony(190301);
    const freshPawnIds = fresh.pawns.map((p) => p.id);
    const snapshotBefore = JSON.stringify(fresh);
    const freshSummary = buildCultureAndHearingsSummary(fresh);
    const snapshotAfter = JSON.stringify(fresh);

    check(snapshotBefore === snapshotAfter, 'buildCultureAndHearingsSummary must NEVER mutate fresh GameState');
    check(freshSummary.activeTraditions.length === 0, 'Fresh summary has 0 active traditions');
    check(freshSummary.traditions.length === 4, 'Fresh summary lists all 4 traditions');
    check(freshSummary.traditionSlotsRemaining === MAX_COLONY_TRADITIONS, 'Fresh summary has 2 tradition slots remaining');
    check(freshSummary.pendingHearing === null && !freshSummary.hearingReady, 'Fresh summary has no pending hearing');
    check(freshSummary.recentHearings.length === 0, 'Fresh summary has 0 recent hearings');
    assertNoRawTokens(freshSummary.briefing, freshPawnIds, 'freshSummary.briefing');
    for (const t of freshSummary.traditions) {
      assertNoRawTokens(
        `${t.label} ${t.motto} ${t.statusLabel} ${t.unlockRequirement} ${t.unlockDetail} ${t.upside} ${t.tradeoff}`,
        freshPawnIds,
        `freshSummary.traditions.${t.id}`
      );
    }

    // Quiet colony daily step must NOT allocate civicPolitics16
    const calmStep = stepCulturalTraditionsAndHearings(fresh);
    check(
      calmStep.reason === 'calm_no_alloc' &&
        (fresh as GameState & { civicPolitics16?: unknown }).civicPolitics16 === undefined,
      'stepCulturalTraditionsAndHearings on calm colony must avoid allocating civicPolitics16'
    );

    // Mid-game state with active tradition, ready tradition, pending hearing, and past hearing
    const mid = makeColony(190302);
    const mCrew = mid.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const midPawnIds = mCrew.map((p) => p.id);
    const cx = Math.floor(mid.width / 2);
    const cy = Math.floor(mid.height / 2);
    placeStructure(mid, cx, cy, 'tavern_bar');
    placeStructure(mid, cx + 2, cy, 'forge');
    check(adoptColonyTradition(mid, 'frontier_hospitality').ok, 'Mid-game adopt frontier_hospitality');

    mid.day = 5;
    adjustRelation(mid, mCrew[0].id, mCrew[1].id, -20, true);
    const stepMid = stepCulturalTraditionsAndHearings(mid);
    check(
      stepMid.readyTraditions.includes('iron_guild_oath') &&
        stepMid.newlyUnlockedTraditions.includes('iron_guild_oath') &&
        Boolean(stepMid.hearingOpportunity) &&
        stepMid.announcementsEmitted >= 1,
      'stepCulturalTraditionsAndHearings should surface newly unlocked tradition & hearing opportunity'
    );

    const firstHearing = convenePublicHearing(mid, 'forgive_and_reconcile', mCrew[0].id);
    check(firstHearing.ok, 'Mid-game hearing should succeed');

    // Create a fresh dispute while cooldown is active, then verify pure mid-game summary
    mid.day = 7;
    adjustRelation(mid, mCrew[0].id, mCrew[1].id, -25, true);
    const midSnapshotBefore = JSON.stringify(mid);
    const midSummary = buildCultureAndHearingsSummary(mid);
    const midSnapshotAfter = JSON.stringify(mid);

    check(midSnapshotBefore === midSnapshotAfter, 'buildCultureAndHearingsSummary must NEVER mutate mid-game state');
    check(midSummary.activeTraditions.length === 1 && midSummary.traditionSlotsRemaining === 1, 'Mid summary reflects 1/2 traditions');
    check(midSummary.readyToAdoptCount === 1, 'Mid summary detects 1 ready tradition (Iron Guild Oath)');
    check(midSummary.hearingCooldownRemainingDays === 2 && !midSummary.hearingReady, 'Mid summary reports 2d cooldown');
    check(Boolean(midSummary.pendingHearing), 'Mid summary reports pending camp tension hearing');
    check(midSummary.recentHearings.length === 1, 'Mid summary reports 1 recent hearing');

    assertNoRawTokens(midSummary.briefing, midPawnIds, 'midSummary.briefing');
    assertNoRawTokens(
      `${midSummary.pendingHearing!.disputeLabel} ${midSummary.pendingHearing!.headline} ${midSummary.pendingHearing!.detail}`,
      midPawnIds,
      'midSummary.pendingHearing'
    );
    assertNoRawTokens(
      `${midSummary.recentHearings[0].rulingLabel} ${midSummary.recentHearings[0].narrative}`,
      midPawnIds,
      'midSummary.recentHearings[0]'
    );

    // Corrupt-safe deserialization checks for both modules
    const sanitizedSoc = deserializeSocietyLegacy16({
      version: 1,
      serial: 5,
      colonyTraditions: [
        'bogus_tradition',
        123,
        'frontier_hospitality',
        'frontier_hospitality',
        'iron_guild_oath',
        'vigilant_militia',
      ],
    });
    check(
      Array.isArray(sanitizedSoc.colonyTraditions) &&
        sanitizedSoc.colonyTraditions.length === 2 &&
        sanitizedSoc.colonyTraditions[0] === 'frontier_hospitality' &&
        sanitizedSoc.colonyTraditions[1] === 'iron_guild_oath',
      `Corrupt colonyTraditions must sanitize to <= 2 unique valid IDs, got ${JSON.stringify(sanitizedSoc.colonyTraditions)}`
    );

    const corruptHearings = Array.from({ length: 10 }, (_, idx) => ({
      id: `hear_${idx + 1}`,
      day: idx + 1,
      ruling: idx % 2 === 0 ? 'public_censure' : 'forgive_and_reconcile',
      disputeKind: 'camp_tension',
      subjectPawnId: 'p1',
      subjectName: 'Mira',
      venueLabel: 'Lantern Tavern',
      silverTransferred: 0,
      civicAuthorityDelta: 8,
      civicAuthorityAfter: 68,
      opinionDelta: -10,
      stressDelta: 10,
      witnessCount: 3,
      narrative: 'Hearth assembly settled the dispute.',
    }));
    const sanitizedCiv = deserializeCivicPolitics16({
      version: 1,
      serial: 20,
      civicAuthority: 999,
      lastHearingDay: 12,
      hearingHistory: [
        { id: 'bad_1', ruling: 'not_real', disputeKind: 'camp_tension', subjectPawnId: 'p1' },
        ...corruptHearings,
      ],
      readyTraditionNotified: ['bogus', 'iron_guild_oath', 'iron_guild_oath', 'vigilant_militia'],
    });
    check(sanitizedCiv.civicAuthority === 100, 'civicAuthority must clamp to [0, 100] on deserialize');
    check(
      sanitizedCiv.hearingHistory?.length === MAX_HEARING_HISTORY &&
        sanitizedCiv.hearingHistory[0].id === 'hear_5' &&
        sanitizedCiv.hearingHistory[5].id === 'hear_10',
      `Corrupt hearingHistory must filter invalid records & keep last ${MAX_HEARING_HISTORY}`
    );
    check(
      sanitizedCiv.readyTraditionNotified?.length === 2,
      'readyTraditionNotified must deduplicate and filter invalid IDs'
    );
  }

  return {
    assertions,
    detail:
      '4 cultural traditions (milestones, tradeoffs, max-2), 3 hearth hearing rulings (zero-sum silver, 4d cooldown, <= 6 history), pure summary & corrupt-safe <120KB save',
  };
}
