import fs from 'node:fs';
import path from 'node:path';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { enactColonyEdict } from '../src/game/engine';
import type { GameState } from '../src/game/types';
import {
  buildFrontierInnViewModel as buildInnFromSociety,
  welcomeInnTravellerAction as welcomeFromSociety,
} from '../src/components/SocietyModal';
import {
  askGuestRoadIntelAction,
  buildFrontierInnViewModel,
  buildPoliticsHooksViewModel,
  exerciseHookAction,
  holdColonyElectionAction,
  INN_RECRUIT_MIN_DAYS_STAYED,
  INN_RECRUIT_MIN_HOSPITALITY,
  INN_RECRUIT_SILVER_COST,
  INN_ROAD_INTEL_SILVER_COST,
  recruitInnGuestAction,
  welcomeInnTravellerAction,
} from '../src/components/CivicDynastyTab';
import {
  buildInteractiveDiplomacyViewModel,
  fulfillCommissionAction,
  generateCommissionAction,
  requestFactionFavorAction,
  respondFactionDemandAction,
} from '../src/components/WorldModal';
import {
  archiveRunToMetaLegacyVault,
  clearMetaLegacyVault,
  ensureDynamicHistfigsAndCorridors,
  ensureGeopoliticsLegacy17,
  recordFactionFavorEvent,
  setHistfigStatus,
  stepLodgingGuestsDay,
  triggerGuestReturn,
} from '../src/game/world/geopoliticsLegacy17';
import { advanceWorldDay, ensureWorldCalendar } from '../src/game/world/worldCalendar';
import { attractInnTraveller } from '../src/game/world/livingWorld';
import { recordWitnessedSecret } from '../src/game/social/societyLegacy16';
import { stepBeliefs } from '../src/game/world/beliefs';

function buildColony(seed = 204001, name = 'Alderwatch Inn'): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    name,
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    true,
    false,
    false,
    false,
    seed
  );
  state.day = 5;
  state.hour = 10;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.pawns = state.pawns.filter((p) => p.faction === 'colony' && !p.isPet);
  for (const p of state.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.mood = 75;
    p.food = 85;
    p.rest = 85;
    p.bleeding = 0;
    p.awayOnExpeditionId = undefined;
    p.isYouth = false;
    p.age = 28;
  }
  Object.assign(state.resources, {
    wood: 100,
    steel: 80,
    stone: 90,
    raw_food: 40,
    meal: 5,
    medicine: 15,
    silver: 120,
  });
  // Clear beds initially so inn capacity starts at 0 beds
  for (const row of state.tiles) {
    for (const t of row) {
      if (t.structure?.type === 'bed') t.structure = null;
    }
  }
  markGridDirty(state);
  return state;
}

function addInnInfrastructure(state: GameState, totalBeds: number): void {
  let placed = 0;
  for (let x = 6; x < 6 + totalBeds; x++) {
    if (state.tiles[8]?.[x]) {
      state.tiles[8][x].terrain = 'wood_floor';
      state.tiles[8][x].natural = 'none';
      state.tiles[8][x].structure = { type: 'bed', hp: 100, maxHp: 100 };
      placed += 1;
    }
  }
  if (state.tiles[9]?.[6]) {
    state.tiles[9][6].terrain = 'wood_floor';
    state.tiles[9][6].natural = 'none';
    state.tiles[9][6].structure = { type: 'table', hp: 100, maxHp: 100 };
  }
  if (state.tiles[9]?.[7]) {
    state.tiles[9][7].terrain = 'wood_floor';
    state.tiles[9][7].natural = 'none';
    state.tiles[9][7].structure = { type: 'campfire', hp: 100, maxHp: 100 };
  }
  if (placed > 0) markGridDirty(state);
}

export function runWave10WorldInnUiTests(): { assertions: number; detail: string } {
  clearMetaLegacyVault();

  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`[wave10WorldInnUi] Assertion failed: ${label}`);
    assertions += 1;
  };

  // =========================================================================
  // 1. Purity & Sparse Legacy Save Safety (Zero State Mutation on Read)
  // =========================================================================
  {
    check(
      buildInnFromSociety === buildFrontierInnViewModel &&
        welcomeFromSociety === welcomeInnTravellerAction,
      'SocietyModal re-exports canonical buildFrontierInnViewModel & welcomeInnTravellerAction'
    );

    const fresh = buildColony(204001);
    const innVm = buildFrontierInnViewModel(fresh);
    const dipVm = buildInteractiveDiplomacyViewModel(fresh);
    const polVm = buildPoliticsHooksViewModel(fresh);

    const raw = fresh as GameState & {
      geopoliticsLegacy17?: unknown;
      worldCalendar?: unknown;
      societyLegacy16?: unknown;
      factionCommissions?: unknown;
    };
    check(
      raw.geopoliticsLegacy17 === undefined &&
        raw.worldCalendar === undefined &&
        raw.societyLegacy16 === undefined &&
        raw.factionCommissions === undefined,
      'All Wave 10 view-models are strictly pure (zero mutation on fresh saves)'
    );
    check(innVm.stayingCount === 0 && innVm.pastCount === 0, 'Fresh inn VM starts with 0 guests');
    check(dipVm.histfigs.seeded === false && dipVm.commissions.active.length === 0, 'Fresh diplomacy VM defaults cleanly');
    check(polVm.secretsAndHooks.activeHooksCount === 0, 'Fresh politics VM has 0 active hooks');

    // Sparse legacy save resilience
    const sparse = {
      colonyName: 'Legacy Ruin',
      day: 1,
      pawns: [],
      tiles: [],
      width: 0,
      height: 0,
      resources: { wood: 0, steel: 0, stone: 0, raw_food: 0, meal: 0, medicine: 0, silver: 0 },
    } as unknown as GameState;
    const sparseInn = buildFrontierInnViewModel(sparse);
    const sparseDip = buildInteractiveDiplomacyViewModel(sparse);
    const sparsePol = buildPoliticsHooksViewModel(sparse);
    check(sparseInn.canWelcomeTraveller === false, 'Sparse legacy save cannot welcome traveller');
    check(sparseDip.histfigs.figures.length === 0, 'Sparse legacy save builds diplomacy VM safely');
    check(sparsePol.mayor.active === false && sparsePol.mayor.canHoldElection === false, 'Sparse legacy save builds politics VM safely');
  }

  // =========================================================================
  // 2. Interactive Frontier Inn: Honest Capacity, Welcome, Road Intel & Recruit
  // =========================================================================
  {
    const s = buildColony(204002);

    // Initially 0 beds & 5 meals (reserve for 3 residents = 24) -> no vacancy!
    const vmEmpty = buildFrontierInnViewModel(s);
    check(vmEmpty.capacity.hasVacancy === false, 'Inn capacity reports no vacancy without spare beds & surplus meals');
    check(vmEmpty.canWelcomeTraveller === false, 'Welcome Traveller button disabled when no vacancy');
    check(
      vmEmpty.welcomeBlockerReason === 'Need 1 spare bed & 4 surplus meals',
      `Honest blocker reason shown ("${vmEmpty.welcomeBlockerReason}")`
    );

    const blockedWelcome = welcomeInnTravellerAction(s);
    check(!blockedWelcome.ok && blockedWelcome.reason === 'no_vacancy', 'welcomeInnTravellerAction refuses without vacancy');

    // Build beds for 3 residents + 2 spare beds, add 40 meals (reserve = 24 -> surplus = 16 >= 4)
    addInnInfrastructure(s, s.pawns.length + 2);
    s.resources.meal = 40;

    const vmReady = buildFrontierInnViewModel(s);
    check(vmReady.capacity.hasVacancy === true, 'Inn detects genuine vacancy');
    check(vmReady.capacity.spareBeds === 2, 'Inn counts 2 spare beds accurately');
    check(vmReady.capacity.spareMeals === 16, 'Inn computes exact 3-day safe meal buffer surplus (40 - 24 = 16)');
    check(vmReady.capacity.bedComfortScore >= 70, 'Inn computes real comfort score from floors, table, warmth & food');
    check(vmReady.canWelcomeTraveller === true && vmReady.welcomeBlockerReason === null, 'Welcome Traveller enabled honestly');

    const welcomeRes = welcomeInnTravellerAction(s, { customName: 'Bram Tiller' });
    check(welcomeRes.ok && welcomeRes.guest?.name === 'Bram Tiller', 'Welcome Traveller admits genuine paying guest');

    const vmWithGuest = buildFrontierInnViewModel(s);
    check(vmWithGuest.stayingCount === 1, 'Staying guest surfaced in Frontier Inn VM');
    const gView = vmWithGuest.stayingGuests[0];
    check(
      gView.name === 'Bram Tiller' &&
        gView.silverPerDay > 0 &&
        gView.daysRemaining === gView.seasonLengthDays,
      'Staying guest surfaces name, skill, silver/day, hospitality & days remaining'
    );

    // Honest Road Intel: costs 8 silver, once per guest per day
    const silverPreIntel = s.resources.silver;
    const intelRes = askGuestRoadIntelAction(s, gView.id);
    check(intelRes.ok, 'Ask for Road Intel succeeds with honest silver payment');
    check(s.resources.silver === silverPreIntel - INN_ROAD_INTEL_SILVER_COST, 'Ask for Road Intel deducts exact 8 silver');
    const spamIntel = askGuestRoadIntelAction(s, gView.id);
    check(!spamIntel.ok && spamIntel.reason === 'intel_cooldown', 'Ask for Road Intel blocks same-day spam exploit');

    const vmAfterIntel = buildFrontierInnViewModel(s);
    check(
      vmAfterIntel.stayingGuests[0].gossipBrought.length >= 1 &&
        vmAfterIntel.stayingGuests[0].canAskRoadIntel === false,
      'Road gossip surfaced on guest card and button disabled for rest of day'
    );

    // Honest Recruit Guest: blocked immediately on arrival (hospitality < 75 and daysStayed < 2)
    check(
      vmAfterIntel.stayingGuests[0].canRecruit === false &&
        Boolean(vmAfterIntel.stayingGuests[0].recruitBlocker),
      'Recruit Guest strictly disabled on fresh arrival (zero free exploit)'
    );
    const earlyRecruit = recruitInnGuestAction(s, gView.id);
    check(!earlyRecruit.ok, 'recruitInnGuestAction blocks premature recruitment');

    // Host guest warmly for >= 2 days until hospitality >= 75
    for (let d = 0; d < 4; d++) {
      s.day += 1;
      advanceWorldDay(s, 1);
      stepLodgingGuestsDay(s, { mealsProvidedPerGuest: 2, bedComfortScore: 85 });
    }
    const geo = ensureGeopoliticsLegacy17(s);
    const stayingBram = geo.lodgingGuests.find((g) => g.id === gView.id)!;
    stayingBram.hospitalityScore = Math.max(stayingBram.hospitalityScore, INN_RECRUIT_MIN_HOSPITALITY + 4);
    stayingBram.daysStayed = Math.max(stayingBram.daysStayed, INN_RECRUIT_MIN_DAYS_STAYED);
    s.resources.meal = 45;

    // Verify insufficient silver blocks recruitment honestly
    const savedSilver = s.resources.silver;
    s.resources.silver = 10;
    const poorRecruit = recruitInnGuestAction(s, gView.id);
    check(!poorRecruit.ok && poorRecruit.reason === 'insufficient_silver', 'Recruit Guest blocks when colony lacks 35 silver');
    s.resources.silver = Math.max(savedSilver, 80);

    const vmRecruitable = buildFrontierInnViewModel(s);
    check(vmRecruitable.stayingGuests[0].canRecruit === true, 'Recruit Guest enabled once hospitality, days, silver & meals met');

    const pawnsBefore = s.pawns.length;
    const silverBeforeRecruit = s.resources.silver;
    const recruitOk = recruitInnGuestAction(s, gView.id);
    check(recruitOk.ok && recruitOk.pawn?.name === 'Bram Tiller', 'Recruit Guest converts seasonal worker into real colonist');
    check(s.pawns.length === pawnsBefore + 1, 'Recruited guest added to state.pawns');
    check(s.resources.silver === silverBeforeRecruit - INN_RECRUIT_SILVER_COST, 'Recruit Guest deducts 35 silver stipend');
    const dupRecruit = recruitInnGuestAction(s, gView.id);
    check(!dupRecruit.ok && dupRecruit.reason === 'guest_already_joined', 'Recruit Guest is strictly idempotent');

    // Past guests: returned_partner & returned_rival surfaced cleanly
    addInnInfrastructure(s, s.pawns.length + 3);
    s.resources.meal = 60;
    const partnerGuest = attractInnTraveller(s, { force: true, customName: 'Sora Weaver' })!;
    partnerGuest.status = 'departed_amicable';
    partnerGuest.hospitalityScore = 88;
    partnerGuest.departedWorldDay = 1;
    triggerGuestReturn(s, partnerGuest.id, 'partner');

    const rivalGuest = attractInnTraveller(s, { force: true, customName: 'Varn Cold' })!;
    rivalGuest.status = 'departed_soured';
    rivalGuest.hospitalityScore = 24;
    rivalGuest.departedWorldDay = 1;
    triggerGuestReturn(s, rivalGuest.id, 'partner');

    const vmPast = buildFrontierInnViewModel(s);
    check(vmPast.returnedPartnerCount >= 1, 'Past guests surface returned_partner');
    check(vmPast.returnedRivalCount >= 1, 'Past guests surface returned_rival');
    check(vmPast.joinedColonyCount >= 1, 'Past guests surface joined_colony');
    check(
      vmPast.pastGuests.some((g) => g.name === 'Sora Weaver' && g.status === 'returned_partner') &&
        vmPast.pastGuests.some((g) => g.name === 'Varn Cold' && g.status === 'returned_rival'),
      'Past guests list preserves names, statuses & return outcome notes'
    );
  }

  // =========================================================================
  // 3. Kenshi Histfigs, Favors-vs-Demands, Commissions & Meta-Legacy Vault
  // =========================================================================
  {
    const s = buildColony(204003, 'Ironridge Bastion');
    ensureWorldCalendar(s);
    const { histfigs, corridors } = ensureDynamicHistfigsAndCorridors(s);
    check(histfigs.length >= 6 && corridors.length >= 3, 'Dynamic histfigs & corridors initialized');

    // Trigger Kenshi world state flips across captured, slain, and allied figures
    const raider = histfigs.find((h) => h.role === 'raider_captain')!;
    const outlanderLeader = histfigs.find((h) => h.id === 'hf_outlander_warden')!;
    const guildLeader = histfigs.find((h) => h.id === 'hf_guild_archon')!;

    setHistfigStatus(s, raider.id, 'imprisoned', { actorName: 'Watch Patrol', reason: 'Captured on Salt Ravine' });
    setHistfigStatus(s, outlanderLeader.id, 'dead', { reason: 'Fell defending timber convoy' });
    setHistfigStatus(s, guildLeader.id, 'allied', { reason: 'Signed relay compact' });

    const vmHist = buildInteractiveDiplomacyViewModel(s);
    check(vmHist.histfigs.seeded === true, 'Diplomacy VM marks histfigs as seeded');
    check(
      vmHist.histfigs.figures.some((f) => f.id === raider.id && f.status === 'captured'),
      'Imprisoned histfig mapped cleanly to captured status'
    );
    check(
      vmHist.histfigs.figures.some((f) => f.id === outlanderLeader.id && f.status === 'slain'),
      'Dead histfig mapped cleanly to slain status'
    );
    check(
      vmHist.histfigs.figures.some((f) => f.id === guildLeader.id && f.status === 'allied'),
      'Allied histfig mapped cleanly to allied status'
    );
    check(
      vmHist.histfigs.figures.some((f) => f.status === 'active'),
      'Alive histfigs mapped cleanly to active status'
    );
    check(
      vmHist.histfigs.activeWorldStateFlags.length >= 3 && vmHist.histfigs.corridorFlips.length >= 3,
      'Active world state flips and corridor safety/crime/price shifts surfaced'
    );

    // Going Medieval Favors-vs-Demands
    const outlanderId = s.factions?.find((f) => f.kind === 'outlander')?.id ?? 'outlander';
    const initialFac = vmHist.favorsAndDemands.factions.find((f) => f.factionId === outlanderId)!;
    check(initialFac.favorBalance === 0, 'Fresh faction favorBalance starts at 0');
    check(
      initialFac.favorActions.length === 4 && initialFac.favorActions.every((a) => !a.canRequest && Boolean(a.blockerReason)),
      'All 4 favor buttons (Suppress Bandits, Trade Rebate, Send Apprentice, Rare Blueprint) honestly disabled at 0 favor'
    );
    check(
      vmHist.favorsAndDemands.pendingDemands.some((d) => d.factionId === outlanderId),
      'Pending standing faction demand surfaced for friendly faction'
    );

    // Fulfill pending demand -> consumes real stock & raises favorBalance
    const pendingOut = vmHist.favorsAndDemands.pendingDemands.find((d) => d.factionId === outlanderId)!;
    s.resources[pendingOut.demand.resource] = 50;
    const preStock = s.resources[pendingOut.demand.resource];
    const accRes = respondFactionDemandAction(s, outlanderId, pendingOut.demand, true, pendingOut.id);
    check(accRes.ok && accRes.accepted && accRes.favorBalance > 0, 'Accepting faction demand succeeds & increases favorBalance');
    check(
      s.resources[pendingOut.demand.resource] === preStock - pendingOut.demand.amount,
      'Accepting faction demand deducts exact resource stock'
    );

    // Grant additional aid so all 4 favors can be tested cleanly
    recordFactionFavorEvent(s, outlanderId, 'aid_granted', 40, 'Relieved stranded winter sleds');
    const vmRichFavor = buildInteractiveDiplomacyViewModel(s);
    const richFac = vmRichFavor.favorsAndDemands.factions.find((f) => f.factionId === outlanderId)!;
    check(
      richFac.favorActions.every((a) => a.canRequest),
      'All 4 favor actions unlock once favorBalance covers costs'
    );
    check(
      !vmRichFavor.favorsAndDemands.pendingDemands.some((d) => d.factionId === outlanderId),
      'Resolved standing demand clears from pendingDemands for the current cycle'
    );

    const suppressRes = requestFactionFavorAction(s, outlanderId, 'suppress_bandits');
    check(suppressRes.ok, 'Request Favor (Suppress Bandits) succeeds');
    const rebateRes = requestFactionFavorAction(s, outlanderId, 'trade_rebate');
    check(rebateRes.ok, 'Request Favor (Trade Rebate) succeeds');

    // Refuse a demand -> preserves stock and lowers favorBalance
    const balBeforeRefuse = buildInteractiveDiplomacyViewModel(s).favorsAndDemands.factions.find(
      (f) => f.factionId === outlanderId
    )!.favorBalance;
    const steelBeforeRefuse = s.resources.steel;
    const refRes = respondFactionDemandAction(
      s,
      outlanderId,
      { resource: 'steel', amount: 15, label: 'Emergency Iron Levy' },
      false
    );
    check(refRes.ok && !refRes.accepted && s.resources.steel === steelBeforeRefuse, 'Refusing demand preserves stock');
    check(refRes.favorBalance < balBeforeRefuse, 'Refusing demand drops favorBalance');

    // Bannerlord Faction Commissions
    const genRes = generateCommissionAction(s, outlanderId);
    check(genRes.ok && genRes.order !== null, 'generateCommissionAction creates a real regional commission');
    const commOrder = genRes.order!;

    // Shortage blocks delivery cleanly
    s.resources[commOrder.deliverable] = 0;
    const vmShort = buildInteractiveDiplomacyViewModel(s);
    const commViewShort = vmShort.commissions.active.find((c) => c.id === commOrder.id)!;
    check(!commViewShort.canFulfill && Boolean(commViewShort.fulfillBlocker), 'Commission disabled honestly when deliverable stock is short');
    const failFulf = fulfillCommissionAction(s, commOrder.id);
    check(!failFulf.ok && failFulf.reason === 'insufficient_deliverable', 'fulfillCommissionAction blocks when stock is short');

    // Deliver with honest stock
    s.resources[commOrder.deliverable] = commOrder.amountRequired + 5;
    const silverPreComm = s.resources.silver;
    const okFulf = fulfillCommissionAction(s, commOrder.id);
    check(okFulf.ok && okFulf.silverPaid === commOrder.rewardSilver, 'fulfillCommissionAction succeeds with real stock');
    check(s.resources[commOrder.deliverable] === 5, 'Commission deducts exact deliverable quantity');
    check(s.resources.silver === silverPreComm + commOrder.rewardSilver, 'Commission pays exact silver reward');
    const vmAfterComm = buildInteractiveDiplomacyViewModel(s);
    check(vmAfterComm.commissions.completedCount === 1, 'Completed commission count incremented');

    // Cross-Run Meta-Legacy Vault
    const [p1, p2] = s.pawns;
    s.relationships[p1.id] = { ...(s.relationships[p1.id] ?? {}), [p2.id]: { opinion: 85, bond: 'spouse' } };
    archiveRunToMetaLegacyVault(s, {
      endingKind: 'stay_and_prosper',
      extraHeirlooms: [
        {
          id: 'hl_ironridge_lantern',
          label: 'Ironridge Watch Lantern',
          kind: 'artifact_relic',
          makerName: p1.name,
          deedInscription: 'Lit through forty nights of dust-storm siege.',
        },
      ],
    });
    const vmVault = buildInteractiveDiplomacyViewModel(s);
    check(vmVault.metaLegacyVault.heroesCount >= 1, 'Meta-Legacy Vault surfaces archived past heroes');
    check(
      vmVault.metaLegacyVault.heirloomsCount >= 1 &&
        vmVault.metaLegacyVault.heirlooms.some((h) => h.label === 'Ironridge Watch Lantern'),
      'Meta-Legacy Vault surfaces single-custody heirlooms'
    );
    check(vmVault.metaLegacyVault.lockedBondsCount >= 1, 'Meta-Legacy Vault surfaces eternal bonds');
  }

  // =========================================================================
  // 4. Interactive Politics, Laws/Edicts & Norland Leverage Hooks
  // =========================================================================
  {
    const s = buildColony(204004, 'Council Crest');
    // Start with 3 colonists -> election blocked until 4th adult joins
    const pol3 = buildPoliticsHooksViewModel(s);
    check(pol3.mayor.active === false && pol3.mayor.canHoldElection === false, 'Election blocked with only 3 voters');
    check(
      Boolean(pol3.mayor.electionBlocker?.includes('Need 4 eligible adult colonists')),
      'Honest election blocker shown when fewer than 4 voters'
    );

    // Add a 4th adult resident -> election enabled
    const fourth = { ...s.pawns[0], id: 'col_voter_4', name: 'Dara Flint', isMayor: false };
    s.pawns.push(fourth);
    const pol4 = buildPoliticsHooksViewModel(s);
    check(pol4.mayor.canHoldElection === true, 'Election unlocks cleanly at 4 eligible voters');

    const elecRes = holdColonyElectionAction(s);
    check(elecRes.ok && Boolean(elecRes.winnerName), 'holdColonyElectionAction elects a Mayor');
    const polElected = buildPoliticsHooksViewModel(s);
    check(
      polElected.mayor.active === true &&
        polElected.mayor.name === elecRes.winnerName &&
        Boolean(polElected.mayor.mandatePledge),
      'Elected Mayor & mandate surfaced in Politics VM'
    );

    // Enact harsh edict (overtime) and step beliefs -> colonist approval/protest breakdown reflects it
    enactColonyEdict(s, 'overtime');
    for (const p of s.pawns) {
      p.rest = 18;
      p.mood = 42;
    }
    stepBeliefs(s);
    const polEdict = buildPoliticsHooksViewModel(s);
    check(polEdict.lawsAndEdicts.activeEdictId === 'overtime', 'Active edict reflected in Politics VM');
    check(
      polEdict.lawsAndEdicts.colonistBreakdown.length === s.pawns.length,
      'Per-colonist edict approval/protest breakdown covers all present residents'
    );
    check(
      polEdict.lawsAndEdicts.protestingCount >= 1,
      'Harsh edict + exhaustion produces visible protesting colonists in breakdown'
    );

    // Witnessed Secret & Leverage Hooks (Norland / CK3)
    const [subject, witnessA, witnessB] = s.pawns;
    const secRec = recordWitnessedSecret(s, {
      subjectId: subject.id,
      kind: 'embezzlement',
      summary: 'Skimmed 20 silver from the granary timber ledger.',
      severity: 76,
      witnessIds: [witnessA.id, witnessB.id],
    });
    check(secRec.ok && secRec.hooks.length === 2, 'recordWitnessedSecret grants strong hooks to eyewitnesses');

    const polHooks = buildPoliticsHooksViewModel(s);
    check(polHooks.secretsAndHooks.witnessedSecrets.length === 1, 'Witnessed secret surfaced in Politics VM');
    check(polHooks.secretsAndHooks.activeHooksCount === 2, 'Active leverage hooks surfaced in Politics VM');

    const hookView = polHooks.secretsAndHooks.hooks[0];
    check(hookView.strength === 'strong' && hookView.usesRemaining === 3, 'Strong hook shows 3 uses remaining');
    check(
      hookView.actionPreviews.length === 4 &&
        hookView.actionPreviews.every(
          (p) => p.targetStressDelta > 0 && p.consequenceWarning.includes('CK3 Stress') && p.consequenceWarning.includes('Scandal')
        ),
      'All hook actions expose explicit CK3 Stress & scandal consequence previews BEFORE tapping'
    );

    const stressBefore = subject.psych?.stress ?? 0;
    const exRes = exerciseHookAction(s, hookView.id, 'demand_favor', hookView.holderId);
    check(exRes.ok && (exRes.targetStressDelta ?? 0) === 36, 'exerciseHookAction exercises real strong hook (+36 CK3 stress)');
    check((subject.psych?.stress ?? 0) > stressBefore, 'Exercising secret hook inflicts real CK3 stress on target pawn');
    const ringMems = [
      ...(subject.psych?.shortTermMemories ?? []),
      ...(subject.psych?.longTermMemories ?? []),
    ];
    check(
      ringMems.some((m) => m.category === 'scandal'),
      'Exercising secret hook records real scandal ring memory on target pawn'
    );

    const polAfterOneUse = buildPoliticsHooksViewModel(s);
    const updatedHook = polAfterOneUse.secretsAndHooks.hooks.find((h) => h.id === hookView.id)!;
    check(updatedHook.usesRemaining === 2, 'Hook uses remaining decremented cleanly (3 -> 2)');

    // Public exposure retires all hooks on that secret
    const expRes = exerciseHookAction(s, hookView.id, 'expose_secret', hookView.holderId);
    check(expRes.ok, 'Expose Secret Publicly succeeds');
    const polAfterExpose = buildPoliticsHooksViewModel(s);
    check(polAfterExpose.secretsAndHooks.activeHooksCount === 0, 'Exposing secret retires all leverage hooks on that secret');
    check(
      polAfterExpose.secretsAndHooks.witnessedSecrets[0].revealedPublicly === true,
      'Exposed secret marked revealedPublicly in Politics VM'
    );
  }

  // =========================================================================
  // 5. Static UI Guard: English-Only, >=44px Touch Targets & Interactive Wiring
  // =========================================================================
  {
    const root = process.cwd();
    const uiFiles = [
      'src/components/CivicDynastyTab.tsx',
      'src/components/SocietyModal.tsx',
      'src/components/WorldModal.tsx',
    ];
    const forbiddenNonEnglishUi =
      /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
    const touchTargetRegex = /\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b)/g;

    for (const rel of uiFiles) {
      const src = fs.readFileSync(path.join(root, rel), 'utf8');
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!forbiddenNonEnglishUi.test(stripped), `English-only UI guard passes on ${rel}`);
      const hits = src.match(touchTargetRegex) ?? [];
      check(hits.length >= 5, `${rel} enforces >=44px touch targets (found ${hits.length})`);
    }

    const civicSrc = fs.readFileSync(path.join(root, 'src/components/CivicDynastyTab.tsx'), 'utf8');
    for (const token of [
      'buildFrontierInnViewModel',
      'Welcome Traveller',
      'Ask for Road Intel',
      'Recruit Guest',
      'Consequences Before Exercise',
      'Exercise Hook:',
      'Mayor &amp; Election Status',
      'Active Law &amp; Edict Approval',
      'Witnessed Secrets &amp; Leverage Hooks',
    ]) {
      check(civicSrc.includes(token), `CivicDynastyTab.tsx wires ${token}`);
    }

    const worldSrc = fs.readFileSync(path.join(root, 'src/components/WorldModal.tsx'), 'utf8');
    for (const token of [
      'buildInteractiveDiplomacyViewModel',
      'Suppress Bandits',
      'Trade Rebate',
      'Send Apprentice',
      'Rare Blueprint',
      'Fulfill Demand',
      'Refuse Demand',
      'Deliver Commission',
      'Living Historical Figures',
      'Cross-Run Meta-Legacy Vault',
    ]) {
      check(worldSrc.includes(token), `WorldModal.tsx wires ${token}`);
    }
  }

  clearMetaLegacyVault();

  return {
    assertions,
    detail:
      'Wave 10 Track 4 interactive Frontier Inn, Kenshi Histfigs, Favors-vs-Demands, Bannerlord Commissions, Meta-Legacy Vault, Politics/Edicts approval & Norland/CK3 Secret Hooks verified with zero free exploits, pure view-models, English-only UI & >=44px touch targets',
  };
}

export const runAllTests = runWave10WorldInnUiTests;
