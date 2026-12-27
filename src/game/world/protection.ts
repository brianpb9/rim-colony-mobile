import type { GameState, Pawn } from '../types';
import { SECONDS_PER_DAY } from '../constants';
import { availableForAssignment, hasArrived } from '../character/journey';
import { addThought, hasLineOfSight } from '../engine';
import { addPawnMemory, setSpeechBubble } from '../social/social';
import { canConverse } from '../social/bonds';
import { handsFreeActive, emitLiving } from '../ai/living';
import { spendMarkedPay } from './lastPay';
import { announce } from './campNews';

const day=SECONDS_PER_DAY;
type Outcome='gift'|'paid'|'exposed'|'cancelled'|'default'|'lost'|'worked'|'ransom';
export interface Debt {
  id:number; lender:string; worker:string; sum:number; fee:0|1; opened:number; due:number;
  trade:number; work:number; rescued:number; decision?:string;
  runner?:string; warned?:boolean; cut?:number; outcome?:Outcome; ended?:number; text:string;
}
interface Vigil {
  speaker:string; lost:string; began:number; work:number; member?:string; scar?:boolean;
}
export interface Protection {
  version:1; serial:number; next:number; hour:number; cases:Debt[];
  vigil?:Vigil; remembered:string[];
}
const here=(s:GameState,id?:string)=>s.pawns.find(p=>p.id===id&&!p.dead&&p.faction==='colony');
const account=(s:GameState,p:Pawn)=>s.economy?.accounts.find(a=>a.id===p.id);
const trust=(s:GameState,p:Pawn,q:Pawn)=>s.relationships?.[p.id]?.[q.id]?.opinion??0;
const close=(s:GameState,p:Pawn,q:Pawn)=>p.owedLifeTo===q.id||p.familyIds?.includes(q.id)||
  q.familyIds?.includes(p.id)||['spouse','lover'].includes(s.relationships?.[p.id]?.[q.id]?.status??'');
const works=(p:Pawn)=>(p.lifeStats?.patientsTended??0)+(p.lifeStats?.alliesRescued??0);
const labor=(p:Pawn)=>(p.lifeStats?.tilesMined??0)+(p.lifeStats?.structuresBuilt??0)+
  (p.lifeStats?.mealsCooked??0)+(p.lifeStats?.cropsHarvested??0)+Math.floor((p.lifeStats?.researchPoints??0)/5);
function safe(s:GameState){
  return !s.defense&&!s.pendingRaidNegotiation&&!s.pawns.some(p=>!p.dead&&!p.awayOnExpeditionId&&
    (p.faction==='colony'?(p.bleeding>0||p.downed):(['animal','raider'].includes(p.faction)&&!p.downed&&!p.fleeing)));
}
function fit(s:GameState,p:Pawn){
  return availableForAssignment(s,p)&&hasArrived(s,p)&&!p.isYouth&&(p.age??18)>=18&&!p.drafted&&
    !p.mentalBreakType&&!(p.mentalBreakUntil>s.gameTime)&&!p.bleeding&&
    !['sleep','tend','rescue','attack','firefight','bury'].includes(p.job.type)&&p.food>18&&p.rest>14;
}
function met(s:GameState,p:Pawn,q:Pawn){
  return canConverse(p,q)&&hasLineOfSight(s,p.x,p.y,q.x,q.y);
}
function move(s:GameState,p:Pawn,q:Pawn,n:number){
  const a=account(s,p),b=account(s,q);
  if(!a||!b||a===b||!Number.isSafeInteger(n)||n<1||a.silver<n||!Number.isSafeInteger(b.silver+n))return false;
  spendMarkedPay(s,p.id,n);
  a.silver-=n;b.silver+=n;return true;
}
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export function pactBook(s:GameState){
  const b=s.protection,v=b?.vigil;
  if(!b||b.version!==1||!Number.isSafeInteger(b.serial)||b.serial<0||!finite(b.next)||!finite(b.hour)||
    !Array.isArray(b.cases)||b.cases.length>10||!Array.isArray(b.remembered)||b.remembered.length>32||
    !b.remembered.every(x=>typeof x==='string')||
    (v&&(!finite(v.began)||!finite(v.work)||typeof v.speaker!=='string'||typeof v.lost!=='string'))||
    !b.cases.every((x,i)=>x&&x.id===b.serial-i&&typeof x.lender==='string'&&typeof x.worker==='string'&&
      x.lender!==x.worker&&[1,2,3].includes(x.sum)&&[0,1].includes(x.fee)&&
      (!x.runner||(typeof x.runner==='string'&&x.runner!==x.worker&&x.runner!==x.lender))&&
      [x.opened,x.due,x.work,x.rescued,x.trade].every(finite)&&x.due>=x.opened&&typeof x.text==='string'&&
      (!i||!!x.outcome)))return;
  return b;
}
export function pendingDebt(s:GameState){
  const d=pactBook(s)?.cases[0];
  if(d&&!d.outcome&&here(s,d.lender)&&here(s,d.worker))return d;
}
function say(s:GameState,x:Debt,p:Pawn,q:Pawn|undefined,title:string,text:string){
  const plan='ring-'+x.id;
  x.text=text;
  announce(s,{actor:p,other:q,category:'ring',title,text,plan});
  setSpeechBubble(p,x.fee?'!':'↔',s.gameTime,3.5,title);
  const first=!x.outcome&&!x.runner&&!x.warned;
  const id=emitLiving(s,{kind:first?'decision':x.outcome?'effect':'fact',plan,actor:p.id,other:q?.id,
    action:'privateDebt',text,x:p.x,y:p.y,...(first?{choice:title,why:'The stall turned a worker away.',
    alternative:'Leave the purse alone.'}:x.outcome?{decision:x.decision,before:'Outstanding',after:x.outcome}:{})});
  if(first&&id)x.decision=id;
}
function finish(s:GameState,b:Protection,x:Debt,why:Outcome,actor:Pawn,other:Pawn|undefined,text:string){
  x.outcome=why;x.ended=s.gameTime;
  const worker=here(s,x.worker);
  if(worker&&x.warned)worker.thoughts=worker.thoughts.filter(t=>t.id!=='private_pressure');
  b.next=s.gameTime+(why==='lost'?day:day*1.5);
  say(s,x,actor,other,({gift:'A debt forgiven',paid:'Paid in full',exposed:'A collector turns',cancelled:'Debt struck out',
    default:'An unpaid debt',lost:'Claim lost',worked:'A shift for a debt',ransom:'Protection money'})[why],text);
}
function memory(s:GameState,x:Debt,p:Pawn,q:Pawn,delta:number,text:string){
  addPawnMemory(s,p,{kind:delta<0?'betrayal':'reciprocity',eventId:'ring-'+x.id,otherId:q.id,
    otherName:q.name,summary:text,opinionDelta:delta,moodDelta:delta<0?-3:3});
}
function offer(s:GameState,b:Protection,crew:Pawn[]){
  const market=s.economy?.independent;
  if(!market||market.mode==='off'||b.next>s.gameTime)return;
  const desperate=crew.filter(p=>{
    const a=account(s,p);
    return a&&a.short>=1&&a.missedPrice&&a.silver<a.missedPrice;
  }).sort((p,q)=>account(s,q)!.short-account(s,p)!.short||p.mood-q.mood);
  for(const worker of desperate){
    const a=account(s,worker)!;
    const sum=Math.min(3,a.missedPrice!-a.silver);
    const lender=crew.filter(p=>p!==worker&&met(s,p,worker)&&(account(s,p)?.silver??0)>=sum&&
      !b.cases.some(x=>x.worker===worker.id&&x.lender===p.id&&s.gameTime-x.opened<day*4))
      .sort((p,q)=>trust(s,worker,q)-trust(s,worker,p)||account(s,q)!.silver-account(s,p)!.silver)[0];
    if(!lender)continue;
    const smuggler=['ex_pirate','smuggler_contact'].includes(lender.secretTrait?.id??'');
    const exploited=smuggler||lender.trait==='Abrasive'||trust(s,lender,worker)<0||
      (market.black>0&&a.short>=2)||(a.short>=2&&trust(s,lender,worker)<10);
    if(a.short<2&&!exploited&&trust(s,lender,worker)<15&&lender.trait!=='Kind'&&!close(s,lender,worker))continue;
    if(!move(s,lender,worker,sum))continue;
    const fond=close(s,lender,worker)||trust(s,lender,worker)>=35||lender.trait==='Kind';
    const fee=market.mode==='open'&&!fond&&exploited&&!keepsVigil(s,lender.id);
    const x:Debt={id:++b.serial,lender:lender.id,worker:worker.id,sum,fee:fee?1:0,opened:s.gameTime,
      trade:a.earned,work:labor(worker),rescued:works(worker),due:s.gameTime+day*1.5,text:''};
    b.cases.unshift(x);b.cases.length=Math.min(b.cases.length,10);
    say(s,x,lender,worker,fee?'A loan with strings':'A private loan',
      lender.name+' lent '+worker.name+' '+sum+' silver after a missed drink. '+(fee?'One extra due.':'A shift can repay it.'));
    return;
  }
}
function collect(s:GameState,b:Protection,x:Debt,crew:Pawn[]){
  const p=here(s,x.lender),q=here(s,x.worker);
  if(!p||!q){
    const survivor=p??q??crew[0];
    if(survivor)finish(s,b,x,'lost',survivor,undefined,'The private claim died with its owner. No money moved.');
    return;
  }
  const a=account(s,q);
  if(!a)return;
  const elapsed=s.gameTime-x.opened;
  if(elapsed<day/6)return;
  const meet=crew.includes(p)&&crew.includes(q)&&met(s,p,q);
  if(meet&&(p.owedLifeTo===q.id||works(q)>x.rescued||close(s,p,q))){
    const msg=p.name+' waived '+q.name+'’s debt for '+(works(q)>x.rescued?'care given.':'a personal bond.');
    memory(s,x,q,p,8,msg);finish(s,b,x,'gift',p,q,msg);return;
  }
  const low=a.silver<x.sum+x.fee;
  const runner=here(s,x.runner);
  if(x.fee&&!x.runner&&low&&crew.includes(p)&&s.economy?.independent?.mode==='open'){
    // No third party knows the terms until approached by the lender.
    const ally=crew.filter(c=>c!==p&&c!==q&&!keepsVigil(s,c.id)&&met(s,c,p)&&trust(s,c,p)>-15)
      .sort((a,b)=>trust(s,b,p)-trust(s,a,p))[0];
    if(ally){
      x.runner=ally.id;
      say(s,x,p,ally,'A collector recruited',p.name+' offered '+ally.name+' the extra silver to collect from '+q.name+'.');
      return;
    }
  }
  const proxy=runner&&crew.includes(runner)&&crew.includes(q)&&met(s,runner,q);
  if(proxy&&runner&&(keepsVigil(s,runner.id)||close(s,runner,q)||runner.trait==='Kind'||trust(s,runner,q)>trust(s,runner,p)+4||
      s.beliefs?.movement?.members.includes(q.id)&&s.beliefs.movement.members.includes(runner.id))){
    const msg=runner.name+' warned '+q.name+' instead. The debt collapsed. Trust in '+p.name+' −10.';
    memory(s,x,q,p,-10,msg);memory(s,x,q,runner,7,msg);
    finish(s,b,x,'exposed',runner,q,msg);return;
  }
  if((meet||proxy)&&!low&&(a.earned>x.trade||s.gameTime>=x.due||a.lastAid===s.day)){
    const cut=proxy&&runner&&account(s,runner)&&x.fee?1:0;
    if(!move(s,q,p,x.sum+x.fee))return;
    if(cut&&runner&&move(s,p,runner,1))x.cut=1;
    const msg=q.name+' repaid '+p.name+' '+(x.sum+x.fee)+' silver.'+(x.cut?' '+runner!.name+' kept 1.':'');
    memory(s,x,q,p,x.fee?-9:5,msg);
    if(x.cut&&runner)memory(s,x,q,runner,-6,msg);
    finish(s,b,x,x.fee?'ransom':'paid',q,p,msg);return;
  }
  if(meet&&!x.fee&&labor(q)>=x.work+3){
    const msg=p.name+' accepted a shift from '+q.name+' instead of silver.';
    memory(s,x,p,q,6,msg);finish(s,b,x,'worked',q,p,msg);return;
  }
  if(s.gameTime>=x.due+day){
    const msg=q.name+' missed the deadline. '+p.name+' wrote off '+x.sum+' silver. Trust −8.';
    memory(s,x,p,q,-8,msg);finish(s,b,x,'default',p,q,msg);
  }else if(x.fee&&!x.warned&&s.gameTime>=x.due&&(meet||proxy)){
    x.warned=true;
    const actor=proxy&&runner?runner:p;
    say(s,x,actor,q,'Under pressure',actor.name+' threatened '+q.name+'. Optional work slowed until the claim ends.');
    addThought(q,'private_pressure','Threatened over a loan',-4,day,s.gameTime);
  }
}
export function strikeDebt(s:GameState,id:number):boolean{
  const x=pendingDebt(s),b=s.protection;
  if(!x||x.id!==id||!b||s.gameOver||s.victory)return false;
  const p=here(s,x.lender)!,q=here(s,x.worker)!;
  const msg=q.name+' kept the loan after the council intervened. '+p.name+' lost trust in '+q.name+'.';
  memory(s,x,p,q,-5,msg);q.thoughts=q.thoughts.filter(t=>t.id!=='private_pressure');
  finish(s,b,x,'cancelled',q,p,msg);return true;
}
export function privateWorkRate(s:GameState,p:Pawn){
  const x=s.protection?.cases?.[0];
  if(!x?.warned||x.worker!==p.id||x.outcome||!handsFreeActive(s)||!pendingDebt(s))return 1;
  const j=p.job;
  const optional=(j.type==='mine'&&j.shiftPlan)||(j.type==='tailor'&&j.tailoring?.automatic)||
    (j.type==='research'&&s.research.study?.decision&&s.research.activeTech!=='medicine_craft');
  return optional ? 0.9 : 1;
}
// A personal pledge after actually carrying someone to a grave. The observer
// can see it immediately. The pledge reaches a second mourner only by contact.
export function keepsVigil(s:GameState,id:string){
  const v=s.protection?.vigil;
  return !!v&&s.gameTime>=v.began&&s.gameTime-v.began<day*3&&(v.speaker===id||(!v.scar&&v.member===id));
}
function prayer(s:GameState,lost:string,p:Pawn,title:string,text:string,q?:Pawn){
  const plan='oath-'+lost;
  setSpeechBubble(p,'✧',s.gameTime,4,title);
  announce(s,{actor:p,other:q,category:'belief',title,text,plan});
  emitLiving(s,{kind:'fact',plan,actor:p.id,other:q?.id,action:'oath',text,x:p.x,y:p.y});
}
export function vowAtBurial(s:GameState,p:Pawn,dead:Pawn){
  if(!dead.dead||!dead.buried||p.dead||p.isYouth||!p.memories?.some(m=>
    m.kind==='witnessed_death'&&m.otherId===dead.id&&m.expiresAt>s.gameTime))return;
  const b=pactBook(s);
  if(!b||b.vigil||b.remembered.includes(dead.id))return;
  const faith=s.beliefs?.people[p.id]?.creed==='lantern';
  if(!faith&&!close(s,p,dead)&&trust(s,p,dead)<12&&!p.scars?.length&&!p.mourning)return;
  b.remembered.unshift(dead.id);b.remembered.length=Math.min(32,b.remembered.length);
  b.vigil={speaker:p.id,lost:dead.id,began:s.gameTime,work:works(p)};
  prayer(s,dead.id,p,'The ash oath',p.name+' swore at '+dead.name+'’s grave to refuse smugglers and collection work for three days.');
}
function mourn(s:GameState,b:Protection,crew:Pawn[]){
  const v=b.vigil;
  if(!v)return;
  const p=here(s,v.speaker),q=here(s,v.member);
  if(!p){delete b.vigil;return;}
  const deceased=s.pawns.find(c=>c.id===v.lost&&c.dead);
  if(!deceased){delete b.vigil;return;}
  const helped=works(p)>v.work,service=s.beliefs?.practice;
  if(helped||service?.kind==='vigil'&&service.start>=v.began&&service.attendance.includes(p.id)){
    addThought(p,'mourn_release','Honored a promise to the dead',5,day,s.gameTime);
    prayer(s,v.lost,p,'Grief eased',p.name+' found peace '+(helped?'by caring for the living.':'at a public vigil.')+' The oath ended.',q);
    delete b.vigil;return;
  }
  if(s.gameTime-v.began>=day*3){
    if(q&&v.scar){
      const text=p.name+' still resents '+q.name+' for refusing the oath. Trust −6.';
      addPawnMemory(s,p,{kind:'broken_promise',eventId:'oath-end-'+v.lost,otherId:q.id,otherName:q.name,
        moodDelta:-2,opinionDelta:-6,summary:text});
      prayer(s,v.lost,p,'A lasting grudge',text,q);
    }else prayer(s,v.lost,p,'Mourning ends',p.name+' put away the ashes. The boycott ended.',q);
    delete b.vigil;return;
  }
  if(v.member||!crew.includes(p))return;
  const ally=crew.find(c=>c!==p&&met(s,p,c)&&c.memories?.some(m=>m.kind==='witnessed_death'&&m.otherId===v.lost));
  if(!ally)return;
  v.member=ally.id;
  if(s.beliefs?.people[ally.id]?.creed==='lantern'||close(s,ally,deceased)||trust(s,ally,p)>=20){
    prayer(s,v.lost,ally,'A second oath',ally.name+' joined '+p.name+'’s boycott to honor '+deceased.name+'.',p);
    addThought(ally,'mourn_join','We share the same loss',3,day,s.gameTime);
  }else{
    v.scar=true;
    prayer(s,v.lost,ally,'A mourner refuses',ally.name+' refused '+p.name+'’s oath. Care or a public vigil could prevent a grudge.',p);
    addThought(p,'mourn_refusal','They would not honor the dead',-3,day,s.gameTime);
  }
}
export function stepProtection(s:GameState){
  if(s.gameOver||s.victory)return;
  const hour=(s.day-1)*24+Math.floor(s.hour);
  if(hour===s.protection?.hour||!s.economy||!safe(s))return;
  const b:Protection=s.protection=pactBook(s)??{serial:0,cases:[],remembered:[],hour,next:0,version:1};
  b.hour=hour;
  const crew=s.pawns.filter(p=>fit(s,p));
  mourn(s,b,crew);
  const x=b.cases[0];
  if(x&&!x.outcome)collect(s,b,x,crew);
  else offer(s,b,crew);
}
