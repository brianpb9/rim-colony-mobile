import {
  computeKitchenScalingOutlook,
  fieldMandate,
  fieldOutlook,
  targetStoveCount,
  type KitchenScalingOutlook,
} from './fieldExpansion';
import { cropOf, crops, foodPlot } from '../fieldCrops';
import { releaseQuarry } from './quarry';
import {
  civilizationWoodDemand,
  neighborhoodDemand,
  preferPlotTimber,
  stepSettlementExpansion,
  analyzeSettlementGrowth,
  hasActiveBreachRepair,
} from './neighborhood';
import { assessTimberAlternatives, housingPlot, type TimberAlternativesReport } from './projectSites';
import { reviewMiningPermission } from './readiness';
import { kitchenOpportunity, checkGridUse, extendStorage, makeRoomForPower, observeBlackout } from './powerPlan';
import { announceNewRoute, learnedTimberRoute, rememberColdTrip, considerProject, effect, observeCamp, pledgeHeld } from './deliberation';
import { handsFreeActive, endHandsFree, stopProjectTrips } from './living';
// Shared by Council, HUD and the simulation. Proposals are quotes, never resources.
// At most one job can reserve future timber. Once paid, the blueprint is the receipt.
import { getColonyIndex, markGridDirty, isTileEnclosed } from '../colonyIndex';
import { ROOM_PREFABS, STRUCTURES, TECH_TREE, TREE_WOOD, SECONDS_PER_DAY } from '../constants';
import { addAlert, addThought, applyToolBatch, canAfford, getAmbientTemperature, getColonyPower, prefabCost } from '../engine';
import { addPawnMemory, setSpeechBubble } from '../social/social';
import { isResting } from '../character/rest';
import { isAtCamp, availableForAssignment } from '../character/journey';
import { getRolePriority, isScheduleSleepHour } from './utility';
import { newAutonomy, projectLabel, type Goal, type Point, type Policy, type Project } from './planTypes';
import { accessibleDesk, accessibleDorm, findSites, housingShape, safeTrees, validSite, withinArea, tableFacts } from './projectSites';
import { shareAPlace, wallReserved } from '../story/campLife';
import type { GameState, Pawn, StructureType, TechId } from '../types';
import {
  applyRecommendedCropPlan,
  calculateSeasonalReserveBudget,
  planColonyCropRotation,
  selectCropForPlot,
  type ColonyCropGoal,
} from './cropPlanner';
import { getCivDirectives, type DistrictFocus } from './adviser';
import {
  analyzeAllRooms,
  evaluateLoadShedding,
  getPowerPriorityPolicy,
  getRoomTemperature,
  isApplianceShed,
  setPowerPriorityPolicy,
  simulateGridImpact,
  stepLoadShedding,
} from './roomDynamics';

const cabin = ROOM_PREFABS.find(p => p.id === 'cabin_4x4')!;
const dorm = ROOM_PREFABS.find(p => p.id === 'dorm_3bed')!;
const structure = (goal: Exclude<Goal, 'wood' | 'dorm' | 'farm'>) => goal === 'desk' ? 'research_bench' as const : goal;
const cells = (p: Project) => p.goal === 'dorm' ? housingShape(p.housing).cells :
  p.goal === 'wood' || p.goal === 'farm' ? [] : [{dx:0,dy:0,structure:structure(p.goal)}];
const farmTiles = ({x,y}:Point) => [{x,y},{x:x+1,y},{x,y:y+1},{x:x+1,y:y+1}];
const projectReasons = {
  table: 'Could we eat together by the fire?',
  campfire: 'Can we light a fire for cooking and warmth?',
  solar_panel: 'Can we power the camp during daylight?',
  battery: 'Can we save solar power for the night?',
  heater: 'Could we warm a sheltered room?',
  stove: 'A powered stove cooks faster. Can we spare 140 W?',
  sandbag: 'Can we set up cover near camp?',
  farm: 'Can we plant four more patches of rice?',
};
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const get = (s: GameState, p: Point) => s.tiles[p.y]?.[p.x];
const data = (s: GameState) => (s.autonomy ??= newAutonomy('manual'));
export function policyFor(s: GameState): Policy {
  const saved = s.autonomy?.policy ?? newAutonomy('manual').policy;
  return handsFreeActive(s) ? { ...saved, mode: 'delegate' } : saved;
}
const mode = (pol: Policy, goal: Goal) => pol.overrides[goal] ?? pol.mode;
const alive = (p: Pawn) => p.faction === 'colony' && !p.dead;
function home(s: GameState) {
  return s.pawns.filter(
    (p) => alive(p) && isAtCamp(p) && !s.activeExpeditions?.some((e) => e.pawnIds.includes(p.id))
  );
}

export function focusProject(s: GameState) {
  const list = s.autonomy?.projects ?? [];
  const isSilentAutoHeaterBlock = (p: Project) =>
    handsFreeActive(s) &&
    !p.paid &&
    p.goal === 'heater' &&
    p.status === 'blocked' &&
    !p.site &&
    mode(policyFor(s), 'heater') === 'delegate';
  if (getAmbientTemperature(s) <= 5) {
    const fire = list.find(p => p.goal==='campfire' && ['building','proposed'].includes(p.status));
    if (fire) return fire;
    const shelter = list.find(p => p.goal === 'dorm' &&
      ['building','gathering','proposed','blocked'].includes(p.status));
    if (shelter) return shelter;
  }
  return (
    list.find((p) => !['cancelled', 'used', 'operational', 'paused'].includes(p.status) && !isSilentAutoHeaterBlock(p)) ??
    list.find((p) => p.status === 'operational') ??
    list.find((p) => p.status === 'paused') ??
    list.find((p) => p.status === 'used') ??
    list.find((p) => !['cancelled', 'used', 'operational', 'paused'].includes(p.status))
  );
}

function note(s: GameState, p: Project, message: string) {
  const a = data(s);
  a.log.unshift(`D${s.day} · ${projectLabel(p)} · ${message}`);
  a.log.length = Math.min(12, a.log.length);
  p.version++;
  a.serial++;
}

function missingBeds(s: GameState) {
  const i = getColonyIndex(s);
  return Math.max(0, s.pawns.filter(alive).length - i.shelteredBeds - i.blueprintBeds);
}

function need(s: GameState, goal: Goal) {
  const i = getColonyIndex(s);
  if (goal === 'dorm') return missingBeds(s) > 0;
  if (goal === 'wood') return true;
  if (goal==='farm' && fieldMandate(s)) {
    return fieldOutlook(s).nextPlotGoal !== null;
  }
  if (goal === 'farm') {
    const perMouth = s.day >= 2 || s.season === 'autumn' || s.season === 'winter' ? 6 : 3;
    return i.growTiles.filter(foodPlot).length < Math.max(16, home(s).length * perMouth);
  }
  const type = structure(goal);
  const count = (i.structureCounts[type] ?? 0) + i.blueprints.filter(t=>t.blueprint?.structure===type).length;
  if (goal === 'stove') return count < targetStoveCount(home(s).length);
  if (goal === 'battery' && count === 1 && extendStorage(s)) return true;
  return goal === 'sandbag' ? count + (i.structureCounts.turret ?? 0) < 2 : !count;
}

// First stove preserves exact kitchenOpportunity(s) gating; additional stoves
// (2nd at >=6 colonists, 3rd at >=11 colonists) scale cleanly when power and
// reserves have safe headroom.
function stoveExpansionReady(s: GameState): boolean {
  const idx = getColonyIndex(s);
  const n = idx.structureCounts;
  const built = n.stove ?? 0;
  if (built === 0) return kitchenOpportunity(s);
  const policy = s.autonomy?.policy;
  if (
    !policy ||
    !handsFreeActive(s) ||
    !s.research.unlocked.electricity ||
    s.defense ||
    s.pendingRaidNegotiation ||
    s.weather.type === 'solar_flare'
  ) {
    return false;
  }
  const crew = home(s);
  const target = targetStoveCount(crew.length);
  const queued = idx.blueprints.filter((t) => t.blueprint?.structure === 'stove').length;
  if (built + queued >= target || queued > 0) return false;
  const stove = STRUCTURES.stove;
  if (
    s.resources.steel - (stove.cost.steel ?? 0) < 20 ||
    s.resources.wood - (stove.cost.wood ?? 0) < Math.max(policy.woodTarget, policy.reserve)
  ) {
    return false;
  }
  if (!crew.some((p) => !p.downed && p.roles.cook && p.priorities?.cook !== 0)) return false;
  if (!n.battery || !n.solar_panel) return false;
  const power = getColonyPower(s);
  const gridCapacity = Math.max(420 * n.solar_panel, 320 * n.battery);
  return power.powered && power.demand + (stove.powerUse ?? 0) <= gridCapacity;
}

const warmth = 'Wait for warmth or light a fire.';
const coldTrees='The timber is outside the fire’s warmth. We’ll check again when it warms up.';

// Cold snaps turn a long trip into a loop of walking out and rushing back.
// Keep a full step inside warmth for the working side of a tree.
function warmTree(s:GameState, t:Point) {
  return getColonyIndex(s).heatTiles.some(h=>Math.hypot(h.x-t.x,h.y-t.y)+1<=h.radius);
}
// Tundra spring/autumn sits between -14C and +1C for days at a time. When a working
// hearth is lit and no cold snap or deep freeze (<= -18C) is active, delegated crews
// can harvest compact nearby timber instead of deadlocking shelter and research for 3 days.
function isHardFreezeForLogging(s: GameState) {
  const temp = getAmbientTemperature(s);
  if (s.biome === 'tundra' && handsFreeActive(s)) {
    return s.weather.type === 'cold_snap' || temp <= -18 || !getColonyIndex(s).heatTiles.length;
  }
  return temp <= 3;
}
// A cancelled tile is off limits for this mandate, including when a
// different project needs timber. The player's own future marks still work.
const declinedTrees=new WeakMap<GameState,{session:number; tiles:Set<number>}>();
export function cancelTimberTrip(s:GameState,t:Point) {
  if (!handsFreeActive(s) || !s.living || get(s,t)?.designation!=='chop') return;
  let skip=declinedTrees.get(s);
  if(!skip || skip.session!==s.living.sessions){
    skip={session:s.living.sessions,tiles:new Set()};
    declinedTrees.set(s,skip);
  }
  skip.tiles.add(t.y*s.width+t.x);
  const p=s.autonomy?.projects.find(p=>p.status==='gathering' && !p.paid &&
    p.decision==='delegate' && p.trees.some(pt=>same(pt,t)));
  if (!p) return;
  stopProjectTrips(s,p,'takeover');
  release(s,p);
  p.permissionId=undefined;
  p.decision=undefined;
  p.status='blocked';
  p.blocked='Timber order withdrawn. Checking other trees.';
  p.retryAt=s.gameTime+1;
  note(s,p,p.blocked);
}
function woodRoutes(s:GameState,radius:number) {
  const cancelled = declinedTrees.get(s);
  const temp = getAmbientTemperature(s);
  const compact =
    handsFreeActive(s) && s.biome === 'tundra' && temp <= 3 && !isHardFreezeForLogging(s)
      ? Math.min(radius, 12)
      : handsFreeActive(s) && s.biome === 'desert' && temp >= 34
        ? Math.min(radius, 13)
        : radius;
  const filterDeclined = (list: Point[]) =>
    list.filter(
      (t) =>
        !cancelled ||
        !handsFreeActive(s) ||
        cancelled.session !== s.living?.sessions ||
        !cancelled.tiles.has(t.y * s.width + t.x) ||
        get(s, t)?.designation === 'chop'
    );
  let trees = filterDeclined(safeTrees(s, compact));
  if (!trees.length && compact < radius) trees = filterDeclined(safeTrees(s, radius));
  return !isHardFreezeForLogging(s) ? trees : trees.filter(t=>warmTree(s,t));
}
function coldDelivery(s:GameState,p:Project) {
  if (p.status==='gathering' && s.resources.wood<p.target && isHardFreezeForLogging(s) &&
    p.trees.some(t=>get(s,t)?.natural==='tree' && !warmTree(s,t))) return coldTrees;
}

function exposedResident(s: GameState) {
  const temp = getAmbientTemperature(s);
  if (temp > 3) return;
  const idx = getColonyIndex(s);
  const {heatTiles} = idx;
  if (s.biome === 'tundra' && handsFreeActive(s) && s.weather.type !== 'cold_snap' && temp > -18 && heatTiles.length > 0) {
    // Active tundra workers stepping briefly outside hearth range should not stall
    // camp construction; still pause if anyone exposed is idle without shelter or weak.
    return home(s).find(
      (c) =>
        !isTileEnclosed(s, c.x, c.y) &&
        !heatTiles.some((h) => Math.hypot(h.x + 0.5 - c.x, h.y + 0.5 - c.y) <= h.radius) &&
        (c.hp < 55 || c.downed || (idx.shelteredBeds === 0 && c.job.type === 'idle'))
    );
  }
  return home(s).find(c => !isTileEnclosed(s, c.x, c.y) && !heatTiles.some(h => Math.hypot(h.x + .5 - c.x, h.y + .5 - c.y) <= h.radius));
}

export function recordTimber(s: GameState, tile: Point) {
  const p = s.autonomy?.projects.find(p => p.status === 'gathering' && p.trees.some(t => same(t, tile)));
  if (!p) return;
  p.deliveredWood = (p.deliveredWood ?? 0) + TREE_WOOD;
  if (p.pledge && !p.pledge.delivered && handsFreeActive(s)) {
    const worker=s.pawns.find(c=>c.job.type==='chop'&&c.job.targetX===tile.x&&c.job.targetY===tile.y);
    if(!worker)return;
    p.pledge.delivered=true;
    effect(s,p,worker,'deliver',worker.name+' brought in '+TREE_WOOD+' wood.',
      (s.resources.wood-TREE_WOOD)+' wood',s.resources.wood+' wood',tile);
  }
}

// Current schedule presets overlap at midnight or noon. This is capacity,
// never evidence that someone actually slept or that a reserved bed is free.
function sleepCapacity(s: GameState, beds: number) {
  const people = home(s);
  if (people.length <= beds || !beds) return;
  const peak = Math.max(...[0, 12].map(hour => people.filter(p => isScheduleSleepHour(p, hour)).length));
  if (peak > beds) return `${peak} sleep schedules overlap with only ${beds} sheltered ${beds === 1 ? 'bed' : 'beds'}.`;
  if (people.some(p => p.downed || p.rest < 60)) return 'Staggered shifts fit, but someone still needs rest.';
  return 'Our shifts fit the existing beds and everyone at camp has at least 60% rest. An extra bed would be a spare.';
}

// Before payment, only trees still standing count as incoming. After payment
// the receipt stays fixed even if another job changes the stockpile.
export function planFacts(s: GameState, p: Project) {
  const idx = getColonyIndex(s);
  const cost = p.cost.wood;
  const incoming = p.paid ? p.deliveredWood ?? 0 :
    p.trees.filter(pt => get(s, pt)?.natural === 'tree').length * TREE_WOOD;
  const stock = p.paid ? p.woodLeft + cost - incoming : Math.floor(s.resources.wood);
  const reserve = p.paid ? p.approvedReserve ?? Math.max(0, p.target - cost) : policyFor(s).reserve;
  const beds = cells(p).filter(c => c.structure === 'bed').length;
  const inside = p.paid && beds ? footprint(s, p).filter(({tile,expected}) =>
    expected === 'bed' && tile?.structure?.type === 'bed' && isTileEnclosed(s, tile.x, tile.y)).length : 0;
  const stillNeeded = Math.max(0, s.pawns.filter(alive).length - idx.shelteredBeds - (beds - inside));
  const coldPawn = exposedResident(s);
  const fire = (idx.structureTiles.campfire ?? [])[0] ?? idx.blueprints.find(t => t.blueprint?.structure === 'campfire');
  return { stock, incoming, cost, remaining: stock + incoming - cost, reserve, beds, stillNeeded, coldPawn, fire,
    shiftNote: p.goal === 'dorm' && !p.paid ? sleepCapacity(s, idx.shelteredBeds) : undefined,
    canBuildFire: !fire && canAfford(s, STRUCTURES.campfire.cost),
    dining:p.goal==='table' && p.site ? tableFacts(s,p.site) : undefined,
    users: s.pawns.filter(c => p.usedBy.includes(c.id)) };
}

function danger(s: GameState): string | undefined {
  if (
    s.pendingRaidNegotiation ||
    s.pawns.some((p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !p.fleeing)
  )
    return 'Hostiles nearby. Secure the camp first.';
  if (getColonyIndex(s).fireTiles.length) return 'Put out the fire first.';
  const residents = home(s);
  if (residents.some((p) => p.downed || p.hp < 35 || p.bleeding > 0.35)) return 'Someone needs urgent care.';
  if (residents.some((p) => p.food < 15)) return 'Feed the crew first.';
  if (exposedResident(s)) return warmth;
  if (getAmbientTemperature(s) >= 40) return 'Wait for the heat to ease.';
}

function projectDanger(s:GameState,p:Project,crisis:string|undefined) {
  // A missing hearth can otherwise leave every order waiting for the warmth
  // it was meant to provide. Only use stock on hand and a nearby, safe plot.
  if (crisis===warmth && p.goal==='campfire' && (p.paid || s.resources.wood>=p.target) &&
      p.site && withinArea(s,p.site,3)) return;
  return crisis;
}

function candidates(s: GameState, task: 'builder' | 'grower' | 'researcher') {
  const skill = task === 'builder' ? 'construction' : task === 'grower' ? 'growing' : 'intellectual';
  return home(s)
    .filter(
      (p) =>
        availableForAssignment(s, p) &&
        !p.drafted &&
        p.hp >= 35 &&
        p.bleeding <= 0.35 &&
        p.mentalBreakUntil <= s.gameTime &&
        getRolePriority(p, task) > 0
    )
    .sort((a, b) => b.skills[skill] - a.skills[skill] || getRolePriority(a, task) - getRolePriority(b, task)
        || (handsFreeActive(s) ? a.id.localeCompare(b.id) : 0));
}

function projectCost(p: Project) {
  const cost = p.goal === 'dorm'
    ? p.housing === 'bed' ? STRUCTURES.bed.cost : prefabCost(p.housing === 'cabin' ? cabin : dorm)
    : p.goal==='wood'||p.goal==='farm' ? {} : STRUCTURES[structure(p.goal)].cost;
  return { wood: cost.wood ?? 0, steel: cost.steel ?? 0, stone: cost.stone ?? 0 };
}

function priorityBlock(s:GameState, goal:Goal) {
  if (goal==='wood'||goal==='dorm'||goal==='campfire') return;
  const idx=getColonyIndex(s);
  const repair=idx.damagedStructures.find(t=>t.structure && !wallReserved(s,t) && t.designation!=='deconstruct' &&
    t.structure.hp < t.structure.maxHp*.5 && ['wood_wall','stone_wall','door','campfire','bed'].includes(t.structure.type));
  if (repair) return 'Repair the damaged '+STRUCTURES[repair.structure!.type].name.toLowerCase()+' at '+repair.x+', '+repair.y+' first. Check Build priority.';
  if (goal==='table' && s.campLife?.arc?.stage==='promise' && s.campLife.arc.choice==='give')
    return 'Review the kitchen promise first in Plans.';
  if (goal==='farm') return s.season==='winter' ? 'Wait for spring to sow rice.' : undefined;
  const tech=STRUCTURES[structure(goal)].requiresTech;
  if (tech && !s.research.unlocked[tech]) return 'Research Electricity first.';
  if ((goal==='heater'||goal==='battery'||goal==='stove') && !idx.structureCounts.solar_panel) return 'Build a solar panel first.';
  if (goal==='heater' && s.civicIdea?.goal==='heater' && s.civicIdea.stage==='supported') return 'Review the heater with the council first.';
}

function woodTarget(s: GameState) {
  const policy = policyFor(s);
  // A zero target explicitly disables routine restocking.
  const tundraFloor = s.biome === 'tundra' && handsFreeActive(s) && policy.woodTarget > 0 ? 100 : 0;
  return handsFreeActive(s) && policy.woodTarget > 0 ?
    Math.max(policy.woodTarget, policy.reserve, neighborhoodDemand(s), civilizationWoodDemand(s), tundraFloor) : policy.woodTarget;
}

function mayPrepare(s:GameState) {
  const pol=policyFor(s);
  return s.autopilot?.enabled && handsFreeActive(s) && !s.autonomy?.withdrawn?.dorm &&
    !s.autonomy?.withdrawn?.wood && mode(pol,'dorm')==='delegate' && mode(pol,'wood')==='delegate';
}

function quote(s: GameState, p: Project) {
  const { radius, reserve } = policyFor(s);
  const { goal } = p;
  const desertCompactRadius =
    handsFreeActive(s) && s.biome === 'desert' && getAmbientTemperature(s) >= 34 && goal !== 'farm'
      ? Math.min(radius, 13)
      : radius;
  let prep:ReturnType<typeof housingPlot>;
  delete p.clearance;
  if (goal === 'dorm') {
    const missing = missingBeds(s);
    p.housing = missing <= 2 && findSites(s, 'bed', radius).length ? 'bed' : missing === 1 ? 'cabin' : undefined;
    if(p.housing!=='bed' && mayPrepare(s) && !findSites(s,p.housing??'dorm',radius).length){
      const trees=woodRoutes(s,radius);
      prep=housingPlot(s,p.housing??'dorm',radius,trees);
      // A single cabin still gets someone off the ground if the larger
      // dorm would sever the only route into or out of camp.
      if(!prep && !p.housing){
        prep=housingPlot(s,'cabin',radius,trees);
        if(prep)p.housing='cabin';
      }
      if(prep?.plots.length)p.clearance={session:s.living!.sessions,plots:prep.plots};
    }
  }
  p.total = cells(p).length;
  p.cost = projectCost(p);
  if (goal !== 'wood') {
    p.target = p.cost.wood ? p.cost.wood + reserve : 0;
    const compactSites = prep ? [prep.site] : findSites(s, p.housing ?? goal, desertCompactRadius);
    p.sites = compactSites.length || desertCompactRadius === radius ? compactSites : findSites(s, p.housing ?? goal, radius);
    if (prep || !p.site || !validSite(s, p.housing ?? goal, p.site, radius)) p.site = p.sites[0];
    else if (!p.sites.some((pt) => same(pt, p.site!))) p.sites.unshift(p.site);
  }
  const restocking = goal === 'wood' && handsFreeActive(s) && p.supplySession === s.living?.sessions &&
    mode(policyFor(s), 'wood') === 'delegate';
  if (restocking) p.target = woodTarget(s);
  let count = Math.max(0, Math.ceil((p.target - s.resources.wood) / TREE_WOOD));
  if(prep)count=Math.max(count,prep.trees.length);
  const routes = count ? woodRoutes(s,radius) : [];
  const preferred=prep ? [...prep.trees,...routes.filter(t=>!prep!.trees.some(o=>same(t,o)))] :
    restocking ? preferPlotTimber(s,routes) : routes;
  p.trees = preferred.slice(0,count);
  // A policy target is a goal, not a minimum shipment. If only one safe
  // tree remains, use it. Explicit and construction quotes stay all-or-none.
  if (restocking && p.trees.length && p.trees.length < count) {
    count = p.trees.length;
    p.target = Math.floor(s.resources.wood) + count * TREE_WOOD;
  }
  p.woodLeft = Math.floor(s.resources.wood) + p.trees.length * TREE_WOOD - p.cost.wood;
  const builder = candidates(s, goal==='farm' ? 'grower':'builder')[0],
    cutter = candidates(s, 'grower')[0];
  p.crew = [
    ...new Set([...(count && cutter ? [cutter.id] : []), ...(goal !== 'wood' && builder ? [builder.id] : [])]),
  ];
  p.ownerId = p.crew[0] ?? p.proposerId;
  p.reason =
    goal === 'wood'
      ? restocking && p.trees.length && p.target<woodTarget(s)
        ? p.trees.length+' safe '+(p.trees.length===1?'tree':'trees')+'. Let’s start there.'
        : `Let's bring our timber supply up to ${p.target} wood.`
      : goal === 'desk'
        ? 'Give us a desk and we can start researching here at camp.'
        : goal==='table' && !getColonyIndex(s).structureCounts.campfire ? 'Could we have a place to eat together?' :
          goal==='stove' && stoveExpansionReady(s) ? ((getColonyIndex(s).structureCounts.stove ?? 0) >= 1
            ? `With ${home(s).length} colonists, add stove #${(getColonyIndex(s).structureCounts.stove ?? 0) + 1} (140 W) to keep meals ahead of demand?`
            : 'We have '+Math.floor(s.resources.raw_food)+' raw food. Use 140 W to cook faster?') :
          goal==='battery' && extendStorage(s) ? 'Power ran out overnight. Add storage for the next shift?' :
          goal==='farm' && fieldMandate(s) ? (() => {
            const o = fieldOutlook(s);
            const kind = o.nextPlotGoal === 'fiber' ? 'fiber (cotton/flax)' : o.nextPlotGoal === 'medicine' ? 'herbal medicine (yarrow/aloe)' : 'rice';
            return `${o.reason} Add a 2 × 2 ${kind} plot?`;
          })() :
          goal !== 'dorm' ? projectReasons[goal]
        : p.housing === 'bed' ? 'We have room indoors. Can we add one bed?'
        : p.housing === 'cabin' ? 'We need one sheltered bed. Can we build a cabin?'
        : (getColonyIndex(s).totalBeds === 0
            ? 'We need somewhere to sleep. '
            : 'We need more beds. ') +
          (count === 1 && p.trees.length && getColonyIndex(s).structureCounts.campfire
            ? 'One tree gets us a dorm by the fire.'
            : 'Can we build a dorm?');
  if(prep?.plots.length) p.reason='No clear plot. '+(prep.trees.length?'Cut '+prep.trees.length+
    (prep.trees.length===1?' tree':' trees')+' for the '+projectLabel(p,true).toLowerCase()+'. ':'')+
    (prep.plots.length>prep.trees.length?'Pick ripe berries as we build.':'Check the site again before building.');
  p.blocked =
    projectDanger(s,p,danger(s)) || priorityBlock(s,goal) ||
    (goal==='stove' && handsFreeActive(s) && mode(policyFor(s),goal)==='delegate' && !stoveExpansionReady(s)
      ? 'Keep power and supplies for essentials. Review the kitchen when reserves recover.' : undefined) ||
    (goal==='battery' && extendStorage(s) && s.resources.steel < p.cost.steel+30 ?
      'Keep 30 steel in reserve before expanding the battery bank.' : undefined) ||
    (goal !== 'wood' && !p.site
      ? goal==='table' ? 'Clear a space near camp with room on two sides to sit.' :
        goal==='heater' ? 'Clear one tile inside a sheltered room.' : 'No clear site. Free a plot or widen the work area.'
      : goal !== 'wood' && !builder
        ? goal==='farm' ? 'Enable Grow for an available settler.' : 'Enable Build for an available settler.'
        : s.resources.stone < (p.cost.stone??0)
          ? handsFreeActive(s) && goal==='sandbag' && s.living?.readiness?.stoneBlock ?
              s.living.readiness.stoneBlock : 'Mine '+Math.ceil(p.cost.stone!-s.resources.stone)+' more stone for cover.'
        : s.resources.steel < p.cost.steel
          ? handsFreeActive(s) && (goal==='solar_panel' || goal==='battery') && s.living?.readiness?.oreBlock ?
              s.living.readiness.oreBlock : `Need ${Math.ceil(p.cost.steel - s.resources.steel)} more steel. Mine or trade first.`
          : count && !cutter
            ? 'Enable Grow for an available woodcutter.'
            : count > p.trees.length
              ? isHardFreezeForLogging(s) && safeTrees(s,radius).length>=count ? coldTrees :
                'Not enough safe trees. Widen the area or trade for wood.'
              : data(s).projects.some((other) => other !== p && other.status === 'gathering')
                ? 'Timber is reserved. Waiting for the current delivery.'
                : undefined);
  p.status = p.blocked ? 'blocked' : 'proposed';
  p.retryAt = s.gameTime + (p.blocked ? 5 : 3);
}

function create(s: GameState, goal: Goal, target = policyFor(s).woodTarget, restock = false) {
  const a = data(s);
  const team = home(s);
  const suggested =
    goal === 'desk' && s.pendingSuggestion?.actionKind === 'build_desk'
      ? team.find((c) => c.id === s.pendingSuggestion?.pawnId)
      : undefined;
  const lead =
    suggested ??
    (goal === 'table' || goal==='stove' ? team.filter(c=>availableForAssignment(s,c) && !c.drafted)
      .sort((a,b)=>Number(b.roles.cook)-Number(a.roles.cook)||b.skills.cooking-a.skills.cooking||(handsFreeActive(s)?a.id.localeCompare(b.id):0))[0] : undefined) ??
    candidates(s, goal === 'desk' ? 'researcher' : goal === 'wood'||goal==='farm' ? 'grower' : 'builder')[0] ??
    team[0];
  if (!lead) return;
  const p: Project = {
    id: `project-${++a.serial}`,
    version: 1,
    goal,
    proposerId: lead.id,
    ownerId: lead.id,
    beneficiaryIds: team.map((c) => c.id),
    reason: '',
    status: 'proposed',
    sites: [],
    trees: [],
    marked: [],
    cost: { wood: 0, steel: 0 },
    woodLeft: 0,
    target,
    paid: false,
    usedBy: [],
    completed: 0,
    total: 0, // quote chooses the footprint and sets the count
    retryAt: 0,
  };
  if (restock && handsFreeActive(s)) p.supplySession = s.living?.sessions;
  a.projects = [p, ...a.projects.filter((old) => old.goal !== goal)];
  quote(s, p);
  if (suggested) s.pendingSuggestion = null;
  return p;
}

export function requestPlan(s: GameState, goal: Goal): string {
  const a = data(s);
  if (a.withdrawn) delete a.withdrawn[goal];
  const existing = a.projects.find((p) => p.goal === goal && !['cancelled', 'used'].includes(p.status));
  if (existing) {
    if (goal === 'desk' && s.pendingSuggestion?.actionKind === 'build_desk') s.pendingSuggestion = null;
    a.projects = [existing, ...a.projects.filter((p) => p !== existing)];
    if (existing.deferred) {
      existing.deferred = false;
      quote(s, existing);
      note(s, existing, 'Reopened');
    }
    return existing.blocked ?? 'Plan selected.';
  }
  if (!need(s, goal)) return 'Already built or planned.';
  const p = create(s, goal);
  return p ? (p.blocked ?? 'Plan ready for review.') : 'No one is at camp.';
}

function release(s: GameState, p: Project, keep: Point[] = []) {
  // Never revoke the player's pre-existing orders.
  for (const pt of p.marked) {
    if (!keep.some((k) => same(k, pt)) && get(s, pt)?.designation === 'chop') {
      get(s, pt).designation = 'none';
      markGridDirty(s);
    }
  }
  p.marked = p.marked.filter((t) => keep.some((k) => same(k, t)));
}

function invalidate(s: GameState, p: Project, reason: string) {
  if(p.clearance)stopProjectTrips(s,p,'takeover');
  release(s, p);
  p.decision = undefined;
  p.permissionId = undefined;
  quote(s, p);
  note(s, p, reason);
  return reason;
}

function begin(s: GameState, p: Project, authority: 'player' | 'delegate') {
  if (p.goal !== 'wood' && !need(s, p.goal)) return stop(s, p, 'Already built or planned.');
  const original = { site: p.site, trees: p.trees, cost: p.cost, target: p.target };
  quote(s, p);
  if (p.blocked) {
    note(s, p, p.blocked);
    return p.blocked;
  }
  if (
    (original.site && (!p.site || !same(original.site, p.site))) ||
    original.target !== p.target ||
    (original.cost.stone??0)!==(p.cost.stone??0) ||
    original.cost.steel !== p.cost.steel ||
    original.cost.wood !== p.cost.wood ||
    p.trees.some((t) => !original.trees.some((old) => same(t, old)))
  ) {
    note(s, p, 'Quote changed');
    return 'Conditions changed. Review the updated plan.';
  }
  if (authority==='delegate' && handsFreeActive(s)) {
    const builders=candidates(s,'builder');
    const shift=p.trees.length||p.goal==='farm'?candidates(s,'grower'):builders;
    if (!considerProject(s,p,shift,builders)) return p.blocked??'Waiting for an available shift.';
  }
  if (authority==='player') p.pledge=undefined;
  p.permissionId = p.id + '-' + p.version;
  p.decision = authority;
  p.approvedAt = s.gameTime;
  p.approvedReserve = policyFor(s).reserve;
  p.deliveredWood = 0;
  p.treeLimit = p.trees.length;
  p.suspended = undefined;
  if (!p.announced && p.goal !== 'wood') {
    const lead = home(s).find((c) => c.id === p.proposerId);
    if (lead) {
      addThought(lead, 'roof_approved', 'My plan was approved', 2, 90, s.gameTime);
      setSpeechBubble(lead, '⚒', s.gameTime, 4, 'Let’s build!');
      p.trust = 1;
    }
    p.announced = true;
  }
  p.status = 'gathering';
  if (p.trees.length) {
    // A second visible quote loses its spending permission immediately, even
    // between ticks or if a player opens it from a second panel.
    for (const other of data(s).projects) if (other!==p && other.status==='proposed') {
      other.status='blocked';
      other.blocked='Timber is reserved. Waiting for the current delivery.';
      other.retryAt=s.gameTime+3;
      other.version++;
    }
  }
  for (const t of p.trees) {
    if (get(s, t).designation === 'none' && applyToolBatch(s, [t], { category: 'orders', action: 'chop' }).placed)
      p.marked.push(t);
  }
  note(s, p, authority === 'player' ? 'Approved by you' : 'Approved by policy');
  return advance(s, p);
}

function advance(s: GameState, p: Project) {
  if (p.goal !== 'wood' && !need(s, p.goal)) return stop(s, p, 'Already built or planned.');
  const pol = policyFor(s);
  // A save may have been authorized under another balance revision.
  const price = projectCost(p);
  if (price.wood !== p.cost.wood || price.steel !== p.cost.steel || (price.stone??0)!==(p.cost.stone??0))
    return invalidate(s, p, 'Cost changed. Review the new price.');
  if (
    !p.permissionId ||
    !p.decision ||
    p.target < p.cost.wood + (p.cost.wood ? pol.reserve : 0) ||
    (p.decision === 'delegate' && mode(pol, p.goal) !== 'delegate')
  )
    return invalidate(s, p, 'Permission changed. Review the plan.');
  const plot=p.clearance;
  let count = Math.max(0, Math.ceil((p.target - s.resources.wood) / TREE_WOOD));
  if(plot){
    const reviewed=p.site && mayPrepare(s) && plot.session===s.living?.sessions &&
      housingPlot(s,p.housing==='cabin'?'cabin':'dorm',pol.radius,woodRoutes(s,pol.radius),p.site);
    if(!reviewed || reviewed.plots.some(t=>!plot.plots.some(o=>same(t,o))) ||
        reviewed.trees.some(t=>!p.trees.some(o=>same(t,o))))
      return invalidate(s,p,'Plot or permission changed. Checking the work area.');
    if(reviewed.plots.length<plot.plots.length && !reviewed.trees.length)
      return invalidate(s,p,'Trees cleared. Checking the site and new timber balance.');
    count=Math.max(count,reviewed.trees.length);
  }
  // A crisis suspends only this plan's own marks. Re-open the same safe trees,
  // never an unapproved replacement, once the danger has passed.
  const remaining = p.trees.filter(
    (pt) =>
      get(s, pt)?.natural === 'tree' &&
      (get(s, pt).designation === 'chop' || p.suspended?.some((x) => same(x, pt)))
  );
  if(!plot && count && p.suspended && p.lastCutter && p.trees.length===1 && remaining.length===1 &&
      candidates(s,'grower').some(c=>c.id===p.lastCutter) && handsFreeActive(s)){
    const next=learnedTimberRoute(s,p,woodRoutes(s,pol.radius));
    if(next){
      announceNewRoute(s,p,remaining[0],next);
      remaining[0]=next;
      p.version++;
    }
  }
  p.suspended = undefined;
  p.blocked = undefined;
  if (count > (p.treeLimit ?? 0) || count > remaining.length || s.resources.steel < p.cost.steel || s.resources.stone < (p.cost.stone??0))
    return invalidate(s, p, 'Stock changed. Review the new cost.');
  const crew = candidates(s, count || p.goal==='farm' ? 'grower' : 'builder');
  if (handsFreeActive(s) && p.pledge?.task===(count?'chop':p.goal==='farm'?'sow':'build'))
    crew.sort((a,b)=>Number(b.id===p.pledge!.assigned)-Number(a.id===p.pledge!.assigned));
  if (p.goal !== 'wood' && (!p.site || (!plot && !validSite(s, p.housing ?? p.goal, p.site, pol.radius))))
    return invalidate(s, p, 'Site changed. Review the new location.');
  if (count) {
    if (!crew.length) return invalidate(s, p, 'Waiting for a woodcutter.');
    const safe = woodRoutes(s, pol.radius);
    const selected = remaining.slice(0, count);
    if (selected.some((pt) => !safe.some((t) => same(t, pt))))
      return invalidate(s, p, 'Route changed. Review the new trees.');
    release(s, p, selected);
    for (const t of selected) {
      if (
        get(s, t).designation === 'none' &&
        applyToolBatch(s, [t], { category: 'orders', action: 'chop' }).placed
      )
        p.marked.push(t);
    }
    p.ownerId = crew[0].id;
    p.trees = selected;
    return 'Gathering wood.';
  }
  release(s, p);
  p.trees = [];
  if (p.goal === 'wood') {
    p.status = 'used';
    for (const other of data(s).projects)
      if (other.status === 'blocked' || other.status === 'proposed') other.retryAt = 0;
    note(s, p, `${Math.floor(s.resources.wood)} wood in stock`);
    return 'Timber target reached.';
  }
  if (!crew.length || !p.site) return invalidate(s, p, 'Waiting for a builder.');
  p.ownerId = crew[0].id;
  if (p.goal==='farm') {
    // Decide crop role BEFORE zoning so the new 4 tiles don't skew food-tile counts.
    const plotGoal = fieldMandate(s) ? (fieldOutlook(s).nextPlotGoal ?? 'food') : 'food';
    // The site survey validates all four growable, unclaimed cells before zoning.
    const result=applyToolBatch(s,farmTiles(p.site),{category:'zones',zone:'grow',source:'project'});
    if (result.placed!==4) return invalidate(s,p,'Check all four planting spots.');
    if (plotGoal === 'fiber' || plotGoal === 'medicine') {
      const applied = proposeAdaptiveFarmCrop(s, p.site, plotGoal);
      p.status='operational';
      p.completed=p.total=4;
      note(s,p,`Four ${crops[applied.crop].name.toLowerCase()} spots marked`);
      return `${crops[applied.crop].name} plot marked.`;
    }
    if (s.biome === 'desert' || s.biome === 'tundra') {
      proposeAdaptiveFarmCrop(s, p.site, 'food');
    }
    p.status='operational';
    p.completed=p.total=4;
    note(s,p,'Four growing spots marked');
    return 'Rice plot marked.';
  }
  // The engine validates the whole footprint, charges once and creates one undo batch.
  const result = applyToolBatch(
    s,
    [p.site],
    p.goal === 'dorm'
      ? p.housing === 'bed' ? { category: 'build', structure: 'bed' }
        : { category: 'prefab', prefab: p.housing === 'cabin' ? 'cabin_4x4' : 'dorm_3bed' }
      : { category: 'build', structure: structure(p.goal) }
  );
  if (!result.placed) return invalidate(s, p, 'Could not place the plan. Review the site.');
  for (const cell of cells(p)) {
    const bp = s.tiles[p.site.y + cell.dy][p.site.x + cell.dx].blueprint!;
    bp.projectId = p.id;
  }
  p.paid = true;
  delete p.clearance;
  for (const other of data(s).projects) if (other !== p) other.retryAt = other.deferred ? other.retryAt : 0;
  p.status = 'building';
  p.woodLeft = Math.floor(s.resources.wood);
  note(s,p,'Paid '+Object.entries(p.cost).filter(([,n])=>n).map(([kind,n])=>n+' '+kind).join(', '));
  return 'Construction started.';
}

function footprint(s: GameState, p: Project) {
  if (!p.site) return [];
  return cells(p).map((c) => ({
    tile: s.tiles[p.site!.y + c.dy]?.[p.site!.x + c.dx],
    expected: c.structure,
  }));
}

function stop(s: GameState, p: Project, reason: string, refund = false) {
  release(s, p);
  for (const { tile } of footprint(s, p)) {
    if (tile?.blueprint?.projectId !== p.id) continue;
    if (refund) applyToolBatch(s, [tile], { category: 'orders', action: 'cancel' });
    else delete tile.blueprint.projectId;
  }
  p.status = 'cancelled';
  p.blocked = undefined;
  note(s, p, reason);
  return reason;
}

type Action = 'approve' | 'later' | 'move' | 'cancel' | 'takeover' | 'resume';
export function planAction(s: GameState, id: string, version: number, action: Action): string {
  const p = data(s).projects.find((item) => item.id === id);
  if (!p || p.version !== version || ['used', 'operational', 'cancelled'].includes(p.status))
    return 'That plan is no longer current.';
  if ((action==='later'||action==='cancel'||action==='takeover') && p.id===s.living?.readiness?.quarry?.project)
    releaseQuarry(s);
  if (action === 'cancel' || action === 'takeover') {
    stopProjectTrips(s, p, 'takeover');
    if (p.goal === 'wood' && handsFreeActive(s)) p.supplySession = s.living?.sessions;
    if (!p.paid) p.permissionId = undefined;
  }
  if (action === 'cancel') return stop(s, p, 'Cancelled. Only unfinished work was refunded.', true);
  if (action === 'takeover') return stop(s, p, 'Manual control. Existing blueprints kept.');
  if (action === 'resume' && p.status === 'paused') {
    p.deferred = false;
    delete p.sessionHeld;
    if (p.paid) {
      p.decision = 'player';
      p.status = 'building';
      p.blocked = danger(s);
    } else quote(s, p);
    note(s, p, 'Reopened');
    return p.blocked ?? (p.paid ? 'Construction resumed.' : 'Review the plan.');
  }
  if (action === 'move' && p.status === 'gathering' && p.goal !== 'wood' && p.site) {
    if(p.clearance)return 'Cancel plot clearing before choosing another site.';
    const { radius } = policyFor(s);
    const sites = findSites(s, p.housing ?? p.goal, radius);
    const next = sites[(sites.findIndex((pt) => same(pt, p.site!)) + 1) % sites.length];
    if (!next || same(next, p.site)) return 'No other safe site. Current plan kept.';
    p.sites = sites;
    p.site = next;
    p.decision = 'player';
    p.pledge = undefined;
    p.permissionId = p.id + '-' + p.version;
    note(s, p, 'Site moved while gathering');
    return 'Site moved.';
  }
  if (p.paid || (p.status !== 'proposed' && p.status !== 'blocked')) return 'Plan already handled.';
  if (action === 'later') {
    p.status = 'paused';
    p.deferred = true;
    p.retryAt = s.gameTime + SECONDS_PER_DAY;
    note(s, p, 'Deferred for one day');
    return 'We’ll ask again tomorrow.';
  }
  if (action === 'move') {
    const index = p.sites.findIndex((t) => p.site && same(t, p.site));
    p.site = p.sites[(index + 1) % p.sites.length];
    quote(s, p);
    note(s, p, 'Site changed');
    return p.blocked ?? 'Location updated.';
  }
  if (action === 'approve') return begin(s, p, 'player');
  return 'Review the plan.';
}

export function approveDeskSuggestion(s: GameState) {
  requestPlan(s, 'desk');
  const p = data(s).projects.find((item) => item.goal === 'desk');
  if (!p || p.status !== 'proposed') return false;
  planAction(s, p.id, p.version, 'approve');
  return !!p.decision;
}

export function gatherWood(s: GameState, target?: number) {
  const focus = focusProject(s);
  const needForPlan = focus && !focus.paid && focus.status === 'proposed' ? focus.target : 0;
  const amount = target ?? Math.max(needForPlan, policyFor(s).woodTarget);
  if (data(s).projects.some((p) => p.status === 'gathering')) return 'Timber is already on the way.';
  if (s.resources.wood >= amount) return 'Wood target reached. Change it in Policies.';
  const p = create(s, 'wood', amount);
  if (!p) return 'No one is at camp.';
  return begin(s, p, 'player');
}

export function setPolicy(s: GameState, patch: Partial<Policy>) {
  const a = data(s);
  const prev = policyFor(s);
  if (patch.mode) endHandsFree(s);
  a.policy = { ...a.policy, ...patch };
  reviewMiningPermission(s);
  const pol = policyFor(s);
  a.serial++;
  a.nextCheck = 0;
  for (const p of a.projects) {
    if (['used', 'operational', 'cancelled'].includes(p.status)) continue;
    const next = mode(pol, p.goal);
    const changed = mode(prev, p.goal) !== next || !!p.clearance && mode(prev,'wood')!==mode(pol,'wood');
    const limits =
      prev.radius !== pol.radius ||
      (p.goal === 'wood' ? prev.woodTarget !== pol.woodTarget : prev.reserve !== pol.reserve);
    if (!changed && !limits) continue;
    if(p.clearance)stopProjectTrips(s,p,'takeover');
    if (p.goal === 'wood' && prev.woodTarget !== pol.woodTarget) p.target = pol.woodTarget;
    const outside =
      p.paid &&
      prev.radius !== pol.radius &&
      footprint(s, p).some(({ tile }) => !tile || !withinArea(s, tile, pol.radius));
    if (
      outside ||
      (changed && (next === 'manual' || (p.decision === 'delegate' && next !== 'delegate'))) ||
      (limits && p.decision && !p.paid && next !== 'delegate')
    ) {
      release(s, p);
      p.deferred = false;
      p.status = 'paused';
      p.blocked = 'Policy changed. Resume or take over.';
    } else if (!p.paid && (p.status !== 'paused' || (changed && next !== 'manual' && !p.deferred))) {
      release(s, p);
      p.decision = undefined;
      quote(s, p);
    }
    note(s, p, 'Policy updated');
  }
}

function finish(s: GameState, p: Project) {
  p.status = 'operational';
  p.blocked = undefined;
  const team = home(s);
  const lead = team.find((c) => c.id === p.proposerId);
  const builders = footprint(s, p).map(({ tile }) => tile.structure?.history?.builtById);
  if (p.pledge && p.site && handsFreeActive(s)) {
    const worker=team.find(c=>builders.includes(c.id)&&c.id===p.pledge!.assigned)??team.find(c=>builders.includes(c.id));
    if(worker)effect(s,p,worker,'build',projectLabel(p)+(p.goal==='sandbag'?' are':' is')+' ready to use.',
      '0 of '+p.total+' parts built',p.total+' of '+p.total+' parts built',p.site);
  }
  const helper = team.find((c) => c !== lead && builders.includes(c.id));
  const memory = helper
    ? `${helper.name} helped me finish the ${projectLabel(p).toLowerCase()}.`
    : `We finished the ${projectLabel(p).toLowerCase()} I asked for.`;
  if (lead) {
    addPawnMemory(s, lead, {
      kind: 'chat',
      summary: memory,
      otherId: helper?.id,
      otherName: helper?.name,
      opinionDelta: helper ? 5 : 0,
      moodDelta: 4,
    });
    addThought(lead, 'plan_kept', 'My plan became real', 4, 180, s.gameTime);
    p.trust = (p.trust ?? 0) + 3;
    setSpeechBubble(lead, '♥', s.gameTime, 5, helper ? `Thanks, ${helper.name}!` : 'We did it!');
  }
  const outcome = lead ? `${lead.name}: “${memory}”` : `${projectLabel(p)} is ready.`;
  note(s, p, outcome);
  addAlert(s, `${projectLabel(p)} ready`, outcome, 'good', p.site?.x, p.site?.y,
    {projectId: p.id, actorId: p.proposerId});
}

function inspect(s: GameState, p: Project) {
  const parts = footprint(s, p);
  if (!p.site || !parts.length) return stop(s, p, 'Missing site. Returned to manual control.');
  const finished = parts.filter(
    ({ tile, expected }) =>
      tile?.structure?.type === expected || (expected === 'wood_wall' && tile?.structure?.type === 'door')
  );
  if (parts.some((part) => !finished.includes(part) && part.tile?.blueprint?.projectId !== p.id)) {
    if (!p.siteWithdrawn && handsFreeActive(s) && p.decision==='delegate' && (p.goal==='battery' || p.goal==='solar_panel'))
      p.lostSiteSession=s.living?.sessions;
    return stop(s, p, 'Layout changed. Remaining work is manual.');
  }
  p.completed = finished.length;
  if (p.completed < p.total) {
    makeRoomForPower(s,p);
    const builders = candidates(s, 'builder');
    p.blocked = builders.length ? undefined : 'Waiting for a builder. Check work priorities.';
    const working = builders.filter(
      (c) =>
        c.job.type === 'build' && parts.some(({ tile }) => tile.x === c.job.targetX && tile.y === c.job.targetY)
    );
    p.crew = (working.length ? working : builders).map((c) => c.id);
    p.ownerId = p.crew[0] ?? p.ownerId;
    return;
  }
  if (p.status === 'building') {
    const ready =
      p.goal !== 'dorm'
        ? p.goal!=='farm' && p.goal!=='wood' && accessibleDesk(s, p.site, structure(p.goal))
        : accessibleDorm(s, p.site, p.housing) &&
          parts.every(({ tile, expected }) => expected !== 'bed' || isTileEnclosed(s, tile.x, tile.y));
    if (!ready) {
      p.blocked = 'Check access and enclosure at the site.';
      return;
    }
    finish(s, p);
  }
  if (p.goal === 'dorm') {
    for (const c of home(s)) {
      if (
        isResting(c) &&
        !p.usedBy.includes(c.id) &&
        parts.some(
          ({ tile, expected }) => expected === 'bed' && tile.x === c.job.targetX && tile.y === c.job.targetY
        )
      ) {
        p.usedBy.push(c.id);
        if(p.usedBy.length===1)effect(s,p,c,'care',c.name+' is asleep under a roof.',
          'No sleepers','First bed occupied',p.site);
        note(s, p, `${c.name} settled in`);
      }
    }
    if (p.usedBy.length >= (p.housing ? 1 : 3)) {
      p.status = 'used';
      const names = p.usedBy.map((id) => s.pawns.find((c) => c.id === id)?.name).filter(Boolean);
      addAlert(
        s,
        'First night under cover',
        p.housing ? names.join(', ') + ' slept in the new bed.' : names.join(', ') + ' have slept in the dorm.',
        'good',
        p.site.x,
        p.site.y,
        {projectId: p.id, actorId: p.proposerId}
      );
    }
  }
}

// Called only after the engine actually credits research points.
export function recordDeskUse(s: GameState, researcher: Pawn, x: number, y: number) {
  const p = s.autonomy?.projects.find(
    (p) =>
      p.goal === 'desk' &&
      p.paid &&
      (p.status === 'building' || p.status === 'operational') &&
      p.site?.x === x &&
      p.site.y === y
  );
  if (!p) return;
  if (p.status === 'building') inspect(s, p);
  if (p.status !== 'operational') return;
  p.status = 'used';
  p.usedBy.push(researcher.id);
  effect(s,p,researcher,'learn',researcher.name+' started research at our desk.',
    'Unused desk','Research credited',{x,y});
  note(s, p, `${researcher.name} started researching`);
}

function refresh(s: GameState, p: Project) {
  const key = () => JSON.stringify([p.status, p.site, p.trees, p.blocked, p.woodLeft, p.proposerId, p.housing]);
  const before = key();
  quote(s, p);
  if (!home(s).some((c) => c.id === p.proposerId)) p.proposerId = p.ownerId;
  if (before !== key()) note(s, p, p.blocked ?? 'Plan updated');
}

export function stepProjects(s: GameState) {
  const arc = s.campLife?.arc;
  if (arc && !arc.hidden && ['cooking','decide','deliver','recover','promise'].includes(arc.stage) &&
      s.gameTime-arc.started < 60 && !s.autonomy?.projects.length) return;
  const a = s.autonomy;
  if (!a || s.gameTime < a.nextCheck || s.gameOver || s.victory) return;
  a.nextCheck = s.gameTime + 0.55;
  const crisis = danger(s);
  observeCamp(s);
  observeBlackout(s);
  // A storm or attack can remove a newly paid appliance before its
  // first powered shift. Requote after the hazard clears, without ever
  // reusing its prior payment or undoing a deliberate removal.
  if (!crisis && handsFreeActive(s) && a.projects.some(p=>p.lostSiteSession!=null))
    a.projects=a.projects.filter(p=>p.status!=='cancelled' || p.lostSiteSession==null ||
      p.siteWithdrawn || (p.goal!=='solar_panel' && p.goal!=='battery'));
  for (const p of a.projects) {
    if (p.status === 'cancelled') continue;
    if (p.siteWithdrawn && p.paid && (p.goal==='solar_panel'||p.goal==='battery'||p.goal==='stove') &&
        p.site && !get(s,p.site)?.structure && !get(s,p.site)?.blueprint) {
      stop(s,p,'Power project withdrawn by player.'); continue;
    }
    if (p.goal === 'wood' && handsFreeActive(s) && mode(policyFor(s), 'wood') === 'delegate' &&
        !p.paid && (p.status === 'blocked' || p.status === 'proposed')) {
      // An old unapproved quote with no outstanding delivery has no job site.
      // Retire it before another restock can be considered.
      if (p.target <= s.resources.wood) {
        release(s,p);
        p.status = 'used';
        note(s,p,'Previous timber request already covered.');
        continue;
      }
      if (p.decision !== 'player' && p.target === policyFor(s).woodTarget)
        p.supplySession = s.living?.sessions;
    }
    if (handsFreeActive(s) && p.goal==='table' && p.paid && p.site && get(s,p.site)?.designation==='deconstruct') {
      stop(s,p,'The table is marked for removal. Request a new one when ready.');
      continue;
    }
    if (p.goal==='farm' && p.site && (p.status==='operational'||p.status==='used')) {
      const plot=farmTiles(p.site).map(pt=>get(s,pt));
      if (plot.some(t=>t?.zone!=='grow')) stop(s,p,'Plot changed. Remaining crops kept.');
      else if (p.status!=='used' && plot.some(t=>t.natural==='crop_rice')) {
        p.status='used';
        const plant=plot.find(t=>t.natural==='crop_rice')!;
        note(s,p,crops[cropOf(plant)].name+' planted');
      }
      continue;
    }
    // A fourth resident does not have to wait until all three original residents
    // sleep. Keep the result briefly visible before offering a separate quote.
    const needExtension = p.status === 'operational' && (p.goal==='dorm' ? missingBeds(s)>0 :
      (p.goal==='sandbag' && need(s,'sandbag')) || (p.goal==='stove' && need(s,'stove'))) &&
      !s.alerts.some(a => a.projectId === p.id && s.gameTime - a.createdAt < 12);
    if (p.status === 'used' || needExtension) {
      if (p.paid && need(s, p.goal)) {
        // A fulfilled plan is distinct from a cancellation. Growth or destruction
        // can create another need, which requires its own fresh authorization.
        note(s, p, 'The crew needs a new plan.');
        a.projects = a.projects.filter((old) => old !== p);
      }
      continue;
    }
    if (!p.paid && !need(s, p.goal)) {
      stop(s, p, 'Already built or planned.');
      continue;
    }
    if (p.status === 'paused' && (!p.deferred || p.retryAt > s.gameTime)) continue;
    if (pledgeHeld(s,p)) continue;
    if (p.status !== 'operational' && !home(s).some(c => c.id === p.ownerId)) {
      const role = p.status === 'gathering' || p.goal === 'wood' ? 'grower' : 'builder';
      const successor = candidates(s, role)[0];
      if (successor) {
        p.ownerId = successor.id;
        p.crew = [successor.id];
        if (!p.announced && !home(s).some(c => c.id === p.proposerId)) p.proposerId = successor.id;
        note(s, p, successor.name + ' took over the work.');
      }
    }
    const hold = projectDanger(s,p,crisis) || coldDelivery(s,p) || (!p.paid || p.status==='building' ? priorityBlock(s,p.goal) : undefined);
    if (p.status === 'operational' && !hold) p.blocked = undefined;
    if (hold) {
      if (p.status === 'gathering' && !p.suspended) {
        if (hold===warmth||hold===coldTrees) rememberColdTrip(s,p);
        p.suspended = p.marked.slice();
        if (handsFreeActive(s) && p.decision==='delegate') {
          stopProjectTrips(s, p, 'unsafe');
        }
        release(s, p);
      }
      if (p.blocked !== hold) {
        p.blocked = hold;
        note(s, p, hold);
      }
      continue;
    }
    if (p.paid) {
      inspect(s,p);
      const status=checkGridUse(s,p);
      if (status) note(s,p,status);
    }
    else if (p.status === 'gathering') advance(s, p);
    else if (p.retryAt <= s.gameTime || p.status === 'paused' || p.blocked === warmth || (p.blocked===coldTrees && !isHardFreezeForLogging(s))) {
      p.deferred = false;
      refresh(s, p);
    }
  }
  const pol = policyFor(s);
  const delegated = (goal: Goal) => mode(pol, goal) === 'delegate';
  if (handsFreeActive(s)) {
    // Under Autopilot / hands-free, never leave a nagging blocked heater card demanding
    // the player manually clear a tile inside a packed starter dorm; defer silently
    // until a spacious room with open floor tiles is built.
    a.projects = a.projects.filter(
      (p) =>
        !(
          !p.paid &&
          p.goal === 'heater' &&
          p.status === 'blocked' &&
          !p.site &&
          delegated('heater') &&
          p.blocked === 'Clear one tile inside a sheltered room.'
        )
    );
  }
  if ((crisis && crisis !== warmth) || !home(s).length) return;
  const active = (goal: Goal) => a.projects.find((p) => p.goal === goal);
  // A request for a separate resource can be scoped while a timber
  // delivery is in progress. No new build or wood reservation here.
  if (handsFreeActive(s) && !crisis && s.research.unlocked.electricity &&
      s.resources.stone<(STRUCTURES.sandbag.cost.stone??0) && !active('sandbag') &&
      delegated('sandbag') && need(s,'sandbag') && !missingBeds(s)) create(s,'sandbag');
  // Keep a single unpaid reservation. A second project can only draw from
  // inventory after the first has converted its claim into paid blueprints.
  if (a.projects.some((p) => p.status === 'gathering')) return;
  if (!active('dorm') && mode(pol, 'dorm') !== 'manual' && need(s, 'dorm') && !hasActiveBreachRepair(s)) create(s, 'dorm');
  if (crisis) {
    if (crisis===warmth && need(s,'campfire') && mode(pol,'campfire')!=='manual') {
      const fire=active('campfire') ?? create(s,'campfire');
      if (fire?.status==='proposed' && !fire.blocked && delegated('campfire')) begin(s,fire,'delegate');
    }
    return;
  }

  // Food plots use neither supplies nor builder time. Even while waiting
  // for more beds, a grower can start the next block within the same permit.
  // Never replace a cancelled, pending, paused or unplanted plan.
  if(fieldMandate(s) && s.season!=='winter' && getAmbientTemperature(s)>0 && need(s,'farm')) {
    const previous=active('farm');
    const planted=previous?.site && previous.status==='used' && farmTiles(previous.site)
      .filter(pt=>{const t=get(s,pt);return t.zone==='grow' && !t.zonePolicy && t.natural==='crop_rice';}).length>=3;
    if((!previous || planted) && candidates(s,'grower').length) {
      const farm=create(s,'farm');
      if(farm?.status==='proposed' && !farm.blocked)begin(s,farm,'delegate');
    }
  }
  // A reported wall defect holds the furniture budget until verified.
  const waiting=active('table');
  if(handsFreeActive(s) && waiting?.status==='blocked' && waiting.pledge?.repair)return;
  const dormBuilding = active('dorm')?.status === 'building';
  const shelterFirst = getAmbientTemperature(s) <= 5 && (missingBeds(s) > 0 || dormBuilding);
  const sheltered=getColonyIndex(s).shelteredBeds>=s.pawns.filter(alive).length;
  const propose=(goal:Goal)=>{
    if (a.withdrawn?.[goal] || active(goal) || mode(pol,goal)==='manual' || !need(s,goal)) return false;
    if (handsFreeActive(s) && delegated(goal) && goal === 'heater' && !findSites(s, 'heater', pol.radius).length) {
      return false;
    }
    return !!create(s,goal);
  };
  const promise=s.campLife?.arc;
  const kitchenPromise=promise?.choice==='give' && ['deliver','recover','promise','work'].includes(promise.stage);
  if (!dormBuilding && !shelterFirst && sheltered && !kitchenPromise) {
    if (!need(s,'campfire') || mode(pol,'campfire')==='manual' || active('campfire')?.deferred ||
        active('campfire')?.status==='cancelled') propose('table');
    else propose('campfire');
  }
  const pendingPlan=(p:Project)=>p.status==='proposed' && (!handsFreeActive(s) || delegated(p.goal));
  const queued=a.projects.some(p=>p.goal!=='wood' && (p.status==='building' || pendingPlan(p)));
  if (
    !queued && !dormBuilding && !shelterFirst &&
    !active('desk') &&
    mode(pol, 'desk') !== 'manual' &&
    need(s, 'desk') &&
    (getColonyIndex(s).shelteredBeds >= s.pawns.filter(alive).length ||
      s.pendingSuggestion?.actionKind === 'build_desk')
  )
    create(s, 'desk');
  if (!queued && sheltered && !shelterFirst && !a.projects.some(pendingPlan)) {
    const idx=getColonyIndex(s);
    const foodPerMouth=s.day>=2 || s.season==='autumn' || s.season==='winter' ? 6 : 3;
    const foodShort=idx.growTiles.filter(foodPlot).length<home(s).length*foodPerMouth || s.pendingSuggestion?.actionKind==='expand_farm';
    const power=!!s.research.unlocked.electricity;
    const heating=(getAmbientTemperature(s)<=5 || s.biome==='tundra') && !s.civicIdea && !!idx.structureCounts.solar_panel;
    const order:Goal[]=[];
    if (foodShort) order.push('farm');
    // After a reported breach, cover need not wait for the electrical grid.
    if (handsFreeActive(s) && s.postRaidProposal && s.resources.stone>=3) order.push('sandbag');
    if (power) {
      order.push('solar_panel');
      if (heating) order.push('heater');
      order.push('battery','sandbag');
      if (!active('stove') && stoveExpansionReady(s)) order.push('stove');
    }
    order.some(propose);
  }
  const old = active('wood');
  const restock = woodTarget(s);
  // A cancellation stands throughout this mandate. A *new* mandate may
  // respond to a fresh shortage with its own quote, never the old permission.
  const stale = handsFreeActive(s) && old?.status === 'cancelled' && old.supplySession !== s.living?.sessions &&
    s.resources.wood <= pol.reserve;
  if (delegated('wood') && s.resources.wood < restock && (!old || old.status === 'used' || stale) &&
    !a.projects.some(p=>p.status==='proposed'&&delegated(p.goal))) create(s, 'wood', restock, true);
  const pending = a.projects.filter(p => p.status === 'proposed' && delegated(p.goal) && !p.blocked &&
    (!shelterFirst || p.goal !== 'desk'));
  // Newly opened cards are at the front of the presentation list. During
  // delegation their display order must not award the last free timber.
  if (handsFreeActive(s) && pending.length > 1) {
    const { goalOrder } = getBiomePriorityPlan(s);
    pending.sort((l, r) => goalOrder.indexOf(l.goal) - goalOrder.indexOf(r.goal));
  }
  if (pending.length) begin(s, pending[0], 'delegate');
}

// Called after real food consumption, before the eat job is cleared.
export function recordMeal(s: GameState, pawn: Pawn, nearTable: boolean) {
  const x=pawn.job.targetX,y=pawn.job.targetY;
  const tile=x!=null && y!=null ? s.tiles[y]?.[x] : undefined;
  const table=nearTable && tile?.structure?.type==='table' ? tile : undefined;
  if (table) {
    const history=table.structure?.history;
    if (history && !history.firstUserId) {
      history.firstUserId=pawn.id;
      history.firstUserName=pawn.name;
    }
    const p=s.autonomy?.projects.find(p=>p.goal==='table' && p.paid && p.site && same(p.site,table));
    if (p?.status==='building') inspect(s,p);
    if (p && (p.status==='operational'||p.status==='used') && !p.usedBy.includes(pawn.id)) {
      p.status='used';
      p.usedBy.push(pawn.id);
      if (p.usedBy.length===1) effect(s,p,pawn,'share',pawn.name+' ate at our new table.',
        'No diners',pawn.name+' ate here',table);
      note(s,p,pawn.name+' ate at the shared table.');
    }
  }
  shareAPlace(s,pawn,table);
}

// ============================================================================
// Post-Research Infrastructure Review (RF-177) & Timber Shortage Inspector (RF-172)
// ============================================================================

export interface TechAdoptionReview {
  tech: TechId;
  techName: string;
  adopted: boolean;
  proposedGoal?: Goal;
  proposedStructure?: StructureType;
  benefitMeasured: string;
  blocker?: string;
  priority: number;
}

export interface PostResearchReport {
  unlockedCount: number;
  adoptedCount: number;
  pendingProposals: TechAdoptionReview[];
  reviews: TechAdoptionReview[];
  summary: string;
}

/**
 * RF-177: Reviews every unlocked technology, proposes unmet unlocked infrastructure
 * (respecting player policy & vetoes), and reports real measured benefits once adopted.
 */
export function reviewPostResearchInfrastructure(s: GameState): PostResearchReport {
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const pol = policyFor(s);
  const power = getColonyPower(s);
  const temp = getAmbientTemperature(s);
  const crew = home(s);
  const reviews: TechAdoptionReview[] = [];

  for (const def of TECH_TREE) {
    const tech = def.id;
    if (!s.research.unlocked[tech]) continue;

    let adopted = false;
    let proposedGoal: Goal | undefined;
    let proposedStructure: StructureType | undefined;
    let benefitMeasured = '';
    let blocker: string | undefined;
    let priority = 50;

    if (tech === 'electricity') {
      const solars = c.solar_panel ?? 0;
      const batteries = c.battery ?? 0;
      const coldNeed = temp <= 5 && !(c.heater ?? 0);
      const hotNeed = temp >= 32 && !(c.cooler ?? 0);
      adopted = solars > 0 && batteries > 0 && !coldNeed;
      if (!solars) {
        proposedGoal = 'solar_panel';
        proposedStructure = 'solar_panel';
        priority = 95;
        if (s.resources.steel < (STRUCTURES.solar_panel.cost.steel ?? 0)) {
          blocker = `Need ${Math.ceil((STRUCTURES.solar_panel.cost.steel ?? 0) - s.resources.steel)} steel for Solar Panel.`;
        } else if (mode(pol, 'solar_panel') === 'manual') {
          blocker = 'Solar panel policy is set to manual.';
        }
      } else if (!batteries) {
        proposedGoal = 'battery';
        proposedStructure = 'battery';
        priority = 90;
        if (s.resources.steel < (STRUCTURES.battery.cost.steel ?? 0)) {
          blocker = `Need ${Math.ceil((STRUCTURES.battery.cost.steel ?? 0) - s.resources.steel)} steel for Battery.`;
        }
      } else if (coldNeed) {
        proposedGoal = 'heater';
        proposedStructure = 'heater';
        priority = 88;
      } else if (hotNeed) {
        proposedStructure = 'cooler';
        priority = 82;
      }
      benefitMeasured =
        solars > 0
          ? `${solars} solar panel(s) (${power.generated}W), ${batteries} battery bank(s) (${power.storedWh}/${power.maxWh}Wh).`
          : 'Electricity unlocked but no solar generation built yet.';
    } else if (tech === 'medicine_craft') {
      const medBeds = c.med_bed ?? 0;
      adopted = medBeds > 0;
      if (!adopted) {
        proposedStructure = 'med_bed';
        priority = 86;
        const steelNeed = STRUCTURES.med_bed.cost.steel ?? 0;
        if (s.resources.steel < steelNeed) {
          blocker = `Need ${Math.ceil(steelNeed - s.resources.steel)} steel for clinic Med Bed.`;
        } else if (s.autonomy?.withdrawn?.dorm || mode(pol, 'dorm') === 'manual') {
          blocker = 'Housing/clinic expansion is manual or vetoed.';
        }
      }
      benefitMeasured = adopted
        ? `${medBeds} Med Bed(s) active (2x healing & immunity recovery).`
        : 'Field Medicine unlocked; propose a dedicated clinic room with a Med Bed.';
    } else if (tech === 'irrigation') {
      const tanks = c.irrigator ?? 0;
      const irrigatedCount = idx.growTiles.filter((t) =>
        (idx.structureTiles.irrigator ?? []).some((src) => (t.x - src.x) ** 2 + (t.y - src.y) ** 2 <= 25)
      ).length;
      adopted = tanks > 0;
      if (!adopted) {
        proposedStructure = 'irrigator';
        priority = 76;
        if (s.resources.steel < (STRUCTURES.irrigator.cost.steel ?? 0)) {
          blocker = `Need ${Math.ceil((STRUCTURES.irrigator.cost.steel ?? 0) - s.resources.steel)} steel for Irrigation Tank.`;
        }
      }
      benefitMeasured = adopted
        ? `${tanks} Irrigation Tank(s) boosting ${irrigatedCount} crop tiles (+35% growth).`
        : 'Passive +15% irrigation active; build an Irrigation Tank beside fields for +35%.';
    } else if (tech === 'horticulture') {
      const foodTiles = idx.growTiles.filter(foodPlot).length;
      adopted = foodTiles >= Math.max(4, crew.length * 2);
      if (!adopted) {
        proposedGoal = 'farm';
        priority = 74;
      }
      benefitMeasured = `+1 harvest yield active across ${foodTiles} food tile(s).`;
    } else if (tech === 'weaving') {
      const looms = c.loom ?? 0;
      const sewing = c.sewing_table ?? 0;
      adopted = looms > 0 && sewing > 0;
      if (!adopted) {
        proposedStructure = looms === 0 ? 'loom' : 'sewing_table';
        priority = 70;
      }
      benefitMeasured = `${looms} loom(s), ${sewing} sewing table(s); ${s.wardrobe?.cloth ?? 0} cloth stored.`;
    } else if (tech === 'milling') {
      const mills = c.mill ?? 0;
      adopted = mills > 0;
      if (!adopted) {
        proposedStructure = 'mill';
        priority = 66;
      }
      benefitMeasured = adopted
        ? `${mills} Grain Mill(s) producing +50% flour per batch.`
        : 'Stone Milling unlocked; build a Grain Mill to stretch grain reserves.';
    } else if (tech === 'metallurgy') {
      const forges = c.forge ?? 0;
      adopted = forges > 0;
      if (!adopted) {
        proposedStructure = 'forge';
        priority = 68;
      }
      benefitMeasured = adopted
        ? `${forges} Charcoal Forge(s) operational for tool steel.`
        : 'Tool Steel unlocked; build a Charcoal Forge to craft hardened tools.';
    } else if (tech === 'herbalism') {
      const benches = c.herb_bench ?? 0;
      adopted = benches > 0;
      if (!adopted) {
        proposedStructure = 'herb_bench';
        priority = 72;
      }
      benefitMeasured = adopted
        ? `${benches} Herbalist Bench(es) ready (${s.resources.medicine} medicine in stock).`
        : 'Herbalism unlocked; build an Herbalist Bench for concentrated remedies.';
    } else if (tech === 'stonecutting') {
      const stoneWalls = c.stone_wall ?? 0;
      adopted = stoneWalls > 0 || s.resources.stone >= 30;
      if (!adopted) {
        proposedGoal = 'sandbag';
        proposedStructure = 'stone_wall';
        priority = 64;
      }
      benefitMeasured = `+50% mining yield active; ${stoneWalls} stone wall(s), ${Math.floor(s.resources.stone)} stone stored.`;
    } else if (tech === 'armory') {
      const armored = crew.filter((p) => p.hasArmor).length;
      const advancedWeapons = crew.filter((p) => p.weapon === 'smg' || p.weapon === 'charge_rifle').length;
      adopted = armored > 0 || advancedWeapons > 0;
      priority = 80;
      if (!adopted && s.resources.steel < 36) {
        blocker = 'Mine or trade steel to craft Composite Armory gear.';
      }
      benefitMeasured = `${armored}/${crew.length} armored, ${advancedWeapons} advanced firearm(s) equipped.`;
    } else if (tech === 'precision_turrets') {
      const turrets = (c.turret ?? 0) + (c.mortar ?? 0);
      adopted = turrets > 0;
      if (!adopted) {
        proposedStructure = 'turret';
        priority = 84;
        const impact = simulateGridImpact(s, 'turret');
        if (s.resources.steel < (STRUCTURES.turret.cost.steel ?? 0)) {
          blocker = `Need ${Math.ceil((STRUCTURES.turret.cost.steel ?? 0) - s.resources.steel)} steel for Auto-Turret.`;
        } else if (impact.needsMoreSolar) {
          blocker = impact.summary;
        }
      }
      benefitMeasured = adopted
        ? `${c.turret ?? 0} Auto-Turret(s), ${c.mortar ?? 0} Mortar(s) online.`
        : 'Turrets & Mortars unlocked; verify 150W grid headroom before deploying.';
    } else if (tech === 'starship') {
      const reactors = c.ship_reactor ?? 0;
      adopted = reactors > 0;
      if (!adopted) {
        proposedStructure = 'ship_reactor';
        priority = 78;
        const impact = simulateGridImpact(s, 'ship_reactor');
        if (impact.needsMoreSolar || impact.needsMoreBattery) {
          blocker = impact.summary;
        }
      }
      benefitMeasured = adopted
        ? `Ship Reactor built (launch ${s.shipLaunch.active ? `${Math.round(s.shipLaunch.progress)}%` : 'standby'}).`
        : 'Orbital Launch Drive unlocked; prepare 200W sustained grid & 90 steel.';
    }

    reviews.push({
      tech,
      techName: def.name,
      adopted,
      proposedGoal,
      proposedStructure,
      benefitMeasured,
      blocker,
      priority,
    });
  }

  reviews.sort((a, b) => Number(a.adopted) - Number(b.adopted) || b.priority - a.priority);
  const pendingProposals = reviews.filter((r) => !r.adopted);
  const adoptedCount = reviews.length - pendingProposals.length;
  const summary =
    reviews.length === 0
      ? 'No technologies unlocked yet.'
      : `${adoptedCount}/${reviews.length} unlocked tech(s) adopted` +
        (pendingProposals.length > 0
          ? `; next: ${pendingProposals[0].techName} (${pendingProposals[0].proposedStructure ?? pendingProposals[0].proposedGoal ?? 'upgrade'}).`
          : '; all unlocked infrastructure in use.');

  return {
    unlockedCount: reviews.length,
    adoptedCount,
    pendingProposals,
    reviews,
    summary,
  };
}

/**
 * RF-177: Triggers post-research infrastructure proposals for unmet unlocked tech
 * (creating quotes for supported Goals and advancing clinic expansion for medicine_craft),
 * strictly honoring manual policy, player vetoes, crisis holds, and reserves.
 */
export function applyPostResearchProposals(s: GameState): {
  report: PostResearchReport;
  proposed: string[];
  skipped: Array<{ tech: TechId; reason: string }>;
} {
  const report = reviewPostResearchInfrastructure(s);
  const proposed: string[] = [];
  const skipped: Array<{ tech: TechId; reason: string }> = [];
  const crisis = danger(s);
  if (crisis || !home(s).length) {
    for (const item of report.pendingProposals) {
      skipped.push({ tech: item.tech, reason: crisis ?? 'No colonists at camp.' });
    }
    return { report, proposed, skipped };
  }

  const pol = policyFor(s);
  const a = data(s);
  for (const item of report.pendingProposals) {
    if (item.tech === 'medicine_craft') {
      const wave = stepSettlementExpansion(s);
      if (wave && wave.kind === 'clinic' && wave.status !== 'cancelled') {
        proposed.push('clinic');
      } else {
        const growth = analyzeSettlementGrowth(s);
        skipped.push({ tech: item.tech, reason: growth.blocker ?? item.blocker ?? 'Clinic waiting for basics.' });
      }
      continue;
    }
    if (!item.proposedGoal) continue;
    const goal = item.proposedGoal;
    if (a.withdrawn?.[goal]) {
      skipped.push({ tech: item.tech, reason: `${goal} was vetoed by player.` });
      continue;
    }
    if (mode(pol, goal) === 'manual') {
      skipped.push({ tech: item.tech, reason: `${goal} is under manual policy.` });
      continue;
    }
    if (a.projects.some((p) => p.goal === goal && !['cancelled', 'used'].includes(p.status))) {
      skipped.push({ tech: item.tech, reason: `${goal} already has an active plan.` });
      continue;
    }
    if (!need(s, goal)) continue;
    const created = create(s, goal);
    if (created) proposed.push(goal);
  }
  return { report, proposed, skipped };
}

/**
 * RF-172: Returns concrete non-destructive timber alternatives for a blocked/active project
 * or the colony's wood target, without ever violating player radius or reserve boundaries.
 */
export function inspectTimberShortage(s: GameState, p?: Project): TimberAlternativesReport {
  const pol = policyFor(s);
  const targetProject = p ?? focusProject(s);
  const neededWood = targetProject?.target ?? Math.max(pol.woodTarget, pol.reserve + 20);
  return assessTimberAlternatives(s, neededWood, pol.radius);
}

/**
 * RF-240: Applies weather/soil/labor-aware crop selection onto a 2×2 farm plot site
 * (essential in desert sand where rice cannot grow, or when rotating for herbs/fiber).
 */
export function proposeAdaptiveFarmCrop(s: GameState, site: Point, goal?: ColonyCropGoal) {
  const tiles = farmTiles(site)
    .map((pt) => get(s, pt))
    .filter((t): t is NonNullable<typeof t> => !!t);
  return applyRecommendedCropPlan(s, tiles, { goal });
}

export type BiomeStrategyProfile = 'temperate' | 'desert' | 'tundra';

export interface BiomePriorityPlan {
  biome: BiomeStrategyProfile;
  ambientTemp: number;
  extremeCold: boolean;
  extremeHeat: boolean;
  woodTargetBuffer: number;
  goalOrder: Goal[];
  thermalFocus: 'heating' | 'cooling' | 'balanced';
  compactRadius: number;
  rationale: string;
}

/**
 * Returns biome-differentiated priority ordering, wood buffer target, compact
 * working radius, and thermal focus across temperate, desert, and tundra starts.
 */
export function getBiomePriorityPlan(s: GameState): BiomePriorityPlan {
  const pol = policyFor(s);
  const ambientTemp = getAmbientTemperature(s);
  const biome: BiomeStrategyProfile =
    s.biome === 'tundra' ? 'tundra' : s.biome === 'desert' ? 'desert' : 'temperate';
  const extremeCold = ambientTemp <= 3 || s.weather.type === 'cold_snap';
  const extremeHeat = ambientTemp >= 34 || s.weather.type === 'heatwave';

  if (biome === 'tundra') {
    const woodTargetBuffer = pol.woodTarget > 0 ? Math.max(pol.woodTarget, pol.reserve + 20, 100) : 0;
    return {
      biome,
      ambientTemp,
      extremeCold,
      extremeHeat: false,
      woodTargetBuffer,
      goalOrder: [
        'campfire',
        'dorm',
        'heater',
        'table',
        'desk',
        'wood',
        'solar_panel',
        'battery',
        'sandbag',
        'farm',
        'stove',
      ],
      thermalFocus: 'heating',
      compactRadius: ambientTemp <= 3 ? Math.min(pol.radius, 12) : pol.radius,
      rationale:
        'Tundra survival: prioritize hearth, enclosed warm shelter, early heater, desk, and a 100+ wood buffer before non-essential expansion.',
    };
  }

  if (biome === 'desert') {
    const woodTargetBuffer = pol.woodTarget > 0 ? Math.max(pol.woodTarget, pol.reserve) : 0;
    return {
      biome,
      ambientTemp,
      extremeCold: false,
      extremeHeat,
      woodTargetBuffer,
      goalOrder: [
        'dorm',
        'campfire',
        'farm',
        'table',
        'desk',
        'solar_panel',
        'battery',
        'sandbag',
        'stove',
        'wood',
        'heater',
      ],
      thermalFocus: 'cooling',
      compactRadius: extremeHeat ? Math.min(pol.radius, 13) : pol.radius,
      rationale:
        'Desert survival: prioritize shaded compact dorm, meal/food security, and solar-battery cooling progression before long-distance builds.',
    };
  }

  return {
    biome,
    ambientTemp,
    extremeCold,
    extremeHeat,
    woodTargetBuffer: pol.woodTarget > 0 ? Math.max(pol.woodTarget, pol.reserve) : 0,
    goalOrder: [
      'campfire',
      'dorm',
      'heater',
      'farm',
      'table',
      'desk',
      'solar_panel',
      'battery',
      'sandbag',
      'wood',
      'stove',
    ],
    thermalFocus: extremeCold ? 'heating' : extremeHeat ? 'cooling' : 'balanced',
    compactRadius: pol.radius,
    rationale: 'Temperate balanced progression: shelter, hearth, farm, dining, research, grid, and perimeter cover.',
  };
}

export type RecommendedDistrictKey =
  | 'production_hall'
  | 'tavern_hall'
  | 'hearth_cafe_hall'
  | 'entertainment_hall'
  | 'cold_cellar'
  | 'clinic'
  | 'stone_fortification';

export interface ColonyDistrictSurplusPlan {
  hasSurplus: boolean;
  woodSurplus: number;
  steelSurplus: number;
  stoneSurplus: number;
  needsProductionDistrict: boolean;
  needsSocialDistrict: boolean;
  needsColdCellar: boolean;
  needsClinic: boolean;
  needsStoneFortification: boolean;
  districtFocus: DistrictFocus;
  recommendedDistricts: RecommendedDistrictKey[];
  summary: string;
}

/**
 * Evaluates real surplus resources above policy reserves so surplus planning
 * directs Homestead/Town/Industrial colonies toward spacious Production Halls,
 * Tavern/Cafe/Game Halls, enclosed Stone Cold Cellars (<5°C), Clinics, and
 * Stone Fortifications while honoring active Leader AI `district_focus`.
 */
export function assessColonyDistrictSurplus(s: GameState): ColonyDistrictSurplusPlan {
  const pol = policyFor(s);
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const rooms = analyzeAllRooms(s);
  const woodReserve = Math.max(pol.reserve, 25);
  const woodSurplus = Math.max(0, Math.floor(s.resources.wood) - woodReserve);
  const steelSurplus = Math.max(0, Math.floor(s.resources.steel) - 30);
  const stoneSurplus = Math.max(0, Math.floor(s.resources.stone) - 10);

  const hasSpaciousWorkshop = Array.from(idx.rooms.values()).some(
    (r) => r.kind === 'workshop' && r.tileCount >= 9
  );
  const hasStoneColdCellar = rooms.some(
    (r) => r.dynamicFunction === 'cold_storage' && getRoomTemperature(s, r.roomId).insulation >= 0.8
  );
  const hasStoneCellarShell = rooms.some(
    (r) => r.dynamicFunction === 'cellar_storage' && getRoomTemperature(s, r.roomId).insulation >= 0.8
  );
  const hasCoreGrid =
    Boolean(s.research.unlocked.electricity) &&
    (c.solar_panel ?? 0) >= 1 &&
    (c.battery ?? 0) >= 1;

  const needsProductionDistrict = !hasSpaciousWorkshop || idx.productionStationCount < 2;
  const needsSocialDistrict =
    (c.tavern_bar ?? 0) === 0 || (c.hearth_cafe ?? 0) === 0 || (c.game_hall ?? 0) === 0;
  const needsColdCellar =
    hasCoreGrid &&
    !hasStoneColdCellar &&
    (hasStoneCellarShell || s.resources.stone >= 60);
  const needsClinic =
    Boolean(s.research.unlocked.medicine_craft) && (c.med_bed ?? 0) === 0;
  const needsStoneFortification =
    (s.resources.stone >= 50 || (s.day >= 8 && s.resources.stone >= 22)) &&
    (c.stone_wall ?? 0) < 8;
  const districtFocus: DistrictFocus = getCivDirectives(s)?.districtFocus ?? 'balanced';

  const recommendedDistricts: RecommendedDistrictKey[] = [];
  if (s.resources.wood >= 120 || s.day >= 4) {
    if (needsProductionDistrict) recommendedDistricts.push('production_hall');
    if ((c.tavern_bar ?? 0) === 0) recommendedDistricts.push('tavern_hall');
    if ((c.hearth_cafe ?? 0) === 0 && s.resources.stone >= 10) recommendedDistricts.push('hearth_cafe_hall');
    if ((c.game_hall ?? 0) === 0) recommendedDistricts.push('entertainment_hall');
  }
  if (needsColdCellar) recommendedDistricts.push('cold_cellar');
  if (needsClinic) recommendedDistricts.push('clinic');
  if (needsStoneFortification) recommendedDistricts.push('stone_fortification');

  const focusKey: Partial<Record<DistrictFocus, RecommendedDistrictKey>> = {
    production_hall: 'production_hall',
    tavern: 'tavern_hall',
    hearth_cafe: 'hearth_cafe_hall',
    entertainment: 'entertainment_hall',
    fortify: 'stone_fortification',
  };
  const prioritized = focusKey[districtFocus];
  if (prioritized) {
    const idxFocus = recommendedDistricts.indexOf(prioritized);
    if (idxFocus > 0) {
      recommendedDistricts.splice(idxFocus, 1);
      recommendedDistricts.unshift(prioritized);
    }
  }

  const hasSurplus =
    (s.resources.wood >= 120 ||
      s.resources.stone >= 50 ||
      (s.day >= 8 && s.resources.stone >= 22) ||
      (s.day >= 4 && s.resources.wood >= woodReserve + 28)) &&
    recommendedDistricts.length > 0;
  const summary = hasSurplus
    ? `Surplus ready (${woodSurplus}w/${steelSurplus}s/${stoneSurplus}st above reserve${districtFocus !== 'balanced' ? ` · focus ${districtFocus}` : ''}): invest in ${recommendedDistricts.join(', ')}.`
    : 'Colony districts match current material reserves.';

  return {
    hasSurplus,
    woodSurplus,
    steelSurplus,
    stoneSurplus,
    needsProductionDistrict,
    needsSocialDistrict,
    needsColdCellar,
    needsClinic,
    needsStoneFortification,
    districtFocus,
    recommendedDistricts,
    summary,
  };
}

export {
  computeKitchenScalingOutlook,
  targetStoveCount,
  type KitchenScalingOutlook,
  evaluateLoadShedding,
  stepLoadShedding,
  getPowerPriorityPolicy,
  setPowerPriorityPolicy,
  isApplianceShed,
  simulateGridImpact,
  calculateSeasonalReserveBudget,
  planColonyCropRotation,
  selectCropForPlot,
};



