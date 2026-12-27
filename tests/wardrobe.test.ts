import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { changeLayer, changeWorkGear, clothStock, lockLayer, renameResident, requestLayer, startTailoring, type WorkGear,
  stepTailoring, tailoringOrder, warmth, wearLayer } from '../src/game/character/wardrobe';
import { resolveAppearance } from '../src/game/character/appearance';
import { markGridDirty } from '../src/game/colonyIndex';
import { equipColonistWeapon, getAmbientTemperature, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState } from '../src/game/types';

function camp(auto=true,count=1) {
  const crew=generateStartingCrew('crashlanded',true);
  crew[0].look={hat:'field',hair:'curly',face:'round',pants:'#596347',top:'timber_vest',accessory:'bandana'};
  crew[0].coatTint='#46586b';
  const s=createInitialGameState('Thread','temperate','chill','crashlanded',crew,[],false,false,true,false);
  s.pawns=s.pawns.filter(c=>c.faction==='colony').slice(0,count);
  s.nextEventAt=99999;
  s.groundItems=[];
  s.crashPods=[];
  s.simulation={rng:91818,sequence:0,remainder:0};
  s.speed=1;
  s.hour=8;
  s.season='winter';
  s.weather.type='clear';
  s.resources.raw_food=0;
  s.resources.meal=17;
  for(const row of s.tiles) for(const t of row)Object.assign(t,{
    terrain:'grass',zone:'none',natural:'none',structure:null,blueprint:null,designation:'none',fire:0,cropGrowth:0,
  });
  s.tiles[15][15].structure={type:'campfire',hp:90,maxHp:90};
  for(const [i,p] of s.pawns.entries()) {
    Object.assign(p,{x:16.5+i,y:15.5,food:97,rest:96,joy:94,social:94,path:[],job:{type:'idle',label:'Idle'}});
    p.roles={builder:false,miner:false,doctor:false,hauler:false,researcher:false,cook:false,grower:true};
    p.priorities={builder:0,miner:0,doctor:0,hauler:0,researcher:0,cook:0,grower:1};
  }
  if(auto)startHandsFree(s);
  s.autonomy!.nextCheck=99999;
  markGridDirty(s);
  return s;
}
function run(s:GameState,sec:number) {
  for(let i=0;i<sec*30;++i)stepSimulation(s,1/30);
}
function roundtrip(s:GameState) {
  const data=JSON.parse(exportCurrentProgress(s));
  data.tiles=decodeTiles(data.encodedTiles);
  return migrateGameState(data);
}
function supplies(s:GameState,n=4) {
  s.wardrobe={version:1,fiber:n,cloth:0,serial:0,shelf:[]};
}
export function runWardrobeTests() {
  let assertions=0;
  function check(ok:unknown,why:string) { if(!ok)throw Error('Wardrobe: '+why); assertions++; }
  const previous=Math.random;
  let rng=91818;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  try {
    {
      const s=camp(true,2), [p,q]=s.pawns;
      const look=resolveAppearance(p),id=p.id,weapon=p.weapon;
      check(look.faceShape==='round' && look.hairStyle==='curly' && look.hatStyle==='field' &&
        look.coatColor==='#46586b' && look.pants==='#596347','founder choices reach the live portrait and map');
      check(!p.worn && !p.hasArmor && !warmth(p) && !s.wardrobe,'cosmetics do not grant rare gear or warmth');
      check(!renameResident(s,p,q.name) && !renameResident(s,p,' '),'protect distinct display names');
      check(renameResident(s,p,'  River   Ash ') && p.name==='River Ash' && p.id===id && p.weapon===weapon &&
        JSON.stringify(resolveAppearance(p))===JSON.stringify(look),'rename does not reroll identity, stats or loadout');
      p.look={...p.look,hat:'none'};
      check(!resolveAppearance(p).hatColor,'no hat removes headwear even on a hero');
      const old=camp(false);
      delete old.pawns[0].appearanceSeed;delete old.pawns[0].heroKey;delete old.pawns[0].look;
      const copy=roundtrip(old);
      const before=resolveAppearance(copy.pawns[0]);
      check(renameResident(copy,copy.pawns[0],'Tora') && !copy.wardrobe &&
        JSON.stringify(resolveAppearance(copy.pawns[0]))===JSON.stringify(before),'legacy identity is frozen before rename');
    }
    const s=camp(),p=s.pawns[0];
    for(const t of s.tiles[17].slice(15,19))Object.assign(t,{zone:'grow',natural:'crop_rice',cropGrowth:1});
    markGridDirty(s);
    check(!tailoringOrder(s,p,4),'unharvested crops cannot pay a sewing order');
    run(s,30);
    const receipt=s.living!.events.filter(e=>e.plan.startsWith('tailor-'));
    check(p.lifeStats?.cropsHarvested===4 && s.resources.raw_food===24 && s.stats.animalsHunted===0,
      'four complete harvests preserve rice payout without hunting');
    check(s.wardrobe?.fiber===0 && s.wardrobe.cloth===0 && s.wardrobe.serial===1 && !s.wardrobe.shelf.length &&
      p.worn?.maker===p.id && warmth(p)===7 && resolveAppearance(p).patched,
      'four straw become two cloth and one worn coat at a real sewing spot');
    check(receipt.length===2 && receipt[0].kind==='decision' && receipt[1].decision===receipt[0].id &&
      receipt[1].sim-receipt[0].sim>5 && receipt[1].target===p.id && receipt[1].after==='Patch coat',
      'Watch links the completed coat to real work');
    const stored=roundtrip(s),coatId=p.worn!.id;
    check(stored.pawns[0].worn?.id===coatId && resolveAppearance(stored.pawns[0]).patched &&
      stored.pawns[0].look?.hat==='field','save retains the original face, style and unique coat');
    check(changeLayer(s,p) && !changeLayer(s,p) && !warmth(p) && !resolveAppearance(p).patched &&
      s.wardrobe!.shelf.length===1,'take off exactly once');
    check(p.layerLocked && !tailoringOrder(s,p,0),'player override prevents automatic fitting');
    check(changeLayer(s,p,coatId) && !changeLayer(s,p,coatId) && !s.wardrobe!.shelf.length,'equip exactly once');
    check(roundtrip(s).pawns[0].layerLocked,'player lock persists on reload');
    {
      const a=roundtrip(stored),b=roundtrip(stored);
      for(const c of [a,b]) {
        c.pawns[0].x=30.5;c.pawns[0].y=30.5;
        c.pawns[0].job={type:'idle',label:'Idle'};
        c.gameTime=2.5;c.hour=8;c.season='winter';c.biome='temperate';
      }
      changeLayer(a,a.pawns[0]);
      run(a,.1);run(b,.1);
      check(getAmbientTemperature(a)<=5 && b.pawns[0].targetMood>a.pawns[0].targetMood,
        'same outdoor cold gives a real mood difference');
      const hot=roundtrip(stored),worker=hot.pawns[0];
      startHandsFree(hot);
      worker.job={type:'idle',label:'Idle'};
      check(tailoringOrder(hot,worker,31)?.pattern==='store','hot weather favors a lighter outfit');
      lockLayer(hot,worker,true);
      check(!tailoringOrder(hot,worker,31),'locked warm coat stays on despite heat');
    }
    {
      const a=camp(false,2),[x,y]=a.pawns;
      supplies(a,3);
      check(!tailoringOrder(a,x,-1) && requestLayer(a,x,'coat') && !tailoringOrder(a,x,-1),
        'manual order can wait for materials');
      a.wardrobe!.fiber=4;
      const offer=tailoringOrder(a,x,-1);
      check(offer && startTailoring(a,x,offer) && !tailoringOrder(a,y,-1),'exclusive reservation');
      for(let i=0;i<77;i++)stepTailoring(a,x,1/30,1);
      check(a.wardrobe!.fiber===2 && a.wardrobe!.cloth===1 && !x.worn,'debit only the first completed weave');
      check(requestLayer(a,x) && !x.sewingRequest && x.job.type==='idle' &&
        a.wardrobe!.fiber===2 && a.wardrobe!.cloth===1,'cancel preserves output without refunding spent straw');
      requestLayer(a,x,'coat');
      run(a,25);
      check(!!x.worn && !x.sewingRequest && !a.wardrobe!.fiber && !a.wardrobe!.cloth,'manual queue completes with remaining materials');
      const id=x.worn!.id;
      wearLayer(x,4000);
      check(!warmth(x) && x.worn!.condition===0,'a worn-out layer no longer protects');
      a.wardrobe!.fiber=2;
      check(requestLayer(a,x,'mend'),'repair order accepted');
      run(a,22);
      check(x.worn?.id===id && warmth(x)===7 && a.wardrobe!.serial===1 && !a.wardrobe!.fiber,'repair costs one cloth and keeps the item');
    }
    {
      const a=camp(),x=a.pawns[0];
      supplies(a);
      x.x=25.5;
      const order=tailoringOrder(a,x,4)!;
      check(startTailoring(a,x,order) && x.path.length,'remote worker must walk to a station');
      stepTailoring(a,x,1/30,1);
      check(x.x<25.5 && !x.job.progress && clothStock(a).fiber===4,'walk precedes weaving');
      const copy=roundtrip(a);
      check(copy.pawns[0].job.type!=='tailor' && !copy.pawns[0].worn,'compact reload cannot turn a missing path into arrival');
      endHandsFree(a);
      check(x.job.type==='idle' && !x.path.length && !x.worn && !tailoringOrder(a,x,4),
        'takeover releases automatic work without spending materials');
      startHandsFree(a);
      x.bleeding=.1;
      check(!tailoringOrder(a,x,4),'wounds take priority');
      x.bleeding=0;
      a.tiles[15][15].structure=null;
      markGridDirty(a);
      chooseUtilityJob(a,x,5,true);
      check(x.job.type!=='tailor' && !x.worn,'a missing work site does not complete an order');
    }
    {
      const a=camp(false,2),[maker,client]=a.pawns;
      supplies(a);
      requestLayer(a,client,'coat');
      const work=tailoringOrder(a,maker,5);
      check(work && work.person===client.id && startTailoring(a,maker,work),'helper can take a real sewing order');
      for(let i=0;i<400 && maker.job.type==='tailor';i++)stepTailoring(a,maker,1/30,1);
      const garment=clothStock(a).shelf[0];
      check(garment?.madeFor===client.id && garment.maker===maker.id &&
        !client.worn && !maker.worn && !client.sewingRequest,'a helper leaves one finished coat on the shelf');
      startHandsFree(a);
      lockLayer(a,client,true);
      check(!tailoringOrder(a,maker,5),'an automatic fitting cannot take a locked resident’s coat');
      lockLayer(a,client,false);
      const fit=tailoringOrder(a,client,5);
      check(fit?.pattern==='fit' && startTailoring(a,client,fit),'issued coat takes priority over production');
      for(let i=0;i<120 && client.job.type==='tailor';i++)stepTailoring(a,client,1/30,1);
      check(client.worn?.id===garment.id && !clothStock(a).shelf.length,'recipient walks to the fitting spot');
      const hot=tailoringOrder(a,client,30);
      check(hot?.pattern==='store' && startTailoring(a,client,hot),'request storage in the heat');
      for(let i=0;i<120 && client.job.type==='tailor';i++)stepTailoring(a,client,1/30,1);
      check(!client.worn && clothStock(a).shelf[0]?.id===garment.id && !warmth(client),
        'hot weather returns the same coat once and removes insulation');
    }
    {
      const a=camp(false),x=a.pawns[0],weapon=x.weapon;
      const before=a.weaponStash?.[weapon]??0;
      check(weapon!=='fists' && equipColonistWeapon(a,x.id,'fists',true) &&
        equipColonistWeapon(a,x.id,'fists',true) && a.weaponStash?.[weapon]===before+1,'disarming twice returns one weapon');
      check(equipColonistWeapon(a,x.id,weapon,true) && a.weaponStash?.[weapon]===before &&
        !warmth(x),'weapon and clothing inventories remain independent');
    }
    {
      const a=camp(false,2),[x,y]=a.pawns;
      supplies(a,6);
      const w=a.wardrobe!;
      check(!tailoringOrder(a,x,-1) && !w.tools,'work gear is never granted on startup');
      check(requestLayer(a,x,'belt') && !requestLayer(a,x,'mitts'),'only one order for this resident');
      const order=tailoringOrder(a,y,5)!;
      check(!startTailoring(a,x,{...order,automatic:true}) && startTailoring(a,y,order) &&
        !startTailoring(a,x,order),'a single worker claims the manual request');
      for(let i=0;i<410 && y.job.type==='tailor';++i)stepTailoring(a,y,1/30,1);
      const belt=w.tools?.[0];
      check(belt?.kind==='belt' && belt.maker===y.id && belt.madeFor===x.id &&
        w.fiber===2 && !w.cloth && !x.workGear && !x.sewingRequest,'one belt on shelf after weaving two cloth');
      check(changeWorkGear(a,x,belt!.id) && !changeWorkGear(a,y,belt!.id) && !w.tools!.length,
        'a stale second tap cannot clone the belt');
      x.gearLocked=true;
      check(!changeWorkGear(a,x) && !changeWorkGear(a,x,'missing'),'lock prevents removal');
      const copy=roundtrip(a);
      check(copy.pawns[0].workGear?.id===belt!.id && copy.pawns[0].gearLocked && !copy.wardrobe!.tools!.length,
        'equipped item and player lock persist');
      check(requestLayer(a,x,'mitts'),'a second order may use the remaining straw');
      run(a,17);
      const mitts=w.tools![0];
      check(mitts?.kind==='mitts' && !w.cloth && !w.fiber && w.serial===2 &&
        !changeWorkGear(a,x,mitts.id),'one cloth for mitts, no auto swap');
      x.gearLocked=false;
      check(changeWorkGear(a,x,mitts.id) && w.tools!.length===1 && w.tools![0].id===belt!.id &&
        x.workGear?.id===mitts.id && !warmth(x),'swapping returns the previous piece to storage');
      check(changeWorkGear(a,x) && !changeWorkGear(a,x) && new Set(w.tools!.map(t=>t.id)).size===2,
        'unequipping twice returns exactly one pair of mitts');
      check(requestLayer(a,x,'mitts') && !tailoringOrder(a,x,12),'empty stores cannot pay for another pair');
      const baseline=camp(false);
      function progress(kind:'build'|'mine'|'cook',gear?:WorkGear) {
        const b=roundtrip(baseline),p=b.pawns[0],t=b.tiles[15][15];
        p.workGear=gear;
        p.roles.builder=p.roles.miner=p.roles.cook=true;
        p.priorities!.builder=p.priorities!.miner=p.priorities!.cook=1;
        b.resources.raw_food=6;
        if(kind!=='cook')t.structure=null;
        if(kind==='mine')Object.assign(t,{natural:'rock',naturalHp:100,designation:'mine'});
        if(kind==='build')t.blueprint={structure:'table',workRequired:100,progress:0};
        markGridDirty(b);
        p.job={type:kind,targetX:15,targetY:15,progress:0,label:'Working'};
        run(b,.1);
        return p.job.progress??0;
      }
      for(const k of ['build','mine','cook'] as const) {
        const bare=progress(k);
        const wearing=progress(k,k==='cook'?mitts:belt);
        check(bare>0 && Math.abs(wearing/bare-(k==='cook'?1.2:1.15))<1e-6,k+' actual progress reflects the matching tool');
        check(progress(k,k==='cook'?belt:mitts)===bare,k+' receives no bonus from unrelated tools');
      }
    }
    return {assertions,detail:'Rice straw → cloth → coat, belt and mitts · warmth, fit, lock, repair, reload and measured work rates'};
  } finally { Math.random=previous; }
}
