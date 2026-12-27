import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import { briefingFor, filterBriefing } from '../src/game/world/briefing';
import { civicAction, stepLegacyPolitics } from '../src/game/world/legacyPolitics';
import { SECONDS_PER_DAY } from '../src/game/constants';

function fixture() {
  const s=createInitialGameState('Briefing','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false,91703);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.day=2;s.gameTime=145;s.crashPods=[];s.activeExpeditions=[];
  s.autonomy=undefined;s.civicLife=undefined;s.living=undefined;s.beliefs=undefined;s.economy=undefined;
  for(const [i,p] of s.pawns.entries()){
    Object.assign(p,{x:12.5+2*i,y:14.5,hp:p.maxHp,food:82,rest:78,mood:67,targetMood:57,bleeding:0,
      job:{type:'idle',label:'Idle'},path:[],carrying:null});
    p.lifeStats!.joinedDay=i+1;
  }
  for(const row of s.tiles)for(const t of row) Object.assign(t,{fire:0,structure:null,blueprint:null,natural:'none',terrain:'grass'});
  markGridDirty(s);
  return s;
}

export function runBriefingTests(){
  let assertions=0;
  const check=(ok:unknown,message:string)=>{if(!ok)throw new Error('Camp briefing · '+message);assertions++;};
  const rng=Math.random;
  let seed=91703;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try {
    {
      const s=fixture(), [a,b,c]=s.pawns;
      const before=JSON.stringify(s),start=seed;
      const data=briefingFor(s);
      check(JSON.stringify(s)===before && seed===start,'opening is read-only, no RNG');
      check(!data.watch.length && data.people.length===3 && !data.urgent,'legacy save before first tick');
      check(data.now.some(r=>r.id==='shelter'),'missing beds reported');
      a.worn={id:'coat',maker:b.id,madeFor:a.id,condition:41,tint:'#fff'};
      a.weapon='rifle';
      const gear=filterBriefing(briefingFor(s).people,'COAT  lina Rifle');
      check(gear.length===1 && gear[0]?.note?.includes('41%'),'multiword gear search');
      check(gear[0]?.detail.includes('falling'),'real mood direction');
      b.hp=60;b.bleeding=1;c.hp=4;c.bleeding=1;c.downed=true;
      s.tiles[10][9].fire=1;markGridDirty(s);
      const incidents=briefingFor(s);
      check(incidents.urgent===3 && incidents.now[0].title.includes(c.name) && incidents.now[0].section===3,
        'immediate medical risk outranks bleeding and fire');
      check(incidents.now[0].detail.includes('1.00 HP per second') && incidents.now[0].detail.includes('Downed'),'severity described without color');
      const fire=incidents.now.find(r=>r.id==='fire')!;
      check(fire.point?.x===9.5 && fire.point.y===10.5,'exact fire tile');
      b.bleeding=0;b.hp=b.maxHp;c.awayOnExpeditionId='away';s.tiles[10][9].fire=0;markGridDirty(s);
      const after=briefingFor(s);
      check(!after.urgent && !after.now.some(r=>r.section===3),'departed and recovered patients disappear');
      check(!after.people.find(r=>r.title.includes(c.name))?.point && after.summary.includes('1 away'),'no stale travel position');
      a.dead=true;b.x=NaN;
      const invalid=briefingFor(s);
      check(invalid.people.length===2 && invalid.people.every(r=>!r.point),'dead and invalid coordinates unavailable');
    }
    {
      const s=fixture(), [a,b,c]=s.pawns;
      s.beliefs={version:1,people:{},history:[],movement:{cause:'shift',speaker:b.id,stage:'rebellion',
        started:12,members:[b.id,c.id],clear:1}};
      const strike=briefingFor(s).now.find(r=>r.id==='voices');
      check(strike?.label==='Urgent' && strike.section===2 && strike.detail.includes(b.name),'speaker and active rebellion');
      s.beliefs.movement!.accord={until:s.gameTime+SECONDS_PER_DAY};
      check(briefingFor(s).now.some(r=>r.label==='Truce' && r.detail.includes('24 hours')),'truce not misclassified as rebellion');
      s.resources.meal=0;s.resources.raw_food=0;a.food=15;
      const shortage=briefingFor(s);
      check(shortage.now[0].id==='food' && shortage.now.some(r=>r.section===1 && r.title.includes(a.name)),'wages and pantry routes');
      check(civicAction(s,{type:'pledge',keeper:a.id,id:b.id}),'public pledge fixture');
      check(briefingFor(s).now.some(r=>r.id==='public-pledge' && r.section===0 && r.title.includes(b.name)),'household action');
      s.gameTime+=SECONDS_PER_DAY*2;
      stepLegacyPolitics(s);
      check(briefingFor(s).now.some(r=>r.label==='Hearing' && r.section===0 && r.point?.x===b.x),'missed pledge links to challenge');
      if (s.civicLife?.plot) s.civicLife.plot.accounts=[{listener:c.id,via:a.id,hops:1,credibility:0,claim:'takeover',check:'refuted'}];
      check(briefingFor(s).now.some(r=>r.note?.startsWith('Refuted claim')),'false report remains attributed as refuted');
      s.beliefs.movement!.cause='bad' as never;
      check(!briefingFor(s).now.some(r=>r.id==='voices'),'damaged movement not presented');
    }
    {
      const s=fixture(), [p]=s.pawns;
      s.living={version:1,serial:14,sessions:1,events:Array.from({length:14},(_,i)=>({
        id:String(i),sim:i+10,kind:'fact' as const,plan:'kitchen',actor:p.id,text:'Conversation '+i,
      }))};
      Object.assign(s.living.events[12],{kind:'decision',why:'Only one meal was left.'});
      Object.assign(s.living.events[13],{kind:'effect',text:'A shared supper.',decision:'12',x:0,y:0});
      const view=briefingFor(s);
      check(view.watch.length===12 && view.watch[0].detail==='A shared supper.','bounded newest-first history');
      check(view.watch[0].note?.includes('one meal') && view.watch[0].point?.x===p.x,'causal explanation and live location');
      const data=JSON.parse(exportCurrentProgress(s));
      const saved=migrateGameState({...data,tiles:decodeTiles(data.encodedTiles)});
      check(briefingFor(saved).watch[0].id==='event-13','watch survives compact save');
      saved.pawns[0].awayOnExpeditionId='trip';
      check(!briefingFor(saved).watch[0].point,'past location cannot track traveler');
      s.living.events[12].plan='other';
      check(!briefingFor(s).watch[0].note,'unrelated decisions are never attributed');
      check(!filterBriefing(view.people,'no such resident').length,'empty search has no false match');
    }
    return {assertions,detail:'Camp triage, civic links, current gear and location, Watch context, read-only legacy saves'};
  } finally {Math.random=rng;}
}
