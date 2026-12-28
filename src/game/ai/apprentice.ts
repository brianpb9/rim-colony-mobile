import { matchingRequest, pendingRequest, type TeachingRequest } from './knowledge';
import { skillKeys, skillNames, professionOf } from '../crew';
import type { GameState, Pawn, SkillKey } from '../types';
import { availableForAssignment } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { getAmbientTemperature, hasLineOfSight } from '../engine';
import { remember } from '../story/campLife';
import { learnFromWork } from '../social/learning';
import { emitLiving, handsFreeActive } from './living';

type Offer = {student:string; skill:SkillKey; value:number; reason:string; memory?:string};
export type ChoiceInput = {mine:Offer; theirs:Offer; favor?:string};
export function agree(input:ChoiceInput) {
  const {mine,theirs,favor} = input;
  // A favour buys the first turn in a close call, never priority over a vital gap.
  return theirs.value + (favor ? 5 : 0) > mine.value ? theirs : mine;
}
interface Lesson {
  id:string; plan:string; decision:string; start:number; teacher:string; student:string; skill:SkillKey;
}
export interface Workshop {
  request?: TeachingRequest;
  next:number;
  lesson?: Lesson;
  last:Record<string,number>;
  favors:Record<string,{teacher:string; effect:string}>;
  results:Record<string,{skill:SkillKey; success:boolean; day:number}>;
}
const action:Record<SkillKey,string> = {
  growing:'rice planting', cooking:'meal prep', construction:'fitting joints', mining:'ore identification',
  medical:'first aid', intellectual:'map reading', shooting:'aim', melee:'footwork'
};
function canAttend(s:GameState,p:Pawn) {
  return availableForAssignment(s,p) && !p.drafted && !p.carrying && p.mentalBreakUntil <= s.gameTime &&
    !p.mentalBreakType && !p.bleeding && p.hp >= p.maxHp * .82 && p.food > 33 && p.rest > 32 && !p.mourning;
}
function wants(s:GameState, w:Workshop, p:Pawn, teacher:Pawn):Offer|undefined {
  const job=professionOf(p);
  const last=w.results[p.id];
  const ranked:Offer[]=[];
  for (const skill of skillKeys) {
    const gap = teacher.skills[skill] - p.skills[skill];
    const level = p.skills[skill];
    if (level>=12 || gap<2 || teacher.skills[skill]<6 ||
        (p.practice?.skills[skill]?.lastGain ?? -120) > s.gameTime - 120) continue;
    const relevant = skill===job.skill || job.support.includes(skill);
    const need = (skill==='medical' && level<6 && s.resources.medicine>0) ||
      (skill==='cooking' && level<6 && s.resources.meal < 4) ||
      (skill==='construction' && level<6 && getAmbientTemperature(s)<10);
    const tired = last?.skill===skill && last.day+2>s.day;
    const {study,match}=s.care?.personal??{};
    const notes=skill==='intellectual' && study?.student===p.id && study.teacher===teacher.id && study.day+3>=s.day;
    const practice=match?.student===p.id && match.winner===teacher.id && match.skill===skill &&
      match.day+3>=s.day && p.skills[skill]<=match.level;
    const memory=notes?study.effect:practice?match.effect:undefined;
    const guided=p.aim?.guided && p.aim.skill===skill;
    if (p.aim?.skill===skill && p.aim.until>s.gameTime) continue;
    const nominated=w.request?.skill===skill && w.request.teacher===teacher.id && w.request.student===p.id &&
      pendingRequest(s);
    const request=nominated&&matchingRequest(s);
    if(nominated&&!request)continue;
    const value = (request?12:0) + (guided?6:0) + (memory?5:0) + gap + (p.passions?.[skill]??0)*1.5 + (relevant ? 2 : 0) + (need ? 4 : 0)
      - (tired ? last.success ? 2 : 5 : 0);
    if (value>0) ranked.push({student:p.id,skill,value,memory,reason:request?request.sponsor.name+' wants a backup for '+action[skill]+'.':guided?'I’m working toward a new role. Can we practice '+action[skill]+'?':notes?'I want to understand the notes I took at the desk.':
      practice?'I lost our game. Teach me before the rematch.':need ? 'We need a backup for '+action[skill]+'.' :
      relevant ? job.reason : 'I could learn '+action[skill]+' from '+teacher.name+'.'});
  }
  return ranked.sort((a,b)=>b.value-a.value)[0];
}
const together=(s:GameState,a:Pawn,b:Pawn) =>
  Math.hypot(a.x-b.x,a.y-b.y)<=2.9 && hasLineOfSight(s,a.x,a.y,b.x,b.y);
function release(s:GameState,w:Workshop) {
  for (const p of s.pawns) if (p.job.lesson && p.job.lesson===w.lesson?.id) {
    p.job={type:'idle',label:'Idle'};
    p.idleWaitUntil=0;
  }
  w.lesson=undefined;
}
function finish(s:GameState,w:Workshop,lesson:Lesson,p:Pawn,q:Pawn) {
  const {skill,decision,plan} = lesson;
  const before = p.skills[skill];
  // The practice session must physically finish. Use the same daily cap as work.
  const improved = !!learnFromWork(s,p,skill,.54,undefined,q);
  const beforeRest=q.rest;
  q.rest=Math.max(0,q.rest-2);
  p.social=Math.min(100,(p.social??75)+8);
  q.social=Math.min(100,(q.social??75)+5);
  const reverse = q.origin?.mentorId===p.id;
  const due=!w.favors[p.id] && !reverse ? 'I owe '+q.name+' a lesson.' : undefined;
  const effect=emitLiving(s,{kind:'effect',action:'train',plan,decision,actor:p.id,other:q.id,
    knownBy:[p.id,q.id],x:p.x,y:p.y,target:p.id+'-'+skill,
    text:improved ? skillNames[skill]+' '+before+' → '+p.skills[skill]+' · '+(reverse?'My pupil taught me.':due??'Thanks, '+q.name+'.') :
      due ? skillNames[skill]+' is hard. '+due : 'Finished '+action[skill]+' with '+q.name+'. Still tricky.',
    before:JSON.stringify({skill:before,tutorRest:beforeRest}),after:JSON.stringify({skill:p.skills[skill],tutorRest:q.rest}),
    next:due??(improved?'Try '+action[skill]+' on my own.':'Consider a different drill next time.')});
  if (w.favors[q.id]?.teacher===p.id) delete w.favors[q.id];
  if (!w.favors[p.id]) w.favors[p.id]={teacher:q.id,effect};
  const personal=s.care?.personal;
  if (skill==='intellectual' && personal?.study?.student===p.id && personal.study.teacher===q.id) delete personal.study;
  w.last[q.id]=w.last[p.id]=s.day;
  w.results[p.id]={skill,day:s.day,success:improved};
  const r=pendingRequest(s);
  if(r&&r.skill===skill&&r.teacher===q.id&&r.student===p.id)
    r.result={day:s.day,before,after:p.skills[skill]};
  remember(s,p,q,effect,q.name+' taught me '+action[skill]+'.'+(reverse?' I used to teach them.':''),improved?2:1);
  release(s,w);
}

// Never interrupt an order. Choose only a pair that has finished its current
// task, can see each other and can afford six seconds away from work.
export function stepWorkshop(s:GameState) {
  let w=s.workshop;
  if (!handsFreeActive(s)) {
    if (w?.lesson) release(s,w);
    return;
  }
  w ??= s.workshop={next:0,last:{},favors:{},results:{}};
  if (s.gameTime<w.next && !w.lesson) return;
  const index=getColonyIndex(s);
  const urgent = index.burningTiles.length || s.pawns.some(p=>!p.dead && (p.faction==='colony' ?
    p.downed || p.bleeding>0 : (p.faction==='raider'||p.faction==='animal') && !p.downed && !p.fleeing));
  if (w.lesson) {
    const l=w.lesson;
    const p=s.pawns.find(p=>p.id===l.student), q=s.pawns.find(p=>p.id===l.teacher);
    if (urgent || !p || !q || p.job.lesson!==l.id || q.job.lesson!==l.id ||
        !canAttend(s,p) || !canAttend(s,q) || !together(s,p,q)) {
      release(s,w);
      w.next=s.gameTime+8;
      return;
    }
    for (const a of [p,q]) {
      const b=a===p?q:p;
      a.facing=Math.atan2(b.y-a.y,b.x-a.x);
      a.job.progress=s.gameTime-l.start;
    }
    if (s.gameTime-l.start>=6) finish(s,w,l,p,q);
    return;
  }
  w.next=s.gameTime+.85;
  if (urgent || s.gameTime<15 || s.hour<6 || s.hour>22 || index.blueprints.length ||
      index.designations.chop.length || getAmbientTemperature(s)<3 ||
      (s.campLife?.arc && ['decide','deliver','recover'].includes(s.campLife.arc.stage))) return;
  const q=s.living?.readiness?.quarry;
  const ready = s.pawns.filter(p=>p.id!==q?.worker && p.id!==q?.wood && p.id!==q?.food && !p.job.care && canAttend(s,p) && !p.path.length &&
    (p.job.type==='idle' || p.job.type==='hearth' || p.job.type==='recreation' || (p.job.type==='socialize' && !p.job.lesson)) && w!.last[p.id]!==s.day)
    .sort((a,b)=>(w!.last[a.id]??0)-(w!.last[b.id]??0)||a.id.localeCompare(b.id));
  const pairRequest=matchingRequest(s);
  if(pairRequest && ready.includes(pairRequest.student) && ready.includes(pairRequest.teacher) &&
      together(s,pairRequest.teacher,pairRequest.student)){
    const rank=(p:Pawn)=>p===pairRequest.student?0:p===pairRequest.teacher?1:2;
    ready.sort((a,b)=>rank(a)-rank(b));
  }
  for (const a of ready) for (const b of ready) {
    if (a===b || !together(s,a,b) || (a.job.type==='socialize' && a.job.targetId!==b.id) ||
        (b.job.type==='socialize' && b.job.targetId!==a.id)) continue;
    const mine=wants(s,w,a,b), theirs=wants(s,w,b,a);
    if (!mine) continue;
    const debt=w.favors[a.id];
    const favor=debt?.teacher===b.id ? debt.effect : undefined;
    const offers = theirs && {mine,theirs,favor};
    const chosen=offers ? agree(offers) : mine;
    const changed=chosen!==mine;
    const remembered=!!(changed && offers && favor && agree({...offers,favor:undefined})!==chosen);
    const student=changed?b:a, teacher=changed?a:b, skill=chosen.skill;
    const pair=[a.id,b.id];
    const plan='practice-'+s.day+'-'+a.id;
    const exchange = emitLiving(s,{kind:'fact',plan,actor:a.id,other:b.id,knownBy:pair,
      text:b.name+', can we work on '+action[mine.skill]+'?',x:a.x,y:a.y});
    const evidence=changed ? emitLiving(s,{kind:'fact',plan,actor:b.id,other:a.id,knownBy:pair,
      text:'Could we try '+action[skill]+' first? I need help.',x:b.x,y:b.y}) : exchange;
    const decision=emitLiving(s,{kind:'decision',actor:a.id,other:b.id,plan,knownBy:pair,offers,
      text:changed ? (remembered?b.name+', I owe you. Let’s work on '+action[skill]+'.':'All right. '+skillNames[skill]+' first, '+b.name+'.') :
        'I’m learning '+action[skill]+' from '+b.name+'.',
      choice:student.id+'-'+skill,causes:remembered?[exchange,evidence,favor!]:[...new Set([exchange,evidence])],
      why:remembered?b.name+' taught me. I can put off '+action[mine.skill]+' to return the favor.':chosen.reason,alternative:changed?mine.reason:theirs?.reason??'Rest instead',
      next:changed?'Teach '+action[skill]+' before my own practice.':'Try '+action[skill]+' myself.',
      debate:changed ? {speakers:pair,reporter:b.id,before:a.id+'-'+mine.skill,evidence,exchange,revision:plan+'-2'} : undefined,
      memory:remembered ? favor : chosen.memory,x:a.x,y:a.y});
    w.lesson={id:decision,plan,decision,student:student.id,teacher:teacher.id,skill,start:s.gameTime};
    for (const p of [a,b]) p.job={type:'socialize',lesson:decision,targetId:p===a?b.id:a.id,
      progress:0,progressMax:6,label:(p===student?'Learning ':'Teaching ')+action[skill]};
    w.next=s.gameTime+20;
    return;
  }
}
