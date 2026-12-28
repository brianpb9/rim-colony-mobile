import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTradeMarketContractsViewModel,
} from '../src/components/ResearchTradeModal';
import {
  buildWorldTradePulseSummary,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState } from '../src/game/types';
import {
  fulfillArtisanContract,
  generateArtisanContract,
  getArtisanContractInventoryCount,
  getOpenArtisanContracts,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'components', 'ResearchTradeModal.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 180101): GameState {
  const s = runWithClock({ rng: seed, sequence: 10, remainder: 0 }, () =>
    createInitialGameState(
      'Mercantile Ridge',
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
  s.day = 5;
  s.hour = 10;
  s.gameTime = 600;
  s.season = 'autumn';
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.resources.wood = 80;
  s.resources.stone = 40;
  s.resources.steel = 35;
  s.resources.raw_food = 24;
  s.resources.meal = 2;
  s.resources.medicine = 1;
  s.resources.silver = 120;
  s.productionQueue = {
    ...(s.productionQueue ?? {
      tools: 0,
      targetTools: 0,
      mealTarget: 0,
      medTarget: 0,
    }),
    tools: 1,
  };
  s.weaponStash = {
    ...(s.weaponStash ?? {}),
    bow: 0,
  };
  markGridDirty(s);
  return s;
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

export function runWave18MarketContractsUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave18MarketContractsUi] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. View-Model Purity & Sparse / Legacy Save Safety (Zero Mutations)
  // =========================================================================
  {
    const fresh = makeTestColony(180101);
    delete fresh.regionalMarket;
    delete fresh.artisanContracts;
    const beforeSnapshot = JSON.stringify(fresh);

    const tradeVm = buildTradeMarketContractsViewModel(fresh);
    const pulseVm = buildWorldTradePulseSummary(fresh);
    const afterSnapshot = JSON.stringify(fresh);

    check(
      beforeSnapshot === afterSnapshot,
      'buildTradeMarketContractsViewModel & buildWorldTradePulseSummary perform ZERO mutations on GameState'
    );
    check(
      fresh.regionalMarket === undefined && fresh.artisanContracts === undefined,
      'Legacy save without regionalMarket or artisanContracts stays unmutated'
    );
    check(
      tradeVm.market.allCommodities.length === 6 &&
        tradeVm.contracts.openCount === 0 &&
        tradeVm.contracts.readyCount === 0 &&
        pulseVm.openContractsCount === 0 &&
        pulseVm.readyContractsCount === 0,
      'Fresh/legacy save produces complete 6-commodity market telemetry and clean empty contracts state'
    );

    // Sparse legacy object with missing pawns, resources, and optional fields
    const sparse = {
      colonyName: 'Old Frontier',
      day: 3,
      gameTime: 180,
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseTrade = buildTradeMarketContractsViewModel(sparse);
    const sparsePulse = buildWorldTradePulseSummary(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseTrade.market.headline.length > 0 &&
        sparseTrade.contracts.openCount === 0 &&
        sparsePulse.eventName.length > 0 &&
        sparsePulse.contractsBadgeText === 'No Artisan Contracts',
      'Sparse legacy save with undefined pawns/resources resolves cleanly with zero crashes or mutations'
    );
  }

  // =========================================================================
  // 2. Regional Market Shift Headline, Boom/Glut Deltas & Anti-Arbitrage Quotes
  // =========================================================================
  {
    const s = makeTestColony(180102);

    // 2a. Outbreak Medicine Surge (+25% Medicine, -5% Stone)
    stepRegionalMarketCycle(s, { eventId: 'outbreak_medicine_surge' });
    const surgeBefore = JSON.stringify(s);
    const surgeVm = buildTradeMarketContractsViewModel(s);
    const surgePulse = buildWorldTradePulseSummary(s);
    check(JSON.stringify(s) === surgeBefore, 'View-models stay pure on active regional market cycle');

    check(
      surgeVm.market.eventId === 'outbreak_medicine_surge' &&
        surgeVm.market.name === 'Outbreak Medicine Surge' &&
        surgeVm.market.headline.includes('Medicine +25%'),
      `Trade view-model surfaces Outbreak Medicine Surge headline (got "${surgeVm.market.headline}")`
    );
    check(
      surgeVm.market.topBoom?.resource === 'medicine' &&
        surgeVm.market.topBoom.deltaPct === 25 &&
        surgeVm.market.topBoom.pillText === 'Medicine +25%',
      `Top boom pill reports Medicine +25% (got ${surgeVm.market.topBoom?.pillText})`
    );
    check(
      surgeVm.market.topGlut?.resource === 'stone' &&
        surgeVm.market.topGlut.deltaPct === -5 &&
        surgeVm.market.topGlut.pillText === 'Stone -5%',
      `Top glut pill reports Stone -5% (got ${surgeVm.market.topGlut?.pillText})`
    );
    check(
      surgePulse.eventId === 'outbreak_medicine_surge' &&
        surgePulse.topBoom?.pillText === 'Medicine +25%' &&
        surgePulse.topGlut?.pillText === 'Stone -5%' &&
        surgePulse.daysRemaining >= 5,
      'WorldModal Frontier Trade Pulse mirrors active boom, glut & remaining days'
    );

    // Every commodity quote must preserve strict anti-arbitrage spread (buy > sell)
    for (const q of surgeVm.market.allCommodities) {
      check(
        q.buyUnitPrice > q.sellUnitPrice && q.spreadPct >= 20,
        `${q.label} quote enforces strict zero-arbitrage spread (buy ${q.buyUnitPrice} > sell ${q.sellUnitPrice}, spread ${q.spreadPct}%)`
      );
    }

    // 2b. Autumn Caravan Rush (Steel +15%, Raw Food -12%, Meals -10%)
    stepRegionalMarketCycle(s, { eventId: 'autumn_caravan_rush', forceRotate: true });
    const rushVm = buildTradeMarketContractsViewModel(s);
    const rushPulse = buildWorldTradePulseSummary(s);
    check(
      rushVm.market.eventId === 'autumn_caravan_rush' &&
        rushVm.market.topBoom?.resource === 'steel' &&
        rushVm.market.topBoom.deltaPct === 15 &&
        rushVm.market.topGlut?.resource === 'raw_food' &&
        rushVm.market.topGlut.deltaPct === -12 &&
        rushVm.market.deltas.some((d) => d.resource === 'meal' && d.deltaPct === -10),
      'Rotating to Autumn Caravan Rush updates topBoom (Steel +15%), topGlut (Raw Food -12%), and Meals -10% delta pill'
    );
    check(
      rushPulse.eventId === 'autumn_caravan_rush' &&
        rushPulse.topBoom?.pillText === 'Steel +15%' &&
        rushPulse.topGlut?.pillText === 'Raw Food -12%',
      'WorldModal Trade Pulse reflects rotated regional cycle immediately'
    );
  }

  // =========================================================================
  // 3. Artisan Guild Contracts: Real Stock Progress & Atomic Fulfillment (No Double-Claim)
  // =========================================================================
  {
    const s = makeTestColony(180103);
    const mealContract = generateArtisanContract(s, { itemKey: 'meal', force: true })!;
    const toolsContract = generateArtisanContract(s, { itemKey: 'tools', force: true })!;
    const bowContract = generateArtisanContract(s, { itemKey: 'bow', force: true })!;

    check(
      Boolean(mealContract && toolsContract && bowContract),
      'Generated 3 Artisan Guild contracts covering resource (meal), workshop (tools), and weapon (bow) inventory'
    );

    // 3a. Shortfall state: 2/6 Meals, 1/4 Tools, 0/2 Bows -> none ready
    const shortfallVm = buildTradeMarketContractsViewModel(s);
    const shortfallPulse = buildWorldTradePulseSummary(s);
    check(
      shortfallVm.contracts.openCount === 3 &&
        shortfallVm.contracts.readyCount === 0 &&
        shortfallPulse.openContractsCount === 3 &&
        shortfallPulse.readyContractsCount === 0 &&
        shortfallPulse.contractsBadgeText === '3 Artisan Open',
      'Shortfall contracts report 0 ready out of 3 open across Trade modal and WorldModal Trade Pulse'
    );

    const mealCardLow = shortfallVm.contracts.items.find((c) => c.id === mealContract.id)!;
    const toolsCardLow = shortfallVm.contracts.items.find((c) => c.id === toolsContract.id)!;
    const bowCardLow = shortfallVm.contracts.items.find((c) => c.id === bowContract.id)!;
    check(
      mealCardLow.available === 2 &&
        mealCardLow.required === 6 &&
        mealCardLow.shortfall === 4 &&
        mealCardLow.progressText === '2 / 6' &&
        mealCardLow.ready === false &&
        mealCardLow.actionLabel === 'Need 4 more' &&
        mealCardLow.disabledReason === 'Need 4 more Meals',
      'Meal contract reports truthful 2 / 6 progress and Need 4 more disabled label'
    );
    check(
      toolsCardLow.available === 1 &&
        toolsCardLow.required === 4 &&
        toolsCardLow.progressText === '1 / 4' &&
        toolsCardLow.ready === false &&
        toolsCardLow.actionLabel === 'Need 3 more',
      'Workshop Tools contract reports truthful 1 / 4 progress'
    );
    check(
      bowCardLow.available === 0 &&
        bowCardLow.required === 2 &&
        bowCardLow.progressText === '0 / 2' &&
        bowCardLow.ready === false &&
        bowCardLow.actionLabel === 'Need 2 more',
      'Weapon Bow contract reports truthful 0 / 2 progress'
    );

    // Attempting premature fulfillment fails atomically with zero inventory or silver changes
    const silverBeforeFail = s.resources.silver;
    const prematureRes = fulfillArtisanContract(s, mealContract.id);
    check(
      !prematureRes.ok &&
        prematureRes.reason === 'insufficient_inventory' &&
        s.resources.silver === silverBeforeFail &&
        s.resources.meal === 2,
      'Premature fulfillment fails with insufficient_inventory and zero resource/silver mutation'
    );

    // 3b. Stock real inventory for Tools (5 tools) & Bows (3 bows) -> 2 ready, sorted before Meal
    s.productionQueue!.tools = 5;
    s.weaponStash!.bow = 3;
    const partialReadyVm = buildTradeMarketContractsViewModel(s);
    const partialReadyPulse = buildWorldTradePulseSummary(s);
    check(
      partialReadyVm.contracts.readyCount === 2 &&
        partialReadyVm.contracts.items[0].ready === true &&
        partialReadyVm.contracts.items[1].ready === true &&
        partialReadyVm.contracts.items[2].id === mealContract.id &&
        partialReadyVm.contracts.items[2].ready === false,
      'Ready contracts sort ahead of unfulfilled contracts and expose readyCount === 2'
    );
    check(
      partialReadyPulse.readyContractsCount === 2 &&
        partialReadyPulse.contractsBadgeText === '2 Artisan Ready (3 Open)',
      'WorldModal Frontier Trade Pulse surfaces 2 Artisan Ready (3 Open)'
    );

    // 3c. Atomically fulfill Workshop Tools contract and prove zero double-claim
    const toolsFactionBefore = s.factions!.find((f) => f.id === toolsContract.factionId)!.goodwill;
    const silverBeforeTools = s.resources.silver;
    const toolsFulfill1 = fulfillArtisanContract(s, toolsContract.id);
    const toolsFactionAfter = s.factions!.find((f) => f.id === toolsContract.factionId)!.goodwill;
    check(
      toolsFulfill1.ok === true &&
        toolsFulfill1.quantityDeducted === 4 &&
        toolsFulfill1.silverPaid === toolsContract.silverPayout &&
        toolsFulfill1.trustGain === toolsContract.trustGain &&
        s.productionQueue!.tools === 1 &&
        s.resources.silver === silverBeforeTools + toolsContract.silverPayout &&
        toolsFactionAfter === Math.min(100, toolsFactionBefore + toolsContract.trustGain),
      'Workshop Tools fulfillment atomically deducts 4 tools, credits exact Silver, and grants faction trust'
    );

    // Immediate double-claim attempt MUST fail with already_completed and ZERO extra payout/deduction
    const silverAfterTools = s.resources.silver;
    const toolsDoubleClaim = fulfillArtisanContract(s, toolsContract.id);
    check(
      toolsDoubleClaim.ok === false &&
        toolsDoubleClaim.reason === 'already_completed' &&
        toolsDoubleClaim.silverPaid === 0 &&
        toolsDoubleClaim.quantityDeducted === 0 &&
        s.productionQueue!.tools === 1 &&
        s.resources.silver === silverAfterTools,
      'Second fulfillArtisanContract call is rejected as already_completed (zero double-claim)'
    );

    // 3d. Atomically fulfill Weapon Bow contract & Resource Meal contract
    const silverBeforeBow = s.resources.silver;
    const bowFulfill = fulfillArtisanContract(s, bowContract.id);
    check(
      bowFulfill.ok === true &&
        s.weaponStash!.bow === 1 &&
        s.resources.silver === silverBeforeBow + bowContract.silverPayout,
      'Weapon Bow fulfillment atomically deducts 2 bows from weaponStash and credits Silver'
    );

    s.resources.meal = 8;
    check(
      getArtisanContractInventoryCount(s, mealContract) === 8,
      'getArtisanContractInventoryCount reads real updated meal stock (8)'
    );
    const mealFulfill = fulfillArtisanContract(s, mealContract.id);
    check(
      mealFulfill.ok === true &&
        s.resources.meal === 2 &&
        getOpenArtisanContracts(s).length === 0,
      'Resource Meal fulfillment atomically deducts 6 meals and clears open contract list'
    );

    const postAllVm = buildTradeMarketContractsViewModel(s);
    const postAllPulse = buildWorldTradePulseSummary(s);
    check(
      postAllVm.contracts.openCount === 0 &&
        postAllVm.contracts.readyCount === 0 &&
        postAllPulse.openContractsCount === 0 &&
        postAllPulse.readyContractsCount === 0,
      'After all contracts are fulfilled, both Trade modal and WorldModal Trade Pulse cleanly show 0 open / 0 ready'
    );

    // 3e. Campaign-ended lock prevents ready state in view-models
    const lockedContract = generateArtisanContract(s, { itemKey: 'wood', force: true })!;
    s.resources.wood = 50;
    s.victory = true;
    const lockedVm = buildTradeMarketContractsViewModel(s);
    const lockedPulse = buildWorldTradePulseSummary(s);
    const lockedCard = lockedVm.contracts.items.find((c) => c.id === lockedContract.id)!;
    check(
      lockedCard.ready === false &&
        lockedCard.actionLabel === 'Campaign Ended' &&
        lockedVm.contracts.readyCount === 0 &&
        lockedPulse.readyContractsCount === 0,
      'Campaign victory/game-over locks Artisan Contract fulfillment across both view-models'
    );
  }

  // =========================================================================
  // 4. Static UI, Mobile >=44px Tap Targets, Slate Contrast & 100% English Audit
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const tradeSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'ResearchTradeModal.tsx'),
      'utf8'
    );
    const worldSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'WorldModal.tsx'),
      'utf8'
    );

    // ResearchTradeModal required testids & structure
    check(
      tradeSrc.includes('data-testid="regional-market-banner"') &&
        tradeSrc.includes('data-testid="regional-market-deltas"') &&
        tradeSrc.includes('data-testid="artisan-contracts-panel"') &&
        tradeSrc.includes('data-testid={`artisan-contract-fulfill-${contract.id}`}'),
      'ResearchTradeModal renders regional-market-banner, regional-market-deltas, artisan-contracts-panel, and per-contract fulfill button testids'
    );
    check(
      tradeSrc.includes('bg-slate-800/80 text-slate-300 border border-slate-600/70'),
      'Disabled Artisan Guild Fulfill button uses accessible high-contrast muted slate styling'
    );
    check(
      tradeSrc.includes('export function buildTradeMarketContractsViewModel('),
      'ResearchTradeModal exports pure buildTradeMarketContractsViewModel(state)'
    );

    // Every <button> inside ResearchTradeModal must satisfy >= 44px touch height
    const tradeButtons = extractJsxButtonOpenTags(tradeSrc);
    check(
      tradeButtons.length >= 10,
      `Audited all interactive buttons in ResearchTradeModal.tsx (${tradeButtons.length})`
    );
    for (let i = 0; i < tradeButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tradeButtons[i]),
        `ResearchTradeModal button #${i + 1} enforces >= 44px mobile touch target`
      );
    }

    // Artisan contracts panel mobile responsive grid & zero-overflow wrapping
    const contractsStart = tradeSrc.indexOf('data-testid="artisan-contracts-panel"');
    const contractsEnd = tradeSrc.indexOf('Active Orbital Trade Quest', contractsStart);
    check(contractsStart > 0 && contractsEnd > contractsStart, 'Located artisan-contracts-panel JSX block');
    const contractsBlock = tradeSrc.slice(contractsStart, contractsEnd);
    check(
      contractsBlock.includes('grid-cols-1 md:grid-cols-2') &&
        contractsBlock.includes('min-w-0') &&
        contractsBlock.includes('flex-wrap'),
      'Artisan Guild Contracts panel uses mobile-first 1-col -> 2-col responsive grid with min-w-0/flex-wrap for 390px safety'
    );

    // WorldModal Frontier Trade Pulse strip & zero regressions to Wave 14/15/17 panels
    const pulseStart = worldSrc.indexOf('data-testid="world-trade-pulse"');
    check(pulseStart > 0, 'WorldModal renders data-testid="world-trade-pulse"');
    const pulseEnd = worldSrc.indexOf('Regional Supply & Demand Market Trends', pulseStart);
    check(pulseEnd > pulseStart, 'Located world-trade-pulse JSX block in WorldModal Factions & Market tab');
    const pulseBlock = worldSrc.slice(pulseStart, pulseEnd);
    check(
      pulseBlock.includes('Frontier Trade Pulse') &&
        pulseBlock.includes('data-testid="world-trade-pulse-boom"') &&
        pulseBlock.includes('data-testid="world-trade-pulse-glut"') &&
        pulseBlock.includes('data-testid="world-trade-pulse-contracts"') &&
        pulseBlock.includes('flex-wrap'),
      'world-trade-pulse displays active boom/glut pills + ready Artisan Contract badge with wrap-safe 390px layout'
    );
    check(
      worldSrc.includes('data-testid="frontier-mystery-panel"') &&
        worldSrc.includes('data-testid="echo-dynasty-panel"'),
      'Zero regression to frontier-mystery-panel and echo-dynasty-panel in WorldModal.tsx'
    );

    // 100% English guard on both edited components + serialized view-models
    for (const [label, src] of [
      ['src/components/ResearchTradeModal.tsx', tradeSrc],
      ['src/components/WorldModal.tsx (world-trade-pulse)', pulseBlock],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} is 100% English`);
    }

    const sample = makeTestColony(180104);
    stepRegionalMarketCycle(sample, { eventId: 'outbreak_medicine_surge' });
    generateArtisanContract(sample, { itemKey: 'medicine', force: true });
    const serialized = JSON.stringify({
      trade: buildTradeMarketContractsViewModel(sample),
      pulse: buildWorldTradePulseSummary(sample),
    });
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(serialized),
      'Serialized Trade Market & World Trade Pulse view-models are 100% English'
    );
  }

  return {
    assertions,
    detail:
      'Wave 18 Track 1 Regional Market Cycles & Artisan Guild Contracts UI verified: pure zero-mutation buildTradeMarketContractsViewModel & buildWorldTradePulseSummary (including sparse/legacy saves), regional boom/glut headlines & anti-arbitrage quotes, truthful resource/workshop/weapon contract stock progress & atomic zero-double-claim fulfillment, accessible slate disabled contrast, >=44px touch targets & 100% English copy',
  };
}

export const runAllTests = runWave18MarketContractsUiTests;
