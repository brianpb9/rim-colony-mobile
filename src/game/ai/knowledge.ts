import { skillKeys,skillNames } from '../crew';
import { isAtCamp } from '../character/journey';
import { leadership } from '../world/leadership';
import type { GameState, Pawn, SkillKey } from '../types';

export type TeachingRequest={
  skill:SkillKey; teacher:string; student:string; sponsor:string; until:number;
  result?:{day:number;before:number;after:number};
};
const resident=(p:Pawn)=>p.faction==='colony'&&!p.dead&&isAtCamp(p);
const rival=(s:GameState,p:Pawn,q:Pawn)=>s.relationships?.[p.id]?.[q.id]?.status==='rival';
export function teachingOptions(s:GameState){
  const {mayor,steward}=leadership(s);
  const sponsor=steward??mayor;
  const people=s.pawns.filter(resident);
  if(!sponsor||!people.includes(sponsor)||sponsor.downed)return [];
  return skillKeys.flatMap(skill=>{
    const specialists=people.filter(p=>p.skills[skill]>=6);
    if(specialists.length!==1)return [];
    const teacher=specialists[0];
    if(rival(s,teacher,sponsor))return [];
    const score=(p:Pawn)=>p.skills[skill]+(p.passions?.[skill]??0)*2+
      Math.max(-2,Math.min(2,(s.relationships?.[p.id]?.[teacher.id]?.opinion??0)/25));
    const student=people.filter(p=>p!==teacher&&teacher.skills[skill]-p.skills[skill]>=2&&
        !rival(s,p,teacher)&&!rival(s,teacher,p)&&!rival(s,p,sponsor))
      .sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))[0];
    return student?[{skill,teacher,student,sponsor}]:[];
  });
}
export function pendingRequest(s:GameState){
  const r=s.workshop?.request;
  return r && !r.result && s.day<=r.until ? r : undefined;
}
export function requestTeaching(s:GameState,skill:SkillKey){
  const option=teachingOptions(s).find(o=>o.skill===skill);
  if(!option||pendingRequest(s)||s.gameOver||s.victory)return false;
  const {teacher,student,sponsor}=option;
  const w=s.workshop??={next:0,last:{},favors:{},results:{}};
  w.request={skill,teacher:teacher.id,student:student.id,sponsor:sponsor.id,until:s.day+2};
  return true;
}
export function matchingRequest(s:GameState){
  const r=pendingRequest(s);
  if(!r)return;
  const pair=teachingOptions(s).find(o=>o.skill===r.skill&&o.teacher.id===r.teacher&&
    o.student.id===r.student&&o.sponsor.id===r.sponsor);
  return pair;
}
export function teachingStatus(s:GameState){
  const r=s.workshop?.request;
  if(!r||!skillKeys.includes(r.skill))return '';
  const name=(id:string)=>s.pawns.find(p=>p.id===id)?.name??'Former resident';
  const what=skillNames[r.skill];
  if(r.result)return name(r.student)+' practiced '+what+' with '+name(r.teacher)+' · '+
    (r.result.after>r.result.before?r.result.before+' → '+r.result.after:'No level gained')+' · Day '+r.result.day;
  if(s.day>r.until)return 'The teaching request expired before a lesson finished.';
  const pair=matchingRequest(s);
  if(!pair)return 'On hold · Leadership, trust or the skill gap changed. Review your request.';
  const invitation=r.sponsor===r.teacher?name(r.teacher)+' offered to teach '+what+' to '+name(r.student):
     r.sponsor===r.student?name(r.student)+' asked '+name(r.teacher)+' for a lesson in '+what:
     name(r.sponsor)+' asked '+name(r.teacher)+' to teach '+what+' to '+name(r.student);
  return invitation+
     ' by Day '+r.until+'. '+(s.workshop?.lesson?.student===r.student && s.workshop.lesson.teacher===r.teacher &&
      s.workshop.lesson.skill===r.skill?'Lesson in progress.':'Waiting for a safe break together.');
}
