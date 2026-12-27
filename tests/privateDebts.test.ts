import {collectPay,stepPay,settlePay} from '../src/game/world/lastPay';
import {generateStartingCrew, createInitialGameState} from '../src/game/mapGen';
import {stepEconomy} from '../src/game/world/economy';
import {announce, newsOf} from '../src/game/world/campNews';
import {stepProtection, strikeDebt, pendingDebt, privateWorkRate, keepsVigil, vowAtBurial} from '../src/game/world/protection';
import {runWithClock} from '../src/game/simulation';
import {addPawnMemory} from '../src/game/social/social';
import {exportCurrentProgress,migrateGameState,decodeTiles} from '../src/game/storage';
import {startHandsFree} from '../src/game/ai/living';
import {WatchDirector} from '../src/components/watchDirector';
import type {GameState} from '../src/game/types';

function setup(){
  const s=createInitialGameState('First Roof','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.pawns=s.pawns.filter(c=>c.faction==='colony');
  s.crashPods=[];s.relationships={};
  for(const t of s.tiles[19].slice(26,47)){t.structure=null;t.natural='none';t.terrain='grass'}
  for(const [i,p] of s.pawns.entries()){
    Object.assign(p,{x:[30.5,31.5,42.5][i],y:19.5,age:30,familyIds:[],mood:70,food:85,rest:95,
      trait:'Industrious',secretTrait:undefined,mentalBreakUntil:0,job:{type:'idle',label:'Idle'}});
  }
  stepEconomy(s);s.gameTime=30;s.hour=13.5;
  const [p,q,r]=s.pawns,[a,b,c]=s.economy!.accounts;
  a.silver=4;a.earned=4;b.short=2;b.missedPrice=2;
  function tick(hours=1){s.gameTime+=hours*5;s.hour+=hours;s.day+=Math.floor(s.hour/24);s.hour%=24;stepProtection(s)}
  return {s,p,q,r,a,b,c,tick};
}
function reload(s:GameState) {
  const copy=JSON.parse(exportCurrentProgress(s));copy.tiles=decodeTiles(copy.encodedTiles);return migrateGameState(copy);
}
export function runPrivateDebtTests(){
  return runWithClock({rng:94719,sequence:1,remainder:0},()=>{
    let assertions=0;
    function check(ok:unknown,msg:string){if(!ok)throw Error('Private debts · '+msg);assertions++}
    for(const reason of ['disabled','wall','away','ill','asleep','draft','no need','no contact','no money','youth']){
      const {s,p,q,a,b,tick}=setup();
      if(reason==='disabled')s.economy!.independent!.mode='off';
      if(reason==='wall'){q.x=32.5;s.tiles[19][31].structure={type:'stone_wall',hp:90,maxHp:90}}
      if(reason==='away')p.awayOnExpeditionId='gone';
      if(reason==='ill')q.bleeding=.1;
      if(reason==='asleep')p.job={type:'sleep',label:'Sleep'};
      if(reason==='draft')q.drafted=true;
      if(reason==='no need')b.short=0;
      if(reason==='no contact')p.x=28;
      if(reason==='no money')a.silver=0;
      if(reason==='youth')p.age=15;
      const before=JSON.stringify(s.economy);
      tick();
      check(!pendingDebt(s)&&before===JSON.stringify(s.economy),reason);
    }
    {
      const {s,p,q,r,a,b,c,tick}=setup();
      const camera=new WatchDirector(s);
      const original=JSON.stringify(s.resources);
      tick();const x=pendingDebt(s)!;
      check(a.silver===2&&b.silver===2&&x.fee===1&&x.sum===2,'funded from private earnings');
      const journal=newsOf(s)!;
      check(journal.entries[0].category==='ring'&&camera.tick(s,1).event?.text===journal.entries[0].text,'visible even without Watch permissions');
      stepProtection(s);check(journal.entries.length===1,'hourly deduplication');
      tick(4);check(!x.runner,'a distant witness cannot sign up');
      r.x=29.5;tick();check(x.runner===r.id,'approach in person');
      const save=reload(s);check(pendingDebt(save)?.runner===r.id&&newsOf(save)?.serial===2,'save in progress');
      p.x=42.5;b.silver++;b.earned++;tick();
      check(x.outcome==='ransom'&&Boolean(x.cut)&&a.silver===4&&b.silver===0&&c.silver===1,'collector receives a real cut');
      check(JSON.stringify(s.resources)===original,'no public expenditure');
      check(!strikeDebt(s,x.id),'cannot cancel settled debts');
      check(q.memories?.some(t=>t.kind==='betrayal'&&t.otherId===p.id),'remembers lender');
      check(q.memories?.some(t=>t.kind==='betrayal'&&t.otherId===r.id),'remembers collector');
      check(!pendingDebt(reload(s)),'closed after reload');
      const snapshot=JSON.stringify(save.economy);
      check(!strikeDebt(save,x.id+1)&&strikeDebt(save,x.id)&&!strikeDebt(save,x.id),'stale and double settlement refused');
      check(snapshot===JSON.stringify(save.economy),'cancel leaves worker in possession');
    }
    {
      const {s,p,q,r,tick}=setup();r.trait='Kind';tick();r.x=29.5;tick(5);
      q.x=40.5;tick();check(pendingDebt(s)?.runner===r.id,'cannot tell from far away');
      r.x=41.5;tick();
      check(s.protection?.cases[0].outcome==='exposed'&&s.relationships?.[q.id]?.[p.id].opinion===-10,'a collector can turn');
    }
    for(const payment of ['care','work','loss','timeout']){
      const {s,q,p,tick}=setup();s.economy!.independent!.mode='fair';tick();
      const x=pendingDebt(s)!;check(!x.fee,'licensed loans carry no fee');
      if(payment==='care')q.lifeStats!.patientsTended++;
      if(payment==='work')q.lifeStats!.cropsHarvested+=3;
      if(payment==='loss')p.dead=true;
      if(payment==='timeout')q.x=40;
      tick(payment==='timeout'?61:5);
      check(x.outcome===({care:'gift',work:'worked',loss:'lost',timeout:'default'} as Record<string,string>)[payment],payment);
    }
    {
      const {s,q,tick}=setup();
      startHandsFree(s);tick();tick(37);
      check(pendingDebt(s)?.warned,'an unpaid threat requires an encounter');
      q.job={type:'mine',label:'Optional mining',shiftPlan:'test'};
      check(privateWorkRate(s,q)===.9,'slowed optional work');
      for(const t of ['mine','rescue','tend','attack','firefight','harvest'] as const){
        q.job={type:t,label:t};check(privateWorkRate(s,q)===1,'protected '+t);
      }
      tick(25);check(!pendingDebt(s)&&!q.thoughts.some(t=>t.id==='private_pressure'),'debt closes unattended');
    }
    for(const response of ['grudge','heed','care']){
      const {s,p,q,r,tick}=setup();s.economy!.independent!.mode='off';
      tick();r.dead=true;r.buried=true;p.owedLifeTo=r.id;
      vowAtBurial(s,p,r);check(!keepsVigil(s,p.id),'no false grief');
      for(const c of [p,q])addPawnMemory(s,c,{kind:'witnessed_death',otherId:r.id,otherName:r.name,moodDelta:-10,summary:'A loss'});
      if(response==='heed')q.owedLifeTo=r.id;
      vowAtBurial(s,p,r);check(keepsVigil(s,p.id),'oath at the grave');
      tick();check(keepsVigil(s,q.id)===(response==='heed'),'free to refuse the oath');
      if(response==='care')p.lifeStats!.patientsTended++;
      tick(response==='care'?1:73);
      check(!keepsVigil(s,p.id)&&!s.protection?.vigil,'release');
      check((s.relationships?.[p.id]?.[q.id]?.opinion===-6)===(response==='grudge'),'unhealed refusal only');
      vowAtBurial(s,p,r);check(!keepsVigil(s,p.id),'cannot farm the same grave');
    }
    {
      const {s,p,tick}=setup();
      for(let i=0;i<55;i++)announce(s,{actor:p,category:'house',title:'Test',text:String(i),plan:'house-'+i});
      check(newsOf(s)?.entries.length===36,'bounded observer history');
      s.campNews!.entries[0].category='invalid' as never;
      check(!newsOf(s),'corrupt history quarantined');
      tick();check(newsOf(s)?.entries.length===1,'starts new news book');
      s.protection!.cases[0].sum=-5;
      check(!pendingDebt(s)&&!strikeDebt(s,1),'corrupt debt is not authority');
    }
    for(const reason of ['revenge','stale','no grievance','family','life debt']){
      const {s,p,q,r,a,c}=setup();
      c.silver=3;r.dead=true;r.buried=true;r.owedLifeTo=q.id;
      addPawnMemory(s,p,{kind:'betrayal',otherId:r.id,moodDelta:-2,opinionDelta:-10,
        durationSec:reason==='stale'?-1:100,summary:'Lost an election'});
      if(reason!=='no grievance')addPawnMemory(s,p,{kind:'chat',otherId:q.id,moodDelta:-1,opinionDelta:-6,summary:'A shocking secret'});
      q.x=41.5;
      if(reason==='family')p.familyIds=[q.id];
      if(reason==='life debt')p.owedLifeTo=q.id;
      collectPay(s,r,p);
      check(r.lastPay?.state===(reason==='revenge'?'hidden':'carried'),'personal testimony only · '+reason);
      if(reason!=='revenge')continue;
      check(a.silver===7&&!r.lastPay?.witness,'no distant witnesses');
      p.owedLifeTo=q.id;stepPay(s);check(r.lastPay?.state==='hidden','no distant confession');
      q.x=p.x+1;stepPay(s);check(r.lastPay?.state==='reported'&&r.lastPay.text.includes('confessed'),'confession after rescue');
      check(settlePay(s,r.id,'return')&&a.silver===4,'confession can restore the purse');
    }
    return {assertions,detail:'Voluntary loans, witnesses, collection, double settlement, manual control, vigil and memory'};
  });
}
