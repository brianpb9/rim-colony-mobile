import { useState } from 'react';
import {
  Award,
  Hammer,
  Minus,
  Pencil,
  Plus,
  Recycle,
  SlidersHorizontal,
  Sparkles,
  Swords,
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

export function WeaponOrders({ state, onChange }: { state: GameState; onChange: () => void }) {
  const [weapon, setWeapon] = useState<WeaponType>('knife');
  const [fitted, setFitted] = useState(false);
  const [notice, setNotice] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [tuningOpenId, setTuningOpenId] = useState<string | null>(null);
  const [salvagePick, setSalvagePick] = useState<WeaponType | ''>('');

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
    </section>
  );
}
