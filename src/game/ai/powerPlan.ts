import { isTileWalkable } from '../pathfinding';
import { withinArea } from './projectSites';
import { SECONDS_PER_DAY } from '../constants';
import { getColonyIndex } from '../colonyIndex';
import { getColonyPower } from '../engine';
import type { GameState } from '../types';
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
  const actor = s.pawns.find(c => c.id === p.ownerId && !c.dead && !c.awayOnExpeditionId);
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
      (p.goal !== 'battery' && p.goal !== 'solar_panel') ||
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
