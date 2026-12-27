import {treatmentRate} from '../src/game/ai/rescue';
import {
  changeLayer, changeWorkGear, clothStock, coatType, fiberShort, kitPatterns, patterns, pendingSewing,
  requestLayer, saveStraw, startTailoring, stationIssue, stepTailoring, sunProtection, tailoringOrder,
  warmth, wearLayer, workGearRate, type KitKind, type WorkGear,
} from '../src/game/character/wardrobe';
import {markGridDirty} from '../src/game/colonyIndex';
import {applyDamageToPawn, stepSimulation} from '../src/game/engine';
import {createInitialGameState, generateStartingCrew} from '../src/game/mapGen';
import {decodeTiles, exportCurrentProgress, migrateGameState} from '../src/game/storage';
import type {GameState,Pawn} from '../src/game/types';

function workshop() {
  const crew=generateStartingCrew('crashlanded',true);
  const s=createInitialGameState('Sewing circle','temperate','chill','crashlanded',crew,[],false,false,true,false);
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,2);
  s.groundItems=[];s.crashPods=[];s.nextEventAt=99999;s.speed=1;s.hour=8;
  s.weather.type='clear';
  s.resources.meal=15;
  s.resources.raw_food=0;
  for(const row of s.tiles) for(const t of row) Object.assign(t,{
    terrain:'grass',zone:'none',natural:'none',structure:null,blueprint:null,designation:'none',fire:0,cropGrowth:0,
  });
  s.tiles[15][13].structure={type:'loom',hp:120,maxHp:120};
  s.tiles[15][23].structure={type:'sewing_table',hp:120,maxHp:120};
  for(const [i,p] of s.pawns.entries()){
    Object.assign(p,{x:17.5+i,y:15.5,food:97,rest:98,joy:95,social:96,path:[],job:{type:'idle',label:'Idle'}});
    p.roles={builder:false,miner:false,doctor:false,hauler:false,researcher:false,cook:false,grower:true};
    p.priorities={builder:0,miner:0,doctor:0,hauler:0,researcher:0,cook:0,grower:1};
  }
  markGridDirty(s);
  return s;
}
function reload(s:GameState) {
  const data=JSON.parse(exportCurrentProgress(s));
  data.tiles=decodeTiles(data.encodedTiles);
  return migrateGameState(data);
}
function begin(s:GameState,p:Pawn) {
  const o=tailoringOrder(s,p,15);
  return !!o && startTailoring(s,p,o);
}
function work(s:GameState,p:Pawn,n=1100) {
  for(let i=0;i<n && p.job.type==='tailor';i++)stepTailoring(s,p,1/30,workGearRate(p));
}
export function runGarmentTests(){
  let assertions=0;
  function check(ok:unknown,msg:string){if(!ok)throw Error('Garments: '+msg);assertions++;}
  const prev=Math.random;
  let r=373;
  Math.random=()=>((r=(Math.imul(r,1664525)+1013904223)>>>0)/4294967296);
  try {
    {
      const s=workshop(),[p,q]=s.pawns;
      check(!requestLayer(s,q,'parka') && !s.wardrobe,'research gates advanced orders without side effects');
      s.research.unlocked.weaving=true;
      check(requestLayer(s,q,'parka') && requestLayer(s,p,'gloves') && !requestLayer(s,q,'wrap'),'one request per person');
      check(pendingSewing(s).map(a=>a.id).join()===q.id+','+p.id,'queue records order of selection');
      saveStraw(s,2);
      check(fiberShort(s,'parka')===6 && begin(s,p) && p.job.tailoring?.pattern==='gloves','a shortage does not block another order');
      check(p.job.targetX===13 && p.path.length && p.job.progressMax===1.25 && !begin(s,q),'single claim and actual route to loom');
      work(s,p,1);
      check(!p.job.progress && p.x<17.5 && clothStock(s).fiber===2,'no spinning until arrival');
      for(let i=0;i<240 && p.job.type==='tailor' && p.job.tailoring?.spinning && p.job.targetX===13;i++) work(s,p,1);
      check(p.x<=15.05 && p.job.targetX===23 && p.path.length && p.job.progressMax===3 &&
        !clothStock(s).fiber && clothStock(s).cloth===1,'loom completes one cloth before walking to faster sewing table');
      check(requestLayer(s,p) && !p.path.length && clothStock(s).cloth===1,'cancel keeps woven cloth but nothing else');
      saveStraw(s,6);
      check(begin(s,p),'another resident can sew for a recipient');
      work(s,p,100);
      const copy=reload(s),[a,b]=copy.pawns;
      check(b.sewingRequest==='parka' && pendingSewing(copy).length===1 &&
        clothStock(copy).cloth*2+clothStock(copy).fiber===8,'reload preserves order, raw and converted stock');
      copy.tiles[15][23].structure=null;
      markGridDirty(copy);
      work(copy,a,1);
      check(stationIssue(copy,'parka') && !begin(copy,a) && !clothStock(copy).shelf.length,'no phantom production after losing the sewing table');
      copy.tiles[15][23].structure={type:'sewing_table',hp:120,maxHp:120};markGridDirty(copy);
      check(begin(copy,a),'restart after rebuilding');
      work(copy,a);
      const item=clothStock(copy).shelf[0];
      check(item?.maker===a.id && item.madeFor===b.id && item.pattern==='parka' &&
        !b.sewingRequest && !clothStock(copy).fiber && !clothStock(copy).cloth,'one parka from four cloth');
      check(changeLayer(copy,b,item.id) && !changeLayer(copy,a,item.id) && warmth(b)===13,'actual parka cannot be copied');
      check(coatType({...item,pattern:undefined})==='coat','legacy layer remains a patch coat');
    }
    {
      const s=workshop(),p=s.pawns[0];
      s.pawns=[p];
      s.research.unlocked.weaving=true;
      const t=s.tiles[15][16];
      Object.assign(t,{zone:'grow',natural:'crop_rice',crop:'cotton',cropGrowth:1});
      markGridDirty(s);
      check(requestLayer(s,p,'weave') && !begin(s,p),'a loom must wait for real fiber');
      for(let i=0;i<450;i++)stepSimulation(s,1/30);
      check(!p.sewingRequest && clothStock(s).fiber===2 && clothStock(s).cloth===1 && !s.resources.raw_food,
        'one cotton harvest funds one manual weave and does not spawn food');
      check(requestLayer(s,p,'wrap'),'sun wrap request');
      for(let i=0;i<750;i++)stepSimulation(s,1/30);
      check(p.worn?.pattern==='wrap' && !warmth(p) && sunProtection(p)===6 &&
        !clothStock(s).fiber && !clothStock(s).cloth,'worker wears their own wrap after spinning remaining material');
      wearLayer(p,4000);
      check(!sunProtection(p),'wear removes heat protection');
    }
    {
      const s=workshop(),[tailor,miner]=s.pawns;
      saveStraw(s,9);
      check(!requestLayer(s,miner,'mining'),'mining armor requires Pattern cutting');
      s.research.unlocked.weaving=true;
      check(requestLayer(s,miner,'mining') && fiberShort(s,'mining')===1 && !begin(s,tailor) &&
        clothStock(s).fiber===9,'nine fiber cannot fund a five-cloth suit');
      saveStraw(s,1);
      check(begin(s,tailor),'the tenth fiber funds one mining suit');
      for(let i=0;i<600 && tailor.job.tailoring?.spinning;i++)work(s,tailor,1);
      const store=clothStock(s);
      check(store.cloth===5 && store.fiber===0 && !store.tools?.length &&
        tailor.job.targetX===23 && tailor.job.progressMax===9.75,
        'five cloth woven before starting 13 seconds of sewing at a 25% time discount');
      check(requestLayer(s,miner) && store.cloth===5 && !store.tools?.length &&
        requestLayer(s,miner,'mining') && begin(s,tailor),'cancel before stitching keeps the cloth, not an item');
      work(s,tailor);
      const suit=store.tools?.[0];
      check(suit?.kind==='mining' && suit.madeFor===miner.id && suit.maker===tailor.id &&
        store.tools?.length===1 && !store.fiber && !store.cloth && !miner.workGear && !miner.sewingRequest,
        'one stored suit costs exactly five cloth, charged once at completion');

      // Compare actual tile progress and incoming hits on identical copies.
      // Each probe uses the gear on the resident, never a second copy of it.
      function progress(state:GameState,job:'mine'|'chop'){
        const snap=structuredClone(state),p=snap.pawns[1],target=snap.tiles[15][19];
        Object.assign(target,{natural:job==='mine'?'rock':'tree',naturalHp:100,designation:job});
        p.roles.miner=true;p.priorities!.miner=1;
        p.job={type:job,label:'Working',targetX:target.x,targetY:target.y,progress:0};
        markGridDirty(snap);
        for(let i=0;i<3;i++)stepSimulation(snap,1/30);
        return 100-target.naturalHp;
      }
      function damage(state:GameState,job:'mine'|'idle',armored=false,hit=true){
        const snap=structuredClone(state),p=snap.pawns[1],before=p.hp;
        p.job={type:job,label:'Working'};
        p.hasArmor=armored;
        applyDamageToPawn(snap,p,hit?20:1,hit,hit?'Gunshot wound':'Blood loss');
        return before-p.hp;
      }
      const normal=progress(s,'mine'),chop=progress(s,'chop');
      check(normal>0 && chop>0 && damage(s,'mine')===20,'stored armor confers no protection');
      check(changeWorkGear(s,miner,suit!.id) && !changeWorkGear(s,tailor,suit!.id) &&
        !store.tools?.length,'only the wearer owns the suit');
      const loaded=reload(s),wearer=loaded.pawns[1];
      check(wearer.workGear?.id===suit!.id && !clothStock(loaded).tools?.length,'single mining suit survives reload');
      check(Math.abs(progress(loaded,'mine')/normal-1.18)<1e-7 && progress(loaded,'chop')===chop &&
        workGearRate(wearer)===1,'18% faster mining in the simulation, no boost for chopping or idling');
      check(damage(loaded,'mine')===15 && damage(loaded,'idle')===18,
        'physical hits reduced by 25% while mining and 10% elsewhere');
      check(damage(loaded,'mine',true)===13 && damage(loaded,'idle',true)===13 &&
        damage(s,'mine',true)===13,'body armor takes precedence without stacking');
      check(damage(loaded,'mine',false,false)===1,'a mining suit cannot reduce blood loss');
      saveStraw(loaded,8);
      const maker=loaded.pawns[0];
      check(requestLayer(loaded,wearer,'vest') && begin(loaded,maker),'order a padded vest for the same wearer');
      work(loaded,maker);
      const tools=clothStock(loaded).tools!;
      const vest=tools.find(x=>x.kind==='vest');
      check(vest && changeWorkGear(loaded,wearer,vest.id) && tools.length===1 && tools[0].id===suit!.id,
        'swapping to the vest returns the suit exactly once');
      check(Math.abs(damage(loaded,'mine')-17.6)<1e-7 && progress(loaded,'mine')===normal,
        'only the padded vest applies after the swap, with no retained mining speed');
      check(changeWorkGear(loaded,wearer,suit!.id) && changeWorkGear(loaded,wearer) &&
        !changeWorkGear(loaded,wearer) && tools.length===2 && new Set(tools.map(t=>t.id)).size===2,
        're-equip and remove without duplicating either item');
      check(progress(loaded,'mine')===normal && damage(loaded,'mine')===20 && damage(loaded,'idle')===20,
        'unequipping removes all mining speed and protection');
    }
    {
      const s=workshop(),[p,q]=s.pawns;
      s.research.unlocked.weaving=true;
      for(const kind of Object.keys(kitPatterns) as KitKind[]){
        saveStraw(s,2*patterns[kind].cloth);
        check(requestLayer(s,q,kind) && begin(s,p),'order '+kind);
        work(s,p);
        const item=clothStock(s).tools?.find(a=>a.kind===kind);
        check(item && !clothStock(s).fiber && !clothStock(s).cloth && changeWorkGear(s,q,item.id) &&
          !changeWorkGear(s,p,item.id),'supply and equip uniquely '+kind);
      }
      check(clothStock(s).tools?.length===8 && q.workGear?.kind==='apron','swaps return each old tool exactly once');
      check(!!clothStock(s).tools?.find(x=>x.kind==='mining'),'mining armor is a physical item');
      const all=[...clothStock(s).tools!,q.workGear!];
      const tool=(kind:KitKind)=>all.find(a=>a.kind===kind)!;
      const rate=(type:Pawn['job']['type'],g?:WorkGear)=>{
        p.workGear=g;
        p.job={type,label:'Working'};
        return workGearRate(p);
      };
      check(rate('sow',tool('gloves'))===1.15 && rate('harvest',tool('gloves'))===1.15,'gloves help crops');
      check(rate('firefight',tool('cape'))===1.25 && rate('research',tool('cuffs'))===1.12 &&
        rate('tailor',tool('apron'))===1.2 && rate('cook',tool('apron'))===1,'targeted work rates only');
      const base=treatmentRate(s,p);
      p.workGear=tool('satchel');
      check(Math.abs(treatmentRate(s,p)/base-1.15)<1e-8,'satchel improves actual treatment and ETA');
      p.workGear=tool('vest');
      p.hasArmor=false;
      const hp=p.hp;
      applyDamageToPawn(s,p,10,true);
      check(Math.abs(hp-p.hp-8.8)<1e-7,'padded vest mitigates physical damage');
      const before=p.hp;
      applyDamageToPawn(s,p,1,false,'Blood loss');
      check(before-p.hp===1,'vest cannot protect against bleeding');
      p.hasArmor=true;
      const armored=p.hp;
      applyDamageToPawn(s,p,10,true);
      check(armored-p.hp===7,'no stacking with armor');
    }
    return {assertions,detail:'Cotton to cloth, real loom and table walks, advanced layers, 9 gear patterns, queue and reload, protection and work rates'};
  }finally{Math.random=prev;}
}
