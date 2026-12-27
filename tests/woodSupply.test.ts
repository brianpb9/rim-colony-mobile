import { startHandsFree, endHandsFree } from '../src/game/ai/living';
import { projectNames, type Goal } from '../src/game/ai/planTypes';
import { planAction, requestPlan, stepProjects, gatherWood } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TREE_WOOD } from '../src/game/constants';
import { stepSimulation, applyToolAtTile } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';

function camp() {
  const s=createInitialGameState('Timber','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.groundItems=[];
  s.resources.wood=0;
  s.resources.meal=20;
  s.hour=18;
  s.gameTime=120;
  s.speed=1;
  s.nextEventAt=9999;
  for(const row of s.tiles)for(const t of row)
    Object.assign(t,{terrain:'grass',natural:'none',designation:'none',zone:'none',structure:null,blueprint:null,fire:0});
  s.tiles[15][20].structure={type:'campfire',hp:90,maxHp:90};
  const policy=s.autonomy!.policy;
  for(const g of Object.keys(projectNames) as Goal[])if(g!=='wood')policy.overrides[g]='manual';
  policy.radius=6;
  policy.woodTarget=80;
  for(const [i,p] of s.pawns.entries()){
    Object.assign(p,{x:19.5+i,y:16.5,job:{type:'idle',label:'Idle'},path:[],carrying:null,
      joy:55,food:96,rest:95,schedule:'standard',mentalBreakUntil:0});
    p.roles.grower=i===0;
    p.priorities!.grower=4;
  }
  return s;
}

function tree(s:GameState,x=23,y=15) {
  Object.assign(s.tiles[y][x],{natural:'tree',naturalHp:100});
  markGridDirty(s);
  return s.tiles[y][x];
}
function run(s:GameState,ticks:number) {
  for(let i=0;i<ticks;i++)stepSimulation(s,1/30);
}
const timber=(s:GameState)=>s.autonomy!.projects.find(p=>p.goal==='wood')!;
const marks=(s:GameState)=>s.tiles.flat().filter(t=>t.designation==='chop');

export function runWoodSupplyTests() {
  let assertions=0;
  const check=(ok:unknown,label:string)=>{if(!ok)throw Error(label);assertions++};
  const original=Math.random;
  let seed=91707;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try {
    const source=camp();
    // One tree cannot satisfy the full stock target. A smaller delivery
    // still requires a real route, axe work and exactly one stock credit.
    {
      const s=structuredClone(source), near=tree(s), far=tree(s,28);
      startHandsFree(s);
      stepProjects(s);
      const p=timber(s);
      check(p.status==='gathering' && p.target===TREE_WOOD && p.decision==='delegate','Sparse supply not commissioned');
      check(marks(s).length===1 && marks(s)[0]===near && far.designation==='none','Wrong tree or radius');
      check(s.resources.wood===0 && s.autonomy!.policy.woodTarget===80,'Quote credited stock or changed policy');
      run(s,2);
      check(s.pawns[0].job.type==='chop' && s.pawns[0].path.length>0,'Hearth won over a viable empty-stock delivery');
      check(near.natural==='tree' && s.resources.wood===0,'Paid before arrival');
      run(s,44);
      check(near.naturalHp<100 && near.naturalHp>0 && s.resources.wood===0,'No physical chopping before credit');
      run(s,195);
      check(near.natural==='none' && far.natural==='tree' && s.resources.wood===TREE_WOOD && !marks(s).length,'Duplicate or fabricated wood');
      check(s.living!.events.filter(e=>e.plan===p.id && e.action==='deliver').length===1,'Missing or duplicate wood receipt');
      check(timber(s).status==='blocked' && timber(s).blocked?.includes('safe trees'),'No honest shortage after partial delivery');
      tree(s,22,15);
      run(s,400);
      check(s.resources.wood===2*TREE_WOOD && far.natural==='tree','Did not revisit a newly reachable tree');
    }
    // A one-off cancellation should not lock future mandates. The next
    // delivery must get its own quote and approval, without paid construction.
    {
      const s=structuredClone(source);
      tree(s);
      startHandsFree(s);
      stepProjects(s);
      const old=timber(s);
      const id=old.permissionId;
      planAction(s,old.id,old.version,'cancel');
      run(s,90);
      check(!marks(s).length && s.resources.wood===0 && old.status==='cancelled','Ignored current cancellation');
      endHandsFree(s);
      startHandsFree(s);
      stepProjects(s);
      // A lesson already in progress can finish before the new shift.
      for(let i=0;i<270 && !timber(s).permissionId;i++)run(s,1);
      check(timber(s).id!==old.id && !!timber(s).permissionId && timber(s).permissionId!==id && marks(s).length===1,'An old ticket blocked or authorized a new delivery');
      run(s,300);
      check(s.resources.wood===TREE_WOOD,'New grant did not deliver');
    }
    {
      const s=structuredClone(source);
      tree(s);
      requestPlan(s,'wood');
      const old=timber(s);
      old.target=0;
      old.status='proposed';
      startHandsFree(s);
      stepProjects(s);
      check(timber(s).id!==old.id && marks(s).length===1,'A stale zero quote monopolized the queue');
    }
    // A paid blueprint can be interrupted without either charging for it
    // twice or preventing a grower from replacing spent timber.
    {
      const s=structuredClone(source);
      tree(s);
      s.resources.wood=(STRUCTURES.table.cost.wood??0)+s.autonomy!.policy.reserve;
      requestPlan(s,'table');
      const table=s.autonomy!.projects.find(p=>p.goal==='table')!;
      planAction(s,table.id,table.version,'approve');
      check(table.paid && s.resources.wood===s.autonomy!.policy.reserve,'Expected real table payment');
      const site=s.tiles[table.site!.y][table.site!.x];
      site.blueprint=null;
      markGridDirty(s);
      startHandsFree(s);
      stepProjects(s);
      check(table.status==='cancelled' && marks(s).length===1,'Interrupted blueprint blocked timber');
      run(s,280);
      check(!site.blueprint && s.resources.wood===s.autonomy!.policy.reserve+TREE_WOOD,'Repaid or rebuilt interrupted project');
    }
    {
      const s=structuredClone(source);
      tree(s);tree(s,22);tree(s,24);
      s.autonomy!.policy.reserve=40;
      s.autonomy!.policy.woodTarget=5;
      s.resources.wood=5;
      startHandsFree(s);
      stepProjects(s);
      check(timber(s).target===40 && marks(s).length===2,'Ignored reserve above nonzero target');
      run(s,320);
      check(s.resources.wood===5+2*TREE_WOOD && !marks(s).length,'Exceeded reserve delivery');
    }
    {
      const s=structuredClone(source), t=tree(s);
      startHandsFree(s);
      stepProjects(s);
      check(t.designation==='chop','No mark before cancel');
      check(applyToolAtTile(s,t.x,t.y,{category:'orders',action:'cancel'},true),'Cancel not handled');
      run(s,360);
      check(t.natural==='tree' && t.designation==='none' && s.resources.wood===0,'Cancelled tree reclaimed');
    }
    for (const scenario of ['manual','ask','off','hold','disabled','blocked','dormant','fire','unsafe']) {
      const s=structuredClone(source), policy=s.autonomy!.policy;
      const t=tree(s);
      if (scenario==='manual' || scenario==='ask')policy.overrides.wood=scenario;
      if (scenario==='off')policy.woodTarget=0;
      if (scenario==='disabled')s.pawns[0].roles.grower=false;
      if (scenario==='blocked')for(const row of s.tiles)row[21].natural='rock';
      if (scenario==='fire')s.tiles[14][23].fire=1;
      if (scenario==='unsafe')s.pawns[1].downed=true;
      if (scenario==='hold') {
        requestPlan(s,'wood');
        const p=timber(s);
        planAction(s,p.id,p.version,'later');
      }
      markGridDirty(s);
      if(scenario!=='dormant')startHandsFree(s);
      stepProjects(s);
      check(t.designation==='none' && s.resources.wood===0,'Unauthorized supply under '+scenario);
    }
    {
      const s=structuredClone(source), t=tree(s);
      check(gatherWood(s,80).includes('safe trees') && t.designation==='none','Manual fixed quantity silently reduced');
      const manual=tree(s,22);
      manual.designation='chop';
      markGridDirty(s);
      startHandsFree(s);
      run(s,5);
      endHandsFree(s);
      check(manual.designation==='chop' && t.designation==='none','Revocation removed a manual mark or left a session mark');
    }
  }finally{Math.random=original}
  return {assertions,detail:'Real timber deliveries, partial supply, stale orders, reserve, safety, permission and manual marks.'};
}
