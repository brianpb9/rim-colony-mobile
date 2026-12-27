// Controlled regression probes, excluded from survival figures. Reuse the locked
// First Roof snapshots and simulation bundle from test-living-campaigns.mjs.
// node scripts/test-initiative.mjs BUNDLE_DIR SNAPSHOT_DIR [shortage|quiet-shortage|energy|wood|surplus] [start] [n]
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const [bundle,initial,mode='shortage',start,count]=process.argv.slice(2);
const X=await import(pathToFileURL(resolve(bundle,'sim.mjs')));
const [base,length]=({'quiet-shortage':[92401,32],shortage:[92401,32],energy:[92301,8],wood:[92101,20],surplus:[92501,20]})[mode];
const bench=(seed,limit)=>{
  const bytes=gunzipSync(readFileSync(resolve(initial,'snapshots','1-'+seed+'.json.gz')));
  const s=JSON.parse(bytes);
  const initialHash=createHash('sha256').update(bytes).digest('hex');
  let rng=seed,frame=0;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  Date.now=()=>1798367480490+seed*1000+Math.floor(frame/30*1000);
  s.speed=1;
  if(mode==='surplus'||mode==='quiet-shortage')s.nextEventAt=1e9;
  if(!(X.activateAutopilot??X.startHandsFree)(s))throw Error('Missing mandate');
  const result={seed,mode,initialHash,limit,first:{},jobs:{},flags:[]};
  const {first,jobs,flags}=result;
  const tick=()=>{X.stepSimulation(s,1/30);frame++;};
  const idx=()=>X.getColonyIndex(s),counts=()=>idx().structureCounts;
  const stock=s.resources;
  const elapsed=()=>Math.round((s.gameTime-result.start)*100)/100;
  const max=mode==='surplus'?1200:mode==='energy'?180:120;
  while(!s.gameOver && frame<30*850 && !(mode==='surplus'||(mode==='wood'?frame===30*361:
    mode==='energy'?counts().solar_panel:s.research.unlocked.electricity)))tick();
  result.start=s.gameTime;result.before={...stock,sandbag:counts().sandbag??0,panel:counts().solar_panel??0};
  const hub=idx().structureTiles.campfire?.[0]??{x:27,y:18};
  const radius=s.autonomy.policy.radius;
  const d=t=>Math.hypot(t.x-hub.x,t.y-hub.y);
  if(mode==='wood'){
    stock.wood=0;
    const trees=s.tiles.flat().filter(t=>t.natural==='tree'&&d(t)<=radius).sort((a,b)=>d(a)-d(b));
    for(const t of trees.slice(limit)){ t.natural='none'; if(t.designation==='chop')t.designation='none'; }
    X.markGridDirty(s);
  } else if(mode.endsWith('shortage')){
    stock.wood=stock.stone=stock.raw_food=stock.meal=0;
    result.rocks=s.tiles.flat().filter(t=>t.natural==='rock'&&d(t)<=radius).length;
  } else if(mode==='energy'){
    const panel=idx().structureTiles.solar_panel?.[0];
    if(panel) {panel.fire=1;panel.structure.hp=.01;X.markGridDirty(s);}
  }
  const residents=s.pawns.filter(p=>p.faction==='colony');
  const mark=(key,v)=>{if(v && first[key]===undefined)first[key]=elapsed()};
  const old=new Map(),evalAt=new Map(),suspect=new Map();
  const previous=residents.map(p=>[p.x,p.y]);
  const phase=()=>({ticks:0,idle:0,standing:0,travel:0,work:0});
  result.phases=[phase(),phase(),phase()];
  let serial=s.living.serial;
  result.notices=[];
  result.receipts=[];
  result.citizens=residents.map(p=>({name:p.name,work:0,travel:0,care:0,rest:0,learning:0,personal:0,
    social:0,idle:0,standing:0,combat:0}));
  // Count stationary idle separately from traveling or strolling. Flag a
  // suspected miss only after two evaluation ticks with the same unclaimed
  // authorized site. This is a review queue, not a productivity score.
  function workerTime(p) {
    const k=residents.indexOf(p),sample=result.citizens[k],j=p.job.type;
    const moved=previous[k][0]!==p.x||previous[k][1]!==p.y;
    previous[k][0]=p.x;previous[k][1]=p.y;
    const key=p.downed?'rest':moved?'travel':j==='idle'?'standing':
      p.job.lesson?'learning':p.job.care||['socialize','visit_grave','bury'].includes(j)?'social':
      ['rescue','tend'].includes(j)?'care':['sleep','eat','warm_up','shelter'].includes(j)?'rest':
      ['play_pet','hearth','recreation'].includes(j)?'personal':p.drafted||j==='attack'?'combat':'work';
    sample[key]++;
    if(j==='idle')sample.idle++;
    const slice=result.phases[Math.min(2,Math.floor((s.gameTime-result.start)*3/max))];
    slice.ticks++;if(key in slice)slice[key]++;if(j==='idle')slice.idle++;
    if(p.lastAiEval===evalAt.get(p))return;
    evalAt.set(p,p.lastAiEval);
    if(key!=='standing'||p.drafted||p.bleeding||p.food<30||p.rest<30||p.mentalBreakUntil>s.gameTime||
       p.awayOnExpeditionId||s.defense||s.pendingRaidNegotiation||idx().fireTiles.length){suspect.delete(p);return;}
    const q=s.living.readiness?.quarry;
    const open=p.roles.grower&&p.priorities?.grower!==0&&s.autonomy.projects.find(a=>a.status==='gathering'&&
      a.permissionId&&!a.blocked&&a.trees.some(t=>s.tiles[t.y][t.x].designation==='chop'&&!residents.some(
        c=>!c.dead&&!c.downed&&c.job.type==='chop'&&c.job.targetX===t.x&&c.job.targetY===t.y)));
    const due=q?.worker===p.id?q.plan:open?.id;
    if(due&&suspect.get(p)===due&&flags.length<12)flags.push(['review',elapsed(),p.name,due,p.lastWorkReason]);
    suspect.set(p,due);
  }
  result.power={onTicks:0,offTicks:0,nightTicks:0,nightOnTicks:0};
  let prevStove=0;
  let lastQuarry;
  for(let i=0;i<max*30&&!s.gameOver;i++){
    tick();
    if(!s.speed||!X.handsFreeActive(s)){ flags.push('pause'); break; }
    const c=counts();
    if(mode==='wood'||mode.endsWith('shortage'))mark('chopOrder',idx().designations.chop.length);
    if(s.living.serial!==serial){
      for(const e of s.living.events)if(Number(e.id.slice(5))>serial && (e.action==='quarry'||e.action==='stove'||e.choice==='stone')){
        result.notices.push(e.text);
        result.receipts.push([elapsed(),e.kind,e.id,e.decision,e.before,e.after,e.x,e.y]);
      }
      serial=s.living.serial;
    }
    const q=s.living.readiness?.quarry;
    if(q?.plan!==lastQuarry && q)mark('quarryOrder',true);
    lastQuarry=q?.plan;
    if(c.solar_panel){
      const powered=X.getColonyPower(s).powered;
      result.power[powered?'onTicks':'offTicks']++;
      if(s.hour<6||s.hour>19){result.power.nightTicks++;if(powered)result.power.nightOnTicks++;}
    }
    if(c.stove){
      const meals=s.autonomy.projects.find(p=>p.goal==='stove')?.stoveMeals??0;
      if(meals>prevStove)mark('used',true);
      prevStove=meals;
    }
    if(mode==='energy')mark('destroyed',!c.solar_panel);
    mark('panel',c.solar_panel && (mode!=='energy'||first.destroyed!=null));
    mark('wood',stock.wood);mark('food',stock.raw_food||stock.meal);mark('meal',stock.meal);
    mark('stone',stock.stone);mark('sandbag',(c.sandbag??0)>result.before.sandbag);
    mark('blackout',c.solar_panel&&s.batteryCharge===0&&!X.getColonyPower(s).powered);
    mark('bank',c.battery);mark('charge',s.batteryCharge);mark('stove',c.stove);
    if(mode==='surplus'&&first.surplus==null){
      const power=X.getColonyPower(s);
      mark('surplus',c.solar_panel&&c.battery&&power.powered&&stock.wood>=90&&stock.steel>=52&&
        stock.meal>=9&&s.stats.mealsCooked>=4&&power.demand+(c.stove?0:140)<=320&&!s.defense);
    }
    const claims=new Set();
    for(const p of residents){
      if(p.dead||p.awayOnExpeditionId)continue;
      workerTime(p);
      if(p.downed)continue;
      const j=p.job,{targetX:x,targetY:y,type}=j,t=s.tiles[y]?.[x];
      if(type==='mine'&&t?.natural==='rock'){
        if(d(t)>radius||t.fire||t.structure||t.zone!=='none'||claims.has(t))flags.push('unsafe or duplicate');
        claims.add(t);
      }
      const key=type==='mine'?t?.natural:type;
      if(old.get(p)===j)continue;
      old.set(p,j);
      if(['chop','harvest','rock','steel_ore','cook','sow'].includes(key)){
        jobs[key]??=[elapsed(),p.name,x,y];
        if(type==='cook'&&t?.structure?.type==='stove')mark('stoveVisit',true);
      }
    }
  }
  result.stoveMeals=prevStove;
  result.ticks=frame;
  result.elapsed=elapsed();
  if(s.living.readiness?.quarry)result.outstanding=s.living.readiness.quarry;
  result.after={wood:stock.wood,stone:stock.stone,meal:stock.meal,raw:stock.raw_food,steel:stock.steel,
    sandbag:counts().sandbag??0,panel:counts().solar_panel??0};
  result.reason=s.autonomy.projects.find(p=>p.goal==='sandbag')?.blocked;
  if(!result.after.panel) result.gridPlan=s.autonomy.projects.filter(p=>p.goal==='solar_panel').map(p=>[p.status,p.blocked]);
  return result;
};
for(let i=0;i<Number(count??length);i++)for(const n of mode==='wood'?[1,2,3]:[0])
  console.log(JSON.stringify(bench(Number(start??base)+i,n)));
