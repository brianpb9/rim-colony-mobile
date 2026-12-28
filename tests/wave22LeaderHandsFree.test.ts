import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canWelcome } from '../src/game/ai/arrivals';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import {
  decisionBlocks,
  eventInbox,
  stepAutopilotLeaderTrading,
  stepOffers,
} from '../src/game/ai/handsFree';
import { handsFreeActive } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import { DEFAULT_TRADER_SILVER, DEFAULT_TRADER_STOCK, STRUCTURES } from '../src/game/constants';
import {
  addAlert,
  openVisitorProfile,
  triggerStorytellerEvent,
} from '../src/game/engine';
import { stepLiveRuntimeBridge } from '../src/game/liveRuntimeBridge';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { evaluateReciprocityForPawn } from '../src/game/social/social';
import type { GameState, Pawn } from '../src/game/types';
import { launchExpedition } from '../src/game/world/livingWorld';

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src', 'App.tsx'))) {
      return dir;
    }
  }
  return process.cwd();
}

function makeFixture(seed = 225001): GameState {
  const s = createInitialGameState(
    'Lantern Haven',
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
  );
  s.speed = 1;
  s.day = 5;
  s.hour = 11;
  s.gameTime = 500;
  s.nextEventAt = 1e8;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.postRaidProposal = null;
  s.defense = undefined;
  s.alerts = [];
  s.campNews = undefined;
  s.eventHistory = [];
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (const row of s.tiles) {
    for (const tile of row) {
      Object.assign(tile, {
        terrain: 'grass',
        natural: 'none',
        structure: null,
        blueprint: null,
        zone: 'none',
        designation: 'none',
        fire: 0,
        filth: 0,
      });
    }
  }
  s.pawns.forEach((p, idx) => {
    Object.assign(p, {
      x: 18.5 + idx,
      y: 18.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      mood: 82,
      mentalBreakUntil: 0,
      carrying: null,
      awayOnExpeditionId: undefined,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });
    p.roles.builder = true;
    if (p.priorities) p.priorities.builder = 1;
  });
  s.mayorId = s.pawns[0].id;
  s.pawns[0].isMayor = true;
  Object.assign(s.resources, {
    wood: 80,
    stone: 40,
    steel: 40,
    raw_food: 16,
    meal: 16,
    medicine: 6,
    silver: 220,
  });
  markGridDirty(s);
  return s;
}

function buildShelteredDorm(s: GameState, beds: number) {
  const x0 = 12;
  const y0 = 12;
  const width = Math.max(4, beds + 2);
  for (let y = y0; y <= y0 + 3; y++) {
    for (let x = x0; x < x0 + width; x++) {
      const isEdge = x === x0 || x === x0 + width - 1 || y === y0 || y === y0 + 3;
      if (isEdge) {
        s.tiles[y][x].structure = {
          type: y === y0 + 3 && x === x0 + 1 ? 'door' : 'wood_wall',
          hp: 100,
          maxHp: 100,
        };
      } else {
        s.tiles[y][x].structure = null;
      }
    }
  }
  for (let i = 0; i < beds; i++) {
    s.tiles[y0 + 1][x0 + 1 + i].structure = { type: 'bed', hp: 100, maxHp: 100 };
  }
  markGridDirty(s);
}

function spawnCaravan(s: GameState, visitId = 'visit_w22_1') {
  s.trader = {
    available: true,
    leavesAt: s.gameTime + 240,
    name: 'Starfarer Caravan',
    factionId: 'starfarer_guild',
    stock: { ...DEFAULT_TRADER_STOCK },
    traderSilver: DEFAULT_TRADER_SILVER,
    visitId,
  };
  s.marketMultipliers = {
    wood: 1,
    stone: 1,
    steel: 1,
    raw_food: 1,
    meal: 1,
    medicine: 1,
    silver: 1,
  };
}

export function runWave22LeaderHandsFreeTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave22LeaderHandsFree failed: ${msg}`);
    assertions += 1;
  };

  // =========================================================================
  // 1. Hands-Free Autopilot invite: true default & Leader accepts wanderer,
  //    traveler_offer, and peaceful refugee when shelteredBeds === pop (wood >= 15 & food safe)
  // =========================================================================
  {
    const s = makeFixture(225001);
    buildShelteredDorm(s, 3); // shelteredBeds === pop (3 === 3, no spare bed yet!)
    s.resources.wood = 20; // >= 15 so builders can build a bed
    s.resources.meal = 6;
    s.resources.raw_food = 6; // effectiveFood = 6 + 3 = 9 >= (3+1)*2 = 8

    // Hands-free UI activation passes { invite: state.autopilot?.invite ?? true }
    check(
      activateAutopilot(s, { invite: s.autopilot?.invite ?? true }) === true,
      'activateAutopilot with UI hands-free option activates cleanly'
    );
    check(s.autopilot?.invite === true, 'Hands-free session enables autopilot.invite=true by default');
    check(handsFreeActive(s), 'handsFreeActive(s) is active');

    // 1a. Wanderer accepted when shelteredBeds === pop, wood >= 15, food safe
    triggerStorytellerEvent(s, 'wanderer');
    const wandererId = s.pendingEvent!.candidate.id;
    const wandererName = s.pendingEvent!.candidate.name;
    check(canWelcome(s) === true, 'canWelcome accepts wanderer when shelteredBeds === pop, wood >= 15 & food safe');
    check(!decisionBlocks(s) && s.speed === 1, 'Wanderer arrival does not block or pause during hands-free');
    stepOffers(s);
    s.gameTime += 19;
    stepOffers(s);
    check(
      s.pawns.some((p) => p.id === wandererId && p.faction === 'colony') && !s.pendingEvent,
      'Leader autonomously welcomed wanderer into the colony'
    );
    check(
      s.alerts.some((a) => a.detail.includes(`👑 Leader welcomed ${wandererName} into the colony`)),
      'Leader welcome alert logged cleanly'
    );
    check(
      Boolean(s.campNews?.entries.some((e) => e.text.includes(`👑 Leader welcomed ${wandererName} into the colony`))),
      'Leader welcome campNews announcement logged cleanly'
    );
    check(s.speed === 1, 'Welcoming wanderer did not pause the clock');

    // 1b. traveler_offer accepted when shelteredBeds === pop (now 4 colonists -> 4 beds)
    buildShelteredDorm(s, 4);
    s.resources.wood = 20;
    s.resources.meal = 12;
    const visitor: Pawn = {
      ...createColonist(21.5, 18.5, 7, 'pistol', new Set(s.pawns.map((p) => p.name))),
      id: 'vis_traveler_1',
      name: 'Nora Vale',
      faction: 'visitor',
    };
    s.pawns.push(visitor);
    check(openVisitorProfile(s, visitor.id), 'openVisitorProfile created traveler_offer');
    check(s.pendingEvent?.kind === 'traveler_offer', 'pendingEvent kind is traveler_offer');
    check(canWelcome(s) === true, 'canWelcome accepts traveler_offer for passing visitor');
    stepOffers(s);
    s.gameTime += 19;
    stepOffers(s);
    check(
      s.pawns.filter((p) => p.id === visitor.id && p.faction === 'colony').length === 1 && !s.pendingEvent,
      'Leader autonomously welcomed traveler_offer visitor into the colony without duplication'
    );

    // 1c. Peaceful refugee (!pursuersCount) accepted; pursued refugee refused
    buildShelteredDorm(s, 5);
    s.resources.wood = 25;
    s.resources.meal = 14;
    const peacefulRefugee = createColonist(22.5, 18.5, 8, 'none', new Set(s.pawns.map((p) => p.name)));
    peacefulRefugee.id = 'ref_peaceful';
    peacefulRefugee.name = 'Soren Moss';
    s.pendingEvent = {
      id: 'ev_ref_peaceful',
      kind: 'chased_refugee',
      title: 'Peaceful Refugee: Soren Moss',
      story: 'Seeks shelter without pursuers.',
      backstory: 'Herbalist',
      age: 30,
      pursuersCount: 0,
      candidate: peacefulRefugee,
    };
    check(canWelcome(s) === true, 'canWelcome accepts peaceful refugee (!pursuersCount)');
    s.pendingEvent.pursuersCount = 3;
    check(canWelcome(s) === false, 'canWelcome refuses pursued refugee (pursuersCount > 0)');
    s.pendingEvent = null;

    // 1d. Explicit invite: false prevents auto-recruitment
    stopAutopilot(s);
    check(activateAutopilot(s, { invite: false }) === true, 'Explicit invite: false activates cleanly');
    check(s.autopilot?.invite === false, 'Explicit invite: false keeps gates closed');
    triggerStorytellerEvent(s, 'wanderer');
    check(canWelcome(s) === false, 'canWelcome refuses newcomer when invite: false');
    s.pendingEvent = null;
  }

  // =========================================================================
  // 2. Strict Safety Refusals: Starving, Low Wood (when no spare bed), Under Raid, Pop >= 20
  // =========================================================================
  {
    const s = makeFixture(225002);
    buildShelteredDorm(s, 3); // shelteredBeds === pop (3)
    activateAutopilot(s, { invite: true });
    triggerStorytellerEvent(s, 'wanderer');

    // 2a. Low wood when shelteredBeds === pop
    s.resources.wood = 14;
    s.resources.meal = 20;
    check(canWelcome(s) === false, 'Refuses when shelteredBeds === pop and wood < 15');

    // 2b. Starving / insufficient food reserves
    s.resources.wood = 50;
    s.resources.meal = 2;
    s.resources.raw_food = 4; // 2 + 2 = 4 < (3+1)*2 = 8
    check(canWelcome(s) === false, 'Refuses when colony food reserves are below (pop + 1) * 2');

    // 2c. Active raid blocks welcoming
    s.resources.meal = 24;
    const raider: Pawn = {
      ...createColonist(30.5, 18.5, 9, 'pistol', new Set()),
      id: 'raider_block',
      faction: 'raider',
    };
    s.pawns.push(raider);
    check(canWelcome(s) === false, 'Refuses when an active raider is on the map');
    s.pawns = s.pawns.filter((p) => p.id !== 'raider_block');

    // 2d. Active fire blocks welcoming
    s.tiles[20][20].fire = 1;
    markGridDirty(s);
    check(canWelcome(s) === false, 'Refuses when colony has active fire');
    s.tiles[20][20].fire = 0;
    markGridDirty(s);

    // 2e. Bleeding colonist blocks welcoming
    s.pawns[0].bleeding = 0.5;
    check(canWelcome(s) === false, 'Refuses when a colonist is bleeding');
    s.pawns[0].bleeding = 0;

    // 2f. Pop >= 20 refuses welcoming
    while (s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length < 20) {
      const idx = s.pawns.length;
      s.pawns.push(createColonist(18.5 + (idx % 5), 20.5 + Math.floor(idx / 5), idx, 'none', new Set()));
    }
    buildShelteredDorm(s, 22);
    s.resources.meal = 100;
    check(canWelcome(s) === false, 'Refuses when colony population is already >= 20');
  }

  // =========================================================================
  // 3. Zero Blocking Modals in App.tsx & Autonomous Hands-Free Chore Resolution
  // =========================================================================
  {
    // 3a. Static check on App.tsx: EventDecisionModal NEVER pops up during delegatedSession (even traveler_offer)
    const root = resolveProjectRoot();
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
    check(
      !appSrc.includes("delegatedSession && state.pendingEvent?.kind==='traveler_offer'"),
      'App.tsx no longer pops up EventDecisionModal for traveler_offer during delegatedSession'
    );
    check(
      appSrc.includes('hasBlockingDecision && !delegatedSession') &&
        appSrc.includes('activateAutopilot(state, { invite: state.autopilot?.invite ?? true })'),
      'App.tsx gates EventDecisionModal with !delegatedSession and passes default invite: true from runPilot'
    );

    // 3b. Hands-free chore resolution after grace window (~15s): postRaidProposal, expedition dilemma, reciprocityOffer
    const s = makeFixture(225003);
    buildShelteredDorm(s, 2); // 1 bed short so reciprocity bed offer is live
    s.resources.wood = (STRUCTURES.bed.cost.wood ?? 12) + 30;
    s.resources.steel = 60;
    s.resources.medicine = 8;
    activateAutopilot(s, { invite: true });

    // Create postRaidProposal
    s.postRaidProposal = {
      id: 'prp_w22',
      eventId: 'ev_prp_w22',
      proposerId: s.pawns[0].id,
      proposerName: s.pawns[0].name,
      issueKind: 'weak_flank',
      issueSummary: 'Reinforce east perimeter after skirmish.',
      edge: 'E',
      reinforceCostSteel: 15,
      medicalCostMeds: 2,
      createdDay: s.day,
    };
    // Create expedition dilemma
    const site = s.worldNodes!.find((n) => n.kind === 'bunker')!;
    site.discovered = true;
    const scout = s.pawns[2];
    check(launchExpedition(s, site.id, [scout.id], addAlert), 'Launched test expedition');
    const exp = s.activeExpeditions![0];
    exp.status = 'dilemma';
    exp.choices = [
      { id: 'assault', label: 'Assault', description: 'Risky attack', skillCheck: 'shooting', difficulty: 12, requiresRanged: true },
      { id: 'salvage', label: 'Safe Salvage', description: 'Prudent salvage' },
    ];
    // Create reciprocity bed offer
    const recip = evaluateReciprocityForPawn(s, s.pawns[0].id, s.pawns[1].id, 'rescue-w22');
    check(Boolean(recip), 'Created reciprocity bed offer');

    // Create campLife.arc promise chore
    s.campLife = {
      version: 1,
      meals: [],
      facts: [],
      serial: 1,
      arc: {
        id: 'arc_w22',
        cook: s.pawns[0].id,
        patient: s.pawns[1].id,
        guard: s.pawns[2].id,
        hearth: { x: 18, y: 18 },
        stage: 'promise',
        choice: 'split',
        started: s.gameTime - 20,
        served: s.gameTime - 5,
        owner: s.pawns[1].id,
      },
    };

    // Immediately after creation: grace timer registers them, inbox still observes them!
    stepOffers(s);
    const immediateInbox = eventInbox(s);
    check(
      immediateInbox.some((e) => e.id === 'prp_w22') &&
        immediateInbox.some((e) => e.id === exp.id) &&
        immediateInbox.some((e) => e.id === 'arc_w22'),
      'Newly created chores remain observable in eventInbox during grace window'
    );

    // After 16s grace period: Leader resolves chores cleanly WITHOUT pausing!
    s.gameTime += 16;
    stepOffers(s);
    check(s.postRaidProposal === null, 'Leader autonomously resolved postRaidProposal after grace window');
    check(exp.status === 'returning', 'Leader autonomously resolved expedition dilemma using safe choice');
    check(recip!.status !== 'pending', 'Leader autonomously resolved pending reciprocityOffer');
    check(s.campLife.arc!.stage !== 'promise', 'Leader autonomously resolved campLife.arc promise chore');
    check(s.speed === 1 && !s.pauseReason, 'Autonomous chore resolution never paused the game');
  }

  // =========================================================================
  // 4. Autonomous Leader Caravan Trading: Exact Silver & Stock Conservation,
  //    1 Pass Per Visit, Pending weaponQueue Guard, Emergency Guard & Zero Freebies
  // =========================================================================
  {
    // 4a. Buys needed Medicine & Steel, sells genuine Wood & Stone surplus via executeTrade
    const s = makeFixture(225004);
    activateAutopilot(s, { invite: true });
    spawnCaravan(s, 'visit_happy_1');
    s.resources.wood = 160; // > 120 -> sells 40 wood (+32 Silver)
    s.resources.stone = 110; // > 90 -> sells 30 stone (+36 Silver)
    s.resources.medicine = 2; // < pop+2 (5) -> buys 4 med (-96 Silver)
    s.resources.steel = 10; // < 25 -> buys 35 steel (-88 Silver)
    s.resources.meal = 12; // healthy food (no buy_meals, no sell_meals)
    s.resources.raw_food = 10;
    s.resources.silver = 200;

    const colonySilverBefore = s.resources.silver;
    const traderSilverBefore = s.trader.traderSilver!;
    const traderWoodBefore = s.trader.stock!.wood!;
    const traderStoneBefore = s.trader.stock!.stone!;
    const traderMedBefore = s.trader.stock!.medicine!;
    const traderSteelBefore = s.trader.stock!.steel!;

    const res = stepAutopilotLeaderTrading(s);
    check(res.traded === true && res.reason === 'traded', 'Leader caravan trade executed cleanly');
    check(
      res.trades.some((t) => t.offerId === 'sell_wood') &&
        res.trades.some((t) => t.offerId === 'sell_stone') &&
        res.trades.some((t) => t.offerId === 'buy_meds') &&
        res.trades.some((t) => t.offerId === 'buy_steel'),
      'Leader sold genuine Wood & Stone surplus and bought needed Medicine & Steel'
    );
    // Exact conservation of Silver & Goods across Colony + Caravan!
    check(
      s.resources.silver + s.trader.traderSilver! === colonySilverBefore + traderSilverBefore,
      'Exact Silver conservation across colony and caravan (zero freebies!)'
    );
    check(
      s.resources.wood === 120 && s.trader.stock!.wood === traderWoodBefore + 40,
      'Exact Wood conservation (colony -40, trader +40)'
    );
    check(
      s.resources.stone === 80 && s.trader.stock!.stone === traderStoneBefore + 30,
      'Exact Stone conservation (colony -30, trader +30)'
    );
    check(
      s.resources.medicine === 6 && s.trader.stock!.medicine === traderMedBefore - 4,
      'Exact Medicine conservation (colony +4, trader -4)'
    );
    check(
      s.resources.steel === 45 && s.trader.stock!.steel === traderSteelBefore - 35,
      'Exact Steel conservation (colony +35, trader -35)'
    );
    check(
      Boolean(res.summary?.startsWith('👑 Leader traded with visiting caravan:')) &&
        s.alerts.some((a) => a.detail.includes('👑 Leader traded with visiting caravan:')),
      'Leader trade note emitted cleanly'
    );

    // 4b. Max 1 trade pass per trader arrival!
    s.resources.wood = 220;
    s.resources.medicine = 1;
    const repeat = stepAutopilotLeaderTrading(s);
    check(
      !repeat.traded && repeat.reason === 'already_traded_visit' && s.resources.wood === 220 && s.resources.medicine === 1,
      'Strictly max 1 trade pass per caravan arrival'
    );

    // 4c. New caravan visit CAN trade again via stepLiveRuntimeBridge
    spawnCaravan(s, 'visit_happy_2');
    s.resources.wood = 180;
    s.resources.stone = 20;
    s.resources.medicine = 8;
    s.resources.steel = 40;
    const woodBefore2 = s.resources.wood;
    const silverBefore2 = s.resources.silver;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    check(
      s.resources.wood === woodBefore2 - 40 && s.resources.silver === silverBefore2 + 32,
      'stepLiveRuntimeBridge runs autonomous Leader trading on a fresh caravan arrival'
    );

    // 4d. Pending weaponQueue protects wood reserves (Suite 110 guard)
    const wqState = makeFixture(225005);
    wqState.tiles[20][20].structure = { type: 'forge', hp: 100, maxHp: 100 };
    markGridDirty(wqState);
    activateAutopilot(wqState, { invite: true });
    spawnCaravan(wqState, 'visit_wq_1');
    wqState.resources.wood = 200;
    wqState.resources.stone = 20;
    wqState.resources.medicine = 10;
    wqState.resources.steel = 50;
    check(queueWeapon(wqState, 'bow', true) && weaponQueue(wqState).length > 0, 'Queued bow on forge');
    const woodSnapshot = wqState.resources.wood;
    const wqRes = stepAutopilotLeaderTrading(wqState);
    check(
      !wqRes.traded && wqState.resources.wood === woodSnapshot,
      'Pending weaponQueue blocks selling colony wood during Leader caravan trade'
    );

    // 4e. Emergency (active raid) blocks caravan trade
    const raidState = makeFixture(225006);
    activateAutopilot(raidState, { invite: true });
    spawnCaravan(raidState, 'visit_raid_1');
    raidState.resources.wood = 200;
    const hostile: Pawn = {
      ...createColonist(30.5, 18.5, 12, 'pistol', new Set()),
      id: 'raider_trade_block',
      faction: 'raider',
    };
    raidState.pawns.push(hostile);
    const raidTrade = stepAutopilotLeaderTrading(raidState);
    check(
      !raidTrade.traded && raidTrade.reason === 'emergency' && raidState.resources.wood === 200,
      'Active combat emergency blocks autonomous Leader caravan trading'
    );
  }

  // =========================================================================
  // 5. Manual Mode (!handsFreeActive) is 100% Untouched
  // =========================================================================
  {
    const m = makeFixture(225007);
    buildShelteredDorm(m, 4);
    spawnCaravan(m, 'visit_manual_1');
    m.resources.wood = 220;
    m.resources.stone = 150;
    m.resources.medicine = 1;
    m.resources.steel = 5;
    m.resources.silver = 300;
    stopAutopilot(m);

    triggerStorytellerEvent(m, 'wanderer');
    const pendingId = m.pendingEvent!.id;
    m.postRaidProposal = {
      id: 'prp_manual',
      eventId: 'ev_prp_manual',
      proposerId: m.pawns[0].id,
      proposerName: m.pawns[0].name,
      issueKind: 'weak_flank',
      issueSummary: 'Manual proposal',
      edge: 'W',
      reinforceCostSteel: 10,
      medicalCostMeds: 2,
      createdDay: m.day,
    };

    check(!handsFreeActive(m), 'Manual mode has handsFreeActive === false');
    check(canWelcome(m) === false, 'Manual mode never auto-welcomes newcomers');
    check(decisionBlocks(m) === true, 'Manual mode still blocks on arrival event decisions');

    const woodSnap = m.resources.wood;
    const silverSnap = m.resources.silver;
    const tradeRes = stepAutopilotLeaderTrading(m);
    check(
      !tradeRes.traded &&
        tradeRes.reason === 'not_hands_free' &&
        m.resources.wood === woodSnap &&
        m.resources.silver === silverSnap,
      'Manual mode never auto-trades with visiting caravans'
    );

    m.gameTime += 30;
    stepOffers(m);
    stepLiveRuntimeBridge(m);
    check(
      m.pendingEvent?.id === pendingId &&
        m.postRaidProposal?.id === 'prp_manual' &&
        m.resources.wood === woodSnap &&
        m.resources.silver === silverSnap,
      'Manual mode leaves pending arrivals, proposals, and caravan goods 100% untouched'
    );
  }

  return {
    assertions,
    detail: `Wave 22 Leader Hands-Free Autopilot verified: default invite=true recruitment (wanderer/traveler_offer/peaceful refugee with shelteredBeds===pop & wood>=15), safety refusals, zero EventDecisionModal popups, autonomous chore resolution, atomic Leader caravan trading with conservation & weaponQueue guard, and manual mode untouched (${assertions} assertions).`,
  };
}

export const runAllTests = runWave22LeaderHandsFreeTests;
