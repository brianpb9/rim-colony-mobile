// Usage: node scripts/replay-encounters.mjs path/to/snapshots > replay.jsonl
// Snapshots include the source game's state, RNG and simulated wall clock at first contact.
import {build} from 'esbuild';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const folder=process.argv[2];
const compiled=await build({stdin:{contents:
  "export * from './src/game/engine';export * from './src/game/ai/defense';",
  resolveDir:process.cwd()},format:'esm',bundle:true,platform:'node',write:false});
const X=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const residents=s=>s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
function replay(snapshot,mode,speed,hz) {
  const {s,seed,frames}=structuredClone(snapshot);
  let frame=0,fx=snapshot.rng;
  Date.now=()=>1798361109187+seed*1000+Math.floor(1000*(frames/30+frame/hz));
  Math.random=()=>((fx=(Math.imul(fx,1664525)+1013904223)>>>0)/4294967296);
  s.simulation={rng:snapshot.rng,sequence:0,remainder:0};
  const ids=residents(s).map(p=>p.id);
  const start=s.gameTime,medicine=s.resources.medicine;
  const events=[],staff=new Map();
  s.autonomy.policy.mode=mode;
  s.speed=speed;
  let last='', spent=0, accepted=false;
  // Same 60 simulation seconds per arm. Ask Me has a one-second human response proxy.
  const speedScale=speed===3?3.2:1;
  for(;frame<Math.round(60*hz/speedScale)&&!s.gameOver;frame++){
    if(s.pendingEvent)X.resolveArrivalEvent(s,residents(s).length<6&&!s.pendingEvent.pursuersCount?'accept':'decline');
    if(s.pendingRaidNegotiation&&!X.resolveRaidNegotiation(s,true))X.resolveRaidNegotiation(s,false);
    if(s.postRaidProposal&&!s.postRaidProposal.resolvedChoice)X.resolvePostRaidProposal(s,'triage');
    if(!s.speed){s.speed=speed;s.pauseReason=null}
    if(s.defense?.order==='ask'&&s.gameTime-s.defense.started>=1) {X.answerDefense(s,true);accepted=true;}
    X.stepSimulation(s,1/hz);
    const d=s.defense;
    const elapsed=+(s.gameTime-start).toFixed(2);
    if(d){
      for(const id of d.controlled) if(!staff.has(id))staff.set(id,elapsed);
      spent=Math.max(spent,d.spent);
    }
    const status=d?[d.order,d.controlled.length,d.spent,d.result].join(' '):'';
    if(last!==status){events.push([elapsed,status||'stood down']);last=status;}
  }
  const lost=ids.length-residents(s).filter(p=>ids.includes(p.id)).length;
  return {seed,mode,speed,hz,people:ids.length,lost,gameOver:s.gameOver,accepted,spent,
    totalMedicine:medicine-s.resources.medicine,firstOrder:[...staff.values()][0]??null,events};
}
const [part=0, parts=1] = process.argv.slice(3).map(Number);
for(const f of readdirSync(folder).sort().filter(f=>/^\d+\.json$/.test(f)).filter((_,i)=>i%parts===part)){
  const input=JSON.parse(readFileSync(join(folder,f),'utf8'));
  for (const mode of ['manual','ask','delegate']) for (const speed of [1,3]) for (const hz of [30,60])
    console.log(JSON.stringify(replay(input,mode,speed,hz)));
}
