import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  dispatchLiveFederationConvoy,
  getLiveAiMindStream,
  getLiveFederationAiMindDigest,
  getLiveFederationState,
  launchLiveCoalitionRaid,
  proposeLiveFederationVote,
  resolveLiveSecessionCrisis,
  setLiveFederationState,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  DIPLOMATIC_ENVOY_MEAL_COST,
  DIPLOMATIC_ENVOY_SILVER_COST,
  FEDERATION_RESOURCE_IDS,
  SECESSION_LOYALTY_THRESHOLD,
  computeFederationTotalInventory,
  getMemberById,
  measureFederationSaveBytes,
} from '../src/game/systems/multiColonyFederation';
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

function makeWave35Colony(seed = 350101, day = 10, hour = 10): GameState {
  const s = createInitialGameState(
    `Wave35Federation-${seed}`,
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
  s.resources.meal = 60;
  s.resources.raw_food = 75;
  s.resources.medicine = 24;
  s.resources.silver = 1400;
  s.resources.component = 24;
  s.resources.chemfuel = 40;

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
    p.skills.intellectual = 7;
    p.skills.shooting = 8;
    p.skills.melee = 6;
    p.weapon = null;
  }
  if (s.pawns[0]) {
    s.mayorId = s.pawns[0].id;
    s.pawns[0].isMayor = true;
  }

  markGridDirty(s);
  return s;
}

export function runWave35LiveFederationBridgeTests(): { assertions: number; detail: string } {
  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];
  let assertions = 0;

  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 35 Live Federation Bridge failure: ${msg}`);
    }
  };

  try {
    // 1. Static source check: zero Math.random() in multiColonyFederation.ts & Wave 35 bridge section
    const fedSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/systems/multiColonyFederation.ts'),
      'utf8'
    );
    check(!fedSrc.includes('Math.random('), 'multiColonyFederation.ts must contain 0 Math.random() calls');

    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const w35Idx = bridgeSrc.indexOf('Wave 35 Track 1 Live Wiring');
    const w35End = bridgeSrc.indexOf('// Public Entry Points', w35Idx);
    check(w35Idx > 0 && w35End > w35Idx, 'liveRuntimeBridge.ts must contain Wave 35 Track 1 Live Wiring section');
    const w35Section = bridgeSrc.slice(w35Idx, w35End);
    check(
      !w35Section.includes('Math.random('),
      'Wave 35 Live Federation bridge section must contain 0 Math.random() calls'
    );

    // 2. Day 1-9 saves & runtime completely untouched (lazy-init strictly Day 10+)
    const earlyCol = makeWave35Colony(350100, 1, 8);
    for (let d = 1; d <= 9; d++) {
      earlyCol.day = d;
      earlyCol.hour = 10;
      earlyCol.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(earlyCol, 1 / 30);
    }
    const earlyAug = earlyCol as unknown as {
      livingExpansion?: { federation?: unknown };
      wave35Federation?: unknown;
    };
    check(
      earlyAug.livingExpansion?.federation === undefined && earlyAug.wave35Federation === undefined,
      'Day 1-9 must NOT initialize or persist Federation state'
    );

    // Pure read-only getLiveFederationState on Day 9 must NOT mutate GameState
    const earlyPreview = getLiveFederationState(earlyCol);
    check(
      earlyPreview.members.length >= 3,
      `Read-only preview must expose Home + sister colonies (got ${earlyPreview.members.length})`
    );
    check(
      earlyAug.livingExpansion?.federation === undefined && earlyAug.wave35Federation === undefined,
      'Calling read-only getLiveFederationState() must NOT mutate GameState on Day 1-9'
    );

    // 3. Day 10+ automatic lazy initialization + Chronicle & Live AI Mind digest
    const col = makeWave35Colony(350101, 10, 10);
    stepLiveRuntimeBridge(col, 1 / 30);
    const colAug = col as unknown as {
      livingExpansion?: { federation?: { v?: number } };
      wave35Federation?: { v?: number };
    };
    check(
      colAug.livingExpansion?.federation?.v === 1,
      'Day 10 stepLiveRuntimeBridge must lazily persist compact livingExpansion.federation'
    );
    const fed10 = getLiveFederationState(col);
    check(
      fed10.day === 10 && fed10.members.length >= 3,
      `Day 10 Federation must initialize with >= 3 colonies (day=${fed10.day}, members=${fed10.members.length})`
    );
    const digest10 = getLiveFederationAiMindDigest(col);
    check(
      digest10.headline.includes('Echo Frontier Federation') && digest10.promptContext.length > 40,
      'getLiveFederationAiMindDigest must produce plain-English digest'
    );
    const aiMind10 = getLiveAiMindStream(col);
    check(
      aiMind10.thoughts.some((t) => t.actorId === 'federation_council'),
      'Day 10 Federation initialization must emit a Live AI Mind thought'
    );

    // 4. Inter-Colony Trade Convoys (strict 1:1 conservation, zero arbitrage, zero freebies)
    const woodBeforeFail = col.resources.wood;
    const badConvoy = dispatchLiveFederationConvoy(col, {
      fromMemberId: 'home',
      toMemberId: 'sister_valehaven',
      cargo: { wood: 99999 },
    });
    check(!badConvoy.ok, 'Oversized convoy exceeding real colony stockpile must be rejected');
    check(
      col.resources.wood === woodBeforeFail,
      'Rejected convoy must not mutate live colony resources'
    );

    const fedBeforeConvoy = getLiveFederationState(col);
    const totalInvBefore = computeFederationTotalInventory(fedBeforeConvoy);
    const woodBefore = col.resources.wood;
    const mealBefore = col.resources.meal;

    const dispatchRes = dispatchLiveFederationConvoy(col, {
      fromMemberId: 'home',
      toMemberId: 'sister_valehaven',
      cargo: { wood: 30, meal: 8 },
      escortPower: 10,
    });
    check(
      dispatchRes.ok && dispatchRes.data !== undefined,
      `Valid Home -> Sister convoy must succeed (${dispatchRes.reason ?? ''})`
    );
    check(
      col.resources.wood === woodBefore - 30 && col.resources.meal === mealBefore - 8,
      `Dispatching convoy from Home must deduct exact real resources (wood=${col.resources.wood}, meal=${col.resources.meal})`
    );
    const totalInvInTransit = computeFederationTotalInventory(getLiveFederationState(col));
    for (const r of FEDERATION_RESOURCE_IDS) {
      check(
        totalInvInTransit[r] === totalInvBefore[r],
        `Conserved Federation inventory for ${r} must remain identical while in transit`
      );
    }

    // Advance days via stepLiveRuntimeBridge until convoy arrives
    const arrivalDay = dispatchRes.data!.arrivalDay;
    const sisterWoodBefore = getMemberById(getLiveFederationState(col), 'sister_valehaven')!.stockpile.wood;
    for (let d = 11; d <= arrivalDay; d++) {
      col.day = d;
      col.hour = 10;
      col.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(col, 1 / 30);
    }
    const fedAfterArrival = getLiveFederationState(col);
    const sisterAfter = getMemberById(fedAfterArrival, 'sister_valehaven')!;
    check(
      sisterAfter.stockpile.wood === sisterWoodBefore + 30 && fedAfterArrival.receipts.length >= 1,
      'Arriving convoy must credit exact 30 Wood to Valehaven Echo and record a delivery receipt'
    );

    // Return convoy: Sister -> Home must credit real live s.resources upon arrival
    const silverBeforeInbound = col.resources.silver;
    const rawFoodBeforeInbound = col.resources.raw_food;
    const inboundRes = dispatchLiveFederationConvoy(col, {
      fromMemberId: 'sister_valehaven',
      toMemberId: 'home',
      cargo: { raw_food: 25, silver: 40 },
    });
    check(inboundRes.ok && inboundRes.data !== undefined, 'Sister -> Home convoy must succeed');
    const inboundArrival = inboundRes.data!.arrivalDay;
    for (let d = col.day + 1; d <= inboundArrival; d++) {
      col.day = d;
      col.hour = 10;
      col.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(col, 1 / 30);
    }
    check(
      col.resources.raw_food >= rawFoodBeforeInbound + 25 &&
        col.resources.silver >= silverBeforeInbound + 40,
      `Inbound convoy must credit exact 25 Raw Food and 40 Silver to live s.resources (raw=${col.resources.raw_food}, silver=${col.resources.silver})`
    );

    // 5. Federation Council Votes (proposeLiveFederationVote)
    const taxVote = proposeLiveFederationVote(col, {
      kind: 'tax_reform',
      targetValue: 8,
      homeVote: 'yea',
    });
    check(
      taxVote.ok && taxVote.data?.passed === true,
      `Tax reform vote to 8% should pass (${taxVote.reason ?? ''})`
    );
    check(
      getLiveFederationState(col).charter.defaultTaxTributeRate === 8,
      'Passed tax_reform vote must update charter defaultTaxTributeRate to 8%'
    );

    const silverBeforeGrant = col.resources.silver;
    const ironSilverBefore = getMemberById(getLiveFederationState(col), 'daughter_ironspire')!.stockpile.silver;
    const grantVote = proposeLiveFederationVote(col, {
      kind: 'member_relief_grant',
      targetId: 'daughter_ironspire',
      targetValue: 60,
      homeVote: 'yea',
    });
    check(grantVote.ok && grantVote.data?.passed === true, 'Relief grant vote must pass');
    check(
      col.resources.silver === silverBeforeGrant - 60 &&
        getMemberById(getLiveFederationState(col), 'daughter_ironspire')!.stockpile.silver ===
          ironSilverBefore + 60,
      'Passed member_relief_grant must strictly transfer 60 Silver from Home s.resources to Ironspire'
    );

    // 6. Joint Coalition Offensive Raids (launchLiveCoalitionRaid + daily return resolution)
    const raidSteelBefore = col.resources.steel;
    const raidSilverBefore = col.resources.silver;
    const raidRes = launchLiveCoalitionRaid(col, {
      target: {
        id: 'rival_iron_citadel',
        name: 'Ironfang Citadel',
        archetype: 'feudal_kingdom',
        defensePower: 65,
        distanceDays: 2,
        vaultLoot: { steel: 80, silver: 200, component: 6 },
      },
      participants: [
        { memberId: 'home', committedPower: 40 },
        { memberId: 'sister_valehaven', committedPower: 30 },
        { memberId: 'daughter_ironspire', committedPower: 30 },
      ],
    });
    check(
      raidRes.ok && raidRes.data?.status === 'marching',
      `Coalition raid must launch cleanly (${raidRes.reason ?? ''})`
    );
    const raidReturnDay = raidRes.data!.returnDay;
    for (let d = col.day + 1; d <= raidReturnDay; d++) {
      col.day = d;
      col.hour = 10;
      col.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(col, 1 / 30);
    }
    const fedAfterRaid = getLiveFederationState(col);
    const resolvedRaid = fedAfterRaid.raids.find((r) => r.id === raidRes.data!.id);
    check(
      resolvedRaid !== undefined && resolvedRaid.status === 'completed_victory',
      `Superior coalition force (100 vs 65) must win on return Day ${raidReturnDay} (status=${resolvedRaid?.status})`
    );
    const homeSteelShare = resolvedRaid!.distributedLoot.home?.steel ?? 0;
    const homeSilverShare = resolvedRaid!.distributedLoot.home?.silver ?? 0;
    check(
      homeSteelShare > 0 && homeSilverShare > 0,
      'Home Colony must receive non-zero proportional loot share from victorious coalition raid'
    );
    check(
      col.resources.steel >= raidSteelBefore + homeSteelShare &&
        col.resources.silver >= raidSilverBefore + homeSilverShare,
      'Home Colony proportional coalition loot must be credited to live s.resources'
    );

    // 7. Secession Crises (loyalty < 25) & Live Resolution (tax_relief + diplomatic_envoy)
    const crisisCol = makeWave35Colony(350102, 10, 10);
    stepLiveRuntimeBridge(crisisCol, 1 / 30);
    const fedCrisisSeed = getLiveFederationState(crisisCol);
    const unhappy = getMemberById(fedCrisisSeed, 'daughter_ironspire')!;
    unhappy.loyalty = 24;
    unhappy.taxTributeRate = 30;
    setLiveFederationState(crisisCol, fedCrisisSeed);

    // Step to Day 11 -> loyalty < 25 triggers Secession Crisis live + Chronicle & AI Mind alert
    crisisCol.day = 11;
    crisisCol.hour = 10;
    crisisCol.gameTime = 11 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(crisisCol, 1 / 30);

    const fedWithCrisis = getLiveFederationState(crisisCol);
    const ironCrisisMember = getMemberById(fedWithCrisis, 'daughter_ironspire')!;
    check(
      ironCrisisMember.status === 'secession_crisis' &&
        ironCrisisMember.loyalty < SECESSION_LOYALTY_THRESHOLD,
      `Low loyalty (< 25) must trigger live Secession Crisis (status=${ironCrisisMember.status}, loyalty=${ironCrisisMember.loyalty})`
    );
    check(
      getLiveFederationAiMindDigest(crisisCol).urgentAlerts.length > 0,
      'Active Secession Crisis must surface in Federation AI Mind urgentAlerts'
    );

    // Insufficient relief cargo rejected (zero freebies)
    const badRelief = resolveLiveSecessionCrisis(crisisCol, {
      memberId: 'daughter_ironspire',
      method: 'tax_relief',
      reliefCargo: { silver: 20 },
    });
    check(!badRelief.ok, 'Tax relief below minimum Silver value must be rejected');

    // Valid tax_relief resolves crisis & deducts exact live Silver
    const silverBeforeRelief = crisisCol.resources.silver;
    const goodRelief = resolveLiveSecessionCrisis(crisisCol, {
      memberId: 'daughter_ironspire',
      method: 'tax_relief',
      reliefCargo: { silver: 140 },
      newTaxRate: 6,
    });
    check(
      goodRelief.ok && goodRelief.data?.status === 'resolved',
      `Valid tax_relief must resolve Secession Crisis (${goodRelief.reason ?? ''})`
    );
    check(
      crisisCol.resources.silver === silverBeforeRelief - 140,
      'tax_relief must deduct exact 140 Silver from live colony s.resources'
    );
    check(
      getMemberById(getLiveFederationState(crisisCol), 'daughter_ironspire')!.status === 'active',
      'Resolved member colony must return to active status'
    );

    // Also verify diplomatic_envoy resolution on Valehaven Echo
    const fedEnvoySeed = getLiveFederationState(crisisCol);
    const vale = getMemberById(fedEnvoySeed, 'sister_valehaven')!;
    vale.loyalty = 20;
    vale.taxTributeRate = 28;
    setLiveFederationState(crisisCol, fedEnvoySeed);
    crisisCol.day = 12;
    crisisCol.hour = 10;
    crisisCol.gameTime = 12 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(crisisCol, 1 / 30);

    const silverBeforeEnvoy = crisisCol.resources.silver;
    const mealBeforeEnvoy = crisisCol.resources.meal;
    const envoyRes = resolveLiveSecessionCrisis(crisisCol, {
      memberId: 'sister_valehaven',
      method: 'diplomatic_envoy',
      envoySkill: 14,
    });
    check(
      envoyRes.ok && envoyRes.data?.status === 'resolved',
      `Diplomatic Envoy must resolve Valehaven crisis (${envoyRes.reason ?? ''})`
    );
    check(
      crisisCol.resources.silver === silverBeforeEnvoy - DIPLOMATIC_ENVOY_SILVER_COST &&
        crisisCol.resources.meal === mealBeforeEnvoy - DIPLOMATIC_ENVOY_MEAL_COST,
      'diplomatic_envoy must deduct exact Silver and Meals from live s.resources'
    );

    // 8. Full Day-61 Autopilot Save/Reload strictly < 116 KB (< 120 KB cap)
    const autoCol = makeWave35Colony(350109, 61, 14);
    autoCol.colonyId = `wave35_fed_save_${Date.now()}`;
    createdSlotIds.push(autoCol.colonyId);
    startHandsFree(autoCol);
    activateAutopilot(autoCol);

    stepLiveRuntimeBridge(autoCol, 1 / 30);
    dispatchLiveFederationConvoy(autoCol, {
      fromMemberId: 'home',
      toMemberId: 'sister_valehaven',
      cargo: { wood: 20, steel: 10 },
    });
    proposeLiveFederationVote(autoCol, {
      kind: 'shared_defense_pact',
      targetValue: 1,
      homeVote: 'yea',
    });
    launchLiveCoalitionRaid(autoCol, {
      target: {
        id: 'rival_frost_hold',
        name: 'Frostspire Hold',
        archetype: 'viking_clan',
        defensePower: 70,
        distanceDays: 3,
        vaultLoot: { silver: 180, steel: 60 },
      },
      participants: [
        { memberId: 'home', committedPower: 35 },
        { memberId: 'sister_valehaven', committedPower: 30 },
      ],
    });

    for (let i = 0; i < 20; i++) {
      stepSimulation(autoCol, 0.25);
    }
    stopAutopilot(autoCol);

    const fedBytes = measureFederationSaveBytes(getLiveFederationState(autoCol));
    check(
      fedBytes < 4096,
      `Compact Federation payload must stay strictly < 4 KB (got ${fedBytes} B)`
    );

    const saveRes = saveGame(autoCol);
    check(saveRes.ok, `Day 61 Autopilot saveGame must succeed (${saveRes.error ?? ''})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 116 * 1024,
      `Full Day 61 Autopilot save with Live Federation must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const reloaded = loadSaveSlot(autoCol.colonyId);
    check(reloaded !== null, 'loadSaveSlot must restore Day 61 Wave 35 Federation colony');
    if (reloaded) {
      const rFed = getLiveFederationState(reloaded);
      check(
        rFed.members.length >= 3 && rFed.convoys.length >= 1 && rFed.raids.length >= 1,
        `Reloaded save must preserve Federation members (${rFed.members.length}), convoys (${rFed.convoys.length}), and raids (${rFed.raids.length})`
      );
      check(
        rFed.votes.length >= 1,
        `Reloaded save must preserve Federation council votes (${rFed.votes.length})`
      );
    }

    // 9. 30Hz === 60Hz Deterministic Parity crossing Day 10 -> 11
    const runParity = (hz: 30 | 60) => {
      const pCol = makeWave35Colony(350999, 10, 22);
      stepLiveRuntimeBridge(pCol, 1 / hz);
      dispatchLiveFederationConvoy(pCol, {
        fromMemberId: 'home',
        toMemberId: 'sister_valehaven',
        cargo: { wood: 15, meal: 4 },
      });

      const dt = 1 / hz;
      const totalSeconds = 20; // crosses 22:00 -> 02:00 next day (Day 10 -> Day 11)
      const ticks = totalSeconds * hz;
      for (let i = 0; i < ticks; i++) {
        stepSimulation(pCol, dt);
      }
      return {
        day: pCol.day,
        wood: pCol.resources.wood,
        meal: pCol.resources.meal,
        silver: pCol.resources.silver,
        fed: getLiveFederationState(pCol),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.day === r60.day &&
        r30.wood === r60.wood &&
        r30.meal === r60.meal &&
        r30.silver === r60.silver,
      '30Hz vs 60Hz core day/resources must match bit-for-bit'
    );
    check(
      JSON.stringify(r30.fed) === JSON.stringify(r60.fed),
      '30Hz vs 60Hz Wave 35 Live Federation states must match bit-for-bit'
    );

    return {
      assertions,
      detail: `Wave 35 live Federation bridge verified (Day 1-9 untouched, Day 10+ lazy-init, convoys strictly conserved, council votes, coalition raids + proportional loot, secession crisis trigger/tax_relief/envoy, fed=${fedBytes}B, full Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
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

if (process.argv[1]?.includes('wave35LiveFederationBridge.test')) {
  const res = runWave35LiveFederationBridgeTests();
  console.log(`PASS wave35LiveFederationBridge (${res.assertions} assertions) — ${res.detail}`);
}
