import { HELMETS, WEAPONS } from '../constants';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { addFloatingText, addThought, canAfford, getPawnImpairment, haptic, movePawnAlongPath, spendResources } from '../engine';
import { sound } from '../sound';
import { sendStock } from './stockDelivery';
import { findPath, isTileWalkable } from '../pathfinding';
import type { GameState, HelmetKind, Pawn, ResourceType, Tile, WeaponType } from '../types';
import { learnFromWork } from '../social/learning';
import { emitLiving } from './living';
import {
  evaluateWorkshopEnvironment,
  getColonyToolQuality,
  type ColonyToolQualityEval,
  type WorkshopEnvironmentEval,
} from '../production/materialChains15';
import {
  buildWeaponModularComponents,
  salvageGearForBlueprint,
} from '../production/modularCraft';
import {
  archiveTrackedItem,
  equipTrackedItem,
  listTrackedItems,
  recordWeaponKillDeed,
  registerCraftedItem,
  RIM_QUALITY_LABELS,
  rollRimQualityTier,
  unequipTrackedItem,
  type RimQualityTier,
  type TrackedItem,
} from '../production/itemLineage';
import {
  getColonyManualCraftBonus,
  type ColonyManualCraftBonus,
} from '../production/supplyLogistics15';

export const ORDER_LIMIT = 5;
export const recipes = Object.values(WEAPONS).filter(w => w.craftCost);
export type WeaponOrder = {
  id: number;
  weapon: WeaponType;
  work: number;
  fitted?: boolean;
  decision?: string;
  boosted?: boolean;
  autoQuota?: boolean;
  blueprintId?: string;
  customName?: string;
  inspired?: boolean;
};
export type WeaponOrders = { serial: number; items: WeaponOrder[]; fits?: Fit[] };
type Fit = {
  id: number;
  weapon: WeaponType;
  maker: string;
  holder?: string;
  points: 2 | 4 | 6;
  qualityTier?: RimQualityTier;
  trackedItemId?: string;
  makersMark?: string;
};

// The finishing builder sets the grade before earning practice for this piece.
export function fitPoints(p: Pawn): Fit['points'] {
  const score = p.skills.construction * getPawnImpairment(p).workMult +
    (p.rest >= 65 ? 1 : p.rest < 40 ? -2 : 0) + (p.mood >= 70 ? 1 : p.mood < 40 ? -2 : 0);
  return score >= 11 ? 6 : score >= 7 ? 4 : 2;
}

export const fitLabel = (points: Fit['points']) =>
  (points === 6 ? 'Precision' : points === 4 ? 'Balanced' : 'Hand-fit') + ' · +' + points + ' accuracy';

// Marks describe existing weapons, never extra inventory. Validate old/imported
// data against both the owner and the number actually present in the stash.
export function fitsFor(s: GameState, weapon: WeaponType): Fit[] {
  const q = s.weaponOrders;
  if (!Array.isArray(q?.fits) || !Number.isSafeInteger(q.serial) || !recipes.some(r => r.id === weapon)) return [];
  const ids = new Set<number>();
  const holders = new Set<string>();
  let stored = s.weaponStash?.[weapon] ?? 0;
  return q.fits.filter(f => {
    if (!f || !Number.isSafeInteger(f.id) || f.id <= 0 || f.id > q.serial || ids.has(f.id) ||
        typeof f.maker !== 'string' || ![2,4,6].includes(f.points)) return false;
    ids.add(f.id);
    if (f.weapon !== weapon) return false;
    if (f.holder === undefined) return stored-- > 0;
    if (holders.has(f.holder) || !s.pawns.some(p => p.id === f.holder && p.faction === 'colony' &&
        !p.dead && p.weapon === weapon)) return false;
    holders.add(f.holder);
    return true;
  }).sort((a,b) => b.points - a.points);
}

export function fitBonus(s: GameState, p: Pawn) {
  if (!s.weaponOrders?.fits?.length || p.dead || p.faction !== 'colony') return 0;
  return (fitsFor(s,p.weapon).find(f => f.holder === p.id)?.points ?? 0) / 100;
}

// Called after availability is checked, before the atomic stash transfer.
// An equipped copy keeps its mark and single-custody lineage through borrowing, returns and save/load.
export function onWeaponSwap(s: GameState, p: Pawn, incoming: WeaponType) {
  if (incoming === p.weapon) return;
  let matchedFit: Fit | undefined;
  if (s.weaponOrders?.fits?.length) {
    const outgoing = fitsFor(s,p.weapon).find(f => f.holder === p.id);
    const best = fitsFor(s,incoming).find(f => f.holder === undefined);
    if (outgoing) delete outgoing.holder;
    if (best) {
      best.holder = p.id;
      matchedFit = best;
    }
  }
  // Sync single-custody TrackedItem lineage if any heirloom weapons exist in this colony.
  if (s.itemLineage?.it?.length) {
    const heldTracked = listTrackedItems(s, { category: 'weapon', holderId: p.id })
      .find(i => i.baseKind === p.weapon);
    if (heldTracked) unequipTrackedItem(s, heldTracked.id, s.day);
    if (incoming !== 'fists') {
      const storedPool = listTrackedItems(s, { category: 'weapon', location: 'colony_storage' })
        .filter(i => i.baseKind === incoming);
      const exactFitItem = matchedFit
        ? storedPool.find(
            i =>
              (matchedFit!.trackedItemId && i.id === matchedFit!.trackedItemId) ||
              i.weaponOrderId === matchedFit!.id
          )
        : undefined;
      const storedTracked =
        exactFitItem ?? storedPool.sort((a, b) => b.renownScore - a.renownScore)[0];
      if (storedTracked) {
        if (matchedFit && !matchedFit.trackedItemId) {
          matchedFit.trackedItemId = storedTracked.id;
          if (storedTracked.qualityTier) matchedFit.qualityTier = storedTracked.qualityTier;
          if (storedTracked.makersMark) matchedFit.makersMark = storedTracked.makersMark;
        }
        equipTrackedItem(s, storedTracked.id, p, s.day);
      }
    }
  }
}

export function benchSeconds(weapon: WeaponType, fitted = false) {
  const cost = WEAPONS[weapon].craftCost;
  const seconds = 3 + Math.ceil(((cost?.wood ?? 0) + (cost?.steel ?? 0)) / 6);
  return fitted ? Math.ceil(seconds * 1.75) : seconds;
}

export function price(weapon: WeaponType) {
  return Object.entries(WEAPONS[weapon].craftCost ?? {}).map(([k, n]) => n + ' ' + k).join(' · ');
}

// An older save has no queue. Never infer permission from a saved worker's job alone.
export function weaponQueue(s: GameState) {
  const q = s.weaponOrders;
  if (!q || !Number.isSafeInteger(q.serial) || q.serial < 0 || !Array.isArray(q.items) ||
      q.items.length > ORDER_LIMIT || !q.items.every((o, i) => o && Number.isSafeInteger(o.id) &&
        o.id > (i ? q.items[i-1].id : 0) && o.id <= q.serial && recipes.some(r => r.id === o.weapon) &&
        (o.fitted === undefined || typeof o.fitted === 'boolean') && Number.isFinite(o.work) && o.work >= 0 && o.work < benchSeconds(o.weapon, o.fitted))) return [];
  return q.items;
}

function shortage(s: GameState, items: WeaponType[]) {
  const need: Partial<Record<ResourceType, number>> = {};
  for (const weapon of items) {
    const def = recipes.find(r => r.id === weapon);
    if (!def?.craftCost) return 'Select a weapon first.';
    if (def.requiresTech && !s.research.unlocked[def.requiresTech]) return 'Research Composite Armory first.';
    for (const k of Object.keys(def.craftCost) as ResourceType[]) {
      need[k] = (need[k] ?? 0) + def.craftCost[k]!;
    }
  }
  const missing: string[] = [];
  for (const key of Object.keys(need) as ResourceType[]) {
    const stock = s.resources[key];
    const gap = need[key]! - (Number.isFinite(stock) ? Math.floor(stock) : 0);
    if (gap > 0) missing.push(gap + ' ' + key);
  }
  return missing.length ? 'Need ' + missing.join(' and ') + ' more.' : '';
}

function usable(t: Tile) {
  return (t.structure?.type === 'table'||t.structure?.type==='forge') && t.structure.hp > 0 && !t.fire && !t.blueprint &&
    t.designation !== 'deconstruct';
}

function free(s: GameState, t: Tile, worker?: Pawn) {
  return !s.pawns.some(p => p !== worker && !p.dead && isAtCamp(p) && p.job.type !== 'idle' &&
    p.job.targetX === t.x && p.job.targetY === t.y);
}

const tables = (s: GameState) => [...(getColonyIndex(s).structureTiles.forge??[]),...(getColonyIndex(s).structureTiles.table ?? [])].filter(usable);
const stop = (p: Pawn) => { p.job = { type: 'idle', label: 'Idle' }; p.path = []; };

export function orderBlock(s: GameState, weapon: WeaponType) {
  const queue = weaponQueue(s);
  if (queue.length >= ORDER_LIMIT) return 'Finish or cancel an order first.';
  const problem = shortage(s, [...queue.map(q => q.weapon), weapon]);
  if (problem) return problem;
  return tables(s).length ? '' : 'Build a forge or dining table first.';
}

export function queueWeapon(
  s: GameState,
  weapon: WeaponType,
  fitted = false,
  options?: {
    boosted?: boolean;
    autoQuota?: boolean;
    blueprintId?: string;
    customName?: string;
    inspired?: boolean;
  }
) {
  if (orderBlock(s, weapon)) return false;
  const items = weaponQueue(s);
  const serial = (items === s.weaponOrders?.items ? s.weaponOrders.serial : 0) + 1;
  if (!Number.isSafeInteger(serial)) return false;
  const nextOrder: WeaponOrder = {
    id: serial,
    weapon,
    work: 0,
    ...(fitted ? { fitted } : {}),
    ...(options?.boosted ? { boosted: true } : {}),
    ...(options?.autoQuota ? { autoQuota: true } : {}),
    ...(options?.blueprintId ? { blueprintId: options.blueprintId } : {}),
    ...(options?.customName?.trim() ? { customName: options.customName.trim().slice(0, 42) } : {}),
    ...(options?.inspired ? { inspired: true } : {}),
  };
  s.weaponOrders = { ...(items === s.weaponOrders?.items ? s.weaponOrders : {}), serial,
    items: [...items, nextOrder] };
  for (const p of s.pawns) if (p.job.type === 'idle' && p.roles.builder && availableForAssignment(s,p)) {
    p.idleWaitUntil = 0;
  }
  return true;
}

/** 1-tap `!` priority boost for any queued weapon order. */
export function boostWeaponOrder(s: GameState, id: number, boosted?: boolean): boolean {
  const queue = weaponQueue(s);
  const order = queue.find(q => q.id === id);
  if (!order) return false;
  const next = boosted === undefined ? !order.boosted : boosted;
  if (next) order.boosted = true;
  else delete order.boosted;
  if (next) {
    for (const p of s.pawns) if (p.job.type === 'idle' && p.roles.builder && availableForAssignment(s,p)) {
      p.idleWaitUntil = 0;
    }
  }
  return true;
}

export function cancelWeaponOrder(s: GameState, id: number) {
  const queue = weaponQueue(s);
  const index = queue.findIndex(q => q.id === id);
  if (index < 0) return false;
  queue.splice(index, 1);
  for (const p of s.pawns) if (p.job.type === 'craft_weapon' && p.job.weaponOrder === id) stop(p);
  return true;
}

function builder(s: GameState, p: Pawn) {
  return availableForAssignment(s,p) && !p.drafted && p.roles.builder && p.priorities?.builder !== 0;
}

function safe(s: GameState, p: Pawn) {
  return builder(s,p) && !p.carrying && !p.bleeding && p.hp >= p.maxHp * .35 &&
    p.food > 24 && p.rest > 22 && p.mentalBreakUntil <= s.gameTime &&
    !s.pendingRaidNegotiation && !s.defense && !getColonyIndex(s).fireTiles.length &&
    !s.pawns.some(q => !q.dead && isAtCamp(q) && (q.faction === 'colony' ? q.downed || q.bleeding > 0 :
      (q.faction === 'raider' || q.faction === 'animal') && !q.downed && !q.fleeing));
}

export function benchWorker(s: GameState, id: number) {
  return s.pawns.find(p => p.job.type === 'craft_weapon' && p.job.weaponOrder === id && builder(s,p));
}

export function benchStatus(s: GameState, order: WeaponOrder) {
  const problem = shortage(s, [order.weapon]);
  if (problem) return problem;
  const sites = tables(s);
  if (!sites.length) return 'Waiting for a forge or dining table.';
  const p = benchWorker(s, order.id);
  if (p) return p.name + (p.path.length ? ' is walking to the table.' : ' is crafting.') +
    (order.fitted ? ' Expected finish: ' + fitLabel(fitPoints(p)) + '.' : '');
  if (!s.pawns.some(q => builder(s,q))) return 'Enable Building for a colonist.';
  if (!s.pawns.some(q => safe(s,q))) return 'Waiting for a safe shift.';
  if (!sites.some(t => free(s,t))) return 'Waiting for a free table.';
  return 'Waiting for a builder with a route to the table.';
}

export function availableWeaponOrder(s: GameState, p: Pawn) {
  const queue = weaponQueue(s);
  // Respect 1-tap `!` boosted orders ahead of standard FIFO queue without reordering IDs.
  const first = queue.find(o => o.boosted) ?? queue[0];
  if (first && p.job.type === 'idle' && safe(s,p) && !benchWorker(s,first.id) &&
      !shortage(s, [first.weapon]) && tables(s).some(t => free(s,t))) return first;
}

/** Inspect real CDDA tool quality, workshop lighting/heat, and manual mastery modifiers for weapon forging. */
export function getWeaponCraftModifiers(
  s: GameState,
  tile?: Tile,
  pawn?: Pawn
): {
  tool: ColonyToolQualityEval;
  env: WorkshopEnvironmentEval;
  manual: ColonyManualCraftBonus;
  speedMult: number;
} {
  const benchKind = tile?.structure?.type === 'forge' ? 'forge' : 'table';
  const tool = getColonyToolQuality(s, benchKind === 'forge' ? 'FORGE' : 'HAMMER', pawn);
  const env = evaluateWorkshopEnvironment(s, tile, pawn, benchKind);
  const manual = getColonyManualCraftBonus(s, 'construction');
  const masteryMult = manual.lostMasteryPenalty > 0 ? 1 - manual.lostMasteryPenalty : 1;
  return {
    tool,
    env,
    manual,
    speedMult: Number((tool.speedMult * env.speedMult * masteryMult).toFixed(3)),
  };
}

const near = (p: Pawn, t: Tile) => Math.hypot(p.x - t.x - .5, p.y - t.y - .5) <= 1.55;
const orderPlan = (o: WeaponOrder) => 'bench-' + o.id;

export function startWeaponOrder(s: GameState, p: Pawn, id: number) {
  const o = availableWeaponOrder(s,p);
  if (!o || o.id !== id) return false;
  const rankSite = (t: Tile) => Math.hypot(t.x + .5 - p.x, t.y + .5 - p.y) - (t.structure?.type === 'forge' ? 6 : 0);
  for (const t of tables(s).sort((a,b) => rankSite(a) - rankSite(b))) {
    if (!free(s,t)) continue;
    const path = findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true, faction:'colony'});
    if ((!path.length && !near(p,t)) || path.some(pt => s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)]?.fire)) continue;
    p.path = path;
    p.job = { type:'craft_weapon', weaponOrder:id, label:'Making ' + WEAPONS[o.weapon].name,
      targetX:t.x, targetY:t.y, progress:o.work, progressMax:benchSeconds(o.weapon, o.fitted) };
    o.decision = emitLiving(s,{kind:'decision',plan:orderPlan(o),actor:p.id,x:t.x,y:t.y,
      text:'I’ll make a ' + WEAPONS[o.weapon].name + ' at the '+(t.structure?.type==='forge'?'forge.':'table.'),
      why: o.boosted ? 'Priority boosted order.' : o.autoQuota ? 'Colony armory auto-supply quota.' : 'The player ordered it.',
      next:'Use ' + price(o.weapon) + ' and prepare it for storage.'});
    return true;
  }
  return false;
}

export function stepWeaponOrder(s: GameState, p: Pawn, dt: number, rate: number) {
  const j = p.job;
  if (j.type !== 'craft_weapon') return;
  const queue = weaponQueue(s);
  const idx = queue.findIndex(x => x.id === j.weaponOrder);
  const o = idx >= 0 ? queue[idx] : undefined;
  const t = s.tiles[j.targetY ?? -1]?.[j.targetX ?? -1];
  const isFrontOrBoosted = idx === 0 || Boolean(o?.boosted);
  if (!o || !isFrontOrBoosted || !safe(s,p) || benchWorker(s,o.id) !== p ||
      !t || !usable(t) || !free(s,t,p) || shortage(s, [o.weapon])) return stop(p);
  if (!near(p,t)) {
    const next = p.path[0];
    const step = next && s.tiles[Math.floor(next.y)]?.[Math.floor(next.x)];
    if (!step || !isTileWalkable(step) || step.fire) {
      const reroute = findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true, faction:'colony'});
      if (!reroute.length || reroute.some(pt => s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)]?.fire)) return stop(p);
      p.path = reroute;
    }
    movePawnAlongPath(s,p,dt);
    return;
  }
  p.path = [];
  const mods = getWeaponCraftModifiers(s, t, p);
  const work = o.work + dt * rate * (t.structure?.type==='forge'?1.25:1) * mods.speedMult * (1 + .035 * p.skills.construction);
  if (work < benchSeconds(o.weapon, o.fitted)) {
    o.work = j.progress = work;
    return;
  }
  // Pay only at completion. Legacy instant crafting also credits the armory,
  // so use the common resource debit here and give the parcel sole custody.
  const before = s.weaponStash?.[o.weapon] ?? 0;
  const cost = WEAPONS[o.weapon].craftCost;
  if (!cost || !canAfford(s,cost)) return stop(p);
  spendResources(s,cost);
  queue.splice(idx, 1);
  stop(p);
  const name = WEAPONS[o.weapon].name;
  const points = o.fitted ? fitPoints(p) : undefined;

  // Living Heirloom Forge: 7-tier RimWorld quality + Inspiration + Maker's Mark + modular provenance!
  const naturalInspiration =
    !o.inspired &&
    p.mood >= 88 &&
    p.skills.construction >= 9 &&
    ((o.id * 31 + Math.floor(s.day) * 17) % 10 === 0);
  const deterministicRoll = (((o.id * 73 + Math.floor(s.day) * 19 + p.skills.construction * 11) % 100) / 100);
  const qualityRoll = rollRimQualityTier({
    skill: p.skills.construction,
    roomBonus: mods.env.roomQualityBonus + (t.structure?.type === 'forge' ? 0.35 : 0),
    toolBonus: mods.tool.qualityBonus,
    darknessPenalty: mods.env.darknessPenalty,
    injuryPenalty: mods.env.injuryPenalty,
    mood: p.mood,
    rest: p.rest,
    inspired: Boolean(o.inspired || naturalInspiration),
    manualFloor: mods.manual.qualityFloorBonus,
    roll: deterministicRoll,
  });

  // Register single-custody TrackedItem provenance for fitted, blueprint, forge-crafted, or Excellent+ pieces.
  let trackedItem: TrackedItem | undefined;
  const shouldRegisterLineage =
    Boolean(o.fitted || o.blueprintId || o.customName || t.structure?.type === 'forge' || qualityRoll.tierIndex >= 4);
  if (shouldRegisterLineage) {
    const modular = buildWeaponModularComponents(s, o.weapon, o.blueprintId);
    const tierLabel = RIM_QUALITY_LABELS[qualityRoll.qualityTier];
    const itemTitle = o.customName || `${tierLabel} ${name}`;
    const makersMark = `Forged by ${p.name} · Day ${s.day}${qualityRoll.inspired ? ' (Inspired)' : ''}`;
    const materialsUsed: Record<string, number> = {};
    for (const [k, v] of Object.entries(cost)) {
      if (typeof v === 'number' && v > 0) materialsUsed[k] = v;
    }
    trackedItem = registerCraftedItem(s, {
      category: 'weapon',
      baseKind: o.weapon,
      name: itemTitle,
      blueprintId: modular.blueprintId,
      makerId: p.id,
      makerName: p.name,
      craftedDay: s.day,
      quality: qualityRoll.legacyQuality,
      qualityTier: qualityRoll.qualityTier,
      makersMark,
      inspired: qualityRoll.inspired,
      materialOrigin: modular.materialOrigin,
      weaponOrderId: o.id,
      materialsUsed,
      components: modular.components,
      maxCondition: Math.round(100 * qualityRoll.durabilityMult),
    });
  }

  const label = points ? name + ' · ' + fitLabel(points) : name;
  const shipping = sendStock(s,p,label,{weapon:{id:o.id, weapon:o.weapon, maker:p.name, points}});
  // Attach lineage metadata onto the Fit record when delivered locally.
  if (trackedItem && points && s.weaponOrders?.fits?.length) {
    const fit = s.weaponOrders.fits.find(f => f.id === o.id);
    if (fit) {
      fit.qualityTier = qualityRoll.qualityTier;
      fit.trackedItemId = trackedItem.id;
      fit.makersMark = trackedItem.makersMark;
    }
  }
  if (points) {
    learnFromWork(s,p,'construction',.30 * mods.manual.learningMult,'fit-' + o.weapon);
    addThought(p,'bench_pride','Proud of my ' + name,points / 2,120,s.gameTime);
  }
  sound.play('build');
  haptic(18,s);
  addFloatingText(s,p.x,p.y-.5,shipping ? name+' ready' : '+1 ' + (trackedItem ? trackedItem.name : name),'#fbbf24');
  emitLiving(s,{kind:'effect',plan:orderPlan(o),decision:o.decision,actor:p.id,x:t.x,y:t.y,
    text:p.name + (shipping ? ' finished a ' + label + '. Awaiting pickup.' : ' stored a ' + (trackedItem ? trackedItem.name : label) + ' in the Armory.'),
    before:String(before),after:shipping?'Awaiting pickup':String(before + 1)});
}

export function getCraftedHeirlooms(s: GameState): TrackedItem[] {
  return listTrackedItems(s, { category: 'weapon' });
}

export function getPawnEquippedHeirloom(s: GameState, p: Pawn): TrackedItem | undefined {
  return listTrackedItems(s, { category: 'weapon', holderId: p.id })[0];
}

export function recordHeirloomCombatKill(
  s: GameState,
  attacker: Pawn,
  targetLabel: string
): { ok: boolean; item?: TrackedItem } {
  const held = getPawnEquippedHeirloom(s, attacker);
  if (!held) return { ok: false };
  return recordWeaponKillDeed(s, held.id, attacker, targetLabel, s.day);
}

export function salvageRaiderWeapon(
  s: GameState,
  crafter: Pawn,
  weapon: WeaponType,
  factionOrigin?: string
) {
  return salvageGearForBlueprint(s, crafter, {
    name: WEAPONS[weapon]?.name ?? weapon,
    category: 'weapon',
    baseWeapon: weapon,
    factionOrigin,
    saveClanBlueprint: true,
  });
}

/** Starter weapons that Autopilot colonies should organically upgrade at a built forge or bench. */
export const STARTER_WEAPON_TYPES: ReadonlySet<WeaponType> = new Set([
  'fists',
  'club',
  'knife',
  'pistol',
  'bow',
]);

/** Workshop firearm tiers eligible for autonomous Living Heirloom forging. */
export const HEIRLOOM_TIER_WEAPONS: ReadonlySet<WeaponType> = new Set([
  'charge_rifle',
  'smg',
  'rifle',
]);

/** Reports whether the colony has an intact, usable forge or dining-table bench for weapon orders. */
export function hasWeaponCraftStation(s: GameState): {
  hasForge: boolean;
  hasTable: boolean;
  any: boolean;
} {
  const sites = tables(s);
  const hasForge = sites.some(t => t.structure?.type === 'forge');
  const hasTable = sites.some(t => t.structure?.type === 'table');
  return { hasForge, hasTable, any: sites.length > 0 };
}

/**
 * Selects the best unlocked workshop weapon affordable within spare wood/steel reserves
 * (above Combat-Readiness Steel Shield) without double-pledging existing orders.
 */
export function selectAutoHeirloomWeapon(
  s: GameState,
  spareWood: number,
  spareSteel: number,
  options?: { allowStarterFallback?: boolean }
): WeaponType | null {
  const candidates: WeaponType[] = [];
  if (s.research.unlocked.armory) {
    candidates.push('charge_rifle', 'smg');
  }
  candidates.push('rifle');
  if (options?.allowStarterFallback) {
    candidates.push('pistol', 'knife', 'bow', 'club');
  }
  for (const w of candidates) {
    const cost = WEAPONS[w]?.craftCost;
    if (!cost) continue;
    if ((cost.wood ?? 0) <= spareWood && (cost.steel ?? 0) <= spareSteel && !orderBlock(s, w)) {
      return w;
    }
  }
  return null;
}

/**
 * Queues a real paid, fitted autonomous workshop weapon order through weaponOrders.ts
 * so completion organically mints a Living Heirloom Weapon with Maker's Mark & 7-tier quality.
 */
export function queueAutoHeirloomWeapon(
  s: GameState,
  weapon: WeaponType,
  options?: { boosted?: boolean }
): boolean {
  return queueWeapon(s, weapon, true, {
    autoQuota: true,
    ...(options?.boosted ? { boosted: true } : {}),
  });
}

/**
 * Total wood and steel pledged by queued (unpaid) workshop weapon orders.
 * Autonomous helmet crafting respects these reserves so helmets never starve queued firearms.
 */
export function getPendingWeaponOrderReservedResources(s: GameState): {
  wood: number;
  steel: number;
} {
  let wood = 0;
  let steel = 0;
  for (const order of weaponQueue(s)) {
    const cost = WEAPONS[order.weapon]?.craftCost;
    if (!cost) continue;
    wood += cost.wood ?? 0;
    steel += cost.steel ?? 0;
  }
  return { wood, steel };
}

/**
 * Selects the best unlocked military helmet (`flak_helmet` or `steel_helmet`) affordable
 * within spare wood/steel reserves above combat buffers and pending weapon orders.
 */
export function selectAutoHelmetForColony(
  s: GameState,
  spareWood: number,
  spareSteel: number
): HelmetKind | null {
  const candidates: HelmetKind[] = [];
  if (s.research.unlocked.armory) {
    candidates.push('flak_helmet', 'steel_helmet');
  } else if (s.research.unlocked.metallurgy) {
    candidates.push('steel_helmet');
  }
  for (const kind of candidates) {
    const def = HELMETS[kind];
    if (!def) continue;
    if ((def.cost.wood ?? 0) <= spareWood && (def.cost.steel ?? 0) <= spareSteel) {
      return kind;
    }
  }
  return null;
}

// ============================================================================
// Wave 24 Track 2 — Paid Helmet Refurbishing & Surplus Weapon Salvage Loop
// ============================================================================

export const HELMET_REFURBISH_THRESHOLD = 90;

export const HELMET_REFURBISH_COSTS: Record<HelmetKind, { cloth: number; steel: number }> = {
  cloth_hood: { cloth: 2, steel: 0 },
  steel_helmet: { cloth: 0, steel: 4 },
  flak_helmet: { cloth: 0, steel: 6 },
};

export interface HelmetRefurbishResult {
  ok: boolean;
  reason?: string;
  pawnId?: string;
  actorId?: string;
  helmetId?: string;
  helmetKind?: HelmetKind;
  beforeCondition?: number;
  afterCondition?: number;
  rescuedDamaged?: boolean;
  costPaid?: { cloth: number; steel: number };
  xpGained?: number;
  station?: string;
}

export interface WeaponSalvageResult {
  ok: boolean;
  reason?: string;
  weaponId?: WeaponType;
  weaponName?: string;
  remainingStash?: number;
  refunded?: { steel: number; wood: number };
  station?: string;
}

function isOperationalForgeOrBenchTile(t: Tile | undefined, forgeOnly = false): boolean {
  if (!t || !t.structure) return false;
  if (t.fire || t.blueprint || t.designation === 'deconstruct') return false;
  if (!(t.structure.hp > 0)) return false;
  const kind = t.structure.type as string;
  if (forgeOnly) return kind === 'forge';
  return kind === 'forge' || kind === 'table' || kind === 'workbench';
}

/**
 * Locate an operational `forge` or `table`/`workbench` for helmet refurbishing and weapon salvage.
 * Prefers `forge` over `table`/`workbench`. When `forgeOnly` is true, requires an operational `forge`.
 */
export function findForgeOrWorkbenchStation(
  state: GameState,
  options?: { forgeOnly?: boolean }
): Tile | null {
  const forgeOnly = Boolean(options?.forgeOnly);
  const idx = getColonyIndex(state).structureTiles;
  const indexed: Tile[] = [
    ...(idx.forge ?? []),
    ...(forgeOnly ? [] : (idx.table ?? [])),
  ];
  for (const t of indexed) {
    if (isOperationalForgeOrBenchTile(t, forgeOnly)) return t;
  }
  if (Array.isArray(state.tiles)) {
    let fallback: Tile | null = null;
    for (const row of state.tiles) {
      if (!Array.isArray(row)) continue;
      for (const t of row) {
        if (!isOperationalForgeOrBenchTile(t, forgeOnly)) continue;
        if (t.structure!.type === 'forge') return t;
        if (!fallback) fallback = t;
      }
    }
    if (fallback) return fallback;
  }
  return null;
}

/**
 * Restore a colonist's damaged helmet (`condition < 90`) back to `100` durability.
 * Strictly requires an operational `forge` or `table`/`workbench` AND tier-accurate real materials:
 * - `cloth_hood`: 2 cloth
 * - `steel_helmet`: 4 steel
 * - `flak_helmet`: 6 steel
 * ZERO freebies. Awards bounded Crafting XP to the actor.
 */
export function refurbishColonistHelmet(
  state: GameState,
  pawnId: string,
  actorId?: string
): HelmetRefurbishResult {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (!pawn) {
    return { ok: false, reason: 'Colonist not found at camp.' };
  }
  const helmet = pawn.helmet;
  if (!helmet || !HELMETS[helmet.kind]) {
    return { ok: false, reason: 'Colonist is not wearing a helmet.' };
  }
  if (!Number.isFinite(helmet.condition) || helmet.condition >= HELMET_REFURBISH_THRESHOLD) {
    return { ok: false, reason: 'Helmet does not need refurbishing (condition >= 90%).' };
  }

  let actor: Pawn | undefined;
  if (actorId !== undefined) {
    actor = state.pawns.find(
      (p) => p.id === actorId && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
    );
    if (!actor) {
      return { ok: false, reason: 'Refurbishing actor is unavailable at camp.' };
    }
  } else {
    actor = !pawn.downed
      ? pawn
      : state.pawns.find((p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p));
    if (!actor) {
      return { ok: false, reason: 'No able colonist available to refurbish helmet.' };
    }
  }

  const station = findForgeOrWorkbenchStation(state);
  if (!station) {
    return { ok: false, reason: 'Requires an operational forge or workbench.' };
  }

  const cost = HELMET_REFURBISH_COSTS[helmet.kind];
  if (cost.cloth > 0) {
    const clothAvail = state.wardrobe && Number.isFinite(state.wardrobe.cloth) ? state.wardrobe.cloth : 0;
    if (clothAvail < cost.cloth) {
      return { ok: false, reason: `Need ${cost.cloth} cloth to refurbish ${HELMETS[helmet.kind].name}.` };
    }
    state.wardrobe!.cloth = Math.max(0, clothAvail - cost.cloth);
  }
  if (cost.steel > 0) {
    const steelAvail = Number.isFinite(state.resources.steel) ? state.resources.steel : 0;
    if (steelAvail < cost.steel) {
      return { ok: false, reason: `Need ${cost.steel} steel to refurbish ${HELMETS[helmet.kind].name}.` };
    }
    state.resources.steel = Math.max(0, steelAvail - cost.steel);
  }

  const beforeCondition = Math.max(0, Math.min(100, helmet.condition));
  const rescuedDamaged = beforeCondition < 50;
  helmet.condition = 100;

  const skillBefore = actor.skills.construction ?? 0;
  learnFromWork(state, actor, 'construction', 0.35, 'refurbish-' + helmet.kind);
  const xpGained = Math.max(0, (actor.skills.construction ?? 0) - skillBefore);

  const def = HELMETS[helmet.kind];
  const costText = cost.cloth > 0 ? `${cost.cloth} cloth` : `${cost.steel} steel`;

  if (rescuedDamaged) {
    addThought(pawn, 'refurbished_helmet', 'Wearing refurbished combat helmet', 2, 120, state.gameTime);
  }

  sound.play('build');
  addFloatingText(state, pawn.x, pawn.y - 0.5, `Refurbished ${def.name}`, '#93c5fd');
  emitLiving(state, {
    kind: 'effect',
    actor: actor.id,
    plan: `refurbish-${helmet.id}`,
    action: 'refurbish',
    target: pawn.id,
    before: `${def.name} (${Math.floor(beforeCondition)}%)`,
    after: `${def.name} (100%)`,
    text: `${actor.name} refurbished ${pawn.name}'s ${def.name} using ${costText}.`,
    x: station.x,
    y: station.y,
  });

  return {
    ok: true,
    pawnId: pawn.id,
    actorId: actor.id,
    helmetId: helmet.id,
    helmetKind: helmet.kind,
    beforeCondition,
    afterCondition: 100,
    rescuedDamaged,
    costPaid: { ...cost },
    xpGained,
    station: station.structure!.type,
  };
}

/**
 * Pure scrap refund calculation for salvaging 1 surplus weapon.
 * Strictly less than craft cost (< 50% of each base material) so ZERO craft-salvage arbitrage exists.
 */
export function computeWeaponSalvageRefund(
  weaponId: WeaponType
): { steel: number; wood: number } | null {
  if (!weaponId || weaponId === 'fists') return null;
  const def = WEAPONS[weaponId];
  const cost = def?.craftCost;
  if (!def || !cost) return null;
  const baseSteel = Number.isFinite(cost.steel) && (cost.steel ?? 0) > 0 ? cost.steel! : 0;
  const baseWood = Number.isFinite(cost.wood) && (cost.wood ?? 0) > 0 ? cost.wood! : 0;
  const steel = baseSteel > 0 ? Math.min(baseSteel - 1, Math.max(1, Math.floor(baseSteel * 0.45))) : 0;
  const wood = baseWood > 0 ? Math.min(baseWood - 1, Math.max(1, Math.floor(baseWood * 0.4))) : 0;
  if (steel <= 0 && wood <= 0) return null;
  return { steel, wood };
}

/**
 * Dismantle 1 unequipped surplus weapon from `state.weaponStash[weaponId]` at an operational
 * `forge` or `table`/`workbench`, refunding partial real scrap strictly below craft cost
 * (ZERO infinite-resource craft-salvage arbitrage). Refuses `fists` or missing stock.
 */
export function salvageSurplusWeapon(
  state: GameState,
  weaponId: WeaponType
): WeaponSalvageResult {
  if (!weaponId || weaponId === 'fists') {
    return { ok: false, reason: 'Cannot salvage fists.' };
  }
  const refund = computeWeaponSalvageRefund(weaponId);
  if (!refund) {
    return { ok: false, reason: 'Weapon cannot be salvaged.' };
  }
  const station = findForgeOrWorkbenchStation(state);
  if (!station) {
    return { ok: false, reason: 'Requires an operational forge or workbench.' };
  }
  const currentCount = state.weaponStash?.[weaponId] ?? 0;
  if (!Number.isSafeInteger(currentCount) || currentCount < 1) {
    return { ok: false, reason: `No unequipped ${WEAPONS[weaponId].name} in weapon stash.` };
  }

  const nextCount = currentCount - 1;
  state.weaponStash![weaponId] = nextCount;
  if (refund.steel > 0) {
    state.resources.steel = (Number.isFinite(state.resources.steel) ? state.resources.steel : 0) + refund.steel;
  }
  if (refund.wood > 0) {
    state.resources.wood = (Number.isFinite(state.resources.wood) ? state.resources.wood : 0) + refund.wood;
  }

  // Keep unheld Fit marks & stored TrackedItem lineage strictly within remaining stash count.
  if (Array.isArray(state.weaponOrders?.fits)) {
    const unheld = state.weaponOrders.fits
      .filter((f) => f.weapon === weaponId && f.holder === undefined)
      .sort((a, b) => a.points - b.points || a.id - b.id);
    if (unheld.length > nextCount) {
      const drop = unheld[0];
      const dropIdx = state.weaponOrders.fits.indexOf(drop);
      if (dropIdx >= 0) state.weaponOrders.fits.splice(dropIdx, 1);
    }
  }
  if (state.itemLineage?.it?.length) {
    const storedTracked = listTrackedItems(state, { category: 'weapon', location: 'colony_storage' })
      .filter((i) => i.baseKind === weaponId)
      .sort((a, b) => a.renownScore - b.renownScore);
    if (storedTracked.length > nextCount) {
      archiveTrackedItem(state, storedTracked[0].id, 'salvaged', 'Salvaged surplus weapon for scrap', state.day);
    }
  }

  const def = WEAPONS[weaponId];
  const parts: string[] = [];
  if (refund.steel > 0) parts.push(`+${refund.steel} steel`);
  if (refund.wood > 0) parts.push(`+${refund.wood} wood`);
  const scrapSummary = parts.join(', ');

  sound.play('build');
  addFloatingText(state, station.x + 0.5, station.y - 0.3, `Salvaged ${def.name} (${scrapSummary})`, '#fbbf24');
  emitLiving(state, {
    kind: 'effect',
    actor: 'colony',
    plan: `salvage-${weaponId}`,
    action: 'salvage',
    target: weaponId,
    before: `${currentCount} ${def.name}`,
    after: `${nextCount} ${def.name} (${scrapSummary})`,
    text: `Salvaged surplus ${def.name} at the ${station.structure!.type === 'forge' ? 'forge' : 'workbench'} for ${scrapSummary}.`,
    x: station.x,
    y: station.y,
  });

  return {
    ok: true,
    weaponId,
    weaponName: def.name,
    remainingStash: nextCount,
    refunded: refund,
    station: station.structure!.type,
  };
}
