import { getPawnImpairment } from '../game/engine';
import { getRoomAt } from '../game/colonyIndex';
import { residents } from '../game/world/leadership';
import { restJobLabel } from '../game/character/rest';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BatteryCharging,
  BookOpen,
  Bot,
  CheckCircle2,
  Coins,
  Copy,
  Cpu,
  Crosshair,
  Flame,
  FlaskConical,
  Globe,
  HeartPulse,
  Home,
  Lock,
  MapPin,
  Package,
  Power,
  Radio,
  Rocket,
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
  getAlienPhysicalGridSummary,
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
import {
  DEEP_TECH_BY_ID,
  DEEP_TECH_TREE,
  TECH_ERAS,
  TECH_ERA_META,
  canResearchTech,
  getAvailableNextTechs,
  getEraProgressSummary,
  getMissingPrerequisites,
  normalizeUnlockedTechs,
  recommendNextCivilizationTech,
  type DeepTechId,
  type TechEra,
} from '../game/systems/deepTechTree';
import {
  MIN_SCHOLAR_INTELLECT,
  getInnovationEpochForDay,
  hasOperationalDoctrineAccess,
  isDoctrineLost,
  proposeCreativeColonyExperiment,
  transcribeKnowledgeBook,
  type ColonyExperiment,
  type ColonyExperimentCost,
  type InnovationDomain,
  type InnovationEpoch,
  type KnowledgeBook,
  type KnowledgeBookSource,
  type NorlandCourtCombatState,
} from '../game/systems/norlandCourtCombat';
import {
  BIOTECH_MECH_SPECS,
  MAX_COLONY_HELPER_MECHS,
  MECHANIZED_AGRI_SPECS,
  MECH_GESTATOR_POWER_DRAW_W,
  getMechanizedFarmingOutput,
  type ActiveHelperMech,
  type ArchitecturalEvolutionState,
  type BiotechHelperMech,
  type MechGestationJob,
  type MechanizedAgriInstance,
  type MechanizedAgriUnit,
  type MechanizedFarmingOutput,
} from '../game/systems/architecturalEvolution';
import {
  ALLIED_CALL_GOODWILL_COST,
  ALLIED_CALL_SILVER_FEE,
  ALLIED_FACTION_MIN_GOODWILL,
  CHEMFUEL_PER_TILE,
  COMMS_CONSOLE_POWER_W,
  ORBITAL_ITEM_CATALOG,
  ORBITAL_ITEM_IDS,
  ORBITAL_SHIP_ARCHETYPE_SPECS,
  ORBITAL_TRADE_BEACON_POWER_W,
  ORBITAL_TRADE_BEACON_RADIUS,
  POD_LAUNCHER_MAX_FUEL,
  POD_LAUNCHER_MAX_RANGE_TILES,
  TRANSPORT_POD_MAX_MASS_KG,
  calculateCargoSilverValue,
  calculatePodFuelCost,
  calculatePodPayloadMassKg,
  callAlliedFaction,
  createInitialCommsOrbitalPodsState,
  executeOrbitalTrade,
  getOrbitalItemPrices,
  getPoweredBeacons,
  getTotalCommsPowerDrawW,
  hailOrbitalShip,
  hasPoweredCommsConsole,
  isShipInOrbit,
  launchTransportPod,
  type AlliedCallPurpose,
  type AlliedPaymentMethod,
  type ColonyResourceMap,
  type CommsChronicleCategory,
  type CommsOrbitalPodsState,
  type OrbitalItemId,
  type OrbitalShipArchetype,
  type PodColonistPassenger,
  type PodMissionKind,
  type StockpileTile,
} from '../game/systems/commsOrbitalPods';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_BLUEPRINT_IDS,
  ALIEN_CIVIC_IDS,
  ALIEN_DOMAINS,
  ALIEN_EQUIPMENT_IDS,
  ALIEN_EQUIPMENT_STATS,
  ALIEN_SALVAGE_CATALOG,
  ALIEN_SALVAGE_IDS,
  ALIEN_TRANSPORT_IDS,
  MAX_ANDROIDS,
  MIN_RAID_DISCOVERY_DAY,
  ascendColonistToAndroid,
  buildAlienAscensionAiMindDigest,
  constructAlienCivicMarvel,
  constructAlienTransport,
  craftAlienEquipment,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  evaluateAndroidIdeoligionReaction,
  getAlienAscensionModifiers,
  serializeAlienTechAscension,
  startXenoDecoding,
  type AlienAscensionModifiers,
  type AlienBlueprintDef,
  type AlienBlueprintId,
  type AlienChronicleKind,
  type AlienCivicId,
  type AlienDomain,
  type AlienEquipmentId,
  type AlienSalvageId,
  type AlienSalvagePool,
  type AlienTechAscensionState,
  type AlienTransportId,
  type AndroidIdeoligionReaction,
  type AscendedXenoAndroid,
  type CivilizationEra,
  type ColonyMaterialPool,
  type IdeoligionReactionStance,
  type MaterialCost,
  type SalvageCost,
} from '../game/systems/alienTechAscension';
import {
  ATOMIZER_POWER_W,
  ATOMIZER_WORK_PER_PACK,
  BANDWIDTH_PER_BAND_NODE,
  BIOTECH_GENE_CATALOG,
  BIOTECH_GENE_IDS,
  COMBAT_MECH_CATALOG,
  COMBAT_MECH_STATUS_LABELS,
  COMBAT_MECH_TYPE_IDS,
  GENE_ASSEMBLER_BASE_COMPLEXITY,
  GENE_ASSEMBLER_POWER_W,
  GENE_EXTRACTOR_POWER_W,
  GENES_REGROWING_DAYS,
  IMPLANTATION_MEDICINE_COST,
  MAX_COMBAT_MECHS,
  MAX_GENEPACKS,
  MAX_XENOGERMS,
  MIN_METABOLIC_EFFICIENCY,
  SUBCORE_TIER_CATALOG,
  XENOGERM_BASE_STEEL_COST,
  XENOGERM_BASE_WORK,
  XENOGERM_COMA_DAYS,
  XENOGERM_STEEL_PER_COMPLEXITY,
  XENOGERM_WORK_PER_COMPLEXITY,
  assembleXenogerm,
  atomizeWastepacks,
  computeMechanitorBandwidth,
  computeMetabolicHungerRate,
  computePollutionEffects,
  createBiotechXenogeneticsState,
  deserializeBiotechXenogeneticsFromSave,
  evaluateColonistGeneModifiers,
  evaluateGeneSetProfile,
  extractColonistGene,
  gestateCombatMech,
  implantXenogerm,
  registerBiotechColonist,
  sanitizePlainEnglishLabel as sanitizeWave66BiotechLabel,
  serializeBiotechXenogeneticsForSave,
  type BiotechGeneId,
  type ColonistBiotechProfile,
  type CombatMechStatus,
  type CombatMechTypeId,
  type RimworldBiotechXenogeneticsState,
  type SubcoreTierId,
} from '../game/systems/rimworldBiotechXenogenetics';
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

// ============================================================================
// Wave 32 Track 3: Deep 22-Node 6-Era Tech Tree, Norland Physical Knowledge
// Books & Mortal Lineage, AI Innovation Lab & Mechanized Farming / Biotech Mechs
// ============================================================================

export const WAVE32_BOOK_TRANSCRIBE_WOOD_COST = 18;
export const WAVE32_BOOK_TRANSCRIBE_SILVER_COST = 12;

export type Wave32AugmentedGameState = GameState & {
  deepTechUnlocked?: DeepTechId[];
  norlandCourt?: NorlandCourtCombatState;
  grandWorldAtlas?: {
    norlandCourt?: NorlandCourtCombatState;
    books?: KnowledgeBook[];
  };
  architecturalEvolution?: ArchitecturalEvolutionState;
};

export interface Wave32DeepTechNodeView {
  id: DeepTechId;
  name: string;
  era: TechEra;
  eraLabel: string;
  cost: number;
  researchHours: number;
  researchHoursLabel: string;
  status: 'unlocked' | 'available' | 'locked';
  statusLabel: 'Unlocked' | 'Ready to Research' | 'Locked';
  prerequisiteNames: string[];
  missingPrerequisiteNames: string[];
  unlocks: string[];
  description: string;
  color: string;
}

export interface Wave32DeepTechEraView {
  era: TechEra;
  label: string;
  shortLabel: string;
  color: string;
  summary: string;
  unlockedCount: number;
  totalCount: number;
  completionPct: number;
  completed: boolean;
  nodes: Wave32DeepTechNodeView[];
}

export interface Wave32KnowledgeBookView {
  id: string;
  doctrineId: string;
  doctrineLabel: string;
  title: string;
  copies: number;
  source: KnowledgeBookSource;
  sourceLabel: string;
  livingMasterCount: number;
  livingMasterNames: string[];
  operational: boolean;
  doctrineLost: boolean;
  soleMasterRisk: boolean;
  riskLevel: 'lost' | 'critical' | 'fragile' | 'safe';
  riskBadgeLabel: string;
  transcribeWoodCost: number;
  transcribeSilverCost: number;
  canTranscribe: boolean;
  transcribeDisabledReason: string | null;
  transcribeActionLabel: string;
}

export interface Wave32InnovationExperimentView {
  id: string;
  title: string;
  proposerName: string;
  domainLabel: string;
  epochLabel: string;
  progressDays: number;
  requiredDays: number;
  progressPct: number;
  costSummary: string;
  outcomeSummary: string;
  rationale: string;
  completed: boolean;
}

export interface Wave32AgriUnitReadinessView {
  id: MechanizedAgriUnit;
  name: string;
  operationalCount: number;
  assemblingCount: number;
  techUnlocked: boolean;
  canAfford: boolean;
  powered: boolean;
  ready: boolean;
  statusLabel: string;
  powerDrawW: number;
  chemfuelPerDay: number;
  assemblyDays: number;
  costSummary: string;
  effectSummary: string;
}

export interface Wave32HelperMechReadinessView {
  kind: BiotechHelperMech;
  name: string;
  shortName: 'Agrihand' | 'Lifter' | 'Constructoid';
  activeCount: number;
  gestatingCount: number;
  techUnlocked: boolean;
  canAfford: boolean;
  ready: boolean;
  statusLabel: string;
  gestationDays: number;
  rechargePowerW: number;
  costSummary: string;
  roleSummary: string;
}

export interface Wave32TechBooksLabViewModel {
  day: number;
  deepTech: {
    totalNodes: number;
    totalUnlocked: number;
    overallCompletionPct: number;
    currentEra: TechEra;
    currentEraLabel: string;
    nextEraLabel: string | null;
    eraProgressionLabels: string[];
    eras: Wave32DeepTechEraView[];
    availableCount: number;
    recommendedNext: {
      id: DeepTechId;
      name: string;
      eraLabel: string;
      researchHours: number;
      reason: string;
    } | null;
  };
  knowledgeBooks: {
    books: Wave32KnowledgeBookView[];
    totalVolumes: number;
    distinctTitles: number;
    soleMasterAtRiskCount: number;
    lostDoctrinesCount: number;
    minScholarIntellect: number;
    eligibleScholarsCount: number;
    transcribeWoodCost: number;
    transcribeSilverCost: number;
    woodAvailable: number;
    silverAvailable: number;
  };
  innovationLab: {
    epoch: InnovationEpoch;
    epochLabel: string;
    activeExperiments: Wave32InnovationExperimentView[];
    proposedBreakthrough: Wave32InnovationExperimentView;
    completedCount: number;
  };
  mechanizedFarming: {
    techUnlocked: boolean;
    gridPowered: boolean;
    chemfuelAvailable: number;
    hasMechGestator: boolean;
    gestatorPowerDrawW: number;
    activeMechsCount: number;
    gestatingMechsCount: number;
    maxMechsCap: number;
    output: MechanizedFarmingOutput;
    agriUnits: Wave32AgriUnitReadinessView[];
    mechs: Wave32HelperMechReadinessView[];
  };
}

const WAVE32_ERA_DISPLAY: Record<TechEra, { label: string; shortLabel: string }> = {
  frontier: { label: 'Frontier', shortLabel: 'Frontier' },
  masonry: { label: 'Masonry & Estates', shortLabel: 'Masonry' },
  industrial: { label: 'Industrial Power', shortLabel: 'Industrial' },
  mechanized: { label: 'Mechanized Agriculture', shortLabel: 'Mechanized' },
  cybernetic: { label: 'Transport & Biotech', shortLabel: 'Biotech' },
  orbital: { label: 'Biotech & Orbital', shortLabel: 'Orbital' },
};

const WAVE32_ERA_PROGRESSION_LABELS: readonly string[] = [
  'Frontier',
  'Masonry & Estates',
  'Industrial Power',
  'Mechanized Agriculture',
  'Transport & Sailing',
  'Biotech & Orbital',
] as const;

const WAVE32_BOOK_SOURCE_LABELS: Record<KnowledgeBookSource, string> = {
  caravan: 'Caravan Tome',
  vault: 'Ancient Vault',
  heist: 'Treasury Heist',
  transcribed: 'Transcribed Copy',
};

const WAVE32_INNOVATION_DOMAIN_LABELS: Record<InnovationDomain, string> = {
  agriculture: 'Agriculture',
  architecture: 'Architecture',
  cybernetics: 'Cybernetics',
  transport: 'Transport',
  faith: 'Culture & Faith',
  defense: 'Defense',
};

const WAVE32_INNOVATION_EPOCH_LABELS: Record<InnovationEpoch, string> = {
  frontier: 'Frontier Epoch',
  civic: 'Civic Epoch',
  industrial: 'Industrial Epoch',
  ascendant: 'Ascendant Epoch',
};

const WAVE32_MECH_SHORT_NAMES: Record<BiotechHelperMech, 'Agrihand' | 'Lifter' | 'Constructoid'> = {
  agrihand: 'Agrihand',
  lifter: 'Lifter',
  constructoid: 'Constructoid',
};

function humanizeWave32Label(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'Frontier Doctrine';
  return cleaned
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word) => (word.length > 0 ? word.charAt(0).toUpperCase() + word.slice(1) : ''))
    .join(' ');
}

function formatWave32ExperimentCost(cost: ColonyExperimentCost): string {
  const parts: string[] = [];
  if ((cost.wood ?? 0) > 0) parts.push(`${cost.wood} Wood`);
  if ((cost.steel ?? 0) > 0) parts.push(`${cost.steel} Steel`);
  if ((cost.silver ?? 0) > 0) parts.push(`${cost.silver} Silver`);
  if ((cost.component ?? 0) > 0) parts.push(`${cost.component} Components`);
  return parts.length > 0 ? parts.join(' · ') : 'No material cost';
}

function formatWave32MaterialCost(cost: {
  wood: number;
  stone: number;
  steel: number;
  component: number;
}): string {
  const parts: string[] = [];
  if (cost.wood > 0) parts.push(`${cost.wood} Wood`);
  if (cost.stone > 0) parts.push(`${cost.stone} Stone`);
  if (cost.steel > 0) parts.push(`${cost.steel} Steel`);
  if (cost.component > 0) parts.push(`${cost.component} Components`);
  return parts.length > 0 ? parts.join(' · ') : 'No material cost';
}

function computeDeepTechResearchHours(cost: number): number {
  return Math.max(2, Math.round(cost / 25));
}

function resolveWave32UnlockedDeepTechs(state: Wave32AugmentedGameState): Set<DeepTechId> {
  const set = normalizeUnlockedTechs(
    state?.research?.unlocked as Record<string, boolean | undefined> | undefined
  );
  if (Array.isArray(state?.deepTechUnlocked)) {
    for (const id of normalizeUnlockedTechs(state.deepTechUnlocked)) {
      set.add(id);
    }
  }
  const base = state?.research?.unlocked;
  if (base) {
    if (base.herbalism || base.medicine_craft || base.metallurgy) {
      set.add('primitive_smithing');
      set.add('wood_prosthetics');
    }
    if ((base.medicine_craft && base.electricity) || (base.medicine_craft && base.metallurgy)) {
      set.add('steel_prosthetics');
    }
    if (base.irrigation && base.electricity) {
      set.add('mechanized_farming');
    }
    if ((base.precision_turrets && base.medicine_craft && base.electricity) || base.starship) {
      set.add('fabrication');
      set.add('bionic_surgery');
    }
    if (base.starship) {
      set.add('neural_ai_chips');
      set.add('transport_pods');
    }
  }
  return set;
}

function getWave32NorlandBooksReadOnly(state: Wave32AugmentedGameState): KnowledgeBook[] {
  if (Array.isArray(state?.norlandCourt?.books) && state.norlandCourt.books.length > 0) {
    return state.norlandCourt.books;
  }
  if (
    Array.isArray(state?.grandWorldAtlas?.norlandCourt?.books) &&
    state.grandWorldAtlas.norlandCourt.books.length > 0
  ) {
    return state.grandWorldAtlas.norlandCourt.books;
  }
  if (Array.isArray(state?.grandWorldAtlas?.books) && state.grandWorldAtlas.books.length > 0) {
    return state.grandWorldAtlas.books;
  }
  return [];
}

function resolveLivingBookMasters(
  state: Wave32AugmentedGameState,
  book: KnowledgeBook
): Array<{ id: string; name: string }> {
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  const pawnById = new Map(pawns.map((p) => [p.id, p]));
  const result: Array<{ id: string; name: string }> = [];
  const seen = new Set<string>();

  for (const masterId of book.masteredByPawnIds ?? []) {
    if (!masterId || seen.has(masterId)) continue;
    seen.add(masterId);
    const pawn = pawnById.get(masterId);
    if (pawn) {
      if (pawn.dead) continue;
      result.push({ id: pawn.id, name: pawn.name || 'Colony Scholar' });
    } else {
      result.push({ id: masterId, name: 'Colony Scholar' });
    }
  }
  return result;
}

function formatWave32ExperimentView(exp: ColonyExperiment): Wave32InnovationExperimentView {
  const req = Math.max(1, exp.requiredDays);
  const prog = Math.max(0, Math.min(req, exp.progressDays));
  const pct = exp.completed ? 100 : Math.min(100, Math.round((prog / req) * 100));
  return {
    id: exp.id,
    title: exp.title,
    proposerName: exp.proposerName,
    domainLabel: WAVE32_INNOVATION_DOMAIN_LABELS[exp.domain] ?? 'Frontier',
    epochLabel: WAVE32_INNOVATION_EPOCH_LABELS[exp.epoch] ?? 'Frontier Epoch',
    progressDays: Number(prog.toFixed(1)),
    requiredDays: req,
    progressPct: pct,
    costSummary: formatWave32ExperimentCost(exp.cost),
    outcomeSummary: exp.outcomeEffect.summary,
    rationale: exp.rationale,
    completed: Boolean(exp.completed),
  };
}

/**
 * Pure zero-mutation view-model builder for Wave 32 Track 3:
 * 6-Era 22-Node Deep Tech Tree, Norland Physical Knowledge Books & Mortal Lineage,
 * AI Innovation Lab, and Mechanized Farming / Biotech Helper Mechs readiness.
 * Safely handles fresh, sparse, and legacy saves without mutating `state`.
 */
export function buildWave32TechBooksLabViewModel(
  rawState: GameState
): Wave32TechBooksLabViewModel {
  const state = (rawState ?? {}) as Wave32AugmentedGameState;
  const day = Math.max(1, Math.floor(state.day ?? 1));
  const campaignLocked = Boolean(state.gameOver || state.victory);
  const pawns = Array.isArray(state.pawns) ? state.pawns : [];
  const livingColonyPawns = pawns.filter((p) => p && p.faction === 'colony' && !p.dead);
  const woodAvailable = Math.max(0, Math.floor(state.resources?.wood ?? 0));
  const steelAvailable = Math.max(0, Math.floor(state.resources?.steel ?? 0));
  const silverAvailable = Math.max(0, Math.floor(state.resources?.silver ?? 0));
  const componentAvailable = Math.max(0, Math.floor(state.resources?.component ?? 0));
  const chemfuelAvailable = Math.max(0, Math.floor(state.resources?.chemfuel ?? 0));

  // 1. 6-Era 22-Node Deep Tech Tree Overview
  const unlockedSet = resolveWave32UnlockedDeepTechs(state);
  const eraSummary = getEraProgressSummary(unlockedSet);
  const availableNodes = getAvailableNextTechs(unlockedSet);
  const hasFullGrid = Boolean(
    Array.isArray(state.tiles) &&
      state.tiles.length > 0 &&
      (state.width ?? 0) > 0 &&
      (state.height ?? 0) > 0
  );
  const powerState = hasFullGrid ? getColonyPower(state) : { powered: false, net: 0 };
  const gridPowered = Boolean(powerState.powered);
  const injuredCount = livingColonyPawns.filter(
    (p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.85 || Boolean(p.illness)
  ).length;
  const foodDaysReserve =
    livingColonyPawns.length > 0
      ? Math.round(((state.resources?.meal ?? 0) * 1.5 + (state.resources?.raw_food ?? 0) * 0.25) / livingColonyPawns.length)
      : 6;

  const recommendation = recommendNextCivilizationTech(unlockedSet, {
    day,
    population: Math.max(1, livingColonyPawns.length),
    injuredCount,
    powerDeficitW: gridPowered ? 0 : 120,
    foodDaysReserve,
    steelStock: steelAvailable,
    silverStock: silverAvailable,
  });

  const eras: Wave32DeepTechEraView[] = TECH_ERAS.map((era) => {
    const meta = TECH_ERA_META[era];
    const progress = eraSummary.byEra[era];
    const display = WAVE32_ERA_DISPLAY[era];
    const eraNodes: Wave32DeepTechNodeView[] = DEEP_TECH_TREE.filter((n) => n.era === era).map(
      (node) => {
        const isUnlocked = unlockedSet.has(node.id);
        const isAvailable = !isUnlocked && canResearchTech(node.id, unlockedSet);
        const status: 'unlocked' | 'available' | 'locked' = isUnlocked
          ? 'unlocked'
          : isAvailable
            ? 'available'
            : 'locked';
        const missingIds = isUnlocked ? [] : getMissingPrerequisites(node.id, unlockedSet);
        const researchHours = computeDeepTechResearchHours(node.cost);
        return {
          id: node.id,
          name: node.name,
          era: node.era,
          eraLabel: display.label,
          cost: node.cost,
          researchHours,
          researchHoursLabel: `${researchHours}h`,
          status,
          statusLabel:
            status === 'unlocked'
              ? 'Unlocked'
              : status === 'available'
                ? 'Ready to Research'
                : 'Locked',
          prerequisiteNames: node.prerequisites.map((pid) => DEEP_TECH_BY_ID[pid].name),
          missingPrerequisiteNames: missingIds.map((pid) => DEEP_TECH_BY_ID[pid].name),
          unlocks: [...node.unlocks],
          description: node.description,
          color: node.color,
        };
      }
    );

    return {
      era,
      label: display.label,
      shortLabel: display.shortLabel,
      color: meta.color,
      summary: meta.summary,
      unlockedCount: progress.unlockedCount,
      totalCount: progress.totalCount,
      completionPct: Math.round(progress.completionRatio * 100),
      completed: progress.completed,
      nodes: eraNodes,
    };
  });

  // 2. Norland Physical Knowledge Books & Mortal Lineage
  const rawBooks = getWave32NorlandBooksReadOnly(state);
  const effectiveBooksForAccess: KnowledgeBook[] = rawBooks.map((book) => ({
    ...book,
    copies: Math.max(0, Math.floor(book.copies ?? 0)),
    masteredByPawnIds: resolveLivingBookMasters(state, book).map((m) => m.id),
  }));

  const books: Wave32KnowledgeBookView[] = rawBooks.map((book) => {
    const copies = Math.max(0, Math.floor(book.copies ?? 0));
    const livingMasters = resolveLivingBookMasters(state, book);
    const livingMasterCount = livingMasters.length;
    const operational = hasOperationalDoctrineAccess(effectiveBooksForAccess, book.doctrineId);
    const doctrineLost = isDoctrineLost(effectiveBooksForAccess, book.doctrineId);
    const soleMasterRisk = livingMasterCount === 1 && copies === 0;
    const riskLevel: 'lost' | 'critical' | 'fragile' | 'safe' = doctrineLost
      ? 'lost'
      : soleMasterRisk
        ? 'critical'
        : livingMasterCount <= 1 && copies <= 1
          ? 'fragile'
          : 'safe';
    const riskBadgeLabel =
      riskLevel === 'lost'
        ? 'Mortal Knowledge Lost'
        : riskLevel === 'critical'
          ? 'Sole-Master Mortal Loss Risk'
          : riskLevel === 'fragile'
            ? 'Fragile Lineage (1 Copy)'
            : 'Lineage Preserved';

    const hasLivingMaster = livingMasterCount > 0;
    const canAffordTranscribe =
      woodAvailable >= WAVE32_BOOK_TRANSCRIBE_WOOD_COST &&
      silverAvailable >= WAVE32_BOOK_TRANSCRIBE_SILVER_COST;
    const transcribeDisabledReason = campaignLocked
      ? 'Campaign has ended'
      : !hasLivingMaster
        ? 'Requires a living master scholar'
        : !canAffordTranscribe
          ? `Need ${WAVE32_BOOK_TRANSCRIBE_WOOD_COST} Wood & ${WAVE32_BOOK_TRANSCRIBE_SILVER_COST} Silver`
          : null;

    return {
      id: book.id,
      doctrineId: book.doctrineId,
      doctrineLabel: humanizeWave32Label(book.doctrineId),
      title: book.title,
      copies,
      source: book.source,
      sourceLabel: WAVE32_BOOK_SOURCE_LABELS[book.source] ?? 'Colony Tome',
      livingMasterCount,
      livingMasterNames: livingMasters.map((m) => m.name),
      operational,
      doctrineLost,
      soleMasterRisk,
      riskLevel,
      riskBadgeLabel,
      transcribeWoodCost: WAVE32_BOOK_TRANSCRIBE_WOOD_COST,
      transcribeSilverCost: WAVE32_BOOK_TRANSCRIBE_SILVER_COST,
      canTranscribe: transcribeDisabledReason === null,
      transcribeDisabledReason,
      transcribeActionLabel: `Transcribe Copy (${WAVE32_BOOK_TRANSCRIBE_WOOD_COST} Wood · ${WAVE32_BOOK_TRANSCRIBE_SILVER_COST} Silver)`,
    };
  });

  const totalVolumes = books.reduce((sum, b) => sum + b.copies, 0);
  const soleMasterAtRiskCount = books.filter(
    (b) => b.riskLevel === 'critical' || b.riskLevel === 'fragile'
  ).length;
  const lostDoctrinesCount = books.filter((b) => b.doctrineLost).length;
  const eligibleScholarsCount = livingColonyPawns.filter(
    (p) => (p.skills?.intellectual ?? 0) >= MIN_SCHOLAR_INTELLECT
  ).length;

  // 3. AI Innovation Lab
  const norlandSlice = state.norlandCourt ?? state.grandWorldAtlas?.norlandCourt;
  const rawActiveExps = Array.isArray(norlandSlice?.activeExperiments)
    ? norlandSlice.activeExperiments
    : [];
  const completedIds = Array.isArray(norlandSlice?.completedExperimentIds)
    ? norlandSlice.completedExperimentIds
    : [];
  const epoch = getInnovationEpochForDay(day);
  const seed = Math.max(
    1,
    Math.trunc(
      (state as Wave32AugmentedGameState & { seed?: number }).seed ??
        day * 137 + livingColonyPawns.length * 19 + 32
    )
  );
  const proposedRaw = proposeCreativeColonyExperiment(
    {
      day,
      biome: state.biome,
      season: state.season,
      colonistNames: livingColonyPawns.map((p) => p.name).filter(Boolean),
      population: Math.max(1, livingColonyPawns.length),
      hasBionics: livingColonyPawns.some((p) => Boolean(p.hasBionic)),
      foodReserveDays: foodDaysReserve,
      steel: steelAvailable,
      wood: woodAvailable,
      silver: silverAvailable,
      component: componentAvailable,
      completedExperimentIds: completedIds,
      activeExperimentIds: rawActiveExps.map((e) => e.id),
    },
    seed
  );

  // 4. Mechanized Farming & Biotech Helper Mechs Readiness
  const archEvo = state.architecturalEvolution;
  const agriInstances: readonly MechanizedAgriInstance[] = Array.isArray(archEvo?.agriUnits)
    ? archEvo.agriUnits
    : [];
  const helperMechs: readonly ActiveHelperMech[] = Array.isArray(archEvo?.helperMechs)
    ? archEvo.helperMechs
    : [];
  const gestationJobs: readonly MechGestationJob[] = Array.isArray(archEvo?.gestationJobs)
    ? archEvo.gestationJobs
    : [];

  const output = getMechanizedFarmingOutput(
    agriInstances,
    helperMechs,
    gridPowered,
    chemfuelAvailable
  );
  const mechFarmingUnlocked = unlockedSet.has('mechanized_farming');
  const electricityUnlocked = unlockedSet.has('electricity');
  const hasMechGestator =
    gestationJobs.length > 0 ||
    helperMechs.length > 0 ||
    (mechFarmingUnlocked && electricityUnlocked && gridPowered);

  const agriUnits: Wave32AgriUnitReadinessView[] = (
    ['auto_irrigator', 'agri_harvester'] as const
  ).map((unitId) => {
    const spec = MECHANIZED_AGRI_SPECS[unitId];
    const operationalCount =
      unitId === 'auto_irrigator' ? output.operationalIrrigators : output.operationalHarvesters;
    const assemblingCount = agriInstances.filter(
      (u) => u.kind === unitId && !(u.operational && u.assemblyDaysCompleted + 1e-9 >= spec.assemblyDays)
    ).length;
    const techUnlocked = unlockedSet.has(spec.requiredTech);
    const canAfford =
      steelAvailable >= spec.cost.steel && componentAvailable >= spec.cost.component;
    const ready = techUnlocked && canAfford && gridPowered;
    const statusLabel =
      operationalCount > 0
        ? gridPowered
          ? `${operationalCount} Operational`
          : `${operationalCount} Halted (No Power)`
        : assemblingCount > 0
          ? `${assemblingCount} Assembling`
          : !techUnlocked
            ? 'Requires Mechanized Farming'
            : !gridPowered
              ? 'Needs Grid Power'
              : !canAfford
                ? 'Needs Materials'
                : 'Ready to Deploy';

    return {
      id: unitId,
      name: spec.name,
      operationalCount,
      assemblingCount,
      techUnlocked,
      canAfford,
      powered: gridPowered,
      ready,
      statusLabel,
      powerDrawW: spec.powerDrawW,
      chemfuelPerDay: spec.chemfuelPerDay,
      assemblyDays: spec.assemblyDays,
      costSummary: formatWave32MaterialCost(spec.cost),
      effectSummary:
        unitId === 'auto_irrigator'
          ? `+${Math.round(spec.cropGrowthSpeedBonus * 100)}% crop growth across ${spec.effectRadiusTiles}-tile radius (${spec.powerDrawW}W)`
          : `${spec.autoHarvestsPerDay} auto-harvests/day (${spec.powerDrawW}W · ${spec.chemfuelPerDay} Chemfuel/day)`,
    };
  });

  const activeMechsCount = helperMechs.filter((m) => m.active).length;
  const gestatingMechsCount = gestationJobs.length;

  const mechs: Wave32HelperMechReadinessView[] = (
    ['agrihand', 'lifter', 'constructoid'] as const
  ).map((kind) => {
    const spec = BIOTECH_MECH_SPECS[kind];
    const activeCount = helperMechs.filter((m) => m.kind === kind && m.active).length;
    const gestatingCount = gestationJobs.filter((j) => j.mechKind === kind).length;
    const techUnlocked = spec.requiredTech.every((req) =>
      unlockedSet.has(req as DeepTechId)
    );
    const canAfford =
      steelAvailable >= spec.cost.steel && componentAvailable >= spec.cost.component;
    const underCap = activeMechsCount + gestatingMechsCount < MAX_COLONY_HELPER_MECHS;
    const ready = techUnlocked && canAfford && gridPowered && underCap;
    const statusLabel =
      activeCount > 0
        ? `${activeCount} Active`
        : gestatingCount > 0
          ? `${gestatingCount} Gestating`
          : !techUnlocked
            ? 'Requires Electricity & Mechanized Farming'
            : !underCap
              ? 'Mech Cap Reached'
              : !gridPowered
                ? 'Needs 200W Gestator Power'
                : !canAfford
                  ? 'Needs Materials'
                  : 'Ready to Gestate';

    return {
      kind,
      name: spec.name,
      shortName: WAVE32_MECH_SHORT_NAMES[kind],
      activeCount,
      gestatingCount,
      techUnlocked,
      canAfford,
      ready,
      statusLabel,
      gestationDays: spec.gestationDays,
      rechargePowerW: spec.activeRechargePowerW,
      costSummary: formatWave32MaterialCost(spec.cost),
      roleSummary: spec.role,
    };
  });

  return {
    day,
    deepTech: {
      totalNodes: DEEP_TECH_TREE.length,
      totalUnlocked: eraSummary.totalUnlocked,
      overallCompletionPct: Math.round(eraSummary.overallCompletionRatio * 100),
      currentEra: eraSummary.currentEra,
      currentEraLabel: WAVE32_ERA_DISPLAY[eraSummary.currentEra].label,
      nextEraLabel: eraSummary.nextEra ? WAVE32_ERA_DISPLAY[eraSummary.nextEra].label : null,
      eraProgressionLabels: [...WAVE32_ERA_PROGRESSION_LABELS],
      eras,
      availableCount: availableNodes.length,
      recommendedNext: recommendation
        ? {
            id: recommendation.tech.id,
            name: recommendation.tech.name,
            eraLabel: WAVE32_ERA_DISPLAY[recommendation.tech.era].label,
            researchHours: computeDeepTechResearchHours(recommendation.tech.cost),
            reason: recommendation.reason,
          }
        : null,
    },
    knowledgeBooks: {
      books,
      totalVolumes,
      distinctTitles: books.length,
      soleMasterAtRiskCount,
      lostDoctrinesCount,
      minScholarIntellect: MIN_SCHOLAR_INTELLECT,
      eligibleScholarsCount,
      transcribeWoodCost: WAVE32_BOOK_TRANSCRIBE_WOOD_COST,
      transcribeSilverCost: WAVE32_BOOK_TRANSCRIBE_SILVER_COST,
      woodAvailable,
      silverAvailable,
    },
    innovationLab: {
      epoch,
      epochLabel: WAVE32_INNOVATION_EPOCH_LABELS[epoch],
      activeExperiments: rawActiveExps.map(formatWave32ExperimentView),
      proposedBreakthrough: formatWave32ExperimentView(proposedRaw),
      completedCount: completedIds.length,
    },
    mechanizedFarming: {
      techUnlocked: mechFarmingUnlocked,
      gridPowered,
      chemfuelAvailable,
      hasMechGestator,
      gestatorPowerDrawW: MECH_GESTATOR_POWER_DRAW_W,
      activeMechsCount,
      gestatingMechsCount,
      maxMechsCap: MAX_COLONY_HELPER_MECHS,
      output,
      agriUnits,
      mechs,
    },
  };
}

/**
 * 1-tap paid Norland Knowledge Book transcription action.
 * Spends real Wood & Silver via `transcribeKnowledgeBook` (zero freebies) and
 * increments physical copies by +1 when a living master scholar is available.
 */
export function transcribeWave32KnowledgeBookAction(
  rawState: GameState,
  bookId: string
): { ok: boolean; message: string; woodSpent: number; silverSpent: number; copies: number } {
  const state = rawState as Wave32AugmentedGameState;
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Campaign has ended.', woodSpent: 0, silverSpent: 0, copies: 0 };
  }
  const books = getWave32NorlandBooksReadOnly(state);
  const book = books.find((b) => b.id === bookId);
  if (!book) {
    return { ok: false, message: 'Knowledge book not found.', woodSpent: 0, silverSpent: 0, copies: 0 };
  }
  const livingMasters = resolveLivingBookMasters(state, book);
  if (livingMasters.length === 0) {
    return {
      ok: false,
      message: `No living master scholar holds "${book.title}" to transcribe a backup copy.`,
      woodSpent: 0,
      silverSpent: 0,
      copies: book.copies,
    };
  }
  const master = livingMasters[0];
  const res = transcribeKnowledgeBook(
    book,
    master.id,
    WAVE32_BOOK_TRANSCRIBE_WOOD_COST,
    state.resources,
    WAVE32_BOOK_TRANSCRIBE_SILVER_COST
  );
  if (!res.ok) {
    const msg =
      res.reason === 'insufficient_resources'
        ? `Need ${WAVE32_BOOK_TRANSCRIBE_WOOD_COST} Wood and ${WAVE32_BOOK_TRANSCRIBE_SILVER_COST} Silver to transcribe "${book.title}".`
        : `A living master scholar is required to transcribe "${book.title}".`;
    return { ok: false, message: msg, woodSpent: 0, silverSpent: 0, copies: res.copies };
  }
  return {
    ok: true,
    message: `${master.name} transcribed a backup copy of "${book.title}" (-${res.woodSpent} Wood, -${res.silverSpent} Silver · ${res.copies} ${res.copies === 1 ? 'copy' : 'copies'}).`,
    woodSpent: res.woodSpent,
    silverSpent: res.silverSpent,
    copies: res.copies,
  };
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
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
  const [bookTranscribeFeedback, setBookTranscribeFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [orbitalFeedback, setOrbitalFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [alienLabFeedback, setAlienLabFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [biotechXenoFeedback, setBiotechXenoFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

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
  const wave32Vm = buildWave32TechBooksLabViewModel(state);
  const wave37Vm = buildWave37OrbitalPodsViewModel(state);
  const wave47AlienVm = buildWave47AlienLabViewModel(state);
  const wave54TechClarityVm = buildWave54TechChainClarityViewModel(state);
  const wave66BiotechVm = buildWave66BiotechXenoViewModel(state);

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
            <div className="space-y-3 min-w-0">
              {/* Live Scholar RP/s & Desk Banner */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#272238] border border-[#A799D6]/55 flex items-center justify-center text-[#A799D6] shrink-0">
                    <FlaskConical className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#F1EDE2] break-words">
                      Active Project:{' '}
                      <span className="text-[#A799D6]">
                        {currentActiveTechId ? getTechName(currentActiveTechId) : 'None Selected'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#AEC0C1] rf-nums break-words">
                      {hasDesk
                        ? `${scholarMetrics.deskCount} Research Desk${scholarMetrics.deskCount > 1 ? 's' : ''} · ${scholarMetrics.workingCount} researching (${scholarMetrics.assignedCount} assigned)${scholarMetrics.poweredBonus ? ' · Grid powered' : ' · Slower without power'}`
                        : 'Build a Research Desk (Build → Tech → Desk) to begin generating Research Points.'}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#26363B] border border-[#A799D6]/45 px-3 py-2 text-left sm:text-right self-start sm:self-auto shrink-0">
                  <div className="text-[11px] uppercase font-bold text-[#AEC0C1]">Scholar Output</div>
                  <div className="rim-display text-lg font-bold text-[#A799D6] rf-nums leading-none mt-0.5">
                    {scholarMetrics.rpPerSec > 0 ? `+${scholarMetrics.rpPerSec} RP/s` : '0.0 RP/s'}
                  </div>
                </div>
              </div>

              {!hasDesk && (
                <div className="rounded-xl bg-[#2A2233] border border-[#A799D6]/55 px-3.5 py-2.5 text-xs text-[#F1EDE2] flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-[#F1A543] shrink-0" />
                  <span className="min-w-0 break-words">
                    No <strong>Research Desk</strong> built yet. Construct one so your scholars can
                    progress through Drift-7 technologies.
                  </span>
                </div>
              )}

              {/* Wave 54 Track 3: Mobile Civilization Tech & Alien Ascension Path Clarity Strip */}
              <Wave54TechChainClaritySection
                vm={wave54TechClarityVm}
                onSelectTech={(techId) => {
                  if (selectResearchTech(state, techId)) {
                    setContractTick((t) => t + 1);
                    onMutate();
                  }
                }}
              />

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
                            className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold break-words transition disabled:text-slate-400 ${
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

              {/* Wave 32 Track 3: 6-Era Deep Tech Tree, Norland Books, AI Innovation Lab & Mechanized Farming / Mechs */}
              <Wave32TechBooksLabSection
                vm={wave32Vm}
                transcribeFeedback={bookTranscribeFeedback}
                onTranscribeBook={(bookId) => {
                  const res = transcribeWave32KnowledgeBookAction(state, bookId);
                  setBookTranscribeFeedback({ ok: res.ok, text: res.message });
                  if (res.ok) {
                    setContractTick((t) => t + 1);
                    onMutate();
                  }
                }}
              />

              {/* Wave 47 Track 3: Mobile Xeno-Decoding Lab, Alien Arsenal & Xeno-Android Ascension */}
              <Wave47AlienLabSection
                vm={wave47AlienVm}
                feedback={alienLabFeedback}
                onStartDecoding={(techId) => {
                  const res = executeWave47StartXenoDecodingAction(state, techId);
                  setAlienLabFeedback({ ok: res.ok, text: res.message });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
                onForgeGear={(itemId) => {
                  const res = executeWave47ForgeAlienGearAction(state, itemId);
                  setAlienLabFeedback({ ok: res.ok, text: res.message });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
                onAscendAndroid={(pawnId) => {
                  const res = executeWave47AscendAndroidAction(state, pawnId);
                  setAlienLabFeedback({ ok: res.ok, text: res.message });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
                onBuildStructure={(structureId) => {
                  const res = executeWave47BuildAlienStructureAction(state, structureId);
                  setAlienLabFeedback({ ok: res.ok, text: res.message });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
              />

              {/* Wave 66 Track 2: Mobile Biotech Xenogenetics & Combat Mechanitor Lab */}
              <Wave66BiotechXenoSection
                vm={wave66BiotechVm}
                feedback={biotechXenoFeedback}
                onExtractGene={(colonistId) => {
                  const res = executeWave66ExtractGene(state, colonistId);
                  setBiotechXenoFeedback({ ok: res.ok, text: res.summary });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
                onAssembleXenogerm={(genepackIds, name) => {
                  const res = executeWave66AssembleXenogerm(state, genepackIds, { name });
                  setBiotechXenoFeedback({ ok: res.ok, text: res.summary });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
                onImplantXenogerm={(colonistId, xenogermId) => {
                  const res = executeWave66ImplantXenogerm(state, colonistId, xenogermId);
                  setBiotechXenoFeedback({ ok: res.ok, text: res.summary });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
                onGestateCombatMech={(mechType, mechanitorId) => {
                  const res = executeWave66GestateCombatMech(state, mechType, { mechanitorId });
                  setBiotechXenoFeedback({ ok: res.ok, text: res.summary });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
                onAtomizeWastepacks={(count) => {
                  const res = executeWave66AtomizeWastepacks(state, { count });
                  setBiotechXenoFeedback({ ok: res.ok, text: res.summary });
                  setContractTick((t) => t + 1);
                  if (res.ok) onMutate();
                }}
              />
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

              {/* Wave 37 Track 2: Orbital Trade Ships, Comms Console & Chemfuel Transport Pods */}
              <Wave37OrbitalPodsSection
                vm={wave37Vm}
                feedback={orbitalFeedback}
                onHailShip={() => {
                  const res = hailWave37OrbitalShipAction(state);
                  setOrbitalFeedback({ ok: res.ok, text: res.message });
                  if (res.ok) {
                    setContractTick((t) => t + 1);
                    onMutate();
                  }
                }}
                onOrbitalTrade={(side, itemId) => {
                  const res = executeWave37OrbitalTradeAction(state, side, itemId, 1);
                  setOrbitalFeedback({ ok: res.ok, text: res.message });
                  if (res.ok) {
                    setContractTick((t) => t + 1);
                    onMutate();
                  }
                }}
                onCallAlliedFaction={(factionId, purpose, paymentMethod) => {
                  const res = callWave37AlliedFactionAction(state, factionId, purpose, paymentMethod);
                  setOrbitalFeedback({ ok: res.ok, text: res.message });
                  if (res.ok) {
                    setContractTick((t) => t + 1);
                    onMutate();
                  }
                }}
                onLaunchTransportPod={(kind) => {
                  const res = launchWave37TransportPodAction(state, kind);
                  setOrbitalFeedback({ ok: res.ok, text: res.message });
                  if (res.ok) {
                    setContractTick((t) => t + 1);
                    onMutate();
                  }
                }}
              />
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

export interface Wave32TechBooksLabSectionProps {
  vm: Wave32TechBooksLabViewModel;
  onTranscribeBook: (bookId: string) => void;
  transcribeFeedback: { ok: boolean; text: string } | null;
}

export const Wave32TechBooksLabSection: React.FC<Wave32TechBooksLabSectionProps> = ({
  vm,
  onTranscribeBook,
  transcribeFeedback,
}) => {
  const [selectedEra, setSelectedEra] = useState<'all' | TechEra>('all');
  const visibleEras =
    selectedEra === 'all' ? vm.deepTech.eras : vm.deepTech.eras.filter((e) => e.era === selectedEra);

  return (
    <div data-testid="wave32-tech-books-lab-section" className="space-y-3 pt-1">
      {/* ================================================================ */}
      {/* CARD 1: 6-ERA DEEP TECH TREE OVERVIEW (22 NODES)                 */}
      {/* ================================================================ */}
      <section
        data-testid="wave32-deep-tech-tree-card"
        className="rim-panel rounded-2xl border border-[#65B5CE]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#192A2D] border border-[#65B5CE]/45 flex items-center justify-center text-[#65B5CE] shrink-0">
              <Cpu className="w-4 h-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
                6-Era Deep Tech Tree Overview
              </h3>
              <p className="text-[11px] text-[#AEC0C1] rf-nums">
                {vm.deepTech.totalUnlocked}/{vm.deepTech.totalNodes} Nodes Unlocked ({vm.deepTech.overallCompletionPct}%) · Current Era: {vm.deepTech.currentEraLabel}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center self-start sm:self-auto px-2.5 py-1 rounded-lg bg-[#192A2D] border border-[#65B5CE]/40 text-[11px] font-bold text-[#8EE1FA] rf-nums shrink-0">
            {vm.deepTech.availableCount} Ready Now
          </span>
        </div>

        {/* 6-Era Progression Strip */}
        <div
          data-testid="wave32-era-progression-strip"
          className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#AEC0C1]"
        >
          {vm.deepTech.eraProgressionLabels.map((eraLabel, idx) => (
            <React.Fragment key={eraLabel}>
              <span className="px-2 py-0.5 rounded-md bg-[#162024] border border-white/10 text-[#F1EDE2] font-semibold">
                {eraLabel}
              </span>
              {idx < vm.deepTech.eraProgressionLabels.length - 1 && (
                <span className="text-[#65B5CE]/70" aria-hidden>
                  →
                </span>
              )}
            </React.Fragment>
          ))}
        </div>

        {/* Recommended Next Civilization Tech */}
        {vm.deepTech.recommendedNext && (
          <div className="rounded-xl bg-[#19242A] border border-[#A799D6]/40 px-3 py-2 text-xs text-[#F1EDE2] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
            <div className="min-w-0">
              <span className="text-[11px] uppercase font-bold text-[#A799D6] mr-1.5">
                Next Focus:
              </span>
              <strong className="text-[#F1EDE2]">{vm.deepTech.recommendedNext.name}</strong>
              <span className="text-[#AEC0C1]">
                {' '}
                ({vm.deepTech.recommendedNext.eraLabel} · {vm.deepTech.recommendedNext.researchHours}h) — {vm.deepTech.recommendedNext.reason}
              </span>
            </div>
          </div>
        )}

        {/* Mobile-Friendly Era Filter Buttons (>= 44px tap target) */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-testid="wave32-era-filter-all"
            onClick={() => setSelectedEra('all')}
            className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold transition disabled:text-slate-400 ${
              selectedEra === 'all' ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
            }`}
          >
            All 6 Eras ({vm.deepTech.totalNodes})
          </button>
          {vm.deepTech.eras.map((era) => (
            <button
              key={era.era}
              type="button"
              data-testid={`wave32-era-filter-${era.era}`}
              onClick={() => setSelectedEra(era.era)}
              className={`min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs font-bold transition rf-nums disabled:text-slate-400 ${
                selectedEra === era.era ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
              }`}
            >
              {era.shortLabel} ({era.unlockedCount}/{era.totalCount})
            </button>
          ))}
        </div>

        {/* Era Groups & 22 Nodes */}
        <div className="space-y-2.5">
          {visibleEras.map((era) => (
            <div
              key={era.era}
              data-testid={`wave32-era-group-${era.era}`}
              className="rounded-xl bg-[#131C20] border border-white/10 p-3 space-y-2 min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: era.color }}
                  />
                  <h4 className="text-xs sm:text-sm font-bold text-[#F1EDE2] break-words">
                    {era.label}
                  </h4>
                </div>
                <span className="text-[11px] font-bold text-[#AEC0C1] rf-nums shrink-0">
                  {era.unlockedCount}/{era.totalCount} Unlocked ({era.completionPct}%)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {era.nodes.map((node) => (
                  <div
                    key={node.id}
                    data-testid={`wave32-tech-node-${node.id}`}
                    className={`rounded-xl border px-2.5 py-2 space-y-1 min-w-0 ${
                      node.status === 'unlocked'
                        ? 'bg-[#172821]/85 border-[#71BD88]/45'
                        : node.status === 'available'
                          ? 'bg-[#1C2530] border-[#65B5CE]/45'
                          : 'bg-[#161E22] border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <span className="text-xs font-bold text-[#F1EDE2] break-words min-w-0">
                        {node.name}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 rf-nums ${
                          node.status === 'unlocked'
                            ? 'bg-[#71BD88]/20 text-[#9BE3B2]'
                            : node.status === 'available'
                              ? 'bg-[#65B5CE]/20 text-[#8EE1FA]'
                              : 'bg-[#26363B] text-[#AEC0C1]'
                        }`}
                      >
                        {node.status === 'unlocked'
                          ? 'Unlocked'
                          : `${node.researchHoursLabel} · ${node.cost} RP`}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#AEC0C1] break-words">
                      {node.prerequisiteNames.length > 0
                        ? `Requires: ${node.prerequisiteNames.join(' + ')}`
                        : 'Foundation Tech (No Prerequisites)'}
                    </div>

                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {node.unlocks.slice(0, 3).map((unlock) => (
                        <span
                          key={unlock}
                          className="px-1.5 py-0.5 rounded bg-[#11191C] border border-white/10 text-[10px] text-[#C7D7D8]"
                        >
                          {unlock}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ================================================================ */}
      {/* CARD 2: NORLAND PHYSICAL KNOWLEDGE BOOKS & MORTAL LINEAGE        */}
      {/* ================================================================ */}
      <section
        data-testid="wave32-knowledge-books-card"
        className="rim-panel rounded-2xl border border-[#E8AD55]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#2A2218] border border-[#E8AD55]/45 flex items-center justify-center text-[#E8AD55] shrink-0">
              <BookOpen className="w-4 h-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
                Norland Physical Knowledge Books & Mortal Lineage
              </h3>
              <p className="text-[11px] text-[#AEC0C1] rf-nums">
                {vm.knowledgeBooks.totalVolumes} Physical Volumes · {vm.knowledgeBooks.distinctTitles} Doctrines · {vm.knowledgeBooks.eligibleScholarsCount} Scholars (Intellect {vm.knowledgeBooks.minScholarIntellect}+)
              </p>
            </div>
          </div>

          {vm.knowledgeBooks.soleMasterAtRiskCount > 0 ? (
            <span
              data-testid="wave32-sole-master-summary-risk"
              className="inline-flex items-center gap-1 self-start sm:self-auto px-2.5 py-1 rounded-lg bg-[#3A1E1E] border border-[#F26A6A]/55 text-[11px] font-bold text-[#FCA5A5] shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
              {vm.knowledgeBooks.soleMasterAtRiskCount} Lineage At Risk
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 self-start sm:self-auto px-2.5 py-1 rounded-lg bg-[#172821] border border-[#71BD88]/45 text-[11px] font-bold text-[#9BE3B2] shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
              Archive Stable
            </span>
          )}
        </div>

        {transcribeFeedback && (
          <div
            data-testid="wave32-transcribe-feedback"
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
              transcribeFeedback.ok
                ? 'bg-[#172821] border-[#71BD88]/50 text-[#9BE3B2]'
                : 'bg-[#332020] border-[#F26A6A]/50 text-[#FCA5A5]'
            }`}
          >
            {transcribeFeedback.text}
          </div>
        )}

        {vm.knowledgeBooks.books.length === 0 ? (
          <div
            data-testid="wave32-knowledge-books-empty"
            className="rounded-xl bg-[#162024] border border-white/10 p-3 text-xs text-[#AEC0C1] leading-relaxed"
          >
            No physical Knowledge Books held yet. Acquire rare doctrine tomes from trade caravans,
            ancient vaults, or treasury heists. Assign a scholar (Intellect {vm.knowledgeBooks.minScholarIntellect}+) to master and transcribe backup volumes before mortal loss erases the lineage.
          </div>
        ) : (
          <div className="space-y-2">
            {vm.knowledgeBooks.books.map((book) => (
              <div
                key={book.id}
                data-testid={`wave32-book-row-${book.id}`}
                className="rounded-xl bg-[#151E22] border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-bold text-[#F1EDE2] break-words">
                      {book.title}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#26363B] text-[10px] font-bold text-[#C7D7D8]">
                      {book.sourceLabel}
                    </span>
                    <span
                      data-testid={`wave32-book-risk-badge-${book.id}`}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        book.riskLevel === 'lost' || book.riskLevel === 'critical'
                          ? 'bg-[#3A1E1E] border border-[#F26A6A]/55 text-[#FCA5A5]'
                          : book.riskLevel === 'fragile'
                            ? 'bg-[#352817] border border-[#F1A543]/55 text-[#FFD08A]'
                            : 'bg-[#172821] border border-[#71BD88]/45 text-[#9BE3B2]'
                      }`}
                    >
                      {book.riskBadgeLabel}
                    </span>
                  </div>

                  <div className="text-[11px] text-[#AEC0C1] rf-nums break-words">
                    Copies: <strong className="text-[#F1EDE2]">{book.copies}</strong> · Living Masters:{' '}
                    <strong className="text-[#F1EDE2]">
                      {book.livingMasterCount > 0 ? book.livingMasterNames.join(', ') : 'None'}
                    </strong>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`wave32-transcribe-book-btn-${book.id}`}
                  disabled={!book.canTranscribe}
                  title={book.transcribeDisabledReason ?? book.transcribeActionLabel}
                  onClick={() => onTranscribeBook(book.id)}
                  className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>{book.transcribeActionLabel}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* CARD 3: AI INNOVATION LAB & MECHANIZED FARMING / BIOTECH MECHS   */}
      {/* ================================================================ */}
      <section
        data-testid="wave32-innovation-mech-card"
        className="rim-panel rounded-2xl border border-[#A799D6]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#272238] border border-[#A799D6]/50 flex items-center justify-center text-[#A799D6] shrink-0">
              <Bot className="w-4 h-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
                AI Innovation Lab & Mechanized Farming / Biotech Mechs
              </h3>
              <p className="text-[11px] text-[#AEC0C1] rf-nums">
                {vm.innovationLab.epochLabel} · {vm.innovationLab.completedCount} Breakthroughs Completed · Mechs {vm.mechanizedFarming.activeMechsCount}/{vm.mechanizedFarming.maxMechsCap}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center self-start sm:self-auto px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
              vm.mechanizedFarming.gridPowered
                ? 'bg-[#172821] border border-[#71BD88]/45 text-[#9BE3B2]'
                : 'bg-[#352817] border border-[#F1A543]/50 text-[#FFD08A]'
            }`}
          >
            {vm.mechanizedFarming.gridPowered ? 'Grid Powered' : 'Grid Unpowered'}
          </span>
        </div>

        {/* AI Innovation Lab Breakthroughs */}
        <div
          data-testid="wave32-innovation-lab-panel"
          className="rounded-xl bg-[#161D24] border border-[#A799D6]/30 p-3 space-y-2 min-w-0"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#F1EDE2]">
              <Sparkles className="w-3.5 h-3.5 text-[#A799D6] shrink-0" aria-hidden />
              <span>Experimental AI Breakthroughs</span>
            </div>
            <span className="text-[11px] text-[#AEC0C1] rf-nums">
              {vm.innovationLab.activeExperiments.length} Active · {vm.innovationLab.completedCount} Completed
            </span>
          </div>

          {vm.innovationLab.activeExperiments.map((exp) => (
            <div
              key={exp.id}
              data-testid={`wave32-active-exp-${exp.id}`}
              className="rounded-lg bg-[#1F1C2D] border border-[#A799D6]/40 px-2.5 py-2 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-[#F1EDE2]">{exp.title}</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#A799D6]/20 text-[#D4C9F5] rf-nums">
                  {exp.progressDays}/{exp.requiredDays}d ({exp.progressPct}%)
                </span>
              </div>
              <div className="text-[11px] text-[#AEC0C1]">
                Led by <strong className="text-[#F1EDE2]">{exp.proposerName}</strong> ({exp.domainLabel}) · {exp.outcomeSummary}
              </div>
            </div>
          ))}

          {/* Proposed Next Experimental AI Breakthrough */}
          <div
            data-testid="wave32-proposed-breakthrough"
            className="rounded-lg bg-[#13191E] border border-white/10 px-2.5 py-2 space-y-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-[#F1EDE2]">
                Proposed: {vm.innovationLab.proposedBreakthrough.title}
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#26363B] text-[#8EE1FA]">
                {vm.innovationLab.proposedBreakthrough.domainLabel} · {vm.innovationLab.proposedBreakthrough.requiredDays}d
              </span>
            </div>
            <p className="text-[11px] text-[#AEC0C1] leading-snug">
              {vm.innovationLab.proposedBreakthrough.proposerName}: {vm.innovationLab.proposedBreakthrough.rationale}
            </p>
            <div className="text-[11px] text-[#9BE3B2] font-semibold">
              Yield: {vm.innovationLab.proposedBreakthrough.outcomeSummary} · Cost: {vm.innovationLab.proposedBreakthrough.costSummary}
            </div>
          </div>
        </div>

        {/* Mechanized Farming: Auto-Irrigator & Agri-Harvester */}
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
            <span className="font-bold text-[#F1EDE2]">
              Mechanized Farming Rigs
            </span>
            <span className="text-[11px] text-[#AEC0C1] rf-nums">
              Growth ×{vm.mechanizedFarming.output.cropGrowthSpeedMultiplier.toFixed(2)} · Auto-Harvest {vm.mechanizedFarming.output.totalAutoHarvestsPerDay}/day · Draw {vm.mechanizedFarming.output.totalPowerDrawW}W
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {vm.mechanizedFarming.agriUnits.map((unit) => (
              <div
                key={unit.id}
                data-testid={`wave32-agri-unit-${unit.id}`}
                className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 space-y-1 min-w-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold text-[#F1EDE2] break-words">{unit.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      unit.operationalCount > 0 && unit.powered
                        ? 'bg-[#71BD88]/20 text-[#9BE3B2]'
                        : unit.ready
                          ? 'bg-[#65B5CE]/20 text-[#8EE1FA]'
                          : 'bg-[#26363B] text-[#FFD08A]'
                    }`}
                  >
                    {unit.statusLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1]">{unit.effectSummary}</div>
                <div className="text-[10px] text-[#9EB4B5] rf-nums">
                  Assembly: {unit.assemblyDays.toFixed(1)}d · Cost: {unit.costSummary}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Biotech Mech Gestator: Agrihand / Lifter / Constructoid */}
        <div
          data-testid="wave32-mech-gestator-panel"
          className="space-y-2"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
            <span className="font-bold text-[#F1EDE2]">
              Mech Gestator ({vm.mechanizedFarming.gestatorPowerDrawW}W) — Biotech Helper Mechs
            </span>
            <span className="text-[11px] text-[#AEC0C1] rf-nums">
              {vm.mechanizedFarming.activeMechsCount} Active · {vm.mechanizedFarming.gestatingMechsCount} Gestating · Cap {vm.mechanizedFarming.maxMechsCap}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {vm.mechanizedFarming.mechs.map((mech) => (
              <div
                key={mech.kind}
                data-testid={`wave32-mech-${mech.kind}`}
                className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 space-y-1 min-w-0"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span className="text-xs font-bold text-[#F1EDE2]">{mech.shortName}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold max-w-full break-words whitespace-normal leading-tight ${
                      mech.activeCount > 0
                        ? 'bg-[#71BD88]/20 text-[#9BE3B2]'
                        : mech.ready
                          ? 'bg-[#65B5CE]/20 text-[#8EE1FA]'
                          : 'bg-[#26363B] text-[#AEC0C1]'
                    }`}
                  >
                    {mech.statusLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1] leading-snug">{mech.roleSummary}</div>
                <div className="text-[10px] text-[#9EB4B5] rf-nums">
                  Gestation: {mech.gestationDays.toFixed(1)}d · {mech.rechargePowerW}W · {mech.costSummary}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

// ============================================================================
// WAVE 37 TRACK 2: ORBITAL TRADE SHIPS, COMMS CONSOLE & TRANSPORT PODS UI
// ============================================================================

export interface Wave37OrbitalShipView {
  id: string;
  name: string;
  archetype: OrbitalShipArchetype;
  archetypeLabel: string;
  arrivalDay: number;
  departureDay: number;
  daysRemaining: number;
  daysRemainingLabel: string;
  silverReserve: number;
  hailed: boolean;
  canHail: boolean;
  hailDisabledReason: string | null;
}

export interface Wave37OrbitalOfferView {
  itemId: OrbitalItemId;
  label: string;
  shipStock: number;
  colonyOwned: number;
  buyPrice: number;
  sellPrice: number;
  spreadSilver: number;
  zeroArbitrageValid: boolean;
  canBuy: boolean;
  buyDisabledReason: string | null;
  canSell: boolean;
  sellDisabledReason: string | null;
}

export interface Wave37AlliedFactionView {
  id: string;
  name: string;
  goodwill: number;
  isAllied: boolean;
  cooldownDaysLeft: number;
  statusLabel: string;
  canCallGoodwill: boolean;
  goodwillDisabledReason: string | null;
  canCallSilver: boolean;
  silverDisabledReason: string | null;
}

export interface Wave37PodMissionPresetView {
  kind: PodMissionKind;
  label: string;
  badge: string;
  summary: string;
  targetId: string;
  targetName: string;
  distanceTiles: number;
  fuelCost: number;
  payloadMassKg: number;
  cargoSummary: string;
  canLaunch: boolean;
  disabledReason: string | null;
}

export interface Wave37OrbitalPodsViewModel {
  day: number;
  campaignLocked: boolean;
  fromLiveExpansion: boolean;
  gridPowered: boolean;
  commsConsole: {
    count: number;
    powered: boolean;
    powerW: number;
    statusLabel: string;
  };
  orbitalBeacon: {
    count: number;
    powered: boolean;
    powerW: number;
    radius: number;
    statusLabel: string;
  };
  totalCommsPowerDrawW: number;
  negotiatorName: string;
  negotiatorSocial: number;
  colonySilver: number;
  colonyChemfuel: number;
  ship: Wave37OrbitalShipView | null;
  nextShipArrivalDay: number;
  daysUntilNextShip: number;
  shipHeadline: string;
  shipSubtext: string;
  offers: Wave37OrbitalOfferView[];
  alliedCall: {
    goodwillCost: number;
    silverFee: number;
    minGoodwill: number;
    factions: Wave37AlliedFactionView[];
  };
  transportPods: {
    chemfuelPerTile: number;
    maxFuel: number;
    maxRangeTiles: number;
    maxMassKg: number;
    launcherCount: number;
    readyLauncherCount: number;
    primaryLauncherUid: string | null;
    primaryLauncherFuel: number;
    maxReachableTiles: number;
    missions: Wave37PodMissionPresetView[];
  };
  recentChronicle: Array<{
    day: number;
    categoryLabel: string;
    text: string;
  }>;
}

export interface Wave37OrbitalActionResult {
  ok: boolean;
  message: string;
}

const WAVE37_CHRONICLE_CATEGORY_LABELS: Record<CommsChronicleCategory, string> = {
  comms: 'Comms',
  orbital_trade: 'Orbital Trade',
  diplomacy: 'Diplomacy',
  transport_pod: 'Transport Pod',
  infrastructure: 'Infrastructure',
};

const WAVE37_COLONY_RESOURCE_KEYS: readonly OrbitalItemId[] = [
  'wood',
  'stone',
  'steel',
  'raw_food',
  'meal',
  'chemfuel',
  'component',
  'medicine',
];

function readWave37CommsOrbitalReadOnly(state: GameState): {
  comms: CommsOrbitalPodsState;
  fromLiveExpansion: boolean;
} {
  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const living = (
    state as { livingExpansion?: { commsOrbital?: CommsOrbitalPodsState } } | null | undefined
  )?.livingExpansion;
  const candidate = living?.commsOrbital;
  if (
    candidate &&
    typeof candidate === 'object' &&
    Array.isArray(candidate.structures) &&
    Array.isArray(candidate.factions)
  ) {
    return { comms: candidate, fromLiveExpansion: true };
  }
  const seed = Math.max(
    1,
    Math.floor((state as { seed?: number } | null | undefined)?.seed ?? 1337)
  );
  return {
    comms: createInitialCommsOrbitalPodsState({ day, seed }),
    fromLiveExpansion: false,
  };
}

function isWave37GridPoweredReadOnly(state: GameState): boolean {
  const hasFullGrid = Boolean(
    Array.isArray(state?.tiles) &&
      state.tiles.length > 0 &&
      (state.width ?? 0) > 0 &&
      (state.height ?? 0) > 0 &&
      state?.resources &&
      state?.weather
  );
  if (hasFullGrid) {
    return getColonyPower(state).powered;
  }
  return Boolean((state?.batteryCharge ?? 0) > 0);
}

function readWave37ResourceQty(state: GameState, itemId: OrbitalItemId): number {
  const bag = state?.resources as Record<string, number | undefined> | undefined;
  if (!bag) return 0;
  const val = bag[itemId];
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
}

function readWave37ColonySilver(state: GameState): number {
  const val = state?.resources?.silver;
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
}

function getWave37NegotiatorReadOnly(state: GameState): { name: string; social: number } {
  const pawns = Array.isArray(state?.pawns)
    ? state.pawns.filter(
        (p) => p && p.faction === 'colony' && !p.dead && !p.downed && !p.awayOnExpeditionId
      )
    : [];
  if (pawns.length === 0) return { name: 'Colony Steward', social: 5 };
  const readScore = (p: (typeof pawns)[number]): number => {
    const raw =
      (p.skills as { social?: number; intellectual?: number } | undefined)?.social ??
      p.skills?.intellectual ??
      5;
    return Math.max(0, Math.min(20, Math.floor(raw)));
  };
  let best = pawns[0];
  let bestSocial = readScore(best);
  for (let i = 1; i < pawns.length; i += 1) {
    const social = readScore(pawns[i]);
    if (social > bestSocial) {
      best = pawns[i];
      bestSocial = social;
    }
  }
  return { name: best.name || 'Colony Steward', social: bestSocial };
}

function getWave37AssaultColonistReadOnly(state: GameState): PodColonistPassenger | null {
  const pawns = Array.isArray(state?.pawns)
    ? state.pawns.filter(
        (p) => p && p.faction === 'colony' && !p.dead && !p.downed && !p.awayOnExpeditionId
      )
    : [];
  if (pawns.length === 0) return null;
  let best = pawns[0];
  let bestCombat = Math.max(
    Math.floor(best.skills?.shooting ?? 0),
    Math.floor(best.skills?.melee ?? 0)
  );
  for (let i = 1; i < pawns.length; i += 1) {
    const score = Math.max(
      Math.floor(pawns[i].skills?.shooting ?? 0),
      Math.floor(pawns[i].skills?.melee ?? 0)
    );
    if (score > bestCombat) {
      best = pawns[i];
      bestCombat = score;
    }
  }
  return {
    colonistId: best.id,
    colonistName: best.name || 'Frontier Trooper',
    gearMassKg: 12,
    weaponId: best.weapon,
    combatRating: bestCombat,
  };
}

function buildWave37ColonyResourceMap(state: GameState): ColonyResourceMap {
  const bag: ColonyResourceMap = {
    silver: readWave37ColonySilver(state),
  };
  for (const key of WAVE37_COLONY_RESOURCE_KEYS) {
    const qty = readWave37ResourceQty(state, key);
    if (qty > 0) bag[key] = qty;
  }
  return bag;
}

function resolveWave37PodMissionSpec(
  state: GameState,
  comms: CommsOrbitalPodsState,
  kind: PodMissionKind
): {
  targetId: string;
  targetName: string;
  distanceTiles: number;
  cargo?: Partial<Record<OrbitalItemId, number>>;
  silver?: number;
  colonist?: PodColonistPassenger | null;
  cargoSummary: string;
  payloadReady: boolean;
  payloadMissingReason: string | null;
} {
  if (kind === 'gift_pod') {
    const target =
      comms.factions.find((f) => f.goodwill < ALLIED_FACTION_MIN_GOODWILL) ??
      comms.factions[0] ?? { id: 'outlander_union', name: 'Outlander Union', goodwill: 50 };
    const steelQty = readWave37ResourceQty(state, 'steel');
    const silverQty = readWave37ColonySilver(state);
    if (steelQty >= 10) {
      return {
        targetId: target.id,
        targetName: target.name,
        distanceTiles: 12,
        cargo: { steel: 10 },
        cargoSummary: '10 Steel (50 Silver value)',
        payloadReady: true,
        payloadMissingReason: null,
      };
    }
    if (silverQty >= 25) {
      return {
        targetId: target.id,
        targetName: target.name,
        distanceTiles: 12,
        silver: 25,
        cargoSummary: '25 Silver gift parcel',
        payloadReady: true,
        payloadMissingReason: null,
      };
    }
    return {
      targetId: target.id,
      targetName: target.name,
      distanceTiles: 12,
      cargo: { steel: 10 },
      cargoSummary: '10 Steel or 25 Silver gift',
      payloadReady: false,
      payloadMissingReason: 'Need 10 Steel or 25 Silver for Gift Pod',
    };
  }

  if (kind === 'emergency_supply_drop') {
    const meals = readWave37ResourceQty(state, 'meal');
    const meds = readWave37ResourceQty(state, 'medicine');
    const rawFood = readWave37ResourceQty(state, 'raw_food');
    if (meals >= 4 && meds >= 2) {
      return {
        targetId: 'echo_sister_city',
        targetName: 'Echo Sister City',
        distanceTiles: 16,
        cargo: { meal: 4, medicine: 2 },
        cargoSummary: '4 Packaged Meals & 2 Industrial Medicine',
        payloadReady: true,
        payloadMissingReason: null,
      };
    }
    if (meals >= 2) {
      return {
        targetId: 'echo_sister_city',
        targetName: 'Echo Sister City',
        distanceTiles: 16,
        cargo: { meal: 2 },
        cargoSummary: '2 Packaged Meals',
        payloadReady: true,
        payloadMissingReason: null,
      };
    }
    if (meds >= 1) {
      return {
        targetId: 'echo_sister_city',
        targetName: 'Echo Sister City',
        distanceTiles: 16,
        cargo: { medicine: 1 },
        cargoSummary: '1 Industrial Medicine',
        payloadReady: true,
        payloadMissingReason: null,
      };
    }
    if (rawFood >= 6) {
      return {
        targetId: 'echo_sister_city',
        targetName: 'Echo Sister City',
        distanceTiles: 16,
        cargo: { raw_food: 6 },
        cargoSummary: '6 Raw Food',
        payloadReady: true,
        payloadMissingReason: null,
      };
    }
    return {
      targetId: 'echo_sister_city',
      targetName: 'Echo Sister City',
      distanceTiles: 16,
      cargo: { meal: 2 },
      cargoSummary: 'Relief Meals or Medicine',
      payloadReady: false,
      payloadMissingReason: 'Need Meals, Medicine, or 6 Raw Food for supply drop',
    };
  }

  const trooper = getWave37AssaultColonistReadOnly(state);
  return {
    targetId: 'frontier_raider_camp',
    targetName: 'Frontier Raider Outpost',
    distanceTiles: 20,
    colonist: trooper,
    cargoSummary: trooper ? `${trooper.colonistName} + 12 kg combat gear` : '1 Ready Colonist + gear',
    payloadReady: Boolean(trooper),
    payloadMissingReason: trooper ? null : 'No ready colonist available for Rapid Assault',
  };
}

/**
 * Pure zero-mutation view-model builder for the Trade tab's
 * Orbital Trade Ships, Comms Console & Chemfuel Transport Pods panel.
 * Reads `(state as any)?.livingExpansion?.commsOrbital` safely with zero-mutation fallback.
 */
export function buildWave37OrbitalPodsViewModel(state: GameState): Wave37OrbitalPodsViewModel {
  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const campaignLocked = Boolean(state?.gameOver || state?.victory);
  const { comms, fromLiveExpansion } = readWave37CommsOrbitalReadOnly(state);
  const gridPowered = isWave37GridPoweredReadOnly(state);
  const negotiator = getWave37NegotiatorReadOnly(state);
  const colonySilver = readWave37ColonySilver(state);
  const colonyChemfuel = readWave37ResourceQty(state, 'chemfuel');

  const intactConsoles = comms.structures.filter((s) => s.id === 'comms_console' && s.hp > 0);
  const intactBeacons = comms.structures.filter((s) => s.id === 'orbital_trade_beacon' && s.hp > 0);
  const consolePowered = hasPoweredCommsConsole(comms, gridPowered);
  const poweredBeacons = getPoweredBeacons(comms, gridPowered);
  const beaconPowered = poweredBeacons.length > 0;
  const totalCommsPowerDrawW = getTotalCommsPowerDrawW(comms, gridPowered);

  const consoleStatusLabel =
    intactConsoles.length === 0
      ? `Not Built · ${COMMS_CONSOLE_POWER_W}W`
      : consolePowered
        ? `Online · ${COMMS_CONSOLE_POWER_W}W`
        : `Unpowered · ${COMMS_CONSOLE_POWER_W}W`;

  const beaconStatusLabel =
    intactBeacons.length === 0
      ? `Not Built · ${ORBITAL_TRADE_BEACON_POWER_W}W`
      : beaconPowered
        ? `Online · ${ORBITAL_TRADE_BEACON_POWER_W}W (R${ORBITAL_TRADE_BEACON_RADIUS})`
        : `Unpowered · ${ORBITAL_TRADE_BEACON_POWER_W}W`;

  const currentCommsDay = Math.max(day, Math.floor(comms.currentDay ?? day));
  const activeShipRaw =
    comms.activeShip && isShipInOrbit(comms.activeShip, currentCommsDay) ? comms.activeShip : null;

  let ship: Wave37OrbitalShipView | null = null;
  const offers: Wave37OrbitalOfferView[] = [];

  if (activeShipRaw) {
    const spec = ORBITAL_SHIP_ARCHETYPE_SPECS[activeShipRaw.archetype];
    const daysRemaining = Math.max(0, activeShipRaw.departureDay - currentCommsDay);
    const daysRemainingLabel =
      daysRemaining === 0 ? 'Departing today' : `${daysRemaining}d remaining`;
    const hailDisabledReason = campaignLocked
      ? 'Campaign ended'
      : !consolePowered
        ? `Requires powered Comms Console (${COMMS_CONSOLE_POWER_W}W)`
        : activeShipRaw.hailed
          ? 'Comms link already open'
          : null;

    ship = {
      id: activeShipRaw.id,
      name: activeShipRaw.name,
      archetype: activeShipRaw.archetype,
      archetypeLabel: spec.label,
      arrivalDay: activeShipRaw.arrivalDay,
      departureDay: activeShipRaw.departureDay,
      daysRemaining,
      daysRemainingLabel,
      silverReserve: Math.max(0, Math.floor(activeShipRaw.silverReserve)),
      hailed: Boolean(activeShipRaw.hailed),
      canHail: hailDisabledReason === null,
      hailDisabledReason,
    };

    for (const itemId of ORBITAL_ITEM_IDS) {
      const itemSpec = ORBITAL_ITEM_CATALOG[itemId];
      if (!itemSpec.archetypes.includes(activeShipRaw.archetype)) continue;
      const { buyPrice, sellPrice } = getOrbitalItemPrices(
        itemId,
        activeShipRaw.archetype,
        negotiator.social
      );
      const shipStock = Math.max(0, Math.floor(activeShipRaw.stock[itemId] ?? 0));
      const colonyOwned = readWave37ResourceQty(state, itemId);

      const baseTradeBlocker = campaignLocked
        ? 'Campaign ended'
        : !consolePowered
          ? `Requires powered Comms Console (${COMMS_CONSOLE_POWER_W}W)`
          : !beaconPowered
            ? `Requires powered Orbital Beacon (${ORBITAL_TRADE_BEACON_POWER_W}W)`
            : null;

      const buyDisabledReason =
        baseTradeBlocker ??
        (shipStock < 1
          ? 'Ship out of stock'
          : colonySilver < buyPrice
            ? `Need ${buyPrice} Silver`
            : null);

      const sellDisabledReason =
        baseTradeBlocker ??
        (colonyOwned < 1
          ? `No ${itemSpec.label} in stockpile`
          : ship.silverReserve < sellPrice
            ? 'Ship low on Silver reserve'
            : null);

      offers.push({
        itemId,
        label: itemSpec.label,
        shipStock,
        colonyOwned,
        buyPrice,
        sellPrice,
        spreadSilver: buyPrice - sellPrice,
        zeroArbitrageValid: buyPrice > sellPrice,
        canBuy: buyDisabledReason === null,
        buyDisabledReason,
        canSell: sellDisabledReason === null,
        sellDisabledReason,
      });
    }

    offers.sort(
      (a, b) =>
        Number(b.canBuy || b.canSell) - Number(a.canBuy || a.canSell) ||
        b.colonyOwned - a.colonyOwned ||
        b.shipStock - a.shipStock ||
        a.label.localeCompare(b.label)
    );
  }

  const nextShipArrivalDay = Math.max(currentCommsDay, Math.floor(comms.nextShipArrivalDay ?? currentCommsDay + 6));
  const daysUntilNextShip = Math.max(0, nextShipArrivalDay - currentCommsDay);

  const shipHeadline = ship ? `${ship.name} in Orbit` : 'No Orbital Trade Ship in Range';
  const shipSubtext = ship
    ? `${ship.archetypeLabel} · ${ship.daysRemainingLabel} · ${ship.silverReserve} Silver reserve`
    : `Next passing orbital trader expected on Day ${nextShipArrivalDay} (${daysUntilNextShip}d away).`;

  const factions: Wave37AlliedFactionView[] = comms.factions.map((f) => {
    const isAllied = f.goodwill >= ALLIED_FACTION_MIN_GOODWILL;
    const cooldownDaysLeft = Math.max(0, f.cooldownUntilDay - currentCommsDay);
    const statusLabel = !isAllied
      ? `Goodwill ${f.goodwill}/${ALLIED_FACTION_MIN_GOODWILL}`
      : cooldownDaysLeft > 0
        ? `Cooldown ${cooldownDaysLeft}d`
        : 'Allied · Ready';

    const baseReason = campaignLocked
      ? 'Campaign ended'
      : !consolePowered
        ? `Requires powered Comms Console (${COMMS_CONSOLE_POWER_W}W)`
        : !isAllied
          ? `Requires ${ALLIED_FACTION_MIN_GOODWILL}+ Goodwill`
          : cooldownDaysLeft > 0
            ? `Channel on cooldown (${cooldownDaysLeft}d)`
            : null;

    const goodwillDisabledReason = baseReason;
    const silverDisabledReason =
      baseReason ??
      (colonySilver < ALLIED_CALL_SILVER_FEE ? `Need ${ALLIED_CALL_SILVER_FEE} Silver` : null);

    return {
      id: f.id,
      name: f.name,
      goodwill: f.goodwill,
      isAllied,
      cooldownDaysLeft,
      statusLabel,
      canCallGoodwill: goodwillDisabledReason === null,
      goodwillDisabledReason,
      canCallSilver: silverDisabledReason === null,
      silverDisabledReason,
    };
  });

  const launchers = comms.structures.filter((s) => s.id === 'pod_launcher' && s.hp > 0);
  const readyLaunchers = launchers
    .filter((s) => s.hasPod)
    .sort((a, b) => b.fuelChemfuel - a.fuelChemfuel || a.uid.localeCompare(b.uid));
  const primaryLauncher = readyLaunchers[0] ?? launchers[0] ?? null;
  const primaryLauncherFuel = primaryLauncher ? Math.round(primaryLauncher.fuelChemfuel * 100) / 100 : 0;
  const maxReachableTiles = Math.floor(primaryLauncherFuel / CHEMFUEL_PER_TILE);

  const missionMeta: Array<{ kind: PodMissionKind; label: string; badge: string; summary: string }> = [
    {
      kind: 'gift_pod',
      label: 'Gift Pod',
      badge: 'Diplomacy',
      summary: 'Send real colony goods to build faction goodwill.',
    },
    {
      kind: 'emergency_supply_drop',
      label: 'Emergency Supply Drop',
      badge: 'Relief',
      summary: 'Drop packaged food and medicine to an allied sister city.',
    },
    {
      kind: 'rapid_assault_pod',
      label: 'Rapid Assault',
      badge: 'Strike',
      summary: 'Deploy 1 combat-ready colonist directly into a raid zone.',
    },
  ];

  const missions: Wave37PodMissionPresetView[] = missionMeta.map((meta) => {
    const spec = resolveWave37PodMissionSpec(state, comms, meta.kind);
    const fuelCost = calculatePodFuelCost(spec.distanceTiles);
    const payloadMassKg = calculatePodPayloadMassKg({
      cargo: spec.cargo,
      silver: spec.silver,
      colonist: spec.colonist ?? null,
    });

    const disabledReason = campaignLocked
      ? 'Campaign ended'
      : readyLaunchers.length === 0
        ? 'Requires intact Pod Launcher with mounted Transport Pod'
        : primaryLauncherFuel < fuelCost
          ? `Need ${fuelCost} Chemfuel in launcher (loaded ${primaryLauncherFuel})`
          : payloadMassKg > TRANSPORT_POD_MAX_MASS_KG
            ? `Payload ${payloadMassKg} kg exceeds ${TRANSPORT_POD_MAX_MASS_KG} kg max`
            : !spec.payloadReady
              ? spec.payloadMissingReason
              : null;

    return {
      kind: meta.kind,
      label: meta.label,
      badge: meta.badge,
      summary: meta.summary,
      targetId: spec.targetId,
      targetName: spec.targetName,
      distanceTiles: spec.distanceTiles,
      fuelCost,
      payloadMassKg,
      cargoSummary: spec.cargoSummary,
      canLaunch: disabledReason === null,
      disabledReason,
    };
  });

  const recentChronicle = (comms.chronicle ?? []).slice(-4).reverse().map((entry) => ({
    day: entry.day,
    categoryLabel: WAVE37_CHRONICLE_CATEGORY_LABELS[entry.category] ?? 'Comms',
    text: entry.text,
  }));

  return {
    day: currentCommsDay,
    campaignLocked,
    fromLiveExpansion,
    gridPowered,
    commsConsole: {
      count: intactConsoles.length,
      powered: consolePowered,
      powerW: COMMS_CONSOLE_POWER_W,
      statusLabel: consoleStatusLabel,
    },
    orbitalBeacon: {
      count: intactBeacons.length,
      powered: beaconPowered,
      powerW: ORBITAL_TRADE_BEACON_POWER_W,
      radius: ORBITAL_TRADE_BEACON_RADIUS,
      statusLabel: beaconStatusLabel,
    },
    totalCommsPowerDrawW,
    negotiatorName: negotiator.name,
    negotiatorSocial: negotiator.social,
    colonySilver,
    colonyChemfuel,
    ship,
    nextShipArrivalDay,
    daysUntilNextShip,
    shipHeadline,
    shipSubtext,
    offers,
    alliedCall: {
      goodwillCost: ALLIED_CALL_GOODWILL_COST,
      silverFee: ALLIED_CALL_SILVER_FEE,
      minGoodwill: ALLIED_FACTION_MIN_GOODWILL,
      factions,
    },
    transportPods: {
      chemfuelPerTile: CHEMFUEL_PER_TILE,
      maxFuel: POD_LAUNCHER_MAX_FUEL,
      maxRangeTiles: POD_LAUNCHER_MAX_RANGE_TILES,
      maxMassKg: TRANSPORT_POD_MAX_MASS_KG,
      launcherCount: launchers.length,
      readyLauncherCount: readyLaunchers.length,
      primaryLauncherUid: primaryLauncher?.uid ?? null,
      primaryLauncherFuel,
      maxReachableTiles,
      missions,
    },
    recentChronicle,
  };
}

function writeWave37CommsOrbitalState(state: GameState, nextComms: CommsOrbitalPodsState): void {
  const host = state as { livingExpansion?: Record<string, unknown> };
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.commsOrbital = nextComms;
}

export function hailWave37OrbitalShipAction(state: GameState): Wave37OrbitalActionResult {
  const { comms } = readWave37CommsOrbitalReadOnly(state);
  const gridPowered = isWave37GridPoweredReadOnly(state);
  const negotiator = getWave37NegotiatorReadOnly(state);
  const res = hailOrbitalShip(comms, {
    gridPowered,
    negotiatorName: negotiator.name,
    negotiatorSocial: negotiator.social,
  });
  if (!res.ok) {
    return { ok: false, message: res.reason ?? 'Unable to hail orbital ship.' };
  }
  writeWave37CommsOrbitalState(state, res.state);
  return {
    ok: true,
    message: `Opened orbital comms channel with ${res.ship?.name ?? 'passing trade ship'}.`,
  };
}

export function executeWave37OrbitalTradeAction(
  state: GameState,
  side: 'buy' | 'sell',
  itemId: OrbitalItemId,
  qty = 1
): Wave37OrbitalActionResult {
  const { comms } = readWave37CommsOrbitalReadOnly(state);
  const gridPowered = isWave37GridPoweredReadOnly(state);
  const negotiator = getWave37NegotiatorReadOnly(state);
  const beacons = getPoweredBeacons(comms, gridPowered);
  const anchor = beacons[0];
  const tiles: StockpileTile[] = anchor
    ? [
        {
          id: 'beacon_depot',
          x: anchor.x,
          y: anchor.y,
          silver: readWave37ColonySilver(state),
          items: { [itemId]: readWave37ResourceQty(state, itemId) },
        },
      ]
    : [];

  const res = executeOrbitalTrade(comms, {
    side,
    itemId,
    qty,
    tiles,
    gridPowered,
    negotiatorSocial: negotiator.social,
  });

  if (!res.ok) {
    return { ok: false, message: res.reason ?? 'Orbital trade could not be completed.' };
  }

  writeWave37CommsOrbitalState(state, res.state);
  const updatedTile = res.tiles[0];
  if (updatedTile && state.resources) {
    state.resources.silver = updatedTile.silver;
    if (WAVE37_COLONY_RESOURCE_KEYS.includes(itemId)) {
      (state.resources as Record<string, number>)[itemId] = Math.max(
        0,
        Math.floor(updatedTile.items[itemId] ?? 0)
      );
    }
  }
  const itemLabel = ORBITAL_ITEM_CATALOG[itemId].label;
  const totalSilver = res.receipt?.totalSilver ?? 0;
  return {
    ok: true,
    message:
      side === 'buy'
        ? `Purchased ${qty} ${itemLabel} for ${totalSilver} Silver via orbital drop-pod.`
        : `Sold ${qty} ${itemLabel} for ${totalSilver} Silver via orbital drop-pod.`,
  };
}

export function callWave37AlliedFactionAction(
  state: GameState,
  factionId: string,
  purpose: AlliedCallPurpose,
  paymentMethod: AlliedPaymentMethod
): Wave37OrbitalActionResult {
  const { comms } = readWave37CommsOrbitalReadOnly(state);
  const gridPowered = isWave37GridPoweredReadOnly(state);
  const negotiator = getWave37NegotiatorReadOnly(state);
  const res = callAlliedFaction(comms, {
    factionId,
    purpose,
    paymentMethod,
    gridPowered,
    colonySilver: readWave37ColonySilver(state),
    negotiatorName: negotiator.name,
  });

  if (!res.ok) {
    return { ok: false, message: res.reason ?? 'Unable to contact allied faction.' };
  }

  writeWave37CommsOrbitalState(state, res.state);
  if (state.resources) {
    state.resources.silver = res.colonySilver;
  }
  const factionName = comms.factions.find((f) => f.id === factionId)?.name ?? 'Allied Faction';
  const feeLabel =
    paymentMethod === 'goodwill'
      ? `${ALLIED_CALL_GOODWILL_COST} Goodwill`
      : `${ALLIED_CALL_SILVER_FEE} Silver`;
  return {
    ok: true,
    message: `Called ${factionName} (${feeLabel}, ETA Day ${res.receipt?.etaDay ?? comms.currentDay + 2}).`,
  };
}

export function launchWave37TransportPodAction(
  state: GameState,
  kind: PodMissionKind
): Wave37OrbitalActionResult {
  const { comms } = readWave37CommsOrbitalReadOnly(state);
  const readyLaunchers = comms.structures
    .filter((s) => s.id === 'pod_launcher' && s.hp > 0 && s.hasPod)
    .sort((a, b) => b.fuelChemfuel - a.fuelChemfuel || a.uid.localeCompare(b.uid));
  const launcher = readyLaunchers[0];
  if (!launcher) {
    return {
      ok: false,
      message: 'Requires an intact Pod Launcher with a mounted Transport Pod.',
    };
  }

  const spec = resolveWave37PodMissionSpec(state, comms, kind);
  if (!spec.payloadReady) {
    return {
      ok: false,
      message: spec.payloadMissingReason ?? 'Payload requirements are not met.',
    };
  }

  const res = launchTransportPod(comms, {
    launcherUid: launcher.uid,
    kind,
    distanceTiles: spec.distanceTiles,
    targetId: spec.targetId,
    targetName: spec.targetName,
    resources: buildWave37ColonyResourceMap(state),
    cargo: spec.cargo,
    silver: spec.silver,
    colonist: spec.colonist ?? null,
  });

  if (!res.ok) {
    return { ok: false, message: res.reason ?? 'Transport Pod launch failed.' };
  }

  writeWave37CommsOrbitalState(state, res.state);
  if (state.resources) {
    state.resources.silver = Math.max(0, Math.floor(res.resources.silver ?? 0));
    for (const key of WAVE37_COLONY_RESOURCE_KEYS) {
      if (key in state.resources || (res.resources[key] ?? 0) > 0) {
        (state.resources as Record<string, number>)[key] = Math.max(
          0,
          Math.floor(res.resources[key] ?? 0)
        );
      }
    }
  }

  const fuelSpent = res.receipt?.chemfuelSpent ?? calculatePodFuelCost(spec.distanceTiles);
  const missionTitle =
    kind === 'gift_pod'
      ? 'Gift Pod'
      : kind === 'emergency_supply_drop'
        ? 'Emergency Supply Drop'
        : 'Rapid Assault Pod';
  return {
    ok: true,
    message: `Launched ${missionTitle} to ${spec.targetName} (${fuelSpent} Chemfuel, ${calculateCargoSilverValue(spec.cargo, spec.silver ?? 0)} Silver cargo).`,
  };
}

export interface Wave37OrbitalPodsSectionProps {
  vm: Wave37OrbitalPodsViewModel;
  feedback: { ok: boolean; text: string } | null;
  onHailShip: () => void;
  onOrbitalTrade: (side: 'buy' | 'sell', itemId: OrbitalItemId) => void;
  onCallAlliedFaction: (
    factionId: string,
    purpose: AlliedCallPurpose,
    paymentMethod: AlliedPaymentMethod
  ) => void;
  onLaunchTransportPod: (kind: PodMissionKind) => void;
}

export const Wave37OrbitalPodsSection: React.FC<Wave37OrbitalPodsSectionProps> = ({
  vm,
  feedback,
  onHailShip,
  onOrbitalTrade,
  onCallAlliedFaction,
  onLaunchTransportPod,
}) => {
  const visibleOffers = vm.offers.slice(0, 6);

  return (
    <div data-testid="wave37-orbital-pods-section" className="space-y-3 pt-1">
      {feedback && (
        <div
          data-testid="wave37-orbital-feedback"
          className={`rounded-xl px-3 py-2 text-xs font-semibold border ${
            feedback.ok
              ? 'bg-[#182923] border-[#71BD88]/50 text-[#9BE3B2]'
              : 'bg-[#2A1E20] border-[#E56358]/50 text-[#F08076]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* ================================================================ */}
      {/* CARD 1: COMMS CONSOLE (200W) & ORBITAL BEACON (40W) POWER STATUS */}
      {/* ================================================================ */}
      <section
        data-testid="wave37-comms-power-card"
        className="rim-panel rounded-2xl border border-[#65B5CE]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#192A2D] border border-[#65B5CE]/45 flex items-center justify-center text-[#65B5CE] shrink-0">
              <Radio className="w-4 h-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
                Orbital Trade, Comms Console &amp; Transport Pods
              </h3>
              <p className="text-[11px] text-[#AEC0C1] rf-nums">
                Negotiator: {vm.negotiatorName} (Social {vm.negotiatorSocial}) · Comms Draw: {vm.totalCommsPowerDrawW}W
              </p>
            </div>
          </div>
          <span
            data-testid="wave37-grid-power-badge"
            className={`inline-flex items-center gap-1 self-start sm:self-auto px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 border ${
              vm.gridPowered
                ? 'bg-[#182923] border-[#71BD88]/45 text-[#9BE3B2]'
                : 'bg-[#2A1E20] border-[#E56358]/45 text-[#F08076]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" aria-hidden />
            {vm.gridPowered ? 'Grid Powered' : 'Grid Offline'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div
            data-testid="wave37-comms-console-status"
            className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#F1EDE2]">
                Comms Console ({vm.commsConsole.powerW}W)
              </div>
              <div className="text-[11px] text-[#AEC0C1]">
                Orbital hailing &amp; allied faction relay
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold self-start sm:self-auto shrink-0 ${
                vm.commsConsole.powered
                  ? 'bg-[#71BD88]/20 text-[#9BE3B2]'
                  : 'bg-[#26363B] text-[#AEC0C1]'
              }`}
            >
              {vm.commsConsole.statusLabel}
            </span>
          </div>

          <div
            data-testid="wave37-orbital-beacon-status"
            className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#F1EDE2]">
                Orbital Trade Beacon ({vm.orbitalBeacon.powerW}W)
              </div>
              <div className="text-[11px] text-[#AEC0C1]">
                Radius {vm.orbitalBeacon.radius} stockpile drop-pod coverage
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold self-start sm:self-auto shrink-0 ${
                vm.orbitalBeacon.powered
                  ? 'bg-[#65B5CE]/20 text-[#8EE1FA]'
                  : 'bg-[#26363B] text-[#AEC0C1]'
              }`}
            >
              {vm.orbitalBeacon.statusLabel}
            </span>
          </div>
        </div>
      </section>

      {/* ================================================================ */}
      {/* CARD 2: PASSING ORBITAL TRADE SHIP & ZERO-ARBITRAGE OFFERS       */}
      {/* ================================================================ */}
      <section
        data-testid="wave37-orbital-ship-card"
        className="rim-panel rounded-2xl border border-[#E8AD55]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="rim-display text-sm font-bold text-[#F1EDE2] break-words">
                {vm.shipHeadline}
              </h4>
              {vm.ship && (
                <span className="px-2 py-0.5 rounded-md bg-[#26363B] border border-[#E8AD55]/40 text-[11px] font-bold text-[#E8AD55] rf-nums">
                  {vm.ship.daysRemainingLabel}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#AEC0C1] rf-nums break-words">{vm.shipSubtext}</p>
          </div>

          {vm.ship && (
            <button
              type="button"
              data-testid="wave37-hail-orbital-btn"
              disabled={!vm.ship.canHail}
              onClick={onHailShip}
              className="min-h-[44px] px-3.5 py-2 rounded-xl rim-btn-brass text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50 disabled:text-slate-400"
            >
              <Radio className="w-4 h-4" aria-hidden />
              {vm.ship.hailed ? 'Channel Open' : 'Hail Ship'}
            </button>
          )}
        </div>

        {vm.ship && visibleOffers.length > 0 ? (
          <div className="space-y-2">
            <div className="text-[11px] text-[#AEC0C1] flex flex-wrap items-center justify-between gap-1">
              <span>Zero-arbitrage drop-pod exchange (Buy price always exceeds Sell price)</span>
              <span className="rf-nums font-semibold text-[#E8AD55]">
                Colony Silver: {vm.colonySilver}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {visibleOffers.map((offer) => (
                <div
                  key={offer.itemId}
                  data-testid={`wave37-orbital-offer-${offer.itemId}`}
                  className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 space-y-2 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                    <div className="text-xs font-bold text-[#F1EDE2] break-words">
                      {offer.label}
                    </div>
                    <div className="text-[11px] text-[#AEC0C1] rf-nums">
                      Ship: {offer.shipStock} · Owned: {offer.colonyOwned}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] rf-nums">
                    <span className="text-[#E8AD55] font-semibold">
                      Buy {offer.buyPrice} Ag
                    </span>
                    <span className="text-[#71BD88] font-semibold">
                      Sell {offer.sellPrice} Ag
                    </span>
                    <span className="text-[#9EB4B5]">Spread {offer.spreadSilver} Ag</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid={`wave37-buy-${offer.itemId}`}
                      disabled={!offer.canBuy}
                      title={offer.buyDisabledReason ?? `Buy 1 ${offer.label}`}
                      onClick={() => onOrbitalTrade('buy', offer.itemId)}
                      className="min-h-[44px] px-2.5 py-2 rounded-xl rim-btn-brass text-xs font-bold transition disabled:opacity-45 disabled:text-slate-400"
                    >
                      Buy 1 ({offer.buyPrice} Ag)
                    </button>
                    <button
                      type="button"
                      data-testid={`wave37-sell-${offer.itemId}`}
                      disabled={!offer.canSell}
                      title={offer.sellDisabledReason ?? `Sell 1 ${offer.label}`}
                      onClick={() => onOrbitalTrade('sell', offer.itemId)}
                      className="min-h-[44px] px-2.5 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#F1EDE2] transition disabled:opacity-45 disabled:text-slate-400"
                    >
                      Sell 1 (+{offer.sellPrice} Ag)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-[#151E22] border border-white/10 px-3 py-2.5 text-xs text-[#AEC0C1]">
            Power a Comms Console ({vm.commsConsole.powerW}W) and Orbital Trade Beacon (
            {vm.orbitalBeacon.powerW}W) to receive orbital drop-pod trade offers when a ship enters
            range.
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* CARD 3: CALL ALLIED FACTION (15 GOODWILL OR 60 SILVER)           */}
      {/* ================================================================ */}
      <section
        data-testid="wave37-allied-comms-card"
        className="rim-panel rounded-2xl border border-[#71BD88]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[#71BD88] shrink-0" aria-hidden />
            <div className="min-w-0">
              <h4 className="rim-display text-sm font-bold text-[#F1EDE2] break-words">
                Call Allied Factions
              </h4>
              <p className="text-[11px] text-[#AEC0C1] rf-nums">
                Summon a Trade Caravan or Military Aid ({vm.alliedCall.goodwillCost} Goodwill or{' '}
                {vm.alliedCall.silverFee} Silver escort fee · Allied at {vm.alliedCall.minGoodwill}+)
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {vm.alliedCall.factions.map((faction) => (
            <div
              key={faction.id}
              data-testid={`wave37-faction-row-${faction.id}`}
              className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#F1EDE2]">{faction.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      faction.isAllied
                        ? 'bg-[#71BD88]/20 text-[#9BE3B2]'
                        : 'bg-[#26363B] text-[#AEC0C1]'
                    }`}
                  >
                    {faction.statusLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1] rf-nums">
                  Standing: {faction.goodwill} Goodwill
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid={`wave37-call-goodwill-${faction.id}`}
                  disabled={!faction.canCallGoodwill}
                  title={faction.goodwillDisabledReason ?? `Call ${faction.name} for ${vm.alliedCall.goodwillCost} Goodwill`}
                  onClick={() => onCallAlliedFaction(faction.id, 'request_trade_caravan', 'goodwill')}
                  className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#F1EDE2] transition disabled:opacity-45 disabled:text-slate-400"
                >
                  Call (-{vm.alliedCall.goodwillCost} Goodwill)
                </button>
                <button
                  type="button"
                  data-testid={`wave37-call-silver-${faction.id}`}
                  disabled={!faction.canCallSilver}
                  title={faction.silverDisabledReason ?? `Call ${faction.name} for ${vm.alliedCall.silverFee} Silver`}
                  onClick={() => onCallAlliedFaction(faction.id, 'request_military_aid', 'silver')}
                  className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold transition disabled:opacity-45 disabled:text-slate-400"
                >
                  Call ({vm.alliedCall.silverFee} Silver)
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ================================================================ */}
      {/* CARD 4: CHEMFUEL TRANSPORT POD LAUNCH (2.25/TILE)                */}
      {/* ================================================================ */}
      <section
        data-testid="wave37-transport-pods-card"
        className="rim-panel rounded-2xl border border-[#F08076]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Flame className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden />
            <div className="min-w-0">
              <h4 className="rim-display text-sm font-bold text-[#F1EDE2] break-words">
                Chemfuel Transport Pod Launch
              </h4>
              <p className="text-[11px] text-[#AEC0C1] rf-nums">
                {vm.transportPods.chemfuelPerTile} Chemfuel/tile · Max {vm.transportPods.maxMassKg} kg or 1 Colonist · Ready Pods: {vm.transportPods.readyLauncherCount}/{vm.transportPods.launcherCount}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center self-start sm:self-auto px-2.5 py-1 rounded-lg bg-[#192A2D] border border-[#E8AD55]/40 text-[11px] font-bold text-[#E8AD55] rf-nums shrink-0">
            Tank: {vm.transportPods.primaryLauncherFuel}/{vm.transportPods.maxFuel} ({vm.transportPods.maxReachableTiles} tiles)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {vm.transportPods.missions.map((mission) => (
            <div
              key={mission.kind}
              data-testid={`wave37-pod-mission-${mission.kind}`}
              className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 flex flex-col justify-between gap-2 min-w-0"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-[#F1EDE2]">{mission.label}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#26363B] text-[10px] font-bold text-[#8EE1FA]">
                    {mission.badge}
                  </span>
                </div>
                <p className="text-[11px] text-[#AEC0C1] leading-snug">{mission.summary}</p>
                <div className="text-[11px] text-[#9EB4B5] rf-nums space-y-0.5">
                  <div>
                    Target: <strong className="text-[#F1EDE2]">{mission.targetName}</strong> ({mission.distanceTiles} tiles)
                  </div>
                  <div>
                    Fuel: <strong className="text-[#E8AD55]">{mission.fuelCost} Chemfuel</strong> · Mass: {mission.payloadMassKg} kg
                  </div>
                  <div className="break-words">Payload: {mission.cargoSummary}</div>
                </div>
              </div>

              <button
                type="button"
                data-testid={`wave37-launch-${mission.kind}`}
                disabled={!mission.canLaunch}
                title={mission.disabledReason ?? `Launch ${mission.label}`}
                onClick={() => onLaunchTransportPod(mission.kind)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold transition disabled:opacity-45 disabled:text-slate-400"
              >
                {mission.canLaunch ? `Launch ${mission.label}` : `Launch Locked`}
              </button>
            </div>
          ))}
        </div>

        {vm.recentChronicle.length > 0 && (
          <div
            data-testid="wave37-orbital-chronicle"
            className="rounded-xl bg-[#11191C] border border-white/10 p-2.5 space-y-1"
          >
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#AEC0C1]">
              Recent Comms &amp; Pod Log
            </div>
            {vm.recentChronicle.map((entry, idx) => (
              <div key={`${entry.day}-${idx}`} className="text-[11px] text-[#D7E0DF] leading-snug">
                <span className="text-[#65B5CE] font-semibold rf-nums">Day {entry.day}</span> ·{' '}
                <span className="text-[#E8AD55] font-semibold">{entry.categoryLabel}:</span>{' '}
                {entry.text}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

// ============================================================================
// WAVE 47 TRACK 3: MOBILE XENO-DECODING LAB, ALIEN ARSENAL & ANDROID ASCENSION
// ============================================================================

const WAVE47_ALIEN_COMPACT_MAX_BYTES = 1180;

const WAVE47_ALIEN_SALVAGE_LABELS: Readonly<Record<AlienSalvageId, string>> = {
  xeno_core: 'Xeno-Core Shard',
  phase_alloy: 'Phase-Alloy',
  bio_circuit: 'Bio-Circuit Matrix',
  zero_point_cell: 'Zero-Point Cell',
};

const WAVE47_ALIEN_DOMAIN_LABELS: Readonly<Record<AlienDomain, string>> = {
  weapons_armor: 'Alien Arsenal & Exo-Armor',
  xeno_android: 'Xeno-Android Ascension',
  alien_transport: 'Alien Transport',
  alien_civic: 'Alien Entertainment & Civic',
};

const WAVE47_CIV_ERA_LABELS: Readonly<Record<CivilizationEra, string>> = {
  primitive: 'Primitive Era',
  industrial: 'Industrial Era',
  spacer: 'Spacer Era',
  alien: 'Alien Ascension Era',
};

const WAVE47_CHRONICLE_KIND_LABELS: Readonly<Record<AlienChronicleKind, string>> = {
  discovery: 'Raid Vault Discovery',
  decoding_start: 'Decoding Started',
  eureka: 'Lab Eureka',
  glitch: 'Calibration Glitch',
  unlocked: 'Blueprint Decoded',
  crafted: 'Arsenal Forged',
  android: 'Android Ascension',
  transport: 'Transport Commissioned',
  civic: 'Civic Marvel Built',
};

const WAVE47_MATERIAL_LABELS: Readonly<Record<'steel' | 'silver' | 'component', string>> = {
  steel: 'Steel',
  silver: 'Silver',
  component: 'Components',
};

interface Wave47AlienCompactWrapper {
  v: number;
  d: number;
  p: Record<string, unknown> | string;
}

type Wave47AlienAugmentedState = GameState & {
  livingExpansion?: {
    alienAscension?: unknown;
    ideoligion?: {
      colonyCreed?: string;
    };
    [key: string]: unknown;
  };
  wave46AlienAscension?: unknown;
  ideoligion?: {
    colonyCreed?: string;
  };
};

export interface Wave47AlienSalvageItemView {
  id: AlienSalvageId;
  label: string;
  description: string;
  count: number;
  sellValue: number;
  ordinaryMerchantBuyAllowed: false;
  provenanceHint: string;
}

export interface Wave47RaidProvenanceView {
  raidDay: number;
  sourceFaction: string;
  artifactLabels: string[];
  chronicleLine: string;
}

export interface Wave47ActiveDecodingView {
  blueprintId: AlienBlueprintId;
  blueprintName: string;
  domain: AlienDomain;
  domainLabel: string;
  scientistName: string;
  startedDay: number;
  progressDays: number;
  durationDays: number;
  progressPct: number;
  progressText: string;
  eurekaCount: number;
  glitchCount: number;
  labPowered: boolean;
  statusLabel: string;
}

export interface Wave47AlienBlueprintView {
  id: AlienBlueprintId;
  name: string;
  domain: AlienDomain;
  domainLabel: string;
  summary: string;
  decodeDays: number;
  requiredIntellectual: number;
  status: 'locked' | 'decoding' | 'unlocked';
  statusLabel: string;
  decodeCostLabel: string;
  buildCostLabel: string;
  statsSummary: string;
  builtOrCraftedCount: number;
  canDecode: boolean;
  decodeDisabledReason: string | null;
  actionKind: 'forge' | 'build' | 'ascend';
  canProduce: boolean;
  produceDisabledReason: string | null;
}

export interface Wave47AlienDomainGroupView {
  domain: AlienDomain;
  label: string;
  unlockedCount: number;
  totalCount: number;
  blueprints: Wave47AlienBlueprintView[];
}

export interface Wave47AscendedAndroidView {
  colonistId: string;
  colonistName: string;
  ascendedDay: number;
  ideoligionStance: IdeoligionReactionStance;
  stanceBadgeLabel: string;
  moraleImpact: number;
  perksLabel: string;
}

export interface Wave47AndroidCandidateView {
  pawnId: string;
  name: string;
  intellectual: number;
  mood: number;
  alreadyAscended: boolean;
  ideoligionReaction: AndroidIdeoligionReaction;
  stanceBadgeLabel: string;
  canAscend: boolean;
  disabledReason: string | null;
}

export interface Wave47AlienLabViewModel {
  day: number;
  unlockDay: number;
  isEraUnlocked: boolean;
  fromLiveExpansion: boolean;
  civEra: CivilizationEra;
  civEraLabel: string;
  hasResearchLab: boolean;
  labPowered: boolean;
  hasMedicalOrCyberLab: boolean;
  leadScientistName: string;
  leadScientistIntellectual: number;
  colonyMaterials: ColonyMaterialPool;
  totalSalvageCount: number;
  totalRaidsDiscovered: number;
  unlockedCount: number;
  totalBlueprints: number;
  salvageVault: Wave47AlienSalvageItemView[];
  provenanceNotice: string;
  provenanceRecords: Wave47RaidProvenanceView[];
  activeDecoding: Wave47ActiveDecodingView | null;
  domains: Wave47AlienDomainGroupView[];
  androidChassisUnlocked: boolean;
  androidChassisCostLabel: string;
  colonyCreedLabel: string;
  colonyIdeoligionStance: IdeoligionReactionStance;
  colonyIdeoligionBadgeLabel: string;
  colonyIdeoligionSummary: string;
  maxAndroids: number;
  ascendedAndroids: Wave47AscendedAndroidView[];
  eligibleColonists: Wave47AndroidCandidateView[];
  modifiers: AlienAscensionModifiers;
  aiMindDigest: string;
  recentChronicle: Array<{ day: number; kindLabel: string; text: string }>;
}

export interface Wave47AlienActionResult {
  ok: boolean;
  message: string;
  missingMaterials?: MaterialCost;
  missingSalvage?: SalvageCost;
  craftedCount?: number;
  builtCount?: number;
  android?: AscendedXenoAndroid | null;
  ideoligionReaction?: AndroidIdeoligionReaction | null;
}

function sanitizeWave47PlainText(raw: string | undefined, fallback: string, maxLen = 140): string {
  const cleaned = String(raw ?? '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function formatWave47SalvageName(id: AlienSalvageId): string {
  return WAVE47_ALIEN_SALVAGE_LABELS[id] ?? ALIEN_SALVAGE_CATALOG[id]?.name ?? 'Alien Relic';
}

function formatWave47CostLabel(
  materials: Readonly<MaterialCost>,
  salvage: Readonly<SalvageCost>
): string {
  const parts: string[] = [];
  for (const sid of ALIEN_SALVAGE_IDS) {
    const qty = Math.max(0, Math.floor(salvage[sid] ?? 0));
    if (qty > 0) parts.push(`${qty} ${formatWave47SalvageName(sid)}`);
  }
  const matKeys: Array<'steel' | 'silver' | 'component'> = ['steel', 'silver', 'component'];
  for (const key of matKeys) {
    const qty = Math.max(0, Math.floor(materials[key] ?? 0));
    if (qty > 0) {
      const label = key === 'component' && qty === 1 ? 'Component' : WAVE47_MATERIAL_LABELS[key];
      parts.push(`${qty} ${label}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'No cost';
}

function findWave47Shortfall(
  haveMaterials: Readonly<ColonyMaterialPool>,
  haveSalvage: Readonly<AlienSalvagePool>,
  reqMaterials: Readonly<MaterialCost>,
  reqSalvage: Readonly<SalvageCost>
): {
  missingMaterials: MaterialCost;
  missingSalvage: SalvageCost;
  reason: string | null;
} {
  const missingMaterials: MaterialCost = {};
  const missingSalvage: SalvageCost = {};
  const labels: string[] = [];

  for (const sid of ALIEN_SALVAGE_IDS) {
    const need = Math.max(0, Math.floor(reqSalvage[sid] ?? 0));
    const have = Math.max(0, Math.floor(haveSalvage[sid] ?? 0));
    if (have < need) {
      const diff = need - have;
      missingSalvage[sid] = diff;
      labels.push(`${diff} ${formatWave47SalvageName(sid)}`);
    }
  }

  const matKeys: Array<'steel' | 'silver' | 'component'> = ['steel', 'silver', 'component'];
  for (const key of matKeys) {
    const need = Math.max(0, Math.floor(reqMaterials[key] ?? 0));
    const have = Math.max(0, Math.floor(haveMaterials[key] ?? 0));
    if (have < need) {
      const diff = need - have;
      missingMaterials[key] = diff;
      const unit = key === 'component' && diff === 1 ? 'Component' : WAVE47_MATERIAL_LABELS[key];
      labels.push(`${diff} ${unit}`);
    }
  }

  return {
    missingMaterials,
    missingSalvage,
    reason: labels.length > 0 ? `Need ${labels.join(', ')}` : null,
  };
}

function formatWave47BlueprintStats(def: AlienBlueprintDef): string {
  if (def.domain === 'weapons_armor') {
    const stats = ALIEN_EQUIPMENT_STATS[def.id as AlienEquipmentId];
    if (stats && stats.kind === 'weapon') {
      const apPct = Math.round(stats.armorPenetration * 100);
      if (stats.isRanged) {
        const burst = stats.burstCount > 1 ? ` · ${stats.burstCount}-shot burst` : ' · EMP Shock';
        return `${stats.damage} DMG · ${apPct}% AP · Range ${stats.range}${burst}`;
      }
      return `${stats.damage} Melee DMG · ${apPct}% AP · Fast Recovery`;
    }
    if (stats && stats.kind === 'armor') {
      return `${Math.round(stats.sharpArmor * 100)}% Sharp · ${Math.round(stats.bluntArmor * 100)}% Blunt · 0 Speed Penalty · +${stats.shieldRegenPerSec}/s Shield`;
    }
  }

  if (def.domain === 'xeno_android') {
    return 'Zero Bleeding · -70C to +80C Immunity · +28% Work & Combat Efficiency';
  }

  const grants = def.modifierGrants;
  if (!grants) return def.summary;
  const parts: string[] = [];
  if (grants.cleanPowerWatts) parts.push(`+${grants.cleanPowerWatts}W Clean Power`);
  if (grants.gravshipRangeBonusPct) parts.push(`+${grants.gravshipRangeBonusPct}% Gravship Range`);
  if (grants.raidSpeedBonusPct) parts.push(`+${grants.raidSpeedBonusPct}% Raid Speed`);
  if (grants.caravanSpeedBonusPct) parts.push(`+${grants.caravanSpeedBonusPct}% Caravan Speed`);
  if (grants.logisticsCapacityBonusPct) parts.push(`+${grants.logisticsCapacityBonusPct}% Logistics`);
  if (grants.recreationBonusPct) parts.push(`+${grants.recreationBonusPct}% Recreation`);
  if (grants.colonyMoodBonus) parts.push(`+${grants.colonyMoodBonus} Colony Mood`);
  if (grants.socialHarmonyBonusPct) parts.push(`+${grants.socialHarmonyBonusPct}% Social Harmony`);
  if (grants.wallSelfHealPerDayPct) parts.push(`+${grants.wallSelfHealPerDayPct}%/day Wall Self-Heal`);
  if (grants.perimeterDefenseBonusPct) parts.push(`+${grants.perimeterDefenseBonusPct}% Perimeter Defense`);
  if (grants.foodEfficiencyBonusPct) parts.push(`+${grants.foodEfficiencyBonusPct}% Food Efficiency`);
  if (grants.combatPowerBonusPct) parts.push(`+${grants.combatPowerBonusPct}% Combat Power`);
  return parts.length > 0 ? parts.join(' · ') : def.summary;
}

function formatWave47IdeoligionBadge(
  stance: IdeoligionReactionStance,
  moraleDelta: number
): string {
  const moraleText = moraleDelta >= 0 ? `+${moraleDelta} Morale` : `${moraleDelta} Morale`;
  if (stance === 'revered') {
    return `Revered · Machine/Singularity Cult (${moraleText})`;
  }
  if (stance === 'celebrated') {
    return `Celebrated · Transhumanist Order (${moraleText})`;
  }
  if (stance === 'debated') {
    return `Debated · Hearth Faith (${moraleText})`;
  }
  return `Pragmatic · Frontier Creed (${moraleText})`;
}

function decodeWave47AlienPayload(raw: unknown, fallbackDay: number): AlienTechAscensionState | null {
  if (!raw) return null;

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && 'p' in parsed && parsed.p) {
        return decodeWave47AlienPayload(parsed, fallbackDay);
      }
      return deserializeAlienTechAscension(raw);
    } catch {
      return null;
    }
  }

  if (typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  // Format 1: Compact wrapped live save `{ v, d, p }`
  if ('p' in obj && obj.p) {
    try {
      const rawPayload = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      const decoded = deserializeAlienTechAscension(rawPayload);
      if (typeof obj.d === 'number' && Number.isFinite(obj.d)) {
        decoded.day = Math.max(decoded.day, Math.floor(obj.d));
      }
      return decoded;
    } catch {
      return null;
    }
  }

  // Format 2: Unwrapped compact serialized object `{ v, s, d, sv, u, ... }`
  if (Array.isArray(obj.sv)) {
    try {
      return deserializeAlienTechAscension(JSON.stringify(obj));
    } catch {
      return null;
    }
  }

  // Format 3: Full AlienTechAscensionState object (cloned purely without mutation)
  if (obj.salvage && typeof obj.salvage === 'object' && Array.isArray(obj.unlockedTechs)) {
    const full = obj as Partial<AlienTechAscensionState>;
    const seed =
      typeof full.seed === 'number' && Number.isFinite(full.seed) ? full.seed >>> 0 : 4703;
    const day =
      typeof full.day === 'number' && Number.isFinite(full.day)
        ? Math.max(1, Math.floor(full.day))
        : fallbackDay;
    const clone = createAlienTechAscensionState(seed, day);

    for (const sid of ALIEN_SALVAGE_IDS) {
      clone.salvage[sid] = Math.max(0, Math.floor(Number(full.salvage?.[sid]) || 0));
    }
    const seenTechs = new Set<AlienBlueprintId>();
    for (const id of full.unlockedTechs ?? []) {
      if (id in ALIEN_BLUEPRINT_CATALOG && !seenTechs.has(id)) {
        seenTechs.add(id);
        clone.unlockedTechs.push(id);
      }
    }
    if (full.activeDecoding && full.activeDecoding.blueprintId in ALIEN_BLUEPRINT_CATALOG) {
      clone.activeDecoding = {
        blueprintId: full.activeDecoding.blueprintId,
        startedDay: Math.max(1, Math.floor(full.activeDecoding.startedDay || day)),
        durationDays: Math.max(1, Math.floor(full.activeDecoding.durationDays || 2)),
        progressDays: Math.max(0, Number(full.activeDecoding.progressDays) || 0),
        scientistName: sanitizeWave47PlainText(full.activeDecoding.scientistName, 'Lead Scientist', 24),
        eurekaCount: Math.max(0, Math.floor(full.activeDecoding.eurekaCount || 0)),
        glitchCount: Math.max(0, Math.floor(full.activeDecoding.glitchCount || 0)),
      };
    }
    for (const eqId of ALIEN_EQUIPMENT_IDS) {
      clone.craftedEquipment[eqId] = Math.max(0, Math.floor(Number(full.craftedEquipment?.[eqId]) || 0));
    }
    if (Array.isArray(full.androids)) {
      clone.androids = full.androids.slice(0, MAX_ANDROIDS).map((a) => ({
        colonistId: String(a.colonistId ?? 'col'),
        colonistName: sanitizeWave47PlainText(a.colonistName, 'Colonist', 24),
        ascendedDay: Math.max(1, Math.floor(a.ascendedDay || day)),
        bleedingImmunity: true,
        minSafeTempC: -70,
        maxSafeTempC: 80,
        workEfficiencyBonusPct: 28,
        combatEfficiencyBonusPct: 28,
        immuneToInfection: true,
        ideoligionStance: a.ideoligionStance ?? 'pragmatic',
        moraleImpact: Math.floor(Number(a.moraleImpact) || 0),
      }));
    }
    for (const trId of ALIEN_TRANSPORT_IDS) {
      clone.builtTransports[trId] = Math.max(0, Math.floor(Number(full.builtTransports?.[trId]) || 0));
    }
    for (const cvId of ALIEN_CIVIC_IDS) {
      clone.builtCivics[cvId] = Math.max(0, Math.floor(Number(full.builtCivics?.[cvId]) || 0));
    }
    if (Array.isArray(full.provenance)) {
      clone.provenance = full.provenance.map((p) => ({
        raidDay: Math.max(1, Math.floor(p.raidDay || day)),
        sourceFaction: sanitizeWave47PlainText(p.sourceFaction, 'Rival Stronghold', 32),
        artifacts: Array.isArray(p.artifacts)
          ? p.artifacts.filter((sid): sid is AlienSalvageId => sid in ALIEN_SALVAGE_CATALOG)
          : [],
        chronicleLine: sanitizeWave47PlainText(p.chronicleLine, '', 140),
      }));
    }
    if (Array.isArray(full.chronicle)) {
      clone.chronicle = full.chronicle.map((c) => ({
        day: Math.max(1, Math.floor(c.day || day)),
        kind: c.kind ?? 'discovery',
        text: sanitizeWave47PlainText(c.text, '', 140),
      }));
    }
    clone.totalRaidsDiscovered = Math.max(0, Math.floor(Number(full.totalRaidsDiscovered) || 0));
    clone.dryRaidStreak = Math.max(0, Math.floor(Number(full.dryRaidStreak) || 0));
    clone.totalEurekas = Math.max(0, Math.floor(Number(full.totalEurekas) || 0));
    clone.totalGlitches = Math.max(0, Math.floor(Number(full.totalGlitches) || 0));
    return clone;
  }

  return null;
}

function readWave47AlienAscensionReadOnly(state: GameState): {
  alien: AlienTechAscensionState;
  fromLiveExpansion: boolean;
} {
  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const aug = state as Wave47AlienAugmentedState | null | undefined;
  const rawCandidate = aug?.livingExpansion?.alienAscension ?? aug?.wave46AlienAscension;
  const decoded = decodeWave47AlienPayload(rawCandidate, day);
  if (decoded) {
    return { alien: decoded, fromLiveExpansion: true };
  }
  const seed = Math.max(
    1,
    Math.floor((state as { seed?: number } | null | undefined)?.seed ?? 4703)
  );
  return {
    alien: createAlienTechAscensionState(seed, day),
    fromLiveExpansion: false,
  };
}

function writeWave47AlienAscensionState(
  state: GameState,
  nextSt: AlienTechAscensionState
): Wave47AlienCompactWrapper {
  const trimmed: AlienTechAscensionState = {
    ...nextSt,
    provenance: nextSt.provenance.slice(-4).map((p) => ({
      ...p,
      sourceFaction: sanitizeWave47PlainText(p.sourceFaction, 'Rival Stronghold', 20),
      chronicleLine: sanitizeWave47PlainText(p.chronicleLine, '', 80),
    })),
    chronicle: nextSt.chronicle.slice(-4).map((c) => ({
      ...c,
      text: sanitizeWave47PlainText(c.text, '', 80),
    })),
  };

  const payloadObj = JSON.parse(serializeAlienTechAscension(trimmed)) as Record<string, unknown>;
  const wrapped: Wave47AlienCompactWrapper = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(nextSt.day)),
    p: payloadObj,
  };

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;
  if (bytes > WAVE47_ALIEN_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch)) {
    while (bytes > WAVE47_ALIEN_COMPACT_MAX_BYTES && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > WAVE47_ALIEN_COMPACT_MAX_BYTES && Array.isArray(payloadObj.pr)) {
    while (bytes > WAVE47_ALIEN_COMPACT_MAX_BYTES && payloadObj.pr.length > 0) {
      payloadObj.pr.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }

  const aug = state as Wave47AlienAugmentedState;
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.alienAscension = wrapped;
  aug.wave46AlienAscension = wrapped;
  return wrapped;
}

function readWave47ColonyMaterials(state: GameState): ColonyMaterialPool {
  const res = state?.resources as
    | { steel?: number; silver?: number; component?: number }
    | undefined;
  return {
    steel:
      typeof res?.steel === 'number' && Number.isFinite(res.steel)
        ? Math.max(0, Math.floor(res.steel))
        : 0,
    silver:
      typeof res?.silver === 'number' && Number.isFinite(res.silver)
        ? Math.max(0, Math.floor(res.silver))
        : 0,
    component:
      typeof res?.component === 'number' && Number.isFinite(res.component)
        ? Math.max(0, Math.floor(res.component))
        : 0,
  };
}

function applyWave47ColonyMaterials(state: GameState, pool: ColonyMaterialPool): void {
  if (!state.resources) return;
  state.resources.steel = Math.max(0, Math.floor(pool.steel));
  state.resources.silver = Math.max(0, Math.floor(pool.silver));
  state.resources.component = Math.max(0, Math.floor(pool.component));
}

function scanWave47ColonyFacilitiesReadOnly(state: GameState): {
  hasResearchLab: boolean;
  hasMedicalOrCyberLab: boolean;
  hasPowerGenerator: boolean;
} {
  let hasResearchLab = false;
  let hasMedicalOrCyberLab = false;
  let hasPowerGenerator = false;

  if (Array.isArray(state?.tiles)) {
    for (const row of state.tiles) {
      if (!Array.isArray(row)) continue;
      for (const tile of row) {
        const st = tile?.structure;
        if (!st || (st.hp ?? 1) <= 0 || tile.blueprint || tile.fire) continue;
        const kind = String(st.type);
        if (
          kind === 'research_bench' ||
          kind === 'multi_analyzer' ||
          kind === 'fabrication_bench'
        ) {
          hasResearchLab = true;
          hasMedicalOrCyberLab = true;
        } else if (kind === 'drug_lab' || kind === 'bed' || kind === 'hospital_bed') {
          hasMedicalOrCyberLab = true;
        }
        if (
          kind === 'solar_panel' ||
          kind === 'geothermal_generator' ||
          kind === 'wood_generator' ||
          kind === 'chemfuel_generator' ||
          kind === 'wind_turbine' ||
          kind === 'vanometric_cell'
        ) {
          hasPowerGenerator = true;
        }
      }
    }
  }

  return { hasResearchLab, hasMedicalOrCyberLab, hasPowerGenerator };
}

function getWave47LeadScientistReadOnly(state: GameState): {
  name: string;
  intellectual: number;
} {
  const alive = Array.isArray(state?.pawns)
    ? state.pawns
        .filter((p) => p && p.faction === 'colony' && !p.dead && !p.downed && !p.awayOnExpeditionId)
        .sort(
          (a, b) =>
            Math.floor(b.skills?.intellectual ?? 0) - Math.floor(a.skills?.intellectual ?? 0) ||
            String(a.id).localeCompare(String(b.id))
        )
    : [];
  const lead = alive[0];
  if (!lead) {
    return { name: 'Lead Scientist', intellectual: 0 };
  }
  return {
    name: sanitizeWave47PlainText(lead.name, 'Lead Scientist', 24),
    intellectual: Math.max(0, Math.floor(lead.skills?.intellectual ?? 0)),
  };
}

function getWave47LeadEngineerNameReadOnly(state: GameState, fallback: string): string {
  const alive = Array.isArray(state?.pawns)
    ? state.pawns
        .filter((p) => p && p.faction === 'colony' && !p.dead && !p.downed && !p.awayOnExpeditionId)
        .sort(
          (a, b) =>
            Math.floor(b.skills?.construction ?? 0) - Math.floor(a.skills?.construction ?? 0) ||
            String(a.id).localeCompare(String(b.id))
        )
    : [];
  return sanitizeWave47PlainText(alive[0]?.name, fallback, 24);
}

function readWave47ColonyCreedReadOnly(state: GameState): string | undefined {
  const aug = state as Wave47AlienAugmentedState | null | undefined;
  return aug?.livingExpansion?.ideoligion?.colonyCreed ?? aug?.ideoligion?.colonyCreed;
}

/**
 * Pure zero-mutation view-model builder for the Research tab's
 * Mobile Xeno-Decoding Lab, Alien Arsenal & Xeno-Android Ascension panel.
 * Reads passively from `state.livingExpansion?.alienAscension` (or `wave46AlienAscension`)
 * and deserializes compact or full payloads directly via `alienTechAscension`.
 */
export function buildWave47AlienLabViewModel(state: GameState): Wave47AlienLabViewModel {
  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const campaignLocked = Boolean(state?.gameOver || state?.victory);
  const { alien, fromLiveExpansion } = readWave47AlienAscensionReadOnly(state);
  const materials = readWave47ColonyMaterials(state);
  const facilities = scanWave47ColonyFacilitiesReadOnly(state);
  const leadScientist = getWave47LeadScientistReadOnly(state);
  const colonyCreed = readWave47ColonyCreedReadOnly(state);

  const modifiers = getAlienAscensionModifiers(alien, 'spacer');
  const labPowered =
    isWave37GridPoweredReadOnly(state) ||
    facilities.hasPowerGenerator ||
    modifiers.cleanPowerWatts > 0;
  const isEraUnlocked = day >= MIN_RAID_DISCOVERY_DAY;

  const totalSalvageCount = ALIEN_SALVAGE_IDS.reduce(
    (sum, sid) => sum + Math.max(0, Math.floor(alien.salvage[sid] ?? 0)),
    0
  );

  const salvageVault: Wave47AlienSalvageItemView[] = ALIEN_SALVAGE_IDS.map((sid) => {
    const spec = ALIEN_SALVAGE_CATALOG[sid];
    return {
      id: sid,
      label: formatWave47SalvageName(sid),
      description: spec.description,
      count: Math.max(0, Math.floor(alien.salvage[sid] ?? 0)),
      sellValue: spec.sellValue,
      ordinaryMerchantBuyAllowed: false,
      provenanceHint: 'Offensive Raid Vault Only',
    };
  });

  const provenanceRecords: Wave47RaidProvenanceView[] = alien.provenance
    .slice(-4)
    .reverse()
    .map((record) => ({
      raidDay: Math.max(1, Math.floor(record.raidDay)),
      sourceFaction: sanitizeWave47PlainText(record.sourceFaction, 'Rival Stronghold', 32),
      artifactLabels: record.artifacts.map((sid) => formatWave47SalvageName(sid)),
      chronicleLine: sanitizeWave47PlainText(
        record.chronicleLine,
        `Recovered alien salvage from a rival crash vault on Day ${record.raidDay}.`,
        160
      ),
    }));

  const provenanceNotice =
    'Recovered strictly from Offensive Raid Crash Journeys against rival vaults (Day 10+) — ordinary frontier merchants never sell alien artifacts.';

  const activeDecoding: Wave47ActiveDecodingView | null = alien.activeDecoding
    ? (() => {
        const active = alien.activeDecoding;
        const def = ALIEN_BLUEPRINT_CATALOG[active.blueprintId];
        const duration = Math.max(1, active.durationDays);
        const progress = Math.max(0, Math.min(duration, active.progressDays));
        const pct = Math.min(100, Math.round((progress / duration) * 100));
        return {
          blueprintId: active.blueprintId,
          blueprintName: def.name,
          domain: def.domain,
          domainLabel: WAVE47_ALIEN_DOMAIN_LABELS[def.domain],
          scientistName: sanitizeWave47PlainText(active.scientistName, 'Lead Scientist', 24),
          startedDay: active.startedDay,
          progressDays: progress,
          durationDays: duration,
          progressPct: pct,
          progressText: `${progress.toFixed(1)} / ${duration}d (${pct}%)`,
          eurekaCount: active.eurekaCount,
          glitchCount: active.glitchCount,
          labPowered,
          statusLabel: !facilities.hasResearchLab
            ? 'Paused · Build Research Lab'
            : !labPowered
              ? 'Paused · Lab Unpowered'
              : 'Reverse-Engineering Active',
        };
      })()
    : null;

  const unlockedSet = new Set<AlienBlueprintId>(alien.unlockedTechs);

  const domains: Wave47AlienDomainGroupView[] = ALIEN_DOMAINS.map((domain) => {
    const domainIds = ALIEN_BLUEPRINT_IDS.filter(
      (id) => ALIEN_BLUEPRINT_CATALOG[id].domain === domain
    );
    const blueprints: Wave47AlienBlueprintView[] = domainIds.map((id) => {
      const def = ALIEN_BLUEPRINT_CATALOG[id];
      const isUnlocked = unlockedSet.has(id);
      const isDecoding = activeDecoding?.blueprintId === id;
      const status: 'locked' | 'decoding' | 'unlocked' = isUnlocked
        ? 'unlocked'
        : isDecoding
          ? 'decoding'
          : 'locked';

      const decodeShortfall = findWave47Shortfall(
        materials,
        alien.salvage,
        def.decodeMaterials,
        def.decodeSalvage
      );

      let decodeDisabledReason: string | null = null;
      if (campaignLocked) {
        decodeDisabledReason = 'Campaign has ended.';
      } else if (isUnlocked) {
        decodeDisabledReason = 'Already decoded.';
      } else if (isDecoding) {
        decodeDisabledReason = 'Currently decoding in lab.';
      } else if (activeDecoding !== null) {
        decodeDisabledReason = `Lab busy decoding ${activeDecoding.blueprintName}.`;
      } else if (!isEraUnlocked) {
        decodeDisabledReason = `Unlocks on Day ${MIN_RAID_DISCOVERY_DAY} after Offensive Raid discovery.`;
      } else if (!facilities.hasResearchLab) {
        decodeDisabledReason = 'Build a Research Bench, Multi-Analyzer, or Fabrication Bench first.';
      } else if (leadScientist.intellectual < def.requiredIntellectual) {
        decodeDisabledReason = `Needs Scientist Intellectual ${def.requiredIntellectual} (best: ${leadScientist.intellectual}).`;
      } else if (decodeShortfall.reason) {
        decodeDisabledReason = decodeShortfall.reason;
      }

      const buildShortfall = findWave47Shortfall(
        materials,
        alien.salvage,
        def.buildMaterials,
        def.buildSalvage
      );

      const actionKind: 'forge' | 'build' | 'ascend' =
        domain === 'weapons_armor'
          ? 'forge'
          : domain === 'xeno_android'
            ? 'ascend'
            : 'build';

      let produceDisabledReason: string | null = null;
      if (campaignLocked) {
        produceDisabledReason = 'Campaign has ended.';
      } else if (!isUnlocked) {
        produceDisabledReason = `Decode ${def.name} first.`;
      } else if (buildShortfall.reason) {
        produceDisabledReason = buildShortfall.reason;
      }

      const builtOrCraftedCount =
        domain === 'weapons_armor'
          ? Math.max(0, Math.floor(alien.craftedEquipment[id as AlienEquipmentId] ?? 0))
          : domain === 'xeno_android'
            ? alien.androids.length
            : domain === 'alien_transport'
              ? Math.max(0, Math.floor(alien.builtTransports[id as AlienTransportId] ?? 0))
              : Math.max(0, Math.floor(alien.builtCivics[id as AlienCivicId] ?? 0));

      return {
        id,
        name: def.name,
        domain,
        domainLabel: WAVE47_ALIEN_DOMAIN_LABELS[domain],
        summary: def.summary,
        decodeDays: def.decodeDays,
        requiredIntellectual: def.requiredIntellectual,
        status,
        statusLabel:
          status === 'unlocked'
            ? 'Decoded'
            : status === 'decoding'
              ? 'Decoding'
              : `Locked · ${def.decodeDays}d`,
        decodeCostLabel: formatWave47CostLabel(def.decodeMaterials, def.decodeSalvage),
        buildCostLabel: formatWave47CostLabel(def.buildMaterials, def.buildSalvage),
        statsSummary: formatWave47BlueprintStats(def),
        builtOrCraftedCount,
        canDecode: decodeDisabledReason === null,
        decodeDisabledReason,
        actionKind,
        canProduce: actionKind !== 'ascend' && produceDisabledReason === null,
        produceDisabledReason,
      };
    });

    return {
      domain,
      label: WAVE47_ALIEN_DOMAIN_LABELS[domain],
      unlockedCount: blueprints.filter((bp) => bp.status === 'unlocked').length,
      totalCount: blueprints.length,
      blueprints,
    };
  });

  // Xeno-Android Ascension Roster & Ideoligion Reaction
  const androidChassisDef = ALIEN_BLUEPRINT_CATALOG.xeno_android_chassis;
  const androidChassisUnlocked = unlockedSet.has('xeno_android_chassis');
  const androidChassisCostLabel = formatWave47CostLabel(
    androidChassisDef.buildMaterials,
    androidChassisDef.buildSalvage
  );
  const androidShortfall = findWave47Shortfall(
    materials,
    alien.salvage,
    androidChassisDef.buildMaterials,
    androidChassisDef.buildSalvage
  );

  const colonyPreviewReaction = evaluateAndroidIdeoligionReaction(colonyCreed, 'Colonist');
  const colonyIdeoligionBadgeLabel = formatWave47IdeoligionBadge(
    colonyPreviewReaction.stance,
    colonyPreviewReaction.colonyMoraleDelta
  );
  const colonyIdeoligionSummary =
    colonyPreviewReaction.stance === 'revered'
      ? 'Machine & Singularity Cult reveres Xeno-Android ascension as sacred perfection (+14 morale, -5 tension), unlike Traditional Hearth Faith debates.'
      : colonyPreviewReaction.stance === 'debated'
        ? 'Traditional Hearth Faith sparks solemn moral debate over Xeno-Android bodies (-8 morale, +18 tension), unlike Machine/Singularity Cult reverence.'
        : colonyPreviewReaction.stance === 'celebrated'
          ? 'Transhumanist Order celebrates synthetic ascension (+10 morale), whereas Hearth Faith colonies debate its ethics.'
          : 'Frontier Pragmatism greets ascension calmly (+3 morale); Machine/Singularity Cult reveres it (+14) while Hearth Faith debates it (-8).';

  const ascendedIds = new Set(alien.androids.map((a) => a.colonistId));
  const ascendedAndroids: Wave47AscendedAndroidView[] = alien.androids.map((a) => ({
    colonistId: a.colonistId,
    colonistName: sanitizeWave47PlainText(a.colonistName, 'Colonist', 24),
    ascendedDay: a.ascendedDay,
    ideoligionStance: a.ideoligionStance,
    stanceBadgeLabel: formatWave47IdeoligionBadge(a.ideoligionStance, a.moraleImpact),
    moraleImpact: a.moraleImpact,
    perksLabel: 'Zero Bleeding · -70C to +80C · +28% Work & Combat',
  }));

  const livingColonists = Array.isArray(state?.pawns)
    ? state.pawns
        .filter((p) => p && p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId)
        .sort((a, b) => String(a.name ?? a.id).localeCompare(String(b.name ?? b.id)))
    : [];

  const eligibleColonists: Wave47AndroidCandidateView[] = livingColonists.map((pawn) => {
    const cleanName = sanitizeWave47PlainText(pawn.name, 'Colonist', 24);
    const alreadyAscended = ascendedIds.has(pawn.id);
    const reaction = evaluateAndroidIdeoligionReaction(colonyCreed, cleanName);
    const stanceBadgeLabel = formatWave47IdeoligionBadge(
      reaction.stance,
      reaction.colonyMoraleDelta
    );

    let disabledReason: string | null = null;
    if (campaignLocked) {
      disabledReason = 'Campaign has ended.';
    } else if (alreadyAscended) {
      disabledReason = 'Already inhabits a Xeno-Android chassis.';
    } else if (!androidChassisUnlocked) {
      disabledReason = 'Decode Xeno-Android Chassis in the lab first.';
    } else if (!facilities.hasMedicalOrCyberLab) {
      disabledReason = 'Requires a built Cybernetics, Research, Drug Lab, or Medical Bed.';
    } else if (alien.androids.length >= MAX_ANDROIDS) {
      disabledReason = `Maximum ${MAX_ANDROIDS} Xeno-Androids reached.`;
    } else if (androidShortfall.reason) {
      disabledReason = androidShortfall.reason;
    }

    return {
      pawnId: pawn.id,
      name: cleanName,
      intellectual: Math.max(0, Math.floor(pawn.skills?.intellectual ?? 0)),
      mood: Math.max(0, Math.min(100, Math.round(pawn.mood ?? 70))),
      alreadyAscended,
      ideoligionReaction: reaction,
      stanceBadgeLabel,
      canAscend: disabledReason === null,
      disabledReason,
    };
  });

  const recentChronicle = alien.chronicle
    .slice(-4)
    .reverse()
    .map((entry) => ({
      day: Math.max(1, Math.floor(entry.day)),
      kindLabel: WAVE47_CHRONICLE_KIND_LABELS[entry.kind] ?? 'Xeno Lab Log',
      text: sanitizeWave47PlainText(entry.text, 'Xeno-Decoding Lab activity logged.', 160),
    }));

  return {
    day,
    unlockDay: MIN_RAID_DISCOVERY_DAY,
    isEraUnlocked,
    fromLiveExpansion,
    civEra: modifiers.civEra,
    civEraLabel: WAVE47_CIV_ERA_LABELS[modifiers.civEra],
    hasResearchLab: facilities.hasResearchLab,
    labPowered,
    hasMedicalOrCyberLab: facilities.hasMedicalOrCyberLab,
    leadScientistName: leadScientist.name,
    leadScientistIntellectual: leadScientist.intellectual,
    colonyMaterials: materials,
    totalSalvageCount,
    totalRaidsDiscovered: alien.totalRaidsDiscovered,
    unlockedCount: alien.unlockedTechs.length,
    totalBlueprints: ALIEN_BLUEPRINT_IDS.length,
    salvageVault,
    provenanceNotice,
    provenanceRecords,
    activeDecoding,
    domains,
    androidChassisUnlocked,
    androidChassisCostLabel,
    colonyCreedLabel: colonyPreviewReaction.creedLabel,
    colonyIdeoligionStance: colonyPreviewReaction.stance,
    colonyIdeoligionBadgeLabel,
    colonyIdeoligionSummary,
    maxAndroids: MAX_ANDROIDS,
    ascendedAndroids,
    eligibleColonists,
    modifiers,
    aiMindDigest: sanitizeWave47PlainText(buildAlienAscensionAiMindDigest(alien), '', 200),
    recentChronicle,
  };
}

/**
 * Paid zero-freebie UI action to begin multi-day Xeno-Decoding Lab reverse-engineering.
 * Validates all gates & real colony Steel/Silver/Components + Alien Salvage before
 * performing an atomic deduction and compact persistence update.
 */
export function executeWave47StartXenoDecodingAction(
  state: GameState,
  techId: AlienBlueprintId
): Wave47AlienActionResult {
  if (state?.gameOver || state?.victory) {
    return { ok: false, message: 'Campaign has ended.' };
  }
  if (!(techId in ALIEN_BLUEPRINT_CATALOG)) {
    return { ok: false, message: 'Unknown alien blueprint requested.' };
  }

  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const { alien } = readWave47AlienAscensionReadOnly(state);
  const facilities = scanWave47ColonyFacilitiesReadOnly(state);
  const leadScientist = getWave47LeadScientistReadOnly(state);
  const materials = readWave47ColonyMaterials(state);

  const res = startXenoDecoding(alien, techId, {
    day,
    hasResearchLab: facilities.hasResearchLab,
    scientistName: leadScientist.name,
    scientistIntellectual: leadScientist.intellectual,
    materials,
  });

  if (!res.ok) {
    const def = ALIEN_BLUEPRINT_CATALOG[techId];
    const shortfall = findWave47Shortfall(
      materials,
      alien.salvage,
      def.decodeMaterials,
      def.decodeSalvage
    );
    return {
      ok: false,
      message:
        res.missingMaterials || res.missingSalvage
          ? `${shortfall.reason ?? 'Insufficient materials or alien salvage'} to decode ${def.name}.`
          : sanitizeWave47PlainText(res.reason, `Unable to start decoding ${def.name}.`, 160),
      missingMaterials: res.missingMaterials,
      missingSalvage: res.missingSalvage,
    };
  }

  applyWave47ColonyMaterials(state, materials);
  writeWave47AlienAscensionState(state, alien);
  return {
    ok: true,
    message: sanitizeWave47PlainText(
      res.chronicleLine ?? res.reason,
      `Started Xeno-Decoding for ${ALIEN_BLUEPRINT_CATALOG[techId].name}.`,
      160
    ),
  };
}

/**
 * Paid zero-freebie UI action to forge a decoded Alien Weapon or Adaptive Phase Exo-Armor.
 */
export function executeWave47ForgeAlienGearAction(
  state: GameState,
  itemId: AlienEquipmentId
): Wave47AlienActionResult {
  if (state?.gameOver || state?.victory) {
    return { ok: false, message: 'Campaign has ended.' };
  }
  if (!(ALIEN_EQUIPMENT_IDS as readonly string[]).includes(itemId)) {
    return { ok: false, message: 'Unknown alien arsenal blueprint requested.' };
  }

  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const { alien } = readWave47AlienAscensionReadOnly(state);
  const materials = readWave47ColonyMaterials(state);
  const builderName = getWave47LeadEngineerNameReadOnly(state, 'Master Armorer');

  const res = craftAlienEquipment(alien, itemId, {
    day,
    materials,
    builderName,
  });

  if (!res.ok) {
    const def = ALIEN_BLUEPRINT_CATALOG[itemId];
    const shortfall = findWave47Shortfall(
      materials,
      alien.salvage,
      def.buildMaterials,
      def.buildSalvage
    );
    return {
      ok: false,
      message:
        res.missingMaterials || res.missingSalvage
          ? `${shortfall.reason ?? 'Insufficient materials or alien salvage'} to forge ${def.name}.`
          : sanitizeWave47PlainText(res.reason, `Unable to forge ${def.name}.`, 160),
      missingMaterials: res.missingMaterials,
      missingSalvage: res.missingSalvage,
    };
  }

  applyWave47ColonyMaterials(state, materials);
  writeWave47AlienAscensionState(state, alien);
  return {
    ok: true,
    message: sanitizeWave47PlainText(
      res.chronicleLine ?? res.reason,
      `Forged ${ALIEN_BLUEPRINT_CATALOG[itemId].name}.`,
      160
    ),
    craftedCount: alien.craftedEquipment[itemId],
  };
}

/**
 * Paid zero-freebie UI action to ascend an eligible living colonist into a Xeno-Android Chassis
 * with Ideoligion cultural reaction, bleeding/infection immunity, and +28% efficiency.
 */
export function executeWave47AscendAndroidAction(
  state: GameState,
  pawnId: string
): Wave47AlienActionResult {
  if (state?.gameOver || state?.victory) {
    return {
      ok: false,
      message: 'Campaign has ended.',
      android: null,
      ideoligionReaction: null,
    };
  }

  const pawn = Array.isArray(state?.pawns)
    ? state.pawns.find(
        (p) => p && p.id === pawnId && p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
      )
    : undefined;
  if (!pawn) {
    return {
      ok: false,
      message: 'Selected colonist is not available at the settlement for Xeno-Android Ascension.',
      android: null,
      ideoligionReaction: null,
    };
  }

  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const { alien } = readWave47AlienAscensionReadOnly(state);
  const facilities = scanWave47ColonyFacilitiesReadOnly(state);
  const materials = readWave47ColonyMaterials(state);
  const colonyCreed = readWave47ColonyCreedReadOnly(state);

  const res = ascendColonistToAndroid(alien, {
    colonistId: pawn.id,
    colonistName: pawn.name,
    day,
    hasMedicalOrCyberLab: facilities.hasMedicalOrCyberLab,
    materials,
    colonyCreed,
  });

  if (!res.ok || !res.android) {
    const def = ALIEN_BLUEPRINT_CATALOG.xeno_android_chassis;
    const shortfall = findWave47Shortfall(
      materials,
      alien.salvage,
      def.buildMaterials,
      def.buildSalvage
    );
    return {
      ok: false,
      message:
        res.missingMaterials || res.missingSalvage
          ? `${shortfall.reason ?? 'Insufficient materials or alien salvage'} for Xeno-Android Ascension.`
          : sanitizeWave47PlainText(res.reason, 'Unable to perform Xeno-Android Ascension.', 160),
      missingMaterials: res.missingMaterials,
      missingSalvage: res.missingSalvage,
      android: null,
      ideoligionReaction: null,
    };
  }

  applyWave47ColonyMaterials(state, materials);
  pawn.bleeding = 0;
  pawn.illness = null;
  pawn.hasBionic = true;
  pawn.epithet = 'Xeno-Android';
  if (res.ideoligionReaction) {
    const moodDelta = Math.max(-10, Math.min(12, res.ideoligionReaction.colonyMoraleDelta));
    for (const p of state.pawns ?? []) {
      if (p && p.faction === 'colony' && !p.dead) {
        p.mood = Math.max(15, Math.min(100, (p.mood ?? 70) + moodDelta));
      }
    }
  }
  writeWave47AlienAscensionState(state, alien);

  return {
    ok: true,
    message: sanitizeWave47PlainText(
      res.chronicleLine ?? res.reason,
      `${res.android.colonistName} ascended into a Xeno-Android chassis.`,
      200
    ),
    android: res.android,
    ideoligionReaction: res.ideoligionReaction,
  };
}

/**
 * Paid zero-freebie UI action to build a decoded Alien Transport or Alien Civic Marvel.
 */
export function executeWave47BuildAlienStructureAction(
  state: GameState,
  structureId: AlienTransportId | AlienCivicId
): Wave47AlienActionResult {
  if (state?.gameOver || state?.victory) {
    return { ok: false, message: 'Campaign has ended.' };
  }

  const isTransport = (ALIEN_TRANSPORT_IDS as readonly string[]).includes(structureId);
  const isCivic = (ALIEN_CIVIC_IDS as readonly string[]).includes(structureId);
  if (!isTransport && !isCivic) {
    return { ok: false, message: 'Unknown alien structure blueprint requested.' };
  }

  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const { alien } = readWave47AlienAscensionReadOnly(state);
  const materials = readWave47ColonyMaterials(state);
  const builderName = getWave47LeadEngineerNameReadOnly(
    state,
    isTransport ? 'Chief Engineer' : 'Master Architect'
  );

  const res = isTransport
    ? constructAlienTransport(alien, structureId as AlienTransportId, {
        day,
        materials,
        builderName,
      })
    : constructAlienCivicMarvel(alien, structureId as AlienCivicId, {
        day,
        materials,
        builderName,
      });

  if (!res.ok) {
    const def = ALIEN_BLUEPRINT_CATALOG[structureId];
    const shortfall = findWave47Shortfall(
      materials,
      alien.salvage,
      def.buildMaterials,
      def.buildSalvage
    );
    return {
      ok: false,
      message:
        res.missingMaterials || res.missingSalvage
          ? `${shortfall.reason ?? 'Insufficient materials or alien salvage'} to build ${def.name}.`
          : sanitizeWave47PlainText(res.reason, `Unable to build ${def.name}.`, 160),
      missingMaterials: res.missingMaterials,
      missingSalvage: res.missingSalvage,
    };
  }

  applyWave47ColonyMaterials(state, materials);
  writeWave47AlienAscensionState(state, alien);
  const builtCount = isTransport
    ? alien.builtTransports[structureId as AlienTransportId]
    : alien.builtCivics[structureId as AlienCivicId];

  return {
    ok: true,
    message: sanitizeWave47PlainText(
      res.chronicleLine ?? res.reason,
      `Constructed ${ALIEN_BLUEPRINT_CATALOG[structureId].name}.`,
      160
    ),
    builtCount,
  };
}

export interface Wave47AlienLabSectionProps {
  vm: Wave47AlienLabViewModel;
  feedback: { ok: boolean; text: string } | null;
  onStartDecoding: (techId: AlienBlueprintId) => void;
  onForgeGear: (itemId: AlienEquipmentId) => void;
  onAscendAndroid: (pawnId: string) => void;
  onBuildStructure: (structureId: AlienTransportId | AlienCivicId) => void;
}

export const Wave47AlienLabSection: React.FC<Wave47AlienLabSectionProps> = ({
  vm,
  feedback,
  onStartDecoding,
  onForgeGear,
  onAscendAndroid,
  onBuildStructure,
}) => {
  const stanceBadgeClasses = (stance: IdeoligionReactionStance): string => {
    if (stance === 'revered') {
      return 'bg-[#152B2B] border-[#5CE1E6]/55 text-[#8EEFF2]';
    }
    if (stance === 'celebrated') {
      return 'bg-[#182536] border-[#65B5CE]/55 text-[#9EE3FA]';
    }
    if (stance === 'debated') {
      return 'bg-[#2E2119] border-[#F1A543]/55 text-[#F5BE6B]';
    }
    return 'bg-[#1D2A2E] border-[#AEC0C1]/35 text-[#D7E0DF]';
  };

  return (
    <div data-testid="wave47-alien-lab-panel" className="space-y-3 pt-1 min-w-0">
      {feedback && (
        <div
          data-testid="wave47-alien-lab-feedback"
          className={`rounded-xl px-3 py-2 text-xs font-semibold border break-words ${
            feedback.ok
              ? 'bg-[#182923] border-[#71BD88]/50 text-[#9BE3B2]'
              : 'bg-[#2A1E20] border-[#E56358]/50 text-[#F08076]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* ================================================================ */}
      {/* CARD 1: ALIEN SALVAGE VAULT & OFFENSIVE RAID PROVENANCE          */}
      {/* ================================================================ */}
      <section
        data-testid="wave47-salvage-vault-card"
        className="rim-panel rounded-2xl border border-[#5CE1E6]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#16272B] border border-[#5CE1E6]/45 flex items-center justify-center text-[#5CE1E6] shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
                Alien Salvage Vault
              </h3>
              <p className="text-[11px] text-[#AEC0C1] break-words">
                {vm.provenanceNotice}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-[#1A2632] border border-[#A799D6]/45 text-[11px] font-bold text-[#C9BEF0]">
              {vm.civEraLabel}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#16272B] border border-[#5CE1E6]/45 text-[11px] font-bold text-[#8EEFF2] rf-nums">
              {vm.totalSalvageCount} Relics
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">
          {vm.salvageVault.map((artifact) => (
            <div
              key={artifact.id}
              data-testid={`wave47-salvage-${artifact.id}`}
              className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 flex flex-col justify-between gap-1.5 min-w-0"
            >
              <div className="flex items-start justify-between gap-1.5 min-w-0">
                <span className="text-xs font-bold text-[#F1EDE2] leading-tight break-words">
                  {artifact.label}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-xs font-extrabold rf-nums shrink-0 ${
                    artifact.count > 0
                      ? 'bg-[#5CE1E6]/20 text-[#8EEFF2] border border-[#5CE1E6]/40'
                      : 'bg-[#26363B] text-[#9EB4B5]'
                  }`}
                >
                  {artifact.count}
                </span>
              </div>
              <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                {artifact.description}
              </p>
              <div className="text-[10px] font-semibold text-[#E8AD55] break-words">
                {artifact.provenanceHint} · Not sold by merchants
              </div>
            </div>
          ))}
        </div>

        <div
          data-testid="wave47-raid-provenance"
          className="rounded-xl bg-[#11191C] border border-[#5CE1E6]/20 p-2.5 space-y-1.5 min-w-0"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#8EEFF2]">
              Offensive Raid Crash Journey Provenance
            </span>
            <span className="text-[11px] text-[#AEC0C1] rf-nums">
              {vm.totalRaidsDiscovered} Vault Breach{vm.totalRaidsDiscovered === 1 ? '' : 'es'} Logged
            </span>
          </div>
          {vm.provenanceRecords.length > 0 ? (
            <div className="space-y-1">
              {vm.provenanceRecords.map((rec, idx) => (
                <div
                  key={`${rec.raidDay}-${rec.sourceFaction}-${idx}`}
                  className="text-[11px] text-[#D7E0DF] leading-snug break-words"
                >
                  <span className="text-[#5CE1E6] font-semibold rf-nums">Day {rec.raidDay}</span> ·{' '}
                  <span className="text-[#E8AD55] font-semibold">{rec.sourceFaction}</span>:{' '}
                  {rec.chronicleLine}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
              {vm.isEraUnlocked
                ? 'No rival vaults breached yet. Launch victorious Offensive Raids against rival strongholds to uncover scorched Alien Crash Journey relics. Ordinary merchants never carry alien salvage.'
                : `Offensive Raid Crash Journey discoveries unlock on Day ${vm.unlockDay} (currently Day ${vm.day}). Ordinary merchants never carry alien salvage.`}
            </p>
          )}
        </div>
      </section>

      {/* ================================================================ */}
      {/* CARD 2: XENO-DECODING LAB (ACTIVE PROGRESS + 4 ALIEN DOMAINS)    */}
      {/* ================================================================ */}
      <section
        data-testid="wave47-xeno-decoding-card"
        className="rim-panel rounded-2xl border border-[#A799D6]/40 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#272238] border border-[#A799D6]/50 flex items-center justify-center text-[#C9BEF0] shrink-0">
              <Cpu className="w-4 h-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
                Xeno-Decoding Lab
              </h3>
              <p className="text-[11px] text-[#AEC0C1] rf-nums break-words">
                Lead Scientist: {vm.leadScientistName} (Int {vm.leadScientistIntellectual}) ·{' '}
                {vm.unlockedCount}/{vm.totalBlueprints} Decoded · Reserves: {vm.colonyMaterials.steel} Steel,{' '}
                {vm.colonyMaterials.silver} Silver, {vm.colonyMaterials.component} Comp
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 self-start sm:self-auto px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 border ${
              vm.hasResearchLab && vm.labPowered
                ? 'bg-[#182923] border-[#71BD88]/45 text-[#9BE3B2]'
                : vm.hasResearchLab
                  ? 'bg-[#2E2419] border-[#F1A543]/45 text-[#F5BE6B]'
                  : 'bg-[#2A1E20] border-[#E56358]/45 text-[#F08076]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" aria-hidden />
            {vm.hasResearchLab
              ? vm.labPowered
                ? 'Lab Online'
                : 'Lab Unpowered'
              : 'Build Research Bench'}
          </span>
        </div>

        {/* Active Reverse-Engineering Progress Bar */}
        <div
          data-testid="wave47-active-decoding-banner"
          className="rounded-xl bg-[#151E22] border border-[#A799D6]/35 p-3 space-y-2 min-w-0"
        >
          {vm.activeDecoding ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[#F1EDE2] break-words">
                      Decoding: {vm.activeDecoding.blueprintName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#272238] border border-[#A799D6]/45 text-[10px] font-bold text-[#C9BEF0]">
                      {vm.activeDecoding.domainLabel}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#AEC0C1] rf-nums break-words">
                    {vm.activeDecoding.scientistName} · {vm.activeDecoding.statusLabel} · Eurekas:{' '}
                    {vm.activeDecoding.eurekaCount} · Glitches: {vm.activeDecoding.glitchCount}
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#C9BEF0] rf-nums shrink-0">
                  {vm.activeDecoding.progressText}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#11191C] border border-[#A799D6]/30 overflow-hidden">
                <div
                  data-testid="wave47-active-decoding-bar"
                  className="h-full rounded-full bg-gradient-to-r from-[#5CE1E6] to-[#A799D6] transition-all"
                  style={{ width: `${vm.activeDecoding.progressPct}%` }}
                />
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="text-xs font-semibold text-[#D7E0DF] break-words">
                  Reverse-Engineering Bench Idle — Select a blueprint below to commit salvage and begin decoding.
                </span>
                <span className="text-[11px] font-bold text-[#9EB4B5] rf-nums shrink-0">0%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#11191C] border border-white/10 overflow-hidden">
                <div
                  data-testid="wave47-active-decoding-bar"
                  className="h-full rounded-full bg-[#A799D6]/40"
                  style={{ width: '0%' }}
                />
              </div>
            </>
          )}
        </div>

        {/* 4 Alien Domains */}
        <div className="space-y-3 min-w-0">
          {vm.domains.map((group) => (
            <div
              key={group.domain}
              data-testid={`wave47-domain-${group.domain}`}
              className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-2 min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <h4 className="rim-display text-xs sm:text-sm font-bold text-[#F1EDE2] break-words">
                  {group.label}
                </h4>
                <span className="text-[11px] font-bold text-[#8EEFF2] rf-nums shrink-0">
                  {group.unlockedCount}/{group.totalCount} Decoded
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                {group.blueprints.map((bp) => (
                  <div
                    key={bp.id}
                    data-testid={`wave47-blueprint-${bp.id}`}
                    className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 min-w-0 ${
                      bp.status === 'unlocked'
                        ? 'bg-[#172821] border-[#71BD88]/45'
                        : bp.status === 'decoding'
                          ? 'bg-[#221F30] border-[#A799D6]/60'
                          : 'bg-[#151E22] border-white/10'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-start justify-between gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-[#F1EDE2] break-words">
                          {bp.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            bp.status === 'unlocked'
                              ? 'bg-[#71BD88]/20 text-[#9BE3B2]'
                              : bp.status === 'decoding'
                                ? 'bg-[#A799D6]/25 text-[#C9BEF0]'
                                : 'bg-[#26363B] text-[#AEC0C1]'
                          }`}
                        >
                          {bp.statusLabel}
                        </span>
                      </div>

                      <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                        {bp.summary}
                      </p>

                      <div className="rounded-lg bg-[#11191C] border border-white/10 px-2 py-1 text-[11px] font-semibold text-[#8EEFF2] break-words">
                        {bp.statsSummary}
                      </div>

                      <div className="text-[11px] text-[#D7E0DF] rf-nums break-words">
                        {bp.status === 'unlocked' ? (
                          <>
                            <span className="text-[#E8AD55] font-semibold">
                              {bp.actionKind === 'forge'
                                ? 'Forge Cost:'
                                : bp.actionKind === 'ascend'
                                  ? 'Ascension Cost:'
                                  : 'Build Cost:'}
                            </span>{' '}
                            {bp.buildCostLabel}
                            {bp.builtOrCraftedCount > 0 && (
                              <span className="ml-1.5 text-[#9BE3B2] font-bold">
                                · Built: {bp.builtOrCraftedCount}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="text-[#C9BEF0] font-semibold">
                              Decode ({bp.decodeDays}d · Int {bp.requiredIntellectual}):
                            </span>{' '}
                            {bp.decodeCostLabel}
                          </>
                        )}
                      </div>

                      {bp.status !== 'unlocked' && bp.decodeDisabledReason && (
                        <div className="text-[10px] text-[#F1A543] break-words">
                          {bp.decodeDisabledReason}
                        </div>
                      )}
                      {bp.status === 'unlocked' &&
                        bp.actionKind !== 'ascend' &&
                        bp.produceDisabledReason && (
                          <div className="text-[10px] text-[#F1A543] break-words">
                            {bp.produceDisabledReason}
                          </div>
                        )}
                    </div>

                    {bp.status !== 'unlocked' ? (
                      <button
                        type="button"
                        data-testid={`wave47-decode-btn-${bp.id}`}
                        disabled={!bp.canDecode}
                        title={bp.decodeDisabledReason ?? `Decode ${bp.name}`}
                        onClick={() => onStartDecoding(bp.id)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold transition disabled:opacity-45 disabled:text-slate-400"
                      >
                        {bp.status === 'decoding'
                          ? 'Decoding In Progress'
                          : bp.canDecode
                            ? `Decode ${bp.name} (${bp.decodeDays}d)`
                            : 'Decode Locked'}
                      </button>
                    ) : bp.actionKind === 'forge' ? (
                      <button
                        type="button"
                        data-testid={`wave47-forge-btn-${bp.id}`}
                        disabled={!bp.canProduce}
                        title={bp.produceDisabledReason ?? `Forge ${bp.name}`}
                        onClick={() => onForgeGear(bp.id as AlienEquipmentId)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold transition disabled:opacity-45 disabled:text-slate-400"
                      >
                        {bp.canProduce ? `Forge ${bp.name}` : 'Forge Locked'}
                      </button>
                    ) : bp.actionKind === 'build' ? (
                      <button
                        type="button"
                        data-testid={`wave47-build-btn-${bp.id}`}
                        disabled={!bp.canProduce}
                        title={bp.produceDisabledReason ?? `Build ${bp.name}`}
                        onClick={() =>
                          onBuildStructure(bp.id as AlienTransportId | AlienCivicId)
                        }
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#F1EDE2] transition disabled:opacity-45 disabled:text-slate-400"
                      >
                        {bp.canProduce ? `Build ${bp.name}` : 'Build Locked'}
                      </button>
                    ) : (
                      <div className="rounded-xl bg-[#182923] border border-[#71BD88]/45 px-3 py-2 text-center text-xs font-bold text-[#9BE3B2]">
                        Decoded · Ascend Colonists Below
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ================================================================ */}
      {/* CARD 3: XENO-ANDROID ASCENSION ROSTER & IDEOLIGION REACTION      */}
      {/* ================================================================ */}
      <section
        data-testid="wave47-android-roster-card"
        className="rim-panel rounded-2xl border border-[#71BD88]/35 p-3.5 space-y-3 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#182923] border border-[#71BD88]/45 flex items-center justify-center text-[#9BE3B2] shrink-0">
              <Bot className="w-4 h-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
                Xeno-Android Ascension Roster
              </h3>
              <p className="text-[11px] text-[#AEC0C1] rf-nums break-words">
                Active Androids: {vm.ascendedAndroids.length}/{vm.maxAndroids} · Cost:{' '}
                {vm.androidChassisCostLabel}
              </p>
            </div>
          </div>

          <span
            data-testid="wave47-ideoligion-reaction-badge"
            className={`inline-flex items-center self-start sm:self-auto px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 ${stanceBadgeClasses(vm.colonyIdeoligionStance)}`}
          >
            {vm.colonyIdeoligionBadgeLabel}
          </span>
        </div>

        <p className="text-[11px] text-[#D7E0DF] leading-snug rounded-xl bg-[#151E22] border border-white/10 px-3 py-2 break-words">
          {vm.colonyIdeoligionSummary}
        </p>

        {vm.ascendedAndroids.length > 0 && (
          <div
            data-testid="wave47-ascended-androids-list"
            className="space-y-1.5 min-w-0"
          >
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#9BE3B2]">
              Ascended Xeno-Androids
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
              {vm.ascendedAndroids.map((android) => (
                <div
                  key={android.colonistId}
                  className="rounded-xl bg-[#172821] border border-[#71BD88]/40 p-2.5 space-y-1 min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[#F1EDE2]">
                      {android.colonistName}
                    </span>
                    <span className="text-[10px] font-bold text-[#9BE3B2] rf-nums">
                      Ascended Day {android.ascendedDay}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8EEFF2]">{android.perksLabel}</div>
                  <span
                    className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold border ${stanceBadgeClasses(android.ideoligionStance)}`}
                  >
                    {android.stanceBadgeLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2 min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#AEC0C1]">
            Eligible Colonists
          </div>
          {vm.eligibleColonists.length === 0 ? (
            <div className="rounded-xl bg-[#151E22] border border-white/10 px-3 py-2.5 text-xs text-[#AEC0C1]">
              No eligible living colonists are currently at the settlement.
            </div>
          ) : (
            vm.eligibleColonists.map((candidate) => (
              <div
                key={candidate.pawnId}
                data-testid={`wave47-android-candidate-${candidate.pawnId}`}
                className="rounded-xl bg-[#151E22] border border-white/10 p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[#F1EDE2]">{candidate.name}</span>
                    <span className="text-[11px] text-[#AEC0C1] rf-nums">
                      Int {candidate.intellectual} · Mood {candidate.mood}%
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold border ${stanceBadgeClasses(candidate.ideoligionReaction.stance)}`}
                    >
                      {candidate.stanceBadgeLabel}
                    </span>
                    {candidate.disabledReason && !candidate.alreadyAscended && (
                      <span className="text-[10px] text-[#F1A543] break-words">
                        {candidate.disabledReason}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`wave47-ascend-btn-${candidate.pawnId}`}
                  disabled={!candidate.canAscend}
                  title={candidate.disabledReason ?? `Ascend ${candidate.name} to Xeno-Android`}
                  onClick={() => onAscendAndroid(candidate.pawnId)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl rim-btn-brass text-xs font-bold shrink-0 transition disabled:opacity-45 disabled:text-slate-400"
                >
                  {candidate.alreadyAscended
                    ? 'Ascended'
                    : candidate.canAscend
                      ? 'Ascend to Xeno-Android'
                      : 'Ascend Locked'}
                </button>
              </div>
            ))
          )}
        </div>

        {vm.recentChronicle.length > 0 && (
          <div
            data-testid="wave47-alien-chronicle"
            className="rounded-xl bg-[#11191C] border border-white/10 p-2.5 space-y-1 min-w-0"
          >
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#AEC0C1]">
              Recent Xeno-Decoding &amp; Ascension Log
            </div>
            {vm.recentChronicle.map((entry, idx) => (
              <div
                key={`${entry.day}-${idx}`}
                className="text-[11px] text-[#D7E0DF] leading-snug break-words"
              >
                <span className="text-[#5CE1E6] font-semibold rf-nums">Day {entry.day}</span> ·{' '}
                <span className="text-[#E8AD55] font-semibold">{entry.kindLabel}:</span>{' '}
                {entry.text}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

// ============================================================================
// Wave 54 Track 3 — Mobile Civilization Tech & Alien Ascension Path Clarity Strip
// ============================================================================

export type Wave54TechChainStepId =
  | 'electricity'
  | 'armory'
  | 'precision_turrets'
  | 'fabrication_bionics'
  | 'starship'
  | 'alien_exoplanet';

export type Wave54TechChainNodeStatus = 'unlocked' | 'active' | 'ready' | 'locked';

export interface Wave54TechPrereqPillView {
  label: string;
  met: boolean;
}

export interface Wave54TechChainStepView {
  id: Wave54TechChainStepId;
  stepNumber: number;
  label: string;
  shortLabel: string;
  status: Wave54TechChainNodeStatus;
  statusLabel: string;
  progressPct: number;
  prerequisitePills: Wave54TechPrereqPillView[];
  etaLabel: string;
  unlockSummary: string;
  selectableTechId: TechId | null;
  canSelect: boolean;
  actionLabel: string;
  disabledReason: string | null;
}

export type Wave54AlienFacilityId =
  | 'xeno_lab'
  | 'xeno_forge'
  | 'zero_point_gen'
  | 'android_cradle'
  | 'synth_kitchen';

export interface Wave54AlienFacilityUnlockView {
  id: Wave54AlienFacilityId;
  testIdSlug: string;
  label: string;
  shortRole: string;
  powerBadge: string;
  requiredTechLabel: string;
  techUnlocked: boolean;
  builtCount: number;
  operationalCount: number;
  brokenCount: number;
  status: 'online' | 'broken' | 'ready_to_build' | 'tech_locked';
  statusLabel: string;
}

export interface Wave54TechChainClarityViewModel {
  day: number;
  worldNumber: number;
  isExoplanet: boolean;
  worldLabel: string;
  completedSteps: number;
  totalSteps: 6;
  overallProgressPct: number;
  activeResearchName: string | null;
  activeResearchProgressPct: number;
  activeResearchEtaLabel: string;
  researchRateRpPerSec: number;
  hasResearchDesk: boolean;
  gridPowered: boolean;
  solarFlare: boolean;
  nextRecommendedStepLabel: string;
  nextRecommendedActionHint: string;
  steps: Wave54TechChainStepView[];
  alienFacilities: Wave54AlienFacilityUnlockView[];
  alienFacilitiesBuiltTotal: number;
  alienFacilitiesOnlineTotal: number;
  zeroPointPowerW: number;
  zeroPointPowerLabel: string;
  decodedAlienBlueprints: number;
  totalAlienBlueprints: number;
  summaryLine: string;
}

const WAVE54_EXOPLANET_NAMES: Readonly<Record<string, string>> = Object.freeze({
  verdant_gaia: 'Verdant Gaia-IV',
  crystalline_forge: 'Crystalline Forge-IX',
  archon_relic_world: 'Archon Prime',
  crimson_frontier: 'Crimson Frontier',
});

const WAVE54_EXOPLANET_INDEX_NAMES: readonly string[] = [
  'Verdant Gaia-IV',
  'Crystalline Forge-IX',
  'Archon Prime',
  'Crimson Frontier',
];

function formatWave54CommaInt(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function hasValidWave54Grid(state: GameState | null | undefined): boolean {
  return Boolean(
    state &&
      Array.isArray(state.tiles) &&
      state.tiles.length > 0 &&
      typeof state.width === 'number' &&
      Number.isFinite(state.width) &&
      state.width > 0 &&
      typeof state.height === 'number' &&
      Number.isFinite(state.height) &&
      state.height > 0 &&
      Array.isArray(state.tiles[0]) &&
      state.tiles[0].length > 0
  );
}

function readWave54WorldStatusReadOnly(state: GameState): {
  worldNumber: number;
  isExoplanet: boolean;
  worldLabel: string;
} {
  const rec = state && typeof state === 'object' ? (state as unknown as Record<string, unknown>) : undefined;
  const le =
    rec?.livingExpansion && typeof rec.livingExpansion === 'object' && !Array.isArray(rec.livingExpansion)
      ? (rec.livingExpansion as Record<string, unknown>)
      : undefined;

  let worldNumber = 1;
  let planetName = 'Homeworld';

  const activeExo =
    le?.activeExoplanet && typeof le.activeExoplanet === 'object' && !Array.isArray(le.activeExoplanet)
      ? (le.activeExoplanet as Record<string, unknown>)
      : undefined;
  if (activeExo) {
    const num =
      typeof activeExo.worldNumber === 'number' && Number.isFinite(activeExo.worldNumber)
        ? Math.floor(activeExo.worldNumber)
        : 0;
    if (num >= 2) {
      worldNumber = Math.min(999, num);
      const rawName = typeof activeExo.name === 'string' ? activeExo.name : '';
      const rawId = typeof activeExo.id === 'string' ? activeExo.id.trim().toLowerCase() : '';
      planetName = sanitizeWave47PlainText(
        rawName || WAVE54_EXOPLANET_NAMES[rawId],
        'Exoplanet',
        26
      );
    }
  }

  if (worldNumber < 2) {
    const rawOffworld = le?.offworld ?? rec?.wave50Offworld;
    let parsedOffworld: Record<string, unknown> | null = null;
    if (typeof rawOffworld === 'string' && rawOffworld.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(rawOffworld) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsedOffworld = parsed as Record<string, unknown>;
        }
      } catch {
        parsedOffworld = null;
      }
    } else if (rawOffworld && typeof rawOffworld === 'object' && !Array.isArray(rawOffworld)) {
      const obj = rawOffworld as Record<string, unknown>;
      if ('p' in obj && obj.p !== undefined) {
        if (typeof obj.p === 'string') {
          try {
            const inner = JSON.parse(obj.p) as unknown;
            if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
              parsedOffworld = inner as Record<string, unknown>;
            }
          } catch {
            parsedOffworld = null;
          }
        } else if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
          parsedOffworld = obj.p as Record<string, unknown>;
        }
      } else {
        parsedOffworld = obj;
      }
    }

    if (parsedOffworld) {
      const rawW =
        typeof parsedOffworld.worldNumber === 'number'
          ? parsedOffworld.worldNumber
          : typeof parsedOffworld.w === 'number'
            ? parsedOffworld.w
            : 1;
      if (Number.isFinite(rawW) && Math.floor(rawW) >= 2) {
        worldNumber = Math.min(999, Math.floor(rawW));
        const rawPlanet =
          typeof parsedOffworld.currentPlanetName === 'string'
            ? parsedOffworld.currentPlanetName
            : typeof parsedOffworld.cp === 'string'
              ? parsedOffworld.cp
              : '';
        const rawCe =
          typeof parsedOffworld.ce === 'number' && WAVE54_EXOPLANET_INDEX_NAMES[parsedOffworld.ce]
            ? WAVE54_EXOPLANET_INDEX_NAMES[parsedOffworld.ce]
            : '';
        const rawExoId =
          typeof parsedOffworld.currentExoplanetId === 'string'
            ? WAVE54_EXOPLANET_NAMES[parsedOffworld.currentExoplanetId] ?? ''
            : '';
        planetName = sanitizeWave47PlainText(rawPlanet || rawExoId || rawCe, 'Exoplanet', 26);
      }
    }
  }

  const isExoplanet = worldNumber >= 2;
  const worldLabel = isExoplanet ? `Exoplanet #${worldNumber} · ${planetName}` : 'World #1 · Homeworld';
  return { worldNumber, isExoplanet, worldLabel };
}

function estimateWave54ScholarRateReadOnly(
  state: GameState,
  validGrid: boolean,
  gridPowered: boolean
): {
  hasResearchDesk: boolean;
  assignedCount: number;
  workingCount: number;
  rpPerSec: number;
} {
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  const living = pawns.filter((p) => p && p.faction === 'colony' && !p.dead);
  const hasResearchDesk = validGrid ? hasBuiltStructure(state, 'research_bench') : false;

  const researchers = living.filter(
    (p) =>
      !p.downed &&
      !p.awayOnExpeditionId &&
      Boolean(p.roles?.researcher) &&
      (p.priorities?.researcher ?? 2) > 0
  );

  const activeTech = state?.research?.activeTech;
  const unlockedMap = (state?.research?.unlocked ?? {}) as Partial<Record<TechId, boolean>>;
  const activelyResearching = validGrid
    ? researchers.filter((p) => {
        if (p.job?.type !== 'research' || !activeTech || unlockedMap[activeTech]) return false;
        const { targetX: x, targetY: y } = p.job;
        return (
          x != null &&
          y != null &&
          state.tiles[y]?.[x]?.structure?.type === 'research_bench' &&
          Math.hypot(p.x - x - 0.5, p.y - y - 0.5) <= 1.55
        );
      })
    : [];

  const perSecond = activelyResearching.reduce((sum, p) => {
    const trait = p.trait === 'Industrious' ? 1.3 : p.trait === 'Lazy' ? 0.8 : 1;
    const work =
      trait *
      (state.activeEdict === 'overtime' ? 1.25 : 1) *
      (p.hasBionic ? 1.3 : 1) *
      getPawnImpairment(p).workMult;
    const lab = getRoomAt(state, p.job.targetX!, p.job.targetY!)?.kind === 'lab' ? 1.18 : 1;
    const intel = typeof p.skills?.intellectual === 'number' ? p.skills.intellectual : 5;
    return sum + (0.26 + intel * 0.032) * work * (gridPowered ? 1.25 : 0.85) * lab;
  }, 0);

  return {
    hasResearchDesk,
    assignedCount: researchers.length,
    workingCount: activelyResearching.length,
    rpPerSec: Number(perSecond.toFixed(1)),
  };
}

/**
 * Pure zero-mutation Wave 54 ViewModel for the Civilization Tech & Alien Ascension Path strip
 * inside ResearchTradeModal. Surfaces the 6-milestone progression spine
 * (Electricity -> Armory -> Precision Turrets -> Fabrication & Bionics -> Modular Starship ->
 * Xeno-Decoding & Exoplanet Ascension), clear prerequisite pills, active research ETA,
 * and physical Alien facility build-unlock indicators in 100% plain English.
 */
export function buildWave54TechChainClarityViewModel(
  state: GameState
): Wave54TechChainClarityViewModel {
  const day =
    typeof state?.day === 'number' && Number.isFinite(state.day)
      ? Math.max(1, Math.floor(state.day))
      : 1;
  const campaignLocked = Boolean(state?.gameOver || state?.victory);
  const validGrid = hasValidWave54Grid(state);

  const unlocked = (state?.research?.unlocked ?? {}) as Partial<Record<TechId, boolean>>;
  const progress = (state?.research?.progress ?? {}) as Partial<Record<TechId, number>>;
  const rawActiveTech = state?.research?.activeTech ?? null;

  const techCostById = (id: TechId): number =>
    TECH_TREE.find((t) => t.id === id)?.cost ?? 150;
  const techPct = (id: TechId): number => {
    if (unlocked[id]) return 100;
    const cost = Math.max(1, techCostById(id));
    const cur = Math.max(0, Number(progress[id] ?? 0));
    return Math.min(100, Math.round((cur / cost) * 100));
  };

  const electricityUnlocked = Boolean(unlocked.electricity);
  const armoryUnlocked = Boolean(unlocked.armory);
  const turretsUnlocked = Boolean(unlocked.precision_turrets);
  const medicineUnlocked = Boolean(unlocked.medicine_craft);
  const starshipUnlocked = Boolean(unlocked.starship);

  const deepUnlocked = resolveWave32UnlockedDeepTechs(
    (state ?? {}) as Wave32AugmentedGameState
  );
  const fabricationUnlocked = deepUnlocked.has('fabrication');
  const bionicsUnlocked = deepUnlocked.has('bionic_surgery');
  const fabBionicsUnlocked = fabricationUnlocked && bionicsUnlocked;

  const alienVm = buildWave47AlienLabViewModel(state);
  const worldInfo = readWave54WorldStatusReadOnly(state);

  const powerSnap = validGrid
    ? getColonyPower(state)
    : { generated: 0, demand: 0, powered: false, storedWh: 0, maxWh: 0 };
  const alienGrid = validGrid
    ? getAlienPhysicalGridSummary(state)
    : {
        xenoLab: { built: 0, operational: 0, broken: 0 },
        xenoForge: { built: 0, operational: 0, broken: 0 },
        androidCradle: { built: 0, operational: 0, broken: 0 },
        synthKitchen: { built: 0, operational: 0, broken: 0 },
        zeroPointGen: { built: 0, operational: 0, broken: 0 },
        totalAlienMachinesBuilt: 0,
        totalAlienMachinesOperational: 0,
        zeroPointPowerW: 0,
        gridPowered: false,
        solarFlare: false,
      };
  const gridPowered = !alienGrid.solarFlare && powerSnap.powered;
  const scholar = estimateWave54ScholarRateReadOnly(state, validGrid, gridPowered);

  // Determine valid active standard research project
  const activeStdTechId: TechId | null = (() => {
    if (!rawActiveTech || unlocked[rawActiveTech]) return null;
    const def = TECH_TREE.find((t) => t.id === rawActiveTech);
    if (!def) return null;
    if (def.requires && !def.requires.every((req) => unlocked[req])) return null;
    return rawActiveTech;
  })();

  const formatStdTechEta = (techId: TechId, isCurrentActive: boolean): string => {
    const cost = techCostById(techId);
    const cur = Math.min(cost, Math.max(0, Math.round(Number(progress[techId] ?? 0))));
    const remaining = Math.max(0, cost - cur);
    if (!isCurrentActive) {
      return `${remaining} RP needed`;
    }
    if (scholar.rpPerSec > 0) {
      const sec = Math.max(1, Math.ceil(remaining / scholar.rpPerSec));
      return `ETA ~${formatTimer(sec)} (${scholar.rpPerSec.toFixed(1)} RP/s)`;
    }
    if (!scholar.hasResearchDesk) return 'Build Research Desk';
    if (scholar.assignedCount === 0) return 'Assign a Scholar';
    return `${remaining} RP left · Scholar Idle`;
  };

  // Build 6-step Civilization Tech & Alien Ascension Path
  const elecActive = !electricityUnlocked && activeStdTechId === 'electricity';
  const armoryActive = !armoryUnlocked && electricityUnlocked && activeStdTechId === 'armory';
  const turretsActive =
    !turretsUnlocked && electricityUnlocked && armoryUnlocked && activeStdTechId === 'precision_turrets';
  const medActiveForFab =
    !fabBionicsUnlocked && !medicineUnlocked && activeStdTechId === 'medicine_craft';
  const starshipActive =
    !starshipUnlocked && electricityUnlocked && turretsUnlocked && activeStdTechId === 'starship';

  const alienSalvageReady =
    day >= MIN_RAID_DISCOVERY_DAY &&
    (alienVm.totalSalvageCount > 0 || alienVm.unlockedCount > 0 || worldInfo.isExoplanet);
  const alienAscended =
    worldInfo.isExoplanet || (starshipUnlocked && alienVm.unlockedCount >= 3);
  const alienActive =
    !alienAscended && (alienVm.activeDecoding !== null || alienVm.unlockedCount > 0);
  const alienReady =
    !alienAscended &&
    !alienActive &&
    (starshipUnlocked || (electricityUnlocked && alienSalvageReady));

  const fabBionicsProgressPct = fabBionicsUnlocked
    ? 100
    : Math.round(
        ((Number(electricityUnlocked) +
          Number(turretsUnlocked) +
          (medicineUnlocked ? 1 : techPct('medicine_craft') / 100)) /
          3) *
          100
      );

  const alienAscensionProgressPct = alienAscended
    ? 100
    : alienVm.activeDecoding
      ? Math.max(15, Math.min(95, Math.round((alienVm.unlockedCount / Math.max(1, alienVm.totalBlueprints)) * 70 + alienVm.activeDecoding.progressPct * 0.3)))
      : Math.min(
          95,
          Math.round(
            (alienVm.unlockedCount / Math.max(1, alienVm.totalBlueprints)) * 80 +
              (starshipUnlocked ? 15 : 0)
          )
        );

  const steps: Wave54TechChainStepView[] = [
    {
      id: 'electricity',
      stepNumber: 1,
      label: 'Electricity',
      shortLabel: 'Electricity',
      status: electricityUnlocked ? 'unlocked' : elecActive ? 'active' : 'ready',
      statusLabel: electricityUnlocked ? 'Unlocked' : elecActive ? 'Researching' : 'Ready',
      progressPct: techPct('electricity'),
      prerequisitePills: [{ label: 'Research Desk', met: scholar.hasResearchDesk }],
      etaLabel: electricityUnlocked ? 'Completed' : formatStdTechEta('electricity', elecActive),
      unlockSummary:
        'Solar Panels, Batteries, Xeno-Decoding Lab, Molecular Synth-Kitchen & Zero-Point Reactor (+5,000W).',
      selectableTechId: 'electricity',
      canSelect: !electricityUnlocked && !elecActive && !campaignLocked,
      actionLabel: electricityUnlocked
        ? 'Unlocked'
        : elecActive
          ? 'Researching Now'
          : 'Select Electricity',
      disabledReason: electricityUnlocked
        ? 'Already unlocked'
        : elecActive
          ? 'Currently researching'
          : campaignLocked
            ? 'Campaign has ended'
            : null,
    },
    {
      id: 'armory',
      stepNumber: 2,
      label: 'Armory',
      shortLabel: 'Armory',
      status: armoryUnlocked
        ? 'unlocked'
        : armoryActive
          ? 'active'
          : electricityUnlocked
            ? 'ready'
            : 'locked',
      statusLabel: armoryUnlocked
        ? 'Unlocked'
        : armoryActive
          ? 'Researching'
          : electricityUnlocked
            ? 'Ready'
            : 'Locked',
      progressPct: techPct('armory'),
      prerequisitePills: [{ label: 'Electricity', met: electricityUnlocked }],
      etaLabel: armoryUnlocked
        ? 'Completed'
        : electricityUnlocked
          ? formatStdTechEta('armory', armoryActive)
          : 'Needs Electricity',
      unlockSummary:
        'Composite Vests, Precision Firearms, Xeno-Forge Foundry & Android Ascension Cradle.',
      selectableTechId: 'armory',
      canSelect: !armoryUnlocked && !armoryActive && electricityUnlocked && !campaignLocked,
      actionLabel: armoryUnlocked
        ? 'Unlocked'
        : armoryActive
          ? 'Researching Now'
          : electricityUnlocked
            ? 'Select Armory'
            : 'Needs Electricity',
      disabledReason: armoryUnlocked
        ? 'Already unlocked'
        : armoryActive
          ? 'Currently researching'
          : !electricityUnlocked
            ? 'Research Electricity first'
            : campaignLocked
              ? 'Campaign has ended'
              : null,
    },
    {
      id: 'precision_turrets',
      stepNumber: 3,
      label: 'Precision Turrets',
      shortLabel: 'Turrets',
      status: turretsUnlocked
        ? 'unlocked'
        : turretsActive
          ? 'active'
          : electricityUnlocked && armoryUnlocked
            ? 'ready'
            : 'locked',
      statusLabel: turretsUnlocked
        ? 'Unlocked'
        : turretsActive
          ? 'Researching'
          : electricityUnlocked && armoryUnlocked
            ? 'Ready'
            : 'Locked',
      progressPct: techPct('precision_turrets'),
      prerequisitePills: [
        { label: 'Electricity', met: electricityUnlocked },
        { label: 'Armory', met: armoryUnlocked },
      ],
      etaLabel: turretsUnlocked
        ? 'Completed'
        : electricityUnlocked && armoryUnlocked
          ? formatStdTechEta('precision_turrets', turretsActive)
          : 'Needs Electricity & Armory',
      unlockSummary: 'Automated Optical Auto-Turrets (150W) & Long-Range Mortar Artillery.',
      selectableTechId: 'precision_turrets',
      canSelect:
        !turretsUnlocked &&
        !turretsActive &&
        electricityUnlocked &&
        armoryUnlocked &&
        !campaignLocked,
      actionLabel: turretsUnlocked
        ? 'Unlocked'
        : turretsActive
          ? 'Researching Now'
          : electricityUnlocked && armoryUnlocked
            ? 'Select Precision Turrets'
            : 'Needs Armory',
      disabledReason: turretsUnlocked
        ? 'Already unlocked'
        : turretsActive
          ? 'Currently researching'
          : !electricityUnlocked || !armoryUnlocked
            ? 'Research Electricity & Armory first'
            : campaignLocked
              ? 'Campaign has ended'
              : null,
    },
    {
      id: 'fabrication_bionics',
      stepNumber: 4,
      label: 'Fabrication & Bionics',
      shortLabel: 'Fab & Bionics',
      status: fabBionicsUnlocked
        ? 'unlocked'
        : medActiveForFab
          ? 'active'
          : electricityUnlocked && turretsUnlocked
            ? 'ready'
            : 'locked',
      statusLabel: fabBionicsUnlocked
        ? 'Unlocked'
        : medActiveForFab
          ? 'Researching'
          : electricityUnlocked && turretsUnlocked
            ? 'Ready'
            : 'Locked',
      progressPct: fabBionicsProgressPct,
      prerequisitePills: [
        { label: 'Electricity', met: electricityUnlocked },
        { label: 'Precision Turrets', met: turretsUnlocked },
        { label: 'Field Medicine', met: medicineUnlocked || bionicsUnlocked },
      ],
      etaLabel: fabBionicsUnlocked
        ? 'Completed'
        : !medicineUnlocked
          ? formatStdTechEta('medicine_craft', medActiveForFab)
          : 'Needs Precision Turrets',
      unlockSummary:
        'Fabrication Bench, Component Assembly & Cybernetic Bionic Limb Surgery.',
      selectableTechId: !fabBionicsUnlocked && !medicineUnlocked ? 'medicine_craft' : null,
      canSelect:
        !fabBionicsUnlocked &&
        !medicineUnlocked &&
        !medActiveForFab &&
        !campaignLocked,
      actionLabel: fabBionicsUnlocked
        ? 'Unlocked'
        : medActiveForFab
          ? 'Researching Medicine'
          : !medicineUnlocked
            ? 'Select Field Medicine'
            : 'Needs Precision Turrets',
      disabledReason: fabBionicsUnlocked
        ? 'Already unlocked'
        : medActiveForFab
          ? 'Currently researching Field Medicine'
          : medicineUnlocked
            ? 'Research Precision Turrets to complete Fabrication & Bionics'
            : campaignLocked
              ? 'Campaign has ended'
              : null,
    },
    {
      id: 'starship',
      stepNumber: 5,
      label: 'Modular Starship',
      shortLabel: 'Starship',
      status: starshipUnlocked
        ? 'unlocked'
        : starshipActive
          ? 'active'
          : electricityUnlocked && turretsUnlocked
            ? 'ready'
            : 'locked',
      statusLabel: starshipUnlocked
        ? 'Unlocked'
        : starshipActive
          ? 'Researching'
          : electricityUnlocked && turretsUnlocked
            ? 'Ready'
            : 'Locked',
      progressPct: techPct('starship'),
      prerequisitePills: [
        { label: 'Electricity', met: electricityUnlocked },
        { label: 'Precision Turrets', met: turretsUnlocked },
      ],
      etaLabel: starshipUnlocked
        ? 'Completed'
        : electricityUnlocked && turretsUnlocked
          ? formatStdTechEta('starship', starshipActive)
          : 'Needs Precision Turrets',
      unlockSummary:
        'Ship Reactor, Structural Beams, Thruster Engines, AI Core & Cryptosleep Caskets.',
      selectableTechId: 'starship',
      canSelect:
        !starshipUnlocked &&
        !starshipActive &&
        electricityUnlocked &&
        turretsUnlocked &&
        !campaignLocked,
      actionLabel: starshipUnlocked
        ? 'Unlocked'
        : starshipActive
          ? 'Researching Now'
          : electricityUnlocked && turretsUnlocked
            ? 'Select Modular Starship'
            : 'Needs Precision Turrets',
      disabledReason: starshipUnlocked
        ? 'Already unlocked'
        : starshipActive
          ? 'Currently researching'
          : !electricityUnlocked || !turretsUnlocked
            ? 'Research Electricity & Precision Turrets first'
            : campaignLocked
              ? 'Campaign has ended'
              : null,
    },
    {
      id: 'alien_exoplanet',
      stepNumber: 6,
      label: 'Xeno-Decoding & Exoplanet Ascension',
      shortLabel: 'Xeno & Exoplanet',
      status: alienAscended
        ? 'unlocked'
        : alienActive
          ? 'active'
          : alienReady
            ? 'ready'
            : 'locked',
      statusLabel: worldInfo.isExoplanet
        ? `Exoplanet #${worldInfo.worldNumber}`
        : alienAscended
          ? 'Ascended'
          : alienVm.activeDecoding
            ? 'Decoding'
            : alienActive
              ? `${alienVm.unlockedCount}/${alienVm.totalBlueprints} Decoded`
              : alienReady
                ? 'Ready'
                : 'Locked',
      progressPct: alienAscensionProgressPct,
      prerequisitePills: [
        { label: 'Electricity', met: electricityUnlocked },
        { label: 'Armory', met: armoryUnlocked },
        { label: 'Modular Starship', met: starshipUnlocked },
        { label: 'Day 10+ Vault Relics', met: alienSalvageReady },
      ],
      etaLabel: worldInfo.isExoplanet
        ? `Settled ${worldInfo.worldLabel}`
        : alienVm.activeDecoding
          ? `${Math.max(0.1, alienVm.activeDecoding.durationDays - alienVm.activeDecoding.progressDays).toFixed(1)}d left (${alienVm.activeDecoding.blueprintName})`
          : alienAscended
            ? 'Ready for World #2 Launch'
            : alienVm.totalSalvageCount > 0
              ? `${alienVm.totalSalvageCount} Relics Ready to Decode`
              : `Day ${MIN_RAID_DISCOVERY_DAY}+ Raid Vault Relics`,
      unlockSummary:
        'Reverse-engineer Alien Arsenal, Zero-Point Reactors, Xeno-Androids & settle Exoplanet World #2+.',
      selectableTechId: null,
      canSelect: false,
      actionLabel: worldInfo.isExoplanet
        ? `World #${worldInfo.worldNumber} Active`
        : alienVm.activeDecoding
          ? 'Decoding Below'
          : alienReady || alienActive
            ? 'Use Xeno Lab Below'
            : 'Unlock Prerequisites',
      disabledReason: worldInfo.isExoplanet
        ? `Colony has ascended to ${worldInfo.worldLabel}`
        : 'Manage Xeno-Decoding in the Alien Lab below and Exoplanet launch in World Map',
    },
  ];

  // Physical Alien Facility Build-Unlock Indicators (5 core facilities)
  const buildFacilityRow = (
    id: Wave54AlienFacilityId,
    testIdSlug: string,
    label: string,
    shortRole: string,
    powerBadge: string,
    requiredTechLabel: string,
    techUnlocked: boolean,
    counts: { built: number; operational: number; broken: number }
  ): Wave54AlienFacilityUnlockView => {
    let status: Wave54AlienFacilityUnlockView['status'];
    let statusLabel: string;
    if (counts.operational > 0 && counts.broken > 0) {
      status = 'online';
      statusLabel = `${counts.operational}/${counts.built} Online · ${counts.broken} Broken`;
    } else if (counts.operational > 0) {
      if (id === 'zero_point_gen' && alienGrid.solarFlare) {
        status = 'broken';
        statusLabel = `${counts.built} Built · Solar Flare 0W`;
      } else if (id === 'zero_point_gen') {
        status = 'online';
        statusLabel = `${counts.operational} Online · +${formatWave54CommaInt(counts.operational * 5000)}W`;
      } else {
        status = 'online';
        statusLabel = `${counts.operational} Online`;
      }
    } else if (counts.broken > 0) {
      status = 'broken';
      statusLabel = `${counts.broken} Broken · Needs Repair`;
    } else if (techUnlocked) {
      status = 'ready_to_build';
      statusLabel = 'Build Unlocked';
    } else {
      status = 'tech_locked';
      statusLabel = `Needs ${requiredTechLabel}`;
    }

    return {
      id,
      testIdSlug,
      label,
      shortRole,
      powerBadge,
      requiredTechLabel,
      techUnlocked,
      builtCount: counts.built,
      operationalCount: counts.operational,
      brokenCount: counts.broken,
      status,
      statusLabel,
    };
  };

  const alienFacilities: Wave54AlienFacilityUnlockView[] = [
    buildFacilityRow(
      'xeno_lab',
      'xeno-lab',
      'Xeno-Decoding Lab',
      'Decodes Alien Salvage into tech blueprints',
      '-300W Grid',
      'Electricity',
      electricityUnlocked,
      alienGrid.xenoLab
    ),
    buildFacilityRow(
      'xeno_forge',
      'xeno-forge',
      'Xeno-Forge Foundry',
      'Forges Alien Weapons & Phase Exo-Armor',
      '-420W Grid',
      'Armory',
      armoryUnlocked,
      alienGrid.xenoForge
    ),
    buildFacilityRow(
      'zero_point_gen',
      'zero-point-gen',
      'Zero-Point Reactor',
      'Clean fuel-free vacuum power (+5,000W each)',
      '+5,000W Clean Power',
      'Electricity',
      electricityUnlocked,
      alienGrid.zeroPointGen
    ),
    buildFacilityRow(
      'android_cradle',
      'android-cradle',
      'Android Ascension Cradle',
      'Ascends colonists into Xeno-Androids',
      '-480W Grid',
      'Armory',
      armoryUnlocked,
      alienGrid.androidCradle
    ),
    buildFacilityRow(
      'synth_kitchen',
      'synth-kitchen',
      'Molecular Synth-Kitchen',
      'Converts 10 Raw Food into 14 Nutrient Meals',
      '-260W Grid',
      'Electricity',
      electricityUnlocked,
      alienGrid.synthKitchen
    ),
  ];

  const alienFacilitiesBuiltTotal = alienFacilities.reduce((sum, f) => sum + f.builtCount, 0);
  const alienFacilitiesOnlineTotal = alienFacilities.reduce((sum, f) => sum + f.operationalCount, 0);

  const zeroPointPowerW = alienGrid.zeroPointPowerW;
  const zeroPointPowerLabel =
    alienGrid.solarFlare && alienGrid.zeroPointGen.built > 0
      ? '0W · Solar Flare'
      : zeroPointPowerW > 0
        ? `+${formatWave54CommaInt(zeroPointPowerW)}W Clean Power`
        : '+5,000W per Reactor';

  const completedSteps = steps.filter((s) => s.status === 'unlocked').length;
  const overallProgressPct = Math.round(
    steps.reduce((sum, s) => sum + s.progressPct, 0) / steps.length
  );

  let activeResearchName: string | null = null;
  let activeResearchProgressPct = 0;
  let activeResearchEtaLabel = 'Select Next Tech Below';

  if (activeStdTechId) {
    activeResearchName = getTechName(activeStdTechId);
    activeResearchProgressPct = techPct(activeStdTechId);
    activeResearchEtaLabel = formatStdTechEta(activeStdTechId, true);
  } else if (alienVm.activeDecoding) {
    activeResearchName = `Xeno-Decoding: ${alienVm.activeDecoding.blueprintName}`;
    activeResearchProgressPct = alienVm.activeDecoding.progressPct;
    activeResearchEtaLabel = `${Math.max(0.1, alienVm.activeDecoding.durationDays - alienVm.activeDecoding.progressDays).toFixed(1)}d left (${alienVm.activeDecoding.scientistName})`;
  } else if (completedSteps === 6) {
    activeResearchEtaLabel = 'Ascension Path Complete';
  }

  const nextPendingStep = steps.find((s) => s.status !== 'unlocked') ?? steps[steps.length - 1];
  const nextRecommendedStepLabel = nextPendingStep.label;
  const nextRecommendedActionHint =
    completedSteps === 6
      ? `Colony mastered the full Ascension Path (${worldInfo.worldLabel}).`
      : nextPendingStep.canSelect
        ? `Tap "${nextPendingStep.actionLabel}" to start researching ${nextPendingStep.label}.`
        : nextPendingStep.status === 'active'
          ? `${nextPendingStep.label} is actively progressing (${nextPendingStep.etaLabel}).`
          : `Complete prerequisites for ${nextPendingStep.label} (${nextPendingStep.etaLabel}).`;

  const summaryLine = `${worldInfo.worldLabel} · Tech Path ${completedSteps}/6 (${overallProgressPct}%) · ${activeResearchName ? `${activeResearchName} (${activeResearchEtaLabel})` : activeResearchEtaLabel} · Alien Facilities ${alienFacilitiesOnlineTotal}/${alienFacilitiesBuiltTotal} Online (${zeroPointPowerLabel})`;

  return {
    day,
    worldNumber: worldInfo.worldNumber,
    isExoplanet: worldInfo.isExoplanet,
    worldLabel: worldInfo.worldLabel,
    completedSteps,
    totalSteps: 6,
    overallProgressPct,
    activeResearchName,
    activeResearchProgressPct,
    activeResearchEtaLabel,
    researchRateRpPerSec: scholar.rpPerSec,
    hasResearchDesk: scholar.hasResearchDesk,
    gridPowered,
    solarFlare: alienGrid.solarFlare,
    nextRecommendedStepLabel,
    nextRecommendedActionHint,
    steps,
    alienFacilities,
    alienFacilitiesBuiltTotal,
    alienFacilitiesOnlineTotal,
    zeroPointPowerW,
    zeroPointPowerLabel,
    decodedAlienBlueprints: alienVm.unlockedCount,
    totalAlienBlueprints: alienVm.totalBlueprints,
    summaryLine,
  };
}

export interface Wave54TechChainClaritySectionProps {
  vm: Wave54TechChainClarityViewModel;
  onSelectTech: (techId: TechId) => void;
}

export const Wave54TechChainClaritySection: React.FC<Wave54TechChainClaritySectionProps> = ({
  vm,
  onSelectTech,
}) => {
  const stepTone = (status: Wave54TechChainNodeStatus): string => {
    if (status === 'unlocked') return 'bg-[#172821] border-[#71BD88]/50';
    if (status === 'active') return 'bg-[#221F30] border-[#A799D6]/65';
    if (status === 'ready') return 'bg-[#18252C] border-[#5CE1E6]/45';
    return 'bg-[#151E22] border-white/10';
  };

  const statusPillTone = (status: Wave54TechChainNodeStatus): string => {
    if (status === 'unlocked') return 'bg-[#71BD88]/20 text-[#9BE3B2] border-[#71BD88]/45';
    if (status === 'active') return 'bg-[#A799D6]/25 text-[#C9BEF0] border-[#A799D6]/50';
    if (status === 'ready') return 'bg-[#5CE1E6]/20 text-[#8EEFF2] border-[#5CE1E6]/45';
    return 'bg-[#26363B] text-[#AEC0C1] border-white/10';
  };

  const facilityTone = (status: Wave54AlienFacilityUnlockView['status']): string => {
    if (status === 'online') return 'bg-[#172821] border-[#71BD88]/45 text-[#9BE3B2]';
    if (status === 'ready_to_build') return 'bg-[#16272B] border-[#5CE1E6]/40 text-[#8EEFF2]';
    if (status === 'broken') return 'bg-[#2E2119] border-[#F1A543]/50 text-[#F5BE6B]';
    return 'bg-[#151E22] border-white/10 text-[#AEC0C1]';
  };

  return (
    <section
      data-testid="wave54-tech-clarity-strip"
      aria-label="Civilization Tech and Alien Ascension Path"
      className="rim-panel rounded-2xl border border-[#5CE1E6]/40 p-3.5 space-y-3 min-w-0 overflow-hidden"
    >
      {/* Header Row: Mobile-First flex-col sm:flex-row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#16272B] border border-[#5CE1E6]/50 flex items-center justify-center text-[#5CE1E6] shrink-0">
            <Rocket className="w-4 h-4" aria-hidden />
          </div>
          <div className="min-w-0">
            <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
              Civilization Tech &amp; Alien Ascension Path
            </h3>
            <p className="text-[11px] text-[#AEC0C1] break-words">
              Electricity → Armory → Precision Turrets → Fabrication &amp; Bionics → Modular Starship → Xeno-Decoding &amp; Exoplanet Ascension
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto shrink-0">
          <span
            data-testid="wave54-tech-world-pill"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
              vm.isExoplanet
                ? 'bg-[#152B2B] border-[#5CE1E6]/55 text-[#8EEFF2]'
                : 'bg-[#1A2632] border-[#65B5CE]/45 text-[#BEE6F2]'
            }`}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{vm.worldLabel}</span>
          </span>
          <span
            data-testid="wave54-tech-progress-pill"
            className="px-2.5 py-1 rounded-lg bg-[#272238] border border-[#A799D6]/45 text-[11px] font-bold text-[#C9BEF0] rf-nums"
          >
            {vm.completedSteps}/{vm.totalSteps} Milestones · {vm.overallProgressPct}%
          </span>
        </div>
      </div>

      {/* Active Research ETA Strip */}
      <div
        data-testid="wave54-active-eta-banner"
        className="rounded-xl bg-[#11191C] border border-[#A799D6]/35 px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0"
      >
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#F1EDE2] break-words">
            {vm.activeResearchName ? `Active: ${vm.activeResearchName}` : `Next Milestone: ${vm.nextRecommendedStepLabel}`}
          </div>
          <div className="text-[11px] text-[#AEC0C1] break-words">
            {vm.nextRecommendedActionHint}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto shrink-0">
          <span
            data-testid="wave54-active-eta-pill"
            className="px-2.5 py-1 rounded-lg bg-[#272238] border border-[#A799D6]/50 text-[11px] font-bold text-[#C9BEF0] rf-nums"
          >
            {vm.activeResearchEtaLabel}
          </span>
          {vm.activeResearchName && (
            <span className="px-2 py-1 rounded-lg bg-[#182923] border border-[#71BD88]/45 text-[11px] font-bold text-[#9BE3B2] rf-nums">
              {vm.activeResearchProgressPct}%
            </span>
          )}
        </div>
      </div>

      {/* 6-Step Tech & Ascension Spine */}
      <div
        data-testid="wave54-tech-steps-grid"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 min-w-0"
      >
        {vm.steps.map((step) => (
          <div
            key={step.id}
            data-testid={`wave54-tech-step-${step.id.replace(/_/g, '-')}`}
            className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 min-w-0 ${stepTone(step.status)}`}
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-start justify-between gap-1.5 min-w-0">
                <span className="text-xs font-bold text-[#F1EDE2] leading-tight break-words min-w-0">
                  {step.stepNumber}. {step.label}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${statusPillTone(step.status)}`}
                >
                  {step.statusLabel}
                </span>
              </div>

              {/* Prerequisite Pills */}
              <div className="flex flex-wrap gap-1 min-w-0">
                {step.prerequisitePills.map((pill) => (
                  <span
                    key={pill.label}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold break-words ${
                      pill.met
                        ? 'bg-[#182923] border-[#71BD88]/45 text-[#9BE3B2]'
                        : 'bg-[#2E2419] border-[#F1A543]/45 text-[#F5BE6B]'
                    }`}
                  >
                    {pill.met ? (
                      <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden />
                    ) : (
                      <Lock className="w-3 h-3 shrink-0" aria-hidden />
                    )}
                    <span>{pill.label}</span>
                  </span>
                ))}
              </div>

              <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                {step.unlockSummary}
              </p>

              <div className="flex items-center justify-between gap-2 text-[10px] font-bold rf-nums">
                <span className="text-[#8EEFF2] truncate">{step.etaLabel}</span>
                <span className="text-[#D7E0DF] shrink-0">{step.progressPct}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#11191C] border border-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${step.progressPct}%`,
                    backgroundColor:
                      step.status === 'unlocked'
                        ? '#71BD88'
                        : step.status === 'active'
                          ? '#A799D6'
                          : '#5CE1E6',
                  }}
                />
              </div>
            </div>

            {step.selectableTechId && step.status !== 'unlocked' ? (
              <button
                type="button"
                data-testid={`wave54-select-step-${step.id.replace(/_/g, '-')}`}
                disabled={!step.canSelect}
                title={step.disabledReason ?? `Research ${step.label}`}
                onClick={() => {
                  if (step.selectableTechId && step.canSelect) {
                    onSelectTech(step.selectableTechId);
                  }
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold break-words transition disabled:opacity-45 disabled:text-slate-400"
              >
                {step.actionLabel}
              </button>
            ) : (
              <div className="rounded-xl bg-[#11191C]/80 border border-white/10 px-2.5 py-2 text-center text-[11px] font-bold text-[#9BE3B2] break-words">
                {step.actionLabel}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Physical Alien Facility Build-Unlock Indicators */}
      <div
        data-testid="wave54-alien-facilities-unlock-strip"
        className="rounded-xl bg-[#11191C]/85 border border-[#5CE1E6]/25 p-2.5 space-y-2 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Cpu className="w-3.5 h-3.5 text-[#5CE1E6] shrink-0" aria-hidden />
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#8EEFF2] break-words">
              Physical Alien Facilities &amp; Build Unlocks
            </span>
          </div>
          <span
            data-testid="wave54-zero-point-summary-pill"
            className="inline-flex items-center gap-1 self-start sm:self-auto px-2 py-0.5 rounded-md bg-[#16272B] border border-[#5CE1E6]/45 text-[11px] font-bold text-[#8EEFF2] rf-nums shrink-0"
          >
            <Zap className="w-3 h-3 shrink-0" aria-hidden />
            <span>Zero-Point: {vm.zeroPointPowerLabel}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 min-w-0">
          {vm.alienFacilities.map((fac) => (
            <div
              key={fac.id}
              data-testid={`wave54-alien-facility-${fac.testIdSlug}`}
              className={`rounded-xl border p-2 flex flex-col justify-between gap-1.5 min-w-0 ${facilityTone(fac.status)}`}
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold text-[#F1EDE2] leading-tight break-words">
                  {fac.label}
                </div>
                <div className="text-[10px] text-[#AEC0C1] leading-snug break-words">
                  {fac.shortRole}
                </div>
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold rf-nums">
                  <span className="text-[#8EEFF2]">{fac.powerBadge}</span>
                  <span className="text-[#D7E0DF]">Req: {fac.requiredTechLabel}</span>
                </div>
                <div className="rounded-md bg-[#11191C]/80 border border-white/10 px-1.5 py-0.5 text-[10px] font-bold text-center break-words">
                  {fac.statusLabel}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

// ============================================================================
// Wave 66 Track 2: Mobile Biotech Xenogenetics & Combat Mechanitor Lab
// ============================================================================

export const WAVE66_BIOTECH_MAX_PERSIST_BYTES = 850;

const WAVE66_BIOTECH_CORE_KEYS = new Set<string>([
  'v',
  's',
  'd',
  'st',
  'co',
  'gp',
  'xg',
  'mc',
  'ch',
]);

type StateWithWave66Biotech = GameState & {
  livingExpansion?: {
    biotechXeno?: unknown;
    [key: string]: unknown;
  };
};

export interface Wave66GeneCatalogItemVm {
  id: BiotechGeneId;
  label: string;
  polarity: 'positive' | 'negative';
  heritable: boolean;
  metabolism: number;
  metabolismLabel: string;
  complexity: number;
  effectSummary: string;
  inLibraryCount: number;
  carrierCount: number;
}

export interface Wave66BiotechColonistVm {
  id: string;
  name: string;
  xenotypeName: string;
  alive: boolean;
  causeOfDeath: string | null;
  endogeneIds: BiotechGeneId[];
  endogeneLabels: string[];
  xenogeneIds: BiotechGeneId[];
  xenogeneLabels: string[];
  allGeneIds: BiotechGeneId[];
  rawMetabolism: number;
  effectiveMetabolism: number;
  metabolismLabel: string;
  hungerRateMultiplier: number;
  hungerRatePct: number;
  genesRegrowing: boolean;
  genesRegrowingDays: number;
  lethalReExtractWarning: boolean;
  incapacitatedByComa: boolean;
  implantationComaDays: number;
  hasFireSpew: boolean;
  isMechanitor: boolean;
  mechlinkTier: number;
  bandNodesLinked: number;
  canExtract: boolean;
  extractDisabledReason: string | null;
  extractButtonLabel: string;
  canImplant: boolean;
  implantDisabledReason: string | null;
}

export interface Wave66GenepackVm {
  id: string;
  geneIds: BiotechGeneId[];
  geneLabels: string[];
  sourceColonistName: string;
  extractedDay: number;
  refrigerated: boolean;
  totalComplexity: number;
  totalMetabolism: number;
  metabolismLabel: string;
}

export interface Wave66XenogermVm {
  id: string;
  name: string;
  geneIds: BiotechGeneId[];
  geneLabels: string[];
  totalComplexity: number;
  rawMetabolism: number;
  effectiveMetabolism: number;
  metabolismLabel: string;
  hungerRateMultiplier: number;
  hungerRatePct: number;
  assembledDay: number;
  medicineCost: number;
  comaDays: number;
}

export interface Wave66MechanitorSummaryVm {
  mechanitorId: string;
  mechanitorName: string;
  alive: boolean;
  mechlinkTier: number;
  bandNodesLinked: number;
  usedBandwidth: number;
  totalBandwidth: number;
  freeBandwidth: number;
  overloaded: boolean;
  activeMechCount: number;
  totalCombatPower: number;
  bandwidthLabel: string;
}

export interface Wave66CombatMechOptionVm {
  mechType: CombatMechTypeId;
  label: string;
  roleLabel: string;
  bandwidthCost: number;
  subcoreTier: SubcoreTierId;
  subcoreLabel: string;
  subcoreStock: number;
  steelCost: number;
  componentCost: number;
  gestatorPowerW: number;
  gestationWastepacks: number;
  maxHp: number;
  dps: number;
  combatPower: number;
  ownedCount: number;
  canGestate: boolean;
  disabledReason: string | null;
}

export interface Wave66ActiveMechVm {
  id: string;
  name: string;
  mechType: CombatMechTypeId;
  typeLabel: string;
  mechanitorId: string;
  mechanitorName: string;
  bandwidthCost: number;
  hpPct: number;
  energyPct: number;
  status: CombatMechStatus;
  statusLabel: string;
  combatPower: number;
}

export interface Wave66WastepackPollutionVm {
  wastepacksStored: number;
  freezerCapacity: number;
  freezerPowered: boolean;
  freezerTempC: number;
  frozenWastepacks: number;
  unrefrigeratedWastepacks: number;
  tilePollutionPct: number;
  pollutedTileCount: number;
  colonyToxicBuildupPct: number;
  toxicFalloutActive: boolean;
  pollutionMoodPenalty: number;
  severityLabel: string;
  atomizerPowerW: number;
  atomizerWorkPerPack: number;
  canAtomize: boolean;
  atomizeDisabledReason: string | null;
}

export interface Wave66BiotechXenoViewModel {
  day: number;
  persistedPresent: boolean;
  gridPowered: boolean;
  availablePowerW: number;
  colonySteel: number;
  colonyComponents: number;
  colonyMedicine: number;
  colonySilver: number;
  mechlinks: number;
  basicSubcores: number;
  standardSubcores: number;
  highSubcores: number;
  geneCatalog: Wave66GeneCatalogItemVm[];
  metabolicScaleRangeLabel: string;
  metabolicScaleAnchors: ReadonlyArray<{
    level: number;
    label: string;
    hungerPct: number;
  }>;
  colonists: Wave66BiotechColonistVm[];
  genepacks: Wave66GenepackVm[];
  maxGenepacks: number;
  xenogerms: Wave66XenogermVm[];
  maxXenogerms: number;
  defaultAssemblePackIds: string[];
  defaultAssembleName: string;
  defaultAssembleSteelCost: number;
  defaultAssembleComponentCost: number;
  defaultAssembleMetabolism: number;
  defaultAssembleHungerPct: number;
  canAssembleDefault: boolean;
  assembleDisabledReason: string | null;
  defaultImplantColonistId: string | null;
  defaultImplantColonistName: string | null;
  defaultImplantXenogermId: string | null;
  canImplantDefault: boolean;
  implantDisabledReason: string | null;
  mechanitors: Wave66MechanitorSummaryVm[];
  primaryMechanitor: Wave66MechanitorSummaryVm | null;
  totalUsedBandwidth: number;
  totalMaxBandwidth: number;
  combatMechOptions: Wave66CombatMechOptionVm[];
  activeMechs: Wave66ActiveMechVm[];
  maxCombatMechs: number;
  totalMechCombatPower: number;
  pollution: Wave66WastepackPollutionVm;
  extractorPowerW: number;
  assemblerPowerW: number;
  atomizerPowerW: number;
  genesRegrowingDaysStandard: number;
  implantationComaDaysStandard: number;
  totalExtractions: number;
  totalExtractionFatalities: number;
  totalMechsGestated: number;
  totalWastepacksAtomized: number;
  headline: string;
  alerts: string[];
}

export interface Wave66ExtractGeneOptions {
  targetGeneId?: BiotechGeneId;
  availablePowerW?: number;
  geneBankRefrigerated?: boolean;
}

export interface Wave66ExtractGeneActionResult {
  ok: boolean;
  code: string;
  colonistId: string;
  colonistName: string;
  genepackId: string | null;
  extractedGeneLabels: string[];
  genesRegrowingDays: number;
  lethal: boolean;
  colonistDied: boolean;
  persistedBytes: number;
  summary: string;
}

export interface Wave66AssembleXenogermOptions {
  name?: string;
  geneProcessors?: number;
  availablePowerW?: number;
  workPointsProvided?: number;
}

export interface Wave66AssembleXenogermActionResult {
  ok: boolean;
  code: string;
  xenogermId: string | null;
  xenogermName: string;
  steelSpent: number;
  componentsSpent: number;
  effectiveMetabolism: number;
  hungerRateMultiplier: number;
  persistedBytes: number;
  summary: string;
}

export interface Wave66ImplantXenogermOptions {
  doctorSkill?: number;
}

export interface Wave66ImplantXenogermActionResult {
  ok: boolean;
  code: string;
  colonistId: string;
  colonistName: string;
  xenotypeName: string;
  medicineSpent: number;
  implantationComaDays: number;
  hungerRateMultiplier: number;
  persistedBytes: number;
  summary: string;
}

export interface Wave66GestateMechOptions {
  mechanitorId?: string;
  mechName?: string;
  availablePowerW?: number;
}

export interface Wave66GestateMechActionResult {
  ok: boolean;
  code: string;
  mechId: string | null;
  mechType: CombatMechTypeId;
  mechLabel: string;
  steelSpent: number;
  componentsSpent: number;
  subcoreSpent: SubcoreTierId | null;
  usedBandwidth: number;
  totalBandwidth: number;
  wastepacksGenerated: number;
  persistedBytes: number;
  summary: string;
}

export interface Wave66AtomizeWastepacksOptions {
  count?: number;
  availablePowerW?: number;
  workPointsProvided?: number;
}

export interface Wave66AtomizeWastepacksActionResult {
  ok: boolean;
  code: string;
  atomizedCount: number;
  workSpent: number;
  wastepacksRemaining: number;
  tilePollutionPct: number;
  persistedBytes: number;
  summary: string;
}

function wave66BiotechSafeNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function wave66BiotechUtf8Bytes(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function wave66BiotechDeriveSeed(state: GameState | null | undefined): number {
  const base = Math.floor(wave66BiotechSafeNum(state?.mapSeed, 6403));
  const day = Math.max(1, Math.floor(wave66BiotechSafeNum(state?.day, 1)));
  return ((base >>> 0) ^ Math.imul(day, 2654435761)) >>> 0;
}

function formatWave66Metabolism(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded} Met` : `${rounded} Met`;
}

function describeWave66GeneEffect(id: BiotechGeneId): string {
  const spec = BIOTECH_GENE_CATALOG[id];
  if (spec.incomingDamageFactorDelta < 0) return '-25% Incoming Damage';
  if (spec.incomingDamageFactorDelta > 0) return '+15% Incoming Damage';
  if (spec.moveSpeedDelta > 0) return '+0.4 Move Speed';
  if (spec.immunityGainDelta > 0) return '+30% Immunity Gain';
  if (spec.shootingSkillDelta > 0) return '+4 Shooting Skill';
  if (spec.psychicSensitivityDelta > 0) return '+40% Psychic Sensitivity';
  if (spec.unlocksFireSpew) return 'Fire Spew Ability (7t Cone)';
  if (spec.minSafeTempDeltaC < 0) return '-15°C Cold Tolerance';
  if (spec.maxSafeTempDeltaC > 0) return '+15°C Heat Tolerance';
  if (spec.negatesDarknessPenalty) return 'Negates Darkness Penalty';
  if (spec.researchXpDelta < 0) return '-25% Research XP (+2 Met)';
  if (spec.restDrainDelta > 0) return '+20% Rest Drain (+2 Met)';
  return 'Heritable Xenogene';
}

function cloneWave66BiotechState(
  src: Readonly<RimworldBiotechXenogeneticsState>
): RimworldBiotechXenogeneticsState {
  return {
    seed: src.seed,
    day: src.day,
    seq: src.seq,
    stockpile: { ...src.stockpile },
    colonists: Array.isArray(src.colonists)
      ? src.colonists.map((c) => ({
          ...c,
          endogenes: Array.isArray(c.endogenes) ? [...c.endogenes] : [],
          xenogenes: Array.isArray(c.xenogenes) ? [...c.xenogenes] : [],
        }))
      : [],
    genepacks: Array.isArray(src.genepacks)
      ? src.genepacks.map((g) => ({
          ...g,
          geneIds: Array.isArray(g.geneIds) ? [...g.geneIds] : [],
        }))
      : [],
    xenogerms: Array.isArray(src.xenogerms)
      ? src.xenogerms.map((x) => ({
          ...x,
          geneIds: Array.isArray(x.geneIds) ? [...x.geneIds] : [],
        }))
      : [],
    mechs: Array.isArray(src.mechs) ? src.mechs.map((m) => ({ ...m })) : [],
    wastepacksStored: src.wastepacksStored,
    freezerCapacity: src.freezerCapacity,
    freezerPowered: src.freezerPowered,
    freezerTempC: src.freezerTempC,
    tilePollutionPct: src.tilePollutionPct,
    pollutedTileCount: src.pollutedTileCount,
    colonyToxicBuildupPct: src.colonyToxicBuildupPct,
    toxicFalloutActive: src.toxicFalloutActive,
    pollutionMoodPenalty: src.pollutionMoodPenalty,
    chronicle: Array.isArray(src.chronicle) ? src.chronicle.map((e) => ({ ...e })) : [],
    stats: { ...src.stats },
  };
}

function isFullWave66BiotechState(obj: Record<string, unknown>): boolean {
  return (
    Boolean(obj.stockpile && typeof obj.stockpile === 'object') &&
    Array.isArray(obj.colonists) &&
    Array.isArray(obj.genepacks) &&
    Array.isArray(obj.xenogerms) &&
    Array.isArray(obj.mechs)
  );
}

function isCompactWave66BiotechObject(obj: Record<string, unknown>): boolean {
  return (
    Array.isArray(obj.st) ||
    Array.isArray(obj.co) ||
    Array.isArray(obj.gp) ||
    Array.isArray(obj.xg) ||
    Array.isArray(obj.mc)
  );
}

function readWave66BiotechXenoState(state: GameState | null | undefined): {
  biotech: RimworldBiotechXenogeneticsState;
  persistedPresent: boolean;
  rawMeta: Record<string, number | boolean>;
} {
  const safeDay = Math.max(1, Math.floor(wave66BiotechSafeNum(state?.day, 1)));
  const fallback = (): {
    biotech: RimworldBiotechXenogeneticsState;
    persistedPresent: boolean;
    rawMeta: Record<string, number | boolean>;
  } => ({
    biotech: createBiotechXenogeneticsState({
      seed: wave66BiotechDeriveSeed(state),
      day: safeDay,
      stockpile: {
        steel: Math.max(0, Math.floor(wave66BiotechSafeNum(state?.resources?.steel, 0))),
        components: Math.max(0, Math.floor(wave66BiotechSafeNum(state?.resources?.component, 0))),
        medicine: Math.max(0, Math.floor(wave66BiotechSafeNum(state?.resources?.medicine, 0))),
        silver: Math.max(0, Math.floor(wave66BiotechSafeNum(state?.resources?.silver, 0))),
        mechlinks: 0,
        basicSubcores: 0,
        standardSubcores: 0,
        highSubcores: 0,
      },
    }),
    persistedPresent: false,
    rawMeta: {},
  });

  const host = state as StateWithWave66Biotech | null | undefined;
  const candidate: unknown = host?.livingExpansion?.biotechXeno;
  if (!candidate) return fallback();

  const rawMeta: Record<string, number | boolean> = {};
  const captureMeta = (rec: Record<string, unknown>): void => {
    for (const [k, v] of Object.entries(rec)) {
      if (k === 'p' || WAVE66_BIOTECH_CORE_KEYS.has(k)) continue;
      if (typeof v === 'number' && Number.isFinite(v)) {
        rawMeta[k] = v;
      } else if (typeof v === 'boolean') {
        rawMeta[k] = v;
      }
    }
  };

  const decodeInner = (val: unknown): RimworldBiotechXenogeneticsState | null => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed.startsWith('{')) return null;
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        return decodeInner(parsed);
      } catch {
        return null;
      }
    }
    if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
    const obj = val as Record<string, unknown>;
    captureMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return decodeInner(obj.p);
    }
    if (isFullWave66BiotechState(obj)) {
      return cloneWave66BiotechState(obj as unknown as RimworldBiotechXenogeneticsState);
    }
    if (isCompactWave66BiotechObject(obj)) {
      return deserializeBiotechXenogeneticsFromSave(obj);
    }
    return null;
  };

  const decoded = decodeInner(candidate);
  if (!decoded) return fallback();
  return {
    biotech: decoded,
    persistedPresent: true,
    rawMeta,
  };
}

function readWave66ColonyPower(state: GameState | null | undefined): {
  gridPowered: boolean;
  generatedW: number;
  demandW: number;
  surplusW: number;
  availablePowerW: number;
} {
  if (!state || !hasValidWave54Grid(state)) {
    return {
      gridPowered: false,
      generatedW: 0,
      demandW: 0,
      surplusW: 0,
      availablePowerW: 0,
    };
  }
  const pwr = getColonyPower(state);
  const generatedW = Math.max(0, Math.round(wave66BiotechSafeNum(pwr.generated, 0)));
  const demandW = Math.max(0, Math.round(wave66BiotechSafeNum(pwr.demand, 0)));
  const surplusW = Math.max(0, generatedW - demandW);
  const batteryBufferW =
    pwr.powered && wave66BiotechSafeNum(pwr.storedWh, 0) > 0
      ? Math.min(800, Math.round(wave66BiotechSafeNum(pwr.storedWh, 0)))
      : 0;
  const availablePowerW = pwr.powered ? Math.max(surplusW, surplusW + batteryBufferW) : 0;
  return {
    gridPowered: Boolean(pwr.powered && availablePowerW > 0),
    generatedW,
    demandW,
    surplusW,
    availablePowerW,
  };
}

function getWave66LivingAdults(state: GameState | null | undefined): Array<{
  id: string;
  name: string;
  medical: number;
  intellectual: number;
}> {
  if (!state || !Array.isArray(state.pawns)) return [];
  return state.pawns
    .filter((p) => p && p.faction === 'colony' && !p.dead && !p.downed && !p.isYouth && !p.awayOnExpeditionId)
    .map((p) => ({
      id: String(p.id),
      name: sanitizeWave66BiotechLabel(String(p.name ?? ''), 'Settler', 20),
      medical: Math.max(0, Math.floor(wave66BiotechSafeNum(p.skills?.medical, 4))),
      intellectual: Math.max(0, Math.floor(wave66BiotechSafeNum(p.skills?.intellectual, 4))),
    }));
}

function getWave66SubcoreCount(
  biotech: Readonly<RimworldBiotechXenogeneticsState>,
  tier: SubcoreTierId
): number {
  if (tier === 'basic') return Math.max(0, Math.floor(biotech.stockpile.basicSubcores));
  if (tier === 'standard') return Math.max(0, Math.floor(biotech.stockpile.standardSubcores));
  return Math.max(0, Math.floor(biotech.stockpile.highSubcores));
}

function persistWave66BiotechCompact(
  state: GameState,
  next: Readonly<RimworldBiotechXenogeneticsState>,
  rawMeta: Record<string, number | boolean>,
  opts: {
    keepColonistId?: string;
    keepGenepackId?: string;
    keepXenogermId?: string;
    keepMechId?: string;
  } = {}
): number {
  const compact = JSON.parse(serializeBiotechXenogeneticsForSave(next)) as Record<string, unknown>;
  for (const [k, v] of Object.entries(rawMeta)) {
    if (!WAVE66_BIOTECH_CORE_KEYS.has(k)) {
      compact[k] = v;
    }
  }

  const measure = (): number => wave66BiotechUtf8Bytes(JSON.stringify(compact));
  let bytes = measure();

  // 1. Trim oldest chronicle lines first (preserves 100% of mechanical state & 32-char IDs)
  if (bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES && Array.isArray(compact.ch)) {
    const ch = compact.ch as unknown[];
    while (bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES && ch.length > 0) {
      ch.shift();
      bytes = measure();
    }
  }

  // 2. Shorten verbose display names (NEVER truncate 32-char colonist IDs in co[i][0]!)
  if (bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES) {
    if (Array.isArray(compact.co)) {
      for (const row of compact.co as unknown[][]) {
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
        if (typeof row[2] === 'string') row[2] = row[2].slice(0, 10);
        if (typeof row[11] === 'string') row[11] = row[11].slice(0, 18);
      }
    }
    if (Array.isArray(compact.gp)) {
      for (const row of compact.gp as unknown[][]) {
        if (typeof row[2] === 'string') row[2] = row[2].slice(0, 8);
      }
    }
    if (Array.isArray(compact.xg)) {
      for (const row of compact.xg as unknown[][]) {
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      }
    }
    if (Array.isArray(compact.mc)) {
      for (const row of compact.mc as unknown[][]) {
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      }
    }
    bytes = measure();
  }

  // Helper to remove a colonist row while re-indexing numeric mc[i][3] mechanitor references losslessly
  const removeColonistAt = (removeIdx: number): void => {
    if (!Array.isArray(compact.co)) return;
    const co = compact.co as unknown[][];
    const removedId = String(co[removeIdx]?.[0] ?? '');
    co.splice(removeIdx, 1);
    if (Array.isArray(compact.mc)) {
      for (const row of compact.mc as unknown[][]) {
        const ref = row[3];
        if (typeof ref === 'number') {
          if (ref === removeIdx) {
            row[3] = removedId;
          } else if (ref > removeIdx) {
            row[3] = ref - 1;
          }
        }
      }
    }
  };

  // 3. Drop destroyed combat mechs not protected
  if (bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES && Array.isArray(compact.mc)) {
    const mc = compact.mc as unknown[][];
    for (let i = mc.length - 1; i >= 0 && bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES; i -= 1) {
      if (Number(mc[i]?.[6] ?? 0) === 3 && String(mc[i]?.[0] ?? '') !== opts.keepMechId) {
        mc.splice(i, 1);
        bytes = measure();
      }
    }
  }

  // 4. Trim oldest non-protected genepacks/xenogerms if still tight
  if (bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES && Array.isArray(compact.gp)) {
    const gp = compact.gp as unknown[][];
    for (let i = 0; i < gp.length && bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES; ) {
      if (String(gp[i]?.[0] ?? '') === opts.keepGenepackId) {
        i += 1;
        continue;
      }
      gp.splice(i, 1);
      bytes = measure();
    }
  }

  if (bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES && Array.isArray(compact.xg)) {
    const xg = compact.xg as unknown[][];
    for (let i = 0; i < xg.length && bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES; ) {
      if (String(xg[i]?.[0] ?? '') === opts.keepXenogermId) {
        i += 1;
        continue;
      }
      xg.splice(i, 1);
      bytes = measure();
    }
  }

  // 5. Trim non-protected, non-mechanitor colonists (keeping 32-char IDs of protected & mechanitor pawns 100% intact)
  if (bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES && Array.isArray(compact.co)) {
    const co = compact.co as unknown[][];
    for (let pass = 0; pass < 2 && bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES; pass += 1) {
      for (let i = co.length - 1; i >= 0 && bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES; i -= 1) {
        const cid = String(co[i]?.[0] ?? '');
        const flags = Math.floor(Number(co[i]?.[8]) || 0);
        const isMech = (flags & 2) !== 0;
        const hasGenes = (Number(co[i]?.[3]) || 0) !== 0 || (Number(co[i]?.[4]) || 0) !== 0;
        if (cid === opts.keepColonistId) continue;
        if (pass === 0 && (isMech || hasGenes)) continue;
        if (pass === 1 && isMech) continue;
        removeColonistAt(i);
        bytes = measure();
      }
    }
  }

  // 6. Final cap: drop oldest non-protected mechs if ultra-dense stress state still exceeds 850 B
  if (bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES && Array.isArray(compact.mc)) {
    const mc = compact.mc as unknown[][];
    for (let i = 0; i < mc.length && bytes > WAVE66_BIOTECH_MAX_PERSIST_BYTES; ) {
      if (String(mc[i]?.[0] ?? '') === opts.keepMechId) {
        i += 1;
        continue;
      }
      mc.splice(i, 1);
      bytes = measure();
    }
  }

  const host = state as StateWithWave66Biotech;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.biotechXeno = compact;
  return bytes;
}

/**
 * Pure zero-mutation Wave 66 Biotech Xenogenetics & Combat Mechanitor Lab ViewModel.
 * Reads `livingExpansion?.biotechXeno` across all 5 wire formats and sparse legacy saves.
 */
export function buildWave66BiotechXenoViewModel(
  state: GameState | null | undefined
): Wave66BiotechXenoViewModel {
  const { biotech, persistedPresent } = readWave66BiotechXenoState(state);
  const day = Math.max(1, Math.floor(wave66BiotechSafeNum(state?.day, biotech.day)));
  const power = readWave66ColonyPower(state);

  const colonySteel = Math.max(
    0,
    Math.floor(wave66BiotechSafeNum(state?.resources?.steel, biotech.stockpile.steel))
  );
  const colonyComponents = Math.max(
    0,
    Math.floor(wave66BiotechSafeNum(state?.resources?.component, biotech.stockpile.components))
  );
  const colonyMedicine = Math.max(
    0,
    Math.floor(wave66BiotechSafeNum(state?.resources?.medicine, biotech.stockpile.medicine))
  );
  const colonySilver = Math.max(
    0,
    Math.floor(wave66BiotechSafeNum(state?.resources?.silver, biotech.stockpile.silver))
  );

  // Build read-only display colonists (preferring registered biotech colonists; falling back to living pawns)
  const effectiveColonists: ColonistBiotechProfile[] =
    biotech.colonists.length > 0
      ? biotech.colonists
      : getWave66LivingAdults(state)
          .slice(0, 6)
          .map((p) => ({
            id: p.id,
            name: p.name,
            xenotypeName: 'Baseliner',
            endogenes: [],
            xenogenes: [],
            genesRegrowingDays: 0,
            implantationComaDays: 0,
            fireSpewCooldownDays: 0,
            alive: true,
            causeOfDeath: null,
            isMechanitor: false,
            mechlinkTier: 0,
            bandNodesLinked: 0,
          }));

  const libraryCountByGene = new Map<BiotechGeneId, number>();
  for (const gp of biotech.genepacks) {
    for (const gid of gp.geneIds) {
      libraryCountByGene.set(gid, (libraryCountByGene.get(gid) ?? 0) + 1);
    }
  }
  const carrierCountByGene = new Map<BiotechGeneId, number>();
  for (const col of effectiveColonists) {
    if (!col.alive) continue;
    const seen = new Set<BiotechGeneId>([...col.endogenes, ...col.xenogenes]);
    for (const gid of seen) {
      carrierCountByGene.set(gid, (carrierCountByGene.get(gid) ?? 0) + 1);
    }
  }

  const geneCatalog: Wave66GeneCatalogItemVm[] = BIOTECH_GENE_IDS.map((gid) => {
    const spec = BIOTECH_GENE_CATALOG[gid];
    return {
      id: gid,
      label: spec.label,
      polarity: spec.polarity,
      heritable: spec.heritable,
      metabolism: spec.metabolism,
      metabolismLabel: formatWave66Metabolism(spec.metabolism),
      complexity: spec.complexity,
      effectSummary: describeWave66GeneEffect(gid),
      inLibraryCount: libraryCountByGene.get(gid) ?? 0,
      carrierCount: carrierCountByGene.get(gid) ?? 0,
    };
  });

  const metabolicScaleAnchors = [-5, -3, -1, 0, 2, 5].map((level) => ({
    level,
    label: level > 0 ? `+${level}` : `${level}`,
    hungerPct: Math.round(computeMetabolicHungerRate(level) * 100),
  }));

  const genepacks: Wave66GenepackVm[] = biotech.genepacks.map((gp) => ({
    id: gp.id,
    geneIds: [...gp.geneIds],
    geneLabels: gp.geneIds.map((gid) => BIOTECH_GENE_CATALOG[gid].label),
    sourceColonistName: sanitizeWave66BiotechLabel(gp.sourceColonistName, 'Colony Donor', 20),
    extractedDay: gp.extractedDay,
    refrigerated: gp.refrigerated,
    totalComplexity: gp.totalComplexity,
    totalMetabolism: gp.totalMetabolism,
    metabolismLabel: formatWave66Metabolism(gp.totalMetabolism),
  }));

  const xenogerms: Wave66XenogermVm[] = biotech.xenogerms.map((xg) => ({
    id: xg.id,
    name: sanitizeWave66BiotechLabel(xg.name, 'Custom Xenotype', 20),
    geneIds: [...xg.geneIds],
    geneLabels: xg.geneIds.map((gid) => BIOTECH_GENE_CATALOG[gid].label),
    totalComplexity: xg.totalComplexity,
    rawMetabolism: xg.rawMetabolism,
    effectiveMetabolism: xg.effectiveMetabolism,
    metabolismLabel: formatWave66Metabolism(xg.effectiveMetabolism),
    hungerRateMultiplier: xg.hungerRateMultiplier,
    hungerRatePct: Math.round(xg.hungerRateMultiplier * 100),
    assembledDay: xg.assembledDay,
    medicineCost: IMPLANTATION_MEDICINE_COST,
    comaDays: XENOGERM_COMA_DAYS,
  }));

  const firstXenogerm = xenogerms[0] ?? null;

  const colonists: Wave66BiotechColonistVm[] = effectiveColonists.map((col) => {
    const mods =
      evaluateColonistGeneModifiers(biotech, col.id) ??
      (() => {
        const base = evaluateGeneSetProfile([...col.endogenes, ...col.xenogenes]);
        return {
          ...base,
          colonistId: col.id,
          colonistName: col.name,
          xenotypeName: col.xenotypeName,
          alive: col.alive,
          genesRegrowing: col.alive && col.genesRegrowingDays > 0,
          genesRegrowingDays: col.genesRegrowingDays,
          incapacitatedByComa: col.alive && col.implantationComaDays > 0,
          implantationComaDays: col.implantationComaDays,
          workSpeedMultiplier: col.alive && col.implantationComaDays <= 0 ? 1 : 0,
          moveSpeedMultiplier: col.alive && col.implantationComaDays <= 0 ? 1 : 0,
          combatCapable: col.alive && col.implantationComaDays <= 0,
          canFireSpewNow: false,
          fireSpewCooldownDays: col.fireSpewCooldownDays,
        };
      })();

    const hasExtractableGenes = mods.geneIds.length > 0;
    const bankFull = biotech.genepacks.length >= MAX_GENEPACKS;
    let extractDisabledReason: string | null = null;
    if (!col.alive) extractDisabledReason = 'Deceased settler cannot enter the Gene Extractor.';
    else if (!hasExtractableGenes) extractDisabledReason = 'Baseliner carries no specialized genes to extract.';
    else if (bankFull) extractDisabledReason = `Gene Bank is full (${MAX_GENEPACKS}/${MAX_GENEPACKS}).`;
    else if (!power.gridPowered || power.availablePowerW < GENE_EXTRACTOR_POWER_W) {
      extractDisabledReason = `Requires ${GENE_EXTRACTOR_POWER_W}W grid power (${power.availablePowerW}W available).`;
    }
    const canExtract = extractDisabledReason === null;
    const lethalReExtractWarning = Boolean(col.alive && col.genesRegrowingDays > 0);

    let implantDisabledReason: string | null = null;
    if (!col.alive) implantDisabledReason = 'Deceased settler cannot receive a xenogerm.';
    else if (col.implantationComaDays > 0) {
      implantDisabledReason = `Recovering in Implantation Coma (${col.implantationComaDays}d left).`;
    } else if (!firstXenogerm) {
      implantDisabledReason = 'Assemble a Xenogerm first before implanting.';
    } else if (colonyMedicine < IMPLANTATION_MEDICINE_COST) {
      implantDisabledReason = `Requires ${IMPLANTATION_MEDICINE_COST} Medicine (${colonyMedicine} available).`;
    } else {
      const merged = evaluateGeneSetProfile([...col.endogenes, ...firstXenogerm.geneIds]);
      if (merged.rawMetabolism < MIN_METABOLIC_EFFICIENCY) {
        implantDisabledReason = `Combined metabolism ${merged.rawMetabolism} violates the -5 survival floor.`;
      }
    }

    return {
      id: col.id,
      name: sanitizeWave66BiotechLabel(col.name, 'Settler', 20),
      xenotypeName: sanitizeWave66BiotechLabel(col.xenotypeName, 'Baseliner', 20),
      alive: col.alive,
      causeOfDeath: col.causeOfDeath
        ? sanitizeWave66BiotechLabel(col.causeOfDeath, 'Fatal extraction shock', 64)
        : null,
      endogeneIds: [...col.endogenes],
      endogeneLabels: col.endogenes.map((gid) => BIOTECH_GENE_CATALOG[gid].label),
      xenogeneIds: [...col.xenogenes],
      xenogeneLabels: col.xenogenes.map((gid) => BIOTECH_GENE_CATALOG[gid].label),
      allGeneIds: [...mods.geneIds],
      rawMetabolism: mods.rawMetabolism,
      effectiveMetabolism: mods.effectiveMetabolism,
      metabolismLabel: formatWave66Metabolism(mods.effectiveMetabolism),
      hungerRateMultiplier: mods.hungerRateMultiplier,
      hungerRatePct: Math.round(mods.hungerRateMultiplier * 100),
      genesRegrowing: mods.genesRegrowing,
      genesRegrowingDays: col.genesRegrowingDays,
      lethalReExtractWarning,
      incapacitatedByComa: mods.incapacitatedByComa,
      implantationComaDays: col.implantationComaDays,
      hasFireSpew: mods.hasFireSpew,
      isMechanitor: col.isMechanitor,
      mechlinkTier: col.mechlinkTier,
      bandNodesLinked: col.bandNodesLinked,
      canExtract,
      extractDisabledReason,
      extractButtonLabel: lethalReExtractWarning
        ? `Extract Gene (LETHAL · ${GENE_EXTRACTOR_POWER_W}W)`
        : `Extract Gene (${GENE_EXTRACTOR_POWER_W}W)`,
      canImplant: implantDisabledReason === null,
      implantDisabledReason,
    };
  });

  // Choose a valid default bundle of stored genepacks (up to 3 packs keeping metabolism >= -5 and complexity <= 6)
  const defaultAssemblePackIds: string[] = [];
  const chosenGenes: BiotechGeneId[] = [];
  for (const gp of biotech.genepacks) {
    if (defaultAssemblePackIds.length >= 3) break;
    const candidateGenes = [...chosenGenes, ...gp.geneIds];
    const prof = evaluateGeneSetProfile(candidateGenes);
    if (
      prof.rawMetabolism >= MIN_METABOLIC_EFFICIENCY &&
      prof.totalComplexity <= GENE_ASSEMBLER_BASE_COMPLEXITY
    ) {
      defaultAssemblePackIds.push(gp.id);
      chosenGenes.push(...gp.geneIds);
    }
  }
  const assembleProfile = evaluateGeneSetProfile(chosenGenes);
  const defaultAssembleSteelCost =
    defaultAssemblePackIds.length > 0
      ? XENOGERM_BASE_STEEL_COST + assembleProfile.totalComplexity * XENOGERM_STEEL_PER_COMPLEXITY
      : XENOGERM_BASE_STEEL_COST + XENOGERM_STEEL_PER_COMPLEXITY;
  const defaultAssembleComponentCost =
    defaultAssemblePackIds.length > 0 ? 1 + Math.floor(assembleProfile.totalComplexity / 4) : 1;

  let assembleDisabledReason: string | null = null;
  if (biotech.genepacks.length === 0) {
    assembleDisabledReason = 'Extract or acquire at least 1 Genepack before assembling a Xenogerm.';
  } else if (defaultAssemblePackIds.length === 0) {
    assembleDisabledReason = 'Stored genepacks exceed -5 metabolism floor or base complexity 6.';
  } else if (biotech.xenogerms.length >= MAX_XENOGERMS) {
    assembleDisabledReason = `Xenogerm cryo-tray is full (${MAX_XENOGERMS}/${MAX_XENOGERMS}).`;
  } else if (!power.gridPowered || power.availablePowerW < GENE_ASSEMBLER_POWER_W) {
    assembleDisabledReason = `Gene Assembler requires ${GENE_ASSEMBLER_POWER_W}W power (${power.availablePowerW}W available).`;
  } else if (colonySteel < defaultAssembleSteelCost || colonyComponents < defaultAssembleComponentCost) {
    assembleDisabledReason = `Requires ${defaultAssembleSteelCost} Steel & ${defaultAssembleComponentCost} Components.`;
  }

  const defaultImplantCandidate =
    colonists.find((c) => c.alive && !c.incapacitatedByComa && c.canImplant) ??
    colonists.find((c) => c.alive && !c.incapacitatedByComa) ??
    null;

  // Mechanitor bandwidth summaries
  const mechanitors: Wave66MechanitorSummaryVm[] = biotech.colonists
    .filter((c) => c.isMechanitor)
    .map((c) => {
      const bw = computeMechanitorBandwidth(biotech, c.id);
      return {
        mechanitorId: c.id,
        mechanitorName: sanitizeWave66BiotechLabel(c.name, 'Mechanitor', 20),
        alive: c.alive,
        mechlinkTier: c.mechlinkTier,
        bandNodesLinked: c.bandNodesLinked,
        usedBandwidth: bw.usedBandwidth,
        totalBandwidth: bw.totalBandwidth,
        freeBandwidth: bw.freeBandwidth,
        overloaded: bw.overloaded,
        activeMechCount: bw.activeMechCount,
        totalCombatPower: bw.totalCombatPower,
        bandwidthLabel: `${bw.usedBandwidth}/${bw.totalBandwidth} BW`,
      };
    });

  const primaryMechanitor =
    mechanitors.find((m) => m.alive && m.freeBandwidth > 0) ??
    mechanitors.find((m) => m.alive) ??
    mechanitors[0] ??
    null;

  const totalUsedBandwidth = mechanitors.reduce((acc, m) => acc + m.usedBandwidth, 0);
  const totalMaxBandwidth = mechanitors.reduce((acc, m) => acc + m.totalBandwidth, 0);

  const mechCountByType = new Map<CombatMechTypeId, number>();
  for (const m of biotech.mechs) {
    if (m.status !== 'destroyed') {
      mechCountByType.set(m.mechType, (mechCountByType.get(m.mechType) ?? 0) + 1);
    }
  }

  const combatMechOptions: Wave66CombatMechOptionVm[] = COMBAT_MECH_TYPE_IDS.map((mechType) => {
    const spec = COMBAT_MECH_CATALOG[mechType];
    const subcoreSpec = SUBCORE_TIER_CATALOG[spec.subcoreTier];
    const subcoreStock = getWave66SubcoreCount(biotech, spec.subcoreTier);
    const ownedCount = mechCountByType.get(mechType) ?? 0;

    let disabledReason: string | null = null;
    if (!primaryMechanitor || !primaryMechanitor.alive) {
      disabledReason = 'Assign a living Mechanitor with a Mechlink first.';
    } else if (biotech.mechs.length >= MAX_COMBAT_MECHS) {
      disabledReason = `Combat mech bay full (${MAX_COMBAT_MECHS}/${MAX_COMBAT_MECHS}).`;
    } else if (primaryMechanitor.freeBandwidth < spec.bandwidthCost) {
      disabledReason = `Needs ${spec.bandwidthCost} BW (${primaryMechanitor.freeBandwidth} BW free of ${primaryMechanitor.totalBandwidth} BW).`;
    } else if (!power.gridPowered || power.availablePowerW < spec.gestatorPowerW) {
      disabledReason = `Gestator needs ${spec.gestatorPowerW}W grid power (${power.availablePowerW}W available).`;
    } else if (subcoreStock < 1) {
      disabledReason = `Needs 1 ${subcoreSpec.label} (0 in stock).`;
    } else if (colonySteel < spec.steelCost || colonyComponents < spec.componentCost) {
      disabledReason = `Needs ${spec.steelCost} Steel & ${spec.componentCost} Components.`;
    }

    return {
      mechType,
      label: spec.label,
      roleLabel: spec.roleLabel,
      bandwidthCost: spec.bandwidthCost,
      subcoreTier: spec.subcoreTier,
      subcoreLabel: subcoreSpec.label,
      subcoreStock,
      steelCost: spec.steelCost,
      componentCost: spec.componentCost,
      gestatorPowerW: spec.gestatorPowerW,
      gestationWastepacks: spec.gestationWastepacks,
      maxHp: spec.maxHp,
      dps: spec.dps,
      combatPower: spec.combatPower,
      ownedCount,
      canGestate: disabledReason === null,
      disabledReason,
    };
  });

  const colNameById = new Map<string, string>();
  for (const col of effectiveColonists) {
    colNameById.set(col.id, sanitizeWave66BiotechLabel(col.name, 'Mechanitor', 20));
  }

  const activeMechs: Wave66ActiveMechVm[] = biotech.mechs.map((m) => {
    const spec = COMBAT_MECH_CATALOG[m.mechType];
    return {
      id: m.id,
      name: sanitizeWave66BiotechLabel(m.name, spec.label, 18),
      mechType: m.mechType,
      typeLabel: spec.label,
      mechanitorId: m.mechanitorId,
      mechanitorName: colNameById.get(m.mechanitorId) ?? 'Unassigned',
      bandwidthCost: spec.bandwidthCost,
      hpPct: Math.round(m.hpPct),
      energyPct: Math.round(m.energyPct),
      status: m.status,
      statusLabel: COMBAT_MECH_STATUS_LABELS[m.status] ?? 'Combat Ready',
      combatPower: m.status === 'destroyed' ? 0 : spec.combatPower,
    };
  });

  const totalMechCombatPower = activeMechs.reduce((acc, m) => acc + m.combatPower, 0);

  // Toxic Wastepacks Freezer & Pollution Readout
  const freezerActive = biotech.freezerPowered && biotech.freezerTempC <= 0;
  const frozenWastepacks = freezerActive
    ? Math.min(biotech.wastepacksStored, biotech.freezerCapacity)
    : 0;
  const unrefrigeratedWastepacks = Math.max(0, biotech.wastepacksStored - frozenWastepacks);
  const pollFx = computePollutionEffects(biotech.tilePollutionPct);

  let atomizeDisabledReason: string | null = null;
  if (biotech.wastepacksStored <= 0) {
    atomizeDisabledReason = 'No Toxic Wastepacks stored to atomize.';
  } else if (!power.gridPowered || power.availablePowerW < ATOMIZER_POWER_W) {
    atomizeDisabledReason = `Wastepack Atomizer requires ${ATOMIZER_POWER_W}W grid power (${power.availablePowerW}W available).`;
  }

  const pollution: Wave66WastepackPollutionVm = {
    wastepacksStored: biotech.wastepacksStored,
    freezerCapacity: biotech.freezerCapacity,
    freezerPowered: biotech.freezerPowered,
    freezerTempC: Math.round(biotech.freezerTempC),
    frozenWastepacks,
    unrefrigeratedWastepacks,
    tilePollutionPct: Math.round(biotech.tilePollutionPct * 10) / 10,
    pollutedTileCount: biotech.pollutedTileCount,
    colonyToxicBuildupPct: Math.round(biotech.colonyToxicBuildupPct * 10) / 10,
    toxicFalloutActive: pollFx.toxicFalloutActive,
    pollutionMoodPenalty: pollFx.moodPenalty,
    severityLabel: pollFx.severityLabel,
    atomizerPowerW: ATOMIZER_POWER_W,
    atomizerWorkPerPack: ATOMIZER_WORK_PER_PACK,
    canAtomize: atomizeDisabledReason === null,
    atomizeDisabledReason,
  };

  const alerts: string[] = [];
  for (const col of colonists) {
    if (col.lethalReExtractWarning) {
      alerts.push(
        `LETHAL WARNING: ${col.name} has Genes Regrowing (${col.genesRegrowingDays}d left) — re-extraction is fatal.`
      );
    }
    if (col.incapacitatedByComa) {
      alerts.push(`${col.name} is in Xenogerm Implantation Coma (${col.implantationComaDays}d left).`);
    }
  }
  if (unrefrigeratedWastepacks > 0) {
    alerts.push(
      `${unrefrigeratedWastepacks} Toxic Wastepack${unrefrigeratedWastepacks === 1 ? '' : 's'} unrefrigerated — risk of daily rupture and tile pollution.`
    );
  }
  if (pollFx.toxicFalloutActive) {
    alerts.push(
      `Toxic Fallout active at ${pollution.tilePollutionPct}% tile pollution (${pollFx.moodPenalty} mood).`
    );
  }

  const headline = !persistedPresent
    ? 'Biotech Xenogenetics & Mechanitor Bay standing by — build power and gather genepacks or subcores.'
    : `Day ${day} Lab: ${genepacks.length} Genepacks · ${xenogerms.length} Xenogerms · ${totalUsedBandwidth}/${totalMaxBandwidth} BW · ${pollution.wastepacksStored} Wastepacks (${pollution.severityLabel}).`;

  return {
    day,
    persistedPresent,
    gridPowered: power.gridPowered,
    availablePowerW: power.availablePowerW,
    colonySteel,
    colonyComponents,
    colonyMedicine,
    colonySilver,
    mechlinks: biotech.stockpile.mechlinks,
    basicSubcores: biotech.stockpile.basicSubcores,
    standardSubcores: biotech.stockpile.standardSubcores,
    highSubcores: biotech.stockpile.highSubcores,
    geneCatalog,
    metabolicScaleRangeLabel: '-5 (225% Hunger) to +5 (50% Hunger)',
    metabolicScaleAnchors,
    colonists,
    genepacks,
    maxGenepacks: MAX_GENEPACKS,
    xenogerms,
    maxXenogerms: MAX_XENOGERMS,
    defaultAssemblePackIds,
    defaultAssembleName: 'Vanguard Xenogerm',
    defaultAssembleSteelCost,
    defaultAssembleComponentCost,
    defaultAssembleMetabolism: assembleProfile.effectiveMetabolism,
    defaultAssembleHungerPct: Math.round(assembleProfile.hungerRateMultiplier * 100),
    canAssembleDefault: assembleDisabledReason === null,
    assembleDisabledReason,
    defaultImplantColonistId: defaultImplantCandidate?.id ?? null,
    defaultImplantColonistName: defaultImplantCandidate?.name ?? null,
    defaultImplantXenogermId: firstXenogerm?.id ?? null,
    canImplantDefault: Boolean(defaultImplantCandidate?.canImplant && firstXenogerm),
    implantDisabledReason: defaultImplantCandidate?.implantDisabledReason ?? 'No eligible living colonist for implantation.',
    mechanitors,
    primaryMechanitor,
    totalUsedBandwidth,
    totalMaxBandwidth,
    combatMechOptions,
    activeMechs,
    maxCombatMechs: MAX_COMBAT_MECHS,
    totalMechCombatPower,
    pollution,
    extractorPowerW: GENE_EXTRACTOR_POWER_W,
    assemblerPowerW: GENE_ASSEMBLER_POWER_W,
    atomizerPowerW: ATOMIZER_POWER_W,
    genesRegrowingDaysStandard: GENES_REGROWING_DAYS,
    implantationComaDaysStandard: XENOGERM_COMA_DAYS,
    totalExtractions: biotech.stats.totalExtractions,
    totalExtractionFatalities: biotech.stats.totalExtractionFatalities,
    totalMechsGestated: biotech.stats.totalMechsGestated,
    totalWastepacksAtomized: biotech.stats.totalWastepacksAtomized,
    headline,
    alerts,
  };
}

/**
 * Atomic 400W Gene Extractor executor.
 * Enforces real 400W grid power, sets 4-day Genes Regrowing, executes authentic LETHAL
 * double-extraction if genes are already regrowing, and persists compact <= 850 B.
 */
export function executeWave66ExtractGene(
  state: GameState,
  colonistId: string,
  opts: Wave66ExtractGeneOptions = {}
): Wave66ExtractGeneActionResult {
  const fail = (code: string, summary: string): Wave66ExtractGeneActionResult => ({
    ok: false,
    code,
    colonistId,
    colonistName: 'Settler',
    genepackId: null,
    extractedGeneLabels: [],
    genesRegrowingDays: 0,
    lethal: false,
    colonistDied: false,
    persistedBytes: 0,
    summary: sanitizeWave66BiotechLabel(summary, 'Gene extraction aborted.', 180),
  });

  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot operate the Gene Extractor after the campaign has ended.');
  }

  const power = readWave66ColonyPower(state);
  const availW = opts.availablePowerW !== undefined ? Math.max(0, Math.floor(opts.availablePowerW)) : power.availablePowerW;
  const powered = opts.availablePowerW !== undefined ? availW >= GENE_EXTRACTOR_POWER_W : power.gridPowered && availW >= GENE_EXTRACTOR_POWER_W;

  if (!powered) {
    return fail(
      'insufficient_power',
      `Gene Extractor requires at least ${GENE_EXTRACTOR_POWER_W}W grid power (${availW}W available).`
    );
  }

  const { biotech, rawMeta } = readWave66BiotechXenoState(state);
  const working = cloneWave66BiotechState(biotech);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66BiotechSafeNum(state.day, working.day))));

  const res = extractColonistGene(working, {
    colonistId,
    targetGeneId: opts.targetGeneId,
    extractorPowered: true,
    availablePowerW: availW,
    geneBankRefrigerated: opts.geneBankRefrigerated ?? true,
  });

  if (!res.result.ok) {
    return fail('extraction_rejected', res.result.reason ?? res.result.summary);
  }

  // Sync authentic lethal fatality onto live GameState pawn if present
  if (res.result.colonistDied && Array.isArray(state.pawns)) {
    const livePawn = state.pawns.find((p) => p.id === res.result.colonistId);
    if (livePawn) {
      livePawn.dead = true;
      livePawn.hp = 0;
    }
  }

  const persistedBytes = persistWave66BiotechCompact(state, res.state, rawMeta, {
    keepColonistId: res.result.colonistId,
    keepGenepackId: res.result.genepack?.id,
  });

  return {
    ok: true,
    code: res.result.lethal ? 'extracted_lethal' : 'extracted',
    colonistId: res.result.colonistId,
    colonistName: res.result.colonistName,
    genepackId: res.result.genepack?.id ?? null,
    extractedGeneLabels: res.result.extractedGeneLabels,
    genesRegrowingDays: res.result.genesRegrowingDays,
    lethal: res.result.lethal,
    colonistDied: res.result.colonistDied,
    persistedBytes,
    summary: sanitizeWave66BiotechLabel(res.result.summary, 'Gene extracted.', 180),
  };
}

/**
 * Atomic paid 500W Xenogerm Assembler executor.
 * Enforces -5 metabolic floor, complexity cap, real Steel & Component deductions from
 * `state.resources`, zero mutation on shortfall/rejection, and <= 850 B compact persistence.
 */
export function executeWave66AssembleXenogerm(
  state: GameState,
  genepackIds: ReadonlyArray<string>,
  opts: Wave66AssembleXenogermOptions = {}
): Wave66AssembleXenogermActionResult {
  const fail = (code: string, summary: string): Wave66AssembleXenogermActionResult => ({
    ok: false,
    code,
    xenogermId: null,
    xenogermName: sanitizeWave66BiotechLabel(opts.name ?? 'Custom Xenotype', 'Custom Xenotype', 20),
    steelSpent: 0,
    componentsSpent: 0,
    effectiveMetabolism: 0,
    hungerRateMultiplier: 1,
    persistedBytes: 0,
    summary: sanitizeWave66BiotechLabel(summary, 'Xenogerm assembly rejected.', 180),
  });

  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot assemble xenogerms after the campaign has ended.');
  }

  const power = readWave66ColonyPower(state);
  const availW = opts.availablePowerW !== undefined ? Math.max(0, Math.floor(opts.availablePowerW)) : power.availablePowerW;
  const powered = opts.availablePowerW !== undefined ? availW >= GENE_ASSEMBLER_POWER_W : power.gridPowered && availW >= GENE_ASSEMBLER_POWER_W;

  if (!powered) {
    return fail(
      'insufficient_power',
      `Gene Assembler requires at least ${GENE_ASSEMBLER_POWER_W}W grid power (${availW}W available).`
    );
  }

  const { biotech, rawMeta } = readWave66BiotechXenoState(state);
  const working = cloneWave66BiotechState(biotech);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66BiotechSafeNum(state.day, working.day))));

  const colonySteel = Math.max(0, Math.floor(wave66BiotechSafeNum(state.resources?.steel, 0)));
  const colonyComponents = Math.max(0, Math.floor(wave66BiotechSafeNum(state.resources?.component, 0)));
  working.stockpile.steel = colonySteel;
  working.stockpile.components = colonyComponents;

  // Estimate work required for default 1-tap UI assembly (when a healthy adult is available)
  const matchingGenes: BiotechGeneId[] = [];
  for (const pid of genepackIds) {
    const pack = working.genepacks.find((g) => g.id === pid);
    if (pack) matchingGenes.push(...pack.geneIds);
  }
  const previewProfile = evaluateGeneSetProfile(matchingGenes);
  const neededWork = XENOGERM_BASE_WORK + previewProfile.totalComplexity * XENOGERM_WORK_PER_COMPLEXITY;
  const livingAdults = getWave66LivingAdults(state);
  const workPointsProvided =
    opts.workPointsProvided !== undefined
      ? Math.max(0, Math.floor(opts.workPointsProvided))
      : livingAdults.length > 0 || working.colonists.some((c) => c.alive)
        ? neededWork
        : 0;

  const res = assembleXenogerm(working, {
    name: opts.name ?? 'Vanguard Xenogerm',
    genepackIds,
    assemblerPowered: true,
    availablePowerW: availW,
    geneProcessors: opts.geneProcessors ?? 0,
    workPointsProvided,
  });

  if (!res.result.ok || !res.result.xenogerm) {
    const reasonText = res.result.reason ?? res.result.summary;
    const lower = reasonText.toLowerCase();
    const code = lower.includes('metabolic') || lower.includes('metabolism')
      ? 'metabolism_floor'
      : lower.includes('steel') || lower.includes('component')
        ? 'insufficient_resources'
        : 'assembly_rejected';
    return fail(code, reasonText);
  }

  // Atomic commit: deduct real Steel & Components from colony resources
  if (state.resources) {
    state.resources.steel = Math.max(0, colonySteel - res.result.steelSpent);
    state.resources.component = Math.max(0, colonyComponents - res.result.componentsSpent);
  }

  const persistedBytes = persistWave66BiotechCompact(state, res.state, rawMeta, {
    keepXenogermId: res.result.xenogerm.id,
  });

  return {
    ok: true,
    code: 'assembled',
    xenogermId: res.result.xenogerm.id,
    xenogermName: res.result.xenogerm.name,
    steelSpent: res.result.steelSpent,
    componentsSpent: res.result.componentsSpent,
    effectiveMetabolism: res.result.effectiveMetabolism,
    hungerRateMultiplier: res.result.hungerRateMultiplier,
    persistedBytes,
    summary: sanitizeWave66BiotechLabel(res.result.summary, 'Xenogerm assembled.', 180),
  };
}

/**
 * Atomic paid Xenogerm Implantation executor.
 * Deducts 1 real Medicine from `state.resources`, triggers authentic 2-day Implantation Coma,
 * enforces -5 combined metabolism floor, and persists compact <= 850 B.
 */
export function executeWave66ImplantXenogerm(
  state: GameState,
  colonistId: string,
  xenogermId: string,
  opts: Wave66ImplantXenogermOptions = {}
): Wave66ImplantXenogermActionResult {
  const fail = (code: string, summary: string): Wave66ImplantXenogermActionResult => ({
    ok: false,
    code,
    colonistId,
    colonistName: 'Settler',
    xenotypeName: 'Baseliner',
    medicineSpent: 0,
    implantationComaDays: 0,
    hungerRateMultiplier: 1,
    persistedBytes: 0,
    summary: sanitizeWave66BiotechLabel(summary, 'Xenogerm implantation rejected.', 180),
  });

  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot implant xenogerms after the campaign has ended.');
  }

  const colonyMedicine = Math.max(0, Math.floor(wave66BiotechSafeNum(state.resources?.medicine, 0)));
  if (colonyMedicine < IMPLANTATION_MEDICINE_COST) {
    return fail(
      'insufficient_medicine',
      `Xenogerm implantation requires ${IMPLANTATION_MEDICINE_COST} Medicine (${colonyMedicine} available).`
    );
  }

  const { biotech, rawMeta } = readWave66BiotechXenoState(state);
  let working = cloneWave66BiotechState(biotech);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66BiotechSafeNum(state.day, working.day))));
  working.stockpile.medicine = colonyMedicine;

  // Auto-register a live colony adult as Baseliner in the working clone if not yet tracked
  if (!working.colonists.some((c) => c.id === colonistId) && Array.isArray(state.pawns)) {
    const livePawn = state.pawns.find((p) => p.id === colonistId && p.faction === 'colony' && !p.dead);
    if (livePawn) {
      working = registerBiotechColonist(working, {
        id: livePawn.id,
        name: sanitizeWave66BiotechLabel(livePawn.name, 'Settler', 20),
        xenotypeName: 'Baseliner',
      }).state;
    }
  }

  const adults = getWave66LivingAdults(state);
  const bestDoc = adults.reduce((max, p) => Math.max(max, p.medical), 6);
  const res = implantXenogerm(working, {
    colonistId,
    xenogermId,
    doctorSkill: opts.doctorSkill ?? bestDoc,
  });

  if (!res.result.ok) {
    return fail('implantation_rejected', res.result.reason ?? res.result.summary);
  }

  if (state.resources) {
    state.resources.medicine = Math.max(0, colonyMedicine - res.result.medicineSpent);
  }

  const persistedBytes = persistWave66BiotechCompact(state, res.state, rawMeta, {
    keepColonistId: res.result.colonistId,
  });

  return {
    ok: true,
    code: 'implanted',
    colonistId: res.result.colonistId,
    colonistName: res.result.colonistName,
    xenotypeName: res.result.xenotypeName,
    medicineSpent: res.result.medicineSpent,
    implantationComaDays: res.result.implantationComaDays,
    hungerRateMultiplier: res.result.modifiers?.hungerRateMultiplier ?? 1,
    persistedBytes,
    summary: sanitizeWave66BiotechLabel(res.result.summary, 'Xenogerm implanted.', 180),
  };
}

/**
 * Atomic paid Combat Mech Gestation executor (Militor, Scorcher, Tunneler, Diabolus).
 * Enforces living Mechanitor, Bandwidth cap, real Gestator power, real Steel/Components from
 * `state.resources`, Subcore stock, authentic Toxic Wastepacks generation, and <= 850 B persistence.
 */
export function executeWave66GestateCombatMech(
  state: GameState,
  mechType: CombatMechTypeId,
  opts: Wave66GestateMechOptions = {}
): Wave66GestateMechActionResult {
  const spec = COMBAT_MECH_CATALOG[mechType];
  const fail = (code: string, summary: string): Wave66GestateMechActionResult => ({
    ok: false,
    code,
    mechId: null,
    mechType,
    mechLabel: spec?.label ?? 'Combat Mech',
    steelSpent: 0,
    componentsSpent: 0,
    subcoreSpent: null,
    usedBandwidth: 0,
    totalBandwidth: 0,
    wastepacksGenerated: 0,
    persistedBytes: 0,
    summary: sanitizeWave66BiotechLabel(summary, 'Combat mech gestation blocked.', 180),
  });

  if (!spec) {
    return fail('unknown_mech', 'Unknown combat mechanoid chassis requested.');
  }
  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot gestate combat mechanoids after the campaign has ended.');
  }

  const power = readWave66ColonyPower(state);
  const availW = opts.availablePowerW !== undefined ? Math.max(0, Math.floor(opts.availablePowerW)) : power.availablePowerW;
  const powered = opts.availablePowerW !== undefined ? availW >= spec.gestatorPowerW : power.gridPowered && availW >= spec.gestatorPowerW;

  if (!powered) {
    return fail(
      'insufficient_power',
      `Mech Gestator requires ${spec.gestatorPowerW}W grid power for ${spec.label} (${availW}W available).`
    );
  }

  const { biotech, rawMeta } = readWave66BiotechXenoState(state);
  const working = cloneWave66BiotechState(biotech);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66BiotechSafeNum(state.day, working.day))));

  const colonySteel = Math.max(0, Math.floor(wave66BiotechSafeNum(state.resources?.steel, 0)));
  const colonyComponents = Math.max(0, Math.floor(wave66BiotechSafeNum(state.resources?.component, 0)));
  working.stockpile.steel = colonySteel;
  working.stockpile.components = colonyComponents;

  const targetMechanitorId =
    opts.mechanitorId ??
    working.colonists.find((c) => c.alive && c.isMechanitor && computeMechanitorBandwidth(working, c.id).freeBandwidth >= spec.bandwidthCost)?.id ??
    working.colonists.find((c) => c.alive && c.isMechanitor)?.id ??
    '';

  if (!targetMechanitorId) {
    return fail('no_mechanitor', `Gestating ${spec.label} requires a living Mechanitor.`);
  }

  const res = gestateCombatMech(working, {
    mechanitorId: targetMechanitorId,
    mechType,
    mechName: opts.mechName,
    gestatorPowered: true,
    availablePowerW: availW,
  });

  if (!res.result.ok || !res.result.mech) {
    const reasonText = res.result.reason ?? res.result.summary;
    const lower = reasonText.toLowerCase();
    const code = lower.includes('bandwidth')
      ? 'insufficient_bandwidth'
      : lower.includes('steel') || lower.includes('component') || lower.includes('subcore')
        ? 'insufficient_resources'
        : 'gestation_rejected';
    return fail(code, reasonText);
  }

  // Atomic commit: deduct real Steel & Components from colony resources
  if (state.resources) {
    state.resources.steel = Math.max(0, colonySteel - res.result.steelSpent);
    state.resources.component = Math.max(0, colonyComponents - res.result.componentsSpent);
  }

  const persistedBytes = persistWave66BiotechCompact(state, res.state, rawMeta, {
    keepColonistId: targetMechanitorId,
    keepMechId: res.result.mech.id,
  });

  return {
    ok: true,
    code: 'gestated',
    mechId: res.result.mech.id,
    mechType: res.result.mechType,
    mechLabel: res.result.mechLabel,
    steelSpent: res.result.steelSpent,
    componentsSpent: res.result.componentsSpent,
    subcoreSpent: res.result.subcoreSpent,
    usedBandwidth: res.result.usedBandwidth,
    totalBandwidth: res.result.totalBandwidth,
    wastepacksGenerated: res.result.wastepacksGenerated,
    persistedBytes,
    summary: sanitizeWave66BiotechLabel(res.result.summary, `Gestated ${spec.label}.`, 180),
  };
}

/**
 * Atomic 800W Wastepack Atomizer executor.
 * Requires real >= 800W grid power, stored Toxic Wastepacks, and labor; persists <= 850 B.
 */
export function executeWave66AtomizeWastepacks(
  state: GameState,
  opts: Wave66AtomizeWastepacksOptions = {}
): Wave66AtomizeWastepacksActionResult {
  const fail = (code: string, summary: string): Wave66AtomizeWastepacksActionResult => ({
    ok: false,
    code,
    atomizedCount: 0,
    workSpent: 0,
    wastepacksRemaining: 0,
    tilePollutionPct: 0,
    persistedBytes: 0,
    summary: sanitizeWave66BiotechLabel(summary, 'Wastepack atomization blocked.', 180),
  });

  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot operate the Wastepack Atomizer after the campaign has ended.');
  }

  const power = readWave66ColonyPower(state);
  const availW = opts.availablePowerW !== undefined ? Math.max(0, Math.floor(opts.availablePowerW)) : power.availablePowerW;
  const powered = opts.availablePowerW !== undefined ? availW >= ATOMIZER_POWER_W : power.gridPowered && availW >= ATOMIZER_POWER_W;

  if (!powered) {
    return fail(
      'insufficient_power',
      `Wastepack Atomizer requires ${ATOMIZER_POWER_W}W grid power (${availW}W available).`
    );
  }

  const { biotech, rawMeta } = readWave66BiotechXenoState(state);
  const working = cloneWave66BiotechState(biotech);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66BiotechSafeNum(state.day, working.day))));

  if (working.wastepacksStored <= 0) {
    return fail('no_wastepacks', 'No Toxic Wastepacks in storage to atomize.');
  }

  const targetCount = opts.count !== undefined ? Math.max(1, Math.floor(opts.count)) : Math.min(4, working.wastepacksStored);
  const livingAdults = getWave66LivingAdults(state);
  const workPointsProvided =
    opts.workPointsProvided !== undefined
      ? Math.max(0, Math.floor(opts.workPointsProvided))
      : livingAdults.length > 0 || working.colonists.some((c) => c.alive)
        ? targetCount * ATOMIZER_WORK_PER_PACK
        : 0;

  const res = atomizeWastepacks(working, {
    count: targetCount,
    atomizerPowered: true,
    availablePowerW: availW,
    workPointsProvided,
  });

  if (!res.result.ok) {
    return fail('atomize_rejected', res.result.reason ?? res.result.summary);
  }

  const persistedBytes = persistWave66BiotechCompact(state, res.state, rawMeta);

  return {
    ok: true,
    code: 'atomized',
    atomizedCount: res.result.atomizedCount,
    workSpent: res.result.workSpent,
    wastepacksRemaining: res.result.wastepacksRemaining,
    tilePollutionPct: res.result.tilePollutionPct,
    persistedBytes,
    summary: sanitizeWave66BiotechLabel(res.result.summary, 'Atomized Toxic Wastepacks.', 180),
  };
}

export interface Wave66BiotechXenoSectionProps {
  vm: Wave66BiotechXenoViewModel;
  feedback: { ok: boolean; text: string } | null;
  onExtractGene: (colonistId: string) => void;
  onAssembleXenogerm: (genepackIds: ReadonlyArray<string>, name: string) => void;
  onImplantXenogerm: (colonistId: string, xenogermId: string) => void;
  onGestateCombatMech: (mechType: CombatMechTypeId, mechanitorId?: string) => void;
  onAtomizeWastepacks: (count?: number) => void;
}

export const Wave66BiotechXenoSection: React.FC<Wave66BiotechXenoSectionProps> = ({
  vm,
  feedback,
  onExtractGene,
  onAssembleXenogerm,
  onImplantXenogerm,
  onGestateCombatMech,
  onAtomizeWastepacks,
}) => {
  return (
    <section
      data-testid="wave66-biotech-xeno-panel"
      className="rim-panel rounded-2xl border border-[#5CE1E6]/40 bg-[#142024]/95 p-3 sm:p-4 space-y-3 min-w-0"
    >
      {/* Mobile-first Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#1A2F36] border border-[#5CE1E6]/55 flex items-center justify-center text-[#5CE1E6] shrink-0">
            <FlaskConical className="w-4 h-4" aria-hidden />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#8EEFF2] break-words">
              Biotech Lab · Xenogenetics &amp; Combat Mechanitor
            </div>
            <h3 className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] leading-tight break-words">
              Biotech Xenogenetics &amp; Combat Mechanitor Lab
            </h3>
            <p className="text-[11px] text-[#AEC0C1] leading-snug break-words mt-0.5">
              {vm.headline}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto shrink-0">
          <span
            data-testid="wave66-biotech-power-badge"
            className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold rf-nums ${
              vm.gridPowered
                ? 'bg-[#172821] border-[#71BD88]/50 text-[#9BE3B2]'
                : 'bg-[#2E2419] border-[#F1A543]/50 text-[#F5BE6B]'
            }`}
          >
            {vm.gridPowered ? `${vm.availablePowerW}W Grid Ready` : 'Grid Offline (0W)'}
          </span>
          <span
            data-testid="wave66-mechanitor-bw-badge"
            className="px-2 py-0.5 rounded-lg border border-[#5CE1E6]/45 bg-[#16272B] text-[11px] font-bold text-[#8EEFF2] rf-nums"
          >
            Bandwidth {vm.totalUsedBandwidth}/{vm.totalMaxBandwidth} BW
          </span>
          <span
            data-testid="wave66-wastepacks-badge"
            className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold rf-nums ${
              vm.pollution.unrefrigeratedWastepacks > 0 || vm.pollution.toxicFalloutActive
                ? 'bg-[#351B1E] border-[#E56358]/60 text-[#F59B93]'
                : 'bg-[#182428] border-white/15 text-[#D7E0DF]'
            }`}
          >
            {vm.pollution.wastepacksStored} Wastepacks · {vm.pollution.tilePollutionPct}% Pollution
          </span>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          data-testid="wave66-biotech-feedback"
          className={`rounded-xl border px-3 py-2 text-xs font-semibold break-words ${
            feedback.ok
              ? 'bg-[#172821] border-[#71BD88]/55 text-[#A7E6BA]'
              : 'bg-[#331E1E] border-[#E56358]/55 text-[#F6A59E]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Alerts Strip */}
      {vm.alerts.length > 0 && (
        <div
          data-testid="wave66-biotech-alerts"
          className="rounded-xl bg-[#341A1D]/90 border border-[#E56358]/55 p-2.5 space-y-1 min-w-0"
        >
          {vm.alerts.map((alert, idx) => (
            <div key={idx} className="flex items-start gap-1.5 text-[11px] font-semibold text-[#F7B2AC] min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-[#F1A543] shrink-0 mt-0.5" aria-hidden />
              <span className="min-w-0 break-words">{alert}</span>
            </div>
          ))}
        </div>
      )}

      {/* 1. 12 Heritable Genes & -5..+5 Metabolic Efficiency Hunger Scale */}
      <div
        data-testid="wave66-genes-metabolism-section"
        className="rounded-xl bg-[#11191C]/85 border border-white/10 p-3 space-y-2.5 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
          <div className="text-xs font-bold text-[#F1EDE2] break-words">
            12 Heritable Genes &amp; Metabolic Efficiency (-5..+5)
          </div>
          <span className="text-[11px] font-bold text-[#8EEFF2] rf-nums break-words">
            Hunger Scale: {vm.metabolicScaleRangeLabel}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5 min-w-0">
          {vm.metabolicScaleAnchors.map((anchor) => (
            <span
              key={anchor.level}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold rf-nums ${
                anchor.level <= -3
                  ? 'bg-[#331E1E] border-[#E56358]/45 text-[#F6A59E]'
                  : anchor.level >= 2
                    ? 'bg-[#172821] border-[#71BD88]/45 text-[#9BE3B2]'
                    : 'bg-[#1A252A] border-white/15 text-[#D7E0DF]'
              }`}
            >
              {anchor.label} Met → {anchor.hungerPct}% Hunger
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 min-w-0">
          {vm.geneCatalog.map((gene) => (
            <div
              key={gene.id}
              data-testid={`wave66-gene-card-${gene.id.replace(/_/g, '-')}`}
              className={`rounded-xl border p-2 space-y-1 min-w-0 ${
                gene.polarity === 'positive'
                  ? 'bg-[#162328] border-[#5CE1E6]/25'
                  : 'bg-[#241E1C] border-[#F1A543]/30'
              }`}
            >
              <div className="flex items-start justify-between gap-1.5 min-w-0">
                <span className="text-xs font-bold text-[#F1EDE2] leading-tight break-words min-w-0">
                  {gene.label}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold rf-nums shrink-0 ${
                    gene.metabolism < 0
                      ? 'bg-[#331E1E] text-[#F6A59E]'
                      : 'bg-[#172821] text-[#9BE3B2]'
                  }`}
                >
                  {gene.metabolismLabel}
                </span>
              </div>
              <div className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                {gene.effectSummary}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-semibold text-[#9CB3B5] rf-nums">
                <span>Complexity {gene.complexity}</span>
                <span>
                  {gene.carrierCount} Carriers · {gene.inLibraryCount} Packs
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. 400W Gene Extractor & Colonist Xenotype Profiles */}
      <div
        data-testid="wave66-gene-extractor-section"
        className="rounded-xl bg-[#11191C]/85 border border-white/10 p-3 space-y-2.5 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
          <div className="text-xs font-bold text-[#F1EDE2] break-words">
            400W Gene Extractor &amp; Settler Xenotypes
          </div>
          <span className="text-[11px] font-semibold text-[#F5BE6B] break-words">
            Genes Regrowing ({vm.genesRegrowingDaysStandard}d): Re-extracting early is LETHAL
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
          {vm.colonists.map((col) => (
            <div
              key={col.id}
              data-testid={`wave66-colonist-card-${col.id}`}
              className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 min-w-0 ${
                !col.alive
                  ? 'bg-[#261718] border-[#E56358]/50'
                  : col.lethalReExtractWarning
                    ? 'bg-[#2D1A1C] border-[#E56358]/60'
                    : 'bg-[#162226] border-white/10'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0">
                  <div className="text-xs font-bold text-[#F1EDE2] break-words min-w-0">
                    {col.name}{' '}
                    <span className="text-[#8EEFF2] font-semibold">· {col.xenotypeName}</span>
                  </div>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#1E2E33] text-[#D7E0DF] rf-nums self-start sm:self-auto shrink-0">
                    {col.metabolismLabel} · {col.hungerRatePct}% Hunger
                  </span>
                </div>

                <div className="text-[11px] text-[#AEC0C1] break-words">
                  {col.allGeneIds.length > 0
                    ? `Genes: ${[...col.endogeneLabels, ...col.xenogeneLabels].join(', ')}`
                    : 'Baseliner genome (no specialized genes)'}
                </div>

                {col.lethalReExtractWarning && (
                  <div
                    data-testid={`wave66-lethal-warning-${col.id}`}
                    className="rounded-lg bg-[#3E181C] border border-[#E56358]/70 px-2 py-1 text-[11px] font-bold text-[#FFB4AD] break-words"
                  >
                    LETHAL RISK: Genes Regrowing ({col.genesRegrowingDays}d left) — Extracting now will kill {col.name}!
                  </div>
                )}

                {col.incapacitatedByComa && (
                  <div
                    data-testid={`wave66-coma-badge-${col.id}`}
                    className="rounded-lg bg-[#2B2235] border border-[#A799D6]/60 px-2 py-1 text-[11px] font-bold text-[#CFC6F0] break-words"
                  >
                    Xenogerm Implantation Coma ({col.implantationComaDays}d remaining)
                  </div>
                )}

                {!col.alive && (
                  <div className="text-[11px] font-bold text-[#F59B93] break-words">
                    Deceased{col.causeOfDeath ? ` — ${col.causeOfDeath}` : ''}
                  </div>
                )}
              </div>

              <button
                type="button"
                data-testid={`wave66-extract-gene-btn-${col.id}`}
                disabled={!col.canExtract}
                title={col.extractDisabledReason ?? `Extract a gene from ${col.name}`}
                onClick={() => {
                  if (col.canExtract) onExtractGene(col.id);
                }}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                  col.lethalReExtractWarning
                    ? 'bg-[#6E1F27] border border-[#E56358] text-[#FFE0DC] hover:bg-[#82252F]'
                    : 'rim-btn-brass'
                }`}
              >
                {col.extractButtonLabel}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Genepack Library, Assemble Xenogerm & Implant Xenogerm (2-Day Coma Notice) */}
      <div
        data-testid="wave66-genepack-xenogerm-section"
        className="rounded-xl bg-[#11191C]/85 border border-white/10 p-3 space-y-2.5 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
          <div className="text-xs font-bold text-[#F1EDE2] break-words">
            Genepack Library ({vm.genepacks.length}/{vm.maxGenepacks}) &amp; Xenogerm Assembler ({vm.assemblerPowerW}W)
          </div>
          <span className="text-[11px] font-semibold text-[#CFC6F0] break-words">
            Implanting costs {IMPLANTATION_MEDICINE_COST} Medicine &amp; causes {vm.implantationComaDaysStandard}-Day Coma
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
          {/* Genepack Library + Assemble */}
          <div className="rounded-xl bg-[#162226] border border-white/10 p-2.5 flex flex-col justify-between gap-2 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <div className="text-xs font-bold text-[#8EEFF2]">Genepack Library</div>
              {vm.genepacks.length > 0 ? (
                <ul className="space-y-1">
                  {vm.genepacks.map((gp) => (
                    <li
                      key={gp.id}
                      className="rounded-lg bg-[#11191C]/80 border border-white/10 px-2 py-1.5 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0"
                    >
                      <span className="font-semibold text-[#F1EDE2] break-words min-w-0">
                        {gp.geneLabels.join(' + ')}
                      </span>
                      <span className="text-[10px] font-bold text-[#AEC0C1] rf-nums shrink-0">
                        {gp.metabolismLabel} · Cpx {gp.totalComplexity} · {gp.refrigerated ? 'Frozen' : 'Warm'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-[#AEC0C1] break-words">
                  No Genepacks banked yet. Use the 400W Gene Extractor on a xenotype carrier to harvest genes.
                </p>
              )}
              <div className="text-[10px] text-[#9CB3B5] rf-nums break-words">
                Next Assembly: {vm.defaultAssembleSteelCost} Steel · {vm.defaultAssembleComponentCost} Components · {formatWave66Metabolism(vm.defaultAssembleMetabolism)} ({vm.defaultAssembleHungerPct}% Hunger)
              </div>
            </div>

            <button
              type="button"
              data-testid="wave66-assemble-xenogerm-btn"
              disabled={!vm.canAssembleDefault}
              title={vm.assembleDisabledReason ?? 'Assemble selected genepacks into a Xenogerm'}
              onClick={() => {
                if (vm.canAssembleDefault) {
                  onAssembleXenogerm(vm.defaultAssemblePackIds, vm.defaultAssembleName);
                }
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
            >
              Assemble Xenogerm ({vm.defaultAssembleSteelCost} Steel · {vm.defaultAssembleComponentCost} Comp)
            </button>
          </div>

          {/* Ready Xenogerms + Implant */}
          <div className="rounded-xl bg-[#162226] border border-white/10 p-2.5 flex flex-col justify-between gap-2 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <div className="text-xs font-bold text-[#CFC6F0]">
                Ready Xenogerms ({vm.xenogerms.length}/{vm.maxXenogerms})
              </div>
              {vm.xenogerms.length > 0 ? (
                <div className="space-y-2">
                  {vm.xenogerms.map((xg) => (
                    <div
                      key={xg.id}
                      className="rounded-lg bg-[#11191C]/80 border border-[#A799D6]/35 p-2 space-y-1.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0">
                        <span className="text-xs font-bold text-[#F1EDE2] break-words">{xg.name}</span>
                        <span className="text-[10px] font-bold text-[#CFC6F0] rf-nums shrink-0">
                          {xg.metabolismLabel} · {xg.hungerRatePct}% Hunger
                        </span>
                      </div>
                      <div className="text-[11px] text-[#AEC0C1] break-words">
                        {xg.geneLabels.join(', ')} · {xg.comaDays}-Day Implantation Coma Notice
                      </div>
                      <button
                        type="button"
                        data-testid={`wave66-implant-xenogerm-btn-${xg.id}`}
                        disabled={!vm.canImplantDefault || !vm.defaultImplantColonistId}
                        title={vm.implantDisabledReason ?? `Implant ${xg.name} (${xg.comaDays}-day coma)`}
                        onClick={() => {
                          if (vm.canImplantDefault && vm.defaultImplantColonistId) {
                            onImplantXenogerm(vm.defaultImplantColonistId, xg.id);
                          }
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                      >
                        Implant Xenogerm{vm.defaultImplantColonistName ? ` into ${vm.defaultImplantColonistName}` : ''} (1 Med · 2d Coma)
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] text-[#AEC0C1] break-words">
                    No assembled Xenogerms in cryo-tray. Implanting grants permanent xenogenes and places the recipient into a 2-day coma.
                  </p>
                  <button
                    type="button"
                    data-testid="wave66-implant-xenogerm-btn"
                    disabled
                    title={vm.implantDisabledReason ?? 'Assemble a Xenogerm before implanting.'}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                  >
                    Implant Xenogerm (1 Med · 2-Day Coma)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Combat Mechanitor Bandwidth & 4 Combat Mechs */}
      <div
        data-testid="wave66-mechanitor-mechs-section"
        className="rounded-xl bg-[#11191C]/85 border border-white/10 p-3 space-y-2.5 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Bot className="w-4 h-4 text-[#5CE1E6] shrink-0" aria-hidden />
            <span className="text-xs font-bold text-[#F1EDE2] break-words">
              Combat Mechanitor Bandwidth &amp; 4 Combat Mechs
            </span>
          </div>
          <span className="text-[11px] font-bold text-[#8EEFF2] rf-nums break-words">
            Subcores: Basic {vm.basicSubcores} · Standard {vm.standardSubcores} · High {vm.highSubcores}
          </span>
        </div>

        {/* Mechanitor Bandwidth Readout */}
        {vm.mechanitors.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
            {vm.mechanitors.map((m) => (
              <div
                key={m.mechanitorId}
                data-testid={`wave66-mechanitor-card-${m.mechanitorId}`}
                className="rounded-xl bg-[#16272B] border border-[#5CE1E6]/35 p-2.5 space-y-1 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-bold text-[#F1EDE2] break-words">{m.mechanitorName}</span>
                  <span className="text-xs font-extrabold text-[#5CE1E6] rf-nums shrink-0">
                    {m.bandwidthLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1] rf-nums break-words">
                  Mechlink Tier {m.mechlinkTier} · {m.bandNodesLinked} Band Nodes (+{m.bandNodesLinked * BANDWIDTH_PER_BAND_NODE} BW) · {m.activeMechCount} Mechs · Power {m.totalCombatPower}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[#AEC0C1] break-words">
            No Mechanitor linked yet ({vm.totalUsedBandwidth}/{vm.totalMaxBandwidth} BW). Link a Mechlink implant to command combat mechanoids.
          </p>
        )}

        {/* Active Combat Mech Squad */}
        {vm.activeMechs.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0">
            {vm.activeMechs.map((mech) => (
              <div
                key={mech.id}
                className="rounded-lg bg-[#162226] border border-white/10 px-2.5 py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] min-w-0"
              >
                <span className="font-bold text-[#F1EDE2] break-words">
                  {mech.name} ({mech.typeLabel} · {mech.bandwidthCost} BW)
                </span>
                <span className="text-[#8EEFF2] font-semibold rf-nums shrink-0">
                  HP {mech.hpPct}% · Energy {mech.energyPct}% · {mech.statusLabel}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* All 4 Combat Mechs Paid Gestation Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
          {vm.combatMechOptions.map((opt) => (
            <div
              key={opt.mechType}
              data-testid={`wave66-mech-option-${opt.mechType}`}
              className="rounded-xl bg-[#162226] border border-white/10 p-2.5 flex flex-col justify-between gap-2 min-w-0"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#F1EDE2] break-words">{opt.label}</div>
                    <div className="text-[10px] font-semibold text-[#8EEFF2] break-words">
                      {opt.roleLabel} · {opt.ownedCount} Active
                    </div>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-[#1E2E33] text-[10px] font-bold text-[#E8AD55] rf-nums shrink-0">
                    {opt.bandwidthCost} BW
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1] rf-nums break-words">
                  HP {opt.maxHp} · DPS {opt.dps} · Power {opt.combatPower} · +{opt.gestationWastepacks} Wastepacks
                </div>
                <div className="text-[10px] text-[#9CB3B5] rf-nums break-words">
                  Cost: {opt.steelCost} Steel · {opt.componentCost} Comp · 1 {opt.subcoreLabel} ({opt.subcoreStock} owned) · {opt.gestatorPowerW}W
                </div>
              </div>

              <button
                type="button"
                data-testid={`wave66-gestate-mech-btn-${opt.mechType}`}
                disabled={!opt.canGestate}
                title={opt.disabledReason ?? `Gestate ${opt.label}`}
                onClick={() => {
                  if (opt.canGestate) {
                    onGestateCombatMech(opt.mechType, vm.primaryMechanitor?.mechanitorId);
                  }
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
              >
                Gestate Combat Mech ({opt.label})
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Toxic Wastepacks Freezer, Pollution Readout & 800W Atomizer */}
      <div
        data-testid="wave66-wastepacks-pollution-section"
        className="rounded-xl bg-[#11191C]/85 border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-[#F1EDE2] break-words">
              Toxic Wastepacks Freezer &amp; Pollution Monitor
            </span>
            <span
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                vm.pollution.toxicFalloutActive
                  ? 'bg-[#3E181C] border-[#E56358]/60 text-[#FFB4AD]'
                  : vm.pollution.tilePollutionPct > 0
                    ? 'bg-[#2E2419] border-[#F1A543]/50 text-[#F5BE6B]'
                    : 'bg-[#172821] border-[#71BD88]/45 text-[#9BE3B2]'
              }`}
            >
              {vm.pollution.severityLabel}
            </span>
          </div>
          <div className="text-[11px] text-[#AEC0C1] rf-nums break-words">
            Stored: {vm.pollution.wastepacksStored} Packs ({vm.pollution.frozenWastepacks}/{vm.pollution.freezerCapacity} Frozen at {vm.pollution.freezerTempC}°C · {vm.pollution.freezerPowered ? 'Freezer Powered' : 'Freezer Offline'}) · Unrefrigerated: {vm.pollution.unrefrigeratedWastepacks}
          </div>
          <div className="text-[11px] text-[#9CB3B5] rf-nums break-words">
            Tile Pollution: {vm.pollution.tilePollutionPct}% ({vm.pollution.pollutedTileCount} tiles) · Toxic Buildup: {vm.pollution.colonyToxicBuildupPct}% · Mood Impact: {vm.pollution.pollutionMoodPenalty}
          </div>
        </div>

        <button
          type="button"
          data-testid="wave66-atomize-wastepacks-btn"
          disabled={!vm.pollution.canAtomize}
          title={vm.pollution.atomizeDisabledReason ?? `Atomize Toxic Wastepacks (${vm.atomizerPowerW}W)`}
          onClick={() => {
            if (vm.pollution.canAtomize) onAtomizeWastepacks();
          }}
          className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-bold break-words shrink-0 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
        >
          Atomize Wastepacks ({vm.atomizerPowerW}W)
        </button>
      </div>
    </section>
  );
};

function getTechName(id: TechId): string {
  return TECH_TREE.find((t) => t.id === id)?.name ?? id;
}
