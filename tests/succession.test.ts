import { startBurial, stepBurial } from '../src/game/ai/burial';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { finishVacancy, rememberVacancy } from '../src/game/ai/succession';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { markGridDirty } from '../src/game/colonyIndex';
import { applyDamageToPawn, stepSimulation } from '../src/game/engine';
import { createInitialGameState, createInitialLifeStats, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState } from '../src/game/types';

function funeral() {
  const s=createInitialGameState('Second shift','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,2);
  s.groundItems=[]; s.crashPods=[]; s.nextEventAt=1e6;
  s.gameTime=144; s.day=2; s.hour=10; s.weather={type:'clear',endsAt:1e6};
  s.simulation={rng:92405,sequence:0,remainder:0};
  s.workshop={next:1e6,last:{},favors:{},results:{}};
  Object.assign(s.resources,{meal:6,raw_food:10,wood:100});
  for(const row of s.tiles) for(const t of row) Object.assign(t,{terrain:'grass',natural:'none',
    zone:'none',structure:null,blueprint:null,designation:'none',cropGrowth:0,fire:0,filth:0});
  const x=Math.floor(s.width/2),y=Math.floor(s.height/2);
  s.tiles[y][x].structure={type:'grave',hp:140,maxHp:140};
  s.tiles[y][x-2].structure={type:'campfire',hp:70,maxHp:70};
  Object.assign(s.tiles[y][x+2],{zone:'grow',natural:'crop_rice',cropGrowth:1,naturalHp:30});
  for(const [i,p] of s.pawns.entries()) {
    Object.assign(p,{x:x+.5+i*3,y:y+.5,hp:p.maxHp,bleeding:0,rest:95,food:95,joy:95,social:95,
      path:[],job:{type:'idle',label:'Idle'},mentalBreakUntil:0,lifeStats:createInitialLifeStats(1)});
    p.roles={builder:false,miner:false,doctor:false,hauler:false,researcher:false,cook:true,grower:true};
    p.priorities={builder:0,miner:0,doctor:0,hauler:0,researcher:0,cook:2,grower:2};
    p.skills.cooking=p.skills.growing=4;
    delete p.aim;
  }
  const [porter,lost]=s.pawns;
  // Keep a genuine vacancy even in the control. Research is disabled here.
  lost.lifeStats!.researchPoints=2;
  lost.lifeStats!.mealsCooked=8;
  applyDamageToPawn(s,lost,500,false);
  s.speed=1;
  markGridDirty(s);
  startHandsFree(s);
  s.autonomy!.nextCheck=1e6;
  if(!startBurial(s,porter)) throw Error('No funeral route');
  for(let i=0;i<600 && !lost.buried;i++) {
    stepBurial(s,porter,1/30);
    s.gameTime+=1/30;
  }
  return s;
}

function pick(s:GameState) {
  const p=s.pawns[0];
  runWithClock(s.simulation!,()=>chooseUtilityJob(s,p,20,false));
  return p.job.type;
}
function complete(s:GameState) {
  const p=s.pawns[0],job=p.job;
  for(let i=0;i<360 && p.job===job;i++) stepSimulation(s,1/30);
}
const log=(s:GameState)=>s.living!.events.filter(e=>e.action==='succession');

export function runSuccessionTests() {
  let assertions=0;
  function check(ok:unknown,label:string) {
    if(!ok) throw Error('Succession · '+label);
    assertions++;
  }
  const random=Math.random;
  let rng=92405;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  try {
    const source=funeral();
    const [witness,lost]=source.pawns;
    check(lost.buried && witness.vacancy?.id===lost.id,'witness did not remember the person they buried');
    check(!log(source).length,'funeral alone announced a shift');
    const pair=()=>{
      // Both branches start from the same real funeral, positions, inventory,
      // roles, memories and RNG. A clone needs its own in-memory mandate.
      const s=structuredClone(source);
      startHandsFree(s);
      s.autonomy!.nextCheck=1e6;
      return s;
    };
    const control=pair(),covered=pair();
    control.pawns[1].lifeStats!.mealsCooked=0;
    check(pick(control)==='harvest','without prior kitchen work the survivor should harvest');
    check(pick(covered)==='cook','prior kitchen work failed to displace an ordinary harvest');
    const p=covered.pawns[0],decision=log(covered)[0];
    check(control.pawns[0].lastDecisionTrace?.some(t=>t.jobType==='cook'&&!t.chosen) &&
      p.lastDecisionTrace?.some(t=>t.jobType==='harvest'&&!t.chosen),'one branch lacked the alternative job');
    check(decision?.kind==='decision' && decision.actor===p.id && decision.other===lost.id &&
      decision.alternative==='Harvesting' && decision.memory?.includes(lost.name) &&
      decision.why?.includes(lost.name),'decision lacks memory, alternative or identity');
    check(!log(control).length && !p.vacancy?.done && covered.resources.meal===6,'premature effect');
    finishVacancy(covered,p,'cook');
    check(log(covered).length===1 && !p.vacancy?.done,'finishing without an actual cooked meal');
    complete(control);
    complete(covered);
    check(control.resources.raw_food===16 && control.resources.meal===6 &&
      control.pawns[0].lifeStats?.cropsHarvested===1 && !log(control).length,'control did not harvest');
    check(covered.resources.raw_food===8 && covered.resources.meal===7 &&
      p.lifeStats?.mealsCooked===1 && !p.lifeStats.cropsHarvested,'no paid meal');
    const receipt=log(covered)[1];
    check(receipt?.kind==='effect' && receipt.actor===p.id && receipt.other===lost.id &&
      receipt.plan===decision.plan && receipt.decision===decision.id && receipt.before==='0' &&
      receipt.after==='1' && receipt.target==='mealsCooked' && receipt.text===p.vacancy?.done,'effect link');
    finishVacancy(covered,p,'cook');
    check(pick(covered)==='harvest' && log(covered).length===2,'duplicate or permanent shift');
    for(const mode of ['off','disabled role','disabled priority','focus','expired','hungry','tired','bleeding','fire','no food','absent']) {
      const s=pair(),c=s.pawns[0];
      switch(mode) {
        case 'off': endHandsFree(s); break;
        case 'disabled role': c.roles.cook=false; break;
        case 'disabled priority': c.priorities!.cook=0; break;
        case 'focus': c.aim={skill:'growing',guided:true,until:s.gameTime+20}; break;
        case 'expired': c.vacancy!.until=s.gameTime; break;
        case 'hungry': c.food=10; break;
        case 'tired': c.rest=6; break;
        case 'bleeding': c.bleeding=.1; break;
        case 'fire': s.tiles[Math.floor(c.y)+1][Math.floor(c.x)].fire=1;markGridDirty(s);break;
        case 'no food': s.resources.raw_food=0;break;
        case 'absent': s.pawns=s.pawns.slice(0,1);break;
      }
      const job=pick(s);
      check(!log(s).length&&!c.vacancy?.decision,'unexpected succession under '+mode);
      if(mode==='fire') check(job==='firefight','fire ignored');
      else if(mode==='hungry') check(job==='eat','urgent hunger ignored');
      else if(mode==='tired') check(job==='sleep','sleep ignored');
      else check(job!=='cook','cook should not gain precedence under '+mode);
    }
    {
      const s=pair(),c=s.pawns[0];
      const patient=structuredClone(c);
      Object.assign(patient,{id:'patient',name:'Patient',x:c.x+1,hp:23,downed:true,bleeding:.3});
      delete patient.vacancy;
      s.pawns.push(patient);
      c.roles.doctor=true;
      c.priorities!.doctor=1;
      s.resources.medicine=4;
      const job=pick(s);
      check((job==='rescue'||job==='tend') && c.job.targetId===patient.id && !log(s).length,
        'memory displaced a living patient');
    }
    {
      const s=pair(),c=s.pawns[0];
      check(pick(s)==='cook','interruption setup');
      c.roles.cook=false;
      stepSimulation(s,1/30);
      check(c.job.type==='idle' && !c.vacancy?.done && log(s).length===1 &&
        s.resources.meal===6 && s.resources.raw_food===10,'cancelled job emitted a false receipt');
    }
    {
      const s=pair(),c=s.pawns[0];
      delete c.vacancy;
      endHandsFree(s);
      rememberVacancy(s,c,s.pawns[1]);
      check(!c.vacancy,'recorded a shift without authority');
      startHandsFree(s);
      s.pawns[1].buried=false;
      rememberVacancy(s,c,s.pawns[1]);
      check(!c.vacancy,'recorded a shift before interment');
    }
    {
      const raw=JSON.parse(exportCurrentProgress(source));
      const s=migrateGameState({...raw,tiles:decodeTiles(raw.encodedTiles)});
      startHandsFree(s);
      check(s.pawns[0].vacancy?.id===lost.id && pick(s)==='cook','lost the shift across a compact save');
    }
    return {assertions,detail:'Paired funeral histories, real harvest versus one paid kitchen shift, player intent and rescue priority'};
  } finally { Math.random=random; }
}
