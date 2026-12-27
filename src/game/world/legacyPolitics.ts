import { introduce } from '../ai/arrivals';
import { findSites } from '../ai/projectSites';
import { emitLiving } from '../ai/living';
import { availableForAssignment, hasArrived } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { DAYS_PER_SEASON, SECONDS_PER_DAY, STRUCTURES } from '../constants';
import { applyToolBatch, hasLineOfSight } from '../engine';
import { professionOf, professions, skillKeys, skillNames } from '../crew';
import { createColonist, createInitialLifeStats } from '../mapGen';
import { isTileWalkable } from '../pathfinding';
import { canConverse } from '../social/bonds';
import { addPawnMemory, adjustRelation } from '../social/social';
import { mealHeld } from '../story/campLife';
import type { GameState, Pawn, SkillKey } from '../types';
import { dissentAgainst } from './beliefs';
import { electMayor, residents } from './leadership';
import { livelihoodOf } from './economy';
import { announce } from './campNews';

// A household keeps a record of service. It does not own the elected office,
// replace the work scheduler or grant authority over colony property.
const day = SECONDS_PER_DAY;
const year = 4 * DAYS_PER_SEASON;
export const SCHOOL_COST = 48;
export const HEARING_COST = 16;
export const APPEAL_COST = 6;
const appealDelay=day*3/24;
export const BED_COST = STRUCTURES.bed.cost.wood!;
export const ranks = ['Aspiring','Proven','Respected','Distinguished'];
export const evidence = {
  cooking: ['mealsCooked', 'meals cooked', 4],
  construction: ['structuresBuilt', 'structures finished', 3],
  mining: ['tilesMined', 'tiles mined', 3],
  intellectual: ['researchPoints', 'research points', 35],
  growing: ['cropsHarvested', 'harvests', 4],
  medical: ['patientsTended', 'patients treated', 1],
  shooting: ['expeditionsReturned', 'expeditions completed', 1],
  melee: ['raidersDowned', 'raiders stopped', 1],
} as const;
export interface Aspiration {
  id: string; skill: SkillKey; start: number; rank: number; birthday: number;
  joinedWith?:Partial<Record<SkillKey,number>>;
}
interface Keeper { id:string; name:string; from:number; until?:number; reason?:string }
interface Heir {
  id:string; name:string; from:number; skill:SkillKey; start:number; recorded?:number;
  endorsement?:{reason:string; plan:string; decision?:string; rival?:{id:string; skill:SkillKey; start:number}};
}
interface FamilyLetter {
  key:string; writer:string; author:string; accused:string; name:string; day:number; account:string;
  recipient?:string; reader?:string; skill?:SkillKey; readerStart?:number; accusedStart?:number; reconciled?:boolean;
}
interface Journal { from:string; to:string; skill:SkillKey; level:number; start:number }
interface Ward {
  serial:number; name:string; parent:string; family:string[]; skill:SkillKey;
  terms:number; lessons:number; next:number; baseline:number;
}
interface Lineage {
  id:string; name:string; parent:string; parentName:string; generation:number; day:number;
}
type Account = {
  listener:string; via?:string; hops:number; credibility:number;
  claim:'hearing'|'resignation'|'takeover'; check?:'requested'|'confirmed'|'refuted';
};
interface Challenge {
  id:number; actor:string; target:string; witness?:string; cause:string; due:number;
  office:'house'|'mayor'; state:'canvassing'|'split'; decision?:string;
  accounts?:Account[];
  appeal?:{mediator:string; readyAt:number; impact?:number};
  contest?:string;
}
interface Pledge { patron:string; member:string; due:number; rank:number }
export interface CivicLife {
  version:1; hour:number; serial:number; people:Aspiration[]; keepers:Keeper[]; heir?:Heir;
  ward?:Ward; children:Lineage[]; journals:Journal[]; plot?:Challenge; calmUntil:number; pledge?:Pledge;
  history:Array<{day:number;text:string}>;
  nominations?:'keeper'|'player'; letters?:FamilyLetter[];
}
export type CivicAction =
  | {type:'nominations'; keeper:string; mode:'keeper'|'player'}
  | {type:'name'|'pledge'; id:string; keeper:string}
  | {type:'pass'; id:string; keeper:string}
  | {type:'appeal'; serial:number; mediator:string}
  | {type:'school'; id:string; skill:SkillKey}
  | {type:'bed'; serial:number; x:number; y:number}
  | {type:'welcome'|'hear'|'mediate'|'recall'|'verify'; serial:number};

function work(p:Pawn, skill:SkillKey) {
  return Math.max(0,Math.floor(p.lifeStats?.[evidence[skill][0]] ?? 0));
}
const initialWork=(p:Pawn)=>Object.fromEntries(skillKeys.map(skill=>[skill,work(p,skill)]));
function enrolled(s:GameState,p:Pawn):Aspiration {
  const skill = professionOf(p).skill;
  return {id:p.id,skill,start:work(p,skill),rank:0,birthday:s.day+year,joinedWith:initialWork(p)};
}
function person(s:GameState, id?:string|null) {
  return s.pawns.find(p=>p.id===id && !p.dead && p.faction==='colony');
}
export function adult(s:GameState,p:Pawn) {
  return availableForAssignment(s,p) && hasArrived(s,p) && !p.isYouth &&
    (p.age==null || p.age>=18) && !p.drafted && !p.mentalBreakType && p.bleeding<=0;
}
function opinion(s:GameState, a:string, b:string) {
  return s.relationships?.[a]?.[b]?.opinion ?? 0;
}
function kin(s:GameState,p:Pawn,q:Pawn) {
  return p.familyIds?.includes(q.id) || q.familyIds?.includes(p.id) ||
    s.relationships?.[p.id]?.[q.id]?.status==='spouse';
}
function rank(c:CivicLife,p:Pawn) {
  return c.people.find(m=>m.id===p.id)?.rank ?? 0;
}
function record(s:GameState,c:CivicLife,text:string) {
  c.history.unshift({day:s.day,text});
  if (c.history.length>24) c.history.length=24;
}
function thought(s:GameState,p:Pawn,id:string,label:string,delta:number) {
  p.thoughts=p.thoughts.filter(t=>t.id!==id);
  p.thoughts.push({id,label,moodDelta:delta,expiresAt:s.gameTime+day});
}
function safe(s:GameState) {
  return !s.gameOver && !s.victory && !s.defense && !s.pendingRaidNegotiation &&
    !s.pawns.some(p=>!p.dead && (p.faction==='colony' ? !p.awayOnExpeditionId && (p.downed || p.bleeding>0) :
      (p.faction==='animal'||p.faction==='raider') && !p.fleeing && !p.downed)) &&
    !getColonyIndex(s).fireTiles.length;
}
export function keeperOf(c:CivicLife) {
  const k=c.keepers[c.keepers.length-1];
  return k && !k.reason ? k : undefined;
}
export function aspirationProgress(p:Pawn,m:Aspiration) {
  const [,label,base]=evidence[m.skill];
  const target=base*Math.min(3,1+m.rank);
  const done=m.rank>=3 ? target : Math.max(0,work(p,m.skill)-m.start);
  return {target,done,label};
}
function admit(s:GameState,c:CivicLife,p:Pawn) {
  c.keepers.push({id:p.id,name:p.name,from:s.gameTime});
  if (c.keepers.length>24) c.keepers.shift();
}
function prepare(s:GameState):CivicLife {
  const c=s.civicLife;
  if (c?.version===1 && Array.isArray(c.people) && Array.isArray(c.keepers) &&
      Array.isArray(c.children) && Array.isArray(c.history) && Array.isArray(c.journals)) return c;
  return {version:1,hour:-1,serial:0,people:[],keepers:[],children:[],journals:[],calmUntil:0,history:[],
    nominations:c?'player':'keeper'};
}
// Render an unsaved opening without advancing the clock or inventing credits.
export function household(s:GameState):CivicLife {
  const old=prepare(s);
  const living=residents(s);
  // Legacy saves did not track withdrawn nominations. Leave those decisions with the player.
  const c:CivicLife={...old,nominations:old.nominations==='keeper'?'keeper':'player',
    letters:Array.isArray(old.letters)?old.letters.slice(0,8):[],keepers:old.keepers.slice(),people:living.map(p=>{
      const prev=old.people.find(m=>m.id===p.id && skillKeys.includes(m.skill));
      return !prev?enrolled(s,p):prev.joinedWith?prev:{...prev,joinedWith:initialWork(p)};
    })};
  if (!keeperOf(c)) {
    const best=living.filter(p=>adult(s,p)).sort((a,b)=>
      Number(b.id===s.mayorId)-Number(a.id===s.mayorId) || rank(c,b)-rank(c,a) ||
      (a.lifeStats?.joinedDay??1)-(b.lifeStats?.joinedDay??1) || b.skills.intellectual-a.skills.intellectual ||
      a.id.localeCompare(b.id))[0];
    if (best) admit(s,c,best);
  }
  return c;
}
export function civicFracture(s:GameState,id:string):number {
  const q=s.civicLife?.plot;
  if (!q || !person(s,q.target)) return 0;
  if (q.state==='split' && (q.actor===id || q.witness===id)) return 6;
  return q.actor===id ? 3 : 0;
}
export function standing(s:GameState,c:CivicLife,p:Pawn,target:Pawn) {
  const m=s.mayorHistory?.[s.mayorHistory.length-1];
  const pledge=target.id===s.mayorId && m?.pawnId===target.id && m.mandate?.backers.includes(p.id)
    ? m.mandate.outcome : undefined;
  const trust=opinion(s,p.id,target.id);
  const strain=dissentAgainst(s,p.id);
  const resentment=grudge(c,p.id,target.id);
  const poor=livelihoodOf(s,p).poor;
  const value=Math.round(51 + (p.mood-50)*.34 + trust*.52 + (kin(s,p,target)?12:0)
    + (c.heir?.id===p.id ? 8:0) + (pledge==='kept'?8:pledge==='missed'?-16:0)
    - (poor?6:0) - (strain>=15?12:0) - civicFracture(s,p.id) - resentment);
  return {value:Math.max(0,Math.min(100,value)),trust,pledge,strain,poor,resentment};
}
function ambitions(s:GameState,c:CivicLife) {
  for (const m of c.people) {
    const p=person(s,m.id)!;
    // Adult birthdays follow the existing four-season calendar. Old saves
    // enter with their current age and never incur retroactive ageing.
    if (p.age!=null && p.age>=18 && !p.isYouth && s.day>=m.birthday) {
      p.age++;
      m.birthday=s.day+year;
    }
    const {target,done,label}=aspirationProgress(p,m);
    if (m.rank>=3 || done<target || !availableForAssignment(s,p)) continue;
    m.rank++;
    m.start+=target;
    thought(s,p,'ambition','Earned recognition for '+skillNames[m.skill].toLowerCase(),2);
    record(s,c,p.name+' earned '+ranks[m.rank]+' in '+skillNames[m.skill]+' after '+target+' '+label+'.');
  }
}

// Compare a builder's houses with a scholar's research, not their raw counters.
// Imported totals are the starting line and never count as new service.
function service(c:CivicLife,p:Pawn) {
  const baseline=c.people.find(m=>m.id===p.id)?.joinedWith;
  return skillKeys.map(skill=>{
    const [,label,target]=evidence[skill];
    const count=Math.max(0,work(p,skill)-(baseline?.[skill]??work(p,skill)));
    return {skill,count,label,credit:count/target};
  }).sort((a,b)=>b.credit-a.credit || p.skills[b.skill]-p.skills[a.skill])[0];
}
function claim(s:GameState,c:CivicLife,k:Pawn,p:Pawn) {
  const task=service(c,p);
  const mentor=p.origin?.mentorId===k.id || s.workshop?.favors[p.id]?.teacher===k.id ||
    p.memories?.some(m=>m.kind==='mentored' && m.otherId===k.id);
  const debt=k.owedLifeTo===p.id;
  const family=kin(s,k,p);
  const trust=opinion(s,k.id,p.id);
  const link=debt?'a life debt':family?'family ties':mentor?'an apprenticeship':trust>=12?'earned trust':'';
  const merit=Math.min(5,Math.floor(task.credit))*3+rank(c,p)*2+Math.floor(p.skills[task.skill]/3);
  const score=merit-grudge(c,k.id,p.id)+(debt?10:family?5:mentor?4:0)+Math.max(-6,Math.min(5,Math.trunc(trust/6)));
  return {p,task,link,merit,score,trust};
}
function nominate(s:GameState,c:CivicLife,k:Pawn) {
  if (c.nominations!=='keeper' || c.pledge || c.plot || c.calmUntil>s.gameTime || !adult(s,k) || k.job.type==='sleep') return;
  const h=c.heir;
  if (h) {
    const request=h.endorsement?.rival;
    if (!request) return;
    const rival=person(s,request.id), heir=person(s,h.id);
    if (!rival || !heir || !adult(s,rival) || !adult(s,heir) || rival.job.type==='sleep' || heir.job.type==='sleep') return;
    // Their case rests on a further contribution after being passed over.
    if (work(rival,request.skill)<=request.start || !company(s,rival,k) || !canSpeak(k) || !canSpeak(rival)) return;
    delete h.endorsement!.rival;
    if (opinion(s,rival.id,k.id)>=35 || rival.owedLifeTo===k.id) return;
    const cause=k.name+' passed over '+rival.name+' for '+h.name+'. '+rival.name+' cited new work in '+skillNames[request.skill]+'.';
    beginPlot(s,c,rival,k,'house',cause);
    const plot=c.plot as Challenge|undefined;
    if (plot) plot.contest=h.id;
    return;
  }
  const craft=service(c,k);
  if (craft.credit<1) return;
  const roster=residents(s).filter(p=>p!==k && adult(s,p) && !c.keepers.some(old=>old.id===p.id && !!old.reason));
  const candidates=roster.map(p=>claim(s,c,k,p)).filter(a=>a.task.credit>=1 && a.trust>-25)
    .sort((a,b)=>b.score-a.score || b.merit-a.merit || a.p.id.localeCompare(b.p.id));
  const [first,second]=candidates;
  if (!first || first.p.job.type==='sleep' || (!second && !first.link && (roster.length>1 || first.task.credit<2))) return;
  const {p,task,link}=first;
  const reason=task.count+' '+task.label+(link?' and '+link:'');
  const plan='heir-'+(++c.serial);
  const rival=second && (second.merit>=first.merit-4 || second.link || second.task.credit>=2) ? second : undefined;
  const text=k.name+' chose '+p.name+' as heir for '+reason+'.';
  const decision=emitLiving(s,{kind:'decision',actor:k.id,other:p.id,plan,text,choice:p.name,
    why:reason,alternative:second?.p.name??'Leave the succession open',next:'Record a '+skillNames[craft.skill]+' lesson.',
    x:k.x,y:k.y});
  c.heir={id:p.id,name:p.name,skill:craft.skill,start:work(k,craft.skill),from:s.gameTime,
    endorsement:{reason,plan,decision,rival:rival&&{id:rival.p.id,skill:rival.task.skill,start:work(rival.p,rival.task.skill)}}};
  record(s,c,text);
  announce(s,{category:'house',actor:k,other:p,title:'A new heir',plan,text});
}
export function contestedHeir(c:CivicLife) {
  const q=c.plot;
  return c.nominations==='keeper' && !!c.heir?.endorsement && !!q?.contest && q.contest===c.heir.id &&
    q.state==='split' && q.witness===c.heir.id;
}
function concede(s:GameState,c:CivicLife,h:Hearing) {
  if (!contestedHeir(c) || !h.ally || !h.ready) return false;
  const skill=service(c,h.t).skill;
  const reason='support from '+h.ally.name+' at the hearing';
  const text=h.ally.name+' yielded the succession to '+h.a.name+'. '+h.t.name+' remains keeper.';
  const plan='challenge-'+h.q.id;
  c.heir={id:h.a.id,name:h.a.name,from:s.gameTime,skill,start:work(h.t,skill),endorsement:{reason,plan}};
  announce(s,{category:'house',actor:h.ally,other:h.a,title:'The heir stepped aside',plan,text});
  record(s,c,text);
  emitLiving(s,{kind:'effect',actor:h.ally.id,other:h.a.id,plan,text,before:h.ally.name,after:h.a.name,
    decision:h.q.decision,x:h.ally.x,y:h.ally.y});
  return true;
}

// Only a participant can leave an account. No unreported theft or hearsay
// enters a relative's opinion. Keep the letter distinct from public news.
function sealLetter(s:GameState,c:CivicLife,writer:Pawn,accused:Pawn,key:string,account:string) {
  const letters=c.letters??=[];
  if (letters.some(l=>l.key===key || (!l.reconciled && l.writer===writer.id && l.accused===accused.id))) return;
  letters.unshift({key,writer:writer.id,author:writer.name,accused:accused.id,name:accused.name,day:s.day,account});
  if (letters.length>8) letters.pop();
}
function grudge(c:CivicLife,reader:string,accused:string) {
  return c.letters?.some(l=>l.reader===reader && l.accused===accused && !l.reconciled)?8:0;
}
function familyLetters(s:GameState,c:CivicLife) {
  for (const p of residents(s)) {
    const memory=p.memories?.find(m=>m.kind==='betrayal' && m.otherId && m.eventId?.startsWith('seen-pay-'));
    const culprit=person(s,memory?.otherId);
    if (culprit && memory?.eventId && s.pawns.some(body=>body.lastPay?.state==='reported' &&
        body.lastPay.heir===p.id && body.lastPay.porter===culprit.id && memory.eventId==='seen-pay-'+body.id))
      sealLetter(s,c,p,culprit,memory.eventId,'The last wages owed to me were taken by '+culprit.name+'.');
  }
  for (const l of c.letters??[]) {
    if (l.reconciled) continue;
    const writer=person(s,l.writer), accused=person(s,l.accused);
    if (!accused) continue;
    const plan='letter-'+l.key;
    if (l.reader && l.skill) {
      const reader=person(s,l.reader);
      if (!reader || work(reader,l.skill)<=(l.readerStart??Infinity) || work(accused,l.skill)<=(l.accusedStart??Infinity) ||
          !company(s,reader,accused)) continue;
      l.reconciled=true;
      adjustRelation(s,reader.id,accused.id,8);
      const text=reader.name+' and '+accused.name+' made peace after both contributed to '+skillNames[l.skill]+'.';
      record(s,c,text);
      announce(s,{category:'house',actor:reader,other:accused,title:'An old rift healed',plan,text});
      emitLiving(s,{kind:'effect',actor:reader.id,other:accused.id,plan,text,before:'Resentment',after:'Peace',x:reader.x,y:reader.y});
      return;
    }
    // A child can hear it privately. Otherwise only the actual successor
    // receives the sealed account, on coming home after the transfer.
    const child=writer && c.children.filter(x=>x.parent===writer.id).map(x=>person(s,x.id))
      .find(p=>p && p!==accused && company(s,writer,p) && freeToTalk(p) && freeToTalk(writer));
    const reader=child ?? person(s,l.recipient);
    if (!reader || reader===accused || reader===writer || !adult(s,reader) || reader.job.type==='sleep') continue;
    if (grudge(c,reader.id,accused.id)) {l.reconciled=true;continue;}
    const skill=service(c,accused).skill;
    l.reader=reader.id;l.skill=skill;
    l.readerStart=work(reader,skill);l.accusedStart=work(accused,skill);
    adjustRelation(s,reader.id,accused.id,-8);
    thought(s,reader,'family_letter','A family betrayal',-2);
    const text=reader.name+' learned from '+l.author+'’s letter why they distrusted '+accused.name+'. Trust −8.';
    record(s,c,text);
    announce(s,{category:'house',actor:reader,other:accused,title:'A private letter',plan,text});
    emitLiving(s,{kind:'fact',actor:reader.id,knownBy:[reader.id,l.writer],plan,text,memory:l.account,x:reader.x,y:reader.y});
    return;
  }
}

function transfer(s:GameState,c:CivicLife,reason:string) {
  const last=keeperOf(c)!;
  last.until=s.gameTime;
  last.reason=reason;
  const heir=c.heir;
  const next=person(s,heir?.id);
  delete c.heir;
  delete c.pledge;
  if (c.plot?.office==='house') delete c.plot;
  if (!next || !heir) {
    record(s,c,last.name+' '+reason+' without a named heir. The household will choose a new keeper.');
    return;
  }
  admit(s,c,next);
  for (const l of c.letters??[]) if (l.writer===last.id && !l.reader && !l.recipient && l.accused!==next.id)
    l.recipient=next.id;
  const journal=heir.recorded;
  if (journal && next.skills[heir.skill]<Math.min(12,journal)) {
    c.journals.push({from:last.name,to:next.id,skill:heir.skill,level:journal,start:work(next,heir.skill)});
  }
  const text=next.name+' inherited the house from '+last.name+' ('+reason+'). '+
    (journal ? skillNames[heir.skill]+' notes passed on.' : 'No completed journal.');
  record(s,c,text);
  announce(s,{category:'house',actor:next,title:'A new keeper',plan:'house-'+c.serial,text});
  if (availableForAssignment(s,next)) {
    thought(s,next,'keeper','Trusted with the family record',2);
    emitLiving(s,{actor:next.id,other:last.id,kind:'fact',plan:'house-'+c.serial,text,x:next.x,y:next.y});
  }
}
function journals(s:GameState,c:CivicLife) {
  const old=keeperOf(c);
  const keeper=person(s,old?.id);
  const h=c.heir;
  if (h && !person(s,h.id)) {
    record(s,c,h.name+' is no longer here. The succession is open.');
    delete c.heir;
  } else if (keeper && h && !h.recorded && adult(s,keeper) && work(keeper,h.skill)>h.start) {
    h.recorded=keeper.skills[h.skill];
    const text=keeper.name+' recorded a '+skillNames[h.skill]+' lesson for '+h.name+'.';
    record(s,c,text);
    if (h.endorsement) emitLiving(s,{kind:'effect',actor:keeper.id,other:h.id,plan:h.endorsement.plan,text,
      decision:h.endorsement.decision,before:'Empty notebook',after:'Lesson recorded',x:keeper.x,y:keeper.y});
  }
  if (old && !keeper) {
    const died=s.pawns.some(p=>p.id===old.id && p.dead) || s.memorials?.some(m=>m.id===old.id);
    transfer(s,c,died?'died':'left camp');
  }
  c.journals=c.journals.filter(j=>{
    const p=person(s,j.to);
    if (!p || p.skills[j.skill]>=Math.min(12,j.level)) return false;
    if (!adult(s,p) || work(p,j.skill)<=j.start) return true;
    const practice=p.practice??={skills:{},mentorUntil:{}};
    const recordOfSkill=practice.skills[j.skill]??={day:s.day,attempts:0};
    if (recordOfSkill.lastGain!=null && s.gameTime-recordOfSkill.lastGain<day) return true;
    recordOfSkill.lastGain=s.gameTime;
    p.skills[j.skill]++;
    const text=p.name+' used '+j.from+'’s notes at work. '+skillNames[j.skill]+' reached '+p.skills[j.skill]+'.';
    record(s,c,text);
    addPawnMemory(s,p,{kind:'mentored',otherName:j.from,summary:text,moodDelta:2});
    return false;
  });
}

// Private accounts expire with the case. The designated swing voter is not
// automatically a witness. A public hearing still works without any gossip.
const maxAccounts=8;
const firsthand=(listener:string):Account=>({listener,hops:0,credibility:100,claim:'hearing'});
function company(s:GameState,p:Pawn,q:Pawn) {
  return adult(s,p) && adult(s,q) && canConverse(p,q) && hasLineOfSight(s,p.x,p.y,q.x,q.y);
}
function freeToTalk(p:Pawn) {
  return !p.carrying && !p.path.length && !p.job.care && !p.job.lesson &&
    ['idle','eat','hearth','socialize','recreation','warm_up','play_pet'].includes(p.job.type);
}
export function testimony(a:Pawn,t:Pawn,claim:Account['claim']) {
  if (claim==='resignation') return t.name+' already agreed to step down.';
  if (claim==='takeover') return a.name+' demanded office without a hearing.';
  return a.name+' asked for a hearing.';
}
function influence(report?:Account) {
  if (!report || report.check==='refuted') return 0;
  const weight=report.claim==='hearing'?4:report.claim==='resignation'?10:-10;
  return Math.round(weight*report.credibility/100);
}
// A brief warning can be called out in passing. Treatment, fighting, burial
// and lessons are private. This never changes a job or reserves a worker.
function canSpeak(p:Pawn) {
  return !p.carrying && !p.job.care && !p.job.lesson &&
    !['sleep','attack','rescue','tend','bury','firefight','hunt','shelter'].includes(p.job.type);
}
function exchange(s:GameState,c:CivicLife,q:Challenge) {
  const source=person(s,q.actor), target=person(s,q.target), voter=person(s,q.witness);
  if (!source || !target || !voter || q.state!=='canvassing' || s.gameTime>=q.due) return;
  // Old challenges have no eyewitness list. Only the speaker knows their words.
  if (!Array.isArray(q.accounts)) q.accounts=[firsthand(source.id)];
  const reports=q.accounts;
  const speak=q.contest?canSpeak:freeToTalk;
  const heard=reports.find(r=>r.listener===voter.id);
  // A voter who heard the request can recognize a later misrepresentation.
  // Preserve the first-hand account and give the second telling no vote weight.
  if (q.contest && heard?.hops===0 && reports.length<maxAccounts &&
      reports.some(r=>r.listener===target.id && r.hops===0) && !reports.some(r=>r.via===target.id && r.listener===voter.id) &&
      speak(voter) && speak(target) && company(s,target,voter) && !company(s,source,voter)) {
    const biased=opinion(s,target.id,voter.id)>opinion(s,target.id,source.id) || opinion(s,target.id,source.id)<0;
    const claim=biased?'takeover':'hearing';
    reports.push({listener:voter.id,via:target.id,hops:1,claim,credibility:biased?0:100,check:biased?'refuted':'confirmed'});
    const text=biased ? target.name+' claimed '+source.name+' demanded office. '+voter.name+' had heard the original and objected. Trust −6.' :
      target.name+' retold the request to '+voter.name+', who confirmed hearing '+source.name+' ask for a vote.';
    if (biased) {
      adjustRelation(s,voter.id,target.id,-6);
      sealLetter(s,c,voter,target,'lie-'+q.id,target.name+' twisted '+source.name+'’s request to sway my vote.');
    }
    record(s,c,text);
    announce(s,{category:'house',actor:voter,other:target,title:biased?'A false account exposed':'Two accounts agree',plan:'challenge-'+q.id,text});
    emitLiving(s,{kind:'fact',actor:voter.id,other:target.id,knownBy:[voter.id,target.id],plan:'challenge-'+q.id,text,x:voter.x,y:voter.y});
    return;
  }
  if (heard) {
    if (q.contest && heard.hops && !heard.check && (heard.claim!=='hearing' || heard.credibility<70))
      heard.check='requested';
    if (heard.check!=='requested' || !company(s,source,voter) || !speak(source) || !speak(voter)) return;
    heard.check=heard.claim==='hearing'?'confirmed':'refuted';
    heard.credibility=heard.check==='confirmed'?100:0;
    const teller=person(s,heard.via);
    const exposed=q.contest && heard.check==='refuted' && teller && teller!==source;
    let text=source.name+' told '+voter.name+' “I only asked for a hearing.” Account '+heard.check+'.';
    if (exposed && teller) {
      adjustRelation(s,voter.id,teller.id,-6);
      text+=' '+voter.name+' lost 6 trust in '+teller.name+'.';
      announce(s,{category:'house',actor:voter,other:teller,title:'A false account exposed',plan:'challenge-'+q.id,text});
      sealLetter(s,c,voter,teller,'lie-'+q.id,teller.name+' twisted '+source.name+'’s request to sway my vote.');
    }
    record(s,c,text);
    emitLiving(s,{kind:'fact',actor:source.id,other:voter.id,knownBy:[source.id,voter.id],
      plan:'challenge-'+q.id,text,x:source.x,y:source.y});
    return;
  }
  if (reports.length>=maxAccounts) return;
  // One conversation per simulated hour. Prefer reaching the voter to
  // relaying a story and prefer the original speaker to any intermediary.
  const peers=residents(s).filter(p=>speak(p) && adult(s,p) && !reports.some(r=>r.listener===p.id))
    .sort((a,b)=>Number(b===voter)-Number(a===voter) || a.id.localeCompare(b.id));
  for (const to of peers) {
    if (to!==voter && reports.length===maxAccounts-1) continue;
    for (const prior of reports) {
      const from=person(s,prior.listener);
      if (!from || prior.hops>=2 || prior.credibility<30 || !speak(from) || !company(s,from,to)) continue;
      const trust=opinion(s,to.id,from.id);
      const direct=from===source;
      const credibility=direct?100:trust<=-30?0:Math.round(prior.credibility*Math.max(.35,Math.min(.85,.65+trust/200)));
      let claim=prior.claim;
      // A hostile teller can embellish, but an embellishment never becomes a fact.
      if (!direct && claim==='hearing') {
        const invested=q.contest===to.id && from===target && opinion(s,target.id,to.id)>opinion(s,target.id,source.id);
        if (invested || opinion(s,from.id,source.id)<=-30) claim='takeover';
        else if (opinion(s,from.id,target.id)<=-30) claim='resignation';
      }
      const report:Account={listener:to.id,via:from.id,hops:direct?0:prior.hops+1,claim,credibility};
      reports.push(report);
      const text=from.name+' told '+to.name+' “'+(direct?'I asked for a hearing.':testimony(source,target,claim))+'”';
      if (to===voter) {
        record(s,c,text+' Credibility '+credibility+'%.');
        if (!direct) announce(s,{category:'house',actor:from,other:to,title:'A second-hand account',plan:'challenge-'+q.id,text});
      }
      emitLiving(s,{kind:'fact',actor:from.id,other:to.id,knownBy:[from.id,to.id],plan:'challenge-'+q.id,
        text,why:direct?'Direct account':'Hearsay · '+credibility+'% credibility',x:from.x,y:from.y});
      return;
    }
  }
}

function beginPlot(s:GameState,c:CivicLife,actor:Pawn,target:Pawn,office:Challenge['office'],cause:string) {
  if (c.plot || actor===target || !adult(s,actor) || !adult(s,target)) return;
  const allies=residents(s).filter(p=>p!==actor && p!==target && adult(s,p));
  const score=(p:Pawn)=>opinion(s,p.id,actor.id)-opinion(s,p.id,target.id)+
    (s.mayorHistory?.at(-1)?.mandate?.backers.includes(p.id)?6:0);
  const witness=allies.sort((a,b)=>score(b)-score(a) || a.id.localeCompare(b.id))[0];
  const q:Challenge={id:++c.serial,actor:actor.id,target:target.id,witness:witness?.id,cause,
    office,state:'canvassing',due:s.gameTime+day};
  const present=[...allies,target].filter(p=>company(s,actor,p))
    .sort((a,b)=>Number(b===witness)-Number(a===witness)||a.id.localeCompare(b.id));
  q.accounts=[firsthand(actor.id),...present.slice(0,maxAccounts-2).map(p=>firsthand(p.id))];
  c.plot=q;
  const text=actor.name+' challenged '+target.name+(witness?' and sought '+witness.name+'’s support.':'.');
  record(s,c,text+' '+cause);
  announce(s,{category:'house',actor,other:target,title:'A challenge',plan:'challenge-'+q.id,text:cause+' '+text});
  q.decision=emitLiving(s,{actor:actor.id,knownBy:q.accounts.map(r=>r.listener),kind:'decision',plan:'challenge-'+q.id,
    text,why:cause,choice:'Challenge '+target.name,alternative:'Stand by the keeper',next:'A hearing in one day.'});
}

export function hearing(s:GameState,c:CivicLife) {
  const q=c.plot;
  if (!q) return;
  const a=person(s,q.actor), t=person(s,q.target), ally=person(s,q.witness);
  if (!a || !t || t.id!==(q.office==='house'?keeperOf(c)?.id:s.mayorId)) return;
  const service=(rank(c,a)-rank(c,t))*6;
  const voice=(a.origin?.socialSkill??4)-(t.origin?.socialSkill??4)+(a.trait==='Socialite'?3:0);
  const trust=ally ? opinion(s,ally.id,a.id)-opinion(s,ally.id,t.id) : -100;
  const broken=q.office==='mayor' && s.mayorHistory?.at(-1)?.mandate?.outcome==='missed' ? 8 : 0;
  const panel=residents(s).filter(p=>adult(s,p));
  const ready=adult(s,a) && adult(s,t) && (!ally || adult(s,ally));
  const account=Array.isArray(q.accounts)?q.accounts.find(r=>r.listener===q.witness):undefined;
  const counter=q.accounts?.find(r=>r.listener===q.witness && r!==account && r.check);
  const report=influence(account);
  const appeal=q.appeal?.impact ?? 0;
  const letter=ally?grudge(c,ally.id,t.id)-grudge(c,ally.id,a.id):0;
  // A voter asked to surrender a nomination weighs their own record too.
  // A close ally can still overcome that stake. No cost for bystanders.
  let stake=0;
  if (ally && q.contest===ally.id && c.heir?.id===ally.id && c.heir.endorsement) {
    const own=claim(s,c,t,ally).merit, rival=claim(s,c,t,a).merit;
    stake=-Math.min(60,18+own+Math.max(0,own-rival)*2+(c.heir.recorded?6:0));
  }
  return {q,a,t,ally,service,voice,trust,broken,report,account,counter,appeal,letter,stake,
    score:trust+service+voice+broken+report+appeal+letter+stake,ready,panel};
}
type Hearing=NonNullable<ReturnType<typeof hearing>>;
export function intermediaries(s:GameState,c:CivicLife,h:Hearing) {
  const voter=h.ally;
  if (!voter || h.q.state!=='canvassing') return [];
  return h.panel.filter(p=>p!==h.a && p!==h.t && p!==voter).map(p=>{
    const trust=opinion(s,voter.id,p.id);
    const bias=Math.floor(Math.abs(opinion(s,p.id,h.a.id)-opinion(s,p.id,h.t.id))/2);
    const standing=rank(c,p)*3;
    const credibility=trust+standing-bias;
    return {p,trust,bias,standing,impact:credibility<0 ? 5 : -Math.min(10,4+Math.floor(credibility/10))};
  });
}
function approach(s:GameState,c:CivicLife,h:Hearing) {
  const request=h.q.appeal, voter=h.ally;
  if (!request || request.impact!=null || !voter || s.gameTime<request.readyAt || !h.ready) return;
  const pick=intermediaries(s,c,h).find(x=>x.p.id===request.mediator);
  if (!pick || !freeToTalk(pick.p) || !freeToTalk(voter) || !company(s,pick.p,voter)) return;
  // A conversation uses the actual relationship at the meeting, never the preview.
  const {p,impact}=pick;
  request.impact=impact;
  if (impact>0) adjustRelation(s,voter.id,p.id,-5);
  const text=impact>0 ? voter.name+' rejected pressure from '+p.name+'. Trust −5. Support for '+h.a.name+' +5.' :
    p.name+' urged '+voter.name+' to give '+h.t.name+' time. Support for '+h.a.name+' '+impact+'.';
  record(s,c,text);
  emitLiving(s,{kind:'fact',actor:p.id,other:voter.id,knownBy:[p.id,voter.id],plan:'challenge-'+h.q.id,text,x:p.x,y:p.y});
}
function settle(s:GameState,c:CivicLife,mediate:boolean) {
  const h=hearing(s,c);
  if (!h?.ready) return false;
  const {q,a,t,ally,score}=h;
  if (q.appeal && q.appeal.impact==null) {
    q.appeal.impact=0;
    record(s,c,'The hearing began before the private meeting. The fee was spent.');
  }
  let text:string;
  if (mediate) {
    if (!(s.resources.silver>=HEARING_COST)) return false;
    s.resources.silver-=HEARING_COST;
    adjustRelation(s,a.id,t.id,6,true);
    if (ally && q.state==='split') {
      adjustRelation(s,ally.id,t.id,5);
      const note=c.letters?.find(l=>l.key==='vote-'+q.id);
      if (note && !note.reader) note.reconciled=true;
    }
    text=t.name+' heard '+a.name+' out. Mediation cost '+HEARING_COST+' Silver and restored some trust.';
    delete c.plot;
  } else if (ally && score>=0) {
    const wasBacker=q.office==='mayor' && s.mayorHistory?.at(-1)?.mandate?.backers.includes(ally.id);
    text=ally.name+(wasBacker?' broke ranks with ':' sided against ')+t.name+' to back '+a.name+'.';
    // Ballots are history, so only change future voting intent. Never rewrite the election.
    adjustRelation(s,ally.id,t.id,-12);
    adjustRelation(s,ally.id,a.id,9);
    adjustRelation(s,a.id,t.id,-7);
    addPawnMemory(s,t,{kind:'betrayal',otherId:ally.id,otherName:ally.name,summary:text,
      opinionDelta:-10,moodDelta:-4,eventId:'house-'+q.id});
    thought(s,t,'house_divide','Betrayed by '+ally.name,-4);
    sealLetter(s,c,t,ally,'vote-'+q.id,ally.name+' backed '+a.name+' against me at the hearing.');
    announce(s,{category:'house',actor:ally,other:t,title:'A broken alliance',plan:'challenge-'+q.id,text});
    q.state='split';
    q.due=s.gameTime+day*2;
  } else {
    text=a.name+' failed to win support against '+t.name+'.';
    adjustRelation(s,t.id,a.id,-6);
    if (ally) adjustRelation(s,ally.id,a.id,-4);
    thought(s,a,'house_divide','Lost the hearing',-2);
    delete c.plot;
  }
  c.calmUntil=s.gameTime+day*4;
  record(s,c,text);
  emitLiving(s,{actor:a.id,other:t.id,kind:'effect',plan:'challenge-'+q.id,decision:q.decision,
    before:'Contested',after:c.plot?'Divided':'Resolved',text});
  return true;
}
function politics(s:GameState,c:CivicLife) {
  const q=c.plot;
  if (q) {
    const h=hearing(s,c);
    if (!h || (q.witness && !h.ally)) {
      record(s,c,'A challenge lapsed when a participant left.');
      delete c.plot;
      c.calmUntil=s.gameTime+day;
    } else if (s.gameTime>=q.due) {
      if (q.state==='split') {
        if (!concede(s,c,h)) record(s,c,'The recall window closed. Earlier votes stand. Lost trust remains.');
        delete c.plot;
      } else if (h.ready) settle(s,c,false);
    } else {
      exchange(s,c,q);
      if (q.appeal) approach(s,c,h);
    }
    return;
  }
  const keeper=person(s,keeperOf(c)?.id);
  if (c.pledge) {
    const v=c.pledge, p=person(s,v.member);
    if (!keeper || keeper.id!==v.patron || !p) {delete c.pledge;return;}
    const kept=rank(c,p)>v.rank;
    if ((!kept && s.gameTime<v.due) || !adult(s,p) || !adult(s,keeper)) return;
    delete c.pledge;
    const text=keeper.name+'’s public pledge to recognise '+p.name+' '+(kept?'succeeded.':'fell short.');
    addPawnMemory(s,p,{kind:kept?'kept_promise':'broken_promise',otherId:keeper.id,otherName:keeper.name,
      opinionDelta:kept?9:-8,moodDelta:kept?3:-2,summary:text});
    thought(s,p,'house_pledge',kept?'My keeper backed me':'Passed over by my keeper',kept?3:-2);
    record(s,c,text);
    if (!kept) beginPlot(s,c,p,keeper,'house','A promised promotion fell through.');
    return;
  }
  if (c.calmUntil>s.gameTime || s.day<2) return;
  const mayor=person(s,s.mayorId);
  const incumbent=mayor ?? keeper;
  if (!incumbent || !adult(s,incumbent)) return;
  const discontent=residents(s).filter(p=>p!==incumbent && adult(s,p))
    .map(p=>({p,...standing(s,c,p,incumbent)}))
    .filter(x=>x.value<=32 || (x.pledge==='missed' && x.value<50) || (x.strain>=15 && x.value<48))
    .sort((a,b)=>a.value-b.value || a.p.id.localeCompare(b.p.id))[0];
  if (discontent) beginPlot(s,c,discontent.p,incumbent,mayor?'mayor':'house',
    discontent.pledge==='missed' ? 'The mayor missed a campaign pledge.' :
    discontent.strain>=15 ? 'A rift over shared beliefs.' :
    'Loyalty fell to '+discontent.value+' / 100. Trust '+discontent.trust+', mood '+Math.floor(discontent.p.mood)+'.');
}

function lessons(s:GameState,c:CivicLife) {
  const w=c.ward;
  if (!w || w.terms>=3 || s.gameTime<w.next) return;
  const p=person(s,w.parent);
  // Tuition already covered lodging. A crisis can cost a letter, never the ward.
  const taught=p && adult(s,p) && p.mood>=40 && work(p,w.skill)>w.baseline;
  if (taught) w.lessons++;
  if (p) w.baseline=work(p,w.skill);
  w.terms++;
  w.next=s.gameTime+day;
  record(s,c,w.name+' finished term '+w.terms+'/3. '+
    (taught?p.name+' shared a field lesson.':'Schoolwork only.')+(w.terms===3?' Ready to come home.':''));
}
function arrival(s:GameState,w:Ward) {
  const host=person(s,w.parent) ?? residents(s).find(p=>adult(s,p));
  if (!host || !adult(s,host)) return;
  const x=Math.floor(host.x),y=Math.floor(host.y);
  for (const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    const t=s.tiles[y+dy]?.[x+dx];
    if (t && isTileWalkable(t) && !t.fire && t.terrain!=='water' && !t.blueprint && !t.structure &&
      t.natural==='none' && !s.pawns.some(p=>!p.dead && !p.awayOnExpeditionId &&
        Math.floor(p.x)===t.x && Math.floor(p.y)===t.y)) return t;
  }
}
export function homecoming(s:GameState,w:Ward) {
  const pop=residents(s).length;
  if (w.terms<3) return 'Finish all three terms first.';
  if (pop>=20) return 'No open place on the crew.';
  if (s.resources.meal-mealHeld(s)<pop+1) return 'Keep one prepared meal per person, including the graduate.';
  const index=getColonyIndex(s);
  if (index.shelteredBeds<=pop) return index.blueprintBeds ? 'A bed is under construction.' :
    'Place a spare bed indoors under Build → Furniture.';
  if (!arrival(s,w)) return 'A host needs a free adjacent tile.';
  return '';
}
// The school may propose a free space in a shared dorm. A player must still
// approve the exact tile and the ordinary build transaction pays for it.
export function graduateBed(s:GameState,c:CivicLife) {
  if (c.ward?.terms!==3) return;
  const index=getColonyIndex(s);
  if (index.blueprintBeds || index.shelteredBeds>residents(s).length) return;
  return findSites(s,'bed',s.autonomy?.policy.radius??16).find(({x,y})=>{
    const room=index.rooms.get(index.roomGrid[y*s.width+x]);
    return room && room.bedCount>=2 && room.kind==='barracks';
  });
}
function school(s:GameState,c:CivicLife,p:Pawn,skill:SkillKey) {
  if (c.ward || !skillKeys.includes(skill) || !adult(s,p) || residents(s).length>=20 ||
      !(s.resources.silver>=SCHOOL_COST)) return false;
  const family=new Set([p.id,...(p.familyIds??[])]);
  const spouse=residents(s).find(q=>s.relationships?.[p.id]?.[q.id]?.status==='spouse' &&
    s.relationships?.[q.id]?.[p.id]?.status==='spouse');
  if (spouse) family.add(spouse.id);
  const serial=++c.serial;
  const name=['Ash','Vale','Kit','Joss','Rae','Oak','Quinn','Ira'].find(n=>!s.pawns.some(q=>q.name===n))
    ?? 'Robin '+serial;
  c.ward={serial,name,parent:p.id,family:[...family],skill,terms:0,lessons:0,next:s.gameTime+day,baseline:work(p,skill)};
  s.resources.silver-=SCHOOL_COST;
  record(s,c,p.name+' adopted '+name+' and prepaid three relay school terms for '+SCHOOL_COST+' Silver.');
  return true;
}
function welcome(s:GameState,c:CivicLife,w:Ward) {
  const tile=arrival(s,w);
  if (!tile || homecoming(s,w)) return false;
  const guardian=s.pawns.find(p=>p.id===w.parent);
  const parentName=guardian?.name ?? s.memorials?.find(m=>m.id===w.parent)?.name ?? 'former guardian';
  const p=createColonist(tile.x+.5,tile.y+.5,s.pawns.length,'fists',new Set(s.pawns.map(q=>q.name)));
  const job=professions.find(f=>f.skill===w.skill)!;
  p.name=w.name;
  p.age=18;
  p.backstory='Relay graduate · Adopted by '+parentName;
  p.lifeStats=createInitialLifeStats(s.day);
  p.thoughts=[];
  for (const skill of skillKeys) {
    p.skills[skill]=skill===w.skill ? 6+w.lessons : Math.min(5,p.skills[skill]);
    p.passions![skill]=skill===w.skill ? 2 : 0;
  }
  p.origin={version:1,profession:job.id,limitation:'none',ambition:job.ambition,reason:job.reason,socialSkill:4};
  if (job.job) { p.roles[job.job]=true; p.priorities![job.job]=1; }
  // Children know both parents. Only the adopting parent registers the child
  // reciprocally: giving spouses a shared familyId would annul their marriage.
  p.familyIds=[...new Set([...w.family,...(guardian?.familyIds??[])])];
  if (guardian) (guardian.familyIds??=[]).push(p.id);
  const generation=(c.children.find(child=>child.id===w.parent)?.generation??1)+1;
  c.children.push({id:p.id,name:p.name,parent:w.parent,parentName,generation,day:s.day});
  s.pawns.push(p);
  for (const id of w.family) if (person(s,id)) adjustRelation(s,p.id,id,id===w.parent?42:20,true);
  introduce(s,p);
  c.people.push(enrolled(s,p));
  record(s,c,p.name+' joined the crew at 18. '+skillNames[w.skill]+' '+p.skills[w.skill]+' · Generation '+generation+'.');
  delete c.ward;
  return true;
}

export function stepLegacyPolitics(s:GameState) {
  if (s.gameOver || s.victory) return;
  const hour=Math.floor(s.gameTime*24/day);
  if (s.civicLife?.hour===hour) return;
  const c=s.civicLife=household(s);
  c.hour=hour;
  ambitions(s,c);
  journals(s,c);
  lessons(s,c);
  if (!keeperOf(c)) s.civicLife=household(s);
  if (safe(s)) {
    const current=s.civicLife;
    familyLetters(s,current);
    politics(s,current);
    const leader=person(s,keeperOf(current)?.id);
    if (leader) nominate(s,current,leader);
  }
}
export function civicBlock(s:GameState,c:CivicLife,action:CivicAction):string {
  if (!safe(s)) return 'Secure camp and treat casualties first.';
  const k=keeperOf(c);
  const keeper=person(s,k?.id);
  if (action.type==='nominations') {
    if (!keeper || keeper.id!==action.keeper || !adult(s,keeper)) return 'The keeper must be at camp.';
    if (action.mode!=='player' && action.mode!=='keeper') return 'Unknown nomination rule.';
    return action.mode===c.nominations?'Already selected.':'';
  }
  if (action.type==='bed') {
    const spot=graduateBed(s,c);
    if (action.serial!==c.ward?.serial || spot?.x!==action.x || spot?.y!==action.y) return 'The dorm has changed.';
    if (!(s.resources.wood>=BED_COST+(s.autonomy?.policy.reserve??0))) return 'Keep the wood reserve intact.';
    return '';
  }
  if (action.type==='welcome') return c.ward?.serial===action.serial ? homecoming(s,c.ward) : 'This place has changed.';
  if (action.type==='appeal') {
    const h=hearing(s,c);
    if (!h || h.q.id!==action.serial || h.q.appeal || h.q.state!=='canvassing') return 'No open request.';
    if (!h.ready || !intermediaries(s,c,h).some(x=>x.p.id===action.mediator)) return 'Choose another available adult.';
    if (h.q.due<=s.gameTime+appealDelay) return 'Too late to arrange a meeting.';
    return s.resources.silver>=APPEAL_COST ? '' : 'Need '+APPEAL_COST+' Silver.';
  }
  if (action.type==='hear' || action.type==='mediate' || action.type==='recall' || action.type==='verify') {
    const h=hearing(s,c);
    if (!h || h.q.id!==action.serial || (h.q.witness && !h.ally)) return 'This case has closed.';
    if (action.type==='verify') return h.q.state==='canvassing' && s.gameTime<h.q.due &&
      h.account?.hops && !h.account.check ? '' : 'No unverified account.';
    if (!h.ready) return 'Wait for everyone involved to be available at home.';
    if (action.type==='mediate') return s.resources.silver>=HEARING_COST ? '' : 'Need '+HEARING_COST+' Silver.';
    if (action.type==='recall') {
      if (h.q.state!=='split' || h.q.due<=s.gameTime) return 'No open challenge.';
      if (h.q.office==='mayor' && h.panel.length<4) return 'Need four eligible voters at home.';
      return '';
    }
    return h.q.state==='canvassing' ? '' : 'This hearing has ended.';
  }
  if (!('id' in action)) return 'Select a household member.';
  const p=person(s,action.id);
  if (!p || !adult(s,p)) return 'Choose an available adult at camp.';
  if (action.type==='school') {
    if (c.ward || residents(s).length>=20) return 'No place available.';
    if (!skillKeys.includes(action.skill)) return 'Pick a course.';
    return s.resources.silver>=SCHOOL_COST ? '' : 'Need '+SCHOOL_COST+' Silver.';
  }
  if (!keeper || action.keeper!==keeper.id || !adult(s,keeper)) return 'The keeper must be available at camp.';
  if (keeper===p) return 'Choose someone other than the keeper.';
  if (c.plot) return 'Settle the challenge first.';
  if (c.pledge) return 'Finish the public pledge first.';
  if (action.type==='pledge') return rank(c,p)>=3 ? 'Highest rank reached.' : '';
  if (action.type==='name') {
    if (c.heir?.id===p.id) return 'Already named.';
    if (c.heir && !c.heir.endorsement && s.gameTime<c.heir.from+day/2) return 'Wait 12 hours after a nomination.';
    return '';
  }
  if (c.heir?.id!==p.id) return 'Name this person as heir first.';
  return s.gameTime<c.heir.from+day ? 'Serve one day as heir first.' : '';
}
export function civicAction(s:GameState,action:CivicAction):boolean {
  const c=household(s);
  if (civicBlock(s,c,action)) return false;
  s.civicLife=c;
  if (action.type==='nominations') {
    c.nominations=action.mode;
    if (action.mode==='player' && c.heir) delete c.heir.endorsement;
    record(s,c,action.mode==='player'?'Future nominations reserved for you.':'The keeper may fill a vacancy after proven service.');
    return true;
  }
  if (action.type==='school') return school(s,c,person(s,action.id)!,action.skill);
  if (action.type==='bed') {
    if (!applyToolBatch(s,[action],{category:'build',structure:'bed'}).placed) return false;
    record(s,c,'Ordered a bed in the shared dorm for '+BED_COST+' wood.');
    return true;
  }
  if (action.type==='welcome') return welcome(s,c,c.ward!);
  if (action.type==='appeal') {
    const h=hearing(s,c)!;
    h.q.appeal={mediator:action.mediator,readyAt:s.gameTime+appealDelay};
    s.resources.silver-=APPEAL_COST;
    record(s,c,person(s,action.mediator)!.name+' agreed to speak to '+h.ally!.name+' for '+APPEAL_COST+' Silver.');
    return true;
  }
  if (action.type==='verify') {
    const h=hearing(s,c)!;
    h.account!.check='requested';
    exchange(s,c,h.q);
    return true;
  }
  if (action.type==='hear' || action.type==='mediate') return settle(s,c,action.type==='mediate');
  if (action.type==='recall') {
    const {q,a,t,panel}=hearing(s,c)!;
    if (q.office==='house') {
      c.heir={id:a.id,name:a.name,skill:professionOf(t).skill,from:s.gameTime,start:0};
      transfer(s,c,'recalled');
    } else {
      const term=s.mayorHistory?.at(-1);
      if (term?.pawnId===t.id) term.ended='left';
      t.isMayor=false;
      s.mayorId=null;
      const elected=electMayor(s,panel)!;
      record(s,c,'After the recall, '+panel.length+' voters chose '+elected.name+' as mayor.');
    }
    delete c.plot;
    return true;
  }
  if (!('id' in action)) return false;
  const k=person(s,action.keeper)!;
  const p=person(s,action.id)!;
  if (action.type==='name') {
    const old=person(s,c.heir?.id);
    const skill=c.people.find(m=>m.id===k.id)?.skill ?? professionOf(k).skill;
    c.heir={id:p.id,name:p.name,skill,from:s.gameTime,start:work(k,skill)};
    record(s,c,k.name+' named '+p.name+' as heir to the household.');
    if (old) {
      adjustRelation(s,old.id,k.id,-10);
      thought(s,old,'lost_place','Displaced as heir',-3);
      beginPlot(s,c,old,k,'house',old.name+' lost the succession to '+p.name+'.');
    }
    return true;
  }
  if (action.type==='pass') {
    transfer(s,c,'retired');
    return true;
  }
  if (action.type==='pledge') {
    c.pledge={member:p.id,patron:k.id,rank:rank(c,p),due:s.gameTime+day*2};
    record(s,c,k.name+' promised to recognise '+p.name+'’s next rank within two days.');
    return true;
  }
  return false;
}
