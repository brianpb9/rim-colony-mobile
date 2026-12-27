// Node-only playtest harness. Generate one frozen starting snapshot per seed
// (including real starting IDs), then replay with no gameplay driver.
import {build} from 'esbuild';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const own=fileURLToPath(import.meta.url);
const [dir,game,mode,...args]=process.argv.slice(2);
if(!mode)throw Error('Specify output directory, source directory, and mode');
const root=resolve(dir), engine=resolve(root,'sim.mjs'), snapshots=resolve(process.env.SNAP||root,'snapshots');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const save=(file,data)=>fs.writeFileSync(file,gzipSync(JSON.stringify(data),{level:1}));
const read=file=>JSON.parse(gunzipSync(fs.readFileSync(file)));
const short=x=>Number(x.toFixed(3));
const range=(start,n)=>Array.from({length:n},(_,i)=>i+start);
const ref=[...range(91701,32),...range(91801,64)], extra=range(96201,32);
let X;
function run([group,seed,speed,hz,horizon,tribute=0]) {
  const id=[group,seed,speed,hz,horizon,tribute].join('-');
  const scenario=group===4?'lost_tribe':group===7?'rich_explorer':'crashlanded';
  let rng=seed, frame=0;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  Date.now=()=>1798367480490+seed*1000+Math.floor(frame/hz*1000);
  const snap=resolve(snapshots,group+'-'+seed+'.json.gz');
  let s;
  if(fs.existsSync(snap))s=read(snap);
  else{
    if(process.env.SNAP)throw Error('Missing locked snapshot '+snap);
    const crew=group===5?X.suggestedMealCrew():X.generateStartingCrew(scenario,![2,3,8].includes(group));
    s=X.createInitialGameState((group<=2||group===9)?'First Roof':'Test '+['','','reroll','desert','tundra','meal','light','solo','quiet'][group],
      group===4?'tundra':group===3?'desert':'temperate',(group<=2||group===9)?'chill':'classic',scenario,crew,[],group===6,false,(group<=2||group===9),group===5);
    if(group===8||group===9)s.nextEventAt=1e9;
    save(snap,s);
    s=read(snap);
  }
  const initial=hash(s);
  const citizens=()=>s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
  const init=citizens().length;
  s.speed=speed;
  const autopilot=process.env.AUTOPILOT==='1' && !tribute;
  if(!(autopilot?X.activateAutopilot(s):X.startHandsFree(s,{tribute:!!tribute})))throw Error('Permission');
  const events=[],first={},flags=new Set(),names=Object.fromEntries(citizens().map(c=>[c.id,c.name]));
  let serial=0,next=0,peak=0,h7=false,contact,hostiles=0;
  // Sample, never issue work. Idle samples are not proof of an avoidable stall.
  const activity={};
  let nextSample=.5;
  const records=[];
  function observe(){
    const idx=X.getColonyIndex(s), living=citizens();
    peak=Math.max(peak,living.length);
    for(const [k,v] of Object.entries({dorm:idx.shelteredBeds>=init,desk:idx.structureCounts.research_bench,table:idx.structureCounts.table,
      electricity:s.research.unlocked.electricity,panel:idx.structureCounts.solar_panel,bank:idx.structureCounts.battery,
      secondBattery:idx.structureCounts.battery>1,solarOutput:idx.structureCounts.solar_panel && X.getColonyPower(s).generated>0 && s.hour>=6 && s.hour<=19,
      charged:s.batteryCharge>0,sandbag:idx.structureCounts.sandbag,turret:idx.structureCounts.turret,death:s.memorials.length,down:living.some(p=>p.downed)}))
      if(v&&first[k]==null)first[k]=short(s.gameTime);
    if(s.living.serial>serial){
      events.push(...s.living.events.filter(e=>Number(e.id.slice(5))>serial));serial=s.living.serial;
    }
    if(s.day>=8)h7=true;
    if(Object.values(s.resources).some(v=>!Number.isFinite(v)||v<-.001)||living.some(p=>![p.x,p.y,p.hp,p.mood].every(Number.isFinite)))flags.add('invalid');
    next=s.gameTime+1.5;
  }
  const limit=horizon===7?Math.ceil(805*hz/(speed===5?5:speed===3?3.2:1)):Math.round(horizon*hz/(speed===5?5:speed===3?3.2:1));
  for(;frame<limit;){
    // Do not give the 3× group extra world ticks at the finish line.
    // Repeated 1/30 addition reaches H8 on tick 24076 (07:30 start).
    const left=horizon===7 ? 24076/30-s.gameTime-s.simulation.remainder : Infinity;
    if(left<=0)break;
    X.stepSimulation(s,Math.min(1/hz,left/(speed===5?5:speed===3?3.2:1)));frame++;
    if (s.gameTime>=nextSample && horizon!==7) {
      nextSample+=1;
      for(const p of citizens()) {
        const row=activity[p.id]??={name:p.name,counts:{},jobs:{}};
        const j=p.job.type;
        const key=p.awayOnExpeditionId?'away':p.downed?'down':p.drafted?'defend':p.path.length?'travel':
          p.job.lesson?'lesson':['sleep','eat','warm_up','shelter'].includes(j)?'needs':
          ['play_pet','socialize','hearth','visit_grave','recreation'].includes(j)?'social':j==='idle'?'idle':j==='research'?'study':'work';
        row.counts[key]=(row.counts[key]??0)+1;
        row.jobs[j]=(row.jobs[j]??0)+1;
      }
    }
    if(s.gameTime>=next || s.day>=8&&!h7)observe();
    if(s.defense&&s.defense!==contact){
      contact=s.defense;hostiles=s.pawns.filter(p=>['raider','animal'].includes(p.faction)&&!p.dead&&!p.downed&&!p.fleeing).length;
      records.push({time:short(s.gameTime),hostiles,crew:citizens().map(p=>[p.name,short(p.hp),p.weapon]),med:s.resources.medicine});
    }
    if(s.defense?.spent>2)flags.add('medicine');
    if(!tribute && s.living.tributeReceipt)flags.add('unapproved');
    const book=s.living.readiness;
    if(book && (book.steel>242 || book.wood>24 || book.marked>9))flags.add('gear');
    if(s.gameOver||s.victory)break;
    if(!s.speed||X.decisionBlocks(s)||!X.handsFreeActive(s)){flags.add('pause');break}
    if(horizon===7&&h7)break;
  }
  observe();
  if(serial!==events.length)flags.add('missing');
  const impacts=events.filter(e=>e.kind==='effect'&&e.before!==e.after);
  const decisions=events.filter(e=>e.kind==='decision');
  const phases=[0,600,1200].map(start=>{
    const part=decisions.filter(e=>e.sim>=start&&e.sim<start+600);
    const linked=part.filter(d=>impacts.some(a=>a.plan===d.plan&&a.decision===d.id&&a.sim>d.sim));
    const count=list=>list.reduce((r,x)=>{const k=x.plan.split('-')[0];r[k]=(r[k]||0)+1;return r},{});
    return {start,secs:short(Math.min(600,Math.max(0,s.gameTime-start))),choices:count(part),debate:count(part.filter(d=>d.debate)),
      linked:count(linked),changed:count(linked.filter(d=>d.debate)),memory:count(linked.filter(d=>d.memory))};
  });
  const domain=[s.day,s.gameTime,s.resources,s.simulation.rng,s.simulation.sequence,s.autonomy.projects,s.memorials,
    s.pawns.map(p=>[p.id,p.x,p.y,p.hp,p.food,p.rest,p.dead,p.job,p.skills]),s.research,s.relationships,events];
  const status=s.gameOver?'lost':s.victory?'win':flags.has('pause')?'pause':'full';
  const out={group,seed,speed,hz,horizon,tribute,autopilot,activity,initial,domain:hash(domain),rng:s.simulation.rng,day:s.day,sim:short(s.gameTime),
    h7,status,init,peak,alive:citizens().length,first,tableUse:impacts.find(a=>a.action==='share'&&/table/i.test(a.text))?.sim,
    fallen:s.pawns.filter(p=>p.faction==='colony' && p.dead).map(p=>({
      name:p.name,buried:!!p.buried,away:!!p.awayOnExpeditionId,
      x:short(p.x),y:short(p.y),marker:s.tiles[Math.floor(p.y)]?.[Math.floor(p.x)]?.structure?.buriedName,
    })),
    loss:s.memorials.length,causes:s.memorials.map(m=>m.causeOfDeath??m.cause),phases,events:serial,flags:[...flags],raids:records.length,
    paid:s.living.tributeReceipt?.amount??0,balance:s.living.tributeReceipt?.balance,gear:s.living.readiness?.steel,veins:s.living.readiness?.marked,boards:s.living.readiness?.wood};
  if(mode!=='reuse'&&hz===30&&speed===1&&horizon!==7)save(resolve(root,id+'.json.gz'),{events,names,records,history:s.eventHistory,summary:out});
  return out;
}
if(mode==='build'){
  fs.mkdirSync(root,{recursive:true});
  fs.mkdirSync(snapshots,{recursive:true});
  const modules=['engine','mapGen','colonyIndex','ai/living','ai/projects','ai/handsFree','ai/autopilot','social/social'];
  await build({stdin:{contents:modules.map(f=>"export * from './src/game/"+f+"';").join('\n'),resolveDir:resolve(game)},bundle:true,platform:'node',format:'esm',outfile:engine});
} else if(mode==='one'||mode==='reuse'){
  X=await import(pathToFileURL(engine).href);
  for(const a of args)console.log(JSON.stringify(run(a.split(',').map(Number))));
} else {
  let jobs=[];
  const add=(groups,seeds,speeds,hzs,horizon,tribute=0)=>{for(const g of groups)for(const seed of seeds)for(const speed of speeds)for(const hz of hzs)jobs.push([g,seed,speed,hz,horizon,tribute])};
  if(mode==='reference')add([1],ref,[1],[30],1800);
  if(mode==='new')add([1],extra,[1],[30],1800);
  if(mode==='quiet')add([9],range(91801,32),[1],[30],1800);
  if(mode==='tribute')add([1],extra,[1],[30],1800,1);
  if(mode==='matrix')add(range(1,8),range(91701,32),[1,3],[30,60],7);
  if(mode==='freeze')add(range(2,8),range(91701,32),[1],[30],0);
  if(mode==='five')add([1],range(98101,16),[1,5],[30,60],1800);
  if(mode==='long3')add([1],range(91701,32),[3],[30],5760);
  if(mode==='rates')add([1],range(91701,32),[1,3],[30,60],1800);
  if(mode==='sample')add([1],range(+args[0],+args[1]),[1],[30],1800);
  if(!jobs.length)throw Error(mode);
  const output=resolve(root,mode+'.jsonl');
  fs.writeFileSync(output,'');
  await Promise.all(Array.from({length:+process.env.WORKERS||7},async()=>{
    while(jobs.length){
      const tuple=jobs.shift();
      const result=await new Promise((ok,bad)=>{
        const child=spawn(process.execPath,[own,root,game,'one',tuple.join(',')],{stdio:['ignore','pipe','inherit']});
        let line='';child.stdout.on('data',s=>line+=s);
        child.on('close',code=>code?bad(Error('Failed '+tuple)):ok(line));
      });
      if(!JSON.parse(result).domain)throw Error('Missing data');
      fs.appendFileSync(output,result);
    }
  }));
}
