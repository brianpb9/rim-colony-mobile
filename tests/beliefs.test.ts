import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { exportCurrentProgress,migrateGameState,decodeTiles } from '../src/game/storage';
import { startHandsFree,endHandsFree } from '../src/game/ai/living';
import { stepEconomy } from '../src/game/world/economy';
import { adjustRelation } from '../src/game/social/social';
import { beliefRoster,dissentAgainst,practicePrice,signAccord,solidarityRate,sponsorPractice,stepBeliefs } from '../src/game/world/beliefs';
import type { GameState } from '../src/game/types';

export function runBeliefsTests(){
  let assertions=0;
  const check=(ok:unknown,why:string)=>{if(!ok)throw Error('Beliefs · '+why);assertions++};
  function colony(){
    const s=createInitialGameState('First Roof','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false);
    s.pawns=s.pawns.filter(p=>p.faction==='colony');
    s.gameTime=10;s.hour=9.5;s.crashPods=[];
    const [a,b,c]=s.pawns;
    for(const p of s.pawns){
      Object.assign(p,{x:a.x,y:a.y,age:30,mood:85,food:90,rest:90,hp:p.maxHp,trait:'Loner',job:{type:'idle',label:'Idle'},path:[]});
      Object.assign(p.skills,{construction:12,medical:2,cooking:3,mining:2,growing:1,intellectual:3});
    }
    s.resources.silver=20;s.mayorId=c.id;s.relationships={};
    return {s,a,b,c};
  }
  function hours(s:GameState,n=1){
    for(let i=0;i<n;i++){
      s.gameTime+=5;
      if(++s.hour>=24){s.hour-=24;s.day++}
      stepBeliefs(s);
    }
  }
  {
    const {s,a,b,c}=colony();
    const first=JSON.stringify(s);
    check(beliefRoster(s).length===3&&first===JSON.stringify(s),'old save and read-only preview');
    adjustRelation(s,a.id,c.id,-30);adjustRelation(s,b.id,c.id,30);
    hours(s,40);
    check(!s.beliefs?.movement&&!s.beliefs?.history.length,'no grievances from distrust alone');
    s.activeEdict='overtime';hours(s);
    const v=s.beliefs!.people;
    check(v[a.id].pressure.shift!>v[b.id].pressure.shift!,'trust buffers real pressure');
    const tick=JSON.stringify(s.beliefs);
    stepBeliefs(s);
    check(JSON.stringify(s.beliefs)===tick,'one pass each hour');
    const jobs=JSON.stringify(s.pawns.map(p=>p.job));
    hours(s,6);
    const m=s.beliefs!.movement!;
    check(m?.stage==='petition'&&m.members.length===2&&!m.members.includes(c.id),'petition with two workers');
    hours(s,13);
    check(s.beliefs?.movement?.stage==='rebellion'&&dissentAgainst(s,a.id)===20&&s.relationships![a.id][c.id].opinion===-34,'persistent conditions produce rebellion');
    check(JSON.stringify(s.pawns.map(p=>p.job))===jobs&&s.resources.silver===20,'no takeover or spending');
    a.job={type:'mine',label:'Mine',shiftPlan:'quarry'};
    check(solidarityRate(s,a)===1&&startHandsFree(s)&&solidarityRate(s,a)===.8,'Autopilot strike only');
    delete a.job.shiftPlan;
    check(solidarityRate(s,a)===1,'player mining unaffected');
    a.job={type:'rescue',label:'Rescue'};
    check(solidarityRate(s,a)===1,'no rescue slowdown');
    a.job={type:'idle',label:'Idle'};
    endHandsFree(s);
    check(!signAccord(s,-9)&&signAccord(s,m.started)&&!signAccord(s,m.started)&&dissentAgainst(s,a.id)===4,'one truce per dispute');
    const copy=JSON.parse(exportCurrentProgress(s));
    copy.tiles=decodeTiles(copy.encodedTiles);const loaded=migrateGameState(copy);
    check(loaded.beliefs?.movement?.accord?.until===m.accord!.until&&!signAccord(loaded,m.started),'reload preserves truce');
    hours(loaded,25);
    check(loaded.beliefs?.movement?.accord?.broken&&loaded.pawns.find(p=>p.id===a.id)?.thoughts.some(t=>t.id==='petition'&&t.moodDelta===-5),'broken pledge causes distrust');
    s.activeEdict='balanced';hours(s,5);s.activeEdict='overtime';hours(s);s.activeEdict='balanced';hours(s,5);
    check(s.beliefs?.movement?.clear===5,'relief must be consecutive');
    hours(s);
    check(!s.beliefs?.movement&&s.relationships![a.id][c.id].opinion===-28&&dissentAgainst(s,a.id)===0,'six-hour relief restores trust');
  }
  {
    const {s,a,b,c}=colony();
    c.illness={name:'Fever',severity:60,immunity:2};s.resources.medicine=0;
    b.x+=8;hours(s,10);
    check(!s.beliefs?.movement&&s.beliefs?.people[a.id].reasons.care&&!s.beliefs.people[b.id].reasons.care,'illness requires a real witness');
    b.x=a.x;hours(s,10);
    check(s.beliefs?.movement?.cause==='care','two witnesses petition for aid');
    s.resources.medicine=3;hours(s,10);
    check(!s.beliefs?.movement&&s.resources.medicine===3&&c.illness.severity===60,'aid stock relieves pressure without magic healing');
    a.mourning=b.mourning={otherId:'lost',until:s.gameTime+140};
    hours(s,9);
    check(s.beliefs?.movement?.cause==='loss','bereavement movement');
    b.job={type:'build',label:'Working'};
    check(sponsorPractice(s,'vigil')&&!sponsorPractice(s,'forum')&&s.resources.silver===20-practicePrice,'single voluntary payment');
    hours(s,2);
    check(s.beliefs?.practice?.attendance.length===1&&a.thoughts.filter(t=>t.id==='observance').length===1&&!b.thoughts.some(t=>t.id==='observance'),'no forced vigil while working');
    b.job={type:'idle',label:'Idle'};hours(s,10);
    check(!s.beliefs?.movement&&a.mourning.until>s.gameTime&&s.beliefs?.practice?.attendance.length===2,'ritual comforts without erasing grief');
  }
  {
    const {s,a,b,c}=colony();
    a.skills.medical=16;adjustRelation(s,a.id,b.id,31);s.activeEdict='overtime';
    hours(s,8);
    check(s.beliefs?.people[a.id].creed==='lantern','no instant conversion');
    hours(s);
    check(s.beliefs?.people[a.id].creed==='free','three spaced encounters with trusted advocate');
    b.awayOnExpeditionId='first_light_scout';hours(s,12);
    check(!s.beliefs?.movement&&s.beliefs?.people[b.id],'away worker keeps beliefs without voting');
    b.awayOnExpeditionId=undefined;b.age=16;hours(s,12);
    check(!s.beliefs?.movement,'no child recruitment');
    s.activeEdict='balanced';b.age=25;hours(s,20);stepEconomy(s);
    for(const p of [a,b])s.economy!.accounts.find(v=>v.id===p.id)!.short=2;
    hours(s,10);
    check(s.beliefs?.movement?.cause==='pay','real household poverty pressure');
    s.resources.silver=0;
    check(!sponsorPractice(s,'forum')&&!s.beliefs?.practice,'no free sponsorship');
    s.resources.silver=8;
    check(sponsorPractice(s,'forum'),'forum sponsorship');
    const before=s.beliefs!.people[a.id].pressure.pay!;
    hours(s);
    check(s.beliefs!.people[a.id].pressure.pay!<before&&s.beliefs!.movement?.cause==='pay','forum relieves pressure without hiding hardship');
    c.dead=true;b.dead=true;hours(s);
    check(!s.beliefs?.movement&&!s.beliefs?.people[b.id],'graceful dissolution');
  }
  {
    const {s}=colony();
    s.beliefs={version:1} as GameState['beliefs'];
    check(beliefRoster(s).length===3,'partial save before first hourly pass');
    hours(s);
    check(!s.beliefs?.movement&&s.beliefs?.history.length===0&&Object.keys(s.beliefs.people).length===3,'repair missing fields without fabricating conflicts');
  }
  return {assertions,detail:'Convictions, trust, poverty, eyewitnesses, vigil and forum, rebellion, strike safeguards, settlement and reload'};
}
