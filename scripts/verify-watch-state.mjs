// Replay actual browser snapshots without a renderer, HUD, or substituted
// decisions. Run from the version of the game named by meta.json.
// node scripts/verify-watch-state.mjs /path/to/session
import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const folder=resolve(process.argv[2]);
const read=f=>readFileSync(resolve(folder,f),'utf8');
const session=JSON.parse(read('meta.json'));
const frames=read('trace.jsonl').trim().split('\n').map(JSON.parse).filter(r=>r.crew);
if(!frames.length || frames[0].type!=='start')throw Error('No start frame');
const bundle=await build({stdin:{contents:"export {stepSimulation} from './src/game/engine';export {startHandsFree} from './src/game/ai/living';",resolveDir:process.cwd()},platform:'node',bundle:true,format:'esm',write:false});
const X=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
// Start at the open consent panel. Calling startHandsFree on initial.json
// would create a second mandate because the grant lives outside the save.
const s=JSON.parse(read('before.json')), firstFrame=JSON.parse(read('initial.json'));
if (s.speed!==0 || s.lastActiveSpeed!==session.speed || s.gameTime!==firstFrame.gameTime)
  throw Error('Unexpected pre-activation snapshot');
s.speed=s.lastActiveSpeed;
s.pauseReason=firstFrame.pauseReason;
if (!X.startHandsFree(s) || s.living.sessions!==firstFrame.living.sessions)throw Error('Unable to reproduce grant');
const dt=1/(30*(session.speed===3?3.2:session.speed===2?1.9:1));
const markers=['seq','rng','sequence','stock','plan','crew','events','fatalities','emergency','raid','visitor','speed','day','hour','policy'];
const failures={},first={}, actual=createHash('sha256'), projected=createHash('sha256');
let serial=0,ticks=0,matched=0;
for(const frame of frames) {
  while(s.gameTime<frame.sim-1e-5 && s.speed && !s.gameOver && !s.victory && ticks<250000) {
    X.stepSimulation(s,dt);ticks++;
  }
  const row={
    seq:s.living.serial,rng:s.simulation.rng,sequence:s.simulation.sequence,stock:s.resources,
    plan:s.autonomy.projects.map(p=>[p.id,p.goal,p.status,p.version,p.ownerId,p.woodLeft,p.paid,p.decision,p.completed]),
    crew:s.pawns.filter(p=>['colony','raider','animal','pet'].includes(p.faction)&&!p.dead).map(p=>[p.id,p.name,p.faction,p.x,p.y,p.job.type,p.job.label,p.hp,p.food,p.rest,p.bleeding,p.downed,p.drafted]),
    events:s.living.events.filter(a=>Number(a.id.slice(5))>serial),
    fatalities:s.memorials.length,emergency:s.defense?.spent,raid:s.pendingRaidNegotiation?.id,
    visitor:s.pendingEvent?.kind,speed:s.speed,day:s.day,hour:s.hour,policy:s.autonomy.policy.mode,
  };
  serial=s.living.serial;
  let exact=true;
  for(const k of markers) {
    const a=JSON.stringify(frame[k])??'-',b=JSON.stringify(row[k])??'-';
    actual.update(a+'\n');projected.update(b+'\n');
    if (a===b)continue;
    exact=false;
    failures[k]=(failures[k]||0)+1;
    let j=0;
    while(j<Math.min(a.length,b.length) && a[j]===b[j])j++;
    first[k]??={t:frame.t,sim:frame.sim,observed:a.slice(Math.max(j-24,0),j+56),replayed:b.slice(Math.max(j-24,0),j+56)};
  }
  if(Math.abs(s.gameTime-frame.sim)>1e-5){
    failures.clock=(failures.clock||0)+1;exact=false;
  }
  if(exact)matched++;
}
const summary={seed:session.seed,build:session.build,ticks,rows:frames.length,matched,end:frames.at(-1).type==='end',
  markers,failures,first,actual:actual.digest('hex'),replay:projected.digest('hex')};
console.log(session.seed,matched,frames.length,summary.end,JSON.stringify(failures));
writeFileSync(resolve(folder,'parity.json'),JSON.stringify(summary,null,2));
if(matched!==frames.length||!summary.end)process.exitCode=1;
