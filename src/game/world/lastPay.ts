import { announce } from './campNews';
import { availableForAssignment, hasArrived } from '../character/journey';
import type { GameState, Pawn } from '../types';
import { addAlert, hasLineOfSight } from '../engine';
import { addPawnMemory, setSpeechBubble } from '../social/social';
import { canConverse } from '../social/bonds';
import { emitLiving } from '../ai/living';
import type { FrontierLedger } from './economy';

type Stage='sealed'|'carried'|'hidden'|'reported'|'delivered'|'closed';
export interface LastPay {
  amount:number; state:Stage; heir:string; basis:string;
  porter?:string; witness?:string; text:string; left:number; decision?:string;
}
const resident=(s:GameState,id?:string)=>s.pawns.find(p=>p.id===id && !p.dead && p.faction==='colony');
const wallet=(s:GameState,id:string)=>s.economy?.accounts.find(a=>a.id===id);
const opinion=(s:GameState,p:Pawn,q:Pawn)=>s.relationships?.[p.id]?.[q.id]?.opinion??0;
const awake=(s:GameState,p:Pawn)=>availableForAssignment(s,p)&&hasArrived(s,p)&&!p.drafted&&!p.bleeding&&
  !p.mentalBreakType&&p.job.type!=='sleep'&&p.mentalBreakUntil<=s.gameTime;
const nearby=(s:GameState,p:Pawn,q:Pawn)=>awake(s,p)&&awake(s,q)&&canConverse(p,q)&&
  hasLineOfSight(s,p.x,p.y,q.x,q.y);
function valid(body:Pawn):LastPay|undefined {
  const x=body.lastPay;
  if(!body.dead||body.faction!=='colony'||!x||!Number.isSafeInteger(x.amount)||x.amount<1||
    !Number.isSafeInteger(x.left)||x.left<0||x.left>x.amount||typeof x.heir!=='string'||
    typeof x.basis!=='string'||typeof x.text!=='string'||
    !['sealed','carried','hidden','reported','delivered','closed'].includes(x.state))return;
  return x;
}
function beneficiary(s:GameState,body:Pawn) {
  const crew=s.pawns.filter(p=>!p.dead&&p.faction==='colony'&&p!==body);
  const family=(p:Pawn)=>body.familyIds?.includes(p.id)||p.familyIds?.includes(body.id)||
    s.relationships?.[body.id]?.[p.id]?.status==='spouse';
  const rank=(p:Pawn)=>body.owedLifeTo===p.id?3:family(p)?2:opinion(s,body,p)>0?1:0;
  const heir=crew.sort((a,b)=>rank(b)-rank(a)||opinion(s,body,b)-opinion(s,body,a)||
    (wallet(s,a.id)?.silver??0)-(wallet(s,b.id)?.silver??0)||a.id.localeCompare(b.id))[0];
  if(heir)return {heir:heir.id,basis:['camp relief','trust','family','a life debt'][rank(heir)]};
}
// Transfer a real balance out of payroll exactly once, before the account
// disappears. Legacy graves and empty purses do not generate an inheritance.
export function sealPay(s:GameState,e:FrontierLedger,body:Pawn) {
  if(body.faction!=='colony'||!body.dead||body.lastPay)return;
  const a=e.accounts.find(a=>a.id===body.id);
  if(!a||!Number.isSafeInteger(a.silver)||a.silver<=0)return;
  const bequest=beneficiary(s,body);
  if(!bequest)return;
  body.lastPay={...bequest,state:'sealed',amount:a.silver,left:0,text:'Sealed until burial.'};
  a.silver=0;
}
function tell(s:GameState,body:Pawn,x:LastPay,actor:Pawn,text:string,decision=false){
  x.text=text;
  announce(s,{actor,other:s.pawns.find(p=>p.id===x.heir),category:'inheritance',title:body.name+'’s last pay',text,plan:'last-pay-'+body.id});
  addAlert(s,body.name+'’s last pay',text+' · Society → Households','info',actor.x,actor.y);
  const id=emitLiving(s,{kind:decision?'decision':'effect',actor:actor.id,other:x.heir,
    plan:'last-pay-'+body.id,action:'lastPay',text,x:actor.x,y:actor.y,
    ...(decision?{choice:x.state,why:x.basis,alternative:x.state==='hidden'?'Deliver the purse':'Leave it sealed'}:
      {decision:x.decision,before:'Unsettled',after:x.state})});
  if(decision && id)x.decision=id;
}
function receive(s:GameState,body:Pawn,x:LastPay,p:Pawn,q:Pawn){
  const a=wallet(s,q.id);
  if(!a||!Number.isSafeInteger(a.silver+x.amount))return;
  a.silver+=x.amount;
  x.state='delivered';
  const direct=p.id===q.id;
  const text=direct?q.name+' inherited '+x.amount+' silver at the grave.':
    p.name+' brought '+body.name+'’s '+x.amount+' silver to '+q.name+'.';
  addPawnMemory(s,q,{kind:'kept_promise',eventId:'last-pay-'+body.id,otherId:direct?body.id:p.id,
    otherName:direct?body.name:p.name,moodDelta:3,opinionDelta:direct?0:8,summary:text});
  setSpeechBubble(q,'✉',s.gameTime,4,'Last pay');
  tell(s,body,x,q,text);
}
// Only the actual bearer handles the purse. Witnesses see the act from the
// burial site. No telepathic reputation loss for the beneficiary.
export function collectPay(s:GameState,body:Pawn,p:Pawn){
  if(!s.economy||!body.buried||!body.dead||!awake(s,p))return;
  // If a courier died, the next bearer picks up the original sealed
  // envelopes separately, even if this body had no personal wages.
  for(const previous of s.pawns){
    const open=valid(previous);
    if(open?.state!=='carried'||open.porter!==body.id)continue;
    open.porter=p.id;
    if(!resident(s,open.heir))Object.assign(open,beneficiary(s,previous));
    const next=resident(s,open.heir);
    if(next===p)receive(s,previous,open,p,p);
    else if(next)open.text=p.name+' recovered the sealed pay for '+next.name+'.';
  }
  sealPay(s,s.economy,body);
  const x=valid(body);
  if(!x||x.state!=='sealed')return;
  if(!resident(s,x.heir))Object.assign(x,beneficiary(s,body));
  const q=resident(s,x.heir),a=wallet(s,p.id);
  if(!q)return;
  x.porter=p.id;
  x.state='carried';
  if(q===p){receive(s,body,x,p,q);return;}
  // A fresh betrayal can turn the burial into revenge. Only the bearer's
  // own memories count, never the heir's distant purse or a private letter.
  const recent=p.memories?.filter(m=>m.expiresAt>s.gameTime&&m.opinionDelta<0)??[];
  const betrayed=recent.some(m=>m.kind==='betrayal'&&m.otherId===body.id);
  const implicated=recent.some(m=>m.otherId===q.id&&m.opinionDelta<=-5);
  const status=s.relationships?.[p.id]?.[q.id]?.status;
  const protectedHeir=p.owedLifeTo===q.id||p.familyIds?.includes(q.id)||q.familyIds?.includes(p.id)||
    ['friend','lover','spouse'].includes(status??'');
  const revenge=betrayed&&implicated&&opinion(s,p,q)<30&&p.owedLifeTo!==body.id&&p.trait!=='Kind';
  const excluded=a&&a.short>=2&&a.silver<(s.economy.price||a.missedPrice||1)&&opinion(s,p,q)<0;
  if(a&&(excluded||revenge)&&!protectedHeir&&
      Number.isSafeInteger(a.silver+x.amount)){
    a.silver+=x.amount;
    x.left=x.amount;
    x.state='hidden';
    const w=s.pawns.filter(c=>c!==p&&awake(s,c)&&Math.hypot(c.x-p.x,c.y-p.y)<=5&&
      hasLineOfSight(s,c.x,c.y,p.x,p.y)).sort((a,b)=>Number(b===q)-Number(a===q)||
        Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
    x.witness=w?.id;
    tell(s,body,x,p,p.name+' pocketed '+x.amount+' silver '+(revenge?
      'after '+body.name+'’s betrayal and a rift with '+q.name+'. ':'after being priced out. ')+
      (w?w.name+' saw it.':'Nobody saw.'),true);
    if(w===q)report(s,body,x,p,q,q);
  }else{
    tell(s,body,x,p,p.name+' is carrying '+x.amount+' silver for '+q.name+' ('+x.basis+').',true);
  }
}
function report(s:GameState,body:Pawn,x:LastPay,p:Pawn,q:Pawn,w:Pawn) {
  x.state='reported';
  const text=(w===q?q.name+' caught ':w.name+' told '+q.name+' about ')+p.name+
    ' taking '+body.name+'’s pay. Trust −15.';
  addPawnMemory(s,q,{kind:'betrayal',eventId:'seen-pay-'+body.id,otherId:p.id,otherName:p.name,
    moodDelta:-4,opinionDelta:-15,summary:text});
  setSpeechBubble(q,'!',s.gameTime,4,'My inheritance!');
  tell(s,body,x,q,text);
}
// Track the unspent part only. Later wages are never clawed back.
export function spendMarkedPay(s:GameState,id:string,cost:number){
  for(const body of s.pawns){
    if(!cost)return;
    const x=valid(body);
    if(!x||x.porter!==id||!['hidden','reported'].includes(x.state))continue;
    const spent=Math.min(cost,x.left);
    x.left-=spent;
    cost-=spent;
  }
}
export function stepPay(s:GameState){
  if(s.gameOver||s.victory||!s.economy)return;
  for(const body of s.pawns){
    const x=valid(body);
    if(!x||x.state==='closed'||x.state==='delivered')continue;
    let q=resident(s,x.heir);
    const p=resident(s,x.porter);
    if(x.state==='carried'||x.state==='sealed'){
      if(!q){
        Object.assign(x,beneficiary(s,body));
        q=resident(s,x.heir);
        if(q)x.text='The original heir died. '+q.name+' is next in line.';
      }
      if(!q||x.state==='sealed')continue;
      if(!p)continue;
      if(s.defense||s.pendingRaidNegotiation||!awake(s,p))continue;
      if(q===p||nearby(s,p,q))receive(s,body,x,p,q);
      continue;
    }
    if(!q||!p){x.state='closed';x.left=0;x.text='A party died. The claim lapsed.';continue;}
    const w=resident(s,x.witness);
    if(x.state==='hidden'&&w&&!s.defense&&!s.pendingRaidNegotiation&&nearby(s,q,w))
      report(s,body,x,p,q,w);
    else if(x.state==='hidden'&&p.owedLifeTo===q.id&&!s.defense&&!s.pendingRaidNegotiation&&nearby(s,p,q)){
      // A future rescue can bring an unwitnessed theft to light. The heir
      // still has to hear the confession and can recover only unspent money.
      x.state='reported';
      const text='After '+q.name+' saved their life, '+p.name+' confessed to taking '+body.name+'’s pay. Trust −8.';
      addPawnMemory(s,q,{kind:'betrayal',eventId:'seen-pay-'+body.id,otherId:p.id,otherName:p.name,
        moodDelta:-2,opinionDelta:-8,summary:text});
      tell(s,body,x,p,text);
    }
  }
}
function available(s:GameState,x:LastPay){
  return Math.min(x.left,wallet(s,x.porter??'')?.silver??0);
}
export function payCases(s:GameState) {
  return s.pawns.flatMap(body=>{
    const x=valid(body);
    if(!x)return [];
    const q=s.pawns.find(c=>c.id===x.heir);
    return [{id:body.id,title:body.name+' → '+(q?.name??'Unknown')+' · '+x.basis,
      text:x.text,amount:x.amount,recoverable:x.state==='reported'?available(s,x):0,state:x.state}];
  }).reverse().sort((a,b)=>Number(b.state==='reported')-Number(a.state==='reported'));
}
export function settlePay(s:GameState,id:string,choice:'return'|'forgive'){
  if(s.gameOver||s.victory||!['return','forgive'].includes(choice))return false;
  const body=s.pawns.find(c=>c.id===id),x=body&&valid(body);
  if(!body||!x||x.state!=='reported')return false;
  const p=resident(s,x.porter),q=resident(s,x.heir);
  if(!p||!q||p===q)return false;
  const a=wallet(s,p.id),b=wallet(s,q.id);
  if(!a||!b)return false;
  const refund=choice==='return'?available(s,x):0;
  if(choice==='return'&&(!(refund>0)||!Number.isSafeInteger(b.silver+refund)))return false;
  a.silver-=refund;
  b.silver+=refund;
  x.left=0;x.state='closed';
  const text=refund?p.name+' returned '+refund+' of '+x.amount+' silver. Trust +5.':
    q.name+' forgave '+p.name+' and waived the claim. Trust +10.';
  addPawnMemory(s,q,{kind:'reciprocity',eventId:'settle-pay-'+id,otherId:p.id,otherName:p.name,
    moodDelta:2,opinionDelta:refund?5:10,summary:text});
  tell(s,body,x,q,text);
  return true;
}
