import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildRaiderParleyViewModel,
} from '../src/components/EventDecisionModal';
import {
  buildWatchBarViewModel,
  buildWatchTradePulse,
  buildWatchVillageHudSummary,
  formatWatchLeaderPillText,
} from '../src/components/WatchBar';
import { applyCivDirectives, clearAdvice, clearCouncilFeed } from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  getRaiderCommanderSummary,
  planRaiderCommanderTactic,
  recordFlankRaidExperience,
} from '../src/game/combat/tacticalMedicine17';
import { resolveRaidNegotiation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState, Pawn } from '../src/game/types';
import {
  generateArtisanContract,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';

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

function makeCleanColony(seed = 184001): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'New Horizon',
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  );
  state.day = 1;
  state.hour = 10.0;
  state.gameTime = 120;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.defense = undefined;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');
  state.mayorId = null;
  state.mayorHistory = [];
  state.raidsDefeated = 0;

  Object.assign(state.resources, {
    wood: 180,
    steel: 140,
    stone: 120,
    meal: 36,
    raw_food: 24,
    medicine: 14,
    silver: 260,
  });

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.zone = 'none';
      tile.designation = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.filth = 0;
    }
  }

  state.pawns.forEach((p, idx) => {
    Object.assign(p, {
      x: 18.5 + idx * 2,
      y: 18.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      isMayor: false,
      awayOnExpeditionId: undefined,
      weapon: idx === 0 ? 'rifle' : idx === 1 ? 'bow' : 'fists',
      food: 90,
      rest: 90,
      mood: 80,
      targetMood: 80,
      thoughts: [],
      memories: [],
      illness: null,
      mentalBreakUntil: 0,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });
  });

  clearAdvice(state);
  clearCouncilFeed(state);
  markGridDirty(state);
  return state;
}

function makeRaiderPawn(template: Pawn, id: string, name: string, x: number, y: number): Pawn {
  return {
    ...structuredClone(template),
    id,
    name,
    faction: 'raider',
    factionId: 'bloodclaw_pirates',
    x,
    y,
    hp: 90,
    maxHp: 90,
    bleeding: 0,
    downed: false,
    dead: false,
    fleeing: false,
    isMayor: false,
    weapon: 'smg',
    awayOnExpeditionId: undefined,
    job: { type: 'attack', label: 'Raiding colony' },
  };
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

export function runWave18RaiderParleyUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`wave18RaiderParleyUi failed: ${msg}`);
  };

  // =========================================================================
  // 1. buildRaiderParleyViewModel: Missing/Calm, Early Active Raid, Flank Probe,
  //    Feint & Flank, Fortified Parley Demand + Exact Silver & Zero Mutation
  // =========================================================================
  {
    // 1a. Missing / null state handled cleanly without throwing
    const nullVm = buildRaiderParleyViewModel(null);
    check(nullVm.hasActiveRaid === false, 'null state reports hasActiveRaid === false');
    check(nullVm.hasParleyDemand === false, 'null state reports hasParleyDemand === false');
    check(nullVm.raiderCount === 0 && nullVm.armedDefendersCount === 0, 'null state reports 0 raiders and 0 armed defenders');
    check(nullVm.postureLabel === 'Flank Probe', 'null state defaults cleanly to Flank Probe posture');

    // 1b. Calm Day-1 colony (no raid, 2 armed defenders out of 3 colonists)
    const calmState = makeCleanColony(184001);
    const calmBefore = JSON.stringify(calmState);
    const calmVm = buildRaiderParleyViewModel(calmState);
    check(calmVm.hasActiveRaid === false, 'calm Day-1 colony reports hasActiveRaid === false');
    check(calmVm.armedDefendersCount === 2, `calm Day-1 colony counts 2 armed defenders (got ${calmVm.armedDefendersCount})`);
    check(calmVm.totalDefendersCount === 3, `calm Day-1 colony counts 3 standing colonists (got ${calmVm.totalDefendersCount})`);
    check(JSON.stringify(calmState) === calmBefore, 'buildRaiderParleyViewModel performs ZERO mutations on calm state');

    // 1c. Early active raid without prior commander memory (infers flank from raider edge)
    const earlyRaid = makeCleanColony(184002);
    const r1 = makeRaiderPawn(earlyRaid.pawns[0], 'raid_e1', 'Vex', 2, 18);
    const r2 = makeRaiderPawn(earlyRaid.pawns[0], 'raid_e2', 'Krag', 3, 19);
    earlyRaid.pawns.push(r1, r2);
    const earlyBefore = JSON.stringify(earlyRaid);
    const earlyVm = buildRaiderParleyViewModel(earlyRaid);
    check(earlyVm.hasActiveRaid === true, 'early active raid reports hasActiveRaid === true');
    check(earlyVm.hasParleyDemand === false, 'active raid without negotiation reports hasParleyDemand === false');
    check(earlyVm.raiderCount === 2 && earlyVm.armedDefendersCount === 2, 'early raid compares 2 raiders vs 2 armed defenders');
    check(earlyVm.postureLabel === 'Flank Probe', 'early raid defaults posture to Flank Probe');
    check(earlyVm.targetFlank === 'W' && earlyVm.targetFlankLabel === 'West Flank', `early raid infers West Flank from raider edge (got ${earlyVm.targetFlankLabel})`);
    check(JSON.stringify(earlyRaid) === earlyBefore, 'buildRaiderParleyViewModel performs ZERO mutations on early raid state');

    // 1d. Commander Flank Probe via planRaiderCommanderTactic + getRaiderCommanderSummary
    const probeState = makeCleanColony(184003);
    probeState.pawns.push(makeRaiderPawn(probeState.pawns[0], 'raid_p1', 'Rusk', 18, 2));
    const probePlan = planRaiderCommanderTactic(probeState, 42, {
      factionId: 'bloodclaw_pirates',
      recordMemory: true,
    });
    check(probePlan.tactic === 'probe_weak_flank', `uniform early colony selects probe_weak_flank (got ${probePlan.tactic})`);
    const probeSummary = getRaiderCommanderSummary(probeState);
    const probeVm = buildRaiderParleyViewModel(probeState);
    check(probeVm.postureLabel === 'Flank Probe', 'probe_weak_flank maps to Flank Probe posture');
    check(probeVm.targetFlank === probeSummary.lastPrimaryFlank, 'probe targetFlank matches getRaiderCommanderSummary');
    check(probeVm.standDefendConsequence.includes('behind cover'), 'Stand & Defend copy instructs rallying defenders behind cover');

    // 1e. Commander Feint & Flank (hardened North flank -> feint North, main strike weaker flank)
    const feintState = makeCleanColony(184004);
    feintState.day = 8;
    recordFlankRaidExperience(feintState, {
      flank: 'N',
      witnessId: feintState.pawns[0].id,
      enemyWeapon: 'bow',
      breachX: 18,
      breachY: 4,
      casualtiesOnFlank: 0,
      openTilesRatio: 0.32,
      evacuationDistanceTiles: 12,
    });
    recordFlankRaidExperience(feintState, {
      flank: 'N',
      witnessId: feintState.pawns[0].id,
      enemyWeapon: 'rifle',
      breachX: 18,
      breachY: 4,
      casualtiesOnFlank: 0,
      openTilesRatio: 0.24,
      evacuationDistanceTiles: 10,
    });
    feintState.tacticalMedicine17!.flankMemory.N.watchpostCoverBonus = 0.65;
    feintState.tacticalMedicine17!.flankMemory.N.currentExposure = 20;
    feintState.pawns.push(
      makeRaiderPawn(feintState.pawns[0], 'raid_f1', 'Dax', 18, 30),
      makeRaiderPawn(feintState.pawns[0], 'raid_f2', 'Nyx', 19, 31),
      makeRaiderPawn(feintState.pawns[0], 'raid_f3', 'Grit', 20, 31)
    );
    const feintPlan = planRaiderCommanderTactic(feintState, 70, {
      factionId: 'bloodclaw_pirates',
      recordMemory: true,
    });
    check(feintPlan.tactic === 'feint_and_flank', `hardened North flank triggers feint_and_flank (got ${feintPlan.tactic})`);
    const feintVm = buildRaiderParleyViewModel(feintState);
    check(feintVm.postureLabel === 'Feint & Flank', 'feint_and_flank maps to Feint & Flank posture');
    check(feintVm.feintFlank === 'N' && feintVm.feintFlankLabel === 'North Flank', `feintFlankLabel identifies North Flank (got ${feintVm.feintFlankLabel})`);
    check(feintVm.targetFlank !== null && feintVm.targetFlank !== 'N', 'main target flank pivots away from hardened North flank');
    check(
      feintVm.commanderIntelLine.includes('feint') && feintVm.commanderIntelLine.includes(feintVm.targetFlankLabel),
      'Feint & Flank intel line communicates both feint and main target flank'
    );

    // 1f. Fortified Era 2+ Parley Demand + Tribute Negotiation (exact silver & peaceful withdrawal copy)
    const parleyState = makeCleanColony(184005);
    parleyState.day = 14;
    parleyState.research.unlocked.electricity = true;
    parleyState.research.unlocked.armory = true;
    parleyState.research.unlocked.stonecutting = true;
    for (let i = 0; i < 10; i++) {
      parleyState.tiles[10][12 + i].structure = { type: 'stone_wall', hp: 200, maxHp: 200 };
    }
    parleyState.tiles[11][14].structure = { type: 'turret', hp: 120, maxHp: 120 };
    parleyState.tiles[11][18].structure = { type: 'turret', hp: 120, maxHp: 120 };
    for (let i = 0; i < 6; i++) {
      parleyState.tiles[12][14 + i].structure = { type: 'sandbag', hp: 100, maxHp: 100 };
    }
    markGridDirty(parleyState);

    const parleyPlan = planRaiderCommanderTactic(parleyState, 55, {
      factionId: 'bloodclaw_pirates',
      recordMemory: true,
    });
    check(parleyPlan.tactic === 'parley_demand', `fortified Era 2+ settlement triggers parley_demand (got ${parleyPlan.tactic})`);
    const demanded = parleyPlan.parleyDemandSilver ?? 165;
    parleyState.resources.silver = demanded + 80;
    parleyState.pawns.push(
      makeRaiderPawn(parleyState.pawns[0], 'raid_t1', 'Captain Vane', 18, 33),
      makeRaiderPawn(parleyState.pawns[0], 'raid_t2', 'Marrow', 19, 33),
      makeRaiderPawn(parleyState.pawns[0], 'raid_t3', 'Scythe', 20, 33)
    );
    parleyState.pendingRaidNegotiation = {
      id: 'neg_wave18_1',
      factionId: 'bloodclaw_pirates',
      factionName: 'Bloodclaw Raiders',
      leaderName: 'Captain Vane',
      demandSilver: demanded,
      raiderCount: 3,
      tacticHint: 'Bloodclaw raiders probing from the South.',
    };

    const parleyBefore = JSON.stringify(parleyState);
    const parleyVm = buildRaiderParleyViewModel(parleyState);
    check(parleyVm.hasActiveRaid === true && parleyVm.hasParleyDemand === true, 'parley negotiation sets hasActiveRaid and hasParleyDemand');
    check(parleyVm.postureLabel === 'Fortified Parley Demand', 'parley_demand maps to Fortified Parley Demand posture');
    check(parleyVm.demandSilver === demanded, `exact demandSilver reported (${parleyVm.demandSilver})`);
    check(parleyVm.canAffordTribute === true, 'canAffordTribute is true when treasury covers demand');
    check(parleyVm.payTributeLabel === `Pay ${demanded} Silver`, `payTributeLabel displays exact Silver (${parleyVm.payTributeLabel})`);
    check(
      parleyVm.payTributeConsequence.includes(`${demanded} Silver`) &&
        parleyVm.payTributeConsequence.toLowerCase().includes('withdraw peacefully') &&
        parleyVm.payTributeConsequence.toLowerCase().includes('do not count as a raid defeated'),
      'Pay Tribute consequence explicitly states exact Silver deduction, peaceful withdrawal, and no raidsDefeated increment'
    );
    check(
      parleyVm.standDefendLabel === 'Stand & Defend' &&
        parleyVm.standDefendConsequence.includes('2 armed defenders') &&
        parleyVm.standDefendConsequence.includes('behind cover'),
      'Stand & Defend consequence clearly states rallying armed defenders behind cover'
    );
    check(JSON.stringify(parleyState) === parleyBefore, 'buildRaiderParleyViewModel leaves parley state completely unmutated');

    // Verify insufficient Silver messaging
    const brokeVm = buildRaiderParleyViewModel(parleyState, { colonySilver: demanded - 25 });
    check(brokeVm.canAffordTribute === false, 'canAffordTribute is false when Silver is short');
    check(
      brokeVm.payTributeLabel.includes('Insufficient Silver') &&
        brokeVm.payTributeConsequence.includes(`${demanded} Silver`),
      'insufficient Silver view explains exact demand vs treasury clearly'
    );

    // Verify actual game settlement matches our copy: paying tribute deducts exact Silver & does NOT increment raidsDefeated
    const silverBeforePay = parleyState.resources.silver;
    const raidsBeforePay = parleyState.raidsDefeated;
    check(resolveRaidNegotiation(parleyState, true) === true, 'resolveRaidNegotiation(state, true) succeeds');
    check(
      parleyState.resources.silver === silverBeforePay - demanded,
      'paying tribute deducts exact demanded Silver'
    );
    check(
      parleyState.raidsDefeated === raidsBeforePay,
      'paying tribute does NOT increment raidsDefeated (matches parley modal consequence copy)'
    );
  }

  // =========================================================================
  // 2. WatchBar: Day-1 watch-leader-decree-pill & Frontier Trade Pulse Pill
  // =========================================================================
  {
    const state = makeCleanColony(184010);
    const [leader, deputy] = state.pawns;
    leader.name = 'Elena Vance';
    deputy.name = 'Tomas Reid';

    // 2a. Day-1 pre-election: no leader pill yet
    const pre = buildWatchVillageHudSummary(state);
    check(pre.electedLeader === null && pre.activeDecree === null, 'pre-election Day-1 has no leader or decree');
    check(formatWatchLeaderPillText(pre) === null, 'pre-election Day-1 formatWatchLeaderPillText returns null');

    // 2b. Day-1 elected Leader via mayorId before first council speech
    state.mayorId = leader.id;
    leader.isMayor = true;
    const day1Summary = buildWatchVillageHudSummary(state);
    check(day1Summary.electedLeader?.name === 'Elena Vance', 'Day-1 elected Leader detected cleanly');
    check(
      formatWatchLeaderPillText(day1Summary) === 'Leader: Elena Vance',
      'Day-1 Leader pill formats cleanly before first council speech'
    );

    // 2c. Day-1 Leader detected via active mayorHistory term even if mayorId/isMayor weren't synced
    state.mayorId = null;
    leader.isMayor = false;
    state.mayorHistory = [{ pawnId: deputy.id, name: deputy.name, electedDay: 1 }];
    const historyLeaderSummary = buildWatchVillageHudSummary(state);
    check(
      historyLeaderSummary.electedLeader?.id === deputy.id &&
        formatWatchLeaderPillText(historyLeaderSummary) === 'Leader: Tomas Reid',
      'active mayorHistory term surfaces elected Leader reliably on Day 1'
    );

    // Restore Elena + apply council decree
    state.mayorId = leader.id;
    leader.isMayor = true;
    check(activateAutopilot(state) === true, 'Autopilot activated cleanly');
    const dir = applyCivDirectives(state, {
      district_focus: 'production_hall',
      leader_speech: 'Keep the forge blazing through dusk!',
    });
    check(dir.ok, 'Leader decree applied cleanly');
    const decreeSummary = buildWatchVillageHudSummary(state);
    check(
      formatWatchLeaderPillText(decreeSummary) === 'Leader: Elena Vance · Keep the forge blazing through dusk!',
      'WatchBar Leader pill combines Day-1 Leader name and latest decree'
    );

    // 2d. Frontier Trade Pulse pill: hidden on glut with no ready contracts
    stepRegionalMarketCycle(state, { forceRotate: true, eventId: 'spring_timber_glut' });
    state.artisanContracts = [];
    const glutPulse = buildWatchTradePulse(state);
    check(glutPulse === null, 'Frontier Trade Pulse stays hidden during timber glut with no ready contracts');

    // 2e. Major Regional Market Boom (+30% Steel) surfaces Trade Pulse pill cleanly (zero mutations)
    stepRegionalMarketCycle(state, { forceRotate: true, eventId: 'iron_frontier_shortage' });
    const boomBefore = JSON.stringify(state);
    const boomPulse = buildWatchTradePulse(state);
    check(boomPulse !== null && boomPulse.kind === 'market_boom', 'Iron Frontier Shortage triggers market_boom Trade Pulse');
    check(
      boomPulse!.label === 'Market Boom · Steel +30%' && boomPulse!.boomDeltaPct === 30,
      `market_boom pill renders compact label (got "${boomPulse!.label}")`
    );
    check(JSON.stringify(state) === boomBefore, 'buildWatchTradePulse performs ZERO mutations on state');

    const vmBoom = buildWatchBarViewModel(state);
    check(vmBoom.tradePulse?.kind === 'market_boom', 'buildWatchBarViewModel exposes market_boom tradePulse');
    check(vmBoom.competingCalloutCount <= 1, 'WatchBar preserves single-spotlight invariant with Trade Pulse active');

    // 2f. Ready Artisan Guild Contract takes priority over Market Boom
    state.day = 4;
    const firstContract = generateArtisanContract(state, { itemKey: 'meal', force: true });
    check(Boolean(firstContract), 'Artisan Guild contract generated');
    state.resources.meal = firstContract!.quantityRequired + 10;
    const contractPulse = buildWatchTradePulse(state);
    check(
      contractPulse !== null &&
        contractPulse.kind === 'contract_ready' &&
        contractPulse.readyContractCount >= 1 &&
        contractPulse.label.includes('Contract'),
      `ready Artisan Guild contract surfaces contract_ready Trade Pulse (got "${contractPulse?.label}")`
    );

    // 2g. Trade Pulse hides automatically during raids, raid parley, fire, or food crisis
    state.pendingRaidNegotiation = {
      id: 'neg_hide_pulse',
      factionId: 'bloodclaw_pirates',
      factionName: 'Bloodclaw Raiders',
      leaderName: 'Vane',
      demandSilver: 90,
      raiderCount: 2,
      tacticHint: 'Probing from the East.',
    };
    check(buildWatchTradePulse(state) === null, 'Trade Pulse hides during pending raid parley');
    state.pendingRaidNegotiation = null;

    state.pawns.push(makeRaiderPawn(leader, 'raid_pulse_block', 'Skar', 12, 12));
    check(buildWatchTradePulse(state) === null, 'Trade Pulse hides during active raid');
    state.pawns = state.pawns.filter((p) => p.id !== 'raid_pulse_block');

    state.tiles[10][10].fire = 0.8;
    markGridDirty(state);
    check(buildWatchTradePulse(state) === null, 'Trade Pulse hides during active fire emergency');
    state.tiles[10][10].fire = 0;
    markGridDirty(state);

    check(buildWatchTradePulse(state)?.kind === 'contract_ready', 'Trade Pulse returns cleanly once calm resumes');

    stopAutopilot(state);
  }

  // =========================================================================
  // 3. Static Mobile Polish (>= 44px Tap Targets, 390px/844x390 Overflow Guards,
  //    100% English Copy, Entry JS Budget <= 285 kB)
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const modalSrc = fs.readFileSync(path.join(root, 'src', 'components', 'EventDecisionModal.tsx'), 'utf8');
    const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');

    // EventDecisionModal Raider Commander Brief markers & >= 44px touch targets
    check(modalSrc.includes('getRaiderCommanderSummary'), 'EventDecisionModal imports/uses getRaiderCommanderSummary');
    check(modalSrc.includes('data-testid="raider-commander-brief"'), 'EventDecisionModal renders raider-commander-brief');
    check(modalSrc.includes('data-testid="raider-commander-posture"'), 'EventDecisionModal renders raider-commander-posture');
    check(modalSrc.includes('data-testid="raider-commander-flank"'), 'EventDecisionModal renders raider-commander-flank');
    check(modalSrc.includes('data-testid="raider-force-comparison"'), 'EventDecisionModal renders raider-force-comparison');
    check(modalSrc.includes('data-testid="raider-parley-consequences"'), 'EventDecisionModal renders raider-parley-consequences');
    check(modalSrc.includes('data-testid="raid-pay-tribute-btn"'), 'EventDecisionModal renders raid-pay-tribute-btn');
    check(modalSrc.includes('data-testid="raid-stand-defend-btn"'), 'EventDecisionModal renders raid-stand-defend-btn');

    const modalButtons = extractJsxButtonOpenTags(modalSrc);
    check(modalButtons.length >= 6, `EventDecisionModal buttons audited (${modalButtons.length})`);
    for (let i = 0; i < modalButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(modalButtons[i]),
        `EventDecisionModal button #${i + 1} enforces >= 44px tap height`
      );
    }

    // WatchBar pulse strip: watch-leader-decree-pill & watch-market-contract-pill
    const pulseMatch = watchSrc.match(/data-testid="watch-district-pulse"[\s\S]*?<\/div>/);
    check(Boolean(pulseMatch), 'WatchBar renders watch-district-pulse container');
    const pulseBlock = pulseMatch![0];

    check(
      pulseBlock.includes('data-testid="watch-leader-decree-pill"') &&
        pulseBlock.includes('max-w-[170px] truncate') &&
        pulseBlock.includes('{leaderPillText}'),
      'WatchBar pulse strip renders watch-leader-decree-pill with mobile truncation guard'
    );
    check(
      pulseBlock.includes('data-testid="watch-market-contract-pill"') &&
        pulseBlock.includes('max-w-[175px] truncate') &&
        pulseBlock.includes('{tradePulse.label}'),
      'WatchBar pulse strip renders optional watch-market-contract-pill with mobile truncation guard'
    );

    const pulseButtons = extractJsxButtonOpenTags(pulseBlock);
    check(pulseButtons.length >= 7, `WatchBar pulse strip renders all interactive pills (${pulseButtons.length})`);
    for (let i = 0; i < pulseButtons.length; i++) {
      const btn = pulseButtons[i];
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(btn),
        `WatchBar pulse button #${i + 1} enforces >= 44px tap height`
      );
      check(
        btn.includes('whitespace-nowrap') && btn.includes('shrink-0'),
        `WatchBar pulse button #${i + 1} enforces whitespace-nowrap and shrink-0 for 390px/844x390 zero overflow`
      );
    }

    // 100% English UI guard across owned files
    for (const [label, src] of [
      ['src/components/EventDecisionModal.tsx', modalSrc],
      ['src/components/WatchBar.tsx', watchSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `100% English UI check passes for ${label}`);
    }

    // Entry JS bundle size budget <= 285 kB (and <= 280 kB)
    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 285, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 285 kB budget`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 18 Track 4 verified: EventDecisionModal Raider Commander Tactical Brief (buildRaiderParleyViewModel across calm, early raid, Flank Probe, Feint & Flank, and Fortified Parley Demand with exact Silver & peaceful withdrawal copy), WatchBar Day-1 watch-leader-decree-pill reactivity + optional calm-only watch-market-contract-pill (ready Artisan Contract & major Regional Market Boom), >=44px tap targets, 100% English & <=285 kB entry JS',
  };
}

export const runAllTests = runWave18RaiderParleyUiTests;
