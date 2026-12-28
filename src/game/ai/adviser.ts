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
export function adoptFocusResult(s:GameState,brief:Brief,choice:number,reason:string,worker=0,meta?:CouncilDecisionMeta):AdviceOutcome{
  const f=future.get(brief);future.delete(brief);
  const proposedJob=Number.isSafeInteger(choice)&&choice>=0&&brief?.options?.[choice]?.job
    ? brief.options[choice].job : 'invalid';
  const provider=meta?.provider??'local';
  const leaderModel=meta?.leaderModel??'local-validator';
  const leaderTokens=meta?.leaderTokens??estimateSingleCallTokens('leader',brief?.options?.length??2);
  const reject=(blocker:string):AdviceOutcome=>{
    recordCouncilFeed(s,{role:'leader',provider,model:leaderModel,proposal:'priority:'+proposedJob,status:'rejected',reason:blocker,estTokens:leaderTokens},meta?.secrets);
    return {ok:false,blocker};
  };
  const hold=adviceHold(s);
  if(hold)return reject(hold);
  if(!f||f.s!==s||f.grant!==s.living?.sessions)return reject('Autopilot session changed. Local AI kept control.');
  if(s.gameTime<f.at||s.gameTime-f.at>SECONDS_PER_DAY*2)return reject('Priority suggestion expired before arrival. Local AI kept control.');
  if(!Number.isInteger(choice)||!Number.isInteger(worker)||f.snapshot!==JSON.stringify(brief))
    return reject('Brief changed before reply arrived. Local AI kept control.');
  const o=brief.options[choice],p=f.roster[choice]?.[worker];
  if(!p||!o||!s.pawns.includes(p)||!availableForAssignment(s,p)||p.drafted||p.aim?.guided)
    return reject('Chosen worker is no longer available. Local AI kept control.');
  const role=jobs[o.job][0];
  if(!p.roles[role]||(p.priorities?.[role]??2)!==o.priority)
    return reject('Worker role or priority changed. Local AI kept control.');
  const plan='priority-'+f.grant+'-'+s.living!.serial;
  const why=sanitizeCouncilText(reason,150,meta?.secrets);
  const decision=emitLiving(s,{kind:'decision',actor:p.id,action:'adviser',plan,choice:o.job,why:'Standing priority approved for this session.',
    text:p.name+' will lead '+jobs[o.job][2].toLowerCase()+' as work opens up.'});
  sessions.delete(s);
  focuses.set(s,{job:o.job,worker:p,until:s.gameTime+3*SECONDS_PER_DAY,grant:f.grant,decision,reason:why,plan,changes:0});
  recordCouncilFeed(s,{
    role:'leader',provider,model:leaderModel,proposal:'priority:'+o.job+' -> '+p.name,
    status:'applied',reason:why||'Standing priority approved.',estTokens:leaderTokens,
  },meta?.secrets);
  if(meta?.crewModel&&meta.crewModel!=='local'){
    recordCouncilFeed(s,{
      role:'crew',provider,model:meta.crewModel,proposal:'priority:'+o.job+' -> '+p.name,
      status:meta.crewFallback?'fallback':'applied',
      reason:meta.crewReason||(meta.crewFallback?'Crew model unavailable or capped. Local AI selected worker.':'Selected lead resident.'),
      estTokens:meta.crewTokens??(meta.crewFallback?0:estimateSingleCallTokens('crew',2)),
    },meta?.secrets);
  }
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

export function acceptLiveAdviceResult(s:GameState,brief:Brief,choice:number,reason:string,worker=0,meta?:CouncilDecisionMeta):AdviceOutcome {
  return acceptOutcome(s,brief,choice,reason,true,worker,meta);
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

function acceptOutcome(s:GameState,brief:Brief,choice:number,reason:string,live:boolean,worker:number,meta?:CouncilDecisionMeta):AdviceOutcome {
  const proposal=proposals.get(brief);
  proposals.delete(brief);
  const proposedJob=Number.isSafeInteger(choice)&&choice>=0&&brief?.options?.[choice]?.job
    ? brief.options[choice].job : 'invalid';
  const provider=meta?.provider??'local';
  const leaderModel=meta?.leaderModel??'local-validator';
  const leaderTokens=meta?.leaderTokens??estimateSingleCallTokens('leader',brief?.options?.length??2);
  const reject=(blocker:string):AdviceOutcome=>{
    recordCouncilFeed(s,{role:'leader',provider,model:leaderModel,proposal:proposedJob,status:'rejected',reason:blocker,estTokens:leaderTokens},meta?.secrets);
    return {ok:false,blocker};
  };
  const hold=adviceHold(s);
  if(hold)return reject(hold);
  if(!proposal || proposal.session!==sessions.get(s) || proposal.session.grant!==s.living?.sessions)
    return reject('Autopilot session changed or another decision took precedence. Local AI kept control.');
  if(!(s.gameTime>=proposal.time&&s.gameTime-proposal.time<=(live?50:30)))
    return reject('Suggestion expired before reply arrived. Local AI kept control.');
  if(!Number.isSafeInteger(choice) || choice<0 || !Number.isSafeInteger(worker) || worker<0 ||
      typeof reason!=='string' || !reason.trim() || JSON.stringify(brief)!==proposal.request)
    return reject('Invalid or modified suggestion rejected. Local AI kept control.');
  const option=brief.options[choice];
  const candidate=proposal.candidates[choice]?.[worker];
  if(!option||!candidate||candidate.policy!==permissions(s,candidate.worker,option.job))
    return reject('Work roles or colony policy changed. Local AI kept control.');
  const current=inspect(s);
  const index=current.brief.options.findIndex(o=>o.job===option.job);
  const entry=current.choices[index]?.find(c=>c.worker===candidate.worker);
  if(!entry||!entry.sites.some(t=>candidate.sites.has(target(t))))
    return reject('Target work was already claimed or worker became busy. Local AI kept control.');
  if(!live&&proposal.fingerprint!==current.fingerprint)
    return reject('Colony conditions changed since brief was prepared. Local AI kept control.');
  if(live) {
    const now=current.brief;
    const reserve=s.autonomy?.policy.reserve??0;
    if(now.meals<now.crew*2 || now.wood<reserve ||
      (brief.steel>=30&&now.steel<30) || (brief.raw>=2&&now.raw<2))
      return reject('Colony reserves dropped while waiting. Local AI protected essentials.');
  }
  const note=sanitizeCouncilText(reason,160,meta?.secrets);
  if(!note)return reject('Suggestion reason was empty. Local AI kept control.');
  const plan='adviser-'+proposal.session.grant+'-'+(s.living?.serial??0);
  focuses.delete(s);
  // Rotate the session object so outstanding replies cannot supersede this choice.
  sessions.set(s,{grant:proposal.session.grant,advice:{job:option.job,note,plan,
    ...candidate,until:s.gameTime+SECONDS_PER_DAY}});
  recordCouncilFeed(s,{
    role:'leader',provider,model:leaderModel,proposal:option.job+' -> '+candidate.worker.name,
    status:'applied',reason:note,estTokens:leaderTokens,
  },meta?.secrets);
  if(meta?.crewModel&&meta.crewModel!=='local'){
    recordCouncilFeed(s,{
      role:'crew',provider,model:meta.crewModel,proposal:option.job+' -> '+candidate.worker.name,
      status:meta.crewFallback?'fallback':'applied',
      reason:meta.crewReason||(meta.crewFallback?'Crew model unavailable or capped. Local AI selected worker.':'Selected qualified resident.'),
      estTokens:meta.crewTokens??(meta.crewFallback?0:estimateSingleCallTokens('crew',2)),
    },meta?.secrets);
  }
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

// ---------------------------------------------------------------------------
// Hybrid LLM Council — Multi-Provider Adapters, Endpoint Guard, Cost & Feed
// ---------------------------------------------------------------------------

export type CouncilProviderId = 'openai' | 'gemini' | 'anthropic' | 'custom_bridge';

export interface CouncilModelOption {
  slug: string;
  display_name: string;
  tier: 'leader' | 'crew' | 'both';
  inputUsdPer1M: number;
  outputUsdPer1M: number;
}

export interface ProviderPreset {
  id: CouncilProviderId;
  label: string;
  shortLabel: string;
  defaultEndpoint: string;
  officialHost?: string;
  requiresKey: boolean;
  allowsCustomEndpoint: boolean;
  keyPrefixHint: string;
  keyPlaceholder: string;
  authHeader: 'bearer' | 'x-api-key' | 'x-goog-api-key';
  wireFormat: 'openai_responses' | 'openai_chat' | 'gemini_generate' | 'anthropic_messages';
  privacyNote: string;
  billingNote: string;
  leaderModels: CouncilModelOption[];
  crewModels: CouncilModelOption[];
  defaultLeader: string;
  defaultCrew: string;
}

export const PROVIDER_PRESETS: Record<CouncilProviderId, ProviderPreset> = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    shortLabel: 'OpenAI',
    defaultEndpoint: 'https://api.openai.com/v1/responses',
    officialHost: 'api.openai.com',
    requiresKey: true,
    allowsCustomEndpoint: false,
    keyPrefixHint: 'sk-...',
    keyPlaceholder: 'sk-...',
    authHeader: 'bearer',
    wireFormat: 'openai_responses',
    privacyNote: 'Use a restricted personal key on a trusted device. Sent only to api.openai.com in Authorization header and kept only in memory for this tab.',
    billingNote: 'Uses your paid OpenAI API balance (separate from ChatGPT subscriptions).',
    leaderModels: [
      { slug: 'gpt-5.4-mini', display_name: 'GPT-5.4 Mini (Strategic)', tier: 'both', inputUsdPer1M: 0.40, outputUsdPer1M: 1.60 },
      { slug: 'gpt-4.1', display_name: 'GPT-4.1 (Deep Leader)', tier: 'leader', inputUsdPer1M: 2.00, outputUsdPer1M: 8.00 },
      { slug: 'gpt-4o', display_name: 'GPT-4o', tier: 'leader', inputUsdPer1M: 2.50, outputUsdPer1M: 10.00 },
      { slug: 'gpt-4o-mini', display_name: 'GPT-4o Mini', tier: 'both', inputUsdPer1M: 0.15, outputUsdPer1M: 0.60 },
    ],
    crewModels: [
      { slug: 'gpt-4o-mini', display_name: 'GPT-4o Mini (Fast Crew)', tier: 'both', inputUsdPer1M: 0.15, outputUsdPer1M: 0.60 },
      { slug: 'gpt-5.4-nano', display_name: 'GPT-5.4 Nano (Ultra-Light)', tier: 'crew', inputUsdPer1M: 0.10, outputUsdPer1M: 0.40 },
      { slug: 'gpt-4.1-mini', display_name: 'GPT-4.1 Mini', tier: 'crew', inputUsdPer1M: 0.40, outputUsdPer1M: 1.60 },
    ],
    defaultLeader: 'gpt-5.4-mini',
    defaultCrew: 'gpt-4o-mini',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    officialHost: 'generativelanguage.googleapis.com',
    requiresKey: true,
    allowsCustomEndpoint: false,
    keyPrefixHint: 'AIza...',
    keyPlaceholder: 'AIza...',
    authHeader: 'x-goog-api-key',
    wireFormat: 'gemini_generate',
    privacyNote: 'Sent only to generativelanguage.googleapis.com via x-goog-api-key header (never in the URL). Kept only in tab memory until disconnected or reloaded.',
    billingNote: 'Uses your Google AI Studio / Gemini API quota (separate from consumer Gemini plans).',
    leaderModels: [
      { slug: 'gemini-2.5-pro', display_name: 'Gemini 2.5 Pro (Strategic)', tier: 'leader', inputUsdPer1M: 1.25, outputUsdPer1M: 10.00 },
      { slug: 'gemini-2.5-flash', display_name: 'Gemini 2.5 Flash (Balanced)', tier: 'both', inputUsdPer1M: 0.30, outputUsdPer1M: 2.50 },
    ],
    crewModels: [
      { slug: 'gemini-2.5-flash', display_name: 'Gemini 2.5 Flash', tier: 'both', inputUsdPer1M: 0.30, outputUsdPer1M: 2.50 },
      { slug: 'gemini-2.5-flash-lite', display_name: 'Gemini 2.5 Flash-Lite (Fast Crew)', tier: 'crew', inputUsdPer1M: 0.10, outputUsdPer1M: 0.40 },
    ],
    defaultLeader: 'gemini-2.5-pro',
    defaultCrew: 'gemini-2.5-flash-lite',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic',
    shortLabel: 'Anthropic',
    defaultEndpoint: 'https://api.anthropic.com/v1/messages',
    officialHost: 'api.anthropic.com',
    requiresKey: true,
    allowsCustomEndpoint: false,
    keyPrefixHint: 'sk-ant-...',
    keyPlaceholder: 'sk-ant-...',
    authHeader: 'x-api-key',
    wireFormat: 'anthropic_messages',
    privacyNote: 'Sent only to api.anthropic.com via x-api-key header. Kept only in tab memory and never saved to colony exports or logs.',
    billingNote: 'Uses your Anthropic Console API credit (separate from Claude Pro/Max consumer plans).',
    leaderModels: [
      { slug: 'claude-sonnet-4-5', display_name: 'Claude Sonnet 4.5 (Strategic)', tier: 'leader', inputUsdPer1M: 3.00, outputUsdPer1M: 15.00 },
      { slug: 'claude-3-7-sonnet-20250219', display_name: 'Claude 3.7 Sonnet', tier: 'leader', inputUsdPer1M: 3.00, outputUsdPer1M: 15.00 },
    ],
    crewModels: [
      { slug: 'claude-haiku-4-5', display_name: 'Claude Haiku 4.5 (Fast Crew)', tier: 'crew', inputUsdPer1M: 0.80, outputUsdPer1M: 4.00 },
      { slug: 'claude-3-5-haiku-20241022', display_name: 'Claude 3.5 Haiku', tier: 'crew', inputUsdPer1M: 0.80, outputUsdPer1M: 4.00 },
    ],
    defaultLeader: 'claude-sonnet-4-5',
    defaultCrew: 'claude-haiku-4-5',
  },
  custom_bridge: {
    id: 'custom_bridge',
    label: 'Local / Subscription Bridge',
    shortLabel: 'Bridge',
    defaultEndpoint: 'http://127.0.0.1:11434/v1/chat/completions',
    requiresKey: false,
    allowsCustomEndpoint: true,
    keyPrefixHint: 'Optional bearer token',
    keyPlaceholder: 'Optional bridge bearer token',
    authHeader: 'bearer',
    wireFormat: 'openai_chat',
    privacyNote: 'Connects only to HTTPS endpoints or localhost/127.0.0.1 bridges. Private LAN, cloud metadata, and non-HTTP schemes are blocked.',
    billingNote: 'Uses your own local model runner (Ollama / LM Studio) or OpenAI-compatible subscription bridge.',
    leaderModels: [
      { slug: 'bridge-leader-auto', display_name: 'Bridge Leader (Auto)', tier: 'leader', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'qwen2.5:14b', display_name: 'Qwen 2.5 14B (Local)', tier: 'leader', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'llama3.3:8b', display_name: 'Llama 3.3 8B (Local)', tier: 'both', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'gpt-4o-mini', display_name: 'GPT-4o Mini (Bridge)', tier: 'both', inputUsdPer1M: 0, outputUsdPer1M: 0 },
    ],
    crewModels: [
      { slug: 'bridge-crew-fast', display_name: 'Bridge Crew (Fast)', tier: 'crew', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'qwen2.5:7b', display_name: 'Qwen 2.5 7B (Local)', tier: 'crew', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'llama3.2:3b', display_name: 'Llama 3.2 3B (Local)', tier: 'crew', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'gpt-4o-mini', display_name: 'GPT-4o Mini (Bridge)', tier: 'both', inputUsdPer1M: 0, outputUsdPer1M: 0 },
    ],
    defaultLeader: 'bridge-leader-auto',
    defaultCrew: 'bridge-crew-fast',
  },
};

export type CouncilFeedStatus = 'applied' | 'rejected' | 'fallback';

export interface CouncilFeedEntry {
  id: string;
  at: number;
  role: 'leader' | 'crew';
  provider: CouncilProviderId | 'local';
  model: string;
  proposal: string;
  status: CouncilFeedStatus;
  reason: string;
  estTokens: number;
}

export interface CouncilDecisionMeta {
  provider: CouncilProviderId | 'local';
  leaderModel: string;
  leaderTokens?: number;
  crewModel?: string;
  crewTokens?: number;
  crewReason?: string;
  crewFallback?: boolean;
  secrets?: string[];
}

export const COUNCIL_FEED_MAX = 12;

// Transient ring buffer stored off GameState so it NEVER bloats saves or chronicles.
const councilFeeds = new WeakMap<GameState, CouncilFeedEntry[]>();
let councilFeedSeq = 0;

/** Scrub control characters, bidi overrides, and any API key/token fragments. */
export function sanitizeCouncilText(raw: string, maxLen = 140, extraSecrets?: string[]): string {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
  if (extraSecrets) {
    for (const secret of extraSecrets) {
      const trimmed = typeof secret === 'string' ? secret.trim() : '';
      if (trimmed.length >= 6 && text.includes(trimmed)) {
        text = text.split(trimmed).join('[redacted-key]');
      }
    }
  }
  text = text
    .replace(/\bsk-(?:proj-|ant-|svcacct-)?[a-zA-Z0-9_-]{8,}\b/gi, '[redacted-key]')
    .replace(/\bAIza[0-9A-Za-z_-]{12,}\b/g, '[redacted-key]')
    .replace(/\bBearer\s+[a-zA-Z0-9._-]{8,}\b/gi, 'Bearer [redacted]')
    .replace(/\b(?:api[_-]?key|x-api-key|x-goog-api-key|access[_-]?token|secret[_-]?key)\s*[:=]\s*[^\s,;]{6,}/gi, '[redacted-secret]');
  return text.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function recordCouncilFeed(
  s: GameState,
  entry: Omit<CouncilFeedEntry, 'id' | 'at'> & { at?: number },
  extraSecrets?: string[],
): CouncilFeedEntry {
  const safeModel = sanitizeCouncilText(entry.model || 'unknown', 64, extraSecrets) || 'unknown';
  const safeProposal = sanitizeCouncilText(entry.proposal || 'unknown', 80, extraSecrets) || 'unknown';
  const safeReason = sanitizeCouncilText(entry.reason || '', 160, extraSecrets) || 'Validated by local rules.';
  const record: CouncilFeedEntry = {
    id: `cf-${++councilFeedSeq}`,
    at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : Math.round(s.gameTime * 10) / 10,
    role: entry.role === 'crew' ? 'crew' : 'leader',
    provider: entry.provider,
    model: safeModel,
    proposal: safeProposal,
    status: entry.status,
    reason: safeReason,
    estTokens: bounded(entry.estTokens, 100000, 0),
  };
  const existing = councilFeeds.get(s) ?? [];
  const next = existing.length >= COUNCIL_FEED_MAX
    ? [...existing.slice(-(COUNCIL_FEED_MAX - 1)), record]
    : [...existing, record];
  councilFeeds.set(s, next);
  return { ...record };
}

/** Return a defensive copy of up to 12 transient council decisions (never stored in saves). */
export function getCouncilFeed(s: GameState): CouncilFeedEntry[] {
  const existing = councilFeeds.get(s);
  return existing ? existing.map(item => ({ ...item })) : [];
}

export function clearCouncilFeed(s: GameState): void {
  councilFeeds.delete(s);
}

export function validCouncilModel(provider: CouncilProviderId, id: unknown): id is string {
  if (typeof id !== 'string' || id.length < 2 || id.length > 64) return false;
  if (id === 'local' || /[\s\\/?#<>'"]|\.\.|https?:/i.test(id)) return false;
  if (/(?:image|audio|realtime|whisper|tts|embed|moderation|dall-e|sora)/i.test(id)) return false;
  switch (provider) {
    case 'openai':
      return /^gpt-(?:4o|4\.1|[56](?:\.\d{1,2})?)(?:-(?:nano|mini|luna|sol|astra))?(?:-\d{4}-\d{2}-\d{2})?$/.test(id);
    case 'gemini':
      return /^gemini-[0-9]+(?:\.[0-9]+)?-(?:pro|flash|flash-lite)(?:-[a-z0-9.-]+)?$/.test(id);
    case 'anthropic':
      return /^claude-(?:(?:opus|sonnet|haiku)-[0-9]+(?:-[0-9]+)?|3(?:-[57])?-(?:opus|sonnet|haiku)(?:-\d{8})?)$/.test(id);
    case 'custom_bridge':
      return /^[a-zA-Z0-9][a-zA-Z0-9._:-]{1,63}$/.test(id);
  }
}

export type CouncilEndpointValidation =
  | { ok: true; url: string; isLocalBridge: boolean }
  | { ok: false; error: string };

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (LOOPBACK_HOSTS.has(host)) return false; // Handled explicitly as loopback bridge
  // Block single-number / hex / octal IP bypasses (e.g. 2130706433, 0x7f000001)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) return true;
  // Block IPv4 private, link-local, metadata, CGNAT, and zero ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    // Block non-canonical leading-zero octets (octal SSRF)
    if (ipv4.slice(1).some(part => part.length > 1 && part.startsWith('0'))) return true;
    return false;
  }
  // Block bracketed IPv6 private/link-local/mapped addresses
  if (host.startsWith('[') || host.includes(':')) {
    const clean = host.replace(/^\[|\]$/g, '');
    if (clean === '::1') return false;
    if (/^(?:::|::ffff:|fe[89ab]|fc|fd)/i.test(clean)) return true;
    return true;
  }
  // Block cloud metadata & internal DNS suffixes
  if (
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.internal') ||
    host.endsWith('.local') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }
  // Require at least one dot for non-loopback public hostnames
  return !host.includes('.');
}

/** Validate provider endpoint: HTTPS public host or localhost bridge only; blocks SSRF/credentials/query keys. */
export function validateCouncilEndpoint(rawUrl: string, provider?: CouncilProviderId): CouncilEndpointValidation {
  if (typeof rawUrl !== 'string') return { ok: false, error: 'Endpoint URL is required.' };
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 256 || /[\s\u0000-\u001f\u007f]/.test(trimmed)) {
    return { ok: false, error: 'Enter a valid endpoint URL without spaces or control characters.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Endpoint URL could not be parsed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded credentials in endpoint URLs are not allowed.' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'Query strings and URL fragments are blocked to prevent API key leaks.' };
  }
  const proto = parsed.protocol.toLowerCase();
  if (proto !== 'https:' && proto !== 'http:') {
    return { ok: false, error: 'Only HTTPS endpoints or localhost HTTP bridges are allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = LOOPBACK_HOSTS.has(host);
  if (proto === 'http:' && !isLoopback) {
    return { ok: false, error: 'Plaintext HTTP is only allowed for localhost or 127.0.0.1 bridges. Use HTTPS.' };
  }
  if (!isLoopback && isPrivateOrBlockedHost(host)) {
    return { ok: false, error: 'Private network, LAN, and cloud metadata endpoints are blocked.' };
  }
  if (provider && provider !== 'custom_bridge') {
    const expectedHost = PROVIDER_PRESETS[provider]?.officialHost;
    if (proto !== 'https:' || host !== expectedHost) {
      return { ok: false, error: `${PROVIDER_PRESETS[provider].label} must use official HTTPS host ${expectedHost}.` };
    }
  }
  return { ok: true, url: parsed.href.replace(/\/$/, ''), isLocalBridge: isLoopback };
}

export type CouncilCallLimit = number | 'unlimited';
export const DEFAULT_COUNCIL_CALL_LIMIT = 6;
export const COUNCIL_CALL_LIMIT_PRESETS: readonly CouncilCallLimit[] = [6, 25, 100, 'unlimited'];

/** Normalize user-configured session call budget. Omitted defaults to 6; any positive integer or 'unlimited' is honored with zero artificial ceiling. */
export function normalizeCouncilCallLimit(
  raw: unknown,
  fallback: CouncilCallLimit = DEFAULT_COUNCIL_CALL_LIMIT,
): CouncilCallLimit {
  if (raw === 'unlimited' || raw === Infinity) return 'unlimited';
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === 'unlimited' || trimmed === 'inf' || trimmed === 'infinity') return 'unlimited';
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed >= 1) return parsed;
    }
    return fallback;
  }
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 1) return raw;
  return fallback;
}

export function isCallLimitReached(used: number, callLimit: CouncilCallLimit): boolean {
  if (callLimit === 'unlimited') return false;
  return used >= callLimit;
}

export interface CouncilCostEstimate {
  provider: CouncilProviderId;
  leaderModel: string;
  crewModel: string;
  callsPerDecision: 1 | 2;
  callLimit: CouncilCallLimit;
  sessionCap: CouncilCallLimit;
  estInputTokensPerDecision: number;
  estOutputTokensPerDecision: number;
  estTokensPerDecision: number;
  estUsdPerDecision: number;
  estMaxSessionUsd: number | null;
  isLocalFree: boolean;
}

export function estimateSingleCallTokens(role: 'leader' | 'crew', count = 2): number {
  const clamped = bounded(count, 12, 1);
  if (role === 'leader') return 220 + clamped * 22 + 55;
  return 170 + clamped * 18 + 45;
}

function lookupModelRates(provider: CouncilProviderId, slug: string): { inputUsdPer1M: number; outputUsdPer1M: number } {
  const preset = PROVIDER_PRESETS[provider];
  const all = [...preset.leaderModels, ...preset.crewModels];
  const exact = all.find(m => m.slug === slug);
  if (exact) return { inputUsdPer1M: exact.inputUsdPer1M, outputUsdPer1M: exact.outputUsdPer1M };
  if (provider === 'custom_bridge') return { inputUsdPer1M: 0, outputUsdPer1M: 0 };
  if (provider === 'gemini') return { inputUsdPer1M: 0.30, outputUsdPer1M: 2.50 };
  if (provider === 'anthropic') return { inputUsdPer1M: 1.50, outputUsdPer1M: 7.50 };
  return { inputUsdPer1M: 0.40, outputUsdPer1M: 1.60 };
}

export function estimateCouncilCallCost(opts: {
  provider: CouncilProviderId;
  leaderModel: string;
  crewModel?: string;
  callLimit?: CouncilCallLimit;
  sessionCap?: CouncilCallLimit;
  optionCount?: number;
  crewCandidateCount?: number;
}): CouncilCostEstimate {
  const callLimit = normalizeCouncilCallLimit(opts.callLimit ?? opts.sessionCap, DEFAULT_COUNCIL_CALL_LIMIT);
  const optionCount = bounded(opts.optionCount ?? 3, 6, 2);
  const crewCandidateCount = bounded(opts.crewCandidateCount ?? 2, 6, 1);
  const crewModel = opts.crewModel && opts.crewModel !== 'local' ? opts.crewModel : 'local';
  const callsPerDecision: 1 | 2 = crewModel === 'local' ? 1 : 2;

  const leaderIn = 220 + optionCount * 22;
  const leaderOut = 55;
  const crewIn = callsPerDecision === 2 ? 170 + crewCandidateCount * 18 : 0;
  const crewOut = callsPerDecision === 2 ? 45 : 0;

  const leaderRates = lookupModelRates(opts.provider, opts.leaderModel);
  const crewRates = callsPerDecision === 2 ? lookupModelRates(opts.provider, crewModel) : { inputUsdPer1M: 0, outputUsdPer1M: 0 };

  const leaderUsd = (leaderIn * leaderRates.inputUsdPer1M + leaderOut * leaderRates.outputUsdPer1M) / 1_000_000;
  const crewUsd = callsPerDecision === 2
    ? (crewIn * crewRates.inputUsdPer1M + crewOut * crewRates.outputUsdPer1M) / 1_000_000
    : 0;

  const estUsdPerDecision = Number((leaderUsd + crewUsd).toFixed(6));
  let estMaxSessionUsd: number | null = null;
  if (callLimit !== 'unlimited') {
    const fullRounds = callsPerDecision === 2 ? Math.floor(callLimit / 2) : callLimit;
    const remLeader = callsPerDecision === 2 ? callLimit % 2 : 0;
    estMaxSessionUsd = Number((fullRounds * (leaderUsd + crewUsd) + remLeader * leaderUsd).toFixed(6));
  }

  return {
    provider: opts.provider,
    leaderModel: opts.leaderModel,
    crewModel,
    callsPerDecision,
    callLimit,
    sessionCap: callLimit,
    estInputTokensPerDecision: leaderIn + crewIn,
    estOutputTokensPerDecision: leaderOut + crewOut,
    estTokensPerDecision: leaderIn + leaderOut + crewIn + crewOut,
    estUsdPerDecision,
    estMaxSessionUsd,
    isLocalFree: opts.provider === 'custom_bridge' && estUsdPerDecision === 0,
  };
}

export interface CouncilInferenceRequest {
  provider: CouncilProviderId;
  role: 'leader' | 'crew';
  model: string;
  instructions: string;
  prompt: string;
  choiceCount: number;
}

export type CouncilInfer = (req: CouncilInferenceRequest, signal?: AbortSignal) => Promise<string>;

export interface CouncilVoteResult {
  choice: number;
  reason: string;
  worker?: number;
  workerReason?: string;
  memberFailed?: boolean;
  used: 1 | 2;
  leaderTokens: number;
  crewTokens: number;
}

class CouncilError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
}

function isPlainObject(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

function parseStrictCouncilVote(raw: string, count: number, secretToBlock?: string): { choice: number; reason: string } {
  if (typeof raw !== 'string' || raw.length > 800) {
    throw new CouncilError('No usable suggestion received. Local AI continues.', 502);
  }
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new CouncilError('Malformed council JSON rejected. Local AI continues.', 502);
  }
  if (!isPlainObject(parsed)) {
    throw new CouncilError('Unexpected council payload rejected. Local AI continues.', 502);
  }
  const keys = Object.keys(parsed);
  if (keys.length !== 2 || !keys.includes('choice') || !keys.includes('reason')) {
    throw new CouncilError('Unexpected fields in council reply rejected. Local AI continues.', 502);
  }
  const choice = parsed.choice;
  const reason = parsed.reason;
  if (!Number.isSafeInteger(choice) || (choice as number) < 0 || (choice as number) >= count) {
    throw new CouncilError('Out-of-range council choice rejected. Local AI continues.', 502);
  }
  if (
    typeof reason !== 'string' ||
    reason.trim().length < 4 ||
    reason.length > 160 ||
    /[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|https?:|www\.|\bsk-[\w-]{8,}|\bAIza[0-9A-Za-z_-]{12,}/i.test(reason) ||
    (secretToBlock && secretToBlock.length >= 6 && reason.includes(secretToBlock))
  ) {
    throw new CouncilError('Unsafe council reason rejected. Local AI continues.', 502);
  }
  return { choice: choice as number, reason: reason.trim() };
}

/** Provider-agnostic Leader -> Crew council orchestrator with strict anonymous brief snapshot and vote validation. */
export async function requestCouncilAdvice(
  config: {
    provider: CouncilProviderId;
    leaderModel: string;
    crewModel?: string;
    planning?: boolean;
    secretToBlock?: string;
  },
  brief: Brief,
  crewOptions: Profile[][] | undefined,
  infer: CouncilInfer,
  signal?: AbortSignal,
  reserve?: () => boolean,
): Promise<CouncilVoteResult> {
  if (!validCouncilModel(config.provider, config.leaderModel)) {
    throw new CouncilError('Selected leader model is not valid for this provider.', 422);
  }
  const useCrew = Boolean(config.crewModel && config.crewModel !== 'local');
  if (useCrew && !validCouncilModel(config.provider, config.crewModel)) {
    throw new CouncilError('Selected crew model is not valid for this provider.', 422);
  }
  if (!Array.isArray(brief.options) || brief.options.length < 2) {
    throw new CouncilError('At least two safe job options are required.', 422);
  }
  // Snapshot only anonymous scalar fields — never names, pawn IDs, or save state.
  const safeBrief = {
    day: bounded(brief.day),
    crew: bounded(brief.crew, 9999, 1),
    meals: bounded(brief.meals),
    raw: bounded(brief.raw),
    wood: bounded(brief.wood),
    steel: bounded(brief.steel),
    ...(config.planning ? { planning: true } : {}),
    options: brief.options.map(o => ({
      job: o.job,
      skill: bounded(o.skill, 20),
      priority: bounded(o.priority, 4, 1),
      count: bounded(o.count, 9999, 1),
    })),
  };
  const safeCrew = crewOptions?.map(row =>
    row.slice(0, 6).map(p => ({
      skill: bounded(p.skill, 20),
      priority: bounded(p.priority, 4, 1),
      rest: bounded(p.rest, 100),
      food: bounded(p.food, 100),
    })),
  );

  if (signal?.aborted) {
    const err = new CouncilError('Request cancelled.', 0);
    err.name = 'AbortError';
    throw err;
  }
  if (reserve && !reserve()) {
    throw new CouncilError('Council request limit reached.', 429);
  }

  const leaderInstructions =
    (config.planning
      ? 'Set a standing colony work priority for the next shifts. Count is relative demand, 1 is maintenance only. Protect food, shelter and scarce materials.'
      : 'Choose one routine job for a survival colony. Protect two meals per person. Two raw food make a meal. Priority 1 is highest. Count means available work.') +
    ' Return JSON only: {"choice":0,"reason":"short English reason"}. Use a zero-based options index under 100 chars. No links or commands.';
  const leaderRaw = await infer(
    {
      provider: config.provider,
      role: 'leader',
      model: config.leaderModel,
      instructions: leaderInstructions,
      prompt: JSON.stringify(safeBrief),
      choiceCount: safeBrief.options.length,
    },
    signal,
  );
  if (signal?.aborted) {
    const err = new CouncilError('Request cancelled.', 0);
    err.name = 'AbortError';
    throw err;
  }
  const leaderVote = parseStrictCouncilVote(leaderRaw, safeBrief.options.length, config.secretToBlock);
  const leaderTokens = estimateSingleCallTokens('leader', safeBrief.options.length);

  const candidates = safeCrew?.[leaderVote.choice];
  if (!useCrew || !candidates || candidates.length < 2) {
    return {
      choice: leaderVote.choice,
      reason: leaderVote.reason,
      used: 1,
      leaderTokens,
      crewTokens: 0,
    };
  }

  let used: 1 | 2 = 1;
  try {
    if (reserve && !reserve()) {
      return {
        choice: leaderVote.choice,
        reason: leaderVote.reason,
        memberFailed: true,
        used: 1,
        leaderTokens,
        crewTokens: 0,
      };
    }
    used = 2;
    const crewInstructions =
      'Choose one eligible worker for this job. Prefer skill (0-20), rest and food (0-100, higher is better).' +
      ' Return JSON only: {"choice":0,"reason":"short English reason"}. Use a zero-based candidates index under 100 chars. No links or commands.';
    const crewRaw = await infer(
      {
        provider: config.provider,
        role: 'crew',
        model: config.crewModel!,
        instructions: crewInstructions,
        prompt: JSON.stringify({ job: safeBrief.options[leaderVote.choice].job, candidates }),
        choiceCount: candidates.length,
      },
      signal,
    );
    if (signal?.aborted) {
      const err = new CouncilError('Request cancelled.', 0);
      err.name = 'AbortError';
      throw err;
    }
    const crewVote = parseStrictCouncilVote(crewRaw, candidates.length, config.secretToBlock);
    return {
      choice: leaderVote.choice,
      reason: leaderVote.reason,
      worker: crewVote.choice,
      workerReason: crewVote.reason,
      used,
      leaderTokens,
      crewTokens: estimateSingleCallTokens('crew', candidates.length),
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err;
    return {
      choice: leaderVote.choice,
      reason: leaderVote.reason,
      memberFailed: true,
      used,
      leaderTokens,
      crewTokens: 0,
    };
  }
}

function providerHttpError(provider: CouncilProviderId, status: number): CouncilError {
  const label = PROVIDER_PRESETS[provider].label;
  switch (status) {
    case 401: return new CouncilError(`${label} rejected this key. Check credentials or reconnect.`, 401);
    case 403: return new CouncilError(`${label} denied access. Check key permissions and model access.`, 403);
    case 400: case 404: return new CouncilError(`${label} model or endpoint is unavailable. Pick another listed model.`, status);
    case 429: return new CouncilError(`${label} rate limit or credit cap reached. Local AI continues.`, 429);
    case 0: return new CouncilError(`Cannot reach ${label}. Check connection, CORS, or local bridge status.`, 0);
    default: return new CouncilError(`${label} is unavailable. Local AI continues.`, status);
  }
}

/** Secure multi-provider HTTP transport for Gemini, Anthropic, and Custom OpenAI-Compatible / Subscription Bridge. */
export async function requestProviderCouncil(
  config: {
    provider: CouncilProviderId;
    endpoint?: string;
    key?: string;
    leaderModel: string;
    crewModel?: string;
    planning?: boolean;
  },
  brief: Brief,
  crewOptions: Profile[][] | undefined,
  signal?: AbortSignal,
  reserve?: () => boolean,
): Promise<CouncilVoteResult> {
  const preset = PROVIDER_PRESETS[config.provider];
  const endpointRaw = (config.endpoint || preset.defaultEndpoint).trim();
  const validEp = validateCouncilEndpoint(endpointRaw, config.provider);
  if (!validEp.ok) throw new CouncilError(validEp.error, 422);

  const trimmedKey = (config.key ?? '').trim();
  if (preset.requiresKey && (!trimmedKey || /[\r\n\s]/.test(trimmedKey) || trimmedKey.length < 8 || trimmedKey.length > 500)) {
    throw new CouncilError(`Enter a valid ${preset.label} API key.`, 401);
  }
  if (!preset.requiresKey && trimmedKey && (/[\r\n\s]/.test(trimmedKey) || trimmedKey.length > 500)) {
    throw new CouncilError('Invalid bridge bearer token format.', 401);
  }

  return requestCouncilAdvice(
    {
      provider: config.provider,
      leaderModel: config.leaderModel,
      crewModel: config.crewModel,
      planning: config.planning,
      secretToBlock: trimmedKey || undefined,
    },
    brief,
    crewOptions,
    async (req, reqSignal) => {
      const controller = new AbortController();
      const onAbort = () => controller.abort();
      reqSignal?.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(onAbort, 25000);
      try {
        let url = validEp.url;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        let body: object;

        if (config.provider === 'gemini') {
          url = `${validEp.url}/${encodeURIComponent(req.model)}:generateContent`;
          headers['x-goog-api-key'] = trimmedKey;
          body = {
            systemInstruction: { parts: [{ text: req.instructions }] },
            contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              maxOutputTokens: 256,
              temperature: 0.2,
            },
          };
        } else if (config.provider === 'anthropic') {
          headers['x-api-key'] = trimmedKey;
          headers['anthropic-version'] = '2023-06-01';
          headers['anthropic-dangerous-direct-browser-access'] = 'true';
          body = {
            model: req.model,
            max_tokens: 256,
            system: req.instructions,
            messages: [{ role: 'user', content: req.prompt }],
          };
        } else if (config.provider === 'openai') {
          headers['Authorization'] = `Bearer ${trimmedKey}`;
          body = {
            model: req.model,
            instructions: req.instructions,
            input: req.prompt,
            store: false,
            max_output_tokens: 256,
          };
        } else {
          // custom_bridge (OpenAI-compatible /v1/chat/completions)
          if (trimmedKey) headers['Authorization'] = `Bearer ${trimmedKey}`;
          body = {
            model: req.model,
            max_tokens: 256,
            temperature: 0.2,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: req.instructions },
              { role: 'user', content: req.prompt },
            ],
          };
        }

        const response = await fetch(url, {
          method: 'POST',
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!response.ok) throw providerHttpError(config.provider, response.status);
        if (Number(response.headers.get('content-length')) > 524288) {
          throw new CouncilError('Oversized provider response rejected.', 502);
        }
        const rawText = await response.text();
        if (rawText.length > 524288 || (trimmedKey.length >= 6 && rawText.includes(trimmedKey))) {
          throw new CouncilError('Unsafe provider response rejected.', 502);
        }
        let data: unknown;
        try {
          data = JSON.parse(rawText);
        } catch {
          throw new CouncilError('Invalid JSON from provider.', 502);
        }
        if (!isPlainObject(data)) throw new CouncilError('Unexpected provider payload.', 502);

        if (config.provider === 'gemini') {
          const candidates = Array.isArray(data.candidates) ? data.candidates : [];
          const first = isPlainObject(candidates[0]) ? candidates[0] : null;
          const content = first && isPlainObject(first.content) ? first.content : null;
          const parts = content && Array.isArray(content.parts) ? content.parts : [];
          const textPart = parts.find(p => isPlainObject(p) && typeof p.text === 'string');
          if (!textPart || typeof textPart.text !== 'string') {
            throw new CouncilError('Gemini returned no text decision.', 502);
          }
          return textPart.text;
        }
        if (config.provider === 'anthropic') {
          const blocks = Array.isArray(data.content) ? data.content : [];
          const textBlock = blocks.find(b => isPlainObject(b) && b.type === 'text' && typeof b.text === 'string');
          if (!textBlock || typeof textBlock.text !== 'string') {
            throw new CouncilError('Anthropic returned no text decision.', 502);
          }
          return textBlock.text;
        }
        if (config.provider === 'openai') {
          const out = Array.isArray(data.output) ? data.output : [];
          const msg = out.find((item: unknown) => isPlainObject(item) && item.type === 'message');
          const content = msg && Array.isArray(msg.content) ? msg.content : [];
          const part = content.find((c: unknown) => isPlainObject(c) && c.type === 'output_text' && typeof c.text === 'string');
          if (!part || typeof part.text !== 'string') {
            throw new CouncilError('OpenAI returned no text decision.', 502);
          }
          return part.text;
        }
        // custom_bridge (OpenAI-compatible chat completions or direct text field)
        const choices = Array.isArray(data.choices) ? data.choices : [];
        const firstChoice = isPlainObject(choices[0]) ? choices[0] : null;
        const message = firstChoice && isPlainObject(firstChoice.message) ? firstChoice.message : null;
        if (message && typeof message.content === 'string') return message.content;
        if (typeof data.text === 'string') return data.text;
        throw new CouncilError('Bridge returned no text decision.', 502);
      } catch (error) {
        if (reqSignal?.aborted) {
          const err = new CouncilError('Request cancelled.', 0);
          err.name = 'AbortError';
          throw err;
        }
        if (controller.signal.aborted) {
          throw new CouncilError(`${preset.label} took too long. Local AI continues.`, 408);
        }
        if (error instanceof CouncilError) throw error;
        throw providerHttpError(config.provider, 0);
      } finally {
        clearTimeout(timer);
        reqSignal?.removeEventListener('abort', onAbort);
      }
    },
    signal,
    reserve,
  );
}

