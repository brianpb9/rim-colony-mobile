import type {GameState,Pawn,RoleType,Tile} from '../types';
import { TECH_TREE } from '../constants';
import { getColonyIndex } from '../colonyIndex';
import { findPath } from '../pathfinding';
import { isAtCamp } from '../character/journey';

export function researchOnly(p:Pawn) {
  return p.roles.researcher && p.priorities?.researcher!==0 &&
    !(Object.keys(p.roles) as RoleType[]).some(r=>r!=='researcher' && p.roles[r] && p.priorities?.[r]!==0);
}
const dist=(p:Pawn,t:Tile)=>Math.hypot(p.x-t.x-.5,p.y-t.y-.5);
export function deskOwner(s:GameState,p:Pawn,t:Tile) {
  return s.pawns.find(q=>q!==p && q.faction==='colony' && !q.dead && !q.downed && isAtCamp(q) &&
    q.job.type!=='idle' && q.job.targetX===t.x && q.job.targetY===t.y);
}
export function scholarsDesk(s:GameState,p:Pawn) {
  const desks=getColonyIndex(s).structureTiles.research_bench??[];
  const focused=researchOnly(p);
  // Use open seats before a specialist takes over from a generalist.
  const ordered=desks.map(t=>({t,owner:deskOwner(s,p,t)})).sort((a,b)=>
    Number(!!a.owner)-Number(!!b.owner)||dist(p,a.t)-dist(p,b.t));
  for(const {t,owner} of ordered) {
    if(t.fire || t.designation==='deconstruct')continue;
    if(owner && (!focused||owner.job.type!=='research'||researchOnly(owner)))continue;
    const path=findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true,faction:'colony'});
    if((!path.length && dist(p,t)>1.55)||path.some(a=>s.tiles[Math.floor(a.y)]?.[Math.floor(a.x)]?.fire))continue;
    return {desk:t,path,owner};
  }
}
export function deskStatus(s:GameState,p:Pawn) {
  if (!TECH_TREE.some(t=>!s.research.unlocked[t.id]))return 'All technologies researched';
  const desks=getColonyIndex(s).structureTiles.research_bench??[];
  if(!desks.length)return 'Research needs a completed desk';
  if(p.drafted)return 'On guard · Choose Back to Work';
  if(p.downed || p.bleeding>0)return 'Recover before studying';
  if(!isAtCamp(p))return 'Away from camp';
  if(p.job.type==='sleep' || p.rest<=10)return 'Rest before studying';
  if(p.job.type==='eat'||p.food<=14)return 'Eat before studying';
  if(p.job.type==='research'){
    const t=s.tiles[p.job.targetY!]?.[p.job.targetX!];
    if(t?.structure?.type==='research_bench')return dist(p,t)>1.55?'Walking to the research desk':'Working at the research desk';
  }
  if(desks.every(t=>deskOwner(s,p,t)))return 'Desk occupied by '+deskOwner(s,p,desks[0])!.name;
  if(!scholarsDesk(s,p))return 'No safe path to a research desk';
  return 'Next · Research at an open desk';
}
