// Run from the project root. No UI, no commands after the initial grant.
// node scripts/replay-watch.mjs 91701 16 6 > tuning.jsonl
// GROUP=1 DAYS=30 RATE=1 HZ=30 [REUSE=1] node scripts/replay-watch.mjs 95101 32 6
import {build} from 'esbuild';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const e=process.env, out=e.OUT;
if(isMainThread){
  const [first=91701,n=16,jobs=6]=process.argv.slice(2).map(Number);
  const scratch=mkdtempSync(resolve(tmpdir(),'rimfront-watch-'));
  if(out)mkdirSync(out,{recursive:true});
  process.on('exit',()=>rmSync(scratch,{recursive:true,force:true}));
  const file=resolve(scratch,'game.mjs');
  await build({stdin:{contents:['engine','mapGen','colonyIndex','simulation','ai/living','ai/apprentice'].map(f=>"export * from './src/game/"+f+"';").join('\n'),resolveDir:process.cwd()},
    bundle:true,platform:'node',format:'esm',outfile:file,plugins:[{name:'quiet-fixture',setup(b){
      b.onLoad({filter:/\/game\/engine\.ts$/},({path})=>{
        const source=readFileSync(path,'utf8');
        if(!source.includes('const allEdges: CardinalEdge[]')) throw Error('Quiet fixture needs review');
        return {loader:'ts',contents:source.replace('const allEdges: CardinalEdge[]',
          "if(state.quietFixture && ['raid','drop_pod_raid','manhunter'].includes(kind)) return; const allEdges: CardinalEdge[]")};
      });
    }}]});
  const queue=[];
  for(const group of e.GROUP?e.GROUP.split(',').map(Number):[1,2,3,4,5,6,7,8])
    for(let seed=first;seed<first+n;seed++)for(const rate of e.RATE?[+e.RATE]:[1,3])
    for(const hz of e.HZ?[+e.HZ]:[30,60])queue.push({group,seed,rate,hz});
  const groups=e.REUSE==='1'?[queue]:queue.map(one=>[one]);
  await Promise.all(Array.from({length:Math.min(jobs,groups.length)},async()=>{
    while(groups.length) await new Promise((ok,fail)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{file:pathToFileURL(file).href,runs:groups.shift()}});
      w.on('message',r=>console.log(JSON.stringify(r)));
      w.once('error',fail);w.once('exit',n=>n?fail(Error('worker '+n)):ok());
    });
  }));
} else {
  const X=await import(workerData.file);
  for(const run of workerData.runs) parentPort.postMessage(replay(run));
  function replay({group,seed,rate,hz}){
    const days=Number(e.DAYS??7);
    const label=[group,seed,rate,hz].join('-');
    const scenario=group===4?'lost_tribe':group===7?'rich_explorer':'crashlanded';
    let rng=seed;
    Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
    Date.now=()=>1798361109187+seed*1000;
    // Keep landing IDs separate from subsequent simulated spawns.
    const landing={rng:seed,sequence:10000000,remainder:0};
    const s=e.SNAPSHOT?JSON.parse(readFileSync(e.SNAPSHOT,'utf8')):X.runWithClock(landing,()=>{
      const crew=group===5?X.suggestedMealCrew():X.generateStartingCrew(scenario,![2,3,8].includes(group));
      return X.createInitialGameState(group<3?'First Roof':'Camp',group===3?'desert':group===4?'tundra':'temperate',
        group<3?'chill':'classic',scenario,crew,[],group===6,false,group<3,group===5);
    });
    if(group===8)s.quietFixture=true;
    s.speed=rate;
    const living=()=>s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
    const founders=living().map(p=>p.id);
    const snapshot=digest(s);
    const save=(name,value)=>writeFileSync(resolve(out,label+'-'+name+'.json.gz'),gzipSync(JSON.stringify(value),{level:2}));
    if(out && rate===1 && hz===30)save('start',s);
    if(!X.startHandsFree(s))throw Error('No mandate');
    const timeline=[],issues=new Set(), idle={},stuck={},idling={};
    let serial=0,day=0,table,used,death,previous,kits=0,raids=0,down=0,med=0,spend=0,next=0,checkpoint;
    const terminal=(days-7.5/24)*120;
    const dt=1/hz,mult=rate===3?3.2:rate===2?1.9:1;
    const start=performance.now();
    for(let frame=0;s.day<=days && !s.gameOver && !s.victory;frame++) {
      if(!s.speed || frame>days*130*hz){issues.add('pause');break}
      if(s.speed!==rate || !X.handsFreeActive(s)){issues.add('authority');break}
      // Stop on the same fixed tick, even if the final 3x frame would overrun it.
      const remain=terminal-s.gameTime-(s.simulation?.remainder??0);
      X.stepSimulation(s,remain<.001 ? 1/(30*mult) : Math.min(dt,remain/mult));
      if(s.living.serial!==serial) {
        for(const event of s.living.events)if(Number(event.id.slice(5))>serial)timeline.push(event);
        serial=s.living.serial;
      }
      if(s.defense) {
        if(previous!==s.defense){raids++;previous=s.defense;spend=0}
        kits+=s.defense.spent-spend;spend=s.defense.spent;
      }
      if(s.gameTime<next && s.day===day)continue;
      next=s.gameTime+1;day=s.day;
      if(X.getColonyIndex(s).structureCounts.table)table??=s.gameTime;
      if(s.autonomy.projects.find(p=>p.goal==='table')?.usedBy.length || s.campLife?.favors?.table)used??=s.gameTime;
      if(s.memorials.length)death??=s.gameTime;
      down=Math.max(down,living().filter(p=>p.downed).length);
      if(out&&e.CHECKPOINT && (!checkpoint || s.gameTime-checkpoint.time>=20))
        checkpoint={time:s.gameTime,state:JSON.stringify(s)};
      if(Object.values(s.resources).some(n=>n<-.01||!Number.isFinite(n)))issues.add('stock');
      if(living().some(p=>![p.hp,p.x,p.y,p.food,p.rest].every(Number.isFinite)))issues.add('pawn');
      for(const p of living()){
        if(p.job.type==='idle'&&!p.path.length)idle[p.id]=(idle[p.id]??0)+1;
        const pos=[p.job.type,Math.round(p.x*5),Math.round(p.y*5),Math.round((p.job.progress??0)*5)].join();
        if(!idling[p.id]||idling[p.id].pos!==pos)idling[p.id]={pos,since:s.gameTime};
        if(!['idle','sleep','research'].includes(p.job.type)) stuck[p.id]=Math.max(stuck[p.id]??0,s.gameTime-idling[p.id].since);
      }
    }
    if(out && (e.TRACE||rate===1&&hz===30))save('events',timeline);
    if(out && (issues.size||s.gameOver) && checkpoint)save('previous',JSON.parse(checkpoint.state));
    const effects=timeline.filter(ev=>ev.kind==='effect');
    const hasEffect=id=>effects.some(ev=>ev.decision===id);
    const stateHash=digest([s.resources,s.day,s.gameTime,s.simulation.rng,s.simulation.sequence,
        s.pawns.map(p=>[p.id,p.job,p.hp,p.x,p.y,p.food,p.rest,p.skills]),s.autonomy,s.workshop,s.deliberation,
        s.tiles.flat().filter(t=>t.structure||t.blueprint).map(t=>[t.x,t.y,t.structure?.type,t.blueprint?.structure])]);
    return {group,seed,rate,hz,days,snapshot,landing,ms:Math.round(performance.now()-start),sim:s.gameTime,day:s.day,
      result:s.gameOver?'lost':s.victory?'won':s.day>days?'active':'interrupted',alive:living().length,
      founders:living().filter(p=>founders.includes(p.id)).length,deaths:s.memorials.length,death,
      causes:s.memorials.map(m=>m.causeOfDeath??m.cause),raids,kits,down,table,used,issues:[...issues],idle,stuck,
      projects:s.autonomy.projects.map(p=>[p.goal,p.status,p.blocked]), effects:effects.length,events:timeline.length,
      debates:timeline.filter(ev=>ev.debate&&hasEffect(ev.id)).length,memories:timeline.filter(ev=>ev.memory&&hasEffect(ev.id)).length,
      lessons:effects.filter(ev=>ev.action==='train').length,clock:s.simulation,eventsHash:digest(timeline),stateHash};
  }
}
