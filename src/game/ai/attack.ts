import { WEAPONS } from '../constants';
import { hasLineOfSight, isWithdrawingUnderTruce } from '../engine';
import { isAtCamp } from '../character/journey';
import { isTileWalkable } from '../pathfinding';
import { isMedical } from './rescue';
import type {GameState, Pawn} from '../types';

export const hostile=(p:Pawn)=>isAtCamp(p) && (p.faction==='raider'||p.faction==='animal') &&
  !p.fleeing && !p.dead && !p.downed && !isWithdrawingUnderTruce(p);
export const targetable=(p:Pawn)=>hostile(p)||(p.faction==='wildlife' && p.markedForHunt &&
  isAtCamp(p) && !p.dead && !p.downed);
export const combatReady=(s:GameState,p:Pawn)=>isAtCamp(p) && p.faction==='colony' && !p.dead && !p.downed &&
  !p.carrying && !isMedical(p) && p.id!==s.rescueWatch?.reserveId && p.id!==s.defense?.reserve &&
  p.mentalBreakUntil<=s.gameTime && p.bleeding<1.5 && p.hp>p.maxHp*.25;
type Point={x:number;y:number};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
function clear(s:GameState,from:Point,target:Pawn,range:number) {
  return distance(from,target)<=range && hasLineOfSight(s,from.x,from.y,target.x,target.y);
}
export function closestThreat(s:GameState,p:Pawn) {
  return s.pawns.filter(hostile).sort((a,b)=>distance(a,p)-distance(b,p))[0];
}
const steps=[[1,0],[0,1],[-1,0],[0,-1]];
// Stop at the first reachable firing position, never blindly walk to the
// victim's tile. Bound searches and cache blocked routes between retries.
function approach(s:GameState,p:Pawn,target:Pawn,range:number) {
  const {width:w,height:h}=s;
  const start=Math.floor(p.y)*w+Math.floor(p.x);
  const prev=new Int32Array(w*h).fill(-1);
  prev[start]=start;
  const queue=[start];
  for(let i=0;i<queue.length && i<4096;i++){
    const k=queue[i],x=k%w,y=Math.floor(k/w);
    const at={x:x+.5,y:y+.5};
    if((k!==start || distance(at,p)>.04) && clear(s,at,target,range)){
      const path:Point[]=[];
      for(let j=k;j!==start;j=prev[j])path.push({x:j%w+.5,y:Math.floor(j/w)+.5});
      return path.length?path.reverse():[at];
    }
    for (const [dx,dy] of steps){
      const tx=x+dx,ty=y+dy,next=ty*w+tx;
      const t=s.tiles[ty]?.[tx];
      if(!t || prev[next]!==-1 || t.fire || t.terrain==='water' || !isTileWalkable(t,'colony'))continue;
      prev[next]=k;
      queue.push(next);
    }
  }
  return [];
}

export function advanceAttack(s:GameState,p:Pawn) {
  let target=s.pawns.find(q=>q.id===p.draftAttackId && targetable(q));
  const range=WEAPONS[p.weapon].range;
  if(!target && p.assault){
    target=closestThreat(s,p);
    p.path=[];
    p.draftAttackId=target?.id;
    p.approachAt=undefined;
  }
  if(!target) {
    p.draftAttackId=undefined;
    p.assault=undefined;
    p.approachAt=undefined;
    p.path=[];
    p.job={type:'idle',label:'Holding position'};
    return;
  }
  if(clear(s,p,target,range)){
    p.path=[];
    p.approachAt=undefined;
    p.job={type:'attack',targetId:target.id,label:'Attacking '+target.name};
    return target;
  }
  const step=p.path[0],t=step&&s.tiles[Math.floor(step.y)]?.[Math.floor(step.x)];
  if(step&&(!t||t.fire||!isTileWalkable(t))){p.path=[];p.approachAt=undefined}
  if((p.approachAt??0)<=s.gameTime){
    const last=p.path.at(-1);
    if(!last||!clear(s,last,target,range)){
      p.path=approach(s,p,target,range);
      if(!p.path.length && p.assault){
        const others=s.pawns.filter(q=>q!==target&&hostile(q)).sort((a,b)=>distance(a,p)-distance(b,p));
        for (const q of others.slice(0,4)){
          if(clear(s,p,q,range)){p.draftAttackId=q.id;p.job={type:'attack',targetId:q.id,label:'Attacking '+q.name};return q}
          const path=approach(s,p,q,range);
          if(path.length){p.path=path;target=q;p.draftAttackId=q.id;break}
        }
      }
    }
    p.approachAt=s.gameTime+(p.path.length ? .6 : 1.5);
    p.job={type:'attack',targetId:target.id,label:p.path.length?'Closing on '+target.name:'No safe route to '+target.name};
  }
}
