import { SECONDS_PER_DAY } from '../constants';
import type { GameState, Pawn, PawnJob } from '../types';
import { emitLiving, handsFreeActive } from './living';

const shifts = {
  harvest: ['cropsHarvested','grower','growing','harvest'],
  cook: ['mealsCooked','cook','cooking','kitchen'],
  build: ['structuresBuilt','builder','construction','building work'],
  mine: ['tilesMined','miner','mining','mining'],
  research: ['researchPoints','researcher','intellectual','research'],
} as const;
type Shift = keyof typeof shifts;
type Action = {jobType:PawnJob['type'];score:number;reason:string;label:string};
export type Succession = { id:string; until:number; shift?:Shift; decision?:string; plan?:string; before?:number; done?:string };

// A witness can cover one shift the deceased actually worked. Pick only from jobs
// already offered by the ordinary scheduler, without unlocking any new role.
export function rememberVacancy(s:GameState,p:Pawn,other:Pawn) {
  if(!handsFreeActive(s) || !other.dead || !other.buried || !other.lifeStats) return;
  if(Object.values(shifts).some(([metric])=>other.lifeStats![metric]>0))
    p.vacancy={id:other.id,until:s.gameTime+2*SECONDS_PER_DAY};
}
function active(s:GameState,p:Pawn) {
  const v=p.vacancy;
  if(!v||v.done||v.until<=s.gameTime||!handsFreeActive(s)||p.downed||p.dead||p.drafted||s.defense||
    p.bleeding||p.food<35||p.rest<32||p.aim?.guided||(p.aim?.until??0)>s.gameTime)return;
  const lost=s.pawns.find(c=>c.id===v.id && c.dead && c.buried);
  if(lost?.lifeStats && p.lifeStats)return {v,lost};
}
export function weighVacancy(s:GameState,p:Pawn,options:Action[]) {
  const context=active(s,p);
  if(!context)return;
  const {v,lost}=context;
  const best=options.reduce((a,b)=>a.score>=b.score?a:b,options[0]);
  if(!best||best.score>=81)return;
  let offer;
  for(const a of options){
    const key=a.jobType as Shift;
    if(!Object.hasOwn(shifts,key)||v.shift && v.shift!==key)continue;
    const [metric,role,skill,label]=shifts[key];
    const count=lost.lifeStats![metric];
    if(!(count>0)||!p.roles[role]||p.priorities?.[role]===0)continue;
    const understaffed=!s.pawns.some(c=>c!==p&&!c.dead&&!c.downed&&c.faction==='colony'&&!c.awayOnExpeditionId&&
      c.roles[role]&&c.priorities?.[role]!==0&&c.skills[skill]>=lost.skills[skill]);
    const priority=a.score+Math.min(16,(understaffed?9:3)+Math.min(4,Math.ceil(count))+(p.passions?.[skill]??0)*2);
    if(!offer||priority>offer.priority)offer={a,priority,key,label,metric};
  }
  if(!offer||offer.priority<=best.score||best===offer.a)return;
  const {a,key,label,metric}=offer;
  a.score=Math.min(80.99,offer.priority);
  a.reason+=' · covering '+lost.name+'’s '+label;
  return (chosen:Action)=>{
    if(chosen!==a||v.decision)return;
    v.plan='succession-'+lost.id+'-'+p.id;
    v.shift=key;
    v.before=p.lifeStats![metric];
    v.decision=emitLiving(s,{kind:'decision',actor:p.id,other:lost.id,plan:v.plan,action:'succession',choice:label,
      alternative:best.label,why:a.reason,memory:'Laid '+lost.name+' to rest',
      text:p.name+' put '+best.label.toLowerCase()+' on hold to cover '+lost.name+'’s '+label+'.'});
  };
}
export function finishVacancy(s:GameState,p:Pawn,shift:Shift) {
  const v=p.vacancy;
  if(v?.shift!==shift||!v.decision||!v.plan||v.before==null||v.done)return;
  const context=active(s,p);
  if(!context)return;
  const [metric,role,,label]=shifts[shift];
  const after=p.lifeStats![metric];
  if(!p.roles[role]||p.priorities?.[role]===0||!(after>v.before))return;
  v.done=p.name+' covered '+context.lost.name+'’s '+label+'.';
  emitLiving(s,{kind:'effect',action:'succession',actor:p.id,other:v.id,plan:v.plan,decision:v.decision,
    before:String(v.before),after:String(after),target:metric,text:v.done,x:p.x,y:p.y});
}
