import { createInitialGameState, generateStartingCrew, createColonist } from '../src/game/mapGen';
import { commandAllAttack, commandDraftedAttack, commandDraftedRetreat, commandDraftedMove, stepSimulation,
  setAllDrafted,hasLineOfSight } from '../src/game/engine';
import {markGridDirty} from '../src/game/colonyIndex';
import { advanceAttack } from '../src/game/ai/attack';
import type { Pawn } from '../src/game/types';

export function runCombatOrderTests(){
  let assertions=0;
  const check=(ok:unknown,m:string)=>{if(!ok)throw Error(m);assertions++};
  function arena(){
    const s=createInitialGameState('Range','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true);
    s.speed=1;
    s.nextEventAt=99999;
    s.pawns=s.pawns.filter(p=>p.faction==='colony');
    for (const [i,p] of s.pawns.entries())Object.assign(p,{x:9.5,y:14.5+i,hp:100,mentalBreakUntil:0,bleeding:0,weapon:'pistol',
      attackCooldown:0,job:{type:'idle',label:'Idle'},path:[]});
    for (const row of s.tiles)for(const t of row)Object.assign(t,{natural:'none',terrain:'grass',structure:null,zone:'none',fire:0});
    const foe:Pawn={...createColonist(26.5,14.5,4,'pistol',new Set()),id:'foe',faction:'raider',weapon:'fists',attackCooldown:500};
    const [p,q,r]=s.pawns;
    s.pawns.push(foe);
    markGridDirty(s);
    return {s,p,q,r,foe};
  }
  {
    const {s,p,q,r,foe}=arena();
    r.job={type:'tend',label:'Treating'};
    check(commandAllAttack(s)===2 && p.assault && q.assault && !r.drafted,'leave treatment active');
    const x=p.x;
    for(let i=0;i<180 && !p.attackCooldown;i++)stepSimulation(s,1/30);
    check(p.x>x && p.attackCooldown>0 && hasLineOfSight(s,p.x,p.y,foe.x,foe.y),'advance and actually fire at range');
    commandDraftedRetreat(s);
    check(!p.assault && !p.draftAttackId && p.job.type==='move','retreat ends pursuit');
    commandAllAttack(s);
    commandDraftedMove(s,[p.id],7,10);
    check(!p.assault && !p.draftAttackId && q.assault,'move cancels one pursuit');
    setAllDrafted(s,false);
    check(!q.assault && !p.drafted && !q.drafted,'resume work');
  }
  {
    const {s,p,q,foe}=arena();
    foe.x=14.5;
    s.tiles[14][12].natural='rock';markGridDirty(s);
    check(!hasLineOfSight(s,p.x,p.y,foe.x,foe.y),'blocked test geometry');
    commandAllAttack(s);
    check(!advanceAttack(s,p) && p.path.length>0,'step around wall');
    const pos=p.path.at(-1)!;
    check(hasLineOfSight(s,pos.x,pos.y,foe.x,foe.y),'new firing position');
    commandDraftedAttack(s,[p.id],q.id);
    check(p.draftAttackId===foe.id,'no friendly fire');
    const second:Pawn={...foe,id:'two',x:27};
    s.pawns.push(second);
    foe.downed=true;
    advanceAttack(s,p);
    check(p.draftAttackId===second.id,'switch target on incapacitation');
    second.fleeing=true;advanceAttack(s,p);
    check(!p.assault&&!p.draftAttackId&&!p.path.length,'stop at retreat');
    check(commandAllAttack(s)===0,'no shooting downed or retreating');
  }
  {
    const {s,p,foe}=arena();
    for (const row of s.tiles) row[12].natural='rock';
    markGridDirty(s);
    commandAllAttack(s);advanceAttack(s,p);
    check(!p.path.length && p.job.label.includes('No safe route'),'blocked route reported');
    s.tiles[15][12].natural='none';markGridDirty(s);
    s.gameTime+=2;advanceAttack(s,p);
    check(p.path.length>0,'retry after route opens');
    const prev=p.path.at(-1)!;foe.y=28.5;s.gameTime+=2;
    advanceAttack(s,p);
    check(p.path.at(-1)?.y!==prev.y,'track a moving target');
  }
  return {assertions,detail:'Squad attack, focus, firing lines, movement, aid, retreat, retarget and stand down'};
}
