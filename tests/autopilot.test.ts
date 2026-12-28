import { activateAutopilot, returnToCamp, restoreAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { handsFreeActive, tributeAvailable } from '../src/game/ai/living';
import { decisionBlocks, stepOffers } from '../src/game/ai/handsFree';
import { openVisitorProfile, stepSimulation, triggerStorytellerEvent, resolveArrivalEvent } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { newcomer } from '../src/game/ai/arrivals';
import type { GameState, Pawn } from '../src/game/types';

function camp() {
  const s=createInitialGameState('Frontier','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false,71001);
  s.nextEventAt=99999;
  return s;
}

export function runAutopilotTests() {
  let assertions=0;
  function check(ok:unknown,msg:string) {if(!ok) throw Error(msg);assertions++}
  for(const speed of [1,3,5] as const) for (const incident of ['visitor','manhunter','raid','both'] as const) {
    const s=camp();
    s.speed=speed;
    const silver=s.resources.silver;
    if(incident==='visitor' || incident==='both') {
      const v:Pawn={...createColonist(18,15,4,'pistol',new Set()),faction:'visitor',id:'visitor'};
      s.pawns.push(v);
      check(openVisitorProfile(s,v.id),'visitor appears');
    }
    if(incident==='raid'||incident==='both')triggerStorytellerEvent(s,'raid');
    if(incident==='manhunter')triggerStorytellerEvent(s,'manhunter');
    check(!s.speed && activateAutopilot(s) && s.speed===speed && !decisionBlocks(s),'one tap handles '+incident);
    const grant=s.living!.sessions;
    check(activateAutopilot(s) && s.living!.sessions===grant,'idempotent');
    for(let i=0;i<1200 && s.gameTime<40;i++) stepSimulation(s,1/30);
    check(s.gameTime>39 && !s.pendingEvent && !s.pendingRaidNegotiation && s.speed===speed, 'clock or deadline stalled');
    check(s.resources.silver>=silver && !s.living?.tributeReceipt && !tributeAvailable(s),'no tribute');
    check(!s.pawns.some(p=>p.id==='visitor' && p.faction==='colony'),'no silent recruitment');
    s.speed=0;s.pauseReason='background';returnToCamp(s);
    check(s.speed===speed,'return to foreground');
    s.speed=0;s.pauseReason='manual';returnToCamp(s);stepSimulation(s,1/30);
    check(!s.speed,'respect deliberate pause');
    const copy:GameState=JSON.parse(JSON.stringify(s));
    restoreAutopilot(copy);
    check(!copy.speed && handsFreeActive(copy) && !tributeAvailable(copy),'restore preference and pause only');
    stopAutopilot(copy);
    check(!handsFreeActive(copy) && !copy.autopilot?.enabled,'take over');
    copy.victory=true;
    check(!activateAutopilot(copy) && !copy.speed,'terminal');
  }
  {
    const s=camp();s.speed=1;
    triggerStorytellerEvent(s,'wanderer');
    const id=s.pendingEvent!.candidate.id;
    check(resolveArrivalEvent(s,'accept'),'accept invitation');
    const p=s.pawns.find(p=>p.id===id)!;
    check(newcomer(s,p) && p.speechBubble?.text?.includes(p.name.slice(0,8)),'arrival identified');
    const since=p.welcome?.joinedAt;
    check(!resolveArrivalEvent(s,'accept') && p.welcome?.joinedAt===since,'intro once');
    s.gameTime+=121;check(!newcomer(s,p),'badge ends');
  }
  for(const spare of [false,true]){
    const s=camp();s.speed=1;
    s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,3);
    for(const row of s.tiles) for(const tile of row) tile.fire=0;
    triggerStorytellerEvent(s,'wanderer');
    const id=s.pendingEvent!.candidate.id;
    if(spare) {
      const rx = Math.max(2, Math.min(s.width - 7, Math.floor(s.pawns[0].x) - 2));
      const ry = Math.max(2, Math.min(s.height - 6, Math.floor(s.pawns[0].y) + 1));
      Object.assign(s.tiles[ry - 1][rx + 1],{terrain:'grass',natural:'none',fire:0,structure:null});
      for(let x=rx;x<rx+5;x++)for(let y=ry;y<ry+4;y++) {
        const t=s.tiles[y][x];
        const wall=x===rx||x===rx+4||y===ry||y===ry+3;
        Object.assign(t,{terrain:'grass',natural:'none',fire:0,structure:{type:wall?(x===rx+1&&y===ry?'door':'wood_wall'):'bed',hp:100,maxHp:100}});
      }
    }
    markGridDirty(s);s.resources.meal=20;
    activateAutopilot(s);
    s.autopilot!.invite=true;
    s.gameTime+=20;
    stepOffers(s);stepOffers(s);
    check(s.pawns.filter(p=>p.id===id && p.faction==='colony').length===(spare?1:0),'beds and food required for opted in arrival');
  }
  return {assertions,detail:'One tap at 1×, 3× and 5×, simultaneous incidents, return, manual pause, visitors and invitations'};
}
