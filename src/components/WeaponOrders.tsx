import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Hammer,
  Layers,
  Lock,
  Minus,
  Pencil,
  Plus,
  Recycle,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import type { GameState, Pawn, WeaponType } from '../game/types';
import { WEAPONS } from '../game/constants';
import { isAtCamp } from '../game/character/journey';
import {
  benchSeconds,
  benchStatus,
  cancelWeaponOrder,
  ORDER_LIMIT,
  orderBlock,
  fitsFor,
  fitLabel,
  price,
  queueWeapon,
  recipes,
  salvageRaiderWeapon,
  weaponQueue,
} from '../game/ai/weaponOrders';
import {
  archiveTrackedItem,
  getTrackedItem,
  legacyToRimQuality,
  listTrackedItems,
  restoreItemLineage,
  RIM_QUALITY_LABELS,
  RIM_QUALITY_STATS,
  RIM_QUALITY_TIERS,
  serializeItemLineage,
  type ItemComponentSnapshot,
  type RimQualityTier,
  type TrackedItem,
} from '../game/production/itemLineage';
import {
  applyTuningToResolved,
  buildWeaponModularComponents,
  listModularBlueprints,
  listUnlockedSalvageParts,
  MODULAR_COMPONENTS,
  resolveModularDesign,
  type ModularTuningSliders,
  type ResolvedModularDesign,
  type SavedModularBlueprint,
} from '../game/production/modularCraft';
import {
  normalizeUnlockedTechs,
  type DeepTechId,
} from '../game/systems/deepTechTree';
import {
  ARMOR_CATALOG,
  ARMOR_IDS,
  canCraftEquipment,
  createInitialArmoryState,
  deserializeArmoryState,
  EQUIPMENT_CATALOG,
  getCraftCostSilver,
  getEffectiveArmorStats,
  getEffectiveWeaponStats,
  getShieldBeltMaxEnergy,
  getShieldBeltRechargePerTick,
  isEquipmentId,
  QUALITY_SPECS,
  QUALITY_TIERS,
  serializeArmoryState,
  SHIELD_BELT_SPEC,
  startCraftingOrder,
  WEAPON_CATALOG,
  WEAPON_IDS,
  type ArmorId,
  type ArmorLayer,
  type ArmorSpec,
  type BodyPart,
  type ColonyArmoryState,
  type CompactArmorySave,
  type CraftCost,
  type CraftMaterialType,
  type EquipmentId,
  type QualityTier,
  type ResourceBag,
  type WeaponId,
  type WorkbenchTier,
} from '../game/systems/rimworldWeaponsArmor';

export interface WeaponAutoSupplyState {
  quotas: Partial<Record<WeaponType, { target: number; fitted?: boolean }>>;
  boostedOrderId?: number;
  heirloomTuning?: Record<string, ModularTuningSliders>;
}

declare module '../game/types' {
  interface GameState {
    weaponAutoSupply?: WeaponAutoSupplyState;
  }
}

export const WEAPON_QUOTA_MAX = 10;
export const HEIRLOOM_NAME_MIN = 2;
export const HEIRLOOM_NAME_MAX = 36;
const TUNING_STEP = 0.25;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundSlider(v: number): number {
  const clamped = clamp(Number.isFinite(v) ? v : 0, -1, 1);
  return Math.round(clamped * 100) / 100;
}

function ensureWeaponAutoSupply(state: GameState): WeaponAutoSupplyState {
  if (!state.weaponAutoSupply || typeof state.weaponAutoSupply !== 'object') {
    state.weaponAutoSupply = { quotas: {} };
  }
  if (!state.weaponAutoSupply.quotas || typeof state.weaponAutoSupply.quotas !== 'object') {
    state.weaponAutoSupply.quotas = {};
  }
  return state.weaponAutoSupply;
}

function persistItemLineage(state: GameState): void {
  const serialized = serializeItemLineage(state);
  restoreItemLineage(state, JSON.parse(serialized));
}

function isWeaponKind(raw: string): raw is WeaponType {
  return raw in WEAPONS;
}

export function getWeaponQuota(state: GameState, weapon: WeaponType): number {
  const raw = state.weaponAutoSupply?.quotas?.[weapon]?.target;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(WEAPON_QUOTA_MAX, Math.floor(raw));
}

export function setWeaponQuota(
  state: GameState,
  weapon: WeaponType,
  target: number,
  fitted = false
): { target: number; queued: number } {
  const clamped = Number.isFinite(target) ? Math.max(0, Math.min(WEAPON_QUOTA_MAX, Math.floor(target))) : 0;
  const prefs = ensureWeaponAutoSupply(state);
  if (clamped <= 0) {
    delete prefs.quotas[weapon];
    return { target: 0, queued: 0 };
  }
  prefs.quotas[weapon] = { target: clamped, fitted };
  const stored = state.weaponStash?.[weapon] ?? 0;
  const alreadyQueued = weaponQueue(state).filter((o) => o.weapon === weapon).length;
  let missing = Math.max(0, clamped - (stored + alreadyQueued));
  let queued = 0;
  while (missing > 0 && !orderBlock(state, weapon)) {
    if (!queueWeapon(state, weapon, fitted)) break;
    queued++;
    missing--;
  }
  return { target: clamped, queued };
}

export function boostWeaponOrder(
  state: GameState,
  orderId: number
): { ok: boolean; boostedId?: number; movedToFront: boolean } {
  const queue = weaponQueue(state);
  const idx = queue.findIndex((o) => o.id === orderId);
  if (idx < 0 || !state.weaponOrders) return { ok: false, movedToFront: false };
  const prefs = ensureWeaponAutoSupply(state);
  const wakeBuilders = () => {
    for (const p of state.pawns) {
      if (p.faction === 'colony' && !p.dead && !p.downed && p.job.type === 'idle' && p.roles.builder) {
        p.idleWaitUntil = 0;
      }
    }
  };

  if (idx === 0) {
    const nextBoost = prefs.boostedOrderId === orderId ? undefined : orderId;
    prefs.boostedOrderId = nextBoost;
    if (nextBoost !== undefined) wakeBuilders();
    return { ok: true, boostedId: nextBoost, movedToFront: false };
  }

  // Move boosted order to slot #1 while preserving strictly ascending monotonic IDs
  // required by weaponQueue(state) validation and existing Fit provenance IDs.
  const items = queue.slice();
  const [chosen] = items.splice(idx, 1);
  items.unshift(chosen);
  let serial = state.weaponOrders.serial;
  if (serial + items.length >= Number.MAX_SAFE_INTEGER) {
    return { ok: false, movedToFront: false };
  }
  const reindexed = items.map((o) => ({ ...o, id: ++serial }));
  for (const p of state.pawns) {
    if (p.job.type === 'craft_weapon') {
      p.job = { type: 'idle', label: 'Idle' };
      p.path = [];
      p.idleWaitUntil = 0;
    }
  }
  state.weaponOrders = { ...state.weaponOrders, serial, items: reindexed };
  prefs.boostedOrderId = reindexed[0].id;
  wakeBuilders();
  return { ok: true, boostedId: reindexed[0].id, movedToFront: true };
}

export function heirloomBadgeFor(points: 2 | 4 | 6): {
  tier: 'Masterwork' | 'Fine' | 'Hand-Fit';
  seal: 'Heirloom Seal' | "Maker's Mark";
  badgeClass: string;
} {
  if (points === 6) {
    return {
      tier: 'Masterwork',
      seal: 'Heirloom Seal',
      badgeClass: 'bg-[#E8AD55]/25 text-[#FFD584] border-[#E8AD55]/60',
    };
  }
  if (points === 4) {
    return {
      tier: 'Fine',
      seal: "Maker's Mark",
      badgeClass: 'bg-[#71BD88]/20 text-[#9BE3B2] border-[#71BD88]/50',
    };
  }
  return {
    tier: 'Hand-Fit',
    seal: "Maker's Mark",
    badgeClass: 'bg-[#36484B]/80 text-[#D4E0E0] border-white/20',
  };
}

export interface RimQualityBadgeInfo {
  tier: RimQualityTier;
  label: string;
  tierIndex: number;
  badgeClass: string;
  accuracyBonus: number;
  damageMult: number;
  valueMult: number;
  durabilityMult: number;
}

const RIM_QUALITY_BADGE_CLASSES: Record<RimQualityTier, string> = {
  awful: 'bg-[#4B2525]/70 text-[#F2B5B0] border-[#D96B63]/45',
  poor: 'bg-[#323B3F]/80 text-[#B4C1C3] border-white/15',
  normal: 'bg-[#2C3E44]/85 text-[#D8E5E6] border-white/20',
  good: 'bg-[#234535]/80 text-[#9BE3B2] border-[#71BD88]/50',
  excellent: 'bg-[#1D3E52]/85 text-[#8EE1FA] border-[#5BC0DE]/55',
  masterwork: 'bg-[#E8AD55]/25 text-[#FFD584] border-[#E8AD55]/65',
  legendary: 'bg-gradient-to-r from-[#E8AD55]/35 to-[#F4D37E]/30 text-[#FFF0BD] border-[#F6D365]/80',
};

export function rimQualityBadgeFor(tier: RimQualityTier): RimQualityBadgeInfo {
  const stats = RIM_QUALITY_STATS[tier];
  return {
    tier,
    label: RIM_QUALITY_LABELS[tier],
    tierIndex: RIM_QUALITY_TIERS.indexOf(tier),
    badgeClass: RIM_QUALITY_BADGE_CLASSES[tier],
    accuracyBonus: stats.accuracyBonus,
    damageMult: stats.damageMult,
    valueMult: stats.valueMult,
    durabilityMult: stats.durabilityMult,
  };
}

/**
 * Strip HTML tags, script protocols, control chars, and unsafe punctuation so
 * player heirloom names are clean, bounded English labels with zero XSS/bloat.
 */
export function sanitizeHeirloomName(raw: string): string {
  if (typeof raw !== 'string') return '';
  const noTags = raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\b(?:javascript|vbscript|data):/gi, ' ')
    .replace(/on[a-z]+\s*=/gi, ' ');
  const cleaned = noTags
    .replace(/[^A-Za-z0-9 .,'()\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, HEIRLOOM_NAME_MAX).trim();
}

export function renameTrackedHeirloom(
  state: GameState,
  itemId: string,
  rawName: string
): { ok: boolean; name?: string; item?: TrackedItem; reason?: string } {
  const item = getTrackedItem(state, itemId);
  if (!item || item.category !== 'weapon') {
    return { ok: false, reason: 'Tracked weapon not found.' };
  }
  if (item.custody.location !== 'colony_storage' && item.custody.location !== 'equipped') {
    return { ok: false, reason: 'Archived weapons cannot be renamed.' };
  }
  const clean = sanitizeHeirloomName(rawName);
  if (clean.length < HEIRLOOM_NAME_MIN) {
    return {
      ok: false,
      reason: `Enter a clean name between ${HEIRLOOM_NAME_MIN} and ${HEIRLOOM_NAME_MAX} characters.`,
    };
  }
  item.name = clean;
  persistItemLineage(state);
  return { ok: true, name: clean, item: getTrackedItem(state, itemId) ?? item };
}

function parseCounterweightTuning(components?: ItemComponentSnapshot[]): ModularTuningSliders | null {
  if (!components?.length) return null;
  const cw = components.find((c) => c.slot === 'counterweight');
  if (!cw) return null;
  const m = /R([+-]?\d+(?:\.\d+)?)\/H([+-]?\d+(?:\.\d+)?)/.exec(cw.label);
  if (!m) return null;
  return {
    reachSlider: roundSlider(Number(m[1])),
    handlingSlider: roundSlider(Number(m[2])),
  };
}

export function getTrackedWeaponTuning(state: GameState, itemId: string): ModularTuningSliders {
  const saved = state.weaponAutoSupply?.heirloomTuning?.[itemId];
  if (saved) {
    return {
      reachSlider: roundSlider(saved.reachSlider),
      handlingSlider: roundSlider(saved.handlingSlider),
    };
  }
  const item = getTrackedItem(state, itemId);
  const parsed = parseCounterweightTuning(item?.components);
  if (parsed) return parsed;
  return { reachSlider: 0, handlingSlider: 0 };
}

function resolveWeaponComponentsAndDesign(
  state: GameState,
  item: TrackedItem
): { components: ItemComponentSnapshot[]; baseResolved: ResolvedModularDesign } {
  const weaponKind: WeaponType = isWeaponKind(item.baseKind) && item.baseKind !== 'fists'
    ? item.baseKind
    : 'knife';
  const fallback = buildWeaponModularComponents(state, weaponKind, item.blueprintId);
  const rawComponents =
    item.components && item.components.length >= 4
      ? item.components.map((c) => ({ ...c }))
      : fallback.components.map((c) => ({ ...c }));

  const usedSlots = new Set<string>();
  const validPartIds: string[] = [];
  for (const c of rawComponents) {
    const def = MODULAR_COMPONENTS[c.partId];
    if (def && def.category === 'weapon' && !usedSlots.has(def.slot)) {
      usedSlots.add(def.slot);
      validPartIds.push(def.id);
    }
  }
  const fallbackPartIds = fallback.components
    .map((c) => c.partId)
    .filter((id) => MODULAR_COMPONENTS[id]?.category === 'weapon');
  const chosenPartIds =
    usedSlots.has('frame') && usedSlots.has('edge') && validPartIds.length >= 2
      ? validPartIds.slice(0, 3)
      : fallbackPartIds.slice(0, 3);

  const baseResolved = resolveModularDesign('weapon', chosenPartIds, 'undyed', item.name);
  return { components: rawComponents, baseResolved };
}

export function tuneTrackedWeapon(
  state: GameState,
  itemId: string,
  tuning: ModularTuningSliders
): {
  ok: boolean;
  reason?: string;
  item?: TrackedItem;
  tuning?: ModularTuningSliders;
  resolved?: ResolvedModularDesign;
} {
  const item = getTrackedItem(state, itemId);
  if (!item || item.category !== 'weapon') {
    return { ok: false, reason: 'Tracked weapon not found.' };
  }
  if (item.custody.location !== 'colony_storage' && item.custody.location !== 'equipped') {
    return { ok: false, reason: 'Archived weapons cannot be tuned.' };
  }
  const cleanTuning: ModularTuningSliders = {
    reachSlider: roundSlider(tuning.reachSlider),
    handlingSlider: roundSlider(tuning.handlingSlider),
  };

  const { components, baseResolved } = resolveWeaponComponentsAndDesign(state, item);
  const resolved = applyTuningToResolved(baseResolved, cleanTuning);

  const prefs = ensureWeaponAutoSupply(state);
  prefs.heirloomTuning ??= {};
  if (cleanTuning.reachSlider === 0 && cleanTuning.handlingSlider === 0) {
    delete prefs.heirloomTuning[itemId];
  } else {
    prefs.heirloomTuning[itemId] = cleanTuning;
  }

  const cwLabel =
    cleanTuning.reachSlider === 0 && cleanTuning.handlingSlider === 0
      ? 'Balanced Counterweight'
      : `Tuned Balance (R${cleanTuning.reachSlider >= 0 ? '+' : ''}${cleanTuning.reachSlider.toFixed(2)}/H${cleanTuning.handlingSlider >= 0 ? '+' : ''}${cleanTuning.handlingSlider.toFixed(2)})`;
  const nextComponents = components.map((c) => ({ ...c }));
  const cwIdx = nextComponents.findIndex((c) => c.slot === 'counterweight');
  if (cwIdx >= 0) {
    nextComponents[cwIdx] = { ...nextComponents[cwIdx], partId: 'tuned_balance', label: cwLabel };
  } else {
    nextComponents.push({ slot: 'counterweight', partId: 'tuned_balance', label: cwLabel });
  }
  item.components = nextComponents;
  persistItemLineage(state);

  return {
    ok: true,
    item: getTrackedItem(state, itemId) ?? item,
    tuning: cleanTuning,
    resolved,
  };
}

export interface LivingHeirloomViewItem {
  item: TrackedItem;
  qualityTier: RimQualityTier;
  qualityBadge: RimQualityBadgeInfo;
  makersMark: string;
  killCount: number;
  killDeeds: string[];
  components: ItemComponentSnapshot[];
  tuning: ModularTuningSliders;
  resolved: ResolvedModularDesign;
  custodyLabel: string;
}

export function buildLivingHeirloomList(state: GameState): LivingHeirloomViewItem[] {
  const active = listTrackedItems(state, { category: 'weapon' }).filter(
    (item) => item.custody.location === 'colony_storage' || item.custody.location === 'equipped'
  );
  return active
    .map((item) => {
      const qualityTier = item.qualityTier ?? legacyToRimQuality(item.quality);
      const qualityBadge = rimQualityBadgeFor(qualityTier);
      const tuning = getTrackedWeaponTuning(state, item.id);
      const { components, baseResolved } = resolveWeaponComponentsAndDesign(state, item);
      const resolved = applyTuningToResolved(baseResolved, tuning);
      const custodyLabel =
        item.custody.location === 'equipped'
          ? `Wielded by ${item.custody.holderName}`
          : 'Armory Stockpile';
      const killDeeds = item.notableUses
        .slice(-3)
        .reverse()
        .map((u) => `D${u.day} · ${u.actorName}: ${u.summary}`);
      return {
        item,
        qualityTier,
        qualityBadge,
        makersMark: item.makersMark ?? `Forged by ${item.makerName} (Day ${item.craftedDay})`,
        killCount: item.killCount ?? 0,
        killDeeds,
        components,
        tuning,
        resolved,
        custodyLabel,
      };
    })
    .sort((a, b) => {
      if (b.qualityBadge.tierIndex !== a.qualityBadge.tierIndex) {
        return b.qualityBadge.tierIndex - a.qualityBadge.tierIndex;
      }
      return b.item.renownScore - a.item.renownScore;
    });
}

export interface SalvageableWeaponOption {
  weapon: Exclude<WeaponType, 'fists'>;
  name: string;
  count: number;
}

export function getSalvageableWeapons(state: GameState): SalvageableWeaponOption[] {
  const stash = state.weaponStash ?? {};
  const list: SalvageableWeaponOption[] = [];
  for (const key of Object.keys(stash) as WeaponType[]) {
    if (key === 'fists' || !isWeaponKind(key)) continue;
    const count = Math.floor(stash[key] ?? 0);
    if (count > 0) {
      list.push({
        weapon: key,
        name: WEAPONS[key].name,
        count,
      });
    }
  }
  return list;
}

function findBestSalvageCrafter(state: GameState, crafterId?: string): Pawn | null {
  const isEligible = (p: Pawn) =>
    p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p);
  if (crafterId) {
    const direct = state.pawns.find((p) => p.id === crafterId && isEligible(p));
    if (direct) return direct;
  }
  let best: Pawn | null = null;
  for (const p of state.pawns) {
    if (!isEligible(p)) continue;
    if (!best || (p.skills.construction ?? 0) > (best.skills.construction ?? 0)) {
      best = p;
    }
  }
  return best;
}

/**
 * Consume one real stashed weapon to reverse-engineer modular blueprint parts
 * and recover honest steel/wood scrap via salvageRaiderWeapon().
 */
export function salvageStoredWeaponForBlueprint(
  state: GameState,
  weapon: WeaponType,
  crafterId?: string
): {
  ok: boolean;
  reason?: string;
  weapon?: WeaponType;
  crafterName?: string;
  scrapRecovered?: { steel: number; wood: number };
  unlockedPartIds?: string[];
  blueprint?: SavedModularBlueprint;
} {
  if (weapon === 'fists' || !isWeaponKind(weapon)) {
    return { ok: false, reason: 'Choose a physical weapon from the armory stash to salvage.' };
  }
  const available = Math.floor(state.weaponStash?.[weapon] ?? 0);
  if (available < 1) {
    return { ok: false, reason: `No stored ${WEAPONS[weapon].name} available to salvage.` };
  }
  const crafter = findBestSalvageCrafter(state, crafterId);
  if (!crafter) {
    return { ok: false, reason: 'Needs an able colonist at camp to dismantle gear.' };
  }

  // Consume 1 real stored weapon before recovering scrap/blueprints.
  const nextCount = available - 1;
  if (!state.weaponStash) state.weaponStash = {};
  if (nextCount <= 0) {
    delete state.weaponStash[weapon];
  } else {
    state.weaponStash[weapon] = nextCount;
  }

  // Keep single-custody tracked items consistent if we dismantled the last tracked copy in storage.
  const storedTrackedOfKind = listTrackedItems(state, {
    category: 'weapon',
    location: 'colony_storage',
  })
    .filter((i) => i.baseKind === weapon)
    .sort((a, b) => a.renownScore - b.renownScore);
  if (storedTrackedOfKind.length > nextCount) {
    archiveTrackedItem(
      state,
      storedTrackedOfKind[0].id,
      'salvaged',
      'Dismantled for Clan Blueprint',
      state.day
    );
  }

  const res = salvageRaiderWeapon(state, crafter, weapon, 'Raider');
  if (!res.ok) {
    // Refund consumed weapon on unexpected failure.
    state.weaponStash[weapon] = available;
    return { ok: false, reason: res.reason ?? 'Salvage failed.' };
  }

  return {
    ok: true,
    weapon,
    crafterName: crafter.name,
    scrapRecovered: res.scrapRecovered,
    unlockedPartIds: res.unlockedPartIds,
    blueprint: res.blueprint,
  };
}

const SLOT_DISPLAY_LABELS: Record<string, string> = {
  frame: 'Frame/Stock',
  edge: 'Edge/Barrel',
  trim: 'Grip/Sight',
  lining: 'Lining',
  counterweight: 'Counterweight',
};

// ── WAVE 34 TRACK 3: RIMWORLD LAYERED ARMOR & SHIELD BELT FORGE ─────────────

const WAVE34_WORKBENCH_TIERS: readonly WorkbenchTier[] = ['smithy', 'machining', 'fabrication'];
const WAVE34_ARMOR_PROGRESSION: readonly ArmorSpec['progressionTier'][] = [
  'cloth_flak',
  'recon',
  'marine',
  'cataphract',
];
const WAVE34_MATERIAL_ORDER: readonly CraftMaterialType[] = [
  'wood',
  'steel',
  'cloth',
  'chemfuel',
  'component',
];

const WORKBENCH_TIER_LABELS: Readonly<Record<WorkbenchTier, string>> = {
  smithy: 'Smithy Forge',
  machining: 'Machining Table',
  fabrication: 'Fabrication Bench',
};

const ARMOR_TIER_LABELS: Readonly<Record<ArmorSpec['progressionTier'], string>> = {
  cloth_flak: 'Flak & Cloth',
  recon: 'Recon Power Armor',
  marine: 'Marine Power Armor',
  cataphract: 'Cataphract Power Armor',
};

const BODY_PART_LABELS: Readonly<Record<BodyPart, string>> = {
  head: 'Head',
  torso: 'Torso',
  arms: 'Arms',
  legs: 'Legs',
};

const ARMOR_LAYER_LABELS: Readonly<Record<ArmorLayer, string>> = {
  skin: 'Skin',
  middle: 'Middle',
  outer: 'Outer',
  headgear: 'Headgear',
  belt: 'Utility Belt',
};

const MATERIAL_LABELS: Readonly<Record<CraftMaterialType, string>> = {
  wood: 'Wood',
  steel: 'Steel',
  cloth: 'Cloth',
  chemfuel: 'Chemfuel',
  component: 'Components',
};

const DAMAGE_TYPE_LABELS: Readonly<Record<'sharp' | 'blunt' | 'heat', string>> = {
  sharp: 'Sharp',
  blunt: 'Blunt',
  heat: 'Heat',
};

const TECH_DISPLAY_LABELS: Readonly<Record<string, string>> = {
  primitive_smithing: 'Primitive Smithing',
  armory: 'Armory',
  fabrication: 'Fabrication',
  electricity: 'Electricity',
  precision_turrets: 'Precision Turrets',
  metallurgy: 'Metallurgy',
  starship: 'Starship',
};

function formatTechDisplayName(techId: DeepTechId | null): string | null {
  if (!techId) return null;
  if (TECH_DISPLAY_LABELS[techId]) return TECH_DISPLAY_LABELS[techId];
  return techId
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatCraftCostSummary(cost: Readonly<CraftCost>): string {
  const parts: string[] = [];
  for (const mat of WAVE34_MATERIAL_ORDER) {
    const qty = cost[mat];
    if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
      parts.push(`${qty} ${MATERIAL_LABELS[mat]}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'No materials';
}

function formatMissingMaterialsReason(missing: Partial<Record<CraftMaterialType, number>>): string {
  const parts: string[] = [];
  for (const mat of WAVE34_MATERIAL_ORDER) {
    const qty = missing[mat];
    if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
      parts.push(`${Math.ceil(qty)} ${MATERIAL_LABELS[mat]}`);
    }
  }
  return parts.length > 0 ? `Need ${parts.join(', ')} more.` : 'Insufficient materials.';
}

function sanitizePreviewQuality(raw?: QualityTier): QualityTier {
  if (raw && QUALITY_TIERS.includes(raw)) return raw;
  return 'normal';
}

function readWave34UnlockedTechs(state: GameState | null | undefined): Set<DeepTechId> {
  const augmented = state as (GameState & { deepTechUnlocked?: DeepTechId[] }) | null | undefined;
  const set = normalizeUnlockedTechs(
    augmented?.research?.unlocked as Record<string, boolean | undefined> | undefined
  );
  if (Array.isArray(augmented?.deepTechUnlocked)) {
    for (const id of normalizeUnlockedTechs(augmented.deepTechUnlocked)) {
      set.add(id);
    }
  }
  const base = augmented?.research?.unlocked;
  if (base) {
    if (base.herbalism || base.medicine_craft || base.metallurgy) {
      set.add('primitive_smithing');
    }
    if ((base.precision_turrets && base.medicine_craft && base.electricity) || base.starship) {
      set.add('fabrication');
    }
  }
  return set;
}

export interface Wave34WorkbenchReadiness {
  hasSmithy: boolean;
  hasMachining: boolean;
  hasFabrication: boolean;
  hasAnyWorkbench: boolean;
  highestTier: WorkbenchTier | null;
  highestTierLabel: string;
}

function readWave34ArmoryState(state: GameState | null | undefined): ColonyArmoryState {
  const raw = (state as (GameState & { rimworldArmory?: ColonyArmoryState | CompactArmorySave }) | null | undefined)
    ?.rimworldArmory;
  if (!raw || typeof raw !== 'object') return createInitialArmoryState();
  if (Array.isArray((raw as ColonyArmoryState).stockpile) && Array.isArray((raw as ColonyArmoryState).activeOrders)) {
    return raw as ColonyArmoryState;
  }
  return deserializeArmoryState(raw);
}

function inspectWave34Workbenches(state: GameState | null | undefined): Wave34WorkbenchReadiness {
  let hasSmithy = false;
  let hasMachining = false;
  let hasFabrication = false;
  const grid = state?.tiles;
  if (Array.isArray(grid)) {
    for (const row of grid) {
      if (!Array.isArray(row)) continue;
      for (const tile of row) {
        const s = tile?.structure;
        if (!s || s.hp <= 0 || tile.fire || tile.blueprint) continue;
        if (s.type === 'fabrication_bench') {
          hasFabrication = true;
        } else if (s.type === 'machining_table') {
          hasMachining = true;
        } else if (s.type === 'forge' || s.type === 'table') {
          hasSmithy = true;
        }
      }
    }
  }
  const highestTier: WorkbenchTier | null = hasFabrication
    ? 'fabrication'
    : hasMachining
      ? 'machining'
      : hasSmithy
        ? 'smithy'
        : null;
  return {
    hasSmithy,
    hasMachining,
    hasFabrication,
    hasAnyWorkbench: highestTier !== null,
    highestTier,
    highestTierLabel: highestTier ? WORKBENCH_TIER_LABELS[highestTier] : 'No Workbench Built',
  };
}

function readWave34ResourceBag(state: GameState | null | undefined): Required<Record<CraftMaterialType, number>> {
  const res = (state?.resources ?? {}) as Record<string, number | undefined>;
  const safeNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const wardrobeCloth = safeNum(state?.wardrobe?.cloth);
  const resourceCloth = safeNum(res.cloth);
  return {
    wood: safeNum(res.wood),
    steel: safeNum(res.steel),
    cloth: wardrobeCloth + resourceCloth,
    chemfuel: safeNum(res.chemfuel),
    component: safeNum(res.component),
  };
}

function findWave34BestCrafter(state: GameState | null | undefined): {
  id: string | null;
  name: string;
  skill: number;
} {
  const pawns = Array.isArray(state?.pawns) ? state!.pawns : [];
  let bestPawn: Pawn | null = null;
  let bestSkill = -1;
  for (const p of pawns) {
    if (!p || p.faction !== 'colony' || p.dead || p.downed) continue;
    const skill = Math.max(
      0,
      Math.min(20, Math.floor(Number(p.skills?.construction ?? 0)))
    );
    if (!bestPawn || skill > bestSkill) {
      bestPawn = p;
      bestSkill = skill;
    }
  }
  if (!bestPawn) {
    return { id: null, name: 'No able crafter', skill: 0 };
  }
  return { id: bestPawn.id, name: bestPawn.name, skill: Math.max(0, bestSkill) };
}

function evaluateWave34CraftReadiness(
  itemId: EquipmentId,
  resources: ResourceBag,
  unlockedTechs: Set<DeepTechId>,
  workbenches: Wave34WorkbenchReadiness
): { canCraft: boolean; blockReason: string | null } {
  const spec = EQUIPMENT_CATALOG[itemId];
  const benchForCheck: WorkbenchTier = workbenches.highestTier ?? 'smithy';
  const check = canCraftEquipment(itemId, resources, unlockedTechs, benchForCheck);

  if (check.reason === 'missing_tech') {
    const techName = formatTechDisplayName(check.missingTech);
    return {
      canCraft: false,
      blockReason: techName ? `Requires ${techName} research.` : 'Required research locked.',
    };
  }
  if (!workbenches.hasAnyWorkbench || check.reason === 'workbench_tier_too_low') {
    return {
      canCraft: false,
      blockReason: `Build a ${WORKBENCH_TIER_LABELS[spec.workbenchTier]} first.`,
    };
  }
  if (check.reason === 'insufficient_materials') {
    return {
      canCraft: false,
      blockReason: formatMissingMaterialsReason(check.missingMaterials),
    };
  }
  return { canCraft: true, blockReason: null };
}

export interface Wave34QualityOption {
  id: QualityTier;
  label: string;
  statMultiplier: number;
  shieldMaxHp: number;
}

export interface Wave34WeaponRow {
  id: WeaponId;
  name: string;
  workbenchTier: WorkbenchTier;
  workbenchLabel: string;
  requiredTechLabel: string | null;
  combatRole: 'Ranged' | 'Melee';
  damageTypeLabel: string;
  damage: number;
  armorPenetrationPct: number;
  stoppingPower: number;
  burstCount: number;
  range: number;
  dps: number;
  qualityMultiplier: number;
  craftCost: Readonly<CraftCost>;
  costSummary: string;
  craftCostSilver: number;
  workSeconds: number;
  canCraft: boolean;
  blockReason: string | null;
  stockpileCount: number;
  queuedCount: number;
}

export interface Wave34WeaponTierGroup {
  tier: WorkbenchTier;
  label: string;
  benchReady: boolean;
  items: Wave34WeaponRow[];
}

export interface Wave34ArmorRow {
  id: ArmorId;
  name: string;
  progressionTier: ArmorSpec['progressionTier'];
  progressionLabel: string;
  workbenchTier: WorkbenchTier;
  workbenchLabel: string;
  requiredTechLabel: string | null;
  layerLabels: string[];
  coverageLabels: string[];
  sharpPct: number;
  bluntPct: number;
  heatPct: number;
  sharpBarPct: number;
  bluntBarPct: number;
  heatBarPct: number;
  moveSpeedPenalty: number;
  craftCost: Readonly<CraftCost>;
  costSummary: string;
  craftCostSilver: number;
  workSeconds: number;
  canCraft: boolean;
  blockReason: string | null;
  stockpileCount: number;
  queuedCount: number;
}

export interface Wave34ArmorTierGroup {
  tier: ArmorSpec['progressionTier'];
  label: string;
  items: Wave34ArmorRow[];
}

export interface Wave34ShieldBeltSummary {
  id: 'shield_belt';
  name: string;
  workbenchTier: WorkbenchTier;
  workbenchLabel: string;
  requiredTechLabel: string | null;
  layerLabel: string;
  maxEnergy: number;
  rechargePerSecond: number;
  resetCooldownSeconds: number;
  empStunSeconds: number;
  empPopWarning: string;
  meleeOnlyWarning: string;
  craftCost: Readonly<CraftCost>;
  costSummary: string;
  craftCostSilver: number;
  workSeconds: number;
  canCraft: boolean;
  blockReason: string | null;
  stockpileCount: number;
  queuedCount: number;
}

export interface Wave34ActiveOrderRow {
  orderId: string;
  slotNumber: number;
  itemId: EquipmentId;
  itemName: string;
  workSecondsRemaining: number;
  workSecondsTotal: number;
  progressPct: number;
  crafterSkill: number;
}

export interface Wave34ArmoryPowerViewModel {
  previewQuality: QualityTier;
  previewQualityLabel: string;
  previewQualityMultiplier: number;
  qualityOptions: Wave34QualityOption[];
  workbenches: Wave34WorkbenchReadiness;
  resources: Required<Record<CraftMaterialType, number>>;
  bestCrafter: { id: string | null; name: string; skill: number };
  weapons: Wave34WeaponRow[];
  weaponsByTier: Wave34WeaponTierGroup[];
  armorPieces: Wave34ArmorRow[];
  armorTiers: Wave34ArmorTierGroup[];
  shieldBelt: Wave34ShieldBeltSummary;
  activeOrders: Wave34ActiveOrderRow[];
  stockpileTotals: {
    total: number;
    weapons: number;
    armor: number;
    shieldBelts: number;
  };
}

/**
 * Pure, deterministic, zero-mutation view model for the Wave 34 RimWorld
 * Weapons, Layered Power Armor & Shield Belt Forge UI.
 */
export function buildWave34ArmoryPowerViewModel(
  state: GameState,
  previewQuality: QualityTier = 'normal'
): Wave34ArmoryPowerViewModel {
  const quality = sanitizePreviewQuality(previewQuality);
  const qualitySpec = QUALITY_SPECS[quality];
  const workbenches = inspectWave34Workbenches(state);
  const unlockedTechs = readWave34UnlockedTechs(state);
  const resources = readWave34ResourceBag(state);
  const bestCrafter = findWave34BestCrafter(state);

  const armory = readWave34ArmoryState(state);
  const stockpile = armory.stockpile;
  const rawOrders = armory.activeOrders;

  const stockpileByItem = new Map<EquipmentId, number>();
  let weaponStockCount = 0;
  let armorStockCount = 0;
  let shieldStockCount = 0;
  for (const inst of stockpile) {
    if (!inst || !isEquipmentId(inst.id)) continue;
    stockpileByItem.set(inst.id, (stockpileByItem.get(inst.id) ?? 0) + 1);
    if (inst.kind === 'weapon') weaponStockCount++;
    else if (inst.kind === 'armor') armorStockCount++;
    else if (inst.kind === 'shield_belt') shieldStockCount++;
  }

  const queuedByItem = new Map<EquipmentId, number>();
  for (const ord of rawOrders) {
    if (!ord || !isEquipmentId(ord.itemId)) continue;
    queuedByItem.set(ord.itemId, (queuedByItem.get(ord.itemId) ?? 0) + 1);
  }

  const weapons: Wave34WeaponRow[] = WEAPON_IDS.map((id) => {
    const spec = WEAPON_CATALOG[id];
    const eff = getEffectiveWeaponStats(id, quality);
    const readiness = evaluateWave34CraftReadiness(id, resources, unlockedTechs, workbenches);
    return {
      id,
      name: spec.name,
      workbenchTier: spec.workbenchTier,
      workbenchLabel: WORKBENCH_TIER_LABELS[spec.workbenchTier],
      requiredTechLabel: formatTechDisplayName(spec.requiredTech),
      combatRole: spec.isRanged ? 'Ranged' : 'Melee',
      damageTypeLabel: DAMAGE_TYPE_LABELS[spec.damageType],
      damage: eff.damage,
      armorPenetrationPct: Math.round(eff.armorPenetration * 100),
      stoppingPower: eff.stoppingPower,
      burstCount: eff.burstCount,
      range: eff.range,
      dps: eff.dps,
      qualityMultiplier: qualitySpec.statMultiplier,
      craftCost: spec.craftCost,
      costSummary: formatCraftCostSummary(spec.craftCost),
      craftCostSilver: getCraftCostSilver(id),
      workSeconds: Math.max(1, Math.round(spec.workTicks / 60)),
      canCraft: readiness.canCraft,
      blockReason: readiness.blockReason,
      stockpileCount: stockpileByItem.get(id) ?? 0,
      queuedCount: queuedByItem.get(id) ?? 0,
    };
  });

  const weaponsByTier: Wave34WeaponTierGroup[] = WAVE34_WORKBENCH_TIERS.map((tier) => ({
    tier,
    label: WORKBENCH_TIER_LABELS[tier],
    benchReady:
      tier === 'smithy'
        ? workbenches.hasAnyWorkbench
        : tier === 'machining'
          ? workbenches.hasMachining || workbenches.hasFabrication
          : workbenches.hasFabrication,
    items: weapons.filter((w) => w.workbenchTier === tier),
  }));

  const armorPieces: Wave34ArmorRow[] = ARMOR_IDS.map((id) => {
    const spec = ARMOR_CATALOG[id];
    const eff = getEffectiveArmorStats(id, quality);
    const readiness = evaluateWave34CraftReadiness(id, resources, unlockedTechs, workbenches);
    return {
      id,
      name: spec.name,
      progressionTier: spec.progressionTier,
      progressionLabel: ARMOR_TIER_LABELS[spec.progressionTier],
      workbenchTier: spec.workbenchTier,
      workbenchLabel: WORKBENCH_TIER_LABELS[spec.workbenchTier],
      requiredTechLabel: formatTechDisplayName(spec.requiredTech),
      layerLabels: spec.occupiedLayers.map((layer) => ARMOR_LAYER_LABELS[layer]),
      coverageLabels: spec.coverage.map((part) => BODY_PART_LABELS[part]),
      sharpPct: Math.round(eff.sharpArmor * 100),
      bluntPct: Math.round(eff.bluntArmor * 100),
      heatPct: Math.round(eff.heatArmor * 100),
      sharpBarPct: Math.min(100, Math.round((eff.sharpArmor / 2.0) * 100)),
      bluntBarPct: Math.min(100, Math.round((eff.bluntArmor / 2.0) * 100)),
      heatBarPct: Math.min(100, Math.round((eff.heatArmor / 2.0) * 100)),
      moveSpeedPenalty: eff.moveSpeedPenalty,
      craftCost: spec.craftCost,
      costSummary: formatCraftCostSummary(spec.craftCost),
      craftCostSilver: getCraftCostSilver(id),
      workSeconds: Math.max(1, Math.round(spec.workTicks / 60)),
      canCraft: readiness.canCraft,
      blockReason: readiness.blockReason,
      stockpileCount: stockpileByItem.get(id) ?? 0,
      queuedCount: queuedByItem.get(id) ?? 0,
    };
  });

  const armorTiers: Wave34ArmorTierGroup[] = WAVE34_ARMOR_PROGRESSION.map((tier) => ({
    tier,
    label: ARMOR_TIER_LABELS[tier],
    items: armorPieces.filter((a) => a.progressionTier === tier),
  }));

  const shieldReadiness = evaluateWave34CraftReadiness(
    'shield_belt',
    resources,
    unlockedTechs,
    workbenches
  );
  const empStunSeconds = Math.max(1, Math.round(SHIELD_BELT_SPEC.empStunTicks / 60));
  const resetCooldownSeconds = Math.max(1, Math.round(SHIELD_BELT_SPEC.resetCooldownTicks / 60));
  const shieldBelt: Wave34ShieldBeltSummary = {
    id: 'shield_belt',
    name: SHIELD_BELT_SPEC.name,
    workbenchTier: SHIELD_BELT_SPEC.workbenchTier,
    workbenchLabel: WORKBENCH_TIER_LABELS[SHIELD_BELT_SPEC.workbenchTier],
    requiredTechLabel: formatTechDisplayName(SHIELD_BELT_SPEC.requiredTech),
    layerLabel: ARMOR_LAYER_LABELS.belt,
    maxEnergy: getShieldBeltMaxEnergy(quality),
    rechargePerSecond: Math.round(getShieldBeltRechargePerTick(quality) * 60 * 10) / 10,
    resetCooldownSeconds,
    empStunSeconds,
    empPopWarning: `EMP Pop Warning: EMP blasts instantly pop the Shield Belt and stun the wearer for ${empStunSeconds}s.`,
    meleeOnlyWarning: 'Blocks firing ranged weapons while worn (melee-only).',
    craftCost: SHIELD_BELT_SPEC.craftCost,
    costSummary: formatCraftCostSummary(SHIELD_BELT_SPEC.craftCost),
    craftCostSilver: getCraftCostSilver('shield_belt'),
    workSeconds: Math.max(1, Math.round(SHIELD_BELT_SPEC.workTicks / 60)),
    canCraft: shieldReadiness.canCraft,
    blockReason: shieldReadiness.blockReason,
    stockpileCount: stockpileByItem.get('shield_belt') ?? 0,
    queuedCount: queuedByItem.get('shield_belt') ?? 0,
  };

  const activeOrders: Wave34ActiveOrderRow[] = rawOrders
    .filter((ord) => ord && isEquipmentId(ord.itemId))
    .map((ord, idx) => {
      const total = Math.max(1, ord.workTicksTotal);
      const rem = Math.max(0, Math.min(total, ord.workTicksRemaining));
      return {
        orderId: ord.orderId,
        slotNumber: idx + 1,
        itemId: ord.itemId,
        itemName: EQUIPMENT_CATALOG[ord.itemId].name,
        workSecondsRemaining: Math.ceil(rem / 60),
        workSecondsTotal: Math.max(1, Math.round(total / 60)),
        progressPct: Math.min(100, Math.max(0, Math.round(((total - rem) / total) * 100))),
        crafterSkill: ord.crafterSkill,
      };
    });

  return {
    previewQuality: quality,
    previewQualityLabel: qualitySpec.label,
    previewQualityMultiplier: qualitySpec.statMultiplier,
    qualityOptions: QUALITY_TIERS.map((tier) => ({
      id: tier,
      label: QUALITY_SPECS[tier].label,
      statMultiplier: QUALITY_SPECS[tier].statMultiplier,
      shieldMaxHp: QUALITY_SPECS[tier].shieldMaxHp,
    })),
    workbenches,
    resources,
    bestCrafter,
    weapons,
    weaponsByTier,
    armorPieces,
    armorTiers,
    shieldBelt,
    activeOrders,
    stockpileTotals: {
      total: weaponStockCount + armorStockCount + shieldStockCount,
      weapons: weaponStockCount,
      armor: armorStockCount,
      shieldBelts: shieldStockCount,
    },
  };
}

/**
 * 1-tap paid crafting dispatch for RimWorld weapons, layered armor, and Shield Belt.
 * Strictly enforces tech, workbench tier, and exact real material deduction (zero freebies!).
 */
export function dispatchWave34ArmoryCraftOrder(
  state: GameState,
  itemId: EquipmentId
): {
  ok: boolean;
  reason?: string;
  itemName: string;
  orderId?: string;
  costSummary: string;
  spent: Partial<Record<CraftMaterialType, number>>;
} {
  if (!isEquipmentId(itemId)) {
    return {
      ok: false,
      reason: 'Select a valid armory blueprint to craft.',
      itemName: 'Unknown Blueprint',
      costSummary: 'No materials',
      spent: {},
    };
  }
  const spec = EQUIPMENT_CATALOG[itemId];
  const costSummary = formatCraftCostSummary(spec.craftCost);
  const workbenches = inspectWave34Workbenches(state);
  const unlockedTechs = readWave34UnlockedTechs(state);
  const resources = readWave34ResourceBag(state);
  const readiness = evaluateWave34CraftReadiness(itemId, resources, unlockedTechs, workbenches);

  if (!readiness.canCraft || !workbenches.highestTier) {
    return {
      ok: false,
      reason: readiness.blockReason ?? 'Crafting requirements not met.',
      itemName: spec.name,
      costSummary,
      spent: {},
    };
  }

  const currentArmory = readWave34ArmoryState(state);
  const crafter = findWave34BestCrafter(state);
  const seed =
    ((Math.floor(state.day ?? 1) * 997 +
      Math.floor(state.gameTime ?? 0) * 31 +
      currentArmory.nextItemSeq * 131) >>>
      0) || 1;

  const res = startCraftingOrder(currentArmory, resources, {
    itemId,
    unlockedTechs,
    availableWorkbenchTier: workbenches.highestTier,
    crafterSkill: crafter.skill,
    seed,
    inspired: false,
  });

  if (!res.ok || !res.order) {
    return {
      ok: false,
      reason: readiness.blockReason ?? 'Crafting requirements not met.',
      itemName: spec.name,
      costSummary,
      spent: {},
    };
  }

  // Deduct exact real resources from GameState (zero freebies!)
  const spent: Partial<Record<CraftMaterialType, number>> = {};
  const stateRes = state.resources as Record<string, number | undefined>;
  for (const mat of WAVE34_MATERIAL_ORDER) {
    const needed = spec.craftCost[mat];
    if (typeof needed !== 'number' || needed <= 0) continue;
    spent[mat] = needed;
    if (mat === 'cloth') {
      let rem = needed;
      if (state.wardrobe && typeof state.wardrobe.cloth === 'number' && state.wardrobe.cloth > 0) {
        const take = Math.min(state.wardrobe.cloth, rem);
        state.wardrobe.cloth = Math.round((state.wardrobe.cloth - take) * 100) / 100;
        rem = Math.round((rem - take) * 100) / 100;
      }
      if (rem > 0 && typeof stateRes.cloth === 'number') {
        stateRes.cloth = Math.max(0, Math.round((stateRes.cloth - rem) * 100) / 100);
      }
    } else {
      const current = typeof stateRes[mat] === 'number' ? stateRes[mat]! : 0;
      stateRes[mat] = Math.max(0, Math.round((current - needed) * 100) / 100);
    }
  }

  (state as GameState & { rimworldArmory?: CompactArmorySave }).rimworldArmory = serializeArmoryState(res.armory);
  return {
    ok: true,
    itemName: spec.name,
    orderId: res.order.orderId,
    costSummary,
    spent,
  };
}

export function WeaponOrders({ state, onChange }: { state: GameState; onChange: () => void }) {
  const [weapon, setWeapon] = useState<WeaponType>('knife');
  const [fitted, setFitted] = useState(false);
  const [notice, setNotice] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [tuningOpenId, setTuningOpenId] = useState<string | null>(null);
  const [salvagePick, setSalvagePick] = useState<WeaponType | ''>('');
  const [armoryPreviewQuality, setArmoryPreviewQuality] = useState<QualityTier>('normal');
  const [armoryNotice, setArmoryNotice] = useState('');

  const marks = fitsFor(state, weapon);
  const orders = weaponQueue(state);
  const blocked = orderBlock(state, weapon);
  const details = WEAPONS[weapon];
  const storedCount = state.weaponStash?.[weapon] ?? 0;
  const quota = getWeaponQuota(state, weapon);
  const quotaMet = quota > 0 && storedCount >= quota;
  const boostedId = state.weaponAutoSupply?.boostedOrderId;

  const heirlooms = buildLivingHeirloomList(state);
  const salvageable = getSalvageableWeapons(state);
  const activeSalvageWeapon: Exclude<WeaponType, 'fists'> | '' =
    salvagePick && salvageable.some((s) => s.weapon === salvagePick)
      ? (salvagePick as Exclude<WeaponType, 'fists'>)
      : salvageable[0]?.weapon ?? '';
  const salvageCrafter = findBestSalvageCrafter(state);
  const unlockedParts = listUnlockedSalvageParts(state);
  const weaponBlueprints = listModularBlueprints(state, 'weapon');
  const armoryPowerVm = buildWave34ArmoryPowerViewModel(state, armoryPreviewQuality);

  const handleArmoryCraft = (itemId: EquipmentId) => {
    const res = dispatchWave34ArmoryCraftOrder(state, itemId);
    if (res.ok) {
      onChange();
      setArmoryNotice(`Queued ${res.itemName} (${res.costSummary}).`);
    } else {
      setArmoryNotice(res.reason ?? `Cannot craft ${res.itemName} yet.`);
    }
  };

  return (
    <section aria-label="Weapon orders" className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 text-xs text-[#AEC0C1] space-y-3">
      <div className="flex gap-2 items-center">
        <Hammer aria-hidden="true" size={17} className="text-[#E8AD55]" />
        <h3 className="rim-display text-sm uppercase font-bold text-[#E8AD55]">Weapons workshop</h3>
        <span className="ml-auto rf-nums text-[#F1EDE2]">{orders.length} / {ORDER_LIMIT}</span>
      </div>
      <p className="leading-relaxed">A builder uses a free dining table or charcoal forge (+25% speed). Materials are consumed on completion. A hauler brings the weapon to your stockpile before anyone can equip it. Colonies without a first zone store it locally.</p>
      <select aria-label="Weapon to make" value={weapon} onChange={event => { setWeapon(event.target.value as WeaponType); setNotice(''); }}
        className="w-full min-w-0 min-h-[44px] rounded-xl border border-white/15 bg-[#11191C] px-2 text-base text-[#F1EDE2]">
        {recipes.map(r => <option key={r.id} value={r.id}>{r.name}{r.requiresTech && !state.research.unlocked[r.requiresTech] ? ' · Locked' : ''}</option>)}
      </select>
      <div role="group" aria-label="Weapon finish" className="flex gap-1 rounded-xl p-1 bg-[#11191C]">
        {[false, true].map(fit => <button key={String(fit)} type="button" aria-pressed={fit === fitted}
          onClick={() => setFitted(fit)}
          className={'flex-1 min-h-[44px] rounded-lg font-bold ' + (fit === fitted ? 'bg-[#36484B] text-[#FFCA80]' : '')}>
          {fit ? 'Fitted' : 'Standard'} · {benchSeconds(weapon, fit)}s
        </button>)}
      </div>
      {fitted && <p className="leading-relaxed">Extra time gives the builder practice and pride. Building skill, healthy arms, rest and mood stamp a Maker&apos;s Mark at +2, +4 or +6 accuracy points.</p>}
      <div className="flex flex-wrap gap-x-3 gap-y-1 items-center rf-nums">
        <strong className="text-[#F1EDE2]">{price(weapon)}</strong>
        <span>~{benchSeconds(weapon, fitted)}s + travel</span>
        <span>{storedCount} stored</span>
      </div>
      <div data-testid={`weapon-quota-${weapon}`} className="rounded-xl bg-[#11191C]/85 border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#E8AD55]">Auto-Supply · Do Until X</div>
          <div className="text-xs rf-nums text-[#F1EDE2]">
            {quota > 0 ? (
              <>Target {quota} stored · <span className={quotaMet ? 'text-[#86d9a8]' : 'text-[#ffcb75]'}>{quotaMet ? 'Quota met' : `Stored ${storedCount}/${quota}`}</span></>
            ) : (
              <>Off · Keep a stocked reserve automatically</>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={`Decrease Do Until quota for ${details.name}`}
            disabled={quota <= 0}
            onClick={() => {
              const res = setWeaponQuota(state, weapon, quota - 1, fitted);
              onChange();
              setNotice(res.target > 0 ? `Auto-Supply set: Do Until ${res.target} ${details.name}.` : `Auto-Supply off for ${details.name}.`);
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
          >
            <Minus size={16} />
          </button>
          <span className="w-8 text-center font-bold rf-nums text-[#F1EDE2]">{quota || 'Off'}</span>
          <button
            type="button"
            aria-label={`Increase Do Until quota for ${details.name}`}
            disabled={quota >= WEAPON_QUOTA_MAX}
            onClick={() => {
              const res = setWeaponQuota(state, weapon, quota + 1, fitted);
              onChange();
              setNotice(res.queued > 0
                ? `Do Until ${res.target} active · queued ${res.queued} ${details.name}.`
                : `Auto-Supply set: Do Until ${res.target} ${details.name}.`);
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
      {marks.length > 0 && <div className="space-y-1.5 leading-relaxed" data-testid="weapon-heirloom-marks">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#E8AD55]">
          <Award size={14} aria-hidden="true" />
          <span>Maker&apos;s Mark &amp; Heirloom Quality</span>
        </div>
        <p>Equip the best stored finish first. Unequip to return it to the armory.</p>
        <ul className="max-h-36 overflow-y-auto space-y-1.5">{marks.map(f => {
          const badge = heirloomBadgeFor(f.points);
          const holderName = f.holder ? state.pawns.find(p => p.id === f.holder)?.name : undefined;
          return <li key={f.id} className="rounded-xl bg-[#11191C]/85 border border-white/10 px-2.5 py-2 break-words space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${badge.badgeClass}`}>
                <Award size={11} aria-hidden="true" />
                {badge.tier} · {badge.seal}
              </span>
              <strong className="text-[#FFCA80] rf-nums">{fitLabel(f.points)}</strong>
            </div>
            <div className="text-[11px] text-[#D7E0E0]">
              Forged by <strong className="text-[#F1EDE2]">{f.maker}</strong> · {holderName ? `Wielded by ${holderName}` : 'Armory Stockpile'}
            </div>
          </li>;
        })}</ul>
      </div>}
      <button type="button" disabled={!!blocked} className="w-full min-h-[44px] rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-45"
        onClick={() => { if (queueWeapon(state, weapon, fitted)) { onChange(); setNotice(`Queued ${fitted ? 'fitted ' : ''}${details.name}.`); } }}>
        Queue {fitted ? 'fitted ' : ''}{details.name}
      </button>
      {blocked && <p role="status" className="text-[#FFCA80]">{blocked}</p>}
      {notice && !blocked && <p role="status" className="text-[#97d9b8]">{notice}</p>}
      {orders.length > 0 && <ol aria-label="Production queue" className="space-y-1.5">
        {orders.map((o, i) => {
          const name = WEAPONS[o.weapon].name;
          const duration = benchSeconds(o.weapon, o.fitted);
          const label = i === 0 ? benchStatus(state, o) : 'Queued';
          const isBoosted = boostedId === o.id;
          return <li key={o.id} className="rounded-xl bg-[#11191C]/85 border border-white/10 p-2.5">
            <div className="flex gap-1.5 items-center">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap font-bold text-[#F1EDE2]">
                  <span>{i + 1}. {name}{o.fitted ? ' · Fitted' : ''}</span>
                  {isBoosted && <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/25 text-[#FFD584] text-[10px] font-bold uppercase tracking-wide">! Boosted</span>}
                </div>
                <div className="rf-nums mt-0.5">{price(o.weapon)} · ~{Math.ceil(duration - o.work)}s work</div>
              </div>
              <button
                type="button"
                data-testid={`boost-weapon-${o.id}`}
                aria-pressed={isBoosted}
                aria-label={`Priority boost order ${i + 1} for ${name}`}
                title="1-tap Priority Boost"
                className={'min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-sm font-extrabold shrink-0 ' + (isBoosted ? 'rim-btn-brass' : 'rim-btn-steel')}
                onClick={() => {
                  const res = boostWeaponOrder(state, o.id);
                  if (res.ok) {
                    onChange();
                    setNotice(res.boostedId ? `Priority ! boosted: ${name}.` : `Priority boost cleared for ${name}.`);
                  }
                }}
              >
                !
              </button>
              <button type="button" aria-label={'Cancel order ' + (i + 1) + ' for ' + name}
                className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-bold shrink-0"
                onClick={() => {
                  if (boostedId === o.id && state.weaponAutoSupply) delete state.weaponAutoSupply.boostedOrderId;
                  if (cancelWeaponOrder(state, o.id)) onChange();
                }}>Cancel</button>
            </div>
            {i === 0 && <>
              <div className="mt-2 mb-1 h-1 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-[#71BD88]" style={{ width: (100 * o.work / duration) + '%' }} />
              </div>
              <p role="status" className="leading-relaxed">{label}</p>
            </>}
          </li>;
        })}
      </ol>}

      {/* Living Heirloom Forge: Tracked Weapons with 7-Tier RimWorld Quality, 4-Slot Modular Components, Tuning & Rename */}
      <div
        data-testid="living-heirloom-forge"
        className="rounded-xl bg-[#141F24] border border-[#E8AD55]/25 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#FFD584]">
            <Sparkles size={14} aria-hidden="true" />
            <span>Living Heirloom Forge</span>
          </div>
          <span className="rf-nums text-[11px] text-[#DCE6E6]">
            {heirlooms.length} tracked {heirlooms.length === 1 ? 'weapon' : 'weapons'}
          </span>
        </div>

        {heirlooms.length === 0 ? (
          <p className="text-[11px] text-[#9EB2B4] leading-relaxed">
            Forge a weapon at the bench to register a living heirloom with 7-tier quality (Awful to Legendary), Maker&apos;s Mark, 4 modular components, reach/handling tuning, and combat kill deeds.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {heirlooms.map((entry) => {
              const { item, qualityBadge, makersMark, killCount, killDeeds, components, tuning, resolved, custodyLabel } = entry;
              const isRenaming = renamingId === item.id;
              const isTuning = tuningOpenId === item.id;
              return (
                <li
                  key={item.id}
                  data-testid={`heirloom-card-${item.id}`}
                  className="rounded-xl bg-[#10181B] border border-white/10 p-2.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="text-sm text-[#F1EDE2] break-words">{item.name}</strong>
                        <span
                          data-testid={`quality-badge-${item.id}`}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wide ${qualityBadge.badgeClass}`}
                        >
                          <Award size={11} aria-hidden="true" />
                          {qualityBadge.label}
                        </span>
                        {item.inspired && (
                          <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/25 text-[#FFF0BD] text-[10px] font-bold uppercase">
                            Inspired
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#C5D5D6] mt-0.5">
                        {makersMark} · {custodyLabel}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 rf-nums">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2A1F20] border border-[#E07A5F]/40 text-[#FFBDA8] text-[10px] font-bold">
                        <Swords size={11} aria-hidden="true" />
                        {killCount} {killCount === 1 ? 'Kill' : 'Kills'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[#E6EBEB] text-[10px] font-semibold">
                        Renown {item.renownScore}
                      </span>
                    </div>
                  </div>

                  {/* 4-Slot Modular Components */}
                  <div className="grid grid-cols-2 gap-1" data-testid={`heirloom-components-${item.id}`}>
                    {components.slice(0, 4).map((comp, idx) => (
                      <div
                        key={`${comp.slot}-${comp.partId}-${idx}`}
                        className="rounded-lg bg-white/[0.04] border border-white/10 px-2 py-1 text-[10px]"
                      >
                        <div className="uppercase tracking-wide text-[#8FA8AA] font-bold">
                          {SLOT_DISPLAY_LABELS[comp.slot] ?? comp.slot}
                        </div>
                        <div className="text-[#E6EFEF] truncate">{comp.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Kill Deeds */}
                  {killDeeds.length > 0 && (
                    <div className="rounded-lg bg-[#1A2428] border border-white/10 px-2 py-1.5 space-y-0.5">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[#E8AD55]">
                        Kill Deeds &amp; Chronicle
                      </div>
                      {killDeeds.map((deed, idx) => (
                        <div key={idx} className="text-[11px] text-[#CFDCDC]">
                          {deed}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Interactive Controls: Tune Reach <-> Handling & Rename Heirloom (>=44px) */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      data-testid={`toggle-tune-${item.id}`}
                      aria-expanded={isTuning}
                      onClick={() => setTuningOpenId(isTuning ? null : item.id)}
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                        isTuning ? 'rim-btn-brass' : 'rim-btn-steel'
                      }`}
                    >
                      <SlidersHorizontal size={13} aria-hidden="true" />
                      <span>Tune Reach ↔ Handling</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`toggle-rename-${item.id}`}
                      aria-expanded={isRenaming}
                      onClick={() => {
                        if (isRenaming) {
                          setRenamingId(null);
                          setRenameDraft('');
                        } else {
                          setRenamingId(item.id);
                          setRenameDraft(item.name);
                        }
                      }}
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                        isRenaming ? 'rim-btn-brass' : 'rim-btn-steel'
                      }`}
                    >
                      <Pencil size={13} aria-hidden="true" />
                      <span>Rename Heirloom</span>
                    </button>
                  </div>

                  {/* Bannerlord Tuning Panel */}
                  {isTuning && (
                    <div
                      data-testid={`tuning-panel-${item.id}`}
                      className="rounded-xl bg-[#162227] border border-[#E8AD55]/30 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-[#F1EDE2]">
                          Reach ({tuning.reachSlider >= 0 ? '+' : ''}{tuning.reachSlider.toFixed(2)})
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-testid={`tune-reach-down-${item.id}`}
                            aria-label={`Decrease reach for ${item.name}`}
                            disabled={tuning.reachSlider <= -1}
                            onClick={() => {
                              const res = tuneTrackedWeapon(state, item.id, {
                                ...tuning,
                                reachSlider: tuning.reachSlider - TUNING_STEP,
                              });
                              if (res.ok) {
                                onChange();
                                setNotice(`Tuned ${item.name} reach to ${res.tuning?.reachSlider.toFixed(2)}.`);
                              }
                            }}
                            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
                          >
                            <Minus size={15} />
                          </button>
                          <button
                            type="button"
                            data-testid={`tune-reach-up-${item.id}`}
                            aria-label={`Increase reach for ${item.name}`}
                            disabled={tuning.reachSlider >= 1}
                            onClick={() => {
                              const res = tuneTrackedWeapon(state, item.id, {
                                ...tuning,
                                reachSlider: tuning.reachSlider + TUNING_STEP,
                              });
                              if (res.ok) {
                                onChange();
                                setNotice(`Tuned ${item.name} reach to ${res.tuning?.reachSlider.toFixed(2)}.`);
                              }
                            }}
                            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
                          >
                            <Plus size={15} />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-[#F1EDE2]">
                          Handling ({tuning.handlingSlider >= 0 ? '+' : ''}{tuning.handlingSlider.toFixed(2)})
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-testid={`tune-handling-down-${item.id}`}
                            aria-label={`Decrease handling for ${item.name}`}
                            disabled={tuning.handlingSlider <= -1}
                            onClick={() => {
                              const res = tuneTrackedWeapon(state, item.id, {
                                ...tuning,
                                handlingSlider: tuning.handlingSlider - TUNING_STEP,
                              });
                              if (res.ok) {
                                onChange();
                                setNotice(`Tuned ${item.name} handling to ${res.tuning?.handlingSlider.toFixed(2)}.`);
                              }
                            }}
                            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
                          >
                            <Minus size={15} />
                          </button>
                          <button
                            type="button"
                            data-testid={`tune-handling-up-${item.id}`}
                            aria-label={`Increase handling for ${item.name}`}
                            disabled={tuning.handlingSlider >= 1}
                            onClick={() => {
                              const res = tuneTrackedWeapon(state, item.id, {
                                ...tuning,
                                handlingSlider: tuning.handlingSlider + TUNING_STEP,
                              });
                              if (res.ok) {
                                onChange();
                                setNotice(`Tuned ${item.name} handling to ${res.tuning?.handlingSlider.toFixed(2)}.`);
                              }
                            }}
                            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center disabled:opacity-40"
                          >
                            <Plus size={15} />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] rf-nums text-[#DCE6E6] pt-1 border-t border-white/10">
                        <span>DMG {resolved.stats.weaponDamage}</span>
                        <span>RNG {resolved.stats.weaponRange}</span>
                        <span>ACC {Math.round(resolved.stats.weaponAccuracy * 100)}%</span>
                        <span>CD {resolved.stats.weaponCooldown}s</span>
                        <span>WT {resolved.stats.weightKg}kg</span>
                      </div>
                      {resolved.tradeoffs.length > 0 && (
                        <p className="text-[11px] text-[#9BE3B2]">
                          {resolved.tradeoffs[resolved.tradeoffs.length - 1]}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Rename Heirloom Form */}
                  {isRenaming && (
                    <div
                      data-testid={`rename-panel-${item.id}`}
                      className="rounded-xl bg-[#162227] border border-[#E8AD55]/30 p-2.5 space-y-2"
                    >
                      <label className="block text-[11px] font-bold text-[#F1EDE2]" htmlFor={`rename-input-${item.id}`}>
                        Custom Heirloom Name ({HEIRLOOM_NAME_MIN}–{HEIRLOOM_NAME_MAX} chars)
                      </label>
                      <input
                        id={`rename-input-${item.id}`}
                        type="text"
                        maxLength={HEIRLOOM_NAME_MAX}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        placeholder="e.g. Ironhearth Fang"
                        className="w-full min-h-[44px] rounded-xl border border-white/20 bg-[#0F171A] px-3 text-sm text-[#F1EDE2]"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          data-testid={`save-rename-${item.id}`}
                          onClick={() => {
                            const res = renameTrackedHeirloom(state, item.id, renameDraft);
                            if (res.ok && res.name) {
                              onChange();
                              setRenamingId(null);
                              setRenameDraft('');
                              setNotice(`Renamed heirloom to "${res.name}".`);
                            } else {
                              setNotice(res.reason ?? 'Could not rename heirloom.');
                            }
                          }}
                          className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold"
                        >
                          Save Name
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(null);
                            setRenameDraft('');
                          }}
                          className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Salvage Raider Gear for Blueprint */}
      <div
        data-testid="raider-salvage-section"
        className="rounded-xl bg-[#141F24] border border-white/10 p-3 space-y-2"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#8EE1FA]">
            <Recycle size={14} aria-hidden="true" />
            <span>Salvage Raider Gear for Blueprint</span>
          </div>
          <span className="rf-nums text-[11px] text-[#DCE6E6]">
            {unlockedParts.length} parts · {weaponBlueprints.length} blueprints
          </span>
        </div>
        <p className="text-[11px] text-[#A8BCBE] leading-relaxed">
          Dismantle one stored weapon to recover Steel and Wood scrap and reverse-engineer its modular parts into your Clan Blueprint library.
        </p>

        {salvageable.length > 0 ? (
          <select
            aria-label="Stored weapon to salvage"
            value={activeSalvageWeapon}
            onChange={(e) => setSalvagePick(e.target.value as WeaponType)}
            className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#11191C] px-2 text-sm text-[#F1EDE2]"
          >
            {salvageable.map((opt) => (
              <option key={opt.weapon} value={opt.weapon}>
                {opt.name} ({opt.count} in armory stash)
              </option>
            ))}
          </select>
        ) : (
          <p className="text-[11px] text-[#FFCA80]">
            No stored weapons available in the armory stash to salvage.
          </p>
        )}

        <button
          type="button"
          data-testid="salvage-raider-gear-btn"
          disabled={!activeSalvageWeapon || !salvageCrafter}
          onClick={() => {
            if (!activeSalvageWeapon) return;
            const res = salvageStoredWeaponForBlueprint(state, activeSalvageWeapon, salvageCrafter?.id);
            if (res.ok) {
              onChange();
              const bpNote = res.blueprint ? ` · Blueprint: ${res.blueprint.name}` : '';
              setNotice(
                `${res.crafterName} salvaged ${WEAPONS[activeSalvageWeapon].name} (+${res.scrapRecovered?.steel ?? 0} steel, +${res.scrapRecovered?.wood ?? 0} wood${bpNote}).`
              );
            } else {
              setNotice(res.reason ?? 'Salvage unavailable.');
            }
          }}
          className="w-full min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold disabled:opacity-45 inline-flex items-center justify-center gap-1.5"
        >
          <Recycle size={14} aria-hidden="true" />
          <span>
            {activeSalvageWeapon
              ? `Salvage ${WEAPONS[activeSalvageWeapon].name} for Blueprint`
              : 'Salvage Raider Gear for Blueprint (No Gear)'}
          </span>
        </button>
        {activeSalvageWeapon && !salvageCrafter && (
          <p className="text-[11px] text-[#FFCA80]">Needs an able colonist at camp to salvage gear.</p>
        )}
      </div>

      {/* Wave 34 Track 3: RimWorld Layered Armor & Shield Belt Forge */}
      <div
        data-testid="wave34-armory-power-forge"
        className="rounded-xl bg-[#131E23] border border-[#71BD88]/30 p-3 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#9BE3B2]">
            <Shield size={14} aria-hidden="true" />
            <span>RimWorld Layered Armor &amp; Shield Belt Forge</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 rf-nums text-[11px]">
            <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/15 text-[#F1EDE2]">
              Bench: {armoryPowerVm.workbenches.highestTierLabel}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/15 text-[#D8E5E6]">
              Stock {armoryPowerVm.stockpileTotals.total} · Queue {armoryPowerVm.activeOrders.length}
            </span>
          </div>
        </div>

        <p className="text-[11px] text-[#A8BCBE] leading-relaxed">
          Compare all 10 RimWorld weapons from Smithy Forge to Machining Table and Fabrication Bench, inspect layered Sharp/Blunt/Heat armor coverage, and dispatch paid crafting orders with real materials.
        </p>

        {/* Quality Preview & Colony Resource Snapshot */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl bg-[#0F171A] border border-white/10 p-2.5">
          <div className="min-w-0 space-y-0.5">
            <label
              htmlFor="wave34-quality-preview"
              className="block text-[11px] font-bold uppercase tracking-wide text-[#E8AD55]"
            >
              Quality Multiplier Preview ({armoryPowerVm.previewQualityLabel} · {armoryPowerVm.previewQualityMultiplier.toFixed(2)}×)
            </label>
            <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] rf-nums text-[#C9D8D9]">
              <span>Wood {Math.floor(armoryPowerVm.resources.wood)}</span>
              <span>Steel {Math.floor(armoryPowerVm.resources.steel)}</span>
              <span>Cloth {Math.floor(armoryPowerVm.resources.cloth)}</span>
              <span>Chemfuel {Math.floor(armoryPowerVm.resources.chemfuel)}</span>
              <span>Components {Math.floor(armoryPowerVm.resources.component)}</span>
            </div>
          </div>
          <select
            id="wave34-quality-preview"
            aria-label="Preview craft quality tier"
            value={armoryPreviewQuality}
            onChange={(e) => setArmoryPreviewQuality(e.target.value as QualityTier)}
            className="w-full sm:w-auto min-h-[44px] rounded-xl border border-white/15 bg-[#162227] px-2.5 text-xs font-bold text-[#F1EDE2]"
          >
            {armoryPowerVm.qualityOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label} ({opt.statMultiplier.toFixed(2)}×)
              </option>
            ))}
          </select>
        </div>

        {armoryNotice && (
          <p
            role="status"
            data-testid="wave34-armory-notice"
            className="rounded-lg bg-[#1A2A2D] border border-[#71BD88]/35 px-2.5 py-1.5 text-[11px] text-[#BCEFD0]"
          >
            {armoryNotice}
          </p>
        )}

        {/* Active Paid Forge Queue */}
        {armoryPowerVm.activeOrders.length > 0 && (
          <div data-testid="wave34-active-orders" className="rounded-xl bg-[#0F171A] border border-white/10 p-2.5 space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#E8AD55]">
              Active Armory Forge Orders ({armoryPowerVm.activeOrders.length})
            </div>
            <ul className="space-y-1.5">
              {armoryPowerVm.activeOrders.map((ord) => (
                <li
                  key={ord.orderId}
                  className="rounded-lg bg-[#152025] border border-white/10 px-2.5 py-1.5 space-y-1"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[11px]">
                    <strong className="text-[#F1EDE2]">
                      #{ord.slotNumber} · {ord.itemName}
                    </strong>
                    <span className="rf-nums text-[#C9D8D9]">
                      {ord.progressPct}% · ~{ord.workSecondsRemaining}s left
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#71BD88]"
                      style={{ width: `${ord.progressPct}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 10-Weapon Smithy -> Machining -> Fabrication Comparison */}
        <div data-testid="wave34-weapon-comparison" className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#FFD584]">
              <Swords size={13} aria-hidden="true" />
              <span>10-Weapon Forge Comparison · Smithy → Machining → Fabrication</span>
            </div>
            <span className="rf-nums text-[11px] text-[#C9D8D9]">
              Quality {armoryPowerVm.previewQualityLabel} ({armoryPowerVm.previewQualityMultiplier.toFixed(2)}×)
            </span>
          </div>

          {armoryPowerVm.weaponsByTier.map((group) => (
            <div
              key={group.tier}
              data-testid={`wave34-weapon-tier-${group.tier}`}
              className="rounded-xl bg-[#0F171A] border border-white/10 p-2.5 space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#F1EDE2]">
                  {group.benchReady ? (
                    <CheckCircle2 size={12} aria-hidden="true" className="text-[#86d9a8]" />
                  ) : (
                    <Lock size={12} aria-hidden="true" className="text-[#FFCA80]" />
                  )}
                  <span>{group.label}</span>
                </div>
                <span className="text-[10px] uppercase tracking-wide text-[#9EB2B4]">
                  {group.items.length} {group.items.length === 1 ? 'weapon' : 'weapons'} · {group.benchReady ? 'Bench Ready' : 'Bench Required'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {group.items.map((w) => (
                  <div
                    key={w.id}
                    data-testid={`wave34-weapon-card-${w.id}`}
                    className="rounded-xl bg-[#152025] border border-white/10 p-2.5 space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                        <strong className="text-xs text-[#F1EDE2]">{w.name}</strong>
                        <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/10 text-[#D8E5E6] w-fit">
                          {w.combatRole} · {w.damageTypeLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] rf-nums text-[#D8E5E6]">
                        <span>Damage {w.damage}</span>
                        <span>AP {w.armorPenetrationPct}%</span>
                        <span>Stopping {w.stoppingPower.toFixed(1)}</span>
                        <span>Burst {w.burstCount}×</span>
                        <span>Quality {w.qualityMultiplier.toFixed(2)}×</span>
                        <span>DPS {w.dps}</span>
                      </div>

                      <div className="text-[11px] rf-nums text-[#B4C8CA]">
                        Cost: <strong className="text-[#F1EDE2]">{w.costSummary}</strong> · ~{w.workSeconds}s
                      </div>
                      {w.blockReason && (
                        <div className="text-[10px] text-[#FFCA80]">{w.blockReason}</div>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid={`wave34-craft-${w.id}`}
                      disabled={!w.canCraft}
                      onClick={() => handleArmoryCraft(w.id)}
                      className="w-full min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-45 disabled:text-slate-400"
                    >
                      {w.canCraft ? `Craft ${w.name}` : `Locked · ${w.name}`}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Layered Armor Progression: Flak -> Recon -> Marine -> Cataphract Power Armor */}
        <div data-testid="wave34-layered-armor" className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#8EE1FA]">
              <Layers size={13} aria-hidden="true" />
              <span>Layered Armor Tiers · Flak → Recon → Marine → Cataphract Power Armor</span>
            </div>
            <span className="text-[11px] text-[#C9D8D9]">Sharp / Blunt / Heat Ratings</span>
          </div>

          {armoryPowerVm.armorTiers.map((group) => (
            <div
              key={group.tier}
              data-testid={`wave34-armor-tier-${group.tier}`}
              className="rounded-xl bg-[#0F171A] border border-white/10 p-2.5 space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <strong className="text-[11px] uppercase tracking-wide text-[#F1EDE2]">
                  {group.label}
                </strong>
                <span className="text-[10px] uppercase tracking-wide text-[#9EB2B4]">
                  {group.items.length} {group.items.length === 1 ? 'piece' : 'pieces'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {group.items.map((armor) => (
                  <div
                    key={armor.id}
                    data-testid={`wave34-armor-card-${armor.id}`}
                    className="rounded-xl bg-[#152025] border border-white/10 p-2.5 space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                        <strong className="text-xs text-[#F1EDE2]">{armor.name}</strong>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-[#D8E5E6] w-fit">
                          {armor.workbenchLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-[#1F3138] text-[#BFE9F7]">
                          Layers: {armor.layerLabels.join(' + ')}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#1F3138] text-[#DCE6E6]">
                          Covers: {armor.coverageLabels.join(', ')}
                        </span>
                        {armor.moveSpeedPenalty > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[#3A2722] text-[#FFD0B8] rf-nums">
                            Move -{armor.moveSpeedPenalty.toFixed(1)}
                          </span>
                        )}
                      </div>

                      {/* Sharp / Blunt / Heat % Bars */}
                      <div className="space-y-1 text-[10px] rf-nums">
                        <div className="space-y-0.5">
                          <div className="flex justify-between text-[#DCE6E6]">
                            <span>Sharp Armor</span>
                            <span>{armor.sharpPct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#71BD88]"
                              style={{ width: `${armor.sharpBarPct}%` }}
                            />
                          </div>
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex justify-between text-[#DCE6E6]">
                            <span>Blunt Armor</span>
                            <span>{armor.bluntPct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#E8AD55]"
                              style={{ width: `${armor.bluntBarPct}%` }}
                            />
                          </div>
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex justify-between text-[#DCE6E6]">
                            <span>Heat Armor</span>
                            <span>{armor.heatPct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#E07A5F]"
                              style={{ width: `${armor.heatBarPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="text-[11px] rf-nums text-[#B4C8CA]">
                        Cost: <strong className="text-[#F1EDE2]">{armor.costSummary}</strong> · ~{armor.workSeconds}s
                      </div>
                      {armor.blockReason && (
                        <div className="text-[10px] text-[#FFCA80]">{armor.blockReason}</div>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid={`wave34-craft-${armor.id}`}
                      disabled={!armor.canCraft}
                      onClick={() => handleArmoryCraft(armor.id)}
                      className="w-full min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-45 disabled:text-slate-400"
                    >
                      {armor.canCraft ? `Craft ${armor.name}` : `Locked · ${armor.name}`}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Energy Shield Belt Card with EMP Pop Warning */}
        <div
          data-testid="wave34-shield-belt-card"
          className="rounded-xl bg-[#0F171A] border border-[#5BC0DE]/40 p-2.5 space-y-2"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#8EE1FA]">
              <Zap size={14} aria-hidden="true" />
              <span>{armoryPowerVm.shieldBelt.name}</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded bg-[#1B333E] text-[#C6EFFB] w-fit">
              {armoryPowerVm.shieldBelt.layerLabel} · {armoryPowerVm.shieldBelt.workbenchLabel}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] rf-nums text-[#DCE6E6]">
            <div className="rounded-lg bg-[#152025] border border-white/10 px-2 py-1.5">
              <div className="text-[10px] uppercase text-[#9EB2B4]">Max Shield Energy</div>
              <strong className="text-[#8EE1FA]">{armoryPowerVm.shieldBelt.maxEnergy} HP</strong>
            </div>
            <div className="rounded-lg bg-[#152025] border border-white/10 px-2 py-1.5">
              <div className="text-[10px] uppercase text-[#9EB2B4]">Recharge Rate</div>
              <strong className="text-[#F1EDE2]">{armoryPowerVm.shieldBelt.rechargePerSecond}/s</strong>
            </div>
            <div className="rounded-lg bg-[#152025] border border-white/10 px-2 py-1.5 col-span-2 sm:col-span-1">
              <div className="text-[10px] uppercase text-[#9EB2B4]">Reset Cooldown</div>
              <strong className="text-[#F1EDE2]">{armoryPowerVm.shieldBelt.resetCooldownSeconds}s</strong>
            </div>
          </div>

          <div
            role="note"
            data-testid="wave34-emp-pop-warning"
            className="rounded-lg bg-[#3A1E1E]/85 border border-[#E07A5F]/50 px-2.5 py-2 flex items-start gap-2 text-[11px] text-[#FFD0C4]"
          >
            <AlertTriangle size={14} aria-hidden="true" className="shrink-0 mt-0.5 text-[#FF9B85]" />
            <div className="space-y-0.5">
              <div className="font-bold">{armoryPowerVm.shieldBelt.empPopWarning}</div>
              <div className="text-[#F2C3B7]">{armoryPowerVm.shieldBelt.meleeOnlyWarning}</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="text-[11px] rf-nums text-[#B4C8CA]">
              Cost: <strong className="text-[#F1EDE2]">{armoryPowerVm.shieldBelt.costSummary}</strong> · ~{armoryPowerVm.shieldBelt.workSeconds}s
              {armoryPowerVm.shieldBelt.blockReason && (
                <div className="text-[10px] text-[#FFCA80] mt-0.5">{armoryPowerVm.shieldBelt.blockReason}</div>
              )}
            </div>
            <button
              type="button"
              data-testid="wave34-craft-shield-belt"
              disabled={!armoryPowerVm.shieldBelt.canCraft}
              onClick={() => handleArmoryCraft('shield_belt')}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-45 disabled:text-slate-400 shrink-0"
            >
              {armoryPowerVm.shieldBelt.canCraft ? 'Craft Shield Belt' : 'Locked · Shield Belt'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
