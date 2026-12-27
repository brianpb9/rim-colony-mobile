// QA-only browser observer. Requires VITE_WATCH_QA=1 (local builds only).
// NODE_PATH=/path/to/playwright-core/.. node scripts/record-watch.cjs URL DIR SEED [seconds] [1|3]
// Until activation, Play now → Watch → Hands-free. No input after clicking Start.
// SCREEN=1 preflights a *copy* of each candidate using the exact frozen source.
// All rejected projections go to candidates.jsonl and are never counted as playtests.
const {chromium,webkit}=require('playwright-core');
const {installFrameObserver,frameFiles}=require('./watch-frames.cjs');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const [url,dir,start='95001',length='1800',speed='1']=process.argv.slice(2);
const e=process.env;
const file=name=>path.join(dir,name);
fs.mkdirSync(dir,{recursive:true});
const save=(name,data)=>fs.writeFileSync(file(name),JSON.stringify(data));
function attach({length}) {
  let zero,frame=0,valid=true,last,latest=0,rate,done=false,priorFlags='',lastHeartbeat=-5;
  window.trace=[];
  let inputs=0,overrides=0,violations=0;
  const detected=new Set();
  const elapsed=()=>(performance.now()-zero)/1000;
  const event=(type,data={})=>{
    if(zero!==undefined&&!done)window.trace.push({type,t:elapsed(),sim:window.rimfrontQA().gameTime,...data});
  };
  for(const name of ['pointerdown','pointerup','click','wheel','keydown','touchstart']) {
    addEventListener(name,ev=>{
      if(zero===undefined || done)return;
      inputs++;
      event(ev.isTrusted?'input':'autoclick',{name});
    },true);
  }
  document.addEventListener('visibilitychange',()=>event(document.hidden?'hidden':'visible'));
  addEventListener('error',ev=>event('error',{message:ev.message}));
  addEventListener('unhandledrejection',ev=>event('error',{message:String(ev.reason)}));
  const watch=()=>document.querySelector('[data-testid="watch-mode"]');
  function sample(){
    if(done||zero===undefined)return;
    const t=frame++===0?0:elapsed();
    const s=window.rimfrontQA(), w=watch(), c=window.rimfrontFrame();
    const active=w?.dataset.mandate==='hands-free';
    const modal=!!document.querySelector('dialog[open],[aria-modal="true"],[role="dialog"]:not([hidden])');
    const speed=s.speed;
    const flags=[!w&&'watchExit',document.hidden&&'hidden',modal&&'mandatory',!speed&&'pause',
      !active&&'override',s.gameOver&&'gameover',s.victory&&'victory'].filter(Boolean);
    if(flags.join()!==priorFlags) {
      priorFlags=flags.join();
      if(!active)overrides++;
      if(!speed || modal || !active)valid=false;
    }
    const violation=(id)=>{
      if(!detected.has(id)) {detected.add(id);violations++;valid=false;flags.push('violation');}
    };
    const policy=s.autonomy.policy;
    if ((s.defense?.spent??0)>2)violation('emergency limit');
    if (s.shipLaunch?.active || s.activeExpeditions?.length)violation('departure');
    for(const p of s.autonomy.projects) {
      if(p.decision==='delegate' && p.paid && p.cost.wood>0 && p.woodLeft<policy.reserve)violation('wood '+p.id);
      if(p.decision==='delegate' && policy.overrides[p.goal] && policy.overrides[p.goal]!=='delegate')
        violation('override '+p.id);
    }
    const events=s.living.events.filter(a=>Number(a.id.slice(5))>latest);
    latest=s.living.serial;
    const snap={t,sim:s.gameTime,visible:!document.hidden,watch:!!w,handsFree:active,paused:!speed,
      inputs,overrides,violations,detected:[...detected],speed,flags,day:s.day,hour:s.hour,events,seq:latest,
      focus:w?.dataset.focus,caption:w?.dataset.eventId,line:w?.querySelector('.rw-line')?.textContent,
      camera:[c.x,c.y,c.zoom,c.tile],rng:s.simulation.rng,sequence:s.simulation.sequence,stock:{...s.resources},
      plan:s.autonomy.projects.map(p=>[p.id,p.goal,p.status,p.version,p.ownerId,p.woodLeft,p.paid,p.decision,p.completed]),
      crew:s.pawns.filter(p=>['colony','raider','animal','pet'].includes(p.faction)&&!p.dead).map(p=>[p.id,p.name,p.faction,p.x,p.y,p.job.type,p.job.label,p.hp,p.food,p.rest,p.bleeding,p.downed,p.drafted]),
      fatalities:s.memorials.length,raid:s.pendingRaidNegotiation?.id,visitor:s.pendingEvent?.kind,
      emergency:s.defense?.spent,policy:s.autonomy.policy.mode};
    if(t===0){snap.type='start';lastHeartbeat=t;}
    else if(s.gameOver||s.victory||t>=length) {
      snap.type='end';done=true;
      snap.result=s.gameOver?'lost':s.victory?'victory':valid?'active':'interrupted';
    }
    else if(t-lastHeartbeat>=4.88){snap.type='heartbeat';lastHeartbeat=t;}
    else snap.type='sample';
    window.trace.push(snap);
    if(done)window.watchMeter.stop();
    else setTimeout(sample,Math.min(200,Math.max(15,(length-t)*1000)));
  }
  const start=()=>{
    if (watch()?.dataset.mandate!=='hands-free') return;
    observer.disconnect();
    zero=performance.now();
    window.watchMeter.start(zero);
    sample();
    window.initial=JSON.stringify(window.rimfrontQA());
  };
  const observer=new MutationObserver(start);
  observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-mandate']});
}
(async()=>{
  const browser=await (e.WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']}));
  try {
    for(let i=0;i<100;i++){
      const seed=Number(start)+i;
      const viewport={width:390,height:844};
      const ctx=await browser.newContext({viewport,hasTouch:true,isMobile:true,deviceScaleFactor:1,
        serviceWorkers:'block',recordVideo:{dir,size:viewport}});
      const p=await ctx.newPage();
      const video=p.video();
      p.setDefaultTimeout(15000);
      p.on('pageerror',err=>console.error('pageerror',err));
      await p.addInitScript(n=>{const original=Math.random;window.restoreRandom=()=>{Math.random=original};
        Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)},seed);
      const btn=name=>p.getByRole('button',{name,exact:true}).first();
      await p.goto(url);
      await btn('Play now').tap();
      if(e.RESUME) {
        await btn('Save colony').tap();
        await btn('More').tap();
        await btn('Main Menu').tap();
        await btn('Continue').tap();
        await btn('Watch').waitFor();
        if (await p.evaluate(()=>!window.rimfrontQA().speed)) await btn('Play simulation').tap();
      }
      await btn('Watch').tap();
      if(speed!=='1')await btn('Set speed '+speed+'x').tap();
      await btn('Hands-free').tap();
      await p.getByTestId('watch-start').waitFor();
      const before=await p.evaluate(()=>{window.restoreRandom();return window.rimfrontQA()});
      save('before.json',before);
      if(e.SCREEN){
        const h=cp.spawnSync('node',['scripts/replay-watch.mjs',String(seed),1,1],{env:{...e,SNAPSHOT:file('before.json'),GROUP:'1',DAYS:speed==='1'?'16':'49',HZ:'30',RATE:speed}});
        if(h.status)throw Error(h.stderr.toString());
        const r=JSON.parse(h.stdout);
        fs.appendFileSync(file('candidates.jsonl'),h.stdout);
        console.log('Projection',seed,before.mapSeed,r.day,r.alive,r.memories,r.debates);
        if(r.result!=='active'||r.memories<1||r.debates<2) {
          await ctx.close();await video.delete();continue;
        }
      }
      const meta={seed,mapSeed:before.mapSeed,build:e.BUILD,version:browser.version(),viewport,speed:+speed,
        ua:await p.evaluate(()=>navigator.userAgent),device:require('node:os').type()+' '+require('node:os').release(),
        clock:new Date().toISOString(),preflight:!!e.SCREEN,resumed:!!e.RESUME};
      save('meta.json',meta);
      const timing=frameFiles(dir);
      await p.evaluate(installFrameObserver);
      await p.evaluate(attach,{length:+length});
      console.log('Activating',meta);
      await btn('Start hands-free').tap();
      // No more inputs or changes to the game. Drain only the observer's buffers.
      await p.waitForTimeout(250);
      const initial=await p.evaluate(()=>window.initial);
      if(!initial)throw Error('Grant not observed');
      fs.writeFileSync(file('initial.json'),initial);
      let lastLog=-30;
      while(true){
        const {chunk,rows}=await p.evaluate(()=>({chunk:window.trace.splice(0),rows:window.watchMeter.drain()}));
        timing.write(rows);
        if(chunk.length) {
          fs.appendFileSync(file('trace.jsonl'),chunk.map(x=>JSON.stringify(x)).join('\n')+'\n');
          const last=chunk.at(-1);
          if(last.t>lastLog+30||last.type==='end'){
            console.log(Math.round(last.t),last.day,last.sim,last.seq,last.flags,last.line);lastLog=last.t;
          }
          if(last.type==='end')break;
        }
        await p.waitForTimeout(1000);
      }
      save('final.json',await p.evaluate(()=>window.rimfrontQA()));
      timing.finish();
      await ctx.close();fs.renameSync(await video.path(),file('screen.webm'));
      return;
    }
    throw Error('No eligible projection');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
