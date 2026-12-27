import { acceptAdvice, acceptLiveAdvice, crewFor, adviceLabel, briefFor, clearAdvice } from '../src/game/ai/adviser';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState } from '../src/game/types';

function base() {
  const s=createInitialGameState('Not for export','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false,1760);
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,1);
  s.groundItems=[];s.crashPods=[];s.nextEventAt=1e6;
  s.gameTime=156;s.day=2;s.hour=9;s.weather={type:'clear',endsAt:1e6};
  s.workshop={next:1e6,last:{},favors:{},results:{}};
  Object.assign(s.resources,{meal:6,raw_food:10,steel:45,wood:110});
  for(const row of s.tiles)for(const t of row)Object.assign(t,{terrain:'grass',natural:'none',
    zone:'none',designation:'none',structure:null,blueprint:null,fire:0,cropGrowth:0,filth:0});
  s.tiles[20][29].structure={type:'campfire',hp:70,maxHp:70};
  Object.assign(s.tiles[20][33],{zone:'grow',natural:'crop_rice',cropGrowth:1,naturalHp:30});
  const p=s.pawns[0];
  Object.assign(p,{name:'Private Person',x:31.5,y:20.5,rest:95,food:95,joy:95,social:95,
    hp:p.maxHp,bleeding:0,job:{type:'idle',label:'Idle'},path:[],mentalBreakUntil:0});
  p.roles={doctor:false,builder:false,hauler:false,researcher:false,grower:true,cook:true,miner:false};
  p.priorities={doctor:0,builder:0,hauler:0,researcher:0,grower:2,cook:2,miner:0};
  p.skills.cooking=p.skills.growing=4;
  delete p.aim;
  markGridDirty(s);
  return s;
}
function pick(s:GameState) {
  runWithClock(s.simulation!,()=>chooseUtilityJob(s,s.pawns[0],20,false));
  return s.pawns[0].job.type;
}
function complete(s:GameState) {
  const p=s.pawns[0],job=p.job;
  for(let i=0;i<360 && p.job===job;i++)stepSimulation(s,1/30);
}
const logs=(s:GameState)=>s.living?.events.filter(e=>e.action==='adviser')??[];
const why='Save the rice for tomorrow.';
function suggest(s:GameState) {
  const brief=briefFor(s);
  return acceptAdvice(s,brief,brief.options.findIndex(o=>o.job==='cook'),why);
}

export function runAdviserTests() {
  let assertions=0;
  function check(ok:unknown,msg:string) {
    if(!ok)throw Error('Strategic advice · '+msg);
    assertions++;
  }
  const random=Math.random;
  let rng=93501;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  try {
    const source=base();
    const fresh=()=>{
      const s=structuredClone(source);
      startHandsFree(s);
      s.autonomy!.nextCheck=1e6;
      return s;
    };
    check(!briefFor(source).options.length&&!suggest(source),'mandate required');
    {
      const control=fresh(),s=fresh();
      const saved=exportCurrentProgress(s);
      const brief=briefFor(s);
      check(brief.options.length===2&&brief.options.every(o=>['cook','harvest'].includes(o.job)&&
        o.priority===2&&o.skill===4&&o.count===1),'candidate quality');
      check(Object.keys(brief).sort().join(',')==='crew,day,meals,options,raw,steel,wood'&&
        brief.options.every(o=>Object.keys(o).sort().join(',')==='count,job,priority,skill')&&
        !JSON.stringify(brief).includes(s.pawns[0].name)&&!JSON.stringify(brief).includes(s.pawns[0].id),
        'outbound data minimization');
      check(!adviceLabel(s)&&saved===exportCurrentProgress(s),'inspection modified state');
      const i=brief.options.findIndex(o=>o.job==='cook');
      check(acceptAdvice(s,brief,i,why)&&adviceLabel(s)?.includes(why),'valid response rejected');
      check(!acceptAdvice(s,brief,i,why)&&!adviceLabel(structuredClone(s)),'replay or restored authority');
      check(saved===exportCurrentProgress(s)&&!logs(s).length,'accepted advice wrote a save field');
      check(pick(control)==='harvest'&&pick(s)==='cook','same-world assignment did not change');
      check(!logs(control).length&&logs(s).length===1,'spurious receipt');
      const d=logs(s)[0];
      check(d.kind==='decision'&&d.choice==='cook'&&d.alternative==='Harvesting'&&
        d.actor===s.pawns[0].id&&d.x===29&&d.y===20,'decision lacks cause or location');
      complete(control);
      complete(s);
      check(control.resources.raw_food===16&&control.resources.meal===6,'control must really harvest');
      check(s.resources.raw_food===8&&s.resources.meal===7&&s.pawns[0].lifeStats?.mealsCooked===1,
        'advised cook did not convert ingredients');
      const effect=logs(s)[1];
      check(effect?.kind==='effect'&&effect.plan===d.plan&&effect.decision===d.id&&effect.actor===d.actor&&
        effect.before!==effect.after&&effect.target==='cook','effect not tied to decision');
      check(!exportCurrentProgress(s).includes(why),'model reply leaked into durable history');
      check(pick(s)==='harvest'&&logs(s).length===2,'more than one shift');
    }
    {
      const s=fresh(),p=s.pawns[0];
      Object.assign(p.roles,{builder:true,miner:true,researcher:true});
      Object.assign(p.priorities!,{builder:3,miner:2,researcher:4});
      s.tiles[17][29].blueprint={structure:'bed',progress:0,workRequired:3};
      s.tiles[16][28].structure={type:'research_bench',hp:100,maxHp:100};
      s.research.activeTech='electricity';
      Object.assign(s.tiles[15][32],{natural:'rock',naturalHp:100,designation:'mine'});
      Object.assign(s.tiles[15][31],{natural:'tree',naturalHp:100,designation:'chop'});
      markGridDirty(s);
      check(briefFor(s).options.map(o=>o.job).sort().join(',')==='build,chop,cook,harvest,mine,research',
        'all supported jobs');
      const extra=structuredClone(p);
      extra.id='private-extra';extra.skills.mining=10;extra.priorities!.miner=1;
      s.pawns.push(extra);
      const mine=briefFor(s).options.find(o=>o.job==='mine');
      check(mine?.priority===1&&mine.skill===10&&mine.count===1,'did not select best eligible worker');
      extra.job={type:'mine',targetX:32,targetY:15,label:'Mining'};
      check(!briefFor(s).options.some(o=>o.job==='mine'),'already reserved work advertised');
      s.resources.steel=1e6;s.resources.wood=-1;s.resources.meal=4.5;
      const brief=briefFor(s);
      check(brief.steel===9999&&brief.wood===0&&brief.meals===4,'not bounded integers');
    }
    for(const mode of ['expired','response copy','other colony','revoked','new session','fire','supplies','swapped site',
      'edited','noninteger','out of range','disabled role','guided','patient','hostile','wrong reason']) {
      let s=fresh();
      let brief=briefFor(s);
      let i=brief.options.findIndex(o=>o.job==='cook');
      switch(mode) {
        case 'expired':s.gameTime+=31;break;
        case 'response copy':brief=structuredClone(brief);break;
        case 'other colony':s=fresh();break;
        case 'revoked':clearAdvice(s);break;
        case 'new session':endHandsFree(s);startHandsFree(s);break;
        case 'fire':s.tiles[19][31].fire=1;markGridDirty(s);break;
        case 'supplies':s.resources.raw_food=0;break;
        case 'swapped site':s.tiles[21][29].structure=s.tiles[20][29].structure;
          s.tiles[20][29].structure=null;markGridDirty(s);break;
        case 'edited':brief.options[i].count=123;break;
        case 'noninteger':i=.2;break;
        case 'out of range':i=99;break;
        case 'disabled role':s.pawns[0].roles.cook=false;break;
        case 'guided':s.pawns[0].aim={skill:'growing',guided:true,level:4,until:s.gameTime+30};break;
        case 'patient':s.pawns[0].downed=true;break;
        case 'hostile':s.pawns.push({...structuredClone(s.pawns[0]),id:'enemy',faction:'raider'});break;
      }
      check(!acceptAdvice(s,brief,i,mode==='wrong reason'?' ':why)&&!adviceLabel(s),'unsafe reply '+mode);
    }
    for(const mode of ['off','cancel','age','manual','succession','priority','urgent','interrupted']) {
      const s=fresh(),p=s.pawns[0];
      check(suggest(s),'request '+mode);
      switch(mode) {
        case 'off':endHandsFree(s);break;
        case 'cancel':clearAdvice(s);break;
        case 'age':s.gameTime+=SECONDS_PER_DAY;break;
        case 'manual':p.aim={skill:'growing',guided:true,level:4,until:s.gameTime+60};break;
        case 'succession':p.vacancy={id:'friend',until:s.gameTime+30};break;
        case 'priority':p.priorities!.cook=0;break;
        case 'urgent':s.tiles[19][31].fire=1;markGridDirty(s);break;
      }
      const job=pick(s);
      if(mode==='interrupted') {
        p.roles.cook=false;
        stepSimulation(s,1/30);
        check(job==='cook'&&logs(s).length===1&&!adviceLabel(s)&&s.resources.meal===6,
          'interruption credited a meal');
      } else check(!logs(s).length && job===(mode==='urgent'?'firefight':'harvest'),'overrode '+mode);
    }
    {
      const s=fresh();
      s.resources.raw_food=0;
      s.pawns[0].roles.grower=false;
      check(!briefFor(s).options.length,'no work must send no options');
    }
    for(const mode of ['updated','50s','timeout','worker','claimed','new site','short food','no raw','reserve',
      'policy','mandate','bleeding','focus','priority','tech']) {
      const s=fresh(),p=s.pawns[0];
      if(mode==='tech') {
        s.tiles[15][25].structure={type:'research_bench',hp:100,maxHp:100};
        p.roles.researcher=true;p.priorities!.researcher=2;
        s.research.activeTech='electricity';markGridDirty(s);
      }
      const b=briefFor(s);
      const i=b.options.findIndex(o=>o.job===(mode==='tech'?'research':'cook'));
      check(i>=0,'live setup '+mode);
      s.gameTime+=40;
      s.resources.wood+=22;
      switch(mode) {
        case 'updated': s.resources.meal=5;s.resources.steel+=6;break;
        case '50s':s.gameTime+=10;break;
        case 'timeout':s.gameTime+=11;break;
        case 'worker':s.pawns=[{...structuredClone(p),id:'replacement'}];break;
        case 'claimed':p.job={type:'cook',targetX:29,targetY:20,label:'Cooking'};break;
        case 'new site':s.tiles[21][29].structure=s.tiles[20][29].structure;
          s.tiles[20][29].structure=null;markGridDirty(s);break;
        case 'short food':s.resources.meal=1;break;
        case 'no raw':s.resources.raw_food=1;break;
        case 'reserve':s.resources.wood=0;break;
        case 'policy':s.autonomy!.policy.overrides.wood='manual';break;
        case 'mandate':endHandsFree(s);startHandsFree(s);break;
        case 'bleeding':p.bleeding=.1;break;
        case 'focus':p.aim={skill:'growing',guided:true,level:4,until:s.gameTime+5};break;
        case 'priority':p.priorities!.cook=1;break;
        case 'tech':s.research.activeTech='stonecutting';break;
      }
      const valid=mode==='updated'||mode==='50s';
      check(acceptLiveAdvice(s,b,i,why)===valid,'live response '+mode);
      if(valid)check(pick(s)==='cook'&&logs(s).length===1,'live selection '+mode);
    }
    function peers() {
      const s=fresh(),other=structuredClone(s.pawns[0]);
      other.id='peer-id';other.name='Confidential peer';other.y=21.5;
      other.food=87.25;other.rest=83.81;other.skills.cooking=3;
      s.pawns.push(other);
      Object.assign(s.tiles[21][33],{zone:'grow',natural:'crop_rice',cropGrowth:1,naturalHp:30});
      markGridDirty(s);
      return s;
    }
    // Same priorities, same two workers, same two ripe crops, same campfire.
    // A single worker index changes whose harvest gives way to kitchen work.
    for(const selected of [0,1]) {
      const s=peers(),b=briefFor(s),slot=b.options.findIndex(o=>o.job==='cook');
      const roster=crewFor(s,b);
      check(roster.length===b.options.length && roster[slot].length===2 &&
        roster[slot][0].skill===b.options[slot].skill && roster[slot][1].skill===3 &&
        roster[slot][1].rest===83 && roster[slot][1].food===87,'worker order and needs');
      check(roster.every((row,i)=>row.every(w=>Object.keys(w).sort().join(',')==='food,priority,rest,skill'&&
        Object.values(w).every(Number.isSafeInteger)&&w.priority===b.options[i].priority)),
        'crew data minimization');
      roster[slot][1].skill=500;
      check(crewFor(s,b)[slot][1].skill===3&&!crewFor(s,structuredClone(b)).length,'shared writable profile');
      const ok=selected?acceptLiveAdvice(s,b,slot,why,1):acceptLiveAdvice(s,b,slot,why);
      check(ok&&!crewFor(s,b).length,'rejected worker or exposed consumed request');
      const [first,second]=s.pawns;
      const chosen=s.pawns[selected],other=s.pawns[1-selected];
      check(adviceLabel(s)?.includes(chosen.name)&&adviceLabel(s)?.includes('suggested')&&
        !JSON.stringify(roster).includes(chosen.name),'local name on pending suggestion');
      runWithClock(s.simulation!,()=>{
        chooseUtilityJob(s,first,20,false);
        chooseUtilityJob(s,second,20,false);
      });
      check(chosen.job.type==='cook'&&other.job.type==='harvest'&&
        logs(s)[0]?.actor===chosen.id&&logs(s)[0].alternative==='Harvesting',
        'did not respect chosen worker '+selected);
      check(adviceLabel(s)?.includes(chosen.name)&&adviceLabel(s)?.includes('in progress'),
        'local name on active suggestion');
      for(let n=0;n<300&&!chosen.lifeStats?.mealsCooked;n++)stepSimulation(s,1/30);
      check(chosen.lifeStats?.mealsCooked===1&&!other.lifeStats?.mealsCooked&&s.resources.meal===7&&
        logs(s).length===2&&logs(s)[1].actor===chosen.id&&logs(s)[1].decision===logs(s)[0].id,
        'wrong worker or no physical result '+selected);
    }
    {
      const s=peers();
      for(let i=0;i<9;i++)s.pawns.push({...structuredClone(s.pawns[1]),id:'candidate-'+i});
      const b=briefFor(s);
      check(crewFor(s,b).every(list=>list.length===6),'more than six candidates');
    }
    for(const mode of ['priority','disabled','tired','hungry','downed','drafted','away','study','vacancy','blocked']) {
      const s=peers(),other=s.pawns[1];
      switch(mode) {
        case 'priority':other.priorities!.cook=3;break;
        case 'disabled':other.roles.cook=false;break;
        case 'tired':other.rest=20;break;
        case 'hungry':other.food=30;break;
        case 'downed':other.downed=true;break;
        case 'drafted':other.drafted=true;break;
        case 'away':other.awayOnExpeditionId='expedition';break;
        case 'study':other.aim={skill:'growing',guided:true,level:4,until:s.gameTime+30};break;
        case 'vacancy':other.vacancy={id:'friend',until:s.gameTime+30};break;
        case 'blocked':
          other.x=15.5;other.y=14.5;
          for(const [x,y] of [[14,14],[16,14],[15,13],[15,15]])
            s.tiles[y][x].structure={type:'stone_wall',hp:90,maxHp:90};
          markGridDirty(s);break;
      }
      const b=briefFor(s),slot=b.options.findIndex(o=>o.job==='cook');
      check((crewFor(s,b)[slot]?.length??0)<2&&!acceptLiveAdvice(s,b,slot,why,1),
        'unsafe or lower priority peer '+mode);
    }
    for(const mode of ['swapped','replaced','priority changed','higher priority','claimed','fire','fraction','negative','unlisted']) {
      const s=peers(),other=s.pawns[1],b=briefFor(s),slot=b.options.findIndex(o=>o.job==='cook');
      check(crewFor(s,b)[slot].length===2,'missing second candidate '+mode);
      let index=1;
      switch(mode) {
        case 'swapped':s.pawns.reverse();other.skills.cooking=5;break;
        case 'replaced':s.pawns[1]=structuredClone(other);break;
        case 'priority changed':other.priorities!.cook=1;break;
        case 'higher priority':s.pawns[0].priorities!.cook=1;break;
        case 'claimed':s.pawns[0].job={type:'cook',targetX:29,targetY:20,label:'Cooking'};break;
        case 'fire':s.tiles[19][31].fire=1;markGridDirty(s);break;
        case 'fraction':index=.5;break;
        case 'negative':index=-1;break;
        case 'unlisted':index=2;break;
      }
      const accepted=acceptLiveAdvice(s,b,slot,why,index);
      if(mode==='swapped') {
        check(accepted&&pick(s)==='cook'&&logs(s)[0]?.actor===other.id,
          'rank change substituted a different worker');
      } else check(!accepted&&!logs(s).length,'accepted stale worker '+mode);
    }
    {
      const s=peers(),b=briefFor(s),slot=b.options.findIndex(o=>o.job==='cook');
      check(acceptLiveAdvice(s,b,slot,why,1),'emergency setup');
      s.tiles[20][31].fire=1;markGridDirty(s);
      runWithClock(s.simulation!,()=>chooseUtilityJob(s,s.pawns[1],20,false));
      check(s.pawns[1].job.type==='firefight'&&!logs(s).length,'worker suggestion overrode a fire');
    }
    return {assertions,detail:'Local one-use suggestions, anonymous peers, changed worker and completed job, consent, safety and stale data'};
  } finally {Math.random=random;}
}
