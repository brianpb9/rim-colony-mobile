import { eventInbox, decisionBlocks } from '../src/game/ai/handsFree';
import { startHandsFree, endHandsFree, handsFreeActive } from '../src/game/ai/living';
import { stepDefense, takePlayerControl } from '../src/game/ai/defense';
import { activeMedic } from '../src/game/ai/rescue';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  addAlert, canApplyAidNow, getCriticalTriageStatus, resolveArrivalEvent, resolveRaidNegotiation,
  setAllDrafted, stepSimulation, triggerStorytellerEvent,
} from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew, suggestedMealCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import { actOnRiverLead, chooseFirstLightPath } from '../src/game/story/firstLight';
import { launchExpedition } from '../src/game/world/livingWorld';
import type { GameState, Pawn } from '../src/game/types';

function camp(speed: 1|3 = 3) {
  const s = createInitialGameState('The lookout','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.speed = speed;
  s.nextEventAt = 9999;
  return s;
}

function advance(s:GameState, seconds:number) {
  const end = s.gameTime + seconds - .001;
  for(let i = 0; i < seconds * 32 + 2 && s.gameTime < end; i++) {
    if (!s.speed || s.gameOver || s.victory) break;
    stepSimulation(s,1/30);
  }
}

function raid() {
  const s = camp();
  for (const row of s.tiles) for (const t of row)
    Object.assign(t,{terrain:'grass', natural:'none', fire:0, structure:null, blueprint:null});
  s.pawns = s.pawns.filter(p => p.faction==='colony');
  for (const [i,p] of s.pawns.entries()) {
    Object.assign(p, {x:18.5,y:15.5+i,hp:100,maxHp:100,food:90,rest:92,job:{type:'build',
      targetX:17, targetY:15+i,label:'Building'},path:[],carrying:null,mentalBreakUntil:0});
    p.roles.doctor=true;
    if (p.priorities) p.priorities.doctor=1;
    p.skills.medical=[3,6,10][i];
    s.tiles[15+i][17].structure={type:'sandbag',hp:80,maxHp:80};
  }
  const h: Pawn = {...createColonist(27.5,15.5,4,'pistol',new Set()),
    faction:'raider',id:'threat',job:{type:'attack',label:'Raiding'}};
  s.pawns.push(h);
  markGridDirty(s);
  return s;
}

export function runHandsFreeTests() {
  let assertions = 0;
  const check = (ok: unknown, label:string) => { if (!ok) throw Error(label); assertions++; };
  const reload = (s:GameState) => {
    try {
      check(saveGame(s).ok,'Failed to save pending decisions');
      const next = loadSaveSlot(s.colonyId!)!;
      check(next && !handsFreeActive(next),'Save granted automatic authority');
      return next;
    } finally {
      deleteSaveSlot(s.colonyId!);
    }
  };
  const restore = Math.random;
  let seed = 36482;
  Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
  try {
    // RF-11. Simultaneous demands retain separate identities and deadlines.
    for (const speed of [1,3] as const) {
      const s = camp(speed);
      s.pawns=s.pawns.filter(p => p.faction === 'colony');
      s.groundItems=[];
      s.autonomy!.policy.mode='manual';
      startHandsFree(s);
      triggerStorytellerEvent(s,'refugee');
      const applicant = s.pendingEvent!;
      triggerStorytellerEvent(s,'raid');
      const demand = s.pendingRaidNegotiation!;
      const silver = s.resources.silver;
      check(applicant?.pursuersCount && demand && !decisionBlocks(s),'RF-11 external events blocked');
      check(!resolveArrivalEvent(s,'expired') && !resolveRaidNegotiation(s,'expired'),
        'RF-11 accepting an early timeout');
      const q=eventInbox(s);
      check(q[0].id===demand.id && q[1].id===applicant.id && q[0].deadline!<q[1].deadline!,
        'RF-11 urgency order or expiry');
      // Keep this a deadline test with no kill, loot or health interference.
      for(const p of s.pawns) p.attackCooldown=300;
      advance(s,2);
      check(s.speed===speed && s.gameTime>=2-.001 && canApplyAidNow(s,s.pawns[0]),
        'RF-11 modal blocked time, dropped substeps or locked urgent care');
      const copy=reload(s);
      check(decisionBlocks(copy) && copy.pendingEvent?.id===applicant.id &&
        copy.eventWait?.arrival?.until===q[1].deadline,'Unanswered offer missing after reload');
      advance(s,7);
      check(!s.pendingRaidNegotiation && s.pendingEvent?.id===applicant.id && s.resources.silver===silver,
        'RF-11 paid tribute or dropped guest early');
      advance(s,10);
      check(!s.pendingEvent && !s.exiledNames?.length && !s.pawns.some(p=>p.id===applicant.candidate.id) &&
        s.eventHistory?.filter(e=>e.title==='Arrival offer expired').length===1,
        'RF-11 unauthorized recruitment, exile or repeated expiry');
      check(!resolveArrivalEvent(s,'accept') && !resolveRaidNegotiation(s,true),'Reused expired offer');
    }
    // RF-12. A real invitation and an independent fading signal share one inbox.
    {
      const s = createInitialGameState('River','temperate','classic','crashlanded',undefined,[],true,true);
      s.firstLight!.stage='stranger_choice';
      chooseFirstLightPath(s,'camp_beacon');
      check(actOnRiverLead(s,'marked'),'RF-12 could not mark trail');
      const river=s.firstLight!.riverWatch!;
      river.replyAt=s.gameTime+.1;
      s.storyPrototypes!.offBeatSignal={eventId:'other',stage:'heard',source:'lost_traveler',
        sourceX:2,sourceY:9,createdDay:1,deadlineTime:s.gameTime+4,pulseAt:s.gameTime+1};
      const count=s.pawns.filter(p=>p.faction==='colony').length;
      s.speed=1;
      startHandsFree(s);
      advance(s,1);
      const q=eventInbox(s);
      check(river.phase==='answered' && q.findIndex(e=>e.kind==='invitation')===0 &&
        q.some(e=>e.id==='other'),'RF-12 lost invitation behind signal');
      advance(s,5);
      check(eventInbox(s).some(e=>e.kind==='invitation') && !eventInbox(s).some(e=>e.id==='other') &&
        s.pawns.filter(p=>p.faction==='colony').length===count,'RF-12 signal overrode invitation');
      check(eventInbox(reload(s)).some(e=>e.kind==='invitation'),'RF-12 lost invitation after reload');
    }
    // RF-13. Use the original physical delivery and one real portion.
    {
      const s=createInitialGameState('Supper','temperate','chill','crashlanded',suggestedMealCrew(),
        [],false,false,false,true);
      s.speed=1;
      startHandsFree(s);
      advance(s,22);
      const a=s.campLife!.arc!;
      check(a.choice==='split' && a.served && a.stage==='promise' && eventInbox(s).some(e=>e.kind==='promise'),
        'RF-13 serving or personal promise blocked');
      const receipt = s.campLife!.facts.filter(f=>f.id===a.id+'-served');
      check(receipt.length===1 && receipt[0].items?.meal===-1 && receipt[0].recipients.length===2,
        'RF-13 wrong physical meal charge or recipients');
      const next=reload(s);
      startHandsFree(next);
      advance(next,5);
      check(next.campLife?.facts.filter(f=>f.id===a.id+'-served').length===1 &&
        next.living?.events.filter(e=>e.decision===a.servingDecision && e.action==='share').length===1,
        'RF-13 reload repeated meal or claimed an unverified effect');
    }
    // RF-14. The real expedition dilemma stays with the expedition.
    {
      const s=camp();
      const site=s.worldNodes!.find(n=>n.kind==='bunker')!;
      site.discovered=true;
      const member=s.pawns[0];
      check(launchExpedition(s,site.id,[member.id],addAlert),'RF-14 launch failed');
      const exp=s.activeExpeditions![0];
      exp.arrivesAt=s.gameTime+.1;
      startHandsFree(s);
      advance(s,24);
      check(exp.status==='dilemma' && eventInbox(s).some(e=>e.id===exp.id) &&
        member.awayOnExpeditionId===exp.id && !exp.lootLog && s.gameTime>=24-.001,
        'RF-14 crew or loot returned without orders, or world stopped');
      const next=reload(s);
      check(next.activeExpeditions?.length===1 && next.activeExpeditions[0].status==='dilemma' &&
        next.pawns.filter(p=>p.id===member.id).length===1,'RF-14 repeated passenger or lost expedition');
    }
    // RF-15 and 18. Take cover, return a real pistol, then re-evaluate stale jobs.
    {
      const s=raid();
      const stock=s.weaponStash!.pistol!;
      const original=s.pawns[2].weapon;
      startHandsFree(s);
      stepDefense(s);
      check(s.defense?.controlled.length===3 && s.defense.reserve && s.pawns.some(p=>p.path.length),
        'RF-15 no guards, route or reserve');
      check(s.pawns[2].weapon==='pistol' && s.weaponStash?.pistol===stock-1,'RF-15 invented or ignored pistol');
      const wood=s.resources.wood;
      s.pawns[3].fleeing=true;
      stepDefense(s);
      check(!s.pawns.some(p=>p.drafted || p.job.type==='build') && s.resources.wood===wood &&
        s.pawns[2].weapon===original && s.weaponStash?.pistol===stock,'RF-18 stale build or equipment not returned');
    }
    {
      const s=raid();
      startHandsFree(s);
      stepDefense(s);
      endHandsFree(s);
      check(!s.pawns.some(p=>p.drafted) && s.autonomy?.policy.mode==='ask' && s.defense?.order==='ask',
        'Take over left emergency guards or changed saved policy');
    }
    {
      const s=raid();
      const original=s.pawns[2].weapon;
      const stock=s.weaponStash?.pistol;
      startHandsFree(s);
      triggerStorytellerEvent(s,'raid');
      stepDefense(s);
      const loaded=reload(s);
      check(!!loaded.pendingRaidNegotiation && loaded.defense?.order==='ask' &&
        !loaded.defense.controlled.length && !loaded.pawns.some(p=>p.faction==='colony' && p.drafted),
        'RF-15 reload retained temporary guard authority during negotiation');
      check(loaded.pawns[2].weapon===original && loaded.weaponStash?.pistol===stock && !loaded.defense?.loan,
        'RF-18 reload did not return pistol');
      takePlayerControl(s,s.pawns[2]);
      endHandsFree(s);
      check(s.pawns[2].drafted && s.pawns[2].weapon===original && s.weaponStash?.pistol===stock,
        'RF-18 lost a manual order or the borrowed weapon');
    }
    for (const spent of [2,1]) {
      // Treatment was already in progress before the raid. This medic never
      // joined the draft, but the incident limit still applies at handoff.
      const s=raid();
      s.speed=1;
      const [patient,medic]=s.pawns;
      s.pawns[3].x=42.5;
      Object.assign(patient,{hp:63,bleeding:.2});
      Object.assign(medic,{x:patient.x+.4,y:patient.y,path:[],job:{type:'tend',targetId:patient.id,
        progress:3.599,progressMax:3.6,label:'Treating a wound',rescuePhase:'treating'}});
      startHandsFree(s);
      stepDefense(s);
      const d=s.defense!;
      check(!d.controlled.includes(medic.id),'RF-16 took an active medic away from a patient');
      d.spent=spent;
      s.resources.medicine-=spent;
      const stock=s.resources.medicine;
      stepSimulation(s,1/30);
      check(patient.bleeding===0 && patient.hp>70 && s.resources.medicine===stock-(2-spent) && d.spent===2,
        'RF-16 treatment outside the guard team ignored the shared budget');
    }
    for (const shotReady of [false,true]) {
      const s=raid();
      startHandsFree(s);
      stepDefense(s);
      const p=s.pawns[0];
      p.weapon='rifle';
      p.job={type:'move',label:'Taking cover!'};
      p.path=[{x:19.5,y:15.5},{x:20.5,y:15.5}];
      p.draftTargetX=20.5;
      p.draftTargetY=15.5;
      p.attackCooldown=shotReady?0:1;
      s.gameTime+=.4;
      stepDefense(s);
      check(shotReady?!p.path.length && p.draftTargetX==null:p.path.length===2,
        'RF-15 kept walking into fire past a clean shot, or halted during cooldown');
    }
    // RF-16 and 17. Last medicine, relief, manual orders and an impassable route.
    {
      const s=raid();
      const [patient,backup,first,h]=s.pawns;
      h.x=42.5;
      Object.assign(patient,{hp:14,downed:true,bleeding:1});
      s.resources.medicine=1;
      startHandsFree(s);
      stepDefense(s);
      check(activeMedic(s,patient)?.id===first.id,'RF-16 no dispatch');
      first.downed=true;
      first.hp=1;
      s.gameTime+=.4;
      stepDefense(s);
      check(activeMedic(s,patient)?.id===backup.id && s.resources.medicine===1,'RF-16 no relief or wasted last dose');
      advance(s,4);
      check(s.resources.medicine===1,'RF-16 automatic care spent manual reserve');
      const blocked=raid();
      blocked.pawns[3].x=42.5;
      const a=blocked.pawns[0];
      Object.assign(a,{hp:14,downed:true,bleeding:1});
      blocked.pawns[1].x=25.5;
      blocked.pawns[2].x=26.5;
      for(const row of blocked.tiles) row[20].natural='rock';
      markGridDirty(blocked);
      setAllDrafted(blocked,true);
      startHandsFree(blocked);
      stepDefense(blocked);
      const status=getCriticalTriageStatus(blocked);
      check(!activeMedic(blocked,a) && !status?.rescuerId && status?.noSafeRescuerReason &&
        blocked.pawns[1].drafted && blocked.pawns[2].drafted,'RF-17 manual orders or route lied');
    }
    // A mandate never resumes an unrelated pause or deletes 3× preferences.
    {
      const s=camp();
      s.speed=0;
      s.pauseReason='manual';
      startHandsFree(s);
      triggerStorytellerEvent(s,'wanderer');
      stepSimulation(s,.1);
      check(s.pauseReason==='manual' && !s.speed && !s.gameTime,'RF-19 manual pause lost');
      const urgent=camp();
      urgent.rescueWatch={version:1,pauseAtSpeed:true};
      Object.assign(urgent.pawns[0],{bleeding:1,hp:14});
      startHandsFree(urgent);
      stepSimulation(urgent,.04);
      check(urgent.speed===3 && urgent.rescueWatch.pauseAtSpeed,'RF-20 permanent change or critical freeze');
      endHandsFree(urgent);
      stepSimulation(urgent,.04);
      check(!urgent.speed && urgent.rescueWatch.pauseAtSpeed,'RF-20 critical pause not restored');
    }
    // RF-40. A fire can cut a route before the next tactical evaluation.
    for (const count of [3,8,20]) {
      const s=raid();
      while(s.pawns.length <= count) {
        const i=s.pawns.length;
        s.pawns.push(createColonist(18.5-i%4,16.5+Math.floor(i/4),i,'pistol',new Set()));
      }
      startHandsFree(s);
      stepDefense(s);
      const guard=s.pawns[0];
      guard.path=[{x:19.5,y:15.5}];
      s.tiles[15][19].fire=1;
      s.tiles[15][18].fire=1;
      markGridDirty(s);
      const now=s.gameTime;
      stepDefense(s);
      check(s.gameTime===now && guard.drafted && guard.path.length && guard.path.every(pt =>
        !s.tiles[Math.floor(pt.y)][Math.floor(pt.x)].fire),'RF-40 fire delayed eviction at '+count);
    }
    return {assertions,detail:'RF-11–20 · arrival, raid, invitation, supper, expedition, reserve, manual orders, takeover and 3×'};
  } finally { Math.random=restore; }
}
