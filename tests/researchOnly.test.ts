import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { setPawnPriority,stepSimulation } from '../src/game/engine';
import { researchOnly,deskStatus } from '../src/game/ai/scholar';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { TECH_TREE } from '../src/game/constants';
import type { RoleType } from '../src/game/types';

function setup() {
  const s=createInitialGameState('Night desk','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.speed=1;s.hour=18.6;s.nextEventAt=99999;s.autonomy!.nextCheck=99999;
  for (const row of s.tiles)for (const t of row)Object.assign(t,{terrain:'grass',natural:'none',fire:0,designation:'none',structure:null,zone:'none'});
  const [p,q,r]=s.pawns;
  Object.assign(p,{x:18.5,y:12.5,food:96,joy:25,rest:97,mentalBreakUntil:0,job:{type:'idle',label:'Strolling colony'},idleWaitUntil:99,path:[{x:9.5,y:15.5}]});
  p.skills.intellectual=1;
  q.x=10.5;q.y=21.5;r.x=10.5;r.y=22.5;
  s.tiles[14][16].structure={type:'campfire',hp:90,maxHp:90};
  s.tiles[12][21].structure={type:'research_bench',hp:100,maxHp:100};
  markGridDirty(s);
  for(const role of Object.keys(p.roles) as RoleType[]) setPawnPriority(s,p.id,role,role==='researcher'?4:0);
  return {s,p,q,r};
}
export function runResearchOnlyTests() {
  let assertions=0;
  const check=(ok:unknown,m:string)=>{if(!ok)throw Error(m);assertions++};
  {
    const {s,p}=setup();
    check(researchOnly(p) && !p.path.length && p.idleWaitUntil===0,'wake idle walker');
    for(let i=0;i<150;i++)stepSimulation(s,1/30);
    check(p.job.type==='research'&&(p.lifeStats?.researchPoints??0)>0,'actual RP, even with priority four and no power');
    setPawnPriority(s,p.id,'researcher',0);
    check(!researchOnly(p) && (p.job.type as string)==='idle','honor off');
  }
  {
    const {s,p,q}=setup();q.job={type:'research',targetX:21,targetY:12,label:'Researching'};
    s.research.progress.electricity=16;
    chooseUtilityJob(s,p,18,false);
    check(p.job.type==='research'&&(q.job.type as string)==='idle' && s.research.progress.electricity===16,'work transferred without losing RP');
  }
  {
    const {s,p,q}=setup();
    q.roles={...p.roles};q.priorities={...p.priorities!};q.job={type:'research',targetX:21,targetY:12,label:'Researching'};
    check(deskStatus(s,p).includes(q.name),'occupied desk names the other scholar');
    chooseUtilityJob(s,p,18,false);
    check(p.job.type!=='research' && q.job.type==='research','do not evict another dedicated researcher');
  }
  {
    const {s,p}=setup();
    for(let y=11;y<=13;y++)for(let x=20;x<=22;x++) if(x!==21||y!==12)s.tiles[y][x].natural='rock';
    markGridDirty(s);
    check(deskStatus(s,p).includes('No safe path'),'sealed desk');
    s.tiles[16][12].structure={type:'research_bench',hp:100,maxHp:100};
    markGridDirty(s);
    chooseUtilityJob(s,p,18,false);
    check(p.job.type==='research'&&p.job.targetX===12,'fall back to farther desk');
    for (const t of TECH_TREE)s.research.unlocked[t.id]=true;
    check(deskStatus(s,p).includes('All technologies'),'no invented study');
  }
  {
    const {s,p}=setup();
    p.food=7;
    chooseUtilityJob(s,p,18,false);
    check(p.job.type==='eat','urgent needs outrank research');
  }
  return {assertions,detail:'Priority 4 as sole role, occupied and sealed desks, real RP, no grid, hungry and Off'};
}
