import { availableForAssignment } from '../character/journey';
import { hasLineOfSight } from '../engine';
import { mealHeld } from '../story/campLife';
import type { GameState, Pawn, Tile } from '../types';
import { emitLiving, handsFreeActive } from './living';

type Task='cook'|'harvest';
export type Pantry = {
  measuredDay:number;
  used:number;
  start:number;
  expected:number;
  extra:number;
  last?:Partial<Record<Task,number>>;
};
function able(s:GameState,p:Pawn) {
  return availableForAssignment(s,p) && !p.drafted && !p.bleeding &&
    p.mentalBreakUntil<=s.gameTime && !p.carrying && p.job.type!=='sleep';
}
function cook(p:Pawn) {
  return p.roles.cook && p.priorities?.cook!==0;
}

// Meal count is from the ledger, not unharvested plants. Count only unlocked
// servings, with a conservative *separate* ceiling if someone can cook today.
export function foodOutlook(s:GameState) {
  const crew=s.pawns.filter(p=>availableForAssignment(s,p));
  const cooks=crew.filter(p=>cook(p)&&able(s,p));
  const capacity=cooks.reduce((n,p)=>n+Math.floor((1+p.skills.cooking*.08)*12/3.2),0);
  const prepared=Math.max(0,s.resources.meal-mealHeld(s));
  const mouths=crew.length;
  const target=mouths*2+(s.pantry?.extra??0);
  return {prepared,target,cooks,capacity,
    possible:prepared+Math.min(capacity,Math.floor(s.resources.raw_food/2)),
    reserve:prepared<target,short:prepared<mouths};
}
export function notePortion(s:GameState) {
  if(!handsFreeActive(s)) return;
  const data=s.pantry??={measuredDay:s.day,start:s.gameTime,used:0,expected:foodOutlook(s).target,extra:0};
  if(s.day!==data.measuredDay) {
    const n=foodOutlook(s);
    if(s.gameTime-data.start>=80) data.extra=Math.max(0,Math.min(3,data.extra+
      (data.used>data.expected||n.short ? 1 : data.used+1<data.expected ? -1 : 0)));
    data.expected=foodOutlook(s).target;
    data.measuredDay=s.day;
    data.start=s.gameTime;
    data.used=0;
  }
  data.used++;
}
export function provisionPriority(s:GameState,p:Pawn,task:Task) {
  if(!handsFreeActive(s) || !able(s,p))return 0;
  const n=foodOutlook(s);
  if (task==='cook') return n.short ? 13 : n.reserve ? 6 : 0;
  if (!n.cooks.length || s.resources.raw_food<2 || n.possible<n.target) return 17;
  if (n.reserve && n.cooks.length===1 && n.cooks[0]===p) return -13;
  return 0;
}

// Called only after the utility winner has a path. Tag a single real shift,
// not each recipe, and don't claim the harvest until its transfer succeeds.
export function beginProvision(s:GameState,p:Pawn,task:Task,t:Tile) {
  if(!handsFreeActive(s) || !able(s,p))return;
  const n=foodOutlook(s);
  const data=s.pantry??={measuredDay:s.day,start:s.gameTime,used:0,expected:n.target,extra:0};
  const last=data.last??={};
  if(last[task]===s.day || (task==='cook' && n.prepared>=n.target+3) ||
    (task==='harvest' && s.resources.raw_food>=n.target*4))return;
  const plan=task+'-'+s.day;
  const actor=p.id;
  const at={x:t.x,y:t.y};
  const gather=task==='harvest';
  const hasReport=gather && Math.hypot(p.x-t.x,p.y-t.y)<6 && hasLineOfSight(s,p.x,p.y,t.x+.5,t.y+.5);
  const fact=emitLiving(s,{kind:'fact',actor,plan,...at,
    text:hasReport ? (t.natural==='crop_rice'?'The rice is ready.':'The berries are ripe.') :
      n.prepared+' meals ready. We aim for '+n.target+'.'});
  const choice=gather ? 'harvest' : 'cook';
  const why=gather ? n.cooks.length===0?'No cook free. Gather food we can eat raw.':'Harvest before another round of planting.' :
    n.short?'Fewer meals than people. Cook from stock first.':data.extra?'We ran closer to the limit than expected.':'Keep a second serving for each of us.';
  p.job.provision=emitLiving(s,{kind:'decision',actor,plan,choice,why,causes:[fact],...at,
    text:gather ? s.resources.raw_food<2?'I’ll gather food before we cook.':'I’ll bring in the harvest.' :
      n.short?'I’ll make a meal before the next shift.':data.extra?'We ran short. I’ll cook extra.':'I’ll cook ahead for the crew.',
    alternative:gather?'Wait for more to ripen.':'Leave the ingredients raw.',
    next:gather?'Bring food back for supper.':'Check the stock after supper.'});
  p.job.shiftPlan=plan;
  last[task]=s.day;
}
export function finishProvision(s:GameState,p:Pawn,task:Task,amount:number) {
  const {provision,shiftPlan}=p.job;
  if (!handsFreeActive(s) || !provision || !shiftPlan) return;
  const cook=task==='cook';
  const target=cook?'meal':'raw_food';
  const total=s.resources[target];
  emitLiving(s,{actor:p.id,kind:'effect',plan:shiftPlan,decision:provision,action:'provision',target,
    before:String(total-amount),after:String(total),x:p.x,y:p.y,
    text:cook?'One hot meal ready. '+total+' in store.':'Brought in '+amount+' food. '+total+' in store.'});
}
