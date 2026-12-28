import React, { useMemo, useState } from 'react';
import {
  Anchor,
  Compass,
  Crown,
  Flame,
  Footprints,
  Landmark,
  Layers,
  MapPin,
  Navigation,
  Rocket,
  Route,
  Scale,
  Shield,
  Ship,
  Sparkles,
  Swords,
  Truck,
} from 'lucide-react';
import {
  getGrandWorldGeopoliticsSummary,
  planWorldExpeditionRoute,
  TRAVEL_MODE_SPECS,
  TREATY_STATUS_LABELS,
  WORLD_ARCHETYPE_LABELS,
  WORLD_COMMODITY_LABELS,
  WORLD_TERRAIN_LABELS,
  type ActiveWorldExpedition,
  type DiplomaticTreatyStatus,
  type GeopoliticsDiplomaticLink,
  type GrandWorldGeopoliticsSummary,
  type GrandWorldMapState,
  type SettlementIconKind,
  type TravelMode,
  type WorldCoord,
  type WorldExpeditionRoute,
  type WorldGeographicRegion,
  type WorldPointOfInterest,
  type WorldPower,
  type WorldPowerArchetype,
  type WorldRegionTile,
  type WorldSettlement,
  type WorldTerrainType,
} from '../game/systems/grandWorldMap';

// ============================================================================
// Public Types & View Model Contracts (Pure, Zero-Mutation)
// ============================================================================

export type GrandWorldLayerKey = 'terrainRegions' | 'clansBorders' | 'geopoliticsWars' | 'seaTradeLanes';

export interface GrandWorldMapLayers {
  terrainRegions: boolean;
  clansBorders: boolean;
  geopoliticsWars: boolean;
  seaTradeLanes: boolean;
}

export const DEFAULT_GRAND_WORLD_LAYERS: GrandWorldMapLayers = {
  terrainRegions: true,
  clansBorders: true,
  geopoliticsWars: true,
  seaTradeLanes: true,
};

export interface GrandWorldLayerControlMeta {
  key: GrandWorldLayerKey;
  label: string;
  shortLabel: string;
  description: string;
}

export const GRAND_WORLD_LAYER_CONTROLS: readonly GrandWorldLayerControlMeta[] = [
  {
    key: 'terrainRegions',
    label: 'Terrain & Regions',
    shortLabel: 'Terrain & Regions',
    description: 'Named frontier regions, relief peaks, forests, dunes, tundra, and specialty banners.',
  },
  {
    key: 'clansBorders',
    label: 'Clans & Borders',
    shortLabel: 'Clans & Borders',
    description: 'Translucent Clan and Kingdom territory washes with sovereign frontier borders.',
  },
  {
    key: 'geopoliticsWars',
    label: 'Geopolitics & Wars',
    shortLabel: 'Geopolitics & Wars',
    description: 'Live war fronts, alliances, trade pacts, vassalage, embargoes, and dynastic ties.',
  },
  {
    key: 'seaTradeLanes',
    label: 'Sea & Trade Lanes',
    shortLabel: 'Sea & Trade Lanes',
    description: 'Navigable rivers, dotted longship sea lanes, and overland caravan trade roads.',
  },
];

export type CartographicFeatureKind =
  | 'mountain_peaks'
  | 'pine_forest'
  | 'desert_dunes'
  | 'tundra_frost'
  | 'ancient_ruins'
  | 'river_reed'
  | 'plains_tuft'
  | 'none';

export type DiplomacySymbolKind =
  | 'war_swords'
  | 'alliance_banner'
  | 'trade_pact'
  | 'embargo_lock'
  | 'vassal_crown'
  | 'neutral_watch';

export type ExpeditionModeIconKind = 'boot' | 'horse' | 'longship' | 'rover' | 'pod';

export interface GrandWorldPoint {
  x: number;
  y: number;
}

export interface GrandWorldBorderSegment {
  x1: number;
  y1: number;
  mx: number;
  my: number;
  x2: number;
  y2: number;
}

export interface GrandWorldTerrainCellView {
  key: string;
  x: number;
  y: number;
  cx: number;
  cy: number;
  polygonPoints: string;
  terrain: WorldTerrainType;
  terrainLabel: string;
  regionId: string;
  ownerFactionId: string | null;
  ownerColorHex: string | null;
  isPlayerOwned: boolean;
  elevation: number;
  hasSeaLane: boolean;
  hasTradeRoad: boolean;
  isCoastalWater: boolean;
  isDeepOcean: boolean;
  landFeatureKind: CartographicFeatureKind;
  featureVariant: number;
  fillColor: string;
}

export interface GrandWorldRegionSpecialtyBadge {
  label: string;
  isPrimary: boolean;
}

export interface GrandWorldRegionView {
  id: string;
  name: string;
  climate: WorldGeographicRegion['climate'];
  climateLabel: string;
  description: string;
  dominantTerrain: WorldTerrainType;
  dominantTerrainLabel: string;
  accentColorHex: string;
  tileCount: number;
  anchor: WorldCoord;
  labelPos: GrandWorldPoint;
  specialtyBadges: GrandWorldRegionSpecialtyBadge[];
  landmarks: string[];
  localHazard: string;
  hazardRiskBonusPct: number;
  tradeBonusCommodityLabel: string;
  tradeBonusSummary: string;
  controllingFactionId: string | null;
  controllingFactionName: string;
  controllingClanName: string;
  controllingColorHex: string;
  settlementIds: string[];
  poiIds: string[];
  borderSegments: GrandWorldBorderSegment[];
  isSelected: boolean;
}

export interface GrandWorldClanTerritoryView {
  factionId: string;
  name: string;
  clanName: string;
  archetype: WorldPowerArchetype | 'player_colony';
  archetypeLabel: string;
  iconKind: SettlementIconKind;
  colorHex: string;
  isPlayer: boolean;
  bannerMotto: string;
  rulerLabel: string;
  rulerTrait: string;
  heirLabel: string;
  heirTrait: string;
  militaryPower: number;
  treasurySilver: number;
  playerStanding: number;
  playerTreaty: DiplomaticTreatyStatus;
  playerTreatyLabel: string;
  vassalOfName: string | null;
  tributeSilverPerCycle: number;
  activeWarCount: number;
  allianceCount: number;
  marriageCount: number;
  controlledTileCount: number;
  tileKeys: string[];
  borderSegments: GrandWorldBorderSegment[];
  centroid: GrandWorldPoint;
}

export interface GrandWorldSettlementView {
  id: string;
  name: string;
  factionId: string;
  factionName: string;
  clanName: string;
  colorHex: string;
  isPlayerHome: boolean;
  isCapital: boolean;
  razed: boolean;
  archetype: WorldPowerArchetype | 'player_colony';
  archetypeLabel: string;
  iconKind: SettlementIconKind;
  iconLabel: string;
  x: number;
  y: number;
  svgX: number;
  svgY: number;
  regionId: string;
  regionName: string;
  prosperity: number;
  garrisonStrength: number;
  hasPortAccess: boolean;
  hasRoadAccess: boolean;
  goodsSold: string[];
  goodsDemanded: string[];
  isSelected: boolean;
}

export interface GrandWorldPoiView {
  id: string;
  name: string;
  kind: WorldPointOfInterest['kind'];
  kindLabel: string;
  x: number;
  y: number;
  svgX: number;
  svgY: number;
  regionId: string;
  regionName: string;
  discovered: boolean;
  explored: boolean;
  dangerRating: number;
  requiresSeaAccess: boolean;
  rewardPreview: string[];
  loreBlurb: string;
}

export interface GrandWorldCorridorPath {
  id: string;
  kind: 'river' | 'sea_lane' | 'trade_road';
  d: string;
  midX: number;
  midY: number;
  angleDeg: number;
}

export interface GrandWorldExpeditionWaypointView {
  x: number;
  y: number;
  svgX: number;
  svgY: number;
  day: number;
  regionName: string;
  headline: string;
  encounterLabel: string;
  riskPct: number;
}

export interface GrandWorldExpeditionRouteView {
  id: string;
  label: string;
  purpose: ActiveWorldExpedition['purpose'];
  purposeLabel: string;
  mode: TravelMode;
  modeLabel: string;
  modeShortLabel: string;
  modeIconKind: ExpeditionModeIconKind;
  status: ActiveWorldExpedition['status'];
  statusLabel: string;
  origin: { x: number; y: number; svgX: number; svgY: number; label: string };
  destination: { x: number; y: number; svgX: number; svgY: number; label: string };
  waypoints: GrandWorldExpeditionWaypointView[];
  svgPathD: string;
  completedSvgPathD: string;
  currentMarker: { x: number; y: number; svgX: number; svgY: number };
  progressPct: number;
  totalDays: number;
  elapsedDays: number;
  etaDaysRemaining: number;
  etaLabel: string;
  chemfuelCost: number;
  usesSeaLanes: boolean;
  crossesHostileTerritory: boolean;
  partyCount: number;
}

export interface GrandWorldDiplomacyLinkView {
  id: string;
  factionAId: string;
  factionAName: string;
  factionAClan: string;
  factionBId: string;
  factionBName: string;
  factionBClan: string;
  status: DiplomaticTreatyStatus;
  statusLabel: string;
  symbolKind: DiplomacySymbolKind;
  strokeColor: string;
  borderTension: number;
  dynasticMarriage: boolean;
  marriageNote: string | null;
  tributePayerId: string | null;
  tributeSilverPerTurn: number;
  warScore: number;
  sinceDay: number;
  isActiveTreaty: boolean;
  fromSvg: GrandWorldPoint;
  toSvg: GrandWorldPoint;
  midSvg: GrandWorldPoint;
  arcPathD: string;
}

export interface GrandWorldClanTreatyBadge {
  id: string;
  counterpartyName: string;
  counterpartyClan: string;
  status: DiplomaticTreatyStatus;
  statusLabel: string;
  symbolKind: DiplomacySymbolKind;
  borderTension: number;
  dynasticMarriage: boolean;
  detailLine: string;
}

export interface GrandWorldExpeditionPlanOption {
  mode: TravelMode;
  label: string;
  shortLabel: string;
  modeIconKind: ExpeditionModeIconKind;
  reachable: boolean;
  canAffordFuel: boolean;
  disabled: boolean;
  disabledReason: string | null;
  travelDays: number;
  travelDaysLabel: string;
  chemfuelCost: number;
  fuelLabel: string;
  cargoCapacityKg: number;
  ambushRiskPct: number;
  usesSeaLanes: boolean;
  usesTradeRoads: boolean;
  crossesHostileTerritory: boolean;
  milestoneCount: number;
  targetCoord: WorldCoord;
  targetLabel: string;
  previewPathD: string;
  route: WorldExpeditionRoute;
}

export interface GrandWorldSelectedDetailView {
  region: GrandWorldRegionView;
  controllingClan: GrandWorldClanTerritoryView | null;
  isPlayerHomeRegion: boolean;
  regionSettlements: GrandWorldSettlementView[];
  selectedSettlement: GrandWorldSettlementView | null;
  regionPois: GrandWorldPoiView[];
  activeTreaties: GrandWorldClanTreatyBadge[];
  expeditionPlans: GrandWorldExpeditionPlanOption[];
}

export interface GrandWorldMapViewOptions {
  availableChemfuel?: number;
  selectedSettlementId?: string | null;
  partySize?: number;
}

export interface GrandWorldMapViewModel {
  seed: number;
  currentDay: number;
  turnCount: number;
  gridWidth: number;
  gridHeight: number;
  svgWidth: number;
  svgHeight: number;
  viewBox: string;
  terrainCells: GrandWorldTerrainCellView[];
  coastlineSegments: GrandWorldBorderSegment[];
  riverPaths: GrandWorldCorridorPath[];
  seaLanePaths: GrandWorldCorridorPath[];
  tradeRoadPaths: GrandWorldCorridorPath[];
  regions: GrandWorldRegionView[];
  clanTerritories: GrandWorldClanTerritoryView[];
  settlements: GrandWorldSettlementView[];
  pois: GrandWorldPoiView[];
  expeditionRoutes: GrandWorldExpeditionRouteView[];
  geopoliticsLinks: GrandWorldDiplomacyLinkView[];
  geopoliticsSummary: GrandWorldGeopoliticsSummary;
  selectedRegionId: string;
  selectedDetail: GrandWorldSelectedDetailView;
}

export interface GrandWorldMapCanvasProps {
  world: GrandWorldMapState;
  activeExpeditions?: readonly ActiveWorldExpedition[];
  selectedRegionId?: string | null;
  selectedSettlementId?: string | null;
  availableChemfuel?: number;
  partySize?: number;
  onSelectRegion?: (regionId: string) => void;
  onSelectSettlement?: (settlementId: string, regionId: string) => void;
  onPlanExpedition?: (plan: GrandWorldExpeditionPlanOption) => void;
  className?: string;
}

// ============================================================================
// Pure Cartographic Geometry & Label Maps (0 non-seeded randomness, 0 NaN)
// ============================================================================

const PLAYER_FACTION_ID = 'player_colony';
const MAP_PAD_X = 28;
const MAP_PAD_Y = 26;
const CELL_W = 46;
const CELL_H = 40;

const ALL_TRAVEL_MODES: readonly TravelMode[] = [
  'foot_caravan',
  'horse_cavalry',
  'river_longship',
  'steam_rover',
  'transport_pod',
];

const SETTLEMENT_ICON_LABELS: Record<SettlementIconKind, string> = {
  home_colony: 'Home Colony Bastion',
  castle: 'Feudal Stone Castle',
  longship_fjord: 'Viking Longship Fjord',
  canyon_fort: 'Outlaw Canyon Fort',
  spacer_citadel: 'Spacer Orbital Citadel',
  sacred_spire: 'Sacred Dawn Spire',
};

const MODE_BUTTON_SHORT_LABELS: Record<TravelMode, string> = {
  foot_caravan: 'Foot',
  horse_cavalry: 'Horse',
  river_longship: 'Longship',
  steam_rover: 'Steam Rover',
  transport_pod: 'Transport Pod',
};

const MODE_ICON_KIND: Record<TravelMode, ExpeditionModeIconKind> = {
  foot_caravan: 'boot',
  horse_cavalry: 'horse',
  river_longship: 'longship',
  steam_rover: 'rover',
  transport_pod: 'pod',
};

const EXPEDITION_PURPOSE_LABELS: Record<ActiveWorldExpedition['purpose'], string> = {
  trade: 'Trade Caravan',
  diplomacy: 'Diplomatic Envoy',
  explore: 'Frontier Scout',
  raid: 'Strike Force',
  tribute: 'Tribute Convoy',
};

const EXPEDITION_STATUS_LABELS: Record<ActiveWorldExpedition['status'], string> = {
  en_route: 'En Route',
  arrived: 'Arrived',
  returning: 'Returning',
  completed: 'Completed',
};

const ENCOUNTER_KIND_LABELS: Record<string, string> = {
  clear_passage: 'Clear Passage',
  weather_delay: 'Weather Squall',
  merchant_sighting: 'Merchant Convoy',
  patrol_check: 'Border Patrol',
  ambush_threat: 'Ambush Risk',
  landmark_discovery: 'Landmark Sighted',
};

const TERRAIN_PALETTE: Record<WorldTerrainType, string> = {
  ocean: '#1a3b4e',
  river: '#327ca3',
  plains: '#cbb88d',
  forest: '#7c946b',
  desert: '#d7a96f',
  tundra: '#bfd0d8',
  mountain: '#9f9686',
  ruins: '#a799ad',
};

function safeFinite(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, min: number, max: number): number {
  const f = safeFinite(v, min);
  return Math.max(min, Math.min(max, f));
}

function round1(v: number): number {
  return Math.round(safeFinite(v, 0) * 10) / 10;
}

function hashInts(seed: number, a: number, b: number, c = 0): number {
  let h = (Math.trunc(safeFinite(seed, 1337)) ^ 0x811c9dc5) >>> 0;
  const vals = [a, b, c];
  for (let i = 0; i < vals.length; i++) {
    const v = Math.trunc(vals[i]) >>> 0;
    h ^= v & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (v >>> 8) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function hashUnitSigned(seed: number, a: number, b: number, c: number): number {
  const h = hashInts(seed, a, b, c);
  return (h % 1001) / 500 - 1;
}

function tileCenterSvg(x: number, y: number): GrandWorldPoint {
  return {
    x: round1(MAP_PAD_X + (safeFinite(x, 0) + 0.5) * CELL_W),
    y: round1(MAP_PAD_Y + (safeFinite(y, 0) + 0.5) * CELL_H),
  };
}

function buildVertexLattice(seed: number, width: number, height: number): GrandWorldPoint[][] {
  const verts: GrandWorldPoint[][] = [];
  for (let vy = 0; vy <= height; vy++) {
    const row: GrandWorldPoint[] = [];
    for (let vx = 0; vx <= width; vx++) {
      const baseX = MAP_PAD_X + vx * CELL_W;
      const baseY = MAP_PAD_Y + vy * CELL_H;
      const onEdgeX = vx === 0 || vx === width;
      const onEdgeY = vy === 0 || vy === height;
      const dx = onEdgeX ? 0 : hashUnitSigned(seed, vx * 19 + 3, vy * 31 + 7, 11) * 5.2;
      const dy = onEdgeY ? 0 : hashUnitSigned(seed, vx * 23 + 5, vy * 29 + 13, 17) * 4.4;
      row.push({ x: round1(baseX + dx), y: round1(baseY + dy) });
    }
    verts.push(row);
  }
  return verts;
}

function edgeMidpoint(
  seed: number,
  a: GrandWorldPoint,
  b: GrandWorldPoint,
  vxA: number,
  vyA: number,
  vxB: number,
  vyB: number,
  width: number,
  height: number
): GrandWorldPoint {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const onOuterBorder =
    (vxA === 0 && vxB === 0) ||
    (vxA === width && vxB === width) ||
    (vyA === 0 && vyB === 0) ||
    (vyA === height && vyB === height);
  if (onOuterBorder) {
    return { x: round1(mx), y: round1(my) };
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const minX = Math.min(vxA, vxB);
  const minY = Math.min(vyA, vyB);
  const horiz = vyA === vyB ? 1 : 2;
  const jitter = hashUnitSigned(seed, minX * 37 + horiz, minY * 41 + 9, 29) * 3.1;
  return {
    x: round1(mx + nx * jitter),
    y: round1(my + ny * jitter),
  };
}

function getEdgeSegment(
  seed: number,
  verts: GrandWorldPoint[][],
  x: number,
  y: number,
  side: 'N' | 'E' | 'S' | 'W',
  width: number,
  height: number
): GrandWorldBorderSegment {
  let vxA = x;
  let vyA = y;
  let vxB = x + 1;
  let vyB = y;
  if (side === 'E') {
    vxA = x + 1;
    vyA = y;
    vxB = x + 1;
    vyB = y + 1;
  } else if (side === 'S') {
    vxA = x + 1;
    vyA = y + 1;
    vxB = x;
    vyB = y + 1;
  } else if (side === 'W') {
    vxA = x;
    vyA = y + 1;
    vxB = x;
    vyB = y;
  }
  const pA = verts[vyA][vxA];
  const pB = verts[vyB][vxB];
  const mid = edgeMidpoint(seed, pA, pB, vxA, vyA, vxB, vyB, width, height);
  return { x1: pA.x, y1: pA.y, mx: mid.x, my: mid.y, x2: pB.x, y2: pB.y };
}

function featureKindForTerrain(terrain: WorldTerrainType): CartographicFeatureKind {
  switch (terrain) {
    case 'mountain':
      return 'mountain_peaks';
    case 'forest':
      return 'pine_forest';
    case 'desert':
      return 'desert_dunes';
    case 'tundra':
      return 'tundra_frost';
    case 'ruins':
      return 'ancient_ruins';
    case 'river':
      return 'river_reed';
    case 'plains':
      return 'plains_tuft';
    default:
      return 'none';
  }
}

function diplomacySymbolForStatus(status: DiplomaticTreatyStatus): {
  symbolKind: DiplomacySymbolKind;
  strokeColor: string;
} {
  switch (status) {
    case 'at_war':
      return { symbolKind: 'war_swords', strokeColor: '#ef4444' };
    case 'allied':
      return { symbolKind: 'alliance_banner', strokeColor: '#34d399' };
    case 'trade_pact':
      return { symbolKind: 'trade_pact', strokeColor: '#f59e0b' };
    case 'embargo':
      return { symbolKind: 'embargo_lock', strokeColor: '#fb923c' };
    case 'vassal':
      return { symbolKind: 'vassal_crown', strokeColor: '#c084fc' };
    default:
      return { symbolKind: 'neutral_watch', strokeColor: '#94a3b8' };
  }
}

function buildSmoothPolylinePath(points: readonly GrandWorldPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  const parts: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const cur = points[i];
    const next = points[i + 1];
    const midX = round1((cur.x + next.x) / 2);
    const midY = round1((cur.y + next.y) / 2);
    parts.push(`Q ${cur.x} ${cur.y} ${midX} ${midY}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(' ');
}

function interpolateAlongPath(
  path: readonly WorldCoord[],
  progressPct: number,
  fallbackCoord: WorldCoord
): { x: number; y: number; svgX: number; svgY: number; completedSvgPoints: GrandWorldPoint[] } {
  const pct = clamp(progressPct, 0, 100);
  if (path.length === 0) {
    const pt = tileCenterSvg(fallbackCoord.x, fallbackCoord.y);
    return {
      x: safeFinite(fallbackCoord.x, 0),
      y: safeFinite(fallbackCoord.y, 0),
      svgX: pt.x,
      svgY: pt.y,
      completedSvgPoints: [pt],
    };
  }
  if (path.length === 1) {
    const pt = tileCenterSvg(path[0].x, path[0].y);
    return {
      x: path[0].x,
      y: path[0].y,
      svgX: pt.x,
      svgY: pt.y,
      completedSvgPoints: [pt],
    };
  }
  const scaled = (pct / 100) * (path.length - 1);
  const segIdx = Math.min(path.length - 2, Math.max(0, Math.floor(scaled)));
  const frac = clamp(scaled - segIdx, 0, 1);
  const a = path[segIdx];
  const b = path[segIdx + 1];
  const x = round1(a.x + (b.x - a.x) * frac);
  const y = round1(a.y + (b.y - a.y) * frac);
  const aSvg = tileCenterSvg(a.x, a.y);
  const bSvg = tileCenterSvg(b.x, b.y);
  const svgX = round1(aSvg.x + (bSvg.x - aSvg.x) * frac);
  const svgY = round1(aSvg.y + (bSvg.y - aSvg.y) * frac);

  const completedSvgPoints: GrandWorldPoint[] = [];
  for (let i = 0; i <= segIdx; i++) {
    completedSvgPoints.push(tileCenterSvg(path[i].x, path[i].y));
  }
  completedSvgPoints.push({ x: svgX, y: svgY });

  return { x, y, svgX, svgY, completedSvgPoints };
}

function buildCurvedLinkArc(
  from: GrandWorldPoint,
  to: GrandWorldPoint,
  curveIndex: number
): { midSvg: GrandWorldPoint; arcPathD: string } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const sign = curveIndex % 2 === 0 ? 1 : -1;
  const arch = Math.min(48, Math.max(16, dist * 0.16)) * sign;
  const ctrlX = round1((from.x + to.x) / 2 + nx * arch);
  const ctrlY = round1((from.y + to.y) / 2 + ny * arch);
  const midX = round1(0.25 * from.x + 0.5 * ctrlX + 0.25 * to.x);
  const midY = round1(0.25 * from.y + 0.5 * ctrlY + 0.25 * to.y);
  return {
    midSvg: { x: midX, y: midY },
    arcPathD: `M ${from.x} ${from.y} Q ${ctrlX} ${ctrlY} ${to.x} ${to.y}`,
  };
}

function getTileSafe(tiles: WorldRegionTile[][], x: number, y: number): WorldRegionTile | null {
  if (y < 0 || y >= tiles.length) return null;
  const row = tiles[y];
  if (!row || x < 0 || x >= row.length) return null;
  return row[x] ?? null;
}

// ============================================================================
// Pure Zero-Mutation View Model Builder
// ============================================================================

export function buildGrandWorldMapViewModel(
  world: GrandWorldMapState,
  selectedRegionId?: string | null,
  activeExpeditions: readonly ActiveWorldExpedition[] = [],
  options: GrandWorldMapViewOptions = {}
): GrandWorldMapViewModel {
  const gridWidth = Math.max(1, Math.trunc(safeFinite(world.width, 16)));
  const gridHeight = Math.max(1, Math.trunc(safeFinite(world.height, 12)));
  const svgWidth = MAP_PAD_X * 2 + gridWidth * CELL_W;
  const svgHeight = MAP_PAD_Y * 2 + gridHeight * CELL_H;
  const viewBox = `0 0 ${svgWidth} ${svgHeight}`;
  const seed = Math.trunc(safeFinite(world.seed, 1337));

  const verts = buildVertexLattice(seed, gridWidth, gridHeight);
  const geopoliticsSummary = getGrandWorldGeopoliticsSummary(world);

  const factionById = new Map<string, WorldPower>();
  for (const f of world.factions) factionById.set(f.id, f);

  const regionById = new Map<string, WorldGeographicRegion>();
  for (const r of world.regions) regionById.set(r.id, r);

  const settlementById = new Map<string, WorldSettlement>();
  for (const s of world.settlements) settlementById.set(s.id, s);

  const homeSettlement =
    world.settlements.find((s) => s.isPlayerHome) ??
    settlementById.get(world.homeColonySettlementId) ??
    null;

  const fallbackRegionId =
    homeSettlement?.regionId ?? world.regions[0]?.id ?? 'frontier_region';
  const resolvedSelectedRegionId =
    selectedRegionId && regionById.has(selectedRegionId)
      ? selectedRegionId
      : fallbackRegionId;

  const terrainCells: GrandWorldTerrainCellView[] = [];
  const coastlineSegments: GrandWorldBorderSegment[] = [];
  const riverPaths: GrandWorldCorridorPath[] = [];
  const seaLanePaths: GrandWorldCorridorPath[] = [];
  const tradeRoadPaths: GrandWorldCorridorPath[] = [];

  const regionBorderMap = new Map<string, GrandWorldBorderSegment[]>();
  const regionCentroidSum = new Map<string, { sx: number; sy: number; count: number }>();
  const regionOwnerCounts = new Map<string, Map<string, number>>();

  const clanBorderMap = new Map<string, GrandWorldBorderSegment[]>();
  const clanTileKeysMap = new Map<string, string[]>();
  const clanCentroidSum = new Map<string, { sx: number; sy: number; count: number }>();

  const neighborOffsets: ReadonlyArray<{ dx: number; dy: number; side: 'N' | 'E' | 'S' | 'W' }> = [
    { dx: 0, dy: -1, side: 'N' },
    { dx: 1, dy: 0, side: 'E' },
    { dx: 0, dy: 1, side: 'S' },
    { dx: -1, dy: 0, side: 'W' },
  ];

  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      const tile = getTileSafe(world.tiles, x, y);
      if (!tile) continue;

      const nw = verts[y][x];
      const ne = verts[y][x + 1];
      const se = verts[y + 1][x + 1];
      const sw = verts[y + 1][x];
      const midN = edgeMidpoint(seed, nw, ne, x, y, x + 1, y, gridWidth, gridHeight);
      const midE = edgeMidpoint(seed, ne, se, x + 1, y, x + 1, y + 1, gridWidth, gridHeight);
      const midS = edgeMidpoint(seed, se, sw, x + 1, y + 1, x, y + 1, gridWidth, gridHeight);
      const midW = edgeMidpoint(seed, sw, nw, x, y + 1, x, y, gridWidth, gridHeight);

      const polygonPoints = [nw, midN, ne, midE, se, midS, sw, midW]
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      const center = tileCenterSvg(x, y);

      let touchesLand = false;
      for (const n of neighborOffsets) {
        const nb = getTileSafe(world.tiles, x + n.dx, y + n.dy);
        if (nb && nb.terrain !== 'ocean') touchesLand = true;

        // Coastline contour between land and ocean
        if (tile.terrain !== 'ocean' && (!nb || nb.terrain === 'ocean')) {
          if (nb && nb.terrain === 'ocean') {
            coastlineSegments.push(getEdgeSegment(seed, verts, x, y, n.side, gridWidth, gridHeight));
          }
        }

        // Region outer perimeter segments
        if (!nb || nb.regionId !== tile.regionId) {
          const list = regionBorderMap.get(tile.regionId) ?? [];
          list.push(getEdgeSegment(seed, verts, x, y, n.side, gridWidth, gridHeight));
          regionBorderMap.set(tile.regionId, list);
        }

        // Clan / Kingdom outer territory borders
        if (tile.ownerFactionId && (!nb || nb.ownerFactionId !== tile.ownerFactionId)) {
          const list = clanBorderMap.get(tile.ownerFactionId) ?? [];
          list.push(getEdgeSegment(seed, verts, x, y, n.side, gridWidth, gridHeight));
          clanBorderMap.set(tile.ownerFactionId, list);
        }
      }

      const isCoastalWater = tile.terrain === 'ocean' && touchesLand;
      const isDeepOcean = tile.terrain === 'ocean' && !touchesLand;
      const fillColor = isCoastalWater
        ? '#265369'
        : isDeepOcean
          ? '#153042'
          : TERRAIN_PALETTE[tile.terrain] ?? '#cbb88d';

      const key = `${x},${y}`;
      const isPlayerOwned = tile.ownerFactionId === PLAYER_FACTION_ID;
      const ownerColorHex = isPlayerOwned
        ? '#e8ad55'
        : tile.ownerFactionId
          ? factionById.get(tile.ownerFactionId)?.colorHex ?? null
          : null;
      terrainCells.push({
        key,
        x,
        y,
        cx: center.x,
        cy: center.y,
        polygonPoints,
        terrain: tile.terrain,
        terrainLabel: WORLD_TERRAIN_LABELS[tile.terrain] ?? 'Frontier',
        regionId: tile.regionId,
        ownerFactionId: tile.ownerFactionId,
        ownerColorHex,
        isPlayerOwned,
        elevation: round1(tile.elevation),
        hasSeaLane: tile.hasSeaLane,
        hasTradeRoad: tile.hasTradeRoad,
        isCoastalWater,
        isDeepOcean,
        landFeatureKind: featureKindForTerrain(tile.terrain),
        featureVariant: hashInts(seed, x, y, 73) % 4,
        fillColor,
      });

      // Accumulate region centroid & majority faction control
      const rSum = regionCentroidSum.get(tile.regionId) ?? { sx: 0, sy: 0, count: 0 };
      rSum.sx += center.x;
      rSum.sy += center.y;
      rSum.count += 1;
      regionCentroidSum.set(tile.regionId, rSum);

      if (tile.ownerFactionId) {
        const ownerCounts = regionOwnerCounts.get(tile.regionId) ?? new Map<string, number>();
        ownerCounts.set(tile.ownerFactionId, (ownerCounts.get(tile.ownerFactionId) ?? 0) + 1);
        regionOwnerCounts.set(tile.regionId, ownerCounts);

        const cKeys = clanTileKeysMap.get(tile.ownerFactionId) ?? [];
        cKeys.push(key);
        clanTileKeysMap.set(tile.ownerFactionId, cKeys);

        const cSum = clanCentroidSum.get(tile.ownerFactionId) ?? { sx: 0, sy: 0, count: 0 };
        cSum.sx += center.x;
        cSum.sy += center.y;
        cSum.count += 1;
        clanCentroidSum.set(tile.ownerFactionId, cSum);
      }

      // Connect rivers, sea lanes, and trade roads (East & South to avoid duplicate edges)
      const forwardDirs: ReadonlyArray<[number, number]> = [
        [1, 0],
        [0, 1],
      ];
      for (const [dx, dy] of forwardDirs) {
        const nb = getTileSafe(world.tiles, x + dx, y + dy);
        if (!nb) continue;
        const nbCenter = tileCenterSvg(nb.x, nb.y);
        const mx = round1((center.x + nbCenter.x) / 2);
        const my = round1((center.y + nbCenter.y) / 2);
        const bend = hashUnitSigned(seed, x * 13 + dx, y * 17 + dy, 91) * 5.2;
        const perpX = dy === 0 ? 0 : bend;
        const perpY = dx === 0 ? 0 : bend;
        const qx = round1(mx + perpX);
        const qy = round1(my + perpY);
        const angleDeg = round1((Math.atan2(nbCenter.y - center.y, nbCenter.x - center.x) * 180) / Math.PI);
        const curveD = `M ${center.x} ${center.y} Q ${qx} ${qy} ${nbCenter.x} ${nbCenter.y}`;

        // Winding rivers (river <-> river or river mouth <-> ocean)
        if (
          (tile.terrain === 'river' && (nb.terrain === 'river' || nb.terrain === 'ocean')) ||
          (tile.terrain === 'ocean' && nb.terrain === 'river')
        ) {
          riverPaths.push({
            id: `river_${x}_${y}_${nb.x}_${nb.y}`,
            kind: 'river',
            d: curveD,
            midX: round1(0.25 * center.x + 0.5 * qx + 0.25 * nbCenter.x),
            midY: round1(0.25 * center.y + 0.5 * qy + 0.25 * nbCenter.y),
            angleDeg,
          });
        }

        // Dotted sea lanes (water tiles flagged with hasSeaLane)
        const tileWater = tile.terrain === 'ocean' || tile.terrain === 'river';
        const nbWater = nb.terrain === 'ocean' || nb.terrain === 'river';
        if (tile.hasSeaLane && nb.hasSeaLane && tileWater && nbWater) {
          seaLanePaths.push({
            id: `sea_${x}_${y}_${nb.x}_${nb.y}`,
            kind: 'sea_lane',
            d: curveD,
            midX: round1(0.25 * center.x + 0.5 * qx + 0.25 * nbCenter.x),
            midY: round1(0.25 * center.y + 0.5 * qy + 0.25 * nbCenter.y),
            angleDeg,
          });
        }

        // Overland trade roads
        if (tile.hasTradeRoad && nb.hasTradeRoad && tile.terrain !== 'ocean' && nb.terrain !== 'ocean') {
          tradeRoadPaths.push({
            id: `road_${x}_${y}_${nb.x}_${nb.y}`,
            kind: 'trade_road',
            d: curveD,
            midX: round1(0.25 * center.x + 0.5 * qx + 0.25 * nbCenter.x),
            midY: round1(0.25 * center.y + 0.5 * qy + 0.25 * nbCenter.y),
            angleDeg,
          });
        }
      }
    }
  }

  // Build Clan & Kingdom territory models (all world factions + Player Colony)
  const standingByFactionId = new Map(geopoliticsSummary.standings.map((st) => [st.factionId, st]));
  const clanTerritories: GrandWorldClanTerritoryView[] = [];

  // Player Home Colony Territory
  const playerTileKeys = clanTileKeysMap.get(PLAYER_FACTION_ID) ?? [];
  const playerSum = clanCentroidSum.get(PLAYER_FACTION_ID);
  const playerHomeSvg = tileCenterSvg(world.homeColonyCoord.x, world.homeColonyCoord.y);
  const playerCentroid: GrandWorldPoint =
    playerSum && playerSum.count > 0
      ? { x: round1(playerSum.sx / playerSum.count), y: round1(playerSum.sy / playerSum.count) }
      : playerHomeSvg;

  clanTerritories.push({
    factionId: PLAYER_FACTION_ID,
    name: homeSettlement?.name ?? 'Frontier Home Colony',
    clanName: 'Colony Charter Council',
    archetype: 'player_colony',
    archetypeLabel: 'Player Home Colony',
    iconKind: 'home_colony',
    colorHex: '#e8ad55',
    isPlayer: true,
    bannerMotto: 'Endure the Frontier, Forge the Future',
    rulerLabel: 'Colony Steward & Council',
    rulerTrait: 'Frontier Pioneers',
    heirLabel: 'Elected Council Successor',
    heirTrait: 'Civic Continuity',
    militaryPower: homeSettlement?.garrisonStrength ?? 40,
    treasurySilver: 0,
    playerStanding: 100,
    playerTreaty: 'allied',
    playerTreatyLabel: 'Home Realm',
    vassalOfName: null,
    tributeSilverPerCycle: 0,
    activeWarCount: world.factions.filter((f) => f.playerTreaty === 'at_war').length,
    allianceCount: world.factions.filter((f) => f.playerTreaty === 'allied').length,
    marriageCount: 0,
    controlledTileCount: playerTileKeys.length,
    tileKeys: playerTileKeys,
    borderSegments: clanBorderMap.get(PLAYER_FACTION_ID) ?? [],
    centroid: playerCentroid,
  });

  for (const faction of world.factions) {
    const st = standingByFactionId.get(faction.id);
    const cap = settlementById.get(faction.capitalSettlementId);
    const sum = clanCentroidSum.get(faction.id);
    const fallbackCoord = cap ? { x: cap.x, y: cap.y } : { x: Math.floor(gridWidth / 2), y: Math.floor(gridHeight / 2) };
    const centroid =
      sum && sum.count > 0
        ? { x: round1(sum.sx / sum.count), y: round1(sum.sy / sum.count) }
        : tileCenterSvg(fallbackCoord.x, fallbackCoord.y);
    const overlord = faction.vassalOfFactionId ? factionById.get(faction.vassalOfFactionId) : undefined;

    clanTerritories.push({
      factionId: faction.id,
      name: faction.name,
      clanName: faction.clanName,
      archetype: faction.archetype,
      archetypeLabel: faction.archetypeLabel || WORLD_ARCHETYPE_LABELS[faction.archetype],
      iconKind: faction.iconKind,
      colorHex: faction.colorHex,
      isPlayer: false,
      bannerMotto: faction.bannerMotto,
      rulerLabel: `${faction.ruler.title} ${faction.ruler.name} (Age ${faction.ruler.age})`,
      rulerTrait: faction.ruler.trait,
      heirLabel: `${faction.heir.title} ${faction.heir.name} (Age ${faction.heir.age})`,
      heirTrait: faction.heir.trait,
      militaryPower: faction.militaryPower,
      treasurySilver: faction.treasurySilver,
      playerStanding: faction.playerStanding,
      playerTreaty: faction.playerTreaty,
      playerTreatyLabel: TREATY_STATUS_LABELS[faction.playerTreaty] ?? 'Neutral',
      vassalOfName: overlord?.name ?? st?.vassalOfName ?? null,
      tributeSilverPerCycle: faction.tributeSilverPerCycle,
      activeWarCount: st?.activeWarCount ?? 0,
      allianceCount: st?.allianceCount ?? 0,
      marriageCount: st?.marriageCount ?? 0,
      controlledTileCount: clanTileKeysMap.get(faction.id)?.length ?? 0,
      tileKeys: clanTileKeysMap.get(faction.id) ?? [],
      borderSegments: clanBorderMap.get(faction.id) ?? [],
      centroid,
    });
  }

  const clanById = new Map(clanTerritories.map((c) => [c.factionId, c]));

  // Build Named Regions with unique specialty badges & controlling Clan
  const regions: GrandWorldRegionView[] = world.regions.map((region) => {
    const rSum = regionCentroidSum.get(region.id);
    const rawPos =
      rSum && rSum.count > 0
        ? { x: rSum.sx / rSum.count, y: rSum.sy / rSum.count }
        : tileCenterSvg(region.anchor.x, region.anchor.y);
    const labelPos: GrandWorldPoint = {
      x: round1(clamp(rawPos.x, MAP_PAD_X + 66, svgWidth - MAP_PAD_X - 66)),
      y: round1(clamp(rawPos.y, MAP_PAD_Y + 22, svgHeight - MAP_PAD_Y - 22)),
    };

    const rSettlements = world.settlements.filter((s) => s.regionId === region.id);
    const rPois = world.pois.filter((p) => p.regionId === region.id);

    // Majority owner across region tiles (preferring non-null faction, fallback to settlement faction)
    let controllingFactionId: string | null = null;
    const ownerCounts = regionOwnerCounts.get(region.id);
    if (ownerCounts && ownerCounts.size > 0) {
      let bestCount = -1;
      for (const [fid, count] of ownerCounts.entries()) {
        if (count > bestCount) {
          bestCount = count;
          controllingFactionId = fid;
        }
      }
    }
    if (!controllingFactionId && rSettlements.length > 0) {
      controllingFactionId = rSettlements[0].factionId;
    }

    const controllingClan = controllingFactionId ? clanById.get(controllingFactionId) ?? null : null;
    const specialtyBadges: GrandWorldRegionSpecialtyBadge[] = region.specialtyResources.map((res, idx) => ({
      label: res,
      isPrimary: idx === 0,
    }));

    return {
      id: region.id,
      name: region.name,
      climate: region.climate,
      climateLabel: region.climateLabel,
      description: region.description,
      dominantTerrain: region.dominantTerrain,
      dominantTerrainLabel: WORLD_TERRAIN_LABELS[region.dominantTerrain] ?? 'Frontier',
      accentColorHex: region.accentColorHex,
      tileCount: region.tileCount,
      anchor: { x: region.anchor.x, y: region.anchor.y },
      labelPos,
      specialtyBadges,
      landmarks: [...region.landmarks],
      localHazard: region.localHazard,
      hazardRiskBonusPct: region.hazardRiskBonusPct,
      tradeBonusCommodityLabel: WORLD_COMMODITY_LABELS[region.tradeBonus.commodity] ?? 'Trade Goods',
      tradeBonusSummary: region.tradeBonus.summary,
      controllingFactionId,
      controllingFactionName: controllingClan?.name ?? 'Unclaimed Frontier',
      controllingClanName: controllingClan?.clanName ?? 'Independent Frontier',
      controllingColorHex: controllingClan?.colorHex ?? region.accentColorHex,
      settlementIds: rSettlements.map((s) => s.id),
      poiIds: rPois.map((p) => p.id),
      borderSegments: regionBorderMap.get(region.id) ?? [],
      isSelected: region.id === resolvedSelectedRegionId,
    };
  });

  // Resolve selected settlement within selected region
  const regionSettlementRaw = world.settlements.filter((s) => s.regionId === resolvedSelectedRegionId);
  const resolvedSelectedSettlementId =
    options.selectedSettlementId &&
    regionSettlementRaw.some((s) => s.id === options.selectedSettlementId)
      ? options.selectedSettlementId
      : (regionSettlementRaw.find((s) => !s.isPlayerHome && s.isCapital) ??
          regionSettlementRaw.find((s) => !s.isPlayerHome) ??
          regionSettlementRaw[0])?.id ?? null;

  // Build Settlements with distinct architectural icons
  const settlements: GrandWorldSettlementView[] = world.settlements.map((s) => {
    const clan = clanById.get(s.factionId);
    const region = regionById.get(s.regionId);
    const pos = tileCenterSvg(s.x, s.y);
    const archetypeLabel =
      s.archetype === 'player_colony'
        ? 'Player Home Colony'
        : WORLD_ARCHETYPE_LABELS[s.archetype] ?? 'Frontier Power';
    return {
      id: s.id,
      name: s.name,
      factionId: s.factionId,
      factionName: clan?.name ?? (s.isPlayerHome ? 'Player Colony' : 'Frontier Hold'),
      clanName: clan?.clanName ?? 'Frontier Charter',
      colorHex: clan?.colorHex ?? '#e8ad55',
      isPlayerHome: s.isPlayerHome,
      isCapital: s.isCapital,
      razed: s.razed,
      archetype: s.archetype,
      archetypeLabel,
      iconKind: s.iconKind,
      iconLabel: SETTLEMENT_ICON_LABELS[s.iconKind] ?? 'Frontier Settlement',
      x: s.x,
      y: s.y,
      svgX: pos.x,
      svgY: pos.y,
      regionId: s.regionId,
      regionName: region?.name ?? 'Frontier Reach',
      prosperity: s.prosperity,
      garrisonStrength: s.garrisonStrength,
      hasPortAccess: s.hasPortAccess,
      hasRoadAccess: s.hasRoadAccess,
      goodsSold: [...s.goodsSold],
      goodsDemanded: [...s.goodsDemanded],
      isSelected: s.id === resolvedSelectedSettlementId,
    };
  });

  // Build POIs / Ancient Ruins markers
  const pois: GrandWorldPoiView[] = world.pois.map((poi) => {
    const pos = tileCenterSvg(poi.x, poi.y);
    const region = regionById.get(poi.regionId);
    return {
      id: poi.id,
      name: poi.name,
      kind: poi.kind,
      kindLabel: poi.kindLabel,
      x: poi.x,
      y: poi.y,
      svgX: pos.x,
      svgY: pos.y,
      regionId: poi.regionId,
      regionName: region?.name ?? 'Frontier Reach',
      discovered: poi.discovered,
      explored: poi.explored,
      dangerRating: poi.dangerRating,
      requiresSeaAccess: poi.requiresSeaAccess,
      rewardPreview: [...poi.rewardPreview],
      loreBlurb: poi.loreBlurb,
    };
  });

  // Build Active Multi-Day Expedition Routes
  const expeditionRoutes: GrandWorldExpeditionRouteView[] = activeExpeditions.map((exp) => {
    const spec = TRAVEL_MODE_SPECS[exp.mode] ?? TRAVEL_MODE_SPECS.foot_caravan;
    const path = exp.route?.path ?? [];
    const fromCoord = exp.route?.from ?? world.homeColonyCoord;
    const toCoord = exp.route?.to ?? fromCoord;
    const fromSvg = tileCenterSvg(fromCoord.x, fromCoord.y);
    const toSvg = tileCenterSvg(toCoord.x, toCoord.y);

    const fromSettlement = exp.route?.fromSettlementId
      ? settlementById.get(exp.route.fromSettlementId)
      : undefined;
    const toSettlement = exp.route?.toSettlementId
      ? settlementById.get(exp.route.toSettlementId)
      : undefined;

    const totalDays = Math.max(0, round1(safeFinite(exp.route?.travelDays, 0)));
    const elapsedDays = clamp(round1(safeFinite(exp.elapsedDays, 0)), 0, Math.max(totalDays, 0));
    const derivedEta = round1(Math.max(0, totalDays - elapsedDays));
    const derivedProgress =
      totalDays > 0 ? Math.round(clamp((elapsedDays / totalDays) * 100, 0, 100)) : 100;
    const staleEta = elapsedDays > 0 && Number.isFinite(exp.etaDaysRemaining) && Math.abs(exp.etaDaysRemaining - totalDays) < 0.01;
    const staleProgress = elapsedDays > 0 && Number.isFinite(exp.progressPct) && exp.progressPct === 0;
    const etaDaysRemaining =
      exp.status === 'arrived' || exp.status === 'completed'
        ? 0
        : Number.isFinite(exp.etaDaysRemaining) && !staleEta
          ? round1(Math.max(0, exp.etaDaysRemaining))
          : derivedEta;
    const progressPct =
      exp.status === 'arrived' || exp.status === 'completed'
        ? 100
        : Number.isFinite(exp.progressPct) && !staleProgress
          ? Math.round(clamp(exp.progressPct, 0, 100))
          : derivedProgress;

    const svgPoints =
      path.length > 0 ? path.map((c) => tileCenterSvg(c.x, c.y)) : [fromSvg, toSvg];
    const svgPathD = buildSmoothPolylinePath(svgPoints);

    const effectiveProgressForMarker =
      exp.status === 'returning' ? clamp(100 - progressPct, 0, 100) : progressPct;
    const interp = interpolateAlongPath(path, effectiveProgressForMarker, exp.currentPos ?? fromCoord);
    const completedSvgPathD = buildSmoothPolylinePath(interp.completedSvgPoints);

    const waypoints: GrandWorldExpeditionWaypointView[] = (exp.route?.milestones ?? []).map((m) => {
      const mSvg = tileCenterSvg(m.x, m.y);
      return {
        x: m.x,
        y: m.y,
        svgX: mSvg.x,
        svgY: mSvg.y,
        day: round1(m.day),
        regionName: m.regionName,
        headline: m.headline,
        encounterLabel: ENCOUNTER_KIND_LABELS[m.encounterKind] ?? 'Frontier Trail',
        riskPct: clamp(Math.round(m.riskPct), 0, 100),
      };
    });

    const etaLabel =
      exp.status === 'completed'
        ? 'Completed'
        : exp.status === 'arrived'
          ? 'Arrived'
          : `${etaDaysRemaining.toFixed(1)}d ETA`;

    return {
      id: exp.id,
      label: exp.label,
      purpose: exp.purpose,
      purposeLabel: EXPEDITION_PURPOSE_LABELS[exp.purpose] ?? 'Expedition',
      mode: exp.mode,
      modeLabel: spec.label,
      modeShortLabel: MODE_BUTTON_SHORT_LABELS[exp.mode] ?? spec.shortLabel,
      modeIconKind: MODE_ICON_KIND[exp.mode] ?? 'boot',
      status: exp.status,
      statusLabel: EXPEDITION_STATUS_LABELS[exp.status] ?? 'En Route',
      origin: {
        x: fromCoord.x,
        y: fromCoord.y,
        svgX: fromSvg.x,
        svgY: fromSvg.y,
        label: fromSettlement?.name ?? 'Home Colony',
      },
      destination: {
        x: toCoord.x,
        y: toCoord.y,
        svgX: toSvg.x,
        svgY: toSvg.y,
        label: toSettlement?.name ?? 'Frontier Target',
      },
      waypoints,
      svgPathD,
      completedSvgPathD,
      currentMarker: {
        x: interp.x,
        y: interp.y,
        svgX: interp.svgX,
        svgY: interp.svgY,
      },
      progressPct,
      totalDays,
      elapsedDays,
      etaDaysRemaining,
      etaLabel,
      chemfuelCost: Math.max(0, Math.round(safeFinite(exp.route?.chemfuelCost, 0))),
      usesSeaLanes: Boolean(exp.route?.usesSeaLanes),
      crossesHostileTerritory: Boolean(exp.route?.crossesHostileTerritory),
      partyCount: exp.partyIds.length,
    };
  });

  // Build Geopolitics Diplomacy Links
  const geopoliticsLinks: GrandWorldDiplomacyLinkView[] = geopoliticsSummary.links.map(
    (link: GeopoliticsDiplomaticLink, index: number) => {
      const fromSvg = tileCenterSvg(link.factionACoord.x, link.factionACoord.y);
      const toSvg = tileCenterSvg(link.factionBCoord.x, link.factionBCoord.y);
      const { midSvg, arcPathD } = buildCurvedLinkArc(fromSvg, toSvg, index);
      const style = diplomacySymbolForStatus(link.status);
      const isActiveTreaty = link.status !== 'neutral' || link.dynasticMarriage;

      return {
        id: link.id,
        factionAId: link.factionAId,
        factionAName: link.factionAName,
        factionAClan: link.factionAClan,
        factionBId: link.factionBId,
        factionBName: link.factionBName,
        factionBClan: link.factionBClan,
        status: link.status,
        statusLabel: link.statusLabel || TREATY_STATUS_LABELS[link.status],
        symbolKind: style.symbolKind,
        strokeColor: style.strokeColor,
        borderTension: clamp(Math.round(link.borderTension), 0, 100),
        dynasticMarriage: link.dynasticMarriage,
        marriageNote: link.marriageNote ?? null,
        tributePayerId: link.tributePayerId,
        tributeSilverPerTurn: link.tributeSilverPerTurn,
        warScore: link.warScore,
        sinceDay: link.sinceDay,
        isActiveTreaty,
        fromSvg,
        toSvg,
        midSvg,
        arcPathD,
      };
    }
  );

  // Build Selected Region / Clan Detail Drawer View
  const selectedRegionView =
    regions.find((r) => r.id === resolvedSelectedRegionId) ?? regions[0];
  const selectedRegionSettlements = settlements.filter(
    (s) => s.regionId === selectedRegionView.id
  );
  const selectedSettlementView =
    selectedRegionSettlements.find((s) => s.id === resolvedSelectedSettlementId) ??
    selectedRegionSettlements[0] ??
    null;
  const selectedRegionPois = pois.filter((p) => p.regionId === selectedRegionView.id);

  const detailFactionId =
    selectedSettlementView?.factionId ?? selectedRegionView.controllingFactionId;
  const controllingClan = detailFactionId ? clanById.get(detailFactionId) ?? null : null;
  const isPlayerHomeRegion =
    homeSettlement?.regionId === selectedRegionView.id &&
    (!selectedSettlementView || selectedSettlementView.isPlayerHome);

  // Active Treaties involving controlling Clan (or Player Colony's standing with all world powers)
  const activeTreaties: GrandWorldClanTreatyBadge[] = [];
  if (controllingClan) {
    if (controllingClan.isPlayer) {
      for (const f of world.factions) {
        const style = diplomacySymbolForStatus(f.playerTreaty);
        const signedStanding = f.playerStanding >= 0 ? `+${f.playerStanding}` : `${f.playerStanding}`;
        activeTreaties.push({
          id: `player_${f.id}`,
          counterpartyName: f.name,
          counterpartyClan: f.clanName,
          status: f.playerTreaty,
          statusLabel: TREATY_STATUS_LABELS[f.playerTreaty] ?? 'Neutral',
          symbolKind: style.symbolKind,
          borderTension: clamp(50 - Math.round(f.playerStanding / 2), 0, 100),
          dynasticMarriage: false,
          detailLine: `Standing ${signedStanding} · Power ${f.militaryPower}`,
        });
      }
    } else {
      // Include treaty with Player Colony first
      const playerStyle = diplomacySymbolForStatus(controllingClan.playerTreaty);
      const signed =
        controllingClan.playerStanding >= 0
          ? `+${controllingClan.playerStanding}`
          : `${controllingClan.playerStanding}`;
      activeTreaties.push({
        id: `with_player_${controllingClan.factionId}`,
        counterpartyName: homeSettlement?.name ?? 'Player Colony',
        counterpartyClan: 'Your Frontier Realm',
        status: controllingClan.playerTreaty,
        statusLabel: controllingClan.playerTreatyLabel,
        symbolKind: playerStyle.symbolKind,
        borderTension: clamp(50 - Math.round(controllingClan.playerStanding / 2), 0, 100),
        dynasticMarriage: false,
        detailLine: `Standing ${signed} with your colony`,
      });

      // Rival power treaties
      for (const link of geopoliticsLinks) {
        if (
          link.factionAId !== controllingClan.factionId &&
          link.factionBId !== controllingClan.factionId
        ) {
          continue;
        }
        if (!link.isActiveTreaty && link.borderTension < 55) continue;
        const isA = link.factionAId === controllingClan.factionId;
        const otherName = isA ? link.factionBName : link.factionAName;
        const otherClan = isA ? link.factionBClan : link.factionAClan;
        const parts: string[] = [`Tension ${link.borderTension}%`];
        if (link.dynasticMarriage) parts.push('Dynastic Marriage');
        if (link.tributeSilverPerTurn > 0) parts.push(`Tribute ${link.tributeSilverPerTurn} Silver`);
        if (link.status === 'at_war') parts.push(`War Score ${link.warScore >= 0 ? '+' : ''}${link.warScore}`);

        activeTreaties.push({
          id: link.id,
          counterpartyName: otherName,
          counterpartyClan: otherClan,
          status: link.status,
          statusLabel: link.statusLabel,
          symbolKind: link.symbolKind,
          borderTension: link.borderTension,
          dynasticMarriage: link.dynasticMarriage,
          detailLine: parts.join(' · '),
        });
      }
    }
  }

  // Compute 1-tap Multi-Day Expedition plans for all 5 Travel Modes from Home Colony to selected target
  const targetSettlement =
    selectedSettlementView && !selectedSettlementView.isPlayerHome
      ? selectedSettlementView
      : selectedRegionSettlements.find((s) => !s.isPlayerHome) ?? null;
  const targetIsOnlyHome = !targetSettlement && Boolean(selectedSettlementView?.isPlayerHome);
  const targetCoord: WorldCoord = targetSettlement
    ? { x: targetSettlement.x, y: targetSettlement.y }
    : targetIsOnlyHome
      ? { x: world.homeColonyCoord.x, y: world.homeColonyCoord.y }
      : selectedRegionView.anchor;
  const targetLabel = targetSettlement
    ? targetSettlement.name
    : targetIsOnlyHome
      ? selectedSettlementView?.name ?? 'Home Colony'
      : selectedRegionView.name;
  const isHomeDestination =
    targetIsOnlyHome ||
    (targetCoord.x === world.homeColonyCoord.x && targetCoord.y === world.homeColonyCoord.y);

  const partySize = clamp(Math.trunc(options.partySize ?? 3), 1, 12);
  const expeditionPlans: GrandWorldExpeditionPlanOption[] = ALL_TRAVEL_MODES.map((mode) => {
    const spec = TRAVEL_MODE_SPECS[mode];
    const route = planWorldExpeditionRoute(world, world.homeColonyCoord, targetCoord, mode, {
      partySize,
      availableChemfuel: options.availableChemfuel,
      seed: seed + world.currentDay * 13,
    });
    const fuelCost = Math.max(0, Math.round(safeFinite(route.chemfuelCost, 0)));
    const travelDays = round1(Math.max(0, safeFinite(route.travelDays, 0)));
    const disabled = isHomeDestination || !route.reachable || !route.canAffordFuel;
    let disabledReason: string | null = null;
    if (isHomeDestination) {
      disabledReason = 'Select another region to launch an expedition.';
    } else if (!route.reachable) {
      disabledReason = route.blockedReason ?? 'Route unavailable for this transport mode.';
    } else if (!route.canAffordFuel) {
      disabledReason = `Requires ${fuelCost} Chemfuel.`;
    }

    const previewPoints = route.path.map((c) => tileCenterSvg(c.x, c.y));
    return {
      mode,
      label: spec.label,
      shortLabel: MODE_BUTTON_SHORT_LABELS[mode],
      modeIconKind: MODE_ICON_KIND[mode],
      reachable: route.reachable,
      canAffordFuel: route.canAffordFuel,
      disabled,
      disabledReason,
      travelDays,
      travelDaysLabel: isHomeDestination
        ? 'Home'
        : route.reachable
          ? `${travelDays.toFixed(1)} days`
          : 'Blocked',
      chemfuelCost: fuelCost,
      fuelLabel: fuelCost > 0 ? `${fuelCost} Chemfuel` : '0 Fuel',
      cargoCapacityKg: route.cargoCapacityKg,
      ambushRiskPct: route.ambushRiskPct,
      usesSeaLanes: route.usesSeaLanes,
      usesTradeRoads: route.usesTradeRoads,
      crossesHostileTerritory: route.crossesHostileTerritory,
      milestoneCount: route.milestones.length,
      targetCoord,
      targetLabel,
      previewPathD: route.reachable ? buildSmoothPolylinePath(previewPoints) : '',
      route,
    };
  });

  return {
    seed,
    currentDay: world.currentDay,
    turnCount: world.turnCount,
    gridWidth,
    gridHeight,
    svgWidth,
    svgHeight,
    viewBox,
    terrainCells,
    coastlineSegments,
    riverPaths,
    seaLanePaths,
    tradeRoadPaths,
    regions,
    clanTerritories,
    settlements,
    pois,
    expeditionRoutes,
    geopoliticsLinks,
    geopoliticsSummary,
    selectedRegionId: selectedRegionView.id,
    selectedDetail: {
      region: selectedRegionView,
      controllingClan,
      isPlayerHomeRegion,
      regionSettlements: selectedRegionSettlements,
      selectedSettlement: selectedSettlementView,
      regionPois: selectedRegionPois,
      activeTreaties,
      expeditionPlans,
    },
  };
}

// ============================================================================
// Illustrated Cartography SVG Sub-Renderers (Custom Vectors — Zero Plain Dots)
// ============================================================================

function renderTerrainIllustration(cell: GrandWorldTerrainCellView): React.ReactNode {
  const { cx, cy, landFeatureKind, featureVariant } = cell;
  const ox = (featureVariant - 1.5) * 2.2;
  const oy = ((featureVariant % 2) - 0.5) * 1.8;

  switch (landFeatureKind) {
    case 'mountain_peaks':
      return (
        <g transform={`translate(${round1(cx + ox)}, ${round1(cy + oy)})`} pointerEvents="none">
          {/* Rear twin summit */}
          <path d="M -15 7 L -6 -9 L 3 7 Z" fill="#6f675b" stroke="#474139" strokeWidth="0.9" />
          <path d="M -6 -9 L -3 -3 L -8 -2 L -10 -4 Z" fill="#efeae0" opacity="0.88" />
          {/* Main foreground alpine peak */}
          <path d="M -5 9 L 5 -11 L 16 9 Z" fill="#8b8273" stroke="#3f3932" strokeWidth="1" />
          <path d="M 5 -11 L 16 9 L 5 9 Z" fill="#625a4e" opacity="0.72" />
          <path d="M 5 -11 L 9 -3 L 5 -5 L 2 -2 Z" fill="#f7f4ec" />
        </g>
      );
    case 'pine_forest':
      return (
        <g transform={`translate(${round1(cx + ox)}, ${round1(cy + oy)})`} pointerEvents="none">
          {/* Left pine */}
          <path d="M -11 6 L -7 -5 L -3 6 Z" fill="#2c4b34" />
          <path d="M -10 2 L -7 -6 L -4 2 Z" fill="#3f6948" />
          {/* Tall center pine */}
          <path d="M -4 8 L 1 -8 L 6 8 Z" fill="#25422c" />
          <path d="M -3 3 L 1 -9 L 5 3 Z" fill="#3c6644" />
          <line x1="1" y1="8" x2="1" y2="10.5" stroke="#4d3420" strokeWidth="1.4" />
          {/* Right pine */}
          <path d="M 5 7 L 9 -4 L 13 7 Z" fill="#2f5237" />
          <path d="M 6 3 L 9 -5 L 12 3 Z" fill="#497551" />
        </g>
      );
    case 'desert_dunes':
      return (
        <g transform={`translate(${round1(cx + ox)}, ${round1(cy + oy)})`} pointerEvents="none">
          <path d="M -15 4 Q -6 -6 3 2 T 15 0" fill="none" stroke="#9e6d36" strokeWidth="1.4" opacity="0.72" />
          <path d="M -13 4 Q -5 -4 3 2 L -3 6 Z" fill="#e9c48b" opacity="0.58" />
          <path d="M -10 9 Q 0 1 11 8" fill="none" stroke="#b37b3c" strokeWidth="1.2" opacity="0.65" />
          {featureVariant % 2 === 0 && (
            <path d="M 4 -6 L 7 -9 L 12 -9 L 14 -6 Z" fill="#b47542" stroke="#7d4c26" strokeWidth="0.7" />
          )}
        </g>
      );
    case 'tundra_frost':
      return (
        <g transform={`translate(${round1(cx + ox)}, ${round1(cy + oy)})`} pointerEvents="none">
          <path d="M -12 4 L -5 -2 L 4 3 L 12 -3" fill="none" stroke="#7a9aaa" strokeWidth="1.1" opacity="0.75" />
          <path d="M -8 -6 L 2 -6 M -3 -10 L -3 -2 M -6.5 -8.5 L 0.5 -3.5 M 0.5 -8.5 L -6.5 -3.5" stroke="#f0f8fc" strokeWidth="0.95" opacity="0.82" />
          <polygon points="5,4 10,1 13,5 8,8" fill="#e6f2f7" opacity="0.65" />
        </g>
      );
    case 'ancient_ruins':
      return (
        <g transform={`translate(${round1(cx + ox)}, ${round1(cy + oy)})`} pointerEvents="none">
          <rect x="-10" y="-6" width="3.6" height="12" fill="#5e5268" stroke="#2d2536" strokeWidth="0.7" />
          <rect x="-2" y="-9" width="4" height="15" fill="#776885" stroke="#2d2536" strokeWidth="0.7" />
          <path d="M 6 6 L 6 -3 L 10 -1 L 10 6 Z" fill="#685b74" stroke="#2d2536" strokeWidth="0.7" />
          <path d="M -11 -6 L 3 -9 L 3 -7 L -11 -4 Z" fill="#c7bad3" opacity="0.72" />
          <path d="M -1 -3 L 1 -3 L 0 -6 Z" fill="#5eead4" opacity="0.8" />
        </g>
      );
    case 'plains_tuft':
      return (
        <g transform={`translate(${round1(cx + ox)}, ${round1(cy + oy)})`} pointerEvents="none" opacity="0.45">
          <path d="M -9 3 Q -4 -1 1 3" fill="none" stroke="#786b49" strokeWidth="1" />
          <path d="M 3 6 Q 7 2 11 6" fill="none" stroke="#786b49" strokeWidth="1" />
        </g>
      );
    case 'river_reed':
      return (
        <g transform={`translate(${round1(cx + ox)}, ${round1(cy + oy)})`} pointerEvents="none" opacity="0.6">
          <path d="M -12 5 L -10 -2 M -9 5 L -8 -1" stroke="#365c3e" strokeWidth="1" />
          <path d="M 9 -4 L 11 -9 M 12 -3 L 13 -8" stroke="#365c3e" strokeWidth="1" />
        </g>
      );
    default:
      return null;
  }
}

function renderSettlementArchitecturalIcon(
  settlement: GrandWorldSettlementView
): React.ReactNode {
  const { iconKind, colorHex, isCapital, razed } = settlement;
  const accent = razed ? '#94a3b8' : colorHex;
  const badgeStroke = settlement.isSelected ? '#fde047' : '#f1ede2';

  let silhouette: React.ReactNode;
  switch (iconKind) {
    case 'castle':
      silhouette = (
        <g>
          {/* Twin crenellated stone castle towers & keep */}
          <path
            d="M -11 8 L -11 -6 L -8 -6 L -8 -3 L -5 -3 L -5 -9 L -2 -9 L -2 -6 L 2 -6 L 2 -9 L 5 -9 L 5 -3 L 8 -3 L 8 -6 L 11 -6 L 11 8 Z"
            fill="#e2ddd2"
            stroke="#1e293b"
            strokeWidth="1.2"
          />
          <path d="M -3.5 8 L -3.5 2 A 3.5 3.5 0 0 1 3.5 2 L 3.5 8 Z" fill="#1e293b" />
          {/* Royal banner flag */}
          <line x1="0" y1="-9" x2="0" y2="-16" stroke="#f8fafc" strokeWidth="1.3" />
          <polygon points="0,-16 9,-13.5 0,-11" fill={accent} stroke="#111827" strokeWidth="0.6" />
        </g>
      );
      break;
    case 'longship_fjord':
      silhouette = (
        <g>
          {/* Steep timber fjord hall peak behind */}
          <path d="M -9 3 L 0 -9 L 9 3 Z" fill="#7c4f2b" stroke="#1e293b" strokeWidth="1.1" />
          {/* Nordic dragon-prow longship hull */}
          <path
            d="M -13 5 Q -6 11 6 11 Q 11 10 13 3 Q 11 1 9 4 L -9 4 Q -11 1 -13 5 Z"
            fill="#5b341a"
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Striped square longship sail */}
          <path d="M -5 -4 Q 0 -6 6 -4 L 5 3 L -5 3 Z" fill="#f8fafc" stroke="#1e293b" strokeWidth="0.9" />
          <path d="M -2 -4.7 L 1.5 -4.7 L 1.2 3 L -2 3 Z" fill={accent} />
          {/* Shield rack along hull */}
          <rect x="-6" y="5.5" width="3" height="2.4" rx="0.6" fill="#eab308" />
          <rect x="-1.5" y="5.5" width="3" height="2.4" rx="0.6" fill={accent} />
          <rect x="3" y="5.5" width="3" height="2.4" rx="0.6" fill="#eab308" />
        </g>
      );
      break;
    case 'canyon_fort':
      silhouette = (
        <g>
          {/* Red-rock mesa cliff base */}
          <path d="M -13 9 L -9 -1 L 9 -1 L 13 9 Z" fill="#9a4a2a" stroke="#2c160d" strokeWidth="1.1" />
          {/* Spiked timber palisade & canyon watchtower */}
          <path d="M -9 -1 L -9 -7 L -6 -5 L -3 -8 L 0 -5 L 3 -8 L 6 -5 L 9 -7 L 9 -1 Z" fill="#c2854b" stroke="#2c160d" strokeWidth="1" />
          <rect x="-3.5" y="-12" width="7" height="7" fill="#7c4623" stroke="#1c1917" strokeWidth="1" />
          <polygon points="3.5,-12 11,-9.5 3.5,-7" fill={accent} stroke="#1c1917" strokeWidth="0.6" />
        </g>
      );
      break;
    case 'spacer_citadel':
      silhouette = (
        <g>
          {/* High-tech stepped orbital arcology spire */}
          <polygon points="-12,9 -8,-2 8,-2 12,9" fill="#334155" stroke="#0f172a" strokeWidth="1.1" />
          <polygon points="-6,-2 -3,-12 3,-12 6,-2" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1" />
          {/* Orbital dish & cyan plasma core */}
          <path d="M -9 -7 Q 0 -14 9 -7" fill="none" stroke={accent} strokeWidth="1.6" />
          <polygon points="0,-16 2.5,-11 0,-8 -2.5,-11" fill="#38bdf8" stroke="#0f172a" strokeWidth="0.7" />
          <rect x="-5" y="2" width="10" height="2.6" rx="0.8" fill={accent} />
        </g>
      );
      break;
    case 'sacred_spire':
      silhouette = (
        <g>
          {/* Radiant golden sanctuary halo */}
          <polygon points="0,-17 2,-12 7,-12 3,-9 4.5,-4 0,-7 -4.5,-4 -3,-9 -7,-12 -2,-12" fill="#fde047" opacity="0.9" />
          {/* Tall gothic cathedral nave & buttresses */}
          <path d="M -10 9 L -7 -2 L -3 -2 L 0 -12 L 3 -2 L 7 -2 L 10 9 Z" fill="#ede9fe" stroke="#3b0764" strokeWidth="1.1" />
          <path d="M -2.5 9 L -2.5 2 L 0 -1 L 2.5 2 L 2.5 9 Z" fill={accent} />
        </g>
      );
      break;
    case 'home_colony':
    default:
      silhouette = (
        <g>
          {/* Fortified frontier bastion & pitched hearth hall */}
          <polygon points="-12,9 -12,0 0,-9 12,0 12,9" fill="#e8ad55" stroke="#11191c" strokeWidth="1.2" />
          <polygon points="-8,9 -8,2 0,-4 8,2 8,9" fill="#26363b" stroke="#f1ede2" strokeWidth="0.9" />
          {/* Warm glowing hearth doorway */}
          <rect x="-2.6" y="2.5" width="5.2" height="6.5" rx="1" fill="#fbbf24" />
          {/* Hoisted colony pennant */}
          <line x1="0" y1="-9" x2="0" y2="-17" stroke="#f1ede2" strokeWidth="1.5" />
          <polygon points="0,-17 10,-14 0,-11" fill="#71bd88" stroke="#11191c" strokeWidth="0.7" />
        </g>
      );
      break;
  }

  // Shaped heraldic crest plaque behind the architectural icon (NOT a plain circle!)
  const plaquePath =
    iconKind === 'spacer_citadel'
      ? 'M -15,-10 L -10,-15 L 10,-15 L 15,-10 L 15,9 L 10,14 L -10,14 L -15,9 Z'
      : iconKind === 'home_colony'
        ? 'M 0,-19 L 16,-10 L 14,10 L 0,16 L -14,10 L -16,-10 Z'
        : 'M -14,-13 L 14,-13 L 14,5 L 0,15 L -14,5 Z';

  return (
    <g>
      {settlement.isSelected && (
        <path
          d="M -20,-17 L -13,-21 M 13,-21 L 20,-17 M 20,11 L 13,18 M -13,18 L -20,11"
          stroke="#fde047"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      )}
      <path
        d={plaquePath}
        fill="#131e24"
        fillOpacity="0.92"
        stroke={badgeStroke}
        strokeWidth={settlement.isSelected ? 2.1 : isCapital || settlement.isPlayerHome ? 1.6 : 1.1}
      />
      {silhouette}
      {razed && (
        <path
          d="M -10,-8 L 10,8 M 10,-8 L -10,8"
          stroke="#ef4444"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

function renderDiplomacySymbolBadge(link: GrandWorldDiplomacyLinkView): React.ReactNode {
  const { symbolKind, strokeColor, dynasticMarriage } = link;
  let glyph: React.ReactNode;
  switch (symbolKind) {
    case 'war_swords':
      glyph = (
        <g stroke="#fee2e2" strokeWidth="1.5" strokeLinecap="round">
          <line x1="-5" y1="5" x2="5" y2="-5" />
          <line x1="-5" y1="-5" x2="5" y2="5" />
          <line x1="-4" y1="1.5" x2="-1.5" y2="4" />
          <line x1="1.5" y1="4" x2="4" y2="1.5" />
        </g>
      );
      break;
    case 'alliance_banner':
      glyph = (
        <g>
          <path d="M -4,-5 L 4,-5 L 4,3 L 0,6 L -4,3 Z" fill="#34d399" stroke="#064e3b" strokeWidth="0.9" />
          <path d="M -2,-1 L 0,1 L 2.5,-2.5" fill="none" stroke="#ecfdf5" strokeWidth="1.2" />
        </g>
      );
      break;
    case 'trade_pact':
      glyph = (
        <g stroke="#fef3c7" strokeWidth="1.2" fill="none">
          <line x1="-5" y1="-1" x2="5" y2="-1" />
          <line x1="0" y1="-4.5" x2="0" y2="5" />
          <path d="M -5,-1 L -6.5,2.5 L -3.5,2.5 Z" fill="#f59e0b" />
          <path d="M 5,-1 L 3.5,2.5 L 6.5,2.5 Z" fill="#f59e0b" />
        </g>
      );
      break;
    case 'embargo_lock':
      glyph = (
        <g>
          <rect x="-4.5" y="-1" width="9" height="6" rx="1" fill="#fb923c" stroke="#431407" strokeWidth="0.9" />
          <path d="M -2.5,-1 L -2.5,-3.5 A 2.5 2.5 0 0 1 2.5,-3.5 L 2.5,-1" fill="none" stroke="#fed7aa" strokeWidth="1.2" />
        </g>
      );
      break;
    case 'vassal_crown':
      glyph = (
        <polygon
          points="-5.5,4 -6,-3 -2.5,0 0,-4.5 2.5,0 6,-3 5.5,4"
          fill="#d8b4fe"
          stroke="#3b0764"
          strokeWidth="0.9"
        />
      );
      break;
    default:
      glyph = <rect x="-3" y="-3" width="6" height="6" transform="rotate(45)" fill="#cbd5e1" />;
      break;
  }

  return (
    <g transform={`translate(${link.midSvg.x}, ${link.midSvg.y})`} pointerEvents="none">
      <polygon
        points="0,-11 11,0 0,11 -11,0"
        fill="#11191c"
        stroke={strokeColor}
        strokeWidth="1.6"
      />
      {glyph}
      {dynasticMarriage && (
        <polygon points="10,-10 13,-7 10,-4 7,-7" fill="#fde047" stroke="#422006" strokeWidth="0.7" />
      )}
    </g>
  );
}

function renderExpeditionModeToken(modeIconKind: ExpeditionModeIconKind): React.ReactNode {
  switch (modeIconKind) {
    case 'longship':
      return (
        <g>
          <path d="M -6 2 Q 0 6 6 2 L 4 -1 L -4 -1 Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="0.8" />
          <polygon points="-2,-1 2,-6 4,-1" fill="#f8fafc" />
        </g>
      );
    case 'horse':
      return (
        <path
          d="M -5 4 L -3 -2 L 0 -5 L 5 -3 L 3 0 L 4 4 Z"
          fill="#fbbf24"
          stroke="#1c1917"
          strokeWidth="0.8"
        />
      );
    case 'rover':
      return (
        <g>
          <rect x="-6" y="-3" width="12" height="5.5" rx="1.4" fill="#f97316" stroke="#1c1917" strokeWidth="0.8" />
          <rect x="-4" y="2.5" width="3" height="2" rx="0.5" fill="#e2e8f0" />
          <rect x="1" y="2.5" width="3" height="2" rx="0.5" fill="#e2e8f0" />
        </g>
      );
    case 'pod':
      return (
        <path
          d="M 0 -6 L 4.5 1 L 2.5 5 L -2.5 5 L -4.5 1 Z"
          fill="#22d3ee"
          stroke="#0f172a"
          strokeWidth="0.9"
        />
      );
    case 'boot':
    default:
      return (
        <path
          d="M -4 -5 L 1 -5 L 1 1 L 5 2 L 5 5 L -4 5 Z"
          fill="#a7f3d0"
          stroke="#064e3b"
          strokeWidth="0.8"
        />
      );
  }
}

function renderTravelModeIconComponent(mode: TravelMode): React.ReactNode {
  switch (mode) {
    case 'foot_caravan':
      return <Footprints className="w-4 h-4 shrink-0 text-emerald-300" />;
    case 'horse_cavalry':
      return <Navigation className="w-4 h-4 shrink-0 text-amber-300" />;
    case 'river_longship':
      return <Ship className="w-4 h-4 shrink-0 text-sky-300" />;
    case 'steam_rover':
      return <Truck className="w-4 h-4 shrink-0 text-orange-300" />;
    case 'transport_pod':
      return <Rocket className="w-4 h-4 shrink-0 text-cyan-300" />;
  }
}

function treatyBadgeToneClass(status: DiplomaticTreatyStatus): string {
  switch (status) {
    case 'at_war':
      return 'bg-rose-950/85 border-rose-500/60 text-rose-200';
    case 'allied':
      return 'bg-emerald-950/85 border-emerald-500/55 text-emerald-200';
    case 'trade_pact':
      return 'bg-amber-950/85 border-amber-500/55 text-amber-200';
    case 'vassal':
      return 'bg-purple-950/85 border-purple-500/55 text-purple-200';
    case 'embargo':
      return 'bg-orange-950/85 border-orange-500/55 text-orange-200';
    default:
      return 'bg-slate-800/85 border-slate-600/60 text-slate-200';
  }
}

// ============================================================================
// Interactive Grand World Map Canvas Component
// ============================================================================

export const GrandWorldMapCanvas: React.FC<GrandWorldMapCanvasProps> = ({
  world,
  activeExpeditions = [],
  selectedRegionId: controlledRegionId,
  selectedSettlementId: controlledSettlementId,
  availableChemfuel,
  partySize = 3,
  onSelectRegion,
  onSelectSettlement,
  onPlanExpedition,
  className = '',
}) => {
  const [internalRegionId, setInternalRegionId] = useState<string | null>(
    controlledRegionId ?? null
  );
  const [internalSettlementId, setInternalSettlementId] = useState<string | null>(
    controlledSettlementId ?? null
  );
  const [layers, setLayers] = useState<GrandWorldMapLayers>(DEFAULT_GRAND_WORLD_LAYERS);
  const [previewMode, setPreviewMode] = useState<TravelMode | null>(null);

  const effectiveRegionId = controlledRegionId ?? internalRegionId;
  const effectiveSettlementId = controlledSettlementId ?? internalSettlementId;

  const vm = useMemo(
    () =>
      buildGrandWorldMapViewModel(world, effectiveRegionId, activeExpeditions, {
        availableChemfuel,
        selectedSettlementId: effectiveSettlementId,
        partySize,
      }),
    [world, effectiveRegionId, activeExpeditions, availableChemfuel, effectiveSettlementId, partySize]
  );

  const activePreviewPlan = useMemo(() => {
    if (!previewMode) return null;
    const match = vm.selectedDetail.expeditionPlans.find((p) => p.mode === previewMode);
    return match && match.reachable && match.previewPathD ? match : null;
  }, [previewMode, vm.selectedDetail.expeditionPlans]);

  const handleSelectRegion = (regionId: string) => {
    setInternalRegionId(regionId);
    setInternalSettlementId(null);
    setPreviewMode(null);
    onSelectRegion?.(regionId);
  };

  const handleSelectSettlement = (settlement: GrandWorldSettlementView) => {
    setInternalRegionId(settlement.regionId);
    setInternalSettlementId(settlement.id);
    setPreviewMode(null);
    onSelectRegion?.(settlement.regionId);
    onSelectSettlement?.(settlement.id, settlement.regionId);
  };

  const handleToggleLayer = (key: GrandWorldLayerKey) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleTriggerExpeditionPlan = (plan: GrandWorldExpeditionPlanOption) => {
    if (plan.disabled) return;
    setPreviewMode(plan.mode);
    onPlanExpedition?.(plan);
  };

  const { selectedDetail, geopoliticsSummary } = vm;
  const activeDiplomacyLinks = vm.geopoliticsLinks.filter((l) => l.isActiveTreaty);

  return (
    <section
      data-testid="grand-world-map-canvas"
      aria-label="Grand Frontier Continental World Map"
      className={`w-full max-w-full min-w-0 overflow-x-hidden flex flex-col gap-3 text-[#F1EDE2] ${className}`}
    >
      {/* Atlas Header & Geopolitics Pulse Bar */}
      <div className="rim-panel min-w-0 rounded-2xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 shrink-0 text-[#E8AD55]" />
          <div className="min-w-0">
            <h2 className="rim-display text-sm sm:text-base font-bold uppercase tracking-[0.07em] text-[#F1EDE2] truncate">
              Grand Frontier World Atlas
            </h2>
            <p className="text-[11px] text-[#AEC0C1] break-words">
              Day {vm.currentDay} · {vm.regions.length} Unique Regions · {vm.settlements.length} Settlements · Dominant: {geopoliticsSummary.dominantFactionName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-[11px] font-semibold rf-nums">
          <span className="px-2 py-0.5 rounded-full bg-rose-950/80 border border-rose-500/45 text-rose-200">
            {geopoliticsSummary.totalWars} Wars
          </span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/45 text-emerald-200">
            {geopoliticsSummary.totalAlliances} Alliances
          </span>
          <span className="px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/45 text-amber-200">
            {geopoliticsSummary.totalTradePacts} Trade Pacts
          </span>
          {vm.expeditionRoutes.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-sky-950/80 border border-sky-400/50 text-sky-200">
              {vm.expeditionRoutes.length} Active Routes
            </span>
          )}
        </div>
      </div>

      {/* Interactive Map Layer Controls (>= 44px touch targets, 390px wrap-safe) */}
      <div
        data-testid="grand-world-layer-controls"
        role="toolbar"
        aria-label="World map overlay layers"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 w-full min-w-0"
      >
        {GRAND_WORLD_LAYER_CONTROLS.map((ctrl) => {
          const active = layers[ctrl.key];
          return (
            <button
              key={ctrl.key}
              type="button"
              data-testid={`layer-toggle-${ctrl.key}`}
              aria-pressed={active}
              onClick={() => handleToggleLayer(ctrl.key)}
              className={`min-h-[44px] min-w-0 px-2.5 py-2 rounded-xl border text-xs font-bold leading-tight flex items-center justify-center gap-1.5 text-center break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                active
                  ? 'bg-[#2a3f46] border-[#E8AD55]/75 text-[#F1EDE2] shadow-[inset_0_1px_0_rgba(255,236,196,0.2)]'
                  : 'bg-[#172328] border-[#AEC0C1]/25 text-[#AEC0C1] hover:border-[#E8AD55]/45'
              }`}
            >
              <Layers className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#E8AD55]' : 'text-slate-400'}`} />
              <span className="min-w-0 break-words">{ctrl.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Responsive Split: Portrait Stacked (390x844) / Landscape 2-Column (844x390+) */}
      <div className="rf-sector-layout grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-3 min-w-0 items-start">
        {/* Left Column: Illustrated Continental Cartography SVG Map */}
        <div className="rim-panel min-w-0 rounded-2xl p-2.5 sm:p-3 flex flex-col gap-2.5">
          <div className="relative w-full min-w-0 rounded-xl overflow-hidden border border-[#E8AD55]/40 bg-[#102533] shadow-[inset_0_0_24px_rgba(6,16,24,0.75)]">
            <svg
              data-testid="grand-world-svg"
              viewBox={vm.viewBox}
              className="block w-full h-auto select-none"
              role="img"
              aria-label="Illustrated continental map with unique regions, clan borders, sea lanes, settlements, and active expedition routes"
            >
              <defs>
                <radialGradient id="gwOceanBathymetry" cx="46%" cy="48%" r="64%">
                  <stop offset="0%" stopColor="#1e4459" />
                  <stop offset="62%" stopColor="#153142" />
                  <stop offset="100%" stopColor="#0d202c" />
                </radialGradient>
                <linearGradient id="gwParchmentWash" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#f5e6c8" stopOpacity="0.16" />
                  <stop offset="50%" stopColor="#d8bc8a" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#3b2c1a" stopOpacity="0.22" />
                </linearGradient>
                <pattern id="gwChartGrid" width="46" height="40" patternUnits="userSpaceOnUse">
                  <path
                    d="M 46 0 L 0 0 0 40"
                    fill="none"
                    stroke="#d4c39f"
                    strokeOpacity="0.08"
                    strokeWidth="0.7"
                  />
                </pattern>
              </defs>

              {/* Deep Ocean Backdrop & Cartographic Graticule */}
              <rect x="0" y="0" width={vm.svgWidth} height={vm.svgHeight} fill="url(#gwOceanBathymetry)" />
              <rect
                x={MAP_PAD_X}
                y={MAP_PAD_Y}
                width={vm.gridWidth * CELL_W}
                height={vm.gridHeight * CELL_H}
                fill="url(#gwChartGrid)"
              />

              {/* Layer 1: Organic Terrain Polygons & Bathymetry Cells */}
              <g data-testid="svg-layer-terrain">
                {vm.terrainCells.map((cell) => {
                  const isSelectedRegion = cell.regionId === vm.selectedRegionId;
                  return (
                    <g
                      key={cell.key}
                      onClick={() => handleSelectRegion(cell.regionId)}
                      className="cursor-pointer"
                    >
                      <polygon
                        points={cell.polygonPoints}
                        fill={cell.fillColor}
                        stroke={cell.terrain === 'ocean' ? '#244f66' : '#806f54'}
                        strokeWidth={cell.terrain === 'ocean' ? 0.55 : 0.7}
                        strokeOpacity={cell.terrain === 'ocean' ? 0.42 : 0.36}
                      />
                      {cell.isCoastalWater && (
                        <path
                          d={`M ${cell.cx - 11} ${cell.cy} Q ${cell.cx - 5} ${cell.cy - 3} ${cell.cx} ${cell.cy} T ${cell.cx + 11} ${cell.cy}`}
                          fill="none"
                          stroke="#76c2dc"
                          strokeOpacity="0.28"
                          strokeWidth="1"
                        />
                      )}
                      {cell.isDeepOcean && cell.featureVariant === 0 && (
                        <path
                          d={`M ${cell.cx - 10} ${cell.cy + 2} Q ${cell.cx - 3} ${cell.cy - 1.5} ${cell.cx + 4} ${cell.cy + 2}`}
                          fill="none"
                          stroke="#5da7c2"
                          strokeOpacity="0.18"
                          strokeWidth="0.9"
                        />
                      )}
                      {layers.terrainRegions && cell.terrain !== 'ocean' && renderTerrainIllustration(cell)}
                      {isSelectedRegion && layers.terrainRegions && (
                        <polygon
                          points={cell.polygonPoints}
                          fill="#f6d38b"
                          fillOpacity="0.14"
                          pointerEvents="none"
                        />
                      )}
                    </g>
                  );
                })}
              </g>

              {/* Multi-Ring Coastal Bathymetry Halos & Ink Shorelines */}
              <g pointerEvents="none" data-testid="svg-layer-coastlines">
                {vm.coastlineSegments.map((seg, idx) => (
                  <path
                    key={`shoal_outer_${idx}`}
                    d={`M ${seg.x1} ${seg.y1} Q ${seg.mx} ${seg.my} ${seg.x2} ${seg.y2}`}
                    fill="none"
                    stroke="#52a4bf"
                    strokeOpacity="0.24"
                    strokeWidth="11"
                    strokeLinecap="round"
                  />
                ))}
                {vm.coastlineSegments.map((seg, idx) => (
                  <path
                    key={`shoal_inner_${idx}`}
                    d={`M ${seg.x1} ${seg.y1} Q ${seg.mx} ${seg.my} ${seg.x2} ${seg.y2}`}
                    fill="none"
                    stroke="#8ed3e6"
                    strokeOpacity="0.34"
                    strokeWidth="4.6"
                    strokeLinecap="round"
                  />
                ))}
                {vm.coastlineSegments.map((seg, idx) => (
                  <path
                    key={`shore_ink_${idx}`}
                    d={`M ${seg.x1} ${seg.y1} Q ${seg.mx} ${seg.my} ${seg.x2} ${seg.y2}`}
                    fill="none"
                    stroke="#3e3325"
                    strokeOpacity="0.88"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                ))}
              </g>

              {/* Layer 2: Translucent Clan & Kingdom Territories + Sovereign Frontier Borders */}
              {layers.clansBorders && (
                <g pointerEvents="none" data-testid="svg-layer-clans">
                  {vm.terrainCells.map((cell) => {
                    if (!cell.ownerColorHex || cell.terrain === 'ocean') return null;
                    return (
                      <polygon
                        key={`clan_fill_${cell.key}`}
                        points={cell.polygonPoints}
                        fill={cell.ownerColorHex}
                        fillOpacity={cell.isPlayerOwned ? 0.24 : 0.21}
                      />
                    );
                  })}
                  {vm.clanTerritories.map((clan) => (
                    <g key={`clan_border_${clan.factionId}`}>
                      {clan.borderSegments.map((seg, idx) => (
                        <g key={`${clan.factionId}_seg_${idx}`}>
                          <path
                            d={`M ${seg.x1} ${seg.y1} Q ${seg.mx} ${seg.my} ${seg.x2} ${seg.y2}`}
                            fill="none"
                            stroke="#0f172a"
                            strokeOpacity="0.7"
                            strokeWidth="3.8"
                            strokeLinecap="round"
                          />
                          <path
                            d={`M ${seg.x1} ${seg.y1} Q ${seg.mx} ${seg.my} ${seg.x2} ${seg.y2}`}
                            fill="none"
                            stroke={clan.colorHex}
                            strokeOpacity="0.92"
                            strokeWidth="2.1"
                            strokeDasharray={clan.archetype === 'viking_clan' || clan.archetype === 'outlaw_syndicate' ? '6 3' : undefined}
                            strokeLinecap="round"
                          />
                        </g>
                      ))}
                    </g>
                  ))}
                </g>
              )}

              {/* Subtle Region Perimeter Outlines */}
              {layers.terrainRegions && (
                <g pointerEvents="none">
                  {vm.regions.map((region) =>
                    region.borderSegments.map((seg, idx) => (
                      <path
                        key={`reg_${region.id}_${idx}`}
                        d={`M ${seg.x1} ${seg.y1} Q ${seg.mx} ${seg.my} ${seg.x2} ${seg.y2}`}
                        fill="none"
                        stroke={region.isSelected ? '#fde047' : '#2f271d'}
                        strokeOpacity={region.isSelected ? 0.92 : 0.34}
                        strokeWidth={region.isSelected ? 2.4 : 1.05}
                        strokeDasharray={region.isSelected ? '5 3' : '3 3'}
                      />
                    ))
                  )}
                </g>
              )}

              {/* Layer 3: Winding Blue Rivers, Dotted Sea Lanes & Caravan Trade Roads */}
              {layers.seaTradeLanes && (
                <g pointerEvents="none" data-testid="svg-layer-lanes">
                  {/* Overland trade roads */}
                  {vm.tradeRoadPaths.map((seg) => (
                    <g key={seg.id}>
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#4c3820"
                        strokeOpacity="0.52"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                      />
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#f1d39a"
                        strokeOpacity="0.82"
                        strokeWidth="1.5"
                        strokeDasharray="4 3"
                        strokeLinecap="round"
                      />
                    </g>
                  ))}

                  {/* Winding navigable rivers */}
                  {vm.riverPaths.map((seg) => (
                    <g key={seg.id}>
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#194d69"
                        strokeOpacity="0.82"
                        strokeWidth="6.4"
                        strokeLinecap="round"
                      />
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#46a3cc"
                        strokeOpacity="0.92"
                        strokeWidth="3.4"
                        strokeLinecap="round"
                      />
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#a8e4f5"
                        strokeOpacity="0.65"
                        strokeWidth="1.1"
                        strokeLinecap="round"
                      />
                    </g>
                  ))}

                  {/* Dotted sea lanes for Viking Longships & River Skiffs */}
                  {vm.seaLanePaths.map((seg, idx) => (
                    <g key={seg.id}>
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#7dd3fc"
                        strokeOpacity="0.82"
                        strokeWidth="1.85"
                        strokeDasharray="4 4"
                        strokeLinecap="round"
                      />
                      {idx % 3 === 0 && (
                        <path
                          d="M -3 -2.5 L 3 0 L -3 2.5"
                          transform={`translate(${seg.midX}, ${seg.midY}) rotate(${seg.angleDeg})`}
                          fill="none"
                          stroke="#bae6fd"
                          strokeOpacity="0.72"
                          strokeWidth="1.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                    </g>
                  ))}
                </g>
              )}

              {/* Warm Frontier Parchment Vignette */}
              <rect
                x={MAP_PAD_X}
                y={MAP_PAD_Y}
                width={vm.gridWidth * CELL_W}
                height={vm.gridHeight * CELL_H}
                fill="url(#gwParchmentWash)"
                pointerEvents="none"
              />

              {/* Layer 4: Geopolitics & Wars Diplomacy Arcs */}
              {layers.geopoliticsWars && (
                <g pointerEvents="none" data-testid="svg-layer-geopolitics">
                  {activeDiplomacyLinks.map((link) => (
                    <g key={link.id}>
                      <path
                        d={link.arcPathD}
                        fill="none"
                        stroke="#090f13"
                        strokeOpacity="0.52"
                        strokeWidth="4.2"
                        strokeLinecap="round"
                      />
                      <path
                        d={link.arcPathD}
                        fill="none"
                        stroke={link.strokeColor}
                        strokeOpacity="0.9"
                        strokeWidth={link.status === 'at_war' ? 2.4 : 1.9}
                        strokeDasharray={
                          link.status === 'at_war'
                            ? '7 4'
                            : link.status === 'trade_pact'
                              ? '2.5 4'
                              : link.status === 'embargo'
                                ? '5 3 2 3'
                                : undefined
                        }
                        strokeLinecap="round"
                      />
                      {renderDiplomacySymbolBadge(link)}
                    </g>
                  ))}
                </g>
              )}

              {/* Frontier Points of Interest (Ancient Ruins / Vaults / Wrecks) */}
              <g data-testid="svg-layer-pois">
                {vm.pois.map((poi) => (
                  <g
                    key={poi.id}
                    transform={`translate(${poi.svgX}, ${poi.svgY})`}
                    onClick={() => handleSelectRegion(poi.regionId)}
                    className="cursor-pointer"
                  >
                    <polygon
                      points="0,-9 9,0 0,9 -9,0"
                      fill={poi.explored ? '#334155' : '#1f2937'}
                      stroke={poi.discovered ? '#f6c967' : '#94a3b8'}
                      strokeWidth="1.4"
                    />
                    <polygon
                      points="0,-4.5 4.5,0 0,4.5 -4.5,0"
                      fill={poi.explored ? '#94a3b8' : poi.discovered ? '#2dd4bf' : '#cbd5e1'}
                    />
                  </g>
                ))}
              </g>

              {/* Planned Multi-Day Expedition Route Preview Arc */}
              {activePreviewPlan && (
                <g pointerEvents="none" data-testid="svg-planned-route-preview">
                  <path
                    d={activePreviewPlan.previewPathD}
                    fill="none"
                    stroke="#0f172a"
                    strokeOpacity="0.7"
                    strokeWidth="5.4"
                    strokeLinecap="round"
                  />
                  <path
                    d={activePreviewPlan.previewPathD}
                    fill="none"
                    stroke="#fde047"
                    strokeOpacity="0.95"
                    strokeWidth="2.8"
                    strokeDasharray="7 4"
                    strokeLinecap="round"
                  />
                </g>
              )}

              {/* Active Multi-Day Expedition Route Arcs, Waypoints, Mode Icon & Progress/ETA */}
              <g pointerEvents="none" data-testid="svg-layer-expeditions">
                {vm.expeditionRoutes.map((route) => (
                  <g key={route.id}>
                    <path
                      d={route.svgPathD}
                      fill="none"
                      stroke="#0a1218"
                      strokeOpacity="0.72"
                      strokeWidth="4.8"
                      strokeLinecap="round"
                    />
                    <path
                      d={route.svgPathD}
                      fill="none"
                      stroke={route.crossesHostileTerritory ? '#fb7185' : '#7dd3fc'}
                      strokeOpacity="0.9"
                      strokeWidth="2.4"
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                    />
                    {route.completedSvgPathD && (
                      <path
                        d={route.completedSvgPathD}
                        fill="none"
                        stroke="#fbbf24"
                        strokeOpacity="0.95"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                    )}
                    {route.waypoints.map((wp, idx) => (
                      <polygon
                        key={`${route.id}_wp_${idx}`}
                        points={`${wp.svgX},${wp.svgY - 3.5} ${wp.svgX + 3.5},${wp.svgY} ${wp.svgX},${wp.svgY + 3.5} ${wp.svgX - 3.5},${wp.svgY}`}
                        fill="#f8fafc"
                        stroke="#0f172a"
                        strokeWidth="0.9"
                      />
                    ))}
                    {/* Moving Expedition Token + Progress% & ETA Days Pill */}
                    <g transform={`translate(${route.currentMarker.svgX}, ${route.currentMarker.svgY})`}>
                      <polygon
                        points="0,-12 11,-5 11,6 0,12 -11,6 -11,-5"
                        fill="#11191c"
                        stroke="#fbbf24"
                        strokeWidth="1.7"
                      />
                      {renderExpeditionModeToken(route.modeIconKind)}
                      <rect
                        x="-31"
                        y="13"
                        width="62"
                        height="15"
                        rx="4"
                        fill="#0f172a"
                        fillOpacity="0.92"
                        stroke="#fbbf24"
                        strokeWidth="0.9"
                      />
                      <text
                        x="0"
                        y="23.5"
                        textAnchor="middle"
                        fill="#fef3c7"
                        fontSize="8.5"
                        fontWeight="700"
                      >
                        {route.progressPct}% · {route.etaLabel}
                      </text>
                    </g>
                  </g>
                ))}
              </g>

              {/* Named Geographic Region Cartographic Banners */}
              {layers.terrainRegions && (
                <g data-testid="svg-layer-region-labels">
                  {vm.regions.map((region) => {
                    const width = Math.max(92, region.name.length * 5.7 + 16);
                    return (
                      <g
                        key={`label_${region.id}`}
                        transform={`translate(${region.labelPos.x}, ${region.labelPos.y})`}
                        onClick={() => handleSelectRegion(region.id)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={-width / 2}
                          y="-9"
                          width={width}
                          height="18"
                          rx="4"
                          fill={region.isSelected ? '#2c2214' : '#131d23'}
                          fillOpacity={region.isSelected ? 0.94 : 0.78}
                          stroke={region.isSelected ? '#fde047' : region.accentColorHex}
                          strokeWidth={region.isSelected ? 1.5 : 0.9}
                        />
                        <text
                          x="0"
                          y="3"
                          textAnchor="middle"
                          fill={region.isSelected ? '#fef08a' : '#f1ede2'}
                          fontSize="9"
                          fontWeight="700"
                          letterSpacing="0.03em"
                        >
                          {region.name}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Distinct Custom Architectural Icons per Settlement (Zero Plain Dots!) */}
              <g data-testid="svg-layer-settlements">
                {vm.settlements.map((settlement) => {
                  const nameWidth = Math.max(66, settlement.name.length * 5.2 + 12);
                  return (
                    <g
                      key={settlement.id}
                      data-testid={`settlement-marker-${settlement.id}`}
                      data-icon-kind={settlement.iconKind}
                      transform={`translate(${settlement.svgX}, ${settlement.svgY})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${settlement.name} — ${settlement.iconLabel}`}
                      onClick={() => handleSelectSettlement(settlement)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectSettlement(settlement);
                        }
                      }}
                      className="cursor-pointer focus:outline-none"
                    >
                      {/* Generous invisible hit area */}
                      <rect x="-24" y="-24" width="48" height="48" fill="transparent" />
                      {renderSettlementArchitecturalIcon(settlement)}
                      <rect
                        x={-nameWidth / 2}
                        y="16"
                        width={nameWidth}
                        height="14"
                        rx="3.5"
                        fill="#10181d"
                        fillOpacity="0.92"
                        stroke={settlement.isSelected ? '#fde047' : settlement.colorHex}
                        strokeWidth="0.85"
                      />
                      <text
                        x="0"
                        y="25.5"
                        textAnchor="middle"
                        fill="#f8fafc"
                        fontSize="8.2"
                        fontWeight="700"
                      >
                        {settlement.name}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* Engraved Atlas Border & Brass Compass Rose */}
              <g pointerEvents="none">
                <rect
                  x={MAP_PAD_X}
                  y={MAP_PAD_Y}
                  width={vm.gridWidth * CELL_W}
                  height={vm.gridHeight * CELL_H}
                  fill="none"
                  stroke="#e8ad55"
                  strokeOpacity="0.62"
                  strokeWidth="2"
                />
                <rect
                  x={MAP_PAD_X - 5}
                  y={MAP_PAD_Y - 5}
                  width={vm.gridWidth * CELL_W + 10}
                  height={vm.gridHeight * CELL_H + 10}
                  fill="none"
                  stroke="#d4b483"
                  strokeOpacity="0.35"
                  strokeWidth="1"
                />
                {/* Ornate Brass Compass Rose in bottom-left maritime corner */}
                <g transform={`translate(${MAP_PAD_X + 34}, ${vm.svgHeight - MAP_PAD_Y - 34})`}>
                  <polygon points="0,-20 4,-4 20,0 4,4 0,20 -4,4 -20,0 -4,-4" fill="#e8ad55" stroke="#11191c" strokeWidth="1" />
                  <polygon points="0,-13 2.5,-2.5 13,0 2.5,2.5 0,13 -2.5,2.5 -13,0 -2.5,-2.5" fill="#1b2a32" />
                  <polygon points="0,-20 4,-4 0,0" fill="#fef08a" />
                  <text x="0" y="-23" textAnchor="middle" fill="#f1ede2" fontSize="8.5" fontWeight="800">
                    N
                  </text>
                </g>
              </g>
            </svg>
          </div>

          {/* 1-Tap Named Region Quick-Select Strip (>= 44px touch targets, 390px wrap-safe) */}
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
              <span>Charted Frontier Regions</span>
              <span className="rf-nums">{vm.regions.length} Regions</span>
            </div>
            <div className="flex flex-wrap gap-1.5 min-w-0">
              {vm.regions.map((region) => (
                <button
                  key={region.id}
                  type="button"
                  data-testid={`region-chip-${region.id}`}
                  aria-pressed={region.isSelected}
                  onClick={() => handleSelectRegion(region.id)}
                  className={`min-h-[44px] min-w-0 px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                    region.isSelected
                      ? 'bg-[#2c3f46] border-[#E8AD55] text-[#FEF3C7]'
                      : 'bg-[#172328] border-[#AEC0C1]/25 text-[#D7E3E4] hover:border-[#E8AD55]/50'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 shrink-0 rotate-45 border border-black/40"
                    style={{ backgroundColor: region.accentColorHex }}
                  />
                  <span className="min-w-0 break-words text-left">{region.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Active Multi-Day Expeditions Live Strip */}
          {vm.expeditionRoutes.length > 0 && (
            <div
              data-testid="grand-world-active-expeditions"
              className="rounded-xl bg-[#162227] border border-[#65B5CE]/35 p-2.5 flex flex-col gap-2 min-w-0"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[#98DBEC]">
                <span className="flex items-center gap-1.5">
                  <Route className="w-3.5 h-3.5 shrink-0" />
                  Active Multi-Day Expeditions ({vm.expeditionRoutes.length})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                {vm.expeditionRoutes.map((exp) => (
                  <div
                    key={exp.id}
                    className="rounded-xl bg-[#203036] border border-[#AEC0C1]/20 p-2 flex flex-col gap-1 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-xs font-bold text-[#F1EDE2] truncate">{exp.label}</span>
                      <span className="text-[11px] font-bold text-[#E8AD55] shrink-0 rf-nums">
                        {exp.progressPct}% · {exp.etaLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#AEC0C1] break-words">
                      {exp.origin.label} to {exp.destination.label} · {exp.modeLabel} ({exp.partyCount} crew)
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#11191C] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#65B5CE] to-[#E8AD55]"
                        style={{ width: `${exp.progressPct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Selected Region / Clan Detail Drawer */}
        <aside
          data-testid="grand-world-detail-drawer"
          aria-label="Selected Region and Clan Detail Drawer"
          className="rim-panel-warm min-w-0 rounded-2xl p-3 flex flex-col gap-3 break-words"
        >
          {/* Region Identity & Climate */}
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#E8AD55]">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{selectedDetail.region.climateLabel}</span>
                </div>
                <h3 className="rim-display text-base sm:text-lg font-bold text-[#F1EDE2] leading-tight break-words">
                  {selectedDetail.region.name}
                </h3>
              </div>
              <span
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0"
                style={{
                  borderColor: selectedDetail.region.controllingColorHex,
                  backgroundColor: 'rgba(17, 25, 28, 0.78)',
                  color: '#F1EDE2',
                }}
              >
                {selectedDetail.region.controllingFactionName}
              </span>
            </div>
            <p className="text-xs text-[#D3DFDF] leading-relaxed break-words">
              {selectedDetail.region.description}
            </p>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="px-2 py-0.5 rounded-md bg-[#182429] border border-[#AEC0C1]/25 text-[#CBD8D9]">
                Terrain: {selectedDetail.region.dominantTerrainLabel}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-amber-950/60 border border-amber-500/40 text-amber-200">
                Hazard: {selectedDetail.region.localHazard} (+{selectedDetail.region.hazardRiskBonusPct}% risk)
              </span>
            </div>
          </div>

          {/* Unique Specialty Resources & Trade Bonus */}
          <div className="rounded-xl bg-[#162328] border border-[#AEC0C1]/20 p-2.5 flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-[#E8AD55]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Unique Specialty Resources</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedDetail.region.specialtyBadges.map((badge) => (
                <span
                  key={badge.label}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    badge.isPrimary
                      ? 'bg-amber-900/55 border-amber-400/55 text-amber-100'
                      : 'bg-[#223339] border-[#AEC0C1]/25 text-[#E5ECEC]'
                  }`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
              {selectedDetail.region.tradeBonusCommodityLabel}: {selectedDetail.region.tradeBonusSummary}
            </p>
          </div>

          {/* Controlling Clan / Kingdom, Ruler & Heir */}
          {selectedDetail.controllingClan && (
            <div
              data-testid="grand-world-clan-card"
              className="rounded-xl bg-[#162328] border border-[#AEC0C1]/25 p-2.5 flex flex-col gap-2 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-[#AEC0C1]">
                    <Crown className="w-3.5 h-3.5 shrink-0 text-[#E8AD55]" />
                    <span>{selectedDetail.controllingClan.archetypeLabel}</span>
                  </div>
                  <div className="text-sm font-bold text-[#F1EDE2] break-words">
                    {selectedDetail.controllingClan.name} · {selectedDetail.controllingClan.clanName}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${treatyBadgeToneClass(
                    selectedDetail.controllingClan.playerTreaty
                  )}`}
                >
                  {selectedDetail.controllingClan.playerTreatyLabel}
                </span>
              </div>

              <p className="text-[11px] italic text-[#CBD8D9] break-words">
                &ldquo;{selectedDetail.controllingClan.bannerMotto}&rdquo;
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs min-w-0">
                <div className="rounded-lg bg-[#203036] border border-[#AEC0C1]/15 p-2 min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#E8AD55]">
                    Ruler
                  </div>
                  <div className="font-semibold text-[#F1EDE2] break-words">
                    {selectedDetail.controllingClan.rulerLabel}
                  </div>
                  <div className="text-[11px] text-[#AEC0C1] break-words">
                    Trait: {selectedDetail.controllingClan.rulerTrait}
                  </div>
                </div>
                <div className="rounded-lg bg-[#203036] border border-[#AEC0C1]/15 p-2 min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#65B5CE]">
                    Heir
                  </div>
                  <div className="font-semibold text-[#F1EDE2] break-words">
                    {selectedDetail.controllingClan.heirLabel}
                  </div>
                  <div className="text-[11px] text-[#AEC0C1] break-words">
                    Trait: {selectedDetail.controllingClan.heirTrait}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] text-[#CBD8D9] rf-nums">
                <span className="flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5 text-[#71BD88]" />
                  Military Power {selectedDetail.controllingClan.militaryPower}
                </span>
                <span>Territory: {selectedDetail.controllingClan.controlledTileCount} tiles</span>
                {selectedDetail.controllingClan.vassalOfName && (
                  <span className="text-purple-200">
                    Vassal of {selectedDetail.controllingClan.vassalOfName}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Active Treaties (War / Alliance / Trade Pact / Vassal / Embargo) */}
          <div className="rounded-xl bg-[#162328] border border-[#AEC0C1]/20 p-2.5 flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-[#E8AD55]">
              <Scale className="w-3.5 h-3.5 shrink-0" />
              <span>Active Treaties & Geopolitics</span>
            </div>
            {selectedDetail.activeTreaties.length === 0 ? (
              <p className="text-xs text-[#AEC0C1]">No active diplomatic treaties recorded in this frontier.</p>
            ) : (
              <div className="flex flex-col gap-1.5 min-w-0">
                {selectedDetail.activeTreaties.slice(0, 6).map((tr) => (
                  <div
                    key={tr.id}
                    className="rounded-lg bg-[#1E2D33] border border-[#AEC0C1]/15 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#F1EDE2] break-words">
                        {tr.counterpartyName}
                      </div>
                      <div className="text-[11px] text-[#AEC0C1] break-words">{tr.detailLine}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 flex items-center gap-1 ${treatyBadgeToneClass(
                        tr.status
                      )}`}
                    >
                      {tr.status === 'at_war' && <Swords className="w-3 h-3 shrink-0" />}
                      {tr.status === 'embargo' && <Flame className="w-3 h-3 shrink-0" />}
                      <span>{tr.statusLabel}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Settlements in Selected Region */}
          {selectedDetail.regionSettlements.length > 0 && (
            <div className="flex flex-col gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-[#AEC0C1]">
                <Landmark className="w-3.5 h-3.5 shrink-0 text-[#E8AD55]" />
                <span>Settlements in Region</span>
              </div>
              <div className="flex flex-wrap gap-1.5 min-w-0">
                {selectedDetail.regionSettlements.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={s.isSelected}
                    onClick={() => handleSelectSettlement(s)}
                    className={`min-h-[44px] min-w-0 px-2.5 py-1.5 rounded-xl border text-left flex flex-col justify-center transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                      s.isSelected
                        ? 'bg-[#2c3f46] border-[#E8AD55] text-[#F1EDE2]'
                        : 'bg-[#172328] border-[#AEC0C1]/25 text-[#D7E3E4] hover:border-[#E8AD55]/50'
                    }`}
                  >
                    <span className="text-xs font-bold break-words">
                      {s.name} {s.razed ? '(Razed)' : ''}
                    </span>
                    <span className="text-[10px] text-[#AEC0C1] break-words">
                      {s.iconLabel} · Garrison {s.garrisonStrength}
                      {s.hasPortAccess ? ' · Sea Port' : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Landmarks & Frontier Sites */}
          {(selectedDetail.region.landmarks.length > 0 || selectedDetail.regionPois.length > 0) && (
            <div className="rounded-xl bg-[#162328] border border-[#AEC0C1]/20 p-2.5 flex flex-col gap-1.5 min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.07em] text-[#AEC0C1]">
                Landmarks &amp; Frontier Sites
              </div>
              {selectedDetail.region.landmarks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedDetail.region.landmarks.map((lm) => (
                    <span
                      key={lm}
                      className="px-2 py-0.5 rounded-md bg-[#203036] border border-[#AEC0C1]/20 text-[11px] text-[#DCE6E7]"
                    >
                      {lm}
                    </span>
                  ))}
                </div>
              )}
              {selectedDetail.regionPois.length > 0 && (
                <div className="flex flex-col gap-1 min-w-0">
                  {selectedDetail.regionPois.map((poi) => (
                    <div
                      key={poi.id}
                      className="text-[11px] text-[#CBD8D9] flex flex-wrap items-center justify-between gap-1 min-w-0"
                    >
                      <span className="font-semibold text-[#F1EDE2] break-words">
                        {poi.name} ({poi.kindLabel})
                      </span>
                      <span className="text-[#98DBEC] shrink-0">
                        {poi.explored ? 'Explored' : poi.discovered ? 'Charted' : 'Uncharted'} · Danger {poi.dangerRating}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 1-Tap Plan Multi-Day Expedition Action Buttons (All 5 Modes) */}
          <div
            data-testid="grand-world-expedition-planner"
            className="rounded-xl bg-[#162328] border border-[#E8AD55]/35 p-2.5 flex flex-col gap-2 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-[#E8AD55]">
                <Anchor className="w-3.5 h-3.5 shrink-0" />
                <span>Plan Multi-Day Expedition</span>
              </div>
              <span className="text-[11px] text-[#AEC0C1] truncate">
                Target: {selectedDetail.expeditionPlans[0]?.targetLabel ?? selectedDetail.region.name}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0">
              {selectedDetail.expeditionPlans.map((plan) => {
                const isPreviewing = previewMode === plan.mode && !plan.disabled;
                return (
                  <button
                    key={plan.mode}
                    type="button"
                    data-testid={`plan-expedition-${plan.mode}`}
                    disabled={plan.disabled}
                    onClick={() => handleTriggerExpeditionPlan(plan)}
                    className={`min-h-[44px] min-w-0 px-2.5 py-2 rounded-xl border text-left flex flex-col gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed ${
                      isPreviewing
                        ? 'bg-[#2f454c] border-[#fde047] text-[#FEF9C3]'
                        : 'bg-[#203036] border-[#AEC0C1]/30 text-[#F1EDE2] hover:border-[#E8AD55]/75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 min-w-0 w-full">
                      <span className="flex items-center gap-1.5 text-xs font-bold min-w-0 truncate">
                        {renderTravelModeIconComponent(plan.mode)}
                        <span className="truncate">{plan.shortLabel}</span>
                      </span>
                      <span
                        className={`text-[11px] font-bold rf-nums shrink-0 ${
                          plan.disabled ? 'text-slate-400' : 'text-[#E8AD55]'
                        }`}
                      >
                        {plan.travelDaysLabel}
                      </span>
                    </div>
                    <div
                      className={`flex items-center justify-between gap-1.5 text-[10px] rf-nums w-full ${
                        plan.disabled ? 'text-slate-400' : 'text-[#CBD8D9]'
                      }`}
                    >
                      <span className="shrink-0">{plan.fuelLabel}</span>
                      <span className="truncate text-right">
                        {plan.disabled && plan.disabledReason
                          ? plan.disabledReason
                          : `${plan.cargoCapacityKg} kg · ${plan.ambushRiskPct}% risk`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
};

export default GrandWorldMapCanvas;
