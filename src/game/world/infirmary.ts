import { getColonyIndex } from '../colonyIndex';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { isResting, tryRestAt } from '../character/rest';
import { SECONDS_PER_DAY } from '../constants';
import type { BodyPartSlot, BodyPartState, GameState, Pawn } from '../types';

const limbs=['left_arm','right_arm','left_leg','right_leg'] as const;
type Limb=typeof limbs[number];
type Wound={
  id:string; slot:Limb; exposure:number; severity:number; immunity:number;
  settled?:'scar'|'immune';
};
export interface InfirmaryState {
  version:1;
  hour:number;
  wounds:Wound[];
  notes:string[];
}

function value(n:number,max:number) {
  return Number.isFinite(n) && n>=0 && n<=max;
}
export function infirmaryView(s:GameState):InfirmaryState {
  const l=s.infirmary;
  if(l?.version===1 && Number.isSafeInteger(l.hour) && Array.isArray(l.notes) &&
    l.notes.length<=12 && l.notes.every(x=>typeof x==='string') &&
    Array.isArray(l.wounds) && l.wounds.every(w=>w && typeof w.id==='string' &&
      limbs.includes(w.slot) && value(w.exposure,60) && value(w.severity,100) &&
      value(w.immunity,100) && (!w.settled || ['immune','scar'].includes(w.settled)))) return l;
  return {version:1,hour:-1,wounds:[],notes:[]};
}

export const limbName=(slot:BodyPartSlot)=>slot.replace('_',' ');
const serious=(part:BodyPartState)=>part.hp<part.maxHp && (part.status==='wounded'||part.status==='critical');
const open=(part:BodyPartState)=>serious(part) && !part.treated && part.bleeding>0;
const local=(p:Pawn)=>p.faction==='colony' && !p.dead && isAtCamp(p);
function care(s:GameState,p:Pawn) {
  const tile=s.tiles[Math.floor(p.y)]?.[Math.floor(p.x)];
  const rest=isResting(p);
  const bed=rest && p.job.targetX===tile?.x && p.job.targetY===tile?.y &&
    tile?.structure?.type==='med_bed' && tile.structure.hp>0 && !tile.fire && tile.designation!=='deconstruct';
  return {rest,bed,dirty:(tile?.filth??0)>=.4};
}

function note(s:GameState,p:Pawn,slot:Limb,text:string) {
  const notes=s.infirmary!.notes;
  notes.unshift('D'+s.day+' · '+p.name+' · '+limbName(slot)+' · '+text);
  if(notes.length>12)notes.length=12;
}
function discomfort(s:GameState,p:Pawn,scar:boolean) {
  const id='wound_fever';
  const t={
    id,label:scar?'Sore after infection':'Fighting a wound infection',
    moodDelta:scar?-6:-3,expiresAt:s.gameTime+SECONDS_PER_DAY*(scar ? .5 : .25),
  };
  const old=p.thoughts.find(x=>x.id===id);
  if(!old) p.thoughts.push(t);
  else if(old.expiresAt<=s.gameTime || t.moodDelta<=old.moodDelta)Object.assign(old,t);
}

/** Separate from general illness. A wound never replaces a disease or drains HP.
 * Check one hour once, including after loading a paused save. */
export function stepInfirmary(s:GameState) {
  if (s.gameOver||s.victory)return;
  const hour=(s.day-1)*24+Math.floor(s.hour);
  const ledger=s.infirmary=infirmaryView(s);
  if(ledger.hour>=hour)return;
  ledger.hour=hour;
  const next:Wound[]=[];
  for(const p of s.pawns) {
    if(p.dead||p.faction!=='colony'||!p.bodyParts)continue;
    if(!isAtCamp(p)) {
      for (const w of ledger.wounds) if(w.id===p.id) next.push(w);
      continue;
    }
    let fatigue=0;
    for(const slot of limbs) {
      const part=p.bodyParts[slot];
      if(!part) continue;
      let w=ledger.wounds.find(x=>x.id===p.id&&x.slot===slot);
      if(!w && !open(part) && !part.infected)continue;
      // Observation ends when the wound closes. One wound can scar only
      // once even when the original injury takes several days to heal.
      if(part.status==='healthy'||part.hp>=part.maxHp||w?.settled&&!open(part)) {
        if(part.infected)note(s,p,slot,'Wound closed.');
        part.infected=false;
        continue;
      }
      if(w?.settled) {next.push(w);continue;}
      const c=care(s,p);
      if(!w) w={id:p.id,slot,exposure:part.infected?60:0,severity:part.infected?20:0,immunity:0};
      if(!w.severity) {
        if(!open(part)) continue;
        const base=part.status==='critical'?16:11;
        const gain=Math.max(0,base+(c.dirty?6:0)-(c.bed?16:c.rest?4:0));
        w.exposure=Math.max(0,Math.min(60,w.exposure+gain-(c.bed?6:0)));
        if(w.exposure>=60) {
          part.infected=true;
          w.severity=20;
          note(s,p,slot,'Infection began after prolonged exposure.');
          discomfort(s,p,false);
        }
        if(w.exposure>0) next.push(w);
        continue;
      }
      const treated=part.treated || !serious(part);
      const growth=(treated?4:13)+(c.dirty?3:0);
      const resistance=6+(treated?16:0)+(c.bed?18:c.rest?6:0)+(p.food>40 && p.rest>35?3:0);
      w.severity=Math.min(100,w.severity+growth);
      w.immunity=Math.min(100,w.immunity+resistance);
      if(w.immunity>=100) {
        w.settled='immune';
        part.infected=false;
        note(s,p,slot,'Immunity won. No new scar.');
      } else if(w.severity>=100) {
        w.settled='scar';
        part.infected=false;
        const name='Infection scar · '+limbName(slot);
        const scars=p.scars??=[];
        if(!part.scarred && !scars.includes(name) && scars.length<3) scars.push(name);
        part.scarred=true;
        fatigue=8;
        discomfort(s,p,true);
        note(s,p,slot,'Infection left a scar. Soreness for 12 hours.');
      } else {
        part.infected=true;
        discomfort(s,p,false);
        if(!c.rest)fatigue=Math.max(fatigue,1);
      }
      if(!w.settled || open(part))next.push(w);
    }
    // Several injured limbs still cost at most one fatigue penalty per hour.
    if(fatigue && !p.downed && !p.drafted) p.rest=Math.max(0,p.rest-fatigue);
  }
  ledger.wounds=next;
}

export function woundTriage(s:GameState) {
  const ledger=infirmaryView(s);
  return s.pawns.filter(local).map(p=>{
    const c=care(s,p);
    const wounds=limbs.flatMap(slot=>{
      const part=p.bodyParts?.[slot];
      if(!part)return [];
      const w=ledger.wounds.find(x=>x.id===p.id && x.slot===slot);
      if(!serious(part)&&!part.infected&&!w)return [];
      return [{slot,part,w,open:open(part)}];
    });
    const active=wounds.filter(x=>x.part.infected);
    const openWounds=wounds.filter(x=>x.open);
    const immediate=p.bleeding>0 && (p.hp/p.bleeding<=10 || p.hp<=p.maxHp*.2);
    const risk=immediate?6:p.bleeding>0?5:p.downed?4:active.length?3:openWounds.length||p.illness?2:
      p.hp<p.maxHp || Object.values(p.bodyParts??{}).some(t=>t.status!=='healthy')?1:0;
    const severity=active.reduce((n,x)=>Math.max(n,x.w?.severity??0),0);
    return {p,wounds,...c,risk,severity};
  }).filter(a=>a.risk>0).sort((a,b)=>b.risk-a.risk ||
    (a.p.bleeding>0 && b.p.bleeding>0?a.p.hp/a.p.bleeding-b.p.hp/b.p.bleeding:0) ||
    b.severity-a.severity || a.p.hp/a.p.maxHp-b.p.hp/b.p.maxHp);
}

export function canAskForBed(s:GameState,p:Pawn) {
  return !s.gameOver && !s.victory && availableForAssignment(s,p) && !p.carrying &&
    !p.drafted && !p.mentalBreakType && !p.bleeding && p.job.type==='idle' &&
    !p.path.length && p.job.targetX===undefined &&
    (p.hp<p.maxHp || !!p.illness || Object.values(p.bodyParts??{}).some(t=>t.status!=='healthy'));
}

export function requestMedicalRest(s:GameState,id:string) {
  const p=s.pawns.find(x=>x.id===id);
  if(!p || !canAskForBed(s,p))return false;
  const dist=(t:{x:number;y:number})=>Math.hypot(t.x+.5-p.x,t.y+.5-p.y);
  const beds=[...(getColonyIndex(s).structureTiles.med_bed??[])].sort((a,b)=>dist(a)-dist(b));
  return beds.some(t=>t.designation!=='deconstruct' && tryRestAt(s,p,t));
}
