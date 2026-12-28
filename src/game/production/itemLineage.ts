import { SECONDS_PER_DAY } from '../constants';
import type { GameState, Pawn, ResourceType, Thought } from '../types';

// ============================================================================
// RF-295: Unique Crafted Item Provenance, History, Repairs & Heirloom Lineage
// ============================================================================

export type TrackedItemCategory = 'weapon' | 'armor' | 'tool' | 'garment';
export type ItemQuality = 'rough' | 'standard' | 'fine' | 'superior' | 'masterwork';
export type RimQualityTier =
  | 'awful'
  | 'poor'
  | 'normal'
  | 'good'
  | 'excellent'
  | 'masterwork'
  | 'legendary';
export type HeirloomTier = 'ordinary' | 'storied' | 'heirloom' | 'legendary';

export const RIM_QUALITY_TIERS: readonly RimQualityTier[] = [
  'awful',
  'poor',
  'normal',
  'good',
  'excellent',
  'masterwork',
  'legendary',
];

export const RIM_QUALITY_LABELS: Record<RimQualityTier, string> = {
  awful: 'Awful',
  poor: 'Poor',
  normal: 'Normal',
  good: 'Good',
  excellent: 'Excellent',
  masterwork: 'Masterwork',
  legendary: 'Legendary',
};

export const RIM_QUALITY_STATS: Record<
  RimQualityTier,
  { accuracyBonus: number; damageMult: number; valueMult: number; durabilityMult: number; legacy: ItemQuality }
> = {
  awful: { accuracyBonus: -0.04, damageMult: 0.82, valueMult: 0.55, durabilityMult: 0.75, legacy: 'rough' },
  poor: { accuracyBonus: -0.02, damageMult: 0.91, valueMult: 0.78, durabilityMult: 0.88, legacy: 'rough' },
  normal: { accuracyBonus: 0, damageMult: 1.0, valueMult: 1.0, durabilityMult: 1.0, legacy: 'standard' },
  good: { accuracyBonus: 0.03, damageMult: 1.08, valueMult: 1.25, durabilityMult: 1.12, legacy: 'fine' },
  excellent: { accuracyBonus: 0.06, damageMult: 1.18, valueMult: 1.6, durabilityMult: 1.28, legacy: 'superior' },
  masterwork: { accuracyBonus: 0.1, damageMult: 1.3, valueMult: 2.15, durabilityMult: 1.48, legacy: 'masterwork' },
  legendary: { accuracyBonus: 0.14, damageMult: 1.45, valueMult: 3.0, durabilityMult: 1.75, legacy: 'masterwork' },
};

export interface CompactItemLineageSnapshot {
  v: 1;
  s: number;
  it: unknown[];
}

declare module '../types' {
  interface GameState {
    itemLineage?: CompactItemLineageSnapshot;
  }
}

export type NotableUseKind =
  | 'raid_defended'
  | 'life_saved'
  | 'masterwork_build'
  | 'hunt_felled'
  | 'expedition_survived'
  | 'winter_endured';

export type OwnershipAcquisition =
  | 'crafted'
  | 'equipped'
  | 'gifted'
  | 'inherited'
  | 'reassigned';

export interface ItemComponentSnapshot {
  slot: string;
  partId: string;
  label: string;
}

export interface NotableUseRecord {
  kind: NotableUseKind;
  day: number;
  actorId: string;
  actorName: string;
  summary: string;
  impactValue?: number;
}

export interface RepairRecord {
  day: number;
  repairerId: string;
  repairerName: string;
  conditionBefore: number;
  conditionAfter: number;
  materialsSpent: Record<string, number>;
  note?: string;
}

export interface OwnerHistoryRecord {
  ownerId: string;
  ownerName: string;
  fromDay: number;
  toDay?: number;
  acquisition: OwnershipAcquisition;
  fromOwnerId?: string;
  fromOwnerName?: string;
  reason?: string;
}

export interface RecipientBond {
  giverId: string;
  giverName: string;
  recipientId: string;
  recipientName: string;
  kind: 'crafted_gift' | 'gifted' | 'inherited';
  day: number;
  bondStrength: number;
  moodBonus: number;
  memorySummary: string;
}

export type ItemCustody =
  | { location: 'colony_storage' }
  | { location: 'equipped'; holderId: string; holderName: string; sinceDay: number }
  | { location: 'grave' | 'lost' | 'salvaged'; day: number; note?: string };

export interface TrackedItem {
  id: string;
  category: TrackedItemCategory;
  baseKind: string;
  name: string;
  blueprintId?: string;
  makerId: string;
  makerName: string;
  craftedDay: number;
  quality: ItemQuality;
  qualityTier?: RimQualityTier;
  makersMark?: string;
  inspired?: boolean;
  materialOrigin?: string;
  killCount?: number;
  repairScars?: number;
  weaponOrderId?: number;
  materialsUsed: Record<string, number>;
  components?: ItemComponentSnapshot[];
  dye?: string;
  tintHex?: string;
  condition: number;
  maxCondition: number;
  custody: ItemCustody;
  notableUses: NotableUseRecord[];
  repairs: RepairRecord[];
  ownerHistory: OwnerHistoryRecord[];
  recipientBond?: RecipientBond;
  renownScore: number;
  heirloomTier: HeirloomTier;
}

export interface ItemLineageLedger {
  version: 1;
  serial: number;
  items: TrackedItem[];
}

export interface RegisterCraftedItemInput {
  id?: string;
  category: TrackedItemCategory;
  baseKind: string;
  name: string;
  blueprintId?: string;
  makerId: string;
  makerName: string;
  craftedDay?: number;
  quality: ItemQuality;
  qualityTier?: RimQualityTier;
  makersMark?: string;
  inspired?: boolean;
  materialOrigin?: string;
  weaponOrderId?: number;
  materialsUsed: Record<string, number>;
  components?: ItemComponentSnapshot[];
  dye?: string;
  tintHex?: string;
  maxCondition?: number;
  initialHolder?: Pawn;
  craftedFor?: Pawn;
}

export interface RepairItemOptions {
  materialsCost: Record<string, number>;
  restoreAmount?: number;
  note?: string;
  /** Optional external debit hook for specialized stocks (e.g. wool/dyes in modularCraft). */
  debitExtraMaterial?: (key: string, amount: number, dryRun: boolean) => boolean;
}

export interface ItemProvenanceTrace {
  itemId: string;
  name: string;
  category: TrackedItemCategory;
  quality: ItemQuality;
  heirloomTier: HeirloomTier;
  renownScore: number;
  makerSummary: string;
  materialsSummary: string;
  currentCustody: string;
  generationsCount: number;
  notableUsesCount: number;
  repairsCount: number;
  bondSummary?: string;
  timeline: string[];
}

const VALID_CATEGORIES = new Set<TrackedItemCategory>(['weapon', 'armor', 'tool', 'garment']);
const VALID_QUALITIES = new Set<ItemQuality>(['rough', 'standard', 'fine', 'superior', 'masterwork']);
const VALID_RIM_QUALITIES = new Set<RimQualityTier>(RIM_QUALITY_TIERS);
const VALID_USE_KINDS = new Set<NotableUseKind>([
  'raid_defended',
  'life_saved',
  'masterwork_build',
  'hunt_felled',
  'expedition_survived',
  'winter_endured',
]);
const VALID_ACQUISITIONS = new Set<OwnershipAcquisition>([
  'crafted',
  'equipped',
  'gifted',
  'inherited',
  'reassigned',
]);
const RESOURCE_KEYS = new Set<ResourceType>([
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'medicine',
  'silver',
]);

const MAX_NOTABLE_USES = 24;
const MAX_REPAIRS = 20;
const MAX_OWNER_HISTORY = 24;
const MAX_PERSISTED_ITEMS = 48;

const QUALITY_RENOWN: Record<ItemQuality, number> = {
  rough: 0,
  standard: 2,
  fine: 5,
  superior: 9,
  masterwork: 15,
};

const RIM_QUALITY_RENOWN_BONUS: Record<RimQualityTier, number> = {
  awful: 0,
  poor: 0,
  normal: 0,
  good: 1,
  excellent: 3,
  masterwork: 5,
  legendary: 12,
};

const USE_RENOWN: Record<NotableUseKind, number> = {
  raid_defended: 8,
  life_saved: 10,
  masterwork_build: 7,
  hunt_felled: 4,
  expedition_survived: 6,
  winter_endured: 5,
};

const stateItemLineages = new WeakMap<GameState, ItemLineageLedger>();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function rimQualityToLegacy(tier: RimQualityTier): ItemQuality {
  return RIM_QUALITY_STATS[tier].legacy;
}

export function legacyToRimQuality(q: ItemQuality): RimQualityTier {
  switch (q) {
    case 'rough':
      return 'poor';
    case 'standard':
      return 'normal';
    case 'fine':
      return 'good';
    case 'superior':
      return 'excellent';
    case 'masterwork':
      return 'masterwork';
  }
}

export interface QualityRollInput {
  skill: number;
  roomBonus?: number;
  toolBonus?: number;
  darknessPenalty?: number;
  injuryPenalty?: number;
  mood?: number;
  rest?: number;
  inspired?: boolean;
  manualFloor?: number;
  /** Deterministic 0..1 roll for variance (defaults to 0.5 center). */
  roll?: number;
}

export interface QualityRollResult {
  qualityTier: RimQualityTier;
  legacyQuality: ItemQuality;
  inspired: boolean;
  tierIndex: number;
  accuracyBonus: number;
  damageMult: number;
  valueMult: number;
  durabilityMult: number;
}

/**
 * RimWorld-style 7-tier quality distribution (Awful -> Legendary) driven by
 * crafter skill, room synergy, CDDA tool quality, lighting/injury modifiers,
 * Expert Manual floor, and Inspired Creativity (+2 tiers).
 */
export function rollRimQualityTier(input: QualityRollInput): QualityRollResult {
  const skill = clamp(Number.isFinite(input.skill) ? input.skill : 0, 0, 20);
  const moodTerm = input.mood === undefined ? 0 : input.mood >= 78 ? 0.5 : input.mood < 35 ? -0.75 : 0;
  const restTerm = input.rest === undefined ? 0 : input.rest >= 65 ? 0.25 : input.rest < 30 ? -0.6 : 0;
  const roomTerm = clamp(input.roomBonus ?? 0, -1, 1.2);
  const toolTerm = clamp((input.toolBonus ?? 0) / 10, -0.5, 1.2);
  const darkTerm = Math.max(0, input.darknessPenalty ?? 0);
  const injuryTerm = Math.max(0, input.injuryPenalty ?? 0);
  const roll = clamp(input.roll ?? 0.5, 0, 1);
  const variance = (roll - 0.5) * 1.4; // -0.7..+0.7 tier spread

  // Skill 0->~1.2 (Poor), 5->~2.3 (Normal), 10->~3.4 (Good), 15->~4.4 (Excellent), 20->~5.3 (Masterwork)
  const baseIdx = 1.15 + skill * 0.21 + moodTerm + restTerm + roomTerm + toolTerm - darkTerm - injuryTerm + variance;
  const manualFloor = clamp(Math.floor(input.manualFloor ?? 0), 0, 3);
  const inspired = Boolean(input.inspired);
  let idx = Math.round(baseIdx);
  if (manualFloor > 0 && idx < 2 + manualFloor) {
    idx = Math.max(idx, 2 + manualFloor);
  }
  if (inspired) {
    idx += 2;
  }
  // Legendary requires either Inspiration or extreme mastery (skill >= 14 with great conditions).
  const maxAllowed = inspired || (skill >= 14 && baseIdx >= 5.5) ? 6 : 5;
  idx = clamp(idx, 0, maxAllowed);
  const qualityTier = RIM_QUALITY_TIERS[idx];
  const stats = RIM_QUALITY_STATS[qualityTier];
  return {
    qualityTier,
    legacyQuality: stats.legacy,
    inspired,
    tierIndex: idx,
    accuracyBonus: stats.accuracyBonus,
    damageMult: stats.damageMult,
    valueMult: stats.valueMult,
    durabilityMult: stats.durabilityMult,
  };
}

function cleanMaterials(raw: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && k.length > 0 && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[k] = Math.floor(v);
    }
  }
  return out;
}

export function createItemLineageLedger(): ItemLineageLedger {
  return {
    version: 1,
    serial: 0,
    items: [],
  };
}

function compactItemEntries(ledger: ItemLineageLedger): CompactItemLineageSnapshot {
  const items =
    ledger.items.length > MAX_PERSISTED_ITEMS
      ? ledger.items.slice(-MAX_PERSISTED_ITEMS)
      : ledger.items;
  return {
    v: 1,
    s: ledger.serial,
    it: items.map((item) => ({
      id: item.id,
      c: item.category,
      bk: item.baseKind,
      n: item.name,
      ...(item.blueprintId ? { bp: item.blueprintId } : {}),
      mId: item.makerId,
      mNm: item.makerName,
      d: item.craftedDay,
      q: item.quality,
      ...(item.qualityTier ? { qt: item.qualityTier } : {}),
      ...(item.makersMark ? { mm: item.makersMark } : {}),
      ...(item.inspired ? { ins: 1 } : {}),
      ...(item.materialOrigin ? { mo: item.materialOrigin } : {}),
      ...(item.killCount ? { kc: item.killCount } : {}),
      ...(item.repairScars ? { rs: item.repairScars } : {}),
      ...(item.weaponOrderId ? { wo: item.weaponOrderId } : {}),
      mat: item.materialsUsed,
      ...(item.components?.length ? { cmp: item.components } : {}),
      ...(item.dye ? { dye: item.dye } : {}),
      ...(item.tintHex ? { hex: item.tintHex } : {}),
      hp: item.condition,
      mhp: item.maxCondition,
      cus: item.custody,
      ...(item.notableUses.length ? { uses: item.notableUses } : {}),
      ...(item.repairs.length ? { rep: item.repairs } : {}),
      ...(item.ownerHistory.length ? { own: item.ownerHistory } : {}),
      ...(item.recipientBond ? { bond: item.recipientBond } : {}),
    })),
  };
}

function syncItemLineageToState(state: GameState, ledger: ItemLineageLedger): void {
  if (ledger.items.length === 0) {
    if (state.itemLineage) delete state.itemLineage;
    return;
  }
  state.itemLineage = compactItemEntries(ledger);
}

export function getItemLineageLedger(state: GameState): ItemLineageLedger {
  let ledger = stateItemLineages.get(state);
  if (!ledger) {
    ledger = state.itemLineage ? deserializeItemLineage(state.itemLineage) : createItemLineageLedger();
    stateItemLineages.set(state, ledger);
  }
  return ledger;
}

export function computeItemRenown(item: TrackedItem): { renownScore: number; heirloomTier: HeirloomTier } {
  let score = QUALITY_RENOWN[item.quality] ?? 0;
  if (item.qualityTier) {
    score += RIM_QUALITY_RENOWN_BONUS[item.qualityTier] ?? 0;
  }
  if (item.killCount && item.killCount > 0) {
    score += Math.min(18, item.killCount * 3);
  }
  for (const use of item.notableUses) {
    score += USE_RENOWN[use.kind] ?? 3;
  }
  const uniqueOwners = new Set(item.ownerHistory.map((o) => o.ownerId)).size;
  if (uniqueOwners > 1) {
    score += (uniqueOwners - 1) * 4;
  }
  if (item.ownerHistory.some((o) => o.acquisition === 'inherited')) {
    score += 8;
  } else if (item.recipientBond) {
    score += 4;
  }
  if (item.repairs.length >= 2) {
    score += Math.min(6, item.repairs.length * 2);
  }

  const heirloomTier: HeirloomTier =
    score >= 35 ? 'legendary' : score >= 20 ? 'heirloom' : score >= 10 ? 'storied' : 'ordinary';
  return { renownScore: score, heirloomTier };
}

function refreshRenown(item: TrackedItem): void {
  const { renownScore, heirloomTier } = computeItemRenown(item);
  item.renownScore = renownScore;
  item.heirloomTier = heirloomTier;
}

export function getTrackedItem(state: GameState, itemId: string): TrackedItem | undefined {
  return getItemLineageLedger(state).items.find((i) => i.id === itemId);
}

export function listTrackedItems(
  state: GameState,
  filter?: { category?: TrackedItemCategory; holderId?: string; location?: ItemCustody['location'] }
): TrackedItem[] {
  const items = getItemLineageLedger(state).items;
  return items.filter((item) => {
    if (filter?.category && item.category !== filter.category) return false;
    if (filter?.location && item.custody.location !== filter.location) return false;
    if (filter?.holderId) {
      if (item.custody.location !== 'equipped' || item.custody.holderId !== filter.holderId) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Register a newly crafted physical item into the single-custody lineage ledger.
 */
export function registerCraftedItem(
  state: GameState,
  input: RegisterCraftedItemInput
): TrackedItem {
  const ledger = getItemLineageLedger(state);
  const serial = ++ledger.serial;
  const id = input.id && !ledger.items.some((i) => i.id === input.id) ? input.id : `itm-${serial}`;
  const craftedDay = Math.max(1, Math.floor(input.craftedDay ?? state.day));
  const maxCondition = Math.max(20, Math.round(input.maxCondition ?? 100));

  const item: TrackedItem = {
    id,
    category: input.category,
    baseKind: input.baseKind,
    name: input.name.trim() || input.baseKind,
    ...(input.blueprintId ? { blueprintId: input.blueprintId } : {}),
    makerId: input.makerId,
    makerName: input.makerName,
    craftedDay,
    quality: input.quality,
    ...(input.qualityTier ? { qualityTier: input.qualityTier } : {}),
    ...(input.makersMark ? { makersMark: input.makersMark } : {}),
    ...(input.inspired ? { inspired: true } : {}),
    ...(input.materialOrigin ? { materialOrigin: input.materialOrigin } : {}),
    ...(input.weaponOrderId !== undefined ? { weaponOrderId: input.weaponOrderId } : {}),
    materialsUsed: cleanMaterials(input.materialsUsed),
    ...(input.components?.length ? { components: input.components.map((c) => ({ ...c })) } : {}),
    ...(input.dye ? { dye: input.dye } : {}),
    ...(input.tintHex ? { tintHex: input.tintHex } : {}),
    condition: maxCondition,
    maxCondition,
    custody: { location: 'colony_storage' },
    notableUses: [],
    repairs: [],
    ownerHistory: [],
    renownScore: 0,
    heirloomTier: 'ordinary',
  };

  if (input.initialHolder && !input.initialHolder.dead) {
    item.custody = {
      location: 'equipped',
      holderId: input.initialHolder.id,
      holderName: input.initialHolder.name,
      sinceDay: craftedDay,
    };
    const isCraftedGift =
      Boolean(input.craftedFor && input.craftedFor.id === input.initialHolder.id && input.makerId !== input.initialHolder.id);
    item.ownerHistory.push({
      ownerId: input.initialHolder.id,
      ownerName: input.initialHolder.name,
      fromDay: craftedDay,
      acquisition: isCraftedGift ? 'gifted' : 'crafted',
      ...(isCraftedGift ? { fromOwnerId: input.makerId, fromOwnerName: input.makerName, reason: 'Crafted as personal gift' } : {}),
    });
    if (isCraftedGift) {
      item.recipientBond = {
        giverId: input.makerId,
        giverName: input.makerName,
        recipientId: input.initialHolder.id,
        recipientName: input.initialHolder.name,
        kind: 'crafted_gift',
        day: craftedDay,
        bondStrength: input.quality === 'masterwork' ? 7 : input.quality === 'superior' ? 5 : 4,
        moodBonus: input.quality === 'masterwork' ? 4 : 2,
        memorySummary: `${input.makerName} crafted ${item.name} specifically for ${input.initialHolder.name} on Day ${craftedDay}.`,
      };
    }
  } else if (input.craftedFor && input.craftedFor.id !== input.makerId && !input.craftedFor.dead) {
    item.recipientBond = {
      giverId: input.makerId,
      giverName: input.makerName,
      recipientId: input.craftedFor.id,
      recipientName: input.craftedFor.name,
      kind: 'crafted_gift',
      day: craftedDay,
      bondStrength: input.quality === 'masterwork' ? 6 : 3,
      moodBonus: input.quality === 'masterwork' ? 4 : 2,
      memorySummary: `${input.makerName} made ${item.name} for ${input.craftedFor.name} on Day ${craftedDay}.`,
    };
  }

  refreshRenown(item);
  ledger.items.push(item);
  syncItemLineageToState(state, ledger);
  return item;
}

function closeOpenOwnerRecord(item: TrackedItem, day: number): void {
  const last = item.ownerHistory[item.ownerHistory.length - 1];
  if (last && last.toDay === undefined) {
    last.toDay = Math.max(last.fromDay, Math.floor(day));
  }
}

/**
 * Equip a stored item onto a living colonist. Rejects items already equipped by another
 * holder (enforcing single custody — use `transferTrackedItem` for explicit handoffs).
 */
export function equipTrackedItem(
  state: GameState,
  itemId: string,
  pawn: Pawn,
  day = state.day
): { ok: boolean; reason?: string; item?: TrackedItem } {
  if (pawn.dead || pawn.faction !== 'colony') {
    return { ok: false, reason: 'Recipient must be a living colonist.' };
  }
  const item = getTrackedItem(state, itemId);
  if (!item) return { ok: false, reason: 'Item not found.' };
  if (item.custody.location === 'equipped') {
    if (item.custody.holderId === pawn.id) {
      return { ok: true, item };
    }
    return {
      ok: false,
      reason: `Item is already equipped by ${item.custody.holderName}; transfer or unequip first.`,
    };
  }
  if (item.custody.location !== 'colony_storage') {
    return { ok: false, reason: `Item is unavailable (${item.custody.location}).` };
  }

  const effectiveDay = Math.max(1, Math.floor(day));
  item.custody = {
    location: 'equipped',
    holderId: pawn.id,
    holderName: pawn.name,
    sinceDay: effectiveDay,
  };
  item.ownerHistory.push({
    ownerId: pawn.id,
    ownerName: pawn.name,
    fromDay: effectiveDay,
    acquisition: item.ownerHistory.length === 0 && item.makerId === pawn.id ? 'crafted' : 'equipped',
  });
  if (item.ownerHistory.length > MAX_OWNER_HISTORY) {
    item.ownerHistory.splice(0, item.ownerHistory.length - MAX_OWNER_HISTORY);
  }
  refreshRenown(item);
  syncItemLineageToState(state, getItemLineageLedger(state));
  return { ok: true, item };
}

/**
 * Return an equipped item to colony storage without losing its provenance history.
 */
export function unequipTrackedItem(
  state: GameState,
  itemId: string,
  day = state.day
): { ok: boolean; reason?: string; item?: TrackedItem } {
  const item = getTrackedItem(state, itemId);
  if (!item) return { ok: false, reason: 'Item not found.' };
  if (item.custody.location !== 'equipped') {
    return { ok: false, reason: 'Item is not currently equipped.' };
  }
  closeOpenOwnerRecord(item, day);
  item.custody = { location: 'colony_storage' };
  syncItemLineageToState(state, getItemLineageLedger(state));
  return { ok: true, item };
}

/**
 * Apply wear/damage to an item's condition (clamped cleanly to 0..maxCondition).
 */
export function wearTrackedItem(
  state: GameState,
  itemId: string,
  damage: number
): { ok: boolean; condition?: number; broken?: boolean } {
  const item = getTrackedItem(state, itemId);
  if (!item || !Number.isFinite(damage) || damage < 0) return { ok: false };
  item.condition = Number(clamp(item.condition - damage, 0, item.maxCondition).toFixed(2));
  syncItemLineageToState(state, getItemLineageLedger(state));
  return { ok: true, condition: item.condition, broken: item.condition <= 0 };
}

/**
 * Record a notable deed (raid defended, life saved, masterwork build, etc.) on a tracked item.
 */
export function recordNotableUse(
  state: GameState,
  itemId: string,
  input: {
    kind: NotableUseKind;
    actor: Pick<Pawn, 'id' | 'name'>;
    summary: string;
    day?: number;
    impactValue?: number;
    wearAmount?: number;
  }
): { ok: boolean; item?: TrackedItem; reason?: string } {
  const item = getTrackedItem(state, itemId);
  if (!item) return { ok: false, reason: 'Item not found.' };
  if (item.custody.location === 'lost' || item.custody.location === 'salvaged') {
    return { ok: false, reason: 'Cannot record notable use on lost or salvaged item.' };
  }
  const useDay = Math.max(1, Math.floor(input.day ?? state.day));
  item.notableUses.push({
    kind: input.kind,
    day: useDay,
    actorId: input.actor.id,
    actorName: input.actor.name,
    summary: input.summary.trim() || input.kind,
    ...(input.impactValue !== undefined ? { impactValue: input.impactValue } : {}),
  });
  if (item.notableUses.length > MAX_NOTABLE_USES) {
    item.notableUses.splice(0, item.notableUses.length - MAX_NOTABLE_USES);
  }
  if (input.wearAmount && input.wearAmount > 0) {
    item.condition = Number(clamp(item.condition - input.wearAmount, 0, item.maxCondition).toFixed(2));
  }
  refreshRenown(item);
  syncItemLineageToState(state, getItemLineageLedger(state));
  return { ok: true, item };
}

function stockAvailableForKey(state: GameState, key: string): number {
  if (RESOURCE_KEYS.has(key as ResourceType)) {
    const val = state.resources[key as ResourceType];
    return Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
  }
  if (key === 'cloth') return Math.max(0, Math.floor(state.wardrobe?.cloth ?? 0));
  if (key === 'fiber') return Math.max(0, Math.floor(state.wardrobe?.fiber ?? 0));
  return -1;
}

function debitStockForKey(state: GameState, key: string, amount: number): boolean {
  if (RESOURCE_KEYS.has(key as ResourceType)) {
    const rk = key as ResourceType;
    const avail = stockAvailableForKey(state, key);
    if (avail < amount) return false;
    state.resources[rk] = avail - amount;
    return true;
  }
  if (key === 'cloth') {
    if (!state.wardrobe || state.wardrobe.cloth < amount) return false;
    state.wardrobe.cloth -= amount;
    return true;
  }
  if (key === 'fiber') {
    if (!state.wardrobe || state.wardrobe.fiber < amount) return false;
    state.wardrobe.fiber -= amount;
    return true;
  }
  return false;
}

/**
 * Repair a tracked item with strict all-or-nothing material accounting.
 * Zero stock -> fails cleanly with zero mutation to condition or resources.
 */
export function repairTrackedItem(
  state: GameState,
  itemId: string,
  repairer: Pawn,
  options: RepairItemOptions
): { ok: boolean; item?: TrackedItem; repair?: RepairRecord; reason?: string } {
  if (repairer.dead || repairer.downed || repairer.faction !== 'colony') {
    return { ok: false, reason: 'Repairer is unavailable.' };
  }
  const item = getTrackedItem(state, itemId);
  if (!item) return { ok: false, reason: 'Item not found.' };
  if (item.custody.location === 'lost' || item.custody.location === 'salvaged') {
    return { ok: false, reason: 'Cannot repair a lost or salvaged item.' };
  }
  if (item.condition >= item.maxCondition) {
    return { ok: false, reason: 'Item is already at full condition.' };
  }

  const cost = cleanMaterials(options.materialsCost);
  const entries = Object.entries(cost);
  if (entries.length === 0) {
    return { ok: false, reason: 'Repair requires real materials.' };
  }

  // Dry-run validation across all required stocks BEFORE any debit.
  for (const [key, amount] of entries) {
    const builtInAvail = stockAvailableForKey(state, key);
    if (builtInAvail >= 0) {
      if (builtInAvail < amount) {
        return { ok: false, reason: `Insufficient ${key} for repair (need ${amount}, have ${builtInAvail}).` };
      }
    } else if (options.debitExtraMaterial) {
      if (!options.debitExtraMaterial(key, amount, true)) {
        return { ok: false, reason: `Insufficient ${key} for repair (need ${amount}).` };
      }
    } else {
      return { ok: false, reason: `Unsupported repair material ${key}.` };
    }
  }

  // Commit atomic debits.
  for (const [key, amount] of entries) {
    const builtInAvail = stockAvailableForKey(state, key);
    if (builtInAvail >= 0) {
      debitStockForKey(state, key, amount);
    } else {
      options.debitExtraMaterial!(key, amount, false);
    }
  }

  const conditionBefore = item.condition;
  const restore =
    options.restoreAmount !== undefined
      ? Math.max(1, options.restoreAmount)
      : item.maxCondition - conditionBefore;
  const conditionAfter = Number(clamp(conditionBefore + restore, 0, item.maxCondition).toFixed(2));
  item.condition = conditionAfter;

  const repair: RepairRecord = {
    day: Math.max(1, Math.floor(state.day)),
    repairerId: repairer.id,
    repairerName: repairer.name,
    conditionBefore,
    conditionAfter,
    materialsSpent: cost,
    ...(options.note ? { note: options.note } : {}),
  };
  item.repairs.push(repair);
  item.repairScars = (item.repairScars ?? 0) + 1;
  if (item.repairs.length > MAX_REPAIRS) {
    item.repairs.splice(0, item.repairs.length - MAX_REPAIRS);
  }
  refreshRenown(item);
  syncItemLineageToState(state, getItemLineageLedger(state));
  return { ok: true, item, repair };
}

function upsertLineageThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  now: number
): void {
  const next: Thought = {
    id,
    label,
    moodDelta,
    expiresAt: now + SECONDS_PER_DAY * 2,
  };
  const existing = pawn.thoughts.find((t) => t.id === id);
  if (existing) Object.assign(existing, next);
  else pawn.thoughts.push(next);
}

/**
 * Transfer custody of a unique item from one colonist (living or fallen for inheritance)
 * to a living recipient. Preserves full ownerHistory and establishes `recipientBond`
 * when gifted or inherited. Never duplicates the item.
 */
export function transferTrackedItem(
  state: GameState,
  itemId: string,
  fromPawn: Pick<Pawn, 'id' | 'name' | 'dead'>,
  toPawn: Pawn,
  kind: 'gifted' | 'inherited' | 'reassigned',
  options?: { reason?: string; day?: number; applyThought?: boolean }
): { ok: boolean; item?: TrackedItem; bond?: RecipientBond; reason?: string } {
  if (toPawn.dead || toPawn.faction !== 'colony') {
    return { ok: false, reason: 'Recipient must be a living colonist.' };
  }
  if (fromPawn.id === toPawn.id) {
    return { ok: false, reason: 'Cannot transfer an item to its current owner.' };
  }
  if (kind === 'gifted' && fromPawn.dead) {
    return { ok: false, reason: 'Fallen colonists pass items via inheritance, not gifting.' };
  }
  const item = getTrackedItem(state, itemId);
  if (!item) return { ok: false, reason: 'Item not found.' };
  if (item.custody.location === 'lost' || item.custody.location === 'salvaged') {
    return { ok: false, reason: `Item is unavailable (${item.custody.location}).` };
  }
  if (item.custody.location === 'equipped' && item.custody.holderId !== fromPawn.id) {
    return {
      ok: false,
      reason: `Item is currently held by ${item.custody.holderName}, not ${fromPawn.name}.`,
    };
  }

  const transferDay = Math.max(1, Math.floor(options?.day ?? state.day));
  closeOpenOwnerRecord(item, transferDay);

  item.custody = {
    location: 'equipped',
    holderId: toPawn.id,
    holderName: toPawn.name,
    sinceDay: transferDay,
  };
  item.ownerHistory.push({
    ownerId: toPawn.id,
    ownerName: toPawn.name,
    fromDay: transferDay,
    acquisition: kind,
    fromOwnerId: fromPawn.id,
    fromOwnerName: fromPawn.name,
    ...(options?.reason ? { reason: options.reason } : {}),
  });
  if (item.ownerHistory.length > MAX_OWNER_HISTORY) {
    item.ownerHistory.splice(0, item.ownerHistory.length - MAX_OWNER_HISTORY);
  }

  refreshRenown(item);

  let bond: RecipientBond | undefined;
  if (kind === 'gifted' || kind === 'inherited') {
    const isInherited = kind === 'inherited';
    const makerTie = fromPawn.id === item.makerId ? 1 : 0;
    const renownBonus = item.heirloomTier === 'legendary' ? 4 : item.heirloomTier === 'heirloom' ? 3 : item.heirloomTier === 'storied' ? 2 : 1;
    const bondStrength = clamp((isInherited ? 5 : 3) + renownBonus + makerTie, 1, 10);
    const moodBonus = clamp(Math.round(bondStrength / 2) + (isInherited ? 1 : 0), 2, 6);
    const verb = isInherited ? 'inherited' : 'received as a gift';
    const summary = `${toPawn.name} ${verb} ${item.name} (made by ${item.makerName}) from ${fromPawn.name} on Day ${transferDay}${options?.reason ? ` — ${options.reason}` : ''}.`;
    bond = {
      giverId: fromPawn.id,
      giverName: fromPawn.name,
      recipientId: toPawn.id,
      recipientName: toPawn.name,
      kind,
      day: transferDay,
      bondStrength,
      moodBonus,
      memorySummary: summary,
    };
    item.recipientBond = bond;
    refreshRenown(item);

    if (options?.applyThought ?? true) {
      upsertLineageThought(
        toPawn,
        `heirloom_bond_${item.id}`,
        isInherited ? `Carrying ${fromPawn.name}'s ${item.name}` : `Cherished ${item.name} from ${fromPawn.name}`,
        moodBonus,
        state.gameTime
      );
    }
  }

  syncItemLineageToState(state, getItemLineageLedger(state));
  return { ok: true, item, bond };
}

/**
 * Mark an item as buried in a grave, lost, or salvaged (terminal custody state).
 */
export function archiveTrackedItem(
  state: GameState,
  itemId: string,
  location: 'grave' | 'lost' | 'salvaged',
  note?: string,
  day = state.day
): boolean {
  const item = getTrackedItem(state, itemId);
  if (!item) return false;
  closeOpenOwnerRecord(item, day);
  item.custody = {
    location,
    day: Math.max(1, Math.floor(day)),
    ...(note ? { note } : {}),
  };
  syncItemLineageToState(state, getItemLineageLedger(state));
  return true;
}

/**
 * Record a combat kill or heroic deed directly on a wielded heirloom weapon,
 * growing its kill chronicle, renown score, and heirloom tier.
 */
export function recordWeaponKillDeed(
  state: GameState,
  itemId: string,
  actor: Pick<Pawn, 'id' | 'name'>,
  targetLabel: string,
  day = state.day
): { ok: boolean; item?: TrackedItem; reason?: string } {
  const item = getTrackedItem(state, itemId);
  if (!item) return { ok: false, reason: 'Item not found.' };
  item.killCount = (item.killCount ?? 0) + 1;
  const deedDay = Math.max(1, Math.floor(day));
  return recordNotableUse(state, itemId, {
    kind: 'raid_defended',
    actor,
    summary: `Felled ${targetLabel} on Day ${deedDay}`,
    day: deedDay,
    impactValue: item.killCount,
  });
}

/**
 * When wielding an Excellent+ weapon/armor made by kin, an ally, or oneself,
 * returns the heirloom mood bonus ("Wielding Kin's Masterwork" +4 mood).
 */
export function getKinMasterworkMoodBonus(
  state: GameState,
  pawn: Pawn
): { bonus: number; reason: string; item: TrackedItem } | null {
  if (pawn.dead || pawn.faction !== 'colony') return null;
  const held = listTrackedItems(state, { holderId: pawn.id });
  for (const item of held) {
    if (item.condition <= 0) continue;
    const tier = item.qualityTier ?? legacyToRimQuality(item.quality);
    if (tier !== 'excellent' && tier !== 'masterwork' && tier !== 'legendary') continue;
    const isSelf = item.makerId === pawn.id;
    const rel = state.relationships?.[pawn.id]?.[item.makerId];
    const isKinOrBond =
      !isSelf &&
      (item.recipientBond?.recipientId === pawn.id ||
        Boolean(rel && (rel.opinion >= 20 || rel.status === 'friend' || rel.status === 'lover' || rel.status === 'spouse')) ||
        pawn.origin?.mentorId === item.makerId ||
        pawn.owedLifeTo === item.makerId);
    if (isKinOrBond) {
      return {
        bonus: 4,
        reason: `Wielding Kin's ${RIM_QUALITY_LABELS[tier]} (${item.name} by ${item.makerName})`,
        item,
      };
    }
    if (isSelf && (tier === 'masterwork' || tier === 'legendary')) {
      return {
        bonus: 3,
        reason: `Wielding own ${RIM_QUALITY_LABELS[tier]} (${item.name})`,
        item,
      };
    }
  }
  return null;
}

/**
 * Compute active mood/pride bonus for a colonist carrying storied or bonded items.
 */
export function getPawnHeirloomBonus(
  state: GameState,
  pawnId: string
): { moodBonus: number; bondedItemIds: string[]; storiedItemIds: string[] } {
  const held = listTrackedItems(state, { holderId: pawnId });
  let moodBonus = 0;
  const bondedItemIds: string[] = [];
  const storiedItemIds: string[] = [];

  for (const item of held) {
    if (item.condition <= 0) continue;
    if (item.recipientBond?.recipientId === pawnId) {
      moodBonus += item.recipientBond.moodBonus;
      bondedItemIds.push(item.id);
    } else if (item.heirloomTier !== 'ordinary') {
      const tierBonus =
        item.heirloomTier === 'legendary' ? 4 : item.heirloomTier === 'heirloom' ? 3 : 1;
      moodBonus += tierBonus;
      storiedItemIds.push(item.id);
    }
  }

  return {
    moodBonus: clamp(moodBonus, 0, 10),
    bondedItemIds,
    storiedItemIds,
  };
}

/**
 * Produce a complete human-readable provenance trace from source materials & maker
 * through owners, notable uses, repairs, and heirloom transfers.
 */
export function traceItemProvenance(
  state: GameState,
  itemId: string
): ItemProvenanceTrace | null {
  const item = getTrackedItem(state, itemId);
  if (!item) return null;

  const materialsSummary =
    Object.entries(item.materialsUsed)
      .map(([k, n]) => `${n} ${k}`)
      .join(', ') || 'unspecified';
  const qualityText = item.qualityTier ? RIM_QUALITY_LABELS[item.qualityTier] : item.quality;
  const makerSummary = `Crafted by ${item.makerName} on Day ${item.craftedDay} (${qualityText})`;
  const currentCustody =
    item.custody.location === 'equipped'
      ? `Equipped by ${item.custody.holderName} since Day ${item.custody.sinceDay}`
      : item.custody.location === 'colony_storage'
        ? 'Stored in colony armory/stockpile'
        : `${item.custody.location} on Day ${item.custody.day}${item.custody.note ? ` (${item.custody.note})` : ''}`;

  const timeline: string[] = [
    `D${item.craftedDay} · ${makerSummary} using ${materialsSummary}.`,
  ];
  for (const o of item.ownerHistory) {
    const span = o.toDay !== undefined ? `D${o.fromDay}–D${o.toDay}` : `D${o.fromDay}+`;
    const fromPart = o.fromOwnerName ? ` from ${o.fromOwnerName}` : '';
    timeline.push(`${span} · ${o.ownerName} (${o.acquisition}${fromPart})`);
  }
  for (const u of item.notableUses) {
    timeline.push(`D${u.day} · [${u.kind}] ${u.actorName}: ${u.summary}`);
  }
  for (const r of item.repairs) {
    const spent = Object.entries(r.materialsSpent)
      .map(([k, n]) => `${n} ${k}`)
      .join(', ');
    timeline.push(
      `D${r.day} · Repaired by ${r.repairerName} (${Math.round(r.conditionBefore)}→${Math.round(r.conditionAfter)}) using ${spent}`
    );
  }
  if (item.recipientBond) {
    timeline.push(`D${item.recipientBond.day} · Bond: ${item.recipientBond.memorySummary}`);
  }

  return {
    itemId: item.id,
    name: item.name,
    category: item.category,
    quality: item.quality,
    heirloomTier: item.heirloomTier,
    renownScore: item.renownScore,
    makerSummary,
    materialsSummary,
    currentCustody,
    generationsCount: new Set(item.ownerHistory.map((o) => o.ownerId)).size,
    notableUsesCount: item.notableUses.length,
    repairsCount: item.repairs.length,
    bondSummary: item.recipientBond?.memorySummary,
    timeline,
  };
}

/**
 * Compact JSON serialization safe for save/reload.
 * Omits empty optional arrays/fields while preserving complete provenance history.
 */
export function serializeItemLineage(state: GameState): string {
  const ledger = getItemLineageLedger(state);
  return JSON.stringify(compactItemEntries(ledger));
}

export function deserializeItemLineage(raw: unknown): ItemLineageLedger {
  const empty = createItemLineageLedger();
  if (typeof raw === 'string') {
    try {
      return deserializeItemLineage(JSON.parse(raw));
    } catch {
      return empty;
    }
  }
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as { v?: unknown; s?: unknown; it?: unknown };
  if (obj.v !== 1 || !Array.isArray(obj.it)) return empty;

  const serial =
    typeof obj.s === 'number' && Number.isSafeInteger(obj.s) && obj.s >= 0 ? obj.s : 0;
  const seenIds = new Set<string>();
  const items: TrackedItem[] = [];

  for (const entry of obj.it) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const id = typeof e.id === 'string' && e.id.length > 0 ? e.id : '';
    const category = e.c as TrackedItemCategory;
    const quality = e.q as ItemQuality;
    if (!id || seenIds.has(id) || !VALID_CATEGORIES.has(category) || !VALID_QUALITIES.has(quality)) {
      continue;
    }
    seenIds.add(id);

    const maxCondition = Math.max(20, Math.round(Number(e.mhp ?? 100)));
    const condition = Number(clamp(Number(e.hp ?? maxCondition), 0, maxCondition).toFixed(2));
    const cusRaw = e.cus as Partial<ItemCustody> | undefined;
    let custody: ItemCustody = { location: 'colony_storage' };
    if (cusRaw?.location === 'equipped') {
      const eq = cusRaw as { holderId?: unknown; holderName?: unknown; sinceDay?: unknown };
      if (typeof eq.holderId === 'string' && eq.holderId.length > 0) {
        custody = {
          location: 'equipped',
          holderId: eq.holderId,
          holderName: String(eq.holderName ?? 'Colonist'),
          sinceDay: Math.max(1, Math.floor(Number(eq.sinceDay ?? 1))),
        };
      }
    } else if (
      cusRaw?.location === 'grave' ||
      cusRaw?.location === 'lost' ||
      cusRaw?.location === 'salvaged'
    ) {
      const term = cusRaw as { location: 'grave' | 'lost' | 'salvaged'; day?: unknown; note?: unknown };
      custody = {
        location: term.location,
        day: Math.max(1, Math.floor(Number(term.day ?? 1))),
        ...(typeof term.note === 'string' && term.note ? { note: term.note } : {}),
      };
    }

    const notableUses: NotableUseRecord[] = Array.isArray(e.uses)
      ? e.uses
          .filter((u): u is NotableUseRecord => Boolean(u && typeof u === 'object' && VALID_USE_KINDS.has((u as NotableUseRecord).kind)))
          .slice(-MAX_NOTABLE_USES)
          .map((u) => ({
            kind: u.kind,
            day: Math.max(1, Math.floor(Number(u.day ?? 1))),
            actorId: String(u.actorId ?? ''),
            actorName: String(u.actorName ?? 'Unknown'),
            summary: String(u.summary ?? ''),
            ...(typeof u.impactValue === 'number' && Number.isFinite(u.impactValue)
              ? { impactValue: u.impactValue }
              : {}),
          }))
      : [];

    const repairs: RepairRecord[] = Array.isArray(e.rep)
      ? e.rep
          .filter((r): r is RepairRecord => Boolean(r && typeof r === 'object'))
          .slice(-MAX_REPAIRS)
          .map((r) => ({
            day: Math.max(1, Math.floor(Number(r.day ?? 1))),
            repairerId: String(r.repairerId ?? ''),
            repairerName: String(r.repairerName ?? 'Unknown'),
            conditionBefore: clamp(Number(r.conditionBefore ?? 0), 0, maxCondition),
            conditionAfter: clamp(Number(r.conditionAfter ?? maxCondition), 0, maxCondition),
            materialsSpent: cleanMaterials(r.materialsSpent),
            ...(typeof r.note === 'string' && r.note ? { note: r.note } : {}),
          }))
      : [];

    const ownerHistory: OwnerHistoryRecord[] = Array.isArray(e.own)
      ? e.own
          .filter((o): o is OwnerHistoryRecord => Boolean(o && typeof o === 'object' && VALID_ACQUISITIONS.has((o as OwnerHistoryRecord).acquisition)))
          .slice(-MAX_OWNER_HISTORY)
          .map((o) => ({
            ownerId: String(o.ownerId ?? ''),
            ownerName: String(o.ownerName ?? 'Unknown'),
            fromDay: Math.max(1, Math.floor(Number(o.fromDay ?? 1))),
            ...(typeof o.toDay === 'number' && Number.isFinite(o.toDay)
              ? { toDay: Math.max(1, Math.floor(o.toDay)) }
              : {}),
            acquisition: o.acquisition,
            ...(typeof o.fromOwnerId === 'string' && o.fromOwnerId ? { fromOwnerId: o.fromOwnerId } : {}),
            ...(typeof o.fromOwnerName === 'string' && o.fromOwnerName
              ? { fromOwnerName: o.fromOwnerName }
              : {}),
            ...(typeof o.reason === 'string' && o.reason ? { reason: o.reason } : {}),
          }))
      : [];

    const bondRaw = e.bond as Partial<RecipientBond> | undefined;
    let recipientBond: RecipientBond | undefined;
    if (
      bondRaw &&
      typeof bondRaw === 'object' &&
      typeof bondRaw.giverId === 'string' &&
      typeof bondRaw.recipientId === 'string' &&
      (bondRaw.kind === 'crafted_gift' || bondRaw.kind === 'gifted' || bondRaw.kind === 'inherited')
    ) {
      recipientBond = {
        giverId: bondRaw.giverId,
        giverName: String(bondRaw.giverName ?? 'Unknown'),
        recipientId: bondRaw.recipientId,
        recipientName: String(bondRaw.recipientName ?? 'Unknown'),
        kind: bondRaw.kind,
        day: Math.max(1, Math.floor(Number(bondRaw.day ?? 1))),
        bondStrength: clamp(Math.round(Number(bondRaw.bondStrength ?? 3)), 1, 10),
        moodBonus: clamp(Math.round(Number(bondRaw.moodBonus ?? 2)), 1, 6),
        memorySummary: String(bondRaw.memorySummary ?? ''),
      };
    }

    const components = Array.isArray(e.cmp)
      ? e.cmp
          .filter((c): c is ItemComponentSnapshot => Boolean(c && typeof c === 'object' && typeof (c as ItemComponentSnapshot).partId === 'string'))
          .map((c) => ({ slot: String(c.slot), partId: String(c.partId), label: String(c.label) }))
      : undefined;

    const qt = typeof e.qt === 'string' && VALID_RIM_QUALITIES.has(e.qt as RimQualityTier)
      ? (e.qt as RimQualityTier)
      : undefined;

    const item: TrackedItem = {
      id,
      category,
      baseKind: String(e.bk ?? category),
      name: String(e.n ?? e.bk ?? id),
      ...(typeof e.bp === 'string' && e.bp ? { blueprintId: e.bp } : {}),
      makerId: String(e.mId ?? ''),
      makerName: String(e.mNm ?? 'Unknown'),
      craftedDay: Math.max(1, Math.floor(Number(e.d ?? 1))),
      quality,
      ...(qt ? { qualityTier: qt } : {}),
      ...(typeof e.mm === 'string' && e.mm ? { makersMark: e.mm } : {}),
      ...(e.ins ? { inspired: true } : {}),
      ...(typeof e.mo === 'string' && e.mo ? { materialOrigin: e.mo } : {}),
      ...(typeof e.kc === 'number' && Number.isFinite(e.kc) && e.kc > 0 ? { killCount: Math.floor(e.kc) } : {}),
      ...(typeof e.rs === 'number' && Number.isFinite(e.rs) && e.rs > 0 ? { repairScars: Math.floor(e.rs) } : {}),
      ...(typeof e.wo === 'number' && Number.isSafeInteger(e.wo) && e.wo > 0 ? { weaponOrderId: e.wo } : {}),
      materialsUsed: cleanMaterials(e.mat as Record<string, number> | undefined),
      ...(components?.length ? { components } : {}),
      ...(typeof e.dye === 'string' && e.dye ? { dye: e.dye } : {}),
      ...(typeof e.hex === 'string' && e.hex ? { tintHex: e.hex } : {}),
      condition,
      maxCondition,
      custody,
      notableUses,
      repairs,
      ownerHistory,
      ...(recipientBond ? { recipientBond } : {}),
      renownScore: 0,
      heirloomTier: 'ordinary',
    };
    refreshRenown(item);
    items.push(item);
  }

  return {
    version: 1,
    serial: Math.max(serial, items.length),
    items,
  };
}

export function restoreItemLineage(state: GameState, raw: unknown): ItemLineageLedger {
  const restored = deserializeItemLineage(raw);
  stateItemLineages.set(state, restored);
  syncItemLineageToState(state, restored);
  return restored;
}
