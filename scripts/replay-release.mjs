// ts source driver for the closed-test QC matrix. No emergency commands or field kits.
// node scripts/replay-release.mjs FIRST_SEED COUNT [JOBS] > results.jsonl
// Set DAYS=30 RATE=3 HZ=30 for endurance, REUSE=1 for a single worker with shared module caches.
import {build} from 'esbuild';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (isMainThread) {
  const [start=85301, count=24, jobs=6]=process.argv.slice(2).map(Number);
  const scratch=mkdtempSync(resolve(tmpdir(),'rimfront-replay-'));
  process.on('exit',()=>rmSync(scratch,{recursive:true,force:true}));
  const file=resolve(scratch,'game.mjs');
  await build({stdin:{contents:['engine','mapGen','colonyIndex','simulation'].map(f=>"export * from './src/game/"+f+"';").join('\n'),resolveDir:root},
    bundle:true, platform:'node',format:'esm',outfile:file});
  const queue = [];
  const rates=process.env.RATE ? [+process.env.RATE]:[1,3];
  const frequencies=process.env.HZ ? [+process.env.HZ]:[30,60];
  for (let i=0;i<count;i++) for (const rate of rates) for (const hz of frequencies)
    queue.push({seed:start+i,rate,hz});
  const groups=process.env.REUSE==='1' ? [queue] : queue.map(one=>[one]);
  await Promise.all(Array.from({length:Math.min(jobs,groups.length)},async () => {
    while (groups.length) {
      const workerData={game:pathToFileURL(file).href, runs:groups.shift()};
      await new Promise((ok,fail)=>{
        const w = new Worker(new URL(import.meta.url),{workerData});
        w.on('message',r=>console.log(JSON.stringify(r)));
        w.once('error',fail);
        w.once('exit',n=>n?fail(Error('worker '+n)):ok());
      });
    }
  }));
} else {
  const {runs,game}=workerData;
  const days=Number(process.env.DAYS||7);
  const X = await import(game);
  for(const run of runs) campaign(run);
  function campaign({seed,rate,hz}) {
  let rng=seed,frame=0;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  Date.now=()=>1798361109187+seed*1000+Math.floor(frame/hz*1000);
  const snapshots=process.env.SNAPSHOTS;
  const snapshot=snapshots && resolve(snapshots,seed+'.json');
  const loaded=snapshot && process.env.CAPTURE!=='1' && JSON.parse(readFileSync(snapshot,'utf8'));
  const s=loaded ? loaded.state : X.createInitialGameState('First Roof','temperate','chill','crashlanded',X.generateStartingCrew('crashlanded',true),[],false,false,true,false);
  const living=()=>s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
  const founders=living().map(p=>p.id);
  s.speed=rate;
  s.autonomy.policy.mode='delegate';
  if(loaded) rng=loaded.rng;
  if(snapshot && process.env.CAPTURE==='1') {
    mkdirSync(snapshots,{recursive:true});
    writeFileSync(snapshot,JSON.stringify({state:s,rng,seed,frame}));
    parentPort.postMessage({seed,captured:true});
    return;
  }
  let next=0, day=0, lastDefense, lastSpend=0, threats=0, kits=0, paid=0;
  const first={},faults=[];
  function observe(){
    const counts=X.getColonyIndex(s).structureCounts;
    const time=s.day-1+s.hour/24;
    if(counts.table) first.table??=time;
    if(counts.research_bench) first.desk??=time;
    if(X.getShelterStatus(s).shelteredBeds>=founders.length) first.shelter??=time;
    if(Object.values(s.resources).some(n=>n<-.01||!Number.isFinite(n))) faults.push('stock');
    if(living().some(p=>![p.hp,p.x,p.y,p.food,p.rest].every(Number.isFinite)))faults.push('pawn');
    day=s.day;
  }
  const max=Math.ceil(days*120*hz/(rate===3?3.2:1)*1.2)+80;
  for(;frame<max&&s.day<=days&&!s.gameOver&&!s.victory;frame++){
    if(!s.speed||s.gameTime>=next||day!==s.day||s.pendingEvent||s.pendingRaidNegotiation){
      observe();
      if(s.pendingEvent)X.resolveArrivalEvent(s,living().length<6&&!s.pendingEvent.pursuersCount?'accept':'decline');
      if(s.pendingRaidNegotiation){if(X.resolveRaidNegotiation(s,true))paid++;else X.resolveRaidNegotiation(s,false)}
      if(s.postRaidProposal&&!s.postRaidProposal.resolvedChoice)X.resolvePostRaidProposal(s,'triage');
      if(!s.speed){s.speed=rate;s.pauseReason=null;}
      next=s.gameTime+1;
    }
    X.stepSimulation(s,1/hz);
    if(s.defense) {
      if(lastDefense!==s.defense){threats++;lastDefense=s.defense;lastSpend=0;}
      kits+=s.defense.spent-lastSpend;
      lastSpend=s.defense.spent;
    }
  }
  observe();
  if(frame>=max)faults.push('stalled');
  parentPort.postMessage({seed,rate,hz,day:s.day,alive:living().length,founders:living().filter(p=>founders.includes(p.id)).length,
    deaths:s.memorials.length,causes:s.memorials.map(m=>m.causeOfDeath??m.cause),first,paid,threats,kits,faults:[...new Set(faults)],
    projects:s.autonomy.projects.map(p=>[p.goal,p.status,p.blocked]),clock:s.simulation});
  }
}
