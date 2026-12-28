import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Coins,
  Cpu,
  Crosshair,
  FastForward,
  Flag,
  Flame,
  Footprints,
  Heart,
  Home,
  Package,
  Pause,
  Play,
  Shield,
  ShieldAlert,
  Skull,
  Swords,
  Target,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  ASSAULT_STRATEGIES,
  RAID_TRAVEL_MODES,
  RAID_WEAPON_STATS,
  TACTICAL_MAP_HEIGHT,
  TACTICAL_MAP_WIDTH,
  commandSquadMoveOrTarget,
  computeAssaultDirectionalCoverPct,
  extractAssaultParty,
  getAssaultTile,
  recommendAssaultStrategy,
  setAssaultStrategy,
  stepTacticalAssaultMap,
  type AssaultBodyPart,
  type AssaultExtractionResult,
  type AssaultLootCacheKind,
  type AssaultManualOrder,
  type AssaultStatus,
  type AssaultStrategy,
  type AssaultStructureKind,
  type AssaultTerrainKind,
  type AssaultTurretKind,
  type AssaultUnit,
  type RaidTargetArchetype,
  type RaidTravelMode,
  type RaidWeaponId,
  type TacticalAssaultState,
} from '../game/systems/offensiveRaidMap';

// ============================================================================
// Constants & 100% English Display Catalogs (Zero Raw snake_case IDs!)
// ============================================================================

const CELL_SIZE = 26;
const MAP_PAD_X = 16;
const MAP_PAD_Y = 16;

export interface TacticalStrategyMeta {
  id: AssaultStrategy;
  label: string;
  shortDescription: string;
  tone: 'crimson' | 'amber' | 'sky' | 'emerald' | 'rose';
}

export const TACTICAL_STRATEGY_META: readonly TacticalStrategyMeta[] = [
  {
    id: 'frontal_assault',
    label: 'Frontal Assault',
    shortDescription: 'Breach the main gate directly and overwhelm defenders head-on.',
    tone: 'crimson',
  },
  {
    id: 'flank_breach',
    label: 'Flank & Breach',
    shortDescription: 'Bypass front killboxes through weak timber walls or side gates.',
    tone: 'amber',
  },
  {
    id: 'suppressive_cover',
    label: 'Suppressive Cover',
    shortDescription: 'Hold sandbags and pillars (55%–75% cover) while pinning hostiles.',
    tone: 'sky',
  },
  {
    id: 'loot_and_extract',
    label: 'Loot & Extract',
    shortDescription: 'Seize target vaults and pull out to the west edge once loaded.',
    tone: 'emerald',
  },
  {
    id: 'emergency_retreat',
    label: 'Emergency Retreat',
    shortDescription: 'Break contact immediately and sprint to the west extraction zone.',
    tone: 'rose',
  },
];

export const STRATEGY_LABEL_MAP: Record<AssaultStrategy, string> = {
  frontal_assault: 'Frontal Assault',
  flank_breach: 'Flank & Breach',
  suppressive_cover: 'Suppressive Cover',
  loot_and_extract: 'Loot & Extract',
  emergency_retreat: 'Emergency Retreat',
};

export const ARCHETYPE_LABELS: Record<RaidTargetArchetype, string> = {
  feudal_kingdom: 'Feudal Kingdom Castle',
  viking_clan: 'Viking Longship Fjord',
  outlaw_syndicate: 'Outlaw Canyon Fort',
  spacer_enclave: 'High-Tech Spacer Citadel',
  sacred_citadel: 'Sacred Sanctuary Citadel',
};

export const LOOT_CACHE_KIND_LABELS: Record<AssaultLootCacheKind, string> = {
  treasury_silver: 'Treasury Silver',
  armory_weapons: 'Armory Weapons',
  library_books: 'Knowledge Library',
  bionic_vault: 'Bionic Vault',
  prisoner_cage: 'Prisoner Cage',
  supply_crates: 'Supply Crates',
};

export const TACTICAL_TERRAIN_LABELS: Record<AssaultTerrainKind, string> = {
  grass: 'Grassland',
  dirt: 'Dirt Road',
  sand: 'Canyon Sand',
  water: 'Fjord Water',
  pier: 'Timber Pier',
  stone_floor: 'Stone Courtyard',
  wood_floor: 'Longhouse Floor',
  steel_floor: 'Steel Deck',
  rock: 'Canyon Rock',
};

export const TACTICAL_STRUCTURE_LABELS: Record<AssaultStructureKind, string> = {
  none: 'Open Ground',
  stone_wall: 'Stone Wall',
  wood_wall: 'Timber Palisade',
  steel_wall: 'Steel Bulkhead',
  gate: 'Fortified Gate',
  door: 'Interior Door',
  sandbag: 'Sandbag Barricade',
  chemfuel_barrel: 'Chemfuel Barrel',
  pillar: 'Cover Pillar',
  turret_pad: 'Turret Pad',
  breach_rubble: 'Breach Rubble',
};

export const TURRET_KIND_LABELS: Record<AssaultTurretKind, string> = {
  gate_ballista: 'Gatehouse Ballista',
  mini_turret: 'Mini-Turret',
  autocannon_turret: 'Autocannon Turret',
};

export const ASSAULT_STATUS_LABELS: Record<AssaultStatus, string> = {
  active: 'Active Combat',
  victory_secured: 'Victory Secured',
  extracted: 'Extracted',
  wiped_out: 'Strike Force Lost',
};

export const MANUAL_ORDER_KIND_LABELS: Record<AssaultManualOrder['kind'], string> = {
  move_to: 'Reposition Squad',
  focus_target: 'Focus Fire',
  loot_cache: 'Raid Loot Vault',
  breach_tile: 'Breach Structure',
  extract_move: 'Move to Extract',
};

export const EXTRACTION_OUTCOME_LABELS: Record<AssaultExtractionResult['outcome'], string> = {
  settlement_conquered: 'Settlement Conquered',
  settlement_razed: 'Settlement Razed',
  plunder_raid: 'Plunder Raid Complete',
  partial_extraction: 'Partial Extraction',
  retreated: 'Tactical Retreat',
  wiped_out: 'Strike Force Wiped Out',
};

export const BODY_PART_LABELS: Record<AssaultBodyPart, string> = {
  head: 'Head',
  torso: 'Torso',
  left_arm: 'Left Arm',
  right_arm: 'Right Arm',
  left_leg: 'Left Leg',
  right_leg: 'Right Leg',
};

const REPUTATION_TAG_LABELS: Record<AssaultExtractionResult['diplomaticImpact']['reputationTag'], string> = {
  raider: 'Frontier Raider',
  conqueror: 'Conqueror',
  ravager: 'Citadel Ravager',
  foiled_attacker: 'Repelled Attacker',
};

const CAPTIVE_SOURCE_LABELS: Record<'rescued_prisoner' | 'captured_defender', string> = {
  rescued_prisoner: 'Rescued Prisoner',
  captured_defender: 'Captured Defender',
};

const TERRAIN_PALETTE: Record<AssaultTerrainKind, string> = {
  grass: '#2d462e',
  dirt: '#574634',
  sand: '#785e3c',
  water: '#174463',
  pier: '#825c39',
  stone_floor: '#4c5661',
  wood_floor: '#6a4b30',
  steel_floor: '#324454',
  rock: '#3a322d',
};

const STRUCTURE_PALETTE: Record<AssaultStructureKind, { fill: string; stroke: string } | null> = {
  none: null,
  stone_wall: { fill: '#8b96a3', stroke: '#334155' },
  wood_wall: { fill: '#9f6d3c', stroke: '#452812' },
  steel_wall: { fill: '#64748b', stroke: '#38bdf8' },
  gate: { fill: '#b45309', stroke: '#fbbf24' },
  door: { fill: '#a16207', stroke: '#fde68a' },
  sandbag: { fill: '#c6a96e', stroke: '#5c4926' },
  chemfuel_barrel: { fill: '#dc2626', stroke: '#fde047' },
  pillar: { fill: '#94a3b8', stroke: '#1e293b' },
  turret_pad: { fill: '#475569', stroke: '#f59e0b' },
  breach_rubble: { fill: '#78716c', stroke: '#292524' },
};

const CACHE_ACCENT: Record<AssaultLootCacheKind, { fill: string; stroke: string; badgeClass: string }> = {
  treasury_silver: {
    fill: '#f59e0b',
    stroke: '#fef3c7',
    badgeClass: 'bg-amber-950/70 border-amber-400/50 text-amber-200',
  },
  armory_weapons: {
    fill: '#ea580c',
    stroke: '#ffedd5',
    badgeClass: 'bg-orange-950/70 border-orange-400/50 text-orange-200',
  },
  library_books: {
    fill: '#8b5cf6',
    stroke: '#ede9fe',
    badgeClass: 'bg-violet-950/70 border-violet-400/50 text-violet-200',
  },
  bionic_vault: {
    fill: '#06b6d4',
    stroke: '#cffafe',
    badgeClass: 'bg-cyan-950/70 border-cyan-400/50 text-cyan-200',
  },
  prisoner_cage: {
    fill: '#16a34a',
    stroke: '#dcfce7',
    badgeClass: 'bg-emerald-950/70 border-emerald-400/50 text-emerald-200',
  },
  supply_crates: {
    fill: '#64748b',
    stroke: '#f1f5f9',
    badgeClass: 'bg-slate-800/80 border-slate-400/45 text-slate-200',
  },
};

// ============================================================================
// Pure View Model Contracts (Zero Mutation, Zero NaN, 100% English)
// ============================================================================

export interface TacticalAssaultCellView {
  key: string;
  x: number;
  y: number;
  svgX: number;
  svgY: number;
  cx: number;
  cy: number;
  terrain: AssaultTerrainKind;
  terrainLabel: string;
  structure: AssaultStructureKind;
  structureLabel: string;
  walkable: boolean;
  breachable: boolean;
  blocksLos: boolean;
  coverPct: number;
  hp: number;
  maxHp: number;
  hpPct: number;
  isExtractionZone: boolean;
  isMainGate: boolean;
  isFlankEntry: boolean;
  isManualTarget: boolean;
  hasTurret: boolean;
  turretId: string | null;
  hasLootCache: boolean;
  lootCacheId: string | null;
  lootCacheLooted: boolean;
  terrainFill: string;
  structureFill: string | null;
  structureStroke: string | null;
}

export interface TacticalAssaultCellSummary {
  walls: number;
  stoneWalls: number;
  woodWalls: number;
  steelWalls: number;
  gates: number;
  doors: number;
  piers: number;
  waterTiles: number;
  sandbags: number;
  chemfuelBarrels: number;
  turretPads: number;
  pillars: number;
  canyonRocks: number;
  breachRubble: number;
}

export type TacticalUnitStatusKind =
  | 'combat_ready'
  | 'suppressed'
  | 'wounded'
  | 'fleeing'
  | 'downed'
  | 'dead'
  | 'extracted';

export interface TacticalAssaultUnitView {
  id: string;
  name: string;
  initial: string;
  side: 'attacker' | 'defender';
  roleLabel: string;
  isCommander: boolean;
  x: number;
  y: number;
  svgX: number;
  svgY: number;
  hp: number;
  maxHp: number;
  hpPct: number;
  shieldHp: number;
  maxShieldHp: number;
  shieldPct: number;
  armorPct: number;
  suppression: number;
  weapon: RaidWeaponId;
  weaponLabel: string;
  isRanged: boolean;
  status: TacticalUnitStatusKind;
  statusLabel: string;
  downed: boolean;
  dead: boolean;
  extracted: boolean;
  inExtractionZone: boolean;
  coverPct: number;
  bleedingCount: number;
  injuryLabels: string[];
}

export interface TacticalAssaultTurretView {
  id: string;
  kind: AssaultTurretKind;
  kindLabel: string;
  label: string;
  x: number;
  y: number;
  svgX: number;
  svgY: number;
  hp: number;
  maxHp: number;
  hpPct: number;
  range: number;
  damage: number;
  suppression: number;
  destroyed: boolean;
  statusLabel: 'Online' | 'Suppressed' | 'Destroyed';
}

export interface TacticalAssaultLootCacheView {
  id: string;
  kind: AssaultLootCacheKind;
  kindLabel: string;
  label: string;
  x: number;
  y: number;
  svgX: number;
  svgY: number;
  looted: boolean;
  statusLabel: 'Looted' | 'Unlooted';
  weightKg: number;
  partialLeftBehindKg: number;
  previewItems: string[];
  contentsSummary: string;
}

export interface TacticalAssaultStrategyControlView {
  id: AssaultStrategy;
  label: string;
  shortDescription: string;
  tone: TacticalStrategyMeta['tone'];
  isActive: boolean;
  isRecommended: boolean;
}

export interface TacticalAssaultSquadSummaryView {
  total: number;
  conscious: number;
  wounded: number;
  downed: number;
  dead: number;
  extracted: number;
  inExtractionZone: number;
  avgHpPct: number;
  provisions: {
    meal: number;
    medicine: number;
    chemfuel: number;
  };
}

export interface TacticalAssaultEnemySummaryView {
  defendersTotal: number;
  defendersRemaining: number;
  defendersDefeated: number;
  turretsTotal: number;
  turretsRemaining: number;
  turretsDestroyed: number;
  totalHostilesRemaining: number;
  allNeutralized: boolean;
}

export interface TacticalAssaultLootSummaryView {
  totalCaches: number;
  lootedCaches: number;
  unlootedCaches: number;
  carriedWeightKg: number;
  maxCarryKg: number;
  cargoPct: number;
  isNearCapacity: boolean;
  isAtCapacity: boolean;
  sack: {
    silver: number;
    steel: number;
    wood: number;
    stone: number;
    meal: number;
    medicine: number;
    component: number;
    chemfuel: number;
    weaponsCount: number;
    weaponLabels: string[];
    booksCount: number;
    bookTitles: string[];
    bionicsCount: number;
    bionicLabels: string[];
    captivesCount: number;
    captiveNames: string[];
    hasAnyLoot: boolean;
  };
}

export interface TacticalAssaultManualOrderView {
  kind: AssaultManualOrder['kind'];
  kindLabel: string;
  x: number;
  y: number;
  svgX: number;
  svgY: number;
  description: string;
}

export interface TacticalAssaultExtractionView {
  readyToExtract: boolean;
  canExtractNow: boolean;
  isVictorySecured: boolean;
  isExtracted: boolean;
  isWipedOut: boolean;
  attackersAtEdge: number;
  totalConsciousAttackers: number;
  allDefendersNeutralized: boolean;
  buttonLabel: string;
  statusLabel: string;
  hint: string;
}

export interface TacticalAssaultUiViewModel {
  assaultId: string;
  seed: number;
  width: number;
  height: number;
  cellSize: number;
  padX: number;
  padY: number;
  svgWidth: number;
  svgHeight: number;
  viewBox: string;
  archetype: RaidTargetArchetype;
  archetypeLabel: string;
  architectureTitle: string;
  settlementName: string;
  factionName: string;
  defenseRating: number;
  wealthTier: 1 | 2 | 3 | 4;
  travelMode: RaidTravelMode;
  travelModeLabel: string;
  status: AssaultStatus;
  statusLabel: string;
  elapsedSec: number;
  elapsedLabel: string;
  tickCount: number;
  breachedCount: number;
  mainGate: { x: number; y: number; svgX: number; svgY: number };
  flankEntry: { x: number; y: number; side: 'N' | 'S'; sideLabel: string; svgX: number; svgY: number };
  extractionZone: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    svgX: number;
    svgY: number;
    svgW: number;
    svgH: number;
  };
  cells: TacticalAssaultCellView[];
  cellSummary: TacticalAssaultCellSummary;
  attackers: TacticalAssaultUnitView[];
  squadSummary: TacticalAssaultSquadSummaryView;
  defenders: TacticalAssaultUnitView[];
  turrets: TacticalAssaultTurretView[];
  enemySummary: TacticalAssaultEnemySummaryView;
  lootCaches: TacticalAssaultLootCacheView[];
  lootSummary: TacticalAssaultLootSummaryView;
  activeStrategy: AssaultStrategy;
  activeStrategyLabel: string;
  strategyControls: TacticalAssaultStrategyControlView[];
  recommendedStrategy: AssaultStrategy;
  recommendedStrategyLabel: string;
  recommendedReason: string;
  manualOrder: TacticalAssaultManualOrderView | null;
  extraction: TacticalAssaultExtractionView;
  recentLog: string[];
}

// ============================================================================
// Pure Safe Helpers (Zero Mutation, Zero Math.random, Zero NaN)
// ============================================================================

function safeFinite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

function gridToSvgCenter(gx: number, gy: number): { svgX: number; svgY: number } {
  const sx = MAP_PAD_X + (safeFinite(gx, 0) + 0.5) * CELL_SIZE;
  const sy = MAP_PAD_Y + (safeFinite(gy, 0) + 0.5) * CELL_SIZE;
  return { svgX: round1(sx), svgY: round1(sy) };
}

function humanizeFallbackToken(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function formatWeaponLabel(weapon: RaidWeaponId): string {
  return RAID_WEAPON_STATS[weapon]?.label ?? humanizeFallbackToken(String(weapon));
}

function sanitizeVisibleText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/\bfeudal_kingdom\b/gi, 'Feudal Kingdom')
    .replace(/\bviking_clan\b/gi, 'Viking Clan')
    .replace(/\boutlaw_syndicate\b/gi, 'Outlaw Syndicate')
    .replace(/\bspacer_enclave\b/gi, 'Spacer Enclave')
    .replace(/\bsacred_citadel\b/gi, 'Sacred Citadel')
    .replace(/\bfrontal_assault\b/gi, 'Frontal Assault')
    .replace(/\bflank_breach\b/gi, 'Flank & Breach')
    .replace(/\bsuppressive_cover\b/gi, 'Suppressive Cover')
    .replace(/\bloot_and_extract\b/gi, 'Loot & Extract')
    .replace(/\bemergency_retreat\b/gi, 'Emergency Retreat')
    .replace(/\btreasury_silver\b/gi, 'Treasury Silver')
    .replace(/\barmory_weapons\b/gi, 'Armory Weapons')
    .replace(/\blibrary_books\b/gi, 'Knowledge Library')
    .replace(/\bbionic_vault\b/gi, 'Bionic Vault')
    .replace(/\bprisoner_cage\b/gi, 'Prisoner Cage')
    .replace(/\bsupply_crates\b/gi, 'Supply Crates')
    .replace(/\bcharge_rifle\b/gi, 'Charge Rifle')
    .replace(/\bbattle_axe\b/gi, 'Battle Axe')
    .replace(/\bautocannon_turret\b/gi, 'Autocannon Turret')
    .replace(/\bmini_turret\b/gi, 'Mini-Turret')
    .replace(/\bgate_ballista\b/gi, 'Gatehouse Ballista')
    .replace(/\bchemfuel_barrel\b/gi, 'Chemfuel Barrel')
    .replace(/\bvictory_secured\b/gi, 'Victory Secured')
    .replace(/\bwiped_out\b/gi, 'Wiped Out')
    .replace(/\balready_extracted\b/gi, 'Already extracted');
}

function buildCachePreviewItems(cache: TacticalAssaultState['lootCaches'][number]): string[] {
  const items: string[] = [];
  const c = cache.contents;
  if (safeFinite(c.silver) > 0) items.push(`${Math.round(c.silver)} Silver`);
  if (safeFinite(c.steel) > 0) items.push(`${Math.round(c.steel)} Steel`);
  if (c.weapons.length > 0) {
    items.push(
      c.weapons.length === 1
        ? formatWeaponLabel(c.weapons[0])
        : `${c.weapons.length} Weapons (${c.weapons.map(formatWeaponLabel).join(', ')})`
    );
  }
  if (c.books.length > 0) {
    items.push(c.books.length === 1 ? '1 Book' : `${c.books.length} Books`);
  }
  if (c.bionics.length > 0) {
    items.push(
      c.bionics.length === 1
        ? c.bionics[0]
        : `${c.bionics.length} Bionics (${c.bionics.join(', ')})`
    );
  }
  if (c.captives.length > 0) {
    items.push(
      c.captives.length === 1
        ? `Captive: ${c.captives[0].name}`
        : `${c.captives.length} Captives`
    );
  }
  if (safeFinite(c.component) > 0) items.push(`${Math.round(c.component)} Components`);
  if (safeFinite(c.chemfuel) > 0) items.push(`${Math.round(c.chemfuel)} Chemfuel`);
  if (safeFinite(c.meal) > 0) items.push(`${Math.round(c.meal)} Meals`);
  if (safeFinite(c.medicine) > 0) items.push(`${Math.round(c.medicine)} Medicine`);
  if (safeFinite(c.wood) > 0) items.push(`${Math.round(c.wood)} Wood`);
  if (safeFinite(c.stone) > 0) items.push(`${Math.round(c.stone)} Stone`);
  return items.length > 0 ? items : ['Secured Supplies'];
}

function classifyUnitStatus(unit: AssaultUnit): { status: TacticalUnitStatusKind; label: string } {
  if (unit.dead) {
    return { status: 'dead', label: unit.side === 'attacker' ? 'Fallen' : 'Defeated' };
  }
  if (unit.extracted) {
    return { status: 'extracted', label: 'Extracted' };
  }
  if (unit.downed) {
    return { status: 'downed', label: 'Downed' };
  }
  if (unit.fleeing) {
    return { status: 'fleeing', label: 'Fleeing' };
  }
  const hpRatio = safeFinite(unit.hp) / Math.max(1, safeFinite(unit.maxHp, 100));
  if (safeFinite(unit.suppression) >= 45) {
    return { status: 'suppressed', label: 'Pinned' };
  }
  if (hpRatio < 0.65 || unit.injuries.some((inj) => !inj.treated && inj.bleedRate > 0)) {
    return { status: 'wounded', label: 'Wounded' };
  }
  return { status: 'combat_ready', label: unit.side === 'attacker' ? 'Combat Ready' : 'Active' };
}

function computeUnitCoverAgainstHostiles(
  assault: TacticalAssaultState,
  unit: AssaultUnit,
  hostiles: Array<{ x: number; y: number }>
): number {
  if (unit.dead || unit.downed || hostiles.length === 0) return 0;
  let nearest = hostiles[0];
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const h of hostiles) {
    const dx = h.x - unit.x;
    const dy = h.y - unit.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      nearest = h;
    }
  }
  return clampPct(
    computeAssaultDirectionalCoverPct(assault.map, unit.x, unit.y, nearest.x, nearest.y)
  );
}

// ============================================================================
// Pure Zero-Mutation View Model Builder
// ============================================================================

export function buildTacticalAssaultUiViewModel(
  assault: TacticalAssaultState
): TacticalAssaultUiViewModel {
  const width = Math.max(1, Math.round(safeFinite(assault.map.width, TACTICAL_MAP_WIDTH)));
  const height = Math.max(1, Math.round(safeFinite(assault.map.height, TACTICAL_MAP_HEIGHT)));
  const svgWidth = width * CELL_SIZE + MAP_PAD_X * 2;
  const svgHeight = height * CELL_SIZE + MAP_PAD_Y * 2;

  const turretByTile = new Map<string, TacticalAssaultState['turrets'][number]>();
  for (const t of assault.turrets) {
    turretByTile.set(`${Math.round(t.x)},${Math.round(t.y)}`, t);
  }

  const cacheByTile = new Map<string, TacticalAssaultState['lootCaches'][number]>();
  for (const c of assault.lootCaches) {
    cacheByTile.set(`${Math.round(c.x)},${Math.round(c.y)}`, c);
  }

  const ext = assault.map.extractionZone;
  const manualOrd = assault.manualOrder;

  const cellSummary: TacticalAssaultCellSummary = {
    walls: 0,
    stoneWalls: 0,
    woodWalls: 0,
    steelWalls: 0,
    gates: 0,
    doors: 0,
    piers: 0,
    waterTiles: 0,
    sandbags: 0,
    chemfuelBarrels: 0,
    turretPads: 0,
    pillars: 0,
    canyonRocks: 0,
    breachRubble: 0,
  };

  const cells: TacticalAssaultCellView[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = getAssaultTile(assault.map, x, y);
      const key = `${x},${y}`;
      const svgX = MAP_PAD_X + x * CELL_SIZE;
      const svgY = MAP_PAD_Y + y * CELL_SIZE;
      const cx = round1(svgX + CELL_SIZE / 2);
      const cy = round1(svgY + CELL_SIZE / 2);

      if (tile.terrain === 'pier') cellSummary.piers += 1;
      if (tile.terrain === 'water') cellSummary.waterTiles += 1;
      if (tile.terrain === 'rock') cellSummary.canyonRocks += 1;

      if (tile.structure === 'stone_wall') {
        cellSummary.walls += 1;
        cellSummary.stoneWalls += 1;
      } else if (tile.structure === 'wood_wall') {
        cellSummary.walls += 1;
        cellSummary.woodWalls += 1;
      } else if (tile.structure === 'steel_wall') {
        cellSummary.walls += 1;
        cellSummary.steelWalls += 1;
      } else if (tile.structure === 'gate') {
        cellSummary.gates += 1;
      } else if (tile.structure === 'door') {
        cellSummary.doors += 1;
      } else if (tile.structure === 'sandbag') {
        cellSummary.sandbags += 1;
      } else if (tile.structure === 'chemfuel_barrel') {
        cellSummary.chemfuelBarrels += 1;
      } else if (tile.structure === 'turret_pad') {
        cellSummary.turretPads += 1;
      } else if (tile.structure === 'pillar') {
        cellSummary.pillars += 1;
      } else if (tile.structure === 'breach_rubble') {
        cellSummary.breachRubble += 1;
      }

      const turretOnTile = turretByTile.get(key) ?? null;
      const cacheOnTile = cacheByTile.get(key) ?? null;
      const palette = STRUCTURE_PALETTE[tile.structure];

      cells.push({
        key,
        x,
        y,
        svgX,
        svgY,
        cx,
        cy,
        terrain: tile.terrain,
        terrainLabel: TACTICAL_TERRAIN_LABELS[tile.terrain] ?? humanizeFallbackToken(tile.terrain),
        structure: tile.structure,
        structureLabel:
          TACTICAL_STRUCTURE_LABELS[tile.structure] ?? humanizeFallbackToken(tile.structure),
        walkable: tile.walkable,
        breachable: tile.breachable,
        blocksLos: tile.blocksLos,
        coverPct: clampPct(tile.coverPct),
        hp: Math.max(0, Math.round(safeFinite(tile.hp))),
        maxHp: Math.max(0, Math.round(safeFinite(tile.maxHp))),
        hpPct: tile.maxHp > 0 ? clampPct((tile.hp / tile.maxHp) * 100) : 0,
        isExtractionZone: x >= ext.minX && x <= ext.maxX && y >= ext.minY && y <= ext.maxY,
        isMainGate: x === assault.map.mainGate.x && y === assault.map.mainGate.y,
        isFlankEntry: x === assault.map.flankEntry.x && y === assault.map.flankEntry.y,
        isManualTarget: Boolean(manualOrd && Math.round(manualOrd.x) === x && Math.round(manualOrd.y) === y),
        hasTurret: Boolean(turretOnTile && !turretOnTile.destroyed),
        turretId: turretOnTile ? turretOnTile.id : null,
        hasLootCache: Boolean(cacheOnTile),
        lootCacheId: cacheOnTile ? cacheOnTile.id : null,
        lootCacheLooted: Boolean(cacheOnTile?.looted),
        terrainFill: TERRAIN_PALETTE[tile.terrain] ?? '#334155',
        structureFill: palette ? palette.fill : null,
        structureStroke: palette ? palette.stroke : null,
      });
    }
  }

  // Hostile positions for directional cover readouts
  const activeHostileCoords: Array<{ x: number; y: number }> = [
    ...assault.defenders.filter((d) => !d.dead && !d.downed).map((d) => ({ x: d.x, y: d.y })),
    ...assault.turrets.filter((t) => !t.destroyed).map((t) => ({ x: t.x, y: t.y })),
  ];
  const activeAttackerCoords: Array<{ x: number; y: number }> = assault.attackers
    .filter((a) => !a.dead && !a.downed)
    .map((a) => ({ x: a.x, y: a.y }));

  const edgeThreshold = safeFinite(ext.maxX, 1) + 1.0;

  const mapUnit = (
    u: AssaultUnit,
    opposingCoords: Array<{ x: number; y: number }>
  ): TacticalAssaultUnitView => {
    const maxHp = Math.max(1, Math.round(safeFinite(u.maxHp, 100)));
    const hp = Math.max(0, Math.round(safeFinite(u.hp, 0)));
    const maxShieldHp = Math.max(0, Math.round(safeFinite(u.maxShieldHp, 0)));
    const shieldHp = Math.max(0, Math.round(safeFinite(u.shieldHp, 0)));
    const weaponSpec = RAID_WEAPON_STATS[u.weapon];
    const classified = classifyUnitStatus(u);
    const pos = gridToSvgCenter(u.x, u.y);
    const bleedingCount = u.injuries.filter((inj) => !inj.treated && inj.bleedRate > 0).length;
    const injuryLabels = u.injuries.map((inj) => {
      const partLabel = BODY_PART_LABELS[inj.part] ?? humanizeFallbackToken(inj.part);
      const sevLabel =
        inj.severity === 'critical'
          ? 'Critical'
          : inj.severity === 'wounded'
            ? 'Wounded'
            : 'Bruised';
      return `${partLabel} (${sevLabel}${inj.treated ? ', Bandaged' : ''})`;
    });
    const cleanName = sanitizeVisibleText(u.name || 'Raider');
    return {
      id: u.id,
      name: cleanName,
      initial: (cleanName.trim()[0] ?? 'R').toUpperCase(),
      side: u.side,
      roleLabel: sanitizeVisibleText(u.roleLabel || (u.side === 'attacker' ? 'Strike Raider' : 'Defender')),
      isCommander: Boolean(u.isCommander),
      x: round1(safeFinite(u.x)),
      y: round1(safeFinite(u.y)),
      svgX: pos.svgX,
      svgY: pos.svgY,
      hp,
      maxHp,
      hpPct: clampPct((hp / maxHp) * 100),
      shieldHp,
      maxShieldHp,
      shieldPct: maxShieldHp > 0 ? clampPct((shieldHp / maxShieldHp) * 100) : 0,
      armorPct: clampPct(safeFinite(u.armorPct)),
      suppression: clampPct(safeFinite(u.suppression)),
      weapon: u.weapon,
      weaponLabel: formatWeaponLabel(u.weapon),
      isRanged: Boolean(weaponSpec?.ranged),
      status: classified.status,
      statusLabel: classified.label,
      downed: Boolean(u.downed),
      dead: Boolean(u.dead),
      extracted: Boolean(u.extracted),
      inExtractionZone: u.side === 'attacker' && !u.dead && !u.downed && safeFinite(u.x) <= edgeThreshold,
      coverPct: computeUnitCoverAgainstHostiles(assault, u, opposingCoords),
      bleedingCount,
      injuryLabels,
    };
  };

  const attackers = assault.attackers.map((a) => mapUnit(a, activeHostileCoords));
  const defenders = assault.defenders.map((d) => mapUnit(d, activeAttackerCoords));

  const turrets: TacticalAssaultTurretView[] = assault.turrets.map((t) => {
    const maxHp = Math.max(1, Math.round(safeFinite(t.maxHp, 100)));
    const hp = Math.max(0, Math.round(safeFinite(t.hp, 0)));
    const pos = gridToSvgCenter(t.x, t.y);
    const kindLabel = TURRET_KIND_LABELS[t.kind] ?? humanizeFallbackToken(t.kind);
    return {
      id: t.id,
      kind: t.kind,
      kindLabel,
      label: sanitizeVisibleText(t.label || kindLabel),
      x: Math.round(safeFinite(t.x)),
      y: Math.round(safeFinite(t.y)),
      svgX: pos.svgX,
      svgY: pos.svgY,
      hp,
      maxHp,
      hpPct: t.destroyed ? 0 : clampPct((hp / maxHp) * 100),
      range: round1(safeFinite(t.range, 8)),
      damage: Math.round(safeFinite(t.damage, 10)),
      suppression: clampPct(safeFinite(t.suppression)),
      destroyed: Boolean(t.destroyed),
      statusLabel: t.destroyed ? 'Destroyed' : safeFinite(t.suppression) >= 40 ? 'Suppressed' : 'Online',
    };
  });

  const lootCaches: TacticalAssaultLootCacheView[] = assault.lootCaches.map((c) => {
    const pos = gridToSvgCenter(c.x, c.y);
    const previewItems = buildCachePreviewItems(c);
    const kindLabel = LOOT_CACHE_KIND_LABELS[c.kind] ?? humanizeFallbackToken(c.kind);
    return {
      id: c.id,
      kind: c.kind,
      kindLabel,
      label: sanitizeVisibleText(c.label || kindLabel),
      x: Math.round(safeFinite(c.x)),
      y: Math.round(safeFinite(c.y)),
      svgX: pos.svgX,
      svgY: pos.svgY,
      looted: Boolean(c.looted),
      statusLabel: c.looted ? 'Looted' : 'Unlooted',
      weightKg: round1(Math.max(0, safeFinite(c.weightKg))),
      partialLeftBehindKg: round1(Math.max(0, safeFinite(c.partialLeftBehindKg ?? 0))),
      previewItems,
      contentsSummary: previewItems.join(' · '),
    };
  });

  // Squad & Enemy summaries
  const consciousAttackers = attackers.filter((a) => !a.dead && !a.downed);
  const squadAvgHpPct =
    attackers.length > 0
      ? clampPct(attackers.reduce((sum, a) => sum + a.hpPct, 0) / attackers.length)
      : 0;

  const squadSummary: TacticalAssaultSquadSummaryView = {
    total: attackers.length,
    conscious: consciousAttackers.length,
    wounded: attackers.filter((a) => a.status === 'wounded').length,
    downed: attackers.filter((a) => !a.dead && a.downed).length,
    dead: attackers.filter((a) => a.dead).length,
    extracted: attackers.filter((a) => a.extracted).length,
    inExtractionZone: consciousAttackers.filter((a) => a.inExtractionZone).length,
    avgHpPct: squadAvgHpPct,
    provisions: {
      meal: Math.max(0, Math.round(safeFinite(assault.provisionsCarried.meal))),
      medicine: Math.max(0, Math.round(safeFinite(assault.provisionsCarried.medicine))),
      chemfuel: Math.max(0, Math.round(safeFinite(assault.provisionsCarried.chemfuel))),
    },
  };

  const defendersRemaining = defenders.filter((d) => !d.dead && !d.downed).length;
  const turretsRemaining = turrets.filter((t) => !t.destroyed).length;
  const allNeutralized = defendersRemaining === 0 && turretsRemaining === 0;

  const enemySummary: TacticalAssaultEnemySummaryView = {
    defendersTotal: defenders.length,
    defendersRemaining,
    defendersDefeated: defenders.length - defendersRemaining,
    turretsTotal: turrets.length,
    turretsRemaining,
    turretsDestroyed: turrets.length - turretsRemaining,
    totalHostilesRemaining: defendersRemaining + turretsRemaining,
    allNeutralized,
  };

  // Carried Loot & Cargo Cap
  const carriedWeightKg = round1(Math.max(0, safeFinite(assault.carriedWeightKg)));
  const maxCarryKg = round1(Math.max(0, safeFinite(assault.maxCarryKg)));
  const cargoPct = maxCarryKg > 0 ? clampPct((carriedWeightKg / maxCarryKg) * 100) : 0;
  const sackLoot = assault.carriedLoot;
  const weaponLabels = sackLoot.weapons.map((w) => formatWeaponLabel(w));
  const bookTitles = sackLoot.books.map((b) => sanitizeVisibleText(b));
  const bionicLabels = sackLoot.bionics.map((b) => sanitizeVisibleText(b));
  const captiveNames = sackLoot.captives.map((c) => sanitizeVisibleText(c.name));
  const lootedCachesCount = lootCaches.filter((c) => c.looted).length;

  const lootSummary: TacticalAssaultLootSummaryView = {
    totalCaches: lootCaches.length,
    lootedCaches: lootedCachesCount,
    unlootedCaches: lootCaches.length - lootedCachesCount,
    carriedWeightKg,
    maxCarryKg,
    cargoPct,
    isNearCapacity: cargoPct >= 80,
    isAtCapacity: cargoPct >= 98,
    sack: {
      silver: Math.max(0, Math.round(safeFinite(sackLoot.silver))),
      steel: Math.max(0, Math.round(safeFinite(sackLoot.steel))),
      wood: Math.max(0, Math.round(safeFinite(sackLoot.wood))),
      stone: Math.max(0, Math.round(safeFinite(sackLoot.stone))),
      meal: Math.max(0, Math.round(safeFinite(sackLoot.meal))),
      medicine: Math.max(0, Math.round(safeFinite(sackLoot.medicine))),
      component: Math.max(0, Math.round(safeFinite(sackLoot.component))),
      chemfuel: Math.max(0, Math.round(safeFinite(sackLoot.chemfuel))),
      weaponsCount: weaponLabels.length,
      weaponLabels,
      booksCount: bookTitles.length,
      bookTitles,
      bionicsCount: bionicLabels.length,
      bionicLabels,
      captivesCount: captiveNames.length,
      captiveNames,
      hasAnyLoot:
        carriedWeightKg > 0 ||
        safeFinite(sackLoot.silver) > 0 ||
        safeFinite(sackLoot.steel) > 0 ||
        bookTitles.length > 0 ||
        bionicLabels.length > 0 ||
        captiveNames.length > 0 ||
        weaponLabels.length > 0,
    },
  };

  // Strategy Controls & Recommendation
  const recommendation = recommendAssaultStrategy(assault);
  const activeStrategy: AssaultStrategy = (ASSAULT_STRATEGIES as readonly string[]).includes(
    assault.strategy
  )
    ? assault.strategy
    : 'frontal_assault';

  const strategyControls: TacticalAssaultStrategyControlView[] = TACTICAL_STRATEGY_META.map(
    (meta) => ({
      id: meta.id,
      label: meta.label,
      shortDescription: meta.shortDescription,
      tone: meta.tone,
      isActive: meta.id === activeStrategy,
      isRecommended: meta.id === recommendation.strategy,
    })
  );

  // Manual Order View
  let manualOrder: TacticalAssaultManualOrderView | null = null;
  if (manualOrd) {
    const mx = Math.round(safeFinite(manualOrd.x));
    const my = Math.round(safeFinite(manualOrd.y));
    const mpos = gridToSvgCenter(mx, my);
    const kindLabel = MANUAL_ORDER_KIND_LABELS[manualOrd.kind] ?? 'Tactical Order';
    let targetDesc = `Tile (${mx}, ${my})`;
    if (manualOrd.targetId) {
      const defTarget = defenders.find((d) => d.id === manualOrd.targetId);
      const turTarget = turrets.find((t) => t.id === manualOrd.targetId);
      const cacheTarget = lootCaches.find((c) => c.id === manualOrd.targetId);
      if (defTarget) targetDesc = defTarget.name;
      else if (turTarget) targetDesc = turTarget.label;
      else if (cacheTarget) targetDesc = cacheTarget.label;
    }
    manualOrder = {
      kind: manualOrd.kind,
      kindLabel,
      x: mx,
      y: my,
      svgX: mpos.svgX,
      svgY: mpos.svgY,
      description: `${kindLabel}: ${targetDesc}`,
    };
  }

  // Extraction Readiness
  const isExtracted = Boolean(assault.extracted || assault.status === 'extracted');
  const isWipedOut = assault.status === 'wiped_out' || consciousAttackers.length === 0;
  const isVictorySecured = !isExtracted && !isWipedOut && (assault.status === 'victory_secured' || allNeutralized);
  const canExtractNow =
    !isExtracted &&
    (isVictorySecured ||
      isWipedOut ||
      Boolean(assault.readyToExtract) ||
      squadSummary.inExtractionZone > 0);

  let extractionStatusLabel = 'Assault In Progress';
  let extractionHint =
    'Move raiders to the west extraction zone (Columns 0–1) or neutralize all defenders to extract.';
  let extractionButtonLabel = 'Extract to Home Colony';

  if (isExtracted) {
    extractionStatusLabel = 'Extracted to Home Colony';
    extractionHint = 'Strike force has departed with all recovered loot and captives.';
    extractionButtonLabel = 'Extracted to Home Colony';
  } else if (isWipedOut) {
    extractionStatusLabel = 'Strike Force Overwhelmed';
    extractionHint = 'No conscious raiders remain. Confirm extraction to close the raid report.';
    extractionButtonLabel = 'Resolve Assault Loss';
  } else if (isVictorySecured) {
    extractionStatusLabel = 'Victory — Ready to Extract';
    extractionHint =
      lootSummary.unlootedCaches > 0
        ? `Defenses cleared! ${lootSummary.unlootedCaches} unlooted vault(s) remain, or extract to Home Colony now.`
        : 'All defenses neutralized and vaults cleared — extract to Home Colony now!';
  } else if (squadSummary.inExtractionZone > 0 || assault.readyToExtract) {
    extractionStatusLabel = 'Extraction Perimeter Ready';
    extractionHint = `${squadSummary.inExtractionZone} raider(s) at the west extraction edge — ready to pull out with secured loot.`;
  }

  const extraction: TacticalAssaultExtractionView = {
    readyToExtract: Boolean(assault.readyToExtract),
    canExtractNow,
    isVictorySecured,
    isExtracted,
    isWipedOut,
    attackersAtEdge: squadSummary.inExtractionZone,
    totalConsciousAttackers: squadSummary.conscious,
    allDefendersNeutralized: allNeutralized,
    buttonLabel: extractionButtonLabel,
    statusLabel: extractionStatusLabel,
    hint: extractionHint,
  };

  const mainGatePos = gridToSvgCenter(assault.map.mainGate.x, assault.map.mainGate.y);
  const flankPos = gridToSvgCenter(assault.map.flankEntry.x, assault.map.flankEntry.y);
  const elapsedSec = round1(Math.max(0, safeFinite(assault.elapsedSec)));

  return {
    assaultId: assault.id,
    seed: Math.round(safeFinite(assault.seed)),
    width,
    height,
    cellSize: CELL_SIZE,
    padX: MAP_PAD_X,
    padY: MAP_PAD_Y,
    svgWidth,
    svgHeight,
    viewBox: `0 0 ${svgWidth} ${svgHeight}`,
    archetype: assault.map.archetype,
    archetypeLabel:
      ARCHETYPE_LABELS[assault.map.archetype] ?? humanizeFallbackToken(assault.map.archetype),
    architectureTitle: sanitizeVisibleText(
      assault.map.architectureTitle || ARCHETYPE_LABELS[assault.map.archetype]
    ),
    settlementName: sanitizeVisibleText(assault.map.settlementName || 'Target Settlement'),
    factionName: sanitizeVisibleText(assault.map.factionName || 'Rival Faction'),
    defenseRating: clampPct(safeFinite(assault.map.defenseRating, 45)),
    wealthTier: assault.map.wealthTier,
    travelMode: assault.travelMode,
    travelModeLabel:
      RAID_TRAVEL_MODES[assault.travelMode]?.label ?? humanizeFallbackToken(assault.travelMode),
    status: assault.status,
    statusLabel: ASSAULT_STATUS_LABELS[assault.status] ?? 'Active Combat',
    elapsedSec,
    elapsedLabel: `${elapsedSec.toFixed(1)}s`,
    tickCount: Math.max(0, Math.round(safeFinite(assault.tickCount))),
    breachedCount: Math.max(0, Math.round(safeFinite(assault.map.breachedCount))),
    mainGate: {
      x: Math.round(safeFinite(assault.map.mainGate.x)),
      y: Math.round(safeFinite(assault.map.mainGate.y)),
      svgX: mainGatePos.svgX,
      svgY: mainGatePos.svgY,
    },
    flankEntry: {
      x: Math.round(safeFinite(assault.map.flankEntry.x)),
      y: Math.round(safeFinite(assault.map.flankEntry.y)),
      side: assault.map.flankEntry.side,
      sideLabel: assault.map.flankEntry.side === 'N' ? 'North Flank' : 'South Flank',
      svgX: flankPos.svgX,
      svgY: flankPos.svgY,
    },
    extractionZone: {
      minX: ext.minX,
      maxX: ext.maxX,
      minY: ext.minY,
      maxY: ext.maxY,
      svgX: MAP_PAD_X + ext.minX * CELL_SIZE,
      svgY: MAP_PAD_Y + ext.minY * CELL_SIZE,
      svgW: (ext.maxX - ext.minX + 1) * CELL_SIZE,
      svgH: (ext.maxY - ext.minY + 1) * CELL_SIZE,
    },
    cells,
    cellSummary,
    attackers,
    squadSummary,
    defenders,
    turrets,
    enemySummary,
    lootCaches,
    lootSummary,
    activeStrategy,
    activeStrategyLabel: STRATEGY_LABEL_MAP[activeStrategy],
    strategyControls,
    recommendedStrategy: recommendation.strategy,
    recommendedStrategyLabel: STRATEGY_LABEL_MAP[recommendation.strategy],
    recommendedReason: sanitizeVisibleText(recommendation.reason),
    manualOrder,
    extraction,
    recentLog: [...assault.log].reverse().slice(0, 8).map(sanitizeVisibleText),
  };
}

// ============================================================================
// SVG Tactical Vector Renderers (Sharp Silhouettes, Zero Plain Dots!)
// ============================================================================

function renderTerrainDetailSvg(cell: TacticalAssaultCellView): React.ReactNode {
  const { svgX, svgY, cx, cy, terrain } = cell;
  if (terrain === 'water') {
    return (
      <path
        d={`M ${svgX + 4} ${cy - 2} Q ${cx - 3} ${cy - 5} ${cx} ${cy - 2} T ${svgX + CELL_SIZE - 4} ${cy - 2} M ${svgX + 6} ${cy + 5} Q ${cx} ${cy + 2} ${svgX + CELL_SIZE - 6} ${cy + 5}`}
        fill="none"
        stroke="#5ec2e6"
        strokeOpacity="0.45"
        strokeWidth="1.15"
        pointerEvents="none"
      />
    );
  }
  if (terrain === 'pier') {
    return (
      <g pointerEvents="none">
        <line x1={svgX + 2} y1={svgY + 6} x2={svgX + CELL_SIZE - 2} y2={svgY + 6} stroke="#4a311a" strokeWidth="1.2" />
        <line x1={svgX + 2} y1={svgY + 13} x2={svgX + CELL_SIZE - 2} y2={svgY + 13} stroke="#4a311a" strokeWidth="1.2" />
        <line x1={svgX + 2} y1={svgY + 20} x2={svgX + CELL_SIZE - 2} y2={svgY + 20} stroke="#4a311a" strokeWidth="1.2" />
        <rect x={svgX + 2} y={svgY + 2} width="3" height="3" fill="#c79f72" />
        <rect x={svgX + CELL_SIZE - 5} y={svgY + CELL_SIZE - 5} width="3" height="3" fill="#c79f72" />
      </g>
    );
  }
  if (terrain === 'rock') {
    return (
      <polygon
        points={`${svgX + 4},${svgY + CELL_SIZE - 4} ${cx - 3},${svgY + 5} ${cx + 5},${svgY + 8} ${svgX + CELL_SIZE - 3},${svgY + CELL_SIZE - 5}`}
        fill="#594a42"
        stroke="#27201c"
        strokeWidth="0.9"
        pointerEvents="none"
      />
    );
  }
  if (terrain === 'steel_floor') {
    return (
      <path
        d={`M ${svgX + 3} ${svgY + 3} L ${svgX + 8} ${svgY + 3} M ${svgX + CELL_SIZE - 8} ${svgY + CELL_SIZE - 3} L ${svgX + CELL_SIZE - 3} ${svgY + CELL_SIZE - 3}`}
        stroke="#64748b"
        strokeOpacity="0.45"
        strokeWidth="0.9"
        pointerEvents="none"
      />
    );
  }
  if (terrain === 'wood_floor') {
    return (
      <path
        d={`M ${svgX + 1} ${cy} L ${svgX + CELL_SIZE - 1} ${cy}`}
        stroke="#4f3620"
        strokeOpacity="0.45"
        strokeWidth="0.9"
        pointerEvents="none"
      />
    );
  }
  return null;
}

function renderStructureSvg(cell: TacticalAssaultCellView): React.ReactNode {
  const { svgX, svgY, cx, cy, structure, structureFill, structureStroke, hp, maxHp, hpPct } = cell;
  if (structure === 'none' || !structureFill || !structureStroke) return null;

  const damaged = maxHp > 0 && hp < maxHp;

  if (structure === 'stone_wall' || structure === 'wood_wall' || structure === 'steel_wall') {
    return (
      <g pointerEvents="none">
        <rect
          x={svgX + 1.5}
          y={svgY + 1.5}
          width={CELL_SIZE - 3}
          height={CELL_SIZE - 3}
          rx={structure === 'wood_wall' ? 3 : 1.5}
          fill={structureFill}
          stroke={structureStroke}
          strokeWidth="1.4"
        />
        {structure === 'stone_wall' && (
          <path
            d={`M ${svgX + 4} ${cy} L ${svgX + CELL_SIZE - 4} ${cy} M ${cx} ${svgY + 3} L ${cx} ${cy}`}
            stroke="#475569"
            strokeWidth="1"
          />
        )}
        {structure === 'wood_wall' && (
          <path
            d={`M ${svgX + 6} ${svgY + 3} L ${svgX + 6} ${svgY + CELL_SIZE - 3} M ${cx} ${svgY + 3} L ${cx} ${svgY + CELL_SIZE - 3} M ${svgX + CELL_SIZE - 6} ${svgY + 3} L ${svgX + CELL_SIZE - 6} ${svgY + CELL_SIZE - 3}`}
            stroke="#5c3517"
            strokeWidth="1.2"
          />
        )}
        {structure === 'steel_wall' && (
          <rect
            x={svgX + 5}
            y={svgY + 5}
            width={CELL_SIZE - 10}
            height={CELL_SIZE - 10}
            fill="none"
            stroke="#38bdf8"
            strokeOpacity="0.65"
            strokeWidth="1"
          />
        )}
        {damaged && (
          <rect
            x={svgX + 3}
            y={svgY + CELL_SIZE - 5}
            width={Math.max(2, ((CELL_SIZE - 6) * hpPct) / 100)}
            height="2.5"
            fill="#fbbf24"
          />
        )}
      </g>
    );
  }

  if (structure === 'gate') {
    return (
      <g pointerEvents="none">
        <rect
          x={svgX + 2}
          y={svgY + 2}
          width={CELL_SIZE - 4}
          height={CELL_SIZE - 4}
          rx="2"
          fill={structureFill}
          stroke={structureStroke}
          strokeWidth="1.6"
        />
        <path
          d={`M ${svgX + 4} ${svgY + 7} L ${svgX + CELL_SIZE - 4} ${svgY + 7} M ${svgX + 4} ${svgY + CELL_SIZE - 7} L ${svgX + CELL_SIZE - 4} ${svgY + CELL_SIZE - 7} M ${cx} ${svgY + 3} L ${cx} ${svgY + CELL_SIZE - 3}`}
          stroke="#fef3c7"
          strokeWidth="1.3"
        />
        {damaged && (
          <rect
            x={svgX + 3}
            y={svgY + CELL_SIZE - 5}
            width={Math.max(2, ((CELL_SIZE - 6) * hpPct) / 100)}
            height="2.5"
            fill="#fde047"
          />
        )}
      </g>
    );
  }

  if (structure === 'door') {
    return (
      <g pointerEvents="none">
        <rect
          x={svgX + 5}
          y={svgY + 4}
          width={CELL_SIZE - 10}
          height={CELL_SIZE - 8}
          rx="1.5"
          fill={structureFill}
          stroke={structureStroke}
          strokeWidth="1.2"
        />
        <line x1={cx} y1={svgY + 5} x2={cx} y2={svgY + CELL_SIZE - 5} stroke="#422006" strokeWidth="1" />
      </g>
    );
  }

  if (structure === 'sandbag') {
    return (
      <g pointerEvents="none">
        <rect
          x={svgX + 3}
          y={svgY + 6}
          width={CELL_SIZE - 6}
          height={CELL_SIZE - 12}
          rx="5"
          fill={structureFill}
          stroke={structureStroke}
          strokeWidth="1.3"
        />
        <line x1={cx} y1={svgY + 6} x2={cx} y2={svgY + CELL_SIZE - 6} stroke="#6b542b" strokeWidth="1.1" />
      </g>
    );
  }

  if (structure === 'chemfuel_barrel') {
    return (
      <g pointerEvents="none">
        <polygon
          points={`${cx},${svgY + 3} ${svgX + CELL_SIZE - 4},${cy} ${cx},${svgY + CELL_SIZE - 3} ${svgX + 4},${cy}`}
          fill={structureFill}
          stroke={structureStroke}
          strokeWidth="1.5"
        />
        <rect x={cx - 4} y={cy - 2} width="8" height="4" fill="#fbbf24" />
      </g>
    );
  }

  if (structure === 'pillar') {
    return (
      <polygon
        points={`${cx - 5},${svgY + 4} ${cx + 5},${svgY + 4} ${svgX + CELL_SIZE - 4},${cy - 5} ${svgX + CELL_SIZE - 4},${cy + 5} ${cx + 5},${svgY + CELL_SIZE - 4} ${cx - 5},${svgY + CELL_SIZE - 4} ${svgX + 4},${cy + 5} ${svgX + 4},${cy - 5}`}
        fill={structureFill}
        stroke={structureStroke}
        strokeWidth="1.3"
        pointerEvents="none"
      />
    );
  }

  if (structure === 'turret_pad') {
    return (
      <polygon
        points={`${cx - 6},${svgY + 3} ${cx + 6},${svgY + 3} ${svgX + CELL_SIZE - 3},${cy - 6} ${svgX + CELL_SIZE - 3},${cy + 6} ${cx + 6},${svgY + CELL_SIZE - 3} ${cx - 6},${svgY + CELL_SIZE - 3} ${svgX + 3},${cy + 6} ${svgX + 3},${cy - 6}`}
        fill={structureFill}
        stroke={structureStroke}
        strokeWidth="1.1"
        strokeDasharray="3 2"
        pointerEvents="none"
      />
    );
  }

  if (structure === 'breach_rubble') {
    return (
      <g pointerEvents="none">
        <polygon
          points={`${svgX + 4},${cy + 5} ${cx - 3},${cy - 4} ${cx + 3},${cy + 3}`}
          fill="#a8a29e"
          stroke="#292524"
          strokeWidth="0.8"
        />
        <polygon
          points={`${cx},${cy - 5} ${svgX + CELL_SIZE - 4},${cy + 2} ${cx + 2},${svgY + CELL_SIZE - 4}`}
          fill="#78716c"
          stroke="#292524"
          strokeWidth="0.8"
        />
      </g>
    );
  }

  return null;
}

function renderLootCacheSvg(
  cache: TacticalAssaultLootCacheView,
  onTap: (x: number, y: number) => void
): React.ReactNode {
  const accent = CACHE_ACCENT[cache.kind] ?? CACHE_ACCENT.supply_crates;
  const fill = cache.looted ? '#334155' : accent.fill;
  const stroke = cache.looted ? '#94a3b8' : accent.stroke;

  const glyphText =
    cache.kind === 'treasury_silver'
      ? 'S'
      : cache.kind === 'armory_weapons'
        ? 'W'
        : cache.kind === 'library_books'
          ? 'B'
          : cache.kind === 'bionic_vault'
            ? 'V'
            : cache.kind === 'prisoner_cage'
              ? 'P'
              : '+';

  return (
    <g
      key={cache.id}
      data-testid={`map-cache-${cache.id}`}
      data-cache-kind={cache.kind}
      data-cache-looted={cache.looted ? 'true' : 'false'}
      transform={`translate(${cache.svgX}, ${cache.svgY})`}
      onClick={(e) => {
        e.stopPropagation();
        onTap(cache.x, cache.y);
      }}
      className="cursor-pointer"
    >
      <polygon
        points="0,-10 10,0 0,10 -10,0"
        fill={fill}
        fillOpacity={cache.looted ? 0.55 : 0.94}
        stroke={stroke}
        strokeWidth={cache.looted ? 1.1 : 1.7}
      />
      <text
        x="0"
        y="3.2"
        textAnchor="middle"
        fill={cache.looted ? '#cbd5e1' : '#0f172a'}
        fontSize="8.5"
        fontWeight="900"
      >
        {cache.looted ? 'OK' : glyphText}
      </text>
    </g>
  );
}

function renderTurretSvg(
  turret: TacticalAssaultTurretView,
  onTap: (x: number, y: number) => void
): React.ReactNode {
  return (
    <g
      key={turret.id}
      data-testid={`map-turret-${turret.id}`}
      data-turret-destroyed={turret.destroyed ? 'true' : 'false'}
      transform={`translate(${turret.svgX}, ${turret.svgY})`}
      onClick={(e) => {
        e.stopPropagation();
        onTap(turret.x, turret.y);
      }}
      className="cursor-pointer"
    >
      {turret.destroyed ? (
        <path
          d="M -7 -7 L 7 7 M 7 -7 L -7 7"
          stroke="#94a3b8"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      ) : (
        <>
          <polygon
            points="-9,-5 4,-9 10,0 4,9 -9,5"
            fill={turret.kind === 'autocannon_turret' ? '#dc2626' : turret.kind === 'mini_turret' ? '#ea580c' : '#d97706'}
            stroke="#fef08a"
            strokeWidth="1.5"
          />
          <rect x="-12" y="-2.5" width="7" height="5" fill="#1e293b" stroke="#fbbf24" strokeWidth="0.9" />
          {/* Mini HP bar */}
          <rect x="-10" y="-13" width="20" height="3" rx="1" fill="#0f172a" />
          <rect
            x="-10"
            y="-13"
            width={Math.max(1, (20 * turret.hpPct) / 100)}
            height="3"
            rx="1"
            fill="#f97316"
          />
        </>
      )}
    </g>
  );
}

function renderUnitSvg(
  unit: TacticalAssaultUnitView,
  onTap: (x: number, y: number) => void
): React.ReactNode {
  const isAttacker = unit.side === 'attacker';
  const baseFill = unit.dead
    ? '#334155'
    : unit.downed
      ? '#78350f'
      : isAttacker
        ? '#0284c7'
        : '#dc2626';
  const borderColor = unit.dead
    ? '#64748b'
    : unit.isCommander
      ? '#fde047'
      : isAttacker
        ? '#7dd3fc'
        : '#fca5a5';
  const hpColor =
    unit.hpPct >= 65 ? '#4ade80' : unit.hpPct >= 35 ? '#fbbf24' : '#f87171';

  return (
    <g
      key={unit.id}
      data-testid={`map-unit-${unit.id}`}
      data-unit-side={unit.side}
      transform={`translate(${unit.svgX}, ${unit.svgY})`}
      onClick={(e) => {
        e.stopPropagation();
        onTap(Math.round(unit.x), Math.round(unit.y));
      }}
      className="cursor-pointer"
    >
      {isAttacker ? (
        <polygon
          points="0,-10 9,-4 7,8 0,11 -7,8 -9,-4"
          fill={baseFill}
          stroke={borderColor}
          strokeWidth={unit.isCommander ? 2 : 1.5}
          fillOpacity={unit.dead ? 0.55 : 0.96}
        />
      ) : (
        <polygon
          points="-9,-8 9,-8 11,0 5,10 -5,10 -11,0"
          fill={baseFill}
          stroke={borderColor}
          strokeWidth={unit.isCommander ? 2 : 1.4}
          fillOpacity={unit.dead ? 0.5 : 0.95}
        />
      )}
      <text
        x="0"
        y="3.3"
        textAnchor="middle"
        fill={unit.dead ? '#cbd5e1' : '#ffffff'}
        fontSize="8.5"
        fontWeight="900"
      >
        {unit.dead ? 'X' : unit.initial}
      </text>

      {!unit.dead && (
        <>
          <rect x="-10" y="-14" width="20" height="3" rx="1" fill="#0f172a" />
          <rect
            x="-10"
            y="-14"
            width={Math.max(1, (20 * unit.hpPct) / 100)}
            height="3"
            rx="1"
            fill={hpColor}
          />
          {unit.maxShieldHp > 0 && unit.shieldHp > 0 && (
            <rect
              x="-10"
              y="-17"
              width={Math.max(1, (20 * unit.shieldPct) / 100)}
              height="2"
              rx="1"
              fill="#38bdf8"
            />
          )}
        </>
      )}
    </g>
  );
}

function strategyButtonToneClasses(tone: TacticalStrategyMeta['tone'], active: boolean): string {
  if (!active) {
    return 'bg-[#172328] border-[#AEC0C1]/25 text-[#D7E3E4] hover:border-[#E8AD55]/55';
  }
  if (tone === 'crimson') return 'bg-red-950/80 border-red-400 text-red-100 shadow-[inset_0_1px_0_rgba(254,202,202,0.2)]';
  if (tone === 'amber') return 'bg-amber-950/80 border-amber-400 text-amber-100 shadow-[inset_0_1px_0_rgba(254,243,199,0.2)]';
  if (tone === 'sky') return 'bg-sky-950/80 border-sky-400 text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.2)]';
  if (tone === 'emerald') return 'bg-emerald-950/80 border-emerald-400 text-emerald-100 shadow-[inset_0_1px_0_rgba(167,243,208,0.2)]';
  return 'bg-rose-950/80 border-rose-400 text-rose-100 shadow-[inset_0_1px_0_rgba(254,205,211,0.2)]';
}

function renderStrategyIcon(id: AssaultStrategy): React.ReactNode {
  if (id === 'frontal_assault') return <Swords className="w-3.5 h-3.5 shrink-0" />;
  if (id === 'flank_breach') return <Flame className="w-3.5 h-3.5 shrink-0" />;
  if (id === 'suppressive_cover') return <Shield className="w-3.5 h-3.5 shrink-0" />;
  if (id === 'loot_and_extract') return <Package className="w-3.5 h-3.5 shrink-0" />;
  return <Footprints className="w-3.5 h-3.5 shrink-0" />;
}

function renderLootCacheIcon(kind: AssaultLootCacheKind): React.ReactNode {
  if (kind === 'treasury_silver') return <Coins className="w-3.5 h-3.5 shrink-0 text-amber-300" />;
  if (kind === 'armory_weapons') return <Swords className="w-3.5 h-3.5 shrink-0 text-orange-300" />;
  if (kind === 'library_books') return <BookOpen className="w-3.5 h-3.5 shrink-0 text-violet-300" />;
  if (kind === 'bionic_vault') return <Cpu className="w-3.5 h-3.5 shrink-0 text-cyan-300" />;
  if (kind === 'prisoner_cage') return <Users className="w-3.5 h-3.5 shrink-0 text-emerald-300" />;
  return <Package className="w-3.5 h-3.5 shrink-0 text-slate-300" />;
}

// ============================================================================
// Main Live Interactive Tactical Assault Switch View Component
// ============================================================================

export interface TacticalAssaultViewProps {
  assault: TacticalAssaultState;
  onAssaultChange?: (assault: TacticalAssaultState, message?: string) => void;
  onExtractComplete?: (result: AssaultExtractionResult, assault: TacticalAssaultState) => void;
  onReturnToHomeColony?: (result?: AssaultExtractionResult) => void;
  defaultPostVictoryAction?: 'conquer' | 'raze' | 'plunder_only';
  stepSeconds?: number;
  className?: string;
}

export const TacticalAssaultView: React.FC<TacticalAssaultViewProps> = ({
  assault,
  onAssaultChange,
  onExtractComplete,
  onReturnToHomeColony,
  defaultPostVictoryAction = 'conquer',
  stepSeconds = 2.0,
  className = '',
}) => {
  const [revision, setRevision] = useState(0);
  const [autoFight, setAutoFight] = useState(false);
  const [postVictoryAction, setPostVictoryAction] = useState<'conquer' | 'raze' | 'plunder_only'>(
    defaultPostVictoryAction
  );
  const [feedbackBanner, setFeedbackBanner] = useState<string>(
    'Tap any battlefield tile to move, flank, breach walls, target turrets, or raid loot vaults.'
  );
  const [selectedTileCoord, setSelectedTileCoord] = useState<{ x: number; y: number } | null>(null);
  const [extractionResult, setExtractionResult] = useState<AssaultExtractionResult | null>(null);

  const vm = useMemo(
    () => buildTacticalAssaultUiViewModel(assault),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assault, revision]
  );

  const selectedCell = useMemo(() => {
    if (!selectedTileCoord) return null;
    return vm.cells.find((c) => c.x === selectedTileCoord.x && c.y === selectedTileCoord.y) ?? null;
  }, [vm.cells, selectedTileCoord]);

  // Deterministic Auto-Fight ticker (cleanly stops on extraction/wipe or fully cleared victory)
  useEffect(() => {
    if (!autoFight) return;
    if (assault.extracted || assault.status === 'extracted' || assault.status === 'wiped_out') {
      setAutoFight(false);
      return;
    }
    const timer = window.setInterval(() => {
      const summary = stepTacticalAssaultMap(assault, 1.0);
      const unlootedLeft = assault.lootCaches.filter((c) => !c.looted).length;
      const msg = `Auto-Fight (${summary.elapsedSec.toFixed(1)}s): ${summary.shotsFired} shots, ${summary.hitsLanded} hits, ${summary.cachesLooted} vault(s) looted.`;
      setFeedbackBanner(msg);
      setRevision((r) => r + 1);
      onAssaultChange?.(assault, msg);
      if (
        summary.status === 'wiped_out' ||
        summary.status === 'extracted' ||
        (summary.status === 'victory_secured' && unlootedLeft === 0)
      ) {
        setAutoFight(false);
      }
    }, 450);
    return () => window.clearInterval(timer);
  }, [autoFight, assault, onAssaultChange]);

  const handleTapTile = (tx: number, ty: number) => {
    setSelectedTileCoord({ x: tx, y: ty });
    if (vm.extraction.isExtracted || vm.extraction.isWipedOut) return;
    const res = commandSquadMoveOrTarget(assault, tx, ty);
    const cleanMsg = sanitizeVisibleText(res.message);
    setFeedbackBanner(cleanMsg);
    setRevision((r) => r + 1);
    onAssaultChange?.(assault, cleanMsg);
  };

  const handleSelectStrategy = (strategy: AssaultStrategy) => {
    if (vm.extraction.isExtracted || vm.extraction.isWipedOut) return;
    const res = setAssaultStrategy(assault, strategy);
    const cleanMsg = sanitizeVisibleText(res.message);
    setFeedbackBanner(cleanMsg);
    setRevision((r) => r + 1);
    onAssaultChange?.(assault, cleanMsg);
  };

  const handleAdvanceBattle = () => {
    if (vm.extraction.isExtracted || vm.extraction.isWipedOut) return;
    const dt = Math.max(0.5, safeFinite(stepSeconds, 2.0));
    const summary = stepTacticalAssaultMap(assault, dt);
    const highlights: string[] = [];
    if (summary.shotsFired > 0) highlights.push(`${summary.shotsFired} shots (${summary.hitsLanded} hits)`);
    if (summary.breachesCompleted > 0) highlights.push(`${summary.breachesCompleted} breach`);
    if (summary.turretsDestroyed > 0) highlights.push(`${summary.turretsDestroyed} turret down`);
    if (summary.barrelsDetonated > 0) highlights.push(`${summary.barrelsDetonated} barrel blast`);
    if (summary.cachesLooted > 0) highlights.push(`${summary.cachesLooted} vault looted`);
    if (summary.defendersDownedOrDead > 0) highlights.push(`${summary.defendersDownedOrDead} enemy down`);
    const detail = highlights.length > 0 ? highlights.join(' · ') : 'Squad maneuvering for position';
    const msg = `Advanced ${dt.toFixed(1)}s — ${detail}.`;
    setFeedbackBanner(msg);
    setRevision((r) => r + 1);
    onAssaultChange?.(assault, msg);
  };

  const handleExtractToHome = () => {
    setAutoFight(false);
    const res = extractAssaultParty(assault, { postVictoryAction });
    if (res.ok) {
      setExtractionResult(res);
      const msg = sanitizeVisibleText(res.diplomaticImpact.chronicleLine);
      setFeedbackBanner(msg);
      setRevision((r) => r + 1);
      onAssaultChange?.(assault, msg);
      onExtractComplete?.(res, assault);
      onReturnToHomeColony?.(res);
    } else {
      const msg = sanitizeVisibleText(
        res.reason ?? 'Reach the west extraction zone or defeat all hostiles first.'
      );
      setFeedbackBanner(msg);
      setRevision((r) => r + 1);
    }
  };

  const battleLocked = vm.extraction.isExtracted || vm.extraction.isWipedOut;

  return (
    <section
      data-testid="tactical-assault-view"
      aria-label={`Tactical Assault Map at ${vm.settlementName}`}
      className={`w-full max-w-full min-w-0 overflow-x-hidden flex flex-col gap-3 text-[#F1EDE2] break-words ${className}`}
    >
      {/* Top Tactical Command Header */}
      <header className="rim-panel-warm rounded-2xl p-3 flex flex-col gap-2.5 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 min-w-0">
          <div className="w-full sm:w-auto min-w-0 sm:flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#E8AD55]">
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{vm.architectureTitle}</span>
              <span className="text-[#AEC0C1]">·</span>
              <span className="text-[#98DBEC] break-words">{vm.travelModeLabel}</span>
            </div>
            <h2 className="rim-display text-base sm:text-lg font-bold text-[#F1EDE2] leading-tight break-words">
              {vm.settlementName} — {vm.factionName}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <span
              data-testid="tactical-status-badge"
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                vm.status === 'victory_secured'
                  ? 'bg-emerald-950/80 border-emerald-400/70 text-emerald-200'
                  : vm.status === 'extracted'
                    ? 'bg-sky-950/80 border-sky-400/70 text-sky-200'
                    : vm.status === 'wiped_out'
                      ? 'bg-red-950/85 border-red-400/70 text-red-200'
                      : 'bg-amber-950/80 border-amber-400/65 text-amber-200'
              }`}
            >
              {vm.statusLabel}
            </span>
            <span className="px-2 py-1 rounded-lg bg-[#162328] border border-[#AEC0C1]/25 text-[11px] font-bold text-[#CBD8D9] rf-nums">
              {vm.elapsedLabel}
            </span>
            {onReturnToHomeColony && (
              <button
                type="button"
                data-testid="btn-back-to-colony"
                onClick={() => onReturnToHomeColony(extractionResult ?? undefined)}
                className="min-h-[44px] min-w-0 px-2.5 py-1.5 rounded-xl border border-[#AEC0C1]/35 bg-[#172328] text-xs font-bold text-[#F1EDE2] hover:border-[#E8AD55]/70 flex items-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Home Colony</span>
              </button>
            )}
          </div>
        </div>

        {/* High-Contrast Tactical Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 min-w-0 text-xs rf-nums">
          <div className="rounded-xl bg-[#162328] border border-sky-400/30 px-2.5 py-1.5 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-sky-300">Strike Force</div>
            <div className="font-bold text-[#F1EDE2]">
              {vm.squadSummary.conscious}/{vm.squadSummary.total} Active · {vm.squadSummary.avgHpPct}% HP
            </div>
          </div>
          <div className="rounded-xl bg-[#162328] border border-red-400/30 px-2.5 py-1.5 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-red-300">Hostiles Left</div>
            <div className="font-bold text-[#F1EDE2]">
              {vm.enemySummary.defendersRemaining} Guard · {vm.enemySummary.turretsRemaining} Turret
            </div>
          </div>
          <div className="rounded-xl bg-[#162328] border border-amber-400/30 px-2.5 py-1.5 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-amber-300">Loot Vaults</div>
            <div className="font-bold text-[#F1EDE2]">
              {vm.lootSummary.lootedCaches}/{vm.lootSummary.totalCaches} Looted · {vm.lootSummary.carriedWeightKg}/{vm.lootSummary.maxCarryKg} kg
            </div>
          </div>
          <div className="rounded-xl bg-[#162328] border border-emerald-400/30 px-2.5 py-1.5 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-emerald-300">Extraction</div>
            <div className="font-bold text-[#F1EDE2] truncate">{vm.extraction.statusLabel}</div>
          </div>
        </div>
      </header>

      {/* Post-Extraction Debrief Banner (Shown after extracting to Home Colony) */}
      {extractionResult && (
        <div
          data-testid="tactical-extraction-summary"
          className="rounded-2xl bg-emerald-950/75 border border-emerald-400/70 p-3 flex flex-col gap-2 min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{EXTRACTION_OUTCOME_LABELS[extractionResult.outcome]}</span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#11191C] border border-emerald-400/45 text-[11px] font-bold text-emerald-200">
              {REPUTATION_TAG_LABELS[extractionResult.diplomaticImpact.reputationTag]}
            </span>
          </div>
          <p className="text-xs text-emerald-100 leading-relaxed break-words">
            {sanitizeVisibleText(extractionResult.diplomaticImpact.chronicleLine)}
          </p>
          <div className="flex flex-wrap gap-1.5 text-[11px] rf-nums">
            <span className="px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-amber-400/40 text-amber-200 font-bold">
              Silver: {extractionResult.recoveredLoot.silver}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-slate-400/40 text-slate-200 font-bold">
              Steel: {extractionResult.recoveredLoot.steel}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-violet-400/40 text-violet-200 font-bold">
              Books: {extractionResult.recoveredLoot.books.length}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-cyan-400/40 text-cyan-200 font-bold">
              Bionics: {extractionResult.recoveredLoot.bionics.length}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-emerald-400/40 text-emerald-200 font-bold">
              Captives: {extractionResult.captivesRecovered.length}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-sky-400/40 text-sky-200 font-bold">
              Survivors: {extractionResult.survivors.length} · Casualties: {extractionResult.casualties.length}
            </span>
          </div>
          {extractionResult.captivesRecovered.length > 0 && (
            <div className="text-[11px] text-emerald-200 break-words">
              Recovered Captives:{' '}
              {extractionResult.captivesRecovered
                .map((c) => `${c.name} (${CAPTIVE_SOURCE_LABELS[c.source]}, ${c.skillFocus})`)
                .join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* 5 1-Tap Strategy Controls (min-h-[44px], 390px flex-wrap) */}
      <div
        data-testid="tactical-strategy-controls"
        className="rounded-2xl bg-[#162328] border border-[#AEC0C1]/25 p-2.5 flex flex-col gap-2 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-[#E8AD55]">
            <Flag className="w-3.5 h-3.5 shrink-0" />
            <span>Tactical Strategy Orders</span>
          </div>
          <span className="text-[11px] text-[#98DBEC] break-words">
            Recommended: {vm.recommendedStrategyLabel}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5 min-w-0">
          {vm.strategyControls.map((ctrl) => (
            <button
              key={ctrl.id}
              type="button"
              data-testid={`strategy-btn-${ctrl.id}`}
              aria-pressed={ctrl.isActive}
              disabled={battleLocked}
              onClick={() => handleSelectStrategy(ctrl.id)}
              className={`min-h-[44px] min-w-0 flex-1 basis-[145px] px-2.5 py-2 rounded-xl border text-xs font-bold leading-tight flex items-center justify-center gap-1.5 text-center break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed ${strategyButtonToneClasses(
                ctrl.tone,
                ctrl.isActive
              )}`}
            >
              {renderStrategyIcon(ctrl.id)}
              <span className="min-w-0 break-words">{ctrl.label}</span>
            </button>
          ))}
        </div>

        <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
          Active: <strong className="text-[#F1EDE2]">{vm.activeStrategyLabel}</strong> — {vm.recommendedReason}
        </p>
      </div>

      {/* Main Responsive Split: 390px Portrait Stacked / 844px+ Landscape 2-Column */}
      <div className="rf-sector-layout grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-3 min-w-0 items-start">
        {/* Left Column: Vivid 24x18 Interactive Tactical Assault Map + Battle Controls */}
        <div className="rim-panel min-w-0 rounded-2xl p-2.5 sm:p-3 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0 text-[11px]">
            <span className="font-bold uppercase tracking-[0.07em] text-[#E8AD55]">
              24x18 Tactical Battlefield — Tap Tile to Command Squad
            </span>
            <span className="text-[#AEC0C1] rf-nums">
              {vm.cellSummary.walls} Walls · {vm.cellSummary.sandbags} Cover · {vm.cellSummary.chemfuelBarrels} Barrels
              {vm.cellSummary.piers > 0 ? ` · ${vm.cellSummary.piers} Piers` : ''}
            </span>
          </div>

          <div className="relative w-full min-w-0 rounded-xl overflow-hidden border border-[#E8AD55]/45 bg-[#0f171d] shadow-[inset_0_0_24px_rgba(0,0,0,0.7)]">
            <svg
              data-testid="tactical-assault-map"
              data-grid-width={vm.width}
              data-grid-height={vm.height}
              data-archetype={vm.archetype}
              viewBox={vm.viewBox}
              className="block w-full h-auto select-none"
              role="img"
              aria-label={`Interactive 24 by 18 tactical assault map for ${vm.settlementName}`}
            >
              {/* Outer Tactical Slate Frame */}
              <rect x="0" y="0" width={vm.svgWidth} height={vm.svgHeight} fill="#0c1419" />

              {/* Layer 1: 24x18 Terrain & Interactive Tile Tap Grid */}
              <g data-testid="tactical-layer-grid">
                {vm.cells.map((cell) => (
                  <g
                    key={cell.key}
                    data-testid={`tactical-tile-${cell.x}-${cell.y}`}
                    data-terrain={cell.terrain}
                    data-structure={cell.structure}
                    onClick={() => handleTapTile(cell.x, cell.y)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cell.svgX}
                      y={cell.svgY}
                      width={CELL_SIZE}
                      height={CELL_SIZE}
                      fill={cell.terrainFill}
                      stroke="#0f172a"
                      strokeOpacity="0.42"
                      strokeWidth="0.65"
                    />
                    {renderTerrainDetailSvg(cell)}
                    {renderStructureSvg(cell)}
                    {selectedTileCoord &&
                      selectedTileCoord.x === cell.x &&
                      selectedTileCoord.y === cell.y && (
                        <rect
                          x={cell.svgX + 1}
                          y={cell.svgY + 1}
                          width={CELL_SIZE - 2}
                          height={CELL_SIZE - 2}
                          fill="none"
                          stroke="#fef08a"
                          strokeWidth="1.6"
                          pointerEvents="none"
                        />
                      )}
                  </g>
                ))}
              </g>

              {/* Layer 2: West Extraction Zone Perimeter */}
              <g pointerEvents="none" data-testid="tactical-layer-extraction">
                <rect
                  x={vm.extractionZone.svgX}
                  y={vm.extractionZone.svgY}
                  width={vm.extractionZone.svgW}
                  height={vm.extractionZone.svgH}
                  fill="#10b981"
                  fillOpacity="0.16"
                  stroke="#34d399"
                  strokeWidth="1.6"
                  strokeDasharray="6 3"
                />
                <text
                  x={vm.extractionZone.svgX + vm.extractionZone.svgW / 2}
                  y={vm.extractionZone.svgY + 16}
                  textAnchor="middle"
                  fill="#a7f3d0"
                  fontSize="8"
                  fontWeight="800"
                >
                  EXTRACT
                </text>
              </g>

              {/* Layer 3: Main Gate & Flank Breach Callouts */}
              <g pointerEvents="none" data-testid="tactical-layer-callouts">
                <polygon
                  points={`${vm.mainGate.svgX - 15},${vm.mainGate.svgY} ${vm.mainGate.svgX - 22},${vm.mainGate.svgY - 5} ${vm.mainGate.svgX - 22},${vm.mainGate.svgY + 5}`}
                  fill="#fbbf24"
                  fillOpacity="0.85"
                />
                <polygon
                  points={`${vm.flankEntry.svgX},${vm.flankEntry.side === 'N' ? vm.flankEntry.svgY - 14 : vm.flankEntry.svgY + 14} ${vm.flankEntry.svgX - 5},${vm.flankEntry.side === 'N' ? vm.flankEntry.svgY - 21 : vm.flankEntry.svgY + 21} ${vm.flankEntry.svgX + 5},${vm.flankEntry.side === 'N' ? vm.flankEntry.svgY - 21 : vm.flankEntry.svgY + 21}`}
                  fill="#38bdf8"
                  fillOpacity="0.85"
                />
              </g>

              {/* Layer 4: Physical Loot Caches (Unlooted Gold/Color vs Looted Muted) */}
              <g data-testid="tactical-layer-caches">
                {vm.lootCaches.map((cache) => renderLootCacheSvg(cache, handleTapTile))}
              </g>

              {/* Layer 5: Enemy Turrets */}
              <g data-testid="tactical-layer-turrets">
                {vm.turrets.map((turret) => renderTurretSvg(turret, handleTapTile))}
              </g>

              {/* Layer 6: Enemy Defenders & Friendly Strike Force */}
              <g data-testid="tactical-layer-units">
                {vm.defenders.map((d) => renderUnitSvg(d, handleTapTile))}
                {vm.attackers.map((a) => renderUnitSvg(a, handleTapTile))}
              </g>

              {/* Layer 7: Active Manual Order Target Reticle */}
              {vm.manualOrder && (
                <g
                  pointerEvents="none"
                  data-testid="tactical-manual-order-reticle"
                  transform={`translate(${vm.manualOrder.svgX}, ${vm.manualOrder.svgY})`}
                >
                  <polygon
                    points="0,-14 14,0 0,14 -14,0"
                    fill="none"
                    stroke={
                      vm.manualOrder.kind === 'focus_target'
                        ? '#f87171'
                        : vm.manualOrder.kind === 'breach_tile'
                          ? '#fb923c'
                          : vm.manualOrder.kind === 'loot_cache'
                            ? '#fde047'
                            : vm.manualOrder.kind === 'extract_move'
                              ? '#34d399'
                              : '#38bdf8'
                    }
                    strokeWidth="2.1"
                    strokeDasharray="4 2"
                  />
                </g>
              )}

              {/* Crisp Outer Frame Border */}
              <rect
                x={MAP_PAD_X}
                y={MAP_PAD_Y}
                width={vm.width * CELL_SIZE}
                height={vm.height * CELL_SIZE}
                fill="none"
                stroke="#E8AD55"
                strokeOpacity="0.65"
                strokeWidth="1.6"
                pointerEvents="none"
              />
            </svg>
          </div>

          {/* Compact Map Legend & Selected Tile Telemetry */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#CBD8D9] min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 bg-sky-500 border border-sky-200 rotate-45" />
                Raiders
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 bg-red-600 border border-red-200" />
                Defenders
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 bg-amber-400 border border-amber-100 rotate-45" />
                Vaults
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 bg-orange-500 border border-yellow-200" />
                Turrets
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 bg-red-600 border border-yellow-300 rotate-45" />
                Barrels
              </span>
            </div>
            {selectedCell && (
              <span className="text-[#FEF3C7] font-semibold rf-nums break-words">
                Tile ({selectedCell.x},{selectedCell.y}): {selectedCell.terrainLabel}
                {selectedCell.structure !== 'none' ? ` · ${selectedCell.structureLabel}` : ''}
                {selectedCell.coverPct > 0 ? ` · ${selectedCell.coverPct}% Cover` : ''}
                {selectedCell.maxHp > 0 ? ` · ${selectedCell.hp}/${selectedCell.maxHp} HP` : ''}
              </span>
            )}
          </div>

          {/* Live Order & Feedback Bar */}
          <div
            data-testid="tactical-order-feedback"
            className="rounded-xl bg-[#162328] border border-[#E8AD55]/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs min-w-0"
          >
            <span className="text-[#F1EDE2] break-words min-w-0">{feedbackBanner}</span>
            {vm.manualOrder && (
              <span className="px-2 py-0.5 rounded-md bg-amber-950/75 border border-amber-400/50 text-[11px] font-bold text-amber-200 shrink-0">
                {vm.manualOrder.description}
              </span>
            )}
          </div>

          {/* Live Step / Auto-Battle Controls & Prominent Extract to Home Colony */}
          <div
            data-testid="tactical-battle-controls"
            className="rounded-xl bg-[#162328] border border-[#AEC0C1]/25 p-2.5 flex flex-col gap-2 min-w-0"
          >
            <div className="flex flex-wrap gap-2 min-w-0">
              <button
                type="button"
                data-testid="btn-advance-battle"
                disabled={battleLocked}
                onClick={handleAdvanceBattle}
                className="min-h-[44px] min-w-0 flex-1 basis-[140px] px-3 py-2 rounded-xl border border-[#E8AD55]/75 bg-[#2a3f46] text-xs font-bold text-[#FEF3C7] hover:bg-[#344d56] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed"
              >
                <FastForward className="w-4 h-4 shrink-0" />
                <span>Advance Battle (+{safeFinite(stepSeconds, 2).toFixed(0)}s)</span>
              </button>

              <button
                type="button"
                data-testid="btn-auto-fight"
                aria-pressed={autoFight}
                disabled={battleLocked}
                onClick={() => setAutoFight((prev) => !prev)}
                className={`min-h-[44px] min-w-0 flex-1 basis-[130px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed ${
                  autoFight
                    ? 'bg-amber-900/75 border-amber-400 text-amber-100'
                    : 'bg-[#1f3036] border-[#65B5CE]/55 text-[#D6F1F8] hover:border-[#65B5CE]'
                }`}
              >
                {autoFight ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0" />}
                <span>{autoFight ? 'Pause Auto-Fight' : 'Auto-Fight'}</span>
              </button>
            </div>

            {/* Post-Victory Settlement Fate Selector (when all defenders neutralized) */}
            {vm.extraction.isVictorySecured && !vm.extraction.isExtracted && (
              <div className="flex flex-wrap items-center gap-1.5 min-w-0 pt-1 border-t border-[#AEC0C1]/15">
                <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-emerald-300 shrink-0">
                  Victory Fate:
                </span>
                {(
                  [
                    { id: 'conquer', label: 'Conquer Settlement' },
                    { id: 'plunder_only', label: 'Plunder Only' },
                    { id: 'raze', label: 'Raze Stronghold' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`victory-fate-${opt.id}`}
                    aria-pressed={postVictoryAction === opt.id}
                    onClick={() => setPostVictoryAction(opt.id)}
                    className={`min-h-[44px] min-w-0 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                      postVictoryAction === opt.id
                        ? 'bg-emerald-950/80 border-emerald-400 text-emerald-100'
                        : 'bg-[#172328] border-[#AEC0C1]/25 text-[#CBD8D9]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Prominent Extract to Home Colony CTA */}
            <button
              type="button"
              data-testid="btn-extract-home"
              disabled={!vm.extraction.canExtractNow}
              onClick={handleExtractToHome}
              className="min-h-[48px] w-full min-w-0 px-4 py-2.5 rounded-xl border border-emerald-400/85 bg-emerald-800/80 hover:bg-emerald-700/85 text-sm font-bold text-emerald-50 flex items-center justify-center gap-2 shadow-lg transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span className="break-words">{vm.extraction.buttonLabel}</span>
            </button>
            <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
              {vm.extraction.hint}
            </p>
          </div>
        </div>

        {/* Right Column: Live Loot Sack, Physical Caches, Squad Roster, Enemy Forces & Log */}
        <aside className="rim-panel-warm min-w-0 rounded-2xl p-3 flex flex-col gap-3 break-words">
          {/* Live Loot Sack Readout & Cargo Capacity Bar */}
          <div
            data-testid="tactical-loot-sack"
            className="rounded-xl bg-[#162328] border border-[#E8AD55]/40 p-2.5 flex flex-col gap-2 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-[#E8AD55]">
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span>Carried Loot Sack</span>
              </div>
              <span
                className={`text-xs font-bold rf-nums ${
                  vm.lootSummary.isAtCapacity
                    ? 'text-red-300'
                    : vm.lootSummary.isNearCapacity
                      ? 'text-amber-300'
                      : 'text-[#CBD8D9]'
                }`}
              >
                {vm.lootSummary.carriedWeightKg} / {vm.lootSummary.maxCarryKg} kg ({vm.lootSummary.cargoPct}%)
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-[#0e171b] overflow-hidden border border-[#AEC0C1]/15">
              <div
                className={`h-full transition-all ${
                  vm.lootSummary.isAtCapacity
                    ? 'bg-red-500'
                    : vm.lootSummary.isNearCapacity
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-[#65B5CE] to-[#E8AD55]'
                }`}
                style={{ width: `${vm.lootSummary.cargoPct}%` }}
              />
            </div>

            {/* Primary 5 Loot Readout Counters: Silver, Steel, Books, Bionics, Captives */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 min-w-0 rf-nums text-xs">
              <div className="rounded-lg bg-[#203036] border border-amber-400/30 px-2 py-1.5 min-w-0">
                <div className="text-[10px] font-bold uppercase text-amber-300">Silver</div>
                <div className="font-bold text-[#F1EDE2]">{vm.lootSummary.sack.silver}</div>
              </div>
              <div className="rounded-lg bg-[#203036] border border-slate-400/30 px-2 py-1.5 min-w-0">
                <div className="text-[10px] font-bold uppercase text-slate-300">Steel</div>
                <div className="font-bold text-[#F1EDE2]">{vm.lootSummary.sack.steel}</div>
              </div>
              <div className="rounded-lg bg-[#203036] border border-violet-400/30 px-2 py-1.5 min-w-0">
                <div className="text-[10px] font-bold uppercase text-violet-300">Books</div>
                <div className="font-bold text-[#F1EDE2]">{vm.lootSummary.sack.booksCount}</div>
              </div>
              <div className="rounded-lg bg-[#203036] border border-cyan-400/30 px-2 py-1.5 min-w-0">
                <div className="text-[10px] font-bold uppercase text-cyan-300">Bionics</div>
                <div className="font-bold text-[#F1EDE2]">{vm.lootSummary.sack.bionicsCount}</div>
              </div>
              <div className="rounded-lg bg-[#203036] border border-emerald-400/30 px-2 py-1.5 min-w-0 col-span-2 sm:col-span-1">
                <div className="text-[10px] font-bold uppercase text-emerald-300">Captives</div>
                <div className="font-bold text-[#F1EDE2]">{vm.lootSummary.sack.captivesCount}</div>
              </div>
            </div>

            {(vm.lootSummary.sack.weaponsCount > 0 ||
              vm.lootSummary.sack.component > 0 ||
              vm.lootSummary.sack.chemfuel > 0 ||
              vm.lootSummary.sack.bookTitles.length > 0 ||
              vm.lootSummary.sack.bionicLabels.length > 0 ||
              vm.lootSummary.sack.captiveNames.length > 0) && (
              <div className="flex flex-wrap gap-1.5 text-[11px] text-[#DCE6E7]">
                {vm.lootSummary.sack.weaponsCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-orange-950/60 border border-orange-400/40 text-orange-200">
                    Weapons: {vm.lootSummary.sack.weaponLabels.join(', ')}
                  </span>
                )}
                {vm.lootSummary.sack.component > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-[#203036] border border-[#AEC0C1]/25">
                    Components: {vm.lootSummary.sack.component}
                  </span>
                )}
                {vm.lootSummary.sack.chemfuel > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-[#203036] border border-[#AEC0C1]/25">
                    Chemfuel: {vm.lootSummary.sack.chemfuel}
                  </span>
                )}
                {vm.lootSummary.sack.bookTitles.map((title) => (
                  <span
                    key={title}
                    className="px-2 py-0.5 rounded-md bg-violet-950/60 border border-violet-400/40 text-violet-200"
                  >
                    {title}
                  </span>
                ))}
                {vm.lootSummary.sack.bionicLabels.map((bionic) => (
                  <span
                    key={bionic}
                    className="px-2 py-0.5 rounded-md bg-cyan-950/60 border border-cyan-400/40 text-cyan-200"
                  >
                    {bionic}
                  </span>
                ))}
                {vm.lootSummary.sack.captiveNames.map((name) => (
                  <span
                    key={name}
                    className="px-2 py-0.5 rounded-md bg-emerald-950/60 border border-emerald-400/40 text-emerald-200"
                  >
                    Captive: {name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Physical Loot Caches (Looted vs Unlooted, 1-Tap Raid Target) */}
          <div
            data-testid="tactical-loot-caches"
            className="rounded-xl bg-[#162328] border border-[#AEC0C1]/20 p-2.5 flex flex-col gap-2 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-[#E8AD55]">
                <Coins className="w-3.5 h-3.5 shrink-0" />
                <span>Physical Loot Caches</span>
              </div>
              <span className="text-[11px] text-[#AEC0C1] rf-nums">
                {vm.lootSummary.lootedCaches}/{vm.lootSummary.totalCaches} Secured
              </span>
            </div>

            <div className="flex flex-col gap-1.5 min-w-0">
              {vm.lootCaches.map((cache) => {
                const accent = CACHE_ACCENT[cache.kind] ?? CACHE_ACCENT.supply_crates;
                return (
                  <div
                    key={cache.id}
                    data-testid={`cache-row-${cache.id}`}
                    className={`rounded-xl border p-2 flex flex-wrap items-center justify-between gap-2 min-w-0 ${
                      cache.looted
                        ? 'bg-[#141f24] border-slate-700/70 opacity-80'
                        : 'bg-[#1e2e34] border-[#AEC0C1]/25'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {renderLootCacheIcon(cache.kind)}
                        <span className="text-xs font-bold text-[#F1EDE2] break-words">
                          {cache.label}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${accent.badgeClass}`}
                        >
                          {cache.kindLabel}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                            cache.looted
                              ? 'bg-emerald-950/70 border-emerald-400/50 text-emerald-200'
                              : 'bg-amber-950/70 border-amber-400/50 text-amber-200'
                          }`}
                        >
                          {cache.statusLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#CBD8D9] mt-0.5 break-words rf-nums">
                        {cache.contentsSummary} · {cache.weightKg} kg
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`btn-raid-cache-${cache.id}`}
                      disabled={cache.looted || battleLocked}
                      onClick={() => handleTapTile(cache.x, cache.y)}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl border border-amber-400/60 bg-amber-950/65 text-xs font-bold text-amber-100 hover:bg-amber-900/70 shrink-0 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                    >
                      {cache.looted ? 'Looted' : 'Raid Vault'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Attacker Strike Force Roster (HP, Shield, Weapon, Cover, Status) */}
          <div
            data-testid="tactical-attacker-squad"
            className="rounded-xl bg-[#162328] border border-sky-400/25 p-2.5 flex flex-col gap-2 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-sky-300">
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>Strike Force Squad ({vm.squadSummary.conscious}/{vm.squadSummary.total})</span>
              </div>
              <span className="text-[11px] text-[#AEC0C1] rf-nums">
                Meals {vm.squadSummary.provisions.meal} · Meds {vm.squadSummary.provisions.medicine} · Fuel{' '}
                {vm.squadSummary.provisions.chemfuel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0">
              {vm.attackers.map((unit) => (
                <div
                  key={unit.id}
                  data-testid={`attacker-card-${unit.id}`}
                  className="rounded-xl bg-[#1f2f35] border border-[#AEC0C1]/20 p-2 flex flex-col gap-1 min-w-0"
                >
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-[#F1EDE2] truncate">
                      {unit.name}
                      {unit.isCommander ? ' ★' : ''}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                        unit.dead
                          ? 'bg-red-950/80 text-red-200 border border-red-500/40'
                          : unit.downed
                            ? 'bg-amber-950/80 text-amber-200 border border-amber-500/40'
                            : unit.status === 'suppressed'
                              ? 'bg-orange-950/80 text-orange-200 border border-orange-500/40'
                              : 'bg-sky-950/80 text-sky-200 border border-sky-400/40'
                      }`}
                    >
                      {unit.statusLabel}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#CBD8D9] rf-nums">
                    <span className="truncate">{unit.weaponLabel}</span>
                    <span>
                      <Heart className="inline w-3 h-3 text-emerald-400 mr-0.5" />
                      {unit.hp}/{unit.maxHp}
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-[#0e171b] overflow-hidden">
                    <div
                      className={`h-full ${
                        unit.hpPct >= 65
                          ? 'bg-emerald-400'
                          : unit.hpPct >= 35
                            ? 'bg-amber-400'
                            : 'bg-red-500'
                      }`}
                      style={{ width: `${unit.hpPct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#AEC0C1] rf-nums">
                    {unit.maxShieldHp > 0 && (
                      <span className="text-cyan-300">
                        <Zap className="inline w-2.5 h-2.5 mr-0.5" />
                        Shield {unit.shieldHp}/{unit.maxShieldHp}
                      </span>
                    )}
                    {unit.coverPct > 0 && (
                      <span className="text-emerald-300">{unit.coverPct}% Cover</span>
                    )}
                    {unit.suppression > 0 && (
                      <span className="text-amber-300">Pinned {unit.suppression}%</span>
                    )}
                    {unit.bleedingCount > 0 && (
                      <span className="text-red-300 font-bold">
                        <AlertTriangle className="inline w-2.5 h-2.5 mr-0.5" />
                        Bleeding
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Enemy Garrison Defenders & Turrets Remaining */}
          <div
            data-testid="tactical-enemy-forces"
            className="rounded-xl bg-[#162328] border border-red-400/25 p-2.5 flex flex-col gap-2 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-red-300">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Enemy Defenders &amp; Turrets</span>
              </div>
              <span className="text-[11px] text-[#AEC0C1] rf-nums">
                {vm.enemySummary.defendersRemaining}/{vm.enemySummary.defendersTotal} Defenders ·{' '}
                {vm.enemySummary.turretsRemaining}/{vm.enemySummary.turretsTotal} Turrets
              </span>
            </div>

            {vm.turrets.length > 0 && (
              <div className="flex flex-col gap-1.5 min-w-0">
                {vm.turrets.map((turret) => (
                  <div
                    key={turret.id}
                    data-testid={`turret-row-${turret.id}`}
                    className="rounded-xl bg-[#221b1e] border border-orange-400/30 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 min-w-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#F1EDE2]">
                        <Wrench className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                        <span className="break-words">{turret.label}</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#14191d] text-orange-200 border border-orange-400/40">
                          {turret.statusLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#CBD8D9] rf-nums">
                        HP {turret.hp}/{turret.maxHp} · Range {turret.range} · DMG {turret.damage}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`btn-target-turret-${turret.id}`}
                      disabled={turret.destroyed || battleLocked}
                      onClick={() => handleTapTile(turret.x, turret.y)}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl border border-red-400/60 bg-red-950/70 text-xs font-bold text-red-100 hover:bg-red-900/75 flex items-center gap-1 shrink-0 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                    >
                      <Target className="w-3.5 h-3.5 shrink-0" />
                      <span>{turret.destroyed ? 'Destroyed' : 'Focus'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1.5 min-w-0">
              {vm.defenders.map((def) => {
                const neutralized = def.dead || def.downed;
                return (
                  <div
                    key={def.id}
                    data-testid={`defender-row-${def.id}`}
                    className={`rounded-xl border px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 min-w-0 ${
                      neutralized
                        ? 'bg-[#151e22] border-slate-700/60 opacity-75'
                        : 'bg-[#20252a] border-red-400/25'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#F1EDE2]">
                        {neutralized ? (
                          <Skull className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <Swords className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        )}
                        <span className="break-words">
                          {def.name}
                          {def.isCommander ? ' ★' : ''}
                        </span>
                        <span className="text-[10px] text-[#AEC0C1] font-semibold break-words">
                          {def.roleLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#CBD8D9] rf-nums">
                        {def.weaponLabel} · HP {def.hp}/{def.maxHp}
                        {def.maxShieldHp > 0 ? ` · Shield ${def.shieldHp}/${def.maxShieldHp}` : ''} ·{' '}
                        {def.statusLabel}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`btn-target-defender-${def.id}`}
                      disabled={neutralized || battleLocked}
                      onClick={() => handleTapTile(Math.round(def.x), Math.round(def.y))}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl border border-red-400/55 bg-red-950/65 text-xs font-bold text-red-100 hover:bg-red-900/75 flex items-center gap-1 shrink-0 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                    >
                      <Crosshair className="w-3.5 h-3.5 shrink-0" />
                      <span>{neutralized ? def.statusLabel : 'Target'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tactical Combat Feed */}
          <div
            data-testid="tactical-combat-log"
            className="rounded-xl bg-[#142025] border border-[#AEC0C1]/20 p-2.5 flex flex-col gap-1.5 min-w-0"
          >
            <div className="text-[11px] font-bold uppercase tracking-[0.07em] text-[#AEC0C1]">
              Tactical Combat Log
            </div>
            <div className="flex flex-col gap-1 min-w-0 text-[11px] text-[#D7E3E4]">
              {vm.recentLog.length === 0 ? (
                <span className="text-[#AEC0C1]">Awaiting tactical orders.</span>
              ) : (
                vm.recentLog.map((entry, idx) => (
                  <div
                    key={`${idx}-${entry.slice(0, 18)}`}
                    className="rounded-lg bg-[#1c2b30] border border-[#AEC0C1]/10 px-2 py-1 leading-snug break-words"
                  >
                    {entry}
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
};

export default TacticalAssaultView;
