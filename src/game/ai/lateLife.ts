import { availableForAssignment, hasArrived, isAtCamp } from '../character/journey';
import { isResting, tryRestAt } from '../character/rest';
import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { TECH_TREE } from '../constants';
import { skillNames } from '../crew';
import { hasLineOfSight } from '../engine';
import { findPath, isTileWalkable } from '../pathfinding';
import { getRelation } from '../social/social';
import { awaitingSupper, remember } from '../story/campLife';
import type { GameState, Pawn, SkillKey, TechId } from '../types';
import { emitLiving, handsFreeActive } from './living';
import { withinArea } from './projectSites';
import { foodOutlook } from './provisions';

type Point={x:number;y:number};
type Match={winner:string; student:string; skill:SkillKey; level:number; effect:string; day:number};
type Activity={
  id:string; plan:string; initiator:string; peer:string; started:number; at:Point;
  kind:'visit'|'challenge'|'rest'|'clean'; topic?:TechId; skill?:SkillKey; baseline:number;
  occasion?:string; together?:number;
};
export interface PersonalPlans {
  active?:Activity;
  match?:Match;
  study?:{student:string; teacher:string; effect:string; day:number};
  done:string[];
  retry:number;
}
const pos=(p:Point)=>({x:p.x,y:p.y});
const close=(s:GameState,a:Point,b:Point,d=3.2)=>Math.hypot(a.x-b.x,a.y-b.y)<=d &&
  hasLineOfSight(s,a.x,a.y,b.x,b.y);
const home=(s:GameState,a:Point)=>withinArea(s,{x:Math.floor(a.x),y:Math.floor(a.y)},s.autonomy?.policy.radius??0);
const able=(s:GameState,p:Pawn)=>availableForAssignment(s,p)&&hasArrived(s,p)&&
  !p.drafted&&!p.bleeding&&!p.carrying&&!p.mentalBreakType&&p.mentalBreakUntil<=s.gameTime&&
  !p.mourning && p.hp>=p.maxHp*.34 && p.food>36 && p.rest>31 && !awaitingSupper(s,p) &&
  s.rescueWatch?.reserveId!==p.id && s.living?.readiness?.order?.builder!==p.id;
const idle=(s:GameState,p:Pawn)=>able(s,p)&&p.job.type==='idle'&&!p.path.length&&home(s,p);
const clear=(s:GameState,pt:Point)=>{
  const t=s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)];
  return t && !t.fire && isTileWalkable(t) && home(s,pt);
};
const person=(s:GameState,id:string)=>s.pawns.find(p=>p.id===id);

// Look for two distinct sides of the actual table or an unoccupied place
// next to the desk or bunk. An empty route never proves physical arrival.
function route(s:GameState,p:Pawn,at:Point,reserved?:Point) {
  if (!home(s,at)) return;
  const options=[{x:at.x-1,y:at.y},{x:at.x+1,y:at.y},{x:at.x,y:at.y-1},{x:at.x,y:at.y+1}];
  options.sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y));
  for (const seat of options) {
    if (!clear(s,seat) || reserved && Math.hypot(reserved.x-seat.x,reserved.y-seat.y)<.8) continue;
    const d=Math.hypot(seat.x-p.x,seat.y-p.y);
    if (d<.01) return {seat,path:[]};
    const path=findPath(s,p.x,p.y,seat.x,seat.y,{faction:'colony',maxIterations:280});
    const end=path.at(-1);
    if (end && end.x===seat.x && end.y===seat.y && path.length<=12 && path.every(pt=>clear(s,pt))) return {seat,path};
  }
}

export function stopPersonal(s:GameState) {
  const book=s.care?.personal, a=book?.active;
  if (!book || !a || !a.id) return;
  for (const p of s.pawns) {
    if (p.job?.care!==a.id) continue;
    delete p.job.care;
    if (p.dead || p.downed || p.drafted || !isAtCamp(p) || isResting(p)) continue;
    if (p.job.type==='socialize'||p.job.type==='sleep'||p.job.type==='clean') {
      p.path=[];
      p.job={type:'idle',label:'Idle'};
      p.idleWaitUntil=0;
    }
  }
  delete book.active;
  book.retry=s.gameTime+7;
}

function assign(p:Pawn,q:Pawn,id:string,label:string,path:Point[]) {
  p.job={type:'socialize',targetId:q.id,care:id,label,progress:0,progressMax:4};
  p.path=path;
}
function begin(book:PersonalPlans,a:Activity) {
  book.active=a;
  return true;
}
function mark(book:PersonalPlans,key:string) {
  book.done.push(key);
  if (book.done.length>80) book.done.shift();
}

// A visitor can learn who might teach them by observing someone at work.
// Never change the active research, add points, or interrupt its researcher.
function observe(s:GameState,book:PersonalPlans,p:Pawn,q:Pawn) {
  const topic=s.research.activeTech;
  if (!topic || q.job.type!=='research' || q.path.length || q.job.targetX==null || q.job.targetY==null ||
      !q.job.progress || p.skills.intellectual>=q.skills.intellectual-1 || q.skills.intellectual<6) return;
  const tech=TECH_TREE.find(t=>t.id===topic);
  const at={x:q.job.targetX+.5,y:q.job.targetY+.5};
  if (!tech || q.job.progress<tech.cost*.2 || q.job.progress>tech.cost*.9 ||
      s.tiles[q.job.targetY]?.[q.job.targetX]?.structure?.type!=='research_bench' || !close(s,q,at,1.8)) return;
  const key=topic+'-'+p.id;
  if (book.done.includes(key) || book.study && s.day-book.study.day<2) return;
  const place=route(s,p,at,q);
  if (!place) return;
  const plan='studyvisit-'+(++s.care!.serial);
  const both={actor:p.id,other:q.id,knownBy:[p.id,q.id],plan,...pos(p)};
  const fact=emitLiving(s,{...both,kind:'fact',text:q.name+' is studying '+tech.name+'.'});
  const id=emitLiving(s,{...both,kind:'decision',causes:[fact],choice:'observe',
    text:'May I watch you work, '+q.name+'?',why:'I want to learn how to read those plans.',
    alternative:'Go back to my own tasks.',next:'Spend four seconds at the desk. Leave the work to '+q.name+'.'});
  assign(p,q,id,place.path.length?'Walking to the desk':'Observing '+tech.name,place.path);
  return begin(book,{id,plan,initiator:p.id,peer:q.id,kind:'visit',at,started:s.gameTime,topic,
    baseline:s.research.progress[topic],occasion:key});
}

// A stable injury can change a friend's plans. Use the normal walking,
// sleeping and healing code. There is no new health or medicine transaction.
function accompany(s:GameState,book:PersonalPlans,p:Pawn,q:Pawn) {
  if (q.hp>=q.maxHp*.8 || q.rest>78 || p.hp<p.maxHp*.8) return;
  const witness=s.living?.readiness?.report;
  const knows=witness?.patient===q.id && (witness.witness===p.id || witness.informed===p.id);
  if (!knows && p.owedLifeTo!==q.id && getRelation(s,p.id,q.id).opinion<25) return;
  const key='wound-'+q.id+'-'+(knows?witness.incident:q.lifeStats?.patientsTended??0);
  if (book.done.includes(key)) return;
  const jacket=s.storyPrototypes?.bedJacket;
  for(const t of (getColonyIndex(s).structureTiles.bed??[]).slice(0,6)) {
    if (!isTileEnclosed(s,t.x,t.y) || jacket && jacket.bedX===t.x && jacket.bedY===t.y) continue;
    const at={x:t.x+.5,y:t.y+.5};
    const place=route(s,p,at);
    const probe:Pawn={...q,path:[]};
    if (!place || !tryRestAt(s,probe,t) || probe.path.length>12 || !probe.path.every(pt=>clear(s,pt))) continue;
    const plan='recovery-'+(++s.care!.serial), pair=[p.id,q.id];
    const fact=emitLiving(s,{plan,actor:q.id,other:p.id,knownBy:pair,...pos(q),kind:'fact',
      text:'I’m still hurting. Can you walk me back?'});
    const id=emitLiving(s,{plan,actor:p.id,other:q.id,knownBy:pair,...pos(p),kind:'decision',causes:[fact],
      choice:'accompany',text:'I’ll walk with you, '+q.name+'.',why:knows?'I heard about the hit. A sheltered bed is free.':
        p.owedLifeTo===q.id?'You once saved me.':'My friend needs a break.',
      alternative:'Leave them to walk alone.',next:'Stay nearby while they settle into bed.'});
    assign(p,q,id,'Walking with '+q.name,place.path);
    q.path=probe.path; q.job={...probe.job,care:id};
    return begin(book,{id,plan,initiator:p.id,peer:q.id,kind:'rest',at,started:s.gameTime,baseline:q.hp,occasion:key});
  }
}

const games:Partial<Record<SkillKey,string>>={cooking:'recipe riddles',growing:'seed sorting',construction:'bridge puzzles',
  mining:'ore puzzles',medical:'first aid riddles',shooting:'range guessing'};
function occasion(p:Pawn,book:PersonalPlans) {
  const stats=p.lifeStats;
  if (!stats) return;
  const marks:[SkillKey,number,number,string][]=[
    ['medical',stats.patientsTended,1,stats.patientsTended===1?'patient treated':'patients treated'],['mining',stats.tilesMined,4,'veins mined'],
    ['growing',stats.cropsHarvested,4,'harvests'],['cooking',stats.mealsCooked,4,'meals cooked'],
    ['construction',stats.structuresBuilt,8,'builds finished'],
  ];
  for (const [skill,n,step,unit] of marks) {
    if (!(n>=step)) continue;
    // A record is shared. Two growers passing the same harvest total
    // do not give the colony the same invitation twice.
    const key=skill+'-'+Math.floor(Math.log2(n/step));
    if (!book.done.includes(key)) return {skill,key,fact:n+' '+unit+'. Think you can beat me?'};
  }
}

// The challenge comes from work actually done. The previous loser can
// insist on a rematch only after improving the skill that lost the round.
function invite(s:GameState,book:PersonalPlans,p:Pawn,q:Pawn) {
  if (Math.min(p.hp/p.maxHp,q.hp/q.maxHp)<.75 || getRelation(s,p.id,q.id).opinion<5) return;
  const m=book.match;
  const rematch=m && m.student===q.id && m.winner===p.id && q.skills[m.skill]>m.level;
  const milestone=occasion(p,book);
  if (!milestone && !rematch) return;
  // A colleague can counter an invitation with a real hygiene problem.
  // Claim no paid work and let the existing cleaning job do the cleaning.
  const dirt=getColonyIndex(s).filthTiles.find(t=>!t.fire && home(s,t) &&
    close(s,q,{x:t.x+.5,y:t.y+.5},4) && clear(s,{x:t.x+.5,y:t.y+.5}) &&
    !s.pawns.some(a=>a.job.targetX===t.x && a.job.targetY===t.y));
  if (dirt && p.roles.hauler && p.priorities?.hauler!==0) {
    const at={x:dirt.x+.5,y:dirt.y+.5};
    const path=findPath(s,p.x,p.y,dirt.x,dirt.y,{faction:'colony',maxIterations:240});
    if (path.length<=8 && (path.length || close(s,p,at,1)) && path.every(pt=>clear(s,pt))) {
      const plan='cleanup-'+(++s.care!.serial), pair=[p.id,q.id];
      const lead={actor:p.id,other:q.id,knownBy:pair,plan,...pos(p)};
      const exchange=emitLiving(s,{...lead,kind:'fact',text:'Ready for a game, '+q.name+'?'});
      const evidence=emitLiving(s,{kind:'fact',actor:q.id,other:p.id,knownBy:pair,plan,...at,
        text:'We’re tracking dirt through camp. Can we clean up first?'});
      const id=emitLiving(s,{...lead,kind:'decision',choice:'clean',causes:[exchange,evidence],
        text:'I’ll scrub the floor. Our game can wait.',why:q.name+' spotted a dirty floor nearby.',
        next:'Come back when the floor is clear.',alternative:'Play now.',
        debate:{speakers:pair,reporter:q.id,before:'challenge',exchange,evidence,revision:plan+'-clean'}});
      p.job={type:'clean',care:id,targetX:dirt.x,targetY:dirt.y,progress:0,progressMax:1.4,label:'Cleaning before the game'};
      p.path=path;
      return begin(book,{id,plan,initiator:p.id,peer:q.id,kind:'clean',at,started:s.gameTime,baseline:dirt.filth!});
    }
  }
  const table=(getColonyIndex(s).structureTiles.table??[]).find(t=>!t.fire && t.structure?.hp &&
    Math.hypot(t.x+.5-p.x,t.y+.5-p.y)<9 &&
    !s.pawns.some(a=>a.job.targetX===t.x && a.job.targetY===t.y));
  if (!table) return;
  const at={x:table.x+.5,y:table.y+.5};
  const seat=route(s,p,at), other=seat && route(s,q,at,seat.seat);
  if (!seat || !other) return;
  const plan='gathering-'+(++s.care!.serial), pair=[p.id,q.id];
  const lead={actor:p.id,other:q.id,knownBy:pair,plan,...pos(p)};
  const answer={actor:q.id,other:p.id,knownBy:pair,plan,...pos(q)};
  const skill=rematch?m.skill:milestone!.skill;
  const exchange=emitLiving(s,{...lead,kind:'fact',text:milestone?.fact??'How about a break together?'});
  const revise=rematch && milestone?.skill!==skill;
  const evidence=emitLiving(s,{...answer,kind:'fact',text:rematch?
    'I’ve improved at '+skillNames[skill].toLowerCase()+'. Let’s settle our score.':'You’re on. Meet me at the table.'});
  const id=emitLiving(s,{...lead,kind:'decision',causes:[exchange,evidence],choice:rematch?'rematch':'challenge',
    text:rematch?'One more round of '+games[skill]+', '+q.name+'.':
      skill==='growing'?q.name+', can you tell the seeds apart?':
      skill==='cooking'?'Guess the recipe, '+q.name+'. No peeking.':
      'Let’s try '+games[skill]+', '+q.name+'.',
    why:rematch?'You’ve practiced since our last round.':'We finished a job and the table is free.',
    alternative:revise&&milestone?'Play '+games[milestone.skill]+'.':'Take a break alone.',
    next:'Meet at the table. Skill and fatigue decide the round.',memory:rematch?m.effect:undefined,
    debate:revise?{speakers:pair,reporter:q.id,before:milestone?.skill??'break',exchange,evidence,revision:plan+'-rematch'}:undefined});
  assign(p,q,id,seat.path.length?'Walking to the table':'Waiting for '+q.name,seat.path);
  assign(q,p,id,other.path.length?'Walking to the table':'Waiting for '+p.name,other.path);
  return begin(book,{id,plan,kind:'challenge',initiator:p.id,peer:q.id,at,started:s.gameTime,skill,
    baseline:0,occasion:rematch?undefined:milestone?.key});
}

export function personalProgress(s:GameState) {
  const book=s.care?.personal,a=book?.active;
  if (!book || !a) return;
  const p=person(s,a.initiator),q=person(s,a.peer);
  const site=s.tiles[Math.floor(a.at.y)]?.[Math.floor(a.at.x)];
  if (a.kind==='clean') {
    if (p && p.job.care===a.id && p.job.type==='clean' && able(s,p) && site?.filth &&
        s.gameTime-a.started<10 && p.path.every(pt=>clear(s,pt))) {
      if (!p.path.length && close(s,p,a.at,1.5)) a.together=s.gameTime;
      return;
    }
    if (p && a.together && s.gameTime-a.together<.1 && site?.filth===0 &&
        p.job.type==='idle' && close(s,p,a.at,1.5)) {
      emitLiving(s,{kind:'effect',plan:a.plan,actor:p.id,decision:a.id,...a.at,target:'floor',
        action:'clean',before:String(a.baseline),after:'0',text:'The floor is clean. Now for that game.'});
    }
    return stopPersonal(s);
  }
  if (!p || !q || !able(s,p) || !able(s,q) || p.job.care!==a.id || p.job.type!=='socialize' ||
      !site?.structure?.hp || site.fire || !home(s,a.at) || s.gameTime-a.started>15 ||
      p.path.some(pt=>!clear(s,pt)) || q.path.some(pt=>!clear(s,pt)) ||
      (a.kind==='visit' ? q.job.type!=='research'||s.research.activeTech!==a.topic ||
        site.structure.type!=='research_bench'||q.job.targetX!==site.x||q.job.targetY!==site.y :
        q.job.care!==a.id || (a.kind==='rest'? q.job.type!=='sleep'||site.structure.type!=='bed':
        q.job.type!=='socialize'||site.structure.type!=='table'))) return stopPersonal(s);
  if (p.path.length || q.path.length) {
    if (a.kind==='challenge') {
      if (!p.path.length) p.job.label='Waiting for '+q.name;
      if (!q.path.length) q.job.label='Waiting for '+p.name;
    }
    return;
  }
  if (!close(s,p,a.at,1.65) || !close(s,q,a.at,1.8) || !close(s,p,q))
    return stopPersonal(s);
  if (a.kind==='rest' && !isResting(q)) return;
  if (a.together===undefined) {
    a.together=s.gameTime;
    if (a.kind==='challenge') p.job.label=q.job.label='Playing '+games[a.skill!];
    if (a.kind==='visit') p.job.label='Observing '+TECH_TREE.find(t=>t.id===a.topic)!.name;
    if (a.kind==='rest') p.job.label='Sitting with '+q.name;
  }
  p.facing=Math.atan2(q.y-p.y,q.x-p.x);
  if (a.kind==='challenge') q.facing=Math.atan2(p.y-q.y,p.x-q.x);

  if (s.gameTime-a.together < (a.kind==='rest' ? .65 : 4)) return;
  const base={kind:'effect' as const,plan:a.plan,actor:p.id,other:q.id,knownBy:[p.id,q.id],
    ...a.at,decision:a.id};
  if (a.kind==='visit') {
    if (!(s.research.progress[a.topic!]>a.baseline)) return;
    const effect=emitLiving(s,{...base,action:'observe',target:p.id+'-interest',before:'No notes',after:a.topic,
      text:'I took notes on '+TECH_TREE.find(t=>t.id===a.topic)!.name+'.',next:'Ask '+q.name+' for help with research.'});
    book.study={student:p.id,teacher:q.id,effect,day:s.day};
    remember(s,p,q,effect,q.name+' let me study the plans.',1);
  } else if (a.kind==='rest') {
    if (!(q.hp>a.baseline)) return;
    const effect=emitLiving(s,{...base,action:'accompany',target:q.id+'-hp',before:String(a.baseline),after:String(q.hp),
      text:q.name+' is recovering in bed. '+p.name+' stayed nearby.'});
    remember(s,q,p,effect,p.name+' walked me back while I was hurt.',3);
  } else {
    const skill=a.skill!;
    const score=(r:Pawn)=>r.skills[skill]+Math.floor(r.rest/20);
    const winner=score(p)===score(q)?undefined:score(p)>score(q)?p:q;
    const loser=winner===p?q:p;
    const effect=emitLiving(s,{...base,action:'play',target:skill,before:'No score',after:score(p)+' to '+score(q),
      text:winner?winner.name+' won at '+games[skill]+'. '+loser.name+' wants another try.':'A draw at '+games[skill]+'.',
      next:winner?'Improve '+skillNames[skill].toLowerCase()+' before the rematch.':'Back to work.'});
    if (winner) book.match={winner:winner.id,student:loser.id,skill,level:loser.skills[skill],effect,day:s.day};
    else delete book.match;
    for (const [one,two] of [[p,q],[q,p]]) {
      one.joy=Math.min(100,(one.joy??75)+8);
      remember(s,one,two,effect,'Played '+games[skill]+' with '+two.name+'.',2);
    }
  }
  if (a.occasion) mark(book,a.occasion);
  stopPersonal(s);
}

export function personalChoice(s:GameState) {
  const care=s.care!;
  if (s.day<3 || s.hour<6 || s.hour>=22 || s.defense || s.pendingRaidNegotiation ||
      s.workshop?.lesson || s.living?.readiness?.order || !handsFreeActive(s)) return;
  if (!Array.isArray(care.personal?.done) || !Number.isFinite(care.personal.retry))
    care.personal={retry:0,done:[]};
  const book=care.personal;
  if (s.gameTime<book.retry) return;
  const idx=getColonyIndex(s);
  if(idx.blueprints.length || idx.designations.chop.length || idx.designations.mine.length || foodOutlook(s).short)return;
  const free=s.pawns.filter(p=>idle(s,p)).slice(0,8);
  for(const p of free)for(const q of s.pawns) {
    if (p===q || !close(s,p,q) || !able(s,q))continue;
    if (idle(s,q) && (accompany(s,book,p,q) || invite(s,book,p,q)))return;
    if (observe(s,book,p,q))return;
  }
}
