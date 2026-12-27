import { availableForAssignment, isAtCamp } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { SECONDS_PER_DAY, TECH_TREE, TREE_WOOD } from '../constants';
import { getColonyPower } from '../engine';
import { readyToHarvest } from '../harvest';
import { canColonyReach } from '../pathfinding';
import type { GameState, Pawn, PawnJob, Tile } from '../types';
import { mayHarvest } from '../zones';
import { emitLiving, handsFreeActive } from './living';
import { projectOnHold } from './projectWork';

const jobs = {
  build: ['builder','construction','Building'],
  cook: ['cook','cooking','Cooking'],
  harvest: ['grower','growing','Harvesting'],
  mine: ['miner','mining','Mining'],
  research: ['researcher','intellectual','Research'],
  chop: ['grower','growing','Chopping'],
} as const;
type Job=keyof typeof jobs;
type Option={job:Job;skill:number;priority:number;count:number};
export type Action={jobType:PawnJob['type'];score:number;reason:string;label:string;adviserSite?:Tile};
export type Brief={day:number;crew:number;meals:number;raw:number;wood:number;steel:number;options:Option[]};
type Session={grant:number; advice?:Advice};
type Profile={skill:number;priority:number;rest:number;food:number};
type Candidate={worker:Pawn;sites:Set<string>;policy:string};
type Entry={worker:Pawn;sites:Tile[]};
type PlanOwner={completed:number;result?:string;until:number};
type Advice=Candidate & {
  owner?:PlanOwner;
  job:Job; until:number; note:string; plan:string;
  started?:{assignment:PawnJob;decision:string;plan:string};
  done?:string;
};
export type AdviceOutcome=
  | {ok:true;actor:string;actorId:string;job:Job;plan:string}
  | {ok:false;blocker:string};
type Proposal={session:Session;time:number;fingerprint:string;request:string;candidates:Candidate[][];profiles:Profile[][]};
const target=(t:Tile)=>JSON.stringify([t.x,t.y,t.blueprint?.projectId,t.blueprint?.structure,t.structure?.type,t.natural]);
function permissions(s:GameState,p:Pawn,job:Job) {
  return JSON.stringify([s.autonomy?.policy,p.roles,p.priorities,job==='research'?s.research.activeTech:null,
    s.kitchen?.order,s.weaponOrders?.items?.map(o=>o.id)]);
}

// The UI keeps the original brief until the reply arrives. A serialized copy,
// another colony and a previous mandate have no authority. Neither object is
// stored on GameState or sent as part of an option.
const sessions=new WeakMap<GameState,Session>();
const proposals=new WeakMap<Brief,Proposal>();
const bounded=(v:number,max=9999,min=0)=>Number.isFinite(v)?Math.max(min,Math.min(max,Math.floor(v))):min;
const local=(p:Pawn)=>p.faction==='colony'&&!p.dead&&isAtCamp(p);
const routine=(type:string):type is Job=>Object.hasOwn(jobs,type);
function routineRole(type:PawnJob['type']):keyof Pawn['roles']|undefined {
  if(routine(type))return jobs[type][0];
  if(type==='sow')return 'grower';
  if(type==='repair')return 'builder';
  if(type==='haul'||type==='clean')return 'hauler';
  return undefined;
}
function scoreCeiling(s:GameState,p:Pawn,bestRole:keyof Pawn['roles']) {
  if((p.priorities?.[bestRole]??2)!==1)return 78;
  const mouths=s.pawns.filter(local).length;
  return s.resources.meal>=mouths*2&&s.resources.wood>(s.autonomy?.policy.reserve??0)?85:78;
}

/** Explain the same safety gate used to generate and accept a shift. */
export function adviceHold(s:GameState) {
  if(!handsFreeActive(s))return 'Turn on Autopilot to use automatic advice.';
  if(s.defense || s.pendingRaidNegotiation || s.pawns.some(p=>
      (p.faction==='raider'||p.faction==='animal')&&!p.dead&&!p.downed&&!p.fleeing))
    return 'Threat nearby. Local AI handles combat and rescue first.';
  if(getColonyIndex(s).fireTiles.length)return 'Fire in camp. Local AI handles the emergency first.';
  if(s.pawns.some(p=>local(p)&&(p.downed || p.bleeding>0)))return 'A resident needs medical attention. Local AI handles care first.';
  if(s.pawns.some(p=>local(p)&&(p.food<15 || p.mentalBreakUntil>s.gameTime)))return 'Local AI is handling urgent needs.';
  if(s.pendingEvent)return 'Waiting for the current event to finish.';
  return '';
}
function calm(s:GameState) { return !adviceHold(s); }

function available(s:GameState,p:Pawn) {
  return availableForAssignment(s,p)&&!p.drafted&&!p.carrying&&p.food>=35&&p.rest>=35&&
    p.hp>=p.maxHp*.5&&!p.aim?.guided&&(p.aim?.until??0)<=s.gameTime&&
    !(p.vacancy&&!p.vacancy.done&&p.vacancy.until>s.gameTime)&&
    !p.mourning?.work&&!p.sewingRequest&&!p.job.shiftPlan&&
    (p.job.type==='idle'||routine(p.job.type));
}

function possible(s:GameState,job:Job) {
  const idx=getColonyIndex(s);
  const q=s.living?.readiness?.quarry;
  switch(job) {
    case 'build': return idx.blueprints.filter(t=>t.blueprint&&!projectOnHold(s,t));
    case 'cook': {
      const mouths=s.pawns.filter(p=>p.faction==='colony'&&!p.dead).length;
      if(s.kitchen?.order || s.resources.raw_food<2 || s.resources.meal>=Math.max(8,mouths*5))return [];
      return [...(idx.structureTiles.campfire??[]),
        ...(idx.structureTiles.stove??[]).filter(t=>getColonyPower(s,t).powered)];
    }
    case 'harvest': return [...new Set([...idx.designations.harvest,...idx.harvestTiles.filter(t=>t.natural==='crop_rice')])]
      .filter(t=>mayHarvest(t)&&readyToHarvest(t));
    case 'mine': return idx.designations.mine.filter(t=>t.designation==='mine'&&
      (t.natural==='rock'||t.natural==='steel_ore')&&(q?.x!==t.x||q.y!==t.y));
    case 'chop': return idx.designations.chop.filter(t=>t.designation==='chop'&&t.natural==='tree');
    case 'research': {
      const tech=TECH_TREE.find(t=>t.id===s.research.activeTech);
      return tech && !s.research.unlocked[tech.id] && !tech.requires?.some(id=>!s.research.unlocked[id])
        ? (idx.structureTiles.research_bench??[]) : [];
    }
  }
}

function inspect(s:GameState) {
  const {meal,raw_food,wood,steel}=s.resources;
  const crew=s.pawns.filter(local);
  const brief:Brief={day:bounded(s.day),crew:bounded(crew.length),meals:bounded(meal),
    raw:bounded(raw_food),wood:bounded(wood),steel:bounded(steel),options:[]};
  const choices:Entry[][]=[];
  if(calm(s))for(const job of Object.keys(jobs) as Job[]) {
    const [role,skill]=jobs[job];
    const workers=crew.filter(p=>available(s,p)&&p.roles[role]&&p.priorities?.[role]!==0);
    if(!workers.length)continue;
    const free=possible(s,job).filter(t=>!t.fire&&t.designation!=='deconstruct'&&
      !crew.some(p=>p.job.type!=='idle'&&p.job.targetX===t.x&&p.job.targetY===t.y));
    if(!free.length)continue;
    const rank=(p:Pawn)=>p.priorities?.[role]??2;
    workers.sort((a,b)=>rank(a)-rank(b)||b.skills[skill]-a.skills[skill]);
    // Keep peers at the best reachable priority. A skilled but lower-priority
    // worker cannot leapfrog the player's work schedule.
    const peers:Entry[]=[];
    for(const worker of workers) {
      if(peers.length && rank(worker)!==rank(peers[0].worker))break;
      const sites=free.filter(t=>canColonyReach(s,worker.x,worker.y,t.x,t.y,true));
      if(!sites.length)continue;
      peers.push({worker,sites});
      if(peers.length===6)break;
    }
    if(!peers.length)continue;
    const {worker,sites}=peers[0];
    const count=job==='cook'?Math.min(sites.length,Math.floor(raw_food/2)):sites.length;
    brief.options.push({job,skill:bounded(worker.skills[skill],20),priority:bounded(rank(worker),4,1),count:bounded(count,9999,1)});
    choices.push(peers);
  }
  // Keep worker identity and exact locations entirely local. Even a changed
  // target with the same aggregate count invalidates a pending reply.
  const fingerprint=JSON.stringify([brief,s.research.activeTech,
    choices.map(([first])=>[first.worker.id,first.sites.map(target)])]);
  return {brief,choices,fingerprint};
}

export function briefFor(s:GameState):Brief {
  const {brief,choices,fingerprint}=inspect(s);
  if(brief.options.length) {
    const grant=s.living!.sessions;
    let session=sessions.get(s);
    if(!session||session.grant!==grant) {
      session={grant};
      sessions.set(s,session);
    }
    const candidates=choices.map((peers,i)=>peers.map(({worker,sites})=>({
      worker,sites:new Set(sites.map(target)),policy:permissions(s,worker,brief.options[i].job),
    })));
    const profiles=choices.map((peers,i)=>peers.map(({worker})=>({
      skill:bounded(worker.skills[jobs[brief.options[i].job][1]],20),
      priority:brief.options[i].priority,rest:bounded(worker.rest,100),food:bounded(worker.food,100),
    })));
    proposals.set(brief,{session,time:s.gameTime,fingerprint,request:JSON.stringify(brief),candidates,profiles});
  }
  return brief;
}

// An optional second tier. Never recompute positions when sending a brief
// or interpreting a reply. Copies expose no game objects or personal details.
export function crewFor(s:GameState,brief:Brief):Profile[][] {
  const proposal=proposals.get(brief);
  if(!proposal||proposal.session!==sessions.get(s)||proposal.session.grant!==s.living?.sessions||
    !calm(s)||!(s.gameTime>=proposal.time&&s.gameTime-proposal.time<=50)||
    JSON.stringify(brief)!==proposal.request)return [];
  return proposal.profiles.map(row=>row.map(profile=>({...profile})));
}

// A standing priority can outlive the jobs on screen. It is local to one
// Autopilot grant, never a permission to create new work or spend resources.
type Focus={job:Job;worker:Pawn;grant:number;until:number;reason:string;plan:string;decision:string;changes:number};
const focuses=new WeakMap<GameState,Focus>();
const future=new WeakMap<Brief,{s:GameState;at:number;grant:number;roster:Pawn[][];snapshot:string}>();
export function planningBrief(s:GameState){
  const index=getColonyIndex(s);
  const residents=s.pawns.filter(p=>availableForAssignment(s,p)&&!p.drafted);
  const count=residents.length;
  const r=s.resources;
  const brief:Brief={day:bounded(s.day),crew:bounded(count),meals:bounded(r.meal),raw:bounded(r.raw_food),
    wood:bounded(r.wood),steel:bounded(r.steel),options:[]};
  const roster:Pawn[][]=[],profiles:Profile[][]=[];
  if(calm(s)&&count){
    const gap=Math.max(0,count-index.shelteredBeds);
    const needs:Record<Job,number>={
      build:index.blueprints.length+gap*4+index.damagedStructures.length+
        (s.weaponOrders?.items?.length??0)+residents.filter(p=>p.sewingRequest).length,
      cook:Math.max(0,count*5-r.meal),
      harvest:index.growTiles.length+index.harvestTiles.length+Math.max(0,count*3-r.raw_food),
      mine:index.designations.mine.length+Math.ceil(Math.max(0,40-r.steel)/8),
      research:s.research.activeTech&&!s.research.unlocked[s.research.activeTech]?3:0,
      chop:index.designations.chop.length+Math.ceil(Math.max(0,Math.max(80,s.autonomy?.policy.reserve??0)-r.wood)/TREE_WOOD)
    };
    for(const job of Object.keys(jobs) as Job[]){
      const [role,skill]=jobs[job];
      const rank=(p:Pawn)=>p.priorities?.[role]??2;
      const all=residents.filter(p=>p.roles[role]&&rank(p)>0&&!p.aim?.guided)
        .sort((a,b)=>rank(a)-rank(b)||b.skills[skill]-a.skills[skill]);
      if(!all.length)continue;
      const peers=all.filter(p=>rank(p)===rank(all[0])).slice(0,6);
      const priority=bounded(rank(peers[0]),4,1);
      const stats=peers.map(p=>({priority,skill:bounded(p.skills[skill],20),food:bounded(p.food,100),rest:bounded(p.rest,100)}));
      roster.push(peers);profiles.push(stats);
      brief.options.push({job,priority,skill:stats[0].skill,count:Math.max(1,bounded(needs[job]+1))});
    }
    future.set(brief,{s,at:s.gameTime,grant:s.living!.sessions,roster,snapshot:JSON.stringify(brief)});
  }
  return {brief,profiles};
}
export function adoptFocusResult(s:GameState,brief:Brief,choice:number,reason:string,worker=0):AdviceOutcome{
  const f=future.get(brief);future.delete(brief);
  const hold=adviceHold(s);
  if(hold)return {ok:false,blocker:hold};
  if(!f||f.s!==s||f.grant!==s.living?.sessions)return {ok:false,blocker:'Autopilot session changed. Local AI kept control.'};
  if(s.gameTime<f.at||s.gameTime-f.at>SECONDS_PER_DAY*2)return {ok:false,blocker:'Priority suggestion expired before arrival. Local AI kept control.'};
  if(!Number.isInteger(choice)||!Number.isInteger(worker)||f.snapshot!==JSON.stringify(brief))
    return {ok:false,blocker:'Brief changed before reply arrived. Local AI kept control.'};
  const o=brief.options[choice],p=f.roster[choice]?.[worker];
  if(!p||!o||!s.pawns.includes(p)||!availableForAssignment(s,p)||p.drafted||p.aim?.guided)
    return {ok:false,blocker:'Chosen worker is no longer available. Local AI kept control.'};
  const role=jobs[o.job][0];
  if(!p.roles[role]||(p.priorities?.[role]??2)!==o.priority)
    return {ok:false,blocker:'Worker role or priority changed. Local AI kept control.'};
  const plan='priority-'+f.grant+'-'+s.living!.serial;
  const why=reason.trim().slice(0,150);
  const decision=emitLiving(s,{kind:'decision',actor:p.id,action:'adviser',plan,choice:o.job,why:'Standing priority approved for this session.',
    text:p.name+' will lead '+jobs[o.job][2].toLowerCase()+' as work opens up.'});
  sessions.delete(s);
  focuses.set(s,{job:o.job,worker:p,until:s.gameTime+3*SECONDS_PER_DAY,grant:f.grant,decision,reason:why,plan,changes:0});
  return {ok:true,actor:p.name,actorId:p.id,job:o.job,plan};
}
export function adoptFocus(s:GameState,brief:Brief,choice:number,reason:string,worker=0){
  const res=adoptFocusResult(s,brief,choice,reason,worker);
  return res.ok?res.actor:undefined;
}
function focus(s:GameState){
  const f=focuses.get(s);
  if(!f)return;
  if(!handsFreeActive(s)||s.gameTime>=f.until||f.grant!==s.living?.sessions||
    f.worker.dead||!s.pawns.includes(f.worker)||!f.worker.roles[jobs[f.job][0]]||
    f.worker.priorities?.[jobs[f.job][0]]===0){focuses.delete(s);return}
  return f;
}
export function focusLabel(s:GameState){
  const f=focus(s);
  return f?jobs[f.job][2]+' · '+f.worker.name+' · '+(f.changes?f.changes+' assignments changed':'Standing priority'):'';
}
function weighFocus(s:GameState,p:Pawn,options:Action[]){
  const f=focus(s);
  if(!f||!calm(s)||!available(s,p)||options.length<2||s.kitchen?.order||s.weaponOrders?.items?.length)return;
  const best=options.reduce((a,b)=>a.score>b.score?a:b);
  const bestRole=routineRole(best.jobType);
  if(!bestRole)return;
  const ceiling=scoreCeiling(s,p,bestRole);
  if(best.score>=ceiling)return;
  const offer=options.find(a=>a.jobType===f.job||(f.job==='harvest'&&a.jobType==='sow'));
  const role=jobs[f.job][0];
  if(!offer||offer===best||!p.roles[role]||p.priorities?.[role]===0||
    (p.priorities?.[role]??2)>(p.priorities?.[bestRole]??2))return;
  const bonus=f.worker===p?14:5;
  const nextScore=Math.min(ceiling,offer.score+bonus);
  if(nextScore<=best.score)return;
  offer.score=nextScore;
  return (chosen:Action)=>{
    if(chosen!==offer)return;
    f.changes++;
    offer.reason+=' · colony priority led by '+f.worker.name;
    emitLiving(s,{kind:'effect',actor:p.id,decision:f.decision,plan:f.plan,action:'adviser',
      text:p.name+' took '+offer.label+' for the crew.',before:best.label,after:offer.label,target:f.job,
      x:p.job.targetX,y:p.job.targetY});
  };
}

export function clearAdvice(s:GameState) {
  focuses.delete(s);
  sessions.delete(s);
}

export function acceptAdvice(s:GameState,brief:Brief,choice:number,reason:string):boolean {
  return acceptOutcome(s,brief,choice,reason,false,0).ok;
}

// A live reply may arrive after unrelated work changed the stock ledger or
// reordered the menu. The index always denotes the original job.
export function acceptLiveAdvice(s:GameState,brief:Brief,choice:number,reason:string,worker=0):boolean {
  return acceptOutcome(s,brief,choice,reason,true,worker).ok;
}

export function acceptLiveAdviceResult(s:GameState,brief:Brief,choice:number,reason:string,worker=0):AdviceOutcome {
  return acceptOutcome(s,brief,choice,reason,true,worker);
}

// Ownership is session-local. A plan can neither clear a subsequent one-off
// suggestion nor claim its result, even if the two display labels match.
export function acceptPlanAdvice(s:GameState,brief:Brief,choice:number,reason:string,worker:number,owner:PlanOwner){
  if(!acceptLiveAdvice(s,brief,choice,reason,worker))return false;
  const a=sessions.get(s)!.advice!;
  a.owner=owner;
  a.until=Math.min(a.until,owner.until);
  return true;
}
export function planAdviceStatus(s:GameState,owner:PlanOwner){
  const a=currentAdvice(s);
  if(a)return {ours:a.owner===owner,worker:a.worker,job:a.job,started:!!a.started,done:!!a.done};
}

function acceptOutcome(s:GameState,brief:Brief,choice:number,reason:string,live:boolean,worker:number):AdviceOutcome {
  const proposal=proposals.get(brief);
  proposals.delete(brief);
  const hold=adviceHold(s);
  if(hold)return {ok:false,blocker:hold};
  if(!proposal || proposal.session!==sessions.get(s) || proposal.session.grant!==s.living?.sessions)
    return {ok:false,blocker:'Autopilot session changed or another decision took precedence. Local AI kept control.'};
  if(!(s.gameTime>=proposal.time&&s.gameTime-proposal.time<=(live?50:30)))
    return {ok:false,blocker:'Suggestion expired before reply arrived. Local AI kept control.'};
  if(!Number.isSafeInteger(choice) || choice<0 || !Number.isSafeInteger(worker) || worker<0 ||
      typeof reason!=='string' || !reason.trim() || JSON.stringify(brief)!==proposal.request)
    return {ok:false,blocker:'Invalid or modified suggestion rejected. Local AI kept control.'};
  const option=brief.options[choice];
  const candidate=proposal.candidates[choice]?.[worker];
  if(!option||!candidate||candidate.policy!==permissions(s,candidate.worker,option.job))
    return {ok:false,blocker:'Work roles or colony policy changed. Local AI kept control.'};
  const current=inspect(s);
  const index=current.brief.options.findIndex(o=>o.job===option.job);
  const entry=current.choices[index]?.find(c=>c.worker===candidate.worker);
  if(!entry||!entry.sites.some(t=>candidate.sites.has(target(t))))
    return {ok:false,blocker:'Target work was already claimed or worker became busy. Local AI kept control.'};
  if(!live&&proposal.fingerprint!==current.fingerprint)
    return {ok:false,blocker:'Colony conditions changed since brief was prepared. Local AI kept control.'};
  if(live) {
    const now=current.brief;
    const reserve=s.autonomy?.policy.reserve??0;
    if(now.meals<now.crew*2 || now.wood<reserve ||
      (brief.steel>=30&&now.steel<30) || (brief.raw>=2&&now.raw<2))
      return {ok:false,blocker:'Colony reserves dropped while waiting. Local AI protected essentials.'};
  }
  const note=reason.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,160);
  if(!note)return {ok:false,blocker:'Suggestion reason was empty. Local AI kept control.'};
  const plan='adviser-'+proposal.session.grant+'-'+(s.living?.serial??0);
  focuses.delete(s);
  // Rotate the session object so outstanding replies cannot supersede this choice.
  sessions.set(s,{grant:proposal.session.grant,advice:{job:option.job,note,plan,
    ...candidate,until:s.gameTime+SECONDS_PER_DAY}});
  return {ok:true,actor:candidate.worker.name,actorId:candidate.worker.id,job:option.job,plan};
}

function currentAdvice(s:GameState) {
  const session=sessions.get(s);
  if(!session?.advice)return;
  const a=session.advice;
  if(!handsFreeActive(s)||session.grant!==s.living?.sessions||s.gameTime>=a.until||
     !s.pawns.includes(a.worker)||a.worker.dead||(!a.done&&a.started&&a.worker.job!==a.started.assignment)) {
    clearAdvice(s);
    return;
  }
  return a;
}

export function adviceLabel(s:GameState) {
  const a=currentAdvice(s);
  if(!a)return;
  const status=a.done??(jobs[a.job][2]+(a.started?' in progress':' suggested')+' · '+a.note);
  return a.worker.name+' · '+status;
}

// A mobile plan is an order of preferences, not an order to work. Compare
// the *current* alternatives before a shift starts. A busy peer is not an
// applicant for this shift, but its higher manual role priority still counts.
export function planOpportunity(s:GameState,p:Pawn,options:Action[],order:Job[],pick:(row:Profile[])=>number){
  if(options.length<2||!calm(s)||!available(s,p)||s.kitchen?.order||s.weaponOrders?.items?.length)return;
  const best=options.reduce((x,y)=>y.score>x.score?y:x);
  if(!routine(best.jobType))return;
  const ceiling=scoreCeiling(s,p,jobs[best.jobType][0]);
  if(best.score>=ceiling)return;
  const priority=(j:Job)=>p.priorities?.[jobs[j][0]]??2;
  const rank=priority(best.jobType);
  // If the locally winning job already has precedence, leave the choice
  // untouched. Never claim credit for an assignment we did not change.
  const limit=order.indexOf(best.jobType);
  const candidates=order.slice(0,limit<0?order.length:limit).filter(j=>{
    const offer=options.find(o=>o.jobType===j);
    return offer?.adviserSite&&Math.min(ceiling,offer.score+10)>best.score&&priority(j)>0&&priority(j)<=rank;
  });
  if(!candidates.length)return;
  const brief=briefFor(s),proposal=proposals.get(brief);
  if(!proposal||brief.meals<brief.crew*2||brief.wood<(s.autonomy?.policy.reserve??0))return;
  const rows=crewFor(s,brief);
  for(const job of candidates){
    const index=brief.options.findIndex(o=>o.job===job);
    if(index<0||!rows[index])continue;
    const peers=proposal.candidates[index];
    const indices=peers.map((_,i)=>i).filter(i=>peers[i].worker===p||peers[i].worker.job.type==='idle');
    if(!indices.length)continue;
    const worker=indices[pick(indices.map(i=>rows[index][i]))];
    const candidate=peers[worker];
    const site=options.find(o=>o.jobType===job)!.adviserSite!;
    if(candidate?.worker===p&&candidate.sites.has(target(site)))return {brief,index,job,worker};
  }
}

// Re-rank only offers already made by the normal scheduler. No direct command,
// no designation or permission changes, and no bonus to an emergency task.
export function weighAdvice(s:GameState,p:Pawn,options:Action[]) {
  const a=currentAdvice(s);
  if(!a)return weighFocus(s,p,options);
  if(a.worker!==p||a.started||a.done||!calm(s)||!available(s,p)||s.kitchen?.order||
     s.weaponOrders?.items?.length||options.length<2)return;
  const best=options.reduce((x,y)=>y.score>x.score?y:x);
  const offer=options.find(o=>o.jobType===a.job&&(!o.adviserSite||a.sites.has(target(o.adviserSite))));
  if(!offer||offer===best||!routine(best.jobType))return;
  const [role]=jobs[a.job];
  const [competing]=jobs[best.jobType];
  const ceiling=scoreCeiling(s,p,competing);
  const nextScore=Math.min(ceiling,offer.score+10);
  if(best.score>=ceiling||nextScore<=best.score)return;
  if(!p.roles[role]||p.priorities?.[role]===0||
     (p.priorities?.[role]??2)>(p.priorities?.[competing]??2))return;
  const {brief,choices}=inspect(s);
  const peers=choices[brief.options.findIndex(o=>o.job===a.job)];
  const entry=peers?.find(c=>c.worker===p);
  if(!entry || a.policy!==permissions(s,p,a.job) ||
    !(offer.adviserSite?a.sites.has(target(offer.adviserSite)):entry.sites.some(t=>a.sites.has(target(t)))))return;
  offer.score=nextScore;
  return (winner:Action)=>{
    if(winner!==offer||!entry.sites.some(t=>p.job.targetX===t.x&&p.job.targetY===t.y&&a.sites.has(target(t))))return;
    const plan=a.plan||'adviser-'+s.living!.sessions+'-'+s.living!.serial;
    const decision=emitLiving(s,{kind:'decision',actor:p.id,plan,action:'adviser',choice:a.job,
      alternative:best.label,why:a.owner?'The player’s shift plan favored this close choice.':'The player accepted a suggestion for one routine job.',
      text:p.name+' chose '+jobs[a.job][2].toLowerCase()+' over '+(best.jobType==='build'?'building':best.label.toLowerCase())+'.',
      x:p.job.targetX,y:p.job.targetY});
    a.started={assignment:p.job,decision,plan};
    offer.reason+=' · one player-approved suggestion';
  };
}

export function finishAdvice(s:GameState,p:Pawn,job:Job) {
  const a=currentAdvice(s);
  if(!a?.started||a.done||a.worker!==p||a.job!==job||p.job.type!==job)return;
  const {plan,decision}=a.started;
  const result={build:'One structure built',cook:'One meal cooked',mine:'One deposit mined',
    harvest:'One harvest gathered',chop:TREE_WOOD+' wood gathered',research:'Research advanced'}[job];
  a.done=result+' · suggestion fulfilled';
  const text=p.name+' followed the suggestion. '+result+'.';
  if(a.owner){
    a.owner.completed++;
    a.owner.result=text;
  }
  emitLiving(s,{kind:'effect',actor:p.id,plan,decision,action:'adviser',target:job,
    before:'In progress',after:result,text,
    x:p.job.targetX,y:p.job.targetY});
}
