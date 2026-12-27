import { startHandsFree, endHandsFree } from '../src/game/ai/living';
import { stepDefense, takePlayerControl } from '../src/game/ai/defense';
import { reportedSide, reviewReadiness, witnessHit } from '../src/game/ai/readiness';
import { chooseStudy } from '../src/game/ai/research';
import { findSites } from '../src/game/ai/projectSites';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { applyToolAtTile } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState, Pawn } from '../src/game/types';

function camp() {
  const s=createInitialGameState('After the raid','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.resources.meal=14; s.resources.wood=40; s.resources.steel=45;
  s.research.unlocked.armory=true;
  s.research.unlocked.electricity=true;
  s.gameTime=201; s.nextEventAt=9000; s.speed=1;
  for(const row of s.tiles)for(const t of row)
    Object.assign(t,{structure:null,zone:'none',blueprint:null,natural:'none',designation:'none',fire:0,terrain:'grass'});
  for(let y=14;y<=17;y++)for(let x=21;x<=25;x++){
    if(x===21||x===25||y===14||y===17)s.tiles[y][x].structure={type:'wood_wall',hp:90,maxHp:90};
  }
  s.tiles[17][23].structure!.type='door';
  for(const [i,p] of s.pawns.entries()){
    s.tiles[15][22+i].structure={type:'bed',hp:80,maxHp:80};
    Object.assign(p,{x:22.5+i,y:19.5,rest:90,food:92,hp:p.maxHp,job:{type:'idle',label:'Idle'},
      path:[],mentalBreakUntil:0,bleeding:0,hasArmor:false,carrying:null});
    p.roles.builder=i===2;p.roles.doctor=i===0;p.roles.miner=true;
    if(p.priorities){p.priorities.builder=1;p.priorities.miner=1;}
  }
  s.tiles[18][27].structure={type:'campfire',hp:90,maxHp:90};
  s.tiles[20][27].structure={type:'table',hp:90,maxHp:90};
  s.tiles[20][26].structure={type:'research_bench',hp:90,maxHp:90};
  s.tiles[18][31].natural='steel_ore';
  markGridDirty(s);
  return s;
}

function incident(s:GameState, visible=true){
  const [lina,bram]=s.pawns;
  const threat:Pawn={...structuredClone(lina),id:'attacker',x:29.5,y:19.5,faction:'raider',weapon:'rifle'};
  s.pawns.push(threat);
  stepDefense(s);
  if(!visible){
    s.tiles[19][26].structure={type:'wood_wall',hp:90,maxHp:90};
    markGridDirty(s);
  }
  witnessHit(s,bram,threat.id);
  s.tiles[19][26].structure=null;
  markGridDirty(s);
  threat.fleeing=true;
  stepDefense(s);
  s.pawns.pop();
}

export function runReadinessTests(){
  let assertions=0;
  const check=(ok:unknown,label:string)=>{if(!ok)throw Error(label);assertions++};
  const ready=(s:GameState)=>{s.gameTime+=3.1;reviewReadiness(s)};
  const copy=camp();
  check(getColonyIndex(copy).shelteredBeds===3,'Unusable test shelter');
  for(const visible of [true,false]){
    const s=structuredClone(copy);startHandsFree(s);
    incident(s,visible);
    check(!!s.living?.readiness?.report===visible,'Report bypassed line of sight');
    check(!reportedSide(s),'The planner has not heard this yet');
    ready(s);
    const target=visible?s.pawns[1]:s.pawns[0];
    check(s.living?.readiness?.order?.target===target.id,'Wrong recipient before fitting');
    check(!target.hasArmor && s.resources.steel===45,'Premature armor receipt');
    if(visible)check(reportedSide(s)==='E' && findSites(s,'sandbag',16)[0].x>27,'Report lost at building survey');
    ready(s);
    check(target.hasArmor && s.resources.steel===30 && s.pawns.filter(p=>p.hasArmor).length===1,'Wrong armor outcome');
    const decision=s.living?.events.find(e=>e.kind==='decision'&&e.choice==='vest');
    check(!!decision?.debate===visible && s.living?.events.some(e=>e.decision===decision?.id&&e.sim>decision!.sim),
      'Wrong debate attribution or missing delayed consequence');
    ready(s);
    check(s.resources.steel===30,'Duplicate fitting');
  }
  for(const steel of [45,44]){
    const s=structuredClone(copy);startHandsFree(s);incident(s);ready(s);
    s.resources.steel=steel;
    ready(s);
    check(!!s.pawns[1].hasArmor===(steel===45),'Inventory changed before committing');
    check(s.resources.steel===(steel===45?30:44),'Spent below reserve');
  }
  for(const visible of [true,false]){
    const s=structuredClone(copy);startHandsFree(s);incident(s,visible);
    s.research.unlocked.armory=false;
    s.research.activeTech=null;
    chooseStudy(s,s.pawns[2]);
    check(s.research.activeTech===(visible?'armory':'stonecutting'),'Witness should alter the next unlocked study');
    s.research.activeTech='medicine_craft';
    chooseStudy(s,s.pawns[2]);
    check(s.research.activeTech==='medicine_craft','Manual research replaced');
  }
  {
    const s=structuredClone(copy);startHandsFree(s);incident(s);ready(s);
    endHandsFree(s);ready(s);
    check(!s.living?.readiness?.order && s.resources.steel===45,'An interrupted plan spent supplies');
    s.resources.steel=32;
    startHandsFree(s);ready(s);
    const ore=s.tiles[18][31];
    check(ore.designation==='mine' && s.resources.steel===32,'No physical precursor or free steel');
    endHandsFree(s);
    check(ore.designation==='none','Temporary mine survived stop');
    startHandsFree(s);ready(s);
    applyToolAtTile(s,31,18,{category:'orders',action:'cancel'});
    ready(s);
    check(ore.designation==='none','Player cancellation reversed');
    applyToolAtTile(s,31,18,{category:'orders',action:'mine'});
    endHandsFree(s);
    check(ore.designation==='mine','Player mark removed');
  }
  {
    const s=structuredClone(copy);startHandsFree(s);
    s.weaponStash={rifle:1,charge_rifle:1};
    const before=s.pawns.map(p=>p.weapon);
    s.pawns.push({...structuredClone(s.pawns[0]),id:'outlaw',faction:'raider',x:35});
    stepDefense(s);
    const guard=s.pawns.find(p=>p.weapon==='charge_rifle')!;
    check(guard && !s.weaponStash.charge_rifle,'Carbine loan not backed by stock');
    takePlayerControl(s,guard);
    check(guard.weapon===before[s.pawns.indexOf(guard)]&&s.weaponStash.charge_rifle===1,'Manual control did not restore kit');
    s.pawns.pop();stepDefense(s);
    check(s.weaponStash.rifle===1 && s.pawns.every((p,i)=>p.weapon===before[i]),'Stored rifle duplicated or lost');
  }
  return {assertions,detail:'Paired eyewitness, recipient, steel and research outcomes, mining ownership, manual orders and armory stock'};
}
