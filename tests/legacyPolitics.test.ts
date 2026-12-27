import { createInitialGameState, createColonist, generateStartingCrew } from '../src/game/mapGen';
import { stepSimulation } from '../src/game/engine';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { canPair } from '../src/game/social/bonds';
import { adjustRelation } from '../src/game/social/social';
import { SECONDS_PER_DAY as DAY } from '../src/game/constants';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import { APPEAL_COST, intermediaries, BED_COST, civicAction, civicFracture, graduateBed, HEARING_COST, hearing, household, keeperOf, SCHOOL_COST,
  standing, stepLegacyPolitics } from '../src/game/world/legacyPolitics';
import type { GameState } from '../src/game/types';

function world() {
  const s=createInitialGameState('House','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],
    false,false,true,false,92114);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.groundItems=[];s.crashPods=[];s.gameTime=10;s.day=1;s.hour=9;s.speed=1;s.nextEventAt=100000;
  s.resources.meal=20;s.resources.silver=160;s.relationships={};
  for (const row of s.tiles) for (const t of row) Object.assign(t,{terrain:'grass',zone:'none',natural:'none',
    structure:null,designation:'none',blueprint:null,fire:0});
  for (const [i,p] of s.pawns.entries()) {
    p.x=20.5+2*i;p.y=18.5;p.food=p.rest=90;p.mood=75;p.bleeding=0;p.drafted=false;
    p.lifeStats!.joinedDay=i+1;
    p.skills.construction=i===0?11:4;
    p.origin={version:1,profession:'builder',socialSkill:4,ambition:'Build a home',limitation:'none',reason:'Shelter'};
  }
  markGridDirty(s);
  return s;
}
function dorm(s:GameState) {
  for(let y=8;y<13;y++)for(let x=10;x<19;x++) {
    const edge=y===8||y===12||x===10||x===18;
    if (edge || y===10) s.tiles[y][x].structure={type:edge?(x===14&&y===12?'door':'wood_wall'):'bed',hp:90,maxHp:90};
  }
  markGridDirty(s);
}
function later(s:GameState,days:number) {
  s.gameTime+=days*DAY;s.day=1+Math.floor(s.gameTime/DAY);
  stepLegacyPolitics(s);
}
function reload(s:GameState) {
  const raw=JSON.parse(exportCurrentProgress(s));
  return migrateGameState({...raw,tiles:decodeTiles(raw.encodedTiles)});
}
export function runLegacyPoliticsTests() {
  let assertions=0;
  const check=(ok:unknown,label:string)=>{if(!ok) throw new Error('Households · '+label);assertions++;};
  const random=Math.random;
  let seed=92114;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try {
    {
      const s=world(), [k,p]=s.pawns;
      k.lifeStats!.structuresBuilt=39;
      check(!s.civicLife && keeperOf(household(s))?.id===k.id && !s.civicLife,'read-only preview');
      stepLegacyPolitics(s);
      check(!s.civicLife?.people[0].rank && s.resources.silver===160,'old work not re-awarded');
      const before=JSON.stringify(s.civicLife);
      stepLegacyPolitics(s);
      check(JSON.stringify(s.civicLife)===before,'idempotent hour');
      check(!civicAction(s,{type:'name',id:k.id,keeper:k.id}),'no self appointment');
      check(civicAction(s,{type:'name',id:p.id,keeper:k.id}),'name heir');
      check(!civicAction(s,{type:'pass',id:p.id,keeper:k.id}),'no instant retirement');
      later(s,.5);
      check(!s.civicLife?.heir?.recorded,'no inherited levels without work');
      k.lifeStats!.structuresBuilt++;
      later(s,.5);
      check(s.civicLife?.heir?.recorded===11,'field journal sealed by actual work');
      check(civicAction(s,{type:'pass',id:p.id,keeper:k.id}),'retire to heir');
      check(!civicAction(s,{type:'pass',id:p.id,keeper:k.id}) && p.skills.construction===4,'stale action ignored');
      const r=reload(s);
      check(keeperOf(r.civicLife!)?.id===p.id && r.civicLife?.journals.length===1,'compact save of notes');
      r.pawns[1].lifeStats!.structuresBuilt++;
      later(r,.1);later(r,1);
      check(r.pawns[1].skills.construction===5 && !r.civicLife?.journals.length,'one practiced skill gain');
      const age=r.pawns[1].age!;
      later(r,12);
      check(r.pawns[1].age===age+1,'adult birthday');
      check(!r.mayorId && r.resources.silver===160,'no seizure of office or fees');
    }
    {
      const s=world(), [k,p,q]=s.pawns;
      p.drafted=true;
      check(!civicAction(s,{type:'name',id:p.id,keeper:k.id}),'military duty first');
      p.drafted=false;p.awayOnExpeditionId='trip';
      check(!civicAction(s,{type:'name',id:p.id,keeper:k.id}),'no absentee signature');
      p.awayOnExpeditionId=null;
      civicAction(s,{type:'name',id:p.id,keeper:k.id});
      k.dead=true;
      later(s,.1);
      check(keeperOf(s.civicLife!)?.id===p.id && s.civicLife?.keepers[0].reason==='died','will survives death');
      check(!s.civicLife?.journals.length && !s.civicLife?.heir,'unearned notes absent');
      check(civicAction(s,{type:'pledge',id:q.id,keeper:p.id}),'public support');
      q.lifeStats!.structuresBuilt+=3;
      later(s,.1);
      check(!s.civicLife?.pledge && s.relationships?.[q.id][p.id]?.opinion===9,'real achievement and trust');
      check(q.thoughts.some(t=>t.id==='ambition') && s.civicLife?.people.find(m=>m.id===q.id)?.rank===1,'rank and pride');
    }
    {
      const s=world(), [k,p,q]=s.pawns;
      civicAction(s,{type:'name',id:p.id,keeper:k.id});
      later(s,.5);
      check(civicAction(s,{type:'name',id:q.id,keeper:k.id}),'replacement opens intrigue');
      const id=s.civicLife!.plot!.id;
      check(civicFracture(s,p.id)===3 && hearing(s,s.civicLife!)?.ally===q,'explicit witness');
      const split=structuredClone(s), loyal=structuredClone(s);
      adjustRelation(loyal,q.id,k.id,20);
      later(loyal,1);
      check(!loyal.civicLife?.plot && !loyal.pawns[0].memories?.some(m=>m.kind==='betrayal'),'ally trust prevents defection');
      later(split,1);
      check(split.civicLife?.plot?.state==='split' && civicFracture(split,p.id)===6,'hearing flips support');
      check(split.pawns[0].memories?.some(m=>m.kind==='betrayal') &&
        split.relationships?.[q.id][k.id]?.opinion===-12,'personal memory and political cost');
      check(keeperOf(split.civicLife!)?.id===k.id && split.resources.silver===160,'no forced transfer');
      check(civicAction(split,{type:'recall',serial:id}) && keeperOf(split.civicLife!)?.id===p.id,'confirmed recall');
      s.resources.silver=HEARING_COST-1;
      check(!civicAction(s,{type:'mediate',serial:id}),'no overdraft');
      s.resources.silver=HEARING_COST;
      check(civicAction(s,{type:'mediate',serial:id}) && s.resources.silver===0 && !s.civicLife?.plot,'mediation prevents split');
      check(!civicAction(s,{type:'mediate',serial:id}),'no replay');
    }
    {
      // The keeper was close enough to hear a challenge. The undecided
      // resident was elsewhere and initially knows nothing about it.
      const s=world(), [keeper,source,voter]=s.pawns;
      voter.x=31.5;
      adjustRelation(s,keeper.id,source.id,-40);
      adjustRelation(s,voter.id,source.id,2);
      civicAction(s,{type:'name',id:source.id,keeper:keeper.id});
      later(s,.5);
      civicAction(s,{type:'name',id:voter.id,keeper:keeper.id});
      const serial=s.civicLife!.plot!.id;
      const status=(world:GameState)=>hearing(world,world.civicLife!)!;
      const accounts=s.civicLife!.plot!.accounts!;
      check(accounts.some(r=>r.listener===keeper.id && r.hops===0) &&
        !status(s).account && status(s).score===2,'only nearby witnesses heard the original');
      const remote=structuredClone(s), nearby=structuredClone(s);
      nearby.pawns[0].x=29.5;
      const blocked=structuredClone(nearby), asleep=structuredClone(nearby), absent=structuredClone(nearby);
      blocked.tiles[18][30].structure={type:'wood_wall',hp:80,maxHp:80};
      asleep.pawns[2].job={type:'sleep',label:'Sleeping'};
      absent.pawns[0].awayOnExpeditionId='trip';
      const rng=seed;
      for (const copy of [remote,nearby,blocked,asleep,absent]) later(copy,.1);
      check([remote,blocked,asleep,absent].every(copy=>!status(copy).account),
        'no rumor through isolation, walls, sleep or a remote expedition');
      const h=status(nearby);
      check(h.account?.claim==='takeover' && h.account.via===keeper.id &&
        h.account.hops===1 && h.account.credibility===65 && h.score<0,'hostile eyewitness distorts a real statement');
      check(seed===rng && nearby.simulation?.rng===s.simulation?.rng,'no random draws for talk');
      const doubter=structuredClone(s);
      doubter.pawns[0].x=29.5;
      adjustRelation(doubter,voter.id,keeper.id,-34);
      adjustRelation(doubter,voter.id,source.id,-34);
      later(doubter,.1);
      check(status(doubter).trust===h.trust && status(doubter).account?.credibility===0 &&
        status(doubter).score===2,'same ballot margin but distrust discredits the same story');
      const unverified=reload(nearby);
      check(status(unverified).account?.via===keeper.id && status(unverified).score===h.score,
        'compact save preserves the speaker and influence');
      const before=nearby.resources.silver;
      check(civicAction(nearby,{type:'verify',serial}) && status(nearby).account?.check==='requested',
        'remote source cannot refute from across camp');
      const confirmed=reload(nearby), separated=reload(nearby);
      confirmed.pawns[1].x=32.5;
      later(confirmed,.1);later(separated,.1);
      check(status(confirmed).account?.check==='refuted' && status(confirmed).report===0 &&
        status(separated).account?.check==='requested' && status(separated).score<0,
        'after reload only an actual meeting refutes the claim');
      check(confirmed.resources.silver===before && !civicAction(confirmed,{type:'verify',serial}) &&
        confirmed.pawns.every(p=>p.job.type==='idle'),'countercheck does not spend, reroute or repeat');
      for (const copy of [remote,unverified,confirmed,separated]) civicAction(copy,{type:'hear',serial});
      check(remote.civicLife?.plot?.state==='split' && !unverified.civicLife?.plot,
        'hearsay alone changes the hearing');
      check(confirmed.civicLife?.plot?.state==='split' && !separated.civicLife?.plot,
        'source check reverses the result in the restored pair');
      const old=structuredClone(s);
      delete old.civicLife!.plot!.accounts;
      later(old,.1);
      check(!status(old).account,'loading a pre-rumor case does not manufacture eyewitnesses');
      const relay=structuredClone(s);
      const messenger=createColonist(19.5,18.5,4,'fists',new Set(relay.pawns.map(p=>p.name)));
      relay.pawns.push(messenger);
      later(relay,.1);
      check(!status(relay).account,'no multi-hop shortcut');
      messenger.x=30.5;
      later(relay,.1);
      check(status(relay).account?.hops===2 && status(relay).account!.credibility<65 &&
        status(relay).account?.via===messenger.id,'second-hand retelling loses credibility');
    }
    {
      const s=world(), [k,p,q]=s.pawns;
      s.pawns.push(createColonist(19,20,3,'fists',new Set(s.pawns.map(p=>p.name))));
      s.mayorId=k.id;k.isMayor=true;
      s.mayorHistory=[{pawnId:k.id,name:k.name,electedDay:1,mandate:{task:'structuresBuilt',start:0,due:2,
        reason:'Work',pledge:'build',backers:[p.id,q.id],outcome:'missed'}}];
      p.mood=40;
      adjustRelation(s,q.id,p.id,40);
      const loyal=structuredClone(s);
      loyal.mayorHistory![0].mandate!.outcome='kept';
      check(standing(s,household(s),p,k).value<standing(loyal,household(loyal),p,k).value,'pledge affects loyalty');
      later(s,1);later(loyal,1);
      check(!!s.civicLife?.plot && !loyal.civicLife?.plot,'broken mandate initiates organic plot');
      const serial=s.civicLife!.plot!.id;
      check(civicAction(s,{type:'hear',serial}) && s.civicLife?.plot?.state==='split','hearing opens election');
      check(s.mayorId===k.id && s.mayorHistory[0].mandate?.backers.includes(q.id),'original ballot preserved');
      check(civicAction(s,{type:'recall',serial}) && s.mayorHistory.length===2 && !!s.mayorId,'explicit real re-election');
    }
    {
      const s=world(), [k,p]=s.pawns;
      const enroll={type:'school',id:k.id,skill:'construction'} as const;
      p.downed=true;
      check(!civicAction(s,enroll),'casualty blocks spending');
      p.downed=false;
      adjustRelation(s,k.id,p.id,80,true);
      s.relationships![k.id][p.id].status=s.relationships![p.id][k.id].status='spouse';
      check(civicAction(s,enroll) && s.resources.silver===160-SCHOOL_COST,'prepaid education');
      check(!civicAction(s,enroll) && s.resources.silver===160-SCHOOL_COST,'no duplicate adoption');
      const serial=s.civicLife!.ward!.serial;
      check(!civicAction(s,{type:'welcome',serial}),'no minor in workforce');
      k.lifeStats!.structuresBuilt++;
      later(s,1);
      const r=reload(s);
      later(r,1);later(r,1);
      check(r.civicLife?.ward?.lessons===1 && r.civicLife.ward.terms===3,'one field lesson from real work');
      check(!civicAction(r,{type:'welcome',serial}),'needs spare sheltered bed');
      dorm(r);
      check(getColonyIndex(r).shelteredBeds>=5,'test dorm available');
      r.resources.meal=3;
      check(!civicAction(r,{type:'welcome',serial}),'food check');
      r.resources.meal=12;
      check(civicAction(r,{type:'welcome',serial}) && !civicAction(r,{type:'welcome',serial}),'adult enters once');
      const child=r.pawns.at(-1)!;
      check(child.age===18 && child.weapon==='fists' && child.skills.construction===7 && child.welcome,'graduate joins as full character');
      check(!canPair(child,r.pawns[0]) && !canPair(child,r.pawns[1]),'guardian and family excluded from romance');
      const rebuilt=reload(r);
      check(rebuilt.relationships?.[k.id][p.id].status==='spouse','marriage survives new family links');
      check(civicAction(r,{...enroll,id:child.id}),'second generation sponsors a third');
      const next=r.civicLife!.ward!.serial;
      later(r,1);later(r,1);later(r,1);
      check(civicAction(r,{type:'welcome',serial:next}) && r.civicLife?.children.at(-1)?.generation===3,'three-generation lineage');
      check(!canPair(r.pawns.at(-1)!,r.pawns[0]) && !canPair(r.pawns.at(-1)!,child),'grandparents protected');
      check(r.resources.silver===160-2*SCHOOL_COST,'no free capital');
    }
    {
      const s=world(),[k]=s.pawns;
      s.landing={x:14,y:14,landform:'prairie'};
      dorm(s);
      for (const x of [11,12,16,17]) s.tiles[10][x].structure=null;
      markGridDirty(s);
      check(getColonyIndex(s).shelteredBeds===3,'existing dorm, no spare beds');
      civicAction(s,{type:'school',id:k.id,skill:'construction'});
      later(s,1);later(s,1);later(s,1);
      const serial=s.civicLife!.ward!.serial, spot=graduateBed(s,s.civicLife!);
      check(spot,'suggest a bed in shared room');
      const order={type:'bed',serial,...spot!} as const;
      check(!civicAction(s,{...order,x:0}),'stale bed location rejected');
      s.resources.wood=BED_COST;
      check(!civicAction(s,order),'wood reserve protected');
      s.resources.wood=100;
      check(civicAction(s,order) && s.resources.wood===100-BED_COST && s.tiles[order.y][order.x].blueprint?.structure==='bed',
        'one explicit paid blueprint');
      check(!civicAction(s,order) && !civicAction(s,{type:'welcome',serial}),'no double spending or unbuilt housing');
    }
    {
      const s=world();
      for(let n=0;n<240;n++) stepSimulation(s,1/30);
      check(s.civicLife?.people.length===3 && !s.civicLife?.ward,'simulation hook without implicit household spending');
    }
    {
      const s=world(),[k,a,v]=s.pawns;
      adjustRelation(s,v.id,a.id,2);
      civicAction(s,{type:'name',id:a.id,keeper:k.id});
      later(s,.5);
      civicAction(s,{type:'name',id:v.id,keeper:k.id});
      const view=(state:GameState)=>hearing(state,state.civicLife!)!;
      const serial=view(s).q.id;
      const order={type:'appeal',serial,mediator:v.id} as const;
      check(!civicAction(s,order) && !intermediaries(s,s.civicLife!,view(s)).length,'three founders cannot petition themselves');
      const m=createColonist(25.5,18.5,3,'fists',new Set(s.pawns.map(p=>p.name)));
      m.lifeStats!.joinedDay=4;
      s.pawns.push(m);
      const ask={...order,mediator:m.id};
      adjustRelation(s,v.id,m.id,35);
      const control=structuredClone(s), biased=structuredClone(s), late=structuredClone(s);
      const base=view(s).score;
      check(base>=0 && base<7,'close challenge fixture');
      later(late,22/24);
      check(!civicAction(late,ask) && late.resources.silver===160,'meeting cannot be booked too late');
      m.drafted=true;
      check(!civicAction(s,ask),'drafted mediator unavailable');
      m.drafted=false;
      s.resources.silver=APPEAL_COST-1;
      check(!civicAction(s,ask),'short on Silver');
      s.resources.silver=160;
      check(!civicAction(s,{...ask,serial:serial+1}) && s.resources.silver===160,'stale case cannot spend');
      check(civicAction(s,ask) && !civicAction(s,ask) && s.resources.silver===160-APPEAL_COST,'pay once');
      const capped=structuredClone(s);
      adjustRelation(capped,v.id,m.id,60);
      later(capped,3/24);
      check(view(capped).appeal===-10,'maximum support swing at three hours');
      const busy=structuredClone(s);
      busy.pawns[3].path=[{x:25,y:19}];
      later(busy,4/24);
      check(!view(busy).appeal && busy.pawns[3].path.length===1,'busy intermediary keeps their route');
      later(busy,1);
      check(view(busy).q.state==='split' && !view(busy).appeal && busy.resources.silver===154,'missed conversation lapses at hearing');
      const rushed=structuredClone(s);
      check(civicAction(rushed,{type:'hear',serial}) && view(rushed).q.state==='split' &&
        view(rushed).appeal===0 && rushed.resources.silver===154,'early hearing preserves the fee, ignores pending meeting');
      later(s,2/24);
      check(view(s).score===base && m.x===25.5 && !m.path.length,'no premature pressure or forced route');
      const r=reload(s), envoy=r.pawns.find(p=>p.id===m.id)!;
      envoy.x+=10;
      later(r,2/24);
      check(view(r).appeal===0 && !civicAction(r,ask),'out of earshot after reload');
      envoy.x-=10;
      later(r,1/24);
      check(view(r).appeal===-7 && view(r).score<0,'trusted meeting swings vote');
      later(r,1/24);
      check(view(r).appeal===-7 && r.resources.silver===154,'no stacking');
      later(control,1);later(r,1);
      check(!r.civicLife?.plot && control.civicLife?.plot?.state==='split' && control.resources.silver===160,
        'same hearing without opt-in splits at no charge');
      check(civicAction(biased,ask),'second world books the same speaker');
      adjustRelation(biased,m.id,k.id,90);
      later(biased,4/24);
      check(view(biased).appeal===5 && biased.relationships![v.id][m.id].opinion===30,
        'new conflict of interest at meeting costs voter trust and raises support');
      check(civicAction(biased,{type:'mediate',serial}) && !biased.civicLife?.plot &&
        biased.resources.silver===160-APPEAL_COST-HEARING_COST,'full mediation remains available');
    }
    return {assertions,detail:'Household ambitions, retirement and inheritance, betrayal and recall, private appeals, three generations at relay school'};
  } finally {Math.random=random;}
}
