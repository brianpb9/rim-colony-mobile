// Controlled recovery tests. These edited scenarios never enter the survival benchmark.
// Build the engine with test-living-campaigns.mjs first. Pass the bundle directory
// and a directory containing the locked starting snapshots, in that order.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
const [bundle,initial]=process.argv.slice(2);
const X=await import(pathToFileURL(resolve(bundle,'sim.mjs')));
for(let seed=91701;seed<=91732;seed++){
  const s=JSON.parse(gunzipSync(readFileSync(resolve(initial,'snapshots','1-'+seed+'.json.gz'))));
  s.speed=1;
  s.nextEventAt=1e9;
  if(!X.startHandsFree(s))throw Error('No mandate');
  for(let i=0;i<7200;i++)X.stepSimulation(s,1/30);
  const start=s.gameTime;
  // Empty only the two construction resources. Keep real trees, mine
  // distribution, existing orders, assignments and the rest of the world.
  const stock={wood:s.resources.wood,steel:s.resources.steel};
  s.resources.wood=0; s.resources.steel=0;
  const result={seed,stock,radius:s.autonomy.policy.radius,times:{},visits:[]};
  const sample=(afterChange)=>{
    const time=Math.round((s.gameTime-start)*10)/10;
    const idx=X.getColonyIndex(s);
    const c=idx.structureCounts;
    const steps={wood:s.resources.wood,steel:s.resources.steel,panel:c.solar_panel,bank:c.battery,
      charge:s.batteryCharge,daylight:c.solar_panel && s.hour>=6 && s.hour<=19 && X.getColonyPower(s).generated>0};
    for(const [key,value] of Object.entries(steps))if(value && result.times[key]==null)result.times[key]=time;
    for(const p of s.pawns)if (p.faction==='colony' && !p.dead && ['chop','mine','build'].includes(p.job.type)){
      const {targetX:x,targetY:y,type}=p.job;
      if(result.visits.some(e=>e.x===x&&e.y===y&&e.type===type&&e.name===p.name))continue;
      result.visits.push({time,name:p.name,type,x,y,afterChange});
    }
  };
  for(let i=0;i<3600;i++){X.stepSimulation(s,1/30);if(i%3===0)sample(false)}
  if (result.times.bank==null) {
    result.block=s.living.readiness?.oreBlock??s.autonomy.projects.find(p=>p.blocked)?.blocked??'No battery yet';
    // Separate, explicit intervention for comparison only. Use the same
    // public control as Plans > Policies > From camp.
    X.setPolicy(s,{radius:18});
    result.widenedAt=120;
    for(let i=0;i<3600;i++){X.stepSimulation(s,1/30);if(i%3===0)sample(true)}
  }
  result.final={wood:s.resources.wood,steel:s.resources.steel,marks:s.living.readiness?.marked};
  console.log(JSON.stringify(result));
}
