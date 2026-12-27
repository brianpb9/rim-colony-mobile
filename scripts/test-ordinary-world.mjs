// Ordinary play, no injected events or state edits. One cold process per seed.
// node scripts/test-ordinary-world.mjs OUT --seed 153001 --count 24 --jobs 4
// node scripts/test-ordinary-world.mjs HOLDOUT --seed 154001 --count 64 --jobs 4
// Use --mode manual to stop at the first pause. --cut 900 exports an unedited
// playable save 900 seconds after start. --replay SAVE.json checks an import
// in empty storage, using the selected player's mode, for --seconds more.
// --root DIR selects an archived tree. --locked DIR optionally loads incumbent
// campaign snapshots (1-SEED.json.gz). Omit it for the ordinary Play now path.
import { build } from 'esbuild';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

const opts = ['seed','count','seconds','mode','jobs','cut','root','locked','replay','child'];
const {values,positionals} = parseArgs({allowPositionals:true,
  options:Object.fromEntries(opts.map(name=>[name,{type:'string'}]))});
if(positionals.length!==1) throw Error('Provide one output directory. See usage at the top of this script.');
function integer(name, fallback, min=1) {
  const n=Number(values[name]??fallback);
  if(!Number.isSafeInteger(n)||n<min)throw Error('Invalid --'+name);
  return n;
}
const out=resolve(positionals[0]),bundle=resolve(out,'ordinary-engine.mjs');
const source=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
const seed0=integer('seed',153001),count=integer('count',1),workers=Math.min(count,integer('jobs',2));
const seconds=integer('seconds',1800),cut=integer('cut',0,0),mode=values.mode??'auto';
if(!['auto','manual'].includes(mode)||cut>seconds||values.replay&&(count>1||values.locked)){
  throw Error('Choose --mode auto|manual, --cut no later than --seconds and one source for replay.');
}
const hash=data=>createHash('sha256').update(data).digest('hex');
const round=n=>Math.round(n*1000)/1000;
const zip=(path,data)=>fs.writeFileSync(path,gzipSync(JSON.stringify(data),{level:2}));
const add=(dict,k,n=1)=>dict[k]=(dict[k]??0)+n;
const start=performance.now();

// A real library with an empty in-memory backing store. No navigator, local files,
// scenario patches or test-only calls are used by the game during play.
function emptyStorage(){
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k),
    clear:()=>data.clear(),get length(){return data.size},key:i=>[...data.keys()][i]??null};
}
async function run(seed){
  let random=seed,frame=0;
  Math.random=()=>((random=(Math.imul(random,1664525)+1013904223)>>>0)/4294967296);
  Date.now=()=>1798367480490+seed*1000+Math.floor(frame*1000/30);
  globalThis.localStorage=emptyStorage();
  const X=await import(pathToFileURL(bundle));
  const base=resolve(out,String(seed));
  let s,initial;
  if(values.replay){
    const raw=fs.readFileSync(values.replay,'utf8');
    const imported=X.importColonyFile(raw);
    if(!imported.ok)throw Error(imported.error);
    s=X.loadSaveSlot(imported.colonyId);
    if(!s)throw Error('Import did not load');
    initial=hash(raw);
    if(s.autopilot?.enabled && mode==='manual')throw Error('This save is already on Autopilot');
    X.restoreAutopilot(s);
  }else{
    s=values.locked?JSON.parse(gunzipSync(fs.readFileSync(resolve(values.locked,'1-'+seed+'.json.gz')))):
      X.createInitialGameState('First Roof','temperate','chill','crashlanded',
        X.generateStartingCrew('crashlanded',true),[],false,false,true);
    initial=hash(JSON.stringify(s));
    zip(resolve(out,'snapshots','1-'+seed+'.json.gz'),s);
    const saved=X.saveNewColony(s);
    if(!saved.ok)throw Error(saved.error);
  }
  if(mode==='auto'&&!X.handsFreeActive(s)&&!X.activateAutopilot(s))throw Error('Autopilot unavailable');
  if(!s.simulation||s.speed!==1)throw Error('Expected a running 1× First Roof save');
  const roster=()=>s.pawns.filter(p=>p.faction==='colony');
  const begin=s.gameTime,ids=roster().map(p=>p.id),names={},events=[],watch=[],news=[];
  const flags=new Set(),first={},counts={},seen=new Set(),previous=new Map();
  const windows=Array.from({length:Math.ceil(seconds/600)},(_,i)=>({
    from:i*600,duration:0,events:{},topics:{},shown:{},decisions:{},effects:{},memories:{},opinions:{plus:0,minus:0}
  }));
  let window=windows[0],sim=round(begin),baseline=!!values.replay,peak=0,peakCash=0,peakPoor=0;
  const track=(kind,key,detail={})=>{
    if(baseline)return;
    first[kind]??=sim;
    add(counts,kind);add(window.events,kind);
    events.push({sim,kind,key,...detail});
  };
  const once=(kind,id,detail)=>{
    const k=kind+':'+id;
    if(!seen.has(k)){seen.add(k);track(kind,id,detail)}
  };
  const change=(key,value,fn)=>{
    const old=previous.get(key);
    if(value!==old){previous.set(key,value);fn(value,old)}
  };
  let lastLife=s.living?.serial??0,lastNews=s.campNews?.entries?.[0]?.id??0;
  const payments=[],watchActions={},watchTopics={},captions=[],shown={};
  // Model the automatic camera selector in parallel. No HUD, input, clock or
  // simulation events are injected. A 5-tick sample approximates the HUD’s
  // 165-ms interval at 1×. This measures selected lines, not screen visibility.
  const director=mode==='auto'?new X.WatchDirector(s):undefined;
  const captionsSeen=new Set();
  function sampleDirector(){
    if(!director)return;
    const project=s.autonomy?.projects.find(p=>p.status==='building'||p.status==='gathering');
    const ev=director.tick(s,5/30,project).event;
    if(!ev||captionsSeen.has(ev.id))return;
    captionsSeen.add(ev.id);
    const topic=topicFor(ev.plan);
    if(topic){
      add(shown,topic);add(window.shown,topic);
      once('director.'+topic,ev.id,{plan:ev.plan});
    }
    captions.push({sim,id:ev.id,topic,plan:ev.plan,text:ev.text});
  }
  const topicFor=plan=>({
    'market':'market', 'challenge':'house', 'letter':'house', 'house':'house','heir':'house',
    'ring':'ring','belief':'belief','beliefs':'belief','oath':'belief','last':'inheritance'
  })[plan.split('-')[0]];
  const joined=new Set(ids);
  function records(){
    const l=s.living;
    if(l?.serial>lastLife){
      for(const ev of l.events){
        const num=Number(ev.id.slice(5));
        if(num<=lastLife)continue;
        if(num!==lastLife+1)flags.add('watch-gap');
        lastLife=num;watch.push(ev);
        if(ev.action)add(watchActions,ev.action);
        const topic=topicFor(ev.plan);
        if(topic){add(watchTopics,topic);once('watch.'+topic,ev.id,{action:ev.action,plan:ev.plan})}
        const bucket=ev.kind==='decision'?window.decisions:ev.kind==='effect'?window.effects:null;
        if(bucket)add(bucket,ev.action||ev.plan.split('-')[0]);
      }
    }
    const list=s.campNews?.entries;
    if(list?.[0]?.id>lastNews){
      for(let i=list.length-1;i>=0;i--){
        const ev=list[i];
        if(ev.id<=lastNews)continue;
        if(lastNews&&ev.id!==lastNews+1)flags.add('news-gap');
        lastNews=ev.id;news.push(ev);
        add(window.topics,ev.category);track('news.'+ev.category,ev.id,{title:ev.title});
      }
    }
  }
  // Observe transitions, not days with a standing condition. A direct account is
  // not hearsay, an initial keeper is not a succession, and a newsroom item is
  // not evidence that money moved.
  function politics(){
    const c=s.civicLife,q=c?.plot,m=s.beliefs?.movement;
    if(q){
      once('challenge',q.id,{actor:q.actor,target:q.target,office:q.office,cause:q.cause});
      if(q.state==='split')once('split',q.id);
      const voter=q.accounts?.find(a=>a.listener===q.witness);
      if(voter)once(voter.hops?'vote.hearsay':'vote.direct',q.id,{listener:voter.listener,via:voter.via});
      for(const a of q.accounts??[])if(a.hops>0){
        const key=q.id+':'+a.listener;
        once('rumor',key,{via:a.via,claim:a.claim,credibility:a.credibility});
        if(a.claim!=='hearing')once('distorted',key);
        if(a.check)once('check.'+a.check,key);
      }
    }
    if(c?.heir){
      once('heir',c.heir.id+':'+c.heir.from,{to:c.heir.id,reason:c.heir.endorsement?.reason});
      if(c.heir.endorsement?.plan?.startsWith('challenge-'))once('concession',c.heir.endorsement.plan);
    }
    for(const letter of c?.letters??[]){
      once('letter',letter.key,{writer:letter.writer,accused:letter.accused});
      if(letter.reader)once('letter.read',letter.key,{reader:letter.reader});
      if(letter.reconciled)once('letter.reconciled',letter.key);
    }
    const latest=c?.keepers?.at(-1);
    if(latest&&!latest.reason&&c.keepers.length>1){
      const prev=c.keepers.at(-2);
      if(prev.id!==latest.id)once('succession',latest.id+':'+latest.from,{from:prev.id,to:latest.id,reason:prev.reason});
    }
    if(s.mayorId)change('mayor',s.mayorId,(id,old)=>track(old?'newMayor':'mayor',id,{old}));
    if(m)once(m.stage,m.started,{cause:m.cause,members:[...m.members]});
    for(const d of s.protection?.cases??[]){
      const {id,lender,worker,fee,sum,runner,warned,outcome}=d;
      once('debt',id,{lender,worker,fee,sum});
      if(fee)once('debt.fee',id);
      if(runner)once('debt.collector',id,{runner});
      if(warned)once('debt.threat',id);
      // A lender recruiting an accomplice is not proof the accomplice
      // actually got a share. Count split proceeds only on the real transfer.
      if(d.cut)once('debt.sharedFee',id,{lender,worker,runner,cut:d.cut});
      if(d.cut&&(!runner||outcome!=='ransom'||!fee))flags.add('invalid-collection');
      if(outcome)once('debt.'+outcome,id,{text:d.text});
    }
    const vigil=s.protection?.vigil;
    if(vigil)once('vigil',vigil.began,{lost:vigil.lost,speaker:vigil.speaker});
    if(vigil?.member)once(vigil.scar?'vigil.refused':'vigil.joined',vigil.began,{member:vigil.member});
  }
  function wallets(){
    const e=s.economy;
    if(!e)return;
    const cash=e.accounts.reduce((n,a)=>n+a.silver,0);
    peakCash=Math.max(peakCash,cash);
    if(cash>0)once('purse','personal');
    let poor=0;
    for(const a of e.accounts){
      if(!Number.isSafeInteger(a.silver)||a.silver<0)flags.add('invalid-purse');
      change('cash:'+a.id,a.silver,(v,o=0)=>{if(v!==o)track('wallet',a.id,{from:o,to:v})});
      if(a.earned>0)once('wages',a.id);
      if(a.short>=2)once('repeatMiss',a.id);
      if(a.short>=2&&a.silver<(e.price||a.missedPrice||1))once('pricedOut',a.id);
    }
    for(const p of roster())if(!p.dead&&X.livelihoodOf(s,p).poor){
      poor++;once('hardship',p.id);
    }
    peakPoor=Math.max(peakPoor,poor);
    for(const key of ['paid','sales','missed','black']){
      const v=e.independent?.[key];
      if(v>0)change('market:'+key,v,(n,old=0)=>track('market.'+key,n,{delta:n-old}));
    }
    for(const d of e.depots)if(!Number.isSafeInteger(d.silver)||d.silver<0)flags.add('depot');
    const offers=e.independent?.events;
    if(offers?.length)change('recentSale',offers[0],()=>{
      for(let i=offers.length-1;i>=0;i--){
        const evt=offers[i],id=[evt.day,evt.hour,evt.actor,evt.kind,evt.depot].join(':');
        if(seen.has(id))continue;
        seen.add(id);
        if(baseline)continue;
        payments.push({sim,...evt});
        if(evt.kind==='miss'&&evt.other)once('market.witnessed',id,{other:evt.other,text:evt.text});
        if(evt.kind!=='miss')once('payment.'+evt.kind,id,{amount:evt.amount,black:evt.black});
      }
    });
    const loads=e.roads.reduce((n,r)=>n+r.loads,0);
    if(loads>0)change('loads',loads,(n,old=0)=>track('foreignTrade',n,{delta:n-old}));
    if(e.roads.some(r=>r.closedUntil>s.day))once('embargo','any');
    if(e.roads.some(r=>r.trust>=4))once('compact','any');
  }
  function people(){
    const people=roster();
    peak=Math.max(peak,people.filter(p=>!p.dead).length);
    for(const p of people){
      names[p.id]=p.name;
      if(!joined.has(p.id)){joined.add(p.id);track('arrival',p.id)}
      if(p.dead)once('death',p.id);
      if(p.buried)once('burial',p.id);
      const x=p.lastPay;
      if(x)once('lastPay.'+x.state,p.id,{...x});
      const memories=p.memories??[];
      if(memories[0])change('memory:'+p.id,memories[0].id,()=>{
        for(const mem of memories){
          if(seen.has(mem.id))continue;
          seen.add(mem.id);
          if(baseline)continue;
          add(window.memories,mem.kind);
          if(mem.opinionDelta){
            track(mem.opinionDelta>0?'positiveMemory':'negativeMemory',p.id,
              {other:mem.otherId,reason:mem.kind,delta:mem.opinionDelta,text:mem.summary});
          }
        }
      });
      const edges=s.relationships?.[p.id];
      if(!edges)continue;
      for(const other in edges){
        if(!joined.has(other))continue;
        const edge=edges[other],key=p.id+'>'+other;
        if(!Number.isFinite(edge.opinion)||Math.abs(edge.opinion)>100)flags.add('invalid-opinion');
        change(key,edge.opinion,(n,old=0)=>{
          if(baseline||n===old)return;
          const delta=n-old;
          window.opinions[delta>0?'plus':'minus']+=delta;
          track(delta>0?'opinionUp':'opinionDown',key,{delta,to:n});
        });
        if(['rival','friend','lover','spouse','ex'].includes(edge.status))once('bond.'+edge.status,key);
      }
    }
  }
  const observe=()=>{records();people();politics();wallets()};
  observe();baseline=false;
  let exportInfo;
  for(;frame<seconds*30;){
    if(!s.speed||X.decisionBlocks(s)||s.gameOver||s.victory)break;
    if(s.speed!==1){flags.add('speed-changed');break}
    window=windows[Math.floor(frame/18000)];
    X.stepSimulation(s,1/30);
    frame++;sim=round(s.gameTime);
    if(s.defense?.spent>2)flags.add('excess-aid');
    if(s.living?.tributeReceipt)flags.add('tribute');
    if(mode==='manual'&&X.handsFreeActive(s))flags.add('unexpected-mandate');
    if(mode==='auto'&&!s.victory&&!s.gameOver&&!X.handsFreeActive(s))flags.add('lost-mandate');
    // Tick-level changes in short-lived pay states are sampled every frame.
    for(const p of s.pawns)if(p.lastPay&&!seen.has('lastPay.'+p.lastPay.state+':'+p.id))
      once('lastPay.'+p.lastPay.state,p.id,{...p.lastPay});
    // Remaining counters sample every 200ms of simulated time. Cash snapshots
    // and signed opinions are net changes between samples, not transfers.
    if(frame%6===0)observe();
    if(frame%5===0)sampleDirector();
    if(frame%30===0){
      if(Object.values(s.resources).some(v=>!Number.isFinite(v)||v<-.001))flags.add('stock');
      if(roster().some(p=>![p.x,p.y,p.mood,p.hp].every(Number.isFinite)))flags.add('resident');
    }
    if(cut&&frame===cut*30){
      const raw=X.exportCurrentProgress(s),file=seed+'-at-'+cut+'.json';
      fs.writeFileSync(resolve(out,file),raw);
      exportInfo={file,sim,sha256:hash(raw)};
    }
  }
  observe();
  const status=s.gameOver?'lost':s.victory?'won':!s.speed||X.decisionBlocks(s)?'paused':frame===seconds*30?'full':'stopped';
  if(mode==='auto'&&status==='paused')flags.add('auto-pause');
  if(status==='full'&&Math.abs(s.gameTime-begin-seconds)>.001)flags.add('clock');
  if(cut&&!exportInfo)flags.add('cut-not-reached');
  if(!values.replay && s.economy?.independent){
    const {paid,sales,missed,black}=s.economy.independent;
    if(paid!==payments.reduce((n,v)=>n+(v.kind==='pay'?v.amount:0),0) ||
       sales!==payments.filter(v=>v.kind==='sale').length || missed!==payments.filter(v=>v.kind==='miss').length ||
       black!==payments.filter(v=>v.black&&v.kind!=='miss').length)flags.add('payment-gap');
  }
  for(const w of windows){
    w.duration=round(Math.max(0,Math.min(600,s.gameTime-begin-w.from)));
    w.topicDiversity=Object.keys(w.topics).length;
    w.newsTypes=[...new Set(news.filter(n=>n.sim>begin+w.from&&n.sim<=begin+w.from+600).map(n=>n.title))];
    w.effectDiversity=Object.keys(w.effects).length;
  }
  const outcome=hash(JSON.stringify([s.gameTime,s.simulation,s.resources,s.memorials,s.relationships,
    roster().map(p=>[p.id,p.x,p.y,p.hp,p.mood,p.skills,p.job,p.lastPay]),s.civicLife,s.beliefs,s.economy,s.protection,events,news,watch]));
  const summary={seed,mode,seconds,initial,ids,colonyId:s.colonyId,mapSeed:s.mapSeed,status,pause:s.pauseReason,
    sim,begin:round(begin),day:s.day,alive:roster().filter(p=>!p.dead).length,peak,peakCash,peakPoor,
    outsideLoads:s.economy?.roads.reduce((n,r)=>n+r.loads,0)??0,independent:s.economy?.independent&&
      Object.fromEntries(['mode','paid','sales','missed','black'].map(k=>[k,s.economy.independent[k]])),
    counts,first,windows,news:news.length,watch:watch.length,watchActions,watchTopics,shown,flags:[...flags],exportInfo,outcome};
  zip(base+'.trace.json.gz',{summary,names,events,news,watch,payments,captions});
  return summary;
}
if(values.child){
  const row=await run(integer('child'));
  process.send(row);
}else{
  fs.mkdirSync(resolve(out,'snapshots'),{recursive:true});
  const modules=['engine','mapGen','ai/living','ai/handsFree','ai/autopilot','world/economy','storage','../components/watchDirector'];
  await build({stdin:{contents:modules.map(x=>"export * from './src/game/"+x+"';").join('\n'),resolveDir:source},
    bundle:true,platform:'node',format:'esm',outfile:bundle});
  let cursor=0;
  const results=[];
  const file=resolve(out,'runs.jsonl');
  fs.writeFileSync(file,'');
  await Promise.all(Array.from({length:workers},async()=>{
    while(cursor<count){
      const seed=seed0+cursor++;
      const row=await new Promise((ok,fail)=>{
        const p=fork(fileURLToPath(import.meta.url),[...process.argv.slice(2),'--child',String(seed)]);
        let row;
        p.once('message',v=>row=v);
        p.once('error',fail);
        p.once('exit',code=>code||row?.seed!==seed?fail(Error('Seed '+seed+' failed')):ok(row));
      });
      results.push(row);fs.appendFileSync(file,JSON.stringify(row)+'\n');
    }
  }));
  results.sort((a,b)=>a.seed-b.seed);
  const status={},flags={},worlds={},topicDiversity={},effectDiversity={},lateTopics={},lateEvents={};
  let completeLate=0;
  for(const row of results){
    add(status,row.status);
    row.flags.forEach(k=>add(flags,k));
    Object.keys(row.counts).forEach(k=>add(worlds,k));
    const late=row.windows[2];
    if(late?.duration===600){
      completeLate++;
      add(topicDiversity,late.topicDiversity);add(effectDiversity,late.effectDiversity);
      Object.keys(late.topics).forEach(k=>add(lateTopics,k));
      Object.keys(late.events).forEach(k=>add(lateEvents,k));
    }
  }
  const report={seed:seed0,count,mode,seconds,workers,hz:30,speed:1,status,flags,worlds,
    minutes20to30:{complete:completeLate,topicDiversity,effectDiversity,lateTopics,lateEvents},
    sourceHash:hash(fs.readFileSync(bundle)),elapsed:round((performance.now()-start)/1000)};
  fs.writeFileSync(resolve(out,'summary.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}
