// Run with node scripts/test-save-migration.mjs /path/to/052512f /output/dir.
// The extra exports exist only in these disposable Node bundles.
import {build} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';

const [previous,output]=process.argv.slice(2);
mkdirSync(output,{recursive:true});
async function bundle(root,name) {
  const outfile=resolve(output,name+'.mjs');
  const modules=['storage','engine','ai/living','mapGen','colonyIndex'];
  await build({stdin:{resolveDir:resolve(root,'src/game'),contents:modules.map(
    m=>"export * from './"+m+"';").join('\n')},bundle:true,platform:'node',format:'esm',outfile,
    plugins:[{name:'test-codec',setup(b){
      b.onLoad({filter:/[/]game[/]storage\.ts$/},args=>({
        contents:readFileSync(args.path,'utf8')+'\nexport {buildCompactPayload,parseAndValidateRaw};',loader:'ts'
      }));
    }}]});
  return import(pathToFileURL(outfile).href);
}
const old=await bundle(previous,'previous'),current=await bundle('.','current');
const inventory=s=>JSON.stringify([s.resources,s.groundItems,s.weaponStash,s.pawns.map(p=>[p.id,p.carrying,p.weapon,p.hasArmor])]);
const plans=s=>JSON.stringify(s.autonomy.projects.map(p=>[p.id,p.goal,p.paid,p.ownerId,p.cost,p.site,p.completed,p.total]));
const map=s=>JSON.stringify(s.tiles.flat().filter(t=>t.structure||t.blueprint)
  .map(t=>[t.x,t.y,t.structure?.type,t.blueprint?.structure,t.blueprint?.progress]));
const memory=s=>s.pawns.map(p=>[p.id,p.memories??[]]);

for(const origin of ['previous','current'])for(let i=0;i<6;i++){
  const from=origin==='previous'?old:current;
  const seed=91701+i,goal=i%2===0?'dorm':'table',prune=i===2||i===3;
  let rng=seed,t=0;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  Date.now=()=>1798367480490+seed*1000+Math.floor(t/30*1000);
  const s=from.createInitialGameState('First Roof','temperate','chill','crashlanded',
    from.generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.speed=1;
  assert.ok(from.startHandsFree(s,{tribute:true}));
  const active=()=>s.autonomy.projects.find(p=>p.goal===goal&&p.paid&&p.status==='building');
  while(!active()&&t<2400){from.stepSimulation(s,1/30);t++}
  const paid=active();assert.ok(paid);
  const raw=JSON.stringify(from.buildCompactPayload(s,prune));
  writeFileSync(resolve(output,origin+'-'+seed+'.json.gz'),gzipSync(raw));
  const copy=current.parseAndValidateRaw(raw);assert.ok(copy);
  const held=copy.autonomy.projects.find(p=>p.id===paid.id);
  assert.ok(held?.sessionHeld&&held.status==='paused');
  assert.equal(current.handsFreeActive(copy),false);
  assert.equal(current.tributeAvailable(copy),false);
  assert.equal(plans(copy),plans(s));assert.equal(inventory(copy),inventory(s));
  assert.equal(map(copy),map(s));assert.equal(JSON.stringify(memory(copy)),JSON.stringify(memory(s)));
  assert.equal(JSON.stringify(copy.living.events),JSON.stringify(s.living.events));
  assert.ok(current.startHandsFree(copy));
  assert.equal(current.tributeAvailable(copy),false);
  assert.equal(held.status,'building');
  assert.equal(inventory(copy),inventory(s));assert.equal(plans(copy),plans(s));
  const ids=new Set([paid.id]);
  const tick=t;
  for(;t<2400;t++){
    current.stepSimulation(copy,1/30);
    for(const p of copy.autonomy.projects)if(p.goal===goal&&p.paid)ids.add(p.id);
    assert.ok(copy.resources.wood>=0);
  }
  assert.equal(ids.size,1);
  const idx=current.getColonyIndex(copy);
  assert.equal(idx.shelteredBeds,3);assert.equal(idx.structureCounts.table,1);
  console.log(JSON.stringify({origin,seed,goal,prune,tick,memories:memory(s).reduce((sum,m)=>sum+m[1].length,0),
    id:paid.id,status:held.status,beds:idx.shelteredBeds,tables:idx.structureCounts.table,ok:true}));
}
