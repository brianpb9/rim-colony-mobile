import { chooseUtilityJob, explainWhyNotWorking, shouldPreemptJob } from '../src/game/ai/utility';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { startHandsFree } from '../src/game/ai/living';
import { runWithClock } from '../src/game/simulation';
import { stepSimulation } from '../src/game/engine';
import type { GameState, Tile, RoleType } from '../src/game/types';

function terrain(){
  const s=createInitialGameState('Field test','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false,1760);
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,1);
  Object.assign(s,{groundItems:[],crashPods:[],nextEventAt:1e7,gameTime:156,day:2,hour:9,weather:{type:'clear',endsAt:1e7}});
  s.workshop={next:1e7,last:{},favors:{},results:{}};
  Object.assign(s.resources,{meal:10,raw_food:10,wood:135});
  for(const row of s.tiles)for(const t of row)Object.assign(t,{terrain:'grass',natural:'none',
    zone:'none',designation:'none',structure:null,blueprint:null,fire:0,cropGrowth:0,filth:0});
  const p=s.pawns[0];
  Object.assign(p,{x:24.5,y:20.5,rest:90,food:95,joy:95,social:95,hp:p.maxHp,bleeding:0,
    job:{type:'idle',label:'Idle'},path:[],mentalBreakUntil:0});
  delete p.aim;
  return s;
}
const wall=(t:Tile)=>{t.structure={type:'wood_wall',hp:100,maxHp:100}};
const kinds=['chop','harvest','build','repair','sow','deconstruct','mine','firefight','clean'] as const;
function order(t:Tile,job:typeof kinds[number]){
  if(job==='chop')Object.assign(t,{natural:'tree',naturalHp:100,designation:'chop'});
  if(job==='harvest')Object.assign(t,{natural:'crop_rice',cropGrowth:1,naturalHp:100,zone:'grow'});
  if(job==='build')t.blueprint={structure:'bed',workRequired:2,progress:0};
  if(job==='repair')t.structure={type:'wood_wall',hp:40,maxHp:100};
  if(job==='sow')t.zone='grow';
  if(job==='deconstruct'){wall(t);t.designation='deconstruct'}
  if(job==='mine')Object.assign(t,{natural:'rock',naturalHp:100,designation:'mine'});
  if(job==='firefight')t.fire=1;
  if(job==='clean')t.filth=1;
}
export function runFieldSenseTests(){
  let assertions=0;
  function check(ok:unknown,reason:string){
    if(!ok)throw Error('Work access · '+reason);
    assertions++;
  }
  const base=terrain();
  function fixture(job:typeof kinds[number],closed=true){
    const s=structuredClone(base),p=s.pawns[0],near=s.tiles[20][27],far=s.tiles[20][18];
    if(closed)for(let y=19;y<=21;y++)for(let x=26;x<=28;x++)if(x!==27||y!==20)wall(s.tiles[y][x]);
    order(near,job);order(far,job);
    const role:RoleType=job==='mine'?'miner':job==='clean'?'hauler':['harvest','sow','chop'].includes(job)?'grower':'builder';
    for(const k of Object.keys(p.roles) as RoleType[]){p.roles[k]=k===role;p.priorities![k]=k===role?1:0}
    startHandsFree(s);s.autonomy!.nextCheck=1e7;
    markGridDirty(s);
    return {s,p,near,far};
  }
  function assign(s:GameState){runWithClock(s.simulation!,()=>chooseUtilityJob(s,s.pawns[0],20,false))}
  for(const job of kinds){
    const {s,p,near,far}=fixture(job);
    const mark=JSON.stringify(near),stock=JSON.stringify(s.resources);
    assign(s);
    check(p.job.type===job&&p.job.targetX===far.x,'sealed nearest '+job+' must not mask a reachable site, got '+p.job.type+' @ '+p.job.targetX);
    check(p.path.length>0&&p.x===24.5&&JSON.stringify(s.resources)===stock,'physical approach, no early gains '+job);
    check(JSON.stringify(near)===mark,'do not erase blocked orders '+job);
    check(p.lastWorkReason?.includes('blocked'),'explain reroute '+job);
    const open=fixture(job,false);assign(open.s);
    check(open.p.job.targetX===open.near.x,'unchanged nearest preference '+job);
  }
  {
    const {s,p,near,far}=fixture('chop');
    const initial=s.resources.wood;
    assign(s);
    for(let i=0;i<360&&far.natural==='tree';i++)stepSimulation(s,1/30);
    check(far.natural==='none'&&s.resources.wood===initial+22&&near.natural==='tree'&&p.x<21,'finish exactly one tree on location');
    check(explainWhyNotWorking(s,p).some(t=>t.includes('blocked')),'explain last inaccessible tree');
    s.tiles[20][26].structure=null;markGridDirty(s);assign(s);
    check(p.job.type==='chop'&&p.job.targetX===near.x,'reopening an access route restores the nearer order');
  }
  {
    const {s,p,near,far}=fixture('chop',false);
    Object.assign(p,{x:26.5,y:19.5});wall(s.tiles[19][27]);wall(s.tiles[20][26]);markGridDirty(s);
    assign(s);
    check(p.job.targetX===far.x&&p.job.targetX!==near.x,'never reach through two walls at a corner');
  }
  {
    const {s,p,far}=fixture('firefight');far.fire=0;markGridDirty(s);
    p.job={type:'build',targetX:22,targetY:19,label:'Build'};
    check(!shouldPreemptJob(s,p),'inaccessible fire must not keep cancelling a real job');
    far.fire=1;markGridDirty(s);
    check(shouldPreemptJob(s,p),'reachable fire still interrupts work');
  }
  {
    const {s,p,far}=fixture('chop');
    const peer=structuredClone(p);
    peer.id='working';peer.job={type:'chop',targetX:far.x,targetY:far.y,label:'Chopping'};
    s.pawns.push(peer);assign(s);
    check(p.job.type!=='chop','respect a peer’s reservation');
  }
  {
    const {s,p,near}=fixture('chop',false);
    Object.assign(p,{x:26.04,y:19.04});assign(s);
    check(p.job.targetX===near.x&&p.path.length>0,'short physical step after interrupted diagonal walk');
    const before=s.resources.wood;
    stepSimulation(s,1/30);
    check(near.naturalHp===100&&s.resources.wood===before,'no early harvesting from outside interaction range');
  }
  {
    const {s,p,near,far}=fixture('chop',false);
    Object.assign(p,{x:24.5,y:17.5});
    wall(s.tiles[19][27]);wall(s.tiles[20][26]);markGridDirty(s);
    assign(s);
    check(p.job.targetX===near.x&&p.path.every(q=>Math.floor(q.x)!==26||Math.floor(q.y)!==19),
      'walk around a closed corner to a valid working position');
    check(far.designation==='chop'&&near.designation==='chop','detours do not consume orders');
  }
  return {assertions,detail:'Sealed targets, corner walls, real timber, fire interruption, reservations and reopened paths'};
}
