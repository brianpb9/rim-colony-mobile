// Local browser telemetry only. No simulation imports, frame scheduling changes
// or player commands. These records never enter the gameplay trace or saves.
const fs = require('node:fs');
const path = require('node:path');

function installFrameObserver() {
  const rows = [];
  let zero, id, prior, priorCaption, live=false, step;
  const sample = (type,raf) => {
    const s=window.rimfrontQA();
    const t=(performance.now()-zero)/1000;
    const visible=!document.hidden && document.visibilityState==='visible';
    const watch=document.querySelector('[data-testid="watch-mode"]');
    const line=watch?.querySelector('.rw-line');
    const text=line?.textContent ?? '';
    const focus=watch?.dataset.focus ?? '';
    const caption=watch?.dataset.eventId ?? '';
    const key=[visible,caption,focus,text,!!watch,innerWidth,innerHeight,!!document.querySelector('dialog[open]')].join('|');
    const row={type,t,sim:s.gameTime,visible,speed:s.speed,watch:!!watch};
    if (type==='frame') {
      const dt=prior && raf-prior.raf;
      row.raf=raf;
      row.ms=dt ?? null;
      row.fps=dt>0 ? 1000/dt : null;
      row.deltaSim=prior ? s.gameTime-prior.sim : null;
      // Optional data sent by App's QA-only tick. Never infer a consumed
      // simulation increment from the browser callback interval.
      if (step?.raf===raf) {
        row.inputMs=step.inputMs;
        row.admittedMs=step.admittedMs;
        row.simulationMs=step.simulationMs;
        row.tickDelta=step.tickDelta;
      }
      prior={raf,sim:s.gameTime};
    }
    // Sample the committed DOM on animation frames. Hit-testing is only done
    // on a change, so ordinary frame reads do not force repeated layout.
    if (priorCaption?.key!==key) {
      let shown=false,clipped=false;
      if (visible && line && !document.querySelector('dialog[open]')) {
        const r=line.getBoundingClientRect();
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        shown=!!r.width && !!r.height && !!hit?.closest('.rw-words');
        clipped=line.scrollHeight>line.clientHeight+1 || line.scrollWidth>line.clientWidth+1;
      }
      const hud={type:'hud',t,sim:s.gameTime,visible,shown,clipped,focus,
        caption:shown?caption:'',line:shown?text:'',byline:shown?[...watch.querySelectorAll('.rw-byline strong,.rw-byline small')].map(n=>n.textContent).join(' · '):''};
      priorCaption={key,hud};
      rows.push(hud);
    }
    row.hudAt=priorCaption.hud.t;
    rows.push(row);
  };
  const frame=raf=>{if(live){sample('frame',raf);id=requestAnimationFrame(frame)}};
  const visibility=()=>{if(live)sample('visibility')};
  window.watchMeter={
    start(origin=performance.now()) {
      zero=origin;
      live=true;
      window.rimfrontTick=record=>{step=record};
      sample('start');
      document.addEventListener('visibilitychange',visibility);
      id=requestAnimationFrame(frame);
    },
    stop(){
      if(!live)return;
      live=false;
      cancelAnimationFrame(id);
      document.removeEventListener('visibilitychange',visibility);
      delete window.rimfrontTick;
      sample('end');
    },
    drain(){return rows.splice(0)}
  };
}

function summary(rows) {
  const frames=rows.filter(r=>r.type==='frame');
  const hud=rows.filter(r=>r.type==='hud'&&r.shown);
  const begin=rows.find(r=>r.type==='start');
  const end=rows.find(r=>r.type==='end') ?? rows.at(-1);
  const real=end.t-begin.t;
  const sim=end.sim-begin.sim;
  const quantiles=values=>{
    const v=values.filter(Number.isFinite).sort((a,b)=>a-b);
    const p=q=>v[Math.max(0,Math.ceil(q*v.length)-1)]??null;
    return {count:v.length,p50:p(.50),p95:p(.95),p99:p(.99),max:p(1)};
  };
  let hiddenSeconds=0,hiddenSim=0,last=begin;
  for (const row of rows) {
    if (!last.visible) {hiddenSeconds+=row.t-last.t;hiddenSim+=row.sim-last.sim}
    last=row;
  }
  const instrumented=frames.filter(f=>f.admittedMs!=null);
  return {
    wallSeconds:real,simulationSeconds:sim,worldDays:sim/120,simPerSecond:sim/real,
    frames:frames.length,averageRafFps:frames.length/real,
    frameIntervalMs:quantiles(frames.map(f=>f.ms)),
    over80ms:frames.filter(f=>f.ms>80).length,
    simulationWorkMs:quantiles(instrumented.map(f=>f.simulationMs)),
    tickDelta:quantiles(instrumented.map(f=>f.tickDelta)),
    cappedSeconds:instrumented.length ? instrumented.reduce((sum,f)=>sum+
      (f.admittedMs>0?Math.max(0,f.inputMs-f.admittedMs):0),0)/1000 : null,
    hiddenSeconds,hiddenSim,visibilityChanges:rows.filter(r=>r.type==='visibility').length,
    hudChanges:hud.length,displayedIds:[...new Set(hud.map(h=>h.caption).filter(Boolean))],
    clippedLines:hud.filter(h=>h.clipped).length
  };
}

function frameFiles(dir) {
  const frames=path.join(dir,'frames.jsonl'),hud=path.join(dir,'hud.jsonl');
  for(const name of [frames,hud])fs.writeFileSync(name,'');
  return {
    write(rows){
      if (!rows.length) return;
      for(const name of [frames,hud]){
        const text=rows.filter(r=>(r.type==='hud')===(name===hud)).map(r=>JSON.stringify(r));
        if(text.length)fs.appendFileSync(name,text.join('\n')+'\n');
      }
    },
    finish(){
      const read=f=>fs.readFileSync(f,'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line));
      const result=summary([...read(frames),...read(hud)].sort((a,b)=>a.t-b.t));
      fs.writeFileSync(path.join(dir,'pacing.json'),JSON.stringify(result,null,2));
      return result;
    }
  };
}
module.exports={installFrameObserver,frameFiles};
