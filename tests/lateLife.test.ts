import { stepWorkshop } from '../src/game/ai/apprentice';
import { stepCare } from '../src/game/ai/care';
import { endHandsFree, startHandsFree, handsFreeActive } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { adjustRelation } from '../src/game/social/social';
import type { GameState } from '../src/game/types';

function meet(s:GameState) {
  for(const [i,p] of s.pawns.entries()) {
    Object.assign(p,{x:23.5+i,y:18.5,rest:91,food:95,job:{type:'idle',label:'Idle'},path:[],idleWaitUntil:9999});
  }
}
function scene() {
  const s=createInitialGameState('Breaks','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.day=12;s.gameTime=1352;s.hour=12;s.speed=1;s.nextEventAt=9999;
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,2);
  meet(s);
  s.relationships={};s.resources.meal=12;
  for (const row of s.tiles) for (const t of row)
    Object.assign(t,{structure:null,zone:'none',blueprint:null,natural:'none',designation:'none',fire:0,terrain:'grass',filth:0});
  s.tiles[18][28].structure={type:'campfire',hp:90,maxHp:90};
  s.tiles[20][27].structure={type:'table',hp:90,maxHp:90};
  const [host,peer]=s.pawns;
  host.lifeStats!.mealsCooked=4;
  host.skills.cooking=9;peer.skills.cooking=5;host.roles.hauler=true;
  if(host.priorities)host.priorities.hauler=2;
  adjustRelation(s,host.id,peer.id,40,true);
  markGridDirty(s);
  return s;
}
function grant(s:GameState) {
  startHandsFree(s);
  // Isolate the break from unrelated project starts.
  s.autonomy!.nextCheck=9999;
  s.workshop={next:9999,last:{},favors:{},results:{}};
  stepCare(s);
}
function run(s:GameState,secs:number) {
  for(let i=0;i<secs*30;i++)stepSimulation(s,1/30);
}
const action=(s:GameState)=>s.care?.personal?.active?.kind;
const effects=(s:GameState,a:string)=>s.living?.events.filter(e=>e.action===a)??[];
export function runLateLifeTests() {
  let assertions=0;
  function check(ok:unknown,message:string){if(!ok)throw Error(message);assertions++;}
  const restore=Math.random;
  let seed=91712;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  try {
    {
      const s=scene(),less=structuredClone(s),far=structuredClone(s);
      less.pawns[0].lifeStats!.mealsCooked=3;
      far.pawns[1].x+=8;
      stepCare(s);check(!s.care&&!handsFreeActive(s),'No grant required');
      grant(s);grant(less);grant(far);
      check(action(s)==='challenge'&&!action(less)&&!action(far),'Missing milestone or distant invitation');
      check(!effects(s,'play').length&&s.pawns.every(p=>p.path.length),'Claimed game before arrival');
      run(s,7);
      check(effects(s,'play').length===1 && s.care?.personal?.match?.student===s.pawns[1].id,
        'No measured result at table');
      meet(s);s.gameTime+=10;stepCare(s);
      check(!action(s),'Repeated identical round');
      s.pawns[1].skills.cooking++;s.gameTime++;
      stepCare(s);
      check(action(s)==='challenge'&&s.living?.events.some(e=>e.choice==='rematch'&&e.memory===effects(s,'play')[0].id),
        'An improved player could not call for a rematch');
      endHandsFree(s);
      check(!action(s)&&!s.pawns.some(p=>p.job.care)&&effects(s,'play').length===1,'Mandate left behind an activity');
    }
    {
      const s=scene();s.tiles[18][25].filth=.8;markGridDirty(s);
      grant(s);
      check(action(s)==='clean'&&s.living?.events.some(e=>e.choice==='clean'&&e.debate),'Dirty floor ignored');
      run(s,3);
      check(!s.tiles[18][25].filth&&effects(s,'clean').length===1&&!effects(s,'play').length,'No genuine cleaning');
    }
    {
      const s=scene();grant(s);
      s.pawns[1].bleeding=.5;stepCare(s);
      check(!action(s)&&s.pawns.every(p=>!p.job.care),'Blocked emergency response');
      const order=scene();grant(order);
      order.pawns[1].job={type:'move',label:'My order'};order.pawns[1].drafted=true;stepCare(order);
      check(!action(order)&&order.pawns[1].job.label==='My order','Overrode player');
      const active=scene();
      active.tiles[19][24].blueprint={structure:'wood_wall',workRequired:10,progress:4};markGridDirty(active);
      grant(active);check(!action(active),'Interrupted paid construction');
    }
    {
      const s=scene();const [p,q]=s.pawns;
      p.skills.intellectual=4;q.skills.intellectual=9;q.roles.researcher=true;
      if(q.priorities)q.priorities.researcher=1;
      s.tiles[18][25].structure={type:'research_bench',hp:90,maxHp:90};markGridDirty(s);
      s.research.activeTech='electricity';s.research.unlocked.electricity=false;s.research.progress.electricity=32;
      q.job={type:'research',targetX:25,targetY:18,label:'Researching',progress:32};
      const changed=structuredClone(s);
      grant(s);grant(changed);
      check(action(s)==='visit'&&q.job.type==='research','Desk visit interrupted research');
      changed.research.activeTech=null;stepCare(changed);
      check(!action(changed)&&!changed.care?.personal?.study,'Took notes on canceled research');
      run(s,6);
      check(s.care?.personal?.study?.teacher===q.id && p.skills.intellectual===4 &&
        s.research.progress.electricity>32 && effects(s,'observe').length===1,'Free XP or unrealized observation');
      // Same skills, same jobs and earlier visit. Retain the note only in
      // the first copy so it can change the actual next lesson.
      meet(s);
      for (const r of s.pawns) {
        r.skills={cooking:4,construction:4,growing:4,medical:4,mining:4,intellectual:4,melee:4,shooting:4};
        r.passions=undefined; r.practice=undefined;
      }
      q.skills.cooking=11;q.skills.intellectual=9;
      s.workshop!.next=0;
      const without=structuredClone(s);
      startHandsFree(without);
      delete without.care!.personal!.study;
      stepWorkshop(s);stepWorkshop(without);
      check(s.workshop?.lesson?.skill==='intellectual' && without.workshop?.lesson?.skill==='cooking',
        'Keeping notes made no difference to the lesson');
      check(s.living?.events.at(-1)?.memory===effects(s,'observe')[0].id,
        'The lesson did not cite the real visit');
    }
    {
      const s=scene();const [p,q]=s.pawns;
      for(let x=21;x<=25;x++)for(let y=14;y<=17;y++)if(x===21||x===25||y===14||y===17)
        s.tiles[y][x].structure={type:'wood_wall',hp:90,maxHp:90};
      s.tiles[17][23].structure!.type='door';
      s.tiles[15][23].structure={type:'bed',hp:90,maxHp:90};markGridDirty(s);
      q.hp=60;q.rest=74;
      const blocked=structuredClone(s);blocked.tiles[17][23].structure!.type='wood_wall';markGridDirty(blocked);
      const med=s.resources.medicine;
      grant(s);grant(blocked);
      check(action(s)==='rest'&&action(blocked)!=='rest'&&q.hp===60,'Recovery behind sealed walls or free healing');
      run(s,5);
      check(effects(s,'accompany').length===1 && q.hp>60 && q.x===23.5 && q.y===15.5 &&
        s.resources.medicine===med && p.hp===p.maxHp,'Did not physically accompany the patient');
    }
    return {assertions,detail:'Work milestones, rematch, cleanup, real desk visits, bedside companionship and interruptions'};
  } finally {Math.random=restore;}
}
