import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave45MaritimePortViewModel,
  executeWave45MaritimeTradeAction,
  resolveWave45VikingParleyAction,
  WorldModal,
} from '../src/components/WorldModal';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  CLIMATE_TRADE_SHOCK_IDS,
  createMaritimeTradePoliticsState,
  executeMaritimeTrade,
  MARITIME_COMMODITY_IDS,
  stepMaritimeTradePoliticsDay,
  type ClimateTradeShockId,
  type ColonyMaritimeInventory,
  type MaritimeTradePoliticsState,
} from '../src/game/systems/maritimeTradePolitics';
import type { GameState } from '../src/game/types';

type StateWithLivingMaritime = GameState & {
  livingExpansion?: {
    maritimePolitics?: MaritimeTradePoliticsState;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|laut|perdagangan)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:calm_seas|trade_wind_boom|sea_fog_blockade|harvest_glut|iron_shortage|crash_warning|pay_tribute|defend_clash|federation_escort|northern_federation|hanseatic_league|sunward_charter|hanseatic_timber_cog|ironclad_foundry_barge|archivist_caravel|freeport_guild_galleon|no_galleon_docked|insufficient_tribute|tribute_paid|raiders_repelled|coast_breached)\b/;

function makeTestColony(seed = 450401, day = 16): StateWithLivingMaritime {
  const s = runWithClock({ rng: seed, sequence: 4504, remainder: 0 }, () =>
    createInitialGameState(
      'Harborwatch',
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
  ) as StateWithLivingMaritime;
  s.day = day;
  s.hour = 11;
  s.gameTime = day * SECONDS_PER_DAY;
  s.weather = { type: 'clear', endsAt: (day + 2) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  while (s.pawns.length < 5 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: `harbor-guard-${s.pawns.length + 1}`,
      name: `Guard ${s.pawns.length + 1}`,
      skills: { ...base.skills },
      needs: { ...base.needs },
    });
  }
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp || 100;
    p.skills.shooting = Math.max(9, p.skills.shooting);
    p.skills.melee = Math.max(8, p.skills.melee);
  }
  Object.assign(s.resources, {
    wood: 320,
    stone: 260,
    steel: 240,
    raw_food: 90,
    meal: 160,
    medicine: 30,
    silver: 1800,
    component: 24,
    chemfuel: 200,
  });
  (s.resources as unknown as Record<string, number>).books = 18;
  return s;
}

function makeRichMaritimeState(
  seed = 450499,
  day = 16,
  opts?: {
    withRaid?: boolean;
    saturateTimber?: boolean;
    shockId?: ClimateTradeShockId;
    noGalleon?: boolean;
  }
): MaritimeTradePoliticsState {
  const m = createMaritimeTradePoliticsState(seed, Math.max(1, day - 6));

  if (opts?.withRaid) {
    for (let d = m.day + 1; d <= day + 8 && !m.activeVikingRaid; d += 1) {
      stepMaritimeTradePoliticsDay(m, {
        day: d,
        colonyWealth: 4500,
        colonyDefensePower: 140,
      });
    }
    if (!m.activeVikingRaid) {
      m.activeVikingRaid = {
        raidId: 7,
        clanName: 'Ironfjord Reavers',
        warlordName: 'Jarl Torsten',
        longshipCount: 3,
        raiderForce: 145,
        arrivedDay: day,
        deadlineDay: day + 2,
        tributeSilver: 480,
        tributeCommodity: 'timber',
        tributeCommodityQty: 24,
      };
    }
    m.day = day;
  }

  if (opts?.noGalleon) {
    m.activeGalleon = null;
    m.nextGalleonArrivalDay = day + 2;
  } else if (!m.activeGalleon) {
    const fresh = createMaritimeTradePoliticsState(seed + 1, day);
    m.activeGalleon = fresh.activeGalleon;
  }

  if (opts?.shockId) {
    m.activeShock = {
      id: opts.shockId,
      startedDay: day,
      remainingDays: 3,
      intensity: 2,
    };
  }

  if (opts?.saturateTimber && m.activeGalleon) {
    m.activeGalleon.silverPurse = Math.max(m.activeGalleon.silverPurse, 5000);
    const inv: ColonyMaritimeInventory = {
      silver: 1000,
      timber: 500,
      steel: 100,
      books: 20,
      components: 20,
    };
    executeMaritimeTrade(m, {
      side: 'sell',
      commodity: 'timber',
      quantity: 170,
      inventory: inv,
      day,
    });
  }

  return m;
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<button', cursor);
    if (start === -1) break;
    let i = start + 7;
    let braceDepth = 0;
    let quote: string | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') {
          quote = ch;
        } else if (ch === '{') {
          braceDepth += 1;
        } else if (ch === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (ch === '>' && braceDepth === 0) {
          tags.push(source.slice(start, i + 1));
          cursor = i + 1;
          break;
        }
      }
      i += 1;
    }
    if (i >= source.length) break;
  }
  return tags;
}

export async function runWave45MaritimePortUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, label: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 45 Maritime Port UI assertion failed: ${label}`);
    }
  };

  // =========================================================================
  // 1. Pure Zero-Mutation View-Model on Fallback Snapshot (No livingExpansion)
  // =========================================================================
  {
    const s = makeTestColony(450401, 12);
    const before = JSON.stringify(s);
    const vm = buildWave45MaritimePortViewModel(s);
    const after = JSON.stringify(s);

    check(
      before === after,
      'buildWave45MaritimePortViewModel performs ZERO mutations when maritimePolitics is absent'
    );
    check(
      vm.isLiveState === false && vm.day === 12,
      'Fallback snapshot reports isLiveState=false and preserves colony day'
    );
    check(
      vm.galleon.docked === true &&
        typeof vm.galleon.name === 'string' &&
        vm.galleon.name.length > 0 &&
        vm.galleon.stayCountdownLabel.includes('Departs in'),
      'Fallback snapshot docks a rotating Merchant Galleon with ship name and stay countdown'
    );
    check(
      vm.quotes.length === MARITIME_COMMODITY_IDS.length,
      'View-model exposes quotes for all 4 maritime commodities'
    );
    for (const q of vm.quotes) {
      check(
        q.buyPrice > q.sellPrice && q.spreadSilver >= 1,
        `Zero-arbitrage invariant holds for ${q.id}: buy (${q.buyPrice}) > sell (${q.sellPrice})`
      );
      check(
        q.marketCapMultiplier === 1.0 && q.marketCapPct === 100 && q.alertLevel === 'normal',
        `Fresh fallback ${q.id} starts at 100% balanced market-cap`
      );
    }
    check(
      vm.vikingRaid.active === false && vm.vikingRaid.deadlineLabel === 'Coastal waters clear',
      'Fallback snapshot starts with coastal waters clear'
    );
    check(
      vm.climateShock.id === 'calm_seas' &&
        vm.climateShock.label === 'Calm Seas' &&
        vm.climateShock.isActiveShock === false,
      'Fallback snapshot starts with Calm Seas weather banner'
    );
    check(
      vm.marketSpeculation.hasAlert === false &&
        vm.marketSpeculation.badgeLabel === 'Market Balanced' &&
        vm.marketSpeculation.lowestMultiplierPct === 100,
      'Fallback snapshot reports Market Balanced (100%)'
    );
  }

  // =========================================================================
  // 2. Live State Zero-Mutation + Docked Galleon Trade & Shortfall Guards
  // =========================================================================
  {
    const s = makeTestColony(450410, 16);
    const live = makeRichMaritimeState(450411, 16, {
      withRaid: false,
      shockId: 'trade_wind_boom',
    });
    s.livingExpansion = { maritimePolitics: live };

    const beforeVm = JSON.stringify(s);
    const vm = buildWave45MaritimePortViewModel(s);
    const afterVm = JSON.stringify(s);

    check(
      beforeVm === afterVm,
      'buildWave45MaritimePortViewModel performs ZERO mutations on live maritimePolitics state'
    );
    check(
      vm.isLiveState === true &&
        vm.climateShock.id === 'trade_wind_boom' &&
        vm.climateShock.label === 'Trade Wind Boom' &&
        vm.climateShock.tone === 'boom',
      'Live view-model reads Trade Wind Boom shock cleanly'
    );

    const silverBeforeBuy = s.resources.silver;
    const woodBeforeBuy = s.resources.wood;
    const buyRes = executeWave45MaritimeTradeAction(s, 'buy', 'timber', 10);
    check(
      buyRes.ok === true &&
        buyRes.quantity === 10 &&
        buyRes.totalSilver > 0 &&
        s.resources.silver === silverBeforeBuy - buyRes.totalSilver &&
        s.resources.wood === woodBeforeBuy + 10,
      'executeWave45MaritimeTradeAction buys Bulk Timber with real silver deduction'
    );

    const silverBeforeSell = s.resources.silver;
    const woodBeforeSell = s.resources.wood;
    const sellRes = executeWave45MaritimeTradeAction(s, 'sell', 'timber', 10);
    check(
      sellRes.ok === true &&
        sellRes.quantity === 10 &&
        sellRes.totalSilver < buyRes.totalSilver &&
        s.resources.silver === silverBeforeSell + sellRes.totalSilver &&
        s.resources.wood === woodBeforeSell - 10,
      'Zero-arbitrage trade verified: selling 10 Timber yields strictly less silver than buying 10 Timber'
    );

    // Shortfall guard: colony has 0 silver -> buy must reject with zero mutation
    s.resources.silver = 0;
    const vmBroke = buildWave45MaritimePortViewModel(s);
    const timberQuote = vmBroke.quotes.find((q) => q.id === 'timber')!;
    check(
      timberQuote.canBuy === false &&
        Boolean(timberQuote.buyDisabledReason?.includes('Need')),
      'Buy button disables with clear Silver shortfall reason when colony silver is 0'
    );
    const failedBuy = executeWave45MaritimeTradeAction(s, 'buy', 'timber', 10);
    check(
      failedBuy.ok === false && s.resources.silver === 0,
      'executeWave45MaritimeTradeAction rejects silver shortfall without mutating resources'
    );

    // No galleon docked state
    const noShipState = makeTestColony(450412, 16);
    noShipState.livingExpansion = {
      maritimePolitics: makeRichMaritimeState(450412, 16, { noGalleon: true }),
    };
    const noShipVm = buildWave45MaritimePortViewModel(noShipState);
    check(
      noShipVm.galleon.docked === false &&
        noShipVm.galleon.stayCountdownLabel.includes('Next vessel in') &&
        noShipVm.quotes.every(
          (q) =>
            !q.canBuy &&
            !q.canSell &&
            q.buyDisabledReason === 'No vessel docked' &&
            q.sellDisabledReason === 'No vessel docked'
        ),
      'No-galleon state disables all Buy/Sell buttons with clear countdown and reason'
    );
  }

  // =========================================================================
  // 3. Viking Longship Sea-Raider Card, Shortfall Guards, Parley & Defense Clash
  // =========================================================================
  {
    const s = makeTestColony(450420, 18);
    const live = makeRichMaritimeState(450421, 18, {
      withRaid: true,
      shockId: 'sea_fog_blockade',
    });
    s.livingExpansion = { maritimePolitics: live };

    const vm = buildWave45MaritimePortViewModel(s);
    check(
      vm.vikingRaid.active === true &&
        Boolean(vm.vikingRaid.clanName) &&
        Boolean(vm.vikingRaid.warlordName) &&
        vm.vikingRaid.longshipCount >= 1,
      'Active Viking Longship Sea-Raider card populates clan name, warlord, and longships'
    );
    check(
      vm.vikingRaid.effectiveRaiderForce > vm.vikingRaid.baseRaiderForce &&
        vm.climateShock.raiderForceBonusPct === 10,
      'Sea Fog Blockade raises effective Viking raid power by +10% (zero enemy nerfs)'
    );

    // Shortfall guard on Tribute Parley
    const poorState = makeTestColony(450422, 18);
    poorState.resources.silver = 10;
    poorState.resources.wood = 0;
    poorState.resources.steel = 0;
    poorState.resources.component = 0;
    (poorState.resources as unknown as Record<string, number>).books = 0;
    poorState.livingExpansion = {
      maritimePolitics: makeRichMaritimeState(450421, 18, { withRaid: true }),
    };
    const poorVm = buildWave45MaritimePortViewModel(poorState);
    check(
      poorVm.vikingRaid.canPayTribute === false &&
        Boolean(poorVm.vikingRaid.tributeShortfallReason?.includes('Short')),
      'Viking Tribute Parley disables with shortfall reason when silver/goods are insufficient'
    );
    const beforeReject = JSON.stringify(poorState.resources);
    const rejectedTribute = resolveWave45VikingParleyAction(poorState, 'pay_tribute');
    check(
      rejectedTribute.ok === false &&
        rejectedTribute.outcome === 'rejected' &&
        JSON.stringify(poorState.resources) === beforeReject,
      'resolveWave45VikingParleyAction rejects tribute shortfall with zero resource mutation'
    );

    // Paid Tribute Parley succeeds when affordable
    const richTributeState = makeTestColony(450423, 18);
    richTributeState.resources.silver = 2500;
    richTributeState.resources.wood = 300;
    richTributeState.resources.steel = 300;
    richTributeState.resources.component = 80;
    (richTributeState.resources as unknown as Record<string, number>).books = 80;
    richTributeState.livingExpansion = {
      maritimePolitics: makeRichMaritimeState(450421, 18, { withRaid: true }),
    };
    const preTributeVm = buildWave45MaritimePortViewModel(richTributeState);
    check(
      preTributeVm.vikingRaid.canPayTribute === true &&
        preTributeVm.vikingRaid.tributeShortfallReason === null,
      'Affordable Viking Tribute Parley enables 1-tap button cleanly'
    );
    const paidRes = resolveWave45VikingParleyAction(richTributeState, 'pay_tribute');
    check(
      paidRes.ok === true &&
        paidRes.outcome === 'tribute_paid' &&
        paidRes.silverDelta < 0 &&
        richTributeState.livingExpansion.maritimePolitics?.activeVikingRaid === null,
      '1-tap Paid Tribute Parley deducts silver & commodity and clears active Viking raid'
    );

    // Rally Coastal Defense clash (zero enemy nerfs)
    const clashState = makeTestColony(450424, 18);
    clashState.livingExpansion = {
      maritimePolitics: makeRichMaritimeState(450421, 18, { withRaid: true }),
    };
    const clashRes = resolveWave45VikingParleyAction(clashState, 'defend_clash');
    check(
      clashRes.ok === true &&
        (clashRes.outcome === 'raiders_repelled' || clashRes.outcome === 'coast_breached') &&
        clashRes.effectiveRaiderForce >= preTributeVm.vikingRaid.baseRaiderForce &&
        clashState.livingExpansion.maritimePolitics?.activeVikingRaid === null,
      '1-tap Rally Coastal Defense resolves full-strength clash and clears raid'
    );
  }

  // =========================================================================
  // 4. Norland Market Saturation & Speculation Alert + All 5 Climate Shocks
  // =========================================================================
  {
    const s = makeTestColony(450430, 18);
    s.livingExpansion = {
      maritimePolitics: makeRichMaritimeState(450431, 18, {
        saturateTimber: true,
        shockId: 'iron_shortage',
      }),
    };
    const vm = buildWave45MaritimePortViewModel(s);
    check(
      vm.marketSpeculation.hasAlert === true &&
        (vm.marketSpeculation.highestLevel === 'saturated' ||
          vm.marketSpeculation.highestLevel === 'crash_warning') &&
        vm.marketSpeculation.lowestMultiplierPct <= 70 &&
        vm.marketSpeculation.saturatedItems.some((i) => i.id === 'timber'),
      'Heavy Timber selling triggers Norland Market Saturation / Crash Warning with reduced multiplier'
    );

    for (const shockId of CLIMATE_TRADE_SHOCK_IDS) {
      const shState = makeTestColony(450435, 18);
      shState.livingExpansion = {
        maritimePolitics: makeRichMaritimeState(450436, 18, { shockId }),
      };
      const shVm = buildWave45MaritimePortViewModel(shState);
      check(
        shVm.climateShock.id === shockId &&
          shVm.climateShock.label.length > 0 &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(shVm.climateShock.label) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(shVm.climateShock.summary),
        `Climate shock ${shockId} renders clean English label and summary`
      );
    }
  }

  // =========================================================================
  // 5. SSR Render via react-dom/server.browser (0 Mutation, 100% English, 0 snake_case)
  // =========================================================================
  {
    const s = makeTestColony(450450, 18);
    s.livingExpansion = {
      maritimePolitics: makeRichMaritimeState(450451, 18, {
        withRaid: true,
        saturateTimber: true,
        shockId: 'sea_fog_blockade',
      }),
    };

    const beforeRender = JSON.stringify(s);
    const html = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: s,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    const afterRender = JSON.stringify(s);
    const visibleText = stripTags(html);

    check(
      beforeRender === afterRender,
      'SSR rendering WorldModal with Wave 45 Maritime Port panel performs ZERO mutations on GameState'
    );
    check(
      html.includes('data-testid="wave45-maritime-port-panel"') &&
        html.includes('data-testid="wave45-harbor-status"') &&
        html.includes('data-testid="wave45-market-speculation-badge"') &&
        html.includes('data-testid="wave45-climate-shock-banner"') &&
        html.includes('data-testid="wave45-viking-raider-card"') &&
        html.includes('data-testid="wave45-viking-pay-tribute"') &&
        html.includes('data-testid="wave45-viking-rally-defense"') &&
        html.includes('data-testid="wave45-viking-federation-escort"') &&
        html.includes('data-testid="wave45-galleon-trade-card"') &&
        html.includes('data-testid="wave45-galleon-countdown"') &&
        html.includes('data-testid="wave45-market-saturation-summary"') &&
        html.includes('data-testid="wave45-commodity-card-timber"') &&
        html.includes('data-testid="wave45-commodity-card-steel"') &&
        html.includes('data-testid="wave45-commodity-card-books"') &&
        html.includes('data-testid="wave45-commodity-card-components"') &&
        html.includes('data-testid="wave45-trade-buy-timber"') &&
        html.includes('data-testid="wave45-trade-sell-timber"'),
      'SSR render includes all Wave 45 Maritime Harbor, Viking Parley, Market Speculation & Climate Shock test hooks'
    );
    check(
      visibleText.includes('Maritime Harbor, Viking Parley') &&
        visibleText.includes('Coastal Wharf') &&
        visibleText.includes('Sea Weather: Sea Fog Blockade') &&
        visibleText.includes('+10% Sea-Raider Force') &&
        visibleText.includes('Viking Longship Sea-Raiders') &&
        visibleText.includes('Pay Tribute Parley') &&
        visibleText.includes('Rally Coastal Defense') &&
        visibleText.includes('Federation Escort') &&
        visibleText.includes('Bulk Timber') &&
        visibleText.includes('Forged Steel') &&
        visibleText.includes('Scholarly Books') &&
        visibleText.includes('Precision Components') &&
        visibleText.includes('Fair Zero-Arbitrage Spread'),
      'SSR visible copy displays Maritime Galleon, Viking Sea-Raiders, Saturation Badge, Climate Shock, and 4 Commodities in plain English'
    );
    check(
      !visibleText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(visibleText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(visibleText),
      'SSR rendered Wave 45 Maritime Port UI has 0 NaN, 100% English copy, and ZERO raw snake_case IDs'
    );
  }

  // =========================================================================
  // 6. Static Source Audit (Mobile 390x844 / 844x390, >=44px Tap Targets,
  //    disabled:text-slate-400, Direct maritimeTradePolitics Import, 0 Math.random)
  // =========================================================================
  {
    const worldModalPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const worldSrc = fs.readFileSync(worldModalPath, 'utf8');

    check(
      worldSrc.includes("from '../game/systems/maritimeTradePolitics'") &&
        !worldSrc.includes('liveRuntimeBridge'),
      'WorldModal.tsx imports pure helpers directly from ../game/systems/maritimeTradePolitics with ZERO runtime bridge dependency'
    );

    const panelStart = worldSrc.indexOf('data-testid="wave45-maritime-port-panel"');
    const panelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', panelStart);
    check(
      panelStart > 0 && panelEnd > panelStart,
      'Located data-testid="wave45-maritime-port-panel" JSX block cleanly'
    );
    const panelBlock = worldSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('flex-col sm:flex-row') &&
        panelBlock.includes('min-w-0') &&
        panelBlock.includes('break-words') &&
        panelBlock.includes('grid-cols-1'),
      'Wave 45 panel enforces flex-col sm:flex-row headers and 390x844 / 844x390 zero-overflow layout'
    );

    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(
      buttons.length >= 5,
      `Audited all interactive buttons in wave45-maritime-port-panel (${buttons.length})`
    );
    for (let i = 0; i < buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `wave45-maritime-port-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `wave45-maritime-port-panel button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    const logicStart = worldSrc.indexOf('Wave 45 Track 4: Mobile Maritime Harbor');
    const logicEnd = worldSrc.indexOf('export const WorldModal', logicStart);
    const wave45Logic = worldSrc.slice(logicStart, logicEnd);
    check(
      logicStart > 0 &&
        logicEnd > logicStart &&
        !wave45Logic.includes('Math.random(') &&
        !panelBlock.includes('Math.random('),
      'Wave 45 Maritime Port logic and JSX contain 0 Math.random() calls'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 45 Track 4 Mobile Maritime Harbor, Viking Sea-Raid Parley & Norland Market Speculation UI verified (${assertions} assertions): pure zero-mutation buildWave45MaritimePortViewModel, Docked Merchant Galleon zero-arbitrage trade & countdown, Viking Longship Sea-Raider card with paid Tribute Parley / Rally Coastal Defense / Federation Escort shortfall guards, Norland Market Saturation & Speculation Alert badge, all 5 Regional Climate Shocks, SSR via react-dom/server.browser, mobile flex-col sm:flex-row headers, >=44px tap targets, disabled:text-slate-400, 100% English & 0 raw snake_case leaks.`,
  };
}

export const runAllTests = runWave45MaritimePortUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave45MaritimePortUi.test.ts')
) {
  runWave45MaritimePortUiTests()
    .then((res) => {
      console.log(`PASS wave45MaritimePortUi (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
