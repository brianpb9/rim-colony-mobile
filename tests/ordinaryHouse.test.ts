import { createInitialGameState, generateStartingCrew, createColonist } from '../src/game/mapGen';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { adjustRelation } from '../src/game/social/social';
import { SECONDS_PER_DAY as DAY } from '../src/game/constants';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import { civicAction, contestedHeir, hearing, keeperOf, standing, stepLegacyPolitics } from '../src/game/world/legacyPolitics';
import type { GameState } from '../src/game/types';

function camp(){
  const s=createInitialGameState('Service','temperate','chill','crashlanded',generateStartingCrew(),[],
    false,false,true,false,91704);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');s.crashPods=[];s.relationships={};s.gameTime=10;
  s.resources.silver=90;
  for(const row of s.tiles) for(const t of row)Object.assign(t,{natural:'none',terrain:'grass',zone:'none',
    fire:0,structure:null,blueprint:null,designation:'none'});
  for(const [i,p] of s.pawns.entries()){
    p.x=20.5+i;p.y=18.5;p.trait='Kind';p.job={type:'idle',label:'Idle'};p.mood=74;p.age=29;
    p.origin={version:1,profession:'builder',ambition:'Build',reason:'Shelter',socialSkill:4,limitation:'none'};
    p.lifeStats!.joinedDay=i+1;p.skills.construction=i===0?11:4;
  }
  markGridDirty(s);
  stepLegacyPolitics(s);
  return s;
}
function advance(s:GameState,hours=1){
  s.gameTime+=DAY*hours/24;s.day=1+Math.floor(s.gameTime/DAY);
  stepLegacyPolitics(s);
}
function reload(s:GameState){
  const raw=JSON.parse(exportCurrentProgress(s));
  return migrateGameState({...raw,tiles:decodeTiles(raw.encodedTiles)});
}
function earn(s:GameState){
  for(const [i,p] of s.pawns.entries())p.lifeStats!.structuresBuilt+=[3,7,3][i]??0;
  advance(s);
}
export function runOrdinaryHouseTests(){
  let assertions=0;
  const check=(ok:unknown,label:string)=>{if(!ok)throw Error('House service · '+label);assertions++};
  const original=Math.random;
  let seed=91704;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try{
    const s=camp(),[k,a,v]=s.pawns;
    const control=structuredClone(s), old=structuredClone(s), personal=structuredClone(s);
    advance(s,48);
    check(!s.civicLife?.heir,'time alone cannot create service');
    delete old.civicLife!.nominations;
    earn(old);
    check(!old.civicLife?.heir && old.civicLife?.nominations==='player','legacy vacancy reserved');
    check(civicAction(old,{type:'nominations',keeper:k.id,mode:'keeper'}),'enable on legacy save');
    advance(old);
    check(old.civicLife?.heir?.id===a.id,'reopened succession earned');
    check(civicAction(personal,{type:'name',keeper:k.id,id:v.id}),'manual choice');
    earn(personal);advance(personal,48);
    check(personal.civicLife?.heir?.id===v.id && !personal.civicLife?.heir?.endorsement,'no overwrite of manual choices');
    earn(control);
    check(control.civicLife?.heir?.id===a.id && !control.autopilot?.enabled,'higher service wins in normal play');
    const crisis=camp();
    crisis.pawns[0].bleeding=1;
    earn(crisis);
    check(!crisis.civicLife?.heir,'casualty takes precedence');
    crisis.pawns[0].bleeding=0;advance(crisis);
    check(crisis.civicLife?.heir,'returns to public business when safe');
    k.owedLifeTo=v.id;
    check(startHandsFree(s),'watch grant');
    earn(s);
    const h=s.civicLife!.heir!;
    check(h.id===v.id && h.endorsement?.reason.includes('life debt') && h.endorsement.rival?.id===a.id,
      'same contributions but saved life changes selection');
    check(s.campNews?.entries.some(n=>n.title==='A new heir') && s.living?.events.some(e=>e.plan===h.endorsement!.plan),
      'visible in ordinary news and Watch');
    advance(s,3);
    check(!s.civicLife!.plot && !h.recorded,'no rivalry or notes without work');
    const reserved=reload(s);
    check(civicAction(reserved,{type:'nominations',keeper:k.id,mode:'player'}),'reserve heir before contest');
    reserved.pawns[1].lifeStats!.structuresBuilt++;advance(reserved);
    check(!reserved.civicLife?.plot && reserved.civicLife?.heir?.id===v.id,'reserved nomination stays');
    k.lifeStats!.structuresBuilt++;a.lifeStats!.structuresBuilt++;
    v.x=34.5;
    adjustRelation(s,k.id,v.id,20);
    advance(s);
    const status=(state:GameState)=>hearing(state,state.civicLife!)!;
    check(h.recorded===11 && s.living?.events.some(e=>e.kind==='effect' && e.decision===h.endorsement?.decision),'real work records a linked lesson');
    check(status(s)?.q.contest===v.id && !status(s).account,'new work triggers private challenge');
    const quiet=reload(s);
    advance(quiet);
    check(!status(quiet).account,'no hearsay across map');
    k.x=33.5;advance(s);
    check(status(s).account?.claim==='takeover' && status(s).report<0,'partial keeper retells biased story');
    const restored=reload(s);
    restored.pawns[1].x=35.5;
    advance(restored);
    check(status(restored).account?.check==='refuted' && !status(restored).report &&
      restored.campNews?.entries.some(n=>n.title==='A false account exposed'),'source check refutes hearsay after reload');
    const direct=structuredClone(quiet);
    direct.pawns[2].x=21.5;advance(direct);
    direct.pawns[1].x=36.5;advance(direct);
    check(status(direct).counter?.check==='refuted' && status(direct).account?.hops===0 && status(direct).report===4,
      'direct witness rejects later distortion without losing original evidence');
    const x=quiet;
    x.pawns[2].x=22.5;
    const held=structuredClone(x);
    check(status(held).stake<0,'heir has a personal stake in the hearing');
    advance(held,24);
    check(!held.civicLife?.plot && held.civicLife?.heir?.id===v.id,'ordinary contender keeps their place without a trusted rival');
    adjustRelation(x,v.id,a.id,65);
    advance(x,24);
    check(contestedHeir(x.civicLife!) && x.civicLife?.letters?.length===1,'real split seals a private warning');
    const blocked=structuredClone(x);
    civicAction(blocked,{type:'nominations',mode:'player',keeper:k.id});
    advance(blocked,49);
    check(blocked.civicLife?.heir?.id===v.id,'reserve before concession');
    advance(x,49);
    check(x.civicLife?.heir?.id===a.id && keeperOf(x.civicLife!)?.id===k.id,'defector concedes succession only');
    const childWorld=reload(x),child=createColonist(34.5,18.5,3,'fists',new Set(x.pawns.map(p=>p.name)));
    child.age=20;child.familyIds=[k.id];childWorld.pawns.push(child);
    childWorld.civicLife!.children.push({id:child.id,name:child.name,parent:k.id,parentName:k.name,generation:2,day:x.day});
    advance(childWorld);
    check(!childWorld.civicLife?.letters?.[0].reader,'absent child knows nothing');
    child.x=20.5;advance(childWorld);
    check(childWorld.civicLife?.letters?.[0].reader===child.id && standing(childWorld,childWorld.civicLife,child,childWorld.pawns[2]).resentment===8,
      'adult child learns in company and gives lower political support');
    x.pawns[0].lifeStats!.structuresBuilt++;advance(x);
    x.pawns[0].dead=true;advance(x);
    check(keeperOf(x.civicLife!)?.id===a.id && x.civicLife?.letters?.[0].reader===a.id && x.pawns[1].skills.construction===4,
      'heir receives letter and no free skill');
    const successor=reload(x);
    successor.pawns[1].lifeStats!.structuresBuilt++;advance(successor);
    check(successor.pawns[1].skills.construction===5 && !successor.civicLife?.letters?.[0].reconciled,
      'one work shift earns inherited lesson but does not forgive betrayal');
    successor.pawns[2].lifeStats!.structuresBuilt++;advance(successor);
    check(successor.civicLife?.letters?.[0].reconciled && successor.resources.silver===90,'joint contribution and meeting repair trust without cost');
    return {assertions,detail:'Earned succession, conflicting accounts, private letters, service and reconciliation'};
  }finally{Math.random=original;}
}
