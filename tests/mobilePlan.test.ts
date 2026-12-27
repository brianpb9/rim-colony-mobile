import { applyMobilePlan, crewCode, jobCode, mobilePlanActive, mobilePlanStatus, stopMobilePlan, strategyBrief, tickMobilePlan } from '../src/game/ai/mobilePlan';
import { activateAutopilot,stopAutopilot } from '../src/game/ai/autopilot';
import { acceptLiveAdvice,adviceLabel,briefFor } from '../src/game/ai/adviser';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { stepSimulation } from '../src/game/engine';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState } from '../src/game/types';

export function runMobilePlanTests(){
  let assertions=0;
  const check=(ok:unknown,why:string)=>{if(!ok)throw Error('Mobile plan · '+why);assertions++};
  const source=createInitialGameState('Private colony','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false,1760);
  source.pawns=source.pawns.filter(p=>p.faction==='colony').slice(0,1);
  Object.assign(source,{groundItems:[],crashPods:[],nextEventAt:1e6,gameTime:156,day:2,hour:9,weather:{type:'clear',endsAt:1e6}});
  source.workshop={next:1e6,last:{},favors:{},results:{}};
  Object.assign(source.resources,{meal:6,raw_food:10,steel:45,wood:110});
  for(const row of source.tiles)for(const t of row)Object.assign(t,{terrain:'grass',natural:'none',
    zone:'none',designation:'none',structure:null,blueprint:null,fire:0,cropGrowth:0,filth:0});
  source.tiles[20][29].structure={type:'campfire',hp:70,maxHp:70};
  Object.assign(source.tiles[20][33],{zone:'grow',natural:'crop_rice',cropGrowth:1,naturalHp:30});
  const worker=source.pawns[0];
  Object.assign(worker,{name:'Private Person',x:31.5,y:20.5,rest:80,food:95,joy:95,social:95,
    hp:worker.maxHp,bleeding:0,job:{type:'idle',label:'Idle'},path:[],mentalBreakUntil:0});
  worker.roles={doctor:false,builder:false,hauler:false,researcher:false,grower:true,cook:true,miner:false};
  worker.priorities={doctor:0,builder:0,hauler:0,researcher:0,grower:2,cook:2,miner:0};
  worker.skills.cooking=worker.skills.growing=4;
  delete worker.aim;
  function fresh(){
    const s=structuredClone(source);
    markGridDirty(s);
    activateAutopilot(s);
    s.autonomy!.nextCheck=1e6;
    return s;
  }
  function assign(s:GameState) {
    runWithClock(s.simulation!,()=>chooseUtilityJob(s,s.pawns[0],20,false));
    return s.pawns[0].job.type;
  }
  const code='RF1 cook harvest';
  check(!applyMobilePlan(source,code),'requires Autopilot');
  check(jobCode(' rf1 Cook HARVEST ')?.join(',')==='cook,harvest'&&crewCode('crew1 rested')==='rested','case-insensitive short codes');
  for(const bad of ['','RF1','RF1 constructor','RF1 cook cook','RF1 mine attack','RF1 chop 1','RF1 build click.me','RF1 cook; spend','RF1 cook<script>','RF1 cook\u202E']) {
    check(!jobCode(bad),'reject malformed strategy '+bad);
  }
  {
    const s=fresh();
    const prior=exportCurrentProgress(s);
    const prompts=strategyBrief(s,'jobs')+strategyBrief(s,'crew');
    check(!prompts.includes(worker.name)&&!prompts.includes(worker.id)&&!prompts.includes(source.colonyName)&&prompts.includes('"candidates"'),'anonymous summaries');
    check(!applyMobilePlan(s,code,'CREW1 spend')&&!applyMobilePlan(s,code,undefined,4),'invalid rule and deadline');
    check(applyMobilePlan(s,code)&&!applyMobilePlan(s,code)&&mobilePlanStatus(s)?.suggestions===1,'one active plan');
    check(exportCurrentProgress(s)===prior&&!mobilePlanActive(structuredClone(s)),'no saved plan, authority or expenditure');
    const baseline=fresh();
    check(assign(baseline)==='harvest'&&assign(s)==='cook','actual change in close routine choice');
    const p=s.pawns[0];
    const first=p.job;
    for(let i=0;i<360&&p.job===first;i++)stepSimulation(s,1/30);
    check(s.resources.meal===7&&s.resources.raw_food===8,'completed work paid from ingredients');
    s.gameTime+=13;
    tickMobilePlan(s);
    const status=mobilePlanStatus(s)!;
    check(status.completed===1&&status.suggestions===2&&status.result?.includes('One meal cooked'),'next shift offered, only actual completion counted');
    tickMobilePlan(s);
    check(status.suggestions===2,'throttle duplicate frames');
    check(assign(s)==='cook','a second close decision follows the same strategy');
    const second=p.job;
    for(let i=0;i<360&&p.job===second;i++)stepSimulation(s,1/30);
    s.gameTime+=13;tickMobilePlan(s);
    check(status.completed===2&&s.resources.meal===8&&s.resources.raw_food===6,'two real shifts without a second paste');
    stopMobilePlan(s);
    check(!mobilePlanActive(s)&&!adviceLabel(s),'revoke closes completed advice');
  }
  {
    const s=fresh(),other=structuredClone(s.pawns[0]);
    other.id='other';other.name='Other';other.rest=99;other.skills.cooking=2;
    s.pawns.push(other);
    check(applyMobilePlan(s,code,'CREW1 rested')&&adviceLabel(s)?.startsWith('Other ·'),'worker choice among peers');
    stopMobilePlan(s);
    check(!adviceLabel(s),'revoke clears pending advice before assignment');
    other.priorities!.cook=3;
    check(applyMobilePlan(s,code,'CREW1 rested')&&adviceLabel(s)?.startsWith(worker.name+' ·'),'player priority wins over worker preference');
    stopAutopilot(s);activateAutopilot(s);
    check(!mobilePlanActive(s)&&!adviceLabel(s),'takeover and new grant invalidate prior plan');
    check(applyMobilePlan(s,code,undefined,1),'new plan with one-day duration');
    s.gameTime+=110;tickMobilePlan(s);s.gameTime+=10;tickMobilePlan(s);
    check(!mobilePlanActive(s)&&!adviceLabel(s),'expiry clears even a newly refreshed proposal');
  }
  for(const hazard of ['patient','fire','supplies','roles','drafted','reserve']){
    const s=fresh(),p=s.pawns[0];
    if(hazard==='patient')p.bleeding=1;
    if(hazard==='fire'){s.tiles[20][30].fire=1;markGridDirty(s)}
    if(hazard==='supplies')s.resources.meal=0;
    if(hazard==='roles')p.roles.cook=false;
    if(hazard==='drafted')p.drafted=true;
    if(hazard==='reserve')s.resources.wood=0;
    check(applyMobilePlan(s,code)&&!adviceLabel(s)&&!mobilePlanStatus(s)?.suggestions,'wait during '+hazard);
  }
  {
    const s=fresh(),p=s.pawns[0];
    p.drafted=true;
    check(applyMobilePlan(s,code)&&!adviceLabel(s),'no eligible jobs at first inspection');
    p.drafted=false;
    check(assign(s)==='cook'&&mobilePlanStatus(s)?.suggestions===1,
      'a real decision between checks sees the newly available job');
    const effect=s.living!.events.find(e=>e.action==='adviser');
    check(effect?.choice==='cook'&&effect.alternative==='Harvesting'&&effect.why?.includes('shift plan'),
      'decision shows the displaced routine alternative');
    const started=p.job;
    stopMobilePlan(s);
    check(p.job===started&&!adviceLabel(s),'revocation leaves assigned work intact');
  }
  {
    const s=fresh();
    check(applyMobilePlan(s,'RF1 harvest cook')&&assign(s)==='harvest'&&
      !s.living!.events.some(e=>e.action==='adviser'),'no credit for an unchanged local choice');
  }
  for(const rule of ['skilled','rested']){
    const s=fresh(),peer=structuredClone(s.pawns[0]);
    peer.id='peer';peer.name='Peer';peer.rest=99;peer.skills.cooking=3;
    s.pawns.push(peer);
    applyMobilePlan(s,code,'CREW1 '+rule);
    check(assign(s)===(rule==='skilled'?'cook':'harvest'),
      'same shift respects the selected worker rule at assignment · '+rule);
  }
  for(const reason of ['food','wood','role','priority','takeover','revoke'] as const){
    const s=fresh(),p=s.pawns[0];
    check(applyMobilePlan(s,code)&&!!adviceLabel(s),'initial preview before '+reason);
    if(reason==='food')s.resources.meal=1;
    if(reason==='wood')s.resources.wood=0;
    if(reason==='role')p.roles.cook=false;
    if(reason==='priority')p.priorities!.cook=4;
    if(reason==='takeover'){stopAutopilot(s);activateAutopilot(s)}
    if(reason==='revoke')stopMobilePlan(s);
    assign(s);
    check(!s.living!.events.some(e=>e.action==='adviser'),'honor later '+reason+' before assignment');
  }
  {
    const s=fresh();
    applyMobilePlan(s,code);
    const b=briefFor(s);
    check(acceptLiveAdvice(s,b,b.options.findIndex(o=>o.job==='cook'),'Shift plan · Cook · Local AI'),
      'an independent suggestion can replace a plan');
    stopMobilePlan(s);
    check(!!adviceLabel(s),'revocation does not clear an unrelated identically named suggestion');
  }
  return {assertions,detail:'Short codes, anonymous briefs, multi-shift decisions, ingredient debit, priority, safety, expiry, takeover and revoke'};
}
