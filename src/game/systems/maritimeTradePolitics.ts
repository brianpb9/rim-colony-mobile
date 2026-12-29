// ============================================================================
// Wave 44 Track 4 — Emergent World Politics, Maritime Viking/Merchant Ships
// & Norland Market Saturation / Speculation Core
//
// Pure, 100% deterministic (zero non-seeded RNG), save-compact (< 2.5 KB JSON)
// maritime economy & world-politics engine preparing Wave 45's live integration.
//
// Features:
//   - Rotating Merchant Galleons (bulk timber, steel, books, components) with
//     strict zero-arbitrage pricing (buyPrice > sellPrice across ALL items,
//     market-cap states, climate shocks, and diplomatic stances)
//   - Viking Longship Sea-Raiders with real parley tribute OR full-strength
//     defense clash (ZERO enemy nerfs) + optional allied Federation escort
//   - Norland Domestic Market Saturation & Speculation Tracker: excessive
//     selling drops market-cap multiplier (1.0 -> 0.55) and raises speculation
//     alerts, mathematically preventing infinite trade-spam arbitrage
//   - Regional Climate & Trade Shocks (Trade Wind Boom, Sea Fog Blockade,
//     Harvest Glut, Iron Shortage) + Federation diplomatic stance shifts
//   - Plain-English Chronicle & AI Mind Thought Stream digests
// ============================================================================

export const MARITIME_SAVE_VERSION = 1;
export const MARITIME_MAX_SAVE_BYTES = 2560; // 2.5 KB hard cap
export const MARKET_CAP_MAX_MULTIPLIER = 1.0;
export const MARKET_CAP_MIN_MULTIPLIER = 0.55;
export const MAX_MARITIME_CHRONICLE = 6;
export const MAX_SPECULATION_ALERTS = 4;

export type MaritimeCommodityId = 'timber' | 'steel' | 'books' | 'components';

export const MARITIME_COMMODITY_IDS: readonly MaritimeCommodityId[] = [
  'timber',
  'steel',
  'books',
  'components',
] as const;

export interface MaritimeCommodityDef {
  readonly id: MaritimeCommodityId;
  readonly label: string;
  readonly baseValue: number;
  readonly saturationThreshold: number;
  readonly dailyRecoveryUnits: number;
  readonly baseGalleonStock: number;
}

export const MARITIME_COMMODITY_CATALOG: Readonly<
  Record<MaritimeCommodityId, MaritimeCommodityDef>
> = {
  timber: {
    id: 'timber',
    label: 'Bulk Timber',
    baseValue: 12,
    saturationThreshold: 180,
    dailyRecoveryUnits: 24,
    baseGalleonStock: 160,
  },
  steel: {
    id: 'steel',
    label: 'Forged Steel',
    baseValue: 28,
    saturationThreshold: 100,
    dailyRecoveryUnits: 14,
    baseGalleonStock: 95,
  },
  books: {
    id: 'books',
    label: 'Scholarly Books',
    baseValue: 46,
    saturationThreshold: 48,
    dailyRecoveryUnits: 7,
    baseGalleonStock: 36,
  },
  components: {
    id: 'components',
    label: 'Precision Components',
    baseValue: 74,
    saturationThreshold: 32,
    dailyRecoveryUnits: 5,
    baseGalleonStock: 26,
  },
};

export type ClimateTradeShockId =
  | 'calm_seas'
  | 'trade_wind_boom'
  | 'sea_fog_blockade'
  | 'harvest_glut'
  | 'iron_shortage';

export const CLIMATE_TRADE_SHOCK_IDS: readonly ClimateTradeShockId[] = [
  'calm_seas',
  'trade_wind_boom',
  'sea_fog_blockade',
  'harvest_glut',
  'iron_shortage',
] as const;

export interface ClimateTradeShockDef {
  readonly id: ClimateTradeShockId;
  readonly label: string;
  readonly summary: string;
  readonly arrivalDelayDelta: number;
  readonly stockMultiplier: number;
  readonly purseMultiplier: number;
  readonly raiderForceBonusPct: number;
  readonly commodityPriceMultipliers: Readonly<Record<MaritimeCommodityId, number>>;
}

export const CLIMATE_TRADE_SHOCK_CATALOG: Readonly<
  Record<ClimateTradeShockId, ClimateTradeShockDef>
> = {
  calm_seas: {
    id: 'calm_seas',
    label: 'Calm Seas',
    summary: 'Steady coastal currents keep merchant shipping and commodity prices balanced.',
    arrivalDelayDelta: 0,
    stockMultiplier: 1.0,
    purseMultiplier: 1.0,
    raiderForceBonusPct: 0,
    commodityPriceMultipliers: {
      timber: 1.0,
      steel: 1.0,
      books: 1.0,
      components: 1.0,
    },
  },
  trade_wind_boom: {
    id: 'trade_wind_boom',
    label: 'Trade Wind Boom',
    summary: 'Favorable seasonal trade winds bring larger merchant hulls, deeper silver purses, and brisker port calls.',
    arrivalDelayDelta: -1,
    stockMultiplier: 1.35,
    purseMultiplier: 1.35,
    raiderForceBonusPct: 0,
    commodityPriceMultipliers: {
      timber: 0.96,
      steel: 0.98,
      books: 1.04,
      components: 1.02,
    },
  },
  sea_fog_blockade: {
    id: 'sea_fog_blockade',
    label: 'Sea Fog Blockade',
    summary: 'Dense coastal fog slows merchant galleons, tightens port cargo, and conceals Viking longship approaches.',
    arrivalDelayDelta: 2,
    stockMultiplier: 0.72,
    purseMultiplier: 0.82,
    raiderForceBonusPct: 10,
    commodityPriceMultipliers: {
      timber: 1.12,
      steel: 1.14,
      books: 1.15,
      components: 1.18,
    },
  },
  harvest_glut: {
    id: 'harvest_glut',
    label: 'Harvest Glut',
    summary: 'Bumper mainland timber and grain yields flood coastal wharves, softening bulk raw-material prices.',
    arrivalDelayDelta: 0,
    stockMultiplier: 1.2,
    purseMultiplier: 1.05,
    raiderForceBonusPct: 0,
    commodityPriceMultipliers: {
      timber: 0.78,
      steel: 0.96,
      books: 1.0,
      components: 1.02,
    },
  },
  iron_shortage: {
    id: 'iron_shortage',
    label: 'Iron Shortage',
    summary: 'Collapsed mainland smelter output drives up forged steel and precision component prices across the strait.',
    arrivalDelayDelta: 1,
    stockMultiplier: 0.85,
    purseMultiplier: 1.1,
    raiderForceBonusPct: 5,
    commodityPriceMultipliers: {
      timber: 1.02,
      steel: 1.38,
      books: 1.0,
      components: 1.28,
    },
  },
};

export type FederationFactionId =
  | 'northern_federation'
  | 'hanseatic_league'
  | 'sunward_charter';

export const FEDERATION_FACTION_IDS: readonly FederationFactionId[] = [
  'northern_federation',
  'hanseatic_league',
  'sunward_charter',
] as const;

export const FEDERATION_FACTION_LABELS: Readonly<Record<FederationFactionId, string>> = {
  northern_federation: 'Northern Trade Federation',
  hanseatic_league: 'Hanseatic Coastal League',
  sunward_charter: 'Sunward Merchant Charter',
};

export type DiplomaticStance =
  | 'allied'
  | 'cordial'
  | 'neutral'
  | 'strained'
  | 'embargo';

export const DIPLOMATIC_STANCE_LABELS: Readonly<Record<DiplomaticStance, string>> = {
  allied: 'Allied',
  cordial: 'Cordial',
  neutral: 'Neutral',
  strained: 'Strained',
  embargo: 'Embargo',
};

export interface FederationFactionState {
  id: FederationFactionId;
  standing: number; // -100..100
  stance: DiplomaticStance;
}

export type GalleonTemplateId =
  | 'hanseatic_timber_cog'
  | 'ironclad_foundry_barge'
  | 'archivist_caravel'
  | 'freeport_guild_galleon';

export interface GalleonTemplateDef {
  readonly id: GalleonTemplateId;
  readonly name: string;
  readonly factionId: FederationFactionId;
  readonly baseStayDays: number;
  readonly baseSilverPurse: number;
  readonly stockWeights: Readonly<Record<MaritimeCommodityId, number>>;
  readonly buyPriceBias: Readonly<Record<MaritimeCommodityId, number>>;
  readonly sellPriceBias: Readonly<Record<MaritimeCommodityId, number>>;
}

export const GALLEON_TEMPLATES: readonly GalleonTemplateDef[] = [
  {
    id: 'hanseatic_timber_cog',
    name: 'Hanseatic Timber Cog',
    factionId: 'hanseatic_league',
    baseStayDays: 3,
    baseSilverPurse: 1650,
    stockWeights: { timber: 1.6, steel: 0.9, books: 0.6, components: 0.5 },
    buyPriceBias: { timber: 0.94, steel: 1.02, books: 1.05, components: 1.06 },
    sellPriceBias: { timber: 0.92, steel: 1.0, books: 1.02, components: 1.0 },
  },
  {
    id: 'ironclad_foundry_barge',
    name: 'Ironclad Foundry Barge',
    factionId: 'northern_federation',
    baseStayDays: 3,
    baseSilverPurse: 2100,
    stockWeights: { timber: 0.7, steel: 1.6, books: 0.5, components: 1.35 },
    buyPriceBias: { timber: 1.04, steel: 0.95, books: 1.05, components: 0.96 },
    sellPriceBias: { timber: 1.0, steel: 0.94, books: 1.0, components: 0.96 },
  },
  {
    id: 'archivist_caravel',
    name: 'Archivist Scholar Caravel',
    factionId: 'sunward_charter',
    baseStayDays: 2,
    baseSilverPurse: 1850,
    stockWeights: { timber: 0.5, steel: 0.6, books: 1.75, components: 1.25 },
    buyPriceBias: { timber: 1.05, steel: 1.04, books: 0.93, components: 0.98 },
    sellPriceBias: { timber: 0.98, steel: 1.0, books: 0.94, components: 1.02 },
  },
  {
    id: 'freeport_guild_galleon',
    name: 'Freeport Guild Galleon',
    factionId: 'northern_federation',
    baseStayDays: 4,
    baseSilverPurse: 2400,
    stockWeights: { timber: 1.15, steel: 1.15, books: 1.1, components: 1.1 },
    buyPriceBias: { timber: 1.0, steel: 1.0, books: 1.0, components: 1.0 },
    sellPriceBias: { timber: 1.0, steel: 1.0, books: 1.0, components: 1.0 },
  },
] as const;

const CAPTAIN_NAMES = [
  'Captain Henrik Lind',
  'Captain Astrid Solberg',
  'Captain Mateo Vance',
  'Captain Freja Holm',
  'Captain Rowan Mercer',
  'Captain Ingrid Vester',
] as const;

const VIKING_CLANS = [
  'Ironfjord Reavers',
  'Blackwake Longships',
  'Frosthelm Sea-Wolves',
  'Stormoar Raiders',
] as const;

const VIKING_WARLORDS = [
  'Jarl Torsten',
  'Shieldmaiden Sigrid',
  'Ulf Blood-Oar',
  'Ragnar Saltblade',
] as const;

export interface ActiveMerchantGalleon {
  id: GalleonTemplateId;
  name: string;
  captainName: string;
  factionId: FederationFactionId;
  arrivedDay: number;
  departureDay: number;
  silverPurse: number;
  stock: Record<MaritimeCommodityId, number>;
}

export interface ActiveVikingRaid {
  raidId: number;
  clanName: string;
  warlordName: string;
  longshipCount: number;
  /** Full un-nerfed raider combat power (never reduced by hidden handicaps). */
  raiderForce: number;
  arrivedDay: number;
  deadlineDay: number;
  tributeSilver: number;
  tributeCommodity: MaritimeCommodityId;
  tributeCommodityQty: number;
}

export type SpeculationAlertLevel =
  | 'normal'
  | 'elevated'
  | 'saturated'
  | 'crash_warning';

export interface MarketCommodityState {
  soldVolume: number;
  multiplier: number;
  alertLevel: SpeculationAlertLevel;
  lifetimeSold: number;
  lifetimeBought: number;
}

export interface SpeculationAlertEntry {
  day: number;
  commodity: MaritimeCommodityId;
  level: Exclude<SpeculationAlertLevel, 'normal'>;
  multiplier: number;
}

export interface ActiveClimateShock {
  id: ClimateTradeShockId;
  startedDay: number;
  remainingDays: number;
  intensity: number; // 1..3
}

export interface MaritimeChronicleEntry {
  day: number;
  category: 'galleon' | 'viking' | 'market' | 'climate' | 'diplomacy';
  text: string;
}

export interface MaritimeTradePoliticsState {
  seed: number;
  rngState: number;
  day: number;
  activeGalleon: ActiveMerchantGalleon | null;
  nextGalleonArrivalDay: number;
  galleonRotationIndex: number;
  activeVikingRaid: ActiveVikingRaid | null;
  nextVikingRaidDay: number;
  nextRaidId: number;
  raiderBoldness: number; // 0..10
  raidsRepelled: number;
  raidsParleyed: number;
  raidsLost: number;
  activeShock: ActiveClimateShock;
  market: Record<MaritimeCommodityId, MarketCommodityState>;
  factions: Record<FederationFactionId, FederationFactionState>;
  speculationAlerts: SpeculationAlertEntry[];
  chronicle: MaritimeChronicleEntry[];
}

export interface ColonyMaritimeInventory {
  silver: number;
  timber: number;
  steel: number;
  books: number;
  components: number;
}

export interface CommodityQuote {
  commodity: MaritimeCommodityId;
  label: string;
  buyPrice: number;
  sellPrice: number;
  marketCapMultiplier: number;
  alertLevel: SpeculationAlertLevel;
  galleonStock: number;
  embargoed: boolean;
}

export interface ExecuteMaritimeTradeInput {
  side: 'buy' | 'sell';
  commodity: MaritimeCommodityId;
  quantity: number;
  inventory: ColonyMaritimeInventory;
  day?: number;
}

export type MaritimeTradeRejectReason =
  | 'no_galleon_docked'
  | 'invalid_quantity'
  | 'faction_embargo'
  | 'insufficient_colony_silver'
  | 'insufficient_galleon_stock'
  | 'insufficient_colony_commodity'
  | 'insufficient_galleon_silver';

export interface ExecuteMaritimeTradeResult {
  ok: boolean;
  reason?: MaritimeTradeRejectReason;
  side: 'buy' | 'sell';
  commodity: MaritimeCommodityId;
  quantity: number;
  totalSilver: number;
  averageUnitPrice: number;
  multiplierBefore: number;
  multiplierAfter: number;
  speculationAlertRaised: boolean;
  summary: string;
}

export type VikingParleyChoice =
  | 'pay_tribute'
  | 'defend_clash'
  | 'federation_escort';

export interface ResolveVikingParleyInput {
  choice: VikingParleyChoice;
  inventory: ColonyMaritimeInventory;
  colonyDefensePower?: number;
  coastalTurretBonus?: number;
  day?: number;
}

export type VikingParleyRejectReason =
  | 'no_active_raid'
  | 'insufficient_tribute'
  | 'escort_unavailable'
  | 'insufficient_escort_fee';

export interface ResolveVikingParleyResult {
  ok: boolean;
  reason?: VikingParleyRejectReason;
  choice: VikingParleyChoice;
  outcome: 'tribute_paid' | 'raiders_repelled' | 'coast_breached' | 'rejected';
  effectiveRaiderForce: number;
  effectiveDefensePower: number;
  defenderCasualties: number;
  silverDelta: number;
  commodityDelta: Partial<Record<MaritimeCommodityId, number>>;
  summary: string;
}

export interface StepMaritimeDayInput {
  day?: number;
  colonyWealth?: number;
  colonyDefensePower?: number;
  colonyInventory?: ColonyMaritimeInventory;
  forceShockId?: ClimateTradeShockId;
}

export interface StepMaritimeDayResult {
  day: number;
  galleonArrived: boolean;
  galleonDeparted: boolean;
  vikingRaidSpawned: boolean;
  vikingAutoClashed: boolean;
  shockChanged: boolean;
  activeShockId: ClimateTradeShockId;
  diplomaticShifts: Array<{
    factionId: FederationFactionId;
    from: DiplomaticStance;
    to: DiplomaticStance;
  }>;
  events: string[];
}

// ============================================================================
// Pure Deterministic PRNG & Math Helpers (Zero Non-Seeded Randomness)
// ============================================================================

function normalizeSeed(seed: number): number {
  const n = Math.trunc(Number.isFinite(seed) ? seed : 1) >>> 0;
  return n === 0 ? 0x6d2b79f5 : n;
}

function nextRand(state: MaritimeTradePoliticsState): number {
  let t = (state.rngState + 0x6d2b79f5) >>> 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function nextInt(
  state: MaritimeTradePoliticsState,
  minInclusive: number,
  maxInclusive: number
): number {
  if (maxInclusive <= minInclusive) return minInclusive;
  const span = maxInclusive - minInclusive + 1;
  return minInclusive + Math.floor(nextRand(state) * span);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export function deriveDiplomaticStance(standing: number): DiplomaticStance {
  if (standing >= 55) return 'allied';
  if (standing >= 15) return 'cordial';
  if (standing >= -19) return 'neutral';
  if (standing >= -54) return 'strained';
  return 'embargo';
}

function getStancePriceModifiers(stance: DiplomaticStance): {
  buyMod: number;
  sellMod: number;
} {
  switch (stance) {
    case 'allied':
      return { buyMod: 0.94, sellMod: 1.04 };
    case 'cordial':
      return { buyMod: 0.98, sellMod: 1.01 };
    case 'neutral':
      return { buyMod: 1.0, sellMod: 1.0 };
    case 'strained':
      return { buyMod: 1.12, sellMod: 0.92 };
    case 'embargo':
      return { buyMod: 1.3, sellMod: 0.78 };
  }
}

function computeMarketCapMultiplierFromVolume(
  commodity: MaritimeCommodityId,
  soldVolume: number
): number {
  const def = MARITIME_COMMODITY_CATALOG[commodity];
  const ratio = clamp(Math.max(0, soldVolume) / def.saturationThreshold, 0, 1);
  const raw =
    MARKET_CAP_MAX_MULTIPLIER -
    (MARKET_CAP_MAX_MULTIPLIER - MARKET_CAP_MIN_MULTIPLIER) * ratio;
  return round3(clamp(raw, MARKET_CAP_MIN_MULTIPLIER, MARKET_CAP_MAX_MULTIPLIER));
}

function deriveSpeculationAlertLevel(multiplier: number): SpeculationAlertLevel {
  if (multiplier <= 0.58) return 'crash_warning';
  if (multiplier <= 0.70) return 'saturated';
  if (multiplier <= 0.85) return 'elevated';
  return 'normal';
}

function pushChronicle(
  state: MaritimeTradePoliticsState,
  day: number,
  category: MaritimeChronicleEntry['category'],
  text: string
): void {
  state.chronicle.push({ day, category, text });
  if (state.chronicle.length > MAX_MARITIME_CHRONICLE) {
    state.chronicle.splice(0, state.chronicle.length - MAX_MARITIME_CHRONICLE);
  }
}

function pushSpeculationAlert(
  state: MaritimeTradePoliticsState,
  day: number,
  commodity: MaritimeCommodityId,
  level: Exclude<SpeculationAlertLevel, 'normal'>,
  multiplier: number
): void {
  state.speculationAlerts.push({ day, commodity, level, multiplier });
  if (state.speculationAlerts.length > MAX_SPECULATION_ALERTS) {
    state.speculationAlerts.splice(
      0,
      state.speculationAlerts.length - MAX_SPECULATION_ALERTS
    );
  }
}

function adjustFactionStanding(
  state: MaritimeTradePoliticsState,
  factionId: FederationFactionId,
  delta: number
): { changed: boolean; from: DiplomaticStance; to: DiplomaticStance } {
  const faction = state.factions[factionId];
  const prev = faction.stance;
  faction.standing = clamp(Math.round(faction.standing + delta), -100, 100);
  faction.stance = deriveDiplomaticStance(faction.standing);
  return { changed: prev !== faction.stance, from: prev, to: faction.stance };
}

function getTemplateById(id: GalleonTemplateId): GalleonTemplateDef {
  return (
    GALLEON_TEMPLATES.find((t) => t.id === id) ?? GALLEON_TEMPLATES[0]
  );
}

function spawnMerchantGalleon(
  state: MaritimeTradePoliticsState,
  day: number
): ActiveMerchantGalleon {
  const template =
    GALLEON_TEMPLATES[state.galleonRotationIndex % GALLEON_TEMPLATES.length];
  state.galleonRotationIndex += 1;

  const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[state.activeShock.id];
  const captainName =
    CAPTAIN_NAMES[nextInt(state, 0, CAPTAIN_NAMES.length - 1)];

  const stayDays = Math.max(
    2,
    template.baseStayDays + (state.activeShock.id === 'trade_wind_boom' ? 1 : 0)
  );
  const silverPurse = Math.max(
    400,
    Math.round(
      template.baseSilverPurse *
        shockDef.purseMultiplier *
        (0.92 + nextRand(state) * 0.16)
    )
  );

  const stock: Record<MaritimeCommodityId, number> = {
    timber: 0,
    steel: 0,
    books: 0,
    components: 0,
  };

  for (const id of MARITIME_COMMODITY_IDS) {
    const def = MARITIME_COMMODITY_CATALOG[id];
    const shockStockMod =
      state.activeShock.id === 'iron_shortage' &&
      (id === 'steel' || id === 'components')
        ? 0.55
        : state.activeShock.id === 'harvest_glut' && id === 'timber'
          ? 1.45
          : shockDef.stockMultiplier;
    const jitter = 0.88 + nextRand(state) * 0.24;
    stock[id] = Math.max(
      4,
      Math.round(
        def.baseGalleonStock * template.stockWeights[id] * shockStockMod * jitter
      )
    );
  }

  const galleon: ActiveMerchantGalleon = {
    id: template.id,
    name: template.name,
    captainName,
    factionId: template.factionId,
    arrivedDay: day,
    departureDay: day + stayDays,
    silverPurse,
    stock,
  };

  state.activeGalleon = galleon;
  return galleon;
}

function spawnVikingRaid(
  state: MaritimeTradePoliticsState,
  day: number,
  colonyWealth: number
): ActiveVikingRaid {
  const clanName = VIKING_CLANS[nextInt(state, 0, VIKING_CLANS.length - 1)];
  const warlordName =
    VIKING_WARLORDS[nextInt(state, 0, VIKING_WARLORDS.length - 1)];

  const wealthTier = Math.min(4, Math.floor(Math.max(0, colonyWealth) / 1500));
  const longshipCount = clamp(
    1 + Math.floor(day / 12) + Math.floor(state.raiderBoldness / 3) + Math.floor(wealthTier / 2),
    1,
    6
  );

  // Full un-nerfed raider force: scales cleanly with longships, day, and boldness.
  const raiderForce = Math.round(
    42 +
      longshipCount * 28 +
      Math.min(60, Math.floor(day * 1.4)) +
      state.raiderBoldness * 6 +
      nextInt(state, 0, 12)
  );

  const tributeCommodity =
    MARITIME_COMMODITY_IDS[nextInt(state, 0, MARITIME_COMMODITY_IDS.length - 1)];
  const commodityDef = MARITIME_COMMODITY_CATALOG[tributeCommodity];
  const tributeSilver = Math.max(
    180,
    Math.round(160 + longshipCount * 115 + state.raiderBoldness * 25)
  );
  const tributeCommodityQty = Math.max(
    4,
    Math.round((120 + longshipCount * 60) / commodityDef.baseValue)
  );

  const raid: ActiveVikingRaid = {
    raidId: state.nextRaidId,
    clanName,
    warlordName,
    longshipCount,
    raiderForce,
    arrivedDay: day,
    deadlineDay: day + 2,
    tributeSilver,
    tributeCommodity,
    tributeCommodityQty,
  };
  state.nextRaidId += 1;
  state.activeVikingRaid = raid;
  return raid;
}

// ============================================================================
// Public API — State Creation & Market-Cap Multiplier
// ============================================================================

export function createMaritimeTradePoliticsState(
  seed = 4404,
  startDay = 1
): MaritimeTradePoliticsState {
  const normalizedSeed = normalizeSeed(seed);
  const day = Math.max(1, Math.trunc(startDay));

  const createMarketEntry = (): MarketCommodityState => ({
    soldVolume: 0,
    multiplier: MARKET_CAP_MAX_MULTIPLIER,
    alertLevel: 'normal',
    lifetimeSold: 0,
    lifetimeBought: 0,
  });

  const state: MaritimeTradePoliticsState = {
    seed: normalizedSeed,
    rngState: normalizedSeed,
    day,
    activeGalleon: null,
    nextGalleonArrivalDay: day,
    galleonRotationIndex: 0,
    activeVikingRaid: null,
    nextVikingRaidDay: day + 5,
    nextRaidId: 1,
    raiderBoldness: 1,
    raidsRepelled: 0,
    raidsParleyed: 0,
    raidsLost: 0,
    activeShock: {
      id: 'calm_seas',
      startedDay: day,
      remainingDays: 4,
      intensity: 1,
    },
    market: {
      timber: createMarketEntry(),
      steel: createMarketEntry(),
      books: createMarketEntry(),
      components: createMarketEntry(),
    },
    factions: {
      northern_federation: {
        id: 'northern_federation',
        standing: 18,
        stance: deriveDiplomaticStance(18),
      },
      hanseatic_league: {
        id: 'hanseatic_league',
        standing: 10,
        stance: deriveDiplomaticStance(10),
      },
      sunward_charter: {
        id: 'sunward_charter',
        standing: 5,
        stance: deriveDiplomaticStance(5),
      },
    },
    speculationAlerts: [],
    chronicle: [],
  };

  // Dock an initial rotating merchant galleon on day 1 so coastal commerce is live immediately.
  const firstGalleon = spawnMerchantGalleon(state, day);
  pushChronicle(
    state,
    day,
    'galleon',
    `${firstGalleon.name} under ${firstGalleon.captainName} anchored at the wharf.`
  );

  return state;
}

export function getCommodityMarketCapMultiplier(
  state: MaritimeTradePoliticsState,
  commodity: MaritimeCommodityId
): number {
  const entry = state.market[commodity];
  return computeMarketCapMultiplierFromVolume(commodity, entry.soldVolume);
}

/**
 * Compute fair zero-arbitrage buy/sell unit prices for a commodity.
 * Strictly enforces buyPrice > sellPrice across ALL commodities, market-cap
 * states, climate shocks, diplomatic stances, and galleon templates.
 */
export function getCommodityQuote(
  state: MaritimeTradePoliticsState,
  commodity: MaritimeCommodityId,
  overrideGalleon?: ActiveMerchantGalleon | null
): CommodityQuote {
  const def = MARITIME_COMMODITY_CATALOG[commodity];
  const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[state.activeShock.id];
  const galleon =
    overrideGalleon !== undefined ? overrideGalleon : state.activeGalleon;

  const factionId: FederationFactionId =
    galleon?.factionId ?? 'northern_federation';
  const faction = state.factions[factionId];
  const stanceMods = getStancePriceModifiers(faction.stance);

  const template = galleon ? getTemplateById(galleon.id) : null;
  const galleonBuyBias = template ? template.buyPriceBias[commodity] : 1.0;
  const galleonSellBias = template ? template.sellPriceBias[commodity] : 1.0;

  const capMultiplier = getCommodityMarketCapMultiplier(state, commodity);
  const alertLevel = deriveSpeculationAlertLevel(capMultiplier);
  const regionalBase =
    def.baseValue * shockDef.commodityPriceMultipliers[commodity];

  let buyPrice = Math.max(
    2,
    Math.round(regionalBase * 1.24 * stanceMods.buyMod * galleonBuyBias)
  );
  const rawSellPrice = Math.max(
    1,
    Math.floor(
      regionalBase *
        0.76 *
        stanceMods.sellMod *
        galleonSellBias *
        capMultiplier
    )
  );

  // Hard zero-arbitrage invariant: merchant sellback ALWAYS sits at least 15%
  // (and at least 1 silver) strictly below merchant buyPrice.
  const maxAllowedSell = Math.max(
    1,
    buyPrice - Math.max(1, Math.ceil(buyPrice * 0.15))
  );
  const sellPrice = Math.min(rawSellPrice, maxAllowedSell);
  if (buyPrice <= sellPrice) {
    buyPrice = sellPrice + 1;
  }

  return {
    commodity,
    label: def.label,
    buyPrice,
    sellPrice,
    marketCapMultiplier: capMultiplier,
    alertLevel,
    galleonStock: galleon ? galleon.stock[commodity] : 0,
    embargoed: faction.stance === 'embargo',
  };
}

// ============================================================================
// Public API — Maritime Trade Execution (Zero-Arbitrage & Saturation-Aware)
// ============================================================================

export function executeMaritimeTrade(
  state: MaritimeTradePoliticsState,
  input: ExecuteMaritimeTradeInput
): ExecuteMaritimeTradeResult {
  const { side, commodity, inventory } = input;
  const qty = Math.trunc(input.quantity);
  const day = input.day !== undefined ? Math.max(state.day, Math.trunc(input.day)) : state.day;
  const multBefore = getCommodityMarketCapMultiplier(state, commodity);

  const reject = (
    reason: MaritimeTradeRejectReason,
    summary: string
  ): ExecuteMaritimeTradeResult => ({
    ok: false,
    reason,
    side,
    commodity,
    quantity: 0,
    totalSilver: 0,
    averageUnitPrice: 0,
    multiplierBefore: multBefore,
    multiplierAfter: multBefore,
    speculationAlertRaised: false,
    summary,
  });

  if (!Number.isFinite(qty) || qty <= 0) {
    return reject('invalid_quantity', 'Trade quantity must be a positive whole number.');
  }

  const galleon = state.activeGalleon;
  if (!galleon) {
    return reject('no_galleon_docked', 'No merchant galleon is currently anchored at the wharf.');
  }

  const faction = state.factions[galleon.factionId];
  if (faction.stance === 'embargo') {
    return reject(
      'faction_embargo',
      `${FEDERATION_FACTION_LABELS[galleon.factionId]} has enforced a maritime trade embargo.`
    );
  }

  const commodityDef = MARITIME_COMMODITY_CATALOG[commodity];
  const marketEntry = state.market[commodity];

  if (side === 'buy') {
    if (galleon.stock[commodity] < qty) {
      return reject(
        'insufficient_galleon_stock',
        `${galleon.name} only carries ${galleon.stock[commodity]} units of ${commodityDef.label}.`
      );
    }

    const quote = getCommodityQuote(state, commodity, galleon);
    const totalCost = quote.buyPrice * qty;
    if (inventory.silver < totalCost) {
      return reject(
        'insufficient_colony_silver',
        `Need ${totalCost} silver to purchase ${qty} ${commodityDef.label} (have ${inventory.silver}).`
      );
    }

    // Commit atomic buy
    inventory.silver -= totalCost;
    inventory[commodity] += qty;
    galleon.stock[commodity] -= qty;
    galleon.silverPurse += totalCost;

    // Buying modestly relieves domestic oversupply (never exceeds 1.0 cap)
    marketEntry.soldVolume = Math.max(0, marketEntry.soldVolume - Math.floor(qty * 0.35));
    marketEntry.multiplier = computeMarketCapMultiplierFromVolume(
      commodity,
      marketEntry.soldVolume
    );
    marketEntry.alertLevel = deriveSpeculationAlertLevel(marketEntry.multiplier);
    marketEntry.lifetimeBought += qty;

    if (totalCost >= 150) {
      adjustFactionStanding(state, galleon.factionId, Math.min(4, Math.floor(totalCost / 250) + 1));
    }

    const summary = `Purchased ${qty} ${commodityDef.label} from ${galleon.name} for ${totalCost} silver (${quote.buyPrice} each).`;
    pushChronicle(state, day, 'galleon', summary);

    return {
      ok: true,
      side,
      commodity,
      quantity: qty,
      totalSilver: totalCost,
      averageUnitPrice: quote.buyPrice,
      multiplierBefore: multBefore,
      multiplierAfter: marketEntry.multiplier,
      speculationAlertRaised: false,
      summary,
    };
  }

  // side === 'sell'
  if (inventory[commodity] < qty) {
    return reject(
      'insufficient_colony_commodity',
      `Colony only holds ${inventory[commodity]} units of ${commodityDef.label}.`
    );
  }

  // Price each unit along the saturation curve so single-click bulk dumping
  // cannot bypass the Norland market-cap multiplier drop!
  let simulatedVolume = marketEntry.soldVolume;
  let totalRevenue = 0;
  const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[state.activeShock.id];
  const stanceMods = getStancePriceModifiers(faction.stance);
  const template = getTemplateById(galleon.id);
  const regionalBase =
    commodityDef.baseValue * shockDef.commodityPriceMultipliers[commodity];
  const unitBuyPrice = Math.max(
    2,
    Math.round(
      regionalBase * 1.24 * stanceMods.buyMod * template.buyPriceBias[commodity]
    )
  );
  const maxAllowedSell = Math.max(
    1,
    unitBuyPrice - Math.max(1, Math.ceil(unitBuyPrice * 0.15))
  );

  for (let i = 0; i < qty; i += 1) {
    const stepMult = computeMarketCapMultiplierFromVolume(
      commodity,
      simulatedVolume
    );
    const rawStepSell = Math.max(
      1,
      Math.floor(
        regionalBase *
          0.76 *
          stanceMods.sellMod *
          template.sellPriceBias[commodity] *
          stepMult
      )
    );
    const stepSell = Math.min(rawStepSell, maxAllowedSell);
    totalRevenue += stepSell;
    simulatedVolume += 1;
  }

  if (galleon.silverPurse < totalRevenue) {
    return reject(
      'insufficient_galleon_silver',
      `${galleon.name} only holds ${galleon.silverPurse} silver in its purse (sale requires ${totalRevenue}).`
    );
  }

  // Commit atomic sell
  const prevAlert = marketEntry.alertLevel;
  inventory[commodity] -= qty;
  inventory.silver += totalRevenue;
  galleon.stock[commodity] += qty;
  galleon.silverPurse -= totalRevenue;

  marketEntry.soldVolume = simulatedVolume;
  marketEntry.multiplier = computeMarketCapMultiplierFromVolume(
    commodity,
    marketEntry.soldVolume
  );
  marketEntry.alertLevel = deriveSpeculationAlertLevel(marketEntry.multiplier);
  marketEntry.lifetimeSold += qty;

  let speculationAlertRaised = false;
  if (
    marketEntry.alertLevel !== 'normal' &&
    marketEntry.alertLevel !== prevAlert
  ) {
    speculationAlertRaised = true;
    pushSpeculationAlert(
      state,
      day,
      commodity,
      marketEntry.alertLevel,
      marketEntry.multiplier
    );

    const friction =
      marketEntry.alertLevel === 'crash_warning'
        ? -6
        : marketEntry.alertLevel === 'saturated'
          ? -3
          : -1;
    adjustFactionStanding(state, galleon.factionId, friction);

    const pct = Math.round(marketEntry.multiplier * 100);
    pushChronicle(
      state,
      day,
      'market',
      `Speculation alert: ${commodityDef.label} market cap fell to ${pct}% after heavy coastal dumping.`
    );
  } else if (totalRevenue >= 150) {
    adjustFactionStanding(state, galleon.factionId, 1);
  }

  const avgPrice = round3(totalRevenue / qty);
  const summary = `Sold ${qty} ${commodityDef.label} to ${galleon.name} for ${totalRevenue} silver (avg ${avgPrice} each).`;
  pushChronicle(state, day, 'galleon', summary);

  return {
    ok: true,
    side,
    commodity,
    quantity: qty,
    totalSilver: totalRevenue,
    averageUnitPrice: avgPrice,
    multiplierBefore: multBefore,
    multiplierAfter: marketEntry.multiplier,
    speculationAlertRaised,
    summary,
  };
}

// ============================================================================
// Public API — Viking Longship Parley & Full-Strength Defense Clash
// ============================================================================

export function resolveVikingParley(
  state: MaritimeTradePoliticsState,
  input: ResolveVikingParleyInput
): ResolveVikingParleyResult {
  const raid = state.activeVikingRaid;
  const { choice, inventory } = input;
  const day = input.day !== undefined ? Math.max(state.day, Math.trunc(input.day)) : state.day;

  if (!raid) {
    return {
      ok: false,
      reason: 'no_active_raid',
      choice,
      outcome: 'rejected',
      effectiveRaiderForce: 0,
      effectiveDefensePower: 0,
      defenderCasualties: 0,
      silverDelta: 0,
      commodityDelta: {},
      summary: 'No Viking longships are currently threatening the coast.',
    };
  }

  const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[state.activeShock.id];
  // ZERO enemy nerfs: raiderForce is NEVER lowered below its base strength.
  const effectiveRaiderForce = Math.max(
    raid.raiderForce,
    Math.ceil(raid.raiderForce * (1 + shockDef.raiderForceBonusPct / 100))
  );
  const tributeLabel = MARITIME_COMMODITY_CATALOG[raid.tributeCommodity].label;

  if (choice === 'pay_tribute') {
    if (
      inventory.silver < raid.tributeSilver ||
      inventory[raid.tributeCommodity] < raid.tributeCommodityQty
    ) {
      return {
        ok: false,
        reason: 'insufficient_tribute',
        choice,
        outcome: 'rejected',
        effectiveRaiderForce,
        effectiveDefensePower: 0,
        defenderCasualties: 0,
        silverDelta: 0,
        commodityDelta: {},
        summary: `Tribute requires ${raid.tributeSilver} silver and ${raid.tributeCommodityQty} ${tributeLabel}.`,
      };
    }

    inventory.silver -= raid.tributeSilver;
    inventory[raid.tributeCommodity] -= raid.tributeCommodityQty;
    state.activeVikingRaid = null;
    state.raidsParleyed += 1;
    state.raiderBoldness = clamp(state.raiderBoldness + 1, 0, 10);
    state.nextVikingRaidDay = day + nextInt(state, 5, 8);

    // Paying Danegeld mildly strains Northern Federation naval hawks.
    adjustFactionStanding(state, 'northern_federation', -2);

    const summary = `Parleyed with ${raid.warlordName} of the ${raid.clanName}, paying ${raid.tributeSilver} silver and ${raid.tributeCommodityQty} ${tributeLabel} to avert bloodshed.`;
    pushChronicle(state, day, 'viking', summary);

    return {
      ok: true,
      choice,
      outcome: 'tribute_paid',
      effectiveRaiderForce,
      effectiveDefensePower: 0,
      defenderCasualties: 0,
      silverDelta: -raid.tributeSilver,
      commodityDelta: { [raid.tributeCommodity]: -raid.tributeCommodityQty },
      summary,
    };
  }

  let escortBonus = 0;
  let escortFee = 0;

  if (choice === 'federation_escort') {
    const fed = state.factions.northern_federation;
    if (fed.stance !== 'allied' && fed.stance !== 'cordial') {
      return {
        ok: false,
        reason: 'escort_unavailable',
        choice,
        outcome: 'rejected',
        effectiveRaiderForce,
        effectiveDefensePower: 0,
        defenderCasualties: 0,
        silverDelta: 0,
        commodityDelta: {},
        summary:
          'Northern Trade Federation naval escort requires Cordial or Allied diplomatic standing.',
      };
    }

    escortFee = Math.max(90, Math.round(raid.tributeSilver * 0.65));
    if (inventory.silver < escortFee) {
      return {
        ok: false,
        reason: 'insufficient_escort_fee',
        choice,
        outcome: 'rejected',
        effectiveRaiderForce,
        effectiveDefensePower: 0,
        defenderCasualties: 0,
        silverDelta: 0,
        commodityDelta: {},
        summary: `Federation naval escort requires ${escortFee} silver (have ${inventory.silver}).`,
      };
    }

    inventory.silver -= escortFee;
    escortBonus = fed.stance === 'allied' ? 50 : 28;
  }

  // Full-strength defense clash (ZERO enemy nerfs).
  const baseDefense = Math.max(0, input.colonyDefensePower ?? 0);
  const turretBonus = Math.max(0, input.coastalTurretBonus ?? 0);
  const effectiveDefensePower = Math.round(baseDefense + turretBonus + escortBonus);

  // Deterministic defender execution roll (0.94..1.06); raiders keep 100%+ force.
  const defenseRoll = 0.94 + nextRand(state) * 0.12;
  const victory = effectiveDefensePower * defenseRoll >= effectiveRaiderForce;

  state.activeVikingRaid = null;
  state.nextVikingRaidDay = day + nextInt(state, 6, 9);

  if (victory) {
    state.raidsRepelled += 1;
    state.raiderBoldness = clamp(state.raiderBoldness - 1, 0, 10);

    const pressureRatio = effectiveRaiderForce / Math.max(1, effectiveDefensePower);
    const defenderCasualties = Math.max(0, Math.round(pressureRatio * 2));
    const salvageSilver = Math.round(45 + raid.longshipCount * 22);
    const salvageSteel = Math.round(4 + raid.longshipCount * 3);

    inventory.silver += salvageSilver;
    inventory.steel += salvageSteel;

    adjustFactionStanding(state, 'northern_federation', 5);
    adjustFactionStanding(state, 'hanseatic_league', 3);

    const escortNote =
      choice === 'federation_escort' ? ' alongside Federation warships' : '';
    const summary = `Coastal defenders${escortNote} repelled ${raid.warlordName}'s ${raid.longshipCount} longships (force ${effectiveRaiderForce} vs defense ${effectiveDefensePower}), salvaging ${salvageSilver} silver and ${salvageSteel} Forged Steel.`;
    pushChronicle(state, day, 'viking', summary);

    return {
      ok: true,
      choice,
      outcome: 'raiders_repelled',
      effectiveRaiderForce,
      effectiveDefensePower,
      defenderCasualties,
      silverDelta: salvageSilver - escortFee,
      commodityDelta: { steel: salvageSteel },
      summary,
    };
  }

  // Raiders breach the coast and seize real plunder (clamped to available inventory).
  state.raidsLost += 1;
  state.raiderBoldness = clamp(state.raiderBoldness + 1, 0, 10);

  const silverPlunder = Math.min(
    inventory.silver,
    Math.round(raid.tributeSilver * 1.35)
  );
  const commodityPlunder = Math.min(
    inventory[raid.tributeCommodity],
    Math.round(raid.tributeCommodityQty * 1.25)
  );
  inventory.silver -= silverPlunder;
  inventory[raid.tributeCommodity] -= commodityPlunder;

  const defenderCasualties = Math.max(
    2,
    Math.round((effectiveRaiderForce - effectiveDefensePower * 0.5) / 20)
  );

  adjustFactionStanding(state, 'northern_federation', -3);

  const summary = `${raid.warlordName}'s ${raid.clanName} breached coastal defenses (force ${effectiveRaiderForce} vs defense ${effectiveDefensePower}), plundering ${silverPlunder} silver and ${commodityPlunder} ${tributeLabel}.`;
  pushChronicle(state, day, 'viking', summary);

  return {
    ok: true,
    choice,
    outcome: 'coast_breached',
    effectiveRaiderForce,
    effectiveDefensePower,
    defenderCasualties,
    silverDelta: -(silverPlunder + escortFee),
    commodityDelta: { [raid.tributeCommodity]: -commodityPlunder },
    summary,
  };
}

// ============================================================================
// Public API — Daily World Politics, Climate Shocks & Maritime Tick
// ============================================================================

export function stepMaritimeTradePoliticsDay(
  state: MaritimeTradePoliticsState,
  input: StepMaritimeDayInput = {}
): StepMaritimeDayResult {
  const nextDay =
    input.day !== undefined
      ? Math.max(state.day + 1, Math.trunc(input.day))
      : state.day + 1;
  state.day = nextDay;

  const events: string[] = [];
  const diplomaticShifts: StepMaritimeDayResult['diplomaticShifts'] = [];
  let galleonArrived = false;
  let galleonDeparted = false;
  let vikingRaidSpawned = false;
  let vikingAutoClashed = false;
  let shockChanged = false;

  // 1. Natural Norland domestic market recovery (gradually clears oversupply)
  for (const id of MARITIME_COMMODITY_IDS) {
    const def = MARITIME_COMMODITY_CATALOG[id];
    const entry = state.market[id];
    if (entry.soldVolume > 0) {
      const recoveryBoost =
        state.activeShock.id === 'trade_wind_boom' ? 1.25 : 1.0;
      const recovered = Math.max(
        1,
        Math.round(def.dailyRecoveryUnits * recoveryBoost)
      );
      entry.soldVolume = Math.max(0, entry.soldVolume - recovered);
      entry.multiplier = computeMarketCapMultiplierFromVolume(
        id,
        entry.soldVolume
      );
      entry.alertLevel = deriveSpeculationAlertLevel(entry.multiplier);
    }
  }

  // 2. Regional Climate & Trade Shock progression
  if (input.forceShockId) {
    if (state.activeShock.id !== input.forceShockId) {
      shockChanged = true;
    }
    state.activeShock = {
      id: input.forceShockId,
      startedDay: nextDay,
      remainingDays: 4,
      intensity: input.forceShockId === 'calm_seas' ? 1 : 2,
    };
    const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[input.forceShockId];
    const msg = `Regional maritime shift: ${shockDef.label} settled across the strait.`;
    events.push(msg);
    pushChronicle(state, nextDay, 'climate', msg);
  } else {
    state.activeShock.remainingDays -= 1;
    if (state.activeShock.remainingDays <= 0) {
      const pool: readonly ClimateTradeShockId[] =
        state.activeShock.id === 'calm_seas'
          ? ['trade_wind_boom', 'sea_fog_blockade', 'harvest_glut', 'iron_shortage']
          : ['calm_seas', 'trade_wind_boom', 'sea_fog_blockade', 'harvest_glut', 'iron_shortage'];

      let chosen = pool[nextInt(state, 0, pool.length - 1)];
      if (chosen === state.activeShock.id) {
        chosen = 'calm_seas';
      }

      const duration = chosen === 'calm_seas' ? nextInt(state, 3, 5) : nextInt(state, 3, 4);
      const intensity = chosen === 'calm_seas' ? 1 : nextInt(state, 1, 3);
      state.activeShock = {
        id: chosen,
        startedDay: nextDay,
        remainingDays: duration,
        intensity,
      };
      shockChanged = true;

      const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[chosen];
      const msg = `Regional maritime shift: ${shockDef.label} began for ${duration} days.`;
      events.push(msg);
      pushChronicle(state, nextDay, 'climate', msg);

      // Climate shocks gently nudge world politics
      if (chosen === 'trade_wind_boom') {
        const shift = adjustFactionStanding(state, 'sunward_charter', 4);
        if (shift.changed) {
          diplomaticShifts.push({
            factionId: 'sunward_charter',
            from: shift.from,
            to: shift.to,
          });
        }
      } else if (chosen === 'iron_shortage') {
        const shift = adjustFactionStanding(state, 'northern_federation', -3);
        if (shift.changed) {
          diplomaticShifts.push({
            factionId: 'northern_federation',
            from: shift.from,
            to: shift.to,
          });
        }
      }
    }
  }

  // 3. Rotating Merchant Galleon departure & arrival
  const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[state.activeShock.id];
  if (state.activeGalleon && nextDay >= state.activeGalleon.departureDay) {
    const departedName = state.activeGalleon.name;
    state.activeGalleon = null;
    galleonDeparted = true;
    const baseGap = nextInt(state, 2, 3);
    const gap = Math.max(1, baseGap + shockDef.arrivalDelayDelta);
    state.nextGalleonArrivalDay = nextDay + gap;
    const msg = `${departedName} weighed anchor; next merchant hull expected in ${gap} days.`;
    events.push(msg);
    pushChronicle(state, nextDay, 'galleon', msg);
  }

  if (!state.activeGalleon && nextDay >= state.nextGalleonArrivalDay) {
    const galleon = spawnMerchantGalleon(state, nextDay);
    galleonArrived = true;
    const msg = `${galleon.name} (${FEDERATION_FACTION_LABELS[galleon.factionId]}) docked under ${galleon.captainName}.`;
    events.push(msg);
    pushChronicle(state, nextDay, 'galleon', msg);
  }

  // 4. Viking Longship Sea-Raider deadline & arrival
  if (state.activeVikingRaid && nextDay > state.activeVikingRaid.deadlineDay) {
    // Unanswered raiders automatically attack at full strength!
    const fallbackInventory: ColonyMaritimeInventory = input.colonyInventory ?? {
      silver: 0,
      timber: 0,
      steel: 0,
      books: 0,
      components: 0,
    };
    const clash = resolveVikingParley(state, {
      choice: 'defend_clash',
      inventory: fallbackInventory,
      colonyDefensePower: input.colonyDefensePower ?? 0,
      coastalTurretBonus: 0,
      day: nextDay,
    });
    vikingAutoClashed = true;
    events.push(clash.summary);
  } else if (!state.activeVikingRaid && nextDay >= state.nextVikingRaidDay) {
    const raid = spawnVikingRaid(state, nextDay, input.colonyWealth ?? 1200);
    vikingRaidSpawned = true;
    const tributeLabel = MARITIME_COMMODITY_CATALOG[raid.tributeCommodity].label;
    const msg = `Viking longships sighted: ${raid.warlordName} (${raid.clanName}, ${raid.longshipCount} hulls, force ${raid.raiderForce}) demands ${raid.tributeSilver} silver and ${raid.tributeCommodityQty} ${tributeLabel} by Day ${raid.deadlineDay}.`;
    events.push(msg);
    pushChronicle(state, nextDay, 'viking', msg);
  }

  // 5. Emergent World Politics periodic diplomatic drift
  if (nextDay % 4 === 0) {
    const factionId =
      FEDERATION_FACTION_IDS[nextInt(state, 0, FEDERATION_FACTION_IDS.length - 1)];
    const drift = nextInt(state, -3, 4);
    if (drift !== 0) {
      const shift = adjustFactionStanding(state, factionId, drift);
      if (shift.changed) {
        diplomaticShifts.push({
          factionId,
          from: shift.from,
          to: shift.to,
        });
        const msg = `${FEDERATION_FACTION_LABELS[factionId]} shifted diplomatic stance from ${DIPLOMATIC_STANCE_LABELS[shift.from]} to ${DIPLOMATIC_STANCE_LABELS[shift.to]}.`;
        events.push(msg);
        pushChronicle(state, nextDay, 'diplomacy', msg);
      }
    }
  }

  return {
    day: nextDay,
    galleonArrived,
    galleonDeparted,
    vikingRaidSpawned,
    vikingAutoClashed,
    shockChanged,
    activeShockId: state.activeShock.id,
    diplomaticShifts,
    events,
  };
}

// ============================================================================
// Public API — Plain-English Chronicle & AI Mind Digests
// ============================================================================

export function formatMaritimeChronicleDigest(
  state: MaritimeTradePoliticsState
): string {
  const shockLabel = CLIMATE_TRADE_SHOCK_CATALOG[state.activeShock.id].label;
  const galleonLine = state.activeGalleon
    ? `${state.activeGalleon.name} anchored until Day ${state.activeGalleon.departureDay} (${state.activeGalleon.silverPurse} silver purse)`
    : `No merchant galleon docked (next arrival Day ${state.nextGalleonArrivalDay})`;

  const vikingLine = state.activeVikingRaid
    ? `Active Viking threat: ${state.activeVikingRaid.clanName} (${state.activeVikingRaid.longshipCount} longships, force ${state.activeVikingRaid.raiderForce})`
    : `Coast clear of Viking raiders (${state.raidsRepelled} repelled, ${state.raidsParleyed} parleyed)`;

  const satParts = MARITIME_COMMODITY_IDS.map((id) => {
    const label = MARITIME_COMMODITY_CATALOG[id].label;
    const pct = Math.round(getCommodityMarketCapMultiplier(state, id) * 100);
    return `${label} ${pct}%`;
  });

  const latest =
    state.chronicle.length > 0
      ? state.chronicle[state.chronicle.length - 1].text
      : 'Harbor watch established.';

  return [
    `Day ${state.day} Maritime Chronicle — Climate: ${shockLabel}.`,
    `Port: ${galleonLine}.`,
    `Coast: ${vikingLine}.`,
    `Market Caps: ${satParts.join(', ')}.`,
    `Latest: ${latest}`,
  ].join(' ');
}

export function buildMaritimeAiMindDigest(
  state: MaritimeTradePoliticsState
): string {
  const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[state.activeShock.id];
  const fedStanding = FEDERATION_FACTION_IDS.map((id) => {
    const f = state.factions[id];
    return `${FEDERATION_FACTION_LABELS[id]} (${DIPLOMATIC_STANCE_LABELS[f.stance]})`;
  }).join('; ');

  const saturated = MARITIME_COMMODITY_IDS.filter(
    (id) => state.market[id].alertLevel !== 'normal'
  ).map(
    (id) =>
      `${MARITIME_COMMODITY_CATALOG[id].label} at ${Math.round(
        getCommodityMarketCapMultiplier(state, id) * 100
      )}%`
  );

  const marketNote =
    saturated.length > 0
      ? `Speculation watch active on ${saturated.join(', ')}; throttle surplus dumping.`
      : 'Domestic commodity markets are balanced with no speculation pressure.';

  const priorityAction = state.activeVikingRaid
    ? `Urgent: decide parley tribute or coastal defense against ${state.activeVikingRaid.warlordName} before Day ${state.activeVikingRaid.deadlineDay}.`
    : state.activeGalleon
      ? `Opportunity: review fair-spread cargo on ${state.activeGalleon.name} before Day ${state.activeGalleon.departureDay}.`
      : `Standby: prepare harbor inventory for the next galleon on Day ${state.nextGalleonArrivalDay}.`;

  return [
    `Maritime Council Mind (Day ${state.day}): ${shockDef.label} active (${state.activeShock.remainingDays}d left).`,
    `Diplomacy: ${fedStanding}.`,
    marketNote,
    priorityAction,
  ].join(' ');
}

// ============================================================================
// Public API — Compact Lossless Serialization (< 2.5 KB)
// ============================================================================

interface CompactSavePayload {
  v: number;
  s: number;
  r: number;
  d: number;
  g:
    | [
        GalleonTemplateId,
        string,
        string,
        FederationFactionId,
        number,
        number,
        number,
        [number, number, number, number],
      ]
    | null;
  na: number;
  gi: number;
  vr:
    | [
        number,
        string,
        string,
        number,
        number,
        number,
        number,
        number,
        MaritimeCommodityId,
        number,
      ]
    | null;
  nr: number;
  nid: number;
  rb: number;
  st: [number, number, number];
  sh: [ClimateTradeShockId, number, number, number];
  m: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  f: [number, number, number];
  al: Array<[number, MaritimeCommodityId, Exclude<SpeculationAlertLevel, 'normal'>, number]>;
  ch: Array<[number, MaritimeChronicleEntry['category'], string]>;
}

export function serializeMaritimeTradePoliticsState(
  state: MaritimeTradePoliticsState
): string {
  const g = state.activeGalleon
    ? ([
        state.activeGalleon.id,
        state.activeGalleon.name,
        state.activeGalleon.captainName,
        state.activeGalleon.factionId,
        state.activeGalleon.arrivedDay,
        state.activeGalleon.departureDay,
        state.activeGalleon.silverPurse,
        [
          state.activeGalleon.stock.timber,
          state.activeGalleon.stock.steel,
          state.activeGalleon.stock.books,
          state.activeGalleon.stock.components,
        ],
      ] as CompactSavePayload['g'])
    : null;

  const vr = state.activeVikingRaid
    ? ([
        state.activeVikingRaid.raidId,
        state.activeVikingRaid.clanName,
        state.activeVikingRaid.warlordName,
        state.activeVikingRaid.longshipCount,
        state.activeVikingRaid.raiderForce,
        state.activeVikingRaid.arrivedDay,
        state.activeVikingRaid.deadlineDay,
        state.activeVikingRaid.tributeSilver,
        state.activeVikingRaid.tributeCommodity,
        state.activeVikingRaid.tributeCommodityQty,
      ] as CompactSavePayload['vr'])
    : null;

  const payload: CompactSavePayload = {
    v: MARITIME_SAVE_VERSION,
    s: state.seed,
    r: state.rngState,
    d: state.day,
    g,
    na: state.nextGalleonArrivalDay,
    gi: state.galleonRotationIndex,
    vr,
    nr: state.nextVikingRaidDay,
    nid: state.nextRaidId,
    rb: state.raiderBoldness,
    st: [state.raidsRepelled, state.raidsParleyed, state.raidsLost],
    sh: [
      state.activeShock.id,
      state.activeShock.startedDay,
      state.activeShock.remainingDays,
      state.activeShock.intensity,
    ],
    m: [
      [state.market.timber.soldVolume, state.market.timber.lifetimeSold, state.market.timber.lifetimeBought],
      [state.market.steel.soldVolume, state.market.steel.lifetimeSold, state.market.steel.lifetimeBought],
      [state.market.books.soldVolume, state.market.books.lifetimeSold, state.market.books.lifetimeBought],
      [state.market.components.soldVolume, state.market.components.lifetimeSold, state.market.components.lifetimeBought],
    ],
    f: [
      state.factions.northern_federation.standing,
      state.factions.hanseatic_league.standing,
      state.factions.sunward_charter.standing,
    ],
    al: state.speculationAlerts
      .slice(-MAX_SPECULATION_ALERTS)
      .map((a) => [a.day, a.commodity, a.level, a.multiplier]),
    ch: state.chronicle
      .slice(-MAX_MARITIME_CHRONICLE)
      .map((c) => [c.day, c.category, c.text.slice(0, 140)]),
  };

  let json = JSON.stringify(payload);
  // Safety valve: trim oldest chronicle lines only if ever near the 2.5 KB hard cap.
  const encoder = new TextEncoder();
  while (
    encoder.encode(json).length > MARITIME_MAX_SAVE_BYTES &&
    payload.ch.length > 0
  ) {
    payload.ch.shift();
    json = JSON.stringify(payload);
  }
  return json;
}

export function getMaritimeSaveBytes(state: MaritimeTradePoliticsState): number {
  const json = serializeMaritimeTradePoliticsState(state);
  return new TextEncoder().encode(json).length;
}

export function deserializeMaritimeTradePoliticsState(
  raw: string
): MaritimeTradePoliticsState {
  const parsed = JSON.parse(raw) as Partial<CompactSavePayload>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    parsed.v !== MARITIME_SAVE_VERSION ||
    typeof parsed.s !== 'number' ||
    typeof parsed.r !== 'number' ||
    typeof parsed.d !== 'number'
  ) {
    throw new Error('Invalid or unsupported MaritimeTradePolitics save payload.');
  }

  const activeGalleon: ActiveMerchantGalleon | null = parsed.g
    ? {
        id: parsed.g[0],
        name: parsed.g[1],
        captainName: parsed.g[2],
        factionId: parsed.g[3],
        arrivedDay: parsed.g[4],
        departureDay: parsed.g[5],
        silverPurse: parsed.g[6],
        stock: {
          timber: parsed.g[7][0],
          steel: parsed.g[7][1],
          books: parsed.g[7][2],
          components: parsed.g[7][3],
        },
      }
    : null;

  const activeVikingRaid: ActiveVikingRaid | null = parsed.vr
    ? {
        raidId: parsed.vr[0],
        clanName: parsed.vr[1],
        warlordName: parsed.vr[2],
        longshipCount: parsed.vr[3],
        raiderForce: parsed.vr[4],
        arrivedDay: parsed.vr[5],
        deadlineDay: parsed.vr[6],
        tributeSilver: parsed.vr[7],
        tributeCommodity: parsed.vr[8],
        tributeCommodityQty: parsed.vr[9],
      }
    : null;

  const mkMarket = (
    id: MaritimeCommodityId,
    tuple: [number, number, number]
  ): MarketCommodityState => {
    const soldVolume = Math.max(0, tuple[0]);
    const multiplier = computeMarketCapMultiplierFromVolume(id, soldVolume);
    return {
      soldVolume,
      multiplier,
      alertLevel: deriveSpeculationAlertLevel(multiplier),
      lifetimeSold: Math.max(0, tuple[1]),
      lifetimeBought: Math.max(0, tuple[2]),
    };
  };

  const mTuples = parsed.m ?? [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const fStandings = parsed.f ?? [18, 10, 5];
  const stTuple = parsed.st ?? [0, 0, 0];
  const shTuple = parsed.sh ?? ['calm_seas', parsed.d, 4, 1];

  return {
    seed: normalizeSeed(parsed.s),
    rngState: parsed.r >>> 0,
    day: Math.max(1, Math.trunc(parsed.d)),
    activeGalleon,
    nextGalleonArrivalDay: parsed.na ?? parsed.d,
    galleonRotationIndex: parsed.gi ?? 0,
    activeVikingRaid,
    nextVikingRaidDay: parsed.nr ?? parsed.d + 5,
    nextRaidId: parsed.nid ?? 1,
    raiderBoldness: clamp(parsed.rb ?? 1, 0, 10),
    raidsRepelled: stTuple[0],
    raidsParleyed: stTuple[1],
    raidsLost: stTuple[2],
    activeShock: {
      id: shTuple[0],
      startedDay: shTuple[1],
      remainingDays: shTuple[2],
      intensity: shTuple[3],
    },
    market: {
      timber: mkMarket('timber', mTuples[0]),
      steel: mkMarket('steel', mTuples[1]),
      books: mkMarket('books', mTuples[2]),
      components: mkMarket('components', mTuples[3]),
    },
    factions: {
      northern_federation: {
        id: 'northern_federation',
        standing: fStandings[0],
        stance: deriveDiplomaticStance(fStandings[0]),
      },
      hanseatic_league: {
        id: 'hanseatic_league',
        standing: fStandings[1],
        stance: deriveDiplomaticStance(fStandings[1]),
      },
      sunward_charter: {
        id: 'sunward_charter',
        standing: fStandings[2],
        stance: deriveDiplomaticStance(fStandings[2]),
      },
    },
    speculationAlerts: (parsed.al ?? []).map((a) => ({
      day: a[0],
      commodity: a[1],
      level: a[2],
      multiplier: a[3],
    })),
    chronicle: (parsed.ch ?? []).map((c) => ({
      day: c[0],
      category: c[1],
      text: c[2],
    })),
  };
}
