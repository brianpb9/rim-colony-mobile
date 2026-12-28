import { getPawnImpairment } from '../game/engine';
import { getRoomAt } from '../game/colonyIndex';
import { residents } from '../game/world/leadership';
import { restJobLabel } from '../game/character/rest';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BatteryCharging,
  CheckCircle2,
  Coins,
  Crosshair,
  Flame,
  FlaskConical,
  HeartPulse,
  Home,
  Lock,
  MapPin,
  Package,
  Power,
  Radio,
  ScrollText,
  Shield,
  Smile,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  Utensils,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_TRADER_SILVER,
  DEFAULT_TRADER_STOCK,
  DIRECTORS,
  HELMETS,
  STRUCTURES,
  TECH_TREE,
  TRADE_OFFERS,
  WEAPONS,
} from '../game/constants';
import { getIndoorDepotInventory } from '../game/ai/stockDelivery';
import { computeKitchenScalingOutlook } from '../game/ai/fieldExpansion';
import {
  computeWeaponSalvageRefund,
  findForgeOrWorkbenchStation,
  salvageSurplusWeapon,
} from '../game/ai/weaponOrders';
import {
  completeActiveQuest,
  countBuiltStructure,
  craftChemfuelAtRefinery,
  executeTrade,
  fabricateComponentAtBench,
  getAmbientTemperature,
  getColonyFoodAnalytics,
  getColonyPower,
  getColonyPowerBreakdown,
  getColonySculptureBeautyBonus,
  getColonyWealth,
  getDeepDrillYieldPerDay,
  getShelterStatus,
  getSteamGeysers,
  hasBuiltStructure,
  isColonyLoadShedActive,
  refuelPowerGenerator,
  repairBrokenMachine,
  sculptArtAtBench,
  selectResearchTech,
  sellSculptureForSilver,
  smeltSlagAtSmelter,
  synthesizeMedicineAtDrugLab,
  togglePowerSwitch,
  triggerColonyRally,
  triggerStorytellerEvent,
} from '../game/engine';
import {
  evaluateMarketOpportunitySummary,
  type MarketCommoditySignal,
} from '../game/production/supplyLogistics15';
import { FrontierSculpture, GameState, StructureType, TechId, WeaponType } from '../game/types';
import {
  bluntTrade,
  fulfillArtisanContract,
  getArtisanContractInventoryCount,
  getCommodityEffectiveQuotes,
  getOfferEffectivePrice,
  getOpenArtisanContracts,
  getRegionalMarketModifiers,
  REGIONAL_MARKET_COMMODITIES,
  type ArtisanContractInventoryKind,
  type ArtisanContractItemKey,
  type RegionalMarketCommodity,
  type RegionalMarketEventId,
} from '../game/world/livingWorld';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { RESOURCE_META, ResourceIcon } from './ResourceIcon';

export interface ResearchTradeModalProps {
  state: GameState;
  initialTab?: 'research' | 'trade' | 'overview';
  onClose: () => void;
  onMutate: () => void;
  onOpenProfile?: (pawnId: string) => void;
  onJumpTo?: (x: number, y: number) => void;
}

export interface RegionalMarketDeltaPillView {
  resource: RegionalMarketCommodity;
  label: string;
  shortLabel: string;
  multiplier: number;
  deltaPct: number;
  pillText: string;
  tone: 'boom' | 'glut' | 'steady';
  buyUnitPrice: number;
  sellUnitPrice: number;
  spreadPct: number;
  surplus: number;
  signal: MarketCommoditySignal;
}

export interface ArtisanContractCardView {
  id: string;
  factionId: string;
  factionName: string;
  title: string;
  inventoryKind: ArtisanContractInventoryKind;
  itemKey: ArtisanContractItemKey;
  itemLabel: string;
  available: number;
  required: number;
  shortfall: number;
  progressPct: number;
  progressText: string;
  ready: boolean;
  canCraftNow: boolean;
  silverPayout: number;
  trustGain: number;
  daysRemaining: number;
  daysRemainingLabel: string;
  actionLabel: string;
  disabledReason: string | null;
  recommendation: string;
}

export interface TradeMarketContractsViewModel {
  day: number;
  market: {
    eventId: RegionalMarketEventId;
    name: string;
    bannerTitle: string;
    headline: string;
    season: string;
    daysRemaining: number;
    daysRemainingLabel: string;
    highlightedCommodity: RegionalMarketCommodity;
    highlightedDeltaPct: number;
    effectiveMultipliers: Record<RegionalMarketCommodity, number>;
    topBoom: RegionalMarketDeltaPillView | null;
    topGlut: RegionalMarketDeltaPillView | null;
    deltas: RegionalMarketDeltaPillView[];
    allCommodities: RegionalMarketDeltaPillView[];
    topAction: string;
    summaryLine: string;
  };
  contracts: {
    openCount: number;
    readyCount: number;
    items: ArtisanContractCardView[];
    emptyHeadline: string;
    emptyBody: string;
  };
}

const REGIONAL_COMMODITY_META: Record<
  RegionalMarketCommodity,
  { label: string; shortLabel: string; bundle: number }
> = {
  wood: { label: 'Wood', shortLabel: 'Wood', bundle: 40 },
  stone: { label: 'Stone', shortLabel: 'Stone', bundle: 30 },
  steel: { label: 'Steel', shortLabel: 'Steel', bundle: 35 },
  raw_food: { label: 'Raw Food', shortLabel: 'Raw', bundle: 10 },
  meal: { label: 'Meals', shortLabel: 'Meals', bundle: 5 },
  medicine: { label: 'Medicine', shortLabel: 'Meds', bundle: 4 },
};

/**
 * Pure read-only view-model builder for the Trade tab's Regional Market Shift Banner
 * and Artisan Guild Production Contracts panel. Performs ZERO mutations on `state`
 * and safely handles sparse/legacy saves.
 */
export function buildTradeMarketContractsViewModel(state: GameState): TradeMarketContractsViewModel {
  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const safeState: GameState =
    Array.isArray(state?.pawns) && state?.resources
      ? state
      : ({
          ...(state ?? {}),
          day,
          pawns: Array.isArray(state?.pawns) ? state.pawns : [],
          resources: state?.resources ?? {
            wood: 0,
            steel: 0,
            stone: 0,
            raw_food: 0,
            meal: 0,
            medicine: 0,
            silver: 0,
          },
        } as GameState);

  const regional = getRegionalMarketModifiers(safeState);
  const opportunity = evaluateMarketOpportunitySummary(safeState);
  const oppByResource = new Map(opportunity.commodities.map((c) => [c.resource, c]));

  const allCommodities: RegionalMarketDeltaPillView[] = REGIONAL_MARKET_COMMODITIES.map((resource) => {
    const meta = REGIONAL_COMMODITY_META[resource];
    const quote = getCommodityEffectiveQuotes(
      safeState,
      resource,
      meta.bundle,
      regional.effectiveMultipliers
    );
    const opp = oppByResource.get(resource);
    const deltaPct = Math.round((quote.multiplier - 1) * 100);
    const tone: 'boom' | 'glut' | 'steady' =
      deltaPct >= 3 ? 'boom' : deltaPct <= -3 ? 'glut' : 'steady';
    const pillText =
      deltaPct > 0
        ? `${meta.label} +${deltaPct}%`
        : deltaPct < 0
          ? `${meta.label} ${deltaPct}%`
          : `${meta.label} Steady`;

    return {
      resource,
      label: meta.label,
      shortLabel: meta.shortLabel,
      multiplier: quote.multiplier,
      deltaPct,
      pillText,
      tone,
      buyUnitPrice: quote.buyUnitPrice,
      sellUnitPrice: quote.sellUnitPrice,
      spreadPct: quote.spreadPct,
      surplus: opp?.surplus ?? 0,
      signal: opp?.signal ?? 'hold',
    };
  });

  const deltas = allCommodities
    .filter((item) => item.tone !== 'steady')
    .sort(
      (a, b) =>
        Math.abs(b.deltaPct) - Math.abs(a.deltaPct) ||
        b.deltaPct - a.deltaPct ||
        a.resource.localeCompare(b.resource)
    );

  const topBoom =
    allCommodities
      .filter((item) => item.tone === 'boom')
      .sort((a, b) => b.deltaPct - a.deltaPct || a.resource.localeCompare(b.resource))[0] ?? null;

  const topGlut =
    allCommodities
      .filter((item) => item.tone === 'glut')
      .sort((a, b) => a.deltaPct - b.deltaPct || a.resource.localeCompare(b.resource))[0] ?? null;

  const campaignLocked = Boolean(safeState.gameOver || safeState.victory);
  const oppByContractId = new Map(opportunity.openContracts.map((c) => [c.contractId, c]));
  const openRaw = getOpenArtisanContracts(safeState);

  const contractItems: ArtisanContractCardView[] = openRaw
    .map((contract) => {
      const available = getArtisanContractInventoryCount(safeState, contract);
      const required = Math.max(1, contract.quantityRequired);
      const shortfall = Math.max(0, required - available);
      const ready = shortfall === 0 && !campaignLocked;
      const progressPct = Math.min(100, Math.round((available / required) * 100));
      const daysRemaining = Math.max(0, contract.expiresDay - day);
      const daysRemainingLabel =
        daysRemaining === 0 ? 'Expires today' : `${daysRemaining}d left`;
      const opp = oppByContractId.get(contract.id);
      const canCraftNow = !ready && Boolean(opp?.canCraftNow);
      const actionLabel = campaignLocked
        ? 'Campaign Ended'
        : ready
          ? 'Fulfill'
          : `Need ${shortfall} more`;
      const disabledReason = campaignLocked
        ? 'Campaign has ended'
        : ready
          ? null
          : `Need ${shortfall} more ${contract.itemLabel}`;
      const recommendation =
        opp?.recommendation ??
        (ready
          ? `Deliver ${required} ${contract.itemLabel} to ${contract.factionName} for ${contract.silverPayout} Silver (+${contract.trustGain} Trust).`
          : `Gather ${shortfall} more ${contract.itemLabel} (${available}/${required}) for ${contract.factionName}.`);

      return {
        id: contract.id,
        factionId: contract.factionId,
        factionName: contract.factionName,
        title: contract.title,
        inventoryKind: contract.inventoryKind,
        itemKey: contract.itemKey,
        itemLabel: contract.itemLabel,
        available,
        required,
        shortfall,
        progressPct,
        progressText: `${available} / ${required}`,
        ready,
        canCraftNow,
        silverPayout: contract.silverPayout,
        trustGain: contract.trustGain,
        daysRemaining,
        daysRemainingLabel,
        actionLabel,
        disabledReason,
        recommendation,
      };
    })
    .sort(
      (a, b) =>
        Number(b.ready) - Number(a.ready) ||
        Number(b.canCraftNow) - Number(a.canCraftNow) ||
        b.silverPayout - a.silverPayout ||
        a.daysRemaining - b.daysRemaining ||
        a.id.localeCompare(b.id)
    );

  const readyCount = contractItems.filter((c) => c.ready).length;
  const daysRemaining = regional.daysRemaining;
  const daysRemainingLabel =
    daysRemaining === 0
      ? 'Shifts next dawn'
      : `${daysRemaining}d remaining`;

  return {
    day,
    market: {
      eventId: regional.eventId,
      name: regional.name,
      bannerTitle: `Regional Market: ${regional.name}`,
      headline: regional.headline,
      season: regional.season,
      daysRemaining,
      daysRemainingLabel,
      highlightedCommodity: regional.highlightedCommodity,
      highlightedDeltaPct: regional.highlightedDeltaPct,
      effectiveMultipliers: { ...regional.effectiveMultipliers },
      topBoom,
      topGlut,
      deltas,
      allCommodities,
      topAction: opportunity.topAction,
      summaryLine: opportunity.summaryLine,
    },
    contracts: {
      openCount: contractItems.length,
      readyCount,
      items: contractItems,
      emptyHeadline: 'No open Artisan Guild contracts right now.',
      emptyBody:
        'Friendly neighboring factions post new production commissions from Day 3 onward.',
    },
  };
}

export interface StarshipChecklistItemView {
  key: 'reactor' | 'beams' | 'engines' | 'ai_core' | 'caskets';
  label: string;
  built: number;
  required: number;
  met: boolean;
  progressText: string;
}

export interface IndoorDepotShipReadinessView {
  visible: boolean;
  starshipTechUnlocked: boolean;
  anyModuleBuilt: boolean;
  allReady: boolean;
  launchActive: boolean;
  counts: {
    reactor: number;
    beams: number;
    engines: number;
    aiCores: number;
    caskets: number;
  };
  requiredCaskets: number;
  items: StarshipChecklistItemView[];
  summaryText: string;
}

export interface IndoorDepotUiViewModel {
  indoorShelfCount: number;
  indoorStockpileCount: number;
  totalIndoorStorageTiles: number;
  coatsCount: number;
  workGearCount: number;
  storedHelmetsCount: number;
  armoryWeaponsCount: number;
  weaponBreakdown: Array<{ kind: string; label: string; count: number }>;
  manualsCount: number;
  sculpturesCount: number;
  medicineCount: number;
  toolsCount: number;
  picksCount: number;
  clothCount: number;
  fiberCount: number;
  flourCount: number;
  mealsCount: number;
  totalDistinctGoods: number;
  kitchen: {
    mouths: number;
    foodTiles: number;
    targetFoodTiles: number;
    fiberTiles: number;
    medTiles: number;
    stoves: number;
    targetStoves: number;
    mealTarget: number;
    bulkCookReady: boolean;
    foodScalingLabel: string;
    stoveScalingLabel: string;
    bulkCookLabel: string;
  };
  starship: IndoorDepotShipReadinessView;
}

function formatDepotWeaponLabel(kind: string): string {
  const known = WEAPONS[kind as WeaponType];
  if (known) return known.name;
  return kind
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Pure zero-mutation view-model builder for the Indoor Armory, Wardrobe & Kitchen Ledger
 * plus conditional Modular Starship Support Checklist.
 * Backed by Wave 22's getIndoorDepotInventory(state) & computeKitchenScalingOutlook(state).
 * Safely handles fresh, sparse, and legacy saves without mutating state.
 */
export function buildIndoorDepotUiViewModel(state: GameState): IndoorDepotUiViewModel {
  const inv = getIndoorDepotInventory(state);

  const hasFullGrid = Boolean(
    Array.isArray(state?.tiles) &&
      state.tiles.length > 0 &&
      (state.width ?? 0) > 0 &&
      (state.height ?? 0) > 0
  );
  const livingCount = Array.isArray(state?.pawns)
    ? state.pawns.filter((p) => p && p.faction === 'colony' && !p.dead).length
    : 0;

  let kitchenOutlook: {
    mouths: number;
    foodTiles: number;
    targetFoodTiles: number;
    fiberTiles: number;
    medTiles: number;
    stoves: number;
    targetStoves: number;
    mealTarget: number;
    bulkCookReady: boolean;
  };

  if (hasFullGrid && Array.isArray(state?.pawns) && state?.resources && state?.shipLaunch && state?.weather) {
    kitchenOutlook = computeKitchenScalingOutlook(state);
  } else {
    const mouths = Math.max(1, livingCount);
    const targetStoves = mouths >= 11 ? 3 : mouths >= 6 ? 2 : 1;
    kitchenOutlook = {
      mouths,
      foodTiles: 0,
      targetFoodTiles: mouths * 6,
      fiberTiles: 0,
      medTiles: 0,
      stoves: 0,
      targetStoves,
      mealTarget: Math.max(8, mouths * 4),
      bulkCookReady: false,
    };
  }

  const storedHelmetsCount = Array.isArray(state?.helmetStash)
    ? state.helmetStash.filter((h) => Boolean(h && typeof h.id === 'string' && HELMETS[h.kind])).length
    : 0;

  const weaponBreakdown = Object.entries(inv.weapons)
    .filter(([, qty]) => qty > 0)
    .map(([kind, count]) => ({
      kind,
      label: formatDepotWeaponLabel(kind),
      count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const armoryWeaponsCount = weaponBreakdown.reduce((sum, item) => sum + item.count, 0);

  // Safe read-only scan of modular starship support tiles (compatible before/after Track 1)
  const shipCounts = {
    reactor: 0,
    beams: 0,
    engines: 0,
    aiCores: 0,
    caskets: 0,
  };
  if (hasFullGrid) {
    for (const row of state.tiles) {
      if (!Array.isArray(row)) continue;
      for (const tile of row) {
        const st = tile?.structure;
        if (!st || (st.hp ?? 1) <= 0) continue;
        const t = st.type as string;
        if (t === 'ship_reactor') shipCounts.reactor += 1;
        else if (t === 'ship_beam') shipCounts.beams += 1;
        else if (t === 'ship_engine') shipCounts.engines += 1;
        else if (t === 'ship_ai_core') shipCounts.aiCores += 1;
        else if (t === 'ship_casket') shipCounts.caskets += 1;
      }
    }
  }

  const starshipTechUnlocked = Boolean(state?.research?.unlocked?.starship);
  const anyModuleBuilt =
    shipCounts.reactor +
      shipCounts.beams +
      shipCounts.engines +
      shipCounts.aiCores +
      shipCounts.caskets >
    0;
  const requiredCaskets = Math.max(1, Math.min(6, livingCount > 0 ? livingCount : kitchenOutlook.mouths));

  const shipItems: StarshipChecklistItemView[] = [
    {
      key: 'reactor',
      label: 'Reactor',
      built: shipCounts.reactor,
      required: 1,
      met: shipCounts.reactor >= 1,
      progressText: `${shipCounts.reactor}/1`,
    },
    {
      key: 'beams',
      label: 'Structural Beams 2+',
      built: shipCounts.beams,
      required: 2,
      met: shipCounts.beams >= 2,
      progressText: `${shipCounts.beams}/2`,
    },
    {
      key: 'engines',
      label: 'Thruster Engines 2+',
      built: shipCounts.engines,
      required: 2,
      met: shipCounts.engines >= 2,
      progressText: `${shipCounts.engines}/2`,
    },
    {
      key: 'ai_core',
      label: 'AI Computer Core 1+',
      built: shipCounts.aiCores,
      required: 1,
      met: shipCounts.aiCores >= 1,
      progressText: `${shipCounts.aiCores}/1`,
    },
    {
      key: 'caskets',
      label: 'Cryptosleep Caskets',
      built: shipCounts.caskets,
      required: requiredCaskets,
      met: shipCounts.caskets >= requiredCaskets,
      progressText: `${shipCounts.caskets}/${requiredCaskets}`,
    },
  ];

  const metSystems = shipItems.filter((item) => item.met).length;
  const allReady = metSystems === shipItems.length;
  const launchActive = Boolean(state?.shipLaunch?.active);

  return {
    indoorShelfCount: inv.indoorShelfCount,
    indoorStockpileCount: inv.indoorStockpileCount,
    totalIndoorStorageTiles: inv.indoorShelfCount + inv.indoorStockpileCount,
    coatsCount: inv.coats.length,
    workGearCount: inv.workGear.length,
    storedHelmetsCount,
    armoryWeaponsCount,
    weaponBreakdown,
    manualsCount: inv.manuals.length,
    sculpturesCount: inv.sculptures.length,
    medicineCount: inv.medicine,
    toolsCount: inv.tools,
    picksCount: inv.picks,
    clothCount: inv.cloth,
    fiberCount: inv.fiber,
    flourCount: inv.flour,
    mealsCount: inv.meals,
    totalDistinctGoods: inv.totalDistinctGoods + (storedHelmetsCount > 0 ? 1 : 0),
    kitchen: {
      mouths: kitchenOutlook.mouths,
      foodTiles: kitchenOutlook.foodTiles,
      targetFoodTiles: kitchenOutlook.targetFoodTiles,
      fiberTiles: kitchenOutlook.fiberTiles,
      medTiles: kitchenOutlook.medTiles,
      stoves: kitchenOutlook.stoves,
      targetStoves: kitchenOutlook.targetStoves,
      mealTarget: kitchenOutlook.mealTarget,
      bulkCookReady: kitchenOutlook.bulkCookReady,
      foodScalingLabel: `${kitchenOutlook.foodTiles}/${kitchenOutlook.targetFoodTiles} tiles`,
      stoveScalingLabel: `${kitchenOutlook.stoves}/${kitchenOutlook.targetStoves} stoves`,
      bulkCookLabel: kitchenOutlook.bulkCookReady ? 'Bulk Cook ×4 Ready' : 'Standard Cook',
    },
    starship: {
      visible: starshipTechUnlocked || anyModuleBuilt,
      starshipTechUnlocked,
      anyModuleBuilt,
      allReady,
      launchActive,
      counts: shipCounts,
      requiredCaskets,
      items: shipItems,
      summaryText: launchActive
        ? 'Launch Sequence Active'
        : allReady
          ? 'All Modular Hull Systems Ready'
          : `${metSystems}/${shipItems.length} Support Systems Ready`,
    },
  };
}

export interface WeaponSalvageItemView {
  weaponId: WeaponType;
  name: string;
  count: number;
  refundSteel: number;
  refundWood: number;
  yieldLabel: string;
  canSalvage: boolean;
  disabledReason: string | null;
}

export interface WeaponSalvageUiViewModel {
  hasBench: boolean;
  stationKind: 'forge' | 'table' | 'workbench' | null;
  stationLabel: string;
  canSalvageAny: boolean;
  totalSurplusCount: number;
  items: WeaponSalvageItemView[];
  disabledReason: string | null;
}

function findSalvageStationReadOnly(
  state: GameState
): { type: 'forge' | 'table' | 'workbench' } | null {
  const hasFullGrid = Boolean(
    Array.isArray(state?.tiles) &&
      state.tiles.length > 0 &&
      (state.width ?? 0) > 0 &&
      (state.height ?? 0) > 0
  );
  if (hasFullGrid) {
    const station = findForgeOrWorkbenchStation(state);
    const kind = station?.structure?.type as string | undefined;
    if (kind === 'forge' || kind === 'table' || kind === 'workbench') {
      return { type: kind };
    }
    return null;
  }
  if (!Array.isArray(state?.tiles)) return null;
  let fallback: { type: 'table' | 'workbench' } | null = null;
  for (const row of state.tiles) {
    if (!Array.isArray(row)) continue;
    for (const t of row) {
      if (!t || !t.structure || t.fire || t.blueprint || t.designation === 'deconstruct') continue;
      if (!(t.structure.hp > 0)) continue;
      const kind = t.structure.type as string;
      if (kind === 'forge') return { type: 'forge' };
      if ((kind === 'table' || kind === 'workbench') && !fallback) {
        fallback = { type: kind };
      }
    }
  }
  return fallback;
}

function formatSalvageYieldLabel(steel: number, wood: number): string {
  if (steel > 0 && wood > 0) return `+${steel} Steel / +${wood} Wood`;
  if (steel > 0) return `+${steel} Steel`;
  return `+${wood} Wood`;
}

/**
 * Pure zero-mutation view-model builder for 1-tap Surplus Weapon Salvage inside the Armory ledger.
 * Backed by Wave 24's computeWeaponSalvageRefund & salvageSurplusWeapon.
 * Lists stored non-fists weapons (count >= 1) with exact scrap yields and operational bench status.
 */
export function buildWeaponSalvageUiViewModel(state: GameState): WeaponSalvageUiViewModel {
  const station = findSalvageStationReadOnly(state);
  const hasBench = Boolean(station);
  const stationKind = station?.type ?? null;
  const stationLabel =
    stationKind === 'forge'
      ? 'Forge Ready'
      : hasBench
        ? 'Workbench Ready'
        : 'Requires Forge or Workbench';
  const campaignLocked = Boolean(state?.gameOver || state?.victory);
  const baseDisabledReason = campaignLocked
    ? 'Campaign ended'
    : !hasBench
      ? 'Build a forge or workbench first'
      : null;

  const stash = state?.weaponStash;
  const items: WeaponSalvageItemView[] = [];
  if (stash && typeof stash === 'object') {
    for (const [rawKey, rawCount] of Object.entries(stash)) {
      if (rawKey === 'fists') continue;
      const count = typeof rawCount === 'number' && Number.isSafeInteger(rawCount) ? rawCount : 0;
      if (count < 1) continue;
      const weaponId = rawKey as WeaponType;
      const def = WEAPONS[weaponId];
      if (!def) continue;
      const refund = computeWeaponSalvageRefund(weaponId);
      if (!refund) continue;
      items.push({
        weaponId,
        name: def.name,
        count,
        refundSteel: refund.steel,
        refundWood: refund.wood,
        yieldLabel: formatSalvageYieldLabel(refund.steel, refund.wood),
        canSalvage: baseDisabledReason === null,
        disabledReason: baseDisabledReason,
      });
    }
  }

  items.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const totalSurplusCount = items.reduce((sum, item) => sum + item.count, 0);
  const canSalvageAny = items.some((item) => item.canSalvage);
  const disabledReason =
    baseDisabledReason ?? (items.length === 0 ? 'No spare weapons in armory' : null);

  return {
    hasBench,
    stationKind,
    stationLabel,
    canSalvageAny,
    totalSurplusCount,
    items,
    disabledReason,
  };
}

export interface BrokenMachineMaintenanceRow {
  x: number;
  y: number;
  type: StructureType;
  name: string;
  canRepair: boolean;
  disabledReason: string | null;
}

export interface SculptureGalleryRow {
  id: string;
  title: string;
  artist: string;
  quality: FrontierSculpture['quality'];
  qualityLabel: string;
  beauty: number;
  silverValue: number;
  createdDay: number;
  canSell: boolean;
  disabledReason: string | null;
}

export interface MachineMaintenanceUiViewModel {
  components: number;
  chemfuel: number;
  brokenMachines: BrokenMachineMaintenanceRow[];
  hasRefinery: boolean;
  hasOperationalRefinery: boolean;
  hasFabrication: boolean;
  hasOperationalFabrication: boolean;
  gridPowered: boolean;
  solarFlare: boolean;
  canCraftChemfuel: boolean;
  chemfuelFeedstock: 'wood' | 'raw_food' | null;
  chemfuelCostLabel: string;
  chemfuelDisabledReason: string | null;
  canFabricateComponent: boolean;
  fabricateCostLabel: string;
  fabricateDisabledReason: string | null;
  // Wave 28 Production Machines III & Frontier Sculptures
  deepDrillsOnline: number;
  deepDrillSteelPerDay: number;
  deepDrillStonePerDay: number;
  hasSmelter: boolean;
  hasOperationalSmelter: boolean;
  canSmeltSlag: boolean;
  smeltSlagCostLabel: string;
  smeltSlagDisabledReason: string | null;
  hasDrugLab: boolean;
  hasOperationalDrugLab: boolean;
  canSynthesizeMedicine: boolean;
  synthesizeMedCostLabel: string;
  synthesizeMedDisabledReason: string | null;
  hasArtBench: boolean;
  hasOperationalArtBench: boolean;
  canSculptArt: boolean;
  sculptArtCostLabel: string;
  sculptArtDisabledReason: string | null;
  sculpturesCount: number;
  sculptureBeautyBonus: number;
  sculptures: SculptureGalleryRow[];
}

function formatSculptureQualityLabel(quality: FrontierSculpture['quality'] | string | undefined): string {
  switch (quality) {
    case 'masterwork':
      return 'Masterwork';
    case 'excellent':
      return 'Excellent';
    case 'good':
      return 'Good';
    default:
      return 'Normal';
  }
}

/**
 * Pure zero-mutation view-model builder for the Overview tab's
 * Industrial Machines & Components maintenance & crafting strip.
 * Safe on sparse or legacy saves with omitted tiles/resources/weather.
 */
export function buildMachineMaintenanceUiViewModel(
  state: GameState
): MachineMaintenanceUiViewModel {
  const components = Math.max(0, Math.floor(state?.resources?.component ?? 0));
  const chemfuel = Math.max(0, Math.floor(state?.resources?.chemfuel ?? 0));
  const wood = Math.max(0, Math.floor(state?.resources?.wood ?? 0));
  const rawFood = Math.max(0, Math.floor(state?.resources?.raw_food ?? 0));
  const steel = Math.max(0, Math.floor(state?.resources?.steel ?? 0));
  const stone = Math.max(0, Math.floor(state?.resources?.stone ?? 0));
  const silver = Math.max(0, Math.floor(state?.resources?.silver ?? 0));
  const campaignLocked = Boolean(state?.gameOver || state?.victory);
  const solarFlare = state?.weather?.type === 'solar_flare';
  const nowSec = typeof state?.gameTime === 'number' && Number.isFinite(state.gameTime) ? state.gameTime : 0;

  const hasValidGrid = Boolean(
    state &&
      Array.isArray(state.tiles) &&
      state.tiles.length > 0 &&
      typeof state.width === 'number' &&
      state.width > 0 &&
      typeof state.height === 'number' &&
      state.height > 0
  );
  const canQueryEngine = hasValidGrid && Boolean(state.weather) && Boolean(state.shipLaunch);
  const gridPowered = canQueryEngine ? getColonyPower(state).powered : false;

  const brokenMachines: BrokenMachineMaintenanceRow[] = [];
  let hasRefinery = false;
  let hasOperationalRefinery = false;
  let hasFabrication = false;
  let hasOperationalFabrication = false;
  let hasSmelter = false;
  let hasOperationalSmelter = false;
  let hasDrugLab = false;
  let hasOperationalDrugLab = false;
  let hasArtBench = false;
  let hasOperationalArtBench = false;

  if (hasValidGrid) {
    const canRepairNow = !campaignLocked && components >= 1;
    const repairDisabledReason = campaignLocked
      ? 'Campaign ended'
      : components < 1
        ? 'Need 1 Component'
        : null;

    for (let y = 0; y < state.tiles.length; y++) {
      const row = state.tiles[y];
      if (!Array.isArray(row)) continue;
      for (let x = 0; x < row.length; x++) {
        const tile = row[x];
        const st = tile?.structure;
        if (!st || !(st.hp > 0)) continue;
        const stType = st.type as StructureType;
        const isDeconstructing = tile.designation === 'deconstruct';
        const isBurning = (tile.fire ?? 0) > 0;
        const isBroken = st.brokenDown === true;

        if (isBroken) {
          brokenMachines.push({
            x: typeof tile.x === 'number' ? tile.x : x,
            y: typeof tile.y === 'number' ? tile.y : y,
            type: stType,
            name: STRUCTURES[stType]?.name ?? 'Electric Machine',
            canRepair: canRepairNow,
            disabledReason: repairDisabledReason,
          });
        }

        if (stType === 'biofuel_refinery' && !isDeconstructing) {
          hasRefinery = true;
          if (!isBroken && !isBurning) hasOperationalRefinery = true;
        } else if (stType === 'fabrication_bench' && !isDeconstructing) {
          hasFabrication = true;
          if (!isBroken && !isBurning) hasOperationalFabrication = true;
        } else if (stType === 'electric_smelter' && !isDeconstructing) {
          hasSmelter = true;
          if (!isBroken && !isBurning) hasOperationalSmelter = true;
        } else if (stType === 'drug_lab' && !isDeconstructing) {
          hasDrugLab = true;
          if (!isBurning) hasOperationalDrugLab = true;
        } else if (stType === 'art_bench' && !isDeconstructing) {
          hasArtBench = true;
          if (!isBurning) hasOperationalArtBench = true;
        }
      }
    }
  }

  brokenMachines.sort((a, b) => a.y - b.y || a.x - b.x);

  const chemfuelFeedstock: 'wood' | 'raw_food' | null =
    wood >= 12 ? 'wood' : rawFood >= 10 ? 'raw_food' : null;
  const chemfuelCostLabel =
    chemfuelFeedstock === 'wood'
      ? '12 Wood'
      : chemfuelFeedstock === 'raw_food'
        ? '10 Raw Food'
        : '12 Wood or 10 Raw Food';
  const chemfuelDisabledReason = campaignLocked
    ? 'Campaign ended'
    : !hasRefinery
      ? 'Build a Biofuel Refinery first'
      : !hasOperationalRefinery
        ? 'Repair Biofuel Refinery first'
        : solarFlare
          ? 'Offline during Solar Flare'
          : !gridPowered
            ? 'Requires grid power (170W)'
            : !chemfuelFeedstock
              ? 'Need 12 Wood or 10 Raw Food'
              : null;
  const canCraftChemfuel = chemfuelDisabledReason === null;

  const fabricateCostLabel = '10 Steel';
  const fabricateDisabledReason = campaignLocked
    ? 'Campaign ended'
    : !hasFabrication
      ? 'Build a Fabrication Bench first'
      : !hasOperationalFabrication
        ? 'Repair Fabrication Bench first'
        : solarFlare
          ? 'Offline during Solar Flare'
          : !gridPowered
            ? 'Requires grid power (250W)'
            : steel < 10
              ? 'Need 10 Steel'
              : null;
  const canFabricateComponent = fabricateDisabledReason === null;

  const drillYield = canQueryEngine
    ? getDeepDrillYieldPerDay(state)
    : { steelPerDay: 0, stonePerDay: 0, activeCount: 0 };
  const deepDrillsOnline = drillYield.activeCount;
  const deepDrillSteelPerDay = drillYield.steelPerDay;
  const deepDrillStonePerDay = drillYield.stonePerDay;

  const rawSculptures = Array.isArray(state?.sculptures) ? state.sculptures : [];
  const sculptures: SculptureGalleryRow[] = [];
  for (let i = 0; i < rawSculptures.length; i++) {
    const sc = rawSculptures[i];
    if (!sc || typeof sc.id !== 'string' || !sc.id) continue;
    sculptures.push({
      id: sc.id,
      title: typeof sc.title === 'string' && sc.title.trim() ? sc.title : 'Frontier Sculpture',
      artist: typeof sc.artist === 'string' && sc.artist.trim() ? sc.artist : 'Colony Artisan',
      quality: sc.quality ?? 'normal',
      qualityLabel: formatSculptureQualityLabel(sc.quality),
      beauty: typeof sc.beauty === 'number' && Number.isFinite(sc.beauty) ? Math.max(0, Math.round(sc.beauty)) : 2,
      silverValue:
        typeof sc.silverValue === 'number' && Number.isFinite(sc.silverValue)
          ? Math.max(1, Math.min(30, Math.round(sc.silverValue)))
          : 16,
      createdDay: typeof sc.createdDay === 'number' && Number.isFinite(sc.createdDay) ? Math.max(1, Math.floor(sc.createdDay)) : 1,
      canSell: !campaignLocked,
      disabledReason: campaignLocked ? 'Campaign ended' : null,
    });
  }
  const sculpturesCount = sculptures.length;
  const sculptureBeautyBonus = state ? getColonySculptureBeautyBonus(state) : 0;

  const smelterCdRem =
    state?.smelterCooldownUntil !== undefined &&
    Number.isFinite(state.smelterCooldownUntil) &&
    nowSec < state.smelterCooldownUntil
      ? Math.max(1, Math.ceil(state.smelterCooldownUntil - nowSec))
      : 0;
  const smeltSlagCostLabel = '14 Stone, 4 Wood';
  const smeltSlagDisabledReason = campaignLocked
    ? 'Campaign ended'
    : !hasSmelter
      ? 'Build an Electric Smelter first'
      : !hasOperationalSmelter
        ? 'Repair Electric Smelter first'
        : solarFlare
          ? 'Offline during Solar Flare'
          : !gridPowered
            ? 'Requires grid power (175W)'
            : smelterCdRem > 0
              ? `Cooling down (${smelterCdRem}s)`
              : stone < 14 && wood < 4
                ? 'Need 14 Stone & 4 Wood'
                : stone < 14
                  ? 'Need 14 Stone'
                  : wood < 4
                    ? 'Need 4 Wood'
                    : null;
  const canSmeltSlag = smeltSlagDisabledReason === null;

  const drugLabCdRem =
    state?.drugLabCooldownUntil !== undefined &&
    Number.isFinite(state.drugLabCooldownUntil) &&
    nowSec < state.drugLabCooldownUntil
      ? Math.max(1, Math.ceil(state.drugLabCooldownUntil - nowSec))
      : 0;
  const synthesizeMedCostLabel = '12 Raw Food, 12 Wood, 10 Silver';
  const missingDrugLabInputs: string[] = [];
  if (rawFood < 12) missingDrugLabInputs.push('12 Raw Food');
  if (wood < 12) missingDrugLabInputs.push('12 Wood');
  if (silver < 10) missingDrugLabInputs.push('10 Silver');
  const synthesizeMedDisabledReason = campaignLocked
    ? 'Campaign ended'
    : !hasDrugLab
      ? 'Build a Drug Lab first'
      : !hasOperationalDrugLab
        ? 'Drug Lab unavailable'
        : drugLabCdRem > 0
          ? `Synthesizing (${drugLabCdRem}s)`
          : missingDrugLabInputs.length > 0
            ? `Need ${missingDrugLabInputs.join(', ')}`
            : null;
  const canSynthesizeMedicine = synthesizeMedDisabledReason === null;

  const artBenchCdRem =
    state?.artBenchCooldownUntil !== undefined &&
    Number.isFinite(state.artBenchCooldownUntil) &&
    nowSec < state.artBenchCooldownUntil
      ? Math.max(1, Math.ceil(state.artBenchCooldownUntil - nowSec))
      : 0;
  const sculptArtCostLabel = '24 Stone, 16 Wood';
  const sculptArtDisabledReason = campaignLocked
    ? 'Campaign ended'
    : !hasArtBench
      ? 'Build an Art Bench first'
      : !hasOperationalArtBench
        ? 'Art Bench unavailable'
        : artBenchCdRem > 0
          ? `Carving (${artBenchCdRem}s)`
          : sculpturesCount >= 12
            ? 'Gallery full (12/12 sculptures)'
            : stone < 24 && wood < 16
              ? 'Need 24 Stone & 16 Wood'
              : stone < 24
                ? 'Need 24 Stone'
                : wood < 16
                  ? 'Need 16 Wood'
                  : null;
  const canSculptArt = sculptArtDisabledReason === null;

  return {
    components,
    chemfuel,
    brokenMachines,
    hasRefinery,
    hasOperationalRefinery,
    hasFabrication,
    hasOperationalFabrication,
    gridPowered,
    solarFlare,
    canCraftChemfuel,
    chemfuelFeedstock,
    chemfuelCostLabel,
    chemfuelDisabledReason,
    canFabricateComponent,
    fabricateCostLabel,
    fabricateDisabledReason,
    deepDrillsOnline,
    deepDrillSteelPerDay,
    deepDrillStonePerDay,
    hasSmelter,
    hasOperationalSmelter,
    canSmeltSlag,
    smeltSlagCostLabel,
    smeltSlagDisabledReason,
    hasDrugLab,
    hasOperationalDrugLab,
    canSynthesizeMedicine,
    synthesizeMedCostLabel,
    synthesizeMedDisabledReason,
    hasArtBench,
    hasOperationalArtBench,
    canSculptArt,
    sculptArtCostLabel,
    sculptArtDisabledReason,
    sculpturesCount,
    sculptureBeautyBonus,
    sculptures,
  };
}

export interface PowerGridDryGeneratorRow {
  x: number;
  y: number;
  type: 'wood_generator' | 'chemfuel_generator';
  name: string;
  fuelPct: number;
  canRefuel: boolean;
  fuelResource: 'wood' | 'chemfuel';
  disabledReason: string | null;
}

export interface PowerGridSwitchRow {
  x: number;
  y: number;
  switchOff: boolean;
  canToggle: boolean;
  disabledReason: string | null;
}

export interface PowerGridSourcePill {
  key: 'solar' | 'wood' | 'chemfuel' | 'wind' | 'watermill' | 'geothermal' | 'vanometric';
  label: string;
  watts: number;
  wattageLabel: string;
}

export interface PowerGridUiViewModel {
  solarW: number;
  woodGenW: number;
  chemfuelGenW: number;
  windW: number;
  watermillW: number;
  geothermalW: number;
  vanometricW: number;
  totalGeneratedW: number;
  demandW: number;
  netW: number;
  storedWh: number;
  maxWh: number;
  batterySupplyW: number;
  solarFlare: boolean;
  loadShedActive: boolean;
  fuelGeneratorsOffline: number;
  avgWindClearancePct: number;
  geysersTotal: number;
  geysersTapped: number;
  geyserLabel: string;
  sourcePills: PowerGridSourcePill[];
  dryGenerators: PowerGridDryGeneratorRow[];
  switches: PowerGridSwitchRow[];
}

function formatGridWattsInt(watts: number): string {
  const rounded = Math.round(Math.abs(watts));
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatGridSignedWatts(watts: number): string {
  const rounded = Math.round(watts);
  if (rounded > 0) return `+${formatGridWattsInt(rounded)}W`;
  if (rounded < 0) return `-${formatGridWattsInt(rounded)}W`;
  return '0W';
}

/**
 * Pure zero-mutation view-model builder for the Overview tab's
 * Power Grid & Generators breakdown card (sources, Steam Geysers, dry fuel generators, switches).
 * Safe on fresh, sparse, or legacy saves.
 */
export function buildPowerGridUiViewModel(state: GameState): PowerGridUiViewModel {
  const campaignLocked = Boolean(state?.gameOver || state?.victory);
  const solarFlare = state?.weather?.type === 'solar_flare';
  const wood = Math.max(0, Math.floor(state?.resources?.wood ?? 0));
  const chemfuel = Math.max(0, Math.floor(state?.resources?.chemfuel ?? 0));

  const hasValidGrid = Boolean(
    state &&
      Array.isArray(state.tiles) &&
      state.tiles.length > 0 &&
      typeof state.width === 'number' &&
      state.width > 0 &&
      typeof state.height === 'number' &&
      state.height > 0
  );
  const canQueryBreakdown = hasValidGrid && Array.isArray(state.pawns);

  let solarW = 0;
  let woodGenW = 0;
  let chemfuelGenW = 0;
  let windW = 0;
  let watermillW = 0;
  let geothermalW = 0;
  let vanometricW = 0;
  let totalGeneratedW = 0;
  let demandW = 0;
  let netW = 0;
  let batterySupplyW = 0;
  let storedWh = 0;
  let maxWh = 0;
  let loadShedActive = false;
  let fuelGeneratorsOffline = 0;
  let avgWindClearancePct = 100;
  let geysersTotal = 0;
  let geysersTapped = 0;

  if (canQueryBreakdown) {
    const bd = getColonyPowerBreakdown(state);
    solarW = bd.solarW;
    woodGenW = bd.woodGenW;
    chemfuelGenW = bd.chemfuelGenW;
    windW = bd.windW;
    watermillW = bd.watermillW;
    geothermalW = bd.geothermalW;
    vanometricW = bd.vanometricW;
    totalGeneratedW = bd.totalGeneratedW;
    demandW = bd.demandW;
    netW = bd.netW;
    batterySupplyW = bd.batterySupplyW;
    storedWh = bd.storedWh;
    maxWh = bd.maxWh;
    loadShedActive = bd.loadShedActive;
    fuelGeneratorsOffline = bd.fuelGeneratorsOffline;
    avgWindClearancePct = bd.avgWindClearancePct;
    geysersTotal = bd.geysersTotal;
    geysersTapped = bd.geysersTapped;
  } else if (hasValidGrid) {
    loadShedActive = isColonyLoadShedActive(state);
    const geysers = getSteamGeysers(state);
    geysersTotal = geysers.length;
    for (let i = 0; i < geysers.length; i++) {
      const g = geysers[i];
      if (state.tiles[g.y]?.[g.x]?.structure?.type === 'geothermal_generator') {
        geysersTapped += 1;
      }
    }
  }

  const dryGenerators: PowerGridDryGeneratorRow[] = [];
  const switches: PowerGridSwitchRow[] = [];

  if (hasValidGrid) {
    for (let y = 0; y < state.tiles.length; y++) {
      const row = state.tiles[y];
      if (!Array.isArray(row)) continue;
      for (let x = 0; x < row.length; x++) {
        const tile = row[x];
        const st = tile?.structure;
        if (!st || !(st.hp > 0)) continue;
        if ((tile.fire ?? 0) > 0 || tile.designation === 'deconstruct') continue;

        const tx = typeof tile.x === 'number' ? tile.x : x;
        const ty = typeof tile.y === 'number' ? tile.y : y;

        if (st.type === 'wood_generator' || st.type === 'chemfuel_generator') {
          if (st.brokenDown === true) continue;
          const isWood = st.type === 'wood_generator';
          const fuelLevel = Math.max(
            0,
            Math.min(1, typeof st.fuelLevel === 'number' && Number.isFinite(st.fuelLevel) ? st.fuelLevel : 0.5)
          );
          if (fuelLevel < 0.35) {
            const minCost = isWood ? 4 : 1;
            const avail = isWood ? wood : chemfuel;
            const disabledReason = campaignLocked
              ? 'Campaign ended'
              : avail < minCost
                ? isWood
                  ? 'Need at least 4 Wood'
                  : 'Need at least 1 Chemfuel'
                : null;
            dryGenerators.push({
              x: tx,
              y: ty,
              type: st.type,
              name: STRUCTURES[st.type]?.name ?? (isWood ? 'Wood-Fired Generator' : 'Chemfuel Generator'),
              fuelPct: Math.round(fuelLevel * 100),
              canRefuel: disabledReason === null,
              fuelResource: isWood ? 'wood' : 'chemfuel',
              disabledReason,
            });
          }
        } else if (st.type === 'power_switch') {
          switches.push({
            x: tx,
            y: ty,
            switchOff: st.switchOff === true,
            canToggle: !campaignLocked,
            disabledReason: campaignLocked ? 'Campaign ended' : null,
          });
        }
      }
    }
  }

  dryGenerators.sort((a, b) => a.fuelPct - b.fuelPct || a.y - b.y || a.x - b.x);
  switches.sort((a, b) => a.y - b.y || a.x - b.x);

  const rawSources: Array<{ key: PowerGridSourcePill['key']; label: string; watts: number }> = [
    { key: 'geothermal', label: 'Geothermal', watts: geothermalW },
    { key: 'wind', label: 'Wind', watts: windW },
    { key: 'watermill', label: 'Watermill', watts: watermillW },
    { key: 'wood', label: 'Wood', watts: woodGenW },
    { key: 'chemfuel', label: 'Chemfuel', watts: chemfuelGenW },
    { key: 'vanometric', label: 'Vanometric', watts: vanometricW },
    { key: 'solar', label: 'Solar', watts: solarW },
  ];
  const sourcePills: PowerGridSourcePill[] = rawSources
    .filter((s) => s.watts > 0)
    .map((s) => ({
      key: s.key,
      label: s.label,
      watts: s.watts,
      wattageLabel: formatGridSignedWatts(s.watts),
    }));

  const geyserLabel = `${geysersTapped}/${geysersTotal} Tapped`;

  return {
    solarW,
    woodGenW,
    chemfuelGenW,
    windW,
    watermillW,
    geothermalW,
    vanometricW,
    totalGeneratedW,
    demandW,
    netW,
    storedWh,
    maxWh,
    batterySupplyW,
    solarFlare,
    loadShedActive,
    fuelGeneratorsOffline,
    avgWindClearancePct,
    geysersTotal,
    geysersTapped,
    geyserLabel,
    sourcePills,
    dryGenerators,
    switches,
  };
}

interface Wave28MachineProductionSectionProps {
  vm: MachineMaintenanceUiViewModel;
  onSmeltSlag: () => void;
  onSynthesizeMed: () => void;
  onSculptArt: () => void;
  onSellSculpture: (sc: SculptureGalleryRow) => void;
}

const Wave28MachineProductionSection: React.FC<Wave28MachineProductionSectionProps> = ({
  vm,
  onSmeltSlag,
  onSynthesizeMed,
  onSculptArt,
  onSellSculpture,
}) => {
  const showDeepDrillOrGallerySummary =
    vm.deepDrillsOnline > 0 || vm.hasArtBench || vm.sculpturesCount > 0;
  const showQuickActions = vm.hasSmelter || vm.hasDrugLab || vm.hasArtBench;
  if (!showDeepDrillOrGallerySummary && !showQuickActions) return null;

  return (
    <div data-testid="machine-wave28-section" className="space-y-2">
      {showDeepDrillOrGallerySummary && (
        <div className="grid grid-cols-2 gap-2 text-xs rf-nums">
          <div
            data-testid="machine-deep-drills-summary"
            className="min-w-0 rounded-xl bg-[#162024] border border-white/10 px-2.5 py-2 flex flex-col gap-0.5"
          >
            <span className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold truncate">
              Deep Drills Online
            </span>
            <div className="flex items-baseline justify-between gap-1.5 flex-wrap">
              <strong className="text-sm font-extrabold text-[#F1EDE2]">
                {vm.deepDrillsOnline}/3
              </strong>
              <span className="text-[11px] font-semibold text-[#E8AD55]">
                +{vm.deepDrillSteelPerDay} Steel/day
              </span>
            </div>
          </div>
          <div
            data-testid="machine-sculptures-summary"
            className="min-w-0 rounded-xl bg-[#162024] border border-white/10 px-2.5 py-2 flex flex-col gap-0.5"
          >
            <span className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold truncate">
              Frontier Sculptures
            </span>
            <div className="flex items-baseline justify-between gap-1.5 flex-wrap">
              <strong className="text-sm font-extrabold text-[#F1EDE2]">
                {vm.sculpturesCount}/12
              </strong>
              <span className="text-[11px] font-semibold text-[#C4B5FD]">
                +{vm.sculptureBeautyBonus} Beauty
              </span>
            </div>
          </div>
        </div>
      )}

      {showQuickActions && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {vm.hasSmelter && (
              <button
                type="button"
                data-testid="machine-smelt-slag-btn"
                disabled={!vm.canSmeltSlag}
                title={vm.smeltSlagDisabledReason ?? `Smelt Slag (+8 Steel) · ${vm.smeltSlagCostLabel}`}
                onClick={onSmeltSlag}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
              >
                <ResourceIcon type="steel" className="w-3.5 h-3.5 shrink-0" />
                <span>Smelt Slag</span>
                <span className="text-[10px] opacity-80 rf-nums">({vm.smeltSlagCostLabel})</span>
              </button>
            )}
            {vm.hasDrugLab && (
              <button
                type="button"
                data-testid="machine-synthesize-med-btn"
                disabled={!vm.canSynthesizeMedicine}
                title={
                  vm.synthesizeMedDisabledReason ??
                  `Synthesize Medicine (+2 Med) · ${vm.synthesizeMedCostLabel}`
                }
                onClick={onSynthesizeMed}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
              >
                <ResourceIcon type="medicine" className="w-3.5 h-3.5 shrink-0" />
                <span>Synthesize Med</span>
                <span className="text-[10px] opacity-80 rf-nums">(+2 Med)</span>
              </button>
            )}
            {vm.hasArtBench && (
              <button
                type="button"
                data-testid="machine-sculpt-art-btn"
                disabled={!vm.canSculptArt}
                title={vm.sculptArtDisabledReason ?? `Sculpt Frontier Art · ${vm.sculptArtCostLabel}`}
                onClick={onSculptArt}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" aria-hidden />
                <span>Sculpt Art</span>
                <span className="text-[10px] opacity-80 rf-nums">({vm.sculptArtCostLabel})</span>
              </button>
            )}
          </div>
          {((vm.hasSmelter && vm.smeltSlagDisabledReason) ||
            (vm.hasDrugLab && vm.synthesizeMedDisabledReason) ||
            (vm.hasArtBench && vm.sculptArtDisabledReason)) && (
            <div className="text-[11px] text-[#FFD08A] leading-snug space-y-0.5">
              {vm.hasSmelter && vm.smeltSlagDisabledReason && (
                <div>Electric Smelter: {vm.smeltSlagDisabledReason}</div>
              )}
              {vm.hasDrugLab && vm.synthesizeMedDisabledReason && (
                <div>Drug Lab: {vm.synthesizeMedDisabledReason}</div>
              )}
              {vm.hasArtBench && vm.sculptArtDisabledReason && (
                <div>Art Bench: {vm.sculptArtDisabledReason}</div>
              )}
            </div>
          )}
        </div>
      )}

      {vm.sculptures.length > 0 && (
        <div data-testid="machine-sculptures-list" className="space-y-1.5">
          {vm.sculptures.map((sc) => (
            <div
              key={sc.id}
              data-testid={`machine-sculpture-row-${sc.id}`}
              className="rounded-xl bg-[#162024] border border-[#A78BFA]/35 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  <span className="font-bold text-[#F1EDE2] truncate">{sc.title}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#2A2240] border border-[#A78BFA]/45 text-[#DDD6FE] text-[10px] font-bold">
                    {sc.qualityLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1] rf-nums mt-0.5">
                  By {sc.artist} &middot; +{sc.beauty} Beauty &middot; {sc.silverValue} Silver
                </div>
              </div>
              <button
                type="button"
                data-testid={`machine-sell-sculpture-btn-${sc.id}`}
                disabled={!sc.canSell}
                title={sc.disabledReason ?? `Sell "${sc.title}" for +${sc.silverValue} Silver`}
                onClick={() => onSellSculpture(sc)}
                className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold shrink-0 transition"
              >
                Sell (+{sc.silverValue} Silver)
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

type ModalTab = 'research' | 'trade' | 'overview';

interface PowerGridBreakdownCardProps {
  vm: PowerGridUiViewModel;
  feedback: { ok: boolean; text: string } | null;
  onRefuelGenerator: (gen: PowerGridDryGeneratorRow) => void;
  onFlipSwitch: (sw: PowerGridSwitchRow) => void;
}

const PowerGridBreakdownCard: React.FC<PowerGridBreakdownCardProps> = ({
  vm,
  feedback,
  onRefuelGenerator,
  onFlipSwitch,
}) => {
  return (
    <div
      data-testid="power-grid-breakdown-card"
      className="rim-panel rounded-2xl p-3.5 space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h4 className="rim-display text-base font-bold text-[#F1EDE2] flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden />
            <span>Power Grid &amp; Generators</span>
          </h4>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            data-testid="power-grid-geyser-count"
            className="px-2 py-1 rounded-lg text-[11px] font-bold border bg-[#132926]/85 border-[#2DD4BF]/45 text-[#99F6E4] rf-nums shrink-0"
          >
            Steam Geysers: {vm.geyserLabel}
          </span>
          <span
            data-testid="power-grid-load-shed-badge"
            className={`px-2 py-1 rounded-lg text-[11px] font-bold border shrink-0 inline-flex items-center gap-1 ${
              vm.solarFlare
                ? 'bg-[#B9382F]/25 border-[#E56358]/55 text-[#FFB4AC]'
                : vm.loadShedActive
                  ? 'bg-[#2B2016] border-[#F1A543]/60 text-[#FFD08A]'
                  : 'bg-[#71BD88]/20 border-[#71BD88]/50 text-[#9CE3B2]'
            }`}
          >
            <Power className="w-3 h-3 shrink-0" aria-hidden />
            <span>
              {vm.solarFlare
                ? 'Solar Flare Outage'
                : vm.loadShedActive
                  ? 'Load Shedding ON'
                  : 'Full Grid ON'}
            </span>
          </span>
        </div>
      </div>

      {/* Compact Net / Battery Strip (390px zero-overflow 2-col grid) */}
      <div className="grid grid-cols-2 gap-2 text-xs rf-nums">
        <div className="min-w-0 rounded-xl bg-[#162024] border border-white/10 px-2.5 py-2 flex flex-col gap-0.5">
          <span className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold truncate">
            Net Grid Output
          </span>
          <div className="flex items-baseline justify-between gap-1.5 flex-wrap">
            <strong
              className={`text-sm font-extrabold ${
                vm.solarFlare
                  ? 'text-[#F08076]'
                  : vm.netW >= 0
                    ? 'text-[#71BD88]'
                    : 'text-[#F1A543]'
              }`}
            >
              {formatGridSignedWatts(vm.netW)}
            </strong>
            <span className="text-[11px] text-[#AEC0C1]">
              {formatGridWattsInt(vm.totalGeneratedW)}W / {formatGridWattsInt(vm.demandW)}W
            </span>
          </div>
        </div>
        <div className="min-w-0 rounded-xl bg-[#162024] border border-white/10 px-2.5 py-2 flex flex-col gap-0.5">
          <span className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold truncate">
            Battery Reserve
          </span>
          <div className="flex items-baseline justify-between gap-1.5 flex-wrap">
            <strong className="text-sm font-extrabold text-[#65B5CE]">
              {vm.storedWh}/{vm.maxWh} Wh
            </strong>
            {vm.batterySupplyW > 0 && (
              <span className="text-[11px] text-[#98DBEC]">
                +{formatGridWattsInt(vm.batterySupplyW)}W max
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Per-Source Wattage Pills */}
      <div data-testid="power-grid-source-pills" className="flex flex-wrap items-center gap-1.5 text-[11px] rf-nums">
        {vm.sourcePills.length > 0 ? (
          vm.sourcePills.map((pill) => (
            <span
              key={pill.key}
              data-testid={`power-source-pill-${pill.key}`}
              className="px-2 py-1 rounded-lg bg-[#162024] border border-[#65B5CE]/35 text-[#F1EDE2] font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <span className="text-[#AEC0C1]">{pill.label}</span>
              <strong className="text-[#98DBEC]">{pill.wattageLabel}</strong>
            </span>
          ))
        ) : (
          <span className="px-2 py-1 rounded-lg bg-[#162024] border border-white/10 text-[#AEC0C1] font-semibold">
            {vm.solarFlare ? 'All generators offline during Solar Flare (0W)' : 'No active power generation (0W)'}
          </span>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="power-grid-feedback"
          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border ${
            feedback.ok
              ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
              : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 1-Tap Refuel for Dry / Low-Fuel Generators */}
      {vm.dryGenerators.length > 0 && (
        <div data-testid="power-grid-dry-generators" className="space-y-1.5">
          {vm.dryGenerators.map((gen) => (
            <div
              key={`${gen.x}-${gen.y}`}
              data-testid={`power-grid-dry-row-${gen.x}-${gen.y}`}
              className="rounded-xl bg-[#2B2016]/85 border border-[#F1A543]/50 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  <Flame className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" aria-hidden />
                  <span className="font-bold text-[#F1EDE2] truncate">{gen.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#B9382F]/35 text-[#FFB4AC] text-[10px] font-bold rf-nums">
                    {gen.fuelPct <= 0 ? 'Out of Fuel' : `${gen.fuelPct}% Fuel`}
                  </span>
                </div>
                {gen.disabledReason && (
                  <div className="text-[11px] text-[#FFD08A] mt-0.5">{gen.disabledReason}</div>
                )}
              </div>
              <button
                type="button"
                data-testid={`power-grid-refuel-btn-${gen.x}-${gen.y}`}
                disabled={!gen.canRefuel}
                title={
                  gen.disabledReason ??
                  `Refuel ${gen.name} with ${gen.fuelResource === 'chemfuel' ? 'Chemfuel' : 'Wood'}`
                }
                onClick={() => onRefuelGenerator(gen)}
                className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold shrink-0 transition"
              >
                Refuel
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 1-Tap Power Switches (Flip Breaker) */}
      {vm.switches.length > 0 && (
        <div data-testid="power-grid-switches" className="space-y-1.5">
          {vm.switches.map((sw, idx) => (
            <div
              key={`${sw.x}-${sw.y}`}
              data-testid={`power-grid-switch-row-${sw.x}-${sw.y}`}
              className="rounded-xl bg-[#162024] border border-white/10 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  <Power className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                  <span className="font-bold text-[#F1EDE2]">Power Switch #{idx + 1}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      sw.switchOff
                        ? 'bg-[#F1A543]/25 text-[#FFD08A]'
                        : 'bg-[#71BD88]/25 text-[#9CE3B2]'
                    }`}
                  >
                    {sw.switchOff ? 'Load Shed ON' : 'Load Shed OFF'}
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1] mt-0.5">
                  {sw.switchOff
                    ? 'Heavy industry shed to protect defenses & kitchen.'
                    : 'All industrial machines connected to grid.'}
                </div>
              </div>
              <button
                type="button"
                data-testid={`power-grid-switch-btn-${sw.x}-${sw.y}`}
                disabled={!sw.canToggle}
                title={sw.disabledReason ?? 'Flip Power Switch breaker'}
                onClick={() => onFlipSwitch(sw)}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold shrink-0 transition"
              >
                Flip Breaker
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
}

function getTechName(id: TechId): string {
  return TECH_TREE.find((t) => t.id === id)?.name ?? id;
}

export const ResearchTradeModal: React.FC<ResearchTradeModalProps> = ({
  state,
  initialTab = 'research',
  onClose,
  onMutate,
  onOpenProfile,
  onJumpTo,
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [contractTick, setContractTick] = useState(0);
  const [contractFeedback, setContractFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [salvageFeedback, setSalvageFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [machineFeedback, setMachineFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [powerFeedback, setPowerFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Triggered whenever local contract, salvage, or machine actions run; view-models are strictly read-only on `state`.
  void contractTick;
  const tradeMarketVm = buildTradeMarketContractsViewModel(state);
  const depotVm = buildIndoorDepotUiViewModel(state);
  const salvageVm = buildWeaponSalvageUiViewModel(state);
  const machineVm = buildMachineMaintenanceUiViewModel(state);
  const powerGridVm = buildPowerGridUiViewModel(state);

  const livingColonists = residents(state);

  const hasDesk = hasBuiltStructure(state, 'research_bench');
  const power = getColonyPower(state);
  const foodStats = getColonyFoodAnalytics(state);
  const shelter = getShelterStatus(state);
  const wealth = getColonyWealth(state);
  const ambientTemp = getAmbientTemperature(state);
  const currentActiveTechId: TechId | null = (() => {
    const candidate = state.research.activeTech;
    if (!candidate || state.research.unlocked[candidate]) return null;
    const def = TECH_TREE.find((t) => t.id === candidate);
    if (!def) return null;
    if (def.requires && !def.requires.every((req) => state.research.unlocked[req])) return null;
    return candidate;
  })();

  // Live Scholar RP/s Estimate
  const scholarMetrics = useMemo(() => {
    const researchers = livingColonists.filter(
      (p) =>
        !p.downed &&
        !p.awayOnExpeditionId &&
        p.roles.researcher &&
        (p.priorities?.researcher ?? 2) > 0
    );
    const activelyResearching = researchers.filter(p => {
      if(p.job.type!=='research' || !state.research.activeTech || state.research.unlocked[state.research.activeTech]) return false;
      const {targetX:x,targetY:y}=p.job;
      return x!=null && y!=null && state.tiles[y]?.[x]?.structure?.type==='research_bench' &&
        Math.hypot(p.x-x-.5,p.y-y-.5)<=1.55;
    });
    const deskCount = countBuiltStructure(state, 'research_bench');
    const perSecond=activelyResearching.reduce((sum,p)=>{
      const trait=p.trait==='Industrious'?1.3:p.trait==='Lazy'?0.8:1;
      const work=trait*(state.activeEdict==='overtime'?1.25:1)*(p.hasBionic?1.3:1)*getPawnImpairment(p).workMult;
      const lab=getRoomAt(state,p.job.targetX!,p.job.targetY!)?.kind==='lab'?1.18:1;
      return sum+(0.26+p.skills.intellectual*0.032)*work*(power.powered?1.25:0.85)*lab;
    },0);

    return {
      assignedCount: researchers.length,
      workingCount: activelyResearching.length,
      deskCount,
      rpPerSec: Number(perSecond.toFixed(1)),
      poweredBonus: deskCount > 0 && power.powered,
    };
  }, [livingColonists, state, power.powered]);

  // Overview Population & Happiness Metrics
  const overviewMetrics = useMemo(() => {
    const away = livingColonists.filter((p) => Boolean(p.awayOnExpeditionId));
    const injured = livingColonists.filter(
      (p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.85 || Boolean(p.illness)
    );
    const healthy = livingColonists.length - injured.length;
    const idle = livingColonists.filter(
      (p) => !p.downed && !p.awayOnExpeditionId && p.job.type === 'idle'
    ).length;
    const working = livingColonists.filter(p=>!p.downed && !p.awayOnExpeditionId && !p.drafted &&
      ['chop','mine','harvest','hunt','sow','build','repair','firefight','deconstruct','cook','research','haul',
       'tend','rescue','clean','bury'].includes(p.job.type)).length;

    const avgMood =
      livingColonists.length > 0
        ? Math.round(livingColonists.reduce((acc, p) => acc + p.mood, 0) / livingColonists.length)
        : 0;
    const byMood = [...livingColonists].sort((a, b) => b.mood - a.mood);
    const happiest = byMood[0] ?? null;
    const mostStressed = byMood.length > 1 ? byMood[byMood.length - 1] : byMood[0] ?? null;

    const drafted = livingColonists.filter((p) => p.drafted).length;
    const turrets = countBuiltStructure(state, 'turret');
    const mortars = countBuiltStructure(state, 'mortar');
    const traps = countBuiltStructure(state, 'spike_trap');
    const sandbags = countBuiltStructure(state, 'sandbag');

    return {
      total: livingColonists.length,
      healthy,
      injured: injured.length,
      working,
      idle,
      away: away.length,
      avgMood,
      happiest,
      mostStressed,
      drafted,
      turrets,
      mortars,
      traps,
      sandbags,
    };
  }, [livingColonists, state]);

  const directorName =
    DIRECTORS.find((d) => d.id === state.directorId || d.difficulty === state.difficulty)?.name ??
    'Director Kestrel';

  const traderSilver = state.trader.traderSilver ?? DEFAULT_TRADER_SILVER;
  const traderStock = state.trader.stock ?? DEFAULT_TRADER_STOCK;
  const traderTimeLeft = Math.max(0, Math.round(state.trader.leavesAt - state.gameTime));
  const rallyActive = Boolean(state.rallyUntil && state.rallyUntil > state.gameTime);

  const handleHailTrader = () => {
    if (state.trader.available || state.resources.silver < 20) return;
    state.resources.silver -= 20;
    triggerStorytellerEvent(state, 'trader');
    onMutate();
  };

  const handleFulfillArtisanContract = (contract: ArtisanContractCardView) => {
    const res = fulfillArtisanContract(state, contract.id);
    if (res.ok) {
      setContractFeedback({
        ok: true,
        text: `Delivered ${res.quantityDeducted} ${contract.itemLabel} to ${contract.factionName} (+${res.silverPaid} Silver, +${res.trustGain} Trust).`,
      });
      setContractTick((t) => t + 1);
      onMutate();
      return;
    }
    const reasonText =
      res.reason === 'insufficient_inventory'
        ? `Need ${Math.max(0, (res.requiredQuantity ?? contract.required) - (res.availableQuantity ?? contract.available))} more ${contract.itemLabel}.`
        : res.reason === 'already_completed'
          ? 'This contract has already been fulfilled.'
          : res.reason === 'contract_expired'
            ? 'This contract has expired.'
            : 'Contract is no longer available.';
    setContractFeedback({ ok: false, text: reasonText });
    setContractTick((t) => t + 1);
  };

  const handleSalvageWeapon = (item: WeaponSalvageItemView) => {
    const res = salvageSurplusWeapon(state, item.weaponId);
    if (res.ok && res.refunded) {
      const yieldText = formatSalvageYieldLabel(res.refunded.steel, res.refunded.wood);
      setSalvageFeedback({
        ok: true,
        text: `Salvaged 1 ${item.name} into ${yieldText}.`,
      });
      setContractTick((t) => t + 1);
      onMutate();
      return;
    }
    setSalvageFeedback({
      ok: false,
      text: res.reason ?? item.disabledReason ?? `Could not salvage ${item.name}.`,
    });
    setContractTick((t) => t + 1);
  };

  const handleRepairBrokenMachine = (bm: BrokenMachineMaintenanceRow) => {
    const ok = repairBrokenMachine(state, bm.x, bm.y);
    setMachineFeedback(
      ok
        ? { ok: true, text: `Repaired ${bm.name} (-1 Component).` }
        : { ok: false, text: bm.disabledReason ?? `Need 1 Component to repair ${bm.name}.` }
    );
    setContractTick((t) => t + 1);
    if (ok) onMutate();
  };

  const handleRefineChemfuel = () => {
    const res = craftChemfuelAtRefinery(state, machineVm.chemfuelFeedstock ?? 'wood');
    setMachineFeedback({ ok: res.ok, text: res.reason });
    setContractTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleFabricateComponent = () => {
    const res = fabricateComponentAtBench(state);
    setMachineFeedback({ ok: res.ok, text: res.reason });
    setContractTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleSmeltSlag = () => {
    const res = smeltSlagAtSmelter(state);
    setMachineFeedback({ ok: res.ok, text: res.reason });
    setContractTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleSynthesizeMed = () => {
    const res = synthesizeMedicineAtDrugLab(state);
    setMachineFeedback({ ok: res.ok, text: res.reason });
    setContractTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleSculptArt = () => {
    const res = sculptArtAtBench(state);
    setMachineFeedback({ ok: res.ok, text: res.reason });
    setContractTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleSellSculpture = (sc: SculptureGalleryRow) => {
    const res = sellSculptureForSilver(state, sc.id);
    setMachineFeedback({ ok: res.ok, text: res.reason });
    setContractTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleRefuelDryGenerator = (gen: PowerGridDryGeneratorRow) => {
    const res = refuelPowerGenerator(state, gen.x, gen.y);
    setPowerFeedback(
      res.ok
        ? {
            ok: true,
            text: `Refueled ${gen.name} (-${res.amountSpent} ${res.resourceSpent === 'chemfuel' ? 'Chemfuel' : 'Wood'}).`,
          }
        : {
            ok: false,
            text: res.reason ?? gen.disabledReason ?? `Could not refuel ${gen.name}.`,
          }
    );
    setContractTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleFlipPowerSwitch = (sw: PowerGridSwitchRow) => {
    const res = togglePowerSwitch(state, sw.x, sw.y);
    setPowerFeedback(
      res.ok
        ? {
            ok: true,
            text: res.switchOff
              ? 'Load Shedding ON — heavy industry paused to protect defenses & kitchen.'
              : 'Load Shedding OFF — full industrial grid restored.',
          }
        : {
            ok: false,
            text: res.reason ?? sw.disabledReason ?? 'Could not flip Power Switch.',
          }
    );
    setContractTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  return (
    <div className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/82 backdrop-blur-sm flex items-center justify-center">
      <div className="w-full max-w-4xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-[#11191C] border-b border-[#AEC0C1]/20 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#26363B] border border-[#E8AD55]/50 flex items-center justify-center text-[#E8AD55] shrink-0">
              {tab === 'research' ? (
                <FlaskConical className="w-5 h-5 text-[#A799D6]" />
              ) : tab === 'trade' ? (
                <Coins className="w-5 h-5 text-[#E8AD55]" />
              ) : (
                <Users className="w-5 h-5 text-[#65B5CE]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E8AD55]">
                Colony Command Ledger
              </div>
              <h2 className="rim-display text-lg sm:text-xl font-bold text-[#F1EDE2] truncate leading-tight">
                {state.colonyName} · Day <span className="rf-nums">{state.day}</span>
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2]"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Crisp Tabs (>=44px) */}
        <div className="grid grid-cols-3 gap-1.5 px-3 py-2 bg-[#162024] border-b border-[#AEC0C1]/18 shrink-0">
          <button
            type="button"
            onClick={() => setTab('research')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              tab === 'research' ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
            }`}
          >
            <FlaskConical className="w-4 h-4 shrink-0" />
            <span>Research</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('trade')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              tab === 'trade' ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
            }`}
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>Trade</span>
            {tradeMarketVm.contracts.readyCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#71BD88] text-[#11191C] rf-nums leading-none shrink-0">
                {tradeMarketVm.contracts.readyCount}
              </span>
            ) : (
              state.trader.available && (
                <span className="w-2.5 h-2.5 rounded-full bg-[#71BD88] shrink-0" />
              )
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              tab === 'overview' ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Overview</span>
            <span className="hidden sm:inline">Colony Overview</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 bg-[#11191C]/65">
          {/* ============================================================== */}
          {/* TAB 1: RESEARCH                                                */}
          {/* ============================================================== */}
          {tab === 'research' && (
            <div className="space-y-3">
              {/* Live Scholar RP/s & Desk Banner */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#272238] border border-[#A799D6]/55 flex items-center justify-center text-[#A799D6] shrink-0">
                    <FlaskConical className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#F1EDE2]">
                      Active Project:{' '}
                      <span className="text-[#A799D6]">
                        {currentActiveTechId ? getTechName(currentActiveTechId) : 'None Selected'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#AEC0C1] rf-nums">
                      {hasDesk
                        ? `${scholarMetrics.deskCount} Research Desk${scholarMetrics.deskCount > 1 ? 's' : ''} · ${scholarMetrics.workingCount} researching (${scholarMetrics.assignedCount} assigned)${scholarMetrics.poweredBonus ? ' · Grid powered' : ' · Slower without power'}`
                        : 'Build a Research Desk (Build → Tech → Desk) to begin generating Research Points.'}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#26363B] border border-[#A799D6]/45 px-3 py-2 text-right shrink-0">
                  <div className="text-[11px] uppercase font-bold text-[#AEC0C1]">Scholar Output</div>
                  <div className="rim-display text-lg font-bold text-[#A799D6] rf-nums leading-none mt-0.5">
                    {scholarMetrics.rpPerSec > 0 ? `+${scholarMetrics.rpPerSec} RP/s` : '0.0 RP/s'}
                  </div>
                </div>
              </div>

              {!hasDesk && (
                <div className="rounded-xl bg-[#2A2233] border border-[#A799D6]/55 px-3.5 py-2.5 text-xs text-[#F1EDE2] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#F1A543] shrink-0" />
                  <span>
                    No <strong>Research Desk</strong> built yet. Construct one so your scholars can
                    progress through Drift-7 technologies.
                  </span>
                </div>
              )}

              {/* Tech Tree Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {TECH_TREE.map((tech) => {
                  const unlocked = Boolean(state.research.unlocked[tech.id]);
                  const prog = Math.min(tech.cost, Math.round(state.research.progress[tech.id] ?? 0));
                  const pct = unlocked ? 100 : Math.min(100, Math.round((prog / tech.cost) * 100));

                  const missingReqs = (tech.requires ?? []).filter(
                    (reqId) => !state.research.unlocked[reqId]
                  );
                  const locked = !unlocked && missingReqs.length > 0;
                  const active = !unlocked && !locked && currentActiveTechId === tech.id;
                  const discoveryNote = state.discoveryFlags?.[tech.id];

                  return (
                    <div
                      key={tech.id}
                      className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                        unlocked
                          ? 'bg-[#172821] border-[#71BD88]/55'
                          : active
                            ? 'bg-[#221F30] border-[#A799D6] ring-1 ring-[#A799D6]/60 shadow-md'
                            : locked
                              ? 'bg-[#182125] border-[#AEC0C1]/18 opacity-90'
                              : 'rim-panel border-[#AEC0C1]/25'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: tech.color }}
                            />
                            <h3 className="rim-display text-base font-bold text-[#F1EDE2] truncate">
                              {tech.name}
                            </h3>
                          </div>

                          {unlocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#71BD88]/20 text-[#71BD88] shrink-0">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Unlocked
                            </span>
                          ) : active ? (
                            <span
                              data-testid="tech-active-badge"
                              className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#A799D6]/25 text-[#A799D6] border border-[#A799D6]/50 shrink-0"
                            >
                              Researching Now
                            </span>
                          ) : locked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#26363B] text-[#F1A543] border border-[#F1A543]/40 shrink-0">
                              <Lock className="w-3 h-3" /> Locked
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold text-[#AEC0C1] rf-nums shrink-0">
                              {tech.cost} RP
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-[#AEC0C1] leading-snug">{tech.description}</p>

                        <div className="rounded-lg bg-[#11191C]/75 border border-[#AEC0C1]/18 px-2.5 py-1.5 text-xs font-semibold text-[#F1EDE2]">
                          {tech.effectSummary}
                        </div>

                        {/* Prerequisite Lock Badge */}
                        {locked && (
                          <div className="inline-flex flex-wrap items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#2E2419] border border-[#F1A543]/50 text-[#F1A543]">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Requires {missingReqs.map(getTechName).join(' + ')}
                            </span>
                          </div>
                        )}

                        {/* Discovery Insight Badge */}
                        {discoveryNote ? (
                          <div className="rounded-lg bg-[#192A2D] border border-[#65B5CE]/50 px-2.5 py-1.5 text-[11px] font-semibold text-[#65B5CE] flex items-start gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>Discovery Insight Earned: {discoveryNote}</span>
                          </div>
                        ) : (
                          !unlocked &&
                          tech.discoveryHint && (
                            <div className="rounded-lg bg-[#162024] border border-[#AEC0C1]/15 px-2.5 py-1.5 text-[11px] text-[#AEC0C1] flex items-start gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#E8AD55]" />
                              <span>Insight: {tech.discoveryHint}</span>
                            </div>
                          )
                        )}
                      </div>

                      {/* Progress Bar & Select CTA */}
                      <div className="space-y-2 pt-1">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold rf-nums">
                            <span className="text-[#AEC0C1]">Progress</span>
                            <span className={unlocked ? 'text-[#71BD88]' : 'text-[#A799D6]'}>
                              {unlocked ? `${tech.cost}/${tech.cost} RP` : `${prog}/${tech.cost} RP (${pct}%)`}
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-[#11191C] border border-[#AEC0C1]/20 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: unlocked ? '#71BD88' : '#A799D6',
                              }}
                            />
                          </div>
                        </div>

                        {!unlocked && (
                          <button
                            type="button"
                            disabled={locked || active}
                            onClick={() => {
                              if (selectResearchTech(state, tech.id)) {
                                onMutate();
                              }
                            }}
                            className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition ${
                              active
                                ? 'bg-[#A799D6]/20 border border-[#A799D6]/60 text-[#A799D6] cursor-default'
                                : locked
                                  ? 'bg-[#26363B]/60 border border-[#AEC0C1]/15 text-[#AEC0C1] opacity-55 cursor-not-allowed'
                                  : 'rim-btn-brass'
                            }`}
                          >
                            {active
                              ? 'Researching Now'
                              : locked
                                ? `Requires ${missingReqs.map(getTechName).join(' & ')}`
                                : 'Select Project'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: TRADE                                                   */}
          {/* ============================================================== */}
          {tab === 'trade' && (
            <div className="space-y-3">
              {/* Caravan Status & Silver Reserves */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        state.trader.available ? 'bg-[#71BD88]' : 'bg-[#AEC0C1]/40'
                      }`}
                    />
                    <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                      {state.trader.available ? state.trader.name : 'No Caravan in Comms Range'}
                    </h3>
                    {state.trader.available && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#26363B] border border-[#65B5CE]/40 text-[#65B5CE] rf-nums">
                        Departs in {formatTimer(traderTimeLeft)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#AEC0C1]">
                    {state.trader.available
                      ? 'Orbital drop-pod barter active. Market shifts adjust Silver rates daily.'
                      : 'Wait for a passing frontier caravan or broadcast a paid trade beacon.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/25 px-3 py-1.5">
                    <div className="text-[11px] text-[#AEC0C1]">Colony Silver</div>
                    <div className="text-sm font-bold text-[#F1EDE2] rf-nums flex items-center gap-1">
                      <ResourceIcon type="silver" className="w-4 h-4" />
                      <span>{Math.floor(state.resources.silver)}</span>
                    </div>
                  </div>

                  {state.trader.available ? (
                    <div className="rounded-xl bg-[#26363B] border border-[#E8AD55]/45 px-3 py-1.5">
                      <div className="text-[11px] text-[#AEC0C1]">Trader Silver Reserve</div>
                      <div className="text-sm font-bold text-[#E8AD55] rf-nums flex items-center gap-1">
                        <ResourceIcon type="silver" className="w-4 h-4" />
                        <span>{Math.floor(traderSilver)}</span>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={state.resources.silver < 20}
                      onClick={handleHailTrader}
                      className="min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <Radio className="w-4 h-4" />
                      Hail Caravan (20 Silver)
                    </button>
                  )}
                </div>
              </div>

              {/* Regional Market Shift Banner */}
              <section
                data-testid="regional-market-banner"
                className="rim-panel rounded-2xl p-3.5 space-y-2.5 border border-[#E8AD55]/35"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#26363B] border border-[#E8AD55]/45 flex items-center justify-center shrink-0 mt-0.5">
                      {tradeMarketVm.market.topBoom ? (
                        <TrendingUp className="w-4 h-4 text-[#71BD88]" />
                      ) : tradeMarketVm.market.topGlut ? (
                        <TrendingDown className="w-4 h-4 text-[#65B5CE]" />
                      ) : (
                        <Coins className="w-4 h-4 text-[#E8AD55]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55]">
                        Regional Market Cycle
                      </div>
                      <h4 className="rim-display text-base font-bold text-[#F1EDE2] leading-snug break-words">
                        {tradeMarketVm.market.name}
                      </h4>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#26363B] border border-[#AEC0C1]/25 text-[#AEC0C1] capitalize">
                      {tradeMarketVm.market.season}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#11191C] border border-[#E8AD55]/35 text-[#E8AD55] rf-nums">
                      {tradeMarketVm.market.daysRemainingLabel}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#F1EDE2] leading-snug break-words">
                  {tradeMarketVm.market.headline}
                </p>

                <div
                  data-testid="regional-market-deltas"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {tradeMarketVm.market.deltas.length > 0 ? (
                    tradeMarketVm.market.deltas.map((pill) => (
                      <span
                        key={pill.resource}
                        data-testid={`market-delta-${pill.resource}`}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold rf-nums whitespace-nowrap ${
                          pill.tone === 'boom'
                            ? 'bg-[#172B22] border-[#71BD88]/50 text-[#71BD88]'
                            : 'bg-[#162730] border-[#65B5CE]/50 text-[#65B5CE]'
                        }`}
                      >
                        {pill.tone === 'boom' ? (
                          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{pill.pillText}</span>
                      </span>
                    ))
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border bg-[#1B262B] border-[#AEC0C1]/25 text-[#AEC0C1] text-[11px] font-bold">
                      Steady frontier prices across all commodities
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-[#11191C]/75 border border-[#AEC0C1]/18 px-2.5 py-2 text-xs text-[#AEC0C1] flex items-start gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#E8AD55] shrink-0 mt-0.5" />
                  <span className="min-w-0 break-words">
                    <strong className="text-[#F1EDE2]">Trade Tip:</strong>{' '}
                    {tradeMarketVm.market.topAction}
                  </span>
                </div>
              </section>

              {/* Artisan Guild Production Contracts */}
              <section
                data-testid="artisan-contracts-panel"
                className="rim-panel rounded-2xl p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Award className="w-4 h-4 text-[#E8AD55] shrink-0" />
                    <h4 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Artisan Guild Contracts
                    </h4>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border rf-nums shrink-0 ${
                      tradeMarketVm.contracts.readyCount > 0
                        ? 'bg-[#172B22] border-[#71BD88]/55 text-[#71BD88]'
                        : 'bg-[#26363B] border-[#AEC0C1]/25 text-[#AEC0C1]'
                    }`}
                  >
                    {tradeMarketVm.contracts.readyCount > 0
                      ? `${tradeMarketVm.contracts.readyCount} Ready / ${tradeMarketVm.contracts.openCount} Open`
                      : `${tradeMarketVm.contracts.openCount} Open`}
                  </span>
                </div>

                {contractFeedback && (
                  <div
                    role="status"
                    data-testid="artisan-contract-feedback"
                    className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                      contractFeedback.ok
                        ? 'bg-[#172821] border-[#71BD88]/55 text-[#F1EDE2]'
                        : 'bg-[#2A201E] border-[#E56358]/55 text-[#F1EDE2]'
                    }`}
                  >
                    <span className="text-xs font-semibold min-w-0 break-words">
                      {contractFeedback.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => setContractFeedback(null)}
                      className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {tradeMarketVm.contracts.items.length === 0 ? (
                  <div
                    data-testid="artisan-contracts-empty"
                    className="rounded-xl bg-[#162024] border border-[#AEC0C1]/18 p-3 space-y-1"
                  >
                    <div className="text-xs font-bold text-[#F1EDE2]">
                      {tradeMarketVm.contracts.emptyHeadline}
                    </div>
                    <p className="text-[11px] text-[#AEC0C1] leading-snug">
                      {tradeMarketVm.contracts.emptyBody}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {tradeMarketVm.contracts.items.map((contract) => (
                      <div
                        key={contract.id}
                        data-testid={`artisan-contract-${contract.id}`}
                        className={`rounded-2xl border p-3 flex flex-col justify-between gap-2.5 min-w-0 ${
                          contract.ready
                            ? 'bg-[#172821]/90 border-[#71BD88]/55'
                            : 'bg-[#162024]/90 border-[#AEC0C1]/20'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#E8AD55] truncate">
                                {contract.factionName}
                              </div>
                              <h5 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] leading-snug break-words">
                                {contract.title}
                              </h5>
                            </div>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#11191C] border border-[#AEC0C1]/25 text-[#AEC0C1] rf-nums whitespace-nowrap shrink-0">
                              {contract.daysRemainingLabel}
                            </span>
                          </div>

                          {/* Real Stock Progress */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs rf-nums">
                              <span className="inline-flex items-center gap-1.5 min-w-0 text-[#F1EDE2] font-semibold">
                                {contract.inventoryKind === 'resource' ? (
                                  <ResourceIcon
                                    type={contract.itemKey as RegionalMarketCommodity}
                                    className="w-3.5 h-3.5 shrink-0"
                                  />
                                ) : (
                                  <Package className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                                )}
                                <span className="truncate">{contract.itemLabel}</span>
                              </span>
                              <span
                                className={`font-bold shrink-0 ${
                                  contract.ready ? 'text-[#71BD88]' : 'text-[#F1EDE2]'
                                }`}
                              >
                                {contract.progressText}
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[#11191C] border border-[#AEC0C1]/20 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${contract.progressPct}%`,
                                  backgroundColor: contract.ready ? '#71BD88' : '#E8AD55',
                                }}
                              />
                            </div>
                          </div>

                          {/* Reward & Craftability Pills */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold rf-nums">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#172B22] border border-[#71BD88]/45 text-[#71BD88]">
                              +{contract.silverPayout} Silver
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#162730] border border-[#65B5CE]/45 text-[#65B5CE]">
                              +{contract.trustGain} Trust
                            </span>
                            {contract.canCraftNow && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2B2418] border border-[#E8AD55]/45 text-[#E8AD55]">
                                Craftable Now
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!contract.ready}
                          data-testid={`artisan-contract-fulfill-${contract.id}`}
                          aria-label={
                            contract.ready
                              ? `Fulfill ${contract.title} for ${contract.silverPayout} Silver`
                              : `${contract.title}: ${contract.disabledReason ?? contract.actionLabel}`
                          }
                          onClick={() => handleFulfillArtisanContract(contract)}
                          className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                            contract.ready
                              ? 'rim-btn-brass'
                              : 'bg-slate-800/80 text-slate-300 border border-slate-600/70 cursor-not-allowed'
                          }`}
                        >
                          {contract.ready && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                          <span>{contract.actionLabel}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Active Orbital Trade Quest */}
              {state.activeQuest && (
                <div className="rounded-2xl bg-[#27241C] border border-[#E8AD55]/65 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55] flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5" />
                      Orbital Supply Contract · Expires in{' '}
                      <span className="rf-nums">
                        {formatTimer(state.activeQuest.expiresAt - state.gameTime)}
                      </span>
                    </div>
                    <h4 className="rim-display text-base font-bold text-[#F1EDE2]">
                      {state.activeQuest.title}
                    </h4>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#11191C] border border-[#AEC0C1]/25 text-[#F1EDE2] rf-nums">
                        Need: <ResourceIcon type={state.activeQuest.needType} className="w-3.5 h-3.5" />
                        {Math.floor(state.resources[state.activeQuest.needType] ?? 0)}/
                        {state.activeQuest.needAmount}{' '}
                        {RESOURCE_META[state.activeQuest.needType].label}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#172B22] border border-[#71BD88]/45 text-[#71BD88] rf-nums font-bold">
                        Reward: +{state.activeQuest.rewardSilver} Silver &amp; +
                        {state.activeQuest.rewardMed} Meds
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={
                      (state.resources[state.activeQuest.needType] ?? 0) <
                      state.activeQuest.needAmount
                    }
                    onClick={() => {
                      if (completeActiveQuest(state)) onMutate();
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-extrabold disabled:opacity-40"
                  >
                    Fulfill Contract
                  </button>
                </div>
              )}

              {/* Trader Remaining Stock Strip */}
              {state.trader.available && (
                <div className="rounded-xl bg-[#1C282D] border border-[#AEC0C1]/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#AEC0C1]">
                    Caravan Inventory
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold rf-nums">
                    {(['steel', 'medicine', 'meal', 'wood', 'stone'] as const).map((r) => (
                      <span
                        key={r}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#26363B] text-[#F1EDE2]"
                      >
                        <ResourceIcon type={r} className="w-3.5 h-3.5" />
                        <span>{traderStock[r] ?? 0}</span>
                        <span className="text-[11px] text-[#AEC0C1] font-medium">
                          {RESOURCE_META[r].shortLabel}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {bluntTrade(state) && <p className="text-sm text-[#FFCB75]">Blunt trader · Pay 10% more and earn 10% less. Bring a negotiator home for better terms.</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {TRADE_OFFERS.map((offer) => {
                  const { giveAmount, receiveAmount, unitPrice } = getOfferEffectivePrice(
                    offer,
                    state.marketMultipliers, state
                  );
                  const colonyHasEnough = (state.resources[offer.give.type] ?? 0) >= giveAmount;
                  const stockRemaining =
                    offer.side === 'buy'
                      ? traderStock[offer.receive.type] ?? 0
                      : traderSilver;
                  const traderCanFulfill =
                    offer.side === 'buy'
                      ? stockRemaining >= receiveAmount
                      : traderSilver >= receiveAmount;

                  const canTrade = state.trader.available && colonyHasEnough && traderCanFulfill;

                  let disabledReason: string | null = null;
                  if (!state.trader.available) disabledReason = 'No Caravan Overhead';
                  else if (!traderCanFulfill)
                    disabledReason = offer.side === 'buy' ? 'Out of Stock' : 'Trader Low Silver';
                  else if (!colonyHasEnough)
                    disabledReason = `Need ${giveAmount} ${RESOURCE_META[offer.give.type].shortLabel}`;

                  const marketMult =
                    state.marketMultipliers?.[offer.resource] ??
                    tradeMarketVm.market.effectiveMultipliers[
                      offer.resource as RegionalMarketCommodity
                    ] ??
                    1;
                  const marketPct = Math.round((marketMult - 1) * 100);

                  return (
                    <div
                      key={offer.id}
                      className="rim-panel rounded-2xl p-3 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span
                              className={`text-[11px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                offer.side === 'sell'
                                  ? 'bg-[#71BD88]/20 text-[#71BD88]'
                                  : 'bg-[#65B5CE]/20 text-[#65B5CE]'
                              }`}
                            >
                              {offer.side === 'sell' ? 'Export' : 'Import'}
                            </span>
                            <h4 className="rim-display text-base font-bold text-[#F1EDE2] mt-1">
                              {offer.label}
                            </h4>
                          </div>

                          <div className="text-right">
                            <div className="text-[11px] font-bold text-[#AEC0C1] rf-nums">
                              {unitPrice} Ag/ea
                            </div>
                            {Math.abs(marketPct) >= 3 && (
                              <div
                                className={`text-[11px] font-bold rf-nums ${
                                  marketPct > 0 ? 'text-[#E8AD55]' : 'text-[#65B5CE]'
                                }`}
                              >
                                {marketPct > 0 ? `+${marketPct}%` : `${marketPct}%`} mkt
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Unambiguous Give -> Get Pills */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="rounded-xl bg-[#11191C] border border-[#E56358]/35 px-2.5 py-1.5">
                            <div className="text-[11px] text-[#F08076] font-bold">You Give</div>
                            <div className="text-xs font-bold text-[#F1EDE2] rf-nums flex items-center gap-1 mt-0.5">
                              <ResourceIcon type={offer.give.type} className="w-4 h-4" />
                              <span>{giveAmount}</span>
                              <span className="text-[11px] text-[#AEC0C1]">
                                {RESOURCE_META[offer.give.type].shortLabel}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-xl bg-[#11191C] border border-[#71BD88]/35 px-2.5 py-1.5">
                            <div className="text-[11px] text-[#71BD88] font-bold">You Get</div>
                            <div className="text-xs font-bold text-[#F1EDE2] rf-nums flex items-center gap-1 mt-0.5">
                              <ResourceIcon type={offer.receive.type} className="w-4 h-4" />
                              <span>+{receiveAmount}</span>
                              <span className="text-[11px] text-[#AEC0C1]">
                                {RESOURCE_META[offer.receive.type].shortLabel}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-[11px] text-[#AEC0C1] rf-nums flex items-center justify-between">
                          <span>
                            You have: {Math.floor(state.resources[offer.give.type] ?? 0)}{' '}
                            {RESOURCE_META[offer.give.type].shortLabel}
                          </span>
                          {offer.side === 'buy' ? (
                            <span>Stock: {stockRemaining}</span>
                          ) : (
                            <span>Caravan Ag: {Math.floor(traderSilver)}</span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!canTrade}
                        onClick={() => {
                          if (executeTrade(state, offer.id)) {
                            onMutate();
                          }
                        }}
                        className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition ${
                          canTrade
                            ? 'rim-btn-brass'
                            : 'bg-[#26363B]/70 border border-[#AEC0C1]/20 text-[#AEC0C1] opacity-60 cursor-not-allowed'
                        }`}
                      >
                        {disabledReason ?? (offer.side === 'sell' ? 'Sell Goods' : 'Purchase Supply')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: COLONY OVERVIEW                                         */}
          {/* ============================================================== */}
          {tab === 'overview' && (
            <div className="space-y-3">
              {/* Top Command Summary & Colony Rally */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                      {state.colonyName}
                    </h3>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#26363B] text-[#E8AD55] capitalize">
                      {state.season ?? 'spring'} · Year {state.year ?? 1} · {state.biome}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#26363B] text-[#65B5CE] rf-nums">
                      {ambientTemp}°C
                    </span>
                  </div>
                  <div className="text-xs text-[#AEC0C1] rf-nums">
                    Director: <strong className="text-[#F1EDE2]">{directorName}</strong> · Colony
                    Wealth: <strong className="text-[#E8AD55]">${wealth}</strong> · Built:{' '}
                    <strong className="text-[#F1EDE2]">{state.stats.structuresBuilt}</strong> ·
                    Meals Cooked:{' '}
                    <strong className="text-[#F1EDE2]">{state.stats.mealsCooked}</strong>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={rallyActive || state.resources.silver < 30}
                  onClick={() => {
                    if (triggerColonyRally(state)) onMutate();
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-45 shrink-0"
                >
                  <Zap className="w-4 h-4" />
                  {rallyActive ? 'Colony Rally Active!' : 'Call Rally (30 Silver)'}
                </button>
              </div>

              {/* 5 Analytical Management Pillars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {/* 1. Population */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#65B5CE] flex items-center gap-1.5">
                      <Users className="w-4 h-4" /> Population
                    </span>
                    <span className="text-sm font-extrabold text-[#F1EDE2] rf-nums">
                      {overviewMetrics.total} Total
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs rf-nums">
                    <div className="rounded-lg bg-[#26363B] px-2.5 py-1.5">
                      <span className="text-[#AEC0C1]">Healthy:</span>{' '}
                      <strong className="text-[#71BD88]">{overviewMetrics.healthy}</strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2.5 py-1.5">
                      <span className="text-[#AEC0C1]">Injured:</span>{' '}
                      <strong
                        className={
                          overviewMetrics.injured > 0 ? 'text-[#F08076]' : 'text-[#F1EDE2]'
                        }
                      >
                        {overviewMetrics.injured}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2.5 py-1.5">
                      <span className="text-[#AEC0C1]">Working:</span>{' '}
                      <strong className="text-[#F1EDE2]">{overviewMetrics.working}</strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2.5 py-1.5">
                      <span className="text-[#AEC0C1]">Idle / Away:</span>{' '}
                      <strong className="text-[#E8AD55]">
                        {overviewMetrics.idle} / {overviewMetrics.away}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* 2. Survival (Food Days-Left + Shelter) */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#71BD88] flex items-center gap-1.5">
                      <Utensils className="w-4 h-4" /> Survival &amp; Shelter
                    </span>
                    <span
                      className={`text-xs font-extrabold rf-nums ${
                        foodStats.daysLeft !== null && foodStats.daysLeft < 2
                          ? 'text-[#F08076]'
                          : 'text-[#71BD88]'
                      }`}
                    >
                      {foodStats.daysLeft === null
                        ? '—'
                        : foodStats.daysLeft >= 99
                          ? 'Sustainable'
                          : `${foodStats.daysLeft}d Food`}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs rf-nums text-[#AEC0C1]">
                    <div className="flex justify-between">
                      <span>Meals / Raw Food</span>
                      <strong className="text-[#F1EDE2]">
                        {foodStats.meals} / {foodStats.rawFood}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Prod vs Drain / day</span>
                      <strong className="text-[#F1EDE2]">
                        +{foodStats.productionPerDay} / -{foodStats.consumptionPerDay}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="inline-flex items-center gap-1">
                        <Home className="w-3.5 h-3.5 text-[#E8AD55]" /> Sheltered Beds
                      </span>
                      <strong
                        className={
                          shelter.shelteredBeds >= shelter.neededBeds
                            ? 'text-[#71BD88]'
                            : 'text-[#F1A543]'
                        }
                      >
                        {shelter.shelteredBeds}/{shelter.neededBeds} ({shelter.enclosedRooms} rooms)
                      </strong>
                    </div>
                  </div>
                  {foodStats.problemSummary && (
                    <div className="text-[11px] font-semibold text-[#F1A543] bg-[#2D2419] border border-[#F1A543]/40 rounded-lg px-2 py-1">
                      {foodStats.problemSummary}
                    </div>
                  )}
                </div>

                {/* 3. Power Grid */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#E8AD55] flex items-center gap-1.5">
                      <BatteryCharging className="w-4 h-4" /> Power Grid
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                        state.weather.type === 'solar_flare'
                          ? 'bg-[#E56358]/20 text-[#F08076]'
                          : power.powered
                            ? 'bg-[#71BD88]/20 text-[#71BD88]'
                            : 'bg-[#F1A543]/20 text-[#F1A543]'
                      }`}
                    >
                      {state.weather.type === 'solar_flare'
                        ? 'Solar Flare'
                        : power.powered
                          ? 'Online'
                          : 'Offline'}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs rf-nums">
                    <div className="flex justify-between text-[#AEC0C1]">
                      <span>Output / Demand</span>
                      <strong className="text-[#F1EDE2]">
                        {power.generated}W / {power.demand}W
                      </strong>
                    </div>
                    <div className="flex justify-between text-[#AEC0C1]">
                      <span>Battery Reserve</span>
                      <strong className="text-[#65B5CE]">
                        {power.storedWh} / {power.maxWh} Wh
                      </strong>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#11191C] border border-[#AEC0C1]/20 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#65B5CE] transition-all"
                        style={{
                          width: `${power.maxWh > 0 ? Math.min(100, (power.storedWh / power.maxWh) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* 4. Happiness (Clickable Happiest & Most-Stressed) */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#A799D6] flex items-center gap-1.5">
                      <Smile className="w-4 h-4" /> Morale &amp; Happiness
                    </span>
                    <span className="text-sm font-extrabold text-[#F1EDE2] rf-nums">
                      Avg Mood {overviewMetrics.avgMood}%
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {overviewMetrics.happiest && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenProfile) {
                            onOpenProfile(overviewMetrics.happiest!.id);
                          } else if (onJumpTo) {
                            onJumpTo(overviewMetrics.happiest!.x, overviewMetrics.happiest!.y);
                            onClose();
                          }
                        }}
                        className="min-h-[48px] text-left rounded-xl bg-[#182923] border border-[#71BD88]/45 hover:border-[#71BD88] px-2.5 py-2 flex items-center justify-between gap-2 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CharacterPortraitSVG pawn={overviewMetrics.happiest} size={32} />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[#71BD88]">Happiest</div>
                            <div className="text-xs font-bold text-[#F1EDE2] truncate">
                              {overviewMetrics.happiest.name}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-[#71BD88] rf-nums shrink-0">
                          {Math.round(overviewMetrics.happiest.mood)}%
                        </span>
                      </button>
                    )}

                    {overviewMetrics.mostStressed && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenProfile) {
                            onOpenProfile(overviewMetrics.mostStressed!.id);
                          } else if (onJumpTo) {
                            onJumpTo(
                              overviewMetrics.mostStressed!.x,
                              overviewMetrics.mostStressed!.y
                            );
                            onClose();
                          }
                        }}
                        className="min-h-[48px] text-left rounded-xl bg-[#2A1E20] border border-[#E56358]/45 hover:border-[#E56358] px-2.5 py-2 flex items-center justify-between gap-2 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CharacterPortraitSVG pawn={overviewMetrics.mostStressed} size={32} />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[#F08076]">Most Stressed</div>
                            <div className="text-xs font-bold text-[#F1EDE2] truncate">
                              {overviewMetrics.mostStressed.name}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-[#F08076] rf-nums shrink-0">
                          {Math.round(overviewMetrics.mostStressed.mood)}%
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 5. Defense */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#F08076] flex items-center gap-1.5">
                      <Shield className="w-4 h-4" /> Defense
                    </span>
                    <span className="text-xs font-bold text-[#E8AD55] rf-nums">
                      {state.raidsDefeated} {state.raidsDefeated === 1 ? 'Raid' : 'Raids'} Repelled
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs rf-nums">
                    <div className="rounded-lg bg-[#26363B] px-2 py-1.5">
                      <span className="text-[#AEC0C1]">Drafted:</span>{' '}
                      <strong className="text-[#F1EDE2]">{overviewMetrics.drafted}</strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2 py-1.5">
                      <span className="text-[#AEC0C1]">Turrets:</span>{' '}
                      <strong className="text-[#65B5CE]">
                        {overviewMetrics.turrets + overviewMetrics.mortars}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2 py-1.5">
                      <span className="text-[#AEC0C1]">Traps:</span>{' '}
                      <strong className="text-[#F08076]">{overviewMetrics.traps}</strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2 py-1.5">
                      <span className="text-[#AEC0C1]">Cover:</span>{' '}
                      <strong className="text-[#E8AD55]">{overviewMetrics.sandbags}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Power Grid & Generators Breakdown Card (Wave 29) */}
              <PowerGridBreakdownCard
                vm={powerGridVm}
                feedback={powerFeedback}
                onRefuelGenerator={handleRefuelDryGenerator}
                onFlipSwitch={handleFlipPowerSwitch}
              />

              {/* Industrial Machines & Components (Breakdown Repair + Refinery / Fabrication Strip) */}
              <div
                data-testid="machine-maintenance-card"
                className="rim-panel rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <h4 className="rim-display text-base font-bold text-[#F1EDE2] flex items-center gap-1.5">
                      <Wrench className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden />
                      <span>Industrial Machines &amp; Components</span>
                    </h4>
                  </div>
                  <span
                    data-testid="machine-maintenance-status-badge"
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border shrink-0 inline-flex items-center gap-1 ${
                      machineVm.brokenMachines.length > 0
                        ? 'bg-[#B9382F]/25 border-[#E56358]/55 text-[#FFB4AC]'
                        : 'bg-[#71BD88]/20 border-[#71BD88]/50 text-[#9CE3B2]'
                    }`}
                  >
                    {machineVm.brokenMachines.length > 0 ? (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                        <span>
                          {machineVm.brokenMachines.length}{' '}
                          {machineVm.brokenMachines.length === 1 ? 'Breakdown' : 'Breakdowns'}
                        </span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
                        <span>All Machines Operational</span>
                      </>
                    )}
                  </span>
                </div>

                {/* Components & Chemfuel Stock Strip */}
                <div className="grid grid-cols-2 gap-2 text-xs rf-nums">
                  <div
                    data-testid="machine-stock-components"
                    className="min-w-0 rounded-xl bg-[#162024] border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-1.5 min-w-0 text-[#AEC0C1]">
                      <ResourceIcon type="component" className="w-4 h-4 shrink-0" />
                      <span className="truncate font-semibold">Components</span>
                    </span>
                    <strong className="text-sm font-extrabold text-[#F1EDE2] shrink-0">
                      {machineVm.components}
                    </strong>
                  </div>
                  <div
                    data-testid="machine-stock-chemfuel"
                    className="min-w-0 rounded-xl bg-[#162024] border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-1.5 min-w-0 text-[#AEC0C1]">
                      <ResourceIcon type="chemfuel" className="w-4 h-4 shrink-0" />
                      <span className="truncate font-semibold">Chemfuel</span>
                    </span>
                    <strong className="text-sm font-extrabold text-[#F1EDE2] shrink-0">
                      {machineVm.chemfuel}
                    </strong>
                  </div>
                </div>

                {machineFeedback && (
                  <div
                    role="status"
                    data-testid="machine-maintenance-feedback"
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border ${
                      machineFeedback.ok
                        ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
                        : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
                    }`}
                  >
                    {machineFeedback.text}
                  </div>
                )}

                {/* Broken Electric Machines 1-Tap Repair List */}
                {machineVm.brokenMachines.length > 0 && (
                  <div
                    data-testid="machine-broken-list"
                    className="space-y-1.5"
                  >
                    {machineVm.brokenMachines.map((bm) => (
                      <div
                        key={`${bm.x}-${bm.y}`}
                        data-testid={`machine-broken-row-${bm.x}-${bm.y}`}
                        className="rounded-xl bg-[#2A1D1B]/90 border border-[#E56358]/50 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap text-xs">
                            <span className="font-bold text-[#F1EDE2] truncate">{bm.name}</span>
                            <span className="px-1.5 py-0.5 rounded bg-[#B9382F]/35 text-[#FFB4AC] text-[10px] font-bold">
                              Broken Down
                            </span>
                          </div>
                          {bm.disabledReason && (
                            <div className="text-[11px] text-[#FFD08A] mt-0.5">
                              {bm.disabledReason}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          data-testid={`machine-repair-btn-${bm.x}-${bm.y}`}
                          disabled={!bm.canRepair}
                          title={bm.disabledReason ?? `Repair ${bm.name} for 1 Component`}
                          onClick={() => handleRepairBrokenMachine(bm)}
                          className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold shrink-0 transition"
                        >
                          Repair (1 Comp)
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Refinery & Fabrication Bench 1-Tap Paid Controls */}
                {(machineVm.hasRefinery || machineVm.hasFabrication) && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {machineVm.hasRefinery && (
                        <button
                          type="button"
                          data-testid="machine-refine-chemfuel-btn"
                          disabled={!machineVm.canCraftChemfuel}
                          title={
                            machineVm.chemfuelDisabledReason ??
                            `Refine 8 Chemfuel (${machineVm.chemfuelCostLabel})`
                          }
                          onClick={handleRefineChemfuel}
                          className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
                        >
                          <ResourceIcon type="chemfuel" className="w-3.5 h-3.5 shrink-0" />
                          <span>Refine Chemfuel</span>
                          <span className="text-[10px] opacity-80 rf-nums">
                            ({machineVm.chemfuelCostLabel})
                          </span>
                        </button>
                      )}
                      {machineVm.hasFabrication && (
                        <button
                          type="button"
                          data-testid="machine-fabricate-component-btn"
                          disabled={!machineVm.canFabricateComponent}
                          title={
                            machineVm.fabricateDisabledReason ??
                            `Fabricate 1 Component (${machineVm.fabricateCostLabel})`
                          }
                          onClick={handleFabricateComponent}
                          className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
                        >
                          <ResourceIcon type="component" className="w-3.5 h-3.5 shrink-0" />
                          <span>Fabricate Component</span>
                          <span className="text-[10px] opacity-80 rf-nums">
                            ({machineVm.fabricateCostLabel})
                          </span>
                        </button>
                      )}
                    </div>
                    {((machineVm.hasRefinery && machineVm.chemfuelDisabledReason) ||
                      (machineVm.hasFabrication && machineVm.fabricateDisabledReason)) && (
                      <div className="text-[11px] text-[#FFD08A] leading-snug space-y-0.5">
                        {machineVm.hasRefinery && machineVm.chemfuelDisabledReason && (
                          <div>Refinery: {machineVm.chemfuelDisabledReason}</div>
                        )}
                        {machineVm.hasFabrication && machineVm.fabricateDisabledReason && (
                          <div>Fabrication Bench: {machineVm.fabricateDisabledReason}</div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <Wave28MachineProductionSection
                  vm={machineVm}
                  onSmeltSlag={handleSmeltSlag}
                  onSynthesizeMed={handleSynthesizeMed}
                  onSculptArt={handleSculptArt}
                  onSellSculpture={handleSellSculpture}
                />

                {machineVm.brokenMachines.length === 0 &&
                  !machineVm.hasRefinery &&
                  !machineVm.hasFabrication &&
                  !machineVm.hasSmelter &&
                  !machineVm.hasDrugLab &&
                  !machineVm.hasArtBench &&
                  machineVm.deepDrillsOnline === 0 &&
                  machineVm.sculpturesCount === 0 && (
                    <p className="text-[11px] text-[#AEC0C1] leading-snug">
                      All electric machines are operational. Build a Biofuel Refinery, Fabrication Bench, Electric Smelter, Drug Lab, or Art Bench to expand colony industry.
                    </p>
                  )}
              </div>

              {/* Indoor Armory, Wardrobe & Kitchen Ledger + Modular Starship Checklist */}
              <div
                data-testid="indoor-depot-ledger-card"
                className="rim-panel rounded-2xl p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <h4 className="rim-display text-base font-bold text-[#F1EDE2] flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-[#E8AD55] shrink-0" />
                      <span>Indoor Armory, Wardrobe &amp; Kitchen Ledger</span>
                    </h4>
                    <p className="text-[11px] text-[#AEC0C1] rf-nums mt-0.5">
                      Indoor Storage:{' '}
                      <strong className="text-[#F1EDE2]">{depotVm.indoorShelfCount}</strong>{' '}
                      {depotVm.indoorShelfCount === 1 ? 'Shelf' : 'Shelves'} &middot;{' '}
                      <strong className="text-[#F1EDE2]">{depotVm.indoorStockpileCount}</strong>{' '}
                      {depotVm.indoorStockpileCount === 1 ? 'Stockpile' : 'Stockpiles'}
                    </p>
                  </div>
                  <span
                    data-testid="depot-bulk-cook-badge"
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border shrink-0 ${
                      depotVm.kitchen.bulkCookReady
                        ? 'bg-[#71BD88]/20 border-[#71BD88]/50 text-[#9CE3B2]'
                        : 'bg-[#26363B] border-white/10 text-[#AEC0C1]'
                    }`}
                  >
                    {depotVm.kitchen.bulkCookLabel}
                  </span>
                </div>

                {/* Indoor Depot Goods Grid (390px zero-overflow responsive grid) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs rf-nums">
                  <div className="rounded-xl bg-[#26363B]/80 border border-white/10 px-2.5 py-2 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Folded Coats
                    </div>
                    <div className="text-sm font-extrabold text-[#F1EDE2] mt-0.5">
                      {depotVm.coatsCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B]/80 border border-white/10 px-2.5 py-2 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Work Gear
                    </div>
                    <div className="text-sm font-extrabold text-[#F1EDE2] mt-0.5">
                      {depotVm.workGearCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B]/80 border border-white/10 px-2.5 py-2 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Stored Helmets
                    </div>
                    <div className="text-sm font-extrabold text-[#65B5CE] mt-0.5">
                      {depotVm.storedHelmetsCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B]/80 border border-white/10 px-2.5 py-2 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Armory Weapons
                    </div>
                    <div className="text-sm font-extrabold text-[#E8AD55] mt-0.5">
                      {depotVm.armoryWeaponsCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B]/80 border border-white/10 px-2.5 py-2 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Frontier Manuals
                    </div>
                    <div className="text-sm font-extrabold text-[#A799D6] mt-0.5">
                      {depotVm.manualsCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B]/80 border border-white/10 px-2.5 py-2 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Carved Sculptures
                    </div>
                    <div className="text-sm font-extrabold text-[#F1EDE2] mt-0.5">
                      {depotVm.sculpturesCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B]/80 border border-white/10 px-2.5 py-2 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Medicine
                    </div>
                    <div className="text-sm font-extrabold text-[#71BD88] mt-0.5">
                      {depotVm.medicineCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#26363B]/80 border border-white/10 px-2.5 py-2 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Tools / Picks
                    </div>
                    <div className="text-sm font-extrabold text-[#F1EDE2] mt-0.5">
                      {depotVm.toolsCount} / {depotVm.picksCount}
                    </div>
                  </div>
                </div>

                {/* Farm & Stove Scaling Outlook */}
                <div
                  data-testid="depot-kitchen-scaling"
                  className="rounded-xl bg-[#162024] border border-white/10 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs rf-nums"
                >
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="inline-flex items-center gap-1 font-bold text-[#71BD88]">
                      <Utensils className="w-3.5 h-3.5 shrink-0" />
                      Farm &amp; Kitchen Scaling
                    </span>
                    <span className="text-[#AEC0C1]">
                      Food Plots:{' '}
                      <strong
                        className={
                          depotVm.kitchen.foodTiles >= depotVm.kitchen.targetFoodTiles
                            ? 'text-[#71BD88]'
                            : 'text-[#F1A543]'
                        }
                      >
                        {depotVm.kitchen.foodTiles}/{depotVm.kitchen.targetFoodTiles}
                      </strong>
                    </span>
                    <span className="text-[#AEC0C1]">
                      Stoves:{' '}
                      <strong
                        className={
                          depotVm.kitchen.stoves >= depotVm.kitchen.targetStoves
                            ? 'text-[#71BD88]'
                            : 'text-[#F1A543]'
                        }
                      >
                        {depotVm.kitchen.stoves}/{depotVm.kitchen.targetStoves}
                      </strong>
                    </span>
                    {(depotVm.kitchen.fiberTiles > 0 || depotVm.kitchen.medTiles > 0) && (
                      <span className="text-[#AEC0C1]">
                        Specialty: {depotVm.kitchen.fiberTiles} fiber &middot; {depotVm.kitchen.medTiles} herb
                      </span>
                    )}
                  </div>
                  {depotVm.weaponBreakdown.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap text-[11px] text-[#BEC9CD]">
                      {depotVm.weaponBreakdown.slice(0, 3).map((w) => (
                        <span
                          key={w.kind}
                          className="px-1.5 py-0.5 rounded bg-[#26363B] border border-white/10 text-[#F1EDE2]"
                        >
                          {w.label} &times;{w.count}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Armory Salvage (1-Tap Surplus Weapon Dismantle) */}
                {salvageVm.items.length > 0 ? (
                  <div
                    data-testid="armory-salvage-section"
                    className="rounded-xl bg-[#162024] border border-[#E8AD55]/35 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="rim-display text-xs sm:text-sm font-bold uppercase tracking-[0.06em] text-[#E8AD55] flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                        <span>Armory Salvage</span>
                      </span>
                      <span
                        data-testid="armory-salvage-bench-status"
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                          salvageVm.hasBench
                            ? 'bg-[#71BD88]/18 border-[#71BD88]/45 text-[#9CE3B2]'
                            : 'bg-[#F1A543]/18 border-[#F1A543]/45 text-[#FFD08A]'
                        }`}
                      >
                        {salvageVm.stationLabel}
                      </span>
                    </div>

                    {salvageFeedback && (
                      <div
                        role="status"
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border ${
                          salvageFeedback.ok
                            ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
                            : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
                        }`}
                      >
                        {salvageFeedback.text}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      {salvageVm.items.map((item) => (
                        <div
                          key={item.weaponId}
                          data-testid={`armory-salvage-row-${item.weaponId}`}
                          className="rounded-lg bg-[#11191C]/85 border border-white/10 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap text-xs">
                              <span className="font-bold text-[#F1EDE2]">{item.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#26363B] text-[#AEC0C1] text-[10px] font-bold rf-nums">
                                &times;{item.count}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#E8AD55] rf-nums font-semibold mt-0.5">
                              Scrap Yield: {item.yieldLabel}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`armory-salvage-btn-${item.weaponId}`}
                            disabled={!item.canSalvage}
                            title={
                              item.disabledReason ??
                              `Salvage 1 ${item.name} for ${item.yieldLabel}`
                            }
                            onClick={() => handleSalvageWeapon(item)}
                            className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold shrink-0 transition"
                          >
                            Salvage 1
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  salvageFeedback && (
                    <div
                      role="status"
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border ${
                        salvageFeedback.ok
                          ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
                          : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
                      }`}
                    >
                      {salvageFeedback.text}
                    </div>
                  )
                )}

                {/* Conditional Modular Starship Support Checklist */}
                {depotVm.starship.visible && (
                  <div
                    data-testid="modular-starship-checklist"
                    className="rounded-xl bg-[#132229] border border-[#65B5CE]/45 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="rim-display text-sm font-bold uppercase tracking-[0.06em] text-[#65B5CE] flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 shrink-0" />
                        Modular Starship Support Checklist
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          depotVm.starship.allReady || depotVm.starship.launchActive
                            ? 'bg-[#71BD88]/20 text-[#9CE3B2]'
                            : 'bg-[#F1A543]/20 text-[#FFD08A]'
                        }`}
                      >
                        {depotVm.starship.summaryText}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-xs rf-nums">
                      {depotVm.starship.items.map((item) => (
                        <div
                          key={item.key}
                          data-testid={`starship-check-${item.key}`}
                          className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 min-w-0 ${
                            item.met
                              ? 'bg-[#172821] border-[#71BD88]/45 text-[#F1EDE2]'
                              : 'bg-[#11191C]/80 border-white/10 text-[#AEC0C1]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0 truncate font-semibold">
                            {item.met ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#71BD88] shrink-0" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-[#F1A543] shrink-0" />
                            )}
                            <span className="truncate">{item.label}</span>
                          </span>
                          <span
                            className={`font-bold shrink-0 ${
                              item.met ? 'text-[#71BD88]' : 'text-[#F1A543]'
                            }`}
                          >
                            {item.progressText}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Colonist Roster Quick List */}
              <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="rim-display text-base font-bold text-[#F1EDE2]">
                    Colonist Roster ({livingColonists.length})
                  </h4>
                  <span className="text-[11px] text-[#AEC0C1]">
                    Tap a colonist to inspect profile or jump camera
                  </span>
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {livingColonists.map((pawn) => (
                    <div
                      key={pawn.id}
                      className="rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/18 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-[1_1_185px]">
                        <CharacterPortraitSVG pawn={pawn} size={34} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-[#F1EDE2]">{pawn.name}</span>
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#11191C] text-[#E8AD55] font-semibold">
                              {pawn.trait}
                            </span>
                            {pawn.downed && (
                              <span className="text-[11px] font-bold text-[#F08076] inline-flex items-center gap-0.5">
                                <HeartPulse className="w-3.5 h-3.5" /> Downed
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] rf-nums truncate">
                            {WEAPONS[pawn.weapon].name} · HP {Math.ceil(pawn.hp)}/{pawn.maxHp} ·
                            Mood {Math.round(pawn.mood)}% · {restJobLabel(pawn)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        {onOpenProfile && (
                          <button
                            type="button"
                            onClick={() => onOpenProfile(pawn.id)}
                            className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-bold"
                          >
                            Profile
                          </button>
                        )}
                        {onJumpTo && !pawn.awayOnExpeditionId && (
                          <button
                            type="button"
                            onClick={() => {
                              onJumpTo(pawn.x, pawn.y);
                              onClose();
                            }}
                            className="min-h-[44px] px-3 rounded-lg rim-btn-brass text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                            Focus
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Colony Chronicle (state.eventHistory) */}
              <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ScrollText className="w-4 h-4 text-[#E8AD55]" />
                    <h4 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Colony Chronicle
                    </h4>
                  </div>
                  <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    {state.eventHistory?.length ?? state.eventLog?.length ?? 0} entries
                  </span>
                </div>

                {state.eventHistory && state.eventHistory.length > 0 ? (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                    {state.eventHistory.slice(0, 24).map((entry) => {
                      const dotColor =
                        entry.severity === 'danger'
                          ? '#E56358'
                          : entry.severity === 'warn'
                            ? '#F1A543'
                            : entry.severity === 'good'
                              ? '#71BD88'
                              : '#65B5CE';
                      return (
                        <div
                          key={entry.id}
                          className="rounded-xl bg-[#162024] border border-[#AEC0C1]/18 px-3 py-2 flex items-start justify-between gap-2"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                              style={{ backgroundColor: dotColor }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-[#F1EDE2]">
                                  {entry.title}
                                </span>
                                <span className="text-[11px] text-[#AEC0C1] rf-nums">
                                  Day {entry.day} · {String(Math.floor(entry.hour)).padStart(2, '0')}:00
                                </span>
                              </div>
                              <p className="text-[11px] text-[#AEC0C1] leading-snug">
                                {entry.detail}
                              </p>
                            </div>
                          </div>

                          {onJumpTo &&
                            entry.focusX !== undefined &&
                            entry.focusY !== undefined && (
                              <button
                                type="button"
                                onClick={() => {
                                  onJumpTo(entry.focusX!, entry.focusY!);
                                  onClose();
                                }}
                                className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-bold inline-flex items-center gap-1 shrink-0"
                              >
                                <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
                                Jump
                              </button>
                            )}
                        </div>
                      );
                    })}
                  </div>
                ) : state.eventLog && state.eventLog.length > 0 ? (
                  <div className="space-y-1 max-h-40 overflow-y-auto text-xs text-[#AEC0C1]">
                    {state.eventLog.slice(0, 12).map((line, i) => (
                      <div key={i} className="rounded-lg bg-[#162024] px-2.5 py-1.5">
                        {line}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#AEC0C1]">
                    Colony events, raids, discoveries, and milestones will be chronicled here.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
