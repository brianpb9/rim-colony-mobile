// node scripts/watch-evidence.mjs SESSION_DIR
// Produce an auditable subset from the actual HUD and simulation samples.
// The raw trace is never edited. All exclusions remain visible in review.json.
// Run from the same source revision as the browser recording.
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
const root=resolve(process.argv[2]);
const read=file=>readFileSync(resolve(root,file),'utf8');
const meta=JSON.parse(read('meta.json')), raw=read('trace.jsonl').trim().split('\n').map(JSON.parse);
const start=raw[0], end=raw.at(-1);
const marks=new Map(), seen=new Map(), textCounts=new Map(), events=new Map(), omit=[], audit=[], gaps=[0];
const frames=raw.filter(a=>a.crew);
const id='HF-'+meta.build+'-'+meta.seed;
const video=process.env.MOVIE||'screen.webm';
const offset=Number(process.env.OFFSET??0);
const clip=t=>video+'#t='+(offset+t).toFixed(2);
const body=new Set(['build','repair','share','rescue','prepare','learn','deliver','protect','assign','care','train','explore','adapt','provision']);
const hash=source=>createHash('sha256').update(source).digest('hex');
const screens=[];
let card,pose,held=0,unframed=0;
for(const r of frames){
  for(const e of r.events)events.set(e.id,{...e,t:r.t});
  const [x,y,z,unit]=r.camera;
  const person=r.crew.find(p=>p[0]===r.focus);
  const inFrame=(a,b)=>Math.abs((a*unit-x)*z)<195 && (b*unit-y)*z<295 && (b*unit-y)*z> -347;
  const visible=person && inFrame(person[3],person[4]);
  if(person&&!visible)unframed++;
  if(r.caption && r.caption!==card){
    screens.push({at:r.t,caption:r.caption,focus:r.focus,text:r.line});
    textCounts.set(r.line,(textCounts.get(r.line)||0)+1);
  }
  card=r.caption;
  if(card&&r.line){
    const e=events.get(card);
    if(!seen.has(card))seen.set(card,r.t);
    // Only count a caption when its text matches and the actor or subject
    // actually enters the open map, not behind the bars.
    if(e && e.text===r.line && !marks.has(card) &&
        (visible && r.focus===e.actor || Number.isFinite(e.x)&&inFrame(e.x,e.y)))marks.set(card,r.t);
  }
  const key=person&&[r.focus,person[5],Math.round(person[3]*4),Math.round(person[4]*4)].join('/');
  if(key && key===pose?.key)held=Math.max(held,r.t-pose.t);else pose={t:r.t,key};
}
for(const r of screens){gaps.push(r.at-(screens[screens.indexOf(r)-1]?.at||0))}
gaps.push(end.t-(screens.at(-1)?.at||0));
const pairs=new Map(), allPairs=[];
const relevant=[...events.values()].filter(d=>d.kind==='decision'&&d.memory&&d.offers);
if(relevant.length){
  const game=await build({stdin:{contents:["engine","ai/living","ai/apprentice"].map(x=>"export * from './src/game/"+x+"';").join('\n'),resolveDir:process.cwd()},format:'esm',platform:'node',bundle:true,write:false});
  const X=await import('data:text/javascript;base64,'+Buffer.from(game.outputFiles[0].contents).toString('base64'));
  const actual=JSON.parse(read('initial.json'));
  X.startHandsFree(actual);
  const mult=actual.speed===3?3.2:actual.speed===2?1.9:1;
  function tick(s){X.stepSimulation(s,1/(30*mult))}
  for(const d of relevant){
    let limit=220000;
    while(actual.gameTime+1/30<d.sim-1e-6&&actual.speed&&!actual.gameOver&&--limit)tick(actual);
    const before=JSON.stringify(actual);
    const variants=['full','withoutFavor','irrelevantRemoved'].map(label=>{
      const s=JSON.parse(before);
      X.startHandsFree(s);
      const debt=s.workshop?.favors[d.actor];
      if(label==='withoutFavor' && debt?.effect===d.memory)delete s.workshop.favors[d.actor];
      if(label==='irrelevantRemoved'){
        const item=s.living.events.findIndex(e=>e.id!==d.memory&&e.plan!==d.plan&&e.kind==='fact');
        if(item>=0)s.living.events.splice(item,1);
      }
      tick(s);
      const decision=s.living.events.findLast(e=>e.plan===d.plan&&e.kind==='decision');
      return {label,choice:decision?.choice,offers:decision?.offers,teacher:s.workshop?.lesson?.teacher,
        student:s.workshop?.lesson?.student,jobs:s.pawns.filter(p=>p.job.lesson).map(p=>[p.id,p.job.label]),sim:s.gameTime};
    });
    const [u,v,w]=variants;
    const proven=!!(u.choice && v.choice && w.choice && u.choice===d.choice && v.choice!==d.choice &&
      w.choice===d.choice && u.student!==v.student && u.teacher===v.student && u.student===w.student &&
      actual.workshop?.favors[d.actor]?.effect===d.memory && Math.abs(u.sim-d.sim)<1e-6);
    const replay={at:d.id,sim:d.sim,actor:d.actor,memory:d.memory,state:hash(before),proven,variants};
    allPairs.push(replay);
    if(proven)pairs.set(d.id,replay);
  }
}
const journal=[], kept=new Map();let cnt=0;
function push(row) {journal.push(row);kept.set(row.id,row)}
for (const r of raw) {
  const {t,sim,type,visible,watch,handsFree,paused,inputs,overrides,violations,speed}=r;
  const status={id:'obs-'+(++cnt),type,t,sim,visible,watch,handsFree,paused,inputs,overrides,violations,speed};
  if(type==='start')push({...status,mode:'hands-free',driver:false,source:'browser',build:meta.build,device:meta.ua+' / '+meta.device,
    snapshot:hash(read('initial.json')),run:id,recording:video});
  if(!r.crew){push({type,id:'notice-'+cnt,t,sim});continue}
  for(const e of r.events) {
    const shown=marks.has(e.id);
    const record={type:e.kind,t,sim:e.sim,id:e.id};
    const skip=reason=>omit.push({id:e.id,reason});
    if(e.sim<start.sim) {skip('pre-activation');continue}
    if(e.kind==='fact'){
      push({...record,fact:e.text,knownBy:e.knownBy});
    }else if(e.kind==='decision'){
      const causes=e.causes??[];
      if(!e.choice || !e.authority || !causes.length || !causes.every(ref=>kept.get(ref)?.knownBy?.includes(e.actor))) {
        skip('missing linked fact or authority in this session');continue
      }
      const p=pairs.get(e.id);
      if(e.memory && !p){skip('no matched full-state replay');continue}
      const debate=e.debate;
      if(debate && (!kept.get(debate.evidence)?.knownBy?.includes(debate.reporter)||e.choice===debate.before)) {
        skip('report or changed choice not demonstrated');continue;
      }
      push({...record,actor:e.actor,choice:e.choice,plan:e.plan,causes,authority:e.authority,authorized:true,
        initiator:'resident',debate,...(p?{memory:e.memory,choiceWithoutMemory:p.variants[1].choice,
        pairedReplay:'forks.json#'+e.id}:{})});
    }else if(e.kind==='effect'){
      const d=kept.get(e.decision);
      if(!d || d.sim>=e.sim || d.plan!==e.plan || !body.has(e.action)||!e.before||!e.after||e.before===e.after) {
        skip('not a separate later domain change on a tracked decision');continue;
      }
      push({...record,kind:e.action,plan:e.plan,decision:e.decision,proof:'world-'+e.id,target:e.target,
        before:e.before,after:e.after,knownBy:e.knownBy,shown,clip:shown?clip(marks.get(e.id)):undefined});
    }
  }
  for(const tag of r.flags)push({type:tag==='override'?'violation':tag,id:tag+'-'+cnt,t,sim});
  if(r.caption && t>=1500 && t<=1800 && marks.get(r.caption)===t) {
    const e=events.get(r.caption);
    // The promise must be on screen. A future plan in an unopened Why panel
    // alone does not count. The branch of practice that incurs a debt names it.
    if(e?.kind==='effect' && e.next && r.line.includes(e.next) &&
       e.next.startsWith('I owe ') && kept.has(e.decision) && shownEffect(e)) {
      push({id:'follow-'+e.id,type:'thread',actor:e.actor,decision:e.decision,next:e.next,t,sim,shown:true,clip:clip(t)});
    }
  }
  if(type==='heartbeat'||type==='end')push({...status,result:r.result});
}
function shownEffect(e){return kept.get(e.id)?.shown===true}
const summary={run:id,source:meta,seconds:end.t,sim:end.sim-start.sim,result:end.result,day:end.day,hour:end.hour,
  actualRatio:(end.sim-start.sim)/end.t,inputs:end.inputs,overrides:end.overrides,violations:end.violations,flags:[...new Set(frames.flatMap(f=>f.flags))],
  range:frames.length,heartbeats:journal.filter(x=>x.type==='heartbeat').length,unframedSamples:unframed,
  eventCount:events.size,captionCount:seen.size,visibleCount:marks.size,offScreen:[...seen.keys()].filter(k=>!marks.has(k)),
  withoutCaption:[...events.keys()].filter(k=>!seen.has(k)),repeated:[...textCounts].filter(([,n])=>n>1),
  longestGapBetweenCaptionStarts:Math.max(...gaps),longestStaticFocusIncludingSleepOrResearch:held,
  maxSimultaneous:Math.max(...frames.map(r=>r.events.length)),keptEffects:journal.filter(e=>e.type==='effect').length,
  losses:end.fatalities,omitted:omit,screen:screens};
for(const [name,data] of Object.entries({'review.json':summary,'forks.json':Object.fromEntries(allPairs.map(p=>[p.at,p])),'scenes.json':[...events.values()].map(e=>({...e,captionAt:seen.get(e.id),framedAt:marks.get(e.id)}))})){
  writeFileSync(resolve(root,name),JSON.stringify(data,null,2));
}
writeFileSync(resolve(root,'watch.jsonl'),journal.map(r=>JSON.stringify(r)).join('\n')+'\n');
console.log(id,end.t,'elapsed,',marks.size,'framed,',pairs.size,'verified memory forks,',omit.length,'excluded');
