import { eventInbox, stepOffers } from '../src/game/ai/handsFree';
import { endHandsFree, handsFreeActive, revokeTribute, startHandsFree, tributeAvailable } from '../src/game/ai/living';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  bedOfferState, evaluateReciprocityForPawn, pendingFavor, respondToReciprocityOffer, reviewBedOffers,
} from '../src/game/social/social';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState } from '../src/game/types';

const cost=STRUCTURES.bed.cost.wood!;
function camp() {
  const s=createInitialGameState('Mandates','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.speed=1;
  s.resources.silver=250;
  s.resources.wood=cost+10;
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  return s;
}
function demand(s:GameState,id='first',amount=175) {
  for (let i=0;i<4;i++) {
    const p=createColonist(39.5,17.5+i,i,'pistol',new Set());
    p.id=id+'-'+i;
    p.faction='raider';
    s.pawns.push(p);
  }
  s.pendingRaidNegotiation={id,leaderName:'Rusk',factionName:'Bloodclaw',factionId:'bloodclaw_pirates',
    demandSilver:amount,raiderCount:4,tacticHint:'Four raiders'};
}
function dorm(s:GameState,beds:number) {
  for (const row of s.tiles) for (const t of row)
    Object.assign(t,{structure:null,zone:'none',blueprint:null,natural:'none',designation:'none',fire:0,terrain:'grass'});
  for (let y=14;y<=17;y++) for (let x=21;x<=25;x++) {
    if (x===21 || x===25 || y===14 || y===17) s.tiles[y][x].structure={type:'wood_wall',hp:90,maxHp:90};
  }
  s.tiles[17][23].structure!.type='door';
  for (let i=0;i<beds;i++) s.tiles[15][22+i].structure={type:'bed',hp:90,maxHp:90};
  for (const [i,p] of s.pawns.entries()) {
    p.x=22.5+i;p.y=18.5;p.roles.builder=true;
    if(p.priorities)p.priorities.builder=1;
  }
  markGridDirty(s);
}
function offer(s:GameState,index=0) {
  return evaluateReciprocityForPawn(s,s.pawns[index].id,s.pawns[2].id,'rescue-'+index)!;
}
export function runMandateTests() {
  let assertions=0;
  const check=(ok:unknown,label:string)=>{if(!ok)throw Error(label);assertions++;};
  const reload=(s:GameState)=>{
    try {
      check(saveGame(s).ok,'Cannot save the mandate fixture');
      const loaded=loadSaveSlot(s.colonyId!)!;
      check(loaded && !handsFreeActive(loaded) && !tributeAvailable(loaded),'Cold load granted authority');
      return loaded;
    } finally {deleteSaveSlot(s.colonyId!);}
  };
  const saved=Math.random;
  let seed=91428;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  try {
    {
      const s=camp();
      startHandsFree(s,{tribute:true});
      demand(s);
      stepOffers(s);stepOffers(s);
      check(s.resources.silver===75 && !s.pendingRaidNegotiation && !tributeAvailable(s),
        'At the exact cost/floor, did not charge exactly once');
      check(s.pawns.filter(p=>p.faction==='raider' && p.fleeing && p.job.label==='Leaving with tribute').length===4,
        'Paid raiders did not start withdrawal');
      check(s.living?.tributeReceipt?.amount===175 && s.living.tributeReceipt.balance===75 &&
        s.eventHistory?.filter(e=>e.id==='first-payment').length===1,'Missing or duplicate receipt');
      demand(s,'second',50);s.resources.silver=300;
      startHandsFree(s,{tribute:true});stepOffers(s);
      check(s.resources.silver===300 && !tributeAvailable(s),'Reopening the active session replenished one-use authority');
      const copy=reload(s);
      check(copy.living?.tributeReceipt?.demand==='first','Lost transaction receipt');
      startHandsFree(copy,{tribute:true});stepOffers(copy);
      check(copy.resources.silver===300 && !!copy.pendingRaidNegotiation,'Reauthorization retroactively paid a demand');
    }
    {
      const s=camp();startHandsFree(s,{tribute:true});
      const copy=reload(s);
      startHandsFree(copy);demand(copy);stepOffers(copy);
      check(copy.resources.silver===250,'Unused authorization leaked to a new session');
    }
    const blocked: [string,(s:GameState)=>void][]=[
      ['revoked',s=>revokeTribute(s)],
      ['takeover',s=>endHandsFree(s)],
      ['expired',s=>{s.eventWait={demand:{id:'first',until:s.gameTime}};}],
      ['low balance',s=>{s.resources.silver=249;}],
      ['unavailable funds',s=>{s.resources.silver=NaN;}],
      ['count below threshold',s=>{s.pendingRaidNegotiation!.raiderCount=3;}],
      ['invalid count',s=>{s.pendingRaidNegotiation!.raiderCount=NaN;}],
      ['empty demand ID',s=>{s.pendingRaidNegotiation!.id='';}],
      ['fleeing',s=>{s.pawns[3].fleeing=true;}],
      ['dead',s=>{s.pawns[3].dead=true;}],
      ['downed',s=>{s.pawns[3].downed=true;}],
      ['away',s=>{s.pawns[3].awayOnExpeditionId='gone';}],
    ];
    for(const n of [176,0,-10,1.25,NaN,Infinity])
      blocked.push(['invalid amount '+n,s=>{s.pendingRaidNegotiation!.demandSilver=n;}]);
    for(const [label,change] of blocked) {
      const s=camp();startHandsFree(s,{tribute:true});s.resources.silver=500;demand(s);change(s);
      const amount=s.resources.silver;stepOffers(s);
      check(Object.is(s.resources.silver,amount) && !s.living?.tributeReceipt,'Unapproved payment · '+label);
      if(label==='expired')check(!s.pendingRaidNegotiation && tributeAvailable(s),'Late payment or authority consumed');
    }
    {
      const s=camp();startHandsFree(s);demand(s);stepOffers(s);
      check(!tributeAvailable(s) && s.resources.silver===250 && !!s.pendingRaidNegotiation,'Default policy paid');
      s.gameTime+=9;stepOffers(s);
      check(!s.pendingRaidNegotiation && s.resources.silver===250,'Default timeout charged tribute');
    }
    {
      const s=camp();dorm(s,0);
      const o=offer(s);
      check(o.kind==='build_bed' && pendingFavor(s)?.id===o.id,'Expected live bed proposal');
      dorm(s,3);
      check(bedOfferState(s,o)==='fulfilled' && !pendingFavor(s) && !eventInbox(s).some(e=>e.id===o.id),
        'Stale bed still actionable');
      check(!respondToReciprocityOffer(s,o.id,'accept') && o.status==='completed' &&
        s.resources.wood===cost+10 && !getColonyIndex(s).blueprintBeds,'Payment for a fourth bed');
      reviewBedOffers(s);
      check(s.eventHistory?.filter(e=>e.id===o.id+'-covered').length===1,'Repeated or missing acknowledgement');
      const cold=reload(s);
      check(!respondToReciprocityOffer(cold,o.id,'accept') && cold.resources.wood===cost+10,
        'Reload revived a fulfilled offer');
    }
    {
      const s=camp();dorm(s,2);s.resources.wood=cost*3+10;
      const a=offer(s),b=offer(s,1);
      check(respondToReciprocityOffer(s,a.id,'accept') && !respondToReciprocityOffer(s,a.id,'accept'),
        'Double click paid twice');
      check(bedOfferState(s,b)==='committed' && !respondToReciprocityOffer(s,b.id,'accept') &&
        s.resources.wood===cost*2+10 && getColonyIndex(s).blueprintBeds===1,'Second proposal bought the same capacity');
    }
    {
      const s=camp();dorm(s,2);const o=offer(s);
      s.resources.wood--;
      check(!respondToReciprocityOffer(s,o.id,'accept') && s.resources.wood===cost+9,'Spent reserved wood');
      s.resources.wood++;s.autonomy!.policy.reserve=11;
      check(bedOfferState(s,o)==='reserved' && !respondToReciprocityOffer(s,o.id,'accept'),'Reserve change ignored');
      s.autonomy!.policy.reserve=10;
      for(const p of [s.pawns[0],s.pawns[2]]) {
        p.awayOnExpeditionId='away';
        check(bedOfferState(s,o)==='unavailable' && !respondToReciprocityOffer(s,o.id,'accept'),'Off-map bed order');
        delete p.awayOnExpeditionId;
      }
      s.pawns[0].drafted=true;
      check(!respondToReciprocityOffer(s,o.id,'accept'),'Drafted helper commandeered');
      s.pawns[0].drafted=false;
      check(respondToReciprocityOffer(s,o.id,'accept') && s.resources.wood===10,'Exact protected balance refused');
    }
    {
      const s=camp();dorm(s,2);const o=offer(s);
      respondToReciprocityOffer(s,o.id,'defer');
      const cold=reload(s);
      cold.pawns.find(p=>p.id===o.beneficiaryId)!.dead=true;
      check(!respondToReciprocityOffer(cold,o.id,'accept') && cold.resources.wood===cost+10 &&
        cold.reciprocityOffers?.find(r=>r.id===o.id)?.status==='expired','Deferred offer survived beneficiary death');
    }
    return {assertions,detail:'One-use tribute, exact reserve, revocation, expiry, reload, competing beds and stale approvals'};
  } finally { Math.random=saved; }
}
