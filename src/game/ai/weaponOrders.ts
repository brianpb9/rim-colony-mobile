import { WEAPONS } from '../constants';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { addFloatingText, addThought, canAfford, getPawnImpairment, haptic, movePawnAlongPath, spendResources } from '../engine';
import { sound } from '../sound';
import { sendStock } from './stockDelivery';
import { findPath, isTileWalkable } from '../pathfinding';
import type { GameState, Pawn, ResourceType, Tile, WeaponType } from '../types';
import { learnFromWork } from '../social/learning';
import { emitLiving } from './living';

export const ORDER_LIMIT = 5;
export const recipes = Object.values(WEAPONS).filter(w => w.craftCost);
export type WeaponOrder = { id: number; weapon: WeaponType; work: number; fitted?: boolean; decision?: string };
export type WeaponOrders = { serial: number; items: WeaponOrder[]; fits?: Fit[] };
type Fit = { id: number; weapon: WeaponType; maker: string; holder?: string; points: 2 | 4 | 6 };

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
// An equipped copy keeps its mark through borrowing, returns and save/load.
export function onWeaponSwap(s: GameState, p: Pawn, incoming: WeaponType) {
  if (!s.weaponOrders?.fits?.length || incoming === p.weapon) return;
  const outgoing = fitsFor(s,p.weapon).find(f => f.holder === p.id);
  const best = fitsFor(s,incoming).find(f => f.holder === undefined);
  if (outgoing) delete outgoing.holder;
  if (best) best.holder = p.id;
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

export function queueWeapon(s: GameState, weapon: WeaponType, fitted = false) {
  if (orderBlock(s, weapon)) return false;
  const items = weaponQueue(s);
  const serial = (items === s.weaponOrders?.items ? s.weaponOrders.serial : 0) + 1;
  if (!Number.isSafeInteger(serial)) return false;
  s.weaponOrders = { ...(items === s.weaponOrders?.items ? s.weaponOrders : {}), serial,
    items: [...items, { id: serial, weapon, work: 0, ...(fitted ? { fitted } : {}) }] };
  for (const p of s.pawns) if (p.job.type === 'idle' && p.roles.builder && availableForAssignment(s,p)) {
    p.idleWaitUntil = 0;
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
  const first = weaponQueue(s)[0];
  if (first && p.job.type === 'idle' && safe(s,p) && !benchWorker(s,first.id) &&
      !shortage(s, [first.weapon]) && tables(s).some(t => free(s,t))) return first;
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
      text:'I’ll make a ' + WEAPONS[o.weapon].name + ' at the '+(t.structure?.type==='forge'?'forge.':'table.'), why:'The player ordered it.',
      next:'Use ' + price(o.weapon) + ' and prepare it for storage.'});
    return true;
  }
  return false;
}

export function stepWeaponOrder(s: GameState, p: Pawn, dt: number, rate: number) {
  const j = p.job;
  if (j.type !== 'craft_weapon') return;
  const queue = weaponQueue(s);
  const o = queue[0];
  const t = s.tiles[j.targetY ?? -1]?.[j.targetX ?? -1];
  if (!o || j.weaponOrder !== o.id || !safe(s,p) || benchWorker(s,o.id) !== p ||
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
  const work = o.work + dt * rate * (t.structure?.type==='forge'?1.25:1) * (1 + .035 * p.skills.construction);
  if (work < benchSeconds(o.weapon, o.fitted)) {
    o.work = j.progress = work;
    return;
  }
  // Pay only at completion. Legacy instant crafting also credits the armory,
  // so use the common resource debit here and give the parcel sole custody.
  const before = s.weaponStash?.[o.weapon] ?? 0;
  const price = WEAPONS[o.weapon].craftCost;
  if (!price || !canAfford(s,price)) return stop(p);
  spendResources(s,price);
  queue.shift();
  stop(p);
  const name = WEAPONS[o.weapon].name;
  const points = o.fitted ? fitPoints(p) : undefined;
  const label = points ? name + ' · ' + fitLabel(points) : name;
  const shipping = sendStock(s,p,label,{weapon:{id:o.id, weapon:o.weapon, maker:p.name, points}});
  if (points) {
    learnFromWork(s,p,'construction',.30,'fit-' + o.weapon);
    addThought(p,'bench_pride','Proud of my ' + name,points / 2,120,s.gameTime);
  }
  sound.play('build');
  haptic(18,s);
  addFloatingText(s,p.x,p.y-.5,shipping ? name+' ready' : '+1 ' + name,'#fbbf24');
  emitLiving(s,{kind:'effect',plan:orderPlan(o),decision:o.decision,actor:p.id,x:t.x,y:t.y,
    text:p.name + (shipping ? ' finished a ' + label + '. Awaiting pickup.' : ' stored a ' + label + ' in the Armory.'),
    before:String(before),after:shipping?'Awaiting pickup':String(before + 1)});
}
