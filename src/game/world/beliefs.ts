import { announce } from './campNews';
import { SECONDS_PER_DAY } from '../constants';
import { availableForAssignment, hasArrived, isAtCamp } from '../character/journey';
import { emitLiving, handsFreeActive } from '../ai/living';
import { addAlert, addThought, hasLineOfSight } from '../engine';
import { adjustRelation } from '../social/social';
import type { GameState, Pawn } from '../types';
import { livelihoodOf } from './economy';
import { civicFracture } from './legacyPolitics';

export const creeds = {
  lantern: {name:'Lantern faith', tenet:'The dead guide the living. Tend the sick and remember those we lost.'},
  commons: {name:'Common share', tenet:'No one who works here should go hungry.'},
  free: {name:'Free hands', tenet:'A shift has limits. A leader must keep their word.'},
};
export const causes = {
  care:{name:'Care for the sick', fix:'Stop the bleeding. Tend serious wounds or stock medicine for illness.', creed:'lantern'},
  loss:{name:'Time to mourn', fix:'Offer a vigil, allow time at a grave or hearth, or let grief pass.', creed:'lantern'},
  pay:{name:'A fair share', fix:'Pay for completed work and keep food above 25. Restock the pantry.', creed:'commons'},
  shift:{name:'Shorter shifts', fix:'End overtime. Let tired workers rest above 25.', creed:'free'},
  voice:{name:'A say in camp', fix:'Lift martial law, settle political disputes and give broken promises time to heal.', creed:'free'},
} as const;
type Creed = keyof typeof creeds;
type Cause = keyof typeof causes;
const issues = Object.keys(causes) as Cause[];
const HOUR = SECONDS_PER_DAY/24;
export type Practice = 'vigil'|'forum';
export const practices = {
  vigil:{name:'Lantern vigil',description:'Offer a prayer for the dead. Mourners find comfort. Lantern followers gain extra mood.'},
  forum:{name:'Open forum',description:'Give workers a voice. Eases pay and shift pressure. Secular members gain extra mood.'},
};
export const practicePrice = 8;

interface Conviction {
  creed:Creed;
  pressure:Partial<Record<Cause,number>>;
  reasons:Partial<Record<Cause,string>>;
  comfortUntil?:number;
  influence?:{creed:Creed;from:string;at:number;count:number};
}
interface Movement {
  cause:Cause;
  stage:'petition'|'rebellion';
  started:number;
  members:string[];
  speaker:string;
  clear:number;
  accord?:{until:number;broken?:boolean};
}
export interface BeliefState {
  version:1;
  hour?:number;
  people:Record<string,Conviction>;
  movement?:Movement;
  practice?:{kind:Practice;start:number;until:number;attendance:string[]};
  history:string[];
}
// Optional data from a partial save is never a spending grant or evidence of
// a dispute. UI selectors can be called before the next hourly repair pass.
export function beliefState(s:GameState):BeliefState|undefined {
  const b=s.beliefs;
  if(!b||b.version!==1||!b.people||typeof b.people!=='object'||Array.isArray(b.people)||
      !Array.isArray(b.history)||b.history.some(e=>typeof e!=='string'))return;
  for(const v of Object.values(b.people)){
    if(!v||!Object.hasOwn(creeds,v.creed)||!v.pressure||typeof v.pressure!=='object'||
        !v.reasons||typeof v.reasons!=='object'||Object.values(v.reasons).some(r=>typeof r!=='string')||
        Object.values(v.pressure).some(n=>!Number.isFinite(n)))return;
  }
  const m=b.movement,a=b.practice;
  if(m&&(!Object.hasOwn(causes,m.cause)||!Array.isArray(m.members)||!m.members.every(id=>typeof id==='string')||
    !Number.isFinite(m.started)||!Number.isFinite(m.clear)||!m.members.includes(m.speaker)||
    (m.stage!=='petition'&&m.stage!=='rebellion')||(m.accord&&!Number.isFinite(m.accord.until))))return;
  if(a&&(!Object.hasOwn(practices,a.kind)||!Array.isArray(a.attendance)||
    !a.attendance.every(id=>typeof id==='string')||!Number.isFinite(a.until)))return;
  return b;
}
function beliefs(s:GameState):BeliefState {
  if(!beliefState(s))s.beliefs={version:1,people:{},history:[]};
  return s.beliefs!;
}
const adult=(p:Pawn)=>!p.isYouth&&(p.age==null||p.age>=18);
function roster(s:GameState){
  return s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&isAtCamp(p)&&hasArrived(s,p))
    .sort((a,b)=>a.id.localeCompare(b.id));
}
function participant(s:GameState,p:Pawn) {
  return availableForAssignment(s,p)&&!p.drafted&&!p.mentalBreakType&&!(p.mentalBreakUntil>s.gameTime)&&
    p.bleeding<=0&&p.job.type!=='sleep'&&p.job.type!=='attack'&&p.job.type!=='firefight'&&p.job.type!=='rescue'&&p.job.type!=='tend';
}
function initial(p:Pawn):Conviction {
  const k=p.skills;
  const f=k.medical+(p.trait==='Kind'?4:0), c=Math.max(k.growing,k.cooking)+(p.trait==='Socialite'?3:0);
  const w=Math.max(k.mining,k.construction,k.intellectual)+(p.trait==='Industrious'?3:0);
  return {creed:f>=Math.max(w,c)?'lantern':c>=w?'commons':'free', pressure:{},reasons:{}};
}
function opinion(s:GameState,p:Pawn,id?:string|null){
  return id&&id!==p.id?s.relationships?.[p.id]?.[id]?.opinion??0:0;
}
function note(s:GameState,p:Pawn,text:string,notice=false){
  const b=beliefs(s);
  b.history.unshift('Day '+s.day+' · '+text);
  b.history.length=Math.min(8,b.history.length);
  emitLiving(s,{kind:'fact',actor:p.id,plan:'beliefs',text,x:p.x,y:p.y});
  if(notice||text.includes('settled after'))announce(s,{actor:p,category:'belief',
    title:b.movement?causes[b.movement.cause].name:'Camp voices',text,plan:'belief-'+(b.movement?.started??s.gameTime)});
  if(notice)addAlert(s,'Camp voices',text+' See Society → Beliefs.','warn',p.x,p.y,{actorId:p.id});
}
function mourning(s:GameState,p:Pawn) {
  return (p.mourning?.until??0)>s.gameTime||p.thoughts.some(t=>t.id==='colonist_died'&&t.expiresAt>s.gameTime);
}
function needsCare(s:GameState,p:Pawn) {
  return p.bleeding>0 || (!!p.illness&&s.resources.medicine<1) ||
    (p.hp<p.maxHp*.5&&!p.stabilizedWhileDown&&!p.thoughts.some(t=>t.id==='tended'&&t.expiresAt>s.gameTime));
}
function conditions(s:GameState,p:Pawn,people:Pawn[],v:Conviction) {
  const r:Conviction['reasons']={};
  if(mourning(s,p)&&(v.comfortUntil??0)<=s.gameTime)r.loss='Unsettled grief';
  if(p.food<=25)r.pay='Hungry';
  else if(livelihoodOf(s,p).poor)r.pay=s.resources.meal<1&&s.resources.raw_food<1&&p.food<30?'Empty pantry':'Priced out at the stall';
  if(s.activeEdict==='overtime')r.shift='Overtime';
  else if(p.rest<=25)r.shift='Exhausted';
  if(s.activeEdict==='martial_law')r.voice='Martial law';
  else if((p.promiseBrokenAtDay??-3)>=s.day-1||p.memories?.some(m=>m.kind==='broken_promise'&&
      m.expiresAt>s.gameTime&&m.day>=s.day-1))r.voice='Broken promise';
  else if(civicFracture(s,p.id)>0)r.voice='Political rift';
  // Only the patient or a nearby, awake witness can report an unmet need.
  const patient=needsCare(s,p)?p:p.job.type==='sleep'||p.downed?undefined:
    people.find(q=>Math.hypot(q.x-p.x,q.y-p.y)<=4&&needsCare(s,q)&&hasLineOfSight(s,p.x,p.y,q.x,q.y));
  if(patient)r.care=patient===p?'I need care':patient.name+' needs care';
  return r;
}
function strongest(v:Conviction) {
  return issues.filter(k=>v.pressure[k]).sort((a,b)=>(v.pressure[b]??0)-(v.pressure[a]??0))[0] as Cause|undefined;
}
export function beliefRoster(s:GameState) {
  const b=beliefState(s);
  return roster(s).map(p=>{
    const v=b?.people[p.id]??initial(p);
    const issue=strongest(v);
    return {p,creed:v.creed,issue,pressure:issue?v.pressure[issue]??0:0,reason:issue?v.reasons[issue]:undefined};
  });
}
// A change of conviction takes repeated encounters with the same trusted advocate.
// Snapshot affiliations before the pass so one encounter cannot convert an entire chain.
function listen(s:GameState,p:Pawn,people:Pawn[],v:Conviction,previous:Map<string,Creed>) {
  const issue=strongest(v);
  if(!issue||!v.reasons[issue]||!participant(s,p))return;
  const creed=causes[issue].creed;
  if(v.creed===creed)return;
  const friend=people.find(q=>previous.get(q.id)===creed&&participant(s,q)&&opinion(s,p,q.id)>=25&&
    Math.hypot(q.x-p.x,q.y-p.y)<=2.5&&hasLineOfSight(s,p.x,p.y,q.x,q.y));
  if(!friend)return;
  const last=v.influence;
  if(last&&s.gameTime-last.at<4*HOUR)return;
  const count=last&&last.from===friend.id&&last.creed===creed&&s.gameTime-last.at<2*SECONDS_PER_DAY?last.count+1:1;
  v.influence={creed,from:friend.id,count,at:s.gameTime};
  if(count<3)return;
  v.creed=creed;
  delete v.influence;
  note(s,p,p.name+' adopted '+creeds[creed].name+' after talking with '+friend.name+' about '+causes[issue].name.toLowerCase()+'.');
}
export function willingToAttend(s:GameState,p:Pawn,kind:Practice) {
  const creed=(beliefState(s)?.people[p.id]??initial(p)).creed;
  return kind==='vigil'?creed==='lantern'||mourning(s,p):
    creed!=='lantern'||p.rest<=25||p.food<=25||s.activeEdict==='overtime'||livelihoodOf(s,p).poor;
}
export function sponsorPractice(s:GameState,kind:Practice) {
  if(s.victory||s.gameOver||!Object.hasOwn(practices,kind)||!(s.resources.silver>=practicePrice)||
      (beliefState(s)?.practice?.until??0)>s.gameTime||!roster(s).some(p=>willingToAttend(s,p,kind)))return false;
  const b=beliefs(s);
  s.resources.silver-=practicePrice;
  b.practice={kind,start:s.gameTime,until:s.gameTime+SECONDS_PER_DAY,attendance:[]};
  return true;
}
function observe(s:GameState,p:Pawn,v:Conviction) {
  const a=s.beliefs?.practice;
  // A real visit after a loss can comfort mourners without player sponsorship.
  // Existing grief and work penalties remain, including during a vigil.
  if(v.reasons.loss&&participant(s,p)&&!p.path.length&&
    (p.job.type==='visit_grave'||p.job.type==='hearth')&&!(a?.kind==='vigil'&&a.until>s.gameTime)){
    v.comfortUntil=s.gameTime+(v.creed==='lantern'?24:12)*HOUR;
    const place=p.job.type==='visit_grave'?'the grave':'the hearth';
    note(s,p,p.name+(v.creed==='lantern'?' said a prayer at ':' took time to remember the dead at ')+place+'.');
  }
  if(!a||a.until<=s.gameTime||a.attendance.includes(p.id)||!participant(s,p)||p.path.length||
      !['hearth','visit_grave','socialize','recreation','idle','eat'].includes(p.job.type))return;
  const vigil=a.kind==='vigil';
  // Private prayer and testimony are voluntary and take place during an actual break.
  if(!willingToAttend(s,p,a.kind))return;
  a.attendance.push(p.id);
  if(vigil)v.comfortUntil=s.gameTime+SECONDS_PER_DAY;
  else for(const k of ['shift','pay'] as const)v.pressure[k]=Math.max(0,(v.pressure[k]??0)-12);
  const label=vigil?'Kept a lantern vigil':'Spoke at the open forum';
  addThought(p,'observance',label,vigil===(v.creed==='lantern')?6:3,SECONDS_PER_DAY,s.gameTime);
  note(s,p,p.name+' '+label.toLowerCase()+'.');
}
function protester(s:GameState,p:Pawn) {
  return adult(p)&&p.id!==s.mayorId&&participant(s,p);
}
function support(s:GameState,b:BeliefState,people:Pawn[],cause:Cause) {
  return people.filter(p=>protester(s,p)&&!!b.people[p.id].reasons[cause]&&(b.people[p.id].pressure[cause]??0)>=24)
    .sort((a,c)=>(b.people[c.id].pressure[cause]??0)-(b.people[a.id].pressure[cause]??0)||a.id.localeCompare(c.id));
}
export function signAccord(s:GameState,started:number){
  const m=beliefState(s)?.movement;
  if(!m||m.started!==started||m.accord||s.victory||s.gameOver||
    roster(s).filter(p=>adult(p)&&p.id!==s.mayorId&&m.members.includes(p.id)).length<2)return false;
  m.accord={until:s.gameTime+SECONDS_PER_DAY};
  return true;
}
function onTruce(s:GameState,m:Movement){
  return !!m.accord&&!m.accord.broken&&m.accord.until>s.gameTime;
}
export function dissentAgainst(s:GameState,pawnId:string){
  const m=s.beliefs?.movement;
  if(!m||!Array.isArray(m.members)||!m.members.includes(pawnId)||pawnId===s.mayorId||!beliefState(s))return 0;
  return onTruce(s,m)?4:m.stage==='rebellion'?20:9;
}
export function solidarityRate(s:GameState,p:Pawn){
  if(!s.beliefs?.movement||!handsFreeActive(s)||dissentAgainst(s,p.id)<15||!protester(s,p))return 1;
  const j=p.job;
  const study=s.research.study;
  const optionalStudy=j.type==='research'&&study?.decision&&study.tech===s.research.activeTech&&study.tech!=='medicine_craft';
  return optionalStudy||(j.type==='mine'&&j.shiftPlan)||(j.type==='tailor'&&j.tailoring?.automatic) ? 0.8 : 1;
}
function opinionOfLeader(s:GameState,group:Pawn[],delta:number){
  const mayor=s.pawns.find(p=>p.id===s.mayorId&&!p.dead&&p.faction==='colony'&&isAtCamp(p));
  if(mayor)for(const p of group)if(p!==mayor)adjustRelation(s,p.id,mayor.id,delta);
}
function organize(s:GameState,b:BeliefState,people:Pawn[]) {
  const m=b.movement;
  if(!m){
    const proposal=issues.map(cause=>({cause,group:support(s,b,people,cause)}))
      .filter(c=>c.group.length>=2).sort((a,c)=>c.group.length-a.group.length)[0];
    if(!proposal)return;
    const {cause,group}=proposal, speaker=group[0];
    b.movement={cause,stage:'petition',started:s.gameTime,members:group.map(p=>p.id),speaker:speaker.id,clear:0};
    note(s,speaker,speaker.name+' filed a petition for '+causes[cause].name.toLowerCase()+' with '+(group.length-1)+' co-signer'+(group.length>2?'s':'')+'.',true);
    return;
  }
  const recruits=support(s,b,people,m.cause);
  const group=people.filter(p=>adult(p)&&p.id!==s.mayorId&&(m.members.includes(p.id)||recruits.includes(p)));
  if(group.length<2){
    if(group[0])note(s,group[0],causes[m.cause].name+' lost its quorum.');
    delete b.movement;
    return;
  }
  m.members=group.map(p=>p.id);
  const speaker=group.find(p=>p.id===m.speaker)??group[0];
  m.speaker=speaker.id;
  m.clear=group.some(p=>b.people[p.id].reasons[m.cause])?0:m.clear+1;
  const promised=!!m.accord&&!m.accord.broken&&s.gameTime<=m.accord.until+.01;
  const need=promised?6:10;
  if(m.clear>=need){
    for(const p of group){
      delete b.people[p.id].pressure[m.cause];
      addThought(p,'petition','Our concerns were heard',promised?6:3,SECONDS_PER_DAY,s.gameTime);
    }
    opinionOfLeader(s,group,promised?6:2);
    note(s,speaker,causes[m.cause].name+' settled after '+need+' hours of relief.');
    delete b.movement;
    return;
  }
  if(m.accord&&!m.accord.broken&&s.gameTime>=m.accord.until){
    m.accord.broken=true;
    opinionOfLeader(s,group,-5);
    for(const p of group)addThought(p,'petition','The accord fell through',-5,SECONDS_PER_DAY,s.gameTime);
    note(s,speaker,'The accord on '+causes[m.cause].name.toLowerCase()+' expired without relief.',true);
  }
  if(m.stage==='petition'&&!onTruce(s,m)&&s.gameTime-m.started>=12*HOUR&&
      recruits.filter(p=>(b.people[p.id].pressure[m.cause]??0)>=50).length>=2){
    m.stage='rebellion';
    opinionOfLeader(s,group,-4);
    note(s,speaker,speaker.name+' led a workers’ rebellion over '+causes[m.cause].name.toLowerCase()+'.',true);
  }
}
export function stepBeliefs(s:GameState) {
  if(s.gameOver||s.victory)return;
  const b=beliefs(s), hour=(s.day-1)*24+Math.floor(s.hour);
  if(b.hour===hour)return;
  b.hour=hour;
  const people=roster(s);
  for(const id of Object.keys(b.people))if(!s.pawns.some(p=>p.id===id&&p.faction==='colony'&&!p.dead))delete b.people[id];
  const previous=new Map(people.map(p=>[p.id,(b.people[p.id]??=initial(p)).creed]));
  for(const p of people){
    const v=b.people[p.id];
    v.reasons=conditions(s,p,people,v);
    observe(s,p,v);
    if((v.comfortUntil??0)>s.gameTime)delete v.reasons.loss;
    const trust=opinion(s,p,s.mayorId);
    for(const k of issues){
      const prior=v.pressure[k]??0;
      // Distrust amplifies an observed hardship. Neither a trait nor an unpopular
      // mayor can generate a movement in a healthy settlement.
      const rise=3+(causes[k].creed===v.creed?2:0)+(p.mood<35?2:0)+(trust<-20?2:trust>25?-1:0);
      if(v.reasons[k])v.pressure[k]=Math.min(100,prior+rise);
      else if(prior>6)v.pressure[k]=prior-6;
      else delete v.pressure[k];
    }
    listen(s,p,people,v,previous);
  }
  organize(s,b,people);
}
