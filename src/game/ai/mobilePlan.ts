import { SECONDS_PER_DAY } from '../constants';
import type { GameState, Pawn } from '../types';
import { acceptPlanAdvice, planAdviceStatus, briefFor, clearAdvice, crewFor, planOpportunity, weighAdvice, type Action, type Brief } from './adviser';
import { handsFreeActive } from './living';

type Job=Brief['options'][number]['job'];
export const jobNames:Record<Job,string>={
  build:'Build',cook:'Cook',harvest:'Harvest',mine:'Mine',research:'Research',chop:'Chop',
};
export const crewRules={
  local:'Local AI',
  skilled:'Highest skill first',
  rested:'Most rested first',
  balanced:'Balance skill, rest and food',
};
type Rule=keyof typeof crewRules;
export const apps={
  ChatGPT:'https://chatgpt.com/',
  Grok:'https://grok.com/',
  Gemini:'https://gemini.google.com/app',
  Claude:'https://claude.ai/new',
} as const;
export type Provider=keyof typeof apps;
type Profile=ReturnType<typeof crewFor>[number][number];

export function jobCode(raw:string):Job[]|undefined {
  // Never interpret a model's reply as executable text, a URL or an instruction.
  if(typeof raw!=='string'||raw.length>80||!/^[a-zA-Z0-9 \r\n\t]+$/.test(raw))return;
  const [prefix,...words]=raw.trim().toLowerCase().split(/\s+/);
  if(prefix!=='rf1'||!words.length||words.length>6||new Set(words).size!==words.length||
    !words.every(w=>Object.hasOwn(jobNames,w)))return;
  return words as Job[];
}
export function crewCode(raw:string):Rule|undefined {
  if(typeof raw!=='string'||raw.length>32)return;
  const matched=/^crew1[ \t]+(skilled|rested|balanced)$/i.exec(raw.trim());
  return matched?.[1].toLowerCase() as Rule|undefined;
}
export function strategyBrief(s:GameState,role:'jobs'|'crew'){
  const b=briefFor(s);
  const task=role==='jobs'
    ? 'Prioritize routine jobs for a survival colony. Return a single line starting RF1 followed by one to six distinct jobs, most important first. Allowed words: build cook harvest mine research chop. Example: RF1 harvest cook build. Unavailable jobs are skipped.'
    : 'Choose a worker rule for routine jobs from equally authorized colonists. Reply exactly CREW1 skilled (highest skill), CREW1 rested (highest rest), or CREW1 balanced (skill, rest and food). Anonymous candidates appear in the same order as job options. No names or IDs.';
  const totals=role==='jobs'?b:{...b,candidates:crewFor(s,b)};
  return task+' This preference lasts up to three in-game days. Priority 1 is highest. Jobs can change. If there are no options now, plan ahead. No explanation or formatting. '+JSON.stringify(totals);
}
function preferred(row:Profile[],rule:Rule){
  if(rule==='local')return 0;
  const value=(p:Profile)=>rule==='skilled'?p.skill:rule==='rested'?p.rest:p.skill*5+(p.rest+p.food)/2;
  return row.reduce((best,p,i)=>value(p)>value(row[best])?i:best,0);
}
interface Plan {
  grant:number;
  order:Job[];
  crew:Rule;
  until:number;
  next:number;
  state:string;
  suggestions:number;
  completed:number;
  result?:string;
}
const plans=new WeakMap<GameState,Plan>();
export function planAllowed(s:GameState) {
  return !!s.autopilot?.enabled && handsFreeActive(s);
}
export function stopMobilePlan(s:GameState){
  const p=plans.get(s);
  plans.delete(s);
  // A separate one-off reply may have replaced our suggestion. Leave it alone.
  if(p&&planAdviceStatus(s,p)?.ours)clearAdvice(s);
}
export function mobilePlanStatus(s:GameState){
  const p=plans.get(s);
  if(!p)return;
  if(!planAllowed(s)||s.living?.sessions!==p.grant||s.gameTime>=p.until){
    stopMobilePlan(s);
    return;
  }
  return p;
}
export function mobilePlanActive(s:GameState){
  return !!mobilePlanStatus(s);
}
export function applyMobilePlan(s:GameState,orderText:string,crewText?:string,days=3){
  const order=jobCode(orderText);
  const crew=crewText===undefined?'local':crewCode(crewText);
  if(!order||!crew||!planAllowed(s)||!s.living||![1,2,3].includes(days)||mobilePlanActive(s))return false;
  plans.set(s,{grant:s.living.sessions,order,crew,until:s.gameTime+days*SECONDS_PER_DAY,
    next:s.gameTime,state:'Waiting for safe routine work.',suggestions:0,completed:0});
  tickMobilePlan(s);
  return true;
}

// Frame sampling gives an early preview. At the real decision point only
// valid, unclaimed offers on this worker's actual menu can receive a bonus.
export function weighShiftPlan(s:GameState,worker:Pawn,offers:Action[]){
  const p=mobilePlanStatus(s);
  if(!p)return weighAdvice(s,worker,offers);
  const live=planAdviceStatus(s,p);
  if(live&&!live.done){
    if(!live.ours)return weighAdvice(s,worker,offers);
    if(live.started)return;
  }
  const opportunity=planOpportunity(s,worker,offers,p.order,row=>preferred(row,p.crew));
  if(!opportunity)return;
  const {brief,index,job,worker:idx}=opportunity;
  const reason='Shift plan · '+jobNames[job]+' · '+crewRules[p.crew];
  if(!acceptPlanAdvice(s,brief,index,reason,idx,p))return;
  if(!live?.ours||live.done||live.job!==job||live.worker!==worker)p.suggestions++;
  p.next=s.gameTime+12;
  p.state='Suggested '+jobNames[job].toLowerCase()+' for '+worker.name+'.';
  return weighAdvice(s,worker,offers);
}

// Remains local after the manual exchange. Re-evaluate current candidates and
// permissions each time. No network, saved grant, queued orders or direct jobs.
export function tickMobilePlan(s:GameState) {
  const p=mobilePlanStatus(s);
  if(!p||s.gameTime<p.next)return;
  p.next=s.gameTime+3;
  const live=planAdviceStatus(s,p);
  if(live&&!live.done){
    if(!live.ours){
      p.state='Waiting for an earlier suggestion.';
      return;
    }
    if(live.started){
      p.state='The selected shift is in progress.';
      return;
    }
    clearAdvice(s);
  }
  const brief=briefFor(s);
  if(brief.meals<brief.crew*2||brief.wood<(s.autonomy?.policy.reserve??0)){
    p.state='Restoring food and wood reserves first.';
    return;
  }
  const job=p.order.find(j=>brief.options.some(o=>o.job===j));
  if(!job||brief.options.length<2){
    p.state='Waiting for two safe options and a matching job.';
    return;
  }
  const index=brief.options.findIndex(o=>o.job===job);
  const row=crewFor(s,brief)[index];
  if(!row?.length)return;
  const worker=preferred(row,p.crew);
  const reason='Shift plan · '+jobNames[job]+' · '+crewRules[p.crew];
  if(acceptPlanAdvice(s,brief,index,reason,worker,p)){
    p.suggestions++;
    p.next=s.gameTime+12;
    p.state='Suggested '+jobNames[job].toLowerCase()+' from '+brief.options.length+' safe options.';
  }else p.state='Conditions changed. Local AI continues.';
}
