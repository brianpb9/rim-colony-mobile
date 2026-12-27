import { isTileWalkable } from '../pathfinding';
import { withinArea } from './projectSites';
import { SECONDS_PER_DAY, STRUCTURES } from '../constants';
import { getColonyIndex } from '../colonyIndex';
import { getColonyPower } from '../engine';
import type { GameState, Pawn, Tile } from '../types';
import { effect } from './deliberation';
import { handsFreeActive } from './living';
import type { Project } from './planTypes';

// Keep a real night outage as evidence. A daytime flare and merely unlocking
// Electricity don't count. The mandate allows at most one additional battery.
export function observeBlackout(s: GameState) {
  if (!handsFreeActive(s) || !s.autonomy || (s.hour >= 6 && s.hour <= 19) ||
      s.weather.type === 'solar_flare' || !s.research.unlocked.electricity) return;
  const c = getColonyIndex(s).structureCounts;
  if (c.battery !== 1 || !c.solar_panel) return;
  const power = getColonyPower(s);
  if (!power.powered && power.storedWh <= 2 && power.demand > 0) s.autonomy.outage = s.gameTime;
}

export function extendStorage(s: GameState) {
  const when = s.autonomy?.outage;
  if (!handsFreeActive(s) || when == null || s.gameTime < when || s.gameTime - when > 2 * SECONDS_PER_DAY ||
      s.autonomy?.policy.overrides.battery && s.autonomy.policy.overrides.battery !== 'delegate') return false;
  const c = getColonyIndex(s).structureCounts;
  const {demand, maxWh} = getColonyPower(s);
  // A second battery won't help if there is no daytime surplus with which to charge it.
  return c.battery === 1 && !!c.solar_panel && demand * 11 > maxWh && (420 * c.solar_panel - demand) * 13 > maxWh;
}

// First production, distinct from physical construction. A panel built at
// night must wait until sunrise, and storage must actually receive energy.
export function checkGridUse(s: GameState, p: Project) {
  if (!p.site || !handsFreeActive(s) || !p.paid || p.status !== 'operational' ||
      (p.goal !== 'solar_panel' && p.goal !== 'battery')) return;
  const {generated, storedWh, maxWh} = getColonyPower(s);
  const panel = p.goal === 'solar_panel';
  if (panel ? s.hour < 6 || s.hour > 19 || generated <= 0 : storedWh <= maxWh - 600) return;
  const actor = s.pawns.find(c => c.id === p.ownerId && !c.dead && !c.awayOnExpeditionId) ??
    s.pawns.find(c => c.faction === 'colony' && !c.dead && !c.awayOnExpeditionId);
  if (!actor) return;
  const label = panel ? 'Solar online · ' + generated + ' W across camp.' :
    'Battery bank · ' + storedWh + ' of ' + maxWh + ' Wh stored.';
  p.status = 'used';
  effect(s,p,actor,'power',label,panel?'No daylight output':'Awaiting charge',label,p.site);
  return label;
}

// A researcher can occupy an adjacent building site for an entire study.
// Let them walk to a free side of the same desk, without changing research
// progress, placing a structure on a person, or taking over a manual job.
export function makeRoomForPower(s: GameState, p: Project) {
  if (p.status !== 'building' || !p.site || !p.paid || p.decision !== 'delegate' ||
      (p.goal !== 'battery' && p.goal !== 'solar_panel' && p.goal !== 'stove' && p.goal !== 'heater') ||
      !handsFreeActive(s) || s.gameTime - (p.approvedAt ?? s.gameTime) < 8) return;
  const {x,y} = p.site;
  const worker = s.pawns.find(c => c.faction==='colony' && !c.dead && !c.downed && !c.drafted &&
    !c.awayOnExpeditionId && !c.carrying && !c.bleeding && c.job.type==='research' &&
    Math.floor(c.x)===x && Math.floor(c.y)===y);
  if (!worker) return;
  const {targetX:dx, targetY:dy}=worker.job;
  if (dx==null || dy==null || s.tiles[dy]?.[dx]?.structure?.type!=='research_bench') return;
  for (const [a,b] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    const nx=x+a,ny=y+b, t=s.tiles[ny]?.[nx];
    if (!t || t.fire || t.blueprint || !isTileWalkable(t) || t.terrain==='water' ||
        Math.hypot(nx-dx,ny-dy)>1.5 || !withinArea(s,t,s.autonomy!.policy.radius) ||
        s.pawns.some(c=>!c.dead && !c.awayOnExpeditionId && Math.floor(c.x)===nx && Math.floor(c.y)===ny)) continue;
    worker.path=[{x:nx+.5,y:ny+.5}];
    worker.job={type:'move',label:'Making room for construction',targetX:nx,targetY:ny};
    return;
  }
}

// Only a paid, delegated project can manage its own switch. A player-built
// stove, a withdrawn site and a colony without a live mandate retain the
// original continuous load. Never persist a stale off/on bit in the save.
function managedStove(s:GameState,t:Tile) {
  const a=s.autonomy;
  return !!a && handsFreeActive(s) && !a.withdrawn?.stove &&
    (a.policy.overrides.stove??'delegate')==='delegate' &&
    a.projects.some(p=>p.goal==='stove' && p.paid && p.decision==='delegate' && !p.siteWithdrawn &&
      p.site?.x===t.x && p.site.y===t.y &&
      (p.status==='building' || p.status==='operational' || p.status==='used'));
}

export function stoveDemand(s:GameState,stoves?:Tile[],starting?:Tile) {
  if(!stoves?.length)return 0;
  const watts=STRUCTURES.stove.powerUse!;
  if(!handsFreeActive(s))return watts*stoves.length;
  let demand=0;
  for(const t of stoves) {
    // Preheat from assignment through completion. An interrupted cook
    // releases this load as soon as they release the kitchen.
    if(t===starting || !managedStove(s,t) || s.pawns.some(p=>p.faction==='colony' &&
        !p.dead && !p.downed && !p.awayOnExpeditionId && p.job.type==='cook' &&
        p.job.targetX===t.x && p.job.targetY===t.y)) demand+=watts;
  }
  return demand;
}

// Test the full load before routing the cook. At night use the campfire
// instead of spending the charge needed by existing loads until sunrise.
export function canHeatStove(s:GameState,t:Tile,hasFire:()=>boolean) {
  if(!managedStove(s,t))return true;
  const on=getColonyPower(s,t);
  if(!on.powered)return false;
  if(s.hour>=6 && s.hour<=19)return true;
  const untilSunrise=s.hour<6?6-s.hour:30-s.hour;
  const gridReserve=(on.demand-STRUCTURES.stove.powerUse!)*untilSunrise;
  const preheatAndCook=STRUCTURES.stove.powerUse!*Math.min(untilSunrise,24*5/SECONDS_PER_DAY);
  return on.storedWh>=gridReserve+preheatAndCook+3 || !hasFire();
}

// New throughput is useful after repeated cooking and a raw surplus.
// Protect the same steel cushion as gear and the whole timber target.
// Keep enough discharge capacity for the existing loads and one stove.
export function kitchenOpportunity(s:GameState) {
  const policy=s.autonomy?.policy;
  if(!policy || !handsFreeActive(s) || !s.research.unlocked.electricity || s.defense ||
     s.pendingRaidNegotiation || s.weather.type==='solar_flare' || s.stats.mealsCooked<4)return false;
  const stove=STRUCTURES.stove;
  if(s.resources.steel-(stove.cost.steel??0)<30 ||
     s.resources.wood-(stove.cost.wood??0)<Math.max(policy.woodTarget,policy.reserve))return false;
  const crew=s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&!p.awayOnExpeditionId);
  if(!crew.some(p=>!p.downed && p.roles.cook && p.priorities?.cook!==0) ||
    s.resources.meal<crew.length*2 || s.resources.raw_food<crew.length*2)return false;
  const idx=getColonyIndex(s),n=idx.structureCounts;
  if(!n.battery || !n.solar_panel || n.stove || idx.blueprints.some(t=>t.blueprint?.structure==='stove'))return false;
  const power=getColonyPower(s);
  return power.powered && power.demand+(stove.powerUse??0)<=Math.min(420*n.solar_panel,320*n.battery);
}

// A completed blueprint is not a meal. Credit the kitchen only after
// the cook has actually converted ingredients while power was available.
export function recordStoveMeal(s:GameState,pawn:Pawn,t:Tile) {
  if(t.structure?.type!=='stove')return;
  const project=s.autonomy?.projects.find(p=>p.goal==='stove' && p.paid &&
    p.site?.x===t.x && p.site.y===t.y && (p.status==='operational' || p.status==='used'));
  if(!project)return;
  project.stoveMeals=(project.stoveMeals??0)+1;
  if(project.usedBy.includes(pawn.id))return;
  project.usedBy.push(pawn.id);
  project.status='used';
  effect(s,project,pawn,'stove',pawn.name+' used the electric stove. One meal ready.',
    (s.resources.meal-1)+' meals',s.resources.meal+' meals',t);
}

// Undo, explicit blueprint cancellation and completed deconstruction are
// player decisions. Damage to an appliance never goes through this path.
export function withdrawAppliance(s:GameState,t:Tile) {
  const a=s.autonomy, goal=t.blueprint?.structure??t.structure?.type;
  if (!a || (goal!=='solar_panel' && goal!=='battery' && goal!=='stove'))return;
  (a.withdrawn??={})[goal]=true;
  const project=a.projects.find(p=>p.goal===goal && p.site?.x===t.x && p.site.y===t.y);
  if(project)project.siteWithdrawn=true;
}

export type PowerPlanStage =
  | 'locked'
  | 'need_solar'
  | 'need_battery'
  | 'outage'
  | 'online_no_consumer'
  | 'online';

export interface PowerPlanReport {
  stage: PowerPlanStage;
  powered: boolean;
  generatedW: number;
  demandW: number;
  storedWh: number;
  maxWh: number;
  marginW: number;
  hasBenefit: boolean;
  consumers: {
    stove: number;
    heater: number;
    cooler: number;
    lamp: number;
    turret: number;
    researchBench: number;
    total: number;
  };
  blocker?: string;
  recovery?: string;
}

export function powerBenefitActive(s: GameState): boolean {
  const power = getColonyPower(s);
  if (!power.powered) return false;
  const c = getColonyIndex(s).structureCounts;
  const consumers = (c.stove ?? 0) + (c.heater ?? 0) + (c.cooler ?? 0) +
    (c.lamp ?? 0) + (c.turret ?? 0) + (c.research_bench ?? 0);
  return consumers > 0 && (power.generated > 0 || power.storedWh > 2);
}

export function powerPlanStatus(s: GameState): PowerPlanReport {
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const power = getColonyPower(s);
  const sun = (s.hour >= 6 && s.hour <= 19) ? 420 * (c.solar_panel ?? 0) : 0;
  const batt = power.storedWh >= 60 ? 320 * (c.battery ?? 0) : 0;
  const marginW = s.weather.type === 'solar_flare' ? 0 : sun + batt - power.demand;
  const consumers = {
    stove: c.stove ?? 0,
    heater: c.heater ?? 0,
    cooler: c.cooler ?? 0,
    lamp: c.lamp ?? 0,
    turret: c.turret ?? 0,
    researchBench: c.research_bench ?? 0,
    total: (c.stove ?? 0) + (c.heater ?? 0) + (c.cooler ?? 0) +
      (c.lamp ?? 0) + (c.turret ?? 0) + (c.research_bench ?? 0),
  };
  const hasBenefit = powerBenefitActive(s);
  const base = {
    powered: power.powered,
    generatedW: power.generated,
    demandW: power.demand,
    storedWh: power.storedWh,
    maxWh: power.maxWh,
    marginW,
    hasBenefit,
    consumers,
  };
  if (!s.research.unlocked.electricity) {
    return { ...base, stage: 'locked', blocker: 'Research Electricity first.', recovery: 'Assign a colonist to Research at a desk.' };
  }
  const a = s.autonomy;
  const checkGoal = (goal: 'solar_panel' | 'battery') => {
    const plan = a?.projects.find(p => p.goal === goal);
    const mode = a?.policy.overrides[goal] ?? 'delegate';
    if (a?.withdrawn?.[goal] || mode !== 'delegate') {
      return {
        blocker: STRUCTURES[goal].name + ' is under manual control.',
        recovery: 'Delegate ' + goal + ' in Policies or place it manually.',
      };
    }
    if (plan?.blocked) {
      return { blocker: plan.blocked, recovery: s.living?.readiness?.oreBlock || 'Supply missing materials or open a build site.' };
    }
    const needSteel = Math.max(0, (STRUCTURES[goal].cost.steel ?? 0) - Math.floor(s.resources.steel));
    const needWood = Math.max(0, (STRUCTURES[goal].cost.wood ?? 0) - Math.floor(s.resources.wood));
    if (needSteel > 0 || needWood > 0) {
      const parts = [...(needSteel ? [needSteel + ' steel'] : []), ...(needWood ? [needWood + ' wood'] : [])];
      return {
        blocker: 'Need ' + parts.join(' and ') + ' for ' + STRUCTURES[goal].name + '.',
        recovery: s.living?.readiness?.oreBlock || 'Mine nearby steel veins or chop timber.',
      };
    }
    if (!s.pawns.some(p => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId && p.roles.builder && p.priorities?.builder !== 0)) {
      return { blocker: 'No builder enabled for ' + STRUCTURES[goal].name + '.', recovery: 'Enable Building priority on a colonist.' };
    }
    return { blocker: undefined, recovery: undefined };
  };
  if (!c.solar_panel) {
    const info = checkGoal('solar_panel');
    return { ...base, stage: 'need_solar', ...info };
  }
  if (!c.battery) {
    const info = checkGoal('battery');
    return { ...base, stage: 'need_battery', ...info };
  }
  if (!power.powered) {
    const flare = s.weather.type === 'solar_flare';
    return {
      ...base,
      stage: 'outage',
      blocker: flare ? 'Solar flare disrupted the power grid.' : 'Grid offline — battery depleted overnight.',
      recovery: flare ? 'Wait for the solar flare to pass.' :
        extendStorage(s) ? 'Add a second battery once steel reserves recover.' : 'Wait for daylight or add solar generation.',
    };
  }
  if (consumers.total === 0) {
    return {
      ...base,
      stage: 'online_no_consumer',
      blocker: 'Grid is online but no powered consumers are built yet.',
      recovery: 'Build an Electric Stove, Heater, Lamp, or Research Bench to benefit from power.',
    };
  }
  return { ...base, stage: 'online' };
}
