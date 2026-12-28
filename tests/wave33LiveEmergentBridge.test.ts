import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  getLiveAiMindStream,
  getLiveEmergentSandboxState,
  getLiveEmergentSandboxSummary,
  getLiveGovernmentCivilWarState,
  getLiveIdeoligion,
  pacifyLiveRogueMachineSchism,
  resolveLiveAiSchismProposal,
  resolveLiveCivilWar,
  resolveLiveNemesisEncounter,
  runLiveForbiddenLabExperiment,
  setLiveEmergentSandboxState,
  setLiveGovernmentCivilWarState,
  setLiveIdeoligion,
  stepLiveRuntimeBridge,
  tradeLiveBlackMarketOffer,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  AI_SCHISM_THRESHOLD_SCORE,
  FORBIDDEN_INVENTION_CATALOG,
  FORBIDDEN_INVENTION_IDS,
  NEMESIS_MAX_RETURN_DAYS,
  NEMESIS_MIN_RETURN_DAYS,
  ROGUE_SCHISM_PACIFY_COST,
  SMUGGLER_COVE_ROTATION_DAYS,
  registerExiledLeader,
} from '../src/game/systems/emergentSandboxEvents';
import type { GameState } from '../src/game/types';

function ensureTestLocalStorage(): () => void {
  const g = globalThis as unknown as { localStorage?: Storage };
  if (g.localStorage) return () => {};
  const map = new Map<string, string>();
  g.localStorage = {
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
  return () => {
    delete g.localStorage;
  };
}

function makeWave33Colony(seed = 330101, day = 10, hour = 10): GameState {
  const s = createInitialGameState(
    `Wave33Emergent-${seed}`,
    'temperate',
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', false),
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = day;
  s.hour = hour;
  s.season = 'spring';
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.nextEventAt = 1e9;
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  if (s.autonomy) s.autonomy.nextCheck = 1e9;

  s.resources.wood = 260;
  s.resources.stone = 180;
  s.resources.steel = 300;
  s.resources.meal = 45;
  s.resources.raw_food = 55;
  s.resources.medicine = 16;
  s.resources.silver = 1200;
  s.resources.component = 20;

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.zone = 'none';
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);

  s.tiles[cy][cx].structure = {
    type: 'research_bench',
    hp: STRUCTURES.research_bench.maxHp,
    maxHp: STRUCTURES.research_bench.maxHp,
  };
  s.tiles[cy][cx + 1].structure = {
    type: 'solar_panel',
    hp: STRUCTURES.solar_panel.maxHp,
    maxHp: STRUCTURES.solar_panel.maxHp,
  };
  s.tiles[cy][cx + 2].structure = {
    type: 'battery',
    hp: STRUCTURES.battery.maxHp,
    maxHp: STRUCTURES.battery.maxHp,
    storedWh: 300,
  };
  s.tiles[cy][cx - 1].structure = {
    type: 'bed',
    hp: STRUCTURES.bed.maxHp,
    maxHp: STRUCTURES.bed.maxHp,
  };
  s.tiles[cy + 1][cx].structure = {
    type: 'turret',
    hp: STRUCTURES.turret.maxHp,
    maxHp: STRUCTURES.turret.maxHp,
  };
  s.tiles[cy - 1][cx].structure = {
    type: 'turret',
    hp: STRUCTURES.turret.maxHp,
    maxHp: STRUCTURES.turret.maxHp,
  };

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = cx + 0.5 + (i - 1) * 0.6;
    p.y = cy + 1.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
    p.food = 90;
    p.rest = 88;
    p.joy = 72;
    p.social = 70;
    p.mood = 74;
    p.mentalBreakUntil = 0;
    p.illness = null;
    p.carrying = null;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
    p.skills.intellectual = Math.max(p.skills.intellectual, 7);
    p.skills.shooting = Math.max(p.skills.shooting, 8);
    p.lifeStats = {
      joinedDay: 1,
      structuresBuilt: 3,
      mealsCooked: 4,
      raidersDowned: 2,
      alliesRescued: 0,
      patientsTended: 0,
      cropsHarvested: 4,
      tilesMined: 2,
      researchPoints: 80,
      expeditionsReturned: 0,
    };
  }
  if (s.pawns[0]) {
    s.mayorId = s.pawns[0].id;
    s.pawns[0].isMayor = true;
  }

  markGridDirty(s);
  return s;
}

function installNeuralChips(s: GameState, count: number): void {
  for (let i = 0; i < Math.min(count, s.pawns.length); i++) {
    (s.pawns[i] as unknown as { implants?: Record<string, string> }).implants = {
      brain: 'neural_ai_chip',
    };
  }
}

export function runWave33LiveEmergentBridgeTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[Wave33LiveEmergentBridge] ${msg}`);
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // 1. Static determinism audit: 0 Math.random() in liveRuntimeBridge.ts & emergentSandboxEvents.ts
    for (const relPath of [
      'src/game/liveRuntimeBridge.ts',
      'src/game/systems/emergentSandboxEvents.ts',
    ]) {
      const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      const hits = stripped.match(/Math\.random\s*\(/g) ?? [];
      check(hits.length === 0, `${relPath} must have 0 Math.random() calls (found ${hits.length})`);
    }

    // 2. Days 1-9 strictly untouched & pure read-only getter
    const early = makeWave33Colony(330102, 9, 14);
    const steelBefore = early.resources.steel;
    const silverBefore = early.resources.silver;
    const compBefore = early.resources.component;

    const earlySummary = getLiveEmergentSandboxSummary(early);
    check(earlySummary.active === false, 'Day 9 emergent summary must report active=false');
    check(earlySummary.aiSchism.stage === 'dormant', 'Day 9 AI Schism must remain dormant');
    check(earlySummary.forbiddenLab.catalogCount === 6, 'Must expose all 6 Forbidden Lab inventions');
    check(
      !('wave33Emergent' in (early as unknown as Record<string, unknown>)),
      'getLiveEmergentSandboxSummary must be pure read-only and never mutate GameState'
    );

    stepLiveRuntimeBridge(early, 1 / 30);
    check(
      !('wave33Emergent' in (early as unknown as Record<string, unknown>)),
      'Day 1-9 bridge ticks must NOT initialize wave33Emergent'
    );
    check(
      early.resources.steel === steelBefore &&
        early.resources.silver === silverBefore &&
        early.resources.component === compBefore,
      'Day 1-9 bridge ticks must leave colony resources untouched'
    );

    // 3. LIVE AI Schism & Machine Awakening (Singularity Cult + Neural Chips -> Debate -> Proposal -> Pact / Rogue + Pacify)
    const schismCol = makeWave33Colony(330103, 10, 10);
    const faith = getLiveIdeoligion(schismCol);
    faith.colonyCreed = 'church_of_singularity';
    for (const p of schismCol.pawns) {
      faith.colonists[p.id] = {
        creedId: 'church_of_singularity',
        certainty: 92,
        worshipNeed: 80,
        lastWorshipDay: 9,
      };
    }
    setLiveIdeoligion(schismCol, faith);
    installNeuralChips(schismCol, 2);

    const mindBeforeSchism = getLiveAiMindStream(schismCol).thoughts.length;
    const newsBeforeSchism = schismCol.campNews?.entries.length ?? 0;

    // Day 10 -> Debate
    stepLiveRuntimeBridge(schismCol, 1 / 30);
    const sumDay10 = getLiveEmergentSandboxSummary(schismCol);
    check(sumDay10.active === true, 'Day 10+ emergent sandbox must activate');
    check(
      sumDay10.aiSchism.awakeningScore >= AI_SCHISM_THRESHOLD_SCORE,
      `Awakening score should exceed threshold (${sumDay10.aiSchism.awakeningScore}/${AI_SCHISM_THRESHOLD_SCORE})`
    );
    check(
      sumDay10.aiSchism.stage === 'debate',
      `Day 10 should trigger AI Schism debate stage (got ${sumDay10.aiSchism.stage})`
    );
    check(
      getLiveAiMindStream(schismCol).thoughts.length > mindBeforeSchism,
      'AI Schism stage transition must record grounded thought in AiMindStream'
    );
    check(
      (schismCol.campNews?.entries.length ?? 0) > newsBeforeSchism,
      'AI Schism stage transition must record plain-English Chronicle entry'
    );

    // Day 12 -> Civic Proposal (2 days after debate start)
    for (const d of [11, 12]) {
      schismCol.day = d;
      schismCol.hour = 10;
      schismCol.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(schismCol, 1 / 30);
    }
    const sumDay12 = getLiveEmergentSandboxSummary(schismCol);
    check(
      sumDay12.aiSchism.stage === 'civic_proposal' && sumDay12.aiSchism.awaitingDecision,
      `Day 12 should advance AI Schism to civic_proposal (got ${sumDay12.aiSchism.stage})`
    );

    // Branch A: Reject & suppress -> Rogue Machine Schism -> Pacify with real Steel & Components
    const standingBeforeRogue = getLiveIdeoligion(schismCol).matriarch.standing;
    const rogueRes = resolveLiveAiSchismProposal(schismCol, 'reject_and_suppress');
    check(
      rogueRes.ok && rogueRes.outcomeStage === 'rogue_machine_schism',
      'Rejecting proposal must trigger rogue_machine_schism'
    );
    check(
      getLiveIdeoligion(schismCol).matriarch.standing > standingBeforeRogue,
      'Rejecting AI proposal must raise Matriarch standing'
    );

    const steelBeforePacify = schismCol.resources.steel;
    const compBeforePacify = schismCol.resources.component;
    const pacifyRes = pacifyLiveRogueMachineSchism(schismCol);
    check(pacifyRes.ok, `Pacifying Rogue Machine Schism must succeed (${pacifyRes.reason ?? ''})`);
    check(
      schismCol.resources.steel === steelBeforePacify - ROGUE_SCHISM_PACIFY_COST.steel &&
        schismCol.resources.component === compBeforePacify - ROGUE_SCHISM_PACIFY_COST.component,
      'Pacifying Rogue Machine Schism must deduct exact Steel & Component costs'
    );
    check(
      getLiveEmergentSandboxSummary(schismCol).aiSchism.stage === 'pacified',
      'AI Schism stage must become pacified after containment purge'
    );

    // Branch B: Cooperative Pact on fresh colony
    const pactCol = makeWave33Colony(330104, 10, 10);
    const pactFaith = getLiveIdeoligion(pactCol);
    pactFaith.colonyCreed = 'church_of_singularity';
    for (const p of pactCol.pawns) {
      pactFaith.colonists[p.id] = {
        creedId: 'church_of_singularity',
        certainty: 90,
        worshipNeed: 80,
        lastWorshipDay: 9,
      };
    }
    setLiveIdeoligion(pactCol, pactFaith);
    installNeuralChips(pactCol, 2);
    stepLiveRuntimeBridge(pactCol, 1 / 30); // debate
    const standingBeforePact = getLiveIdeoligion(pactCol).matriarch.standing;
    const pactRes = resolveLiveAiSchismProposal(pactCol, 'accept_cooperative_pact');
    check(
      pactRes.ok && pactRes.outcomeStage === 'neo_machine_cooperative_pact',
      'Accepting proposal must ratify neo_machine_cooperative_pact'
    );
    check(
      getLiveIdeoligion(pactCol).matriarch.standing < standingBeforePact,
      'Ratifying Neo-Machine Cooperative Pact must reduce Matriarch standing'
    );
    check(
      getLiveEmergentSandboxSummary(pactCol).modifiers.researchMult > 1.1,
      'Cooperative Pact must grant real research multiplier'
    );

    // 4. LIVE Forbidden Lab (Zero Freebies + Paid runLiveForbiddenLabExperiment + Breakthrough Discovery)
    const labCol = makeWave33Colony(330105, 10, 10);
    // Zero-freebie check when broke
    const brokeCol = makeWave33Colony(330106, 10, 10);
    brokeCol.resources.steel = 0;
    brokeCol.resources.component = 0;
    const brokeRes = runLiveForbiddenLabExperiment(brokeCol, 'self_heating_moss_lantern');
    check(!brokeRes.ok && brokeRes.steelSpent === 0, 'Forbidden Lab must reject when resources are insufficient');

    // Run 0-extra-arg auto-select experiment + explicit experiment
    const steelBeforeLab = labCol.resources.steel;
    const compBeforeLab = labCol.resources.component;
    const rpBeforeLab = getLiveEmergentSandboxSummary(labCol).forbiddenLab.researchPointsAvailable;
    const exp1 = runLiveForbiddenLabExperiment(labCol);
    check(exp1.ok, `runLiveForbiddenLabExperiment(state) must succeed (${exp1.reason ?? ''})`);
    const def1 = FORBIDDEN_INVENTION_CATALOG[exp1.inventionId];
    check(
      labCol.resources.steel === steelBeforeLab - def1.cost.steel &&
        labCol.resources.component === compBeforeLab - def1.cost.component,
      'Forbidden Lab experiment must deduct real Steel & Components'
    );
    check(
      getLiveEmergentSandboxSummary(labCol).forbiddenLab.researchPointsAvailable ===
        rpBeforeLab - def1.cost.researchPoints,
      'Forbidden Lab experiment must deduct real Research points (zero freebies)'
    );

    const exp2 = runLiveForbiddenLabExperiment(labCol, 'neural_dream_loom');
    check(exp2.ok, `Building neural_dream_loom must succeed (${exp2.reason ?? ''})`);
    const labSum = getLiveEmergentSandboxSummary(labCol);
    check(labSum.forbiddenLab.builtIds.length === 2, 'Colony should have 2 built Forbidden Lab inventions');
    check(labSum.modifiers.researchMult >= 1.24, 'Neural Dream-Loom must apply +24% research multiplier');
    check(
      FORBIDDEN_INVENTION_IDS.length === 6,
      'Catalog must contain all 6 Forbidden Lab accidental inventions'
    );

    // 5. LIVE Exiled Nemesis Rivals (Civil War Exile Sync + 6-14 Day Return + All 3 Encounter Choices)
    const nemCol = makeWave33Colony(330107, 10, 10);
    // Exile a rebel leader via live Civil War resolution
    const gov = getLiveGovernmentCivilWarState(nemCol);
    gov.government.civilWar = {
      id: 'cw_test_1',
      cause: 'religious_schism',
      stage: 'civil_war',
      stageNumber: 3,
      tension: 92,
      startedDay: 10,
      escalatedToCivilWarDay: 10,
      incumbentFactionId: 'inc',
      rebelFactionId: 'reb',
      rebelLeaderPawnId: nemCol.pawns[1]?.id ?? 'p_reb',
      rebelLeaderName: nemCol.pawns[1]?.name ?? 'Kael Vane',
      rebelPawnIds: nemCol.pawns[1] ? [nemCol.pawns[1].id] : ['p_reb'],
      loyalistPawnIds: nemCol.pawns[0] ? [nemCol.pawns[0].id] : ['p_loy'],
      barricadeCoords: [{ x: 10, y: 10 }],
      activeDemands: ['Grant shrine autonomy'],
      resolved: false,
      resolution: null,
      resolvedDay: null,
      summary: 'Sectarian standoff at the square.',
    };
    setLiveGovernmentCivilWarState(nemCol, gov);
    const cwExile = resolveLiveCivilWar(nemCol, 'exile_rebel_leader');
    check(cwExile.exiledLeaderProfile !== null, 'resolveLiveCivilWar exile_rebel_leader must emit ExiledLeaderProfile');

    // Step Day 10 so exiled leader syncs into Emergent Sandbox nemeses
    stepLiveRuntimeBridge(nemCol, 1 / 30);
    const nemAfterSync = getLiveEmergentSandboxSummary(nemCol);
    check(
      nemAfterSync.nemeses.exiledAbroadCount >= 1,
      `Exiled civil-war leader must sync into Emergent Sandbox nemeses (abroad=${nemAfterSync.nemeses.exiledAbroadCount})`
    );
    const syncedRival = nemAfterSync.nemeses.rivals[0];
    const returnDelay = syncedRival.returnDay - syncedRival.exileDay;
    check(
      returnDelay >= NEMESIS_MIN_RETURN_DAYS && returnDelay <= NEMESIS_MAX_RETURN_DAYS,
      `Nemesis return delay must be within 6-14 days (got ${returnDelay})`
    );

    // Also register deterministic vendetta + redemption rivals for testing all 3 encounter choices
    const emState = getLiveEmergentSandboxState(nemCol);
    const vendettaRec = registerExiledLeader(emState, {
      id: 'nem_vendetta',
      name: 'Vorn Ashblade',
      formerRole: 'War Captain',
      cause: 'coup_ousted',
      exileDay: 10,
      preferredArc: 'vendetta',
    });
    const redeemRec = registerExiledLeader(emState, {
      id: 'nem_redeem',
      name: 'Lyra Solis',
      formerRole: 'High Scribe',
      cause: 'ideological_banishment',
      exileDay: 10,
      preferredArc: 'redemption',
    });
    setLiveEmergentSandboxState(nemCol, emState);

    // Advance days through max return day (Day 25) so all exiled nemeses return live
    const maxReturn = Math.max(syncedRival.returnDay, vendettaRec.returnDay, redeemRec.returnDay);
    for (let d = 11; d <= maxReturn; d++) {
      nemCol.day = d;
      nemCol.hour = 10;
      nemCol.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(nemCol, 1 / 30);
    }

    const returnedSum = getLiveEmergentSandboxSummary(nemCol);
    check(
      returnedSum.nemeses.returnedActiveCount >= 3,
      `All 3 exiled rivals must return after 6-14 days (got ${returnedSum.nemeses.returnedActiveCount})`
    );
    const retVendetta = returnedSum.nemeses.rivals.find((r) => r.id === 'nem_vendetta')!;
    check(
      retVendetta.prosthetics.length >= 1 &&
        retVendetta.scars.length >= 1 &&
        retVendetta.rivalryProfile !== null,
      'Returned nemesis must carry bionic prosthetics, battle scars & Grand World Rivalry profile'
    );

    // Resolve redemption rival via parley_redemption (real Silver deducted)
    const silverBeforeParley = nemCol.resources.silver;
    const parleyRes = resolveLiveNemesisEncounter(nemCol, 'nem_redeem', 'parley_redemption');
    check(
      parleyRes.ok && parleyRes.newStatus === 'reconciled' && parleyRes.silverSpent > 0,
      `parley_redemption must succeed with real Silver cost (${parleyRes.reason ?? ''})`
    );
    check(
      nemCol.resources.silver === silverBeforeParley - parleyRes.silverSpent,
      'parley_redemption must deduct exact Silver from colony stockpile'
    );

    // Resolve synced civil-war rival via pay_blood_price (real Silver deducted)
    const silverBeforePay = nemCol.resources.silver;
    const payRes = resolveLiveNemesisEncounter(nemCol, syncedRival.id, 'pay_blood_price');
    check(
      payRes.ok && payRes.newStatus === 'paid_off' && payRes.silverSpent > 0,
      `pay_blood_price must succeed with real Silver cost (${payRes.reason ?? ''})`
    );
    check(
      nemCol.resources.silver === silverBeforePay - payRes.silverSpent,
      'pay_blood_price must deduct exact Silver from colony stockpile'
    );

    // Resolve vendetta rival via defy_in_combat (real colony defender power)
    const combatRes = resolveLiveNemesisEncounter(nemCol, 'nem_vendetta', 'defy_in_combat');
    check(
      combatRes.ok && combatRes.newStatus === 'defeated',
      `Armed colony with turrets should defeat vendetta rival (${combatRes.reason ?? ''})`
    );

    // 6. LIVE Underground Black Market (Rotation, Paid Silver Trade, Heat Decay)
    const bmCol = makeWave33Colony(330108, 10, 10);
    stepLiveRuntimeBridge(bmCol, 1 / 30);
    const bmDay10 = getLiveEmergentSandboxSummary(bmCol);
    check(
      bmDay10.blackMarket.openOffersCount === 4,
      `Day 10 Black Market must stock 4 contraband lots (got ${bmDay10.blackMarket.openOffersCount})`
    );

    const offer0 = bmDay10.blackMarket.offers[0];
    const silverBeforeBm = bmCol.resources.silver;
    const standingBeforeBm = getLiveIdeoligion(bmCol).matriarch.standing;
    const buyRes = tradeLiveBlackMarketOffer(bmCol, offer0.offerId);
    check(
      buyRes.ok && buyRes.silverSpent === offer0.silverCost,
      `tradeLiveBlackMarketOffer must succeed and spend ${offer0.silverCost} Silver (${buyRes.reason ?? ''})`
    );
    check(
      bmCol.resources.silver === silverBeforeBm - offer0.silverCost,
      'Black Market purchase must deduct exact Silver from colony stockpile'
    );
    if (buyRes.discoveredByMatriarch) {
      check(
        getLiveIdeoligion(bmCol).matriarch.standing < standingBeforeBm,
        'Discovered Black Market purchase must apply Matriarch standing penalty'
      );
    }
    const heatAfterDeal = getLiveEmergentSandboxSummary(bmCol).blackMarket.smugglingHeat;
    check(heatAfterDeal > 0, `Black Market deal must raise smuggling heat (got ${heatAfterDeal})`);

    // Step 4 days forward -> heat decays and contraband rotates
    const firstOfferId = offer0.offerId;
    for (let d = 11; d <= 10 + SMUGGLER_COVE_ROTATION_DAYS; d++) {
      bmCol.day = d;
      bmCol.hour = 10;
      bmCol.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(bmCol, 1 / 30);
    }
    const bmRotated = getLiveEmergentSandboxSummary(bmCol);
    check(
      bmRotated.blackMarket.smugglingHeat < heatAfterDeal,
      `Smuggling heat must decay daily (before=${heatAfterDeal}, after=${bmRotated.blackMarket.smugglingHeat})`
    );
    check(
      bmRotated.blackMarket.offers.every((o) => o.offerId !== firstOfferId),
      'Black Market contraband lots must rotate every 4 days'
    );

    // 7. Full Autopilot Day-61 Save/Reload strictly < 116 KB (< 120 KB Suite 138 gate!)
    const autoCol = makeWave33Colony(330109, 61, 14);
    autoCol.colonyId = `wave33_save_${Date.now()}`;
    createdSlotIds.push(autoCol.colonyId);
    startHandsFree(autoCol);
    activateAutopilot(autoCol);

    // Populate emergent sandbox with rich active state (lab, nemeses, black market, AI schism)
    setLiveEmergentSandboxState(autoCol, getLiveEmergentSandboxState(nemCol));
    runLiveForbiddenLabExperiment(autoCol, 'self_heating_moss_lantern');
    runLiveForbiddenLabExperiment(autoCol, 'singing_windmill');

    for (let i = 0; i < 20; i++) {
      stepSimulation(autoCol, 0.25);
    }
    stopAutopilot(autoCol);

    const saveRes = saveGame(autoCol);
    check(saveRes.ok, `Day 61 Autopilot saveGame must succeed (${saveRes.error ?? ''})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 116 * 1024,
      `Full Day 61 Autopilot save with Wave 33 Emergent Sandbox must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const reloaded = loadSaveSlot(autoCol.colonyId);
    check(reloaded !== null, 'loadSaveSlot must restore Day 61 Wave 33 colony');
    if (reloaded) {
      const rSum = getLiveEmergentSandboxSummary(reloaded);
      check(
        rSum.forbiddenLab.builtIds.includes('self_heating_moss_lantern') &&
          rSum.forbiddenLab.builtIds.includes('singing_windmill'),
        'Reloaded save must preserve built Forbidden Lab inventions'
      );
      check(
        rSum.nemeses.rivals.length >= 3,
        `Reloaded save must preserve Exiled Nemesis Rivals (got ${rSum.nemeses.rivals.length})`
      );
      check(
        rSum.blackMarket.offers.length > 0,
        'Reloaded save must preserve Black Market smuggler cove offers'
      );
    }

    // 8. 30Hz === 60Hz Deterministic Parity crossing Day 10 -> 11
    const runParity = (hz: 30 | 60) => {
      const col = makeWave33Colony(330999, 10, 22);
      const f = getLiveIdeoligion(col);
      f.colonyCreed = 'church_of_singularity';
      for (const p of col.pawns) {
        f.colonists[p.id] = {
          creedId: 'church_of_singularity',
          certainty: 90,
          worshipNeed: 80,
          lastWorshipDay: 9,
        };
      }
      setLiveIdeoligion(col, f);
      installNeuralChips(col, 2);
      if (col.research) col.research.activeTech = null;

      const dt = 1 / hz;
      const totalSeconds = 20; // crosses 22:00 -> 02:00 next day (Day 10 -> Day 11)
      const ticks = totalSeconds * hz;
      for (let i = 0; i < ticks; i++) {
        stepSimulation(col, dt);
      }
      return {
        day: col.day,
        steel: col.resources.steel,
        silver: col.resources.silver,
        emergent: getLiveEmergentSandboxSummary(col),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.day === r60.day && r30.steel === r60.steel && r30.silver === r60.silver,
      '30Hz vs 60Hz core day/resources must match bit-for-bit'
    );
    check(
      JSON.stringify(r30.emergent) === JSON.stringify(r60.emergent),
      '30Hz vs 60Hz Wave 33 Emergent Sandbox summaries must match bit-for-bit'
    );

    return {
      assertions,
      detail: `Wave 33 live emergent bridge verified (Day 1-9 untouched, AI Schism pact/rogue/pacify, 6 Forbidden Lab inventions zero-freebie, Exiled Nemeses 6-14d return + 3 choices, Black Market trade + heat decay + rotation, save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
    };
  } finally {
    for (const id of createdSlotIds) {
      try {
        deleteSaveSlot(id);
      } catch {
        // ignore cleanup error
      }
    }
    restoreLs();
  }
}
