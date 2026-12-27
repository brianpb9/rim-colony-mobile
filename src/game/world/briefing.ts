import { projectLabel } from '../ai/planTypes';
import { hostile } from '../ai/attack';
import { getPawnJourney, hasArrived, isAtCamp } from '../character/journey';
import { restJobLabel } from '../character/rest';
import { isKit, kitPatterns } from '../character/wardrobe';
import { getColonyIndex } from '../colonyIndex';
import { SECONDS_PER_DAY, WEAPONS } from '../constants';
import { mealHeld } from '../story/campLife';
import type { GameState, Pawn } from '../types';
import { beliefState, causes } from './beliefs';
import { economyView, livelihoodOf } from './economy';
import { woundTriage } from './infirmary';
import { hearing, household, testimony } from './legacyPolitics';

export const sections=['Households','Economy','Beliefs','Infirmary'] as const;
export type Section=0|1|2|3;
export type BriefItem={
  id:string;
  title:string;
  label:string;
  detail:string;
  note?:string;
  rank:number;
  section?:Section;
  point?:{x:number;y:number;label:string};
};
const pct=(n:number)=>Math.round(Math.max(0,Math.min(100,n)))+'%';
const asHours=(s:GameState,t:number)=>Math.max(0,Math.ceil((t-s.gameTime)*24/SECONDS_PER_DAY));
function equipped(p:Pawn) {
  const gear=[p.weapon==='fists'?'Unarmed':WEAPONS[p.weapon]?.name];
  if (p.hasArmor) gear.push('Armor');
  if (p.worn) gear.push('Coat '+pct(p.worn.condition));
  if (isKit(p.workGear?.kind)) gear.push(kitPatterns[p.workGear.kind].name);
  return gear.filter(Boolean).join(' · ');
}
function status(p:Pawn) {
  const trend=p.targetMood-p.mood;
  const change=trend>=2?' rising':trend<=-2?' falling':'';
  return 'Food '+pct(p.food)+' · Rest '+pct(p.rest)+' · Mood '+pct(p.mood)+change;
}
const stages=['Well','Recovering','Needs care','Infection','Downed','Bleeding','Critical'];

// A read-only view of the current save, never a second alert queue. The panel
// can open before the first hourly update or while an old colony is paused.
export function briefingFor(s:GameState) {
  const now:BriefItem[]=[],people:BriefItem[]=[],watch:BriefItem[]=[];
  const crew=s.pawns.filter(p=>p.faction==='colony' && !p.dead);
  const away=(p:Pawn)=>!isAtCamp(p) || !!s.activeExpeditions?.some(e=>e.pawnIds.includes(p.id)) ||
    (s.firstLight?.choiceMade==='send_scout' && !s.firstLight.scoutReturned && s.firstLight.scoutPawnId===p.id);
  const present=(p:Pawn)=>!away(p) && hasArrived(s,p);
  const home=crew.filter(present);
  const current=(id?:string)=>home.find(p=>p.id===id);
  const point=(x:number,y:number,label:string)=>Number.isFinite(x) && Number.isFinite(y) &&
    x>=0 && y>=0 && x<s.width && y<s.height ? {x,y,label}:undefined;
  const locate=(p?:Pawn)=>p && present(p)?point(p.x,p.y,'Find '+p.name):undefined;
  const patients=woundTriage(s).filter(x=>home.includes(x.p));
  for (const {p,risk,severity,wounds,bed} of patients) {
    const health=[Math.ceil(p.hp)+' of '+p.maxHp+' HP'];
    if (p.downed) health.push('Downed');
    if (p.bleeding>0) health.push('Losing '+p.bleeding.toFixed(2)+' HP per second');
    if (p.illness) health.push(p.illness.name+' '+pct(p.illness.severity*100));
    if (wounds.some(w=>w.part.infected)) health.push('Wound infection'+(severity?' '+pct(severity):''));
    if (bed) health.push('In medical bed');
    now.push({id:'patient-'+p.id,title:p.name+' · '+stages[risk],label:risk>=4||severity>=70?'Urgent':'Care',
      rank:risk>=4?100+risk:severity>=70?94:60+risk,detail:health.join(' · '),
      note:s.resources.medicine<1?'No medicine in stock.':'Review triage and available treatment.',section:3,point:locate(p)});
  }
  const idx=getColonyIndex(s);
  const fire=idx.fireTiles.find(t=>t.fire);
  if (fire) now.push({id:'fire',rank:99,label:'Urgent',title:'Fire on the map',
    detail:idx.fireTiles.length+' burning '+(idx.fireTiles.length===1?'tile':'tiles')+'. Check the area before sending help.',
    point:point(fire.x+.5,fire.y+.5,'Show fire')});
  const attacks=s.pawns.filter(hostile);
  if (attacks.length) {
    const threat=attacks[0];
    now.push({id:'attack',rank:98,label:'Urgent',title:attacks.length===1?'Hostile in sight':attacks.length+' hostiles in sight',
      detail:s.pendingRaidNegotiation?'Raid terms are waiting for your decision.':'Check positions and cover before sending anyone outside.',
      point:point(threat.x,threat.y,'Show threat')});
  }
  const meals=Math.max(0,Math.floor(s.resources.meal)-mealHeld(s));
  const hungry=home.filter(p=>p.food<=25).sort((a,b)=>a.food-b.food);
  if (home.length && (meals<home.length || hungry.length)) {
    const empty=!meals && s.resources.raw_food<1;
    now.push({id:'food',rank:empty?96:hungry.length?78:48,label:empty?'Urgent':'Food',
      title:empty?'Pantry empty':hungry.length?hungry[0].name+' is hungry':'Less than one meal each',
      detail:meals+' available meals · '+Math.floor(s.resources.raw_food)+' raw food · '+home.length+' at camp.',
      note:hungry.length?status(hungry[0]):'Check harvests and cooking before the next shift.',point:locate(hungry[0])});
  }
  const beliefs=beliefState(s), movement=beliefs?.movement;
  if (movement) {
    const speaker=current(movement.speaker);
    const truce=movement.accord && !movement.accord.broken && movement.accord.until>s.gameTime;
    const rebellion=movement.stage==='rebellion' && !truce;
    now.push({id:'voices',rank:rebellion?91:73,label:rebellion?'Urgent':truce?'Truce':'Petition',
      title:causes[movement.cause].name,detail:(speaker?speaker.name+' speaks for ':'')+movement.members.length+' residents. '+
        (truce?'Truce ends in '+asHours(s,movement.accord!.until)+' hours.':rebellion?'A rebellion is active.':'A petition is open.'),
      note:causes[movement.cause].fix,section:2,point:locate(speaker)});
  }
  const ledger=economyView(s);
  const poor=home.filter(p=>livelihoodOf(s,p).poor);
  if (poor.length) now.push({id:'hardship',rank:68,label:'Hardship',title:poor.map(p=>p.name).join(', '),
    detail:'Check the food supply and who can afford the stall price.',
    note:ledger.budget+' Silver in wages · '+ledger.price+' Silver per drink.',point:locate(poor[0]),section:1});
  const family=household(s);
  const h=hearing(s,family);
  if (h) {
    const time=asHours(s,h.q.due);
    const split=h.q.state==='split';
    const claim=h.account?.hops ? (h.account.check==='refuted'?'Refuted claim':h.account.check==='confirmed'?'Confirmed':'Hearsay')+
      ' · “'+testimony(h.a,h.t,h.account.claim)+'”':undefined;
    now.push({id:'challenge-'+h.q.id,rank:time<=6?88:75,label:split?'Recall':'Hearing',
      title:h.a.name+' challenged '+h.t.name,detail:(split?'Recall window':'Time to hearing')+' · '+time+' hours. '+h.q.cause,
      note:claim ?? (h.ally?h.ally.name+' is the deciding voter.':undefined),section:0,point:locate(h.a)});
  }
  const ward=family.ward;
  const pledge=family.pledge;
  const candidate=current(pledge?.member);
  if (candidate && pledge) now.push({id:'public-pledge',rank:57,label:'Pledge',title:candidate.name+' needs a promotion',
    detail:asHours(s,pledge.due)+' hours to earn the next rank. A missed pledge may trigger a challenge.',
    section:0,point:locate(candidate)});
  if (ward) now.push({id:'school',rank:ward.terms===3?59:22,label:'Relay school',title:ward.name+
    (ward.terms===3?' can graduate':' · '+ward.terms+' of 3 terms'),section:0,point:locate(current(ward.parent)),
    detail:ward.terms===3?'Review beds, meals and the homecoming invitation.':
      'Next term in '+asHours(s,ward.next)+' hours. '+ward.lessons+' field lessons.'});
  for (const p of home) {
    if (!p.downed && (p.mood<25 || p.rest<=20)) now.push({id:'strain-'+p.id,rank:56,
      label:'Wellbeing',title:p.name+(p.mood<25?' · Low mood':' · Exhausted'),detail:status(p),
      note:restJobLabel(p),point:locate(p),section:2});
  }
  for (const project of s.autonomy?.projects ?? []) {
    if (!['proposed','blocked','building','gathering'].includes(project.status)) continue;
    const site=project.site;
    now.push({id:'project-'+project.id,rank:project.status==='blocked'?50:project.status==='proposed'?42:30,
      label:'Project',title:projectLabel(project)+' · '+project.status,
      detail:project.blocked || project.reason || 'Open Plans from camp to review the project.',
      note:project.status==='building'?project.completed+' of '+project.total+' tasks complete.':undefined,
      point:site?point(site.x+.5,site.y+.5,'Show site'):locate(current(project.proposerId))});
  }
  if (home.length && idx.shelteredBeds<home.length) now.push({id:'shelter',rank:35,label:'Shelter',title:'Beds under cover',
    detail:idx.shelteredBeds+' sheltered beds for '+home.length+' residents. '+idx.blueprintBeds+' beds planned.',
    note:'Use Build to place beds in an enclosed room.',point:locate(home.find(p=>p.job.type==='sleep') ?? home[0])});
  now.sort((a,b)=>b.rank-a.rank);
  for (const p of crew) {
    const patient=patients.find(row=>row.p===p);
    const job=away(p)?getPawnJourney(s,p)?.summary??'Away on expedition':!present(p)?'On the way':p.downed?'Downed':restJobLabel(p);
    people.push({id:'person-'+p.id,title:p.name+' · '+p.trait,label:patient?stages[patient.risk]:present(p)?'At camp':away(p)?'Away':'Arriving',
      rank:patient?.risk??0,detail:job+(present(p)?'. '+status(p):''),note:equipped(p),point:locate(p),section:patient?3:undefined});
  }
  people.sort((a,b)=>b.rank-a.rank);
  // Never use old scene coordinates to locate a person who has left camp.
  const events=Array.isArray(s.living?.events)?s.living.events:[];
  for (const e of events.slice(-12).reverse()) {
    if (!e || typeof e.text!=='string' || !e.text || !Number.isFinite(e.sim) || e.sim>s.gameTime) continue;
    const actor=s.pawns.find(p=>p.id===e.actor)??s.memorials?.find(m=>m.id===e.actor);
    const age=Math.floor((s.gameTime-e.sim)*24/SECONDS_PER_DAY);
    const cause=e.decision?events.find(item=>item?.id===e.decision && item.sim<=e.sim && item.plan===e.plan):undefined;
    const reason=e.why || cause?.why;
    watch.push({id:'event-'+e.id,rank:0,label:e.kind==='fact'?'Report':e.kind==='decision'?'Decision':'Result',
      title:(actor?.name??'Camp')+' · '+(age===0?'This hour':age===1?'1 hour ago':age+' hours ago'),
      detail:e.text,note:reason?'Why · '+reason:e.next?'Next · '+e.next:undefined,
      point:locate(current(e.actor)),section:e.plan==='beliefs'?2:typeof e.plan==='string' && e.plan.startsWith('challenge-')?0:undefined});
  }
  const urgent=now.filter(r=>r.label==='Urgent').length;
  return {now,people,watch,urgent,summary:home.length+' at camp · '+crew.filter(away).length+' away · '+meals+' meals'};
}

export function filterBriefing(items:BriefItem[],search:string) {
  const words=search.toLowerCase().trim().split(/\s+/);
  return items.filter(item=>{
    const text=[item.label,item.title,item.detail,item.note,item.section==null?'':sections[item.section]].join(' ').toLowerCase();
    return words.every(word=>text.includes(word));
  });
}
