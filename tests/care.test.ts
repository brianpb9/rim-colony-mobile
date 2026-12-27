import { getExpeditionTravelEstimate } from '../src/game/world/livingWorld';
import { stepCare } from '../src/game/ai/care';
import { startHandsFree, endHandsFree, handsFreeActive } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { stepSimulation, triggerStorytellerEvent } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { adjustRelation, maybeAdvanceOwedLifeArc, respondToOwedLifeQuest } from '../src/game/social/social';
import { saveGame, loadSaveSlot, deleteSaveSlot } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';

function idle(p:Pawn) {
  p.path=[]; p.job={type:'idle',label:'Idle'}; p.idleWaitUntil=10000;
}
function fixture() {
  const s=createInitialGameState('The watch','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.speed=1; s.nextEventAt=9999; s.day=4; s.hour=14; s.gameTime=407;
  s.resources.meal=12; s.groundItems=[];
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.relationships={};
  // Keep both copies on a quiet shift with no competing build orders.
  s.autonomy!.policy.overrides={dorm:'manual',table:'manual',desk:'manual',wood:'manual',farm:'manual',
    campfire:'manual',solar_panel:'manual',battery:'manual',heater:'manual',sandbag:'manual'};
  s.workshop={next:9999,last:{},favors:{},results:{}};
  for (const row of s.tiles) for (const t of row)
    Object.assign(t,{structure:null,zone:'none',blueprint:null,natural:'none',designation:'none',fire:0,terrain:'grass'});
  for (const [i,p] of s.pawns.entries()) {
    Object.assign(p,{x:22.5+i,y:18.5,food:94,rest:90,bleeding:0,hp:p.maxHp,mentalBreakUntil:0});
    idle(p);
  }
  for(let y=14;y<18;y++) for(let x=21;x<26;x++) {
    if (x===21 || x===25 || y===14 || y===17) s.tiles[y][x].structure={type:'wood_wall',hp:90,maxHp:90};
  }
  s.tiles[17][23].structure!.type='door';
  s.tiles[15][23].structure={type:'bed',hp:90,maxHp:90};
  s.tiles[18][27].structure={type:'campfire',hp:90,maxHp:90};
  s.tiles[20][27].structure={type:'table',hp:90,maxHp:90};
  markGridDirty(s);
  return s;
}
function invite() {
  const s=fixture();
  const [q,,p]=s.pawns;
  s.owedLifeArc={stage:'bonded',id:'rescue',savedId:p.id,savedName:p.name,
    rescuerId:q.id,rescuerName:q.name,triggeredDay:s.day-2};
  maybeAdvanceOwedLifeArc(s);
  return s;
}
function pair(s:GameState) {
  const copy=structuredClone(s);
  startHandsFree(s); startHandsFree(copy);
  return copy;
}
function run(s:GameState,t:number) {
  for(let i=0;i<Math.round(t*30);i++) stepSimulation(s,1/30);
}

export function runCareTests() {
  let assertions=0;
  const check=(ok:unknown,label:string)=>{if(!ok)throw Error(label); assertions++;};
  function reload(s:GameState) {
    try {
      check(saveGame(s).ok,'Could not write personal intentions');
      const loaded=loadSaveSlot(s.colonyId!)!;
      check(loaded && !handsFreeActive(loaded),'Loading granted authority');
      return loaded;
    } finally {deleteSaveSlot(s.colonyId!);}
  }
  const random=Math.random;
  let seed=47871;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  try {
    {
      const s=invite(), hidden=pair(s);
      hidden.worldNodes!.find(n=>n.id==='owed_life_kin')!.discovered=false;
      stepCare(s); stepCare(hidden);
      check(!hidden.care?.kin && s.care?.active?.kind==='watch','Undiscovered signal created local knowledge');
      const q=s.pawns[0],p=s.pawns[2];
      check(!s.care!.kin!.knownBy.includes(s.pawns[1].id),'Bystander added without being told');
      run(s,4);
      check(s.care!.kin!.lookout && p.memories?.some(m=>m.eventId===s.care!.kin!.lookout && m.otherId===q.id),
        'An actual watch did not change memory');
      check(!hidden.pawns[2].memories?.some(m=>m.summary.includes('watched the road')),'False memory');
    }
    {
      const s=invite(),far=pair(s);
      far.pawns[0].x+=14;
      stepCare(s); stepCare(far);
      check(s.care?.kin?.knownBy.length===2 && far.care?.kin?.knownBy.length===1 && !far.care.active,
        'A distant rescuer overheard a request');
      const med=invite(); startHandsFree(med);
      const [q,patient]=med.pawns;
      patient.bleeding=.6;
      q.job={type:'tend',targetId:patient.id,label:'Treating',progress:1};
      stepCare(med);
      check(med.care?.kin?.wait==='patient' && q.job.type==='tend' && !med.care.active,'Patient interrupted for family news');
      check(med.living?.events.some(e=>e.debate?.reporter===q.id),'Clinician had no voice');
      patient.bleeding=0; idle(q); med.gameTime+=1; stepCare(med);
      check(med.care?.active?.kind==='watch','Promise forgotten after treatment');
    }
    {
      const s=invite(); triggerStorytellerEvent(s,'trader');
      const m=s.pawns.find(p=>p.faction==='trader')!;
      m.x=25.5; m.y=18.5; idle(m);
      const stock=s.resources.silver;
      const poor=pair(s); poor.resources.meal=2;
      stepCare(s);stepCare(poor);
      check(s.care?.active?.kind==='trader' && poor.care?.kin?.wait==='food' && !poor.care.active,
        'Food stock did not change the choice');
      run(s,4);
      check(s.care?.kin?.report?.method==='trader' && s.resources.silver===stock && !s.activeExpeditions?.length,
        'No face-to-face interview or unapproved transaction');
      const e=s.living?.events.find(v=>v.id===s.care!.kin!.report!.effect);
      check(e?.knownBy?.includes(m.id) && !e.knownBy.includes(s.pawns[1].id),'Trader report leaked');
      const cold=reload(poor);
      check(cold.care?.kin?.wait==='food' && !cold.care.active,'Missing family plan lost');
      startHandsFree(cold); cold.resources.meal=4; cold.gameTime+=1; stepCare(cold);
      check(cold.care?.active?.kind==='trader','Did not reconsider after restocking');
      respondToOwedLifeQuest(cold,'decline'); stepCare(cold);
      check(!cold.care?.active && !cold.care?.kin?.report,'Ignored player refusal');
    }
    {
      const s=invite();s.pawns[0].x+=16;
      startHandsFree(s); stepCare(s); s.gameTime+=21;
      const blocked=structuredClone(s);startHandsFree(blocked);
      blocked.tiles[20][27].structure=null;
      markGridDirty(blocked);
      stepCare(s); stepCare(blocked);
      check(s.care?.active?.kind==='map' && !s.care.kin?.report && blocked.care?.kin?.wait==='route',
        'No trade fallback or early reward');
      const before=s.pawns[2].x;
      run(s,6);
      check(s.pawns[2].x!==before && s.care?.kin?.report?.method==='map' &&
        s.owedLifeArc?.stage==='quest_offered' && !s.activeExpeditions?.length,'Route not checked in person');
      const site=s.worldNodes!.find(n=>n.id===s.owedLifeArc?.nodeId)!;
      const hours=getExpeditionTravelEstimate(site.distanceDays).outboundHours;
      check(s.care?.kin?.report?.text.includes(hours+'h out at normal pace') && !s.activeExpeditions?.length,
        'Map notes must reflect the outbound estimate without sending anyone');
      check(!s.trader.available && !s.pawns.some(p=>p.faction==='trader'),'Fabricated trader');
    }
    {
      const s=fixture(), [guard,,p]=s.pawns;
      p.rest=58;
      const neutral=pair(s);
      adjustRelation(s,guard.id,p.id,40);
      stepCare(s);stepCare(neutral);
      check(s.care?.active?.kind==='shift' && !neutral.care?.active,'Friendship did not change the work decision');
      check(!s.care?.promise && guard.job.care && p.job.type==='sleep' && p.rest===58,'Premature credit for a nap');
      run(s,4); run(neutral,4);
      check(p.rest>75 && neutral.pawns[2].rest<60 && s.care?.promise?.from===p.id,'No real rest or return promise');
      const due=s.care!.promise!;
      const resumed=reload(s);
      check(resumed.care?.promise?.effect===due.effect,'Cold reload lost the watch owed');
      const [a,,b]=resumed.pawns;
      idle(a);idle(b); a.rest=65; b.rest=88; a.x=23.5;b.x=24.5;a.y=b.y=18.5;
      resumed.day=due.due+1; resumed.gameTime+=360; resumed.hour=15;
      const timely=pair(resumed); timely.care!.promise!.due=resumed.day;
      stepCare(resumed);stepCare(timely);
      check(resumed.care?.active?.proof && !timely.care?.active?.proof && a.job.type==='socialize' &&
        timely.pawns[0].job.type==='sleep','A missed promise did not change the handoff');
      check(!resumed.pawns[1].memories?.some(m=>m.eventId===resumed.care?.promise?.guarantee),
        'Uninvolved resident punished a private breach');
      run(resumed,1);check(a.rest<=65 && resumed.care?.promise,'Trust restored without a shift');
      run(resumed,5);
      check(!resumed.care?.promise && a.rest>76 && a.memories?.some(m=>m.otherId===b.id &&
        m.summary.includes('took my watch')),'Action did not repair trust');
    }
    {
      const s=fixture(), [a,,b]=s.pawns;
      a.rest=70;b.rest=55;
      adjustRelation(s,a.id,b.id,-40);
      const wall=pair(s); wall.tiles[17][23].structure!.type='wood_wall'; markGridDirty(wall);
      stepCare(s);stepCare(wall);
      check(s.care?.active?.kind==='shift' && !wall.care?.active,'Rivals swapped through a wall');
      const cold=reload(s);
      check(!cold.care?.active && !cold.pawns.some(p=>p.job.care),'Cold restart retained delegated duty');
      endHandsFree(s);
      check(!s.care?.active && !s.care?.promise && !s.pawns.some(p=>p.job.care),'Takeover left an unearned debt');
      startHandsFree(s); s.gameTime+=3;stepCare(s);
      check(s.care?.active?.kind==='shift','New grant did not revalidate an unfinished exchange');
      s.pawns[1].bleeding=.7;stepCare(s);
      check(!s.care?.active && !s.care?.promise,'Emergency failed to interrupt a private watch');
    }
    {
      // Recovered patients in the field often have only 30–45 HP. They can
      // ask for news without being assigned the duties of an able guard.
      const s=invite();
      s.pawns[2].hp=34;
      triggerStorytellerEvent(s,'trader');
      const m=s.pawns.find(p=>p.faction==='trader')!;
      m.x=25.5; m.y=18.5; idle(m);
      const left=pair(s);
      stepCare(s);stepCare(left);
      check(s.care?.active?.kind==='trader' && left.care?.active?.kind==='trader','Recovered speaker excluded');
      left.trader.available=false;
      run(s,3.4);run(left,3.4);
      check(s.care?.kin?.report?.method==='trader' && !left.care?.kin?.report,
        'A departed trader still supplied information');
      check(!s.activeExpeditions?.length && s.owedLifeArc?.stage==='quest_offered','A conversation committed the colony');
    }
    {
      // The last bunk is contested only if both people could use it.
      const s=fixture(), [guard,,p]=s.pawns;
      guard.rest=73; p.rest=59;
      adjustRelation(s,guard.id,p.id,42);
      const spare=pair(s);
      spare.tiles[15][22].structure={type:'bed',hp:90,maxHp:90};
      markGridDirty(spare);
      stepCare(s); stepCare(spare);
      check(s.living?.events.some(e=>e.choice==='yield-bunk' && e.debate?.reporter===p.id) &&
        !spare.living?.events.some(e=>e.choice==='yield-bunk'),'False conflict about the last bunk');
      check(guard.job.type==='socialize' && p.job.type==='sleep','Speaker kept the bunk after agreeing to yield');
      run(s,4);run(spare,4);
      check(guard.rest<73 && p.rest>80 && s.care?.promise?.to===guard.id,'No actual time sacrifice or repayment due');
      check(s.care?.promise?.nextBreak && !spare.care?.promise?.nextBreak,'No change to the return agreement');
      // Bring the pair together again on this same shift. A regular favor is
      // due another day. A contested break must be returned immediately.
      for (const copy of [s,spare]) {
        const [a,,b]=copy.pawns;
        a.x=23.5;b.x=24.5;a.y=b.y=18.5;
        idle(a);idle(b);copy.gameTime+=3;stepCare(copy);
      }
      check(guard.job.type==='sleep' && spare.pawns[0].job.type==='idle',
        'Revising the order of breaks had no physical consequence');
      run(s,4);
      check(!s.care?.promise && guard.rest>84,'Same-shift relief not actually delivered');
    }
    {
      const s=fixture(), [guard,,p]=s.pawns;
      p.rest=57;
      const control=pair(s);
      guard.owedLifeTo=p.id;
      stepCare(s);stepCare(control);
      check(s.care?.active?.gift==='rescue' && !control.care?.active,'Removing a past rescue changed nothing');
      run(s,4);
      check(p.rest>75 && !s.care?.promise && guard.owedLifeTo===p.id,'Gratitude created a new debt or erased a rescue');
    }
    {
      const s=fixture(), [guard,,p]=s.pawns;
      p.rest=57;
      const stale=pair(s);
      for (const world of [s,stale]) {
        world.workshop!.favors[guard.id]={teacher:p.id,effect:'earlier'};
        world.workshop!.results[guard.id]={skill:'cooking',success:true,day:s.day};
      }
      s.living!.events.push({kind:'effect',action:'train',id:'earlier',actor:guard.id,other:p.id,
        plan:'practice',text:'A cooking lesson',sim:s.gameTime-1});
      stepCare(s);stepCare(stale);
      check(s.care?.active?.gift==='lesson' && !stale.care?.active,'Teacher identity not verified against real event');
      run(s,4);
      check(!s.care?.promise && s.workshop?.favors[guard.id]?.teacher===p.id,
        'A break consumed the separate lesson pledge');
    }
    {
      const s=invite();s.pawns[2].drafted=true;
      stepCare(s);
      check(!s.care && !handsFreeActive(s),'Watching without a grant started a search');
      startHandsFree(s);stepCare(s);
      check(!s.care?.active && s.pawns[2].drafted,'Manual guard order overridden');
      s.pawns[2].drafted=false;s.pawns[2].awayOnExpeditionId='trip';s.gameTime++;
      stepCare(s);check(!s.care?.kin,'Someone off the map heard local news');
    }
    return {assertions,detail:'Missing kin, real trader and map, patients, food, private shifts, debt, reconciliation, routes and reload'};
  } finally {Math.random=random;}
}
