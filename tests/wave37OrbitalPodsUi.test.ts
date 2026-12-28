import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave37OrbitalPodsViewModel,
  callWave37AlliedFactionAction,
  executeWave37OrbitalTradeAction,
  hailWave37OrbitalShipAction,
  launchWave37TransportPodAction,
  ResearchTradeModal,
} from '../src/components/ResearchTradeModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALLIED_CALL_GOODWILL_COST,
  ALLIED_CALL_SILVER_FEE,
  CHEMFUEL_PER_TILE,
  COMMS_CONSOLE_POWER_W,
  ORBITAL_TRADE_BEACON_POWER_W,
  buildCommsStructure,
  calculatePodFuelCost,
  createInitialCommsOrbitalPodsState,
  generateOrbitalTradeShip,
  refuelPodLauncher,
  type CommsOrbitalPodsState,
} from '../src/game/systems/commsOrbitalPods';
import type { GameState } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:comms_console|orbital_trade_beacon|pod_launcher|transport_pod|bulk_goods|combat_supplier|exotic_goods|prosthetics_trader|gift_pod|emergency_supply_drop|rapid_assault_pod|request_trade_caravan|request_military_aid|request_supply_escort|raw_food|flak_vest|assault_rifle|charge_rifle|emp_grenades|advanced_component|glitterworld_medicine|psychic_soothe_pulser|ai_persona_core|simple_prosthetic_arm|bionic_arm|bionic_leg|bionic_eye|archotech_implant|outlander_union|iron_pact|sable_guild|echo_sister_city|frontier_raider_camp)\b/i;

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed: ${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`
    );
  }
}

function stripHtmlToVisibleText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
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

type Wave37TestState = GameState & {
  livingExpansion?: {
    commsOrbital?: CommsOrbitalPodsState;
  };
};

function makePoweredOrbitalColony(seed = 370201): Wave37TestState {
  const s = runWithClock({ rng: seed, sequence: 37, remainder: 0 }, () =>
    createInitialGameState(
      'Orbital Watch',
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
  ) as Wave37TestState;

  s.day = 12;
  s.hour = 11;
  s.gameTime = 5000;
  s.speed = 1;
  s.season = 'summer';
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.nextEventAt = 1e7;
  s.crashPods = [];
  s.alerts = [];
  s.eventHistory = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = undefined;
    p.x = 22.5 + i;
    p.y = 22.5;
    p.hp = p.maxHp;
    p.mood = 80;
    p.skills.intellectual = i === 0 ? 10 : 4;
    p.skills.shooting = i === 1 ? 9 : 4;
  }

  for (const row of s.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
    }
  }

  // Powered solar + battery grid
  s.tiles[20][20].structure = {
    type: 'solar_panel',
    hp: STRUCTURES.solar_panel.maxHp,
    maxHp: STRUCTURES.solar_panel.maxHp,
  };
  s.tiles[20][21].structure = {
    type: 'battery',
    hp: STRUCTURES.battery.maxHp,
    maxHp: STRUCTURES.battery.maxHp,
  };
  s.batteryCharge = 450;

  Object.assign(s.resources, {
    wood: 140,
    steel: 240,
    stone: 120,
    raw_food: 50,
    meal: 16,
    medicine: 12,
    silver: 600,
    component: 10,
    chemfuel: 90,
  });

  // Build Comms Console, Orbital Trade Beacon, and 3 Pod Launchers with mounted Pods & Chemfuel
  let comms = createInitialCommsOrbitalPodsState({ seed, day: 12 });
  let buildBag = { steel: 900, component: 30, chemfuel: 300 };
  const unlocked = ['electricity', 'transport_pods'] as const;

  const consoleRes = buildCommsStructure(comms, {
    id: 'comms_console',
    x: 20,
    y: 22,
    unlockedTechs: unlocked,
    resources: buildBag,
  });
  assert(consoleRes.ok, `setup comms_console failed: ${consoleRes.reason}`);
  comms = consoleRes.state;
  buildBag = { ...buildBag, ...consoleRes.resources };

  const beaconRes = buildCommsStructure(comms, {
    id: 'orbital_trade_beacon',
    x: 21,
    y: 22,
    unlockedTechs: unlocked,
    resources: buildBag,
  });
  assert(beaconRes.ok, `setup orbital_trade_beacon failed: ${beaconRes.reason}`);
  comms = beaconRes.state;
  buildBag = { ...buildBag, ...beaconRes.resources };

  for (let i = 0; i < 3; i += 1) {
    const launcherRes = buildCommsStructure(comms, {
      id: 'pod_launcher',
      x: 24 + i,
      y: 22,
      unlockedTechs: unlocked,
      resources: buildBag,
    });
    assert(launcherRes.ok, `setup pod_launcher #${i + 1} failed: ${launcherRes.reason}`);
    comms = launcherRes.state;
    buildBag = { ...buildBag, ...launcherRes.resources };

    const podRes = buildCommsStructure(comms, {
      id: 'transport_pod',
      x: 24 + i,
      y: 22,
      launcherUid: launcherRes.uid,
      unlockedTechs: unlocked,
      resources: buildBag,
    });
    assert(podRes.ok, `setup transport_pod #${i + 1} failed: ${podRes.reason}`);
    comms = podRes.state;
    buildBag = { ...buildBag, ...podRes.resources };

    const fuelRes = refuelPodLauncher(comms, {
      launcherUid: launcherRes.uid!,
      chemfuelAmount: 60,
      resources: buildBag,
    });
    assert(fuelRes.ok, `setup refuel launcher #${i + 1} failed: ${fuelRes.reason}`);
    comms = fuelRes.state;
    buildBag = { ...buildBag, ...fuelRes.resources };
  }

  // Place a deterministic passing Bulk Goods orbital ship in orbit on Day 12 (departs Day 14 -> 2d left)
  comms.activeShip = generateOrbitalTradeShip(seed, 0, 12);
  comms.currentDay = 12;

  s.livingExpansion = {
    commsOrbital: comms,
  };

  markGridDirty(s);
  return s;
}

export function runWave37OrbitalPodsUiTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assert(cond, msg);
    assertions += 1;
  };
  const checkEq = <T,>(actual: T, expected: T, msg: string) => {
    assertEqual(actual, expected, msg);
    assertions += 1;
  };

  console.log('Wave 37 Track 2 — Orbital Trade Ships, Comms Console & Transport Pods UI Tests');

  // 1. Pure zero-mutation view model on rich, sparse/legacy, and unpowered states
  {
    const rich = makePoweredOrbitalColony(370201);
    const snapshotBefore = JSON.stringify(rich);
    const vm = buildWave37OrbitalPodsViewModel(rich);
    const snapshotAfter = JSON.stringify(rich);

    checkEq(snapshotAfter, snapshotBefore, 'buildWave37OrbitalPodsViewModel performs ZERO mutations on rich state');
    check(vm.fromLiveExpansion, 'reads livingExpansion.commsOrbital when present');
    check(vm.gridPowered, 'detects powered colony grid');
    checkEq(vm.commsConsole.powerW, COMMS_CONSOLE_POWER_W, 'Comms Console reports 200W');
    check(vm.commsConsole.powered, 'Comms Console is online when grid powered');
    checkEq(vm.orbitalBeacon.powerW, ORBITAL_TRADE_BEACON_POWER_W, 'Orbital Trade Beacon reports 40W');
    check(vm.orbitalBeacon.powered, 'Orbital Trade Beacon is online when grid powered');
    checkEq(
      vm.totalCommsPowerDrawW,
      COMMS_CONSOLE_POWER_W + ORBITAL_TRADE_BEACON_POWER_W,
      'Total comms power draw equals 240W'
    );
    check(vm.ship !== null, 'active passing orbital ship is surfaced');
    checkEq(vm.ship!.daysRemaining, 2, 'orbital ship shows 2d remaining');
    check(vm.offers.length >= 4, `orbital ship exposes offers (got ${vm.offers.length})`);
    for (const offer of vm.offers) {
      check(
        offer.buyPrice > offer.sellPrice && offer.zeroArbitrageValid && offer.spreadSilver >= 1,
        `zero-arbitrage holds for ${offer.label} (buy=${offer.buyPrice} > sell=${offer.sellPrice})`
      );
    }

    // Sparse/legacy state without livingExpansion
    const sparse = { day: 4, resources: { silver: 50 } } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const vmSparse = buildWave37OrbitalPodsViewModel(sparse);
    checkEq(JSON.stringify(sparse), sparseBefore, 'buildWave37OrbitalPodsViewModel performs ZERO mutations on sparse state');
    check(!vmSparse.fromLiveExpansion, 'sparse state uses read-only fallback');
    checkEq(vmSparse.commsConsole.powered, false, 'sparse state comms console not powered');
    checkEq(vmSparse.ship, null, 'sparse state has no active orbital ship');

    // Unpowered blackout state disables hailing, trading, and allied calls
    const blackout = makePoweredOrbitalColony(370202);
    blackout.tiles[20][20].structure = null;
    blackout.tiles[20][21].structure = null;
    blackout.batteryCharge = 0;
    markGridDirty(blackout);
    const vmBlackout = buildWave37OrbitalPodsViewModel(blackout);
    check(!vmBlackout.gridPowered, 'blackout state reports grid offline');
    check(!vmBlackout.commsConsole.powered, 'Comms Console offline during blackout');
    check(!vmBlackout.orbitalBeacon.powered, 'Orbital Beacon offline during blackout');
    check(vmBlackout.ship !== null && !vmBlackout.ship.canHail, 'cannot hail orbital ship during blackout');
    check(
      vmBlackout.offers.every((o) => !o.canBuy && !o.canSell),
      'all orbital drop-pod trades blocked during blackout'
    );
  }

  // 2. 1-Tap Hail & Zero-Arbitrage Buy/Sell Drop-Pod Actions
  {
    const s = makePoweredOrbitalColony(370203);
    const hailRes = hailWave37OrbitalShipAction(s);
    check(hailRes.ok, `hailWave37OrbitalShipAction succeeded: ${hailRes.message}`);
    check(s.livingExpansion!.commsOrbital!.activeShip!.hailed === true, 'activeShip marked hailed');

    const vmBefore = buildWave37OrbitalPodsViewModel(s);
    const tradeable = vmBefore.offers.find((o) => o.canBuy && o.canSell && o.itemId === 'steel') ??
      vmBefore.offers.find((o) => o.canBuy && o.canSell);
    check(Boolean(tradeable), 'found a tradeable colony staple offer');

    const itemId = tradeable!.itemId;
    const silverStart = s.resources.silver;
    const shipSilverStart = s.livingExpansion!.commsOrbital!.activeShip!.silverReserve;
    const itemStart = (s.resources as Record<string, number>)[itemId];

    const buyRes = executeWave37OrbitalTradeAction(s, 'buy', itemId, 1);
    check(buyRes.ok, `1-tap orbital buy succeeded: ${buyRes.message}`);
    checkEq(s.resources.silver, silverStart - tradeable!.buyPrice, 'colony Silver debited exact buyPrice');
    checkEq(
      s.livingExpansion!.commsOrbital!.activeShip!.silverReserve,
      shipSilverStart + tradeable!.buyPrice,
      'ship Silver reserve credited exact buyPrice'
    );
    checkEq((s.resources as Record<string, number>)[itemId], itemStart + 1, 'colony item incremented by 1');

    const sellRes = executeWave37OrbitalTradeAction(s, 'sell', itemId, 1);
    check(sellRes.ok, `1-tap orbital sell succeeded: ${sellRes.message}`);
    check(
      s.resources.silver < silverStart,
      `round-trip buy+sell strictly loses Silver (zero arbitrage: ${s.resources.silver} < ${silverStart})`
    );
    checkEq(
      s.resources.silver + s.livingExpansion!.commsOrbital!.activeShip!.silverReserve,
      silverStart + shipSilverStart,
      'total Silver strictly conserved across colony + ship'
    );
  }

  // 3. Call Allied Faction (15 Goodwill or 60 Silver, zero freebies)
  {
    const s = makePoweredOrbitalColony(370204);
    const vm = buildWave37OrbitalPodsViewModel(s);
    checkEq(vm.alliedCall.goodwillCost, ALLIED_CALL_GOODWILL_COST, 'Goodwill cost is 15');
    checkEq(vm.alliedCall.silverFee, ALLIED_CALL_SILVER_FEE, 'Silver escort fee is 60');

    const outlanderBefore = s.livingExpansion!.commsOrbital!.factions.find((f) => f.id === 'outlander_union')!;
    const callGw = callWave37AlliedFactionAction(s, 'outlander_union', 'request_trade_caravan', 'goodwill');
    check(callGw.ok, `allied call via 15 Goodwill succeeded: ${callGw.message}`);
    const outlanderAfter = s.livingExpansion!.commsOrbital!.factions.find((f) => f.id === 'outlander_union')!;
    checkEq(
      outlanderAfter.goodwill,
      outlanderBefore.goodwill - ALLIED_CALL_GOODWILL_COST,
      'allied call debited exact 15 Goodwill'
    );

    const silverBefore = s.resources.silver;
    const callSilver = callWave37AlliedFactionAction(s, 'iron_pact', 'request_military_aid', 'silver');
    check(callSilver.ok, `allied call via 60 Silver succeeded: ${callSilver.message}`);
    checkEq(s.resources.silver, silverBefore - ALLIED_CALL_SILVER_FEE, 'allied call debited exact 60 Silver');

    // Non-allied faction blocked
    const callNonAllied = callWave37AlliedFactionAction(s, 'sable_guild', 'request_trade_caravan', 'silver');
    check(!callNonAllied.ok, 'non-allied faction call cleanly rejected');
  }

  // 4. 1-Tap Chemfuel Transport Pod Launch (2.25/tile) for Gift Pod / Emergency Supply Drop / Rapid Assault
  {
    const s = makePoweredOrbitalColony(370205);
    const vm = buildWave37OrbitalPodsViewModel(s);
    checkEq(vm.transportPods.chemfuelPerTile, CHEMFUEL_PER_TILE, 'Transport Pod rate is 2.25 Chemfuel/tile');
    checkEq(vm.transportPods.readyLauncherCount, 3, '3 ready pod launchers mounted');
    checkEq(vm.transportPods.missions.length, 3, '3 transport pod mission presets exposed');

    const giftPreset = vm.transportPods.missions.find((m) => m.kind === 'gift_pod')!;
    const reliefPreset = vm.transportPods.missions.find((m) => m.kind === 'emergency_supply_drop')!;
    const assaultPreset = vm.transportPods.missions.find((m) => m.kind === 'rapid_assault_pod')!;

    checkEq(giftPreset.fuelCost, calculatePodFuelCost(giftPreset.distanceTiles), 'Gift Pod fuel matches 2.25/tile');
    checkEq(reliefPreset.fuelCost, calculatePodFuelCost(reliefPreset.distanceTiles), 'Supply Drop fuel matches 2.25/tile');
    checkEq(assaultPreset.fuelCost, calculatePodFuelCost(assaultPreset.distanceTiles), 'Rapid Assault fuel matches 2.25/tile');
    check(giftPreset.canLaunch && reliefPreset.canLaunch && assaultPreset.canLaunch, 'all 3 pod missions ready');

    const steelBefore = s.resources.steel;
    const giftRes = launchWave37TransportPodAction(s, 'gift_pod');
    check(giftRes.ok, `Gift Pod launch succeeded: ${giftRes.message}`);
    checkEq(s.resources.steel, steelBefore - 10, 'Gift Pod debited real 10 Steel');

    const mealBefore = s.resources.meal;
    const medBefore = s.resources.medicine;
    const reliefRes = launchWave37TransportPodAction(s, 'emergency_supply_drop');
    check(reliefRes.ok, `Emergency Supply Drop launch succeeded: ${reliefRes.message}`);
    checkEq(s.resources.meal, mealBefore - 4, 'Supply Drop debited real 4 Meals');
    checkEq(s.resources.medicine, medBefore - 2, 'Supply Drop debited real 2 Medicine');

    const assaultRes = launchWave37TransportPodAction(s, 'rapid_assault_pod');
    check(assaultRes.ok, `Rapid Assault Pod launch succeeded: ${assaultRes.message}`);

    // All 3 pods consumed -> 4th launch must fail (zero freebies)
    const emptyLaunch = launchWave37TransportPodAction(s, 'gift_pod');
    check(!emptyLaunch.ok, 'launch with no remaining mounted pod is rejected (zero freebies)');
  }

  // 5. SSR via react-dom/server.browser: 100% English & zero raw snake_case
  {
    const s = makePoweredOrbitalColony(370206);
    const vm = buildWave37OrbitalPodsViewModel(s);
    const html = renderToStaticMarkup(
      React.createElement(ResearchTradeModal, {
        state: s,
        initialTab: 'trade',
        onClose: () => {},
        onMutate: () => {},
      })
    );

    check(html.includes('data-testid="wave37-orbital-pods-section"'), 'SSR renders Wave 37 Orbital & Pods section');
    check(html.includes('data-testid="wave37-comms-power-card"'), 'SSR renders Comms Console & Beacon power card');
    check(html.includes('data-testid="wave37-orbital-ship-card"'), 'SSR renders Orbital Trade Ship card');
    check(html.includes('data-testid="wave37-allied-comms-card"'), 'SSR renders Call Allied Factions card');
    check(html.includes('data-testid="wave37-transport-pods-card"'), 'SSR renders Transport Pods card');
    check(html.includes('200W') && html.includes('40W'), 'SSR renders 200W Comms Console & 40W Orbital Beacon');
    check(html.includes(vm.ship!.name), `SSR renders passing Orbital Ship name (${vm.ship!.name})`);
    check(html.includes(vm.ship!.archetypeLabel), `SSR renders ship archetype (${vm.ship!.archetypeLabel})`);
    check(html.includes('2.25 Chemfuel/tile'), 'SSR renders 2.25 Chemfuel/tile rate');
    check(html.includes('Gift Pod'), 'SSR renders Gift Pod mission');
    check(html.includes('Emergency Supply Drop'), 'SSR renders Emergency Supply Drop mission');
    check(html.includes('Rapid Assault'), 'SSR renders Rapid Assault mission');

    const visibleText = stripHtmlToVisibleText(html);
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(visibleText),
      'SSR visible text is 100% English'
    );
    const snakeMatch = visibleText.match(RAW_SNAKE_LEAK_RE);
    check(!snakeMatch, `SSR visible text has zero raw snake_case leaks (found: ${snakeMatch?.[0] ?? 'none'})`);
  }

  // 6. Static regression guards: Suite 232 pgBlock intact, mobile-first flex-col sm:flex-row, >=44px, disabled:text-slate-400, 0 Math.random()
  {
    const modalPath = path.resolve(process.cwd(), 'src/components/ResearchTradeModal.tsx');
    const modalSource = fs.readFileSync(modalPath, 'utf8');

    // Suite 232 pgBlock guard
    const pgStart = modalSource.indexOf('const PowerGridBreakdownCard');
    const pgEnd = modalSource.indexOf('function formatTimer', pgStart);
    check(pgStart > 0 && pgEnd > pgStart, 'PowerGridBreakdownCard precedes function formatTimer');
    const pgButtons = extractJsxButtonOpenTags(modalSource.slice(pgStart, pgEnd));
    checkEq(pgButtons.length, 2, 'Suite 232 pgBlock retains exactly 2 action buttons');

    // Wave 37 section placed AFTER export const ResearchTradeModal
    const modalStart = modalSource.indexOf('export const ResearchTradeModal');
    const wave37Start = modalSource.indexOf('export const Wave37OrbitalPodsSection');
    check(wave37Start > modalStart, 'Wave37OrbitalPodsSection is placed AFTER export const ResearchTradeModal');

    const wave37Source = modalSource.slice(wave37Start);
    check(
      wave37Source.includes('flex-col sm:flex-row'),
      'Wave37OrbitalPodsSection uses mobile-first flex-col sm:flex-row layout'
    );
    check(!wave37Source.includes('Math.random('), 'Wave37OrbitalPodsSection uses 0 Math.random()');

    const buttons = extractJsxButtonOpenTags(wave37Source);
    check(buttons.length >= 6, `Wave37OrbitalPodsSection has interactive buttons (got ${buttons.length})`);
    for (let i = 0; i < buttons.length; i += 1) {
      check(buttons[i].includes('min-h-[44px]'), `Wave 37 button #${i + 1} enforces min-h-[44px]`);
      check(
        buttons[i].includes('disabled:text-slate-400'),
        `Wave 37 button #${i + 1} enforces disabled:text-slate-400`
      );
    }

    // Zero new imports from liveRuntimeBridge.ts
    check(
      !modalSource.includes('liveRuntimeBridge'),
      'ResearchTradeModal.tsx has zero dependency on liveRuntimeBridge.ts'
    );
  }

  const summary =
    `Wave 37 Track 2 Orbital Trade Ships, Comms Console & Chemfuel Transport Pods UI verified (${assertions} assertions): ` +
    'pure zero-mutation buildWave37OrbitalPodsViewModel (rich, sparse/legacy & blackout), ' +
    'Comms Console 200W & Orbital Beacon 40W power telemetry, passing Orbital Ship hailing & 1-tap zero-arbitrage buy/sell drop-pod exchange, ' +
    'Call Allied Factions (15 Goodwill or 60 Silver), 1-tap Chemfuel Transport Pod Launch (2.25/tile) for Gift Pod / Emergency Supply Drop / Rapid Assault, ' +
    'SSR via react-dom/server.browser, Suite 232 pgBlock intact, flex-col sm:flex-row, >=44px tap targets, disabled:text-slate-400, 100% English & zero raw snake_case.';

  console.log(`All Wave 37 Track 2 UI tests passed (${assertions} assertions)!`);
  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave37OrbitalPodsUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave37OrbitalPodsUi.test.ts')
) {
  const res = runWave37OrbitalPodsUiTests();
  console.log(`PASS wave37OrbitalPodsUi (${res.assertions} assertions): ${res.summary}`);
}
